#!/usr/bin/env node
// Blocks anything that must not be public: work details, home-setup details, personal contact data, secrets.
//
//   node tools/leak-scan.mjs --staged        files staged for commit (the pre-commit hook)
//   node tools/leak-scan.mjs --all           every tracked file (CI, before deploying)
//   node tools/leak-scan.mjs <file>...       given files
//   node tools/leak-scan.mjs --text <file>   one file, used by export-projects.mjs
//
// Two pattern sets:
//   1. Generic patterns below (addresses, paths, keys): safe to publish.
//   2. The private denylist (names of the employer, machines, networks...): never in this repo.
//      Read from $LEAK_DENYLIST (its content; the CI secret), else $LEAK_DENYLIST_FILE, else
//      ~/.claude/guards/public-denylist.txt. No denylist = failure: the scan fails closed.
//
// A hit prints the file, the line and the rule number, never the matched text, so a CI log on a
// public repo cannot itself leak what it found.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { allRules } from './rules.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const isBinary = buf => buf.subarray(0, 8000).includes(0);
// The design kit ships demo pages, photos and vendored code; it is scanned too, except binary files.
const SKIP = [/^\.git\//, /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|pdf)$/i];

function files(args) {
  if (args.includes('--staged')) {
    return git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean)
      .map(p => ({ path: p, read: () => execFileSync('git', ['show', `:${p}`], { maxBuffer: 1 << 28 }) }));
  }
  if (args.includes('--all')) {
    return git('ls-files', '-z').split('\0').filter(Boolean).map(p => ({ path: p, read: () => readFileSync(p) }));
  }
  return args.filter(a => !a.startsWith('--')).map(p => ({ path: p, read: () => readFileSync(p) }));
}

const args = process.argv.slice(2);
const rules = allRules();
let hits = 0;

for (const f of files(args)) {
  if (SKIP.some(r => r.test(f.path))) continue;
  let buf;
  try { buf = f.read(); } catch { continue; }
  if (isBinary(buf)) continue;
  const lines = buf.toString('utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/leak-scan:\s*allow-line/.test(line)) return; // generic false positive, marked by hand in the file
    for (const [name, re] of rules) {
      if (!re.test(line)) continue;
      console.error(`${f.path}:${i + 1}: ${name}`);
      hits++;
    }
  });
}

if (hits) {
  console.error(`\nleak-scan: ${hits} hit(s). Nothing about work, the home setup or private contact details goes public. Fix the lines above.`);
  process.exit(1);
}
console.log('leak-scan: clean');
