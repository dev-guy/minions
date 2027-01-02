---
name: ui-guide
description: "Guidance for building and reviewing user interfaces: layout, keyboard and screen reader support, forms, states, and wording. Use when writing or reviewing markup, styles, or interactive components."
---

# UI guide

Rules for interfaces that work for everyone. Use the repository's design system for components, colors,
type, and spacing, and look its names up instead of guessing. These rules cover what a design system
usually leaves to you.

## Start with the right element

Choose elements for what they do, then style them. A control that acts is a `button`. One that goes
somewhere is a link with a real address. Related choices are a `fieldset` with a `legend`. The browser
then supplies focus, keyboard behavior, and announcements that a styled `div` has to rebuild.

Headings outline the page. Pick the level by structure and change the size with styles.

## Make it work without a mouse

Try the whole flow with only the keyboard:

- Every action can be reached, in an order that matches the screen.
- You can always see where focus is.
- Opening a dialog moves focus into it. Closing it returns focus to whatever opened it, or to a sensible
  neighbor if that is gone.
- Escape closes temporary surfaces.
- Nothing appears only on hover.

## Make it work without sight

- Every control has a name. An icon on its own needs a label; an icon beside text should be hidden from
  assistive technology.
- Images that carry meaning have a text alternative. Decorative ones have an empty one.
- State is exposed as well as shown: expanded, selected, busy, invalid.
- Changes that happen away from focus are announced, sparingly.
- Color is never the only signal, and text contrast meets WCAG AA.

## Forms

- Each field has a visible label. A placeholder isn't one.
- Enter submits.
- An error says how to fix the problem, sits next to its field, and is linked to it in code. After a
  failed submit, focus goes to the first problem.
- Keep what the person typed when something fails.
- Block repeat submits while one is running, and show that it's running.

## Layout

- Let containers set the space between their children, with `gap`, so a component carries no outside
  margin into its next home.
- Allow for long words, long translations, empty content, zoomed text, and narrow screens.
- Don't fix heights around text.
- Respect the reduced-motion setting.

## States and words

Design every state: first use, loading, empty, partial, error, offline, and no permission.

Buttons say what they do ("Delete 3 files", not "OK"). Use sentence case unless the product has another
style. Error text says what happened and what to do next, without blaming anyone. Confirm only actions
that are hard to undo.

## When reviewing

Report who is affected and what they can't do. A person who can't complete a task is a serious defect;
a spacing preference is minor.
