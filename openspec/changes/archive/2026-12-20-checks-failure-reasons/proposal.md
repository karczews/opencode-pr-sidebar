# Proposal

## Why

The checks preview dialog (issue #19, PR #69) shows each check's name, raw status/conclusion, and its run link — but nothing about *why* a check failed. Learning that today means leaving the TUI for the run page, even though GitHub already exposes the reason: conclusion gloss data (`workflowName`, `startedAt`, `completedAt`) is fetched and stripped, check-run annotations explain many failures verbatim, and the Actions job object names the failed step (issues #71 and #72, feasibility spiked live against this repo).

## What Changes

- Retain `workflowName`/`startedAt`/`completedAt` in `CheckEntry` parsing (already present in the `gh` rollup payload, currently dropped). Derive a humanized reason gloss for failed-bucket rows from the existing classification vocabulary — e.g. `CANCELLED` → cancelled, `TIMED_OUT` → timed out after 62m, `ACTION_REQUIRED` → action required — including a duration when start/completion times are valid. The gloss also covers `StatusContext` rows, which have no annotations concept.
- Fetch check-run annotations (capped per run) for the pull request's head commit via GraphQL, **eager-conditionally**: only when the rollup contains failed-bucket `CheckRun` entries, joined to rollup entries by `detailsUrl`/`databaseId`. Render sanitized annotation lines under failed rows (level, message, path when present) with an explicit `+N more annotations` note past the cap. Passed, skipped, and pending rows render no detail lines.
- In the same conditional fetch, take each failed run's step list from its check-run steps and render the first failed step under the check row (e.g. `Step failed: Run checks`). Non-Actions checks show no step line; when an annotation already carries a specific message, the step line still names the failing step.
- Detail is best-effort enrichment of the snapshot: annotation or step fetch failures degrade to the gloss-only rows, never fail the refresh, invent detail, or by themselves mark retained data stale. No extra GitHub fetch runs when a pull request has no failed-bucket `CheckRun` entries.
- No change to card counts, status classification, the dialog shell, frozen-at-open snapshot behavior, or the run-link behavior. No log downloads, no command-palette actions, and no retry/run actions in this change.

## Capabilities

### New Capabilities

<!-- None. This extends the existing pr-sidebar capability. -->

### Modified Capabilities

- `pr-sidebar`: new requirements for showing failure reasons (gloss, durations, annotations) and the failed step name in the checks preview; `Preview checks by status` is extended so failed rows carry these detail lines while passed/skipped/pending rows and all counting behavior stay unchanged.

## Impact

- `model.ts`: extend `CheckEntry` with `workflowName`/`startedAt`/`completedAt` and retain them in `parsePRData`; add annotation and failed-step types plus a gloss/duration helper keyed off the existing `checkStatusOf` failed bucket; add a conditional GraphQL detail fetch (annotations and steps paginated across up to three requests, parse, join by `detailsUrl`/`databaseId` with ambiguous shared matches left gloss-only, caps) wired into the monitor's `fetchAndPublish` after the counts fetch, with any detail failure degrading silently to gloss-only rows.
- `tui.tsx`: extend `CheckRow` to render gloss/duration, sanitized annotation lines with overflow note, and the failed-step line under failed rows only; passed/skipped/pending rows are unchanged.
- Tests: `test/model.test.ts` for parsing retention, gloss/duration mapping, annotation/step parsing and joining, caps, and the no-fetch-when-nothing-failed / failure-degrades behavior; `test/test-render.test.mjs` for detail-line rendering under failed rows only, sanitization, overflow, step line, and frozen-snapshot behavior.
- One new conditional GitHub fetch (up to three paginated GraphQL annotations-plus-steps requests, only when failed check runs exist); no new dependencies or breaking changes.
