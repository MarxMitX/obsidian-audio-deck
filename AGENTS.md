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
| `src/library.ts` | `Library`: index of audio files per category root, folder lookups |
| `src/playlists.ts` | `PlaylistManager`: resolving playlist blocks, loaded playlist, playlists of the open note, code block cards |
| `src/playlist-parser.ts` | Pure parser for the `audio-deck-playlist` code block |
| `src/settings-tab.ts` | Settings tab (declarative settings API: `getSettingDefinitions()`, keys mapped to settings in `createFields()`) |
| `src/i18n.ts` | All UI texts (`T`). Never hard-code UI strings elsewhere |
| `src/constants.ts`, `src/types.ts`, `src/utils.ts` | Constants and defaults, shared types, small helpers |
| `test/*.test.ts` | Unit tests (Node test runner, bundled by `scripts/test.mjs`); only for modules without Obsidian runtime dependencies |
| `styles.css` | All styles, scoped under `.audio-deck` (panel) and `.ad-pl-card` (cards in notes), ordered by area |

## Behaviour rules (keep consistent)
- Internal switch keys differ from the labels: `startOnAdd` = *Auto-play*, `removeOnEnd` = *Auto-remove*,
  `continuous` = *Continue*, plus `exclusive` and `loop`. Keep the internal keys stable, they are stored in `data.json`
  and used in playlist blocks (old names are accepted by the parser as aliases).
- Locks: *Loop* locks *Continue* and *Auto-remove*; *Continue* needs *Exclusive*. Locked switches count as off
  (`mode()` returns the effective switches); the stored values stay unchanged.
- *Continue* always picks the next element of the **visible** list of the category (loaded playlist or selected
  folder, narrowed by the filter) and wraps around endlessly. `AudioDeckPlugin.visibleItems()` is the single source
  of that list; the panel renders its tiles from it too.
- New settings must be added to `AudioDeckSettings`, `defaultSettings()` and `loadSettings()` (the compiler enforces
  the last one, because `loadSettings()` lists every field); settings shown in the tab also get a `Key` and a `Field`
  in `settings-tab.ts`.
- Simple mode: fixed `DEFAULT_MODES`, master/category volume and mutes are ignored, playlist switches are ignored.
- Playlists are identified by note path + index of the block in the note, never by name alone.
- Names are shortened at the front (`…specific part`) by `fitAll()` / `shorten()` in the view, not by CSS.
- Selection tiles must not change their font weight when active (it would break the shortening): use background tints.
- No inline styles: dynamic values are passed as CSS variables with `setCssProps()` (`--ad-tile-min`,
  `--ad-bottom-space`, `--ad-progress`); everything else is in `styles.css`.
- Follow the Obsidian plugin guidelines (sentence case in UI texts, no “General” settings heading, no default hotkeys,
  no `innerHTML`, clean up everything via `register*()`).

## Build and test
- `npm install`, then `npm run dev` (watch + deploy into the vault) or `npm run build`.
- The target vault comes from `OBSIDIAN_VAULT` or the git-ignored file `.vault` (first line = vault path);
  `scripts/deploy.mjs` copies `main.js`, `manifest.json`, `styles.css` to `<vault>/.obsidian/plugins/audio-deck/`.
- After deploying, the user has to turn the plugin off and on in Obsidian. The UI and the audio playback are not
  covered by automated tests: describe what was verified and what still needs a check in Obsidian.
- `npm run lint` runs ESLint with `eslint-plugin-obsidianmd`, the rule set of Obsidian's community plugin scanner.
  Keep it free of errors and warnings (`minAppVersion` is 1.13.0, so the declarative settings API is used and no
  API newer than that).
- Releases: `npm version patch|minor|major` updates `package.json`, `manifest.json` and `versions.json`
  (`.npmrc` keeps the tag without a `v` prefix, as Obsidian requires);
  pushing the tag triggers `.github/workflows/release.yml`.
