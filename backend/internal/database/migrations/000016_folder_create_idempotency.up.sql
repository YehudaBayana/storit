ALTER TABLE folders
    ADD COLUMN idempotency_key TEXT,
    ADD COLUMN idempotency_hash TEXT;

CREATE UNIQUE INDEX idx_folders_owner_idempotency_key
    ON folders (owner_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
