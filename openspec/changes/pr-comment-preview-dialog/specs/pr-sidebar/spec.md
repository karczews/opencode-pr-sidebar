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
- **WHEN** the user opens the unresolved preview and no review threads are unresolved
- **THEN** the dialog shows an explicit empty message such as No unresolved review threads and no comment bodies.

### Requirement: Preview all comments
The system SHALL open a preview dialog showing all comments when the user activates the total count, including general comments, reviews, and review threads whether resolved or unresolved.

#### Scenario: Total count opens all comments
- **WHEN** the user left-clicks the total count on a pull request with comment activity
- **THEN** a centered xlarge dialog renders general comments, reviews, and review threads with author, creation time, and body, including review state for reviews and path, resolved state, and reply context for review threads.

#### Scenario: No comments to preview
- **WHEN** the user opens the all-comments preview and there are no comments, reviews, or review threads
- **THEN** the dialog shows an explicit empty message such as No comments and no invented entries.

### Requirement: Handle preview data limits and failures
The system SHALL bound fetched preview data to fixed page caps and handle truncated, empty, and failed comment data explicitly, never presenting missing data as complete or successful.

#### Scenario: Preview data truncated at the fetch cap
- **WHEN** a comment, review, or review-thread collection has more entries than the fetch cap
- **THEN** the dialog shows the fetched entries and an explicit notice that more entries exist, such as Showing first 100 of N, while the card's counts continue to show the totals reported by GitHub.

#### Scenario: Comment data fetch fails or is malformed
- **WHEN** fetching comment preview data fails or returns a malformed payload
- **THEN** the existing error and stale-data behavior applies: a first failure shows an error without a pull request card, and a later failure keeps the last successful card and preview data with the stale warning, never showing invented or empty preview data as a successful result.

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
