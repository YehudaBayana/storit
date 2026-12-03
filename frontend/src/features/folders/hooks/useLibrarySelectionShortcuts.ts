import { useEffect } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

interface UseLibrarySelectionShortcutsOptions {
  selectedItems: LibraryBrowseItem[];
  hasCutItems: boolean;
  onTrashSelected: () => void | Promise<void>;
  onCutSelected: (items: LibraryBrowseItem[]) => void;
  onPaste: () => void | Promise<void>;
}

export function useLibrarySelectionShortcuts({
  selectedItems,
  hasCutItems,
  onTrashSelected,
  onCutSelected,
  onPaste,
}: UseLibrarySelectionShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const eventTarget = event.target;
      const isEditingText =
        eventTarget instanceof HTMLElement &&
        (eventTarget.isContentEditable ||
          eventTarget.matches("input, textarea, select, [role='textbox']"));
      if (isEditingText) return;

      if (
        !event.shiftKey &&
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedItems.length > 0
      ) {
        event.preventDefault();
        void onTrashSelected();
        return;
      }

      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;

      const key = event.key.toLowerCase();
      if (key === "x" && selectedItems.length > 0) {
        event.preventDefault();
        onCutSelected(selectedItems);
      } else if (key === "v" && hasCutItems) {
        event.preventDefault();
        void onPaste();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasCutItems, onCutSelected, onPaste, onTrashSelected, selectedItems]);
}
