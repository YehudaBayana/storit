import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { createElement } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@/test-utils";
import { libraryBrowseKeys, useLibraryContents } from "./useLibraryBrowse";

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
});
