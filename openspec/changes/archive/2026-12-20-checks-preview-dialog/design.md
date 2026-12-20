# Design

## Context

See proposal.md for motivation. Current state shaping this design:

- The checks line is a single `<text>` (`tui.tsx` `PrCard`) rendering `checksLineOf(summary().checks)`, warning-colored when `failed > 0`. Per-check entries are already fetched (`statusCheckRollup` in `PR_LIST_FIELDS`) and parsed into `CheckEntry[]`, but `parsePRData` strips link fields and classification (`classifyCheck` and helpers in `model.ts`) is private and only used for counts.
- The comment preview already establishes the dialog pattern to mirror: `clearSelection()` → `dialog.show()` → `dialog.set({size:"xlarge", centered:true})`, own modal escape layer, `Close (esc)` affordance, scrollbox, and a meta line identifying the PR with checked freshness / stale failure. Content is computed from the snapshot at open time and passed as plain data, so a poll refresh behind the modal cannot mutate an open preview.
- `CountTarget` provides the clickable-count pattern (left-button only, `stopPropagation`, hover = link color + underline, no layout shift), and `openBrowser` + toast provides the browser-launch fallback used by the PR number and Open button.
- Live `gh` output carries `detailsUrl` on `CheckRun` entries (verified); a `targetUrl` on `StatusContext` entries could not be verified against a live PR in this environment, so it is treated as optional-but-expected.

## Goals / Non-Goals

**Goals:**

- One classification source of truth: card counts and dialog groups derive from the same per-entry classification, so they can never disagree.
- Reuse the established dialog shell, snapshot/stale meta, count-target, and browser-fallback patterns instead of inventing parallel mechanisms.
- Zero additional GitHub fetches: the preview is a pure presentation of data already on the card.

**Non-Goals:**

- No command-palette actions for checks previews.
- No dialog-title button to the PR checks page; per-row Open is the only browser affordance.
- No `workflowName`, start/completed times, or other newly surfaced fields beyond the link target.
- No markdown rendering for check rows, and no deduplication of same-name entries (re-runs are distinct rows matching the existing counts).
- No changes to fetch behavior, throttling, truncation, or fallback-retry logic (those exist for the separate comments fetch, not the rollup).

## Decisions

### Single exported classification, grouping in `model.ts`

Export the existing private classifier as a per-entry function returning `"passed" | "failed" | "pending" | "skipped"`, and add a grouping helper next to `summarizeChecks` that returns entries per status in card order (passed, failed, pending, skipped). `summarizeChecks` is reimplemented on top of the grouping/classifier so counts and groups share one code path. Pure functions in `model.ts` keep the logic unit-testable without rendering, matching `commentPreviewMarkdown` precedent.

Alternative considered: classify in `tui.tsx` at render time. Rejected — duplicates the bucketing rules and invites count/dialog drift.

### Retain link targets in `CheckEntry`, validate before use

Extend `CheckEntry` with optional `detailsUrl` and `targetUrl`, retained in `parsePRData` via the existing `optionalString` path (no new fetch). A model helper resolves a check's link target (`targetUrl` or `detailsUrl`, whichever present) and returns it only if it is a well-formed https URL with no credentials and no whitespace/control characters; otherwise the check has no target. This validation gates both rendering the URL text as an openable affordance and passing it to `openBrowser`.

Alternative considered: trust host-provided URLs as-is. Rejected — CI/status target URLs are external input; opening an arbitrary scheme or credentialed URL from a click is a needless risk, and `splitPRUrl` already sets the precedent of strict URL validation for host-provided links.

### Card line becomes targets over the same visible text

Replace the single checks `<text>` with a wrapping row: a `Checks:` label target, then per-status targets with plain `" / "` separators, skipped rendered only when > 0. Segment labels reproduce exactly the text `checksLineOf` produces today (`N passed` etc.), so existing render assertions on the concatenated line still hold; `checksLineOf` stays in `model.ts` as the canonical wording. `CountTarget` gains an optional resting color so the failed segment keeps its current warning color when > 0 (muted at 0); hover still overrides to link color + underline for every target. The zero-checks case keeps rendering plain `No checks reported` text with no targets.

Alternative considered: make the whole line one target opening the grouped view plus separate count targets. Rejected — overlapping targets are ambiguous; the label itself is the grouped-view target, mirroring how the two comment counts are independent targets.

### Plain-row checks dialog on a shared dialog shell

Add a `ChecksPreviewDialog` rendering plain rows (no markdown, so no fence/escaping concerns and no `SyntaxStyle` lifecycle): for a filtered view, rows for one status; for the label view, per-status heading sections in card order with empty groups omitted. Each row shows the cleaned name (`name ?? context`, falling back to `Unknown check`), the raw status/conclusion/state tokens (so a pending-bucket unknown-conclusion run is not mislabeled), and — when a valid target exists — an `Open` text target plus the target URL as muted wrapped text. The dialog receives frozen plain data computed at open time (entries grouped/filtered in `setup`, PR identity meta, stale flag) and an `onOpenCheck(url)` callback; it subscribes to no live signals.

To avoid duplicating the modal scaffolding, extract the shared shell (sized column, title + `Close (esc)`, meta line, modal escape layer, scrollbox) from `CommentPreviewDialog` and compose both dialogs from it; the comment dialog keeps its markdown child unchanged.

Alternatives considered:

- Markdown content via a `checksPreviewMarkdown` builder reusing `CommentPreviewDialog` verbatim. Rejected: check names/URLs are external input needing markdown escaping beyond `clean()`, per-row status coloring and an Open button are impossible in a markdown string, and markdown links would rely on terminal OSC-8 behavior (the `SkillPreviewDialog` precedent needed a custom ctrl+click hit-test precisely because that is unreliable).
- Duplicating the shell in a second dialog component. Rejected in favor of extraction, but held as the fallback if extraction complicates the Solid children typing; existing comment-preview render tests guard either path.

### Per-row Open reuses the PR-number browser fallback

`onOpenCheck(url)` mirrors the existing `open()`: call `openBrowser(validatedUrl, directory(), lifecycle.signal)`, and on a returned message toast it with the URL appended. Activating Open never clears the dialog. The row_name itself is plain text — Open is the single click affordance per row — and the visible URL text guarantees a manual-opening path even if a toast renders behind the modal backdrop. Only left-button activation counts, with `stopPropagation`, consistent with every other in-dialog and card target.

Alternative considered: opening via terminal hyperlink on the check name (`<a href>`, ctrl+click). Rejected as the sole mechanism for the OSC-8 reliability reason above; the explicit `Open` target works in mock-mouse render tests and in terminals without hyperlink support.

## Risks / Trade-offs

- **`targetUrl` may not appear in `gh` JSON for `StatusContext`** → the field is optional and validated; worst case those rows are text-only (still spec-compliant: "when available"). Fixture-based tests cover the field regardless of live verification.
- **Fallback toast may render behind the open modal** → mitigated by always showing the target URL as row text; the toast is redundant with that text, never the only feedback.
- **Shell extraction regressing comment previews** → `CommentPreviewDialog` behavior is pinned by existing render tests (dialog events order, escape/close, stale meta, no sidebar shift); run the full `npm run check` before considering the extraction done.
- **Large rollups** (dozens of entries, including same-name re-runs) → plain `<text>` rows in the existing scrollbox are cheap; no markdown parse, no new caps needed since the payload is already fetched whole for the counts.
- **Hostile check names** (control/bidi sequences from CI providers) → names and tokens pass through `clean()` at render, as the PR title already does; no markdown means no markup injection surface.

## Migration Plan

Additive UI change only; no data migration, no API/fetch changes, no breaking behavior (the visible counts line text is unchanged). Rollback is a plain revert of the feature commits. Shipping gate is the existing `npm run check` (format, lint, imports, typecheck, dist compile, model tests, registration and render tests).
