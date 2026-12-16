package folders

import (
	"encoding/json"
	"net/url"
	"strings"
	"testing"
	"time"

	"backend/internal/config"

	"github.com/google/uuid"
)

func TestNormalizeNameUsesUnicodeCaseFolding(t *testing.T) {
	if normalized := NormalizeName("  Ａß  "); normalized != "ass" {
		t.Fatalf("NormalizeName() = %q, want %q", normalized, "ass")
	}
}

func TestValidateFolderNameRejectsOverLimitAndBidiControls(t *testing.T) {
	if err := validateFolderName(strings.Repeat("x", 256), 255); err != ErrNameTooLong {
		t.Fatalf("validateFolderName() error = %v, want ErrNameTooLong", err)
	}
	if err := ValidateFolderName("folder\u202e"); err != ErrInvalidInput {
		t.Fatalf("ValidateFolderName() error = %v, want ErrInvalidInput", err)
	}
	if err := ValidateFolderName(" 📁 שלום "); err != nil {
		t.Fatalf("ValidateFolderName() rejected valid Unicode name: %v", err)
	}
}

func TestPaginateContentsKeepsFoldersFirstAndCursorStable(t *testing.T) {
	folderID := uuid.New()
	firstMediaID := uuid.New()
	secondMediaID := uuid.New()
	items := []LibraryItem{
		{ID: secondMediaID, ItemType: "media", Name: "clip 2", CreatedAt: time.Unix(2, 0), UpdatedAt: time.Unix(2, 0)},
		{ID: firstMediaID, ItemType: "media", Name: "clip 1", CreatedAt: time.Unix(1, 0), UpdatedAt: time.Unix(1, 0)},
		{ID: folderID, ItemType: "folder", Name: "z folder", CreatedAt: time.Unix(3, 0), UpdatedAt: time.Unix(3, 0)},
	}

	options := contentsOptions{sort: "name", direction: "asc", limit: 2}

	firstPage, cursor, err := paginateContents(items, options)
	if err != nil {
		t.Fatalf("paginate first page: %v", err)
	}
	if len(firstPage) != 2 || firstPage[0].ID != folderID || cursor == "" {
		t.Fatalf("first page = %#v, cursor = %q", firstPage, cursor)
	}

	options.cursor = cursor
	secondPage, nextCursor, err := paginateContents(items, options)
	if err != nil {
		t.Fatalf("paginate second page: %v", err)
	}
	if len(secondPage) != 1 || secondPage[0].ID != secondMediaID || nextCursor != "" {
		t.Fatalf("second page = %#v, next cursor = %q", secondPage, nextCursor)
	}
}

func TestTrashCursorRoundTripsAndRejectsMalformedValues(t *testing.T) {
	cursor := trashCursor{
		deletedAt: time.Date(2026, time.December, 3, 12, 30, 45, 123, time.FixedZone("test", 2*60*60)),
		batchID:   uuid.New(),
	}

	parsedCursor, err := parseTrashCursor(encodeTrashCursor(cursor))
	if err != nil {
		t.Fatalf("parse encoded trash cursor: %v", err)
	}
	if !parsedCursor.deletedAt.Equal(cursor.deletedAt) || parsedCursor.batchID != cursor.batchID {
		t.Fatalf("parsed cursor = %#v, want %#v", parsedCursor, cursor)
	}
	if _, err := parseTrashCursor("invalid"); err == nil {
		t.Fatal("parseTrashCursor(invalid) succeeded")
	}
}

func TestPaginateContentsSortsBySizeWithFoldersFirstAndStableCursor(t *testing.T) {
	options, err := parseContentsOptions(url.Values{"sort": {"size"}, "direction": {"desc"}, "limit": {"2"}}, config.DefaultFolderLimits())
	if err != nil {
		t.Fatalf("parseContentsOptions(size): %v", err)
	}

	folderID := uuid.New()
	emptyMediaSize := int64(0)
	smallMediaSize := int64(256)
	largeMediaSize := int64(2048)
	emptyMediaID := uuid.New()
	smallMediaID := uuid.New()
	largeMediaID := uuid.New()

	items := []LibraryItem{
		{ID: smallMediaID, ItemType: "media", Name: "small", SizeBytes: &smallMediaSize},
		{ID: emptyMediaID, ItemType: "media", Name: "empty", SizeBytes: &emptyMediaSize},
		{ID: folderID, ItemType: "folder", Name: "Folder"},
		{ID: largeMediaID, ItemType: "media", Name: "large", SizeBytes: &largeMediaSize},
	}

	firstPage, cursor, err := paginateContents(append([]LibraryItem(nil), items...), options)
	if err != nil {
		t.Fatalf("paginate first size page: %v", err)
	}
	if len(firstPage) != 2 || firstPage[0].ID != folderID || firstPage[1].ID != largeMediaID || cursor == "" {
		t.Fatalf("first size page = %#v, cursor = %q", firstPage, cursor)
	}

	options.cursor = cursor
	secondPage, nextCursor, err := paginateContents(append([]LibraryItem(nil), items...), options)
	if err != nil {
		t.Fatalf("paginate second size page: %v", err)
	}
	if len(secondPage) != 2 || secondPage[0].ID != smallMediaID || secondPage[1].ID != emptyMediaID || nextCursor != "" {
		t.Fatalf("second size page = %#v, nextCursor = %q", secondPage, nextCursor)
	}

	ascOptions := contentsOptions{sort: "size", direction: "asc", limit: 10}
	ascPage, _, err := paginateContents(append([]LibraryItem(nil), items...), ascOptions)
	if err != nil {
		t.Fatalf("paginate asc size page: %v", err)
	}
	if len(ascPage) != 4 || ascPage[0].ID != folderID || ascPage[1].ID != emptyMediaID ||
		ascPage[2].ID != smallMediaID || ascPage[3].ID != largeMediaID {
		t.Fatalf("asc size order = %#v", ascPage)
	}
}

func TestLibraryItemJSONPreservesZeroAndFalseMetadataByItemType(t *testing.T) {
	emptyChildCount := 0
	folder := LibraryItem{
		ID:         uuid.New(),
		ItemType:   "folder",
		Name:       "Empty Folder",
		ChildCount: &emptyChildCount,
	}
	encodedFolder, err := json.Marshal(folder)
	if err != nil {
		t.Fatalf("marshal folder item: %v", err)
	}
	var decodedFolder map[string]any
	if err := json.Unmarshal(encodedFolder, &decodedFolder); err != nil {
		t.Fatalf("unmarshal folder item: %v", err)
	}
	if decodedFolder["child_count"] != float64(0) {
		t.Fatalf("folder child_count = %#v, want 0", decodedFolder["child_count"])
	}
	if _, hasDuration := decodedFolder["duration_ms"]; hasDuration {
		t.Fatalf("unexpected folder duration_ms in %#v", decodedFolder)
	}
	if _, hasThumbnail := decodedFolder["has_thumbnail"]; hasThumbnail {
		t.Fatalf("unexpected folder has_thumbnail in %#v", decodedFolder)
	}

	mediaSize := int64(0)
	mediaDuration := 12500
	hasThumbnail := false
	media := LibraryItem{
		ID:           uuid.New(),
		ItemType:     "media",
		MediaType:    "video",
		Name:         "Pending Clip",
		SizeBytes:    &mediaSize,
		DurationMs:   &mediaDuration,
		HasThumbnail: &hasThumbnail,
	}
	encodedMedia, err := json.Marshal(media)
	if err != nil {
		t.Fatalf("marshal media item: %v", err)
	}
	var decodedMedia map[string]any
	if err := json.Unmarshal(encodedMedia, &decodedMedia); err != nil {
		t.Fatalf("unmarshal media item: %v", err)
	}
	if _, hasChildCount := decodedMedia["child_count"]; hasChildCount {
		t.Fatalf("unexpected media child_count in %#v", decodedMedia)
	}
	if decodedMedia["duration_ms"] != float64(12500) || decodedMedia["has_thumbnail"] != false {
		t.Fatalf("media metadata = %#v, want duration_ms=12500 and has_thumbnail=false", decodedMedia)
	}
}

func TestLibraryItemJSONIncludesSearchPathAndOmitsWhenEmpty(t *testing.T) {
	rootID := uuid.New()
	parentID := uuid.New()
	itemWithPath := LibraryItem{
		ID:       uuid.New(),
		ItemType: "media",
		Name:     "Clip",
		Path: []PathSegment{
			{ID: rootID, Name: "My Library"},
			{ID: parentID, Name: "Travel"},
		},
	}
	encodedWithPath, err := json.Marshal(itemWithPath)
	if err != nil {
		t.Fatalf("marshal item with path: %v", err)
	}
	var decodedWithPath map[string]any
	if err := json.Unmarshal(encodedWithPath, &decodedWithPath); err != nil {
		t.Fatalf("unmarshal item with path: %v", err)
	}
	rawPath, hasPath := decodedWithPath["path"].([]any)
	if !hasPath || len(rawPath) != 2 {
		t.Fatalf("item path = %#v, want 2 segments", decodedWithPath["path"])
	}

	itemWithoutPath := LibraryItem{ID: uuid.New(), ItemType: "folder", Name: "Root Child"}
	encodedWithoutPath, err := json.Marshal(itemWithoutPath)
	if err != nil {
		t.Fatalf("marshal item without path: %v", err)
	}
	var decodedWithoutPath map[string]any
	if err := json.Unmarshal(encodedWithoutPath, &decodedWithoutPath); err != nil {
		t.Fatalf("unmarshal item without path: %v", err)
	}
	if _, unexpectedPath := decodedWithoutPath["path"]; unexpectedPath {
		t.Fatalf("unexpected path in %#v", decodedWithoutPath)
	}
}
