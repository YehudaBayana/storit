import { render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import {
  buildLibraryDragPayload,
  computeEdgeAutoScrollDelta,
  validateLibraryDrop,
} from "../utils/dragAndDrop";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { LibraryDragOverlay } from "./LibraryDragOverlay";

function makeItem(id: string, item_type: "folder" | "media", name: string): LibraryBrowseItem {
  return {
    id,
    item_type,
    name,
    folder_id: "folder-1",
    version: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("drag and drop helpers and overlay", () => {
  it("builds multi-item payload when dragged item is in selection", () => {
    const a = makeItem("1", "folder", "Alpha");
    const b = makeItem("2", "media", "Beta.mp4");
    const payload = buildLibraryDragPayload(a, [a, b], "folder-1");
    expect(payload.sourceFolderId).toBe("folder-1");
    expect(payload.items).toHaveLength(2);
  });

  it("blocks dropping a folder into itself or same source folder", () => {
    const folder = makeItem("f1", "folder", "Docs");
    const payload = buildLibraryDragPayload(folder, [], "root-1");
    expect(validateLibraryDrop(payload, "f1", "root-1").allowed).toBe(false);
    expect(validateLibraryDrop(payload, "root-1", "root-1").allowed).toBe(false);
    expect(validateLibraryDrop(payload, "root-1", "root-1", { isTrashTarget: true }).allowed).toBe(
      true,
    );
  });

  it("allows dropping a mixed selection onto Trash and blocks empty payload", () => {
    const folder = makeItem("f1", "folder", "Docs");
    const media = makeItem("m1", "media", "Clip.mp4");
    const payload = buildLibraryDragPayload(folder, [folder, media], "root-1");
    expect(validateLibraryDrop(payload, null, "root-1", { isTrashTarget: true }).allowed).toBe(
      true,
    );
    expect(
      validateLibraryDrop({ sourceFolderId: "root-1", items: [] }, null, "root-1", {
        isTrashTarget: true,
      }).allowed,
    ).toBe(false);
  });

  it("computes edge auto-scroll delta near top and bottom edges", () => {
    const rect = { top: 100, bottom: 500 };
    expect(computeEdgeAutoScrollDelta(110, rect, 48)).toBeLessThan(0);
    expect(computeEdgeAutoScrollDelta(490, rect, 48)).toBeGreaterThan(0);
    expect(computeEdgeAutoScrollDelta(300, rect, 48)).toBe(0);
  });

  it("renders stacked overlay with hover target label and validation reason", () => {
    render(
      <MantineProvider>
        <LibraryDragOverlay
          targetLabel="Archive"
          session={{
            payload: {
              sourceFolderId: "root-1",
              items: [
                { id: "1", item_type: "folder", version: 1, name: "A" },
                { id: "2", item_type: "media", version: 1, name: "B" },
              ],
            },
            pointerX: 120,
            pointerY: 240,
            hoverTargetKey: "folder-2",
            showHoverLabel: true,
            isOverTrash: false,
            validationReason: "Cannot move a folder into itself.",
          }}
        />
      </MantineProvider>,
    );
    expect(screen.getByTestId("library-drag-overlay")).toHaveTextContent("2 items");
    expect(screen.getByTestId("library-drag-overlay")).toHaveTextContent(
      "Cannot move a folder into itself.",
    );
  });
});
