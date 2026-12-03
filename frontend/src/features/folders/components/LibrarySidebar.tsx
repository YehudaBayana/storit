"use client";

import { useEffect, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Skeleton,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { FiChevronDown, FiChevronRight, FiFolder, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { getFolderTree, type FolderTreeNode } from "../api/libraryBrowse";
import { libraryBrowseKeys, useLibraryFolderTree } from "../query/useLibraryBrowse";
import { useTrashBatchCount } from "../query/useFolders";

interface LibrarySidebarProps {
  currentFolderId: string | null;
  currentPathIds: string[];
  onNavigate: (folderId: string | null) => void;
  onOpenTrash: () => void;
}

export function LibrarySidebar({
  currentFolderId,
  currentPathIds,
  onNavigate,
  onOpenTrash,
}: LibrarySidebarProps) {
  const queryClient = useQueryClient();
  const treeQuery = useLibraryFolderTree(undefined, 2);
  const trashCountQuery = useTrashBatchCount();
  const [additionalTreeNodes, setAdditionalTreeNodes] = useState<FolderTreeNode[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string> | null>(null);
  const [loadedParents, setLoadedParents] = useState<Set<string>>(new Set());
  const [failedParents, setFailedParents] = useState<Set<string>>(new Set());
  const [loadingParents, setLoadingParents] = useState<Set<string>>(new Set());
  const treeNodes = [...(treeQuery.data ?? []), ...additionalTreeNodes];
  const rootNode = treeNodes.find((node) => node.depth === 0);
  const currentPathKey = currentPathIds.join("/");
  const defaultExpandedIds = new Set([...currentPathIds, ...(rootNode ? [rootNode.id] : [])]);

  useEffect(() => {
    if (!treeQuery.data || !currentPathKey) return;
    const pathIds = currentPathKey.split("/");
    const loadedParentIds = new Set(
      treeQuery.data
        .map((node) => node.parentId)
        .filter((parentId): parentId is string => Boolean(parentId)),
    );
    const missingParentIds = pathIds
      .slice(0, -1)
      .filter((parentId) => !loadedParentIds.has(parentId));
    void Promise.all(
      missingParentIds.map(async (parentId) => {
        try {
          const childNodes = await queryClient.fetchQuery({
            queryKey: libraryBrowseKeys.tree(parentId, 1),
            queryFn: () => getFolderTree(parentId, 1),
          });
          setAdditionalTreeNodes((current) => {
            const nodeIds = new Set([
              ...(treeQuery.data ?? []).map((node) => node.id),
              ...current.map((node) => node.id),
            ]);
            return [...current, ...childNodes.filter((node) => !nodeIds.has(node.id))];
          });
          setLoadedParents((current) => new Set(current).add(parentId));
        } catch {
          setFailedParents((current) => new Set(current).add(parentId));
        }
      }),
    );
  }, [currentPathKey, queryClient, treeQuery.data]);

  const loadChildren = async (nodeId: string) => {
    setLoadingParents((current) => new Set(current).add(nodeId));
    setFailedParents((current) => {
      const next = new Set(current);
      next.delete(nodeId);
      return next;
    });
    try {
      const childNodes = await queryClient.fetchQuery({
        queryKey: libraryBrowseKeys.tree(nodeId, 1),
        queryFn: () => getFolderTree(nodeId, 1),
      });
      setAdditionalTreeNodes((current) => {
        const nodeIds = new Set([
          ...(treeQuery.data ?? []).map((node) => node.id),
          ...current.map((node) => node.id),
        ]);
        return [...current, ...childNodes.filter((node) => !nodeIds.has(node.id))];
      });
      setLoadedParents((current) => new Set(current).add(nodeId));
    } catch {
      setFailedParents((current) => new Set(current).add(nodeId));
    } finally {
      setLoadingParents((current) => {
        const next = new Set(current);
        next.delete(nodeId);
        return next;
      });
    }
  };

  const toggleExpanded = async (node: FolderTreeNode) => {
    const currentExpandedIds = expandedIds ?? defaultExpandedIds;
    if (currentExpandedIds.has(node.id)) {
      setExpandedIds((current) => {
        const next = new Set(current ?? defaultExpandedIds);
        next.delete(node.id);
        return next;
      });
      return;
    }
    setExpandedIds((current) => new Set(current ?? defaultExpandedIds).add(node.id));
    if (
      node.hasChildren &&
      !loadedParents.has(node.id) &&
      !treeNodes.some((candidate) => candidate.parentId === node.id)
    ) {
      await loadChildren(node.id);
    }
  };

  const renderNode = (node: FolderTreeNode, depth: number): React.ReactNode => {
    const childNodes = treeNodes.filter((candidate) => candidate.parentId === node.id);
    const isExpanded = (expandedIds ?? defaultExpandedIds).has(node.id);
    const hasError = failedParents.has(node.id);
    return (
      <Box key={node.id}>
        <Group gap={4} wrap="nowrap" pl={depth * 14}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
            aria-expanded={isExpanded}
            disabled={!node.hasChildren}
            onClick={() => void toggleExpanded(node)}
          >
            {loadingParents.has(node.id) ? (
              <FiRefreshCw size={13} />
            ) : isExpanded ? (
              <FiChevronDown size={14} />
            ) : (
              <FiChevronRight size={14} />
            )}
          </ActionIcon>
          <UnstyledButton
            onClick={() => onNavigate(node.depth === 0 ? null : node.id)}
            aria-current={
              node.depth === 0
                ? currentFolderId === null
                  ? "page"
                  : undefined
                : currentFolderId === node.id
                  ? "page"
                  : undefined
            }
            style={{
              flex: 1,
              minWidth: 0,
              borderRadius: 4,
              padding: "6px 8px",
              textAlign: "left",
              background:
                (node.depth === 0 && currentFolderId === null) || currentFolderId === node.id
                  ? "var(--mantine-color-blue-light)"
                  : undefined,
            }}
          >
            <Group gap="xs" wrap="nowrap">
              <FiFolder size={14} />
              <Text size="sm" truncate>
                {node.name}
              </Text>
            </Group>
          </UnstyledButton>
          {node.childCount > 0 && (
            <Text size="xs" c="dimmed" pr={4}>
              {node.childCount}
            </Text>
          )}
        </Group>
        {hasError && (
          <Group gap="xs" pl={(depth + 1) * 14} py={4}>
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
        {isExpanded && childNodes.map((childNode) => renderNode(childNode, depth + 1))}
      </Box>
    );
  };

  return (
    <Stack gap="xs" h="100%" p="sm" style={{ overflowY: "auto" }}>
      <Text size="xs" fw={700} c="dimmed" px="sm" py={4}>
        LIBRARY
      </Text>
      {treeQuery.isLoading ? (
        <Stack gap="xs" px="sm">
          <Skeleton h={28} />
          <Skeleton h={28} />
          <Skeleton h={28} />
        </Stack>
      ) : treeQuery.isError ? (
        <Group px="sm" gap="xs">
          <Text size="sm" c="red">
            Couldn&apos;t load folders.
          </Text>
          <ActionIcon
            variant="subtle"
            color="red"
            aria-label="Retry loading library folders"
            onClick={() => void treeQuery.refetch()}
          >
            <FiRefreshCw size={14} />
          </ActionIcon>
        </Group>
      ) : rootNode ? (
        renderNode(rootNode, 0)
      ) : (
        <Text size="sm" c="dimmed" px="sm">
          No folders yet.
        </Text>
      )}
      <Box mt="auto" pt="sm">
        <UnstyledButton
          onClick={onOpenTrash}
          aria-label={`Trash${trashCountQuery.data ? `, ${trashCountQuery.data} batches` : ""}`}
          style={{ width: "100%", borderRadius: 4, padding: "8px 12px", textAlign: "left" }}
        >
          <Group gap="xs" justify="space-between">
            <Group gap="xs">
              <FiTrash2 size={15} />
              <Text size="sm">Trash</Text>
            </Group>
            {Boolean(trashCountQuery.data) && (
              <Badge size="sm" variant="light">
                {trashCountQuery.data}
              </Badge>
            )}
          </Group>
        </UnstyledButton>
      </Box>
    </Stack>
  );
}
