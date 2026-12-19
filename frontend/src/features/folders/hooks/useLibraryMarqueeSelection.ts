import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  computeMarqueeSelection,
  hasExceededMarqueeThreshold,
  normalizeRect,
  rectsIntersect,
  type PointCoords,
  type RectBounds,
} from "../utils/marqueeSelection";

interface UseLibraryMarqueeSelectionOptions {
  containerRef: RefObject<HTMLElement | null>;
  disabled: boolean;
  selectedItemIds: Set<string>;
  onApplyMarqueeSelection: (selectedIds: Set<string>, limitReached: boolean) => void;
  onMarqueeComplete?: () => void;
}

interface ActiveMarqueeSession {
  pointerId: number;
  startClient: PointCoords;
  currentClient: PointCoords;
  additive: boolean;
  baseSelectionIds: Set<string>;
  isDragging: boolean;
}

interface RelativeMarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      [
        "[data-library-item-id]",
        "button",
        "a",
        "input",
        "textarea",
        "select",
        "[role='menuitem']",
        "[role='option']",
        "[contenteditable='true']",
      ].join(", "),
    ),
  );
}

function getPointerCoords(event: Event): PointCoords | null {
  const pointerEvent = event as PointerEvent;
  if (typeof pointerEvent.clientX === "number" && typeof pointerEvent.clientY === "number") {
    return { x: pointerEvent.clientX, y: pointerEvent.clientY };
  }
  const mouseEvent = event as MouseEvent;
  if (typeof mouseEvent.clientX === "number" && typeof mouseEvent.clientY === "number") {
    return { x: mouseEvent.clientX, y: mouseEvent.clientY };
  }
  return null;
}

export function useLibraryMarqueeSelection({
  containerRef,
  disabled,
  selectedItemIds,
  onApplyMarqueeSelection,
  onMarqueeComplete,
}: UseLibraryMarqueeSelectionOptions) {
  const sessionRef = useRef<ActiveMarqueeSession | null>(null);
  const suppressNextClickRef = useRef(false);
  const [marqueeRect, setMarqueeRect] = useState<RelativeMarqueeRect | null>(null);

  const computeIntersectingIds = useCallback(
    (selectionRect: RectBounds): string[] => {
      const container = containerRef.current;
      if (!container) return [];
      const itemElements = container.querySelectorAll<HTMLElement>("[data-library-item-id]");
      const ids: string[] = [];
      for (const element of itemElements) {
        const itemId = element.dataset.libraryItemId;
        if (!itemId || itemId === "__creating_folder__") continue;
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (
          rectsIntersect(selectionRect, {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          })
        ) {
          ids.push(itemId);
        }
      }
      return ids;
    },
    [containerRef],
  );

  const toRelativeRect = useCallback(
    (selectionRect: RectBounds): RelativeMarqueeRect => {
      const containerRect = containerRef.current?.getBoundingClientRect();
      if (!containerRect) {
        return {
          left: selectionRect.left,
          top: selectionRect.top,
          width: Math.max(0, selectionRect.right - selectionRect.left),
          height: Math.max(0, selectionRect.bottom - selectionRect.top),
        };
      }
      return {
        left: selectionRect.left - containerRect.left,
        top: selectionRect.top - containerRect.top,
        width: Math.max(0, selectionRect.right - selectionRect.left),
        height: Math.max(0, selectionRect.bottom - selectionRect.top),
      };
    },
    [containerRef],
  );

  const finishSession = useCallback(
    (commit: boolean) => {
      const session = sessionRef.current;
      sessionRef.current = null;
      setMarqueeRect(null);
      if (!session || !session.isDragging) return;
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);
      if (!commit) return;
      const selectionRect = normalizeRect(session.startClient, session.currentClient);
      const intersectingItemIds = computeIntersectingIds(selectionRect);
      const { nextSelection, limitReached } = computeMarqueeSelection({
        intersectingItemIds,
        baseSelectionIds: session.baseSelectionIds,
        additive: session.additive,
      });
      onApplyMarqueeSelection(nextSelection, limitReached);
      onMarqueeComplete?.();
    },
    [computeIntersectingIds, onApplyMarqueeSelection, onMarqueeComplete],
  );

  useEffect(() => {
    if (!disabled) return;
    if (!sessionRef.current) return;
    sessionRef.current = null;
    const frameId = window.requestAnimationFrame(() => {
      setMarqueeRect(null);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [disabled]);

  useEffect(() => {
    const handlePointerMove = (event: Event) => {
      const session = sessionRef.current;
      if (!session) return;
      const pointerEvent = event as PointerEvent;
      if (
        typeof pointerEvent.pointerId === "number" &&
        event.type.startsWith("pointer") &&
        pointerEvent.pointerId !== session.pointerId
      ) {
        return;
      }
      const currentClient = getPointerCoords(event);
      if (!currentClient) return;
      session.currentClient = currentClient;

      if (!session.isDragging) {
        if (!hasExceededMarqueeThreshold(session.startClient, currentClient)) return;
        session.isDragging = true;
      }

      const selectionRect = normalizeRect(session.startClient, currentClient);
      setMarqueeRect(toRelativeRect(selectionRect));
      const intersectingItemIds = computeIntersectingIds(selectionRect);
      const { nextSelection, limitReached } = computeMarqueeSelection({
        intersectingItemIds,
        baseSelectionIds: session.baseSelectionIds,
        additive: session.additive,
      });
      onApplyMarqueeSelection(nextSelection, limitReached);
    };

    const handlePointerUp = (event: Event) => {
      const session = sessionRef.current;
      if (!session) return;
      const pointerEvent = event as PointerEvent;
      if (
        typeof pointerEvent.pointerId === "number" &&
        event.type.startsWith("pointer") &&
        pointerEvent.pointerId !== session.pointerId
      ) {
        return;
      }
      finishSession(true);
    };

    const handlePointerCancel = (event: Event) => {
      const session = sessionRef.current;
      if (!session) return;
      const pointerEvent = event as PointerEvent;
      if (
        typeof pointerEvent.pointerId === "number" &&
        event.type.startsWith("pointer") &&
        pointerEvent.pointerId !== session.pointerId
      ) {
        return;
      }
      finishSession(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && sessionRef.current?.isDragging) {
        finishSession(false);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("mouseup", handlePointerUp);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseup", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [computeIntersectingIds, finishSession, onApplyMarqueeSelection, toRelativeRect]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (event.button !== 0 || event.pointerType === "touch") return;
      if (isInteractiveTarget(event.target)) return;

      const additive = event.metaKey || event.ctrlKey || event.shiftKey;
      const clientX =
        typeof event.clientX === "number" ? event.clientX : (event.nativeEvent?.clientX ?? 0);
      const clientY =
        typeof event.clientY === "number" ? event.clientY : (event.nativeEvent?.clientY ?? 0);
      sessionRef.current = {
        pointerId: typeof event.pointerId === "number" ? event.pointerId : 1,
        startClient: { x: clientX, y: clientY },
        currentClient: { x: clientX, y: clientY },
        additive,
        baseSelectionIds: new Set(selectedItemIds),
        isDragging: false,
      };
    },
    [disabled, selectedItemIds],
  );

  return {
    isMarqueeActive: Boolean(marqueeRect),
    marqueeRect,
    suppressNextClickRef,
    handlePointerDown,
  };
}
