// ─── The widget kit, copied from Basheer ──────────────────────────────────────
// Basheer owns the widget engine: the kit, its engines and every widget ship in
// the app, which runs nothing else. This copies them into widget-kit/, laid out
// at the paths the app serves them from, so a page here loads exactly as it does
// on a phone, and writes widget-kit/catalogue.json, the list Nafeer checks
// widget blocks against. Never edit the copy: change Basheer, then sync.
// docs/widgets.md.
//
//   npm run widgets:sync                              Basheer at ../../Basheer
//   BASHEER_DIR=D:/Repos/Basheer npm run widgets:sync
//
// Fails, copying nothing, on what would break in the app: a folder named with a
// leading "_" (the APK leaves it out), a widget name the app refuses, a widget
// without its page or still, a page that loads from the network.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASHEER = path.resolve(process.env.BASHEER_DIR || path.join(ROOT, '..', '..', 'Basheer'));
const SRC_WIDGETS = path.join(BASHEER, 'app', 'src', 'main', 'assets', 'widgets');
const SRC_FONTS = path.join(BASHEER, 'app', 'src', 'main', 'res', 'font');
const OUT = path.join(ROOT, 'widget-kit');
const OUT_WIDGETS = path.join(OUT, 'assets', 'widgets');
const OUT_FONTS = path.join(OUT, 'res', 'font');
const CATALOGUE = path.join(OUT, 'catalogue.json');

// Basheer: WIDGET_NAME (WidgetMetadata.kt), FONTS (WidgetStage.kt), the kinds WidgetTest knows.
const WIDGET_NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
const FONTS = [
  'readex_pro_regular.ttf', 'readex_pro_medium.ttf', 'readex_pro_semibold.ttf', 'readex_pro_bold.ttf',
  'noto_naskh_arabic_regular.ttf', 'noto_naskh_arabic_bold.ttf',
];
const KINDS = ['tune', 'run', 'decide', 'handle'];
const TEXT = /\.(js|css|html|json|svg)$/i;

function fail(problems) {
  console.error(`widgets:sync: nothing copied.\n  ${[].concat(problems).join('\n  ')}`);
  process.exit(1);
}

/** Every file under dir, as paths relative to it with forward slashes, sorted. */
function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, base) : [path.relative(base, full).split(path.sep).join('/')];
  }).sort();
}

/** sha256 of files, line endings ignored so a Windows checkout hashes the same. */
function hashOf(dir, files) {
  const h = crypto.createHash('sha256');
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(dir, f));
    h.update(f).update('\0').update(TEXT.test(f) ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes).update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

function git(...args) {
  try { return execFileSync('git', ['-C', BASHEER, ...args], { encoding: 'utf8' }).trim(); } catch { return null; }
}

// ── Check the source ──────────────────────────────────────────────────────────

if (!fs.existsSync(path.join(SRC_WIDGETS, 'shared', 'kit.js'))) {
  fail(`no kit at ${SRC_WIDGETS}. Set BASHEER_DIR to the Basheer repo.`);
}

const files = walk(SRC_WIDGETS);
const problems = [];
for (const f of files) {
  if (f.split('/').some((part) => part.startsWith('_'))) problems.push(`${f}: a name starting with "_" is left out of the APK`);
}
const names = fs.readdirSync(SRC_WIDGETS, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name !== 'shared')
  .map((e) => e.name)
  .sort();
for (const name of names) {
  const dir = path.join(SRC_WIDGETS, name);
  if (!WIDGET_NAME.test(name)) problems.push(`${name}: not a name the app accepts`);
  if (!fs.existsSync(path.join(dir, 'still.svg'))) problems.push(`${name}: no still.svg`);
  const page = path.join(dir, 'index.html');
  if (!fs.existsSync(page)) { problems.push(`${name}: no index.html`); continue; }
  const html = fs.readFileSync(page, 'utf8');
  if (!html.includes('../shared/kit.js')) problems.push(`${name}: index.html does not load the kit`);
  if (/(src|href)=["']https?:/.test(html)) problems.push(`${name}: index.html loads from the network`);
  const meta = path.join(dir, 'widget.json');
  if (fs.existsSync(meta)) {
    let json = null;
    try { json = JSON.parse(fs.readFileSync(meta, 'utf8')); } catch (e) { problems.push(`${name}: widget.json does not parse (${e.message})`); }
    if (json && !KINDS.includes(json.kind)) problems.push(`${name}: widget.json kind "${json.kind}" is none of ${KINDS.join(', ')}`);
  }
}
for (const font of FONTS) {
  if (!fs.existsSync(path.join(SRC_FONTS, font))) problems.push(`res/font/${font}: missing`);
}
if (problems.length) fail(problems);

// ── Copy ──────────────────────────────────────────────────────────────────────

const previous = fs.existsSync(CATALOGUE) ? JSON.parse(fs.readFileSync(CATALOGUE, 'utf8')) : null;

fs.rmSync(OUT_WIDGETS, { recursive: true, force: true });
fs.rmSync(OUT_FONTS, { recursive: true, force: true });
for (const f of files) {
  const to = path.join(OUT_WIDGETS, f);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(SRC_WIDGETS, f), to);
}
fs.mkdirSync(OUT_FONTS, { recursive: true });
for (const font of FONTS) fs.copyFileSync(path.join(SRC_FONTS, font), path.join(OUT_FONTS, font));

// ── Catalogue ─────────────────────────────────────────────────────────────────

const gradle = fs.readFileSync(path.join(BASHEER, 'app', 'build.gradle.kts'), 'utf8');
const versionCode = Number(gradle.match(/versionCode\s*=\s*(\d+)/)?.[1]) || null;
const changed = git('status', '--porcelain', '--', 'app/src/main/assets/widgets', 'app/src/main/res/font');

const widgets = {};
for (const name of names) {
  const dir = path.join(SRC_WIDGETS, name);
  const own = walk(dir);
  const metaPath = path.join(dir, 'widget.json');
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : null;
  const pageTitle = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/<title>([^<]*)<\/title>/)?.[1]?.trim() || null;
  widgets[name] = {
    // A widget written before the kit (projection) has no widget.json: its params
    // are in a comment at the top of its index.html.
    kit: !!meta,
    kind: meta?.kind ?? null,
    title: meta?.title ?? pageTitle,
    engines: meta?.engines ?? [],
    params: meta?.params ?? null,
    values: meta?.values ?? {},
    goals: meta?.goals ?? {},
    example: meta?.example ?? null,
    still: `file:///android_asset/widgets/${name}/still.svg`,
    // The first Basheer build carrying it, as far as syncs have seen.
    since: previous?.widgets?.[name]?.since ?? versionCode,
    hash: hashOf(dir, own),
  };
}

const sharedFiles = files.filter((f) => f.startsWith('shared/')).map((f) => f.slice('shared/'.length));
const catalogue = {
  source: {
    commit: git('rev-parse', 'HEAD'),
    uncommitted: !!changed,
    versionCode,
  },
  kit: { hash: hashOf(path.join(SRC_WIDGETS, 'shared'), sharedFiles), files: sharedFiles },
  fonts: FONTS,
  widgets,
};
fs.writeFileSync(CATALOGUE, `${JSON.stringify(catalogue, null, 2)}\n`);

// ── Report ────────────────────────────────────────────────────────────────────

const before = Object.keys(previous?.widgets || {});
const added = names.filter((n) => !before.includes(n));
const removed = before.filter((n) => !names.includes(n));
const edited = names.filter((n) => before.includes(n) && previous.widgets[n].hash !== widgets[n].hash);
console.log(`widgets:sync: ${names.length} widgets from Basheer ${catalogue.source.commit?.slice(0, 8) ?? '(no git)'}, versionCode ${versionCode}, kit ${catalogue.kit.hash}.`);
if (added.length) console.log(`  new (since ${versionCode}): ${added.join(', ')}`);
if (edited.length) console.log(`  changed: ${edited.join(', ')}`);
if (previous && previous.kit?.hash !== catalogue.kit.hash) console.log('  the kit changed');
if (removed.length) console.warn(`  GONE from Basheer: ${removed.join(', ')}. Lessons naming them show an empty widget.`);
if (changed) console.warn('  Basheer has uncommitted widget changes: this copy is ahead of its commit.');
