import { test } from "node:test";
import assert from "node:assert/strict";
import {
  documentPath,
  legacyHashPath,
  legacyPath,
  markdownFileFromUrl,
  markdownFilePath,
  parseDocumentPath,
  parseMarkdownFilePath,
  parseRoute,
  parseSessionPath,
  routePath,
  sessionPath,
} from "../js/routes.ts";

const settingsTabs = [
  "general",
  "roots",
  "tickets",
  "git",
  "terminal",
  "session",
  "prompt",
  "inbox",
];
const parse = (path) => parseRoute(path, settingsTabs);

test("each page and tab reads back from the path it writes", () => {
  const routes = [
    { view: "documents" },
    { view: "plans" },
    { view: "plans", planId: "p1" },
    { view: "plans", tab: "edit", planId: "p1" },
    { view: "plans", tab: "cycles", planId: "p1" },
    { view: "work" },
    { view: "work", ticket: "REV-1206" },
    { view: "work", checkoutId: "d1" },
    { view: "tickets", tab: "tracked" },
    { view: "tickets", tab: "search" },
    { view: "tickets", tab: "tracked", ticket: "REV-7" },
    { view: "directories", tab: "active" },
    { view: "directories", tab: "removed" },
    { view: "checkouts" },
    { view: "settings", tab: "roots" },
    { view: "checkouts", checkoutId: "d1" },
    { view: "pullRequests" },
    { view: "pullRequests", checkoutId: "d1" },
    { view: "tmux" },
    { view: "settings", tab: "tickets" },
    { view: "settings", tab: "git" },
    { view: "settings", tab: "session" },
    { view: "guide" },
  ];
  for (const route of routes) assert.deepEqual(parse(routePath(route)), route);
});

test("settings tabs use their labels in the path", () => {
  assert.equal(routePath({ view: "settings", tab: "git" }), "/settings/git");
  assert.equal(
    routePath({ view: "settings", tab: "session" }),
    "/settings/sign-in",
  );
  assert.equal(
    routePath({ view: "settings", tab: "prompt" }),
    "/settings/prompts",
  );
  assert.equal(
    routePath({ view: "settings", tab: "general" }),
    "/settings/minions",
  );
  // The paths before the tabs were renamed still open them.
  assert.deepEqual(parse("/settings/general"), {
    view: "settings",
    tab: "general",
  });
  assert.deepEqual(parse("/settings/prompt"), {
    view: "settings",
    tab: "prompt",
  });
  assert.equal(routePath({ view: "settings", tab: "tickets" }), "/settings");
});

test("unknown paths and tabs fall back to a page that exists", () => {
  assert.deepEqual(parse("/"), { view: "documents" });
  assert.deepEqual(parse("/nowhere"), { view: "documents" });
  assert.deepEqual(parse("/settings/nope"), {
    view: "settings",
    tab: "tickets",
  });
});

test("ticket identifiers and ids are encoded in the path", () => {
  const path = routePath({ view: "work", ticket: "A B/C" });
  assert.equal(path, "/workspace/tickets/A%20B%2FC");
  assert.deepEqual(parse(path), { view: "work", ticket: "A B/C" });
});

test("document paths carry the full page and the version", () => {
  const location = { documentId: "doc", full: true, versionId: "v1" };
  const path = documentPath(location);
  assert.equal(path, "/documents/doc/full/versions/v1");
  assert.deepEqual(parseDocumentPath(path), location);
  assert.equal(documentPath({}), "/documents");
  assert.deepEqual(parseDocumentPath("/documents/doc"), {
    documentId: "doc",
    full: false,
    versionId: undefined,
  });
  assert.equal(parseDocumentPath("/workspace"), null);
});

test("session paths name the kind and id", () => {
  assert.equal(
    sessionPath({ kind: "shell", sessionId: "s1" }),
    "/sessions/shell/s1",
  );
  assert.equal(
    sessionPath({ kind: "agent", sessionId: "a1" }),
    "/sessions/harness/a1",
  );
  for (const path of ["/sessions/harness/a1", "/sessions/agent/a1"])
    assert.deepEqual(parseSessionPath(path), {
      kind: "agent",
      sessionId: "a1",
    });
  assert.equal(parseSessionPath("/sessions"), null);
  assert.equal(parseSessionPath("/sessions/other/x"), null);
  assert.deepEqual(parse("/sessions/harness/a1"), { view: "tmux" });
});

test("session paths name the Settings and Help views", () => {
  for (const view of ["settings", "help"]) {
    const path = sessionPath({ kind: "agent", sessionId: "a1", view });
    assert.equal(path, `/sessions/harness/a1/${view}`);
    assert.deepEqual(parseSessionPath(path), {
      kind: "agent",
      sessionId: "a1",
      view,
    });
  }
  assert.deepEqual(parseSessionPath("/sessions/shell/s1/other"), {
    kind: "shell",
    sessionId: "s1",
  });
  assert.deepEqual(parse("/sessions/shell/s1/help"), { view: "tmux" });
});

test("links from before paths map to their path", () => {
  assert.equal(legacyHashPath("#workspace"), "/workspace");
  assert.equal(
    legacyHashPath("#workspace?ticket=REV-1"),
    "/workspace/tickets/REV-1",
  );
  assert.equal(
    legacyHashPath("#workspace-directory-d1"),
    "/workspace/checkouts/d1",
  );
  assert.equal(legacyHashPath("#directories-directory-d1"), "/checkouts/d1");
  assert.equal(legacyHashPath("#elsewhere"), null);
  assert.equal(legacyHashPath(""), null);
});

test("plan paths name the plan", () => {
  assert.equal(routePath({ view: "plans", planId: "p1" }), "/plans/p1");
  assert.equal(
    routePath({ view: "plans", tab: "edit", planId: "p1" }),
    "/plans/p1/tickets",
  );
  assert.equal(
    routePath({ view: "plans", tab: "cycles", planId: "p1" }),
    "/plans/p1/cycles",
  );
  assert.deepEqual(parseRoute("/plans/tickets", settingsTabs), {
    view: "plans",
  });
});

test("paths from before Checkouts and Directories map to their path", () => {
  assert.equal(legacyPath("/directories/roots"), "/directories");
  assert.equal(legacyPath("/settings/linear"), "/settings");
  assert.equal(legacyPath("/settings/refresh"), "/settings");
  assert.equal(legacyPath("/settings/github"), "/settings/git");
  assert.equal(legacyPath("/settings/git"), null);
  assert.equal(legacyPath("/settings/guide"), "/guide");
  assert.equal(legacyPath("/settings/root-directories"), "/directories");
  assert.equal(legacyPath("/settings/directories"), "/directories");
  assert.equal(legacyPath("/settings/checkouts"), null);
  assert.equal(legacyPath("/directories"), null);
  assert.equal(legacyPath("/directories/removed"), null);
  assert.equal(legacyPath("/checkouts/removed"), "/directories/removed");
  assert.equal(legacyPath("/directories/d1"), "/checkouts/d1");
  assert.equal(
    legacyPath("/workspace/directories/d1"),
    "/workspace/checkouts/d1",
  );
  assert.equal(legacyPath("/checkouts/d1"), null);
  assert.equal(
    routePath({ view: "settings", tab: "roots" }),
    "/settings/checkouts",
  );
});

test("a Markdown file's path reads back, and only file:/// .md URLs name one", () => {
  const file = "/Users/me/reports/local 36/notes #1.md";
  const path = markdownFilePath(file);
  assert.equal(
    path,
    "/documents/markdown/%2FUsers%2Fme%2Freports%2Flocal%2036%2Fnotes%20%231.md",
  );
  assert.equal(parseMarkdownFilePath(path), file);
  assert.equal(
    parseMarkdownFilePath("/documents/markdown//tmp/a.md"),
    "/tmp/a.md",
  );
  assert.equal(parseMarkdownFilePath("/documents/markdown"), null);
  assert.equal(parseMarkdownFilePath("/documents/abc"), null);
  assert.equal(parseRoute(path, settingsTabs).view, "documents");

  assert.equal(
    markdownFileFromUrl("file:///Users/me/a%20b.md"),
    "/Users/me/a b.md",
  );
  assert.equal(
    markdownFileFromUrl("file:///Users/me/a.MD#top"),
    "/Users/me/a.MD",
  );
  assert.equal(markdownFileFromUrl("file:///Users/me/a.html"), null);
  assert.equal(markdownFileFromUrl("file://host/a.md"), null);
  assert.equal(markdownFileFromUrl("https://example.com/a.md"), null);
});
