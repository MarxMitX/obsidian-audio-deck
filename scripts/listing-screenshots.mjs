// Takes the screenshots for the listing in Obsidian's community plugin directory, in a real Obsidian with the demo
// vault:
//
//   npm run build && npm run listing-screenshots
//
// Saves an overview and the four main features (playlists, sound buttons, folders at any depth, the mixer) twice: for desktop in `docs/listing/desktop/` (3:2, 1200×800) and
// for mobile in `docs/listing/mobile/` (9:16, 900×1600, with Obsidian's mobile emulation). All demo audio files are
// silent.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildDemoVault } from './demo-vault.mjs';
import {
  BUTTONS_NOTE, clickButton, clickTile, NOTE, openNote, PLUGIN, setupDemo, startObsidian, startScene, stopObsidian,
  until,
} from './obsidian-demo.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'listing');
/** Window sizes in CSS pixels; the images are `scale` times larger. */
const DESKTOP = { dir: 'desktop', width: 1200, height: 800, scale: 1 };
const MOBILE = { dir: 'mobile', width: 450, height: 800, scale: 2 };
/** The nested folder shown for "Folders at any depth". */
const NESTED = 'Places/Forest/Night';

async function setWindow(cdp, { width, height, scale }) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await sleep(500);
}

async function save(cdp, size, name) {
  await cdp.eval(`document.activeElement?.blur()`);
  await sleep(300);
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(OUT, size.dir, name), Buffer.from(r.data, 'base64'));
  console.log(`Saved docs/listing/${size.dir}/${name}`);
}

/**
 * Scrolls the note (reading view or live preview, also when the panel has the focus) so that this line (0-based) is
 * `offset` pixels below the top.
 */
const scrollToLine = (line, offset) => `(() => {
  const view = app.workspace.getLeavesOfType('markdown')[0].view;
  view.setEphemeralState({ scroll: ${line} });
  const scroller = view.containerEl.querySelector(view.getMode() === 'preview' ? '.markdown-preview-view' : '.cm-scroller');
  scroller.scrollTop -= ${offset};
})()`;

/** Shows the folder list of a category as an open list instead of a closed dropdown, with `key` selected. */
const openFolderList = (g, key) => `(() => {
  const select = document.querySelector('.audio-deck .ad-group[data-group="${g}"] select.ad-folder');
  select.value = ${JSON.stringify(key)};
  select.dispatchEvent(new Event('change'));
  const list = document.querySelector('.audio-deck .ad-group[data-group="${g}"] select.ad-folder');
  list.size = list.options.length;
  list.classList.add('demo-open-list');
})()`;
/** The open list needs room: its category gets more of the panel's height, the filter box keeps its height. */
const LIST_STYLE = `document.head.createEl('style', { text: \`
  select.demo-open-list {
    height: auto; overflow: hidden; padding: 4px 0;
    /* without Obsidian's dropdown arrow, which would repeat over the open list */
    background: var(--background-secondary) none !important; border-radius: var(--radius-m);
  }
  select.demo-open-list option { padding: 3px 10px; }
  .audio-deck .ad-controls:has(.demo-open-list) { align-items: flex-start; }
  .audio-deck .ad-group:has(.demo-open-list) { flex-grow: 2.6; }
\` })`;

/** Unloads the playlist so that the categories show their folders again. */
const showFolders = `${PLUGIN}.playlists.unload()`;

/**
 * The mixer: the panel as a tab of its own, every category with several sounds from all its folders – music
 * playing, four ambiance layers with their own volume, overlapping effects.
 */
async function mixer(cdp) {
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(showFolders);
  await cdp.eval(`(async () => {
    const p = ${PLUGIN};
    Object.assign(p.settings.selectedFolder, { music: 'Battle', ambiance: '*', sfx: '*' });
    p.refreshViews();
    app.workspace.rightSplit.collapse();
    await app.workspace.getLeaf('tab').setViewState({ type: 'audio-deck', active: true });
  })()`);
  await sleep(800);
  const play = (g, name, volume = 1) => `(() => {
    const p = ${PLUGIN};
    const f = app.vault.getFiles().find((x) => x.basename === ${JSON.stringify(name)});
    p.setSoundVolume(f.path, ${volume});
    p.trigger('${g}', f, !p.mode('${g}').startOnAdd);
  })()`;
  for (const [g, name, volume] of [
    // Exclusive: starting Epic Fight pauses Last Stand, ready as the next track
    ['music', 'Last Stand'], ['music', 'Epic Fight', 0.8],
    ['ambiance', 'Rain Heavy', 0.7], ['ambiance', 'Thunderstorm', 0.45], ['ambiance', 'Wind in the ruins', 0.6],
    ['ambiance', 'Wolves Distant', 0.3],
  ]) await cdp.eval(play(g, name, volume));
  await until(cdp, `${PLUGIN}.engine.active('ambiance').length === 4 && ${PLUGIN}.engine.active('ambiance').every((s) => !s.loading)`, 'mixer');
  await cdp.eval(`(() => {
    const p = ${PLUGIN};
    const seek = { 'Epic Fight': 0.42, 'Rain Heavy': 0.3, 'Thunderstorm': 0.65, 'Wind in the ruins': 0.12, 'Wolves Distant': 0.8 };
    for (const s of [...p.engine.active('music'), ...p.engine.active('ambiance')]) if (seek[s.name]) s.seek(seek[s.name]);
  })()`);
  for (const name of ['Sword Clash', 'Goblin Laugh', 'Fireball']) await cdp.eval(play('sfx', name));
  await sleep(2500);
}

/** The file explorer with the nested ambiance folders expanded. */
const revealAmbiance = `(async () => {
  app.workspace.leftSplit.expand();
  const explorer = app.workspace.getLeavesOfType('file-explorer')[0];
  if (explorer) app.workspace.revealLeaf(explorer);
  const view = explorer?.view;
  // the last one is highlighted: the file that plays
  for (const p of ['Audio/Ambiance/Weather/Rain/Rain Heavy.mp3', 'Audio/Ambiance/Places/Ruins/Cave/Dripping Cave.mp3',
    'Audio/Ambiance/${NESTED}/Owls.mp3']) {
    view?.revealInFolder(app.vault.getAbstractFileByPath(p));
  }
})()`;

async function desktop(cdp) {
  const size = DESKTOP;
  await setWindow(cdp, size);
  await cdp.eval(`app.workspace.rightSplit.setSize?.(560)`);
  await startScene(cdp);

  // 1. Overview: session note with sound buttons and a playlist, every category playing
  await cdp.eval(clickTile('sfx', 'Sword Clash'));
  await cdp.eval(clickTile('sfx', 'Goblin Laugh'));
  await until(cdp, `${PLUGIN}.engine.active('sfx').length === 2 && ${PLUGIN}.engine.active('sfx').every((s) => !s.loading)`, 'sfx');
  await sleep(1800);
  await save(cdp, size, '1-overview.png');
  await cdp.eval(`${PLUGIN}.clearGroup('sfx')`);

  // 2. Playlists: the cards in the note, the loaded one in the panel
  await cdp.eval(`app.workspace.rightSplit.setSize?.(440)`);
  await cdp.eval(scrollToLine(4, 0)); // "## Scene 1: Ambush"
  await sleep(800);
  await save(cdp, size, '2-playlists.png');

  // 3. Sound buttons: text links, image buttons, callouts, tables and a button block
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await openNote(cdp, BUTTONS_NOTE, 'preview');
  await until(cdp, `document.querySelectorAll('.markdown-reading-view .ad-sound-btn').length >= 10`, 'sound buttons');
  await cdp.eval(clickButton('Dripping Cave'));
  await cdp.eval(clickButton('Dragon Attack'));
  await until(cdp, `[...${PLUGIN}.engine.active('ambiance'), ...${PLUGIN}.engine.active('music')].every((s) => !s.loading)`, 'buttons');
  await cdp.eval(clickButton('Dripping Cave'));
  await cdp.eval(clickButton('Goblin'));
  await sleep(2500);
  await save(cdp, size, '3-sound-buttons.png');

  // 4. Folders at any depth: the file explorer and the folder list of the panel
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(showFolders);
  await openNote(cdp, NOTE, 'preview');
  await cdp.eval(`app.workspace.leftSplit.setSize?.(300)`);
  await cdp.eval(revealAmbiance);
  await cdp.eval(`app.workspace.rightSplit.setSize?.(460)`);
  await sleep(800);
  await cdp.eval(openFolderList('ambiance', NESTED));
  await cdp.eval(clickTile('ambiance', 'Owls'));
  await sleep(2500);
  await save(cdp, size, '4-folders.png');
  await cdp.eval(`app.workspace.leftSplit.collapse()`);

  // 5. The mixer
  await mixer(cdp);
  await save(cdp, size, '5-mixer.png');
}

/** Obsidian's mobile layout: the note fills the screen, the panel is a drawer from the right. */
async function mobile(cdp) {
  const size = MOBILE;
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(`app.emulateMobile(true)`).catch(() => undefined); // reloads the app
  await sleep(3000);
  await until(cdp, `document.body.classList.contains('is-mobile') && !!window.app?.workspace?.layoutReady && !!${PLUGIN}`, 'mobile layout');
  await setWindow(cdp, size);
  await cdp.eval(LIST_STYLE);
  await openNote(cdp, NOTE, 'preview');
  const openPanel = `(async () => { await ${PLUGIN}.activateView(); app.workspace.rightSplit.expand(); })()`;

  // 1. Overview: the panel with every category playing, over the session note
  await cdp.eval(openPanel);
  await startScene(cdp);
  await cdp.eval(clickTile('sfx', 'Sword Clash'));
  await until(cdp, `${PLUGIN}.engine.active('sfx').length === 1 && !${PLUGIN}.engine.active('sfx')[0].loading`, 'sfx');
  await sleep(1800);
  await save(cdp, size, '1-overview.png');
  await cdp.eval(`${PLUGIN}.clearGroup('sfx')`);

  // 2. Playlists: the cards in the note
  await cdp.eval(`app.workspace.rightSplit.collapse()`);
  await sleep(500);
  await cdp.eval(scrollToLine(4, 150)); // below Obsidian's floating header
  await sleep(800);
  await save(cdp, size, '2-playlists.png');

  // 3. Sound buttons
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await openNote(cdp, BUTTONS_NOTE, 'preview');
  await until(cdp, `document.querySelectorAll('.markdown-reading-view .ad-sound-btn').length >= 10`, 'sound buttons');
  await cdp.eval(clickButton('Dripping Cave'));
  await cdp.eval(clickButton('Dragon Attack'));
  await until(cdp, `[...${PLUGIN}.engine.active('ambiance'), ...${PLUGIN}.engine.active('music')].every((s) => !s.loading)`, 'buttons');
  await cdp.eval(clickButton('Dripping Cave'));
  await cdp.eval(clickButton('Goblin'));
  await sleep(2500);
  await save(cdp, size, '3-sound-buttons.png');

  // 4. Folders at any depth: the folder list of the panel
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await cdp.eval(showFolders);
  await cdp.eval(openPanel);
  await sleep(800);
  await cdp.eval(openFolderList('ambiance', NESTED));
  await cdp.eval(clickTile('ambiance', 'Owls'));
  await sleep(2500);
  await save(cdp, size, '4-folders.png');

  // 5. The mixer, scrolled to the active music below Obsidian's floating header
  await mixer(cdp);
  await cdp.eval(`(() => {
    const deck = document.querySelector('.workspace-leaf.mod-active .audio-deck');
    const head = deck.querySelector('.ad-group[data-group="music"] .ad-active-head');
    deck.scrollTop += head.getBoundingClientRect().top - deck.getBoundingClientRect().top - 115;
  })()`);
  await sleep(500);
  await save(cdp, size, '5-mixer.png');
  await cdp.eval(`app.emulateMobile(false)`).catch(() => undefined);
}

await buildDemoVault();
for (const dir of [DESKTOP.dir, MOBILE.dir]) await mkdir(path.join(OUT, dir), { recursive: true });
const { child, cdp } = await startObsidian();
try {
  await setupDemo(cdp);
  await cdp.eval(LIST_STYLE);
  await desktop(cdp);
  await mobile(cdp);
} finally {
  await stopObsidian(child, cdp);
}
process.exit(0);
