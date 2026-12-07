// The HTML fragments build.mjs puts into index.html.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as render from '../tools/lib/render.mjs';

const project = (overrides = {}) => ({
  id: 'esp32-component-lab', name: 'ESP32 Component Lab', status: 'active',
  goal: 'Learn C++ on the ESP32. One part at a time.', next: 'Flash a hello-world',
  done: 1, total: 4, progress: 25, lastWorked: '2026-12-01', repo: null,
  steps: [{ text: 'Inventory', done: true }, { text: 'Flash', done: false }, { text: 'LED', done: false }, { text: 'Button', done: false }],
  log: [{ date: '2026-12-01', text: 'flashed' }, { date: '2026-11-30', text: 'created' }],
  media: [],
  ...overrides,
});

test('esc escapes everything HTML treats specially', () => {
  assert.equal(render.esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(render.esc(null), '');
});

test('text from notes is escaped in every fragment', () => {
  const p = project({ name: 'Lab <script>', next: '<b>x</b>' });
  for (const html of [render.pill(p), render.heroList([p], p), render.heroOpen(p)]) {
    assert.ok(!html.includes('<script>'), html);
    assert.ok(!html.includes('<b>x</b>'), html);
  }
});

test('the pill names the open project and its next step number', () => {
  assert.match(render.pill(project()), /Now: ESP32 Component Lab.*Step 2 of 4/);
});

test('the open project is the first active one', () => {
  const list = [project({ name: 'A', status: 'done' }), project({ name: 'B', status: 'active' })];
  assert.equal(render.openProject(list).name, 'B');
  assert.equal(render.openProject([project({ name: 'C', status: 'idea' })]).name, 'C');
});

test('ago counts from the export date', () => {
  assert.equal(render.ago('2026-12-07', '2026-12-07'), 'today');
  assert.equal(render.ago('2026-12-06', '2026-12-07'), 'yesterday');
  assert.equal(render.ago('2026-12-01', '2026-12-07'), '6 days ago');
  assert.equal(render.ago('2026-11-01', '2026-12-07'), '5 weeks ago');
  assert.equal(render.ago(null, '2026-12-07'), 'not started');
});

test('visibleSteps shows five steps around the first open one', () => {
  const steps = Array.from({ length: 10 }, (_, i) => ({ text: `s${i}`, done: i < 6 }));
  assert.deepEqual(render.visibleSteps(steps).map(s => s.text), ['s5', 's6', 's7', 's8', 's9']);
  assert.equal(render.visibleSteps(steps.slice(0, 3)).length, 3);
});

test('a build card links its title only when the repo is public', () => {
  const card = render.BUILD_CARDS[0];
  assert.doesNotMatch(render.buildCard(card, project(), 1, '2026-12-07'), /<h3><a /);
  assert.match(render.buildCard(card, project({ repo: 'https://github.com/x/y' }), 1, '2026-12-07'), /<h3><a href="https:\/\/github.com\/x\/y">/);
});

test('with previews off, a card with pictures still shows its checklist', () => {
  const p = project({ media: [{ src: 'media/x/1.jpg', alt: 'The board', width: 800, height: 600 }] });
  const html = render.buildCard(render.BUILD_CARDS[0], p, 1, '2026-12-07', false);
  assert.match(html, /ui-checks/);
  assert.doesNotMatch(html, /class="shots"/);
});

test('with previews on, a card with pictures shows the strip instead', () => {
  const p = project({ media: [{ src: 'media/x/1.jpg', alt: 'The board', width: 800, height: 600 }] });
  const html = render.buildCard(render.BUILD_CARDS[0], p, 1, '2026-12-07', true);
  assert.match(html, /class="shots"/);
  assert.match(html, /<img src="media\/x\/1.jpg" alt="The board" width="800" height="600" loading="lazy"/);
  assert.doesNotMatch(html, /ui-checks/);
});

test('with previews on, a card without pictures keeps its checklist', () => {
  const html = render.buildCard(render.BUILD_CARDS[0], project(), 1, '2026-12-07', true);
  assert.match(html, /ui-checks/);
});

test('fillMarker fills every copy of a marker and refuses a missing one', () => {
  const page = 'a<!-- gen:x -->old<!-- /gen:x -->b<!-- gen:x -->old<!-- /gen:x -->c';
  assert.equal(render.fillMarker(page, 'x', 'NEW'), 'a<!-- gen:x -->NEW<!-- /gen:x -->b<!-- gen:x -->NEW<!-- /gen:x -->c');
  assert.throws(() => render.fillMarker(page, 'y', 'NEW'), /marker gen:y missing/);
});
