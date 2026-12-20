# Spec Delta

## ADDED Requirements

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
The system SHALL open a centered xlarge preview dialog filtered to one status when a status count is activated, and showing all checks grouped by status when the `Checks` label is activated. Each row SHALL show the check name or context, its raw status, conclusion, or state, and its link target when available, with terminal controls removed from names.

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

## MODIFIED Requirements

### Requirement: Display checks aggregate counts
The system SHALL display check results as aggregate counts of passed, failed, and pending, plus skipped when present. Per-check names SHALL appear only in the checks preview dialog, never on the card.

#### Scenario: Counts line
- **WHEN** checks have completed with mixed results
- **THEN** the card shows counts such as 3 passed, 1 failed, 2 pending.

#### Scenario: No checks reported
- **WHEN** the pull request reports zero checks
- **THEN** the card shows No checks reported and MUST NOT present that as passing.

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
