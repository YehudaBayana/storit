import { describe, expect, it, jest } from "@jest/globals";
import { Box } from "@mantine/core";
import { fireEvent, render, screen } from "@/test-utils";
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

  it("selects intersecting items during background marquee drag", () => {
    const sampleItems = items.slice(0, 2);
    const onApplyMarqueeSelection = jest.fn();

    render(
      <LibraryItemCollection
        items={sampleItems}
        totalItemCount={sampleItems.length}
        scrollElementRef={{ current: null }}
        viewMode="grid"
        currentFolderName="My Library"
        focusedItemId={null}
        activeFocusedItemId={sampleItems[0]?.id ?? null}
        selectedItemIds={new Set(["folder-1"])}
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
        onApplyMarqueeSelection={onApplyMarqueeSelection}
        onClearSelection={jest.fn()}
        onContextMenu={jest.fn()}
        renderContextMenu={() => null}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    const listbox = screen.getByRole("listbox", { name: "My Library contents" });
    const wrappers = listbox.querySelectorAll<HTMLElement>("[data-library-item-id]");
    wrappers[0]!.getBoundingClientRect = () =>
      ({ left: 20, top: 20, right: 120, bottom: 120, width: 100, height: 100 }) as DOMRect;
    wrappers[1]!.getBoundingClientRect = () =>
      ({ left: 300, top: 300, right: 400, bottom: 400, width: 100, height: 100 }) as DOMRect;

    const downEvent = new MouseEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    Object.defineProperties(downEvent, {
      clientX: { value: 10 },
      clientY: { value: 10 },
      pointerId: { value: 1 },
      pointerType: { value: "mouse" },
    });
    fireEvent(listbox, downEvent);

    const moveEvent = new MouseEvent("pointermove", { bubbles: true, cancelable: true });
    Object.defineProperties(moveEvent, {
      clientX: { value: 140 },
      clientY: { value: 140 },
      pointerId: { value: 1 },
      pointerType: { value: "mouse" },
    });
    fireEvent(window, moveEvent);
    expect(screen.getByTestId("marquee-selection-rect")).toBeTruthy();

    const upEvent = new MouseEvent("pointerup", { bubbles: true, cancelable: true });
    Object.defineProperties(upEvent, {
      clientX: { value: 140 },
      clientY: { value: 140 },
      pointerId: { value: 1 },
      pointerType: { value: "mouse" },
    });
    fireEvent(window, upEvent);
    expect(onApplyMarqueeSelection).toHaveBeenCalled();
    const lastCall = onApplyMarqueeSelection.mock.calls.at(-1) as [Set<string>, boolean];
    expect([...lastCall[0]]).toEqual(["folder-0"]);
  });
});
