# Spec Delta

## MODIFIED Requirements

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
When checks exist, the system SHALL render a CI status block with a status line (`CI` plus braille spinner and amber `running` when pending, red `CI ✗ failing` when failed, or green `CI ✓ passing` otherwise), a segmented progress bar, and compact glyph counts, plus up to 3 red sanitized failed check names and `+N more failed`. Zero checks SHALL show muted `No checks reported` with no bar or counts.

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

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: Preview all comments
**Reason**: The card's total count now reports total review threads (`Y threads`) and opens the `Review threads` preview, so clicking the total count no longer opens the all-comments preview.
**Migration**: Use the `PR: Preview all comments` command-palette action to open the all-comments preview; clicking `Y threads` on the card opens the new `Review threads` preview.

