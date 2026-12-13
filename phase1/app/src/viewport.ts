import type { CanvasRenderingContext2D, CanvasSize } from "nsh";
import type { PartMesh, Point } from "./model";

export type Camera = { yaw: number; tilt: number; zoom: number };
export const HOME: Camera = Object.freeze({ yaw: 24, tilt: 48, zoom: 100 });

export function moveCamera(camera: Camera, turn = 0, tilt = 0, zoom = 0): Camera {
  return {
    yaw: ((camera.yaw + turn) % 360 + 360) % 360,
    tilt: Math.max(15, Math.min(85, camera.tilt + tilt)),
    zoom: Math.max(50, Math.min(200, camera.zoom + zoom)),
  };
}

type Quad = PartMesh["quads"][number];
type Side = { ids: Quad; axis: 0 | 1 };
type Part = {
  vertices: Point[];
  top: Quad[]; rim: Side[]; inside: Side[]; dots: Side[]; letters: Quad[];
};

// This is a painter for the two axis-aligned clicker parts, not a generic CAD
// renderer. Cache classification across drags. Up-facing faces can be painted
// in one path per plane, without seams at internal tessellation edges.
export function preparePart(mesh: PartMesh): Part {
  const { vertices } = mesh;
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  let deck = Infinity;
  for (const p of vertices) {
    for (let i = 0; i < 2; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
    if (p[2] > 0) deck = Math.min(deck, p[2]);
  }
  const part: Part = { vertices, top: [], rim: [], inside: [], dots: [], letters: [] };
  for (const ids of mesh.quads) {
    const a = vertices[ids[0]], b = vertices[ids[1]], c = vertices[ids[2]];
    if (a[2] === c[2]) {
      if (a[2] > 0) (a[2] === deck ? part.top : part.letters).push(ids);
    } else {
      const axis = a[0] === b[0] ? 0 : 1;
      const outer = a[axis] === min[axis] || a[axis] === max[axis];
      const layer = Math.max(a[2], c[2]) > deck ? part.dots : outer ? part.rim : part.inside;
      layer.push({ ids, axis });
    }
  }
  return part;
}

type XY = [number, number];
export function drawModel(ctx: CanvasRenderingContext2D, size: CanvasSize, parts: Part[], camera: Camera) {
  const { width, height } = size;
  if (width <= 32 || height <= 32 || !parts.length) return;
  const az = camera.yaw * Math.PI / 180, el = camera.tilt * Math.PI / 180;
  const c = Math.cos(az), s = Math.sin(az), up = Math.sin(el), lift = Math.cos(el);
  const project = ([x,y,z]: Point): XY => [c*x + s*y, (s*x - c*y)*up - z*lift];

  // Frame the projected geometry, including the raised 0.6 mm lettering.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const objects = parts.map(part => {
    const points = part.vertices.map(project);
    for (const [x,y] of points) {
      x0 = Math.min(x0,x); x1 = Math.max(x1,x);
      y0 = Math.min(y0,y); y1 = Math.max(y1,y);
    }
    return { part, points };
  });
  const scale = Math.min((width - 32)/(x1-x0), (height - 32)/(y1-y0)) * camera.zoom / 100;
  const ox = (width - scale*(x1+x0)) / 2, oy = (height - scale*(y1+y0)) / 2;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
  ctx.fillStyle = "#15242e"; ctx.fillRect(0, 0, width, height);
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Bed lines lie on z = 0. Thin the grid on large models / low angles.
  const pitch = 5 * Math.max(1, Math.ceil(9 / (5 * scale * up)));
  const span = Math.hypot(width, height / up) / scale;
  const xc = ((x1+x0)*c + (y1+y0)*s/up) / 2;
  const yc = ((x1+x0)*s - (y1+y0)*c/up) / 2;
  ctx.beginPath();
  for (let x = Math.floor((xc-span)/pitch)*pitch; x <= xc+span; x += pitch) {
    ctx.moveTo(...project([x, yc-span, 0])); ctx.lineTo(...project([x, yc+span, 0]));
  }
  for (let y = Math.floor((yc-span)/pitch)*pitch; y <= yc+span; y += pitch) {
    ctx.moveTo(...project([xc-span, y, 0])); ctx.lineTo(...project([xc+span, y, 0]));
  }
  ctx.lineWidth = 0.8 / scale; ctx.strokeStyle = "#253a46"; ctx.stroke();

  // The cap is separated from the body along X. At every overlapping pixel,
  // the sign of the camera's X component decides which whole part is nearer.
  if (s < 0) objects.reverse();
  for (const { part, points } of objects) {
    const path = ([a,b,c,d]: Quad) => {
      ctx.moveTo(...points[a]); ctx.lineTo(...points[b]);
      ctx.lineTo(...points[c]); ctx.lineTo(...points[d]); ctx.closePath();
    };
    const paint = (faces: Quad[], color: string) => {
      if (!faces.length) return;
      ctx.beginPath(); faces.forEach(path); ctx.fillStyle = color; ctx.fill();
    };
    const visible = ({ ids }: Side) => {
      const [a,b,d] = [points[ids[0]], points[ids[1]], points[ids[3]]];
      return (b[0]-a[0])*(d[1]-a[1]) - (b[1]-a[1])*(d[0]-a[0]) < -1e-8;
    };
    const walls = (sides: Side[], dark: string, light: string) => {
      const groups: [Quad[], Quad[]] = [[], []];
      for (const side of sides) if (visible(side)) groups[side.axis].push(side.ids);
      paint(groups[0], dark); paint(groups[1], light);
    };
    const body = part.inside.length !== 0;
    walls(part.inside, "#143f49", "#215d61");
    walls(part.rim, body ? "#207775" : "#6caaa7", body ? "#32a59b" : "#95cfc1");
    paint(part.top, body ? "#76e3cb" : "#d7f2e6");

    // Nearer dot sides may mask farther ones at grazing angles. The top
    // faces are all on the highest plane, so they always win over sides.
    const depth = ({ ids }: Side) => {
      const a = part.vertices[ids[0]], b = part.vertices[ids[1]];
      return (a[0]+b[0])*s - (a[1]+b[1])*c;
    };
    const sides = part.dots.filter(visible).sort((a,b) => depth(a) - depth(b));
    for (const side of sides) paint([side.ids], side.axis === 0 ? "#11323c" : "#245561");
    paint(part.letters, "#347783");
  }
  ctx.restore();
}
