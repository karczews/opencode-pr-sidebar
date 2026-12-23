# Proposal

## Why

The card footer always shows Copy URL and Open even when the branch has no active pull request. Both buttons do nothing in that state, so hiding them keeps the footer aligned with the actions that can actually run.

## What Changes

- When there is no active pull request (successful empty result, a lookup error that shows no PR, or an active PR cleared after merge/close), hide the Copy URL and Open buttons from the card footer.
- Keep Refresh visible in every expanded card state so the user can retry or re-check.
- Keep Copy URL and Open visible whenever an active pull request is displayed, including stale retained data during a failed refresh.
- Leave the command palette actions unchanged; they are already disabled when no active pull request exists.
- Update the README empty-state note to say the footer shows only Refresh without an active pull request.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-sidebar`: The "Clickable pull request number with open and copy actions" requirement adds that Copy URL and Open are shown only while an active pull request is displayed, and not in empty or error states with no pull request.

## Impact

- `tui.tsx`: Conditionally render the Copy URL and Open buttons in the card footer only when an active pull request is present.
- `test/test-render.test.mjs`: Assert empty and error states hide both buttons while keeping Refresh; update the action-button test helper that currently locates the footer through Copy URL; assert active and stale states still show both buttons.
- `dist/tui.js`: Rebuilt with `npm run compile`.
- `README.md`: Mention the reduced footer in the empty state.
- No model changes, new APIs, or dependencies.
