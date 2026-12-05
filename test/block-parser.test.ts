import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { entryAlias, entryText, extractPlaylists, parseButtons, parsePlaylist } from '../src/block-parser';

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

  test('entries before any category are SFX', () => {
    const pl = parsePlaylist('Name: Quick\n- [[Door Creak.mp3]]\n- Fireball.mp3\nMusic:\n- a.mp3');
    assert.equal(pl.name, 'Quick');
    assert.deepEqual(pl.groups.sfx.entries, ['[[Door Creak.mp3]]', 'Fireball.mp3']);
    assert.deepEqual(pl.groups.music.entries, ['a.mp3']);
    assert.deepEqual(pl.problems, []);
  });

  test('reports unknown switches and lines', () => {
    const pl = parsePlaylist('Music: Loop, Banana\nHello world\nConstructor:\n- x.mp3');
    assert.deepEqual(pl.problems, ['Banana', 'Hello world', 'Constructor:']);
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

  test('finds blocks in callouts, quotes and lists', () => {
    const text = [
      '> [!note] Scene',                 // 0
      '> ```audio-deck-playlist',        // 1
      '> Music:',                        // 2
      '> - a.mp3',                       // 3
      '> ```',                           // 4
      '- Item',                          // 5
      '  ```audio-deck-playlist',        // 6
      '  - b.mp3',                       // 7
      '  ```',                           // 8
      '> > ```audio-deck-playlist',      // 9
      '> > - c.mp3',                     // 10
      'After the quote',                 // 11: the quote ended, so did the block
    ].join('\n');
    assert.deepEqual(extractPlaylists(text), [
      { source: 'Music:\n- a.mp3\n', line: 1 },
      { source: '- b.mp3\n', line: 6 },
      { source: '- c.mp3\n', line: 9 },
    ]);
  });

  test('skips playlist blocks shown as examples inside other code blocks', () => {
    const text = '````markdown\n```audio-deck-playlist\n- a.mp3\n```\n````\n```audio-deck-playlist\n- b.mp3\n```';
    assert.deepEqual(extractPlaylists(text), [{ source: '- b.mp3\n', line: 5 }]);
  });
});

describe('parseButtons', () => {
  test('entries in order; before a category they are SFX', () => {
    const parsed = parseButtons([
      '- [[Door.ogg]]',
      '  - Thunder.mp3',
      '# a comment',
      'Music:',
      '  - [[Epic Fight.mp3|Fight!]]',
      'Ambience:',
      '- Audio/Ambiance/Rain.mp3',
      'SFX:',
      '- Bell.mp3',
    ].join('\n'));
    assert.deepEqual(parsed.entries, [
      { group: 'sfx', entry: '[[Door.ogg]]' },
      { group: 'sfx', entry: 'Thunder.mp3' },
      { group: 'music', entry: '[[Epic Fight.mp3|Fight!]]' },
      { group: 'ambiance', entry: 'Audio/Ambiance/Rain.mp3' },
      { group: 'sfx', entry: 'Bell.mp3' },
    ]);
    assert.deepEqual(parsed.problems, []);
  });

  test('a name and switches do not belong into a button block', () => {
    const parsed = parseButtons('Name: Quick\nMusic: Loop\n- a.mp3\nLoop: yes');
    assert.deepEqual(parsed.problems, ['Name: Quick', 'Music: Loop', 'Loop: yes']);
    assert.deepEqual(parsed.entries, [{ group: 'music', entry: 'a.mp3' }]);
  });
});

describe('entries', () => {
  test('alias and readable text', () => {
    assert.equal(entryAlias('[[Epic Fight.mp3|Fight!]]'), 'Fight!');
    assert.equal(entryAlias('[[Epic Fight.mp3]]'), null);
    assert.equal(entryAlias('Epic Fight.mp3'), null);
    assert.equal(entryText('[[Audio/Epic Fight.mp3|Fight!]]'), 'Audio/Epic Fight.mp3');
    assert.equal(entryText('Epic Fight.mp3'), 'Epic Fight.mp3');
  });
});
