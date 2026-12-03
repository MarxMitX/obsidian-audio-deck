import type { AudioDeckSettings, Group, ModeKey, Modes, PerGroup } from './types';

export const VIEW_TYPE = 'audio-deck';
export const PLAYLIST_LANG = 'audio-deck-playlist';
/** Icon of the ribbon button and the panel tab. */
export const PLUGIN_ICON = 'music';

export const GROUPS: readonly Group[] = ['music', 'ambiance', 'sfx'];
export const LABEL: PerGroup<string> = { music: 'Music', ambiance: 'Ambiance', sfx: 'SFX' };
export const ICON: PerGroup<string> = { music: 'music', ambiance: 'wind', sfx: 'zap' };
export const MODE_KEYS: readonly ModeKey[] = ['startOnAdd', 'removeOnEnd', 'exclusive', 'loop', 'continuous'];

/** Dropdown value: every file below the root folder. */
export const ALL = '*';
/** Dropdown value / folder key: files directly in the root folder. */
export const ROOT = '.';

/** Upper limit for decoded audio kept in memory. */
export const BUFFER_CACHE_BYTES = 300 * 1024 * 1024;

/** Default switches. Also the fixed switches of the simple mode. */
export const DEFAULT_MODES: Readonly<PerGroup<Readonly<Modes>>> = {
  music: { startOnAdd: false, removeOnEnd: false, exclusive: true, loop: false, continuous: true },
  ambiance: { startOnAdd: false, removeOnEnd: false, exclusive: false, loop: true, continuous: false },
  sfx: { startOnAdd: true, removeOnEnd: true, exclusive: false, loop: false, continuous: false },
};

/** Fresh default settings (new objects on every call, safe to mutate). */
export function defaultSettings(): AudioDeckSettings {
  return {
    roots: { music: '', ambiance: '', sfx: '' },
    fadeMs: { music: 3000, ambiance: 2000, sfx: 0 },
    modes: {
      music: { ...DEFAULT_MODES.music },
      ambiance: { ...DEFAULT_MODES.ambiance },
      sfx: { ...DEFAULT_MODES.sfx },
    },
    extensions: 'mp3, ogg, wav, m4a, flac',
    tileMinWidth: 110,
    bufferMaxMB: 10,
    simpleMode: false,
    avoidStatusBar: true,
    bottomSpace: 0,
    masterVolume: 1,
    groupVolume: { music: 0.7, ambiance: 0.8, sfx: 1 },
    soundVolume: {},
    masterMuted: false,
    groupMuted: { music: false, ambiance: false, sfx: false },
    soundMuted: {},
    selectedFolder: { music: '', ambiance: '', sfx: '' },
    sourceMode: { music: 'folder', ambiance: 'folder', sfx: 'folder' },
    loadedPlaylist: null,
  };
}
