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
- **THEN** the card shows Refresh and does not show the Copy URL or Open actions.

#### Scenario: Actions visible while a pull request is displayed
- **WHEN** the card is expanded and displays a pull request, including retained stale data after a failed refresh
- **THEN** the card shows Refresh, Copy URL, and Open.
