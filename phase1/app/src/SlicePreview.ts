import type { CanvasRenderingContext2D, CanvasSize } from "nsh";
import type { Sample } from "./SliceClient";

// Use the same scale and origin across sampled layers. Never substitute model outlines
// for G-code and never draw a connecting travel between separate extrusion segments.
export function layerBounds(samples: Sample[]) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const sample of samples) for (const [a, b, c, d] of sample.lines) {
    x0 = Math.min(x0, a, c); x1 = Math.max(x1, a, c);
    y0 = Math.min(y0, b, d); y1 = Math.max(y1, b, d);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0, height: y1 - y0 };
}

export function drawLayer(
  ctx: CanvasRenderingContext2D, { width, height }: CanvasSize, area: ReturnType<typeof layerBounds>, sample: Sample,
) {
  const scale = Math.min((width - 28) / Math.max(1, area.width), (height - 28) / Math.max(1, area.height));
  if (scale <= 0) return;
  ctx.fillStyle = "#15242e";
  ctx.fillRect(0, 0, width, height);
  const x = (value: number) => width / 2 + (value - area.x) * scale;
  const y = (value: number) => height / 2 - (value - area.y) * scale;
  ctx.beginPath();
  ctx.strokeStyle = "#89e4cf";
  ctx.lineWidth = 1.35;
  for (const [a, b, c, d] of sample.lines) {
    ctx.moveTo(x(a), y(b));
    ctx.lineTo(x(c), y(d));
  }
  ctx.stroke();
}
