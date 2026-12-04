import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, Prec, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import type { SoundButtons } from './buttons';
import { findSoundLinks, parseLinkImage, parseSoundHref, type SoundLinkMatch } from './sound-link-parser';

/** A sound link shown as a button in live preview. */
class SoundLinkWidget extends WidgetType {
  constructor(
    private readonly buttons: SoundButtons,
    private readonly href: string,
    private readonly label: string,
    private readonly sourcePath: string,
  ) {
    super();
  }

  eq(other: SoundLinkWidget): boolean {
    return other.href === this.href && other.label === this.label && other.sourcePath === this.sourcePath;
  }

  toDOM(view: EditorView): HTMLElement {
    // A label that is an image (`![…](…)`, `![[…]]`) makes an image button, its alt text is the label.
    const image = parseLinkImage(this.label);
    const label = image ? image.alt : this.label;
    return this.buttons.createLinkButton(view.dom.ownerDocument, this.href, label, this.sourcePath, image);
  }

  destroy(dom: HTMLElement): void {
    this.buttons.release(dom);
  }

  /** Clicks belong to the button, not to the editor. */
  ignoreEvent(): boolean {
    return true;
  }
}

/** Code, math and comments keep their text. */
function insideCode(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
    if (/code|math|comment/i.test(node.name)) return true;
  }
  return false;
}

/**
 * The visible ranges, widened to whole lines and merged. Obsidian leaves the ranges of its embeds (e.g. an image)
 * out of the visible ranges, which would cut a link with an image label apart; a link never spans lines.
 */
function visibleLines(view: EditorView): { from: number; to: number }[] {
  const { doc } = view.state;
  const out: { from: number; to: number }[] = [];
  for (const range of view.visibleRanges) {
    const from = doc.lineAt(range.from).from;
    const to = doc.lineAt(range.to).to;
    const last = out[out.length - 1];
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else out.push({ from, to });
  }
  return out;
}

function buildDecorations(view: EditorView, buttons: SoundButtons): DecorationSet {
  const { state } = view;
  if (!state.field(editorLivePreviewField)) return Decoration.none;
  const sourcePath = state.field(editorInfoField).file?.path ?? '';
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of visibleLines(view)) {
    for (const link of findSoundLinks(state.sliceDoc(from, to))) {
      const start = from + link.from;
      const end = from + link.to;
      // While the cursor is in the link, show its Markdown for editing (like Obsidian's own links).
      if (state.selection.ranges.some((r) => r.from <= end && r.to >= start)) continue;
      if (insideCode(state, start)) continue;
      // `audio-deck-hidden:` keeps Obsidian's look of the link; its clicks are handled by hiddenLinkClicks
      if (parseSoundHref(link.href)?.hidden) continue;
      const widget = new SoundLinkWidget(buttons, link.href, link.label, sourcePath);
      // inclusive: also covers the link icon that Obsidian puts at the end of a link
      builder.add(start, end, Decoration.replace({ widget, inclusive: true }));
    }
  }
  return builder.finish();
}

/** The `audio-deck-hidden:` link under the mouse, if it is shown (not being edited) and not in code. */
function hiddenLinkAt(view: EditorView, target: EventTarget | null): SoundLinkMatch | null {
  const { state } = view;
  // contains() instead of instanceof Node: in a pop-out window, the events come from another window's classes
  if (!state.field(editorLivePreviewField) || !target || !view.contentDOM.contains(target as Node)) return null;
  const node = target as Node;
  let pos: number;
  try {
    pos = view.posAtDOM(node);
  } catch {
    return null;
  }
  const line = state.doc.lineAt(pos);
  for (const link of findSoundLinks(line.text)) {
    const start = line.from + link.from;
    const end = line.from + link.to;
    if (pos < start || pos > end) continue;
    if (!parseSoundHref(link.href)?.hidden) return null;
    if (state.selection.ranges.some((r) => r.from <= end && r.to >= start)) return null;
    return insideCode(state, start) ? null : link;
  }
  return null;
}

/**
 * Live preview: Obsidian shows `audio-deck-hidden:` links as links (text or image). A click plays the sound instead
 * of opening the target; a middle-click with the opposite start behaviour, like on the buttons.
 * The listeners are native and capture the events before the elements of the link get them: CodeMirror does not
 * pass events inside Obsidian's widgets (e.g. an image embed) to its own event handlers.
 */
function hiddenLinkClicks(buttons: SoundButtons): Extension {
  return ViewPlugin.fromClass(
    class {
      private readonly onEvent = (ev: MouseEvent): void => this.handle(ev);

      constructor(private readonly view: EditorView) {
        for (const type of ['mousedown', 'click', 'auxclick'] as const) {
          view.contentDOM.addEventListener(type, this.onEvent, true);
        }
      }

      destroy(): void {
        for (const type of ['mousedown', 'click', 'auxclick'] as const) {
          this.view.contentDOM.removeEventListener(type, this.onEvent, true);
        }
      }

      private handle(ev: MouseEvent): void {
        if (ev.button !== 0 && ev.button !== 1) return;
        const link = hiddenLinkAt(this.view, ev.target);
        if (!link) return;
        // mousedown: no cursor in the link (that would show its Markdown), no autoscroll on middle-click
        ev.preventDefault();
        ev.stopPropagation();
        const play = (ev.type === 'click' && ev.button === 0) || (ev.type === 'auxclick' && ev.button === 1);
        if (!play) return;
        const sourcePath = this.view.state.field(editorInfoField).file?.path ?? '';
        buttons.playHref(link.href, sourcePath, ev.button === 1);
      }
    },
  );
}

/**
 * Replaces sound links in the editor by buttons.
 * Highest precedence: the button replaces the whole link, Obsidian's own link decorations (hidden brackets, link
 * icon) must not win over it. Without it, the order depends on when the plugin was loaded: after turning it off
 * and on, Obsidian's decorations came first and only the link icon was left.
 */
function soundLinkButtons(buttons: SoundButtons): Extension {
  return Prec.highest(ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, buttons);
      }

      update(update: ViewUpdate): void {
        const modeChanged = update.startState.field(editorLivePreviewField) !== update.state.field(editorLivePreviewField);
        const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state);
        if (update.docChanged || update.viewportChanged || update.selectionSet || modeChanged || treeChanged) {
          this.decorations = buildDecorations(update.view, buttons);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  ));
}

/** Live preview: sound links as buttons, and clicks on links that keep their look. */
export function soundLinkEditorExtension(buttons: SoundButtons): Extension {
  return [hiddenLinkClicks(buttons), soundLinkButtons(buttons)];
}
