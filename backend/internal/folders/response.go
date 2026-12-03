package folders

import (
	"errors"
	"log/slog"
	"net/http"

	"backend/internal/httputil"
)

func writeLibraryFolderMutationError(responseWriter http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrInvalidInput):
		httputil.WriteError(responseWriter, http.StatusBadRequest, "INVALID_NAME", "folder name or move is invalid")
	case errors.Is(err, ErrNameTooLong):
		httputil.WriteError(responseWriter, http.StatusBadRequest, "NAME_TOO_LONG", "folder name exceeds the configured limit")
	case errors.Is(err, ErrNameConflict):
		httputil.WriteError(responseWriter, http.StatusConflict, "FOLDER_NAME_CONFLICT", "a folder with this name already exists")
	case errors.Is(err, ErrConflict):
		httputil.WriteError(responseWriter, http.StatusConflict, "VERSION_CONFLICT", "folder changed; reload and try again")
	case errors.Is(err, ErrDepthExceeded):
		httputil.WriteError(responseWriter, http.StatusUnprocessableEntity, "FOLDER_DEPTH_EXCEEDED", "folder depth limit exceeded")
	case errors.Is(err, ErrItemsLimitExceeded):
		httputil.WriteError(responseWriter, http.StatusUnprocessableEntity, "FOLDER_ITEM_LIMIT_EXCEEDED", "folder item limit exceeded")
	case errors.Is(err, ErrFolderCountExceeded):
		httputil.WriteError(responseWriter, http.StatusUnprocessableEntity, "FOLDER_COUNT_LIMIT_EXCEEDED", "folder count limit exceeded")
	case errors.Is(err, ErrNotFound):
		httputil.WriteError(responseWriter, http.StatusNotFound, "FOLDER_NOT_FOUND", "folder not found")
	default:
		slog.Error("Library folder mutation failed", "error", err)
		httputil.WriteError(responseWriter, http.StatusInternalServerError, "INTERNAL_ERROR", "folder operation failed")
	}
}
