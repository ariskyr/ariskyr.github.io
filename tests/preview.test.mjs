// The publish preview, run in its text-only mode (--no-serve) on the notes in fixtures/notes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run, tool, siteRoot } from './helpers.mjs';

const fixtures = join(siteRoot, 'tests', 'fixtures', 'notes');
const preview = (name, env) => run(tool('preview-project.mjs'), [name, '--notes', fixtures, '--no-serve'], env);

test('preview shows what a private note would publish, and changes nothing', () => {
  const pageBefore = readFileSync(join(siteRoot, 'index.html'), 'utf8');
  const result = preview('Secret Plan');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Secret Plan: not public yet/);
  assert.match(result.stdout, /goal\s+Not for the site\./);
  assert.match(result.stdout, /leak-scan: clean/);
  assert.equal(readFileSync(join(siteRoot, 'index.html'), 'utf8'), pageBefore);
});

test('preview finds a note by its plain name and says when it is already public', () => {
  const result = preview('test robot');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Test Robot: already public/);
});

test('preview fails when the note would leak', () => {
  const result = preview('Secret Plan', { LEAK_DENYLIST: 'secret\n' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Fix the note before making it public/);
});

test('preview fails on a note that does not exist', () => {
  const result = preview('No Such Project');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no note "Project - No Such Project\.md"/);
});
