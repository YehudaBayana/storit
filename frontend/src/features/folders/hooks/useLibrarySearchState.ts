import { useEffect, useState } from "react";
import type { LibrarySearchScope } from "../api/libraryBrowse";

interface LibrarySearchState {
  folderId: string | null;
  searchValue: string;
  debouncedSearchValue: string;
  searchScope: LibrarySearchScope;
}

const SEARCH_DEBOUNCE_MS = 200;
const MINIMUM_SERVER_SEARCH_LENGTH = 2;

/** Manage library search query, scope, 200 ms debounce, and server-search activation. */
export function useLibrarySearchState(
  folderId: string | null,
  hasPaginatedFolderContents: boolean,
) {
  const [searchState, setSearchState] = useState<LibrarySearchState>({
    folderId,
    searchValue: "",
    debouncedSearchValue: "",
    searchScope: "current",
  });

  if (searchState.folderId !== folderId) {
    setSearchState({
      folderId,
      searchValue: "",
      debouncedSearchValue: "",
      searchScope: "current",
    });
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSearchState((currentState) =>
        currentState.debouncedSearchValue === currentState.searchValue
          ? currentState
          : { ...currentState, debouncedSearchValue: currentState.searchValue },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [searchState.searchValue]);

  const setSearchValue = (value: string) => {
    setSearchState((currentState) => ({ ...currentState, searchValue: value }));
  };

  const setSearchScope = (searchScope: LibrarySearchScope) => {
    setSearchState((currentState) => ({
      ...currentState,
      searchScope,
      debouncedSearchValue: currentState.searchValue,
    }));
  };

  const clearSearch = () => {
    setSearchState((currentState) => ({
      ...currentState,
      searchValue: "",
      debouncedSearchValue: "",
    }));
  };

  const trimmedDebouncedSearch = searchState.debouncedSearchValue.trim();
  const isGlobalSearchTooShort =
    searchState.searchScope === "all" &&
    trimmedDebouncedSearch.length > 0 &&
    trimmedDebouncedSearch.length < MINIMUM_SERVER_SEARCH_LENGTH;
  const shouldUseServerCurrentSearch =
    searchState.searchScope === "current" &&
    hasPaginatedFolderContents &&
    trimmedDebouncedSearch.length >= MINIMUM_SERVER_SEARCH_LENGTH;
  const isServerSearchActive =
    (searchState.searchScope === "all" &&
      trimmedDebouncedSearch.length >= MINIMUM_SERVER_SEARCH_LENGTH) ||
    shouldUseServerCurrentSearch;

  return {
    searchValue: searchState.searchValue,
    debouncedSearchValue: searchState.debouncedSearchValue,
    trimmedDebouncedSearch,
    searchScope: searchState.searchScope,
    isGlobalSearchTooShort,
    isServerSearchActive,
    setSearchValue,
    setSearchScope,
    clearSearch,
  };
}
