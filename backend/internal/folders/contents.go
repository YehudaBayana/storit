package folders

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

type contentsCursor struct {
	Sort      string    `json:"sort"`
	Direction string    `json:"direction"`
	ItemType  string    `json:"itemType"`
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name,omitempty"`
	CreatedAt time.Time `json:"createdAt,omitempty"`
	UpdatedAt time.Time `json:"updatedAt,omitempty"`
	SizeBytes *int64    `json:"sizeBytes,omitempty"`
}

func paginateContents(items []LibraryItem, options contentsOptions) ([]LibraryItem, string, error) {
	sort.Slice(items, func(leftIndex, rightIndex int) bool {
		return compareContents(items[leftIndex], items[rightIndex], options) < 0
	})

	startIndex := 0
	if options.cursor != "" {
		cursor, err := decodeContentsCursor(options.cursor, options)
		if err != nil {
			return nil, "", err
		}
		cursorItem := LibraryItem{
			ID:        cursor.ID,
			ItemType:  cursor.ItemType,
			Name:      cursor.Name,
			CreatedAt: cursor.CreatedAt,
			UpdatedAt: cursor.UpdatedAt,
			SizeBytes: cursor.SizeBytes,
		}
		for startIndex < len(items) && compareContents(items[startIndex], cursorItem, options) <= 0 {
			startIndex++
		}
	}
	if startIndex >= len(items) {
		return []LibraryItem{}, "", nil
	}

	endIndex := startIndex + options.limit
	if endIndex > len(items) {
		endIndex = len(items)
	}
	page := items[startIndex:endIndex]
	if endIndex == len(items) {
		return page, "", nil
	}
	cursor, err := encodeContentsCursor(page[len(page)-1], options)
	if err != nil {
		return nil, "", err
	}
	return page, cursor, nil
}

func compareContents(leftItem, rightItem LibraryItem, options contentsOptions) int {
	leftIsFolder := leftItem.ItemType == "folder"
	rightIsFolder := rightItem.ItemType == "folder"
	if leftIsFolder != rightIsFolder {
		if leftIsFolder {
			return -1
		}
		return 1
	}

	comparison := 0
	switch options.sort {
	case "name":
		comparison = strings.Compare(NormalizeName(leftItem.Name), NormalizeName(rightItem.Name))
	case "createdAt":
		comparison = compareTimes(leftItem.CreatedAt, rightItem.CreatedAt)
	case "updatedAt":
		comparison = compareTimes(leftItem.UpdatedAt, rightItem.UpdatedAt)
	case "size":
		comparison = compareSizes(leftItem.SizeBytes, rightItem.SizeBytes)
	}
	if options.direction == "desc" {
		comparison = -comparison
	}
	if comparison == 0 {
		comparison = strings.Compare(leftItem.ID.String(), rightItem.ID.String())
	}
	return comparison
}

func compareTimes(leftTime, rightTime time.Time) int {
	if leftTime.Before(rightTime) {
		return -1
	}
	if leftTime.After(rightTime) {
		return 1
	}
	return 0
}

func compareSizes(leftSize, rightSize *int64) int {
	leftValue := int64(-1)
	if leftSize != nil {
		leftValue = *leftSize
	}
	rightValue := int64(-1)
	if rightSize != nil {
		rightValue = *rightSize
	}
	if leftValue < rightValue {
		return -1
	}
	if leftValue > rightValue {
		return 1
	}
	return 0
}

func encodeContentsCursor(item LibraryItem, options contentsOptions) (string, error) {
	cursor := contentsCursor{
		Sort:      options.sort,
		Direction: options.direction,
		ItemType:  item.ItemType,
		ID:        item.ID,
	}
	switch options.sort {
	case "name":
		cursor.Name = item.Name
	case "createdAt":
		cursor.CreatedAt = item.CreatedAt
	case "updatedAt":
		cursor.UpdatedAt = item.UpdatedAt
	case "size":
		cursor.SizeBytes = item.SizeBytes
	}
	encodedCursor, err := json.Marshal(cursor)
	if err != nil {
		return "", fmt.Errorf("encode contents cursor: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(encodedCursor), nil
}

func decodeContentsCursor(value string, options contentsOptions) (contentsCursor, error) {
	encodedCursor, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return contentsCursor{}, fmt.Errorf("invalid contents cursor")
	}
	var cursor contentsCursor
	if err := json.Unmarshal(encodedCursor, &cursor); err != nil {
		return contentsCursor{}, fmt.Errorf("invalid contents cursor")
	}
	if cursor.Sort != options.sort || cursor.Direction != options.direction || cursor.ID == uuid.Nil ||
		(cursor.ItemType != "folder" && cursor.ItemType != "media") {
		return contentsCursor{}, fmt.Errorf("invalid contents cursor")
	}
	return cursor, nil
}
