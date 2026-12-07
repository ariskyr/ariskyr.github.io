// The leak guard: the generic patterns, the private denylist, and the leak-scan command.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERIC } from '../tools/rules.mjs';
import { run, tool, fakeIp } from './helpers.mjs';

const rule = name => GENERIC.find(([n]) => n === name)[1];

// Each case: [rule, text, should it hit?]. Strings that would trip the scan on this very file
// are put together at runtime (fakeIp, the joins below).
const cases = [
  ['IPv4 address', `server at ${fakeIp}`, true],
  ['IPv4 address', ['10', '0', '0', '1'].join('.'), true],
  ['IPv4 address', 'd="M3.099.813.823"', false],             // SVG path numbers
  ['IPv4 address', 'version 1.2.100', false],                 // a version, three parts
  ['email address', ['me', 'mail.org'].join('@'), true],
  ['email address', 'family=Geist:wght@400..700', false],     // a font URL
  ['email address', 'lucide@1.2.100', false],                 // a package version
  ['email address', ['me', 'users.noreply.github.com'].join('@'), false],
  ['email address', ['you', 'example.com'].join('@'), false],
  ['localhost with a port', ['localhost', '3000'].join(':'), true],
  ['Windows drive path', ['D:', 'stuff', 'file.txt'].join('\\'), true],
  ['Windows drive path', 'a ratio of 1:2', false],
  ['token-like string', 'ghp_' + 'a'.repeat(20), true],
  ['MAC address', ['aa', 'bb', 'cc', 'dd', 'ee', 'ff'].join(':'), true],
];

for (const [name, text, expected] of cases) {
  test(`${name}: ${expected ? 'catches' : 'ignores'} "${text}"`, () => {
    assert.equal(rule(name).test(text), expected);
  });
}

// ---------- the command

function withFiles(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'leak-scan-test-'));
  try {
    const paths = Object.entries(files).map(([name, text]) => {
      const path = join(dir, name);
      writeFileSync(path, text);
      return path;
    });
    return fn(paths);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a clean file passes', () => {
  withFiles({ 'clean.txt': 'An ESP32 lab and an RC car.\n' }, paths => {
    const result = run(tool('leak-scan.mjs'), paths);
    assert.equal(result.status, 0, result.stderr);
  });
});

test('a denylisted word fails, and the output never repeats it', () => {
  withFiles({ 'bad.txt': 'line one\nI work at SecretCorp\n' }, paths => {
    const result = run(tool('leak-scan.mjs'), paths);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /bad\.txt:2: denylist rule 1/);
    assert.doesNotMatch(result.stderr + result.stdout, /secretcorp/i);
  });
});

test('a generic hit fails and names the rule', () => {
  withFiles({ 'net.txt': `nas at ${fakeIp}\n` }, paths => {
    const result = run(tool('leak-scan.mjs'), paths);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /net\.txt:1: IPv4 address/);
    assert.ok(!result.stderr.includes(fakeIp), 'the matched address must not be printed');
  });
});

test('the allow-line marker skips one line only', () => {
  const marker = ['leak-scan', ' allow-line'].join(':');
  withFiles({ 'marked.txt': `${fakeIp} ${marker}\n${fakeIp}\n` }, paths => {
    const result = run(tool('leak-scan.mjs'), paths);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /marked\.txt:2:/);
    assert.doesNotMatch(result.stderr, /marked\.txt:1:/);
  });
});

test('without a denylist the scan refuses to pass (fails closed)', () => {
  withFiles({ 'clean.txt': 'nothing here\n' }, paths => {
    const emptyHome = mkdtempSync(join(tmpdir(), 'no-home-'));
    try {
      const result = run(tool('leak-scan.mjs'), paths, {
        LEAK_DENYLIST: '',
        LEAK_DENYLIST_FILE: join(emptyHome, 'missing.txt'),
        HOME: emptyHome,
        USERPROFILE: emptyHome, // Windows uses this for the home folder
      });
      assert.equal(result.status, 2);
      assert.match(result.stderr, /no private denylist/);
    } finally {
      rmSync(emptyHome, { recursive: true, force: true });
    }
  });
});
