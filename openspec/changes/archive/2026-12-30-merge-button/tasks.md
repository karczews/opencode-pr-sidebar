# Tasks

## 1. Model: merge action state and command

- [x] 1.1 Add `mergeActionState` to `model.ts` (hidden unless `mergeLineOf` is `Ready to merge`; disabled when stale or a merge for the PR key is in flight) and verify unit tests cover ready, each blocker, stale, and in-flight states in `test/model.test.ts`
- [x] 1.2 Add a merge-relevant state signature (merge fields plus `checksStateSignature`) and `mergePullRequest` running `gh pr merge <number> --squash --repo <host/owner/repo>` targeting the PR repository, honoring abort signals; verify unit tests assert exact args for same-repo and fork PRs, no call on aborted signal, and failure propagation
- [x] 1.3 Run the model tests (`npm run check` or the model test command) and verify they pass

## 2. TUI: Merge button, confirmation, guards

- [x] 2.1 Add the `Merge` footer button after `Open`, wired to `mergeActionState` (visible only when not hidden, disabled when disabled), and verify a headless render test shows it for a ready PR and hides it for blocker states in `test/test-render.test.mjs`
- [x] 2.2 Implement the confirm flow: yes/no dialog naming the PR, no call on cancel, revalidation against the captured signature with the `PR changed; confirm Merge again` warning toast on change; verify render tests cover confirm, cancel, and state-changed-while-open (fixture swap mid-dialog, as the rerun test does)
- [x] 2.3 Implement the in-flight guard (synchronous set before the `gh` call, no second call while running or during the post-success refresh), success toast plus forced refresh, and failure error toast with the guard released for retry; verify render tests cover success/toast/refresh, failure toast with retry available, and double-click issuing one merge call
- [x] 2.4 Run `npm run check` and verify format, lint, typecheck, model tests, registration test, and headless render tests all pass

## 3. Docs and final verification

- [x] 3.1 Update `README.md` card walkthrough/action notes for the `Merge` button (visibility condition, confirmation, squash method); verify the walkthrough text matches the implemented behavior
- [x] 3.2 Rebuild `dist/` (`npm run compile`) and run `npm run check` one final time; verify green with no unrelated diffs

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
