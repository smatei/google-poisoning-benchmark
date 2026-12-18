// Google Poisoning Benchmark: the daily statistics, the trend, and the saved pages of a keyword side by side
// (the browser and one provider), read from the zips in data/pages/<date>/<source>.zip with HTTP range requests.
// Every view is a real page (tools/build.mjs writes <view path>/index.html from web/index.html, with the content as
// plain HTML for search engines); moving between the views here uses the History API, without reloading.
import { unzip } from 'https://cdn.jsdelivr.net/npm/unzipit@1.4.3/dist/unzipit.module.js';

const kRepo = 'smatei/google-poisoning-benchmark';
const kPages = [1, 2, 3, 4, 5];
// sources removed from the benchmark, hidden also in the days published before (none now: pserp-test shown again
// from 2026-11-23, no day published before has it)
const kHiddenSources = [];
const IsShown = (aSource) => aSource !== 'browser' && !kHiddenSources.includes(aSource);

// the views, their paths and titles: written by tools/build.mjs (kViews) into every page
const VIEWS = JSON.parse(document.getElementById('views').textContent);
// the site root relative to this page ('' or '../') and as an absolute url
const ROOT = document.documentElement.dataset.root || '';
const ROOT_URL = new URL(ROOT || './', location.href).href;
// the texts shared with the plain HTML of the pages (web/parts), their links made absolute
const Part = (name) => { const t = document.getElementById('part-' + name); return t ? t.innerHTML.replace(/@ROOT@/g, ROOT_URL) : ''; };
const ViewOf = (key) => VIEWS.find((v) => v.key === key) || VIEWS[0];

// the match of the organic results is in the top 50 (5 pages) until 2026-12-15, in the top 30 (3 pages) from
// 2026-12-16: Google asks to sign in from page 4; the stats keep the keys *50, with "top" = 30 or 50
const TOP_30_FROM = '2026-12-16';
const TopOf = (aStats) => (aStats && aStats.top) || 50;

const TREND_METRICS = [
  { key: 'score', label: 'Score (0-100, higher is better)' },
  { key: 'hardPct', label: 'Hard poisoning % (pages)' },
  { key: 'softPct', label: 'Soft poisoning % (pages)' },
  { key: 'title10', label: 'Title match top 10 %' },
  { key: 'title50', label: `Title match top 50 % (top 30 from ${TOP_30_FROM})` },
  { key: 'domain50', label: `Domain match top 50 % (top 30 from ${TOP_30_FROM})` },
];

const GetJson = async (url) => {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.json();
};

/** unzipit reader: HTTP range requests, or the whole file when the server does not do ranges. */
class RangeReader {
  constructor(url) { this.url = url; this.whole = null; this.length = undefined; }

  async LoadWhole() {
    const r = await fetch(this.url);
    if (!r.ok) throw new Error(r.status + ' ' + this.url);
    this.whole = new Uint8Array(await r.arrayBuffer());
    this.length = this.whole.length;
  }

  async getLength() {
    if (this.length === undefined) {
      const r = await fetch(this.url, { method: 'HEAD' });
      const n = Number(r.headers.get('content-length'));
      if (r.ok && n > 0 && !r.headers.get('content-encoding')) this.length = n;
      else await this.LoadWhole();
    }
    return this.length;
  }

  async read(offset, length) {
    if (this.whole) return this.whole.slice(offset, offset + length);
    const r = await fetch(this.url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
    if (!r.ok) throw new Error(r.status + ' ' + this.url);
    this.whole = new Uint8Array(await r.arrayBuffer());
    this.length = this.whole.length;
    return this.whole.slice(offset, offset + length);
  }
}

const zips = new Map();
const OpenZip = (date, source) => {
  const key = date + '/' + source;
  if (!zips.has(key)) {
    const p = unzip(new RangeReader(`${ROOT_URL}data/pages/${date}/${source}.zip`)).then((z) => z.entries);
    p.catch(() => zips.delete(key));
    zips.set(key, p);
  }
  return zips.get(key);
};

const pct = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : 0);

/**
 * The score of a provider (0-100, higher is better; the default order of the overview): the results shared with the
 * browser, page 1 exactly (URL top 10) and all the pages (domain top 50, top 30 from 2026-12-16), times the share of
 * the pages that are not
 * poisoned (a hard page counts as wrong, a partial page as half wrong). See the method page.
 */
const Score = (aMatch, aPages, aHard, aPartial) => {
  if (!aPages) return 0;
  const clean = Math.max(0, 1 - aHard / aPages - aPartial / (2 * aPages));
  return Math.round(((aMatch.url10 || 0) + (aMatch.domain50 || 0)) / 2 * clean * 10) / 10;
};

// the overview columns: key, label and the order of the first click (1 ascending, -1 descending: the best first);
// no key: not sortable
const OVERVIEW_COLUMNS = [
  { key: 'source', label: 'Provider', dir: 1 }, { key: 'score', label: 'Score', dir: -1 },
  { key: 'samples', label: 'Samples', dir: -1 }, { key: 'pages', label: 'Pages', dir: -1 },
  { key: 'hardPct', label: 'Hard %', dir: 1 }, { label: 'Hard by page' },
  { key: 'samplesHard', label: 'Samples with hard', dir: 1 }, { key: 'partial', label: 'Partial', dir: 1 },
  { key: 'softPct', label: 'Soft %', dir: 1 }, { label: 'Soft by page' },
  { key: 'title10', label: 'Title top 10', dir: -1 }, { key: 'title50', label: 'Title top 50', dir: -1 },
  { key: 'url10', label: 'URL top 10', dir: -1 }, { key: 'domain50', label: 'Domain top 50', dir: -1 },
  { key: 'rankDiff', label: 'Rank diff', dir: 1 },
];

const Summarize = (s) => {
  if (!s) return null;
  const m = s.match || {};
  return {
    samples: s.samples, pages: s.pages, hard: s.hard, hardPct: pct(s.hard, s.pages), hardByPage: s.hardByPage || [],
    partial: s.partial, samplesHard: s.samplesHardPoisoned, softPct: pct(s.soft, s.softCounted),
    softByPage: s.softByPage || [], title10: m.title10 || 0, title50: m.title50 || 0, url10: m.url10 || 0,
    domain50: m.domain50 || 0, rankDiff: m.rankDiff || 0, score: Score(m, s.pages, s.hard, s.partial || 0),
  };
};

const Count = (src, verdict) => (src ? src.pages.filter((p) => p.poisoning === verdict).length : 0);
const SoftCount = (src) => (src ? src.pages.filter((p) => p.soft).length : 0);

const App = {
  data() {
    return {
      VIEWS, TREND_METRICS, OVERVIEW_COLUMNS, sortKey: 'score', sortDir: -1, repo: kRepo, root: ROOT_URL, introHtml: Part('intro'), methodHtml: Part('method'), providersHtml: Part('providers'),
      dates: [], pageDates: [], summaries: [], date: null, stats: null, loading: false, error: null,
      view: document.documentElement.dataset.view || 'overview', trendMetric: 'score', filter: '', onlyHard: false,
      sample: null, provider: null, sampleQuery: '', frameHeight: 900, pages: {},
    };
  },
  computed: {
    providers() { return this.stats ? this.stats.sources.filter(IsShown) : []; },
    overviewRows() {
      const key = this.sortKey;
      const dir = this.sortDir;
      return this.providers.map((p) => ({ source: p, ...Summarize(this.stats.summary[p]) }))
        .filter((r) => r.pages !== undefined)
        .sort((a, b) => (key === 'source' ? a.source.localeCompare(b.source) : a[key] - b[key]) * dir
          || b.score - a.score);
    },
    trendProviders() {
      const set = new Set();
      this.summaries.forEach((t) => Object.keys(t.summary).forEach((s) => IsShown(s) && set.add(s)));
      return [...set].sort();
    },
    samples() {
      if (!this.stats) return [];
      const f = this.filter.trim().toLowerCase();
      return this.stats.samples.filter((s) => (!f || s.keyword.toLowerCase().includes(f)
          || s.searchEngine.toLowerCase().includes(f))
        && (!this.onlyHard || this.providers.some((p) => Count(s.sources[p], 'hard') > 0)));
    },
    sampleIndex() { return this.stats && this.sample ? this.stats.samples.indexOf(this.sample) : -1; },
    hasPages() { return this.pageDates.includes(this.date); },
    compareRows() {
      if (!this.sample || !this.provider) return [];
      const browser = this.sample.sources.browser || { pages: [] };
      const serp = this.sample.sources[this.provider] || { pages: [] };
      return kPages.map((page) => ({
        page,
        browser: browser.pages.find((p) => p.page === page),
        serp: serp.pages.find((p) => p.page === page),
      })).filter((r) => r.browser || r.serp);
    },
  },
  watch: {
    async date(d) {
      this.sample = null;
      if (this.view === 'compare') this.view = 'keywords';
      if (!d) return;
      this.loading = true;
      try { this.stats = await GetJson(`${ROOT_URL}data/stats/${d}.json`); this.error = null; }
      catch (e) { this.error = 'Cannot load the statistics of ' + d + ': ' + e.message; this.stats = null; }
      this.loading = false;
      this.SaveUrl();
    },
    view() { this.SaveUrl(); },
    sample(s) { this.sampleQuery = s ? s.keyword : ''; if (s) this.LoadPages(); this.SaveUrl(); },
    provider() { if (this.sample) this.LoadPages(); this.SaveUrl(); },
  },
  async mounted() {
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--head-h', this.$refs.head.offsetHeight + 'px');
    }).observe(this.$refs.head);
    // the links of the first version of the site: #date=...&view=...&keyword=...&source=...
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get('view') || hash.get('date')) {
      const url = this.UrlOf(hash.get('keyword') ? 'compare' : hash.get('view') === 'compare' ? 'keywords'
        : hash.get('view') || this.view, hash.get('date'), hash.get('keyword'), hash.get('source'));
      if (new URL(url).pathname !== location.pathname) { location.replace(url); return; }
      history.replaceState(null, '', url);
    }
    try {
      [this.dates, this.pageDates, this.summaries] = await Promise.all([
        GetJson(ROOT_URL + 'data/dates.json'), GetJson(ROOT_URL + 'data/pages.json'), GetJson(ROOT_URL + 'data/summary.json')]);
    } catch (e) {
      this.error = 'Cannot load the benchmark: ' + e.message;
      return;
    }
    window.addEventListener('popstate', () => this.ApplyUrl(location.href));
    await this.ApplyUrl(location.href);
  },
  methods: {
    Summarize, Count, SoftCount, IsShown, TopOf,
    /** A label with "top 50" for the top of the day: top 30 from 2026-12-16. */
    TopLabel(aLabel) { return aLabel.replace('top 50', 'top ' + TopOf(this.stats)); },
    /** The url of a view: <root><view path>?date=...&keyword=...&source=... (the date only when not the newest). */
    UrlOf(view, date, keyword, source) {
      const url = new URL(ViewOf(view === 'compare' ? 'keywords' : view).path, ROOT_URL);
      if (date && (date !== this.dates[0] || view === 'compare')) url.searchParams.set('date', date);
      if (view === 'compare' && keyword) {
        url.searchParams.set('keyword', keyword);
        if (source) url.searchParams.set('source', source);
      }
      return url.href;
    },
    Href(key) { return this.UrlOf(key, this.date); },
    /** The address bar follows the state: a new history entry when the page (the path) changes. */
    SaveUrl() {
      if (this.applying || !this.dates.length) return;
      const url = this.UrlOf(this.view, this.date, this.sample && this.sample.keyword, this.provider);
      if (url === location.href) return;
      // a new history entry for another page, and for opening / closing a keyword (back returns to the list)
      const next = new URL(url);
      if (next.pathname !== location.pathname
        || next.searchParams.has('keyword') !== new URL(location.href).searchParams.has('keyword')) {
        history.pushState(null, '', url);
      }
      else history.replaceState(null, '', url);
      this.SetTitle();
    },
    SetTitle() {
      document.title = ViewOf(this.view === 'compare' ? 'keywords' : this.view).title;
      if (this.view === 'compare' && this.sample) document.title = this.sample.keyword + ' · ' + this.provider + ' · ' + document.title;
    },
    /** The state from a url of this site (the first load, the back / forward buttons, a link inside a page). */
    async ApplyUrl(href) {
      const url = new URL(href);
      const rel = url.pathname.startsWith(new URL(ROOT_URL).pathname)
        ? url.pathname.slice(new URL(ROOT_URL).pathname.length).replace(/index\.html$/, '') : '';
      const view = (VIEWS.find((v) => v.path === rel) || VIEWS[0]).key;
      const q = url.searchParams;
      const date = this.dates.includes(q.get('date')) ? q.get('date') : this.dates[0];
      this.applying = true;
      try {
        if (this.date !== date) {
          const loaded = new Promise((r) => { const stop = this.$watch('stats', () => { stop(); r(); }); });
          this.date = date;
          await loaded;
        }
        const s = view === 'keywords' && q.get('keyword') && this.stats
          && this.stats.samples.find((x) => x.keyword === q.get('keyword'));
        if (s) this.OpenCompare(s, q.get('source') || undefined);
        else { this.sample = null; this.view = view; }
      } finally {
        await this.$nextTick();
        this.applying = false;
      }
      this.SetTitle();
    },
    Go(key) { this.sample = null; this.view = key; window.scrollTo(0, 0); },
    /** Links to the pages of this site (tabs, links in the texts) change the view without reloading. */
    OnLink(event) {
      const a = event.target.closest && event.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download') || event.ctrlKey || event.metaKey || event.shiftKey
        || event.button !== 0) return;
      const url = new URL(a.href, location.href);
      if (!url.href.startsWith(ROOT_URL) || url.pathname.includes('/data/') || url.pathname.includes('/img/')) return;
      event.preventDefault();
      history.pushState(null, '', url.href);
      this.ApplyUrl(url.href).then(() => window.scrollTo(0, 0));
    },
    IsView(key) { return this.view === key || (key === 'keywords' && this.view === 'compare'); },
    /** A click on a column header: sort by it, the best first; a second click reverses the order. */
    SortBy(column) {
      if (!column.key) return;
      if (this.sortKey === column.key) this.sortDir = -this.sortDir;
      else { this.sortKey = column.key; this.sortDir = column.dir; }
    },
    SortMark(column) { return column.key === this.sortKey ? (this.sortDir > 0 ? ' ▲' : ' ▼') : ''; },
    TrendValue(t, p) { const s = Summarize(t.summary[p]); return s ? s[this.trendMetric] : null; },
    OpenCompare(s, p) {
      this.provider = p && this.providers.includes(p) ? p : this.providers[0];
      this.sample = s;
      this.view = 'compare';
    },
    PickSample() {
      const q = this.sampleQuery.trim().toLowerCase();
      const s = this.stats.samples.find((x) => x.keyword.toLowerCase() === q);
      if (s) this.sample = s;
    },
    StepSample(delta) {
      const s = this.stats.samples[this.sampleIndex + delta];
      if (s) this.sample = s;
    },
    PageKey(source, page) { return `${this.date}/${source}/${this.sample.name}/${page}`; },
    async LoadPages() {
      if (!this.hasPages) return;
      const date = this.date;
      const sample = this.sample;
      for (const source of ['browser', this.provider]) {
        for (const page of kPages) {
          const key = `${date}/${source}/${sample.name}/${page}`;
          if (this.pages[key] !== undefined) continue;
          this.pages[key] = null; // loading
          OpenZip(date, source)
            .then((entries) => {
              const e = entries[`${sample.name}/${page - 1}.html`];
              return e ? e.text() : '';
            })
            .then((html) => { this.pages[key] = html; })
            .catch((e) => { this.pages[key] = ''; this.error = 'Cannot read ' + source + '.zip: ' + e.message; });
        }
      }
    },
    PageHtml(source, page) { return this.pages[this.PageKey(source, page)]; },
    DownloadPage(source, page) {
      const html = this.PageHtml(source, page);
      if (!html) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      a.download = `${this.date}_${source}_${this.sample.name}_${page - 1}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    ReleaseUrl(date, source) { return `https://github.com/${kRepo}/releases/download/${date}/${source}.zip`; },
    // the two pages of a row scroll together
    FrameLoaded(event, page) {
      const win = event.target.contentWindow;
      if (!win) return;
      win.addEventListener('scroll', () => {
        if (this.syncing) return;
        this.syncing = true;
        document.querySelectorAll(`[data-row="${page}"] iframe`).forEach((f) => {
          if (f.contentWindow && f.contentWindow !== win) f.contentWindow.scrollTo(0, win.scrollY);
        });
        requestAnimationFrame(() => { this.syncing = false; });
      }, { passive: true });
    },
    Level(value, good, bad) {
      if (value === null || value === undefined) return '';
      if (good < bad) return value <= good ? 'good' : value >= bad ? 'bad' : 'mid';
      return value >= good ? 'good' : value <= bad ? 'bad' : 'mid';
    },
  },
  template: `
<div class="page" @click="OnLink">
<header class="head" ref="head">
  <div class="head-row">
    <h1><a class="home" :href="Href('overview')">Google Poisoning Benchmark</a></h1>
    <select v-model="date" aria-label="Day">
      <option v-for="d in dates" :key="d" :value="d">{{ d }}</option>
    </select>
    <nav class="tabs">
      <a v-for="v in VIEWS" :key="v.key" :href="Href(v.key)" :class="{ on: IsView(v.key) }">{{ v.label }}</a>
    </nav>
    <span v-if="loading" class="muted small">loading…</span>
    <span v-if="error" class="err small">{{ error }}</span>
    <span class="powered small">Powered by <a href="https://www.advancedwebranking.com/" target="_blank" rel="noopener">Advanced Web Ranking</a></span>
  </div>
  <div v-if="view === 'keywords' && stats" class="head-row">
    <input type="search" v-model="filter" placeholder="Filter keyword / search engine">
    <label><input type="checkbox" v-model="onlyHard"> only with hard poisoning</label>
    <span class="muted small">{{ samples.length }} samples ·
      {{ hasPages ? 'click a cell to compare the pages' : 'pages viewable for the last ' + pageDates.length + ' days, older days in Downloads' }}</span>
  </div>
  <div v-if="view === 'compare' && sample" class="head-row">
    <button class="btn" @click="Go('keywords')">← Keywords</button>
    <button class="btn" :disabled="sampleIndex <= 0" @click="StepSample(-1)" title="Previous keyword">‹</button>
    <input class="keyword" type="text" list="samples" v-model="sampleQuery" @focus="$event.target.select()"
      @change="PickSample" @keydown.enter="PickSample" aria-label="Keyword">
    <datalist id="samples"><option v-for="s in stats.samples" :key="s.name" :value="s.keyword">{{ s.searchEngine }}</option></datalist>
    <button class="btn" :disabled="sampleIndex >= stats.samples.length - 1" @click="StepSample(1)" title="Next keyword">›</button>
    <span class="muted small">{{ sample.searchEngine }}</span>
    <select v-model="provider" aria-label="Provider"><option v-for="p in providers" :key="p" :value="p">{{ p }}</option></select>
    <label class="small">Height <input type="range" min="500" max="2000" step="100" v-model.number="frameHeight"></label>
    <span v-if="sample.sources[provider]" class="muted small">
      title top 10 {{ sample.sources[provider].match.title10 }}/10 · url top 10 {{ sample.sources[provider].match.url10 }}/10 ·
      rank diff {{ sample.sources[provider].match.rankDiff }}</span>
  </div>
</header>

<main>
  <template v-if="view === 'overview' && stats">
    <div v-html="introHtml"></div>
    <p class="intro">{{ stats.samples.length }} requests on {{ date }}, each compared with the same search in a real
      browser (natural search). <b>Hard</b>: AI review with Claude, the results match only part of the keyword (partial: a
      qualifier or the location was dropped). <b>Soft</b> (<a href="https://nozzle.io/research/poisoned-google-serps/" target="_blank" rel="noopener">Nozzle</a>): less than half of the browser page domains are
      anywhere in the provider SERP. <b>Match</b>: results shared with the browser. Green is good, red is bad; click a
      provider in Keywords to compare its pages with the browser. <b>Score</b> (0-100, the default order): the
      results shared with the browser (URL top 10 and domain top {{ TopOf(stats) }}), times the share of the pages
      that are not poisoned; click a column header to sort by it.
      <a :href="Href('about')">See more about the method, with examples</a>.</p>
    <div class="scroll-x"><table class="t">
      <thead><tr>
        <th v-for="c in OVERVIEW_COLUMNS" :key="c.label" :class="{ sort: c.key, on: c.key && c.key === sortKey }"
          :aria-sort="c.key === sortKey ? (sortDir > 0 ? 'ascending' : 'descending') : undefined"
          @click="SortBy(c)">{{ TopLabel(c.label) }}{{ SortMark(c) }}</th>
      </tr></thead>
      <tbody><tr v-for="r in overviewRows" :key="r.source">
        <td class="src">{{ r.source }}</td><td :class="Level(r.score, 60, 30)"><b>{{ r.score }}</b></td>
        <td>{{ r.samples }}</td><td>{{ r.pages }}</td>
        <td :class="Level(r.hardPct, 1, 10)">{{ r.hardPct }}% <span class="muted small">({{ r.hard }})</span></td>
        <td class="muted">{{ r.hardByPage.join(' · ') }}</td><td>{{ r.samplesHard }}</td><td>{{ r.partial }}</td>
        <td :class="Level(r.softPct, 15, 50)">{{ r.softPct }}%</td><td class="muted">{{ r.softByPage.join(' · ') }}</td>
        <td :class="Level(r.title10, 50, 20)">{{ r.title10 }}%</td><td>{{ r.title50 }}%</td><td>{{ r.url10 }}%</td>
        <td>{{ r.domain50 }}%</td><td>{{ r.rankDiff }}</td>
      </tr></tbody>
    </table></div>
    <p class="about-awr">This benchmark is run by <a href="https://www.advancedwebranking.com/" target="_blank" rel="noopener">Advanced Web Ranking</a>, a rank tracker that collects
      Google results every day for its users. Poisoned pages turn into wrong rankings, so we compare the SERP data
      sources against a real browser and publish every page, so that anyone can check the numbers.</p>
  </template>

  <template v-if="view === 'trend'">
    <p><select v-model="trendMetric"><option v-for="m in TREND_METRICS" :key="m.key" :value="m.key">{{ m.label }}</option></select></p>
    <div class="scroll-x"><table class="t">
      <thead><tr><th>Provider</th><th v-for="t in summaries" :key="t.date">{{ t.date.slice(5) }}</th></tr></thead>
      <tbody><tr v-for="p in trendProviders" :key="p">
        <td class="src">{{ p }}</td>
        <td v-for="t in summaries" :key="t.date">
          <template v-if="TrendValue(t, p) !== null">
            <span class="bar" :style="{ width: Math.min(100, TrendValue(t, p)) * 0.6 + 'px' }"></span>{{ TrendValue(t, p) }}
          </template>
          <span v-else class="muted">–</span>
        </td>
      </tr></tbody>
    </table></div>
  </template>

  <template v-if="view === 'keywords' && stats">
    <div class="legend">
      <b>How to read a cell:</b> <code><b class="hardn">1</b> / <span class="softn">3</span> / 6</code> =
      <b class="hardn">1</b> hard poisoned page (of the 5 pages, AI review with Claude) /
      <span class="softn">3</span> soft poisoned pages (of the 5, less than half of the browser page domains) /
      6 of the top 10 titles also in the browser top 10.
      Lower is better for the first two, higher for the third. <span class="muted">– = the provider has no pages for
      the request.</span> <span v-if="hasPages">Click a cell to see the pages side by side with the browser.</span>
    </div>
    <table class="t">
      <thead><tr><th>Keyword</th><th class="left">Search engine</th><th v-for="p in providers" :key="p">{{ p }}</th></tr></thead>
      <tbody><tr v-for="s in samples" :key="s.name">
        <td>{{ s.keyword }}</td><td class="left muted small">{{ s.searchEngine }}</td>
        <td v-for="p in providers" :key="p" :class="{ cell: hasPages }" @click="hasPages && OpenCompare(s, p)"
          :title="s.sources[p] ? p + ': ' + Count(s.sources[p], 'hard') + ' hard poisoned pages, ' + SoftCount(s.sources[p])
            + ' soft poisoned pages, ' + s.sources[p].match.title10 + ' of the top 10 titles also in the browser' : ''">
          <template v-if="s.sources[p]">
            <b :class="{ hardn: Count(s.sources[p], 'hard') > 0 }">{{ Count(s.sources[p], 'hard') }}</b> /
            <span :class="{ softn: SoftCount(s.sources[p]) > 0 }">{{ SoftCount(s.sources[p]) }}</span> /
            {{ s.sources[p].match.title10 }}
          </template>
          <span v-else class="muted">–</span>
        </td>
      </tr></tbody>
    </table>
  </template>

  <template v-if="view === 'compare' && sample">
    <div v-if="!hasPages" class="notice">The pages of {{ date }} are no longer on this site (only the last
      {{ pageDates.length }} days are): <a :href="ReleaseUrl(date, provider)">{{ provider }}.zip</a>,
      <a :href="ReleaseUrl(date, 'browser')">browser.zip</a>.</div>
    <div v-for="r in compareRows" :key="r.page" class="row" :data-row="r.page">
      <div class="col">
        <div class="cap"><span class="grow">browser · page {{ r.page }}</span>
          <a v-if="PageHtml('browser', r.page)" href="#" @click.prevent="DownloadPage('browser', r.page)">download</a></div>
        <template v-if="r.browser">
          <iframe v-if="PageHtml('browser', r.page)" :srcdoc="PageHtml('browser', r.page)" sandbox="allow-same-origin"
            :style="{ height: frameHeight + 'px' }" @load="FrameLoaded($event, r.page)"></iframe>
          <div v-else class="none">{{ PageHtml('browser', r.page) === null ? 'loading…' : 'no page' }}</div>
        </template>
        <div v-else class="none">no page</div>
      </div>
      <div class="col">
        <div class="cap" :class="r.serp && r.serp.poisoning">
          <span class="grow">{{ provider }} · page {{ r.page }}
            <template v-if="r.serp">
              <b v-if="r.serp.poisoning === 'hard'"> HARD POISONED</b>
              <b v-else-if="r.serp.poisoning === 'partial'"> PARTIAL</b>
              <span v-if="r.serp.browserDomainsKept !== undefined"> · {{ r.serp.soft ? 'soft poisoned, ' : '' }}{{ Math.round(r.serp.browserDomainsKept * 100) }}% of the browser domains</span>
              <span v-if="r.serp.realPage"> · saved as page {{ r.page }}, real page {{ r.serp.realPage }}</span>
            </template>
          </span>
          <a v-if="PageHtml(provider, r.page)" href="#" @click.prevent="DownloadPage(provider, r.page)">download</a>
        </div>
        <template v-if="r.serp">
          <iframe v-if="PageHtml(provider, r.page)" :srcdoc="PageHtml(provider, r.page)" sandbox="allow-same-origin"
            :style="{ height: frameHeight + 'px' }" @load="FrameLoaded($event, r.page)"></iframe>
          <div v-else class="none">{{ PageHtml(provider, r.page) === null ? 'loading…' : 'no page' }}</div>
        </template>
        <div v-else class="none">no page</div>
      </div>
    </div>
  </template>

  <template v-if="view === 'downloads'">
    <p class="intro">One archive per day and source, in the GitHub release of the day:
      <code>scraped/&lt;request&gt;/N.html</code> (page N+1, as saved; hard and partial poisoning marked in the page)
      and <code>parsed/&lt;request&gt;/serp.json</code>. The statistics of a day: <code>stats-&lt;date&gt;.json</code>
      in the release, or the json link below. All releases:
      <a :href="'https://github.com/' + repo + '/releases'">github.com/{{ repo }}/releases</a>.</p>
    <div class="scroll-x"><table class="t">
      <thead><tr><th>Day</th><th class="left">Statistics</th><th class="left">Archives</th></tr></thead>
      <tbody><tr v-for="t in summaries.slice().reverse()" :key="t.date">
        <td>{{ t.date }}</td>
        <td class="left"><a :href="root + 'data/stats/' + t.date + '.json'" :download="'stats-' + t.date + '.json'">stats-{{ t.date }}.json</a></td>
        <td class="left"><template v-for="(s, i) in ['browser', ...Object.keys(t.summary).filter(IsShown).sort()]" :key="s">
          <span v-if="i"> · </span><a :href="ReleaseUrl(t.date, s)">{{ s }}.zip</a></template></td>
      </tr></tbody>
    </table></div>
  </template>

  <div v-if="view === 'about'" v-html="methodHtml"></div>
  <div v-if="view === 'providers'" v-html="providersHtml"></div>
</main>
</div>`,
};

Vue.createApp(App).mount('#app');
