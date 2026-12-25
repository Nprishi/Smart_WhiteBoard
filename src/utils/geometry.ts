import type { Point, StrokeSegment } from "../domain/boardTypes";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function polylineLength(points: readonly Point[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    length += distance(points[index - 1]!, points[index]!);
  }
  return Math.max(length, 0.001);
}

export function samplePolyline(points: readonly Point[], progress: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0]!;

  const total = polylineLength(points);
  const target = clamp(progress, 0, 1) * total;
  let traveled = 0;

  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    const segmentLength = distance(from, to);
    if (traveled + segmentLength >= target || index === points.length - 1) {
      const ratio = segmentLength === 0 ? 0 : (target - traveled) / segmentLength;
      return {
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
      };
    }
    traveled += segmentLength;
  }
  return points.at(-1)!;
}

export function tangentAt(points: readonly Point[], progress: number): number {
  const from = samplePolyline(points, clamp(progress - 0.02, 0, 1));
  const to = samplePolyline(points, clamp(progress + 0.02, 0, 1));
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export function createStrokeSegment(points: readonly Point[]): StrokeSegment {
  return { points: [...points], length: polylineLength(points) };
}

export function rectangleOutline(width: number, height: number): Point[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
    { x: 0, y: 0 },
  ];
}

export type ShapePreset = "Circle" | "Rectangle" | "Square" | "Triangle" | "Box";

export function buildShapeStrokes(shape: ShapePreset): Point[][] {
  switch (shape) {
    case "Circle": {
      const radius = 80;
      return [[...Array.from({ length: 121 }, (_, index) => {
        const angle = (2 * Math.PI * index) / 120;
        return { x: radius + radius * Math.cos(angle), y: radius + radius * Math.sin(angle) };
      })]];
    }
    case "Rectangle":
      return [rectangleOutline(240, 150)];
    case "Square":
      return [rectangleOutline(160, 160)];
    case "Triangle":
      return [[
        { x: 120, y: 0 },
        { x: 240, y: 200 },
        { x: 0, y: 200 },
        { x: 120, y: 0 },
      ]];
    case "Box":
      return [
        rectangleOutline(180, 120).map((point) => ({ x: point.x, y: point.y + 50 })),
        rectangleOutline(180, 120).map((point) => ({ x: point.x + 60, y: point.y })),
        [{ x: 0, y: 50 }, { x: 60, y: 0 }],
        [{ x: 180, y: 50 }, { x: 240, y: 0 }],
        [{ x: 0, y: 170 }, { x: 60, y: 120 }],
        [{ x: 180, y: 170 }, { x: 240, y: 120 }],
      ];
  }
}

export function offsetStrokes(
  strokes: readonly (readonly Point[])[],
  dx: number,
  dy: number,
): Point[][] {
  return strokes.map((stroke) => stroke.map((point) => ({ x: point.x + dx, y: point.y + dy })));
}
