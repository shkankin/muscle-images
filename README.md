<p align="center">
  <a href="https://musclemen.app"><img src="docs/banner.jpg" alt="Fill your poster. Then show it off. M.U.S.C.L.E. Collector, free at musclemen.app"></a>
</p>

<h1 align="center">M.U.S.C.L.E. Collector</h1>

<p align="center">
  <b>All 236 figures. Every color. One poster to fill.</b><br>
  Free · No ads · No account · Works offline
</p>

<h3 align="center"><a href="https://musclemen.app">Start your poster at musclemen.app →</a></h3>

---

In the 1980s you could send away for a poster of the M.U.S.C.L.E. figures, with a
star beside each one to fill in as you caught it.

**This is that poster.** Only now it lives on your phone, knows which colors you
have, comes with you to the toy show, and can be sent to anyone who doubts you.

## Share my poster

**One tap turns your whole collection into a poster worth posting.**

| Day one | Getting serious | Caught them all |
|:---:|:---:|:---:|
| [![A shared poster with 24 of 236 figures found](docs/share-start.jpg)](docs/share-start.jpg) | [![A shared poster with 152 of 236 figures found](docs/share-most.jpg)](docs/share-most.jpg) | [![A finished poster with all 236 figures found](docs/share-full.jpg)](docs/share-full.jpg) |
| 24 of 236 | 152 of 236 | **236 of 236** |

<p align="center"><i>Sample collections, made with the app. Click one to see it full size.</i></p>

- **Laid out like the original.** Thirteen across, the first rows stepped around the
  logo, with the glow, the green burst and that big wall of fire.
- **Your figures light up.** Everything you own gets full color, a gold frame and a
  gold star. Everything you don't stays in the shadows.
- **It does the talking.** Your count is printed at the bottom, and other collectors
  can see at a glance which figures you still need.
- **Send it anywhere.** Share it straight to a chat, a group or your feed, or save the
  picture. It's sharp enough for a 4×6 print.
- **It's made on your phone.** Nothing is uploaded until you decide to share it.

**How:** open **Stats** and tap **Share my poster**. That's the whole tutorial.

Do it today, even if you only own six. Then do it again in a month.

## Everything else it does

| The poster | Every color | The details | Your stats |
|:---:|:---:|:---:|:---:|
| ![The poster screen, four figures across, with found figures framed in gold](docs/phone-poster.webp) | ![The list screen, with colored dots showing which versions of each figure exist](docs/phone-list.webp) | ![A figure's page with photos, names and color buttons](docs/phone-detail.webp) | ![The stats screen, showing percent complete and progress by color](docs/phone-stats.webp) |
| Tap to fill the star. Hold for details. | See which colors exist and which you own. | Photos, original names and rarity class. | How far you've come, color by color. |

- **Track every color, not just every figure.** Own Muscle Man in flesh and still
  hunting the purple? Log both. Nine colors, tracked one by one.
- **See every color.** Where nobody has a photo yet, the app shows that figure
  recolored to match the real plastic, and tells you it's simulated.
- **Know what's rare.** Each color of each figure carries its own class: C for the
  most common, B for uncommon, A for the rarest.
- **Take your want list with you.** Text it to a seller, or print it as a sheet with
  pictures.
- **Find anything fast.** Search by number (`80`), range (`1-34`), US name, original
  name or Japanese name (`キン肉マン`), then filter by color and class.
- **No signal? No problem.** After your first visit, the full poster, the catalog and
  your collection all work offline.
- **Your collection is yours.** It stays on your device. No sign-up, no tracking.

### Big screen? Big poster.

<p align="center"><img src="docs/desktop.webp" width="900" alt="The full poster on a computer, thirteen figures across with the first rows stepped around the logo"></p>

On a computer you get the full sheet, 13 across, laid out like the original.

## Put it on your phone

It runs in the browser, so there's nothing to download from an app store. Add it to
your home screen and it opens like any other app.

- **iPhone:** open [musclemen.app](https://musclemen.app) in Safari, tap **Share**,
  then **Add to Home Screen**.
- **Android:** open it in Chrome, tap the **⋮** menu, then **Add to Home screen**.

On iPhone, do this *before* you start logging. The home-screen app keeps its own
collection, separate from Safari's.

> **Back it up now and then.** Your collection is saved only on your device and
> doesn't sync. **Stats → Back up** saves a copy, and you can load it on a new phone
> from **Settings → Import collection**.

## What's in the catalog

| | |
|---|---|
| Figures | **236**, all named: the 233 on the poster, plus #234–236 |
| Figure and color combinations | **1,527** |
| With a rarity class | 1,527, every one |
| With a photo | 1,214 |
| With a color-matched simulation until a photo turns up | 313 |
| With a Japanese name | 145 |

Gaps are left blank rather than guessed. Know something we don't?
[Open an issue](https://github.com/shkankin/muscle-images/issues/new).

## Links

- [Buy me a coffee](https://buymeacoffee.com/btring): keeps this free and ad-free
- [Wing Kong Toy Exchange](https://wingkongtoyexchange.com): buying & selling vintage toys
- [Report a bug](https://github.com/shkankin/muscle-images/issues/new)

## For developers

Plain HTML, CSS and JavaScript. No framework, no build step: edit a file and it's
live. This repository holds the app, the catalog (`figures.json`) and every image,
and is served by GitHub Pages.

```
python -m http.server 8000
```

Then open `http://localhost:8000`. The test suites and how to run them are in
[`scripts/tests`](scripts/tests), and [`CLAUDE.md`](CLAUDE.md) has the full working
notes: design rules, data model, shipping and known traps.

## Credits

Catalog data is based on the **Master Checklist** compiled by **Brian Bonanno**, with
help from community references including musclefigures.com, Nathan's M.U.S.C.L.E. Blog
and the Kinnikuman Wiki. Figure photography came from the **University of
M.U.S.C.L.E.**, now defunct. Thank you to everyone who documented this line before the
sites went dark.

M.U.S.C.L.E. and Kinnikuman are trademarks of their respective owners. This is a free,
non-commercial fan project, not affiliated with Mattel, Bandai, Yudetamago or Shueisha.
