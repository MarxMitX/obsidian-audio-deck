/*
 * Parser for the code blocks `audio-deck-playlist` and `audio-deck-buttons` (pure functions, no Obsidian API).
 * Both list sound entries, optionally grouped by category:
 *
 *   Name: "Ambush in the ruins"          (playlists only)
 *   - [[Arrow Hit.mp3]]                  entries before the first category are SFX
 *   Music: Exclusive, Continue, !Auto-play   (switches: playlists only)
 *     - [[Epic Fight.mp3|Fight!]]
 *     - Epic Fight.mp3
 *     - Audio/Music/Fight                (a folder: playlists only)
 *   Ambiance:
 *     - [[Rain.mp3]]
 */
import { DEFAULT_ENTRY_GROUP, GROUPS, PLAYLIST_LANG } from './constants';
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

/** Category of a name like “Music”, “ambiance” or “SFX” (aliases included), or null. */
export function categoryFromName(name: string): Group | null {
  return CATEGORY_ALIASES.get(name.toLowerCase().replace(/\s+/g, '')) ?? null;
}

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
 * The opening line of a fenced code block: quote markers of callouts and quotes (group 1), indentation (e.g. in a
 * list), ``` or ~~~ (three or more, group 2), the language (group 3) and maybe further words.
 */
const OPEN_FENCE = /^((?:[ \t]*>)*)[ \t]*(`{3,}|~{3,})[ \t]*([^\s`]*)/;

/** An entry of a block with its category. */
export interface BlockEntry {
  group: Group;
  /** the entry as written (`[[File.mp3|Label]]`, `File.mp3`, `Folder/File.mp3`) */
  entry: string;
}

/** A parsed block, before deciding whether it is a playlist or a button block. */
export interface ParsedBlock {
  name: string;
  /** entries in the order of the block */
  entries: BlockEntry[];
  modes: PerGroup<Partial<Modes>>;
  /** lines and switches that could not be understood */
  problems: string[];
  /** lines with a name or switches (only meaningful in playlists) */
  settingLines: string[];
}

export interface ParsedPlaylist {
  name: string;
  groups: PerGroup<{ entries: string[]; modes: Partial<Modes> }>;
  /** lines and switches that could not be understood */
  problems: string[];
}

export interface ParsedButtons {
  entries: BlockEntry[];
  /** lines that could not be understood or do not belong into a button block */
  problems: string[];
}

export interface PlaylistBlock {
  source: string;
  /** line of the opening fence */
  line: number;
}

export function parseBlock(source: string): ParsedBlock {
  const modes = {} as PerGroup<Partial<Modes>>;
  for (const g of GROUPS) modes[g] = {};
  const block: ParsedBlock = { name: '', entries: [], modes, problems: [], settingLines: [] };

  let current: Group = DEFAULT_ENTRY_GROUP;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('%%')) continue;

    const entry = line.match(/^-\s*(.+)$/);
    if (entry) {
      block.entries.push({ group: current, entry: entry[1].trim() });
      continue;
    }

    const keyValue = line.match(/^([A-Za-z ]+?)\s*:\s*(.*)$/);
    if (keyValue) {
      const key = keyValue[1].toLowerCase().replace(/\s+/g, '');
      const rest = keyValue[2].trim();
      if (key === 'name' || key === 'title') {
        block.name = rest.replace(/^["']|["']$/g, '').trim();
        block.settingLines.push(line);
        continue;
      }
      const group = categoryFromName(key);
      if (group) {
        current = group;
        if (rest) {
          block.settingLines.push(line);
          parseSwitches(rest, block.modes[group], block.problems);
        }
        continue;
      }
    }
    block.problems.push(line);
  }
  return block;
}

/** A playlist block: entries and switches per category. */
export function parsePlaylist(source: string): ParsedPlaylist {
  const block = parseBlock(source);
  const groups = {} as ParsedPlaylist['groups'];
  for (const g of GROUPS) groups[g] = { entries: [], modes: block.modes[g] };
  for (const { group, entry } of block.entries) groups[group].entries.push(entry);
  return { name: block.name, groups, problems: block.problems };
}

/** A button block: the entries in order; a name and switches do not belong into it. */
export function parseButtons(source: string): ParsedButtons {
  const block = parseBlock(source);
  return { entries: block.entries, problems: [...block.settingLines, ...block.problems] };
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

/**
 * All playlist blocks in the text of a note, in order: also in callouts, quotes and lists. Other code blocks are
 * skipped, so an example inside them does not count.
 */
export function extractPlaylists(text: string): PlaylistBlock[] {
  const out: PlaylistBlock[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN_FENCE.exec(lines[i]);
    if (!open) continue;
    const [, quotes, fence, lang] = open;
    const depth = quotes.split('>').length - 1;
    // Like Markdown, the content loses as much indentation as the opening fence has (e.g. in a list).
    const indent = /^ */.exec(unquote(lines[i], depth) ?? '')?.[0].length ?? 0;
    const body: string[] = [];
    let end = i + 1;
    for (; end < lines.length; end++) {
      const inner = unquote(lines[end], depth);
      if (inner === null || closesFence(inner, fence)) break; // the callout ended, or the closing fence
      body.push(inner.replace(new RegExp(`^ {0,${indent}}`), '') + '\n');
    }
    if (lang === PLAYLIST_LANG) out.push({ source: body.join(''), line: i });
    i = end; // continue after the block (a block left open runs to the end of its callout or of the note)
  }
  return out;
}

/** A line inside `depth` quote markers without them (`> > text` → `text`), or null if it has fewer markers. */
function unquote(line: string, depth: number): string | null {
  let rest = line;
  for (let d = 0; d < depth; d++) {
    const m = /^[ \t]*>[ \t]?/.exec(rest);
    if (!m) return null;
    rest = rest.slice(m[0].length);
  }
  return rest;
}

/** Does this line close a code block opened with `fence` (the same character, at least as many)? */
function closesFence(line: string, fence: string): boolean {
  const m = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
  return !!m && m[1][0] === fence[0] && m[1].length >= fence.length;
}

/** The alias of a wiki link entry (`[[File.mp3|Thunder!]]` → “Thunder!”), or null. */
export function entryAlias(entry: string): string | null {
  const m = entry.match(/^!?\[\[[^\]|]*\|([^\]]*)\]\]$/);
  const alias = m?.[1].trim();
  return alias ? alias : null;
}

/** An entry as readable text (brackets and alias removed), e.g. for entries that were not found. */
export function entryText(entry: string): string {
  return entry.replace(/^!?\[\[|\]\]$/g, '').split('|')[0].trim();
}
