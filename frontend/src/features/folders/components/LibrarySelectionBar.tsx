"use client";

import { Button, Group, Stack, Text } from "@mantine/core";

interface LibrarySelectionBarProps {
  selectedCount: number;
  totalItems: number;
  isMobile: boolean;
  canActOnSelection: boolean;
  onMoveSelected: () => void;
  onTrashSelected: () => void;
  onClearSelection: () => void;
}

export function LibrarySelectionBar({
  selectedCount,
  totalItems,
  isMobile,
  canActOnSelection,
  onMoveSelected,
  onTrashSelected,
  onClearSelection,
}: LibrarySelectionBarProps) {
  if (selectedCount <= 0) return null;

  return (
    <Group
      px="sm"
      py="xs"
      mb="sm"
      wrap="wrap"
      justify="space-between"
      onClick={(event) => event.stopPropagation()}
      style={{
        position: isMobile ? "sticky" : undefined,
        bottom: isMobile ? 0 : undefined,
        zIndex: isMobile ? 2 : undefined,
        background: "var(--mantine-color-body)",
        border: "1px solid var(--mantine-color-default-border)",
        borderRadius: 6,
      }}
    >
      <Stack gap={0}>
        <Text size="sm" fw={600}>
          {selectedCount} selected
        </Text>
        {totalItems > 100 && selectedCount === 100 && (
          <Text size="xs" c="dimmed">
            Selected 100 of {totalItems}. Batch actions are limited to 100 items.
          </Text>
        )}
      </Stack>
      <Group gap="xs" wrap="wrap">
        <Button variant="light" h={44} disabled={!canActOnSelection} onClick={onMoveSelected}>
          Move to...
        </Button>
        <Button
          color="red"
          variant="light"
          h={44}
          disabled={!canActOnSelection}
          onClick={onTrashSelected}
        >
          Move to Trash
        </Button>
        <Button variant="subtle" h={44} onClick={onClearSelection}>
          {isMobile ? "Cancel" : "Clear selection"}
        </Button>
      </Group>
    </Group>
  );
}
