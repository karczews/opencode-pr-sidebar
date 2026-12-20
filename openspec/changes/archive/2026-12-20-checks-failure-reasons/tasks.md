# Tasks

## 1. Model layer: rollup retention, gloss, and duration

- [x] 1.1 Extend `CheckEntry` with optional `workflowName`/`startedAt`/`completedAt`, retain them in `parsePRData`, and add `checkDurationOf` (missing/invalid/end-before-start → `undefined`; `45s`, `12m`, `1h`, `1h 5m` floored formats) plus `checkFailureGloss` (only for `checkStatusOf(check) === "failed"`: plain-words phrase for `FAILURE`/`ERROR`/`CANCELLED`/`TIMED_OUT`/`ACTION_REQUIRED`/`STARTUP_FAILURE`/`STALE`, `timed out after <duration>` for timeouts, cleaned workflow name and duration joined when present). Verify with unit tests in `test/model.test.ts` (`npm test`): `parsePRView` retains the three fields, the gloss matrix covers every failed token plus unknown-conclusion pending and passed/skipped/pending returning `undefined`, and duration edge cases return `undefined` instead of inventing a duration.

## 2. Model layer: conditional detail fetch, joining, and degradation

- [x] 2.1 Add the detail types and the single conditional GraphQL fetch: `checkDetailsQuery(ref)` (head-commit contexts page `first: 100`, `annotations(first: 3)` with `totalCount`, `steps(first: 20)`, modeled on `countsQuery`), `parseCheckDetails` (level whitelist, `cleanBody`+single-line sanitization with 300-char message cap, cleaned path/step names, first `FAILURE` step by smallest `number` with connection-order fallback, `annotationTotal`), `attachCheckDetails` (failed-bucket entries only; join by trimmed `detailsUrl`, fallback `/job/<id>` segment matched to `databaseId`; never by name), and `fetchCheckDetails` returning no detail on any execution/parse failure. Verify with unit tests (`npm test`): query shape and caps, parse/join fixtures including two same-name runs attaching by their distinct URLs, job-id fallback joining, passed-run detail discarded, overflow totals preserved, hostile text sanitized/capped, and malformed payloads yielding no detail.
- [x] 2.2 Wire the fetch into `fetchAndPublish` after the counts fetch and stale check, gated on a failed-bucket `CheckRun` existing in the rollup (`StatusContext`-only failures fetch nothing): attach detail to the published rollup, and swallow detail errors so the publish still succeeds with `error: ""` and gloss-only rows. Verify with monitor tests using a stub `execute` (`npm test`): zero detail calls when nothing failed or only `StatusContext`s failed, exactly one detail call when a check run failed, a throwing/malformed detail fetch still publishes counts and gloss with no stale marking, and an aborted/stale cycle discards late detail instead of publishing it.

## 3. Checks preview: detail lines in the dialog

- [x] 3.1 Extend `CheckRow` in `tui.tsx` to render, for failed-bucket rows only and before the link line: the gloss line, sanitized annotation lines (`<LEVEL> · <path> — <message>`, absent parts dropped, non-empty title before the message), the `+N more annotations` note when `annotationTotal` exceeds the shown count, and `Step failed: <name>` when a failed step is present. Passed, skipped, and pending rows render unchanged; the dialog shell, link behavior, and snapshot freezing are untouched. Verify with render tests in `test/test-render.test.mjs` (`npm run test:render`): a failed row showing gloss+annotations+step+link together; a degraded failed row (gloss fields only) with no annotation/step lines; a `StatusContext` failure glossed with nothing invented; passed/skipped/pending rows byte-identical to today in both filtered and grouped views; generic exit-code annotation still accompanied by its step line; overflow note wording; hostile annotation/step/workflow text rendered inertly; detail frozen in an open dialog across a poll refresh; and long annotation lines wrapping at narrow width without breaking row layout.

## 4. Integration verification

- [x] 4.1 Regenerate `dist` (`npm run compile`) and run the full gate `npm run check` (format, lint, import check, typecheck, dist verification, model tests, registration test, render tests); verify it passes with a clean dist diff.
- [x] 4.2 Audit the delta spec scenario-by-scenario against the new tests (gloss/duration/workflow, `StatusContext` gloss, unknown-conclusion exclusion, annotations with cap overflow and hostile text, no-fetch-without-failures, degrade-on-detail-failure, failed step selection including generic-annotation case, no-step degradation, frozen snapshot, and the modified preview requirement's filtered/grouped detail) and verify every scenario is exercised by at least one named test.

## Workflow follow-up

- Get the change reviewed and merged, then archive it with `openspec archive` (syncing the delta into `openspec/specs/pr-sidebar/spec.md`).
- Reference the archive in issues #71 and #72 on completion.
