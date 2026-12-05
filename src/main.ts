import { debounce, Plugin, type TAbstractFile, TFile, TFolder, type WorkspaceLeaf } from 'obsidian';
import { DEFAULT_MODES, defaultSettings, GROUPS, LABEL, PLUGIN_ICON, VIEW_TYPE } from './constants';
import { SoundButtons } from './buttons';
import { AudioEngine } from './engine';
import { T } from './i18n';
import { Library } from './library';
import { PlaylistManager } from './playlists';
import { AudioDeckSettingTab } from './settings-tab';
import type { AudioDeckSettings, Group, ListItem, ModeKey, Modes, PerGroup } from './types';
import { AudioDeckView } from './view';
import type { Sound } from './sound';

export default class AudioDeckPlugin extends Plugin {
  settings!: AudioDeckSettings;
  engine!: AudioEngine;
  library!: Library;
  playlists!: PlaylistManager;
  buttons!: SoundButtons;
  /** filter texts of the panel (not saved) */
  readonly filters: PerGroup<string> = { music: '', ambiance: '', sfx: '' };

  readonly saveSoon = debounce(() => void this.saveData(this.settings), 800, true);
  private readonly refreshViewsSoon = debounce(() => this.refreshViews(), 600, true);

  async onload(): Promise<void> {
    await this.loadSettings();
    this.engine = new AudioEngine(this);
    this.library = new Library(this);
    this.playlists = new PlaylistManager(this);
    this.buttons = new SoundButtons(this);

    this.registerView(VIEW_TYPE, (leaf) => new AudioDeckView(leaf, this));
    this.addRibbonIcon(PLUGIN_ICON, T.openDeck, () => void this.activateView());
    this.addSettingTab(new AudioDeckSettingTab(this.app, this));
    this.registerCommands();
    this.playlists.register();
    this.buttons.register();

    this.app.workspace.onLayoutReady(() => {
      const changed = (f: TAbstractFile) => {
        if (f instanceof TFile || f instanceof TFolder) this.invalidateIndex();
      };
      this.registerEvent(this.app.vault.on('create', changed));
      this.registerEvent(this.app.vault.on('delete', changed));
      this.registerEvent(this.app.vault.on('rename', (f, oldPath) => {
        this.moveSoundSettings(oldPath, f.path);
        changed(f);
      }));
      this.playlists.onLayoutReady();
      // notes rendered before the vault was ready resolve their buttons again
      this.buttons.refresh();
      this.buttons.adoptStale();
    });
  }

  onunload(): void {
    // settings changed just before (e.g. a volume slider) are saved now, not lost with the pending timer
    this.saveSoon.run();
    this.engine.destroy();
  }

  private registerCommands(): void {
    this.addCommand({ id: 'open', name: T.openPanel, callback: () => void this.activateView() });
    this.addCommand({ id: 'stop-all', name: T.stopAll, callback: () => this.stopAll() });
    this.addCommand({ id: 'clear-all', name: T.clearAll, callback: () => this.clearAll() });
    this.addCommand({ id: 'unload-playlist', name: T.unloadPlaylist, callback: () => this.playlists.unload() });
    for (const g of GROUPS) {
      this.addCommand({ id: `stop-${g}`, name: T.cmdStopGroup(LABEL[g]), callback: () => this.stopGroup(g) });
      this.addCommand({ id: `clear-${g}`, name: T.cmdClearGroup(LABEL[g]), callback: () => this.clearGroup(g) });
    }
  }

  /**
   * Defaults, overwritten by the saved values; unknown (old) keys are dropped.
   * Every setting is listed explicitly, so the compiler reports a new setting that is not loaded.
   */
  private async loadSettings(): Promise<void> {
    const data = ((await this.loadData()) ?? {}) as Partial<AudioDeckSettings>;
    const d = defaultSettings();
    const perGroup = <V>(def: PerGroup<V>, saved: Partial<PerGroup<V>> | undefined): PerGroup<V> =>
      ({ ...def, ...saved });
    const modes = {} as PerGroup<Modes>;
    for (const g of GROUPS) modes[g] = { ...d.modes[g], ...data.modes?.[g] };

    this.settings = {
      roots: perGroup(d.roots, data.roots),
      fadeMs: perGroup(d.fadeMs, data.fadeMs),
      modes,
      extensions: data.extensions ?? d.extensions,
      tileMinWidth: data.tileMinWidth ?? d.tileMinWidth,
      bufferMaxMB: data.bufferMaxMB ?? d.bufferMaxMB,
      simpleMode: data.simpleMode ?? d.simpleMode,
      avoidStatusBar: data.avoidStatusBar ?? d.avoidStatusBar,
      bottomSpace: data.bottomSpace ?? d.bottomSpace,
      masterVolume: data.masterVolume ?? d.masterVolume,
      groupVolume: perGroup(d.groupVolume, data.groupVolume),
      soundVolume: { ...data.soundVolume },
      masterMuted: data.masterMuted ?? d.masterMuted,
      groupMuted: perGroup(d.groupMuted, data.groupMuted),
      soundMuted: { ...data.soundMuted },
      selectedFolder: perGroup(d.selectedFolder, data.selectedFolder),
      sourceMode: perGroup(d.sourceMode, data.sourceMode),
      loadedPlaylist: data.loadedPlaylist ?? null,
    };
  }

  /* --- Views ---------------------------------------------------------- */

  async activateView(): Promise<void> {
    const ws = this.app.workspace;
    let leaf: WorkspaceLeaf | null = ws.getLeavesOfType(VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      leaf = ws.getRightLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await ws.revealLeaf(leaf);
  }

  forEachView(fn: (view: AudioDeckView) => void): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof AudioDeckView) fn(leaf.view);
    }
  }

  refreshViews(): void {
    this.playlists.refreshIfDirty();
    this.buttons.refreshIfDirty();
    this.forEachView((view) => view.render());
  }

  /** Files or settings changed: rebuild the folder index, the playlists and the buttons, then the views. */
  invalidateIndex(): void {
    this.library.invalidate();
    this.playlists.markDirty();
    this.buttons.markDirty();
    this.refreshViewsSoon();
  }

  /* --- Volume --------------------------------------------------------- */

  /**
   * Volume of a sound without fade: master × category × sound, 0 if muted.
   * Simple mode: master and category count as 100 % and not muted.
   */
  levelFor(group: Group, path: string): number {
    const s = this.settings;
    if (s.soundMuted[path]) return 0;
    const sound = this.getSoundVolume(path);
    if (s.simpleMode) return sound;
    if (s.masterMuted || s.groupMuted[group]) return 0;
    return s.masterVolume * s.groupVolume[group] * sound;
  }

  /** Volume or mute state changed: apply to all sounds, update the views (optional), save. */
  volumeChanged(updateViews = true): void {
    this.engine.applyAll();
    if (updateViews) this.engine.emit();
    this.saveSoon();
  }

  getSoundVolume(path: string): number {
    return this.settings.soundVolume[path] ?? 1;
  }

  setSoundVolume(path: string, volume: number): void {
    if (volume >= 0.995) delete this.settings.soundVolume[path];
    else this.settings.soundVolume[path] = Math.round(volume * 100) / 100;
    this.volumeChanged(false);
  }

  toggleSoundMute(path: string): void {
    if (this.settings.soundMuted[path]) delete this.settings.soundMuted[path];
    else this.settings.soundMuted[path] = true;
    this.volumeChanged();
  }

  /* --- Switches -------------------------------------------------------- */

  fade(g: Group): number {
    return this.settings.fadeMs[g] || 0;
  }

  /**
   * Effective switches: locked ones count as off.
   * Simple mode: the default switches.
   */
  mode(g: Group): Modes {
    const m = this.settings.simpleMode ? DEFAULT_MODES[g] : this.settings.modes[g];
    return {
      ...m,
      continuous: m.continuous && m.exclusive && !m.loop,
      removeOnEnd: m.removeOnEnd && !m.loop,
    };
  }

  /** Why a switch is locked (text), or null. */
  lockReason(g: Group, key: ModeKey): string | null {
    const m = this.settings.modes[g];
    if (key === 'continuous' && m.loop) return T.lockedByLoop(T.modes.continuous[0]);
    if (key === 'continuous' && !m.exclusive) return T.continuousNeedsExclusive;
    if (key === 'removeOnEnd' && m.loop) return T.lockedByLoop(T.modes.removeOnEnd[0]);
    return null;
  }

  /** Loop inside the file (gapless). */
  private fileLoop(g: Group): boolean {
    return this.mode(g).loop;
  }

  setMode(g: Group, key: ModeKey, value: boolean): void {
    this.settings.modes[g][key] = value;
    if (key === 'exclusive' && value) {
      // only the most recently started playing element keeps playing
      const playing = this.engine.active(g).filter((sound) => !sound.paused);
      for (const sound of playing.slice(0, -1)) void this.haltSound(sound, false);
    }
    this.applyLoops();
    this.saveSoon();
    this.engine.emit();
  }

  setSimpleMode(on: boolean): void {
    this.settings.simpleMode = on;
    this.applyLoops();
    this.engine.applyAll();
    this.saveSoon();
    this.refreshViews();
    this.playlists.redrawCards();
  }

  private applyLoops(): void {
    for (const g of GROUPS) {
      const loop = this.fileLoop(g);
      for (const sound of this.engine.active(g)) sound.setLoop(loop);
    }
  }

  /* --- Visible list ---------------------------------------------------- */

  /** Does the selection area of a category show the loaded playlist (instead of a folder)? */
  showsPlaylist(g: Group): boolean {
    if (!this.playlists.group(g)) return false;
    return this.settings.sourceMode[g] === 'playlist' || !this.library.hasFolders(g);
  }

  /**
   * The list currently shown in a category: the loaded playlist or the selected folder,
   * narrowed by the filter. The panel shows it as tiles; Continue picks the next file from it.
   */
  visibleItems(g: Group): ListItem[] {
    let items: ListItem[];
    if (this.showsPlaylist(g)) {
      items = (this.playlists.group(g)?.items ?? []).map((it): ListItem =>
        (it.file ? { file: it.file, rel: it.file.path } : { missing: it.missing }));
    } else {
      items = this.library.filesFor(g, this.library.selectedKey(g))
        .map((f) => ({ file: f, rel: this.library.relPath(g, f) }));
    }
    const q = this.settings.simpleMode ? '' : this.filters[g].trim().toLowerCase();
    if (q) items = items.filter((it) => (it.file ? it.rel : it.missing).toLowerCase().includes(q));
    return items;
  }

  /**
   * Next element for Continue: after `file` in the visible list, endless (after the last comes the first).
   * `index` is the position `file` was started from (Sound.listIndex): a file can be listed twice in a playlist.
   * Returns the file and its position (null if the list is empty and the next file of the folder is used).
   */
  private nextVisible(g: Group, file: TFile, index: number | null): { file: TFile; index: number | null } | null {
    const items = this.visibleItems(g);
    if (!items.some((it) => it.file)) {
      const sibling = this.library.nextSibling(file, true);
      return sibling ? { file: sibling, index: null } : null;
    }
    const pos = index !== null && items[index]?.file?.path === file.path
      ? index
      : items.findIndex((it) => it.file?.path === file.path); // -1 if not in the list (any more): start at the top
    for (let step = 1; step <= items.length; step++) {
      const i = (pos + step) % items.length;
      const next = items[i].file;
      if (next) return { file: next, index: i };
    }
    return null;
  }

  /* --- Playback --------------------------------------------------------- */

  /**
   * Click (invert = false) or middle-click (invert = true) on a selection tile (or a sound button in a note).
   * Element already listed: toggle play/pause (SFX with Auto-remove: add it once more, see addsInstances).
   * Otherwise add it, starting it according to “Auto-play” (inverted on middle-click).
   */
  trigger(g: Group, file: TFile, invert: boolean, listIndex: number | null = null): void {
    const m = this.mode(g);
    const cur = this.engine.find(g, file.path);
    if (cur && !this.addsInstances(g)) {
      if (listIndex !== null) cur.listIndex = listIndex;
      this.togglePause(cur);
      return;
    }
    const start = invert ? !m.startOnAdd : m.startOnAdd;
    if (start) this.enforceExclusive(g, null);
    void this.engine.play(g, file, { fadeMs: this.fade(g), loop: this.fileLoop(g), paused: !start, listIndex });
  }

  /**
   * Does a click on a sound that is already in the list add it once more (overlapping effects)? Only SFX with
   * Auto-remove: the instances disappear when they have finished. Otherwise a click toggles play / pause.
   */
  private addsInstances(g: Group): boolean {
    return g === 'sfx' && this.mode(g).removeOnEnd;
  }

  /** What a click on a tile or button of this file does (tooltip line). */
  triggerHint(g: Group, path: string): string {
    const m = this.mode(g);
    if (this.engine.find(g, path) && !this.addsInstances(g)) return T.hintToggle;
    const click = m.startOnAdd ? T.hintAddPlay : T.hintAddPaused;
    const middle = m.startOnAdd ? T.hintAddPaused : T.hintAddPlay;
    return T.tileHint(click, middle);
  }

  /** Exclusive: halt every playing element of the category except `keep`. */
  private enforceExclusive(g: Group, keep: Sound | null): void {
    if (!this.mode(g).exclusive) return;
    for (const sound of this.engine.active(g)) {
      if (sound !== keep && !sound.paused) void this.haltSound(sound, false);
    }
  }

  /** Fade out; with “Auto-remove” remove the element, otherwise keep it paused (optionally rewound). */
  private async haltSound(sound: Sound, rewind: boolean): Promise<void> {
    const g = sound.group;
    if (this.mode(g).removeOnEnd) {
      await this.engine.stop(sound, this.fade(g));
      return;
    }
    if (sound.loading) {
      sound.holdPaused = true;
      return;
    }
    if (!sound.paused) await sound.pause(this.fade(g));
    if (rewind && sound.paused && !sound.destroyed) {
      sound.seek(0);
      this.engine.emit();
    }
  }

  private resumeSound(sound: Sound, fadeMs = this.fade(sound.group)): void {
    this.enforceExclusive(sound.group, sound);
    void sound.resume(fadeMs);
  }

  togglePause(sound: Sound): void {
    if (sound.loading) {
      sound.holdPaused = !sound.holdPaused;
      return;
    }
    if (sound.paused) this.resumeSound(sound);
    else void sound.pause(this.fade(sound.group));
  }

  removeSound(sound: Sound): void {
    void this.engine.stop(sound, sound.paused ? 0 : this.fade(sound.group));
  }

  stopGroup(g: Group): void {
    for (const sound of this.engine.active(g)) void this.haltSound(sound, true);
  }

  clearGroup(g: Group): void {
    for (const sound of this.engine.active(g)) this.removeSound(sound);
  }

  stopAll(): void {
    for (const g of GROUPS) this.stopGroup(g);
  }

  clearAll(): void {
    for (const g of GROUPS) this.clearGroup(g);
  }

  /** A file has played to its end. */
  onSoundEnded(sound: Sound): void {
    const g = sound.group;
    const m = this.mode(g);
    if (m.removeOnEnd) this.engine.remove(sound);
    else {
      sound.markEnded();
      this.engine.emit();
    }

    if (m.continuous) {
      this.continueAfter(g, sound.file, sound.listIndex, 0);
    } else if (m.loop) {
      // Normally the file loops by itself and never ends; this is only a fallback.
      // (Loop locks Auto-remove, so the element is still in the list.)
      this.resumeSound(sound, 0);
    }
  }

  /**
   * Continue: start the element after `file` (started from position `index`) in the visible list.
   * `skips` counts the files just before that could not be played.
   */
  private continueAfter(g: Group, file: TFile, index: number | null, skips: number): void {
    const next = this.nextVisible(g, file, index);
    if (!next) return;
    const listed = this.addsInstances(g) ? undefined : this.engine.find(g, next.file.path);
    if (listed) {
      listed.listIndex = next.index;
      listed.continueSkips = skips;
      listed.seek(0);
      this.resumeSound(listed, 0);
    } else {
      this.enforceExclusive(g, null);
      void this.engine.play(g, next.file, {
        fadeMs: 0, loop: this.fileLoop(g), listIndex: next.index, continueSkips: skips,
      });
    }
  }

  /**
   * A sound could not be played and was removed (AudioEngine.fail). If Continue started it, go on with the next
   * file, so one broken file does not end the music – at most once through the list, so a list of broken files ends.
   */
  onSoundFailed(sound: Sound): void {
    const g = sound.group;
    if (sound.continueSkips === null || !this.mode(g).continuous) return;
    const skips = sound.continueSkips + 1;
    if (skips >= this.visibleItems(g).filter((it) => it.file).length) return;
    this.continueAfter(g, sound.file, sound.listIndex, skips);
  }

  /** A file or folder was renamed or moved: its sounds keep their volume and mute. */
  private moveSoundSettings(oldPath: string, newPath: string): void {
    const move = <T>(map: Record<string, T>): boolean => {
      let moved = false;
      for (const key of Object.keys(map)) {
        if (key !== oldPath && !key.startsWith(oldPath + '/')) continue;
        map[newPath + key.slice(oldPath.length)] = map[key];
        delete map[key];
        moved = true;
      }
      return moved;
    };
    const volume = move(this.settings.soundVolume);
    const muted = move(this.settings.soundMuted);
    if (volume || muted) this.saveSoon();
  }
}
