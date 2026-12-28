# Tasks

## 1. Setup

- [x] 1.1 Confirm the baseline passes on `feat/redesign` before editing: run `npm run check` (run `npm ci` first if `node_modules` is missing) and `openspec validate ci-progress-and-status-display --strict`; both must exit 0

## 2. Model helpers and unit tests

- [x] 2.1 Add unit tests in `test/model.test.ts` for `ciStateOf` (`none`, `running`, `failing`, `passing`, including pending-over-failed precedence and skipped-only counts), `REVIEW_TONE` for all four decisions, `FAILED_NAMES_LIMIT`, and `ciBarSegments` invariants: exact cell sum `=== W`, at least one cell per nonzero status when `W >= K`, zero-count statuses omitted, fixed passed/failed/pending/skipped order, and edge widths `0`, negative, `1`, `2`, `3`, `4`, `28`, plus skewed ratios such as `99:1:1`. Verify the new tests fail before implementation
- [x] 2.2 Implement `ciStateOf`, `ciBarSegments`, `REVIEW_TONE`, and `FAILED_NAMES_LIMIT` in `model.ts` using the design's base-cell plus largest-remainder allocation; verify `npm test` and `npm run typecheck` pass
- [x] 2.3 Add unit tests in `test/model.test.ts` for the `"threads"` preview markdown: includes resolved and unresolved review threads, excludes general comments and reviews, shows the truncation notice when fetched threads are fewer than `totals.threads`, shows `No review threads.` when none exist, and keeps UTC timestamps, sanitized bodies, and unclosed-fence containment. Verify the new tests fail before implementation
- [x] 2.4 Extend `PreviewMode` with `"threads"` and implement the `"threads"` branch of `commentPreviewMarkdown` in `model.ts` using existing `threadMarkdown` and `truncationLine` helpers; verify `npm test` and `npm run typecheck` pass

## 3. PR line state dot, Draft badge, and review tones

- [x] 3.1 Update conflicting assertions in `test/test-render.test.mjs` for the removed standalone `Open` line and add render tests for: green dot before `#<number>` on open non-draft PRs, amber dot plus bold amber `Draft` line on drafts, absence of a standalone `Open` line in both cases, and colored review values (`Approved` green/`Changes requested` red/`Review required` and `No review decision` muted) with the review line not clickable. Verify the new tests fail against the current `tui.tsx`
- [x] 3.2 Implement the state dot, Draft badge line (only when `isDraft`), removal of the standalone lifecycle line and unused `lifecycleTone`, and `REVIEW_TONE`-based review coloring in `tui.tsx` while keeping `#<number>` link and title behavior unchanged; verify `npm run test:render` and `npm run typecheck` pass

## 4. CI status block

- [x] 4.1 Update `test/test-render.test.mjs` fixtures/helpers and assertions for the removed `Checks:` label and flat counts line, then add render tests for: `CI ⠧ running`/`CI ✗ failing`/`CI ✓ passing` states with correct colors and pending-over-failed precedence, spinner glyph present while pending, bar glyphs (`█`, `▓`, `▒`, `░`) fitting one line inside `[` `]` at 100 and 24 columns with counts summing to inner width, skipped glyph count shown only when skipped > 0, glyph count targets opening their filtered previews (and non-left clicks ignored), `CI` status line opening the grouped all-checks dialog, `No checks reported` muted/non-clickable with no bar or counts, failed names capped at 3 plus `+N more failed` with control/bidi sequences stripped, clicking a failed name or overflow opening the Failed checks dialog without launching the browser, and the pending timer stopping when checks settle, the card collapses, or the plugin unloads. Verify the new tests fail against the current `tui.tsx`
- [x] 4.2 Implement the CI block in `tui.tsx`: `ciStateOf`-driven status line with local 100 ms pending-only `tick` timer and `onCleanup`, measured-width segmented bar (track `"resized"` signal with 28-cell fallback, no wrap, pulsing `▒` blended from warning toward background), compact clickable glyph `CountTarget`s with two-space separators, clickable `CI` line opening `onPreviewChecks("all")`, and failed names/overflow rows opening `onPreviewChecks("failed")`; verify `npm run test:render` and `npm run typecheck` pass

## 5. Threads summary, review-threads preview, and README

- [x] 5.1 Update `test/test-render.test.mjs` assertions for `total comments` and add render tests for: `X unresolved / Y threads` wording with amber unresolved when > 0 and green when 0, `0+ unresolved` lower-bound label preserved, clicking `X unresolved` opening the unresolved preview, clicking `Y threads` opening the `Review threads` dialog (resolved and unresolved threads present, general comments/reviews absent, truncation notice, `No review threads.` empty state, Escape close, frozen snapshot/stale meta), and palette `PR: Preview all comments` still opening `All comments`. Verify the new tests fail against the current `tui.tsx`
- [x] 5.2 Implement the `X unresolved / Y threads` row with `CountTarget`s and tone colors, and wire `"threads"` into `PREVIEW_TITLES` and `openCommentPreview`/`onPreview` in `tui.tsx`; verify `npm run test:render` and `npm run typecheck` pass
- [x] 5.3 Update `README.md` walkthrough mock and steps for the full redesigned card (dot/Draft badge, review tones, CI status line/bar/glyph counts/failed names, `X unresolved / Y threads`, review-threads preview, and palette all-comments behavior), leaving the `x-release-please` marker blocks byte-for-byte intact; verify with `git diff README.md` that only intended lines changed

## 6. Build artifacts and integration check

- [x] 6.1 Run `npm run compile` to regenerate `dist/tui.js` and `dist/model.js`; verify `npm run verify:dist` exits 0
- [x] 6.2 Run `npm run check` (format, lint, import checks, typecheck, `verify:dist`, model tests, registration test, headless render tests) and verify it exits 0
- [x] 6.3 Run `openspec validate ci-progress-and-status-display --strict` and verify it passes with no warnings

## Workflow follow-up

- Archive the change with OpenSpec after implementation and review satisfy the project's requirements.
- Verify the archived `openspec/specs/pr-sidebar/spec.md` contains the updated requirements.
