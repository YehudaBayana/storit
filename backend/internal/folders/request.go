package folders

import (
	"fmt"
	"net/url"
	"strconv"

	"backend/internal/config"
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
	case "name", "createdAt", "updatedAt":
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
