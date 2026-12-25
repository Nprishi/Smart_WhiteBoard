import type {
  Artwork,
  BoardOperation,
  ColorValue,
  HandVisualMode,
  HandwritingSample,
  Point,
  ShapeOperation,
  StrokeStyle,
  TextObject,
} from "../../domain/boardTypes";
import type { HandwritingLayout } from "../handwriting/handwriting";
import { drawPartialGlyph, tipPosition } from "../handwriting/handwriting";
import { samplePolyline } from "../../utils/geometry";

export interface BoardRenderOptions {
  context: CanvasRenderingContext2D;
  operations: readonly BoardOperation[];
  sourceLayout: HandwritingLayout;
  writingCursor: number;
  backgroundColor: ColorValue;
  viewportWidth: number;
  viewportHeight: number;
  zoom: number;
  scrollLeft: number;
  scrollTop: number;
  handMode: HandVisualMode;
  images?: Readonly<Record<string, CanvasImageSource>>;
  handImage?: CanvasImageSource;
  writingActive: boolean;
  artworkQueue: readonly string[];
  activeArtworkId: string | null;
  artworkDistance: number;
  pixelRatio?: number;
}

function strokePath(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  style: StrokeStyle,
  close = false,
): void {
  if (points.length === 0) return;
  context.save();
  context.globalAlpha = style.opacity;
  context.strokeStyle = style.color;
  context.lineWidth = style.width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(points[0]!.x, points[0]!.y);
  for (let index = 1; index < points.length; index += 1) {
    context.lineTo(points[index]!.x, points[index]!.y);
  }
  if (close) context.closePath();
  context.stroke();
  context.restore();
}

function drawShape(context: CanvasRenderingContext2D, operation: ShapeOperation): void {
  const { start, end, shape, style } = operation;
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  const points: Point[] = [];

  if (shape === "line") points.push(start, end);
  if (shape === "arrow") {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const head = Math.max(12, style.width * 4);
    points.push(
      start,
      end,
      { x: end.x - head * Math.cos(angle - Math.PI / 6), y: end.y - head * Math.sin(angle - Math.PI / 6) },
      end,
      { x: end.x - head * Math.cos(angle + Math.PI / 6), y: end.y - head * Math.sin(angle + Math.PI / 6) },
    );
  }

  if (shape === "rectangle" || shape === "ellipse") {
    const shapeContext = context;
    shapeContext.save();
    shapeContext.globalAlpha = style.opacity;
    shapeContext.strokeStyle = style.color;
    shapeContext.lineWidth = style.width;
    if (style.fillColor) {
      shapeContext.fillStyle = style.fillColor;
      shapeContext.beginPath();
      if (shape === "rectangle") shapeContext.rect(left, top, width, height);
      else shapeContext.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
      shapeContext.fill();
    }
    shapeContext.beginPath();
    if (shape === "rectangle") shapeContext.rect(left, top, width, height);
    else shapeContext.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
    shapeContext.stroke();
    shapeContext.restore();
    return;
  }
  strokePath(context, points, style);
}

function drawText(context: CanvasRenderingContext2D, object: TextObject): void {
  const { style, position, measuredSize } = object;
  const weight = style.bold ? "bold " : "";
  const slant = style.italic ? "italic " : "";
  context.save();
  context.font = `${slant}${weight}${style.fontSize}px ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = "top";
  const lines = object.text.split("\n");
  lines.forEach((line, index) => {
    const y = position.y + index * style.fontSize * 1.25;
    context.fillText(line, position.x, y, measuredSize.width || undefined);
    if (style.underline) {
      const lineWidth = context.measureText(line).width;
      context.beginPath();
      context.moveTo(position.x, y + style.fontSize + 2);
      context.lineTo(position.x + lineWidth, y + style.fontSize + 2);
      context.strokeStyle = style.color;
      context.lineWidth = Math.max(1, style.fontSize / 16);
      context.stroke();
    }
  });
  context.restore();
}

function drawArtwork(
  context: CanvasRenderingContext2D,
  artwork: Artwork,
  image: CanvasImageSource | undefined,
  distance: number,
): HandwritingSample | null {
  const progress = Math.min(artwork.totalLength, distance);
  let remaining = Math.min(progress, artwork.sketchLength);
  let tip: HandwritingSample | null = null;
  for (let index = 0; index < artwork.strokes.length; index += 1) {
    const segment = artwork.strokes[index]!;
    if (remaining <= 0) break;
    const fraction = Math.min(1, remaining / segment.length);
    const visiblePath = visiblePencilPath(segment, fraction);
    drawPencilPath(
      context,
      visiblePath.points,
      visiblePath.pressure,
      artwork.color,
      artwork.lineWidth,
      segment.opacity ?? 1,
    );
    const point = samplePolyline(segment.points, fraction);
    tip = {
      position: point,
      angle: Math.atan2(
        samplePolyline(segment.points, Math.min(1, fraction + 0.02)).y -
          samplePolyline(segment.points, Math.max(0, fraction - 0.02)).y,
        samplePolyline(segment.points, Math.min(1, fraction + 0.02)).x -
          samplePolyline(segment.points, Math.max(0, fraction - 0.02)).x,
      ),
      penDown: true,
      color: artwork.color,
    };
    if (fraction < 1) break;
    remaining -= segment.length;
    const travelLength = segment.travelAfter ?? 0;
    const nextSegment = artwork.strokes[index + 1];
    if (travelLength > 0 && nextSegment && remaining <= travelLength) {
      const progress = Math.max(0, remaining) / travelLength;
      const nextPoint = nextSegment.points[0]!;
      tip = {
        position: {
          x: point.x + (nextPoint.x - point.x) * progress,
          y: point.y + (nextPoint.y - point.y) * progress,
        },
        angle: Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x),
        penDown: false,
        color: artwork.color,
      };
      remaining = 0;
      break;
    }
    remaining -= travelLength;
  }

  if (artwork.fill && image && progress > artwork.sketchLength) {
    const cells = Math.min(
      artwork.fill.fillOrder.length,
      Math.floor(progress - artwork.sketchLength),
    );
    const { columns, cellSize, fillOrder } = artwork.fill;
    for (let index = 0; index < cells; index += 1) {
      const cell = fillOrder[index]!;
      const x = (cell % columns) * cellSize;
      const y = Math.floor(cell / columns) * cellSize;
      context.drawImage(
        image,
        x,
        y,
        cellSize,
        cellSize,
        artwork.bounds.x + x,
        artwork.bounds.y + y,
        cellSize,
        cellSize,
      );
    }
    if (cells > 0) {
      const cell = fillOrder[cells - 1]!;
      tip = {
        position: {
          x: artwork.bounds.x + (cell % columns) * cellSize + cellSize / 2,
          y: artwork.bounds.y + Math.floor(cell / columns) * cellSize + cellSize / 2,
        },
        angle: 0,
        penDown: true,
        color: artwork.color,
      };
    }
  } else if (artwork.fill && image && progress >= artwork.totalLength) {
    context.drawImage(image, artwork.bounds.x, artwork.bounds.y, artwork.bounds.width, artwork.bounds.height);
  }

  return tip;
}

function visiblePencilPath(
  segment: Artwork["strokes"][number],
  fraction: number,
): { points: Point[]; pressure: number[] } {
  const pressure = segment.pressure
    ? [...segment.pressure]
    : segment.points.map(() => 0.56);
  if (fraction >= 1) return { points: [...segment.points], pressure };

  const targetLength = segment.length * fraction;
  const points = [segment.points[0]!];
  const visiblePressure = [pressure[0] ?? 0.56];
  let traveled = 0;
  for (let index = 1; index < segment.points.length; index += 1) {
    const from = segment.points[index - 1]!;
    const to = segment.points[index]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (traveled + length < targetLength) {
      points.push(to);
      visiblePressure.push(pressure[index] ?? 0.56);
      traveled += length;
      continue;
    }
    const progress = length === 0 ? 0 : (targetLength - traveled) / length;
    points.push({
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    });
    const fromPressure = pressure[index - 1] ?? 0.56;
    const toPressure = pressure[index] ?? 0.56;
    visiblePressure.push(fromPressure + (toPressure - fromPressure) * progress);
    break;
  }
  return { points, pressure: visiblePressure };
}

function drawPencilPath(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  pressures: readonly number[],
  color: ColorValue,
  width: number,
  opacity: number,
): void {
  if (points.length < 2) return;
  context.save();
  context.strokeStyle = color;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index]!;
    const to = points[index + 1]!;
    const previous = points[Math.max(0, index - 1)]!;
    const next = points[Math.min(points.length - 1, index + 2)]!;
    const start = index === 0
      ? from
      : { x: (previous.x + from.x) / 2, y: (previous.y + from.y) / 2 };
    const end = index === points.length - 2
      ? to
      : { x: (to.x + next.x) / 2, y: (to.y + next.y) / 2 };
    const pressure = (pressures[index]! + pressures[index + 1]!) / 2;
    context.globalAlpha = opacity * (0.56 + pressure * 0.44);
    context.lineWidth = width * (0.56 + pressure * 0.92);
    context.beginPath();
    context.moveTo(start.x, start.y);
    if (points.length === 2) context.lineTo(end.x, end.y);
    else context.quadraticCurveTo(from.x, from.y, end.x, end.y);
    context.stroke();
  }
  context.restore();
}

function activeOperations(operations: readonly BoardOperation[]): readonly BoardOperation[] {
  let startIndex = 0;
  for (let index = 0; index < operations.length; index += 1) {
    const kind = operations[index]!.kind;
    if (kind === "clear-manual-board" || kind === "clear-all-board") startIndex = index + 1;
  }
  return operations.slice(startIndex);
}

function drawWriting(context: CanvasRenderingContext2D, layout: HandwritingLayout, cursor: number, viewTop: number, viewBottom: number) {
  const completed = Math.floor(Math.max(0, cursor));
  const fraction = Math.max(0, cursor - completed);
  let tip: ReturnType<typeof tipPosition> = null;
  for (const placement of layout.placements) {
    if (placement.baselineY + placement.lineHeight < viewTop) continue;
    if (placement.baselineY - placement.lineHeight > viewBottom) break;
    if (placement.codeIndex > completed || (placement.codeIndex === completed && fraction <= 0)) continue;
    const progress = placement.codeIndex < completed ? 1 : fraction;
    const sample = drawPartialGlyph(context, placement, progress);
    if (sample) tip = sample;
  }

  if (cursor >= 0 && fraction > 0) {
    let low = 0;
    let high = layout.placements.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (layout.placements[middle]!.codeIndex < completed) low = middle + 1;
      else high = middle;
    }
    const active = layout.placements[low]?.codeIndex === completed ? layout.placements[low] : undefined;
    if (active && active.baselineY >= viewTop && active.baselineY <= viewBottom) {
      tip = tipPosition(active, fraction);
    }
  }
  return tip;
}

function drawPointer(
  context: CanvasRenderingContext2D,
  point: Point,
  color: ColorValue,
  mode: HandVisualMode,
  handImage?: CanvasImageSource,
) {
  if (mode === "nothing") return;
  context.save();
  context.translate(point.x, point.y);
  if (mode === "marker-only") {
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 0, 4, 0, Math.PI * 2);
    context.fill();
  } else if (handImage) {
    context.globalCompositeOperation = "multiply";
    context.drawImage(handImage, -8, -9, 78, 70);
  } else {
    context.fillStyle = "#e7b895";
    context.strokeStyle = "#805943";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(6, 8, 8, 10, -0.3, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(-3, -23, 5, 28, 2);
    context.fill();
    context.fillStyle = "#323232";
    context.beginPath();
    context.moveTo(-3, -23);
    context.lineTo(-0.5, -30);
    context.lineTo(2, -23);
    context.closePath();
    context.fill();
  }
  context.restore();
}

export function renderBoard(options: BoardRenderOptions): void {
  const {
    context,
    operations,
    sourceLayout,
    writingCursor,
    backgroundColor,
    viewportWidth,
    viewportHeight,
    zoom,
    scrollLeft,
    scrollTop,
    handMode,
    images = {},
    handImage,
    writingActive,
    artworkQueue,
    activeArtworkId,
    artworkDistance,
    pixelRatio = window.devicePixelRatio || 1,
  } = options;
  const ratio = pixelRatio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, viewportWidth, viewportHeight);
  context.fillStyle = backgroundColor;
  context.fillRect(0, 0, viewportWidth, viewportHeight);
  context.setTransform(ratio * zoom, 0, 0, ratio * zoom, -scrollLeft * ratio, -scrollTop * ratio);
  const visibleTop = scrollTop / zoom;
  const visibleBottom = visibleTop + viewportHeight / zoom;
  let pointer = writingCursor > 0
    ? drawWriting(context, sourceLayout, writingCursor, visibleTop, visibleBottom)
    : null;

  for (const operation of activeOperations(operations)) {
    switch (operation.kind) {
      case "fill":
        context.fillStyle = operation.color;
        for (const span of operation.spans) context.fillRect(span.xStart, span.y, span.length, 1);
        break;
      case "stroke":
        if (operation.role === "eraser") {
          context.save();
          context.globalCompositeOperation = "destination-out";
          strokePath(context, operation.points, { ...operation.style, color: "#000000", opacity: 1 });
          context.restore();
        } else {
          strokePath(context, operation.points, operation.style);
        }
        break;
      case "shape":
        drawShape(context, operation);
        break;
      case "text":
        break;
      case "remove-text":
        break;
      case "artwork":
        {
          const queueIndex = artworkQueue.indexOf(operation.artwork.id);
          if (queueIndex > 0 || (queueIndex === 0 && activeArtworkId !== operation.artwork.id)) break;
          const progress = queueIndex === 0 ? artworkDistance : operation.artwork.totalLength;
          const image = operation.artwork.fill ? images[operation.artwork.fill.assetId] : undefined;
          const artworkTip = drawArtwork(context, operation.artwork, image, progress);
          if (queueIndex === 0) pointer = artworkTip;
        }
        break;
      case "clear-manual-board":
      case "clear-all-board":
        break;
    }
  }

  const activeTextIds = new Set(
    operations.flatMap((operation) => operation.kind === "remove-text" ? operation.targetIds : []),
  );
  for (const operation of activeOperations(operations)) {
    if (operation.kind === "text" && !activeTextIds.has(operation.object.id)) {
      drawText(context, operation.object);
    }
  }

  if (
    pointer &&
    pointer.position.y >= visibleTop &&
    pointer.position.y <= visibleBottom &&
    (writingActive || activeArtworkId !== null)
  ) {
    drawPointer(context, pointer.position, pointer.color, handMode, handImage);
  }
}

export function drawPreview(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  style: StrokeStyle,
  role: "pen" | "highlighter" | "eraser",
  shape?: ShapeOperation,
): void {
  if (shape) {
    drawShape(context, shape);
    return;
  }
  if (role === "eraser") {
    context.save();
    context.globalCompositeOperation = "destination-out";
    strokePath(context, points, { ...style, color: "#000000", opacity: 1 });
    context.restore();
  } else {
    strokePath(context, points, style);
  }
}
