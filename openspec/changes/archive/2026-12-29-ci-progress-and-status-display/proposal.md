# Proposal

## Why

The PR card currently shows checks as one flat counts line (`Checks: N passed / N failed / N pending`), a plain `Open` line, and an uncolored review line, so CI progress, failing checks, and status tones take a second look to read. The approved Agentdeck handoff already worked out a clearer CI/PR presentation; adopting its display pieces (CI status line, progress bar, compact counts, failed names on the card, status tones and Draft badge) makes the card scannable at a glance while remaining read-only and using the data we already fetch.

## What Changes

- Show a state dot before the PR number (`green` open, `amber` draft) and a bold amber `Draft` line only when the PR is a draft; remove the standalone `Open` line.
- Color the review decision value (`Approved` green, `Changes requested` red, `Review required` / `No review decision` muted) while keeping `Review: ` muted.
- Replace the flat checks line with a CI status block when checks exist:
  - Status line `CI ⠧ running` (amber, spinner animating only while checks are pending), `CI ✗ failing` (red), or `CI ✓ passing` (green); clicking it opens the grouped All checks preview (replacing the old `Checks:` label target). `No checks reported` stays muted and non-clickable when there are zero checks.
  - Full-width segmented progress bar `[████▓▓▒▒░░]` proportional to passed / failed / pending / skipped counts, with the pending segment pulsing while CI runs.
  - Compact clickable glyph counts `✓ N  ✗ N  ◌ N` plus `⊘ N skipped` only when skipped > 0, each still opening its status-filtered checks preview.
- List up to 3 failed check names on the card (`✗ name`, sanitized, red, hover-underlined) plus `+N more failed`; left-click opens the existing Failed checks preview dialog.
- Show threads as `X unresolved / Y threads` (unresolved amber when > 0, green when 0), with `Y threads` opening a new all-threads preview (`Review threads`) rendered from the existing counts snapshot; `X unresolved` keeps opening the unresolved-only preview, and the command-palette `PR: Preview all comments` action still opens the existing all-comments preview.
- Explicitly unchanged: automatic polling throttles and triggers, merged/closed PR exclusion, `Rerun` / `Copy URL` / `Open` actions and guards, `No active pull request` and `STALE` states, dialogs' modal/Esc/frozen-snapshot behavior, and no new GitHub API calls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-sidebar`: the lifecycle, review, checks aggregate, check-count click target, and comment-count requirements change to the CI status line, segmented progress bar, compact glyph counts, on-card failed check names, colored status tones with Draft badge/dot, and `X unresolved / Y threads` with a review-threads preview mode.

## Impact

- `tui.tsx`: card layout, CI block component with pending-only animation timer, color tones, Draft badge/dot, failed names list, threads row, CI status line click target, and `"threads"` preview dialog title/wiring.
- `model.ts`: pure helpers for CI state, proportional bar segments, review tones, `FAILED_NAMES_LIMIT`, extended `PreviewMode` (`"threads"`) and its markdown renderer.
- `test/model.test.ts`, `test/test-render.test.mjs`: unit tests for new model helpers and markdown mode; render tests updated for removed `Checks:`/`total comments`/`Open` strings and new card behavior, clicks, tones, draft/dot, narrow widths, and timer cleanup.
- `dist/tui.js`, `dist/model.js`: rebuilt via `npm run compile` (`npm run check` runs `verify:dist`).
- `README.md`: walkthrough mock and descriptions updated without touching the `x-release-please` marker blocks.
- No new dependencies, permissions, or network calls; uses the existing authenticated `gh` data and OpenCode `ResolvedTheme` tokens.
