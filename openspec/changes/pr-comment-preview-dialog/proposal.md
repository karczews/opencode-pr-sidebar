# Proposal

## Why

The sidebar card currently shows `X unresolved / Y total comments` as inert text, so anyone reviewing a pull request from OpenCode has to leave the TUI or open GitHub in a browser to read the discussion. The counts already tell the user there is something to look at; making them the entry point to a preview keeps the review loop inside the sidebar.

## What Changes

- Split the comment-count line into two distinct left-click targets: the unresolved review-thread count and the total-comment count (general comments, reviews, and review threads). Each target gets a hover affordance that does not change layout and the row wraps at narrow widths, using the same left-button `onMouseUp` pattern as the existing link and action buttons. When the review-thread page is capped, the unresolved count is marked as a lower bound (for example `4+ unresolved`).
- Clicking the unresolved count opens a centered, xlarge preview dialog containing only unresolved review threads. Clicking the total count opens the same dialog with all comments: general comments, reviews, and review threads (resolved and unresolved). Both previews are also reachable from command palette commands.
- Render preview content in a scrollable markdown view inside the host dialog (`context.ui.dialog.show` plus `dialog.set({ size: "xlarge", centered: true })`, following the `SkillPreviewDialog` pattern). Clear any renderer selection before showing, register a dialog-owned `modal` keymap layer for Esc, and provide a close affordance. Dismissing clears selection and closes the dialog. The dialog header shows PR identity and snapshot freshness, marking retained data with the stale refresh error. No preview text is added as a toast or to the sidebar, and opening/closing causes no sidebar layout shift. Bodies are sanitized with terminal controls removed and unclosed code fences contained, and creation times are shown in UTC.
- Extend the existing counts GraphQL request to return what the preview needs: general comment and review bodies with author and creation time, review state, review-thread path and resolved state, and thread replies with their authors and bodies. Keep total counts for the card and cap fetched nodes at fixed page sizes; when a collection is truncated, show the fetched items with an explicit notice rather than silently pretending the list is complete. If the full response exceeds the fetch buffer, retry with reduced page caps so counts and a truncated preview still refresh.
- Handle preview empty and error states explicitly: an empty filter shows a clear message in the dialog; a failed or malformed comment-data request uses the existing error/stale-data behavior and never invents empty or partial preview data as if it succeeded.
- Update the README walkthrough to mention that the comment counts open the preview.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-sidebar`: The `Display comment counts` requirement changes so the two counts are separately clickable with hover affordance while preserving the displayed counts. New requirements cover the comment preview dialog: unresolved-only versus all-comment filtering, rendered comment context, safe body/timestamp rendering, empty/truncated/oversized/error states, dismissal, keyboard command access, and no sidebar layout change.

## Impact

- `model.ts`: Extended GraphQL query, fetch/parse types and parser for comment preview data; pure markdown/preview content helpers and tests for parsing, filtering, truncation, and empty states. Existing monitor error/stale semantics are reused.
- `tui.tsx`: Clickable count segments in `PrCard`, plus a dialog preview component using `context.ui.dialog`, `context.keymap.layer`, `context.renderer.clearSelection`, `scrollbox`, `markdown`, and `SyntaxStyle`. Value-importing `SyntaxStyle` from `@opentui/core` requires updating the dist build mapping so the packaged entry still uses `opentui:runtime-module:*` imports.
- `scripts/compile.mjs`, `dist/tui.js`, `dist/model.js`: Build mapping and regenerated dist artifacts if `@opentui/core` becomes a runtime import.
- `test/model.test.ts`, `test/test-render.test.mjs`, `test/tui-register.test.mjs`: Updated fixtures/harnesses (dialog, keymap, selection clearing) and coverage for click targets, hover, dialog content/filtering/dismissal, empty/truncated/error behavior, and layout stability.
- `README.md`: Walkthrough note for the clickable counts and preview.
- No new dependencies and no breaking changes to PR selection, lifecycle handling, or command palette entries.
