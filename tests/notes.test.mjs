// Reading project notes, and the export command run end to end on the notes in fixtures/notes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseNote, plain, section, noteToProject, isPublicNote, parseMediaEntry } from '../tools/lib/notes.mjs';
import { run, tool, siteRoot } from './helpers.mjs';

const fixtures = join(siteRoot, 'tests', 'fixtures', 'notes');
const robotFile = 'Project - Test Robot.md';
const robotNote = () => parseNote(readFileSync(join(fixtures, robotFile), 'utf8'));

test('parseNote reads plain values, quoted values, lists and empty values', () => {
  const { props } = robotNote();
  assert.equal(props.status, 'active');
  assert.equal(props.next, 'Wire the **motor** driver');       // quotes removed
  assert.deepEqual(props.tags, ['project']);                    // a YAML list
  assert.equal(props.finished, '');                             // empty, not a list
  assert.deepEqual(props['public-media'], ['robot.jpg | The robot on the bench']);
});

test('parseNote returns null without a properties block', () => {
  assert.equal(parseNote('# Just a heading\n'), null);
});

test('plain strips markdown but keeps the words', () => {
  assert.equal(plain('Wire the **motor** `driver`'), 'Wire the motor driver');
  assert.equal(plain('see [docs](https://example.com)'), 'see docs');
  assert.equal(plain('[[Project - Test Lamp|the lamp]] and [[Project - Test Lamp]]'), 'the lamp and Test Lamp');
});

test('section returns the text up to the next heading', () => {
  const body = '## Steps\n- a\n- b\n## Log\n- c\n';
  assert.equal(section(body, 'Steps').trim(), '- a\n- b');
  assert.equal(section(body, 'Missing'), '');
});

test('parseMediaEntry splits the file from its alt text', () => {
  assert.deepEqual(parseMediaEntry('a.jpg | The board'), { file: 'a.jpg', alt: 'The board' });
  assert.deepEqual(parseMediaEntry('b.png'), { file: 'b.png', alt: '' });
});

test('noteToProject builds the public record', () => {
  const project = noteToProject(robotFile, robotNote(), { repoIsPublic: false });
  assert.equal(project.id, 'test-robot');
  assert.equal(project.goal, 'A small robot that follows a line on the floor. It has two wheels.');
  assert.equal(project.next, 'Wire the motor driver');
  assert.deepEqual([project.done, project.total, project.progress], [1, 3, 33]);
  assert.equal(project.log[0].text, 'parts arrived, see the lamp'); // newest first
  assert.equal(project.repo, null);
  assert.deepEqual(project.media, [{ file: 'robot.jpg', alt: 'The robot on the bench' }]);
});

test('noteToProject only carries whitelisted fields', () => {
  const project = noteToProject(robotFile, robotNote());
  const allowed = ['id', 'name', 'status', 'goal', 'next', 'done', 'total', 'progress', 'created',
    'lastWorked', 'finished', 'after', 'order', 'repo', 'steps', 'log', 'media'];
  assert.deepEqual(Object.keys(project).sort(), allowed.sort());
  assert.ok(!JSON.stringify(project).includes('Private notes'), 'the Notes section must not leak');
  assert.ok(!JSON.stringify(project).includes('kept out'), 'unknown properties must not leak');
});

test('only notes marked public: true are public', () => {
  assert.equal(isPublicNote(robotNote()), true);
  assert.equal(isPublicNote(parseNote('---\npublic: false\n---\n')), false);
  assert.equal(isPublicNote(parseNote('---\nstatus: active\n---\n')), false);
  assert.equal(isPublicNote(null), false);
});

test('export-projects writes only public project notes, in public order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'export-test-'));
  try {
    const out = join(dir, 'projects.json');
    const result = run(tool('export-projects.mjs'), ['--notes', fixtures, '--out', out]);
    assert.equal(result.status, 0, result.stderr);

    const { projects } = JSON.parse(readFileSync(out, 'utf8'));
    assert.deepEqual(projects.map(p => p.name), ['Test Lamp', 'Test Robot']); // no Secret Plan, no unrelated note
    // Previews are off: the listed picture is reported, not copied.
    assert.deepEqual(projects[1].media, []);
    assert.match(result.stdout, /Test Robot lists 1 picture\(s\); previews are off/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('export-projects writes nothing when the export would leak', () => {
  const dir = mkdtempSync(join(tmpdir(), 'export-test-'));
  try {
    const out = join(dir, 'projects.json');
    // "robot" is on this run's denylist, so the export must be refused.
    const result = run(tool('export-projects.mjs'), ['--notes', fixtures, '--out', out], { LEAK_DENYLIST: 'robot\n' });
    assert.equal(result.status, 1);
    assert.throws(() => readFileSync(out), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
