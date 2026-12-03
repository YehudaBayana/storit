ALTER TABLE folders
    ALTER COLUMN name TYPE TEXT,
    ALTER COLUMN name_normalized TYPE TEXT,
    ALTER COLUMN original_name TYPE TEXT;

CREATE UNIQUE INDEX idx_folders_id_owner
    ON folders (id, owner_id);

ALTER TABLE folders
    ADD CONSTRAINT folders_parent_owner_fkey
    FOREIGN KEY (parent_id, owner_id)
    REFERENCES folders (id, owner_id)
    ON DELETE CASCADE
    NOT VALID;

ALTER TABLE folders
    ADD CONSTRAINT folders_root_parent_depth_check
    CHECK (NOT is_root OR (parent_id IS NULL AND depth = 0))
    NOT VALID;

ALTER TABLE folders
    VALIDATE CONSTRAINT folders_root_parent_depth_check;
