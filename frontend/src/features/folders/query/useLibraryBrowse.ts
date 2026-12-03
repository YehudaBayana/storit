import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getFolderTree, getLibraryContents, getLibraryFolderPath } from "../api/libraryBrowse";

export const libraryBrowseKeys = {
  tree: (rootId: string | null, depth: number) => ["library", "tree", rootId, depth] as const,
  path: (folderId: string) => ["library", "path", folderId] as const,
  contents: (folderId: string, sort: string, direction: string) =>
    ["library", "contents", folderId, sort, direction] as const,
};

export function useLibraryFolderTree(rootId?: string, depth = 2) {
  return useQuery({
    queryKey: libraryBrowseKeys.tree(rootId ?? null, depth),
    queryFn: () => getFolderTree(rootId, depth),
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
