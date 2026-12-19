// IMPORTANT NOTE: looks like this component is deprecated and we should have all the folders features and logics in the library view and not here, this file looks deprecated and if it is not, then it must re-use same components from the library section
"use client";
import React from "react";
import { Text, Stack, Box, Group, Overlay, Center, Button, Menu } from "@mantine/core";
import { Dropzone, MIME_TYPES } from "@mantine/dropzone";
import { FolderItemCollection } from "./FolderItemCollection";
import { FolderMoveAndTrashDialogs } from "./FolderMoveAndTrashDialogs";
import { FolderBreadcrumbsHeader } from "./FolderBreadcrumbsHeader";
import { CreateFolderModal } from "./CreateFolderModal";
import { UploadVideoModal } from "./UploadVideoModal";
import { FolderItemMenu } from "./FolderItemMenu";
import { useFolderViewState } from "../hooks/useFolderViewState";

export function FolderView() {
  const state = useFolderViewState();
  const {
    viewTrash,
    items,
    isLoading,
    foldersData,
    pathSegments,
    trashItemCount,
    trashItemCountQuery,
    uploadHook,
    selection,
    newFolderName,
    setNewFolderName,
    createModalOpen,
    setCreateModalOpen,
    renameFolderID,
    setRenameFolderID,
    renameValue,
    setRenameValue,
    moveItem,
    setMoveItem,
    targetFolderId,
    setTargetFolderId,
    permanentItem,
    setPermanentItem,
    emptyTrashConfirmOpen,
    setEmptyTrashConfirmOpen,
    confirmationText,
    setConfirmationText,
    inlineFolder,
    setInlineFolder,
    selectData,
    isPermanentDeletePending,
    isEmptyTrashPending,
    navigateToFolder,
    handleCreate,
    handleStartInlineFolder,
    handleCommitInlineFolder,
    handleRename,
    handleBatchTrash,
    trashItem,
    handleMoveItemTo,
    handleConfirmMove,
    handleDropOnFolder,
    handleDropOnBreadcrumb,
    openItem,
    handlePermanentDelete,
    handleEmptyTrash,
    handleRestoreItem,
    handlePasteCutItems,
  } = state;

  const { selectedIDs, setSelectedIDs, cutIDs, handleContextSelect, selectItem } = selection;

  return (
    <>
      <Dropzone.FullScreen
        active={!viewTrash}
        accept={[MIME_TYPES.mp4]}
        onDrop={(files) => uploadHook.handleDropFiles(files)}
      >
        <Overlay color="#000" backgroundOpacity={0.65} zIndex={9999} fixed>
          <Center style={{ width: "100%", height: "100%" }}>
            <Text size="xl" fw={700} c="white">
              drop to upload the video&apos;s
            </Text>
          </Center>
        </Overlay>
      </Dropzone.FullScreen>

      <Stack gap={0} h="100%" onClick={() => setSelectedIDs(new Set())}>
        <FolderBreadcrumbsHeader
          pathSegments={pathSegments}
          viewTrash={viewTrash}
          hasTrashItems={items.length > 0}
          onNavigate={navigateToFolder}
          onOpenUpload={() => uploadHook.openUploadModal()}
          onOpenCreateFolder={handleStartInlineFolder}
          onEmptyTrash={() => setEmptyTrashConfirmOpen(true)}
          onDropItem={handleDropOnBreadcrumb}
        />

        {cutIDs.size > 0 && (
          <Text size="xs" c="dimmed" px="md" pt="xs">
            {cutIDs.size} item(s) cut. Press Cmd/Ctrl+V in the target folder to paste.
          </Text>
        )}
        {selectedIDs.size > 0 && !viewTrash && (
          <Group
            px="md"
            py="xs"
            justify="space-between"
            onClick={(event) => event.stopPropagation()}
          >
            <Text size="sm" fw={600}>
              {selectedIDs.size} selected
            </Text>
            <Group gap="xs">
              <Button
                variant="light"
                size="compact-sm"
                disabled={selectedIDs.size > 100}
                onClick={() => {
                  const firstSelected = items.find((item) => selectedIDs.has(item.id));
                  if (firstSelected) {
                    setMoveItem(firstSelected);
                    setTargetFolderId(firstSelected.parent_id || "root");
                  }
                }}
              >
                Move to...
              </Button>
              <Button
                color="red"
                variant="light"
                size="compact-sm"
                disabled={selectedIDs.size > 100}
                onClick={handleBatchTrash}
              >
                Move to Trash
              </Button>
              <Button variant="subtle" size="compact-sm" onClick={() => setSelectedIDs(new Set())}>
                Clear
              </Button>
            </Group>
          </Group>
        )}

        <Box p="md" style={{ flex: 1 }}>
          <Menu shadow="md" width={220} position="bottom-start">
            <Menu.ContextMenu>
              <Box
                p="md"
                style={{ minHeight: "100%" }}
                onContextMenu={() => setSelectedIDs(new Set())}
              >
                <FolderItemCollection
                  items={items}
                  selectedIDs={selectedIDs}
                  cutIDs={cutIDs}
                  renameFolderID={renameFolderID}
                  renameValue={renameValue}
                  inlineFolder={inlineFolder}
                  onInlineFolderNameChange={(name) => {
                    if (inlineFolder) setInlineFolder({ ...inlineFolder, name });
                  }}
                  onCommitInlineFolder={handleCommitInlineFolder}
                  onCancelInlineFolder={() => setInlineFolder(null)}
                  onRenameValueChange={setRenameValue}
                  onRenameSubmit={handleRename}
                  onRenameCancel={() => setRenameFolderID(null)}
                  onSelect={selectItem}
                  onContextSelect={handleContextSelect}
                  onOpen={openItem}
                  onDropItem={handleDropOnFolder}
                  renderMenuContent={(item) => (
                    <FolderItemMenu
                      item={item}
                      viewTrash={viewTrash}
                      folders={foldersData}
                      onRestore={handleRestoreItem}
                      onPermanentDelete={(trashItemToDelete) => setPermanentItem(trashItemToDelete)}
                      onStartRename={(folder) => {
                        setRenameFolderID(folder.id);
                        setRenameValue(folder.name);
                      }}
                      onDeleteFolder={(folder) => {
                        if (folder.type === "folder") void trashItem(folder);
                      }}
                      onDeleteVideo={() => {
                        void trashItem(item);
                      }}
                      onMoveTo={handleMoveItemTo}
                      onOpenMoveModal={(itemToMove) => {
                        setMoveItem(itemToMove);
                        setTargetFolderId(itemToMove.parent_id || "root");
                      }}
                    />
                  )}
                />
                {items.length === 0 && !isLoading && (
                  <Text c="dimmed" size="sm" ta="center" py="xl">
                    {viewTrash ? "Trash is empty." : "This folder is empty."}
                  </Text>
                )}
              </Box>
            </Menu.ContextMenu>
            <Menu.Dropdown>
              <Menu.Item disabled={viewTrash} onClick={handleStartInlineFolder}>
                New Folder
              </Menu.Item>
              {cutIDs.size > 0 && (
                <Menu.Item disabled={viewTrash} onClick={handlePasteCutItems}>
                  Paste
                </Menu.Item>
              )}
              <Menu.Item
                onClick={() => setSelectedIDs(new Set(items.slice(0, 100).map((item) => item.id)))}
              >
                Select All
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Box>

        <CreateFolderModal
          opened={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          folderName={newFolderName}
          onFolderNameChange={setNewFolderName}
          onSubmit={handleCreate}
        />

        <UploadVideoModal
          opened={uploadHook.uploadModalOpen}
          onClose={() => uploadHook.setUploadModalOpen(false)}
          title={uploadHook.uploadTitle}
          onTitleChange={uploadHook.setUploadTitle}
          notes={uploadHook.uploadNotes}
          onNotesChange={uploadHook.setUploadNotes}
          onFileChange={uploadHook.handleFileChange}
          error={uploadHook.uploadError}
          isUploading={uploadHook.isUploading}
          progress={uploadHook.uploadProgress}
          onCancelUpload={uploadHook.cancelUpload}
          onSubmit={uploadHook.handleUploadSubmit}
          fileSelected={Boolean(uploadHook.uploadFile)}
        />

        <FolderMoveAndTrashDialogs
          moveItem={moveItem}
          targetFolderId={targetFolderId}
          selectData={selectData}
          permanentItem={permanentItem}
          emptyTrashConfirmOpen={emptyTrashConfirmOpen}
          confirmationText={confirmationText}
          trashItemCount={trashItemCount}
          trashItemCountError={trashItemCountQuery.isError}
          trashItemCountSuccess={trashItemCountQuery.isSuccess}
          isPermanentDeletePending={isPermanentDeletePending}
          isEmptyTrashPending={isEmptyTrashPending}
          onTargetFolderChange={setTargetFolderId}
          onCloseMove={() => setMoveItem(null)}
          onConfirmMove={handleConfirmMove}
          onClosePermanentDelete={() => {
            setPermanentItem(null);
            setConfirmationText("");
          }}
          onCloseEmptyTrash={() => {
            setEmptyTrashConfirmOpen(false);
            setConfirmationText("");
          }}
          onConfirmationTextChange={setConfirmationText}
          onConfirmPermanentDelete={handlePermanentDelete}
          onConfirmEmptyTrash={handleEmptyTrash}
        />
      </Stack>
    </>
  );
}
