# Design

## Context

- `PrCard` in `tui.tsx` renders `{unresolvedThreads} unresolved / {totalComments} total comments` inside a single `<text>`. OpenTUI mouse handlers live on renderables, not inline spans, which is why the PR number was already split into its own `<text>` node. The same constraint applies here: each count needs its own renderable to be a distinct click target.
- `model.ts` fetches the PR with `gh pr list`, then calls `fetchCounts` with a GraphQL query that currently requests only `comments(first: 1) { totalCount }`, `reviews(first: 1) { totalCount }`, and `reviewThreads(first: 100) { totalCount nodes { isResolved } }`. `parseCounts` returns only the two counts, and `createMonitor` merges them into the `PullRequest`, using the existing throttle, abort, stale-on-error, and refresh-failure paths.
- The host TUI exposes `context.ui.dialog.show(render)` and `context.ui.dialog.set({ size, centered })`. `dialog.set` targets the active dialog, so it must run after `show`. The reference `SkillPreviewDialog` pattern also clears renderer selection before opening (the host backdrop otherwise treats an existing selection as a dismiss guard), registers its own `modal` keymap layer for Escape, and renders a `scrollbox` containing a `markdown` renderable.
- `markdown` requires a `SyntaxStyle` built from `theme.markdown`. Under `@opentui/core` 0.9.x, `SyntaxStyle.fromStyles(styles, owner)` needs the native scene/renderer that mounts the markdown; the reference uses `useRenderer()` inside the dialog and destroys replaced/unmounted styles.
- Packaged builds rewrite host runtime modules to `opentui:runtime-module:*` in `scripts/compile.mjs`; `tui.tsx` currently imports only types from `@opentui/core`. Adding a value import (`SyntaxStyle`) requires adding `@opentui/core` to that rewrite map so the committed `dist` artifact keeps passing `check:imports` and loads inside the host.

## Goals / Non-Goals

**Goals:**
- Counts remain visually and structurally identical while becoming two separate left-clickable, hoverable targets.
- Preview content is a snapshot of the latest successful comment fetch, rendered in a host dialog with scrollable markdown, resolvable Esc/close dismissal, and no sidebar geometry change.
- One bounded GraphQL request supplies counts plus preview data for general comments, reviews, and review threads/replies, with explicit empty/truncated/error behavior.
- Model parsing, markdown generation, card interaction, and dialog behavior are covered by unit and render tests without adding runtime dependencies.

**Non-Goals:**
- Replying to, resolving, or otherwise mutating comments/threads.
- Fetching on click, lazy "load more" pagination, or refreshing inside an open dialog; the dialog shows the snapshot from when it opened.
- Rendering diff hunks, review inline comments outside thread context, or making links inside comment markdown open a browser.
- Changing PR selection, polling/throttle policy, or the existing card layout. The existing Open and Copy palette entries remain unchanged; the two preview commands are additive.

## Decisions

**1. Extend the existing monitor fetch instead of fetching on click.**

Extend the counts request to include bounded preview fields and return counts plus preview data from one parser. This keeps the card's existing refresh throttle, error classification, cancellation, and stale-retention behavior, and opening the dialog is synchronous with no loading state. Fetching on click was rejected: it would add latency and a second error/cancellation path inside a modal, and would require handling stale monitors while the dialog is open.

GraphQL shape (fixed caps, no cursor pagination):

```graphql
pullRequest(number: N) {
  comments(first: 100) {
    totalCount
    nodes { author { login } createdAt body }
  }
  reviews(first: 100) {
    totalCount
    nodes { author { login } state createdAt body }
  }
  reviewThreads(first: 100) {
    totalCount
    nodes {
      isResolved
      path
      comments(first: 50) {
        totalCount
        nodes { author { login } createdAt body }
      }
    }
  }
}
```

- Export caps as named constants (`COMMENT_PAGE_SIZE = 100`, `REVIEW_PAGE_SIZE = 100`, `THREAD_PAGE_SIZE = 100`, `THREAD_COMMENT_PAGE_SIZE = 50`) so query construction and tests share them.
- Keep the existing `unresolvedThreads` lower-bound count over fetched thread nodes and `totalComments = comments.totalCount + reviews.totalCount + reviewThreads.totalCount`. When thread nodes are fewer than `totals.threads`, the card labels the unresolved count as a lower bound (for example `4+ unresolved`) so it is not mistaken for an exact total. Add preview data to `PullRequest`:
  - general comments: `{ author, createdAt, body }[]` plus total;
  - reviews: `{ author, state, createdAt, body }[]` plus total;
  - threads: `{ path, isResolved, comments: Comment[], totalComments }[]` (the first thread comment is the root; later entries are replies in connection order), plus `totalCount`.
- Preserve malformed-response rejection: missing/negative counts, non-array `nodes`, missing `comments` sections, and wrong scalar types throw via the existing parser style, so `createMonitor` reports `Refresh failed`/stale instead of silently showing an incomplete preview as success.
- Raise the counts `gh` command `maxBuffer` (for example to the existing 32 MiB PR-list limit) because bodies can make the response larger than the 2 MiB default. If the full payload still exceeds the buffer (`ERR_CHILD_PROCESS_STDIO_MAXBUFFER`), retry once with reduced page caps: one general comment, one review, and one comment per thread while keeping the first 100-thread page. That limits the retry to at most 102 bodies while preserving the unresolved lower bound; the preview still carries explicit truncation notices. If the retry also fails, the existing stale/error behavior applies.
- Author can be `null` for deleted accounts; normalize to `"unknown"`. Clean single-line labels (author, path, timestamp) with `clean`, but add a multiline body cleaner that preserves newlines/tabs and strips control/escape/OSC/bidi sequences so untrusted markdown cannot inject terminal controls. Close any unclosed code fence in each body before it joins the preview markdown so one comment cannot capture later entries.

**2. Generate preview markdown in pure model helpers.**

Add a pure helper taking the `PullRequest`/preview data, a mode (`"unresolved" | "all"`), and `now`/formatting, returning the markdown string and/or structured sections for the dialog. This keeps filtering, ordering, truncation messages, and empty-state wording in `model.ts` where `model.test.ts` can test it without a renderer; the dialog remains a small rendering shell.

- Unresolved mode: include only threads where `isResolved === false`, rendered with path, resolution state, root/reply authors, UTC-formatted creation times, and bodies in reply order.
- All mode: render three clearly labelled sections for general comments, reviews, and review threads (both resolved and unresolved). Reviews include their state (`APPROVED`, `CHANGES_REQUESTED`, etc.); empty review bodies show a short placeholder rather than disappearing.
- Show an explicit truncation line (for example `Showing first 100 of 250 comments`) when a collection's fetched node count is less than its `totalCount`; do the same for thread replies using the thread's `comments.totalCount`. Card total-comment counts always show GitHub's totals, not fetched counts; the card unresolved count is marked with `+` when threads are truncated.
- Empty filters produce explicit messages (`No unresolved review threads` / `No comments`) instead of an empty document. When unresolved threads are empty but the thread page was capped, the message says no unresolved threads were found on the fetched page and keeps the truncation notice instead of claiming PR-wide absence.
- Close unclosed fenced code blocks in each body (backticks or tildes) before joining entries, so an unfinished fence cannot swallow later comment/review/thread headings. Container-aware probing recognizes fences after list/blockquote markers and balanced indented closing fences, leaving valid list-item code blocks unchanged.
- Format `createdAt` deterministically as UTC (`YYYY-MM-DD HH:mm UTC`) with fallback to the cleaned raw value; avoid locale-dependent output in tests.
- Alternative considered: build one JSX `<box>` per comment in `tui.tsx`. Rejected because nested layout makes long bodies harder to wrap and test, and the requested reference already renders comment/markdown content with `<markdown>`.

**3. Split the count line into two renderable targets.**

In `PrCard`, render a row with two clickable `<box>`/`<text>` segments and an unclickable `" / "` separator, preserving the exact visible text `"N unresolved / M total comments"` (existing frame assertions and line wrapping keep working).

- Each segment gets its own `onMouseUp`: ignore non-left buttons, stop propagation, and call a prop that opens the dialog for `"unresolved"` or `"all"`.
- Hover state is local per segment (`onMouseOver`/`onMouseOut`): underline + link color (or equivalent theme attribute) while hovered, defaulting back to the existing muted text. Attributes/colors only, no padding/border/width changes, so layout cannot shift.
- The count row uses `flexWrap="wrap"` so the two clickable segments can wrap at narrow sidebar widths instead of clipping like the previous single text line could avoid by wrapping.
- `unresolvedCountLabel(pr)` appends `+` when the preview thread page is truncated, keeping the card honest about the lower bound.
- `PrCard` receives `onPreview(mode)` from `setup`, which captures the current `pr()` snapshot and opens the dialog. No sidebar expansion state is touched.

**4. Dialog implementation follows the `SkillPreviewDialog` lifecycle.**

- Open sequence: capture `const value = pr()`, `context.renderer.clearSelection()`, `context.ui.dialog.show(() => <CommentPreviewDialog ... />)`, then `context.ui.dialog.set({ size: "xlarge", centered: true })`. Order matters because `set` acts on the active dialog.
- The dialog component registers its own keymap layer with `mode: "modal"`, `priority: 10`, and `{ bind: "escape", run: close }`; `close` calls `context.renderer.clearSelection()` then `context.ui.dialog.clear()`. Registering inside the component causes the layer to be disposed with the dialog. Also render a visible clickable close/`esc` control in the dialog header that calls the same `close`.
- Layout: take `useTerminalDimensions()` and `useRenderer()` inside the dialog; root box fills width and `Math.max(1, height - 4)` with dialog surface background, fixed header (title + close), and a `scrollbox` (`flexGrow={1}`, `minHeight={0}`, `scrollX={false}`, reset scrollbar visibility controls) containing `<markdown content={...} width="100%" tableOptions={{ wrapMode: "char" }} syntaxStyle={...} />`. Build the syntax style from `theme.markdown` tokens with `SyntaxStyle.fromStyles(styles, scene.nativeScene)`, recompute on theme changes, and destroy previous/unmounted styles in effects/`onCleanup`.
- The dialog renders only a snapshot captured at open time, so background monitor updates cannot mutate it mid-read; the sidebar underneath is untouched. No toast is used for preview content. Its fixed header includes a metadata line with the PR number/title, last-checked freshness, and a warning-colored `STALE: <error>` when the retained snapshot came after a failed refresh.
- Add `@opentui/core` to the runtime-module rewrite map in `scripts/compile.mjs` (`opentui:runtime-module:%40opentui%2Fcore`) and rebuild `dist/tui.js`, since `SyntaxStyle` becomes a runtime value import. Tests that compile `tui.tsx` directly resolve `@opentui/core` from `node_modules`.
- Alternative considered: reusing host default dialog Escape handling only. Rejected because the reference notes it can miss Escape for dialogs opened synchronously from a sidebar mouseup; an explicit modal layer is deterministic and testable.
- Add two global palette commands (`pr-sidebar.preview-unresolved` and `pr-sidebar.preview-all`) enabled when an active PR exists, so keyboard-only users can open either preview via `ctrl+p`; the mouse count targets remain unchanged.

**5. Verify with model and render harness updates.**

- `test/model.test.ts`: update count fixtures/expectations for the expanded response; add parser tests for authors/paths/timestamps/bodies/replies/resolved states, null authors, truncation metadata, empty lists, malformed payloads, and cleaned multiline bodies; add markdown/filter helper tests for unresolved-only vs all, ordering, truncation notices, empty messages including truncated-page qualification, sanitized bodies, top-level and list-item code fences, and lower-bound labels; cover reduced-page fallback on output-buffer overflow; extend monitor tests to assert preview data is published and failures retain stale data. Update the query-shape test to assert the capped fields.
- `test/test-render.test.mjs`: extend the mock context with `ui.dialog.show/set/clear`, `renderer.clearSelection`, and renderable dialog content via `testRender` so tests can assert xlarge/centered options, clearSelection-before-show ordering, modal escape layer registration/invocation, and close behavior. Add tests for hover color/underline change on each count segment, narrow-width count wrapping with a verified resized frame, click unresolved vs total opening the expected markdown content with PR identity/freshness metadata, stale-snapshot warning metadata, empty/truncated states, lower-bound count display, keyboard command previews, dialog dismissal without sidebar text/frame changes, and other mouse buttons doing nothing.
- `test/tui-register.test.mjs`: update the mock context to include `ui.dialog`/`renderer.clearSelection`, and cover both preview palette commands while keeping registration/shape assertions passing.
- `npm run check` remains the complete gate (format, lint, imports, typecheck, dist verification, unit, registration, render tests).

## Risks / Trade-offs

- [Large PRs make the bounded query expensive or response bodies large] → Fixed caps (100/100/100/50) bound the payload; if the full response exceeds the output buffer, retry once with reduced pages (at most 102 bodies) and explicit notices, and if the retry fails fall back to the existing stale/error path.
- [Truncated preview no longer matches displayed counts exactly] → Explicit "Showing first N of M" notices explain the difference; total comments remain GitHub totals, and the card marks the unresolved count as a lower bound with `+` when thread nodes are capped.
- [`@opentui/core` runtime import could break packaged loading if not rewritten] → Add the virtual-module mapping in `compile.mjs`, regenerate committed `dist/`, and rely on `npm run verify:dist`/`check:imports` plus render tests.
- [Markdown from comment bodies may contain terminal control sequences or unclosed fences] → Strip control/escape/bidi sequences while preserving newlines, close any unclosed fence per body, and render through `markdown` inside the dialog. Actual terminal link activation from comment markdown remains out of scope.
- [Existing render fixtures use minimal count payloads and mock contexts for `@opentui/core` type-only imports] → Update fixtures and harnesses to provide preview nodes and dialog/renderer methods; keep tests compiling against real `@opentui/core` as the render tests already do.
- [Dialog opened while monitor updates/refreshes could show inconsistent data] → Capture the current PR snapshot, identity, freshness, and stale warning at click time; background updates only refresh the card behind the modal.

## Migration Plan

No persisted state or schema migration. Implementation updates source and tests, maps `@opentui/core` in the dist compiler, regenerates `dist/tui.js`/`dist/model.js` with `npm run compile`, and runs `npm run check`. Rollback is reverting the change; the GraphQL request change is backward-compatible with the existing card fields.
