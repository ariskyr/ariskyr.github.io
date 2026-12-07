#!/usr/bin/env node
// Fills the generated parts of index.html from data/projects.json and the public GitHub repos.
// Each part sits between <!-- gen:<name> --> and <!-- /gen:<name> --> and is replaced whole.
// The HTML itself is written by tools/lib/render.mjs (fillPage).
//
//   node tools/build.mjs            (after export-projects.mjs; leak-scan checks the result on commit)

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillPage } from './lib/render.mjs';
import { recentRepos } from './lib/github.mjs';

const siteRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = join(siteRoot, 'index.html');

const data = JSON.parse(readFileSync(join(siteRoot, 'data', 'projects.json'), 'utf8'));

try {
  const repos = await recentRepos();
  writeFileSync(pagePath, fillPage(readFileSync(pagePath, 'utf8'), data, repos));
  console.log(`build: index.html filled from ${data.projects.length} projects${repos ? ` and ${repos.length} repositories` : ''}`);
} catch (error) {
  console.error(`build: ${error.message}`);
  process.exit(1);
}
