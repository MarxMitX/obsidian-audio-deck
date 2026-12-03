import { ItemView, Notice, setIcon, type TFile, type WorkspaceLeaf } from 'obsidian';
import { ALL, GROUPS, ICON, LABEL, MODE_KEYS, PLUGIN_ICON, ROOT, VIEW_TYPE } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import type { AudioDeckSettings, Group, ModeKey, SourceMode } from './types';
import { clamp01, displayName, fmtTime, noteName, percent } from './utils';
import type { Sound } from './sound';

/** Speaker button with its state. */
interface MuteButton {
  b: HTMLButtonElement;
  icon: string;
  isMuted: () => boolean;
  state: boolean | null;
}

/** UI of one element in an active list. */
interface SoundUi {
  sound: Sound;
  t: HTMLElement;
  name: HTMLElement;
  pp: HTMLButtonElement;
  fill: HTMLElement;
  time: HTMLElement;
  mute: MuteButton;
  /** position (0..1) while the seek bar is dragged */
  dragFrac: number | null;
  lastPaused: boolean | null;
}

type Switches = Partial<Record<ModeKey, HTMLButtonElement>>;

/** One of the three categories in the panel. */
interface Section {
  el: HTMLElement;
  g: Group;
  mode: SourceMode;
  controls: HTMLElement | null;
  tiles: HTMLElement | null;
  /** path -> selection tiles (a file can appear twice in a playlist) */
  tileMap: Map<string, HTMLElement[]>;
  active: HTMLElement;
  empty: HTMLElement;
  soundUi: Map<number, SoundUi>;
  switches: Switches;
  badge: HTMLElement;
  mute: MuteButton | null;
}

/** The sidebar panel. */
export class AudioDeckView extends ItemView {
  private sections: Partial<Record<Group, Section>> = {};
  private masterMute: MuteButton | null = null;
  private plBar: HTMLElement | null = null;
  /** observes containers whose names must be shortened again when their width changes */
  private ro: ResizeObserver | null = null;
  private widths = new WeakMap<Element, number>();
  private lastPad: number | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: AudioDeckPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.plugin.manifest.name;
  }

  getIcon(): string {
    return PLUGIN_ICON;
  }

  private get settings(): AudioDeckSettings {
    return this.plugin.settings;
  }

  async onOpen(): Promise<void> {
    this.ro = new ResizeObserver((entries) => {
      const todo: Element[] = [];
      for (const e of entries) {
        const w = Math.round(e.contentRect.width);
        if (this.widths.get(e.target) === w) continue;
        this.widths.set(e.target, w);
        todo.push(e.target);
      }
      if (todo.length) window.requestAnimationFrame(() => todo.forEach((el) => this.fitAll(el)));
    });
    this.register(() => this.ro?.disconnect());

    // Keep clear of Obsidian's status bar (fixed at the bottom right, may cover the sidebar)
    const sbRo = new ResizeObserver(() => this.updateBottomSpace());
    sbRo.observe(this.contentEl);
    const sb = document.body.querySelector('.status-bar');
    if (sb) sbRo.observe(sb);
    this.register(() => sbRo.disconnect());
    this.registerEvent(this.app.workspace.on('layout-change', () => this.updateBottomSpace()));
    this.registerEvent(this.app.workspace.on('css-change', () => this.updateBottomSpace()));
    this.registerDomEvent(window, 'resize', () => this.updateBottomSpace());

    this.render();
    this.register(this.plugin.engine.on(() => this.updateActive()));
    this.registerInterval(window.setInterval(() => this.updateProgress(), 250));
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  /* --- Layout --------------------------------------------------------- */

  /** Bottom padding = part of the panel covered by the status bar + extra space from the settings. */
  updateBottomSpace(): void {
    const s = this.settings;
    const c = this.contentEl.getBoundingClientRect();
    let covered = 0;
    const sb = s.avoidStatusBar ? document.body.querySelector('.status-bar') : null;
    if (sb && c.height > 0) {
      const r = sb.getBoundingClientRect();
      const visible = r.width > 0 && r.height > 0 && getComputedStyle(sb).visibility !== 'hidden';
      const overlaps = r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top;
      if (visible && overlaps) covered = Math.ceil(c.bottom - r.top);
    }
    const pad = 6 + covered + (Number(s.bottomSpace) || 0);
    if (this.lastPad === pad) return;
    this.lastPad = pad;
    this.contentEl.setCssProps({ '--ad-bottom-space': `${pad}px` });
  }

  /** Builds the whole panel. */
  render(): void {
    const s = this.settings;
    const root = this.contentEl;
    this.ro?.disconnect();
    this.widths = new WeakMap();
    root.empty();
    root.addClass('audio-deck');
    root.toggleClass('is-simple', s.simpleMode);
    root.setCssProps({ '--ad-tile-min': `${s.tileMinWidth}px` });

    this.masterMute = null;
    if (!s.simpleMode) this.renderMasterRow(root);

    this.lastPad = null;
    this.updateBottomSpace();

    this.plBar = s.simpleMode ? null : root.createDiv('ad-plbar');
    this.renderPlaylistBar();

    this.sections = {};
    for (const g of GROUPS) {
      const el = root.createDiv('ad-group');
      el.dataset.group = g;
      this.sections[g] = this.renderGroup(el, g);
    }
    this.updateActive();
  }

  private renderMasterRow(root: HTMLElement): void {
    const s = this.settings;
    const p = this.plugin;
    const row = root.createDiv('ad-master');
    this.masterMute = this.makeMuteButton(row, 'volume-2', () => s.masterMuted, () => {
      s.masterMuted = !s.masterMuted;
      p.volumeChanged();
    });
    this.makeSlider(row, s.masterVolume, (volume) => {
      s.masterVolume = volume;
      p.volumeChanged(false);
    }, T.masterVolume);
    this.makeIconButton(row, 'square', T.stopAllTip, () => p.stopAll());
    this.makeIconButton(row, 'trash-2', T.clearAll, () => p.clearAll());
  }

  /** Re-render one category without touching the others. */
  private rerenderGroup(g: Group): void {
    const old = this.sections[g];
    if (!old) return;
    const el = createDiv('ad-group');
    el.dataset.group = g;
    old.el.replaceWith(el);
    this.sections[g] = this.renderGroup(el, g);
    this.updateActive();
  }

  /** A category: header, selection (dropdown or playlist + tiles), switches and active list. */
  private renderGroup(el: HTMLElement, g: Group): Section {
    const { badge, mute } = this.renderGroupHeader(el, g);
    const { mode, controls, tiles } = this.renderSelection(el, g, () => this.renderTiles(sec));
    const switches = this.renderSwitches(el, g);
    const active = el.createDiv('ad-active');
    const empty = active.createDiv({ cls: 'ad-empty', text: T.nothingActive });

    const sec: Section = {
      el, g, mode, controls, tiles, tileMap: new Map(),
      active, empty, soundUi: new Map(), switches, badge, mute,
    };
    this.renderTiles(sec);
    if (controls) this.fitAll(controls);
    if (this.ro) {
      if (tiles) this.ro.observe(tiles);
      if (controls) this.ro.observe(controls);
      this.ro.observe(active);
    }
    return sec;
  }

  /** Name, number of elements and (not in simple mode) volume, stop and remove all. */
  private renderGroupHeader(el: HTMLElement, g: Group): { badge: HTMLElement; mute: MuteButton | null } {
    const s = this.settings;
    const p = this.plugin;
    const title = el.createDiv('ad-group-title');
    setIcon(title.createSpan('ad-group-icon'), ICON[g]);
    title.createSpan({ cls: 'ad-group-name', text: LABEL[g] });
    const badge = title.createSpan('ad-badge');
    if (s.simpleMode) return { badge, mute: null };

    const mute = this.makeMuteButton(title, 'volume-2', () => s.groupMuted[g], () => {
      s.groupMuted[g] = !s.groupMuted[g];
      p.volumeChanged();
    });
    this.makeSlider(title, s.groupVolume[g], (volume) => {
      s.groupVolume[g] = volume;
      p.volumeChanged(false);
    }, T.volumeOf(LABEL[g]));
    this.makeIconButton(title, 'square', T.stopGroup(LABEL[g]), () => p.stopGroup(g));
    this.makeIconButton(title, 'trash-2', T.clearGroup(LABEL[g]), () => p.clearGroup(g));
    return { badge, mute };
  }

  /**
   * Controls row (switch playlist/folders, playlist name or folder dropdown, filter) and the tiles container.
   * `refreshTiles` re-renders the tiles after a selection or filter change.
   */
  private renderSelection(el: HTMLElement, g: Group, refreshTiles: () => void):
    { mode: SourceMode; controls: HTMLElement | null; tiles: HTMLElement | null } {
    const s = this.settings;
    const p = this.plugin;
    const idx = p.library.get(g);
    const hasPlaylist = !!p.playlists.group(g);
    const hasFolders = p.library.hasFolders(g);
    const mode: SourceMode = p.showsPlaylist(g) ? 'playlist' : 'folder';

    if (!hasPlaylist && !hasFolders) {
      el.createDiv({ cls: 'ad-empty ad-tiles', text: idx.root === null ? T.noRoot : T.noFiles(idx.root) });
      return { mode, controls: null, tiles: null };
    }

    const controls = el.createDiv('ad-controls');
    if (hasPlaylist && hasFolders) {
      const toPlaylist = mode === 'folder';
      const sw = this.makeIconButton(controls, toPlaylist ? 'list-music' : 'folder',
        toPlaylist ? T.showPlaylist : T.showFolders, () => {
          s.sourceMode[g] = toPlaylist ? 'playlist' : 'folder';
          p.saveSoon();
          this.rerenderGroup(g);
        });
      sw.addClass('ad-source-switch');
    }

    const loaded = p.playlists.loaded;
    if (mode === 'playlist' && loaded) {
      const lbl = controls.createDiv({ cls: 'ad-pl-label', attr: { title: `${loaded.name}\n${loaded.sourcePath}` } });
      setIcon(lbl.createSpan('ad-pl-label-icon'), 'list-music');
      lbl.createSpan({ cls: 'ad-pl-label-name ad-fit', text: loaded.name }).dataset.full = loaded.name;
      const x = lbl.createSpan({ cls: 'ad-pl-label-x', attr: { 'aria-label': T.unloadPlaylist } });
      setIcon(x, 'x');
      x.onclick = () => p.playlists.unload();
    } else {
      const select = controls.createEl('select', { cls: 'dropdown ad-folder' });
      select.createEl('option', { value: ALL, text: T.all });
      for (const k of idx.keys) {
        const count = idx.folders.get(k)?.length ?? 0;
        select.createEl('option', { value: k, text: `${k === ROOT ? T.rootFolder : k}  ·  ${count}` });
      }
      select.value = p.library.selectedKey(g);
      select.onchange = () => {
        s.selectedFolder[g] = select.value;
        p.saveSoon();
        refreshTiles();
      };
    }

    if (!s.simpleMode) {
      const filter = controls.createEl('input', { type: 'search', cls: 'ad-filter', placeholder: T.filter });
      filter.value = p.filters[g];
      filter.oninput = () => {
        p.filters[g] = filter.value;
        refreshTiles();
      };
    }
    return { mode, controls, tiles: el.createDiv('ad-tiles') };
  }

  /** Header of the active list with the switches (not in simple mode). */
  private renderSwitches(el: HTMLElement, g: Group): Switches {
    const s = this.settings;
    const p = this.plugin;
    const switches: Switches = {};
    const head = el.createDiv('ad-active-head');
    head.createSpan({ cls: 'ad-active-label', text: T.active });
    if (s.simpleMode) return switches;

    const row = head.createDiv('ad-pills');
    for (const key of MODE_KEYS) {
      const [label, desc] = T.modes[key];
      const b = row.createEl('button', { cls: 'ad-pill', text: label, attr: { 'aria-label': desc } });
      b.onclick = () => {
        const lock = p.lockReason(g, key);
        if (lock) new Notice(lock);
        else p.setMode(g, key, !s.modes[g][key]);
      };
      switches[key] = b;
    }
    return switches;
  }

  /* --- Selection tiles ------------------------------------------------- */

  private tileTooltip(g: Group, f: TFile, rel: string): string {
    const m = this.plugin.mode(g);
    if (this.plugin.engine.find(g, f.path) && !m.removeOnEnd) return `${rel}\n${T.hintToggle}`;
    const click = m.startOnAdd ? T.hintAddPlay : T.hintAddPaused;
    const middle = m.startOnAdd ? T.hintAddPaused : T.hintAddPlay;
    return `${rel}\n${T.tileHint(click, middle)}`;
  }

  private renderTiles(sec: Section): void {
    const { g, tiles } = sec;
    if (!tiles) return;
    const p = this.plugin;
    const items = p.visibleItems(g);

    tiles.empty();
    sec.tileMap = new Map();
    for (const it of items) {
      const t = tiles.createDiv('ad-tile');
      if (!it.file) {
        const label = it.missing.replace(/^!?\[\[|\]\]$/g, '');
        t.addClass('is-missing');
        t.setAttr('title', T.notFound(it.missing));
        t.createSpan({ cls: 'ad-tile-name ad-fit', text: label }).dataset.full = label;
        continue;
      }
      const { file, rel } = it;
      const name = displayName(file);
      t.createSpan({ cls: 'ad-tile-name ad-fit', text: name }).dataset.full = name;
      t.addEventListener('mouseenter', () => t.setAttr('title', this.tileTooltip(g, file, rel)));
      t.addEventListener('click', () => p.trigger(g, file, false));
      // Middle-click: no autoscroll, opposite start behaviour instead
      t.addEventListener('mousedown', (ev) => {
        if (ev.button === 1) ev.preventDefault();
      });
      t.addEventListener('auxclick', (ev) => {
        if (ev.button !== 1) return;
        ev.preventDefault();
        p.trigger(g, file, true);
      });
      const list = sec.tileMap.get(file.path) ?? [];
      list.push(t);
      sec.tileMap.set(file.path, list);
    }
    if (!items.length) tiles.createDiv({ cls: 'ad-empty', text: T.noMatches });
    this.fitAll(tiles);
    this.updateTileStates(sec);
  }

  private updateTileStates(sec: Section): void {
    const sounds = this.plugin.engine.active(sec.g);
    const playing = new Set(sounds.filter((sound) => !sound.paused).map((sound) => sound.path));
    const listed = new Set(sounds.map((sound) => sound.path));
    for (const [path, tiles] of sec.tileMap) {
      for (const t of tiles) {
        t.toggleClass('is-active', playing.has(path));
        t.toggleClass('is-paused', !playing.has(path) && listed.has(path));
      }
    }
  }

  /* --- Playlist bar ---------------------------------------------------- */

  /** Chips: loaded playlist (with ✕) and the playlists of the open note. */
  renderPlaylistBar(): void {
    const bar = this.plBar;
    if (!bar) return;
    bar.empty();
    const pls = this.plugin.playlists;
    const loaded = pls.loaded;
    if (loaded) {
      // name of the note only if a playlist of the open note has the same name
      const clash = loaded.sourcePath !== pls.notePath && pls.notePlaylists.some((np) => np.name === loaded.name);
      const label = clash ? `${loaded.name} · ${noteName(loaded.sourcePath)}` : loaded.name;
      const c = bar.createDiv({ cls: 'ad-chip is-loaded', attr: { 'aria-label': T.loadedChipTip, title: loaded.sourcePath } });
      setIcon(c.createSpan('ad-chip-icon'), 'list-music');
      c.createSpan({ cls: 'ad-chip-name', text: label });
      c.onclick = () => pls.load(loaded);
      const x = c.createSpan({ cls: 'ad-chip-x', attr: { 'aria-label': T.unloadPlaylist } });
      setIcon(x, 'x');
      x.onclick = (ev) => {
        ev.stopPropagation();
        pls.unload();
      };
    }
    for (const np of pls.notePlaylists) {
      if (pls.isLoaded(np)) continue;
      const c = bar.createDiv({ cls: 'ad-chip is-suggested', attr: { 'aria-label': T.noteChipTip(noteName(np.sourcePath)) } });
      setIcon(c.createSpan('ad-chip-icon'), 'play');
      c.createSpan({ cls: 'ad-chip-name', text: np.name });
      c.onclick = () => pls.load(np);
    }
    bar.toggle(bar.childElementCount > 0);
  }

  /* --- Active lists ---------------------------------------------------- */

  private createActiveTile(sec: Section, sound: Sound): SoundUi {
    const p = this.plugin;
    const t = sec.active.createDiv('ad-active-tile');

    // Name, play/pause, remove
    const top = t.createDiv('ad-at-top');
    const name = top.createDiv({ cls: 'ad-at-name ad-fit', text: sound.name, attr: { title: sound.path } });
    name.dataset.full = sound.name;
    const pp = this.makeIconButton(top, 'pause', T.pause, () => p.togglePause(sound));
    this.makeIconButton(top, 'x', T.remove, () => p.removeSound(sound));

    // Progress bar, also used for seeking (click or drag)
    const track = t.createDiv({ cls: 'ad-track', attr: { 'aria-label': T.seekHint } });
    const fill = track.createDiv('ad-track-fill');
    const time = track.createDiv('ad-track-time');

    // Volume of this sound
    const vol = t.createDiv('ad-at-vol');
    const mute = this.makeMuteButton(vol, 'volume-1', () => !!this.settings.soundMuted[sound.path], () => {
      p.toggleSoundMute(sound.path);
    });
    const volume = p.getSoundVolume(sound.path);
    this.makeSlider(vol, volume, (val) => {
      p.setSoundVolume(sound.path, val);
      pct.setText(percent(val));
    }, T.volume);
    const pct = vol.createSpan({ cls: 'ad-vol-pct', text: percent(volume) });

    const ui: SoundUi = { sound, t, name, pp, fill, time, mute, dragFrac: null, lastPaused: null };
    this.attachSeeking(track, ui);
    return ui;
  }

  /** Click or drag on the progress bar: shows the position while dragging, seeks on release. */
  private attachSeeking(track: HTMLElement, ui: SoundUi): void {
    const fracAt = (ev: PointerEvent) => {
      const r = track.getBoundingClientRect();
      return clamp01((ev.clientX - r.left) / r.width);
    };
    const end = (ev: PointerEvent, commit: boolean) => {
      if (ui.dragFrac === null) return;
      if (commit) ui.sound.seek(fracAt(ev));
      ui.dragFrac = null;
      track.removeClass('is-dragging');
      if (track.hasPointerCapture(ev.pointerId)) track.releasePointerCapture(ev.pointerId);
      this.updateProgress();
    };
    track.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      track.setPointerCapture(ev.pointerId);
      ui.dragFrac = fracAt(ev);
      track.addClass('is-dragging');
      this.updateProgress();
    });
    track.addEventListener('pointermove', (ev) => {
      if (ui.dragFrac === null) return;
      ui.dragFrac = fracAt(ev);
      this.updateProgress();
    });
    track.addEventListener('pointerup', (ev) => end(ev, true));
    track.addEventListener('pointercancel', (ev) => end(ev, false));
  }

  /** Syncs the panel with the engine (only differences, so sliders and drags in progress keep working). */
  private updateActive(): void {
    const p = this.plugin;
    this.refreshMute(this.masterMute);
    for (const g of GROUPS) {
      const sec = this.sections[g];
      if (!sec) continue;
      const sounds = p.engine.active(g);
      sec.badge.setText(sounds.length ? String(sounds.length) : '');
      sec.empty.toggle(!sounds.length);
      sec.active.toggleClass('has-items', sounds.length > 0);
      this.refreshMute(sec.mute);

      const ids = new Set(sounds.map((sound) => sound.id));
      for (const [id, ui] of sec.soundUi) {
        if (ids.has(id)) continue;
        ui.t.remove();
        sec.soundUi.delete(id);
      }
      for (const sound of sounds) {
        let ui = sec.soundUi.get(sound.id);
        if (!ui) {
          ui = this.createActiveTile(sec, sound);
          sec.soundUi.set(sound.id, ui);
          this.fitName(ui.name);
        }
        ui.t.toggleClass('is-paused', sound.paused);
        ui.t.toggleClass('is-loading', sound.loading);
        this.refreshMute(ui.mute);
        if (ui.lastPaused !== sound.paused) {
          ui.lastPaused = sound.paused;
          setIcon(ui.pp, sound.paused ? 'play' : 'pause');
          ui.pp.setAttr('aria-label', sound.paused ? T.play : T.pause);
        }
      }

      this.updateSwitches(sec);
      this.updateTileStates(sec);
    }
    this.updateProgress();
  }

  private updateSwitches(sec: Section): void {
    const m = this.settings.modes[sec.g];
    for (const key of MODE_KEYS) {
      const b = sec.switches[key];
      if (!b) continue;
      b.toggleClass('is-on', m[key]);
      b.toggleClass('is-disabled', !!this.plugin.lockReason(sec.g, key));
    }
  }

  /** Progress bars and times (called regularly). */
  private updateProgress(): void {
    for (const g of GROUPS) {
      const sec = this.sections[g];
      if (!sec) continue;
      for (const ui of sec.soundUi.values()) {
        const { sound } = ui;
        const d = sound.duration;
        const pos = ui.dragFrac !== null && isFinite(d) ? ui.dragFrac * d : sound.position;
        const frac = isFinite(d) && d > 0 ? Math.min(1, pos / d) : 0;
        ui.fill.setCssProps({ '--ad-progress': `${(frac * 100).toFixed(2)}%` });
        ui.time.setText(sound.loading ? T.loading : `${fmtTime(pos)} / ${fmtTime(d)}`);
      }
    }
  }

  /* --- Controls ------------------------------------------------------- */

  private makeIconButton(parent: HTMLElement, icon: string, label: string, onClick: () => void): HTMLButtonElement {
    const b = parent.createEl('button', { cls: 'clickable-icon ad-btn', attr: { 'aria-label': label } });
    setIcon(b, icon);
    b.onclick = onClick;
    return b;
  }

  /** Speaker button: click toggles mute; the slider value is kept. */
  private makeMuteButton(parent: HTMLElement, icon: string, isMuted: () => boolean, toggle: () => void): MuteButton {
    const b = parent.createEl('button', { cls: 'clickable-icon ad-btn ad-mute' });
    b.onclick = toggle;
    const mb: MuteButton = { b, icon, isMuted, state: null };
    this.refreshMute(mb);
    return mb;
  }

  private refreshMute(mb: MuteButton | null): void {
    if (!mb) return;
    const muted = mb.isMuted();
    if (mb.state === muted) return;
    mb.state = muted;
    setIcon(mb.b, muted ? 'volume-x' : mb.icon);
    mb.b.setAttr('aria-label', muted ? T.unmute : T.mute);
    mb.b.toggleClass('is-muted', muted);
    mb.b.parentElement?.toggleClass('is-muted', muted);
  }

  /** Volume slider 0..1; double-click resets it to 100 %. */
  private makeSlider(parent: HTMLElement, value: number, onInput: (volume: number) => void, label: string): HTMLInputElement {
    const r = parent.createEl('input', { type: 'range', cls: 'slider ad-slider' });
    r.min = '0';
    r.max = '1';
    r.step = '0.01';
    r.value = String(value);
    const setLabel = () => r.setAttr('aria-label', `${label}: ${percent(parseFloat(r.value))}`);
    setLabel();
    r.addEventListener('input', () => {
      onInput(parseFloat(r.value));
      setLabel();
    });
    r.addEventListener('dblclick', () => {
      r.value = '1';
      r.dispatchEvent(new Event('input'));
    });
    return r;
  }

  /* --- Shorten names at the front (“…Forest - Night”) ---------------- */

  private overflows(el: HTMLElement): boolean {
    return el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  }

  private fitName(el: HTMLElement): void {
    const full = el.dataset.full;
    if (full === undefined || !el.clientWidth) return; // not laid out yet; the observer comes back
    el.textContent = full;
    if (this.overflows(el)) this.shorten(el, full);
  }

  /** Binary search: smallest number of characters to cut from the front so the text fits. */
  private shorten(el: HTMLElement, full: string): void {
    let lo = 1;
    let hi = full.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      el.textContent = '…' + full.slice(mid).trimStart();
      if (this.overflows(el)) lo = mid + 1;
      else hi = mid;
    }
    el.textContent = '…' + full.slice(lo).trimStart();
  }

  /** Shortens all `.ad-fit` elements in a container. */
  private fitAll(container: Element): void {
    if (!container.clientWidth) return;
    const els = Array.from(container.querySelectorAll<HTMLElement>('.ad-fit'));
    // write all, then read all (one layout pass), then only fix the long ones
    for (const el of els) el.textContent = el.dataset.full ?? '';
    const long = els.filter((el) => this.overflows(el));
    for (const el of long) this.shorten(el, el.dataset.full ?? '');
  }
}
