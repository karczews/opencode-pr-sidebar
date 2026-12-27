# Proposal

## Why

When checks fail, the sidebar helps diagnose the failure but still requires leaving OpenCode to rerun the failed CI runs on GitHub. Replacing the card's manual Refresh button with a guarded Rerun action puts recovery next to the diagnosis while preventing accidental duplicate reruns while GitHub updates.

## What Changes

- Replace the expanded card's footer `Refresh` button with `Rerun`; automatic polling and the command-palette `PR: Refresh status` action stay unchanged.
- Show `Rerun` only when the displayed pull request has failed GitHub Actions checks whose workflow runs can be identified. Failed checks that cannot be rerun through GitHub Actions do not make the button appear.
- Ask for explicit yes/no confirmation before rerunning; cancelling makes no API call and does not suppress the button.
- On confirmation, rerun failed jobs for every distinct failed workflow run on the pull request and report success, partial failure, or failure in a toast.
- Disable the button while the request runs, then keep it suppressed for at least 10 seconds and until a successful refresh (automatic or command-palette) returns a changed checks snapshot for that pull request; if every rerun fails, clear suppression so the user can retry. It disappears when no failures remain and becomes available again only when fresh state contains new rerunnable failures.
- Update the README walkthrough to describe Rerun and the retained command-palette manual refresh.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-sidebar`: The clickable-PR-actions and refresh requirements change so the footer action is a guarded, failure-only `Rerun` button rather than `Refresh`, while manual refresh remains available through the command palette and automatic polling is unchanged.

## Impact

- `tui.tsx`: replace the footer action, add confirmation, disabled/suppressed state, and toast feedback.
- `model.ts`: resolve rerunnable workflow-run IDs from failed Actions checks and add a GitHub CLI rerun operation targeting the PR's repository.
- `test/model.test.ts`, `test/test-render.test.mjs`: cover candidate selection, shared-run deduplication, command invocation, confirmation/cancel, visibility, and post-confirmation suppression.
- `dist/tui.js`, `dist/model.js`: rebuilt with `npm run compile`.
- `README.md`: update the card walkthrough and action notes.
- No new dependencies or credentials; uses the existing authenticated `gh` CLI.
