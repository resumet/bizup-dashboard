export type Tool = "rectangle" | "arrow" | "mosaic-rectangle" | "mosaic-circle";
export type Point = { x: number; y: number };
export type Mark = { tool: Tool; start: Point; end: Point };

export function isMosaic(tool: Tool) {
  return tool === "mosaic-rectangle" || tool === "mosaic-circle";
}

export function bounds({ start, end, tool }: Mark) {
  let dx = end.x - start.x;
  let dy = end.y - start.y;
  if (tool === "mosaic-circle") {
    const diameter = Math.min(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx) * diameter;
    dy = Math.sign(dy) * diameter;
  }
  return {
    x: Math.min(start.x, start.x + dx), y: Math.min(start.y, start.y + dy),
    width: Math.abs(dx), height: Math.abs(dy),
  };
}

export function containsPoint(mark: Mark, point: Point) {
  if (!isMosaic(mark.tool)) return false;
  const { x, y, width, height } = bounds(mark);
  if (mark.tool === "mosaic-circle") {
    const radius = width / 2;
    return Math.hypot(point.x - x - radius, point.y - y - radius) <= radius;
  }
  return point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;
}

// Opposite corners are two positions apart, including after a reverse drag.
export function corners(mark: Mark): Point[] {
  const { x, y, width, height } = bounds(mark);
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
}

function pixelate(ctx: CanvasRenderingContext2D, mark: Mark, sample: HTMLCanvasElement) {
  const { x, y, width, height } = bounds(mark);
  if (width < 1 || height < 1) return;
  const block = Math.max(12, Math.round(Math.max(ctx.canvas.width, ctx.canvas.height) / 85));
  sample.width = Math.ceil(width / block);
  sample.height = Math.ceil(height / block);
  const small = sample.getContext("2d");
  if (!small) throw new Error("모자이크를 적용할 수 없습니다.");
  small.imageSmoothingQuality = "high";
  small.drawImage(ctx.canvas, x, y, width, height, 0, 0, sample.width, sample.height);
  ctx.save();
  ctx.beginPath();
  if (mark.tool === "mosaic-circle") ctx.arc(x + width / 2, y + height / 2, width / 2, 0, Math.PI * 2);
  else ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.clearRect(x, y, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sample, x, y, width, height);
  ctx.restore();
}

export function renderImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, marks: Mark[]) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  ctx.strokeStyle = "#dc2626";
  ctx.lineWidth = Math.max(2, Math.max(width, height) / 280);
  ctx.lineJoin = ctx.lineCap = "round";
  let sample: HTMLCanvasElement | undefined;
  for (const mark of marks) {
    if (isMosaic(mark.tool)) {
      sample ??= document.createElement("canvas");
      pixelate(ctx, mark, sample);
      continue;
    }
    const { tool, start, end } = mark;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (tool === "rectangle") {
      ctx.strokeRect(start.x, start.y, dx, dy);
      continue;
    }
    const angle = Math.atan2(dy, dx);
    const head = Math.min(ctx.lineWidth * 5, Math.hypot(dx, dy) * 0.55);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    for (const offset of [-Math.PI / 6, Math.PI / 6]) {
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - head * Math.cos(angle + offset), end.y - head * Math.sin(angle + offset));
    }
    ctx.stroke();
  }
}

export function drawSelection(ctx: CanvasRenderingContext2D, mark: Mark) {
  const unit = ctx.canvas.width / (ctx.canvas.getBoundingClientRect().width || ctx.canvas.width);
  const { x, y, width, height } = bounds(mark);
  ctx.save();
  ctx.strokeStyle = "#1d4ed8";
  ctx.lineWidth = 1.5 * unit;
  ctx.setLineDash([4 * unit, 3 * unit]);
  ctx.strokeRect(x, y, width, height);
  ctx.setLineDash([]);
  ctx.fillStyle = "white";
  for (const p of corners(mark)) {
    ctx.fillRect(p.x - 4 * unit, p.y - 4 * unit, 8 * unit, 8 * unit);
    ctx.strokeRect(p.x - 4 * unit, p.y - 4 * unit, 8 * unit, 8 * unit);
  }
  ctx.restore();
}
