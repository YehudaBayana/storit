import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { createElement } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@/test-utils";
import { libraryBrowseKeys, useLibraryContents, useLibrarySearch } from "./useLibraryBrowse";

const originalFetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");

afterEach(() => {
  jest.restoreAllMocks();
  if (originalFetchDescriptor) {
    Object.defineProperty(globalThis, "fetch", originalFetchDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "fetch");
  }
});

describe("libraryBrowseKeys", () => {
  it("keeps folder content cache entries isolated per user", () => {
    expect(libraryBrowseKeys.contents("folder-1", "name", "asc", "user-1")).not.toEqual(
      libraryBrowseKeys.contents("folder-1", "name", "asc", "user-2"),
    );
  });

  it("caches a 200-item contents page for 30 seconds", async () => {
    jest.useFakeTimers();
    const fetchRequest = jest.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: [],
        meta: { requestId: "test-request", totalEstimate: 0 },
      }),
    } as Response);
    Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetchRequest });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useLibraryContents("folder-1", "name", "asc", "user-1"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.isStale).toBe(false);
    expect(String(fetchRequest.mock.calls[0]?.[0])).toContain("limit=200");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_001);
    });
    expect(result.current.isStale).toBe(true);
    queryClient.clear();
  });

  it("isolates search cache keys and aborts in-flight search requests when the query changes", async () => {
    expect(libraryBrowseKeys.search("clip", "all", null, "name", "asc", "user-1")).not.toEqual(
      libraryBrowseKeys.search("clip", "all", null, "name", "asc", "user-2"),
    );

    const signals: AbortSignal[] = [];
    let resolveFirstFetch: ((response: Response) => void) | undefined;
    const fetchRequest = jest.fn<typeof fetch>((_input, init) => {
      if (init?.signal) signals.push(init.signal);
      if (signals.length === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirstFetch = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: [],
          meta: { requestId: "search-2", totalEstimate: 0 },
        }),
      } as Response);
    });
    Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetchRequest });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { rerender, result } = renderHook(
      ({ query }: { query: string }) =>
        useLibrarySearch(query, "all", "root", "name", "asc", true, "user-1"),
      { initialProps: { query: "tr" }, wrapper },
    );

    await waitFor(() => expect(fetchRequest).toHaveBeenCalledTimes(1));
    expect(String(fetchRequest.mock.calls[0]?.[0])).toContain("q=tr");
    expect(String(fetchRequest.mock.calls[0]?.[0])).toContain("scope=all");
    expect(String(fetchRequest.mock.calls[0]?.[0])).not.toContain("folderId=");
    expect(signals[0]?.aborted).toBe(false);

    rerender({ query: "travel" });

    await waitFor(() => expect(fetchRequest).toHaveBeenCalledTimes(2));
    expect(signals[0]?.aborted).toBe(true);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    resolveFirstFetch?.({
      ok: true,
      status: 200,
      json: async () => ({
        data: [],
        meta: { requestId: "search-1", totalEstimate: 0 },
      }),
    } as Response);
    queryClient.clear();
  });
});
