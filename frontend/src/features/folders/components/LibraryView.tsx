"use client";

import { useCallback } from "react";
import { Box, Button, Group, Menu, Skeleton, Stack, Text } from "@mantine/core";
import { FiRefreshCw } from "react-icons/fi";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useLibraryViewController } from "../hooks/useLibraryViewController";
import { LibrarySidebarShell } from "./LibrarySidebarShell";
import { LibrarySelectionBar } from "./LibrarySelectionBar";
import { LibraryItemDetailsDrawer } from "./LibraryItemDetailsDrawer";
import { LibraryMoveDialog } from "./LibraryMoveDialog";
import { LibraryItemCollection } from "./LibraryItemCollection";
import { LibraryViewToolbar } from "./LibraryViewToolbar";
import { LibraryBackgroundMenu } from "./LibraryBackgroundMenu";
import { LibraryItemContextMenuItems } from "./LibraryItemContextMenuItems";

interface LibraryViewProps {
  folderId: string | null;
}

export function LibraryView({ folderId }: LibraryViewProps) {
  const ctrl = useLibraryViewController(folderId);
  const {
    folderEditor,
    mutationName,
    startCreateFolder,
    startRenameFolder,
    cancelFolderEditor,
    updateFolderName,
    submitCreateFolder,
    submitRenameFolder,
  } = ctrl.folderEditorState;
  const {
    setLibraryCollectionElement,
    loadMoreRef,
    setLibraryHeadingElement,
    backgroundMenuOpened,
    setBackgroundMenuOpened,
    detailsItem,
    setDetailsItem,
    currentUserId,
    pathLabel,
    moveTreeNodes,
    capabilities,
    isMoveTreeLoading,
    hasMoveTreeError,
    refetchMoveTreeAndCapabilities,
    isCreatePending,
    isMovePending,
    moveWorkflow,
  } = ctrl;
  const hasCutItems = moveWorkflow.cutItems.size > 0;
  const moveItem = moveWorkflow.moveItem;
  const moveSelectionCount = moveWorkflow.moveSelectionCount;
  const targetParentId = moveWorkflow.targetParentId;
  const destinationFolderName = moveWorkflow.destinationFolderName;
  const showDestinationFolderEditor = moveWorkflow.showDestinationFolderEditor;
  const submitMoveItem = moveWorkflow.submitMoveItem;
  const closeMoveDialog = moveWorkflow.closeMoveDialog;
  const selectDestinationFolder = moveWorkflow.selectDestinationFolder;
  const setDestinationFolderName = moveWorkflow.setDestinationFolderName;
  const createDestinationFolder = moveWorkflow.createDestinationFolder;
  const openDestinationFolderEditor = moveWorkflow.openDestinationFolderEditor;

  const applyMarqueeSelection = useCallback(
    (selectedIds: Set<string>, limitReached: boolean) => {
      ctrl.selectionState.setSelectedItemIds(selectedIds);
      const firstId = selectedIds.values().next().value ?? null;
      ctrl.selectionState.setSelectionAnchorId(firstId);
      if (limitReached) {
        ctrl.keyboardNav.setFocusAnnouncement(
          "Selected 100 of the available items. Batch actions are limited to 100 items.",
        );
      }
    },
    [ctrl.keyboardNav, ctrl.selectionState],
  );

  const renderItemContextMenu = (item: LibraryBrowseItem) => (
    <LibraryItemContextMenuItems
      item={item}
      selectedItemIds={ctrl.selectionState.selectedItemIds}
      selectedItems={ctrl.selectedItems}
      onOpen={ctrl.openItem}
      onDetails={setDetailsItem}
      onRename={(target) => {
        ctrl.keyboardNav.queueFocusRestore(target.id);
        startRenameFolder(target);
      }}
      onMove={moveWorkflow.openMoveDialog}
      onCut={moveWorkflow.cutSelectedItems}
      onTrash={(target) => void ctrl.trashActions.trashLibraryItem(target)}
      onTrashSelected={() => void ctrl.trashActions.trashSelectedItems()}
      onClearSelection={ctrl.selectionState.clearSelection}
    />
  );

  return (
    <Group gap={0} align="stretch" h="100%" wrap="nowrap" style={{ minHeight: 0 }}>
      <LibrarySidebarShell
        userId={currentUserId}
        currentFolderId={folderId}
        currentPathIds={ctrl.currentPath.map((folder) => folder.id)}
        isMobile={ctrl.isMobile}
        mobileSidebarOpen={ctrl.mobileSidebarOpen}
        onCloseMobileSidebar={() => ctrl.setMobileSidebarOpen(false)}
        onNavigate={ctrl.navigateToFolder}
        onOpenTrash={() => {
          ctrl.setMobileSidebarOpen(false);
          ctrl.router.push("/folders?trash=true");
        }}
        onCreateFolderInsideRoot={(rootFolderId) => {
          ctrl.navigateToFolder(null);
          startCreateFolder(rootFolderId);
        }}
      />

      <Stack
        ref={setLibraryCollectionElement}
        gap={0}
        style={{ flex: 1, minWidth: 0, overflow: "auto" }}
      >
        <LibraryViewToolbar
          breadcrumbs={ctrl.visibleBreadcrumbs}
          isMobile={ctrl.isMobile}
          isSelectionMode={ctrl.selectionState.isSelectionMode}
          searchValue={ctrl.searchValue}
          searchScope={ctrl.searchScope}
          preferences={ctrl.preferences}
          onNavigate={ctrl.navigateToFolder}
          onOpenMobileSidebar={() => ctrl.setMobileSidebarOpen(true)}
          onToggleSelectionMode={ctrl.selectionState.toggleSelectionMode}
          onStartCreateFolder={startCreateFolder}
          onSearchChange={ctrl.setSearchValue}
          onSearchScopeChange={ctrl.setSearchScope}
          onClearSearch={ctrl.clearSearch}
          onSortChange={(sortOption) =>
            ctrl.updatePreferences((current) => ({ ...current, sortOption }))
          }
          onToggleFoldersFirst={(foldersFirst) =>
            ctrl.updatePreferences((current) => ({ ...current, foldersFirst }))
          }
          onViewModeChange={(viewMode) =>
            ctrl.updatePreferences((current) => ({ ...current, viewMode }))
          }
        />

        <Menu
          opened={backgroundMenuOpened}
          onChange={setBackgroundMenuOpened}
          position="bottom-start"
          withinPortal
          returnFocus
          loop
          styles={{ item: { minHeight: 44 } }}
        >
          <Menu.ContextMenu>
            <Box
              component="main"
              aria-label="Library contents"
              px="md"
              pb="md"
              onClick={(event) => {
                if (event.target === event.currentTarget) ctrl.selectionState.clearSelection();
              }}
              onContextMenu={() => {
                ctrl.selectionState.clearSelection();
              }}
              style={{ flex: 1 }}
            >
              <Group justify="space-between" pb="sm">
                <Box
                  component="h1"
                  tabIndex={-1}
                  ref={setLibraryHeadingElement}
                  style={{ margin: 0, fontSize: "var(--mantine-font-size-md)" }}
                >
                  {ctrl.isServerSearchActive && ctrl.searchScope === "all"
                    ? `Search results for "${ctrl.trimmedDebouncedSearch}"`
                    : ctrl.currentFolderName}
                </Box>
                <Text size="sm" c="dimmed">
                  {ctrl.totalItems} {ctrl.totalItems === 1 ? "item" : "items"}
                </Text>
                {ctrl.isFetchingNextPage && (
                  <Text size="xs" c="dimmed">
                    Loading more...
                  </Text>
                )}
              </Group>

              <LibrarySelectionBar
                selectedCount={ctrl.selectionState.selectedItemIds.size}
                totalItems={ctrl.totalItems}
                isMobile={ctrl.isMobile}
                canActOnSelection={ctrl.selectedItems.length > 0}
                onMoveSelected={() => {
                  const firstSelected = ctrl.selectedItems[0];
                  if (firstSelected) moveWorkflow.openMoveDialog(firstSelected);
                }}
                onTrashSelected={() => void ctrl.trashActions.trashSelectedItems()}
                onClearSelection={() => {
                  ctrl.selectionState.clearSelection();
                  ctrl.selectionState.setIsSelectionMode(false);
                }}
              />

              <Text
                size="xs"
                aria-live="polite"
                aria-atomic="true"
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  padding: 0,
                  margin: -1,
                  overflow: "hidden",
                  clip: "rect(0, 0, 0, 0)",
                  whiteSpace: "nowrap",
                  border: 0,
                }}
              >
                {ctrl.keyboardNav.focusAnnouncement}
              </Text>

              {ctrl.isNotFoundState ? (
                <Stack align="center" gap="sm" py="xl">
                  <Text fw={600}>Folder not found</Text>
                  <Text size="sm" c="dimmed">
                    This folder is unavailable.
                  </Text>
                  <Button variant="light" onClick={() => ctrl.navigateToFolder(null)}>
                    Go to My Library
                  </Button>
                </Stack>
              ) : ctrl.isLoadingContent ? (
                <Stack gap="sm">
                  <Skeleton h={38} />
                  <Skeleton h={38} />
                  <Skeleton h={38} />
                </Stack>
              ) : ctrl.hasContentError ? (
                <Stack align="center" gap="sm" py="xl">
                  <Text fw={600}>
                    Couldn&apos;t load {ctrl.currentFolderName.toLocaleLowerCase()}.
                  </Text>
                  <Text size="sm" c="dimmed">
                    Check your connection and try again.
                  </Text>
                  <Button
                    leftSection={<FiRefreshCw size={15} />}
                    variant="light"
                    onClick={ctrl.retryFolder}
                  >
                    Retry
                  </Button>
                </Stack>
              ) : ctrl.visibleItems.length === 0 && !ctrl.pendingFolder ? (
                <Stack align="center" gap="xs" py="xl">
                  {ctrl.isGlobalSearchTooShort ? (
                    <>
                      <Text fw={600}>Enter at least 2 characters</Text>
                      <Text size="sm" c="dimmed">
                        Search all folders requires at least 2 characters.
                      </Text>
                      <Button variant="light" onClick={ctrl.clearSearch}>
                        Clear search
                      </Button>
                    </>
                  ) : ctrl.trimmedDebouncedSearch ? (
                    <>
                      <Text fw={600}>{`No results for '${ctrl.trimmedDebouncedSearch}'`}</Text>
                      <Group gap="xs">
                        <Button variant="light" onClick={ctrl.clearSearch}>
                          Clear search
                        </Button>
                        {ctrl.searchScope === "current" &&
                          ctrl.trimmedDebouncedSearch.length >= 2 && (
                            <Button variant="default" onClick={() => ctrl.setSearchScope("all")}>
                              Search all folders
                            </Button>
                          )}
                      </Group>
                    </>
                  ) : (
                    <>
                      <Text fw={600}>This folder is empty</Text>
                      <Text size="sm" c="dimmed">
                        Items in this folder will appear here.
                      </Text>
                    </>
                  )}
                </Stack>
              ) : (
                <LibraryItemCollection
                  items={ctrl.visibleItemsWithPendingFolder}
                  totalItemCount={ctrl.totalItems + (ctrl.pendingFolder ? 1 : 0)}
                  scrollElementRef={{ current: null }}
                  viewMode={ctrl.preferences.viewMode}
                  currentFolderName={ctrl.currentFolderName}
                  focusedItemId={ctrl.keyboardNav.focusedItemId}
                  activeFocusedItemId={ctrl.keyboardNav.activeFocusedItemId}
                  selectedItemIds={ctrl.selectionState.selectedItemIds}
                  cutItemIds={new Set(moveWorkflow.cutItems.keys())}
                  isSelectionMode={ctrl.selectionState.isSelectionMode}
                  showItemPath={ctrl.isServerSearchActive && ctrl.searchScope === "all"}
                  folderEditor={folderEditor}
                  mutationName={mutationName}
                  maxNameLength={ctrl.maxNameLength}
                  isCreatePending={isCreatePending}
                  isRenamePending={ctrl.isRenamePending}
                  onSetItemRef={ctrl.keyboardNav.setItemRef}
                  onRegisterVirtualFocus={ctrl.keyboardNav.registerVirtualFocus}
                  onFocusItem={ctrl.keyboardNav.handleItemFocus}
                  onItemKeyDown={ctrl.keyboardNav.handleItemKeyDown}
                  onEditValueChange={updateFolderName}
                  onCreateSubmit={submitCreateFolder}
                  onRenameSubmit={submitRenameFolder}
                  onEditCancel={cancelFolderEditor}
                  onOpen={ctrl.openItem}
                  onSelect={ctrl.selectionState.selectItem}
                  onApplyMarqueeSelection={applyMarqueeSelection}
                  onClearSelection={ctrl.selectionState.clearSelection}
                  onContextMenu={ctrl.selectionState.selectContextItem}
                  renderContextMenu={renderItemContextMenu}
                  onRename={(item) => {
                    ctrl.keyboardNav.queueFocusRestore(item.id);
                    startRenameFolder(item);
                  }}
                  onMove={moveWorkflow.openMoveDialog}
                  onTrash={(item) => void ctrl.trashActions.trashLibraryItem(item)}
                />
              )}

              {ctrl.hasNextPage && !ctrl.hasContentError && (
                <Box ref={loadMoreRef} py="md">
                  <Group justify="center">
                    <Button
                      variant="light"
                      loading={ctrl.isFetchingNextPage}
                      onClick={() => void ctrl.fetchNextPage()}
                    >
                      Load more
                    </Button>
                  </Group>
                </Box>
              )}
            </Box>
          </Menu.ContextMenu>

          <LibraryBackgroundMenu
            hasCutItems={hasCutItems}
            onCreateFolder={() => startCreateFolder()}
            onPaste={() => void moveWorkflow.pasteCutItems()}
            onSelectAll={() => void ctrl.selectAllItems()}
            onSortChange={(sortOption) =>
              ctrl.updatePreferences((current) => ({ ...current, sortOption }))
            }
            onViewModeChange={(viewMode) =>
              ctrl.updatePreferences((current) => ({ ...current, viewMode }))
            }
          />
        </Menu>
      </Stack>

      <LibraryItemDetailsDrawer
        item={detailsItem}
        fallbackPathLabel={pathLabel}
        onClose={() => setDetailsItem(null)}
      />

      <LibraryMoveDialog
        key={currentUserId ?? "anonymous"}
        userId={currentUserId}
        item={moveItem}
        itemCount={moveSelectionCount}
        sourcePath={
          moveItem?.path?.length
            ? moveItem.path.map((segment) => segment.name).join(" / ")
            : pathLabel
        }
        nodes={moveTreeNodes}
        capabilities={capabilities}
        isLoading={isMoveTreeLoading}
        hasError={hasMoveTreeError}
        selectedFolderId={targetParentId}
        destinationFolderName={destinationFolderName}
        isDestinationFolderEditorOpen={showDestinationFolderEditor}
        isCreatePending={isCreatePending}
        isMovePending={isMovePending}
        onSubmit={submitMoveItem}
        onClose={closeMoveDialog}
        onRetry={refetchMoveTreeAndCapabilities}
        onSelectFolder={selectDestinationFolder}
        onDestinationFolderNameChange={setDestinationFolderName}
        onCreateDestinationFolder={createDestinationFolder}
        onOpenDestinationFolderEditor={openDestinationFolderEditor}
      />
    </Group>
  );
}
