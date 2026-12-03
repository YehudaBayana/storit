import { useCallback, useEffect } from "react";
import { toastDurationMs, useToastStore } from "@/store/useToastStore";
import { FolderUndoHistory, type FolderUndoEntry } from "../utils/folderUndo";

const folderUndoHistory = new FolderUndoHistory();

function isEditingText(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select, [role='textbox']"))
  );
}

export function useFolderUndo(ownerId: string | null) {
  const showSuccessToast = useToastStore((state) => state.success);
  const showErrorToast = useToastStore((state) => state.error);
  const removeToast = useToastStore((state) => state.removeToast);

  const executeUndo = useCallback(
    async (entry: FolderUndoEntry) => {
      if (!folderUndoHistory.consume(ownerId, entry)) {
        showErrorToast("This action can no longer be undone.");
        return;
      }
      if (folderUndoHistory.isExpired(entry, Date.now())) {
        if (entry.toastId) removeToast(entry.toastId);
        showErrorToast("The undo window has expired.");
        return;
      }
      if (entry.toastId) removeToast(entry.toastId);
      try {
        await entry.undo();
        showSuccessToast("Action undone");
      } catch (error) {
        showErrorToast(
          error instanceof Error && error.message
            ? error.message
            : "Couldn't undo this action. The item may have changed.",
        );
      }
    },
    [ownerId, removeToast, showErrorToast, showSuccessToast],
  );

  const registerUndo = useCallback(
    (message: string, undo: () => Promise<void>) => {
      if (!ownerId) {
        showSuccessToast(message);
        return;
      }
      folderUndoHistory.activate(ownerId);
      const entry = folderUndoHistory.add(ownerId, Date.now() + toastDurationMs, undo);
      const toastId = showSuccessToast(message, {
        label: "Undo",
        onClick: () => void executeUndo(entry),
        onPauseChange: (isPaused) => {
          if (isPaused) {
            folderUndoHistory.pause(ownerId, entry, Date.now());
          } else {
            folderUndoHistory.resume(ownerId, entry, Date.now());
          }
        },
      });
      entry.toastId = toastId;
    },
    [executeUndo, ownerId, showSuccessToast],
  );

  useEffect(() => {
    folderUndoHistory.activate(ownerId);
  }, [ownerId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditingText(event.target)) return;
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.key.toLowerCase() !== "z") {
        return;
      }
      const latestEntry = folderUndoHistory.latest(ownerId);
      if (!latestEntry) return;
      event.preventDefault();
      void executeUndo(latestEntry);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [executeUndo, ownerId]);

  return registerUndo;
}
