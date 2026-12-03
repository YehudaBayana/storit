"use client";

import { Button, Group, Modal, Skeleton, Stack, Text, TextInput } from "@mantine/core";
import { FiFolderPlus } from "react-icons/fi";
import type { FormEvent } from "react";
import type { FolderTreeNode, LibraryBrowseItem, LibraryCapabilities } from "../api/libraryBrowse";
import { LibraryMoveDestinationTree } from "./LibraryMoveDestinationTree";

interface LibraryMoveDialogProps {
  userId: string | null;
  item: LibraryBrowseItem | null;
  itemCount: number;
  sourcePath: string;
  nodes: FolderTreeNode[];
  capabilities: LibraryCapabilities | undefined;
  isLoading: boolean;
  hasError: boolean;
  selectedFolderId: string | null;
  destinationFolderName: string;
  isDestinationFolderEditorOpen: boolean;
  isCreatePending: boolean;
  isMovePending: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  onRetry: () => void;
  onSelectFolder: (folderId: string) => void;
  onDestinationFolderNameChange: (name: string) => void;
  onCreateDestinationFolder: () => void;
  onOpenDestinationFolderEditor: () => void;
}

export function LibraryMoveDialog({
  userId,
  item,
  itemCount,
  sourcePath,
  nodes,
  capabilities,
  isLoading,
  hasError,
  selectedFolderId,
  destinationFolderName,
  isDestinationFolderEditorOpen,
  isCreatePending,
  isMovePending,
  onSubmit,
  onClose,
  onRetry,
  onSelectFolder,
  onDestinationFolderNameChange,
  onCreateDestinationFolder,
  onOpenDestinationFolderEditor,
}: LibraryMoveDialogProps) {
  return (
    <Modal
      opened={item !== null}
      onClose={onClose}
      title={itemCount > 1 ? `Move ${itemCount} items` : "Move item"}
    >
      <form onSubmit={onSubmit}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            From {sourcePath}
          </Text>
          {hasError ? (
            <Group>
              <Text size="sm" c="red">
                Couldn&apos;t load folders.
              </Text>
              <Button variant="subtle" onClick={onRetry}>
                Retry
              </Button>
            </Group>
          ) : isLoading ? (
            <Skeleton h={240} />
          ) : (
            <LibraryMoveDestinationTree
              key={userId ?? "anonymous"}
              userId={userId}
              nodes={nodes}
              itemId={item?.id ?? ""}
              currentParentId={item?.folder_id ?? null}
              itemType={item?.item_type === "folder" ? "folder" : "media"}
              selectedFolderId={selectedFolderId}
              maximumDepth={capabilities?.maxDepth}
              maximumItemsPerFolder={capabilities?.maxItemsPerFolder}
              onSelect={onSelectFolder}
            />
          )}
          {isDestinationFolderEditorOpen ? (
            <Group align="end">
              <TextInput
                label="New destination folder"
                value={destinationFolderName}
                onChange={(event) => onDestinationFolderNameChange(event.currentTarget.value)}
                style={{ flex: 1 }}
              />
              <Button variant="light" loading={isCreatePending} onClick={onCreateDestinationFolder}>
                Create
              </Button>
            </Group>
          ) : (
            <Button
              variant="subtle"
              leftSection={<FiFolderPlus size={15} />}
              onClick={onOpenDestinationFolderEditor}
            >
              Create destination folder
            </Button>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={isMovePending}
              disabled={!selectedFolderId || hasError || isLoading}
            >
              Move
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
