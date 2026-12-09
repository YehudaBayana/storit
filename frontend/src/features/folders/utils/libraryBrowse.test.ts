import {
  filterAndSortLibraryItems,
  formatFolderChildCount,
  getFolderTreeKeyboardTarget,
  getFolderTreePath,
  getMoveFolderOptions,
  getServerSort,
  getVisibleFolderTreeNodes,
  validateFolderName,
} from "./libraryBrowse";
import type { FolderTreeNode, LibraryBrowseItem } from "../api/libraryBrowse";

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

    it("omits destinations that are full or would exceed the depth limit", () => {
      const nodes = [
        { id: "root", name: "Library", parentId: null, depth: 0, childCount: 1 },
        { id: "parent", name: "Parent", parentId: "root", depth: 1, childCount: 10 },
        { id: "available", name: "Available", parentId: "root", depth: 1, childCount: 0 },
        { id: "deep", name: "Deep", parentId: "available", depth: 2, childCount: 0 },
      ];

      expect(
        getMoveFolderOptions(nodes, "media", "root", "media", 2, 10).map((option) => option.value),
      ).toEqual(["available"]);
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

  it("maps size sort options to server sort parameters and sorts media by size", () => {
    expect(getServerSort("size-largest")).toEqual({ sort: "size", direction: "desc" });
    expect(getServerSort("size-smallest")).toEqual({ sort: "size", direction: "asc" });

    const sizedItems: LibraryBrowseItem[] = [
      ...items,
      {
        id: "media-large",
        item_type: "media",
        name: "Large video",
        version: 1,
        size_bytes: 4096,
        created_at: "2025-01-04T00:00:00Z",
        updated_at: "2025-01-04T00:00:00Z",
      },
      {
        id: "media-small",
        item_type: "media",
        name: "Small video",
        version: 1,
        size_bytes: 512,
        created_at: "2025-01-05T00:00:00Z",
        updated_at: "2025-01-05T00:00:00Z",
      },
    ];

    expect(
      filterAndSortLibraryItems(sizedItems, "", "size-largest", true).map((item) => item.id),
    ).toEqual(["folder", "media-large", "media-small", "media"]);
    expect(
      filterAndSortLibraryItems(sizedItems, "", "size-smallest", true).map((item) => item.id),
    ).toEqual(["folder", "media", "media-small", "media-large"]);
  });
});

describe("folder tree navigation helpers", () => {
  const nodes: FolderTreeNode[] = [
    { id: "root", name: "My Library", parentId: null, depth: 0, childCount: 1, hasChildren: true },
    {
      id: "parent",
      name: "Projects",
      parentId: "root",
      depth: 1,
      childCount: 1,
      hasChildren: true,
    },
    {
      id: "child",
      name: "Archive",
      parentId: "parent",
      depth: 2,
      childCount: 0,
      hasChildren: false,
    },
  ];

  it("shows only descendants of expanded tree nodes", () => {
    expect(getVisibleFolderTreeNodes(nodes, new Set(["root"])).map((node) => node.id)).toEqual([
      "root",
      "parent",
    ]);
    expect(
      getVisibleFolderTreeNodes(nodes, new Set(["root", "parent"])).map((node) => node.id),
    ).toEqual(["root", "parent", "child"]);
  });

  it("builds full paths and moves keyboard focus through visible nodes", () => {
    const visibleIds = getVisibleFolderTreeNodes(nodes, new Set(["root", "parent"])).map(
      (node) => node.id,
    );

    expect(getFolderTreePath(nodes, "child")).toBe("My Library / Projects / Archive");
    expect(getFolderTreeKeyboardTarget(visibleIds, "parent", "ArrowDown")).toBe("child");
    expect(getFolderTreeKeyboardTarget(visibleIds, "parent", "ArrowUp")).toBe("root");
    expect(getFolderTreeKeyboardTarget(visibleIds, "child", "ArrowDown")).toBeNull();
  });
});

describe("validateFolderName", () => {
  it("allows Unicode names and trims Unicode whitespace", () => {
    expect(validateFolderName("　📁مرحبا  ")).toBeNull();
  });

  it.each(["", " . ", "..", "a/b", "a\\b", "bad\u0000name", "bad\u202ename"])(
    "rejects invalid folder name %j",
    (name) => {
      expect(validateFolderName(name)).not.toBeNull();
    },
  );

  it("counts Unicode code points when enforcing the name limit", () => {
    expect(validateFolderName("📁📁", 1)).not.toBeNull();
    expect(validateFolderName("📁", 1)).toBeNull();
  });
});

describe("formatFolderChildCount", () => {
  it("formats undefined, empty, singular, and plural folder child counts", () => {
    expect(formatFolderChildCount(undefined)).toBe("Folder");
    expect(formatFolderChildCount(0)).toBe("Empty");
    expect(formatFolderChildCount(1)).toBe("1 item");
    expect(formatFolderChildCount(4)).toBe("4 items");
  });
});
