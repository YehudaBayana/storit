"use client";

import { Badge, Group, Paper, Stack, Text } from "@mantine/core";
import { FiFolder, FiTrash2, FiVideo } from "react-icons/fi";
import type { DragSessionState } from "../hooks/useLibraryDragAndDrop";

interface LibraryDragOverlayProps {
  session: DragSessionState | null;
  targetLabel?: string | null;
}

export function LibraryDragOverlay({ session, targetLabel }: LibraryDragOverlayProps) {
  if (!session || session.payload.items.length === 0) return null;

  const count = session.payload.items.length;
  const primaryItem = session.payload.items[0];
  const isInvalid = Boolean(session.validationReason);

  return (
    <Paper
      shadow="md"
      radius="md"
      withBorder
      px="sm"
      py="xs"
      role="status"
      aria-live="polite"
      data-testid="library-drag-overlay"
      style={{
        position: "fixed",
        left: session.pointerX + 14,
        top: session.pointerY + 14,
        zIndex: 1000,
        pointerEvents: "none",
        maxWidth: 280,
        borderColor: isInvalid
          ? "var(--mantine-color-red-6)"
          : session.isOverTrash
            ? "var(--mantine-color-red-5)"
            : "var(--mantine-color-blue-5)",
      }}
    >
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap">
          {session.isOverTrash ? (
            <FiTrash2 size={16} color="var(--mantine-color-red-6)" />
          ) : primaryItem.item_type === "folder" ? (
            <FiFolder size={16} color="var(--mantine-color-blue-6)" />
          ) : (
            <FiVideo size={16} color="var(--mantine-color-blue-6)" />
          )}
          <Text size="sm" fw={600} truncate>
            {count === 1 ? primaryItem.name : `${count} items`}
          </Text>
          {count > 1 && (
            <Badge size="xs" variant="filled" color="blue">
              {count}
            </Badge>
          )}
        </Group>
        {session.showHoverLabel && (
          <Text size="xs" c={isInvalid ? "red" : "dimmed"} truncate>
            {session.validationReason
              ? session.validationReason
              : session.isOverTrash
                ? "Move to Trash"
                : targetLabel
                  ? `Move to ${targetLabel}`
                  : "Drop to move"}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
