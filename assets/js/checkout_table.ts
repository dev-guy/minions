import { hashKey, useQuery } from "@tanstack/react-query";
import { headers, rpc, unwrap, type Checkout } from "./api";
import { dashboardActor } from "./dashboard_actor";
import { useInfiniteTable, type TablePage } from "./infinite_table";
import type { ColumnSort } from "./checkout_sort";

type CheckoutView = "work" | "checkouts" | "pullRequests";
export type CheckoutTableFilters = {
  name?: string;
  text?: string;
  number?: string;
  ticket?: string;
  branch?: string;
  repositories?: string[];
  git?: string[];
  statuses?: string[];
  prStatus?: string[];
  checks?: string;
  conflicts?: string;
  analysis?: string;
  approval?: string;
  reservation?: string;
  quick?: string | null;
  approvalIds?: string[];
};

export type CheckoutTableRow = Checkout & {
  checkoutName: string;
  repositoryName: string | null;
  rootPath: string | null;
  workItemId: string | null;
  prStatus: string;
  approvalState: "approved" | "changes" | "awaiting" | "none" | null;
  gitStatuses: ("uncommitted" | "gone" | "local" | "clean")[] | null;
  pullRequest: {
    url: string;
    number: number | null;
    title: string | null;
    state: string | null;
    headSha: string | null;
  } | null;
};

type CheckoutPage = TablePage<CheckoutTableRow> & {
  total: number;
  active?: boolean;
  summary: { testing: number; development: number; approval: number };
};

type CheckoutTarget = { id: string; label: string };

export function filterValues(value: string) {
  return [...new Set(value.split(",").filter(Boolean))].sort();
}

export function useCheckoutTable(
  view: CheckoutView,
  filters: CheckoutTableFilters,
  sort: ColumnSort<string>[],
  enabled: boolean,
  interval: (pages: CheckoutPage[]) => number,
) {
  const params = { view, filters, sort };
  const { approvalIds: _approvalIds, ...keyFilters } = filters;
  const scoped = { view, filters: keyFilters, sort };
  const key = ["dashboard", "checkout-table", dashboardActor, scoped];
  async function action<T>(
    input: Record<string, unknown>,
    signal: AbortSignal,
  ) {
    return (await unwrap(
      rpc.agentAction({
        headers: headers(),
        input: { operation: "checkout_table", params: { ...params, ...input } },
        fetchOptions: { signal },
      }),
    )) as T;
  }

  const table = useInfiniteTable<CheckoutTableRow, CheckoutPage>({
    key,
    enabled,
    interval,
    loadPage: (offset, signal, snapshot) =>
      action<CheckoutPage>({ offset, snapshot }, signal),
  });
  const snapshot = table.pages.at(-1)?.snapshot;
  const metadataKey = ["dashboard", "checkout-targets", dashboardActor, scoped];
  const metadata = useQuery({
    queryKey: [...metadataKey, snapshot],
    queryFn: ({ signal }) =>
      action<{
        targets: CheckoutTarget[];
        names: string[];
        repositories: string[];
      }>({ targets: true, snapshot }, signal),
    enabled: enabled && !!snapshot,
    placeholderData: (previous, query) =>
      hashKey(query?.queryKey.slice(0, -1) ?? []) === hashKey(metadataKey)
        ? previous
        : undefined,
    staleTime: Infinity,
    gcTime: 0,
  });

  async function locate(id: string, signal: AbortSignal) {
    const result = await action<{ offset: number | null; snapshot: string }>(
      { locate: id, snapshot },
      signal,
    );
    if (result.offset == null) return false;
    await table.seed(result.offset, signal, result.snapshot);
    return true;
  }

  return {
    ...table,
    locate,
    metadata: metadata.data,
    targets: metadata.data?.targets ?? [],
  };
}
