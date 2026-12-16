import { apiClient } from "@/api/apiClient";

export interface FolderTreeNode {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  childCount: number;
  hasChildren: boolean;
}

export type LibrarySearchScope = "current" | "all";

export interface LibraryPathSegment {
  id: string;
  name: string;
}

export interface LibraryBrowseItem {
  id: string;
  item_type: "folder" | "media";
  media_type?: string;
  name: string;
  folder_id?: string | null;
  path?: LibraryPathSegment[];
  version: number;
  status?: string;
  size_bytes?: number;
  child_count?: number;
  duration_ms?: number;
  has_thumbnail?: boolean;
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

export interface LibraryFolderMutationResult {
  id: string;
  parent_id: string | null;
  name: string;
  is_root: boolean;
  depth: number;
  version: number;
}

export interface LibraryCapabilities {
  maxNameLength: number;
  maxDepth: number;
  maxItemsPerFolder: number;
  maxFoldersPerUser: number;
  maxBatchSize: number;
  maxSelectionForBatch: number;
  trashRetentionDays: number;
  defaultPageSize: number;
  maxPageSize: number;
}

interface ApiEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
  };
}

export async function createLibraryFolder(input: {
  parentId: string | null;
  name: string;
  idempotencyKey?: string;
}) {
  const response = await apiClient<ApiEnvelope<LibraryFolderMutationResult>>(
    "/api/library/folders",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export async function renameLibraryFolder(
  folderId: string,
  input: { name: string; version: number },
) {
  const response = await apiClient<ApiEnvelope<LibraryFolderMutationResult>>(
    `/api/library/folders/${encodeURIComponent(folderId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export async function moveLibraryFolder(
  folderId: string,
  input: { targetParentId: string; version: number; idempotencyKey: string },
) {
  const response = await apiClient<ApiEnvelope<LibraryFolderMutationResult>>(
    `/api/library/folders/${encodeURIComponent(folderId)}/move`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export function moveLibraryMedia(
  mediaId: string,
  input: { targetParentId: string; version: number; idempotencyKey: string },
) {
  return apiClient<void>("/api/library/move", {
    method: "POST",
    body: JSON.stringify({
      item_id: mediaId,
      item_type: "media",
      target_folder_id: input.targetParentId,
      version: input.version,
      idempotencyKey: input.idempotencyKey,
    }),
  });
}

export async function getLibraryCapabilities() {
  const response = await apiClient<ApiEnvelope<LibraryCapabilities>>("/api/library/capabilities");
  return response.data;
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
    sort: "name" | "createdAt" | "updatedAt" | "size";
    direction: "asc" | "desc";
    cursor?: string;
    limit?: number;
  },
) {
  return apiClient<LibraryContentsPage>(
    `/api/library/folders/${encodeURIComponent(folderId)}/contents`,
    {
      params: {
        sort: options.sort,
        direction: options.direction,
        cursor: options.cursor,
        limit: options.limit,
      },
    },
  );
}

export function searchLibraryItems(
  options: {
    query: string;
    scope: LibrarySearchScope;
    folderId?: string | null;
    sort?: "name" | "createdAt" | "updatedAt" | "size";
    direction?: "asc" | "desc";
    cursor?: string;
    limit?: number;
  },
  signal?: AbortSignal,
) {
  return apiClient<LibraryContentsPage>("/api/library/search", {
    signal,
    params: {
      q: options.query,
      scope: options.scope,
      folderId: options.scope === "current" ? (options.folderId ?? "root") : undefined,
      sort: options.sort,
      direction: options.direction,
      cursor: options.cursor,
      limit: options.limit,
    },
  });
}
