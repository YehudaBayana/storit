import { useCallback, useMemo, useSyncExternalStore } from "react";
import { type LibrarySortOption, type LibraryViewMode } from "../utils/libraryBrowse";

export interface LibraryPreferences {
  viewMode: LibraryViewMode;
  sortOption: LibrarySortOption;
  foldersFirst: boolean;
}

export const librarySortOptions = [
  { value: "name-asc", label: "Name (A-Z)" },
  { value: "name-desc", label: "Name (Z-A)" },
  { value: "modified-newest", label: "Modified (newest)" },
  { value: "modified-oldest", label: "Modified (oldest)" },
  { value: "created-newest", label: "Created (newest)" },
  { value: "created-oldest", label: "Created (oldest)" },
  { value: "size-largest", label: "Size (largest; unavailable)", disabled: true },
  { value: "size-smallest", label: "Size (smallest; unavailable)", disabled: true },
];

const defaultPreferences: LibraryPreferences = {
  viewMode: "grid",
  sortOption: "name-asc",
  foldersFirst: true,
};
const preferenceStorageEvent = "storit-library-preferences-change";

function subscribeToLibraryPreferences(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(preferenceStorageEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(preferenceStorageEvent, onStoreChange);
  };
}

function getServerPreferenceSnapshot() {
  return null;
}

function isLibraryPreferences(value: unknown): value is LibraryPreferences {
  if (!value || typeof value !== "object") return false;
  const preferences = value as Partial<LibraryPreferences>;
  return (
    (preferences.viewMode === "grid" || preferences.viewMode === "list") &&
    librarySortOptions.some((option) => option.value === preferences.sortOption) &&
    typeof preferences.foldersFirst === "boolean"
  );
}

export function useLibraryPreferences(userId: string | undefined) {
  const preferenceKey = `storit-library-preferences:${userId ?? "default"}`;
  const lastFolderKey = `storit-library-last-folder:${userId ?? "default"}`;
  const getPreferenceSnapshot = useCallback(
    () => window.localStorage.getItem(preferenceKey),
    [preferenceKey],
  );
  const storedPreferences = useSyncExternalStore(
    subscribeToLibraryPreferences,
    getPreferenceSnapshot,
    getServerPreferenceSnapshot,
  );
  const preferences = useMemo(() => {
    if (!storedPreferences) return defaultPreferences;
    try {
      const parsedPreferences: unknown = JSON.parse(storedPreferences);
      return isLibraryPreferences(parsedPreferences) ? parsedPreferences : defaultPreferences;
    } catch {
      return defaultPreferences;
    }
  }, [storedPreferences]);

  const updatePreferences = (update: (current: LibraryPreferences) => LibraryPreferences) => {
    const updatedPreferences = update(preferences);
    window.localStorage.setItem(preferenceKey, JSON.stringify(updatedPreferences));
    window.dispatchEvent(new Event(preferenceStorageEvent));
  };

  return { preferences, updatePreferences, lastFolderKey };
}
