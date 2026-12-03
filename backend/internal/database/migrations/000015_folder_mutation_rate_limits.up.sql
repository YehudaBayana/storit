CREATE TABLE folder_mutation_rate_limits (
    owner_id UUID NOT NULL,
    scope TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL,
    PRIMARY KEY (owner_id, scope, window_start)
);

CREATE INDEX idx_folder_mutation_rate_limits_window
    ON folder_mutation_rate_limits (window_start);
