package folders

import (
	"strings"
	"testing"
	"time"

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
