"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Group, Menu, Skeleton, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useRouter } from "next/navigation";
import { FiRefreshCw } from "react-icons/fi";
import { ApiError } from "@/core/http/ApiError";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { useToastStore } from "@/store/useToastStore";
import { useBatchMoveItems, useBatchTrashItems, useRestoreLibraryItem } from "../query/useFolders";
import {
  useCreateLibraryFolder,
  useLibraryContents,
  useLibraryCapabilities,
  useLibraryFolderPath,
  useLibraryFolderTree,
  useLibrarySearch,
  useMoveLibraryFolder,
  useRenameLibraryFolder,
} from "../query/useLibraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useFolderUndo } from "../hooks/useFolderUndo";
import { useLibrarySearchState } from "../hooks/useLibrarySearchState";
import { useLibrarySelection } from "../hooks/useLibrarySelection";
import { useLibrarySelectionShortcuts } from "../hooks/useLibrarySelectionShortcuts";
import { useLibraryPreferences } from "../hooks/useLibraryPreferences";
import { useLibraryKeyboardNav } from "../hooks/useLibraryKeyboardNav";
import { useLibraryFolderEditor } from "../hooks/useLibraryFolderEditor";
import { useLibraryMoveWorkflow } from "../hooks/useLibraryMoveWorkflow";
import { filterAndSortLibraryItems, getServerSort } from "../utils/libraryBrowse";
import { LibrarySidebarShell } from "./LibrarySidebarShell";
import { LibrarySelectionBar } from "./LibrarySelectionBar";
import { LibraryItemDetailsDrawer } from "./LibraryItemDetailsDrawer";
import { LibraryMoveDialog } from "./LibraryMoveDialog";
import { LibraryItemCollection } from "./LibraryItemCollection";
import { LibraryViewToolbar } from "./LibraryViewToolbar";
import { LibraryBackgroundMenu } from "./LibraryBackgroundMenu";
import { LibraryItemContextMenuItems } from "./LibraryItemContextMenuItems";

interface LibraryViewProps {
  folderId: string | null;
}

function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

export function LibraryView({ folderId }: LibraryViewProps) {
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
  const batchTrashMutation = useBatchTrashItems();
  const restoreLibraryItemMutation = useRestoreLibraryItem();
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

  const {
    folderEditor,
    mutationName,
    startCreateFolder,
    startRenameFolder,
    cancelFolderEditor,
    updateFolderName,
    submitCreateFolder,
    submitRenameFolder,
  } = useLibraryFolderEditor({
    folderId,
    currentPath,
    maxNameLength: capabilitiesQuery.data?.maxNameLength,
    createFolderMutation,
    renameFolderMutation,
    batchTrashMutation,
    registerUndo,
    refetchFolderData,
    showErrorToast,
    focusLibraryItem,
    itemsVersionKey: activeSourceItems.length,
  });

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

  const {
    focusedItemId,
    activeFocusedItemId,
    focusAnnouncement,
    setFocusAnnouncement,
    setItemRef,
    registerVirtualFocus,
    queueFocusRestore,
    handleItemFocus,
    handleItemKeyDown,
  } = useLibraryKeyboardNav({
    items: visibleItemsWithPendingFolder,
    currentFolderName,
    viewMode: preferences.viewMode,
    isEditingFolder: folderEditor !== null,
    scrollElementRef: libraryCollectionRef,
    headingRef: libraryHeadingRef,
    onOpenItem: openItem,
    onStartRenameFolder: startRenameFolder,
  });

  const {
    selectedItemIds,
    setSelectedItemIds,
    setSelectionAnchorId,
    isSelectionMode,
    setIsSelectionMode,
    clearSelection,
    toggleSelectionMode,
    selectItem: handleSelectItem,
    selectContextItem: handleItemContextMenu,
  } = useLibrarySelection({
    items: visibleItemsWithPendingFolder,
    folderId,
    isMobile,
    onOpen: openItem,
    onSelectionChange: (selection) =>
      setFocusAnnouncement(
        selection.size > 0
          ? totalItems > 100 && selection.size === 100
            ? "Selected 100 of the available items. Batch actions are limited to 100 items."
            : `${selection.size} selected.`
          : "Selection cleared.",
      ),
    onLimitReached: () =>
      setFocusAnnouncement(
        "Selected 100 of the available items. Batch actions are limited to 100 items.",
      ),
  });

  const selectedItems = useMemo(
    () => activeSourceItems.filter((item) => selectedItemIds.has(item.id)),
    [activeSourceItems, selectedItemIds],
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
    setSelectedItemIds(new Set(cappedItems.map((item) => item.id)));
    setSelectionAnchorId(cappedItems[0]?.id ?? null);
  }, [
    activeSourceItems,
    debouncedSearchValue,
    fetchNextPage,
    hasNextPage,
    isGlobalSearchTooShort,
    isServerSearchActive,
    preferences.foldersFirst,
    preferences.sortOption,
    setSelectedItemIds,
    setSelectionAnchorId,
    showErrorToast,
  ]);

  const moveTreeQuery = useLibraryFolderTree(undefined, 2, false, currentUserId ?? undefined);

  const {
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
  } = useLibraryMoveWorkflow({
    folderId,
    selectedItemIds,
    selectedItems,
    setSelectedItemIds,
    clearSelection,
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

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    const scrollElement = libraryCollectionRef.current;
    if (
      !sentinel ||
      !scrollElement ||
      !hasNextPage ||
      activeContentQuery.isFetchingNextPage ||
      pathQuery.isError ||
      activeContentQuery.isError ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    let isFetchingPage = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingPage) {
          isFetchingPage = true;
          void fetchNextPage().finally(() => {
            isFetchingPage = false;
          });
        }
      },
      { root: scrollElement, rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeContentQuery.isError,
    activeContentQuery.isFetchingNextPage,
    fetchNextPage,
    hasNextPage,
    pathQuery.isError,
  ]);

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

  useLibrarySelectionShortcuts({
    selectedItems,
    hasCutItems: cutItems.size > 0,
    onTrashSelected: trashSelectedItems,
    onCutSelected: cutSelectedItems,
    onPaste: pasteCutItems,
  });

  useEffect(() => {
    const handleMoveAndUndoShortcuts = (event: KeyboardEvent) => {
      const eventTarget = event.target;
      const isEditingText =
        eventTarget instanceof HTMLElement &&
        (eventTarget.isContentEditable ||
          eventTarget.matches("input, textarea, select, [role='textbox']"));
      if (isEditingText) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "a") {
        event.preventDefault();
        void selectAllItems();
        return;
      }
      if (event.key === "Escape") {
        if (
          document.activeElement?.closest("[role='menu']") ||
          document.querySelector("[data-expanded='true']")
        ) {
          return;
        }
        if (folderEditor || moveItem) return;
        clearSelection();
        setIsSelectionMode(false);
        return;
      }
      if (!event.shiftKey && (event.key === "Delete" || event.key === "Backspace")) {
        if (selectedItems.length > 0) return;
        const focusedItem = visibleItemsWithPendingFolder.find(
          (item) => item.id === focusedItemId && item.id !== "__creating_folder__",
        );
        if (!focusedItem) return;
        event.preventDefault();
        void trashLibraryItem(focusedItem);
        return;
      }
      if (!(event.metaKey || event.ctrlKey)) return;

      const key = event.key.toLocaleLowerCase();
      if (event.shiftKey && key === "m" && !moveItem && !folderEditor) {
        const focusedItem = visibleItemsWithPendingFolder.find(
          (item) => item.id === focusedItemId && item.id !== "__creating_folder__",
        );
        if (!focusedItem) return;
        event.preventDefault();
        openMoveDialog(focusedItem);
      }
    };
    window.addEventListener("keydown", handleMoveAndUndoShortcuts);
    return () => window.removeEventListener("keydown", handleMoveAndUndoShortcuts);
  }, [
    focusedItemId,
    folderEditor,
    moveItem,
    openMoveDialog,
    trashLibraryItem,
    visibleItemsWithPendingFolder,
    selectAllItems,
    clearSelection,
    setIsSelectionMode,
    selectedItems,
  ]);

  const isLoadingContent =
    pathQuery.isLoading || (isServerSearchActive ? searchQuery.isLoading : contentsQuery.isLoading);
  const hasContentError =
    pathQuery.isError || (isServerSearchActive ? searchQuery.isError : contentsQuery.isError);
  const pathLabel = currentPath.map((folder) => folder.name).join(" / ") || "My Library";

  const renderItemContextMenu = (item: LibraryBrowseItem) => (
    <LibraryItemContextMenuItems
      item={item}
      selectedItemIds={selectedItemIds}
      selectedItems={selectedItems}
      onOpen={openItem}
      onDetails={setDetailsItem}
      onRename={(target) => {
        queueFocusRestore(target.id);
        startRenameFolder(target);
      }}
      onMove={openMoveDialog}
      onCut={cutSelectedItems}
      onTrash={(target) => void trashLibraryItem(target)}
      onTrashSelected={() => void trashSelectedItems()}
      onClearSelection={clearSelection}
    />
  );

  return (
    <Group gap={0} align="stretch" h="100%" wrap="nowrap" style={{ minHeight: 0 }}>
      <LibrarySidebarShell
        userId={currentUserId ?? null}
        currentFolderId={folderId}
        currentPathIds={currentPath.map((folder) => folder.id)}
        isMobile={Boolean(isMobile)}
        mobileSidebarOpen={mobileSidebarOpen}
        onCloseMobileSidebar={() => setMobileSidebarOpen(false)}
        onNavigate={navigateToFolder}
        onOpenTrash={() => {
          setMobileSidebarOpen(false);
          router.push("/folders?trash=true");
        }}
        onCreateFolderInsideRoot={(rootFolderId) => {
          navigateToFolder(null);
          startCreateFolder(rootFolderId);
        }}
      />

      <Stack
        ref={(element) => {
          libraryCollectionRef.current = element;
        }}
        gap={0}
        style={{ flex: 1, minWidth: 0, overflow: "auto" }}
      >
        <LibraryViewToolbar
          breadcrumbs={visibleBreadcrumbs}
          isMobile={isMobile}
          isSelectionMode={isSelectionMode}
          searchValue={searchValue}
          searchScope={searchScope}
          preferences={preferences}
          onNavigate={navigateToFolder}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onToggleSelectionMode={toggleSelectionMode}
          onStartCreateFolder={startCreateFolder}
          onSearchChange={setSearchValue}
          onSearchScopeChange={setSearchScope}
          onClearSearch={clearSearch}
          onSortChange={(sortOption) =>
            updatePreferences((current) => ({ ...current, sortOption }))
          }
          onToggleFoldersFirst={(foldersFirst) =>
            updatePreferences((current) => ({ ...current, foldersFirst }))
          }
          onViewModeChange={(viewMode) =>
            updatePreferences((current) => ({ ...current, viewMode }))
          }
        />

        <Menu
          opened={backgroundMenuOpened}
          onChange={setBackgroundMenuOpened}
          position="bottom-start"
          withinPortal
          returnFocus
          loop
          styles={{ item: { minHeight: 44 } }}
        >
          <Menu.ContextMenu>
            <Box
              component="main"
              aria-label="Library contents"
              px="md"
              pb="md"
              onClick={(event) => {
                if (event.target === event.currentTarget) clearSelection();
              }}
              onContextMenu={() => {
                clearSelection();
              }}
              style={{ flex: 1 }}
            >
              <Group justify="space-between" pb="sm">
                <Box
                  component="h1"
                  tabIndex={-1}
                  ref={(element) => {
                    libraryHeadingRef.current = element;
                  }}
                  style={{ margin: 0, fontSize: "var(--mantine-font-size-md)" }}
                >
                  {isServerSearchActive && searchScope === "all"
                    ? `Search results for "${trimmedDebouncedSearch}"`
                    : currentFolderName}
                </Box>
                <Text size="sm" c="dimmed">
                  {totalItems} {totalItems === 1 ? "item" : "items"}
                </Text>
                {activeContentQuery.isFetchingNextPage && (
                  <Text size="xs" c="dimmed">
                    Loading more...
                  </Text>
                )}
              </Group>

              <LibrarySelectionBar
                selectedCount={selectedItemIds.size}
                totalItems={totalItems}
                isMobile={Boolean(isMobile)}
                canActOnSelection={selectedItems.length > 0}
                onMoveSelected={() => {
                  const firstSelected = selectedItems[0];
                  if (firstSelected) openMoveDialog(firstSelected);
                }}
                onTrashSelected={() => void trashSelectedItems()}
                onClearSelection={() => {
                  clearSelection();
                  setIsSelectionMode(false);
                }}
              />

              <Text
                size="xs"
                aria-live="polite"
                aria-atomic="true"
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  padding: 0,
                  margin: -1,
                  overflow: "hidden",
                  clip: "rect(0, 0, 0, 0)",
                  whiteSpace: "nowrap",
                  border: 0,
                }}
              >
                {focusAnnouncement}
              </Text>

              {isNotFoundState ? (
                <Stack align="center" gap="sm" py="xl">
                  <Text fw={600}>Folder not found</Text>
                  <Text size="sm" c="dimmed">
                    This folder is unavailable.
                  </Text>
                  <Button variant="light" onClick={() => navigateToFolder(null)}>
                    Go to My Library
                  </Button>
                </Stack>
              ) : isLoadingContent ? (
                <Stack gap="sm">
                  <Skeleton h={38} />
                  <Skeleton h={38} />
                  <Skeleton h={38} />
                </Stack>
              ) : hasContentError ? (
                <Stack align="center" gap="sm" py="xl">
                  <Text fw={600}>Couldn&apos;t load {currentFolderName.toLocaleLowerCase()}.</Text>
                  <Text size="sm" c="dimmed">
                    Check your connection and try again.
                  </Text>
                  <Button
                    leftSection={<FiRefreshCw size={15} />}
                    variant="light"
                    onClick={retryFolder}
                  >
                    Retry
                  </Button>
                </Stack>
              ) : visibleItems.length === 0 && !pendingFolder ? (
                <Stack align="center" gap="xs" py="xl">
                  {isGlobalSearchTooShort ? (
                    <>
                      <Text fw={600}>Enter at least 2 characters</Text>
                      <Text size="sm" c="dimmed">
                        Search all folders requires at least 2 characters.
                      </Text>
                      <Button variant="light" onClick={clearSearch}>
                        Clear search
                      </Button>
                    </>
                  ) : trimmedDebouncedSearch ? (
                    <>
                      <Text fw={600}>{`No results for '${trimmedDebouncedSearch}'`}</Text>
                      <Group gap="xs">
                        <Button variant="light" onClick={clearSearch}>
                          Clear search
                        </Button>
                        {searchScope === "current" && trimmedDebouncedSearch.length >= 2 && (
                          <Button variant="default" onClick={() => setSearchScope("all")}>
                            Search all folders
                          </Button>
                        )}
                      </Group>
                    </>
                  ) : (
                    <>
                      <Text fw={600}>This folder is empty</Text>
                      <Text size="sm" c="dimmed">
                        Items in this folder will appear here.
                      </Text>
                    </>
                  )}
                </Stack>
              ) : (
                <LibraryItemCollection
                  items={visibleItemsWithPendingFolder}
                  totalItemCount={totalItems + (pendingFolder ? 1 : 0)}
                  scrollElementRef={libraryCollectionRef}
                  viewMode={preferences.viewMode}
                  currentFolderName={currentFolderName}
                  focusedItemId={focusedItemId}
                  activeFocusedItemId={activeFocusedItemId}
                  selectedItemIds={selectedItemIds}
                  cutItemIds={new Set(cutItems.keys())}
                  isSelectionMode={isSelectionMode}
                  showItemPath={isServerSearchActive && searchScope === "all"}
                  folderEditor={folderEditor}
                  mutationName={mutationName}
                  maxNameLength={capabilitiesQuery.data?.maxNameLength ?? 255}
                  isCreatePending={createFolderMutation.isPending}
                  isRenamePending={renameFolderMutation.isPending}
                  onSetItemRef={setItemRef}
                  onRegisterVirtualFocus={registerVirtualFocus}
                  onFocusItem={handleItemFocus}
                  onItemKeyDown={handleItemKeyDown}
                  onEditValueChange={updateFolderName}
                  onCreateSubmit={submitCreateFolder}
                  onRenameSubmit={submitRenameFolder}
                  onEditCancel={cancelFolderEditor}
                  onOpen={openItem}
                  onSelect={handleSelectItem}
                  onClearSelection={clearSelection}
                  onContextMenu={handleItemContextMenu}
                  renderContextMenu={renderItemContextMenu}
                  onRename={(item) => {
                    queueFocusRestore(item.id);
                    startRenameFolder(item);
                  }}
                  onMove={openMoveDialog}
                  onTrash={(item) => void trashLibraryItem(item)}
                />
              )}

              {activeContentQuery.hasNextPage && !hasContentError && (
                <Box ref={loadMoreRef} py="md">
                  <Group justify="center">
                    <Button
                      variant="light"
                      loading={activeContentQuery.isFetchingNextPage}
                      onClick={() => void activeContentQuery.fetchNextPage()}
                    >
                      Load more
                    </Button>
                  </Group>
                </Box>
              )}
            </Box>
          </Menu.ContextMenu>

          <LibraryBackgroundMenu
            hasCutItems={cutItems.size > 0}
            onCreateFolder={() => startCreateFolder()}
            onPaste={() => void pasteCutItems()}
            onSelectAll={() => void selectAllItems()}
            onSortChange={(sortOption) =>
              updatePreferences((current) => ({ ...current, sortOption }))
            }
            onViewModeChange={(viewMode) =>
              updatePreferences((current) => ({ ...current, viewMode }))
            }
          />
        </Menu>
      </Stack>

      <LibraryItemDetailsDrawer
        item={detailsItem}
        fallbackPathLabel={pathLabel}
        onClose={() => setDetailsItem(null)}
      />

      <LibraryMoveDialog
        key={currentUserId ?? "anonymous"}
        userId={currentUserId ?? null}
        item={moveItem}
        itemCount={moveSelectionCount}
        sourcePath={
          moveItem?.path?.length
            ? moveItem.path.map((segment) => segment.name).join(" / ")
            : pathLabel
        }
        nodes={moveTreeQuery.data ?? []}
        capabilities={capabilitiesQuery.data}
        isLoading={moveTreeQuery.isLoading || capabilitiesQuery.isLoading}
        hasError={moveTreeQuery.isError || capabilitiesQuery.isError}
        selectedFolderId={targetParentId}
        destinationFolderName={destinationFolderName}
        isDestinationFolderEditorOpen={showDestinationFolderEditor}
        isCreatePending={createFolderMutation.isPending}
        isMovePending={moveLibraryItemMutation.isPending || batchMoveMutation.isPending}
        onSubmit={submitMoveItem}
        onClose={closeMoveDialog}
        onRetry={() => {
          void moveTreeQuery.refetch();
          void capabilitiesQuery.refetch();
        }}
        onSelectFolder={selectDestinationFolder}
        onDestinationFolderNameChange={setDestinationFolderName}
        onCreateDestinationFolder={createDestinationFolder}
        onOpenDestinationFolderEditor={openDestinationFolderEditor}
      />
    </Group>
  );
}
