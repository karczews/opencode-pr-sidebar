/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import { useRenderer, useTerminalDimensions } from "@opentui/solid";
import type { ResolvedTheme } from "@opencode/theme/tui";
import {
	CodeRenderable,
	type Renderable,
	type RGBA,
	SyntaxStyle,
	TextAttributes,
	isRenderable,
} from "@opentui/core";
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import {
	ageOf,
	checksLineOf,
	clean,
	commentPreviewMarkdown,
	copyToClipboard,
	createMonitor,
	MERGE_TONE,
	type Monitor,
	openBrowser,
	type PreviewMode,
	type PullRequest,
	type Snapshot,
	summarize,
	type Tone,
	unresolvedCountLabel,
} from "./model.ts";

const POLL_MS = 5000;

const PREVIEW_TITLES: Record<PreviewMode, string> = {
	unresolved: "Unresolved review threads",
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

function lifecycleTone(state: PullRequest["state"]): Tone {
	if (state === "MERGED") {
		return "success";
	}
	if (state === "CLOSED") {
		return "error";
	}
	return "base";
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

function CountTarget(props: { label: string; theme: ResolvedTheme; onPress: () => void }) {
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
				fg={over() ? props.theme.markdown.link : props.theme.text.muted}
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

function CommentPreviewDialog(props: {
	context: Plugin.Context;
	title: string;
	meta: string;
	stale: boolean;
	content: string;
	theme: () => ResolvedTheme;
}) {
	const dims = useTerminalDimensions();
	const scene = useRenderer();
	const theme = () => props.theme();
	const background = () => theme().surface("dialog").background.base;
	let markdownView: Renderable | undefined;
	const close = () => {
		props.context.renderer.clearSelection();
		props.context.ui.dialog.clear();
	};
	props.context.keymap.layer(() => ({
		mode: "modal",
		priority: 10,
		commands: [{ bind: "escape", run: close }],
	}));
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
			</scrollbox>
		</box>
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
}) {
	// One memoized summary per card: the merge, review, and checks lines share it.
	const summary = createMemo(() => summarize(props.pr));
	return (
		<>
			<box>
				{/* Spans get no mouse events, so the number link needs its own text node. */}
				<box flexDirection="row" gap={1}>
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
			</box>
			<box>
				<text fg={toneColor(props.theme, lifecycleTone(props.pr.state))}>
					{summary().lifecycle}
				</text>
				<text fg={props.theme.text.muted}>Review: {summary().review}</text>
				<text fg={toneColor(props.theme, MERGE_TONE[summary().merge])}>
					<b>{summary().merge}</b>
				</text>
				<text
					fg={
						summary().checks.failed > 0
							? props.theme.text.feedback.warning.base
							: props.theme.text.muted
					}
				>
					{checksLineOf(summary().checks)}
				</text>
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
						onPress={() => props.onPreview("unresolved")}
					/>
					<text flexShrink={0} fg={props.theme.text.muted}>
						{" / "}
					</text>
					<CountTarget
						label={`${props.pr.totalComments} total comments`}
						theme={props.theme}
						onPress={() => props.onPreview("all")}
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
	setup(context) {
		const [state, setState] = createSignal<Snapshot>({
			pr: null,
			error: "",
			fetchedAt: 0,
			now: Date.now(),
			loading: false,
		});
		const [expanded, setExpanded] = createSignal(true);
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

		function openCommentPreview(mode: PreviewMode) {
			const value = pr();
			if (!value) {
				return;
			}
			const snapshot = state();
			const content = commentPreviewMarkdown(value.preview, mode);
			const freshness = `PR #${value.number} ${clean(value.title)} · Checked ${ageOf(snapshot.fetchedAt, snapshot.now)}`;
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

		function Card() {
			onMount(() => {
				monitor = createMonitor({ directory, publish: setState });
				monitor.tick();
				const timer = setInterval(() => {
					monitor?.tick();
				}, POLL_MS);
				// Never hold the process open on this timer alone; the host owns lifetime.
				timer.unref?.();
				onCleanup(() => clearInterval(timer));
			});
			onCleanup(() => {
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
									/>
								)}
							</Show>
							<Show when={noActivePR()}>
								<text fg={theme().text.muted}>No active pull request</text>
							</Show>
							<Show when={state().error}>
								<text fg={theme().text.feedback.warning.base}>{errorText()}</text>
							</Show>
							<box flexDirection="row" gap={1} flexWrap="wrap">
								<ActionButton
									label={state().loading ? "Refreshing" : "Refresh"}
									theme={theme()}
									disabled={state().loading}
									onPress={() => monitor?.tick(true)}
								/>
								<ActionButton label="Copy URL" theme={theme()} onPress={() => void copy()} />
								<ActionButton label="Open" theme={theme()} onPress={() => void open()} />
							</box>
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
