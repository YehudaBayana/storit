"use client";

import { useState, useRef, useEffect } from "react";
import { ActionIcon, Group, Text, Box, Portal } from "@mantine/core";
import { MdClose, MdMinimize, MdOpenInFull } from "react-icons/md";
import { useVideoPlayerStore } from "@/store/useVideoPlayerStore";
import { useVideoPlaybackRecovery } from "../hooks/useVideoPlaybackRecovery";

export function FloatingVideoPlayer() {
  const { activeVideo, isMinimized, closeVideo, minimizeVideo, maximizeVideo } =
    useVideoPlayerStore();
  const [pos, setPos] = useState({ x: 20, y: 20 });
  const mousedownTargetRef = useRef<EventTarget | null>(null);

  const videoId = activeVideo?.id;
  const {
    aspectRatio,
    videoElementRef,
    playback,
    handlePlaybackError,
    handleTimeUpdate,
    handleLoadedMetadata,
  } = useVideoPlaybackRecovery(videoId, Boolean(videoId && activeVideo));

  const dragRef = useRef<{
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
  } | null>(null);

  useEffect(() => {
    if (videoElementRef.current && videoElementRef.current.currentTime > 0) {
      // no-op or sync if needed
    }
  }, [isMinimized, videoElementRef]);

  if (!activeVideo) {
    return null;
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialX: pos.x,
      initialY: pos.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: Math.max(0, dragRef.current.initialX - dx),
      y: Math.max(0, dragRef.current.initialY - dy),
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already lost
    }
  };

  const isPortrait = aspectRatio < 1;

  const floatingMaxWidth = isPortrait ? "180px" : "320px";
  const floatingMaxHeight = isPortrait ? "420px" : "270px";

  const modalMaxWidth = isPortrait ? "360px" : "640px";
  const modalMaxHeight = isPortrait ? "840px" : "540px";

  if (isMinimized) {
    return (
      <Portal>
        <Box
          style={{
            position: "fixed",
            bottom: `${pos.y}px`,
            right: `${pos.x}px`,
            zIndex: 1000,
            boxShadow: "var(--mantine-shadow-xl)",
            maxWidth: floatingMaxWidth,
            maxHeight: floatingMaxHeight,
            backgroundColor: "var(--app-surface-card)",
            borderRadius: "var(--mantine-radius-lg)",
            border: "1px solid var(--app-border-subtle)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Group
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              backgroundColor: "var(--app-surface-elevated)",
              borderBottom: "1px solid var(--app-border-subtle)",
              cursor: "grab",
              userSelect: "none",
              touchAction: "none",
            }}
            px="sm"
            py="xs"
            justify="space-between"
            gap="xs"
          >
            <Group gap="xs" style={{ overflow: "hidden", flex: 1 }}>
              <Text size="sm" fw={500} truncate>
                {activeVideo.title}
              </Text>
            </Group>

            <Group gap={4} style={{ flexShrink: 0 }} onPointerDown={(e) => e.stopPropagation()}>
              <ActionIcon
                variant="subtle"
                color="neutral"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  maximizeVideo();
                }}
                title="Expand"
              >
                <MdOpenInFull size={16} />
              </ActionIcon>
              <ActionIcon
                variant="subtle"
                color="error"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  closeVideo();
                }}
                title="Close"
              >
                <MdClose size={16} />
              </ActionIcon>
            </Group>
          </Group>

          <Box
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "var(--mantine-color-black)",
              overflow: "hidden",
              width: "100%",
              height: "100%",
              aspectRatio: `${aspectRatio}`,
            }}
          >
            <video
              ref={videoElementRef}
              src={playback?.url}
              controls
              autoPlay
              onError={handlePlaybackError}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              style={{
                backgroundColor: "var(--mantine-color-black)",
                display: "block",
                width: "100%",
                height: "100%",
                objectFit: "contain",
              }}
            >
              <track kind="captions" />
            </video>
          </Box>
        </Box>
      </Portal>
    );
  }

  return (
    <Portal>
      <Box
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "rgba(0, 0, 0, 0.6)",
        }}
        onMouseDown={(e) => {
          mousedownTargetRef.current = e.target;
        }}
        onMouseUp={(e) => {
          if (mousedownTargetRef.current === e.currentTarget && e.target === e.currentTarget) {
            minimizeVideo();
          }
          mousedownTargetRef.current = null;
        }}
      >
        <Box
          style={{
            backgroundColor: "var(--app-surface-card)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            borderRadius: "var(--mantine-radius-lg)",
            boxShadow: "var(--mantine-shadow-xl)",
            border: "1px solid var(--app-border-subtle)",
            aspectRatio: `${aspectRatio}`,
            maxWidth: modalMaxWidth,
            maxHeight: modalMaxHeight,
            width: "100%",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <Group
            style={{
              backgroundColor: "var(--app-surface-elevated)",
              borderBottom: "1px solid var(--app-border-subtle)",
              userSelect: "none",
            }}
            px="md"
            py="sm"
            justify="space-between"
            gap="xs"
          >
            <Group gap="xs" style={{ flex: 1, overflow: "hidden" }}>
              <Text size="md" fw={500} truncate>
                {activeVideo.title}
              </Text>
            </Group>

            <Group gap={8} style={{ flexShrink: 0 }}>
              <ActionIcon
                variant="subtle"
                color="neutral"
                size="md"
                onClick={(e) => {
                  e.stopPropagation();
                  minimizeVideo();
                }}
                title="Minimize"
              >
                <MdMinimize size={20} />
              </ActionIcon>
              <ActionIcon
                variant="subtle"
                color="error"
                size="md"
                onClick={(e) => {
                  e.stopPropagation();
                  closeVideo();
                }}
                title="Close"
              >
                <MdClose size={20} />
              </ActionIcon>
            </Group>
          </Group>

          <Box
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              backgroundColor: "var(--mantine-color-black)",
              aspectRatio: `${aspectRatio}`,
            }}
          >
            <video
              ref={videoElementRef}
              src={playback?.url}
              controls
              autoPlay
              onError={handlePlaybackError}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              style={{
                backgroundColor: "var(--mantine-color-black)",
                display: "block",
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
                margin: "auto",
              }}
            >
              <track kind="captions" />
            </video>
          </Box>
        </Box>
      </Box>
    </Portal>
  );
}
