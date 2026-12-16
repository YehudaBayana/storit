"use client";

import {
  ActionIcon,
  Button,
  Group,
  Select,
  Switch,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import {
  FiChevronRight,
  FiFolderPlus,
  FiGrid,
  FiList,
  FiMenu,
  FiSearch,
  FiX,
} from "react-icons/fi";
import type { LibrarySearchScope } from "../api/libraryBrowse";
import type { LibraryPreferences } from "../hooks/useLibraryPreferences";
import { librarySortOptions } from "../hooks/useLibraryPreferences";
import type { LibrarySortOption } from "../utils/libraryBrowse";

export interface LibraryBreadcrumb {
  id: string | null;
  name: string;
}

interface LibraryViewToolbarProps {
  breadcrumbs: LibraryBreadcrumb[];
  isMobile: boolean;
  isSelectionMode: boolean;
  searchValue: string;
  searchScope?: LibrarySearchScope;
  preferences: LibraryPreferences;
  onNavigate: (folderId: string | null) => void;
  onOpenMobileSidebar: () => void;
  onToggleSelectionMode: () => void;
  onStartCreateFolder: () => void;
  onSearchChange: (value: string) => void;
  onSearchScopeChange?: (scope: LibrarySearchScope) => void;
  onClearSearch?: () => void;
  onSortChange: (sortOption: LibrarySortOption) => void;
  onToggleFoldersFirst: (foldersFirst: boolean) => void;
  onViewModeChange: (viewMode: LibraryPreferences["viewMode"]) => void;
}

export function LibraryViewToolbar({
  breadcrumbs,
  isMobile,
  isSelectionMode,
  searchValue,
  searchScope = "current",
  preferences,
  onNavigate,
  onOpenMobileSidebar,
  onToggleSelectionMode,
  onStartCreateFolder,
  onSearchChange,
  onSearchScopeChange,
  onClearSearch,
  onSortChange,
  onToggleFoldersFirst,
  onViewModeChange,
}: LibraryViewToolbarProps) {
  return (
    <>
      <Group
        h={56}
        px="md"
        gap="xs"
        wrap="nowrap"
        style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}
      >
        {isMobile && (
          <ActionIcon
            variant="subtle"
            aria-label="Open folder navigation"
            onClick={onOpenMobileSidebar}
          >
            <FiMenu size={18} />
          </ActionIcon>
        )}
        {breadcrumbs.map((breadcrumb, index) => (
          <Group key={breadcrumb.id ?? "root"} gap={4} wrap="nowrap">
            {index > 0 && <FiChevronRight size={13} />}
            {breadcrumb.id === "__collapsed" ? (
              <Text size="sm" c="dimmed" aria-label="Middle folders collapsed">
                ...
              </Text>
            ) : (
              <UnstyledButton
                onClick={() => onNavigate(breadcrumb.id)}
                aria-current={index === breadcrumbs.length - 1 ? "page" : undefined}
              >
                <Text size="sm" fw={index === breadcrumbs.length - 1 ? 600 : 400} truncate>
                  {breadcrumb.name}
                </Text>
              </UnstyledButton>
            )}
          </Group>
        ))}
      </Group>
      <Group px="md" py="sm" gap="sm" wrap="wrap" align="center">
        {isMobile && (
          <Button
            variant={isSelectionMode ? "light" : "default"}
            h={44}
            aria-pressed={isSelectionMode}
            onClick={onToggleSelectionMode}
          >
            {isSelectionMode ? "Done selecting" : "Select"}
          </Button>
        )}
        <Button leftSection={<FiFolderPlus size={16} />} onClick={onStartCreateFolder}>
          New folder
        </Button>
        <TextInput
          aria-label={searchScope === "all" ? "Search all folders" : "Search current folder"}
          placeholder={searchScope === "all" ? "Search all folders" : "Search this folder"}
          leftSection={<FiSearch size={15} />}
          rightSection={
            searchValue ? (
              <ActionIcon
                variant="subtle"
                aria-label="Clear search"
                onClick={() => (onClearSearch ? onClearSearch() : onSearchChange(""))}
              >
                <FiX size={14} />
              </ActionIcon>
            ) : null
          }
          value={searchValue}
          onChange={(event) => onSearchChange(event.currentTarget.value)}
          style={{ flex: "1 1 200px", maxWidth: 360 }}
        />
        <Switch
          label="Search all folders"
          checked={searchScope === "all"}
          onChange={(event) =>
            onSearchScopeChange?.(event.currentTarget.checked ? "all" : "current")
          }
        />
        <Select
          aria-label="Sort library items"
          data={librarySortOptions}
          value={preferences.sortOption}
          onChange={(value) => {
            if (!librarySortOptions.some((option) => option.value === value)) return;
            onSortChange(value as LibrarySortOption);
          }}
          w={190}
          allowDeselect={false}
        />
        <Switch
          label="Folders first"
          checked={preferences.foldersFirst}
          onChange={(event) => onToggleFoldersFirst(event.currentTarget.checked)}
        />
        <Group gap={4}>
          <ActionIcon
            variant={preferences.viewMode === "grid" ? "light" : "subtle"}
            aria-label="Grid view"
            aria-pressed={preferences.viewMode === "grid"}
            onClick={() => onViewModeChange("grid")}
          >
            <FiGrid size={16} />
          </ActionIcon>
          <ActionIcon
            variant={preferences.viewMode === "list" ? "light" : "subtle"}
            aria-label="List view"
            aria-pressed={preferences.viewMode === "list"}
            onClick={() => onViewModeChange("list")}
          >
            <FiList size={16} />
          </ActionIcon>
        </Group>
      </Group>
    </>
  );
}
