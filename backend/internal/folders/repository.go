package folders

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"backend/internal/config"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")
var ErrInvalidInput = errors.New("invalid input")
var ErrNameTooLong = errors.New("folder name too long")
var ErrNameConflict = errors.New("folder name conflict")
var ErrDepthExceeded = errors.New("folder depth exceeded")
var ErrItemsLimitExceeded = errors.New("folder item limit exceeded")
var ErrFolderCountExceeded = errors.New("folder count limit exceeded")

const folderColumns = `id, owner_id, parent_id, name, name_normalized, is_root, depth, version, trashed_at, deleted_batch_id, original_parent_id, original_name, created_at, updated_at`

type Repository struct {
	db     *pgxpool.Pool
	limits config.FolderLimits
}

func NewRepository(db *pgxpool.Pool, limits config.FolderLimits) *Repository {
	defaults := config.DefaultFolderLimits()
	if limits.MaxNameLength <= 0 {
		limits.MaxNameLength = defaults.MaxNameLength
	}
	if limits.MaxDepth <= 0 {
		limits.MaxDepth = defaults.MaxDepth
	}
	if limits.MaxItemsPerFolder <= 0 {
		limits.MaxItemsPerFolder = defaults.MaxItemsPerFolder
	}
	if limits.MaxFoldersPerUser <= 0 {
		limits.MaxFoldersPerUser = defaults.MaxFoldersPerUser
	}
	if limits.MaxBatchSize <= 0 {
		limits.MaxBatchSize = defaults.MaxBatchSize
	}
	if limits.MaxSelectionForBatch <= 0 {
		limits.MaxSelectionForBatch = defaults.MaxSelectionForBatch
	}
	if limits.TrashRetentionDays <= 0 {
		limits.TrashRetentionDays = defaults.TrashRetentionDays
	}
	if limits.ContentsPageSize <= 0 {
		limits.ContentsPageSize = defaults.ContentsPageSize
	}
	if limits.MaxContentsPageSize <= 0 {
		limits.MaxContentsPageSize = defaults.MaxContentsPageSize
	}
	if limits.MaxContentsPageSize > defaults.MaxContentsPageSize {
		limits.MaxContentsPageSize = defaults.MaxContentsPageSize
	}
	if limits.ContentsPageSize > limits.MaxContentsPageSize {
		limits.ContentsPageSize = limits.MaxContentsPageSize
	}
	if limits.MaxSelectionForBatch > limits.MaxBatchSize {
		limits.MaxSelectionForBatch = limits.MaxBatchSize
	}
	return &Repository{db: db, limits: limits}
}

func NormalizeName(name string) string {
	trimmed := strings.TrimSpace(name)
	normalized := norm.NFKC.String(trimmed)
	return norm.NFKC.String(cases.Fold().String(normalized))
}

func moveRequestHash(itemType string, itemID, targetFolderID uuid.UUID, version int) string {
	request := fmt.Sprintf("%s:%s:%s:%d", itemType, itemID, targetFolderID, version)
	return fmt.Sprintf("%x", sha256.Sum256([]byte(request)))
}

func batchMoveRequestHash(items []BatchItem, targetFolderID uuid.UUID) string {
	sortedItems := append([]BatchItem(nil), items...)
	sort.Slice(sortedItems, func(leftIndex, rightIndex int) bool {
		if sortedItems[leftIndex].Type == sortedItems[rightIndex].Type {
			return sortedItems[leftIndex].ID.String() < sortedItems[rightIndex].ID.String()
		}
		return sortedItems[leftIndex].Type < sortedItems[rightIndex].Type
	})
	requestParts := []string{targetFolderID.String()}
	for _, item := range sortedItems {
		requestParts = append(requestParts,
			fmt.Sprintf("%s:%s:%d", item.Type, item.ID, item.Version))
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join(requestParts, "|"))))
}

func idempotencyValue(idempotencyKey, value string) *string {
	if idempotencyKey == "" {
		return nil
	}
	return &value
}

func (r *Repository) nextAvailableName(ctx context.Context, transaction pgx.Tx, ownerID, parentID uuid.UUID, name string) (string, error) {
	normalizedName := NormalizeName(name)
	var count int
	if err := transaction.QueryRow(ctx, `
		SELECT COUNT(*) FROM folders
		WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL
		  AND name_normalized = $3`, ownerID, parentID, normalizedName).Scan(&count); err != nil {
		return "", fmt.Errorf("count matching sibling folders: %w", err)
	}
	if count == 0 {
		return name, nil
	}
	for suffix := config.FirstFolderConflictSuffix; suffix <= r.limits.MaxFoldersPerUser+1; suffix++ {
		suffixLabel := fmt.Sprintf(" (%d)", suffix)
		baseNameRunes := []rune(name)
		maxBaseLength := r.limits.MaxNameLength - len([]rune(suffixLabel))
		if maxBaseLength < 0 {
			return "", ErrNameTooLong
		}
		if len(baseNameRunes) > maxBaseLength {
			baseNameRunes = baseNameRunes[:maxBaseLength]
		}
		candidate := string(baseNameRunes) + suffixLabel
		var exists bool
		if err := transaction.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM folders
				WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL
				  AND name_normalized = $3
			)`, ownerID, parentID, NormalizeName(candidate)).Scan(&exists); err != nil {
			return "", fmt.Errorf("check suffixed sibling folder name: %w", err)
		}
		if !exists {
			return candidate, nil
		}
	}
	return "", ErrNameConflict
}

func ValidateFolderName(name string) error {
	return validateFolderName(name, config.DefaultFolderMaxNameLength)
}

func validateFolderName(name string, maxNameLength int) error {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || trimmed == "." || trimmed == ".." {
		return ErrInvalidInput
	}
	if strings.Contains(trimmed, "/") || strings.Contains(trimmed, "\\") {
		return ErrInvalidInput
	}
	if len([]rune(trimmed)) > maxNameLength {
		return ErrNameTooLong
	}
	// Check control characters and bidi override
	for _, r := range trimmed {
		if (r >= 0x0000 && r <= 0x001F) || r == 0x007F {
			return ErrInvalidInput
		}
		if (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069) {
			return ErrInvalidInput
		}
	}
	return nil
}

func (r *Repository) GetOrCreateRoot(ctx context.Context, ownerID uuid.UUID) (Folder, error) {
	var f Folder
	err := r.db.QueryRow(ctx, `
		SELECT `+folderColumns+`
		FROM folders
		WHERE owner_id = $1 AND is_root = true AND trashed_at IS NULL
		LIMIT 1`, ownerID).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)

	if err == nil {
		if _, updateErr := r.db.Exec(ctx, `
			UPDATE video
			SET folder_id = $2
			WHERE owner_id = $1 AND folder_id IS NULL AND trashed_at IS NULL`, ownerID, f.ID); updateErr != nil {
			return Folder{}, fmt.Errorf("assign unfiled media to root folder: %w", updateErr)
		}
		return f, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, fmt.Errorf("get root folder: %w", err)
	}

	rootID := uuid.New()
	err = r.db.QueryRow(ctx, `
		INSERT INTO folders (id, owner_id, parent_id, name, name_normalized, is_root, depth, version)
		VALUES ($1, $2, NULL, 'My Library', 'my library', true, 0, 1)
		ON CONFLICT (owner_id) WHERE is_root = true AND trashed_at IS NULL DO NOTHING
		RETURNING `+folderColumns, rootID, ownerID).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		err = r.db.QueryRow(ctx, `
			SELECT `+folderColumns+`
			FROM folders
			WHERE owner_id = $1 AND is_root = true AND trashed_at IS NULL
			LIMIT 1`, ownerID).Scan(
			&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
		)
	}
	if err != nil {
		return Folder{}, fmt.Errorf("create root folder: %w", err)
	}
	if _, err := r.db.Exec(ctx, `
		UPDATE video
		SET folder_id = $2
		WHERE owner_id = $1 AND folder_id IS NULL AND trashed_at IS NULL`, ownerID, f.ID); err != nil {
		return Folder{}, fmt.Errorf("assign unfiled media to root folder: %w", err)
	}
	return f, nil
}

func (r *Repository) Create(
	ctx context.Context,
	ownerID uuid.UUID,
	parentID *uuid.UUID,
	name string,
	idempotencyKeys ...string,
) (Folder, error) {
	if err := validateFolderName(name, r.limits.MaxNameLength); err != nil {
		return Folder{}, err
	}
	name = strings.TrimSpace(name)
	idempotencyKey := ""
	if len(idempotencyKeys) > 0 {
		idempotencyKey = idempotencyKeys[0]
	}
	if len(idempotencyKey) > config.MaxFolderIdempotencyKeyLength {
		return Folder{}, ErrInvalidInput
	}
	parentKey := ""
	if parentID != nil {
		parentKey = parentID.String()
	}
	idempotencyHash := fmt.Sprintf("%x", sha256.Sum256([]byte(parentKey+":"+name)))
	transaction, err := r.db.Begin(ctx)
	if err != nil {
		return Folder{}, fmt.Errorf("begin folder creation: %w", err)
	}
	defer transaction.Rollback(ctx)

	var parentDepth int
	err = transaction.QueryRow(ctx, `
		SELECT depth FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
		FOR UPDATE`, parentID, ownerID).Scan(&parentDepth)
	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrNotFound
	}
	if err != nil {
		return Folder{}, fmt.Errorf("lock parent folder: %w", err)
	}

	if idempotencyKey != "" {
		folder, lookupErr := getFolderByIdempotencyKey(ctx, transaction, ownerID, idempotencyKey)
		if lookupErr == nil {
			if folder.idempotencyHash != idempotencyHash {
				return Folder{}, ErrConflict
			}
			if err := transaction.Commit(ctx); err != nil {
				return Folder{}, fmt.Errorf("commit idempotent folder creation: %w", err)
			}
			return folder.Folder, nil
		}
		if !errors.Is(lookupErr, pgx.ErrNoRows) {
			return Folder{}, fmt.Errorf("lookup folder idempotency key: %w", lookupErr)
		}
	}

	if parentDepth >= r.limits.MaxDepth {
		return Folder{}, ErrDepthExceeded
	}
	var itemCount int
	if err := transaction.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
			+ (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
		ownerID, parentID).Scan(&itemCount); err != nil {
		return Folder{}, fmt.Errorf("count parent items: %w", err)
	}
	if itemCount >= r.limits.MaxItemsPerFolder {
		return Folder{}, ErrItemsLimitExceeded
	}
	var folderCount int
	if err := transaction.QueryRow(ctx, `
		SELECT COUNT(*) FROM folders
		WHERE owner_id = $1 AND is_root = false AND trashed_at IS NULL`, ownerID).Scan(&folderCount); err != nil {
		return Folder{}, fmt.Errorf("count owner folders: %w", err)
	}
	if folderCount >= r.limits.MaxFoldersPerUser {
		return Folder{}, ErrFolderCountExceeded
	}
	if name == "Untitled Folder" {
		name, err = r.nextAvailableName(ctx, transaction, ownerID, *parentID, name)
		if err != nil {
			return Folder{}, err
		}
	}
	nameNormalized := NormalizeName(name)
	siblingRows, err := transaction.Query(ctx, `
		SELECT name FROM folders
		WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL`, ownerID, parentID)
	if err != nil {
		return Folder{}, fmt.Errorf("check sibling folder names: %w", err)
	}
	for siblingRows.Next() {
		var siblingName string
		if err := siblingRows.Scan(&siblingName); err != nil {
			siblingRows.Close()
			return Folder{}, fmt.Errorf("scan sibling folder name: %w", err)
		}
		if NormalizeName(siblingName) == nameNormalized {
			siblingRows.Close()
			return Folder{}, ErrNameConflict
		}
	}
	if err := siblingRows.Err(); err != nil {
		siblingRows.Close()
		return Folder{}, fmt.Errorf("iterate sibling folder names: %w", err)
	}
	siblingRows.Close()

	id := uuid.New()
	var f Folder
	if idempotencyKey == "" {
		err = transaction.QueryRow(ctx, `
		INSERT INTO folders (id, owner_id, parent_id, name, name_normalized, is_root, depth, version)
		VALUES ($1, $2, $3, $4, $5, false, $6, 1)
		RETURNING `+folderColumns, id, ownerID, parentID, name, nameNormalized, parentDepth+1).Scan(
			&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
		)
	} else {
		err = transaction.QueryRow(ctx, `
			INSERT INTO folders (
				id, owner_id, parent_id, name, name_normalized, is_root, depth, version,
				idempotency_key, idempotency_hash
			)
			VALUES ($1, $2, $3, $4, $5, false, $6, 1, $7, $8)
			ON CONFLICT (owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
			RETURNING `+folderColumns, id, ownerID, parentID, name, nameNormalized, parentDepth+1, idempotencyKey, idempotencyHash).Scan(
			&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			existingFolder, lookupErr := getFolderByIdempotencyKey(ctx, transaction, ownerID, idempotencyKey)
			if lookupErr != nil {
				return Folder{}, fmt.Errorf("get concurrent idempotent folder creation: %w", lookupErr)
			}
			if existingFolder.idempotencyHash != idempotencyHash {
				return Folder{}, ErrConflict
			}
			f = existingFolder.Folder
			err = nil
		}
	}
	if err != nil {
		if strings.Contains(err.Error(), "violates unique constraint") {
			return Folder{}, ErrNameConflict
		}
		return Folder{}, fmt.Errorf("insert folder: %w", err)
	}
	if err := transaction.Commit(ctx); err != nil {
		return Folder{}, fmt.Errorf("commit folder creation: %w", err)
	}
	return f, nil
}

type folderIdempotencyRecord struct {
	Folder          Folder
	idempotencyHash string
}

func getFolderByIdempotencyKey(
	ctx context.Context,
	transaction pgx.Tx,
	ownerID uuid.UUID,
	idempotencyKey string,
) (folderIdempotencyRecord, error) {
	var record folderIdempotencyRecord
	err := transaction.QueryRow(ctx, `
		SELECT `+folderColumns+`, idempotency_hash
		FROM folders
		WHERE owner_id = $1 AND idempotency_key = $2`,
		ownerID, idempotencyKey).Scan(
		&record.Folder.ID, &record.Folder.OwnerID, &record.Folder.ParentID,
		&record.Folder.Name, &record.Folder.NameNormalized, &record.Folder.IsRoot,
		&record.Folder.Depth, &record.Folder.Version, &record.Folder.TrashedAt,
		&record.Folder.DeletedBatchID, &record.Folder.OriginalParentID,
		&record.Folder.OriginalName, &record.Folder.CreatedAt, &record.Folder.UpdatedAt,
		&record.idempotencyHash,
	)
	return record, err
}

func (r *Repository) GetByID(ctx context.Context, ownerID, folderID uuid.UUID) (Folder, error) {
	var f Folder
	err := r.db.QueryRow(ctx, `
		SELECT `+folderColumns+`
		FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, folderID, ownerID).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrNotFound
	}
	if err != nil {
		return Folder{}, fmt.Errorf("get folder by id: %w", err)
	}
	return f, nil
}

func (r *Repository) ConsumeMutationRateLimit(
	ctx context.Context,
	ownerID uuid.UUID,
	scope string,
	maximumRequests int,
) (bool, time.Time, error) {
	now := time.Now().UTC()
	windowStart := now.Truncate(config.FolderMutationRateWindow)
	var requestCount int
	err := r.db.QueryRow(ctx, `
		INSERT INTO folder_mutation_rate_limits (owner_id, scope, window_start, request_count)
		VALUES ($1, $2, $3, 1)
		ON CONFLICT (owner_id, scope, window_start) DO UPDATE
		SET request_count = folder_mutation_rate_limits.request_count + 1
		WHERE folder_mutation_rate_limits.request_count < $4
		RETURNING request_count`,
		ownerID, scope, windowStart, maximumRequests).Scan(&requestCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, windowStart.Add(config.FolderMutationRateWindow), nil
	}
	if err != nil {
		return false, time.Time{}, fmt.Errorf("consume folder mutation rate limit: %w", err)
	}
	if _, err := r.db.Exec(ctx, `
		DELETE FROM folder_mutation_rate_limits
		WHERE window_start < $1`, now.Add(-2*config.FolderMutationRateWindow)); err != nil {
		return false, time.Time{}, fmt.Errorf("prune folder mutation rate limits: %w", err)
	}
	return true, windowStart.Add(config.FolderMutationRateWindow), nil
}

func scanLibraryItem(row pgx.Row) (LibraryItem, error) {
	var item LibraryItem
	if err := row.Scan(
		&item.ID, &item.ItemType, &item.MediaType, &item.Name, &item.FolderID,
		&item.Version, &item.Status, &item.SizeBytes, &item.ChildCount,
		&item.DurationMs, &item.HasThumbnail, &item.CreatedAt, &item.UpdatedAt,
	); err != nil {
		return LibraryItem{}, err
	}
	return item, nil
}

func (r *Repository) ListContents(ctx context.Context, ownerID uuid.UUID, folderID uuid.UUID) ([]LibraryItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, item_type, media_type, name, folder_id, version, status, size_bytes, child_count, duration_ms, has_thumbnail, created_at, updated_at
		FROM (
		SELECT folder.id, 'folder' AS item_type, '' AS media_type, folder.name, folder.parent_id AS folder_id, folder.version, 'ready' AS status, NULL::bigint AS size_bytes,
		       (
		        (SELECT COUNT(*)::int FROM folders child
		         WHERE child.parent_id = folder.id AND child.owner_id = $1 AND child.trashed_at IS NULL)
		        + (SELECT COUNT(*)::int FROM video child
		           WHERE child.folder_id = folder.id AND child.owner_id = $1 AND child.trashed_at IS NULL)
		       ) AS child_count,
		       NULL::int AS duration_ms, NULL::boolean AS has_thumbnail, folder.created_at, folder.updated_at
		FROM folders AS folder
		WHERE folder.owner_id = $1 AND folder.parent_id = $2 AND folder.trashed_at IS NULL
		UNION ALL
		SELECT id, 'media' AS item_type, item_type AS media_type, title AS name, folder_id, version, status, size_bytes,
		       NULL::int AS child_count, duration_ms, (COALESCE(thumbnail_key, '') <> '') AS has_thumbnail, created_at, updated_at
		FROM video
		WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL
		) AS library_items
		ORDER BY item_type DESC, LOWER(name) ASC, id ASC`, ownerID, folderID)
	if err != nil {
		return nil, fmt.Errorf("list folder contents: %w", err)
	}
	defer rows.Close()

	var items []LibraryItem
	for rows.Next() {
		item, err := scanLibraryItem(rows)
		if err != nil {
			return nil, fmt.Errorf("scan library item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate folder contents: %w", err)
	}
	return items, nil
}

func (r *Repository) ListPath(ctx context.Context, ownerID, folderID uuid.UUID) ([]Folder, error) {
	rows, err := r.db.Query(ctx, `
		WITH RECURSIVE ancestors AS (
			SELECT `+folderColumns+`, 0 AS distance
			FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			UNION ALL
			SELECT parent.id, parent.owner_id, parent.parent_id, parent.name, parent.name_normalized,
			       parent.is_root, parent.depth, parent.version, parent.trashed_at, parent.deleted_batch_id,
			       parent.original_parent_id, parent.original_name, parent.created_at, parent.updated_at,
			       child.distance + 1
			FROM folders AS parent
			JOIN ancestors AS child ON parent.id = child.parent_id
			WHERE parent.owner_id = $2 AND parent.trashed_at IS NULL
		)
		SELECT `+folderColumns+` FROM ancestors ORDER BY distance DESC`,
		folderID, ownerID)
	if err != nil {
		return nil, fmt.Errorf("list folder path: %w", err)
	}
	defer rows.Close()

	path := make([]Folder, 0)
	for rows.Next() {
		var folder Folder
		if err := rows.Scan(
			&folder.ID, &folder.OwnerID, &folder.ParentID, &folder.Name, &folder.NameNormalized,
			&folder.IsRoot, &folder.Depth, &folder.Version, &folder.TrashedAt, &folder.DeletedBatchID,
			&folder.OriginalParentID, &folder.OriginalName, &folder.CreatedAt, &folder.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan folder path: %w", err)
		}
		path = append(path, folder)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate folder path: %w", err)
	}
	if len(path) == 0 || path[len(path)-1].ID != folderID {
		return nil, ErrNotFound
	}
	return path, nil
}

func (r *Repository) ListTree(ctx context.Context, ownerID, rootID uuid.UUID, depth int) ([]TreeNode, error) {
	if depth < config.MinimumFolderTreeDepth {
		depth = config.MinimumFolderTreeDepth
	}
	if depth > r.limits.MaxDepth {
		depth = r.limits.MaxDepth
	}
	rows, err := r.db.Query(ctx, `
		WITH RECURSIVE tree AS (
			SELECT id, parent_id, name, depth, 0 AS relative_depth
			FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			UNION ALL
			SELECT child.id, child.parent_id, child.name, child.depth, tree.relative_depth + 1
			FROM folders child
			JOIN tree ON child.parent_id = tree.id
			WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			  AND tree.relative_depth + 1 <= $3
		)
		SELECT tree.id, tree.name, tree.parent_id, tree.depth,
		       (SELECT COUNT(*) FROM folders child
		        WHERE child.parent_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL)
		       + (SELECT COUNT(*) FROM video child
		          WHERE child.folder_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL),
		       EXISTS (
		        SELECT 1 FROM folders child
		        WHERE child.parent_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL
		        UNION ALL
		        SELECT 1 FROM video child
		        WHERE child.folder_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL
		       )
		FROM tree
		ORDER BY tree.depth, LOWER(tree.name), tree.id`,
		rootID, ownerID, depth)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	nodes := make([]TreeNode, 0)
	for rows.Next() {
		var node TreeNode
		if err := rows.Scan(&node.ID, &node.Name, &node.ParentID, &node.Depth, &node.ChildCount, &node.HasChildren); err != nil {
			return nil, err
		}
		nodes = append(nodes, node)
	}
	return nodes, rows.Err()
}

func (r *Repository) Search(ctx context.Context, ownerID uuid.UUID, query string, folderID *uuid.UUID) ([]LibraryItem, error) {
	loweredQuery := strings.ToLower(strings.TrimSpace(query))
	normalizedQuery := NormalizeName(query)
	rows, err := r.db.Query(ctx, `
		SELECT folder.id, 'folder' AS item_type, '' AS media_type, folder.name, folder.parent_id AS folder_id, folder.version, 'ready' AS status, NULL::bigint AS size_bytes,
		       (
		        (SELECT COUNT(*)::int FROM folders child
		         WHERE child.parent_id = folder.id AND child.owner_id = $1 AND child.trashed_at IS NULL)
		        + (SELECT COUNT(*)::int FROM video child
		           WHERE child.folder_id = folder.id AND child.owner_id = $1 AND child.trashed_at IS NULL)
		       ) AS child_count,
		       NULL::int AS duration_ms, NULL::boolean AS has_thumbnail, folder.created_at, folder.updated_at
		FROM folders AS folder
		WHERE folder.owner_id = $1 AND folder.trashed_at IS NULL AND folder.is_root = false
		  AND (STRPOS(LOWER(folder.name), $2) > 0 OR ($3 <> '' AND STRPOS(folder.name_normalized, $3) > 0))
		  AND ($4::uuid IS NULL OR folder.parent_id = $4)
		UNION ALL
		SELECT id, 'media' AS item_type, item_type AS media_type, title AS name, folder_id, version, status, size_bytes,
		       NULL::int AS child_count, duration_ms, (COALESCE(thumbnail_key, '') <> '') AS has_thumbnail, created_at, updated_at
		FROM video
		WHERE owner_id = $1 AND trashed_at IS NULL
		  AND STRPOS(LOWER(title), $2) > 0
		  AND ($4::uuid IS NULL OR folder_id = $4)
		ORDER BY name ASC`,
		ownerID, loweredQuery, normalizedQuery, folderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]LibraryItem, 0)
	for rows.Next() {
		item, err := scanLibraryItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := r.populateSearchItemPaths(ctx, ownerID, items); err != nil {
		return nil, fmt.Errorf("populate search item paths: %w", err)
	}
	return items, nil
}

type ancestorFolderNode struct {
	id       uuid.UUID
	name     string
	parentID *uuid.UUID
}

func (r *Repository) populateSearchItemPaths(ctx context.Context, ownerID uuid.UUID, items []LibraryItem) error {
	parentIDSet := make(map[uuid.UUID]struct{})
	for _, item := range items {
		if item.FolderID != nil {
			parentIDSet[*item.FolderID] = struct{}{}
		}
	}
	if len(parentIDSet) == 0 {
		return nil
	}
	parentIDs := make([]uuid.UUID, 0, len(parentIDSet))
	for parentID := range parentIDSet {
		parentIDs = append(parentIDs, parentID)
	}

	rows, err := r.db.Query(ctx, `
		WITH RECURSIVE ancestors AS (
			SELECT id, name, parent_id
			FROM folders
			WHERE owner_id = $1 AND trashed_at IS NULL AND id = ANY($2)
			UNION
			SELECT parent.id, parent.name, parent.parent_id
			FROM folders AS parent
			JOIN ancestors AS child ON parent.id = child.parent_id
			WHERE parent.owner_id = $1 AND parent.trashed_at IS NULL
		)
		SELECT id, name, parent_id FROM ancestors`,
		ownerID, parentIDs)
	if err != nil {
		return fmt.Errorf("query search item ancestors: %w", err)
	}
	defer rows.Close()

	foldersByID := make(map[uuid.UUID]ancestorFolderNode)
	for rows.Next() {
		var node ancestorFolderNode
		if err := rows.Scan(&node.id, &node.name, &node.parentID); err != nil {
			return fmt.Errorf("scan search ancestor folder: %w", err)
		}
		foldersByID[node.id] = node
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate search ancestor folders: %w", err)
	}

	for index := range items {
		if items[index].FolderID == nil {
			continue
		}
		path := make([]PathSegment, 0)
		visited := make(map[uuid.UUID]struct{})
		currentID := items[index].FolderID
		for currentID != nil {
			if _, seen := visited[*currentID]; seen {
				break
			}
			visited[*currentID] = struct{}{}
			node, exists := foldersByID[*currentID]
			if !exists {
				break
			}
			path = append(path, PathSegment{ID: node.id, Name: node.name})
			currentID = node.parentID
		}
		for leftIndex, rightIndex := 0, len(path)-1; leftIndex < rightIndex; leftIndex, rightIndex = leftIndex+1, rightIndex-1 {
			path[leftIndex], path[rightIndex] = path[rightIndex], path[leftIndex]
		}
		if len(path) > 0 {
			items[index].Path = path
		}
	}
	return nil
}

func (r *Repository) UpdateFolder(ctx context.Context, ownerID, folderID uuid.UUID, name string, version int) (Folder, error) {
	if err := validateFolderName(name, r.limits.MaxNameLength); err != nil {
		return Folder{}, err
	}
	name = strings.TrimSpace(name)
	nameNormalized := NormalizeName(name)
	transaction, err := r.db.Begin(ctx)
	if err != nil {
		return Folder{}, fmt.Errorf("begin folder update: %w", err)
	}
	defer transaction.Rollback(ctx)

	var initialParentID *uuid.UUID
	err = transaction.QueryRow(ctx, `
		SELECT parent_id FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL AND is_root = false`,
		folderID, ownerID).Scan(&initialParentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrConflict
	}
	if err != nil {
		return Folder{}, fmt.Errorf("get folder parent for update: %w", err)
	}
	if initialParentID == nil {
		return Folder{}, ErrInvalidInput
	}
	var lockedParentID uuid.UUID
	if err := transaction.QueryRow(ctx, `
		SELECT id FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
		FOR UPDATE`, *initialParentID, ownerID).Scan(&lockedParentID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Folder{}, ErrNotFound
		}
		return Folder{}, fmt.Errorf("lock parent folder for update: %w", err)
	}

	var f Folder
	err = transaction.QueryRow(ctx, `
		SELECT `+folderColumns+`
		FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL AND is_root = false
		FOR UPDATE`, folderID, ownerID).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrConflict
	}
	if err != nil {
		return Folder{}, fmt.Errorf("get folder for update: %w", err)
	}
	if f.ParentID == nil || *f.ParentID != lockedParentID {
		return Folder{}, ErrConflict
	}
	if version != 0 && f.Version != version {
		return Folder{}, ErrConflict
	}
	if f.Name == name {
		if err := transaction.Commit(ctx); err != nil {
			return Folder{}, fmt.Errorf("commit unchanged folder update: %w", err)
		}
		return f, nil
	}
	siblingRows, err := transaction.Query(ctx, `
		SELECT name FROM folders
		WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL AND id <> $3`,
		ownerID, lockedParentID, folderID)
	if err != nil {
		return Folder{}, fmt.Errorf("check sibling folder names: %w", err)
	}
	for siblingRows.Next() {
		var siblingName string
		if err := siblingRows.Scan(&siblingName); err != nil {
			siblingRows.Close()
			return Folder{}, fmt.Errorf("scan sibling folder name: %w", err)
		}
		if NormalizeName(siblingName) == nameNormalized {
			siblingRows.Close()
			return Folder{}, ErrNameConflict
		}
	}
	if err := siblingRows.Err(); err != nil {
		siblingRows.Close()
		return Folder{}, fmt.Errorf("iterate sibling folder names: %w", err)
	}
	siblingRows.Close()

	err = transaction.QueryRow(ctx, `
		UPDATE folders
		SET name = $3, name_normalized = $4, version = version + 1, updated_at = now()
		WHERE id = $1 AND owner_id = $2 AND version = $5 AND trashed_at IS NULL AND is_root = false
		RETURNING `+folderColumns, folderID, ownerID, name, nameNormalized, f.Version).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if err != nil {
		if strings.Contains(err.Error(), "violates unique constraint") {
			return Folder{}, ErrNameConflict
		}
		return Folder{}, fmt.Errorf("update folder: %w", err)
	}
	if err := transaction.Commit(ctx); err != nil {
		return Folder{}, fmt.Errorf("commit folder update: %w", err)
	}
	return f, nil
}

func (r *Repository) MoveItem(
	ctx context.Context,
	ownerID uuid.UUID,
	itemID uuid.UUID,
	itemType string,
	targetFolderID *uuid.UUID,
	version int,
	idempotencyKeys ...string,
) error {
	if targetFolderID == nil || (itemType != "folder" && itemType != "media") {
		return ErrInvalidInput
	}
	idempotencyKey := ""
	if len(idempotencyKeys) > 0 {
		idempotencyKey = idempotencyKeys[0]
	}
	if len(idempotencyKey) > config.MaxFolderIdempotencyKeyLength {
		return ErrInvalidInput
	}
	idempotencyHash := moveRequestHash(itemType, itemID, *targetFolderID, version)
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Verify target folder exists and is owned by same user
	var targetDepth int
	err = tx.QueryRow(ctx, `
		SELECT depth FROM folders WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
		FOR UPDATE`, targetFolderID, ownerID).Scan(&targetDepth)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	if itemType == "folder" {
		// Prevent moving folder into itself or its descendant
		if itemID == *targetFolderID {
			return ErrInvalidInput
		}
		var itemDepth int
		var itemName string
		var itemIsRoot bool
		var itemParentID *uuid.UUID
		var currentVersion int
		var currentIdempotencyKey *string
		var currentIdempotencyHash *string
		if err := tx.QueryRow(ctx, `
			SELECT depth, name, is_root, parent_id, version, move_idempotency_key, move_idempotency_hash FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			FOR UPDATE`,
			itemID, ownerID).Scan(
			&itemDepth, &itemName, &itemIsRoot, &itemParentID, &currentVersion,
			&currentIdempotencyKey, &currentIdempotencyHash,
		); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		if itemIsRoot {
			return ErrInvalidInput
		}
		if idempotencyKey != "" && currentIdempotencyKey != nil && *currentIdempotencyKey == idempotencyKey {
			if currentIdempotencyHash == nil || *currentIdempotencyHash != idempotencyHash {
				return ErrConflict
			}
			return tx.Commit(ctx)
		}
		if version != 0 && currentVersion != version {
			return ErrConflict
		}
		if itemParentID != nil && *itemParentID == *targetFolderID {
			if _, err := tx.Exec(ctx, `
				UPDATE folders SET move_idempotency_key = $3, move_idempotency_hash = $4
				WHERE id = $1 AND owner_id = $2`, itemID, ownerID,
				idempotencyValue(idempotencyKey, idempotencyKey),
				idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
				return fmt.Errorf("record folder move idempotency: %w", err)
			}
			return tx.Commit(ctx)
		}
		// Check ancestry loop
		current := targetFolderID
		for current != nil {
			var parent *uuid.UUID
			err := tx.QueryRow(ctx, `
				SELECT parent_id FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, current, ownerID).Scan(&parent)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return fmt.Errorf("check move ancestry: %w", err)
			}
			if parent == nil {
				break
			}
			if *parent == itemID {
				return ErrInvalidInput
			}
			current = parent
		}

		var deepestDescendantDepth int
		if err := tx.QueryRow(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, depth FROM folders WHERE id = $1 AND owner_id = $2
				UNION ALL
				SELECT child.id, child.depth
				FROM folders child JOIN subtree ancestor ON child.parent_id = ancestor.id
				WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			)
			SELECT COALESCE(MAX(depth), $3) FROM subtree`, itemID, ownerID, itemDepth).Scan(&deepestDescendantDepth); err != nil {
			return err
		}
		subtreeExtraDepth := deepestDescendantDepth - itemDepth
		if targetDepth+1+subtreeExtraDepth > r.limits.MaxDepth {
			return ErrDepthExceeded
		}
		var targetItemCount int
		if err := tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
				+ (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
			ownerID, targetFolderID).Scan(&targetItemCount); err != nil {
			return err
		}
		if targetItemCount >= r.limits.MaxItemsPerFolder {
			return ErrItemsLimitExceeded
		}

		finalName, err := r.nextAvailableName(ctx, tx, ownerID, *targetFolderID, itemName)
		if err != nil {
			return err
		}
		finalNameNormalized := NormalizeName(finalName)

		_, err = tx.Exec(ctx, `
			UPDATE folders
			SET parent_id = $3, depth = $4, name = $5, name_normalized = $6,
			    version = version + 1, updated_at = now(),
			    move_idempotency_key = $7, move_idempotency_hash = $8
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID, targetFolderID, targetDepth+1, finalName, finalNameNormalized,
			idempotencyValue(idempotencyKey, idempotencyKey),
			idempotencyValue(idempotencyKey, idempotencyHash))
		if err != nil {
			if strings.Contains(err.Error(), "violates unique constraint") {
				return ErrConflict
			}
			return err
		}
		_, err = tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, $3::integer AS relative_depth
				FROM folders
				WHERE id = $1 AND owner_id = $2
				UNION ALL
				SELECT child.id, ancestor.relative_depth + 1
				FROM folders child
				JOIN subtree ancestor ON child.parent_id = ancestor.id
				WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			)
			UPDATE folders
			SET depth = $4 + subtree.relative_depth
			FROM subtree
			WHERE folders.id = subtree.id AND folders.owner_id = $2`,
			itemID, ownerID, 0, targetDepth+1)
		if err != nil {
			return err
		}
	} else {
		var currentFolderID *uuid.UUID
		var currentVersion int
		var currentIdempotencyKey *string
		var currentIdempotencyHash *string
		err = tx.QueryRow(ctx, `
			SELECT folder_id, version, move_idempotency_key, move_idempotency_hash FROM video
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			FOR UPDATE`, itemID, ownerID).Scan(
			&currentFolderID, &currentVersion, &currentIdempotencyKey, &currentIdempotencyHash,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if idempotencyKey != "" && currentIdempotencyKey != nil && *currentIdempotencyKey == idempotencyKey {
			if currentIdempotencyHash == nil || *currentIdempotencyHash != idempotencyHash {
				return ErrConflict
			}
			return tx.Commit(ctx)
		}
		if version != 0 && currentVersion != version {
			return ErrConflict
		}
		if currentFolderID != nil && *currentFolderID == *targetFolderID {
			if _, err := tx.Exec(ctx, `
				UPDATE video SET move_idempotency_key = $3, move_idempotency_hash = $4
				WHERE id = $1 AND owner_id = $2`, itemID, ownerID,
				idempotencyValue(idempotencyKey, idempotencyKey),
				idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
				return fmt.Errorf("record media move idempotency: %w", err)
			}
			return tx.Commit(ctx)
		}
		var targetItemCount int
		if err := tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
				+ (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
			ownerID, targetFolderID).Scan(&targetItemCount); err != nil {
			return err
		}
		if targetItemCount >= r.limits.MaxItemsPerFolder {
			return ErrItemsLimitExceeded
		}

		_, err = tx.Exec(ctx, `
			UPDATE video
			SET folder_id = $3, version = version + 1, updated_at = now(),
			    move_idempotency_key = $4, move_idempotency_hash = $5
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID, targetFolderID,
			idempotencyValue(idempotencyKey, idempotencyKey),
			idempotencyValue(idempotencyKey, idempotencyHash))
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *Repository) MoveFolder(
	ctx context.Context,
	ownerID, folderID, targetParentID uuid.UUID,
	version int,
	idempotencyKeys ...string,
) (Folder, error) {
	if version < 1 {
		return Folder{}, ErrInvalidInput
	}
	targetID := targetParentID
	if err := r.MoveItem(ctx, ownerID, folderID, "folder", &targetID, version, idempotencyKeys...); err != nil {
		return Folder{}, fmt.Errorf("move folder: %w", err)
	}
	folder, err := r.GetByID(ctx, ownerID, folderID)
	if err != nil {
		return Folder{}, fmt.Errorf("get moved folder: %w", err)
	}
	return folder, nil
}

func (r *Repository) TrashItem(ctx context.Context, ownerID uuid.UUID, itemID uuid.UUID, itemType string) error {
	if itemType == "video" {
		itemType = "media"
	}
	if itemType != "folder" && itemType != "media" {
		return ErrInvalidInput
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := r.trashItemInTransaction(ctx, tx, ownerID, itemID, itemType); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) trashItemInTransaction(
	ctx context.Context,
	tx pgx.Tx,
	ownerID, itemID uuid.UUID,
	itemType string,
) (BatchTrashResult, error) {
	now := time.Now().UTC()
	batchID := uuid.New()
	var originalParent *uuid.UUID
	var itemName string
	itemCount := 1

	switch itemType {
	case "folder":
		var isRoot bool
		err := tx.QueryRow(ctx, `
			SELECT parent_id, is_root, name
			FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			FOR UPDATE`, itemID, ownerID).Scan(&originalParent, &isRoot, &itemName)
		if errors.Is(err, pgx.ErrNoRows) {
			return BatchTrashResult{}, ErrNotFound
		}
		if err != nil {
			return BatchTrashResult{}, err
		}
		if isRoot {
			return BatchTrashResult{}, ErrInvalidInput
		}
		if _, err := tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
				UNION ALL
				SELECT child.id
				FROM folders child
				JOIN subtree parent ON child.parent_id = parent.id
				WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			)
			UPDATE folders
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_parent_id = parent_id, original_name = name,
			    version = version + 1, updated_at = $3
			WHERE owner_id = $2 AND id IN (SELECT id FROM subtree)`,
			itemID, ownerID, now, batchID); err != nil {
			return BatchTrashResult{}, err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_folder_id = folder_id, version = version + 1, updated_at = $3
			WHERE owner_id = $2 AND trashed_at IS NULL
			  AND folder_id IN (
				WITH RECURSIVE subtree AS (
					SELECT id FROM folders WHERE id = $1 AND owner_id = $2
					UNION ALL
					SELECT child.id FROM folders child
					JOIN subtree parent ON child.parent_id = parent.id
					WHERE child.owner_id = $2 AND child.deleted_batch_id = $4
				)
				SELECT id FROM subtree
			  )`, itemID, ownerID, now, batchID); err != nil {
			return BatchTrashResult{}, err
		}
		if err := tx.QueryRow(ctx, `
			SELECT (SELECT COUNT(*) FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2)
			     + (SELECT COUNT(*) FROM video WHERE deleted_batch_id = $1 AND owner_id = $2)`,
			batchID, ownerID).Scan(&itemCount); err != nil {
			return BatchTrashResult{}, err
		}
	case "media":
		err := tx.QueryRow(ctx, `
			SELECT folder_id, title FROM video
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			FOR UPDATE`, itemID, ownerID).Scan(&originalParent, &itemName)
		if errors.Is(err, pgx.ErrNoRows) {
			return BatchTrashResult{}, ErrNotFound
		}
		if err != nil {
			return BatchTrashResult{}, err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_folder_id = folder_id, version = version + 1, updated_at = $3
			WHERE id = $1 AND owner_id = $2`, itemID, ownerID, now, batchID); err != nil {
			return BatchTrashResult{}, err
		}
	default:
		return BatchTrashResult{}, ErrInvalidInput
	}

	pathSnapshot, err := r.trashPathSnapshot(ctx, tx, ownerID, originalParent, itemName)
	if err != nil {
		return BatchTrashResult{}, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO trash_batches (
			id, owner_id, root_item_type, root_item_id, original_parent_id,
			original_path_snapshot, item_count, deleted_at, purge_after, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')`,
		batchID, ownerID, itemType, itemID, originalParent, pathSnapshot, itemCount,
		now, now.Add(time.Duration(r.limits.TrashRetentionDays)*config.HoursPerDay*time.Hour))
	if err != nil {
		return BatchTrashResult{}, err
	}
	return BatchTrashResult{BatchID: batchID, ItemCount: itemCount}, nil
}

func (r *Repository) trashPathSnapshot(
	ctx context.Context,
	tx pgx.Tx,
	ownerID uuid.UUID,
	parentID *uuid.UUID,
	itemName string,
) (string, error) {
	if parentID == nil {
		return itemName, nil
	}
	var parentPath string
	err := tx.QueryRow(ctx, `
		WITH RECURSIVE ancestors AS (
			SELECT id, parent_id, name, depth
			FROM folders
			WHERE id = $1 AND owner_id = $2
			UNION ALL
			SELECT parent.id, parent.parent_id, parent.name, parent.depth
			FROM folders parent
			JOIN ancestors child ON child.parent_id = parent.id
			WHERE parent.owner_id = $2
		)
		SELECT string_agg(name, ' / ' ORDER BY depth)
		FROM ancestors`, *parentID, ownerID).Scan(&parentPath)
	if err != nil {
		return "", fmt.Errorf("build trash path snapshot: %w", err)
	}
	if parentPath == "" {
		return itemName, nil
	}
	return parentPath + " / " + itemName, nil
}

func (r *Repository) ListTrash(ctx context.Context, ownerID uuid.UUID) ([]LibraryItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT tb.root_item_id AS id, tb.id AS trash_batch_id, tb.root_item_type AS item_type, '' AS media_type, tb.original_path_snapshot AS name, tb.original_parent_id AS folder_id, 1 AS version, tb.status, tb.deleted_at AS created_at, tb.deleted_at AS updated_at
		FROM trash_batches tb
		WHERE tb.owner_id = $1 AND tb.status = 'active'
		ORDER BY tb.deleted_at DESC`, ownerID)
	if err != nil {
		return nil, fmt.Errorf("list trash batches: %w", err)
	}
	defer rows.Close()

	var items []LibraryItem
	for rows.Next() {
		var item LibraryItem
		var parentFolderID *uuid.UUID
		var trashBatchID uuid.UUID
		err := rows.Scan(&item.ID, &trashBatchID, &item.ItemType, &item.MediaType, &item.Name, &parentFolderID, &item.Version, &item.Status, &item.CreatedAt, &item.UpdatedAt)
		if err != nil {
			return nil, fmt.Errorf("scan trash item: %w", err)
		}
		item.FolderID = parentFolderID
		item.TrashBatchID = &trashBatchID
		items = append(items, item)
	}
	return items, nil
}

func (r *Repository) ListTrashPage(
	ctx context.Context,
	ownerID uuid.UUID,
	limit int,
	cursor *trashCursor,
) ([]TrashEntry, string, int, int, error) {
	if limit < config.MinimumFolderContentsPageSize || limit > r.limits.MaxContentsPageSize {
		return nil, "", 0, 0, ErrInvalidInput
	}
	var cursorDeletedAt *time.Time
	var cursorBatchID *uuid.UUID
	if cursor != nil {
		cursorDeletedAt = &cursor.deletedAt
		cursorBatchID = &cursor.batchID
	}
	var total int
	var totalItemCount int
	if err := r.db.QueryRow(ctx, `
		SELECT COUNT(*), COALESCE(SUM(item_count), 0)
		FROM trash_batches
		WHERE owner_id = $1 AND status = 'active'`, ownerID).Scan(&total, &totalItemCount); err != nil {
		return nil, "", 0, 0, fmt.Errorf("count active trash batches: %w", err)
	}
	rows, err := r.db.Query(ctx, `
		SELECT id, root_item_id, root_item_type,
		       COALESCE((
			       SELECT folder.name FROM folders folder
			       WHERE folder.id = trash_batches.root_item_id AND folder.owner_id = trash_batches.owner_id
		       ), (
			       SELECT video.title FROM video
			       WHERE video.id = trash_batches.root_item_id AND video.owner_id = trash_batches.owner_id
		       ), ''),
		       COALESCE(original_path_snapshot, ''),
		       original_parent_id, item_count, deleted_at, purge_after
		FROM trash_batches
		WHERE owner_id = $1 AND status = 'active'
		  AND ($2::timestamptz IS NULL OR (deleted_at, id) < ($2, $3))
		ORDER BY deleted_at DESC, id DESC
		LIMIT $4`, ownerID, cursorDeletedAt, cursorBatchID, limit+1)
	if err != nil {
		return nil, "", 0, 0, fmt.Errorf("list trash batches: %w", err)
	}
	defer rows.Close()
	entries := make([]TrashEntry, 0, limit+1)
	for rows.Next() {
		var entry TrashEntry
		if err := rows.Scan(
			&entry.BatchID,
			&entry.ItemID,
			&entry.ItemType,
			&entry.Name,
			&entry.OriginalPath,
			&entry.OriginalParentID,
			&entry.ItemCount,
			&entry.DeletedAt,
			&entry.PurgeAfter,
		); err != nil {
			return nil, "", 0, 0, fmt.Errorf("scan trash batch: %w", err)
		}
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, "", 0, 0, fmt.Errorf("iterate trash batches: %w", err)
	}
	nextCursor := ""
	if len(entries) > limit {
		lastEntry := entries[limit-1]
		entries = entries[:limit]
		nextCursor = encodeTrashCursor(trashCursor{
			deletedAt: lastEntry.DeletedAt,
			batchID:   lastEntry.BatchID,
		})
	}
	return entries, nextCursor, total, totalItemCount, nil
}

func (r *Repository) FindActiveBatch(ctx context.Context, ownerID, itemID uuid.UUID, itemType string) (uuid.UUID, error) {
	var batchID uuid.UUID
	if itemType == "video" {
		itemType = "media"
	}
	err := r.db.QueryRow(ctx, `
		SELECT id FROM trash_batches
		WHERE owner_id = $1 AND root_item_id = $2
		  AND root_item_type = $3 AND status = 'active'
		ORDER BY deleted_at DESC
		LIMIT 1`, ownerID, itemID, itemType).Scan(&batchID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("find active trash batch: %w", err)
	}
	return batchID, nil
}

func (r *Repository) RestoreBatch(ctx context.Context, ownerID, batchID uuid.UUID) error {
	root, err := r.GetOrCreateRoot(ctx, ownerID)
	if err != nil {
		return fmt.Errorf("get restore fallback root: %w", err)
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var rootItemType string
	var rootItemID uuid.UUID
	var originalParent *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT root_item_type, root_item_id, original_parent_id
		FROM trash_batches
		WHERE id = $1 AND owner_id = $2 AND status = 'active'
		FOR UPDATE`,
		batchID, ownerID).Scan(&rootItemType, &rootItemID, &originalParent)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	restoreParent := originalParent
	if restoreParent != nil {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			)`, *restoreParent, ownerID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			restoreParent = nil
		}
	}
	if restoreParent == nil {
		restoreParent = &root.ID
	}

	if rootItemType == "folder" {
		var originalName string
		if err := tx.QueryRow(ctx, `
			SELECT name FROM folders
			WHERE id = $1 AND owner_id = $2 AND deleted_batch_id = $3
			FOR UPDATE`, rootItemID, ownerID, batchID).Scan(&originalName); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		var parentDepth int
		if err := tx.QueryRow(ctx, `
			SELECT depth FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
			FOR UPDATE`, *restoreParent, ownerID).Scan(&parentDepth); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		var deepestDistance int
		var restoredFolderCount int
		if err := tx.QueryRow(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, 0 AS distance
				FROM folders
				WHERE id = $1 AND owner_id = $2 AND deleted_batch_id = $3
				UNION ALL
				SELECT child.id, subtree.distance + 1
				FROM folders child
				JOIN subtree ON child.parent_id = subtree.id
				WHERE child.owner_id = $2 AND child.deleted_batch_id = $3
			)
			SELECT COALESCE(MAX(distance), 0), COUNT(*) FROM subtree`,
			rootItemID, ownerID, batchID).Scan(&deepestDistance, &restoredFolderCount); err != nil {
			return err
		}
		if parentDepth+1+deepestDistance > r.limits.MaxDepth {
			return ErrDepthExceeded
		}
		var activeFolderCount int
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM folders
			WHERE owner_id = $1 AND is_root = false AND trashed_at IS NULL`,
			ownerID).Scan(&activeFolderCount); err != nil {
			return err
		}
		if activeFolderCount+restoredFolderCount > r.limits.MaxFoldersPerUser {
			return ErrFolderCountExceeded
		}
		var targetItemCount int
		if err := tx.QueryRow(ctx, `
			SELECT (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
			     + (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
			ownerID, *restoreParent).Scan(&targetItemCount); err != nil {
			return err
		}
		if targetItemCount >= r.limits.MaxItemsPerFolder {
			return ErrItemsLimitExceeded
		}
		restoredName, err := r.nextAvailableName(ctx, tx, ownerID, *restoreParent, originalName)
		if err != nil {
			return err
		}
		normalizedName := NormalizeName(restoredName)
		_, err = tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, 0 AS distance
				FROM folders
				WHERE id = $1 AND owner_id = $2 AND deleted_batch_id = $3
				UNION ALL
				SELECT child.id, subtree.distance + 1
				FROM folders child
				JOIN subtree ON child.parent_id = subtree.id
				WHERE child.owner_id = $2 AND child.deleted_batch_id = $3
			)
			UPDATE folders
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    original_parent_id = NULL, original_name = NULL,
			    parent_id = CASE WHEN folders.id = $1 THEN $4 ELSE folders.parent_id END,
			    depth = $5 + subtree.distance,
			    name = CASE WHEN folders.id = $1 THEN $6 ELSE folders.name END,
			    name_normalized = CASE WHEN folders.id = $1 THEN $7 ELSE folders.name_normalized END,
			    version = folders.version + 1, updated_at = now()
			FROM subtree
			WHERE folders.id = subtree.id`,
			rootItemID, ownerID, batchID, restoreParent, parentDepth+1, restoredName, normalizedName)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    original_folder_id = NULL, version = version + 1, updated_at = now()
			WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID)
	} else {
		var targetItemCount int
		if err := tx.QueryRow(ctx, `
			SELECT (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
			     + (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
			ownerID, *restoreParent).Scan(&targetItemCount); err != nil {
			return err
		}
		if targetItemCount >= r.limits.MaxItemsPerFolder {
			return ErrItemsLimitExceeded
		}
		_, err = tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    folder_id = $3, original_folder_id = NULL,
			    version = version + 1, updated_at = now()
			WHERE id = $1 AND owner_id = $2 AND deleted_batch_id = $4`,
			rootItemID, ownerID, restoreParent, batchID)
	}
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE trash_batches
		SET status = 'restored'
		WHERE id = $1 AND owner_id = $2`, batchID, ownerID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) BatchMove(
	ctx context.Context,
	ownerID uuid.UUID,
	items []BatchItem,
	targetFolderID *uuid.UUID,
	idempotencyKeys ...string,
) error {
	if targetFolderID == nil || len(items) == 0 || len(items) > r.limits.MaxBatchSize {
		return ErrInvalidInput
	}
	idempotencyKey := ""
	if len(idempotencyKeys) > 0 {
		idempotencyKey = idempotencyKeys[0]
	}
	if len(idempotencyKey) > config.MaxFolderIdempotencyKeyLength {
		return ErrInvalidInput
	}
	idempotencyHash := batchMoveRequestHash(items, *targetFolderID)
	seenItems := make(map[string]struct{}, len(items))
	for _, item := range items {
		if item.ID == uuid.Nil || (item.Type != "folder" && item.Type != "media") || item.Version < 0 {
			return ErrInvalidInput
		}
		itemKey := item.Type + ":" + item.ID.String()
		if _, exists := seenItems[itemKey]; exists {
			return ErrInvalidInput
		}
		seenItems[itemKey] = struct{}{}
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var targetDepth int
	err = tx.QueryRow(ctx, `
		SELECT depth FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
		FOR UPDATE`,
		*targetFolderID, ownerID).Scan(&targetDepth)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	alreadyAtTarget := make(map[string]bool, len(items))
	matchedIdempotencyItems := 0
	for _, item := range items {
		if item.Type == "folder" {
			var itemDepth int
			var itemVersion int
			var itemParentID *uuid.UUID
			var itemIsRoot bool
			var currentIdempotencyKey *string
			var currentIdempotencyHash *string
			err := tx.QueryRow(ctx, `
				SELECT depth, version, parent_id, is_root, move_idempotency_key, move_idempotency_hash FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(
				&itemDepth, &itemVersion, &itemParentID, &itemIsRoot,
				&currentIdempotencyKey, &currentIdempotencyHash,
			)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if itemIsRoot || item.ID == *targetFolderID {
				return ErrInvalidInput
			}
			isIdempotencyReplay := idempotencyKey != "" &&
				currentIdempotencyKey != nil && *currentIdempotencyKey == idempotencyKey
			if isIdempotencyReplay {
				matchedIdempotencyItems++
				if currentIdempotencyHash == nil || *currentIdempotencyHash != idempotencyHash {
					return ErrConflict
				}
			} else if item.Version != 0 && item.Version != itemVersion {
				return ErrConflict
			}
			alreadyAtTarget[item.Type+":"+item.ID.String()] =
				isIdempotencyReplay || itemParentID != nil && *itemParentID == *targetFolderID
			var deepestDescendantDepth int
			if err := tx.QueryRow(ctx, `
				WITH RECURSIVE subtree AS (
					SELECT id, depth FROM folders WHERE id = $1 AND owner_id = $2
					UNION ALL
					SELECT child.id, child.depth
					FROM folders child JOIN subtree ancestor ON child.parent_id = ancestor.id
					WHERE child.owner_id = $2 AND child.trashed_at IS NULL
				)
				SELECT COALESCE(MAX(depth), $3) FROM subtree`,
				item.ID, ownerID, itemDepth).Scan(&deepestDescendantDepth); err != nil {
				return err
			}
			if targetDepth+1+deepestDescendantDepth-itemDepth > r.limits.MaxDepth {
				return ErrDepthExceeded
			}
		} else {
			var itemParentID *uuid.UUID
			var itemVersion int
			var currentIdempotencyKey *string
			var currentIdempotencyHash *string
			err := tx.QueryRow(ctx, `
				SELECT folder_id, version, move_idempotency_key, move_idempotency_hash FROM video
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(
				&itemParentID, &itemVersion, &currentIdempotencyKey, &currentIdempotencyHash,
			)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			isIdempotencyReplay := idempotencyKey != "" &&
				currentIdempotencyKey != nil && *currentIdempotencyKey == idempotencyKey
			if isIdempotencyReplay {
				matchedIdempotencyItems++
				if currentIdempotencyHash == nil || *currentIdempotencyHash != idempotencyHash {
					return ErrConflict
				}
			} else if item.Version != 0 && item.Version != itemVersion {
				return ErrConflict
			}
			alreadyAtTarget[item.Type+":"+item.ID.String()] =
				isIdempotencyReplay || itemParentID != nil && *itemParentID == *targetFolderID
		}
	}
	if matchedIdempotencyItems > 0 && matchedIdempotencyItems != len(items) {
		return ErrConflict
	}

	var targetItemCount int
	if err := tx.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
			+ (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
		ownerID, targetFolderID).Scan(&targetItemCount); err != nil {
		return err
	}
	for _, item := range items {
		if !alreadyAtTarget[item.Type+":"+item.ID.String()] {
			targetItemCount++
		}
	}
	if targetItemCount > r.limits.MaxItemsPerFolder {
		return ErrItemsLimitExceeded
	}

	for _, item := range items {
		if alreadyAtTarget[item.Type+":"+item.ID.String()] {
			if matchedIdempotencyItems == 0 {
				if item.Type == "folder" {
					if _, err := tx.Exec(ctx, `
						UPDATE folders SET move_idempotency_key = $3, move_idempotency_hash = $4
						WHERE id = $1 AND owner_id = $2`,
						item.ID, ownerID, idempotencyValue(idempotencyKey, idempotencyKey),
						idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
						return err
					}
				} else if _, err := tx.Exec(ctx, `
					UPDATE video SET move_idempotency_key = $3, move_idempotency_hash = $4
					WHERE id = $1 AND owner_id = $2`,
					item.ID, ownerID, idempotencyValue(idempotencyKey, idempotencyKey),
					idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
					return err
				}
			}
			continue
		}
		if item.Type == "folder" {
			current := targetFolderID
			for current != nil {
				var parent *uuid.UUID
				err := tx.QueryRow(ctx, `
					SELECT parent_id FROM folders
					WHERE id = $1 AND owner_id = $2`,
					current, ownerID).Scan(&parent)
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrNotFound
				}
				if err != nil {
					return err
				}
				if parent != nil && *parent == item.ID {
					return ErrInvalidInput
				}
				current = parent
			}
			var itemName string
			if err := tx.QueryRow(ctx, `
				SELECT name FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(&itemName); err != nil {
				return err
			}
			finalName, err := r.nextAvailableName(ctx, tx, ownerID, *targetFolderID, itemName)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
				UPDATE folders
				SET parent_id = $3, depth = $4, name = $5,
				    name_normalized = $6, version = version + 1, updated_at = now(),
				    move_idempotency_key = $7, move_idempotency_hash = $8
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID, targetFolderID, targetDepth+1,
				finalName, NormalizeName(finalName), idempotencyValue(idempotencyKey, idempotencyKey),
				idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
				WITH RECURSIVE subtree AS (
					SELECT id, $3::integer AS relative_depth
					FROM folders WHERE id = $1 AND owner_id = $2
					UNION ALL
					SELECT child.id, subtree.relative_depth + 1
					FROM folders child
					JOIN subtree ON child.parent_id = subtree.id
					WHERE child.owner_id = $2 AND child.trashed_at IS NULL
				)
				UPDATE folders
				SET depth = $4 + subtree.relative_depth
				FROM subtree
				WHERE folders.id = subtree.id AND folders.owner_id = $2`,
				item.ID, ownerID, 0, targetDepth+1); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				UPDATE video
				SET folder_id = $3, version = version + 1, updated_at = now(),
				    move_idempotency_key = $4, move_idempotency_hash = $5
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID, targetFolderID,
				idempotencyValue(idempotencyKey, idempotencyKey),
				idempotencyValue(idempotencyKey, idempotencyHash)); err != nil {
				return err
			}
		}
	}
	return tx.Commit(ctx)
}

func (r *Repository) BatchTrash(ctx context.Context, ownerID uuid.UUID, items []BatchItem) ([]BatchTrashResult, error) {
	if len(items) == 0 || len(items) > r.limits.MaxBatchSize {
		return nil, ErrInvalidInput
	}
	seenItems := make(map[string]struct{}, len(items))
	for _, item := range items {
		if item.ID == uuid.Nil || (item.Type != "folder" && item.Type != "media") || item.Version < 0 {
			return nil, ErrInvalidInput
		}
		itemKey := item.Type + ":" + item.ID.String()
		if _, exists := seenItems[itemKey]; exists {
			return nil, ErrInvalidInput
		}
		seenItems[itemKey] = struct{}{}
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	for _, item := range items {
		if item.Type == "folder" {
			var isRoot bool
			var version int
			err := tx.QueryRow(ctx, `
				SELECT is_root, version FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(&isRoot, &version)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrNotFound
			}
			if err != nil {
				return nil, err
			}
			if item.Version != 0 && item.Version != version {
				return nil, ErrConflict
			}
			if isRoot {
				return nil, ErrInvalidInput
			}
		} else {
			var version int
			err := tx.QueryRow(ctx, `
				SELECT version FROM video
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
				FOR UPDATE`, item.ID, ownerID).Scan(&version)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrNotFound
			}
			if err != nil {
				return nil, err
			}
			if item.Version != 0 && item.Version != version {
				return nil, ErrConflict
			}
		}
	}

	results := make([]BatchTrashResult, 0, len(items))
	for _, item := range items {
		result, err := r.trashItemInTransaction(ctx, tx, ownerID, item.ID, item.Type)
		if err != nil {
			return nil, err
		}
		results = append(results, result)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return results, nil
}

func (r *Repository) GetPurgeVideoKeys(ctx context.Context, ownerID uuid.UUID, batchID *uuid.UUID) ([]string, error) {
	query := `
		SELECT COALESCE(original_key, '') AS original_key
		FROM video
		WHERE owner_id = $1 AND trashed_at IS NOT NULL
		  AND ($2::uuid IS NULL OR deleted_batch_id = $2)
		UNION ALL
		SELECT COALESCE(playback_key, '') FROM video
		WHERE owner_id = $1 AND trashed_at IS NOT NULL
		  AND ($2::uuid IS NULL OR deleted_batch_id = $2)
		UNION ALL
		SELECT COALESCE(thumbnail_key, '') FROM video
		WHERE owner_id = $1 AND trashed_at IS NOT NULL
		  AND ($2::uuid IS NULL OR deleted_batch_id = $2)`
	rows, err := r.db.Query(ctx, query, ownerID, batchID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	keys := make([]string, 0)
	seen := make(map[string]bool)
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, err
		}
		if key != "" && !seen[key] {
			seen[key] = true
			keys = append(keys, key)
		}
	}
	return keys, rows.Err()
}

func (r *Repository) CountActiveTrashItems(ctx context.Context, ownerID uuid.UUID) (int, error) {
	var itemCount int
	err := r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(item_count), 0)
		FROM trash_batches
		WHERE owner_id = $1 AND status = 'active'`, ownerID).Scan(&itemCount)
	if err != nil {
		return 0, fmt.Errorf("count active trash items: %w", err)
	}
	return itemCount, nil
}

func (r *Repository) CountActiveTrashBatchItems(ctx context.Context, ownerID, batchID uuid.UUID) (int, error) {
	var itemCount int
	err := r.db.QueryRow(ctx, `
		SELECT item_count
		FROM trash_batches
		WHERE id = $1 AND owner_id = $2 AND status = 'active'`,
		batchID, ownerID).Scan(&itemCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("count active trash batch items: %w", err)
	}
	return itemCount, nil
}

func (r *Repository) ClaimExpiredTrashBatches(ctx context.Context) ([]TrashBatch, error) {
	rows, err := r.db.Query(ctx, `
		WITH expired_batches AS (
			SELECT id FROM trash_batches
			WHERE status = 'purging' OR (status = 'active' AND purge_after <= now())
			ORDER BY purge_after, id
			LIMIT $1
			FOR UPDATE SKIP LOCKED
		)
		UPDATE trash_batches
		SET status = 'purging'
		FROM expired_batches
		WHERE trash_batches.id = expired_batches.id
		RETURNING trash_batches.id, trash_batches.owner_id`, config.TrashPurgeBatchSize)
	if err != nil {
		return nil, fmt.Errorf("claim expired trash batches: %w", err)
	}
	defer rows.Close()
	batches := make([]TrashBatch, 0)
	for rows.Next() {
		var batch TrashBatch
		if err := rows.Scan(&batch.ID, &batch.OwnerID); err != nil {
			return nil, fmt.Errorf("scan claimed trash batch: %w", err)
		}
		batches = append(batches, batch)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate claimed trash batches: %w", err)
	}
	return batches, nil
}

func (r *Repository) ClaimTrashBatchForPurge(ctx context.Context, ownerID, batchID uuid.UUID) error {
	result, err := r.db.Exec(ctx, `
		UPDATE trash_batches
		SET status = 'purging'
		WHERE id = $1 AND owner_id = $2 AND status = 'active'`, batchID, ownerID)
	if err != nil {
		return fmt.Errorf("claim trash batch for purge: %w", err)
	}
	if result.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *Repository) ClaimAllTrashForPurge(ctx context.Context, ownerID uuid.UUID) error {
	if _, err := r.db.Exec(ctx, `
		UPDATE trash_batches
		SET status = 'purging'
		WHERE owner_id = $1 AND status = 'active'`, ownerID); err != nil {
		return fmt.Errorf("claim trash for purge: %w", err)
	}
	return nil
}

func (r *Repository) PurgeAll(ctx context.Context, ownerID uuid.UUID) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `
		DELETE FROM video
		WHERE owner_id = $1 AND deleted_batch_id IN (
			SELECT id FROM trash_batches WHERE owner_id = $1 AND status IN ('active', 'purging')
		)`, ownerID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM folders
		WHERE owner_id = $1 AND deleted_batch_id IN (
			SELECT id FROM trash_batches WHERE owner_id = $1 AND status IN ('active', 'purging')
		)`, ownerID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE trash_batches SET status = 'purged'
		WHERE owner_id = $1 AND status IN ('active', 'purging')`, ownerID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) PurgeBatch(ctx context.Context, ownerID, batchID uuid.UUID) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var activeBatchID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT id FROM trash_batches
		WHERE id = $1 AND owner_id = $2 AND status IN ('active', 'purging')
		FOR UPDATE`, batchID, ownerID).Scan(&activeBatchID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock trash batch for purge: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM video WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID); err != nil {
		return fmt.Errorf("delete trashed media: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID); err != nil {
		return fmt.Errorf("delete trashed folders: %w", err)
	}
	_, err = tx.Exec(ctx, `
		UPDATE trash_batches SET status = 'purged'
		WHERE id = $1 AND owner_id = $2 AND status IN ('active', 'purging')`, batchID, ownerID)
	if err != nil {
		return fmt.Errorf("mark trash batch purged: %w", err)
	}
	return tx.Commit(ctx)
}
