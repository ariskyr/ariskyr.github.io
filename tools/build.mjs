#!/usr/bin/env node
// Fills the generated parts of index.html from data/projects.json and the public GitHub repos.
// Each part sits between <!-- gen:<name> --> and <!-- /gen:<name> --> and is replaced whole.
// The HTML itself is written by tools/lib/render.mjs.
//
//   node tools/build.mjs            (after export-projects.mjs; leak-scan checks the result on commit)

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaks } from './rules.mjs';
import * as render from './lib/render.mjs';

const GITHUB_USER = 'ariskyr';
const siteRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = join(siteRoot, 'index.html');

const data = JSON.parse(readFileSync(join(siteRoot, 'data', 'projects.json'), 'utf8'));
const projects = data.projects;
const open = render.openProject(projects);

// The newest public repositories, fetched now so the page reads without script. Forks and any
// repo whose name, description or homepage hits a leak rule are left out. Returns null when
// GitHub cannot be reached; the rows already in the page then stay.
async function recentRepos() {
  try {
    const response = await fetch(`https://api.github.com/users/${GITHUB_USER}/repos?sort=pushed&per_page=30`, { headers: { 'User-Agent': 'site-build' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const repos = await response.json();
    return repos
      .filter(r => !r.fork && !r.private && !leaks(`${r.name} ${r.description || ''} ${r.homepage || ''}`))
      .slice(0, 7)
      .map(r => ({ repo: r.name, msg: r.description || r.language || 'No description yet', date: r.pushed_at.slice(0, 10), url: r.html_url }));
  } catch (error) {
    console.warn(`build: GitHub repositories not fetched (${error.message}); keeping the current rows`);
    return null;
  }
}

let html = readFileSync(pagePath, 'utf8');
try {
  html = render.fillMarker(html, 'pill', render.pill(open));
  html = render.fillMarker(html, 'hero-list', render.heroList(projects, open));
  html = render.fillMarker(html, 'hero-open', render.heroOpen(open));
  html = render.fillMarker(html, 'builds', render.buildCards(projects, data.updated));
  html = render.fillMarker(html, 'updated', render.updatedDate(data.updated));

  const repos = await recentRepos();
  if (repos) {
    html = render.fillMarker(html, 'activity', repos.map(render.activityRow).join('') + '\n            ');
    // site.js refreshes the list in the browser, but only ever shows the repos named here.
    html = html.replace(/data-repos="[^"]*"/, `data-repos="${render.esc(repos.map(r => r.repo).join(' '))}"`);
  }
  writeFileSync(pagePath, html);
  console.log(`build: index.html filled from ${projects.length} projects${repos ? ` and ${repos.length} repositories` : ''}`);
} catch (error) {
  console.error(`build: ${error.message}`);
  process.exit(1);
}
