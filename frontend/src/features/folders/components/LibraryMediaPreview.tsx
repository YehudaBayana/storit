"use client";

import { useState } from "react";
import { Badge, Image } from "@mantine/core";
import { FiFile, FiVideo } from "react-icons/fi";
import type { IconType } from "react-icons";
import { getVideoThumbnailUrl } from "@/features/videos/api/videos";
import { formatDuration } from "@/features/videos/utils/formatters";
import type { LibraryBrowseItem } from "../api/libraryBrowse";

interface MediaCardDescriptor {
  icon: IconType;
  getThumbnailUrl: ((itemId: string) => string) | null;
}

const mediaCardRegistry: Record<string, MediaCardDescriptor> = {
  video: {
    icon: FiVideo,
    getThumbnailUrl: getVideoThumbnailUrl,
  },
};

const defaultMediaCardDescriptor: MediaCardDescriptor = {
  icon: FiFile,
  getThumbnailUrl: null,
};

/** Resolve icon and thumbnail behavior from the media-type card registry. */
export function getMediaCardDescriptor(mediaType?: string): MediaCardDescriptor {
  return mediaCardRegistry[mediaType || "video"] ?? defaultMediaCardDescriptor;
}

interface LibraryMediaThumbnailProps {
  item: LibraryBrowseItem;
}

/** Render a lazy media thumbnail with placeholder fallback and optional duration badge. */
export function LibraryMediaThumbnail({ item }: LibraryMediaThumbnailProps) {
  const [failedItemId, setFailedItemId] = useState<string | null>(null);
  const descriptor = getMediaCardDescriptor(item.media_type);
  const PlaceholderIcon = descriptor.icon;
  const thumbnailUrl = descriptor.getThumbnailUrl?.(item.id) ?? null;
  const showThumbnail =
    thumbnailUrl !== null && item.has_thumbnail !== false && failedItemId !== item.id;

  return (
    <>
      {showThumbnail ? (
        <Image
          src={thumbnailUrl}
          alt=""
          loading="lazy"
          w="100%"
          h="100%"
          fit="cover"
          onError={() => setFailedItemId(item.id)}
        />
      ) : (
        <PlaceholderIcon size={40} aria-hidden="true" data-testid="media-thumbnail-placeholder" />
      )}
      {item.duration_ms !== undefined && item.duration_ms !== null && (
        <Badge
          color="dark"
          radius="sm"
          size="xs"
          style={{
            position: "absolute",
            bottom: 8,
            right: 8,
            opacity: 0.9,
            pointerEvents: "none",
          }}
        >
          {formatDuration(item.duration_ms)}
        </Badge>
      )}
    </>
  );
}
