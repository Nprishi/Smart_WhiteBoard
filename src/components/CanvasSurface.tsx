import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent,
} from "react";
import type {
  Artwork,
  BoardOperation,
  FillSpan,
  InkStrokeOperation,
  Point,
  PointerPoint,
  ShapeKind,
  ShapeOperation,
  TextObject,
  TextOperation,
} from "../domain/boardTypes";
import { samplePolyline, type ShapePreset } from "../utils/geometry";
import handImageUrl from "../../Hand.png";
import type { AppAction, AppState } from "../state/boardReducer";
import { floodFillVisiblePixels } from "../services/canvas/floodFill";
import { drawPreview, renderBoard } from "../services/canvas/renderBoard";
import { layoutHandwriting } from "../services/handwriting/handwriting";
import { createOperationId } from "../utils/ids";

interface CanvasSurfaceProps {
  state: AppState;
  dispatch: Dispatch<AppAction>;
  onImageUpload: (files: readonly File[], point: Point) => Promise<void>;
  onInsertPreset: (preset: ShapePreset, point: Point) => void;
}

interface DraftStroke {
  type: "stroke";
  points: PointerPoint[];
  role: "pen" | "highlighter" | "eraser";
}

interface DraftShape {
  type: "shape";
  start: Point;
  end: Point;
  shape: ShapeKind;
}

type Draft = DraftStroke | DraftShape;

const SHAPE_PRESETS: readonly ShapePreset[] = ["Circle", "Rectangle", "Square", "Triangle", "Box"];

interface Viewport {
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
}

interface TextEntry {
  point: Point;
  value: string;
}

function operationBottom(operation: BoardOperation): number {
  switch (operation.kind) {
    case "stroke":
      return Math.max(0, ...operation.points.map((point) => point.y)) + operation.style.width;
    case "shape":
      return Math.max(operation.start.y, operation.end.y) + operation.style.width;
    case "text":
      return operation.object.position.y + operation.object.measuredSize.height;
    case "artwork":
      return operation.artwork.bounds.y + operation.artwork.bounds.height;
    case "fill":
      return Math.max(0, ...operation.spans.map((span) => span.y)) + 1;
    case "remove-text":
    case "clear-manual-board":
    case "clear-all-board":
      return 0;
  }
}

function colorChannels(color: string): number[] {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Could not initialize the canvas color parser.");
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data);
}

function closeImageBitmaps(images: Readonly<Record<string, CanvasImageSource>>): void {
  for (const image of Object.values(images)) {
    if ("close" in image && typeof image.close === "function") image.close();
  }
}

function isNearColor(first: ArrayLike<number>, second: readonly number[], tolerance = 18): boolean {
  return second.every((channel, index) => Math.abs(first[index]! - channel) <= tolerance);
}

function pointerPoint(event: PointerEvent<HTMLCanvasElement>, point: Point): PointerPoint {
  return {
    ...point,
    pressure: event.pointerType === "mouse" ? 0.5 : event.pressure || 0.5,
    timestamp: event.timeStamp,
    pointerType: event.pointerType === "touch" || event.pointerType === "pen" ? event.pointerType : "mouse",
  };
}

function hitText(state: AppState, point: Point): string[] {
  const removed = new Set(
    state.history.operations
      .slice(0, state.history.cursor)
      .flatMap((operation) => operation.kind === "remove-text" ? operation.targetIds : []),
  );
  return state.history.operations
    .slice(0, state.history.cursor)
    .filter((operation) => operation.kind === "text" && !removed.has(operation.object.id))
    .filter((operation): operation is TextOperation => operation.kind === "text")
    .filter((operation) => {
      const { position, measuredSize } = operation.object;
      return (
        point.x >= position.x &&
        point.x <= position.x + measuredSize.width &&
        point.y >= position.y &&
        point.y <= position.y + measuredSize.height
      );
    })
    .map((operation) => operation.object.id);
}

function artworkTip(artwork: Artwork, distance: number): Point | null {
  let remaining = Math.max(0, Math.min(distance, artwork.sketchLength));
  for (let index = 0; index < artwork.strokes.length; index += 1) {
    const segment = artwork.strokes[index]!;
    if (remaining <= segment.length) return samplePolyline(segment.points, remaining / segment.length);
    remaining -= segment.length;
    const travelLength = segment.travelAfter ?? 0;
    const nextPoint = artwork.strokes[index + 1]?.points[0];
    if (travelLength > 0 && nextPoint && remaining <= travelLength) {
      const start = segment.points.at(-1)!;
      const progress = remaining / travelLength;
      return {
        x: start.x + (nextPoint.x - start.x) * progress,
        y: start.y + (nextPoint.y - start.y) * progress,
      };
    }
    remaining -= travelLength;
  }
  if (artwork.fill && distance > artwork.sketchLength && artwork.fill.fillOrder.length > 0) {
    const fillIndex = Math.min(
      artwork.fill.fillOrder.length - 1,
      Math.floor(distance - artwork.sketchLength),
    );
    const cell = artwork.fill.fillOrder[fillIndex]!;
    return {
      x: artwork.bounds.x + (cell % artwork.fill.columns) * artwork.fill.cellSize,
      y: artwork.bounds.y + Math.floor(cell / artwork.fill.columns) * artwork.fill.cellSize,
    };
  }
  return artwork.strokes.at(-1)?.points.at(-1) ?? null;
}

export function CanvasSurface({ state, dispatch, onImageUpload, onInsertPreset }: CanvasSurfaceProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const draftRef = useRef<Draft | null>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const [viewport, setViewport] = useState<Viewport>({ width: 900, height: 620, scrollLeft: 0, scrollTop: 0 });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [textEntry, setTextEntry] = useState<TextEntry | null>(null);
  const [images, setImages] = useState<Readonly<Record<string, CanvasImageSource>>>({});
  const [handImage, setHandImage] = useState<HTMLImageElement>();
  const [selectedPreset, setSelectedPreset] = useState<ShapePreset>("Circle");
  const settings = state.settings.toolSettings;
  const boardWidth = Math.max(720, viewport.width / state.zoom);
  const sourceLayout = useMemo(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the handwriting layout context.");
    return layoutHandwriting(
      state.writing.sourceText,
      boardWidth,
      context,
      settings.text.fontFamily,
    );
  }, [boardWidth, settings.text.fontFamily, state.writing.sourceText]);
  const operationHeight = Math.max(
    0,
    ...state.history.operations.slice(0, state.history.cursor).map(operationBottom),
  );
  const contentHeight = Math.max(
    state.board.canvasSize.height,
    sourceLayout.textBottomY + 60,
    operationHeight + 60,
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const updateSize = () => {
      const style = window.getComputedStyle(element);
      setViewport((current) => ({
        ...current,
        width: Math.max(0, element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)),
        height: Math.max(0, element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)),
        scrollLeft: element.scrollLeft,
        scrollTop: element.scrollTop,
      }));
    };
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    updateSize();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setHandImage(image);
    image.onerror = () => dispatch({ type: "ui/status", status: "The hand pointer image could not be loaded." });
    image.src = handImageUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [dispatch]);

  useEffect(() => {
    const entries = Object.entries(state.assets);
    let active = true;
    let ownershipTransferred = false;
    const loaded: Record<string, CanvasImageSource> = {};
    void Promise.all(entries.map(async ([id, blob]) => {
      try {
        const bitmap = await createImageBitmap(blob);
        if (active) loaded[id] = bitmap;
        else bitmap.close();
      } catch (error) {
        if (active) {
          dispatch({
            type: "ui/status",
            status: `Could not load an image asset: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }
    })).then(() => {
      if (active) {
        ownershipTransferred = true;
        setImages(loaded);
      }
    });
    return () => {
      active = false;
      if (!ownershipTransferred) closeImageBitmaps(loaded);
    };
  }, [dispatch, state.assets]);

  useEffect(() => () => closeImageBitmaps(images), [images]);

  useLayoutEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas || viewport.width <= 0 || viewport.height <= 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(viewport.width * ratio));
    const height = Math.max(1, Math.round(viewport.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not initialize the whiteboard canvas.");
    renderBoard({
      context,
      operations: state.history.operations.slice(0, state.history.cursor),
      sourceLayout,
      writingCursor: state.writing.cursor,
      backgroundColor: state.board.backgroundColor,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      zoom: state.zoom,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      handMode: state.settings.handVisualMode,
      images,
      ...(handImage ? { handImage } : {}),
      writingActive:
        state.artworkQueue.length === 0 &&
        (state.writing.status === "running" || state.writing.status === "paused"),
      artworkQueue: state.artworkQueue,
      activeArtworkId: state.writing.activeArtworkId,
      artworkDistance: state.writing.artworkDistance,
    });
  }, [
    images,
    handImage,
    sourceLayout,
    state.artworkQueue,
    state.board.backgroundColor,
    state.history.cursor,
    state.history.operations,
    state.settings.handVisualMode,
    state.writing.cursor,
    state.writing.activeArtworkId,
    state.writing.artworkDistance,
    state.writing.status,
    state.zoom,
    viewport,
  ]);

  useLayoutEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || viewport.width <= 0 || viewport.height <= 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(viewport.width * ratio));
    const height = Math.max(1, Math.round(viewport.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not initialize the drawing preview.");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, viewport.width, viewport.height);
    if (!draft) return;

    context.setTransform(
      ratio * state.zoom,
      0,
      0,
      ratio * state.zoom,
      -viewport.scrollLeft * ratio,
      -viewport.scrollTop * ratio,
    );
    if (draft.type === "shape") {
      const operation: ShapeOperation = {
        id: "preview",
        kind: "shape",
        shape: draft.shape,
        start: draft.start,
        end: draft.end,
        style: settings.shape,
      };
      drawPreview(context, [], settings.shape, "pen", operation);
    } else {
      const style = draft.role === "highlighter"
        ? settings.highlighter
        : draft.role === "eraser"
          ? { color: "#000000", width: settings.eraserWidth, opacity: 1 }
          : settings.pen;
      if (draft.role === "eraser") {
        const last = draft.points.at(-1);
        if (last) {
          context.beginPath();
          context.arc(last.x, last.y, settings.eraserWidth / 2, 0, Math.PI * 2);
          context.strokeStyle = "#64748b";
          context.lineWidth = 1;
          context.stroke();
        }
      } else {
        drawPreview(context, draft.points, style, draft.role);
      }
    }
  }, [draft, settings, state.zoom, viewport]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    let writingY: number | null = null;
    if (state.writing.activeArtworkId) {
      const operation = state.history.operations
        .slice(0, state.history.cursor)
        .find((item) => item.kind === "artwork" && item.artwork.id === state.writing.activeArtworkId);
      if (operation?.kind === "artwork") {
        writingY = artworkTip(operation.artwork, state.writing.artworkDistance)?.y ?? null;
      }
    } else if (state.writing.status === "running" && state.artworkQueue.length === 0) {
      const codeIndex = Math.floor(state.writing.cursor);
      let low = 0;
      let high = sourceLayout.placements.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (sourceLayout.placements[middle]!.codeIndex < codeIndex) low = middle + 1;
        else high = middle;
      }
      writingY = sourceLayout.placements[low]?.baselineY ?? null;
    }
    if (writingY === null) return;
    const screenY = writingY * state.zoom - container.scrollTop;
    if (screenY < 40 || screenY > container.clientHeight - 80) {
      container.scrollTo({ top: Math.max(0, writingY * state.zoom - container.clientHeight * 0.55) });
    }
  }, [
    sourceLayout,
    state.artworkQueue.length,
    state.history.cursor,
    state.history.operations,
    state.writing.activeArtworkId,
    state.writing.artworkDistance,
    state.writing.cursor,
    state.writing.status,
    state.zoom,
  ]);

  useEffect(() => {
    if (textEntry) textInputRef.current?.focus();
  }, [textEntry]);

  function getPoint(event: PointerEvent<HTMLCanvasElement>): Point {
    const container = scrollRef.current;
    if (!container) return { x: 0, y: 0 };
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left + container.scrollLeft) / state.zoom,
      y: (event.clientY - rect.top + container.scrollTop) / state.zoom,
    };
  }

  function setCurrentDraft(nextDraft: Draft | null) {
    draftRef.current = nextDraft;
    setDraft(nextDraft);
  }

  function commitText(): void {
    if (!textEntry || !textEntry.value.trim()) {
      setTextEntry(null);
      return;
    }
    const text = textEntry.value;
    const measuringContext = document.createElement("canvas").getContext("2d");
    if (!measuringContext) throw new Error("Could not measure inserted text.");
    measuringContext.font = `${settings.text.italic ? "italic " : ""}${settings.text.bold ? "bold " : ""}${settings.text.fontSize}px ${settings.text.fontFamily}`;
    const measuredSize = {
      width: Math.max(1, ...text.split("\n").map((line) => measuringContext.measureText(line).width)),
      height: text.split("\n").length * settings.text.fontSize * 1.25,
    };
    const object: TextObject = {
      id: createOperationId(),
      text,
      position: textEntry.point,
      style: settings.text,
      measuredSize,
    };
    dispatch({
      type: "operation/commit",
      operation: { id: createOperationId(), kind: "text", object },
    });
    setTextEntry(null);
  }

  function runFill(event: PointerEvent<HTMLCanvasElement>): void {
    const canvas = baseCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) throw new Error("The fill tool could not access the current canvas.");
    const ratio = window.devicePixelRatio || 1;
    const pixelX = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) * ratio);
    const pixelY = Math.floor((event.clientY - event.currentTarget.getBoundingClientRect().top) * ratio);
    const fillColor = settings.shape.fillColor ?? settings.pen.color;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const targetIndex = (pixelY * image.width + pixelX) * 4;
    const background = colorChannels(state.board.backgroundColor);
    if (isNearColor(image.data.subarray(targetIndex, targetIndex + 4), background)) {
      dispatch({ type: "board/background", color: fillColor });
      return;
    }
    const spans: FillSpan[] = floodFillVisiblePixels(
      image,
      pixelX,
      pixelY,
      colorChannels(fillColor),
      ratio,
      state.zoom,
      viewport.scrollLeft,
      viewport.scrollTop,
    );
    if (spans.length > 0) {
      dispatch({
        type: "operation/commit",
        operation: { id: createOperationId(), kind: "fill", color: fillColor, spans },
      });
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0) return;
    const point = getPoint(event);
    if (settings.activeTool === "pointer") {
      panRef.current = {
        x: event.clientX,
        y: event.clientY,
        left: scrollRef.current?.scrollLeft ?? 0,
        top: scrollRef.current?.scrollTop ?? 0,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (settings.activeTool === "text") {
      return;
    }
    if (settings.activeTool === "fill") {
      try {
        runFill(event);
      } catch (error) {
        dispatch({
          type: "ui/status",
          status: `Fill failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
      return;
    }
    if (settings.activeTool === "eraser") {
      const textIds = hitText(state, point);
      if (textIds.length > 0) {
        dispatch({
          type: "operation/commit",
          operation: { id: createOperationId(), kind: "remove-text", targetIds: textIds },
        });
        return;
      }
    }

    const shapes: Partial<Record<string, ShapeKind>> = {
      line: "line",
      arrow: "arrow",
      rectangle: "rectangle",
      ellipse: "ellipse",
    };
    const selectedShape = shapes[settings.activeTool];
    if (selectedShape) {
      setCurrentDraft({ type: "shape", start: point, end: point, shape: selectedShape });
    } else {
      const role = settings.activeTool === "highlighter"
        ? "highlighter"
        : settings.activeTool === "eraser"
          ? "eraser"
          : "pen";
      setCurrentDraft({ type: "stroke", points: [pointerPoint(event, point)], role });
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleCanvasClick(event: ReactMouseEvent<HTMLCanvasElement>): void {
    if (settings.activeTool !== "text") return;
    const container = scrollRef.current;
    if (!container) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTextEntry({
      point: {
        x: (event.clientX - rect.left + container.scrollLeft) / state.zoom,
        y: (event.clientY - rect.top + container.scrollTop) / state.zoom,
      },
      value: "",
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>): void {
    if (panRef.current && scrollRef.current) {
      const pan = panRef.current;
      scrollRef.current.scrollTo({
        left: pan.left - (event.clientX - pan.x),
        top: pan.top - (event.clientY - pan.y),
      });
      return;
    }
    const current = draftRef.current;
    if (!current) return;
    const point = getPoint(event);
    if (current.type === "shape") {
      setCurrentDraft({ ...current, end: point });
      return;
    }
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    const newPoints = events.map((nativeEvent) => {
      const container = scrollRef.current!;
      const rect = event.currentTarget.getBoundingClientRect();
      return {
        x: (nativeEvent.clientX - rect.left + container.scrollLeft) / state.zoom,
        y: (nativeEvent.clientY - rect.top + container.scrollTop) / state.zoom,
        pressure: nativeEvent.pointerType === "mouse" ? 0.5 : nativeEvent.pressure || 0.5,
        timestamp: nativeEvent.timeStamp,
        pointerType: nativeEvent.pointerType === "touch" || nativeEvent.pointerType === "pen"
          ? nativeEvent.pointerType
          : "mouse",
      } as PointerPoint;
    });
    setCurrentDraft({ ...current, points: [...current.points, ...newPoints] });
  }

  function handlePointerUp(): void {
    panRef.current = null;
    const current = draftRef.current;
    if (!current) return;
    if (current.type === "shape") {
      const operation: ShapeOperation = {
        id: createOperationId(),
        kind: "shape",
        shape: current.shape,
        start: current.start,
        end: current.end,
        style: settings.shape,
      };
      dispatch({ type: "operation/commit", operation });
    } else {
      const style = current.role === "highlighter"
        ? settings.highlighter
        : current.role === "eraser"
          ? { color: "#000000", width: settings.eraserWidth, opacity: 1 }
          : settings.pen;
      const operation: InkStrokeOperation = {
        id: createOperationId(),
        kind: "stroke",
        points: current.points,
        style,
        role: current.role,
      };
      dispatch({ type: "operation/commit", operation });
    }
    setCurrentDraft(null);
  }

  function handlePointerCancel(): void {
    panRef.current = null;
    setCurrentDraft(null);
  }

  function commitImage(event: ChangeEvent<HTMLInputElement>): void {
    const files = Array.from(event.currentTarget.files ?? []);
    if (files.length === 0) return;
    void onImageUpload(files, nextArtworkPosition());
    event.currentTarget.value = "";
  }

  function nextArtworkPosition(): Point {
    const artworkBottom = Math.max(
      sourceLayout.textBottomY,
      ...state.history.operations
        .slice(0, state.history.cursor)
        .flatMap((operation) =>
          operation.kind === "artwork"
            ? [operation.artwork.bounds.y + operation.artwork.bounds.height]
            : [],
        ),
    );
    return { x: 40, y: artworkBottom + 30 };
  }

  const contentStyle = {
    width: `${boardWidth * state.zoom}px`,
    height: `${contentHeight * state.zoom}px`,
  };

  return (
    <div className="canvas-surface">
      <div className="canvas-preset-toolbar">
        <label htmlFor="shape-presets">Add animated shape</label>
        <select
          id="shape-presets"
          value={selectedPreset}
          onChange={(event) => setSelectedPreset(event.target.value as ShapePreset)}
        >
          {SHAPE_PRESETS.map((preset) => <option value={preset} key={preset}>{preset}</option>)}
        </select>
        <button
          className="text-button preset-add-button"
          onClick={() => onInsertPreset(selectedPreset, nextArtworkPosition())}
        >
          Add shape
        </button>
      </div>
      <div
        ref={scrollRef}
        className="board-scroll"
        style={{ backgroundColor: state.board.backgroundColor }}
        onScroll={(event) => {
          const target = event.currentTarget;
          setViewport((current) => ({
            ...current,
            scrollLeft: target.scrollLeft,
            scrollTop: target.scrollTop,
          }));
        }}
      >
        <div className="board-content" style={contentStyle}>
        <div
          className="board-canvas-layer"
          style={{ width: viewport.width, height: viewport.height, marginBottom: -viewport.height }}
        >
          <canvas ref={baseCanvasRef} className="board-canvas" aria-label="Whiteboard drawing" />
          <canvas
            ref={previewCanvasRef}
            className={`board-canvas board-interaction ${settings.activeTool === "pointer" ? "cursor-grab" : "cursor-crosshair"}`}
            aria-label="Interactive whiteboard"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onClick={handleCanvasClick}
          />
        </div>
        <div
          className="board-spacer"
          style={{ width: `${boardWidth * state.zoom}px`, height: `${contentHeight * state.zoom}px` }}
          aria-hidden="true"
        />
        {textEntry && (
          <textarea
            ref={textInputRef}
            className="canvas-text-entry"
            style={{
              left: `${textEntry.point.x * state.zoom}px`,
              top: `${textEntry.point.y * state.zoom}px`,
              color: settings.text.color,
              fontSize: `${settings.text.fontSize * state.zoom}px`,
              fontFamily: settings.text.fontFamily,
              fontWeight: settings.text.bold ? "bold" : "normal",
              fontStyle: settings.text.italic ? "italic" : "normal",
            }}
            value={textEntry.value}
            onChange={(event) => setTextEntry({ ...textEntry, value: event.target.value })}
            onBlur={commitText}
            onKeyDown={(event) => {
              if (event.key === "Escape") setTextEntry(null);
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                commitText();
              }
            }}
            aria-label="Text to add to the whiteboard"
            placeholder="Type here; Ctrl+Enter to finish"
          />
        )}
        <input
          className="hidden"
          type="file"
          accept="image/*"
          aria-label="Insert an image"
          id="board-image-input"
          multiple
          onChange={commitImage}
        />
        </div>
      </div>
    </div>
  );
}
