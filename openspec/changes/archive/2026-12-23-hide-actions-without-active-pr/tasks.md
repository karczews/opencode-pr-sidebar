# Tasks

## 1. Setup

- [x] 1.1 Confirm `npm run check` passes on the current branch before any change. Run `npm ci` if `node_modules` is missing. This establishes a baseline for later failures

## 2. Hide Copy URL and Open without an active PR

- [x] 2.1 Update `test/test-render.test.mjs`:
  - make `findButton` locate a button label independently of the `Copy URL` anchor, so it still works when `Copy URL` is hidden;
  - in the "no open PR" empty-state test, assert `Refresh` is visible and neither `Copy URL` nor `Open` appears;
  - in the authentication, rate-limit, and CLI-unavailable error tests, assert `Refresh` is visible and neither `Copy URL` nor `Open` appears;
  - in the merge/close clearing test, assert the cleared empty state hides `Copy URL` and `Open` while `Refresh` still works;
  - keep a check that an active PR shows `Copy URL` and `Open`, and assert the stale-data test keeps both visible after a failed refresh.

  Verify the new empty/error assertions fail against the current `tui.tsx` with `npm run test:render`
- [x] 2.2 In `tui.tsx` `Card`, keep the `Refresh` `ActionButton` unconditional and render `Copy URL` and `Open` only when `pr()` is present (for example with `<Show when={pr()}>`). Verify the updated and existing render tests pass with `npm run test:render`
- [x] 2.3 Update `README.md` empty-state note to say the card shows `No active pull request` and only the `Refresh` action. Verify with `git diff README.md` that only the intended lines changed and the `x-release-please` block is untouched
- [x] 2.4 Run `npm run compile` and stage the regenerated `dist/tui.js`. Verify `npm run verify:dist` exits 0

## 3. Integration check

- [x] 3.1 Run `npm run check` and verify that it exits 0

## Workflow follow-up

- Commit with a Conventional Commit, for example `feat(pr-sidebar): hide PR actions without active PR`.
- Archive the change after review is complete.
