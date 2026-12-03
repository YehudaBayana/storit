"use client";

import type { MouseEvent, ReactNode } from "react";
import { Box, Group, Stack, TextInput } from "@mantine/core";
import { FiFolder } from "react-icons/fi";
import type { LibraryItem } from "../api/folders";
import { LibraryItemTile } from "./LibraryItemTile";

interface FolderItemCollectionProps {
  items: LibraryItem[];
  selectedIDs: Set<string>;
  cutIDs: Set<string>;
  renameFolderID: string | null;
  renameValue: string;
  inlineFolder: { id: string; name: string } | null;
  renderMenuContent: (item: LibraryItem) => ReactNode;
  onInlineFolderNameChange: (name: string) => void;
  onCommitInlineFolder: () => void;
  onCancelInlineFolder: () => void;
  onRenameValueChange: (value: string) => void;
  onRenameSubmit: (item: LibraryItem) => void;
  onRenameCancel: () => void;
  onSelect: (id: string, event: MouseEvent) => void;
  onContextSelect: (item: LibraryItem) => void;
  onOpen: (item: LibraryItem) => void;
  onDropItem: (draggedItem: LibraryItem, targetFolder: LibraryItem) => void;
}

export function FolderItemCollection({
  items,
  selectedIDs,
  cutIDs,
  renameFolderID,
  renameValue,
  inlineFolder,
  renderMenuContent,
  onInlineFolderNameChange,
  onCommitInlineFolder,
  onCancelInlineFolder,
  onRenameValueChange,
  onRenameSubmit,
  onRenameCancel,
  onSelect,
  onContextSelect,
  onOpen,
  onDropItem,
}: FolderItemCollectionProps) {
  return (
    <Group gap="xs" align="flex-start">
      {inlineFolder && (
        <Box w={112} p="xs">
          <Stack gap={6} align="center">
            <FiFolder size={64} color="var(--mantine-color-blue-5)" />
            <TextInput
              size="xs"
              value={inlineFolder.name}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => onInlineFolderNameChange(event.currentTarget.value)}
              onBlur={onCommitInlineFolder}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  onCommitInlineFolder();
                }
                if (event.key === "Escape") onCancelInlineFolder();
              }}
            />
          </Stack>
        </Box>
      )}
      {items.map((item) => (
        <LibraryItemTile
          key={item.id}
          item={item}
          isSelected={selectedIDs.has(item.id)}
          isCut={cutIDs.has(item.id)}
          isRenaming={renameFolderID === item.id}
          renameValue={renameValue}
          menuContent={renderMenuContent(item)}
          onRenameValueChange={onRenameValueChange}
          onRenameSubmit={() => onRenameSubmit(item)}
          onRenameCancel={onRenameCancel}
          onSelect={(event) => onSelect(item.id, event)}
          onContextSelect={() => onContextSelect(item)}
          onOpen={() => onOpen(item)}
          onDropItem={onDropItem}
        />
      ))}
    </Group>
  );
}
