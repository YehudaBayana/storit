import { filterAndSortLibraryItems, getMoveFolderOptions } from "./libraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

const items: LibraryBrowseItem[] = [
  {
    id: "media",
    item_type: "media",
    name: "Beta video",
    version: 1,
    created_at: "2025-01-02T00:00:00Z",
    updated_at: "2025-01-03T00:00:00Z",
  },
  {
    id: "folder",
    item_type: "folder",
    name: "Alpha folder",
    version: 1,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
  },
];

describe("filterAndSortLibraryItems", () => {
  it("filters by the current folder's loaded item names without regard to case", () => {
    expect(
      filterAndSortLibraryItems(items, "BETA", "name-asc", true).map((item) => item.id),
    ).toEqual(["media"]);
  });

  describe("getMoveFolderOptions", () => {
    it("omits the source folder, its descendants, and its current parent", () => {
      const nodes = [
        { id: "root", name: "Library", parentId: null, depth: 0 },
        { id: "source", name: "Source", parentId: "root", depth: 1 },
        { id: "child", name: "Child", parentId: "source", depth: 2 },
        { id: "grandchild", name: "Grandchild", parentId: "child", depth: 3 },
        { id: "sibling", name: "Sibling", parentId: "root", depth: 1 },
      ];

      expect(getMoveFolderOptions(nodes, "source", "root").map((option) => option.value)).toEqual([
        "sibling",
      ]);
    });
  });

  it("sorts folders first by default and supports disabling that preference", () => {
    expect(filterAndSortLibraryItems(items, "", "name-desc", true).map((item) => item.id)).toEqual([
      "folder",
      "media",
    ]);
    expect(filterAndSortLibraryItems(items, "", "name-desc", false).map((item) => item.id)).toEqual(
      ["media", "folder"],
    );
  });
});
