import type { CanvasRenderingContext2D, CanvasSize } from "nsh";
import { FONT, pitch, type ClickerSpec } from "./model";

// Orthographic top view of the two meshes. The model's Y grows upwards;
// the canvas Y grows downwards. Both lower edges meet the same datum.
export function drawPlan(ctx: CanvasRenderingContext2D, size: CanvasSize, s: ClickerSpec) {
  const { width, height } = size;
  const capW = s.width - 2 * s.wall, capD = s.depth - 2 * s.wall;
  const span = s.width + 5 + capW;
  const k = Math.min((width - 64) / span, (height - 70) / s.depth);
  if (k <= 0) return;
  const x = (width - span * k) / 2, y = (height - s.depth * k) / 2;
  const capX = x + (s.width + 5) * k, capY = y + 2 * s.wall * k;
  const background = "#15242e";
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#30454e";
  // Keep the bed grid a multiple of 5 mm on small layouts.
  const grid = 5 * k * Math.max(1, Math.ceil(12 / (5 * k)));
  for (let i = x % grid; i < width; i += grid) {
    for (let j = ((y + s.depth * k) % grid); j < height; j += grid) ctx.fillRect(i, j, 1.5, 1.5);
  }
  const rect = (a: number, b: number, w: number, d: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(a, b, w * k, d * k);
    ctx.strokeStyle = "#adede4";
    ctx.lineWidth = 1;
    ctx.strokeRect(a, b, w * k, d * k);
  };
  rect(x, y, s.width, s.depth, "#2d7f80");
  const hole = s.switchCutout;
  rect(x + (s.width - hole) * k / 2, y + (s.depth - hole) * k / 2, hole, hole, background);
  rect(capX, capY, capW, capD, "#9ce8ce");
  const step = pitch(s);
  const left = capX + (capW - (4 * s.label.length - 1) * step) * k / 2;
  const top = capY + (capD - 5 * step) * k / 2;
  ctx.fillStyle = "#174e4a";
  for (let i = 0; i < s.label.length; i++) {
    const rows = FONT[s.label[i]];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        if (Number(rows[r]) & (4 >> c)) {
          ctx.fillRect(left + ((4 * i + c) * step + 0.1) * k, top + (r * step + 0.1) * k,
            (step - 0.2) * k, (step - 0.2) * k);
        }
      }
    }
  }
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#d1ebe9";
  ctx.textAlign = "center";
  const baseline = y + s.depth * k + 21;
  if (s.width * k >= 54 && capW * k >= 44) {
    ctx.fillText("01   THÂN", x + s.width * k / 2, baseline);
    ctx.fillText("02   NẮP", capX + capW * k / 2, baseline);
  }
}
