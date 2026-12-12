#!/usr/bin/env node
// ─── serve-widget-kit ─────────────────────────────────────────────────────────
// Copies widget-kit/ into public/ at the paths the app serves it from
// (docs/widgets.md §5), so a widget loads here exactly as on a phone:
//
//   widget-kit/assets/widgets/**  →  public/assets/widgets/**
//   widget-kit/res/font/*.ttf     →  public/res/font/*.ttf
//
// Static files, served by the CDN: a preview costs no function call. Runs
// before `dev` and `build`; the copies are git-ignored, widget-kit/ is the
// source (and is itself written only by `npm run widgets:sync`).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'widget-kit');
const PAIRS = [
  [path.join(KIT, 'assets', 'widgets'), path.join(ROOT, 'public', 'assets', 'widgets')],
  [path.join(KIT, 'res', 'font'), path.join(ROOT, 'public', 'res', 'font')],
];

for (const [from, to] of PAIRS) {
  if (!fs.existsSync(from)) {
    console.error(`serve-widget-kit: ${path.relative(ROOT, from)} is missing. Run npm run widgets:sync.`);
    process.exit(1);
  }
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}
console.log('serve-widget-kit: widget-kit copied into public/');
