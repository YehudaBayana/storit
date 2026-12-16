package folders

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"backend/internal/auth"
	"backend/internal/config"
	"backend/internal/httputil"
	"backend/internal/storage"

	"github.com/google/uuid"
)

type Handler struct {
	repo   *Repository
	store  storage.Storage
	limits config.FolderLimits
}

func NewHandler(repo *Repository, stores ...storage.Storage) *Handler {
	handler := &Handler{repo: repo, limits: repo.limits}
	if len(stores) > 0 {
		handler.store = stores[0]
	}
	return handler
}

func (h *Handler) allowMutation(
	responseWriter http.ResponseWriter,
	request *http.Request,
	ownerID uuid.UUID,
	batchMove bool,
) bool {
	allowed, retryAt, err := h.repo.ConsumeMutationRateLimit(
		request.Context(),
		ownerID,
		"mutations",
		config.FolderMutationRequestsPerMinute,
	)
	if err != nil {
		writeLibraryFolderMutationError(responseWriter, err)
		return false
	}
	if !allowed {
		responseWriter.Header().Set("Retry-After", strconv.Itoa(max(1, int(time.Until(retryAt).Seconds()))))
		httputil.WriteError(responseWriter, http.StatusTooManyRequests, "RATE_LIMITED", "too many folder mutations")
		return false
	}
	if !batchMove {
		return true
	}
	allowed, retryAt, err = h.repo.ConsumeMutationRateLimit(
		request.Context(),
		ownerID,
		"batch-moves",
		config.FolderBatchMovesPerMinute,
	)
	if err != nil {
		writeLibraryFolderMutationError(responseWriter, err)
		return false
	}
	if !allowed {
		responseWriter.Header().Set("Retry-After", strconv.Itoa(max(1, int(time.Until(retryAt).Seconds()))))
		httputil.WriteError(responseWriter, http.StatusTooManyRequests, "RATE_LIMITED", "too many batch moves")
		return false
	}
	return true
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
	if !h.allowMutation(w, r, userID, false) {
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
	if errors.Is(err, ErrNameTooLong) {
		httputil.WriteError(w, http.StatusBadRequest, "name_too_long", "folder name exceeds the configured limit")
		return
	}
	if errors.Is(err, ErrNameConflict) {
		httputil.WriteError(w, http.StatusConflict, "folder_name_conflict", "folder with this name already exists")
		return
	}
	if errors.Is(err, ErrDepthExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "folder_depth_exceeded", "folder depth limit exceeded")
		return
	}
	if errors.Is(err, ErrItemsLimitExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "folder_item_limit_exceeded", "folder item limit exceeded")
		return
	}
	if errors.Is(err, ErrFolderCountExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "folder_count_limit_exceeded", "folder count limit exceeded")
		return
	}
	if errors.Is(err, ErrConflict) {
		httputil.WriteError(w, http.StatusConflict, "conflict", "folder creation conflict")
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

func (h *Handler) HandleLibraryCreate(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	var request CreateLibraryFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid request body")
		return
	}
	parentID := request.ParentID
	if parentID == nil {
		root, err := h.repo.GetOrCreateRoot(r.Context(), userID)
		if err != nil {
			writeLibraryFolderMutationError(w, err)
			return
		}
		parentID = &root.ID
	}
	folder, err := h.repo.Create(r.Context(), userID, parentID, request.Name, request.IdempotencyKey)
	if err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusCreated, APIResponse[Folder]{
		Data: folder,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleLibraryRename(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	folderID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "FOLDER_NOT_FOUND", "folder not found")
		return
	}
	var request RenameLibraryFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid request body")
		return
	}
	if request.Version < 1 {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "a folder version is required")
		return
	}
	existingFolder, err := h.repo.GetByID(r.Context(), userID, folderID)
	if err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	if existingFolder.IsRoot {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_NAME", "the library root cannot be renamed")
		return
	}
	folder, err := h.repo.UpdateFolder(r.Context(), userID, folderID, request.Name, request.Version)
	if err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, APIResponse[Folder]{
		Data: folder,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleLibraryMove(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	folderID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "FOLDER_NOT_FOUND", "folder not found")
		return
	}
	var request MoveLibraryFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid request body")
		return
	}
	if request.TargetParentID == uuid.Nil || request.Version < 1 {
		httputil.WriteError(w, http.StatusBadRequest, "INVALID_REQUEST", "target parent and folder version are required")
		return
	}
	folder, err := h.repo.MoveFolder(
		r.Context(),
		userID,
		folderID,
		request.TargetParentID,
		request.Version,
		request.IdempotencyKey,
	)
	if err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	httputil.WriteJSON(w, http.StatusOK, APIResponse[Folder]{
		Data: folder,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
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

	if _, folderErr := h.repo.GetByID(r.Context(), userID, folderID); errors.Is(folderErr, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	} else if folderErr != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to get folder")
		return
	}
	items, err := h.repo.ListContents(r.Context(), userID, folderID)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	}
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
	if !h.allowMutation(w, r, userID, false) {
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
	if errors.Is(err, ErrNameTooLong) {
		httputil.WriteError(w, http.StatusBadRequest, "name_too_long", "folder name exceeds the configured limit")
		return
	}
	if errors.Is(err, ErrNameConflict) {
		httputil.WriteError(w, http.StatusConflict, "folder_name_conflict", "folder with this name already exists")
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
	if !h.allowMutation(w, r, userID, false) {
		return
	}

	var req MoveItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}

	err := h.repo.MoveItem(
		r.Context(),
		userID,
		req.ItemID,
		req.ItemType,
		req.TargetFolderID,
		req.Version,
		req.IdempotencyKey,
	)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "not_found", "item or target folder not found")
		return
	}
	if errors.Is(err, ErrConflict) {
		httputil.WriteError(w, http.StatusConflict, "version_conflict", "version conflict")
		return
	}
	if errors.Is(err, ErrDepthExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "folder_depth_exceeded", "folder depth limit exceeded")
		return
	}
	if errors.Is(err, ErrItemsLimitExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "folder_item_limit_exceeded", "folder item limit exceeded")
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
	if !h.allowMutation(w, r, userID, false) {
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

func (h *Handler) HandleLibraryTrash(responseWriter http.ResponseWriter, request *http.Request) {
	ownerID, ok := auth.UserIDFrom(request.Context())
	if !ok {
		httputil.WriteError(responseWriter, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	limit := h.limits.ContentsPageSize
	if limitValue := request.URL.Query().Get("limit"); limitValue != "" {
		parsedLimit, err := strconv.Atoi(limitValue)
		if err != nil || parsedLimit < config.MinimumFolderContentsPageSize || parsedLimit > h.limits.MaxContentsPageSize {
			httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid trash page limit")
			return
		}
		limit = parsedLimit
	}
	cursor, err := parseTrashCursor(request.URL.Query().Get("cursor"))
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid trash cursor")
		return
	}
	entries, nextCursor, total, totalItemCount, err := h.repo.ListTrashPage(request.Context(), ownerID, limit, cursor)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to list trash")
		return
	}
	httputil.WriteJSON(responseWriter, http.StatusOK, TrashPage{
		Data: entries,
		Meta: ContentsMeta{
			RequestID:      uuid.NewString(),
			NextCursor:     nextCursor,
			Total:          total,
			TotalItemCount: totalItemCount,
		},
	})
}

func (h *Handler) HandleRestoreTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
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
	} else if errors.Is(err, ErrDepthExceeded) || errors.Is(err, ErrItemsLimitExceeded) ||
		errors.Is(err, ErrFolderCountExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "restore_limit_exceeded", "the item cannot be restored because its destination has reached a library limit")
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
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	batchID, err := uuid.Parse(r.PathValue("batchId"))
	if err != nil {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	}
	var confirmation struct {
		Confirm          bool   `json:"confirm"`
		ConfirmationText string `json:"confirmationText"`
	}
	if r.Body == nil || json.NewDecoder(r.Body).Decode(&confirmation) != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "confirmation is required")
		return
	}
	if !confirmation.Confirm {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "confirmation is required")
		return
	}
	itemCount, err := h.repo.CountActiveTrashBatchItems(r.Context(), userID, batchID)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	}
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to inspect trash batch")
		return
	}
	if itemCount > config.TrashTypedConfirmationItemLimit && confirmation.ConfirmationText != "DELETE" {
		httputil.WriteError(w, http.StatusBadRequest, "confirmation_required", "type DELETE to permanently delete this batch")
		return
	}
	if err := h.repo.ClaimTrashBatchForPurge(r.Context(), userID, batchID); errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	} else if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare permanent delete")
		return
	}
	videoKeys, err := h.repo.GetPurgeVideoKeys(r.Context(), userID, &batchID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare permanent delete")
		return
	}
	if err := h.deleteMediaKeys(r.Context(), videoKeys); err != nil {
		slog.Error("Failed to delete trashed media assets", "error", err, "owner_id", userID, "batch_id", batchID)
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to delete media assets; try again")
		return
	}
	if err := h.repo.PurgeBatch(r.Context(), userID, batchID); err != nil {
		if errors.Is(err, ErrNotFound) {
			httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
			return
		}
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to permanently delete trash batch")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleEmptyTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	var confirmation struct {
		Confirm          bool   `json:"confirm"`
		ConfirmationText string `json:"confirmationText"`
	}
	if r.Body == nil || json.NewDecoder(r.Body).Decode(&confirmation) != nil || !confirmation.Confirm {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "confirmation is required")
		return
	}
	itemCount, err := h.repo.CountActiveTrashItems(r.Context(), userID)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to inspect trash")
		return
	}
	if itemCount > config.TrashTypedConfirmationItemLimit && confirmation.ConfirmationText != "DELETE" {
		httputil.WriteError(w, http.StatusBadRequest, "confirmation_required", "type DELETE to permanently empty Trash")
		return
	}
	if err := h.repo.ClaimAllTrashForPurge(r.Context(), userID); err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare empty Trash")
		return
	}
	videoKeys, err := h.repo.GetPurgeVideoKeys(r.Context(), userID, nil)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to prepare permanent delete")
		return
	}
	if err := h.deleteMediaKeys(r.Context(), videoKeys); err != nil {
		slog.Error("Failed to delete trashed media assets", "error", err, "owner_id", userID)
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to delete media assets; try again")
		return
	}
	if err := h.repo.PurgeAll(r.Context(), userID); err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to empty trash")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) deleteMediaKeys(ctx context.Context, keys []string) error {
	return deleteTrashMediaAssets(ctx, h.store, keys)
}

func (h *Handler) HandleRestoreItem(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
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
	if err := h.repo.RestoreBatch(r.Context(), userID, batchID); errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "trash_batch_not_found", "trash batch not found")
		return
	} else if errors.Is(err, ErrDepthExceeded) || errors.Is(err, ErrItemsLimitExceeded) ||
		errors.Is(err, ErrFolderCountExceeded) {
		httputil.WriteError(w, http.StatusUnprocessableEntity, "restore_limit_exceeded", "the item cannot be restored because its destination has reached a library limit")
		return
	} else if err != nil {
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
	if !h.allowMutation(w, r, userID, true) {
		return
	}
	var req BatchMoveRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	if len(req.Items) == 0 || len(req.Items) > h.limits.MaxBatchSize {
		httputil.WriteError(w, http.StatusBadRequest, "batch_limit_exceeded", "batch size exceeds the configured limit")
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
	if err := h.repo.BatchMove(r.Context(), userID, req.Items, targetFolderID, req.IdempotencyKey); err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	items, err := h.repo.ListContents(r.Context(), userID, *targetFolderID)
	if err != nil {
		writeLibraryFolderMutationError(w, err)
		return
	}
	movedItemIDs := make(map[string]struct{}, len(req.Items))
	for _, item := range req.Items {
		movedItemIDs[item.Type+":"+item.ID.String()] = struct{}{}
	}
	movedItems := make([]LibraryItem, 0, len(req.Items))
	for _, item := range items {
		if _, ok := movedItemIDs[item.ItemType+":"+item.ID.String()]; ok {
			movedItems = append(movedItems, item)
		}
	}
	httputil.WriteJSON(w, http.StatusOK, APIResponse[[]LibraryItem]{
		Data: movedItems,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleBatchTrash(w http.ResponseWriter, r *http.Request) {
	userID, ok := auth.UserIDFrom(r.Context())
	if !ok {
		httputil.WriteError(w, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	if !h.allowMutation(w, r, userID, false) {
		return
	}
	var req BatchTrashRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httputil.WriteError(w, http.StatusBadRequest, "invalid_request", "invalid request body")
		return
	}
	if len(req.Items) == 0 || len(req.Items) > h.limits.MaxBatchSize {
		httputil.WriteError(w, http.StatusBadRequest, "batch_limit_exceeded", "batch size exceeds the configured limit")
		return
	}
	batches, err := h.repo.BatchTrash(r.Context(), userID, req.Items)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httputil.WriteError(w, http.StatusNotFound, "item_not_found", "one or more items were not found")
		} else if errors.Is(err, ErrConflict) {
			httputil.WriteError(w, http.StatusConflict, "version_conflict", "one or more items have changed")
		} else if errors.Is(err, ErrInvalidInput) {
			httputil.WriteError(w, http.StatusBadRequest, "invalid_trash", "one or more items cannot be trashed")
		} else {
			httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to trash items")
		}
		return
	}
	httputil.WriteJSON(w, http.StatusOK, APIResponse[[]BatchTrashResult]{
		Data: batches,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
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
	depth := config.DefaultFolderTreeDepth
	if value := r.URL.Query().Get("depth"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < config.MinimumFolderTreeDepth || parsed > h.limits.MaxDepth {
			httputil.WriteError(w, http.StatusBadRequest, "invalid_depth", "tree depth is outside the configured limit")
			return
		}
		depth = parsed
	} else if depth > h.limits.MaxDepth {
		depth = h.limits.MaxDepth
	}
	if _, err := h.repo.GetByID(r.Context(), userID, rootID); errors.Is(err, ErrNotFound) {
		httputil.WriteError(w, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	} else if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to find tree root")
		return
	}
	nodes, err := h.repo.ListTree(r.Context(), userID, rootID, depth)
	if err != nil {
		httputil.WriteError(w, http.StatusInternalServerError, "internal_error", "failed to list folder tree")
		return
	}
	httputil.WriteJSON(w, http.StatusOK, APIResponse[[]TreeNode]{
		Data: nodes,
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleSearch(responseWriter http.ResponseWriter, request *http.Request) {
	userID, ok := auth.UserIDFrom(request.Context())
	if !ok {
		httputil.WriteError(responseWriter, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	options, err := parseContentsOptions(request.URL.Query(), h.limits)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid search query")
		return
	}
	scope := request.URL.Query().Get("scope")
	folderIDParam := request.URL.Query().Get("folderId")
	if scope == "" {
		if folderIDParam != "" {
			scope = "current"
		} else {
			scope = "all"
		}
	}
	if scope != "current" && scope != "all" {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid search scope")
		return
	}

	trimmedQuery := strings.TrimSpace(request.URL.Query().Get("q"))
	if len([]rune(trimmedQuery)) < config.MinLibrarySearchQueryRunes {
		httputil.WriteJSON(responseWriter, http.StatusOK, ContentsPage{
			Data: []LibraryItem{},
			Meta: ContentsMeta{RequestID: uuid.NewString(), Total: 0},
		})
		return
	}

	var folderID *uuid.UUID
	if scope == "current" {
		resolvedFolderID, ok := h.resolveLibraryFolderID(responseWriter, request, userID, folderIDParam)
		if !ok {
			return
		}
		folderID = &resolvedFolderID
	}

	items, err := h.repo.Search(request.Context(), userID, trimmedQuery, folderID)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to search")
		return
	}
	total := len(items)
	page, nextCursor, err := paginateContents(items, options)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid search cursor")
		return
	}
	httputil.WriteJSON(responseWriter, http.StatusOK, ContentsPage{
		Data: page,
		Meta: ContentsMeta{RequestID: uuid.NewString(), NextCursor: nextCursor, Total: total},
	})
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
	httputil.WriteJSON(w, http.StatusOK, APIResponse[FolderMetadata]{
		Data: FolderMetadata{Folder: folder, Capabilities: h.capabilities()},
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleCapabilities(w http.ResponseWriter, r *http.Request) {
	httputil.WriteJSON(w, http.StatusOK, APIResponse[Capabilities]{
		Data: h.capabilities(),
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) HandleLibraryContents(responseWriter http.ResponseWriter, request *http.Request) {
	userID, ok := auth.UserIDFrom(request.Context())
	if !ok {
		httputil.WriteError(responseWriter, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	folderID, ok := h.libraryFolderID(responseWriter, request, userID)
	if !ok {
		return
	}
	options, err := parseContentsOptions(request.URL.Query(), h.limits)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid contents query")
		return
	}
	items, err := h.repo.ListContents(request.Context(), userID, folderID)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(responseWriter, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	}
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to list folder contents")
		return
	}
	total := len(items)
	page, nextCursor, err := paginateContents(items, options)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusBadRequest, "invalid_request", "invalid contents cursor")
		return
	}
	httputil.WriteJSON(responseWriter, http.StatusOK, ContentsPage{
		Data: page,
		Meta: ContentsMeta{RequestID: uuid.NewString(), NextCursor: nextCursor, Total: total},
	})
}

func (h *Handler) HandleFolderPath(responseWriter http.ResponseWriter, request *http.Request) {
	userID, ok := auth.UserIDFrom(request.Context())
	if !ok {
		httputil.WriteError(responseWriter, http.StatusUnauthorized, "unauthenticated", "authentication required")
		return
	}
	folderID, ok := h.libraryFolderID(responseWriter, request, userID)
	if !ok {
		return
	}
	path, err := h.repo.ListPath(request.Context(), userID, folderID)
	if errors.Is(err, ErrNotFound) {
		httputil.WriteError(responseWriter, http.StatusNotFound, "folder_not_found", "folder not found")
		return
	}
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to get folder path")
		return
	}
	httputil.WriteJSON(responseWriter, http.StatusOK, APIResponse[FolderPath]{
		Data: FolderPath{Folders: path},
		Meta: ResponseMeta{RequestID: uuid.NewString()},
	})
}

func (h *Handler) libraryFolderID(responseWriter http.ResponseWriter, request *http.Request, userID uuid.UUID) (uuid.UUID, bool) {
	return h.resolveLibraryFolderID(responseWriter, request, userID, request.PathValue("id"))
}

func (h *Handler) resolveLibraryFolderID(responseWriter http.ResponseWriter, request *http.Request, userID uuid.UUID, value string) (uuid.UUID, bool) {
	if value == "" || value == "root" {
		root, err := h.repo.GetOrCreateRoot(request.Context(), userID)
		if err != nil {
			httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to get root folder")
			return uuid.Nil, false
		}
		return root.ID, true
	}
	folderID, err := uuid.Parse(value)
	if err != nil {
		httputil.WriteError(responseWriter, http.StatusNotFound, "folder_not_found", "folder not found")
		return uuid.Nil, false
	}
	if _, err := h.repo.GetByID(request.Context(), userID, folderID); errors.Is(err, ErrNotFound) {
		httputil.WriteError(responseWriter, http.StatusNotFound, "folder_not_found", "folder not found")
		return uuid.Nil, false
	} else if err != nil {
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "internal_error", "failed to get folder")
		return uuid.Nil, false
	}
	return folderID, true
}

func (h *Handler) capabilities() Capabilities {
	return Capabilities{
		MaxNameLength:        h.limits.MaxNameLength,
		MaxDepth:             h.limits.MaxDepth,
		MaxItemsPerFolder:    h.limits.MaxItemsPerFolder,
		MaxFoldersPerUser:    h.limits.MaxFoldersPerUser,
		MaxBatchSize:         h.limits.MaxBatchSize,
		MaxSelectionForBatch: h.limits.MaxSelectionForBatch,
		TrashRetentionDays:   h.limits.TrashRetentionDays,
		DefaultPageSize:      h.limits.ContentsPageSize,
		MaxPageSize:          h.limits.MaxContentsPageSize,
	}
}
