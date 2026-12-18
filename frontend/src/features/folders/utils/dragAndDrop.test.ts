import { LIBRARY_DRAG_MIME, buildLibraryDragPayload, canDropLibraryItems } from "./dragAndDrop";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

function makeItem(
  id: string,
  item_type: "folder" | "media",
  name = id,
  folder_id: string | null = "folder-1",
): LibraryBrowseItem {
  return {
    id,
    item_type,
    name,
    folder_id,
    version: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("dragAndDrop utilities", () => {
  it("uses the selection when dragging a selected item", () => {
    const a = makeItem("a", "folder");
    const b = makeItem("b", "media");
    const payload = buildLibraryDragPayload(a, [a, b], "folder-1");
    expect(LIBRARY_DRAG_MIME).toBe("application/x-storit-library-items");
    expect(payload.sourceFolderId).toBe("folder-1");
    expect(payload.items).toEqual([
      { id: "a", item_type: "folder", version: 1, name: "a" },
      { id: "b", item_type: "media", version: 1, name: "b" },
    ]);
  });

  it("uses only the dragged item when it is outside the selection", () => {
    const a = makeItem("a", "folder");
    const b = makeItem("b", "media");
    const c = makeItem("c", "media");
    const payload = buildLibraryDragPayload(c, [a, b], "folder-1");
    expect(payload.items).toEqual([{ id: "c", item_type: "media", version: 1, name: "c" }]);
  });

  it("rejects dropping onto self, same folder, or null payload", () => {
    const payload = {
      sourceFolderId: "folder-1",
      items: [{ id: "a", item_type: "folder" as const, version: 1, name: "a" }],
    };
    expect(canDropLibraryItems(null, "folder-2", "folder-1")).toBe(false);
    expect(canDropLibraryItems(payload, "a", "folder-1")).toBe(false);
    expect(canDropLibraryItems(payload, "folder-1", "folder-1")).toBe(false);
    expect(canDropLibraryItems(payload, "folder-2", "folder-1")).toBe(true);
  });
});
