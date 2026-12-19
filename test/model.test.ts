import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ageOf,
	checksLineOf,
	clean,
	copyToClipboard,
	countsQuery,
	createMonitor,
	detectRepo,
	detectTrackedRepository,
	type Execute,
	errorKind,
	fetchActivePR,
	fetchCounts,
	lifecycleOf,
	MERGE_TONE,
	type MergeLine,
	mergeLineOf,
	type Monitor,
	openBrowser,
	parseCounts,
	parseGitHubRemoteRepo,
	parsePRList,
	parsePRView,
	type RunOptions,
	run,
	type Snapshot,
	splitPRUrl,
	summarize,
	summarizeChecks,
	summarizeReview,
	type Tone,
} from "../model.ts";

test("run resolves with stdout", async () => {
	const out = await run(process.execPath, ["-e", "process.stdout.write('hi')"], {
		cwd: process.cwd(),
		signal: new AbortController().signal,
	});
	assert.equal(out, "hi");
});

test("run scrubs repository-selecting env vars", async () => {
	process.env.GH_REPO = "owner/repo";
	try {
		const out = await run(
			process.execPath,
			["-e", "process.stdout.write(process.env.GH_REPO ?? 'unset')"],
			{
				cwd: process.cwd(),
				signal: new AbortController().signal,
			},
		);
		assert.equal(out, "unset");
	} finally {
		delete process.env.GH_REPO;
	}
});

test("run allows a larger output buffer when requested", async () => {
	const bytes = 3 * 1024 * 1024;
	const out = await run(process.execPath, ["-e", `process.stdout.write("x".repeat(${bytes}))`], {
		cwd: process.cwd(),
		signal: new AbortController().signal,
		maxBuffer: 4 * 1024 * 1024,
	});
	assert.equal(out.length, bytes);
});

test("run rejects on timeout", async () => {
	await assert.rejects(
		run(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], {
			cwd: process.cwd(),
			signal: new AbortController().signal,
			timeoutMs: 100,
		}),
	);
});

test("run rejects on missing binary", async () => {
	await assert.rejects(
		run("pr-sidebar-definitely-missing-binary", [], {
			cwd: process.cwd(),
			signal: new AbortController().signal,
		}),
	);
});

const prViewBase = {
	number: 42,
	url: "https://github.com/owner/repo/pull/42",
	title: "Example",
	state: "OPEN",
	isDraft: false,
	headRefName: "feature",
	baseRefName: "main",
	additions: 20,
	deletions: 3,
	changedFiles: 2,
	updatedAt: "2026-09-10T12:00:00Z",
	mergeStateStatus: "CLEAN",
	mergeable: "MERGEABLE",
	reviewDecision: "APPROVED",
	statusCheckRollup: [],
	isCrossRepository: false,
	headRepository: { nameWithOwner: "owner/repo" },
};

test("parsePRView accepts a valid payload and normalizes lenient fields", () => {
	const pr = parsePRView(JSON.stringify({ ...prViewBase, reviewDecision: null }));
	assert.equal(pr.number, 42);
	assert.equal(pr.state, "OPEN");
	assert.equal(pr.reviewDecision, "");
	assert.deepEqual(pr.statusCheckRollup, []);
	const unknownEnums = parsePRView(
		JSON.stringify({
			...prViewBase,
			reviewDecision: "COMMENTED",
			mergeStateStatus: "SOME_NEW_STATUS",
			mergeable: "MAYBE",
		}),
	);
	assert.equal(unknownEnums.reviewDecision, "");
	assert.equal(unknownEnums.mergeStateStatus, "UNKNOWN");
	assert.equal(unknownEnums.mergeable, "UNKNOWN");
});

test("parsePRView rejects malformed payloads", () => {
	assert.throws(() => parsePRView("not json"));
	assert.throws(() => parsePRView(JSON.stringify(null)));
	assert.throws(() => parsePRView(JSON.stringify({ ...prViewBase, number: 0 })));
	assert.throws(() => parsePRView(JSON.stringify({ ...prViewBase, state: "DRAFT" })));
	assert.throws(() => parsePRView(JSON.stringify({ ...prViewBase, isDraft: "no" })));
	assert.throws(() => parsePRView(JSON.stringify({ ...prViewBase, additions: -1 })));
	assert.throws(() => parsePRView(JSON.stringify({ ...prViewBase, statusCheckRollup: null })));
	assert.throws(() =>
		parsePRView(
			JSON.stringify({
				...prViewBase,
				url: "https://github.com/owner/repo/pull/43",
			}),
		),
	);
});

test("parsePRList accepts only open PRs from the current repository and branch", () => {
	assert.equal(parsePRList("[]", "feature"), null);
	const draft = parsePRList(JSON.stringify([{ ...prViewBase, isDraft: true }]), "feature");
	assert.equal(draft?.isDraft, true);
	assert.equal(draft?.state, "OPEN");
	const entries = [
		{ ...prViewBase, number: 1, url: "https://github.com/owner/repo/pull/1", state: "MERGED" },
		{ ...prViewBase, number: 2, url: "https://github.com/owner/repo/pull/2", state: "CLOSED" },
		{ ...prViewBase, number: 3, url: "https://github.com/owner/repo/pull/3", headRefName: "other" },
		{
			...prViewBase,
			number: 4,
			url: "https://github.com/owner/repo/pull/4",
			isCrossRepository: true,
			headRepository: { nameWithOwner: "fork/repo" },
		},
		{
			...prViewBase,
			number: 5,
			url: "https://github.com/owner/repo/pull/5",
			isCrossRepository: true,
			headRepository: { nameWithOwner: "other/repo" },
		},
		{
			...prViewBase,
			number: 6,
			url: "https://github.com/owner/repo/pull/6",
			isCrossRepository: false,
			headRepository: { nameWithOwner: "owner/repo" },
		},
	];
	assert.equal(parsePRList(JSON.stringify(entries), "feature")?.number, 6);
	const forkEntry = entries[3];
	assert.ok(forkEntry);
	assert.equal(parsePRList(JSON.stringify([forkEntry]), "feature"), null);
	assert.equal(
		parsePRList(JSON.stringify([forkEntry]), "feature", {
			status: "resolved",
			repository: "github.com/fork/repo",
		})?.number,
		4,
	);
	assert.equal(
		parsePRList(JSON.stringify([forkEntry]), "feature", {
			status: "resolved",
			repository: "github.com/FORK/REPO",
		})?.number,
		4,
	);
	assert.equal(
		parsePRList(JSON.stringify([forkEntry]), "feature", {
			status: "resolved",
			repository: "github.com/other/repo",
		}),
		null,
	);
	assert.equal(
		parsePRList(JSON.stringify([forkEntry]), "feature", {
			status: "resolved",
			repository: "gitlab.com/fork/repo",
		}),
		null,
		"tracking remote host must match the pull request host",
	);
	assert.equal(
		parsePRList(JSON.stringify([forkEntry]), "feature", { status: "unresolved" }),
		null,
		"configured but unresolved tracking remote must reject",
	);
	const sameRepoEntry = {
		...prViewBase,
		number: 7,
		url: "https://github.com/owner/repo/pull/7",
		isCrossRepository: false,
		headRepository: { nameWithOwner: "owner/repo" },
	};
	assert.equal(
		parsePRList(JSON.stringify([sameRepoEntry]), "feature", {
			status: "resolved",
			repository: "gitlab.com/owner/repo",
		}),
		null,
		"same-repository PR must not match a different host",
	);
	assert.equal(
		parsePRList(JSON.stringify([{ ...prViewBase, isCrossRepository: true }]), "feature", {
			status: "resolved",
			repository: "github.com/owner/repo",
		}),
		null,
		"mismatched cross-repository flag must not match",
	);
});

test("parsePRList rejects malformed responses", () => {
	assert.throws(() => parsePRList("not json", "feature"));
	assert.throws(() => parsePRList(JSON.stringify({}), "feature"));
	assert.throws(() =>
		parsePRList(
			JSON.stringify([
				{
					...prViewBase,
					number: 0,
				},
			]),
			"feature",
		),
	);
});

test("splitPRUrl rejects non-PR URLs", () => {
	assert.throws(() => splitPRUrl("javascript:alert(1)"));
	assert.throws(() => splitPRUrl("https://user:pass@github.com/owner/repo/pull/1"));
	assert.throws(() => splitPRUrl("https://github.com/owner/repo/issues/1"));
	assert.throws(() => splitPRUrl("https://github.com/owner/repo/pull/abc"));
	assert.deepEqual(splitPRUrl("https://github.com/owner/repo/pull/42"), {
		owner: "owner",
		repo: "repo",
		number: 42,
	});
});

test("clean strips controls and collapses whitespace", () => {
	assert.equal(clean("a\nb\tc"), "a b c");
	assert.equal(clean("a‮b"), "a b");
	assert.equal(clean(undefined), "");
});

test("parseCounts sums totals and counts unresolved threads", () => {
	const counts = parseCounts(
		JSON.stringify({
			data: {
				repository: {
					pullRequest: {
						comments: { totalCount: 2 },
						reviews: { totalCount: 3 },
						reviewThreads: {
							totalCount: 4,
							nodes: [{ isResolved: false }, { isResolved: true }, { isResolved: false }, {}],
						},
					},
				},
			},
		}),
	);
	assert.deepEqual(counts, { unresolvedThreads: 2, totalComments: 9 });
});

test("parseCounts rejects malformed payloads", () => {
	assert.throws(() => parseCounts("not json"));
	assert.throws(() => parseCounts(JSON.stringify({})));
	assert.throws(() => parseCounts(JSON.stringify({ data: { repository: { pullRequest: null } } })));
	assert.throws(() =>
		parseCounts(
			JSON.stringify({
				data: {
					repository: {
						pullRequest: {
							comments: { totalCount: -1 },
							reviews: { totalCount: 0 },
							reviewThreads: { totalCount: 0, nodes: [] },
						},
					},
				},
			}),
		),
	);
});

test("countsQuery validates the PR number", () => {
	assert.throws(() => countsQuery({ owner: "o", repo: "r", number: 0 }));
	const query = countsQuery({ owner: "o", repo: "r", number: 42 });
	assert.match(query, /pullRequest\(number: 42\)/);
});

test("fetch helpers use the locked argv shapes", async () => {
	const calls: { file: string; args: string[] }[] = [];
	const options: (RunOptions | undefined)[] = [];
	const execute: Execute = async (file, args, opts) => {
		calls.push({ file, args });
		options.push(opts);
		return "{}";
	};
	const signal = new AbortController().signal;
	await fetchActivePR("/repo", "feature", signal, execute);
	await fetchCounts({ owner: "o", repo: "r", number: 7 }, "/repo", signal, execute);
	assert.equal(calls.length, 2);
	const prList = calls[0];
	const counts = calls[1];
	assert.ok(prList && counts);
	assert.deepEqual(prList, {
		file: "gh",
		args: [
			"pr",
			"list",
			"--state",
			"open",
			"--head",
			"feature",
			"--limit",
			"1000",
			"--json",
			prList.args[9],
		],
	});
	const fields = prList.args[9];
	assert.ok(fields);
	assert.ok((options[0]?.maxBuffer ?? 0) >= 32 * 1024 * 1024);
	assert.ok(fields.includes("statusCheckRollup"));
	assert.ok(fields.includes("isCrossRepository"));
	assert.ok(fields.includes("headRepository"));
	assert.ok(!prList.args.includes("view"), "must not resolve historical PRs with pr view");
	assert.equal(counts.file, "gh");
	assert.ok(counts.args.includes("graphql"));
	const query = counts.args[counts.args.length - 1];
	assert.ok(query);
	assert.match(query, /^query=query \{\s*repository\(owner: "o", name: "r"\)/);
});

test("detectRepo resolves this repository and rejects non-repositories", async () => {
	const signal = new AbortController().signal;
	const here = await detectRepo(process.cwd(), signal);
	assert.ok(here?.root);
	assert.ok(here?.branch);
	const missing = await detectRepo("/tmp", signal);
	assert.equal(missing, null);
});

test("parseGitHubRemoteRepo parses common remote URL shapes with host identity", () => {
	const cases: [string, string | null][] = [
		["https://github.com/owner/repo.git", "github.com/owner/repo"],
		["https://github.com/owner/repo", "github.com/owner/repo"],
		["git@github.com:owner/repo.git", "github.com/owner/repo"],
		["ssh://git@github.com/owner/repo.git", "github.com/owner/repo"],
		["ssh://git@github.com:22/owner/repo.git", "github.com/owner/repo"],
		["git+ssh://git@github.com/owner/repo.git", "github.com/owner/repo"],
		["https://gitlab.com/owner/repo.git", "gitlab.com/owner/repo"],
		["git@gitlab.com:owner/repo.git", "gitlab.com/owner/repo"],
		["/local/path/repo", null],
		["not a url", null],
		["https://github.com/owner/repo/extra", null],
		["", null],
	];
	for (const [input, expected] of cases) {
		assert.equal(parseGitHubRemoteRepo(input), expected, input);
	}
});

test("detectTrackedRepository resolves the branch tracking remote repository", async () => {
	const signal = new AbortController().signal;
	const config = [
		"branch.feature.remote upstream",
		"branch.other.remote origin",
		"remote.origin.url https://github.com/fork/repo.git",
		"remote.upstream.url git@github.com:owner/repo.git",
	].join("\n");
	const remoteUrls: Record<string, string> = {
		origin: "https://github.com/fork/repo.git",
		upstream: "git@github.com:owner/repo.git",
	};
	const execute: Execute = async (file, args) => {
		assert.equal(file, "git");
		if (args[0] === "config") {
			assert.deepEqual(args.slice(0, 2), ["config", "--get-regexp"]);
			return config;
		}
		assert.deepEqual(args.slice(0, 2), ["remote", "get-url"]);
		const name = args[2];
		const url = name ? remoteUrls[name] : undefined;
		if (!url) {
			throw Object.assign(new Error(`No such remote '${name}'`), { code: 2 });
		}
		return `${url}\n`;
	};
	assert.deepEqual(await detectTrackedRepository("/repo", "feature", signal, execute), {
		status: "resolved",
		repository: "github.com/owner/repo",
	});
	assert.deepEqual(await detectTrackedRepository("/repo", "other", signal, execute), {
		status: "resolved",
		repository: "github.com/fork/repo",
	});
	assert.deepEqual(await detectTrackedRepository("/repo", "missing", signal, execute), {
		status: "none",
	});
	assert.deepEqual(
		await detectTrackedRepository("/repo", "feature", signal, (async () => {
			throw Object.assign(new Error("no matching config"), { code: 1 });
		}) as Execute),
		{ status: "none" },
	);
	await assert.rejects(
		detectTrackedRepository("/repo", "feature", signal, (async () => {
			throw Object.assign(new Error("timed out"), { killed: true });
		}) as Execute),
		/timed out/,
	);
	const getUrlFailure: Execute = async (_file, args) => {
		if (args[0] === "config") {
			return config;
		}
		throw Object.assign(new Error("timed out"), { killed: true });
	};
	await assert.rejects(
		detectTrackedRepository("/repo", "feature", signal, getUrlFailure),
		/timed out/,
	);
	const localTracking =
		"branch.feature.remote .\nremote.origin.url https://github.com/fork/repo.git";
	assert.deepEqual(
		await detectTrackedRepository("/repo", "feature", signal, async () => localTracking),
		{ status: "none" },
	);
	const urlTracking = [
		"branch.feature.remote git@github.com:fork/repo.git",
		"remote.origin.url https://github.com/owner/repo.git",
	].join("\n");
	assert.deepEqual(
		await detectTrackedRepository("/repo", "feature", signal, async () => urlTracking),
		{ status: "resolved", repository: "github.com/fork/repo" },
	);
	const unknownRemote = "branch.feature.remote missing";
	assert.deepEqual(
		await detectTrackedRepository("/repo", "feature", signal, async () => unknownRemote),
		{ status: "unresolved" },
	);
	const localRemote = "branch.feature.remote origin\nremote.origin.url /local/repo";
	const localExecute: Execute = async (_file, args) =>
		args[0] === "config" ? localRemote : "/local/repo\n";
	assert.deepEqual(await detectTrackedRepository("/repo", "feature", signal, localExecute), {
		status: "unresolved",
	});
});

test("detectTrackedRepository resolves named remotes through git remote get-url", async () => {
	const signal = new AbortController().signal;
	const calls: string[][] = [];
	const execute: Execute = async (_file, args) => {
		calls.push(args);
		if (args[0] === "config") {
			return ["branch.feature.remote fork", "remote.fork.url fork:repo.git"].join("\n");
		}
		return "https://github.com/fork/repo.git\n";
	};
	assert.deepEqual(await detectTrackedRepository("/repo", "feature", signal, execute), {
		status: "resolved",
		repository: "github.com/fork/repo",
	});
	assert.deepEqual(calls, [
		["config", "--get-regexp", "^(branch\\..*\\.remote|remote\\..*\\.url)$"],
		["remote", "get-url", "fork"],
	]);
});

test("errorKind classifies lookup failures", () => {
	assert.equal(errorKind({ stderr: "no pull requests found for branch" }), "absent");
	assert.equal(
		errorKind({ stderr: "none of the git remotes is a GitHub remote" }),
		"no-github-remote",
	);
	assert.equal(
		errorKind({
			stderr: "none of the git remotes configured for this repository point to a known GitHub host",
		}),
		"no-github-remote",
	);
	assert.equal(errorKind({ stderr: "no GitHub remotes found" }), "no-github-remote");
	assert.equal(errorKind({ code: "ENOENT" }), "cli-missing");
	assert.equal(errorKind({ stderr: "HTTP 401 Bad credentials" }), "auth");
	assert.equal(errorKind({ stderr: "API rate limit exceeded" }), "rate-limit");
	assert.equal(errorKind(new Error("boom")), "refresh-failed");
});

const summaryBase = {
	number: 1,
	url: "https://github.com/owner/repo/pull/1",
	title: "T",
	state: "OPEN",
	isDraft: false,
	headRefName: "f",
	baseRefName: "main",
	additions: 1,
	deletions: 0,
	changedFiles: 1,
	updatedAt: "2026-09-10T12:00:00Z",
	mergeStateStatus: "CLEAN",
	mergeable: "MERGEABLE",
	reviewDecision: "APPROVED",
	statusCheckRollup: [],
	unresolvedThreads: 0,
	totalComments: 0,
} as const;

function summaryPR(patch: Record<string, unknown>) {
	return { ...summaryBase, ...patch } as unknown as Parameters<typeof summarize>[0];
}

test("summarizers map lifecycle and review decisions", () => {
	assert.equal(lifecycleOf(summaryPR({ state: "MERGED" })), "Merged");
	assert.equal(lifecycleOf(summaryPR({ state: "CLOSED" })), "Closed");
	assert.equal(lifecycleOf(summaryPR({ isDraft: true })), "Draft");
	assert.equal(lifecycleOf(summaryPR({})), "Open");
	assert.equal(summarizeReview.APPROVED, "Approved");
	assert.equal(summarizeReview.CHANGES_REQUESTED, "Changes requested");
	assert.equal(summarizeReview.REVIEW_REQUIRED, "Review required");
	assert.equal(summarizeReview[""], "No review decision");
});

test("MERGE_TONE assigns a tone to every merge line", () => {
	assert.deepEqual(MERGE_TONE, {
		Merged: "success",
		"Closed without merging": "muted",
		"Blocked: draft": "warning",
		"Blocked: merge conflicts": "warning",
		"Changes requested": "warning",
		"Blocked by repository rules": "warning",
		"Behind base branch": "warning",
		"Checks not passing": "warning",
		"Merge hooks must pass": "warning",
		"Awaiting required review": "warning",
		"Ready to merge": "success",
		"Merge status unknown": "muted",
	} satisfies Record<MergeLine, Tone>);
});

test("mergeLineOf follows combined state, not conflicts alone", () => {
	const cases: [Record<string, unknown>, string][] = [
		[{}, "Ready to merge"],
		[{ isDraft: true }, "Blocked: draft"],
		[{ mergeStateStatus: "DRAFT" }, "Blocked: draft"],
		[{ mergeable: "CONFLICTING" }, "Blocked: merge conflicts"],
		[{ mergeStateStatus: "DIRTY" }, "Blocked: merge conflicts"],
		[{ reviewDecision: "CHANGES_REQUESTED" }, "Changes requested"],
		[{ mergeStateStatus: "BLOCKED" }, "Blocked by repository rules"],
		[{ mergeStateStatus: "BEHIND" }, "Behind base branch"],
		[{ mergeStateStatus: "UNSTABLE" }, "Checks not passing"],
		[{ mergeStateStatus: "HAS_HOOKS" }, "Merge hooks must pass"],
		[{ reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "CLEAN" }, "Awaiting required review"],
		[{ mergeStateStatus: "UNKNOWN" }, "Merge status unknown"],
		[{ mergeable: "UNKNOWN" }, "Merge status unknown"],
		[{ state: "MERGED" }, "Merged"],
		[{ state: "CLOSED" }, "Closed without merging"],
	];
	for (const [patch, expected] of cases) {
		assert.equal(mergeLineOf(summaryPR(patch)), expected, JSON.stringify(patch));
	}
});

test("summarizeChecks aggregates without inventing results", () => {
	assert.deepEqual(summarizeChecks([]), {
		passed: 0,
		failed: 0,
		pending: 0,
		skipped: 0,
	});
	const counts = summarizeChecks([
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SKIPPED" },
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "NEUTRAL" },
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" },
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "CANCELLED" },
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "TIMED_OUT" },
		{
			__typename: "CheckRun",
			status: "COMPLETED",
			conclusion: "ACTION_REQUIRED",
		},
		{
			__typename: "CheckRun",
			status: "COMPLETED",
			conclusion: "STARTUP_FAILURE",
		},
		{ __typename: "CheckRun", status: "COMPLETED", conclusion: "STALE" },
		{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" },
		{
			__typename: "CheckRun",
			status: "COMPLETED",
			conclusion: "WEIRD_NEW_STATE",
		},
		{ __typename: "StatusContext", state: "SUCCESS" },
		{ __typename: "StatusContext", state: "FAILURE" },
		{ __typename: "StatusContext", state: "ERROR" },
		{ __typename: "StatusContext", state: "EXPECTED" },
		{ __typename: "StatusContext", state: "SKIPPED" },
	]);
	assert.deepEqual(counts, { passed: 2, failed: 8, pending: 3, skipped: 3 });
});

test("checksLineOf summarizes the check counts", () => {
	assert.equal(
		checksLineOf({ passed: 0, failed: 0, pending: 0, skipped: 0 }),
		"No checks reported",
	);
	assert.equal(
		checksLineOf({ passed: 1, failed: 1, pending: 0, skipped: 0 }),
		"Checks: 1 passed / 1 failed / 0 pending",
	);
	assert.equal(
		checksLineOf({ passed: 2, failed: 0, pending: 1, skipped: 3 }),
		"Checks: 2 passed / 0 failed / 1 pending / 3 skipped",
	);
});

test("summarize composes the card lines", () => {
	const summary = summarize(summaryPR({}));
	assert.deepEqual(summary, {
		lifecycle: "Open",
		review: "Approved",
		checks: { passed: 0, failed: 0, pending: 0, skipped: 0 },
		merge: "Ready to merge",
	});
});

test("ageOf formats relative ages", () => {
	const now = Date.parse("2026-09-10T13:00:00Z");
	assert.equal(ageOf("2026-09-10T12:59:30Z", now), "just now");
	assert.equal(ageOf("2026-09-10T12:00:00Z", now), "1h ago");
	assert.equal(ageOf("2026-09-09T13:00:00Z", now), "1d ago");
	assert.equal(ageOf(undefined, now), "unknown");
	assert.equal(ageOf("not a date", now), "unknown");
});

const monitorBase = {
	number: 42,
	url: "https://github.com/owner/repo/pull/42",
	title: "Example",
	state: "OPEN",
	isDraft: false,
	headRefName: "feature",
	baseRefName: "main",
	additions: 20,
	deletions: 3,
	changedFiles: 2,
	updatedAt: "2026-09-10T12:00:00Z",
	mergeStateStatus: "CLEAN",
	mergeable: "MERGEABLE",
	reviewDecision: "",
	statusCheckRollup: [],
	isCrossRepository: false,
	headRepository: { nameWithOwner: "owner/repo" },
};

function monitorList(entries: unknown[] = [monitorBase]) {
	return JSON.stringify(entries);
}

function monitorCounts() {
	return JSON.stringify({
		data: {
			repository: {
				pullRequest: {
					comments: { totalCount: 1 },
					reviews: { totalCount: 2 },
					reviewThreads: { totalCount: 1, nodes: [{ isResolved: false }] },
				},
			},
		},
	});
}

type MonitorHarness = {
	monitor: Monitor;
	states: Snapshot[];
	ghCalls: number;
	setBranch: (branch: string) => void;
	setFailure: (failure: unknown) => void;
	setList: (entries: unknown[]) => void;
	setTrackedRepo: (repo: string | null) => void;
	setClock: (value: number) => void;
	flush: () => Promise<void>;
};

function setupMonitor(): MonitorHarness {
	let clock = 100_000;
	let branch = "feature";
	let failure: unknown;
	let list: unknown[] = [monitorBase];
	let trackedRepo: string | null = null;
	let ghCalls = 0;
	const states: Snapshot[] = [];
	const pending: {
		resolve: (value: string) => void;
		reject: (reason: unknown) => void;
	}[] = [];
	const monitor = createMonitor({
		directory: () => "/repo",
		publish: (value) => {
			states.push(value);
		},
		now: () => clock,
		execute: (async (file: string, args: string[]) => {
			if (file === "git") {
				if (args[0] === "config") {
					return trackedRepo
						? `branch.${branch}.remote origin\nremote.origin.url https://github.com/${trackedRepo}.git\n`
						: "";
				}
				if (args[0] === "remote" && args[1] === "get-url") {
					return `https://github.com/${trackedRepo}.git\n`;
				}
				return "/repo\nfeature\n".replace("feature", branch);
			}
			ghCalls++;
			if (failure) {
				throw failure;
			}
			if (args.includes("graphql")) {
				return monitorCounts();
			}
			if (pending.length > 0) {
				return new Promise<string>((resolve, reject) => {
					pending.push({ resolve, reject });
				});
			}
			return JSON.stringify(list);
		}) as Execute,
	});
	const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
	return {
		monitor,
		states,
		get ghCalls() {
			return ghCalls;
		},
		setBranch: (value: string) => {
			branch = value;
		},
		setFailure: (value: unknown) => {
			failure = value;
		},
		setList: (value: unknown[]) => {
			list = value;
		},
		setTrackedRepo: (value: string | null) => {
			trackedRepo = value;
		},
		setClock: (value: number) => {
			clock = value;
		},
		flush,
	};
}

const state = (harness: MonitorHarness): Snapshot => {
	const last = harness.states[harness.states.length - 1];
	assert.ok(last);
	return last;
};

test("monitor throttles GitHub, bypasses on force and activity", async () => {
	const harness = setupMonitor();
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.ghCalls, 2);
	assert.equal(state(harness).pr?.number, 42);
	harness.monitor.tick();
	await harness.flush();
	assert.equal(harness.ghCalls, 2);
	harness.setClock(100_000 + 10_000);
	harness.monitor.tick(false, true);
	await harness.flush();
	await harness.flush();
	assert.equal(harness.ghCalls, 4);
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	assert.equal(harness.ghCalls, 6);
	harness.monitor.stop();
});

test("monitor retains stale data on errors and clears on a successful empty result", async () => {
	const harness = setupMonitor();
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	assert.equal(state(harness).pr?.number, 42);
	harness.setFailure(new Error("network down"));
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	assert.equal(state(harness).pr?.number, 42);
	assert.equal(state(harness).error, "PR refresh failed");
	harness.setFailure(undefined);
	harness.setList([]);
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	assert.equal(state(harness).pr, null);
	assert.equal(state(harness).error, "");
	assert.ok(state(harness).fetchedAt > 0);
	harness.monitor.stop();
});

test("monitor excludes historical, mismatched, and fork-origin PRs without counts calls", async () => {
	const excluded = [
		[{ ...monitorBase, state: "MERGED" }],
		[{ ...monitorBase, state: "CLOSED" }],
		[{ ...monitorBase, headRefName: "other" }],
		[{ ...monitorBase, isCrossRepository: true }],
		[{ ...monitorBase, headRepository: { nameWithOwner: "fork/repo" } }],
	];
	for (const list of excluded) {
		const harness = setupMonitor();
		harness.setList(list);
		harness.monitor.tick();
		await harness.flush();
		await harness.flush();
		assert.equal(state(harness).pr, null);
		assert.equal(state(harness).error, "");
		assert.ok(state(harness).fetchedAt > 0, "successful empty lookup must still be recorded");
		assert.equal(harness.ghCalls, 1, "must not fetch counts for an excluded PR");
		harness.monitor.stop();
	}
});

test("monitor displays fork-origin active PR when branch tracks that fork remote", async () => {
	const harness = setupMonitor();
	harness.setTrackedRepo("fork/repo");
	harness.setList([
		{
			...monitorBase,
			isCrossRepository: true,
			headRepository: { nameWithOwner: "fork/repo" },
		},
	]);
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	assert.equal(state(harness).pr?.number, 42);
	assert.equal(state(harness).error, "");
	assert.equal(harness.ghCalls, 2, "approved fork PR still fetches its counts");
	harness.monitor.stop();
});

test("monitor excludes fork-origin PR when branch tracks a different remote", async () => {
	const harness = setupMonitor();
	harness.setTrackedRepo("owner/repo");
	harness.setList([
		{
			...monitorBase,
			isCrossRepository: true,
			headRepository: { nameWithOwner: "fork/repo" },
		},
	]);
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	assert.equal(state(harness).pr, null);
	assert.equal(state(harness).error, "");
	assert.ok(state(harness).fetchedAt > 0);
	assert.equal(harness.ghCalls, 1, "must not fetch counts for an unrelated fork PR");
	harness.monitor.stop();
});

test("monitor clears an active PR after merge or close and refresh cannot restore it", async () => {
	for (const terminal of ["MERGED", "CLOSED"]) {
		const harness = setupMonitor();
		harness.monitor.tick();
		await harness.flush();
		await harness.flush();
		assert.equal(state(harness).pr?.number, 42);
		const afterMerge = [{ ...monitorBase, state: terminal }];
		harness.setList(afterMerge);
		harness.monitor.tick(true);
		await harness.flush();
		await harness.flush();
		assert.equal(state(harness).pr, null);
		assert.equal(state(harness).error, "");
		const callsAfterClear = harness.ghCalls;
		harness.monitor.tick(true);
		await harness.flush();
		await harness.flush();
		assert.equal(state(harness).pr, null, "manual refresh must not restore a historical PR");
		assert.equal(harness.ghCalls, callsAfterClear + 1, "excluded PRs must not add counts calls");
		harness.monitor.stop();
	}
});

test("monitor clears previously displayed PR immediately on branch or worktree change", async () => {
	for (const change of ["branch", "worktree"]) {
		let cwd = "/repo-a";
		let root = "/repo-a";
		let branch = "feature";
		let holdNext = false;
		const states: Snapshot[] = [];
		const waiting: { resolve: (value: string) => void }[] = [];
		const monitor = createMonitor({
			directory: () => cwd,
			publish: (value) => {
				states.push(value);
			},
			execute: (async (file: string, args: string[]) => {
				if (file === "git") {
					return `${root}\n${branch}\n`;
				}
				if (args.includes("graphql")) {
					return monitorCounts();
				}
				if (holdNext) {
					return new Promise<string>((resolve) => {
						waiting.push({ resolve });
					});
				}
				return monitorList();
			}) as Execute,
		});
		const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
		monitor.tick();
		await flush();
		await flush();
		const shown = states[states.length - 1];
		assert.equal(shown?.pr?.number, 42);
		holdNext = true;
		if (change === "branch") {
			branch = "next";
		} else {
			cwd = "/repo-b";
			root = "/repo-b";
		}
		monitor.tick();
		await flush();
		await flush();
		const cleared = states[states.length - 1];
		assert.equal(cleared?.pr, null, `${change} change must clear the old PR immediately`);
		assert.equal(cleared?.fetchedAt, 0);
		assert.equal(cleared?.branch, change === "branch" ? "next" : "feature");
		monitor.stop();
	}
});

test("monitor maps error kinds to display strings", async () => {
	const harness = setupMonitor();
	for (const [failure, expected] of [
		[{ code: "ENOENT" }, "GitHub CLI unavailable"],
		[{ stderr: "HTTP 401 Bad credentials" }, "GitHub authentication required"],
		[{ stderr: "API rate limit exceeded" }, "GitHub rate limit reached"],
		[
			{
				stderr:
					"none of the git remotes configured for this repository point to a known GitHub host",
			},
			"No GitHub remote configured",
		],
	] as const) {
		harness.setFailure(failure);
		harness.monitor.tick(true);
		await harness.flush();
		await harness.flush();
		assert.equal(state(harness).error, expected);
	}
	harness.monitor.stop();
});

test("monitor hides mismatched heads and detached HEAD without GitHub calls", async () => {
	const harness = setupMonitor();
	harness.setBranch("other");
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	// PR head (feature) does not match the local branch (other): hidden, no error.
	assert.equal(state(harness).pr, null);
	assert.equal(state(harness).error, "");
	const before = harness.ghCalls;
	harness.setBranch("HEAD");
	harness.monitor.tick();
	await harness.flush();
	assert.equal(state(harness).pr, null);
	assert.equal(harness.ghCalls, before);
	harness.monitor.stop();
});

test("monitor discards in-flight responses on branch change and stop", async () => {
	for (const stop of [false, true]) {
		let cwd = "/repo-a";
		let branch = "feature";
		const states: Snapshot[] = [];
		const waiting: { resolve: (value: string) => void }[] = [];
		const monitor = createMonitor({
			directory: () => cwd,
			publish: (value) => {
				states.push(value);
			},
			execute: (async (file: string, args: string[], { cwd }: RunOptions) => {
				if (args.includes("graphql")) {
					return monitorCounts();
				}
				if (file === "git") {
					return `${cwd}\n${branch}\n`;
				}
				return new Promise<string>((resolve) => {
					waiting.push({ resolve });
				});
			}) as Execute,
		});
		monitor.tick();
		await new Promise<void>((resolve) => setImmediate(resolve));
		if (stop) {
			monitor.stop();
		} else {
			branch = "next";
			cwd = "/repo-b";
			monitor.tick();
		}
		const pendingRequest = waiting[0];
		assert.ok(pendingRequest);
		pendingRequest.resolve(monitorList());
		await new Promise<void>((resolve) => setImmediate(resolve));
		await new Promise<void>((resolve) => setImmediate(resolve));
		const last = states[states.length - 1];
		assert.ok(last);
		assert.equal(last.pr, null);
		monitor.stop();
	}
});

test("non-repositories publish no PR and query no GitHub", async () => {
	const states: Snapshot[] = [];
	const files: string[] = [];
	const monitor = createMonitor({
		directory: () => "/tmp",
		publish: (value) => {
			states.push(value);
		},
		execute: (async (file: string) => {
			files.push(file);
			throw new Error("not a repository");
		}) as Execute,
	});
	monitor.tick();
	await new Promise<void>((resolve) => setImmediate(resolve));
	assert.deepEqual(files, ["git"]);
	const last = states[states.length - 1];
	assert.ok(last);
	assert.equal(last.pr, null);
	monitor.stop();
});

test("openBrowser falls back instead of launching in SSH, headless, and unsupported sessions", async () => {
	const cases: [NodeJS.Platform, NodeJS.ProcessEnv, RegExp][] = [
		["darwin", { SSH_CONNECTION: "client server" }, /SSH session/],
		["linux", { SSH_CLIENT: "client", DISPLAY: ":0" }, /SSH session/],
		["darwin", { SSH_TTY: "/dev/pts/0" }, /SSH session/],
		["linux", {}, /No graphical display/],
		["win32", {}, /unavailable/],
	];
	for (const [platform, env, expected] of cases) {
		const message = await openBrowser(
			"https://github.com/o/r/pull/1",
			"/repo",
			new AbortController().signal,
			{
				platform,
				env,
				execute: async () => assert.fail("must not launch a browser"),
			},
		);
		assert.match(message ?? "", expected);
	}
});

test("openBrowser launches the platform launcher with the full URL", async () => {
	const cases: [NodeJS.Platform, NodeJS.ProcessEnv, string][] = [
		["darwin", {}, "open"],
		["linux", { DISPLAY: ":0" }, "xdg-open"],
		["linux", { WAYLAND_DISPLAY: "wayland-0" }, "xdg-open"],
	];
	for (const [platform, env, launcher] of cases) {
		const signal = new AbortController().signal;
		let calls = 0;
		const message = await openBrowser("https://github.com/o/r/pull/1", "/repo", signal, {
			platform,
			env,
			execute: async (...call) => {
				calls++;
				assert.deepEqual(call, [
					launcher,
					["https://github.com/o/r/pull/1"],
					{ cwd: "/repo", signal },
				]);
				return "";
			},
		});
		assert.equal(calls, 1);
		assert.equal(message, undefined);
	}
});

test("openBrowser reports launcher failures and stays silent after disposal", async () => {
	for (const failure of [{ code: "ENOENT" }, { code: 1 }, { killed: true }]) {
		const message = await openBrowser(
			"https://github.com/o/r/pull/1",
			"/repo",
			new AbortController().signal,
			{
				platform: "darwin",
				env: {},
				execute: async () => {
					throw failure;
				},
			},
		);
		assert.match(message ?? "", /Could not launch a browser.*URL below/);
	}
	const controller = new AbortController();
	assert.equal(
		await openBrowser("https://github.com/o/r/pull/1", "/repo", controller.signal, {
			platform: "darwin",
			env: {},
			execute: async () => {
				controller.abort();
				throw new Error("aborted");
			},
		}),
		undefined,
	);
	assert.equal(
		await openBrowser("https://github.com/o/r/pull/1", "/repo", controller.signal, {
			execute: async () => assert.fail("must not launch after disposal"),
		}),
		undefined,
	);
});

test("copyToClipboard uses the platform clipboard and reports failure", async () => {
	const cases: [NodeJS.Platform, NodeJS.ProcessEnv, string, string[]][] = [
		["darwin", {}, "pbcopy", []],
		["win32", {}, "clip", []],
		["linux", { WAYLAND_DISPLAY: "w" }, "wl-copy", []],
		["linux", { DISPLAY: ":0" }, "xclip", ["-selection", "clipboard"]],
	];
	for (const [platform, env, file, args] of cases) {
		const signal = new AbortController().signal;
		let seen = false;
		const ok = await copyToClipboard("https://github.com/o/r/pull/1", "/repo", signal, {
			platform,
			env,
			execute: async (f, a, { cwd, signal: sig, input }) => {
				seen = true;
				assert.equal(f, file);
				assert.deepEqual(a, args);
				assert.equal(cwd, "/repo");
				assert.equal(sig, signal);
				assert.equal(input, "https://github.com/o/r/pull/1");
				return "";
			},
		});
		assert.equal(seen, true);
		assert.equal(ok, true);
	}
	assert.equal(
		await copyToClipboard("x", "/repo", new AbortController().signal, {
			platform: "darwin",
			env: {},
			execute: async () => {
				throw new Error("no clipboard");
			},
		}),
		false,
	);
	const aborted = new AbortController();
	aborted.abort();
	assert.equal(
		await copyToClipboard("x", "/repo", aborted.signal, {
			execute: async () => assert.fail("must not run after disposal"),
		}),
		false,
	);
});

test("disposing the monitor stops all polling work", async () => {
	let clock = 100_000;
	let ghCalls = 0;
	const states: Snapshot[] = [];
	const monitor = createMonitor({
		directory: () => "/repo",
		publish: (value) => {
			states.push(value);
		},
		now: () => clock,
		execute: (async (file: string, args: string[]) => {
			if (file === "git") {
				return "/repo\nfeature\n";
			}
			ghCalls++;
			if (args.includes("graphql")) {
				return monitorCounts();
			}
			return monitorList();
		}) as Execute,
	});
	monitor.tick();
	await new Promise((resolve) => setImmediate(resolve));
	await new Promise((resolve) => setImmediate(resolve));
	const afterFirst = ghCalls;
	assert.ok(afterFirst > 0);
	monitor.stop();
	clock += 10 * 60 * 1000;
	monitor.tick(true);
	monitor.tick(true, true);
	await new Promise((resolve) => setImmediate(resolve));
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(ghCalls, afterFirst, "no work may run after stop()");
	assert.ok(states.length > 0);
});
