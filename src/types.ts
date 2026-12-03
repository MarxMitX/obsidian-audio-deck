import type { TFile } from 'obsidian';

/** The three categories of the panel. */
export type Group = 'music' | 'ambiance' | 'sfx';

/** Switches of a category. Internal keys; the labels are in i18n.ts. */
export type ModeKey = 'startOnAdd' | 'removeOnEnd' | 'exclusive' | 'loop' | 'continuous';
export type Modes = Record<ModeKey, boolean>;

export type PerGroup<T> = Record<Group, T>;

/** What the selection area of a category shows. */
export type SourceMode = 'folder' | 'playlist';

/** The loaded playlist as stored in the settings (re-resolved on load). */
export interface LoadedPlaylist {
  sourcePath: string;
  /** n-th playlist block in the note */
  index: number;
  /** display name (may carry a number, e.g. “Note (2)”) */
  name: string;
  /** name without the number */
  baseName: string;
  /** text of the block */
  source: string;
}

export interface AudioDeckSettings {
  roots: PerGroup<string>;
  fadeMs: PerGroup<number>;
  modes: PerGroup<Modes>;
  extensions: string;
  tileMinWidth: number;
  bufferMaxMB: number;
  simpleMode: boolean;
  avoidStatusBar: boolean;
  bottomSpace: number;
  masterVolume: number;
  groupVolume: PerGroup<number>;
  /** path -> 0..1, only values different from 1 */
  soundVolume: Record<string, number>;
  masterMuted: boolean;
  groupMuted: PerGroup<boolean>;
  /** path -> true */
  soundMuted: Record<string, boolean>;
  selectedFolder: PerGroup<string>;
  sourceMode: PerGroup<SourceMode>;
  loadedPlaylist: LoadedPlaylist | null;
}

/** An entry of the visible list of a category: a file, or a playlist entry that was not found. */
export type ListItem =
  | { file: TFile; rel: string; missing?: undefined }
  | { file?: undefined; rel?: undefined; missing: string };

/** A playlist entry: a resolved file or the raw text of an entry that was not found. */
export type PlaylistItem =
  | { file: TFile; missing?: undefined }
  | { file?: undefined; missing: string };

export interface PlaylistGroup {
  items: PlaylistItem[];
  /** switches given in the block; missing keys stay unchanged on load */
  modes: Partial<Modes>;
}

/** A parsed and resolved playlist block. */
export interface Playlist {
  name: string;
  baseName: string;
  source: string;
  sourcePath: string;
  /** n-th playlist block in the note, -1 if unknown */
  index: number;
  /** line of the opening fence, -1 if unknown */
  line: number;
  /** lines and switches that could not be understood */
  problems: string[];
  groups: PerGroup<PlaylistGroup>;
}

/** Audio files below the root folder of a category, grouped by folder. */
export interface FolderIndex {
  root: string | null;
  /** relative folder path (or ROOT) -> files, sorted by name */
  folders: Map<string, TFile[]>;
  /** sorted folder keys for the dropdown */
  keys: string[];
}
