import { describe, expect, it } from "vitest";
import { floodFillVisiblePixels } from "../src/services/canvas/floodFill";

function enclosedRaster(): { width: number; height: number; data: Uint8ClampedArray } {
  const width = 5;
  const height = 5;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const wall = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      data[offset] = wall ? 0 : 255;
      data[offset + 1] = wall ? 0 : 255;
      data[offset + 2] = wall ? 0 : 255;
      data[offset + 3] = 255;
    }
  }
  return { width, height, data };
}

describe("floodFillVisiblePixels", () => {
  it("fills only the connected region and maps its raster runs to board coordinates", () => {
    const spans = floodFillVisiblePixels(
      enclosedRaster(),
      2,
      2,
      [30, 80, 200, 255],
      1,
      1,
      0,
      0,
    );

    expect(spans).toHaveLength(3);
    expect(spans).toEqual([
      { y: 1, xStart: 1, length: 3 },
      { y: 2, xStart: 1, length: 3 },
      { y: 3, xStart: 1, length: 3 },
    ]);
  });

  it("does not create spans when the replacement already matches the selected region", () => {
    expect(
      floodFillVisiblePixels(enclosedRaster(), 2, 2, [255, 255, 255, 255], 1, 1, 0, 0),
    ).toEqual([]);
  });
});
