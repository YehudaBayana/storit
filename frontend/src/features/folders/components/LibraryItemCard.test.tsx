import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@/test-utils";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { LibraryItemCard } from "./LibraryItemCard";

const folder: LibraryBrowseItem = {
  id: "folder-1",
  item_type: "folder",
  name: "Travel",
  version: 1,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
};

describe("LibraryItemCard", () => {
  it("exposes the focused option state and forwards keyboard navigation", () => {
    const onPrimaryActionKeyDown = jest.fn();
    render(
      <LibraryItemCard
        item={folder}
        viewMode="grid"
        isFocused
        primaryActionTabIndex={0}
        onPrimaryActionKeyDown={onPrimaryActionKeyDown}
        onOpen={jest.fn()}
        onRename={jest.fn()}
        onMove={jest.fn()}
        onTrash={jest.fn()}
      />,
    );

    const option = screen.getByRole("option", { name: "Open folder Travel" });
    expect(option.getAttribute("aria-selected")).toBe("true");
    expect(option.getAttribute("tabindex")).toBe("0");

    fireEvent.keyDown(option, { key: "ArrowDown" });
    expect(onPrimaryActionKeyDown).toHaveBeenCalledTimes(1);
  });
});
