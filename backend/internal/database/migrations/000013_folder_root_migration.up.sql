-- Create one system root folder for every existing user.
INSERT INTO folders (id, owner_id, parent_id, name, name_normalized, is_root, depth, version)
SELECT gen_random_uuid(), users.id, NULL, 'My Library', 'my library', true, 0, 1
FROM users
WHERE NOT EXISTS (
    SELECT 1
    FROM folders
    WHERE folders.owner_id = users.id
      AND folders.is_root = true
      AND folders.trashed_at IS NULL
);

-- Existing root folders created by earlier builds are renamed to the system name.
UPDATE folders
SET name = 'My Library', name_normalized = 'my library', parent_id = NULL, depth = 0
WHERE is_root = true AND trashed_at IS NULL;

-- Keep exactly one root per owner when older builds created duplicates.
WITH ranked_roots AS (
    SELECT id,
           ROW_NUMBER() OVER (
               PARTITION BY owner_id
               ORDER BY created_at, id
           ) AS root_rank
    FROM folders
    WHERE is_root = true AND trashed_at IS NULL
)
UPDATE folders
SET is_root = false
FROM ranked_roots
WHERE folders.id = ranked_roots.id
  AND ranked_roots.root_rank > 1;

-- Assign all unassigned, active videos to their owner's root folder.
UPDATE video
SET folder_id = root_folder.id
FROM folders AS root_folder
WHERE video.owner_id = root_folder.owner_id
  AND root_folder.is_root = true
  AND root_folder.trashed_at IS NULL
  AND video.trashed_at IS NULL
  AND video.folder_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_one_root_per_owner
ON folders(owner_id)
WHERE is_root = true AND trashed_at IS NULL;
