import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  loadDashboard,
  loadTicketMetadata,
  loadTicketPage,
  ticketListInput,
  unwrap,
} from "../js/api.ts";

let cache;
let calls;
let originalFetch;
let originalDocument;
const options = { historyItemIds: [] };
const item = { id: "work-1", ticketId: "ticket-1", additionalTickets: [] };
const ticket = { id: "ticket-1", identifier: "TEST-1" };

beforeEach(() => {
  calls = [];
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  originalFetch = globalThis.fetch;
  originalDocument = globalThis.document;
  globalThis.document = { querySelector: () => null };
  globalThis.fetch = async (_url, init) => {
    const payload = JSON.parse(init.body);
    calls.push(payload);
    const data =
      {
        ticket_team_options: [{ teamKey: "GROW" }, { teamKey: "PROJ" }],
        ticket_cycle_options: [{ cycle: "Cycle 15" }, { cycle: null }],
        list_tickets: {
          results: [ticket],
          count: 1,
          hasMore: false,
          offset: payload.page?.offset ?? 0,
          limit: payload.page?.limit,
        },
        list_checkouts: [{ id: "checkout-1", removedAt: null }],
        list_work_items: [item],
        list_reservations: [{ checkoutId: "checkout-1", workItemId: "work-1" }],
        get_tickets: [ticket],
        recommendations: {},
        user_session: { email: "test@example.test" },
      }[payload.action] ?? [];
    return Response.json({ success: true, data });
  };
});
afterEach(() => {
  cache.clear();
  globalThis.fetch = originalFetch;
  globalThis.document = originalDocument;
});
const count = (action) => calls.filter((call) => call.action === action).length;
// The unfiltered total for the row count only requests IDs.
const ticketPages = () =>
  calls.filter(
    (call) =>
      call.action === "list_tickets" && call.fields.includes("identifier"),
  );

test("workspace refreshes reuse reference data and omit ticket pages, history and Git writes", async () => {
  const first = await loadDashboard(cache, options);
  assert.equal(first.tickets[0].identifier, "TEST-1");
  await loadDashboard(cache, options);
  assert.equal(count("list_work_items"), 2);
  for (const action of [
    "list_repositories",
    "list_scan_roots",
    "list_integrations",
    "user_session",
    "list_agent_settings",
  ]) {
    assert.equal(count(action), 1, action);
  }
  for (const action of [
    "list_tickets",
    "list_workflow_events",
    "list_review_cycles",
    "refresh_git_state",
  ]) {
    assert.equal(count(action), 0, action);
  }
});

test("ticket edge requests only load rows and metadata is fetched separately", async () => {
  const signal = new AbortController().signal;
  const page = await loadTicketPage(
    25,
    ticketListInput("filter", { sort: ["checkout"] }),
    signal,
  );
  assert.equal(page.count, 1);
  assert.equal(page.offset, 25);
  const [request] = ticketPages();
  assert.deepEqual(request.page, { offset: 25, limit: 25, count: true });
  assert.equal(request.input.search, "filter");
  assert.deepEqual(request.input.sort, ["checkout"]);
  assert.equal(calls.length, 1);
  const metadata = await loadTicketMetadata(signal);
  assert.deepEqual(metadata.cycleOptions, ["Cycle 15"]);
  assert.deepEqual(metadata.teamOptions, ["GROW", "PROJ"]);
  assert.equal(ticketPages().length, 1);
  assert.equal(count("list_tickets"), 2);
});

test("opening a row's history loads only its work items' history", async () => {
  await loadDashboard(cache, { ...options, historyItemIds: ["work-1"] });
  const history = calls.filter((call) =>
    ["list_workflow_events", "list_review_cycles"].includes(call.action),
  );
  assert.equal(history.length, 2);
  for (const call of history)
    assert.deepEqual(call.filter, { workItemId: { in: ["work-1"] } });
  await loadDashboard(cache, { ...options, selected: "ticket-1" });
  assert.equal(count("list_workflow_events"), 1);
  assert.equal(count("list_tickets"), 0);
});

test("mutation invalidation refreshes cached settings and history", async () => {
  await loadDashboard(cache, { ...options, historyItemIds: ["work-1"] });
  await cache.invalidateQueries({ queryKey: ["dashboard"] });
  await loadDashboard(cache, { ...options, historyItemIds: ["work-1"] });
  assert.equal(count("list_agent_settings"), 2);
  assert.equal(count("list_workflow_events"), 2);
});

test("ticket filters and ordering reach the server", async () => {
  for (const ticketOptions of [
    {
      linearStatus: "Todo",
      teams: ["GROW", "PROJ"],
      cycles: ["Cycle 15"],
      archived: false,
      sort: ["assignee"],
    },
    {
      linearStatus: "Done",
      cycles: ["Release", "__none__"],
      archived: true,
      sort: ["-cycle", "identifier"],
    },
  ]) {
    await loadTicketPage(
      0,
      ticketListInput("", ticketOptions),
      new AbortController().signal,
    );
    const request = ticketPages().at(-1);
    for (const [key, value] of Object.entries(ticketOptions))
      assert.deepEqual(request.input[key], value);
  }
  assert.equal(ticketPages().length, 2);
});

test("unordered ticket teams and cycles canonicalize while sort precedence is preserved", () => {
  assert.deepEqual(
    ticketListInput("  query ", {
      teams: ["PROJ", "GROW", "PROJ"],
      cycles: ["z", "a", "z"],
      sort: ["-cycle", "identifier"],
    }),
    {
      search: "query",
      identifier: undefined,
      linearStatus: undefined,
      teams: ["GROW", "PROJ"],
      cycles: ["a", "z"],
      sort: ["-cycle", "identifier"],
    },
  );
});

test("fills in the placeholders of a failed request's messages", async () => {
  const failure = (message, vars) =>
    Promise.resolve({ success: false, errors: [{ message, vars }] });
  await assert.rejects(
    unwrap(failure("Unknown field %{field}", { field: "approvals" })),
    { message: "Unknown field approvals" },
  );
  await assert.rejects(unwrap(failure("Needs %{other}", {})), {
    message: "Needs %{other}",
  });
});
