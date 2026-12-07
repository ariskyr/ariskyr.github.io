#!/usr/bin/env node
// Fills the generated parts of index.html from data/projects.json and the public GitHub activity.
// Each part sits between <!-- gen:<name> --> and <!-- /gen:<name> --> and is replaced whole.
//
//   node tools/build.mjs            (run after export-projects.mjs; leak-scan checks the result on commit)

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaks } from './rules.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const USER = 'ariskyr';
const data = JSON.parse(readFileSync(join(root, 'data', 'projects.json'), 'utf8'));
const P = data.projects;
const byName = n => P.find(p => p.name === n);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const statusWord = { active: 'Active', paused: 'Paused', idea: 'Planned', done: 'Done', dropped: 'Dropped' };
const DAY = 864e5;
const ago = iso => {
  if (!iso) return 'not started';
  const d = Math.round((Date.parse(data.updated) - Date.parse(iso)) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : `${Math.round(d / 30)} months ago`;
};
const check = '<svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5"/></svg>';

// The open project in the hero: the first active one in the public order.
const open = P.find(p => p.status === 'active') || P[0];

const parts = {
  pill: () => `<a class="pill" href="#builds"><span>Now: ${esc(open.name)}</span><span class="muted">Step ${open.done + 1} of ${open.total}</span></a>`,

  'hero-list': () => P.map(p => `
              <div class="t${p === open ? ' is-on' : ''}"><i style="--k:${p.progress / 100}" aria-hidden="true"></i><b>${esc(p.name)}</b><time>${p.progress}%</time><span>${esc(statusWord[p.status] || p.status)} · ${p.next ? esc(p.next) : 'all steps done'}</span></div>`).join(''),

  'hero-open': () => {
    const log = open.log.slice(0, 2).reverse();
    return `
                <div class="d-goal"><b>${esc(open.name)}</b><span>${esc(open.goal.split('. ')[0].replace(/\.$/, ''))}.</span></div>${log.map(l => `
                <div class="d-msg d-msg--log" data-step><small>${esc(l.date)}</small>${esc(l.text)}</div>`).join('')}
                <div class="d-tool" data-step>Next step · ${esc(open.next)}</div>
                <div class="d-bar" data-step><span style="--k:${open.progress / 100}"><i></i></span><b>${open.done} of ${open.total} steps</b></div>`;
  },

  builds: () => ['ESP32 Component Lab', 'RC Car Mapper', 'Indoor Drone'].map((n, i) => {
    const p = byName(n);
    if (!p) return '';
    const title = { 'ESP32 Component Lab': 'Tests every part on an ESP32', 'RC Car Mapper': 'Maps rooms from an RC car', 'Indoor Drone': 'Flies a small drone, the last project' }[n];
    const line = { 'ESP32 Component Lab': 'One component at a time, each with its wiring written down.', 'RC Car Mapper': 'The ESP32-CAM on a small RC car, driven over Wi-Fi.', 'Indoor Drone': 'A drone that finds its own way through the house.' }[n];
    const firstOpen = p.steps.findIndex(s => !s.done);
    const from = Math.max(0, Math.min(firstOpen < 0 ? 0 : firstOpen - 1, p.steps.length - 5));
    const shown = p.steps.slice(from, from + 5);
    return `
          <article class="card card--row card--open">
            <span class="step-num">${i + 1}</span>
            <h3>${p.repo ? `<a href="${esc(p.repo)}">${esc(title)}</a>` : esc(title)}</h3>
            <p>${esc(line)} <span class="muted">${esc(statusWord[p.status])}, ${ago(p.lastWorked)}.</span></p>
            <div class="panel">
              <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:340px;--ax:max(24px, 50% - 170px);--ay:32px;--ay-sm:20px">
                <div class="ui ui-panel ui-checks">
                  <div class="ui-checks__head"><div class="ui-title">${esc(p.name)}</div><span class="ui-spacer"></span><div class="ui-meta">${p.done} of ${p.total}</div></div>
                  <div class="ui-checks__bar"><i style="--k:${(p.progress / 100).toFixed(2)}"></i></div>
                  <ul class="ui-checks__list">${shown.map(s => `
                    <li class="ui-check${s.done ? ' is-done' : ''}"><span class="ui-check__box">${check}</span><span class="ui-check__label">${esc(s.text)}</span></li>`).join('')}
                  </ul>
                </div>
              </div></div>
            </div>
          </article>`;
  }).join(''),


  updated: () => `<time datetime="${esc(data.updated)}">${esc(new Date(data.updated + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</time>`,
};

// Recently updated public repositories, fetched at build time so the page reads without script.
// A repo whose name or description hits a leak rule is left out (and so is a fork). The names that
// pass are written into data-repos, and site.js only ever shows those when it refreshes the dates.
async function activity() {
  try {
    const r = await fetch(`https://api.github.com/users/${USER}/repos?sort=pushed&per_page=30`, { headers: { 'User-Agent': 'site-build' } });
    if (!r.ok) throw new Error(r.status);
    return (await r.json())
      .filter(x => !x.fork && !x.private && !leaks(`${x.name} ${x.description || ''} ${x.homepage || ''}`))
      .slice(0, 7)
      .map(x => ({ repo: x.name, msg: x.description || x.language || 'No description yet', date: x.pushed_at.slice(0, 10), url: x.html_url }));
  } catch (e) {
    console.warn(`build: GitHub repositories not fetched (${e.message}); keeping the current rows`);
    return null;
  }
}
const row = a => `
              <li><a class="act" href="${esc(a.url)}"><span class="act__repo">${esc(a.repo)}</span><span class="act__msg">${esc(a.msg)}</span><time datetime="${esc(a.date)}">${esc(a.date)}</time></a></li>`;

let html = readFileSync(join(root, 'index.html'), 'utf8');
const put = (name, body) => {
  const re = new RegExp(`(<!-- gen:${name} -->)[\\s\\S]*?(<!-- /gen:${name} -->)`, 'g');
  if (!re.test(html)) { console.error(`build: marker gen:${name} missing in index.html`); process.exit(1); }
  html = html.replace(re, (_, a, b) => `${a}${body}${b}`);
};
for (const [name, fn] of Object.entries(parts)) put(name, fn());
const acts = await activity();
if (acts) {
  put('activity', acts.map(row).join('') + '\n            ');
  html = html.replace(/data-repos="[^"]*"/, `data-repos="${esc(acts.map(a => a.repo).join(' '))}"`);
}
writeFileSync(join(root, 'index.html'), html);
console.log(`build: index.html filled from ${P.length} projects${acts ? ` and ${acts.length} repositories` : ''}`);
