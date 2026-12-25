import type { FillSpan } from "../../domain/boardTypes";

const PIXEL_LIMIT = 4_000_000;

export interface FillRaster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

function matches(
  data: Uint8ClampedArray,
  index: number,
  target: readonly number[],
  tolerance: number,
): boolean {
  const offset = index * 4;
  return (
    Math.abs(data[offset]! - target[0]!) <= tolerance &&
    Math.abs(data[offset + 1]! - target[1]!) <= tolerance &&
    Math.abs(data[offset + 2]! - target[2]!) <= tolerance &&
    Math.abs(data[offset + 3]! - target[3]!) <= tolerance
  );
}

export function floodFillVisiblePixels(
  source: FillRaster,
  startX: number,
  startY: number,
  replacement: readonly number[],
  deviceScale: number,
  zoom: number,
  scrollLeft: number,
  scrollTop: number,
  tolerance = 18,
): FillSpan[] {
  const { width, height, data } = source;
  const pixelCount = width * height;
  if (pixelCount > PIXEL_LIMIT) {
    throw new Error("The visible canvas is too large to fill safely. Zoom in and try again.");
  }
  const x = Math.floor(startX);
  const y = Math.floor(startY);
  if (x < 0 || y < 0 || x >= width || y >= height) return [];

  const targetIndex = y * width + x;
  const target = [
    data[targetIndex * 4]!,
    data[targetIndex * 4 + 1]!,
    data[targetIndex * 4 + 2]!,
    data[targetIndex * 4 + 3]!,
  ];
  if (target.every((channel, index) => channel === replacement[index])) return [];

  const visited = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  const spans: FillSpan[] = [];
  let head = 0;
  let tail = 0;
  queue[tail++] = targetIndex;
  visited[targetIndex] = 2;

  while (head < tail) {
    const seed = queue[head++]!;
    const row = Math.floor(seed / width);
    const seedX = seed - row * width;
    if (visited[seed] === 1 || !matches(data, seed, target, tolerance)) continue;

    let left = seedX;
    while (left > 0) {
      const index = row * width + left - 1;
      if (visited[index] === 1 || !matches(data, index, target, tolerance)) break;
      left -= 1;
    }

    let right = seedX;
    while (right + 1 < width) {
      const index = row * width + right + 1;
      if (visited[index] === 1 || !matches(data, index, target, tolerance)) break;
      right += 1;
    }

    for (let fillX = left; fillX <= right; fillX += 1) {
      const index = row * width + fillX;
      visited[index] = 1;
    }

    spans.push({
      y: Math.round((row / deviceScale + scrollTop) / zoom),
      xStart: (left / deviceScale + scrollLeft) / zoom,
      length: (right - left + 1) / (deviceScale * zoom),
    });

    for (const neighborY of [row - 1, row + 1]) {
      if (neighborY < 0 || neighborY >= height) continue;
      for (let neighborX = left; neighborX <= right; neighborX += 1) {
        const index = neighborY * width + neighborX;
        const targetPixel = matches(data, index, target, tolerance);
        if (targetPixel && visited[index] === 0) {
          visited[index] = 2;
          queue[tail++] = index;
        }
      }
    }
  }

  return spans.sort((left, right) => left.y - right.y || left.xStart - right.xStart);
}
