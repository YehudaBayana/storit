"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Group, Notification, Stack, Text } from "@mantine/core";
import { useToastStore } from "@/store/useToastStore";
import type { Toast } from "@/store/useToastStore";

const toastColors = {
  success: "green",
  error: "red",
  warning: "yellow",
  info: "blue",
} as const;

function ToastItem({ toast }: { toast: Toast }) {
  const removeToast = useToastStore((state) => state.removeToast);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isPaused = Boolean(toast.action && (isHovered || isFocused));
  const remainingDurationMs = useRef(toast.durationMs);
  const pausedAt = useRef<number | null>(null);

  const resumePausedAction = useCallback(() => {
    if (pausedAt.current === null) return;
    const pausedDurationMs = Date.now() - pausedAt.current;
    pausedAt.current = null;
    toast.action?.onPauseChange?.(false, pausedDurationMs);
  }, [toast.action]);

  const handleAction = () => {
    toast.action?.onClick();
    removeToast(toast.id);
  };

  const handleClose = () => {
    resumePausedAction();
    removeToast(toast.id);
  };

  useEffect(() => {
    if (isPaused) {
      if (pausedAt.current === null) {
        pausedAt.current = Date.now();
        toast.action?.onPauseChange?.(true);
      }
      return;
    }

    resumePausedAction();

    const timerStartedAt = Date.now();
    const timeoutId = window.setTimeout(() => removeToast(toast.id), remainingDurationMs.current);
    return () => {
      window.clearTimeout(timeoutId);
      remainingDurationMs.current = Math.max(
        0,
        remainingDurationMs.current - (Date.now() - timerStartedAt),
      );
    };
  }, [isPaused, removeToast, resumePausedAction, toast.action, toast.id]);

  return (
    <Notification
      color={toastColors[toast.variant]}
      onClose={handleClose}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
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
