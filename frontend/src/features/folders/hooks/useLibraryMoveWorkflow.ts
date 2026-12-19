"use client";

import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import type { FolderTreeNode, LibraryBrowseItem } from "../api/libraryBrowse";
import { validateFolderName } from "../utils/libraryBrowse";

interface BatchMoveMutationLike {
  isPending: boolean;
  mutate: (
    input: {
      items: Array<{ type: "folder" | "media"; id: string; version?: number }>;
      targetParentId: string;
    },
    options?: {
      onSuccess?: (result: { data: LibraryBrowseItem[] }) => void;
      onError?: (error: Error) => void;
    },
  ) => void;
  mutateAsync: (input: {
    items: Array<{ type: "folder" | "media"; id: string; version?: number }>;
    targetParentId: string;
  }) => Promise<{ data: LibraryBrowseItem[] }>;
}

interface MoveItemMutationLike {
  isPending: boolean;
  mutate: (
    input: { item: LibraryBrowseItem; targetParentId: string; idempotencyKey: string },
    options?: {
      onSuccess?: (result: { id?: string; name?: string; version?: number } | undefined) => void;
      onError?: (error: Error) => void;
    },
  ) => void;
  mutateAsync: (input: {
    item: { id: string; item_type: "folder" | "media"; version: number };
    targetParentId: string;
    idempotencyKey: string;
  }) => Promise<unknown>;
}

interface CreateFolderMutationLike {
  isPending: boolean;
  mutate: (
    input: { parentId: string | null; name: string; idempotencyKey: string },
    options?: {
      onSuccess?: (folder: { id: string; version: number }) => void;
      onError?: (error: Error) => void;
    },
  ) => void;
}

interface UseLibraryMoveWorkflowOptions {
  folderId: string | null;
  selectedItemIds: Set<string>;
  selectedItems: LibraryBrowseItem[];
  setSelectedItemIds: (ids: Set<string>) => void;
  clearSelection: () => void;
  moveTreeNodes: FolderTreeNode[];
  maxNameLength: number | undefined;
  batchMoveMutation: BatchMoveMutationLike;
  moveLibraryItemMutation: MoveItemMutationLike;
  createFolderMutation: CreateFolderMutationLike;
  refetchMoveTree: () => void;
  registerUndo: (label: string, undo: () => Promise<void>) => void;
  showErrorToast: (message: string) => void;
}

export function useLibraryMoveWorkflow({
  folderId,
  selectedItemIds,
  selectedItems,
  setSelectedItemIds,
  clearSelection,
  moveTreeNodes,
  maxNameLength,
  batchMoveMutation,
  moveLibraryItemMutation,
  createFolderMutation,
  refetchMoveTree,
  registerUndo,
  showErrorToast,
}: UseLibraryMoveWorkflowOptions) {
  const [cutItems, setCutItems] = useState<Map<string, LibraryBrowseItem>>(() => new Map());
  const [moveItem, setMoveItem] = useState<LibraryBrowseItem | null>(null);
  const [moveSelectionCount, setMoveSelectionCount] = useState(1);
  const [targetParentId, setTargetParentId] = useState<string | null>(null);
  const [moveIdempotencyKey, setMoveIdempotencyKey] = useState("");
  const [destinationFolderName, setDestinationFolderName] = useState("Untitled Folder");
  const [showDestinationFolderEditor, setShowDestinationFolderEditor] = useState(false);

  const restoreMovedItems = useCallback(
    async (originalItems: LibraryBrowseItem[], movedItems: LibraryBrowseItem[]) => {
      const originalParentById = new Map(
        originalItems.map((item) => [item.id, item.folder_id ?? null]),
      );
      const itemsByOriginalParent = new Map<string | null, LibraryBrowseItem[]>();
      for (const movedItem of movedItems) {
        const originalParentId = originalParentById.get(movedItem.id) ?? null;
        const group = itemsByOriginalParent.get(originalParentId) ?? [];
        group.push(movedItem);
        itemsByOriginalParent.set(originalParentId, group);
      }
      for (const [originalParentId, groupItems] of itemsByOriginalParent.entries()) {
        await batchMoveMutation.mutateAsync({
          items: groupItems.map((item) => ({
            type: item.item_type,
            id: item.id,
            version: item.version,
          })),
          targetParentId: originalParentId ?? "",
        });
      }
    },
    [batchMoveMutation],
  );

  const cutSelectedItems = useCallback(
    (itemsToCut = selectedItems) => {
      setCutItems(new Map(itemsToCut.map((item) => [item.id, item])));
    },
    [selectedItems],
  );

  const pasteCutItems = useCallback(async () => {
    if (cutItems.size === 0 || !folderId) return;
    const itemsToPaste = [...cutItems.values()];
    try {
      const movedItems = await batchMoveMutation.mutateAsync({
        items: itemsToPaste.map((item) => ({
          type: item.item_type,
          id: item.id,
          version: item.version,
        })),
        targetParentId: folderId,
      });
      setCutItems(new Map());
      clearSelection();
      registerUndo(`${itemsToPaste.length} items moved`, async () => {
        await restoreMovedItems(itemsToPaste, movedItems.data);
      });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Couldn't paste cut items.");
    }
  }, [
    batchMoveMutation,
    clearSelection,
    cutItems,
    folderId,
    registerUndo,
    restoreMovedItems,
    showErrorToast,
  ]);

  const openMoveDialog = useCallback(
    (item: LibraryBrowseItem) => {
      if (!selectedItemIds.has(item.id)) setSelectedItemIds(new Set([item.id]));
      setMoveSelectionCount(selectedItemIds.has(item.id) ? selectedItemIds.size : 1);
      setTargetParentId(null);
      setMoveIdempotencyKey(window.crypto.randomUUID());
      setShowDestinationFolderEditor(false);
      setMoveItem(item);
    },
    [selectedItemIds, setSelectedItemIds],
  );

  const closeMoveDialog = useCallback(() => {
    setMoveItem(null);
  }, []);

  const selectDestinationFolder = useCallback((selectedFolderId: string | null) => {
    setTargetParentId(selectedFolderId);
    setMoveIdempotencyKey(window.crypto.randomUUID());
  }, []);

  const openDestinationFolderEditor = useCallback(() => {
    setShowDestinationFolderEditor(true);
  }, []);

  const submitMoveItem = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (!moveItem || !targetParentId) return;
      if (selectedItems.length > 1) {
        const itemsToMove = [...selectedItems];
        batchMoveMutation.mutate(
          {
            items: itemsToMove.map((item) => ({
              type: item.item_type,
              id: item.id,
              version: item.version,
            })),
            targetParentId,
          },
          {
            onSuccess: (movedItems) => {
              setMoveItem(null);
              setTargetParentId(null);
              setMoveIdempotencyKey("");
              clearSelection();
              registerUndo(`${itemsToMove.length} items moved`, async () => {
                await restoreMovedItems(itemsToMove, movedItems.data);
              });
            },
            onError: (error) =>
              showErrorToast(error.message || "Couldn't move the selected items."),
          },
        );
        return;
      }
      moveLibraryItemMutation.mutate(
        { item: moveItem, targetParentId, idempotencyKey: moveIdempotencyKey },
        {
          onSuccess: (movedItem) => {
            const originalParentId = moveItem.folder_id ?? null;
            setMoveItem(null);
            setTargetParentId(null);
            setMoveIdempotencyKey("");
            clearSelection();
            registerUndo(
              movedItem && movedItem.name !== moveItem.name
                ? `Moved and renamed to ${movedItem.name}`
                : "Item moved",
              async () => {
                if (!originalParentId) {
                  throw new Error("The original folder is unavailable; couldn't undo the move.");
                }
                await moveLibraryItemMutation.mutateAsync({
                  item: {
                    id: moveItem.id,
                    item_type: moveItem.item_type,
                    version: movedItem?.version ?? moveItem.version + 1,
                  },
                  targetParentId: originalParentId,
                  idempotencyKey: window.crypto.randomUUID(),
                });
              },
            );
          },
          onError: (error) => showErrorToast(error.message || "Couldn't move item."),
        },
      );
    },
    [
      batchMoveMutation,
      clearSelection,
      moveIdempotencyKey,
      moveItem,
      moveLibraryItemMutation,
      registerUndo,
      restoreMovedItems,
      selectedItems,
      showErrorToast,
      targetParentId,
    ],
  );

  const createDestinationFolder = useCallback(() => {
    const rootId = moveTreeNodes.find((node) => node.parentId === null)?.id;
    const parentId = targetParentId ?? rootId;
    const validationError = validateFolderName(destinationFolderName, maxNameLength);
    if (!parentId || validationError) {
      showErrorToast(validationError || "Couldn't determine the destination parent.");
      return;
    }
    createFolderMutation.mutate(
      {
        parentId,
        name: destinationFolderName.trim(),
        idempotencyKey: window.crypto.randomUUID(),
      },
      {
        onSuccess: (folder) => {
          setTargetParentId(folder.id);
          setMoveIdempotencyKey(window.crypto.randomUUID());
          setDestinationFolderName("Untitled Folder");
          setShowDestinationFolderEditor(false);
          refetchMoveTree();
        },
        onError: (error) => showErrorToast(error.message || "Couldn't create destination folder."),
      },
    );
  }, [
    createFolderMutation,
    destinationFolderName,
    maxNameLength,
    moveTreeNodes,
    refetchMoveTree,
    showErrorToast,
    targetParentId,
  ]);

  return {
    cutItems,
    moveItem,
    moveSelectionCount,
    targetParentId,
    destinationFolderName,
    showDestinationFolderEditor,
    setDestinationFolderName,
    cutSelectedItems,
    pasteCutItems,
    openMoveDialog,
    closeMoveDialog,
    selectDestinationFolder,
    openDestinationFolderEditor,
    submitMoveItem,
    createDestinationFolder,
  };
}
