"use client";

import React, { useState } from "react";
import { Modal, Stack, TextInput, Group, Button } from "@mantine/core";
import { validateFolderName } from "../utils/libraryBrowse";

interface CreateFolderModalProps {
  opened: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void | Promise<void>;
  isLoading?: boolean;
  initialName?: string;
  maxNameLength?: number;
}

function CreateFolderModalForm({
  onClose,
  onSubmit,
  isLoading = false,
  initialName = "",
  maxNameLength,
}: Omit<CreateFolderModalProps, "opened">) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const validationError = validateFolderName(trimmed, maxNameLength);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    try {
      await onSubmit(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create folder.");
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <TextInput
          label="Folder Name"
          placeholder="e.g. Vacation Videos"
          value={name}
          onChange={(e) => {
            setName(e.currentTarget.value);
            if (error) setError(null);
          }}
          error={error}
          data-autofocus
          required
        />
        <Group justify="flex-end" gap="sm">
          <Button variant="subtle" color="gray" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" loading={isLoading}>
            Create
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function CreateFolderModal({
  opened,
  onClose,
  onSubmit,
  isLoading = false,
  initialName = "",
  maxNameLength,
}: CreateFolderModalProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Create New Folder" centered>
      {opened && (
        <CreateFolderModalForm
          onClose={onClose}
          onSubmit={onSubmit}
          isLoading={isLoading}
          initialName={initialName}
          maxNameLength={maxNameLength}
        />
      )}
    </Modal>
  );
}
