import { useEffect } from "react";
import type { RefObject } from "react";

interface UseInfiniteScrollTriggerOptions {
  sentinelRef: RefObject<HTMLElement | null>;
  scrollElementRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onLoadMore: () => Promise<unknown>;
}

/** Trigger pagination when the sentinel approaches the bottom of the scroll container. */
export function useInfiniteScrollTrigger({
  sentinelRef,
  scrollElementRef,
  enabled,
  onLoadMore,
}: UseInfiniteScrollTriggerOptions) {
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const scrollElement = scrollElementRef.current;
    if (
      !sentinel ||
      !scrollElement ||
      !enabled ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    let isFetchingPage = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingPage) {
          isFetchingPage = true;
          void onLoadMore().finally(() => {
            isFetchingPage = false;
          });
        }
      },
      { root: scrollElement, rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [enabled, onLoadMore, scrollElementRef, sentinelRef]);
}
