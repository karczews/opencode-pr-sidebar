# Design

## Context

See `proposal.md` - Why. In `tui.tsx`, the expanded `Card` always renders a footer row containing `Refresh`, `Copy URL`, and `Open` action buttons. The active PR value comes from `pr()`, which returns `state().pr` only when the snapshot matches the current directory. Both `open()` and `copy()` already return early when `pr()` is null, and the command palette actions are already gated with `enabled: () => Boolean(pr())`. The existing `noActivePR()` signal only identifies a successful empty lookup, not lookup errors that also leave no PR to act on.

## Goals / Non-Goals

**Goals:**
- Hide `Copy URL` and `Open` whenever no pull request is displayed.
- Keep `Refresh` visible in every expanded state.
- Keep existing button behavior and visibility when a pull request is displayed, including stale retained data.

**Non-Goals:**
- Changing refresh, polling, or empty-versus-error lookup behavior.
- Changing command palette behavior or key bindings.
- Adding disabled-button states or new layout styling.

## Decisions

**Gate the two buttons on `pr()` rather than `noActivePR()` or a new flag.**
`pr()` is the exact value `open()` and `copy()` operate on, so its presence covers every no-PR state in one condition: successful empty result, initial or later lookup failure without retained data, and a cleared merged/closed PR. Retained stale data still produces a non-null `pr()`, so the buttons stay visible there. A `noActivePR()` gate would leave dead `Open` and `Copy URL` buttons on error screens; a new state flag would duplicate existing state.

**Keep the footer row and `Refresh`, conditionally render `Copy URL` and `Open`.**
Inside the footer `<box>`, the `Refresh` button stays unconditional and the other two are wrapped in `<Show when={pr()}>` (or a ternary). Button order remains `Refresh`, `Copy URL`, `Open`, and nothing else in the card changes.

**Do not touch command palette actions.**
They already check `Boolean(pr())`; this change only aligns the visible footer with that existing rule.

**Update the render-test helpers because `Copy URL` is no longer an always-present footer anchor.**
`findButton` currently locates the footer row by finding `Copy URL` and then matching the requested label on that row. In the empty state that anchor is gone, so `findButton` must find a button label independently (for example, matching a span whose text equals the label). `cardBodySpans` is only used on active-PR tests where `Copy URL` remains visible, so it can keep its anchor.

**Rebuild `dist/tui.js` with `npm run compile`.**
The repository tracks the compiled output and checks it with `npm run verify:dist`.

## Risks / Trade-offs

- [Existing test helper fails in the no-PR empty state because it anchors on `Copy URL`] → Update `findButton` to find labels without needing the `Copy URL` anchor, and cover the empty-state refresh click in tests.
- [Hiding rather than disabling makes the footer shift when the PR disappears] → This is the requested behavior; the footer row wraps and `Refresh` remains in place.
- [A refresh error with no retained PR hides `Open`/`Copy URL`] → Correct, because there is no PR URL to open or copy; `Refresh` remains available for retry.
