import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@/test-utils";
import { useLibrarySearchState } from "./useLibrarySearchState";

afterEach(() => {
  jest.useRealTimers();
});

describe("useLibrarySearchState", () => {
  it("debounces search input by 200 ms, enforces 2-char global minimum, and activates server search on paginated folders", () => {
    jest.useFakeTimers();

    const { result, rerender } = renderHook(
      ({ folderId, hasNextPage }: { folderId: string | null; hasNextPage: boolean }) =>
        useLibrarySearchState(folderId, hasNextPage),
      { initialProps: { folderId: "folder-1", hasNextPage: false } },
    );

    act(() => {
      result.current.setSearchValue("a");
      result.current.setSearchScope("all");
    });
    expect(result.current.isGlobalSearchTooShort).toBe(true);
    expect(result.current.isServerSearchActive).toBe(false);

    act(() => {
      result.current.setSearchValue("trip");
    });
    expect(result.current.debouncedSearchValue).toBe("a");
    expect(result.current.isServerSearchActive).toBe(false);

    act(() => {
      jest.advanceTimersByTime(200);
    });
    expect(result.current.debouncedSearchValue).toBe("trip");
    expect(result.current.isServerSearchActive).toBe(true);

    act(() => {
      result.current.setSearchScope("current");
    });
    expect(result.current.isServerSearchActive).toBe(false);

    rerender({ folderId: "folder-1", hasNextPage: true });
    expect(result.current.isServerSearchActive).toBe(true);

    act(() => {
      result.current.clearSearch();
    });
    expect(result.current.searchValue).toBe("");
    expect(result.current.debouncedSearchValue).toBe("");
    expect(result.current.isServerSearchActive).toBe(false);

    act(() => {
      result.current.setSearchValue("vacation");
      result.current.setSearchScope("all");
    });
    rerender({ folderId: "folder-2", hasNextPage: false });
    expect(result.current.searchValue).toBe("");
    expect(result.current.searchScope).toBe("current");
  });
});
