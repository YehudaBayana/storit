"use client";

import React, { useState } from "react";
import {
  Card,
  Image,
  Text,
  Badge,
  Group,
  AspectRatio,
  Menu,
  ActionIcon,
  Modal,
  Button,
  Box,
  SimpleGrid,
} from "@mantine/core";
import { IconDotsVertical, IconTrash } from "@tabler/icons-react";
import { getVideoThumbnailUrl, Video } from "../api/videos";
import { formatDuration, formatFileSize, formatDate } from "../utils/formatters";
import { useDeleteVideo } from "../query/useVideos";

interface Props {
  video: Video;
  viewMode: "icons" | "list";
  onClick: (video: Video) => void;
  onDoubleClick?: (video: Video) => void;
  isSelected?: boolean;
}

export function VideoItemCard({
  video,
  viewMode,
  onClick,
  onDoubleClick,
  isSelected = false,
}: Props) {
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const deleteMutation = useDeleteVideo();

  const thumbnailUrl = getVideoThumbnailUrl(video.id);
  const durationFormatted = formatDuration(video.duration_ms);

  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  const handleDeleteConfirm = (e: React.MouseEvent) => {
    e.stopPropagation();
    deleteMutation.mutate(video.id, {
      onSuccess: () => {
        setDeleteModalOpened(false);
      },
    });
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteModalOpened(true);
  };

  if (viewMode === "list") {
    return (
      <>
        <Card
          shadow="xs"
          padding="sm"
          radius="md"
          withBorder
          onClick={() => onClick(video)}
          onDoubleClick={() => onDoubleClick?.(video)}
          aria-selected={isSelected}
          style={{
            cursor: "pointer",
            position: "relative",
            ...(isSelected ? { outline: "2px solid var(--mantine-primary-color-filled)" } : {}),
          }}
        >
          <Group wrap="nowrap" gap="md" align="center">
            <Box style={{ position: "relative", width: 112, height: 64, flexShrink: 0 }}>
              <Image
                src={thumbnailUrl}
                height={64}
                alt={video.title}
                radius="sm"
                fit="cover"
                fallbackSrc="https://placehold.co/600x400?text=No+Thumbnail"
              />
              <Badge
                color="neutral"
                radius="sm"
                style={{ position: "absolute", bottom: 4, right: 4, opacity: 0.9 }}
              >
                {durationFormatted}
              </Badge>
            </Box>
            <SimpleGrid
              cols={5}
              spacing="xs"
              style={{ flex: 1, minWidth: 0, alignItems: "center" }}
            >
              <Box style={{ gridColumn: "span 2", overflow: "hidden" }}>
                <Text fw={500} size="sm" lineClamp={1}>
                  {video.title}
                </Text>
              </Box>
              <Text size="xs" c="dimmed">
                {formatDate(video.created_at)}
              </Text>
              <Text size="xs" c="dimmed">
                {formatFileSize(video.size_bytes)}
              </Text>
              <Group justify="space-between" wrap="nowrap">
                <Text size="xs" c="dimmed" truncate>
                  {video.mime_type || "video/mp4"}
                </Text>
                <Box onClick={handleMenuClick}>
                  <Menu shadow="md" width={200} position="bottom-end">
                    <Menu.Target>
                      <ActionIcon variant="subtle" color="neutral" size="sm">
                        <IconDotsVertical size={16} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        color="error"
                        leftSection={<IconTrash size={14} />}
                        onClick={handleDeleteClick}
                      >
                        Delete
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Box>
              </Group>
            </SimpleGrid>
          </Group>
        </Card>

        <Modal
          opened={deleteModalOpened}
          onClose={() => setDeleteModalOpened(false)}
          title="Delete Video"
          centered
          onClick={(e) => e.stopPropagation()}
        >
          <Text size="sm" mb="lg">
            Are you sure you want to delete &quot;{video.title}&quot;? This will remove the video
            from your database and permanently delete its media files from storage.
          </Text>
          <Group justify="end">
            <Button variant="default" onClick={() => setDeleteModalOpened(false)}>
              Cancel
            </Button>
            <Button color="error" loading={deleteMutation.isPending} onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </Group>
        </Modal>
      </>
    );
  }

  return (
    <>
      <Card
        shadow="sm"
        padding="sm"
        radius="md"
        withBorder
        onClick={() => onClick(video)}
        onDoubleClick={() => onDoubleClick?.(video)}
        aria-selected={isSelected}
        style={{
          cursor: "pointer",
          position: "relative",
          ...(isSelected ? { outline: "2px solid var(--mantine-primary-color-filled)" } : {}),
        }}
      >
        <Card.Section style={{ position: "relative" }}>
          <AspectRatio ratio={16 / 9}>
            <Image
              src={thumbnailUrl}
              alt={video.title}
              fallbackSrc="https://placehold.co/600x400?text=No+Thumbnail"
            />
          </AspectRatio>
          <Badge
            color="neutral"
            radius="sm"
            style={{ position: "absolute", bottom: 8, right: 8, opacity: 0.9 }}
          >
            {durationFormatted}
          </Badge>
          <Box style={{ position: "absolute", top: 8, right: 8 }} onClick={handleMenuClick}>
            <Menu shadow="md" width={200} position="bottom-end">
              <Menu.Target>
                <ActionIcon variant="filled" color="neutral" radius="xl" size="sm">
                  <IconDotsVertical size={16} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  color="error"
                  leftSection={<IconTrash size={14} />}
                  onClick={handleDeleteClick}
                >
                  Delete
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Box>
        </Card.Section>
        <Group mt="xs" mb="xs" justify="space-between">
          <Text fw={500} size="sm" lineClamp={1} style={{ flex: 1 }}>
            {video.title}
          </Text>
        </Group>
      </Card>

      <Modal
        opened={deleteModalOpened}
        onClose={() => setDeleteModalOpened(false)}
        title="Delete Video"
        centered
        onClick={(e) => e.stopPropagation()}
      >
        <Text size="sm" mb="lg">
          Are you sure you want to delete &quot;{video.title}&quot;? This will remove the video from
          your database and permanently delete its media files from storage.
        </Text>
        <Group justify="end">
          <Button variant="default" onClick={() => setDeleteModalOpened(false)}>
            Cancel
          </Button>
          <Button color="error" loading={deleteMutation.isPending} onClick={handleDeleteConfirm}>
            Delete
          </Button>
        </Group>
      </Modal>
    </>
  );
}
