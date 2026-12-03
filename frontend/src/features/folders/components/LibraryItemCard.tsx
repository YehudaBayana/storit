"use client";

import { ActionIcon, Box, Group, Image, Menu, Text, UnstyledButton } from "@mantine/core";
import { FiFolder, FiMoreVertical, FiVideo } from "react-icons/fi";
import { getVideoThumbnailUrl } from "@/features/videos/api/videos";
import { formatDate } from "@/features/videos/utils/formatters";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";

interface LibraryItemCardProps {
  item: LibraryBrowseItem;
  viewMode: LibraryViewMode;
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
}

export function LibraryItemCard({
  item,
  viewMode,
  onOpen,
  onRename,
  onMove,
}: LibraryItemCardProps) {
  const isFolder = item.item_type === "folder";
  const typeLabel = isFolder ? "Folder" : item.media_type || "Media";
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
      </Menu.Dropdown>
    </Menu>
  );

  if (viewMode === "list") {
    return (
      <Group wrap="nowrap" gap="xs">
        <UnstyledButton
          onClick={onOpen}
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
              <Text size="sm" truncate>
                {item.name}
              </Text>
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
        {actions}
      </Group>
    );
  }

  return (
    <Box style={{ position: "relative" }}>
      <UnstyledButton
        onClick={onOpen}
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
        <Text size="sm" lineClamp={2} style={{ overflowWrap: "anywhere" }}>
          {item.name}
        </Text>
        <Text size="xs" c="dimmed">
          {isFolder ? "Folder" : formatDate(item.updated_at)}
        </Text>
      </UnstyledButton>
      <Box style={{ position: "absolute", top: 8, right: 8 }}>{actions}</Box>
    </Box>
  );
}
