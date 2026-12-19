import { useCallback } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useBatchTrashItems, useRestoreLibraryItem } from "../query/useFolders";

interface UseLibraryTrashActionsOptions {
  selectedItems: LibraryBrowseItem[];
  clearSelection: () => void;
  registerUndo: (label: string, undoAction: () => Promise<void>) => void;
  showErrorToast: (message: string) => void;
}

export function useLibraryTrashActions({
  selectedItems,
  clearSelection,
  registerUndo,
  showErrorToast,
}: UseLibraryTrashActionsOptions) {
  const batchTrashMutation = useBatchTrashItems();
  const restoreLibraryItemMutation = useRestoreLibraryItem();

  const trashLibraryItem = useCallback(
    async (item: LibraryBrowseItem) => {
      try {
        await batchTrashMutation.mutateAsync([
          { type: item.item_type, id: item.id, version: item.version },
        ]);
        registerUndo(`Moved "${item.name}" to Trash`, async () => {
          await restoreLibraryItemMutation.mutateAsync({
            item_id: item.id,
            item_type: item.item_type === "folder" ? "folder" : "video",
          });
        });
      } catch (error) {
        showErrorToast(error instanceof Error ? error.message : "Couldn't move item to Trash.");
      }
    },
    [batchTrashMutation, registerUndo, restoreLibraryItemMutation, showErrorToast],
  );

  const trashSelectedItems = useCallback(async () => {
    if (selectedItems.length === 0) return;
    try {
      await batchTrashMutation.mutateAsync(
        selectedItems.map((item) => ({
          type: item.item_type,
          id: item.id,
          version: item.version,
        })),
      );
      registerUndo(`${selectedItems.length} items moved to Trash`, async () => {
        await Promise.all(
          selectedItems.map((item) =>
            restoreLibraryItemMutation.mutateAsync({
              item_id: item.id,
              item_type: item.item_type === "folder" ? "folder" : "video",
            }),
          ),
        );
      });
      clearSelection();
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Couldn't move items to Trash.");
    }
  }, [
    batchTrashMutation,
    clearSelection,
    registerUndo,
    restoreLibraryItemMutation,
    selectedItems,
    showErrorToast,
  ]);

  return {
    trashLibraryItem,
    trashSelectedItems,
    isTrashing: batchTrashMutation.isPending,
  };
}
