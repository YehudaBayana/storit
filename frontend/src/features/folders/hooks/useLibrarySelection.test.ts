import { describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@/test-utils";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useLibrarySelection } from "./useLibrarySelection";

const libraryItems: LibraryBrowseItem[] = ["one", "two", "three"].map((itemId) => ({
  id: itemId,
  item_type: "folder",
  name: itemId,
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
}));

function createSelectionEvent(
  modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } = {},
) {
  return {
    ctrlKey: modifiers.ctrlKey ?? false,
    metaKey: modifiers.metaKey ?? false,
    shiftKey: modifiers.shiftKey ?? false,
    stopPropagation: jest.fn(),
  };
}

describe("useLibrarySelection", () => {
  it("supports single, modifier-toggle, and contiguous range selection", () => {
    const { result } = renderHook(() =>
      useLibrarySelection({
        items: libraryItems,
        folderId: null,
        isMobile: false,
        onOpen: jest.fn(),
        onSelectionChange: jest.fn(),
        onLimitReached: jest.fn(),
      }),
    );

    act(() => result.current.selectItem(libraryItems[0]!, createSelectionEvent()));
    act(() => result.current.selectItem(libraryItems[2]!, createSelectionEvent({ ctrlKey: true })));
    expect([...result.current.selectedItemIds]).toEqual(["one", "three"]);

    act(() =>
      result.current.selectItem(libraryItems[0]!, createSelectionEvent({ shiftKey: true })),
    );
    expect([...result.current.selectedItemIds]).toEqual(["one", "two", "three"]);
  });

  it("opens on touch outside selection mode and toggles items in selection mode", () => {
    const onOpen = jest.fn();
    const { result } = renderHook(() =>
      useLibrarySelection({
        items: libraryItems,
        folderId: null,
        isMobile: true,
        onOpen,
        onSelectionChange: jest.fn(),
        onLimitReached: jest.fn(),
      }),
    );

    act(() => result.current.selectItem(libraryItems[0]!, createSelectionEvent()));
    expect(onOpen).toHaveBeenCalledWith(libraryItems[0]);
    expect(result.current.selectedItemIds.size).toBe(0);

    act(() => result.current.toggleSelectionMode());
    act(() => result.current.selectItem(libraryItems[0]!));
    expect(result.current.selectedItemIds.has("one")).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("caps selection at 100 and clears it when navigating to another folder", () => {
    const manyItems = Array.from({ length: 101 }, (_, index) => ({
      ...libraryItems[0]!,
      id: `item-${index}`,
    }));
    const onLimitReached = jest.fn();
    const { result, rerender } = renderHook(
      ({ folderId }: { folderId: string | null }) =>
        useLibrarySelection({
          items: manyItems,
          folderId,
          isMobile: false,
          onOpen: jest.fn(),
          onSelectionChange: jest.fn(),
          onLimitReached,
        }),
      { initialProps: { folderId: null as string | null } },
    );

    for (const item of manyItems) {
      act(() => result.current.selectItem(item, createSelectionEvent({ ctrlKey: true })));
    }
    expect(result.current.selectedItemIds.size).toBe(100);
    expect(onLimitReached).toHaveBeenCalledTimes(1);

    rerender({ folderId: "folder-2" });
    expect(result.current.selectedItemIds.size).toBe(0);
    expect(result.current.isSelectionMode).toBe(false);
  });
});
