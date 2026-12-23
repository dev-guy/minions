import assert from "node:assert/strict";
import test from "node:test";
import Delta from "quill-delta";
import {
  documentLinkChanges,
  linkPastedUrls,
} from "../js/document_ticket_links.ts";

const prefix = "https://linear.app/acme/issue/";
const jira = "https://acme.atlassian.net/browse/CORE-47?focusedCommentId=9";
const github = "https://github.com/acme/ops/issues/7#issuecomment-9";
const linear = prefix + "CORE-47/fix?ref=test#comment";
const linked = (insert, link) => ({ insert, attributes: { link } });
const relink = (doc, caret = null, workspace = prefix) =>
  doc.compose(new Delta(documentLinkChanges(doc, workspace, caret)));

test("pasting shortens only recognized URLs, retaining formatting, punctuation and full targets", () => {
  const pr = "https://github.com/acme/ops/pull/8";
  const ops = linkPastedUrls([
    { insert: `See (${jira}), ${github}.\n` },
    { insert: linear, attributes: { bold: true } },
    { insert: ` and ${pr}!` },
  ]);
  assert.deepEqual(ops, [
    { insert: "See (" },
    linked("CORE-47", jira),
    { insert: "), " },
    linked("acme/ops#7", github),
    { insert: ".\n" },
    { insert: "CORE-47", attributes: { bold: true, link: linear } },
    { insert: " and " },
    linked(pr, pr),
    { insert: "!" },
  ]);
  assert.deepEqual(documentLinkChanges(new Delta(ops), prefix, null), []);
});

test("pasted anchors, embeds and code keep their contents", () => {
  const ops = [
    linked(jira, "https://example.org"),
    { insert: { image: "/documents/images/1" } },
    { insert: github, attributes: { code: true } },
    { insert: linear, attributes: { "code-block": true } },
  ];
  assert.deepEqual(linkPastedUrls(ops), ops);
});

test("typed URLs stay long and keep embedded IDs out of the Linear linker", () => {
  const doc = new Delta().insert(jira + " CORE-47 core-47\n");
  const initial = doc.compose(new Delta(documentLinkChanges(doc, prefix)));
  assert.deepEqual(initial.ops, [
    { insert: jira + " " },
    linked("CORE-47", prefix + "CORE-47"),
    { insert: " core-47\n" },
  ]);
  assert.deepEqual(relink(doc, null, null).ops, [
    linked(jira, jira),
    { insert: " CORE-47 core-47\n" },
  ]);
  assert.deepEqual(relink(doc, jira.length).ops, initial.ops);
});

test("positions include embeds, newlines and formatting, and the caret delays linking", () => {
  const doc = new Delta()
    .insert({ image: "/documents/images/1" })
    .insert("📝\n")
    .insert("CORE-", { bold: true })
    .insert("47\n");
  for (const caret of [4, 6, 11])
    assert.deepEqual(documentLinkChanges(doc, prefix, caret), []);
  const updated = relink(doc);
  assert.deepEqual(updated.slice(4, 11).ops, [
    { insert: "CORE-", attributes: { bold: true, link: prefix + "CORE-47" } },
    linked("47", prefix + "CORE-47"),
  ]);
  assert.deepEqual(documentLinkChanges(updated, prefix, null), []);
});

test("code lines and existing links including partial links are never overwritten", () => {
  const doc = new Delta()
    .insert(jira + " CORE-47")
    .insert("\n", { "code-block": true })
    .insert("CORE-47", { link: jira })
    .insert(" ")
    .insert("CORE-47", { link: linear })
    .insert(" ")
    .insert("CORE-47", { link: "https://linear.app/other/issue/CORE-2" })
    .insert(" ")
    .insert("CORE-")
    .insert("47", { link: github })
    .insert(" ")
    .insert("https://example.org/")
    .insert("CORE-47", { link: jira })
    .insert("\n");
  assert.deepEqual(documentLinkChanges(doc, prefix, null), []);
});

test("editing a short Linear auto-link retargets it and removes leftover links", () => {
  const old = { link: prefix + "CORE-47" };
  const doc = new Delta()
    .insert("47", old)
    .insert(" ")
    .insert("CORE-", old)
    .insert("49", { ...old, bold: true })
    .insert("\n");
  assert.deepEqual(relink(doc).ops, [
    { insert: "47 " },
    linked("CORE-", prefix + "CORE-49"),
    { insert: "49", attributes: { bold: true, link: prefix + "CORE-49" } },
    { insert: "\n" },
  ]);
});

test("scoped IDs use their registered system and never fall through to Linear", () => {
  const systems = [
    { id: "1", provider: "jira", scope: "acme.atlassian.net" },
    { id: "2", provider: "github", scope: "acme/ops" },
  ];
  const doc = new Delta().insert(
    "acme/CORE-47 acme/ops#7 other/CORE-47 CORE-47\n",
  );
  const result = doc.compose(
    new Delta(documentLinkChanges(doc, prefix, null, systems)),
  );
  assert.deepEqual(result.ops, [
    linked("acme/CORE-47", "https://acme.atlassian.net/browse/CORE-47"),
    { insert: " " },
    linked("acme/ops#7", "https://github.com/acme/ops/issues/7"),
    { insert: " other/CORE-47 " },
    linked("CORE-47", prefix + "CORE-47"),
    { insert: "\n" },
  ]);
});

test("file URLs link when pasted or typed, but not without an absolute path", () => {
  const file =
    "file:///Users/me/.page-lab/reports/whole-gemini/local-36/boundary-work.html";
  assert.deepEqual(linkPastedUrls([{ insert: `Open ${file}.` }]), [
    { insert: "Open " },
    linked(file, file),
    { insert: "." },
  ]);
  assert.deepEqual(linkPastedUrls([{ insert: "file://host/x" }]), [
    { insert: "file://host/x" },
  ]);
  assert.deepEqual(relink(new Delta().insert(`see ${file}\n`)).ops, [
    { insert: "see " },
    linked(file, file),
    { insert: "\n" },
  ]);
});
