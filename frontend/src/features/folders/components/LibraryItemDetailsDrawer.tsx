"use client";

import { Drawer, Group, Stack, Text } from "@mantine/core";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { formatDate, formatDuration, formatFileSize } from "@/features/videos/utils/formatters";

interface LibraryItemDetailsDrawerProps {
  item: LibraryBrowseItem | null;
  fallbackPathLabel: string;
  onClose: () => void;
}

function formatChildCountLabel(count: number | undefined): string {
  const safeCount = count ?? 0;
  if (safeCount === 0) return "Empty";
  if (safeCount === 1) return "1 item";
  return `${safeCount} items`;
}

export function LibraryItemDetailsDrawer({
  item,
  fallbackPathLabel,
  onClose,
}: LibraryItemDetailsDrawerProps) {
  const pathText =
    item?.path && item.path.length > 0
      ? item.path.map((segment) => segment.name).join(" / ")
      : fallbackPathLabel;

  return (
    <Drawer opened={item !== null} onClose={onClose} title="Details" position="right" size={340}>
      {item && (
        <Stack gap="sm">
          <Stack gap={2}>
            <Text size="xs" c="dimmed">
              Name
            </Text>
            <Text size="sm" fw={600} style={{ wordBreak: "break-word" }}>
              {item.name}
            </Text>
          </Stack>

          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Type
            </Text>
            <Text size="sm">
              {item.item_type === "folder" ? "Folder" : item.media_type || "Media"}
            </Text>
          </Group>

          <Stack gap={2}>
            <Text size="xs" c="dimmed">
              Path
            </Text>
            <Text size="sm" style={{ wordBreak: "break-word" }}>
              {pathText}
            </Text>
          </Stack>

          {item.item_type === "folder" ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                Contents
              </Text>
              <Text size="sm">{formatChildCountLabel(item.child_count)}</Text>
            </Group>
          ) : (
            <>
              {typeof item.size_bytes === "number" && (
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    Size
                  </Text>
                  <Text size="sm">{formatFileSize(item.size_bytes)}</Text>
                </Group>
              )}
              {typeof item.duration_ms === "number" && item.duration_ms > 0 && (
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    Duration
                  </Text>
                  <Text size="sm">{formatDuration(item.duration_ms)}</Text>
                </Group>
              )}
            </>
          )}

          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Created
            </Text>
            <Text size="sm">{formatDate(item.created_at)}</Text>
          </Group>

          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Modified
            </Text>
            <Text size="sm">{formatDate(item.updated_at)}</Text>
          </Group>
        </Stack>
      )}
    </Drawer>
  );
}
