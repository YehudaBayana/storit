ALTER TABLE folders
    DROP CONSTRAINT IF EXISTS folders_root_parent_depth_check;

ALTER TABLE folders
    DROP CONSTRAINT IF EXISTS folders_parent_owner_fkey;

DROP INDEX IF EXISTS idx_folders_id_owner;

ALTER TABLE folders
    ALTER COLUMN name TYPE VARCHAR(255),
    ALTER COLUMN name_normalized TYPE VARCHAR(255),
    ALTER COLUMN original_name TYPE VARCHAR(255);
