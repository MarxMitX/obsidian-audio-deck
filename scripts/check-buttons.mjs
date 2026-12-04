// Checks the sound buttons in a real Obsidian with the demo vault (the UI is not covered by the unit tests):
//
//   npm run build && npm run check-buttons
//
// Opens `Sessions/Session 13.md` of the demo vault in reading view and in live preview and checks that every
// sound link, image link, callout, table and button block shows its buttons, that clicks play and pause the sounds and that
// the buttons show it (also the entries of a playlist card), and that `obsidian://audio-deck` links inside a
// note work, also after the plugin was turned off and on. Prints one line per check;
// the exit code is 1 if a check failed.
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildDemoVault } from './demo-vault.mjs';
import { openNote, PLUGIN, setupDemo, startObsidian, stopObsidian, until } from './obsidian-demo.mjs';

const NOTE = 'Sessions/Session 13.md';
const PLAYLIST_NOTE = 'Sessions/Session 12.md';
/** Button texts and categories in the note, in order. */
const EXPECTED = [
  ['Arrow Hit', 'sfx'], ['Goblin Laugh', 'sfx'], ['Dripping Cave', 'ambiance'],
  ['Door Creak', 'sfx'], ['Dragon Roar', 'sfx'],
  ['Howl', 'sfx'], ['Roar', 'sfx'],
  ['Sword Clash', 'sfx'], ['Fireball', 'sfx'], ['Heal', 'sfx'], ['Dragon Attack', 'music'],
  ['Goblin', 'sfx'], ['Wolf Howl', 'sfx'], ['Dragon', 'music'],
];
/** Image buttons (name in the button → image file); the last one has spaces in a bare target. */
const IMAGES = [['Goblin', 'Goblin.svg'], ['Wolf Howl', 'Wolf.svg'], ['Dragon', 'Dragon.svg']];

let failed = 0;
function check(ok, what, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail && !ok ? `\n      ${detail}` : ''}`);
}

const buttonsIn = (view) => `[...document.querySelectorAll('.workspace-leaf.mod-active ${view} .ad-sound-btn')]
  .map((b) => [b.textContent, b.dataset.group ?? '', b.classList.contains('is-missing')])`;

const buttonClass = (view, name) => `(() => {
  const b = [...document.querySelectorAll('.workspace-leaf.mod-active ${view} .ad-sound-btn')]
    .find((e) => e.textContent === ${JSON.stringify(name)});
  return b ? (b.classList.contains('is-active') ? 'playing' : b.classList.contains('is-paused') ? 'paused' : 'idle') : 'none';
})()`;

const click = (view, name) => `(() => {
  const b = [...document.querySelectorAll('.workspace-leaf.mod-active ${view} .ad-sound-btn')]
    .find((e) => e.textContent === ${JSON.stringify(name)});
  if (!b) throw new Error('No button ${name}');
  b.click();
})()`;

/** Links that keep their look (`audio-deck-hidden:`): a click plays them, there is no button. */
async function checkHiddenLinks(cdp, mode, view) {
  await cdp.eval(`${PLUGIN}.clearAll()`);
  const leaf = `.workspace-leaf.mod-active ${view}`;
  // the element to click: the text of the link, and the image (in a link in reading view, an embed in live preview)
  const targets = {
    text: `[...document.querySelectorAll('${leaf} a, ${leaf} .cm-underline')].find((e) => e.textContent === 'a tavern song')`,
    image: `[...document.querySelectorAll('${leaf} img')].find((e) => (e.getAttribute('src') ?? '').includes('Goblin.svg') && !e.closest('.ad-sound-btn'))`,
  };
  check(await cdp.eval(`!!(${targets.text}) && !!(${targets.image})`), `${mode}: hidden links keep their look (text and image)`);
  const press = (el) => `(() => {
    const e = ${el};
    for (const type of ['mousedown', 'mouseup', 'click']) e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
  })()`;
  await cdp.eval(press(targets.text));
  await until(cdp, `${PLUGIN}.engine.active('music').some((s) => s.path.endsWith('/Drunken Bard.mp3'))`, 'Drunken Bard')
    .then(() => check(true, `${mode}: a click on a hidden text link plays it`))
    .catch(() => check(false, `${mode}: a click on a hidden text link plays it`));
  await cdp.eval(press(targets.image));
  await until(cdp, `${PLUGIN}.engine.active('sfx').some((s) => s.path.endsWith('/Goblin Laugh.mp3'))`, 'Goblin Laugh')
    .then(() => check(true, `${mode}: a click on a hidden image link plays it`))
    .catch(() => check(false, `${mode}: a click on a hidden image link plays it`));
  check(await cdp.eval(`!!(${targets.text})`), `${mode}: the hidden link is still shown after the click`);
  await cdp.eval(`${PLUGIN}.clearAll()`);
}

async function checkView(cdp, mode, view) {
  await openNote(cdp, NOTE, mode);
  await until(cdp, `document.querySelectorAll('.workspace-leaf.mod-active ${view} .ad-sound-btn').length >= ${EXPECTED.length}`,
    `${EXPECTED.length} buttons in ${mode}`).catch(() => undefined);
  const found = await cdp.eval(buttonsIn(view));
  const names = found.map(([n, g]) => `${n}:${g}`);
  for (const [name, group] of EXPECTED) {
    check(names.includes(`${name}:${group}`), `${mode}: button “${name}” (${group})`, `found: ${names.join(', ')}`);
  }
  check(found.every(([, , missing]) => !missing), `${mode}: every file found`,
    found.filter(([, , m]) => m).map(([n]) => n).join(', '));
  check(found.length === EXPECTED.length, `${mode}: no extra buttons`, `found: ${names.join(', ')}`);
  for (const [name, file] of IMAGES) {
    const image = await cdp.eval(`(async () => {
      const b = [...document.querySelectorAll('.workspace-leaf.mod-active ${view} .ad-sound-btn')]
        .find((e) => e.textContent === ${JSON.stringify(name)});
      const img = b?.querySelector('img');
      if (img && !img.complete) await new Promise((r) => img.addEventListener('load', r, { once: true }));
      return { image: !!b?.classList.contains('is-image'), src: img?.getAttribute('src') ?? '', w: img?.naturalWidth ?? 0 };
    })()`);
    check(image.image && image.src.includes(file) && image.w > 0, `${mode}: image button “${name}” shows ${file}`,
      JSON.stringify(image));
  }
}

await buildDemoVault();
const { child, cdp } = await startObsidian();
try {
  await setupDemo(cdp);

  await checkView(cdp, 'preview', '.markdown-reading-view');
  await checkHiddenLinks(cdp, 'preview', '.markdown-reading-view');

  // Ambiance: added paused (Auto-play off), the second click plays it
  const view = '.markdown-reading-view';
  await cdp.eval(click(view, 'Dripping Cave'));
  await until(cdp, `${PLUGIN}.engine.active('ambiance').some((s) => s.path.endsWith('Dripping Cave.mp3'))`, 'ambiance sound');
  await sleep(300);
  check(await cdp.eval(buttonClass(view, 'Dripping Cave')) === 'paused', 'click adds the sound paused, button shows it');
  await cdp.eval(click(view, 'Dripping Cave'));
  await until(cdp, `${PLUGIN}.engine.active('ambiance').some((s) => !s.paused)`, 'playing').catch(() => undefined);
  await sleep(300);
  check(await cdp.eval(buttonClass(view, 'Dripping Cave')) === 'playing', 'second click plays it, button shows it');

  // obsidian://audio-deck link in the note: music is added paused. A click on it goes through the operating system,
  // which may hand it to another Obsidian instance; so the registered handler is called with the link's parameters
  // (Obsidian's handlers are internal: workspace.protocolHandler.handlers).
  await cdp.eval(`(() => {
    const a = document.querySelector('.workspace-leaf.mod-active ${view} a[href^="obsidian://audio-deck"]');
    const url = new URL(a.getAttribute('href'));
    const params = { action: url.hostname, ...Object.fromEntries(url.searchParams) };
    app.workspace.protocolHandler.handlers.get(params.action)(params);
  })()`);
  await until(cdp, `${PLUGIN}.engine.active('music').some((s) => s.path.endsWith('Skirmish.mp3'))`, 'obsidian:// link')
    .then(() => check(true, 'obsidian://audio-deck link adds the sound'))
    .catch(() => check(false, 'obsidian://audio-deck link adds the sound'));

  await cdp.eval(`${PLUGIN}.clearAll()`);
  await checkView(cdp, 'live', '.markdown-source-view');
  await checkHiddenLinks(cdp, 'live', '.markdown-source-view');
  // The state is shown in live preview too
  await cdp.eval(click('.markdown-source-view', 'Dragon Attack'));
  await until(cdp, `${PLUGIN}.engine.active('music').length === 1`, 'music').catch(() => undefined);
  await sleep(300);
  check(await cdp.eval(buttonClass('.markdown-source-view', 'Dragon Attack')) === 'paused', 'live preview: button shows the state');
  // Buttons in a callout and a table play without opening the block for editing
  for (const [name, file] of [['Door Creak', 'Door Creak.mp3'], ['Howl', 'Wolf Howl.mp3']]) {
    await cdp.eval(`(() => {
      const b = [...document.querySelectorAll('.workspace-leaf.mod-active .markdown-source-view .ad-sound-btn')]
        .find((e) => e.textContent === ${JSON.stringify(name)});
      for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));
      b.click();
    })()`);
    await until(cdp, `${PLUGIN}.engine.active('sfx').some((s) => s.path.endsWith(${JSON.stringify('/' + file)}))`, file)
      .then(() => check(true, `live preview: “${name}” plays`))
      .catch(() => check(false, `live preview: “${name}” plays`));
    await sleep(300);
    check(await cdp.eval(buttonClass('.markdown-source-view', name)) !== 'none', `live preview: “${name}” stays a button after a click`);
  }

  // A click on a listed sound toggles it; only SFX with Auto-remove adds it once more (overlapping effects)
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(`${PLUGIN}.setMode('music', 'removeOnEnd', true)`);
  for (let i = 0; i < 2; i++) {
    await cdp.eval(click('.markdown-source-view', 'Dragon Attack'));
    await sleep(400);
  }
  check(await cdp.eval(`${PLUGIN}.engine.active('music').length`) === 1, 'music with Auto-remove: a second click does not add it again');
  await cdp.eval(`${PLUGIN}.setMode('music', 'removeOnEnd', false)`);
  for (let i = 0; i < 2; i++) {
    await cdp.eval(click('.markdown-source-view', 'Fireball'));
    await sleep(300);
  }
  check(await cdp.eval(`${PLUGIN}.engine.active('sfx').filter((s) => s.path.endsWith('/Fireball.mp3')).length`) === 2,
    'SFX with Auto-remove: a second click adds it again');

  // Turning the plugin off and on again: the open note shows working buttons again right away. Live preview does
  // not render callouts and tables again, the plugin replaces their buttons.
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(`app.plugins.disablePlugin('audio-deck')`);
  await sleep(800);
  check(await cdp.eval(`[...document.querySelectorAll('.workspace-leaf.mod-active .ad-sound-btn')].every((b) => b.disabled)`),
    'plugin off: buttons left in the note are disabled');
  await cdp.eval(`app.plugins.enablePlugin('audio-deck')`);
  await until(cdp, `!!${PLUGIN}`, 'plugin enabled');
  await sleep(1500);
  const afterReload = await cdp.eval(`[...document.querySelectorAll('.workspace-leaf.mod-active .markdown-source-view .ad-sound-btn')]
    .map((b) => [b.textContent, b.disabled, ${PLUGIN}.buttons.live.has(b)])`);
  check(afterReload.length === EXPECTED.length && afterReload.every(([, disabled, live]) => !disabled && live),
    'plugin on again: live preview shows every button, all working', JSON.stringify(afterReload));
  await cdp.eval(click('.markdown-source-view', 'Door Creak'));
  await until(cdp, `${PLUGIN}.engine.active('sfx').some((s) => s.path.endsWith('/Door Creak.mp3'))`, 'Door Creak')
    .then(() => check(true, 'plugin on again: a button in a callout plays'))
    .catch(() => check(false, 'plugin on again: a button in a callout plays'));

  // Entries on playlist cards show the state too
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await openNote(cdp, PLAYLIST_NOTE, 'preview');
  await until(cdp, `!!document.querySelector('.workspace-leaf.mod-active .ad-pl-entries .ad-sound-btn')`, 'playlist card');
  const entryState = `(() => {
    const e = [...document.querySelectorAll('.workspace-leaf.mod-active .ad-pl-entries .ad-sound-btn')].find((x) => x.textContent === 'Ruins');
    return e.classList.contains('is-active') ? 'playing' : e.classList.contains('is-paused') ? 'paused' : 'idle';
  })()`;
  await cdp.eval(`[...document.querySelectorAll('.workspace-leaf.mod-active .ad-pl-entries .ad-sound-btn')].find((x) => x.textContent === 'Ruins').click()`);
  await until(cdp, `${PLUGIN}.engine.active('music').some((s) => !s.loading)`, 'music').catch(() => undefined);
  await sleep(300);
  check(await cdp.eval(entryState) === 'paused', 'playlist card: entry shows the state');
} finally {
  await stopObsidian(child, cdp);
}
console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
