"use client";

import { useEffect } from "react";
import { Box, Button, Group, Notification, Stack, Text } from "@mantine/core";
import { toastDurationMs, useToastStore } from "@/store/useToastStore";
import type { Toast } from "@/store/useToastStore";

const toastColors = {
  success: "green",
  error: "red",
  warning: "yellow",
  info: "blue",
} as const;

function ToastItem({ toast }: { toast: Toast }) {
  const removeToast = useToastStore((state) => state.removeToast);

  const handleAction = () => {
    toast.action?.onClick();
    removeToast(toast.id);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => removeToast(toast.id), toastDurationMs);
    return () => window.clearTimeout(timeoutId);
  }, [removeToast, toast.id]);

  return (
    <Notification
      color={toastColors[toast.variant]}
      onClose={() => removeToast(toast.id)}
      title={toast.variant[0].toLocaleUpperCase() + toast.variant.slice(1)}
    >
      <Group justify="space-between" wrap="nowrap" gap="md">
        <Text size="sm">{toast.message}</Text>
        {toast.action && (
          <Button size="xs" variant="light" onClick={handleAction}>
            {toast.action.label}
          </Button>
        )}
      </Group>
    </Notification>
  );
}

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);

  return (
    <Box
      aria-live="polite"
      style={{
        position: "fixed",
        right: 16,
        bottom: 16,
        zIndex: 300,
        width: "min(400px, calc(100vw - 32px))",
      }}
    >
      <Stack gap="xs">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} />
        ))}
      </Stack>
    </Box>
  );
}
