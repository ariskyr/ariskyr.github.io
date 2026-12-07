# ariskyr.github.io

My personal site: embedded C++ projects, older work, the home server in general terms and
recent GitHub activity. Static HTML, no build step on the server. It is built with help from
Claude Code, and the site says so.

## Run it

Open `index.html` through any static server, e.g. `npx serve .`

## Update the project tracker

```sh
node tools/export-projects.mjs --notes <folder with project notes>   # writes data/projects.json
node tools/build.mjs                                                 # fills index.html from it
```

Only notes marked `public: true` are exported, and only the fields `export-projects.mjs`
whitelists. The export is leak-scanned before it is written.

## Guards

Nothing about my job and nothing that identifies my home setup goes public.

- `tools/leak-scan.mjs` checks every staged file (`.githooks/pre-commit`; enable with
  `git config core.hooksPath .githooks`) and every tracked file in CI before deploy.
- It uses generic patterns (IP addresses, local paths, hosts with ports, emails, key formats)
  plus a private denylist that never lives in this repo: the `LEAK_DENYLIST` secret in CI, a
  local file otherwise. Without the denylist the scan fails, so nothing deploys.
- A hit prints only the file, line and rule number, never the matched text.

The design kit under `assets/` comes from the taste-skill plugin.
