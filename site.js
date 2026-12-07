// Refreshes the "recently updated" list from GitHub's public API when it scrolls into view.
// Only repositories named in data-repos (written by tools/build.mjs after its leak check) are shown,
// so a new repository appears only after the next build. Without script, or when GitHub says no
// (60 requests an hour per visitor), the rows written at build time stay.
const list = document.querySelector('[data-activity]');
const state = document.querySelector('[data-act-state]');
const allowed = new Set((list?.dataset.repos || '').split(' ').filter(Boolean));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function refresh() {
  try {
    const r = await fetch('https://api.github.com/users/ariskyr/repos?sort=pushed&per_page=30');
    if (!r.ok) return;
    const rows = (await r.json()).filter(x => allowed.has(x.name)).slice(0, 7);
    if (!rows.length) return;
    list.innerHTML = rows.map(x => `<li><a class="act" href="${esc(x.html_url)}"><span class="act__repo">${esc(x.name)}</span><span class="act__msg">${esc(x.description || x.language || 'No description yet')}</span><time datetime="${esc(x.pushed_at.slice(0, 10))}">${esc(x.pushed_at.slice(0, 10))}</time></a></li>`).join('');
    if (state) state.textContent = 'live from GitHub';
  } catch { /* keep the built rows */ }
}

if (list && allowed.size && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); refresh(); } });
  io.observe(list);
}
