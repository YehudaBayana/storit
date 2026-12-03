package folders

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")
var ErrInvalidInput = errors.New("invalid input")

const folderColumns = `id, owner_id, parent_id, name, name_normalized, is_root, depth, version, trashed_at, deleted_batch_id, original_parent_id, original_name, created_at, updated_at`

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

func NormalizeName(name string) string {
	trimmed := strings.TrimSpace(name)
	return strings.ToLower(trimmed)
}

func (r *Repository) nextAvailableName(ctx context.Context, ownerID, parentID uuid.UUID, name string) string {
	normalizedName := NormalizeName(name)
	var count int
	if err := r.db.QueryRow(ctx, `
		SELECT COUNT(*) FROM folders
		WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL
		  AND name_normalized = $3`, ownerID, parentID, normalizedName).Scan(&count); err != nil {
		return name
	}
	if count == 0 {
		return name
	}
	for suffix := 2; suffix < 10000; suffix++ {
		candidate := fmt.Sprintf("%s (%d)", name, suffix)
		var exists bool
		if err := r.db.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM folders
				WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL
				  AND name_normalized = $3
			)`, ownerID, parentID, NormalizeName(candidate)).Scan(&exists); err != nil {
			return candidate
		}
		if !exists {
			return candidate
		}
	}
	return name
}

func ValidateFolderName(name string) error {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || trimmed == "." || trimmed == ".." {
		return ErrInvalidInput
	}
	if strings.Contains(trimmed, "/") || strings.Contains(trimmed, "\\") {
		return ErrInvalidInput
	}
	// Check rune length max 255
	if len([]rune(trimmed)) > 255 {
		return ErrInvalidInput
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
		return f, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, fmt.Errorf("get root folder: %w", err)
	}

	rootID := uuid.New()
	err = r.db.QueryRow(ctx, `
		INSERT INTO folders (id, owner_id, parent_id, name, name_normalized, is_root, depth, version)
		VALUES ($1, $2, NULL, 'My Library', 'my library', true, 0, 1)
		RETURNING `+folderColumns, rootID, ownerID).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if err != nil {
		return Folder{}, fmt.Errorf("create root folder: %w", err)
	}
	return f, nil
}

func (r *Repository) Create(ctx context.Context, ownerID uuid.UUID, parentID *uuid.UUID, name string) (Folder, error) {
	if err := ValidateFolderName(name); err != nil {
		return Folder{}, err
	}
	name = strings.TrimSpace(name)
	// Verify parent folder exists and is owned by same user and depth <= 19
	var parentDepth int
	err := r.db.QueryRow(ctx, `
		SELECT depth FROM folders WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, parentID, ownerID).Scan(&parentDepth)
	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrNotFound
	}
	if err != nil {
		return Folder{}, fmt.Errorf("verify parent folder: %w", err)
	}

	if parentDepth >= 20 {
		return Folder{}, ErrInvalidInput
	}
	if name == "Untitled Folder" {
		name = r.nextAvailableName(ctx, ownerID, *parentID, name)
	}
	nameNormalized := NormalizeName(name)

	id := uuid.New()
	var f Folder
	err = r.db.QueryRow(ctx, `
		INSERT INTO folders (id, owner_id, parent_id, name, name_normalized, is_root, depth, version)
		VALUES ($1, $2, $3, $4, $5, false, $6, 1)
		RETURNING `+folderColumns, id, ownerID, parentID, name, nameNormalized, parentDepth+1).Scan(
		&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
	)
	if err != nil {
		if strings.Contains(err.Error(), "violates unique constraint") {
			return Folder{}, ErrConflict
		}
		return Folder{}, fmt.Errorf("insert folder: %w", err)
	}
	return f, nil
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

func (r *Repository) ListContents(ctx context.Context, ownerID uuid.UUID, folderID uuid.UUID) ([]LibraryItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, 'folder' AS item_type, '' AS media_type, name, parent_id AS folder_id, version, 'ready' AS status, created_at, updated_at
		FROM folders
		WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL
		UNION ALL
		SELECT id, 'media' AS item_type, item_type AS media_type, title AS name, folder_id, version, status, created_at, updated_at
		FROM video
		WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL
		ORDER BY item_type DESC, name ASC`, ownerID, folderID)
	if err != nil {
		return nil, fmt.Errorf("list folder contents: %w", err)
	}
	defer rows.Close()

	var items []LibraryItem
	for rows.Next() {
		var item LibraryItem
		var parentFolderID *uuid.UUID
		err := rows.Scan(&item.ID, &item.ItemType, &item.MediaType, &item.Name, &parentFolderID, &item.Version, &item.Status, &item.CreatedAt, &item.UpdatedAt)
		if err != nil {
			return nil, fmt.Errorf("scan library item: %w", err)
		}
		item.FolderID = parentFolderID
		items = append(items, item)
	}
	return items, nil
}

func (r *Repository) ListTree(ctx context.Context, ownerID, rootID uuid.UUID, depth int) ([]TreeNode, error) {
	if depth < 1 {
		depth = 1
	}
	if depth > 20 {
		depth = 20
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
		        WHERE child.parent_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL),
		       EXISTS (
		        SELECT 1 FROM folders child
		        WHERE child.parent_id = tree.id AND child.owner_id = $2 AND child.trashed_at IS NULL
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
	pattern := "%" + strings.ToLower(query) + "%"
	rows, err := r.db.Query(ctx, `
		SELECT id, 'folder' AS item_type, '' AS media_type, name, parent_id AS folder_id, version, 'ready' AS status, created_at, updated_at
		FROM folders
		WHERE owner_id = $1 AND trashed_at IS NULL
		  AND LOWER(name) LIKE $2
		  AND ($3::uuid IS NULL OR parent_id = $3)
		UNION ALL
		SELECT id, 'media' AS item_type, item_type AS media_type, title AS name, folder_id, version, status, created_at, updated_at
		FROM video
		WHERE owner_id = $1 AND trashed_at IS NULL
		  AND LOWER(title) LIKE $2
		  AND ($3::uuid IS NULL OR folder_id = $3)
		ORDER BY name ASC
		LIMIT 500`,
		ownerID, pattern, folderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]LibraryItem, 0)
	for rows.Next() {
		var item LibraryItem
		if err := rows.Scan(&item.ID, &item.ItemType, &item.MediaType, &item.Name, &item.FolderID, &item.Version, &item.Status, &item.CreatedAt, &item.UpdatedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *Repository) UpdateFolder(ctx context.Context, ownerID, folderID uuid.UUID, name string, version int) (Folder, error) {
	if err := ValidateFolderName(name); err != nil {
		return Folder{}, err
	}
	nameNormalized := NormalizeName(name)

	var f Folder
	var err error
	if version != 0 {
		err = r.db.QueryRow(ctx, `
			UPDATE folders
			SET name = $3, name_normalized = $4, version = version + 1, updated_at = now()
			WHERE id = $1 AND owner_id = $2 AND version = $5 AND trashed_at IS NULL AND is_root = false
			RETURNING `+folderColumns, folderID, ownerID, name, nameNormalized, version).Scan(
			&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
		)
	} else {
		err = r.db.QueryRow(ctx, `
			UPDATE folders
			SET name = $3, name_normalized = $4, version = version + 1, updated_at = now()
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL AND is_root = false
			RETURNING `+folderColumns, folderID, ownerID, name, nameNormalized).Scan(
			&f.ID, &f.OwnerID, &f.ParentID, &f.Name, &f.NameNormalized, &f.IsRoot, &f.Depth, &f.Version, &f.TrashedAt, &f.DeletedBatchID, &f.OriginalParentID, &f.OriginalName, &f.CreatedAt, &f.UpdatedAt,
		)
	}

	if errors.Is(err, pgx.ErrNoRows) {
		return Folder{}, ErrConflict
	}
	if err != nil {
		if strings.Contains(err.Error(), "violates unique constraint") {
			return Folder{}, ErrConflict
		}
		return Folder{}, fmt.Errorf("update folder: %w", err)
	}
	return f, nil
}

func (r *Repository) MoveItem(ctx context.Context, ownerID uuid.UUID, itemID uuid.UUID, itemType string, targetFolderID *uuid.UUID, version int) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Verify target folder exists and is owned by same user
	var targetDepth int
	err = tx.QueryRow(ctx, `
		SELECT depth FROM folders WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, targetFolderID, ownerID).Scan(&targetDepth)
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
		if err := tx.QueryRow(ctx, `
			SELECT depth, name FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID).Scan(&itemDepth, &itemName); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		// Check ancestry loop
		current := targetFolderID
		for current != nil {
			var parent *uuid.UUID
			err := tx.QueryRow(ctx, `SELECT parent_id FROM folders WHERE id = $1 AND owner_id = $2`, current, ownerID).Scan(&parent)
			if err != nil {
				break
			}
			if parent != nil && *parent == itemID {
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
		if targetDepth+1+subtreeExtraDepth > 20 {
			return ErrInvalidInput
		}
		var targetItemCount int
		if err := tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND parent_id = $2 AND trashed_at IS NULL)
				+ (SELECT COUNT(*) FROM video WHERE owner_id = $1 AND folder_id = $2 AND trashed_at IS NULL)`,
			ownerID, targetFolderID).Scan(&targetItemCount); err != nil {
			return err
		}
		if targetItemCount >= 10000 {
			return ErrInvalidInput
		}

		var currentVersion int
		err = tx.QueryRow(ctx, `SELECT version FROM folders WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, itemID, ownerID).Scan(&currentVersion)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if version != 0 && currentVersion != version {
			return ErrConflict
		}

		finalName := r.nextAvailableName(ctx, ownerID, *targetFolderID, itemName)
		finalNameNormalized := NormalizeName(finalName)

		_, err = tx.Exec(ctx, `
			UPDATE folders
			SET parent_id = $3, depth = $4, name = $5, name_normalized = $6, version = version + 1, updated_at = now()
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID, targetFolderID, targetDepth+1, finalName, finalNameNormalized)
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
		var currentVersion int
		err = tx.QueryRow(ctx, `SELECT version FROM video WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, itemID, ownerID).Scan(&currentVersion)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if version != 0 && currentVersion != version {
			return ErrConflict
		}

		_, err = tx.Exec(ctx, `
			UPDATE video
			SET folder_id = $3, version = version + 1, updated_at = now()
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, itemID, ownerID, targetFolderID)
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *Repository) TrashItem(ctx context.Context, ownerID uuid.UUID, itemID uuid.UUID, itemType string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	now := time.Now()
	batchID := uuid.New()

	var originalParent *uuid.UUID
	var rootName string
	itemCount := 1

	if itemType == "folder" {
		var isRoot bool
		err = tx.QueryRow(ctx, `SELECT parent_id, is_root, name FROM folders WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, itemID, ownerID).Scan(&originalParent, &isRoot, &rootName)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if isRoot {
			return ErrInvalidInput // Cannot trash root folder
		}

		// Mark the entire folder subtree as trashed with one batch ID.
		_, err = tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, parent_id, name
				FROM folders
				WHERE id = $1 AND owner_id = $2
				UNION ALL
				SELECT child.id, child.parent_id, child.name
				FROM folders child
				JOIN subtree parent ON child.parent_id = parent.id
				WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			)
			UPDATE folders
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_parent_id = folders.parent_id, original_name = folders.name,
			    updated_at = now()
			FROM subtree
			WHERE folders.id = subtree.id AND folders.owner_id = $2`,
			itemID, ownerID, now, batchID)
		if err != nil {
			return err
		}
	} else {
		err = tx.QueryRow(ctx, `SELECT folder_id, title FROM video WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`, itemID, ownerID).Scan(&originalParent, &rootName)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = $3, deleted_batch_id = $4, original_folder_id = folder_id, updated_at = now()
			WHERE id = $1 AND owner_id = $2`, itemID, ownerID, now, batchID)
		if err != nil {
			return err
		}
	}

	if itemType == "folder" {
		if err := tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2)
				+ (SELECT COUNT(*) FROM video WHERE deleted_batch_id = $1 AND owner_id = $2)`,
			batchID, ownerID).Scan(&itemCount); err != nil {
			return err
		}
	}

	// Create trash batch record
	_, err = tx.Exec(ctx, `
		INSERT INTO trash_batches (id, owner_id, root_item_type, root_item_id, original_parent_id, original_path_snapshot, item_count, deleted_at, purge_after, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')`,
		batchID, ownerID, itemType, itemID, originalParent, rootName, itemCount, now, now.Add(30*24*time.Hour),
	)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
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
		WHERE id = $1 AND owner_id = $2 AND status = 'active'`,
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
		root, err := r.GetOrCreateRoot(ctx, ownerID)
		if err != nil {
			return err
		}
		restoreParent = &root.ID
	}

	if rootItemType == "folder" {
		_, err = tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id, parent_id, depth, 0 AS distance
				FROM folders
				WHERE id = $1 AND owner_id = $2 AND deleted_batch_id = $3
				UNION ALL
				SELECT child.id, child.parent_id, child.depth, subtree.distance + 1
				FROM folders child
				JOIN subtree ON child.parent_id = subtree.id
				WHERE child.owner_id = $2 AND child.deleted_batch_id = $3
			)
			UPDATE folders
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    original_parent_id = NULL, original_name = NULL,
			    parent_id = CASE WHEN folders.id = $1 THEN $4 ELSE folders.parent_id END,
			    updated_at = now()
			FROM subtree
			WHERE folders.id = subtree.id`, rootItemID, ownerID, batchID, restoreParent)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    original_folder_id = NULL, updated_at = now()
			WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID)
	} else {
		_, err = tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = NULL, deleted_batch_id = NULL,
			    folder_id = $3, original_folder_id = NULL, updated_at = now()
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

func (r *Repository) BatchMove(ctx context.Context, ownerID uuid.UUID, items []BatchItem, targetFolderID *uuid.UUID) error {
	if targetFolderID == nil {
		return ErrInvalidInput
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var targetDepth int
	err = tx.QueryRow(ctx, `
		SELECT depth FROM folders
		WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
		*targetFolderID, ownerID).Scan(&targetDepth)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	for _, item := range items {
		if item.Type == "folder" {
			var itemDepth int
			var itemVersion int
			err := tx.QueryRow(ctx, `
				SELECT depth, version FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(&itemDepth, &itemVersion)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if item.Version != 0 && item.Version != itemVersion {
				return ErrConflict
			}
			if item.ID == *targetFolderID {
				return ErrInvalidInput
			}
		} else {
			var itemVersion int
			err := tx.QueryRow(ctx, `
				SELECT version FROM video
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(&itemVersion)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if item.Version != 0 && item.Version != itemVersion {
				return ErrConflict
			}
		}
	}

	for _, item := range items {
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
			finalName := r.nextAvailableName(ctx, ownerID, *targetFolderID, itemName)
			if _, err := tx.Exec(ctx, `
				UPDATE folders
				SET parent_id = $3, depth = $4, name = $5,
				    name_normalized = $6, version = version + 1, updated_at = now()
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID, targetFolderID, targetDepth+1,
				finalName, NormalizeName(finalName)); err != nil {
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
				SET folder_id = $3, version = version + 1, updated_at = now()
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID, targetFolderID); err != nil {
				return err
			}
		}
	}
	return tx.Commit(ctx)
}

func (r *Repository) BatchTrash(ctx context.Context, ownerID uuid.UUID, items []BatchItem) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for _, item := range items {
		if item.Type == "folder" {
			var isRoot bool
			err := tx.QueryRow(ctx, `
				SELECT is_root FROM folders
				WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
				item.ID, ownerID).Scan(&isRoot)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if isRoot {
				return ErrInvalidInput
			}
		} else {
			var exists bool
			err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM video
					WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL
				)`, item.ID, ownerID).Scan(&exists)
			if err != nil {
				return err
			}
			if !exists {
				return ErrNotFound
			}
		}
	}

	for _, item := range items {
		if err := r.trashItemInTransaction(ctx, tx, ownerID, item.ID, item.Type); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (r *Repository) trashItemInTransaction(ctx context.Context, tx pgx.Tx, ownerID, itemID uuid.UUID, itemType string) error {
	now := time.Now()
	batchID := uuid.New()
	var originalParent *uuid.UUID
	var rootName string
	itemCount := 1

	if itemType == "folder" {
		if err := tx.QueryRow(ctx, `
			SELECT parent_id, name FROM folders
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID).Scan(&originalParent, &rootName); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			WITH RECURSIVE subtree AS (
				SELECT id FROM folders WHERE id = $1 AND owner_id = $2
				UNION ALL
				SELECT child.id FROM folders child
				JOIN subtree parent ON child.parent_id = parent.id
				WHERE child.owner_id = $2 AND child.trashed_at IS NULL
			)
			UPDATE folders
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_parent_id = parent_id, original_name = name, updated_at = now()
			FROM subtree
			WHERE folders.id = subtree.id`,
			itemID, ownerID, now, batchID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2)
				+ (SELECT COUNT(*) FROM video WHERE deleted_batch_id = $1 AND owner_id = $2)`,
			batchID, ownerID).Scan(&itemCount); err != nil {
			return err
		}
	} else {
		if err := tx.QueryRow(ctx, `
			SELECT folder_id, title FROM video
			WHERE id = $1 AND owner_id = $2 AND trashed_at IS NULL`,
			itemID, ownerID).Scan(&originalParent, &rootName); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE video
			SET trashed_at = $3, deleted_batch_id = $4,
			    original_folder_id = folder_id, updated_at = now()
			WHERE id = $1 AND owner_id = $2`,
			itemID, ownerID, now, batchID); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO trash_batches (
			id, owner_id, root_item_type, root_item_id, original_parent_id,
			original_path_snapshot, item_count, deleted_at, purge_after, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')`,
		batchID, ownerID, itemType, itemID, originalParent, rootName,
		itemCount, now, now.Add(30*24*time.Hour))
	return err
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

func (r *Repository) PurgeAll(ctx context.Context, ownerID uuid.UUID) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `
		DELETE FROM video
		WHERE owner_id = $1 AND deleted_batch_id IN (
			SELECT id FROM trash_batches WHERE owner_id = $1 AND status = 'active'
		)`, ownerID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM folders
		WHERE owner_id = $1 AND deleted_batch_id IN (
			SELECT id FROM trash_batches WHERE owner_id = $1 AND status = 'active'
		)`, ownerID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE trash_batches SET status = 'purged'
		WHERE owner_id = $1 AND status = 'active'`, ownerID); err != nil {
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

	result, err := tx.Exec(ctx, `DELETE FROM video WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `DELETE FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2`, batchID, ownerID)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM folders WHERE deleted_batch_id = $1 AND owner_id = $2
			)`, batchID, ownerID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			_, err = tx.Exec(ctx, `UPDATE trash_batches SET status = 'purged' WHERE id = $1 AND owner_id = $2`, batchID, ownerID)
			if err == nil {
				return tx.Commit(ctx)
			}
			return err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE trash_batches SET status = 'purged' WHERE id = $1 AND owner_id = $2`, batchID, ownerID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
