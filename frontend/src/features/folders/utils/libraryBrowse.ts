import type { LibraryBrowseItem } from "../api/libraryBrowse";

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
  nodes: { id: string; name: string; parentId: string | null; depth: number }[],
  itemId: string,
  currentParentId: string | null,
) {
  const descendants = new Set<string>();
  const pendingParentIds = [itemId];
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

  return nodes
    .filter(
      (node) => node.id !== itemId && !descendants.has(node.id) && node.id !== currentParentId,
    )
    .map((node) => ({
      value: node.id,
      label: `${"  ".repeat(node.depth)}${node.name}`,
    }));
}
