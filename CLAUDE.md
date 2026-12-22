# M.U.S.C.L.E. Collector — working notes

**v4.3** · [musclemen.app](https://musclemen.app) · `shkankin/muscle-images`

A vanilla-JS PWA for tracking a M.U.S.C.L.E. collection — the 236 figures of the
US Mattel release of Kinnikuman's Kinkeshi. **No framework, no build step, no
bundler.** Edit the file, it's live. Free, non-commercial, no ads.

Lives at the repo root as `CLAUDE.md` and loads automatically. Last checked
against the code at v4.3 (December 2026). **This file is the working
reference; `README.md` is the public pitch**, led by *Share my poster*. Its pictures
are in `docs/`, captured from the app with made-up collections. Retake them when
the look changes, and recheck its catalog numbers when the data does.

---

## Read this first

**The app and the images live in the same repo.** Images are served from
`raw.githubusercontent.com`, so they appear the instant they're pushed — no
Pages rebuild.

**The catalog is collective, not per-user.** The owner edits `figures.json`
through `figures-editor.html` and every user of the app sees those edits.
Collection data (what you own) is local to each device in `localStorage`.

**There is no build.** Don't add one. Don't introduce a framework, a bundler,
a package.json for the app, or ES modules. `js/app.js` is the whole application
and is loaded with a plain `<script src>`. `npm` is used for the test harness
only.

**US spelling everywhere** — "color", not "colour". Including comments.

---

## Hard invariants

Break one of these and you either corrupt a user's collection or undo a fix
that already cost a round-trip. They are not style preferences.

1. **The OWN/WANT tab is a mode and must never reset programmatically.** Not on
   swipe, not on re-render, not on close. v2.4 fixed a data-corrupting bug where
   swiping to the next figure snapped the tab back to OWN, so someone working
   through a wishlist silently recorded ownership instead. WANT is styled blue
   against OWN's gold so the live mode is unmistakable at the point of the tap.

2. **Owning any color fills the poster star, and the poster tap is binary.** The
   poster and the detail screen's per-color chips must always agree.
   - Tap **on** an unowned figure records **Flesh** — or restores the undo
     buffer, if there is one.
   - Tap **off** clears **every** owned color, first saving them to `e.last`, so
     the next tap puts them all back. A toast says so when more than one color
     is involved.
   - Any per-color edit on the detail screen sets `e.last = null`.

   This replaced the "poster touches Flesh only" rule in v3.8. That rule left the
   star lit through both halves of the toggle for any figure owned in another
   color, while quietly writing a Flesh entry nobody asked for. Never drop the
   undo buffer: clearing is only acceptable because one more tap reverses it.

3. **Nothing the user didn't ask to move may move.** Switching tab, logging a
   color and picking a filmstrip shot all repaint *in place* via `syncDetail()`.
   Only `openDetail()` and `stepFigure()` call the full `renderDetail()`, which
   drops and re-inserts `#detail` and therefore resets its `scrollTop`. If you
   find yourself calling `renderDetail()` from a click handler, you have
   reintroduced the v2.4 bounce-to-top bug. The filter sheet has the same rule:
   chips repaint through `syncFilters()`, never by rebuilding the sheet.

4. **The empty poster star stays solid white.** Never a hollow outline. The
   poster is meant to match the original printed collector poster, where every
   slot holds a solid white star you ink in as you find the figure. White vs
   gold is only ~1.4:1 apart, so owned/unowned is carried by the **cell border**
   (7.7:1) and the **star size step** — not by changing the star's shape.

5. **`APP_VERSION` in `js/app.js` and `VERSION` in `sw.js` must match.** The SW
   cache name is derived from it, and a changed `sw.js` is what makes phones
   offer the update. Forget the bump and nobody gets the release.

6. **CSP is `script-src 'self'`.** No inline handlers, no `onerror=`, no
   `eval`. Image fallbacks go through the single capture-phase `error` listener
   in `app.js` keyed off `data-fallback` (`error` doesn't bubble, hence
   capture). Every mode retries once with an uppercase `.JPG` — a few files use
   it and Pages is case-sensitive. **A window the app opens inherits this CSP**,
   so inline handlers are dead there too — the want-list Print button shipped
   dead that way from v3.6 to v3.8. Attach listeners from `app.js` instead.

7. **The collection is the only copy there is.** It lives in one browser's
   `localStorage` and is written whole, so every path that replaces it is
   dangerous. Import goes through `cleanColl()` and then **asks** (combine,
   replace, cancel) if there is anything to lose; before v4.0 any JSON file at
   all replaced everything. `refreshFromStorage()` picks up other tabs' edits
   before this one can overwrite them. A failed save must say so.

8. **Assert contrast numerically.** WCAG relative luminance, in a test. Text has
   shipped invisible twice: `--ink-3` is a mauve tuned for the plum poster and
   lands at **1.05:1** on the blue list field. A screenshot taken on the wrong
   view looks fine.

---

## Layout

```
index.html            shell: meta, CSP, manifest link, font preload, stats hero
css/app.css           every style
css/fonts.css         @font-face for self-hosted Anton + Barlow
js/app.js             the entire app — state, views, storage, SW registration
sw.js                 offline cache
manifest.json         PWA metadata
figures.json          the catalog, 236 rows
deploy.html           standalone deploy tool      (needs a GitHub token)
figures-editor.html   standalone catalog editor   (needs a GitHub token)
poster.html           standalone printable poster
images/               figure photos + app artwork (icon, wordmark, ring)
docs/                 pictures used by README.md
scripts/make-thumbs.js  makes the small .webp copies the app loads
scripts/make-simulated.js  recolors flesh photos for colors with none
scripts/tests/        8 Playwright suites — run before shipping
```

Both tools are self-contained HTML; the token needs **Contents: write**.

The six retired ES-module files, old icons and stale test copies were deleted in
August 2026 (`55dbcc6`). `deploy.html`'s `PATH_MAP` still lists some of them;
those entries are harmless. IndexedDB was dropped entirely; `localStorage` only.

---

## Running the tests

Each suite spins up its own static server on its own port, stubs
`raw.githubusercontent.com`, and asserts against the real `figures.json`.

```bash
npm i playwright
npx playwright install chromium
node scripts/tests/shell.js
```

Install Playwright **outside the repo** and point `NODE_PATH` at its
`node_modules`. There is no `.gitignore`, so an in-repo install leaves
`node_modules` and a `package.json` waiting to be committed by accident.

| suite | checks | covers |
|---|---|---|
| `shell.js` | 23 | boots from index.html, external css/js, CSP clean, manifest, fonts, SW |
| `poster-layout.js` | 65 | wordmark bleed, zero layout shift, background art, zoom button, last row clears the pill |
| `list-and-detail.js` | 71 | list rows, color dots + class letters, filmstrip, swipe, settings sheet, links, want-list sheet |
| `theme-and-icons.js` | 37 | icons, no pinned theme-color, contrast on the blue field, stats hero |
| `scroll-and-highlight.js` | 19 | default view, detail contrast, body scroll lock, return highlight |
| `ownership-modes.js` | 25 | OWN/WANT never flips on its own, scroll restore, filters, number search |
| `detail-stability.js` | 37 | scroll survives tab/chip/shot taps, button placement, poster legibility |
| `safety-and-sharing.js` | 101 | import, tabs, failed saves, search, Back/Escape, hold-to-open, poster undo, desktop wall, sharing, offline, updates |

**378 checks. All must pass before shipping.** Ports don't clash, so all eight
can run at once — under 30 seconds on a desktop. If one fails that way, re-run
it alone before believing it; the suites use fixed waits.

`safety-and-sharing.js <block>` runs one block on its own (`import`, `offline` …).

### Without downloading a browser

Preload a shim and run the suites unchanged. On Windows, use the installed Edge:

```js
// px.js
const pw = require('playwright');
const orig = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = (o = {}) => orig({ ...o, channel: 'msedge' });
```

```bash
NODE_PATH=<abs path>/node_modules node -r <abs path>/px.js scripts/tests/shell.js
```

<details>
<summary>In a Linux sandbox that can't reach the Playwright CDN</summary>

`cdn.playwright.dev` is usually blocked while `registry.npmjs.org` is not. A real
Chromium ships inside an npm package:

```bash
npm i @sparticuz/chromium
node -e "const f=require('fs'),z=require('zlib');
  f.writeFileSync('/tmp/chromium', z.brotliDecompressSync(
    f.readFileSync('node_modules/@sparticuz/chromium/bin/chromium.br')));"
chmod +x /tmp/chromium
```

Use the same shim, replacing `channel: 'msedge'` with:

```js
  executablePath: '/tmp/chromium',
  args: [...(o.args || []), '--no-sandbox', '--disable-dev-shm-usage']
```
</details>

### Writing tests

Habits that have each caught real bugs:

- **Assert contrast numerically**, never by eye.
- **Don't hit-test with `elementFromPoint` without clamping to the viewport.** A
  probe below the fold returns `null`, which reads identically to "the wrong
  element is on top" and sends you chasing a layering bug that isn't there.
- **Click the thing, don't just check it exists.** The want-list Print button
  was dead for three releases behind a passing "settings offers a want-list
  sheet" check.

And one that bit the suites themselves: **a bare `window.scrollTo` in a test
inherits `scroll-behavior: smooth`**, so sampling `scrollY` a few hundred ms
later reads mid-animation and makes an exact scroll restore look broken. Pass
`behavior: 'instant'`, the same way the app's `jumpTo()` helper does.

---

## Shipping

Two delivery modes. **Ask which one applies before you build anything.**

### A. Direct to the repo

If you have a clone and push rights, commit and push. `PATH_MAP` is irrelevant.
Still bump both versions and still run every suite.

> **Never add an image whose name differs from an existing one only by case**
> (`067ft.jpg` / `067ft.JPG`). Windows and macOS can hold only one of the pair, so
> git shows the other as permanently modified and `git add -A` then overwrites it.
> Three such pairs were cleaned up in v4.0; the lowercase photos were kept.

### B. A zip for the owner to deploy

The owner often deploys from a browser via `deploy.html`. Then:

1. Bump `APP_VERSION` (`js/app.js`) **and** `VERSION` (`sw.js`) together.
2. Run every suite.
3. Ship **only changed files**, as a **flat** zip — every file at the root, no
   directories. `deploy.html` holds a `PATH_MAP` restoring each filename to its
   repo path (`app.css` → `css/app.css`).
4. Verify the delta by composing it onto the previous full tree — placing each
   file by `PATH_MAP`'s own rules, not by hand — and re-running every suite.

> **A new source file needs a `PATH_MAP` entry.** Without one it falls back by
> extension: `.js` → `js/`, `.css` → `css/`, fonts → `fonts/`, images →
> `images/`, `.py` → `scripts/`, everything else to the root. A new test file
> lands in `js/` unless you add it. All eight current suites are mapped.

> **If a release changes `deploy.html` itself, split the delivery.** The tool
> doing the deploying is the *old* copy already open in the owner's browser, so
> new `PATH_MAP` entries in the zip aren't active yet. Ship app files +
> `deploy.html` first, have them reload the tool, then ship anything that
> depends on the new mapping.

`deploy.html` **merges** `figures.json` per field — repo values win, the build
only fills gaps — so an app update never clobbers editor work. It can't delete
files; use git for that. **Backup** downloads data files only; images are
excluded.

---

## The three views

**Poster** — the collector sheet, and the app's face. Wordmark at top with the
grid overlapping its lower points, the printed poster's artwork behind (see
Design). Tapping a cell toggles ownership (invariant 2) and the pill names the
figure for a moment. **Holding a cell, or right-clicking it, opens its details.**
A magnifier button, top left and poster only, switches between **4 and 6** across
on a phone; 8 and 10 were tried and were too cramped. Until it's used, the column
count follows screen width (4/6/8). The choice is remembered in `muscle-zoom`.

From 1001px up it is **the wall**: 13 across with the first three rows stepped
around the wordmark (2, 4, 6, then 13), as printed. `body.wall` switches it on;
`.grid::before`, `::after` and `.notch` are invisible blockers holding the middle
open. The magnifier goes to 6 there.

**List** — brand-blue field, wordmark, search, Filters button, one row per
figure with its colors as dots.
- The row's **2px border** is the ownership indicator. There is no star.
- Each dot carries the class letter for **that color**. Only A and B are
  printed; C is the common case and is implied by a blank dot. The tooltip
  always names it.
- Search takes names, a bare number (substring, narrows as you type), or an
  explicit list or range: `1-34`, `1, 7, 43`, `1-5, 20, 30-32`. `#80`, `007` and
  Japanese names work too.

**Stats** — wrestling-ring hero artwork with the completion card overlapping its
bottom rope, then sculpt/variant/want counts, per-color and per-class
breakdowns, catalog coverage. Also **Share my poster** (`drawPoster()`: the wall as
one JPEG, found figures lit), **Share want list** (plain text), and how long since
the last backup. `renderStats()` writes to `#statsBody`, **not**
`#v-stats` — the hero is static markup in `index.html` and would be wiped.

**Filters:** color and class are answered **together, against the same color**.
"Red + Class A" means the red one is class A, not "comes in red, and is class A
in something". The scope switch chooses between every color the figure was made
in and only the colors you own.

**Settings** is the gear, top right, on every screen: export/import, sharing, want
list as a printable sheet, reload catalog and pictures, links, credits. Sheets go
through `showSheet()`/`closeSheet()`, which add a history entry so Android's Back
closes the sheet instead of the app. Every outbound link goes
through `extLink()` so none can ship without `rel="noopener noreferrer"`. Stats
is **not** in Settings — it has one home, the footer tab.

**Defaults:** mobile opens on Poster, ≥1001px opens on List. Deliberately not
remembered; an earlier version persisted the choice and one tap on List pinned
the app there permanently.

---

## Ownership model

```jsonc
"001": {
  "owned": true,
  "colors": ["Flesh", "Red"],      // what you have
  "want_colors": ["Purple"],       // what you're hunting
  "want": true, "notes": "", "ts": 0,
  "last": null                     // poster undo buffer: colors cleared by a tap
}
```

Owned and wanted are independent — own #1 in Red while hunting it in Purple.
Marking a color owned removes it from the want list. Stored in `localStorage`
under `muscle-collection`. The arrays are the truth: `isOwned()` and
`isWanted()` read `colors` and `want_colors`, not the `owned`/`want` flags.
Per-color OWN/WANT tracking is the feature that makes this app the owner's own;
it must survive any simplification.

---

## Data model

```jsonc
{
  "id": "001", "num": 1, "slug": "001",
  "name": "Kinnikuman (D)",         // original Kinnikuman name
  "aka": "Muscle Man",              // US release name — the headline
  "jp": "キン肉マン",
  "origin": "The hero of Kinnikuman",
  "poster": true,                   // on the mail-away poster; false for 234–236
  "rarity": "common",               // common | uncommon | rare | grail
  "colors": ["Flesh", "Red"],       // colors this sculpt was made in
  "cls": { "Purple": "A", "Flesh": "C" },   // class PER COLOR
  "img": {},                        // not read by the app
  "notes": ""
}
```

**Letter suffixes are real.** `Kinnikuman (D)`, `Sunshine (C)` — the same
character sculpted several times across the line. Community convention, not a
typo. Don't "correct" them.

**Class is per sculpt AND per color.** C = most produced for that sculpt,
B = uncommon, A = rarest. The same figure can be C in flesh and A in purple.

**Nine colors:** Flesh, Dark Blue, Light Blue, Red, Green, Neon Orange, Salmon,
Purple, Magenta. Plain "Orange" and "Grape" were retired; the editor migrates
old rows. The swatches are defined separately in `js/app.js`,
`figures-editor.html` and `poster.html` — **change all three together.** The
letter ink on each dot (`INK`) is computed from the swatch, so never hardcode it.

**Name precedence:** `aka` is the headline everywhere; `name` sits underneath in
small type and only leads when there's no `aka`. Search matches either.

---

## Images

```
MUSCLEFigure###t.jpg          group shot thumbnail (all color variants)
MUSCLEFigure###ft.jpg         flesh front thumbnail        <- the workhorse
MUSCLEFigure###fbt.jpg        flesh back thumbnail
MUSCLEFigure###f_poster.png   flesh front, background removed, on solid black
MUSCLEFigure###f_poster.webp  the same at 300px — what the app actually loads
MUSCLEFigure###<c>t.jpg       color variants: db lb r g o s p m
MUSCLEFigure###<c>t_sim.webp  recolored stand-in, only where there is no photo
```

The trailing `t` is the thumbnail. Some figures also have the larger file without
it (`###.jpg`, `###db.jpg` …), but coverage is patchy and the app never asks
for them.

| view | asks for | falls back to |
|---|---|---|
| Poster cell, list thumb, shared poster | `f_poster.webp` | `f_poster.png` → `ft.jpg` → keshi ghost |
| Detail hero | per-color `t` file | `_sim.webp`, labeled → "No photo of this one yet" |
| Filmstrip | per-color `t` file | `_sim.webp` → button removed |
| Want-list sheet | `ft.jpg` | none |

**The `.webp` copies are made, not drawn.** The PNGs average 160KB, so scrolling
the poster once was a 38MB download; the copies are about 6KB each and the app
saves all 236 for offline use. After replacing an `f_poster.png` by git, run
`node scripts/make-thumbs.js` or **the app keeps showing the old picture**.
`deploy.html` makes the copy itself. The wordmark, list logo and ring art have
`.webp` copies too, loaded from this origin; after changing one, run the script
and bump the version.

**Simulated colors.** `scripts/make-simulated.js` recolors the flesh photo for each
catalogued color with no photo. It learns how each plastic shades from the color
photos shot on plain white (19 of them), so more of those make every stand-in
better, above all Green, Salmon and Magenta with one each. The brick-wall photos
are no use as references: different camera and light. Tested blind, stand-ins were
2.9 (CIEDE2000) from the real photo; two real photos of one color are 3.8 apart.
**Never drop the "simulated color" label** or save a stand-in under a real photo's
name: people buy from these pictures. Re-run the script after adding photos or
colors; the app prefers a real photo either way.

**`og-image.jpg`** is the link preview people see when musclemen.app is shared:
`docs/banner.jpg` at 1200×630. Keep it a JPEG under about 300KB, since some chat
apps skip heavier previews. Give a new one a new filename; old ones get cached.

**Adding images:** drop them on `deploy.html`; anything image-shaped routes to
`images/`. No catalog entry needed — URLs are built by convention and the
`<img>` hides itself on a 404. Check for an existing file whose name differs
only by case first (see Shipping).

Some files use an uppercase `.JPG` (065, 067, 073, 075, 082, 143, 172, 221). The
fallback listener retries for that automatically; don't special-case it.

---

## Design

Settled. The poster background was reopened at the owner's request in v4.0; don't
reopen the rest without being asked.

- **Brand palette, from the 1980s packaging:** `#633159` poster field,
  `#06B0FE` list field, `#FFD700` logo yellow, `#FF6600` drop-shadow orange,
  `#E60000` starburst red. This replaced an earlier brown scheme.
- **The poster background is the printed 1986 mail-away poster's scene**, redrawn as
  SVG by `posterArt()`: a pale glow behind the wordmark, mauve sinking to dark
  purple, dark streaks fanning down, one green burst off the right edge, one huge
  fire burst from the bottom left. It is placed by proportion of the page, so it
  works at any column count. It only shows in the gaps, which is why they are
  wide — don't tighten them. Scattered separate starbursts were tried through
  v3.9 and are what the owner asked to be rid of.
- **Every other field is solid, not a gradient.** White halo on the wordmark, not a black
  shadow; no shadow at all on the list logo. No tagline text in the markup — it
  lives baked into the logo image.
- **Poster cells:** black, near-square corners, italic serif number lower-left, star lower-right, **no class
  chip** — class is reference data and lives in the list dots. Uncollected sits
  back on a dim keyline (`--keyline-off`); collected takes the full gold border,
  the glow, and a larger star.
- **The detail screen has its own dark surface** (`--detail-bg`) and must not
  inherit `--field`, or its text goes invisible on the blue list. `--topbar`
  likewise follows the room you came from.
- **Settings sheet order:** things you can do, then links, then prose, then
  Done. Export and import are tinted differently because import overwrites your
  collection.
- **Phone status bar uses the system default** — no `theme-color` meta, no
  manifest `theme_color`.

---

## Traps worth knowing

**Updates (4.3, method from the MOTU Collector app).** The app asks for a new
`sw.js` on load, each time it comes back to the foreground, and every 30 minutes.
A new version downloads *completely* (one missing file cancels it), then **waits**.
`offerUpdate()` shows the bar; the tap in `restartToUpdate()` sends `SKIP_WAITING`
and the page reloads on `controllerchange`. Settings has *Check for updates*. Pages
from 4.2 and earlier can't ask, so for them the new version still takes over by itself.

- **Do not cancel pictures from the page to speed up the switch.** MOTU calls
  `window.stop()` and clears loading `<img>`s; the browser then keeps counting
  those as open and the switch hangs (over 10s in most plain-Edge runs, instant without).
  Send `FINISH` instead: the old worker aborts its own downloads.
- **Read each file fully during install.** Holding unread responses for the whole
  list uses up the six connections HTTP/1.1 allows, and the install never ends.
- While a version waits, two shell caches exist. Look things up in `CACHE` only,
  never with `caches.match()`, or a page can mix files from both.

**Overlay scroll.** The detail screen and sheets are `position: fixed` overlays.
The page behind them must be locked (`lockScroll`/`unlockScroll` — pinned body
plus a saved offset, depth-counted) or scroll chains through and restore-on-
close lands somewhere random. This presented as "weird scrolling with no
pattern."

**Smooth scrolling.** `html { scroll-behavior: smooth }` makes every
programmatic scroll animate from wherever it currently is. Flipping the inline
style to `auto` is **not enough** — it isn't recalculated before the scroll
starts. Use `jumpTo()` and `jumpIntoView()`, which pass `behavior: 'instant'`.

**The background layers size themselves.** `.field` and `.bursts` fill the page by
CSS. Don't set heights on them from script: that counted toward the height it was
measured from, so the page could only ever grow. `renderBursts()` redraws only
when the size really changes; phones fire `resize` every time the URL bar moves.

**Two caches in `sw.js`, on purpose.** `muscle-v<version>` holds the app and is
replaced each release. `muscle-images` holds pictures and the live catalog and
**must not carry the version**, or every release deletes everyone's pictures.
Pictures are checked for a newer copy at most daily; *Reload catalog and pictures*
skips the wait. They are fetched with CORS — an opaque copy is charged megabytes
of quota and can't be drawn on the share canvas.

**Late fonts move things.** Anton is about 1.5 times its size tall and Arial 1.15,
so with `line-height: normal` everything below jumps when Anton arrives. New Anton
text needs a fixed `line-height`. `fonts.css` also gives the stand-in font matching
proportions, but Safari ignores that. Only shows on a slow or busy device; the
`fonts` block in `safety-and-sharing.js` delays the fonts to force it.

**Form controls don't inherit fonts.** List rows and chips are buttons, and were
Arial for months. `button, input { font-family: inherit }` covers it.

**Images need their box reserved.** The wordmark, list logo and stats hero each
declare an `aspect-ratio`. Without it they're 0px tall until loaded, then shove
the page down and leave the burst layer measured too short. Replacing one with
different dimensions means updating the ratio.

**The progress pill floats over the grid.** It must keep
`pointer-events: none`, or it makes a dead band across the poster, and `.wrap`
needs its extra bottom padding or the last row can't scroll clear.

**Class names are global.** A bare `.hero` once leaked from the detail screen
onto the poster's starburst layer. Scope them (`.dbody .hero`, `.burst-hero`).

**`text-overflow` needs a block.** `.lname` is a `<span>`; without
`display: block` the ellipsis is ignored and long names print under the dots.

**Reserved text slots.** `.dmeta .orig` and `.dmeta .kana` render whether or not
the figure has the data, with a `min-height` **and an explicit `line-height`** —
the JP fallback font differs per platform, so leaving it at `normal` reserves a
different amount of room on Android than on iOS. This is what keeps the OWN/WANT
buttons at the same height as you swipe the set. `origin` and `notes` are still
variable-length; if those get filled in broadly, move that prose below the chips.

**Don't assert the list is shorter than the poster.** 236 rows is legitimately
taller than a 4-column grid.

**MOTU is not directly portable.** The sibling MOTU Collector app scrolls an
inner container (`ca.scrollTop`); this app scrolls the window with fixed
overlays on top. Different models — port ideas, not code.

---

## Current state

| | |
|---|---|
| Figures catalogued | 236 / 236 named |
| US release names (`aka`) | 26 / 236 |
| Japanese names | 145 / 236 |
| Class data (A/B/C) | 1,527 / 1,527 figure-color pairs |
| Poster art (`f_poster.png`) | 236 / 236 |
| Flesh-front thumbs (`ft.jpg`) | 236 / 236 |
| Color photos | 313 catalogued colors have none yet, 238 of them in #3–46. All have a labeled stand-in |
| Tests | 378 checks, 8 suites |

The owner is sourcing the remaining imagery personally; **don't go hunting for
it** (see below).

### Known gaps

1. **Japanese names: 145 of 236.** The rest were left blank rather than guessed —
   a transliterated guess isn't the character's real name. The editor has a
   *No JP name* filter.
2. **No complete full-size image tier** — only the thumbnails and poster PNGs
   cover the set.
3. **`MUSCLEFigure206lb.jpg` is mislabeled:** it shows the dark blue figure. #206 was
   never made in Light Blue (owner, December 2026). Nothing loads the file.

---

## Dead ends — do not re-investigate

Every dedicated M.U.S.C.L.E. photo archive is gone:

- **uofmuscle.com** — both `blog.` and `www.`, hijacked, now a gambling site
- **musclefigures.com** — gone; its Facebook last active 2022
- **littlerubberguys** master threads — login-walled

Search engines still serve their cached pages, which makes them **look alive**.
They are not. Treating a search snippet as evidence a site is up cost a full
round-trip once already.

The existing images were recovered from the **Wayback Machine**:

```
https://web.archive.org/cdx/search/cdx?url=musclefigures.com&matchType=domain&output=text&fl=original,timestamp,length&filter=statuscode:200&collapse=digest&limit=100000
```

Filter to >40KB and exclude the `-WxH` resize suffix. The full-size set is named
`muscle-figure-###-flesh.jpg` — **not** `fig###.jpg` (85×85 thumbs) and **not**
the checklist PDFs (128×128 embedded). Suffix `-r` means the reverse/back shot.

Remaining realistic sources are not archives at all: eBay sold listings, Yahoo
Japan or Mercari JP (search the kana name), or the owner shooting their own.

PowerShell gotchas from that recovery: `curl` is an `Invoke-WebRequest` alias
(use `curl.exe`); `$Matches` gets clobbered by a second `-match` in the same
condition; a backtick inside a double-quoted string is an escape character.
