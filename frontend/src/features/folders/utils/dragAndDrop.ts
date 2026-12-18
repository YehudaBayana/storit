import type { LibraryBrowseItem } from "../api/libraryBrowse";

export const LIBRARY_DRAG_MIME = "application/x-storit-library-items";
export const DRAG_THRESHOLD_PX = 5;
export const DRAG_THRESHOLD_MS = 150;
export const DRAG_HOVER_LABEL_DELAY_MS = 300;
export const DRAG_HOVER_EXPAND_DELAY_MS = 600;
export const DRAG_AUTO_SCROLL_EDGE_PX = 48;

export interface LibraryDragPayload {
  sourceFolderId: string | null;
  items: {
    id: string;
    item_type: "folder" | "media";
    version: number;
    name: string;
  }[];
}

export interface DropValidationResult {
  allowed: boolean;
  reason?: string;
}

export function buildLibraryDragPayload(
  draggedItem: LibraryBrowseItem,
  selectedItems: LibraryBrowseItem[],
  sourceFolderId: string | null,
): LibraryDragPayload {
  const isPartOfSelection = selectedItems.some((item) => item.id === draggedItem.id);
  const itemsToDrag = isPartOfSelection ? selectedItems : [draggedItem];
  return {
    sourceFolderId,
    items: itemsToDrag.map((item) => ({
      id: item.id,
      item_type: item.item_type,
      version: item.version,
      name: item.name,
    })),
  };
}

export function validateLibraryDrop(
  payload: LibraryDragPayload | null,
  targetFolderId: string | null,
  sourceFolderId: string | null,
  options?: {
    isTrashTarget?: boolean;
    descendantFolderIds?: ReadonlySet<string>;
    maxDepth?: number;
    targetDepth?: number;
    targetChildCount?: number;
    maxCapacity?: number;
  },
): DropValidationResult {
  if (!payload || payload.items.length === 0) {
    return { allowed: false, reason: "No items selected to move." };
  }
  if (options?.isTrashTarget) {
    return { allowed: true };
  }
  if (targetFolderId && payload.items.some((item) => item.id === targetFolderId)) {
    return { allowed: false, reason: "Cannot move a folder into itself." };
  }
  if (
    targetFolderId &&
    options?.descendantFolderIds &&
    options.descendantFolderIds.has(targetFolderId)
  ) {
    return { allowed: false, reason: "Cannot move a folder into one of its subfolders." };
  }
  if (targetFolderId === sourceFolderId) {
    return { allowed: false, reason: "Items are already in this folder." };
  }
  if (
    options?.maxDepth !== undefined &&
    options?.targetDepth !== undefined &&
    payload.items.some((item) => item.item_type === "folder") &&
    options.targetDepth + 1 > options.maxDepth
  ) {
    return { allowed: false, reason: "Target folder exceeds maximum folder depth." };
  }
  if (
    options?.maxCapacity !== undefined &&
    options?.targetChildCount !== undefined &&
    options.targetChildCount + payload.items.length > options.maxCapacity
  ) {
    return { allowed: false, reason: "Target folder is at capacity." };
  }
  return { allowed: true };
}

export function canDropLibraryItems(
  payload: LibraryDragPayload | null,
  targetFolderId: string | null,
  sourceFolderId: string | null,
): boolean {
  return validateLibraryDrop(payload, targetFolderId, sourceFolderId).allowed;
}

export function computeEdgeAutoScrollDelta(
  pointerY: number,
  rect: { top: number; bottom: number },
  edgePx = DRAG_AUTO_SCROLL_EDGE_PX,
): number {
  if (rect.bottom <= rect.top) return 0;
  if (pointerY < rect.top + edgePx) {
    const distance = Math.max(0, rect.top + edgePx - pointerY);
    const ratio = Math.min(1, distance / edgePx);
    return -Math.max(2, Math.round(ratio * 16));
  }
  if (pointerY > rect.bottom - edgePx) {
    const distance = Math.max(0, pointerY - (rect.bottom - edgePx));
    const ratio = Math.min(1, distance / edgePx);
    return Math.max(2, Math.round(ratio * 16));
  }
  return 0;
}
