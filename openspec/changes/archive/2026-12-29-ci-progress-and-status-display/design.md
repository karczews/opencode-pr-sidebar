# Design

## Context

See `proposal.md` — Why. The card lives in `tui.tsx` (Solid components and plugin setup) and `model.ts` (pure parsing/formatting helpers plus `createMonitor`). It renders inside the `sidebar.content` slot with OpenCode `ResolvedTheme` tokens (`context.theme`), and headless render tests mount the real card in a Solid test renderer at widths down to 24 columns (`test/test-render.test.mjs`).

Constraints that shape the approach:

- Keep `tui.tsx` a thin renderer: checks classification, percentages, labels, and markdown stay in testable pure functions in `model.ts`.
- All displayed data already exists on `PullRequest`, `CheckCounts`, and `CommentPreview` — no new `gh` calls, no polling changes (`POLL_MS = 5000`, `GITHUB_THROTTLE_MS = 60_000`, `GITHUB_ACTIVITY_THROTTLE_MS = 10_000` stay as-is).
- Existing dialogs (`CommentPreviewDialog`, `ChecksPreviewDialog`) are frozen-snapshot modals; new preview content must reuse `PreviewDialogShell` and existing markdown helpers.
- Card must follow light/dark OpenCode themes and stay readable without color.
- `npm run check` includes `verify:dist`, so `npm run compile` must regenerate `dist/tui.js` and `dist/model.js`.

## Goals / Non-Goals

**Goals:**

- Render a scannable CI block (status line, proportional text bar, compact glyph counts, failed names) from the existing snapshot with no extra GitHub requests.
- Color PR status cues (dot, Draft badge, review value, unresolved count) using existing `Tone`/`ResolvedTheme` tokens.
- Keep the pending-only animation self-contained and stopped when not needed, with zero idle timers once checks settle.
- Keep behavior deterministic and testable: pure model helpers for state, bar allocation, tones, and `"threads"` markdown; event-anchored render tests.

**Non-Goals:**

- No rework of `createMonitor`, polling cadence, stale/error handling, or rerun suppression state machine.
- No new animation engine or frame loop (no agent tree, shimmer, tool ticker); only a local 100 ms tick for the spinner and pending segment.
- No hardcoded Agentdeck hex palette or OSC 11 background detection.
- No changes to branch/PR matching or merged/closed exclusion logic.

## Decisions

### Pure model helpers instead of renderer-local math

Add to `model.ts`:

- `ciStateOf(counts): "none" | "running" | "failing" | "passing"` — single source of truth for precedence (`pending > 0` beats `failed > 0`; all-zero is `none`).
- `ciBarSegments(counts, innerWidth): CiBarSegment[]` — returns `{ status, cells }[]` in fixed `passed, failed, pending, skipped` order.
- `REVIEW_TONE: Record<ReviewDecision, Tone>` — `APPROVED: "success"`, `CHANGES_REQUESTED: "error"`, `REVIEW_REQUIRED: "muted"`, `"": "muted"`.
- `FAILED_NAMES_LIMIT = 3`.
- `PreviewMode = "unresolved" | "threads" | "all"` and `commentPreviewMarkdown` branch for `"threads"` built from `threadMarkdown` and `truncationLine`.

_Alternative considered:_ compute counts and segment widths inside the Solid component. Rejected because headless frame assertions would indirectly test allocation math and could not cover edge widths (`0`, `1`, skewed ratios) cleanly.

### Bar allocation: base cell + largest remainder

For `W = Math.max(0, Math.floor(innerWidth))` and `K` statuses with `count > 0`:

1. If `total === 0` or `W < 1`, return `[]`.
2. If `W < K`, return the first `W` non-zero statuses with `cells: 1`.
3. Otherwise seed each non-zero status with 1 cell, then distribute `remaining = W - K` cells proportionally to `count / total` using floor plus largest-remainder, breaking ties in fixed status order.

This guarantees `sum(cells) === W`, every non-zero status gets at least one cell when `W >= K`, zero-count statuses never appear, and no trim/clamp correction pass is needed. _Alternative considered:_ pure `floor(count / total * W)` then raise zeros to 1 and trim the largest — requires trimming edge cases and can oscillate. Rejected.

### Text bar with measured width (`[` `]` + block glyphs)

Render the bar as adjacent `<text>` nodes: muted `[`, then per-segment `<text>` runs of repeated `█` (success), `▓` (error), `▒` (pulsing warning), `░` (muted), then muted `]`, all inside a `flexDirection="row"` `flexWrap="no-wrap"` track container. Measure the track via a Solid signal with fallback `28`, updated on mount and on the renderable's `"resize"` event, setting `innerWidth = Math.max(1, Math.floor(width) - 2)`.

Why not colored flex boxes (`backgroundColor` segments)? Text glyphs match the approved mock, expose deterministic characters to `captureCharFrame()` in headless render tests, remain interpretable under `NO_COLOR`, and avoid sub-cell rounding/box-layout quirks at 24 columns. _Alternative considered:_ `<box flexGrow={count} backgroundColor={...}>` — rejected because tests capture character frames, not background colors, and glyph identity distinguishes statuses in monochrome.

### Theme tokens and pulse blend

Use existing `toneColor(theme, tone)` mapping to `ResolvedTheme` feedback tokens (`success`, `error`, `warning`, `muted`, `base`) — never Agentdeck hex values. For the pending segment pulse, compute `alpha = 0.5 + 0.5 * Math.sin(tick / 3)` and blend per RGB channel between `theme.text.feedback.warning.base` and `theme.background.base` via `RGBA.toInts()` / `RGBA.fromInts(r, g, b, 255)`. _Alternative considered:_ set `RGBA` alpha channel and rely on renderer compositing — rejected because terminal cells do not universally blend alpha and tests assert concrete colors/SGR.

### Pending-only local animation timer

One `tick` signal (`createSignal(0)`) inside the CI section component, advanced by a single `setInterval` at 100 ms with `timer.unref?.()`. A reactive effect keyed on `summary().checks.pending > 0` (plus `onCleanup`) starts the timer only while checks are pending, the card is expanded, and the component is mounted; it clears the timer otherwise. Spinner glyph is `SPINNER_FRAMES[tick() % 10]`. Only the spinner text and pending segment color read `tick()`, so unrelated rows do not recompute on each frame.

_Alternative considered:_ a global 80 ms renderer loop like Agentdeck's animation engine — rejected as unnecessary overhead for two localized effects and harder to pause on collapse. _Alternative considered:_ drive animation from `time` in the snapshot — rejected because snapshots only update every 60 s; the spinner would appear frozen.

### Click targets and dialogs

- Reuse `CountTarget` for `✓ N`, `✗ N`, `◌ N`, `⊘ N skipped`, `X unresolved`, and `Y threads` (already supports `fg`, hover underline without layout shift, left-button guard, `stopPropagation`). Use two-space muted separators to match the compact layout.
- Make the `CI …` status line a clickable row opening `onPreviewChecks("all")`, replacing the removed `Checks:` label as the grouped all-checks target. Hover affordance toggles underline/color only. `No checks reported` stays plain muted text.
- Render up to 3 failed names from `checksByStatus(pr.statusCheckRollup).failed` as red `<text>` nodes (`✗ ${checkNameOf(check)}`) plus `+N more failed` muted; left-click opens `onPreviewChecks("failed")` rather than launching the browser so users get the failure gloss/annotations/failed step already built into the dialog.
- Add `"threads"` to `PreviewMode`, title `Review threads` in `PREVIEW_TITLES`, and markdown rendering all threads (resolved + unresolved) with truncation notice and empty text `No review threads.` so clicking `Y threads` matches what the dialog lists. Keep `PR: Preview all comments` (`"all"`) and `PR: Preview unresolved comments` (`"unresolved"`) palette commands unchanged.
- Add a single left-clickable failed-name row helper (local to `tui.tsx`, e.g. reusing the hover/underline pattern) rather than `CountTarget` because failed names need wrapping (`flexShrink={1}`) for long names and full-width rows.

### Lifecycle display

Drop the standalone lifecycle line and `lifecycleTone` (if unused). Render `●` before the `#number` link: `success` when `!pr.isDraft`, `warning` when `pr.isDraft`. Render a bold `warning` `Draft` line below `head -> base` only when `pr.isDraft`. Keep `lifecycleOf` exported in `model.ts` if referenced by existing tests, even though the card no longer renders its `"Open"` output.

### Dialog scope

The new `"threads"` preview uses `CommentPreviewDialog`/`PreviewDialogShell` unchanged (same modal `xlarge` size, Escape/Close handling, frozen snapshot, `STALE:` meta), so existing dialog requirements apply automatically. `PreviewMode` is used by `PREVIEW_TITLES`, `commentPreviewMarkdown`, and `openCommentPreview`.

## Risks / Trade-offs

- **[Narrow 24-column sidebar breaks the bar or wraps counts]** → Bar container is `flexWrap="nowrap"` with `innerWidth = max(1, width - 2)`; counts/threads wrappers use `flexWrap="wrap"`; failed names use `flexShrink={1}` and char wrapping. Render tests assert every line stays within 24 columns.
- **[Headless render tests flake on changing spinner glyph]** → Tests assert stable substrings (`CI`, `running`) and any braille frame or test `ciStateOf` / `ciBarSegments` directly; avoid asserting one specific spinner frame after time passes.
- **[Interval leaks or keeps the TUI process alive]** → Single interval per mounted CI block, `timer.unref?.()`, cleared in `onCleanup` and when `pending` reaches 0; render tests verify animation stops after settling/collapse.
- **[`"resize"` event may not fire before first paint in tests]** → Width signal defaults to 28 cells so the bar always renders initially; resize handler updates it once layout is known; headless test covers 24-column resize and frame comparisons wait for a stable frame.
- **[Existing render tests assert removed text (`Checks:`, `total comments`, `Open`)]** → Update those assertions in the same change while keeping `"all"`/`"unresolved"` dialog tests intact (palette `"all"` flow still exists), and keep `unresolvedCountLabel` lower-bound behavior (`4+ unresolved`).
- **[Pulse color blend depends on `RGBA` int conversion]** → Use documented `RGBA.toInts()`/`fromInts()`; glyph `▒` plus `◌`/`pending` labels remain readable under `NO_COLOR`; keep blend math isolated in a small helper or component closure.
- **[Spec churn across many existing requirements]** → Delta spec modifies full existing requirement blocks verbatim-plus-updates; README walkthrough mock updated alongside code; `openspec validate --strict` checked before implementation.
