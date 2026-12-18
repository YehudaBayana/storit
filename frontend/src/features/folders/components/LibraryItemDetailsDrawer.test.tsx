import { render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { LibraryItemDetailsDrawer } from "./LibraryItemDetailsDrawer";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

function renderWithMantine(ui: React.ReactElement) {
  return render(<MantineProvider>{ui}</MantineProvider>);
}

describe("LibraryItemDetailsDrawer", () => {
  it("renders folder metadata including path and child count", () => {
    const folder: LibraryBrowseItem = {
      id: "folder-1",
      item_type: "folder",
      name: "Trips",
      folder_id: "root",
      path: [
        { id: "root", name: "My Library" },
        { id: "folder-1", name: "Trips" },
      ],
      version: 2,
      child_count: 3,
      created_at: "2026-01-10T10:00:00Z",
      updated_at: "2026-02-15T12:30:00Z",
    };

    renderWithMantine(
      <LibraryItemDetailsDrawer item={folder} fallbackPathLabel="My Library" onClose={jest.fn()} />,
    );

    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(screen.getByText("Trips")).toBeInTheDocument();
    expect(screen.getByText("Folder")).toBeInTheDocument();
    expect(screen.getByText("My Library / Trips")).toBeInTheDocument();
    expect(screen.getByText("3 items")).toBeInTheDocument();
  });

  it("renders media metadata including size and duration", () => {
    const media: LibraryBrowseItem = {
      id: "media-1",
      item_type: "media",
      media_type: "video",
      name: "sunset.mp4",
      folder_id: "root",
      version: 1,
      size_bytes: 0,
      duration_ms: 95000,
      created_at: "2026-03-01T08:00:00Z",
      updated_at: "2026-03-01T08:00:00Z",
    };

    renderWithMantine(
      <LibraryItemDetailsDrawer
        item={media}
        fallbackPathLabel="My Library / Media"
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText("sunset.mp4")).toBeInTheDocument();
    expect(screen.getByText("My Library / Media")).toBeInTheDocument();
    expect(screen.getByText("0 B")).toBeInTheDocument();
    expect(screen.getByText("00:01:35")).toBeInTheDocument();
  });
});
