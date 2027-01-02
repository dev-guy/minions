import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatJson, lineBlocks } from "./json_format";
import { LocalFileFrame } from "./local_file";
import {
  defaultTerminalPreferences,
  terminalFontFamily,
  useTerminalSettings,
} from "./terminal_settings";

const BLOCK_SIZE = 100_000;

// Adds blocks as the reader nears the end, since a file may have millions of
// lines.
function JsonText({
  content,
  body,
}: {
  content: string;
  body: React.RefObject<HTMLDivElement | null>;
}) {
  const { blocks, error } = useMemo(() => {
    const { text, error } = formatJson(content);
    return { blocks: lineBlocks(text, BLOCK_SIZE), error };
  }, [content]);
  const font = useTerminalSettings().data || defaultTerminalPreferences;
  const [shown, setShown] = useState(1);
  const end = useRef<HTMLParagraphElement>(null);
  const more = shown < blocks.length;

  useEffect(() => {
    if (!more || !end.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          setShown((count) => count + 1);
      },
      { root: body.current, rootMargin: "0px 0px 2000px 0px" },
    );
    observer.observe(end.current);
    // Observing again after each block reports whether the end is still near.
    return () => observer.disconnect();
  }, [body, more, shown]);

  return (
    <>
      {error && (
        <p role="status" className="json-file-invalid">
          This couldn’t be formatted as JSON, so it’s shown as it is on disk.{" "}
          {error}
        </p>
      )}
      <pre
        id="json-file-text"
        style={{
          fontFamily: terminalFontFamily(font.font_family),
          fontSize: font.font_size,
        }}
      >
        {blocks.slice(0, shown).map((block, index) => (
          <span key={index} className="json-file-block">
            {block}
          </span>
        ))}
      </pre>
      {more && (
        <p ref={end} className="local-file-status">
          Scroll for more…
        </p>
      )}
    </>
  );
}

// A JSON file from this machine, indented and read-only, in the terminal's font.
export function JsonFileView({ file, full }: { file: string; full: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <LocalFileFrame
      file={file}
      full={full}
      body={body}
      bodyClassName="json-file-body"
    >
      {(content) => <JsonText content={content} body={body} />}
    </LocalFileFrame>
  );
}
