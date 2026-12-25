export const A4_PAGE_HEIGHT = 1123;

export type ContinuationMode = "new-line" | "same-line" | "next-page";

export interface ContinuationLayout {
  currentBaseline: number;
  firstBaseline: number;
  lineHeight: number;
}

export interface ContinuedWriting {
  source: string;
  cursor: number;
}

export function appendContinuedWriting(
  previousText: string,
  newText: string,
  mode: ContinuationMode,
  layout?: ContinuationLayout,
): ContinuedWriting {
  if (!previousText) return { source: newText, cursor: 0 };

  if (mode === "same-line") {
    const source = previousText.replace(/\n+$/, "") + newText;
    return { source, cursor: source.length - newText.length };
  }

  let separator: string;
  if (mode === "new-line") {
    separator = previousText.endsWith("\n") ? "" : "\n";
  } else {
    if (!layout || layout.lineHeight <= 0) {
      throw new Error("Next-page continuation requires valid writing layout metrics.");
    }
    const targetBaseline =
      (Math.floor(layout.currentBaseline / A4_PAGE_HEIGHT) + 1) * A4_PAGE_HEIGHT +
      layout.firstBaseline;
    const lineBreaks = Math.max(
      1,
      Math.ceil((targetBaseline - layout.currentBaseline) / layout.lineHeight),
    );
    separator = "\n".repeat(lineBreaks);
  }

  return {
    source: previousText + separator + newText,
    cursor: previousText.length + separator.length,
  };
}
