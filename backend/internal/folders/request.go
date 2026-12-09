package folders

import (
	"encoding/base64"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"backend/internal/config"

	"github.com/google/uuid"
)

type contentsOptions struct {
	sort      string
	direction string
	limit     int
	cursor    string
}

func parseContentsOptions(query url.Values, limits config.FolderLimits) (contentsOptions, error) {
	options := contentsOptions{
		sort:      query.Get("sort"),
		direction: query.Get("direction"),
		limit:     limits.ContentsPageSize,
		cursor:    query.Get("cursor"),
	}
	if options.sort == "" {
		options.sort = "name"
	}
	if options.direction == "" {
		options.direction = "asc"
	}
	switch options.sort {
	case "name", "createdAt", "updatedAt", "size":
	default:
		return contentsOptions{}, fmt.Errorf("unsupported sort field")
	}
	if options.direction != "asc" && options.direction != "desc" {
		return contentsOptions{}, fmt.Errorf("unsupported sort direction")
	}
	if value := query.Get("limit"); value != "" {
		parsedLimit, err := strconv.Atoi(value)
		if err != nil || parsedLimit < config.MinimumFolderContentsPageSize || parsedLimit > limits.MaxContentsPageSize {
			return contentsOptions{}, fmt.Errorf("invalid page limit")
		}
		options.limit = parsedLimit
	}
	return options, nil
}

type trashCursor struct {
	deletedAt time.Time
	batchID   uuid.UUID
}

func encodeTrashCursor(cursor trashCursor) string {
	value := cursor.deletedAt.UTC().Format(time.RFC3339Nano) + "|" + cursor.batchID.String()
	return base64.RawURLEncoding.EncodeToString([]byte(value))
}

func parseTrashCursor(value string) (*trashCursor, error) {
	if value == "" {
		return nil, nil
	}
	decodedValue, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return nil, fmt.Errorf("decode trash cursor: %w", err)
	}
	timestampValue, batchIDValue, found := strings.Cut(string(decodedValue), "|")
	if !found {
		return nil, fmt.Errorf("invalid trash cursor")
	}
	deletedAt, err := time.Parse(time.RFC3339Nano, timestampValue)
	if err != nil {
		return nil, fmt.Errorf("parse trash cursor timestamp: %w", err)
	}
	batchID, err := uuid.Parse(batchIDValue)
	if err != nil {
		return nil, fmt.Errorf("parse trash cursor batch id: %w", err)
	}
	return &trashCursor{deletedAt: deletedAt, batchID: batchID}, nil
}
