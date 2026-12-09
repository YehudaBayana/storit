import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { FolderTreeNode } from "../api/libraryBrowse";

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
