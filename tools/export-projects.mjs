#!/usr/bin/env node
// Exports the project notes marked `public: true` to data/projects.json for the site.
//
//   node tools/export-projects.mjs --notes <folder with "Project - *.md" notes>
//                                  [--media <folder with the pictures>] [--out data/projects.json]
//
// Only the fields in tools/lib/notes.mjs leave the notes: name, status, the one-line goal, the
// steps, next, dates, the last five log lines, `after`, the repo when it is public on GitHub, and
// the preview pictures listed in `public-media` (only when previews are on, see lib/media.mjs).
// The JSON is leak-scanned before it is written: one hit and nothing is written.

import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseNote, isPublicNote, noteToProject } from './lib/notes.mjs';
import { PREVIEWS_ENABLED, SUPPORTED, stripMetadata, imageSize } from './lib/media.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = join(here, '..');

function option(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
}
const notesDir = option('--notes', process.env.PROJECT_NOTES);
const mediaDir = option('--media', process.env.PROJECT_MEDIA);
const outFile = option('--out', join(siteRoot, 'data', 'projects.json'));
if (!notesDir) {
  console.error('export-projects: pass --notes <folder> (or set PROJECT_NOTES)');
  process.exit(2);
}

// Asks GitHub whether a repo link points to a public repository. Anything else counts as private.
async function isPublicRepo(url) {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/.exec(url || '');
  if (!match) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/${match[1]}/${match[2]}`, { headers: { 'User-Agent': 'site-export' } });
    if (!response.ok) return false;
    return (await response.json()).private === false;
  } catch {
    return false;
  }
}

// Copies a project's pictures into media/<id>/ without their metadata and returns their records.
function copyPictures(project) {
  if (!mediaDir) throw new Error(`${project.name} lists pictures: pass --media <folder> (or set PROJECT_MEDIA)`);
  const target = join(siteRoot, 'media', project.id);
  rmSync(target, { recursive: true, force: true }); // stale pictures of this project go
  mkdirSync(target, { recursive: true });

  return project.media.map((entry, index) => {
    const ext = extname(entry.file).toLowerCase();
    if (!SUPPORTED.includes(ext)) throw new Error(`${project.name}: ${entry.file} is not JPEG or PNG`);
    if (!entry.alt) throw new Error(`${project.name}: ${entry.file} needs alt text ("file.jpg | what it shows")`);
    const source = join(mediaDir, entry.file);
    if (!existsSync(source)) throw new Error(`${project.name}: ${entry.file} not found in the media folder`);

    const clean = stripMetadata(readFileSync(source));
    const { width, height } = imageSize(clean);
    // A plain public name: the position and the extension, nothing from the original file name.
    const fileName = `${index + 1}${ext === '.jpeg' ? '.jpg' : ext}`;
    writeFileSync(join(target, fileName), clean);
    return { src: `media/${project.id}/${fileName}`, alt: entry.alt, width, height };
  });
}

const projects = [];
for (const file of readdirSync(notesDir).filter(f => /^Project - .+\.md$/.test(f)).sort()) {
  const note = parseNote(readFileSync(join(notesDir, file), 'utf8'));
  if (!isPublicNote(note)) continue;
  const project = noteToProject(file, note, { repoIsPublic: await isPublicRepo(note.props.repo) });

  if (project.media.length && !PREVIEWS_ENABLED) {
    console.log(`export-projects: ${project.name} lists ${project.media.length} picture(s); previews are off, so none are copied`);
    project.media = [];
  } else if (project.media.length) {
    project.media = copyPictures(project);
  }
  projects.push(project);
}
projects.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

// The date shown on the site is the last day the public data changed, not the last export, so an
// hourly export of unchanged notes produces the same file (and the publish script commits nothing).
function updatedDate() {
  const today = new Date().toISOString().slice(0, 10);
  if (!existsSync(outFile)) return today;
  const previous = JSON.parse(readFileSync(outFile, 'utf8'));
  return JSON.stringify(previous.projects) === JSON.stringify(projects) ? previous.updated : today;
}

const json = JSON.stringify({ updated: updatedDate(), projects }, null, 2) + '\n';

// Scan before writing: the JSON goes to a temporary file, leak-scan checks it, and only a clean
// result replaces data/projects.json.
const tempDir = mkdtempSync(join(tmpdir(), 'export-'));
const probe = join(tempDir, 'projects.json');
writeFileSync(probe, json);
let scanPassed = true;
try {
  execFileSync(process.execPath, [join(here, 'leak-scan.mjs'), probe], { stdio: 'inherit' });
} catch {
  scanPassed = false;
}
rmSync(tempDir, { recursive: true, force: true });
if (!scanPassed) {
  console.error('export-projects: the export would leak (the lines above refer to the JSON). Fix the project notes; nothing was written.');
  process.exit(1);
}
writeFileSync(outFile, json);
console.log(`export-projects: ${projects.length} public project(s) -> ${outFile}`);
