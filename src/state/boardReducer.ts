import type {
  AppSettings,
  BoardDocument,
  BoardHistoryState,
  BoardOperation,
  HandVisualMode,
  ImageAsset,
  ImageTraceMode,
  ToolId,
  ToolSettings,
  WritingAnimationState,
} from "../domain/boardTypes";
import { createBoardId } from "../utils/ids";

export interface AppState {
  board: BoardDocument;
  history: BoardHistoryState;
  assets: Readonly<Record<string, Blob>>;
  artworkQueue: readonly string[];
  sourceDraft: string;
  settings: AppSettings;
  writing: WritingAnimationState;
  zoom: number;
  status: string;
  isSaving: boolean;
}

export type AppAction =
  | { type: "operation/commit"; operation: BoardOperation }
  | { type: "history/undo" }
  | { type: "history/redo" }
  | { type: "history/clean" }
  | { type: "board/replace"; board: BoardDocument; assets: Readonly<Record<string, Blob>> }
  | { type: "board/new" }
  | { type: "board/source"; source: string }
  | { type: "source/draft"; source: string }
  | { type: "board/background"; color: string }
  | { type: "board/title"; title: string }
  | { type: "settings/tool"; tool: ToolId }
  | { type: "settings/pen"; update: Partial<ToolSettings["pen"]> }
  | { type: "settings/highlighter"; update: Partial<ToolSettings["highlighter"]> }
  | { type: "settings/eraser"; width: number }
  | { type: "settings/text"; update: Partial<ToolSettings["text"]> }
  | { type: "settings/shape"; update: Partial<ToolSettings["shape"]> }
  | { type: "settings/theme"; theme: AppSettings["theme"] }
  | { type: "settings/pointer"; mode: HandVisualMode }
  | { type: "settings/speed"; speed: number }
  | { type: "settings/image-trace"; mode: ImageTraceMode }
  | { type: "viewport/zoom"; zoom: number }
  | { type: "assets/add"; asset: ImageAsset; blob: Blob }
  | { type: "artwork/enqueue"; operationId: string }
  | { type: "artwork/progress"; operationId: string; distance: number }
  | { type: "artwork/complete"; operationId: string }
  | { type: "writing/update"; writing: WritingAnimationState }
  | { type: "ui/status"; status: string }
  | { type: "ui/saving"; isSaving: boolean };

const initialToolSettings: ToolSettings = {
  activeTool: "pointer",
  pen: { color: "#141414", width: 3, opacity: 1 },
  highlighter: { color: "#ffd600", width: 22, opacity: 90 / 255 },
  eraserWidth: 18,
  text: {
    fontFamily: "Arial",
    fontSize: 24,
    color: "#141414",
    bold: false,
    italic: false,
    underline: false,
  },
  shape: { color: "#141414", width: 3, opacity: 1, fillColor: null },
};

function makeDocument(): BoardDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: createBoardId(),
    title: "Untitled board",
    createdAt: now,
    updatedAt: now,
    canvasSize: { width: 1200, height: 900 },
    backgroundColor: "#ffffff",
    operations: [],
    historyCursor: 0,
    assets: [],
    writingSource: "",
  };
}

export function createInitialState(): AppState {
  const board = makeDocument();
  return {
    board,
    history: { operations: [], cursor: 0, cleanCursor: 0 },
    assets: {},
    artworkQueue: [],
    sourceDraft: "",
    settings: {
      theme: "light",
      handVisualMode: "hand-with-marker",
      writingSpeed: 1,
      imageTraceMode: "color",
      toolSettings: initialToolSettings,
    },
    writing: {
      status: "idle",
      sourceText: "",
      cursor: 0,
      speed: 1,
      penPauseRemaining: 0,
      activeArtworkId: null,
      artworkDistance: 0,
    },
    zoom: 1,
    status: "Ready",
    isSaving: false,
  };
}

function withHistory(state: AppState, history: BoardHistoryState): AppState {
  const availableArtworkIds = new Set(
    history.operations
      .slice(0, history.cursor)
      .flatMap((operation) => operation.kind === "artwork" ? [operation.artwork.id] : []),
  );
  const artworkQueue = state.artworkQueue.filter((id) => availableArtworkIds.has(id));
  const activeArtworkId = artworkQueue.includes(state.writing.activeArtworkId ?? "")
    ? state.writing.activeArtworkId
    : null;
  return {
    ...state,
    history,
    artworkQueue,
    writing: activeArtworkId === state.writing.activeArtworkId
      ? state.writing
      : { ...state.writing, activeArtworkId, artworkDistance: 0 },
    board: {
      ...state.board,
      operations: history.operations,
      historyCursor: history.cursor,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function boardReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "operation/commit": {
      const operations = [...state.history.operations.slice(0, state.history.cursor), action.operation];
      const nextCursor = operations.length;
      const discardedSavedState =
        state.history.cursor < state.history.operations.length &&
        state.history.cleanCursor > state.history.cursor;
      const cleanCursor = discardedSavedState
        ? -1
        : state.history.cleanCursor <= nextCursor
          ? state.history.cleanCursor
          : -1;
      const nextState = withHistory(state, { operations, cursor: nextCursor, cleanCursor });
      if (action.operation.kind !== "clear-all-board") return nextState;
      return {
        ...nextState,
        board: { ...nextState.board, writingSource: "" },
        sourceDraft: "",
        artworkQueue: [],
        writing: {
          ...nextState.writing,
          sourceText: "",
          cursor: 0,
          status: "idle",
          penPauseRemaining: 0,
          activeArtworkId: null,
          artworkDistance: 0,
        },
      };
    }
    case "history/undo": {
      if (state.history.cursor === 0) return state;
      const undoneOperation = state.history.operations[state.history.cursor - 1];
      const nextState = withHistory(state, { ...state.history, cursor: state.history.cursor - 1 });
      if (undoneOperation?.kind !== "clear-all-board") return nextState;
      return {
        ...nextState,
        board: { ...nextState.board, writingSource: undoneOperation.previousWriting.sourceText },
        sourceDraft: undoneOperation.previousSourceDraft ?? undoneOperation.previousWriting.sourceText,
        artworkQueue: undoneOperation.previousArtworkQueue,
        writing: undoneOperation.previousWriting,
      };
    }
    case "history/redo": {
      if (state.history.cursor >= state.history.operations.length) return state;
      const redoneOperation = state.history.operations[state.history.cursor];
      const nextState = withHistory(state, { ...state.history, cursor: state.history.cursor + 1 });
      if (redoneOperation?.kind !== "clear-all-board") return nextState;
      return {
        ...nextState,
        board: { ...nextState.board, writingSource: "" },
        sourceDraft: "",
        artworkQueue: [],
        writing: {
          ...nextState.writing,
          sourceText: "",
          cursor: 0,
          status: "idle",
          penPauseRemaining: 0,
          activeArtworkId: null,
          artworkDistance: 0,
        },
      };
    }
    case "history/clean":
      return withHistory(state, {
        ...state.history,
        cleanCursor: state.history.cursor,
      });
    case "board/replace":
      return {
        ...state,
        board: action.board,
        history: {
          operations: action.board.operations,
          cursor: action.board.historyCursor,
          cleanCursor: action.board.historyCursor,
        },
        assets: action.assets,
        artworkQueue: [],
        sourceDraft: action.board.writingSource,
        writing: {
          ...state.writing,
          sourceText: action.board.writingSource,
          cursor: action.board.writingSource.length,
          status: action.board.writingSource.length > 0 ? "completed" : "idle",
          activeArtworkId: null,
          artworkDistance: 0,
        },
        status: "Board loaded",
      };
    case "board/new":
      return {
        ...createInitialState(),
        settings: state.settings,
      };
    case "board/source":
      return {
        ...state,
        board: { ...state.board, writingSource: action.source, updatedAt: new Date().toISOString() },
        sourceDraft: action.source,
        writing: { ...state.writing, sourceText: action.source, cursor: 0, status: "idle" },
        status: "Source loaded",
      };
    case "source/draft":
      return { ...state, sourceDraft: action.source };
    case "board/background":
      return {
        ...state,
        board: { ...state.board, backgroundColor: action.color, updatedAt: new Date().toISOString() },
      };
    case "board/title":
      return {
        ...state,
        board: { ...state.board, title: action.title, updatedAt: new Date().toISOString() },
      };
    case "settings/tool":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: { ...state.settings.toolSettings, activeTool: action.tool },
        },
      };
    case "settings/pen":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: {
            ...state.settings.toolSettings,
            pen: { ...state.settings.toolSettings.pen, ...action.update },
          },
        },
      };
    case "settings/highlighter":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: {
            ...state.settings.toolSettings,
            highlighter: { ...state.settings.toolSettings.highlighter, ...action.update },
          },
        },
      };
    case "settings/eraser":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: { ...state.settings.toolSettings, eraserWidth: action.width },
        },
      };
    case "settings/text":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: {
            ...state.settings.toolSettings,
            text: { ...state.settings.toolSettings.text, ...action.update },
          },
        },
      };
    case "settings/shape":
      return {
        ...state,
        settings: {
          ...state.settings,
          toolSettings: {
            ...state.settings.toolSettings,
            shape: { ...state.settings.toolSettings.shape, ...action.update },
          },
        },
      };
    case "settings/theme":
      return { ...state, settings: { ...state.settings, theme: action.theme } };
    case "settings/pointer":
      return { ...state, settings: { ...state.settings, handVisualMode: action.mode } };
    case "settings/speed":
      return { ...state, settings: { ...state.settings, writingSpeed: action.speed } };
    case "settings/image-trace":
      return { ...state, settings: { ...state.settings, imageTraceMode: action.mode } };
    case "viewport/zoom":
      return { ...state, zoom: Math.min(3, Math.max(0.25, action.zoom)) };
    case "assets/add": {
      const assets = state.board.assets.some((asset) => asset.id === action.asset.id)
        ? state.board.assets
        : [...state.board.assets, action.asset];
      return {
        ...state,
        assets: { ...state.assets, [action.asset.id]: action.blob },
        board: { ...state.board, assets, updatedAt: new Date().toISOString() },
      };
    }
    case "artwork/enqueue":
      return state.artworkQueue.includes(action.operationId)
        ? state
        : { ...state, artworkQueue: [...state.artworkQueue, action.operationId] };
    case "artwork/progress":
      return state.artworkQueue.includes(action.operationId)
        ? {
            ...state,
            writing: {
              ...state.writing,
              activeArtworkId: action.operationId,
              artworkDistance: action.distance,
            },
          }
        : state;
    case "artwork/complete":
      return {
        ...state,
        artworkQueue: state.artworkQueue.filter((id) => id !== action.operationId),
        writing: state.writing.activeArtworkId === action.operationId
          ? { ...state.writing, activeArtworkId: null, artworkDistance: 0 }
          : state.writing,
      };
    case "writing/update":
      return { ...state, writing: action.writing };
    case "ui/status":
      return { ...state, status: action.status };
    case "ui/saving":
      return { ...state, isSaving: action.isSaving };
  }
}
