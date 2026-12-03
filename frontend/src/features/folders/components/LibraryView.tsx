"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Drawer,
  Group,
  Menu,
  Skeleton,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useRouter } from "next/navigation";
import { FiRefreshCw } from "react-icons/fi";
import type {
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { ApiError } from "@/core/http/ApiError";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { useToastStore } from "@/store/useToastStore";
import { LibrarySidebar } from "./LibrarySidebar";
import { useBatchMoveItems, useBatchTrashItems, useRestoreLibraryItem } from "../query/useFolders";
import {
  useCreateLibraryFolder,
  useLibraryContents,
  useLibraryCapabilities,
  useLibraryFolderPath,
  useLibraryFolderTree,
  useMoveLibraryFolder,
  useRenameLibraryFolder,
} from "../query/useLibraryBrowse";
import { getLibraryContents } from "../api/libraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useFolderUndo } from "../hooks/useFolderUndo";
import { useLibrarySelection } from "../hooks/useLibrarySelection";
import { useLibrarySelectionShortcuts } from "../hooks/useLibrarySelectionShortcuts";
import { LibraryMoveDialog } from "./LibraryMoveDialog";
import { LibraryItemCollection, type LibraryFolderEditorState } from "./LibraryItemCollection";
import { LibraryViewToolbar } from "./LibraryViewToolbar";
import { librarySortOptions, useLibraryPreferences } from "../hooks/useLibraryPreferences";
import type { LibrarySortOption } from "../utils/libraryBrowse";
import {
  filterAndSortLibraryItems,
  getServerSort,
  validateFolderName,
} from "../utils/libraryBrowse";
import { getLibraryItemNavigationIndex } from "../utils/libraryItemNavigation";

interface LibraryViewProps {
  folderId: string | null;
}

function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

const LIBRARY_GRID_COLUMN_MIN_WIDTH = 160;
const LIBRARY_GRID_GAP = 16;

export function LibraryView({ folderId }: LibraryViewProps) {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser();
  const registerUndo = useFolderUndo(currentUserQuery.data?.user.id ?? null);
  const isMobile = useMediaQuery("(max-width: 48em)");
  const { preferences, updatePreferences, lastFolderKey } = useLibraryPreferences(
    currentUserQuery.data?.user.id,
  );
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearchValue, setDebouncedSearchValue] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [folderEditor, setFolderEditor] = useState<LibraryFolderEditorState | null>(null);
  const [folderCreationParentId, setFolderCreationParentId] = useState<string | null>(null);
  const [moveItem, setMoveItem] = useState<LibraryBrowseItem | null>(null);
  const [cutItems, setCutItems] = useState<Map<string, LibraryBrowseItem>>(new Map());
  const [backgroundMenuOpened, setBackgroundMenuOpened] = useState(false);
  const [moveSelectionCount, setMoveSelectionCount] = useState(1);
  const [mutationName, setMutationName] = useState("");
  const [targetParentId, setTargetParentId] = useState<string | null>(null);
  const [moveIdempotencyKey, setMoveIdempotencyKey] = useState("");
  const [destinationFolderName, setDestinationFolderName] = useState("Untitled Folder");
  const [showDestinationFolderEditor, setShowDestinationFolderEditor] = useState(false);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [focusAnnouncement, setFocusAnnouncement] = useState("");
  const resizeStart = useRef<{ pointerX: number; width: number } | null>(null);
  const libraryItemRefs = useRef(new Map<string, HTMLButtonElement>());
  const virtualFocusItemRef = useRef<((itemId: string) => void) | null>(null);
  const libraryCollectionRef = useRef<HTMLElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const libraryHeadingRef = useRef<HTMLElement | null>(null);
  const previousVisibleItemsRef = useRef<LibraryBrowseItem[]>([]);
  const restoreItemFocusRef = useRef<string | null>(null);
  const restoredInitialFolder = useRef(false);
  const currentUserId = currentUserQuery.data?.user.id ?? null;
  const serverSort = getServerSort(preferences.sortOption);
  const pathQuery = useLibraryFolderPath(folderId, currentUserId);
  const moveTreeQuery = useLibraryFolderTree(undefined, 2, moveItem !== null, currentUserId);
  const capabilitiesQuery = useLibraryCapabilities(currentUserId);
  const contentsQuery = useLibraryContents(
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
    currentUserId,
  );
  const createFolderMutation = useCreateLibraryFolder();
  const renameFolderMutation = useRenameLibraryFolder();
  const moveLibraryItemMutation = useMoveLibraryFolder();
  const batchMoveMutation = useBatchMoveItems();
  const batchTrashMutation = useBatchTrashItems();
  const restoreLibraryItemMutation = useRestoreLibraryItem();
  const showErrorToast = useToastStore((state) => state.error);

  const navigateToFolder = (targetFolderId: string | null) => {
    setMobileSidebarOpen(false);
    router.push(
      targetFolderId ? `/library/folders/${encodeURIComponent(targetFolderId)}` : "/library",
    );
  };

  const openItem = (item: LibraryBrowseItem) => {
    if (item.item_type === "folder") {
      navigateToFolder(item.id);
      return;
    }
    router.push(`/videos/${encodeURIComponent(item.id)}`);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearchValue(searchValue), 200);
    return () => window.clearTimeout(timeoutId);
  }, [searchValue]);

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

  useEffect(() => {
    const handleLibraryShortcut = (event: KeyboardEvent) => {
      const eventTarget = event.target;
      const isEditingText =
        eventTarget instanceof HTMLElement &&
        (eventTarget.isContentEditable ||
          eventTarget.matches("input, textarea, select, [role='textbox']"));
      if (
        isEditingText ||
        !(event.metaKey || event.ctrlKey) ||
        !event.shiftKey ||
        event.key.toLocaleLowerCase() !== "n"
      ) {
        return;
      }
      event.preventDefault();
      setMutationName("Untitled Folder");
      setFolderCreationParentId(folderId ?? pathQuery.data?.[0]?.id ?? null);
      setFolderEditor({
        kind: "create",
        error: null,
        idempotencyKey: window.crypto.randomUUID(),
      });
    };
    window.addEventListener("keydown", handleLibraryShortcut);
    return () => window.removeEventListener("keydown", handleLibraryShortcut);
  }, [folderId, pathQuery.data]);

  useEffect(() => {
    if (!isResizingSidebar) return;
    const handlePointerMove = (event: PointerEvent) => {
      if (!resizeStart.current) return;
      setSidebarWidth(
        Math.min(
          360,
          Math.max(200, resizeStart.current.width + event.clientX - resizeStart.current.pointerX),
        ),
      );
    };
    const handlePointerUp = () => {
      setIsResizingSidebar(false);
      resizeStart.current = null;
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isResizingSidebar]);

  const currentPath = useMemo(() => pathQuery.data ?? [], [pathQuery.data]);
  const breadcrumbs = currentPath.length
    ? [
        { id: null, name: currentPath[0].name },
        ...currentPath.slice(1).map((folder) => ({ id: folder.id, name: folder.name })),
      ]
    : [{ id: null, name: "My Library" }];
  const visibleBreadcrumbs =
    breadcrumbs.length > 4
      ? [breadcrumbs[0], { id: "__collapsed", name: "..." }, ...breadcrumbs.slice(-2)]
      : breadcrumbs;
  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name ?? "Folders";
  const loadedItems = useMemo(
    () => contentsQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [contentsQuery.data],
  );
  const visibleItems = useMemo(
    () =>
      filterAndSortLibraryItems(
        loadedItems,
        debouncedSearchValue,
        preferences.sortOption,
        preferences.foldersFirst,
      ),
    [debouncedSearchValue, loadedItems, preferences.foldersFirst, preferences.sortOption],
  );
  const pendingFolder = useMemo<LibraryBrowseItem | null>(() => {
    if (folderEditor?.kind !== "create") return null;
    const now = new Date().toISOString();
    return {
      id: "__creating_folder__",
      item_type: "folder",
      name: mutationName,
      folder_id: currentPath.at(-1)?.id ?? null,
      version: 0,
      created_at: now,
      updated_at: now,
    };
  }, [currentPath, folderEditor, mutationName]);
  const visibleItemsWithPendingFolder = useMemo(
    () => (pendingFolder ? [pendingFolder, ...visibleItems] : visibleItems),
    [pendingFolder, visibleItems],
  );
  const activeFocusedItemId = visibleItemsWithPendingFolder.some(
    (item) => item.id === focusedItemId,
  )
    ? focusedItemId
    : (visibleItemsWithPendingFolder[0]?.id ?? null);
  const totalItems = contentsQuery.data?.pages[0]?.meta.totalEstimate ?? 0;
  const { fetchNextPage, hasNextPage } = contentsQuery;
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
  const selectedItems = loadedItems.filter((item) => selectedItemIds.has(item.id));
  const isNotFoundState = isNotFound(pathQuery.error) || isNotFound(contentsQuery.error);

  const selectAllItems = useCallback(async () => {
    let allLoadedItems = loadedItems;
    let hasMoreItems = hasNextPage;
    let matchingItems = filterAndSortLibraryItems(
      allLoadedItems,
      debouncedSearchValue,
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
        debouncedSearchValue,
        preferences.sortOption,
        preferences.foldersFirst,
      );
    }
    const cappedItems = matchingItems.slice(0, 100);
    setSelectedItemIds(new Set(cappedItems.map((item) => item.id)));
    setSelectionAnchorId(cappedItems[0]?.id ?? null);
  }, [
    debouncedSearchValue,
    fetchNextPage,
    hasNextPage,
    loadedItems,
    preferences.foldersFirst,
    preferences.sortOption,
    setSelectedItemIds,
    setSelectionAnchorId,
    showErrorToast,
  ]);

  const cutSelectedItems = (itemsToCut = selectedItems) => {
    setCutItems(new Map(itemsToCut.map((item) => [item.id, item])));
  };

  const pasteCutItems = async () => {
    if (cutItems.size === 0) return;
    const itemsToPaste = [...cutItems.values()];
    const originalParentId = itemsToPaste[0]?.folder_id ?? null;
    try {
      const movedItems = await batchMoveMutation.mutateAsync({
        items: [...cutItems.values()].map((item) => ({
          type: item.item_type,
          id: item.id,
          version: item.version,
        })),
        targetParentId: folderId,
      });
      setCutItems(new Map());
      clearSelection();
      registerUndo(`${itemsToPaste.length} items moved`, async () => {
        await batchMoveMutation.mutateAsync({
          items: movedItems.data.map((item) => ({
            type: item.item_type,
            id: item.id,
            version: item.version,
          })),
          targetParentId: originalParentId,
        });
      });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Couldn't paste cut items.");
    }
  };

  const focusLibraryItem = useCallback((itemId: string) => {
    setFocusedItemId(itemId);
    const itemElement = libraryItemRefs.current.get(itemId);
    if (itemElement) itemElement.focus();
    else virtualFocusItemRef.current?.(itemId);
  }, []);

  const registerVirtualFocus = useCallback((focusItem: ((itemId: string) => void) | null) => {
    virtualFocusItemRef.current = focusItem;
  }, []);

  const handleLibraryItemKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    item: LibraryBrowseItem,
  ) => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      const itemBounds = event.currentTarget.getBoundingClientRect();
      event.currentTarget.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: itemBounds.left + itemBounds.width / 2,
          clientY: itemBounds.top + itemBounds.height / 2,
        }),
      );
      return;
    }
    if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      openItem(item);
      return;
    }
    if (event.key === "F2" && item.item_type === "folder") {
      event.preventDefault();
      restoreItemFocusRef.current = item.id;
      setMutationName(item.name);
      setFolderEditor({ kind: "rename", item, error: null });
      return;
    }

    const itemIndex = visibleItemsWithPendingFolder.findIndex(
      (visibleItem) => visibleItem.id === item.id,
    );
    if (itemIndex < 0) return;

    const currentRect = libraryItemRefs.current.get(item.id)?.getBoundingClientRect();
    const viewportHeight = libraryCollectionRef.current?.clientHeight ?? 0;
    const collectionWidth =
      libraryCollectionRef.current
        ?.querySelector<HTMLElement>("[data-library-item-collection]")
        ?.getBoundingClientRect().width ?? 0;
    const columns =
      preferences.viewMode === "grid" && collectionWidth > 0
        ? Math.max(
            1,
            Math.floor(
              (collectionWidth + LIBRARY_GRID_GAP) /
                (LIBRARY_GRID_COLUMN_MIN_WIDTH + LIBRARY_GRID_GAP),
            ),
          )
        : 1;
    const rowsPerPage =
      currentRect && viewportHeight > 0
        ? Math.max(1, Math.floor(viewportHeight / currentRect.height))
        : 1;
    const targetIndex = getLibraryItemNavigationIndex(
      visibleItemsWithPendingFolder.length,
      itemIndex,
      event.key,
      preferences.viewMode,
      columns,
      rowsPerPage,
    );
    if (targetIndex === null) return;

    event.preventDefault();
    const targetItem = visibleItemsWithPendingFolder[targetIndex];
    if (targetItem) focusLibraryItem(targetItem.id);
  };

  useEffect(() => {
    const previousItems = previousVisibleItemsRef.current;
    if (focusedItemId && !visibleItemsWithPendingFolder.some((item) => item.id === focusedItemId)) {
      const previousIndex = previousItems.findIndex((item) => item.id === focusedItemId);
      const fallbackItem =
        previousIndex < 0 || visibleItemsWithPendingFolder.length === 0
          ? null
          : visibleItemsWithPendingFolder[
              Math.min(previousIndex, visibleItemsWithPendingFolder.length - 1)
            ];
      setFocusedItemId(fallbackItem?.id ?? null);
      setFocusAnnouncement(
        fallbackItem
          ? `Focused ${fallbackItem.item_type === "folder" ? "folder" : "media"} ${fallbackItem.name}`
          : `${currentFolderName}. No items.`,
      );
      window.requestAnimationFrame(() => {
        if (fallbackItem) {
          focusLibraryItem(fallbackItem.id);
        } else {
          libraryHeadingRef.current?.focus();
        }
      });
    }
    previousVisibleItemsRef.current = visibleItemsWithPendingFolder;
  }, [currentFolderName, focusLibraryItem, focusedItemId, visibleItemsWithPendingFolder]);

  useEffect(() => {
    if (folderEditor || !restoreItemFocusRef.current) return;
    const itemId = restoreItemFocusRef.current;
    restoreItemFocusRef.current = null;
    window.requestAnimationFrame(() => focusLibraryItem(itemId));
  }, [focusLibraryItem, folderEditor, visibleItemsWithPendingFolder]);

  useEffect(() => {
    if (folderId && isNotFoundState) window.localStorage.removeItem(lastFolderKey);
  }, [folderId, isNotFoundState, lastFolderKey]);

  const startSidebarResize = (event: ReactPointerEvent) => {
    event.preventDefault();
    resizeStart.current = { pointerX: event.clientX, width: sidebarWidth };
    setIsResizingSidebar(true);
  };

  const retryFolder = () => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
  };

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    const scrollElement = libraryCollectionRef.current;
    if (
      !sentinel ||
      !scrollElement ||
      !hasNextPage ||
      contentsQuery.isFetchingNextPage ||
      pathQuery.isError ||
      contentsQuery.isError ||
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
    fetchNextPage,
    hasNextPage,
    contentsQuery.isFetchingNextPage,
    contentsQuery.isError,
    pathQuery.isError,
  ]);

  const startCreateFolder = (parentId = currentPath.at(-1)?.id ?? null) => {
    setMutationName("Untitled Folder");
    setFolderCreationParentId(parentId);
    setFolderEditor({
      kind: "create",
      error: null,
      idempotencyKey: window.crypto.randomUUID(),
    });
  };

  const cancelFolderEditor = () => {
    setFolderEditor(null);
    setMutationName("");
    setFolderCreationParentId(null);
  };

  const updateFolderName = (name: string) => {
    setMutationName(name);
    setFolderEditor((currentEditor) =>
      currentEditor ? { ...currentEditor, error: null } : currentEditor,
    );
  };

  const submitCreateFolder = () => {
    const name = mutationName.trim();
    const validationError = validateFolderName(name, capabilitiesQuery.data?.maxNameLength);
    if (validationError) {
      setFolderEditor({
        kind: "create",
        error: validationError,
        idempotencyKey:
          folderEditor?.kind === "create"
            ? folderEditor.idempotencyKey
            : window.crypto.randomUUID(),
      });
      return;
    }
    if (folderEditor?.kind !== "create") return;
    createFolderMutation.mutate(
      {
        parentId: folderCreationParentId,
        name,
        idempotencyKey: folderEditor.idempotencyKey,
      },
      {
        onSuccess: (folder) => {
          cancelFolderEditor();
          registerUndo("Folder created", async () => {
            const contents = await getLibraryContents(folder.id, {
              sort: "name",
              direction: "asc",
            });
            if (contents.data.length > 0 || contents.meta.nextCursor) {
              throw new Error("This folder is no longer empty; it can't be undone.");
            }
            await batchTrashMutation.mutateAsync([
              { type: "folder", id: folder.id, version: folder.version },
            ]);
          });
        },
        onError: (error) => {
          setFolderEditor({
            kind: "create",
            error: error.message || "Couldn't create folder.",
            idempotencyKey: folderEditor.idempotencyKey,
          });
        },
      },
    );
  };

  const submitRenameFolder = () => {
    if (folderEditor?.kind !== "rename") return;
    const { item } = folderEditor;
    const name = mutationName.trim();
    const validationError = validateFolderName(name, capabilitiesQuery.data?.maxNameLength);
    if (validationError) {
      setFolderEditor({ ...folderEditor, error: validationError });
      return;
    }
    if (name === item.name) {
      cancelFolderEditor();
      return;
    }
    renameFolderMutation.mutate(
      { folderId: item.id, name, version: item.version },
      {
        onSuccess: (renamedFolder) => {
          cancelFolderEditor();
          registerUndo("Folder renamed", async () => {
            await renameFolderMutation.mutateAsync({
              folderId: item.id,
              name: item.name,
              version: renamedFolder.version,
            });
          });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
            cancelFolderEditor();
            void pathQuery.refetch();
            void contentsQuery.refetch();
            showErrorToast("Folder changed. Reloaded the latest version.");
            return;
          }
          setFolderEditor({
            ...folderEditor,
            error: error.message || "Couldn't rename folder.",
          });
        },
      },
    );
  };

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

  const trashSelectedItems = async () => {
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
  };

  useLibrarySelectionShortcuts({
    selectedItems,
    hasCutItems: cutItems.size > 0,
    onTrashSelected: trashSelectedItems,
    onCutSelected: cutSelectedItems,
    onPaste: pasteCutItems,
  });

  const submitMoveItem = (event: FormEvent) => {
    event.preventDefault();
    if (!moveItem || !targetParentId) return;
    if (selectedItems.length > 1) {
      const originalParentId = selectedItems[0]?.folder_id ?? null;
      batchMoveMutation.mutate(
        {
          items: selectedItems.map((item) => ({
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
            registerUndo(`${selectedItems.length} items moved`, async () => {
              await batchMoveMutation.mutateAsync({
                items: movedItems.data.map((item) => ({
                  type: item.item_type,
                  id: item.id,
                  version: item.version,
                })),
                targetParentId: originalParentId,
              });
            });
          },
          onError: (error) => showErrorToast(error.message || "Couldn't move the selected items."),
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
  };

  const createDestinationFolder = () => {
    const rootId = moveTreeQuery.data?.find((node) => node.parentId === null)?.id;
    const parentId = targetParentId ?? rootId;
    const validationError = validateFolderName(
      destinationFolderName,
      capabilitiesQuery.data?.maxNameLength,
    );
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
          void moveTreeQuery.refetch();
        },
        onError: (error) => showErrorToast(error.message || "Couldn't create destination folder."),
      },
    );
  };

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
        trashLibraryItem(focusedItem);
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
        return;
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

  const notFound = isNotFoundState;
  const isLoadingContent = pathQuery.isLoading || contentsQuery.isLoading;
  const hasContentError = pathQuery.isError || contentsQuery.isError;
  const renderItemContextMenu = (item: LibraryBrowseItem) => {
    const contextItems = selectedItemIds.has(item.id) ? selectedItems : [item];
    if (contextItems.length > 1) {
      return (
        <>
          <Menu.Item onClick={() => openMoveDialog(contextItems[0]!)}>
            Move {contextItems.length} items to...
          </Menu.Item>
          <Menu.Item onClick={() => cutSelectedItems(contextItems)}>
            Cut {contextItems.length} items
          </Menu.Item>
          <Menu.Item color="red" onClick={() => void trashSelectedItems()}>
            Move {contextItems.length} items to Trash
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item disabled title="Rename is available for one folder at a time.">
            Rename
          </Menu.Item>
          <Menu.Item
            onClick={() => {
              clearSelection();
            }}
          >
            Clear selection
          </Menu.Item>
        </>
      );
    }

    return (
      <>
        <Menu.Item onClick={() => openItem(item)}>
          {item.item_type === "folder" ? "Open" : "Play"}
        </Menu.Item>
        {item.item_type === "folder" && (
          <Menu.Item
            onClick={() => {
              restoreItemFocusRef.current = item.id;
              setMutationName(item.name);
              setFolderEditor({ kind: "rename", item, error: null });
            }}
          >
            Rename
          </Menu.Item>
        )}
        <Menu.Item onClick={() => openMoveDialog(item)}>Move to...</Menu.Item>
        <Menu.Item onClick={() => cutSelectedItems([item])}>Cut</Menu.Item>
        <Menu.Item color="red" onClick={() => void trashLibraryItem(item)}>
          Move to Trash
        </Menu.Item>
      </>
    );
  };

  const sidebar = (
    <LibrarySidebar
      key={`${currentUserId ?? "anonymous"}:${folderId ?? "library-root"}`}
      userId={currentUserId}
      currentFolderId={folderId}
      currentPathIds={currentPath.map((folder) => folder.id)}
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
  );

  return (
    <Group gap={0} align="stretch" h="100%" wrap="nowrap" style={{ minHeight: 0 }}>
      {!isMobile && (
        <>
          <Box
            component="aside"
            aria-label="Library folders"
            style={{ width: sidebarWidth, minWidth: 200, maxWidth: 360, flex: "0 0 auto" }}
          >
            {sidebar}
          </Box>
          <UnstyledButton
            aria-label="Resize folder sidebar"
            role="separator"
            aria-orientation="vertical"
            aria-valuemin={200}
            aria-valuemax={360}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            onPointerDown={startSidebarResize}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                setSidebarWidth((width) => Math.max(200, width - 10));
              }
              if (event.key === "ArrowRight") {
                setSidebarWidth((width) => Math.min(360, width + 10));
              }
            }}
            style={{
              width: 5,
              height: "100%",
              cursor: "col-resize",
              background: isResizingSidebar
                ? "var(--mantine-color-blue-5)"
                : "var(--mantine-color-default-border)",
            }}
          />
        </>
      )}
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
          preferences={preferences}
          onNavigate={navigateToFolder}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onToggleSelectionMode={toggleSelectionMode}
          onStartCreateFolder={startCreateFolder}
          onSearchChange={setSearchValue}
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
                  {currentFolderName}
                </Box>
                <Text size="sm" c="dimmed">
                  {totalItems} {totalItems === 1 ? "item" : "items"}
                </Text>
                {contentsQuery.isFetchingNextPage && (
                  <Text size="xs" c="dimmed">
                    Loading more...
                  </Text>
                )}
              </Group>
              {selectedItemIds.size > 0 && (
                <Group
                  px="sm"
                  py="xs"
                  mb="sm"
                  wrap="wrap"
                  justify="space-between"
                  onClick={(event) => event.stopPropagation()}
                  style={{
                    position: isMobile ? "sticky" : undefined,
                    bottom: isMobile ? 0 : undefined,
                    zIndex: isMobile ? 2 : undefined,
                    background: "var(--mantine-color-body)",
                    border: "1px solid var(--mantine-color-default-border)",
                    borderRadius: 6,
                  }}
                >
                  <Stack gap={0}>
                    <Text size="sm" fw={600}>
                      {selectedItemIds.size} selected
                    </Text>
                    {totalItems > 100 && selectedItemIds.size === 100 && (
                      <Text size="xs" c="dimmed">
                        Selected 100 of {totalItems}. Batch actions are limited to 100 items.
                      </Text>
                    )}
                  </Stack>
                  <Group gap="xs" wrap="wrap">
                    <Button
                      variant="light"
                      h={44}
                      disabled={selectedItems.length === 0}
                      onClick={() => {
                        const firstSelected = selectedItems[0];
                        if (firstSelected) openMoveDialog(firstSelected);
                      }}
                    >
                      Move to...
                    </Button>
                    <Button
                      color="red"
                      variant="light"
                      h={44}
                      disabled={selectedItems.length === 0}
                      onClick={() => void trashSelectedItems()}
                    >
                      Move to Trash
                    </Button>
                    <Button
                      variant="subtle"
                      h={44}
                      onClick={() => {
                        clearSelection();
                        setIsSelectionMode(false);
                      }}
                    >
                      {isMobile ? "Cancel" : "Clear selection"}
                    </Button>
                  </Group>
                </Group>
              )}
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
              {notFound ? (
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
                  <Text fw={600}>
                    {debouncedSearchValue ? "No matching items" : "This folder is empty"}
                  </Text>
                  {!debouncedSearchValue && (
                    <Text size="sm" c="dimmed">
                      Items in this folder will appear here.
                    </Text>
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
                  folderEditor={folderEditor}
                  mutationName={mutationName}
                  maxNameLength={capabilitiesQuery.data?.maxNameLength ?? 255}
                  isCreatePending={createFolderMutation.isPending}
                  isRenamePending={renameFolderMutation.isPending}
                  onSetItemRef={(itemId, element) => {
                    if (element) libraryItemRefs.current.set(itemId, element);
                    else libraryItemRefs.current.delete(itemId);
                  }}
                  onRegisterVirtualFocus={registerVirtualFocus}
                  onFocusItem={(item) => {
                    setFocusedItemId(item.id);
                    setFocusAnnouncement(
                      `Selected ${item.item_type === "folder" ? "folder" : "media"} ${item.name}`,
                    );
                  }}
                  onItemKeyDown={handleLibraryItemKeyDown}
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
                    restoreItemFocusRef.current = item.id;
                    setMutationName(item.name);
                    setFolderEditor({ kind: "rename", item, error: null });
                  }}
                  onMove={openMoveDialog}
                  onTrash={trashLibraryItem}
                />
              )}

              {contentsQuery.hasNextPage && !hasContentError && (
                <Box ref={loadMoreRef} py="md">
                  <Group justify="center">
                    <Button
                      variant="light"
                      loading={contentsQuery.isFetchingNextPage}
                      onClick={() => void contentsQuery.fetchNextPage()}
                    >
                      Load more
                    </Button>
                  </Group>
                </Box>
              )}
            </Box>
          </Menu.ContextMenu>
          <Menu.Dropdown styles={{ dropdown: { maxHeight: 320, overflowY: "auto" } }}>
            <Menu.Item onClick={() => startCreateFolder()}>New Folder</Menu.Item>
            {cutItems.size > 0 && <Menu.Item onClick={() => void pasteCutItems()}>Paste</Menu.Item>}
            <Menu.Item onClick={selectAllItems}>Select All</Menu.Item>
            <Menu.Divider />
            <Menu.Label>Sort by</Menu.Label>
            {librarySortOptions.map((option) => (
              <Menu.Item
                key={option.value}
                disabled={option.disabled}
                title={
                  option.disabled
                    ? "Size is unavailable because the library API does not return media sizes."
                    : undefined
                }
                onClick={() => {
                  if (option.disabled) return;
                  updatePreferences((current) => ({
                    ...current,
                    sortOption: option.value as LibrarySortOption,
                  }));
                }}
              >
                {option.label}
              </Menu.Item>
            ))}
            <Menu.Divider />
            <Menu.Label>View as</Menu.Label>
            <Menu.Item
              onClick={() => updatePreferences((current) => ({ ...current, viewMode: "grid" }))}
            >
              Grid
            </Menu.Item>
            <Menu.Item
              onClick={() => updatePreferences((current) => ({ ...current, viewMode: "list" }))}
            >
              List
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Stack>

      <Drawer
        opened={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        title="Folders"
        position="left"
        size={280}
      >
        {sidebar}
      </Drawer>
      <LibraryMoveDialog
        key={currentUserId ?? "anonymous"}
        userId={currentUserId}
        item={moveItem}
        itemCount={moveSelectionCount}
        sourcePath={currentPath.map((folder) => folder.name).join(" / ") || "My Library"}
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
        onClose={() => setMoveItem(null)}
        onRetry={() => {
          void moveTreeQuery.refetch();
          void capabilitiesQuery.refetch();
        }}
        onSelectFolder={(selectedFolderId) => {
          setTargetParentId(selectedFolderId);
          setMoveIdempotencyKey(window.crypto.randomUUID());
        }}
        onDestinationFolderNameChange={setDestinationFolderName}
        onCreateDestinationFolder={createDestinationFolder}
        onOpenDestinationFolderEditor={() => setShowDestinationFolderEditor(true)}
      />
    </Group>
  );
}
