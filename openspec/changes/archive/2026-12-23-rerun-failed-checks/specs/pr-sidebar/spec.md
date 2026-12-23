# Spec Delta

## ADDED Requirements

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
- **THEN** the card does not show `Rerun`, `Copy URL`, or `Open`.

#### Scenario: Actions visible while a pull request is displayed
- **WHEN** the card is expanded and displays a pull request, including retained stale data after a failed refresh
- **THEN** the card shows `Copy URL` and `Open`, and shows `Rerun` only when that displayed pull request has rerunnable failed GitHub Actions checks.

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
