import assert from "node:assert/strict";
import test from "node:test";
import {
  legacyLinearTicketIdentifier,
  searchSystemSelection,
  systemTicketUrl,
  ticketJumpLabel,
  ticketReference,
  webUrl,
} from "../js/ticket_reference.ts";

test("recognizes Linear, Jira Cloud, and scoped GitHub issue references", () => {
  const linear =
    "https://linear.app/acme/issue/CORE-47/a-title?ref=abc#comment";
  assert.deepEqual(ticketReference(linear), {
    provider: "linear",
    workspace: "acme",
    identifier: "CORE-47",
    label: "CORE-47",
  });
  const jira = "https://acme.atlassian.net/browse/CORE-47?focusedCommentId=9";
  assert.deepEqual(ticketReference(jira), {
    provider: "jira",
    site: "acme.atlassian.net",
    identifier: "CORE-47",
    label: "CORE-47",
  });
  const github = "https://github.com/acme/operations/issues/47#issuecomment-9";
  assert.deepEqual(ticketReference(github), {
    provider: "github",
    repository: "acme/operations",
    identifier: "47",
    label: "acme/operations#47",
  });
  assert.equal(ticketJumpLabel(linear), "Open in Linear");
  assert.equal(
    ticketReference("https://linear.app/acme/issue/CORE-47/résumé")?.label,
    "CORE-47",
  );
  assert.equal(ticketJumpLabel(jira), "Open in Jira");
  assert.equal(ticketJumpLabel(github), "Open GitHub issue");
});

test("keeps GitHub issue references distinct across repositories", () => {
  assert.notEqual(
    ticketReference("https://github.com/acme/one/issues/47").label,
    ticketReference("https://github.com/other/one/issues/47").label,
  );
});

test("does not treat PRs, issue indexes, or lookalike URLs as tickets", () => {
  for (const href of [
    "https://github.com/acme/operations/pull/47",
    "https://github.com/acme/operations/issues",
    "https://github.com/acme/operations/issues/47/edit",
    "https://github.com.evil.invalid/acme/operations/issues/47",
    "https://github.com@evil.invalid/acme/operations/issues/47",
    "https://user@github.com/acme/operations/issues/47",
    "https://@github.com/acme/operations/issues/47",
    "https://github.com/acme/operations/issues/0",
    "https://github.com/acme/operations/pull/../issues/47",
    "https://github.com/acme/operations/issues/47?bad=%ZZ",
    "https://acme.atlassian.net/browse/CORE-47/edit",
    "https://acme.atlassian.net.evil.invalid/browse/CORE-47",
    "https://linear.app/acme/issue/CORE-%ZZ",
    "https://linear.app/acme/issue/%ZZ",
    "http://linear.app/acme/issue/CORE-47",
    "https://linear.app:8443/acme/issue/CORE-47",
    "https://linear.app/acme/issue/CORE-47/extra/path",
    "https://linear.app/acme/issue/../../other/issue/CORE-47",
    "/acme/operations/issues/47",
  ]) {
    assert.equal(ticketReference(href), null, href);
    assert.equal(ticketJumpLabel(href), "Open ticket link");
  }
});

test("uses the legacy title lookup only within the configured Linear workspace", () => {
  const prefix = "https://linear.app/acme/issue/";
  assert.equal(
    legacyLinearTicketIdentifier(
      prefix + "%2e%2e/../other/issue/CORE-47",
      prefix,
    ),
    null,
  );
  assert.equal(
    legacyLinearTicketIdentifier(prefix + "CORE-47/name", prefix),
    "CORE-47",
  );
  assert.equal(
    legacyLinearTicketIdentifier(prefix + "CORE-47/name", null),
    null,
  );
  assert.equal(
    legacyLinearTicketIdentifier(
      "https://linear.app/other/issue/CORE-47",
      prefix,
    ),
    null,
  );
  assert.equal(
    legacyLinearTicketIdentifier(
      "https://acme.atlassian.net/browse/CORE-47",
      prefix,
    ),
    null,
  );
});

test("only accepts absolute web destinations without credentials", () => {
  for (const href of [
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///tmp/test",
    "/CORE-47",
    "//example.org",
    "http:example.org",
    "https:///example.org",
    "https://user@example.org",
    "https://example.org\\@github.com",
    "https://example.org/\nissue",
    "https://[bad",
  ])
    assert.equal(webUrl(href), null, href);
  assert.equal(webUrl("http://localhost:8080/issue/1").port, "8080");
  assert.equal(
    webUrl("https://example.org/issue?user=@dev").hostname,
    "example.org",
  );
});

test("selection is limited to enabled systems available to this account", () => {
  const systems = [
    { id: "linear", provider: "linear", enabled: true },
    { id: "a", provider: "jira", enabled: true },
    { id: "b", provider: "jira", enabled: true },
    { id: "repo", provider: "github", enabled: true },
    { id: "disabled", provider: "github", enabled: false },
  ];
  const session = {
    linear: { status: "connected" },
    jira_accounts: { a: "person@example.test" },
  };
  const ids = (selection) =>
    searchSystemSelection(systems, session, selection).selected.map(
      (system) => system.id,
    );
  assert.deepEqual(ids(null), ["linear", "a", "repo"]);
  assert.deepEqual(ids(["a", "b", "repo", "disabled"]), ["a", "repo"]);
  assert.deepEqual(ids([]), []);
  assert.deepEqual(searchSystemSelection(systems, {}, null).selected, [
    systems[3],
  ]);
});

test("saved references generate provider-specific links even for the same issue number", () => {
  const repo = { id: "repo", provider: "github", scope: "org/app" };
  const jira = { id: "jira", provider: "jira", scope: "acme.atlassian.net" };
  const linear = { id: "linear", provider: "linear", scope: "acme" };
  assert.equal(
    systemTicketUrl(repo, "org/app#7"),
    "https://github.com/org/app/issues/7",
  );
  assert.equal(systemTicketUrl(repo, "other/app#7"), null);
  assert.equal(
    systemTicketUrl(jira, "acme/DEV-7", "https://linear.app/acme/issue/DEV-7"),
    "https://acme.atlassian.net/browse/DEV-7",
  );
  assert.equal(systemTicketUrl(jira, "other/DEV-7"), null);
  assert.equal(
    systemTicketUrl(linear, "DEV-7"),
    "https://linear.app/acme/issue/DEV-7",
  );
  assert.equal(systemTicketUrl(linear, "acme/DEV-7"), null);
});
