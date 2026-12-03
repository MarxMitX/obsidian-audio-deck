import {
  type MarkdownPostProcessorContext,
  MarkdownRenderChild,
  normalizePath,
  setIcon,
  type TAbstractFile,
  TFile,
  TFolder,
} from 'obsidian';
import { GROUPS, ICON, LABEL, PLAYLIST_LANG } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import { extractPlaylists, parsePlaylist } from './playlist-parser';
import type { AudioDeckSettings, Group, LoadedPlaylist, ModeKey, Playlist, PlaylistGroup, PlaylistItem } from './types';
import { displayName, noteName } from './utils';

/** A rendered code block card in a note. */
interface CardEntry {
  sourcePath: string;
  pl: Playlist | null;
  btn: HTMLButtonElement | null;
  /** last known text of the note */
  text: string | null;
  /** re-determine the block's position and redraw from the note text */
  fill: (text: string) => void;
  /** update the Load button / loaded state */
  refresh: () => void;
}

/**
 * Playlists: resolving blocks to files, the loaded playlist, the playlists of the
 * open note and the cards rendered for the code blocks.
 *
 * A playlist is identified by its note and its position in the note (n-th block),
 * not by its name, because several blocks may have the same name.
 */
export class PlaylistManager {
  /** the loaded playlist, resolved */
  loaded: Playlist | null = null;
  /** playlists of the open note, resolved */
  notePlaylists: Playlist[] = [];
  notePath: string | null = null;

  private cards = new Set<CardEntry>();
  private dirty = false;

  constructor(private readonly plugin: AudioDeckPlugin) {}

  private get settings(): AudioDeckSettings {
    return this.plugin.settings;
  }

  /** Called from onload. */
  register(): void {
    this.plugin.registerMarkdownCodeBlockProcessor(PLAYLIST_LANG, (source, el, ctx) => this.renderBlock(source, el, ctx));
  }

  /** Called once the workspace layout is ready. */
  onLayoutReady(): void {
    const { app } = this.plugin;
    this.resolveLoaded();
    void this.syncLoadedFromNote();
    this.plugin.registerEvent(app.workspace.on('file-open', (f) => void this.scanNote(f)));
    this.plugin.registerEvent(app.vault.on('modify', (f) => void this.onNoteModified(f)));
    this.plugin.registerEvent(app.vault.on('rename', (f, oldPath) => this.onRename(f, oldPath)));
    void this.scanNote(app.workspace.getActiveFile());
  }

  /** Files were created/renamed/deleted: entries must be resolved again before the next render. */
  markDirty(): void {
    this.dirty = true;
  }

  /** Resolve again if marked dirty (called before the views render). */
  refreshIfDirty(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const lp = this.settings.loadedPlaylist;
    this.loaded = lp ? this.resolveStored(lp) : null;
    this.notePlaylists = this.notePlaylists.map((np) => ({
      ...this.resolve(np.source, np.sourcePath),
      index: np.index, line: np.line, name: np.name, baseName: np.baseName,
    }));
  }

  /* --- Resolving ------------------------------------------------------ */

  /** Parse a block and resolve its entries to files (link, vault path or whole folder). */
  resolve(source: string, sourcePath: string): Playlist {
    const parsed = parsePlaylist(source);
    const exts = this.plugin.library.extensions();
    const name = parsed.name || noteName(sourcePath) || T.playlistDefault;
    const groups = {} as Playlist['groups'];
    for (const g of GROUPS) {
      const items: PlaylistItem[] = [];
      for (const raw of parsed.groups[g].entries) {
        const files = this.resolveEntry(raw, sourcePath, exts);
        if (files.length) for (const file of files) items.push({ file });
        else items.push({ missing: raw });
      }
      groups[g] = { items, modes: parsed.groups[g].modes };
    }
    return { name, baseName: name, source, sourcePath, index: -1, line: -1, problems: parsed.problems, groups };
  }

  private resolveStored(lp: LoadedPlaylist): Playlist {
    const pl = this.resolve(lp.source, lp.sourcePath);
    pl.index = typeof lp.index === 'number' ? lp.index : -1;
    pl.baseName = lp.baseName || lp.name || pl.name;
    pl.name = lp.name || pl.name;
    return pl;
  }

  /** Files of an entry; empty if nothing was found. */
  private resolveEntry(raw: string, sourcePath: string, exts: Set<string>): TFile[] {
    const lib = this.plugin.library;
    const link = raw.match(/^!?\[\[([^\]]+)\]\]$/);
    if (link) {
      const target = link[1].split('|')[0].split('#')[0].trim();
      const f = this.plugin.app.metadataCache.getFirstLinkpathDest(target, sourcePath);
      return lib.isAudio(f, exts) ? [f] : [];
    }
    const path = normalizePath(raw.replace(/^["']|["']$/g, '').trim());
    const af = this.plugin.app.vault.getAbstractFileByPath(path);
    if (af instanceof TFile) return lib.isAudio(af, exts) ? [af] : [];
    if (af instanceof TFolder) return lib.filesBelow(af, exts);
    return [];
  }

  /**
   * All playlists of a note, in order. index = n-th block, line = line of the fence.
   * Equal names inside one note get a number: “Note (1)”, “Note (2)”.
   */
  playlistsInText(text: string, sourcePath: string): Playlist[] {
    const pls = extractPlaylists(text).map((b, i) => {
      const pl = this.resolve(b.source, sourcePath);
      pl.index = i;
      pl.line = b.line;
      return pl;
    });
    const count = new Map<string, number>();
    for (const pl of pls) count.set(pl.baseName, (count.get(pl.baseName) ?? 0) + 1);
    const seen = new Map<string, number>();
    for (const pl of pls) {
      if ((count.get(pl.baseName) ?? 0) < 2) continue;
      const n = (seen.get(pl.baseName) ?? 0) + 1;
      seen.set(pl.baseName, n);
      pl.name = `${pl.baseName} (${n})`;
    }
    return pls;
  }

  isLoaded(pl: Playlist | null): boolean {
    const lp = this.settings.loadedPlaylist;
    return !!lp && !!pl && pl.index >= 0 && lp.sourcePath === pl.sourcePath && lp.index === pl.index;
  }

  /** Category of the loaded playlist, only if it has entries. */
  group(g: Group): PlaylistGroup | null {
    const pl = this.loaded;
    return pl && pl.groups[g].items.length ? pl.groups[g] : null;
  }

  /* --- Loading -------------------------------------------------------- */

  private resolveLoaded(): void {
    const lp = this.settings.loadedPlaylist;
    this.loaded = lp ? this.resolveStored(lp) : null;
    this.plugin.refreshViews();
    this.updateCards();
  }

  /** Load a playlist (from playlistsInText or the loaded one). */
  load(pl: Playlist): void {
    const fresh = this.resolve(pl.source, pl.sourcePath);
    fresh.index = pl.index;
    fresh.line = pl.line;
    fresh.name = pl.name;
    fresh.baseName = pl.baseName || pl.name;
    const s = this.settings;
    s.loadedPlaylist = {
      sourcePath: fresh.sourcePath, index: fresh.index, name: fresh.name, baseName: fresh.baseName, source: fresh.source,
    };
    this.loaded = fresh;
    for (const g of GROUPS) {
      const grp = fresh.groups[g];
      if (grp.items.length) s.sourceMode[g] = 'playlist';
      if (s.simpleMode) continue; // simple mode: fixed switches
      for (const [k, v] of Object.entries(grp.modes) as [ModeKey, boolean][]) {
        if (s.modes[g][k] !== v) this.plugin.setMode(g, k, v);
      }
    }
    this.plugin.saveSoon();
    this.plugin.refreshViews();
    this.updateCards();
    void this.plugin.activateView();
  }

  unload(): void {
    const s = this.settings;
    s.loadedPlaylist = null;
    this.loaded = null;
    for (const g of GROUPS) s.sourceMode[g] = 'folder';
    this.plugin.saveSoon();
    this.plugin.refreshViews();
    this.updateCards();
  }

  /* --- Following the notes -------------------------------------------- */

  private async scanNote(file: TFile | null): Promise<void> {
    this.notePath = file && file.extension === 'md' ? file.path : null;
    let found: Playlist[] = [];
    if (file && this.notePath) {
      const text = await this.plugin.app.vault.cachedRead(file);
      if (this.notePath !== file.path) return; // another note was opened meanwhile
      found = this.playlistsInText(text, file.path);
    }
    this.notePlaylists = found;
    this.plugin.forEachView((v) => v.renderPlaylistBar());
  }

  /**
   * The loaded playlist follows edits of its note:
   * 1. unchanged content (block only moved): the nearest block with identical text,
   * 2. otherwise the same position if the name still fits,
   * 3. otherwise the only block with that name.
   * If the block was deleted, the last known content stays loaded.
   */
  private syncLoaded(text: string, path: string): void {
    const lp = this.settings.loadedPlaylist;
    if (!lp || lp.sourcePath !== path) return;
    const pls = this.playlistsInText(text, path);
    const base = lp.baseName || lp.name;
    const nearest = (list: Playlist[]) =>
      list.reduce((a, b) => (Math.abs(b.index - lp.index) < Math.abs(a.index - lp.index) ? b : a));

    let match: Playlist | null = null;
    const sameSource = pls.filter((pl) => pl.source === lp.source);
    if (sameSource.length) match = nearest(sameSource);
    if (!match) {
      match = pls[lp.index] ?? null;
      if (!match || match.baseName !== base) {
        const same = pls.filter((pl) => pl.baseName === base);
        if (same.length === 1) match = same[0];
      }
    }
    if (!match) return;
    if (match.source !== lp.source || match.index !== lp.index || match.name !== lp.name || match.baseName !== lp.baseName) {
      this.settings.loadedPlaylist = {
        sourcePath: lp.sourcePath, index: match.index, name: match.name, baseName: match.baseName, source: match.source,
      };
      this.plugin.saveSoon();
      this.resolveLoaded();
    }
  }

  private async syncLoadedFromNote(): Promise<void> {
    const lp = this.settings.loadedPlaylist;
    if (!lp) return;
    const f = this.plugin.app.vault.getAbstractFileByPath(lp.sourcePath);
    if (f instanceof TFile) this.syncLoaded(await this.plugin.app.vault.read(f), f.path);
  }

  private async onNoteModified(file: TAbstractFile): Promise<void> {
    if (!(file instanceof TFile) || file.extension !== 'md') return;
    if (file.path === this.notePath) void this.scanNote(file);
    const lp = this.settings.loadedPlaylist;
    const cards = [...this.cards].filter((c) => c.sourcePath === file.path);
    if (!cards.length && !(lp && lp.sourcePath === file.path)) return;
    const text = await this.plugin.app.vault.read(file);
    this.syncLoaded(text, file.path);
    // blocks may have moved: cards re-determine their position and name
    for (const c of cards) c.fill(text);
    this.updateCards();
  }

  private onRename(file: TAbstractFile, oldPath: string): void {
    const lp = this.settings.loadedPlaylist;
    if (lp && lp.sourcePath === oldPath) {
      lp.sourcePath = file.path;
      this.plugin.saveSoon();
      this.resolveLoaded();
    }
    for (const c of this.cards) if (c.sourcePath === oldPath) c.sourcePath = file.path;
    if (this.notePath === oldPath && file instanceof TFile) void this.scanNote(file);
  }

  /* --- Code block cards ----------------------------------------------- */

  /** Update the Load buttons of all visible cards. */
  updateCards(): void {
    for (const c of this.cards) c.refresh();
  }

  /** Redraw all cards from their last known note text (e.g. after switching the simple mode). */
  redrawCards(): void {
    for (const c of this.cards) if (c.text !== null) c.fill(c.text);
  }

  /** The code block in the note: card with name, Load button and the entries per category. */
  private renderBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
    const card = el.createDiv('ad-pl-card');
    const entry: CardEntry = {
      sourcePath: ctx.sourcePath,
      pl: null,
      btn: null,
      text: null,
      refresh: () => {
        if (!entry.btn) return;
        const loaded = this.isLoaded(entry.pl);
        entry.btn.setText(loaded ? T.reloadPlaylist : T.loadPlaylist);
        entry.btn.toggleClass('mod-cta', !loaded);
        card.toggleClass('is-loaded', loaded);
      },
      // Determine which block of the note this is (position), then draw
      fill: (text) => {
        entry.text = text;
        const pls = this.playlistsInText(text, entry.sourcePath);
        const info = ctx.getSectionInfo(el);
        let i = info ? pls.findIndex((pl) => pl.line === info.lineStart) : -1;
        if (i < 0) i = pls.findIndex((pl) => pl.source.trimEnd() === source.trimEnd());
        entry.pl = i >= 0 ? pls[i] : this.resolve(source, entry.sourcePath);
        this.drawCard(card, entry.pl, entry);
        entry.refresh();
      },
    };

    const info = ctx.getSectionInfo(el);
    if (info) {
      entry.fill(info.text);
    } else {
      const f = this.plugin.app.vault.getAbstractFileByPath(ctx.sourcePath);
      if (f instanceof TFile) void this.plugin.app.vault.cachedRead(f).then((text) => entry.fill(text));
      else entry.fill('```' + PLAYLIST_LANG + '\n' + source + '```');
    }

    this.cards.add(entry);
    const child = new MarkdownRenderChild(card);
    child.register(() => this.cards.delete(entry));
    ctx.addChild(child);
  }

  private drawCard(card: HTMLElement, pl: Playlist, entry: CardEntry): void {
    card.empty();
    const head = card.createDiv('ad-pl-head');
    setIcon(head.createSpan('ad-pl-head-icon'), 'list-music');
    head.createSpan({ cls: 'ad-pl-head-name', text: pl.name });
    const btn = head.createEl('button', { text: T.loadPlaylist });
    btn.onclick = () => {
      if (entry.pl) this.load(entry.pl);
    };
    entry.btn = btn;

    let any = false;
    for (const g of GROUPS) {
      const grp = pl.groups[g];
      if (!grp.items.length) continue;
      any = true;
      const row = card.createDiv('ad-pl-cat');
      row.dataset.group = g;
      const lab = row.createDiv('ad-pl-cat-label');
      setIcon(lab.createSpan('ad-group-icon'), ICON[g]);
      lab.createSpan({ text: LABEL[g] });
      const modes = Object.entries(grp.modes) as [ModeKey, boolean][];
      if (modes.length && !this.settings.simpleMode) { // simple mode: switches of playlists are ignored
        lab.createSpan({
          cls: 'ad-pl-modes',
          text: modes.map(([k, v]) => (v ? '' : '!') + T.modes[k][0]).join(', '),
        });
      }
      const list = row.createDiv('ad-pl-entries');
      for (const it of grp.items) {
        if (!it.file) {
          list.createSpan({ cls: 'ad-pl-entry is-missing', text: it.missing, attr: { 'aria-label': T.notFound(it.missing) } });
          continue;
        }
        const file = it.file;
        const e = list.createSpan({ cls: 'ad-pl-entry', text: displayName(file), attr: { 'aria-label': file.path + '\n' + T.entryTip } });
        e.onclick = () => this.plugin.trigger(g, file, false);
      }
    }
    if (!any) card.createDiv({ cls: 'ad-empty', text: T.emptyPlaylist });
    for (const pr of pl.problems) card.createDiv({ cls: 'ad-pl-problem', text: T.unknownLine(pr) });
  }
}
