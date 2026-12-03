"use client";

import { Box, Group, Stack, Text } from "@mantine/core";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";
import { LibraryItemCard } from "./LibraryItemCard";

export type LibraryFolderEditorState =
  | { kind: "create"; error: string | null; idempotencyKey: string }
  | { kind: "rename"; item: LibraryBrowseItem; error: string | null };

interface LibraryItemCollectionProps {
  items: LibraryBrowseItem[];
  viewMode: LibraryViewMode;
  currentFolderName: string;
  focusedItemId: string | null;
  activeFocusedItemId: string | null;
  selectedItemIds: Set<string>;
  cutItemIds: Set<string>;
  isSelectionMode: boolean;
  folderEditor: LibraryFolderEditorState | null;
  mutationName: string;
  maxNameLength: number;
  isCreatePending: boolean;
  isRenamePending: boolean;
  onSetItemRef: (itemId: string, element: HTMLButtonElement | null) => void;
  onFocusItem: (item: LibraryBrowseItem) => void;
  onItemKeyDown: (event: KeyboardEvent<HTMLButtonElement>, item: LibraryBrowseItem) => void;
  onEditValueChange: (value: string) => void;
  onCreateSubmit: () => void;
  onRenameSubmit: () => void;
  onEditCancel: () => void;
  onOpen: (item: LibraryBrowseItem) => void;
  onSelect: (item: LibraryBrowseItem, event?: MouseEvent) => void;
  onClearSelection: () => void;
  onContextMenu: (item: LibraryBrowseItem) => void;
  renderContextMenu: (item: LibraryBrowseItem) => ReactNode;
  onRename: (item: LibraryBrowseItem) => void;
  onMove: (item: LibraryBrowseItem) => void;
  onTrash: (item: LibraryBrowseItem) => void;
}

export function LibraryItemCollection({
  items,
  viewMode,
  currentFolderName,
  focusedItemId,
  activeFocusedItemId,
  selectedItemIds,
  cutItemIds,
  isSelectionMode,
  folderEditor,
  mutationName,
  maxNameLength,
  isCreatePending,
  isRenamePending,
  onSetItemRef,
  onFocusItem,
  onItemKeyDown,
  onEditValueChange,
  onCreateSubmit,
  onRenameSubmit,
  onEditCancel,
  onOpen,
  onSelect,
  onClearSelection,
  onContextMenu,
  renderContextMenu,
  onRename,
  onMove,
  onTrash,
}: LibraryItemCollectionProps) {
  const renderItem = (item: LibraryBrowseItem) => {
    const isPendingFolder = item.id === "__creating_folder__";
    const isRenamingItem = folderEditor?.kind === "rename" && folderEditor.item.id === item.id;
    const isEditingItem = isPendingFolder || isRenamingItem;

    return (
      <Box role="presentation" key={item.id} data-library-item-id={item.id}>
        <LibraryItemCard
          item={item}
          viewMode={viewMode}
          isFocused={focusedItemId === item.id}
          isSelected={selectedItemIds.has(item.id)}
          isCut={cutItemIds.has(item.id)}
          isSelectionMode={isSelectionMode}
          primaryActionRef={(element) => onSetItemRef(item.id, element)}
          primaryActionTabIndex={activeFocusedItemId === item.id ? 0 : -1}
          onPrimaryActionFocus={() => onFocusItem(item)}
          onPrimaryActionKeyDown={(event) => onItemKeyDown(event, item)}
          onSelect={(event) => onSelect(item, event)}
          onContextMenu={() => onContextMenu(item)}
          contextMenuContent={renderContextMenu(item)}
          isEditingFolder={isEditingItem}
          editValue={mutationName}
          maxNameLength={maxNameLength}
          editError={isEditingItem ? (folderEditor?.error ?? null) : null}
          isEditPending={isPendingFolder ? isCreatePending : isRenamingItem && isRenamePending}
          onEditValueChange={onEditValueChange}
          onEditSubmit={isPendingFolder ? onCreateSubmit : onRenameSubmit}
          onEditCancel={onEditCancel}
          onOpen={() => !isPendingFolder && onOpen(item)}
          onRename={() => onRename(item)}
          onMove={() => onMove(item)}
          onTrash={() => onTrash(item)}
        />
      </Box>
    );
  };
  const clearSelectionFromBackground = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) onClearSelection();
  };

  if (viewMode === "grid") {
    return (
      <Box
        role="listbox"
        aria-label={`${currentFolderName} contents`}
        aria-multiselectable
        onClick={clearSelectionFromBackground}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
          gap: 16,
        }}
      >
        {items.map(renderItem)}
      </Box>
    );
  }

  return (
    <Stack gap={0} onClick={clearSelectionFromBackground}>
      <Group wrap="nowrap" gap="md" px={10} pb="xs">
        <Text size="xs" fw={700} c="dimmed" style={{ flex: 1 }}>
          NAME
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={90}>
          TYPE
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={80}>
          SIZE
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={110}>
          MODIFIED
        </Text>
      </Group>
      <Stack
        role="listbox"
        aria-label={`${currentFolderName} contents`}
        aria-multiselectable
        gap={0}
        onClick={clearSelectionFromBackground}
      >
        {items.map(renderItem)}
      </Stack>
    </Stack>
  );
}
