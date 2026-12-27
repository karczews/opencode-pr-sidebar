# pr-sidebar Specification

## Purpose

Gives anyone working on a GitHub-backed branch immediate, trustworthy visibility of that branch's pull request without leaving the OpenCode sidebar.

## Requirements

### Requirement: Show active pull request for current branch
The system SHALL detect the working directory's current branch and display only its active open or draft pull request in a single sidebar card. It SHALL use an explicit open-only branch lookup and validate that the pull request's head branch matches the current branch and that its head repository matches the branch's tracking remote repository (falling back to the pull request's base repository when no tracking remote is configured). This preserves fork-based PRs from a fork checkout while excluding unrelated or cross-repository matches.

#### Scenario: Branch with an open or draft pull request
- **WHEN** the working directory is on a branch with an open or draft pull request in the current repository
- **THEN** the card shows that pull request's number, title, URL, head branch, and base branch.

#### Scenario: Fork checkout with upstream pull request
- **WHEN** the local branch tracks a fork remote and its open pull request's head repository matches that fork
- **THEN** the card shows that pull request even when the PR targets an upstream base repository.

#### Scenario: Historical or unrelated pull requests excluded
- **WHEN** the branch's only pull request is merged or closed, or the lookup returns a pull request whose head repository does not match the branch's tracking remote or base repository
- **THEN** the system does not display that pull request.

#### Scenario: Branch switch updates card
- **WHEN** the user switches to a different branch, repository, or worktree
- **THEN** the card immediately discards the previous pull request and looks up the new branch's pull request.

### Requirement: Clickable pull request number with open and copy actions
The system SHALL make the pull request number a terminal hyperlink, visibly styled as a link, and provide Open-in-browser and Copy-URL actions with a manual-URL fallback. The Open and Copy URL actions SHALL be shown only while a pull request is displayed. The pull request title SHALL NOT be a link.

#### Scenario: Number is styled as a link
- **WHEN** the card shows a pull request
- **THEN** the `#<number>` prefix is rendered underlined in the link color and is a terminal hyperlink to the pull request URL, and the title is rendered in the normal text color with no underline and no hyperlink.

#### Scenario: Title is not clickable
- **WHEN** the user clicks the pull request title
- **THEN** the system does not open the pull request or take any other action.

#### Scenario: Open pull request in browser
- **WHEN** the user activates the number link or the Open action and a local browser launcher exists
- **THEN** the system launches the pull request URL in the browser.

#### Scenario: Fallback when browser cannot launch
- **WHEN** the user activates Open over SSH, on a headless machine, on an unsupported platform, or when the launcher is missing or fails
- **THEN** the system shows the full pull request URL for manual opening instead of failing silently.

#### Scenario: Copy pull request URL
- **WHEN** the user activates the Copy action
- **THEN** the system copies the full pull request URL to the clipboard or reports that copying failed.

#### Scenario: Actions hidden without an active pull request
- **WHEN** the card is expanded and no pull request is displayed, whether the lookup returned an empty result, failed without a pull request, or cleared a merged or closed pull request
- **THEN** the card does not show `Rerun`, `Copy URL`, or `Open`.

#### Scenario: Actions visible while a pull request is displayed
- **WHEN** the card is expanded and displays a pull request, including retained stale data after a failed refresh
- **THEN** the card shows `Copy URL` and `Open`, and shows `Rerun` only when that displayed pull request has rerunnable failed GitHub Actions checks.

### Requirement: Display lifecycle and branches
The system SHALL display the active pull request lifecycle as Open or Draft, plus head and base branch names.

#### Scenario: Lifecycle values
- **WHEN** the pull request is a draft or open and ready
- **THEN** the card shows Draft or Open respectively.

### Requirement: Display review head decision
The system SHALL display only the pull request's head review decision string.

#### Scenario: Review decisions
- **WHEN** the head decision is approved, changes requested, review required, or absent
- **THEN** the card shows Approved, Changes requested, Review required, or No review decision.

### Requirement: Display checks aggregate counts
The system SHALL display check results as aggregate counts of passed, failed, and pending, plus skipped when present. Per-check names SHALL appear only in the checks preview dialog, never on the card.

#### Scenario: Counts line
- **WHEN** checks have completed with mixed results
- **THEN** the card shows counts such as 3 passed, 1 failed, 2 pending.

#### Scenario: No checks reported
- **WHEN** the pull request reports zero checks
- **THEN** the card shows No checks reported and MUST NOT present that as passing.

### Requirement: Make check counts clickable
The system SHALL make the passed, failed, and pending counts distinct left-clickable targets, the skipped count a distinct target when present, and the `Checks` label a distinct target opening all checks. Each target SHALL show a hover affordance that does not change layout. `No checks reported` SHALL NOT be a target.

#### Scenario: Distinct count and label targets
- **WHEN** the user left-clicks a status count or the `Checks` label on an active pull request
- **THEN** only the preview matching that target opens, and activating a target does not open the pull request in a browser, copy the URL, refresh data, or collapse the card.

#### Scenario: Hover affordance without layout shift
- **WHEN** the pointer moves onto or off a check count target or the `Checks` label
- **THEN** that target shows or clears a visual hover affordance without changing its width, line wrapping, or the sidebar card layout.

#### Scenario: Non-left mouse buttons ignored
- **WHEN** the user activates a check count target or the `Checks` label with a mouse button other than the left button
- **THEN** no preview opens and no other card action runs.

#### Scenario: Skipped target hidden when zero
- **WHEN** the skipped count is zero
- **THEN** the card shows no skipped count or target, and the skipped count appears as its own target only when it is greater than zero.

#### Scenario: No checks reported is not clickable
- **WHEN** the pull request reports zero checks and the user activates the `No checks reported` text
- **THEN** no preview opens and no other card action runs.

### Requirement: Preview checks by status
The system SHALL open a centered xlarge preview dialog filtered to one status when a status count is activated, and showing all checks grouped by status when the `Checks` label is activated. Each row SHALL show the check name or context, its raw status, conclusion, or state, and its link target when available, with terminal controls removed from names. Failed-bucket rows additionally show failure detail; all other rows show none.

#### Scenario: Status count opens filtered preview
- **WHEN** the user left-clicks the failed count on a pull request with mixed check results
- **THEN** a centered xlarge dialog titled for the failed status renders only failed checks with their names and raw status or conclusion tokens, and omits passed, pending, and skipped checks.

#### Scenario: Label opens all checks grouped by status
- **WHEN** the user left-clicks the `Checks` label
- **THEN** the dialog renders every check grouped under status headings in card order (passed, failed, pending, skipped), omitting groups with no checks.

#### Scenario: Empty filtered preview
- **WHEN** the user opens a status preview whose count is zero
- **THEN** the dialog shows an explicit empty message naming that status, such as `No failed checks.`, with no invented entries and never `No checks reported` presented as that status result.

#### Scenario: Unknown check outcome stays pending with raw tokens
- **WHEN** a completed check run has an unknown or missing conclusion
- **THEN** it appears in the pending group and in a pending-filtered preview showing its raw status and conclusion tokens, and is never presented as passed or failed.

#### Scenario: Failure detail appears in filtered and grouped views
- **WHEN** a failed check is shown in the failed-filtered preview and again in the grouped all-checks preview
- **THEN** its gloss, annotations, and step line appear under its row in both views, and detail lines never appear under passed, skipped, or pending rows in either view.

### Requirement: Open a check run from the preview
The system SHALL render each check's validated link target as a clickable terminal hyperlink in its preview row, with no separate open button, and left-clicking the link SHALL open that check's own target in the browser while leaving the dialog open. A check without a valid target SHALL show neither a hyperlink nor its invalid or missing URL.

#### Scenario: Valid target renders as a clickable link
- **WHEN** the checks preview shows a check with a valid link target and the user left-clicks the URL link
- **THEN** the validated URL renders as a terminal hyperlink and the browser opens that check's own target, distinct from other rows with the same check name, while the dialog remains open.

#### Scenario: Fallback when the browser cannot launch
- **WHEN** the user left-clicks a check link over SSH, on a headless machine, or when the launcher is missing or fails
- **THEN** the system presents the target URL for manual opening instead of failing silently, and the dialog remains open.

#### Scenario: No valid target, no link
- **WHEN** a check has no link target or its target is not a valid https URL
- **THEN** its row shows the name and raw status with no hyperlink and no URL text.

### Requirement: Show failure reasons for failed checks
The system SHALL show a humanized reason gloss under each failed-bucket check row in the checks preview, derived from its conclusion or state. The gloss SHALL include the workflow name and a human-readable duration when those values are available and valid. Passed, skipped, and pending rows SHALL show no gloss.

#### Scenario: Cancelled and timed-out reasons are glossed
- **WHEN** the preview shows a completed check run with conclusion `CANCELLED` or `TIMED_OUT` and valid start and completion times
- **THEN** its row shows a gloss naming the reason in plain words (cancelled, or timed out after a human-readable duration such as 62m) alongside the raw status and conclusion tokens, which remain visible unchanged.

#### Scenario: Workflow name and duration shown when available
- **WHEN** a failed check run carries a workflow name and valid start and completion times
- **THEN** the gloss names that workflow and the run duration, so same-name jobs from different workflows stay distinguishable.

#### Scenario: StatusContext failure is glossed without annotations
- **WHEN** the preview shows a failed `StatusContext` entry (state `FAILURE` or `ERROR`)
- **THEN** its row shows the corresponding gloss (failed or error) with no annotation or step lines invented for it.

#### Scenario: Unknown conclusion gets no failure gloss
- **WHEN** a completed check run has an unknown or missing conclusion
- **THEN** it stays in the pending bucket showing only its raw tokens, with no failure gloss, annotation, or step detail.

#### Scenario: Passed, skipped, and pending rows show no detail
- **WHEN** the preview shows passed, skipped, or pending checks
- **THEN** those rows show no gloss, annotation, or step lines, exactly as rows render today.

### Requirement: Show check-run annotations for failed checks
The system SHALL fetch check-run annotations for failed-bucket `CheckRun` entries of the active pull request, capped per check, and render each shown annotation's level and sanitized message under that check's row, with its path when present. When more annotations exist than shown, the row SHALL note how many more there are.

#### Scenario: Annotations render under the failed row
- **WHEN** a failed check run has annotations such as a failure-level `Process completed with exit code 1.` message
- **THEN** the preview renders that annotation under the same check's row with its level and path, and no annotation lines appear under other rows.

#### Scenario: Annotation cap overflow is noted
- **WHEN** a failed check run has more annotations than the per-check display cap
- **THEN** the preview shows the capped annotations and an explicit note such as `+2 more annotations`, never silently dropping the excess.

#### Scenario: Hostile annotation text renders inertly
- **WHEN** an annotation message, title, or path contains terminal controls, bidi overrides, or markup-like text
- **THEN** the rendered detail contains none of those controls and the text appears as plain inert row text.

#### Scenario: No annotation fetch without failed check runs
- **WHEN** the pull request's rollup contains no failed-bucket `CheckRun` entries
- **THEN** no annotations or step fetch runs for that refresh, and the preview renders exactly as it does today.

#### Scenario: Annotation fetch failure degrades to gloss-only rows
- **WHEN** the annotations fetch fails or returns a malformed payload while the rollup and counts refresh succeed
- **THEN** the card still refreshes successfully with the failure gloss and raw tokens, no annotation lines are invented, and the detail failure by itself does not mark the snapshot stale or failed.

### Requirement: Show failed step for failed Actions checks
The system SHALL show the name of the first failed step, among the first 20 job steps, under a failed GitHub Actions check row when that job's step data is available. It SHALL NOT invent a step for non-Actions checks or when step data is unavailable.

#### Scenario: First failed step is named
- **WHEN** a failed Actions check's job steps contain a step whose conclusion is failure
- **THEN** the row shows that step's name, such as `Step failed: Run checks`, using the first failed step in step order.

#### Scenario: Generic annotation still gets its failed step
- **WHEN** a failed Actions check's only annotation is the generic exit-code message
- **THEN** the row still names the failed step from the job's step data in addition to the annotation line.

#### Scenario: No step line without step data
- **WHEN** a failed check is not a GitHub Actions run, or its job step data cannot be fetched
- **THEN** its row shows no step line and otherwise renders unchanged, and the failure does not fail the refresh.

### Requirement: Keep failure detail frozen with the preview snapshot
Failure detail shown in the checks preview SHALL be part of the snapshot frozen when the dialog opens. A poll refresh behind the open dialog SHALL NOT add, remove, or change detail lines in that open preview.

#### Scenario: Refresh behind open preview does not change detail
- **WHEN** the checks preview is open showing failure detail and a later poll refresh updates the underlying annotations or steps
- **THEN** the open preview keeps the detail that was present at open time, while the next opened preview shows the refreshed detail.

### Requirement: Display merge readiness
The system SHALL display a single merge line derived from merge state, never from conflict detection alone.

#### Scenario: Ready to merge
- **WHEN** the host reports a clean merge state, mergeable content, no draft, and no outstanding required review
- **THEN** the card shows Ready to merge.

#### Scenario: Blocked reasons
- **WHEN** the pull request is a draft, has conflicts, is blocked by rules, is behind the base, has failing checks, or has changes requested
- **THEN** the card shows the matching blocked reason instead of Ready to merge.

### Requirement: Display comment counts
The system SHALL display comment activity as count summaries: unresolved review threads and total comments including general comments, reviews, and review threads.

#### Scenario: Comment counts
- **WHEN** the pull request has unresolved threads and total comments
- **THEN** the card shows both numbers, for example 4 unresolved and 12 total comments.

### Requirement: Make comment counts clickable
The system SHALL make the unresolved count and the total count distinct left-clickable targets with a hover affordance that does not change layout.

#### Scenario: Distinct count targets
- **WHEN** the user left-clicks the unresolved count or the total count on an active pull request
- **THEN** only the preview matching that count opens, and activating a count does not open the pull request in a browser, copy the URL, refresh data, or collapse the card.

#### Scenario: Hover affordance without layout shift
- **WHEN** the pointer moves onto or off either count target
- **THEN** that target shows or clears a visual hover affordance without changing its width, line wrapping, or the sidebar card layout.

#### Scenario: Non-left mouse buttons ignored
- **WHEN** the user activates either count target with a mouse button other than the left button
- **THEN** no preview opens and no other card action runs.

### Requirement: Preview unresolved review threads
The system SHALL open a preview dialog showing only unresolved review threads when the user activates the unresolved count, with each thread's file path, resolved state, author, creation time, body, and thread replies.

#### Scenario: Unresolved count opens unresolved-only preview
- **WHEN** the user left-clicks the unresolved count and the pull request has unresolved review threads
- **THEN** a centered xlarge dialog renders the unresolved threads with their paths, author, creation time, bodies, and reply context, and omits resolved threads, general comments, and reviews.

#### Scenario: No unresolved threads
- **WHEN** the user opens the unresolved preview and no review threads on the fetched page are unresolved
- **THEN** the dialog shows no comment bodies and an explicit empty message: No unresolved review threads when the full thread set was fetched, or a fetched-page qualification plus the truncation notice when the review-thread page is capped.

### Requirement: Preview all comments
The system SHALL open a preview dialog showing all comments when the user activates the total count, including general comments, reviews, and review threads whether resolved or unresolved.

#### Scenario: Total count opens all comments
- **WHEN** the user left-clicks the total count on a pull request with comment activity
- **THEN** a centered xlarge dialog renders general comments, reviews, and review threads with author, creation time, and body, including review state for reviews and path, resolved state, and reply context for review threads.

#### Scenario: No comments to preview
- **WHEN** the user opens the all-comments preview and there are no comments, reviews, or review threads
- **THEN** the dialog shows an explicit empty message such as No comments and no invented entries.

### Requirement: Handle preview data limits and failures
The system SHALL bound fetched preview data to fixed page caps and handle truncated, empty, oversized, and failed comment data explicitly, never presenting missing data as complete or successful.

#### Scenario: Preview data truncated at the fetch cap
- **WHEN** a comment, review, or review-thread collection has more entries than the fetch cap
- **THEN** the dialog shows the fetched entries and an explicit notice that more entries exist, such as Showing first 100 of N, the card's total-comment count continues to show the total reported by GitHub, and when the review-thread page is capped the card marks the unresolved count as a lower bound such as 4+ unresolved.

#### Scenario: Oversized preview payload falls back to reduced pages
- **WHEN** the full comment preview response exceeds the fetch output buffer
- **THEN** the system retries with reduced page caps (one comment, one review, and one thread comment per thread while keeping the first thread page) so counts and a truncated preview still refresh with explicit notices, or uses the existing error and stale-data behavior if the retry also fails.

#### Scenario: Comment data fetch fails or is malformed
- **WHEN** fetching comment preview data fails or returns a malformed payload
- **THEN** the existing error and stale-data behavior applies: a first failure shows an error without a pull request card, and a later failure keeps the last successful card and preview data with the stale warning, never showing invented or empty preview data as a successful result.

### Requirement: Render preview content safely
The system SHALL sanitize every comment, review, and thread body before markdown rendering in both preview modes by removing terminal control, escape, and bidi sequences, and SHALL contain any unclosed code fence to its entry. The system SHALL format every preview creation time in UTC.

#### Scenario: Sanitized bodies and contained fences
- **WHEN** either preview mode renders a body containing terminal controls or an unclosed code fence
- **THEN** the body renders without those controls and the unclosed fence closes before any later entry.

#### Scenario: UTC creation times
- **WHEN** either preview mode renders a comment, review, or thread reply with a creation time
- **THEN** the time displays in UTC such as 2026-12-19 12:00 UTC rather than the host's local timezone.

### Requirement: Dismiss comment preview without sidebar change
The system SHALL present preview content (comment previews and the checks preview) modally with its own Escape handler and close affordance, and dismissing it SHALL clear terminal selection and leave the sidebar card unchanged and untransformed.

#### Scenario: Escape dismisses preview
- **WHEN** the preview dialog is open and the user presses Escape
- **THEN** the dialog closes, terminal selection is cleared, and the sidebar card remains visible with the same content and expanded state.

#### Scenario: Close affordance dismisses preview
- **WHEN** the user activates the dialog's close affordance
- **THEN** the dialog closes and terminal selection is cleared without changing the sidebar.

#### Scenario: Preview text stays out of sidebar and toasts
- **WHEN** the preview is opened, scrolled, or closed
- **THEN** comment bodies and check rows render only inside the scrollable dialog, no comment bodies or check listings are shown in a toast or added to the sidebar, and the sidebar card's size and layout do not shift.

### Requirement: Preserve preview snapshot context
The preview dialog SHALL identify the pull request and show the snapshot's last-checked freshness at open time, for both the comment previews and the checks preview. When retained stale data is opened after a failed refresh, the dialog SHALL mark it stale with the failure kind while keeping the open preview frozen to that snapshot.

#### Scenario: Preview from stale snapshot
- **WHEN** the user opens either comment preview or the checks preview after a failed refresh retained the last successful data
- **THEN** the dialog identifies the pull request, shows the failed refresh as stale, and displays the retained snapshot freshness and content.

#### Scenario: Fresh preview snapshot
- **WHEN** the user opens either comment preview or the checks preview from a successful refresh
- **THEN** the dialog shows the pull request number and title with the snapshot checked freshness and no stale warning.

### Requirement: Open comment previews from the command palette
The system SHALL expose keyboard-reachable command palette actions for unresolved-thread previews and all-comments previews whenever an active pull request is available.

#### Scenario: Preview commands open dialogs
- **WHEN** the user runs PR: Preview unresolved comments or PR: Preview all comments from the command palette on an active pull request
- **THEN** the matching preview dialog opens for the current pull request, and both commands are disabled when no active pull request is available.

### Requirement: Display change size
The system SHALL display additions, deletions, and changed-file counts for the pull request.

#### Scenario: Diff stats
- **WHEN** the pull request changes files
- **THEN** the card shows added lines, removed lines, and file count.

### Requirement: Display freshness and stale state
The system SHALL display when the pull request was updated and when it was last checked, and SHALL mark retained data as stale after a failed refresh.

#### Scenario: Freshness ages
- **WHEN** data was fetched successfully
- **THEN** the card shows relative ages such as Updated 2h ago and Checked 1m ago.

#### Scenario: Failed refresh keeps stale data
- **WHEN** a refresh fails due to network, authentication, rate limit, or timeout
- **THEN** the card keeps the last successful data and shows an explicit stale warning with the failure kind.

### Requirement: Refresh pull request data
The system SHALL refresh automatically on a throttle, after branch or directory change, and on demand through the command-palette `PR: Refresh status` action, with timeouts and cancellation of obsolete work. The card footer SHALL NOT show a Refresh button.

#### Scenario: Manual refresh bypasses throttle
- **WHEN** the user activates `PR: Refresh status` from the command palette
- **THEN** the system queries immediately even if the automatic throttle has not elapsed.

#### Scenario: Manual refresh cannot restore historical pull requests
- **WHEN** the user activates `PR: Refresh status` after the active pull request is merged or closed
- **THEN** the system clears it and does not restore any historical pull request.

#### Scenario: Obsolete responses are discarded
- **WHEN** the branch or directory changes while a lookup is in flight
- **THEN** the system aborts or ignores that response and never shows it on the new branch.

### Requirement: Rerun failed GitHub Actions checks
The system SHALL offer a `Rerun` card action only when the displayed pull request has at least one failed GitHub Actions check whose workflow run can be identified. Activating it SHALL ask for explicit yes/no confirmation. On confirmation, it SHALL rerun failed jobs for every distinct failed workflow run on that pull request, targeting the pull request's repository, and report the outcome in a toast. After confirmation the action SHALL be suppressed to prevent duplicate reruns.

#### Scenario: Rerun appears for failed Actions checks
- **WHEN** the displayed pull request has one or more failed GitHub Actions checks with resolvable workflow runs
- **THEN** the expanded card footer shows `Rerun` alongside `Copy URL` and `Open`, before `Copy URL`.

#### Scenario: Rerun hidden without rerunnable failures
- **WHEN** the pull request has no failed checks, only passed, pending, or skipped checks, or only failed checks that cannot be rerun through GitHub Actions
- **THEN** the footer does not show `Rerun`, while `Copy URL` and `Open` remain visible for the active pull request.

#### Scenario: Rerun hidden without an active pull request
- **WHEN** no pull request is displayed, including empty, error, or merged-or-closed cleared states
- **THEN** the footer shows no `Rerun`, `Refresh`, `Copy URL`, or `Open` action.

#### Scenario: Confirmation required
- **WHEN** the user activates `Rerun`
- **THEN** the system shows a yes/no confirmation dialog naming the pull request and rerun action, and makes no rerun call until the user chooses yes.

#### Scenario: Cancel leaves action available
- **WHEN** the user chooses no or dismisses the confirmation dialog
- **THEN** no rerun command runs, no rerun toast is shown, and `Rerun` remains available.

#### Scenario: One rerun call per failed workflow run
- **WHEN** the user confirms rerun for a pull request with multiple failed checks belonging to the same workflow run and another failed workflow run
- **THEN** the system invokes the failed-job rerun once for each distinct workflow run and does not duplicate the shared run.

#### Scenario: Non-rerunnable failures are ignored
- **WHEN** a pull request has both failed GitHub Actions runs and failed checks that cannot be rerun through GitHub Actions
- **THEN** confirming `Rerun` acts only on the Actions runs and leaves the other failures untouched.

#### Scenario: Rerun targets the pull request repository
- **WHEN** the user confirms rerun from a fork checkout whose pull request targets another repository
- **THEN** rerun commands target the pull request's repository rather than the checkout's tracking remote.

#### Scenario: Rerun outcome reported
- **WHEN** the rerun commands complete
- **THEN** a success toast describes a successful request, a warning toast reports a partial failure when some runs were accepted and others failed, or an error toast reports failure when no run was accepted.

#### Scenario: Suppressed while running and until changed state arrives
- **WHEN** the user confirms rerun
- **THEN** `Rerun` is disabled immediately, remains disabled while the rerun command runs, and stays suppressed for at least 10 seconds and until a later successful refresh returns a changed checks state for that pull request.

#### Scenario: Unchanged or stale refresh does not re-enable rerun
- **WHEN** 10 seconds have elapsed after confirmation but the latest successful refresh still shows the same failed checks, or refreshes are failing and retain stale data
- **THEN** `Rerun` remains suppressed and does not issue another rerun call.

#### Scenario: Fresh state governs the next opportunity
- **WHEN** a successful refresh returns a changed checks state after confirmation and the 10-second minimum has elapsed
- **THEN** `Rerun` is hidden if no rerunnable failures remain, or becomes available again if the fresh state contains new failed GitHub Actions runs.

#### Scenario: Complete rerun failure allows retry
- **WHEN** every rerun command fails and no run is accepted
- **THEN** the error toast is shown and `Rerun` becomes available again rather than waiting for a changed checks state.

#### Scenario: Suppression does not leak across pull requests
- **WHEN** the branch or directory changes to a different pull request after confirming rerun
- **THEN** the new pull request's `Rerun` availability depends only on its own checks state and its own request history.

### Requirement: Handle empty and error states
The system SHALL handle non-Git directories, detached HEAD, branches without an active pull request, and lookup failures without showing wrong data. It SHALL distinguish a successful empty result from authentication, network, and API errors.

#### Scenario: No active pull request for branch
- **WHEN** the current branch has no open or draft pull request and the lookup succeeds
- **THEN** the card shows `No active pull request` and MUST NOT show a historical, unrelated, or other-branch pull request.

#### Scenario: Empty result versus error
- **WHEN** the lookup fails due to authentication, rate limit, CLI unavailability, network, or API error
- **THEN** the card shows the error rather than `No active pull request`.

#### Scenario: Initial lookup failure
- **WHEN** the first lookup fails for a reason other than absence
- **THEN** the card shows a short error describing the kind, such as authentication required, rate limited, CLI unavailable, or refresh failed.
