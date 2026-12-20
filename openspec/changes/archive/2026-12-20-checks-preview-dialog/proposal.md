# Proposal

## Why

The sidebar card shows only aggregate check counts (`Checks: N passed / M failed / K pending`), so identifying *which* check failed — and opening that specific run — requires leaving the TUI for GitHub. The rollup data needed for per-check detail is already fetched for the counts; only the presentation discards it (issue #19).

## What Changes

- Make each check count (`passed`, `failed`, `pending`, and `skipped` when present) a distinct left-clickable target with a hover affordance; clicking a count opens a preview dialog filtered to that status. Clicking the `Checks` label opens all checks grouped by status. `No checks reported` remains plain, non-clickable text.
- Add a checks preview dialog (centered xlarge, own escape layer, scrollable plain rows) showing each check's name/context, its raw status/conclusion/state, and — when available and valid — its link target as visible text.
- Add a per-row `Open` affordance next to each check that has a valid link target, opening that specific run in the browser (reusing the existing browser-launch fallback behavior); the dialog stays open afterwards. Rows without a valid target show no affordance.
- Retain `detailsUrl`/`targetUrl` from the already-fetched `statusCheckRollup` payload (currently stripped during parsing); no additional GitHub fetch.
- The dialog identifies the pull request, shows the snapshot's checked freshness, and marks retained stale data as stale — freezing the snapshot at open time, consistent with the comment previews.
- Modify `Display checks aggregate counts` to drop its "no per-check names in this change" limitation.

## Capabilities

### New Capabilities

<!-- None. This extends the existing pr-sidebar capability. -->

### Modified Capabilities

- `pr-sidebar`: `Display checks aggregate counts` loses its no-per-check-names limitation; new requirements for clickable check counts, status-filtered/grouped checks preview, and opening a check run from the preview. The existing preview snapshot-context and dismissal requirements are extended to cover the checks preview.

## Impact

- `model.ts`: extend `CheckEntry` with `detailsUrl`/`targetUrl` and retain them in `parsePRData`; export per-entry status classification and grouping/filtering helpers so dialog groups cannot disagree with the card counts; URL validation helper for link targets.
- `tui.tsx`: split the checks line into a `Checks:` label target plus per-status `CountTarget`s (failed keeps its warning resting color); add a checks preview dialog reusing the comment-preview dialog shell pattern (modal escape, close affordance, scrollbox, stale meta) with plain rows and per-row Open targets wired to `openBrowser`.
- Tests: `test/model.test.ts` for classification/grouping/URL handling; `test/test-render.test.mjs` for distinct click targets, hover without layout shift, filtered/grouped/open-row dialog content, dismissal, stale meta, and narrow-width wrapping.
- No new GitHub calls, dependencies, or breaking changes. No command-palette action in this change.
