// Shared by leak-scan.mjs and build.mjs. See leak-scan.mjs for what each set is.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const GENERIC = [
  ['IPv4 address', /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.]*\d)/],
  ['localhost with a port', /\blocalhost:\d+/i],
  ['Windows drive path', /\b[A-Za-z]:[\\/](?![\\/])[^\s"'<>]*/],
  ['home-directory path', /(?:\/home\/|\/Users\/|C:\\Users\\)[A-Za-z]/],
  ['.local / .lan / .internal host', /\b[\w-]+\.(?:local|lan|internal|home\.arpa)\b/i],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token-like string', /\b(?:ghp_|gho_|github_pat_|sk-ant-|sk-|xox[bp]-|AKIA)[A-Za-z0-9_-]{12,}/],
  ['email address', /\b[\w.+-]+@(?!users\.noreply\.github\.com\b)(?!example\.(?:com|org|net)\b)(?:[\w-]+\.)+[a-z]{2,}\b/i],
  ['MAC address', /\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/i],
];

export function loadDenylist() {
  let text = process.env.LEAK_DENYLIST;
  if (!text) {
    const file = process.env.LEAK_DENYLIST_FILE || join(homedir(), '.claude', 'guards', 'public-denylist.txt');
    if (existsSync(file)) text = readFileSync(file, 'utf8');
  }
  if (!text || !text.trim()) {
    console.error('leak-scan: no private denylist found (LEAK_DENYLIST, LEAK_DENYLIST_FILE or ~/.claude/guards/public-denylist.txt). Refusing to pass.');
    process.exit(2);
  }
  return text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map((src, i) => {
    try { return [`denylist rule ${i + 1}`, new RegExp(src, 'i')]; }
    catch { console.error(`leak-scan: denylist rule ${i + 1} is not a valid regex`); process.exit(2); }
  });
}


export const allRules = () => [...GENERIC, ...loadDenylist()];
export const leaks = text => allRules().some(([, re]) => re.test(text));
