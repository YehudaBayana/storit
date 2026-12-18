import { useCallback, useEffect, useRef, useState } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import {
  buildLibraryDragPayload,
  computeEdgeAutoScrollDelta,
  DRAG_AUTO_SCROLL_EDGE_PX,
  DRAG_HOVER_EXPAND_DELAY_MS,
  DRAG_HOVER_LABEL_DELAY_MS,
  DRAG_THRESHOLD_MS,
  DRAG_THRESHOLD_PX,
  type LibraryDragPayload,
  validateLibraryDrop,
} from "../utils/dragAndDrop";

export interface DragSessionState {
  payload: LibraryDragPayload;
  pointerX: number;
  pointerY: number;
  hoverTargetKey: string | null;
  showHoverLabel: boolean;
  isOverTrash: boolean;
  validationReason: string | null;
}

interface UseLibraryDragAndDropOptions {
  currentFolderId: string | null;
  selectedItems: LibraryBrowseItem[];
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  maxDepth?: number;
  maxCapacity?: number;
  onExpandFolder?: (folderId: string) => void;
  onDropToFolder: (
    payload: LibraryDragPayload,
    targetFolderId: string | null,
  ) => Promise<void> | void;
  onDropToTrash: (payload: LibraryDragPayload) => Promise<void> | void;
}

export function useLibraryDragAndDrop({
  currentFolderId,
  selectedItems,
  scrollContainerRef,
  maxDepth,
  maxCapacity,
  onExpandFolder,
  onDropToFolder,
  onDropToTrash,
}: UseLibraryDragAndDropOptions) {
  const [activeSession, setActiveSession] = useState<DragSessionState | null>(null);
  const pendingDragRef = useRef<{
    item: LibraryBrowseItem;
    startX: number;
    startY: number;
    startedAt: number;
  } | null>(null);
  const sessionRef = useRef<DragSessionState | null>(null);
  const hoverLabelTimerRef = useRef<number | null>(null);
  const expandFolderTimerRef = useRef<number | null>(null);
  const autoScrollFrameRef = useRef<number | null>(null);
  const autoScrollDeltaRef = useRef<number>(0);

  const clearTimers = useCallback(() => {
    if (hoverLabelTimerRef.current !== null) {
      window.clearTimeout(hoverLabelTimerRef.current);
      hoverLabelTimerRef.current = null;
    }
    if (expandFolderTimerRef.current !== null) {
      window.clearTimeout(expandFolderTimerRef.current);
      expandFolderTimerRef.current = null;
    }
  }, []);

  const stopAutoScroll = useCallback(() => {
    autoScrollDeltaRef.current = 0;
    if (autoScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(autoScrollFrameRef.current);
      autoScrollFrameRef.current = null;
    }
  }, []);

  const endSession = useCallback(() => {
    clearTimers();
    stopAutoScroll();
    pendingDragRef.current = null;
    sessionRef.current = null;
    setActiveSession(null);
  }, [clearTimers, stopAutoScroll]);

  const beginPointerDragCandidate = useCallback(
    (item: LibraryBrowseItem, clientX: number, clientY: number) => {
      pendingDragRef.current = {
        item,
        startX: clientX,
        startY: clientY,
        startedAt: Date.now(),
      };
    },
    [],
  );

  const updateHoverTarget = useCallback(
    (
      targetKey: string | null,
      options?: {
        targetFolderId?: string | null;
        isTrashTarget?: boolean;
        descendantFolderIds?: ReadonlySet<string>;
        targetDepth?: number;
        targetChildCount?: number;
        canExpand?: boolean;
      },
    ) => {
      const current = sessionRef.current;
      if (!current) return;

      const isSameTarget = current.hoverTargetKey === targetKey;
      if (!isSameTarget) {
        clearTimers();
        if (targetKey) {
          hoverLabelTimerRef.current = window.setTimeout(() => {
            setActiveSession((prev) => (prev ? { ...prev, showHoverLabel: true } : prev));
          }, DRAG_HOVER_LABEL_DELAY_MS);

          if (options?.canExpand && options.targetFolderId && onExpandFolder) {
            const folderIdToExpand = options.targetFolderId;
            expandFolderTimerRef.current = window.setTimeout(() => {
              onExpandFolder(folderIdToExpand);
            }, DRAG_HOVER_EXPAND_DELAY_MS);
          }
        }
      }

      const validation = targetKey
        ? validateLibraryDrop(
            current.payload,
            options?.targetFolderId ?? null,
            current.payload.sourceFolderId,
            {
              isTrashTarget: options?.isTrashTarget,
              descendantFolderIds: options?.descendantFolderIds,
              maxDepth,
              targetDepth: options?.targetDepth,
              targetChildCount: options?.targetChildCount,
              maxCapacity,
            },
          )
        : { allowed: false };

      const next: DragSessionState = {
        ...current,
        hoverTargetKey: targetKey,
        showHoverLabel: isSameTarget ? current.showHoverLabel : false,
        isOverTrash: Boolean(options?.isTrashTarget),
        validationReason:
          targetKey && !validation.allowed ? (validation.reason ?? "Invalid drop target") : null,
      };
      sessionRef.current = next;
      setActiveSession(next);
    },
    [clearTimers, maxCapacity, maxDepth, onExpandFolder],
  );

  const commitDrop = useCallback(
    async (
      targetFolderId: string | null,
      options?: {
        isTrashTarget?: boolean;
        descendantFolderIds?: ReadonlySet<string>;
        targetDepth?: number;
        targetChildCount?: number;
      },
    ) => {
      const current = sessionRef.current;
      if (!current) return;
      const validation = validateLibraryDrop(
        current.payload,
        targetFolderId,
        current.payload.sourceFolderId,
        {
          isTrashTarget: options?.isTrashTarget,
          descendantFolderIds: options?.descendantFolderIds,
          maxDepth,
          targetDepth: options?.targetDepth,
          targetChildCount: options?.targetChildCount,
          maxCapacity,
        },
      );
      endSession();
      if (!validation.allowed) return;
      if (options?.isTrashTarget) {
        await onDropToTrash(current.payload);
      } else {
        await onDropToFolder(current.payload, targetFolderId);
      }
    },
    [endSession, maxCapacity, maxDepth, onDropToFolder, onDropToTrash],
  );

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && !sessionRef.current) {
        const dx = event.clientX - pending.startX;
        const dy = event.clientY - pending.startY;
        const distance = Math.hypot(dx, dy);
        const elapsed = Date.now() - pending.startedAt;
        if (distance >= DRAG_THRESHOLD_PX || (distance > 0 && elapsed >= DRAG_THRESHOLD_MS)) {
          const payload = buildLibraryDragPayload(pending.item, selectedItems, currentFolderId);
          const session: DragSessionState = {
            payload,
            pointerX: event.clientX,
            pointerY: event.clientY,
            hoverTargetKey: null,
            showHoverLabel: false,
            isOverTrash: false,
            validationReason: null,
          };
          sessionRef.current = session;
          setActiveSession(session);
        }
        return;
      }

      if (!sessionRef.current) return;
      const next: DragSessionState = {
        ...sessionRef.current,
        pointerX: event.clientX,
        pointerY: event.clientY,
      };
      sessionRef.current = next;
      setActiveSession(next);

      const container = scrollContainerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const delta = computeEdgeAutoScrollDelta(event.clientY, rect, DRAG_AUTO_SCROLL_EDGE_PX);
        autoScrollDeltaRef.current = delta;
        if (delta !== 0 && autoScrollFrameRef.current === null) {
          const step = () => {
            const el = scrollContainerRef.current;
            if (el && autoScrollDeltaRef.current !== 0) {
              el.scrollTop += autoScrollDeltaRef.current;
              autoScrollFrameRef.current = window.requestAnimationFrame(step);
            } else {
              autoScrollFrameRef.current = null;
            }
          };
          autoScrollFrameRef.current = window.requestAnimationFrame(step);
        } else if (delta === 0) {
          stopAutoScroll();
        }
      }
    };

    const handlePointerUp = () => {
      pendingDragRef.current = null;
      if (sessionRef.current) {
        endSession();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && sessionRef.current) {
        endSession();
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [currentFolderId, endSession, scrollContainerRef, selectedItems, stopAutoScroll]);

  useEffect(() => {
    return () => {
      clearTimers();
      stopAutoScroll();
    };
  }, [clearTimers, stopAutoScroll]);

  return {
    activeSession,
    beginPointerDragCandidate,
    updateHoverTarget,
    commitDrop,
    cancelDrag: endSession,
  };
}
