# ariskyr.github.io

My personal site: hobby projects (a Unity game, embedded C++ builds, older work), the home server in general terms and
recent GitHub activity. Static HTML, no build step on the server.

## Run it

Open `index.html` through any static server, e.g. `npx serve .`

## Update the project tracker

```sh
node tools/export-projects.mjs --notes <folder with project notes>   # writes data/projects.json
node tools/build.mjs                                                 # fills index.html from it
```

Only notes marked `public: true` are exported, and only the fields `export-projects.mjs`
whitelists. The export is leak-scanned before it is written.

## Preview a project before it goes public

```sh
node tools/preview-project.mjs "RC Car Mapper" --notes <folder>   # add --no-serve for the text only
```

Prints exactly what the note would publish, leak-scans that data and the page built with it,
then serves that page on this machine only (port 8766) and opens it. The note counts as public for this
run only; nothing in the repo is written or pushed.

## Tests

```sh
npm test          # or: node --test "tests/*.test.mjs"
```

No dependencies; Node 22+ only. CI runs the tests and the leak scan before every deploy, and a
failure stops the deploy. The tests cover the leak rules, the export (only public notes and
fields), the publish preview, the HTML fragments, and the picture metadata stripping.

## Preview pictures (off for now)

A project note can list pictures for its build card:

```yaml
public-media:
  - board.jpg | The ESP32 on the bench
```

The text after `|` is the alt text. While `PREVIEWS_ENABLED` in `tools/lib/media.mjs` is
false, nothing is copied and the cards keep their checklists. When it is true, the export copies
each picture from `--media <folder>` into `media/<project>/`, removing its metadata (GPS,
camera, time) first, and the card shows a strip of pictures you scroll sideways. JPEG and PNG
only; save them upright, because stripping also drops the rotation flag.

## Guards

- `tools/leak-scan.mjs` checks every staged file (`.githooks/pre-commit`; enable with
  `git config core.hooksPath .githooks`) and every tracked file in CI before deploy.
- It uses generic patterns (IP addresses, local paths, hosts with ports, emails, key formats)
  plus a private denylist that never lives in this repo: the `LEAK_DENYLIST` secret in CI, a
  local file otherwise. Without the denylist the scan fails, so nothing deploys.
- A hit prints only the file, line and rule number, never the matched text.

The design kit under `assets/` comes from the taste-skill plugin.
