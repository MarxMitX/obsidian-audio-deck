# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [1.2.3] – 2026-12-05

### Fixed
- On a phone (or in a low panel), the categories of the panel no longer overlap: the panel scrolls instead.

## [1.2.2] – 2026-12-05

### Fixed
- A music file that cannot be played (broken, unsupported format) no longer stays in the list as playing when it
  was added paused: it is removed with a notice, like other sounds.
- *Continue* skips files that cannot be played instead of stopping; a list of broken files ends after one round.
- *Continue* follows the position in the list: a file listed twice in a playlist no longer jumps back.
- Playlists in callouts, quotes and lists are found: their card shows them as loaded, and the panel lists them.
- Playlist cards follow file changes: deleted files are shown as missing, new files in listed folders appear.
- Renaming or moving an audio file keeps its sound in the list (state of tiles and buttons) and its volume and mute.
- Settings changed just before the plugin is turned off or Obsidian is closed are saved.
- The cache of decoded sounds no longer miscounts its size when several sounds load at once.

## [1.2.1] – 2026-12-04

### Changed
- Sound buttons and links are created with Obsidian's DOM helpers, as the community plugin review asks for; no
  change in behaviour.

## [1.2.0] – 2026-12-04

### Added
- Sound buttons in notes: links like `[Rain](audio-deck:ambiance:Rain.mp3)` become buttons in reading view and live
  preview, also in callouts and tables; without a category they play as SFX.
- Image buttons: a sound link with an image as label (`[![Goblin|60](Goblin.png)](audio-deck:Goblin Laugh.mp3)` or
  `[![[Goblin.png|60]]](audio-deck:Goblin Laugh.mp3)`) shows the image.
- `audio-deck-hidden:` links keep their look (text or image link) and play their sound when clicked.
- `audio-deck-buttons` code blocks with a row of buttons, written like playlist entries.
- `obsidian://audio-deck?ambiance=Rain.mp3` plays a sound from other plugins (e.g. Meta Bind buttons) and apps.
- Buttons show whether their sound is playing or paused; the entries of playlist cards are such buttons now (with
  middle-click and tooltip like the tiles).

### Changed
- Playlist entries without `[[ ]]` may be file names too, not only paths from the vault root.
- Categories in playlists are optional: entries before the first category line are SFX (like in button blocks).
- A click on a sound that is already in the list adds it once more only in SFX with Auto-remove (overlapping
  effects); Music and Ambiance toggle play / pause also with Auto-remove, and Continue no longer adds a listed track
  twice.

## [1.1.0] – 2026-12-04

First public version. Requires Obsidian 1.13.0 or later.

### Added
- Sidebar panel split into Music, Ambiance and SFX, each with its own root folder, folder dropdown (nested folders),
  filter, tiles and active list.
- Active elements with play/pause, remove, seek bar, volume and mute.
- Switches per category: Auto-play, Auto-remove, Exclusive, Loop, Continue (with locks between them).
- Fades per category; mute with remembered volume on master, category and sound level.
- Playlists as `audio-deck-playlist` code blocks in notes, with a card in the note, a playlist bar in the panel and
  a switch between playlist and folders per category.
- Simple mode with fixed default switches and a reduced panel.
- Names shortened at the front; tiles keep up to three lines; keeps clear of Obsidian's status bar.
- Settings built with Obsidian's declarative settings API, so they can be found in the search of Obsidian's settings.
- Only the root folders of the categories are read, never the whole vault.
- Release files come with a GitHub build provenance attestation.
