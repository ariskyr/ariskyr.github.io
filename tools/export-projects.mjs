#!/usr/bin/env node
// Exports the project notes marked `public: true` to data/projects.json for the site.
//
//   node tools/export-projects.mjs --notes <folder with "Project - *.md" notes> [--out data/projects.json]
//
// Only these fields leave the notes: name, status, the one-line goal under the title, the steps
// (text and ticked), next, dates, the last five log lines, the chain link (`after`) and the repo
// when that repo is public on GitHub. Never the folder, the notes section, the inventory or anything
// else. The result is run through leak-scan before it is written: one hit and nothing is written.

import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const notesDir = arg('--notes') || process.env.PROJECT_NOTES;
const here = dirname(fileURLToPath(import.meta.url));
const out = arg('--out', join(here, '..', 'data', 'projects.json'));
if (!notesDir) { console.error('export-projects: pass --notes <folder> (or set PROJECT_NOTES)'); process.exit(2); }

function split(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return null;
  const props = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch { v = v.slice(1, -1); } }
    props[kv[1]] = v;
  }
  return { props, body: m[2] };
}

// Markdown to plain words: links, wikilinks, emphasis and code marks go; the words stay.
const plain = s => s
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, (_, t) => t.replace(/^Project - /, ''))
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/[`*_]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function section(body, name) {
  const m = body.match(new RegExp(`^## ${name}\\s*\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'));
  return m ? m[1] : '';
}

async function isPublicRepo(url) {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/.exec(url || '');
  if (!m) return false;
  try {
    const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, { headers: { 'User-Agent': 'site-export' } });
    if (!r.ok) return false;
    return (await r.json()).private === false;
  } catch { return false; }
}

const projects = [];
for (const file of readdirSync(notesDir).filter(f => /^Project - .+\.md$/.test(f)).sort()) {
  const note = split(readFileSync(join(notesDir, file), 'utf8'));
  if (!note || String(note.props.public) !== 'true') continue;
  const { props, body } = note;
  const name = file.replace(/^Project - /, '').replace(/\.md$/, '');
  const goal = plain((body.match(/^# .+\r?\n([^\n#][^\n]*)/m) || [])[1] || '');
  const steps = [...section(body, 'Steps').matchAll(/^- \[( |x)\] (.+)$/gm)].map(s => ({ text: plain(s[2]), done: s[1] === 'x' }));
  const log = [...section(body, 'Log').matchAll(/^- (\d{4}-\d{2}-\d{2}): (.+)$/gm)].map(l => ({ date: l[1], text: plain(l[2]) })).slice(-5).reverse();
  const done = steps.filter(s => s.done).length;
  const progress = props.progress !== undefined && props.progress !== '' ? Number(props.progress)
    : steps.length ? Math.round(100 * done / steps.length) : 0;
  projects.push({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name,
    status: props.status || 'idea',
    goal,
    next: plain(props.next || ''),
    done, total: steps.length, progress,
    created: props.created || null,
    lastWorked: props['last-worked'] || null,
    finished: props.finished || null,
    after: props.after ? plain(props.after) : null,
    order: props['public-order'] ? Number(props['public-order']) : 99,
    repo: (await isPublicRepo(props.repo)) ? props.repo : null,
    steps,
    log,
  });
}
projects.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

const json = JSON.stringify({ updated: new Date().toISOString().slice(0, 10), projects }, null, 2) + '\n';

// Scan before writing.
const tmp = mkdtempSync(join(tmpdir(), 'export-'));
const probe = join(tmp, 'projects.json');
writeFileSync(probe, json);
try {
  execFileSync(process.execPath, [join(here, 'leak-scan.mjs'), probe], { stdio: 'inherit' });
} catch {
  console.error('export-projects: the export would leak (lines above refer to the JSON). Fix the project notes; nothing was written.');
  rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}
rmSync(tmp, { recursive: true, force: true });
writeFileSync(out, json);
console.log(`export-projects: ${projects.length} public project(s) -> ${out}`);
