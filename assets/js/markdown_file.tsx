import React, { useRef } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { LocalFileFrame } from "./local_file";
import {
  localFileFromUrl,
  localFilePath,
  modifiedClick,
  navigate,
} from "./routes";

// react-markdown drops file: links; keep them so links to other files
// the app can show open here.
const urlTransform = (url: string) =>
  /^file:/i.test(url) ? url : defaultUrlTransform(url);

// The Markdown or JSON file a link points to: a file:/// URL or a path relative to
// the file being shown.
function linkedLocalFile(href: string, from: string) {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) && !/^file:/i.test(href)) return null;
  try {
    return localFileFromUrl(new URL(href, `file://${encodeURI(from)}`).href);
  } catch {
    return null;
  }
}

function components(
  file: string,
  full: boolean,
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
      const linked = linkedLocalFile(href, file);
      if (linked) {
        const path = localFilePath(linked, { full });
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
export function MarkdownFileView({
  file,
  full,
}: {
  file: string;
  full: boolean;
}) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <LocalFileFrame
      file={file}
      full={full}
      body={body}
      bodyClassName="markdown-file-body"
    >
      {(content) => (
        <Markdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeSlug]}
          urlTransform={urlTransform}
          components={components(file, full, body)}
        >
          {content}
        </Markdown>
      )}
    </LocalFileFrame>
  );
}
