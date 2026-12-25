import { describe, expect, it } from "vitest";
import { boardReducer, createInitialState } from "../src/state/boardReducer";
import type { BoardOperation } from "../src/domain/boardTypes";

function clearOperation(id: string): BoardOperation {
  return { id, kind: "clear-manual-board" };
}

describe("board history", () => {
  it("undoes and redoes committed operations", () => {
    let state = createInitialState();
    state = boardReducer(state, { type: "operation/commit", operation: clearOperation("first") });
    expect(state.history.cursor).toBe(1);

    state = boardReducer(state, { type: "history/undo" });
    expect(state.history.cursor).toBe(0);
    state = boardReducer(state, { type: "history/redo" });
    expect(state.history.cursor).toBe(1);
  });

  it("invalidates the saved checkpoint when a new edit replaces a saved redo branch", () => {
    let state = createInitialState();
    state = boardReducer(state, { type: "operation/commit", operation: clearOperation("first") });
    state = boardReducer(state, { type: "history/clean" });
    state = boardReducer(state, { type: "history/undo" });
    state = boardReducer(state, { type: "operation/commit", operation: clearOperation("replacement") });

    expect(state.history.operations.map((operation) => operation.id)).toEqual(["replacement"]);
    expect(state.history.cleanCursor).toBe(-1);
  });

  it("clears the whole board and restores its source and writing progress through undo/redo", () => {
    let state = createInitialState();
    state = boardReducer(state, { type: "board/source", source: "नेपाली text" });
    state = boardReducer(state, { type: "source/draft", source: "Next passage" });
    expect(state.board.writingSource).toBe("नेपाली text");
    expect(state.writing.sourceText).toBe("नेपाली text");
    state = boardReducer(state, {
      type: "operation/commit",
      operation: { id: "board-mark", kind: "fill", color: "#123456", spans: [{ y: 1, xStart: 2, length: 3 }] },
    });
    state = boardReducer(state, {
      type: "writing/update",
      writing: { ...state.writing, cursor: 4, status: "paused" },
    });
    const previousWriting = state.writing;

    state = boardReducer(state, {
      type: "operation/commit",
      operation: {
        id: "clear-all",
        kind: "clear-all-board",
        previousWriting,
        previousArtworkQueue: state.artworkQueue,
        previousSourceDraft: state.sourceDraft,
      },
    });

    expect(state.board.writingSource).toBe("");
    expect(state.sourceDraft).toBe("");
    expect(state.writing.sourceText).toBe("");
    expect(state.writing.status).toBe("idle");
    expect(state.history.cursor).toBe(2);

    state = boardReducer(state, { type: "history/undo" });
    expect(state.history.cursor).toBe(1);
    expect(state.history.operations[state.history.cursor - 1]?.id).toBe("board-mark");
    expect(state.board.writingSource).toBe("नेपाली text");
    expect(state.sourceDraft).toBe("Next passage");
    expect(state.writing).toEqual(previousWriting);

    state = boardReducer(state, { type: "history/redo" });
    expect(state.history.cursor).toBe(2);
    expect(state.board.writingSource).toBe("");
    expect(state.sourceDraft).toBe("");
    expect(state.writing.sourceText).toBe("");
    expect(state.writing.status).toBe("idle");
  });
});
