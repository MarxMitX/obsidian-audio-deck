# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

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
