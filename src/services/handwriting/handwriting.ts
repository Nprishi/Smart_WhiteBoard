import type { ColorValue, GlyphPlacement, HandwritingSample, Point } from "../../domain/boardTypes";
import { customGlyphStrokes } from "../../data/glyphs/customGlyphs";
import { polylineLength, samplePolyline, tangentAt } from "../../utils/geometry";

export const WRITING_FONT_FAMILY = "Segoe Print, Comic Sans MS, cursive";
export const WRITING_FONT_SIZE = 12;

const CODE_COLORS = {
  black: "#141414",
  green: "#168c41",
  yellow: "#be9100",
  blue: "#235fcd",
  red: "#d72d2d",
} as const;

export interface HandwritingLayout {
  placements: GlyphPlacement[];
  textBottomY: number;
  lineHeight: number;
}

function colorForLine(line: string): ColorValue {
  const trimmed = line.trim();
  if (/^(public\s+)?(abstract\s+|final\s+)?(class|interface|enum|record)\b/.test(trimmed)) {
    return CODE_COLORS.green;
  }
  if (/\b(public|private|protected)\b.*\(.*$/.test(line)) return CODE_COLORS.blue;
  if (
    /\b(int|long|double|float|boolean|char|String|byte|short|var|HashSet|ArrayList|List|Map)\b.*[;=]/.test(trimmed) &&
    !trimmed.includes("return ")
  ) {
    return CODE_COLORS.yellow;
  }
  if (/^(if|else|for|while|switch|case|return|throw|try|catch|finally|break|continue)\b/.test(trimmed)) {
    return CODE_COLORS.red;
  }
  if (trimmed.startsWith("import ")) return CODE_COLORS.green;
  return CODE_COLORS.black;
}

export function layoutHandwriting(
  text: string,
  width: number,
  context: CanvasRenderingContext2D,
  fontFamily = WRITING_FONT_FAMILY,
): HandwritingLayout {
  const font = `${WRITING_FONT_SIZE}px ${fontFamily}`;
  context.font = font;
  const referenceMetrics = context.measureText("Mg");
  const glyphHeight = Math.max(
    22,
    Math.round((referenceMetrics.actualBoundingBoxAscent || WRITING_FONT_SIZE) * 1.05),
  );
  context.font = `${glyphHeight}px ${fontFamily}`;
  const metrics = context.measureText("Mg");
  const ascent = Math.max(1, metrics.actualBoundingBoxAscent || glyphHeight);
  const lineHeight = Math.max(metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent + 1, glyphHeight + 14);
  const availableWidth = Math.max(120, width - 40);
  const placements: GlyphPlacement[] = [];
  let baselineY = 5 + ascent;
  let x = 5;
  let codeIndex = 0;

  for (const line of text.split("\n")) {
    const color = colorForLine(line);
    for (const character of line.split("")) {
      const metricWidth = context.measureText(character).width;
      const advance = character === " "
        ? Math.max(10, Math.round(glyphHeight * 0.45))
        : Math.max(10, Math.ceil((metricWidth || glyphHeight * 0.6) * 1.08 + 1));
      if (x + advance > availableWidth && x > 5) {
        x = 5;
        baselineY += lineHeight;
      }
      placements.push({
        character,
        codeIndex,
        fontFamily,
        x,
        baselineY,
        width: advance,
        lineHeight: glyphHeight,
        color,
      });
      x += advance;
      codeIndex += 1;
    }
    codeIndex += 1;
    x = 5;
    baselineY += lineHeight;
  }

  return { placements, textBottomY: baselineY, lineHeight };
}

function drawFallbackGlyph(
  context: CanvasRenderingContext2D,
  placement: GlyphPlacement,
  fraction: number,
): HandwritingSample | null {
  if (fraction <= 0) return null;
  const height = placement.lineHeight;
  const top = placement.baselineY - height - 2;
  context.save();
  context.font = `${height}px ${placement.fontFamily}`;
  context.fillStyle = placement.color;
  context.beginPath();
  context.rect(placement.x, top, placement.width * fraction, height + 8);
  context.clip();
  context.fillText(placement.character, placement.x, placement.baselineY);
  context.restore();

  return {
    position: { x: placement.x + placement.width * fraction, y: placement.baselineY - height * 0.35 },
    angle: 0,
    penDown: true,
    color: placement.color,
  };
}

export function drawPartialGlyph(
  context: CanvasRenderingContext2D,
  placement: GlyphPlacement,
  fraction: number,
): HandwritingSample | null {
  const strokes = placement.fontFamily === "Segoe Print"
    ? customGlyphStrokes[placement.character]
    : undefined;
  if (!strokes || strokes.length === 0) return drawFallbackGlyph(context, placement, fraction);
  if (fraction <= 0) return null;

  const allLengths = strokes.map(polylineLength);
  const totalLength = allLengths.reduce((sum, length) => sum + length, 0);
  let remaining = Math.min(1, fraction) * totalLength;
  const top = placement.baselineY - placement.lineHeight * 0.82;
  let lastSample: HandwritingSample | null = null;
  context.save();
  context.strokeStyle = placement.color;
  context.lineWidth = Math.max(2.1, placement.lineHeight * 0.115);
  context.lineCap = "round";
  context.lineJoin = "round";

  for (let index = 0; index < strokes.length && remaining > 0; index += 1) {
    const stroke = strokes[index]!;
    const length = allLengths[index]!;
    const strokeFraction = Math.min(1, remaining / length);
    const segmentCount = Math.max(8, Math.ceil(length * 45 * strokeFraction));
    context.beginPath();

    for (let step = 0; step <= segmentCount; step += 1) {
      const point = samplePolyline(stroke, (step / segmentCount) * strokeFraction);
      const x = placement.x + point.x * placement.width;
      const y = top + point.y * placement.lineHeight;
      if (step === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();

    const tip = samplePolyline(stroke, strokeFraction);
    lastSample = {
      position: {
        x: placement.x + tip.x * placement.width,
        y: top + tip.y * placement.lineHeight,
      },
      angle: tangentAt(stroke, strokeFraction),
      penDown: true,
      color: placement.color,
    };
    remaining -= length;
  }

  context.restore();
  return lastSample;
}

export function tipPosition(
  placement: GlyphPlacement,
  fraction: number,
): HandwritingSample | null {
  const strokes = placement.fontFamily === "Segoe Print"
    ? customGlyphStrokes[placement.character]
    : undefined;
  if (!strokes || strokes.length === 0) {
    return {
      position: {
        x: placement.x + placement.width * fraction,
        y: placement.baselineY - placement.lineHeight * 0.35,
      },
      angle: 0,
      penDown: true,
      color: placement.color,
    };
  }

  const lengths = strokes.map(polylineLength);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let remaining = Math.max(0, Math.min(1, fraction)) * total;
  let strokeIndex = 0;
  while (strokeIndex < lengths.length - 1 && remaining > lengths[strokeIndex]!) {
    remaining -= lengths[strokeIndex]!;
    strokeIndex += 1;
  }
  const stroke = strokes[strokeIndex]!;
  const strokeFraction = Math.min(1, remaining / lengths[strokeIndex]!);
  const point: Point = samplePolyline(stroke, strokeFraction);
  return {
    position: {
      x: placement.x + point.x * placement.width,
      y: placement.baselineY - placement.lineHeight * 0.82 + point.y * placement.lineHeight,
    },
    angle: tangentAt(stroke, strokeFraction),
    penDown: true,
    color: placement.color,
  };
}
