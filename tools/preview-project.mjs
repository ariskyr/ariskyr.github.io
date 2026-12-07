#!/usr/bin/env node
// Shows what one project note would publish, before it is marked `public: true`.
//
//   node tools/preview-project.mjs "RC Car Mapper" [--notes <folder>] [--port 8766] [--no-serve]
//
// 1. Prints the fields the site would get from the note (the same record export-projects.mjs writes).
// 2. Leak-scans that data and the page built with it.
// 3. Serves that page on http://localhost:<port> and opens it, until Ctrl+C.
//
// The note is treated as public for this run only. Nothing in the repo is written: the page lives
// in a temporary folder, and the server takes every other file (styles, pictures) from the repo.
// Exit code 1 when the note is not found or the scan finds something (then nothing is served).

import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseNote, isPublicNote, noteToProject } from './lib/notes.mjs';
import { PREVIEWS_ENABLED } from './lib/media.mjs';
import { fillPage, statusWord } from './lib/render.mjs';
import { isPublicRepo, recentRepos } from './lib/github.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = join(here, '..');

function option(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
}
const wanted = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
const notesDir = option('--notes', process.env.PROJECT_NOTES);
const port = Number(option('--port', 8766));
const serve = !process.argv.includes('--no-serve');

if (!wanted || !notesDir) {
  console.error('preview-project: give a project name and the notes folder:\n  node tools/preview-project.mjs "RC Car Mapper" --notes <folder> (or set PROJECT_NOTES)');
  process.exit(2);
}

// "RC Car Mapper", "Project - RC Car Mapper" and "Project - RC Car Mapper.md" all find the same note.
const noteFiles = readdirSync(notesDir).filter(f => /^Project - .+\.md$/.test(f)).sort();
const wantedFile = `Project - ${wanted.replace(/^Project - /, '').replace(/\.md$/, '')}.md`;
const targetFile = noteFiles.find(f => f.toLowerCase() === wantedFile.toLowerCase());
if (!targetFile) {
  console.error(`preview-project: no note "${wantedFile}" in the notes folder`);
  process.exit(1);
}

// The site's projects as they would be: today's public notes plus this one.
const projects = [];
let target = null;
let alreadyPublic = false;
for (const file of noteFiles) {
  const note = parseNote(readFileSync(join(notesDir, file), 'utf8'));
  const isTarget = file === targetFile;
  if (isTarget && note === null) {
    console.error(`preview-project: ${file} has no properties block, so it cannot be published`);
    process.exit(1);
  }
  if (isTarget) alreadyPublic = isPublicNote(note);
  else if (!isPublicNote(note)) continue;

  const project = noteToProject(file, note, { repoIsPublic: await isPublicRepo(note.props.repo) });
  projects.push(project);
  if (isTarget) target = { project, note };
}
projects.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

// ---------- 1. what the note would publish

function printRecord({ project, note }) {
  const line = (label, text) => console.log(`  ${label.padEnd(9)} ${text}`);
  console.log(`\n${project.name}: ${alreadyPublic ? 'already public, this is what the site shows' : 'not public yet, this is what it would publish'}\n`);
  line('status', statusWord(project.status));
  line('goal', project.goal || '(none: the line under the # title is empty)');
  line('next', project.next || '-');
  line('progress', `${project.done} of ${project.total} steps (${project.progress}%)`);
  line('dates', `created ${project.created || '-'}, last worked ${project.lastWorked || '-'}, finished ${project.finished || '-'}`);
  if (project.after) line('after', project.after);
  line('order', note.props['public-order'] ? String(project.order) : 'no public-order: listed last');
  line('repo', project.repo || (note.props.repo ? 'hidden (the repo is private or unreachable)' : 'none'));
  console.log('  steps');
  for (const step of project.steps) console.log(`    [${step.done ? 'x' : ' '}] ${step.text}`);
  console.log('  log (the last five, newest first)');
  for (const entry of project.log) console.log(`    ${entry.date}: ${entry.text}`);
  if (project.media.length) {
    console.log(`  pictures${PREVIEWS_ENABLED ? '' : ' (previews are off: none would show)'}`);
    for (const m of project.media) console.log(`    ${m.file} | ${m.alt || '(no alt text: the export would refuse it)'}`);
  }
  console.log('');
}
printRecord(target);

// ---------- 2. build the page and scan both

const data = { updated: new Date().toISOString().slice(0, 10), projects: projects.map(({ media, ...p }) => ({ ...p, media: PREVIEWS_ENABLED ? media : [] })) };
const repos = serve ? await recentRepos() : null; // the activity rows; skipped for a quick check
const page = fillPage(readFileSync(join(siteRoot, 'index.html'), 'utf8'), data, repos);

const tempDir = mkdtempSync(join(tmpdir(), 'preview-'));
const dataFile = join(tempDir, 'projects.json');
const pageFile = join(tempDir, 'index.html');
writeFileSync(dataFile, JSON.stringify(data, null, 2) + '\n');
writeFileSync(pageFile, page);

let clean = true;
try {
  execFileSync(process.execPath, [join(here, 'leak-scan.mjs'), dataFile, pageFile], { stdio: 'inherit' });
} catch {
  clean = false;
}
if (!clean) {
  rmSync(tempDir, { recursive: true, force: true });
  console.error('preview-project: the scan found something (the lines above name the line in the data or the page). Fix the note before making it public.');
  process.exit(1);
}

if (!serve) {
  rmSync(tempDir, { recursive: true, force: true });
  process.exit(0);
}

// ---------- 3. serve it: the preview page at /, everything else from the repo

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path === '/' || path === '/index.html' ? pageFile : normalize(join(siteRoot, path));
  if (file !== pageFile && !file.startsWith(siteRoot + sep)) { response.writeHead(403).end(); return; } // nothing outside the repo
  if (!existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  response.end(readFileSync(file));
});

server.listen(port, 'localhost', () => {
  const url = `http://localhost:${port}/#builds`;
  console.log(`preview-project: page at ${url} (Ctrl+C to stop; nothing is published)`);
  const opener = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(opener[0], opener[1], { stdio: 'ignore', detached: true }).unref();
});

const stop = () => { server.close(); rmSync(tempDir, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
