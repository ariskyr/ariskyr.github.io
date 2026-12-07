// The two questions the tools ask GitHub's public API. Both fail soft: no network means
// "private" for a repo link, and null (keep what the page has) for the repository list.

import { leaks } from '../rules.mjs';

export const GITHUB_USER = 'ariskyr';

// Asks GitHub whether a repo link points to a public repository. Anything else counts as private.
export async function isPublicRepo(url) {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/.exec(url || '');
  if (!match) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/${match[1]}/${match[2]}`, { headers: { 'User-Agent': 'site-export' } });
    if (!response.ok) return false;
    return (await response.json()).private === false;
  } catch {
    return false;
  }
}

// The newest public repositories, fetched now so the page reads without script. Forks and any
// repo whose name, description or homepage hits a leak rule are left out. Returns null when
// GitHub cannot be reached; the rows already in the page then stay.
export async function recentRepos() {
  try {
    const response = await fetch(`https://api.github.com/users/${GITHUB_USER}/repos?sort=pushed&per_page=30`, { headers: { 'User-Agent': 'site-build' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const repos = await response.json();
    return repos
      .filter(r => !r.fork && !r.private && !leaks(`${r.name} ${r.description || ''} ${r.homepage || ''}`))
      .slice(0, 7)
      .map(r => ({ repo: r.name, msg: r.description || r.language || 'No description yet', date: r.pushed_at.slice(0, 10), url: r.html_url }));
  } catch (error) {
    console.warn(`GitHub repositories not fetched (${error.message}); keeping the current rows`);
    return null;
  }
}
