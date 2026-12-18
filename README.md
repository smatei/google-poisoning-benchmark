# Google Poisoning Benchmark

Daily benchmark of Google SERP providers against a real browser (natural search): hard poisoning (AI review with
Claude), soft poisoning ([Nozzle method](https://nozzle.io/research/poisoned-google-serps/)) and the match of the results with the browser.

- Site: https://smatei.github.io/google-poisoning-benchmark/ (statistics per day, trend, the pages of the
  last 2 days side by side with the browser); one page per view: `trend/`, `keywords/`, `downloads/`, `method/`, `providers/` (how each provider is called, with curl)
- Downloads: one release per day, https://github.com/smatei/google-poisoning-benchmark/releases, with one
  archive per source: `scraped/<request>/N.html` (page N+1) and `parsed/<request>/serp.json`, plus
  `stats-<date>.json`

## Layout

| Path | What |
|---|---|
| `web/` | the site (Vue 3, no build step); `app.js` reads `data/`; `index.html` is the template of every page, `parts/` the texts shared by the plain HTML and the app (intro, method) |
| `tools/pages.mjs` | writes the pages of the site (`site/index.html`, `site/<view>/index.html`: title, description, canonical, Open Graph, the content as plain HTML for search engines) and `site/sitemap.xml` |
| `tools/build.mjs` | builds `site/` (web + data) and `release/<date>/` from the samples folder |
| `tools/publish.mjs` | pushes `site/` to the `gh-pages` branch (one commit, no history), uploads the releases and deletes the local `release/<date>/` already on GitHub, except the newest (`--no-cleanup` keeps them) |
| `site/`, `release/` | generated, not committed on `main` |

`site/data/`: `dates.json`, `pages.json` (days with pages), `summary.json` (trend),
`stats/<date>.json`, `pages/<date>/<source>.zip` (pages without scripts, read with HTTP range requests).

Sources are published as: `browser`, `cloro.ai` (cloro), `dataforseo`, `dataforseo-rp` (dataforseo-resolve-poisoned:
dataforseo with `"resolve_poisoned_results": true`), `dat.ai` (dataigoogle), `dat.ai-geo` (dataigoogle-city: dat.ai
with the latitude / longitude in `geo`), `oxylabs` (Web Scraper API realtime, source google with the url), `decodo`,
`pserp` (proserpv2google), `pserp-test` (proserpv2google-test: proserpv2google with `"engine": "test"`), `scraper.com`
(scraper), `scraperapi.com` (scraperapi), `scrape.do` (scrapedogoogle), `litescrape.com` (litescrape: the uule of
the request), `litescrape.com-geo` (litescrape-geo: latitude / longitude; from 2026-12-02).

## Every day

Requirements: Node 22+, git, and the GitHub CLI (`gh auth login` once) for the releases.

1. Take the samples (GoogleSearchSamples), mark the hard poisoning, run `GoogleSamplesBenchmark <date>`
   (writes `stats\<date>.json` in the samples folder).
2. In this folder:

   ```
   node tools/build.mjs 2026-11-16
   node tools/publish.mjs 2026-11-16
   ```

   `build.mjs` options: `--samples=D:\_webgit\awr\test-google-samples` (default), `--keep=2` (days with pages
   on the site, default 2: a day is about 415 MB and GitHub Pages allows 1 GB), `--no-release`, `--web` (only the
   pages of the site, after a change of `web/`). Without a date it builds the newest day.
   A retry of a day: run both again with that date (the site pages and the release are replaced).

Locally: `node tools/build.mjs --web`, then `python -m http.server 8000 -d site` and http://localhost:8000/.

GitHub Pages: Settings -> Pages -> Deploy from a branch -> `gh-pages` / `(root)`.

Search engines: submit https://smatei.github.io/google-poisoning-benchmark/sitemap.xml in Google Search Console
(a `robots.txt` of the project would not be read: it belongs to the root of `smatei.github.io`). The old links
(`#view=...&date=...`) are redirected to the new pages.
