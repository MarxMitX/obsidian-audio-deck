/*
 * UI texts.
 * To add a language, add a block with the same keys to STRINGS (e.g. `de`).
 * The block is chosen from Obsidian's interface language; missing keys fall back to English.
 */
import * as obsidian from 'obsidian';
import type { Group, ModeKey } from './types';

const en = {
  openPanel: 'Open panel',
  openDeck: 'Open Audio Deck',
  masterVolume: 'Master volume',
  stopAll: 'Stop all',
  stopAllTip: 'Stop everything (elements stay in their lists unless “Auto-remove” is on)',
  clearAll: 'Remove all elements',
  volumeOf: (g: string) => `${g} volume`,
  volume: 'Volume',
  stopGroup: (g: string) => `Stop ${g} (fade out, back to start)`,
  clearGroup: (g: string) => `Remove all ${g} elements`,
  cmdStopGroup: (g: string) => `Stop ${g}`,
  cmdClearGroup: (g: string) => `Remove all ${g} elements`,
  noRoot: 'No root folder set (Settings → Audio Deck).',
  noFiles: (root: string) => `No audio files found in “${root}”.`,
  all: '(all)',
  rootFolder: '(root folder)',
  filter: 'Filter …',
  noMatches: 'No matches.',
  active: 'Active',
  nothingActive: 'Nothing active.',
  tileHint: (click: string, middle: string) => `Click: ${click} · Middle-click: ${middle}`,
  hintAddPlay: 'add and play',
  hintAddPaused: 'add paused',
  hintToggle: 'Click or middle-click: play / pause',
  play: 'Play',
  pause: 'Pause',
  remove: 'Remove',
  mute: 'Mute',
  unmute: 'Unmute',
  seekHint: 'Click or drag to seek',
  loading: 'loading …',
  cannotPlay: (p: string) => `Audio Deck: cannot play ${p}`,
  continuousNeedsExclusive: 'Continue only works together with Exclusive.',
  lockedByLoop: (label: string) => `${label} is not available while Loop is on.`,
  /** [label, tooltip] */
  modes: {
    startOnAdd: ['Auto-play', 'Added elements start playing immediately. Off: they are added paused.'],
    removeOnEnd: ['Auto-remove', 'Elements disappear when they have finished or are stopped. Off: they stay in the list. Not available with Loop.'],
    exclusive: ['Exclusive', 'Only one element plays at a time. Starting another one fades out the previous one.'],
    loop: ['Loop', 'A finished file starts again. Locks Continue and Auto-remove.'],
    continuous: ['Continue', 'When a file has finished, the next one of the visible list (playlist or folder, with filter) starts; after the last one the first. Needs Exclusive, not available with Loop.'],
  } as Record<ModeKey, [string, string]>,

  // Playlists
  playlistDefault: 'Playlist',
  loadPlaylist: 'Load into Audio Deck',
  reloadPlaylist: 'Loaded – load again',
  unloadPlaylist: 'Unload playlist',
  loadedChipTip: 'Loaded playlist. Click to load it again (re-applies its switches).',
  noteChipTip: (note: string) => `Playlist in “${note}”. Click to load.`,
  showFolders: 'Show folders',
  showPlaylist: 'Show playlist',
  notFound: (raw: string) => `Not found: ${raw}`,
  unknownLine: (line: string) => `Unknown line: ${line}`,
  emptyPlaylist: 'This playlist has no entries.',
  entryTip: 'Click: like a tile in the Audio Deck panel',

  // Settings
  groupDesc: {
    music: 'Background music.',
    ambiance: 'Long-running atmosphere (wind, rain, howling wolves …).',
    sfx: 'Short one-shot effects.',
  } as Record<Group, string>,
  rootPath: 'Root folder',
  rootPathDesc: 'Every subfolder containing audio files appears in the dropdown, nested ones too (e.g. Places/Forest).',
  rootPlaceholder: 'e.g. Audio/Music',
  fadeTime: 'Fade duration (ms)',
  fadeTimeDesc: 'Fade in on start, fade out on stop, pause and switch (Exclusive). 0 = instant.',
  advanced: 'Advanced',
  simpleMode: 'Simple mode',
  simpleModeDesc: 'Simplified panel without volume sliders for master and categories, without stop / remove-all buttons, '
    + 'switches, filter boxes and playlist bar. The switches are fixed to their defaults (Music: Exclusive + Continue, '
    + 'Ambiance: Loop, SFX: Auto-play + Auto-remove); master and category volumes count as 100 %. '
    + 'Playlists can still be loaded from their note, their switches are ignored.',
  extensions: 'File extensions',
  extensionsDesc: 'Comma-separated list of file types treated as audio.',
  tileWidth: 'Tile width',
  tileWidthDesc: 'Minimum tile width in pixels.',
  bufferMax: 'Seamless loops up to file size (MB)',
  bufferMaxDesc: 'Ambiance and SFX files up to this size are fully loaded into memory. '
    + 'This gives gapless loops but uses RAM. Larger files and all music are streamed.',
  avoidStatusBar: 'Keep clear of the status bar',
  avoidStatusBarDesc: 'Detects Obsidian\'s status bar (bottom right: backlinks, words, characters) when it covers the panel and leaves that space free.',
  bottomSpace: 'Extra space at the bottom (px)',
  bottomSpaceDesc: 'Additional free space below the panel, e.g. if a theme or plugin covers it.',
};

export type Strings = typeof en;

const STRINGS: Record<string, Partial<Strings>> = { en };

function detectLanguage(): string {
  // getLanguage() exists since Obsidian 1.8.7; older versions keep the language in localStorage.
  const api = obsidian as unknown as { getLanguage?: () => string };
  try {
    if (typeof api.getLanguage === 'function') return api.getLanguage();
  } catch {
    /* older Obsidian */
  }
  return window.localStorage.getItem('language') || 'en';
}

const lang = detectLanguage();

/** Texts in the current language. */
export const T: Strings = { ...en, ...(STRINGS[lang] ?? STRINGS[lang.split('-')[0]] ?? {}) };
