DROP INDEX idx_folders_owner_idempotency_key;

ALTER TABLE folders
    DROP COLUMN idempotency_hash,
    DROP COLUMN idempotency_key;
