"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Menu,
  Skeleton,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { FiChevronDown, FiChevronRight, FiFolder, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { getFolderTree, type FolderTreeNode } from "../api/libraryBrowse";
import { useCloseOnViewportChange } from "../hooks/useCloseOnViewportChange";
import { libraryBrowseKeys, useLibraryFolderTree } from "../query/useLibraryBrowse";
import { useTrashBatchCount } from "../query/useFolders";
import { dispatchKeyboardContextMenu } from "../utils/libraryBrowse";
import type { LibraryDragPayload } from "../utils/dragAndDrop";

interface LibrarySidebarProps {
  userId: string | null;
  currentFolderId: string | null;
  currentPathIds: string[];
  onNavigate: (folderId: string | null) => void;
  onOpenTrash: () => void;
  onCreateFolderInsideRoot: (rootFolderId: string) => void;
  dragPayload?: LibraryDragPayload | null;
  hoverTargetKey?: string | null;
  isOverTrash?: boolean;
  onDragHoverTarget?: (
    target: {
      key: string;
      folderId: string | null;
      label: string;
      isTrashTarget?: boolean;
    } | null,
  ) => void;
  onDropOnTarget?: (targetFolderId: string | null, options?: { isTrashTarget?: boolean }) => void;
}

export function LibrarySidebar({
  userId,
  currentFolderId,
  currentPathIds,
  onNavigate,
  onOpenTrash,
  onCreateFolderInsideRoot,
  dragPayload = null,
  hoverTargetKey = null,
  isOverTrash = false,
  onDragHoverTarget,
  onDropOnTarget,
}: LibrarySidebarProps) {
  const queryClient = useQueryClient();
  const treeQuery = useLibraryFolderTree(undefined, 2, true, userId);
  const trashCountQuery = useTrashBatchCount();
  const [additionalTreeNodes, setAdditionalTreeNodes] = useState<FolderTreeNode[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string> | null>(null);
  const [loadedParents, setLoadedParents] = useState<Set<string>>(new Set());
  const [failedParents, setFailedParents] = useState<Set<string>>(new Set());
  const [loadingParents, setLoadingParents] = useState<Set<string>>(new Set());
  const [rootContextMenuOpened, setRootContextMenuOpened] = useState(false);
  const [focusedTreeNode, setFocusedTreeNode] = useState<{
    folderId: string | null;
    nodeId: string;
  } | null>(null);
  const treeNodeRefs = useRef(new Map<string, HTMLElement>());
  const prefetchTimeoutsRef = useRef(new Map<string, number>());
  const hoveredNodeIdsRef = useRef(new Set<string>());
  const focusedNodeIdsRef = useRef(new Set<string>());
  const dragExpandTimeoutRef = useRef<number | null>(null);
  const dragExpandNodeIdRef = useRef<string | null>(null);
  const treeNodes = useMemo(
    () => [...(treeQuery.data ?? []), ...additionalTreeNodes],
    [additionalTreeNodes, treeQuery.data],
  );
  const rootNode = treeNodes.find((node) => node.depth === 0);
  const currentPathKey = currentPathIds.join("/");
  const defaultExpandedIds = useMemo(
    () =>
      new Set([
        ...(currentPathKey ? currentPathKey.split("/") : []),
        ...(rootNode ? [rootNode.id] : []),
      ]),
    [currentPathKey, rootNode],
  );
  const expandedTreeNodes = useMemo(
    () => expandedIds ?? defaultExpandedIds,
    [defaultExpandedIds, expandedIds],
  );
  const activeTreeNodeId =
    (focusedTreeNode?.folderId === currentFolderId ? focusedTreeNode.nodeId : null) ??
    currentFolderId ??
    rootNode?.id ??
    null;
  const visibleTreeNodes = useMemo(() => {
    const visibleNodes: FolderTreeNode[] = [];
    const appendVisibleNodes = (parentId: string | null) => {
      treeNodes
        .filter((node) => node.parentId === parentId)
        .forEach((node) => {
          visibleNodes.push(node);
          if (expandedTreeNodes.has(node.id)) appendVisibleNodes(node.id);
        });
    };
    appendVisibleNodes(null);
    return visibleNodes;
  }, [expandedTreeNodes, treeNodes]);

  const cancelTreePrefetch = (nodeId: string) => {
    if (hoveredNodeIdsRef.current.has(nodeId) || focusedNodeIdsRef.current.has(nodeId)) return;
    const timeoutId = prefetchTimeoutsRef.current.get(nodeId);
    if (timeoutId === undefined) return;
    window.clearTimeout(timeoutId);
    prefetchTimeoutsRef.current.delete(nodeId);
  };

  const scheduleTreePrefetch = (node: FolderTreeNode) => {
    if (
      !node.hasChildren ||
      loadedParents.has(node.id) ||
      treeNodes.some((candidate) => candidate.parentId === node.id) ||
      prefetchTimeoutsRef.current.has(node.id)
    ) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      prefetchTimeoutsRef.current.delete(node.id);
      void queryClient.prefetchQuery({
        queryKey: libraryBrowseKeys.tree(node.id, 1, userId),
        queryFn: () => getFolderTree(node.id, 1),
        staleTime: 30_000,
      });
    }, 150);
    prefetchTimeoutsRef.current.set(node.id, timeoutId);
  };

  const handleTreeNodeMouseEnter = (node: FolderTreeNode) => {
    hoveredNodeIdsRef.current.add(node.id);
    scheduleTreePrefetch(node);
  };

  const handleTreeNodeMouseLeave = (nodeId: string) => {
    hoveredNodeIdsRef.current.delete(nodeId);
    cancelTreePrefetch(nodeId);
  };

  const handleTreeNodeFocus = (node: FolderTreeNode) => {
    focusedNodeIdsRef.current.add(node.id);
    setFocusedTreeNode({ folderId: currentFolderId, nodeId: node.id });
    scheduleTreePrefetch(node);
  };

  const handleTreeNodeBlur = (nodeId: string) => {
    focusedNodeIdsRef.current.delete(nodeId);
    cancelTreePrefetch(nodeId);
  };

  useEffect(
    () => () => {
      prefetchTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      prefetchTimeoutsRef.current.clear();
      if (dragExpandTimeoutRef.current !== null) {
        window.clearTimeout(dragExpandTimeoutRef.current);
        dragExpandTimeoutRef.current = null;
      }
    },
    [],
  );

  const closeRootContextMenu = useCallback(() => setRootContextMenuOpened(false), []);
  useCloseOnViewportChange(rootContextMenuOpened, closeRootContextMenu);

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
            queryKey: libraryBrowseKeys.tree(parentId, 1, userId),
            queryFn: () => getFolderTree(parentId, 1),
            staleTime: 30_000,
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
  }, [currentPathKey, queryClient, treeQuery.data, userId]);

  const loadChildren = useCallback(
    async (nodeId: string) => {
      setLoadingParents((current) => new Set(current).add(nodeId));
      setFailedParents((current) => {
        const next = new Set(current);
        next.delete(nodeId);
        return next;
      });
      try {
        const childNodes = await queryClient.fetchQuery({
          queryKey: libraryBrowseKeys.tree(nodeId, 1, userId),
          queryFn: () => getFolderTree(nodeId, 1),
          staleTime: 30_000,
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
    },
    [queryClient, treeQuery.data, userId],
  );

  const toggleExpanded = useCallback(
    async (node: FolderTreeNode) => {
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
    },
    [defaultExpandedIds, expandedIds, loadChildren, loadedParents, treeNodes],
  );

  const clearDragExpandTimer = useCallback(() => {
    if (dragExpandTimeoutRef.current !== null) {
      window.clearTimeout(dragExpandTimeoutRef.current);
      dragExpandTimeoutRef.current = null;
    }
    dragExpandNodeIdRef.current = null;
  }, []);

  const scheduleDragExpand = useCallback(
    (node: FolderTreeNode) => {
      if (!dragPayload || !node.hasChildren) return;
      if (expandedTreeNodes.has(node.id)) return;
      if (dragExpandNodeIdRef.current === node.id) return;
      clearDragExpandTimer();
      dragExpandNodeIdRef.current = node.id;
      dragExpandTimeoutRef.current = window.setTimeout(() => {
        dragExpandTimeoutRef.current = null;
        dragExpandNodeIdRef.current = null;
        void toggleExpanded(node);
      }, 650);
    },
    [clearDragExpandTimer, dragPayload, expandedTreeNodes, toggleExpanded],
  );

  useEffect(() => {
    if (!dragPayload) {
      clearDragExpandTimer();
    }
  }, [clearDragExpandTimer, dragPayload]);

  const focusTreeNode = (nodeId: string) => {
    setFocusedTreeNode({ folderId: currentFolderId, nodeId });
    treeNodeRefs.current.get(nodeId)?.focus();
  };

  const handleTreeItemKeyDown = (event: React.KeyboardEvent, node: FolderTreeNode) => {
    const visibleNodeIndex = visibleTreeNodes.findIndex(
      (visibleNode) => visibleNode.id === node.id,
    );
    const childNodes = treeNodes.filter((candidate) => candidate.parentId === node.id);
    const isExpanded = expandedTreeNodes.has(node.id);

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const nextNode = visibleTreeNodes[visibleNodeIndex + 1];
        if (nextNode) focusTreeNode(nextNode.id);
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        const previousNode = visibleTreeNodes[visibleNodeIndex - 1];
        if (previousNode) focusTreeNode(previousNode.id);
        break;
      }
      case "ArrowRight":
        event.preventDefault();
        if (node.hasChildren && !isExpanded) {
          void toggleExpanded(node);
        } else if (isExpanded && childNodes[0]) {
          focusTreeNode(childNodes[0].id);
        }
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (node.hasChildren && isExpanded) {
          void toggleExpanded(node);
        } else if (node.parentId) {
          focusTreeNode(node.parentId);
        }
        break;
      case "Home":
        event.preventDefault();
        if (visibleTreeNodes[0]) focusTreeNode(visibleTreeNodes[0].id);
        break;
      case "End":
        event.preventDefault();
        if (visibleTreeNodes.length > 0) {
          focusTreeNode(visibleTreeNodes[visibleTreeNodes.length - 1].id);
        }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        onNavigate(node.depth === 0 ? null : node.id);
        break;
    }
  };

  const renderNode = (node: FolderTreeNode, depth: number): React.ReactNode => {
    const childNodes = treeNodes.filter((candidate) => candidate.parentId === node.id);
    const isExpanded = expandedTreeNodes.has(node.id);
    const hasError = failedParents.has(node.id);
    const targetKey = `folder:${node.id}`;
    const isDragHovered = Boolean(dragPayload) && hoverTargetKey === targetKey;
    return (
      <Box key={node.id} role="none">
        <Group gap={4} wrap="nowrap" pl={depth * 14}>
          <Box
            aria-hidden="true"
            onClick={() => {
              if (node.hasChildren) void toggleExpanded(node);
            }}
            style={{
              width: 28,
              height: 28,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "0 0 auto",
              cursor: node.hasChildren ? "pointer" : "default",
            }}
          >
            {loadingParents.has(node.id) ? (
              <FiRefreshCw size={13} />
            ) : isExpanded ? (
              <FiChevronDown size={14} />
            ) : (
              <FiChevronRight size={14} />
            )}
          </Box>
          {node.depth === 0 ? (
            <Menu
              opened={rootContextMenuOpened}
              onChange={setRootContextMenuOpened}
              position="bottom-start"
              withinPortal
              returnFocus
              loop
              styles={{ item: { minHeight: 44 } }}
            >
              <Menu.ContextMenu>
                <UnstyledButton
                  role="treeitem"
                  data-drop-target-key={targetKey}
                  data-drop-folder-id={node.id}
                  data-drop-label={node.name}
                  aria-label={node.name}
                  aria-level={depth + 1}
                  aria-expanded={node.hasChildren ? isExpanded : undefined}
                  aria-selected={currentFolderId === null}
                  onClick={() => onNavigate(null)}
                  onFocus={() => handleTreeNodeFocus(node)}
                  onMouseEnter={() => {
                    handleTreeNodeMouseEnter(node);
                    if (dragPayload) {
                      onDragHoverTarget?.({
                        key: targetKey,
                        folderId: node.id,
                        label: node.name,
                      });
                      scheduleDragExpand(node);
                    }
                  }}
                  onMouseLeave={() => {
                    handleTreeNodeMouseLeave(node.id);
                    if (dragPayload && hoverTargetKey === targetKey) {
                      clearDragExpandTimer();
                      onDragHoverTarget?.(null);
                    }
                  }}
                  onMouseUp={() => {
                    if (dragPayload) {
                      clearDragExpandTimer();
                      onDropOnTarget?.(node.id);
                    }
                  }}
                  onBlur={() => handleTreeNodeBlur(node.id)}
                  onKeyDown={(event) => {
                    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                      event.preventDefault();
                      dispatchKeyboardContextMenu(event.currentTarget);
                      return;
                    }
                    handleTreeItemKeyDown(event, node);
                  }}
                  ref={(element) => {
                    if (element) treeNodeRefs.current.set(node.id, element);
                    else treeNodeRefs.current.delete(node.id);
                  }}
                  tabIndex={activeTreeNodeId === node.id ? 0 : -1}
                  aria-current={currentFolderId === null ? "page" : undefined}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    borderRadius: 4,
                    padding: "6px 8px",
                    textAlign: "left",
                    cursor: "pointer",
                    outline: isDragHovered ? "2px solid var(--mantine-color-blue-6)" : undefined,
                    background: isDragHovered
                      ? "var(--mantine-color-blue-light)"
                      : currentFolderId === null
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
              </Menu.ContextMenu>
              <Menu.Dropdown styles={{ dropdown: { maxHeight: 320, overflowY: "auto" } }}>
                <Menu.Item onClick={() => onNavigate(null)}>Open</Menu.Item>
                <Menu.Item onClick={() => onCreateFolderInsideRoot(node.id)}>
                  New Folder Inside
                </Menu.Item>
                <Menu.Item disabled title="The root folder cannot be moved.">
                  Move to...
                </Menu.Item>
                <Menu.Item disabled title="The root folder cannot be renamed.">
                  Rename
                </Menu.Item>
                <Menu.Item disabled title="The root folder cannot be moved to Trash.">
                  Move to Trash
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          ) : (
            <UnstyledButton
              role="treeitem"
              data-drop-target-key={targetKey}
              data-drop-folder-id={node.id}
              data-drop-label={node.name}
              aria-label={node.name}
              aria-level={depth + 1}
              aria-expanded={node.hasChildren ? isExpanded : undefined}
              aria-selected={currentFolderId === node.id}
              onClick={() => onNavigate(node.id)}
              onFocus={() => handleTreeNodeFocus(node)}
              onMouseEnter={() => {
                handleTreeNodeMouseEnter(node);
                if (dragPayload) {
                  onDragHoverTarget?.({
                    key: targetKey,
                    folderId: node.id,
                    label: node.name,
                  });
                  scheduleDragExpand(node);
                }
              }}
              onMouseLeave={() => {
                handleTreeNodeMouseLeave(node.id);
                if (dragPayload && hoverTargetKey === targetKey) {
                  clearDragExpandTimer();
                  onDragHoverTarget?.(null);
                }
              }}
              onMouseUp={() => {
                if (dragPayload) {
                  clearDragExpandTimer();
                  onDropOnTarget?.(node.id);
                }
              }}
              onBlur={() => handleTreeNodeBlur(node.id)}
              onKeyDown={(event) => handleTreeItemKeyDown(event, node)}
              ref={(element) => {
                if (element) treeNodeRefs.current.set(node.id, element);
                else treeNodeRefs.current.delete(node.id);
              }}
              tabIndex={activeTreeNodeId === node.id ? 0 : -1}
              aria-current={currentFolderId === node.id ? "page" : undefined}
              style={{
                flex: 1,
                minWidth: 0,
                borderRadius: 4,
                padding: "6px 8px",
                textAlign: "left",
                cursor: "pointer",
                outline: isDragHovered ? "2px solid var(--mantine-color-blue-6)" : undefined,
                background: isDragHovered
                  ? "var(--mantine-color-blue-light)"
                  : currentFolderId === node.id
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
          )}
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
        {isExpanded && (
          <Box role="group">{childNodes.map((childNode) => renderNode(childNode, depth + 1))}</Box>
        )}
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
        <Box role="tree" aria-label="Library folders">
          {renderNode(rootNode, 0)}
        </Box>
      ) : (
        <Text size="sm" c="dimmed" px="sm">
          No folders yet.
        </Text>
      )}
      <Box mt="auto" pt="sm">
        <UnstyledButton
          data-drop-target-key="trash"
          data-drop-trash="true"
          data-drop-label="Trash"
          onClick={onOpenTrash}
          onMouseEnter={() => {
            if (dragPayload) {
              onDragHoverTarget?.({
                key: "trash",
                folderId: null,
                label: "Trash",
                isTrashTarget: true,
              });
            }
          }}
          onMouseLeave={() => {
            if (dragPayload && isOverTrash) {
              onDragHoverTarget?.(null);
            }
          }}
          onMouseUp={() => {
            if (dragPayload) {
              onDropOnTarget?.(null, { isTrashTarget: true });
            }
          }}
          aria-label={`Trash${trashCountQuery.data ? `, ${trashCountQuery.data} batches` : ""}`}
          style={{
            width: "100%",
            borderRadius: 4,
            padding: "8px 12px",
            textAlign: "left",
            outline: isOverTrash ? "2px solid var(--mantine-color-red-6)" : undefined,
            background: isOverTrash ? "var(--mantine-color-red-light)" : undefined,
          }}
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
