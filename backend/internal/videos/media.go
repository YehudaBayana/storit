package videos

import (
	"backend/internal/config"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"strconv"
	"strings"
)

type probeResult struct {
	DurationMs int
	Width      int
	Height     int
}

type probeOutput struct {
	Streams []probeStream `json:"streams"`
	Format  probeFormat   `json:"format"`
}

type probeStream struct {
	CodecType string `json:"codec_type"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
}

type probeFormat struct {
	Duration string `json:"duration"`
}

// probeVideo validates that the file really contains a video stream, regardless of its extension.
func probeVideo(ctx context.Context, path string) (probeResult, error) {
	output, err := runCommand(ctx, "ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path)
	if err != nil {
		return probeResult{}, err
	}
	return parseProbeOutput(output)
}

func parseProbeOutput(output []byte) (probeResult, error) {
	var parsed probeOutput
	if err := json.Unmarshal(output, &parsed); err != nil {
		return probeResult{}, fmt.Errorf("decode ffprobe output: %w", err)
	}

	for _, stream := range parsed.Streams {
		if stream.CodecType != "video" || stream.Width == 0 || stream.Height == 0 {
			continue
		}
		durationSeconds, _ := strconv.ParseFloat(parsed.Format.Duration, 64)
		return probeResult{
			DurationMs: max(0, int(durationSeconds*1000)),
			Width:      stream.Width,
			Height:     stream.Height,
		}, nil
	}
	return probeResult{}, errors.New("no video stream found")
}

// transcodeForPlayback writes a browser-compatible H.264/AAC MP4 (capped at 1080p / 30fps with
// bounded bitrate and faststart moov atom) so 4K 60fps iPhone .MOV files stream smoothly.
func transcodeForPlayback(ctx context.Context, inputPath, outputPath string) error {
	threads := strconv.Itoa(config.FFmpegThreads)
	maxHeight := strconv.Itoa(config.PlaybackMaxHeight)
	maxFPS := strconv.Itoa(config.PlaybackMaxFPS)
	videoBitrate := fmt.Sprintf("%dk", config.PlaybackVideoBitrateKbps)
	maxRate := fmt.Sprintf("%dk", config.PlaybackMaxRateKbps)
	bufSize := fmt.Sprintf("%dk", config.PlaybackBufSizeKbps)
	audioBitrate := fmt.Sprintf("%dk", config.PlaybackAudioBitrateKbps)

	// Cap height at PlaybackMaxHeight while preserving aspect ratio and even dimensions;
	// use fps filter to normalize variable/60fps iPhone HDR/HEVC frames cleanly.
	videoFilter := fmt.Sprintf(
		"fps=fps=%s:round=near,scale='if(gt(ih,%s),-2,trunc(iw/2)*2)':'if(gt(ih,%s),%s,trunc(ih/2)*2)'",
		maxFPS,
		maxHeight,
		maxHeight,
		maxHeight,
	)

	_, err := runCommand(ctx, "ffmpeg",
		"-hide_banner", "-loglevel", "error", "-nostdin", "-y",
		"-i", inputPath,
		"-vf", videoFilter,
		"-c:v", "libx264",
		"-profile:v", "high",
		"-level:v", "4.1",
		"-threads", threads,
		"-preset", "fast",
		"-b:v", videoBitrate,
		"-maxrate", maxRate,
		"-bufsize", bufSize,
		"-g", "60",
		"-pix_fmt", "yuv420p",
		"-c:a", "aac",
		"-b:a", audioBitrate,
		"-ar", "48000",
		"-movflags", "+faststart",
		"-f", "mp4",
		outputPath,
	)
	return err
}

func extractThumbnail(ctx context.Context, inputPath, outputPath string) error {
	_, err := runCommand(ctx, "ffmpeg",
		"-hide_banner", "-loglevel", "error", "-nostdin", "-y",
		"-threads", strconv.Itoa(config.FFmpegThreads),
		"-ss", "1",
		"-i", inputPath,
		"-frames:v", "1",
		"-vf", fmt.Sprintf("scale=%d:-1", config.ThumbnailWidth),
		"-q:v", "2",
		outputPath,
	)
	return err
}

// runCommand returns stdout; on failure the error carries the tail of stderr.
func runCommand(ctx context.Context, name string, args ...string) ([]byte, error) {
	output, err := exec.CommandContext(ctx, name, args...).Output()
	if err != nil {
		var exitError *exec.ExitError
		if errors.As(err, &exitError) && len(exitError.Stderr) > 0 {
			stderr := strings.TrimSpace(string(exitError.Stderr))
			if len(stderr) > config.MaxCommandErrorBytes {
				stderr = stderr[len(stderr)-config.MaxCommandErrorBytes:]
			}
			return nil, fmt.Errorf("%s: %w: %s", name, err, stderr)
		}
		return nil, fmt.Errorf("%s: %w", name, err)
	}
	return output, nil
}
