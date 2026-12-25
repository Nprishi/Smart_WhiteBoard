import type {
  Artwork,
  ArtworkOperation,
  ImageAsset,
  ImageTraceMode,
  Point,
} from "../../domain/boardTypes";
import { traceImage, IMAGE_CELL_SIZE } from "./imageTracing";
import { createStrokeSegment } from "../../utils/geometry";
import { createBoardId, createOperationId } from "../../utils/ids";

async function createColorAsset(
  colorGrid: ImageData,
): Promise<Blob> {
  const output = document.createElement("canvas");
  output.width = colorGrid.width;
  output.height = colorGrid.height;
  const outputContext = output.getContext("2d");
  if (!outputContext) throw new Error("Could not prepare the traced image colors.");
  outputContext.putImageData(colorGrid, 0, 0);
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode the traced image."));
    }, "image/png");
  });
}

export async function createImageArtwork(
  file: File,
  position: Point,
  mode: ImageTraceMode,
): Promise<{ asset: ImageAsset; blob: Blob; operation: ArtworkOperation }> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a supported image file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("The image file is larger than 20 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const trace = await traceImage(bitmap, mode);
    const assetId = createBoardId();
    const rawStrokes = trace.strokes.map((stroke) => ({
      ...createStrokeSegment(
        stroke.points.map((point) => ({ x: point.x + position.x, y: point.y + position.y })),
      ),
      pressure: stroke.pressure,
      opacity: stroke.opacity,
    }));
    const strokes = rawStrokes.map((stroke, index) => {
      const currentEnd = stroke.points.at(-1)!;
      const nextStart = rawStrokes[index + 1]?.points[0];
      const gap = nextStart
        ? Math.hypot(nextStart.x - currentEnd.x, nextStart.y - currentEnd.y)
        : 0;
      return {
        ...stroke,
        travelAfter: nextStart ? Math.min(5, 1 + gap * 0.06) : 0,
      };
    });
    const sketchLength = strokes.reduce(
      (sum, stroke) => sum + stroke.length + (stroke.travelAfter ?? 0),
      0,
    );
    const fillLength = trace.colorGrid ? trace.fillOrder.length : 0;
    const artwork: Artwork = {
      id: createOperationId(),
      strokes,
      color: "#141414",
      lineWidth: mode === "black-and-white" ? 1.45 : 1.2,
      bounds: {
        x: position.x,
        y: position.y,
        width: trace.columns * IMAGE_CELL_SIZE,
        height: trace.rows * IMAGE_CELL_SIZE,
      },
      sketchLength,
      totalLength: sketchLength + fillLength,
      fill: trace.colorGrid
        ? {
            assetId,
            columns: trace.columns,
            rows: trace.rows,
            cellSize: IMAGE_CELL_SIZE,
            fillOrder: trace.fillOrder,
          }
        : null,
    };
    const asset: ImageAsset = {
      id: assetId,
      fileName: file.name,
      mimeType: trace.colorGrid ? "image/png" : file.type,
      width: bitmap.width,
      height: bitmap.height,
    };
    const blob = trace.colorGrid
      ? await createColorAsset(trace.colorGrid)
      : file;
    return {
      asset,
      blob,
      operation: { id: createOperationId(), kind: "artwork", artwork },
    };
  } finally {
    bitmap.close();
  }
}
