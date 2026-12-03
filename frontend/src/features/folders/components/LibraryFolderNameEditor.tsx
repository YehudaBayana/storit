"use client";

import { useEffect, useRef } from "react";
import { Stack, Text, TextInput } from "@mantine/core";

interface LibraryFolderNameEditorProps {
  label: string;
  maxNameLength: number;
  value: string;
  error: string | null;
  isPending: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function LibraryFolderNameEditor({
  label,
  maxNameLength,
  value,
  error,
  isPending,
  onChange,
  onSubmit,
  onCancel,
}: LibraryFolderNameEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isCancelledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <Stack gap={2} style={{ width: "100%" }}>
      <TextInput
        ref={inputRef}
        aria-label={label}
        aria-invalid={Boolean(error)}
        error={error}
        value={value}
        disabled={isPending}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={() => {
          if (!isPending && !isCancelledRef.current) onSubmit();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            isCancelledRef.current = true;
            onCancel();
          }
        }}
        size="xs"
      />
      {[...value.trim()].length >= maxNameLength - 25 && (
        <Text size="xs" c="dimmed" ta="right">
          {maxNameLength - [...value.trim()].length} characters remaining
        </Text>
      )}
    </Stack>
  );
}
