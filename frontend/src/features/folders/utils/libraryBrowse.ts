import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { FolderTreeNode } from "../api/libraryBrowse";

export const LIBRARY_GRID_COLUMN_MIN_WIDTH = 160;
export const LIBRARY_GRID_GAP = 16;

export type LibrarySortOption =
  | "name-asc"
  | "name-desc"
  | "modified-newest"
  | "modified-oldest"
  | "created-newest"
  | "created-oldest"
  | "size-largest"
  | "size-smallest";

export type LibraryViewMode = "grid" | "list";

export interface LibraryBreadcrumbItem {
  id: string | null;
  name: string;
}

/** Compute the number of grid columns that fit inside the library collection width. */
export function getLibraryGridColumnCount(collectionWidth: number): number {
  if (collectionWidth <= 0) return 1;
  return Math.max(
    1,
    Math.floor(
      (collectionWidth + LIBRARY_GRID_GAP) / (LIBRARY_GRID_COLUMN_MIN_WIDTH + LIBRARY_GRID_GAP),
    ),
  );
}

/** Generate a per-request idempotency key even when crypto.randomUUID is unavailable. */
export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Return true when keyboard focus is inside an editable form field or textbox. */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select, [role='textbox']"))
  );
}

/** Return true when a menu or modal dialog is currently open in the DOM. */
export function hasOpenMenuOrDialog(): boolean {
  return Boolean(
    document.activeElement?.closest("[role='menu']") ||
    document.querySelector("[role='dialog'][aria-modal='true']") ||
    document.querySelector("[data-expanded='true']"),
  );
}

/** Dispatch a synthetic contextmenu event centered on an interactive element for keyboard access. */
export function dispatchKeyboardContextMenu(targetElement: HTMLElement): void {
  const itemBounds = targetElement.getBoundingClientRect();
  targetElement.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: itemBounds.left + itemBounds.width / 2,
      clientY: itemBounds.top + itemBounds.height / 2,
    }),
  );
}

/** Convert a folder ancestor path into library breadcrumb items starting at My Library. */
export function buildLibraryBreadcrumbs(
  path: { id: string; name: string }[],
): LibraryBreadcrumbItem[] {
  if (path.length === 0) {
    return [{ id: null, name: "My Library" }];
  }
  return [
    { id: null, name: path[0].name },
    ...path.slice(1).map((folder) => ({ id: folder.id, name: folder.name })),
  ];
}

/** Collapse middle breadcrumb segments when the path exceeds four items. */
export function collapseLibraryBreadcrumbs(
  breadcrumbs: LibraryBreadcrumbItem[],
): LibraryBreadcrumbItem[] {
  if (breadcrumbs.length <= 4) return breadcrumbs;
  return [breadcrumbs[0], { id: "__collapsed", name: "..." }, ...breadcrumbs.slice(-2)];
}

/** Group moved library items by their original parent folder id for move undo. */
export function groupMovedItemsByOriginalParent(
  originalItems: LibraryBrowseItem[],
  movedItems: LibraryBrowseItem[],
): Map<string | null, LibraryBrowseItem[]> {
  const originalParentById = new Map(
    originalItems.map((item) => [item.id, item.folder_id ?? null]),
  );
  const itemsByOriginalParent = new Map<string | null, LibraryBrowseItem[]>();
  for (const movedItem of movedItems) {
    const originalParentId = originalParentById.get(movedItem.id) ?? null;
    const group = itemsByOriginalParent.get(originalParentId) ?? [];
    group.push(movedItem);
    itemsByOriginalParent.set(originalParentId, group);
  }
  return itemsByOriginalParent;
}

/** Check whether a sibling folder in the loaded list already has the same normalized display name. */
export function hasDuplicateSiblingFolderName(
  items: LibraryBrowseItem[],
  candidateName: string,
  excludeFolderId?: string,
): boolean {
  const normalizedCandidate = candidateName.trim().toLocaleLowerCase();
  if (!normalizedCandidate) return false;
  return items.some(
    (item) =>
      item.item_type === "folder" &&
      item.id !== excludeFolderId &&
      item.name.trim().toLocaleLowerCase() === normalizedCandidate,
  );
}

export function getVisibleFolderTreeNodes(nodes: FolderTreeNode[], expandedIds: Set<string>) {
  const childrenByParentId = new Map<string, FolderTreeNode[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const children = childrenByParentId.get(node.parentId) ?? [];
    children.push(node);
    childrenByParentId.set(node.parentId, children);
  }

  const visibleNodes: FolderTreeNode[] = [];
  const visitedIds = new Set<string>();
  const appendVisibleChildren = (parentId: string) => {
    for (const child of childrenByParentId.get(parentId) ?? []) {
      if (visitedIds.has(child.id)) continue;
      visitedIds.add(child.id);
      visibleNodes.push(child);
      if (expandedIds.has(child.id)) appendVisibleChildren(child.id);
    }
  };
  for (const rootNode of nodes.filter((node) => node.parentId === null)) {
    if (visitedIds.has(rootNode.id)) continue;
    visitedIds.add(rootNode.id);
    visibleNodes.push(rootNode);
    if (expandedIds.has(rootNode.id)) appendVisibleChildren(rootNode.id);
  }
  return visibleNodes;
}

export function getFolderTreePath(nodes: FolderTreeNode[], folderId: string) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const path: string[] = [];
  const visitedIds = new Set<string>();
  let node = nodesById.get(folderId);

  while (node && !visitedIds.has(node.id)) {
    visitedIds.add(node.id);
    path.push(node.name);
    node = node.parentId ? nodesById.get(node.parentId) : undefined;
  }

  return path.reverse().join(" / ");
}

export function getFolderTreeKeyboardTarget(
  visibleFolderIds: string[],
  currentFolderId: string,
  key: "ArrowUp" | "ArrowDown",
) {
  const currentIndex = visibleFolderIds.indexOf(currentFolderId);
  if (currentIndex === -1) return null;
  const nextIndex = key === "ArrowUp" ? currentIndex - 1 : currentIndex + 1;
  return visibleFolderIds[nextIndex] ?? null;
}

export function validateFolderName(name: string, maximumLength = 255): string | null {
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName === "." || trimmedName === "..") {
    return "Enter a folder name.";
  }
  if (
    /[\\/]/u.test(trimmedName) ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(trimmedName)
  ) {
    return "Folder names cannot contain slashes or control characters.";
  }
  if ([...trimmedName].length > maximumLength) {
    return `Folder names must be ${maximumLength} characters or fewer.`;
  }
  return null;
}

export function formatFolderChildCount(childCount?: number): string {
  if (childCount === undefined || childCount === null) return "Folder";
  if (childCount === 0) return "Empty";
  return childCount === 1 ? "1 item" : `${childCount} items`;
}

export function getServerSort(option: LibrarySortOption) {
  if (option.startsWith("modified")) {
    return {
      sort: "updatedAt" as const,
      direction: option.endsWith("oldest") ? ("asc" as const) : ("desc" as const),
    };
  }
  if (option.startsWith("created")) {
    return {
      sort: "createdAt" as const,
      direction: option.endsWith("oldest") ? ("asc" as const) : ("desc" as const),
    };
  }
  if (option.startsWith("size")) {
    return {
      sort: "size" as const,
      direction: option === "size-smallest" ? ("asc" as const) : ("desc" as const),
    };
  }
  return {
    sort: "name" as const,
    direction: option === "name-desc" ? ("desc" as const) : ("asc" as const),
  };
}

export function filterAndSortLibraryItems(
  items: LibraryBrowseItem[],
  searchTerm: string,
  sortOption: LibrarySortOption,
  foldersFirst: boolean,
) {
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const filteredItems = normalizedSearch
    ? items.filter((item) => item.name.toLocaleLowerCase().includes(normalizedSearch))
    : items;

  return [...filteredItems].sort((leftItem, rightItem) => {
    if (foldersFirst && leftItem.item_type !== rightItem.item_type) {
      return leftItem.item_type === "folder" ? -1 : 1;
    }

    let comparison = 0;
    switch (sortOption) {
      case "name-asc":
      case "name-desc":
        comparison = leftItem.name.localeCompare(rightItem.name, undefined, {
          sensitivity: "base",
        });
        if (sortOption === "name-desc") comparison *= -1;
        break;
      case "modified-newest":
      case "modified-oldest":
        comparison = Date.parse(leftItem.updated_at) - Date.parse(rightItem.updated_at);
        if (sortOption === "modified-newest") comparison *= -1;
        break;
      case "created-newest":
      case "created-oldest":
        comparison = Date.parse(leftItem.created_at) - Date.parse(rightItem.created_at);
        if (sortOption === "created-newest") comparison *= -1;
        break;
      case "size-largest":
      case "size-smallest":
        comparison = (leftItem.size_bytes ?? -1) - (rightItem.size_bytes ?? -1);
        if (sortOption === "size-largest") comparison *= -1;
        break;
    }

    return (
      comparison || leftItem.name.localeCompare(rightItem.name, undefined, { sensitivity: "base" })
    );
  });
}

export function getMoveFolderOptions(
  nodes: {
    id: string;
    name: string;
    parentId: string | null;
    depth: number;
    childCount?: number;
  }[],
  itemId: string,
  currentParentId: string | null,
  itemType: "folder" | "media" = "folder",
  maximumDepth = Number.POSITIVE_INFINITY,
  maximumItemsPerFolder = Number.POSITIVE_INFINITY,
) {
  const descendants = new Set<string>();
  const pendingParentIds = itemType === "folder" ? [itemId] : [];
  const childrenByParentId = new Map<string, string[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const children = childrenByParentId.get(node.parentId) ?? [];
    children.push(node.id);
    childrenByParentId.set(node.parentId, children);
  }
  while (pendingParentIds.length > 0) {
    const parentId = pendingParentIds.pop();
    if (!parentId) continue;
    for (const childId of childrenByParentId.get(parentId) ?? []) {
      if (descendants.has(childId)) continue;
      descendants.add(childId);
      pendingParentIds.push(childId);
    }
  }

  const itemNode = nodes.find((node) => node.id === itemId);
  const deepestDescendantDepth = nodes.reduce(
    (deepestDepth, node) =>
      descendants.has(node.id) ? Math.max(deepestDepth, node.depth) : deepestDepth,
    itemNode?.depth ?? 0,
  );
  const relativeSubtreeDepth = deepestDescendantDepth - (itemNode?.depth ?? 0);

  return nodes
    .filter((node) => {
      if (node.id === itemId || descendants.has(node.id) || node.id === currentParentId) {
        return false;
      }
      const depthExceeded =
        itemType === "folder"
          ? node.depth + 1 + relativeSubtreeDepth > maximumDepth
          : node.depth + 1 > maximumDepth;
      return !depthExceeded && (node.childCount ?? 0) < maximumItemsPerFolder;
    })
    .map((node) => ({
      value: node.id,
      label: `${"  ".repeat(node.depth)}${node.name}`,
    }));
}
