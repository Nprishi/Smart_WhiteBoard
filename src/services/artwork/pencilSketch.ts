import type { Point } from "../../domain/boardTypes";
import { IMAGE_CELL_SIZE, type ImageGeometry } from "./imageGeometry";

export interface PencilStroke {
  points: Point[];
  pressure: number[];
  opacity: number;
}

type PencilMode = "animated" | "black-and-white";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createRandom(geometry: ImageGeometry): () => number {
  let seed = 2166136261;
  const stride = Math.max(1, Math.floor(geometry.grayscale.length / 512));
  for (let index = 0; index < geometry.grayscale.length; index += stride) {
    seed = Math.imul(seed ^ geometry.grayscale[index]!, 16777619);
  }
  if (seed === 0) seed = 0x6d2b79f5;
  return () => {
    seed += 0x6d2b79f5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothContour(points: readonly Point[]): Point[] {
  if (points.length < 3) return points.map((point) => ({ ...point }));
  return points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return { ...point };
    const previous = points[index - 1]!;
    const next = points[index + 1]!;
    return {
      x: previous.x * 0.25 + point.x * 0.5 + next.x * 0.25,
      y: previous.y * 0.25 + point.y * 0.5 + next.y * 0.25,
    };
  });
}

function grayscaleAt(geometry: ImageGeometry, point: Point): number {
  const x = clamp(Math.floor(point.x / IMAGE_CELL_SIZE), 0, geometry.width - 1);
  const y = clamp(Math.floor(point.y / IMAGE_CELL_SIZE), 0, geometry.height - 1);
  return geometry.grayscale[y * geometry.width + x]!;
}

function localToneMean(geometry: ImageGeometry, x: number, y: number): number {
  let total = 0;
  let samples = 0;
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const sampleX = x + dx;
      const sampleY = y + dy;
      if (sampleX < 0 || sampleY < 0 || sampleX >= geometry.width || sampleY >= geometry.height) continue;
      total += geometry.grayscale[sampleY * geometry.width + sampleX]!;
      samples += 1;
    }
  }
  return samples > 0 ? total / samples : 255;
}

function localShade(geometry: ImageGeometry, x: number, y: number, tone: number): number {
  if (geometry.foregroundMask[y * geometry.width + x] === 0) return 0;
  const absoluteShade = clamp((geometry.paperTone - tone) / geometry.paperTone, 0, 1);
  const localContrast = clamp((localToneMean(geometry, x, y) - tone - 5) / 58, 0, 1);
  return Math.max(absoluteShade * 0.75, localContrast);
}

function pressureAt(geometry: ImageGeometry, point: Point, random: () => number): number {
  const x = clamp(Math.floor(point.x / IMAGE_CELL_SIZE), 0, geometry.width - 1);
  const y = clamp(Math.floor(point.y / IMAGE_CELL_SIZE), 0, geometry.height - 1);
  const darkness = localShade(geometry, x, y, grayscaleAt(geometry, point));
  return clamp(0.24 + darkness * 0.68 + (random() - 0.5) * 0.12, 0.18, 1);
}

function makeStroke(
  points: Point[],
  geometry: ImageGeometry,
  random: () => number,
  opacity: number,
): PencilStroke {
  return {
    points,
    pressure: points.map((point) => pressureAt(geometry, point, random)),
    opacity: clamp(opacity, 0.06, 0.85),
  };
}

function offsetContour(points: readonly Point[], random: () => number): Point[] {
  return points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return { ...point };
    const previous = points[index - 1]!;
    const next = points[index + 1]!;
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const offset = (random() - 0.5) * 0.9;
    return {
      x: point.x - (dy / length) * offset,
      y: point.y + (dx / length) * offset,
    };
  });
}

function averageDarkness(points: readonly Point[], geometry: ImageGeometry): number {
  if (points.length === 0) return 0;
  const darkness = points.reduce(
    (sum, point) => {
      const x = clamp(Math.floor(point.x / IMAGE_CELL_SIZE), 0, geometry.width - 1);
      const y = clamp(Math.floor(point.y / IMAGE_CELL_SIZE), 0, geometry.height - 1);
      return sum + localShade(geometry, x, y, grayscaleAt(geometry, point));
    },
    0,
  );
  return darkness / points.length;
}

function makeHatch(
  geometry: ImageGeometry,
  x: number,
  y: number,
  angle: number,
  darkness: number,
  random: () => number,
  crossHatch: boolean,
): PencilStroke | null {
  const centerX = x * IMAGE_CELL_SIZE + IMAGE_CELL_SIZE / 2;
  const centerY = y * IMAGE_CELL_SIZE + IMAGE_CELL_SIZE / 2;
  const length = crossHatch ? 6 + darkness * 9 : 8 + darkness * 12;
  const curve = (random() - 0.5) * (crossHatch ? 1.1 : 1.7);
  const phase = random() * Math.PI * 2;
  const directionX = Math.cos(angle);
  const directionY = Math.sin(angle);
  const normalX = -directionY;
  const normalY = directionX;
  const points = Array.from({ length: 5 }, (_, index) => {
    const progress = index / 4;
    const curveOffset = Math.sin(Math.PI * progress) * curve +
      Math.sin(2 * Math.PI * progress + phase) * 0.12;
    return {
      x: clamp(
        centerX + directionX * (progress - 0.5) * length + normalX * curveOffset,
        0,
        geometry.width * IMAGE_CELL_SIZE,
      ),
      y: clamp(
        centerY + directionY * (progress - 0.5) * length + normalY * curveOffset,
        0,
        geometry.height * IMAGE_CELL_SIZE,
      ),
    };
  });
  if (points.some((point) => {
    const pixelX = clamp(Math.floor(point.x / IMAGE_CELL_SIZE), 0, geometry.width - 1);
    const pixelY = clamp(Math.floor(point.y / IMAGE_CELL_SIZE), 0, geometry.height - 1);
    return geometry.foregroundMask[pixelY * geometry.width + pixelX] === 0;
  })) return null;
  const opacity = crossHatch
    ? 0.12 + darkness * 0.36
    : 0.16 + darkness * 0.42;
  return makeStroke(points, geometry, random, opacity);
}

export function buildPencilSketch(
  geometry: ImageGeometry,
  mode: PencilMode,
): PencilStroke[] {
  const random = createRandom(geometry);
  const construction: PencilStroke[] = [];
  const contours: PencilStroke[] = [];
  const hatching: PencilStroke[] = [];
  const crossHatching: PencilStroke[] = [];
  const refinements: PencilStroke[] = [];
  const constructionRate = mode === "animated" ? 0.28 : 0.18;
  const hatchRate = mode === "animated" ? 0.68 : 0.82;

  for (const path of geometry.edgeStrokes) {
    const contour = smoothContour(path);
    const darkness = averageDarkness(contour, geometry);
    if (contour.length >= 7 && random() < constructionRate) {
      construction.push(makeStroke(offsetContour(contour, random), geometry, random, 0.1));
    }
    contours.push(makeStroke(contour, geometry, random, 0.28 + darkness * 0.18));
    if (contour.length >= 12 && random() < 0.1) {
      refinements.push(makeStroke(contour, geometry, random, 0.18 + darkness * 0.1));
    }
  }

  for (let y = 2; y < geometry.height - 2; y += 3) {
    for (let x = 2; x < geometry.width - 2; x += 3) {
      const index = y * geometry.width + x;
      const tone = geometry.grayscale[index]!;
      const darkness = localShade(geometry, x, y, tone);
      if (darkness < 0.1 || random() > darkness * hatchRate) continue;

      const gx = geometry.gradientX[index]!;
      const gy = geometry.gradientY[index]!;
      const gradientMagnitude = geometry.gradientMagnitude[index]!;
      const contourAngle = gradientMagnitude > 80
        ? Math.atan2(gy, gx) + Math.PI / 2
        : random() * Math.PI * 2;
      const angle = contourAngle + (random() - 0.5) * 0.7;
      const hatch = makeHatch(geometry, x, y, angle, darkness, random, false);
      if (hatch) hatching.push(hatch);

      if (darkness > 0.58 && random() < 0.32) {
        const crossHatch = makeHatch(
          geometry,
          x,
          y,
          angle + Math.PI / 3,
          darkness,
          random,
          true,
        );
        if (crossHatch) crossHatching.push(crossHatch);
      }
    }
  }

  return [...construction, ...contours, ...hatching, ...crossHatching, ...refinements];
}
