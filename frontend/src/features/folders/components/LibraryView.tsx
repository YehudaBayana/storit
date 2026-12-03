"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ActionIcon,
  Box,
  Button,
  Drawer,
  Group,
  Modal,
  Select,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useRouter } from "next/navigation";
import { FiChevronRight, FiFolderPlus, FiGrid, FiList, FiMenu, FiRefreshCw } from "react-icons/fi";
import type { FormEvent, PointerEvent as ReactPointerEvent } from "react";
import { ApiError } from "@/core/http/ApiError";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { toastDurationMs, useToastStore } from "@/store/useToastStore";
import { LibrarySidebar } from "./LibrarySidebar";
import { LibraryItemCard } from "./LibraryItemCard";
import { useBatchTrashItems } from "../query/useFolders";
import {
  useCreateLibraryFolder,
  useLibraryContents,
  useLibraryCapabilities,
  useLibraryFolderPath,
  useLibraryFolderTree,
  useMoveLibraryFolder,
  useRenameLibraryFolder,
} from "../query/useLibraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { LibraryMoveDestinationTree } from "./LibraryMoveDestinationTree";
import {
  filterAndSortLibraryItems,
  getServerSort,
  validateFolderName,
  type LibrarySortOption,
  type LibraryViewMode,
} from "../utils/libraryBrowse";

interface LibraryViewProps {
  folderId: string | null;
}

interface LibraryPreferences {
  viewMode: LibraryViewMode;
  sortOption: LibrarySortOption;
  foldersFirst: boolean;
}

type FolderEditorState =
  | { kind: "create"; error: string | null; idempotencyKey: string }
  | { kind: "rename"; item: LibraryBrowseItem; error: string | null };

interface MoveUndoEntry {
  item: LibraryBrowseItem;
  originalParentId: string | null;
  versionAfterMove: number;
  expiresAt: number;
}

const defaultPreferences: LibraryPreferences = {
  viewMode: "grid",
  sortOption: "name-asc",
  foldersFirst: true,
};

const sortOptions = [
  { value: "name-asc", label: "Name (A-Z)" },
  { value: "name-desc", label: "Name (Z-A)" },
  { value: "modified-newest", label: "Modified (newest)" },
  { value: "modified-oldest", label: "Modified (oldest)" },
  { value: "created-newest", label: "Created (newest)" },
  { value: "created-oldest", label: "Created (oldest)" },
  { value: "size-largest", label: "Size (largest; unavailable)", disabled: true },
  { value: "size-smallest", label: "Size (smallest; unavailable)", disabled: true },
];
const preferenceStorageEvent = "storit-library-preferences-change";

function subscribeToLibraryPreferences(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(preferenceStorageEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(preferenceStorageEvent, onStoreChange);
  };
}

function getServerPreferenceSnapshot() {
  return null;
}

function isLibraryPreferences(value: unknown): value is LibraryPreferences {
  if (!value || typeof value !== "object") return false;
  const preferences = value as Partial<LibraryPreferences>;
  return (
    (preferences.viewMode === "grid" || preferences.viewMode === "list") &&
    sortOptions.some((option) => option.value === preferences.sortOption) &&
    typeof preferences.foldersFirst === "boolean"
  );
}

function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

export function LibraryView({ folderId }: LibraryViewProps) {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser();
  const isMobile = useMediaQuery("(max-width: 48em)");
  const preferenceKey = `storit-library-preferences:${currentUserQuery.data?.user.id ?? "default"}`;
  const lastFolderKey = `storit-library-last-folder:${currentUserQuery.data?.user.id ?? "default"}`;
  const getPreferenceSnapshot = useCallback(() => {
    return window.localStorage.getItem(preferenceKey);
  }, [preferenceKey]);
  const storedPreferences = useSyncExternalStore(
    subscribeToLibraryPreferences,
    getPreferenceSnapshot,
    getServerPreferenceSnapshot,
  );
  const preferences = useMemo(() => {
    if (!storedPreferences) return defaultPreferences;
    try {
      const parsedPreferences: unknown = JSON.parse(storedPreferences);
      return isLibraryPreferences(parsedPreferences) ? parsedPreferences : defaultPreferences;
    } catch {
      return defaultPreferences;
    }
  }, [storedPreferences]);
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearchValue, setDebouncedSearchValue] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [folderEditor, setFolderEditor] = useState<FolderEditorState | null>(null);
  const [moveItem, setMoveItem] = useState<LibraryBrowseItem | null>(null);
  const [mutationName, setMutationName] = useState("");
  const [targetParentId, setTargetParentId] = useState<string | null>(null);
  const [moveIdempotencyKey, setMoveIdempotencyKey] = useState("");
  const [destinationFolderName, setDestinationFolderName] = useState("Untitled Folder");
  const [showDestinationFolderEditor, setShowDestinationFolderEditor] = useState(false);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const undoStack = useRef<MoveUndoEntry[]>([]);
  const resizeStart = useRef<{ pointerX: number; width: number } | null>(null);
  const restoredInitialFolder = useRef(false);
  const serverSort = getServerSort(preferences.sortOption);
  const pathQuery = useLibraryFolderPath(folderId);
  const moveTreeQuery = useLibraryFolderTree(undefined, 2, moveItem !== null);
  const capabilitiesQuery = useLibraryCapabilities();
  const contentsQuery = useLibraryContents(
    folderId ?? "root",
    serverSort.sort,
    serverSort.direction,
  );
  const createFolderMutation = useCreateLibraryFolder();
  const renameFolderMutation = useRenameLibraryFolder();
  const moveLibraryItemMutation = useMoveLibraryFolder();
  const batchTrashMutation = useBatchTrashItems();
  const showSuccessToast = useToastStore((state) => state.success);
  const showErrorToast = useToastStore((state) => state.error);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearchValue(searchValue), 200);
    return () => window.clearTimeout(timeoutId);
  }, [searchValue]);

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
      setFolderEditor({
        kind: "create",
        error: null,
        idempotencyKey: window.crypto.randomUUID(),
      });
    };
    window.addEventListener("keydown", handleLibraryShortcut);
    return () => window.removeEventListener("keydown", handleLibraryShortcut);
  }, []);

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
  const totalItems = contentsQuery.data?.pages[0]?.meta.totalEstimate ?? 0;
  const isNotFoundState = isNotFound(pathQuery.error) || isNotFound(contentsQuery.error);

  useEffect(() => {
    if (folderId && isNotFoundState) window.localStorage.removeItem(lastFolderKey);
  }, [folderId, isNotFoundState, lastFolderKey]);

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

  const updatePreferences = (update: (current: LibraryPreferences) => LibraryPreferences) => {
    const updatedPreferences = update(preferences);
    window.localStorage.setItem(preferenceKey, JSON.stringify(updatedPreferences));
    window.dispatchEvent(new Event(preferenceStorageEvent));
  };

  const startSidebarResize = (event: ReactPointerEvent) => {
    event.preventDefault();
    resizeStart.current = { pointerX: event.clientX, width: sidebarWidth };
    setIsResizingSidebar(true);
  };

  const retryFolder = () => {
    void pathQuery.refetch();
    void contentsQuery.refetch();
  };

  const startCreateFolder = () => {
    setMutationName("Untitled Folder");
    setFolderEditor({
      kind: "create",
      error: null,
      idempotencyKey: window.crypto.randomUUID(),
    });
  };

  const cancelFolderEditor = () => {
    setFolderEditor(null);
    setMutationName("");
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
        parentId: currentPath.at(-1)?.id ?? null,
        name,
        idempotencyKey: folderEditor.idempotencyKey,
      },
      {
        onSuccess: () => {
          cancelFolderEditor();
          showSuccessToast("Folder created");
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
        onSuccess: () => {
          cancelFolderEditor();
          showSuccessToast("Folder renamed");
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

  const openMoveDialog = useCallback((item: LibraryBrowseItem) => {
    setTargetParentId(null);
    setMoveIdempotencyKey(window.crypto.randomUUID());
    setShowDestinationFolderEditor(false);
    setMoveItem(item);
  }, []);

  const trashLibraryItem = useCallback(
    (item: LibraryBrowseItem) => {
      batchTrashMutation.mutate([{ type: item.item_type, id: item.id, version: item.version }], {
        onSuccess: () => showSuccessToast(`Moved "${item.name}" to Trash`),
        onError: (error) => showErrorToast(error.message || "Couldn't move item to Trash."),
      });
    },
    [batchTrashMutation, showErrorToast, showSuccessToast],
  );

  const undoMove = useCallback(
    async (entry: MoveUndoEntry) => {
      const currentUndoStack = undoStack.current;
      const entryIndex = currentUndoStack.indexOf(entry);
      if (entryIndex < 0) {
        showErrorToast("This move can no longer be undone.");
        return;
      }
      if (entryIndex !== currentUndoStack.length - 1) {
        showErrorToast("Undo newer moves first.");
        return;
      }
      currentUndoStack.pop();
      if (Date.now() > entry.expiresAt) {
        showErrorToast("The move undo window has expired.");
        return;
      }
      if (!entry.originalParentId) {
        showErrorToast("The original folder is unavailable; couldn't undo the move.");
        return;
      }
      try {
        await moveLibraryItemMutation.mutateAsync({
          item: {
            id: entry.item.id,
            item_type: entry.item.item_type,
            version: entry.versionAfterMove,
          },
          targetParentId: entry.originalParentId,
          idempotencyKey: window.crypto.randomUUID(),
        });
        showSuccessToast(`Moved "${entry.item.name}" back`);
      } catch (error) {
        const message =
          error instanceof ApiError && error.status === 404
            ? "The original folder no longer exists; couldn't undo the move."
            : error instanceof Error
              ? error.message
              : "Couldn't undo the move. The item may have changed.";
        showErrorToast(message);
      }
    },
    [moveLibraryItemMutation, showErrorToast, showSuccessToast],
  );

  const submitMoveItem = (event: FormEvent) => {
    event.preventDefault();
    if (!moveItem || !targetParentId) return;
    moveLibraryItemMutation.mutate(
      { item: moveItem, targetParentId, idempotencyKey: moveIdempotencyKey },
      {
        onSuccess: (movedItem) => {
          const undoEntry: MoveUndoEntry = {
            item: moveItem,
            originalParentId: moveItem.folder_id ?? null,
            versionAfterMove: movedItem?.version ?? moveItem.version + 1,
            expiresAt: Date.now() + toastDurationMs,
          };
          undoStack.current = [...undoStack.current, undoEntry].slice(-20);
          setMoveItem(null);
          setTargetParentId(null);
          setMoveIdempotencyKey("");
          showSuccessToast(
            movedItem && movedItem.name !== moveItem.name
              ? `Moved and renamed to ${movedItem.name}`
              : "Item moved",
            { label: "Undo", onClick: () => void undoMove(undoEntry) },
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
      if (!event.shiftKey && (event.key === "Delete" || event.key === "Backspace")) {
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
      if (!event.shiftKey && key === "z") {
        const latestUndo = undoStack.current.at(-1);
        if (!latestUndo) return;
        event.preventDefault();
        void undoMove(latestUndo);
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
    undoMove,
    visibleItemsWithPendingFolder,
  ]);

  const notFound = isNotFoundState;
  const isLoadingContent = pathQuery.isLoading || contentsQuery.isLoading;
  const hasContentError = pathQuery.isError || contentsQuery.isError;
  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name ?? "Folders";

  const sidebar = (
    <LibrarySidebar
      key={folderId ?? "library-root"}
      currentFolderId={folderId}
      currentPathIds={currentPath.map((folder) => folder.id)}
      onNavigate={navigateToFolder}
      onOpenTrash={() => {
        setMobileSidebarOpen(false);
        router.push("/folders?trash=true");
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
      <Stack gap={0} style={{ flex: 1, minWidth: 0, overflow: "auto" }}>
        <Group
          h={56}
          px="md"
          gap="xs"
          wrap="nowrap"
          style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}
        >
          {isMobile && (
            <ActionIcon
              variant="subtle"
              aria-label="Open folder navigation"
              onClick={() => setMobileSidebarOpen(true)}
            >
              <FiMenu size={18} />
            </ActionIcon>
          )}
          {visibleBreadcrumbs.map((breadcrumb, index) => (
            <Group key={breadcrumb.id ?? "root"} gap={4} wrap="nowrap">
              {index > 0 && <FiChevronRight size={13} />}
              {breadcrumb.id === "__collapsed" ? (
                <Text size="sm" c="dimmed" aria-label="Middle folders collapsed">
                  ...
                </Text>
              ) : (
                <UnstyledButton
                  onClick={() => navigateToFolder(breadcrumb.id)}
                  aria-current={index === visibleBreadcrumbs.length - 1 ? "page" : undefined}
                >
                  <Text size="sm" fw={index === visibleBreadcrumbs.length - 1 ? 600 : 400} truncate>
                    {breadcrumb.name}
                  </Text>
                </UnstyledButton>
              )}
            </Group>
          ))}
        </Group>

        <Group px="md" py="sm" gap="sm" wrap="wrap" align="center">
          <Button leftSection={<FiFolderPlus size={16} />} onClick={startCreateFolder}>
            New folder
          </Button>
          <TextInput
            aria-label="Search current folder"
            placeholder="Search this folder"
            value={searchValue}
            onChange={(event) => setSearchValue(event.currentTarget.value)}
            style={{ flex: "1 1 200px", maxWidth: 360 }}
          />
          <Select
            aria-label="Sort library items"
            data={sortOptions}
            value={preferences.sortOption}
            onChange={(value) => {
              if (!sortOptions.some((option) => option.value === value)) return;
              updatePreferences((current) => ({
                ...current,
                sortOption: value as LibrarySortOption,
              }));
            }}
            w={190}
            allowDeselect={false}
          />
          <Switch
            label="Folders first"
            checked={preferences.foldersFirst}
            onChange={(event) =>
              updatePreferences((current) => ({
                ...current,
                foldersFirst: event.currentTarget.checked,
              }))
            }
          />
          <Group gap={4}>
            <ActionIcon
              variant={preferences.viewMode === "grid" ? "light" : "subtle"}
              aria-label="Grid view"
              aria-pressed={preferences.viewMode === "grid"}
              onClick={() => updatePreferences((current) => ({ ...current, viewMode: "grid" }))}
            >
              <FiGrid size={16} />
            </ActionIcon>
            <ActionIcon
              variant={preferences.viewMode === "list" ? "light" : "subtle"}
              aria-label="List view"
              aria-pressed={preferences.viewMode === "list"}
              onClick={() => updatePreferences((current) => ({ ...current, viewMode: "list" }))}
            >
              <FiList size={16} />
            </ActionIcon>
          </Group>
        </Group>

        <Group justify="space-between" px="md" pb="sm">
          <Text size="sm" c="dimmed">
            {totalItems} {totalItems === 1 ? "item" : "items"}
          </Text>
          {contentsQuery.isFetchingNextPage && (
            <Text size="xs" c="dimmed">
              Loading more...
            </Text>
          )}
        </Group>

        <Box px="md" pb="md" style={{ flex: 1 }}>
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
              <Button leftSection={<FiRefreshCw size={15} />} variant="light" onClick={retryFolder}>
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
          ) : preferences.viewMode === "grid" ? (
            <Box
              role="list"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                gap: 16,
              }}
            >
              {visibleItemsWithPendingFolder.map((item) => {
                const isPendingFolder = item.id === "__creating_folder__";
                const isRenamingItem =
                  folderEditor?.kind === "rename" && folderEditor.item.id === item.id;
                const isEditingItem = isPendingFolder || isRenamingItem;
                return (
                  <Box
                    role="listitem"
                    key={item.id}
                    data-library-item-id={item.id}
                    onFocusCapture={() => setFocusedItemId(item.id)}
                  >
                    <LibraryItemCard
                      item={item}
                      viewMode="grid"
                      isEditingFolder={isEditingItem}
                      editValue={mutationName}
                      maxNameLength={capabilitiesQuery.data?.maxNameLength ?? 255}
                      editError={isEditingItem ? (folderEditor?.error ?? null) : null}
                      isEditPending={
                        isPendingFolder
                          ? createFolderMutation.isPending
                          : isRenamingItem && renameFolderMutation.isPending
                      }
                      onEditValueChange={updateFolderName}
                      onEditSubmit={isPendingFolder ? submitCreateFolder : submitRenameFolder}
                      onEditCancel={cancelFolderEditor}
                      onOpen={() => {
                        if (!isPendingFolder) openItem(item);
                      }}
                      onRename={() => {
                        setMutationName(item.name);
                        setFolderEditor({ kind: "rename", item, error: null });
                      }}
                      onMove={() => openMoveDialog(item)}
                      onTrash={() => trashLibraryItem(item)}
                    />
                  </Box>
                );
              })}
            </Box>
          ) : (
            <Stack gap={0}>
              <Group wrap="nowrap" gap="md" px={10} pb="xs">
                <Text size="xs" fw={700} c="dimmed" style={{ flex: 1 }}>
                  NAME
                </Text>
                <Text size="xs" fw={700} c="dimmed" w={90}>
                  TYPE
                </Text>
                <Text size="xs" fw={700} c="dimmed" w={80}>
                  SIZE
                </Text>
                <Text size="xs" fw={700} c="dimmed" w={110}>
                  MODIFIED
                </Text>
              </Group>
              {visibleItemsWithPendingFolder.map((item) => {
                const isPendingFolder = item.id === "__creating_folder__";
                const isRenamingItem =
                  folderEditor?.kind === "rename" && folderEditor.item.id === item.id;
                const isEditingItem = isPendingFolder || isRenamingItem;
                return (
                  <Box
                    role="listitem"
                    key={item.id}
                    data-library-item-id={item.id}
                    onFocusCapture={() => setFocusedItemId(item.id)}
                  >
                    <LibraryItemCard
                      item={item}
                      viewMode="list"
                      isEditingFolder={isEditingItem}
                      editValue={mutationName}
                      maxNameLength={capabilitiesQuery.data?.maxNameLength ?? 255}
                      editError={isEditingItem ? (folderEditor?.error ?? null) : null}
                      isEditPending={
                        isPendingFolder
                          ? createFolderMutation.isPending
                          : isRenamingItem && renameFolderMutation.isPending
                      }
                      onEditValueChange={updateFolderName}
                      onEditSubmit={isPendingFolder ? submitCreateFolder : submitRenameFolder}
                      onEditCancel={cancelFolderEditor}
                      onOpen={() => {
                        if (!isPendingFolder) openItem(item);
                      }}
                      onRename={() => {
                        setMutationName(item.name);
                        setFolderEditor({ kind: "rename", item, error: null });
                      }}
                      onMove={() => openMoveDialog(item)}
                      onTrash={() => trashLibraryItem(item)}
                    />
                  </Box>
                );
              })}
            </Stack>
          )}

          {contentsQuery.hasNextPage && !hasContentError && (
            <Group justify="center" py="md">
              <Button
                variant="light"
                loading={contentsQuery.isFetchingNextPage}
                onClick={() => void contentsQuery.fetchNextPage()}
              >
                Load more
              </Button>
            </Group>
          )}
        </Box>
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
      <Modal opened={moveItem !== null} onClose={() => setMoveItem(null)} title="Move item">
        <form onSubmit={submitMoveItem}>
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              From {currentPath.map((folder) => folder.name).join(" / ") || "My Library"}
            </Text>
            {moveTreeQuery.isError || capabilitiesQuery.isError ? (
              <Group>
                <Text size="sm" c="red">
                  Couldn&apos;t load folders.
                </Text>
                <Button
                  variant="subtle"
                  onClick={() => {
                    void moveTreeQuery.refetch();
                    void capabilitiesQuery.refetch();
                  }}
                >
                  Retry
                </Button>
              </Group>
            ) : moveTreeQuery.isLoading || capabilitiesQuery.isLoading ? (
              <Skeleton h={240} />
            ) : (
              <LibraryMoveDestinationTree
                nodes={moveTreeQuery.data ?? []}
                itemId={moveItem?.id ?? ""}
                currentParentId={moveItem?.folder_id ?? null}
                itemType={moveItem?.item_type === "folder" ? "folder" : "media"}
                selectedFolderId={targetParentId}
                maximumDepth={capabilitiesQuery.data?.maxDepth}
                maximumItemsPerFolder={capabilitiesQuery.data?.maxItemsPerFolder}
                onSelect={(selectedFolderId) => {
                  setTargetParentId(selectedFolderId);
                  setMoveIdempotencyKey(window.crypto.randomUUID());
                }}
              />
            )}
            {showDestinationFolderEditor ? (
              <Group align="end">
                <TextInput
                  label="New destination folder"
                  value={destinationFolderName}
                  onChange={(event) => setDestinationFolderName(event.currentTarget.value)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="light"
                  loading={createFolderMutation.isPending}
                  onClick={createDestinationFolder}
                >
                  Create
                </Button>
              </Group>
            ) : (
              <Button
                variant="subtle"
                leftSection={<FiFolderPlus size={15} />}
                onClick={() => setShowDestinationFolderEditor(true)}
              >
                Create destination folder
              </Button>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setMoveItem(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={moveLibraryItemMutation.isPending}
                disabled={
                  !targetParentId ||
                  moveTreeQuery.isError ||
                  capabilitiesQuery.isError ||
                  moveTreeQuery.isLoading ||
                  capabilitiesQuery.isLoading
                }
              >
                Move
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Group>
  );
}
