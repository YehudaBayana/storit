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

  it("displays immediate folder child counts in grid and list views", () => {
    render(
      <>
        <LibraryItemCard
          item={{ ...folder, id: "folder-empty", child_count: 0 }}
          viewMode="grid"
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
        <LibraryItemCard
          item={{ ...folder, id: "folder-single", child_count: 1 }}
          viewMode="grid"
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
        <LibraryItemCard
          item={{ ...folder, id: "folder-list", child_count: 3 }}
          viewMode="list"
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
      </>,
    );

    expect(screen.getByText("Empty")).toBeTruthy();
    expect(screen.getByText("1 item")).toBeTruthy();
    expect(screen.getByText("Folder · 3 items")).toBeTruthy();
  });

  it("displays media duration badge and falls back to placeholder when thumbnail is missing or fails", () => {
    const { container, rerender } = render(
      <LibraryItemCard
        item={{
          ...media,
          media_type: "video",
          duration_ms: 125_000,
          has_thumbnail: true,
        }}
        viewMode="grid"
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    expect(screen.getByText("00:02:05")).toBeTruthy();
    const thumbnail = container.querySelector("img");
    expect(thumbnail).toBeTruthy();
    if (thumbnail) fireEvent.error(thumbnail);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("media-thumbnail-placeholder")).toBeTruthy();

    rerender(
      <LibraryItemCard
        item={{
          ...media,
          id: "media-no-thumb",
          media_type: "video",
          has_thumbnail: false,
        }}
        viewMode="grid"
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("media-thumbnail-placeholder")).toBeTruthy();
    expect(screen.queryByText("00:00:00")).toBeNull();

    rerender(
      <LibraryItemCard
        item={{
          ...media,
          id: "media-future",
          media_type: "audio",
        }}
        viewMode="grid"
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("media-thumbnail-placeholder")).toBeTruthy();
  });

  it("displays item type and full path breadcrumb in search results", () => {
    const searchMedia: LibraryBrowseItem = {
      ...media,
      media_type: "video",
      path: [
        { id: "root", name: "My Library" },
        { id: "projects", name: "Projects" },
      ],
    };
    const searchFolder: LibraryBrowseItem = {
      ...folder,
      child_count: 2,
      path: [
        { id: "root", name: "My Library" },
        { id: "projects", name: "Projects" },
      ],
    };

    render(
      <>
        <LibraryItemCard
          item={searchMedia}
          viewMode="grid"
          showItemPath
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
        <LibraryItemCard
          item={searchFolder}
          viewMode="list"
          showItemPath
          onOpen={jest.fn()}
          onRename={jest.fn()}
          onMove={jest.fn()}
          onTrash={jest.fn()}
        />
      </>,
    );

    expect(screen.getAllByText("My Library / Projects")).toHaveLength(2);
    expect(screen.getByText(/video ·/)).toBeTruthy();
    expect(screen.getByText("Folder · 2 items")).toBeTruthy();
  });
});
