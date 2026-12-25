import type {
  BoardDocument,
  BoardOperation,
  ExportedBoardDocument,
  ExportedImageAsset,
  ImageAsset,
  Point,
} from "../../domain/boardTypes";
import type { AppState } from "../../state/boardReducer";
import { layoutHandwriting } from "../handwriting/handwriting";
import { renderBoard } from "../canvas/renderBoard";

const DATABASE_NAME = "smart-whiteboard";
const DATABASE_VERSION = 1;
const STORE_NAME = "boards";
const MAX_IMPORT_BYTES = 100 * 1024 * 1024;
const MAX_CANVAS_DIMENSION = 32_000;
const MAX_CANVAS_PIXELS = 40_000_000;

interface StoredBoard {
  id: string;
  title: string;
  updatedAt: string;
  document: ExportedBoardDocument;
}

export interface BoardSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface LoadedBoard {
  board: BoardDocument;
  assets: Readonly<Record<string, Blob>>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local board storage."));
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not encode an image for saving."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read an image for saving."));
    reader.readAsDataURL(blob);
  });
}

async function boardForExport(state: AppState): Promise<ExportedBoardDocument> {
  const assets: ExportedImageAsset[] = await Promise.all(
    state.board.assets.map(async (asset) => {
      const blob = state.assets[asset.id];
      if (!blob) throw new Error(`The board is missing image data for "${asset.fileName}".`);
      return { ...asset, dataUrl: await readBlobAsDataUrl(blob) };
    }),
  );
  return {
    ...state.board,
    operations: state.history.operations,
    historyCursor: state.history.cursor,
    writingSource: state.writing.sourceText,
    assets,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPoint(value: unknown): value is Point {
  return isRecord(value) && isNumber(value.x) && isNumber(value.y);
}

function isAsset(value: unknown): value is ExportedImageAsset {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.fileName === "string" &&
    typeof value.mimeType === "string" &&
    isNumber(value.width) &&
    isNumber(value.height) &&
    typeof value.dataUrl === "string" &&
    value.dataUrl.startsWith("data:image/")
  );
}

function isOperation(value: unknown): value is BoardOperation {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.kind !== "string") return false;
  switch (value.kind) {
    case "clear-manual-board":
      return true;
    case "clear-all-board":
      return (
        isRecord(value.previousWriting) &&
        ["idle", "running", "paused", "completed"].includes(String(value.previousWriting.status)) &&
        typeof value.previousWriting.sourceText === "string" &&
        isNumber(value.previousWriting.cursor) &&
        isNumber(value.previousWriting.speed) &&
        isNumber(value.previousWriting.penPauseRemaining) &&
        (value.previousWriting.activeArtworkId === null || typeof value.previousWriting.activeArtworkId === "string") &&
        isNumber(value.previousWriting.artworkDistance) &&
        Array.isArray(value.previousArtworkQueue) &&
        value.previousArtworkQueue.every((id) => typeof id === "string") &&
        (value.previousSourceDraft === undefined || typeof value.previousSourceDraft === "string")
      );
    case "stroke":
      return (
        Array.isArray(value.points) &&
        value.points.every((point) => isRecord(point) && isPoint(point) && isNumber(point.pressure)) &&
        isRecord(value.style) &&
        typeof value.style.color === "string" &&
        isNumber(value.style.width) &&
        isNumber(value.style.opacity) &&
        ["pen", "highlighter", "eraser"].includes(String(value.role))
      );
    case "shape":
      return (
        ["line", "arrow", "rectangle", "ellipse"].includes(String(value.shape)) &&
        isPoint(value.start) &&
        isPoint(value.end) &&
        isRecord(value.style) &&
        typeof value.style.color === "string" &&
        isNumber(value.style.width) &&
        (value.style.fillColor === null || typeof value.style.fillColor === "string")
      );
    case "text":
      return (
        isRecord(value.object) &&
        typeof value.object.id === "string" &&
        typeof value.object.text === "string" &&
        isPoint(value.object.position) &&
        isRecord(value.object.style) &&
        typeof value.object.style.fontFamily === "string" &&
        typeof value.object.style.color === "string" &&
        isRecord(value.object.measuredSize) &&
        isNumber(value.object.measuredSize.width) &&
        isNumber(value.object.measuredSize.height)
      );
    case "remove-text":
      return Array.isArray(value.targetIds) && value.targetIds.every((id) => typeof id === "string");
    case "fill":
      return (
        typeof value.color === "string" &&
        Array.isArray(value.spans) &&
        value.spans.every((span) =>
          isRecord(span) && isNumber(span.y) && isNumber(span.xStart) && isNumber(span.length),
        )
      );
    case "artwork":
      return (
        isRecord(value.artwork) &&
        typeof value.artwork.id === "string" &&
        Array.isArray(value.artwork.strokes) &&
        value.artwork.strokes.every((stroke) =>
          isRecord(stroke) &&
          Array.isArray(stroke.points) &&
          stroke.points.every(isPoint) &&
          isNumber(stroke.length) &&
          (stroke.pressure === undefined ||
            (Array.isArray(stroke.pressure) &&
              stroke.pressure.length === stroke.points.length &&
              stroke.pressure.every((pressure) =>
                isNumber(pressure) && pressure >= 0 && pressure <= 1,
              ))) &&
          (stroke.opacity === undefined ||
            (isNumber(stroke.opacity) && stroke.opacity >= 0 && stroke.opacity <= 1)) &&
          (stroke.travelAfter === undefined ||
            (isNumber(stroke.travelAfter) && stroke.travelAfter >= 0)),
        ) &&
        isRecord(value.artwork.bounds) &&
        isNumber(value.artwork.bounds.x) &&
        isNumber(value.artwork.bounds.y) &&
        isNumber(value.artwork.bounds.width) &&
        isNumber(value.artwork.bounds.height)
      );
    default:
      return false;
  }
}

function isExportedDocument(raw: unknown): raw is ExportedBoardDocument {
  if (
    !isRecord(raw) ||
    raw.schemaVersion !== 1 ||
    typeof raw.id !== "string" ||
    typeof raw.title !== "string" ||
    typeof raw.createdAt !== "string" ||
    typeof raw.updatedAt !== "string" ||
    typeof raw.backgroundColor !== "string" ||
    typeof raw.writingSource !== "string" ||
    !isRecord(raw.canvasSize) ||
    !isNumber(raw.canvasSize.width) ||
    !isNumber(raw.canvasSize.height) ||
    !Array.isArray(raw.operations) ||
    !raw.operations.every(isOperation) ||
    typeof raw.historyCursor !== "number" ||
    !Number.isInteger(raw.historyCursor) ||
    raw.historyCursor < 0 ||
    raw.historyCursor > raw.operations.length ||
    !Array.isArray(raw.assets) ||
    !raw.assets.every(isAsset)
  ) {
    return false;
  }
  return true;
}

function parseExportedDocument(raw: unknown): ExportedBoardDocument {
  if (!isExportedDocument(raw)) {
    throw new Error("The selected file is not a valid Smart WhiteBoard document.");
  }
  return raw;
}

async function hydrateBoard(document: ExportedBoardDocument): Promise<LoadedBoard> {
  const blobs: Record<string, Blob> = {};
  const assets: ImageAsset[] = [];
  for (const asset of document.assets) {
    const response = await fetch(asset.dataUrl);
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) throw new Error(`Invalid image data for "${asset.fileName}".`);
    blobs[asset.id] = blob;
    const { dataUrl: _dataUrl, ...metadata } = asset;
    assets.push(metadata);
  }
  const { assets: _exportedAssets, ...boardData } = document;
  return {
    board: { ...boardData, assets },
    assets: blobs,
  };
}

export async function saveBoardLocally(state: AppState): Promise<void> {
  const document = await boardForExport(state);
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({
        id: document.id,
        title: document.title,
        updatedAt: document.updatedAt,
        document,
      } satisfies StoredBoard);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save this board."));
      transaction.onabort = () => reject(transaction.error ?? new Error("The board save was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function listSavedBoards(): Promise<BoardSummary[]> {
  const database = await openDatabase();
  try {
    return await new Promise<BoardSummary[]>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const boards = request.result as StoredBoard[];
        resolve(
          boards
            .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
            .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
        );
      };
      request.onerror = () => reject(request.error ?? new Error("Could not list saved boards."));
    });
  } finally {
    database.close();
  }
}

export async function loadSavedBoard(id: string): Promise<LoadedBoard> {
  const database = await openDatabase();
  try {
    const stored = await new Promise<StoredBoard>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
      request.onsuccess = () => {
        if (!request.result) reject(new Error("The selected board was not found in local storage."));
        else resolve(request.result as StoredBoard);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not load the saved board."));
    });
    return hydrateBoard(parseExportedDocument(stored.document));
  } finally {
    database.close();
  }
}

export async function importBoardFile(file: File): Promise<LoadedBoard> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("The board file is larger than 100 MB.");
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text()) as unknown;
  } catch (error) {
    throw new Error(`Could not parse the board JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return hydrateBoard(parseExportedDocument(raw));
}

export async function exportBoardJson(state: AppState): Promise<Blob> {
  const document = await boardForExport(state);
  return new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
}

export async function exportBoardPng(state: AppState): Promise<Blob> {
  const width = Math.max(720, state.board.canvasSize.width);
  const measureCanvas = document.createElement("canvas");
  const measureContext = measureCanvas.getContext("2d");
  if (!measureContext) throw new Error("Could not prepare the PNG export.");
  const layout = layoutHandwriting(
    state.writing.sourceText,
    width,
    measureContext,
    state.settings.toolSettings.text.fontFamily,
  );
  const operationBottoms = state.history.operations
    .slice(0, state.history.cursor)
    .map((operation) => {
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
    });
  const height = Math.ceil(Math.max(state.board.canvasSize.height, layout.textBottomY + 40, ...operationBottoms));
  if (
    width > MAX_CANVAS_DIMENSION ||
    height > MAX_CANVAS_DIMENSION ||
    width * height > MAX_CANVAS_PIXELS
  ) {
    throw new Error("This board is too large for a single PNG file. Zoom out or export a smaller section.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not initialize the PNG export canvas.");
  const images: Record<string, CanvasImageSource> = {};
  const bitmaps: ImageBitmap[] = [];
  try {
    await Promise.all(state.board.assets.map(async (asset) => {
      const blob = state.assets[asset.id];
      if (!blob) throw new Error(`The board is missing image data for "${asset.fileName}".`);
      const bitmap = await createImageBitmap(blob);
      bitmaps.push(bitmap);
      images[asset.id] = bitmap;
    }));
    renderBoard({
      context,
      operations: state.history.operations.slice(0, state.history.cursor),
      sourceLayout: layout,
      writingCursor: state.writing.cursor,
      backgroundColor: state.board.backgroundColor,
      viewportWidth: width,
      viewportHeight: height,
      zoom: 1,
      scrollLeft: 0,
      scrollTop: 0,
      handMode: "nothing",
      images,
      writingActive: false,
      artworkQueue: [],
      activeArtworkId: null,
      artworkDistance: 0,
      pixelRatio: 1,
    });
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("The browser could not encode the PNG file."));
      }, "image/png");
    });
  } finally {
    bitmaps.forEach((bitmap) => bitmap.close());
  }
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
