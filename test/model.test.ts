import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ageOf,
	checksLineOf,
	ciBarSegments,
	ciStateOf,
	clean,
	cleanBody,
	type CheckCounts,
	type CommentPreview,
	commentPreviewMarkdown,
	checkDurationOf,
	checkFailureGloss,
	attachCheckDetails,
	checkDetailsQuery,
	checkLinkOf,
	checkNameOf,
	checkOutcomeOf,
	checkStatusOf,
	checksByStatus,
	checksSignaturesForRuns,
	checksStateSignature,
	type CheckEntry,
	copyToClipboard,
	COMMENT_PAGE_SIZE,
	countsQuery,
	createMonitor,
	REVIEW_PAGE_SIZE,
	FAILED_NAMES_LIMIT,
	REVIEW_TONE,
	type ReviewDecision,
	detectRepo,
	detectTrackedRepository,
	type Execute,
	errorKind,
	fetchActivePR,
	fetchCheckDetails,
	fetchCounts,
	formatPreviewTimestamp,
	lifecycleOf,
	MERGE_TONE,
	type MergeLine,
	mergeLineOf,
	mergeActionState,
	type MergeGuard,
	mergePullRequest,
	mergeStateSignature,
	type Monitor,
	openBrowser,
	parseCheckDetails,
	parseCounts,
	parseGitHubRemoteRepo,
	parsePRList,
	parsePRView,
	RERUN_COOLDOWN_MS,
	rerunActionState,
	rerunFailedRuns,
	type RerunGuard,
	rerunRunIdsOf,
	type RunOptions,
	run,
	type Snapshot,
	splitPRUrl,
	summarize,
	THREAD_COMMENT_PAGE_SIZE,
	THREAD_PAGE_SIZE,
	summarizeChecks,
	summarizeReview,
	type Tone,
	unresolvedCountLabel,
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

test("parsePRView retains check link targets from the rollup payload", () => {
	const pr = parsePRView(
		JSON.stringify({
			...prViewBase,
			statusCheckRollup: [
				{
					__typename: "CheckRun",
					name: "build",
					status: "COMPLETED",
					conclusion: "SUCCESS",
					detailsUrl: "https://github.com/owner/repo/actions/runs/1/job/2",
				},
				{
					__typename: "StatusContext",
					context: "ci/external",
					state: "SUCCESS",
					targetUrl: "https://status.example.com/builds/9",
				},
				{ __typename: "CheckRun", name: "plain", status: "IN_PROGRESS" },
			],
		}),
	);
	assert.equal(
		pr.statusCheckRollup[0]?.detailsUrl,
		"https://github.com/owner/repo/actions/runs/1/job/2",
	);
	assert.equal(pr.statusCheckRollup[1]?.targetUrl, "https://status.example.com/builds/9");
	assert.equal(pr.statusCheckRollup[2]?.detailsUrl, undefined);
	assert.equal(pr.statusCheckRollup[2]?.targetUrl, undefined);
});

test("parsePRView retains check workflow and timing fields from the rollup payload", () => {
	const pr = parsePRView(
		JSON.stringify({
			...prViewBase,
			statusCheckRollup: [
				{
					__typename: "CheckRun",
					name: "check",
					workflowName: "CI",
					status: "COMPLETED",
					conclusion: "FAILURE",
					startedAt: "2026-09-10T12:00:00Z",
					completedAt: "2026-09-10T12:12:00Z",
					detailsUrl: "https://github.com/owner/repo/actions/runs/1/job/2",
				},
				{
					__typename: "StatusContext",
					context: "ci/external",
					state: "ERROR",
					targetUrl: "https://status.example.com/builds/9",
				},
				{ __typename: "CheckRun", name: "plain", status: "IN_PROGRESS" },
			],
		}),
	);
	assert.equal(pr.statusCheckRollup[0]?.workflowName, "CI");
	assert.equal(pr.statusCheckRollup[0]?.startedAt, "2026-09-10T12:00:00Z");
	assert.equal(pr.statusCheckRollup[0]?.completedAt, "2026-09-10T12:12:00Z");
	assert.equal(pr.statusCheckRollup[1]?.workflowName, undefined);
	assert.equal(pr.statusCheckRollup[1]?.startedAt, undefined);
	assert.equal(pr.statusCheckRollup[1]?.completedAt, undefined);
	assert.equal(pr.statusCheckRollup[2]?.workflowName, undefined);
	assert.equal(pr.statusCheckRollup[2]?.startedAt, undefined);
	assert.equal(pr.statusCheckRollup[2]?.completedAt, undefined);
});

test("checkFailureGloss names the reason, workflow, and duration for failed rows only", () => {
	const timed = { startedAt: "2026-09-10T12:00:00Z", completedAt: "2026-09-10T12:12:00Z" };
	const cases: Array<[Parameters<typeof checkFailureGloss>[0], string | undefined]> = [
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }, "failed"],
		[
			{
				__typename: "CheckRun",
				status: "COMPLETED",
				conclusion: "FAILURE",
				workflowName: "CI",
				...timed,
			},
			"CI · failed · 12m",
		],
		[
			{
				__typename: "CheckRun",
				status: "COMPLETED",
				conclusion: "FAILURE",
				workflowName: "  CI\n Actions ",
			},
			"CI Actions · failed",
		],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "CANCELLED" }, "cancelled"],
		[
			{
				__typename: "CheckRun",
				status: "COMPLETED",
				conclusion: "TIMED_OUT",
				startedAt: "2026-09-10T12:00:00Z",
				completedAt: "2026-09-10T13:02:00Z",
			},
			"timed out after 1h 2m",
		],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "TIMED_OUT" }, "timed out"],
		[
			{ __typename: "CheckRun", status: "COMPLETED", conclusion: "ACTION_REQUIRED" },
			"action required",
		],
		[
			{ __typename: "CheckRun", status: "COMPLETED", conclusion: "STARTUP_FAILURE" },
			"startup failure",
		],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "STALE" }, "stale"],
		[{ __typename: "StatusContext", state: "FAILURE" }, "failed"],
		[{ __typename: "StatusContext", state: "ERROR" }, "error"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "WEIRD_NEW_STATE" }, undefined],
		[{ __typename: "CheckRun", status: "COMPLETED" }, undefined],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }, undefined],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SKIPPED" }, undefined],
		[{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "FAILURE" }, undefined],
		[{ __typename: "StatusContext", state: "SUCCESS" }, undefined],
		[{ __typename: "StatusContext", state: "PENDING" }, undefined],
		[{ __typename: "StatusContext", state: "SKIPPED" }, undefined],
	];
	for (const [check, expected] of cases) {
		assert.equal(checkFailureGloss(check), expected, JSON.stringify(check));
	}
});

test("checkDurationOf formats floored durations and rejects invalid ranges", () => {
	const at = (startedAt: string, completedAt: string) => ({ startedAt, completedAt });
	assert.equal(checkDurationOf(at("2026-09-10T12:00:00Z", "2026-09-10T12:00:45Z")), "45s");
	assert.equal(checkDurationOf(at("2026-09-10T12:00:15Z", "2026-09-10T12:12:45Z")), "12m");
	assert.equal(checkDurationOf(at("2026-09-10T12:00:00Z", "2026-09-10T12:01:00Z")), "1m");
	assert.equal(checkDurationOf(at("2026-09-10T12:00:00Z", "2026-09-10T13:00:00Z")), "1h");
	assert.equal(checkDurationOf(at("2026-09-10T12:00:00Z", "2026-09-10T13:05:00Z")), "1h 5m");
	assert.equal(checkDurationOf({}), undefined);
	assert.equal(checkDurationOf({ startedAt: "2026-09-10T12:00:00Z" }), undefined);
	assert.equal(checkDurationOf(at("not-a-date", "2026-09-10T12:00:00Z")), undefined);
	assert.equal(checkDurationOf(at("2026-09-10T12:00:00Z", "not-a-date")), undefined);
	assert.equal(checkDurationOf(at("2026-09-10T12:12:00Z", "2026-09-10T12:00:00Z")), undefined);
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

test("cleanBody preserves newlines and tabs while stripping terminal sequences", () => {
	assert.equal(cleanBody("  a\r\n\tb\x1b[31mred\x1b[0m  "), "a\n\tbred");
	assert.equal(cleanBody("x\x1b]0;title\x07y\u202ez\u2066w"), "xyzw");
	assert.equal(cleanBody("one\ntwo\x00three\n\nfour"), "one\ntwothree\n\nfour");
	assert.equal(cleanBody(undefined), "");
});

test("parseCounts parses preview data and computes counts from totals", () => {
	const counts = parseCounts(
		JSON.stringify({
			data: {
				repository: {
					pullRequest: {
						comments: {
							totalCount: 5,
							nodes: [
								{
									author: { login: "alice" },
									createdAt: "2026-12-19T10:00:00Z",
									body: "Looks good\r\n\twith detail",
								},
							],
						},
						reviews: {
							totalCount: 3,
							nodes: [
								{
									author: { login: " bob " },
									state: "APPROVED",
									createdAt: "2026-12-19T11:00:00Z",
									body: "Ship it",
								},
								{
									author: null,
									state: "COMMENTED",
									createdAt: "2026-12-19T11:05:00Z",
									body: "",
								},
							],
						},
						reviewThreads: {
							totalCount: 4,
							nodes: [
								{
									isResolved: false,
									path: " src/a.ts ",
									comments: {
										totalCount: 2,
										nodes: [
											{
												author: { login: "carol" },
												createdAt: "2026-12-19T12:00:00Z",
												body: "Fix this",
											},
											{
												author: { login: "dave" },
												createdAt: "2026-12-19T12:10:00Z",
												body: "Done",
											},
										],
									},
								},
								{
									isResolved: true,
									path: "src/b.ts",
									comments: { totalCount: 0, nodes: [] },
								},
								{
									isResolved: false,
									path: "src/c.ts",
									comments: {
										totalCount: 1,
										nodes: [
											{
												author: null,
												createdAt: "2026-12-19T12:20:00Z",
												body: "Ping",
											},
										],
									},
								},
							],
						},
					},
				},
			},
		}),
	);
	assert.deepEqual(counts, {
		unresolvedThreads: 2,
		totalComments: 12,
		preview: {
			comments: [
				{
					author: "alice",
					createdAt: "2026-12-19T10:00:00Z",
					body: "Looks good\n\twith detail",
				},
			],
			reviews: [
				{
					author: "bob",
					state: "APPROVED",
					createdAt: "2026-12-19T11:00:00Z",
					body: "Ship it",
				},
				{
					author: "unknown",
					state: "COMMENTED",
					createdAt: "2026-12-19T11:05:00Z",
					body: "",
				},
			],
			threads: [
				{
					path: "src/a.ts",
					isResolved: false,
					totalComments: 2,
					comments: [
						{
							author: "carol",
							createdAt: "2026-12-19T12:00:00Z",
							body: "Fix this",
						},
						{
							author: "dave",
							createdAt: "2026-12-19T12:10:00Z",
							body: "Done",
						},
					],
				},
				{ path: "src/b.ts", isResolved: true, totalComments: 0, comments: [] },
				{
					path: "src/c.ts",
					isResolved: false,
					totalComments: 1,
					comments: [
						{
							author: "unknown",
							createdAt: "2026-12-19T12:20:00Z",
							body: "Ping",
						},
					],
				},
			],
			totals: { comments: 5, reviews: 3, threads: 4 },
		},
	});
});

test("parseCounts preserves totals and reply totals when preview nodes are capped", () => {
	const counts = parseCounts(
		JSON.stringify({
			data: {
				repository: {
					pullRequest: {
						comments: {
							totalCount: 250,
							nodes: [
								{
									author: { login: "alice" },
									createdAt: "2026-12-19T10:00:00Z",
									body: "First page",
								},
							],
						},
						reviews: { totalCount: 7, nodes: [] },
						reviewThreads: {
							totalCount: 120,
							nodes: [
								{
									isResolved: false,
									path: "src/x.ts",
									comments: {
										totalCount: 9,
										nodes: [
											{
												author: { login: "alice" },
												createdAt: "2026-12-19T10:00:00Z",
												body: "Root",
											},
											{
												author: { login: "bob" },
												createdAt: "2026-12-19T10:05:00Z",
												body: "Reply",
											},
										],
									},
								},
							],
						},
					},
				},
			},
		}),
	);
	assert.equal(counts.unresolvedThreads, 1);
	assert.equal(counts.totalComments, 377);
	assert.equal(counts.preview.comments.length, 1);
	assert.equal(counts.preview.totals.comments, 250);
	assert.equal(counts.preview.totals.reviews, 7);
	assert.equal(counts.preview.totals.threads, 120);
	assert.equal(counts.preview.threads[0]?.totalComments, 9);
	assert.equal(counts.preview.threads[0]?.comments.length, 2);
});

test("parseCounts accepts empty lists and rejects malformed payloads", () => {
	const baseCounts = {
		comments: { totalCount: 0, nodes: [] as unknown[] },
		reviews: { totalCount: 0, nodes: [] as unknown[] },
		reviewThreads: { totalCount: 0, nodes: [] as unknown[] },
	};
	const parsePayload = (pullRequest: unknown) =>
		parseCounts(JSON.stringify({ data: { repository: { pullRequest } } }));
	assert.deepEqual(parsePayload(baseCounts), {
		unresolvedThreads: 0,
		totalComments: 0,
		preview: {
			comments: [],
			reviews: [],
			threads: [],
			totals: { comments: 0, reviews: 0, threads: 0 },
		},
	});
	assert.throws(() => parseCounts("not json"));
	assert.throws(() => parseCounts(JSON.stringify({})));
	assert.throws(() => parsePayload(null));
	for (const pullRequest of [
		{ ...baseCounts, comments: { totalCount: -1, nodes: [] } },
		{ ...baseCounts, comments: { totalCount: 0 } },
		{ ...baseCounts, reviews: { totalCount: 0, nodes: "bad" } },
		{ ...baseCounts, reviewThreads: { totalCount: 0, nodes: [{ isResolved: false, path: "a" }] } },
		{
			...baseCounts,
			reviewThreads: {
				totalCount: 1,
				nodes: [{ isResolved: false, path: "a", comments: { totalCount: 0, nodes: "bad" } }],
			},
		},
		{
			...baseCounts,
			reviewThreads: {
				totalCount: 1,
				nodes: [{ isResolved: "no", path: "a", comments: { totalCount: 0, nodes: [] } }],
			},
		},
		{
			...baseCounts,
			comments: {
				totalCount: 1,
				nodes: [{ author: "alice", createdAt: "x", body: "b" }],
			},
		},
		{
			...baseCounts,
			comments: {
				totalCount: 1,
				nodes: [{ author: { login: "a" }, createdAt: "x" }],
			},
		},
		{
			...baseCounts,
			reviews: {
				totalCount: 1,
				nodes: [{ author: { login: "a" }, createdAt: "x", body: "b" }],
			},
		},
	]) {
		assert.throws(() => parsePayload(pullRequest));
	}
});

const previewFixture = (): CommentPreview => ({
	comments: [{ author: "alice", createdAt: "2026-12-19T10:00:00Z", body: "General body" }],
	reviews: [
		{
			author: "bob",
			state: "APPROVED",
			createdAt: "2026-12-19T11:00:00Z",
			body: "Review body",
		},
		{
			author: "carol",
			state: "COMMENTED",
			createdAt: "2026-12-19T11:05:00Z",
			body: "",
		},
	],
	threads: [
		{
			path: "src/a.ts",
			isResolved: false,
			totalComments: 2,
			comments: [
				{ author: "carol", createdAt: "2026-12-19T12:00:00Z", body: "Fix this" },
				{ author: "dave", createdAt: "2026-12-19T12:10:00Z", body: "Done" },
			],
		},
		{
			path: "src/b.ts",
			isResolved: true,
			totalComments: 1,
			comments: [
				{
					author: "erin",
					createdAt: "2026-12-19T13:00:00Z",
					body: "Resolved note",
				},
			],
		},
	],
	totals: { comments: 1, reviews: 2, threads: 2 },
});

test("commentPreviewMarkdown renders only unresolved threads in unresolved mode", () => {
	const unresolved = commentPreviewMarkdown(previewFixture(), "unresolved");
	for (const expected of [
		"### `src/a.ts` · unresolved",
		"**@carol** · 2026-12-19 12:00 UTC",
		"Fix this",
		"**Reply from @dave** · 2026-12-19 12:10 UTC",
		"Done",
	]) {
		assert.ok(unresolved.includes(expected), `missing ${JSON.stringify(expected)}`);
	}
	for (const absent of [
		"src/b.ts",
		"Resolved note",
		"General body",
		"Review body",
		"General comments",
	]) {
		assert.ok(!unresolved.includes(absent), `must omit ${JSON.stringify(absent)}`);
	}
});

test("commentPreviewMarkdown renders all review threads in threads mode", () => {
	const threads = commentPreviewMarkdown(previewFixture(), "threads");
	for (const expected of [
		"### `src/a.ts` · unresolved",
		"### `src/b.ts` · resolved",
		"**@carol** · 2026-12-19 12:00 UTC",
		"Fix this",
		"**Reply from @dave** · 2026-12-19 12:10 UTC",
		"Resolved note",
	]) {
		assert.ok(threads.includes(expected), `missing ${JSON.stringify(expected)}`);
	}
	for (const absent of [
		"General body",
		"Review body",
		"## General comments",
		"## Reviews",
		"@alice",
		"@bob",
	]) {
		assert.ok(!threads.includes(absent), `must omit ${JSON.stringify(absent)}`);
	}
});

test("commentPreviewMarkdown threads mode shows truncation notices and empty state", () => {
	const empty: CommentPreview = {
		comments: [],
		reviews: [],
		threads: [],
		totals: { comments: 0, reviews: 0, threads: 0 },
	};
	assert.equal(commentPreviewMarkdown(empty, "threads"), "No review threads.");
	const capped: CommentPreview = {
		...previewFixture(),
		totals: { comments: 1, reviews: 2, threads: 120 },
	};
	const threads = commentPreviewMarkdown(capped, "threads");
	assert.ok(threads.includes("_Showing first 2 of 120 review threads._"));
	const cappedEmpty: CommentPreview = {
		comments: [],
		reviews: [],
		threads: [],
		totals: { comments: 0, reviews: 0, threads: 5 },
	};
	const qualified = commentPreviewMarkdown(cappedEmpty, "threads");
	assert.ok(qualified.includes("_Showing first 0 of 5 review threads._"));
	assert.ok(qualified.startsWith("No review threads"));
	assert.ok(!qualified.includes("### "));
});

test("commentPreviewMarkdown threads mode sanitizes bodies and contains fences", () => {
	const preview: CommentPreview = {
		comments: [
			{
				author: "general",
				createdAt: "2026-12-19T09:00:00Z",
				body: "General hidden",
			},
		],
		reviews: [],
		threads: [
			{
				path: "src/a.ts",
				isResolved: false,
				totalComments: 1,
				comments: [
					{
						author: "a",
						createdAt: "2026-12-19T10:00:00Z",
						body: "```ts\nconst x = 1\n\x1b[31mred\u202e",
					},
				],
			},
			{
				path: "src/b.ts",
				isResolved: true,
				totalComments: 1,
				comments: [
					{
						author: "b",
						createdAt: "2026-12-19T11:00:00Z",
						body: "Later thread",
					},
				],
			},
		],
		totals: { comments: 1, reviews: 0, threads: 2 },
	};
	const threads = commentPreviewMarkdown(preview, "threads");
	assert.ok(threads.includes("```ts\nconst x = 1\nred\n```\n\n---\n\n### `src/b.ts` · resolved"));
	assert.ok(threads.includes("**@a** · 2026-12-19 10:00 UTC"));
	assert.ok(!threads.includes("\x1b"), "must strip escape sequences");
	assert.ok(!threads.includes("\u202e"), "must strip bidi overrides");
	assert.ok(!threads.includes("General hidden"), "must omit general comments");
});

test("commentPreviewMarkdown all mode renders every comment category and state", () => {
	const all = commentPreviewMarkdown(previewFixture(), "all");
	for (const expected of [
		"## General comments",
		"### @alice · 2026-12-19 10:00 UTC",
		"General body",
		"## Reviews",
		"### @bob · APPROVED · 2026-12-19 11:00 UTC",
		"Review body",
		"_No review body._",
		"## Review threads",
		"### `src/a.ts` · unresolved",
		"### `src/b.ts` · resolved",
		"Resolved note",
		"**Reply from @dave**",
	]) {
		assert.ok(all.includes(expected), `missing ${JSON.stringify(expected)}`);
	}
});

test("commentPreviewMarkdown shows explicit truncation notices", () => {
	const preview: CommentPreview = {
		comments: [{ author: "a", createdAt: "2026-12-19T10:00:00Z", body: "First page" }],
		reviews: [],
		threads: [
			{
				path: "src/a.ts",
				isResolved: false,
				totalComments: 9,
				comments: [
					{ author: "a", createdAt: "2026-12-19T10:00:00Z", body: "Root" },
					{ author: "b", createdAt: "2026-12-19T10:05:00Z", body: "Reply" },
				],
			},
		],
		totals: { comments: 250, reviews: 5, threads: 120 },
	};
	const all = commentPreviewMarkdown(preview, "all");
	for (const expected of [
		"_Showing first 1 of 250 comments._",
		"_Showing first 0 of 5 reviews._",
		"_Showing first 1 of 120 review threads._",
		"_Showing first 2 of 9 thread comments._",
	]) {
		assert.ok(all.includes(expected), `missing ${JSON.stringify(expected)}`);
	}
	const unresolved = commentPreviewMarkdown(preview, "unresolved");
	assert.ok(unresolved.includes("_Showing first 1 of 120 review threads._"));
});

test("commentPreviewMarkdown renders explicit empty messages", () => {
	const empty: CommentPreview = {
		comments: [],
		reviews: [],
		threads: [],
		totals: { comments: 0, reviews: 0, threads: 0 },
	};
	assert.equal(commentPreviewMarkdown(empty, "all"), "No comments.");
	assert.equal(commentPreviewMarkdown(empty, "unresolved"), "No unresolved review threads.");
	const resolvedOnly: CommentPreview = {
		...previewFixture(),
		threads: previewFixture().threads.filter((thread) => thread.isResolved),
		totals: { comments: 1, reviews: 2, threads: 1 },
	};
	assert.equal(commentPreviewMarkdown(resolvedOnly, "unresolved"), "No unresolved review threads.");
	const cappedResolved: CommentPreview = {
		...resolvedOnly,
		totals: { comments: 1, reviews: 2, threads: 120 },
	};
	const qualified = commentPreviewMarkdown(cappedResolved, "unresolved");
	assert.ok(qualified.includes("No unresolved review threads in the fetched thread page."));
	assert.ok(qualified.includes("_Showing first 1 of 120 review threads._"));
});

test("commentPreviewMarkdown sanitizes bodies and formats timestamps", () => {
	const preview: CommentPreview = {
		comments: [
			{
				author: "a",
				createdAt: "not-a-date",
				body: "line1\r\nline2\x1b[31mred\u202e",
			},
		],
		reviews: [],
		threads: [],
		totals: { comments: 1, reviews: 0, threads: 0 },
	};
	const all = commentPreviewMarkdown(preview, "all");
	assert.ok(all.includes("### @a · not-a-date"));
	assert.ok(all.includes("line1\nline2red"));
	assert.ok(!all.includes("\x1b"), "must strip escape sequences");
	assert.ok(!all.includes("\u202e"), "must strip bidi overrides");
	assert.equal(formatPreviewTimestamp("2026-12-19T12:10:59Z"), "2026-12-19 12:10 UTC");
	assert.equal(formatPreviewTimestamp("bad"), "bad");
	assert.equal(formatPreviewTimestamp(""), "unknown");
});

test("commentPreviewMarkdown closes unclosed code fences before later entries", () => {
	const preview: CommentPreview = {
		comments: [
			{ author: "a", createdAt: "2026-12-19T10:00:00Z", body: "```ts\nconst x = 1" },
			{ author: "b", createdAt: "2026-12-19T10:05:00Z", body: "~~~\nstill open" },
		],
		reviews: [],
		threads: [],
		totals: { comments: 2, reviews: 0, threads: 0 },
	};
	const all = commentPreviewMarkdown(preview, "all");
	assert.ok(all.includes("```ts\nconst x = 1\n```\n\n### @b"));
	assert.ok(all.includes("~~~\nstill open\n~~~"));
	const closed = commentPreviewMarkdown(
		{
			...preview,
			comments: [
				{
					author: "a",
					createdAt: "2026-12-19T10:00:00Z",
					body: "```js\nconst ok = true\n```",
				},
			],
			totals: { comments: 1, reviews: 0, threads: 0 },
		},
		"all",
	);
	assert.equal((closed.match(/```/g) ?? []).length, 2, "closed fences are unchanged");
});

test("commentPreviewMarkdown preserves balanced fences inside list items", () => {
	const body = "- ```\n  code\n  ```";
	const preview: CommentPreview = {
		comments: [{ author: "a", createdAt: "2026-12-19T10:00:00Z", body }],
		reviews: [],
		threads: [],
		totals: { comments: 1, reviews: 0, threads: 0 },
	};
	const all = commentPreviewMarkdown(preview, "all");
	assert.ok(all.includes(body));
	assert.equal((all.match(/```/g) ?? []).length, 2);
});

test("commentPreviewMarkdown keeps container-prefixed lines inside top-level fences", () => {
	for (const line of ["- ```", "> ```"]) {
		const body = `\`\`\`\n${line}\ncode\n\`\`\``;
		const preview: CommentPreview = {
			comments: [{ author: "a", createdAt: "2026-12-19T10:00:00Z", body }],
			reviews: [],
			threads: [],
			totals: { comments: 1, reviews: 0, threads: 0 },
		};
		const all = commentPreviewMarkdown(preview, "all");
		assert.ok(all.includes(body), `body must stay unchanged for ${line}`);
		assert.equal(
			(all.match(/```/g) ?? []).length,
			3,
			`container-prefixed line must not close a top-level fence for ${line}`,
		);
	}
	const quoted = "> ```\n> code\n> ```";
	const preview: CommentPreview = {
		comments: [{ author: "a", createdAt: "2026-12-19T10:00:00Z", body: quoted }],
		reviews: [],
		threads: [],
		totals: { comments: 1, reviews: 0, threads: 0 },
	};
	const all = commentPreviewMarkdown(preview, "all");
	assert.ok(all.includes(quoted));
	assert.equal((all.match(/```/g) ?? []).length, 2);
});

test("unresolvedCountLabel marks capped review-thread pages as a lower bound", () => {
	assert.equal(
		unresolvedCountLabel({ unresolvedThreads: 1, preview: previewFixture() }),
		"1 unresolved",
	);
	const capped: CommentPreview = {
		...previewFixture(),
		totals: { comments: 1, reviews: 2, threads: 120 },
	};
	assert.equal(unresolvedCountLabel({ unresolvedThreads: 1, preview: capped }), "1+ unresolved");
});

test("countsQuery validates the PR number and fetches capped preview fields", () => {
	assert.throws(() => countsQuery({ owner: "o", repo: "r", number: 0 }));
	const query = countsQuery({ owner: "o", repo: "r", number: 42 });
	assert.match(query, /pullRequest\(number: 42\)/);
	assert.match(query, new RegExp(`comments\\(first: ${COMMENT_PAGE_SIZE}\\)`));
	assert.match(query, new RegExp(`reviews\\(first: ${REVIEW_PAGE_SIZE}\\)`));
	assert.match(query, new RegExp(`reviewThreads\\(first: ${THREAD_PAGE_SIZE}\\)`));
	assert.match(query, new RegExp(`comments\\(first: ${THREAD_COMMENT_PAGE_SIZE}\\)`));
	assert.equal((query.match(/totalCount/g) ?? []).length, 4);
	assert.match(query, /nodes \{ author \{ login \} createdAt body \}/);
	assert.match(query, /nodes \{ author \{ login \} state createdAt body \}/);
	assert.match(query, /isResolved/);
	assert.match(query, /path/);
	assert.ok(COMMENT_PAGE_SIZE > 0 && COMMENT_PAGE_SIZE <= 100);
	assert.ok(REVIEW_PAGE_SIZE > 0 && REVIEW_PAGE_SIZE <= 100);
	assert.ok(THREAD_PAGE_SIZE > 0 && THREAD_PAGE_SIZE <= 100);
	assert.ok(THREAD_COMMENT_PAGE_SIZE > 0 && THREAD_COMMENT_PAGE_SIZE <= 50);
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
	assert.ok(
		(options[1]?.maxBuffer ?? 0) >= 32 * 1024 * 1024,
		"comment payloads need a larger output buffer",
	);
	const query = counts.args[counts.args.length - 1];
	assert.ok(query);
	assert.match(query, /^query=query \{\s*repository\(owner: "o", name: "r"\)/);
});

test("fetchCounts retries with reduced preview pages when output overflows", async () => {
	const calls: { file: string; args: string[]; maxBuffer?: number }[] = [];
	let attempt = 0;
	const execute: Execute = async (file, args, options) => {
		calls.push({ file, args, maxBuffer: options?.maxBuffer });
		attempt++;
		if (attempt === 1) {
			throw Object.assign(new Error("stdout maxBuffer length exceeded"), {
				code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
			});
		}
		return "{}";
	};
	const result = await fetchCounts(
		{ owner: "o", repo: "r", number: 9 },
		"/repo",
		new AbortController().signal,
		execute,
	);
	assert.equal(result, "{}");
	assert.equal(calls.length, 2);
	const fullQuery = calls[0]?.args.at(-1) ?? "";
	const fallbackQuery = calls[1]?.args.at(-1) ?? "";
	assert.match(fullQuery, new RegExp(`comments\\(first: ${COMMENT_PAGE_SIZE}\\)`));
	assert.match(fallbackQuery, /reviews\(first: 1\)/);
	assert.match(fallbackQuery, new RegExp(`reviewThreads\\(first: ${THREAD_PAGE_SIZE}\\)`));
	assert.equal(
		(fallbackQuery.match(/comments\(first: 1\)/g) ?? []).length,
		2,
		"top-level and thread comment pages drop to one",
	);
	assert.equal(calls[1]?.file, "gh");
	assert.ok((calls[1]?.maxBuffer ?? 0) >= 32 * 1024 * 1024);
});

test("fetchCounts does not retry other failures or aborted requests", async () => {
	let calls = 0;
	const signal = new AbortController().signal;
	const failing: Execute = async () => {
		calls++;
		throw new Error("network down");
	};
	await assert.rejects(
		fetchCounts({ owner: "o", repo: "r", number: 9 }, "/repo", signal, failing),
		/network down/,
	);
	assert.equal(calls, 1);
	const aborted = new AbortController();
	aborted.abort();
	const overflow: Execute = async () => {
		calls++;
		throw Object.assign(new Error("stdout maxBuffer length exceeded"), {
			code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
		});
	};
	await assert.rejects(
		fetchCounts({ owner: "o", repo: "r", number: 9 }, "/repo", aborted.signal, overflow),
	);
	assert.equal(calls, 2, "aborted overflow must not retry");
});

test("checkDetailsQuery validates the PR number and fetches capped annotations and steps", () => {
	assert.throws(() => checkDetailsQuery({ owner: "o", repo: "r", number: 0 }));
	const query = checkDetailsQuery({ owner: "o", repo: "r", number: 42 });
	assert.match(query, /pullRequest\(number: 42\)/);
	assert.match(query, /commits\(last: 1\)/);
	assert.match(query, /contexts\(first: 100\)/);
	assert.match(query, /pageInfo \{ hasNextPage endCursor \}/);
	assert.match(
		checkDetailsQuery({ owner: "o", repo: "r", number: 42 }, "cursor-1"),
		/after: "cursor-1"/,
	);
	assert.match(query, /annotations\(first: 3\)/);
	assert.match(query, /steps\(first: 20\)/);
	assert.match(query, /totalCount/);
	assert.match(query, /annotationLevel/);
	assert.match(query, /databaseId/);
	assert.match(query, /detailsUrl/);
});

function detailPayload(
	nodes: unknown[],
	pageInfo?: { hasNextPage: boolean; endCursor: string },
): string {
	return JSON.stringify({
		data: {
			repository: {
				pullRequest: {
					commits: {
						nodes: [
							{
								commit: {
									statusCheckRollup: {
										contexts: { nodes, ...(pageInfo ? { pageInfo } : {}) },
									},
								},
							},
						],
					},
				},
			},
		},
	});
}

const detailNode = {
	__typename: "CheckRun",
	databaseId: 222,
	detailsUrl: "https://github.com/o/r/actions/runs/1/job/222",
	annotations: {
		totalCount: 5,
		nodes: [
			{
				annotationLevel: "FAILURE",
				title: "",
				message: "Process completed with exit code 1.",
				path: ".github",
			},
			{
				annotationLevel: "WARNING",
				title: "Lint",
				message: "Second warning",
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

test("parseCheckDetails parses annotations and steps with totals and sanitization", () => {
	const hostile = `boom\u0007\u202eexploit\nsecond line  ${"x".repeat(400)}`;
	const details = parseCheckDetails(
		detailPayload([
			{
				...detailNode,
				annotations: {
					totalCount: 9,
					nodes: [
						{
							annotationLevel: "WEIRD_LEVEL",
							title: `Title${"y".repeat(400)}`,
							message: hostile,
							path: " .github/workflows/ci.yml ",
						},
						{ annotationLevel: "FAILURE", title: "", message: "   ", path: ".github" },
						"not-a-record",
					],
				},
				steps: {
					nodes: [
						{ name: "Late failure", conclusion: "FAILURE", number: 9 },
						{ name: "Run tests", conclusion: "FAILURE", number: 5 },
						{ name: "Skipped later", conclusion: "SKIPPED", number: 12 },
					],
				},
			},
			{ __typename: "StatusContext", context: "ci/external", state: "FAILURE" },
		]),
	);
	assert.equal(details.length, 1);
	const [detail] = details;
	assert.ok(detail);
	assert.equal(detail.detailsUrl, "https://github.com/o/r/actions/runs/1/job/222");
	assert.equal(detail.databaseId, 222);
	assert.equal(detail.annotationTotal, 9);
	assert.equal(detail.annotations.length, 1);
	const [annotation] = detail.annotations;
	assert.ok(annotation);
	assert.equal(annotation.level, "FAILURE");
	assert.equal(annotation.title?.length, 300);
	assert.ok(annotation.title?.startsWith("Title"));
	assert.equal(annotation.path, ".github/workflows/ci.yml");
	// biome-ignore lint/suspicious/noControlCharactersInRegex: assert sanitized output carries no terminal controls.
	assert.ok(!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(annotation.message));
	assert.ok(!annotation.message.includes("\n"));
	assert.equal(annotation.message.length, 300);
	assert.equal(detail.failedStep, "Run tests");
});

test("parseCheckDetails falls back to connection order when step numbers are missing", () => {
	const details = parseCheckDetails(
		detailPayload([
			{
				...detailNode,
				steps: {
					nodes: [
						{ name: "First failure", conclusion: "FAILURE" },
						{ name: "Second failure", conclusion: "FAILURE" },
					],
				},
			},
		]),
	);
	assert.equal(details[0]?.failedStep, "First failure");
});

test("parseCheckDetails rejects malformed envelopes", () => {
	assert.throws(() => parseCheckDetails("not json"));
	assert.throws(() => parseCheckDetails("{}"));
	assert.throws(() => parseCheckDetails(JSON.stringify({ data: { repository: {} } })));
});

test("attachCheckDetails joins failed runs by URL, never by name, and discards other detail", () => {
	const urlA = "https://github.com/o/r/actions/runs/1/job/111";
	const urlB = "https://github.com/o/r/actions/runs/1/job/222";
	const rollup: CheckEntry[] = [
		{
			__typename: "CheckRun",
			name: "check",
			status: "COMPLETED",
			conclusion: "FAILURE",
			detailsUrl: urlA,
		},
		{
			__typename: "CheckRun",
			name: "check",
			status: "COMPLETED",
			conclusion: "FAILURE",
			detailsUrl: urlB,
		},
		{
			__typename: "CheckRun",
			name: "build",
			status: "COMPLETED",
			conclusion: "SUCCESS",
			detailsUrl: "https://github.com/o/r/actions/runs/1/job/333",
		},
		{ __typename: "StatusContext", context: "ci/external", state: "FAILURE", detailsUrl: urlA },
		{
			__typename: "CheckRun",
			name: "lonely",
			status: "COMPLETED",
			conclusion: "CANCELLED",
			detailsUrl: "https://github.com/o/r/actions/runs/1/job/999",
		},
	];
	const details = parseCheckDetails(
		detailPayload([
			{
				...detailNode,
				databaseId: 222,
				detailsUrl: urlB,
				steps: { nodes: [{ name: "B step", conclusion: "FAILURE", number: 2 }] },
			},
			{
				...detailNode,
				databaseId: 333,
				detailsUrl: "https://github.com/o/r/actions/runs/1/job/333",
			},
		]),
	);
	const attached = attachCheckDetails(rollup, details);
	assert.equal(attached[0]?.annotations, undefined, "same-name run A must not take run B detail");
	assert.equal(attached[0]?.failedStep, undefined);
	assert.equal(attached[1]?.failedStep, "B step");
	assert.equal(attached[1]?.annotationTotal, 5);
	assert.equal(attached[2]?.annotations, undefined, "passed runs keep no detail");
	assert.equal(attached[2]?.failedStep, undefined);
	assert.equal(attached[3]?.annotations, undefined, "StatusContext rows are gloss-only");
	assert.equal(attached[4]?.annotations, undefined, "unmatched failed runs stay gloss-only");
	assert.equal(rollup[1]?.annotations, undefined, "attach must not mutate the input rollup");
	const fallback = attachCheckDetails(
		[
			{
				__typename: "CheckRun",
				name: "check",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://github.com/o/r/actions/runs/7/job/444?check=1",
			},
		],
		parseCheckDetails(
			detailPayload([
				{
					...detailNode,
					databaseId: 444,
					detailsUrl: "https://github.com/o/r/actions/runs/7/job/444",
					steps: { nodes: [{ name: "Fallback step", conclusion: "FAILURE", number: 3 }] },
				},
			]),
		),
	);
	assert.equal(fallback[0]?.failedStep, "Fallback step");
});

test("attachCheckDetails leaves ambiguous shared-URL matches gloss-only", () => {
	const shared = "https://example.com/integrator/homepage";
	const entry = (name: string): CheckEntry => ({
		__typename: "CheckRun",
		name,
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: shared,
	});
	const node = (databaseId: number, step: string) => ({
		...detailNode,
		databaseId,
		detailsUrl: shared,
		steps: { nodes: [{ name: step, conclusion: "FAILURE", number: 1 }] },
	});
	const twoDetails = attachCheckDetails(
		[entry("one"), entry("two")],
		parseCheckDetails(detailPayload([node(1, "Step A"), node(2, "Step B")])),
	);
	assert.equal(twoDetails[0]?.failedStep, undefined);
	assert.equal(twoDetails[1]?.failedStep, undefined);
	assert.equal(twoDetails[0]?.annotations, undefined);
	const oneDetail = attachCheckDetails(
		[entry("one"), entry("two")],
		parseCheckDetails(detailPayload([node(1, "Step A")])),
	);
	assert.equal(oneDetail[0]?.failedStep, undefined, "two rows sharing one URL stay gloss-only");
	assert.equal(oneDetail[1]?.failedStep, undefined);
	const jobUrl = "https://github.com/o/r/actions/runs/7/job/444";
	const jobAmbiguous = attachCheckDetails(
		[
			{ ...entry("one"), detailsUrl: jobUrl },
			{ ...entry("two"), detailsUrl: `${jobUrl} ` },
		],
		parseCheckDetails(detailPayload([{ ...node(444, "Step A"), detailsUrl: jobUrl }])),
	);
	assert.equal(jobAmbiguous[0]?.failedStep, undefined, "trailing-space duplicate stays gloss-only");
	assert.equal(jobAmbiguous[1]?.failedStep, undefined);
});

test("fetchCheckDetails returns parsed detail and degrades to none on any failure", async () => {
	const calls: { file: string; args: string[]; maxBuffer?: number }[] = [];
	const ok: Execute = async (file, args, opts) => {
		calls.push({ file, args, maxBuffer: opts?.maxBuffer });
		return detailPayload([detailNode]);
	};
	const signal = new AbortController().signal;
	const details = await fetchCheckDetails(
		{ owner: "o", repo: "r", number: 7 },
		"/repo",
		signal,
		ok,
	);
	assert.equal(details.length, 1);
	assert.equal(details[0]?.failedStep, "Run checks");
	assert.equal(calls.length, 1);
	assert.equal(calls[0]?.file, "gh");
	assert.ok(calls[0]?.args.includes("graphql"));
	assert.ok((calls[0]?.maxBuffer ?? 0) >= 32 * 1024 * 1024);
	const throwing: Execute = async () => {
		throw new Error("network down");
	};
	assert.deepEqual(
		await fetchCheckDetails({ owner: "o", repo: "r", number: 7 }, "/repo", signal, throwing),
		[],
	);
	const malformed: Execute = async () => "{}";
	assert.deepEqual(
		await fetchCheckDetails({ owner: "o", repo: "r", number: 7 }, "/repo", signal, malformed),
		[],
	);
});

test("fetchCheckDetails paginates contexts within the page limit and keeps partial detail", async () => {
	const signal = new AbortController().signal;
	const ref = { owner: "o", repo: "r", number: 7 };
	const queries: string[] = [];
	const paged: Execute = async (_file, args) => {
		const query = args.join(" ");
		queries.push(query);
		if (query.includes('after: "cursor-1"')) {
			return detailPayload(
				[
					{
						...detailNode,
						databaseId: 333,
						detailsUrl: "https://github.com/o/r/actions/runs/1/job/333",
					},
				],
				{ hasNextPage: false, endCursor: "cursor-2" },
			);
		}
		return detailPayload([detailNode], { hasNextPage: true, endCursor: "cursor-1" });
	};
	const details = await fetchCheckDetails(ref, "/repo", signal, paged);
	assert.equal(details.length, 2);
	assert.equal(details[1]?.databaseId, 333);
	assert.equal(queries.length, 2);
	assert.match(queries[1] ?? "", /after: "cursor-1"/);
	let cappedCalls = 0;
	const alwaysNext: Execute = async () => {
		cappedCalls++;
		return detailPayload([detailNode], { hasNextPage: true, endCursor: "cursor-x" });
	};
	const capped = await fetchCheckDetails(ref, "/repo", signal, alwaysNext);
	assert.equal(cappedCalls, 3);
	assert.equal(capped.length, 3);
	let attempts = 0;
	const failSecondPage: Execute = async () => {
		attempts++;
		if (attempts === 1) {
			return detailPayload([detailNode], { hasNextPage: true, endCursor: "cursor-1" });
		}
		throw new Error("second page down");
	};
	const partial = await fetchCheckDetails(ref, "/repo", signal, failSecondPage);
	assert.equal(partial.length, 1, "earlier pages survive a later page failure");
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
	headRefOid: "abc123",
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

const mergeLineCases: [Record<string, unknown>, string][] = [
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

test("mergeLineOf follows combined state, not conflicts alone", () => {
	for (const [patch, expected] of mergeLineCases) {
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

test("ciStateOf picks one state with pending taking precedence", () => {
	const cases: Array<[CheckCounts, string]> = [
		[{ passed: 0, failed: 0, pending: 0, skipped: 0 }, "none"],
		[{ passed: 1, failed: 1, pending: 1, skipped: 1 }, "running"],
		[{ passed: 0, failed: 2, pending: 1, skipped: 0 }, "running"],
		[{ passed: 0, failed: 1, pending: 0, skipped: 0 }, "failing"],
		[{ passed: 3, failed: 1, pending: 0, skipped: 0 }, "failing"],
		[{ passed: 3, failed: 0, pending: 0, skipped: 0 }, "passing"],
		[{ passed: 0, failed: 0, pending: 0, skipped: 2 }, "passing"],
	];
	for (const [counts, expected] of cases) {
		assert.equal(ciStateOf(counts), expected, JSON.stringify(counts));
	}
});

test("REVIEW_TONE covers every review decision", () => {
	assert.deepEqual(REVIEW_TONE, {
		APPROVED: "success",
		CHANGES_REQUESTED: "error",
		REVIEW_REQUIRED: "muted",
		"": "muted",
	} satisfies Record<ReviewDecision, Tone>);
});

test("FAILED_NAMES_LIMIT caps on-card failed names at three", () => {
	assert.equal(FAILED_NAMES_LIMIT, 3);
});

test("ciBarSegments allocates exact widths with a base cell per nonzero status", () => {
	const mixed: CheckCounts = { passed: 6, failed: 2, pending: 1, skipped: 1 };
	assert.deepEqual(ciBarSegments(mixed, 0), []);
	assert.deepEqual(ciBarSegments(mixed, -5), []);
	assert.deepEqual(ciBarSegments(mixed, Number.NaN), []);
	assert.deepEqual(ciBarSegments({ passed: 0, failed: 0, pending: 0, skipped: 0 }, 28), []);

	// Widths smaller than the number of nonzero statuses keep fixed order.
	assert.deepEqual(ciBarSegments(mixed, 1), [{ status: "passed", cells: 1 }]);
	assert.deepEqual(ciBarSegments(mixed, 2), [
		{ status: "passed", cells: 1 },
		{ status: "failed", cells: 1 },
	]);
	assert.deepEqual(ciBarSegments(mixed, 3), [
		{ status: "passed", cells: 1 },
		{ status: "failed", cells: 1 },
		{ status: "pending", cells: 1 },
	]);

	for (const width of [4, 5, 12, 28]) {
		const segments = ciBarSegments(mixed, width);
		assert.deepEqual(
			segments.map((segment) => segment.status),
			["passed", "failed", "pending", "skipped"],
		);
		assert.equal(
			segments.reduce((sum, segment) => sum + segment.cells, 0),
			width,
			`cells must sum to ${width}`,
		);
		for (const segment of segments) {
			assert.ok(segment.cells >= 1, `nonzero status needs a cell at width ${width}`);
		}
	}

	assert.deepEqual(ciBarSegments(mixed, 28), [
		{ status: "passed", cells: 16 },
		{ status: "failed", cells: 6 },
		{ status: "pending", cells: 3 },
		{ status: "skipped", cells: 3 },
	]);
});

test("ciBarSegments omits zero-count statuses and handles skewed ratios", () => {
	const skewed: CheckCounts = { passed: 99, failed: 1, pending: 1, skipped: 0 };
	const segments = ciBarSegments(skewed, 28);
	assert.deepEqual(
		segments.map((segment) => segment.status),
		["passed", "failed", "pending"],
	);
	assert.equal(
		segments.reduce((sum, segment) => sum + segment.cells, 0),
		28,
	);
	for (const segment of segments) {
		assert.ok(segment.cells >= 1);
	}
	const [passedSegment, failedSegment] = segments;
	assert.ok(passedSegment && failedSegment);
	assert.ok(passedSegment.cells > failedSegment.cells);

	assert.deepEqual(ciBarSegments({ passed: 0, failed: 0, pending: 5, skipped: 0 }, 10), [
		{ status: "pending", cells: 10 },
	]);
	assert.deepEqual(ciBarSegments({ passed: 0, failed: 2, pending: 0, skipped: 1 }, 1), [
		{ status: "failed", cells: 1 },
	]);
	assert.deepEqual(ciBarSegments({ passed: 1000, failed: 1, pending: 0, skipped: 0 }, 4), [
		{ status: "passed", cells: 3 },
		{ status: "failed", cells: 1 },
	]);
});

test("checkStatusOf classifies every rollup entry shape", () => {
	const cases: Array<[Parameters<typeof checkStatusOf>[0], string]> = [
		[{ __typename: "CheckRun", status: "QUEUED" }, "pending"],
		[{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" }, "pending"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }, "passed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SKIPPED" }, "skipped"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "NEUTRAL" }, "skipped"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "CANCELLED" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "TIMED_OUT" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "ACTION_REQUIRED" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "STARTUP_FAILURE" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "STALE" }, "failed"],
		[{ __typename: "CheckRun", status: "COMPLETED", conclusion: "WEIRD_NEW_STATE" }, "pending"],
		[{ __typename: "CheckRun", status: "COMPLETED" }, "pending"],
		[{ __typename: "StatusContext", state: "SUCCESS" }, "passed"],
		[{ __typename: "StatusContext", state: "FAILURE" }, "failed"],
		[{ __typename: "StatusContext", state: "ERROR" }, "failed"],
		[{ __typename: "StatusContext", state: "EXPECTED" }, "pending"],
		[{ __typename: "StatusContext", state: "SKIPPED" }, "skipped"],
		[{ __typename: "StatusContext", state: "PENDING" }, "pending"],
	];
	for (const [check, expected] of cases) {
		assert.equal(checkStatusOf(check), expected, JSON.stringify(check));
	}
});

test("checksByStatus groups entries in card order without losing any", () => {
	const rollup = [
		{ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
		{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "FAILURE" },
		{ __typename: "CheckRun", name: "test", status: "IN_PROGRESS" },
		{ __typename: "CheckRun", name: "nightly", status: "COMPLETED", conclusion: "SKIPPED" },
		{ __typename: "StatusContext", context: "ci/external", state: "SUCCESS" },
		{ __typename: "CheckRun", name: "mystery", status: "COMPLETED", conclusion: "WEIRD" },
	];
	const grouped = checksByStatus(rollup);
	assert.deepEqual(Object.keys(grouped), ["passed", "failed", "pending", "skipped"]);
	assert.deepEqual(
		grouped.passed.map((check) => checkNameOf(check)),
		["build", "ci/external"],
	);
	assert.deepEqual(
		grouped.failed.map((check) => checkNameOf(check)),
		["lint"],
	);
	assert.deepEqual(
		grouped.pending.map((check) => checkNameOf(check)),
		["test", "mystery"],
	);
	assert.deepEqual(
		grouped.skipped.map((check) => checkNameOf(check)),
		["nightly"],
	);
	assert.equal(
		Object.values(grouped).reduce((total, entries) => total + entries.length, 0),
		rollup.length,
	);
	assert.deepEqual(summarizeChecks(rollup), {
		passed: grouped.passed.length,
		failed: grouped.failed.length,
		pending: grouped.pending.length,
		skipped: grouped.skipped.length,
	});
});

test("superseded cancelled entries collapse to the latest entry per check (#88)", () => {
	const cancelled: CheckEntry = {
		__typename: "CheckRun",
		name: "check",
		workflowName: "check",
		status: "COMPLETED",
		conclusion: "CANCELLED",
		startedAt: "2026-12-30T10:21:27Z",
		completedAt: "2026-12-30T10:21:28Z",
		detailsUrl: "https://github.com/owner/repo/actions/runs/111/job/1",
	};
	const succeeded: CheckEntry = {
		...cancelled,
		conclusion: "SUCCESS",
		startedAt: "2026-12-30T10:21:35Z",
		completedAt: "2026-12-30T10:22:29Z",
		detailsUrl: "https://github.com/owner/repo/actions/runs/222/job/2",
	};
	const lint: CheckEntry = { ...succeeded, name: "lint" };
	const rollup = [cancelled, succeeded, lint];
	assert.deepEqual(summarizeChecks(rollup), { passed: 2, failed: 0, pending: 0, skipped: 0 });
	assert.equal(ciStateOf(summarizeChecks(rollup)), "passing");
	const grouped = checksByStatus(rollup);
	assert.deepEqual(
		grouped.passed.map((check) => checkNameOf(check)),
		["check", "lint"],
	);
	assert.deepEqual(grouped.failed, []);
	// Array order must not resurrect the superseded entry: recency is by timestamp.
	assert.deepEqual(summarizeChecks([succeeded, cancelled, lint]), {
		passed: 2,
		failed: 0,
		pending: 0,
		skipped: 0,
	});
	// Slow-cancel: superseded entry completed after the successor did, but started earlier.
	const slowCancelled: CheckEntry = {
		...cancelled,
		startedAt: "2026-12-30T10:00:00Z",
		completedAt: "2026-12-30T10:30:00Z",
	};
	const fastSuccess: CheckEntry = {
		...succeeded,
		startedAt: "2026-12-30T10:05:00Z",
		completedAt: "2026-12-30T10:10:00Z",
	};
	assert.deepEqual(summarizeChecks([slowCancelled, fastSuccess]), {
		passed: 1,
		failed: 0,
		pending: 0,
		skipped: 0,
	});
	// A newer genuine failure still wins over an older success.
	const failedLater: CheckEntry = {
		...succeeded,
		conclusion: "FAILURE",
		startedAt: "2026-12-30T11:00:00Z",
		completedAt: "2026-12-30T11:01:00Z",
		detailsUrl: "https://github.com/owner/repo/actions/runs/333/job/3",
	};
	assert.deepEqual(summarizeChecks([succeeded, failedLater]), {
		passed: 0,
		failed: 1,
		pending: 0,
		skipped: 0,
	});
	// A pending successor supersedes a completed cancelled predecessor.
	const pendingLater: CheckEntry = {
		...cancelled,
		status: "IN_PROGRESS",
		conclusion: undefined,
		startedAt: "2026-12-30T10:25:00Z",
		completedAt: undefined,
	};
	assert.deepEqual(summarizeChecks([cancelled, pendingLater]), {
		passed: 0,
		failed: 0,
		pending: 1,
		skipped: 0,
	});
	// A queued successor has no startedAt yet but still supersedes its predecessor.
	const queuedLater: CheckEntry = {
		...cancelled,
		status: "QUEUED",
		conclusion: undefined,
		startedAt: undefined,
		completedAt: undefined,
	};
	assert.deepEqual(summarizeChecks([cancelled, queuedLater]), {
		passed: 0,
		failed: 0,
		pending: 1,
		skipped: 0,
	});
	// Rollup order must not resurrect the predecessor, and gh's zero-time
	// startedAt ("0001-01-01T00:00:00Z") counts as untimed too.
	assert.deepEqual(summarizeChecks([queuedLater, cancelled]), {
		passed: 0,
		failed: 0,
		pending: 1,
		skipped: 0,
	});
	assert.deepEqual(
		summarizeChecks([{ ...queuedLater, startedAt: "0001-01-01T00:00:00Z" }, cancelled]),
		{ passed: 0, failed: 0, pending: 1, skipped: 0 },
	);
	// Names differing only in whitespace are distinct checks (raw identity).
	assert.deepEqual(
		summarizeChecks([
			{ ...succeeded, name: "a  b" },
			{ ...succeeded, name: "a b" },
		]),
		{ passed: 2, failed: 0, pending: 0, skipped: 0 },
	);
	// Same display name in a different workflow is a distinct check.
	assert.deepEqual(summarizeChecks([succeeded, { ...succeeded, workflowName: "other" }]), {
		passed: 2,
		failed: 0,
		pending: 0,
		skipped: 0,
	});
});

test("rerunRunIdsOf ignores superseded cancelled runs but keeps a lone cancelled run (#88)", () => {
	const pr = {
		url: "https://github.com/owner/repo/pull/42",
		statusCheckRollup: [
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
		],
	} as unknown as Parameters<typeof rerunRunIdsOf>[0];
	assert.deepEqual(rerunRunIdsOf(pr), [], "superseded cancelled run is not a rerun target");
	assert.deepEqual(
		rerunRunIdsOf({
			url: pr.url,
			statusCheckRollup: pr.statusCheckRollup.slice(0, 1),
		} as unknown as Parameters<typeof rerunRunIdsOf>[0]),
		[111],
		"a lone cancelled check stays failed and rerunnable",
	);
});

test("parsePRView collapses superseded rollup entries (#88)", () => {
	const entry = (conclusion: string, startedAt: string, completedAt: string, run: number) => ({
		__typename: "CheckRun",
		name: "check",
		workflowName: "check",
		status: "COMPLETED",
		conclusion,
		startedAt,
		completedAt,
		detailsUrl: `https://github.com/owner/repo/actions/runs/${run}/job/1`,
	});
	const pr = parsePRView(
		JSON.stringify({
			...prViewBase,
			statusCheckRollup: [
				entry("CANCELLED", "2026-12-30T10:21:27Z", "2026-12-30T10:21:28Z", 111),
				entry("SUCCESS", "2026-12-30T10:21:35Z", "2026-12-30T10:22:29Z", 222),
			],
		}),
	);
	assert.equal(pr.statusCheckRollup.length, 1);
	assert.equal(pr.statusCheckRollup[0]?.conclusion, "SUCCESS");
});

test("checkNameOf and checkOutcomeOf render cleaned row text", () => {
	assert.equal(checkNameOf({ __typename: "CheckRun", name: "  build\tcheck  " }), "build check");
	assert.equal(checkNameOf({ __typename: "StatusContext", context: "ci/external" }), "ci/external");
	assert.equal(
		checkNameOf({ __typename: "CheckRun", name: "", context: "ci/external" }),
		"ci/external",
	);
	assert.equal(
		checkNameOf({ __typename: "CheckRun", name: "   ", context: "ci/external" }),
		"ci/external",
	);
	assert.equal(
		checkNameOf({ __typename: "CheckRun", name: "\u0007", context: "ci/external" }),
		"ci/external",
	);
	assert.equal(checkNameOf({ __typename: "CheckRun", name: "" }), "Unknown check");
	assert.equal(checkNameOf({}), "Unknown check");
	assert.equal(
		checkOutcomeOf({ __typename: "CheckRun", status: "COMPLETED", conclusion: "WEIRD" }),
		"COMPLETED · WEIRD",
	);
	assert.equal(checkOutcomeOf({ __typename: "StatusContext", state: "SUCCESS" }), "SUCCESS");
	assert.equal(checkOutcomeOf({ __typename: "CheckRun", status: "IN_PROGRESS" }), "IN_PROGRESS");
	assert.equal(checkOutcomeOf({}), "");
});

test("checkLinkOf accepts only clean https targets", () => {
	assert.equal(
		checkLinkOf({ detailsUrl: "https://github.com/owner/repo/actions/runs/1/job/2" }),
		"https://github.com/owner/repo/actions/runs/1/job/2",
	);
	assert.equal(
		checkLinkOf({ targetUrl: "https://status.example.com/builds/9" }),
		"https://status.example.com/builds/9",
	);
	assert.equal(
		checkLinkOf({
			targetUrl: "https://status.example.com/first",
			detailsUrl: "https://github.com/owner/repo/actions/runs/1/job/2",
		}),
		"https://status.example.com/first",
	);
	assert.equal(checkLinkOf({}), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "http://github.com/owner/repo/runs/1" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "https://user:pass@github.com/runs/1" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "https://github.com/runs/1 2" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "https://github.com/runs/\u0007bell" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "not a url" }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "javascript:alert(1)" }), undefined);
	assert.equal(
		checkLinkOf({
			targetUrl: "http://insecure.example/x",
			detailsUrl: "https://github.com/owner/repo/runs/1",
		}),
		"https://github.com/owner/repo/runs/1",
	);
	assert.equal(
		checkLinkOf({ targetUrl: "", detailsUrl: "https://github.com/owner/repo/runs/1" }),
		"https://github.com/owner/repo/runs/1",
	);
	assert.equal(
		checkLinkOf({ targetUrl: "   ", detailsUrl: "https://github.com/owner/repo/runs/1" }),
		"https://github.com/owner/repo/runs/1",
	);
	assert.equal(
		checkLinkOf({ targetUrl: "http://insecure.example/x", detailsUrl: "not a url" }),
		undefined,
	);
	assert.equal(checkLinkOf({ detailsUrl: " https://github.com/owner/repo/runs/1 " }), undefined);
	assert.equal(checkLinkOf({ detailsUrl: "\thttps://github.com/owner/repo/runs/1" }), undefined);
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

test("rerunRunIdsOf finds distinct failed Actions runs for the PR repository only", () => {
	const pr = {
		url: "https://github.com/Owner/Repo/pull/42",
		statusCheckRollup: [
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
				conclusion: "TIMED_OUT",
				detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/202?pr=42",
			},
			{
				__typename: "CheckRun",
				name: "build",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://github.com/owner/repo/actions/runs/202",
			},
			{
				__typename: "CheckRun",
				name: "passed",
				status: "COMPLETED",
				conclusion: "SUCCESS",
				detailsUrl: "https://github.com/owner/repo/actions/runs/303/job/1",
			},
			{
				__typename: "StatusContext",
				context: "external",
				state: "FAILURE",
				targetUrl: "https://github.com/owner/repo/actions/runs/404/job/1",
			},
			{
				__typename: "CheckRun",
				name: "external check",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://checks.example.com/owner/repo/actions/runs/505/job/1",
			},
			{
				__typename: "CheckRun",
				name: "other repo",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://github.com/other/repo/actions/runs/606/job/1",
			},
			{
				__typename: "CheckRun",
				name: "insecure",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "http://github.com/owner/repo/actions/runs/707/job/1",
			},
			{
				__typename: "CheckRun",
				name: "non-action url",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://github.com/owner/repo/runs/808",
			},
			{
				__typename: "CheckRun",
				name: "leading whitespace",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: " https://github.com/owner/repo/actions/runs/909/job/1",
			},
			{
				__typename: "CheckRun",
				name: "trailing whitespace",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://github.com/owner/repo/actions/runs/910/job/1 ",
			},
		],
	} as unknown as Parameters<typeof rerunRunIdsOf>[0];
	assert.deepEqual(rerunRunIdsOf(pr), [101, 202]);
	assert.deepEqual(
		rerunRunIdsOf({ ...pr, statusCheckRollup: [] }),
		[],
		"no failed checks means no rerun targets",
	);
	assert.deepEqual(
		rerunRunIdsOf({
			url: "https://github.com/owner/repo/pull/42",
			statusCheckRollup: [
				{
					__typename: "CheckRun",
					status: "COMPLETED",
					conclusion: "FAILURE",
					detailsUrl: "not a url",
				},
			],
		} as unknown as Parameters<typeof rerunRunIdsOf>[0]),
		[],
	);
});

test("checksStateSignature changes only when check state changes", () => {
	const failed = {
		__typename: "CheckRun",
		name: "lint",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/201",
	} satisfies CheckEntry;
	const other = {
		__typename: "CheckRun",
		name: "build",
		status: "COMPLETED",
		conclusion: "SUCCESS",
		detailsUrl: "https://github.com/owner/repo/actions/runs/202/job/301",
	} satisfies CheckEntry;
	const renamed = {
		...failed,
		detailsUrl: "https://github.com/owner/repo/actions/runs/102/job/201",
	};
	const pending = { ...failed, status: "IN_PROGRESS", conclusion: null };
	assert.equal(checksStateSignature([failed]), checksStateSignature([{ ...failed }]));
	assert.equal(
		checksStateSignature([failed, other]),
		checksStateSignature([other, failed]),
		"rollup order must not change the signature",
	);
	assert.notEqual(checksStateSignature([failed]), checksStateSignature([renamed]));
	assert.notEqual(checksStateSignature([failed]), checksStateSignature([pending]));
	assert.notEqual(checksStateSignature([failed]), checksStateSignature([]));
});

test("rerunActionState hides without targets and suppresses until cooldown plus fresh change", () => {
	const failed = {
		__typename: "CheckRun",
		name: "lint",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/101/job/201",
	};
	const unrelated = {
		__typename: "CheckRun",
		name: "other",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/owner/repo/actions/runs/202/job/301",
	};
	const pr = {
		url: "https://github.com/owner/repo/pull/42",
		statusCheckRollup: [failed, unrelated],
	} as unknown as Parameters<typeof rerunRunIdsOf>[0];
	const prKey = "dir\0https://github.com/owner/repo/pull/42";
	const guard: RerunGuard = {
		prKey,
		confirmedAt: 1000,
		baselineByRun: checksSignaturesForRuns(pr, [101]),
		inFlight: false,
	};
	const state = (patch: Record<string, unknown> = {}) =>
		rerunActionState({
			pr,
			prKey,
			guard,
			stale: false,
			now: 1000 + RERUN_COOLDOWN_MS,
			...patch,
		});

	assert.equal(rerunActionState({ pr: null, prKey: "", stale: false, now: 0 }), "hidden");
	assert.equal(
		rerunActionState({
			pr: { ...pr, statusCheckRollup: [{ __typename: "StatusContext", state: "FAILURE" }] },
			prKey,
			stale: false,
			now: 0,
		} as Parameters<typeof rerunActionState>[0]),
		"hidden",
	);
	assert.equal(state({ guard: undefined }), "enabled");
	assert.equal(state({ guard: { ...guard, inFlight: true }, now: 20_000 }), "disabled");
	assert.equal(state({ now: 1000 + RERUN_COOLDOWN_MS - 1 }), "disabled");
	assert.equal(state({ now: 1000 + RERUN_COOLDOWN_MS, stale: true }), "disabled");
	assert.equal(state({ now: 1000 + RERUN_COOLDOWN_MS }), "disabled");
	assert.equal(
		state({
			pr: {
				...pr,
				statusCheckRollup: [
					failed,
					{
						...unrelated,
						status: "IN_PROGRESS",
						conclusion: null,
						detailsUrl: `${unrelated.detailsUrl}?`,
					},
				],
			},
		}),
		"disabled",
		"an unrelated check changing must not resolve suppression for the accepted run",
	);
	assert.equal(
		state({ pr: { ...pr, statusCheckRollup: [unrelated, failed] } }),
		"disabled",
		"reordered rollup must remain suppressed",
	);
	const changed = [
		{
			__typename: "CheckRun",
			name: "lint",
			status: "IN_PROGRESS",
			conclusion: null,
			detailsUrl: "https://github.com/owner/repo/actions/runs/102/job/301",
		},
	];
	assert.equal(state({ pr: { ...pr, statusCheckRollup: changed } }), "hidden");
	assert.equal(
		state({
			pr: {
				...pr,
				statusCheckRollup: [
					{
						__typename: "CheckRun",
						name: "lint",
						status: "COMPLETED",
						conclusion: "FAILURE",
						detailsUrl: "https://github.com/owner/repo/actions/runs/102/job/301",
					},
				],
			},
		}),
		"enabled",
	);
	assert.equal(state({ prKey: "other-pr", now: 1000 + RERUN_COOLDOWN_MS }), "enabled");
});

const rerunPR = {
	url: "https://github.com/upstream/project/pull/42",
	statusCheckRollup: [
		{
			__typename: "CheckRun",
			name: "lint",
			status: "COMPLETED",
			conclusion: "FAILURE",
			detailsUrl: "https://github.com/upstream/project/actions/runs/101/job/201",
		},
		{
			__typename: "CheckRun",
			name: "test",
			status: "COMPLETED",
			conclusion: "FAILURE",
			detailsUrl: "https://github.com/upstream/project/actions/runs/101/job/202",
		},
		{
			__typename: "CheckRun",
			name: "build",
			status: "COMPLETED",
			conclusion: "TIMED_OUT",
			detailsUrl: "https://github.com/upstream/project/actions/runs/202/job/301",
		},
	],
} as unknown as Parameters<typeof rerunFailedRuns>[0];

test("rerunFailedRuns reruns each distinct failed run in order against the PR repository", async () => {
	const calls: Array<{ file: string; args: string[]; cwd: string }> = [];
	const result = await rerunFailedRuns(
		rerunPR,
		"/fork-checkout",
		new AbortController().signal,
		(async (file: string, args: string[], options: RunOptions) => {
			calls.push({ file, args, cwd: options.cwd });
			return "";
		}) as Execute,
	);
	assert.deepEqual(result, { requested: [101, 202], failed: [] });
	assert.deepEqual(calls, [
		{
			file: "gh",
			args: ["run", "rerun", "101", "--failed", "--repo", "github.com/upstream/project"],
			cwd: "/fork-checkout",
		},
		{
			file: "gh",
			args: ["run", "rerun", "202", "--failed", "--repo", "github.com/upstream/project"],
			cwd: "/fork-checkout",
		},
	]);
});

test("rerunFailedRuns qualifies non-default GitHub hosts", async () => {
	const enterprisePR = {
		url: "https://ghe.example.com/upstream/project/pull/42",
		statusCheckRollup: [
			{
				__typename: "CheckRun",
				name: "lint",
				status: "COMPLETED",
				conclusion: "FAILURE",
				detailsUrl: "https://ghe.example.com/upstream/project/actions/runs/303/job/401",
			},
		],
	} as unknown as Parameters<typeof rerunFailedRuns>[0];
	const calls: Array<{ args: string[] }> = [];
	const result = await rerunFailedRuns(enterprisePR, "/repo", new AbortController().signal, (async (
		_file: string,
		args: string[],
	) => {
		calls.push({ args });
		return "";
	}) as Execute);
	assert.deepEqual(result, { requested: [303], failed: [] });
	assert.deepEqual(calls, [
		{
			args: ["run", "rerun", "303", "--failed", "--repo", "ghe.example.com/upstream/project"],
		},
	]);
});

test("rerunFailedRuns reports partial and complete failures while continuing", async () => {
	const partialError = new Error("run 101 failed");
	const partial = await rerunFailedRuns(rerunPR, "/repo", new AbortController().signal, (async (
		_file: string,
		args: string[],
	) => {
		if (args[2] === "101") {
			throw partialError;
		}
		return "";
	}) as Execute);
	assert.deepEqual(partial, {
		requested: [202],
		failed: [{ runId: 101, error: partialError }],
	});

	const firstError = new Error("one down");
	const secondError = new Error("two down");
	const calls: number[] = [];
	const complete = await rerunFailedRuns(rerunPR, "/repo", new AbortController().signal, (async (
		_file: string,
		args: string[],
	) => {
		calls.push(Number(args[2]));
		throw args[2] === "101" ? firstError : secondError;
	}) as Execute);
	assert.deepEqual(calls, [101, 202], "must attempt every run after a failure");
	assert.deepEqual(complete, {
		requested: [],
		failed: [
			{ runId: 101, error: firstError },
			{ runId: 202, error: secondError },
		],
	});
});

test("rerunFailedRuns stops on abort without counting aborted calls as failures", async () => {
	let calls = 0;
	const before = await rerunFailedRuns(rerunPR, "/repo", AbortSignal.abort(), (async () => {
		calls++;
		return "";
	}) as Execute);
	assert.deepEqual(before, { requested: [], failed: [] });
	assert.equal(calls, 0);

	const controller = new AbortController();
	const during = await rerunFailedRuns(rerunPR, "/repo", controller.signal, (async () => {
		calls++;
		controller.abort();
		throw new Error("aborted");
	}) as Execute);
	assert.deepEqual(during, { requested: [], failed: [] });
	assert.equal(calls, 1, "must not continue after an aborted call");
});

test("mergeActionState is enabled only for a ready, fresh, not-in-flight PR", () => {
	const guard: MergeGuard = { inFlight: true };
	const state = (patch: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
		mergeActionState({ pr: summaryPR(patch), stale: false, ...extra });

	assert.equal(mergeActionState({ pr: null, stale: false }), "hidden");
	assert.equal(state({ headRefOid: "" }), "hidden", "an unbindable head must hide Merge");
	assert.equal(state({}, { stale: true }), "disabled");
	assert.equal(state({}, { guard }), "disabled");
	assert.equal(
		state({}, { guard: { inFlight: false } }),
		"disabled",
		"a settled guard still suppresses",
	);
	assert.equal(
		state({
			statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }],
		}),
		"hidden",
		"a failing rollup hides Merge even when the server state is CLEAN",
	);
	assert.equal(
		state({
			statusCheckRollup: [{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: "" }],
		}),
		"hidden",
		"a pending rollup hides Merge",
	);
	assert.equal(
		state({
			statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }],
		}),
		"enabled",
	);
	for (const [patch, expected] of mergeLineCases) {
		assert.equal(
			state(patch),
			expected === "Ready to merge" ? "enabled" : "hidden",
			JSON.stringify(patch),
		);
	}
});

test("mergeStateSignature changes with merge-relevant state only", () => {
	const base = mergeStateSignature(summaryPR({}));
	assert.equal(mergeStateSignature(summaryPR({})), base);
	assert.notEqual(mergeStateSignature(summaryPR({ mergeable: "UNKNOWN" })), base);
	assert.notEqual(mergeStateSignature(summaryPR({ reviewDecision: "CHANGES_REQUESTED" })), base);
	assert.notEqual(mergeStateSignature(summaryPR({ baseRefName: "production" })), base);
	assert.notEqual(mergeStateSignature(summaryPR({ headRefOid: "def456" })), base);
	assert.notEqual(
		mergeStateSignature(
			summaryPR({
				statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" }],
			}),
		),
		base,
	);
	assert.equal(
		mergeStateSignature(summaryPR({ title: "renamed", additions: 99 })),
		base,
		"irrelevant fields must not change the signature",
	);
});

test("mergePullRequest squash-merges the PR repository at the confirmed head", async () => {
	const calls: Array<{ file: string; args: string[]; cwd: string; signal: AbortSignal }> = [];
	const signal = new AbortController().signal;
	const execute = (async (file: string, args: string[], options: RunOptions) => {
		calls.push({ file, args, cwd: options.cwd, signal: options.signal });
		return args.includes("bbb222") ? "Pull request added to the merge queue" : "";
	}) as Execute;
	const first = await mergePullRequest(
		{ number: 42, url: "https://github.com/owner/repo/pull/42", headRefOid: "aaa111" },
		"/repo",
		signal,
		execute,
	);
	const second = await mergePullRequest(
		{ number: 7, url: "https://github.com/upstream/project/pull/7", headRefOid: "bbb222" },
		"/fork-checkout",
		signal,
		execute,
	);
	assert.equal(first, "");
	assert.match(
		second,
		/queue/i,
		"command output must surface so queued merges are not reported as merged",
	);
	assert.deepEqual(calls, [
		{
			file: "gh",
			args: [
				"pr",
				"merge",
				"42",
				"--match-head-commit",
				"aaa111",
				"--squash",
				"--repo",
				"github.com/owner/repo",
			],
			cwd: "/repo",
			signal,
		},
		{
			file: "gh",
			args: [
				"pr",
				"merge",
				"7",
				"--match-head-commit",
				"bbb222",
				"--squash",
				"--repo",
				"github.com/upstream/project",
			],
			cwd: "/fork-checkout",
			signal,
		},
	]);
});

test("mergePullRequest skips aborted calls and propagates failures", async () => {
	let calls = 0;
	const counting = (async () => {
		calls++;
		return "";
	}) as Execute;
	await mergePullRequest(
		{ number: 42, url: "https://github.com/owner/repo/pull/42", headRefOid: "aaa111" },
		"/repo",
		AbortSignal.abort(),
		counting,
	);
	assert.equal(calls, 0);
	const failure = new Error("merge failed");
	await assert.rejects(
		mergePullRequest(
			{ number: 42, url: "https://github.com/owner/repo/pull/42", headRefOid: "aaa111" },
			"/repo",
			new AbortController().signal,
			(async () => {
				throw failure;
			}) as Execute,
		),
		(error: unknown) => error === failure,
	);
	await assert.rejects(
		mergePullRequest(
			{ number: 42, url: "not a url", headRefOid: "aaa111" },
			"/repo",
			new AbortController().signal,
			counting,
		),
		/Invalid pull request URL/,
	);
	assert.equal(calls, 0);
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
					comments: {
						totalCount: 1,
						nodes: [
							{
								author: { login: "alice" },
								createdAt: "2026-09-10T12:00:00Z",
								body: "General comment",
							},
						],
					},
					reviews: {
						totalCount: 2,
						nodes: [
							{
								author: { login: "bob" },
								state: "APPROVED",
								createdAt: "2026-09-10T12:01:00Z",
								body: "LGTM",
							},
							{
								author: { login: "carol" },
								state: "COMMENTED",
								createdAt: "2026-09-10T12:02:00Z",
								body: "Note",
							},
						],
					},
					reviewThreads: {
						totalCount: 1,
						nodes: [
							{
								isResolved: false,
								path: "src/app.ts",
								comments: {
									totalCount: 1,
									nodes: [
										{
											author: { login: "dave" },
											createdAt: "2026-09-10T12:03:00Z",
											body: "Please fix",
										},
									],
								},
							},
						],
					},
				},
			},
		},
	});
}

type MonitorHarness = {
	monitor: Monitor;
	states: Snapshot[];
	ghCalls: number;
	detailCalls: number;
	setBranch: (branch: string) => void;
	setFailure: (failure: unknown) => void;
	setList: (entries: unknown[]) => void;
	setDetailText: (value: string | undefined) => void;
	setDetailFailure: (failure: unknown) => void;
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
	let detailCalls = 0;
	let detailText: string | undefined;
	let detailFailure: unknown;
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
				if (args.join(" ").includes("commits(last: 1)")) {
					detailCalls++;
					if (detailFailure) {
						throw detailFailure;
					}
					return detailText ?? detailPayload([detailNode]);
				}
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
		get detailCalls() {
			return detailCalls;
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
		setDetailText: (value: string | undefined) => {
			detailText = value;
		},
		setDetailFailure: (value: unknown) => {
			detailFailure = value;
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

test("monitor publishes preview data and retains it when refresh fails", async () => {
	const harness = setupMonitor();
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	const pr = state(harness).pr;
	assert.ok(pr);
	assert.equal(pr.unresolvedThreads, 1);
	assert.equal(pr.totalComments, 4);
	assert.deepEqual(pr.preview.comments, [
		{
			author: "alice",
			createdAt: "2026-09-10T12:00:00Z",
			body: "General comment",
		},
	]);
	assert.equal(pr.preview.reviews[0]?.state, "APPROVED");
	assert.equal(pr.preview.threads[0]?.path, "src/app.ts");
	assert.equal(pr.preview.threads[0]?.comments[0]?.body, "Please fix");
	assert.deepEqual(pr.preview.totals, { comments: 1, reviews: 2, threads: 1 });
	harness.setFailure(new Error("network down"));
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	const stale = state(harness);
	assert.equal(stale.error, "PR refresh failed");
	assert.equal(stale.pr?.preview.comments[0]?.body, "General comment");
	assert.equal(stale.pr?.preview.reviews[0]?.state, "APPROVED");
	assert.equal(stale.pr?.preview.threads[0]?.path, "src/app.ts");
	harness.monitor.stop();
});

test("monitor fetches check detail only for failed check runs and attaches it", async () => {
	const failedRun = {
		__typename: "CheckRun",
		name: "check",
		workflowName: "CI",
		status: "COMPLETED",
		conclusion: "FAILURE",
		detailsUrl: "https://github.com/o/r/actions/runs/1/job/222",
	};
	const harness = setupMonitor();
	harness.setList([{ ...monitorBase, statusCheckRollup: [failedRun] }]);
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.detailCalls, 1);
	const attached = state(harness).pr?.statusCheckRollup[0];
	assert.equal(attached?.failedStep, "Run checks");
	assert.equal(attached?.annotations?.[0]?.message, "Process completed with exit code 1.");
	assert.equal(attached?.annotationTotal, 5);
	harness.setList([
		{
			...monitorBase,
			statusCheckRollup: [{ ...failedRun, conclusion: "SUCCESS" }],
		},
	]);
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.detailCalls, 1, "green rollups must not fetch detail");
	assert.equal(state(harness).pr?.statusCheckRollup[0]?.failedStep, undefined);
	harness.setList([
		{
			...monitorBase,
			statusCheckRollup: [
				{ __typename: "StatusContext", context: "ci/external", state: "FAILURE" },
			],
		},
	]);
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.detailCalls, 1, "StatusContext-only failures must not fetch detail");
	assert.equal(state(harness).error, "");
	harness.monitor.stop();
});

test("monitor publishes gloss-only rows when the check detail fetch fails or is malformed", async () => {
	const harness = setupMonitor();
	harness.setList([
		{
			...monitorBase,
			statusCheckRollup: [
				{
					__typename: "CheckRun",
					name: "check",
					workflowName: "CI",
					status: "COMPLETED",
					conclusion: "FAILURE",
					startedAt: "2026-09-10T12:00:00Z",
					completedAt: "2026-09-10T12:12:00Z",
					detailsUrl: "https://github.com/o/r/actions/runs/1/job/222",
				},
			],
		},
	]);
	harness.setDetailFailure(new Error("detail down"));
	harness.monitor.tick();
	await harness.flush();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.detailCalls, 1);
	assert.equal(state(harness).error, "", "detail failure must not mark the snapshot stale");
	const degraded = state(harness).pr?.statusCheckRollup[0];
	assert.equal(degraded?.workflowName, "CI");
	assert.equal(degraded?.annotations, undefined);
	assert.equal(degraded?.failedStep, undefined);
	harness.setDetailFailure(undefined);
	harness.setDetailText("{}");
	harness.monitor.tick(true);
	await harness.flush();
	await harness.flush();
	await harness.flush();
	assert.equal(harness.detailCalls, 2);
	assert.equal(state(harness).error, "");
	assert.equal(state(harness).pr?.statusCheckRollup[0]?.annotations, undefined);
	harness.monitor.stop();
});

test("monitor discards late check detail from a stale cycle", async () => {
	let cwd = "/repo-a";
	let branch = "feature";
	const states: Snapshot[] = [];
	const waiting: { resolve: (value: string) => void }[] = [];
	const monitor = createMonitor({
		directory: () => cwd,
		publish: (value) => {
			states.push(value);
		},
		execute: (async (file: string, args: string[], { cwd: callCwd }: RunOptions) => {
			if (file === "git") {
				return `${callCwd}\n${branch}\n`;
			}
			if (args.includes("graphql")) {
				if (args.join(" ").includes("commits(last: 1)")) {
					return new Promise<string>((resolve) => {
						waiting.push({ resolve });
					});
				}
				return monitorCounts();
			}
			return monitorList([
				{
					...monitorBase,
					statusCheckRollup: [
						{
							__typename: "CheckRun",
							name: "check",
							status: "COMPLETED",
							conclusion: "FAILURE",
							detailsUrl: "https://github.com/o/r/actions/runs/1/job/222",
						},
					],
				},
			]);
		}) as Execute,
	});
	const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
	monitor.tick();
	for (let i = 0; i < 10 && waiting.length === 0; i++) {
		await flush();
	}
	assert.equal(waiting.length, 1, "detail fetch should be in flight");
	branch = "next";
	cwd = "/repo-b";
	monitor.tick();
	await flush();
	await flush();
	const pendingDetail = waiting[0];
	assert.ok(pendingDetail);
	pendingDetail.resolve(detailPayload([detailNode]));
	for (let i = 0; i < 5; i++) {
		await flush();
	}
	assert.equal(
		states.some((entry) => entry.pr?.statusCheckRollup[0]?.failedStep !== undefined),
		false,
		"late detail from the stale cycle must never publish",
	);
	monitor.stop();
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
