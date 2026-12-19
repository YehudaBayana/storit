"use client";

import { Menu } from "@mantine/core";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

interface LibraryItemContextMenuItemsProps {
  item: LibraryBrowseItem;
  selectedItemIds: Set<string>;
  selectedItems: LibraryBrowseItem[];
  onOpen: (item: LibraryBrowseItem) => void;
  onDetails: (item: LibraryBrowseItem) => void;
  onRename: (item: LibraryBrowseItem) => void;
  onMove: (item: LibraryBrowseItem) => void;
  onCut: (items: LibraryBrowseItem[]) => void;
  onTrash: (item: LibraryBrowseItem) => void;
  onTrashSelected: () => void;
  onClearSelection: () => void;
}

export function LibraryItemContextMenuItems({
  item,
  selectedItemIds,
  selectedItems,
  onOpen,
  onDetails,
  onRename,
  onMove,
  onCut,
  onTrash,
  onTrashSelected,
  onClearSelection,
}: LibraryItemContextMenuItemsProps) {
  const contextItems = selectedItemIds.has(item.id) ? selectedItems : [item];

  if (contextItems.length > 1) {
    return (
      <>
        <Menu.Item onClick={() => onMove(contextItems[0]!)}>
          Move {contextItems.length} items to...
        </Menu.Item>
        <Menu.Item onClick={() => onCut(contextItems)}>Cut {contextItems.length} items</Menu.Item>
        <Menu.Item color="red" onClick={onTrashSelected}>
          Move {contextItems.length} items to Trash
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item disabled title="Rename is available for one folder at a time.">
          Rename
        </Menu.Item>
        <Menu.Item onClick={onClearSelection}>Clear selection</Menu.Item>
      </>
    );
  }

  return (
    <>
      <Menu.Item onClick={() => onOpen(item)}>
        {item.item_type === "folder" ? "Open" : "Play"}
      </Menu.Item>
      <Menu.Item onClick={() => onDetails(item)}>Details</Menu.Item>
      {item.item_type === "folder" && <Menu.Item onClick={() => onRename(item)}>Rename</Menu.Item>}
      <Menu.Item onClick={() => onMove(item)}>Move to...</Menu.Item>
      <Menu.Item onClick={() => onCut([item])}>Cut</Menu.Item>
      <Menu.Item color="red" onClick={() => onTrash(item)}>
        Move to Trash
      </Menu.Item>
    </>
  );
}
