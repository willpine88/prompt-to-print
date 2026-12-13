import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildMeshes, DEFAULT_SPEC, to3mf } from "../app/src/model.ts";
import { drawModel, HOME, moveCamera, preparePart } from "../app/src/viewport.ts";

test("the actual preview vertices and split quads are exactly the exported 3MF geometry", () => {
  const zip = to3mf(DEFAULT_SPEC);
  // Baseline from the original v0.1.0-preview.1 writer, before sharing the mesh.
  assert.equal(createHash("sha256").update(zip).digest("hex"),
    "4c9a5631c4d2ddbcfebf833ed6bfc84d35cd382ab373e372a53147aa2e3d767a");
  const spec = { ...DEFAULT_SPEC, label: "7", width: 33.4, switchCutout: 15.2 };
  const parts = buildMeshes(spec);
  const objects = [...Buffer.from(to3mf(spec)).toString("latin1").matchAll(/<mesh>(.*?)<\/mesh>/gs)];
  assert.equal(objects.length, parts.length);
  for (const [index, { vertices, quads }] of parts.entries()) {
    const xml = objects[index][1];
    const data = re => Array.from(xml.matchAll(re), match => match.slice(1).map(Number));
    assert.deepEqual(vertices, data(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g));
    assert.deepEqual(quads.flatMap(([a,b,c,d]) => [[a,b,c],[a,c,d]]),
      data(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g));
  }
  const [base, cap] = parts.map(preparePart);
  assert.equal(base.inside.length, 4);
  const xs = base.inside.flatMap(side => side.ids.map(i => base.vertices[i][0]));
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [9.1, 24.3]);
  assert.equal(cap.letters.length, 7);
  for (const face of cap.letters) for (const i of face) assert.equal(cap.vertices[i][2], 2.6);
  const blank = preparePart(buildMeshes({ ...spec, label: "" })[1]);
  assert.equal(blank.letters.length, 0);
  assert.equal(blank.dots.length, 0);
});

// Record just the filled faces after applying the real viewport transform.
function preview(parts, camera, width = 396, height = 270) {
  let x0, y0, scale, path;
  const faces = [];
  const ctx = {
    save() {}, restore() {}, rect() {}, clip() {}, fillRect() {}, stroke() {}, closePath() {},
    translate(x,y) { x0 = x; y0 = y; },
    scale(x,y) { assert.equal(x,y); scale = x; },
    beginPath() { path = []; },
    moveTo(x,y) { path.push([x0 + scale*x, y0 + scale*y]); },
    lineTo(x,y) { this.moveTo(x,y); },
    fill() { faces.push({ color: this.fillStyle, path }); },
  };
  drawModel(ctx, { width, height }, parts, camera);
  return faces;
}

test("fit frames both objects or isolated parts from every quadrant at extreme tilts", () => {
  for (const spec of [DEFAULT_SPEC, { ...DEFAULT_SPEC, width: 200, depth: 20, height: 100, label: "88888888" }]) {
    const pair = buildMeshes(spec).map(preparePart);
    for (const parts of [pair, [pair[0]], [pair[1]]]) {
      for (const yaw of [0, 24, 90, 150, 180, 242, 270, 334]) for (const tilt of [15, 85]) {
        const fills = preview(parts, { ...HOME, yaw, tilt });
        assert.ok(fills.length > 1);
        for (const { path } of fills) for (const [x,y] of path) {
          assert.ok(x >= 15.99 && x <= 380.01 && y >= 15.99 && y <= 254.01);
        }
      }
    }
  }
});

test("opposite viewpoints reverse part occlusion; no model mutation during orbit or zoom", () => {
  const pair = buildMeshes(DEFAULT_SPEC).map(preparePart);
  const stable = structuredClone(pair);
  for (const yaw of [90, 270]) {
    const camera = { ...HOME, yaw };
    const body = preview([pair[0]], camera), cap = preview([pair[1]], camera);
    const order = yaw === 90 ? [...body, ...cap] : [...cap, ...body];
    assert.deepEqual(preview(pair, camera).map(f => f.color), order.map(f => f.color));
  }
  assert.deepEqual(moveCamera(HOME, -754, 85, 140), { yaw: 350, tilt: 85, zoom: 200 });
  assert.deepEqual(moveCamera(HOME, 366, -110, -190), { yaw: 30, tilt: 15, zoom: 50 });
  assert.deepEqual(pair, stable);
});
