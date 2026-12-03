ALTER TABLE video
    DROP COLUMN move_idempotency_hash,
    DROP COLUMN move_idempotency_key;

ALTER TABLE folders
    DROP COLUMN move_idempotency_hash,
    DROP COLUMN move_idempotency_key;
