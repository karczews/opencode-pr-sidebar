# Tasks

## 1. Setup

- [x] 1.1 Confirm `npm run check` passes on the current branch before any change. Run `npm ci` if `node_modules` is missing; this establishes the baseline

## 2. Model support for rerun discovery and suppression

- [x] 2.1 Add model tests in `test/model.test.ts` for extracting distinct rerunnable workflow run IDs from failed Actions `CheckRun` details URLs matching the PR repository, ignoring failed `StatusContext` entries, non-Actions URLs, wrong-repository URLs, and duplicates, plus checks-signature and rerun-state helper cases (hidden, in-flight disabled, 10-second boundary, unchanged state, stale refresh, changed fresh state, and PR identity changes). Verify the new tests fail before implementation
- [x] 2.2 Implement the pure helpers in `model.ts` for run-ID discovery, checks-state signatures, and rerun visibility/suppression decisions with an explicit `now` and exported 10-second cooldown. Verify `npm test` passes
- [x] 2.3 Add model tests in `test/model.test.ts` for the rerun operation using the injectable executor: one `gh run rerun <id> --failed --repo <owner>/<repo>` call per distinct run in order, PR repository targeting, success/partial/complete-failure results, continuation after an individual failure, and abort behavior. Implement the operation in `model.ts` and verify `npm test` passes

## 3. Card Rerun action, confirmation, and tests

- [x] 3.1 Update `test/test-render.test.mjs` fixtures and harness so failed Actions checks include an Actions run `detailsUrl`, confirmations record options and support yes/no results, and palette commands can be invoked directly. Replace existing `Refresh` button clicks used to trigger manual refreshes with the `pr-sidebar.refresh` palette command, and update button/row helpers for a footer that may have no action row. Verify `npm run test:render` still passes
- [x] 3.2 Add render tests covering `Rerun` visibility only for rerunnable failed Actions checks (including hidden without active PR or for only non-rerunnable failures), confirmation cancel doing nothing and leaving the button available, confirmation yes calling the distinct rerun commands with toast feedback, immediate disabling and no re-enable while state is unchanged or stale, and hide or re-enable after a changed successful snapshot. Verify the new tests fail against the current `tui.tsx`
- [x] 3.3 Implement the card changes in `tui.tsx`: remove the footer `Refresh` action, render `Rerun` in its place only when the model helper allows it, use the host yes/no confirmation dialog, guard against PR changes while confirming, run the model rerun operation, show outcome toasts, trigger a forced refresh after the command, and keep per-PR suppression with the 10-second boundary timer while preserving the command-palette `PR: Refresh status` action. Verify `npm run test:render` and `npm run typecheck` pass
- [x] 3.4 Update `README.md` walkthrough to replace footer `Refresh` with failure-only `Rerun` (including confirmation/suppression) and document manual refresh through `PR: Refresh status`, including the empty-state note. Verify with `git diff README.md` that only intended lines changed and the `x-release-please` marker block is untouched
- [x] 3.5 Run `npm run compile` to regenerate `dist/tui.js` and `dist/model.js`. Verify `npm run verify:dist` exits 0

## 4. Integration check

- [x] 4.1 Run `npm run check` and verify that it exits 0

## Workflow follow-up

- Commit with a Conventional Commit, for example `feat(pr-sidebar): rerun failed checks from the card`.
- Archive the change after review is complete.
