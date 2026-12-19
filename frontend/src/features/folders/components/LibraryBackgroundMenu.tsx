"use client";

import { Menu } from "@mantine/core";
import { librarySortOptions } from "../hooks/useLibraryPreferences";
import type { LibrarySortOption, LibraryViewMode } from "../utils/libraryBrowse";

interface LibraryBackgroundMenuProps {
  hasCutItems: boolean;
  onCreateFolder: () => void;
  onPaste: () => void;
  onSelectAll: () => void;
  onSortChange: (sortOption: LibrarySortOption) => void;
  onViewModeChange: (viewMode: LibraryViewMode) => void;
}

export function LibraryBackgroundMenu({
  hasCutItems,
  onCreateFolder,
  onPaste,
  onSelectAll,
  onSortChange,
  onViewModeChange,
}: LibraryBackgroundMenuProps) {
  return (
    <Menu.Dropdown styles={{ dropdown: { maxHeight: 320, overflowY: "auto" } }}>
      <Menu.Item onClick={onCreateFolder}>New Folder</Menu.Item>
      {hasCutItems && <Menu.Item onClick={onPaste}>Paste</Menu.Item>}
      <Menu.Item onClick={onSelectAll}>Select All</Menu.Item>
      <Menu.Divider />
      <Menu.Label>Sort by</Menu.Label>
      {librarySortOptions.map((option) => (
        <Menu.Item
          key={option.value}
          onClick={() => onSortChange(option.value as LibrarySortOption)}
        >
          {option.label}
        </Menu.Item>
      ))}
      <Menu.Divider />
      <Menu.Label>View as</Menu.Label>
      <Menu.Item onClick={() => onViewModeChange("grid")}>Grid</Menu.Item>
      <Menu.Item onClick={() => onViewModeChange("list")}>List</Menu.Item>
    </Menu.Dropdown>
  );
}
