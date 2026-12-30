# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
