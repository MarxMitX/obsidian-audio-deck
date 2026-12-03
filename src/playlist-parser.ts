/*
 * Parser for the code block `audio-deck-playlist` (pure functions, no Obsidian API).
 *
 *   Name: "Ambush in the ruins"
 *   Music: Exclusive, Continue, !Auto-play
 *     - [[Epic Fight.mp3]]
 *     - Audio/Music/Fight
 *   Ambiance:
 *     - [[Rain.mp3]]
 *   SFX: Auto-play, Auto-remove
 *     - [[Knife Slice.mp3]]
 */
import { GROUPS, PLAYLIST_LANG } from './constants';
import type { Group, ModeKey, Modes, PerGroup } from './types';

/** Category names (lower case, without spaces) → category. */
const CATEGORY_ALIASES = new Map<string, Group>([
  ['music', 'music'],
  ['ambiance', 'ambiance'],
  ['ambience', 'ambiance'],
  ['atmosphere', 'ambiance'],
  ['sfx', 'sfx'],
  ['effects', 'sfx'],
  ['fx', 'sfx'],
]);

/** Switch names (lower case, letters only) → key. Older names are still accepted. */
const MODE_ALIASES = new Map<string, ModeKey>([
  ['autoplay', 'startOnAdd'],
  ['autoremove', 'removeOnEnd'],
  ['exclusive', 'exclusive'],
  ['loop', 'loop'],
  ['continue', 'continuous'],
  ['startonadd', 'startOnAdd'],
  ['removeonend', 'removeOnEnd'],
  ['continuous', 'continuous'],
]);

/**
 * A fenced code block with the playlist language: ``` or ~~~ (three or more), optionally
 * followed by further words on the opening line. Group 2 is the content.
 */
const BLOCK_PATTERN = '^(`{3,}|~{3,})[ \\t]*' + PLAYLIST_LANG + '(?:[ \\t][^\\n]*)?\\n([\\s\\S]*?)^\\1[ \\t]*$';

export interface ParsedPlaylist {
  name: string;
  groups: PerGroup<{ entries: string[]; modes: Partial<Modes> }>;
  /** lines and switches that could not be understood */
  problems: string[];
}

export interface PlaylistBlock {
  source: string;
  /** line of the opening fence */
  line: number;
}

export function parsePlaylist(source: string): ParsedPlaylist {
  const groups = {} as ParsedPlaylist['groups'];
  for (const g of GROUPS) groups[g] = { entries: [], modes: {} };
  const pl: ParsedPlaylist = { name: '', groups, problems: [] };

  let current: Group | null = null;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('%%')) continue;

    const entry = line.match(/^-\s*(.+)$/);
    if (entry) {
      if (current) pl.groups[current].entries.push(entry[1].trim());
      else pl.problems.push(line);
      continue;
    }

    const keyValue = line.match(/^([A-Za-z ]+?)\s*:\s*(.*)$/);
    if (keyValue) {
      const key = keyValue[1].toLowerCase().replace(/\s+/g, '');
      const rest = keyValue[2].trim();
      if (key === 'name' || key === 'title') {
        pl.name = rest.replace(/^["']|["']$/g, '').trim();
        current = null;
        continue;
      }
      const group = CATEGORY_ALIASES.get(key);
      if (group) {
        current = group;
        parseSwitches(rest, pl.groups[group].modes, pl.problems);
        continue;
      }
    }
    pl.problems.push(line);
  }
  return pl;
}

/** “Exclusive, !Auto-play” → { exclusive: true, startOnAdd: false }; unknown names go to `problems`. */
function parseSwitches(text: string, modes: Partial<Modes>, problems: string[]): void {
  for (const part of text.split(',')) {
    const opt = part.trim();
    if (!opt) continue;
    const on = !opt.startsWith('!');
    const mode = MODE_ALIASES.get(opt.replace(/^!/, '').toLowerCase().replace(/[^a-z]/g, ''));
    if (mode) modes[mode] = on;
    else problems.push(opt);
  }
}

/** All playlist blocks in the text of a note, in order. */
export function extractPlaylists(text: string): PlaylistBlock[] {
  const out: PlaylistBlock[] = [];
  const re = new RegExp(BLOCK_PATTERN, 'gm');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const line = text.slice(0, m.index).split('\n').length - 1;
    out.push({ source: m[2], line });
  }
  return out;
}
