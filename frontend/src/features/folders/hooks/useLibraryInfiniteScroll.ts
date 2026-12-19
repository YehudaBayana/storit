import { useEffect, type RefObject } from "react";

interface UseLibraryInfiniteScrollOptions {
  sentinelRef: RefObject<HTMLDivElement | null>;
  scrollElementRef: RefObject<HTMLElement | null>;
  hasNextPage: boolean | undefined;
  isFetchingNextPage: boolean;
  isBlocked: boolean;
  fetchNextPage: () => Promise<unknown>;
}

export function useLibraryInfiniteScroll({
  sentinelRef,
  scrollElementRef,
  hasNextPage,
  isFetchingNextPage,
  isBlocked,
  fetchNextPage,
}: UseLibraryInfiniteScrollOptions) {
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const scrollElement = scrollElementRef.current;
    if (
      !sentinel ||
      !scrollElement ||
      !hasNextPage ||
      isFetchingNextPage ||
      isBlocked ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    let isFetchingPage = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingPage) {
          isFetchingPage = true;
          void Promise.resolve(fetchNextPage()).finally(() => {
            isFetchingPage = false;
          });
        }
      },
      { root: scrollElement, rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isBlocked, isFetchingNextPage, scrollElementRef, sentinelRef]);
}
