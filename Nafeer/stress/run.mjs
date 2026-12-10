// node stress/run.mjs [suite ...]   — resets the local database, starts the
// built app on :3100, runs the suites, writes stress/results/report.json.
//   --keep   leave the data in place     --serve   seed, start and stay up
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import { appEnv, BASE, PORT } from './env.mjs';
import { connect, disconnect, results, sleep } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '.app');
const out = path.join(here, 'results');
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const wanted = args.filter((a) => !a.startsWith('--'));

await connect();
if (!flags.has('--keep')) {
  await mongoose.connection.db.dropDatabase();
  const viteNode = path.join(path.dirname(require.resolve('vite-node/package.json')), 'vite-node.mjs');
  execFileSync(process.execPath, [viteNode, '--config', 'vitest.config.mjs', 'scripts/seed-dev.mjs'], { cwd: app, env: appEnv(), stdio: 'pipe' });
}

const log = createWriteStream(path.join(out, 'server.log'));
const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-p', String(PORT)], { cwd: app, env: appEnv() });
server.stdout.pipe(log, { end: false });
server.stderr.pipe(log, { end: false });
process.on('exit', () => server.kill());

for (let i = 0; ; i++) {
  try { await fetch(`${BASE}/api/coverage`); break; } catch {
    if (i > 60) throw new Error('server did not start');
    await sleep(500);
  }
}
await sleep(1000);

if (flags.has('--serve')) {
  console.log(`serving ${BASE}`);
  await new Promise(() => {});
}

const suites = readdirSync(path.join(here, 'suites')).filter((f) => f.endsWith('.mjs'))
  .map((f) => f.replace('.mjs', '')).filter((n) => !wanted.length || wanted.includes(n));
for (const name of suites) {
  const t = Date.now();
  try {
    await (await import(pathToFileURL(path.join(here, 'suites', `${name}.mjs`)))).default();
    console.log(`done ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.failures.push({ suite: name, id: 'CRASH', severity: 'harness', title: 'suite crashed', detail: e.stack });
    console.log(`CRASH ${name}: ${e.stack}`);
  }
}

const timings = Object.fromEntries(Object.entries(results.timings).map(([k, v]) => {
  const s = [...v].sort((a, b) => a - b);
  return [k, { n: s.length, p50: Math.round(s[Math.floor(s.length / 2)]), max: Math.round(s.at(-1)) }];
}));
const suffix = wanted.length ? `-${wanted.join('-')}` : '';
writeFileSync(path.join(out, `report${suffix}.json`), JSON.stringify({ ...results, timings }, null, 2));
console.log(`\n${results.checks} checks, ${results.failures.length} failed, ${results.observations.length} observations`);
for (const f of results.failures) console.log(`  [${f.severity}] ${f.suite}/${f.id} ${f.title} ${(JSON.stringify(f.detail) || '').slice(0, 220)}`);
for (const o of results.observations) console.log(`  (obs) ${o.suite}/${o.id} ${o.title} ${(JSON.stringify(o.data) || '').slice(0, 300)}`);
server.kill();
await disconnect();
process.exit(0);
