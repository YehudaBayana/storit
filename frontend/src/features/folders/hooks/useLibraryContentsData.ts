import { useCallback, useMemo } from "react";
import { ApiError } from "@/core/http/ApiError";
import {
  useLibraryCapabilities,
  useLibraryContents,
  useLibraryFolderPath,
  useLibrarySearch,
} from "../query/useLibraryBrowse";
import type { LibraryPreferences } from "./useLibraryPreferences";
import { useLibrarySearchState } from "./useLibrarySearchState";
import {
  buildLibraryBreadcrumbs,
  collapseLibraryBreadcrumbs,
  filterAndSortLibraryItems,
  getServerSort,
} from "../utils/libraryBrowse";

function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

interface UseLibraryContentsDataOptions {
  folderId: string | null;
  currentUserId: string | null;
  preferences: LibraryPreferences;
}

/** Load folder path, capabilities, paginated contents, search results, and derived view items. */
export function useLibraryContentsData({
  folderId,
  currentUserId,
  preferences,
}: UseLibraryContentsDataOptions) {
  const serverSort = getServerSort(preferences.sortOption);
  const pathQuery = useLibraryFolderPath(folderId, currentUserId);
  const capabilitiesQuery = useLibraryCapabilities(currentUserId);
  const contentsQuery = useLibraryContents(
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
    currentUserId,
  );
  const searchState = useLibrarySearchState(folderId, Boolean(contentsQuery.hasNextPage));
  const searchQuery = useLibrarySearch(
    searchState.trimmedDebouncedSearch,
    searchState.searchScope,
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
    searchState.isServerSearchActive,
    currentUserId,
  );

  const currentPath = useMemo(() => pathQuery.data ?? [], [pathQuery.data]);
  const breadcrumbs = useMemo(() => buildLibraryBreadcrumbs(currentPath), [currentPath]);
  const visibleBreadcrumbs = useMemo(() => collapseLibraryBreadcrumbs(breadcrumbs), [breadcrumbs]);
  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name ?? "Folders";
  const currentResolvedFolderId = currentPath.at(-1)?.id ?? null;

  const activeContentQuery = searchState.isServerSearchActive ? searchQuery : contentsQuery;
  const loadedItems = useMemo(
    () => contentsQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [contentsQuery.data],
  );
  const searchLoadedItems = useMemo(
    () => searchQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [searchQuery.data],
  );
  const activeSourceItems = useMemo(
    () =>
      searchState.isGlobalSearchTooShort
        ? []
        : searchState.isServerSearchActive
          ? searchLoadedItems
          : loadedItems,
    [
      loadedItems,
      searchLoadedItems,
      searchState.isGlobalSearchTooShort,
      searchState.isServerSearchActive,
    ],
  );
  const visibleItems = useMemo(
    () =>
      searchState.isGlobalSearchTooShort
        ? []
        : filterAndSortLibraryItems(
            activeSourceItems,
            searchState.isServerSearchActive ? "" : searchState.debouncedSearchValue,
            preferences.sortOption,
            preferences.foldersFirst,
          ),
    [
      activeSourceItems,
      preferences.foldersFirst,
      preferences.sortOption,
      searchState.debouncedSearchValue,
      searchState.isGlobalSearchTooShort,
      searchState.isServerSearchActive,
    ],
  );
  const totalItems = searchState.isGlobalSearchTooShort
    ? 0
    : (activeContentQuery.data?.pages[0]?.meta.totalEstimate ?? 0);

  const isNotFoundState =
    isNotFoundError(pathQuery.error) ||
    isNotFoundError(contentsQuery.error) ||
    (searchState.isServerSearchActive && isNotFoundError(searchQuery.error));
  const isLoadingContent =
    pathQuery.isLoading ||
    (searchState.isServerSearchActive ? searchQuery.isLoading : contentsQuery.isLoading);
  const hasContentError =
    pathQuery.isError ||
    (searchState.isServerSearchActive ? searchQuery.isError : contentsQuery.isError);

  const retryFolder = useCallback(() => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
    if (searchState.isServerSearchActive) {
      void searchQuery.refetch();
    }
  }, [contentsQuery, pathQuery, searchQuery, searchState.isServerSearchActive]);

  const refetchAfterConflict = useCallback(() => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
  }, [contentsQuery, pathQuery]);

  return {
    currentPath,
    currentResolvedFolderId,
    breadcrumbs,
    visibleBreadcrumbs,
    currentFolderName,
    capabilities: capabilitiesQuery.data,
    maxNameLength: capabilitiesQuery.data?.maxNameLength ?? 255,
    loadedItems,
    activeSourceItems,
    visibleItems,
    totalItems,
    activeContentQuery,
    searchState,
    isNotFoundState,
    isLoadingContent,
    hasContentError,
    retryFolder,
    refetchAfterConflict,
    refetchCapabilities: capabilitiesQuery.refetch,
    isCapabilitiesLoading: capabilitiesQuery.isLoading,
    isCapabilitiesError: capabilitiesQuery.isError,
    isPathError: pathQuery.isError,
  };
}
