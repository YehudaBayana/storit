"use client";

import { ActionIcon, Box, Checkbox, Group, Menu, Stack, Text, UnstyledButton } from "@mantine/core";
import { useEffect, useState } from "react";
import { FiFolder, FiMoreVertical, FiTrash2 } from "react-icons/fi";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { formatDate, formatFileSize } from "@/features/videos/utils/formatters";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { formatFolderChildCount } from "../utils/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";
import { LibraryFolderNameEditor } from "./LibraryFolderNameEditor";
import { LibraryMediaThumbnail, getMediaCardDescriptor } from "./LibraryMediaPreview";

interface LibraryItemCardProps {
  item: LibraryBrowseItem;
  viewMode: LibraryViewMode;
  isEditingFolder?: boolean;
  editValue?: string;
  isCut?: boolean;
  maxNameLength?: number;
  editError?: string | null;
  isEditPending?: boolean;
  isFocused?: boolean;
  isSelected?: boolean;
  isSelectionMode?: boolean;
  showItemPath?: boolean;
  primaryActionRef?: (element: HTMLButtonElement | null) => void;
  primaryActionTabIndex?: number;
  positionInSet?: number;
  setSize?: number;
  contextMenuContent?: ReactNode;
  onSelect?: (event?: MouseEvent) => void;
  onContextMenu?: (event: MouseEvent) => void;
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
  isCut = false,
  maxNameLength = 255,
  editError = null,
  isEditPending = false,
  isFocused = false,
  isSelected = false,
  isSelectionMode = false,
  showItemPath = false,
  primaryActionRef,
  primaryActionTabIndex = 0,
  positionInSet,
  setSize,
  contextMenuContent,
  onSelect,
  onContextMenu,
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
  const [contextMenuOpened, setContextMenuOpened] = useState(false);
  const isFolder = item.item_type === "folder";
  const typeLabel = isFolder ? "Folder" : item.media_type || "Media";
  const MediaIcon = getMediaCardDescriptor(item.media_type).icon;
  const listTypeText = isFolder
    ? item.child_count !== undefined
      ? `Folder · ${formatFolderChildCount(item.child_count)}`
      : "Folder"
    : typeLabel;
  const pathLabel =
    showItemPath && item.path?.length ? item.path.map((segment) => segment.name).join(" / ") : null;
  useEffect(() => {
    if (!contextMenuOpened) return;
    const closeContextMenu = () => setContextMenuOpened(false);
    window.addEventListener("scroll", closeContextMenu, true);
    window.addEventListener("resize", closeContextMenu);
    window.addEventListener("blur", closeContextMenu);
    return () => {
      window.removeEventListener("scroll", closeContextMenu, true);
      window.removeEventListener("resize", closeContextMenu);
      window.removeEventListener("blur", closeContextMenu);
    };
  }, [contextMenuOpened]);

  const handlePrimaryClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (isSelectionMode || event.metaKey || event.ctrlKey || event.shiftKey) {
      onSelect?.(event);
      return;
    }
    if (event.detail === 1) onSelect?.(event);
  };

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
    <Text size="sm" truncate title={item.name}>
      {item.name}
    </Text>
  );
  const actions = (
    <Menu position="bottom-end" withinPortal styles={{ item: { minHeight: 44 } }}>
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          size={44}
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
      <Menu
        opened={contextMenuOpened}
        onChange={setContextMenuOpened}
        position="bottom-start"
        withinPortal
        returnFocus
        loop
        styles={{ item: { minHeight: 44 } }}
      >
        <Menu.ContextMenu longPressDelay={500}>
          <Group
            wrap="nowrap"
            gap="xs"
            onContextMenu={(event) => {
              onContextMenu?.(event);
              event.stopPropagation();
            }}
            style={{
              borderRadius: 6,
              background: isSelected ? "var(--mantine-color-blue-light)" : undefined,
              outline: isSelected ? "1px solid var(--mantine-color-blue-5)" : undefined,
              boxShadow: isFocused ? "0 0 0 2px var(--mantine-color-blue-6)" : undefined,
              opacity: isCut ? 0.5 : undefined,
            }}
          >
            <Group wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
              {isEditingFolder ? (
                <Group wrap="nowrap" gap="xs" style={{ flex: 1, minWidth: 0 }}>
                  <FiFolder size={17} color="var(--mantine-color-blue-5)" />
                  {folderName}
                </Group>
              ) : (
                <>
                  {isSelectionMode && (
                    <Checkbox
                      aria-label={`Select ${item.name}`}
                      checked={isSelected}
                      onChange={() => onSelect?.()}
                      onClick={(event) => event.stopPropagation()}
                      style={{ width: 44, height: 44, display: "flex", alignItems: "center" }}
                      size="md"
                    />
                  )}
                  <UnstyledButton
                    onClick={handlePrimaryClick}
                    onDoubleClick={onOpen}
                    onFocus={onPrimaryActionFocus}
                    onKeyDown={onPrimaryActionKeyDown}
                    ref={primaryActionRef}
                    role="option"
                    aria-selected={isSelected}
                    aria-posinset={positionInSet}
                    aria-setsize={setSize}
                    tabIndex={primaryActionTabIndex}
                    aria-label={`${isSelectionMode ? "Select" : "Open"} ${typeLabel.toLocaleLowerCase()} ${item.name}`}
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
                          <MediaIcon size={17} />
                        )}
                        <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
                          {folderName}
                          {pathLabel && (
                            <Text size="xs" c="dimmed" truncate title={pathLabel}>
                              {pathLabel}
                            </Text>
                          )}
                        </Stack>
                      </Group>
                      <Text size="sm" c="dimmed" w={130} truncate>
                        {listTypeText}
                      </Text>
                      <Text size="sm" c="dimmed" w={90} ta="right">
                        {isFolder || item.size_bytes === undefined
                          ? "-"
                          : formatFileSize(item.size_bytes)}
                      </Text>
                      <Text size="sm" c="dimmed" w={110}>
                        {formatDate(item.updated_at)}
                      </Text>
                    </Group>
                  </UnstyledButton>
                </>
              )}
              {!isEditingFolder && actions}
            </Group>
          </Group>
        </Menu.ContextMenu>
        <Menu.Dropdown
          styles={{
            dropdown: { maxHeight: 320, overflowY: "auto" },
          }}
        >
          {contextMenuContent}
        </Menu.Dropdown>
      </Menu>
    );
  }

  return (
    <Menu
      opened={contextMenuOpened}
      onChange={setContextMenuOpened}
      position="bottom-start"
      withinPortal
      returnFocus
      loop
      styles={{ item: { minHeight: 44 } }}
    >
      <Menu.ContextMenu longPressDelay={500}>
        <Box
          style={{
            position: "relative",
            borderRadius: 6,
            background: isSelected ? "var(--mantine-color-blue-light)" : undefined,
            outline: isSelected ? "1px solid var(--mantine-color-blue-5)" : undefined,
            boxShadow: isFocused ? "0 0 0 2px var(--mantine-color-blue-6)" : undefined,
            opacity: isCut ? 0.5 : undefined,
          }}
          onContextMenu={(event) => {
            onContextMenu?.(event);
            event.stopPropagation();
          }}
        >
          {isEditingFolder ? (
            <Box p="xs">
              <FiFolder size={46} color="var(--mantine-color-blue-5)" strokeWidth={1.2} />
              {folderName}
            </Box>
          ) : (
            <>
              {isSelectionMode && (
                <Checkbox
                  aria-label={`Select ${item.name}`}
                  checked={isSelected}
                  onChange={() => onSelect?.()}
                  onClick={(event) => event.stopPropagation()}
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    zIndex: 1,
                    width: 44,
                    height: 44,
                    display: "flex",
                    alignItems: "center",
                  }}
                  size="md"
                />
              )}
              <UnstyledButton
                onClick={handlePrimaryClick}
                onDoubleClick={onOpen}
                onFocus={onPrimaryActionFocus}
                onKeyDown={onPrimaryActionKeyDown}
                ref={primaryActionRef}
                role="option"
                aria-selected={isSelected}
                aria-posinset={positionInSet}
                aria-setsize={setSize}
                tabIndex={primaryActionTabIndex}
                aria-label={`${isSelectionMode ? "Select" : "Open"} ${typeLabel.toLocaleLowerCase()} ${item.name}`}
                style={{ width: "100%", textAlign: "left", borderRadius: 6, padding: 8 }}
              >
                <Box
                  mb="xs"
                  style={{
                    position: "relative",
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
                    <LibraryMediaThumbnail item={item} />
                  )}
                </Box>
                {folderName}
                <Text size="xs" c="dimmed" truncate>
                  {isFolder
                    ? showItemPath
                      ? `Folder · ${formatFolderChildCount(item.child_count)}`
                      : formatFolderChildCount(item.child_count)
                    : showItemPath
                      ? `${typeLabel} · ${formatDate(item.updated_at)}`
                      : formatDate(item.updated_at)}
                </Text>
                {pathLabel && (
                  <Text size="xs" c="dimmed" truncate title={pathLabel}>
                    {pathLabel}
                  </Text>
                )}
              </UnstyledButton>
              <Box style={{ position: "absolute", top: 8, right: 8 }}>{actions}</Box>
            </>
          )}
        </Box>
      </Menu.ContextMenu>
      <Menu.Dropdown
        styles={{
          dropdown: { maxHeight: 320, overflowY: "auto" },
        }}
      >
        {contextMenuContent}
      </Menu.Dropdown>
    </Menu>
  );
}
