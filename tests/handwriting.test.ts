import { describe, expect, it } from "vitest";
import { layoutHandwriting } from "../src/services/handwriting/handwriting";

describe("handwriting layout", () => {
  it("measures glyph advances and baselines at the size used to draw them", () => {
    let activeFont = "";
    const makeMetrics = (width: number, ascent: number): TextMetrics => ({
      actualBoundingBoxAscent: ascent,
      actualBoundingBoxDescent: 4,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      alphabeticBaseline: 0,
      emHeightAscent: ascent,
      emHeightDescent: 4,
      hangingBaseline: 0,
      ideographicBaseline: 0,
      fontBoundingBoxAscent: ascent,
      fontBoundingBoxDescent: 4,
      width,
    });
    const context: Pick<CanvasRenderingContext2D, "font" | "measureText"> = {
      get font() {
        return activeFont;
      },
      set font(value: string) {
        activeFont = value;
      },
      measureText: (text) => {
        const fontSize = Number.parseFloat(activeFont);
        const width = text === "Mg" ? fontSize : fontSize * 0.6 * text.length;
        return makeMetrics(width, fontSize * 0.8);
      },
    };

    const layout = layoutHandwriting("W", 400, context, "Test Font");
    const glyph = layout.placements[0]!;
    const renderedGlyphWidth = glyph.lineHeight * 0.6;

    expect(glyph.width).toBeGreaterThanOrEqual(renderedGlyphWidth);
    expect(glyph.baselineY).toBeGreaterThanOrEqual(glyph.lineHeight * 0.8 + 5);
  });
});
