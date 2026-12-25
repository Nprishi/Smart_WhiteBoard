import { extractImageGeometry, IMAGE_CELL_SIZE } from "./imageGeometry";
import { buildPencilSketch, type PencilStroke } from "./pencilSketch";
import { rectangleOutline } from "../../utils/geometry";

export { IMAGE_CELL_SIZE } from "./imageGeometry";
export const IMAGE_MAX_COLUMNS = 140;
export const IMAGE_MAX_ROWS = 120;

export interface TracedImage {
  strokes: PencilStroke[];
  columns: number;
  rows: number;
  colorGrid: ImageData | null;
  fillOrder: number[];
}

function gridSize(width: number, height: number): { columns: number; rows: number } {
  let columns = IMAGE_MAX_COLUMNS;
  let rows = Math.round((columns * height) / width);
  if (rows > IMAGE_MAX_ROWS) {
    rows = IMAGE_MAX_ROWS;
    columns = Math.round((rows * width) / height);
  }
  return { columns: Math.max(1, columns), rows: Math.max(1, rows) };
}

function canvasImageData(image: CanvasImageSource, width: number, height: number): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create an image-processing canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

function isBackdrop(data: Uint8ClampedArray, pixel: number): boolean {
  const alpha = data[pixel + 3]!;
  const red = data[pixel]!;
  const green = data[pixel + 1]!;
  const blue = data[pixel + 2]!;
  return alpha < 128 || Math.min(red, green, blue) >= 235;
}

function removeConnectedBackdrop(image: ImageData): void {
  const { width, height, data } = image;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number) => {
    const index = y * width + x;
    if (visited[index] !== 0 || !isBackdrop(data, index * 4)) return;
    visited[index] = 1;
    queue[tail++] = index;
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    if (height > 1) enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(0, y);
    if (width > 1) enqueue(width - 1, y);
  }

  while (head < tail) {
    const index = queue[head++]!;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  for (let index = 0; index < visited.length; index += 1) {
    if (visited[index] !== 0) data[index * 4 + 3] = 0;
  }
}

function colorKey(data: Uint8ClampedArray, pixel: number): number {
  return ((data[pixel]! >> 4) << 8) | ((data[pixel + 1]! >> 4) << 4) | (data[pixel + 2]! >> 4);
}

function colorRegionOrder(image: ImageData, columns: number, rows: number): number[] {
  const cellCount = columns * rows;
  const keys = new Int32Array(cellCount);
  const visible = new Uint8Array(cellCount);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = row * columns + column;
      const pixel = ((row * IMAGE_CELL_SIZE + 1) * image.width + column * IMAGE_CELL_SIZE + 1) * 4;
      visible[cell] = image.data[pixel + 3]! > 0 ? 1 : 0;
      keys[cell] = colorKey(image.data, pixel);
    }
  }

  const done = new Uint8Array(cellCount);
  const order: number[] = [];
  const queue = new Int32Array(cellCount);
  const neighbors = [-1, 1, -columns, columns];

  for (let start = 0; start < cellCount; start += 1) {
    if (done[start] !== 0 || visible[start] === 0) continue;
    let head = 0;
    let tail = 0;
    const region: number[] = [];
    queue[tail++] = start;
    done[start] = 1;

    while (head < tail) {
      const cell = queue[head++]!;
      region.push(cell);
      const x = cell % columns;
      const y = Math.floor(cell / columns);
      for (const offset of neighbors) {
        const next = cell + offset;
        if (next < 0 || next >= cellCount) continue;
        if ((offset === -1 && x === 0) || (offset === 1 && x === columns - 1)) continue;
        if (done[next] !== 0 || visible[next] === 0 || keys[next] !== keys[start]) continue;
        const nextY = Math.floor(next / columns);
        if (Math.abs(nextY - y) > 1) continue;
        done[next] = 1;
        queue[tail++] = next;
      }
    }
    region.sort((a, b) => a - b);
    order.push(...region);
  }
  return order;
}

export async function traceImage(
  source: ImageBitmap,
  mode: "black-and-white" | "animated" | "color",
): Promise<TracedImage> {
  const { columns, rows } = gridSize(source.width, source.height);
  const grayImage = canvasImageData(source, columns, rows);
  const geometry = extractImageGeometry(grayImage);
  const strokes = mode === "color"
    ? geometry.edgeStrokes.map((points) => ({
        points,
        pressure: points.map(() => 0.48),
        opacity: 0.42,
      }))
    : buildPencilSketch(geometry, mode);

  if (mode !== "color") {
    return { strokes, columns, rows, colorGrid: null, fillOrder: [] };
  }

  const width = columns * IMAGE_CELL_SIZE;
  const height = rows * IMAGE_CELL_SIZE;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = width;
  colorCanvas.height = height;
  const context = colorCanvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create an image color canvas.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  const colorGrid = context.getImageData(0, 0, width, height);
  removeConnectedBackdrop(colorGrid);

  const fallbackPoints = rectangleOutline(width, height);
  const tracedStrokes: PencilStroke[] = strokes.length > 0
    ? strokes
    : [{
        points: fallbackPoints,
        pressure: fallbackPoints.map(() => 0.48),
        opacity: 0.42,
      }];

  return {
    strokes: tracedStrokes,
    columns,
    rows,
    colorGrid,
    fillOrder: colorRegionOrder(colorGrid, columns, rows),
  };
}
