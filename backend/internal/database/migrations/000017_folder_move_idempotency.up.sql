ALTER TABLE folders
    ADD COLUMN move_idempotency_key TEXT,
    ADD COLUMN move_idempotency_hash TEXT;

ALTER TABLE video
    ADD COLUMN move_idempotency_key TEXT,
    ADD COLUMN move_idempotency_hash TEXT;
