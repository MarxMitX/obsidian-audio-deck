import type { TFile } from 'obsidian';
import type { AudioEngine } from './engine';
import type { Group } from './types';
import { clamp01, displayName } from './utils';

interface FadeAnim {
  from: number;
  to: number;
  t0: number;
  ms: number;
}

let soundSeq = 0;

/**
 * A sound in an active list: one instance of an audio file, playing or paused,
 * with its own fade and position (the same file can be added several times).
 *
 * Two playback backends:
 * - `<audio>` element: streams the file; used for music and large files.
 * - Decoded AudioBuffer: whole file in memory; gives gapless loops for small files.
 */
export class Sound {
  readonly id = ++soundSeq;
  /**
   * Position in the visible list it was started from (tile, Continue), or null. A file can be listed twice in a
   * playlist; Continue goes on after this position.
   */
  listIndex: number | null = null;
  /** Started by Continue: the number of files before it that could not be played; null otherwise. */
  continueSkips: number | null = null;

  /** fade factor 0..1, multiplied with the volume */
  fade = 0;
  paused = false;
  /** halted while still loading: becomes paused as soon as it is ready */
  holdPaused = false;
  stopping = false;
  destroyed = false;
  loading = true;

  private fadeAnim: FadeAnim | null = null;
  private fadeDone: ((reached: boolean) => void) | null = null;

  private el: HTMLAudioElement | null = null;
  private buffer: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  /** buffer backend: position while not running */
  private offset = 0;
  private startTime = 0;

  constructor(
    private readonly engine: AudioEngine,
    readonly group: Group,
    readonly file: TFile,
    private loop: boolean,
  ) {
  }

  /** Read from the file, so that a renamed or moved file is still found by its new path. */
  get path(): string {
    return this.file.path;
  }

  get name(): string {
    return displayName(this.file);
  }

  async load(): Promise<void> {
    const maxBytes = this.engine.plugin.settings.bufferMaxMB * 1024 * 1024;
    const useBuffer = this.group !== 'music' && this.file.stat.size <= maxBytes;
    if (useBuffer) {
      const buffer = await this.engine.getBuffer(this.file);
      if (this.destroyed) return;
      this.buffer = buffer;
      const ctx = this.engine.getCtx();
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(ctx.destination);
    } else {
      const el = new Audio();
      el.preload = 'auto';
      el.loop = this.loop;
      el.volume = 0;
      el.addEventListener('ended', () => this.handleEnded());
      // The file cannot be read or decoded; also while it waits paused in the list.
      el.addEventListener('error', () => this.engine.fail(this, el.error));
      el.src = this.engine.plugin.app.vault.getResourcePath(this.file);
      this.el = el;
    }
  }

  async begin(): Promise<void> {
    if (this.el) {
      await this.el.play();
    } else if (this.buffer) {
      const ctx = this.engine.getCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      this.startSource(this.offset);
    }
  }

  /** Halted while starting: silence it and keep it paused at the current position. */
  freeze(): void {
    this.fade = 0;
    this.apply();
    if (this.el) this.el.pause();
    else {
      this.offset = this.position;
      this.stopSource();
    }
    this.paused = true;
  }

  private startSource(offset: number): void {
    if (!this.buffer || !this.gain) return;
    const ctx = this.engine.getCtx();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = this.loop;
    src.connect(this.gain);
    src.onended = () => {
      if (this.src === src && !this.destroyed) {
        this.src = null;
        this.handleEnded();
      }
    };
    const at = Math.min(Math.max(0, offset), Math.max(0, this.buffer.duration - 0.01));
    src.start(0, at);
    this.src = src;
    this.startTime = ctx.currentTime - at;
  }

  private stopSource(): void {
    if (!this.src) return;
    const s = this.src;
    this.src = null;
    s.onended = null;
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
    s.disconnect();
  }

  private handleEnded(): void {
    if (this.destroyed || this.stopping) return;
    this.engine.onSoundEnded(this);
  }

  /** Finished without being removed: stays in the list, paused, back at the start. */
  markEnded(): void {
    this.paused = true;
    this.cancelFade();
    this.fade = 0;
    this.apply();
    if (this.el) {
      this.el.pause();
      this.el.currentTime = 0;
    } else {
      this.stopSource();
      this.offset = 0;
    }
  }

  setLoop(loop: boolean): void {
    if (this.loop === loop) return;
    if (this.el) {
      this.loop = loop;
      this.el.loop = loop;
    } else if (this.buffer) {
      const pos = this.position;
      this.loop = loop;
      if (this.src) {
        this.stopSource();
        this.startSource(pos);
      } else this.offset = pos;
    } else {
      this.loop = loop;
    }
  }

  get duration(): number {
    if (this.el) return this.el.duration;
    if (this.buffer) return this.buffer.duration;
    return NaN;
  }

  get position(): number {
    if (this.el) return this.el.currentTime;
    if (!this.buffer) return 0;
    if (!this.src) return this.offset;
    let t = this.engine.getCtx().currentTime - this.startTime;
    if (this.loop) t %= this.buffer.duration;
    return Math.min(t, this.buffer.duration);
  }

  /** Jump to a position given as fraction 0..1 of the duration. */
  seek(fraction: number): void {
    const d = this.duration;
    if (!isFinite(d) || d <= 0) return;
    const t = clamp01(fraction) * d;
    if (this.el) {
      this.el.currentTime = t;
    } else if (this.buffer) {
      if (this.src) {
        this.stopSource();
        this.startSource(t);
      } else this.offset = t;
    }
  }

  /** Apply the current volume (settings × fade) to the backend. */
  apply(): void {
    const volume = clamp01(this.engine.plugin.levelFor(this.group, this.path) * this.fade);
    if (this.el) this.el.volume = volume;
    else if (this.gain) this.gain.gain.setTargetAtTime(volume, this.engine.getCtx().currentTime, 0.015);
  }

  private cancelFade(): void {
    this.fadeAnim = null;
    if (this.fadeDone) {
      const done = this.fadeDone;
      this.fadeDone = null;
      done(false);
    }
  }

  /** Fades to target (0..1). Resolves true when reached, false when replaced by another fade. */
  fadeTo(target: number, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      this.cancelFade();
      if (!ms || ms <= 0) {
        this.fade = target;
        this.apply();
        resolve(true);
        return;
      }
      this.fadeAnim = { from: this.fade, to: target, t0: performance.now(), ms };
      this.fadeDone = resolve;
      this.engine.ensureTicker();
    });
  }

  /** One step of a running fade. Returns true while the fade is still running. */
  tick(now: number): boolean {
    const a = this.fadeAnim;
    if (!a) return false;
    const p = Math.min(1, (now - a.t0) / a.ms);
    this.fade = a.from + (a.to - a.from) * p;
    this.apply();
    if (p < 1) return true;
    this.fadeAnim = null;
    const done = this.fadeDone;
    this.fadeDone = null;
    if (done) done(true);
    return false;
  }

  async pause(ms: number): Promise<void> {
    if (this.paused || this.stopping || this.loading) return;
    this.paused = true;
    this.engine.emit();
    const reached = await this.fadeTo(0, ms);
    if (!reached || !this.paused || this.destroyed) return;
    if (this.el) this.el.pause();
    else {
      this.offset = this.position;
      this.stopSource();
    }
  }

  async resume(ms: number): Promise<void> {
    if (!this.paused || this.stopping || this.loading) return;
    this.paused = false;
    this.engine.emit();
    try {
      if (this.el) {
        if (this.el.paused) await this.el.play();
      } else if (!this.src && this.buffer) {
        const ctx = this.engine.getCtx();
        if (ctx.state === 'suspended') await ctx.resume();
        this.startSource(this.offset);
      }
    } catch (e) {
      // pause() while play() is pending rejects it with an AbortError: paused on purpose, not a failure
      if (!(e instanceof Error && e.name === 'AbortError')) this.engine.fail(this, e);
      return;
    }
    await this.fadeTo(1, ms);
  }

  destroy(): void {
    this.destroyed = true;
    this.cancelFade();
    if (this.el) {
      this.el.pause();
      this.el.removeAttribute('src');
      this.el.load();
      this.el = null;
    }
    this.stopSource();
    if (this.gain) {
      this.gain.disconnect();
      this.gain = null;
    }
  }
}
