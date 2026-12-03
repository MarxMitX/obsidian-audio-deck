import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { extractPlaylists, parsePlaylist } from '../src/playlist-parser';

describe('parsePlaylist', () => {
  test('reads name, entries and switches per category', () => {
    const pl = parsePlaylist([
      'Name: "Ambush in the ruins"',
      'Music: Exclusive, Continue, !Auto-play',
      '  - [[Epic Fight.mp3]]',
      '  - Audio/Music/Fight',
      'Ambiance:',
      '  - [[Rain.mp3]]',
      'SFX: Auto-play, Auto-remove',
      '  - [[Knife Slice.mp3]]',
    ].join('\n'));

    assert.equal(pl.name, 'Ambush in the ruins');
    assert.deepEqual(pl.groups.music.entries, ['[[Epic Fight.mp3]]', 'Audio/Music/Fight']);
    assert.deepEqual(pl.groups.music.modes, { exclusive: true, continuous: true, startOnAdd: false });
    assert.deepEqual(pl.groups.ambiance.entries, ['[[Rain.mp3]]']);
    assert.deepEqual(pl.groups.ambiance.modes, {});
    assert.deepEqual(pl.groups.sfx.modes, { startOnAdd: true, removeOnEnd: true });
    assert.deepEqual(pl.problems, []);
  });

  test('accepts the old switch names and category aliases', () => {
    const pl = parsePlaylist('Ambience: Start on add, Remove on end, Continuous\n- a.mp3\nEffects:\n- b.mp3');
    assert.deepEqual(pl.groups.ambiance.modes, { startOnAdd: true, removeOnEnd: true, continuous: true });
    assert.deepEqual(pl.groups.sfx.entries, ['b.mp3']);
  });

  test('reports unknown switches and lines', () => {
    const pl = parsePlaylist('- before any category\nMusic: Loop, Banana\nHello world\nConstructor:\n- x.mp3');
    assert.deepEqual(pl.problems, ['- before any category', 'Banana', 'Hello world', 'Constructor:']);
    assert.deepEqual(pl.groups.music.modes, { loop: true });
    // “Constructor:” is no category, so the entry still belongs to Music
    assert.deepEqual(pl.groups.music.entries, ['x.mp3']);
  });

  test('ignores empty lines and comments', () => {
    const pl = parsePlaylist('\n# comment\n%% note %%\nSFX:\n\n- a.mp3\n');
    assert.deepEqual(pl.groups.sfx.entries, ['a.mp3']);
    assert.deepEqual(pl.problems, []);
  });
});

describe('extractPlaylists', () => {
  test('finds all playlist blocks with the line of their fence', () => {
    const text = [
      '# Session',                       // 0
      '```audio-deck-playlist',          // 1
      'Music:',                          // 2
      '- a.mp3',                         // 3
      '```',                             // 4
      '```js',                           // 5
      'const x = 1;',                    // 6
      '```',                             // 7
      '~~~~audio-deck-playlist extra',   // 8
      'SFX:',                            // 9
      '- b.mp3',                         // 10
      '~~~~',                            // 11
    ].join('\n');
    assert.deepEqual(extractPlaylists(text), [
      { source: 'Music:\n- a.mp3\n', line: 1 },
      { source: 'SFX:\n- b.mp3\n', line: 8 },
    ]);
  });

  test('ignores languages that only start with the playlist language', () => {
    assert.deepEqual(extractPlaylists('```audio-deck-playlistx\nMusic:\n```\n'), []);
  });
});
