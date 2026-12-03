import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@/test-utils";
import { folderKeys } from "../query/useFolders";
import { libraryBrowseKeys } from "../query/useLibraryBrowse";
import type { FolderTreeNode } from "../api/libraryBrowse";
import { LibrarySidebar } from "./LibrarySidebar";

const originalFetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");

afterEach(() => {
  jest.useRealTimers();
  if (originalFetchDescriptor) {
    Object.defineProperty(globalThis, "fetch", originalFetchDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "fetch");
  }
});

const folderTreeNodes: FolderTreeNode[] = [
  {
    id: "root",
    name: "My Library",
    parentId: null,
    depth: 0,
    childCount: 1,
    hasChildren: true,
  },
  {
    id: "folder-1",
    name: "Travel",
    parentId: "root",
    depth: 1,
    childCount: 0,
    hasChildren: false,
  },
];

function renderSidebar(
  currentFolderId: string | null,
  currentPathIds: string[],
  onNavigate = jest.fn(),
  onCreateFolderInsideRoot = jest.fn(),
  treeNodes = folderTreeNodes,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(libraryBrowseKeys.tree(null, 2), treeNodes);
  queryClient.setQueryData([...folderKeys.trash(), "count"], 0);

  return render(
    <QueryClientProvider client={queryClient}>
      <LibrarySidebar
        userId={null}
        currentFolderId={currentFolderId}
        currentPathIds={currentPathIds}
        onNavigate={onNavigate}
        onOpenTrash={jest.fn()}
        onCreateFolderInsideRoot={onCreateFolderInsideRoot}
      />
    </QueryClientProvider>,
  );
}

describe("LibrarySidebar", () => {
  it("exposes the folder tree with selected state and roving keyboard focus", () => {
    const onNavigate = jest.fn();
    renderSidebar(null, [], onNavigate);

    const tree = screen.getByRole("tree", { name: "Library folders" });
    const rootTreeItem = screen.getByRole("treeitem", { name: "My Library" });
    const childTreeItem = screen.getByRole("treeitem", { name: "Travel" });

    expect(tree).toBeTruthy();
    expect(rootTreeItem.getAttribute("aria-selected")).toBe("true");
    expect(rootTreeItem.getAttribute("aria-expanded")).toBe("true");
    expect(rootTreeItem.getAttribute("tabindex")).toBe("0");
    expect(childTreeItem.getAttribute("aria-level")).toBe("2");
    expect(childTreeItem.getAttribute("tabindex")).toBe("-1");

    fireEvent.keyDown(rootTreeItem, { key: "ArrowRight" });
    expect(document.activeElement).toBe(childTreeItem);

    fireEvent.keyDown(childTreeItem, { key: "Enter" });
    expect(onNavigate).toHaveBeenCalledWith("folder-1");
  });

  it("moves tree focus to the parent with ArrowLeft", () => {
    renderSidebar("folder-1", ["root", "folder-1"]);

    const rootTreeItem = screen.getByRole("treeitem", { name: "My Library" });
    const childTreeItem = screen.getByRole("treeitem", { name: "Travel" });
    fireEvent.keyDown(rootTreeItem, { key: "ArrowRight" });
    expect(document.activeElement).toBe(childTreeItem);
    fireEvent.keyDown(childTreeItem, { key: "ArrowLeft" });

    expect(document.activeElement).toBe(rootTreeItem);
  });

  it("opens the root context menu and starts creating a folder in the root", async () => {
    const onCreateFolderInsideRoot = jest.fn();
    renderSidebar(null, [], jest.fn(), onCreateFolderInsideRoot);

    fireEvent.contextMenu(screen.getByRole("treeitem", { name: "My Library" }), {
      clientX: 40,
      clientY: 40,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "New Folder Inside" }));

    expect(onCreateFolderInsideRoot).toHaveBeenCalledWith("root");
  });

  it("prefetches a folder's children after it stays hovered for 150 ms", () => {
    jest.useFakeTimers();
    const fetchRequest = jest.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [], meta: { requestId: "test-request" } }),
    } as Response);
    Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetchRequest });
    const prefetchableTreeNodes = folderTreeNodes.map((node) =>
      node.id === "folder-1" ? { ...node, childCount: 1, hasChildren: true } : node,
    );
    renderSidebar("folder-1", ["root", "folder-1"], jest.fn(), jest.fn(), prefetchableTreeNodes);

    fireEvent.focusIn(screen.getByRole("treeitem", { name: "Travel" }));
    act(() => jest.advanceTimersByTime(149));
    expect(fetchRequest).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1));
    expect(fetchRequest).toHaveBeenCalledTimes(1);
    expect(String(fetchRequest.mock.calls[0]?.[0])).toContain(
      "/api/library/tree?rootId=folder-1&depth=1",
    );
  });
});
