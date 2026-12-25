import type { Point } from "../../domain/boardTypes";

export const IMAGE_CELL_SIZE = 3;
const EDGE_THRESHOLD = 120;
const WEAK_EDGE_THRESHOLD = 52;

export interface ImageGeometry {
  width: number;
  height: number;
  grayscale: Uint8Array;
  threshold: number;
  paperTone: number;
  foregroundMask: Uint8Array;
  edgeStrokes: Point[][];
  gradientX: Int16Array;
  gradientY: Int16Array;
  gradientMagnitude: Uint16Array;
}

function toGrayscale(image: Pick<ImageData, "width" | "height" | "data">): Uint8Array {
  const gray = new Uint8Array(image.width * image.height);
  for (let index = 0; index < gray.length; index += 1) {
    const pixel = index * 4;
    gray[index] = Math.round(
      0.299 * image.data[pixel]! + 0.587 * image.data[pixel + 1]! + 0.114 * image.data[pixel + 2]!,
    );
  }
  return gray;
}

function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (const value of gray) histogram[value] = histogram[value]! + 1;

  let totalSum = 0;
  for (let level = 0; level < histogram.length; level += 1) {
    totalSum += level * histogram[level]!;
  }

  let weightBelow = 0;
  let sumBelow = 0;
  let bestVariance = -1;
  let threshold = 128;
  for (let level = 0; level < histogram.length; level += 1) {
    weightBelow += histogram[level]!;
    if (weightBelow === 0) continue;
    const weightAbove = gray.length - weightBelow;
    if (weightAbove === 0) break;
    sumBelow += level * histogram[level]!;
    const meanBelow = sumBelow / weightBelow;
    const meanAbove = (totalSum - sumBelow) / weightAbove;
    const variance = weightBelow * weightAbove * (meanBelow - meanAbove) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = level;
    }
  }
  return threshold;
}

function estimatePaperTone(gray: Uint8Array, foregroundMask: Uint8Array): number {
  const histogram = new Uint32Array(256);
  let foregroundCount = 0;
  for (let index = 0; index < gray.length; index += 1) {
    if (foregroundMask[index] === 0) continue;
    histogram[gray[index]!] = histogram[gray[index]!]! + 1;
    foregroundCount += 1;
  }
  if (foregroundCount === 0) return 255;
  const target = Math.ceil(foregroundCount * 0.02);
  let count = 0;
  for (let value = 255; value >= 0; value -= 1) {
    count += histogram[value]!;
    if (count >= target) return Math.max(80, value);
  }
  return 255;
}

function subjectMask(
  image: Pick<ImageData, "width" | "height" | "data">,
): Uint8Array {
  const { width, height, data } = image;
  const borderColor = [0, 0, 0];
  let borderSamples = 0;
  const addBorderSample = (x: number, y: number) => {
    const pixel = (y * width + x) * 4;
    for (let channel = 0; channel < borderColor.length; channel += 1) {
      borderColor[channel] = borderColor[channel]! + data[pixel + channel]!;
    }
    borderSamples += 1;
  };
  for (let x = 0; x < width; x += 1) {
    addBorderSample(x, 0);
    if (height > 1) addBorderSample(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    addBorderSample(0, y);
    if (width > 1) addBorderSample(width - 1, y);
  }
  for (let channel = 0; channel < borderColor.length; channel += 1) {
    borderColor[channel] = borderColor[channel]! / Math.max(1, borderSamples);
  }

  const background = new Uint8Array(width * height);
  const queue = new Int32Array(background.length);
  let tail = 0;
  const enqueue = (x: number, y: number) => {
    const index = y * width + x;
    if (background[index] !== 0) return;
    const pixel = index * 4;
    const colorDistance = Math.hypot(
      data[pixel]! - borderColor[0]!,
      data[pixel + 1]! - borderColor[1]!,
      data[pixel + 2]! - borderColor[2]!,
    );
    if (colorDistance > 64) return;
    background[index] = 1;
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

  let head = 0;
  while (head < tail) {
    const index = queue[head++]!;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  const foregroundMask = new Uint8Array(background.length);
  for (let index = 0; index < background.length; index += 1) {
    foregroundMask[index] = background[index] === 0 ? 1 : 0;
  }
  const foregroundCount = foregroundMask.reduce((sum, value) => sum + value, 0);
  if (foregroundCount < background.length * 0.08) foregroundMask.fill(1);
  return foregroundMask;
}

function blurForContours(gray: Uint8Array, width: number, height: number): Uint8Array {
  const blurred = new Uint8Array(gray.length);
  const kernel = [1, 2, 1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let weighted = 0;
      let weight = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const sampleY = y + dy;
        if (sampleY < 0 || sampleY >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const sampleX = x + dx;
          if (sampleX < 0 || sampleX >= width) continue;
          const sampleWeight = kernel[dy + 1]! * kernel[dx + 1]!;
          weighted += gray[sampleY * width + sampleX]! * sampleWeight;
          weight += sampleWeight;
        }
      }
      blurred[y * width + x] = Math.round(weighted / weight);
    }
  }
  return blurred;
}

function cellCenter(x: number, y: number): Point {
  return {
    x: x * IMAGE_CELL_SIZE + IMAGE_CELL_SIZE / 2,
    y: y * IMAGE_CELL_SIZE + IMAGE_CELL_SIZE / 2,
  };
}

function traceEdges(
  gray: Uint8Array,
  width: number,
  height: number,
  gradientX: Int16Array,
  gradientY: Int16Array,
  gradientMagnitude: Uint16Array,
): Point[][] {
  const blurred = blurForContours(gray, width, height);
  const candidates = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const at = (px: number, py: number) => blurred[py * width + px]!;
      const gx =
        at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) -
        at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy =
        at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) -
        at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      gradientX[index] = gx;
      gradientY[index] = gy;
      gradientMagnitude[index] = Math.round(Math.hypot(gx, gy));
    }
  }

  const edges = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const magnitude = gradientMagnitude[index]!;
      if (magnitude < WEAK_EDGE_THRESHOLD) continue;
      const angle = (Math.atan2(gradientY[index]!, gradientX[index]!) * 180) / Math.PI;
      const normalizedAngle = (angle + 180) % 180;
      let before: number;
      let after: number;
      if (normalizedAngle < 22.5 || normalizedAngle >= 157.5) {
        before = gradientMagnitude[index - 1]!;
        after = gradientMagnitude[index + 1]!;
      } else if (normalizedAngle < 67.5) {
        before = gradientMagnitude[index - width - 1]!;
        after = gradientMagnitude[index + width + 1]!;
      } else if (normalizedAngle < 112.5) {
        before = gradientMagnitude[index - width]!;
        after = gradientMagnitude[index + width]!;
      } else {
        before = gradientMagnitude[index - width + 1]!;
        after = gradientMagnitude[index + width - 1]!;
      }
      if (magnitude < before || magnitude < after) continue;
      candidates[index] = magnitude >= EDGE_THRESHOLD ? 2 : 1;
    }
  }

  const edgeQueue = new Int32Array(candidates.length);
  let edgeTail = 0;
  for (let index = 0; index < candidates.length; index += 1) {
    if (candidates[index] === 2) {
      edges[index] = 1;
      edgeQueue[edgeTail++] = index;
    }
  }
  let edgeHead = 0;
  while (edgeHead < edgeTail) {
    const index = edgeQueue[edgeHead++]!;
    const x = index % width;
    const y = Math.floor(index / width);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nextX = x + dx;
        const nextY = y + dy;
        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) continue;
        const nextIndex = nextY * width + nextX;
        if (edges[nextIndex] !== 0 || candidates[nextIndex] !== 1) continue;
        edges[nextIndex] = 1;
        edgeQueue[edgeTail++] = nextIndex;
      }
    }
  }

  const visited = new Uint8Array(edges.length);
  const dx = [1, 1, 0, -1, -1, -1, 0, 1];
  const dy = [0, 1, 1, 1, 0, -1, -1, -1];
  const degree = new Uint8Array(edges.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (edges[index] === 0) continue;
      for (let direction = 0; direction < dx.length; direction += 1) {
        if (edges[(y + dy[direction]!) * width + x + dx[direction]!] !== 0) {
          degree[index] = degree[index]! + 1;
        }
      }
    }
  }
  const strokes: Point[][] = [];

  const traceFrom = (startX: number, startY: number) => {
      let x = startX;
      let y = startY;
      let previousX = 0;
      let previousY = 0;
      const path: Point[] = [];
      visited[y * width + x] = 1;
      path.push(cellCenter(x, y));
      while (true) {
        let nextX = -1;
        let nextY = -1;
        let bestScore = -Infinity;
        const index = y * width + x;
        const tangentX = -gradientY[index]!;
        const tangentY = gradientX[index]!;
        const tangentLength = Math.max(1, Math.hypot(tangentX, tangentY));
        for (let direction = 0; direction < dx.length; direction += 1) {
          const candidateX = x + dx[direction]!;
          const candidateY = y + dy[direction]!;
          if (
            candidateX >= 0 && candidateY >= 0 && candidateX < width && candidateY < height &&
            edges[candidateY * width + candidateX] !== 0 &&
            visited[candidateY * width + candidateX] === 0
          ) {
            const stepX = dx[direction]!;
            const stepY = dy[direction]!;
            const tangentAlignment = Math.abs(
              (stepX * tangentX + stepY * tangentY) / (Math.hypot(stepX, stepY) * tangentLength),
            );
            const continuity = path.length < 2
              ? tangentAlignment
              : (stepX * previousX + stepY * previousY) / (Math.hypot(stepX, stepY) * Math.hypot(previousX, previousY));
            const branchPenalty = degree[candidateY * width + candidateX]! > 2 ? 0.18 : 0;
            const score = continuity * 0.72 + tangentAlignment * 0.28 - branchPenalty;
            if (score > bestScore) {
              nextX = candidateX;
              nextY = candidateY;
              bestScore = score;
            }
          }
        }
        if (nextX < 0) break;
        previousX = nextX - x;
        previousY = nextY - y;
        x = nextX;
        y = nextY;
        visited[y * width + x] = 1;
        path.push(cellCenter(x, y));
      }
      if (path.length >= 4) strokes.push(path);
  };

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (edges[index] !== 0 && visited[index] === 0 && degree[index]! <= 1) traceFrom(x, y);
    }
  }
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (edges[index] !== 0 && visited[index] === 0) traceFrom(x, y);
    }
  }
  return strokes;
}

export function extractImageGeometry(
  image: Pick<ImageData, "width" | "height" | "data">,
): ImageGeometry {
  const grayscale = toGrayscale(image);
  const gradientX = new Int16Array(grayscale.length);
  const gradientY = new Int16Array(grayscale.length);
  const gradientMagnitude = new Uint16Array(grayscale.length);
  const edgeStrokes = traceEdges(
    grayscale,
    image.width,
    image.height,
    gradientX,
    gradientY,
    gradientMagnitude,
  );
  const foregroundMask = subjectMask(image);
  return {
    width: image.width,
    height: image.height,
    grayscale,
    threshold: otsuThreshold(grayscale),
    paperTone: estimatePaperTone(grayscale, foregroundMask),
    foregroundMask,
    edgeStrokes,
    gradientX,
    gradientY,
    gradientMagnitude,
  };
}
