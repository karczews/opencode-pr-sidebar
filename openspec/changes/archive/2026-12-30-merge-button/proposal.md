# Proposal

## Why

When a pull request is green and mergeable, the sidebar shows `Ready to merge` but offers no way to act on it — the user must leave the TUI, open the PR on GitHub, and click merge there. Putting a guarded `Merge` action next to the existing footer actions closes that loop without leaving OpenCode.

## What Changes

- Add a `Merge` button to the expanded card's footer, shown only when the displayed pull request is ready to merge (the same condition as the `Ready to merge` line); every blocker state hides it, and the merge line already explains why.
- Require explicit yes/no confirmation (`Merge pull request`, naming the PR) before any merge call; cancelling makes no API call and leaves the button available.
- Revalidate after confirmation: if the pull request's merge-relevant state changed while the dialog was open, abort with a `PR changed; confirm Merge again` warning toast instead of merging stale state.
- Merge with an explicit squash method (`gh pr merge --squash`, targeting the pull request's repository). `gh` requires a method flag when run non-interactively, so no-method/default behavior is not available from the plugin's subprocess; repositories that disallow squash merges surface an error toast and remain mergeable from GitHub.
- Disable the button while a merge is in flight so double-clicks cannot issue a second merge; release the guard on failure so the user can retry. On success, toast and force a refresh, which clears the merged pull request from the card via the existing open-only lookup.
- Update the README walkthrough to describe the Merge action.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-sidebar`: The card-actions requirements gain a confirmation-guarded `Merge` action visible only in the ready-to-merge state, with changed-state revalidation, in-flight suppression, and toast reporting; the actions-visible/hidden requirements cover the new button.

## Impact

- `model.ts`: merge-readiness action state derived from `mergeLineOf`; merge-state signature and GitHub CLI merge operation support guarded merges targeting the PR's repository.
- `tui.tsx`: footer `Merge` button, confirmation dialog, changed-state guard, in-flight guard, and result toasts, following the existing Rerun patterns.
- `test/model.test.ts`, `test/test-render.test.mjs`: cover visibility/action state, command invocation, confirmation/cancel, mid-dialog state change, failure, and double-click suppression.
- `dist/tui.js`, `dist/model.js`: rebuilt with `npm run compile`.
- `README.md`: update the card walkthrough and action notes.
- No new dependencies, credentials, or configuration; uses the existing authenticated `gh` CLI. The merge method is fixed to squash (an explicit, reviewed choice, not a silent default).
