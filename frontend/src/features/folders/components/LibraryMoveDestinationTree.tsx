"use client";

import { useMemo, useRef, useState } from "react";
import { ActionIcon, Box, Group, ScrollArea, Stack, Text, UnstyledButton } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { FiChevronDown, FiChevronRight, FiRefreshCw } from "react-icons/fi";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { getFolderTree, type FolderTreeNode } from "../api/libraryBrowse";
import { libraryBrowseKeys } from "../query/useLibraryBrowse";
import {
  getFolderTreeKeyboardTarget,
  getFolderTreePath,
  getMoveFolderOptions,
  getVisibleFolderTreeNodes,
} from "../utils/libraryBrowse";

interface LibraryMoveDestinationTreeProps {
  userId: string | null;
  nodes: FolderTreeNode[];
  itemId: string;
  currentParentId: string | null;
  itemType: "folder" | "media";
  selectedFolderId: string | null;
  maximumDepth?: number;
  maximumItemsPerFolder?: number;
  onSelect: (folderId: string) => void;
}

export function LibraryMoveDestinationTree({
  userId,
  nodes,
  itemId,
  currentParentId,
  itemType,
  selectedFolderId,
  maximumDepth,
  maximumItemsPerFolder,
  onSelect,
}: LibraryMoveDestinationTreeProps) {
  const queryClient = useQueryClient();
  const [additionalNodes, setAdditionalNodes] = useState<FolderTreeNode[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string> | null>(null);
  const [loadedParentIds, setLoadedParentIds] = useState<Set<string>>(new Set());
  const [loadingParentIds, setLoadingParentIds] = useState<Set<string>>(new Set());
  const [failedParentIds, setFailedParentIds] = useState<Set<string>>(new Set());
  const treeItemRefs = useRef(new Map<string, HTMLButtonElement>());
  const allNodes = useMemo(() => {
    const knownNodeIds = new Set(nodes.map((node) => node.id));
    return [...nodes, ...additionalNodes.filter((node) => !knownNodeIds.has(node.id))];
  }, [additionalNodes, nodes]);
  const rootNode = allNodes.find((node) => node.parentId === null);
  const defaultExpandedIds = new Set(rootNode ? [rootNode.id] : []);
  const currentExpandedIds = expandedIds ?? defaultExpandedIds;
  const visibleNodes = getVisibleFolderTreeNodes(allNodes, currentExpandedIds);
  const selectableIds = new Set(
    getMoveFolderOptions(
      allNodes,
      itemId,
      currentParentId,
      itemType,
      maximumDepth,
      maximumItemsPerFolder,
    ).map((option) => option.value),
  );
  const [focusedFolderId, setFocusedFolderId] = useState<string | null>(rootNode?.id ?? null);

  const focusTreeItem = (folderId: string) => {
    setFocusedFolderId(folderId);
    treeItemRefs.current.get(folderId)?.focus();
  };

  const addTreeNodes = (newNodes: FolderTreeNode[]) => {
    setAdditionalNodes((currentNodes) => {
      const currentNodeIds = new Set([
        ...nodes.map((node) => node.id),
        ...currentNodes.map((node) => node.id),
      ]);
      return [...currentNodes, ...newNodes.filter((node) => !currentNodeIds.has(node.id))];
    });
  };

  const loadChildren = async (parentId: string) => {
    setLoadingParentIds((currentIds) => new Set(currentIds).add(parentId));
    setFailedParentIds((currentIds) => {
      const nextIds = new Set(currentIds);
      nextIds.delete(parentId);
      return nextIds;
    });
    try {
      const childNodes = await queryClient.fetchQuery({
        queryKey: libraryBrowseKeys.tree(parentId, 1, userId),
        queryFn: () => getFolderTree(parentId, 1),
        staleTime: 30_000,
      });
      addTreeNodes(childNodes);
      setLoadedParentIds((currentIds) => new Set(currentIds).add(parentId));
    } catch {
      setFailedParentIds((currentIds) => new Set(currentIds).add(parentId));
    } finally {
      setLoadingParentIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.delete(parentId);
        return nextIds;
      });
    }
  };

  const toggleExpanded = async (node: FolderTreeNode) => {
    if (currentExpandedIds.has(node.id)) {
      setExpandedIds((currentIds) => {
        const nextIds = new Set(currentIds ?? defaultExpandedIds);
        nextIds.delete(node.id);
        return nextIds;
      });
      return;
    }
    setExpandedIds((currentIds) => new Set(currentIds ?? defaultExpandedIds).add(node.id));
    if (
      node.hasChildren &&
      !loadedParentIds.has(node.id) &&
      !allNodes.some((candidate) => candidate.parentId === node.id)
    ) {
      await loadChildren(node.id);
    }
  };

  const handleTreeItemKeyDown = (event: ReactKeyboardEvent, node: FolderTreeNode) => {
    const visibleFolderIds = visibleNodes.map((visibleNode) => visibleNode.id);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const nextFolderId = getFolderTreeKeyboardTarget(visibleFolderIds, node.id, event.key);
      if (nextFolderId) focusTreeItem(nextFolderId);
      return;
    }
    if (event.key === "ArrowRight" && node.hasChildren) {
      event.preventDefault();
      if (!currentExpandedIds.has(node.id)) {
        void toggleExpanded(node);
      } else {
        const firstChild = visibleNodes.find((candidate) => candidate.parentId === node.id);
        if (firstChild) focusTreeItem(firstChild.id);
      }
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (currentExpandedIds.has(node.id)) {
        void toggleExpanded(node);
      } else if (node.parentId) {
        focusTreeItem(node.parentId);
      }
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && selectableIds.has(node.id)) {
      event.preventDefault();
      onSelect(node.id);
    }
  };

  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        Destination folder
      </Text>
      <ScrollArea h={240} type="auto" offsetScrollbars>
        <Box role="tree" aria-label="Destination folders">
          {visibleNodes.map((node) => {
            const isExpanded = currentExpandedIds.has(node.id);
            const isSelectable = selectableIds.has(node.id);
            const isSelected = selectedFolderId === node.id;
            const pathTooltip = getFolderTreePath(allNodes, node.id);
            const hasLoadedChildren =
              loadedParentIds.has(node.id) ||
              allNodes.some((candidate) => candidate.parentId === node.id);
            return (
              <Box key={node.id} role="none">
                <Group gap={4} wrap="nowrap" pl={node.depth * 16}>
                  <ActionIcon
                    type="button"
                    variant="subtle"
                    color="gray"
                    size="sm"
                    aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
                    aria-expanded={isExpanded}
                    disabled={!node.hasChildren}
                    onClick={() => void toggleExpanded(node)}
                  >
                    {loadingParentIds.has(node.id) ? (
                      <FiRefreshCw size={13} />
                    ) : isExpanded ? (
                      <FiChevronDown size={14} />
                    ) : (
                      <FiChevronRight size={14} />
                    )}
                  </ActionIcon>
                  <UnstyledButton
                    type="button"
                    ref={(element) => {
                      if (element) treeItemRefs.current.set(node.id, element);
                      else treeItemRefs.current.delete(node.id);
                    }}
                    role="treeitem"
                    aria-expanded={node.hasChildren ? isExpanded : undefined}
                    aria-selected={isSelected}
                    aria-level={node.depth + 1}
                    tabIndex={
                      focusedFolderId === node.id ||
                      (focusedFolderId === null && visibleNodes[0]?.id === node.id)
                        ? 0
                        : -1
                    }
                    aria-disabled={!isSelectable}
                    title={pathTooltip}
                    onFocus={() => setFocusedFolderId(node.id)}
                    onKeyDown={(event) => handleTreeItemKeyDown(event, node)}
                    onClick={() => {
                      setFocusedFolderId(node.id);
                      if (isSelectable) onSelect(node.id);
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      borderRadius: 4,
                      padding: "6px 8px",
                      textAlign: "left",
                      background: isSelected ? "var(--mantine-color-blue-light)" : undefined,
                      opacity: isSelectable ? 1 : 0.55,
                    }}
                  >
                    <Text size="sm" truncate>
                      {node.name}
                    </Text>
                  </UnstyledButton>
                  {loadingParentIds.has(node.id) && <FiRefreshCw size={13} />}
                  {!loadingParentIds.has(node.id) && node.hasChildren && !hasLoadedChildren && (
                    <Text size="xs" c="dimmed">
                      …
                    </Text>
                  )}
                </Group>
                {failedParentIds.has(node.id) && (
                  <Group gap="xs" pl={(node.depth + 1) * 16} py={4}>
                    <Text size="xs" c="red">
                      Couldn&apos;t load folders.
                    </Text>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      size="sm"
                      aria-label={`Retry loading ${node.name}`}
                      onClick={() => void loadChildren(node.id)}
                    >
                      <FiRefreshCw size={13} />
                    </ActionIcon>
                  </Group>
                )}
              </Box>
            );
          })}
        </Box>
      </ScrollArea>
      {selectedFolderId && (
        <Text size="xs" c="dimmed" aria-live="polite">
          Selected: {getFolderTreePath(allNodes, selectedFolderId)}
        </Text>
      )}
    </Stack>
  );
}
