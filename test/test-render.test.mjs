import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const PR_VIEW = {
	url: "https://github.com/owner/repo/pull/42",
	number: 42,
	title: "Example smoke PR",
	state: "OPEN",
	isDraft: false,
	additions: 20,
	deletions: 3,
	changedFiles: 2,
	headRefName: "feature",
	headRefOid: "headsha42",
	baseRefName: "main",
	mergeable: "MERGEABLE",
	mergeStateStatus: "CLEAN",
	reviewDecision: "APPROVED",
	statusCheckRollup: [
		{
			__typename: "CheckRun",
			name: "build",
			status: "COMPLETED",
			conclusion: "SUCCESS",
		},
		{
			__typename: "CheckRun",
			name: "lint",
			status: "COMPLETED",
			conclusion: "FAILURE",
			detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/201",
		},
	],
	updatedAt: "2026-11-08T12:00:00Z",
	isCrossRepository: false,
	headRepository: { nameWithOwner: "owner/repo" },
};

const COUNTS = {
	data: {
		repository: {
			pullRequest: {
				comments: {
					totalCount: 1,
					nodes: [
						{
							author: { login: "alice" },
							createdAt: "2026-12-19T10:00:00Z",
							body: "General discussion",
						},
					],
				},
				reviews: {
					totalCount: 2,
					nodes: [
						{
							author: { login: "bob" },
							state: "APPROVED",
							createdAt: "2026-12-19T11:00:00Z",
							body: "Looks good",
						},
						{
							author: { login: "carol" },
							state: "COMMENTED",
							createdAt: "2026-12-19T11:05:00Z",
							body: "",
						},
					],
				},
				reviewThreads: {
					totalCount: 2,
					nodes: [
						{
							isResolved: false,
							path: "src/login.ts",
							comments: {
								totalCount: 2,
								nodes: [
									{
										author: { login: "dave" },
										createdAt: "2026-12-19T12:00:00Z",
										body: "Unresolved root",
									},
									{
										author: { login: "erin" },
										createdAt: "2026-12-19T12:10:00Z",
										body: "Reply detail",
									},
								],
							},
						},
						{
							isResolved: true,
							path: "src/logout.ts",
							comments: {
								totalCount: 1,
								nodes: [
									{
										author: { login: "frank" },
										createdAt: "2026-12-19T13:00:00Z",
										body: "Resolved note",
									},
								],
							},
						},
					],
				},
			},
		},
	},
};

const EMPTY_COUNTS = {
	data: {
		repository: {
			pullRequest: {
				comments: { totalCount: 0, nodes: [] },
				reviews: { totalCount: 0, nodes: [] },
				reviewThreads: { totalCount: 0, nodes: [] },
			},
		},
	},
};

const TRUNCATED_COUNTS = {
	data: {
		repository: {
			pullRequest: {
				comments: {
					totalCount: 250,
					nodes: [
						{
							author: { login: "alice" },
							createdAt: "2026-12-19T10:00:00Z",
							body: "First page comment",
						},
					],
				},
				reviews: { totalCount: 7, nodes: [] },
				reviewThreads: {
					totalCount: 120,
					nodes: [
						{
							isResolved: false,
							path: "src/page.ts",
							comments: {
								totalCount: 9,
								nodes: [
									{
										author: { login: "dave" },
										createdAt: "2026-12-19T12:00:00Z",
										body: "Thread page",
									},
									{
										author: { login: "erin" },
										createdAt: "2026-12-19T12:10:00Z",
										body: "Reply page",
									},
								],
							},
						},
					],
				},
			},
		},
	},
};

function setupWorktree({
	repo = "git",
	branch = "feature",
	gh = "ok",
	pr = {},
	counts = COUNTS,
	details = null,
	trackedRepo = null,
	trackedRemoteUrl = null,
	gitLog = false,
} = {}) {
	const dir = mkdtempSync(join(tmpdir(), "pr-sidebar-"));
	const bin = join(dir, "bin");
	const repoDir = join(dir, "repo");
	mkdirSync(bin, { recursive: true });
	if (repo === "git") {
		execFileSync("git", ["init", "-q", "-b", branch === "detached" ? "feature" : branch, repoDir]);
		execFileSync("git", ["-C", repoDir, "config", "user.email", "t@t"]);
		execFileSync("git", ["-C", repoDir, "config", "user.name", "t"]);
		writeFileSync(join(repoDir, "f.txt"), "hi\n");
		execFileSync("git", ["-C", repoDir, "add", "."]);
		execFileSync("git", ["-C", repoDir, "commit", "-qm", "init"]);
		if (trackedRepo || trackedRemoteUrl) {
			const originRepo = trackedRepo ?? "owner/repo";
			execFileSync("git", [
				"-C",
				repoDir,
				"remote",
				"add",
				"origin",
				`https://github.com/${originRepo}.git`,
			]);
			const actualBranch = branch === "detached" ? "feature" : branch;
			execFileSync("git", [
				"-C",
				repoDir,
				"config",
				`branch.${actualBranch}.remote`,
				trackedRemoteUrl ?? "origin",
			]);
		}
		if (branch === "detached") {
			execFileSync("git", ["-C", repoDir, "checkout", "-q", "--detach", "HEAD"]);
		}
	} else {
		mkdirSync(repoDir, { recursive: true });
	}
	if (gh === "missing") {
		const gitPath = spawnSync("sh", ["-c", "command -v git"], {
			encoding: "utf8",
		}).stdout.trim();
		execFileSync("ln", ["-s", gitPath, join(bin, "git")]);
	} else {
		const script = [
			"#!/bin/sh",
			`echo "gh-called $*" >> ${join(dir, "calls.log")}`,
			`if [ -f ${join(dir, "fail-now")} ]; then echo "network down" >&2; exit 1; fi`,
			'if [ "$1" = "run" ] && [ "$2" = "rerun" ]; then',
			`  if [ -f ${join(dir, "fail-rerun")} ] || [ -f ${join(dir, "fail-rerun-$3")} ]; then echo "rerun failed" >&2; exit 1; fi`,
			"  exit 0",
			"fi",
			'if [ "$1" = "pr" ] && [ "$2" = "merge" ]; then',
			`  if [ -f ${join(dir, "fail-merge")} ]; then echo "merge failed" >&2; exit 1; fi`,
			`  if [ -f ${join(dir, "hold-merge")} ]; then : > ${join(dir, "merge-started")}; while [ -f ${join(dir, "hold-merge")} ]; do sleep 0.05; done; fi`,
			`  if [ -f ${join(dir, "queue-merge")} ]; then echo "Pull request added to the merge queue"; exit 0; fi`,
			"  exit 0",
			"fi",
			'case "$GH_MODE" in',
			'  absent) if [ "$1" = "pr" ]; then echo "[]"; exit 0; fi; echo "no pull requests found for branch" >&2; exit 1;;',
			'  auth) echo "HTTP 401 Bad credentials" >&2; exit 1;;',
			'  ratelimit) echo "API rate limit exceeded" >&2; exit 1;;',
			'  *) if [ "$1" = "pr" ]; then',
			'       if [ "$2" != "list" ]; then echo "unexpected gh pr invocation: $*" >&2; exit 1; fi',
			`       if [ -f ${join(dir, "hold-list")} ]; then : > ${join(dir, "list-started")}; while [ -f ${join(dir, "hold-list")} ]; do sleep 0.05; done; fi`,
			`       cat ${join(dir, "pr.json")}; exit 0`,
			"     fi",
			`     case "$*" in *"commits(last: 1)"*) cat ${join(dir, "detail.json")}; exit 0;; esac`,
			`     cat ${join(dir, "counts.json")}; exit 0;;`,
			"esac",
		].join("\n");
		writeFileSync(join(bin, "gh"), `${script}\n`, { mode: 0o775 });

		writeFileSync(join(dir, "pr.json"), JSON.stringify([{ ...PR_VIEW, ...pr }]));
		writeFileSync(join(dir, "counts.json"), JSON.stringify(counts));
		writeFileSync(join(dir, "detail.json"), JSON.stringify(details ?? {}));
	}
	assert.ok(
		!(gitLog && gh === "missing"),
		"gitLog cannot combine with gh=missing (bin/git is a symlink to real git there)",
	);
	if (gitLog) {
		const realGit =
			spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout?.trim() ?? "";
		assert.ok(
			realGit.startsWith("/") && existsSync(realGit) && !/["$`\n]/.test(realGit),
			`gitLog: command -v git must resolve to an existing absolute path, got ${JSON.stringify(realGit)}`,
		);
		assert.notEqual(realGit, join(bin, "git"), "gitLog: shim must not exec itself");
		// Log after git completes (exit preserved): the milestone is "the monitor's
		// detect call finished", not merely that it started.
		const logArg = `'${join(dir, "git-calls.log").replaceAll("'", `'\\''`)}'`;
		writeFileSync(
			join(bin, "git"),
			`#!/bin/sh\n"${realGit}" "$@"\ns=$?\necho "git-called $* exit=$s" >> ${logArg}\nexit $s\n`,
			{ mode: 0o775 },
		);
	}
	return { dir, repoDir, bin };
}

function readLogLines(path) {
	try {
		return readFileSync(path, "utf8")
			.split("\n")
			.filter((line) => line.length > 0);
	} catch {
		return [];
	}
}

function ghCalls(dir) {
	return readLogLines(join(dir, "calls.log"));
}

function gitCalls(dir) {
	return readLogLines(join(dir, "git-calls.log"));
}

async function compilePlugin(outDir) {
	mkdirSync(outDir, { recursive: true });
	const { transformSolidSource } = await import(
		"../node_modules/@opentui/solid/scripts/solid-transform.js"
	);
	const { readFileSync } = await import("node:fs");
	const transformed = await transformSolidSource(readFileSync(join(root, "tui.tsx"), "utf8"), {
		filename: "tui.tsx",
	});
	writeFileSync(join(outDir, "tui.js"), transformed.replaceAll('"./model.ts"', '"./model.js"'));
	const compiled = spawnSync(
		process.execPath,
		[
			join(root, "node_modules", "typescript", "bin", "tsc"),
			"-p",
			join(root, "tsconfig.dist.json"),
			"--outDir",
			outDir,
		],
		{ cwd: root },
	);
	assert.equal(compiled.status, 0, compiled.stderr.toString() || compiled.stdout.toString());
}

// Distinct, non-white colors for the text tokens the card picks by tone, so render
// tests can tell the tones apart; every other token except the link stays white.
const TONE_RGB = {
	base: [0, 0, 255],
	muted: [0, 255, 255],
	success: [0, 255, 0],
	warning: [255, 255, 0],
	error: [255, 0, 0],
};

// Distinct color for the PR title link, so render tests can tell it from body text.
const LINK_RGB = [255, 0, 255];

function makeTheme(RGBA) {
	const c = () => RGBA.fromInts(255, 255, 255, 255);
	const tone = (name) => RGBA.fromInts(...TONE_RGB[name], 255);
	const stateful = () => ({
		base: c(),
		hover: c(),
		active: c(),
		disabled: c(),
		state: () => c(),
	});
	const feedback = () => ({
		error: { base: tone("error"), muted: c() },
		warning: { base: tone("warning"), muted: c() },
		success: { base: tone("success"), muted: c() },
		info: { base: c(), muted: c() },
	});
	const markdown = {
		text: c(),
		heading: c(),
		link: RGBA.fromInts(...LINK_RGB, 255),
		linkText: c(),
		code: c(),
		blockQuote: c(),
		emphasis: c(),
		strong: c(),
		horizontalRule: c(),
		listItem: c(),
		listEnumeration: c(),
		image: c(),
		imageText: c(),
		codeBlock: c(),
	};
	return {
		text: {
			base: tone("base"),
			muted: tone("muted"),
			faint: c(),
			action: {
				primary: stateful(),
				secondary: stateful(),
				destructive: stateful(),
			},
			formfield: stateful(),
			feedback: feedback(),
		},
		background: {
			base: c(),
			raised: { base: c(), high: c(), max: c() },
			action: {
				primary: stateful(),
				secondary: stateful(),
				destructive: stateful(),
			},
			formfield: stateful(),
			feedback: {
				error: { base: c() },
				warning: { base: c() },
				success: { base: c() },
				info: { base: c() },
			},
		},
		border: { base: c() },
		scrollbar: { base: c() },
		diff: {
			text: { added: c(), removed: c(), context: c(), hunkHeader: c() },
			background: { added: c(), removed: c(), context: c() },
			highlight: { added: c(), removed: c() },
			lineNumber: {
				text: c(),
				background: { added: c(), removed: c() },
			},
		},
		markdown,
		syntax: {},
		hue: {},
		categorical: [],
		source: () => undefined,
		increase: c,
		decrease: c,
		surface: () => makeTheme(RGBA),
	};
}

async function setupPlugin(directory, toasts = []) {
	const { RGBA } = await import("@opentui/core");
	const outDir = join(root, ".tmp-render");
	const plugin = (await import(`${pathToFileURL(join(outDir, "tui.js")).href}?x=${Date.now()}`))
		.default;
	const slots = [];
	const layers = [];
	const events = [];
	const dialog = {
		opens: [],
		sets: [],
		confirms: [],
		clears: 0,
		events: [],
	};
	let confirmResult = true;
	let holdConfirm = false;
	let releaseConfirm;
	let selectionClears = 0;
	const context = {
		options: {},
		location: { directory },
		app: { version: "0.0.0", channel: "test" },
		renderer: {
			clearSelection: () => {
				selectionClears++;
				dialog.events.push("clearSelection");
			},
		},
		client: {},
		data: {
			on: (type, handler) => {
				events.push({ type, handler });
				return () => {};
			},
			location: { default: () => ({ directory }) },
		},
		attention: { notify: async () => ({ ok: true }) },
		theme: makeTheme(RGBA),
		themeMode: "dark",
		markdown: { registerCodeBlockRenderer: () => () => {} },
		keymap: {
			layer: (factory) => {
				layers.push(factory());
			},
		},
		storage: {},
		ui: {
			slot: (claim) => {
				slots.push(claim);
				return () => {};
			},
			toast: {
				show: (options) => toasts.push(options),
			},
			dialog: {
				show: (render) => {
					dialog.opens.push({ render });
					dialog.events.push("dialog.show");
				},
				set: (options) => {
					dialog.sets.push(options);
					dialog.events.push("dialog.set");
				},
				clear: () => {
					dialog.clears++;
					dialog.events.push("dialog.clear");
				},
				alert: async () => {},
				confirm: async (options) => {
					dialog.confirms.push(options);
					if (holdConfirm) {
						holdConfirm = false;
						await new Promise((resolve) => {
							releaseConfirm = resolve;
						});
					}
					return confirmResult;
				},
				prompt: async () => undefined,
				select: async () => undefined,
			},
		},
	};
	const cleanup = await plugin.setup(context);
	assert.equal(slots.length, 1, "one sidebar claim must be registered");
	assert.equal(slots[0].append, "sidebar.content");
	return {
		render: (input = { sessionID: "ses-test" }) => slots[0].render(input),
		cleanup,
		layers,
		events,
		dialog,
		toasts,
		setConfirmResult(value) {
			confirmResult = value;
		},
		deferNextConfirm() {
			holdConfirm = true;
			return () => {
				releaseConfirm?.();
				releaseConfirm = undefined;
			};
		},
		get selectionClears() {
			return selectionClears;
		},
	};
}

async function renderCard(directory) {
	const { testRender } = await import("@opentui/solid");
	const harness = await setupPlugin(directory);
	const setup = await testRender(harness.render, { width: 100, height: 40 });
	setup.__harness = harness;
	return setup;
}

async function capture(setup) {
	// The native session can hold the output buffer mid-frame; retry briefly.
	for (let attempt = 0; ; attempt++) {
		try {
			return setup.captureCharFrame();
		} catch (error) {
			if (attempt >= 20 || !String(error).includes("OutputBusy")) {
				throw error;
			}
			await setup.flush();
			await sleep(50);
		}
	}
}

async function captureSpans(setup) {
	for (let attempt = 0; ; attempt++) {
		try {
			return setup.captureSpans();
		} catch (error) {
			if (attempt >= 20 || !String(error).includes("OutputBusy")) {
				throw error;
			}
			await setup.flush();
			await sleep(50);
		}
	}
}

// Waits are event-anchored, never duration-anchored: pollFor watches the frame,
// waitForLog watches a call log, awaitStableFrame confirms quiescence after a
// milestone. A fixed sleep proves only that time passed (the old settle()).
async function pollFor(setup, predicate, { timeoutMs = 15_000, intervalMs = 50, label } = {}) {
	const start = Date.now();
	let frame = await capture(setup);
	while (!predicate(frame)) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(
				`pollFor timeout (${timeoutMs}ms): ${label ?? predicate}\n--- last frame ---\n${frame}`,
			);
		}
		await setup.flush();
		await sleep(intervalMs);
		frame = await capture(setup);
	}
	return frame;
}

async function waitForLog(logPath, predicate, label, { timeoutMs = 15_000, intervalMs = 50 } = {}) {
	const start = Date.now();
	let lines = readLogLines(logPath);
	while (!predicate(lines)) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(
				`waitForLog timeout (${timeoutMs}ms): ${label}\n--- ${logPath} ---\n${lines.join("\n")}`,
			);
		}
		await sleep(intervalMs);
		lines = readLogLines(logPath);
	}
	return lines;
}

async function waitForCondition(predicate, label, { timeoutMs = 15_000, intervalMs = 25 } = {}) {
	const start = Date.now();
	while (!predicate()) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(`waitForCondition timeout (${timeoutMs}ms): ${label}`);
		}
		await sleep(intervalMs);
	}
}

async function awaitStableFrame(
	setup,
	{ minWindowMs = 0, intervalMs = 50, timeoutMs = 15_000 } = {},
) {
	assert.ok(minWindowMs <= timeoutMs, "awaitStableFrame: minWindowMs must not exceed timeoutMs");
	const start = Date.now();
	let frame = await capture(setup);
	let stableSince = Date.now();
	for (;;) {
		await setup.flush();
		await sleep(intervalMs);
		const next = await capture(setup);
		if (next !== frame) {
			frame = next;
			stableSince = Date.now();
		} else if (Date.now() - stableSince >= minWindowMs) {
			return frame;
		}
		if (Date.now() - start > timeoutMs) {
			throw new Error(`awaitStableFrame timeout (${timeoutMs}ms)\n--- last frame ---\n${frame}`);
		}
	}
}

function findText(spans, needle) {
	for (let y = 0; y < spans.lines.length; y++) {
		let x = 0;
		for (const span of spans.lines[y].spans) {
			if (typeof span.text === "string" && span.text.includes(needle)) {
				return { x: x + 1, y };
			}
			x += span.width || span.text.length;
		}
	}
	return null;
}

function findTextExact(spans, needle) {
	for (let y = 0; y < spans.lines.length; y++) {
		let x = 0;
		for (const span of spans.lines[y].spans) {
			if (typeof span.text === "string" && span.text.includes(needle)) {
				const offset = span.text.indexOf(needle);
				return { x: x + offset + 1, y };
			}
			x += span.width || span.text.length;
		}
	}
	return null;
}

function findAllTextExact(spans, needle) {
	const found = [];
	for (let y = 0; y < spans.lines.length; y++) {
		let x = 0;
		for (const span of spans.lines[y].spans) {
			if (typeof span.text === "string" && span.text.includes(needle)) {
				found.push({ x: x + span.text.indexOf(needle) + 1, y });
			}
			x += span.width || span.text.length;
		}
	}
	return found;
}

function spanFor(spans, needle) {
	const at = findText(spans, needle);
	assert.ok(at, `missing ${JSON.stringify(needle)}`);
	const line = spans.lines[at.y];
	const span = line.spans.find(
		(candidate) => typeof candidate.text === "string" && candidate.text.includes(needle),
	);
	assert.ok(span, `missing span ${JSON.stringify(needle)}`);
	return { at, span };
}

async function renderDialog(harness) {
	const opened = harness.dialog.opens.at(-1);
	assert.ok(opened, "dialog must be shown");
	const { testRender } = await import("@opentui/solid");
	return await testRender(opened.render, { width: 100, height: 60 });
}

function findTextOnRow(spans, needle, y) {
	let x = 0;
	for (const span of spans.lines[y].spans) {
		if (typeof span.text === "string" && span.text.includes(needle)) {
			return { x: x + 1, y };
		}
		x += span.width || span.text.length;
	}
	return null;
}

function findButton(spans, label) {
	// Buttons share the footer row when any footer action is visible.
	const anchor =
		findText(spans, "Copy URL") ?? findText(spans, "Rerun") ?? findText(spans, "Refresh");
	if (!anchor) {
		return null;
	}
	return findTextOnRow(spans, label, anchor.y);
}

async function invokePaletteCommand(setup, id) {
	const command = setup.__harness.layers
		.flatMap((layer) => layer.commands ?? [])
		.find((candidate) => candidate.id === id);
	assert.ok(command, `palette command ${id} must be registered`);
	if (typeof command.enabled === "function") {
		assert.ok(command.enabled(), `palette command ${id} must be enabled`);
	}
	await command.run();
	await setup.flush();
}

async function clickButton(setup, label) {
	const at = findButton(await captureSpans(setup), label);
	assert.ok(at, `${label} button must be visible`);
	await setup.mockMouse.click(at.x, at.y, 0);
	await setup.flush();
}

// Clicks Merge until its dialog opens or attempts run out; used where a
// refresh or guard release lands asynchronously after the preceding step.
async function clickMergeUntilConfirm(setup, harness, count) {
	for (let attempt = 0; attempt < 50; attempt++) {
		await clickButton(setup, "Merge");
		if (harness.dialog.confirms.length >= count) {
			return true;
		}
		await sleep(100);
	}
	return false;
}

// Spans above the actions row, so the "Open" button never counts as a status line.
function cardBodySpans(spans) {
	const actions = findText(spans, "Copy URL");
	assert.ok(actions, "actions row must be visible");
	return spans.lines.slice(0, actions.y).flatMap((line) => line.spans);
}

function colorsOf(spans, text) {
	return spans.filter((span) => span.text.trim() === text).map((span) => span.fg.toInts());
}

async function runCase(options, fn) {
	const previousPath = process.env.PATH ?? "";
	const previousGhMode = process.env.GH_MODE;
	const { dir, repoDir, bin } = setupWorktree(options);
	try {
		await compilePlugin(join(root, ".tmp-render"));
		if (options.gh === "missing") {
			process.env.PATH = bin;
		} else {
			process.env.PATH = `${bin}${previousPath ? `:${previousPath}` : ""}`;
		}
		if (options.gh && options.gh !== "missing") {
			process.env.GH_MODE = options.gh;
		} else {
			delete process.env.GH_MODE;
		}
		const setup = await renderCard(repoDir);
		try {
			await fn(setup, { dir, repoDir });
		} finally {
			await setup.dispose();
		}
	} finally {
		process.env.PATH = previousPath;
		if (previousGhMode === undefined) {
			delete process.env.GH_MODE;
		} else {
			process.env.GH_MODE = previousGhMode;
		}
		rmSync(dir, { recursive: true, force: true });
	}
}

test("sidebar card renders every P0 field for the current-branch PR", async () => {
	await runCase({}, async (setup) => {
		const frame = await pollFor(
			setup,
			(text) => text.includes("Example smoke PR") && text.includes("Ready to merge"),
		);
		for (const expected of [
			"Pull Request",
			"#42",
			"Example smoke PR",
			"feature",
			"main",
			"Review: Approved",
			"Ready to merge",
			"CI ✗ failing",
			"✓ 1",
			"✗ 1",
			"◌ 0",
			"✗ lint",
			"+20",
			"-3",
			"2 files",
			"1 unresolved / 2 threads",
			"Updated",
			"Checked",
			"Rerun",
		]) {
			assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
		}
		assert.ok(!frame.includes("Refresh"), "footer must not show a Refresh button");
		assert.ok(!frame.includes("STALE"), "must not show stale state on success");
	});
});

test("sidebar card shows the explicit empty state when the branch has no open PR", async () => {
	await runCase({ gh: "absent" }, async (setup, { dir }) => {
		const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
		assert.ok(frame.includes("No active pull request"));
		assert.ok(!frame.includes("#42"), "must not show another PR");
		assert.ok(!frame.includes("STALE"), "absent PR is not stale data");
		assert.ok(
			!frame.includes("unavailable") && !frame.includes("failed"),
			"absence is not an error",
		);
		const calls = ghCalls(dir);
		assert.ok(
			calls.some(
				(line) =>
					line.includes("pr list") &&
					line.includes("--state open") &&
					line.includes("--head feature"),
			),
			"lookup must use the explicit open-only branch list",
		);
		assert.ok(
			!calls.some((line) => line.includes("graphql")),
			"empty result needs no counts query",
		);
		const spans = setup.captureSpans();
		assert.equal(findButton(spans, "Rerun"), null, "Rerun button must be hidden");
		assert.equal(findButton(spans, "Refresh"), null, "Refresh button must be hidden");
		assert.equal(findButton(spans, "Copy URL"), null, "Copy URL button must be hidden");
		assert.equal(findButton(spans, "Open"), null, "Open button must be hidden");
	});
});

test("sidebar card hides in non-git directories without querying GitHub", async () => {
	await runCase({ repo: "plain", gitLog: true }, async (setup, { dir }) => {
		await waitForLog(
			join(dir, "git-calls.log"),
			(lines) =>
				lines.some((line) => line.includes("rev-parse --show-toplevel") && line.includes("exit=")),
			"monitor detectRepo git call finished",
		);
		const frame = await awaitStableFrame(setup);
		assert.ok(!frame.includes("Pull Request"), "card must stay hidden");
		assert.deepEqual(ghCalls(dir), [], "must not query GitHub outside repositories");
		assert.ok(
			gitCalls(dir).some(
				(line) => line.includes("rev-parse --show-toplevel") && line.includes("exit=128"),
			),
			"detection must have run and failed outside a repository",
		);
	});
});

test("sidebar card hides on detached HEAD without querying GitHub", async () => {
	await runCase({ branch: "detached", gitLog: true }, async (setup, { dir }) => {
		await waitForLog(
			join(dir, "git-calls.log"),
			(lines) =>
				lines.some((line) => line.includes("rev-parse --show-toplevel") && line.includes("exit=")),
			"monitor detectRepo git call finished",
		);
		const frame = await awaitStableFrame(setup);
		assert.ok(!frame.includes("Pull Request"), "card must stay hidden");
		assert.deepEqual(ghCalls(dir), [], "must not query GitHub on detached HEAD");
		assert.ok(
			gitCalls(dir).some(
				(line) => line.includes("rev-parse --show-toplevel") && line.includes("exit=0"),
			),
			"detection must have run and resolved HEAD",
		);
	});
});

test("sidebar card excludes a branch/PR head mismatch without extra queries", async () => {
	await runCase({ branch: "other" }, async (setup, { dir }) => {
		const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
		assert.ok(frame.includes("No active pull request"));
		assert.ok(!frame.includes("#42"), "must never show a mismatched PR");
		const calls = ghCalls(dir);
		assert.ok(calls.length >= 1, "lookup must have been attempted");
		assert.ok(
			!calls.some((line) => line.includes("graphql")),
			"must not fetch counts for a mismatched PR",
		);
	});
});

test("sidebar card shows authentication errors without PR data", async () => {
	await runCase({ gh: "auth" }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("GitHub authentication required"));
		assert.ok(frame.includes("GitHub authentication required"));
		assert.ok(!frame.includes("#42"), "must not invent PR data");
		assert.ok(!frame.includes("STALE"), "initial failure is not stale data");
		assert.ok(!frame.includes("No active pull request"), "auth failure is not an empty result");
		const spans = setup.captureSpans();
		assert.equal(findButton(spans, "Rerun"), null, "Rerun button must be hidden");
		assert.equal(findButton(spans, "Refresh"), null, "Refresh button must be hidden");
		assert.equal(findButton(spans, "Copy URL"), null, "Copy URL button must be hidden");
		assert.equal(findButton(spans, "Open"), null, "Open button must be hidden");
	});
});

test("sidebar card shows rate-limit errors without PR data", async () => {
	await runCase({ gh: "ratelimit" }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("GitHub rate limit reached"));
		assert.ok(frame.includes("GitHub rate limit reached"));
		assert.ok(!frame.includes("#42"), "must not invent PR data");
		assert.ok(!frame.includes("No active pull request"), "rate limit is not an empty result");
		const spans = setup.captureSpans();
		assert.equal(findButton(spans, "Rerun"), null, "Rerun button must be hidden");
		assert.equal(findButton(spans, "Refresh"), null, "Refresh button must be hidden");
		assert.equal(findButton(spans, "Copy URL"), null, "Copy URL button must be hidden");
		assert.equal(findButton(spans, "Open"), null, "Open button must be hidden");
	});
});

test("sidebar card shows CLI-unavailable errors without PR data", async () => {
	await runCase({ gh: "missing" }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("GitHub CLI unavailable"));
		assert.ok(frame.includes("GitHub CLI unavailable"));
		assert.ok(!frame.includes("#42"), "must not invent PR data");
		assert.ok(!frame.includes("No active pull request"), "CLI failure is not an empty result");
		const spans = setup.captureSpans();
		assert.equal(findButton(spans, "Rerun"), null, "Rerun button must be hidden");
		assert.equal(findButton(spans, "Refresh"), null, "Refresh button must be hidden");
		assert.equal(findButton(spans, "Copy URL"), null, "Copy URL button must be hidden");
		assert.equal(findButton(spans, "Open"), null, "Open button must be hidden");
	});
});

test("sidebar card keeps stale data and offers palette refresh and rerun after failures", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		const frame = await pollFor(setup, (text) => text.includes("STALE"), {
			timeoutMs: 15_000,
		});
		assert.ok(frame.includes("STALE"), "must mark retained data as stale");
		assert.ok(frame.includes("#42"), "must retain the last successful PR");
		assert.ok(frame.includes("PR refresh failed"), "must name the failure kind");
		assert.ok(!frame.includes("No active pull request"), "stale failure is not an empty result");
		const staleSpans = setup.captureSpans();
		assert.ok(findButton(staleSpans, "Rerun"), "Rerun must remain visible with stale failures");
		assert.ok(
			findButton(staleSpans, "Copy URL"),
			"Copy URL button must remain visible with stale data",
		);
		assert.ok(findButton(staleSpans, "Open"), "Open button must remain visible with stale data");
		assert.equal(findButton(staleSpans, "Refresh"), null, "Refresh button must be hidden");
	});
});

const RERUN_CHECK_RUNS = [
	{
		__typename: "CheckRun",
		name: "lint",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/201",
	},
	{
		__typename: "CheckRun",
		name: "test",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/202",
	},
	{
		__typename: "CheckRun",
		name: "build",
		status: "COMPLETED",
		conclusion: "TIMED_OUT",
		detailsUrl: "https://github.com/owner/repo/actions/runs/202/job/301",
	},
];

test("Rerun is hidden when failed checks are not rerunnable Actions runs", async () => {
	for (const statusCheckRollup of [
		[{ __typename: "StatusContext", context: "external", state: "FAILURE" }],
		[
			{
				__typename: "CheckRun",
				name: "custom check",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://checks.example.com/run/1",
			},
		],
	]) {
		await runCase({ pr: { statusCheckRollup } }, async (setup) => {
			const frame = await pollFor(
				setup,
				(text) => text.includes("Example smoke PR") && text.includes("✗ 1"),
			);
			assert.ok(frame.includes("✗ 1"));
			const spans = await captureSpans(setup);
			assert.ok(findButton(spans, "Copy URL"), "Copy URL must stay visible");
			assert.ok(findButton(spans, "Open"), "Open must stay visible");
			assert.equal(findButton(spans, "Rerun"), null, "Rerun must be hidden");
			assert.equal(findButton(spans, "Refresh"), null, "Refresh must be hidden");
		});
	}
});

test("Rerun confirmation can be cancelled without rerunning or suppressing", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		harness.setConfirmResult(false);
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1);
		assert.equal(harness.dialog.confirms[0].title, "Rerun failed checks");
		assert.ok(harness.dialog.confirms[0].message.includes("PR #42"));
		assert.ok(harness.dialog.confirms[0].message.includes("1 failed workflow run"));
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("run rerun")).length,
			0,
			"cancel must not invoke gh run rerun",
		);
		assert.equal(harness.toasts.length, 0, "cancel must not toast");
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 2, "Rerun must remain available after cancel");
	});
});

test("Rerun cancels when checks change while confirmation is open", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const releaseConfirm = harness.deferNextConfirm();
		await clickButton(setup, "Rerun");
		await waitForCondition(() => harness.dialog.confirms.length === 1, "confirmation opened");
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([
				{
					...PR_VIEW,
					title: "Changed while confirming",
					statusCheckRollup: [
						{
							__typename: "CheckRun",
							name: "lint",
							status: "COMPLETED",
							conclusion: "FAILURE",
							detailsUrl: "https://github.com/owner/repo/actions/runs/202/job/301",
						},
					],
				},
			]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("Changed while confirming"));
		releaseConfirm();
		await setup.flush();
		await waitForCondition(() => harness.toasts.length > 0, "changed checks warning toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Checks changed; confirm Rerun again",
			variant: "warning",
		});
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("run rerun")).length,
			0,
			"changed checks must cancel the confirmed rerun",
		);
		await clickButton(setup, "Rerun");
		assert.equal(
			harness.dialog.confirms.length,
			2,
			"the fresh state must be rerunnable after the cancelled confirmation",
		);
	});
});

test("Rerun suppression stays with each PR across branch switches", async () => {
	await runCase({}, async (setup, { dir, repoDir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		await clickButton(setup, "Rerun");
		await waitForCondition(() => harness.toasts.length > 0, "rerun success toast");

		execFileSync("git", ["-C", repoDir, "checkout", "-q", "-b", "other"]);
		writeFileSync(join(dir, "pr.json"), "[]");
		const branchEvent = harness.events.find((event) => event.type === "vcs.branch.updated");
		assert.ok(branchEvent, "branch update event must be registered");
		branchEvent.handler();
		await pollFor(setup, (text) => text.includes("No active pull request"));

		execFileSync("git", ["-C", repoDir, "checkout", "-q", "feature"]);
		writeFileSync(join(dir, "pr.json"), JSON.stringify([PR_VIEW]));
		branchEvent.handler();
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		await clickButton(setup, "Rerun");
		assert.equal(
			harness.dialog.confirms.length,
			1,
			"switching away and back must preserve the PR's rerun guard",
		);
	});
});

test("Rerun confirms, reruns distinct runs, toasts, and suppresses further clicks", async () => {
	await runCase({ pr: { statusCheckRollup: RERUN_CHECK_RUNS } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const prListCount = () => ghCalls(dir).filter((line) => line.includes("pr list")).length;
		const prListsBefore = prListCount();
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1);
		assert.equal(harness.dialog.confirms[0].title, "Rerun failed checks");
		assert.ok(harness.dialog.confirms[0].message.includes("PR #42"));
		assert.ok(harness.dialog.confirms[0].message.includes("2 failed workflow runs"));
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("run rerun")).length >= 2,
			"both distinct failed workflow runs rerun",
		);
		await waitForCondition(() => harness.toasts.length > 0, "rerun success toast");
		assert.deepEqual(
			ghCalls(dir).filter((line) => line.includes("run rerun")),
			[
				"gh-called run rerun 101 --failed --repo github.com/owner/repo",
				"gh-called run rerun 202 --failed --repo github.com/owner/repo",
			],
		);
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Rerun requested for 2 failed workflow runs",
			variant: "success",
		});
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("pr list")).length > prListsBefore,
			"forced refresh after rerun",
		);
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1, "Rerun must stay suppressed");
	});
});

test("Rerun stays suppressed on unchanged or stale state and hides after fresh success", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const prListCount = () => ghCalls(dir).filter((line) => line.includes("pr list")).length;
		const beforeRerun = prListCount();
		await clickButton(setup, "Rerun");
		await waitForCondition(() => harness.toasts.length > 0, "rerun success toast");
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("pr list")).length > beforeRerun,
			"forced refresh after rerun",
		);

		const beforeUnchanged = prListCount();
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("pr list")).length > beforeUnchanged,
			"unchanged refresh",
		);
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1, "unchanged state must stay suppressed");

		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("STALE"));
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1, "stale state must stay suppressed");

		rmSync(join(dir, "fail-now"), { force: true });
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([
				{
					...PR_VIEW,
					statusCheckRollup: [
						{
							__typename: "CheckRun",
							name: "build",
							status: "COMPLETED",
							conclusion: "SUCCESS",
							detailsUrl: "https://github.com/owner/repo/actions/runs/303/job/401",
						},
						{
							__typename: "CheckRun",
							name: "lint",
							status: "COMPLETED",
							conclusion: "SUCCESS",
							detailsUrl: "https://github.com/owner/repo/actions/runs/303/job/402",
						},
					],
				},
			]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		const refreshed = await pollFor(
			setup,
			(text) => text.includes("CI ✓ passing") && text.includes("✓ 2") && !text.includes("STALE"),
		);
		assert.ok(refreshed.includes("CI ✓ passing"));
		assert.ok(refreshed.includes("✓ 2"));
		const spans = await captureSpans(setup);
		assert.equal(findButton(spans, "Rerun"), null, "Rerun must hide with no failures");
		assert.ok(findButton(spans, "Copy URL"), "Copy URL must remain visible");
	});
});

test("Rerun reports complete and partial failures with the right suppression", async () => {
	await runCase({ pr: { statusCheckRollup: RERUN_CHECK_RUNS } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "fail-rerun"), "1\n");
		await clickButton(setup, "Rerun");
		await waitForCondition(() => harness.toasts.length > 0, "complete failure toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Could not rerun failed checks",
			variant: "error",
		});
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 2, "complete failure must allow retry");
	});

	await runCase({ pr: { statusCheckRollup: RERUN_CHECK_RUNS } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "fail-rerun-101"), "1\n");
		await clickButton(setup, "Rerun");
		await waitForCondition(() => harness.toasts.length > 0, "partial failure toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Rerun requested for 1 of 2 failed workflow runs",
			variant: "warning",
		});
		await clickButton(setup, "Rerun");
		assert.equal(harness.dialog.confirms.length, 1, "partial failure must stay suppressed");
	});
});

const PASSING_ROLLUP = [
	{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
];

test("Merge is shown only when the PR is ready to merge", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		let spans = await captureSpans(setup);
		assert.ok(findButton(spans, "Merge"), "Merge must show for a ready PR");
		assert.ok(findButton(spans, "Copy URL"), "Copy URL must remain visible");
		for (const [pr, marker] of [
			[{ isDraft: true }, "Draft"],
			[{ mergeStateStatus: "BEHIND" }, "Behind base branch"],
			[{ mergeStateStatus: "UNSTABLE" }, "Checks not passing"],
			[{ mergeable: "CONFLICTING" }, "Blocked: merge conflicts"],
			[{ reviewDecision: "REVIEW_REQUIRED" }, "Awaiting required review"],
		]) {
			writeFileSync(
				join(dir, "pr.json"),
				JSON.stringify([{ ...PR_VIEW, statusCheckRollup: PASSING_ROLLUP, ...pr }]),
			);
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			await pollFor(setup, (text) => text.includes(marker));
			spans = await captureSpans(setup);
			assert.equal(findButton(spans, "Merge"), null, `Merge must hide for ${JSON.stringify(pr)}`);
			assert.ok(findButton(spans, "Copy URL"), "Copy URL must remain visible");
		}
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([{ ...PR_VIEW, statusCheckRollup: PASSING_ROLLUP }]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("Ready to merge"));
		spans = await captureSpans(setup);
		assert.ok(findButton(spans, "Merge"), "Merge must show again once ready");
	});
});

test("Merge confirmation can be cancelled without merging", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		harness.setConfirmResult(false);
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 1);
		assert.equal(harness.dialog.confirms[0].title, "Merge pull request");
		assert.ok(harness.dialog.confirms[0].message.includes('Merge PR #42 "Example smoke PR"'));
		assert.deepEqual(harness.dialog.confirms[0].label, { confirm: "Merge", cancel: "Cancel" });
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			0,
			"cancel must not invoke gh pr merge",
		);
		assert.equal(harness.toasts.length, 0, "cancel must not toast");
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 2, "Merge must remain available after cancel");
	});
});

test("Merge aborts when state changes while confirmation is open", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const releaseConfirm = harness.deferNextConfirm();
		await clickButton(setup, "Merge");
		await waitForCondition(() => harness.dialog.confirms.length === 1, "confirmation opened");
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([
				{
					...PR_VIEW,
					title: "Changed while confirming",
					statusCheckRollup: [
						...PASSING_ROLLUP,
						{ __typename: "CheckRun", name: "test", status: "COMPLETED", conclusion: "SUCCESS" },
					],
				},
			]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("Changed while confirming"));
		releaseConfirm();
		await setup.flush();
		await waitForCondition(() => harness.toasts.length > 0, "changed state warning toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "PR changed; confirm Merge again",
			variant: "warning",
		});
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			0,
			"changed state must cancel the confirmed merge",
		);
		await clickButton(setup, "Merge");
		assert.equal(
			harness.dialog.confirms.length,
			2,
			"the fresh state must be mergeable after the cancelled confirmation",
		);
	});
});

test("Merge merges by squash, toasts, refreshes, and clears the card", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const prListCount = () => ghCalls(dir).filter((line) => line.includes("pr list")).length;
		const prListsBefore = prListCount();
		await clickButton(setup, "Merge");
		await waitForCondition(() => harness.toasts.length > 0, "merge success toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Merged PR #42",
			variant: "success",
		});
		assert.deepEqual(
			ghCalls(dir).filter((line) => line.includes("pr merge")),
			["gh-called pr merge 42 --match-head-commit headsha42 --squash --repo github.com/owner/repo"],
		);
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("pr list")).length > prListsBefore,
			"forced refresh after merge",
		);
		writeFileSync(join(dir, "pr.json"), "[]");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("No active pull request"));
		const spans = await captureSpans(setup);
		assert.equal(findButton(spans, "Merge"), null, "Merge must hide once the PR clears");
	});
});

test("Merge failure toasts and allows retry", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const prListsBefore = ghCalls(dir).filter((line) => line.includes("pr list")).length;
		writeFileSync(join(dir, "fail-merge"), "1\n");
		await clickButton(setup, "Merge");
		await waitForCondition(() => harness.toasts.length > 0, "merge failure toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Could not merge PR #42",
			variant: "error",
		});
		await waitForLog(
			join(dir, "calls.log"),
			(lines) => lines.filter((line) => line.includes("pr list")).length > prListsBefore,
			"forced refresh after failed merge",
		);
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([
				{ ...PR_VIEW, statusCheckRollup: PASSING_ROLLUP, mergeStateStatus: "BEHIND" },
			]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("Behind base branch"));
		assert.equal(
			findButton(await captureSpans(setup), "Merge"),
			null,
			"a refreshed blocker must keep Merge unavailable after a failed merge",
		);
		writeFileSync(
			join(dir, "pr.json"),
			JSON.stringify([{ ...PR_VIEW, statusCheckRollup: PASSING_ROLLUP }]),
		);
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("Ready to merge"));
		rmSync(join(dir, "fail-merge"), { force: true });
		assert.ok(
			await clickMergeUntilConfirm(setup, harness, 2),
			"failure must allow a new confirmation once the forced refresh settles",
		);
		await waitForCondition(
			() => harness.toasts.at(-1)?.message === "Merged PR #42",
			"retry merge success toast",
		);
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			2,
			"retry must issue a second merge call",
		);
	});
});

test("second click while a merge is in flight issues no second merge", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "hold-merge"), "1\n");
		await clickButton(setup, "Merge");
		await waitForCondition(() => existsSync(join(dir, "merge-started")), "merge call started");
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 1, "in-flight merge must suppress the click");
		rmSync(join(dir, "hold-merge"), { force: true });
		await waitForCondition(() => harness.toasts.length > 0, "merge success toast");
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			1,
			"only one merge call must be issued",
		);
	});
});

test("Merge is disabled on stale data", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("STALE"));
		const spans = await captureSpans(setup);
		assert.ok(findButton(spans, "Merge"), "Merge must remain visible on stale data");
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 0, "stale data must not enable merge");
	});
});

test("Queued merge is reported as queued and the guard releases after refresh", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "queue-merge"), "1\n");
		await clickButton(setup, "Merge");
		await waitForCondition(() => harness.toasts.length > 0, "queue toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "Queued PR #42 for merge",
			variant: "success",
		});
		harness.setConfirmResult(false);
		assert.ok(
			await clickMergeUntilConfirm(setup, harness, 2),
			"a queued merge must release the guard so it can be attempted again",
		);
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			1,
			"cancelled retry must not issue another merge call",
		);
	});
});

test("click during the refresh after a successful merge issues no second merge", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "hold-list"), "1\n");
		await clickButton(setup, "Merge");
		await waitForCondition(
			() => harness.toasts.at(-1)?.message === "Merged PR #42",
			"merge success toast",
		);
		await waitForCondition(
			() => existsSync(join(dir, "list-started")),
			"post-merge refresh started",
		);
		await clickButton(setup, "Merge");
		assert.equal(
			harness.dialog.confirms.length,
			1,
			"the post-success refresh window must suppress a second merge",
		);
		rmSync(join(dir, "hold-list"), { force: true });
		await pollFor(
			setup,
			(text) => text.includes("Ready to merge") && !text.includes("Refreshing..."),
		);
		await clickButton(setup, "Merge");
		assert.equal(
			harness.dialog.confirms.length,
			1,
			"a refresh still showing the same PR must not reopen Merge after settlement",
		);
		writeFileSync(join(dir, "pr.json"), "[]");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("No active pull request"));
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			1,
			"only one merge call must be issued",
		);
	});
});

test("a refresh that started before settlement cannot release the merge guard", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		writeFileSync(join(dir, "hold-merge"), "1\n");
		writeFileSync(join(dir, "hold-list"), "1\n");
		await clickButton(setup, "Merge");
		await waitForCondition(() => existsSync(join(dir, "merge-started")), "merge call started");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await waitForCondition(() => existsSync(join(dir, "list-started")), "older refresh started");
		rmSync(join(dir, "hold-merge"), { force: true });
		await waitForCondition(
			() => harness.toasts.at(-1)?.message === "Merged PR #42",
			"merge success toast",
		);
		rmSync(join(dir, "hold-list"), { force: true });
		await pollFor(
			setup,
			(text) => text.includes("Ready to merge") && !text.includes("Refreshing..."),
		);
		await clickButton(setup, "Merge");
		assert.equal(
			harness.dialog.confirms.length,
			1,
			"the older refresh publishing after settlement must not release the guard",
		);
		writeFileSync(join(dir, "pr.json"), "[]");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("No active pull request"));
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			1,
			"only one merge call must be issued",
		);
	});
});

test("Merge is disabled while a refresh is in flight", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		harness.setConfirmResult(false);
		writeFileSync(join(dir, "hold-list"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await waitForCondition(() => existsSync(join(dir, "list-started")), "refresh started");
		await pollFor(setup, (text) => text.includes("Refreshing..."));
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 0, "a refresh in flight must not enable merge");
		rmSync(join(dir, "hold-list"), { force: true });
		await pollFor(
			setup,
			(text) => text.includes("Ready to merge") && !text.includes("Refreshing..."),
		);
		await clickButton(setup, "Merge");
		assert.equal(harness.dialog.confirms.length, 1, "Merge must re-enable once the refresh lands");
	});
});

test("Merge warns and does not merge when confirming while a refresh is in flight", async () => {
	await runCase({ pr: { statusCheckRollup: PASSING_ROLLUP } }, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const releaseConfirm = harness.deferNextConfirm();
		await clickButton(setup, "Merge");
		await waitForCondition(() => harness.dialog.confirms.length === 1, "confirmation opened");
		writeFileSync(join(dir, "hold-list"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await waitForCondition(() => existsSync(join(dir, "list-started")), "refresh started");
		await pollFor(setup, (text) => text.includes("Refreshing..."));
		releaseConfirm();
		await setup.flush();
		await waitForCondition(() => harness.toasts.length > 0, "refreshing warning toast");
		assert.deepEqual(harness.toasts.at(-1), {
			title: "Pull Request",
			message: "PR is refreshing; confirm Merge again",
			variant: "warning",
		});
		assert.equal(
			ghCalls(dir).filter((line) => line.includes("pr merge")).length,
			0,
			"confirming while loading must not merge",
		);
		rmSync(join(dir, "hold-list"), { force: true });
		await pollFor(
			setup,
			(text) => text.includes("Ready to merge") && !text.includes("Refreshing..."),
		);
		harness.setConfirmResult(false);
		await clickButton(setup, "Merge");
		assert.equal(
			harness.dialog.confirms.length,
			2,
			"Merge must be confirmable again once the refresh lands",
		);
	});
});

test("open and copy report failures with the URL when launchers are unavailable", async () => {
	const previousPath = process.env.PATH ?? "";
	const previousGhMode = process.env.GH_MODE;
	const previousDisplay = process.env.DISPLAY;
	const { dir, repoDir, bin } = setupWorktree();
	try {
		await compilePlugin(join(root, ".tmp-render"));
		// Shadow the launchers with failing stubs so nothing opens or copies.
		for (const launcher of ["open", "xdg-open", "pbcopy", "clip", "wl-copy", "xclip"]) {
			writeFileSync(join(bin, launcher), "#!/bin/sh\nexit 1\n", {
				mode: 0o775,
			});
		}
		process.env.PATH = `${bin}${previousPath ? `:${previousPath}` : ""}`;
		process.env.GH_MODE = "ok";
		// Present a display so openBrowser reaches the stubbed launcher even on headless Linux.
		process.env.DISPLAY = ":99";
		const { testRender } = await import("@opentui/solid");
		const toasts = [];
		const harness = await setupPlugin(repoDir, toasts);
		const setup = await testRender(harness.render, { width: 100, height: 40 });
		try {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			// The PR number is the card's link; the title next to it is plain text.
			const number = findText(setup.captureSpans(), "#42");
			assert.ok(number, "PR number must be visible");
			await setup.mockMouse.click(number.x, number.y, 0);
			const numberDeadline = Date.now() + 15_000;
			while (toasts.length === 0 && Date.now() < numberDeadline) {
				await setup.flush();
				await sleep(100);
			}
			assert.equal(toasts.length, 1, "clicking the PR number must open the PR");
			assert.match(toasts[0].message, /Could not launch a browser.*pull\/42/);

			toasts.length = 0;
			const title = findText(setup.captureSpans(), "Example smoke PR");
			await setup.mockMouse.click(title.x + 2, title.y, 0);
			const titleDeadline = Date.now() + 1000;
			while (Date.now() < titleDeadline) {
				await setup.flush();
				await sleep(100);
			}
			assert.equal(toasts.length, 0, "clicking the PR title must not open the PR");

			for (const [label, expected] of [
				["Open", /Could not launch a browser.*https:\/\/github.com\/owner\/repo\/pull\/42/],
				["Copy URL", /Could not copy PR URL/],
			]) {
				toasts.length = 0;
				const at = findButton(setup.captureSpans(), label);
				assert.ok(at, `${label} button must be visible`);
				await setup.mockMouse.click(at.x, at.y, 0);
				const deadline = Date.now() + 15_000;
				while (toasts.length === 0 && Date.now() < deadline) {
					await setup.flush();
					await sleep(100);
				}
				assert.equal(toasts.length, 1, `${label} must report an outcome`);
				assert.match(toasts[0].message, expected);
			}
		} finally {
			harness.cleanup?.();
			await setup.dispose();
		}
	} finally {
		process.env.PATH = previousPath;
		if (previousDisplay === undefined) {
			delete process.env.DISPLAY;
		} else {
			process.env.DISPLAY = previousDisplay;
		}
		if (previousGhMode === undefined) {
			delete process.env.GH_MODE;
		} else {
			process.env.GH_MODE = previousGhMode;
		}
		rmSync(dir, { recursive: true, force: true });
	}
});

test("header toggles the card and survives a resize", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const spans = setup.captureSpans();
		const at = findText(spans, "Pull Request");
		assert.ok(at, "header must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		const collapsed = await pollFor(setup, (text) => !text.includes("Example smoke PR"));
		assert.ok(collapsed.includes("Pull Request"), "header stays visible while collapsed");
		assert.ok(!collapsed.includes("Ready to merge"), "body hides while collapsed");

		await setup.resize(70, 24);
		const resized = await pollFor(setup, (text) => text.includes("Pull Request"));
		assert.ok(resized.includes("Pull Request"), "card survives resize while collapsed");

		const again = findText(setup.captureSpans(), "Pull Request");
		assert.ok(again, "header must be clickable after resize");
		await setup.mockMouse.click(again.x, again.y, 0);
		const expanded = await pollFor(setup, (text) => text.includes("Ready to merge"));
		assert.ok(expanded.includes("Example smoke PR"), "card expands again");
	});
});

test("header uses triangle disclosure indicators", async () => {
	await runCase({}, async (setup) => {
		const expanded = await pollFor(setup, (text) => text.includes("Example smoke PR"));
		assert.ok(expanded.includes("▼"), "expanded header must show a down-pointing triangle");
		const spans = setup.captureSpans();
		const at = findText(spans, "Pull Request");
		assert.ok(at, "header must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		const collapsed = await pollFor(setup, (text) => !text.includes("Example smoke PR"));
		assert.ok(collapsed.includes("▶"), "collapsed header must show a right-pointing triangle");
		assert.ok(!collapsed.includes("▼"), "collapsed header must not show the expanded triangle");
	});
});

test("sidebar card makes only the PR number a link", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const { TextAttributes } = await import("@opentui/core");
		const underlined = (span) => (span.attributes & TextAttributes.UNDERLINE) !== 0;
		const spans = setup.captureSpans();
		const body = cardBodySpans(spans);
		const spansWith = (needle) => body.filter((span) => span.text.includes(needle));
		// Span attributes omit link ids in captures; the renderer keeps them per cell.
		const linkIdsOf = (needle) => {
			const at = findText(spans, needle);
			assert.ok(at, `missing ${JSON.stringify(needle)}`);
			const span = spans.lines[at.y].spans.find((s) => s.text.includes(needle));
			const start = at.x - 1 + span.text.indexOf(needle);
			return [...needle].map((_, i) => setup.renderer.getLinkIdAt(start + i, at.y));
		};

		const number = spansWith("#42");
		assert.ok(number.length > 0, "number must be visible");
		for (const span of number) {
			assert.ok(underlined(span), "number must be underlined");
			assert.deepEqual(span.fg.toInts(), [...LINK_RGB, 255], "number must use the link color");
		}
		assert.ok(
			linkIdsOf("#42").every((id) => id > 0),
			"number must be a terminal hyperlink",
		);

		const title = spansWith("Example smoke PR");
		assert.ok(title.length > 0, "title must be visible");
		for (const span of title) {
			assert.ok(!underlined(span), "title must not be underlined");
			assert.deepEqual(
				span.fg.toInts(),
				[...TONE_RGB.base, 255],
				"title must use the base text color",
			);
		}
		assert.ok(
			linkIdsOf("Example smoke PR").every((id) => id === 0),
			"title must not be a terminal hyperlink",
		);

		for (const span of spansWith("feature")) {
			assert.ok(!underlined(span), "branch line must not be underlined");
		}
	});
});

test("comment counts are hoverable left-click targets without layout shift", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const before = await awaitStableFrame(setup);
		assert.ok(before.includes("1 unresolved / 2 threads"));
		const { TextAttributes } = await import("@opentui/core");
		const initial = setup.captureSpans();
		const unresolved = spanFor(initial, "1 unresolved");
		const total = spanFor(initial, "2 threads");
		const totalAt = findTextExact(initial, "2 threads");
		assert.ok(totalAt, "thread count target must be visible");
		assert.ok(!(unresolved.span.attributes & TextAttributes.UNDERLINE), "counts start unlined");
		assert.ok(!(total.span.attributes & TextAttributes.UNDERLINE), "counts start unlined");
		assert.deepEqual(
			unresolved.span.fg.toInts(),
			[...TONE_RGB.warning, 255],
			"unresolved rests amber when nonzero",
		);
		assert.deepEqual(total.span.fg.toInts(), [...TONE_RGB.muted, 255], "thread total rests muted");
		await setup.mockMouse.moveTo(unresolved.at.x, unresolved.at.y);
		await setup.flush();
		const hovered = spanFor(setup.captureSpans(), "1 unresolved");
		assert.ok(hovered.span.attributes & TextAttributes.UNDERLINE, "hover underlines target");
		assert.deepEqual(hovered.span.fg.toInts(), [...LINK_RGB, 255], "hover uses link color");
		assert.equal(await capture(setup), before, "hover must not shift layout");
		await setup.mockMouse.moveTo(98, 38);
		await setup.flush();
		const left = spanFor(setup.captureSpans(), "1 unresolved");
		assert.ok(!(left.span.attributes & TextAttributes.UNDERLINE), "leaving clears hover");
		await setup.mockMouse.moveTo(totalAt.x, totalAt.y);
		await setup.flush();
		const hoveredTotal = spanFor(setup.captureSpans(), "2 threads");
		assert.ok(hoveredTotal.span.attributes & TextAttributes.UNDERLINE, "thread count hovers too");
		assert.deepEqual(hoveredTotal.span.fg.toInts(), [...LINK_RGB, 255]);
		assert.equal(await capture(setup), before, "thread hover must not shift layout");
		await setup.mockMouse.moveTo(98, 38);
		await setup.flush();
		const harness = setup.__harness;
		await setup.mockMouse.click(totalAt.x, totalAt.y, 2);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 0, "right click must not open preview");
		await setup.mockMouse.click(totalAt.x, totalAt.y, 1);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 0, "middle click must not open preview");
		await setup.mockMouse.click(unresolved.at.x, unresolved.at.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 1, "left click opens preview");
		assert.deepEqual(harness.dialog.sets, [{ size: "xlarge", centered: true }]);
		assert.deepEqual(harness.dialog.events, ["clearSelection", "dialog.show", "dialog.set"]);
		const after = await capture(setup);
		assert.equal(after, before, "opening preview must not reflow sidebar");
		assert.ok(!after.includes("Unresolved root"), "preview body stays out of sidebar");
		assert.equal(harness.toasts.length, 0, "count click must not toast");
		await setup.mockMouse.click(totalAt.x, totalAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 2, "thread count is its own target");
	});
});

test("unresolved count opens an unresolved-only preview dialog", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "1 unresolved");
		assert.ok(at, "unresolved count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const harness = setup.__harness;
		const dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(
				dialogSetup,
				(text) => text.includes("Unresolved review threads") && text.includes("Unresolved root"),
			);
			for (const expected of [
				"Unresolved review threads",
				"PR #42 Example smoke PR",
				"Checked",
				"src/login.ts",
				"@dave",
				"2026-12-19 12:00 UTC",
				"Unresolved root",
				"@erin",
				"Reply detail",
				"Close (esc)",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of [
				"General discussion",
				"Looks good",
				"Resolved note",
				"src/logout.ts",
				"General comments",
				"APPROVED",
			]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
			const modal = harness.layers.filter((layer) => layer.mode === "modal").at(-1);
			assert.ok(modal, "dialog must register its own modal layer");
			assert.equal(modal.priority, 10);
			assert.ok(modal.commands.some((command) => command.bind === "escape"));
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("thread count opens a review-threads preview dialog", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "2 threads");
		assert.ok(at, "thread count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const harness = setup.__harness;
		const dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(
				dialogSetup,
				(text) => text.includes("Review threads") && text.includes("Resolved note"),
			);
			for (const expected of [
				"Review threads",
				"PR #42 Example smoke PR",
				"Checked",
				"src/login.ts",
				"Unresolved root",
				"Reply from @erin",
				"Reply detail",
				"src/logout.ts",
				"resolved",
				"Resolved note",
				"Close (esc)",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of [
				"All comments",
				"General comments",
				"General discussion",
				"Reviews",
				"Looks good",
				"APPROVED",
			]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
			const modal = harness.layers.filter((layer) => layer.mode === "modal").at(-1);
			assert.ok(modal, "dialog must register its own modal layer");
			const escapeCommand = modal.commands.find((command) => command.bind === "escape");
			assert.ok(escapeCommand, "modal layer must bind escape");
			const clearsBefore = harness.dialog.clears;
			escapeCommand.run();
			assert.equal(harness.dialog.clears, clearsBefore + 1, "Escape closes the dialog");
		} finally {
			await dialogSetup.dispose();
		}
		const reopen = findTextExact(setup.captureSpans(), "2 threads");
		assert.ok(reopen, "thread count must remain visible after escape");
		await setup.mockMouse.click(reopen.x, reopen.y, 0);
		await setup.flush();
		const reopened = await renderDialog(harness);
		try {
			await pollFor(reopened, (text) => text.includes("Close (esc)"));
			const closeAt = findTextExact(reopened.captureSpans(), "Close (esc)");
			assert.ok(closeAt, "close affordance must be visible");
			const clearsBefore = harness.dialog.clears;
			await reopened.mockMouse.click(closeAt.x, closeAt.y, 0);
			await reopened.flush();
			assert.equal(harness.dialog.clears, clearsBefore + 1, "close affordance closes the dialog");
		} finally {
			await reopened.dispose();
		}
	});
});

test("comment preview shows explicit empty and truncated states", async () => {
	await runCase({ counts: EMPTY_COUNTS }, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const emptySpans = setup.captureSpans();
		const zeroUnresolved = spanFor(emptySpans, "0 unresolved");
		assert.deepEqual(
			zeroUnresolved.span.fg.toInts(),
			[...TONE_RGB.success, 255],
			"zero unresolved rests green",
		);
		const zeroThreads = spanFor(emptySpans, "0 threads");
		assert.deepEqual(
			zeroThreads.span.fg.toInts(),
			[...TONE_RGB.muted, 255],
			"thread total rests muted",
		);
		const harness = setup.__harness;
		let at = findTextExact(setup.captureSpans(), "0 unresolved");
		assert.ok(at, "unresolved count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		let dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) =>
				text.includes("No unresolved review threads"),
			);
			assert.ok(frame.includes("No unresolved review threads"));
		} finally {
			await dialogSetup.dispose();
		}
		at = findTextExact(setup.captureSpans(), "0 threads");
		assert.ok(at, "thread count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("No review threads."));
			assert.ok(frame.includes("Review threads"));
			assert.ok(frame.includes("No review threads."));
		} finally {
			await dialogSetup.dispose();
		}
	});
	await runCase({ counts: TRUNCATED_COUNTS }, async (setup) => {
		const card = await pollFor(
			setup,
			(text) => text.includes("Example smoke PR") && text.includes("1+ unresolved / 120 threads"),
		);
		assert.ok(
			card.includes("1+ unresolved / 120 threads"),
			"capped threads mark unresolved lower bound",
		);
		const harness = setup.__harness;
		const at = findTextExact(setup.captureSpans(), "120 threads");
		assert.ok(at, "truncated thread count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(
				dialogSetup,
				(text) =>
					text.includes("Review threads") &&
					text.includes("Showing first 1 of 120 review threads") &&
					text.includes("Showing first 2 of 9 thread comments"),
			);
			for (const expected of [
				"Review threads",
				"src/page.ts",
				"Thread page",
				"Reply page",
				"Showing first 1 of 120 review threads",
				"Showing first 2 of 9 thread comments",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of ["First page comment", "General comments", "Reviews"]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("review threads preview keeps lower-bound labels and stale frozen snapshots", async () => {
	const cappedResolved = {
		data: {
			repository: {
				pullRequest: {
					comments: { totalCount: 0, nodes: [] },
					reviews: { totalCount: 0, nodes: [] },
					reviewThreads: {
						totalCount: 120,
						nodes: [
							{
								isResolved: true,
								path: "src/done.ts",
								comments: {
									totalCount: 1,
									nodes: [
										{
											author: { login: "a" },
											createdAt: "2026-12-19T10:00:00Z",
											body: "Done thread",
										},
									],
								},
							},
						],
					},
				},
			},
		},
	};
	await runCase({ counts: cappedResolved }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("0+ unresolved / 120 threads"));
		assert.ok(frame.includes("0+ unresolved / 120 threads"));
		const spans = setup.captureSpans();
		const unresolved = spanFor(spans, "0+ unresolved");
		assert.deepEqual(
			unresolved.span.fg.toInts(),
			[...TONE_RGB.warning, 255],
			"capped lower-bound unresolved rests amber",
		);
		const threads = spanFor(spans, "120 threads");
		assert.deepEqual(threads.span.fg.toInts(), [...TONE_RGB.muted, 255]);
		const at = findTextExact(spans, "120 threads");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const dialogFrame = await pollFor(
				dialogSetup,
				(text) =>
					text.includes("Review threads") && text.includes("Showing first 1 of 120 review threads"),
			);
			assert.ok(dialogFrame.includes("src/done.ts"));
			assert.ok(dialogFrame.includes("Done thread"));
			assert.ok(dialogFrame.includes("resolved"));
		} finally {
			await dialogSetup.dispose();
		}
	});

	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "2 threads");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const harness = setup.__harness;
		const frozenDialog = await renderDialog(harness);
		try {
			await pollFor(frozenDialog, (text) => text.includes("Resolved note"));
			const updatedCounts = {
				data: {
					repository: {
						pullRequest: {
							comments: { totalCount: 0, nodes: [] },
							reviews: { totalCount: 0, nodes: [] },
							reviewThreads: {
								totalCount: 3,
								nodes: [
									{
										isResolved: true,
										path: "src/new.ts",
										comments: {
											totalCount: 1,
											nodes: [
												{
													author: { login: "zoe" },
													createdAt: "2026-12-19T14:00:00Z",
													body: "Changed thread",
												},
											],
										},
									},
								],
							},
						},
					},
				},
			};
			writeFileSync(join(dir, "counts.json"), JSON.stringify(updatedCounts));
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			await pollFor(setup, (text) => text.includes("3 threads"));
			const frozen = await capture(frozenDialog);
			assert.ok(frozen.includes("Resolved note"), "open dialog keeps snapshot content");
			assert.ok(!frozen.includes("Changed thread"), "refresh must not rewrite open dialog");
		} finally {
			await frozenDialog.dispose();
		}
		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("STALE"));
		const staleAt = findTextExact(setup.captureSpans(), "3 threads");
		await setup.mockMouse.click(staleAt.x, staleAt.y, 0);
		await setup.flush();
		const staleDialog = await renderDialog(harness);
		try {
			const frame = await pollFor(
				staleDialog,
				(text) =>
					text.includes("Review threads") &&
					text.includes("STALE: PR refresh failed") &&
					text.includes("Changed thread"),
			);
			for (const expected of [
				"Review threads",
				"PR #42 Example smoke PR",
				"Checked",
				"STALE: PR refresh failed",
				"Changed thread",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
		} finally {
			await staleDialog.dispose();
		}
	});
});

test("comment counts wrap at narrow sidebar widths", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		setup.resize(24, 40);
		await setup.flush();
		const resized = await capture(setup);
		assert.ok(
			resized.split("\n").every((line) => line.length <= 24),
			"captured frame must be 24 columns before asserting wrapped counts",
		);
		const frame = await pollFor(
			setup,
			(text) => text.includes("1 unresolved") && text.includes("2 threads"),
		);
		assert.ok(frame.includes("1 unresolved"), "unresolved target remains visible");
		assert.ok(frame.includes("2 threads"), "thread target wraps instead of clipping");
	});
});

test("comment preview commands open dialogs from the keyboard layer", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const harness = setup.__harness;
		const commands = harness.layers[0].commands;
		const unresolved = commands.find((command) => command.id === "pr-sidebar.preview-unresolved");
		const all = commands.find((command) => command.id === "pr-sidebar.preview-all");
		assert.ok(unresolved, "unresolved preview command must be registered");
		assert.ok(all, "all-comments preview command must be registered");
		assert.equal(unresolved.enabled(), true);
		assert.equal(all.enabled(), true);
		unresolved.run();
		assert.equal(harness.dialog.opens.length, 1);
		let dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("Unresolved root"));
			assert.ok(frame.includes("Unresolved review threads"));
			assert.ok(!frame.includes("General discussion"));
		} finally {
			await dialogSetup.dispose();
		}
		all.run();
		assert.equal(harness.dialog.opens.length, 2);
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("General discussion"));
			assert.ok(frame.includes("All comments"));
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("comment preview Escape and close dismiss without changing the sidebar", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const baseline = await awaitStableFrame(setup);
		const harness = setup.__harness;
		let at = findTextExact(setup.captureSpans(), "1 unresolved");
		assert.ok(at, "unresolved count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		assert.deepEqual(harness.dialog.events, ["clearSelection", "dialog.show", "dialog.set"]);
		let dialogSetup = await renderDialog(harness);
		try {
			await pollFor(dialogSetup, (text) => text.includes("Unresolved root"));
			const modal = harness.layers.filter((layer) => layer.mode === "modal").at(-1);
			assert.ok(modal, "dialog must register its own modal layer");
			assert.equal(modal.priority, 10);
			const escapeCommand = modal.commands.find((command) => command.bind === "escape");
			assert.ok(escapeCommand, "modal layer must bind escape");
			escapeCommand.run();
			assert.equal(harness.dialog.clears, 1);
			assert.equal(harness.selectionClears, 2);
			assert.deepEqual(harness.dialog.events.slice(-2), ["clearSelection", "dialog.clear"]);
			assert.equal(await capture(setup), baseline, "sidebar unchanged after escape");
		} finally {
			await dialogSetup.dispose();
		}
		at = findTextExact(setup.captureSpans(), "1 unresolved");
		assert.ok(at, "unresolved count must remain visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const clearsBefore = harness.dialog.clears;
		const selectionsBefore = harness.selectionClears;
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("Close (esc)"));
			assert.ok(frame.includes("Close (esc)"));
			const closeAt = findTextExact(dialogSetup.captureSpans(), "Close (esc)");
			assert.ok(closeAt, "close affordance must be visible");
			await dialogSetup.mockMouse.click(closeAt.x, closeAt.y, 0);
			await dialogSetup.flush();
			assert.equal(harness.dialog.clears, clearsBefore + 1);
			assert.equal(harness.selectionClears, selectionsBefore + 1);
			assert.equal(await capture(setup), baseline, "sidebar unchanged after close");
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("comment preview shows snapshot identity and stale warning", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("STALE"));
		const at = findTextExact(setup.captureSpans(), "1 unresolved");
		assert.ok(at, "unresolved count must be visible while stale");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const harness = setup.__harness;
		const dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("STALE: PR refresh failed"));
			for (const expected of [
				"Unresolved review threads",
				"PR #42 Example smoke PR",
				"Checked",
				"STALE: PR refresh failed",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("sidebar card reports a refresh failure for malformed comment data", async () => {
	await runCase(
		{
			counts: {
				data: {
					repository: {
						pullRequest: {
							comments: { totalCount: 0 },
						},
					},
				},
			},
		},
		async (setup) => {
			const frame = await pollFor(setup, (text) => text.includes("PR refresh failed"));
			assert.ok(frame.includes("PR refresh failed"));
			assert.ok(!frame.includes("#42"), "must not show PR with malformed comment data");
			assert.ok(!frame.includes("No active pull request"));
		},
	);
});

// Each status line must take its color from its tone; MERGE_TONE's unit test pins the
// tone of every merge line, so one blocker stands in for the rest.
const TONE_CASES = [
	{ name: "ready", pr: {}, tones: { "Ready to merge": "success" } },
	{
		name: "blocked",
		pr: { mergeStateStatus: "BEHIND" },
		tones: { "Behind base branch": "warning" },
	},
];

for (const { name, pr, tones } of TONE_CASES) {
	test(`sidebar card colors a ${name} PR's status lines by tone`, async () => {
		await runCase({ pr }, async (setup) => {
			const lines = Object.keys(tones);
			await pollFor(setup, (text) => lines.every((line) => text.includes(line)), {
				label: `tone lines ${JSON.stringify(lines)}`,
			});
			const body = cardBodySpans(setup.captureSpans());
			for (const [line, tone] of Object.entries(tones)) {
				const colors = colorsOf(body, line);
				assert.ok(colors.length > 0, `missing ${JSON.stringify(line)}`);
				for (const color of colors) {
					assert.deepEqual(color, [...TONE_RGB[tone], 255], `${line} must use the ${tone} tone`);
				}
			}
		});
	});
}

test("sidebar card shows a draft PR with its details", async () => {
	await runCase({ pr: { isDraft: true } }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("Example smoke PR"));
		for (const expected of [
			"#42",
			"Draft",
			"Review: Approved",
			"Blocked: draft",
			"CI ✗ failing",
			"1 unresolved / 2 threads",
		]) {
			assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
		}
	});
});

test("sidebar card shows a state dot and only a Draft badge for drafts", async () => {
	await runCase({}, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("#42"));
		const lines = frame.split("\n");
		assert.ok(!lines.some((line) => line.trim() === "Open"), "no standalone Open line");
		assert.ok(!frame.includes("Draft"), "non-draft has no Draft badge");
		const spans = setup.captureSpans();
		const numberAt = findTextExact(spans, "#42");
		assert.ok(numberAt, "#42 must be visible");
		const row = spans.lines[numberAt.y].spans;
		const dot = row.find((span) => span.text.trim() === "●");
		assert.ok(dot, "state dot must precede the number");
		assert.ok(
			row.findIndex((span) => span.text.includes("●")) <
				row.findIndex((span) => span.text.includes("#42")),
			"dot must come before #42",
		);
		assert.deepEqual(dot.fg.toInts(), [...TONE_RGB.success, 255], "open dot is green");
	});

	await runCase({ pr: { isDraft: true } }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("#42"));
		const lines = frame.split("\n");
		assert.ok(!lines.some((line) => line.trim() === "Open"), "no standalone Open line");
		const spans = setup.captureSpans();
		const numberAt = findTextExact(spans, "#42");
		assert.ok(numberAt, "#42 must be visible");
		const row = spans.lines[numberAt.y].spans;
		const dot = row.find((span) => span.text.trim() === "●");
		assert.ok(dot, "draft dot must precede the number");
		assert.deepEqual(dot.fg.toInts(), [...TONE_RGB.warning, 255], "draft dot is amber");
		const { TextAttributes } = await import("@opentui/core");
		const draftSpans = spans.lines
			.flatMap((line) => line.spans)
			.filter((span) => span.text.trim() === "Draft");
		assert.equal(draftSpans.length, 1, "exactly one Draft badge line");
		assert.deepEqual(draftSpans[0].fg.toInts(), [...TONE_RGB.warning, 255], "Draft is amber");
		assert.ok(draftSpans[0].attributes & TextAttributes.BOLD, "Draft is bold");
	});
});

test("sidebar card colors the review value by tone without making it clickable", async () => {
	const cases = [
		{ reviewDecision: "APPROVED", label: "Approved", tone: "success" },
		{ reviewDecision: "CHANGES_REQUESTED", label: "Changes requested", tone: "error" },
		{ reviewDecision: "REVIEW_REQUIRED", label: "Review required", tone: "muted" },
		{ reviewDecision: "", label: "No review decision", tone: "muted" },
	];
	for (const { reviewDecision, label, tone } of cases) {
		await runCase({ pr: { reviewDecision } }, async (setup) => {
			await pollFor(setup, (text) => text.includes(label));
			const before = await awaitStableFrame(setup);
			const spans = setup.captureSpans();
			const { span: labelSpan, at } = spanFor(spans, label);
			assert.ok(labelSpan.text.includes(label));
			assert.deepEqual(
				labelSpan.fg.toInts(),
				[...TONE_RGB[tone], 255],
				`${label} must use the ${tone} tone`,
			);
			const reviewLabel = spans.lines[at.y].spans.find((span) => span.text.includes("Review:"));
			assert.ok(reviewLabel, "Review: label must be on the same row");
			assert.deepEqual(
				reviewLabel.fg.toInts(),
				[...TONE_RGB.muted, 255],
				"Review: label stays muted",
			);
			const harness = setup.__harness;
			await setup.mockMouse.click(at.x, at.y, 0);
			await setup.flush();
			assert.equal(harness.dialog.opens.length, 0, "review line is not clickable");
			assert.equal(harness.selectionClears, 0);
			assert.equal(harness.toasts.length, 0);
			assert.equal(await capture(setup), before, "click must not change the card");
		});
	}
});

test("sidebar card excludes historical merged and closed PRs", async () => {
	for (const state of ["MERGED", "CLOSED"]) {
		await runCase({ pr: { state } }, async (setup, { dir }) => {
			const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
			assert.ok(frame.includes("No active pull request"));
			assert.ok(!frame.includes("#42"), `must not show ${state} PR`);
			assert.ok(!frame.includes("Example smoke PR"));
			const calls = ghCalls(dir);
			assert.ok(!calls.some((line) => line.includes("graphql")), "excluded PR needs no counts");
		});
	}
});

test("sidebar card excludes fork-origin PRs when no matching remote is tracked", async () => {
	await runCase(
		{ pr: { isCrossRepository: true, headRepository: { nameWithOwner: "fork/repo" } } },
		async (setup, { dir }) => {
			const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
			assert.ok(frame.includes("No active pull request"));
			assert.ok(!frame.includes("#42"), "must not show an unrelated fork-origin PR");
			assert.ok(!ghCalls(dir).some((line) => line.includes("graphql")));
		},
	);
});

test("sidebar card displays a fork-origin PR when the branch tracks that fork remote", async () => {
	await runCase(
		{
			trackedRepo: "fork/repo",
			pr: { isCrossRepository: true, headRepository: { nameWithOwner: "fork/repo" } },
		},
		async (setup) => {
			const frame = await pollFor(setup, (text) => text.includes("Example smoke PR"));
			for (const expected of [
				"#42",
				"Review: Approved",
				"Ready to merge",
				"CI ✗ failing",
				"1 unresolved / 2 threads",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
		},
	);
});

test("sidebar card displays a fork-origin PR when the branch tracks the fork URL directly", async () => {
	await runCase(
		{
			trackedRemoteUrl: "git@github.com:fork/repo.git",
			pr: { isCrossRepository: true, headRepository: { nameWithOwner: "fork/repo" } },
		},
		async (setup) => {
			const frame = await pollFor(setup, (text) => text.includes("Example smoke PR"));
			for (const expected of [
				"#42",
				"Review: Approved",
				"Ready to merge",
				"1 unresolved / 2 threads",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
		},
	);
});

test("sidebar card excludes a fork-origin PR when the branch tracks a different remote", async () => {
	await runCase(
		{
			trackedRepo: "owner/repo",
			pr: { isCrossRepository: true, headRepository: { nameWithOwner: "fork/repo" } },
		},
		async (setup, { dir }) => {
			const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
			assert.ok(frame.includes("No active pull request"));
			assert.ok(!frame.includes("#42"), "must not show another fork's PR");
			assert.ok(!ghCalls(dir).some((line) => line.includes("graphql")));
		},
	);
});

test("sidebar card clears an active PR after merge or close and refresh cannot restore it", async () => {
	for (const terminal of ["MERGED", "CLOSED"]) {
		await runCase({}, async (setup, { dir }) => {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			writeFileSync(join(dir, "pr.json"), JSON.stringify([{ ...PR_VIEW, state: terminal }]));
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			const cleared = await pollFor(setup, (text) => text.includes("No active pull request"));
			assert.ok(cleared.includes("No active pull request"));
			assert.ok(!cleared.includes("#42"), `must clear ${terminal} PR`);
			const clearedSpans = setup.captureSpans();
			for (const label of ["Rerun", "Refresh", "Copy URL", "Open"]) {
				assert.equal(
					findButton(clearedSpans, label),
					null,
					`${label} button must be hidden after ${terminal} clears the PR`,
				);
			}
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			await sleep(300);
			const afterManual = await capture(setup);
			assert.ok(!afterManual.includes("#42"), "manual refresh must not restore a historical PR");
			assert.ok(afterManual.includes("No active pull request"));
		});
	}
});

test("sidebar card clears previous PR information on branch switch", async () => {
	await runCase({}, async (setup, { dir, repoDir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		execFileSync("git", ["-C", repoDir, "checkout", "-q", "-b", "other"]);
		writeFileSync(join(dir, "pr.json"), "[]");
		const branchEvent = setup.__harness.events.find((event) => event.type === "vcs.branch.updated");
		assert.ok(branchEvent, "branch update event must be registered");
		branchEvent.handler();
		const frame = await pollFor(setup, (text) => text.includes("No active pull request"));
		assert.ok(frame.includes("No active pull request"));
		assert.ok(!frame.includes("Example smoke PR"), "must discard the previous branch PR");
		assert.ok(!frame.includes("#42"));
	});
});

const MIXED_ROLLUP = [
	{
		__typename: "CheckRun",
		name: "build",
		status: "COMPLETED",
		conclusion: "SUCCESS",
		detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
	},
	{
		__typename: "CheckRun",
		name: "lint",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
	},
	{ __typename: "CheckRun", name: "test", status: "IN_PROGRESS", conclusion: null },
	{
		__typename: "CheckRun",
		name: "nightly",
		status: "COMPLETED",
		conclusion: "SKIPPED",
		detailsUrl: "https://github.com/owner/repo/actions/runs/333/job/3",
	},
	{
		__typename: "StatusContext",
		context: "ci/external",
		state: "SUCCESS",
		targetUrl: "https://status.example.com/builds/9",
	},
	{ __typename: "CheckRun", name: "mystery", status: "COMPLETED", conclusion: "WEIRD" },
];

const FAILURE_DETAIL_ROLLUP = [
	{
		__typename: "CheckRun",
		name: "build",
		status: "COMPLETED",
		conclusion: "SUCCESS",
		detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
	},
	{
		__typename: "CheckRun",
		name: "lint",
		workflowName: "CI",
		status: "COMPLETED",
		conclusion: "FAILURE",
		startedAt: "2026-12-19T10:00:00Z",
		completedAt: "2026-12-19T10:12:00Z",
		detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
	},
	{
		__typename: "CheckRun",
		name: "test",
		status: "IN_PROGRESS",
		conclusion: null,
	},
	{
		__typename: "StatusContext",
		context: "ci/external",
		state: "ERROR",
		targetUrl: "https://status.example.com/builds/9",
	},
];

function checkDetailPayload(nodes) {
	return {
		data: {
			repository: {
				pullRequest: {
					commits: {
						nodes: [
							{
								commit: {
									statusCheckRollup: {
										contexts: { nodes },
									},
								},
							},
						],
					},
				},
			},
		},
	};
}

const LINT_DETAIL_NODE = {
	__typename: "CheckRun",
	databaseId: 2,
	detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
	annotations: {
		totalCount: 5,
		nodes: [
			{
				annotationLevel: "FAILURE",
				title: "",
				message: "Process completed with exit code 1.",
				path: ".github/workflows/ci.yml",
			},
			{
				annotationLevel: "WARNING",
				title: "Slow",
				message: "Second line warning",
				path: "src/app.ts",
			},
		],
	},
	steps: {
		nodes: [
			{ name: "Set up job", conclusion: "SUCCESS", number: 1 },
			{ name: "Run checks", conclusion: "FAILURE", number: 5 },
		],
	},
};

const FAILURE_DETAILS = checkDetailPayload([
	LINT_DETAIL_NODE,
	{
		__typename: "CheckRun",
		databaseId: 1,
		detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
		annotations: {
			totalCount: 1,
			nodes: [
				{
					annotationLevel: "WARNING",
					title: "",
					message: "passed warning must not show",
					path: "src/passed.ts",
				},
			],
		},
		steps: { nodes: [{ name: "Passed step", conclusion: "SUCCESS", number: 1 }] },
	},
]);

test("check counts are distinct hoverable left-click targets without layout shift", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const before = await awaitStableFrame(setup);
		assert.ok(before.includes("CI ✗ failing"));
		assert.ok(before.includes("✓ 1"));
		assert.ok(before.includes("✗ 1"));
		assert.ok(before.includes("◌ 0"));
		const { TextAttributes } = await import("@opentui/core");
		const initial = setup.captureSpans();
		const passed = spanFor(initial, "✓ 1");
		const failed = spanFor(initial, "✗ 1");
		const pending = spanFor(initial, "◌ 0");
		assert.deepEqual(passed.span.fg.toInts(), [...TONE_RGB.success, 255], "passed rests success");
		assert.deepEqual(failed.span.fg.toInts(), [...TONE_RGB.error, 255], "failed rests error");
		assert.deepEqual(pending.span.fg.toInts(), [...TONE_RGB.warning, 255], "pending rests warning");
		assert.ok(!(passed.span.attributes & TextAttributes.UNDERLINE), "counts start unlined");
		const passedExact = findTextExact(initial, "✓ 1");
		assert.ok(passedExact, "passed target must be located exactly");
		await setup.mockMouse.moveTo(passedExact.x, passedExact.y);
		await setup.flush();
		const hovered = spanFor(setup.captureSpans(), "✓ 1");
		assert.ok(hovered.span.attributes & TextAttributes.UNDERLINE, "hover underlines target");
		assert.deepEqual(hovered.span.fg.toInts(), [...LINK_RGB, 255], "hover uses link color");
		assert.equal(await capture(setup), before, "hover must not shift layout");
		await setup.mockMouse.moveTo(98, 38);
		await setup.flush();
		const cleared = spanFor(setup.captureSpans(), "✓ 1");
		assert.ok(!(cleared.span.attributes & TextAttributes.UNDERLINE), "leaving clears hover");
		const labelExact = findTextExact(initial, "CI ");
		assert.ok(labelExact, "CI line target must be located exactly");
		await setup.mockMouse.moveTo(labelExact.x, labelExact.y);
		await setup.flush();
		const hoveredLabel = spanFor(setup.captureSpans(), "CI ");
		assert.ok(hoveredLabel.span.attributes & TextAttributes.UNDERLINE, "CI line hovers too");
		assert.equal(await capture(setup), before, "CI line hover must not shift layout");
		await setup.mockMouse.moveTo(98, 38);
		await setup.flush();
		const harness = setup.__harness;
		const failedAt = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(failedAt, "failed target must be visible");
		await setup.mockMouse.click(failedAt.x, failedAt.y, 2);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 0, "right click must not open preview");
		await setup.mockMouse.click(failedAt.x, failedAt.y, 1);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 0, "middle click must not open preview");
		await setup.mockMouse.click(failedAt.x, failedAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 1, "left click opens preview");
		assert.deepEqual(harness.dialog.sets, [{ size: "xlarge", centered: true }]);
		assert.deepEqual(harness.dialog.events, ["clearSelection", "dialog.show", "dialog.set"]);
		assert.equal(await capture(setup), before, "opening preview must not reflow sidebar");
		assert.ok(!before.includes("FAILURE"), "check outcomes stay out of sidebar");
		assert.equal(harness.toasts.length, 0, "count click must not toast");
		const passedAt = findTextExact(setup.captureSpans(), "✓ 1");
		await setup.mockMouse.click(passedAt.x, passedAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 2, "passed count is its own target");
		const labelAt = findTextExact(setup.captureSpans(), "CI ");
		assert.ok(labelAt, "CI line must remain visible");
		await setup.mockMouse.click(labelAt.x, labelAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 3, "CI line is its own target");
	});
});

test("failed count opens a filtered checks preview dialog", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(at, "failed count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const harness = setup.__harness;
		const dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(
				dialogSetup,
				(text) => text.includes("Failed checks") && text.includes("lint"),
			);
			for (const expected of [
				"Failed checks",
				"PR #42 Example smoke PR",
				"Checked",
				"lint",
				"FAILURE",
				"Close (esc)",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of ["build", "SUCCESS"]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
			const modal = harness.layers.filter((layer) => layer.mode === "modal").at(-1);
			assert.ok(modal, "dialog must register its own modal layer");
			assert.equal(modal.priority, 10);
			assert.ok(modal.commands.some((command) => command.bind === "escape"));
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("checks preview groups all statuses and filters pending and skipped", async () => {
	await runCase({ pr: { statusCheckRollup: MIXED_ROLLUP } }, async (setup) => {
		const card = await pollFor(
			setup,
			(text) =>
				text.includes("running") &&
				text.includes("✓ 2") &&
				text.includes("✗ 1") &&
				text.includes("◌ 2") &&
				text.includes("⊘ 1 skipped"),
		);
		assert.ok(card.includes("running"));
		assert.ok(card.includes("✓ 2"));
		assert.ok(card.includes("✗ 1"));
		assert.ok(card.includes("◌ 2"));
		assert.ok(card.includes("⊘ 1 skipped"));
		const harness = setup.__harness;
		let at = findTextExact(setup.captureSpans(), "⊘ 1 skipped");
		assert.ok(at, "skipped target must be visible when present");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		let dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("Skipped checks"));
			for (const expected of ["Skipped checks", "nightly", "SKIPPED", "runs/333"]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of ["lint", "build"]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
		at = findTextExact(setup.captureSpans(), "CI ");
		assert.ok(at, "CI line must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("All checks"));
			for (const expected of [
				"All checks",
				"Passed (2)",
				"Failed (1)",
				"Pending (2)",
				"Skipped (1)",
				"build",
				"SUCCESS",
				"ci/external",
				"status.example.com/builds/9",
				"lint",
				"FAILURE",
				"test",
				"IN_PROGRESS",
				"mystery",
				"WEIRD",
				"nightly",
				"SKIPPED",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			const order = ["Passed (2)", "Failed (1)", "Pending (2)", "Skipped (1)"].map((heading) =>
				frame.indexOf(heading),
			);
			assert.deepEqual(
				order,
				[...order].sort((a, b) => a - b),
				"groups stay in card order",
			);
			assert.ok(
				frame.indexOf("mystery") > frame.indexOf("Pending (2)") &&
					frame.indexOf("mystery") < frame.indexOf("Skipped (1)"),
				"unknown-conclusion run stays in the pending group",
			);
		} finally {
			await dialogSetup.dispose();
		}
		at = findTextExact(setup.captureSpans(), "◌ 2");
		assert.ok(at, "pending target must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("Pending checks"));
			for (const expected of ["Pending checks", "test", "IN_PROGRESS", "mystery", "WEIRD"]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of ["lint", "build", "nightly"]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("grouped checks preview omits empty groups and shows fresh meta", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		assert.ok(
			!setup.captureCharFrame().includes("skipped"),
			"skipped count is hidden at zero on the card",
		);
		const at = findTextExact(setup.captureSpans(), "CI ");
		assert.ok(at, "CI line must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("All checks"));
			for (const expected of ["All checks", "Passed (1)", "Failed (1)", "Checked"]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
			for (const absent of ["Pending (0)", "Skipped (0)", "STALE"]) {
				assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("grouped checks preview shows a heading when only one status is present", async () => {
	const passedOnly = [
		{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
		{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
	];
	await runCase({ pr: { statusCheckRollup: passedOnly } }, async (setup) => {
		await pollFor(setup, (text) => text.includes("CI ✓ passing") && text.includes("✓ 2"));
		const at = findTextExact(setup.captureSpans(), "CI ");
		assert.ok(at, "CI line must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("All checks"));
			assert.ok(frame.includes("Passed (2)"), "single-status group still gets its heading");
			assert.ok(frame.includes("build"), "rows render under the heading");
			assert.ok(!frame.includes("Failed (0)"), "empty groups stay omitted");
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("card collapses a superseded cancelled run to the passing successor (#88)", async () => {
	const superseded = [
		{
			__typename: "CheckRun",
			name: "check",
			workflowName: "check",
			status: "COMPLETED",
			conclusion: "CANCELLED",
			startedAt: "2026-12-30T10:21:27Z",
			completedAt: "2026-12-30T10:21:28Z",
			detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
		},
		{
			__typename: "CheckRun",
			name: "check",
			workflowName: "check",
			status: "COMPLETED",
			conclusion: "SUCCESS",
			startedAt: "2026-12-30T10:21:35Z",
			completedAt: "2026-12-30T10:22:29Z",
			detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
		},
		{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
	];
	await runCase({ pr: { statusCheckRollup: superseded } }, async (setup) => {
		const frame = await pollFor(
			setup,
			(text) => text.includes("CI ✓ passing") && text.includes("✓ 2"),
		);
		assert.ok(frame.includes("CI ✓ passing"), "latest result per check wins");
		assert.ok(frame.includes("✗ 0"), "no failed checks remain");
		assert.ok(!frame.includes("✗ check"), "superseded cancelled entry is not a failed name");
	});
});

test("zero-count checks preview shows a per-status empty message", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "◌ 0");
		assert.ok(at, "pending target must be visible at zero");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("No pending checks."));
			assert.ok(frame.includes("No pending checks."));
			assert.ok(
				!frame.includes("No checks reported"),
				"filtered empty is not the total-empty state",
			);
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("No checks reported is plain text and opens nothing", async () => {
	await runCase({ pr: { statusCheckRollup: [] } }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("No checks reported"));
		assert.ok(!frame.includes("passed"), "no counts appear when nothing was reported");
		assert.ok(!frame.includes("CI "), "no CI status line without checks");
		assert.ok(!/[█▓▒░]/.test(frame), "no progress bar without checks");
		for (const absent of ["✓", "✗", "◌", "⊘"]) {
			assert.ok(!frame.includes(absent), `no ${absent} glyph count without checks`);
		}
		const { TextAttributes } = await import("@opentui/core");
		const at = findTextExact(setup.captureSpans(), "No checks reported");
		assert.ok(at, "empty checks text must be visible");
		await setup.mockMouse.moveTo(at.x, at.y);
		await setup.flush();
		const hovered = spanFor(setup.captureSpans(), "No checks reported");
		assert.ok(
			!(hovered.span.attributes & TextAttributes.UNDERLINE),
			"empty checks text is not a hover target",
		);
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		assert.equal(setup.__harness.dialog.opens.length, 0, "clicking it opens no preview");
	});
});

test("CI status line shows failing, running, and passing states with tones", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("CI ✗ failing"));
		const failing = await awaitStableFrame(setup);
		assert.ok(failing.includes("CI ✗ failing"));
		const spans = setup.captureSpans();
		const label = spans.lines
			.flatMap((line) => line.spans)
			.find((span) => span.text.trim() === "CI");
		assert.ok(label, "CI label must render");
		assert.deepEqual(label.fg.toInts(), [...TONE_RGB.muted, 255], "CI label is muted");
		const failingSpan = spanFor(spans, "✗ failing");
		assert.deepEqual(
			failingSpan.span.fg.toInts(),
			[...TONE_RGB.error, 255],
			"failing uses the error tone",
		);
		const barLine = failing.split("\n").find((line) => line.includes("[") && line.includes("]"));
		assert.ok(barLine, "progress bar must render");
		const bar = barLine.trim();
		assert.ok(/^\[[█▓▒░]+\]$/.test(bar), "bar uses only segment glyphs inside brackets");
		assert.equal(bar.length, 100, "bar spans the 100-column card width");
		assert.ok(bar.includes("█"), "passed segment renders");
		assert.ok(bar.includes("▓"), "failed segment renders");
		assert.ok(!bar.includes("▒"), "settled bar has no pending cells");
		assert.ok(!bar.includes("░"), "zero skipped has no skipped cells");
	});

	const pendingRollup = [
		{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
		{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "FAILURE" },
		{ __typename: "CheckRun", name: "test", status: "IN_PROGRESS", conclusion: null },
	];
	await runCase({ pr: { statusCheckRollup: pendingRollup } }, async (setup) => {
		const runningFrame = await pollFor(
			setup,
			(text) => text.includes("running") && text.includes("Example smoke PR"),
		);
		assert.ok(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] running/.test(runningFrame), "running shows a braille spinner");
		const spans = setup.captureSpans();
		const running = spans.lines
			.flatMap((line) => line.spans)
			.find((span) => span.text.includes("running"));
		assert.ok(running, "running status span must render");
		assert.deepEqual(
			running.fg.toInts(),
			[...TONE_RGB.warning, 255],
			"running uses the warning tone",
		);
		const barLine = runningFrame
			.split("\n")
			.find((line) => line.includes("[") && line.includes("]"));
		assert.ok(barLine.includes("▒"), "pending bar segment renders");
		const pendingSpan = spans.lines
			.flatMap((line) => line.spans)
			.find((span) => span.text.includes("▒"));
		assert.ok(pendingSpan, "pending segment span must render");
		const pendingColor = pendingSpan.fg.toInts();
		assert.equal(pendingColor[0], 255, "pulse keeps red channel at warning level");
		assert.equal(pendingColor[1], 255, "pulse keeps green channel at warning level");
		const pendingColorOf = () => {
			const segment = setup
				.captureSpans()
				.lines.flatMap((line) => line.spans)
				.find((span) => span.text.includes("▒"));
			return segment?.fg.toInts();
		};
		let pulsedColor;
		for (let attempt = 0; attempt < 100 && !pulsedColor; attempt++) {
			await setup.flush();
			const nextColor = pendingColorOf();
			if (nextColor && nextColor[2] !== pendingColor[2]) {
				pulsedColor = nextColor;
			} else {
				await sleep(25);
			}
		}
		assert.ok(pulsedColor, "pulse changes the pending segment color across ticks");
		assert.equal(pulsedColor[0], 255, "pulsed color keeps red channel at warning level");
		assert.equal(pulsedColor[1], 255, "pulsed color keeps green channel at warning level");
		assert.ok(runningFrame.includes("✗ lint"), "failed names stay listed while running");
	});

	const passedRollup = [
		{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
		{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
	];
	await runCase({ pr: { statusCheckRollup: passedRollup } }, async (setup) => {
		const passing = await pollFor(setup, (text) => text.includes("CI ✓ passing"));
		const spans = setup.captureSpans();
		const passingSpan = spanFor(spans, "✓ passing");
		assert.deepEqual(
			passingSpan.span.fg.toInts(),
			[...TONE_RGB.success, 255],
			"passing uses the success tone",
		);
		assert.ok(!passing.includes("running"));
		assert.ok(!passing.includes("✗ failing"));
		assert.ok(!passing.includes("⊘"));
		assert.ok(!passing.includes("skipped"));
	});
});

test("failed check names on the card are capped, sanitized, and open the failed preview", async () => {
	const bell = String.fromCharCode(7);
	const bidi = String.fromCharCode(0x20_2e);
	const rollup = [
		{ __typename: "CheckRun", name: "alpha", status: "COMPLETED", conclusion: "FAILURE" },
		{ __typename: "CheckRun", name: "beta", status: "COMPLETED", conclusion: "FAILURE" },
		{
			__typename: "CheckRun",
			name: `gamma${bell}${bidi}`,
			status: "COMPLETED",
			conclusion: "FAILURE",
		},
		{ __typename: "CheckRun", name: "delta", status: "COMPLETED", conclusion: "FAILURE" },
	];
	await runCase({ pr: { statusCheckRollup: rollup } }, async (setup) => {
		const frame = await pollFor(setup, (text) => text.includes("+1 more failed"));
		for (const expected of ["✗ alpha", "✗ beta", "✗ gamma", "+1 more failed", "✗ 4"]) {
			assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
		}
		assert.ok(!frame.includes("delta"), "fourth failed name stays off the card");
		assert.ok(!frame.includes(bell), "bell control must not reach the frame");
		assert.ok(!frame.includes(bidi), "bidi control must not reach the frame");
		const before = await awaitStableFrame(setup);
		const { TextAttributes } = await import("@opentui/core");
		const spans = setup.captureSpans();
		const alpha = spanFor(spans, "✗ alpha");
		assert.deepEqual(alpha.span.fg.toInts(), [...TONE_RGB.error, 255], "failed names are red");
		assert.ok(!(alpha.span.attributes & TextAttributes.UNDERLINE), "failed names start unlined");
		await setup.mockMouse.moveTo(alpha.at.x, alpha.at.y);
		await setup.flush();
		const hovered = spanFor(setup.captureSpans(), "✗ alpha");
		assert.ok(hovered.span.attributes & TextAttributes.UNDERLINE, "failed name hovers");
		assert.deepEqual(hovered.span.fg.toInts(), [...LINK_RGB, 255], "hover uses link color");
		assert.equal(await capture(setup), before, "hover must not shift layout");
		await setup.mockMouse.moveTo(98, 38);
		await setup.flush();
		const harness = setup.__harness;
		const alphaAt = findTextExact(setup.captureSpans(), "✗ alpha");
		await setup.mockMouse.click(alphaAt.x, alphaAt.y, 2);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 0, "right click must not open preview");
		await setup.mockMouse.click(alphaAt.x, alphaAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 1, "left click opens failed preview");
		assert.equal(harness.toasts.length, 0, "failed name must not launch the browser");
		assert.equal(await capture(setup), before, "card does not collapse or change");
		const dialogSetup = await renderDialog(harness);
		try {
			const dialogFrame = await pollFor(
				dialogSetup,
				(text) => text.includes("Failed checks") && text.includes("delta"),
			);
			for (const expected of ["Failed checks", "alpha", "beta", "gamma", "delta", "FAILURE"]) {
				assert.ok(dialogFrame.includes(expected), `dialog missing ${JSON.stringify(expected)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
		const overflowAt = findTextExact(setup.captureSpans(), "+1 more failed");
		assert.ok(overflowAt, "overflow row must be visible");
		await setup.mockMouse.click(overflowAt.x, overflowAt.y, 0);
		await setup.flush();
		assert.equal(harness.dialog.opens.length, 2, "overflow opens failed preview too");
	});
});

test("CI pending timer stops on settle, collapse, and plugin unload", async () => {
	const originalSetInterval = globalThis.setInterval;
	const originalClearInterval = globalThis.clearInterval;
	const active = new Map();
	globalThis.setInterval = (fn, ms, ...args) => {
		const id = originalSetInterval(fn, ms, ...args);
		if (ms === 100) {
			active.set(id, ms);
		}
		return id;
	};
	globalThis.clearInterval = (id) => {
		active.delete(id);
		return originalClearInterval(id);
	};
	try {
		await runCase({ pr: { statusCheckRollup: MIXED_ROLLUP } }, async (setup, { dir }) => {
			const first = await pollFor(setup, (text) => text.includes("running"));
			const firstGlyph = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/.exec(first)?.[0];
			assert.ok(firstGlyph, "spinner glyph must render while pending");
			await pollFor(
				setup,
				(text) => {
					const glyph = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/.exec(text)?.[0];
					return glyph !== undefined && glyph !== firstGlyph;
				},
				{ label: "spinner advances while pending" },
			);
			assert.ok(active.size >= 1, "pending CI runs a 100ms timer");
			writeFileSync(
				join(dir, "pr.json"),
				JSON.stringify([
					{
						...PR_VIEW,
						statusCheckRollup: [
							{
								__typename: "CheckRun",
								name: "build",
								status: "COMPLETED",
								conclusion: "SUCCESS",
							},
						],
					},
				]),
			);
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			await pollFor(setup, (text) => text.includes("CI ✓ passing"));
			await waitForCondition(() => active.size === 0, "settling clears the pending timer");
		});

		await runCase({ pr: { statusCheckRollup: MIXED_ROLLUP } }, async (setup) => {
			await pollFor(setup, (text) => text.includes("running"));
			assert.ok(active.size >= 1, "pending CI starts timer on mount");
			const header = findText(setup.captureSpans(), "Pull Request");
			assert.ok(header, "header must be clickable");
			await setup.mockMouse.click(header.x, header.y, 0);
			await pollFor(setup, (text) => !text.includes("✓ 2") && !text.includes("running"));
			await waitForCondition(() => active.size === 0, "collapsing clears the pending timer");
			assert.ok(!setup.captureCharFrame().includes("CI"), "CI block hidden while collapsed");
		});

		await runCase({ pr: { statusCheckRollup: MIXED_ROLLUP } }, async (setup) => {
			await pollFor(setup, (text) => text.includes("running"));
			assert.ok(active.size >= 1, "pending CI starts timer before dispose");
		});
		assert.equal(active.size, 0, "plugin dispose clears the pending timer");
	} finally {
		globalThis.setInterval = originalSetInterval;
		globalThis.clearInterval = originalClearInterval;
	}
});

test("checks preview Escape and close dismiss without changing the sidebar", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const baseline = await awaitStableFrame(setup);
		const harness = setup.__harness;
		let at = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(at, "failed count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		assert.deepEqual(harness.dialog.events, ["clearSelection", "dialog.show", "dialog.set"]);
		let dialogSetup = await renderDialog(harness);
		try {
			await pollFor(dialogSetup, (text) => text.includes("lint"));
			const modal = harness.layers.filter((layer) => layer.mode === "modal").at(-1);
			assert.ok(modal, "dialog must register its own modal layer");
			const escapeCommand = modal.commands.find((command) => command.bind === "escape");
			assert.ok(escapeCommand, "modal layer must bind escape");
			escapeCommand.run();
			assert.equal(harness.dialog.clears, 1);
			assert.equal(harness.selectionClears, 2);
			assert.deepEqual(harness.dialog.events.slice(-2), ["clearSelection", "dialog.clear"]);
			assert.equal(await capture(setup), baseline, "sidebar unchanged after escape");
		} finally {
			await dialogSetup.dispose();
		}
		at = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(at, "failed count must remain visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const clearsBefore = harness.dialog.clears;
		const selectionsBefore = harness.selectionClears;
		dialogSetup = await renderDialog(harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("Close (esc)"));
			assert.ok(frame.includes("Close (esc)"));
			const closeAt = findTextExact(dialogSetup.captureSpans(), "Close (esc)");
			assert.ok(closeAt, "close affordance must be visible");
			await dialogSetup.mockMouse.click(closeAt.x, closeAt.y, 0);
			await dialogSetup.flush();
			assert.equal(harness.dialog.clears, clearsBefore + 1);
			assert.equal(harness.selectionClears, selectionsBefore + 1);
			assert.equal(await capture(setup), baseline, "sidebar unchanged after close");
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("checks preview stays frozen to its snapshot behind a refresh", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(at, "failed count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			await pollFor(dialogSetup, (text) => text.includes("lint") && text.includes("FAILURE"));
			writeFileSync(
				join(dir, "pr.json"),
				JSON.stringify([
					{
						...PR_VIEW,
						statusCheckRollup: [
							{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
							{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS" },
						],
					},
				]),
			);
			await invokePaletteCommand(setup, "pr-sidebar.refresh");
			const refreshed = await pollFor(
				setup,
				(text) => text.includes("CI ✓ passing") && text.includes("✓ 2"),
			);
			assert.ok(
				refreshed.includes("CI ✓ passing"),
				"sidebar refresh must complete behind the open dialog",
			);
			await dialogSetup.flush();
			const frozen = await capture(dialogSetup);
			assert.ok(frozen.includes("lint"), "open dialog keeps its snapshot rows");
			assert.ok(frozen.includes("FAILURE"), "open dialog keeps its snapshot outcome");
			assert.ok(!frozen.includes("No failed checks."), "refresh must not rewrite the open dialog");
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("checks preview shows snapshot identity and stale warning", async () => {
	await runCase({}, async (setup, { dir }) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		writeFileSync(join(dir, "fail-now"), "1\n");
		await invokePaletteCommand(setup, "pr-sidebar.refresh");
		await pollFor(setup, (text) => text.includes("STALE"));
		const at = findTextExact(setup.captureSpans(), "✗ 1");
		assert.ok(at, "failed count must be visible while stale");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("STALE: PR refresh failed"));
			for (const expected of [
				"Failed checks",
				"PR #42 Example smoke PR",
				"Checked",
				"STALE: PR refresh failed",
				"lint",
			]) {
				assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
			}
		} finally {
			await dialogSetup.dispose();
		}
	});
});

test("check counts wrap at narrow sidebar widths", async () => {
	await runCase({}, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		setup.resize(24, 40);
		await setup.flush();
		const resized = await capture(setup);
		assert.ok(
			resized.split("\n").every((line) => line.length <= 24),
			"captured frame must be 24 columns before asserting wrapped counts",
		);
		const frame = await pollFor(setup, (text) => {
			const lines = text.split("\n");
			return (
				text.includes("✓ 1") &&
				text.includes("✗ 1") &&
				text.includes("◌ 0") &&
				lines.some((line) => /^\[[█▓▒░]{6,22}\]$/.test(line.trim()))
			);
		});
		assert.ok(frame.includes("✓ 1"), "passed target remains visible");
		assert.ok(frame.includes("✗ 1"), "failed target remains visible");
		assert.ok(frame.includes("◌ 0"), "pending target remains visible");
		assert.ok(frame.includes("✗ lint"), "failed name remains visible");
		const bar = frame
			.split("\n")
			.map((line) => line.trim())
			.find((line) => /^\[[█▓▒░]+\]$/.test(line));
		assert.ok(bar, "progress bar must render on one line");
		assert.equal(bar.length, 24, "bar fills the 24-column card");
		assert.ok(
			frame.split("\n").every((line) => line.length <= 24),
			"no line exceeds 24 columns after the bar resizes",
		);
	});
});

test("checks preview renders each run target as a clickable link", async () => {
	const dupRollup = [
		{
			__typename: "CheckRun",
			name: "build",
			status: "COMPLETED",
			conclusion: "SUCCESS",
			detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
		},
		{
			__typename: "CheckRun",
			name: "build",
			workflowName: "build (other workflow)",
			status: "COMPLETED",
			conclusion: "SUCCESS",
			detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
		},
		{ __typename: "CheckRun", name: "plain", status: "COMPLETED", conclusion: "SUCCESS" },
		{
			__typename: "CheckRun",
			name: "broken",
			status: "COMPLETED",
			conclusion: "SUCCESS",
			detailsUrl: "http://insecure.example/x",
		},
		{
			__typename: "StatusContext",
			context: "ci/external",
			state: "SUCCESS",
			targetUrl: "https://status.example.com/builds/9",
		},
	];
	await runCase({ pr: { statusCheckRollup: dupRollup } }, async (setup, { dir }) => {
		// Headless Linux makes openBrowser bail before invoking the stub launchers.
		const previousDisplay = process.env.DISPLAY;
		process.env.DISPLAY = ":99";
		try {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			const log = join(dir, "opened.log");
			const stub = (body) => `#!/bin/sh\necho "$@" >> ${log}\n${body}\n`;
			for (const launcher of ["open", "xdg-open"]) {
				writeFileSync(join(dir, "bin", launcher), stub("exit 0"), { mode: 0o775 });
			}
			const readLog = () => {
				try {
					return readFileSync(log, "utf8");
				} catch {
					return "";
				}
			};
			const waitForLog = async (needle) => {
				const deadline = Date.now() + 15_000;
				while (!readLog().includes(needle) && Date.now() < deadline) {
					await dialogSetup.flush();
					await sleep(100);
				}
				return readLog();
			};
			const at = findTextExact(setup.captureSpans(), "✓ 5");
			assert.ok(at, "passed count must be visible");
			await setup.mockMouse.click(at.x, at.y, 0);
			await setup.flush();
			const harness = setup.__harness;
			const dialogSetup = await renderDialog(harness);
			try {
				await pollFor(dialogSetup, (text) => text.includes("Passed checks"));
				const initialFrame = await capture(dialogSetup);
				assert.ok(initialFrame.includes("broken"), "invalid-target check row remains visible");
				assert.ok(
					!initialFrame.includes("insecure.example"),
					"invalid target URL text is hidden in the preview",
				);
				assert.equal(
					findAllTextExact(dialogSetup.captureSpans(), "Open").length,
					0,
					"no Open button is rendered",
				);
				const linkIdsOf = (needle) => {
					const spans = dialogSetup.captureSpans();
					const at = findTextExact(spans, needle);
					assert.ok(at, `missing link text ${JSON.stringify(needle)}`);
					return [...needle].map((_, i) => dialogSetup.renderer.getLinkIdAt(at.x - 1 + i, at.y));
				};
				for (const url of [
					"https://github.com/owner/repo/actions/runs/111/job/1",
					"https://github.com/owner/repo/actions/runs/222/job/2",
					"https://status.example.com/builds/9",
				]) {
					assert.ok(initialFrame.includes(url), `valid target text visible: ${url}`);
					assert.ok(
						linkIdsOf(url).every((id) => id > 0),
						`target renders as a terminal hyperlink: ${url}`,
					);
				}
				const clickLink = async (needle, button = 0) => {
					const linkAt = findTextExact(dialogSetup.captureSpans(), needle);
					assert.ok(linkAt, `link must be visible: ${needle}`);
					await dialogSetup.mockMouse.click(linkAt.x, linkAt.y, button);
					await dialogSetup.flush();
				};
				await clickLink("runs/111/job/1", 2);
				await sleep(300);
				assert.equal(readLog(), "", "right click must not open the browser");
				await clickLink("runs/111/job/1");
				assert.ok(
					(await waitForLog("runs/111/job/1")).includes("runs/111/job/1"),
					"left-click launches the first run target",
				);
				assert.equal(harness.dialog.clears, 0, "opening a run must not dismiss the dialog");
				await clickLink("status.example.com/builds/9");
				assert.ok(
					(await waitForLog("status.example.com/builds/9")).includes("status.example.com/builds/9"),
					"left-click launches the StatusContext targetUrl",
				);
				for (const launcher of ["open", "xdg-open"]) {
					writeFileSync(join(dir, "bin", launcher), stub("exit 1"), { mode: 0o775 });
				}
				await clickLink("runs/222/job/2");
				const toastDeadline = Date.now() + 15_000;
				while (harness.toasts.length === 0 && Date.now() < toastDeadline) {
					await dialogSetup.flush();
					await sleep(100);
				}
				assert.equal(harness.toasts.length, 1, "failed launch must report the fallback");
				assert.match(harness.toasts[0].message, /Could not launch a browser.*runs\/222\/job\/2/);
				const frame = await capture(dialogSetup);
				assert.ok(frame.includes("Passed checks"), "dialog stays open after a failed launch");
				assert.ok(frame.includes("runs/222/job/2"), "target URL stays visible for manual opening");
			} finally {
				await dialogSetup.dispose();
			}
		} finally {
			if (previousDisplay === undefined) {
				delete process.env.DISPLAY;
			} else {
				process.env.DISPLAY = previousDisplay;
			}
		}
	});
});

test("checks preview shows failure gloss, annotations, and failed step for failed rows", async () => {
	const rollupWithTimeout = [
		...FAILURE_DETAIL_ROLLUP,
		{
			__typename: "CheckRun",
			name: "nightly",
			workflowName: "CI",
			status: "COMPLETED",
			conclusion: "TIMED_OUT",
			startedAt: "2026-12-19T10:00:00Z",
			completedAt: "2026-12-19T11:02:00Z",
			detailsUrl: "https://github.com/owner/repo/actions/runs/444/job/4",
		},
	];
	await runCase(
		{ pr: { statusCheckRollup: rollupWithTimeout }, details: FAILURE_DETAILS },
		async (setup) => {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			const at = findTextExact(setup.captureSpans(), "✗ 3");
			assert.ok(at, "failed count must be visible");
			await setup.mockMouse.click(at.x, at.y, 0);
			await setup.flush();
			const dialogSetup = await renderDialog(setup.__harness);
			try {
				const frame = await pollFor(dialogSetup, (text) => text.includes("Step failed:"));
				for (const expected of [
					"Failed checks",
					"lint",
					"FAILURE",
					"CI · failed · 12m",
					"CI · timed out after 1h 2m",
					"FAILURE · .github/workflows/ci.yml — Process completed with exit code 1.",
					"WARNING · src/app.ts — Slow — Second line warning",
					"+3 more annotations",
					"Step failed: Run checks",
					"runs/222/job/2",
					"ci/external",
					"error",
				]) {
					assert.ok(frame.includes(expected), `missing ${JSON.stringify(expected)}`);
				}
				for (const absent of ["runs/111", "SUCCESS", "passed warning must not show"]) {
					assert.ok(!frame.includes(absent), `must omit ${JSON.stringify(absent)}`);
				}
			} finally {
				await dialogSetup.dispose();
			}
			const labelAt = findTextExact(setup.captureSpans(), "CI ");
			assert.ok(labelAt, "label must be visible");
			await setup.mockMouse.click(labelAt.x, labelAt.y, 0);
			await setup.flush();
			const groupedSetup = await renderDialog(setup.__harness);
			try {
				const frame = await pollFor(groupedSetup, (text) => text.includes("Step failed:"));
				for (const expected of [
					"All checks",
					"Passed (1)",
					"Failed (3)",
					"build",
					"CI · failed · 12m",
					"CI · timed out after 1h 2m",
					"Step failed: Run checks",
					"+3 more annotations",
				]) {
					assert.ok(frame.includes(expected), `grouped missing ${JSON.stringify(expected)}`);
				}
				assert.ok(
					!frame.includes("passed warning must not show"),
					"passed rows show no annotation detail in grouped view",
				);
			} finally {
				await groupedSetup.dispose();
			}
		},
	);
});

test("checks preview degrades to gloss-only rows without detail and renders hostile detail inertly", async () => {
	await runCase({ pr: { statusCheckRollup: FAILURE_DETAIL_ROLLUP } }, async (setup) => {
		await pollFor(setup, (text) => text.includes("Example smoke PR"));
		const at = findTextExact(setup.captureSpans(), "✗ 2");
		assert.ok(at, "failed count must be visible");
		await setup.mockMouse.click(at.x, at.y, 0);
		await setup.flush();
		const dialogSetup = await renderDialog(setup.__harness);
		try {
			const frame = await pollFor(dialogSetup, (text) => text.includes("CI · failed · 12m"));
			assert.ok(
				frame.includes("CI · failed · 12m"),
				"degraded row still shows its gloss (pollFor timeout must not pass silently)",
			);
			assert.ok(frame.includes("lint"), "degraded row keeps its name");
			assert.ok(frame.includes("FAILURE"), "degraded row keeps raw tokens");
			assert.ok(!frame.includes("Step failed:"), "degraded row invents no step");
			assert.ok(
				!frame.includes("Process completed with exit code 1."),
				"degraded row invents no annotations",
			);
			assert.ok(!frame.includes("STALE"), "missing detail must not mark the preview stale");
		} finally {
			await dialogSetup.dispose();
		}
	});
	const bell = String.fromCharCode(7);
	const bidi = String.fromCharCode(0x20_2e);
	const hostileRollup = FAILURE_DETAIL_ROLLUP.map((entry) =>
		entry.name === "lint" ? { ...entry, workflowName: `CI${bell} Actions${bidi}` } : entry,
	);
	const hostileDetails = checkDetailPayload([
		{
			...LINT_DETAIL_NODE,
			annotations: {
				totalCount: 2,
				nodes: [
					{
						annotationLevel: "FAILURE",
						title: "",
						message: `boom${bell} <b>bold</b>${bidi} text`,
						path: ".github",
					},
				],
			},
			steps: {
				nodes: [{ name: `Run${bell} checks`, conclusion: "FAILURE", number: 5 }],
			},
		},
	]);
	await runCase(
		{ pr: { statusCheckRollup: hostileRollup }, details: hostileDetails },
		async (setup) => {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			const at = findTextExact(setup.captureSpans(), "✗ 2");
			assert.ok(at, "failed count must be visible");
			await setup.mockMouse.click(at.x, at.y, 0);
			await setup.flush();
			const dialogSetup = await renderDialog(setup.__harness);
			try {
				const frame = await pollFor(dialogSetup, (text) => text.includes("Step failed:"));
				assert.ok(frame.includes("boom"), "hostile message text renders as plain text");
				assert.ok(frame.includes("CI Actions · failed · 12m"), "hostile workflow is cleaned");
				assert.ok(!frame.includes(bell), "no bell control reaches the frame");
				assert.ok(!frame.includes(bidi), "no bidi control reaches the frame");
				assert.ok(frame.includes("Run checks"), "hostile step name is cleaned");
				assert.ok(!frame.includes("+1 more annotations"), "singular overflow is not pluralized");
				assert.ok(frame.includes("+1 more annotation"), "singular overflow note renders");
			} finally {
				await dialogSetup.dispose();
			}
		},
	);
});

test("checks preview keeps failure detail frozen behind a refresh and wraps long annotations", async () => {
	const longMessage = `failure ${"alpha beta gamma delta ".repeat(6)}tail`;
	const longDetails = checkDetailPayload([
		{
			...LINT_DETAIL_NODE,
			annotations: {
				totalCount: 1,
				nodes: [
					{
						annotationLevel: "FAILURE",
						title: "",
						message: longMessage,
						path: ".github/workflows/ci.yml",
					},
				],
			},
		},
	]);
	await runCase(
		{ pr: { statusCheckRollup: FAILURE_DETAIL_ROLLUP }, details: longDetails },
		async (setup, { dir }) => {
			await pollFor(setup, (text) => text.includes("Example smoke PR"));
			const at = findTextExact(setup.captureSpans(), "✗ 2");
			assert.ok(at, "failed count must be visible");
			await setup.mockMouse.click(at.x, at.y, 0);
			await setup.flush();
			const dialogSetup = await renderDialog(setup.__harness);
			try {
				await pollFor(dialogSetup, (text) => text.includes("Step failed:"));
				dialogSetup.resize(24, 60);
				await dialogSetup.flush();
				const narrow = await capture(dialogSetup);
				assert.ok(
					narrow.split("\n").every((line) => line.length <= 24),
					"dialog frame must stay within the resized width",
				);
				assert.ok(narrow.includes("failure"), "long annotation starts on the narrow frame");
				assert.ok(narrow.includes("tail"), "long annotation wraps instead of truncating away");
				dialogSetup.resize(100, 60);
				await dialogSetup.flush();
				writeFileSync(
					join(dir, "detail.json"),
					JSON.stringify(
						checkDetailPayload([
							{
								...LINT_DETAIL_NODE,
								steps: {
									nodes: [{ name: "Changed step", conclusion: "FAILURE", number: 5 }],
								},
							},
						]),
					),
				);
				const before = ghCalls(dir).filter((line) => line.includes("commits(last: 1)")).length;
				await invokePaletteCommand(setup, "pr-sidebar.refresh");
				await waitForLog(
					join(dir, "calls.log"),
					(lines) => lines.filter((line) => line.includes("commits(last: 1)")).length > before,
					"check detail refetch started",
				);
				await pollFor(setup, (text) => text.includes("Example smoke PR"));
				// loading:true is emitted before any gh call of this cycle and
				// loading:false only in the finally after the pr publish, so once the
				// detail call has started, "Refreshing" disappearing proves the
				// refresh published. Flush first so the loading:true frame is rendered
				// (the predicate is also true on the stale pre-refresh frame).
				// Frozen asserts below run after this point.
				await setup.flush();
				await pollFor(setup, (text) => !text.includes("Refreshing"), {
					label: "refresh finished publishing (loading cleared)",
				});
				await dialogSetup.flush();
				const frozen = await capture(dialogSetup);
				assert.ok(
					frozen.includes("Step failed: Run checks"),
					"open dialog keeps its snapshot step",
				);
				assert.ok(!frozen.includes("Changed step"), "refresh must not rewrite open detail");
				// Publish is proven above (loading cleared), so reopening now captures
				// the refreshed snapshot, not the old one.
				const againAt = findTextExact(setup.captureSpans(), "✗ 2");
				assert.ok(againAt, "failed count must be visible after refresh");
				await setup.mockMouse.click(againAt.x, againAt.y, 0);
				await setup.flush();
				const reopened = await renderDialog(setup.__harness);
				try {
					const frame = await pollFor(reopened, (text) => text.includes("Changed step"));
					assert.ok(
						frame.includes("Step failed: Changed step"),
						"next preview shows refreshed detail",
					);
				} finally {
					await reopened.dispose();
				}
			} finally {
				await dialogSetup.dispose();
			}
		},
	);
});
