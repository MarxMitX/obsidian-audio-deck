// Checks playback cases in a real Obsidian with the demo vault (audio and the vault events are not covered by the
// unit tests):
//
//   npm run build && npm run check-playback
//
// Creates `Audio/Music/Check/` at runtime with short files and one broken file, and a note with two playlists
// (one in a callout, one that lists a file twice). Checks that a broken file is removed with a notice (also when it
// was added paused), that Continue skips it and follows the position in the list, that a playlist in a callout can
// be loaded, that playlist cards follow file changes, that a renamed file keeps its sound and volume, and that a
// setting changed just before the plugin is turned off is saved. Prints one line per check; the exit code is 1 if a
// check failed.
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildDemoVault } from './demo-vault.mjs';
import { openNote, PLUGIN, setupDemo, startObsidian, stopObsidian, until } from './obsidian-demo.mjs';

const DIR = 'Audio/Music/Check';
const NOTE = 'Check/Playlists.md';
const NOTE_TEXT = [
  '> [!note] In a callout',
  '> ```audio-deck-playlist',
  '> Name: "Callout"',
  '> Music:',
  `> - ${DIR}`,
  '> ```',
  '',
  '```audio-deck-playlist',
  'Name: "Twice"',
  'Music:',
  '- A.mp3',
  '- B.mp3',
  '- A.mp3',
  '- C.mp3',
  '```',
  '',
].join('\n');

let failed = 0;
function check(ok, what, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail && !ok ? `\n      ${detail}` : ''}`);
}

/** Waits for a condition; a timeout is a failed check, not an abort. */
const waitFor = (cdp, expression, what) => until(cdp, expression, what).then(() => true, () => false);

const file = (name) => `app.vault.getAbstractFileByPath(${JSON.stringify(`${DIR}/${name}`)})`;
const music = (name) => `${PLUGIN}.engine.active('music').find((s) => s.path === ${JSON.stringify(`${DIR}/${name}`)})`;
const playing = (name) => `!!${music(name)} && !${music(name)}.paused && !${music(name)}.loading`;
// The demo window shows no notices (not even Obsidian's own), so failures are checked by the error they log.
const reported = (name) => `window.__adErrors.some((e) => e.includes(${JSON.stringify(name)}))`;
const cards = `[...document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .ad-pl-card')]`;
const cardEntries = (i) => `[...${cards}[${i}].querySelectorAll('.ad-pl-entries .ad-sound-btn')]`;

/** Plays a music file from position `index` of the visible list and lets it run to its end. */
async function playToEnd(cdp, name, index) {
  await cdp.eval(`${PLUGIN}.trigger('music', ${file(name)}, true, ${index})`);
  await until(cdp, `${playing(name)} && ${music(name)}.duration > 0`, `${name} playing`);
  await cdp.eval(`${music(name)}.seek(0.995)`);
}

await buildDemoVault();
const { child, cdp } = await startObsidian();
try {
  await setupDemo(cdp);

  // Short files (an SFX file of the demo vault) and a file that is no audio
  await cdp.eval(`(async () => {
    const source = app.vault.getFiles().find((f) => f.path.startsWith('Audio/SFX/') && f.extension === 'mp3');
    const data = await app.vault.readBinary(source);
    await app.vault.createFolder(${JSON.stringify(DIR)});
    for (const name of ['A.mp3', 'B.mp3', 'C.mp3']) await app.vault.createBinary(${JSON.stringify(DIR)} + '/' + name, data);
    await app.vault.createBinary(${JSON.stringify(`${DIR}/Broken.mp3`)}, new TextEncoder().encode('not audio').buffer);
    await app.vault.createFolder('Check');
    await app.vault.create(${JSON.stringify(NOTE)}, ${JSON.stringify(NOTE_TEXT)});
  })()`);
  await sleep(1500);
  // AudioEngine.fail() logs every sound that cannot be played, before its notice
  await cdp.eval(`window.__adErrors = []; const log = console.error;
    console.error = (...args) => { window.__adErrors.push(args.map((a) => a?.message ?? String(a)).join(' ')); log(...args); }`);

  // 1. A broken file added paused (Music: Auto-play off) is removed with a notice
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(`${PLUGIN}.trigger('music', ${file('Broken.mp3')}, false)`);
  await sleep(1500);
  // if the element did not report the error while paused, starting it does
  await cdp.eval(`(() => { const s = ${music('Broken.mp3')}; if (s) ${PLUGIN}.togglePause(s); })()`);
  check(await waitFor(cdp, `!${music('Broken.mp3')}`, 'broken removed'), 'broken file added paused: removed from the list');
  check(await cdp.eval(reported('Broken.mp3')), 'broken file: reported with its path');

  // 2. A playlist in a callout is found: its card can be loaded and shows it
  await openNote(cdp, NOTE, 'preview');
  await until(cdp, `${cards}.length === 2`, 'two playlist cards');
  check(await cdp.eval(`${PLUGIN}.playlists.notePlaylists.length`) === 2, 'callout playlist: listed for the open note');
  await cdp.eval(`${cards}[0].querySelector('.ad-pl-head button').click()`);
  check(await waitFor(cdp, `${cards}[0].classList.contains('is-loaded')`, 'loaded'), 'callout playlist: card shows it as loaded');

  // 3. Continue skips the broken file: B → (Broken) → C
  await cdp.eval(`window.__adErrors = []`);
  await playToEnd(cdp, 'B.mp3', 1);
  check(await waitFor(cdp, playing('C.mp3'), 'C after B') && await cdp.eval(reported('Broken.mp3')),
    'Continue: tries the broken file, then plays the next one');

  // 4. A file listed twice: Continue goes on after the position it was started from (A at 2 → C, not B)
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(`${cards}[1].querySelector('.ad-pl-head button').click()`);
  await until(cdp, `${cards}[1].classList.contains('is-loaded')`, 'second playlist loaded');
  await playToEnd(cdp, 'A.mp3', 2);
  check(await waitFor(cdp, playing('C.mp3'), 'C after the second A'), 'Continue: a file listed twice goes on after its position');

  // 5. Playlist cards follow file changes: a new file in a listed folder, a deleted file
  await cdp.eval(`${PLUGIN}.clearAll()`);
  const before = await cdp.eval(`${cardEntries(0)}.length`);
  await cdp.eval(`app.vault.copy(${file('A.mp3')}, ${JSON.stringify(`${DIR}/D.mp3`)}).then(() => true)`);
  check(await waitFor(cdp, `${cardEntries(0)}.length === ${before + 1}`, 'new entry'), 'card: a new file in a listed folder appears');
  await cdp.eval(`app.vault.delete(${file('C.mp3')})`);
  check(await waitFor(cdp, `${cardEntries(1)}.some((b) => b.textContent.includes('C.mp3') && b.classList.contains('is-missing'))`, 'missing entry'),
    'card: a deleted file becomes a missing entry');

  // 6. Renaming a file keeps its sound in the list and its volume
  await cdp.eval(`${PLUGIN}.trigger('music', ${file('A.mp3')}, true)`);
  await until(cdp, playing('A.mp3'), 'A playing');
  await cdp.eval(`${PLUGIN}.setSoundVolume(${JSON.stringify(`${DIR}/A.mp3`)}, 0.5)`);
  await cdp.eval(`app.fileManager.renameFile(${file('A.mp3')}, ${JSON.stringify(`${DIR}/A renamed.mp3`)})`);
  check(await waitFor(cdp, `${PLUGIN}.engine.playState('music', ${JSON.stringify(`${DIR}/A renamed.mp3`)}) === 'playing'`, 'renamed'),
    'rename: the playing sound is found by its new path');
  const volumes = await cdp.eval(`JSON.stringify(${PLUGIN}.settings.soundVolume)`);
  check(JSON.parse(volumes)[`${DIR}/A renamed.mp3`] === 0.5 && !(`${DIR}/A.mp3` in JSON.parse(volumes)),
    'rename: the volume moves to the new path', volumes);

  // 7. A setting changed just before the plugin is turned off is saved
  await cdp.eval(`${PLUGIN}.setSoundVolume('Audio/Music/Battle/Ruins.mp3', 0.3)`);
  await cdp.eval(`app.plugins.disablePlugin('audio-deck')`);
  await sleep(500);
  const saved = JSON.parse(await cdp.eval(`app.vault.adapter.read('.obsidian/plugins/audio-deck/data.json')`));
  check(saved.soundVolume?.['Audio/Music/Battle/Ruins.mp3'] === 0.3, 'turning the plugin off saves pending settings');
  await cdp.eval(`app.plugins.enablePlugin('audio-deck')`);
} finally {
  await stopObsidian(child, cdp);
}
console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
