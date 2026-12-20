# Tasks

## 1. Model layer: classification, grouping, and link targets

- [x] 1.1 Export the per-entry check classifier and add a grouping helper returning entries per status in card order (passed, failed, pending, skipped); reimplement `summarizeChecks` on top of it so counts and groups share one code path. Verify with unit tests in `test/model.test.ts` covering the full classification matrix: `StatusContext` SUCCESS/FAILURE/ERROR/SKIPPED/EXPECTED, `CheckRun` non-COMPLETED → pending, SUCCESS → passed, SKIPPED/NEUTRAL → skipped, each failed conclusion → failed, unknown/missing conclusion → pending; and grouped lengths summing to the rollup length.
- [x] 1.2 Extend `CheckEntry` with optional `detailsUrl`/`targetUrl`, retain both in `parsePRData`, and add a link-target helper that returns a check's target only when it parses as https with no credentials and no whitespace/control characters. Verify with unit tests: `parsePRView` retains both fields when present, and the helper accepts valid https targets while rejecting http, credentialed, whitespace/control-bearing, and missing targets.

## 2. Card targets and checks preview dialog

- [x] 2.1 Give `CountTarget` an optional resting color (hover behavior unchanged). Replace the single checks `<text>` with a wrapping row: `Checks:` label target, distinct passed/failed/pending targets (failed resting in warning color when > 0), skipped target only when > 0, and plain separators; the zero-checks case renders plain `No checks reported` with no targets. Verify the concatenated visible text still equals the existing `checksLineOf` wording asserted by current render tests.
- [x] 2.2 Extract a shared preview dialog shell (title, `Close (esc)`, meta line, modal escape layer, scrollbox) from `CommentPreviewDialog` and recompose the comment dialog on it unchanged. Add `ChecksPreviewDialog` with plain rows: status-filtered rows, or all checks under per-status headings in card order with empty groups omitted; each row shows the cleaned name/context (fallback `Unknown check`), raw status/conclusion/state tokens, and the validated target URL as a terminal hyperlink when present. Verify the pre-existing comment-preview render tests still pass unchanged after the extraction.
- [x] 2.3 Add `openChecksPreview` in `setup` mirroring `openCommentPreview`: freeze the current snapshot's rollup (grouped/filtered), PR title/number meta, checked freshness, and stale flag at open time; `clearSelection()` → `dialog.show()` → `dialog.set({size:"xlarge", centered:true})`; validate row targets through `checkLinkOf`. Verify via render tests that dialog events occur in that order and that a refresh behind the open dialog does not mutate its rendered rows.
- [x] 2.4 Add render tests in `test/test-render.test.mjs` (extending `PR_VIEW` fixtures for pending, skipped, `StatusContext`, and target-bearing entries) covering: distinct label/count targets each opening exactly one dialog; hover affordance with no layout shift; right/middle clicks ignored; skipped target absent at zero and present above zero; `No checks reported` inert (zero-check rollup case); filtered dialog showing only that status with names and raw tokens; grouped dialog headings in card order omitting empty groups; zero-count filtered dialog showing the per-status empty message; unknown-conclusion completed run appearing under pending with raw tokens; Esc and Close dismissing with selection cleared and sidebar unchanged; stale snapshot meta; and targets wrapping at 24-column width. Verify with `npm run test:render`.

## 3. Clickable check links

- [x] 3.1 Render each check's validated link target as a clickable terminal hyperlink in its row (no separate open button); left-clicking the link opens that run via `openBrowser` with the fallback toast, leaving the dialog open; rows without a valid target render no hyperlink and no URL text. Verify in render tests with stubbed launchers: two same-name rows link to their distinct URLs (terminal link ids present) and each launches its own target, a StatusContext targetUrl likewise, a failed launch surfaces the fallback toast with the URL, and target-less or invalid-target rows render no link and no URL text (`npm run test:render`).

## 4. Integration verification

- [x] 4.1 Regenerate `dist` (`npm run compile`) and run the full gate `npm run check` (format, lint, import check, typecheck, dist verification, model tests, registration test, render tests); verify it passes with a clean dist diff.
- [x] 4.2 Audit the delta spec scenario-by-scenario against the new tests (clickable counts, filtered/grouped preview, empty and unknown-conclusion cases, clickable check links, modified counts/dismiss/snapshot requirements) and verify every scenario is exercised by at least one named test.

## Workflow follow-up

- Get the change reviewed and merged, then archive it with `openspec archive` (syncing the delta into `openspec/specs/pr-sidebar/spec.md`).
- Reference the archive in issue #19 on completion.
