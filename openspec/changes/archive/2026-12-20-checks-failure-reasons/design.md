# Design

## Context

See proposal.md for motivation and the delta spec for the observable requirements. Current state shaping this design:

- `fetchAndPublish` (`model.ts`) runs `fetchActivePR` (`gh pr list`, rollup in `PR_LIST_FIELDS`) → `parsePRList`/`parsePRData` → `fetchCounts` (comments GraphQL) → publish. `parsePRData` retains `detailsUrl`/`targetUrl` on `CheckEntry` but strips `workflowName`/`startedAt`/`completedAt`, which the live `gh` rollup payload does carry (verified keys: `__typename, completedAt, conclusion, detailsUrl, name, startedAt, status, workflowName`).
- Classification has one source of truth: `checkStatusOf` buckets `CheckRun` conclusions `FAILURE/CANCELLED/TIMED_OUT/ACTION_REQUIRED/STARTUP_FAILURE/STALE` and `StatusContext` states `FAILURE/ERROR` into `failed`; counts and dialog groups already derive from it. The dialog (`tui.tsx` `CheckRow`) renders name, raw outcome tokens, and the validated link, frozen from the snapshot at open time; there are no detail lines today.
- Verified live against this repo (read-only spikes): GraphQL `CheckRun` exposes `databaseId`, `detailsUrl`, `annotations(first:N){totalCount nodes{annotationLevel title message path}}`, and `steps(first:N){nodes{name conclusion number}}` — a failed run returned annotation `Process completed with exit code 1.` (path `.github`) and steps with `Run checks` at `FAILURE` (number 5), in one query. `CheckAnnotation` has no plain line field usable here (`startLine` queries error; `location` is a span object), so annotations render `path` only. `pullRequest.commits(last:1)` was verified to resolve to the head commit (`headRefOid` matched for PR #69).
- Sanitization precedent: `clean()` (single-line, collapses whitespace) and `cleanBody()` (strips terminal controls/bidi, keeps newlines) in `model.ts`; plain-row rendering in the dialog needs no markdown.

## Goals / Non-Goals

**Goals:**

- Failure detail (gloss, annotations, failed step) computed in `model.ts` pure helpers keyed off `checkStatusOf`, so the dialog, card counts, and any future surface cannot disagree about which rows are failed.
- One conditional GraphQL detail fetch (up to 3 paginated requests), only when failed check runs exist; zero cost on green PRs.
- Detail travels inside the existing snapshot (`CheckEntry`), preserving frozen-at-open dialog behavior with no `tui.tsx` data-flow changes beyond `CheckRow` rendering.
- Any detail-fetch failure degrades to today's gloss/raw rows and never fails a refresh whose rollup and counts succeeded.

**Non-Goals:**

- Job logs (zip download/parse), the REST annotations endpoint (per-run calls, line numbers), and REST per-job step fetches — all superseded by the single GraphQL detail query below.
- Annotation line numbers: the GraphQL fields used expose `path` without a plain line field, so no line is rendered or invented.
- Detail for passed/skipped/pending rows (including warning annotations on passed runs), command-palette actions, retry/run actions, and markdown rendering of detail text.
- Caching detail across poll cycles or refetch throttling beyond the existing monitor throttle: detail is refetched with each refresh that has failures, matching how counts already refetch.

## Decisions

### Extend `CheckEntry`; gloss and duration are pure helpers

Extend `CheckEntry` with optional `workflowName`, `startedAt`, `completedAt` (retained in `parsePRData` via `optionalString`, like the link fields) and optional detail fields `annotations`, `annotationTotal`, `failedStep` (below). Add `checkFailureGloss(check)`: returns `undefined` unless `checkStatusOf(check) === "failed"`; otherwise one ` · `-joined line built from present parts — cleaned workflow name, the plain-words phrase (`FAILURE`/`ERROR` → failed/error, `CANCELLED` → cancelled, `TIMED_OUT` → timed out, `ACTION_REQUIRED` → action required, `STARTUP_FAILURE` → startup failure, `STALE` → stale, any other failed-bucket token → failed), and duration. `TIMED_OUT` phrases as `timed out after <duration>`; other phrases append the duration as its own part (e.g. `CI · failed · 12m`, `cancelled`). Add `checkDurationOf(check)`: parses `startedAt`/`completedAt`, returns `undefined` for missing/invalid/end-before-start, else `45s` under a minute, `12m` under an hour, `1h` / `1h 5m` at or past an hour (floored). Both helpers are unit-testable in `model.ts` without rendering, like `checkOutcomeOf`.

Alternative considered: compute the gloss in `tui.tsx` at render time. Rejected — duplicates the failed-bucket vocabulary outside the classifier's home and makes the mapping untestable without the render harness.

### One eager-conditional GraphQL detail query for annotations and steps

When the parsed rollup contains at least one failed-bucket `CheckRun` (`checkStatusOf === "failed"` and not `StatusContext`), `fetchAndPublish` — after the counts fetch and its stale check — runs a GraphQL detail fetch (`checkDetailsQuery(ref, after)`, modeled on `countsQuery`, exported for tests) for the head commit, paginating contexts via `endCursor` up to 3 pages:

`repository.pullRequest(number).commits(last: 1).nodes.commit.statusCheckRollup.contexts(first: 100, after: cursor)` (plus `pageInfo { hasNextPage endCursor }`) → on `CheckRun`: `databaseId detailsUrl`, `annotations(first: 3){totalCount nodes{annotationLevel title message path}}`, `steps(first: 20){nodes{name conclusion number}}`.

`parseCheckDetails` turns the payload into detail records keyed for joining; `attachCheckDetails(rollup, details)` returns a new rollup where only failed-bucket entries gain detail (data fetched for passed runs is discarded). The `fetchCheckDetails` wrapper stops pagination on any per-page failure — execution errors, buffer overflow, malformed JSON — keeping detail from pages already fetched (a first-page failure yields no detail); `fetchAndPublish` then publishes with whatever detail was gathered. Detail errors therefore never reach `publishError` and cannot mark data stale: the counts query already proved the same credentials transport works, and the gloss needs no fetch at all.

Alternatives considered:

- Extending the counts GraphQL query with annotations/steps. Rejected — it would fetch detail on every poll including green PRs, bloat the counts payload and its reduced-pages retry, and couple enrichment failure to primary counts failure.
- REST `actions/jobs/{id}` per failed run for steps (issue #72's original sketch) plus REST annotations. Rejected after live verification: GraphQL `CheckRun.steps` and `annotations` return the same data in the single conditional query, with one consistent head-commit snapshot, no per-jobid parsing for the primary path, and no N-call partial-failure surface. REST remains the fallback only if a future provider exposes steps nowhere else.
- Lazy fetch on dialog open. Rejected (user decision): async loading/error/cancellation states in a dialog that is currently synchronous and frozen-at-open, to save one query that only fires on failing PRs anyway.

### Join by `detailsUrl`, fall back to the job id in the URL

Detail records join rollup entries by exact trimmed `detailsUrl` (both sources are GitHub's own canonical URLs for the same run; the `gh` rollup carries no `databaseId`). Fallback: parse `/actions/runs/<run>/job/<job>` from the rollup `detailsUrl` and match a detail record's `databaseId` — for Actions runs the two are the same job id (verified). Joining never uses check names, so same-name re-runs attach to their own rows. Unmatched detail records are dropped; unmatched failed entries keep gloss-only rows. A head-commit mismatch (e.g. `commits(last:1)` not being the fetched head) therefore degrades to gloss-only instead of attaching another commit's reasons. `detailsUrl` is not a unique identity — integrators may share one URL across runs — so a URL or job id shared by multiple rollup entries or multiple detail records is ambiguous and stays gloss-only rather than borrowing another run's detail.

### Caps and sanitization fixed in `model.ts`

- Annotations: fetch and show at most 3 per check (`DETAIL_ANNOTATION_LIMIT`); `annotationTotal` (GraphQL `totalCount`) minus shown count renders as `+N more annotations` when positive.
- Steps: fetch `steps(first: 20)`; the failed step is the `conclusion === "FAILURE"` step with the smallest `number` (falling back to connection order when numbers are absent/invalid). A failure beyond the first 20 steps yields no step line — accepted degradation, noted as a risk.
- Contexts are paginated `first: 100` pages up to 3 pages total (300 contexts); failed runs past that bound get gloss-only rows. A failed later page keeps detail already fetched from earlier pages.
- Sanitization at parse time: annotation `message`/`title` and step names pass `cleanBody` then single-line collapse (`clean`), messages truncated to 300 characters; `path` passes `clean`; level is taken only from the known `CheckAnnotationLevel` values (`FAILURE`, `WARNING`, `NOTICE`, `NEUTRAL`), defaulting otherwise. Stored detail is therefore safe to render as plain text, and render tests assert the inert output.

### `tui.tsx`: detail lines under failed rows only

`CheckRow` gains, after the name/outcome line and before the link line, only when `checkStatusOf(check) === "failed"`: the gloss line (muted), one line per shown annotation (`<LEVEL> · <path> — <message>`, dropping absent path/title parts; `title` shown before the message only when non-empty), the `+N more annotations` note, and `Step failed: <name>`. Rendering joins fields the model already sanitized; no markdown. Passed/skipped/pending rows are byte-identical to today, and the dialog shell, snapshot freezing, and stale meta are untouched — detail arrives inside the frozen `CheckEntry[]`.

## Risks / Trade-offs

- **`commits(last: 1)` may not be the head commit in some PR shapes** → the `detailsUrl` join refuses foreign details, degrading to gloss-only rows; verified equal to `headRefOid` for PR #69. If cross-shape evidence appears, switch the query to resolve `headRefOid` first at the cost of one more call.
- **Poll cost while a PR is failing** → up to three GraphQL requests per refresh cycle (one per contexts page), only during failures, with the existing 32MB buffer as backstop (overflow keeps earlier pages' detail rather than retrying reduced, unlike counts). Green PRs pay nothing.
- **Payload includes steps/annotations for passed runs too** (the contexts connection cannot filter by conclusion) → bounded by the 300-context pagination cap and per-run caps; passed-run detail is parsed then discarded at attach time.
- **Jobs with more than 20 steps, or rollups over 300 contexts, lose step/annotation detail** → accepted: gloss + link remain, caps keep the poll payload predictable; raising caps is a constant change later.
- **Generic annotations** (`Process completed with exit code 1.`) → the step line covers Actions; non-Actions failures with only generic annotations still show gloss + raw tokens + link, no worse than today.
- **Hostile annotation/step/workflow text** → sanitized and length-capped in `model.ts` parse/helpers before storage; plain rows have no markup surface; render tests cover controls/bidi.

## Migration Plan

Additive only: new optional `CheckEntry` fields, one conditional fetch, extra lines under failed rows. No card text, counts, classification, or dialog-shell changes; no data migration. Rollback is a plain revert of the feature commits. Shipping gate is the existing `npm run check` (format, lint, imports, typecheck, dist compile, model/render tests) plus the new tests for gloss/duration, annotation/step parse-join, caps, degrade-on-failure, and no-fetch-when-green.
