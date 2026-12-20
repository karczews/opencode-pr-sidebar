# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
