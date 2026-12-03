import { apiClient, RequestOptions } from "@/api/apiClient";

export interface Folder {
  id: string;
  owner_id: string;
  parent_id?: string | null;
  name: string;
  is_trash: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

type VideoStatus = "uploading" | "processing" | "ready" | "failed";

export interface LibraryItem {
  id: string;
  trashBatchId?: string;
  trashDetails?: {
    originalPath: string;
    itemCount: number;
    deletedAt: string;
    purgeAfter: string;
  };
  type: "folder" | "video";
  name: string;
  parent_id?: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  video?: {
    id: string;
    title: string;
    status: VideoStatus;
    size_bytes: number;
    duration_ms?: number | null;
    thumbnail_key?: string | null;
  };
}

export interface BackendLibraryItem {
  id: string;
  trashBatchId?: string;
  item_type: "folder" | "media";
  media_type?: string;
  name: string;
  folder_id?: string | null;
  version: number;
  status?: string;
  created_at: string;
  updated_at: string;
}

interface BackendTrashPage {
  data: {
    batchId: string;
    itemId: string;
    itemType: "folder" | "media";
    name: string;
    originalParentId?: string | null;
    originalPath: string;
    itemCount: number;
    deletedAt: string;
    purgeAfter: string;
  }[];
  meta: {
    requestId: string;
    nextCursor?: string;
    totalEstimate: number;
    totalItemCount?: number;
  };
}

export function listFolders(options?: RequestOptions) {
  return apiClient<Folder[]>("/api/folders", options);
}

export function createFolder(input: { name: string; parent_id?: string | null }) {
  return apiClient<Folder>("/api/folders", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateFolder(
  id: string,
  patch: { name?: string; parent_id?: string | null; version?: number },
) {
  return apiClient<Folder>(`/api/folders/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function deleteFolder(id: string) {
  return apiClient<void>(`/api/folders/items/${id}?type=folder`, {
    method: "DELETE",
  });
}

export function deleteLibraryItem(id: string, itemType: "folder" | "video") {
  const backendType = itemType === "folder" ? "folder" : "media";
  return apiClient<void>(`/api/folders/items/${id}?type=${backendType}`, {
    method: "DELETE",
  });
}

export async function getFolderContents(
  id: string,
  options?: RequestOptions,
): Promise<LibraryItem[]> {
  const rawItems = await apiClient<BackendLibraryItem[]>(`/api/folders/${id}/contents`, options);
  return (rawItems || []).map((item) => {
    const isFolder = item.item_type === "folder";
    return {
      id: item.id,
      trashBatchId: item.trashBatchId,
      type: isFolder ? "folder" : "video",
      name: item.name,
      parent_id: item.folder_id,
      version: item.version,
      created_at: item.created_at,
      updated_at: item.updated_at,
      video: !isFolder
        ? {
            id: item.id,
            title: item.name,
            status: (item.status as VideoStatus) || "ready",
            size_bytes: 0,
          }
        : undefined,
    };
  });
}

export function moveLibraryItem(input: {
  item_id: string;
  item_type: "folder" | "video";
  target_folder_id?: string | null;
  version?: number;
}) {
  const backendType = input.item_type === "folder" ? "folder" : "media";
  return apiClient<void>("/api/library/move", {
    method: "POST",
    body: JSON.stringify({
      ...input,
      item_type: backendType,
    }),
  });
}

export async function getTrashItems(options?: RequestOptions): Promise<LibraryItem[]> {
  const items: LibraryItem[] = [];
  let cursor: string | undefined;
  do {
    const trashPage = await apiClient<BackendTrashPage>("/api/library/trash", {
      ...options,
      params: { ...options?.params, limit: 500, cursor },
    });
    items.push(
      ...trashPage.data.map((item) => {
        const isFolder = item.itemType === "folder";
        const type: LibraryItem["type"] = isFolder ? "folder" : "video";
        const status: VideoStatus = "ready";
        return {
          id: item.itemId,
          trashBatchId: item.batchId,
          trashDetails: {
            originalPath: item.originalPath,
            itemCount: item.itemCount,
            deletedAt: item.deletedAt,
            purgeAfter: item.purgeAfter,
          },
          type,
          name: item.name,
          parent_id: item.originalParentId,
          version: 1,
          created_at: item.deletedAt,
          updated_at: item.deletedAt,
          video: !isFolder
            ? {
                id: item.itemId,
                title: item.name,
                status,
                size_bytes: 0,
              }
            : undefined,
        };
      }),
    );
    cursor = trashPage.meta.nextCursor;
  } while (cursor);
  return items;
}

export async function getTrashBatchCount() {
  const trashPage = await apiClient<BackendTrashPage>("/api/library/trash", {
    params: { limit: 1 },
  });
  return trashPage.meta.totalEstimate;
}

export async function getTrashItemCount() {
  const trashPage = await apiClient<BackendTrashPage>("/api/library/trash", {
    params: { limit: 1 },
  });
  return trashPage.meta.totalItemCount ?? 0;
}

export function restoreLibraryItem(input: { item_id: string; item_type: "folder" | "video" }) {
  const backendType = input.item_type === "folder" ? "folder" : "media";
  return apiClient<void>("/api/library/restore", {
    method: "POST",
    body: JSON.stringify({
      ...input,
      item_type: backendType,
    }),
  });
}

export function emptyTrashBin(confirmationText = "") {
  return apiClient<void>("/api/library/trash", {
    method: "DELETE",
    body: JSON.stringify({ confirm: true, confirmationText }),
  });
}

export function permanentlyDeleteTrashBatch(batchId: string, confirmationText = "") {
  return apiClient<void>(`/api/library/trash/${batchId}`, {
    method: "DELETE",
    body: JSON.stringify({ confirm: true, confirmationText }),
  });
}

export function batchTrashItems(
  items: { type: "folder" | "media"; id: string; version?: number }[],
) {
  return apiClient<{
    data: { batchId: string; itemCount: number }[];
    meta: { requestId: string };
  }>("/api/library/items/batch-trash", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

export function batchMoveItems(
  items: { type: "folder" | "media"; id: string; version?: number }[],
  targetParentId: string | null,
  idempotencyKey = crypto.randomUUID(),
) {
  return apiClient<{ data: BackendLibraryItem[]; meta: { requestId: string } }>(
    "/api/library/items/batch-move",
    {
      method: "POST",
      body: JSON.stringify({ items, targetParentId, idempotencyKey }),
    },
  );
}
