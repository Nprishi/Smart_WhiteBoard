import { useEffect, useReducer, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Bold,
  Circle,
  Eraser,
  FileImage,
  FileJson,
  FileText,
  Hand,
  Highlighter,
  Italic,
  Minus,
  Moon,
  PaintBucket,
  Pause,
  PenLine,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Sun,
  Type,
  Trash2,
  Underline,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { CanvasSurface } from "./components/CanvasSurface";
import { createImageArtwork } from "./services/artwork/imageImport";
import { importTextDocument } from "./services/importExport/importDocuments";
import {
  downloadBlob,
  exportBoardJson,
  exportBoardPng,
  importBoardFile,
  listSavedBoards,
  loadSavedBoard,
  saveBoardLocally,
  type BoardSummary,
} from "./services/importExport/documentStore";
import { boardReducer, createInitialState } from "./state/boardReducer";
import type { Artwork, HandVisualMode, ImageTraceMode, Point, ToolId } from "./domain/boardTypes";
import { layoutHandwriting } from "./services/handwriting/handwriting";
import { createOperationId } from "./utils/ids";
import {
  appendContinuedWriting,
  type ContinuationLayout,
  type ContinuationMode,
} from "./utils/writingContinuation";
import { buildShapeStrokes, createStrokeSegment, offsetStrokes, type ShapePreset } from "./utils/geometry";

const toolButtons: Array<{
  id: ToolId;
  label: string;
  icon: typeof PenLine;
}> = [
  { id: "pointer", label: "Pan", icon: Hand },
  { id: "pen", label: "Pen", icon: PenLine },
  { id: "highlighter", label: "Highlighter", icon: Highlighter },
  { id: "eraser", label: "Eraser", icon: Eraser },
  { id: "fill", label: "Fill", icon: PaintBucket },
  { id: "text", label: "Text", icon: Type },
  { id: "line", label: "Line", icon: Minus },
  { id: "arrow", label: "Arrow", icon: ArrowUpRight },
  { id: "rectangle", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Ellipse", icon: Circle },
];

const imageModes: Array<{ value: ImageTraceMode; label: string }> = [
  { value: "color", label: "Color fill" },
  { value: "animated", label: "Animated sketch" },
  { value: "black-and-white", label: "Black & white" },
];

const pointerModes: Array<{ value: HandVisualMode; label: string }> = [
  { value: "hand-with-marker", label: "Hand + marker" },
  { value: "marker-only", label: "Marker only" },
  { value: "nothing", label: "No pointer" },
];

const MAX_IMAGE_UPLOAD = 20;
const ARTWORK_SPEED_PX_PER_SECOND = 240;
const continuationModes: Array<{ value: ContinuationMode; label: string }> = [
  { value: "new-line", label: "New line" },
  { value: "same-line", label: "Same line" },
  { value: "next-page", label: "Next page (A4)" },
];
const TEXT_PRESETS = [
  { label: "Heading", fontSize: 48, bold: true },
  { label: "Subheading", fontSize: 32, bold: true },
  { label: "Body", fontSize: 24, bold: false },
  { label: "Caption", fontSize: 16, bold: false },
] as const;
const FONT_FAMILIES = [
  "Arial",
  "Arial Black",
  "Arial Narrow",
  "Arial Rounded MT Bold",
  "Arial Unicode MS",
  "Avenir",
  "Avenir Next",
  "Baskerville",
  "Book Antiqua",
  "Bookman Old Style",
  "Brush Script MT",
  "Calibri",
  "Cambria",
  "Candara",
  "Century Gothic",
  "Comic Sans MS",
  "Consolas",
  "Constantia",
  "Corbel",
  "Courier",
  "Courier New",
  "DejaVu Sans",
  "DejaVu Sans Mono",
  "DejaVu Serif",
  "Didot",
  "Franklin Gothic Medium",
  "Futura",
  "Garamond",
  "Geneva",
  "Georgia",
  "Gill Sans",
  "Helvetica",
  "Helvetica Neue",
  "Impact",
  "Lato",
  "Liberation Mono",
  "Liberation Sans",
  "Liberation Serif",
  "Lucida Console",
  "Lucida Sans Unicode",
  "Menlo",
  "Monaco",
  "Montserrat",
  "Noto Sans",
  "Noto Sans Devanagari",
  "Noto Serif Devanagari",
  "Optima",
  "Palatino",
  "Palatino Linotype",
  "Perpetua",
  "Rockwell",
  "Segoe Print",
  "Segoe Script",
  "Segoe UI",
  "Segoe UI Emoji",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
  "cursive",
  "fantasy",
  "monospace",
  "sans-serif",
  "serif",
  "system-ui",
  "ui-monospace",
  "ui-rounded",
  "ui-serif",
];

function isTextTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export default function App() {
  const [state, dispatch] = useReducer(boardReducer, undefined, createInitialState);
  const [speedInput, setSpeedInput] = useState(String(state.settings.writingSpeed));
  const [continueWriting, setContinueWriting] = useState(false);
  const [continuationMode, setContinuationMode] = useState<ContinuationMode>("new-line");
  const [editorWidth, setEditorWidth] = useState(380);
  const [restored, setRestored] = useState(false);
  const [savedBoards, setSavedBoards] = useState<BoardSummary[]>([]);
  const [selectedSavedBoard, setSelectedSavedBoard] = useState("");
  const [localError, setLocalError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const boardInputRef = useRef<HTMLInputElement>(null);
  const resizeRef = useRef<{ startX: number; startY: number; width: number; height: number } | null>(null);
  const [editorHeight, setEditorHeight] = useState(310);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);

  useEffect(() => {
    setSpeedInput(String(state.settings.writingSpeed));
  }, [state.settings.writingSpeed]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const boards = await listSavedBoards();
        if (!active) return;
        setSavedBoards(boards);
        if (boards[0]) {
          const loaded = await loadSavedBoard(boards[0].id);
          if (active) {
            dispatch({ type: "board/replace", board: loaded.board, assets: loaded.assets });
            setSelectedSavedBoard(boards[0].id);
          }
        }
      } catch (error) {
        if (active) {
          dispatch({
            type: "ui/status",
            status: `Could not restore a saved board: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      } finally {
        if (active) setRestored(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!restored) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: "ui/saving", isSaving: true });
      void saveBoardLocally(state)
        .then(async () => {
          dispatch({ type: "ui/status", status: "Saved in this browser" });
          setSavedBoards(await listSavedBoards());
          setSelectedSavedBoard(state.board.id);
        })
        .catch((error: unknown) =>
          dispatch({
            type: "ui/status",
            status: `Auto-save failed: ${error instanceof Error ? error.message : String(error)}`,
          }),
        )
        .finally(() => dispatch({ type: "ui/saving", isSaving: false }));
    }, 750);
    return () => window.clearTimeout(timer);
  }, [
    restored,
    state.assets,
    state.board.backgroundColor,
    state.board.id,
    state.board.title,
    state.board.updatedAt,
    state.history.cursor,
    state.history.operations,
    state.writing.sourceText,
  ]);

  useEffect(() => {
    if (state.artworkQueue.length === 0 || state.writing.status === "paused") return;
    const operationId = state.writing.activeArtworkId ?? state.artworkQueue[0]!;
    const operation = state.history.operations
      .slice(0, state.history.cursor)
      .find((candidate) => candidate.kind === "artwork" && candidate.artwork.id === operationId);
    if (!operation || operation.kind !== "artwork") return;
    if (!state.writing.activeArtworkId) {
      dispatch({ type: "artwork/progress", operationId, distance: 0 });
      return;
    }

    let animationFrame = 0;
    let lastTimestamp = performance.now();
    let lastUpdate = lastTimestamp;
    let distance = state.writing.artworkDistance;
    const advance = (timestamp: number) => {
      const elapsed = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;
      if (state.settings.writingSpeed > 0) {
        distance = Math.min(
          operation.artwork.totalLength,
          distance + elapsed * state.settings.writingSpeed * ARTWORK_SPEED_PX_PER_SECOND,
        );
      }
      const completed = distance >= operation.artwork.totalLength;
      if (timestamp - lastUpdate >= 33 || completed) {
        dispatch(
          completed
            ? { type: "artwork/complete", operationId }
            : { type: "artwork/progress", operationId, distance },
        );
        lastUpdate = timestamp;
      }
      if (!completed) animationFrame = requestAnimationFrame(advance);
    };
    if (state.settings.writingSpeed > 0) animationFrame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animationFrame);
  }, [
    state.artworkQueue,
    state.history.cursor,
    state.history.operations,
    state.settings.writingSpeed,
    state.writing.activeArtworkId,
    state.writing.artworkDistance,
    state.writing.status,
  ]);

  useEffect(() => {
    if (state.writing.status !== "running") return;
    if (state.artworkQueue.length > 0) return;
    if (!state.writing.sourceText.length) {
      dispatch({
        type: "writing/update",
        writing: { ...state.writing, status: "idle", cursor: 0 },
      });
      dispatch({ type: "ui/status", status: "Add or import source text before writing." });
      return;
    }

    let animationFrame = 0;
    let lastTimestamp = performance.now();
    let lastUpdate = lastTimestamp;
    let cursor = state.writing.cursor;
    let pauseRemaining = state.writing.penPauseRemaining;
    const advance = (timestamp: number) => {
      const elapsed = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;
      if (state.settings.writingSpeed <= 0) return;
      if (pauseRemaining > 0) {
        pauseRemaining = Math.max(0, pauseRemaining - elapsed * Math.max(0.35, state.settings.writingSpeed));
      } else {
        const previousIndex = Math.floor(cursor);
        const currentCharacter = state.writing.sourceText.charAt(
          Math.min(previousIndex, state.writing.sourceText.length - 1),
        );
        const speedFactor = currentCharacter === " "
          ? 3.2
          : currentCharacter === "\n"
            ? 2.8
            : 1;
        cursor = Math.min(
          state.writing.sourceText.length,
          cursor + elapsed * 3.4 * state.settings.writingSpeed * speedFactor,
        );
        const nextIndex = Math.floor(cursor);
        if (nextIndex > previousIndex && nextIndex < state.writing.sourceText.length) {
          const finishedCharacter = state.writing.sourceText.charAt(previousIndex);
          pauseRemaining = finishedCharacter === "\n"
            ? 0.14
            : finishedCharacter === " "
              ? 0.03
              : /\s/.test(finishedCharacter)
                ? 0
                : 0.045;
        }
      }
      const completed = cursor >= state.writing.sourceText.length;
      if (timestamp - lastUpdate >= 33 || completed) {
        dispatch({
          type: "writing/update",
          writing: {
            ...state.writing,
            cursor,
            penPauseRemaining: pauseRemaining,
            status: completed ? "completed" : "running",
          },
        });
        lastUpdate = timestamp;
      }
      if (!completed) animationFrame = requestAnimationFrame(advance);
    };
    animationFrame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animationFrame);
  }, [
    state.settings.writingSpeed,
    state.artworkQueue,
    state.writing.cursor,
    state.writing.penPauseRemaining,
    state.writing.sourceText,
    state.writing.status,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTextTarget(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? "history/redo" : "history/undo" });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        dispatch({ type: "history/redo" });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow();
      } else if (event.code === "Space") {
        event.preventDefault();
        if (state.writing.status === "running") {
          dispatch({ type: "writing/update", writing: { ...state.writing, status: "paused" } });
        } else if (state.writing.status === "paused") {
          dispatch({ type: "writing/update", writing: { ...state.writing, status: "running" } });
        }
      } else if (event.key === "Enter" && event.target === document.body) {
        event.preventDefault();
        startWriting();
      } else if (event.key === "Escape") {
        dispatch({
          type: "writing/update",
          writing: { ...state.writing, status: "idle", cursor: 0, penPauseRemaining: 0 },
        });
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const board = document.querySelector<HTMLElement>(".board-scroll");
        board?.scrollBy({ top: event.key === "ArrowUp" ? -40 : 40 });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function saveNow(): Promise<void> {
    dispatch({ type: "ui/saving", isSaving: true });
    try {
      await saveBoardLocally(state);
      dispatch({ type: "ui/status", status: "Board saved in this browser" });
      setSavedBoards(await listSavedBoards());
      setSelectedSavedBoard(state.board.id);
    } catch (error) {
      dispatch({
        type: "ui/status",
        status: `Save failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      dispatch({ type: "ui/saving", isSaving: false });
    }
  }

  function startWriting(): void {
    const newText = state.sourceDraft;
    if (!newText) return;

    let writingSource = newText;
    let cursor = 0;
    if (continueWriting && state.writing.sourceText) {
      let layoutMetrics: ContinuationLayout | undefined;
      if (continuationMode === "next-page") {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not calculate the next A4 writing position.");
        const viewportWidth = document.querySelector(".board-scroll")?.clientWidth ?? state.board.canvasSize.width;
        const boardWidth = Math.max(720, viewportWidth / state.zoom);
        const layout = layoutHandwriting(
          state.writing.sourceText,
          boardWidth,
          context,
          state.settings.toolSettings.text.fontFamily,
        );
        const currentBaseline = layout.textBottomY - layout.lineHeight;
        layoutMetrics = {
          currentBaseline,
          firstBaseline: layout.placements[0]?.baselineY ?? currentBaseline,
          lineHeight: layout.lineHeight,
        };
      }
      const continuation = appendContinuedWriting(
        state.writing.sourceText,
        newText,
        continuationMode,
        layoutMetrics,
      );
      writingSource = continuation.source;
      cursor = continuation.cursor;
    }

    dispatch({ type: "board/source", source: writingSource });
    dispatch({
      type: "writing/update",
      writing: {
        ...state.writing,
        sourceText: writingSource,
        status: "running",
        cursor,
        speed: state.settings.writingSpeed,
        penPauseRemaining: 0,
        activeArtworkId: null,
        artworkDistance: 0,
      },
    });
    if (continueWriting) dispatch({ type: "source/draft", source: "" });
  }

  function restartWriting(): void {
    if (!state.writing.sourceText) return;
    dispatch({
      type: "writing/update",
      writing: {
        ...state.writing,
        status: "running",
        cursor: 0,
        speed: state.settings.writingSpeed,
        penPauseRemaining: 0,
        activeArtworkId: null,
        artworkDistance: 0,
      },
    });
  }

  function commitSpeedInput(): void {
    const rawSpeed = speedInput.trim();
    const speed = Number(rawSpeed);
    if (!rawSpeed || !Number.isFinite(speed) || speed < 0 || speed > 1000) {
      setSpeedInput(String(state.settings.writingSpeed));
      dispatch({ type: "ui/status", status: "Writing speed must be between 0 and 1000." });
      return;
    }
    dispatch({ type: "settings/speed", speed });
  }

  function resetBoard(): void {
    if (!window.confirm("Start a new board? Your current board is saved locally.")) return;
    dispatch({ type: "board/new" });
    setSelectedSavedBoard("");
  }

  async function handleSourceFile(file: File): Promise<void> {
    setLocalError("");
    try {
      const imported = await importTextDocument(file);
      dispatch({ type: "source/draft", source: imported.text.replace(/\r/g, "").replace(/\t/g, "    ") });
      dispatch({ type: "ui/status", status: `Imported ${imported.sourceName}` });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLocalError(message);
      dispatch({ type: "ui/status", status: `Document import failed: ${message}` });
    }
  }

  async function handleImageUpload(files: readonly File[], point: Point): Promise<void> {
    if (files.length > MAX_IMAGE_UPLOAD) {
      dispatch({ type: "ui/status", status: `Select no more than ${MAX_IMAGE_UPLOAD} images at a time.` });
      return;
    }
    const failures: string[] = [];
    for (const [index, file] of files.entries()) {
      const position = {
        x: point.x + (index % 4) * 450,
        y: point.y + Math.floor(index / 4) * 390,
      };
      try {
        const result = await createImageArtwork(file, position, state.settings.imageTraceMode);
        dispatch({ type: "assets/add", asset: result.asset, blob: result.blob });
        dispatch({ type: "operation/commit", operation: result.operation });
        dispatch({ type: "artwork/enqueue", operationId: result.operation.artwork.id });
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    dispatch({
      type: "ui/status",
      status: failures.length > 0
        ? `Added ${files.length - failures.length} image(s); ${failures.join(" | ")}`
        : `Added ${files.length} image(s) to the drawing queue`,
    });
  }

  function handleInsertPreset(preset: ShapePreset, point: Point): void {
    const strokes = offsetStrokes(buildShapeStrokes(preset), point.x, point.y);
    const segments = strokes.map(createStrokeSegment);
    const points = strokes.flat();
    const minX = Math.min(...points.map((entry) => entry.x));
    const minY = Math.min(...points.map((entry) => entry.y));
    const maxX = Math.max(...points.map((entry) => entry.x));
    const maxY = Math.max(...points.map((entry) => entry.y));
    const sketchLength = segments.reduce((sum, segment) => sum + segment.length, 0);
    const artwork: Artwork = {
      id: createOperationId(),
      strokes: segments,
      color: state.settings.toolSettings.pen.color,
      lineWidth: 2.4,
      bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      sketchLength,
      totalLength: sketchLength,
      fill: null,
    };
    const operation = { id: createOperationId(), kind: "artwork" as const, artwork };
    dispatch({ type: "operation/commit", operation });
    dispatch({ type: "artwork/enqueue", operationId: artwork.id });
  }

  async function handleBoardFile(file: File): Promise<void> {
    try {
      const loaded = await importBoardFile(file);
      dispatch({ type: "board/replace", board: loaded.board, assets: loaded.assets });
      setSelectedSavedBoard("");
      dispatch({ type: "ui/status", status: `Opened ${file.name}` });
    } catch (error) {
      dispatch({
        type: "ui/status",
        status: `Could not open board: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  async function loadSelectedBoard(id: string): Promise<void> {
    setSelectedSavedBoard(id);
    if (!id) return;
    try {
      const loaded = await loadSavedBoard(id);
      dispatch({ type: "board/replace", board: loaded.board, assets: loaded.assets });
      dispatch({ type: "ui/status", status: "Opened saved board" });
    } catch (error) {
      dispatch({
        type: "ui/status",
        status: `Could not open saved board: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  async function exportJson(): Promise<void> {
    try {
      downloadBlob(await exportBoardJson(state), `${state.board.title || "whiteboard"}.smartboard.json`);
      dispatch({ type: "ui/status", status: "Board JSON exported" });
    } catch (error) {
      dispatch({
        type: "ui/status",
        status: `JSON export failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  async function exportPng(): Promise<void> {
    try {
      downloadBlob(await exportBoardPng(state), `${state.board.title || "whiteboard"}.png`);
      dispatch({ type: "ui/status", status: "PNG exported" });
    } catch (error) {
      dispatch({
        type: "ui/status",
        status: `PNG export failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  function handleResizeStart(event: PointerEvent<HTMLDivElement>): void {
    resizeRef.current = { startX: event.clientX, startY: event.clientY, width: editorWidth, height: editorHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleResizeMove(event: PointerEvent<HTMLDivElement>): void {
    const resize = resizeRef.current;
    if (!resize) return;
    if (window.matchMedia("(max-width: 760px)").matches) {
      setEditorHeight(Math.min(window.innerHeight * 0.65, Math.max(170, resize.height + event.clientY - resize.startY)));
    } else {
      setEditorWidth(Math.min(620, Math.max(260, resize.width + event.clientX - resize.startX)));
    }
  }

  const activeTool = state.settings.toolSettings.activeTool;
  const currentColor = activeTool === "highlighter"
    ? state.settings.toolSettings.highlighter.color
    : activeTool === "text"
      ? state.settings.toolSettings.text.color
    : ["rectangle", "ellipse", "line", "arrow"].includes(activeTool)
      ? state.settings.toolSettings.shape.color
      : state.settings.toolSettings.pen.color;

  return (
    <main className={`app-shell theme-${state.settings.theme}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><PenLine size={18} /></div>
          <div>
            <p className="eyebrow">SMART WHITEBOARD</p>
            <input
              className="board-title"
              aria-label="Board title"
              value={state.board.title}
              onChange={(event) => dispatch({ type: "board/title", title: event.target.value })}
              maxLength={100}
            />
          </div>
        </div>
        <div className="topbar-actions">
          <span className="save-status" role="status">{state.isSaving ? "Saving…" : state.status}</span>
          <button className="icon-button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={state.history.cursor === 0} onClick={() => dispatch({ type: "history/undo" })}>
            <Undo2 size={17} />
          </button>
          <button className="icon-button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={state.history.cursor >= state.history.operations.length} onClick={() => dispatch({ type: "history/redo" })}>
            <Redo2 size={17} />
          </button>
          <button className="button button-subtle" onClick={() => void saveNow()}><Save size={16} /> Save</button>
          <button className="icon-button" aria-label="Toggle theme" title="Toggle light/dark theme" onClick={() => dispatch({ type: "settings/theme", theme: state.settings.theme === "light" ? "dark" : "light" })}>
            {state.settings.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          <button className="icon-button danger-hover" aria-label="New board" title="New board" onClick={resetBoard}><RotateCcw size={17} /></button>
        </div>
      </header>

      <section className="toolbar" aria-label="Whiteboard tools">
        <div className="tool-group tool-picker">
          {toolButtons.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`tool-button ${activeTool === id ? "selected" : ""}`}
              aria-label={label}
              title={label}
              aria-pressed={activeTool === id}
              onClick={() => dispatch({ type: "settings/tool", tool: id })}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
          <button className="tool-button" title="Insert image" aria-label="Insert image" onClick={() => document.getElementById("board-image-input")?.click()}>
            <FileImage size={17} /><span>Image</span>
          </button>
        </div>
        <div className="tool-group tool-settings">
          <label className="color-control" title="Drawing color">
            <span className="sr-only">Drawing color</span>
            <input
              type="color"
              value={currentColor}
              onChange={(event) => {
                if (activeTool === "text") dispatch({ type: "settings/text", update: { color: event.target.value } });
                else if (activeTool === "highlighter") dispatch({ type: "settings/highlighter", update: { color: event.target.value } });
                else if (["rectangle", "ellipse", "line", "arrow"].includes(activeTool)) dispatch({ type: "settings/shape", update: { color: event.target.value } });
                else dispatch({ type: "settings/pen", update: { color: event.target.value } });
              }}
            />
          </label>
          {["pen", "highlighter", "eraser", "line", "arrow", "rectangle", "ellipse"].includes(activeTool) && (
            <label className="range-control">
              <span>Size</span>
              <input
                type="range"
                min={activeTool === "eraser" ? 4 : 1}
                max={activeTool === "eraser" ? 60 : 32}
                value={
                  activeTool === "eraser"
                    ? state.settings.toolSettings.eraserWidth
                    : activeTool === "highlighter"
                      ? state.settings.toolSettings.highlighter.width
                      : ["line", "arrow", "rectangle", "ellipse"].includes(activeTool)
                        ? state.settings.toolSettings.shape.width
                        : state.settings.toolSettings.pen.width
                }
                onChange={(event) => {
                  const width = Number(event.target.value);
                  if (activeTool === "eraser") dispatch({ type: "settings/eraser", width });
                  else if (activeTool === "highlighter") dispatch({ type: "settings/highlighter", update: { width } });
                  else if (["line", "arrow", "rectangle", "ellipse"].includes(activeTool)) dispatch({ type: "settings/shape", update: { width } });
                  else dispatch({ type: "settings/pen", update: { width } });
                }}
              />
            </label>
          )}
          {["pen", "highlighter", "line", "arrow", "rectangle", "ellipse"].includes(activeTool) && (
            <label className="range-control">
              <span>Opacity</span>
              <input
                type="range"
                min="10"
                max="100"
                value={Math.round((
                  activeTool === "highlighter"
                    ? state.settings.toolSettings.highlighter.opacity
                    : ["line", "arrow", "rectangle", "ellipse"].includes(activeTool)
                      ? state.settings.toolSettings.shape.opacity
                      : state.settings.toolSettings.pen.opacity
                ) * 100)}
                onChange={(event) => {
                  const opacity = Number(event.target.value) / 100;
                  if (activeTool === "highlighter") dispatch({ type: "settings/highlighter", update: { opacity } });
                  else if (["line", "arrow", "rectangle", "ellipse"].includes(activeTool)) dispatch({ type: "settings/shape", update: { opacity } });
                  else dispatch({ type: "settings/pen", update: { opacity } });
                }}
              />
            </label>
          )}
          {["rectangle", "ellipse"].includes(activeTool) && (
            <label className="select-control">
              <span>Fill</span>
              <input
                type="color"
                value={state.settings.toolSettings.shape.fillColor ?? "#ffffff"}
                onChange={(event) => dispatch({ type: "settings/shape", update: { fillColor: event.target.value } })}
                aria-label="Shape fill color"
              />
              <button className="text-button" onClick={() => dispatch({ type: "settings/shape", update: { fillColor: null } })}>None</button>
            </label>
          )}
          {activeTool === "text" && (
            <>
              <label className="select-control">
                <span>Font family</span>
                <select
                  value={state.settings.toolSettings.text.fontFamily}
                  onChange={(event) => {
                    const fontFamily = event.target.value;
                    if (fontFamily === "Noto Sans Devanagari") {
                      void document.fonts.load(`24px "${fontFamily}"`, "नेपाली").then((faces) => {
                        if (faces.length === 0) throw new Error("No matching Unicode Nepali font face was loaded.");
                        dispatch({ type: "settings/text", update: { fontFamily } });
                        dispatch({ type: "ui/status", status: "Unicode Nepali font ready" });
                      }).catch((error: unknown) => {
                        dispatch({
                          type: "ui/status",
                          status: `Could not load the Unicode Nepali font: ${error instanceof Error ? error.message : String(error)}`,
                        });
                      });
                    } else {
                      dispatch({ type: "settings/text", update: { fontFamily } });
                    }
                  }}
                  aria-label="Text font"
                >
                  {FONT_FAMILIES.map((font) => <option value={font} key={font}>{font}</option>)}
                </select>
              </label>
              <label className="range-control">
                <span>Size</span>
                <input
                  type="range"
                  min="10"
                  max="72"
                  value={state.settings.toolSettings.text.fontSize}
                  onChange={(event) => dispatch({ type: "settings/text", update: { fontSize: Number(event.target.value) } })}
                />
              </label>
              <div className="text-style-buttons" aria-label="Text formatting">
                <button className={`icon-button style-toggle ${state.settings.toolSettings.text.bold ? "selected" : ""}`} aria-label="Bold text" aria-pressed={state.settings.toolSettings.text.bold} onClick={() => dispatch({ type: "settings/text", update: { bold: !state.settings.toolSettings.text.bold } })}><Bold size={15} /></button>
                <button className={`icon-button style-toggle ${state.settings.toolSettings.text.italic ? "selected" : ""}`} aria-label="Italic text" aria-pressed={state.settings.toolSettings.text.italic} onClick={() => dispatch({ type: "settings/text", update: { italic: !state.settings.toolSettings.text.italic } })}><Italic size={15} /></button>
                <button className={`icon-button style-toggle ${state.settings.toolSettings.text.underline ? "selected" : ""}`} aria-label="Underline text" aria-pressed={state.settings.toolSettings.text.underline} onClick={() => dispatch({ type: "settings/text", update: { underline: !state.settings.toolSettings.text.underline } })}><Underline size={15} /></button>
              </div>
              <label className="select-control">
                <span>Preset</span>
                <select
                  aria-label="Text preset"
                  value=""
                  onChange={(event) => {
                    const preset = TEXT_PRESETS.find((item) => item.label === event.target.value);
                    if (preset) dispatch({ type: "settings/text", update: { fontSize: preset.fontSize, bold: preset.bold } });
                  }}
                >
                  <option value="">Choose</option>
                  {TEXT_PRESETS.map((preset) => <option value={preset.label} key={preset.label}>{preset.label}</option>)}
                </select>
              </label>
            </>
          )}
          <label className="select-control">
            <span>Pointer</span>
            <select
              value={state.settings.handVisualMode}
              onChange={(event) => dispatch({ type: "settings/pointer", mode: event.target.value as HandVisualMode })}
              aria-label="Writing pointer style"
            >
              {pointerModes.map((mode) => <option value={mode.value} key={mode.value}>{mode.label}</option>)}
            </select>
          </label>
          <label className="select-control">
            <span>Image trace</span>
            <select
              value={state.settings.imageTraceMode}
              onChange={(event) => dispatch({ type: "settings/image-trace", mode: event.target.value as ImageTraceMode })}
              aria-label="Image tracing style"
            >
              {imageModes.map((mode) => <option value={mode.value} key={mode.value}>{mode.label}</option>)}
            </select>
          </label>
        </div>
        <div className="tool-group zoom-controls">
          <button className="icon-button" aria-label="Zoom out" onClick={() => dispatch({ type: "viewport/zoom", zoom: state.zoom - 0.1 })}><ZoomOut size={17} /></button>
          <span className="zoom-label">{Math.round(state.zoom * 100)}%</span>
          <button className="icon-button" aria-label="Zoom in" onClick={() => dispatch({ type: "viewport/zoom", zoom: state.zoom + 0.1 })}><ZoomIn size={17} /></button>
          <label className="background-control" title="Canvas background">
            <span>Background</span>
            <input type="color" value={state.board.backgroundColor} onChange={(event) => dispatch({ type: "board/background", color: event.target.value })} />
          </label>
        </div>
      </section>

      <div
        className="workspace-grid"
        style={{ "--editor-width": `${editorWidth}px`, "--editor-height": `${editorHeight}px` } as CSSProperties}
      >
        <aside className="editor-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">SOURCE</p>
              <h2>Write code</h2>
            </div>
            <span className="character-count">{state.sourceDraft.length.toLocaleString()} chars</span>
          </div>
          <textarea
            className="source-editor"
            aria-label="Code or text to write on the board"
            spellCheck={false}
            value={state.sourceDraft}
            onChange={(event) => dispatch({
              type: "source/draft",
              source: event.target.value.replace(/\r/g, "").replace(/\t/g, "    "),
            })}
            placeholder="Paste code or text here — large documents are supported."
          />
          {localError && <p className="error-message" role="alert">{localError}</p>}
          <div className="continuation-controls">
            <label className="continue-toggle">
              <input
                type="checkbox"
                checked={continueWriting}
                onChange={(event) => setContinueWriting(event.target.checked)}
              />
              <span>Continue writing</span>
            </label>
            {continueWriting && (
              <label className="select-control continuation-position">
                <span>Continue at</span>
                <select
                  aria-label="Continue writing position"
                  value={continuationMode}
                  onChange={(event) => setContinuationMode(event.target.value as ContinuationMode)}
                >
                  {continuationModes.map((mode) => (
                    <option value={mode.value} key={mode.value}>{mode.label}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="editor-actions">
            <button className="button button-primary" onClick={startWriting} disabled={state.writing.status === "running" || !state.sourceDraft}>
              <Play size={16} /> Write
            </button>
            {state.writing.status === "running" ? (
              <button className="button button-subtle" onClick={() => dispatch({ type: "writing/update", writing: { ...state.writing, status: "paused" } })}><Pause size={16} /> Pause</button>
            ) : state.writing.status === "paused" ? (
              <button className="button button-subtle" onClick={() => dispatch({ type: "writing/update", writing: { ...state.writing, status: "running" } })}><Play size={16} /> Resume</button>
            ) : null}
            <button className="icon-button" aria-label="Restart writing" title="Restart writing" onClick={restartWriting} disabled={!state.writing.sourceText}><RotateCcw size={16} /></button>
            <button className="icon-button danger-hover" aria-label="Clear canvas" title="Clear drawings" onClick={() => {
              dispatch({ type: "operation/commit", operation: { id: createOperationId(), kind: "clear-manual-board" } });
              dispatch({ type: "writing/update", writing: { ...state.writing, cursor: 0, status: "idle" } });
            }}><Eraser size={16} /></button>
            <button
              className="button button-subtle danger-hover"
              aria-label="Clear all whiteboard"
              title="Clear all content; Undo restores it"
              onClick={() => dispatch({
                type: "operation/commit",
                operation: {
                  id: createOperationId(),
                  kind: "clear-all-board",
                  previousWriting: state.writing,
                  previousArtworkQueue: state.artworkQueue,
                  previousSourceDraft: state.sourceDraft,
                },
              })}
            ><Trash2 size={16} /> Clear all</button>
          </div>
          <div className="writing-progress">
            <div className="progress-caption">
              <span>
                {state.writing.status === "completed"
                  ? "Writing completed"
                  : state.writing.status === "paused"
                    ? "Writing paused"
                    : state.writing.status === "running"
                      ? "Writing in progress"
                      : "Ready to write"}
              </span>
              <span>
                {Math.min(state.writing.sourceText.length, Math.floor(state.writing.cursor)).toLocaleString()}
                {" / "}
                {state.writing.sourceText.length.toLocaleString()}
              </span>
            </div>
            <progress
              aria-label="Writing progress"
              max={Math.max(1, state.writing.sourceText.length)}
              value={Math.min(state.writing.sourceText.length, state.writing.cursor)}
            />
          </div>
          <label className="speed-control">
            <span>Writing speed</span>
            <div className="speed-value">
              <input
                type="number"
                min="0"
                max="1000"
                step="any"
                inputMode="decimal"
                value={speedInput}
                aria-label="Custom writing speed"
                title="Enter a decimal speed from 0 to 1000"
                onChange={(event) => setSpeedInput(event.target.value)}
                onBlur={commitSpeedInput}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
              />
              <span aria-hidden="true">×</span>
            </div>
            <input
              type="range"
              min="0"
              max="1000"
              step="0.1"
              value={state.settings.writingSpeed}
              onChange={(event) => dispatch({ type: "settings/speed", speed: Number(event.target.value) })}
            />
          </label>
          <div className="source-file-row">
            <button className="button button-subtle" onClick={() => fileInputRef.current?.click()}><FileText size={16} /> Import text</button>
            <span>TXT · Java · MD · PDF · DOCX · DOC</span>
            <input
              ref={fileInputRef}
              className="hidden"
              type="file"
              accept=".txt,.java,.md,.pdf,.docx,.doc,text/plain,text/markdown,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void handleSourceFile(file);
                event.currentTarget.value = "";
              }}
            />
          </div>
          <div className="source-file-row board-files">
            <button className="button button-subtle" onClick={() => void exportJson()}><FileJson size={16} /> Export JSON</button>
            <button className="button button-subtle" onClick={() => void exportPng()}><ArrowDownToLine size={16} /> PNG</button>
            <button className="button button-subtle" onClick={() => boardInputRef.current?.click()}><Upload size={16} /> Open file</button>
            <input
              ref={boardInputRef}
              className="hidden"
              type="file"
              accept=".json,.smartboard.json,application/json"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void handleBoardFile(file);
                event.currentTarget.value = "";
              }}
            />
          </div>
          <div className="saved-board-row">
            <label htmlFor="saved-boards">Saved boards</label>
            <select
              id="saved-boards"
              value={selectedSavedBoard}
              onChange={(event) => void loadSelectedBoard(event.target.value)}
            >
              <option value="">Choose a saved board</option>
              {savedBoards.map((board) => <option value={board.id} key={board.id}>{board.title || "Untitled board"}</option>)}
            </select>
          </div>
          <div className="panel-footnote">
            <span className="status-dot" />
            <span>Saved locally in this browser; no cloud sync.</span>
          </div>
        </aside>

        <div
          className="resize-handle"
          role="separator"
          aria-label="Resize source panel"
          aria-orientation="vertical"
          tabIndex={0}
          onPointerDown={(event) => handleResizeStart(event)}
          onPointerMove={(event) => handleResizeMove(event)}
          onPointerUp={() => { resizeRef.current = null; }}
          onPointerCancel={() => { resizeRef.current = null; }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") setEditorWidth((width) => Math.max(260, width - 24));
            if (event.key === "ArrowRight") setEditorWidth((width) => Math.min(620, width + 24));
          }}
        >
          <span><ArrowLeftRight size={14} /></span>
        </div>

        <section className="board-panel" aria-label="Drawing workspace">
          <div className="board-panel-header">
            <div>
              <p className="eyebrow">CANVAS</p>
              <h2>Whiteboard</h2>
            </div>
            <p className="board-hint"><Hand size={14} /> Drag with Pan to move around</p>
          </div>
          <CanvasSurface
            state={state}
            dispatch={dispatch}
            onImageUpload={handleImageUpload}
            onInsertPreset={handleInsertPreset}
          />
        </section>
      </div>
    </main>
  );
}
