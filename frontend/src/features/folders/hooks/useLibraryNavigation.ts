import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

function getPendingRootCreateStorageKey(userId: string | null): string {
  return `storit-library-pending-root-create:${userId ?? "default"}`;
}

interface UseLibraryNavigationOptions {
  folderId: string | null;
  currentUserId: string | null;
  isUserLoading: boolean;
  isNotFoundState: boolean;
  lastFolderKey: string;
  onBeforeNavigate?: () => void;
  onPendingRootCreate?: (rootFolderId: string) => void;
}

/** Handle folder/item navigation and last-visited folder persistence. */
export function useLibraryNavigation({
  folderId,
  currentUserId,
  isUserLoading,
  isNotFoundState,
  lastFolderKey,
  onBeforeNavigate,
  onPendingRootCreate,
}: UseLibraryNavigationOptions) {
  const router = useRouter();
  const restoredInitialFolderRef = useRef(false);
  const pendingRootCreateStorageKey = getPendingRootCreateStorageKey(currentUserId);

  const navigateToFolder = useCallback(
    (targetFolderId: string | null) => {
      onBeforeNavigate?.();
      if (targetFolderId === null) {
        window.localStorage.removeItem(lastFolderKey);
      }
      router.push(
        targetFolderId ? `/library/folders/${encodeURIComponent(targetFolderId)}` : "/library",
      );
    },
    [lastFolderKey, onBeforeNavigate, router],
  );

  const navigateToTrash = useCallback(() => {
    onBeforeNavigate?.();
    router.push("/folders?trash=true");
  }, [onBeforeNavigate, router]);

  const navigateToRootAndCreateFolder = useCallback(
    (rootFolderId: string) => {
      if (folderId === null) {
        onBeforeNavigate?.();
        onPendingRootCreate?.(rootFolderId);
        return;
      }
      window.sessionStorage.setItem(pendingRootCreateStorageKey, rootFolderId);
      navigateToFolder(null);
    },
    [
      folderId,
      navigateToFolder,
      onBeforeNavigate,
      onPendingRootCreate,
      pendingRootCreateStorageKey,
    ],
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
    if (isUserLoading || restoredInitialFolderRef.current) return;
    restoredInitialFolderRef.current = true;
    if (folderId) return;

    const pendingRootCreateId = window.sessionStorage.getItem(pendingRootCreateStorageKey);
    if (pendingRootCreateId) {
      window.sessionStorage.removeItem(pendingRootCreateStorageKey);
      onPendingRootCreate?.(pendingRootCreateId);
      return;
    }

    const lastFolderId = window.localStorage.getItem(lastFolderKey);
    if (lastFolderId) {
      router.replace(`/library/folders/${encodeURIComponent(lastFolderId)}`);
    }
  }, [
    folderId,
    isUserLoading,
    lastFolderKey,
    onPendingRootCreate,
    pendingRootCreateStorageKey,
    router,
  ]);

  useEffect(() => {
    if (!folderId) return;
    if (isNotFoundState) {
      window.localStorage.removeItem(lastFolderKey);
    } else {
      window.localStorage.setItem(lastFolderKey, folderId);
    }
  }, [folderId, isNotFoundState, lastFolderKey]);

  return {
    navigateToFolder,
    navigateToTrash,
    navigateToRootAndCreateFolder,
    openItem,
  };
}
