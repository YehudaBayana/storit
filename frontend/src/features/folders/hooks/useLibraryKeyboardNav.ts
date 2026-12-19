"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";
import { getLibraryItemNavigationIndex } from "../utils/libraryItemNavigation";

const LIBRARY_GRID_COLUMN_MIN_WIDTH = 160;
const LIBRARY_GRID_GAP = 16;

interface UseLibraryKeyboardNavOptions {
  items: LibraryBrowseItem[];
  currentFolderName: string;
  viewMode: LibraryViewMode;
  isEditingFolder: boolean;
  scrollElementRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLElement | null>;
  onOpenItem: (item: LibraryBrowseItem) => void;
  onStartRenameFolder: (item: LibraryBrowseItem) => void;
}

export function useLibraryKeyboardNav({
  items,
  currentFolderName,
  viewMode,
  isEditingFolder,
  scrollElementRef,
  headingRef,
  onOpenItem,
  onStartRenameFolder,
}: UseLibraryKeyboardNavOptions) {
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [focusAnnouncement, setFocusAnnouncement] = useState("");
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const virtualFocusRef = useRef<((itemId: string) => void) | null>(null);
  const previousItemsRef = useRef<LibraryBrowseItem[]>([]);
  const restoreFocusIdRef = useRef<string | null>(null);

  const activeFocusedItemId = items.some((item) => item.id === focusedItemId)
    ? focusedItemId
    : (items[0]?.id ?? null);

  const focusLibraryItem = useCallback((itemId: string) => {
    setFocusedItemId(itemId);
    const element = itemRefs.current.get(itemId);
    if (element) element.focus();
    else virtualFocusRef.current?.(itemId);
  }, []);

  const registerVirtualFocus = useCallback((focusItem: ((itemId: string) => void) | null) => {
    virtualFocusRef.current = focusItem;
  }, []);

  const setItemRef = useCallback((itemId: string, element: HTMLButtonElement | null) => {
    if (element) itemRefs.current.set(itemId, element);
    else itemRefs.current.delete(itemId);
  }, []);

  const queueFocusRestore = useCallback((itemId: string) => {
    restoreFocusIdRef.current = itemId;
  }, []);

  const handleItemFocus = useCallback((item: LibraryBrowseItem) => {
    setFocusedItemId(item.id);
    setFocusAnnouncement(
      `Selected ${item.item_type === "folder" ? "folder" : "media"} ${item.name}`,
    );
  }, []);

  const handleItemKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>, item: LibraryBrowseItem) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        event.currentTarget.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: bounds.left + bounds.width / 2,
            clientY: bounds.top + bounds.height / 2,
          }),
        );
        return;
      }
      if (event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        onOpenItem(item);
        return;
      }
      if (event.key === "F2" && item.item_type === "folder") {
        event.preventDefault();
        restoreFocusIdRef.current = item.id;
        onStartRenameFolder(item);
        return;
      }

      const itemIndex = items.findIndex((visibleItem) => visibleItem.id === item.id);
      if (itemIndex < 0) return;

      const currentRect = itemRefs.current.get(item.id)?.getBoundingClientRect();
      const viewportHeight = scrollElementRef.current?.clientHeight ?? 0;
      const collectionWidth =
        scrollElementRef.current
          ?.querySelector<HTMLElement>("[data-library-item-collection]")
          ?.getBoundingClientRect().width ?? 0;
      const columns =
        viewMode === "grid" && collectionWidth > 0
          ? Math.max(
              1,
              Math.floor(
                (collectionWidth + LIBRARY_GRID_GAP) /
                  (LIBRARY_GRID_COLUMN_MIN_WIDTH + LIBRARY_GRID_GAP),
              ),
            )
          : 1;
      const rowsPerPage =
        currentRect && viewportHeight > 0
          ? Math.max(1, Math.floor(viewportHeight / currentRect.height))
          : 1;
      const targetIndex = getLibraryItemNavigationIndex(
        items.length,
        itemIndex,
        event.key,
        viewMode,
        columns,
        rowsPerPage,
      );
      if (targetIndex === null) return;

      event.preventDefault();
      const targetItem = items[targetIndex];
      if (targetItem) focusLibraryItem(targetItem.id);
    },
    [focusLibraryItem, items, onOpenItem, onStartRenameFolder, scrollElementRef, viewMode],
  );

  useEffect(() => {
    const previousItems = previousItemsRef.current;
    if (focusedItemId && !items.some((item) => item.id === focusedItemId)) {
      const previousIndex = previousItems.findIndex((item) => item.id === focusedItemId);
      const fallbackItem =
        previousIndex < 0 || items.length === 0
          ? null
          : items[Math.min(previousIndex, items.length - 1)];
      setFocusedItemId(fallbackItem?.id ?? null);
      setFocusAnnouncement(
        fallbackItem
          ? `Focused ${fallbackItem.item_type === "folder" ? "folder" : "media"} ${fallbackItem.name}`
          : `${currentFolderName}. No items.`,
      );
      window.requestAnimationFrame(() => {
        if (fallbackItem) {
          focusLibraryItem(fallbackItem.id);
        } else {
          headingRef.current?.focus();
        }
      });
    }
    previousItemsRef.current = items;
  }, [currentFolderName, focusLibraryItem, focusedItemId, headingRef, items]);

  useEffect(() => {
    if (isEditingFolder || !restoreFocusIdRef.current) return;
    const itemId = restoreFocusIdRef.current;
    restoreFocusIdRef.current = null;
    window.requestAnimationFrame(() => focusLibraryItem(itemId));
  }, [focusLibraryItem, isEditingFolder, items]);

  return {
    focusedItemId,
    activeFocusedItemId,
    focusAnnouncement,
    setFocusAnnouncement,
    setItemRef,
    registerVirtualFocus,
    queueFocusRestore,
    handleItemFocus,
    handleItemKeyDown,
  };
}
