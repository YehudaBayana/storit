"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Group, Stack, Text } from "@mantine/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { KeyboardEvent, MouseEvent, ReactNode, RefObject } from "react";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useLibraryMarqueeSelection } from "../hooks/useLibraryMarqueeSelection";
import {
  LIBRARY_GRID_GAP,
  getLibraryGridColumnCount,
  type LibraryViewMode,
} from "../utils/libraryBrowse";
import { LibraryItemCard } from "./LibraryItemCard";

const VIRTUALIZATION_THRESHOLD = 100;

export type LibraryFolderEditorState =
  | { kind: "create"; error: string | null; idempotencyKey: string }
  | { kind: "rename"; item: LibraryBrowseItem; error: string | null };

interface LibraryItemCollectionProps {
  items: LibraryBrowseItem[];
  totalItemCount: number;
  scrollElementRef: RefObject<HTMLElement | null>;
  viewMode: LibraryViewMode;
  currentFolderName: string;
  focusedItemId: string | null;
  activeFocusedItemId: string | null;
  selectedItemIds: Set<string>;
  cutItemIds: Set<string>;
  isSelectionMode: boolean;
  showItemPath?: boolean;
  folderEditor: LibraryFolderEditorState | null;
  mutationName: string;
  maxNameLength: number;
  isCreatePending: boolean;
  isRenamePending: boolean;
  onSetItemRef: (itemId: string, element: HTMLButtonElement | null) => void;
  onRegisterVirtualFocus: (focusItem: ((itemId: string) => void) | null) => void;
  onFocusItem: (item: LibraryBrowseItem) => void;
  onItemKeyDown: (event: KeyboardEvent<HTMLButtonElement>, item: LibraryBrowseItem) => void;
  onEditValueChange: (value: string) => void;
  onCreateSubmit: () => void;
  onRenameSubmit: () => void;
  onEditCancel: () => void;
  onOpen: (item: LibraryBrowseItem) => void;
  onSelect: (item: LibraryBrowseItem, event?: MouseEvent) => void;
  onApplyMarqueeSelection?: (selectedIds: Set<string>, limitReached: boolean) => void;
  onClearSelection: () => void;
  onContextMenu: (item: LibraryBrowseItem) => void;
  renderContextMenu: (item: LibraryBrowseItem) => ReactNode;
  onRename: (item: LibraryBrowseItem) => void;
  onMove: (item: LibraryBrowseItem) => void;
  onTrash: (item: LibraryBrowseItem) => void;
}

export function LibraryItemCollection({
  items,
  totalItemCount,
  scrollElementRef,
  viewMode,
  currentFolderName,
  focusedItemId,
  activeFocusedItemId,
  selectedItemIds,
  cutItemIds,
  isSelectionMode,
  showItemPath = false,
  folderEditor,
  mutationName,
  maxNameLength,
  isCreatePending,
  isRenamePending,
  onSetItemRef,
  onRegisterVirtualFocus,
  onFocusItem,
  onItemKeyDown,
  onEditValueChange,
  onCreateSubmit,
  onRenameSubmit,
  onEditCancel,
  onOpen,
  onSelect,
  onApplyMarqueeSelection,
  onClearSelection,
  onContextMenu,
  renderContextMenu,
  onRename,
  onMove,
  onTrash,
}: LibraryItemCollectionProps) {
  const collectionElementRef = useRef<HTMLDivElement | null>(null);
  const itemElementRefs = useRef(new Map<string, HTMLButtonElement>());
  const [collectionWidth, setCollectionWidth] = useState(0);
  const [pendingFocusItemId, setPendingFocusItemId] = useState<string | null>(null);
  const isVirtualized = items.length > VIRTUALIZATION_THRESHOLD;
  const columnCount = viewMode === "grid" ? getLibraryGridColumnCount(collectionWidth) : 1;
  const rowCount = viewMode === "grid" ? Math.ceil(items.length / columnCount) : items.length;
  const scrollMargin = (() => {
    const scrollElement = scrollElementRef.current;
    const collectionElement = collectionElementRef.current;
    if (!scrollElement || !collectionElement) return 0;
    return (
      collectionElement.getBoundingClientRect().top -
      scrollElement.getBoundingClientRect().top +
      scrollElement.scrollTop
    );
  })();
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: isVirtualized ? rowCount : 0,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: () => (viewMode === "grid" ? 220 : 64),
    overscan: 5,
    scrollMargin,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const virtualContentHeight = Math.max(0, virtualizer.getTotalSize() - scrollMargin);

  const handleMarqueeSelection = useCallback(
    (nextIds: Set<string>, _limitReached: boolean) => {
      if (onApplyMarqueeSelection) {
        onApplyMarqueeSelection(nextIds, _limitReached);
        return;
      }
      onClearSelection();
      for (const id of nextIds) {
        const match = items.find((item) => item.id === id);
        if (match)
          onSelect(match, {
            ctrlKey: true,
            metaKey: false,
            shiftKey: false,
            stopPropagation: () => {},
          } as MouseEvent);
      }
    },
    [items, onApplyMarqueeSelection, onClearSelection, onSelect],
  );

  const marquee = useLibraryMarqueeSelection({
    containerRef: collectionElementRef,
    disabled: folderEditor !== null || isSelectionMode,
    selectedItemIds,
    onApplyMarqueeSelection: handleMarqueeSelection,
  });

  useEffect(() => {
    const collectionElement = collectionElementRef.current;
    if (!collectionElement) return;
    const measureWidth = () => setCollectionWidth(collectionElement.getBoundingClientRect().width);
    measureWidth();
    if (typeof ResizeObserver === "undefined") return;
    const resizeObserver = new ResizeObserver(measureWidth);
    resizeObserver.observe(collectionElement);
    return () => resizeObserver.disconnect();
  }, []);

  const focusItemById = useCallback(
    (itemId: string) => {
      const itemIndex = items.findIndex((item) => item.id === itemId);
      if (itemIndex < 0) return;
      const itemElement = itemElementRefs.current.get(itemId);
      if (itemElement) {
        itemElement.focus();
        return;
      }
      if (!isVirtualized) return;
      setPendingFocusItemId(itemId);
      virtualizer.scrollToIndex(
        viewMode === "grid" ? Math.floor(itemIndex / columnCount) : itemIndex,
        { align: "auto" },
      );
    },
    [columnCount, isVirtualized, items, viewMode, virtualizer],
  );

  useEffect(() => {
    onRegisterVirtualFocus(focusItemById);
    return () => onRegisterVirtualFocus(null);
  }, [focusItemById, onRegisterVirtualFocus]);

  useEffect(() => {
    if (!pendingFocusItemId) return;
    const itemElement = itemElementRefs.current.get(pendingFocusItemId);
    if (!itemElement) return;
    itemElement.focus();
    setPendingFocusItemId(null);
  }, [pendingFocusItemId, virtualRows]);

  const clearSelectionFromBackground = (event: MouseEvent<HTMLElement>) => {
    if (marquee.suppressNextClickRef.current) return;
    if (event.target === event.currentTarget) onClearSelection();
  };

  const renderMarqueeOverlay = () => {
    if (!marquee.isMarqueeActive || !marquee.marqueeRect) return null;
    return (
      <Box
        data-testid="marquee-selection-rect"
        style={{
          position: "absolute",
          left: marquee.marqueeRect.left,
          top: marquee.marqueeRect.top,
          width: marquee.marqueeRect.width,
          height: marquee.marqueeRect.height,
          border: "1px solid var(--mantine-color-blue-6)",
          backgroundColor: "color-mix(in srgb, var(--mantine-color-blue-6) 16%, transparent)",
          pointerEvents: "none",
          zIndex: 20,
        }}
      />
    );
  };

  const renderItem = (item: LibraryBrowseItem, itemIndex: number) => {
    const isPendingFolder = item.id === "__creating_folder__";
    const isRenamingItem = folderEditor?.kind === "rename" && folderEditor.item.id === item.id;
    const isEditingItem = isPendingFolder || isRenamingItem;

    return (
      <Box role="presentation" key={item.id} data-library-item-id={item.id}>
        <LibraryItemCard
          item={item}
          viewMode={viewMode}
          isFocused={focusedItemId === item.id}
          isSelected={selectedItemIds.has(item.id)}
          isCut={cutItemIds.has(item.id)}
          isSelectionMode={isSelectionMode}
          showItemPath={showItemPath}
          primaryActionRef={(element) => {
            if (element) itemElementRefs.current.set(item.id, element);
            else itemElementRefs.current.delete(item.id);
            onSetItemRef(item.id, element);
          }}
          primaryActionTabIndex={activeFocusedItemId === item.id ? 0 : -1}
          positionInSet={itemIndex + 1}
          setSize={totalItemCount}
          onPrimaryActionFocus={() => onFocusItem(item)}
          onPrimaryActionKeyDown={(event) => onItemKeyDown(event, item)}
          onSelect={(event) => onSelect(item, event)}
          onContextMenu={() => onContextMenu(item)}
          contextMenuContent={renderContextMenu(item)}
          isEditingFolder={isEditingItem}
          editValue={mutationName}
          maxNameLength={maxNameLength}
          editError={isEditingItem ? (folderEditor?.error ?? null) : null}
          isEditPending={isPendingFolder ? isCreatePending : isRenamingItem && isRenamePending}
          onEditValueChange={onEditValueChange}
          onEditSubmit={isPendingFolder ? onCreateSubmit : onRenameSubmit}
          onEditCancel={onEditCancel}
          onOpen={() => !isPendingFolder && onOpen(item)}
          onRename={() => onRename(item)}
          onMove={() => onMove(item)}
          onTrash={() => onTrash(item)}
        />
      </Box>
    );
  };

  const virtualRowsContent = virtualRows.map((virtualRow) => {
    const firstItemIndex = viewMode === "grid" ? virtualRow.index * columnCount : virtualRow.index;
    const rowItems =
      viewMode === "grid"
        ? items.slice(firstItemIndex, firstItemIndex + columnCount)
        : [items[firstItemIndex]].filter((item): item is LibraryBrowseItem => item !== undefined);
    return (
      <Box
        key={virtualRow.key}
        role="presentation"
        data-index={virtualRow.index}
        ref={virtualizer.measureElement}
        onClick={clearSelectionFromBackground}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          transform: `translateY(${virtualRow.start - scrollMargin}px)`,
          display: viewMode === "grid" ? "grid" : undefined,
          gridTemplateColumns:
            viewMode === "grid" ? `repeat(${columnCount}, minmax(0, 1fr))` : undefined,
          gap: viewMode === "grid" ? LIBRARY_GRID_GAP : undefined,
        }}
      >
        {rowItems.map((item, rowItemIndex) => renderItem(item, firstItemIndex + rowItemIndex))}
      </Box>
    );
  });

  if (viewMode === "grid") {
    return (
      <Box
        ref={collectionElementRef}
        role="listbox"
        data-library-item-collection
        aria-label={`${currentFolderName} contents`}
        aria-multiselectable
        onPointerDown={marquee.handlePointerDown}
        onClick={clearSelectionFromBackground}
        style={
          isVirtualized
            ? { position: "relative", height: virtualContentHeight, userSelect: "none" }
            : {
                position: "relative",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                gap: LIBRARY_GRID_GAP,
                userSelect: "none",
              }
        }
      >
        {renderMarqueeOverlay()}
        {isVirtualized
          ? virtualRowsContent
          : items.map((item, itemIndex) => renderItem(item, itemIndex))}
      </Box>
    );
  }

  return (
    <Stack gap={0}>
      <Group wrap="nowrap" gap="md" px={10} pb="xs">
        <Text size="xs" fw={700} c="dimmed" style={{ flex: 1 }}>
          NAME
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={130}>
          TYPE
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={90} ta="right">
          SIZE
        </Text>
        <Text size="xs" fw={700} c="dimmed" w={110}>
          MODIFIED
        </Text>
      </Group>
      <Box
        ref={collectionElementRef}
        role="listbox"
        data-library-item-collection
        aria-label={`${currentFolderName} contents`}
        aria-multiselectable
        onPointerDown={marquee.handlePointerDown}
        onClick={clearSelectionFromBackground}
        style={
          isVirtualized
            ? { position: "relative", height: virtualContentHeight, userSelect: "none" }
            : { position: "relative", userSelect: "none" }
        }
      >
        {renderMarqueeOverlay()}
        {isVirtualized ? (
          virtualRowsContent
        ) : (
          <Stack gap={0}>{items.map((item, itemIndex) => renderItem(item, itemIndex))}</Stack>
        )}
      </Box>
    </Stack>
  );
}
