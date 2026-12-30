# pr-sidebar

[![check](https://github.com/karczews/opencode-pr-sidebar/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/karczews/opencode-pr-sidebar/actions/workflows/check.yml?query=branch%3Amain)
[![npm](https://img.shields.io/npm/v/opencode2-pr-sidebar)](https://www.npmjs.com/package/opencode2-pr-sidebar)

Current-branch GitHub pull request card for the OpenCode TUI sidebar.

It shows the open or draft pull request for the working directory's current branch:
lifecycle, review, checks, merge readiness, and activity at a glance. Historical
merged or closed pull requests are never shown. Automatic polling is read-only, uses
your authenticated GitHub CLI, and makes no model calls; only the explicitly confirmed
`Rerun` and `Merge` actions change GitHub state. The full behavior contract lives
in [`openspec/specs/pr-sidebar/spec.md`](openspec/specs/pr-sidebar/spec.md).

https://github.com/user-attachments/assets/dc4a282a-af98-4268-809c-7711f306fd5b

## Requirements

- OpenCode v2 with TUI plugin support (`>= 2.2.6`; uses the V2
  `Plugin.define({ setup })` TUI API).
- `git` and an authenticated `gh` (`gh auth login`) on the TUI process's `PATH`.

## Install

### From npm (recommended)

<!-- x-release-please-start-version -->
```sh
opencode plugin add opencode2-pr-sidebar
# pin a published version if you prefer:
opencode plugin add opencode2-pr-sidebar@0.8.2
```
<!-- x-release-please-end -->

Update later with `opencode plugin update opencode2-pr-sidebar`.

### From GitHub

<!-- x-release-please-start-version -->
```sh
opencode plugin add github:karczews/opencode-pr-sidebar
# pin a release tag if you prefer:
opencode plugin add 'github:karczews/opencode-pr-sidebar#v0.8.2'
```
<!-- x-release-please-end -->

Either way, this is a TUI-only plugin — `plugin add` records it in
`~/.config/opencode/cli.json` automatically (not `opencode.json`). Verify with
`opencode plugin list`.

Restart OpenCode. The Plugins dialog shows `pr-sidebar` once it loads.

### From a local checkout

Add the directory to `~/.config/opencode/cli.json`:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["/absolute/path/to/opencode-pr-sidebar"]
}
```

A local path is a config entry, not an `opencode plugin add` target. See
[`docs/plugin-distribution.md`](docs/plugin-distribution.md) for packaging
notes.

## Walkthrough

1. Open a repository checkout whose current branch has an open or draft pull request.
2. The card appears in the sidebar, expanded:

   ```
   +-------------------------------------------+
   | ▼ Pull Request                            |
   | ● #42 Fix login  (click #42 to open)      |
   | feature -> main                           |
   | Review: Approved                          |
   | Ready to merge                            |
   | CI ✗ failing                              |
   | [██████████████████████████▓▓▓]           |
   | ✓ 3  ✗ 1  ◌ 0                             |
   | ✗ lint                                    |
   | +120 / -30 / 8 files                      |
   | 4 unresolved / 12 threads                 |
   | Updated 2h ago                            |
   | Checked 1m ago                            |
   | [ Rerun ] [ Copy URL ] [ Open ] [ Merge ] |
   +-------------------------------------------+
   ```

   The state dot before the PR number is green for open pull requests and amber
   for drafts, which also show a `Draft` badge. Review values are colored by
   decision (green approved, red changes requested, muted review required or no
   decision), and `CI` reports whether checks are `running`, `failing`, or
   `passing` with a segmented bar and compact glyph counts.
3. Click `4 unresolved` to preview only unresolved review threads, or click `12
   threads` to preview all review threads (resolved and unresolved), without
   general comments or reviews. Use `PR: Preview all comments` from `ctrl+p` to
   see general comments, reviews, and review threads together. Press `Esc` or
   click `Close (esc)` to dismiss any preview dialog.
4. Click the `CI` status line to open all checks grouped by status, click a glyph
   count (`✓`, `✗`, `◌`, or `⊘ skipped`) to filter by that status, or click a
   failed check name (or `+N more failed`) to open the failed checks preview.
5. Click the PR number or `Open` to launch the pull request in your browser. When no
   browser launcher is available, a toast shows the full URL so you can open it
   manually.
6. Use `Copy URL` to put the full URL on the clipboard.
7. When failed GitHub Actions checks can be rerun, use `Rerun` to rerun their failed
   jobs after confirming. The button is disabled while runs are requested; successful
   or partial requests stay suppressed for at least 10 seconds and until a successful
   refresh returns a changed checks state for the accepted runs. A completely failed
   request can be retried immediately, and cancel makes no changes. Otherwise the
   card keeps itself current automatically.
8. When the pull request is ready to merge, use `Merge` to squash-merge it after
   confirming. The button appears only in the ready state — any blocker (draft,
   conflicts, failing checks, required review, and so on) hides it — and stays
   disabled while the card data is stale or a merge is running. If the pull
   request state changes while the confirmation is open, the merge is aborted
   and you must confirm again. Repositories that do not allow squash merges
   cannot be merged this way; use GitHub for those.
9. Click the header to collapse or expand the card. `ctrl+p` exposes the same
   actions as `PR: Open on GitHub`, `PR: Copy URL`, `PR: Preview unresolved comments`,
   `PR: Preview all comments`, and `PR: Refresh status`. Use `PR: Refresh status`
   to update immediately.

If the branch has no open pull request, the card shows `No active pull request`
without footer actions; use `PR: Refresh status` from `ctrl+p` to check manually.
A merged or closed pull request is cleared on the next successful refresh and is
never shown as historical activity. A failed first lookup shows a short error, and
a failed refresh keeps the last good data marked `STALE`.

Fork-based pull requests are supported when the local branch tracks its fork
remote: the card matches the PR head repository to that tracking remote while
excluding unrelated cross-repository PRs.
