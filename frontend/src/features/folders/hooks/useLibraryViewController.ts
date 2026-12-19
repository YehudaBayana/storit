"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import { useRouter } from "next/navigation";
import { ApiError } from "@/core/http/ApiError";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { useToastStore } from "@/store/useToastStore";
import { useBatchMoveItems } from "../query/useFolders";
import {
  useCreateLibraryFolder,
  useLibraryCapabilities,
  useLibraryContents,
  useLibraryFolderPath,
  useLibraryFolderTree,
  useLibrarySearch,
  useMoveLibraryFolder,
  useRenameLibraryFolder,
} from "../query/useLibraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useFolderUndo } from "./useFolderUndo";
import { useLibrarySearchState } from "./useLibrarySearchState";
import { useLibrarySelection } from "./useLibrarySelection";
import { useLibrarySelectionShortcuts } from "./useLibrarySelectionShortcuts";
import { useLibraryPreferences } from "./useLibraryPreferences";
import { useLibraryKeyboardNav } from "./useLibraryKeyboardNav";
import { useLibraryFolderEditor } from "./useLibraryFolderEditor";
import { useLibraryMoveWorkflow } from "./useLibraryMoveWorkflow";
import { useLibraryTrashActions } from "./useLibraryTrashActions";
import { useLibraryInfiniteScroll } from "./useLibraryInfiniteScroll";
import { useLibraryViewShortcuts } from "./useLibraryViewShortcuts";
import { filterAndSortLibraryItems, getServerSort } from "../utils/libraryBrowse";

function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

export function useLibraryViewController(folderId: string | null) {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser();
  const currentUserId = currentUserQuery.data?.user.id ?? null;
  const registerUndo = useFolderUndo(currentUserId ?? null);
  const isMobile = useMediaQuery("(max-width: 48em)");
  const { preferences, updatePreferences, lastFolderKey } = useLibraryPreferences(
    currentUserId ?? undefined,
  );

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [detailsItem, setDetailsItem] = useState<LibraryBrowseItem | null>(null);
  const [backgroundMenuOpened, setBackgroundMenuOpened] = useState(false);

  const libraryCollectionRef = useRef<HTMLElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const libraryHeadingRef = useRef<HTMLElement | null>(null);
  const restoredInitialFolder = useRef(false);

  const setLibraryCollectionElement = useCallback((element: HTMLElement | null) => {
    libraryCollectionRef.current = element;
  }, []);

  const setLibraryHeadingElement = useCallback((element: HTMLElement | null) => {
    libraryHeadingRef.current = element;
  }, []);

  const serverSort = getServerSort(preferences.sortOption);
  const pathQuery = useLibraryFolderPath(folderId, currentUserId ?? undefined);
  const capabilitiesQuery = useLibraryCapabilities(currentUserId ?? undefined);
  const contentsQuery = useLibraryContents(
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
    currentUserId ?? undefined,
  );

  const {
    searchValue,
    debouncedSearchValue,
    trimmedDebouncedSearch,
    searchScope,
    isGlobalSearchTooShort,
    isServerSearchActive,
    setSearchValue,
    setSearchScope,
    clearSearch,
  } = useLibrarySearchState(folderId, Boolean(contentsQuery.hasNextPage));

  const searchQuery = useLibrarySearch(
    trimmedDebouncedSearch,
    searchScope,
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
    isServerSearchActive,
    currentUserId ?? undefined,
  );

  const createFolderMutation = useCreateLibraryFolder();
  const renameFolderMutation = useRenameLibraryFolder();
  const moveLibraryItemMutation = useMoveLibraryFolder();
  const batchMoveMutation = useBatchMoveItems();
  const showErrorToast = useToastStore((state) => state.error);

  const navigateToFolder = useCallback(
    (targetFolderId: string | null) => {
      setMobileSidebarOpen(false);
      router.push(
        targetFolderId ? `/library/folders/${encodeURIComponent(targetFolderId)}` : "/library",
      );
    },
    [router],
  );

  const openItem = useCallback(
    (item: LibraryBrowseItem) => {
      if (item.item_type === "folder") {
        navigateToFolder(item.id);
        return;
      }
      router.push(`/videos/${encodeURIComponent(item.id)}`);
    },
    [navigateToFolder, router],
  );

  useEffect(() => {
    if (!backgroundMenuOpened) return;
    const closeBackgroundMenu = () => setBackgroundMenuOpened(false);
    window.addEventListener("scroll", closeBackgroundMenu, true);
    window.addEventListener("resize", closeBackgroundMenu);
    window.addEventListener("blur", closeBackgroundMenu);
    return () => {
      window.removeEventListener("scroll", closeBackgroundMenu, true);
      window.removeEventListener("resize", closeBackgroundMenu);
      window.removeEventListener("blur", closeBackgroundMenu);
    };
  }, [backgroundMenuOpened]);

  useEffect(() => {
    if (currentUserQuery.isLoading || restoredInitialFolder.current) return;
    restoredInitialFolder.current = true;
    if (folderId) return;
    const lastFolderId = window.localStorage.getItem(lastFolderKey);
    if (lastFolderId) router.replace(`/library/folders/${encodeURIComponent(lastFolderId)}`);
  }, [currentUserQuery.isLoading, folderId, lastFolderKey, router]);

  useEffect(() => {
    if (folderId) window.localStorage.setItem(lastFolderKey, folderId);
  }, [folderId, lastFolderKey]);

  const currentPath = useMemo(() => pathQuery.data ?? [], [pathQuery.data]);
  const breadcrumbs = useMemo(
    () =>
      currentPath.length
        ? [
            { id: null, name: currentPath[0].name },
            ...currentPath.slice(1).map((folder) => ({ id: folder.id, name: folder.name })),
          ]
        : [{ id: null, name: "My Library" }],
    [currentPath],
  );
  const visibleBreadcrumbs = useMemo(
    () =>
      breadcrumbs.length > 4
        ? [breadcrumbs[0], { id: "__collapsed", name: "..." }, ...breadcrumbs.slice(-2)]
        : breadcrumbs,
    [breadcrumbs],
  );
  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name ?? "Folders";

  const activeContentQuery = isServerSearchActive ? searchQuery : contentsQuery;
  const loadedItems = useMemo(
    () => contentsQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [contentsQuery.data],
  );
  const searchLoadedItems = useMemo(
    () => searchQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [searchQuery.data],
  );
  const activeSourceItems = useMemo(
    () => (isGlobalSearchTooShort ? [] : isServerSearchActive ? searchLoadedItems : loadedItems),
    [isGlobalSearchTooShort, isServerSearchActive, loadedItems, searchLoadedItems],
  );
  const visibleItems = useMemo(
    () =>
      isGlobalSearchTooShort
        ? []
        : filterAndSortLibraryItems(
            activeSourceItems,
            isServerSearchActive ? "" : debouncedSearchValue,
            preferences.sortOption,
            preferences.foldersFirst,
          ),
    [
      activeSourceItems,
      debouncedSearchValue,
      isGlobalSearchTooShort,
      isServerSearchActive,
      preferences.foldersFirst,
      preferences.sortOption,
    ],
  );

  const refetchFolderData = useCallback(() => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
  }, [contentsQuery, pathQuery]);

  const focusLibraryItem = useCallback((itemId: string) => {
    const escapedId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(itemId)
        : itemId.replaceAll('"', '\\"');
    const target = libraryCollectionRef.current?.querySelector<HTMLElement>(
      `[data-library-item-id="${escapedId}"]`,
    );
    target?.focus();
  }, []);

  const folderEditorState = useLibraryFolderEditor({
    folderId,
    currentPath,
    maxNameLength: capabilitiesQuery.data?.maxNameLength,
    createFolderMutation,
    renameFolderMutation,
    batchTrashMutation: { mutateAsync: async () => undefined },
    registerUndo,
    refetchFolderData,
    showErrorToast,
    focusLibraryItem,
    itemsVersionKey: activeSourceItems.length,
  });

  const { folderEditor, mutationName, startRenameFolder } = folderEditorState;

  const pendingFolder = useMemo<LibraryBrowseItem | null>(() => {
    if (folderEditor?.kind !== "create") return null;
    const now = new Date().toISOString();
    return {
      id: "__creating_folder__",
      item_type: "folder",
      name: mutationName,
      folder_id: currentPath.at(-1)?.id ?? null,
      version: 0,
      child_count: 0,
      created_at: now,
      updated_at: now,
    };
  }, [currentPath, folderEditor, mutationName]);
  const visibleItemsWithPendingFolder = useMemo(
    () => (pendingFolder ? [pendingFolder, ...visibleItems] : visibleItems),
    [pendingFolder, visibleItems],
  );

  const totalItems = isGlobalSearchTooShort
    ? 0
    : (activeContentQuery.data?.pages[0]?.meta.totalEstimate ?? 0);
  const { fetchNextPage, hasNextPage } = activeContentQuery;

  const keyboardNav = useLibraryKeyboardNav({
    items: visibleItemsWithPendingFolder,
    currentFolderName,
    viewMode: preferences.viewMode,
    isEditingFolder: folderEditor !== null,
    scrollElementRef: libraryCollectionRef,
    headingRef: libraryHeadingRef,
    onOpenItem: openItem,
    onStartRenameFolder: startRenameFolder,
  });

  const selectionState = useLibrarySelection({
    items: visibleItemsWithPendingFolder,
    folderId,
    isMobile,
    onOpen: openItem,
    onSelectionChange: (selection) =>
      keyboardNav.setFocusAnnouncement(
        selection.size > 0
          ? totalItems > 100 && selection.size === 100
            ? "Selected 100 of the available items. Batch actions are limited to 100 items."
            : `${selection.size} selected.`
          : "Selection cleared.",
      ),
    onLimitReached: () =>
      keyboardNav.setFocusAnnouncement(
        "Selected 100 of the available items. Batch actions are limited to 100 items.",
      ),
  });

  const selectedItems = useMemo(
    () => activeSourceItems.filter((item) => selectionState.selectedItemIds.has(item.id)),
    [activeSourceItems, selectionState.selectedItemIds],
  );

  const isNotFoundState =
    isNotFound(pathQuery.error) ||
    isNotFound(contentsQuery.error) ||
    (isServerSearchActive && isNotFound(searchQuery.error));

  useEffect(() => {
    if (folderId && isNotFoundState) window.localStorage.removeItem(lastFolderKey);
  }, [folderId, isNotFoundState, lastFolderKey]);

  const selectAllItems = useCallback(async () => {
    if (isGlobalSearchTooShort) return;
    let allLoadedItems = activeSourceItems;
    let hasMoreItems = hasNextPage;
    const searchTermForClientFilter = isServerSearchActive ? "" : debouncedSearchValue;
    let matchingItems = filterAndSortLibraryItems(
      allLoadedItems,
      searchTermForClientFilter,
      preferences.sortOption,
      preferences.foldersFirst,
    );
    while (matchingItems.length < 100 && hasMoreItems) {
      const nextPage = await fetchNextPage();
      if (nextPage.isError) {
        showErrorToast(
          nextPage.error instanceof Error
            ? nextPage.error.message
            : "Couldn't load the remaining items for Select All.",
        );
        break;
      }
      allLoadedItems = nextPage.data?.pages.flatMap((page) => page.data) ?? allLoadedItems;
      hasMoreItems = nextPage.hasNextPage;
      matchingItems = filterAndSortLibraryItems(
        allLoadedItems,
        searchTermForClientFilter,
        preferences.sortOption,
        preferences.foldersFirst,
      );
    }
    const cappedItems = matchingItems.slice(0, 100);
    selectionState.setSelectedItemIds(new Set(cappedItems.map((item) => item.id)));
    selectionState.setSelectionAnchorId(cappedItems[0]?.id ?? null);
  }, [
    activeSourceItems,
    debouncedSearchValue,
    fetchNextPage,
    hasNextPage,
    isGlobalSearchTooShort,
    isServerSearchActive,
    preferences.foldersFirst,
    preferences.sortOption,
    selectionState,
    showErrorToast,
  ]);

  const moveTreeQuery = useLibraryFolderTree(undefined, 2, false, currentUserId ?? undefined);

  const moveWorkflow = useLibraryMoveWorkflow({
    folderId,
    selectedItemIds: selectionState.selectedItemIds,
    selectedItems,
    setSelectedItemIds: selectionState.setSelectedItemIds,
    clearSelection: selectionState.clearSelection,
    moveTreeNodes: moveTreeQuery.data ?? [],
    maxNameLength: capabilitiesQuery.data?.maxNameLength,
    batchMoveMutation,
    moveLibraryItemMutation,
    createFolderMutation,
    refetchMoveTree: () => {
      void moveTreeQuery.refetch();
    },
    registerUndo,
    showErrorToast,
  });

  const retryFolder = useCallback(() => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
    if (isServerSearchActive) void searchQuery.refetch();
  }, [contentsQuery, isServerSearchActive, pathQuery, searchQuery]);

  const hasContentError =
    pathQuery.isError || (isServerSearchActive ? searchQuery.isError : contentsQuery.isError);

  useLibraryInfiniteScroll({
    sentinelRef: loadMoreRef,
    scrollElementRef: libraryCollectionRef,
    hasNextPage,
    isFetchingNextPage: activeContentQuery.isFetchingNextPage,
    isBlocked: pathQuery.isError || activeContentQuery.isError,
    fetchNextPage,
  });

  const trashActions = useLibraryTrashActions({
    selectedItems,
    clearSelection: selectionState.clearSelection,
    registerUndo,
    showErrorToast,
  });

  useLibrarySelectionShortcuts({
    selectedItems,
    hasCutItems: moveWorkflow.cutItems.size > 0,
    onTrashSelected: trashActions.trashSelectedItems,
    onCutSelected: moveWorkflow.cutSelectedItems,
    onPaste: moveWorkflow.pasteCutItems,
  });

  useLibraryViewShortcuts({
    items: visibleItemsWithPendingFolder,
    focusedItemId: keyboardNav.focusedItemId,
    selectedItems,
    folderEditor,
    moveItem: moveWorkflow.moveItem,
    onSelectAll: selectAllItems,
    onClearSelection: selectionState.clearSelection,
    onSetSelectionMode: selectionState.setIsSelectionMode,
    onTrashItem: trashActions.trashLibraryItem,
    onOpenMoveDialog: moveWorkflow.openMoveDialog,
  });

  const isLoadingContent =
    pathQuery.isLoading || (isServerSearchActive ? searchQuery.isLoading : contentsQuery.isLoading);
  const pathLabel = currentPath.map((folder) => folder.name).join(" / ") || "My Library";

  return {
    router,
    currentUserId,
    isMobile: Boolean(isMobile),
    preferences,
    updatePreferences,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    detailsItem,
    setDetailsItem,
    backgroundMenuOpened,
    setBackgroundMenuOpened,
    setLibraryCollectionElement,
    loadMoreRef,
    setLibraryHeadingElement,
    currentPath,
    visibleBreadcrumbs,
    currentFolderName,
    pathLabel,
    totalItems,
    pendingFolder,
    visibleItems,
    visibleItemsWithPendingFolder,
    selectedItems,
    isNotFoundState,
    isLoadingContent,
    hasContentError,
    isFetchingNextPage: activeContentQuery.isFetchingNextPage,
    hasNextPage: Boolean(activeContentQuery.hasNextPage),
    fetchNextPage: activeContentQuery.fetchNextPage,
    searchValue,
    trimmedDebouncedSearch,
    searchScope,
    isGlobalSearchTooShort,
    isServerSearchActive,
    setSearchValue,
    setSearchScope,
    clearSearch,
    maxNameLength: capabilitiesQuery.data?.maxNameLength ?? 255,
    isCreatePending: createFolderMutation.isPending,
    isRenamePending: renameFolderMutation.isPending,
    isMovePending: moveLibraryItemMutation.isPending || batchMoveMutation.isPending,
    moveTreeNodes: moveTreeQuery.data ?? [],
    capabilities: capabilitiesQuery.data,
    isMoveTreeLoading: moveTreeQuery.isLoading || capabilitiesQuery.isLoading,
    hasMoveTreeError: moveTreeQuery.isError || capabilitiesQuery.isError,
    refetchMoveTreeAndCapabilities: () => {
      void moveTreeQuery.refetch();
      void capabilitiesQuery.refetch();
    },
    navigateToFolder,
    openItem,
    retryFolder,
    selectAllItems,
    folderEditorState,
    keyboardNav,
    selectionState,
    moveWorkflow,
    trashActions,
  };
}
