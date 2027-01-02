// Dropping files on a terminal pastes their paths, quoted for the shell.

// Whether a drag carries something the terminal turns into paths.
export function dragHasPaths(types: readonly string[]): boolean {
  return types.includes("Files") || types.includes("text/uri-list");
}

// The full paths in a drag's text/uri-list. Some apps, such as code editors,
// list file:// URLs; Finder doesn't, and browsers hide its files' paths.
export function droppedPaths(uriList: string): string[] {
  return uriList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .flatMap((line) => {
      try {
        const url = new URL(line);
        if (url.protocol !== "file:") return [];
        // A file URL on another host isn't a path on this machine.
        if (url.host && url.host !== "localhost") return [];
        return [decodeURIComponent(url.pathname)];
      } catch {
        return [];
      }
    });
}

// Single-quoted for POSIX shells: one argument, whatever the name holds.
export function shellQuote(path: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(path)
    ? path
    : `'${path.replace(/'/g, `'\\''`)}'`;
}

// Space-separated quoted paths, with a trailing space for the next argument.
export function pastedPaths(paths: string[]): string {
  return paths.length ? `${paths.map(shellQuote).join(" ")} ` : "";
}

// Keeps a copy of a dropped file on the server and returns the copy's path.
export async function uploadDroppedFile(
  file: File,
  headers: Record<string, string>,
): Promise<string> {
  const body = new FormData();
  body.append("file", file, file.name);
  const response = await fetch("/terminal/drops", {
    method: "POST",
    headers,
    body,
  });
  const result = (await response.json().catch(() => ({}))) as {
    path?: string;
    error?: string;
  };
  if (!response.ok || !result.path)
    throw new Error(result.error || `Could not copy ${file.name}`);
  return result.path;
}
