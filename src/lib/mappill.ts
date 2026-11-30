/**
 * A small rounded label drawn on the map canvas, used by the measure tool for distances: blue or dark,
 * with a close mark when `close` is set. Returns the box it was drawn in.
 */
export function drawPill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, blue: boolean, close: boolean) {
  ctx.font = "600 11px Inter, system-ui, sans-serif";
  const tw = ctx.measureText(text).width;
  const w = tw + 16 + (close ? 18 : 0),
    h = 20;
  const px = x - w / 2,
    py = y - h / 2;
  ctx.beginPath();
  ctx.roundRect(px, py, w, h, 6);
  ctx.fillStyle = blue ? "#2b57e0" : "rgba(29,29,29,0.92)";
  ctx.fill();
  if (!blue) {
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, px + 8, y + 0.5);
  if (close) {
    const cx = px + w - 13;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - 3, y - 3);
    ctx.lineTo(cx + 3, y + 3);
    ctx.moveTo(cx + 3, y - 3);
    ctx.lineTo(cx - 3, y + 3);
    ctx.stroke();
  }
  return { x: px, y: py, w, h };
}
