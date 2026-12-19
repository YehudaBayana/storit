"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/core/http/ApiError";
import { getLibraryContents } from "../api/libraryBrowse";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import type { LibraryFolderEditorState } from "../components/LibraryItemCollection";
import { validateFolderName } from "../utils/libraryBrowse";

interface FolderMutationLike<TInput, TResult> {
  isPending: boolean;
  mutate: (
    input: TInput,
    options?: {
      onSuccess?: (result: TResult) => void;
      onError?: (error: Error) => void;
    },
  ) => void;
  mutateAsync: (input: TInput) => Promise<TResult>;
}

interface BatchTrashMutationLike {
  mutateAsync: (
    items: Array<{ type: "folder" | "media"; id: string; version?: number }>,
  ) => Promise<unknown>;
}

interface UseLibraryFolderEditorOptions {
  folderId: string | null;
  currentPath: Array<{ id: string; name: string }>;
  maxNameLength: number | undefined;
  createFolderMutation: FolderMutationLike<
    { parentId: string | null; name: string; idempotencyKey: string },
    { id: string; version: number }
  >;
  renameFolderMutation: FolderMutationLike<
    { folderId: string; name: string; version: number },
    { version: number }
  >;
  batchTrashMutation: BatchTrashMutationLike;
  registerUndo: (label: string, undo: () => Promise<void>) => void;
  refetchFolderData: () => void;
  showErrorToast: (message: string) => void;
  focusLibraryItem: (itemId: string) => void;
  itemsVersionKey: unknown;
}

export function useLibraryFolderEditor({
  folderId,
  currentPath,
  maxNameLength,
  createFolderMutation,
  renameFolderMutation,
  batchTrashMutation,
  registerUndo,
  refetchFolderData,
  showErrorToast,
  focusLibraryItem,
  itemsVersionKey,
}: UseLibraryFolderEditorOptions) {
  const [folderEditor, setFolderEditor] = useState<LibraryFolderEditorState | null>(null);
  const [folderCreationParentId, setFolderCreationParentId] = useState<string | null>(null);
  const [mutationName, setMutationName] = useState("");
  const restoreItemFocusRef = useRef<string | null>(null);

  const startCreateFolder = useCallback(
    (parentId = currentPath.at(-1)?.id ?? null) => {
      setMutationName("Untitled Folder");
      setFolderCreationParentId(parentId);
      setFolderEditor({
        kind: "create",
        error: null,
        idempotencyKey: window.crypto.randomUUID(),
      });
    },
    [currentPath],
  );

  const startRenameFolder = useCallback((item: LibraryBrowseItem) => {
    restoreItemFocusRef.current = item.id;
    setMutationName(item.name);
    setFolderEditor({ kind: "rename", item, error: null });
  }, []);

  const cancelFolderEditor = useCallback(() => {
    setFolderEditor(null);
    setMutationName("");
    setFolderCreationParentId(null);
  }, []);

  const updateFolderName = useCallback((name: string) => {
    setMutationName(name);
    setFolderEditor((currentEditor) =>
      currentEditor ? { ...currentEditor, error: null } : currentEditor,
    );
  }, []);

  const submitCreateFolder = useCallback(() => {
    const name = mutationName.trim();
    const validationError = validateFolderName(name, maxNameLength);
    if (validationError) {
      setFolderEditor({
        kind: "create",
        error: validationError,
        idempotencyKey:
          folderEditor?.kind === "create"
            ? folderEditor.idempotencyKey
            : window.crypto.randomUUID(),
      });
      return;
    }
    if (folderEditor?.kind !== "create") return;
    createFolderMutation.mutate(
      {
        parentId: folderCreationParentId,
        name,
        idempotencyKey: folderEditor.idempotencyKey,
      },
      {
        onSuccess: (folder) => {
          cancelFolderEditor();
          registerUndo("Folder created", async () => {
            const contents = await getLibraryContents(folder.id, {
              sort: "name",
              direction: "asc",
            });
            if (contents.data.length > 0 || contents.meta.nextCursor) {
              throw new Error("This folder is no longer empty; it can't be undone.");
            }
            await batchTrashMutation.mutateAsync([
              { type: "folder", id: folder.id, version: folder.version },
            ]);
          });
        },
        onError: (error) => {
          setFolderEditor({
            kind: "create",
            error: error.message || "Couldn't create folder.",
            idempotencyKey: folderEditor.idempotencyKey,
          });
        },
      },
    );
  }, [
    batchTrashMutation,
    cancelFolderEditor,
    createFolderMutation,
    folderCreationParentId,
    folderEditor,
    maxNameLength,
    mutationName,
    registerUndo,
  ]);

  const submitRenameFolder = useCallback(() => {
    if (folderEditor?.kind !== "rename") return;
    const { item } = folderEditor;
    const name = mutationName.trim();
    const validationError = validateFolderName(name, maxNameLength);
    if (validationError) {
      setFolderEditor({ ...folderEditor, error: validationError });
      return;
    }
    if (name === item.name) {
      cancelFolderEditor();
      return;
    }
    renameFolderMutation.mutate(
      { folderId: item.id, name, version: item.version },
      {
        onSuccess: (renamedFolder) => {
          cancelFolderEditor();
          registerUndo("Folder renamed", async () => {
            await renameFolderMutation.mutateAsync({
              folderId: item.id,
              name: item.name,
              version: renamedFolder.version,
            });
          });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
            cancelFolderEditor();
            refetchFolderData();
            showErrorToast("Folder changed. Reloaded the latest version.");
            return;
          }
          setFolderEditor({
            ...folderEditor,
            error: error.message || "Couldn't rename folder.",
          });
        },
      },
    );
  }, [
    cancelFolderEditor,
    folderEditor,
    maxNameLength,
    mutationName,
    refetchFolderData,
    registerUndo,
    renameFolderMutation,
    showErrorToast,
  ]);

  useEffect(() => {
    const handleLibraryShortcut = (event: KeyboardEvent) => {
      const eventTarget = event.target;
      const isEditingText =
        eventTarget instanceof HTMLElement &&
        (eventTarget.isContentEditable ||
          eventTarget.matches("input, textarea, select, [role='textbox']"));
      if (
        isEditingText ||
        !(event.metaKey || event.ctrlKey) ||
        !event.shiftKey ||
        event.key.toLocaleLowerCase() !== "n"
      ) {
        return;
      }
      event.preventDefault();
      startCreateFolder(folderId ?? currentPath[0]?.id ?? null);
    };
    window.addEventListener("keydown", handleLibraryShortcut);
    return () => window.removeEventListener("keydown", handleLibraryShortcut);
  }, [currentPath, folderId, startCreateFolder]);

  useEffect(() => {
    if (folderEditor || !restoreItemFocusRef.current) return;
    const itemId = restoreItemFocusRef.current;
    restoreItemFocusRef.current = null;
    window.requestAnimationFrame(() => focusLibraryItem(itemId));
  }, [focusLibraryItem, folderEditor, itemsVersionKey]);

  return {
    folderEditor,
    mutationName,
    startCreateFolder,
    startRenameFolder,
    cancelFolderEditor,
    updateFolderName,
    submitCreateFolder,
    submitRenameFolder,
  };
}
