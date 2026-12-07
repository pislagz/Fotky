import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssetHide, AssetListItem } from "../../api";
import { mockFetch } from "../../testHelpers";
import { useLibraryAssets } from "./useLibraryAssets";

function makeItem(id: string): AssetListItem {
  return {
    id,
    filename: `${id}.jpg`,
    date: "2024-05-10T10:00:00",
    is_video: false,
    is_live_photo: false,
    favorite: false,
    width: 100,
    height: 100,
    duration: null,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useLibraryAssets (#147)", () => {
  it("keeps loaded items when a later page fails, and retry re-requests that page", async () => {
    let failSecond = true;
    mockFetch((url) => {
      if (!url.includes("cursor=")) return { items: [makeItem("a1")], next_cursor: "c1" };
      return failSecond ? new Response("boom", { status: 500 }) : { items: [makeItem("a2")], next_cursor: null };
    });
    const { result } = renderHook(() => useLibraryAssets(1));

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.items.map((item) => item.id)).toEqual(["a1"]);
    expect(result.current.done).toBe(true);

    failSecond = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["a1", "a2"]));
    expect(result.current.error).toBe(false);
    expect(result.current.done).toBe(true);
  });

  it("retry re-requests the same cursor", async () => {
    const urls: string[] = [];
    let fail = true;
    mockFetch((url) => {
      urls.push(url);
      if (!url.includes("cursor=")) return { items: [makeItem("a1")], next_cursor: "c1" };
      return fail ? new Response("boom", { status: 500 }) : { items: [makeItem("a2")], next_cursor: null };
    });
    const { result } = renderHook(() => useLibraryAssets(1));
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.error).toBe(true));
    fail = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    const cursored = urls.filter((url) => url.includes("cursor="));
    expect(cursored).toHaveLength(2);
    expect(cursored[1]).toBe(cursored[0]);
  });

  it("clears the error when the library changes", async () => {
    mockFetch((url) =>
      url.includes("/libraries/1/") ? new Response("boom", { status: 500 }) : { items: [makeItem("b1")], next_cursor: null },
    );
    const { result, rerender } = renderHook(({ id }) => useLibraryAssets(id), { initialProps: { id: 1 } });
    await waitFor(() => expect(result.current.error).toBe(true));
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.error).toBe(false);
  });
});

const NO_HIDE: AssetHide[] = [];

describe("useLibraryAssets oldest first (#224)", () => {
  // The server pages newest first; these four assets are a4 (newest) .. a1.
  function pagedServer() {
    const all = ["a4", "a3", "a2", "a1"].map(makeItem);
    return mockFetch((url) => {
      const cursor = new URL(url, "http://x").searchParams.get("cursor");
      const start = cursor ? all.findIndex((item) => item.id === cursor) + 1 : 0;
      const page = all.slice(start, start + 2);
      return { items: page, next_cursor: start + 2 < all.length ? page[page.length - 1].id : null };
    });
  }

  it("lists the newest page first requested, oldest on top, and prepends each older page", async () => {
    pagedServer();
    const { result } = renderHook(() => useLibraryAssets(1, null, "all", null, NO_HIDE, true));
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["a3", "a4"]));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["a1", "a2", "a3", "a4"]));
    expect(result.current.done).toBe(true);
  });

  it("keeps the newest-first order when not oldest first", async () => {
    pagedServer();
    const { result } = renderHook(() => useLibraryAssets(1));
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["a4", "a3"]));
  });
});

describe("useLibraryAssets anchored to a date (#481)", () => {
  it("loads the page around the date, then newer pages on demand", async () => {
    const calls: string[] = [];
    mockFetch((url) => {
      calls.push(url);
      if (url.includes("direction=newer") && url.includes("cursor=p2")) return { items: [makeItem("n3")], next_cursor: null, prev_cursor: null };
      if (url.includes("direction=newer")) return { items: [makeItem("n2"), makeItem("n1")], next_cursor: null, prev_cursor: "p2" };
      return { items: [makeItem("a2"), makeItem("a1")], next_cursor: null, total: 2, newer_total: 3, prev_cursor: "p1" };
    });
    const { result } = renderHook(() => useLibraryAssets(1, "2022-05-31", "all", null, NO_HIDE, true));

    await waitFor(() => expect(result.current.loadedAnchor).toBe("2022-05-31"));
    // Oldest first, the newer page already below the anchored photos.
    expect(result.current.items.map((item) => item.id)).toEqual(["a1", "a2", "n1", "n2"]);
    expect(result.current.total).toBe(5);
    expect(result.current.newerLeft).toBe(1);
    expect(result.current.hasNewer).toBe(true);

    act(() => result.current.loadNewer());
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["a1", "a2", "n1", "n2", "n3"]));
    expect(result.current.hasNewer).toBe(false);
    expect(calls.filter((url) => url.includes("direction=newer"))).toHaveLength(2);
  });
});

describe("useLibraryAssets (#601)", () => {
  it("aborts the request in flight when the anchor moves, and keeps only the last window", async () => {
    const signals = new Map<string, AbortSignal | undefined>();
    mockFetch((url, init) => {
      signals.set(url, init?.signal ?? undefined);
      // never answers for the first anchor: it must be aborted, not awaited
      if (url.includes("to=2020-01-01")) return new Promise<never>(() => {}) as never;
      return { items: [makeItem("b1")], next_cursor: null, total: 1000, newer_total: 0 };
    });
    const { result, rerender } = renderHook(({ to }) => useLibraryAssets(1, to), { initialProps: { to: "2020-01-01" as string | null } });
    await waitFor(() => expect([...signals.keys()].some((url) => url.includes("to=2020-01-01"))).toBe(true));
    const first = [...signals.entries()].find(([url]) => url.includes("to=2020-01-01"))?.[1];
    expect(first?.aborted).toBe(false);

    rerender({ to: "2021-06-01" });
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["b1"]));
    expect(first?.aborted).toBe(true);
    expect(result.current.error).toBe(false);
  });

  it("keeps the total while the window moves, so the grid keeps its height", async () => {
    mockFetch((url) =>
      url.includes("to=")
        ? { items: [makeItem("w")], next_cursor: null, total: 400, newer_total: 600 }
        : { items: [makeItem("n")], next_cursor: null, total: 1000 },
    );
    const { result, rerender } = renderHook(({ to }) => useLibraryAssets(1, to), { initialProps: { to: null as string | null } });
    await waitFor(() => expect(result.current.total).toBe(1000));
    rerender({ to: "2021-06-01" });
    expect(result.current.items).toEqual([]);
    expect(result.current.total).toBe(1000);
    await waitFor(() => expect(result.current.items.map((item) => item.id)).toEqual(["w"]));
    expect(result.current.total).toBe(1000);
  });

  it("drops the total when the filter changes", async () => {
    mockFetch((url) => (url.includes("favorite=true") ? new Promise<never>(() => {}) as never : { items: [makeItem("n")], next_cursor: null, total: 1000 }));
    const { result, rerender } = renderHook(({ filter }) => useLibraryAssets(1, null, filter), { initialProps: { filter: "all" as "all" | "favorites" } });
    await waitFor(() => expect(result.current.total).toBe(1000));
    rerender({ filter: "favorites" });
    expect(result.current.total).toBeNull();
  });
});
