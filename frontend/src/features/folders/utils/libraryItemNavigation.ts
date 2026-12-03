import type { LibraryViewMode } from "./libraryBrowse";

export function getLibraryItemNavigationIndex(
  itemCount: number,
  currentIndex: number,
  key: string,
  viewMode: LibraryViewMode,
  columns: number,
  rowsPerPage: number,
): number | null {
  if (itemCount === 0 || currentIndex < 0 || currentIndex >= itemCount) return null;

  const columnCount = Math.max(1, columns);
  const pageSize = columnCount * Math.max(1, rowsPerPage);
  let targetIndex: number;

  switch (key) {
    case "ArrowDown":
      if (viewMode === "list") return currentIndex + 1 < itemCount ? currentIndex + 1 : null;
      targetIndex = currentIndex + columnCount;
      break;
    case "ArrowUp":
      if (viewMode === "list") return currentIndex > 0 ? currentIndex - 1 : null;
      targetIndex = currentIndex - columnCount;
      break;
    case "ArrowRight":
      if (viewMode === "list") return null;
      if ((currentIndex + 1) % columnCount === 0 || currentIndex + 1 >= itemCount) return null;
      targetIndex = currentIndex + 1;
      break;
    case "ArrowLeft":
      if (viewMode === "list") return null;
      if (currentIndex % columnCount === 0) return null;
      targetIndex = currentIndex - 1;
      break;
    case "Home":
      return 0;
    case "End":
      return itemCount - 1;
    case "PageDown":
      targetIndex = currentIndex + pageSize;
      break;
    case "PageUp":
      targetIndex = currentIndex - pageSize;
      break;
    default:
      return null;
  }

  return Math.min(itemCount - 1, Math.max(0, targetIndex));
}
