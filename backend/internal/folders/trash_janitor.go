package folders

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"backend/internal/config"
	"backend/internal/storage"
)

var errMediaStorageUnavailable = errors.New("media storage is unavailable")

func StartTrashJanitor(ctx context.Context, repository *Repository, store storage.Storage) {
	go func() {
		purgeExpiredTrash(ctx, repository, store)
		ticker := time.NewTicker(config.TrashPurgeInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				purgeExpiredTrash(ctx, repository, store)
			}
		}
	}()
}

func purgeExpiredTrash(ctx context.Context, repository *Repository, store storage.Storage) {
	for {
		batches, err := repository.ClaimExpiredTrashBatches(ctx)
		if err != nil {
			slog.Error("Failed to claim expired trash batches", "error", err)
			return
		}
		if len(batches) == 0 {
			return
		}
		for _, batch := range batches {
			videoKeys, err := repository.GetPurgeVideoKeys(ctx, batch.OwnerID, &batch.ID)
			if err == nil {
				err = deleteTrashMediaAssets(ctx, store, videoKeys)
			}
			if err == nil {
				err = repository.PurgeBatch(ctx, batch.OwnerID, batch.ID)
			}
			if err != nil {
				slog.Error(
					"Failed to purge expired trash batch",
					"error", err,
					"owner_id", batch.OwnerID,
					"batch_id", batch.ID,
				)
				return
			}
		}
	}
}

func deleteTrashMediaAssets(ctx context.Context, store storage.Storage, keys []string) error {
	if len(keys) == 0 {
		return nil
	}
	if store == nil {
		return errMediaStorageUnavailable
	}
	for _, key := range keys {
		if key != "" {
			if err := store.Delete(ctx, key); err != nil {
				return err
			}
		}
	}
	return nil
}
