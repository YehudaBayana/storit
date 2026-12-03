import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createLibraryFolder,
  getLibraryCapabilities,
  getFolderTree,
  getLibraryContents,
  getLibraryFolderPath,
  moveLibraryFolder,
  moveLibraryMedia,
  renameLibraryFolder,
} from "../api/libraryBrowse";
import type { LibraryFolderMutationResult } from "../api/libraryBrowse";

export const libraryBrowseKeys = {
  capabilities: ["library", "capabilities"] as const,
  tree: (rootId: string | null, depth: number) => ["library", "tree", rootId, depth] as const,
  path: (folderId: string) => ["library", "path", folderId] as const,
  contents: (folderId: string, sort: string, direction: string) =>
    ["library", "contents", folderId, sort, direction] as const,
};

export function useLibraryCapabilities() {
  return useQuery({
    queryKey: libraryBrowseKeys.capabilities,
    queryFn: getLibraryCapabilities,
  });
}

export function useLibraryFolderTree(rootId?: string, depth = 2, enabled = true) {
  return useQuery({
    queryKey: libraryBrowseKeys.tree(rootId ?? null, depth),
    queryFn: () => getFolderTree(rootId, depth),
    enabled,
  });
}

export function useLibraryFolderPath(folderId: string | null) {
  return useQuery({
    queryKey: libraryBrowseKeys.path(folderId ?? "root"),
    queryFn: () => getLibraryFolderPath(folderId ?? "root"),
  });
}

export function useLibraryContents(
  folderId: string,
  sort: "name" | "createdAt" | "updatedAt",
  direction: "asc" | "desc",
) {
  return useInfiniteQuery({
    queryKey: libraryBrowseKeys.contents(folderId, sort, direction),
    queryFn: ({ pageParam }) =>
      getLibraryContents(folderId, { sort, direction, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor || undefined,
  });
}

function useLibraryMutation<TInput, TOutput>(mutationFn: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["library"] }),
  });
}

export function useCreateLibraryFolder() {
  return useLibraryMutation(createLibraryFolder);
}

export function useRenameLibraryFolder() {
  return useLibraryMutation(
    ({ folderId, name, version }: { folderId: string; name: string; version: number }) =>
      renameLibraryFolder(folderId, { name, version }),
  );
}

export function useMoveLibraryFolder() {
  return useLibraryMutation<
    {
      item: { id: string; item_type: "folder" | "media"; version: number };
      targetParentId: string;
      idempotencyKey: string;
    },
    LibraryFolderMutationResult | undefined
  >(async ({ item, targetParentId, idempotencyKey }) => {
    if (item.item_type === "folder") {
      return moveLibraryFolder(item.id, {
        targetParentId,
        version: item.version,
        idempotencyKey,
      });
    }
    await moveLibraryMedia(item.id, { targetParentId, version: item.version, idempotencyKey });
    return undefined;
  });
}
