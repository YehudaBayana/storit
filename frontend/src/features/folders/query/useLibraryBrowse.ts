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
  searchLibraryItems,
} from "../api/libraryBrowse";
import type { LibraryFolderMutationResult, LibrarySearchScope } from "../api/libraryBrowse";

export const libraryBrowseKeys = {
  capabilities: (userId: string | null = null) => ["library", "capabilities", userId] as const,
  tree: (rootId: string | null, depth: number, userId: string | null = null) =>
    ["library", "tree", userId, rootId, depth] as const,
  path: (folderId: string, userId: string | null = null) =>
    ["library", "path", userId, folderId] as const,
  contents: (folderId: string, sort: string, direction: string, userId: string | null = null) =>
    ["library", "contents", userId, folderId, sort, direction] as const,
  search: (
    query: string,
    scope: LibrarySearchScope,
    folderId: string | null,
    sort: string,
    direction: string,
    userId: string | null = null,
  ) => ["library", "search", userId, scope, folderId, query, sort, direction] as const,
};

const LIBRARY_CACHE_STALE_TIME = 30_000;
const LIBRARY_CONTENTS_PAGE_SIZE = 200;

export function useLibraryCapabilities(userId: string | null = null) {
  return useQuery({
    queryKey: libraryBrowseKeys.capabilities(userId),
    queryFn: getLibraryCapabilities,
  });
}

export function useLibraryFolderTree(
  rootId?: string,
  depth = 2,
  enabled = true,
  userId: string | null = null,
) {
  return useQuery({
    queryKey: libraryBrowseKeys.tree(rootId ?? null, depth, userId),
    queryFn: () => getFolderTree(rootId, depth),
    enabled,
    staleTime: LIBRARY_CACHE_STALE_TIME,
  });
}

export function useLibraryFolderPath(folderId: string | null, userId: string | null = null) {
  return useQuery({
    queryKey: libraryBrowseKeys.path(folderId ?? "root", userId),
    queryFn: () => getLibraryFolderPath(folderId ?? "root"),
  });
}

export function useLibraryContents(
  folderId: string,
  sort: "name" | "createdAt" | "updatedAt" | "size",
  direction: "asc" | "desc",
  userId: string | null = null,
) {
  return useInfiniteQuery({
    queryKey: libraryBrowseKeys.contents(folderId, sort, direction, userId),
    queryFn: ({ pageParam }) =>
      getLibraryContents(folderId, {
        sort,
        direction,
        cursor: pageParam,
        limit: LIBRARY_CONTENTS_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor || undefined,
    staleTime: LIBRARY_CACHE_STALE_TIME,
  });
}

export function useLibrarySearch(
  query: string,
  scope: LibrarySearchScope,
  folderId: string | null,
  sort: "name" | "createdAt" | "updatedAt" | "size",
  direction: "asc" | "desc",
  enabled: boolean,
  userId: string | null = null,
) {
  return useInfiniteQuery({
    queryKey: libraryBrowseKeys.search(query, scope, folderId, sort, direction, userId),
    queryFn: ({ pageParam, signal }) =>
      searchLibraryItems(
        {
          query,
          scope,
          folderId,
          sort,
          direction,
          cursor: pageParam,
          limit: LIBRARY_CONTENTS_PAGE_SIZE,
        },
        signal,
      ),
    enabled: enabled && query.trim().length >= 2,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor || undefined,
    staleTime: LIBRARY_CACHE_STALE_TIME,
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
