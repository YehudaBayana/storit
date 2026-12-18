import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 360;
const DEFAULT_SIDEBAR_WIDTH = 240;
const KEYBOARD_RESIZE_STEP = 10;
const SIDEBAR_WIDTH_STORAGE_EVENT = "storit-library-sidebar-width-change";

function clampSidebarWidth(width: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width));
}

function subscribeToSidebarWidth(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SIDEBAR_WIDTH_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SIDEBAR_WIDTH_STORAGE_EVENT, onStoreChange);
  };
}

function getServerSidebarWidthSnapshot(): string | null {
  return null;
}

function parseSidebarWidth(rawValue: string | null): number {
  if (!rawValue) return DEFAULT_SIDEBAR_WIDTH;
  const parsedWidth = Number(rawValue);
  if (!Number.isFinite(parsedWidth)) return DEFAULT_SIDEBAR_WIDTH;
  return clampSidebarWidth(parsedWidth);
}

/** Manage desktop sidebar width resizing (persisted per user) and mobile drawer visibility. */
export function useLibrarySidebarLayout(userId: string | null) {
  const storageKey = `storit-library-sidebar-width:${userId ?? "default"}`;
  const getWidthSnapshot = useCallback(
    () => window.localStorage.getItem(storageKey),
    [storageKey],
  );
  const storedWidth = useSyncExternalStore(
    subscribeToSidebarWidth,
    getWidthSnapshot,
    getServerSidebarWidthSnapshot,
  );
  const persistedSidebarWidth = parseSidebarWidth(storedWidth);
  const [draggingWidth, setDraggingWidth] = useState<number | null>(null);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const resizeStartRef = useRef<{ pointerX: number; width: number } | null>(null);
  const latestDragWidthRef = useRef(persistedSidebarWidth);

  const sidebarWidth = draggingWidth ?? persistedSidebarWidth;

  const persistSidebarWidth = useCallback(
    (nextWidth: number) => {
      const clampedWidth = clampSidebarWidth(nextWidth);
      window.localStorage.setItem(storageKey, String(clampedWidth));
      window.dispatchEvent(new Event(SIDEBAR_WIDTH_STORAGE_EVENT));
    },
    [storageKey],
  );

  useEffect(() => {
    if (!isResizingSidebar) return;

    const handlePointerMove = (event: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const nextWidth = clampSidebarWidth(
        resizeStartRef.current.width + event.clientX - resizeStartRef.current.pointerX,
      );
      latestDragWidthRef.current = nextWidth;
      setDraggingWidth(nextWidth);
    };

    const finishResize = () => {
      persistSidebarWidth(latestDragWidthRef.current);
      setIsResizingSidebar(false);
      setDraggingWidth(null);
      resizeStartRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishResize);
    window.addEventListener("pointercancel", finishResize);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishResize);
      window.removeEventListener("pointercancel", finishResize);
    };
  }, [isResizingSidebar, persistSidebarWidth]);

  const startSidebarResize = useCallback(
    (event: ReactPointerEvent) => {
      event.preventDefault();
      latestDragWidthRef.current = sidebarWidth;
      resizeStartRef.current = { pointerX: event.clientX, width: sidebarWidth };
      setDraggingWidth(sidebarWidth);
      setIsResizingSidebar(true);
    },
    [sidebarWidth],
  );

  const handleSidebarResizerKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        persistSidebarWidth(sidebarWidth - KEYBOARD_RESIZE_STEP);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        persistSidebarWidth(sidebarWidth + KEYBOARD_RESIZE_STEP);
      } else if (event.key === "Home") {
        event.preventDefault();
        persistSidebarWidth(MIN_SIDEBAR_WIDTH);
      } else if (event.key === "End") {
        event.preventDefault();
        persistSidebarWidth(MAX_SIDEBAR_WIDTH);
      }
    },
    [persistSidebarWidth, sidebarWidth],
  );

  const openMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  return {
    sidebarWidth,
    minSidebarWidth: MIN_SIDEBAR_WIDTH,
    maxSidebarWidth: MAX_SIDEBAR_WIDTH,
    isResizingSidebar,
    mobileSidebarOpen,
    openMobileSidebar,
    closeMobileSidebar,
    startSidebarResize,
    handleSidebarResizerKeyDown,
  };
}
