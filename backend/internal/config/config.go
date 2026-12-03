package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"time"
)

// Config holds all environment-driven configuration for the application.
type Config struct {
	Port              string
	DatabaseURL       string
	MaxUploadBytes    int64
	FolderLimits      FolderLimits
	Env               string
	SentryDSN         string
	R2AccountID       string
	R2AccessKeyID     string
	R2SecretAccessKey string
	R2Bucket          string
	R2Endpoint        string
	UploadURLTTL      time.Duration
	PlaybackURLTTL    time.Duration
	CommitHash        string
	CommitDate        string
}

type FolderLimits struct {
	MaxNameLength        int
	MaxDepth             int
	MaxItemsPerFolder    int
	MaxFoldersPerUser    int
	MaxBatchSize         int
	MaxSelectionForBatch int
	TrashRetentionDays   int
	ContentsPageSize     int
	MaxContentsPageSize  int
}

func DefaultFolderLimits() FolderLimits {
	return FolderLimits{
		MaxNameLength:        DefaultFolderMaxNameLength,
		MaxDepth:             DefaultFolderMaxDepth,
		MaxItemsPerFolder:    DefaultFolderMaxItemsPerFolder,
		MaxFoldersPerUser:    DefaultFolderMaxFoldersPerUser,
		MaxBatchSize:         DefaultFolderMaxBatchSize,
		MaxSelectionForBatch: DefaultFolderMaxSelectionForBatch,
		TrashRetentionDays:   DefaultFolderTrashRetentionDays,
		ContentsPageSize:     DefaultFolderContentsPageSize,
		MaxContentsPageSize:  MaxFolderContentsPageSize,
	}
}

// Load reads configuration from environment variables, applying sensible defaults
// for local development.
func Load() Config {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	commitHash := os.Getenv("COMMIT_HASH")
	if commitHash == "" {
		commitHash = "local"
	}

	commitDate := os.Getenv("COMMIT_DATE")
	if commitDate == "" {
		commitDate = "development"
	}

	maxUploadBytes := DefaultMaxUploadBytes
	if value := os.Getenv("MAX_UPLOAD_BYTES"); value != "" {
		parsed, err := strconv.ParseInt(value, 10, 64)
		if err == nil && parsed > 0 {
			maxUploadBytes = parsed
		}
	}

	dbURL := os.Getenv("DB_URL")
	if dbURL == "" {
		dbURL = os.Getenv("DATABASE_URL")
	}
	if dbURL == "" {
		sslMode := os.Getenv("DB_SSLMODE")
		if sslMode == "" {
			sslMode = "disable"
		}
		dbURL = fmt.Sprintf(
			"postgres://%s:%s@%s:%s/%s?sslmode=%s",
			url.QueryEscape(os.Getenv("DB_USER")),
			url.QueryEscape(os.Getenv("DB_PASSWORD")),
			os.Getenv("DB_HOST"),
			os.Getenv("DB_PORT"),
			os.Getenv("DB_NAME"),
			sslMode,
		)
	}

	return Config{
		Port:              port,
		DatabaseURL:       dbURL,
		MaxUploadBytes:    maxUploadBytes,
		FolderLimits:      folderLimitsFromEnv(),
		Env:               os.Getenv("ENV"),
		SentryDSN:         os.Getenv("SENTRY_DSN"),
		R2AccountID:       os.Getenv("R2_ACCOUNT_ID"),
		R2AccessKeyID:     os.Getenv("R2_ACCESS_KEY_ID"),
		R2SecretAccessKey: os.Getenv("R2_SECRET_ACCESS_KEY"),
		R2Bucket:          os.Getenv("R2_BUCKET"),
		R2Endpoint:        os.Getenv("R2_ENDPOINT"),
		UploadURLTTL:      durationFromEnv("UPLOAD_URL_TTL", DefaultUploadURLTTL),
		PlaybackURLTTL:    durationFromEnv("PLAYBACK_URL_TTL", DefaultPlaybackURLTTL),
		CommitHash:        commitHash,
		CommitDate:        commitDate,
	}
}

func folderLimitsFromEnv() FolderLimits {
	limits := FolderLimits{
		MaxNameLength:        positiveIntFromEnv("FOLDER_MAX_NAME_LENGTH", DefaultFolderMaxNameLength),
		MaxDepth:             positiveIntFromEnv("FOLDER_MAX_DEPTH", DefaultFolderMaxDepth),
		MaxItemsPerFolder:    positiveIntFromEnv("FOLDER_MAX_ITEMS_PER_FOLDER", DefaultFolderMaxItemsPerFolder),
		MaxFoldersPerUser:    positiveIntFromEnv("FOLDER_MAX_FOLDERS_PER_USER", DefaultFolderMaxFoldersPerUser),
		MaxBatchSize:         positiveIntFromEnv("FOLDER_MAX_BATCH_SIZE", DefaultFolderMaxBatchSize),
		MaxSelectionForBatch: positiveIntFromEnv("FOLDER_MAX_SELECTION_FOR_BATCH", DefaultFolderMaxSelectionForBatch),
		TrashRetentionDays:   positiveIntFromEnv("FOLDER_TRASH_RETENTION_DAYS", DefaultFolderTrashRetentionDays),
		ContentsPageSize:     positiveIntFromEnv("FOLDER_CONTENTS_PAGE_SIZE", DefaultFolderContentsPageSize),
		MaxContentsPageSize:  positiveIntFromEnv("FOLDER_MAX_CONTENTS_PAGE_SIZE", MaxFolderContentsPageSize),
	}
	if limits.MaxNameLength > DefaultFolderMaxNameLength {
		limits.MaxNameLength = DefaultFolderMaxNameLength
	}
	if limits.MaxDepth > DefaultFolderMaxDepth {
		limits.MaxDepth = DefaultFolderMaxDepth
	}
	if limits.MaxItemsPerFolder > DefaultFolderMaxItemsPerFolder {
		limits.MaxItemsPerFolder = DefaultFolderMaxItemsPerFolder
	}
	if limits.MaxFoldersPerUser > DefaultFolderMaxFoldersPerUser {
		limits.MaxFoldersPerUser = DefaultFolderMaxFoldersPerUser
	}
	if limits.MaxBatchSize > DefaultFolderMaxBatchSize {
		limits.MaxBatchSize = DefaultFolderMaxBatchSize
	}
	if limits.MaxSelectionForBatch > DefaultFolderMaxSelectionForBatch {
		limits.MaxSelectionForBatch = DefaultFolderMaxSelectionForBatch
	}
	if limits.MaxSelectionForBatch > limits.MaxBatchSize {
		limits.MaxSelectionForBatch = limits.MaxBatchSize
	}
	if limits.MaxContentsPageSize > MaxFolderContentsPageSize {
		limits.MaxContentsPageSize = MaxFolderContentsPageSize
	}
	if limits.ContentsPageSize > limits.MaxContentsPageSize {
		limits.ContentsPageSize = limits.MaxContentsPageSize
	}
	return limits
}

func positiveIntFromEnv(name string, fallback int) int {
	value := os.Getenv(name)
	if value == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(value)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

// durationFromEnv falls back to the default for missing or invalid values.
func durationFromEnv(name string, fallback time.Duration) time.Duration {
	parsed, err := time.ParseDuration(os.Getenv(name))
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}
