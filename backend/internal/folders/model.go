package folders

import (
	"time"

	"github.com/google/uuid"
)

type Folder struct {
	ID               uuid.UUID  `json:"id"`
	OwnerID          uuid.UUID  `json:"owner_id"`
	ParentID         *uuid.UUID `json:"parent_id"`
	Name             string     `json:"name"`
	NameNormalized   string     `json:"name_normalized"`
	IsRoot           bool       `json:"is_root"`
	Depth            int        `json:"depth"`
	Version          int        `json:"version"`
	TrashedAt        *time.Time `json:"trashed_at,omitempty"`
	DeletedBatchID   *uuid.UUID `json:"deleted_batch_id,omitempty"`
	OriginalParentID *uuid.UUID `json:"original_parent_id,omitempty"`
	OriginalName     *string    `json:"original_name,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type PathSegment struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type LibraryItem struct {
	ID           uuid.UUID     `json:"id"`
	TrashBatchID *uuid.UUID    `json:"trashBatchId,omitempty"`
	ItemType     string        `json:"item_type"`            // "folder" or "media"
	MediaType    string        `json:"media_type,omitempty"` // "video", etc.
	Name         string        `json:"name"`
	FolderID     *uuid.UUID    `json:"folder_id,omitempty"`
	Path         []PathSegment `json:"path,omitempty"`
	Version      int           `json:"version"`
	Status       string        `json:"status,omitempty"`
	SizeBytes    *int64        `json:"size_bytes,omitempty"`
	ChildCount   *int          `json:"child_count,omitempty"`
	DurationMs   *int          `json:"duration_ms,omitempty"`
	HasThumbnail *bool         `json:"has_thumbnail,omitempty"`
	CreatedAt    time.Time     `json:"created_at"`
	UpdatedAt    time.Time     `json:"updated_at"`
}

type TrashBatch struct {
	ID                   uuid.UUID  `json:"id"`
	OwnerID              uuid.UUID  `json:"owner_id"`
	RootItemType         string     `json:"root_item_type"`
	RootItemID           uuid.UUID  `json:"root_item_id"`
	OriginalParentID     *uuid.UUID `json:"original_parent_id,omitempty"`
	OriginalPathSnapshot string     `json:"original_path_snapshot,omitempty"`
	ItemCount            int        `json:"item_count"`
	DeletedAt            time.Time  `json:"deleted_at"`
	PurgeAfter           time.Time  `json:"purge_after"`
	Status               string     `json:"status"`
}

type TrashEntry struct {
	BatchID          uuid.UUID  `json:"batchId"`
	ItemID           uuid.UUID  `json:"itemId"`
	ItemType         string     `json:"itemType"`
	Name             string     `json:"name"`
	OriginalParentID *uuid.UUID `json:"originalParentId,omitempty"`
	OriginalPath     string     `json:"originalPath"`
	ItemCount        int        `json:"itemCount"`
	DeletedAt        time.Time  `json:"deletedAt"`
	PurgeAfter       time.Time  `json:"purgeAfter"`
}

type TrashPage struct {
	Data []TrashEntry `json:"data"`
	Meta ContentsMeta `json:"meta"`
}

type CreateFolderRequest struct {
	ParentID *uuid.UUID `json:"parent_id"`
	Name     string     `json:"name"`
}

type CreateLibraryFolderRequest struct {
	ParentID       *uuid.UUID `json:"parentId"`
	Name           string     `json:"name"`
	IdempotencyKey string     `json:"idempotencyKey,omitempty"`
}

type UpdateFolderRequest struct {
	Name    *string `json:"name"`
	Version int     `json:"version"`
}

type RenameLibraryFolderRequest struct {
	Name    string `json:"name"`
	Version int    `json:"version"`
}

type MoveLibraryFolderRequest struct {
	TargetParentID uuid.UUID `json:"targetParentId"`
	Version        int       `json:"version"`
	IdempotencyKey string    `json:"idempotencyKey,omitempty"`
}

type MoveItemRequest struct {
	ItemID         uuid.UUID  `json:"item_id"`
	ItemType       string     `json:"item_type"` // "folder" or "media"
	TargetFolderID *uuid.UUID `json:"target_folder_id"`
	Version        int        `json:"version"`
	IdempotencyKey string     `json:"idempotencyKey,omitempty"`
}

type Capabilities struct {
	MaxNameLength        int `json:"maxNameLength"`
	MaxDepth             int `json:"maxDepth"`
	MaxItemsPerFolder    int `json:"maxItemsPerFolder"`
	MaxFoldersPerUser    int `json:"maxFoldersPerUser"`
	MaxBatchSize         int `json:"maxBatchSize"`
	MaxSelectionForBatch int `json:"maxSelectionForBatch"`
	TrashRetentionDays   int `json:"trashRetentionDays"`
	DefaultPageSize      int `json:"defaultPageSize"`
	MaxPageSize          int `json:"maxPageSize"`
}

type ContentsPage struct {
	Data []LibraryItem `json:"data"`
	Meta ContentsMeta  `json:"meta"`
}

type ContentsMeta struct {
	RequestID      string `json:"requestId"`
	NextCursor     string `json:"nextCursor,omitempty"`
	Total          int    `json:"totalEstimate"`
	TotalItemCount int    `json:"totalItemCount,omitempty"`
}

type APIResponse[T any] struct {
	Data T            `json:"data"`
	Meta ResponseMeta `json:"meta"`
}

type ResponseMeta struct {
	RequestID string `json:"requestId"`
}

type FolderPath struct {
	Folders []Folder `json:"folders"`
}

type FolderMetadata struct {
	Folder       Folder       `json:"folder"`
	Capabilities Capabilities `json:"capabilities"`
}

type RestoreItemRequest struct {
	ItemID   uuid.UUID `json:"item_id"`
	ItemType string    `json:"item_type"`
}

type BatchItem struct {
	Type    string    `json:"type"`
	ID      uuid.UUID `json:"id"`
	Version int       `json:"version"`
}

type BatchMoveRequest struct {
	Items          []BatchItem `json:"items"`
	TargetParentID *uuid.UUID  `json:"targetParentId"`
	IdempotencyKey string      `json:"idempotencyKey,omitempty"`
}

type BatchTrashRequest struct {
	Items []BatchItem `json:"items"`
}

type BatchTrashResult struct {
	BatchID   uuid.UUID `json:"batchId"`
	ItemCount int       `json:"itemCount"`
}

type TreeNode struct {
	ID          uuid.UUID  `json:"id"`
	Name        string     `json:"name"`
	ParentID    *uuid.UUID `json:"parentId"`
	Depth       int        `json:"depth"`
	ChildCount  int        `json:"childCount"`
	HasChildren bool       `json:"hasChildren"`
}
