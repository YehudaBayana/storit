"use client";

import { Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { FiFolder } from "react-icons/fi";
import type { LibraryItem } from "../api/folders";

const typedConfirmationItemLimit = 1000;

interface FolderMoveAndTrashDialogsProps {
  moveItem: LibraryItem | null;
  targetFolderId: string | null;
  selectData: { value: string; label: string }[];
  permanentItem: LibraryItem | null;
  emptyTrashConfirmOpen: boolean;
  confirmationText: string;
  trashItemCount: number;
  trashItemCountError: boolean;
  trashItemCountSuccess: boolean;
  isPermanentDeletePending: boolean;
  isEmptyTrashPending: boolean;
  onTargetFolderChange: (folderId: string | null) => void;
  onCloseMove: () => void;
  onConfirmMove: () => void;
  onClosePermanentDelete: () => void;
  onCloseEmptyTrash: () => void;
  onConfirmationTextChange: (value: string) => void;
  onConfirmPermanentDelete: () => void;
  onConfirmEmptyTrash: () => void;
}

export function FolderMoveAndTrashDialogs({
  moveItem,
  targetFolderId,
  selectData,
  permanentItem,
  emptyTrashConfirmOpen,
  confirmationText,
  trashItemCount,
  trashItemCountError,
  trashItemCountSuccess,
  isPermanentDeletePending,
  isEmptyTrashPending,
  onTargetFolderChange,
  onCloseMove,
  onConfirmMove,
  onClosePermanentDelete,
  onCloseEmptyTrash,
  onConfirmationTextChange,
  onConfirmPermanentDelete,
  onConfirmEmptyTrash,
}: FolderMoveAndTrashDialogsProps) {
  const permanentItemCount = permanentItem?.trashDetails?.itemCount ?? 0;
  const permanentItemCountLabel = `${permanentItemCount} ${permanentItemCount === 1 ? "item" : "items"}`;
  const trashItemCountLabel = `${trashItemCount} ${trashItemCount === 1 ? "item" : "items"}`;
  const requiresPermanentDeleteConfirmation = permanentItemCount > typedConfirmationItemLimit;
  const requiresEmptyTrashConfirmation = trashItemCount > typedConfirmationItemLimit;

  return (
    <>
      <Modal
        opened={Boolean(moveItem)}
        onClose={onCloseMove}
        title={`Move "${moveItem?.name || ""}" to...`}
        centered
        onClick={(event) => event.stopPropagation()}
      >
        <Stack gap="md">
          <Select
            label="Destination Folder"
            placeholder="Select folder"
            data={selectData}
            value={targetFolderId}
            onChange={onTargetFolderChange}
            leftSection={<FiFolder size={16} />}
          />
          <Group justify="end" mt="md">
            <Button variant="default" onClick={onCloseMove}>
              Cancel
            </Button>
            <Button onClick={onConfirmMove}>Move</Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={Boolean(permanentItem)}
        onClose={onClosePermanentDelete}
        title="Delete Permanently"
        centered
      >
        <Stack gap="md">
          <Text size="sm">
            Permanently delete &quot;{permanentItem?.name}&quot; and its {permanentItemCountLabel}?
            This cannot be undone.
          </Text>
          {requiresPermanentDeleteConfirmation && (
            <TextInput
              label='Type "DELETE" to confirm'
              value={confirmationText}
              onChange={(event) => onConfirmationTextChange(event.currentTarget.value)}
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClosePermanentDelete}>
              Cancel
            </Button>
            <Button
              color="red"
              loading={isPermanentDeletePending}
              disabled={requiresPermanentDeleteConfirmation && confirmationText !== "DELETE"}
              onClick={onConfirmPermanentDelete}
            >
              Delete Permanently
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={emptyTrashConfirmOpen}
        onClose={onCloseEmptyTrash}
        title="Empty Trash"
        centered
      >
        <Stack gap="md">
          <Text size="sm">
            Permanently delete all {trashItemCountLabel} in Trash? This cannot be undone.
          </Text>
          {trashItemCountError && (
            <Text size="sm" c="red">
              Couldn&apos;t confirm the Trash size. Try refreshing before emptying it.
            </Text>
          )}
          {requiresEmptyTrashConfirmation && (
            <TextInput
              label='Type "DELETE" to confirm'
              value={confirmationText}
              onChange={(event) => onConfirmationTextChange(event.currentTarget.value)}
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onCloseEmptyTrash}>
              Cancel
            </Button>
            <Button
              color="red"
              loading={isEmptyTrashPending}
              disabled={
                !trashItemCountSuccess ||
                (requiresEmptyTrashConfirmation && confirmationText !== "DELETE")
              }
              onClick={onConfirmEmptyTrash}
            >
              Empty Trash
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
