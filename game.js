// The game section's X-ray view: tabs pick a scene; hovering the picture (or pressing X-ray)
// draws what the code does on top of it, one step at a time, and marks the matching code lines.
//
// Markup (index.html, #game): each scene is a [role=tabpanel] with data-steps="N". Inside it,
// any element with data-s takes part in the steps:
//   data-s="2"       shown from step 2 on (until the X-ray stops)
//   data-s="2-3"     shown at steps 2 and 3 only; several ranges separated by spaces
//   step 0           means X-ray off (its hint text uses data-s="0-0")
// A scene with two code files gives each file (and its tab) the steps it belongs to: "0-3", "4-4".
// Code lines get .is-mark when on (the design kit's highlight); everything else gets .is-on.
// Without script, the first scene shows as a plain picture next to its code.

const STEP_MS = 1800;

const root = document.querySelector('[data-xray]');
if (root) setUp(root);

// "2" -> step >= 2; "2-3" -> 2 <= step <= 3; "1-1 3-3" -> either range.
function isOnAt(spec, step) {
  return spec.split(' ').some(range => {
    const [from, to] = range.split('-').map(Number);
    if (step < from) return false;
    if (to === undefined || Number.isNaN(to)) return step > 0; // open range: while the X-ray runs
    return step <= to;
  });
}

function setUp(root) {
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const toggle = root.querySelector('[data-xray-toggle]');
  const panelOf = tab => document.getElementById(tab.getAttribute('aria-controls'));

  let panel = panelOf(tabs.find(tab => tab.getAttribute('aria-selected') === 'true'));
  let step = 0;
  let timer = null;
  let pinned = false;   // turned on with the X-ray button (or a tap on touch screens)
  let hovering = false; // the mouse is over the picture
  let inView = false;

  root.classList.add('is-ready'); // from here on, CSS hides each step until it is on

  function render() {
    for (const el of panel.querySelectorAll('[data-s]')) {
      const on = isOnAt(el.dataset.s, step);
      el.classList.toggle(el.classList.contains('ui-code__ln') ? 'is-mark' : 'is-on', on);
    }
  }

  function start() {
    if (timer) return;
    root.classList.add('is-xray');
    const steps = Number(panel.dataset.steps);
    step = 1;
    render();
    timer = setInterval(() => { step = step % steps + 1; render(); }, STEP_MS);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    root.classList.remove('is-xray');
    step = 0;
    render();
  }

  // One place decides whether the X-ray runs.
  function update() {
    if ((pinned || hovering) && inView) start(); else stop();
  }

  function setPinned(value) {
    pinned = value;
    toggle.setAttribute('aria-pressed', String(pinned));
    update();
  }

  function select(tab) {
    stop();
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
      panelOf(other).hidden = !selected;
    }
    panel = panelOf(tab);
    tab.scrollIntoView({ block: "nearest", inline: "nearest" }); // the tab row scrolls sideways on small screens
    update();
  }

  // Tabs: click, or arrow keys / Home / End as in any tab list.
  for (const tab of tabs) tab.addEventListener('click', () => select(tab));
  root.querySelector('[role="tablist"]').addEventListener('keydown', event => {
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    tab.focus();
    select(tab);
  });

  toggle.addEventListener('click', () => setPinned(!pinned));

  // A mouse hovering the picture runs the X-ray; a tap (touch, pen) toggles it like the button.
  for (const shot of root.querySelectorAll('.xr__shot')) {
    shot.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovering = true; update(); } });
    shot.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') { hovering = false; update(); } });
    shot.addEventListener('click', event => { if (event.pointerType !== 'mouse') setPinned(!pinned); });
  }

  // Off screen, nothing runs.
  new IntersectionObserver(entries => {
    inView = entries.some(entry => entry.isIntersecting);
    update();
  }).observe(root);
}
