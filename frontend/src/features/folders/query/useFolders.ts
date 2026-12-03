import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  listFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  getFolderContents,
  moveLibraryItem,
  getTrashItems,
  getTrashBatchCount,
  getTrashItemCount,
  restoreLibraryItem,
  emptyTrashBin,
  deleteLibraryItem,
  permanentlyDeleteTrashBatch,
  batchTrashItems,
  batchMoveItems,
} from "../api/folders";
import { folderKeys, videoKeys } from "@/shared/api/keys";

export { folderKeys };

export function useFolders() {
  return useQuery({
    queryKey: folderKeys.lists(),
    queryFn: () => listFolders(),
  });
}

export function useFolderContents(folderId: string | null) {
  const effectiveId = folderId ?? "root";
  return useQuery({
    queryKey: folderKeys.contents(effectiveId),
    queryFn: () => getFolderContents(effectiveId),
  });
}

export function useTrashItems() {
  return useQuery({
    queryKey: folderKeys.trash(),
    queryFn: () => getTrashItems(),
  });
}

export function useTrashBatchCount() {
  return useQuery({
    queryKey: [...folderKeys.trash(), "count"],
    queryFn: getTrashBatchCount,
  });
}

export function useTrashItemCount() {
  return useQuery({
    queryKey: [...folderKeys.trash(), "item-count"],
    queryFn: getTrashItemCount,
  });
}

export function useCreateFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createFolder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useUpdateFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { name?: string; parent_id?: string | null; version?: number };
    }) => updateFolder(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useDeleteFolder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, itemType = "folder" }: { id: string; itemType?: "folder" | "video" }) =>
      itemType === "folder" ? deleteFolder(id) : deleteLibraryItem(id, itemType),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useMoveLibraryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: moveLibraryItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useRestoreLibraryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreLibraryItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useEmptyTrash() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: emptyTrashBin,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function usePermanentlyDeleteTrashBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, confirmationText }: { batchId: string; confirmationText: string }) =>
      permanentlyDeleteTrashBatch(batchId, confirmationText),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useBatchTrashItems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: { type: "folder" | "media"; id: string; version?: number }[]) =>
      batchTrashItems(items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useBatchMoveItems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      items,
      targetParentId,
    }: {
      items: { type: "folder" | "media"; id: string; version?: number }[];
      targetParentId: string | null;
    }) => batchMoveItems(items, targetParentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: folderKeys.all });
      queryClient.invalidateQueries({ queryKey: videoKeys.all });
      queryClient.invalidateQueries({ queryKey: ["library"] });
    },
  });
}
