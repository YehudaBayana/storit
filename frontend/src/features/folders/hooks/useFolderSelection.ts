import { useState } from "react";
import type { MouseEvent } from "react";
import type { LibraryItem } from "../api/folders";

export function useFolderSelection(
  items: LibraryItem[],
  currentFolderID: string | null,
  viewTrash: boolean,
) {
  const [selectedIDs, setSelectedIDs] = useState<Set<string>>(new Set());
  const [cutIDs, setCutIDs] = useState<Set<string>>(new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [previousFolderState, setPreviousFolderState] = useState({ currentFolderID, viewTrash });

  if (
    previousFolderState.currentFolderID !== currentFolderID ||
    previousFolderState.viewTrash !== viewTrash
  ) {
    setPreviousFolderState({ currentFolderID, viewTrash });
    setSelectedIDs(new Set());
  }

  const toggleSelect = (id: string) => {
    setSelectedIDs((currentSelection) => {
      const nextSelection = new Set(currentSelection);
      if (nextSelection.has(id)) nextSelection.delete(id);
      else nextSelection.add(id);
      return nextSelection;
    });
  };

  const handleContextSelect = (item: LibraryItem) => {
    setSelectedIDs((currentSelection) =>
      currentSelection.has(item.id) ? new Set(currentSelection) : new Set([item.id]),
    );
  };

  const selectItem = (id: string, event: MouseEvent) => {
    event.stopPropagation();
    if (event.shiftKey) {
      const anchorIndex = selectionAnchorId
        ? items.findIndex((item) => item.id === selectionAnchorId)
        : 0;
      const targetIndex = items.findIndex((item) => item.id === id);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const rangeStart = Math.min(anchorIndex, targetIndex);
        const rangeEnd = Math.max(anchorIndex, targetIndex);
        setSelectedIDs(
          new Set(
            items
              .slice(rangeStart, rangeEnd + 1)
              .slice(0, 100)
              .map((item) => item.id),
          ),
        );
      }
      return;
    }

    if (event.metaKey || event.ctrlKey) {
      toggleSelect(id);
      setSelectionAnchorId(id);
      return;
    }
    setSelectedIDs(new Set([id]));
    setSelectionAnchorId(id);
  };

  return {
    selectedIDs,
    setSelectedIDs,
    cutIDs,
    setCutIDs,
    handleContextSelect,
    selectItem,
  };
}
