"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Box, Drawer, Group, UnstyledButton } from "@mantine/core";
import { LibrarySidebar } from "./LibrarySidebar";

interface LibrarySidebarShellProps {
  userId: string | null;
  currentFolderId: string | null;
  currentPathIds: string[];
  isMobile: boolean;
  mobileSidebarOpen: boolean;
  onCloseMobileSidebar: () => void;
  onNavigate: (targetFolderId: string | null) => void;
  onOpenTrash: () => void;
  onCreateFolderInsideRoot: (rootFolderId: string) => void;
}

export function LibrarySidebarShell({
  userId,
  currentFolderId,
  currentPathIds,
  isMobile,
  mobileSidebarOpen,
  onCloseMobileSidebar,
  onNavigate,
  onOpenTrash,
  onCreateFolderInsideRoot,
}: LibrarySidebarShellProps) {
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const resizeStart = useRef<{ pointerX: number; width: number } | null>(null);

  useEffect(() => {
    if (!isResizingSidebar) return;
    const handlePointerMove = (event: PointerEvent) => {
      if (!resizeStart.current) return;
      setSidebarWidth(
        Math.min(
          360,
          Math.max(200, resizeStart.current.width + event.clientX - resizeStart.current.pointerX),
        ),
      );
    };
    const handlePointerUp = () => {
      setIsResizingSidebar(false);
      resizeStart.current = null;
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isResizingSidebar]);

  const startSidebarResize = (event: ReactPointerEvent) => {
    event.preventDefault();
    resizeStart.current = { pointerX: event.clientX, width: sidebarWidth };
    setIsResizingSidebar(true);
  };

  const sidebar = (
    <LibrarySidebar
      key={`${userId ?? "anonymous"}:${currentFolderId ?? "library-root"}`}
      userId={userId}
      currentFolderId={currentFolderId}
      currentPathIds={currentPathIds}
      onNavigate={onNavigate}
      onOpenTrash={onOpenTrash}
      onCreateFolderInsideRoot={onCreateFolderInsideRoot}
    />
  );

  if (isMobile) {
    return (
      <Drawer
        opened={mobileSidebarOpen}
        onClose={onCloseMobileSidebar}
        title="Folders"
        position="left"
        size={280}
      >
        {sidebar}
      </Drawer>
    );
  }

  return (
    <Group gap={0} align="stretch" h="100%" wrap="nowrap">
      <Box
        component="aside"
        aria-label="Library folders"
        style={{ width: sidebarWidth, minWidth: 200, maxWidth: 360, flex: "0 0 auto" }}
      >
        {sidebar}
      </Box>
      <UnstyledButton
        aria-label="Resize folder sidebar"
        role="separator"
        aria-orientation="vertical"
        aria-valuemin={200}
        aria-valuemax={360}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={startSidebarResize}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            setSidebarWidth((width) => Math.max(200, width - 10));
          }
          if (event.key === "ArrowRight") {
            setSidebarWidth((width) => Math.min(360, width + 10));
          }
        }}
        style={{
          width: 5,
          height: "100%",
          cursor: "col-resize",
          background: isResizingSidebar
            ? "var(--mantine-color-blue-5)"
            : "var(--mantine-color-default-border)",
        }}
      />
    </Group>
  );
}
