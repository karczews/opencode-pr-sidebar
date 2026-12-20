# Tasks

## 1. Setup

- [x] 1.1 Confirm `npm run check` passes on the current branch before any change; run `npm ci` first if `node_modules` is missing. Verify exit code 0

## 2. Model: bounded comment data and preview helpers

- [x] 2.1 In `model.ts`, extend the counts GraphQL query and fetch call to return capped preview data: `comments(first: 100)` nodes with author/createdAt/body, `reviews(first: 100)` nodes with author/state/createdAt/body, and `reviewThreads(first: 100)` nodes with `isResolved`, `path`, and nested `comments(first: 50)` nodes with author/createdAt/body, keeping every `totalCount`. Export the caps as named constants and raise the counts `gh` `maxBuffer` so bodies cannot truncate stdout. Verify `test/model.test.ts` asserts the exact query fields/caps and `maxBuffer` through the fetch-helper test
- [x] 2.2 Extend `PullRequest` and the comment parser in `model.ts` to return preview data (general comments, reviews, threads with ordered replies, and totals/truncation metadata) while preserving `unresolvedThreads` as the fetched unresolved-thread count and `totalComments = comments + reviews + threads` totals. Normalize missing authors to `unknown`, add multiline body cleaning that preserves newlines/tabs while stripping control/escape/OSC/bidi sequences, and reject malformed payloads. Verify new and updated `test/model.test.ts` parser tests cover authors, paths, timestamps, bodies, replies, resolved state, null authors, truncation metadata, empty lists, malformed payloads, and sanitized multiline bodies
- [x] 2.3 Add pure preview markdown/filter helpers in `model.ts` for `unresolved` and `all` modes: unresolved-only threads, all-mode sections for general comments/reviews/review threads with review state, path, resolved state, authors, UTC-formatted creation times, bodies/replies, explicit truncation notices when fetched nodes are fewer than `totalCount`, and explicit empty messages. Verify `test/model.test.ts` tests filtering, ordering, reply context, truncation text, empty messages, and sanitized bodies
- [x] 2.4 Confirm `createMonitor` publishes preview data with the PR snapshot and keeps the last good data on failed refreshes; update monitor fixtures in `test/model.test.ts` and add assertions that preview data is present after success and retained/marked as failure behavior on later errors. Verify `npm test` passes

## 3. UI: clickable counts and comment preview dialog

- [x] 3.1 In `tui.tsx` `PrCard`, replace the single comment-count `<text>` with a row of two separate left-clickable renderable segments (`N unresolved` and `M total comments`) plus an inert `" / "` separator so the rendered text stays identical. Add hover state per segment using attributes/color only (no width/padding/border changes), ignore non-left mouse buttons, stop propagation, and pass an `onPreview(mode)` prop from `setup` that captures the current PR snapshot. Verify render tests assert unchanged frame text, hover styling changes without layout change, unresolved vs total clicks call the right mode, non-left clicks do nothing, and PR-link/collapse behavior is unaffected
- [x] 3.2 Implement the `CommentPreviewDialog` flow in `tui.tsx`: open with `context.renderer.clearSelection()`, then `context.ui.dialog.show(() => ...)`, then `context.ui.dialog.set({ size: "xlarge", centered: true })`; render a fixed header with clickable close/`esc` and a `scrollbox` containing `<markdown>` using a `SyntaxStyle` built from `theme.markdown` with `useRenderer()` scene ownership and cleanup on theme change/unmount; register a dialog-owned `keymap.layer` with `mode: "modal"`, priority `10`, and `escape` closing via `clearSelection()` + `dialog.clear()`. Update the test harnesses in `test/test-render.test.mjs` and `test/tui-register.test.mjs` for dialog, renderer selection clearing, and modal layer capture. Verify render tests cover xlarge/centered `dialog.set` after show, selection cleared before show, unresolved-only vs all dialog content, empty/truncated states, modal layer registration, Escape and close dismissal, and that no sidebar text/frame/layout changes occur
- [x] 3.3 Update `README.md` walkthrough to note that clicking the unresolved or total count opens the comment preview dialog, leaving the `x-release-please` marker block untouched. Verify `git diff README.md` shows only the walkthrough/step changes

## 4. Build and integration checks

- [x] 4.1 Add the `@opentui/core` runtime-module mapping to `scripts/compile.mjs` (`opentui:runtime-module:%40opentui%2Fcore`), run `npm run compile`, and verify `npm run verify:dist` exits 0 with regenerated `dist/tui.js` and `dist/model.js`
- [x] 4.2 Run the full `npm run check` (format, lint, import check, typecheck, dist verification, model tests, registration test, render tests) and verify it exits 0

## 5. Review follow-up

- [x] 5.1 Mark capped unresolved counts as a lower bound in the model, card, and spec; verify model/render tests
- [x] 5.2 Wrap count targets at narrow widths and verify with a narrow-width render test
- [x] 5.3 Retry oversized comment payloads with reduced page caps and verify fallback tests
- [x] 5.4 Make body sanitization, code-fence containment, and UTC timestamps normative; verify tests
- [x] 5.5 Add palette commands for both previews and verify keyboard-layer render test
- [x] 5.6 Preserve balanced code fences inside list items while closing unclosed fences; verify model test
- [x] 5.7 Show PR identity, freshness, and stale warning in the preview dialog header; verify render test
- [x] 5.8 Qualify empty unresolved preview when the thread page is capped and verify the narrow-width test captures the resized frame

## Workflow follow-up

- Commit the implementation using Conventional Commits (for example `feat(pr-sidebar): preview comments in dialog on count click`) after review.
- Archive the change after implementation is reviewed and verified.
