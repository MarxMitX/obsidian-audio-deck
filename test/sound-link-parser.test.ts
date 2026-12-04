import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findSoundLinks, matchLinkTail, parseLinkImage, parseSoundHref } from '../src/sound-link-parser';

describe('parseSoundHref', () => {
  test('reads category and file', () => {
    assert.deepEqual(parseSoundHref('audio-deck:ambiance:Rain.mp3'), { group: 'ambiance', target: 'Rain.mp3', hidden: false });
    assert.deepEqual(parseSoundHref('audio-deck:Music:Audio/Music/Epic Fight.mp3'),
      { group: 'music', target: 'Audio/Music/Epic Fight.mp3', hidden: false });
  });

  test('without or with an empty category it is SFX', () => {
    assert.deepEqual(parseSoundHref('audio-deck:Door.ogg'), { group: 'sfx', target: 'Door.ogg', hidden: false });
    assert.deepEqual(parseSoundHref('audio-deck::Door.ogg'), { group: 'sfx', target: 'Door.ogg', hidden: false });
  });

  test('decodes percent-encoded targets and accepts category aliases', () => {
    assert.deepEqual(parseSoundHref('audio-deck:ambience:Light%20rain.mp3'), { group: 'ambiance', target: 'Light rain.mp3', hidden: false });
    assert.deepEqual(parseSoundHref('audio-deck:fx:100%.mp3'), { group: 'sfx', target: '100%.mp3', hidden: false });
  });

  test('audio-deck-hidden: the same, the link keeps its look', () => {
    assert.deepEqual(parseSoundHref('audio-deck-hidden:ambiance:Rain.mp3'), { group: 'ambiance', target: 'Rain.mp3', hidden: true });
    assert.deepEqual(parseSoundHref('Audio-Deck-Hidden:Door.ogg'), { group: 'sfx', target: 'Door.ogg', hidden: true });
    assert.equal(parseSoundHref('audio-deck-other:Door.ogg'), null);
  });

  test('reports unknown categories and missing files; ignores other links', () => {
    assert.deepEqual(parseSoundHref('audio-deck:voice:Hello.mp3'), { error: 'category', category: 'voice', hidden: false });
    assert.deepEqual(parseSoundHref('audio-deck:sfx:'), { error: 'empty', hidden: false });
    assert.equal(parseSoundHref('https://example.com'), null);
    assert.equal(parseSoundHref('ttrpg-sound:Rain.ogg'), null);
  });
});

describe('findSoundLinks', () => {
  test('finds bare, angle-bracket and titled links with their offsets', () => {
    const text = 'Go [Rain](audio-deck:ambiance:Rain.mp3) and [Door](<audio-deck:Creaky door.ogg>) '
      + '[Bell](audio-deck:sfx:Bell.mp3 "a title") [web](https://example.com)';
    const links = findSoundLinks(text);
    assert.deepEqual(links.map((l) => [l.label, l.href]), [
      ['Rain', 'audio-deck:ambiance:Rain.mp3'],
      ['Door', 'audio-deck:Creaky door.ogg'],
      ['Bell', 'audio-deck:sfx:Bell.mp3'],
    ]);
    assert.equal(text.slice(links[0].from, links[0].to), '[Rain](audio-deck:ambiance:Rain.mp3)');
  });

  test('accepts spaces and balanced parentheses in bare targets', () => {
    const links = findSoundLinks('[A](audio-deck:Light rain (loop).mp3) [B](AUDIO-DECK:music:x.mp3)');
    assert.deepEqual(links.map((l) => l.href), ['audio-deck:Light rain (loop).mp3', 'AUDIO-DECK:music:x.mp3']);
  });

  test('finds links that keep their look', () => {
    const links = findSoundLinks('[Rain](audio-deck-hidden:ambiance:Rain Heavy.mp3) [![[Wolf.svg]]](<audio-deck-hidden:Wolf Howl.mp3>)');
    assert.deepEqual(links.map((l) => l.href), ['audio-deck-hidden:ambiance:Rain Heavy.mp3', 'audio-deck-hidden:Wolf Howl.mp3']);
    assert.deepEqual(matchLinkTail('](audio-deck-hidden:Door.ogg)'), { href: 'audio-deck-hidden:Door.ogg', length: 29 });
  });

  test('allows an empty label', () => {
    assert.deepEqual(findSoundLinks('[](audio-deck:Door.ogg)').map((l) => l.label), ['']);
  });
});

describe('image links', () => {
  test('finds links with an image as label', () => {
    const text = 'Who? [![Goblin|56](Goblin.svg)](<audio-deck:Goblin Laugh.mp3>) '
      + '[![[Wolf.svg|56]]](audio-deck:Wolf Howl.mp3) [![](<My image.png>)](audio-deck:music:x.mp3) [x](audio-deck:a.mp3)';
    assert.deepEqual(findSoundLinks(text).map((l) => [l.label, l.href]), [
      ['![Goblin|56](Goblin.svg)', 'audio-deck:Goblin Laugh.mp3'],
      ['![[Wolf.svg|56]]', 'audio-deck:Wolf Howl.mp3'],
      ['![](<My image.png>)', 'audio-deck:music:x.mp3'],
      ['x', 'audio-deck:a.mp3'],
    ]);
  });

  test('reads source, alt text and size of the image', () => {
    assert.deepEqual(parseLinkImage('![Goblin|56](Goblin.svg)'), { src: 'Goblin.svg', alt: 'Goblin', width: 56 });
    assert.deepEqual(parseLinkImage('![Goblin](Images/Goblin%20King.png)'), { src: 'Images/Goblin King.png', alt: 'Goblin' });
    assert.deepEqual(parseLinkImage('![](<My image.png>)'), { src: 'My image.png', alt: '' });
    assert.deepEqual(parseLinkImage('![a|b](https://example.com/x.png)'), { src: 'https://example.com/x.png', alt: 'a|b' });
    assert.deepEqual(parseLinkImage('![[Wolf.svg|56]]'), { src: 'Wolf.svg', alt: '', width: 56 });
    assert.deepEqual(parseLinkImage('![[Wolf.svg|Grey wolf|56x40]]'), { src: 'Wolf.svg', alt: 'Grey wolf', width: 56, height: 40 });
    assert.equal(parseLinkImage('Goblin'), null);
  });

  test('finds the end of a link at the start of a text', () => {
    assert.deepEqual(matchLinkTail('](audio-deck:music:Dragon Attack.mp3) and more'),
      { href: 'audio-deck:music:Dragon Attack.mp3', length: 37 });
    assert.deepEqual(matchLinkTail('](<audio-deck:Door.ogg> "title")!'), { href: 'audio-deck:Door.ogg', length: 32 });
    assert.equal(matchLinkTail('](https://example.com)'), null);
    assert.equal(matchLinkTail(' ](audio-deck:Door.ogg)'), null);
  });
});
