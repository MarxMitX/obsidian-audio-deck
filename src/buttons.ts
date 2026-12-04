import {
  type MarkdownPostProcessorContext,
  MarkdownRenderChild,
  MarkdownView,
  normalizePath,
  Notice,
  type ObsidianProtocolData,
  setIcon,
  type TFile,
} from 'obsidian';
import { BUTTON_LANG, DEFAULT_ENTRY_GROUP, GROUPS, ICON, SOUND_SCHEME } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import { soundLinkEditorExtension } from './sound-link-editor';
import { entryAlias, entryText, parseButtons } from './block-parser';
import {
  findSoundLinks,
  HIDDEN_PREFIX,
  type LinkImage,
  matchLinkTail,
  mentionsSoundLink,
  parseSoundHref,
  SCHEME_PREFIX,
  type SoundTarget,
} from './sound-link-parser';
import type { Group } from './types';
import { displayName, showPlayState } from './utils';

/** Attributes of a button made from a sound link: enough to make it again (see adoptStale). */
const HREF_ATTR = 'data-sound-link';
const LABEL_ATTR = 'data-sound-label';
const SOURCE_ATTR = 'data-source-path';
const IMAGE_ATTR = 'data-sound-image';
/** Images in rendered Markdown: Obsidian's embeds (also for `![](local.png)`) and plain images (URLs). */
const IMAGE_SELECTOR = '.internal-embed, img';
/** Sources that are URLs, not files of the vault. */
const URL_SOURCE = /^[a-z][a-z0-9+.-]*:/i;

/** Rendered links with a sound link target (the schemes are case-insensitive). */
const SOUND_LINK_SELECTOR = [SCHEME_PREFIX, HIDDEN_PREFIX]
  .map((prefix) => `a[href^="${prefix}" i], a[data-href^="${prefix}" i]`).join(', ');
/** Class of a rendered link that keeps its look (`audio-deck-hidden:`) and plays like a button. */
const HIDDEN_LINK_CLASS = 'ad-sound-link';

/**
 * A sound button in a note: from a sound link, a button block or a playlist card. Also a link that keeps its look
 * (`audio-deck-hidden:`): then `el` is the rendered link and the plugin adds no content.
 */
interface LiveButton {
  el: HTMLElement;
  /** the name shown in the button; null for a link that keeps its look */
  nameEl: HTMLElement | null;
  group: Group;
  /** the file as written, resolved again when files change; null: a file resolved by the caller (playlist card) */
  entry: string | null;
  sourcePath: string;
  /** label given in the note (link text, alias, alt text of the image); null: the file name */
  label: string | null;
  file: TFile | null;
  /** image of an image button; shown instead of the name as long as it is found */
  image: LinkImage | null;
  imgEl: HTMLImageElement | null;
}

/** What a button plays and shows; createButton adds the elements. */
type ButtonSource = Pick<LiveButton, 'group' | 'entry' | 'sourcePath' | 'label' | 'file' | 'image'>;

/**
 * Buttons that play a single sound from a note, like a click on its tile in the panel:
 * - sound links `[Rain](audio-deck:ambiance:Rain.mp3)`: reading view (post processor) and live preview (editor
 *   extension); everything Obsidian renders as Markdown (callouts, tables, embeds) goes through the post processor;
 *   with `audio-deck-hidden:`, the link keeps its look (text or image) and only plays,
 * - `audio-deck-buttons` code blocks,
 * - the entries of playlist cards (created by the PlaylistManager),
 * - `obsidian://audio-deck?ambiance=Rain.mp3` for other plugins (e.g. Meta Bind) and other apps (no button).
 * Buttons show whether their sound is playing or paused.
 */
export class SoundButtons {
  private readonly live = new Map<HTMLElement, LiveButton>();
  /** buttons that replaced the buttons of an earlier load of the plugin; they belong to no section */
  private readonly adopted = new Set<HTMLElement>();
  private dirty = false;

  constructor(private readonly plugin: AudioDeckPlugin) {}

  /** Called from onload. */
  register(): void {
    const p = this.plugin;
    p.registerMarkdownPostProcessor((el, ctx) => this.processLinks(el, ctx));
    p.registerMarkdownCodeBlockProcessor(BUTTON_LANG, (source, el, ctx) => this.renderBlock(source, el, ctx));
    p.registerEditorExtension(soundLinkEditorExtension(this));
    p.registerObsidianProtocolHandler(SOUND_SCHEME, (params) => this.onProtocol(params));
    p.register(p.engine.on(() => this.updateStates()));
    p.register(() => this.disableAll());
  }

  /**
   * Called once the workspace layout is ready. Live preview does not render callouts and tables again when the
   * plugin is turned off and on: their sound buttons still belong to the earlier load. Replace them by new ones.
   */
  adoptStale(): void {
    this.plugin.app.workspace.iterateAllLeaves((leaf) => {
      if (!(leaf.view instanceof MarkdownView)) return;
      const stale = leaf.view.containerEl.querySelectorAll<HTMLElement>(
        `.ad-sound-btn[${HREF_ATTR}], .${HIDDEN_LINK_CLASS}[${HREF_ATTR}]`);
      for (const old of Array.from(stale)) {
        if (this.live.has(old)) continue;
        const href = old.getAttr(HREF_ATTR) ?? '';
        const sourcePath = old.getAttr(SOURCE_ATTR) ?? '';
        let fresh: HTMLElement;
        if (old.hasClass(HIDDEN_LINK_CLASS)) {
          // the same link without the listeners of the earlier load
          fresh = old.cloneNode(true) as HTMLElement;
          this.wireHiddenLink(fresh, href, sourcePath);
        } else {
          const image = old.getAttr(IMAGE_ATTR);
          fresh = this.createLinkButton(old.doc, href, old.getAttr(LABEL_ATTR) ?? '', sourcePath,
            image ? JSON.parse(image) as LinkImage : null);
        }
        old.replaceWith(fresh);
        if (this.live.has(fresh)) this.adopted.add(fresh);
      }
    });
  }

  /**
   * The plugin is turned off: the buttons that stay in the notes until they are rendered again do nothing (their
   * listeners only act while they are live).
   */
  private disableAll(): void {
    for (const el of this.live.keys()) if (el.tagName === 'BUTTON') el.setAttr('disabled', '');
    this.live.clear();
    this.adopted.clear();
  }

  /** Files or settings changed: resolve the buttons again before the next render. */
  markDirty(): void {
    this.dirty = true;
  }

  refreshIfDirty(): void {
    if (this.dirty) this.refresh();
  }

  /** Resolve every shown button again (e.g. once the vault is ready). */
  refresh(): void {
    this.dirty = false;
    const exts = this.plugin.library.extensions();
    for (const b of this.live.values()) this.resolve(b, exts);
    this.updateStates();
  }

  /* --- Creating buttons ------------------------------------------------ */

  /**
   * Button for a sound link target; a disabled button if the target cannot be used. With an image (the label of the
   * link is an image), the button shows the image; `label` is then its alt text.
   */
  createLinkButton(doc: Document, href: string, label: string, sourcePath: string, image: LinkImage | null = null): HTMLElement {
    const target = parseSoundHref(href);
    let btn: HTMLElement;
    if (!target || target.error !== undefined) {
      btn = this.createMissingButton(doc, label || href, problemOf(target));
    } else {
      btn = this.createButton(doc, {
        group: target.group, entry: target.target, sourcePath, label: label || null, file: null, image,
      });
    }
    btn.setAttrs({ [HREF_ATTR]: href, [LABEL_ATTR]: label, [SOURCE_ATTR]: sourcePath });
    if (image) btn.setAttr(IMAGE_ATTR, JSON.stringify(image));
    return btn;
  }

  /** Button for a file that is already resolved (entries of playlist cards). Release it when it is removed. */
  createFileButton(doc: Document, g: Group, file: TFile): HTMLElement {
    return this.createButton(doc, { group: g, entry: null, sourcePath: file.path, label: null, file, image: null });
  }

  /**
   * A live button: its state follows the active lists; a button with an entry is resolved now and again on every
   * file change.
   */
  private createButton(doc: Document, source: ButtonSource): HTMLElement {
    const { group, image } = source;
    const el = doc.createElement('button');
    el.addClass('ad-sound-btn');
    el.dataset.group = group;
    let imgEl: HTMLImageElement | null = null;
    if (image) {
      imgEl = el.createEl('img', { cls: 'ad-sound-btn-img', attr: { alt: image.alt, draggable: 'false' } });
      if (image.width) imgEl.setAttr('width', image.width);
      if (image.height) imgEl.setAttr('height', image.height);
    }
    setIcon(el.createSpan('ad-sound-btn-icon'), ICON[group]);
    const nameEl = el.createSpan('ad-sound-btn-name');
    this.wire({ ...source, el, nameEl, imgEl }, 'title');
    return el;
  }

  /**
   * Reading view: a rendered link (text or image) with an `audio-deck-hidden:` target keeps its look and plays
   * like a button. Its tooltip goes into `aria-label`, where Obsidian shows the tooltips of links.
   */
  private wireHiddenLink(a: HTMLElement, href: string, sourcePath: string): void {
    a.addClass(HIDDEN_LINK_CLASS);
    a.setAttrs({ [HREF_ATTR]: href, [SOURCE_ATTR]: sourcePath });
    const target = parseSoundHref(href);
    if (!target || target.error !== undefined) {
      const problem = problemOf(target);
      a.setAttr('aria-label', problem);
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        new Notice(problem);
      });
      return;
    }
    const b: LiveButton = {
      el: a, nameEl: null, group: target.group, entry: target.target, sourcePath, label: null, file: null,
      image: null, imgEl: null,
    };
    this.wire(b, 'aria-label');
  }

  /** Listeners (click, middle-click, tooltip) of a live button; resolved and shown in its state right away. */
  private wire(b: LiveButton, tooltipAttr: 'title' | 'aria-label'): void {
    const { el } = b;
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (this.live.has(el)) this.click(b, false);
    });
    el.addEventListener('mousedown', (ev) => {
      // A click on the button must not open the surrounding callout or table for editing (live preview).
      ev.stopPropagation();
      // Middle-click: no autoscroll, opposite start behaviour instead (as on tiles)
      if (ev.button === 1) ev.preventDefault();
    });
    el.addEventListener('auxclick', (ev) => {
      if (ev.button !== 1) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (this.live.has(el)) this.click(b, true);
    });
    el.addEventListener('mouseenter', () => {
      if (this.live.has(el)) el.setAttr(tooltipAttr, this.tooltip(b));
    });

    this.live.set(el, b);
    this.resolve(b);
    this.updateState(b);
    el.setAttr(tooltipAttr, this.tooltip(b));
  }

  /** A disabled button for an entry or link that cannot be played; a click explains why. */
  createMissingButton(doc: Document, text: string, reason: string): HTMLElement {
    const el = doc.createElement('button');
    el.addClass('ad-sound-btn', 'is-missing');
    el.createSpan({ cls: 'ad-sound-btn-name', text });
    el.setAttr('title', reason);
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      new Notice(reason);
    });
    return el;
  }

  /** The button is no longer shown (its section was re-rendered or the widget destroyed). */
  release(el: HTMLElement): void {
    this.live.delete(el);
  }

  private resolve(b: LiveButton, exts?: Set<string>): void {
    if (b.entry !== null) b.file = this.plugin.library.resolveFile(b.entry, b.sourcePath, exts);
    b.nameEl?.setText(b.label ?? (b.file ? displayName(b.file) : entryText(b.entry ?? '')));
    b.el.toggleClass('is-missing', !b.file);
    // An image that is not found: the button shows the name instead
    const src = b.image ? this.imageSource(b.image, b.sourcePath) : null;
    if (b.imgEl && src && b.imgEl.getAttr('src') !== src) b.imgEl.setAttr('src', src);
    b.el.toggleClass('is-image', !!src);
  }

  /** URL of an image: a URL as it is, otherwise a file of the vault (resolved like a link), or null. */
  private imageSource(image: LinkImage, sourcePath: string): string | null {
    if (URL_SOURCE.test(image.src)) return image.src;
    const { metadataCache, vault } = this.plugin.app;
    const file = metadataCache.getFirstLinkpathDest(image.src, sourcePath) ?? vault.getFileByPath(normalizePath(image.src));
    return file ? vault.getResourcePath(file) : null;
  }

  private click(b: LiveButton, invert: boolean): void {
    if (b.file) this.plugin.trigger(b.group, b.file, invert);
    else new Notice(T.notFound(entryText(b.entry ?? '')));
  }

  private tooltip(b: LiveButton): string {
    if (!b.file) return T.notFound(entryText(b.entry ?? ''));
    const alt = b.image?.alt ? `${b.image.alt}\n` : '';
    return `${alt}${b.file.path}\n${this.plugin.triggerHint(b.group, b.file.path)}`;
  }

  /* --- State ------------------------------------------------------------ */

  private updateStates(): void {
    // Adopted buttons are not released by a section: drop them once their widget is gone.
    for (const el of this.adopted) {
      if (el.isConnected) continue;
      this.adopted.delete(el);
      this.live.delete(el);
    }
    for (const b of this.live.values()) this.updateState(b);
  }

  private updateState(b: LiveButton): void {
    showPlayState(b.el, b.file ? this.plugin.engine.playState(b.group, b.file.path) : null);
  }

  /* --- Reading view ------------------------------------------------------ */

  /** Replaces sound links in rendered Markdown by buttons; links that keep their look only get the listeners. */
  private processLinks(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
    const created: HTMLElement[] = [];
    for (const a of Array.from(el.querySelectorAll<HTMLAnchorElement>(SOUND_LINK_SELECTOR))) {
      const href = a.getAttribute('data-href') ?? a.getAttribute('href') ?? '';
      const target = parseSoundHref(href);
      if (!target) continue;
      if (target.hidden) {
        this.wireHiddenLink(a, href, ctx.sourcePath);
        created.push(a);
        continue;
      }
      const imageEl = a.querySelector<HTMLElement>(IMAGE_SELECTOR);
      const image = imageEl ? this.imageOf(imageEl) : null;
      const btn = this.createLinkButton(el.doc, href, image ? image.alt : a.textContent?.trim() ?? '', ctx.sourcePath, image);
      a.replaceWith(btn);
      created.push(btn);
    }
    // Links that Markdown did not accept (spaces in a target without <…>) are still plain text, around the image
    // if the label is one.
    if (mentionsSoundLink(el.textContent ?? '')) {
      created.push(...this.replaceImagesInText(el, ctx.sourcePath));
      for (const node of this.textNodesWithLinks(el)) created.push(...this.replaceInText(node, ctx.sourcePath));
    }
    this.releaseWithSection(created, el, ctx);
  }

  /** The image of a rendered image or embed: source as written (embeds) or as URL (plain images). */
  private imageOf(el: HTMLElement): LinkImage {
    const embed = el.hasClass('internal-embed');
    const src = el.getAttr('src') ?? '';
    const alt = el.getAttr('alt') ?? '';
    const size = (name: string) => {
      const n = Number(el.getAttr(name));
      return n > 0 ? { [name]: n } : {};
    };
    // Obsidian sets the file name as alt text of an embed without one
    return { src, alt: embed && alt === src ? '' : alt, ...size('width'), ...size('height') };
  }

  /** `[` image `](audio-deck:…)`: a link with an image that Markdown did not accept. */
  private replaceImagesInText(el: HTMLElement, sourcePath: string): HTMLElement[] {
    const created: HTMLElement[] = [];
    for (const imageEl of Array.from(el.querySelectorAll<HTMLElement>(IMAGE_SELECTOR))) {
      if (imageEl.parentElement?.closest(`${IMAGE_SELECTOR}, a, code, pre, .ad-sound-btn`)) continue;
      const before = imageEl.previousSibling;
      const after = imageEl.nextSibling;
      if (before?.nodeType !== Node.TEXT_NODE || after?.nodeType !== Node.TEXT_NODE) continue;
      const tail = matchLinkTail(after.nodeValue ?? '');
      if (!tail || !(before.nodeValue ?? '').endsWith('[')) continue;
      before.nodeValue = (before.nodeValue ?? '').slice(0, -1);
      after.nodeValue = (after.nodeValue ?? '').slice(tail.length);
      if (parseSoundHref(tail.href)?.hidden) {
        // keeps its look: the image becomes the content of a link
        const a = this.createHiddenLink(el.doc, tail.href, sourcePath);
        imageEl.replaceWith(a);
        a.appendChild(imageEl);
        created.push(a);
        continue;
      }
      const image = this.imageOf(imageEl);
      const btn = this.createLinkButton(el.doc, tail.href, image.alt, sourcePath, image);
      imageEl.replaceWith(btn);
      created.push(btn);
    }
    return created;
  }

  private textNodesWithLinks(el: HTMLElement): Text[] {
    const nodes: Text[] = [];
    const walker = el.doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.nodeValue ?? '';
      if (!mentionsSoundLink(text)) continue;
      if (n.parentElement?.closest('code, pre, .ad-sound-btn')) continue;
      nodes.push(n as Text);
    }
    return nodes;
  }

  private replaceInText(node: Text, sourcePath: string): HTMLElement[] {
    const text = node.nodeValue ?? '';
    const links = findSoundLinks(text);
    if (!links.length) return [];
    const doc = node.doc;
    const frag = doc.createDocumentFragment();
    const created: HTMLElement[] = [];
    let pos = 0;
    for (const link of links) {
      frag.append(text.slice(pos, link.from));
      let btn: HTMLElement;
      if (parseSoundHref(link.href)?.hidden) {
        // keeps its look: a link like the ones Markdown renders
        btn = this.createHiddenLink(doc, link.href, sourcePath);
        btn.setText(link.label || link.href);
      } else {
        btn = this.createLinkButton(doc, link.href, link.label, sourcePath);
      }
      frag.append(btn);
      created.push(btn);
      pos = link.to;
    }
    frag.append(text.slice(pos));
    node.replaceWith(frag);
    return created;
  }

  /** A link that keeps its look, for sound links that Markdown did not render as links (spaces in the target). */
  private createHiddenLink(doc: Document, href: string, sourcePath: string): HTMLElement {
    const a = doc.createElement('a');
    a.addClass('external-link');
    a.setAttr('href', '#');
    this.wireHiddenLink(a, href, sourcePath);
    return a;
  }

  /** Forget the buttons when the rendered section goes away. */
  private releaseWithSection(created: HTMLElement[], el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
    if (!created.length) return;
    const child = new MarkdownRenderChild(el);
    child.register(() => created.forEach((btn) => this.release(btn)));
    ctx.addChild(child);
  }

  /* --- Button block ------------------------------------------------------ */

  private renderBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
    const parsed = parseButtons(source);
    const box = el.createDiv('ad-btn-block');
    const created = parsed.entries.map(({ group, entry }) => {
      const btn = this.createButton(el.doc, {
        group, entry, sourcePath: ctx.sourcePath, label: entryAlias(entry), file: null, image: null,
      });
      box.appendChild(btn);
      return btn;
    });
    if (!parsed.entries.length) box.createDiv({ cls: 'ad-empty', text: T.noButtons });
    for (const line of parsed.problems) el.createDiv({ cls: 'ad-problem', text: T.unknownLine(line) });
    this.releaseWithSection(created, el, ctx);
  }

  /* --- Playing without a button ------------------------------------------ */

  /** Live preview: a click on a link that keeps its look (the editor shows the link, there is no button). */
  playHref(href: string, sourcePath: string, invert: boolean): void {
    const target = parseSoundHref(href);
    if (!target || target.error !== undefined) {
      new Notice(problemOf(target));
      return;
    }
    const file = this.plugin.library.resolveFile(target.target, sourcePath);
    if (file) this.plugin.trigger(target.group, file, invert);
    else new Notice(T.notFound(target.target));
  }

  /** `obsidian://audio-deck?ambiance=Rain.mp3`; without category (`?file=Door.ogg`) it is SFX. */
  private onProtocol(params: ObsidianProtocolData): void {
    const group = GROUPS.find((g) => typeof params[g] === 'string' && params[g] !== '');
    const entry = group ? params[group] : params.file;
    if (!entry) {
      new Notice(T.protocolUsage);
      return;
    }
    const sourcePath = this.plugin.app.workspace.getActiveFile()?.path ?? '';
    const file = this.plugin.library.resolveFile(entry, sourcePath);
    if (file) this.plugin.trigger(group ?? DEFAULT_ENTRY_GROUP, file, false);
    else new Notice(T.notFound(entry));
  }
}

/** Why a sound link target cannot be played. */
function problemOf(target: SoundTarget | null): string {
  return target?.error === 'category' ? T.unknownCategory(target.category ?? '') : T.noSoundFile;
}
