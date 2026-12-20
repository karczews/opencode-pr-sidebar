# Spec Delta

## MODIFIED Requirements

### Requirement: Display comment counts
The system SHALL display comment activity as count summaries: unresolved review threads and total comments including general comments, reviews, and review threads.

#### Scenario: Comment counts
- **WHEN** the pull request has unresolved threads and total comments
- **THEN** the card shows both numbers, for example 4 unresolved and 12 total comments.

## ADDED Requirements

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
The system SHALL present preview content modally with its own Escape handler and close affordance, and dismissing it SHALL clear terminal selection and leave the sidebar card unchanged and untransformed.

#### Scenario: Escape dismisses preview
- **WHEN** the preview dialog is open and the user presses Escape
- **THEN** the dialog closes, terminal selection is cleared, and the sidebar card remains visible with the same content and expanded state.

#### Scenario: Close affordance dismisses preview
- **WHEN** the user activates the dialog's close affordance
- **THEN** the dialog closes and terminal selection is cleared without changing the sidebar.

#### Scenario: Preview text stays out of sidebar and toasts
- **WHEN** the preview is opened, scrolled, or closed
- **THEN** comment bodies render only inside the scrollable dialog, no preview content is shown in a toast or added to the sidebar, and the sidebar card's size and layout do not shift.

### Requirement: Preserve preview snapshot context
The preview dialog SHALL identify the pull request and show the snapshot's last-checked freshness at open time. When retained stale data is opened after a failed refresh, the dialog SHALL mark it stale with the failure kind while keeping the open preview frozen to that snapshot.

#### Scenario: Preview from stale snapshot
- **WHEN** the user opens either preview after a failed refresh retained the last successful comment data
- **THEN** the dialog identifies the pull request, shows the failed refresh as stale, and displays the retained snapshot freshness and comments.

#### Scenario: Fresh preview snapshot
- **WHEN** the user opens either preview from a successful refresh
- **THEN** the dialog shows the pull request number and title with the snapshot checked freshness and no stale warning.

### Requirement: Open comment previews from the command palette
The system SHALL expose keyboard-reachable command palette actions for unresolved-thread previews and all-comments previews whenever an active pull request is available.

#### Scenario: Preview commands open dialogs
- **WHEN** the user runs PR: Preview unresolved comments or PR: Preview all comments from the command palette on an active pull request
- **THEN** the matching preview dialog opens for the current pull request, and both commands are disabled when no active pull request is available.
