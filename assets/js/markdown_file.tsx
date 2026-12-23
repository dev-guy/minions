import React, { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { headers } from "./api";
import { CopyIconButton } from "./checkout_path";
import {
  markdownFileFromUrl,
  markdownFilePath,
  modifiedClick,
  navigate,
} from "./routes";

type MarkdownFile = { path: string; name: string; content: string };

async function loadMarkdownFile(file: string): Promise<MarkdownFile> {
  const response = await fetch(
    `/markdown-files?path=${encodeURIComponent(file)}`,
    { headers: headers() },
  );
  const result = (await response.json().catch(() => ({}))) as Partial<
    MarkdownFile & { error: string }
  >;
  if (!response.ok || typeof result.content !== "string")
    throw new Error(result.error || "Could not read the file");
  return result as MarkdownFile;
}

// react-markdown drops file: links; keep them so links to other Markdown
// files can open here.
const urlTransform = (url: string) =>
  /^file:/i.test(url) ? url : defaultUrlTransform(url);

// The Markdown file a link points to: a file:/// URL or a path relative to
// the file being shown.
function linkedMarkdownFile(href: string, from: string) {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) && !/^file:/i.test(href)) return null;
  try {
    return markdownFileFromUrl(new URL(href, `file://${encodeURI(from)}`).href);
  } catch {
    return null;
  }
}

function components(
  file: string,
  body: React.RefObject<HTMLDivElement | null>,
) {
  return {
    a: ({ href = "", children }) => {
      if (href.startsWith("#"))
        return (
          <a
            href={href}
            onClick={(event) => {
              const id = decodeURIComponent(href.slice(1));
              const heading = body.current?.querySelector(
                `[id="${CSS.escape(id)}"]`,
              );
              if (!heading) return;
              event.preventDefault();
              heading.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            {children}
          </a>
        );
      const linked = linkedMarkdownFile(href, file);
      if (linked) {
        const path = markdownFilePath(linked);
        return (
          <a
            href={path}
            title={linked}
            onClick={(event) => {
              if (modifiedClick(event)) return;
              event.preventDefault();
              navigate(path);
            }}
          >
            {children}
          </a>
        );
      }
      if (/^(https?:|mailto:)/i.test(href))
        return (
          <a href={href} target="_blank" rel="noreferrer">
            {children}
          </a>
        );
      // Browsers won't open other local files from a web page.
      return (
        <span className="markdown-file-dead-link" title={href}>
          {children}
        </span>
      );
    },
    // Only web images load; a local one would need the file: URL.
    img: ({ src, alt }) =>
      typeof src === "string" && /^https?:/i.test(src) ? (
        <img src={src} alt={alt ?? ""} loading="lazy" />
      ) : (
        <span className="markdown-file-missing-image" title={String(src ?? "")}>
          {alt || "Image"}
        </span>
      ),
    table: ({ children }) => (
      <div className="user-guide-table">
        <table>{children}</table>
      </div>
    ),
  } satisfies Components;
}

// A Markdown file from this machine, read-only.
export function MarkdownFileView({ file }: { file: string }) {
  const body = useRef<HTMLDivElement>(null);
  const loaded = useQuery({
    queryKey: ["markdown-file", file],
    queryFn: () => loadMarkdownFile(file),
    retry: false,
  });
  const name = file.split("/").pop() || file;

  return (
    <div className="markdown-file-page">
      <article
        id="markdown-file"
        className="panel markdown-file"
        aria-labelledby="markdown-file-heading"
      >
        <header className="markdown-file-header">
          <div className="markdown-file-title">
            <h2 id="markdown-file-heading">{name}</h2>
            <span className="markdown-file-badge">Read-only</span>
          </div>
          <div className="markdown-file-path">
            <code title={file}>{file}</code>
            <CopyIconButton
              text={file}
              label="Copy path"
              tooltip="Copy the file's path"
            />
          </div>
        </header>
        <div
          ref={body}
          id="markdown-file-body"
          className="markdown-file-body"
          tabIndex={0}
          aria-busy={loaded.isPending}
        >
          {loaded.isPending ? (
            <p role="status" className="markdown-file-status">
              Loading {name}…
            </p>
          ) : loaded.isError ? (
            <div role="alert" className="markdown-file-status">
              {loaded.error.message}{" "}
              <button type="button" onClick={() => void loaded.refetch()}>
                Retry
              </button>
            </div>
          ) : (
            <Markdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeSlug]}
              urlTransform={urlTransform}
              components={components(file, body)}
            >
              {loaded.data.content}
            </Markdown>
          )}
        </div>
      </article>
    </div>
  );
}
