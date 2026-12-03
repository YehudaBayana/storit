//go:build integration

package tests

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"backend/internal/auth"
	"backend/internal/config"
	"backend/internal/folders"
	"backend/internal/testutils"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestRootRepairAndOwnerScopedFolderPath(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	otherOwner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	registerFolderCleanup(t, pool, otherOwner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())

	var originalRootID string
	if err := pool.QueryRow(context.Background(), `
		SELECT id::text FROM folders
		WHERE owner_id = $1 AND is_root = true AND trashed_at IS NULL`, owner.ID).Scan(&originalRootID); err != nil {
		t.Fatalf("read fixture root: %v", err)
	}
	if _, err := pool.Exec(context.Background(), "DELETE FROM folders WHERE id = $1", originalRootID); err != nil {
		t.Fatalf("remove fixture root for repair test: %v", err)
	}

	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("repair missing root: %v", err)
	}
	if !root.IsRoot || root.ParentID != nil || root.Depth != 0 {
		t.Fatalf("repaired root has invalid shape: %#v", root)
	}

	child, err := repository.Create(context.Background(), owner.ID, &root.ID, "Child")
	if err != nil {
		t.Fatalf("create child folder: %v", err)
	}
	path, err := repository.ListPath(context.Background(), owner.ID, child.ID)
	if err != nil {
		t.Fatalf("list owner folder path: %v", err)
	}
	if len(path) != 2 || path[0].ID != root.ID || path[1].ID != child.ID {
		t.Fatalf("folder path = %#v", path)
	}
	if _, err := repository.ListPath(context.Background(), otherOwner.ID, child.ID); !errors.Is(err, folders.ErrNotFound) {
		t.Fatalf("foreign folder path error = %v, want ErrNotFound", err)
	}
	otherRoot, err := repository.GetOrCreateRoot(context.Background(), otherOwner.ID)
	if err != nil {
		t.Fatalf("get other owner's root: %v", err)
	}
	if _, err := pool.Exec(context.Background(), "UPDATE folders SET parent_id = $1 WHERE id = $2", otherRoot.ID, child.ID); err == nil {
		t.Fatal("cross-owner parent assignment unexpectedly succeeded")
	}
	if _, err := pool.Exec(context.Background(), "UPDATE folders SET depth = 1 WHERE id = $1", root.ID); err == nil {
		t.Fatal("invalid root depth unexpectedly succeeded")
	}
}

func TestCreateUsesUnicodeNameEquivalenceAndConfiguredLimits(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	limits := config.DefaultFolderLimits()
	limits.MaxItemsPerFolder = 5
	limits.MaxNameLength = 12
	repository := folders.NewRepository(pool, limits)
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}

	if _, err := repository.Create(context.Background(), owner.ID, &root.ID, "Straße"); err != nil {
		t.Fatalf("create first Unicode folder: %v", err)
	}
	if _, err := repository.Create(context.Background(), owner.ID, &root.ID, "STRASSE"); !errors.Is(err, folders.ErrNameConflict) {
		t.Fatalf("create Unicode-equivalent sibling error = %v, want ErrNameConflict", err)
	}
	if _, err := repository.Create(context.Background(), owner.ID, &root.ID, "name longer than limit"); !errors.Is(err, folders.ErrNameTooLong) {
		t.Fatalf("create overlength folder error = %v, want ErrNameTooLong", err)
	}
	limitedLimits := config.DefaultFolderLimits()
	limitedLimits.MaxItemsPerFolder = 1
	limitedRepository := folders.NewRepository(pool, limitedLimits)
	if _, err := limitedRepository.Create(context.Background(), owner.ID, &root.ID, "another"); !errors.Is(err, folders.ErrItemsLimitExceeded) {
		t.Fatalf("create over-capacity folder error = %v, want ErrItemsLimitExceeded", err)
	}
}

func TestLibraryContentsEndpointReturnsCursorPageAndOwnerScopedNotFound(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	otherOwner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	registerFolderCleanup(t, pool, otherOwner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}
	for _, name := range []string{"Alpha", "Beta"} {
		if _, err := repository.Create(context.Background(), owner.ID, &root.ID, name); err != nil {
			t.Fatalf("create %q folder: %v", name, err)
		}
	}

	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("GET /api/library/folders/{id}/contents", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryContents)))

	response := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents?limit=1", nil, nil,
		&http.Cookie{Name: auth.SessionCookieName, Value: owner.Token})
	if response.Code != http.StatusOK {
		t.Fatalf("contents response status = %d, body = %s", response.Code, response.Body)
	}
	var firstPage folders.ContentsPage
	if err := json.Unmarshal(response.Body.Bytes(), &firstPage); err != nil {
		t.Fatalf("decode contents page: %v", err)
	}
	if len(firstPage.Data) != 1 || firstPage.Data[0].Name != "Alpha" ||
		firstPage.Meta.Total != 2 || firstPage.Meta.NextCursor == "" || firstPage.Meta.RequestID == "" {
		t.Fatalf("contents page = %#v", firstPage)
	}
	secondResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents?limit=1&cursor="+firstPage.Meta.NextCursor, nil, nil,
		&http.Cookie{Name: auth.SessionCookieName, Value: owner.Token})
	var secondPage folders.ContentsPage
	if secondResponse.Code != http.StatusOK {
		t.Fatalf("second contents response status = %d, body = %s", secondResponse.Code, secondResponse.Body)
	}
	if err := json.Unmarshal(secondResponse.Body.Bytes(), &secondPage); err != nil {
		t.Fatalf("decode second contents page: %v", err)
	}
	if len(secondPage.Data) != 1 || secondPage.Data[0].Name != "Beta" || secondPage.Meta.NextCursor != "" {
		t.Fatalf("second contents page = %#v", secondPage)
	}

	foreignResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents", nil, nil,
		&http.Cookie{Name: auth.SessionCookieName, Value: otherOwner.Token})
	if foreignResponse.Code != http.StatusNotFound {
		t.Fatalf("foreign contents response status = %d, want %d", foreignResponse.Code, http.StatusNotFound)
	}
}

func registerFolderCleanup(t *testing.T, pool *pgxpool.Pool, ownerID uuid.UUID) {
	t.Helper()
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), "DELETE FROM folders WHERE owner_id = $1", ownerID); err != nil {
			t.Errorf("delete fixture folders: %v", err)
		}
	})
}
