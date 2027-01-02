import type Quill from "quill";

// Quill names its buttons after formats, like "code-block" and "list: check".
const LABELS: Record<string, string> = {
  ".ql-bold": "Bold",
  ".ql-italic": "Italic",
  ".ql-underline": "Underline",
  ".ql-strike": "Strikethrough",
  '.ql-list[value="ordered"]': "Numbered list",
  '.ql-list[value="bullet"]': "Bulleted list",
  '.ql-list[value="check"]': "Checklist",
  ".ql-blockquote": "Quote",
  ".ql-code-block": "Code block",
  ".ql-link": "Link",
  ".ql-image": "Insert image",
  ".ql-clean": "Clear formatting",
};

// Gives an editor's toolbar controls tooltips, and its buttons matching names
// for screen readers. Does nothing for an editor without a toolbar.
export function labelToolbar(quill: Quill) {
  const toolbar = quill.getModule("toolbar") as
    { container?: HTMLElement | null } | undefined;
  const container = toolbar?.container;
  if (!container) return;
  for (const [selector, label] of Object.entries(LABELS)) {
    const button = container.querySelector<HTMLElement>(`button${selector}`);
    button?.setAttribute("aria-label", label);
    button?.setAttribute("data-tooltip", label);
  }
  container
    .querySelector(".ql-picker.ql-header")
    ?.setAttribute("data-tooltip", "Text style");
}
