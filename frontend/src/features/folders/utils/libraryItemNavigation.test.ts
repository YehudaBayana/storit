import { describe, expect, it } from "@jest/globals";
import { getLibraryItemNavigationIndex } from "./libraryItemNavigation";

describe("getLibraryItemNavigationIndex", () => {
  it("moves through grid rows and clamps at the collection boundaries", () => {
    expect(getLibraryItemNavigationIndex(7, 1, "ArrowDown", "grid", 3, 2)).toBe(4);
    expect(getLibraryItemNavigationIndex(7, 5, "ArrowDown", "grid", 3, 2)).toBe(6);
    expect(getLibraryItemNavigationIndex(7, 0, "ArrowUp", "grid", 3, 2)).toBe(0);
    expect(getLibraryItemNavigationIndex(7, 0, "ArrowLeft", "grid", 3, 2)).toBeNull();
    expect(getLibraryItemNavigationIndex(7, 2, "ArrowRight", "grid", 3, 2)).toBeNull();
  });

  it("uses vertical movement for list mode and supports Home, End, and paging", () => {
    expect(getLibraryItemNavigationIndex(8, 3, "ArrowDown", "list", 1, 4)).toBe(4);
    expect(getLibraryItemNavigationIndex(8, 3, "ArrowRight", "list", 1, 4)).toBeNull();
    expect(getLibraryItemNavigationIndex(8, 3, "PageDown", "list", 1, 4)).toBe(7);
    expect(getLibraryItemNavigationIndex(8, 3, "PageUp", "list", 1, 4)).toBe(0);
    expect(getLibraryItemNavigationIndex(8, 3, "Home", "list", 1, 4)).toBe(0);
    expect(getLibraryItemNavigationIndex(8, 3, "End", "list", 1, 4)).toBe(7);
  });

  it("ignores unsupported keys and invalid focus positions", () => {
    expect(getLibraryItemNavigationIndex(2, 0, "Escape", "grid", 2, 1)).toBeNull();
    expect(getLibraryItemNavigationIndex(2, -1, "ArrowRight", "grid", 2, 1)).toBeNull();
    expect(getLibraryItemNavigationIndex(0, 0, "Home", "grid", 2, 1)).toBeNull();
  });
});
