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
- **THEN** the card does not show `Rerun`, `Merge`, `Copy URL`, or `Open`.

#### Scenario: Actions visible while a pull request is displayed
- **WHEN** the card is expanded and displays a pull request, including retained stale data after a failed refresh
- **THEN** the card shows `Copy URL` and `Open`, shows `Rerun` only when that displayed pull request has rerunnable failed GitHub Actions checks, and shows `Merge` only when that displayed pull request is ready to merge.

### Requirement: Display lifecycle and branches
The system SHALL display head and base branch names, and SHALL show the pull request state as a dot before the number joined by a space, with a green dot for an open non-draft pull request and an amber dot for a draft, plus a bold amber `Draft` badge line only while the pull request is a draft. The card SHALL NOT show a standalone `Open` line.

#### Scenario: Lifecycle values
- **WHEN** the active pull request is a draft or open and not a draft
- **THEN** the card shows an amber dot before `#<number>` plus a bold amber `Draft` line for a draft, or a green dot and no `Draft` line for an open non-draft pull request, shows the head and base branch names, and never shows a standalone `Open` line.

### Requirement: Display review head decision
The system SHALL display only the pull request's head review decision string after a muted `Review: ` label, coloring the decision value by tone: green for Approved, red for Changes requested, and muted for Review required or No review decision. The review line SHALL NOT be clickable.

#### Scenario: Review decisions
- **WHEN** the head decision is approved, changes requested, review required, or absent
- **THEN** the card shows Approved in green, Changes requested in red, Review required in muted tone, or No review decision in muted tone, with the `Review: ` label always muted.

### Requirement: Display checks aggregate counts
When checks exist, the system SHALL render a CI status block with a status line (`CI` plus braille spinner and amber `running` when pending, red `CI ✗ failing` when failed, or green `CI ✓ passing` otherwise), a segmented progress bar, and compact glyph counts, plus up to 3 red sanitized failed check names and `+N more failed`. Zero checks SHALL show muted `No checks reported` with no bar or counts. When the rollup contains multiple attempts of the same check, counts, bar, status line, and failed names SHALL reflect only the latest attempt per check; unnamed entries and same-named entries from different workflows are never collapsed.

#### Scenario: Counts line
- **WHEN** checks have completed with mixed results
- **THEN** the card shows the CI block with its status line, segmented bar, and glyph counts such as `✓ 3  ✗ 1  ◌ 2  ⊘ 1 skipped`.

#### Scenario: Pending CI running
- **WHEN** checks exist and at least one check is pending
- **THEN** the card shows `CI`, a spinning braille glyph, and `running` in amber, the bar renders pending cells, and the glyph counts show passed, failed, pending, and skipped (when nonzero) totals.

#### Scenario: Pending takes precedence over failed
- **WHEN** checks include both pending and failed checks
- **THEN** the status line shows `running` rather than `failing`, and the failed check names are still listed below the counts.

#### Scenario: Failing CI lists failed names
- **WHEN** no checks are pending and at least one check failed
- **THEN** the status line shows `CI ✗ failing` in red, the bar shows no pending cells, and up to 3 sanitized failed check names render in red in rollup order, followed by `+N more failed` when more than 3 failed.

#### Scenario: Passing CI
- **WHEN** no checks are pending and none failed
- **THEN** the status line shows `CI ✓ passing` in green and the bar is static; skipped-only checks count as passing.

#### Scenario: No checks reported
- **WHEN** the pull request reports zero checks
- **THEN** the card shows muted `No checks reported`, no progress bar, no glyph counts, and no failed names, and never presents zero checks as passing.

#### Scenario: Unknown check outcome stays pending
- **WHEN** a completed check run has an unknown or missing conclusion
- **THEN** it is classified as pending, contributes to the pending count and bar, and is never presented as passing or failing.

#### Scenario: Superseded cancelled attempt is hidden
- **WHEN** the rollup contains a `CANCELLED` entry and a later-started `SUCCESS` entry for the same check name and workflow
- **THEN** the check counts once as passed, no failed name is shown for it, and the status line shows passing when no other check is pending or failed, regardless of rollup order or of the cancelled entry completing after the successor started. The latest attempt is the one with the greatest `startedAt`, then `completedAt`, then rollup position; a pending entry with missing or zero-time `startedAt` (queued) ranks above timed entries.

#### Scenario: Latest attempt wins even when it failed
- **WHEN** the rollup contains an earlier `SUCCESS` entry and a later-started `FAILURE` entry for the same check name and workflow
- **THEN** the check counts once as failed and its name appears in the failed names, so deduplication never prefers a passing attempt over a newer failing one.

#### Scenario: Same-named checks in different workflows both count
- **WHEN** two entries share a display name but belong to different workflows
- **THEN** both contribute to the counts and bar as distinct checks.

### Requirement: Display segmented CI progress bar
When checks exist, the system SHALL render a single-line `[` `]` progress bar spanning the card width with proportional `█` passed, `▓` failed, `▒` pending, and `░` skipped segments in that order, omitting zero-count statuses. Segment cells SHALL sum to the inner width, each nonzero status SHALL get at least one cell when width allows, and the bar SHALL never wrap.

#### Scenario: Proportional bar segments
- **WHEN** checks have passed, failed, pending, and skipped counts
- **THEN** the bar shows contiguous `█`, `▓`, `▒`, and `░` runs inside muted `[` `]` brackets, sized proportionally to the counts, with colors green, red, amber, and muted respectively.

#### Scenario: Bar fits narrow sidebars
- **WHEN** the sidebar is 24 columns wide
- **THEN** the bar remains on one line inside `[` `]` within the card width and no rendered line exceeds 24 columns.

#### Scenario: Pending segment pulses only while running
- **WHEN** at least one check is pending
- **THEN** the `▒` pending segment brightness pulses between amber and a blended amber, and the animation timer stops when checks settle, the card collapses, or the plugin unloads.

#### Scenario: Bar hidden without checks
- **WHEN** the pull request reports zero checks
- **THEN** no progress bar renders.

### Requirement: Display failed check names on the card
When checks failed, the system SHALL show up to 3 red sanitized failed check names on the card in rollup order as `✗ <name>`, plus `+N more failed` when more exist. Each name and the overflow row SHALL be left-clickable with a non-shifting hover affordance and SHALL open the failed checks preview dialog.

#### Scenario: Failed names listed with overflow
- **WHEN** four checks failed named `a`, `b`, `c`, and `d`
- **THEN** the card shows `✗ a`, `✗ b`, `✗ c`, and `+1 more failed`, and the failed checks dialog shows all four names with their failure detail.

#### Scenario: Failed name click opens failed preview
- **WHEN** the user left-clicks a failed check name or `+N more failed` on the card
- **THEN** the failed checks preview dialog opens, the browser is not launched, the card does not collapse, and the data does not refresh.

#### Scenario: Sanitized failed names
- **WHEN** a failed check name contains terminal control, escape, OSC, or bidi sequences
- **THEN** the card renders the sanitized name only and never emits those sequences to the terminal.

#### Scenario: No failed names without failures
- **WHEN** no checks failed
- **THEN** no failed names row and no overflow row render on the card.

### Requirement: Make check counts clickable
The system SHALL make the `✓ N`, `✗ N`, and `◌ N` glyph counts distinct left-clickable targets for their status-filtered previews, the `⊘ N skipped` target a distinct target only when skipped is greater than zero, and the `CI` status line a left-clickable target opening all checks grouped by status. Each target SHALL show a hover affordance that does not change layout. The `No checks reported` line SHALL NOT be a target, and the progress bar SHALL NOT be a target.

#### Scenario: Distinct count and label targets
- **WHEN** the user left-clicks a glyph count or the `CI` status line on an active pull request with checks
- **THEN** only the preview matching that target opens, with glyph counts opening status-filtered previews and the `CI` line opening the grouped all-checks preview, and activating a target does not open the pull request in a browser, copy the URL, refresh data, or collapse the card.

#### Scenario: Hover affordance without layout shift
- **WHEN** the pointer moves onto or off a glyph count target or the `CI` status line
- **THEN** that target shows or clears a visual hover affordance without changing its width, line wrapping, or the sidebar card layout.

#### Scenario: Non-left mouse buttons ignored
- **WHEN** the user activates a glyph count target, the `CI` status line, or the progress bar with a mouse button other than the left button
- **THEN** no preview opens and no other card action runs.

#### Scenario: Skipped target hidden when zero
- **WHEN** the skipped count is zero
- **THEN** the card shows no skipped glyph count or target, and `⊘ N skipped` appears in muted tone as its own target only when skipped is greater than zero.

#### Scenario: No checks reported is not clickable
- **WHEN** the pull request reports zero checks and the user activates the `No checks reported` text
- **THEN** no preview opens and no other card action runs.

### Requirement: Preview checks by status
The system SHALL open a centered xlarge preview dialog filtered to one status when a glyph count is activated, and showing all checks grouped by status when the `CI` status line is activated. Each row SHALL show the check name or context, its raw status, conclusion, or state, and its link target when available, with terminal controls removed from names. Failed-bucket rows additionally show failure detail; all other rows show none.

#### Scenario: Status count opens filtered preview
- **WHEN** the user left-clicks the failed glyph count on a pull request with mixed check results
- **THEN** a centered xlarge dialog titled for the failed status renders all failed checks with their names and raw status or conclusion tokens, and omits passed, pending, and skipped checks.

#### Scenario: Label opens all checks grouped by status
- **WHEN** the user left-clicks the `CI` status line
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
The system SHALL display `X unresolved / Y threads`, where `X` is the unresolved review-thread count (trailing `+` when the fetched thread page is capped) and `Y` is the total review-thread count from GitHub. The unresolved portion SHALL be amber when the count is positive or the thread page is capped, and green only when the full thread set was fetched with zero unresolved; the separator and total SHALL be muted.

#### Scenario: Comment counts
- **WHEN** the pull request has unresolved threads and total threads
- **THEN** the card shows `X unresolved / Y threads`, for example `4 unresolved / 12 threads`, with `4 unresolved` amber and the separator plus `12 threads` muted.

#### Scenario: Zero unresolved threads
- **WHEN** the full thread set was fetched and the unresolved count is zero
- **THEN** `0 unresolved` renders in green, followed by muted ` / Y threads`.

#### Scenario: Capped thread page lower bound
- **WHEN** the fetched review-thread page is capped below the reported total and no fetched thread is unresolved
- **THEN** `0+ unresolved` renders in amber, followed by muted ` / Y threads`.

### Requirement: Make comment counts clickable
The system SHALL make `X unresolved` and `Y threads` distinct left-clickable targets with a hover affordance that does not change layout: `X unresolved` opens the unresolved-only thread preview and `Y threads` opens the review-threads preview.

#### Scenario: Distinct count targets
- **WHEN** the user left-clicks `X unresolved` or `Y threads` on an active pull request
- **THEN** only the preview matching that count opens, with `X unresolved` opening unresolved threads and `Y threads` opening all review threads, and activating a count does not open the pull request in a browser, copy the URL, refresh data, or collapse the card.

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

### Requirement: Preview all review threads
The system SHALL open a preview dialog titled `Review threads` showing every fetched review thread, resolved and unresolved, when the user activates `Y threads`, including each thread's path, resolved state, author, creation time, body, and replies, excluding general comments and reviews. It SHALL prepend a truncation notice when fetched threads are fewer than the reported total and show `No review threads.` when none exist.

#### Scenario: Thread count opens review-threads preview
- **WHEN** the user left-clicks `Y threads` on a pull request with resolved and unresolved threads, plus general comments or reviews
- **THEN** a centered xlarge dialog titled `Review threads` renders the resolved and unresolved threads with paths, states, authors, creation times, bodies, and replies, and omits general comments and reviews.

#### Scenario: Thread list truncation notice
- **WHEN** the review-thread fetch is capped below the reported total
- **THEN** the dialog shows the fetched threads and an explicit notice such as `Showing first 100 of 140 review threads.`

#### Scenario: No threads to preview
- **WHEN** the user opens the review-threads preview and the pull request has no review threads
- **THEN** the dialog shows `No review threads.` and no invented entries.

#### Scenario: Review-threads preview follows modal and snapshot rules
- **WHEN** the review-threads preview is open and the user presses Escape or a refresh updates data behind it
- **THEN** Escape closes the dialog clearing selection, and the open dialog keeps the snapshot content and stale marking captured when it opened.

### Requirement: Preview all comments from the command palette
The system SHALL open a preview dialog showing all comments when the user runs the `PR: Preview all comments` command-palette action, including general comments, reviews, and review threads whether resolved or unresolved.

#### Scenario: Command palette opens all comments
- **WHEN** the user runs `PR: Preview all comments` on an active pull request with comment activity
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

#### Scenario: Superseded cancelled run is not a rerun target
- **WHEN** a cancelled workflow run was superseded by a newer attempt of the same check that is not failed
- **THEN** confirming `Rerun` does not target the superseded cancelled run, while a cancelled check with no newer attempt remains failed and rerunnable.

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

### Requirement: Merge ready pull request
The system SHALL offer a `Merge` card action only when the displayed pull request is ready to merge. Activating it SHALL ask for explicit yes/no confirmation naming the pull request. On confirmation, it SHALL merge by squash targeting the pull request's repository and report the outcome in a toast.

#### Scenario: Merge appears when ready to merge
- **WHEN** the displayed pull request is ready to merge
- **THEN** the expanded card footer shows `Merge` alongside `Copy URL` and `Open`, after `Open`.

#### Scenario: Merge hidden on any blocker
- **WHEN** the displayed pull request is a draft, has conflicts, has changes requested, is blocked by repository rules, is behind the base, has failing or pending checks, awaits required review, or its merge status is unknown
- **THEN** the footer does not show `Merge`, while `Copy URL` and `Open` remain visible for the active pull request.

#### Scenario: Confirmation required
- **WHEN** the user activates `Merge`
- **THEN** the system shows a yes/no confirmation dialog naming the pull request and the merge action, and makes no merge call until the user chooses yes.

#### Scenario: Cancel leaves action available
- **WHEN** the user chooses no or dismisses the confirmation dialog
- **THEN** no merge command runs, no merge toast is shown, and `Merge` remains available.

#### Scenario: Merge targets the pull request repository
- **WHEN** the user confirms merge from a fork checkout whose pull request targets another repository
- **THEN** the merge targets the pull request's repository rather than the checkout's tracking remote.

#### Scenario: Successful merge reported and card refreshed
- **WHEN** the merge command completes an immediate merge (not a merge-queue acceptance)
- **THEN** a success toast reports the merge and a forced refresh runs; a successful open-only lookup clears the merged pull request, while a failed refresh retains it as stale data.

#### Scenario: Queued merge reported as queued
- **WHEN** the merge command accepts the pull request into a merge queue instead of merging it immediately
- **THEN** the toast reports the pull request as queued rather than merged, and the guard releases once a refresh still shows the pull request open so it can be attempted again.

#### Scenario: Merge failure reported and retry allowed
- **WHEN** the merge command fails, for example because branch protections changed server-side or the repository disallows squash merges
- **THEN** an error toast reports the failure, a forced refresh runs to show GitHub's current state, and `Merge` becomes available again for a new confirmation if the refreshed pull request is still ready to merge.

### Requirement: Guard merge against changed state and duplicates
After confirmation, the system SHALL revalidate the merge-relevant state captured when the dialog opened and abort with a re-confirm warning toast if that state changed. While a merge is in flight the `Merge` action SHALL be disabled so a second activation cannot issue another merge.

#### Scenario: State changed while confirmation is open
- **WHEN** the pull request's mergeable or checks state changes while the confirmation dialog is open, such as a new failing check, a conflict, or a review change
- **THEN** confirming aborts the merge, shows a warning toast asking the user to confirm `Merge` again, and issues no merge call.

#### Scenario: No second merge while one is in flight
- **WHEN** the user activates `Merge` again while a confirmed merge is still running, or clicks during the refresh that follows it
- **THEN** no second merge call is issued.

#### Scenario: Stale data does not enable merge
- **WHEN** a failed refresh retains stale data for a pull request that was ready to merge
- **THEN** `Merge` remains visible but disabled until a successful refresh returns fresh state.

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
