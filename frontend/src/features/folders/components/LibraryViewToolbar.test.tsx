import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@/test-utils";
import { LibraryViewToolbar } from "./LibraryViewToolbar";

describe("LibraryViewToolbar", () => {
  it("exposes a touch selection-mode toggle on mobile", () => {
    const onToggleSelectionMode = jest.fn();
    render(
      <LibraryViewToolbar
        breadcrumbs={[{ id: null, name: "My Library" }]}
        isMobile
        isSelectionMode={false}
        searchValue=""
        preferences={{ viewMode: "grid", sortOption: "name-asc", foldersFirst: true }}
        onNavigate={jest.fn()}
        onOpenMobileSidebar={jest.fn()}
        onToggleSelectionMode={onToggleSelectionMode}
        onStartCreateFolder={jest.fn()}
        onSearchChange={jest.fn()}
        onSortChange={jest.fn()}
        onToggleFoldersFirst={jest.fn()}
        onViewModeChange={jest.fn()}
      />,
    );

    const selectButton = screen.getByRole("button", { name: "Select" });
    expect(selectButton.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(selectButton);
    expect(onToggleSelectionMode).toHaveBeenCalledTimes(1);
  });

  it("enables size sort options and notifies when selected", () => {
    const onSortChange = jest.fn();
    render(
      <LibraryViewToolbar
        breadcrumbs={[{ id: null, name: "My Library" }]}
        isMobile={false}
        isSelectionMode={false}
        searchValue=""
        preferences={{ viewMode: "grid", sortOption: "name-asc", foldersFirst: true }}
        onNavigate={jest.fn()}
        onOpenMobileSidebar={jest.fn()}
        onToggleSelectionMode={jest.fn()}
        onStartCreateFolder={jest.fn()}
        onSearchChange={jest.fn()}
        onSortChange={onSortChange}
        onToggleFoldersFirst={jest.fn()}
        onViewModeChange={jest.fn()}
      />,
    );

    const sortInput = screen.getByRole("combobox", { name: "Sort library items" });
    fireEvent.click(sortInput);
    const sizeLargestOption = screen.getByRole("option", { name: "Size (largest)" });
    expect(sizeLargestOption.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(sizeLargestOption);
    expect(onSortChange).toHaveBeenCalledWith("size-largest");
  });

  it("supports toggling Search all folders and clearing the search input", () => {
    const onSearchScopeChange = jest.fn();
    const onClearSearch = jest.fn();
    const { rerender } = render(
      <LibraryViewToolbar
        breadcrumbs={[{ id: null, name: "My Library" }]}
        isMobile={false}
        isSelectionMode={false}
        searchValue="clip"
        searchScope="current"
        preferences={{ viewMode: "grid", sortOption: "name-asc", foldersFirst: true }}
        onNavigate={jest.fn()}
        onOpenMobileSidebar={jest.fn()}
        onToggleSelectionMode={jest.fn()}
        onStartCreateFolder={jest.fn()}
        onSearchChange={jest.fn()}
        onSearchScopeChange={onSearchScopeChange}
        onClearSearch={onClearSearch}
        onSortChange={jest.fn()}
        onToggleFoldersFirst={jest.fn()}
        onViewModeChange={jest.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Search current folder" })).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Search all folders" }));
    expect(onSearchScopeChange).toHaveBeenCalledWith("all");

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);

    rerender(
      <LibraryViewToolbar
        breadcrumbs={[{ id: null, name: "My Library" }]}
        isMobile={false}
        isSelectionMode={false}
        searchValue="clip"
        searchScope="all"
        preferences={{ viewMode: "grid", sortOption: "name-asc", foldersFirst: true }}
        onNavigate={jest.fn()}
        onOpenMobileSidebar={jest.fn()}
        onToggleSelectionMode={jest.fn()}
        onStartCreateFolder={jest.fn()}
        onSearchChange={jest.fn()}
        onSearchScopeChange={onSearchScopeChange}
        onClearSearch={onClearSearch}
        onSortChange={jest.fn()}
        onToggleFoldersFirst={jest.fn()}
        onViewModeChange={jest.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Search all folders" })).toBeTruthy();
  });
});
