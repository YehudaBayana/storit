"use client";

import { useState, useMemo } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import {
  useFolders,
  useFolderContents,
  useUpdateFolder,
  useMoveLibraryItem,
  useRestoreLibraryItem,
  useEmptyTrash,
  useTrashItems,
  useTrashItemCount,
  usePermanentlyDeleteTrashBatch,
  useBatchTrashItems,
  useBatchMoveItems,
} from "../query/useFolders";
import { useCreateLibraryFolder } from "../query/useLibraryBrowse";
import { getFolderContents, LibraryItem } from "../api/folders";
import { validateFolderName } from "../utils/libraryBrowse";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { useToastStore } from "@/store/useToastStore";
import { useVideoPlayerStore } from "@/store/useVideoPlayerStore";
import { useFolderKeyboardShortcuts } from "./useFolderKeyboardShortcuts";
import { useFolderUpload } from "./useFolderUpload";
import { useFolderBreadcrumbs } from "./useFolderBreadcrumbs";
import { useFolderUndo } from "./useFolderUndo";
import { useFolderSelection } from "./useFolderSelection";

export function useFolderViewState() {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser();
  const registerUndo = useFolderUndo(currentUserQuery.data?.user.id ?? null);
  const playVideo = useVideoPlayerStore((state) => state.playVideo);
  const searchParams = useSearchParams();
  const params = useParams<{ id?: string }>();

  const folderIdFromParam = params?.id ? decodeURIComponent(params.id) : null;
  const currentFolderID = folderIdFromParam || searchParams.get("id");
  const viewTrash = searchParams.get("trash") === "true";

  const [newFolderName, setNewFolderName] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [renameFolderID, setRenameFolderID] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [moveItem, setMoveItem] = useState<LibraryItem | null>(null);
  const [targetFolderId, setTargetFolderId] = useState<string | null>(null);
  const [permanentItem, setPermanentItem] = useState<LibraryItem | null>(null);
  const [emptyTrashConfirmOpen, setEmptyTrashConfirmOpen] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [inlineFolder, setInlineFolder] = useState<{ id: string; name: string } | null>(null);

  const showToast = useToastStore((state) => state.success);
  const showErrorToast = useToastStore((state) => state.error);

  const { data: foldersData } = useFolders();
  const { data: contentsData, isLoading } = useFolderContents(viewTrash ? null : currentFolderID);
  const { data: trashData } = useTrashItems();
  const trashItemCountQuery = useTrashItemCount();

  const createFolderMut = useCreateLibraryFolder();
  const updateFolderMut = useUpdateFolder();
  const moveItemMut = useMoveLibraryItem();
  const restoreItemMut = useRestoreLibraryItem();
  const emptyTrashMut = useEmptyTrash();
  const permanentDeleteMut = usePermanentlyDeleteTrashBatch();
  const batchTrashMut = useBatchTrashItems();
  const batchMoveMut = useBatchMoveItems();

  const computedBreadcrumbs = useFolderBreadcrumbs(currentFolderID, foldersData);

  const rawItems: LibraryItem[] = useMemo(() => {
    return viewTrash ? (trashData ?? []) : (contentsData ?? []);
  }, [viewTrash, trashData, contentsData]);

  const items: LibraryItem[] = useMemo(() => {
    return [...rawItems].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [rawItems]);

  const trashItemCount = trashItemCountQuery.data ?? 0;
  const selection = useFolderSelection(items, currentFolderID, viewTrash);
  const { selectedIDs, setSelectedIDs, cutIDs, setCutIDs } = selection;

  const uploadHook = useFolderUpload(currentFolderID);
  const pathSegments = viewTrash ? [{ id: null, name: "Trash" }] : computedBreadcrumbs;

  const createFolderWithName = async (rawName: string): Promise<void> => {
    const trimmedName = rawName.trim();
    const validationError = validateFolderName(trimmedName);
    if (validationError) {
      throw new Error(validationError);
    }
    const folder = await createFolderMut.mutateAsync({
      parentId: currentFolderID,
      name: trimmedName,
      idempotencyKey: window.crypto.randomUUID(),
    });
    setNewFolderName("");
    setCreateModalOpen(false);
    registerUndo("Folder created", async () => {
      const contents = await getFolderContents(folder.id);
      if (contents.length > 0) {
        throw new Error("This folder is no longer empty; it can't be undone.");
      }
      await batchTrashMut.mutateAsync([{ type: "folder", id: folder.id, version: folder.version }]);
    });
  };

  const handleCreate = (name: string) => {
    return createFolderWithName(name);
  };

  const handleStartInlineFolder = () => {
    if (viewTrash) return;
    setInlineFolder({ id: `temporary-${Date.now()}`, name: "Untitled Folder" });
  };

  const handleCommitInlineFolder = () => {
    if (!inlineFolder) return;
    const trimmedName = inlineFolder.name.trim();
    if (!trimmedName) {
      setInlineFolder(null);
      return;
    }
    createFolderMut.mutate(
      {
        parentId: currentFolderID,
        name: trimmedName,
        idempotencyKey: window.crypto.randomUUID(),
      },
      {
        onSuccess: (folder) => {
          setInlineFolder(null);
          registerUndo("Folder created", async () => {
            const contents = await getFolderContents(folder.id);
            if (contents.length > 0) {
              throw new Error("This folder is no longer empty; it can't be undone.");
            }
            await batchTrashMut.mutateAsync([
              { type: "folder", id: folder.id, version: folder.version },
            ]);
          });
        },
        onError: (error) => {
          setInlineFolder(null);
          showErrorToast(error.message || "Couldn't create folder.");
        },
      },
    );
  };

  const handleRename = (item: LibraryItem) => {
    if (!renameValue.trim()) return;
    updateFolderMut.mutate(
      { id: item.id, patch: { name: renameValue, version: item.version } },
      {
        onSuccess: (renamedFolder) => {
          setRenameFolderID(null);
          setRenameValue("");
          registerUndo("Folder renamed", async () => {
            await updateFolderMut.mutateAsync({
              id: item.id,
              patch: { name: item.name, version: renamedFolder.version },
            });
          });
        },
      },
    );
  };

  const handleBatchTrash = () => {
    const selectedItems = items
      .filter((item) => selectedIDs.has(item.id))
      .slice(0, 100)
      .map((item) => ({
        type: item.type === "folder" ? ("folder" as const) : ("media" as const),
        id: item.id,
        version: item.version,
      }));
    if (selectedItems.length === 0) return;
    batchTrashMut.mutate(selectedItems, {
      onSuccess: () => {
        setSelectedIDs(new Set());
        registerUndo(`Moved ${selectedItems.length} item(s) to Trash.`, async () => {
          for (const item of selectedItems) {
            await restoreItemMut.mutateAsync({
              item_id: item.id,
              item_type: item.type === "folder" ? "folder" : "video",
            });
          }
        });
      },
      onError: (error) => showErrorToast(error.message || "Couldn't move selected items to Trash."),
    });
  };

  const trashItem = async (item: LibraryItem) => {
    try {
      await batchTrashMut.mutateAsync([
        {
          type: item.type === "folder" ? "folder" : "media",
          id: item.id,
          version: item.version,
        },
      ]);
      registerUndo(`Moved "${item.name}" to Trash`, async () => {
        await restoreItemMut.mutateAsync({
          item_id: item.id,
          item_type: item.type,
        });
      });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Couldn't move item to Trash.");
    }
  };

  useFolderKeyboardShortcuts({
    items,
    selectedIDs,
    cutIDs,
    currentFolderID,
    setSelectedIDs,
    setCutIDs,
    onCancelRename: () => setRenameFolderID(null),
    onMoveItem: (moveParams) => moveItemMut.mutate(moveParams),
    onTrashSelected: handleBatchTrash,
    onRenameSelected: () => {
      const selectedItem = items.find((item) => selectedIDs.has(item.id));
      if (selectedItem?.type === "folder") {
        setRenameFolderID(selectedItem.id);
        setRenameValue(selectedItem.name);
      }
    },
  });

  const navigateToFolder = (folderId: string | null) => {
    if (folderId === currentFolderID && !viewTrash) {
      return;
    }

    const url = folderId ? `/folders/${folderId}` : `/folders`;
    setSelectedIDs(new Set());
    router.push(url);
  };

  const handleMoveItemTo = (item: LibraryItem, nextTargetFolderId: string | null) => {
    if (viewTrash) return;
    if (item.parent_id === nextTargetFolderId || (!item.parent_id && !nextTargetFolderId)) {
      return;
    }
    const targetFolder = foldersData?.find((f) => f.id === nextTargetFolderId);
    const targetName = targetFolder ? targetFolder.name : "Home";
    moveItemMut.mutate(
      {
        item_id: item.id,
        item_type: item.type,
        target_folder_id: nextTargetFolderId,
        version: item.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${item.name}" to "${targetName}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const availableFolders = (foldersData || []).filter((f) => {
    if (moveItem && moveItem.type === "folder" && f.id === moveItem.id) return false;
    return !f.is_trash;
  });

  const selectData = [
    { value: "root", label: "Home (Root Folder)" },
    ...availableFolders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const handleConfirmMove = () => {
    if (!moveItem) return;
    const finalTargetId = targetFolderId === "root" ? null : targetFolderId;
    const selectedItems = items.filter((item) => selectedIDs.has(item.id)).slice(0, 100);
    if (selectedItems.length > 1) {
      batchMoveMut.mutate(
        {
          items: selectedItems.map((item) => ({
            type: item.type === "folder" ? ("folder" as const) : ("media" as const),
            id: item.id,
            version: item.version,
          })),
          targetParentId: finalTargetId,
        },
        {
          onSuccess: () => {
            showToast(`Moved ${selectedItems.length} item(s).`);
            setSelectedIDs(new Set());
          },
        },
      );
    } else {
      handleMoveItemTo(moveItem, finalTargetId);
    }
    setMoveItem(null);
  };

  const handleDropOnFolder = (draggedItem: LibraryItem, targetFolder: LibraryItem) => {
    if (viewTrash) return;
    moveItemMut.mutate(
      {
        item_id: draggedItem.id,
        item_type: draggedItem.type,
        target_folder_id: targetFolder.id,
        version: draggedItem.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${draggedItem.name}" to "${targetFolder.name}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const handleDropOnBreadcrumb = (draggedItem: LibraryItem, nextTargetFolderId: string | null) => {
    if (viewTrash) return;
    if (
      draggedItem.parent_id === nextTargetFolderId ||
      (!draggedItem.parent_id && !nextTargetFolderId)
    ) {
      return;
    }
    const targetName =
      pathSegments.find((segment) => segment.id === nextTargetFolderId)?.name || "Folder";
    moveItemMut.mutate(
      {
        item_id: draggedItem.id,
        item_type: draggedItem.type,
        target_folder_id: nextTargetFolderId,
        version: draggedItem.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${draggedItem.name}" to "${targetName}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const openItem = (item: LibraryItem) => {
    if (viewTrash) return;
    if (item.type === "folder") {
      navigateToFolder(item.id);
      return;
    }
    const mediaId = item.video?.id ?? item.id;
    playVideo({
      id: mediaId,
      owner_id: "",
      title: item.name,
      notes: "",
      status: item.video?.status ?? "ready",
      original_name: item.name,
      original_key: "",
      size_bytes: item.video?.size_bytes ?? 0,
      thumbnail_key: item.video?.thumbnail_key,
      duration_ms: item.video?.duration_ms,
      created_at: item.created_at,
      updated_at: item.updated_at,
    });
    router.push(`/videos/${mediaId}`);
  };

  const handlePermanentDelete = () => {
    if (!permanentItem?.trashBatchId) return;
    permanentDeleteMut.mutate(
      { batchId: permanentItem.trashBatchId, confirmationText },
      {
        onSuccess: () => {
          setPermanentItem(null);
          setConfirmationText("");
          showToast("Trash item permanently deleted");
        },
        onError: (error) =>
          showErrorToast(error.message || "Couldn't permanently delete this batch."),
      },
    );
  };

  const handleEmptyTrash = () => {
    emptyTrashMut.mutate(confirmationText, {
      onSuccess: () => {
        setEmptyTrashConfirmOpen(false);
        setConfirmationText("");
        showToast("Trash emptied");
      },
      onError: (error) => showErrorToast(error.message || "Couldn't empty Trash."),
    });
  };

  const handleRestoreItem = (trashItemToRestore: LibraryItem) => {
    restoreItemMut.mutate(
      { item_id: trashItemToRestore.id, item_type: trashItemToRestore.type },
      {
        onSuccess: () => {
          registerUndo(`Restored "${trashItemToRestore.name}"`, async () => {
            await batchTrashMut.mutateAsync([
              {
                type: trashItemToRestore.type === "folder" ? "folder" : "media",
                id: trashItemToRestore.id,
              },
            ]);
          });
        },
        onError: (error) => showErrorToast(error.message || "Couldn't restore this item."),
      },
    );
  };

  const handlePasteCutItems = () => {
    const itemsToMove = items.filter((item) => cutIDs.has(item.id));
    if (itemsToMove.length === 0) return;
    batchMoveMut.mutate({
      items: itemsToMove.map((item) => ({
        type: item.type === "folder" ? ("folder" as const) : ("media" as const),
        id: item.id,
        version: item.version,
      })),
      targetParentId: currentFolderID,
    });
    setCutIDs(new Set());
  };

  return {
    currentFolderID,
    viewTrash,
    items,
    isLoading,
    foldersData,
    pathSegments,
    trashItemCount,
    trashItemCountQuery,
    uploadHook,
    selection,
    newFolderName,
    setNewFolderName,
    createModalOpen,
    setCreateModalOpen,
    renameFolderID,
    setRenameFolderID,
    renameValue,
    setRenameValue,
    moveItem,
    setMoveItem,
    targetFolderId,
    setTargetFolderId,
    permanentItem,
    setPermanentItem,
    emptyTrashConfirmOpen,
    setEmptyTrashConfirmOpen,
    confirmationText,
    setConfirmationText,
    inlineFolder,
    setInlineFolder,
    selectData,
    isPermanentDeletePending: permanentDeleteMut.isPending,
    isEmptyTrashPending: emptyTrashMut.isPending,
    isCreateFolderPending: createFolderMut.isPending,
    navigateToFolder,
    handleCreate,
    handleStartInlineFolder,
    handleCommitInlineFolder,
    handleRename,
    handleBatchTrash,
    trashItem,
    handleMoveItemTo,
    handleConfirmMove,
    handleDropOnFolder,
    handleDropOnBreadcrumb,
    openItem,
    handlePermanentDelete,
    handleEmptyTrash,
    handleRestoreItem,
    handlePasteCutItems,
  };
}
