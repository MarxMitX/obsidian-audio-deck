import type { TFile } from 'obsidian';

/** Natural sort order (“Track 2” before “Track 10”), case-insensitive. */
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Whether a file is in an active list, and if so whether it plays. */
export type PlayState = 'playing' | 'paused' | null;

/** Tiles and sound buttons: tinted while their file plays, dashed while it is paused. */
export function showPlayState(el: HTMLElement, state: PlayState): void {
  el.toggleClass('is-active', state === 'playing');
  el.toggleClass('is-paused', state === 'paused');
}

/** Name shown on tiles: file name without extension, underscores as spaces. */
export function displayName(file: TFile): string {
  return file.basename.replace(/_+/g, ' ').trim();
}

/** Note name from a path (“Sessions/Session 12.md” → “Session 12”). */
export function noteName(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/, '');
}

/** Volume 0..1 as “75 %”. */
export function percent(v: number): string {
  return `${Math.round(v * 100)} %`;
}

/** Seconds as “m:ss” or “h:mm:ss”. */
export function fmtTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '–:––';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(sec).padStart(2, '0');
}

/** Root folder setting → vault path without leading/trailing slashes, or null if empty. */
export function normalizeRoot(p: string | undefined): string | null {
  const r = (p ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  return r === '' ? null : r;
}
