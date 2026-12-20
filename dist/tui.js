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
import { ageOf, CHECK_STATUS_LABELS, CHECK_STATUSES, checkLinkOf, checkNameOf, checkOutcomeOf, checksByStatus, checksLineOf, clean, commentPreviewMarkdown, copyToClipboard, createMonitor, MERGE_TONE, openBrowser, summarize, unresolvedCountLabel } from "./model.js";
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
      var _v$3 = over() ? props.theme.markdown.link : props.fg ?? props.theme.text.muted,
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
function PreviewDialogShell(props) {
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
    commands: [{
      bind: "escape",
      run: close
    }]
  }));
  return (() => {
    var _el$5 = _$createElement("box"),
      _el$6 = _$createElement("box"),
      _el$7 = _$createElement("box"),
      _el$8 = _$createElement("text"),
      _el$9 = _$createElement("b"),
      _el$0 = _$createElement("box"),
      _el$1 = _$createElement("text"),
      _el$10 = _$createElement("u"),
      _el$12 = _$createElement("text"),
      _el$13 = _$createElement("scrollbox");
    _$insertNode(_el$5, _el$6);
    _$insertNode(_el$5, _el$13);
    _$setProp(_el$5, "flexDirection", "column");
    _$setProp(_el$5, "width", "100%");
    _$setProp(_el$5, "paddingLeft", 2);
    _$setProp(_el$5, "paddingRight", 2);
    _$setProp(_el$5, "paddingBottom", 1);
    _$insertNode(_el$6, _el$7);
    _$insertNode(_el$6, _el$12);
    _$setProp(_el$6, "flexDirection", "column");
    _$setProp(_el$6, "flexShrink", 0);
    _$setProp(_el$6, "paddingBottom", 1);
    _$insertNode(_el$7, _el$8);
    _$insertNode(_el$7, _el$0);
    _$setProp(_el$7, "flexDirection", "row");
    _$insertNode(_el$8, _el$9);
    _$setProp(_el$8, "flexGrow", 1);
    _$insert(_el$9, () => props.title);
    _$insertNode(_el$0, _el$1);
    _$setProp(_el$0, "flexShrink", 0);
    _$setProp(_el$0, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      close();
    });
    _$insertNode(_el$1, _el$10);
    _$insertNode(_el$10, _$createTextNode(`Close (esc)`));
    _$insert(_el$12, () => props.meta);
    _$use(scrollbox => {
      scrollbox.verticalScrollBar.resetVisibilityControl();
      scrollbox.horizontalScrollBar.resetVisibilityControl();
    }, _el$13);
    _$setProp(_el$13, "width", "100%");
    _$setProp(_el$13, "flexGrow", 1);
    _$setProp(_el$13, "minHeight", 0);
    _$setProp(_el$13, "paddingRight", 1);
    _$setProp(_el$13, "scrollX", false);
    _$insert(_el$13, () => props.children);
    _$effect(_p$ => {
      var _v$5 = Math.max(1, dims().height - 4),
        _v$6 = background(),
        _v$7 = theme().text.base,
        _v$8 = theme().markdown.link,
        _v$9 = props.stale ? theme().text.feedback.warning.base : theme().text.muted;
      _v$5 !== _p$.e && (_p$.e = _$setProp(_el$5, "height", _v$5, _p$.e));
      _v$6 !== _p$.t && (_p$.t = _$setProp(_el$5, "backgroundColor", _v$6, _p$.t));
      _v$7 !== _p$.a && (_p$.a = _$setProp(_el$8, "fg", _v$7, _p$.a));
      _v$8 !== _p$.o && (_p$.o = _$setProp(_el$1, "fg", _v$8, _p$.o));
      _v$9 !== _p$.i && (_p$.i = _$setProp(_el$12, "fg", _v$9, _p$.i));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined
    });
    return _el$5;
  })();
}
function CommentPreviewDialog(props) {
  const scene = useRenderer();
  const theme = () => props.theme();
  const background = () => theme().surface("dialog").background.base;
  let markdownView;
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
  return _$createComponent(PreviewDialogShell, {
    get context() {
      return props.context;
    },
    get title() {
      return props.title;
    },
    get meta() {
      return props.meta;
    },
    get stale() {
      return props.stale;
    },
    get theme() {
      return props.theme;
    },
    get children() {
      var _el$14 = _$createElement("markdown");
      _$use(renderable => {
        markdownView = renderable;
        updateMarkdownCode(renderable, syntaxStyle());
      }, _el$14);
      _$setProp(_el$14, "width", "100%");
      _$setProp(_el$14, "tableOptions", {
        wrapMode: "char"
      });
      _$effect(_p$ => {
        var _v$0 = props.content,
          _v$1 = syntaxStyle(),
          _v$10 = theme().markdown.text,
          _v$11 = background();
        _v$0 !== _p$.e && (_p$.e = _$setProp(_el$14, "content", _v$0, _p$.e));
        _v$1 !== _p$.t && (_p$.t = _$setProp(_el$14, "syntaxStyle", _v$1, _p$.t));
        _v$10 !== _p$.a && (_p$.a = _$setProp(_el$14, "fg", _v$10, _p$.a));
        _v$11 !== _p$.o && (_p$.o = _$setProp(_el$14, "bg", _v$11, _p$.o));
        return _p$;
      }, {
        e: undefined,
        t: undefined,
        a: undefined,
        o: undefined
      });
      return _el$14;
    }
  });
}
function CheckRow(props) {
  const target = checkLinkOf(props.check);
  const outcome = () => checkOutcomeOf(props.check);
  return (() => {
    var _el$15 = _$createElement("box"),
      _el$16 = _$createElement("box"),
      _el$17 = _$createElement("text");
    _$insertNode(_el$15, _el$16);
    _$setProp(_el$15, "flexDirection", "column");
    _$setProp(_el$15, "flexShrink", 0);
    _$setProp(_el$15, "paddingBottom", 1);
    _$insertNode(_el$16, _el$17);
    _$setProp(_el$16, "flexDirection", "row");
    _$setProp(_el$16, "flexWrap", "wrap");
    _$setProp(_el$16, "gap", 1);
    _$insert(_el$17, () => checkNameOf(props.check));
    _$insert(_el$16, (() => {
      var _c$ = _$memo(() => !!outcome());
      return () => _c$() ? (() => {
        var _el$18 = _$createElement("text");
        _$insert(_el$18, outcome);
        _$effect(_$p => _$setProp(_el$18, "fg", props.theme.text.muted, _$p));
        return _el$18;
      })() : null;
    })(), null);
    _$insert(_el$15, target ? (() => {
      var _el$19 = _$createElement("box"),
        _el$20 = _$createElement("text"),
        _el$21 = _$createElement("a"),
        _el$22 = _$createElement("u");
      _$insertNode(_el$19, _el$20);
      _$setProp(_el$19, "flexDirection", "row");
      _$setProp(_el$19, "flexWrap", "wrap");
      _$insertNode(_el$20, _el$21);
      _$setProp(_el$20, "flexShrink", 1);
      _$setProp(_el$20, "onMouseUp", event => {
        if (event.button !== 0) {
          return;
        }
        event.stopPropagation();
        props.onOpenCheck(target);
      });
      _$insertNode(_el$21, _el$22);
      _$setProp(_el$21, "href", target);
      _$insert(_el$22, target);
      _$effect(_$p => _$setProp(_el$20, "fg", props.theme.markdown.link, _$p));
      return _el$19;
    })() : null, null);
    _$effect(_$p => _$setProp(_el$17, "fg", props.theme.text.base, _$p));
    return _el$15;
  })();
}
function ChecksPreviewDialog(props) {
  const theme = () => props.theme();
  const filtered = () => !props.grouped;
  const emptyMessage = () => filtered() ? `No ${props.sections[0]?.status} checks.` : "No checks reported";
  const hasRows = () => props.sections.some(section => section.checks.length > 0);
  return _$createComponent(PreviewDialogShell, {
    get context() {
      return props.context;
    },
    get title() {
      return props.title;
    },
    get meta() {
      return props.meta;
    },
    get stale() {
      return props.stale;
    },
    get theme() {
      return props.theme;
    },
    get children() {
      return _$memo(() => !!hasRows())() ? (() => {
        var _el$23 = _$createElement("box");
        _$setProp(_el$23, "flexDirection", "column");
        _$setProp(_el$23, "width", "100%");
        _$insert(_el$23, () => props.sections.map(section => (() => {
          var _el$24 = _$createElement("box");
          _$setProp(_el$24, "flexDirection", "column");
          _$setProp(_el$24, "flexShrink", 0);
          _$insert(_el$24, (() => {
            var _c$2 = _$memo(() => !!filtered());
            return () => _c$2() ? null : (() => {
              var _el$25 = _$createElement("box"),
                _el$26 = _$createElement("text"),
                _el$27 = _$createElement("b"),
                _el$28 = _$createTextNode(` (`),
                _el$29 = _$createTextNode(`)`);
              _$insertNode(_el$25, _el$26);
              _$setProp(_el$25, "flexDirection", "column");
              _$setProp(_el$25, "flexShrink", 0);
              _$setProp(_el$25, "paddingBottom", 1);
              _$insertNode(_el$26, _el$27);
              _$insertNode(_el$27, _el$28);
              _$insertNode(_el$27, _el$29);
              _$insert(_el$27, () => CHECK_STATUS_LABELS[section.status], _el$28);
              _$insert(_el$27, () => section.checks.length, _el$29);
              _$effect(_$p => _$setProp(_el$26, "fg", section.status === "failed" ? theme().text.feedback.warning.base : theme().text.base, _$p));
              return _el$25;
            })();
          })(), null);
          _$insert(_el$24, () => section.checks.map(check => _$createComponent(CheckRow, {
            check: check,
            get theme() {
              return theme();
            },
            get onOpenCheck() {
              return props.onOpenCheck;
            }
          })), null);
          return _el$24;
        })()));
        return _el$23;
      })() : (() => {
        var _el$30 = _$createElement("text");
        _$insert(_el$30, emptyMessage);
        _$effect(_$p => _$setProp(_el$30, "fg", theme().text.muted, _$p));
        return _el$30;
      })();
    }
  });
}
function PrCard(props) {
  // One memoized summary per card: the merge, review, and checks lines share it.
  const summary = createMemo(() => summarize(props.pr));
  return [(() => {
    var _el$31 = _$createElement("box"),
      _el$32 = _$createElement("box"),
      _el$33 = _$createElement("text"),
      _el$34 = _$createElement("a"),
      _el$35 = _$createElement("u"),
      _el$36 = _$createElement("b"),
      _el$37 = _$createTextNode(`#`),
      _el$38 = _$createElement("text"),
      _el$39 = _$createElement("text"),
      _el$40 = _$createTextNode(` -> `);
    _$insertNode(_el$31, _el$32);
    _$insertNode(_el$31, _el$39);
    _$insertNode(_el$32, _el$33);
    _$insertNode(_el$32, _el$38);
    _$setProp(_el$32, "flexDirection", "row");
    _$setProp(_el$32, "gap", 1);
    _$insertNode(_el$33, _el$34);
    _$setProp(_el$33, "flexShrink", 0);
    _$setProp(_el$33, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      void props.onOpen();
    });
    _$insertNode(_el$34, _el$35);
    _$insertNode(_el$35, _el$36);
    _$insertNode(_el$36, _el$37);
    _$insert(_el$36, () => props.pr.number, null);
    _$setProp(_el$38, "flexShrink", 1);
    _$insert(_el$38, () => clean(props.pr.title));
    _$insertNode(_el$39, _el$40);
    _$insert(_el$39, () => clean(props.pr.headRefName), _el$40);
    _$insert(_el$39, () => clean(props.pr.baseRefName), null);
    _$effect(_p$ => {
      var _v$12 = props.theme.markdown.link,
        _v$13 = props.pr.url,
        _v$14 = props.theme.text.base,
        _v$15 = props.theme.text.muted;
      _v$12 !== _p$.e && (_p$.e = _$setProp(_el$33, "fg", _v$12, _p$.e));
      _v$13 !== _p$.t && (_p$.t = _$setProp(_el$34, "href", _v$13, _p$.t));
      _v$14 !== _p$.a && (_p$.a = _$setProp(_el$38, "fg", _v$14, _p$.a));
      _v$15 !== _p$.o && (_p$.o = _$setProp(_el$39, "fg", _v$15, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$31;
  })(), (() => {
    var _el$43 = _$createElement("box"),
      _el$44 = _$createElement("text"),
      _el$45 = _$createElement("text"),
      _el$46 = _$createTextNode(`Review: `),
      _el$47 = _$createElement("text"),
      _el$48 = _$createElement("b");
    _$insertNode(_el$43, _el$44);
    _$insertNode(_el$43, _el$45);
    _$insertNode(_el$43, _el$47);
    _$insert(_el$44, () => summary().lifecycle);
    _$insertNode(_el$45, _el$46);
    _$insert(_el$45, () => summary().review, null);
    _$insertNode(_el$47, _el$48);
    _$insert(_el$48, () => summary().merge);
    _$insert(_el$43, (() => {
      var _c$3 = _$memo(() => summary().checks.passed + summary().checks.failed + summary().checks.pending + summary().checks.skipped === 0);
      return () => _c$3() ? (() => {
        var _el$62 = _$createElement("text");
        _$insert(_el$62, () => checksLineOf(summary().checks));
        _$effect(_$p => _$setProp(_el$62, "fg", props.theme.text.muted, _$p));
        return _el$62;
      })() : (() => {
        var _el$63 = _$createElement("box"),
          _el$64 = _$createElement("text"),
          _el$66 = _$createElement("text"),
          _el$68 = _$createElement("text");
        _$insertNode(_el$63, _el$64);
        _$insertNode(_el$63, _el$66);
        _$insertNode(_el$63, _el$68);
        _$setProp(_el$63, "flexDirection", "row");
        _$setProp(_el$63, "flexWrap", "wrap");
        _$insert(_el$63, _$createComponent(CountTarget, {
          label: "Checks:",
          get theme() {
            return props.theme;
          },
          onPress: () => props.onPreviewChecks("all")
        }), _el$64);
        _$insertNode(_el$64, _$createTextNode(` `));
        _$setProp(_el$64, "flexShrink", 0);
        _$insert(_el$63, _$createComponent(CountTarget, {
          get label() {
            return `${summary().checks.passed} passed`;
          },
          get theme() {
            return props.theme;
          },
          onPress: () => props.onPreviewChecks("passed")
        }), _el$66);
        _$insertNode(_el$66, _$createTextNode(` / `));
        _$setProp(_el$66, "flexShrink", 0);
        _$insert(_el$63, _$createComponent(CountTarget, {
          get label() {
            return `${summary().checks.failed} failed`;
          },
          get theme() {
            return props.theme;
          },
          get fg() {
            return _$memo(() => summary().checks.failed > 0)() ? props.theme.text.feedback.warning.base : undefined;
          },
          onPress: () => props.onPreviewChecks("failed")
        }), _el$68);
        _$insertNode(_el$68, _$createTextNode(` / `));
        _$setProp(_el$68, "flexShrink", 0);
        _$insert(_el$63, _$createComponent(CountTarget, {
          get label() {
            return `${summary().checks.pending} pending`;
          },
          get theme() {
            return props.theme;
          },
          onPress: () => props.onPreviewChecks("pending")
        }), null);
        _$insert(_el$63, (() => {
          var _c$5 = _$memo(() => summary().checks.skipped > 0);
          return () => _c$5() ? [(() => {
            var _el$70 = _$createElement("text");
            _$insertNode(_el$70, _$createTextNode(` / `));
            _$setProp(_el$70, "flexShrink", 0);
            _$effect(_$p => _$setProp(_el$70, "fg", props.theme.text.muted, _$p));
            return _el$70;
          })(), _$createComponent(CountTarget, {
            get label() {
              return `${summary().checks.skipped} skipped`;
            },
            get theme() {
              return props.theme;
            },
            onPress: () => props.onPreviewChecks("skipped")
          })] : null;
        })(), null);
        _$effect(_p$ => {
          var _v$23 = props.theme.text.muted,
            _v$24 = props.theme.text.muted,
            _v$25 = props.theme.text.muted;
          _v$23 !== _p$.e && (_p$.e = _$setProp(_el$64, "fg", _v$23, _p$.e));
          _v$24 !== _p$.t && (_p$.t = _$setProp(_el$66, "fg", _v$24, _p$.t));
          _v$25 !== _p$.a && (_p$.a = _$setProp(_el$68, "fg", _v$25, _p$.a));
          return _p$;
        }, {
          e: undefined,
          t: undefined,
          a: undefined
        });
        return _el$63;
      })();
    })(), null);
    _$effect(_p$ => {
      var _v$16 = toneColor(props.theme, lifecycleTone(props.pr.state)),
        _v$17 = props.theme.text.muted,
        _v$18 = toneColor(props.theme, MERGE_TONE[summary().merge]);
      _v$16 !== _p$.e && (_p$.e = _$setProp(_el$44, "fg", _v$16, _p$.e));
      _v$17 !== _p$.t && (_p$.t = _$setProp(_el$45, "fg", _v$17, _p$.t));
      _v$18 !== _p$.a && (_p$.a = _$setProp(_el$47, "fg", _v$18, _p$.a));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined
    });
    return _el$43;
  })(), (() => {
    var _el$49 = _$createElement("box"),
      _el$50 = _$createElement("text"),
      _el$51 = _$createTextNode(`+`),
      _el$52 = _$createTextNode(` / -`),
      _el$53 = _$createTextNode(` / `),
      _el$55 = _$createTextNode(` files`),
      _el$56 = _$createElement("box"),
      _el$57 = _$createElement("text"),
      _el$59 = _$createElement("text"),
      _el$60 = _$createTextNode(`Updated `),
      _el$61 = _$createElement("text");
    _$insertNode(_el$49, _el$50);
    _$insertNode(_el$49, _el$56);
    _$insertNode(_el$49, _el$59);
    _$insertNode(_el$49, _el$61);
    _$insertNode(_el$50, _el$51);
    _$insertNode(_el$50, _el$52);
    _$insertNode(_el$50, _el$53);
    _$insertNode(_el$50, _el$55);
    _$insert(_el$50, () => props.pr.additions.toLocaleString(), _el$52);
    _$insert(_el$50, () => props.pr.deletions.toLocaleString(), _el$53);
    _$insert(_el$50, () => props.pr.changedFiles, _el$55);
    _$insertNode(_el$56, _el$57);
    _$setProp(_el$56, "flexDirection", "row");
    _$setProp(_el$56, "flexWrap", "wrap");
    _$insert(_el$56, _$createComponent(CountTarget, {
      get label() {
        return unresolvedCountLabel(props.pr);
      },
      get theme() {
        return props.theme;
      },
      onPress: () => props.onPreview("unresolved")
    }), _el$57);
    _$insertNode(_el$57, _$createTextNode(` / `));
    _$setProp(_el$57, "flexShrink", 0);
    _$insert(_el$56, _$createComponent(CountTarget, {
      get label() {
        return `${props.pr.totalComments} total comments`;
      },
      get theme() {
        return props.theme;
      },
      onPress: () => props.onPreview("all")
    }), null);
    _$insertNode(_el$59, _el$60);
    _$insert(_el$59, () => ageOf(props.pr.updatedAt, props.now), null);
    _$insert(_el$61, (() => {
      var _c$4 = _$memo(() => !!props.loading);
      return () => _c$4() ? "Refreshing..." : `Checked ${ageOf(props.fetchedAt, props.now)}`;
    })());
    _$effect(_p$ => {
      var _v$19 = props.theme.text.base,
        _v$20 = props.theme.text.muted,
        _v$21 = props.theme.text.muted,
        _v$22 = props.theme.text.muted;
      _v$19 !== _p$.e && (_p$.e = _$setProp(_el$50, "fg", _v$19, _p$.e));
      _v$20 !== _p$.t && (_p$.t = _$setProp(_el$57, "fg", _v$20, _p$.t));
      _v$21 !== _p$.a && (_p$.a = _$setProp(_el$59, "fg", _v$21, _p$.a));
      _v$22 !== _p$.o && (_p$.o = _$setProp(_el$61, "fg", _v$22, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$49;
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
      const snapshot = state();
      const content = commentPreviewMarkdown(value.preview, mode);
      const freshness = `PR #${value.number} ${clean(value.title)} · Checked ${ageOf(snapshot.fetchedAt)}`;
      const stale = snapshot.error !== "";
      const meta = stale ? `${freshness} · STALE: ${snapshot.error}` : freshness;
      context.renderer.clearSelection();
      context.ui.dialog.show(() => _$createComponent(CommentPreviewDialog, {
        context: context,
        get title() {
          return PREVIEW_TITLES[mode];
        },
        meta: meta,
        stale: stale,
        content: content,
        theme: theme
      }));
      context.ui.dialog.set({
        size: "xlarge",
        centered: true
      });
    }
    async function openCheckRun(url) {
      const message = await openBrowser(url, directory(), lifecycle.signal);
      if (message && !lifecycle.signal.aborted) {
        toast(`${message} ${url}`, "warning");
      }
    }
    function openChecksPreview(filter) {
      const value = pr();
      if (!value) {
        return;
      }
      const snapshot = state();
      const grouped = checksByStatus(value.statusCheckRollup);
      const sections = filter === "all" ? CHECK_STATUSES.map(status => ({
        status,
        checks: grouped[status]
      })).filter(section => section.checks.length > 0) : [{
        status: filter,
        checks: grouped[filter]
      }];
      const title = filter === "all" ? "All checks" : `${CHECK_STATUS_LABELS[filter]} checks`;
      const freshness = `PR #${value.number} ${clean(value.title)} · Checked ${ageOf(snapshot.fetchedAt)}`;
      const stale = snapshot.error !== "";
      const meta = stale ? `${freshness} · STALE: ${snapshot.error}` : freshness;
      context.renderer.clearSelection();
      context.ui.dialog.show(() => _$createComponent(ChecksPreviewDialog, {
        context: context,
        title: title,
        meta: meta,
        stale: stale,
        sections: sections,
        grouped: filter === "all",
        theme: theme,
        onOpenCheck: url => void openCheckRun(url)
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
        var _el$72 = _$createElement("box"),
          _el$73 = _$createElement("box"),
          _el$74 = _$createElement("text"),
          _el$75 = _$createElement("text"),
          _el$76 = _$createElement("b");
        _$insertNode(_el$72, _el$73);
        _$setProp(_el$72, "gap", 1);
        _$setProp(_el$72, "flexShrink", 0);
        _$insertNode(_el$73, _el$74);
        _$insertNode(_el$73, _el$75);
        _$setProp(_el$73, "flexDirection", "row");
        _$setProp(_el$73, "gap", 1);
        _$setProp(_el$73, "onMouseDown", event => {
          if (event.button !== 0) {
            return;
          }
          event.stopPropagation();
          setExpanded(value => !value);
        });
        _$insert(_el$74, () => expanded() ? "▼" : "▶");
        _$insertNode(_el$75, _el$76);
        _$insertNode(_el$76, _$createTextNode(`Pull Request`));
        _$insert(_el$72, (() => {
          var _c$6 = _$memo(() => !!expanded());
          return () => _c$6() ? [_$createComponent(Show, {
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
              onPreview: openCommentPreview,
              onPreviewChecks: openChecksPreview
            })
          }), _$createComponent(Show, {
            get when() {
              return noActivePR();
            },
            get children() {
              var _el$78 = _$createElement("text");
              _$insertNode(_el$78, _$createTextNode(`No active pull request`));
              _$effect(_$p => _$setProp(_el$78, "fg", theme().text.muted, _$p));
              return _el$78;
            }
          }), _$createComponent(Show, {
            get when() {
              return state().error;
            },
            get children() {
              var _el$80 = _$createElement("text");
              _$insert(_el$80, errorText);
              _$effect(_$p => _$setProp(_el$80, "fg", theme().text.feedback.warning.base, _$p));
              return _el$80;
            }
          }), (() => {
            var _el$81 = _$createElement("box");
            _$setProp(_el$81, "flexDirection", "row");
            _$setProp(_el$81, "gap", 1);
            _$setProp(_el$81, "flexWrap", "wrap");
            _$insert(_el$81, _$createComponent(ActionButton, {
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
            _$insert(_el$81, _$createComponent(ActionButton, {
              label: "Copy URL",
              get theme() {
                return theme();
              },
              onPress: () => void copy()
            }), null);
            _$insert(_el$81, _$createComponent(ActionButton, {
              label: "Open",
              get theme() {
                return theme();
              },
              onPress: () => void open()
            }), null);
            return _el$81;
          })()] : null;
        })(), null);
        _$effect(_p$ => {
          var _v$26 = sidebarVisible(),
            _v$27 = theme().text.base,
            _v$28 = theme().text.base;
          _v$26 !== _p$.e && (_p$.e = _$setProp(_el$72, "visible", _v$26, _p$.e));
          _v$27 !== _p$.t && (_p$.t = _$setProp(_el$74, "fg", _v$27, _p$.t));
          _v$28 !== _p$.a && (_p$.a = _$setProp(_el$75, "fg", _v$28, _p$.a));
          return _p$;
        }, {
          e: undefined,
          t: undefined,
          a: undefined
        });
        return _el$72;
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