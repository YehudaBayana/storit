import { FolderUndoHistory } from "./folderUndo";

describe("FolderUndoHistory", () => {
  it("limits the in-session history to 20 entries and consumes actions in order", () => {
    const history = new FolderUndoHistory();
    history.activate("user-1");
    const firstEntry = history.add("user-1", Number.MAX_SAFE_INTEGER, async () => {});

    for (let index = 0; index < 21; index += 1) {
      history.add("user-1", Number.MAX_SAFE_INTEGER, async () => {});
    }

    const latestEntry = history.latest("user-1");
    expect(latestEntry).not.toBeNull();
    expect(history.consume("user-1", firstEntry)).toBe(false);
    if (!latestEntry) throw new Error("Expected an undo entry.");
    expect(history.consume("user-1", latestEntry)).toBe(true);
    expect(history.consume("user-1", latestEntry)).toBe(false);
  });

  it("clears history when the active user changes", () => {
    const history = new FolderUndoHistory();
    history.activate("user-1");
    history.add("user-1", Number.MAX_SAFE_INTEGER, async () => {});

    history.activate("user-2");

    expect(history.latest("user-1")).toBeNull();
    expect(history.latest("user-2")).toBeNull();
  });

  it("extends the undo deadline by the time its toast stays paused", () => {
    const history = new FolderUndoHistory();
    history.activate("user-1");
    const entry = history.add("user-1", 10_000, async () => {});

    history.pause("user-1", entry, 9_500);

    expect(history.isExpired(entry, 20_000)).toBe(false);

    history.resume("user-1", entry, 20_000);

    expect(entry.expiresAt).toBe(20_500);
    expect(history.isExpired(entry, 20_499)).toBe(false);
    expect(history.isExpired(entry, 20_501)).toBe(true);
  });
});
