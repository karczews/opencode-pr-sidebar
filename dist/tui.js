import { memo as _$memo } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createComponent as _$createComponent } from "opentui:runtime-module:%40opentui%2Fsolid";
import { use as _$use } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createTextNode as _$createTextNode } from "opentui:runtime-module:%40opentui%2Fsolid";
import { effect as _$effect } from "opentui:runtime-module:%40opentui%2Fsolid";
import { insertNode as _$insertNode } from "opentui:runtime-module:%40opentui%2Fsolid";
import { insert as _$insert } from "opentui:runtime-module:%40opentui%2Fsolid";
import { setProp as _$setProp } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createElement as _$createElement } from "opentui:runtime-module:%40opentui%2Fsolid";
/** @jsxImportSource @opentui/solid */
import { Plugin } from "opentui:runtime-module:%40opencode%2Fplugin%2Ftui";
import { useRenderer, useTerminalDimensions } from "opentui:runtime-module:%40opentui%2Fsolid";
import { CodeRenderable, SyntaxStyle, TextAttributes, isRenderable } from "opentui:runtime-module:%40opentui%2Fcore";
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "opentui:runtime-module:solid-js";
import { ageOf, checksLineOf, clean, commentPreviewMarkdown, copyToClipboard, createMonitor, MERGE_TONE, openBrowser, summarize, unresolvedCountLabel } from "./model.js";
const POLL_MS = 5000;
const PREVIEW_TITLES = {
  unresolved: "Unresolved review threads",
  all: "All comments"
};
function toneColor(theme, tone) {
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
function lifecycleTone(state) {
  if (state === "MERGED") {
    return "success";
  }
  if (state === "CLOSED") {
    return "error";
  }
  return "base";
}
function ActionButton(props) {
  const [over, setOver] = createSignal(false);
  const disabled = () => props.disabled === true;
  const highlighted = () => over() && !disabled();
  return (() => {
    var _el$ = _$createElement("box"),
      _el$2 = _$createElement("text");
    _$insertNode(_el$, _el$2);
    _$setProp(_el$, "height", 1);
    _$setProp(_el$, "flexShrink", 0);
    _$setProp(_el$, "paddingLeft", 1);
    _$setProp(_el$, "paddingRight", 1);
    _$setProp(_el$, "onMouseOver", () => setOver(true));
    _$setProp(_el$, "onMouseOut", () => setOver(false));
    _$setProp(_el$, "onMouseUp", event => {
      if (event.button !== 0 || disabled()) {
        return;
      }
      event.stopPropagation();
      props.onPress();
    });
    _$insert(_el$2, () => props.label);
    _$effect(_p$ => {
      var _v$ = highlighted() ? props.theme.background.raised.high : props.theme.background.raised.base,
        _v$2 = disabled() ? props.theme.text.faint : props.theme.text.base;
      _v$ !== _p$.e && (_p$.e = _$setProp(_el$, "backgroundColor", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp(_el$2, "fg", _v$2, _p$.t));
      return _p$;
    }, {
      e: undefined,
      t: undefined
    });
    return _el$;
  })();
}
function CountTarget(props) {
  const [over, setOver] = createSignal(false);
  return (() => {
    var _el$3 = _$createElement("box"),
      _el$4 = _$createElement("text");
    _$insertNode(_el$3, _el$4);
    _$setProp(_el$3, "flexShrink", 0);
    _$setProp(_el$3, "onMouseOver", () => setOver(true));
    _$setProp(_el$3, "onMouseOut", () => setOver(false));
    _$setProp(_el$3, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      props.onPress();
    });
    _$insert(_el$4, () => props.label);
    _$effect(_p$ => {
      var _v$3 = over() ? props.theme.markdown.link : props.theme.text.muted,
        _v$4 = over() ? TextAttributes.UNDERLINE : undefined;
      _v$3 !== _p$.e && (_p$.e = _$setProp(_el$4, "fg", _v$3, _p$.e));
      _v$4 !== _p$.t && (_p$.t = _$setProp(_el$4, "attributes", _v$4, _p$.t));
      return _p$;
    }, {
      e: undefined,
      t: undefined
    });
    return _el$3;
  })();
}
function markdownSyntaxStyles(theme, bg) {
  const markdown = theme.markdown;
  return {
    default: {
      fg: markdown.text,
      bg
    },
    "markup.heading": {
      fg: markdown.heading,
      bg,
      bold: true
    },
    "markup.strong": {
      fg: markdown.strong,
      bg,
      bold: true
    },
    "markup.italic": {
      fg: markdown.emphasis,
      bg,
      italic: true
    },
    "markup.list": {
      fg: markdown.listItem,
      bg
    },
    "markup.quote": {
      fg: markdown.blockQuote,
      bg,
      italic: true
    },
    "markup.raw": {
      fg: markdown.code,
      bg
    },
    "markup.link": {
      fg: markdown.link,
      bg,
      underline: true
    },
    "markup.link.url": {
      fg: markdown.link,
      bg,
      underline: true
    },
    "markup.link.label": {
      fg: markdown.linkText,
      bg,
      underline: true
    },
    "markup.strikethrough": {
      fg: theme.text.muted,
      bg,
      dim: true
    }
  };
}
function updateMarkdownCode(renderable, syntaxStyle) {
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
function CommentPreviewDialog(props) {
  const dims = useTerminalDimensions();
  const scene = useRenderer();
  const theme = () => props.theme();
  const background = () => theme().surface("dialog").background.base;
  let markdownView;
  const close = () => {
    props.context.renderer.clearSelection();
    props.context.ui.dialog.clear();
  };
  props.context.keymap.layer(() => ({
    mode: "modal",
    priority: 10,
    commands: [{
      bind: "escape",
      run: close
    }]
  }));
  const syntaxStyle = createMemo(() => SyntaxStyle.fromStyles(markdownSyntaxStyles(theme(), background()), scene.nativeScene));
  createEffect(previous => {
    const style = syntaxStyle();
    if (markdownView) {
      updateMarkdownCode(markdownView, style);
    }
    previous?.destroy();
    return style;
  }, undefined);
  onCleanup(() => syntaxStyle().destroy());
  return (() => {
    var _el$5 = _$createElement("box"),
      _el$6 = _$createElement("box"),
      _el$7 = _$createElement("text"),
      _el$8 = _$createElement("b"),
      _el$9 = _$createElement("box"),
      _el$0 = _$createElement("text"),
      _el$1 = _$createElement("u"),
      _el$11 = _$createElement("scrollbox"),
      _el$12 = _$createElement("markdown");
    _$insertNode(_el$5, _el$6);
    _$insertNode(_el$5, _el$11);
    _$setProp(_el$5, "flexDirection", "column");
    _$setProp(_el$5, "width", "100%");
    _$setProp(_el$5, "paddingLeft", 2);
    _$setProp(_el$5, "paddingRight", 2);
    _$setProp(_el$5, "paddingBottom", 1);
    _$insertNode(_el$6, _el$7);
    _$insertNode(_el$6, _el$9);
    _$setProp(_el$6, "flexDirection", "row");
    _$setProp(_el$6, "flexShrink", 0);
    _$setProp(_el$6, "paddingBottom", 1);
    _$insertNode(_el$7, _el$8);
    _$setProp(_el$7, "flexGrow", 1);
    _$insert(_el$8, () => props.title);
    _$insertNode(_el$9, _el$0);
    _$setProp(_el$9, "flexShrink", 0);
    _$setProp(_el$9, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      close();
    });
    _$insertNode(_el$0, _el$1);
    _$insertNode(_el$1, _$createTextNode(`Close (esc)`));
    _$insertNode(_el$11, _el$12);
    _$use(scrollbox => {
      scrollbox.verticalScrollBar.resetVisibilityControl();
      scrollbox.horizontalScrollBar.resetVisibilityControl();
    }, _el$11);
    _$setProp(_el$11, "width", "100%");
    _$setProp(_el$11, "flexGrow", 1);
    _$setProp(_el$11, "minHeight", 0);
    _$setProp(_el$11, "paddingRight", 1);
    _$setProp(_el$11, "scrollX", false);
    _$use(renderable => {
      markdownView = renderable;
      updateMarkdownCode(renderable, syntaxStyle());
    }, _el$12);
    _$setProp(_el$12, "width", "100%");
    _$setProp(_el$12, "tableOptions", {
      wrapMode: "char"
    });
    _$effect(_p$ => {
      var _v$5 = Math.max(1, dims().height - 4),
        _v$6 = background(),
        _v$7 = theme().text.base,
        _v$8 = theme().markdown.link,
        _v$9 = props.content,
        _v$0 = syntaxStyle(),
        _v$1 = theme().markdown.text,
        _v$10 = background();
      _v$5 !== _p$.e && (_p$.e = _$setProp(_el$5, "height", _v$5, _p$.e));
      _v$6 !== _p$.t && (_p$.t = _$setProp(_el$5, "backgroundColor", _v$6, _p$.t));
      _v$7 !== _p$.a && (_p$.a = _$setProp(_el$7, "fg", _v$7, _p$.a));
      _v$8 !== _p$.o && (_p$.o = _$setProp(_el$0, "fg", _v$8, _p$.o));
      _v$9 !== _p$.i && (_p$.i = _$setProp(_el$12, "content", _v$9, _p$.i));
      _v$0 !== _p$.n && (_p$.n = _$setProp(_el$12, "syntaxStyle", _v$0, _p$.n));
      _v$1 !== _p$.s && (_p$.s = _$setProp(_el$12, "fg", _v$1, _p$.s));
      _v$10 !== _p$.h && (_p$.h = _$setProp(_el$12, "bg", _v$10, _p$.h));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined,
      n: undefined,
      s: undefined,
      h: undefined
    });
    return _el$5;
  })();
}
function PrCard(props) {
  // One memoized summary per card: the merge, review, and checks lines share it.
  const summary = createMemo(() => summarize(props.pr));
  return [(() => {
    var _el$13 = _$createElement("box"),
      _el$14 = _$createElement("box"),
      _el$15 = _$createElement("text"),
      _el$16 = _$createElement("a"),
      _el$17 = _$createElement("u"),
      _el$18 = _$createElement("b"),
      _el$19 = _$createTextNode(`#`),
      _el$20 = _$createElement("text"),
      _el$21 = _$createElement("text"),
      _el$22 = _$createTextNode(` -> `);
    _$insertNode(_el$13, _el$14);
    _$insertNode(_el$13, _el$21);
    _$insertNode(_el$14, _el$15);
    _$insertNode(_el$14, _el$20);
    _$setProp(_el$14, "flexDirection", "row");
    _$setProp(_el$14, "gap", 1);
    _$insertNode(_el$15, _el$16);
    _$setProp(_el$15, "flexShrink", 0);
    _$setProp(_el$15, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      void props.onOpen();
    });
    _$insertNode(_el$16, _el$17);
    _$insertNode(_el$17, _el$18);
    _$insertNode(_el$18, _el$19);
    _$insert(_el$18, () => props.pr.number, null);
    _$setProp(_el$20, "flexShrink", 1);
    _$insert(_el$20, () => clean(props.pr.title));
    _$insertNode(_el$21, _el$22);
    _$insert(_el$21, () => clean(props.pr.headRefName), _el$22);
    _$insert(_el$21, () => clean(props.pr.baseRefName), null);
    _$effect(_p$ => {
      var _v$11 = props.theme.markdown.link,
        _v$12 = props.pr.url,
        _v$13 = props.theme.text.base,
        _v$14 = props.theme.text.muted;
      _v$11 !== _p$.e && (_p$.e = _$setProp(_el$15, "fg", _v$11, _p$.e));
      _v$12 !== _p$.t && (_p$.t = _$setProp(_el$16, "href", _v$12, _p$.t));
      _v$13 !== _p$.a && (_p$.a = _$setProp(_el$20, "fg", _v$13, _p$.a));
      _v$14 !== _p$.o && (_p$.o = _$setProp(_el$21, "fg", _v$14, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$13;
  })(), (() => {
    var _el$25 = _$createElement("box"),
      _el$26 = _$createElement("text"),
      _el$27 = _$createElement("text"),
      _el$28 = _$createTextNode(`Review: `),
      _el$29 = _$createElement("text"),
      _el$30 = _$createElement("b"),
      _el$31 = _$createElement("text");
    _$insertNode(_el$25, _el$26);
    _$insertNode(_el$25, _el$27);
    _$insertNode(_el$25, _el$29);
    _$insertNode(_el$25, _el$31);
    _$insert(_el$26, () => summary().lifecycle);
    _$insertNode(_el$27, _el$28);
    _$insert(_el$27, () => summary().review, null);
    _$insertNode(_el$29, _el$30);
    _$insert(_el$30, () => summary().merge);
    _$insert(_el$31, () => checksLineOf(summary().checks));
    _$effect(_p$ => {
      var _v$15 = toneColor(props.theme, lifecycleTone(props.pr.state)),
        _v$16 = props.theme.text.muted,
        _v$17 = toneColor(props.theme, MERGE_TONE[summary().merge]),
        _v$18 = summary().checks.failed > 0 ? props.theme.text.feedback.warning.base : props.theme.text.muted;
      _v$15 !== _p$.e && (_p$.e = _$setProp(_el$26, "fg", _v$15, _p$.e));
      _v$16 !== _p$.t && (_p$.t = _$setProp(_el$27, "fg", _v$16, _p$.t));
      _v$17 !== _p$.a && (_p$.a = _$setProp(_el$29, "fg", _v$17, _p$.a));
      _v$18 !== _p$.o && (_p$.o = _$setProp(_el$31, "fg", _v$18, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$25;
  })(), (() => {
    var _el$32 = _$createElement("box"),
      _el$33 = _$createElement("text"),
      _el$34 = _$createTextNode(`+`),
      _el$35 = _$createTextNode(` / -`),
      _el$36 = _$createTextNode(` / `),
      _el$38 = _$createTextNode(` files`),
      _el$39 = _$createElement("box"),
      _el$40 = _$createElement("text"),
      _el$42 = _$createElement("text"),
      _el$43 = _$createTextNode(`Updated `),
      _el$44 = _$createElement("text");
    _$insertNode(_el$32, _el$33);
    _$insertNode(_el$32, _el$39);
    _$insertNode(_el$32, _el$42);
    _$insertNode(_el$32, _el$44);
    _$insertNode(_el$33, _el$34);
    _$insertNode(_el$33, _el$35);
    _$insertNode(_el$33, _el$36);
    _$insertNode(_el$33, _el$38);
    _$insert(_el$33, () => props.pr.additions.toLocaleString(), _el$35);
    _$insert(_el$33, () => props.pr.deletions.toLocaleString(), _el$36);
    _$insert(_el$33, () => props.pr.changedFiles, _el$38);
    _$insertNode(_el$39, _el$40);
    _$setProp(_el$39, "flexDirection", "row");
    _$setProp(_el$39, "flexWrap", "wrap");
    _$insert(_el$39, _$createComponent(CountTarget, {
      get label() {
        return unresolvedCountLabel(props.pr);
      },
      get theme() {
        return props.theme;
      },
      onPress: () => props.onPreview("unresolved")
    }), _el$40);
    _$insertNode(_el$40, _$createTextNode(` / `));
    _$setProp(_el$40, "flexShrink", 0);
    _$insert(_el$39, _$createComponent(CountTarget, {
      get label() {
        return `${props.pr.totalComments} total comments`;
      },
      get theme() {
        return props.theme;
      },
      onPress: () => props.onPreview("all")
    }), null);
    _$insertNode(_el$42, _el$43);
    _$insert(_el$42, () => ageOf(props.pr.updatedAt, props.now), null);
    _$insert(_el$44, (() => {
      var _c$ = _$memo(() => !!props.loading);
      return () => _c$() ? "Refreshing..." : `Checked ${ageOf(props.fetchedAt, props.now)}`;
    })());
    _$effect(_p$ => {
      var _v$19 = props.theme.text.base,
        _v$20 = props.theme.text.muted,
        _v$21 = props.theme.text.muted,
        _v$22 = props.theme.text.muted;
      _v$19 !== _p$.e && (_p$.e = _$setProp(_el$33, "fg", _v$19, _p$.e));
      _v$20 !== _p$.t && (_p$.t = _$setProp(_el$40, "fg", _v$20, _p$.t));
      _v$21 !== _p$.a && (_p$.a = _$setProp(_el$42, "fg", _v$21, _p$.a));
      _v$22 !== _p$.o && (_p$.o = _$setProp(_el$44, "fg", _v$22, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$32;
  })()];
}
export default Plugin.define({
  id: "pr-sidebar",
  setup(context) {
    const [state, setState] = createSignal({
      pr: null,
      error: "",
      fetchedAt: 0,
      now: Date.now(),
      loading: false
    });
    const [expanded, setExpanded] = createSignal(true);
    let monitor;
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
    const pr = () => state().directory === directory() ? state().pr : null;
    const noActivePR = () => {
      const snapshot = state();
      return snapshot.directory === directory() && snapshot.pr === null && snapshot.error === "" && snapshot.fetchedAt > 0 && Boolean(snapshot.branch && snapshot.branch !== "HEAD");
    };
    const sidebarVisible = () => Boolean(pr() || state().error || noActivePR());
    const errorText = () => `${pr() ? "STALE: " : ""}${state().error}`;
    const theme = () => context.theme;
    const toast = (message, variant = "info") => context.ui.toast.show({
      title: "Pull Request",
      message,
      variant
    });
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
    function openCommentPreview(mode) {
      const value = pr();
      if (!value) {
        return;
      }
      const content = commentPreviewMarkdown(value.preview, mode);
      context.renderer.clearSelection();
      context.ui.dialog.show(() => _$createComponent(CommentPreviewDialog, {
        context: context,
        get title() {
          return PREVIEW_TITLES[mode];
        },
        content: content,
        theme: theme
      }));
      context.ui.dialog.set({
        size: "xlarge",
        centered: true
      });
    }
    function Card() {
      onMount(() => {
        monitor = createMonitor({
          directory,
          publish: setState
        });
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
      return (() => {
        var _el$45 = _$createElement("box"),
          _el$46 = _$createElement("box"),
          _el$47 = _$createElement("text"),
          _el$48 = _$createElement("text"),
          _el$49 = _$createElement("b");
        _$insertNode(_el$45, _el$46);
        _$setProp(_el$45, "gap", 1);
        _$setProp(_el$45, "flexShrink", 0);
        _$insertNode(_el$46, _el$47);
        _$insertNode(_el$46, _el$48);
        _$setProp(_el$46, "flexDirection", "row");
        _$setProp(_el$46, "gap", 1);
        _$setProp(_el$46, "onMouseDown", event => {
          if (event.button !== 0) {
            return;
          }
          event.stopPropagation();
          setExpanded(value => !value);
        });
        _$insert(_el$47, () => expanded() ? "▼" : "▶");
        _$insertNode(_el$48, _el$49);
        _$insertNode(_el$49, _$createTextNode(`Pull Request`));
        _$insert(_el$45, (() => {
          var _c$2 = _$memo(() => !!expanded());
          return () => _c$2() ? [_$createComponent(Show, {
            get when() {
              return pr();
            },
            children: p => _$createComponent(PrCard, {
              get pr() {
                return p();
              },
              get now() {
                return state().now;
              },
              get loading() {
                return state().loading;
              },
              get fetchedAt() {
                return state().fetchedAt;
              },
              get theme() {
                return theme();
              },
              onOpen: open,
              onPreview: openCommentPreview
            })
          }), _$createComponent(Show, {
            get when() {
              return noActivePR();
            },
            get children() {
              var _el$51 = _$createElement("text");
              _$insertNode(_el$51, _$createTextNode(`No active pull request`));
              _$effect(_$p => _$setProp(_el$51, "fg", theme().text.muted, _$p));
              return _el$51;
            }
          }), _$createComponent(Show, {
            get when() {
              return state().error;
            },
            get children() {
              var _el$53 = _$createElement("text");
              _$insert(_el$53, errorText);
              _$effect(_$p => _$setProp(_el$53, "fg", theme().text.feedback.warning.base, _$p));
              return _el$53;
            }
          }), (() => {
            var _el$54 = _$createElement("box");
            _$setProp(_el$54, "flexDirection", "row");
            _$setProp(_el$54, "gap", 1);
            _$setProp(_el$54, "flexWrap", "wrap");
            _$insert(_el$54, _$createComponent(ActionButton, {
              get label() {
                return state().loading ? "Refreshing" : "Refresh";
              },
              get theme() {
                return theme();
              },
              get disabled() {
                return state().loading;
              },
              onPress: () => monitor?.tick(true)
            }), null);
            _$insert(_el$54, _$createComponent(ActionButton, {
              label: "Copy URL",
              get theme() {
                return theme();
              },
              onPress: () => void copy()
            }), null);
            _$insert(_el$54, _$createComponent(ActionButton, {
              label: "Open",
              get theme() {
                return theme();
              },
              onPress: () => void open()
            }), null);
            return _el$54;
          })()] : null;
        })(), null);
        _$effect(_p$ => {
          var _v$23 = sidebarVisible(),
            _v$24 = theme().text.base,
            _v$25 = theme().text.base;
          _v$23 !== _p$.e && (_p$.e = _$setProp(_el$45, "visible", _v$23, _p$.e));
          _v$24 !== _p$.t && (_p$.t = _$setProp(_el$47, "fg", _v$24, _p$.t));
          _v$25 !== _p$.a && (_p$.a = _$setProp(_el$48, "fg", _v$25, _p$.a));
          return _p$;
        }, {
          e: undefined,
          t: undefined,
          a: undefined
        });
        return _el$45;
      })();
    }
    context.ui.slot({
      append: "sidebar.content",
      render: () => _$createComponent(Card, {})
    });
    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [{
        id: "pr-sidebar.open",
        title: "PR: Open on GitHub",
        group: "Pull Request",
        palette: true,
        enabled: () => Boolean(pr()),
        run: () => void open()
      }, {
        id: "pr-sidebar.copy",
        title: "PR: Copy URL",
        group: "Pull Request",
        palette: true,
        enabled: () => Boolean(pr()),
        run: () => void copy()
      }, {
        id: "pr-sidebar.preview-unresolved",
        title: "PR: Preview unresolved comments",
        group: "Pull Request",
        palette: true,
        enabled: () => Boolean(pr()),
        run: () => openCommentPreview("unresolved")
      }, {
        id: "pr-sidebar.preview-all",
        title: "PR: Preview all comments",
        group: "Pull Request",
        palette: true,
        enabled: () => Boolean(pr()),
        run: () => openCommentPreview("all")
      }, {
        id: "pr-sidebar.refresh",
        title: "PR: Refresh status",
        group: "Pull Request",
        palette: true,
        run: () => monitor?.tick(true)
      }]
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
  }
});