import React from "react";
import { useQuery } from "@tanstack/react-query";
import { headers } from "./api";
import { CopyIconButton } from "./checkout_path";
import { FullPageToggle, useFullPage } from "./full_page";
import { localFilePath, navigate } from "./routes";

type LocalFile = { path: string; name: string; content: string };

// Larger files aren't read again each time the window regains focus.
const REFRESH_LIMIT = 2 * 1024 * 1024;

async function loadLocalFile(file: string): Promise<LocalFile> {
  const response = await fetch(
    `/local-files?path=${encodeURIComponent(file)}`,
    { headers: headers() },
  );
  const result = (await response.json().catch(() => ({}))) as Partial<
    LocalFile & { error: string }
  >;
  if (!response.ok || typeof result.content !== "string")
    throw new Error(result.error || "Could not read the file");
  return result as LocalFile;
}

// A file from this machine, read-only: its name and path on one line above its
// content.
export function LocalFileFrame({
  file,
  full,
  body,
  bodyClassName,
  children,
}: {
  file: string;
  // Fills the window, above the rest of the app.
  full: boolean;
  body: React.RefObject<HTMLDivElement | null>;
  bodyClassName: string;
  children: (content: string) => React.ReactNode;
}) {
  const loaded = useQuery({
    queryKey: ["local-file", file],
    queryFn: () => loadLocalFile(file),
    retry: false,
    refetchOnWindowFocus: (query) =>
      (query.state.data?.content.length ?? 0) <= REFRESH_LIMIT,
  });
  const name = file.split("/").pop() || file;

  const setFull = (next: boolean) =>
    navigate(localFilePath(file, { full: next }));
  useFullPage(full, () => setFull(false));

  return (
    <div className={`local-file-page${full ? " local-file-page-full" : ""}`}>
      <article
        id="local-file"
        className="panel local-file"
        aria-labelledby="local-file-heading"
      >
        <header className="local-file-header">
          <FullPageToggle
            id="local-file-full-page"
            on={full}
            tooltip="Show the file in the whole window"
            onChange={setFull}
          />
          <div className="local-file-title">
            <h2 id="local-file-heading">{name}</h2>
            <span className="local-file-badge">Read-only</span>
          </div>
          <div className="local-file-path">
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
          id="local-file-body"
          className={`local-file-body ${bodyClassName}`}
          tabIndex={0}
          aria-busy={loaded.isPending}
        >
          {loaded.isPending ? (
            <p role="status" className="local-file-status">
              Loading {name}…
            </p>
          ) : loaded.isError ? (
            <div role="alert" className="local-file-status">
              {loaded.error.message}{" "}
              <button type="button" onClick={() => void loaded.refetch()}>
                Retry
              </button>
            </div>
          ) : (
            children(loaded.data.content)
          )}
        </div>
      </article>
    </div>
  );
}
