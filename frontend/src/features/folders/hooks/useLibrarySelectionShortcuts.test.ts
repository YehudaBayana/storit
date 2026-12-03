import { describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@/test-utils";
import type { LibraryBrowseItem } from "../api/libraryBrowse";
import { useLibrarySelectionShortcuts } from "./useLibrarySelectionShortcuts";

const selectedItems: LibraryBrowseItem[] = [
  {
    id: "folder-one",
    item_type: "folder",
    name: "Folder one",
    version: 1,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
  },
  {
    id: "media-one",
    item_type: "media",
    name: "Video one",
    version: 1,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
  },
];

function dispatchShortcut(options: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...options });
  act(() => window.dispatchEvent(event));
  return event;
}

describe("useLibrarySelectionShortcuts", () => {
  it.each(["Delete", "Backspace"])("trashes the full selection on %s", (key) => {
    const onTrashSelected = jest.fn<() => void>();
    renderHook(() =>
      useLibrarySelectionShortcuts({
        selectedItems,
        hasCutItems: false,
        onTrashSelected,
        onCutSelected: jest.fn<(items: LibraryBrowseItem[]) => void>(),
        onPaste: jest.fn<() => void>(),
      }),
    );

    const event = dispatchShortcut({ key });

    expect(event.defaultPrevented).toBe(true);
    expect(onTrashSelected).toHaveBeenCalledTimes(1);
  });

  it("cuts the selected items with the platform modifier", () => {
    const onCutSelected = jest.fn<(items: LibraryBrowseItem[]) => void>();
    renderHook(() =>
      useLibrarySelectionShortcuts({
        selectedItems,
        hasCutItems: false,
        onTrashSelected: jest.fn<() => void>(),
        onCutSelected,
        onPaste: jest.fn<() => void>(),
      }),
    );

    const event = dispatchShortcut({ key: "x", metaKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(onCutSelected).toHaveBeenCalledWith(selectedItems);
  });

  it("pastes pending cut items with the platform modifier", () => {
    const onPaste = jest.fn<() => void>();
    renderHook(() =>
      useLibrarySelectionShortcuts({
        selectedItems: [],
        hasCutItems: true,
        onTrashSelected: jest.fn<() => void>(),
        onCutSelected: jest.fn<(items: LibraryBrowseItem[]) => void>(),
        onPaste,
      }),
    );

    const event = dispatchShortcut({ key: "v", ctrlKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(onPaste).toHaveBeenCalledTimes(1);
  });

  it("leaves shortcuts alone in text fields and when there is no selection", () => {
    const onTrashSelected = jest.fn<() => void>();
    const onCutSelected = jest.fn<(items: LibraryBrowseItem[]) => void>();
    renderHook(() =>
      useLibrarySelectionShortcuts({
        selectedItems: [],
        hasCutItems: false,
        onTrashSelected,
        onCutSelected,
        onPaste: jest.fn<() => void>(),
      }),
    );

    const input = document.createElement("input");
    document.body.append(input);
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Backspace",
    });
    act(() => input.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(false);
    expect(onTrashSelected).not.toHaveBeenCalled();
    expect(dispatchShortcut({ key: "x", metaKey: true }).defaultPrevented).toBe(false);
    expect(onCutSelected).not.toHaveBeenCalled();
    input.remove();
  });
});
