import { useState } from "react";
import type { MouseEvent, SetStateAction } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

type SelectionEvent = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "stopPropagation">;

interface LibrarySelectionState {
  folderId: string | null;
  selectedItemIds: Set<string>;
  selectionAnchorId: string | null;
  isSelectionMode: boolean;
}

interface UseLibrarySelectionOptions {
  items: LibraryBrowseItem[];
  folderId: string | null;
  isMobile: boolean;
  onOpen: (item: LibraryBrowseItem) => void;
  onSelectionChange: (selectedItemIds: Set<string>) => void;
  onLimitReached: () => void;
}

export function useLibrarySelection({
  items,
  folderId,
  isMobile,
  onOpen,
  onSelectionChange,
  onLimitReached,
}: UseLibrarySelectionOptions) {
  const [selectionState, setSelectionState] = useState<LibrarySelectionState>({
    folderId,
    selectedItemIds: new Set(),
    selectionAnchorId: null,
    isSelectionMode: false,
  });
  if (selectionState.folderId !== folderId) {
    setSelectionState({
      folderId,
      selectedItemIds: new Set(),
      selectionAnchorId: null,
      isSelectionMode: false,
    });
  }
  const { selectedItemIds, selectionAnchorId, isSelectionMode } = selectionState;

  const setSelectedItemIds = (update: SetStateAction<Set<string>>) => {
    const updatedSelection = typeof update === "function" ? update(selectedItemIds) : update;
    setSelectionState((currentState) => ({
      ...currentState,
      selectedItemIds: updatedSelection,
    }));
    onSelectionChange(updatedSelection);
  };
  const setSelectionAnchorId = (anchorId: string | null) => {
    setSelectionState((currentState) => ({ ...currentState, selectionAnchorId: anchorId }));
  };
  const setIsSelectionMode = (selectionMode: boolean) => {
    setSelectionState((currentState) => ({ ...currentState, isSelectionMode: selectionMode }));
  };

  const clearSelection = () => {
    if (selectedItemIds.size > 0) setSelectedItemIds(new Set());
    setSelectionAnchorId(null);
  };

  const toggleSelectionMode = () => {
    if (isSelectionMode) clearSelection();
    setIsSelectionMode(!isSelectionMode);
  };

  const selectItem = (item: LibraryBrowseItem, event?: SelectionEvent) => {
    event?.stopPropagation();
    if (isMobile && !isSelectionMode && event) {
      clearSelection();
      onOpen(item);
      return;
    }

    if (event?.shiftKey) {
      const anchorIndex = items.findIndex((visibleItem) => visibleItem.id === selectionAnchorId);
      const targetIndex = items.findIndex((visibleItem) => visibleItem.id === item.id);
      const rangeStart = anchorIndex < 0 ? targetIndex : Math.min(anchorIndex, targetIndex);
      const rangeEnd = Math.max(anchorIndex, targetIndex);
      const rangeItems = items
        .slice(rangeStart, rangeEnd + 1)
        .filter((visibleItem) => visibleItem.id !== "__creating_folder__");
      setSelectedItemIds(new Set(rangeItems.slice(0, 100).map((visibleItem) => visibleItem.id)));
      if (!selectionAnchorId) setSelectionAnchorId(item.id);
      if (rangeItems.length > 100) onLimitReached();
      return;
    }

    if (isSelectionMode || event?.metaKey || event?.ctrlKey) {
      if (!selectedItemIds.has(item.id) && selectedItemIds.size >= 100) {
        onLimitReached();
        return;
      }
      const nextSelection = new Set(selectedItemIds);
      if (nextSelection.has(item.id)) nextSelection.delete(item.id);
      else nextSelection.add(item.id);
      setSelectedItemIds(nextSelection);
      setSelectionAnchorId(item.id);
      return;
    }

    setSelectedItemIds(new Set([item.id]));
    setSelectionAnchorId(item.id);
  };

  const selectContextItem = (item: LibraryBrowseItem) => {
    if (!selectedItemIds.has(item.id)) setSelectedItemIds(new Set([item.id]));
    setSelectionAnchorId(item.id);
  };

  return {
    selectedItemIds,
    setSelectedItemIds,
    selectionAnchorId,
    setSelectionAnchorId,
    isSelectionMode,
    setIsSelectionMode,
    clearSelection,
    toggleSelectionMode,
    selectItem,
    selectContextItem,
  };
}
