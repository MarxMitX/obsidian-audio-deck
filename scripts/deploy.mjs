// Copies the built plugin (main.js, manifest.json, styles.css) into a vault:
//   <vault>/.obsidian/plugins/<manifest id>/
//
// The vault path is taken from the environment variable OBSIDIAN_VAULT or,
// if that is not set, from the first line of the file `.vault` in the project
// root. `.vault` is git-ignored, so personal paths stay out of the repository.
//
// Run directly (`node scripts/deploy.mjs`) or via `npm run deploy` / `npm run dev`.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['main.js', 'manifest.json', 'styles.css'];

async function vaultPath() {
  if (process.env.OBSIDIAN_VAULT) return process.env.OBSIDIAN_VAULT;
  const file = path.join(projectRoot, '.vault');
  if (!existsSync(file)) return null;
  const line = (await readFile(file, 'utf8')).split(/\r?\n/)[0].trim();
  return line || null;
}

/** Returns the target folder, or null if no vault is configured. */
export async function deploy({ quiet = false } = {}) {
  const vault = await vaultPath();
  if (!vault) {
    if (!quiet) console.warn('No vault configured: set OBSIDIAN_VAULT or write the vault path into .vault');
    return null;
  }
  const manifest = JSON.parse(await readFile(path.join(projectRoot, 'manifest.json'), 'utf8'));
  const target = path.join(vault, '.obsidian', 'plugins', manifest.id);
  await mkdir(target, { recursive: true });
  // Write the content instead of copyFile(): copyFile also copies the file mode and deletes the target if that fails,
  // e.g. on a network share where the existing files belong to another user (but are writable).
  for (const f of FILES) await writeFile(path.join(target, f), await readFile(path.join(projectRoot, f)));
  console.log(`Deployed ${FILES.join(', ')} to ${target}`);
  return target;
}

// Executed directly (not imported)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = await deploy();
  if (!target) process.exit(1);
}
