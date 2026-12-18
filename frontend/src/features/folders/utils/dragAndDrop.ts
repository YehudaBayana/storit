import type { LibraryBrowseItem } from "../api/libraryBrowse";

export const LIBRARY_DRAG_MIME = "application/x-storit-library-items";

export interface LibraryDragPayload {
  sourceFolderId: string | null;
  items: {
    id: string;
    item_type: "folder" | "media";
    version: number;
    name: string;
  }[];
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

export function canDropLibraryItems(
  payload: LibraryDragPayload | null,
  targetFolderId: string | null,
  sourceFolderId: string | null,
): boolean {
  if (!payload || payload.items.length === 0) return false;
  if (targetFolderId && payload.items.some((item) => item.id === targetFolderId)) {
    return false;
  }
  if (targetFolderId === sourceFolderId) {
    return false;
  }
  return true;
}
