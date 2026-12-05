import { Notice, type TFile } from 'obsidian';
import { BUFFER_CACHE_BYTES } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import type { Group } from './types';
import { Sound } from './sound';
import type { PlayState } from './utils';

interface BufferEntry {
  bytes: number;
  promise: Promise<AudioBuffer>;
}

export interface PlayOptions {
  fadeMs?: number;
  loop?: boolean;
  /** add the element paused instead of starting it */
  paused?: boolean;
  /** see Sound.listIndex */
  listIndex?: number | null;
  /** see Sound.continueSkips */
  continueSkips?: number | null;
}

/** Owns all sounds, the AudioContext, the buffer cache and the fade ticker. */
export class AudioEngine {
  /** active elements, in the order they were added */
  private sounds: Sound[] = [];
  /** elements fading out before they are destroyed */
  private dying = new Set<Sound>();
  private listeners = new Set<() => void>();
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, BufferEntry>();
  private bufferBytes = 0;
  private ticker: number | null = null;

  constructor(readonly plugin: AudioDeckPlugin) {}

  getCtx(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  /** Decoded audio of a file, cached (LRU, limited to BUFFER_CACHE_BYTES). */
  async getBuffer(file: TFile): Promise<AudioBuffer> {
    const key = file.path + '|' + file.stat.mtime;
    const hit = this.buffers.get(key);
    if (hit) {
      this.buffers.delete(key);
      this.buffers.set(key, hit); // LRU: move to the end
      return hit.promise;
    }
    const entry: BufferEntry = {
      bytes: 0,
      promise: (async () => {
        const data = await this.plugin.app.vault.readBinary(file);
        return await this.getCtx().decodeAudioData(data);
      })(),
    };
    this.buffers.set(key, entry);
    // the entry is still in the cache (not dropped or replaced while it was decoding)
    const cached = () => this.buffers.get(key) === entry;
    try {
      const b = await entry.promise;
      if (cached()) {
        entry.bytes = b.length * b.numberOfChannels * 4;
        this.bufferBytes += entry.bytes;
        this.trimCache(key);
      }
      return b;
    } catch (err) {
      if (cached()) this.buffers.delete(key);
      throw err;
    }
  }

  private trimCache(keep: string): void {
    for (const [k, e] of this.buffers) {
      if (this.bufferBytes <= BUFFER_CACHE_BYTES) break;
      // entries that are still decoding take no space yet
      if (k === keep || e.bytes === 0) continue;
      this.buffers.delete(k);
      this.bufferBytes -= e.bytes;
    }
  }

  /** Subscribe to changes of the active lists. Returns the unsubscribe function. */
  on(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch (e) {
        console.error('Audio Deck', e);
      }
    }
  }

  /** Runs the fades of all sounds until none is fading any more. */
  ensureTicker(): void {
    if (this.ticker !== null) return;
    this.ticker = window.setInterval(() => {
      const now = performance.now();
      let busy = false;
      for (const sound of this.sounds) if (sound.tick(now)) busy = true;
      for (const sound of this.dying) if (sound.tick(now)) busy = true;
      if (!busy && this.ticker !== null) {
        window.clearInterval(this.ticker);
        this.ticker = null;
      }
    }, 30);
  }

  active(group: Group): Sound[] {
    return this.sounds.filter((sound) => sound.group === group);
  }

  find(group: Group, path: string): Sound | undefined {
    return this.sounds.find((sound) => sound.group === group && sound.path === path);
  }

  /** Is the file in the active list of the category, and does it play? */
  playState(group: Group, path: string): PlayState {
    const sound = this.find(group, path);
    return sound ? (sound.paused ? 'paused' : 'playing') : null;
  }

  /** Adds an element to the active list and starts it (or keeps it paused). */
  async play(group: Group, file: TFile, options: PlayOptions = {}): Promise<Sound | null> {
    const { fadeMs = 0, loop = false, paused = false } = options;
    const sound = new Sound(this, group, file, loop);
    sound.listIndex = options.listIndex ?? null;
    sound.continueSkips = options.continueSkips ?? null;
    this.sounds.push(sound);
    this.emit();
    try {
      await sound.load();
      if (sound.destroyed || sound.stopping) {
        sound.destroy();
        return null;
      }
      if (paused || sound.holdPaused) {
        sound.paused = true;
        sound.loading = false;
        sound.apply();
        this.emit();
        return sound;
      }
      await sound.begin();
      if (sound.destroyed || sound.stopping) {
        sound.destroy();
        return null;
      }
      sound.loading = false;
      if (sound.holdPaused) {
        sound.freeze();
        this.emit();
        return sound;
      }
      sound.apply();
      void sound.fadeTo(1, fadeMs);
      this.emit();
      return sound;
    } catch (err) {
      if (sound.destroyed || sound.stopping) {
        sound.destroy();
        return null;
      }
      this.fail(sound, err);
      return null;
    }
  }

  /**
   * A sound cannot be played (unreadable file, unsupported format): tell the user, take it out of the list and let
   * the plugin go on (Continue). Removed or stopping sounds are left alone.
   */
  fail(sound: Sound, err: unknown): void {
    if (sound.destroyed || sound.stopping) return;
    console.error('Audio Deck: cannot play', sound.path, err);
    new Notice(T.cannotPlay(sound.path));
    this.remove(sound);
    this.plugin.onSoundFailed(sound);
  }

  /** Fade out and remove from the list. */
  async stop(sound: Sound, ms: number): Promise<void> {
    if (sound.stopping) return;
    sound.stopping = true;
    this.sounds = this.sounds.filter((x) => x !== sound);
    this.dying.add(sound);
    this.emit();
    if (!sound.paused && !sound.loading) await sound.fadeTo(0, ms);
    this.dying.delete(sound);
    sound.destroy();
  }

  /** Remove immediately. */
  remove(sound: Sound): void {
    this.sounds = this.sounds.filter((x) => x !== sound);
    this.dying.delete(sound);
    sound.destroy();
    this.emit();
  }

  applyAll(): void {
    for (const sound of this.sounds) sound.apply();
    for (const sound of this.dying) sound.apply();
  }

  onSoundEnded(sound: Sound): void {
    this.plugin.onSoundEnded(sound);
  }

  destroy(): void {
    for (const sound of [...this.sounds, ...this.dying]) sound.destroy();
    this.sounds = [];
    this.dying.clear();
    if (this.ticker !== null) {
      window.clearInterval(this.ticker);
      this.ticker = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.buffers.clear();
    this.listeners.clear();
  }
}
