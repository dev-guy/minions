import assert from "node:assert/strict";
import { setTimeout as tick } from "node:timers/promises";
import { test } from "node:test";
import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import { tableQueryOptions, tableRows } from "../js/infinite_table.ts";

function fixture(count, key = ["table", "actor"]) {
  const calls = [];
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const source = { count };
  const options = tableQueryOptions(key, async (offset, signal) => {
    calls.push(offset);
    assert.equal(signal.aborted, false);
    return {
      results: Array.from(
        { length: Math.max(0, Math.min(25, source.count - offset)) },
        (_, position) => ({ id: String(offset + position) }),
      ),
      offset,
      limit: 25,
      count: source.count,
      hasMore: offset + 25 < source.count,
    };
  });
  const observer = new InfiniteQueryObserver(cache, options);
  const unsubscribe = observer.subscribe(() => {});
  return { cache, observer, calls, source, unsubscribe, key };
}

for (const count of [0, 1, 25, 26, 75, 76]) {
  test(`${count} matches end at the exact page boundary`, async () => {
    const { observer, cache, calls, unsubscribe } = fixture(count);
    try {
      let result = await observer.refetch();
      assert.equal(result.hasPreviousPage, false);
      while (result.hasNextPage) result = await observer.fetchNextPage();
      assert.equal(result.data.pages.at(-1).count, count);
      assert.equal(result.hasNextPage, false);
      assert.equal(
        result.data.pages.length,
        Math.min(3, Math.max(1, Math.ceil(count / 25))),
      );
      assert.equal(new Set(calls).size, Math.max(1, Math.ceil(count / 25)));
    } finally {
      unsubscribe();
      cache.clear();
    }
  });
}

test("edges evict opposite pages, refetch evicted offsets and release inactive data", async () => {
  const { observer, cache, calls, key, unsubscribe } = fixture(151);
  try {
    await observer.refetch();
    for (let edge = 0; edge < 5; edge++) await observer.fetchNextPage();
    assert.deepEqual(
      observer.getCurrentResult().data.pageParams,
      [75, 100, 125],
    );
    for (let edge = 0; edge < 3; edge++) await observer.fetchPreviousPage();
    assert.deepEqual(observer.getCurrentResult().data.pageParams, [0, 25, 50]);
    assert.deepEqual(calls, [0, 25, 50, 75, 100, 125, 50, 25, 0]);
    unsubscribe();
    await tick(10);
    assert.equal(cache.getQueryData(key), undefined);
  } finally {
    unsubscribe();
    cache.clear();
  }
});

test("refresh walks back when deletion empties the entire retained window", async () => {
  const { observer, cache, calls, source, unsubscribe } = fixture(101);
  try {
    await observer.refetch();
    for (let edge = 0; edge < 4; edge++) await observer.fetchNextPage();
    source.count = 26;
    const result = await observer.refetch();
    assert.deepEqual(calls.slice(-2), [50, 25]);
    assert.equal(result.data.pages[0].offset, 25);
    assert.deepEqual(tableRows(result.data.pages).rows, [{ id: "25" }]);
    assert.equal(result.hasPreviousPage, true);
    assert.equal(result.hasNextPage, false);
  } finally {
    unsubscribe();
    cache.clear();
  }
});

test("an obsolete filter query aborts its in-flight page request", async () => {
  const cache = new QueryClient();
  let signal;
  const observer = new InfiniteQueryObserver(
    cache,
    tableQueryOptions(["table", "old"], (_, requestSignal) => {
      signal = requestSignal;
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    }),
  );
  const unsubscribe = observer.subscribe(() => {});
  try {
    observer.setOptions(
      tableQueryOptions(["table", "new"], async () => ({
        results: [{ id: "new" }],
        offset: 0,
        limit: 25,
        hasMore: false,
      })),
    );
    assert.equal(signal.aborted, true);
    const result = await observer.refetch();
    assert.deepEqual(result.data.pages[0].results, [{ id: "new" }]);
  } finally {
    unsubscribe();
    cache.clear();
  }
});

test("adjacent shifts report duplicate IDs and keep each row once", () => {
  assert.deepEqual(
    tableRows([
      { results: [{ id: "a" }, { id: "b" }] },
      { results: [{ id: "b" }, { id: "c" }] },
    ]),
    { rows: [{ id: "a" }, { id: "b" }, { id: "c" }], duplicates: ["b"] },
  );
});
