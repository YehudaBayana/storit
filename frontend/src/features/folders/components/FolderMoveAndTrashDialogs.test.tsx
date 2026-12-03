import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@/test-utils";
import type { LibraryItem } from "../api/folders";
import { FolderMoveAndTrashDialogs } from "./FolderMoveAndTrashDialogs";

const trashedFolder: LibraryItem = {
  id: "folder-1",
  trashBatchId: "batch-1",
  trashDetails: {
    originalPath: "My Library / Archive",
    itemCount: 3,
    deletedAt: "2025-01-01T00:00:00Z",
    purgeAfter: "2025-01-31T00:00:00Z",
  },
  type: "folder",
  name: "Archive",
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
};

function renderTrashDialogs({
  permanentItem = null,
  emptyTrashConfirmOpen = false,
  trashItemCount = 0,
}: {
  permanentItem?: LibraryItem | null;
  emptyTrashConfirmOpen?: boolean;
  trashItemCount?: number;
}) {
  return render(
    <FolderMoveAndTrashDialogs
      moveItem={null}
      targetFolderId={null}
      selectData={[]}
      permanentItem={permanentItem}
      emptyTrashConfirmOpen={emptyTrashConfirmOpen}
      confirmationText=""
      trashItemCount={trashItemCount}
      trashItemCountError={false}
      trashItemCountSuccess
      isPermanentDeletePending={false}
      isEmptyTrashPending={false}
      onTargetFolderChange={jest.fn()}
      onCloseMove={jest.fn()}
      onConfirmMove={jest.fn()}
      onClosePermanentDelete={jest.fn()}
      onCloseEmptyTrash={jest.fn()}
      onConfirmationTextChange={jest.fn()}
      onConfirmPermanentDelete={jest.fn()}
      onConfirmEmptyTrash={jest.fn()}
    />,
  );
}

describe("FolderMoveAndTrashDialogs", () => {
  it("includes the trashed item name and recursive count in permanent-delete confirmation", () => {
    renderTrashDialogs({ permanentItem: trashedFolder });

    expect(
      screen.getByText('Permanently delete "Archive" and its 3 items? This cannot be undone.'),
    ).toBeTruthy();
  });

  it("includes the active trash item count in empty-trash confirmation", () => {
    renderTrashDialogs({ emptyTrashConfirmOpen: true, trashItemCount: 1 });

    expect(
      screen.getByText("Permanently delete all 1 item in Trash? This cannot be undone."),
    ).toBeTruthy();
  });
});
