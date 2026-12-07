// Turns data/projects.json and the GitHub repo list into the HTML fragments of index.html.
// Pure functions: data in, HTML string out. build.mjs puts the fragments into the page.

import { PREVIEWS_ENABLED } from './media.mjs';

// Escapes text for HTML. Every value from a note or from GitHub goes through this.
export function esc(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, ch => entities[ch]);
}

const STATUS_WORD = { active: 'Active', paused: 'Paused', idea: 'Planned', done: 'Done', dropped: 'Dropped' };
export const statusWord = status => STATUS_WORD[status] || status;

// "today", "3 days ago", "2 weeks ago"... counted from the export date, so a rebuild is stable.
export function ago(isoDate, exportDate) {
  if (!isoDate) return 'not started';
  const days = Math.round((Date.parse(exportDate) - Date.parse(isoDate)) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

// The project shown as "Now": the first active one in the public order, else the first one.
export const openProject = projects => projects.find(p => p.status === 'active') || projects[0];

// ---------- the hero

export function pill(open) {
  return `<a class="pill" href="#builds"><span>Now: ${esc(open.name)}</span><span class="muted">Step ${open.done + 1} of ${open.total}</span></a>`;
}

// The list on the left of the tracker window: one row per project with a progress ring.
export function heroList(projects, open) {
  return projects.map(p => `
              <div class="t${p === open ? ' is-on' : ''}"><i style="--k:${p.progress / 100}" aria-hidden="true"></i><b>${esc(p.name)}</b><time>${p.progress}%</time><span>${esc(statusWord(p.status))} · ${p.next ? esc(p.next) : 'all steps done'}</span></div>`).join('');
}

// The right side of the tracker window: goal, the two newest log lines, the next step, a bar.
export function heroOpen(open) {
  const firstSentence = open.goal.split('. ')[0].replace(/\.$/, '');
  const log = open.log.slice(0, 2).reverse(); // oldest of the two first, like a chat
  const logLines = log.map(entry => `
                <div class="d-msg d-msg--log" data-step><small>${esc(entry.date)}</small>${esc(entry.text)}</div>`).join('');
  return `
                <div class="d-goal"><b>${esc(open.name)}</b><span>${esc(firstSentence)}.</span></div>${logLines}
                <div class="d-tool" data-step>Next step · ${esc(open.next)}</div>
                <div class="d-bar" data-step><span style="--k:${open.progress / 100}"><i></i></span><b>${open.done} of ${open.total} steps</b></div>`;
}

// ---------- the three build cards

export const BUILD_CARDS = [
  { name: 'ESP32 Component Lab', title: 'Tests every part on an ESP32', line: 'One component at a time, each with its wiring written down.' },
  { name: 'RC Car Mapper', title: 'Maps rooms from an RC car', line: 'The ESP32-CAM on a small RC car, driven over Wi-Fi.' },
  { name: 'Indoor Drone', title: 'Flies a small drone, the last project', line: 'A drone that finds its own way through the house.' },
];

const CHECK_ICON = '<svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5"/></svg>';

// Five steps around the first open one, so the card shows where the project stands.
export function visibleSteps(steps, count = 5) {
  const firstOpen = steps.findIndex(step => !step.done);
  const from = Math.max(0, Math.min(firstOpen < 0 ? 0 : firstOpen - 1, steps.length - count));
  return steps.slice(from, from + count);
}

function checklistPanel(project) {
  const rows = visibleSteps(project.steps).map(step => `
                    <li class="ui-check${step.done ? ' is-done' : ''}"><span class="ui-check__box">${CHECK_ICON}</span><span class="ui-check__label">${esc(step.text)}</span></li>`).join('');
  return `
              <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:340px;--ax:max(24px, 50% - 170px);--ay:32px;--ay-sm:20px">
                <div class="ui ui-panel ui-checks">
                  <div class="ui-checks__head"><div class="ui-title">${esc(project.name)}</div><span class="ui-spacer"></span><div class="ui-meta">${project.done} of ${project.total}</div></div>
                  <div class="ui-checks__bar"><i style="--k:${(project.progress / 100).toFixed(2)}"></i></div>
                  <ul class="ui-checks__list">${rows}
                  </ul>
                </div>
              </div></div>`;
}

// A row of pictures the visitor scrolls sideways (no autoplay). Used only when previews are on
// and the project has pictures; tabindex lets keyboard users scroll it with the arrow keys.
export function previewStrip(project) {
  const pictures = project.media.map(m => `
                <img src="${esc(m.src)}" alt="${esc(m.alt)}" width="${m.width}" height="${m.height}" loading="lazy" decoding="async">`).join('');
  return `
              <div class="shots" tabindex="0" role="group" aria-label="Pictures of ${esc(project.name)}">${pictures}
              </div>`;
}

export const showsPreviews = (project, enabled = PREVIEWS_ENABLED) => enabled && project.media?.length > 0;

export function buildCard(card, project, number, exportDate, previewsEnabled = PREVIEWS_ENABLED) {
  const title = project.repo ? `<a href="${esc(project.repo)}">${esc(card.title)}</a>` : esc(card.title);
  const panel = showsPreviews(project, previewsEnabled) ? previewStrip(project) : checklistPanel(project);
  return `
          <article class="card card--row card--open">
            <span class="step-num">${number}</span>
            <h3>${title}</h3>
            <p>${esc(card.line)} <span class="muted">${esc(statusWord(project.status))}, ${ago(project.lastWorked, exportDate)}.</span></p>
            <div class="panel">${panel}
            </div>
          </article>`;
}

export function buildCards(projects, exportDate, previewsEnabled = PREVIEWS_ENABLED) {
  return BUILD_CARDS.map((card, i) => {
    const project = projects.find(p => p.name === card.name);
    return project ? buildCard(card, project, i + 1, exportDate, previewsEnabled) : '';
  }).join('');
}

// ---------- dates and the GitHub list

export function updatedDate(isoDate) {
  const shown = new Date(isoDate + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<time datetime="${esc(isoDate)}">${esc(shown)}</time>`;
}

export function activityRow(repo) {
  return `
              <li><a class="act" href="${esc(repo.url)}"><span class="act__repo">${esc(repo.repo)}</span><span class="act__msg">${esc(repo.msg)}</span><time datetime="${esc(repo.date)}">${esc(repo.date)}</time></a></li>`;
}

// Replaces what sits between <!-- gen:name --> and <!-- /gen:name --> in the page, at every
// place the pair appears. Throws when there is none, so a renamed section cannot silently stop
// updating.
export function fillMarker(html, name, body) {
  const start = `<!-- gen:${name} -->`;
  const end = `<!-- /gen:${name} -->`;
  let result = '';
  let rest = html;
  let filled = 0;
  for (;;) {
    const from = rest.indexOf(start);
    const to = from < 0 ? -1 : rest.indexOf(end, from);
    if (from < 0 || to < 0) break;
    result += rest.slice(0, from + start.length) + body + end;
    rest = rest.slice(to + end.length);
    filled++;
  }
  if (!filled) throw new Error(`marker gen:${name} missing in index.html`);
  return result + rest;
}

// Fills every generated part of the page from the project data and, when given, the repository
// list (null keeps the activity rows the page already has). build.mjs and preview-project.mjs
// both use it, so the preview is the page the build would write.
export function fillPage(html, data, repos) {
  const projects = data.projects;
  const open = openProject(projects);
  html = fillMarker(html, 'pill', pill(open));
  html = fillMarker(html, 'hero-list', heroList(projects, open));
  html = fillMarker(html, 'hero-open', heroOpen(open));
  html = fillMarker(html, 'builds', buildCards(projects, data.updated));
  html = fillMarker(html, 'updated', updatedDate(data.updated));
  if (repos) {
    html = fillMarker(html, 'activity', repos.map(activityRow).join('') + '\n            ');
    // site.js refreshes the list in the browser, but only ever shows the repos named here.
    html = html.replace(/data-repos="[^"]*"/, `data-repos="${esc(repos.map(r => r.repo).join(' '))}"`);
  }
  return html;
}
