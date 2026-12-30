import { execFile } from "node:child_process";

export type CheckEntry = {
	__typename?: string;
	name?: string;
	context?: string;
	state?: string | null;
	status?: string | null;
	conclusion?: string | null;
	detailsUrl?: string;
	targetUrl?: string;
	workflowName?: string;
	startedAt?: string;
	completedAt?: string;
	annotations?: CheckAnnotation[];
	annotationTotal?: number;
	failedStep?: string;
};

export type CheckAnnotationLevel = "FAILURE" | "WARNING" | "NOTICE" | "NEUTRAL";

export type CheckAnnotation = {
	level: CheckAnnotationLevel;
	title?: string;
	message: string;
	path?: string;
};

export type CheckDetail = {
	detailsUrl?: string;
	databaseId?: number;
	annotations: CheckAnnotation[];
	annotationTotal: number;
	failedStep?: string;
};

// gh enum fields, with the fallbacks parsePRView normalizes unknowns to.
const REVIEW_DECISIONS = ["APPROVED", "CHANGES_REQUESTED", "REVIEW_REQUIRED", ""] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

const MERGE_STATE_STATUSES = [
	"BEHIND",
	"BLOCKED",
	"CLEAN",
	"DIRTY",
	"DRAFT",
	"HAS_HOOKS",
	"UNKNOWN",
	"UNSTABLE",
] as const;
export type MergeStateStatus = (typeof MERGE_STATE_STATUSES)[number];

const MERGEABLE_STATES = ["MERGEABLE", "CONFLICTING", "UNKNOWN"] as const;
export type Mergeable = (typeof MERGEABLE_STATES)[number];

export type PreviewComment = {
	author: string;
	createdAt: string;
	body: string;
};

export type PreviewReview = PreviewComment & {
	state: string;
};

export type PreviewThread = {
	path: string;
	isResolved: boolean;
	comments: PreviewComment[];
	totalComments: number;
};

export type CommentPreview = {
	comments: PreviewComment[];
	reviews: PreviewReview[];
	threads: PreviewThread[];
	totals: {
		comments: number;
		reviews: number;
		threads: number;
	};
};

export type PreviewMode = "unresolved" | "threads" | "all";

export type PullRequest = {
	number: number;
	url: string;
	title: string;
	state: "OPEN" | "CLOSED" | "MERGED";
	isDraft: boolean;
	headRefName: string;
	headRefOid: string;
	baseRefName: string;
	additions: number;
	deletions: number;
	changedFiles: number;
	updatedAt: string;
	mergeStateStatus: MergeStateStatus;
	mergeable: Mergeable;
	reviewDecision: ReviewDecision;
	statusCheckRollup: CheckEntry[];
	unresolvedThreads: number;
	totalComments: number;
	preview: CommentPreview;
};

type BasePullRequest = Omit<PullRequest, "unresolvedThreads" | "totalComments" | "preview">;

export type FetchErrorKind =
	"absent" | "cli-missing" | "auth" | "rate-limit" | "no-github-remote" | "refresh-failed";

export const PR_LIST_FIELDS = [
	"url",
	"number",
	"title",
	"state",
	"isDraft",
	"additions",
	"deletions",
	"changedFiles",
	"headRefName",
	"headRefOid",
	"baseRefName",
	"mergeable",
	"mergeStateStatus",
	"reviewDecision",
	"statusCheckRollup",
	"updatedAt",
	"isCrossRepository",
	"headRepository",
].join(",");

// --- subprocess execution ---

const REPO_ENV_KEYS = [
	"GH_REPO",
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_COMMON_DIR",
	"GIT_INDEX_FILE",
] as const;

export type RunOptions = {
	cwd: string;
	signal: AbortSignal;
	input?: string;
	timeoutMs?: number;
	maxBuffer?: number;
};

const DEFAULT_MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const PR_LIST_MAX_BUFFER_BYTES = 32 * 1024 * 1024;
const COMMENT_DATA_MAX_BUFFER_BYTES = 32 * 1024 * 1024;

export function run(
	file: string,
	args: string[],
	{ cwd, signal, input, timeoutMs = 15_000, maxBuffer = DEFAULT_MAX_BUFFER_BYTES }: RunOptions,
): Promise<string> {
	return new Promise((resolve, reject) => {
		const env: NodeJS.ProcessEnv = {
			...process.env,
			GH_PROMPT_DISABLED: "1",
			GIT_TERMINAL_PROMPT: "0",
			NO_COLOR: "1",
		};
		// A launching shell's overrides must not select another worktree or repository.
		for (const key of REPO_ENV_KEYS) {
			delete env[key];
		}
		const child = execFile(
			file,
			args,
			{ cwd, env, signal, timeout: timeoutMs, maxBuffer },
			(error, stdout, stderr) => {
				if (error) {
					reject(Object.assign(error, { stderr }));
				} else {
					resolve(stdout);
				}
			},
		);
		child.stdin?.on("error", () => {});
		child.stdin?.end(input);
	});
}

export type Execute = typeof run;

export type Repo = {
	root: string;
	branch: string;
};

export async function detectRepo(
	directory: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<Repo | null> {
	try {
		const out = await execute("git", ["rev-parse", "--show-toplevel", "--abbrev-ref", "HEAD"], {
			cwd: directory,
			signal,
		});
		const [root, branch] = out.trim().split("\n");
		if (!root || !branch) {
			return null;
		}
		return { root, branch };
	} catch {
		return null;
	}
}

export function parseGitHubRemoteRepo(url: string): string | null {
	const value = url.trim();
	if (!value) {
		return null;
	}
	// Keep the host in the identity so remotes on other hosts (for example a
	// GitLab mirror) cannot match a GitHub pull request by owner and name alone.
	let host = "";
	let path = "";
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) {
		try {
			const parsed = new URL(value);
			host = parsed.hostname;
			path = parsed.pathname;
		} catch {
			return null;
		}
	} else {
		const match = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(value);
		if (!match?.[1] || !match[2]) {
			return null;
		}
		host = match[1];
		path = match[2];
	}
	if (!host) {
		return null;
	}
	const normalized = path.replace(/^\/+/, "").replace(/\/+$/, "");
	const parts = normalized.split("/");
	if (parts.length !== 2) {
		return null;
	}
	const owner = parts[0];
	if (!owner) {
		return null;
	}
	const repo = parts[1]?.replace(/\.git$/, "");
	if (!repo) {
		return null;
	}
	return `${host.toLowerCase()}/${owner}/${repo}`;
}

function sameRepoName(left: string, right: string): boolean {
	return left.toLowerCase() === right.toLowerCase();
}

function parseConfigEntry(line: string): { key: string; value: string } | null {
	const space = line.indexOf(" ");
	if (space < 1) {
		return null;
	}
	return { key: line.slice(0, space), value: line.slice(space + 1).trim() };
}

export type TrackedRepository =
	{ status: "none" } | { status: "unresolved" } | { status: "resolved"; repository: string };

type TrackedRepositoryConfig =
	{ status: "none" } | { status: "direct"; value: string } | { status: "remote"; name: string };

function parseTrackedRepositoryConfig(output: string, branch: string): TrackedRepositoryConfig {
	const remotes = new Set<string>();
	let branchRemote = "";
	for (const line of output.split("\n")) {
		const entry = parseConfigEntry(line);
		if (!entry) {
			continue;
		}
		if (entry.key === `branch.${branch}.remote`) {
			branchRemote = entry.value;
		}
		const remote = /^remote\.(.+)\.url$/.exec(entry.key);
		if (remote?.[1]) {
			remotes.add(remote[1]);
		}
	}
	if (!branchRemote || branchRemote === ".") {
		return { status: "none" };
	}
	if (remotes.has(branchRemote)) {
		return { status: "remote", name: branchRemote };
	}
	// branch.<name>.remote is normally a remote name, but tools such as
	// `gh pr checkout` can store a URL directly for a fork PR branch.
	return { status: "direct", value: branchRemote };
}

function hasExitCode(error: unknown, code: number): boolean {
	return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

export async function detectTrackedRepository(
	directory: string,
	branch: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<TrackedRepository> {
	let out: string;
	try {
		out = await execute(
			"git",
			["config", "--get-regexp", "^(branch\\..*\\.remote|remote\\..*\\.url)$"],
			{ cwd: directory, signal },
		);
	} catch (error) {
		// git config exits 1 when no keys match; other failures are operational.
		if (hasExitCode(error, 1)) {
			return { status: "none" };
		}
		throw error;
	}
	const config = parseTrackedRepositoryConfig(out, branch);
	if (config.status === "none") {
		return { status: "none" };
	}
	let url: string;
	if (config.status === "direct") {
		url = config.value;
	} else {
		try {
			// Resolve the effective URL so Git's url.<base>.insteadOf rules apply.
			url = await execute("git", ["remote", "get-url", config.name], {
				cwd: directory,
				signal,
			});
		} catch (error) {
			if (hasExitCode(error, 2)) {
				return { status: "unresolved" };
			}
			throw error;
		}
	}
	const repository = parseGitHubRemoteRepo(url);
	return repository ? { status: "resolved", repository } : { status: "unresolved" };
}

export async function fetchActivePR(
	directory: string,
	branch: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<string> {
	return execute(
		"gh",
		[
			"pr",
			"list",
			"--state",
			"open",
			"--head",
			branch,
			"--limit",
			"1000",
			"--json",
			PR_LIST_FIELDS,
		],
		{ cwd: directory, signal, maxBuffer: PR_LIST_MAX_BUFFER_BYTES },
	);
}

export const DETAIL_CONTEXT_LIMIT = 100;
export const DETAIL_ANNOTATION_LIMIT = 3;
export const DETAIL_STEP_LIMIT = 20;
export const DETAIL_PAGE_LIMIT = 3;

const DETAIL_MESSAGE_LIMIT = 300;

export const COMMENT_PAGE_SIZE = 100;
export const REVIEW_PAGE_SIZE = 100;
export const THREAD_PAGE_SIZE = 100;
export const THREAD_COMMENT_PAGE_SIZE = 50;

type CountsQueryPages = {
	comments: number;
	reviews: number;
	threads: number;
	threadComments: number;
};

const FULL_COUNT_PAGES: CountsQueryPages = {
	comments: COMMENT_PAGE_SIZE,
	reviews: REVIEW_PAGE_SIZE,
	threads: THREAD_PAGE_SIZE,
	threadComments: THREAD_COMMENT_PAGE_SIZE,
};

// When bodies push the full response past the output buffer, retry with at
// most 102 bodies while keeping thread resolution data for the first page.
const FALLBACK_COUNT_PAGES: CountsQueryPages = {
	...FULL_COUNT_PAGES,
	comments: 1,
	reviews: 1,
	threadComments: 1,
};

function countsQueryWithPages(ref: PRRef, pages: CountsQueryPages): string {
	if (!Number.isInteger(ref.number) || ref.number < 1) {
		throw new Error("Invalid PR number");
	}
	return `query {
		repository(owner: ${JSON.stringify(ref.owner)}, name: ${JSON.stringify(ref.repo)}) {
			pullRequest(number: ${ref.number}) {
				comments(first: ${pages.comments}) {
					totalCount
					nodes { author { login } createdAt body }
				}
				reviews(first: ${pages.reviews}) {
					totalCount
					nodes { author { login } state createdAt body }
				}
				reviewThreads(first: ${pages.threads}) {
					totalCount
					nodes {
						isResolved
						path
						comments(first: ${pages.threadComments}) {
							totalCount
							nodes { author { login } createdAt body }
						}
					}
				}
			}
		}
	}`;
}

export function countsQuery(ref: PRRef): string {
	return countsQueryWithPages(ref, FULL_COUNT_PAGES);
}

function isOutputOverflow(error: unknown): boolean {
	if (!isRecord(error)) {
		return false;
	}
	return (
		error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ||
		/maxBuffer length exceeded/i.test(String(error.message ?? ""))
	);
}

async function executeCountsQuery(
	query: string,
	directory: string,
	signal: AbortSignal,
	execute: Execute,
): Promise<string> {
	return execute("gh", ["api", "graphql", "-f", `query=${query}`], {
		cwd: directory,
		signal,
		maxBuffer: COMMENT_DATA_MAX_BUFFER_BYTES,
	});
}

export async function fetchCounts(
	ref: PRRef,
	directory: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<string> {
	try {
		return await executeCountsQuery(countsQuery(ref), directory, signal, execute);
	} catch (error) {
		if (signal.aborted || !isOutputOverflow(error)) {
			throw error;
		}
		return executeCountsQuery(
			countsQueryWithPages(ref, FALLBACK_COUNT_PAGES),
			directory,
			signal,
			execute,
		);
	}
}

export function checkDetailsQuery(ref: PRRef, after?: string): string {
	if (!Number.isInteger(ref.number) || ref.number < 1) {
		throw new Error("Invalid PR number");
	}
	const cursor = after ? `, after: ${JSON.stringify(after)}` : "";
	return `query {
		repository(owner: ${JSON.stringify(ref.owner)}, name: ${JSON.stringify(ref.repo)}) {
			pullRequest(number: ${ref.number}) {
				commits(last: 1) {
					nodes {
						commit {
							statusCheckRollup {
								contexts(first: ${DETAIL_CONTEXT_LIMIT}${cursor}) {
									pageInfo { hasNextPage endCursor }
									nodes {
										__typename
										... on CheckRun {
											databaseId
											detailsUrl
											annotations(first: ${DETAIL_ANNOTATION_LIMIT}) {
												totalCount
												nodes { annotationLevel title message path }
											}
											steps(first: ${DETAIL_STEP_LIMIT}) {
												nodes { name conclusion number }
											}
										}
									}
								}
							}
						}
					}
				}
			}
		}
	}`;
}

const CHECK_ANNOTATION_LEVELS: CheckAnnotationLevel[] = ["FAILURE", "WARNING", "NOTICE", "NEUTRAL"];

function cleanDetailText(value: unknown): string {
	return typeof value === "string" ? clean(cleanBody(value)) : "";
}

function parseCheckAnnotation(entry: unknown): CheckAnnotation | undefined {
	if (!isRecord(entry)) {
		return undefined;
	}
	const message = cleanDetailText(entry.message).slice(0, DETAIL_MESSAGE_LIMIT);
	if (!message) {
		return undefined;
	}
	const level = CHECK_ANNOTATION_LEVELS.includes(entry.annotationLevel as CheckAnnotationLevel)
		? (entry.annotationLevel as CheckAnnotationLevel)
		: "FAILURE";
	const annotation: CheckAnnotation = { level, message };
	const title = cleanDetailText(entry.title).slice(0, DETAIL_MESSAGE_LIMIT);
	if (title) {
		annotation.title = title;
	}
	const path = typeof entry.path === "string" ? clean(entry.path) : "";
	if (path) {
		annotation.path = path;
	}
	return annotation;
}

function parseCheckAnnotations(value: unknown): { annotations: CheckAnnotation[]; total: number } {
	if (!isRecord(value) || !Array.isArray(value.nodes)) {
		return { annotations: [], total: 0 };
	}
	const annotations = value.nodes
		.map((entry) => parseCheckAnnotation(entry))
		.filter((entry): entry is CheckAnnotation => entry !== undefined)
		.slice(0, DETAIL_ANNOTATION_LIMIT);
	const total =
		typeof value.totalCount === "number" &&
		Number.isInteger(value.totalCount) &&
		value.totalCount >= 0
			? value.totalCount
			: annotations.length;
	return { annotations, total };
}

function failedStepCandidate(entry: unknown): { name: string; number?: number } | undefined {
	if (!isRecord(entry) || entry.conclusion !== "FAILURE") {
		return undefined;
	}
	const name = cleanDetailText(entry.name);
	if (!name) {
		return undefined;
	}
	const number =
		typeof entry.number === "number" && Number.isInteger(entry.number) ? entry.number : undefined;
	return { name, number };
}

function parseFailedStep(value: unknown): string | undefined {
	if (!isRecord(value) || !Array.isArray(value.nodes)) {
		return undefined;
	}
	let best: { name: string; number?: number } | undefined;
	for (const entry of value.nodes) {
		const candidate = failedStepCandidate(entry);
		if (!candidate) {
			continue;
		}
		if (
			!best ||
			(candidate.number !== undefined &&
				(best.number === undefined || candidate.number < best.number))
		) {
			best = candidate;
		}
	}
	return best?.name;
}

function parseDetailDatabaseId(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isInteger(value) && value > 0) {
		return value;
	}
	if (typeof value === "string" && /^\d+$/.test(value)) {
		const parsed = Number(value);
		return parsed > 0 ? parsed : undefined;
	}
	return undefined;
}

type CheckDetailsPage = {
	details: CheckDetail[];
	hasNextPage: boolean;
	endCursor?: string;
};

export function parseCheckDetails(text: string): CheckDetail[] {
	return parseCheckDetailsPage(text).details;
}

function parseCheckDetailsPage(text: string): CheckDetailsPage {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("Invalid check details response: not JSON");
	}
	const root = asRecord(data, "Invalid check details response");
	const payload = asRecord(root.data, "Invalid check details response: data");
	const repository = asRecord(payload.repository, "Invalid check details response: repository");
	const pr = asRecord(repository.pullRequest, "Invalid check details response: pullRequest");
	const commits = asRecord(pr.commits, "Invalid check details response: commits");
	if (!Array.isArray(commits.nodes)) {
		throw new Error("Invalid check details response: commits nodes");
	}
	if (commits.nodes.length === 0) {
		return { details: [], hasNextPage: false };
	}
	const firstCommit = asRecord(commits.nodes[0], "Invalid check details response: commit");
	const commit = asRecord(firstCommit.commit, "Invalid check details response: commit");
	const rollup = asRecord(commit.statusCheckRollup, "Invalid check details response: rollup");
	const contexts = asRecord(rollup.contexts, "Invalid check details response: contexts");
	if (!Array.isArray(contexts.nodes)) {
		throw new Error("Invalid check details response: contexts nodes");
	}
	const pageInfo = isRecord(contexts.pageInfo) ? contexts.pageInfo : {};
	const endCursor =
		typeof pageInfo.endCursor === "string" && pageInfo.endCursor ? pageInfo.endCursor : undefined;
	return {
		details: contexts.nodes
			.map((entry) => parseDetailNode(entry))
			.filter((entry): entry is CheckDetail => entry !== undefined),
		hasNextPage: pageInfo.hasNextPage === true,
		endCursor,
	};
}

function parseDetailNode(entry: unknown): CheckDetail | undefined {
	if (!isRecord(entry) || entry.__typename !== "CheckRun") {
		return undefined;
	}
	const { annotations, total } = parseCheckAnnotations(entry.annotations);
	const detail: CheckDetail = {
		annotations,
		annotationTotal: total,
	};
	const detailsUrl = typeof entry.detailsUrl === "string" ? entry.detailsUrl.trim() : "";
	if (detailsUrl) {
		detail.detailsUrl = detailsUrl;
	}
	const databaseId = parseDetailDatabaseId(entry.databaseId);
	if (databaseId !== undefined) {
		detail.databaseId = databaseId;
	}
	const failedStep = parseFailedStep(entry.steps);
	if (failedStep) {
		detail.failedStep = failedStep;
	}
	return detail;
}

export async function fetchCheckDetails(
	ref: PRRef,
	directory: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<CheckDetail[]> {
	const details: CheckDetail[] = [];
	let after: string | undefined;
	for (let page = 0; page < DETAIL_PAGE_LIMIT; page++) {
		let parsedPage: CheckDetailsPage;
		try {
			const text = await execute(
				"gh",
				["api", "graphql", "-f", `query=${checkDetailsQuery(ref, after)}`],
				{
					cwd: directory,
					signal,
					maxBuffer: COMMENT_DATA_MAX_BUFFER_BYTES,
				},
			);
			parsedPage = parseCheckDetailsPage(text);
		} catch {
			break;
		}
		details.push(...parsedPage.details);
		if (!parsedPage.hasNextPage || !parsedPage.endCursor) {
			break;
		}
		after = parsedPage.endCursor;
	}
	return details;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
	if (!isRecord(value)) {
		throw new Error(label);
	}
	return value;
}

function asString(data: Record<string, unknown>, key: string): string {
	const value = data[key];
	if (typeof value !== "string") {
		throw new Error(`Invalid PR response: ${key}`);
	}
	return value;
}

function optionalString(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

export function clean(value: unknown): string {
	return (
		String(value ?? "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: strip terminal controls and bidi overrides from host-provided text.
			.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ")
			.replace(/\s+/g, " ")
			.trim()
	);
}

export function cleanBody(value: unknown): string {
	return (
		String(value ?? "")
			.replace(/\r\n?/g, "\n")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: strip OSC escape sequences from untrusted comment bodies.
			.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: strip CSI and short escape sequences from untrusted comment bodies.
			.replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|[@-_])/g, "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: strip remaining terminal controls and bidi overrides while keeping tabs and newlines.
			.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "")
			.trim()
	);
}

export type PRRef = {
	owner: string;
	repo: string;
	number: number;
};

export function splitPRUrl(url: string): PRRef {
	const parsed = new URL(url);
	if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
		throw new Error("Invalid PR URL");
	}
	const match = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)$/.exec(parsed.pathname);
	if (!match) {
		throw new Error("Invalid PR URL");
	}
	const [, owner, repo, num] = match;
	if (!owner || !repo || !num) {
		throw new Error("Invalid PR URL");
	}
	return { owner, repo, number: Number(num) };
}

function asNonNegativeInt(value: unknown, label: string): number {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
		throw new Error(`Invalid PR response: ${label}`);
	}
	return value;
}

function asPositiveInt(value: unknown, label: string): number {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
		throw new Error(`Invalid PR response: ${label}`);
	}
	return value;
}

function parsePRData(data: unknown): BasePullRequest {
	if (!isRecord(data)) {
		throw new Error("Invalid PR response");
	}
	const number = asPositiveInt(data.number, "number");
	if (data.state !== "OPEN" && data.state !== "CLOSED" && data.state !== "MERGED") {
		throw new Error("Invalid PR response: state");
	}
	const url = asString(data, "url");
	const parts = splitPRUrl(url);
	if (parts.number !== number) {
		throw new Error("Invalid PR response: url number mismatch");
	}
	if (typeof data.isDraft !== "boolean") {
		throw new Error("Invalid PR response: isDraft");
	}
	if (!Array.isArray(data.statusCheckRollup)) {
		throw new Error("Invalid PR response: statusCheckRollup");
	}
	const rollup: CheckEntry[] = [];
	for (const entry of data.statusCheckRollup) {
		if (isRecord(entry)) {
			rollup.push({
				__typename: optionalString(entry.__typename),
				name: optionalString(entry.name),
				context: optionalString(entry.context),
				state: optionalString(entry.state),
				status: optionalString(entry.status),
				conclusion: optionalString(entry.conclusion),
				detailsUrl: optionalString(entry.detailsUrl),
				targetUrl: optionalString(entry.targetUrl),
				workflowName: optionalString(entry.workflowName),
				startedAt: optionalString(entry.startedAt),
				completedAt: optionalString(entry.completedAt),
			});
		}
	}
	return {
		number,
		url,
		title: asString(data, "title"),
		state: data.state,
		isDraft: data.isDraft,
		headRefName: asString(data, "headRefName"),
		headRefOid: optionalString(data.headRefOid) ?? "",
		baseRefName: asString(data, "baseRefName"),
		additions: asNonNegativeInt(data.additions, "additions"),
		deletions: asNonNegativeInt(data.deletions, "deletions"),
		changedFiles: asNonNegativeInt(data.changedFiles, "changedFiles"),
		updatedAt: asString(data, "updatedAt"),
		mergeStateStatus: oneOf(data.mergeStateStatus, MERGE_STATE_STATUSES, "UNKNOWN"),
		mergeable: oneOf(data.mergeable, MERGEABLE_STATES, "UNKNOWN"),
		reviewDecision: oneOf(data.reviewDecision, REVIEW_DECISIONS, ""),
		statusCheckRollup: latestChecksOf(rollup),
	};
}

export function parsePRView(text: string): BasePullRequest {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("Invalid PR response: not JSON");
	}
	return parsePRData(data);
}

function isMatchingActivePR(
	entry: Record<string, unknown>,
	branch: string,
	trackedHeadRepository: TrackedRepository,
): boolean {
	if (entry.state !== "OPEN" || entry.headRefName !== branch) {
		return false;
	}
	if (entry.isCrossRepository !== true && entry.isCrossRepository !== false) {
		return false;
	}
	if (typeof entry.url !== "string") {
		return false;
	}
	let parts: PRRef;
	let host: string;
	try {
		parts = splitPRUrl(entry.url);
		host = new URL(entry.url).hostname.toLowerCase();
	} catch {
		return false;
	}
	const baseRepository = `${parts.owner}/${parts.repo}`;
	const headRepository = entry.headRepository;
	if (!isRecord(headRepository) || typeof headRepository.nameWithOwner !== "string") {
		return false;
	}
	const headRepo = headRepository.nameWithOwner;
	if (entry.isCrossRepository !== !sameRepoName(headRepo, baseRepository)) {
		return false;
	}
	if (trackedHeadRepository.status === "unresolved") {
		return false;
	}
	const expectedHeadRepository =
		trackedHeadRepository.status === "resolved"
			? trackedHeadRepository.repository
			: `${host}/${baseRepository}`;
	return sameRepoName(`${host}/${headRepo}`, expectedHeadRepository);
}

export function parsePRList(
	text: string,
	branch: string,
	trackedHeadRepository: TrackedRepository = { status: "none" },
): BasePullRequest | null {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("Invalid PR response: not JSON");
	}
	if (!Array.isArray(data)) {
		throw new Error("Invalid PR response: not list");
	}
	for (const item of data) {
		const entry = asRecord(item, "Invalid PR response");
		if (isMatchingActivePR(entry, branch, trackedHeadRepository)) {
			return parsePRData(entry);
		}
	}
	return null;
}

type ParsedCounts = {
	unresolvedThreads: number;
	totalComments: number;
	preview: CommentPreview;
};

function parseAuthor(value: unknown): string {
	if (value === null || value === undefined) {
		return "unknown";
	}
	const author = asRecord(value, "Invalid counts response: author");
	if (author.login === null || author.login === undefined) {
		return "unknown";
	}
	const login = clean(asString(author, "login"));
	return login || "unknown";
}

function parseCommentNode(value: unknown, label: string): PreviewComment {
	const node = asRecord(value, `Invalid counts response: ${label}`);
	return {
		author: parseAuthor(node.author),
		createdAt: clean(asString(node, "createdAt")),
		body: cleanBody(asString(node, "body")),
	};
}

function parseReviewNode(value: unknown): PreviewReview {
	const node = asRecord(value, "Invalid counts response: review");
	return {
		author: parseAuthor(node.author),
		state: clean(asString(node, "state")),
		createdAt: clean(asString(node, "createdAt")),
		body: cleanBody(asString(node, "body")),
	};
}

function parseConnection(value: unknown, label: string): { totalCount: number; nodes: unknown[] } {
	const section = asRecord(value, `Invalid counts response: ${label}`);
	const totalCount = asNonNegativeInt(section.totalCount, `${label}.totalCount`);
	if (!Array.isArray(section.nodes)) {
		throw new Error(`Invalid counts response: ${label} nodes`);
	}
	return { totalCount, nodes: section.nodes };
}

function parseThreadNode(value: unknown): PreviewThread {
	const node = asRecord(value, "Invalid counts response: review thread");
	if (typeof node.isResolved !== "boolean") {
		throw new Error("Invalid counts response: review thread isResolved");
	}
	const path = clean(asString(node, "path"));
	const comments = parseConnection(node.comments, "review thread comments");
	return {
		path,
		isResolved: node.isResolved,
		comments: comments.nodes.map((entry, index) =>
			parseCommentNode(entry, `review thread comment ${index}`),
		),
		totalComments: comments.totalCount,
	};
}

export function parseCounts(text: string): ParsedCounts {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("Invalid counts response: not JSON");
	}
	const root = asRecord(data, "Invalid counts response");
	const payload = asRecord(root.data, "Invalid counts response: data");
	const repository = asRecord(payload.repository, "Invalid counts response: repository");
	const pr = asRecord(repository.pullRequest, "Invalid counts response: pullRequest");
	const comments = parseConnection(pr.comments, "comments");
	const reviews = parseConnection(pr.reviews, "reviews");
	const threads = parseConnection(pr.reviewThreads, "reviewThreads");
	const parsedThreads = threads.nodes.map((entry) => parseThreadNode(entry));
	// Lower bound over the first page when totalCount exceeds the fetched nodes.
	const unresolved = parsedThreads.filter((thread) => !thread.isResolved).length;
	return {
		unresolvedThreads: unresolved,
		totalComments: comments.totalCount + reviews.totalCount + threads.totalCount,
		preview: {
			comments: comments.nodes.map((entry, index) => parseCommentNode(entry, `comment ${index}`)),
			reviews: reviews.nodes.map((entry) => parseReviewNode(entry)),
			threads: parsedThreads,
			totals: {
				comments: comments.totalCount,
				reviews: reviews.totalCount,
				threads: threads.totalCount,
			},
		},
	};
}

function inlineCode(value: string): string {
	const cleaned = clean(value);
	const runs = cleaned.match(/`+/g) ?? [];
	const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
	const fence = "`".repeat(longest + 1);
	return longest > 0 ? `${fence} ${cleaned} ${fence}` : `${fence}${cleaned}${fence}`;
}

export function formatPreviewTimestamp(value: string): string {
	const cleaned = clean(value);
	const date = new Date(cleaned);
	if (!cleaned || Number.isNaN(date.getTime())) {
		return cleaned || "unknown";
	}
	const pad = (part: number) => String(part).padStart(2, "0");
	const year = date.getUTCFullYear();
	const month = pad(date.getUTCMonth() + 1);
	const day = pad(date.getUTCDate());
	const hours = pad(date.getUTCHours());
	const minutes = pad(date.getUTCMinutes());
	return `${year}-${month}-${day} ${hours}:${minutes} UTC`;
}

type FenceContext = { quotes: number; lists: number };
type OpenFence = { char: string; length: number; context: FenceContext };

function parseFencePrefix(line: string): { context: FenceContext; remainder: string } {
	let value = line;
	let quotes = 0;
	let lists = 0;
	for (;;) {
		const quote = /^[ \t]*>[ \t]?/.exec(value);
		if (quote) {
			quotes++;
			value = value.slice(quote[0].length);
			continue;
		}
		const list = /^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/.exec(value);
		if (list) {
			lists++;
			value = value.slice(list[0].length);
			continue;
		}
		return { context: { quotes, lists }, remainder: value };
	}
}

function openFenceOn(line: string): OpenFence | undefined {
	const { context, remainder } = parseFencePrefix(line);
	const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(remainder);
	const marker = match?.[1];
	const char = marker?.[0];
	if (!marker || !char) {
		return undefined;
	}
	if (char === "`" && (match?.[2] ?? "").includes("`")) {
		return undefined;
	}
	return { char, length: marker.length, context };
}

function closesFence(line: string, fence: OpenFence): boolean {
	const { context, remainder } = parseFencePrefix(line);
	if (context.quotes !== fence.context.quotes) {
		return false;
	}
	if (context.lists !== fence.context.lists && !(context.lists === 0 && fence.context.lists > 0)) {
		return false;
	}
	const stripped = remainder.replace(/^ {0,3}/, "").trimEnd();
	return stripped.length >= fence.length && [...stripped].every((part) => part === fence.char);
}

function closeUnclosedFences(body: string): string {
	let open: OpenFence | undefined;
	for (const line of body.split("\n")) {
		if (!open) {
			open = openFenceOn(line);
			continue;
		}
		if (closesFence(line, open)) {
			open = undefined;
		}
	}
	if (!open) {
		return body;
	}
	return `${body}\n${open.char.repeat(open.length)}`;
}

function bodyOrPlaceholder(value: string, placeholder: string): string {
	const body = cleanBody(value);
	if (!body) {
		return placeholder;
	}
	return closeUnclosedFences(body);
}

function commentMarkdown(comment: PreviewComment, index: number): string {
	const author = clean(comment.author) || "unknown";
	const first = index === 0;
	const label = first ? `**@${author}**` : `**Reply from @${author}**`;
	const placeholder = first ? "_No comment body._" : "_No reply body._";
	return `${label} · ${formatPreviewTimestamp(comment.createdAt)}\n\n${bodyOrPlaceholder(comment.body, placeholder)}`;
}

function threadMarkdown(thread: PreviewThread): string {
	const path = inlineCode(clean(thread.path) || "unknown path");
	const state = thread.isResolved ? "resolved" : "unresolved";
	const entries = thread.comments.map((comment, index) => commentMarkdown(comment, index));
	if (entries.length === 0) {
		entries.push("_No comments in this thread._");
	}
	if (thread.comments.length < thread.totalComments) {
		entries.push(
			`_Showing first ${thread.comments.length} of ${thread.totalComments} thread comments._`,
		);
	}
	return `### ${path} · ${state}\n\n${entries.join("\n\n")}`;
}

function generalCommentMarkdown(comment: PreviewComment): string {
	const author = clean(comment.author) || "unknown";
	return `### @${author} · ${formatPreviewTimestamp(comment.createdAt)}\n\n${bodyOrPlaceholder(comment.body, "_No comment body._")}`;
}

function reviewMarkdown(review: PreviewReview): string {
	const author = clean(review.author) || "unknown";
	const state = clean(review.state) || "unknown";
	return `### @${author} · ${state} · ${formatPreviewTimestamp(review.createdAt)}\n\n${bodyOrPlaceholder(review.body, "_No review body._")}`;
}

function truncationLine(label: string, fetched: number, total: number): string {
	if (fetched >= total) {
		return "";
	}
	return `_Showing first ${fetched} of ${total} ${label}._`;
}

function listSection(title: string, entries: string[], empty: string, notice: string): string {
	const content = entries.length > 0 ? entries.join("\n\n") : empty;
	const body = notice ? `${notice}\n\n${content}` : content;
	return `## ${title}\n\n${body}`;
}

function unresolvedPreviewMarkdown(preview: CommentPreview): string {
	const threads = preview.threads.filter((thread) => !thread.isResolved);
	const notice = truncationLine("review threads", preview.threads.length, preview.totals.threads);
	if (threads.length === 0) {
		if (notice) {
			return `No unresolved review threads in the fetched thread page.\n\n${notice}`;
		}
		return "No unresolved review threads.";
	}
	const body = threads.map(threadMarkdown).join("\n\n---\n\n");
	return notice ? `${notice}\n\n${body}` : body;
}

function allThreadsPreviewMarkdown(preview: CommentPreview): string {
	const notice = truncationLine("review threads", preview.threads.length, preview.totals.threads);
	if (preview.threads.length === 0) {
		if (notice) {
			return `No review threads in the fetched thread page.\n\n${notice}`;
		}
		return "No review threads.";
	}
	const body = preview.threads.map(threadMarkdown).join("\n\n---\n\n");
	return notice ? `${notice}\n\n${body}` : body;
}

function allCommentsPreviewMarkdown(preview: CommentPreview): string {
	const total = preview.totals.comments + preview.totals.reviews + preview.totals.threads;
	if (
		total === 0 &&
		preview.comments.length === 0 &&
		preview.reviews.length === 0 &&
		preview.threads.length === 0
	) {
		return "No comments.";
	}
	const sections = [
		listSection(
			"General comments",
			preview.comments.map(generalCommentMarkdown),
			"_No general comments._",
			truncationLine("comments", preview.comments.length, preview.totals.comments),
		),
		listSection(
			"Reviews",
			preview.reviews.map(reviewMarkdown),
			"_No reviews._",
			truncationLine("reviews", preview.reviews.length, preview.totals.reviews),
		),
		listSection(
			"Review threads",
			preview.threads.map(threadMarkdown),
			"_No review threads._",
			truncationLine("review threads", preview.threads.length, preview.totals.threads),
		),
	];
	return sections.join("\n\n");
}

export function commentPreviewMarkdown(preview: CommentPreview, mode: PreviewMode): string {
	if (mode === "unresolved") {
		return unresolvedPreviewMarkdown(preview);
	}
	if (mode === "threads") {
		return allThreadsPreviewMarkdown(preview);
	}
	return allCommentsPreviewMarkdown(preview);
}

export function unresolvedCountLabel(
	pr: Pick<PullRequest, "unresolvedThreads" | "preview">,
): string {
	const lowerBound = pr.preview.threads.length < pr.preview.totals.threads;
	return `${pr.unresolvedThreads}${lowerBound ? "+" : ""} unresolved`;
}

export function errorKind(error: unknown): FetchErrorKind {
	const detail =
		error && typeof error === "object"
			? (error as { stderr?: unknown; message?: unknown; code?: unknown })
			: {};
	const text = String(detail.stderr ?? detail.message ?? "");
	if (/no pull requests? found/i.test(text)) {
		return "absent";
	}
	if (/no GitHub remotes|none of the git remotes.*GitHub/i.test(text)) {
		return "no-github-remote";
	}
	if (detail.code === "ENOENT") {
		return "cli-missing";
	}
	if (/auth login|authentication|HTTP 401|Bad credentials|not logged/i.test(text)) {
		return "auth";
	}
	if (/rate limit/i.test(text)) {
		return "rate-limit";
	}
	return "refresh-failed";
}

export const CHECK_STATUSES = ["passed", "failed", "pending", "skipped"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const CHECK_STATUS_LABELS: Record<CheckStatus, string> = {
	passed: "Passed",
	failed: "Failed",
	pending: "Pending",
	skipped: "Skipped",
};

export type CheckCounts = {
	passed: number;
	failed: number;
	pending: number;
	skipped: number;
};

export const FAILED_NAMES_LIMIT = 3;

const FAILED_CONCLUSIONS = new Set([
	"FAILURE",
	"CANCELLED",
	"TIMED_OUT",
	"ACTION_REQUIRED",
	"STARTUP_FAILURE",
	"STALE",
]);

function classifyStatusContext(check: CheckEntry): keyof CheckCounts {
	if (check.state === "SUCCESS") {
		return "passed";
	}
	if (check.state === "FAILURE" || check.state === "ERROR") {
		return "failed";
	}
	if (check.state === "SKIPPED") {
		return "skipped";
	}
	return "pending";
}

function classifyCheckRun(check: CheckEntry): keyof CheckCounts {
	if (check.status !== "COMPLETED") {
		return "pending";
	}
	if (check.conclusion === "SUCCESS") {
		return "passed";
	}
	if (check.conclusion === "SKIPPED" || check.conclusion === "NEUTRAL") {
		return "skipped";
	}
	if (check.conclusion != null && FAILED_CONCLUSIONS.has(check.conclusion)) {
		return "failed";
	}
	// Unknown or missing conclusion: never invent a pass or a failure.
	return "pending";
}

export function checkStatusOf(check: CheckEntry): CheckStatus {
	return check.__typename === "StatusContext"
		? classifyStatusContext(check)
		: classifyCheckRun(check);
}

function hasCheckIdentity(check: CheckEntry): boolean {
	return clean(check.name ?? "") !== "" || clean(check.context ?? "") !== "";
}

function checkTimeOf(value: string | undefined): number {
	const time = value ? Date.parse(value) : Number.NaN;
	return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

// gh exports a null startedAt as Go's zero time, not an absent field.
const ZERO_TIME_MS = Date.parse("0001-01-01T00:00:00Z");

// A queued successor has no real startedAt yet, so it would lose to the timed
// attempt it supersedes; rank a pending untimed entry above every timed one.
// Applied to both entries so the winner does not depend on rollup order.
function recencyRankOf(check: CheckEntry): number {
	const started = checkTimeOf(check.startedAt);
	const untimed = started === Number.NEGATIVE_INFINITY || started === ZERO_TIME_MS;
	return untimed && checkStatusOf(check) === "pending" ? Number.POSITIVE_INFINITY : started;
}

// GitHub returns every attempt in the rollup: a cancelled run cancelled by a
// newer push sits next to its successful successor under the same name. Keep
// only the latest attempt per check (type + workflow + name/context), picked
// by startedAt then completedAt (a successor always starts after the attempt
// it supersedes, even when a slow cancellation completes after it succeeded).
// Entries without a name/context have no identity to collapse on and are kept.
export function latestChecksOf(rollup: CheckEntry[]): CheckEntry[] {
	const winnerByKey = new Map<string, number>();
	rollup.forEach((check, index) => {
		if (!hasCheckIdentity(check)) {
			return;
		}
		// Raw values, not clean(): sanitizing is for display, and attempts of the
		// same check carry byte-identical names while distinct checks may not.
		const key = JSON.stringify([
			check.__typename ?? "",
			check.workflowName ?? "",
			check.name ?? "",
			check.context ?? "",
		]);
		const current = winnerByKey.get(key);
		const existing = current === undefined ? undefined : rollup[current];
		if (existing === undefined) {
			winnerByKey.set(key, index);
			return;
		}
		const started = recencyRankOf(check);
		const existingStarted = recencyRankOf(existing);
		if (
			started > existingStarted ||
			(started === existingStarted &&
				checkTimeOf(check.completedAt) >= checkTimeOf(existing.completedAt))
		) {
			winnerByKey.set(key, index);
		}
	});
	const winners = new Set(winnerByKey.values());
	return rollup.filter((check, index) => winners.has(index) || !hasCheckIdentity(check));
}

export function summarizeChecks(rollup: CheckEntry[]): CheckCounts {
	const counts: CheckCounts = { passed: 0, failed: 0, pending: 0, skipped: 0 };
	for (const check of latestChecksOf(rollup)) {
		counts[checkStatusOf(check)]++;
	}
	return counts;
}

export function checksByStatus(rollup: CheckEntry[]): Record<CheckStatus, CheckEntry[]> {
	const grouped: Record<CheckStatus, CheckEntry[]> = {
		passed: [],
		failed: [],
		pending: [],
		skipped: [],
	};
	for (const check of latestChecksOf(rollup)) {
		grouped[checkStatusOf(check)].push(check);
	}
	return grouped;
}

export type CiState = "none" | "running" | "failing" | "passing";

export function ciStateOf(counts: CheckCounts): CiState {
	const total = counts.passed + counts.failed + counts.pending + counts.skipped;
	if (total === 0) {
		return "none";
	}
	if (counts.pending > 0) {
		return "running";
	}
	if (counts.failed > 0) {
		return "failing";
	}
	return "passing";
}

export type CiBarSegment = {
	status: CheckStatus;
	cells: number;
};

export function ciBarSegments(counts: CheckCounts, innerWidth: number): CiBarSegment[] {
	const total = counts.passed + counts.failed + counts.pending + counts.skipped;
	if (total === 0 || !Number.isFinite(innerWidth) || innerWidth < 1) {
		return [];
	}
	const width = Math.floor(innerWidth);
	const active = CHECK_STATUSES.filter((status) => counts[status] > 0);
	if (width < active.length) {
		return active.slice(0, width).map((status) => ({ status, cells: 1 }));
	}
	const remaining = width - active.length;
	const allocations = active.map((status, index) => {
		const scaled = counts[status] * remaining;
		const baseExtra = Math.floor(scaled / total);
		return {
			status,
			index,
			cells: 1 + baseExtra,
			remainder: scaled % total,
		};
	});
	let leftover = width - allocations.reduce((sum, entry) => sum + entry.cells, 0);
	if (leftover > 0) {
		const ranked = [...allocations].sort(
			(left, right) => right.remainder - left.remainder || left.index - right.index,
		);
		for (let slot = 0; leftover > 0; slot++, leftover--) {
			const target = ranked[slot % ranked.length];
			if (target) {
				target.cells++;
			}
		}
	}
	return allocations.map(({ status, cells }) => ({ status, cells }));
}

export function checkNameOf(check: CheckEntry): string {
	return clean(check.name ?? "") || clean(check.context ?? "") || "Unknown check";
}

export function checkOutcomeOf(check: CheckEntry): string {
	const tokens = [check.status, check.conclusion, check.state]
		.map((value) => clean(value ?? ""))
		.filter((value) => value.length > 0);
	return tokens.join(" · ");
}

export function checkDurationOf(check: CheckEntry): string | undefined {
	if (!check.startedAt || !check.completedAt) {
		return undefined;
	}
	const start = Date.parse(check.startedAt);
	const end = Date.parse(check.completedAt);
	if (Number.isNaN(start) || Number.isNaN(end)) {
		return undefined;
	}
	const seconds = Math.floor((end - start) / 1000);
	if (seconds < 0) {
		return undefined;
	}
	if (seconds < 60) {
		return `${seconds}s`;
	}
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) {
		return `${minutes}m`;
	}
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
}

const FAILURE_GLOSS_WORDS: Record<string, string> = {
	FAILURE: "failed",
	ERROR: "error",
	CANCELLED: "cancelled",
	TIMED_OUT: "timed out",
	ACTION_REQUIRED: "action required",
	STARTUP_FAILURE: "startup failure",
	STALE: "stale",
};

export function checkFailureGloss(check: CheckEntry): string | undefined {
	if (checkStatusOf(check) !== "failed") {
		return undefined;
	}
	const token = check.__typename === "StatusContext" ? check.state : check.conclusion;
	const duration = checkDurationOf(check);
	const parts: string[] = [];
	const workflow = clean(check.workflowName ?? "");
	if (workflow) {
		parts.push(workflow);
	}
	if (token === "TIMED_OUT" && duration) {
		parts.push(`timed out after ${duration}`);
	} else {
		parts.push((token && FAILURE_GLOSS_WORDS[token]) || "failed");
		if (duration) {
			parts.push(duration);
		}
	}
	return parts.join(" · ");
}

export function checkLinkOf(check: CheckEntry): string | undefined {
	for (const raw of [check.targetUrl, check.detailsUrl]) {
		if (!raw) {
			continue;
		}
		const value = raw;
		// biome-ignore lint/suspicious/noControlCharactersInRegex: reject controls and whitespace in host-provided link targets.
		if (!value || /[\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
			continue;
		}
		let valid = false;
		try {
			const parsed = new URL(value);
			valid = parsed.protocol === "https:" && !parsed.username && !parsed.password;
		} catch {
			valid = false;
		}
		if (valid) {
			return value;
		}
	}
	return undefined;
}

export const RERUN_COOLDOWN_MS = 10_000;

export type RerunGuard = {
	prKey: string;
	confirmedAt: number;
	baselineByRun: Record<string, string>;
	inFlight: boolean;
};

export type RerunActionState = "hidden" | "disabled" | "enabled";

export type RerunResult = {
	requested: number[];
	failed: Array<{ runId: number; error: unknown }>;
};

type PRRepoContext = {
	host: string;
	path: string;
};

function prRepoContextOf(url: string): PRRepoContext | undefined {
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
			return undefined;
		}
		const ref = splitPRUrl(url);
		return { host: parsed.hostname.toLowerCase(), path: `${ref.owner}/${ref.repo}` };
	} catch {
		return undefined;
	}
}

function actionsRunIdOf(
	detailsUrl: string | undefined,
	host: string,
	repo: string,
): number | undefined {
	const value = detailsUrl;
	if (!value) {
		return undefined;
	}
	// biome-ignore lint/suspicious/noControlCharactersInRegex: reject controls and whitespace in host-provided link targets.
	if (/[\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
		return undefined;
	}
	let parsed: URL;
	try {
		parsed = new URL(value);
	} catch {
		return undefined;
	}
	if (
		parsed.protocol !== "https:" ||
		parsed.username ||
		parsed.password ||
		parsed.hostname.toLowerCase() !== host
	) {
		return undefined;
	}
	const match = /^\/([^/]+)\/([^/]+)\/actions\/runs\/(\d+)(?:\/|$)/.exec(parsed.pathname);
	if (!match || `${match[1]}/${match[2]}`.toLowerCase() !== repo) {
		return undefined;
	}
	const id = Number(match[3]);
	return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function rerunRunIdsOf(pr: Pick<PullRequest, "url" | "statusCheckRollup">): number[] {
	const context = prRepoContextOf(pr.url);
	if (!context) {
		return [];
	}
	const repo = context.path.toLowerCase();
	const ids: number[] = [];
	const seen = new Set<number>();
	for (const check of latestChecksOf(pr.statusCheckRollup)) {
		if (checkStatusOf(check) !== "failed" || check.__typename === "StatusContext") {
			continue;
		}
		const id = actionsRunIdOf(check.detailsUrl, context.host, repo);
		if (id === undefined || seen.has(id)) {
			continue;
		}
		seen.add(id);
		ids.push(id);
	}
	return ids;
}

function checkEntrySignature(check: CheckEntry): string {
	return JSON.stringify([
		check.__typename ?? "",
		check.name ?? "",
		check.context ?? "",
		check.status ?? "",
		check.conclusion ?? "",
		check.state ?? "",
		check.detailsUrl ?? "",
		check.targetUrl ?? "",
	]);
}

export function checksStateSignature(rollup: CheckEntry[]): string {
	return JSON.stringify(rollup.map(checkEntrySignature).sort());
}

export function checksSignaturesForRuns(
	pr: Pick<PullRequest, "url" | "statusCheckRollup">,
	runIds: number[],
): Record<string, string> {
	const result: Record<string, string> = {};
	for (const runId of runIds) {
		result[String(runId)] = "";
	}
	const context = prRepoContextOf(pr.url);
	if (!context) {
		return result;
	}
	const repo = context.path.toLowerCase();
	const byRun = new Map<number, string[]>();
	for (const check of pr.statusCheckRollup) {
		const id = actionsRunIdOf(check.detailsUrl, context.host, repo);
		if (id === undefined) {
			continue;
		}
		const entries = byRun.get(id) ?? [];
		entries.push(checkEntrySignature(check));
		byRun.set(id, entries);
	}
	for (const runId of runIds) {
		const entries = byRun.get(runId);
		if (entries) {
			result[String(runId)] = JSON.stringify(entries.sort());
		}
	}
	return result;
}

export function rerunActionState({
	pr,
	prKey,
	guard,
	stale,
	now,
	cooldownMs = RERUN_COOLDOWN_MS,
}: {
	pr: Pick<PullRequest, "url" | "statusCheckRollup"> | null;
	prKey: string;
	guard?: RerunGuard;
	stale: boolean;
	now: number;
	cooldownMs?: number;
}): RerunActionState {
	if (!pr || rerunRunIdsOf(pr).length === 0) {
		return "hidden";
	}
	const activeGuard = guard && guard.prKey === prKey ? guard : undefined;
	if (!activeGuard) {
		return "enabled";
	}
	if (activeGuard.inFlight) {
		return "disabled";
	}
	if (now - activeGuard.confirmedAt < cooldownMs) {
		return "disabled";
	}
	if (stale) {
		return "disabled";
	}
	const accepted = Object.keys(activeGuard.baselineByRun)
		.map(Number)
		.filter((runId) => Number.isSafeInteger(runId) && runId > 0);
	const current = checksSignaturesForRuns(pr, accepted);
	const stillUnchanged = accepted.some(
		(runId) => current[String(runId)] === activeGuard.baselineByRun[String(runId)],
	);
	if (stillUnchanged) {
		return "disabled";
	}
	return "enabled";
}

export async function rerunFailedRuns(
	pr: Pick<PullRequest, "url" | "statusCheckRollup">,
	directory: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<RerunResult> {
	const result: RerunResult = { requested: [], failed: [] };
	const runIds = rerunRunIdsOf(pr);
	if (runIds.length === 0 || signal.aborted) {
		return result;
	}
	const context = prRepoContextOf(pr.url);
	if (!context) {
		return result;
	}
	const repo = `${context.host}/${context.path}`;
	for (const runId of runIds) {
		if (signal.aborted) {
			break;
		}
		try {
			await execute("gh", ["run", "rerun", String(runId), "--failed", "--repo", repo], {
				cwd: directory,
				signal,
			});
			result.requested.push(runId);
		} catch (error) {
			if (signal.aborted) {
				break;
			}
			result.failed.push({ runId, error });
		}
	}
	return result;
}

function isFailedCheckRun(check: CheckEntry): boolean {
	return checkStatusOf(check) === "failed" && check.__typename !== "StatusContext";
}

function hasFailedCheckRun(rollup: CheckEntry[]): boolean {
	return latestChecksOf(rollup).some(isFailedCheckRun);
}

function jobIdOf(url: string | undefined): number | undefined {
	if (!url) {
		return undefined;
	}
	const job = /\/job\/(\d+)(?:[/?#]|$)/.exec(url);
	return job?.[1] ? Number(job[1]) : undefined;
}

function groupBy<T, K>(items: T[], keyOf: (item: T) => K | undefined): Map<K, T[]> {
	const grouped = new Map<K, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		if (key === undefined) {
			continue;
		}
		const group = grouped.get(key);
		if (group) {
			group.push(item);
		} else {
			grouped.set(key, [item]);
		}
	}
	return grouped;
}

function uniqueOf<T>(matches: T[] | undefined): T | undefined {
	return matches?.length === 1 ? matches[0] : undefined;
}

export function attachCheckDetails(rollup: CheckEntry[], details: CheckDetail[]): CheckEntry[] {
	// detailsUrl is not a unique identity: integrators may share one URL (or fall back
	// to a homepage) across runs, so ambiguous matches stay gloss-only instead of
	// showing another run's annotations under this row.
	const eligible = rollup.filter(isFailedCheckRun);
	const rollupByUrl = groupBy(eligible, (check) => check.detailsUrl?.trim() || undefined);
	const rollupByJob = groupBy(eligible, (check) => jobIdOf(check.detailsUrl?.trim()));
	const detailsByUrl = groupBy(details, (detail) => detail.detailsUrl);
	const detailsByJob = groupBy(details, (detail) => detail.databaseId);
	return rollup.map((check) => {
		if (!isFailedCheckRun(check)) {
			return check;
		}
		const url = check.detailsUrl?.trim();
		let detail =
			url && rollupByUrl.get(url)?.length === 1 ? uniqueOf(detailsByUrl.get(url)) : undefined;
		if (!detail && url) {
			const jobId = jobIdOf(url);
			detail =
				jobId !== undefined && rollupByJob.get(jobId)?.length === 1
					? uniqueOf(detailsByJob.get(jobId))
					: undefined;
		}
		if (!detail) {
			return check;
		}
		return {
			...check,
			annotations: detail.annotations,
			annotationTotal: detail.annotationTotal,
			failedStep: detail.failedStep,
		};
	});
}

export function checksLineOf(counts: CheckCounts): string {
	if (counts.passed + counts.failed + counts.pending + counts.skipped === 0) {
		return "No checks reported";
	}
	let line = `Checks: ${counts.passed} passed / ${counts.failed} failed / ${counts.pending} pending`;
	if (counts.skipped > 0) {
		line += ` / ${counts.skipped} skipped`;
	}
	return line;
}

export const summarizeReview: Record<ReviewDecision, string> = {
	APPROVED: "Approved",
	CHANGES_REQUESTED: "Changes requested",
	REVIEW_REQUIRED: "Review required",
	"": "No review decision",
};

export const REVIEW_TONE: Record<ReviewDecision, Tone> = {
	APPROVED: "success",
	CHANGES_REQUESTED: "error",
	REVIEW_REQUIRED: "muted",
	"": "muted",
};

export function lifecycleOf(pr: Pick<PullRequest, "state" | "isDraft">): string {
	if (pr.state === "MERGED") {
		return "Merged";
	}
	if (pr.state === "CLOSED") {
		return "Closed";
	}
	return pr.isDraft ? "Draft" : "Open";
}

const MERGE_LINES = [
	"Merged",
	"Closed without merging",
	"Blocked: draft",
	"Blocked: merge conflicts",
	"Changes requested",
	"Blocked by repository rules",
	"Behind base branch",
	"Checks not passing",
	"Merge hooks must pass",
	"Awaiting required review",
	"Ready to merge",
	"Merge status unknown",
] as const;
export type MergeLine = (typeof MERGE_LINES)[number];

export function mergeLineOf(
	pr: Pick<PullRequest, "state" | "isDraft" | "mergeStateStatus" | "mergeable" | "reviewDecision">,
): MergeLine {
	// Order matters: the first matching blocker wins.
	if (pr.state === "MERGED") {
		return "Merged";
	}
	if (pr.state === "CLOSED") {
		return "Closed without merging";
	}
	if (pr.isDraft || pr.mergeStateStatus === "DRAFT") {
		return "Blocked: draft";
	}
	if (pr.mergeable === "CONFLICTING" || pr.mergeStateStatus === "DIRTY") {
		return "Blocked: merge conflicts";
	}
	if (pr.reviewDecision === "CHANGES_REQUESTED") {
		return "Changes requested";
	}
	if (pr.mergeStateStatus === "BLOCKED") {
		return "Blocked by repository rules";
	}
	if (pr.mergeStateStatus === "BEHIND") {
		return "Behind base branch";
	}
	if (pr.mergeStateStatus === "UNSTABLE") {
		return "Checks not passing";
	}
	if (pr.mergeStateStatus === "HAS_HOOKS") {
		return "Merge hooks must pass";
	}
	if (pr.reviewDecision === "REVIEW_REQUIRED") {
		return "Awaiting required review";
	}
	if (pr.mergeStateStatus === "CLEAN" && pr.mergeable === "MERGEABLE") {
		return "Ready to merge";
	}
	return "Merge status unknown";
}

export type MergeGuard = {
	inFlight: boolean;
	settledAt?: number;
};

export type MergeActionState = "hidden" | "disabled" | "enabled";

export function mergeActionState({
	pr,
	guard,
	stale,
}: {
	pr: Pick<
		PullRequest,
		| "state"
		| "isDraft"
		| "mergeStateStatus"
		| "mergeable"
		| "reviewDecision"
		| "headRefOid"
		| "statusCheckRollup"
	> | null;
	guard?: MergeGuard;
	stale: boolean;
}): MergeActionState {
	if (!pr || mergeLineOf(pr) !== "Ready to merge" || !pr.headRefOid) {
		// Without a head OID the merge cannot be bound to the confirmed head.
		return "hidden";
	}
	// The server merge state can report CLEAN while a non-required check in
	// the rollup is failing or pending; never offer Merge in that state.
	const ci = ciStateOf(summarizeChecks(pr.statusCheckRollup));
	if (ci === "failing" || ci === "running") {
		return "hidden";
	}
	if (stale || guard) {
		return "disabled";
	}
	return "enabled";
}

export function mergeStateSignature(
	pr: Pick<
		PullRequest,
		| "state"
		| "isDraft"
		| "mergeStateStatus"
		| "mergeable"
		| "reviewDecision"
		| "baseRefName"
		| "headRefOid"
		| "statusCheckRollup"
	>,
): string {
	return JSON.stringify([
		pr.state,
		pr.isDraft,
		pr.mergeStateStatus,
		pr.mergeable,
		pr.reviewDecision,
		pr.baseRefName,
		pr.headRefOid,
		checksStateSignature(pr.statusCheckRollup),
	]);
}

export async function mergePullRequest(
	pr: Pick<PullRequest, "number" | "url" | "headRefOid">,
	directory: string,
	signal: AbortSignal,
	execute: Execute = run,
): Promise<string> {
	if (signal.aborted) {
		return "";
	}
	const context = prRepoContextOf(pr.url);
	if (!context) {
		throw new Error("Invalid pull request URL");
	}
	const repo = `${context.host}/${context.path}`;
	const args = ["pr", "merge", String(pr.number)];
	if (pr.headRefOid) {
		args.push("--match-head-commit", pr.headRefOid);
	}
	args.push("--squash", "--repo", repo);
	return execute("gh", args, { cwd: directory, signal });
}

export type Tone = "success" | "warning" | "error" | "muted" | "base";

// The record must cover every MergeLine, so adding a merge line forces a choice of tone.
export const MERGE_TONE: Record<MergeLine, Tone> = {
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
};

export function ageOf(time: string | number | undefined, now: number = Date.now()): string {
	const timestamp = new Date(time ?? Number.NaN).getTime();
	const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
	if (!Number.isFinite(seconds)) {
		return "unknown";
	}
	if (seconds < 60) {
		return "just now";
	}
	if (seconds < 3600) {
		return `${Math.floor(seconds / 60)}m ago`;
	}
	if (seconds < 86_400) {
		return `${Math.floor(seconds / 3600)}h ago`;
	}
	return `${Math.floor(seconds / 86_400)}d ago`;
}

export type Summary = {
	lifecycle: string;
	review: string;
	checks: CheckCounts;
	merge: MergeLine;
};

export function summarize(pr: PullRequest): Summary {
	return {
		lifecycle: lifecycleOf(pr),
		review: summarizeReview[pr.reviewDecision],
		checks: summarizeChecks(pr.statusCheckRollup),
		merge: mergeLineOf(pr),
	};
}

export type Snapshot = {
	pr: PullRequest | null;
	error: string;
	fetchedAt: number;
	now: number;
	loading: boolean;
	directory?: string;
	branch?: string;
};

const GITHUB_THROTTLE_MS = 60_000;
const GITHUB_ACTIVITY_THROTTLE_MS = 10_000;

export const displayError: Record<FetchErrorKind, string> = {
	absent: "PR refresh failed",
	"cli-missing": "GitHub CLI unavailable",
	auth: "GitHub authentication required",
	"rate-limit": "GitHub rate limit reached",
	"no-github-remote": "No GitHub remote configured",
	"refresh-failed": "PR refresh failed",
};

export type Monitor = {
	tick(force?: boolean, activity?: boolean): void;
	stop(): void;
};

export function createMonitor({
	directory,
	publish,
	execute = run,
	now = Date.now,
}: {
	directory: () => string;
	publish: (value: Snapshot) => void;
	execute?: Execute;
	now?: () => number;
}): Monitor {
	let current: Snapshot = {
		pr: null,
		error: "",
		fetchedAt: 0,
		now: now(),
		loading: false,
	};
	let key = "";
	let version = 0;
	let stopped = false;
	let lastFetchAt = 0;
	let request: AbortController | undefined;
	let detection: AbortController | undefined;
	// Serialize cycles so overlapping ticks cannot interleave fetches.
	let tail: Promise<void> = Promise.resolve();

	const emit = (patch: Partial<Snapshot>) => {
		current = { ...current, ...patch, now: now() };
		publish(current);
	};

	const reset = (next: string) => {
		key = next;
		version++;
		request?.abort();
		request = undefined;
		detection?.abort();
		detection = undefined;
		lastFetchAt = 0;
		emit({ pr: null, error: "", fetchedAt: 0, loading: false });
	};

	const isStale = (expected: number, cwd: string, signal: AbortSignal): boolean =>
		stopped || expected !== version || directory() !== cwd || signal.aborted;

	// The context (empty cwd, non-repo) yields nothing: drop whatever an older context left.
	const resetIfKey = (): void => {
		if (key) {
			reset("");
		}
	};

	// Empty or changed directory: clear anything an older context published.
	const currentDirectory = (): string => {
		const cwd = directory();
		if (!cwd) {
			resetIfKey();
			return "";
		}
		if (current.directory !== cwd) {
			reset("");
			emit({ directory: cwd });
		}
		return cwd;
	};

	// The detection AbortController is tracked so a reset or stop can cancel it.
	const detect = async (cwd: string): Promise<Repo | null> => {
		const detectController = new AbortController();
		detection = detectController;
		try {
			return await detectRepo(cwd, detectController.signal, execute);
		} catch {
			return null;
		} finally {
			if (detection === detectController) {
				detection = undefined;
			}
		}
	};

	// Re-key the snapshot when the repo or branch changed, then publish the branch.
	const syncRepo = (cwd: string, repo: Repo): void => {
		const next = JSON.stringify([cwd, repo.root, repo.branch]);
		if (next !== key) {
			reset(next);
		}
		if (current.branch !== repo.branch) {
			emit({ branch: repo.branch });
		}
	};

	// One GitHub request at a time; forced ticks cancel the in-flight one, others wait.
	const shouldFetch = (force: boolean, activity: boolean): boolean => {
		if (request) {
			if (!force) {
				return false;
			}
			request.abort();
			request = undefined;
		} else if (
			!force &&
			lastFetchAt > 0 &&
			now() - lastFetchAt < (activity ? GITHUB_ACTIVITY_THROTTLE_MS : GITHUB_THROTTLE_MS)
		) {
			return false;
		}
		return true;
	};

	const publishError = (
		expected: number,
		cwd: string,
		signal: AbortSignal,
		error: unknown,
	): void => {
		if (isStale(expected, cwd, signal)) {
			return;
		}
		const kind = errorKind(error);
		if (kind === "absent") {
			emit({ pr: null, error: "", fetchedAt: now() });
		} else {
			emit({ error: displayError[kind] });
		}
	};

	const loadCountsAndDetails = async (input: {
		parsed: BasePullRequest;
		ref: PRRef;
		cwd: string;
		abort: AbortController;
		expected: number;
	}): Promise<{ counts: ParsedCounts; details: CheckDetail[] } | undefined> => {
		const { parsed, ref, cwd, abort, expected } = input;
		const countsText = await fetchCounts(ref, cwd, abort.signal, execute);
		if (isStale(expected, cwd, abort.signal)) {
			return undefined;
		}
		const counts = parseCounts(countsText);
		const details = hasFailedCheckRun(parsed.statusCheckRollup)
			? await fetchCheckDetails(ref, cwd, abort.signal, execute)
			: [];
		return isStale(expected, cwd, abort.signal) ? undefined : { counts, details };
	};

	const fetchAndPublish = async (cwd: string, repo: Repo): Promise<void> => {
		const expected = version;
		const abort = new AbortController();
		request = abort;
		lastFetchAt = now();
		emit({ loading: true });
		try {
			const [listText, trackedHeadRepository] = await Promise.all([
				fetchActivePR(cwd, repo.branch, abort.signal, execute),
				detectTrackedRepository(cwd, repo.branch, abort.signal, execute),
			]);
			if (isStale(expected, cwd, abort.signal)) {
				return;
			}
			const parsed = parsePRList(listText, repo.branch, trackedHeadRepository);
			if (!parsed) {
				emit({ pr: null, error: "", fetchedAt: now() });
				return;
			}
			const loaded = await loadCountsAndDetails({
				parsed,
				ref: splitPRUrl(parsed.url),
				cwd,
				abort,
				expected,
			});
			if (!loaded) {
				return;
			}
			emit({
				pr: {
					...parsed,
					...loaded.counts,
					statusCheckRollup: attachCheckDetails(parsed.statusCheckRollup, loaded.details),
				},
				error: "",
				fetchedAt: now(),
			});
		} catch (error) {
			publishError(expected, cwd, abort.signal, error);
		} finally {
			if (request === abort) {
				request = undefined;
			}
			if (expected === version && !stopped) {
				emit({ loading: false });
			}
		}
	};

	async function cycle(force: boolean, activity: boolean): Promise<void> {
		if (stopped) {
			return;
		}
		const cwd = currentDirectory();
		if (!cwd) {
			return;
		}
		const repo = await detect(cwd);
		if (stopped || directory() !== cwd) {
			return;
		}
		if (!repo) {
			resetIfKey();
			return;
		}
		syncRepo(cwd, repo);
		if (repo.branch === "HEAD") {
			return;
		}
		if (!shouldFetch(force, activity)) {
			return;
		}
		await fetchAndPublish(cwd, repo);
	}

	return {
		tick(force = false, activity = false): void {
			if (stopped) {
				return;
			}
			tail = tail.then(() => cycle(force, activity)).catch(() => {});
		},
		stop() {
			stopped = true;
			version++;
			request?.abort();
			request = undefined;
			detection?.abort();
			detection = undefined;
		},
	};
}

export type PlatformDeps = {
	env?: NodeJS.ProcessEnv;
	platform?: NodeJS.Platform;
	execute?: Execute;
};

const LAUNCHERS: Partial<Record<NodeJS.Platform, string>> = {
	darwin: "open",
	linux: "xdg-open",
};

export async function openBrowser(
	url: string,
	cwd: string,
	signal: AbortSignal,
	{ env = process.env, platform = process.platform, execute = run }: PlatformDeps = {},
): Promise<string | undefined> {
	if (signal.aborted) {
		return;
	}
	if (env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY) {
		return "SSH session detected. Open the URL below in your local browser.";
	}
	if (platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
		return "No graphical display detected. Open the URL below in your browser.";
	}
	const launcher = LAUNCHERS[platform];
	if (!launcher) {
		return "Browser opening is unavailable here. Open the URL below in your browser.";
	}
	try {
		await execute(launcher, [url], { cwd, signal });
	} catch {
		if (!signal.aborted) {
			return "Could not launch a browser. Open the URL below in your browser.";
		}
	}
	return undefined;
}

function clipboardCommand(
	platform: NodeJS.Platform,
	env: NodeJS.ProcessEnv,
): { file: string; args: string[] } {
	if (platform === "darwin") {
		return { file: "pbcopy", args: [] };
	}
	if (platform === "win32") {
		return { file: "clip", args: [] };
	}
	if (env.WAYLAND_DISPLAY) {
		return { file: "wl-copy", args: [] };
	}
	return { file: "xclip", args: ["-selection", "clipboard"] };
}

export async function copyToClipboard(
	text: string,
	cwd: string,
	signal: AbortSignal,
	{ env = process.env, platform = process.platform, execute = run }: PlatformDeps = {},
): Promise<boolean> {
	if (signal.aborted) {
		return false;
	}
	const command = clipboardCommand(platform, env);
	try {
		await execute(command.file, command.args, { cwd, signal, input: text });
		return !signal.aborted;
	} catch {
		return false;
	}
}
