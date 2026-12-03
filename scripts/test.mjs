// Bundles the tests in test/ with esbuild and runs them with the Node test runner.
// Only modules without runtime dependencies on the Obsidian API can be tested this way.
import esbuild from 'esbuild';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const outdir = '.test-build'; // git-ignored
const entryPoints = readdirSync('test')
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => path.join('test', f));

await esbuild.build({
  entryPoints,
  outdir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  external: ['obsidian'],
  logLevel: 'warning',
});

const files = entryPoints.map((f) => path.join(outdir, path.basename(f).replace(/\.ts$/, '.mjs')));
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
