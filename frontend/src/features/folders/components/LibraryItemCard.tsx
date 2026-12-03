"use client";

import { Box, Group, Image, Text, UnstyledButton } from "@mantine/core";
import { FiFolder, FiVideo } from "react-icons/fi";
import { getVideoThumbnailUrl } from "@/features/videos/api/videos";
import { formatDate } from "@/features/videos/utils/formatters";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryViewMode } from "../utils/libraryBrowse";

interface LibraryItemCardProps {
  item: LibraryBrowseItem;
  viewMode: LibraryViewMode;
  onOpen: () => void;
}

export function LibraryItemCard({ item, viewMode, onOpen }: LibraryItemCardProps) {
  const isFolder = item.item_type === "folder";
  const typeLabel = isFolder ? "Folder" : item.media_type || "Media";

  if (viewMode === "list") {
    return (
      <UnstyledButton
        onClick={onOpen}
        aria-label={`Open ${typeLabel.toLocaleLowerCase()} ${item.name}`}
        style={{
          display: "block",
          width: "100%",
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
    );
  }

  return (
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
  );
}
