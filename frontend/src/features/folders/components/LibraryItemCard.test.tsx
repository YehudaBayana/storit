import { describe, expect, it, jest } from "@jest/globals";
import { Menu } from "@mantine/core";
import { act, fireEvent, render, screen } from "@/test-utils";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { LibraryItemCard } from "./LibraryItemCard";

const folder: LibraryBrowseItem = {
  id: "folder-1",
  item_type: "folder",
  name: "Travel",
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
};
const media: LibraryBrowseItem = {
  id: "media-1",
  item_type: "media",
  name: "Example video",
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
};

describe("LibraryItemCard", () => {
  it("exposes the focused option state and forwards keyboard navigation", () => {
    const onPrimaryActionKeyDown = jest.fn();
    render(
      <LibraryItemCard
        item={folder}
        viewMode="grid"
        isFocused
        isSelected
        primaryActionTabIndex={0}
        onPrimaryActionKeyDown={onPrimaryActionKeyDown}
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    const option = screen.getByRole("option", { name: "Open folder Travel" });
    expect(option.getAttribute("aria-selected")).toBe("true");
    expect(option.getAttribute("tabindex")).toBe("0");

    fireEvent.keyDown(option, { key: "ArrowDown" });
    expect(onPrimaryActionKeyDown).toHaveBeenCalledTimes(1);
  });

  it("selects on click, opens on double-click, and opens an item context menu", async () => {
    const onOpen = jest.fn();
    const onSelect = jest.fn();
    const onContextMenu = jest.fn();
    const onMove = jest.fn();
    render(
      <LibraryItemCard
        item={folder}
        viewMode="grid"
        onOpen={onOpen}
        onSelect={onSelect}
        onContextMenu={onContextMenu}
        onRename={jest.fn()}
        onMove={onMove}
        onTrash={jest.fn()}
        contextMenuContent={<Menu.Item onClick={onMove}>Move to...</Menu.Item>}
      />,
    );

    const option = screen.getByRole("option", { name: "Open folder Travel" });
    fireEvent.click(option, { detail: 1 });
    fireEvent.doubleClick(option);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);

    fireEvent.contextMenu(option, { clientX: 40, clientY: 40 });
    expect(onContextMenu).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move to..." }));
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("toggles selection instead of opening while in touch selection mode", () => {
    const onOpen = jest.fn();
    const onSelect = jest.fn();
    render(
      <LibraryItemCard
        item={folder}
        viewMode="grid"
        isSelectionMode
        onOpen={onOpen}
        onSelect={onSelect}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("option", { name: "Select folder Travel" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the context menu after a 500 ms touch long-press", () => {
    jest.useFakeTimers();
    render(
      <LibraryItemCard
        item={folder}
        viewMode="grid"
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
        contextMenuContent={<Menu.Item>Open</Menu.Item>}
      />,
    );

    fireEvent.touchStart(screen.getByRole("option", { name: "Open folder Travel" }), {
      touches: [{ clientX: 40, clientY: 40 }],
    });
    act(() => jest.advanceTimersByTime(500));

    expect(screen.getByRole("menuitem", { name: "Open" })).toBeTruthy();
    jest.useRealTimers();
  });

  it("lazy-loads media thumbnails in the grid view", () => {
    const { container } = render(
      <LibraryItemCard
        item={media}
        viewMode="grid"
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    expect(container.querySelector("img")?.getAttribute("loading")).toBe("lazy");
  });

  it("displays formatted media sizes and '-' for folders in list view", () => {
    const sizedMedia: LibraryBrowseItem = {
      ...media,
      media_type: "video",
      size_bytes: 2048,
    };
    render(
      <>
        <LibraryItemCard
          item={folder}
          viewMode="list"
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
        <LibraryItemCard
          item={sizedMedia}
          viewMode="list"
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
      </>,
    );

    expect(screen.getByText("-")).toBeTruthy();
    expect(screen.getByText("2.0 KB")).toBeTruthy();
  });
});
