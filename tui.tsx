/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import type { ResolvedTheme } from "@opencode/theme/tui";
import {
	CodeRenderable,
	isRenderable,
	type Renderable,
	RGBA,
	SyntaxStyle,
	TextAttributes,
} from "@opentui/core";
import { useRenderer, useTerminalDimensions } from "@opentui/solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import {
	ageOf,
	CHECK_STATUS_LABELS,
	CHECK_STATUSES,
	type CheckAnnotation,
	type CheckCounts,
	type CheckEntry,
	type CheckStatus,
	checkFailureGloss,
	checkLinkOf,
	checkNameOf,
	checkOutcomeOf,
	checkStatusOf,
	checksByStatus,
	checksSignaturesForRuns,
	checksStateSignature,
	ciBarSegments,
	ciStateOf,
	clean,
	commentPreviewMarkdown,
	copyToClipboard,
	createMonitor,
	FAILED_NAMES_LIMIT,
	MERGE_TONE,
	type MergeGuard,
	type Monitor,
	mergeActionState,
	mergePullRequest,
	mergeStateSignature,
	openBrowser,
	type PreviewMode,
	type PullRequest,
	RERUN_COOLDOWN_MS,
	REVIEW_TONE,
	type RerunGuard,
	type RerunResult,
	rerunActionState,
	rerunFailedRuns,
	rerunRunIdsOf,
	type Snapshot,
	summarize,
	type Tone,
	unresolvedCountLabel,
} from "./model.ts";

const POLL_MS = 5000;
const CI_TICK_MS = 100;
const CI_BAR_FALLBACK_WIDTH = 28;
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;
const CI_BAR_GLYPHS: Record<CheckStatus, string> = {
	passed: "█",
	failed: "▓",
	pending: "▒",
	skipped: "░",
};

const PREVIEW_TITLES: Record<PreviewMode, string> = {
	unresolved: "Unresolved review threads",
	threads: "Review threads",
	all: "All comments",
};

function toneColor(theme: ResolvedTheme, tone: Tone): RGBA {
	if (tone === "success") {
		return theme.text.feedback.success.base;
	}
	if (tone === "error") {
		return theme.text.feedback.error.base;
	}
	if (tone === "warning") {
		return theme.text.feedback.warning.base;
	}
	if (tone === "muted") {
		return theme.text.muted;
	}
	return theme.text.base;
}

function pendingPulseColor(theme: ResolvedTheme, tick: number): RGBA {
	const alpha = 0.5 + 0.5 * Math.sin(tick / 3);
	const [warningR, warningG, warningB] = theme.text.feedback.warning.base.toInts();
	const [backgroundR, backgroundG, backgroundB] = theme.background.base.toInts();
	return RGBA.fromInts(
		Math.round(alpha * warningR + (1 - alpha) * backgroundR),
		Math.round(alpha * warningG + (1 - alpha) * backgroundG),
		Math.round(alpha * warningB + (1 - alpha) * backgroundB),
		255,
	);
}

function ActionButton(props: {
	label: string;
	theme: ResolvedTheme;
	disabled?: boolean;
	onPress: () => void;
}) {
	const [over, setOver] = createSignal(false);
	const disabled = () => props.disabled === true;
	const highlighted = () => over() && !disabled();
	return (
		<box
			height={1}
			flexShrink={0}
			paddingLeft={1}
			paddingRight={1}
			backgroundColor={
				highlighted() ? props.theme.background.raised.high : props.theme.background.raised.base
			}
			onMouseOver={() => setOver(true)}
			onMouseOut={() => setOver(false)}
			onMouseUp={(event) => {
				if (event.button !== 0 || disabled()) {
					return;
				}
				event.stopPropagation();
				props.onPress();
			}}
		>
			<text fg={disabled() ? props.theme.text.faint : props.theme.text.base}>{props.label}</text>
		</box>
	);
}

function CountTarget(props: {
	label: string;
	theme: ResolvedTheme;
	fg?: RGBA;
	onPress: () => void;
}) {
	const [over, setOver] = createSignal(false);
	return (
		<box
			flexShrink={0}
			onMouseOver={() => setOver(true)}
			onMouseOut={() => setOver(false)}
			onMouseUp={(event) => {
				if (event.button !== 0) {
					return;
				}
				event.stopPropagation();
				props.onPress();
			}}
		>
			<text
				fg={over() ? props.theme.markdown.link : (props.fg ?? props.theme.text.muted)}
				attributes={over() ? TextAttributes.UNDERLINE : undefined}
			>
				{props.label}
			</text>
		</box>
	);
}

function markdownSyntaxStyles(theme: ResolvedTheme, bg: RGBA) {
	const markdown = theme.markdown;
	return {
		default: { fg: markdown.text, bg },
		"markup.heading": { fg: markdown.heading, bg, bold: true },
		"markup.strong": { fg: markdown.strong, bg, bold: true },
		"markup.italic": { fg: markdown.emphasis, bg, italic: true },
		"markup.list": { fg: markdown.listItem, bg },
		"markup.quote": { fg: markdown.blockQuote, bg, italic: true },
		"markup.raw": { fg: markdown.code, bg },
		"markup.link": { fg: markdown.link, bg, underline: true },
		"markup.link.url": { fg: markdown.link, bg, underline: true },
		"markup.link.label": { fg: markdown.linkText, bg, underline: true },
		"markup.strikethrough": { fg: theme.text.muted, bg, dim: true },
	};
}

function updateMarkdownCode(renderable: Renderable, syntaxStyle: SyntaxStyle): void {
	if (renderable instanceof CodeRenderable) {
		renderable.wrapMode = "char";
		renderable.syntaxStyle = syntaxStyle;
	}
	for (const child of renderable.getChildren()) {
		if (isRenderable(child)) {
			updateMarkdownCode(child, syntaxStyle);
		}
	}
}

function PreviewDialogShell(props: {
	context: Plugin.Context;
	title: string;
	meta: string;
	stale: boolean;
	theme: () => ResolvedTheme;
	children?: JSX.Element;
}) {
	const dims = useTerminalDimensions();
	const theme = () => props.theme();
	const background = () => theme().surface("dialog").background.base;
	const close = () => {
		props.context.renderer.clearSelection();
		props.context.ui.dialog.clear();
	};
	props.context.keymap.layer(() => ({
		mode: "modal",
		priority: 10,
		commands: [{ bind: "escape", run: close }],
	}));
	return (
		<box
			flexDirection="column"
			width="100%"
			height={Math.max(1, dims().height - 4)}
			paddingLeft={2}
			paddingRight={2}
			paddingBottom={1}
			backgroundColor={background()}
		>
			<box flexDirection="column" flexShrink={0} paddingBottom={1}>
				<box flexDirection="row">
					<text flexGrow={1} fg={theme().text.base}>
						<b>{props.title}</b>
					</text>
					<box
						flexShrink={0}
						onMouseUp={(event) => {
							if (event.button !== 0) {
								return;
							}
							event.stopPropagation();
							close();
						}}
					>
						<text fg={theme().markdown.link}>
							<u>Close (esc)</u>
						</text>
					</box>
				</box>
				<text fg={props.stale ? theme().text.feedback.warning.base : theme().text.muted}>
					{props.meta}
				</text>
			</box>
			<scrollbox
				ref={(scrollbox) => {
					scrollbox.verticalScrollBar.resetVisibilityControl();
					scrollbox.horizontalScrollBar.resetVisibilityControl();
				}}
				width="100%"
				flexGrow={1}
				minHeight={0}
				paddingRight={1}
				scrollX={false}
			>
				{props.children}
			</scrollbox>
		</box>
	);
}

function CommentPreviewDialog(props: {
	context: Plugin.Context;
	title: string;
	meta: string;
	stale: boolean;
	content: string;
	theme: () => ResolvedTheme;
}) {
	const scene = useRenderer();
	const theme = () => props.theme();
	const background = () => theme().surface("dialog").background.base;
	let markdownView: Renderable | undefined;
	const syntaxStyle = createMemo(() =>
		SyntaxStyle.fromStyles(markdownSyntaxStyles(theme(), background()), scene.nativeScene),
	);
	createEffect((previous: SyntaxStyle | undefined) => {
		const style = syntaxStyle();
		if (markdownView) {
			updateMarkdownCode(markdownView, style);
		}
		previous?.destroy();
		return style;
	}, undefined);
	onCleanup(() => syntaxStyle().destroy());
	return (
		<PreviewDialogShell
			context={props.context}
			title={props.title}
			meta={props.meta}
			stale={props.stale}
			theme={props.theme}
		>
			<markdown
				ref={(renderable) => {
					markdownView = renderable;
					updateMarkdownCode(renderable, syntaxStyle());
				}}
				width="100%"
				content={props.content}
				syntaxStyle={syntaxStyle()}
				fg={theme().markdown.text}
				bg={background()}
				tableOptions={{ wrapMode: "char" }}
			/>
		</PreviewDialogShell>
	);
}

function annotationLine(annotation: CheckAnnotation): string {
	const head = [annotation.level, annotation.path].filter(Boolean).join(" · ");
	const body = [annotation.title, annotation.message].filter(Boolean).join(" — ");
	if (head && body) {
		return `${head} — ${body}`;
	}
	return head || body;
}

function CheckRow(props: {
	check: CheckEntry;
	theme: ResolvedTheme;
	onOpenCheck: (url: string) => void;
}) {
	const target = checkLinkOf(props.check);
	const outcome = checkOutcomeOf(props.check);
	const failed = checkStatusOf(props.check) === "failed";
	const gloss = failed ? checkFailureGloss(props.check) : undefined;
	const annotations = failed ? (props.check.annotations ?? []) : [];
	const moreAnnotations = failed
		? Math.max(0, (props.check.annotationTotal ?? annotations.length) - annotations.length)
		: 0;
	const failedStep = failed ? props.check.failedStep : undefined;
	return (
		<box flexDirection="column" flexShrink={0} paddingBottom={1}>
			<box flexDirection="row" flexWrap="wrap" gap={1}>
				<text fg={props.theme.text.base}>{checkNameOf(props.check)}</text>
				{outcome ? <text fg={props.theme.text.muted}>{outcome}</text> : null}
			</box>
			{gloss ? <text fg={props.theme.text.muted}>{gloss}</text> : null}
			{annotations.map((annotation) => (
				<text fg={props.theme.text.muted}>{annotationLine(annotation)}</text>
			))}
			{moreAnnotations > 0 ? (
				<text fg={props.theme.text.muted}>
					+{moreAnnotations} more {moreAnnotations === 1 ? "annotation" : "annotations"}
				</text>
			) : null}
			{failedStep ? <text fg={props.theme.text.muted}>Step failed: {failedStep}</text> : null}
			{target ? (
				<box flexDirection="row" flexWrap="wrap">
					{/* Terminals vary on OSC-8 following, so left-click opens like the PR number. */}
					<text
						flexShrink={1}
						fg={props.theme.markdown.link}
						onMouseUp={(event) => {
							if (event.button !== 0) {
								return;
							}
							event.stopPropagation();
							props.onOpenCheck(target);
						}}
					>
						<a href={target}>
							<u>{target}</u>
						</a>
					</text>
				</box>
			) : null}
		</box>
	);
}

function ChecksPreviewDialog(props: {
	context: Plugin.Context;
	title: string;
	meta: string;
	stale: boolean;
	sections: Array<{ status: CheckStatus; checks: CheckEntry[] }>;
	grouped: boolean;
	theme: () => ResolvedTheme;
	onOpenCheck: (url: string) => void;
}) {
	const theme = () => props.theme();
	const filtered = () => !props.grouped;
	const emptyMessage = () =>
		filtered() ? `No ${props.sections[0]?.status} checks.` : "No checks reported";
	const hasRows = () => props.sections.some((section) => section.checks.length > 0);
	return (
		<PreviewDialogShell
			context={props.context}
			title={props.title}
			meta={props.meta}
			stale={props.stale}
			theme={props.theme}
		>
			{hasRows() ? (
				<box flexDirection="column" width="100%">
					{props.sections.map((section) => (
						<box flexDirection="column" flexShrink={0}>
							{filtered() ? null : (
								<box flexDirection="column" flexShrink={0} paddingBottom={1}>
									<text
										fg={
											section.status === "failed"
												? theme().text.feedback.warning.base
												: theme().text.base
										}
									>
										<b>
											{CHECK_STATUS_LABELS[section.status]} ({section.checks.length})
										</b>
									</text>
								</box>
							)}
							{section.checks.map((check) => (
								<CheckRow check={check} theme={theme()} onOpenCheck={props.onOpenCheck} />
							))}
						</box>
					))}
				</box>
			) : (
				<text fg={theme().text.muted}>{emptyMessage()}</text>
			)}
		</PreviewDialogShell>
	);
}

function FailedNameRow(props: {
	label: string;
	tone: Tone;
	theme: ResolvedTheme;
	onPress: () => void;
}) {
	const [over, setOver] = createSignal(false);
	return (
		<box
			flexShrink={0}
			onMouseOver={() => setOver(true)}
			onMouseOut={() => setOver(false)}
			onMouseUp={(event) => {
				if (event.button !== 0) {
					return;
				}
				event.stopPropagation();
				props.onPress();
			}}
		>
			<text
				flexShrink={1}
				wrapMode="char"
				fg={over() ? props.theme.markdown.link : toneColor(props.theme, props.tone)}
				attributes={over() ? TextAttributes.UNDERLINE : undefined}
			>
				{props.label}
			</text>
		</box>
	);
}

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: tracked baseline (97 lines); extract helpers when touched
function CiBlock(props: {
	counts: CheckCounts;
	failedChecks: CheckEntry[];
	theme: ResolvedTheme;
	onPreviewChecks: (filter: CheckStatus | "all") => void;
}) {
	const state = createMemo(() => ciStateOf(props.counts));
	const [tick, setTick] = createSignal(0);
	const [over, setOver] = createSignal(false);
	const [innerWidth, setInnerWidth] = createSignal(CI_BAR_FALLBACK_WIDTH);
	let track: Renderable | undefined;

	const measureTrack = () => {
		if (!track) {
			return;
		}
		const width = Math.floor(track.width);
		if (Number.isFinite(width) && width > 1) {
			setInnerWidth(Math.max(1, width - 2));
		}
	};
	onCleanup(() => track?.off("resize", measureTrack));
	onMount(measureTrack);

	createEffect(() => {
		if (props.counts.pending <= 0) {
			return;
		}
		const timer = setInterval(() => {
			setTick((value) => value + 1);
		}, CI_TICK_MS);
		timer.unref?.();
		onCleanup(() => clearInterval(timer));
	});

	const segments = createMemo(() => ciBarSegments(props.counts, innerWidth()));
	const cellsFor = (status: CheckStatus) =>
		segments().find((segment) => segment.status === status)?.cells ?? 0;
	const ciLabelColor = () => (over() ? props.theme.markdown.link : props.theme.text.muted);
	const statusColor = () => {
		const current = state();
		if (current === "running") {
			return toneColor(props.theme, "warning");
		}
		if (current === "failing") {
			return toneColor(props.theme, "error");
		}
		return toneColor(props.theme, "success");
	};
	const statusFg = () => (over() ? props.theme.markdown.link : statusColor());
	const ciAttributes = () => (over() ? TextAttributes.UNDERLINE : undefined);

	return (
		<Show
			when={state() !== "none"}
			fallback={<text fg={props.theme.text.muted}>No checks reported</text>}
		>
			<box flexDirection="column">
				<box
					flexDirection="row"
					flexWrap="wrap"
					onMouseOver={() => setOver(true)}
					onMouseOut={() => setOver(false)}
					onMouseUp={(event) => {
						if (event.button !== 0) {
							return;
						}
						event.stopPropagation();
						props.onPreviewChecks("all");
					}}
				>
					<text fg={ciLabelColor()} attributes={ciAttributes()}>
						CI{" "}
					</text>
					<Show
						when={state() === "running"}
						fallback={
							<text fg={statusFg()} attributes={ciAttributes()}>
								{state() === "failing" ? "✗ failing" : "✓ passing"}
							</text>
						}
					>
						<text fg={statusFg()} attributes={ciAttributes()}>
							{`${SPINNER_FRAMES[tick() % SPINNER_FRAMES.length]} running`}
						</text>
					</Show>
				</box>
				<box
					flexDirection="row"
					flexWrap="no-wrap"
					width="100%"
					ref={(renderable) => {
						track = renderable;
						measureTrack();
						renderable.on("resize", measureTrack);
					}}
				>
					<text flexShrink={0} fg={props.theme.text.muted}>
						[
					</text>
					<Show when={cellsFor("passed") > 0}>
						<text flexShrink={0} fg={toneColor(props.theme, "success")}>
							{CI_BAR_GLYPHS.passed.repeat(cellsFor("passed"))}
						</text>
					</Show>
					<Show when={cellsFor("failed") > 0}>
						<text flexShrink={0} fg={toneColor(props.theme, "error")}>
							{CI_BAR_GLYPHS.failed.repeat(cellsFor("failed"))}
						</text>
					</Show>
					<Show when={cellsFor("pending") > 0}>
						<text flexShrink={0} fg={pendingPulseColor(props.theme, tick())}>
							{CI_BAR_GLYPHS.pending.repeat(cellsFor("pending"))}
						</text>
					</Show>
					<Show when={cellsFor("skipped") > 0}>
						<text flexShrink={0} fg={props.theme.text.muted}>
							{CI_BAR_GLYPHS.skipped.repeat(cellsFor("skipped"))}
						</text>
					</Show>
					<text flexShrink={0} fg={props.theme.text.muted}>
						]
					</text>
				</box>
				<box flexDirection="row" flexWrap="wrap">
					<CountTarget
						label={`✓ ${props.counts.passed}`}
						theme={props.theme}
						fg={toneColor(props.theme, "success")}
						onPress={() => props.onPreviewChecks("passed")}
					/>
					<text flexShrink={0} fg={props.theme.text.muted}>
						{"  "}
					</text>
					<CountTarget
						label={`✗ ${props.counts.failed}`}
						theme={props.theme}
						fg={toneColor(props.theme, "error")}
						onPress={() => props.onPreviewChecks("failed")}
					/>
					<text flexShrink={0} fg={props.theme.text.muted}>
						{"  "}
					</text>
					<CountTarget
						label={`◌ ${props.counts.pending}`}
						theme={props.theme}
						fg={toneColor(props.theme, "warning")}
						onPress={() => props.onPreviewChecks("pending")}
					/>
					<Show when={props.counts.skipped > 0}>
						<text flexShrink={0} fg={props.theme.text.muted}>
							{"  "}
						</text>
						<CountTarget
							label={`⊘ ${props.counts.skipped} skipped`}
							theme={props.theme}
							fg={props.theme.text.muted}
							onPress={() => props.onPreviewChecks("skipped")}
						/>
					</Show>
				</box>
				<Show when={props.failedChecks.length > 0}>
					<box flexDirection="column">
						<For each={props.failedChecks.slice(0, FAILED_NAMES_LIMIT)}>
							{(check) => (
								<FailedNameRow
									label={`✗ ${checkNameOf(check)}`}
									tone="error"
									theme={props.theme}
									onPress={() => props.onPreviewChecks("failed")}
								/>
							)}
						</For>
						<Show when={props.failedChecks.length > FAILED_NAMES_LIMIT}>
							<FailedNameRow
								label={`+${props.failedChecks.length - FAILED_NAMES_LIMIT} more failed`}
								tone="muted"
								theme={props.theme}
								onPress={() => props.onPreviewChecks("failed")}
							/>
						</Show>
					</box>
				</Show>
			</box>
		</Show>
	);
}

function PrCard(props: {
	pr: PullRequest;
	now: number;
	loading: boolean;
	fetchedAt: number;
	theme: ResolvedTheme;
	onOpen: () => void;
	onPreview: (mode: PreviewMode) => void;
	onPreviewChecks: (filter: CheckStatus | "all") => void;
}) {
	// One memoized summary per card: the merge, review, and checks lines share it.
	const summary = createMemo(() => summarize(props.pr));
	const unresolvedLowerBound = () =>
		props.pr.preview.threads.length < props.pr.preview.totals.threads;
	const unresolvedTone = (): Tone =>
		props.pr.unresolvedThreads > 0 || unresolvedLowerBound() ? "warning" : "success";
	return (
		<>
			<box>
				{/* Spans get no mouse events, so the number link needs its own text node. */}
				<box flexDirection="row" gap={1}>
					<text
						flexShrink={0}
						fg={toneColor(props.theme, props.pr.isDraft ? "warning" : "success")}
					>
						●
					</text>
					<text
						flexShrink={0}
						fg={props.theme.markdown.link}
						onMouseUp={(event) => {
							if (event.button !== 0) {
								return;
							}
							event.stopPropagation();
							void props.onOpen();
						}}
					>
						<a href={props.pr.url}>
							<u>
								<b>#{props.pr.number}</b>
							</u>
						</a>
					</text>
					<text flexShrink={1} fg={props.theme.text.base}>
						{clean(props.pr.title)}
					</text>
				</box>
				<text fg={props.theme.text.muted}>
					{clean(props.pr.headRefName)} {"->"} {clean(props.pr.baseRefName)}
				</text>
				<Show when={props.pr.isDraft}>
					<text fg={toneColor(props.theme, "warning")}>
						<b>Draft</b>
					</text>
				</Show>
			</box>
			<box>
				<box flexDirection="row" flexWrap="wrap">
					<text fg={props.theme.text.muted}>Review: </text>
					<text fg={toneColor(props.theme, REVIEW_TONE[props.pr.reviewDecision])}>
						{summary().review}
					</text>
				</box>
				<text fg={toneColor(props.theme, MERGE_TONE[summary().merge])}>
					<b>{summary().merge}</b>
				</text>
				<CiBlock
					counts={summary().checks}
					failedChecks={checksByStatus(props.pr.statusCheckRollup).failed}
					theme={props.theme}
					onPreviewChecks={props.onPreviewChecks}
				/>
			</box>
			<box>
				<text fg={props.theme.text.base}>
					+{props.pr.additions.toLocaleString()} / -{props.pr.deletions.toLocaleString()} /{" "}
					{props.pr.changedFiles} files
				</text>
				<box flexDirection="row" flexWrap="wrap">
					<CountTarget
						label={unresolvedCountLabel(props.pr)}
						theme={props.theme}
						fg={toneColor(props.theme, unresolvedTone())}
						onPress={() => props.onPreview("unresolved")}
					/>
					<text flexShrink={0} fg={props.theme.text.muted}>
						{" / "}
					</text>
					<CountTarget
						label={`${props.pr.preview.totals.threads} threads`}
						theme={props.theme}
						onPress={() => props.onPreview("threads")}
					/>
				</box>
				<text fg={props.theme.text.muted}>Updated {ageOf(props.pr.updatedAt, props.now)}</text>
				<text fg={props.theme.text.muted}>
					{props.loading ? "Refreshing..." : `Checked ${ageOf(props.fetchedAt, props.now)}`}
				</text>
			</box>
		</>
	);
}

export default Plugin.define({
	id: "pr-sidebar",
	// biome-ignore lint/complexity/noExcessiveLinesPerFunction: tracked baseline (446 lines); extract helpers when touched
	setup(context) {
		const [state, setState] = createSignal<Snapshot>({
			pr: null,
			error: "",
			fetchedAt: 0,
			now: Date.now(),
			loading: false,
		});
		const [expanded, setExpanded] = createSignal(true);
		const [rerunGuards, setRerunGuards] = createSignal<Record<string, RerunGuard>>({});
		const [mergeGuards, setMergeGuards] = createSignal<Record<string, MergeGuard>>({});
		const [rerunClock, setRerunClock] = createSignal(0);
		const rerunTimers = new Map<string, ReturnType<typeof setTimeout>>();
		let monitor: Monitor | undefined;
		const lifecycle = new AbortController();

		const directory = () => {
			if (context.location?.directory) {
				return context.location.directory;
			}
			try {
				return context.data.location.default().directory;
			} catch {
				return "";
			}
		};
		// Hide PR data fetched for a previous directory while the monitor catches up.
		const pr = () => (state().directory === directory() ? state().pr : null);
		const noActivePR = () => {
			const snapshot = state();
			return (
				snapshot.directory === directory() &&
				snapshot.pr === null &&
				snapshot.error === "" &&
				snapshot.fetchedAt > 0 &&
				Boolean(snapshot.branch && snapshot.branch !== "HEAD")
			);
		};
		const sidebarVisible = () => Boolean(pr() || state().error || noActivePR());
		const errorText = () => `${pr() ? "STALE: " : ""}${state().error}`;
		const theme = () => context.theme;
		const toast = (message: string, variant: "info" | "success" | "warning" | "error" = "info") =>
			context.ui.toast.show({ title: "Pull Request", message, variant });

		async function open() {
			const value = pr();
			if (!value) {
				return;
			}
			const message = await openBrowser(value.url, directory(), lifecycle.signal);
			if (message && !lifecycle.signal.aborted) {
				toast(`${message} ${value.url}`, "warning");
			}
		}

		async function copy() {
			const value = pr();
			if (!value) {
				return;
			}
			const ok = await copyToClipboard(value.url, directory(), lifecycle.signal);
			if (!lifecycle.signal.aborted) {
				toast(ok ? "PR URL copied" : "Could not copy PR URL", ok ? "success" : "error");
			}
		}

		const prKeyOf = (value: Pick<PullRequest, "url">) => `${directory()}\0${value.url}`;
		const clearRerunTimer = (prKey: string) => {
			const timer = rerunTimers.get(prKey);
			if (timer !== undefined) {
				clearTimeout(timer);
				rerunTimers.delete(prKey);
			}
		};
		const clearAllRerunTimers = () => {
			for (const timer of rerunTimers.values()) {
				clearTimeout(timer);
			}
			rerunTimers.clear();
		};
		const armRerunTimer = (prKey: string) => {
			clearRerunTimer(prKey);
			const timer = setTimeout(() => {
				if (rerunTimers.get(prKey) === timer) {
					rerunTimers.delete(prKey);
				}
				setRerunClock((value) => value + 1);
			}, RERUN_COOLDOWN_MS);
			timer.unref?.();
			rerunTimers.set(prKey, timer);
		};
		function rerunAction() {
			rerunClock();
			const value = pr();
			const key = value ? prKeyOf(value) : "";
			return rerunActionState({
				pr: value,
				prKey: key,
				guard: key ? rerunGuards()[key] : undefined,
				stale: state().error !== "",
				now: Date.now(),
			});
		}

		const activeRerunGuard = (guard: RerunGuard) => rerunGuards()[guard.prKey] === guard;
		const putRerunGuard = (guard: RerunGuard) => {
			setRerunGuards((guards) => ({ ...guards, [guard.prKey]: guard }));
		};
		const updateRerunGuard = (guard: RerunGuard, next: RerunGuard) => {
			if (!activeRerunGuard(guard)) {
				return;
			}
			setRerunGuards((guards) => ({ ...guards, [guard.prKey]: next }));
		};
		const releaseRerunGuard = (guard: RerunGuard) => {
			if (!activeRerunGuard(guard)) {
				return;
			}
			clearRerunTimer(guard.prKey);
			setRerunGuards((guards) => {
				if (guards[guard.prKey] !== guard) {
					return guards;
				}
				const next = { ...guards };
				delete next[guard.prKey];
				return next;
			});
		};
		const reportRerunResult = (result: RerunResult, guard: RerunGuard) => {
			if (result.requested.length === 0) {
				if (result.failed.length > 0) {
					toast("Could not rerun failed checks", "error");
				}
				releaseRerunGuard(guard);
				return;
			}
			if (result.failed.length > 0) {
				toast(
					`Rerun requested for ${result.requested.length} of ${result.requested.length + result.failed.length} failed workflow runs`,
					"warning",
				);
			} else {
				toast(
					`Rerun requested for ${result.requested.length} ${result.requested.length === 1 ? "failed workflow run" : "failed workflow runs"}`,
					"success",
				);
			}
			const accepted: Record<string, string> = {};
			for (const runId of result.requested) {
				const key = String(runId);
				accepted[key] = guard.baselineByRun[key] ?? "";
			}
			updateRerunGuard(guard, { ...guard, baselineByRun: accepted, inFlight: false });
			monitor?.tick(true);
		};
		async function startRerun(
			value: PullRequest,
			targetDirectory: string,
			targetKey: string,
			baselineByRun: Record<string, string>,
		) {
			const guard: RerunGuard = {
				prKey: targetKey,
				confirmedAt: Date.now(),
				baselineByRun,
				inFlight: true,
			};
			putRerunGuard(guard);
			armRerunTimer(targetKey);
			try {
				const result = await rerunFailedRuns(value, targetDirectory, lifecycle.signal);
				if (lifecycle.signal.aborted) {
					return;
				}
				reportRerunResult(result, guard);
			} catch {
				if (lifecycle.signal.aborted) {
					return;
				}
				toast("Could not rerun failed checks", "error");
				releaseRerunGuard(guard);
			}
		}
		const currentRerunTarget = ({
			current,
			targetKey,
			targetDirectory,
			runIds,
			baselineSignature,
		}: {
			current: PullRequest | null;
			targetKey: string;
			targetDirectory: string;
			runIds: number[];
			baselineSignature: string;
		}): PullRequest | "changed" | undefined => {
			if (
				!current ||
				prKeyOf(current) !== targetKey ||
				directory() !== targetDirectory ||
				rerunAction() !== "enabled"
			) {
				return undefined;
			}
			const currentRunIds = rerunRunIdsOf(current);
			const sameRuns =
				currentRunIds.length === runIds.length &&
				runIds.every((runId) => currentRunIds.includes(runId));
			if (!sameRuns || checksStateSignature(current.statusCheckRollup) !== baselineSignature) {
				return "changed";
			}
			return current;
		};
		async function rerun() {
			const value = pr();
			if (!value || rerunAction() !== "enabled") {
				return;
			}
			const runIds = rerunRunIdsOf(value);
			if (runIds.length === 0) {
				return;
			}
			const targetDirectory = directory();
			const targetKey = prKeyOf(value);
			const baselineSignature = checksStateSignature(value.statusCheckRollup);
			const baselineByRun = checksSignaturesForRuns(value, runIds);
			const confirmed = await context.ui.dialog.confirm({
				title: "Rerun failed checks",
				message: `Rerun failed jobs for ${runIds.length} ${runIds.length === 1 ? "failed workflow run" : "failed workflow runs"} on PR #${value.number}?`,
				label: { confirm: "Rerun", cancel: "Cancel" },
			});
			if (confirmed !== true || lifecycle.signal.aborted) {
				return;
			}
			const current = currentRerunTarget({
				current: pr(),
				targetKey,
				targetDirectory,
				runIds,
				baselineSignature,
			});
			if (current === "changed") {
				toast("Checks changed; confirm Rerun again", "warning");
				return;
			}
			if (!current) {
				return;
			}
			await startRerun(current, targetDirectory, targetKey, baselineByRun);
		}

		// A still-pending guard survives branch switches and refreshes until
		// its merge command settles. A settled guard is released only when a
		// fresh snapshot no longer shows that PR (merged/cleared or branch
		// switch): a slower refresh that began before the merge completed
		// publishes a pre-merge snapshot of the same PR and must not reopen
		// Merge in the gap before the forced refresh runs. Queued merges
		// delete the guard at settle time instead (see startMerge).
		const publish = (value: Snapshot) => {
			setState(value);
			if (value.error !== "") {
				return;
			}
			const key = value.pr ? `${value.directory ?? directory()}\0${value.pr.url}` : "";
			setMergeGuards((guards) => {
				let next: Record<string, MergeGuard> | undefined;
				for (const [guardKey, guard] of Object.entries(guards)) {
					if (!guard.inFlight && guardKey !== key) {
						next ??= { ...guards };
						delete next[guardKey];
					}
				}
				return next ?? guards;
			});
		};

		function mergeAction() {
			const value = pr();
			const key = value ? prKeyOf(value) : "";
			return mergeActionState({
				pr: value,
				guard: key ? mergeGuards()[key] : undefined,
				stale: state().error !== "" || state().loading,
			});
		}

		async function merge() {
			const value = pr();
			if (!value || mergeAction() !== "enabled") {
				return;
			}
			const targetDirectory = directory();
			const targetKey = prKeyOf(value);
			const baselineSignature = mergeStateSignature(value);
			const confirmed = await context.ui.dialog.confirm({
				title: "Merge pull request",
				message: `Merge PR #${value.number} "${clean(value.title)}"?`,
				label: { confirm: "Merge", cancel: "Cancel" },
			});
			if (confirmed !== true || lifecycle.signal.aborted) {
				return;
			}
			const checked = mergeRejection(pr(), targetKey, targetDirectory, baselineSignature);
			if (checked === undefined) {
				return;
			}
			if (typeof checked === "string") {
				toast(checked, "warning");
				return;
			}
			await startMerge(checked, targetDirectory, targetKey);
		}

		// Post-confirmation revalidation: the confirmed PR, a warning toast
		// message, or undefined when the target changed identity silently
		// (branch/directory switch) and the caller should just return.
		const mergeRejection = (
			current: PullRequest | null,
			targetKey: string,
			targetDirectory: string,
			baselineSignature: string,
		): PullRequest | string | undefined => {
			if (!current || prKeyOf(current) !== targetKey || directory() !== targetDirectory) {
				return undefined;
			}
			if (mergeStateSignature(current) !== baselineSignature) {
				return "PR changed; confirm Merge again";
			}
			if (mergeAction() !== "enabled") {
				return state().loading
					? "PR is refreshing; confirm Merge again"
					: "PR changed; confirm Merge again";
			}
			return current;
		};

		async function startMerge(value: PullRequest, targetDirectory: string, targetKey: string) {
			const guard: MergeGuard = { inFlight: true };
			const releaseGuard = () =>
				setMergeGuards((guards) => {
					if (guards[targetKey] !== guard) {
						return guards;
					}
					const next = { ...guards };
					delete next[targetKey];
					return next;
				});
			setMergeGuards((guards) => ({ ...guards, [targetKey]: guard }));
			try {
				const output = await mergePullRequest(value, targetDirectory, lifecycle.signal);
				if (lifecycle.signal.aborted) {
					return;
				}
				if (/queue/i.test(output)) {
					// Queued, not merged: the PR may still be open after the
					// refresh, so release immediately instead of settling.
					releaseGuard();
					toast(`Queued PR #${value.number} for merge`, "success");
				} else {
					setMergeGuards((guards) =>
						guards[targetKey] === guard ? { ...guards, [targetKey]: { inFlight: false } } : guards,
					);
					toast(`Merged PR #${value.number}`, "success");
				}
				monitor?.tick(true);
			} catch {
				if (lifecycle.signal.aborted) {
					return;
				}
				toast(`Could not merge PR #${value.number}`, "error");
				releaseGuard();
				monitor?.tick(true);
			}
		}

		function openCommentPreview(mode: PreviewMode) {
			const value = pr();
			if (!value) {
				return;
			}
			const snapshot = state();
			const content = commentPreviewMarkdown(value.preview, mode);
			const freshness = `PR #${value.number} ${clean(value.title)} · Checked ${ageOf(snapshot.fetchedAt)}`;
			const stale = snapshot.error !== "";
			const meta = stale ? `${freshness} · STALE: ${snapshot.error}` : freshness;
			context.renderer.clearSelection();
			context.ui.dialog.show(() => (
				<CommentPreviewDialog
					context={context}
					title={PREVIEW_TITLES[mode]}
					meta={meta}
					stale={stale}
					content={content}
					theme={theme}
				/>
			));
			context.ui.dialog.set({ size: "xlarge", centered: true });
		}

		async function openCheckRun(url: string) {
			const message = await openBrowser(url, directory(), lifecycle.signal);
			if (message && !lifecycle.signal.aborted) {
				toast(`${message} ${url}`, "warning");
			}
		}

		function openChecksPreview(filter: CheckStatus | "all") {
			const value = pr();
			if (!value) {
				return;
			}
			const snapshot = state();
			const grouped = checksByStatus(value.statusCheckRollup);
			const sections =
				filter === "all"
					? CHECK_STATUSES.map((status) => ({ status, checks: grouped[status] })).filter(
							(section) => section.checks.length > 0,
						)
					: [{ status: filter, checks: grouped[filter] }];
			const title = filter === "all" ? "All checks" : `${CHECK_STATUS_LABELS[filter]} checks`;
			const freshness = `PR #${value.number} ${clean(value.title)} · Checked ${ageOf(snapshot.fetchedAt)}`;
			const stale = snapshot.error !== "";
			const meta = stale ? `${freshness} · STALE: ${snapshot.error}` : freshness;
			context.renderer.clearSelection();
			context.ui.dialog.show(() => (
				<ChecksPreviewDialog
					context={context}
					title={title}
					meta={meta}
					stale={stale}
					sections={sections}
					grouped={filter === "all"}
					theme={theme}
					onOpenCheck={(url) => void openCheckRun(url)}
				/>
			));
			context.ui.dialog.set({ size: "xlarge", centered: true });
		}

		function Card() {
			onMount(() => {
				monitor = createMonitor({ directory, publish });
				monitor.tick();
				const timer = setInterval(() => {
					monitor?.tick();
				}, POLL_MS);
				// Never hold the process open on this timer alone; the host owns lifetime.
				timer.unref?.();
				onCleanup(() => clearInterval(timer));
			});
			onCleanup(() => {
				clearAllRerunTimers();
				monitor?.stop();
				monitor = undefined;
			});
			// A stable root keeps the slot mounted while the first lookup is in flight.
			return (
				<box visible={sidebarVisible()} gap={1} flexShrink={0}>
					<box
						flexDirection="row"
						gap={1}
						onMouseDown={(event) => {
							if (event.button !== 0) {
								return;
							}
							event.stopPropagation();
							setExpanded((value) => !value);
						}}
					>
						<text fg={theme().text.base}>{expanded() ? "▼" : "▶"}</text>
						<text fg={theme().text.base}>
							<b>Pull Request</b>
						</text>
					</box>
					{expanded() ? (
						<>
							<Show when={pr()}>
								{(p) => (
									<PrCard
										pr={p()}
										now={state().now}
										loading={state().loading}
										fetchedAt={state().fetchedAt}
										theme={theme()}
										onOpen={open}
										onPreview={openCommentPreview}
										onPreviewChecks={openChecksPreview}
									/>
								)}
							</Show>
							<Show when={noActivePR()}>
								<text fg={theme().text.muted}>No active pull request</text>
							</Show>
							<Show when={state().error}>
								<text fg={theme().text.feedback.warning.base}>{errorText()}</text>
							</Show>
							<Show when={rerunAction() !== "hidden" || Boolean(pr())}>
								<box flexDirection="row" gap={1} flexWrap="wrap">
									<Show when={pr()}>
										<ActionButton label="Copy URL" theme={theme()} onPress={() => void copy()} />
										<ActionButton label="Open" theme={theme()} onPress={() => void open()} />
									</Show>
									<Show when={rerunAction() !== "hidden"}>
										<ActionButton
											label="Rerun"
											theme={theme()}
											disabled={rerunAction() === "disabled"}
											onPress={() => void rerun()}
										/>
									</Show>
									<Show when={mergeAction() !== "hidden"}>
										<ActionButton
											label="Merge"
											theme={theme()}
											disabled={mergeAction() === "disabled"}
											onPress={() => void merge()}
										/>
									</Show>
								</box>
							</Show>
						</>
					) : null}
				</box>
			);
		}

		context.ui.slot({ append: "sidebar.content", render: () => <Card /> });
		context.keymap.layer(() => ({
			mode: "global",
			priority: 10,
			commands: [
				{
					id: "pr-sidebar.open",
					title: "PR: Open on GitHub",
					group: "Pull Request",
					palette: true,
					enabled: () => Boolean(pr()),
					run: () => void open(),
				},
				{
					id: "pr-sidebar.copy",
					title: "PR: Copy URL",
					group: "Pull Request",
					palette: true,
					enabled: () => Boolean(pr()),
					run: () => void copy(),
				},
				{
					id: "pr-sidebar.preview-unresolved",
					title: "PR: Preview unresolved comments",
					group: "Pull Request",
					palette: true,
					enabled: () => Boolean(pr()),
					run: () => openCommentPreview("unresolved"),
				},
				{
					id: "pr-sidebar.preview-all",
					title: "PR: Preview all comments",
					group: "Pull Request",
					palette: true,
					enabled: () => Boolean(pr()),
					run: () => openCommentPreview("all"),
				},
				{
					id: "pr-sidebar.refresh",
					title: "PR: Refresh status",
					group: "Pull Request",
					palette: true,
					run: () => monitor?.tick(true),
				},
			],
		}));
		const offIdle = context.data.on("session.execution.succeeded", () => {
			monitor?.tick(false, true);
		});
		const offBranch = context.data.on("vcs.branch.updated", () => {
			monitor?.tick();
		});
		return () => {
			lifecycle.abort();
			offIdle();
			offBranch();
			monitor?.stop();
		};
	},
});
