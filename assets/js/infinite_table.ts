import {
  hashKey,
  infiniteQueryOptions,
  useInfiniteQuery,
  useQueryClient,
  type QueryKey,
  type QueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";

export const TABLE_PAGE_SIZE = 25;
export const TABLE_MAX_PAGES = 3;

export type TablePage<Row> = {
  results: Row[];
  offset: number;
  limit: number;
  hasMore: boolean;
  count?: number | null;
  snapshot?: string;
};

class SnapshotChanged extends Error {
  constructor() {
    super("The results changed. Reloading the current rows.");
  }
}

export function patchTableRow<Row extends { id: string }>(
  cache: QueryClient,
  queryKey: QueryKey,
  id: string,
  changes: Partial<Row>,
) {
  cache.setQueriesData<InfiniteData<TablePage<Row>>>(
    { queryKey },
    (current) => {
      if (
        !current?.pages.some((page) =>
          page.results.some((row) => row.id === id),
        )
      )
        return current;
      return {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          results: page.results.map((row) =>
            row.id === id ? { ...row, ...changes } : row,
          ),
        })),
      };
    },
  );
}

type PageLoader<Row, Page extends TablePage<Row>> = (
  offset: number,
  signal: AbortSignal,
  snapshot?: string,
) => Promise<Page>;

export function tableQueryOptions<Row, Page extends TablePage<Row>>(
  queryKey: QueryKey,
  loadPage: PageLoader<Row, Page>,
  edgeSnapshot?: () => string | undefined,
) {
  const snapshots = new WeakMap<AbortSignal, string>();
  return infiniteQueryOptions({
    queryKey,
    gcTime: 0,
    retry: (failures, error) =>
      !(error instanceof SnapshotChanged) && failures < 1,
    initialPageParam: 0,
    maxPages: TABLE_MAX_PAGES,
    getNextPageParam: (last: Page) =>
      last.hasMore ? last.offset + TABLE_PAGE_SIZE : undefined,
    getPreviousPageParam: (first: Page) =>
      first.offset > 0 ? first.offset - TABLE_PAGE_SIZE : undefined,
    queryFn: async ({ pageParam, signal }) => {
      let offset = pageParam;
      const requested = snapshots.get(signal) ?? edgeSnapshot?.();
      let page = await loadPage(offset, signal, requested);
      // A deletion can leave a retained offset beyond the new end.
      while (offset > 0 && page.results.length === 0) {
        signal.throwIfAborted();
        offset = Math.min(
          offset - TABLE_PAGE_SIZE,
          page.count == null
            ? Infinity
            : Math.max(0, Math.ceil(page.count / TABLE_PAGE_SIZE) - 1) *
                TABLE_PAGE_SIZE,
        );
        page = await loadPage(offset, signal, page.snapshot);
      }
      if (requested && requested !== page.snapshot) throw new SnapshotChanged();
      if (page.snapshot) snapshots.set(signal, page.snapshot);
      return page;
    },
  });
}

export function tableRows<Row extends { id: string }>(pages: TablePage<Row>[]) {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const rows = pages.flatMap((page) =>
    page.results.filter((row) => {
      if (seen.has(row.id)) {
        duplicates.push(row.id);
        return false;
      }
      seen.add(row.id);
      return true;
    }),
  );
  return { rows, duplicates };
}

export type EdgeDirection = "previous" | "next";

export function useInfiniteTable<
  Row extends { id: string },
  Page extends TablePage<Row>,
>({
  key,
  loadPage,
  enabled = true,
  interval,
}: {
  key: QueryKey;
  loadPage: PageLoader<Row, Page>;
  enabled?: boolean;
  interval?: number | false | ((pages: Page[]) => number | false);
}) {
  const cache = useQueryClient();
  const identity = hashKey(key);
  // A disabled observer must not retain the previous view's pages.
  const query = useInfiniteQuery({
    ...tableQueryOptions<Row, Page>(
      enabled ? key : ["inactive-table", key[0], key[1]],
      loadPage,
      () =>
        cache.getQueryState(key)?.fetchMeta?.fetchMore
          ? cache.getQueryData<{ pages: Page[] }>(key)?.pages[0]?.snapshot
          : undefined,
    ),
    enabled,
    refetchInterval:
      typeof interval === "function"
        ? (query) => interval(query.state.data?.pages ?? [])
        : interval,
    refetchOnWindowFocus: "always",
  });
  const pages = query.data?.pages ?? [];
  const { rows, duplicates } = tableRows(pages);
  const duplicateKey = duplicates.length ? JSON.stringify(duplicates) : "";
  const repaired = useRef("");
  const expired = query.error instanceof SnapshotChanged;
  useEffect(() => {
    if (expired && !query.isFetching)
      void query.refetch({ cancelRefetch: false });
  }, [expired, query.isFetching, query.refetch]);
  useEffect(() => {
    if (!duplicateKey) {
      repaired.current = "";
    } else if (
      !query.isFetching &&
      repaired.current !== identity + duplicateKey
    ) {
      repaired.current = identity + duplicateKey;
      void query.refetch({ cancelRefetch: false });
    }
  }, [identity, duplicateKey, query.isFetching, query.refetch]);

  async function load(direction: EdgeDirection) {
    if (!enabled || expired || cache.getQueryState(key)?.fetchStatus !== "idle")
      return;
    if (direction === "previous" && query.hasPreviousPage) {
      await query.fetchPreviousPage({ cancelRefetch: false });
    } else if (direction === "next" && query.hasNextPage) {
      await query.fetchNextPage({ cancelRefetch: false });
    }
  }

  async function seed(offset: number, signal: AbortSignal, snapshot?: string) {
    await cache.cancelQueries({ queryKey: key, exact: true });
    signal.throwIfAborted();
    const page = await loadPage(offset, signal, snapshot);
    signal.throwIfAborted();
    cache.setQueryData(key, { pages: [page], pageParams: [offset] });
  }

  // Replaces the window with the first or the last page, for a scrollbar
  // dragged to an end: paging there one page at a time would take ages.
  const jumping = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => jumping.current?.abort(), [identity]);
  async function jump(direction: EdgeDirection) {
    const more =
      direction === "previous" ? query.hasPreviousPage : query.hasNextPage;
    if (!enabled || !more) return;
    jumping.current?.abort();
    const controller = new AbortController();
    jumping.current = controller;
    const { signal } = controller;
    const lastOffset = (count: number) =>
      Math.max(0, Math.ceil(count / TABLE_PAGE_SIZE) - 1) * TABLE_PAGE_SIZE;
    try {
      if (direction === "previous") {
        await seed(0, signal);
        return;
      }
      const count = pages.at(-1)?.count;
      if (count == null) {
        // Without a count the last page can only be found by paging to it.
        let result = await query.fetchNextPage({ cancelRefetch: false });
        while (result.hasNextPage && !result.isError) {
          signal.throwIfAborted();
          result = await query.fetchNextPage({ cancelRefetch: false });
        }
        return;
      }
      await cache.cancelQueries({ queryKey: key, exact: true });
      let offset = lastOffset(count);
      let page = await loadPage(offset, signal);
      // Rows deleted since the count can leave that offset past the end.
      while (offset > 0 && page.results.length === 0) {
        signal.throwIfAborted();
        offset =
          page.count == null
            ? offset - TABLE_PAGE_SIZE
            : Math.min(offset - TABLE_PAGE_SIZE, lastOffset(page.count));
        page = await loadPage(offset, signal, page.snapshot);
      }
      signal.throwIfAborted();
      cache.setQueryData(key, { pages: [page], pageParams: [offset] });
    } catch (error) {
      if (!signal.aborted)
        console.error("Could not jump to the end of the table.", error);
    }
  }

  return {
    ...query,
    jump,
    isFetchPreviousPageError: !expired && query.isFetchPreviousPageError,
    isFetchNextPageError: !expired && query.isFetchNextPageError,
    seed,
    identity,
    pages,
    rows,
    load,
    count: pages.at(-1)?.count ?? undefined,
    start: rows.length ? pages[0].offset + 1 : 0,
    end: (pages.at(-1)?.offset ?? 0) + (pages.at(-1)?.results.length ?? 0),
  };
}

export type TableWindow = Pick<
  ReturnType<typeof useInfiniteTable>,
  | "identity"
  | "pages"
  | "data"
  | "start"
  | "end"
  | "count"
  | "hasPreviousPage"
  | "hasNextPage"
  | "isFetching"
  | "isFetchingPreviousPage"
  | "isFetchingNextPage"
  | "isFetchPreviousPageError"
  | "isFetchNextPageError"
  | "load"
  | "jump"
>;
