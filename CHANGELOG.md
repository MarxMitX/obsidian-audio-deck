# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] – 2026-12-03

### Added
- The settings can be found in the search of Obsidian's settings.

### Changed
- Requires Obsidian 1.13.0 or later (was 1.5.7). The settings tab uses Obsidian's declarative settings API, the folder
  fields use Obsidian's own folder suggestions.
- The audio index only reads the root folders of the categories instead of listing all files of the vault.
- Release files come with a GitHub build provenance attestation.

### Fixed
- Tiles keep their height (up to three lines) when a category has more tiles than fit; before, the rows were squeezed
  and the names cut off at the top and bottom.

## [1.0.0] – 2026-12-03

First public version.

### Added
- Sidebar panel split into Music, Ambiance and SFX, each with its own root folder, folder dropdown (nested folders),
  filter, tiles and active list.
- Active elements with play/pause, remove, seek bar, volume and mute.
- Switches per category: Auto-play, Auto-remove, Exclusive, Loop, Continue (with locks between them).
- Fades per category; mute with remembered volume on master, category and sound level.
- Playlists as `audio-deck-playlist` code blocks in notes, with a card in the note, a playlist bar in the panel and
  a switch between playlist and folders per category.
- Simple mode with fixed default switches and a reduced panel.
- Names shortened at the front; keeps clear of Obsidian's status bar.
