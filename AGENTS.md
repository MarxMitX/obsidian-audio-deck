# AGENTS.md – Audio Deck

Obsidian plugin: sidebar soundboard for tabletop game masters (Music, Ambiance, SFX).
User-facing documentation is in `README.md`; this file is for coding agents.

## Communication with the user
- Keep answers precise and short.
- Speak German except for technical terms or code references.
- Before every real change (create, edit, move, delete files) briefly list *what* changes in *which file*, then do it.
- Commit only when asked.

## Code handling
- Write code including comments always in English.
- Create code that is clean, readable and maintainable; no quick and dirty solutions unless explicitly asked.
- Organize the code in logical units (see structure below); keep `main.ts` as the coordinator.
- TypeScript is `strict` (plus `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`: mark type-only
  imports with `type`). `npm run build`, `npm run lint` and `npm test` must pass before a change is done.
- Never place helper scripts or tools needed to reproduce results in temporary directories like /tmp; put them into
  the project tree (e.g. `scripts/`) so they survive and can be versioned.
- Do not commit build output (`main.js`), `node_modules/`, `.vault` or `data.json`.

## Structure

| File | Responsibility |
|---|---|
| `src/main.ts` | `AudioDeckPlugin`: settings loading, commands, views, volume, switches (`mode()`, `lockReason()`, `setMode()`), playback control (`trigger()`, `onSoundEnded()` …), visible list for *Continue* |
| `src/engine.ts` | `AudioEngine`: list of active sounds, AudioContext, decoded-buffer cache (LRU), fade ticker, change events |
| `src/sound.ts` | `Sound`: one sound in an active list (an instance of an audio file, playing or paused); backend `<audio>` (streaming) or decoded `AudioBuffer` (gapless loops) |
| `src/view.ts` | `AudioDeckView`: the sidebar panel (master row, playlist bar, three category sections, active lists) |
| `src/library.ts` | `Library`: index of audio files per category root, folder lookups, resolving playlist and button entries |
| `src/playlists.ts` | `PlaylistManager`: resolving playlist blocks, loaded playlist, playlists of the open note, code block cards (their entries are sound buttons) |
| `src/block-parser.ts` | Pure parser for the `audio-deck-playlist` and `audio-deck-buttons` code blocks (shared `parseBlock()`) |
| `src/buttons.ts` | `SoundButtons`: sound buttons in notes (sound links in reading view, also image buttons and `audio-deck-hidden:` links, `audio-deck-buttons` blocks, playlist card entries, `obsidian://audio-deck`), their play state, replacing stale buttons after a reload (`adoptStale()`) |
| `src/sound-link-editor.ts` | Live preview: CodeMirror extension that shows sound links as buttons and handles clicks on `audio-deck-hidden:` links |
| `src/sound-link-parser.ts` | Pure parser for sound links (`audio-deck:<category>:<file>`), also with an image as label |
| `src/settings-tab.ts` | Settings tab (declarative settings API: `getSettingDefinitions()`, keys mapped to settings in `createFields()`) |
| `src/i18n.ts` | All UI texts (`T`). Never hard-code UI strings elsewhere |
| `src/constants.ts`, `src/types.ts`, `src/utils.ts` | Constants and defaults, shared types, small helpers |
| `test/*.test.ts` | Unit tests (Node test runner, bundled by `scripts/test.mjs`); only for modules without Obsidian runtime dependencies |
| `styles.css` | All styles, scoped under `.audio-deck` (panel), `.ad-pl-card` (cards in notes) and `.ad-sound-btn` / `.ad-btn-block` (buttons in notes), ordered by area |
| `scripts/check-buttons.mjs` | Checks the sound buttons in a real Obsidian with the demo vault (`scripts/obsidian-demo.mjs` drives Obsidian) |
| `scripts/check-playback.mjs` | Checks playback cases in a real Obsidian: broken files, *Continue* (skipping, files listed twice), playlists in callouts, cards after file changes, renames, saving on unload |
| `scripts/screenshots.mjs`, `scripts/demo-vault.mjs` | README screenshots from the demo vault; `overview.png` has its own, more compact window size (`OVERVIEW`) |
| `scripts/listing-screenshots.mjs` | Screenshots for Obsidian's plugin directory in `docs/listing/`: desktop 1200×800 (3:2) and mobile 900×1600 (9:16, `app.emulateMobile()`); scenes shared with the README screenshots are in `scripts/obsidian-demo.mjs` |

## Behaviour rules (keep consistent)
- Internal switch keys differ from the labels: `startOnAdd` = *Auto-play*, `removeOnEnd` = *Auto-remove*,
  `continuous` = *Continue*, plus `exclusive` and `loop`. Keep the internal keys stable, they are stored in `data.json`
  and used in playlist blocks (old names are accepted by the parser as aliases).
- Locks: *Loop* locks *Continue* and *Auto-remove*; *Continue* needs *Exclusive*. Locked switches count as off
  (`mode()` returns the effective switches); the stored values stay unchanged.
- *Continue* always picks the next element of the **visible** list of the category (loaded playlist or selected
  folder, narrowed by the filter) and wraps around endlessly. `AudioDeckPlugin.visibleItems()` is the single source
  of that list; the panel renders its tiles from it too. It goes on after the list position the sound was started
  from (`Sound.listIndex`), because a file can be listed twice.
- A sound that cannot be played is removed with a notice by `AudioEngine.fail()` (also from the `<audio>` element's
  `error` event); if *Continue* started it, the next file follows, at most once through the list
  (`Sound.continueSkips`, `AudioDeckPlugin.onSoundFailed()`).
- `Sound.path` / `name` are read from the `TFile`, which Obsidian renames in place; per-sound volume and mute are
  stored by path and moved on rename (`moveSoundSettings()`).
- New settings must be added to `AudioDeckSettings`, `defaultSettings()` and `loadSettings()` (the compiler enforces
  the last one, because `loadSettings()` lists every field); settings shown in the tab also get a `Key` and a `Field`
  in `settings-tab.ts`.
- Simple mode: fixed `DEFAULT_MODES`, master/category volume and mutes are ignored, playlist switches are ignored.
- Playlists are identified by note path + index of the block in the note, never by name alone.
  `extractPlaylists()` finds blocks also in callouts, quotes and lists and skips other code blocks, so the index
  matches the cards Obsidian renders.
- Playlist entries, button entries and sound link targets are resolved the same way (`Library.resolveEntry()` /
  `resolveFile()`): `[[link]]`, otherwise a path from the vault root, otherwise a name like in a link. Buttons accept
  single files only. A sound link or block entry without category plays as SFX (`DEFAULT_ENTRY_GROUP`).
- Playlist and button blocks share one syntax (`parseBlock()`); a button block only rejects names and switches.
- Every sound button is created by `SoundButtons` (also the playlist card entries), so state, tooltip and
  middle-click stay the same everywhere.
- Buttons in notes act like a click on a tile (`AudioDeckPlugin.trigger()`, tooltip from `triggerHint()`).
  A click on a listed sound toggles play / pause; only SFX with *Auto-remove* adds another instance (`addsInstances()`).
- Live preview: the editor extension has the highest precedence (Obsidian's link decorations must not win after the
  plugin was turned off and on), its replace decorations are inclusive (they also cover Obsidian's link icon at the
  end of a link) and it scans whole visible lines (Obsidian cuts its embeds out of `visibleRanges`).
- `audio-deck-hidden:` links keep Obsidian's rendering: reading view wires the rendered link (`wireHiddenLink()`),
  live preview captures clicks with native listeners (CodeMirror does not pass events inside Obsidian's widgets).
- Names are shortened at the front (`…specific part`) by `fitAll()` / `shorten()` in the view, not by CSS.
- Selection tiles must not change their font weight when active (it would break the shortening): use background tints.
- No inline styles: dynamic values are passed as CSS variables with `setCssProps()` (`--ad-tile-min`,
  `--ad-bottom-space`, `--ad-progress`); everything else is in `styles.css`.
- Follow the Obsidian plugin guidelines (sentence case in UI texts, no “General” settings heading, no default hotkeys,
  no `innerHTML`, clean up everything via `register*()`).

## Findings of Obsidian's plugin scanner
The scanner of the community plugin directory reports more than `npm run lint` with the same plugin
(`eslint-plugin-obsidianmd`). Every finding it reports is added here, and where possible enforced in
`eslint.config.mjs` (`no-restricted-syntax` for `src/`), so it is checked on every change:
- `obsidianmd/prefer-create-el`: create elements with Obsidian's `createEl()` / `createDiv()` / `createSpan()` /
  `createFragment()` (on a parent or global), never `document.createElement()` / `doc.createElement()` /
  `createDocumentFragment()`. Elements created globally move into a pop-out window's document when inserted there.
  Enforced by lint.

## Build and test
- `npm install`, then `npm run dev` (watch + deploy into the vault) or `npm run build`.
- The target vault comes from `OBSIDIAN_VAULT` or the git-ignored file `.vault` (first line = vault path);
  `scripts/deploy.mjs` copies `main.js`, `manifest.json`, `styles.css` to `<vault>/.obsidian/plugins/audio-deck/`.
- After deploying, the user has to turn the plugin off and on in Obsidian. The UI and the audio playback are not
  covered by the unit tests: describe what was verified and what still needs a check in Obsidian.
  `npm run check-buttons` and `npm run check-playback` (after `npm run build`) check the sound buttons and playback
  cases in a real Obsidian with the demo vault.
- `npm run lint` runs ESLint with `eslint-plugin-obsidianmd`, the rule set of Obsidian's community plugin scanner.
  Keep it free of errors and warnings (`minAppVersion` is 1.13.0, so the declarative settings API is used and no
  API newer than that).
- Releases: `npm version patch|minor|major -m "Release %s: …"` (a descriptive message, never just the version)
  updates `package.json`, `manifest.json` and `versions.json`
  (`.npmrc` keeps the tag without a `v` prefix, as Obsidian requires);
  pushing the tag triggers `.github/workflows/release.yml`.
