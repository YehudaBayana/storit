import { useEffect } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryFolderEditorState } from "../components/LibraryItemCollection";

interface UseLibraryViewShortcutsOptions {
  items: LibraryBrowseItem[];
  focusedItemId: string | null;
  selectedItems: LibraryBrowseItem[];
  folderEditor: LibraryFolderEditorState | null;
  moveItem: LibraryBrowseItem | null;
  onSelectAll: () => Promise<void>;
  onClearSelection: () => void;
  onSetSelectionMode: (value: boolean) => void;
  onTrashItem: (item: LibraryBrowseItem) => Promise<void>;
  onOpenMoveDialog: (item: LibraryBrowseItem) => void;
}

export function useLibraryViewShortcuts({
  items,
  focusedItemId,
  selectedItems,
  folderEditor,
  moveItem,
  onSelectAll,
  onClearSelection,
  onSetSelectionMode,
  onTrashItem,
  onOpenMoveDialog,
}: UseLibraryViewShortcutsOptions) {
  useEffect(() => {
    const handleMoveAndUndoShortcuts = (event: KeyboardEvent) => {
      const eventTarget = event.target;
      const isEditingText =
        eventTarget instanceof HTMLElement &&
        (eventTarget.isContentEditable ||
          eventTarget.matches("input, textarea, select, [role='textbox']"));
      if (isEditingText) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "a") {
        event.preventDefault();
        void onSelectAll();
        return;
      }
      if (event.key === "Escape") {
        if (
          document.activeElement?.closest("[role='menu']") ||
          document.querySelector("[data-expanded='true']")
        ) {
          return;
        }
        if (folderEditor || moveItem) return;
        onClearSelection();
        onSetSelectionMode(false);
        return;
      }
      if (!event.shiftKey && (event.key === "Delete" || event.key === "Backspace")) {
        if (selectedItems.length > 0) return;
        const focusedItem = items.find(
          (item) => item.id === focusedItemId && item.id !== "__creating_folder__",
        );
        if (!focusedItem) return;
        event.preventDefault();
        void onTrashItem(focusedItem);
        return;
      }
      if (!(event.metaKey || event.ctrlKey)) return;

      const key = event.key.toLocaleLowerCase();
      if (event.shiftKey && key === "m" && !moveItem && !folderEditor) {
        const focusedItem = items.find(
          (item) => item.id === focusedItemId && item.id !== "__creating_folder__",
        );
        if (!focusedItem) return;
        event.preventDefault();
        onOpenMoveDialog(focusedItem);
      }
    };
    window.addEventListener("keydown", handleMoveAndUndoShortcuts);
    return () => window.removeEventListener("keydown", handleMoveAndUndoShortcuts);
  }, [
    focusedItemId,
    folderEditor,
    items,
    moveItem,
    onClearSelection,
    onOpenMoveDialog,
    onSelectAll,
    onSetSelectionMode,
    onTrashItem,
    selectedItems,
  ]);
}
