# Design

## Context

See `proposal.md` - Why and `specs/pr-sidebar/spec.md` for the required behavior.

Today `tui.tsx` renders an always-visible `Refresh` footer button backed by `monitor.tick(true)`. The command palette already exposes `PR: Refresh status` with the same behavior, and `model.ts` polls automatically. Failed checks already arrive as `CheckEntry` rows in `statusCheckRollup`; GitHub Actions rows carry a `detailsUrl` shaped like `https://github.com/<owner>/<repo>/actions/runs/<runId>/job/<jobId>`. The existing check-detail query is best-effort and must not become a prerequisite for showing rerun availability.

## Goals / Non-Goals

**Goals:**

- Make failed Actions runs discoverable from the current snapshot without a new GitHub request.
- Run failed jobs only for the failed runs on the displayed PR, targeting the PR's repository.
- Make the confirmation and suppression state predictable, testable, and scoped to one pull request snapshot.
- Keep polling and the command-palette manual refresh unchanged.

**Non-Goals:**

- Re-running an entire workflow (successful jobs included), cancelling runs, or re-running non-Actions statuses/checks.
- Adding new palette actions or key bindings for rerun.
- Changing the checks preview, failure-detail fetching, or polling cadence.
- Persisting suppression across plugin restarts.

## Decisions

**Discover rerunnable run IDs from failed `CheckRun` details URLs.**
A pure model helper will inspect failed `CheckRun` entries, parse the `/<owner>/<repo>/actions/runs/<id>` path from each validated `https` `detailsUrl`, and require the owner/repo to match the PR URL. Distinct positive run IDs are returned in stable first-seen order. Failed `StatusContext` entries and failed checks without an Actions run URL are ignored. This needs no GraphQL change and still works when annotation/step fetching fails. Rejected alternative: adding `checkSuite.workflowRun.databaseId` to the existing detail query, because that query is intentionally best-effort and an extra schema/request dependency would hide rerun availability whenever detail fetching fails.

**Execute one `gh run rerun --failed` call per distinct run.**
The model will expose a rerun operation that takes the PR URL, directory, signal, and existing injectable executor. It derives the target repository from the PR URL (not the checkout's remote, so fork checkouts work), validates the run IDs, and invokes `gh run rerun <id> --failed --repo <host>/<owner>/<repo>` sequentially, always qualifying the host so `GH_HOST` or a configured default cannot redirect the call. It continues after an individual failure, returns accepted and failed run IDs, and stops on abort. Sequential execution keeps behavior deterministic and avoids concurrent CLI load. Toast text reports success, partial failure, or complete failure.

**Keep suppression in the UI as per-PR state, with a pure decision helper.**
After a confirmed rerun, the UI stores a guard keyed by PR identity with the confirmation time, per-run baseline signatures for the accepted runs, and an in-flight flag; cooldown timers are also keyed per PR so switching away and back preserves each PR's suppression lifecycle. A model helper evaluates the action state from the current snapshot: hidden when there are no actionable runs, disabled while in flight, disabled for 10 seconds after confirmation, and disabled while any accepted run's order-independent checks signature still matches its baseline. A failed/stale refresh never counts as a changed state, and unrelated check updates or rollup reordering do not resolve the guard. Once the cooldown has elapsed and every accepted run's checks state has changed, suppression is resolved: the action hides if no failures remain or becomes enabled if new actionable failures exist. A completely failed rerun command clears the guard so the user can retry; a partial failure narrows the guard to accepted runs and keeps it because those runs are already changing state. A short timer updates only when the 10-second boundary is reached, since `state().now` does not advance on throttled polls; cleanup clears all timers.

**Use the host's yes/no confirmation dialog.**
The footer action calls `context.ui.dialog.confirm` with a title naming the action and a message naming the PR and run count. Only an affirmative result proceeds. The target PR, run IDs, and checks signature are captured at activation and re-checked before running so a branch switch, PR change, or checks-state change while the dialog is open cannot rerun unconfirmed targets. If checks change while the dialog is open, the confirmed action is discarded with a warning toast asking the user to confirm again. Cancelling or dismissing changes no state.

**Replace only the footer Refresh button.**
`Card` drops the `Refresh` `ActionButton` and renders `Rerun` in that first footer position only when the action is visible; `Copy URL` and `Open` keep their `<Show when={pr()}>` gate. When none are shown (empty/error states), the footer row is omitted. The palette command `pr-sidebar.refresh` and its `monitor.tick(true)` call remain. Render tests that relied on clicking `Refresh` will dispatch that palette command instead.

**Test suppression logic separately from the timer.**
The pure suppression/visibility helper and checks-signature function accept an explicit `now`, so model tests cover the 10-second boundary, unchanged state, stale refreshes, changed state, and PR scoping deterministically. Render tests cover button visibility, confirmation and cancel, command invocation, immediate disabling, and hide/re-enable after a changed fixture snapshot without sleeping for ten seconds. The render harness will record confirmation options and support configurable yes/no responses, and a helper will invoke palette commands directly.

## Risks / Trade-offs

- [Details URLs vary for third-party checks or missing details] → Only validated GitHub Actions run URLs matching the PR repository count as actionable; otherwise the button stays hidden and existing checks behavior is unchanged.
- [PR has failures from both Actions and external status contexts] → Rerun acts only on the Actions runs and leaves external failures untouched; the spec states this explicitly.
- [GitHub keeps reporting the old failed rollup for longer than 10 seconds] → Suppression waits for every accepted run's checks state to change, not just the timer, so duplicate rerun requests are prevented even when unrelated checks update or reorder.
- [Partial rerun failure] → Accepted runs are already in flight, so suppression remains for those runs and the warning toast identifies that only part of the request succeeded.
- [Rerun succeeds but a later poll still shows old state] → A forced refresh runs after the command, but the button stays disabled until fresh state changes; manual palette refresh can still be used if needed.
- [Existing render tests click `Refresh` and assume a footer row exists in empty states] → Update fixture/helpers and switch manual-refresh steps to the retained palette command as part of the change.

## Migration Plan

No data migration or dependency change is required. Ship the updated plugin build (`dist/tui.js` and `dist/model.js`) and README together; rollback is the previous plugin version.
