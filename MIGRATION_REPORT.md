# Smart WhiteBoard Migration Report

## 1. Scope and repository findings

This report documents the Java Swing source as it existed during Phase 1 and maps its behavior to the React, TypeScript, Vite, Tailwind, and Canvas migration. The web implementation is complete. The original Java source was retained during migration and has since been removed at the user's request because the web app does not depend on it; this report preserves its analysis. The original runtime asset remains in place.

### Project inventory

| Item | Finding |
|---|---|
| Application source at assessment time | `CodeWriter.java`; one source file containing the public frame and its nested types (removed after the web migration) |
| Entry point at assessment time | `AnimatedCodeWriter.main`, which schedules frame creation on Swing's event-dispatch thread |
| Runtime image asset | `Hand.png`; loaded as an optional image for the animated writing pointer |
| Build configuration | No Maven/Gradle build file or dependency manifest is present |
| Tests | No test source tree or test configuration is present |
| IDE files | `.vscode/launch.json`, `.vscode/settings.json`, `.vscode/c_cpp_properties.json`; the launch and C/C++ settings are not Java build configuration |
| Local tooling | `.github/modernize/.runtime/agent-hooks/` exists in the workspace; it is not part of the Swing application's runtime |
| External services | No API, database, authentication, synchronization, or collaboration integration was found |
| Java requirement | No project-declared Java version. Records and `List.getLast()`/`getFirst()` APIs appear in source; `List.getLast()` and `getFirst()` require Java 21 or later |

Core imports are Java SE: Swing/AWT, image and geometry APIs, NIO/file APIs, ZIP/XML DOM, collections, and reflection. PDFBox and Apache POI are optional runtime dependencies discovered through reflection: PDF import supports PDFBox 2.x/3.x if present; legacy `.doc` import requires Apache POI's `poi-scratchpad`. Neither dependency is declared in a build file.

## 2. Java class and type migration map

At assessment time, all named types were nested in `AnimatedCodeWriter` in `CodeWriter.java`; there were no separate Java packages or source modules. “Reusable” below means behavior or data can be ported, not that Java bytecode or Swing/AWT classes can be used in the browser.

### `AnimatedCodeWriter` — public `JFrame` application

1. **Responsibility:** Owns the desktop window, editor and whiteboard layout, UI controls, application-wide animation state, import/export actions, menu actions, and event wiring.
2. **Important methods:** `main`, constructor, `createGUI`, `createCodePanel`, `createWhiteboardPanel`, `createControlPanel`, `createDrawingToolbar`, `setupKeyboardShortcuts`, `createBoardMenuBar`, `loadCode`, `startWriting`, `animateWriting`, `pauseWriting`, `resumeWriting`, `resetWriting`, `completeWriting`, `updateButtons`, `updateSpeedFromInput`, `setBoardZoom`, `toggleWhiteboardMaximize`, `toggleTools`, `selectTool`, `choosePenColour`, `undoBoard`, `redoBoard`, `saveBoardAsPng`, `addShape`, `chooseAndDrawImage`, `uploadMultipleImages`, `uploadTextFile`, `extractDocumentText`, `extractDocxText`, `extractPdfText`, and `extractDocText`.
3. **Dependencies:** Swing/AWT widgets and event APIs; `WhiteboardPanel`; the app's geometry, artwork, glyph and icon types; Java SE file/image/XML/ZIP APIs; optional PDFBox/POI at runtime; `Hand.png`.
4. **Existing functionality:** Provides a code/text editor and upload; a resizable editor/board split and board maximize/restore; a drawing toolbar and menus; text handwriting animation with start/pause/resume/reset, speed, progress, keyboard shortcuts, scrolling and hand-pointer modes; shape and image animation; PNG export; and visible validation/error messages.
5. **Web equivalent:** React `App` composing `Header`, `EditorPanel`, `Whiteboard`, `Toolbar`, `AnimationControls`, and file/export controls. Use React state/context or focused hooks to connect them; use browser file input/download APIs rather than native dialogs.
6. **Reuse decision:** Rewrite the frame and handlers as React components/hooks. Preserve the observed user-facing behavior and state transitions as acceptance criteria; no Swing UI code is browser-reusable.

### `HandVisualMode` — enum

1. **Responsibility:** Defines the animated writing pointer options: “Hand with Marker”, “Marker only”, and “Nothing”.
2. **Important methods:** Enum constructor; label field.
3. **Dependencies:** Used by `AnimatedCodeWriter` and `WhiteboardPanel`; “hand with marker” rendering uses `Hand.png` and AWT image transforms.
4. **Existing functionality:** Selects which moving pointer is rendered while artwork or text is being animated. It does not disable the underlying writing animation.
5. **Web equivalent:** TypeScript string union and a selector in `AnimationControls`; pointer drawing belongs to the canvas renderer.
6. **Reuse decision:** Reuse the three option values and behavior; rewrite the enum and pointer renderer.

### `BoardTool` — enum

1. **Responsibility:** Names the interactive board tools: `POINTER`, `PEN`, `ERASER`, `FILL`, `TEXT`, `HIGHLIGHT`, `LINE`, `ARROW`, `RECT`, and `ELLIPSE`.
2. **Important methods:** `isShape`; enum constructor.
3. **Dependencies:** `AnimatedCodeWriter` toolbar/menu selection and `WhiteboardPanel` pointer-event handling.
4. **Existing functionality:** Selects direct manipulation behavior; line, arrow, rectangle, and ellipse are dragged out; pointer is the non-drawing/default-cursor mode.
5. **Web equivalent:** TypeScript `Tool` union/type and reusable `Toolbar` controls; event behavior in `useCanvas` or the canvas interaction controller.
6. **Reuse decision:** Reuse the tool vocabulary and action semantics; rewrite the enum and Swing event wiring.

### `TextItem` — record

1. **Responsibility:** Stores a user-entered board text item: text, position, font, color, measured width/height, and underline setting.
2. **Important methods:** Record-generated accessors.
3. **Dependencies:** `WhiteboardPanel`, Java `Font`/`Color`; used in snapshots and board painting.
4. **Existing functionality:** Captures styled text inserted at a board location; erasing can remove a text item if the pointer falls within its stored rectangle.
5. **Web equivalent:** TypeScript `TextObject` interface in board document types; rendered by the canvas engine.
6. **Reuse decision:** Reuse the data contract concept; replace AWT `Font`/`Color` with serializable font/style and CSS color values.

### `GlyphLibraryHolder` — static holder class

1. **Responsibility:** Lazily owns one shared `HandwritingGlyphLibrary` instance.
2. **Important methods:** Static `getGlyphLibrary` on the outer class; the holder exposes its `INSTANCE` field.
3. **Dependencies:** `HandwritingGlyphLibrary`.
4. **Existing functionality:** Provides shared custom glyph definitions and fallback glyph generation.
5. **Web equivalent:** A module-scoped singleton or imported glyph service.
6. **Reuse decision:** Reuse the one-library concept if glyph caching remains useful; no holder class is needed in a TypeScript module.

### `WrapLayout` — `FlowLayout` subclass

1. **Responsibility:** Wraps toolbar row children to additional lines when their available width is too small.
2. **Important methods:** `preferredLayoutSize`, `minimumLayoutSize`, and `layoutSize`.
3. **Dependencies:** Java AWT `FlowLayout`, `Container`, and component dimensions; used by the toolbar.
4. **Existing functionality:** Keeps the toolbar controls arranged as the whiteboard panel narrows.
5. **Web equivalent:** Responsive CSS flex-wrap/grid classes in Tailwind, with breakpoint-aware layout.
6. **Reuse decision:** Recreate the responsive behavior in CSS; the AWT layout implementation must be rewritten.

### `BoardIcon` — `Icon` implementation

1. **Responsibility:** Draws small vector icons for tools, shapes, images, undo/redo, save, clear, text formatting, and upload.
2. **Important methods:** `getIconWidth`, `getIconHeight`, `paintIcon`, and `paintKind`.
3. **Dependencies:** Swing `Icon` and AWT `Graphics2D` geometry; used by drawing toolbar buttons.
4. **Existing functionality:** Supplies custom 22-by-22-pixel Java2D icons without external image files.
5. **Web equivalent:** Lucide React icon components for common actions; custom SVG only where the existing icon has no suitable equivalent.
6. **Reuse decision:** Preserve icon intent, but replace Java2D drawing code with Lucide/SVG.

### `GlyphPlacement` — record

1. **Responsibility:** Stores layout for a source-code character, including coordinates, width, color, and source character index.
2. **Important methods:** Record-generated accessors.
3. **Dependencies:** `WhiteboardPanel`, Java `Color`; produced by `rebuildPlacements` and consumed by painting and pointer-position calculations.
4. **Existing functionality:** Associates each non-newline code character with its wrapped board position and syntax category color.
5. **Web equivalent:** TypeScript `GlyphPlacement` or precomputed handwriting-run type, internal to the handwriting renderer.
6. **Reuse decision:** Reuse the layout concept and mapping; replace AWT color and metrics with browser measurements and serializable values.

### `WhiteboardPanel` — inner `JPanel`

1. **Responsibility:** Owns the drawing surface state, input handlers, zoom, layout, paint order, digital ink/fill/text layers, shape preview, artwork progression, and undo/redo.
2. **Important methods:** `setCode`, `setStrokeProgress`, `autoScrollToWritingPosition`, `autoScrollToY`, `updatePreferredSize`, `rebuildPlacements`, `glyphAdvance`, `getCurrentTipPosition`, `installBoardMouseHandling`, `handleToolPress`, `handleToolDrag`, `ensureLayers`, `setZoom`, `growLayer`, `drawInk`, `floodFill`, `rasterizeArtwork`, `addTextAt`, `eraseTextAt`, `paintComponent`, `nextIncompleteArtwork`, `addArtwork`, `advanceArtwork`, and `clearArtworks`; also `rememberState`, `captureState`, `undo`, `redo`, `restoreState`, and `copyImage`.
3. **Dependencies:** Swing `JPanel`, Java2D `Graphics2D`/`BufferedImage`/geometry; outer app's current tool/style/animation state and timer; `Artwork`, `StrokeSegment`, `GlyphPlacement`, `TextItem`, `BoardSnapshot`, `HandwritingGlyph`, and image/fill helpers.
4. **Existing functionality:** Converts mouse coordinates through zoom; draws pen/highlighter/eraser strokes; flood-fills transparent regions bounded by ink and completed shapes; inserts and erases text; previews and commits dragged shapes; renders animated code, artwork, and optional pointer; scrolls to the moving writing point; supports up to 20 undo snapshots for ink/fill/text state.
5. **Web equivalent:** `WhiteboardCanvas` React component plus a separated Canvas renderer and pointer-event controller; `useCanvas` for canvas refs/resize and input; `useBoardHistory` for history; board state/types separate from UI.
6. **Reuse decision:** Rewrite the Swing panel and Java2D rendering. Port the coordinate and drawing rules, scene ordering, flood-fill behavior, and history semantics into browser APIs. The web canvas must account for CSS size, device-pixel ratio, touch/stylus pointer events, and resize redraws.

### `BoardSnapshot` — record

1. **Responsibility:** Captures a digital board undo state.
2. **Important methods:** Record-generated accessors.
3. **Dependencies:** `BufferedImage` ink/fill layers and a list of `TextItem`; owned by `WhiteboardPanel`.
4. **Existing functionality:** Saves copies of ink/fill layers and typed text for undo/redo. It does **not** capture `Artwork` (inserted shapes/images) or animated code progress.
5. **Web equivalent:** Immutable TypeScript board-history state, or preferably command/operation history if design approves that change.
6. **Reuse decision:** Preserve the existing coverage as a minimum, while explicitly deciding whether the web version should broaden undo to shapes/images. That broader behavior would be an enhancement, not current parity.

### `Point2DDouble` — record

1. **Responsibility:** Represents a double-precision point in board or local-artwork coordinates.
2. **Important methods:** Record-generated `x` and `y` accessors.
3. **Dependencies:** Artwork geometry, strokes, image tracing, glyph paths, and pointer positions.
4. **Existing functionality:** Shared coordinate value used throughout drawing and animation algorithms.
5. **Web equivalent:** TypeScript `{ x: number; y: number }` type.
6. **Reuse decision:** Directly reuse the data shape; Java type is rewritten.

### `HandwritingSample` — record

1. **Responsibility:** Represents a sampled handwriting point, tangent angle, pen-down flag, and glyph color.
2. **Important methods:** Record-generated accessors.
3. **Dependencies:** `HandwritingGlyph.drawPartial` creates samples; `WhiteboardPanel.paintComponent` uses the last sample to position the pointer.
4. **Existing functionality:** Bridges glyph path progress to the animated marker/hand position.
5. **Web equivalent:** TypeScript `HandwritingSample` type used by the handwriting and canvas animation services.
6. **Reuse decision:** Preserve the shape and sampling meaning; rewrite Java record and `Color` type.

### `Artwork` — static nested class

1. **Responsibility:** Models an animated shape or image as ordered stroke segments, progress, and optional color-fill reveal.
2. **Important methods:** Constructor, `attachFill`, `isComplete`, `positionAt`, and `draw`.
3. **Dependencies:** `StrokeSegment`, `Point2DDouble`, `BufferedImage`, `Graphics2D`; image grid constants and `WhiteboardPanel`.
4. **Existing functionality:** Positions imported shape/image strokes below text and previously placed art; reveals stroke paths progressively, then optionally paints color-image cells progressively; tracks bottom extent and rasterization.
5. **Web equivalent:** TypeScript artwork/scene-object model and Canvas drawing/animation service.
6. **Reuse decision:** Reuse scene/data semantics and path-progress algorithm; rewrite rendering and raster operations. Move expensive image preparation away from the React render path.

### `StrokeSegment` — static nested class

1. **Responsibility:** Models a polyline and provides length-based position and tangent sampling.
2. **Important methods:** Constructor, `sample`, and `angleAt`.
3. **Dependencies:** `Point2DDouble`, `Math`; used by `Artwork` and `HandwritingGlyph`.
4. **Existing functionality:** Calculates total segment length and interpolates a coordinate by normalized distance; approximates tangent using nearby samples.
5. **Web equivalent:** TypeScript geometry utility functions/type, potentially shared by animation and image drawing.
6. **Reuse decision:** The algorithm is language-neutral and can be ported closely; replace the class with typed utilities or a lightweight model.

### `HandwritingGlyph` — static nested class

1. **Responsibility:** Stores one glyph as one or more normalized path strokes and draws partial progress.
2. **Important methods:** Constructor, `drawPartial`, and `sampleTipAt`.
3. **Dependencies:** `StrokeSegment`, `Point2DDouble`, `HandwritingSample`, Java2D path/stroke/color.
4. **Existing functionality:** Draws glyph paths progressively, with rounded line caps and stroke width derived from glyph height; can return a sampled marker point.
5. **Web equivalent:** TypeScript glyph data/model and Canvas path renderer.
6. **Reuse decision:** Reuse normalized glyph coordinates and progression semantics; rewrite Java2D path drawing with Canvas 2D.

### `HandwritingGlyphLibrary` — static nested class

1. **Responsibility:** Maps characters to hand-authored normalized stroke paths and creates fallbacks from font outlines.
2. **Important methods:** Constructor, `getGlyph`, `line`, `quad`, `registerUppercase`, `registerLowercase`, `registerDigitsAndPunctuation`, and `buildFromFontOutline`.
3. **Dependencies:** `HandwritingGlyph`, `Point2DDouble`, Java AWT `Font`, `GlyphVector`, `FontRenderContext`, `Shape`, and `FlatteningPathIterator`.
4. **Existing functionality:** Includes custom uppercase/lowercase letters, digits, and common punctuation. For unmapped characters it flattens a Java font outline into normalized paths; unsupported/empty outlines become an empty glyph.
5. **Web equivalent:** A handwriting glyph-data module and service, with Canvas path rendering. Browser font-outline extraction is not a direct Canvas 2D capability; fallback behavior requires a deliberate equivalent, such as a browser font renderer or a fixed glyph set.
6. **Reuse decision:** Custom path definitions can be ported as data. AWT font-outline extraction must be replaced or explicitly scoped; it cannot be reused directly in browser code.

## 3. Existing feature inventory and parity checklist

The checkboxes in this section record features found in the Java source, not web-migration completion. Current React status and known gaps are summarized in Section 8.

Use this checklist during implementation and verification; checked items describe behavior present in the inspected Swing source.

### Window, editor, and navigation

- [x] Header/title and subtitle.
- [x] Editable monospaced code/text input with tab-width setting and sample starter text.
- [x] Load button copies current editor content to the board and resets writing progress.
- [x] Upload document and use extracted content as editor input.
- [x] Editor/board resizable split pane; board maximize/restore.
- [x] Whiteboard tools can be hidden/shown; toolbar rows wrap to fit.
- [x] Board zoom control with 50%, 75%, 100%, 125%, 150%, and 200% options; menu includes 50%, 100%, 150%, and 200%. Zoom is clamped internally to 25%-300%.
- [x] Vertical board scrolling, keyboard up/down scrolling, and automatic scroll-follow while writing.
- [ ] Responsive mobile/tablet layout and touch/stylus input are not present in the Swing implementation; these are required web improvements.
- [ ] Dark theme is not present in the Swing implementation; the requested web theme is an addition.

### Code/text handwriting animation

- [x] Progressive, character-by-character handwriting with source newline and wrapping layout.
- [x] Syntax-category colors for imports/types, method declarations, selected declarations, control-flow lines, and comments/default text.
- [x] Start, pause, resume, and reset controls with enabled/disabled states.
- [x] Adjustable speed from 0.00x through 10.00x using slider or numeric input; spaces/newlines and glyphs have different pace/pause behavior.
- [x] Progress bar, status messages, completion message, and automatic board scroll.
- [x] Space pause/resume, Enter start, Escape reset, Up/Down scroll.
- [x] Pointer choices: hand image with marker, marker-only drawing, or no moving pointer.
- [x] Custom handwriting paths for many common characters with font-outline fallback.
- [ ] Browser font-outline fallback is not a direct port and needs an approved equivalent.

### Direct whiteboard drawing

- [x] Pointer/default mode.
- [x] Pen/freehand drawing.
- [x] Eraser over digital ink and positioned text.
- [x] Highlighter with semi-transparent fixed-width strokes.
- [x] Flood fill of connected transparent pixels, bounded by ink and completed shape outlines.
- [x] Text insertion at a clicked position, with selectable font family, size, bold, italic, underline, and text presets.
- [x] Drag-to-draw line, arrow, rectangle, and ellipse.
- [x] Pen color picker and opacity control; pen-width options.
- [x] Undo/redo, Ctrl+Z/Ctrl+Y, with a 20-state snapshot limit.
- [x] Clear drawings action.
- [ ] Shape fill/outline style controls are not present; built-in shape artwork is outline-only.
- [ ] Background-color selection is not present; board background is white.
- [ ] Object selection, move/resize of existing elements, and text editing after placement are not present.

### Shapes, image insertion, and animation

- [x] Add animated circle, rectangle, square, triangle, or box artwork below existing board text/artwork.
- [x] Insert a selected PNG/JPG/JPEG/GIF/BMP as black-and-white horizontal hatch strokes.
- [x] Insert a selected image as animated edge-traced sketch strokes.
- [x] Select up to 20 images for color upload; each is sketched and then progressively color-revealed.
- [x] Image resize/grid limits and fallback frame for flat images.
- [x] Artwork animations use the writing speed and share the writing timer; artwork is sequenced before code text continues.
- [x] Clear action removes artwork, digital ink/fill layers, and inserted text; animated code text is derived from code/progress and is not one of those cleared layers.

### Files, persistence, and export

- [x] Export the rendered board as PNG using a save dialog.
- [x] Upload `.txt`, `.java`, `.md`, `.pdf`, `.docx`, and `.doc` text sources; extracted text replaces editor content and starts handwriting.
- [x] `.docx` extraction reads `word/document.xml`; plain text supports UTF-8 with ISO-8859-1 fallback.
- [x] PDF import requires optional PDFBox; legacy `.doc` import requires optional Apache POI; errors are surfaced to the user.
- [ ] Import/export a whiteboard JSON document is not present.
- [ ] Local browser persistence (IndexedDB or similar), named saved boards, and load/restore after refresh are not present.
- [ ] Cloud storage, authentication, and collaboration are not present and are outside the frontend-only migration boundary unless separately approved.

### History parity boundary to decide

- [x] Existing snapshots include ink layer, fill layer, and inserted text.
- [ ] Existing snapshots do not include added shapes/images, clear operations as a reversible operation, or animated code/artwork progress. Decide whether strict parity or broader web undo is desired before treating those as requirements.

## 4. Swing-to-web component and service mapping

| Existing Swing area | Proposed web equivalent |
|---|---|
| `JFrame`, header, split pane | `App` shell, `Header`, responsive editor/canvas split layout |
| `JTextArea`, load/upload buttons | `EditorPanel`, controlled React state, browser file input |
| Whiteboard heading, menus, maximize, zoom, tool visibility | `WhiteboardHeader`, menu/popover controls, CSS layout and canvas viewport |
| `JToggleButton` tool rows and color/style controls | `Toolbar`, `ToolSettings`, Lucide React icons |
| Start/pause/resume/reset, speed, progress, hand mode | `AnimationControls` plus `useWritingAnimation` |
| `WhiteboardPanel` | `WhiteboardCanvas`, `useCanvas`, Canvas event controller and renderer |
| `BufferedImage` ink/fill layers | Canvas backing store and typed operation/scene model; redraw after resize at `devicePixelRatio` |
| `Artwork`, `StrokeSegment`, `Point2DDouble` | `types/board.ts`, `services/artwork-renderer.ts`, `utils/geometry.ts` |
| `HandwritingGlyph`/`HandwritingGlyphLibrary` | `services/handwriting.ts` + glyph path data |
| AWT `JFileChooser`, `ImageIO`, document extractors | Browser file inputs, Canvas image decoding, browser-side text extraction; PDF/DOC/DOCX support needs chosen libraries |
| `ImageIO.write` PNG export | Canvas `toBlob`/download utility |
| Snapshot stacks | `useBoardHistory` and structured undo operations/snapshots |
| No current persistent storage | New `services/board-storage.ts` using IndexedDB, if the requested refresh persistence remains in scope |

Suggested modular implementation boundary (not yet created):

```text
src/
  components/
    Header/
    EditorPanel/
    Toolbar/
    ToolSettings/
    Canvas/
    AnimationControls/
  hooks/
    useCanvas.ts
    useBoardHistory.ts
    useWritingAnimation.ts
    useBoardStorage.ts
  services/
    canvasRenderer.ts
    handwriting.ts
    imageTracing.ts
    documentImport.ts
    boardStorage.ts
    exportPng.ts
  types/
    board.ts
    tools.ts
  utils/
    geometry.ts
```

The names and split are a proposal, not a commitment. The existing code's single-file structure does not prove that the web implementation must keep the same module boundaries.

## 5. Existing state and rendering behavior

The frame owns global writing settings and progress: input text, writing cursor, speed, pause state, active tool, color, width, opacity, text formatting, and hand-pointer mode. `WhiteboardPanel` owns code placements, ink and fill image layers, inserted text, queued artwork, active drag/ink points, zoom, and history stacks.

Painting is layered approximately as follows: ruled guides; fill layer; animated code glyphs; digital ink; active dragged-shape preview; inserted text; animated artwork; moving hand/marker. The board applies zoom to drawing and divides incoming mouse coordinates by zoom. The Swing component can repaint after UI events and each timer tick; a web port should keep scene state separate from drawing and redraw intentionally on state changes/resizes.

No persisted board document schema exists. A browser save/load feature therefore needs a new, explicit serializable format covering at least strokes, text, artwork/image data, tool-independent colors/styles, canvas settings, and versioning. That is new migration design work, not an existing file contract.

## 6. Migration decisions and risks

1. **Document support:** Browser-side TXT/Java/Markdown, DOCX, PDF, and legacy DOC adapters are implemented. The legacy DOC worker and format adapters still need representative fixture checks before fidelity can be claimed.
2. **Image tracing performance:** Image tracing retains the source application's bounded 140-by-120 processing grid; image color reveal and artwork animation are implemented. The processing work is small and runs locally; profile larger batches on target devices.
3. **Handwriting fidelity:** The source's 81 custom glyph definitions are ported as data. Browser-font fallback for characters without custom paths was approved; AWT outline equivalence is not available in Canvas.
4. **Canvas resizing and high DPI:** The web canvas uses document coordinates, zoom/scroll transforms, a CSS-sized viewport, and a `devicePixelRatio` backing store. It redraws from retained operations when the viewport changes.
5. **History semantics:** The approved web history covers strokes, erasing, fill, text, shapes, images, and clear operations. Animation progress remains separate from the operation timeline.
6. **Local persistence format:** IndexedDB autosave/load and versioned JSON import/export use a document schema with embedded image data. PNG export has explicit browser canvas size limits.
7. **No backend found:** The current functionality remains frontend-only. Browser-local persistence is not cloud sync; any future collaboration or identity service should be proposed separately.
8. **Portability:** The Swing `HAND_IMAGE_PATH` includes an absolute developer-machine path. The web build bundles `Hand.png` and does not rely on that path.
9. **Java source/build configuration:** `CodeWriter.java` declares `public class AnimatedCodeWriter`; standard `javac` requires the filename to match the public class name. No build configuration is present to explain a rename/compile step. The source also uses Java 21 collection methods; optional PDFBox/POI versions are not pinned.
10. **Accessibility and mobile input:** The web app uses pointer events, keyboard-accessible controls, responsive controls, and `touch-action: none` on the drawing surface; browser-level checks remain ongoing.

## 7. Phase 1 completion

Phase 1 analysis and this report are complete. The user subsequently approved the React architecture, browser-only DOC parsing strategy, browser-font fallback for unmapped glyphs, and full-board operation history. The original Java source was retained while the web app was implemented and verified, then removed at the user's request because the browser app does not use or compile it.

## 8. Web migration status

| Area | Status |
|---|---|
| React/Vite app shell, themes, responsive/resizable editor and canvas | Implemented; browser validation in progress |
| Typed Canvas drawing tools, pointer input, zoom, DPR-aware resize, undo/redo | Implemented |
| Source glyph paths, progressive code handwriting, animation controls and pointer modes | Implemented; 100,000-character editor input verified in-browser |
| Shape presets and queued animated artwork | Implemented |
| Single/batch image tracing, color-cell reveal, local image assets | Implemented; representative image fixtures still needed |
| TXT/Java/Markdown, DOCX, PDF, and legacy DOC import | Implemented; representative document fixtures still needed |
| IndexedDB autosave/restore, JSON import/export, PNG export | Implemented; browser and large-board edge cases still need verification |
| Full Java behavior parity | Not yet signed off |

Known web differences and limits: flood fill operates on the visible canvas viewport; PNG export rejects boards beyond safe browser canvas dimensions/pixel limits; PDF import extracts selectable text and does not OCR scans; object selection/move/resize is not added because it is not part of the Swing implementation. Local IndexedDB data remains on the current browser profile.
