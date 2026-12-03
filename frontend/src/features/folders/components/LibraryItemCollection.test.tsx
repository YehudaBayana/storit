import { describe, expect, it, jest } from "@jest/globals";
import { Box } from "@mantine/core";
import { render, screen } from "@/test-utils";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { LibraryItemCollection } from "./LibraryItemCollection";

const items: LibraryBrowseItem[] = Array.from({ length: 150 }, (_, itemIndex) => ({
  id: `folder-${itemIndex}`,
  item_type: "folder",
  name: `Folder ${itemIndex}`,
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
}));

describe("LibraryItemCollection", () => {
  it("renders a window of list options when the collection exceeds 100 items", () => {
    const scrollElement = document.createElement("div");
    Object.defineProperty(scrollElement, "clientHeight", { configurable: true, value: 400 });
    scrollElement.getBoundingClientRect = () =>
      ({
        width: 800,
        height: 400,
        top: 0,
        bottom: 400,
        left: 0,
        right: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    render(
      <Box style={{ height: 400, overflow: "auto" }}>
        <LibraryItemCollection
          items={items}
          totalItemCount={items.length}
          scrollElementRef={{ current: scrollElement }}
          viewMode="list"
          currentFolderName="My Library"
          focusedItemId={null}
          activeFocusedItemId={items[0]?.id ?? null}
          selectedItemIds={new Set()}
          cutItemIds={new Set()}
          isSelectionMode={false}
          folderEditor={null}
          mutationName=""
          maxNameLength={255}
          isCreatePending={false}
          isRenamePending={false}
          onSetItemRef={jest.fn()}
          onRegisterVirtualFocus={jest.fn()}
          onFocusItem={jest.fn()}
          onItemKeyDown={jest.fn()}
          onEditValueChange={jest.fn()}
          onCreateSubmit={jest.fn()}
          onRenameSubmit={jest.fn()}
          onEditCancel={jest.fn()}
          onOpen={jest.fn()}
          onSelect={jest.fn()}
          onClearSelection={jest.fn()}
          onContextMenu={jest.fn()}
          renderContextMenu={() => null}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
      </Box>,
    );

    const listbox = screen.getByRole("listbox", { name: "My Library contents" });
    const renderedOptions = screen.getAllByRole("option");
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");
    expect(renderedOptions.length).toBeGreaterThan(0);
    expect(renderedOptions.length).toBeLessThan(items.length);
  });
});
