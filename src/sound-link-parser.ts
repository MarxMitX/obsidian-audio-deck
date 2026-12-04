/*
 * Parser for sound links in notes (pure functions, no Obsidian API). In any Markdown text, also in callouts, tables,
 * lists:
 *   [Rain](audio-deck:ambiance:Rain.mp3)     category, then the file
 *   [Door](audio-deck:Door.ogg)              without category (or empty: audio-deck::Door.ogg) = SFX
 *   [Rain](<audio-deck:ambiance:Light rain.mp3>)
 *   [![Goblin|60](Goblin.png)](audio-deck:Goblin Laugh.mp3)     an image as label: an image button
 *   [![[Goblin.png|60]]](audio-deck:Goblin Laugh.mp3)
 *   [Rain](audio-deck-hidden:ambiance:Rain.mp3)   the same, but the link keeps its look (no button)
 * Obsidian does not allow ":" in file names, so the second ":" always ends the category.
 * The file part is resolved like a block entry (see Library.resolveFile).
 */
import { categoryFromName } from './block-parser';
import { DEFAULT_ENTRY_GROUP, HIDDEN_SCHEME, SOUND_SCHEME } from './constants';
import type { Group } from './types';

/** `hidden`: the link uses `audio-deck-hidden:` and keeps its look. */
export type SoundTarget =
  | { group: Group; target: string; hidden: boolean; error?: undefined }
  /** the link uses the scheme but cannot be used (unknown category, no file) */
  | { group?: undefined; target?: undefined; hidden: boolean; error: 'category' | 'empty'; category?: string };

/** A sound link found in raw Markdown text. */
export interface SoundLinkMatch {
  /** offsets of the whole link `[label](href "title")` in the text */
  from: number;
  to: number;
  /** the label as written, also an image (`![…](…)`, `![[…]]`) */
  label: string;
  href: string;
}

/** The image of an image button. */
export interface LinkImage {
  /** a link or vault path (`Goblin.png`, `Images/Goblin.png`) or a URL (`https://…`, `app://…`) */
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

/** Starts of sound link targets: buttons and links that keep their look. */
export const SCHEME_PREFIX = SOUND_SCHEME + ':';
export const HIDDEN_PREFIX = HIDDEN_SCHEME + ':';
/** Either start, as a regular expression (case-insensitive). */
const ANY_PREFIX = `${SOUND_SCHEME}(?:-hidden)?:`;

/** Is this link target a sound link? */
export function isSoundHref(href: string): boolean {
  return new RegExp('^' + ANY_PREFIX, 'i').test(href.trim());
}

/** Does a text contain a sound link target somewhere (quick test before searching it)? */
export function mentionsSoundLink(text: string): boolean {
  return new RegExp(ANY_PREFIX, 'i').test(text);
}

/**
 * Category and file of a sound link target (`audio-deck:ambiance:Rain.mp3`, percent-encoded or not).
 * Returns null if the target does not use the scheme.
 */
export function parseSoundHref(href: string): SoundTarget | null {
  const trimmed = href.trim();
  if (!isSoundHref(trimmed)) return null;
  const hidden = trimmed.toLowerCase().startsWith(HIDDEN_PREFIX);
  const rest = decode(trimmed.slice((hidden ? HIDDEN_PREFIX : SCHEME_PREFIX).length));
  const colon = rest.indexOf(':');
  const category = colon < 0 ? '' : rest.slice(0, colon).trim();
  const target = (colon < 0 ? rest : rest.slice(colon + 1)).trim();
  let group: Group | null = DEFAULT_ENTRY_GROUP;
  if (category) group = categoryFromName(category);
  if (!group) return { error: 'category', category, hidden };
  if (!target) return { error: 'empty', hidden };
  return { group, target, hidden };
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s; // a lone “%” in a name
  }
}

/** One level of balanced parentheses in a target, as Markdown allows: `Track (1).mp3`. */
const BARE_TARGET = `${ANY_PREFIX}(?:[^()\\n]|\\([^()\\n]*\\))*?`;
/** `(` of a group that is captured or not (the same pattern is used alone and inside the link pattern). */
const open = (capture: boolean): string => (capture ? '(' : '(?:');
/** An image in Markdown (`![alt|60](Goblin.png)`): alt, then the source in angle brackets or bare. */
const mdImage = (c: boolean): string => `!\\[${open(c)}[^\\[\\]\\n]*)\\]\\(\\s*(?:<${open(c)}[^<>\\n]*)>|`
  + `${open(c)}(?:[^()\\s]|\\([^()\\n]*\\))*))(?:\\s+"[^"\\n]*")?\\s*\\)`;
/** An image as embed (`![[Goblin.png|60]]`). */
const wikiImage = (c: boolean): string => `!\\[\\[${open(c)}[^\\[\\]\\n]*)\\]\\]`;
/** Text of a link label: plain text or images. */
const LABEL = `(?:[^\\[\\]\\n]|${mdImage(false)}|${wikiImage(false)})*`;
/** `](target "title")`: the end of a link with a sound link target, either in angle brackets or bare. */
const LINK_TAIL = `\\]\\(\\s*(?:<(${ANY_PREFIX}[^<>\\n]*)>|(${BARE_TARGET}))(?:\\s+"[^"\\n]*")?\\s*\\)`;
/**
 * `[label](target "title")` with a sound link target. Bare targets may contain spaces here: Markdown itself does not
 * accept them, so such links stay text and are found in the text instead.
 */
const LINK_PATTERN = `\\[(${LABEL})${LINK_TAIL}`;

/** All sound links in a piece of raw Markdown text, in order. */
export function findSoundLinks(text: string): SoundLinkMatch[] {
  const out: SoundLinkMatch[] = [];
  const re = new RegExp(LINK_PATTERN, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    out.push({ from: m.index, to: m.index + m[0].length, label: m[1].trim(), href: (m[2] ?? m[3]).trim() });
  }
  return out;
}

/**
 * The end of a sound link at the start of a text: `](audio-deck:Goblin Laugh.mp3) and more` → its target and length.
 * In reading view, a link with an image and spaces in the target stays text around the rendered image.
 */
export function matchLinkTail(text: string): { href: string; length: number } | null {
  const m = new RegExp('^' + LINK_TAIL, 'i').exec(text);
  return m ? { href: (m[1] ?? m[2]).trim(), length: m[0].length } : null;
}

/** The image of a link label (`![Goblin|60](Goblin.png)`, `![[Goblin.png|60]]`), or null for a text label. */
export function parseLinkImage(label: string): LinkImage | null {
  const md = new RegExp(mdImage(true)).exec(label);
  const wiki = new RegExp(wikiImage(true)).exec(label);
  if (md && (!wiki || md.index < wiki.index)) {
    // ![alt|60x40](src): the size is the last part of the alt text
    const parts = md[1].split('|');
    const size = parts.length > 1 ? parseSize(parts[parts.length - 1]) : null;
    if (size) parts.pop();
    return { src: decode((md[2] ?? md[3]).trim()), alt: parts.join('|').trim(), ...size };
  }
  if (wiki) {
    // ![[src|alt|60x40]]: a part that is a size, the others are the alt text
    const [src, ...rest] = wiki[1].split('|');
    const size = rest.length ? parseSize(rest[rest.length - 1]) : null;
    if (size) rest.pop();
    return { src: src.trim(), alt: rest.join('|').trim(), ...size };
  }
  return null;
}

/** `60` or `60x40` → width (and height). */
function parseSize(text: string): { width: number; height?: number } | null {
  const m = text.trim().match(/^(\d+)(?:x(\d+))?$/);
  if (!m) return null;
  return m[2] ? { width: Number(m[1]), height: Number(m[2]) } : { width: Number(m[1]) };
}
