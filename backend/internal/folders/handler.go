package folders

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"backend/internal/auth"
	"backend/internal/httputil"
	"backend/internal/storage"

	"github.com/google/uuid"
)

type Handler struct {
	repo  *Repository
	store storage.Storage
}

func NewHandler(repo *Repository, stores ...storage.Storage) *Handler {
	handler := &Handler{repo: repo}
	if len(stores) > 0 {
		handler.store = stores[0]
	}
	return handler
}

func (h *Handler) HandleRoot(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root folder")
		return
	}

	httputil.WriteJSON(w, http.StatusOK, root)
}

func (h *Handler) HandleList(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root folder")
		return
	}

	items, err := h.repo.ListContents(r.Context(), userID, root.ID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to list folders")
		return
	}

	// Filter out only folders or return folders as requested
	var folders []Folder
	for _, item := range items {
		if item.ItemType == "folder" {
			folders = append(folders, Folder{
				ID:        item.ID,
				OwnerID:   userID,
				ParentID:  item.FolderID,
				Name:      item.Name,
				Version:   item.Version,
				CreatedAt: item.CreatedAt,
				UpdatedAt: item.UpdatedAt,
			})
		}
	}
	if folders == nil {
		folders = []Folder{}
	}

	httputil.WriteJSON(w, http.StatusOK, folders)
}

func (h *Handler) HandleCreate(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	var req CreateFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}

	parentID := req.ParentID
	if parentID == nil {
		root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
		if err != nil {
			httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root folder")
			return
		}
		parentID = &root.ID
	}

	folder, err := h.repo.Create(r.Context(), userID, parentID, req.Name)
	if errors.Is(err, ErrInvalidInput) {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_name", "invalid folder name or input")
		return
	}
	if errors.Is(err, ErrConflict) {
		httputil.WriteError(w, http.StatusConflict, "conflict", "folder with this name already exists")
		return
	}
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "not_found", "parent folder not found")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to create folder")
		return
	}

	httputil.WriteJSON(w, http.StatusCreated, folder)
}

func (h *Handler) HandleContents(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	folderIDStr := r.PathValue("id")
	var folderID uuid.UUID
	if folderIDStr == "" || folderIDStr == "root" {
		root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
		if err != nil {
			httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root folder")
			return
		}
		folderID = root.ID
	} else {
		parsed, err := uuid.Parse(folderIDStr)
		if err != nil {
			httputil.WriteError(w, http.StatusBadRequest, "invalid_id", "invalid folder id")
			return
		}
		folderID = parsed
	}

	items, err := h.repo.ListContents(r.Context(), userID, folderID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to list folder contents")
		return
	}

	httputil.WriteJSON(w, http.StatusOK, items)
}

func (h *Handler) HandleUpdate(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	folderIDStr := r.PathValue("id")
	folderID, err := uuid.Parse(folderIDStr)
	if err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_id", "invalid folder id")
		return
	}

	var req UpdateFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}

	if req.Name == nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_name", "folder name is required")
		return
	}

	folder, err := h.repo.UpdateFolder(r.Context(), userID, folderID, *req.Name, req.Version)
	if errors.Is(err, ErrInvalidInput) {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_name", "invalid folder name")
		return
	}
	if errors.Is(err, ErrConflict) {
		httputil.WriteError(w, http.StatusConflict, "version_conflict", "version conflict or duplicate name")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to update folder")
		return
	}

	httputil.WriteJSON(w, http.StatusOK, folder)
}

func (h *Handler) HandleMove(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	var req MoveItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}

	err := h.repo.MoveItem(r.Context(), userID, req.ItemID, req.ItemType, req.TargetFolderID, req.Version)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "not_found", "item or target folder not found")
		return
	}
	if errors.Is(err, ErrConflict) {
		httputil.WriteError(w, http.StatusConflict, "version_conflict", "version conflict")
		return
	}
	if errors.Is(err, ErrInvalidInput) {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_move", "invalid move operation")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to move item")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	itemIDStr := r.PathValue("id")
	itemID, err := uuid.Parse(itemIDStr)
	if err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_id", "invalid item id")
		return
	}

	itemType := r.URL.Query().Get("type")
	if itemType == "" {
		itemType = "media"
	}

	err = h.repo.TrashItem(r.Context(), userID, itemID, itemType)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "not_found", "item not found")
		return
	}
	if errors.Is(err, ErrInvalidInput) {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_trash", "cannot trash root folder")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to trash item")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleListTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}

	items, err := h.repo.ListTrash(r.Context(), userID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to list trash")
		return
	}

	httputil.WriteJSON(w, http.StatusOK, items)
}

func (h *Handler) HandleRestoreTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	batchID, err := uuid.Parse(r.PathValue("batchId"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	}
	if err := h.repo.RestoreBatch(r.Context(), userID, batchID); errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	} else if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to restore trash batch")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandlePurgeTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	batchID, err := uuid.Parse(r.PathValue("batchId"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	}
	var confirmation struct {
		Confirm bool `json:"confirm"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&confirmation)
	}
	if !confirmation.Confirm {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "confirmation is required")
		return
	}
	videoKeys, err := h.repo.GetPurgeVideoKeys(r.Context(), userID, &batchID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare permanent delete")
		return
	}
	if err := h.repo.PurgeBatch(r.Context(), userID, batchID); err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to permanently delete trash batch")
		return
	}
	h.deleteMediaKeys(r.Context(), videoKeys)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleEmptyTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	var confirmation struct {
		Confirm bool `json:"confirm"`
	}
	if r.Body == nil || json.NewDecoder(r.Body).Decode(&confirmation) != nil || !confirmation.Confirm {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "confirmation is required")
		return
	}
	videoKeys, err := h.repo.GetPurgeVideoKeys(r.Context(), userID, nil)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare permanent delete")
		return
	}
	if err := h.repo.PurgeAll(r.Context(), userID); err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to empty trash")
		return
	}
	h.deleteMediaKeys(r.Context(), videoKeys)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) deleteMediaKeys(ctx context.Context, keys []string) {
	if h.store == nil {
		return
	}
	for _, key := range keys {
		if key != "" {
			_ = h.store.Delete(ctx, key)
		}
	}
}

func (h *Handler) HandleRestoreItem(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	var req RestoreItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	batchID, err := h.repo.FindActiveBatch(r.Context(), userID, req.ItemID, req.ItemType)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to find trash batch")
		return
	}
	if err := h.repo.RestoreBatch(r.Context(), userID, batchID); err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to restore item")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleBatchMove(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	var req BatchMoveRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	if len(req.Items) == 0 || len(req.Items) > 100 {
		httputil.WriteError(w, http.StatusBadRequest, "batch_limit_exceeded", "batch size must be between 1 and 100")
		return
	}
	targetFolderID := req.TargetParentID
	if targetFolderID == nil {
		root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
		if err != nil {
			httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root folder")
			return
		}
		targetFolderID = &root.ID
	}
	if err := h.repo.BatchMove(r.Context(), userID, req.Items, targetFolderID); err != nil {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "invalid_move", "one or more items could not be moved")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]int{"affectedCount": len(req.Items)})
}

func (h *Handler) HandleBatchTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	var req BatchTrashRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	if len(req.Items) == 0 || len(req.Items) > 100 {
		httputil.WriteError(w, http.StatusBadRequest, "batch_limit_exceeded", "batch size must be between 1 and 100")
		return
	}
	if err := h.repo.BatchTrash(r.Context(), userID, req.Items); err != nil {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "invalid_trash", "one or more items could not be trashed")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, map[string]int{"affectedCount": len(req.Items)})
}

func (h *Handler) HandleTree(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get root")
		return
	}
	rootID := root.ID
	if value := r.URL.Query().Get("rootId"); value != "" {
		parsed, err := uuid.Parse(value)
		if err != nil {
			httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
			return
		}
		rootID = parsed
	}
	depth := 2
	if value := r.URL.Query().Get("depth"); value != "" {
		if parsed, err := strconv.Atoi(value); err == nil {
			depth = parsed
		}
	}
	nodes, err := h.repo.ListTree(r.Context(), userID, rootID, depth)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to list folder tree")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, nodes)
}

func (h *Handler) HandleSearch(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	query := r.URL.Query().Get("q")
	if len([]rune(strings.TrimSpace(query))) < 2 {
		httputil.WriteJSON(w, http.StatusOK, []LibraryItem{})
		return
	}
	var folderID *uuid.UUID
	if value := r.URL.Query().Get("folderId"); value != "" {
		parsed, err := uuid.Parse(value)
		if err != nil {
			httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
			return
		}
		folderID = &parsed
	}
	scope := r.URL.Query().Get("scope")
	if scope == "all" {
		folderID = nil
	}
	items, err := h.repo.Search(r.Context(), userID, strings.TrimSpace(query), folderID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to search")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, items)
}

func (h *Handler) HandleFolder(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	folderID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	}
	folder, err := h.repo.GetByID(r.Context(), userID, folderID)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get folder")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, folder)
}

func (h *Handler) HandleCapabilities(w http.ResponseWriter, r *http.Request) {
	httputil.WriteJSON(w, http.StatusOK, Capabilities{
		MaxNameLength:        255,
		MaxDepth:             20,
		MaxItemsPerFolder:    10000,
		MaxFoldersPerUser:    5000,
		MaxBatchSize:         100,
		MaxSelectionForBatch: 100,
		TrashRetentionDays:   30,
	})
}
