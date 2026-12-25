import { describe, expect, it } from "vitest";
import { extractImageGeometry } from "../src/services/artwork/imageGeometry";
import { buildPencilSketch } from "../src/services/artwork/pencilSketch";

function makeTonalPortrait(width: number, height: number, variant: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  const centerX = width * (variant === 0 ? 0.46 : 0.54);
  const centerY = height * (variant === 0 ? 0.48 : 0.44);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const dx = (x - centerX) / (width * 0.28);
      const dy = (y - centerY) / (height * 0.4);
      const face = dx * dx + dy * dy < 1 ? 1 : 0;
      const lightFalloff = Math.exp(-(dx * dx * 1.4 + dy * dy * 0.7));
      const eyes = (
        Math.exp(-(((x - centerX - width * 0.09) / 2.8) ** 2 + ((y - centerY) / 1.8) ** 2)) +
        Math.exp(-(((x - centerX + width * 0.09) / 2.8) ** 2 + ((y - centerY) / 1.8) ** 2))
      );
      const mouth = Math.exp(
        -(((x - centerX) / (width * 0.09)) ** 2 + ((y - centerY - height * 0.17) / 2) ** 2),
      );
      const texture = Math.sin((x + variant * 7) * 0.31) * Math.sin((y - variant * 5) * 0.23) * 8;
      const tone = Math.max(
        12,
        Math.min(255, 242 - face * (34 + lightFalloff * 34) - eyes * 155 - mouth * 105 + texture),
      );
      data[offset] = tone;
      data[offset + 1] = tone;
      data[offset + 2] = tone;
      data[offset + 3] = 255;
    }
  }
  return { width, height, data, colorSpace: "srgb" };
}

describe("human-like pencil sketch generation", () => {
  it("creates deterministic, pressure-varied strokes for different tonal references", () => {
    for (const variant of [0, 1]) {
      const geometry = extractImageGeometry(makeTonalPortrait(96, 112, variant));
      const strokes = buildPencilSketch(geometry, "animated");
      const repeatedStrokes = buildPencilSketch(geometry, "animated");
      const pressures = strokes.flatMap((stroke) => stroke.pressure);
      const centerIndex = Math.floor(geometry.height / 2) * geometry.width + Math.floor(geometry.width / 2);

      expect(geometry.paperTone).toBeGreaterThan(180);
      expect(geometry.foregroundMask[0]).toBe(0);
      expect(geometry.foregroundMask[centerIndex]).toBe(1);
      expect(strokes.length).toBeGreaterThan(0);
      expect(strokes).toEqual(repeatedStrokes);
      expect(Math.max(...pressures) - Math.min(...pressures)).toBeGreaterThan(0.25);
      expect(strokes.some((stroke) => stroke.opacity < 0.2)).toBe(true);
      expect(strokes.some((stroke) => stroke.points.length >= 4)).toBe(true);
      expect(
        strokes.flatMap((stroke) => stroke.points).every(
          (point) =>
            point.x >= 0 &&
            point.y >= 0 &&
            point.x <= geometry.width * 3 &&
            point.y <= geometry.height * 3,
        ),
      ).toBe(true);
    }
  });
});
