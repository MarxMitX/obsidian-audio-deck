// Takes the README screenshots in a real Obsidian with the demo vault:
//
//   npm run build && npm run screenshots
//
// Rebuilds `.demo-vault/` (scripts/demo-vault.mjs), starts Obsidian with a separate profile in
// `.demo-profile/` (so your own Obsidian and vaults are untouched) and the Chrome DevTools
// protocol enabled, sets up each scene through the DOM and the plugin, and saves the images to
// `docs/images/`. All demo audio files are silent.
//
// Obsidian command: OBSIDIAN_CMD (default: the Flathub package `flatpak run md.obsidian.Obsidian`).
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildDemoVault, DEMO_VAULT } from './demo-vault.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = path.join(projectRoot, '.demo-profile');
const OUT = path.join(projectRoot, 'docs', 'images');
const PORT = 9333;
const WIDTH = 1400;
const HEIGHT = 1150;
const SCALE = 2;
const NOTE = 'Sessions/Session 12.md';

/* --- Chrome DevTools protocol ------------------------------------------ */

class Cdp {
  static async connect(url) {
    const cdp = new Cdp(new WebSocket(url));
    await new Promise((resolve, reject) => {
      cdp.ws.onopen = resolve;
      cdp.ws.onerror = reject;
    });
    return cdp;
  }

  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    };
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  /** Evaluates an expression (may be async) in the page and returns its value. */
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  }

  /** Saves a PNG of the viewport or of the bounding box of the elements matching the selector. */
  async shot(name, selector = null, pad = 0) {
    let clip;
    if (selector) {
      const box = await this.eval(`(() => {
        const rs = [...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.getBoundingClientRect());
        if (!rs.length) return null;
        const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
        return { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y };
      })()`);
      if (!box) throw new Error(`Nothing matches ${selector}`);
      const x = Math.max(0, box.x - pad);
      const y = Math.max(0, box.y - pad);
      clip = { x, y, width: Math.min(WIDTH - x, box.w + 2 * pad), height: Math.min(HEIGHT - y, box.h + 2 * pad), scale: 1 };
    }
    const r = await this.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    await writeFile(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    console.log(`Saved docs/images/${name}`);
  }
}

/* --- Obsidian ---------------------------------------------------------- */

/** GET request with node:http (plain Node script; fetch is banned by the Obsidian lint rules). */
function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function startObsidian() {
  await rm(PROFILE, { recursive: true, force: true });
  await mkdir(PROFILE, { recursive: true });
  const vaults = { demovault000000: { path: DEMO_VAULT, ts: Date.now(), open: true } };
  await writeFile(path.join(PROFILE, 'obsidian.json'), JSON.stringify({ vaults }));
  const cmd = (process.env.OBSIDIAN_CMD ?? 'flatpak run md.obsidian.Obsidian').split(' ');
  const child = spawn(cmd[0], [...cmd.slice(1), `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      const pages = await getJson(`http://127.0.0.1:${PORT}/json/list`);
      const page = pages.find((p) => p.type === 'page' && p.url.startsWith('app://'));
      if (page) return { child, cdp: await Cdp.connect(page.webSocketDebuggerUrl) };
    } catch {
      // not ready yet
    }
  }
  child.kill();
  throw new Error('Obsidian did not start with the DevTools protocol');
}

/** Waits until the expression is truthy. */
async function until(cdp, expression, what) {
  for (let i = 0; i < 100; i++) {
    if (await cdp.eval(expression).catch(() => false)) return;
    await sleep(200);
  }
  throw new Error(`Timeout: ${what}`);
}

const PLUGIN = `app.plugins.plugins['audio-deck']`;

/** Clicks the selection tile with the given name in a category. */
const clickTile = (g, name) => `(() => {
  const t = [...document.querySelectorAll('.audio-deck .ad-group[data-group="${g}"] .ad-tile')]
    .find((e) => e.querySelector('.ad-tile-name')?.dataset.full === ${JSON.stringify(name)});
  if (!t) throw new Error('No tile ${name}');
  t.click();
})()`;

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

async function setup(cdp) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });
  // English UI, regardless of the system language
  if ((await cdp.eval(`localStorage.getItem('language')`)) !== 'en') {
    await cdp.eval(`localStorage.setItem('language', 'en')`);
    await cdp.eval(`location.reload()`).catch(() => undefined);
    await sleep(3000);
  }
  await until(cdp, `!!window.app?.workspace?.layoutReady`, 'workspace');
  await cdp.eval(`app.plugins.setEnable(true)`);
  await cdp.eval(`app.plugins.enablePluginAndSave('audio-deck')`);
  await until(cdp, `!!${PLUGIN}`, 'plugin');
  await cdp.eval(`(async () => {
    document.querySelector('.modal-close-button')?.click();
    app.setTheme?.('obsidian');
    app.workspace.leftSplit.collapse();
    await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(${JSON.stringify(NOTE)}));
    await ${PLUGIN}.activateView();
    app.workspace.rightSplit.expand();
    app.workspace.rightSplit.setSize?.(400);
  })()`);
  await until(cdp, `!!document.querySelector('.ad-pl-card button')`, 'playlist card');
  // First start of the vault: trust its author (the plugin is already enabled)
  await until(cdp, `!!document.querySelector('.mod-trust-folder button')`, 'trust dialog');
  await cdp.eval(`[...document.querySelectorAll('.mod-trust-folder button')].find((b) => /trust/i.test(b.textContent)).click()`);
  await sleep(500);
  await cdp.eval(`document.querySelector('.modal-close-button')?.click()`);
  // Keep the status bar out of the panel images
  await cdp.eval(`document.head.createEl('style', { text: '.status-bar { display: none !important; }' })`);
}

async function scenes(cdp) {
  // Load the playlist from its card, then build a scene in each category
  await cdp.eval(`document.querySelector('.ad-pl-card button').click()`);
  await until(cdp, `!!document.querySelector('.audio-deck .ad-pl-label')`, 'loaded playlist');
  await cdp.eval(clickTile('music', 'Epic Fight'));
  await cdp.eval(clickTile('music', 'Ruins'));
  await cdp.eval(clickTile('ambiance', 'Wind in the ruins'));
  await cdp.eval(clickTile('ambiance', 'Rain Heavy'));
  await until(cdp, `[...${PLUGIN}.engine.active('music'), ...${PLUGIN}.engine.active('ambiance')].length === 4 && [...${PLUGIN}.engine.active('music'), ...${PLUGIN}.engine.active('ambiance')].every((s) => !s.loading)`, 'ambiance sounds');
  await cdp.eval(`(() => {
    const p = ${PLUGIN};
    const play = ['Epic Fight.mp3', 'Wind in the ruins.mp3', 'Rain Heavy.mp3'];
    for (const s of [...p.engine.active('music'), ...p.engine.active('ambiance')]) {
      if (s.paused && play.some((n) => s.path.endsWith('/' + n))) p.togglePause(s);
    }
  })()`);
  await sleep(500);
  await cdp.eval(`(() => {
    const p = ${PLUGIN};
    p.engine.active('music').find((s) => s.path.endsWith('Epic Fight.mp3')).seek(0.33);
    p.engine.active('ambiance').find((s) => s.path.endsWith('Rain Heavy.mp3')).seek(0.6);
  })()`);
  await sleep(3500); // fades
  await cdp.eval(`document.activeElement?.blur()`);

  await cdp.shot('overview.png');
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

}

await buildDemoVault();
await mkdir(OUT, { recursive: true });
const { child, cdp } = await startObsidian();
try {
  await setup(cdp);
  await scenes(cdp);
} finally {
  await cdp.eval(`${PLUGIN}?.clearAll()`).catch(() => undefined);
  await cdp.eval(`window.close()`).catch(() => undefined);
  await sleep(500);
  child.kill();
}
process.exit(0);
