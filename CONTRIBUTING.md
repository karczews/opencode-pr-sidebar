# Contributing

## Checks

Run `npm run check` before pushing: Biome check (format, lint, import
sorting), typecheck, dist verification, import check, tests. `model.ts` has
coverage floors of 85% lines / 85% branches / 85% functions. Use Conventional
Commits for commits and PR titles (`type(scope): subject`, lowercase
imperative subject).

## Updating a branch (dist/ conflicts)

`main` requires branches to be up to date before merging (`strict: true`).
GitHub's **Update branch** button merges `main` and re-runs CI automatically
when there are no conflicts; CI's `verify:dist` step confirms the rebuilt
`dist/` matches the committed files.

When conflicts block the button, never hand-edit conflict markers in `dist/`
— those files are generated from source. Identify the remote for the base
repository (`origin` for a direct clone, often `upstream` in a fork clone),
resolve every conflicted non-generated source file reported by `git status`,
and stage those resolved source files (never stage conflicted `dist/` yet).
Then rebuild:

```bash
base=origin # use upstream in a fork clone
git fetch "$base"
git merge "$base/main"
# Resolve every conflicted non-generated file reported by git status, then stage them.
git add model.ts tui.tsx scripts/compile.mjs # add any other resolved source files
npm ci && npm run compile &&
  git add dist &&
  git commit --no-edit &&
  git push
```

`npm ci && npm run compile` regenerates `dist/tui.js` and `dist/model.js` from
resolved source, overwriting `dist` conflict markers; chaining with `&&`
stages, commits, and pushes only after a successful build. `git commit
--no-edit` finishes the merge without opening an editor.

## Releases

Versions are managed by [release-please](https://github.com/googleapis/release-please):
`feat` → minor, `fix`/`perf` → patch, `!` (`feat!:`) → breaking (minor while `0.x`,
major after); `docs`/`chore`/`test`/`refactor` alone trigger no release.
Conventional commits on `main` accumulate into a release PR that bumps
`package.json`/`package-lock.json`, updates `CHANGELOG.md`, and tags
`vX.Y.Z` — patch/minor release PRs auto-merge once required checks pass
(configure the `ship-it-squirrel` GitHub App with the
`SHIP_IT_SQUIRREL_CLIENT_ID` variable and `SHIP_IT_SQUIRREL_PRIVATE_KEY`
secret so CI runs on them); major releases stay open for manual review. Do
not bump versions manually; CI rejects version edits in feature PRs. The
pinned install command in the README's Install section always points at the
latest tag.
