// Checks on the page as it will be published: files it needs exist, generated parts are in place,
// the exported data has only the public fields, and published pictures carry no metadata.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { hasMetadata } from '../tools/lib/media.mjs';
import { siteRoot } from './helpers.mjs';

const page = readFileSync(join(siteRoot, 'index.html'), 'utf8');

test('every local file the page links to exists', () => {
  // src="..." and href="..." values that are local paths (not http, #anchors, mailto or data:).
  const refs = [...page.matchAll(/\b(?:src|href)="([^"#?]+)[^"]*"/g)]
    .map(m => m[1])
    .filter(ref => !/^(?:https?:|mailto:|data:|\/\/)/.test(ref));
  assert.ok(refs.length > 10, 'expected the page to link its own files');
  const missing = refs.filter(ref => !existsSync(join(siteRoot, ref)));
  assert.deepEqual(missing, []);
});

test('every generated part has its start and end marker', () => {
  for (const name of ['pill', 'hero-list', 'hero-open', 'builds', 'updated', 'activity']) {
    assert.ok(page.includes(`<!-- gen:${name} -->`), `gen:${name} start`);
    assert.ok(page.includes(`<!-- /gen:${name} -->`), `gen:${name} end`);
  }
});

test('the exported data has only the public fields', () => {
  const data = JSON.parse(readFileSync(join(siteRoot, 'data', 'projects.json'), 'utf8'));
  const allowed = new Set(['id', 'name', 'status', 'goal', 'next', 'done', 'total', 'progress', 'created',
    'lastWorked', 'finished', 'after', 'order', 'repo', 'steps', 'log', 'media']);
  assert.ok(data.projects.length > 0);
  for (const project of data.projects) {
    const extra = Object.keys(project).filter(key => !allowed.has(key));
    assert.deepEqual(extra, [], `${project.name} has fields that are not public`);
  }
});

// Every picture under media/ (none until previews are on). A raw phone photo here would publish
// its GPS position, so this fails on any file that still has metadata.
test('published pictures carry no metadata', () => {
  const mediaRoot = join(siteRoot, 'media');
  if (!existsSync(mediaRoot)) return;
  const files = [];
  const walk = dir => readdirSync(dir).forEach(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path); else files.push(path);
  });
  walk(mediaRoot);
  const dirty = files.filter(file => /\.(jpe?g|png)$/i.test(file) && hasMetadata(readFileSync(file)));
  assert.deepEqual(dirty, []);
  const unsupported = files.filter(file => !/\.(jpe?g|png)$/i.test(file));
  assert.deepEqual(unsupported, [], 'only cleaned JPEG and PNG files belong in media/');
});
