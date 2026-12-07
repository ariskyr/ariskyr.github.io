// Reads one project note (Obsidian markdown) and turns it into the public project record.
// Pure functions only: no files, no network. export-projects.mjs does the reading and writing.

// Splits a note into its properties (the YAML block between the --- lines) and its body.
// Handles the two shapes Obsidian writes: `key: value` and a list as `key:` then `  - item` lines.
// Returns null when the note has no properties block.
export function parseNote(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;

  const props = {};
  let listKey = null; // the key whose `  - item` lines we are collecting
  for (const line of match[1].split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) {
      props[listKey].push(unquote(item[1].trim()));
      continue;
    }
    const keyValue = line.match(/^([\w-]+):\s*(.*)$/);
    if (!keyValue) continue;
    const [, key, rawValue] = keyValue;
    if (rawValue.trim() === '') {
      props[key] = [];   // may be a list; stays an empty list if no items follow
      listKey = key;
    } else {
      props[key] = unquote(rawValue.trim());
      listKey = null;
    }
  }
  // A key with no value and no items under it is an empty property, not a list.
  for (const key of Object.keys(props)) {
    if (Array.isArray(props[key]) && props[key].length === 0) props[key] = '';
  }
  return { props, body: match[2] };
}

// "text" -> text (JSON rules, so \" inside works); anything else is returned as is.
function unquote(value) {
  if (!/^".*"$/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value.slice(1, -1); }
}

// Markdown to plain words: links, wikilinks, emphasis and code marks go; the words stay.
export function plain(markdown) {
  return String(markdown)
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, (_, text) => text.replace(/^Project - /, '')) // [[Project - X|label]] -> label
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')                                                 // [text](url) -> text
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The text under a `## Name` heading, up to the next `## ` heading or the end of the note.
export function section(body, name) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex(line => line.trim() === `## ${name}`);
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => line.startsWith('## '));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n');
}

// "Project - ESP32 Component Lab.md" -> "esp32-component-lab"
export function projectId(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// One `public-media` entry: "file.jpg | what the picture shows" (the text after | is the alt text).
export function parseMediaEntry(entry) {
  const [file, ...alt] = String(entry).split('|');
  return { file: file.trim(), alt: alt.join('|').trim() };
}

// The public record for one note. These fields, and only these, reach the site.
// `repoIsPublic` is decided by the caller (it needs the network).
export function noteToProject(fileName, note, { repoIsPublic = false } = {}) {
  const { props, body } = note;
  const name = fileName.replace(/^Project - /, '').replace(/\.md$/, '');

  // The goal is the first plain line under the "# Title" heading.
  const goalLine = body.match(/^# .+\r?\n([^\n#][^\n]*)/m);
  const steps = [...section(body, 'Steps').matchAll(/^- \[( |x)\] (.+)$/gm)]
    .map(([, mark, text]) => ({ text: plain(text), done: mark === 'x' }));
  const log = [...section(body, 'Log').matchAll(/^- (\d{4}-\d{2}-\d{2}): (.+)$/gm)]
    .map(([, date, text]) => ({ date, text: plain(text) }))
    .slice(-5)      // the last five entries
    .reverse();     // newest first

  const done = steps.filter(step => step.done).length;
  const hasProgressProp = props.progress !== undefined && props.progress !== '' && !Array.isArray(props.progress);
  const progress = hasProgressProp ? Number(props.progress)
    : steps.length ? Math.round(100 * done / steps.length) : 0;

  const media = Array.isArray(props['public-media']) ? props['public-media']
    : props['public-media'] ? [props['public-media']] : [];

  return {
    id: projectId(name),
    name,
    status: props.status || 'idea',
    goal: goalLine ? plain(goalLine[1]) : '',
    next: plain(props.next || ''),
    done,
    total: steps.length,
    progress,
    created: props.created || null,
    lastWorked: props['last-worked'] || null,
    finished: props.finished || null,
    after: props.after ? plain(props.after) : null,
    order: props['public-order'] ? Number(props['public-order']) : 99,
    repo: repoIsPublic ? props.repo : null,
    steps,
    log,
    media: media.map(parseMediaEntry).filter(m => m.file), // files are copied (and cleaned) by export-projects.mjs
  };
}

export const isPublicNote = note => note !== null && String(note.props.public) === 'true';
