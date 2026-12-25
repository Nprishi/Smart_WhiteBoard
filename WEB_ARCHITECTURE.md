# Smart WhiteBoard Web Architecture

## Status and scope

This is the approved Phase 2/3 architecture baseline for migrating the Swing application to React, TypeScript, Vite, Tailwind CSS, HTML Canvas, and Lucide React. The web implementation is complete. `CodeWriter.java` was used only as a migration reference and was removed at the user's request; `Hand.png` remains as the original pointer-asset reference.

The migration remains frontend-only unless a specifically approved feature proves it needs a service. There is no existing server/API/database contract. Browser-local persistence is not cloud synchronization.

The full source feature checklist and class-by-class mapping are in [MIGRATION_REPORT.md](./MIGRATION_REPORT.md). This document resolves the target architecture and implementation sequence while calling out decisions that must not be silently guessed.

## 1. Architecture decisions

1. **One Vite SPA, no router.** The current desktop app has one main screen and no routes. React Router would add no value now; use a single responsive app shell.
2. **Retained board document, Canvas renderer.** Store editable board operations and assets as typed data, then render them to Canvas. Do not treat the visible canvas bitmap as the only source of truth; retained data is required for resize, high-DPI redraw, undo/redo, persistence, and export.
3. **UI state and board state are separate.** React owns tool selection, settings, menus, theme, zoom, and animation controls. A board reducer owns committed operations and history. High-frequency pointer samples stay in refs; animation progress is updated at a throttled cadence.
4. **Canvas is layered.** A base canvas renders the retained board and a transparent overlay renders active stroke/shape previews. The current implementation redraws the retained scene when document, viewport, or animation state changes; further caching should be driven by profiling.
5. **Explicit coordinate transforms.** Keep document coordinates independent of CSS pixels and backing-store pixels. Convert pointer coordinates through the scroll viewport and zoom; scale backing stores by `devicePixelRatio`.
6. **History covers all user edits.** Use a typed operation timeline with a history cursor. Undo/redo must include strokes, erasing, fill, text, shapes, images, and clear operations. Animation progress is not a user-edit operation and has separate controls.
7. **Native browser storage, no persistence dependency.** Use IndexedDB directly for board documents and binary assets. Offer versioned JSON import/export and PNG export.
8. **Image and text processing stays local.** Use browser APIs and isolated import/processing services. Run expensive image tracing and document parsing in Web Workers where library support allows.
9. **No unnecessary application libraries.** Use React, TypeScript, Vite, Tailwind, and Lucide as requested. Add format-specific packages only for formats the browser does not support natively.
10. **Responsive UI and input.** Use CSS/Tailwind layouts, pointer events for mouse/touch/stylus, pointer capture for active gestures, and `touch-action: none` only on the drawing surface during drawing interactions.
11. **Theme is UI state.** Light/dark theme affects controls and surrounding workspace; board background remains a board-document setting and starts white. Background-color selection is a web enhancement because the Swing board is fixed white.

### Package policy

| Purpose | Proposed dependency |
|---|---|
| UI/runtime | `react`, `react-dom`, `lucide-react` |
| Build/type-check | `vite`, `typescript`, Tailwind CSS and its Vite plugin |
| PDF text extraction | `pdfjs-dist`, loaded only in the document-import worker |
| DOCX extraction | Prefer native `DOMParser` plus a small ZIP reader (`fflate`) if browser-native ZIP APIs do not cover the needed archive workflow |
| Legacy `.doc` | `@file-viewer/doc` is the selected browser-native parser candidate; its package metadata documents a browser entry point, typed parser API, and Web Worker channel. Validate plain-text extraction and errors with fixtures before declaring parity. |
| Local storage | Browser IndexedDB APIs; no wrapper package initially |
| Tests | Vitest and DOM testing utilities for unit/component tests; Playwright only for the required browser-level input, responsive, import/export, and persistence checks |

No PDF, DOCX, DOC, or test dependency should be installed until its use is confirmed by the implementation task and browser compatibility is validated.

## 2. Complete proposed folder structure

```text
smart-whiteboard/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts
├── postcss.config.js                 # only if required by the selected Tailwind setup
├── .gitignore
├── README.md
├── public/
│   └── Hand.png                      # copied/bundled asset; original remains untouched
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── app/
│   │   ├── AppProvider.tsx
│   │   └── appReducer.ts
│   ├── components/
│   │   ├── Header/
│   │   │   ├── Header.tsx
│   │   │   └── ThemeToggle.tsx
│   │   ├── EditorPanel/
│   │   │   ├── EditorPanel.tsx
│   │   │   └── SourceTextArea.tsx
│   │   ├── Toolbar/
│   │   │   ├── Toolbar.tsx
│   │   │   ├── ToolButton.tsx
│   │   │   └── ToolSettings.tsx
│   │   ├── Canvas/
│   │   │   ├── WhiteboardCanvas.tsx
│   │   │   ├── CanvasViewport.tsx
│   │   │   └── CanvasStatus.tsx
│   │   ├── AnimationControls/
│   │   │   ├── AnimationControls.tsx
│   │   │   └── ProgressDisplay.tsx
│   │   ├── FileActions/
│   │   │   ├── ImportMenu.tsx
│   │   │   ├── SavedBoardsMenu.tsx
│   │   │   └── ExportMenu.tsx
│   │   └── ColorPicker/
│   │       └── ColorPicker.tsx
│   ├── hooks/
│   │   ├── useAppState.ts
│   │   ├── useBoardHistory.ts
│   │   ├── useCanvasSurface.ts
│   │   ├── usePointerInteraction.ts
│   │   ├── useWritingAnimation.ts
│   │   ├── useArtworkAnimation.ts
│   │   └── useBoardPersistence.ts
│   ├── state/
│   │   ├── boardReducer.ts
│   │   ├── boardActions.ts
│   │   └── history.ts
│   ├── canvas/
│   │   ├── CanvasEngine.ts
│   │   ├── CanvasRenderer.ts
│   │   ├── CanvasInteractionController.ts
│   │   ├── CanvasCoordinateMapper.ts
│   │   ├── CanvasLayers.ts
│   │   ├── CanvasCache.ts
│   │   └── renderOperations.ts
│   ├── domain/
│   │   ├── boardTypes.ts
│   │   ├── geometryTypes.ts
│   │   ├── animationTypes.ts
│   │   ├── glyphTypes.ts
│   │   ├── importTypes.ts
│   │   └── validation.ts
│   ├── services/
│   │   ├── handwriting/
│   │   │   ├── glyphLibrary.ts
│   │   │   ├── handwritingLayout.ts
│   │   │   └── handwritingRenderer.ts
│   │   ├── artwork/
│   │   │   ├── shapeFactory.ts
│   │   │   ├── strokeGeometry.ts
│   │   │   └── imageTracing.ts
│   │   ├── documents/
│   │   │   ├── importDocument.ts
│   │   │   ├── importPlainText.ts
│   │   │   ├── importDocx.ts
│   │   │   ├── importPdf.ts
│   │   │   ├── importLegacyDoc.ts
│   │   │   └── importWorkerClient.ts
│   │   ├── persistence/
│   │   │   ├── indexedDb.ts
│   │   │   ├── boardRepository.ts
│   │   │   └── migrateBoardDocument.ts
│   │   └── export/
│   │       ├── exportPng.ts
│   │       └── exportBoardJson.ts
│   ├── workers/
│   │   ├── imageProcessing.worker.ts
│   │   └── documentImport.worker.ts
│   ├── data/
│   │   └── glyphs/
│   │       ├── uppercase.ts
│   │       ├── lowercase.ts
│   │       └── digitsAndPunctuation.ts
│   ├── styles/
│   │   ├── index.css
│   │   └── themes.css
│   └── utils/
│       ├── clamp.ts
│       ├── ids.ts
│       ├── color.ts
│       └── fileNames.ts
└── tests/
    ├── unit/
    │   ├── geometry.test.ts
    │   ├── imageTracing.test.ts
    │   ├── boardHistory.test.ts
    │   ├── handwritingLayout.test.ts
    │   └── documentImport.test.ts
    ├── components/
    │   └── toolbar.test.tsx
    └── e2e/
        ├── drawing-tools.spec.ts
        ├── undo-redo.spec.ts
        ├── import-export.spec.ts
        ├── persistence.spec.ts
        └── responsive-input.spec.ts
```

`public/Hand.png` is a web asset copy for the app; the original root-level `Hand.png` remains preserved. The Java source is not part of the browser build. Avoid creating modules in this list unless their behavior is actually implemented; the structure is the intended separation, not a requirement to make empty files.

## 3. TypeScript domain contracts

The following are proposed shared contracts. They use discriminated unions and serializable values; no `any` is used. Implementation may refine optional fields while keeping the behavior contract.

### Geometry and paint settings

```ts
export type BoardId = string;
export type OperationId = string;
export type AssetId = string;
export type ColorValue = `#${string}` | `rgba(${number}, ${number}, ${number}, ${number})`;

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

export interface StrokeStyle {
  color: ColorValue;
  width: number;
  opacity: number;
  composite: "source-over" | "destination-out";
  cap: "round" | "square";
  join: "round" | "bevel";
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
```

`PointerPoint.pressure` allows stylus-aware width scaling where pressure is available; mouse input uses a normalized default. The current Swing behavior uses fixed width per selected tool, so pressure-sensitive strokes must not alter existing mouse rendering.

### Shapes, text, strokes, and assets

```ts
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
  blobKey: string;
}

export interface FillSpan {
  y: number;
  xStart: number;
  length: number;
}

export type BoardOperation =
  | {
      id: OperationId;
      kind: "stroke";
      points: readonly PointerPoint[];
      style: StrokeStyle;
      role: "pen" | "highlighter" | "eraser";
    }
  | {
      id: OperationId;
      kind: "shape";
      shape: ShapeKind;
      start: Point;
      end: Point;
      style: ShapeStyle;
    }
  | {
      id: OperationId;
      kind: "text";
      object: TextObject;
    }
  | {
      id: OperationId;
      kind: "remove-text";
      targetIds: readonly OperationId[];
    }
  | {
      id: OperationId;
      kind: "fill";
      seed: Point;
      color: ColorValue;
      spans: readonly FillSpan[];
    }
  | {
      id: OperationId;
      kind: "artwork";
      artwork: Artwork;
    }
  | {
      id: OperationId;
      kind: "clear-manual-board";
    };
```

Freehand erasing is replayed using `destination-out`; text removal is a distinct operation so it is undoable. Fill stores its computed connected-region spans, making replay deterministic without rerunning flood fill against a different canvas state. A clear operation clears user-created board content but leaves the generated handwriting text layer, matching the current clear action.

Image and shape insertion currently use animated artwork paths rather than direct object dragging. Preserve that placement/order behavior. Any new selection, move/resize, or shape fill controls are enhancements and must not replace the current path-based import behavior.

### Artwork and geometry

```ts
export interface StrokeSegment {
  points: readonly Point[];
  length: number;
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

export interface ArtworkProgress {
  artworkId: OperationId;
  distance: number;
  complete: boolean;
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
```

`StrokeSegment.length`, artwork lengths, and normalized glyph coordinates preserve the source algorithms. Geometry functions (`samplePolyline`, `polylineLength`, `tangentAt`, `rectangleOutline`, `buildShapeStrokes`) are pure TypeScript utilities.

### Handwriting and animation

```ts
export interface GlyphPlacement {
  character: string;
  codeIndex: number;
  x: number;
  baselineY: number;
  width: number;
  lineHeight: number;
  color: ColorValue;
}

export interface HandwritingSample {
  position: Point;
  angle: number;
  penDown: boolean;
  color: ColorValue;
}

export interface WritingAnimationState {
  status: "idle" | "running" | "paused" | "completed";
  sourceText: string;
  cursor: number;
  speed: number;
  penPauseRemaining: number;
  pointerMode: HandVisualMode;
  activeArtworkId: OperationId | null;
}

export interface AnimationFrame {
  elapsedSeconds: number;
  writing: WritingAnimationState;
  artwork: ArtworkProgress | null;
  pointer: HandwritingSample | null;
}
```

The handwriting service owns the custom letter/digit/punctuation path definitions, layout/wrapping, syntax category colors, partial glyph drawing, and tip sampling. An AWT font-outline fallback is not available from Canvas 2D; its replacement is an explicit gate below, not an assumed identical browser feature.

### Viewport, board document, and persistence

```ts
export interface CanvasViewportState {
  zoom: number;
  scroll: Point;
  cssSize: Size;
  pixelRatio: number;
}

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
  toolSettings: ToolSettings;
  writing: WritingAnimationState;
}

export interface BoardHistoryState {
  operations: readonly BoardOperation[];
  cursor: number;
  cleanCursor: number;
}

export interface ExportedImageAsset extends Omit<ImageAsset, "blobKey"> {
  dataUrl: string;
}

export interface ExportedBoardDocument extends Omit<BoardDocument, "assets"> {
  assets: readonly ExportedImageAsset[];
}
```

IndexedDB stores versioned document metadata and image `Blob`s separately. Exported JSON embeds referenced assets as data URLs so a single downloaded file is portable; import validates JSON from `unknown`, checks schema version and image constraints, then converts asset data URLs back to blobs. The history cursor is persisted so a loaded board can retain its undo position. PNG export renders the currently visible board state to an offscreen canvas and downloads a PNG blob.

### Document import result contracts

```ts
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
```

File format adapters are explicit: plain text/Java/Markdown via `File` and `TextDecoder`; DOCX via ZIP/XML extraction; PDF via PDF.js; legacy DOC via the approved parser or approved conversion boundary; images via browser decoding and Canvas. Import failures are returned as typed results and surfaced in the UI; they must never fall back to empty/success-shaped content.

## 4. Canvas rendering engine design

### Ownership and layers

- `WhiteboardCanvas` owns the canvas elements and event target, not drawing algorithms.
- `CanvasEngine` receives immutable board operations, viewport information, and animation state. It owns rendering, invalidation, cached offscreen surfaces, and disposal.
- `CanvasInteractionController` translates pointer events into transient gestures and final typed operations. It does not own React controls.
- `CanvasCoordinateMapper` is the only module that converts between client, viewport, board, and backing-store coordinates.
- `CanvasRenderer` replays operations and draws generated handwriting/artwork. Image tracing, fill-mask generation, and document parsing are services/workers rather than component render work.

Canvas surfaces:

1. **Base surface:** white/configured background, retained manual operations, completed artwork, and cached generated code glyphs.
2. **Overlay surface:** active freehand stroke, live shape preview, progressive handwriting/artwork, and selected hand/marker pointer.

The overlay is cleared and redrawn per animation frame while an animation is running. The base is redrawn only after committed board changes, background/zoom changes, font/layout changes, or backing-store resize. Layer ordering follows the source: guides/background, fills, generated code, manual ink, preview, inserted text, artwork, and moving pointer. The renderer must preserve the observed behavior when a layer overlaps another.

### Coordinate and resize rules

1. `ResizeObserver` measures CSS dimensions; a pixel-ratio change also triggers a resize.
2. Backing canvas width/height become `round(cssWidth * devicePixelRatio)` and `round(cssHeight * devicePixelRatio)`.
3. Clear and establish the context transform for CSS pixels, then apply viewport zoom/scroll in one shared transform.
4. Convert pointer events using canvas bounding rect and viewport offsets, then invert zoom/board transform before storing coordinates.
5. Retained operations are replayed after resize; never scale a stale bitmap as the sole preservation strategy.
6. Keep scrollbars on the board viewport for tall content; auto-scroll follows the active writing/artwork point.
7. Apply `touch-action: none` only while the board handles an active drawing gesture; release pointer capture on completion/cancel.

### Tool semantics

- Pen: rounded freehand path using chosen color/width/opacity.
- Highlighter: preserve source fixed width and semi-transparent color behavior.
- Eraser: replay as destination-out for ink and remove text objects intersecting the source-compatible hit rectangle.
- Fill: four-neighbor connected region with transparent/low-alpha pixels, bounded by existing ink and completed outlines; store mask spans in the operation.
- Text: insert a positioned text object with selected family/size/bold/italic/underline; use browser text metrics and preserve the source baseline/positioning intent.
- Line/arrow/rectangle/ellipse: pointer-down captures start, move updates preview, pointer-up commits an operation.
- Imported/add-shape artwork: place below current written text and previous artwork; animate strokes in order. Multi-image color upload sketches first, then reveals color cells.
- Pointer mode: does not draw; regular viewport scrolling remains available.

## 5. State, animation, and history architecture

### State ownership

- `AppProvider`/`appReducer`: active board ID, theme, selected tool, tool settings, zoom, panel/menu visibility, and save/import status.
- `boardReducer`: committed `BoardOperation[]`, assets, board metadata, history cursor, clear/undo/redo/replace/import actions.
- `useWritingAnimation`: source text, cursor, speed, pause/resume/reset, progress and current handwriting pointer.
- `useArtworkAnimation`: artwork progress using the same speed scale; artwork is sequenced before code resumes, matching the source timer behavior.
- Canvas engine refs: active pointer gesture and animation-frame IDs; pointer moves do not trigger a React tree render for every sample.

### Undo/redo

The board operation list is the source of truth. `cursor` identifies the next redo position. Committing after undo truncates the redo tail. Undo decrements the cursor; redo increments it. Clear, image/shape insertion, fill, text insert/remove, pen, highlighter, and eraser are all committed operations, so no existing edit feature is excluded from history.

Flood fill is resolved once at commit time against the rendered state at that point. The operation stores compact row spans and replays those spans, making undo/redo and file reopen deterministic. Eraser strokes remain ordered compositing operations. Text removal records target IDs and is reversible by moving the history cursor. Large image assets live outside the operation list in IndexedDB and operations reference asset IDs.

Generated code handwriting and its timeline are separate from manual edit history. Start reloads source and resets its progress as in the Swing app; pause/resume/reset change animation state. The “clear drawings” action clears manual board operations/artwork while leaving generated source writing intact, matching the current implementation.

History stores immutable operation values and may use periodic render checkpoints for performance. Checkpoints are caches, not the canonical source of truth; they can be discarded/rebuilt from operations.

## 6. Document import, persistence, and export

### Text import

- `.txt`, `.java`, `.md`: read locally, decode UTF-8 first, apply the current fallback behavior on malformed input, normalize CRLF, update the editor, and start writing.
- `.docx`: read `word/document.xml`, extract paragraph/run text, and preserve paragraph breaks. XML parsing must disable external entity behavior and reject malformed archives/documents.
- `.pdf`: extract text locally through PDF.js; report password-protected, corrupt, or textless PDFs clearly.
- `.doc`: use the browser-native `@file-viewer/doc` parser in a worker; extract text from its parsed result and validate it against representative legacy Word fixtures. If a fixture exposes unsupported behavior, report that explicitly rather than silently returning empty text.
- All parsing and error cases are surfaced through typed import results; document import never overwrites the editor if parsing fails.

### Image import

- Single-image black/white mode retains the source grayscale threshold/hatch behavior.
- Single-image animated mode retains Sobel edge tracing and stroke-path rendering.
- Color multi-upload retains maximum 20 files, grid sizing, background removal, region fill order, sketch-first animation, and color reveal.
- Decode and process images in a worker for large inputs; return traced paths, color-grid data, and fill order to the board reducer.
- Unsupported/corrupt formats are reported by filename. The batch upload can continue with valid files and summarize skipped files, as it does now.

### Local save/load and export

- Native IndexedDB repository stores named board documents, asset blobs, metadata, and schema version.
- Autosave is debounced after committed edits; status indicates saving/saved/error. On startup, offer the most recent saved board rather than silently overwriting current work.
- JSON export/import is explicit and versioned; validates untrusted input and embeds required assets for portability.
- PNG export draws the current board state to an offscreen canvas and downloads through an object URL that is revoked after use.
- Nothing is uploaded; no cloud sync claim or remote account is introduced.

## 7. Implementation plan — approval required before Phase 4

### Phase 4A — scaffold and static shell

- Add Vite + React + TypeScript + Tailwind setup, scripts, `.gitignore`, and README while preserving the original Java and image files.
- Add responsive app shell, theme variables, editor, whiteboard viewport, toolbars, animation controls, menus, and Lucide icons.
- Acceptance: production build and type-check pass; controls render at desktop/tablet/mobile widths; no control is represented as working before its behavior is wired.

### Phase 4B — typed domain, reducer, and history

- Implement the interfaces above, validation, operation reducer, history cursor, and unit tests.
- Acceptance: each operation type can commit/undo/redo; redo branch truncation works; clear undo restores manual board content; no `any`.

### Phase 4C — canvas engine and pointer tools

- Implement coordinate mapping, device-pixel-ratio/resize retention, layered rendering, pointer capture, freehand, eraser, shape preview/commit, text insert/erase, fill masks, background, zoom, and clear.
- Acceptance: mouse, touch, and stylus-capable pointer input; correct coordinates at zoom levels; resize retains all operations; flood fill and history are deterministic.

### Phase 4D — source handwriting and artwork animation

- Port glyph path definitions, placement/wrapping, syntax color categories, speed/pause rules, pointer modes, shape presets, and animation ordering.
- Acceptance: animation start/pause/resume/reset and progress match the Swing behavior; imported artwork completes before code continues; `Hand.png` works as a bundled asset.

### Phase 4E — image tracing and document import

- Port grayscale/Otsu hatching, Sobel edge tracing, background removal, connected color regions, multi-image limit, and progressive color fill.
- Implement TXT/Java/Markdown, DOCX, PDF, and `@file-viewer/doc` adapters in workers where supported.
- Acceptance: fixtures for each supported format and representative images; parse errors are visible; image processing stays responsive or is moved to worker.

### Phase 4F — persistence and file exports

- Implement IndexedDB board/asset repository, autosave/load, versioned JSON import/export, and PNG export.
- Acceptance: saved work survives refresh; imported JSON is validated; PNG export includes visible content and assets; corrupt files show errors without losing current board.

### Phase 4G — verification and deployment readiness

- Run unit/component tests, browser end-to-end checks for each tool, undo/redo, image/text import, PNG/JSON, persistence, pointer input, and responsive layouts.
- Run TypeScript checks and production build; verify no browser-console errors and Vercel build/SPA behavior.
- Add setup/deployment details to README; keep Vercel frontend-only unless a separately approved DOC conversion service is necessary.
- Acceptance: all parity checklist items in `MIGRATION_REPORT.md` are verified or explicitly approved as changed; no nonfunctional controls remain.

## 8. Approval decisions and remaining validation

1. **Legacy `.doc` parser:** `@file-viewer/doc` is approved under the browser-only strategy and is wired through its worker API. Validate extraction against representative `.doc` fixtures before claiming full parity; do not introduce a backend implicitly.
2. **Font-outline fallback:** browser-font fallback for characters without custom glyph paths is approved. Exact Java AWT outline equivalence is not a Canvas API feature.
3. **Enhanced undo:** full operation history, including artwork and clear, is approved. Animation progress remains separate from the history timeline.

## 9. Implementation status and actual module layout

The current application uses:

```text
src/
├── App.tsx
├── main.tsx
├── styles.css
├── components/
│   └── CanvasSurface.tsx
├── data/
│   └── glyphs/customGlyphs.ts
├── domain/
│   └── boardTypes.ts
├── services/
│   ├── artwork/
│   │   ├── imageImport.ts
│   │   └── imageTracing.ts
│   ├── canvas/
│   │   ├── floodFill.ts
│   │   └── renderBoard.ts
│   ├── handwriting/
│   │   └── handwriting.ts
│   └── importExport/
│       ├── documentStore.ts
│       └── importDocuments.ts
├── state/
│   └── boardReducer.ts
└── utils/
    ├── geometry.ts
    └── ids.ts
tests/
├── boardReducer.test.ts
└── floodFill.test.ts
```

The current implementation has a responsive/resizable React workspace; retained operation history; DPR-aware canvas rendering; mouse/touch/stylus pointer events; code handwriting and art animation; common drawing tools; image/text import; local IndexedDB storage; and JSON/PNG exports. Type checks, unit tests, production build, and browser behavior checks are being run. Full parity remains subject to real document/image fixtures and responsive input testing; see the status table and limitations in [MIGRATION_REPORT.md](./MIGRATION_REPORT.md).
