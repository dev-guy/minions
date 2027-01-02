import React, { useEffect } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import guide from "../../docs/user-guide.md";
import { navigate, useLocationPath } from "./routes";

// GitHub's "> [!WARNING]" alerts become a titled callout.
const alertTitles: Record<string, string> = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
};
const source = guide
  .replace(
    /^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\n/gm,
    (_, kind: string) => `> **${alertTitles[kind]}**\n>\n`,
  )
  // react-markdown drops HTML, so an <img> with a width becomes a Markdown image
  // that carries the width in its URL fragment.
  .replace(
    /^<img src="([^"]+)" width="(\d+)" alt="([^"]*)">$/gm,
    "![$3]($1#width=$2)",
  );

// Links to a heading go to its /guide/<section> path.
function GuideLink({
  href = "",
  children,
}: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (href.startsWith("#")) {
    const path = `/guide/${encodeURIComponent(decodeURIComponent(href.slice(1)))}`;
    return (
      <a
        href={path}
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          navigate(path);
        }}
      >
        {children}
      </a>
    );
  }
  // Links to other repository files only work on GitHub, not in the app.
  if (!/^(https?:|mailto:)/.test(href))
    return <span title={`See ${href} in the repository`}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const components: Components = {
  // The guide's title leads with the Minions logo.
  h1: ({ children, id }) => (
    <h1 id={id} className="user-guide-title">
      <img
        src="/images/minion-user-cropped.png"
        width="36"
        height="36"
        alt=""
      />
      {children}
    </h1>
  ),
  a: ({ href, children }) => <GuideLink href={href}>{children}</GuideLink>,
  // Guide images live in docs/images, served by the app at /guide-images.
  img: ({ src = "", alt }) => (
    <img
      src={
        typeof src === "string" && src.startsWith("images/")
          ? `/guide-images/${src.slice("images/".length)}`
          : src
      }
      width={
        typeof src === "string" ? src.match(/#width=(\d+)$/)?.[1] : undefined
      }
      alt={alt ?? ""}
      loading="lazy"
      onError={(event) => {
        event.currentTarget.hidden = true;
      }}
    />
  ),
  table: ({ children }) => (
    <div className="user-guide-table">
      <table>{children}</table>
    </div>
  ),
};

// The /guide page. /guide/<section> scrolls to that heading, on load and after a
// link, Back or Forward.
export default function UserGuide() {
  const here = useLocationPath();
  const section = here.path.match(/^\/guide\/([^/]+)/)?.[1];
  useEffect(() => {
    if (!section) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById(decodeURIComponent(section))
        ?.scrollIntoView({ behavior: "instant", block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [here, section]);
  return (
    <article id="user-guide" className="panel user-guide">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={components}
      >
        {source}
      </Markdown>
    </article>
  );
}
