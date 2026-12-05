// Takes the README screenshots in a real Obsidian with the demo vault:
//
//   npm run build && npm run screenshots
//
// Rebuilds `.demo-vault/` (scripts/demo-vault.mjs), starts Obsidian with a separate profile
// (scripts/obsidian-demo.mjs), sets up each scene through the DOM and the plugin, and saves the images to
// `docs/images/`. All demo audio files are silent.
import { mkdir } from 'node:fs/promises';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildDemoVault } from './demo-vault.mjs';
import {
  BUTTONS_NOTE, clickButton, clickTile, HEIGHT, openNote, OUT, PLUGIN, setupDemo, setViewport, startObsidian,
  startScene, stopObsidian, until, WIDTH,
} from './obsidian-demo.mjs';

/** The overview is the first image people see: a wide panel and a narrower note, little empty space. */
const OVERVIEW = { width: 1180, height: 800, panel: 540 };

/** Puts numbered badges (① …) at the given parts of the panel, for the overview image. */
const MARKERS = [
  ['.audio-deck .ad-master', 1],
  ['.audio-deck .ad-plbar', 2],
  ['.audio-deck .ad-group[data-group="music"] .ad-group-title', 3],
  ['.audio-deck .ad-group[data-group="music"] .ad-controls', 4],
  ['.audio-deck .ad-group[data-group="music"] .ad-tiles', 5],
  ['.audio-deck .ad-group[data-group="music"] .ad-active-head', 6],
  ['.audio-deck .ad-group[data-group="music"] .ad-active', 7],
];
const addMarkers = `(() => {
  for (const [sel, n] of ${JSON.stringify(MARKERS)}) {
    const el = document.querySelector(sel);
    if (!el) throw new Error('No element ' + sel);
    const r = el.getBoundingClientRect();
    const m = document.body.createDiv();
    m.className = 'demo-marker';
    m.textContent = String(n);
    Object.assign(m.style, {
      position: 'fixed', left: (r.left - 24) + 'px', top: (r.top + Math.min(r.height, 26) / 2 - 9) + 'px',
      width: '18px', height: '18px', borderRadius: '50%', background: '#e5534b', color: 'white',
      font: '600 11px/18px sans-serif', textAlign: 'center', zIndex: 10000, boxShadow: '0 0 0 2px var(--background-primary)',
    });
  }
})()`;

async function scenes(cdp) {
  await startScene(cdp);

  // the other images keep the panel width of the start
  const panelWidth = await cdp.eval(`document.querySelector('.mod-right-split').getBoundingClientRect().width`);
  await setViewport(cdp, OVERVIEW.width, OVERVIEW.height, OVERVIEW.panel);
  // Two overlapping effects (Auto-play, Auto-remove: they disappear after a few seconds)
  await cdp.eval(clickTile('sfx', 'Sword Clash'));
  await cdp.eval(clickTile('sfx', 'Goblin Laugh'));
  await until(cdp, `${PLUGIN}.engine.active('sfx').length === 2 && ${PLUGIN}.engine.active('sfx').every((s) => !s.loading)`, 'sfx');
  await sleep(1800);
  await cdp.eval(`document.activeElement?.blur()`);
  await cdp.shot('overview.png');
  await cdp.eval(`${PLUGIN}.clearGroup('sfx')`);
  await setViewport(cdp, WIDTH, HEIGHT, panelWidth);
  await cdp.shot('playlist-card.png', '.markdown-reading-view .ad-pl-card, .markdown-source-view .ad-pl-card', 12)
    .catch(() => cdp.shot('playlist-card.png', '.ad-pl-card', 12));
  await cdp.eval(addMarkers);
  await cdp.shot('panel.png', '.mod-right-split .workspace-leaf.mod-active .audio-deck, .demo-marker', 6)
    .catch(() => cdp.shot('panel.png', '.audio-deck, .demo-marker', 6));
  await cdp.eval(`document.querySelectorAll('.demo-marker').forEach((m) => m.remove())`);

  // Simple mode
  await cdp.eval(`${PLUGIN}.setSimpleMode(true)`);
  await sleep(800);
  await cdp.shot('simple-mode.png', '.audio-deck', 6);
  await cdp.eval(`${PLUGIN}.setSimpleMode(false)`);

  // Sound buttons in a note: one ambiance sound playing, one paused
  await cdp.eval(`${PLUGIN}.clearAll()`);
  await openNote(cdp, BUTTONS_NOTE, 'preview');
  await until(cdp, `document.querySelectorAll('.markdown-reading-view .ad-sound-btn').length >= 10`, 'sound buttons');
  await cdp.eval(clickButton('Dripping Cave'));
  await cdp.eval(clickButton('Dragon Attack'));
  await until(cdp, `(() => {
    const sounds = [...${PLUGIN}.engine.active('ambiance'), ...${PLUGIN}.engine.active('music')];
    return sounds.length === 2 && sounds.every((s) => !s.loading);
  })()`, 'button sounds');
  await cdp.eval(clickButton('Dripping Cave'));
  await sleep(2500); // fade
  await cdp.eval(`document.activeElement?.blur()`);
  const content = ['h1', 'p', '.callout', 'table', '.block-language-audio-deck-buttons']
    .map((sel) => `.workspace-leaf.mod-active .markdown-reading-view ${sel}`).join(', ');
  await cdp.shot('buttons.png', content, 12);
}

await buildDemoVault();
await mkdir(OUT, { recursive: true });
const { child, cdp } = await startObsidian();
try {
  await setupDemo(cdp);
  await scenes(cdp);
} finally {
  await stopObsidian(child, cdp);
}
process.exit(0);
