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
import { CodeRenderable, isRenderable, RGBA, SyntaxStyle, TextAttributes } from "opentui:runtime-module:%40opentui%2Fcore";
import { useRenderer, useTerminalDimensions } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "opentui:runtime-module:solid-js";
import { ageOf, CHECK_STATUS_LABELS, CHECK_STATUSES, checkFailureGloss, checkLinkOf, checkNameOf, checkOutcomeOf, checkStatusOf, checksByStatus, checksSignaturesForRuns, checksStateSignature, ciBarSegments, ciStateOf, clean, commentPreviewMarkdown, copyToClipboard, createMonitor, FAILED_NAMES_LIMIT, MERGE_TONE, mergeActionState, mergePullRequest, mergeStateSignature, openBrowser, RERUN_COOLDOWN_MS, REVIEW_TONE, rerunActionState, rerunFailedRuns, rerunRunIdsOf, summarize, unresolvedCountLabel } from "./model.js";
const POLL_MS = 5000;
const CI_TICK_MS = 100;
const CI_BAR_FALLBACK_WIDTH = 28;
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const CI_BAR_GLYPHS = {
  passed: "█",
  failed: "▓",
  pending: "▒",
  skipped: "░"
};
const PREVIEW_TITLES = {
  unresolved: "Unresolved review threads",
  threads: "Review threads",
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
function pendingPulseColor(theme, tick) {
  const alpha = 0.5 + 0.5 * Math.sin(tick / 3);
  const [warningR, warningG, warningB] = theme.text.feedback.warning.base.toInts();
  const [backgroundR, backgroundG, backgroundB] = theme.background.base.toInts();
  return RGBA.fromInts(Math.round(alpha * warningR + (1 - alpha) * backgroundR), Math.round(alpha * warningG + (1 - alpha) * backgroundG), Math.round(alpha * warningB + (1 - alpha) * backgroundB), 255);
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
function annotationLine(annotation) {
  const head = [annotation.level, annotation.path].filter(Boolean).join(" · ");
  const body = [annotation.title, annotation.message].filter(Boolean).join(" — ");
  if (head && body) {
    return `${head} — ${body}`;
  }
  return head || body;
}
function CheckRow(props) {
  const target = checkLinkOf(props.check);
  const outcome = checkOutcomeOf(props.check);
  const failed = checkStatusOf(props.check) === "failed";
  const gloss = failed ? checkFailureGloss(props.check) : undefined;
  const annotations = failed ? props.check.annotations ?? [] : [];
  const moreAnnotations = failed ? Math.max(0, (props.check.annotationTotal ?? annotations.length) - annotations.length) : 0;
  const failedStep = failed ? props.check.failedStep : undefined;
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
    _$insert(_el$16, outcome ? (() => {
      var _el$18 = _$createElement("text");
      _$insert(_el$18, outcome);
      _$effect(_$p => _$setProp(_el$18, "fg", props.theme.text.muted, _$p));
      return _el$18;
    })() : null, null);
    _$insert(_el$15, gloss ? (() => {
      var _el$19 = _$createElement("text");
      _$insert(_el$19, gloss);
      _$effect(_$p => _$setProp(_el$19, "fg", props.theme.text.muted, _$p));
      return _el$19;
    })() : null, null);
    _$insert(_el$15, () => annotations.map(annotation => (() => {
      var _el$20 = _$createElement("text");
      _$insert(_el$20, () => annotationLine(annotation));
      _$effect(_$p => _$setProp(_el$20, "fg", props.theme.text.muted, _$p));
      return _el$20;
    })()), null);
    _$insert(_el$15, moreAnnotations > 0 ? (() => {
      var _el$21 = _$createElement("text"),
        _el$22 = _$createTextNode(`+`),
        _el$23 = _$createTextNode(` more `);
      _$insertNode(_el$21, _el$22);
      _$insertNode(_el$21, _el$23);
      _$insert(_el$21, moreAnnotations, _el$23);
      _$insert(_el$21, moreAnnotations === 1 ? "annotation" : "annotations", null);
      _$effect(_$p => _$setProp(_el$21, "fg", props.theme.text.muted, _$p));
      return _el$21;
    })() : null, null);
    _$insert(_el$15, failedStep ? (() => {
      var _el$24 = _$createElement("text"),
        _el$25 = _$createTextNode(`Step failed: `);
      _$insertNode(_el$24, _el$25);
      _$insert(_el$24, failedStep, null);
      _$effect(_$p => _$setProp(_el$24, "fg", props.theme.text.muted, _$p));
      return _el$24;
    })() : null, null);
    _$insert(_el$15, target ? (() => {
      var _el$26 = _$createElement("box"),
        _el$27 = _$createElement("text"),
        _el$28 = _$createElement("a"),
        _el$29 = _$createElement("u");
      _$insertNode(_el$26, _el$27);
      _$setProp(_el$26, "flexDirection", "row");
      _$setProp(_el$26, "flexWrap", "wrap");
      _$insertNode(_el$27, _el$28);
      _$setProp(_el$27, "flexShrink", 1);
      _$setProp(_el$27, "onMouseUp", event => {
        if (event.button !== 0) {
          return;
        }
        event.stopPropagation();
        props.onOpenCheck(target);
      });
      _$insertNode(_el$28, _el$29);
      _$setProp(_el$28, "href", target);
      _$insert(_el$29, target);
      _$effect(_$p => _$setProp(_el$27, "fg", props.theme.markdown.link, _$p));
      return _el$26;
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
        var _el$30 = _$createElement("box");
        _$setProp(_el$30, "flexDirection", "column");
        _$setProp(_el$30, "width", "100%");
        _$insert(_el$30, () => props.sections.map(section => (() => {
          var _el$31 = _$createElement("box");
          _$setProp(_el$31, "flexDirection", "column");
          _$setProp(_el$31, "flexShrink", 0);
          _$insert(_el$31, (() => {
            var _c$ = _$memo(() => !!filtered());
            return () => _c$() ? null : (() => {
              var _el$32 = _$createElement("box"),
                _el$33 = _$createElement("text"),
                _el$34 = _$createElement("b"),
                _el$35 = _$createTextNode(` (`),
                _el$36 = _$createTextNode(`)`);
              _$insertNode(_el$32, _el$33);
              _$setProp(_el$32, "flexDirection", "column");
              _$setProp(_el$32, "flexShrink", 0);
              _$setProp(_el$32, "paddingBottom", 1);
              _$insertNode(_el$33, _el$34);
              _$insertNode(_el$34, _el$35);
              _$insertNode(_el$34, _el$36);
              _$insert(_el$34, () => CHECK_STATUS_LABELS[section.status], _el$35);
              _$insert(_el$34, () => section.checks.length, _el$36);
              _$effect(_$p => _$setProp(_el$33, "fg", section.status === "failed" ? theme().text.feedback.warning.base : theme().text.base, _$p));
              return _el$32;
            })();
          })(), null);
          _$insert(_el$31, () => section.checks.map(check => _$createComponent(CheckRow, {
            check: check,
            get theme() {
              return theme();
            },
            get onOpenCheck() {
              return props.onOpenCheck;
            }
          })), null);
          return _el$31;
        })()));
        return _el$30;
      })() : (() => {
        var _el$37 = _$createElement("text");
        _$insert(_el$37, emptyMessage);
        _$effect(_$p => _$setProp(_el$37, "fg", theme().text.muted, _$p));
        return _el$37;
      })();
    }
  });
}
function FailedNameRow(props) {
  const [over, setOver] = createSignal(false);
  return (() => {
    var _el$38 = _$createElement("box"),
      _el$39 = _$createElement("text");
    _$insertNode(_el$38, _el$39);
    _$setProp(_el$38, "flexShrink", 0);
    _$setProp(_el$38, "onMouseOver", () => setOver(true));
    _$setProp(_el$38, "onMouseOut", () => setOver(false));
    _$setProp(_el$38, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      props.onPress();
    });
    _$setProp(_el$39, "flexShrink", 1);
    _$setProp(_el$39, "wrapMode", "char");
    _$insert(_el$39, () => props.label);
    _$effect(_p$ => {
      var _v$12 = over() ? props.theme.markdown.link : toneColor(props.theme, props.tone),
        _v$13 = over() ? TextAttributes.UNDERLINE : undefined;
      _v$12 !== _p$.e && (_p$.e = _$setProp(_el$39, "fg", _v$12, _p$.e));
      _v$13 !== _p$.t && (_p$.t = _$setProp(_el$39, "attributes", _v$13, _p$.t));
      return _p$;
    }, {
      e: undefined,
      t: undefined
    });
    return _el$38;
  })();
}

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: tracked baseline (97 lines); extract helpers when touched
function CiBlock(props) {
  const state = createMemo(() => ciStateOf(props.counts));
  const [tick, setTick] = createSignal(0);
  const [over, setOver] = createSignal(false);
  const [innerWidth, setInnerWidth] = createSignal(CI_BAR_FALLBACK_WIDTH);
  let track;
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
      setTick(value => value + 1);
    }, CI_TICK_MS);
    timer.unref?.();
    onCleanup(() => clearInterval(timer));
  });
  const segments = createMemo(() => ciBarSegments(props.counts, innerWidth()));
  const cellsFor = status => segments().find(segment => segment.status === status)?.cells ?? 0;
  const ciLabelColor = () => over() ? props.theme.markdown.link : props.theme.text.muted;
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
  const statusFg = () => over() ? props.theme.markdown.link : statusColor();
  const ciAttributes = () => over() ? TextAttributes.UNDERLINE : undefined;
  return _$createComponent(Show, {
    get when() {
      return state() !== "none";
    },
    get fallback() {
      return (() => {
        var _el$63 = _$createElement("text");
        _$insertNode(_el$63, _$createTextNode(`No checks reported`));
        _$effect(_$p => _$setProp(_el$63, "fg", props.theme.text.muted, _$p));
        return _el$63;
      })();
    },
    get children() {
      var _el$40 = _$createElement("box"),
        _el$41 = _$createElement("box"),
        _el$42 = _$createElement("text"),
        _el$43 = _$createTextNode(`CI `),
        _el$46 = _$createElement("box"),
        _el$47 = _$createElement("text"),
        _el$53 = _$createElement("text"),
        _el$55 = _$createElement("box"),
        _el$56 = _$createElement("text"),
        _el$58 = _$createElement("text");
      _$insertNode(_el$40, _el$41);
      _$insertNode(_el$40, _el$46);
      _$insertNode(_el$40, _el$55);
      _$setProp(_el$40, "flexDirection", "column");
      _$insertNode(_el$41, _el$42);
      _$setProp(_el$41, "flexDirection", "row");
      _$setProp(_el$41, "flexWrap", "wrap");
      _$setProp(_el$41, "onMouseOver", () => setOver(true));
      _$setProp(_el$41, "onMouseOut", () => setOver(false));
      _$setProp(_el$41, "onMouseUp", event => {
        if (event.button !== 0) {
          return;
        }
        event.stopPropagation();
        props.onPreviewChecks("all");
      });
      _$insertNode(_el$42, _el$43);
      _$insert(_el$41, _$createComponent(Show, {
        get when() {
          return state() === "running";
        },
        get fallback() {
          return (() => {
            var _el$65 = _$createElement("text");
            _$insert(_el$65, () => state() === "failing" ? "✗ failing" : "✓ passing");
            _$effect(_p$ => {
              var _v$22 = statusFg(),
                _v$23 = ciAttributes();
              _v$22 !== _p$.e && (_p$.e = _$setProp(_el$65, "fg", _v$22, _p$.e));
              _v$23 !== _p$.t && (_p$.t = _$setProp(_el$65, "attributes", _v$23, _p$.t));
              return _p$;
            }, {
              e: undefined,
              t: undefined
            });
            return _el$65;
          })();
        },
        get children() {
          var _el$45 = _$createElement("text");
          _$insert(_el$45, () => `${SPINNER_FRAMES[tick() % SPINNER_FRAMES.length]} running`);
          _$effect(_p$ => {
            var _v$14 = statusFg(),
              _v$15 = ciAttributes();
            _v$14 !== _p$.e && (_p$.e = _$setProp(_el$45, "fg", _v$14, _p$.e));
            _v$15 !== _p$.t && (_p$.t = _$setProp(_el$45, "attributes", _v$15, _p$.t));
            return _p$;
          }, {
            e: undefined,
            t: undefined
          });
          return _el$45;
        }
      }), null);
      _$insertNode(_el$46, _el$47);
      _$insertNode(_el$46, _el$53);
      _$use(renderable => {
        track = renderable;
        measureTrack();
        renderable.on("resize", measureTrack);
      }, _el$46);
      _$setProp(_el$46, "flexDirection", "row");
      _$setProp(_el$46, "flexWrap", "no-wrap");
      _$setProp(_el$46, "width", "100%");
      _$insertNode(_el$47, _$createTextNode(`[`));
      _$setProp(_el$47, "flexShrink", 0);
      _$insert(_el$46, _$createComponent(Show, {
        get when() {
          return cellsFor("passed") > 0;
        },
        get children() {
          var _el$49 = _$createElement("text");
          _$setProp(_el$49, "flexShrink", 0);
          _$insert(_el$49, () => CI_BAR_GLYPHS.passed.repeat(cellsFor("passed")));
          _$effect(_$p => _$setProp(_el$49, "fg", toneColor(props.theme, "success"), _$p));
          return _el$49;
        }
      }), _el$53);
      _$insert(_el$46, _$createComponent(Show, {
        get when() {
          return cellsFor("failed") > 0;
        },
        get children() {
          var _el$50 = _$createElement("text");
          _$setProp(_el$50, "flexShrink", 0);
          _$insert(_el$50, () => CI_BAR_GLYPHS.failed.repeat(cellsFor("failed")));
          _$effect(_$p => _$setProp(_el$50, "fg", toneColor(props.theme, "error"), _$p));
          return _el$50;
        }
      }), _el$53);
      _$insert(_el$46, _$createComponent(Show, {
        get when() {
          return cellsFor("pending") > 0;
        },
        get children() {
          var _el$51 = _$createElement("text");
          _$setProp(_el$51, "flexShrink", 0);
          _$insert(_el$51, () => CI_BAR_GLYPHS.pending.repeat(cellsFor("pending")));
          _$effect(_$p => _$setProp(_el$51, "fg", pendingPulseColor(props.theme, tick()), _$p));
          return _el$51;
        }
      }), _el$53);
      _$insert(_el$46, _$createComponent(Show, {
        get when() {
          return cellsFor("skipped") > 0;
        },
        get children() {
          var _el$52 = _$createElement("text");
          _$setProp(_el$52, "flexShrink", 0);
          _$insert(_el$52, () => CI_BAR_GLYPHS.skipped.repeat(cellsFor("skipped")));
          _$effect(_$p => _$setProp(_el$52, "fg", props.theme.text.muted, _$p));
          return _el$52;
        }
      }), _el$53);
      _$insertNode(_el$53, _$createTextNode(`]`));
      _$setProp(_el$53, "flexShrink", 0);
      _$insertNode(_el$55, _el$56);
      _$insertNode(_el$55, _el$58);
      _$setProp(_el$55, "flexDirection", "row");
      _$setProp(_el$55, "flexWrap", "wrap");
      _$insert(_el$55, _$createComponent(CountTarget, {
        get label() {
          return `✓ ${props.counts.passed}`;
        },
        get theme() {
          return props.theme;
        },
        get fg() {
          return toneColor(props.theme, "success");
        },
        onPress: () => props.onPreviewChecks("passed")
      }), _el$56);
      _$insertNode(_el$56, _$createTextNode(`  `));
      _$setProp(_el$56, "flexShrink", 0);
      _$insert(_el$55, _$createComponent(CountTarget, {
        get label() {
          return `✗ ${props.counts.failed}`;
        },
        get theme() {
          return props.theme;
        },
        get fg() {
          return toneColor(props.theme, "error");
        },
        onPress: () => props.onPreviewChecks("failed")
      }), _el$58);
      _$insertNode(_el$58, _$createTextNode(`  `));
      _$setProp(_el$58, "flexShrink", 0);
      _$insert(_el$55, _$createComponent(CountTarget, {
        get label() {
          return `◌ ${props.counts.pending}`;
        },
        get theme() {
          return props.theme;
        },
        get fg() {
          return toneColor(props.theme, "warning");
        },
        onPress: () => props.onPreviewChecks("pending")
      }), null);
      _$insert(_el$55, _$createComponent(Show, {
        get when() {
          return props.counts.skipped > 0;
        },
        get children() {
          return [(() => {
            var _el$60 = _$createElement("text");
            _$insertNode(_el$60, _$createTextNode(`  `));
            _$setProp(_el$60, "flexShrink", 0);
            _$effect(_$p => _$setProp(_el$60, "fg", props.theme.text.muted, _$p));
            return _el$60;
          })(), _$createComponent(CountTarget, {
            get label() {
              return `⊘ ${props.counts.skipped} skipped`;
            },
            get theme() {
              return props.theme;
            },
            get fg() {
              return props.theme.text.muted;
            },
            onPress: () => props.onPreviewChecks("skipped")
          })];
        }
      }), null);
      _$insert(_el$40, _$createComponent(Show, {
        get when() {
          return props.failedChecks.length > 0;
        },
        get children() {
          var _el$62 = _$createElement("box");
          _$setProp(_el$62, "flexDirection", "column");
          _$insert(_el$62, _$createComponent(For, {
            get each() {
              return props.failedChecks.slice(0, FAILED_NAMES_LIMIT);
            },
            children: check => _$createComponent(FailedNameRow, {
              get label() {
                return `✗ ${checkNameOf(check)}`;
              },
              tone: "error",
              get theme() {
                return props.theme;
              },
              onPress: () => props.onPreviewChecks("failed")
            })
          }), null);
          _$insert(_el$62, _$createComponent(Show, {
            get when() {
              return props.failedChecks.length > FAILED_NAMES_LIMIT;
            },
            get children() {
              return _$createComponent(FailedNameRow, {
                get label() {
                  return `+${props.failedChecks.length - FAILED_NAMES_LIMIT} more failed`;
                },
                tone: "muted",
                get theme() {
                  return props.theme;
                },
                onPress: () => props.onPreviewChecks("failed")
              });
            }
          }), null);
          return _el$62;
        }
      }), null);
      _$effect(_p$ => {
        var _v$16 = ciLabelColor(),
          _v$17 = ciAttributes(),
          _v$18 = props.theme.text.muted,
          _v$19 = props.theme.text.muted,
          _v$20 = props.theme.text.muted,
          _v$21 = props.theme.text.muted;
        _v$16 !== _p$.e && (_p$.e = _$setProp(_el$42, "fg", _v$16, _p$.e));
        _v$17 !== _p$.t && (_p$.t = _$setProp(_el$42, "attributes", _v$17, _p$.t));
        _v$18 !== _p$.a && (_p$.a = _$setProp(_el$47, "fg", _v$18, _p$.a));
        _v$19 !== _p$.o && (_p$.o = _$setProp(_el$53, "fg", _v$19, _p$.o));
        _v$20 !== _p$.i && (_p$.i = _$setProp(_el$56, "fg", _v$20, _p$.i));
        _v$21 !== _p$.n && (_p$.n = _$setProp(_el$58, "fg", _v$21, _p$.n));
        return _p$;
      }, {
        e: undefined,
        t: undefined,
        a: undefined,
        o: undefined,
        i: undefined,
        n: undefined
      });
      return _el$40;
    }
  });
}
function PrCard(props) {
  // One memoized summary per card: the merge, review, and checks lines share it.
  const summary = createMemo(() => summarize(props.pr));
  const unresolvedLowerBound = () => props.pr.preview.threads.length < props.pr.preview.totals.threads;
  const unresolvedTone = () => props.pr.unresolvedThreads > 0 || unresolvedLowerBound() ? "warning" : "success";
  return [(() => {
    var _el$66 = _$createElement("box"),
      _el$67 = _$createElement("box"),
      _el$68 = _$createElement("text"),
      _el$70 = _$createElement("text"),
      _el$71 = _$createElement("a"),
      _el$72 = _$createElement("u"),
      _el$73 = _$createElement("b"),
      _el$74 = _$createTextNode(`#`),
      _el$75 = _$createElement("text"),
      _el$76 = _$createElement("text"),
      _el$77 = _$createTextNode(` -> `);
    _$insertNode(_el$66, _el$67);
    _$insertNode(_el$66, _el$76);
    _$insertNode(_el$67, _el$68);
    _$insertNode(_el$67, _el$70);
    _$insertNode(_el$67, _el$75);
    _$setProp(_el$67, "flexDirection", "row");
    _$setProp(_el$67, "gap", 1);
    _$insertNode(_el$68, _$createTextNode(`●`));
    _$setProp(_el$68, "flexShrink", 0);
    _$insertNode(_el$70, _el$71);
    _$setProp(_el$70, "flexShrink", 0);
    _$setProp(_el$70, "onMouseUp", event => {
      if (event.button !== 0) {
        return;
      }
      event.stopPropagation();
      void props.onOpen();
    });
    _$insertNode(_el$71, _el$72);
    _$insertNode(_el$72, _el$73);
    _$insertNode(_el$73, _el$74);
    _$insert(_el$73, () => props.pr.number, null);
    _$setProp(_el$75, "flexShrink", 1);
    _$insert(_el$75, () => clean(props.pr.title));
    _$insertNode(_el$76, _el$77);
    _$insert(_el$76, () => clean(props.pr.headRefName), _el$77);
    _$insert(_el$76, () => clean(props.pr.baseRefName), null);
    _$insert(_el$66, _$createComponent(Show, {
      get when() {
        return props.pr.isDraft;
      },
      get children() {
        var _el$80 = _$createElement("text"),
          _el$81 = _$createElement("b");
        _$insertNode(_el$80, _el$81);
        _$insertNode(_el$81, _$createTextNode(`Draft`));
        _$effect(_$p => _$setProp(_el$80, "fg", toneColor(props.theme, "warning"), _$p));
        return _el$80;
      }
    }), null);
    _$effect(_p$ => {
      var _v$24 = toneColor(props.theme, props.pr.isDraft ? "warning" : "success"),
        _v$25 = props.theme.markdown.link,
        _v$26 = props.pr.url,
        _v$27 = props.theme.text.base,
        _v$28 = props.theme.text.muted;
      _v$24 !== _p$.e && (_p$.e = _$setProp(_el$68, "fg", _v$24, _p$.e));
      _v$25 !== _p$.t && (_p$.t = _$setProp(_el$70, "fg", _v$25, _p$.t));
      _v$26 !== _p$.a && (_p$.a = _$setProp(_el$71, "href", _v$26, _p$.a));
      _v$27 !== _p$.o && (_p$.o = _$setProp(_el$75, "fg", _v$27, _p$.o));
      _v$28 !== _p$.i && (_p$.i = _$setProp(_el$76, "fg", _v$28, _p$.i));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined
    });
    return _el$66;
  })(), (() => {
    var _el$83 = _$createElement("box"),
      _el$84 = _$createElement("box"),
      _el$85 = _$createElement("text"),
      _el$87 = _$createElement("text"),
      _el$88 = _$createElement("text"),
      _el$89 = _$createElement("b");
    _$insertNode(_el$83, _el$84);
    _$insertNode(_el$83, _el$88);
    _$insertNode(_el$84, _el$85);
    _$insertNode(_el$84, _el$87);
    _$setProp(_el$84, "flexDirection", "row");
    _$setProp(_el$84, "flexWrap", "wrap");
    _$insertNode(_el$85, _$createTextNode(`Review: `));
    _$insert(_el$87, () => summary().review);
    _$insertNode(_el$88, _el$89);
    _$insert(_el$89, () => summary().merge);
    _$insert(_el$83, _$createComponent(CiBlock, {
      get counts() {
        return summary().checks;
      },
      get failedChecks() {
        return checksByStatus(props.pr.statusCheckRollup).failed;
      },
      get theme() {
        return props.theme;
      },
      get onPreviewChecks() {
        return props.onPreviewChecks;
      }
    }), null);
    _$effect(_p$ => {
      var _v$29 = props.theme.text.muted,
        _v$30 = toneColor(props.theme, REVIEW_TONE[props.pr.reviewDecision]),
        _v$31 = toneColor(props.theme, MERGE_TONE[summary().merge]);
      _v$29 !== _p$.e && (_p$.e = _$setProp(_el$85, "fg", _v$29, _p$.e));
      _v$30 !== _p$.t && (_p$.t = _$setProp(_el$87, "fg", _v$30, _p$.t));
      _v$31 !== _p$.a && (_p$.a = _$setProp(_el$88, "fg", _v$31, _p$.a));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined
    });
    return _el$83;
  })(), (() => {
    var _el$90 = _$createElement("box"),
      _el$91 = _$createElement("text"),
      _el$92 = _$createTextNode(`+`),
      _el$93 = _$createTextNode(` / -`),
      _el$94 = _$createTextNode(` / `),
      _el$96 = _$createTextNode(` files`),
      _el$97 = _$createElement("box"),
      _el$98 = _$createElement("text"),
      _el$100 = _$createElement("text"),
      _el$101 = _$createTextNode(`Updated `),
      _el$102 = _$createElement("text");
    _$insertNode(_el$90, _el$91);
    _$insertNode(_el$90, _el$97);
    _$insertNode(_el$90, _el$100);
    _$insertNode(_el$90, _el$102);
    _$insertNode(_el$91, _el$92);
    _$insertNode(_el$91, _el$93);
    _$insertNode(_el$91, _el$94);
    _$insertNode(_el$91, _el$96);
    _$insert(_el$91, () => props.pr.additions.toLocaleString(), _el$93);
    _$insert(_el$91, () => props.pr.deletions.toLocaleString(), _el$94);
    _$insert(_el$91, () => props.pr.changedFiles, _el$96);
    _$insertNode(_el$97, _el$98);
    _$setProp(_el$97, "flexDirection", "row");
    _$setProp(_el$97, "flexWrap", "wrap");
    _$insert(_el$97, _$createComponent(CountTarget, {
      get label() {
        return unresolvedCountLabel(props.pr);
      },
      get theme() {
        return props.theme;
      },
      get fg() {
        return toneColor(props.theme, unresolvedTone());
      },
      onPress: () => props.onPreview("unresolved")
    }), _el$98);
    _$insertNode(_el$98, _$createTextNode(` / `));
    _$setProp(_el$98, "flexShrink", 0);
    _$insert(_el$97, _$createComponent(CountTarget, {
      get label() {
        return `${props.pr.preview.totals.threads} threads`;
      },
      get theme() {
        return props.theme;
      },
      onPress: () => props.onPreview("threads")
    }), null);
    _$insertNode(_el$100, _el$101);
    _$insert(_el$100, () => ageOf(props.pr.updatedAt, props.now), null);
    _$insert(_el$102, (() => {
      var _c$2 = _$memo(() => !!props.loading);
      return () => _c$2() ? "Refreshing..." : `Checked ${ageOf(props.fetchedAt, props.now)}`;
    })());
    _$effect(_p$ => {
      var _v$32 = props.theme.text.base,
        _v$33 = props.theme.text.muted,
        _v$34 = props.theme.text.muted,
        _v$35 = props.theme.text.muted;
      _v$32 !== _p$.e && (_p$.e = _$setProp(_el$91, "fg", _v$32, _p$.e));
      _v$33 !== _p$.t && (_p$.t = _$setProp(_el$98, "fg", _v$33, _p$.t));
      _v$34 !== _p$.a && (_p$.a = _$setProp(_el$100, "fg", _v$34, _p$.a));
      _v$35 !== _p$.o && (_p$.o = _$setProp(_el$102, "fg", _v$35, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$90;
  })()];
}
export default Plugin.define({
  id: "pr-sidebar",
  // biome-ignore lint/complexity/noExcessiveLinesPerFunction: tracked baseline (446 lines); extract helpers when touched
  setup(context) {
    const [state, setState] = createSignal({
      pr: null,
      error: "",
      fetchedAt: 0,
      now: Date.now(),
      loading: false
    });
    const [expanded, setExpanded] = createSignal(true);
    const [rerunGuards, setRerunGuards] = createSignal({});
    const [mergeGuards, setMergeGuards] = createSignal({});
    const [rerunClock, setRerunClock] = createSignal(0);
    const rerunTimers = new Map();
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
    const prKeyOf = value => `${directory()}\0${value.url}`;
    const clearRerunTimer = prKey => {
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
    const armRerunTimer = prKey => {
      clearRerunTimer(prKey);
      const timer = setTimeout(() => {
        if (rerunTimers.get(prKey) === timer) {
          rerunTimers.delete(prKey);
        }
        setRerunClock(value => value + 1);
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
        now: Date.now()
      });
    }
    const activeRerunGuard = guard => rerunGuards()[guard.prKey] === guard;
    const putRerunGuard = guard => {
      setRerunGuards(guards => ({
        ...guards,
        [guard.prKey]: guard
      }));
    };
    const updateRerunGuard = (guard, next) => {
      if (!activeRerunGuard(guard)) {
        return;
      }
      setRerunGuards(guards => ({
        ...guards,
        [guard.prKey]: next
      }));
    };
    const releaseRerunGuard = guard => {
      if (!activeRerunGuard(guard)) {
        return;
      }
      clearRerunTimer(guard.prKey);
      setRerunGuards(guards => {
        if (guards[guard.prKey] !== guard) {
          return guards;
        }
        const next = {
          ...guards
        };
        delete next[guard.prKey];
        return next;
      });
    };
    const reportRerunResult = (result, guard) => {
      if (result.requested.length === 0) {
        if (result.failed.length > 0) {
          toast("Could not rerun failed checks", "error");
        }
        releaseRerunGuard(guard);
        return;
      }
      if (result.failed.length > 0) {
        toast(`Rerun requested for ${result.requested.length} of ${result.requested.length + result.failed.length} failed workflow runs`, "warning");
      } else {
        toast(`Rerun requested for ${result.requested.length} ${result.requested.length === 1 ? "failed workflow run" : "failed workflow runs"}`, "success");
      }
      const accepted = {};
      for (const runId of result.requested) {
        const key = String(runId);
        accepted[key] = guard.baselineByRun[key] ?? "";
      }
      updateRerunGuard(guard, {
        ...guard,
        baselineByRun: accepted,
        inFlight: false
      });
      monitor?.tick(true);
    };
    async function startRerun(value, targetDirectory, targetKey, baselineByRun) {
      const guard = {
        prKey: targetKey,
        confirmedAt: Date.now(),
        baselineByRun,
        inFlight: true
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
      baselineSignature
    }) => {
      if (!current || prKeyOf(current) !== targetKey || directory() !== targetDirectory || rerunAction() !== "enabled") {
        return undefined;
      }
      const currentRunIds = rerunRunIdsOf(current);
      const sameRuns = currentRunIds.length === runIds.length && runIds.every(runId => currentRunIds.includes(runId));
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
        label: {
          confirm: "Rerun",
          cancel: "Cancel"
        }
      });
      if (confirmed !== true || lifecycle.signal.aborted) {
        return;
      }
      const current = currentRerunTarget({
        current: pr(),
        targetKey,
        targetDirectory,
        runIds,
        baselineSignature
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
    const publish = value => {
      setState(value);
      if (value.error !== "") {
        return;
      }
      const key = value.pr ? `${value.directory ?? directory()}\0${value.pr.url}` : "";
      setMergeGuards(guards => {
        let next;
        for (const [guardKey, guard] of Object.entries(guards)) {
          if (!guard.inFlight && guardKey !== key) {
            next ??= {
              ...guards
            };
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
        stale: state().error !== "" || state().loading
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
        label: {
          confirm: "Merge",
          cancel: "Cancel"
        }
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
    const mergeRejection = (current, targetKey, targetDirectory, baselineSignature) => {
      if (!current || prKeyOf(current) !== targetKey || directory() !== targetDirectory) {
        return undefined;
      }
      if (mergeStateSignature(current) !== baselineSignature) {
        return "PR changed; confirm Merge again";
      }
      if (mergeAction() !== "enabled") {
        return state().loading ? "PR is refreshing; confirm Merge again" : "PR changed; confirm Merge again";
      }
      return current;
    };
    async function startMerge(value, targetDirectory, targetKey) {
      const guard = {
        inFlight: true
      };
      const releaseGuard = () => setMergeGuards(guards => {
        if (guards[targetKey] !== guard) {
          return guards;
        }
        const next = {
          ...guards
        };
        delete next[targetKey];
        return next;
      });
      setMergeGuards(guards => ({
        ...guards,
        [targetKey]: guard
      }));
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
          setMergeGuards(guards => guards[targetKey] === guard ? {
            ...guards,
            [targetKey]: {
              inFlight: false
            }
          } : guards);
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
          publish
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
        clearAllRerunTimers();
        monitor?.stop();
        monitor = undefined;
      });
      // A stable root keeps the slot mounted while the first lookup is in flight.
      return (() => {
        var _el$103 = _$createElement("box"),
          _el$104 = _$createElement("box"),
          _el$105 = _$createElement("text"),
          _el$106 = _$createElement("text"),
          _el$107 = _$createElement("b");
        _$insertNode(_el$103, _el$104);
        _$setProp(_el$103, "gap", 1);
        _$setProp(_el$103, "flexShrink", 0);
        _$insertNode(_el$104, _el$105);
        _$insertNode(_el$104, _el$106);
        _$setProp(_el$104, "flexDirection", "row");
        _$setProp(_el$104, "gap", 1);
        _$setProp(_el$104, "onMouseDown", event => {
          if (event.button !== 0) {
            return;
          }
          event.stopPropagation();
          setExpanded(value => !value);
        });
        _$insert(_el$105, () => expanded() ? "▼" : "▶");
        _$insertNode(_el$106, _el$107);
        _$insertNode(_el$107, _$createTextNode(`Pull Request`));
        _$insert(_el$103, (() => {
          var _c$3 = _$memo(() => !!expanded());
          return () => _c$3() ? [_$createComponent(Show, {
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
              var _el$109 = _$createElement("text");
              _$insertNode(_el$109, _$createTextNode(`No active pull request`));
              _$effect(_$p => _$setProp(_el$109, "fg", theme().text.muted, _$p));
              return _el$109;
            }
          }), _$createComponent(Show, {
            get when() {
              return state().error;
            },
            get children() {
              var _el$111 = _$createElement("text");
              _$insert(_el$111, errorText);
              _$effect(_$p => _$setProp(_el$111, "fg", theme().text.feedback.warning.base, _$p));
              return _el$111;
            }
          }), _$createComponent(Show, {
            get when() {
              return rerunAction() !== "hidden" || Boolean(pr());
            },
            get children() {
              var _el$112 = _$createElement("box");
              _$setProp(_el$112, "flexDirection", "row");
              _$setProp(_el$112, "gap", 1);
              _$setProp(_el$112, "flexWrap", "wrap");
              _$insert(_el$112, _$createComponent(Show, {
                get when() {
                  return pr();
                },
                get children() {
                  return [_$createComponent(ActionButton, {
                    label: "Copy URL",
                    get theme() {
                      return theme();
                    },
                    onPress: () => void copy()
                  }), _$createComponent(ActionButton, {
                    label: "Open",
                    get theme() {
                      return theme();
                    },
                    onPress: () => void open()
                  })];
                }
              }), null);
              _$insert(_el$112, _$createComponent(Show, {
                get when() {
                  return rerunAction() !== "hidden";
                },
                get children() {
                  return _$createComponent(ActionButton, {
                    label: "Rerun",
                    get theme() {
                      return theme();
                    },
                    get disabled() {
                      return rerunAction() === "disabled";
                    },
                    onPress: () => void rerun()
                  });
                }
              }), null);
              _$insert(_el$112, _$createComponent(Show, {
                get when() {
                  return mergeAction() !== "hidden";
                },
                get children() {
                  return _$createComponent(ActionButton, {
                    label: "Merge",
                    get theme() {
                      return theme();
                    },
                    get disabled() {
                      return mergeAction() === "disabled";
                    },
                    onPress: () => void merge()
                  });
                }
              }), null);
              return _el$112;
            }
          })] : null;
        })(), null);
        _$effect(_p$ => {
          var _v$36 = sidebarVisible(),
            _v$37 = theme().text.base,
            _v$38 = theme().text.base;
          _v$36 !== _p$.e && (_p$.e = _$setProp(_el$103, "visible", _v$36, _p$.e));
          _v$37 !== _p$.t && (_p$.t = _$setProp(_el$105, "fg", _v$37, _p$.t));
          _v$38 !== _p$.a && (_p$.a = _$setProp(_el$106, "fg", _v$38, _p$.a));
          return _p$;
        }, {
          e: undefined,
          t: undefined,
          a: undefined
        });
        return _el$103;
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