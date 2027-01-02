import { useState } from "react";

// A filter remembered in this browser.
export function useStoredFilter(key: string) {
  const [value, setState] = useState(() => {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  });
  const setValue = (value: string) => {
    setState(value);
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      /* Filtering still works when browser storage is unavailable. */
    }
  };
  return [value, setValue] as const;
}
