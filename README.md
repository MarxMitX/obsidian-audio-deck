# Audio Deck

A sidebar soundboard for [Obsidian](https://obsidian.md), made for game masters of tabletop role-playing games.
Audio Deck plays **music**, **ambiance** and **sound effects** from the audio files in your vault – sorted in
folders as deep as you like, with fades, loops, playlists and sound buttons written into your session notes, and a
compact panel that stays out of the way while you run the game.

![Audio Deck next to a session note with sound buttons and playlists](docs/images/overview.png)

## Contents

- [Features](#features)
- [Installation](#installation)
- [Quick start](#quick-start)
- [The panel at a glance](#the-panel-at-a-glance)
- [Using the panel](#using-the-panel)
- [Switches](#switches)
- [Playlists](#playlists)
- [Sound buttons](#sound-buttons)
- [Simple mode](#simple-mode)
- [Commands](#commands)
- [Settings](#settings)
- [Tips for organising your audio files](#tips-for-organising-your-audio-files)
- [Troubleshooting](#troubleshooting)
- [Privacy](#privacy)
- [Development](#development)
- [License](#license)

## Features

- **Three categories at the same time**: the sidebar is split into *Music*, *Ambiance* and *SFX*, each with its own
  root folder, volume and behaviour.
- **Folders at any depth**: sort your sounds the way you think – `Places/Forest/Night/Wolves` is as easy to reach as
  `Battle`. Every folder with audio files becomes an entry of the dropdown, on any level
  (see [Folders at any depth](#folders-at-any-depth)).
- **Active lists** with play/pause, seek bar, per-sound volume and mute.
- **Switches per category**: *Auto-play*, *Auto-remove*, *Exclusive*, *Loop*, *Continue*.
- **Fades** when starting, stopping, pausing and switching.
- **Mute with memory** on every level: the volume is kept when you unmute.
- **Playlists in your notes**: prepare the sounds of a scene in a code block and load them with one click.
- **Sound buttons in your notes**: play a single sound from a link, an image or a button block – in text, callouts
  and tables; or keep the link as it is and let it play when clicked.
- **Simple mode** with sensible fixed defaults for a minimal panel.
- Gapless loops for short files, streaming for long music files.
- Long names are shortened at the front (`…Forest - Night`), where file names are usually most specific.

## Installation

### From the community plugins

1. Open *Settings → Community plugins* and turn off *Restricted mode* if necessary.
2. Click *Browse*, search for **Audio Deck** and click *Install*, then *Enable*.

### With BRAT (beta versions)

Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin, choose *Add beta plugin* and enter the
URL of this repository.

### Manually

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](../../releases/latest).
2. Copy them into the folder `<your vault>/.obsidian/plugins/audio-deck/` (create it if needed).
3. Reload Obsidian and enable **Audio Deck** under *Settings → Community plugins*.

## Quick start

1. Put your audio files into folders of your vault, for example:
   ```
   Audio/
   ├── Music/      Battle/, Tavern/, Travel/, …
   ├── Ambiance/   Weather/Rain/, Places/Forest/Night/, City/Market/, …
   └── SFX/        Weapons/Swords/, Magic/Fire/, Creatures/Goblins/, …
   ```
   Folders can be nested as deep as you like – each one with audio files becomes an entry of the dropdown.
2. Open *Settings → Audio Deck* and set the **root folder** of each category
   (`Audio/Music`, `Audio/Ambiance`, `Audio/SFX`). Typing shows matching folders.
3. Open the panel with the **♪ icon** in the left ribbon or the command **Audio Deck: Open panel**.
   It opens in the right sidebar; you can drag it anywhere.
4. In a category, choose a folder from the dropdown and click a tile.
   - *Music* and *Ambiance* add the sound **paused** to the active list – press ▶ to start it.
   - *SFX* plays the sound **immediately**.
5. Use the volume sliders and the ■ / 🗑 buttons to control what is playing.

## The panel at a glance

<img src="docs/images/panel.png" alt="The Audio Deck panel with numbered parts" width="320">

| | Part | What it does |
|---|---|---|
| 1 | Master row | Master mute and volume, **stop all** (■), **remove all** (🗑). |
| 2 | Playlist bar | The loaded playlist (with ✕ to unload) and the playlists of the open note. Hidden when empty. |
| 3 | Category header | Number of active sounds, category mute and volume, stop (■) and remove all (🗑) of this category. |
| 4 | Controls | Folder dropdown (or the name of the loaded playlist), filter box, and – with a playlist loaded – the button to switch between playlist and folders. |
| 5 | Selection tiles | The files of the chosen folder or playlist. |
| 6 | Switches | How this category behaves (see [Switches](#switches)). |
| 7 | Active list | The sounds you added: playing or paused. |

## Using the panel

### Choosing sounds

- The **dropdown** lists every folder below the root folder that contains audio files, with the number of files.
  `(all)` shows every file below the root folder, `(root folder)` the files directly in it.
- The **filter box** narrows the tiles down by name and subfolder, e.g. `rain` or `night`.
- Each category remembers its folder.

### Folders at any depth

The root folder of a category is not limited to one level of subfolders: sort your sounds into as many levels as
your collection needs. Every folder that contains audio files – on any level – becomes its own entry of the
dropdown, named by its path below the root folder:

```
Audio/Ambiance/                    Dropdown
├── Places/
│   ├── Forest/                    Places/Forest              · 3
│   │   ├── Birds.mp3
│   │   ├── Wind.mp3
│   │   ├── Stream.mp3
│   │   └── Night/                 Places/Forest/Night        · 2
│   │       ├── Owls.mp3
│   │       └── Wolves Distant.mp3
│   └── Dungeon/
│       └── Cave/                  Places/Dungeon/Cave        · 1
│           └── Dripping Cave.mp3
└── Weather/
    └── Rain/                      Weather/Rain               · 2
        ├── Rain Light.mp3
        └── Rain Heavy.mp3
```

- A folder shows the files directly in it; its subfolders are entries of their own. Folders that only hold other
  folders (`Places`, `Weather`) do not clutter the list.
- The folders only sort your sounds. How a sound plays is decided by its category and its switches, not by the
  folder, so you can sort by place, mood, scene or anything else.
- To search across all levels, choose `(all)` and type into the filter box: it matches the folder path too, so
  `forest` finds everything below `Places/Forest`, and `night` the night sounds of every place.
- In a [playlist](#playlists), a folder entry adds all audio files below it, including its subfolders.
### Tiles

| Action | Result |
|---|---|
| **Click** a tile | Adds the sound to the active list – playing if *Auto-play* is on, otherwise paused. If the sound is already in the list, the click toggles play / pause. |
| **Middle-click** a tile | The same with the opposite start behaviour: adds it playing when *Auto-play* is off, paused when it is on. |
| Hover a tile | Shows the path and what a click will do. |

A tile is **tinted** while its sound is playing and has a **dashed border** while it is paused in the active list.
In *SFX* with *Auto-remove* on, every click adds a new instance, so effects can overlap.

### Active list

Every added sound gets a small card:

| Control | Function |
|---|---|
| ⏵ / ⏸ | Play or pause (with the fade duration of the category). |
| ✕ | Remove the sound from the list. |
| Progress bar | Shows position and length. **Click or drag** to jump within the file. |
| 🔉 and slider | Mute and volume of this sound. The volume is remembered per file. |

The list grows with its content up to two rows, then it scrolls. Finished sounds stay in the list (back at the
start, paused) unless *Auto-remove* is on.

### Volume and mute

The volume of a sound is **master × category × sound**. Each level has a speaker button: clicking it mutes that
level and keeps the slider value, clicking again restores it. **Double-click** a slider to reset it to 100 %.

### Stop and remove

- **■ Stop** fades out all sounds of a category (or all categories in the master row) and rewinds them to the
  start. They stay in the list, ready to be started again – unless *Auto-remove* is on, then they are removed.
- **🗑 Remove all** fades them out and clears the list.

## Switches

Each category has five switches above its active list:

| Switch | When on |
|---|---|
| **Auto-play** | Added sounds start immediately. When off, they are added paused, so you can prepare a scene. |
| **Auto-remove** | Sounds disappear from the list when they have finished or are stopped. |
| **Exclusive** | Only one sound plays at a time. Starting another one fades the previous one out (it stays in the list, paused – or is removed with *Auto-remove*). |
| **Loop** | A finished file starts again. Ambiance and SFX files up to the size set in the settings loop without a gap. |
| **Continue** | When a file has finished, the next file of the **visible list** starts – the loaded playlist or the selected folder, including the filter. After the last one, the first one follows, endlessly. Files that cannot be played are skipped. |

Some combinations do not make sense, so switches lock each other (shown dimmed; clicking explains why):

- **Loop** locks *Continue* and *Auto-remove* (a looping file never ends).
- **Continue** needs *Exclusive* (only one sound may play at a time).

### Defaults and typical setups

| Category | Default | Typical use |
|---|---|---|
| Music | Exclusive, Continue | Background music that keeps going and cross-fades when you pick another track. |
| Ambiance | Loop | Several layers at once, e.g. rain + wind + distant wolves, each looping. |
| SFX | Auto-play, Auto-remove | One-shot effects that play on click, overlap and disappear when done. |

Other ideas: turn on *Loop* for Music to repeat one boss theme; turn on *Exclusive* for Ambiance to switch between
locations with a cross-fade.

## Playlists

A playlist collects the sounds of a scene, encounter or location in a note – typically in your session
preparation – and loads them into the panel with one click.

### 1. Write the playlist

Add a code block with the language `audio-deck-playlist` to any note:

````markdown
```audio-deck-playlist
Name: "Ambush in the ruins"
Music: Exclusive, Continue
  - [[Epic Fight.mp3]]
  - [[Ruins.mp3]]
Ambiance: Loop
  - [[Wind in the ruins.mp3]]
  - Audio/Ambiance/Rain
SFX: Auto-play, Auto-remove
  - [[Arrow Hit.mp3]]
  - [[Sword Clash.mp3]]
```
````

| Line | Meaning |
|---|---|
| `Name: "…"` | Optional. Without a name, the playlist is named after the note. |
| `Music:` / `Ambiance:` / `SFX:` | Starts a category. Optional switches may follow after the colon. Entries before the first category line are SFX. |
| `- [[File.mp3]]` | An audio file, linked like any other file in Obsidian (by name; the path is only needed if the name is not unique). |
| `- File.mp3` | The same without brackets: a file by name. |
| `- Path/from/the/vault/root` | A file, or a **folder**: all audio files inside it (including subfolders) are added. |
| `# …` | A comment line. |

**Switches in a playlist** are applied when it is loaded: listed switches are turned on, switches with `!` are
turned off (`Music: Exclusive, !Auto-play`), all others stay as they are. They are optional – leave them out to
keep your current settings.

### 2. Load it

In reading view and live preview, the block is shown as a **card** with all entries per category:

![Playlist cards in a note: the loaded one is highlighted](docs/images/playlist-card.png)

- Click **Load into Audio Deck** to load it. The card is highlighted while it is loaded.
- The entries are [sound buttons](#sound-buttons): a click adds that sound, just like clicking its tile in the panel,
  and they are tinted while their sound plays and dashed while it is paused.
- Entries that cannot be found are shown crossed out; lines that are not understood are listed below the card.

The **playlist bar** in the panel also shows the playlists of the currently open note (▷) – click one to load it.
Several playlists with the same name in one note are numbered, e.g. `Session 12 (1)`, `Session 12 (2)`.

### 3. Play from it

In each category that has entries in the playlist, the dropdown is replaced by the **playlist name** and the tiles
show the playlist's entries. Everything else works as before.

- **Switch to folders** with the button left of the playlist name to add something spontaneously; switch back with
  the same button. The active list is not affected by switching.
- *Continue* follows the playlist order while the playlist is shown.
- **Unload** the playlist with ✕ in the playlist name or in the playlist bar, or with the command
  *Unload playlist*. Playing sounds keep playing.

The loaded playlist is remembered when you switch notes or restart Obsidian. When you edit its block, the loaded
playlist follows the changes.

## Sound buttons

Buttons in your notes play a single sound – like a click on its tile in the panel, with the switches of its
category. They are tinted while the sound is playing and dashed while it is paused; a middle-click works like on the
tiles.

![Sound buttons in a note: in the text, a callout, a table and a button block](docs/images/buttons.png)

### Sound links

A Markdown link with an `audio-deck:` target becomes a button, wherever Obsidian renders Markdown – in text, lists,
callouts and tables, in reading view and live preview:

```markdown
[Rain](audio-deck:ambiance:Rain Heavy.mp3)
[Door](audio-deck:Door Creak.mp3)
[Battle](audio-deck:music:Audio/Music/Battle/Epic Fight.mp3)
```

| Part | Meaning |
|---|---|
| `ambiance:` | The category: `music`, `ambiance` or `sfx`. Without a category (or with an empty one, `audio-deck::Door Creak.mp3`) the sound plays as SFX. |
| `Rain Heavy.mp3` | The file, like a playlist entry: by name, or as a path from the vault root if the name is not unique. |
| `[Rain]` | The label of the button. Leave it empty (`[](…)`) to show the file name. |

Spaces in the file name can be written as they are (`<audio-deck:…>` and `%20` work too). In live preview, clicking a
button plays it; to edit the link, click next to it or move the cursor into it with the arrow keys.

### Image buttons

With an image as the label, the button shows the image – e.g. portraits of creatures that play their sound. Both ways
Obsidian writes images work:

```markdown
[![Goblin|60](Goblin.png)](audio-deck:Goblin Laugh.mp3)
[![[Wolf.png|60]]](audio-deck:Wolf Howl.mp3)
```

The image is found like any image in Obsidian (by name, by path, or a URL). `|60` sets the width (`|60x40` width and
height); without a size, the image is 64 px high. The alt text (`Goblin`) is shown in the tooltip; if the image is
not found, the button shows the alt text (or the file name) instead.

### Links without a button

With `audio-deck-hidden:` instead of `audio-deck:`, a link keeps its usual look – a text link or the plain image – and
plays its sound when clicked, also with a middle-click:

```markdown
The bard hums [a tavern song](audio-deck-hidden:music:Drunken Bard.mp3).
[![[Goblin.png|60]]](audio-deck-hidden:Goblin Laugh.mp3)
```

These links do not show whether the sound is playing. In reading view they get the classes `ad-sound-link` and
`is-active` / `is-paused`, so a CSS snippet can style them.

### Button block

A code block with the language `audio-deck-buttons` shows a row of buttons. Entries are written like in a playlist –
with `[[…]]`, Obsidian suggests the file names while you type:

````markdown
```audio-deck-buttons
- [[Sword Clash.mp3]]
- Fireball.mp3
- [[Healing Spell.mp3|Heal]]
Music:
- [[Dragon Attack.mp3]]
```
````

Like in a playlist, entries before the first category line play as SFX, and `Music:`, `Ambiance:` and `SFX:` set the
category of the entries that follow. The alias of a link (`|Heal`) becomes the label. Unlike a playlist, a button
block has no name and no switches, and its entries are single files, not folders.

### From other plugins and apps

`obsidian://audio-deck?ambiance=Rain%20Heavy.mp3` plays a sound like a button. The parameter is the category
(`music`, `ambiance`, `sfx`; `file` plays as SFX), its value the file like in a playlist entry. Use it as a link in a
note, in a button of another plugin, or from an app outside Obsidian (e.g. a Stream Deck; add
`&vault=<vault name>` if you have several vaults). For example with
[Meta Bind](https://github.com/mProjectsCode/obsidian-meta-bind-plugin):

````markdown
```meta-bind-button
label: Rain
style: default
actions:
  - type: open
    link: obsidian://audio-deck?ambiance=Rain%20Heavy.mp3
```
````

## Simple mode

For game masters who just want to click sounds. Turn it on at the top of the settings. The panel then hides:

- master and category volume, mute, stop and remove buttons,
- the switches,
- the filter boxes,
- the playlist bar.

<img src="docs/images/simple-mode.png" alt="The panel in simple mode" width="300">

The switches are fixed to the [defaults](#defaults-and-typical-setups), and master and category volume count as
100 %. Each sound in the active list keeps its own volume slider. Playlists can still be loaded from their card in
the note; their switches are ignored. Your own settings are kept and apply again when you turn simple mode off.

## Commands

All commands can be bound to hotkeys under *Settings → Hotkeys* (search for “Audio Deck”).

| Command | Function |
|---|---|
| Open panel | Opens (or reveals) the Audio Deck panel. |
| Stop all | Fades out and rewinds everything. |
| Remove all elements | Fades out and clears all active lists. |
| Stop Music / Ambiance / SFX | Like ■ in the category header. |
| Remove all Music / Ambiance / SFX elements | Like 🗑 in the category header. |
| Unload playlist | Unloads the loaded playlist. |

## Settings

<img src="docs/images/settings-1.png" alt="Audio Deck settings: simple mode and categories" width="49%"> <img src="docs/images/settings-2.png" alt="Audio Deck settings: advanced" width="49%">

| Setting | Description | Default |
|---|---|---|
| Simple mode | Reduced panel with fixed switches, see [Simple mode](#simple-mode). | off |
| Root folder (per category) | Folder whose subfolders appear in the dropdown. | – |
| Fade duration (per category) | Fade in / out in milliseconds; `0` = instant. | 3000 / 2000 / 0 |
| File extensions | File types treated as audio. | `mp3, ogg, wav, m4a, flac` |
| Tile width | Minimum width of a tile in pixels. | 110 |
| Seamless loops up to file size | Ambiance and SFX files up to this size (MB) are decoded into memory for gapless loops; larger files and all music are streamed. | 10 |
| Keep clear of the status bar | Leaves room where Obsidian's status bar covers the panel. | on |
| Extra space at the bottom | Additional free space below the panel (px), e.g. for themes. | 0 |

## Tips for organising your audio files

- **One folder per mood or place**: the dropdown is your main navigation, so folders like `Battle`, `Tavern`,
  `Forest at night` work better than one big folder. Group them as deep as it helps (`Places/Forest/Night`); the
  filter finds them by any part of the path.
- **Short, specific file names**: names are shortened at the front, so put the distinctive part at the end or keep
  names short (`Wolves Distant`, `Rain Heavy`).
- **Loops**: ambiance files that are meant to loop should be cut seamlessly. Files up to the size set in
  *Seamless loops up to file size* loop without any gap.
- **Formats**: MP3 and OGG are compact and work everywhere. Very long music files are no problem, they are
  streamed.
- **Version control / sync**: audio files are large – consider excluding them from Git or sync services if needed.

## Troubleshooting

| Problem | Solution |
|---|---|
| “No root folder set” | Set the root folder of the category in the settings. |
| “No audio files found” | Check the root folder path and the *File extensions* setting. |
| A playlist entry or sound button is crossed out | The link or path does not point to an existing audio file. Check spelling and extension; the tooltip shows what was not found. |
| A sound link stays a plain link | Check the start of the target: `audio-deck:` (a button) or `audio-deck-hidden:` (a link that plays). |
| A line is listed below the playlist card | It is not understood: check the category names (`Music`, `Ambiance`, `SFX`) and switch names. |
| No sound at all | Check master, category and sound volume and the mute buttons (a muted level shows a red, crossed-out speaker). Simple mode ignores master and category volume. |
| Panel content is hidden behind the status bar | Turn on *Keep clear of the status bar* or set *Extra space at the bottom*. |
| A loop has a short gap | The file is larger than *Seamless loops up to file size*; raise the value or shorten the file. |

## Privacy

Audio Deck works completely offline. It only reads audio files and notes in your vault, makes no network requests
and collects no data. Its settings are stored in the plugin folder of your vault (`data.json`).

## Development

Requirements: Node.js 22 or newer.

```bash
npm install
npm run dev         # watch mode: rebuilds on every change and copies the plugin into your vault
npm run build       # type check + production build (main.js)
npm run lint        # ESLint with Obsidian's official plugin rules
npm test            # unit tests (block and sound link parsers)
npm run deploy      # build and copy into your vault once
npm run screenshots # rebuild the demo vault and retake the README screenshots (after npm run build)
npm run listing-screenshots # screenshots for the plugin directory, desktop and mobile (after npm run build)
npm run check-buttons # check the sound buttons in a real Obsidian with the demo vault (after npm run build)
npm run check-playback # check playback cases (broken files, Continue, renames) in a real Obsidian (after npm run build)
```

The target vault is read from the environment variable `OBSIDIAN_VAULT` or from a file `.vault` in the project root
(first line: absolute path of the vault, git-ignored). The plugin is copied to `<vault>/.obsidian/plugins/audio-deck/`.
After copying, turn the plugin off and on again in Obsidian (or use the *Hot Reload* plugin).

The screenshots in `docs/images/` are taken in a real Obsidian: `scripts/demo-vault.mjs` builds a demo vault in
`.demo-vault/` (silent audio files generated with `ffmpeg`, session notes with playlists and sound buttons), and
`scripts/screenshots.mjs` opens it with a separate profile in `.demo-profile/` and saves the images.
`scripts/listing-screenshots.mjs` saves the screenshots for Obsidian's plugin directory to `docs/listing/`:
an overview and four features, for desktop (1200×800) and for mobile (900×1600, in Obsidian's mobile emulation).
`scripts/obsidian-demo.mjs` starts and drives Obsidian, also for `scripts/check-buttons.mjs` and
`scripts/check-playback.mjs`. It uses the Flathub
package by default; set `OBSIDIAN_CMD` (e.g. `OBSIDIAN_CMD=obsidian`) for another installation.
`npm run demo-vault` builds only the vault, e.g. to try the plugin by hand.

### Project structure

| Path | Content |
|---|---|
| `src/main.ts` | Plugin class: settings, commands, switches, playback control |
| `src/engine.ts`, `src/sound.ts` | Audio engine and a single sound in an active list (`<audio>` streaming or decoded buffer) |
| `src/view.ts` | The sidebar panel |
| `src/library.ts` | Index of the audio files per category |
| `src/block-parser.ts` | Parser for playlist and button blocks |
| `src/playlists.ts` | Playlist blocks: resolving, loading, cards |
| `src/buttons.ts`, `src/sound-link-parser.ts`, `src/sound-link-editor.ts` | Sound buttons: links (text and images), button blocks, `obsidian://audio-deck`, live preview |
| `src/settings-tab.ts` | Settings tab |
| `src/i18n.ts` | All UI texts (English; more languages can be added) |
| `src/constants.ts`, `src/types.ts`, `src/utils.ts` | Constants and defaults, shared types, small helpers |
| `test/` | Unit tests for the modules without Obsidian dependencies (Node test runner) |
| `styles.css` | Styles |

### Release

```bash
# or minor / major: updates package.json, manifest.json and versions.json, commits and tags e.g. 1.0.1
npm version patch -m "Release %s: <what changed>"
git push --follow-tags
```

The GitHub workflow lints, tests and builds the plugin and creates a **draft** release with `main.js`,
`manifest.json` and `styles.css`; publish it on GitHub. Notable changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
