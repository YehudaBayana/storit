import { apiClient } from "@/api/apiClient";

export interface FolderTreeNode {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  childCount: number;
  hasChildren: boolean;
}

export interface LibraryBrowseItem {
  id: string;
  item_type: "folder" | "media";
  media_type?: string;
  name: string;
  folder_id?: string | null;
  version: number;
  status?: string;
  size_bytes?: number;
  created_at: string;
  updated_at: string;
}

export interface LibraryContentsPage {
  data: LibraryBrowseItem[];
  meta: {
    requestId: string;
    nextCursor?: string;
    totalEstimate: number;
  };
}

export interface LibraryFolderPath {
  folders: {
    id: string;
    name: string;
    parent_id: string | null;
    depth: number;
  }[];
}

interface ApiEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
  };
}

export async function getFolderTree(rootId?: string, depth = 2) {
  const response = await apiClient<ApiEnvelope<FolderTreeNode[]>>("/api/library/tree", {
    params: { rootId, depth },
  });
  return response.data;
}

export async function getLibraryFolderPath(folderId: string) {
  const response = await apiClient<ApiEnvelope<LibraryFolderPath>>(
    `/api/library/folders/${encodeURIComponent(folderId)}/path`,
  );
  return response.data.folders;
}

export function getLibraryContents(
  folderId: string,
  options: {
    sort: "name" | "createdAt" | "updatedAt";
    direction: "asc" | "desc";
    cursor?: string;
  },
) {
  return apiClient<LibraryContentsPage>(
    `/api/library/folders/${encodeURIComponent(folderId)}/contents`,
    {
      params: {
        sort: options.sort,
        direction: options.direction,
        cursor: options.cursor,
      },
    },
  );
}
