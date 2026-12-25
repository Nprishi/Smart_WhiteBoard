import { describe, expect, it } from "vitest";
import {
  A4_PAGE_HEIGHT,
  appendContinuedWriting,
} from "../src/utils/writingContinuation";

describe("continued writing", () => {
  it("appends directly to the existing last line", () => {
    expect(appendContinuedWriting("first\n\n", "second", "same-line")).toEqual({
      source: "firstsecond",
      cursor: 5,
    });
  });

  it("starts on a new line without adding a duplicate newline", () => {
    expect(appendContinuedWriting("first", "second", "new-line")).toEqual({
      source: "first\nsecond",
      cursor: 6,
    });
    expect(appendContinuedWriting("first\n", "second", "new-line")).toEqual({
      source: "first\nsecond",
      cursor: 6,
    });
  });

  it("advances to the next A4-height page and starts animation at the new text", () => {
    const layout = { currentBaseline: 100, firstBaseline: 20, lineHeight: 30 };
    const result = appendContinuedWriting("old", "new", "next-page", layout);
    const lineBreaks = result.cursor - "old".length;
    const nextBaseline = layout.currentBaseline + lineBreaks * layout.lineHeight;

    expect(result.source).toBe(`old${"\n".repeat(lineBreaks)}new`);
    expect(nextBaseline).toBeGreaterThanOrEqual(A4_PAGE_HEIGHT + layout.firstBaseline);
    expect(result.cursor).toBe(result.source.length - "new".length);
  });

  it("starts a first passage without requiring existing page layout", () => {
    expect(appendContinuedWriting("", "first", "next-page")).toEqual({
      source: "first",
      cursor: 0,
    });
  });
});
