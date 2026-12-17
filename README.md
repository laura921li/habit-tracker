# Habits — a flexible habit tracker (iPhone web app)

Zero-dependency PWA: plain HTML/CSS/JS modules + IndexedDB. No build step, no backend, works offline.
Data stays on your device; use **Settings → Export backup** regularly.

## Features
- **Sections**: group habits (Sickness Prevention, Stress Management, …), collapsible on Today, reorderable.
- **Daily notes**: turn on "Ask for a note" per habit with a custom prompt (e.g. "Which activity did you do?").
  Recent answers appear as one-tap chips. Any habit can take a note via ✎. Notes are searchable on the habit page.
- **Frequency**: every day, or N× per week. Weekly habits show "2/3 this week" and streaks count in weeks.
- **Views**: Week (with notes), Month, Year (12 mini-months), Year in pixels, plus an Overview heatmap of every habit.
- **Stats**: current/longest streak, days done this year out of days elapsed (%), this month, this week, all time,
  and the weekly goal hit rate for weekly habits.
- **Rename / rule history**: *Habits → (habit) → Rename or change rule…* records the new name, rule, start date and reason.
  The streak and history carry over. The page shows "formerly …", the History timeline lists every change,
  calendars mark the day it took effect, and past days show the name in effect at the time.
  Tick "Just fixing a typo" to edit in place without a history entry.
- Log past days with the ‹ › arrows on Today, or tap any calendar day.

## Run locally
```sh
npm start          # python3 -m http.server 5173 → http://localhost:5173
npm test           # stats/streak unit tests (node:test, no installs)
```
End-to-end self-test: open http://localhost:5173/tests/e2e.html in a browser.
**It wipes that origin's database**, so only run it against localhost, never the hosted copy you use.

## Put it on your iPhone
A PWA needs HTTPS to install and work offline, so host the folder on any static host. Then on the iPhone:
**Safari → open the URL → Share → Add to Home Screen.**

Free options (upload this folder as-is; there's no build step):
- **GitHub Pages**: push to a repo → Settings → Pages → deploy from branch `main` / root.
- **Netlify Drop** (app.netlify.com/drop) or **Cloudflare Pages**: drag-and-drop the folder.

Data is tied to the URL (origin). If you ever move hosts, export first, then import on the new URL.

## Updating
After changing files, bump `CACHE` in `sw.js` (e.g. `habits-v2`). The installed app picks up the update the
next time it's opened (it may take two launches).

## Files
- `js/stats.js`: pure streak/stat logic (unit-tested in `tests/stats.test.mjs`)
- `js/store.js`: in-memory state mirrored to IndexedDB (`js/db.js`), export/import
- `js/app.js`: screens, routing (`#/today`, `#/habit/:id`, `#/month`, `#/year`, `#/manage…`, `#/settings`), note sheet
- `js/components.js`: month/year/pixel/week/heatmap renderers
- `sw.js` + `manifest.webmanifest`: offline + home-screen install
- `scripts/make_icons.py`: regenerates `icons/*.png` (stdlib only)

## Importing from Evoday

Export from Evoday (Settings → Export), then convert just the habits you want:

```sh
python3 -I scripts/evoday_to_json.py ~/Downloads/XXXX-Evoday.evoday ~/Downloads/evoday-habits-import.json "Drink water" "Read" ...
```

In the app: **Settings → Import…** → pick the `.json`. Files made this way are *merge* imports: they add the habits
(with their full completion history) and keep everything already in the tracker. Importing the same file twice adds nothing.
Evoday has no per-day notes, so only completions come across. Optional: put emoji/section/name choices in `scripts/evoday-map.json` (gitignored; format in the script header).

## Hosting

Live at **https://laura921li.github.io/habit-tracker/** (GitHub Pages, `gh-pages` branch).

To publish changes: bump `CACHE` in `sw.js`, commit to `main`, then `npm run deploy`. That runs the unit tests and
force-pushes only the app files (no `tests/` or `scripts/`) to `gh-pages`. It's live about a minute later, and installed
copies switch to the new version on their second launch.
