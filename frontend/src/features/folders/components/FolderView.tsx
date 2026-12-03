"use client";
import React, { useState, useMemo } from "react";
import {
  Text,
  Stack,
  Box,
  Group,
  Overlay,
  Center,
  Modal,
  Button,
  Select,
  TextInput,
  Menu,
} from "@mantine/core";
import { Dropzone, MIME_TYPES } from "@mantine/dropzone";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import {
  useFolders,
  useFolderContents,
  useCreateFolder,
  useUpdateFolder,
  useMoveLibraryItem,
  useRestoreLibraryItem,
  useEmptyTrash,
  useTrashItems,
  usePermanentlyDeleteTrashBatch,
  useBatchTrashItems,
  useBatchMoveItems,
  useTrashItemCount,
} from "../query/useFolders";
import { getFolderContents, LibraryItem } from "../api/folders";
import { useGetCurrentUser } from "@/features/auth/query/useAuth";
import { useToastStore } from "@/store/useToastStore";
import { LibraryItemTile } from "./LibraryItemTile";
import { useVideoPlayerStore } from "@/store/useVideoPlayerStore";
import { FolderBreadcrumbsHeader } from "./FolderBreadcrumbsHeader";
import { CreateFolderModal } from "./CreateFolderModal";
import { UploadVideoModal } from "./UploadVideoModal";
import { FolderItemMenu } from "./FolderItemMenu";
import { useFolderKeyboardShortcuts } from "../hooks/useFolderKeyboardShortcuts";
import { useFolderUpload } from "../hooks/useFolderUpload";
import { useFolderBreadcrumbs } from "../hooks/useFolderBreadcrumbs";
import { useFolderUndo } from "../hooks/useFolderUndo";
import { FiFolder } from "react-icons/fi";

const trashTypedConfirmationItemLimit = 1000;

export function FolderView() {
  const router = useRouter();
  const currentUserQuery = useGetCurrentUser();
  const registerUndo = useFolderUndo(currentUserQuery.data?.user.id ?? null);
  const playVideo = useVideoPlayerStore((state) => state.playVideo);
  const searchParams = useSearchParams();
  const params = useParams<{ id?: string }>();

  const folderIdFromParam = params?.id ? decodeURIComponent(params.id) : null;
  const currentFolderID = folderIdFromParam || searchParams.get("id");
  const viewTrash = searchParams.get("trash") === "true";

  const [newFolderName, setNewFolderName] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [renameFolderID, setRenameFolderID] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [selectedIDs, setSelectedIDs] = useState<Set<string>>(new Set());
  const [cutIDs, setCutIDs] = useState<Set<string>>(new Set());
  // Move modal state at the view level
  const [moveItem, setMoveItem] = useState<LibraryItem | null>(null);
  const [targetFolderId, setTargetFolderId] = useState<string | null>(null);
  const [permanentItem, setPermanentItem] = useState<LibraryItem | null>(null);
  const [emptyTrashConfirmOpen, setEmptyTrashConfirmOpen] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [inlineFolder, setInlineFolder] = useState<{ id: string; name: string } | null>(null);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);

  const showToast = useToastStore((state) => state.success);
  const showErrorToast = useToastStore((state) => state.error);

  // Track previous folder/trash state to reset selection during render if changed
  const [prevFolderState, setPrevFolderState] = useState({ currentFolderID, viewTrash });
  if (
    prevFolderState.currentFolderID !== currentFolderID ||
    prevFolderState.viewTrash !== viewTrash
  ) {
    setPrevFolderState({ currentFolderID, viewTrash });
    setSelectedIDs(new Set());
  }

  const { data: foldersData } = useFolders();
  const { data: contentsData, isLoading } = useFolderContents(viewTrash ? null : currentFolderID);
  const { data: trashData } = useTrashItems();
  const trashItemCountQuery = useTrashItemCount();

  const createFolderMut = useCreateFolder();
  const updateFolderMut = useUpdateFolder();
  const moveItemMut = useMoveLibraryItem();
  const restoreItemMut = useRestoreLibraryItem();
  const emptyTrashMut = useEmptyTrash();
  const permanentDeleteMut = usePermanentlyDeleteTrashBatch();
  const batchTrashMut = useBatchTrashItems();
  const batchMoveMut = useBatchMoveItems();

  const computedBreadcrumbs = useFolderBreadcrumbs(currentFolderID, foldersData);

  const rawItems: LibraryItem[] = useMemo(() => {
    return viewTrash ? (trashData ?? []) : (contentsData ?? []);
  }, [viewTrash, trashData, contentsData]);

  const items: LibraryItem[] = useMemo(() => {
    return [...rawItems].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [rawItems]);
  const trashItemCount = trashItemCountQuery.data ?? 0;

  const uploadHook = useFolderUpload(currentFolderID);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    createFolderMut.mutate(
      { name: newFolderName, parent_id: currentFolderID },
      {
        onSuccess: (folder) => {
          setNewFolderName("");
          setCreateModalOpen(false);
          registerUndo("Folder created", async () => {
            const contents = await getFolderContents(folder.id);
            if (contents.length > 0) {
              throw new Error("This folder is no longer empty; it can't be undone.");
            }
            await batchTrashMut.mutateAsync([
              { type: "folder", id: folder.id, version: folder.version },
            ]);
          });
        },
      },
    );
  };

  const handleStartInlineFolder = () => {
    if (viewTrash) return;
    setInlineFolder({ id: `temporary-${Date.now()}`, name: "Untitled Folder" });
  };

  const handleCommitInlineFolder = () => {
    if (!inlineFolder) return;
    const trimmedName = inlineFolder.name.trim();
    if (!trimmedName) {
      setInlineFolder(null);
      return;
    }
    createFolderMut.mutate(
      { name: trimmedName, parent_id: currentFolderID },
      {
        onSuccess: (folder) => {
          setInlineFolder(null);
          registerUndo("Folder created", async () => {
            const contents = await getFolderContents(folder.id);
            if (contents.length > 0) {
              throw new Error("This folder is no longer empty; it can't be undone.");
            }
            await batchTrashMut.mutateAsync([
              { type: "folder", id: folder.id, version: folder.version },
            ]);
          });
        },
        onError: () => setInlineFolder(null),
      },
    );
  };

  const handleRename = (item: LibraryItem) => {
    if (!renameValue.trim()) return;
    updateFolderMut.mutate(
      { id: item.id, patch: { name: renameValue, version: item.version } },
      {
        onSuccess: (renamedFolder) => {
          setRenameFolderID(null);
          setRenameValue("");
          registerUndo("Folder renamed", async () => {
            await updateFolderMut.mutateAsync({
              id: item.id,
              patch: { name: item.name, version: renamedFolder.version },
            });
          });
        },
      },
    );
  };

  const toggleSelect = (id: string) => {
    setSelectedIDs((currentSelection) => {
      const nextSelection = new Set(currentSelection);
      if (nextSelection.has(id)) {
        nextSelection.delete(id);
      } else {
        nextSelection.add(id);
      }
      return nextSelection;
    });
  };

  const handleContextSelect = (item: LibraryItem) => {
    setSelectedIDs((currentSelection) => {
      if (currentSelection.has(item.id)) {
        return new Set(currentSelection);
      }
      return new Set([item.id]);
    });
  };

  const handleBatchTrash = () => {
    const selectedItems = items
      .filter((item) => selectedIDs.has(item.id))
      .slice(0, 100)
      .map((item) => ({
        type: item.type === "folder" ? ("folder" as const) : ("media" as const),
        id: item.id,
        version: item.version,
      }));
    if (selectedItems.length === 0) return;
    batchTrashMut.mutate(selectedItems, {
      onSuccess: () => {
        setSelectedIDs(new Set());
        registerUndo(`Moved ${selectedItems.length} item(s) to Trash.`, async () => {
          for (const item of selectedItems) {
            await restoreItemMut.mutateAsync({
              item_id: item.id,
              item_type: item.type === "folder" ? "folder" : "video",
            });
          }
        });
      },
      onError: (error) => showErrorToast(error.message || "Couldn't move selected items to Trash."),
    });
  };

  const trashItem = async (item: LibraryItem) => {
    try {
      await batchTrashMut.mutateAsync([
        {
          type: item.type === "folder" ? "folder" : "media",
          id: item.id,
          version: item.version,
        },
      ]);
      registerUndo(`Moved "${item.name}" to Trash`, async () => {
        await restoreItemMut.mutateAsync({
          item_id: item.id,
          item_type: item.type,
        });
      });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Couldn't move item to Trash.");
    }
  };

  useFolderKeyboardShortcuts({
    items,
    selectedIDs,
    cutIDs,
    currentFolderID,
    setSelectedIDs,
    setCutIDs,
    onCancelRename: () => setRenameFolderID(null),
    onMoveItem: (params) => moveItemMut.mutate(params),
    onTrashSelected: handleBatchTrash,
    onRenameSelected: () => {
      const selectedItem = items.find((item) => selectedIDs.has(item.id));
      if (selectedItem?.type === "folder") {
        setRenameFolderID(selectedItem.id);
        setRenameValue(selectedItem.name);
      }
    },
  });

  const selectItem = (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    if (event.shiftKey) {
      const anchorIndex = selectionAnchorId
        ? items.findIndex((item) => item.id === selectionAnchorId)
        : 0;
      const targetIndex = items.findIndex((item) => item.id === id);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const rangeStart = Math.min(anchorIndex, targetIndex);
        const rangeEnd = Math.max(anchorIndex, targetIndex);
        setSelectedIDs(
          new Set(
            items
              .slice(rangeStart, rangeEnd + 1)
              .slice(0, 100)
              .map((item) => item.id),
          ),
        );
      }
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      toggleSelect(id);
      setSelectionAnchorId(id);
      return;
    }
    setSelectedIDs(new Set([id]));
    setSelectionAnchorId(id);
  };

  const navigateToFolder = (folderId: string | null) => {
    if (folderId === currentFolderID && !viewTrash) {
      return;
    }

    const url = folderId ? `/folders/${folderId}` : `/folders`;
    setSelectedIDs(new Set());
    router.push(url);
  };

  const handleMoveItemTo = (item: LibraryItem, targetFolderId: string | null) => {
    if (viewTrash) return;
    if (item.parent_id === targetFolderId || (!item.parent_id && !targetFolderId)) {
      return;
    }
    const targetFolder = foldersData?.find((f) => f.id === targetFolderId);
    const targetName = targetFolder ? targetFolder.name : "Home";
    moveItemMut.mutate(
      {
        item_id: item.id,
        item_type: item.type,
        target_folder_id: targetFolderId,
        version: item.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${item.name}" to "${targetName}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const availableFolders = (foldersData || []).filter((f) => {
    if (moveItem && moveItem.type === "folder" && f.id === moveItem.id) return false;
    return !f.is_trash;
  });

  const selectData = [
    { value: "root", label: "Home (Root Folder)" },
    ...availableFolders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const handleConfirmMove = () => {
    if (!moveItem) return;
    const finalTargetId = targetFolderId === "root" ? null : targetFolderId;
    const selectedItems = items.filter((item) => selectedIDs.has(item.id)).slice(0, 100);
    if (selectedItems.length > 1) {
      batchMoveMut.mutate(
        {
          items: selectedItems.map((item) => ({
            type: item.type === "folder" ? ("folder" as const) : ("media" as const),
            id: item.id,
            version: item.version,
          })),
          targetParentId: finalTargetId,
        },
        {
          onSuccess: () => {
            showToast(`Moved ${selectedItems.length} item(s).`);
            setSelectedIDs(new Set());
          },
        },
      );
    } else {
      handleMoveItemTo(moveItem, finalTargetId);
    }
    setMoveItem(null);
  };

  const handleDropOnFolder = (draggedItem: LibraryItem, targetFolder: LibraryItem) => {
    if (viewTrash) return;
    moveItemMut.mutate(
      {
        item_id: draggedItem.id,
        item_type: draggedItem.type,
        target_folder_id: targetFolder.id,
        version: draggedItem.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${draggedItem.name}" to "${targetFolder.name}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const handleDropOnBreadcrumb = (draggedItem: LibraryItem, targetFolderId: string | null) => {
    if (viewTrash) return;
    if (draggedItem.parent_id === targetFolderId || (!draggedItem.parent_id && !targetFolderId)) {
      return;
    }
    const targetName =
      pathSegments.find((segment) => segment.id === targetFolderId)?.name || "Folder";
    moveItemMut.mutate(
      {
        item_id: draggedItem.id,
        item_type: draggedItem.type,
        target_folder_id: targetFolderId,
        version: draggedItem.version,
      },
      {
        onSuccess: () => {
          showToast(`Moved "${draggedItem.name}" to "${targetName}"`);
        },
        onError: (err: Error) => {
          showErrorToast(err?.message || "Failed to move item");
        },
      },
    );
  };

  const openItem = (item: LibraryItem) => {
    if (viewTrash) return;
    if (item.type === "folder") {
      navigateToFolder(item.id);
      return;
    }
    const mediaId = item.video?.id ?? item.id;
    playVideo({
      id: mediaId,
      owner_id: "",
      title: item.name,
      notes: "",
      status: item.video?.status ?? "ready",
      original_name: item.name,
      original_key: "",
      size_bytes: item.video?.size_bytes ?? 0,
      thumbnail_key: item.video?.thumbnail_key,
      duration_ms: item.video?.duration_ms,
      created_at: item.created_at,
      updated_at: item.updated_at,
    });
    router.push(`/videos/${mediaId}`);
  };

  const pathSegments = viewTrash ? [{ id: null, name: "Trash" }] : computedBreadcrumbs;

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
          onNavigate={(folderId) => navigateToFolder(folderId)}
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
                <Group gap="xs" align="flex-start">
                  {inlineFolder && (
                    <Box w={112} p="xs">
                      <Stack gap={6} align="center">
                        <FiFolder size={64} color="var(--mantine-color-blue-5)" />
                        <TextInput
                          size="xs"
                          value={inlineFolder.name}
                          autoFocus
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) =>
                            setInlineFolder({ ...inlineFolder, name: event.currentTarget.value })
                          }
                          onBlur={handleCommitInlineFolder}
                          onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return;
                            if (event.key === "Enter") {
                              event.preventDefault();
                              handleCommitInlineFolder();
                            }
                            if (event.key === "Escape") setInlineFolder(null);
                          }}
                        />
                      </Stack>
                    </Box>
                  )}
                  {items.map((item) => (
                    <LibraryItemTile
                      key={item.id}
                      item={item}
                      isSelected={selectedIDs.has(item.id)}
                      isCut={cutIDs.has(item.id)}
                      isRenaming={renameFolderID === item.id}
                      renameValue={renameValue}
                      menuContent={
                        <FolderItemMenu
                          item={item}
                          viewTrash={viewTrash}
                          folders={foldersData}
                          onRestore={(itm) =>
                            restoreItemMut.mutate(
                              { item_id: itm.id, item_type: itm.type },
                              {
                                onSuccess: () => {
                                  registerUndo(`Restored "${itm.name}"`, async () => {
                                    await batchTrashMut.mutateAsync([
                                      {
                                        type: itm.type === "folder" ? "folder" : "media",
                                        id: itm.id,
                                      },
                                    ]);
                                  });
                                },
                                onError: (error) =>
                                  showErrorToast(error.message || "Couldn't restore this item."),
                              },
                            )
                          }
                          onPermanentDelete={(itm) => setPermanentItem(itm)}
                          onStartRename={(itm) => {
                            setRenameFolderID(itm.id);
                            setRenameValue(itm.name);
                          }}
                          onDeleteFolder={(itm) => {
                            if (itm.type === "folder") {
                              void trashItem(itm);
                            }
                          }}
                          onDeleteVideo={() => {
                            void trashItem(item);
                          }}
                          onMoveTo={handleMoveItemTo}
                          onOpenMoveModal={(itm) => {
                            setMoveItem(itm);
                            setTargetFolderId(itm.parent_id || "root");
                          }}
                        />
                      }
                      onRenameValueChange={setRenameValue}
                      onRenameSubmit={() => handleRename(item)}
                      onRenameCancel={() => setRenameFolderID(null)}
                      onSelect={(event) => selectItem(item.id, event)}
                      onContextSelect={() => handleContextSelect(item)}
                      onOpen={() => openItem(item)}
                      onDropItem={handleDropOnFolder}
                    />
                  ))}
                </Group>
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
                <Menu.Item
                  disabled={viewTrash}
                  onClick={() => {
                    const itemsToMove = items.filter((item) => cutIDs.has(item.id));
                    if (itemsToMove.length === 0) return;
                    batchMoveMut.mutate({
                      items: itemsToMove.map((item) => ({
                        type: item.type === "folder" ? ("folder" as const) : ("media" as const),
                        id: item.id,
                        version: item.version,
                      })),
                      targetParentId: currentFolderID,
                    });
                    setCutIDs(new Set());
                  }}
                >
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

        <Modal
          opened={Boolean(moveItem)}
          onClose={() => setMoveItem(null)}
          title={`Move "${moveItem?.name || ""}" to...`}
          centered
          onClick={(e) => e.stopPropagation()}
        >
          <Stack gap="md">
            <Select
              label="Destination Folder"
              placeholder="Select folder"
              data={selectData}
              value={targetFolderId}
              onChange={setTargetFolderId}
              leftSection={<FiFolder size={16} />}
            />
            <Group justify="end" mt="md">
              <Button variant="default" onClick={() => setMoveItem(null)}>
                Cancel
              </Button>
              <Button onClick={handleConfirmMove}>Move</Button>
            </Group>
          </Stack>
        </Modal>
        <Modal
          opened={Boolean(permanentItem)}
          onClose={() => {
            setPermanentItem(null);
            setConfirmationText("");
          }}
          title="Delete Permanently"
          centered
        >
          <Stack gap="md">
            <Text size="sm">
              Permanently delete &quot;{permanentItem?.name}&quot;? This cannot be undone.
            </Text>
            {(permanentItem?.trashDetails?.itemCount ?? 0) > trashTypedConfirmationItemLimit && (
              <TextInput
                label='Type "DELETE" to confirm'
                value={confirmationText}
                onChange={(event) => setConfirmationText(event.currentTarget.value)}
              />
            )}
            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => {
                  setPermanentItem(null);
                  setConfirmationText("");
                }}
              >
                Cancel
              </Button>
              <Button
                color="red"
                loading={permanentDeleteMut.isPending}
                disabled={
                  (permanentItem?.trashDetails?.itemCount ?? 0) > trashTypedConfirmationItemLimit &&
                  confirmationText !== "DELETE"
                }
                onClick={() => {
                  if (!permanentItem?.trashBatchId) return;
                  permanentDeleteMut.mutate(
                    {
                      batchId: permanentItem.trashBatchId,
                      confirmationText,
                    },
                    {
                      onSuccess: () => {
                        setPermanentItem(null);
                        setConfirmationText("");
                        showToast("Trash item permanently deleted");
                      },
                      onError: (error) =>
                        showErrorToast(error.message || "Couldn't permanently delete this batch."),
                    },
                  );
                }}
              >
                Delete Permanently
              </Button>
            </Group>
          </Stack>
        </Modal>
        <Modal
          opened={emptyTrashConfirmOpen}
          onClose={() => {
            setEmptyTrashConfirmOpen(false);
            setConfirmationText("");
          }}
          title="Empty Trash"
          centered
        >
          <Stack gap="md">
            <Text size="sm">Permanently delete all items in Trash? This cannot be undone.</Text>
            {trashItemCountQuery.isError && (
              <Text size="sm" c="red">
                Couldn&apos;t confirm the Trash size. Try refreshing before emptying it.
              </Text>
            )}
            {trashItemCount > trashTypedConfirmationItemLimit && (
              <TextInput
                label='Type "DELETE" to confirm'
                value={confirmationText}
                onChange={(event) => setConfirmationText(event.currentTarget.value)}
              />
            )}
            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => {
                  setEmptyTrashConfirmOpen(false);
                  setConfirmationText("");
                }}
              >
                Cancel
              </Button>
              <Button
                color="red"
                loading={emptyTrashMut.isPending}
                disabled={
                  !trashItemCountQuery.isSuccess ||
                  (trashItemCount > trashTypedConfirmationItemLimit &&
                    confirmationText !== "DELETE")
                }
                onClick={() => {
                  emptyTrashMut.mutate(confirmationText, {
                    onSuccess: () => {
                      setEmptyTrashConfirmOpen(false);
                      setConfirmationText("");
                      showToast("Trash emptied");
                    },
                    onError: (error) => showErrorToast(error.message || "Couldn't empty Trash."),
                  });
                }}
              >
                Empty Trash
              </Button>
            </Group>
          </Stack>
        </Modal>
      </Stack>
    </>
  );
}
