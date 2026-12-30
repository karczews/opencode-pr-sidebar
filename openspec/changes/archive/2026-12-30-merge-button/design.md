# Design

## Context

See proposal.md for motivation. Implementation constrains to two files:
`model.ts` (state logic, subprocess calls) and `tui.tsx` (card, dialogs,
guards), following the Rerun feature's established patterns.

Facts shaping the approach:

- `mergeLineOf` (`model.ts`) is the single source of truth for merge
  readiness: `Ready to merge` only when no earlier blocker matches and
  `mergeStateStatus === "CLEAN"` with `mergeable === "MERGEABLE"`.
- `gh pr merge` run from the plugin's subprocess has no TTY and fails
  without an explicit method flag (`--merge, --rebase, or --squash
  required when not running interactively`). This repository disallows
  merge commits (`mergeCommitAllowed=false`) and its history is
  squash merges.
- The active-PR lookup is `--state open` only, so a merged PR clears
  from the card on the next refresh; there is no `Merged` card state to
  transition to.
- Poll fetches are throttled to 60s (`GITHUB_THROTTLE_MS`), so a refresh
  landing while a dialog is open is possible but not guaranteed.

## Goals / Non-Goals

**Goals:**

- Reuse `mergeLineOf`, the rerun action-state shape, and the rerun
  confirm/revalidate/toast flow instead of new machinery.
- Make a merge from stale, loading, or superseded card state — and double-click
  merges — impossible from the card. Detect merge-relevant changes when they
  appear in a refreshed snapshot; rely on GitHub's server-side checks and the
  head binding below for remote changes the snapshot has not observed.

**Non-Goals:**

- Merge-method selection (no picker, no config, no palette command).
- Showing a `Merged` card state after merging.
- Branch deletion (`--delete-branch` not passed; the local branch is
  checked out in the worktree, and GitHub-side deletion follows the
  repository setting).

## Decisions

**Visibility via `mergeActionState` mirroring `rerunActionState`.**
New model function returning `hidden | disabled | enabled`: hidden
unless `mergeLineOf(pr) === "Ready to merge"` and the deduplicated
check rollup is neither failing nor pending (the server state can
report CLEAN alongside a failing non-required check); disabled when
the snapshot is stale or loading (`state().error !== ""` or
`state().loading`) or a guard for the same `directory\0url` key
exists; otherwise enabled.
Alternatives: deriving conditions in `tui.tsx` (rejected — duplicates
`mergeLineOf` ordering) or hiding rather than disabling on stale
(rejected — rerun precedent keeps the action visible-but-disabled so
the user sees why it is unavailable).

**Revalidation signature over merge-relevant state.**
At click time, capture `[state, isDraft, mergeStateStatus, mergeable,
reviewDecision, baseRefName]` plus `checksStateSignature(statusCheckRollup)`
(the same signature rerun captures). After confirmation, require the
same directory/key, an enabled action state, and an unchanged
signature; otherwise toast `PR changed; confirm Merge again`
(warning) — mirroring `currentRerunTarget`. The signature compares
the latest cached snapshot, so it detects changes observed by a
refresh that lands while the dialog is open; changes the 60s-throttled
fetch has not observed are backstopped by GitHub's server-side
requirements enforcement and by binding the command to the confirmed
head (`--match-head-commit <headRefOid>`, fetching/parsing the new
`headRefOid` field), which rejects the merge if the head moved since
confirmation even when every signature field is unchanged.

**In-flight guard without cooldown.**
A per-PR-key guard signal set synchronously before the `gh` call.
While the command is pending, snapshot publishes never prune the
guard (branch switches included), so returning to the PR cannot
start a second merge around the in-flight one. On failure the guard
is deleted and a forced refresh runs. On success the guard is marked
settled with a timestamp and released only by a snapshot fetched
after settlement (the forced post-merge refresh) — a slower refresh
that began before the merge completes, or a loading-only emission,
must not reopen `Merge` in the gap before that forced refresh
publishes. This also covers merge-queue repositories, where the
forced refresh still shows the PR open (the toast then reports
queued, detected from the `gh` output, instead of merged). Unlike
rerun there is no 10s/baseline
suppression: a failed merge must be immediately retryable through a
fresh confirmation, matching rerun's complete-failure release.
Alternative: copy rerun's full guard (cooldown + changed-state
baseline) — rejected as machinery for a state that cannot recur once
the merge succeeds.

**Command shape.**
`gh pr merge <number> --match-head-commit <headRefOid> --squash --repo <host>/<owner>/<repo>` with
`cwd` = current directory, target repo from `prRepoContextOf(pr.url)`
(same derivation as `rerunFailedRuns`, so fork PRs merge into the base
repository). Method is a fixed squash — chosen explicitly over
resolving each repository's allowed methods (extra fetch, parsing,
preference policy, tests) and over a method-picker dialog (new UX
surface beyond yes/no confirm). Repositories that disallow squash
fail with an error toast; merging there stays a GitHub-UI action.

**Placement and post-merge refresh.**
`Merge` renders last in the footer row, after `Open`; `Rerun` moved
from first to just before `Merge`, so both state-changing actions sit
at the right end. Success path: success
toast, then `monitor.tick(true)` (forced, bypassing the throttle) so
the card clears promptly instead of lingering up to a throttle window
showing a mergeable PR that no longer exists.

## Risks / Trade-offs

- Repository disallows squash merges → merge call fails every time;
  mitigated by the error toast and the documented fixed method.
  Trade-off accepted for scope; method resolution can be a follow-up.
- Merge-queue repositories: `gh` requires no strategy for queues, and
  whether `--squash` is accepted there is unverified. Worst case the
  call errors and toasts; the dialog-open revalidation still holds.
- 60s fetch throttle means state changed just before confirmation may
  not be re-fetched in time for the signature guard; mitigated by
  GitHub's own merge-requirement enforcement at call time.
- `gh` subprocess timeout (15s default) surfacing as a merge failure
  toast even if the merge eventually lands server-side; the forced
  refresh after failure would show the true state, but the toast may
  mislead. Accepted — same exposure as rerun.
