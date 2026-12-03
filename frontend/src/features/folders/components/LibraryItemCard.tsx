"use client";

import { ActionIcon, Box, Group, Image, Menu, Text, UnstyledButton } from "@mantine/core";
import { FiFolder, FiMoreVertical, FiTrash2, FiVideo } from "react-icons/fi";
import type { KeyboardEvent } from "react";
import { getVideoThumbnailUrl } from "@/features/videos/api/videos";
import { formatDate } from "@/features/videos/utils/formatters";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";
import { LibraryFolderNameEditor } from "./LibraryFolderNameEditor";

interface LibraryItemCardProps {
  item: LibraryBrowseItem;
  viewMode: LibraryViewMode;
  isEditingFolder?: boolean;
  editValue?: string;
  maxNameLength?: number;
  editError?: string | null;
  isEditPending?: boolean;
  isFocused?: boolean;
  primaryActionRef?: (element: HTMLButtonElement | null) => void;
  primaryActionTabIndex?: number;
  onEditValueChange?: (value: string) => void;
  onEditSubmit?: () => void;
  onEditCancel?: () => void;
  onPrimaryActionFocus?: () => void;
  onPrimaryActionKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  onTrash: () => void;
}

export function LibraryItemCard({
  item,
  viewMode,
  isEditingFolder = false,
  editValue = "",
  maxNameLength = 255,
  editError = null,
  isEditPending = false,
  isFocused = false,
  primaryActionRef,
  primaryActionTabIndex = 0,
  onEditValueChange,
  onEditSubmit,
  onEditCancel,
  onPrimaryActionFocus,
  onPrimaryActionKeyDown,
  onOpen,
  onRename,
  onMove,
  onTrash,
}: LibraryItemCardProps) {
  const isFolder = item.item_type === "folder";
  const typeLabel = isFolder ? "Folder" : item.media_type || "Media";
  const folderName = isEditingFolder ? (
    <LibraryFolderNameEditor
      label={`${item.id === "__creating_folder__" ? "New" : "Rename"} folder`}
      maxNameLength={maxNameLength}
      value={editValue}
      error={editError}
      isPending={isEditPending}
      onChange={onEditValueChange ?? (() => undefined)}
      onSubmit={onEditSubmit ?? (() => undefined)}
      onCancel={onEditCancel ?? (() => undefined)}
    />
  ) : (
    <Text size="sm" truncate>
      {item.name}
    </Text>
  );
  const actions = (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          aria-label={`Actions for ${item.name}`}
          onClick={(event) => event.stopPropagation()}
        >
          <FiMoreVertical size={17} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {isFolder && <Menu.Item onClick={onRename}>Rename</Menu.Item>}
        <Menu.Item onClick={onMove}>Move</Menu.Item>
        <Menu.Item color="red" leftSection={<FiTrash2 size={14} />} onClick={onTrash}>
          Move to Trash
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );

  if (viewMode === "list") {
    return (
      <Group wrap="nowrap" gap="xs">
        <Group wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
          {isEditingFolder ? (
            <Group wrap="nowrap" gap="xs" style={{ flex: 1, minWidth: 0 }}>
              <FiFolder size={17} color="var(--mantine-color-blue-5)" />
              {folderName}
            </Group>
          ) : (
            <UnstyledButton
              onClick={onOpen}
              onFocus={onPrimaryActionFocus}
              onKeyDown={onPrimaryActionKeyDown}
              ref={primaryActionRef}
              role="option"
              aria-selected={isFocused}
              tabIndex={primaryActionTabIndex}
              aria-label={`Open ${typeLabel.toLocaleLowerCase()} ${item.name}`}
              style={{
                display: "block",
                flex: 1,
                minWidth: 0,
                borderRadius: 4,
                padding: "8px 10px",
                textAlign: "left",
              }}
            >
              <Group wrap="nowrap" gap="md">
                <Group gap="xs" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
                  {isFolder ? (
                    <FiFolder size={17} color="var(--mantine-color-blue-5)" />
                  ) : (
                    <FiVideo size={17} />
                  )}
                  {folderName}
                </Group>
                <Text size="sm" c="dimmed" w={90}>
                  {typeLabel}
                </Text>
                <Text size="sm" c="dimmed" w={80}>
                  {item.size_bytes === undefined ? "-" : `${item.size_bytes} B`}
                </Text>
                <Text size="sm" c="dimmed" w={110}>
                  {formatDate(item.updated_at)}
                </Text>
              </Group>
            </UnstyledButton>
          )}
          {!isEditingFolder && actions}
        </Group>
      </Group>
    );
  }

  return (
    <Box style={{ position: "relative" }}>
      {isEditingFolder ? (
        <Box p="xs">
          <FiFolder size={46} color="var(--mantine-color-blue-5)" strokeWidth={1.2} />
          {folderName}
        </Box>
      ) : (
        <>
          <UnstyledButton
            onClick={onOpen}
            onFocus={onPrimaryActionFocus}
            onKeyDown={onPrimaryActionKeyDown}
            ref={primaryActionRef}
            role="option"
            aria-selected={isFocused}
            tabIndex={primaryActionTabIndex}
            aria-label={`Open ${typeLabel.toLocaleLowerCase()} ${item.name}`}
            style={{ width: "100%", textAlign: "left", borderRadius: 6, padding: 8 }}
          >
            <Box
              mb="xs"
              style={{
                width: "100%",
                aspectRatio: "16 / 9",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                overflow: "hidden",
                borderRadius: 4,
                background: "var(--mantine-color-default-border)",
              }}
            >
              {isFolder ? (
                <FiFolder size={46} color="var(--mantine-color-blue-5)" strokeWidth={1.2} />
              ) : (
                <Image src={getVideoThumbnailUrl(item.id)} alt="" w="100%" h="100%" fit="cover" />
              )}
            </Box>
            {folderName}
            <Text size="xs" c="dimmed">
              {isFolder ? "Folder" : formatDate(item.updated_at)}
            </Text>
          </UnstyledButton>
          <Box style={{ position: "absolute", top: 8, right: 8 }}>{actions}</Box>
        </>
      )}
    </Box>
  );
}
