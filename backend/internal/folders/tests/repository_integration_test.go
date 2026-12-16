//go:build integration

package tests

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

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

func TestTrashingFolderIncludesMediaAndRestoresNameConflict(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}
	archive, err := repository.Create(context.Background(), owner.ID, &root.ID, "Archive")
	if err != nil {
		t.Fatalf("create archive folder: %v", err)
	}
	nested, err := repository.Create(context.Background(), owner.ID, &archive.ID, "Nested")
	if err != nil {
		t.Fatalf("create nested folder: %v", err)
	}
	mediaID := uuid.New()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO video (id, owner_id, title, original_key, folder_id)
		VALUES ($1, $2, 'clip', 'trash-test/original', $3)`,
		mediaID, owner.ID, nested.ID); err != nil {
		t.Fatalf("insert fixture media: %v", err)
	}

	if err := repository.TrashItem(context.Background(), owner.ID, archive.ID, "folder"); err != nil {
		t.Fatalf("trash archive folder: %v", err)
	}
	trashEntries, _, total, totalItemCount, err := repository.ListTrashPage(context.Background(), owner.ID, 10, nil)
	if err != nil {
		t.Fatalf("list trash batches: %v", err)
	}
	if total != 1 || totalItemCount != 3 || len(trashEntries) != 1 || trashEntries[0].Name != "Archive" ||
		trashEntries[0].OriginalPath != "My Library / Archive" || trashEntries[0].ItemCount != 3 {
		t.Fatalf("trash entries = %#v, total = %d", trashEntries, total)
	}

	if _, err := repository.Create(context.Background(), owner.ID, &root.ID, "Archive"); err != nil {
		t.Fatalf("create conflicting sibling: %v", err)
	}
	if err := repository.RestoreBatch(context.Background(), owner.ID, trashEntries[0].BatchID); err != nil {
		t.Fatalf("restore archive batch: %v", err)
	}

	var restoredName string
	var restoredParent uuid.UUID
	var restoredFolderTrashTime *time.Time
	if err := pool.QueryRow(context.Background(), `
		SELECT name, parent_id, trashed_at
		FROM folders WHERE id = $1 AND owner_id = $2`,
		archive.ID, owner.ID).Scan(&restoredName, &restoredParent, &restoredFolderTrashTime); err != nil {
		t.Fatalf("read restored archive: %v", err)
	}
	if restoredName != "Archive (2)" || restoredParent != root.ID || restoredFolderTrashTime != nil {
		t.Fatalf("restored archive = name %q, parent %s, trashed_at %v",
			restoredName, restoredParent, restoredFolderTrashTime)
	}
	var restoredMediaFolder uuid.UUID
	var restoredMediaTrashTime *time.Time
	if err := pool.QueryRow(context.Background(), `
		SELECT folder_id, trashed_at
		FROM video WHERE id = $1 AND owner_id = $2`,
		mediaID, owner.ID).Scan(&restoredMediaFolder, &restoredMediaTrashTime); err != nil {
		t.Fatalf("read restored media: %v", err)
	}
	if restoredMediaFolder != nested.ID || restoredMediaTrashTime != nil {
		t.Fatalf("restored media folder = %s, trashed_at = %v", restoredMediaFolder, restoredMediaTrashTime)
	}
}

func TestRestoreTrashFallsBackToRootWhenOriginalParentIsTrashed(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}
	parent, err := repository.Create(context.Background(), owner.ID, &root.ID, "Parent")
	if err != nil {
		t.Fatalf("create parent folder: %v", err)
	}
	child, err := repository.Create(context.Background(), owner.ID, &parent.ID, "Child")
	if err != nil {
		t.Fatalf("create child folder: %v", err)
	}
	if err := repository.TrashItem(context.Background(), owner.ID, child.ID, "folder"); err != nil {
		t.Fatalf("trash child folder: %v", err)
	}
	childBatchID, err := repository.FindActiveBatch(context.Background(), owner.ID, child.ID, "folder")
	if err != nil {
		t.Fatalf("find child trash batch: %v", err)
	}
	if err := repository.TrashItem(context.Background(), owner.ID, parent.ID, "folder"); err != nil {
		t.Fatalf("trash parent folder: %v", err)
	}

	if err := repository.RestoreBatch(context.Background(), owner.ID, childBatchID); err != nil {
		t.Fatalf("restore child with trashed original parent: %v", err)
	}

	var restoredParentID uuid.UUID
	var restoredTrashTime *time.Time
	if err := pool.QueryRow(context.Background(), `
		SELECT parent_id, trashed_at
		FROM folders WHERE id = $1 AND owner_id = $2`,
		child.ID, owner.ID).Scan(&restoredParentID, &restoredTrashTime); err != nil {
		t.Fatalf("read restored child: %v", err)
	}
	if restoredParentID != root.ID || restoredTrashTime != nil {
		t.Fatalf("restored child parent = %s, trashed_at = %v; want root %s and active",
			restoredParentID, restoredTrashTime, root.ID)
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

func TestLibraryContentsAndSearchReturnMediaSizesAndSupportSizeSort(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}
	folder, err := repository.Create(context.Background(), owner.ID, &root.ID, "Clip Folder")
	if err != nil {
		t.Fatalf("create fixture folder: %v", err)
	}

	mediaSpecs := []struct {
		id        uuid.UUID
		title     string
		sizeBytes int64
	}{
		{id: uuid.New(), title: "Clip Small", sizeBytes: 512},
		{id: uuid.New(), title: "Clip Large", sizeBytes: 4096},
		{id: uuid.New(), title: "Clip Empty", sizeBytes: 0},
	}
	for _, spec := range mediaSpecs {
		if _, err := pool.Exec(context.Background(), `
			INSERT INTO video (id, owner_id, title, original_key, folder_id, size_bytes)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			spec.id, owner.ID, spec.title, "size-test/"+spec.id.String(), root.ID, spec.sizeBytes); err != nil {
			t.Fatalf("insert media %s: %v", spec.title, err)
		}
	}

	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("GET /api/library/folders/{id}/contents", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryContents)))
	mux.Handle("GET /api/library/search", sessionStore.Auth(http.HandlerFunc(handler.HandleSearch)))
	ownerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: owner.Token}

	descFirstResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents?sort=size&direction=desc&limit=2",
		nil, nil, ownerCookie)
	if descFirstResponse.Code != http.StatusOK {
		t.Fatalf("desc size page 1 status = %d, body = %s", descFirstResponse.Code, descFirstResponse.Body)
	}
	var descFirstPage folders.ContentsPage
	if err := json.Unmarshal(descFirstResponse.Body.Bytes(), &descFirstPage); err != nil {
		t.Fatalf("decode desc size page 1: %v", err)
	}
	if len(descFirstPage.Data) != 2 || descFirstPage.Data[0].ID != folder.ID ||
		descFirstPage.Data[0].SizeBytes != nil || descFirstPage.Data[1].Name != "Clip Large" ||
		descFirstPage.Data[1].SizeBytes == nil || *descFirstPage.Data[1].SizeBytes != 4096 ||
		descFirstPage.Meta.NextCursor == "" {
		t.Fatalf("desc size page 1 = %#v", descFirstPage)
	}

	descSecondResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents?sort=size&direction=desc&limit=2&cursor="+descFirstPage.Meta.NextCursor,
		nil, nil, ownerCookie)
	if descSecondResponse.Code != http.StatusOK {
		t.Fatalf("desc size page 2 status = %d, body = %s", descSecondResponse.Code, descSecondResponse.Body)
	}
	var descSecondPage folders.ContentsPage
	if err := json.Unmarshal(descSecondResponse.Body.Bytes(), &descSecondPage); err != nil {
		t.Fatalf("decode desc size page 2: %v", err)
	}
	if len(descSecondPage.Data) != 2 || descSecondPage.Data[0].Name != "Clip Small" ||
		descSecondPage.Data[0].SizeBytes == nil || *descSecondPage.Data[0].SizeBytes != 512 ||
		descSecondPage.Data[1].Name != "Clip Empty" || descSecondPage.Data[1].SizeBytes == nil ||
		*descSecondPage.Data[1].SizeBytes != 0 || descSecondPage.Meta.NextCursor != "" {
		t.Fatalf("desc size page 2 = %#v", descSecondPage)
	}

	ascResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents?sort=size&direction=asc",
		nil, nil, ownerCookie)
	if ascResponse.Code != http.StatusOK {
		t.Fatalf("asc size status = %d, body = %s", ascResponse.Code, ascResponse.Body)
	}
	var ascPage folders.ContentsPage
	if err := json.Unmarshal(ascResponse.Body.Bytes(), &ascPage); err != nil {
		t.Fatalf("decode asc size page: %v", err)
	}
	if len(ascPage.Data) != 4 || ascPage.Data[0].ID != folder.ID ||
		ascPage.Data[1].Name != "Clip Empty" || ascPage.Data[2].Name != "Clip Small" ||
		ascPage.Data[3].Name != "Clip Large" {
		t.Fatalf("asc size page = %#v", ascPage)
	}

	searchResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/search?q=Clip&scope=all",
		nil, nil, ownerCookie)
	if searchResponse.Code != http.StatusOK {
		t.Fatalf("search status = %d, body = %s", searchResponse.Code, searchResponse.Body)
	}
	var searchPage folders.ContentsPage
	if err := json.Unmarshal(searchResponse.Body.Bytes(), &searchPage); err != nil {
		t.Fatalf("decode search items: %v", err)
	}
	sizeByName := make(map[string]*int64, len(searchPage.Data))
	for _, item := range searchPage.Data {
		sizeByName[item.Name] = item.SizeBytes
	}
	if sizeByName["Clip Folder"] != nil || sizeByName["Clip Large"] == nil || *sizeByName["Clip Large"] != 4096 ||
		sizeByName["Clip Empty"] == nil || *sizeByName["Clip Empty"] != 0 {
		t.Fatalf("search sizes = %#v", sizeByName)
	}
}

func TestLibraryContentsAndSearchReturnChildCountsDurationAndThumbnailFlags(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get fixture root: %v", err)
	}
	emptyFolder, err := repository.Create(context.Background(), owner.ID, &root.ID, "Meta Empty Folder")
	if err != nil {
		t.Fatalf("create empty folder: %v", err)
	}
	populatedFolder, err := repository.Create(context.Background(), owner.ID, &root.ID, "Meta Populated Folder")
	if err != nil {
		t.Fatalf("create populated folder: %v", err)
	}
	nestedFolder, err := repository.Create(context.Background(), owner.ID, &populatedFolder.ID, "Meta Nested Folder")
	if err != nil {
		t.Fatalf("create nested folder: %v", err)
	}
	if _, err := repository.Create(context.Background(), owner.ID, &nestedFolder.ID, "Meta Grandchild Folder"); err != nil {
		t.Fatalf("create grandchild folder: %v", err)
	}

	readyClipID := uuid.New()
	noThumbClipID := uuid.New()
	nestedClipID := uuid.New()
	trashedClipID := uuid.New()
	for _, query := range []struct {
		id           uuid.UUID
		folderID     uuid.UUID
		title        string
		durationMs   *int
		thumbnailKey *string
		trashed      bool
	}{
		{id: readyClipID, folderID: root.ID, title: "Meta Ready Clip", durationMs: intPtr(45000), thumbnailKey: stringPtr("thumbs/ready.jpg")},
		{id: noThumbClipID, folderID: root.ID, title: "Meta NoThumb Clip", durationMs: nil, thumbnailKey: nil},
		{id: nestedClipID, folderID: populatedFolder.ID, title: "Meta Nested Clip", durationMs: intPtr(12000), thumbnailKey: stringPtr("")},
		{id: trashedClipID, folderID: populatedFolder.ID, title: "Meta Trashed Clip", durationMs: intPtr(9000), thumbnailKey: nil, trashed: true},
	} {
		var trashedAt *time.Time
		if query.trashed {
			now := time.Now().UTC()
			trashedAt = &now
		}
		if _, err := pool.Exec(context.Background(), `
			INSERT INTO video (id, owner_id, title, original_key, folder_id, size_bytes, duration_ms, thumbnail_key, trashed_at)
			VALUES ($1, $2, $3, $4, $5, 1024, $6, $7, $8)`,
			query.id, owner.ID, query.title, "meta-test/"+query.id.String(), query.folderID,
			query.durationMs, query.thumbnailKey, trashedAt); err != nil {
			t.Fatalf("insert media %s: %v", query.title, err)
		}
	}

	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("GET /api/library/folders/{id}/contents", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryContents)))
	mux.Handle("GET /api/library/search", sessionStore.Auth(http.HandlerFunc(handler.HandleSearch)))
	ownerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: owner.Token}

	contentsResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/folders/"+root.ID.String()+"/contents",
		nil, nil, ownerCookie)
	if contentsResponse.Code != http.StatusOK {
		t.Fatalf("contents status = %d, body = %s", contentsResponse.Code, contentsResponse.Body)
	}
	var contentsPage folders.ContentsPage
	if err := json.Unmarshal(contentsResponse.Body.Bytes(), &contentsPage); err != nil {
		t.Fatalf("decode contents: %v", err)
	}
	itemsByID := make(map[uuid.UUID]folders.LibraryItem, len(contentsPage.Data))
	for _, item := range contentsPage.Data {
		itemsByID[item.ID] = item
	}
	if itemsByID[emptyFolder.ID].ChildCount == nil || *itemsByID[emptyFolder.ID].ChildCount != 0 ||
		itemsByID[emptyFolder.ID].DurationMs != nil || itemsByID[emptyFolder.ID].HasThumbnail != nil {
		t.Fatalf("empty folder metadata = %#v", itemsByID[emptyFolder.ID])
	}
	if itemsByID[populatedFolder.ID].ChildCount == nil || *itemsByID[populatedFolder.ID].ChildCount != 2 {
		t.Fatalf("populated folder immediate child count = %#v, want 2", itemsByID[populatedFolder.ID].ChildCount)
	}
	if itemsByID[readyClipID].ChildCount != nil || itemsByID[readyClipID].DurationMs == nil ||
		*itemsByID[readyClipID].DurationMs != 45000 || itemsByID[readyClipID].HasThumbnail == nil ||
		!*itemsByID[readyClipID].HasThumbnail {
		t.Fatalf("ready clip metadata = %#v", itemsByID[readyClipID])
	}
	if itemsByID[noThumbClipID].DurationMs != nil || itemsByID[noThumbClipID].HasThumbnail == nil ||
		*itemsByID[noThumbClipID].HasThumbnail {
		t.Fatalf("no-thumb clip metadata = %#v", itemsByID[noThumbClipID])
	}

	searchResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/search?q=Meta&scope=all",
		nil, nil, ownerCookie)
	if searchResponse.Code != http.StatusOK {
		t.Fatalf("search status = %d, body = %s", searchResponse.Code, searchResponse.Body)
	}
	var searchPage folders.ContentsPage
	if err := json.Unmarshal(searchResponse.Body.Bytes(), &searchPage); err != nil {
		t.Fatalf("decode search items: %v", err)
	}
	searchByID := make(map[uuid.UUID]folders.LibraryItem, len(searchPage.Data))
	for _, item := range searchPage.Data {
		searchByID[item.ID] = item
	}
	if searchByID[populatedFolder.ID].ChildCount == nil || *searchByID[populatedFolder.ID].ChildCount != 2 {
		t.Fatalf("search populated folder child count = %#v", searchByID[populatedFolder.ID].ChildCount)
	}
	if searchByID[nestedClipID].DurationMs == nil || *searchByID[nestedClipID].DurationMs != 12000 ||
		searchByID[nestedClipID].HasThumbnail == nil || *searchByID[nestedClipID].HasThumbnail {
		t.Fatalf("search nested clip metadata = %#v", searchByID[nestedClipID])
	}
}

func intPtr(value int) *int {
	return &value
}

func stringPtr(value string) *string {
	return &value
}

func TestLibraryFolderMutationEndpointsEnforceVersionsAndMoveRules(t *testing.T) {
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
	sourceParent, err := repository.Create(context.Background(), owner.ID, &root.ID, "Source")
	if err != nil {
		t.Fatalf("create source parent: %v", err)
	}
	targetParent, err := repository.Create(context.Background(), owner.ID, &root.ID, "Target")
	if err != nil {
		t.Fatalf("create target parent: %v", err)
	}
	movedFolder, err := repository.Create(context.Background(), owner.ID, &sourceParent.ID, "Shared")
	if err != nil {
		t.Fatalf("create source folder: %v", err)
	}
	if _, err := repository.Create(context.Background(), owner.ID, &targetParent.ID, "Shared"); err != nil {
		t.Fatalf("create target name conflict: %v", err)
	}

	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("POST /api/library/folders", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryCreate)))
	mux.Handle("PATCH /api/library/folders/{id}", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryRename)))
	mux.Handle("POST /api/library/folders/{id}/move", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryMove)))
	mux.Handle("POST /api/library/items/batch-move", sessionStore.Auth(http.HandlerFunc(handler.HandleBatchMove)))
	ownerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: owner.Token}
	otherOwnerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: otherOwner.Token}

	createResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/folders",
		bytes.NewBufferString(`{"parentId":"`+root.ID.String()+`","name":"Created","idempotencyKey":"create-key"}`), nil, ownerCookie)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("create response status = %d, body = %s", createResponse.Code, createResponse.Body)
	}
	var createResult folders.APIResponse[folders.Folder]
	if err := json.Unmarshal(createResponse.Body.Bytes(), &createResult); err != nil {
		t.Fatalf("decode create response: %v", err)
	}
	if createResult.Data.Name != "Created" || createResult.Data.ParentID == nil ||
		*createResult.Data.ParentID != root.ID || createResult.Meta.RequestID == "" {
		t.Fatalf("create response = %#v", createResult)
	}
	replayedCreateResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/folders",
		bytes.NewBufferString(`{"parentId":"`+root.ID.String()+`","name":"Created","idempotencyKey":"create-key"}`), nil, ownerCookie)
	var replayedCreateResult folders.APIResponse[folders.Folder]
	if replayedCreateResponse.Code != http.StatusCreated {
		t.Fatalf("replayed create status = %d, body = %s", replayedCreateResponse.Code, replayedCreateResponse.Body)
	}
	if err := json.Unmarshal(replayedCreateResponse.Body.Bytes(), &replayedCreateResult); err != nil {
		t.Fatalf("decode replayed create response: %v", err)
	}
	if replayedCreateResult.Data.ID != createResult.Data.ID {
		t.Fatalf("replayed create id = %s, want original id %s",
			replayedCreateResult.Data.ID, createResult.Data.ID)
	}
	conflictingCreateResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/folders",
		bytes.NewBufferString(`{"parentId":"`+root.ID.String()+`","name":"Different","idempotencyKey":"create-key"}`), nil, ownerCookie)
	if conflictingCreateResponse.Code != http.StatusConflict {
		t.Fatalf("reused create key with different input status = %d, want %d",
			conflictingCreateResponse.Code, http.StatusConflict)
	}

	renameResponse := testutils.Request(t, mux, http.MethodPatch,
		"/api/library/folders/"+createResult.Data.ID.String(),
		bytes.NewBufferString(`{"name":"Renamed","version":1}`), nil, ownerCookie)
	if renameResponse.Code != http.StatusOK {
		t.Fatalf("rename response status = %d, body = %s", renameResponse.Code, renameResponse.Body)
	}
	var renameResult folders.APIResponse[folders.Folder]
	if err := json.Unmarshal(renameResponse.Body.Bytes(), &renameResult); err != nil {
		t.Fatalf("decode rename response: %v", err)
	}
	if renameResult.Data.Name != "Renamed" || renameResult.Data.Version != 2 {
		t.Fatalf("rename response = %#v", renameResult)
	}
	staleRenameResponse := testutils.Request(t, mux, http.MethodPatch,
		"/api/library/folders/"+createResult.Data.ID.String(),
		bytes.NewBufferString(`{"name":"Stale","version":1}`), nil, ownerCookie)
	if staleRenameResponse.Code != http.StatusConflict {
		t.Fatalf("stale rename status = %d, want %d", staleRenameResponse.Code, http.StatusConflict)
	}
	foreignRenameResponse := testutils.Request(t, mux, http.MethodPatch,
		"/api/library/folders/"+createResult.Data.ID.String(),
		bytes.NewBufferString(`{"name":"Foreign","version":2}`), nil, otherOwnerCookie)
	if foreignRenameResponse.Code != http.StatusNotFound {
		t.Fatalf("foreign rename status = %d, want %d", foreignRenameResponse.Code, http.StatusNotFound)
	}

	moveResponse := testutils.Request(t, mux, http.MethodPost,
		"/api/library/folders/"+movedFolder.ID.String()+"/move",
		bytes.NewBufferString(`{"targetParentId":"`+targetParent.ID.String()+`","version":1,"idempotencyKey":"move-key"}`), nil, ownerCookie)
	if moveResponse.Code != http.StatusOK {
		t.Fatalf("move response status = %d, body = %s", moveResponse.Code, moveResponse.Body)
	}
	var moveResult folders.APIResponse[folders.Folder]
	if err := json.Unmarshal(moveResponse.Body.Bytes(), &moveResult); err != nil {
		t.Fatalf("decode move response: %v", err)
	}
	if moveResult.Data.Name != "Shared (2)" || moveResult.Data.ParentID == nil ||
		*moveResult.Data.ParentID != targetParent.ID {
		t.Fatalf("move response = %#v", moveResult)
	}
	replayedMoveResponse := testutils.Request(t, mux, http.MethodPost,
		"/api/library/folders/"+movedFolder.ID.String()+"/move",
		bytes.NewBufferString(`{"targetParentId":"`+targetParent.ID.String()+`","version":1,"idempotencyKey":"move-key"}`), nil, ownerCookie)
	var replayedMoveResult folders.APIResponse[folders.Folder]
	if replayedMoveResponse.Code != http.StatusOK {
		t.Fatalf("replayed move status = %d, body = %s", replayedMoveResponse.Code, replayedMoveResponse.Body)
	}
	if err := json.Unmarshal(replayedMoveResponse.Body.Bytes(), &replayedMoveResult); err != nil {
		t.Fatalf("decode replayed move response: %v", err)
	}
	if replayedMoveResult.Data.ID != moveResult.Data.ID || replayedMoveResult.Data.Version != moveResult.Data.Version {
		t.Fatalf("replayed move response = %#v, want original result %#v", replayedMoveResult.Data, moveResult.Data)
	}
	reusedMoveKeyResponse := testutils.Request(t, mux, http.MethodPost,
		"/api/library/folders/"+movedFolder.ID.String()+"/move",
		bytes.NewBufferString(`{"targetParentId":"`+sourceParent.ID.String()+`","version":1,"idempotencyKey":"move-key"}`), nil, ownerCookie)
	if reusedMoveKeyResponse.Code != http.StatusConflict {
		t.Fatalf("reused move key with different input status = %d, want %d",
			reusedMoveKeyResponse.Code, http.StatusConflict)
	}

	sameParentResponse := testutils.Request(t, mux, http.MethodPost,
		"/api/library/folders/"+movedFolder.ID.String()+"/move",
		bytes.NewBufferString(`{"targetParentId":"`+targetParent.ID.String()+`","version":2}`), nil, ownerCookie)
	if sameParentResponse.Code != http.StatusOK {
		t.Fatalf("same-parent move status = %d, body = %s", sameParentResponse.Code, sameParentResponse.Body)
	}
	var sameParentResult folders.APIResponse[folders.Folder]
	if err := json.Unmarshal(sameParentResponse.Body.Bytes(), &sameParentResult); err != nil {
		t.Fatalf("decode same-parent move response: %v", err)
	}
	if sameParentResult.Data.Version != moveResult.Data.Version {
		t.Fatalf("same-parent move version = %d, want unchanged version %d",
			sameParentResult.Data.Version, moveResult.Data.Version)
	}

	cycleResponse := testutils.Request(t, mux, http.MethodPost,
		"/api/library/folders/"+targetParent.ID.String()+"/move",
		bytes.NewBufferString(`{"targetParentId":"`+movedFolder.ID.String()+`","version":1}`), nil, ownerCookie)
	if cycleResponse.Code != http.StatusBadRequest {
		t.Fatalf("cycle move status = %d, want %d", cycleResponse.Code, http.StatusBadRequest)
	}

	batchFolder, err := repository.Create(context.Background(), owner.ID, &sourceParent.ID, "BatchName")
	if err != nil {
		t.Fatalf("create batch source folder: %v", err)
	}
	if _, err := repository.Create(context.Background(), owner.ID, &targetParent.ID, "BatchName"); err != nil {
		t.Fatalf("create batch target name conflict: %v", err)
	}
	batchMoveResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/items/batch-move",
		bytes.NewBufferString(`{"items":[{"type":"folder","id":"`+batchFolder.ID.String()+`","version":1}],"targetParentId":"`+targetParent.ID.String()+`","idempotencyKey":"batch-key"}`),
		nil, ownerCookie)
	if batchMoveResponse.Code != http.StatusOK {
		t.Fatalf("batch move response status = %d, body = %s", batchMoveResponse.Code, batchMoveResponse.Body)
	}
	var batchMoveResult folders.APIResponse[[]folders.LibraryItem]
	if err := json.Unmarshal(batchMoveResponse.Body.Bytes(), &batchMoveResult); err != nil {
		t.Fatalf("decode batch move response: %v", err)
	}
	if len(batchMoveResult.Data) != 1 || batchMoveResult.Data[0].Name != "BatchName (2)" ||
		batchMoveResult.Data[0].FolderID == nil || *batchMoveResult.Data[0].FolderID != targetParent.ID {
		t.Fatalf("batch move response = %#v", batchMoveResult)
	}
	replayedBatchMoveResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/items/batch-move",
		bytes.NewBufferString(`{"items":[{"type":"folder","id":"`+batchFolder.ID.String()+`","version":1}],"targetParentId":"`+targetParent.ID.String()+`","idempotencyKey":"batch-key"}`),
		nil, ownerCookie)
	if replayedBatchMoveResponse.Code != http.StatusOK {
		t.Fatalf("replayed batch move status = %d, body = %s",
			replayedBatchMoveResponse.Code, replayedBatchMoveResponse.Body)
	}
}

func TestLibraryMutationEndpointsApplyPerUserRateLimits(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	batchMoveOwner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, batchMoveOwner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())
	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("POST /api/library/folders", sessionStore.Auth(http.HandlerFunc(handler.HandleLibraryCreate)))
	mux.Handle("POST /api/library/items/batch-move", sessionStore.Auth(http.HandlerFunc(handler.HandleBatchMove)))
	ownerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: owner.Token}

	for requestNumber := 0; requestNumber < config.FolderMutationRequestsPerMinute; requestNumber++ {
		response := testutils.Request(t, mux, http.MethodPost, "/api/library/folders",
			bytes.NewBufferString("{"), nil, ownerCookie)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("mutation request %d status = %d, want %d", requestNumber+1, response.Code, http.StatusBadRequest)
		}
	}
	rateLimitedResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/folders",
		bytes.NewBufferString("{"), nil, ownerCookie)
	if rateLimitedResponse.Code != http.StatusTooManyRequests || rateLimitedResponse.Header().Get("Retry-After") == "" {
		t.Fatalf("rate-limited mutation response = %d, retry-after=%q", rateLimitedResponse.Code, rateLimitedResponse.Header().Get("Retry-After"))
	}

	batchMoveCookie := &http.Cookie{Name: auth.SessionCookieName, Value: batchMoveOwner.Token}
	for requestNumber := 0; requestNumber < config.FolderBatchMovesPerMinute; requestNumber++ {
		response := testutils.Request(t, mux, http.MethodPost, "/api/library/items/batch-move",
			bytes.NewBufferString("{"), nil, batchMoveCookie)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("batch move request %d status = %d, want %d",
				requestNumber+1, response.Code, http.StatusBadRequest)
		}
	}
	rateLimitedBatchResponse := testutils.Request(t, mux, http.MethodPost, "/api/library/items/batch-move",
		bytes.NewBufferString("{"), nil, batchMoveCookie)
	if rateLimitedBatchResponse.Code != http.StatusTooManyRequests ||
		rateLimitedBatchResponse.Header().Get("Retry-After") == "" {
		t.Fatalf("rate-limited batch response = %d, retry-after=%q",
			rateLimitedBatchResponse.Code, rateLimitedBatchResponse.Header().Get("Retry-After"))
	}
}

func TestLibrarySearchScopesPathsPaginationAndIsolation(t *testing.T) {
	pool := testutils.OpenTestDB(t)
	owner := testutils.SeedAuthUser(t, pool)
	otherOwner := testutils.SeedAuthUser(t, pool)
	registerFolderCleanup(t, pool, owner.ID)
	registerFolderCleanup(t, pool, otherOwner.ID)
	repository := folders.NewRepository(pool, config.DefaultFolderLimits())

	root, err := repository.GetOrCreateRoot(context.Background(), owner.ID)
	if err != nil {
		t.Fatalf("get owner root: %v", err)
	}
	projectsFolder, err := repository.Create(context.Background(), owner.ID, &root.ID, "Projects")
	if err != nil {
		t.Fatalf("create Projects folder: %v", err)
	}
	yearFolder, err := repository.Create(context.Background(), owner.ID, &projectsFolder.ID, "Search 2026")
	if err != nil {
		t.Fatalf("create Search 2026 folder: %v", err)
	}
	percentFolder, err := repository.Create(context.Background(), owner.ID, &root.ID, "100% Search")
	if err != nil {
		t.Fatalf("create percent folder: %v", err)
	}
	trashedFolder, err := repository.Create(context.Background(), owner.ID, &root.ID, "Search Trashed Folder")
	if err != nil {
		t.Fatalf("create trashed folder: %v", err)
	}
	if _, err := repository.BatchTrash(context.Background(), owner.ID, []folders.BatchItem{
		{Type: "folder", ID: trashedFolder.ID, Version: trashedFolder.Version},
	}); err != nil {
		t.Fatalf("trash folder: %v", err)
	}

	rootVideoID := uuid.New()
	nestedVideoID := uuid.New()
	trashedVideoID := uuid.New()
	otherOwnerRoot, err := repository.GetOrCreateRoot(context.Background(), otherOwner.ID)
	if err != nil {
		t.Fatalf("get other owner root: %v", err)
	}
	if _, err := repository.Create(context.Background(), otherOwner.ID, &otherOwnerRoot.ID, "Search Foreign Folder"); err != nil {
		t.Fatalf("create foreign folder: %v", err)
	}

	now := time.Now().UTC()
	for _, media := range []struct {
		id        uuid.UUID
		ownerID   uuid.UUID
		folderID  uuid.UUID
		title     string
		trashedAt *time.Time
	}{
		{id: rootVideoID, ownerID: owner.ID, folderID: root.ID, title: "Search Root Video"},
		{id: nestedVideoID, ownerID: owner.ID, folderID: yearFolder.ID, title: "Search Nested Video"},
		{id: trashedVideoID, ownerID: owner.ID, folderID: yearFolder.ID, title: "Search Trashed Video", trashedAt: &now},
	} {
		if _, err := pool.Exec(context.Background(), `
			INSERT INTO video (id, owner_id, title, original_key, folder_id, size_bytes, trashed_at)
			VALUES ($1, $2, $3, $4, $5, 1024, $6)`,
			media.id, media.ownerID, media.title, "search-test/"+media.id.String(), media.folderID, media.trashedAt); err != nil {
			t.Fatalf("insert media %s: %v", media.title, err)
		}
	}

	handler := folders.NewHandler(repository)
	sessionStore := auth.NewSessionStore(pool)
	mux := http.NewServeMux()
	mux.Handle("GET /api/library/search", sessionStore.Auth(http.HandlerFunc(handler.HandleSearch)))
	ownerCookie := &http.Cookie{Name: auth.SessionCookieName, Value: owner.Token}
	otherCookie := &http.Cookie{Name: auth.SessionCookieName, Value: otherOwner.Token}

	shortResponse := testutils.Request(t, mux, http.MethodGet, "/api/library/search?q=S&scope=all", nil, nil, ownerCookie)
	if shortResponse.Code != http.StatusOK {
		t.Fatalf("short query status = %d, body = %s", shortResponse.Code, shortResponse.Body)
	}
	var shortPage folders.ContentsPage
	if err := json.Unmarshal(shortResponse.Body.Bytes(), &shortPage); err != nil {
		t.Fatalf("decode short query page: %v", err)
	}
	if len(shortPage.Data) != 0 || shortPage.Meta.Total != 0 {
		t.Fatalf("short query page = %#v, want empty", shortPage)
	}

	allPage1Response := testutils.Request(t, mux, http.MethodGet, "/api/library/search?q=Search&scope=all&limit=2", nil, nil, ownerCookie)
	if allPage1Response.Code != http.StatusOK {
		t.Fatalf("all search page 1 status = %d, body = %s", allPage1Response.Code, allPage1Response.Body)
	}
	var allPage1 folders.ContentsPage
	if err := json.Unmarshal(allPage1Response.Body.Bytes(), &allPage1); err != nil {
		t.Fatalf("decode all search page 1: %v", err)
	}
	if len(allPage1.Data) != 2 || allPage1.Meta.Total != 4 || allPage1.Meta.NextCursor == "" {
		t.Fatalf("all search page 1 = %#v, want 2 items and total 4", allPage1)
	}

	allPage2Response := testutils.Request(t, mux, http.MethodGet,
		"/api/library/search?q=Search&scope=all&limit=2&cursor="+allPage1.Meta.NextCursor,
		nil, nil, ownerCookie)
	if allPage2Response.Code != http.StatusOK {
		t.Fatalf("all search page 2 status = %d, body = %s", allPage2Response.Code, allPage2Response.Body)
	}
	var allPage2 folders.ContentsPage
	if err := json.Unmarshal(allPage2Response.Body.Bytes(), &allPage2); err != nil {
		t.Fatalf("decode all search page 2: %v", err)
	}
	if len(allPage2.Data) != 2 || allPage2.Meta.NextCursor != "" {
		t.Fatalf("all search page 2 = %#v, want 2 items and empty cursor", allPage2)
	}

	combinedResults := append(append([]folders.LibraryItem(nil), allPage1.Data...), allPage2.Data...)
	itemsByID := make(map[uuid.UUID]folders.LibraryItem, len(combinedResults))
	for _, item := range combinedResults {
		itemsByID[item.ID] = item
	}
	if _, hasRoot := itemsByID[root.ID]; hasRoot {
		t.Fatalf("root folder unexpectedly returned in search results")
	}
	if _, hasTrashedFolder := itemsByID[trashedFolder.ID]; hasTrashedFolder {
		t.Fatalf("trashed folder unexpectedly returned in search results")
	}
	if _, hasTrashedVideo := itemsByID[trashedVideoID]; hasTrashedVideo {
		t.Fatalf("trashed video unexpectedly returned in search results")
	}
	nestedVideo, ok := itemsByID[nestedVideoID]
	if !ok || len(nestedVideo.Path) != 3 ||
		nestedVideo.Path[0].ID != root.ID ||
		nestedVideo.Path[1].ID != projectsFolder.ID ||
		nestedVideo.Path[2].ID != yearFolder.ID {
		t.Fatalf("nested video path = %#v, want [root, Projects, Search 2026]", nestedVideo.Path)
	}

	literalWildcardResponse := testutils.Request(t, mux, http.MethodGet, "/api/library/search?q=100%25&scope=all", nil, nil, ownerCookie)
	if literalWildcardResponse.Code != http.StatusOK {
		t.Fatalf("literal percent search status = %d", literalWildcardResponse.Code)
	}
	var literalPage folders.ContentsPage
	if err := json.Unmarshal(literalWildcardResponse.Body.Bytes(), &literalPage); err != nil {
		t.Fatalf("decode literal percent search: %v", err)
	}
	if len(literalPage.Data) != 1 || literalPage.Data[0].ID != percentFolder.ID {
		t.Fatalf("literal percent search = %#v, want only percentFolder", literalPage.Data)
	}

	currentScopeResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/search?q=Search&scope=current&folderId=root", nil, nil, ownerCookie)
	if currentScopeResponse.Code != http.StatusOK {
		t.Fatalf("current scope root search status = %d", currentScopeResponse.Code)
	}
	var currentScopePage folders.ContentsPage
	if err := json.Unmarshal(currentScopeResponse.Body.Bytes(), &currentScopePage); err != nil {
		t.Fatalf("decode current scope search: %v", err)
	}
	if len(currentScopePage.Data) != 2 {
		t.Fatalf("current scope root results = %#v, want 2 root items only", currentScopePage.Data)
	}

	foreignScopeResponse := testutils.Request(t, mux, http.MethodGet,
		"/api/library/search?q=Search&scope=current&folderId="+projectsFolder.ID.String(),
		nil, nil, otherCookie)
	if foreignScopeResponse.Code != http.StatusNotFound {
		t.Fatalf("foreign folder current search status = %d, want 404", foreignScopeResponse.Code)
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
