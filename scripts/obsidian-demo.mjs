// Shared helpers for the scripts that drive a real Obsidian with the demo vault
// (scripts/screenshots.mjs, scripts/listing-screenshots.mjs, scripts/check-buttons.mjs, scripts/check-playback.mjs).
//
// startObsidian() starts Obsidian with a separate profile in `.demo-profile/` (so your own Obsidian and vaults are
// untouched) and the Chrome DevTools protocol enabled; setupDemo() enables the plugin and opens the session note.
//
// Obsidian command: OBSIDIAN_CMD (default: the Flathub package `flatpak run md.obsidian.Obsidian`).
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DEMO_VAULT } from './demo-vault.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = path.join(projectRoot, '.demo-profile');
export const OUT = path.join(projectRoot, 'docs', 'images');
const PORT = 9333;
export const WIDTH = 1400;
export const HEIGHT = 1150;
const PANEL_WIDTH = 400;
const SCALE = 2;
export const NOTE = 'Sessions/Session 12.md';

/* --- Chrome DevTools protocol ------------------------------------------ */

export class Cdp {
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

export async function startObsidian() {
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
export async function until(cdp, expression, what) {
  for (let i = 0; i < 100; i++) {
    if (await cdp.eval(expression).catch(() => false)) return;
    await sleep(200);
  }
  throw new Error(`Timeout: ${what}`);
}

export const PLUGIN = `app.plugins.plugins['audio-deck']`;

/** Size of the window (CSS pixels) and of the panel on the right. */
export async function setViewport(cdp, width, height, panelWidth) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: SCALE, mobile: false });
  await cdp.eval(`app.workspace.rightSplit.setSize?.(${panelWidth})`);
  await sleep(500);
}

/** English UI, plugin enabled, session note open, panel on the right, trust dialog confirmed. */
export async function setupDemo(cdp) {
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
    app.workspace.rightSplit.setSize?.(${PANEL_WIDTH});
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

/* --- Scenes ------------------------------------------------------------ */

/** Clicks the selection tile with the given name in a category. */
export const clickTile = (g, name) => `(() => {
  const t = [...document.querySelectorAll('.audio-deck .ad-group[data-group="${g}"] .ad-tile')]
    .find((e) => e.querySelector('.ad-tile-name')?.dataset.full === ${JSON.stringify(name)});
  if (!t) throw new Error('No tile ${name}');
  t.click();
})()`;

export const BUTTONS_NOTE = 'Sessions/Session 13.md';

/** Clicks the first sound button with the given text in the active note. */
export const clickButton = (name) => `(() => {
  const b = [...document.querySelectorAll('.workspace-leaf.mod-active .ad-sound-btn')]
    .find((e) => e.textContent === ${JSON.stringify(name)});
  if (!b) throw new Error('No button ${name}');
  b.click();
})()`;

/**
 * The scene of the screenshots: the playlist of the session note loaded from its card, two music tracks (one
 * playing), two ambiance layers playing.
 */
export async function startScene(cdp) {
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
}

/** Opens a note in the active tab: mode 'preview' (reading view) or 'live' (live preview). */
export async function openNote(cdp, notePath, mode) {
  const state = mode === 'preview' ? { mode: 'preview' } : { mode: 'source', source: false };
  await cdp.eval(`(async () => {
    const leaf = app.workspace.getLeaf(false);
    await leaf.setViewState({ type: 'markdown', state: { file: ${JSON.stringify(notePath)}, ...${JSON.stringify(state)} } });
    app.workspace.setActiveLeaf(leaf, { focus: true });
  })()`);
  await sleep(1000);
}

/** Closes Obsidian (after removing all sounds). */
export async function stopObsidian(child, cdp) {
  await cdp.eval(`${PLUGIN}?.clearAll()`).catch(() => undefined);
  await cdp.eval(`window.close()`).catch(() => undefined);
  await sleep(500);
  child.kill();
}
