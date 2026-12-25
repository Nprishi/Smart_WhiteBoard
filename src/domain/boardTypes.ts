export type BoardId = string;
export type OperationId = string;
export type AssetId = string;
export type ColorValue = string;

export interface Point {
  x: number;
  y: number;
}

export interface PointerPoint extends Point {
  pressure: number;
  timestamp: number;
  pointerType: "mouse" | "pen" | "touch";
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

export type Polyline = readonly Point[];
export type ToolId =
  | "pointer"
  | "pen"
  | "eraser"
  | "fill"
  | "text"
  | "highlighter"
  | "line"
  | "arrow"
  | "rectangle"
  | "ellipse";

export type ShapeKind = "line" | "arrow" | "rectangle" | "ellipse";
export type HandVisualMode = "hand-with-marker" | "marker-only" | "nothing";
export type ImageTraceMode = "black-and-white" | "animated" | "color";

export interface StrokeStyle {
  color: ColorValue;
  width: number;
  opacity: number;
}

export interface ShapeStyle extends StrokeStyle {
  fillColor: ColorValue | null;
}

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  color: ColorValue;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface ToolSettings {
  activeTool: ToolId;
  pen: StrokeStyle;
  highlighter: StrokeStyle;
  eraserWidth: number;
  text: TextStyle;
  shape: ShapeStyle;
}

export interface TextObject {
  id: OperationId;
  text: string;
  position: Point;
  style: TextStyle;
  measuredSize: Size;
}

export interface ImageAsset {
  id: AssetId;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface FillSpan {
  y: number;
  xStart: number;
  length: number;
}

export interface StrokeSegment {
  points: readonly Point[];
  length: number;
  pressure?: readonly number[];
  opacity?: number;
  travelAfter?: number;
}

export interface ArtworkFill {
  assetId: AssetId;
  columns: number;
  rows: number;
  cellSize: number;
  fillOrder: readonly number[];
}

export interface Artwork {
  id: OperationId;
  strokes: readonly StrokeSegment[];
  color: ColorValue;
  lineWidth: number;
  bounds: Rect;
  sketchLength: number;
  totalLength: number;
  fill: ArtworkFill | null;
}

export interface InkStrokeOperation {
  id: OperationId;
  kind: "stroke";
  points: readonly PointerPoint[];
  style: StrokeStyle;
  role: "pen" | "highlighter" | "eraser";
}

export interface ShapeOperation {
  id: OperationId;
  kind: "shape";
  shape: ShapeKind;
  start: Point;
  end: Point;
  style: ShapeStyle;
}

export interface TextOperation {
  id: OperationId;
  kind: "text";
  object: TextObject;
}

export interface RemoveTextOperation {
  id: OperationId;
  kind: "remove-text";
  targetIds: readonly OperationId[];
}

export interface FillOperation {
  id: OperationId;
  kind: "fill";
  color: ColorValue;
  spans: readonly FillSpan[];
}

export interface ArtworkOperation {
  id: OperationId;
  kind: "artwork";
  artwork: Artwork;
}

export interface ClearBoardOperation {
  id: OperationId;
  kind: "clear-manual-board";
}

export interface ClearAllBoardOperation {
  id: OperationId;
  kind: "clear-all-board";
  previousWriting: WritingAnimationState;
  previousArtworkQueue: readonly OperationId[];
  previousSourceDraft?: string;
}

export type BoardOperation =
  | InkStrokeOperation
  | ShapeOperation
  | TextOperation
  | RemoveTextOperation
  | FillOperation
  | ArtworkOperation
  | ClearBoardOperation
  | ClearAllBoardOperation;

export interface BoardDocument {
  schemaVersion: 1;
  id: BoardId;
  title: string;
  createdAt: string;
  updatedAt: string;
  canvasSize: Size;
  backgroundColor: ColorValue;
  operations: readonly BoardOperation[];
  historyCursor: number;
  assets: readonly ImageAsset[];
  writingSource: string;
}

export interface BoardHistoryState {
  operations: readonly BoardOperation[];
  cursor: number;
  cleanCursor: number;
}

export interface ExportedImageAsset extends ImageAsset {
  dataUrl: string;
}

export interface ExportedBoardDocument extends Omit<BoardDocument, "assets"> {
  assets: readonly ExportedImageAsset[];
}

export interface CanvasViewportState {
  zoom: number;
  scroll: Point;
  cssSize: Size;
  pixelRatio: number;
}

export interface AppSettings {
  theme: "light" | "dark";
  handVisualMode: HandVisualMode;
  writingSpeed: number;
  imageTraceMode: ImageTraceMode;
  toolSettings: ToolSettings;
}

export interface WritingAnimationState {
  status: "idle" | "running" | "paused" | "completed";
  sourceText: string;
  cursor: number;
  speed: number;
  penPauseRemaining: number;
  activeArtworkId: OperationId | null;
  artworkDistance: number;
}

export interface ArtworkProgress {
  artworkId: OperationId;
  distance: number;
  complete: boolean;
}

export interface GlyphPlacement {
  character: string;
  codeIndex: number;
  fontFamily: string;
  x: number;
  baselineY: number;
  width: number;
  lineHeight: number;
  color: ColorValue;
}

export interface GlyphPoint extends Point {}

export interface GlyphStroke {
  points: readonly GlyphPoint[];
}

export interface GlyphDefinition {
  character: string;
  strokes: readonly GlyphStroke[];
  advance: number;
}

export interface HandwritingSample {
  position: Point;
  angle: number;
  penDown: boolean;
  color: ColorValue;
}

export interface AnimationFrame {
  elapsedSeconds: number;
  writing: WritingAnimationState;
  artwork: ArtworkProgress | null;
  pointer: HandwritingSample | null;
}

export type SupportedTextFormat = "txt" | "java" | "md" | "pdf" | "docx" | "doc";
export type SupportedImageFormat = "png" | "jpg" | "jpeg" | "gif" | "bmp";

export type ImportResult<T> =
  | { ok: true; value: T }
  | { ok: false; fileName: string; message: string; cause?: string };

export interface ImportedText {
  text: string;
  sourceName: string;
  format: SupportedTextFormat;
}

export interface ImportedImage {
  asset: ImageAsset;
  blob: Blob;
}
