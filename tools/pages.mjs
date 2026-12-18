// The pages of the site, one per view (a real url for each, for search engines and links), from web/index.html:
// title, description, canonical url, Open Graph, and the content of the view as plain HTML (read without
// JavaScript; the app replaces it). Also site/sitemap.xml (submit it in Google Search Console: a robots.txt here
// would not be read, it belongs to the root of smatei.github.io).
import fs from 'node:fs';
import path from 'node:path';

export const kSiteUrl = 'https://smatei.github.io/google-poisoning-benchmark/';

// the views of the app (web/app.js reads this list from the page)
export const kViews = [
  { key: 'overview', label: 'Overview', path: '',
    title: 'Google Poisoning Benchmark: Google SERP APIs tested daily against a real browser',
    description: 'Daily benchmark of Google SERP API providers against a real browser: hard poisoning (AI review), '
      + 'soft poisoning (Nozzle method) and the match of the results, with every page public.' },
  { key: 'trend', label: 'Trend', path: 'trend/',
    title: 'Trend: SERP poisoning by provider, day by day · Google Poisoning Benchmark',
    description: 'Hard and soft poisoning and the result match of each Google SERP API provider, every day since '
      + 'the start of the benchmark.' },
  { key: 'keywords', label: 'Keywords', path: 'keywords/',
    title: 'Keywords: the pages of each provider next to the browser · Google Poisoning Benchmark',
    description: 'The searches of the benchmark (keyword, country, language) and, for each provider, the pages '
      + 'side by side with the same search in a real browser.' },
  { key: 'downloads', label: 'Downloads', path: 'downloads/',
    title: 'Downloads: every page and statistic, every day · Google Poisoning Benchmark',
    description: 'The archives of every day: the Google pages of each provider and of the browser, as received, '
      + 'the parsed results and the statistics.' },
  { key: 'about', label: 'Method', path: 'method/',
    title: 'Method: how SERP poisoning is measured · Google Poisoning Benchmark',
    description: 'How the Google SERP API providers are compared with a real browser: requests, hard and partial '
      + 'poisoning with examples, soft poisoning (Nozzle method), match, other benchmarks and limitations.' },
  { key: 'providers', label: 'Providers', path: 'providers/',
    title: 'Providers: how each SERP API is called · Google Poisoning Benchmark',
    description: 'How the samples of each Google SERP API provider are taken: the API calls with curl examples, '
      + 'the Google url, the location (uule, latitude / longitude) and the variants of each provider.' },
];

const kAwr = '<a href="https://www.advancedwebranking.com/" target="_blank" rel="noopener">Advanced Web Ranking</a>';

const Esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : 0);
const Level = (value, good, bad) => {
  if (good < bad) return value <= good ? 'good' : value >= bad ? 'bad' : 'mid';
  return value >= good ? 'good' : value <= bad ? 'bad' : 'mid';
};
const Shown = (summary) => Object.keys(summary).filter((s) => s !== 'browser');
// the score of a provider, the same as Score in web/app.js (see the method page)
const Score = (m, pages, hard, partial) => (pages
  ? Math.round(((m.url10 || 0) + (m.domain50 || 0)) / 2 * Math.max(0, 1 - hard / pages - partial / (2 * pages)) * 10) / 10
  : 0);

function OverviewRows(summary) {
  return Shown(summary).map((source) => {
    const s = summary[source];
    const m = s.match || {};
    return { source, samples: s.samples, pages: s.pages, hard: s.hard, hardPct: pct(s.hard, s.pages),
      samplesHard: s.samplesHardPoisoned, partial: s.partial, softPct: pct(s.soft, s.softCounted),
      title10: m.title10 || 0, title50: m.title50 || 0, url10: m.url10 || 0, domain50: m.domain50 || 0,
      rankDiff: m.rankDiff || 0, score: Score(m, s.pages, s.hard, s.partial || 0) };
  }).filter((r) => r.pages !== undefined).sort((a, b) => b.score - a.score);
}

function Header(aView, aRoot) {
  const tabs = kViews.map((v) => `<a href="${aRoot}${v.path}"${v.key === aView ? ' class="on"' : ''}>${v.label}</a>`)
    .join('');
  return `<header class="head static"><div class="head-row">
  <h1><a class="home" href="${aRoot || './'}">Google Poisoning Benchmark</a></h1>
  <nav class="tabs">${tabs}</nav>
  <span class="powered small">Powered by ${kAwr}</span>
</div></header>`;
}

function StaticOverview(aCtx) {
  const { newest, stats, parts, root } = aCtx;
  // the match in the top 50 (5 pages) until 2026-12-15, top 30 (3 pages) from 2026-12-16 (sign in from page 4)
  const top = stats.top || 50;
  const rows = OverviewRows(stats.summary).map((r) => `<tr><td class="src">${Esc(r.source)}</td>`
    + `<td class="${Level(r.score, 60, 30)}"><b>${r.score}</b></td><td>${r.samples}</td>`
    + `<td>${r.pages}</td><td class="${Level(r.hardPct, 1, 10)}">${r.hardPct}%</td><td>${r.samplesHard}</td>`
    + `<td>${r.partial}</td><td class="${Level(r.softPct, 15, 50)}">${r.softPct}%</td>`
    + `<td class="${Level(r.title10, 50, 20)}">${r.title10}%</td><td>${r.title50}%</td><td>${r.url10}%</td>`
    + `<td>${r.domain50}%</td><td>${r.rankDiff}</td></tr>`).join('\n');
  return `${parts.intro}
<p class="intro">${stats.samples.length} requests on ${newest}, each compared with the same search in a real browser.
  <b>Hard</b>: AI review with Claude, the results match only part of the keyword. <b>Soft</b>: less than half of the
  browser page domains are anywhere in the provider SERP. <b>Match</b>: results shared with the browser.
  <b>Score</b> (0-100, the order of the table): the results shared with the browser (URL top 10 and domain top ${top}),
  times the share of the pages that are not poisoned.
  <a href="${root}method/">See more about the method, with examples</a>.</p>
<h2 class="static-h">SERP API providers on ${newest}</h2>
<div class="scroll-x"><table class="t">
<thead><tr><th>Provider</th><th>Score</th><th>Samples</th><th>Pages</th><th>Hard %</th><th>Samples with hard</th><th>Partial</th>
<th>Soft %</th><th>Title top 10</th><th>Title top ${top}</th><th>URL top 10</th><th>Domain top ${top}</th><th>Rank diff</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="about-awr">This benchmark is run by ${kAwr}, a rank tracker that collects Google results every day for its
  users. Poisoned pages turn into wrong rankings, so we compare the SERP data sources against a real browser and
  publish every page, so that anyone can check the numbers.</p>`;
}

function StaticTrend(aCtx) {
  const { summaries } = aCtx;
  const providers = [...new Set(summaries.flatMap((t) => Shown(t.summary)))].sort();
  const head = summaries.map((t) => `<th>${t.date.slice(5)}</th>`).join('');
  const rows = providers.map((p) => `<tr><td class="src">${Esc(p)}</td>` + summaries.map((t) => {
    const s = t.summary[p];
    return `<td>${s && s.pages ? pct(s.hard, s.pages) : '–'}</td>`;
  }).join('') + '</tr>').join('\n');
  return `<h2 class="static-h">Hard poisoning % of the pages, by provider and day</h2>
<div class="scroll-x"><table class="t"><thead><tr><th>Provider</th>${head}</tr></thead><tbody>
${rows}
</tbody></table></div>`;
}

function StaticKeywords(aCtx) {
  const { newest, stats } = aCtx;
  const providers = Shown(stats.summary);
  const rows = stats.samples.map((s) => {
    const hard = providers.filter((p) => s.sources[p] && s.sources[p].pages.some((x) => x.poisoning === 'hard'));
    return `<tr><td>${Esc(s.keyword)}</td><td class="left muted small">${Esc(s.searchEngine)}</td>`
      + `<td class="left">${hard.length ? Esc(hard.join(', ')) : '–'}</td></tr>`;
  }).join('\n');
  return `<p class="intro">The ${stats.samples.length} searches of ${newest}. For each provider, the app shows its
  5 pages next to the same search in a real browser.</p>
<table class="t"><thead><tr><th>Keyword</th><th class="left">Search engine</th>
<th class="left">Providers with hard poisoned pages</th></tr></thead><tbody>
${rows}
</tbody></table>`;
}

function StaticDownloads(aCtx) {
  const { summaries, root, repo, releaseUrl } = aCtx;
  const rows = summaries.slice().reverse().map((t) => `<tr><td>${t.date}</td>`
    + `<td class="left"><a href="${root}data/stats/${t.date}.json">stats-${t.date}.json</a></td>`
    + `<td class="left">${['browser', ...Shown(t.summary).sort()].map((s) => `<a href="${releaseUrl(t.date, s)}">${Esc(s)}.zip</a>`)
      .join(' · ')}</td></tr>`).join('\n');
  return `<p class="intro">One archive per day and source, in the GitHub release of the day: the Google pages as
  saved (hard and partial poisoning marked in the page) and the parsed results. All releases:
  <a href="https://github.com/${repo}/releases">github.com/${repo}/releases</a>.</p>
<div class="scroll-x"><table class="t"><thead><tr><th>Day</th><th class="left">Statistics</th>
<th class="left">Archives</th></tr></thead><tbody>
${rows}
</tbody></table></div>`;
}

const kStatic = { overview: StaticOverview, trend: StaticTrend, keywords: StaticKeywords, downloads: StaticDownloads,
  about: (aCtx) => aCtx.parts.method, providers: (aCtx) => aCtx.parts.providers };

/**
 * Writes site/index.html, site/<view>/index.html and site/sitemap.xml.
 * aSummaries: the summary of every day, oldest first; aStats: the (public) statistics of the newest day.
 */
export function BuildPages({ web, site, summaries, stats, keep, repo }) {
  const template = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
  const newest = summaries[summaries.length - 1].date;
  const releaseUrl = (d, s) => `https://github.com/${repo}/releases/download/${d}/${s}.zip`;
  const views = kViews.map(({ key, label, path: p, title }) => ({ key, label, path: p, title }));

  for (const view of kViews) {
    const root = view.path ? '../'.repeat(view.path.split('/').filter(Boolean).length) : '';
    const read = (name) => fs.readFileSync(path.join(web, 'parts', name + '.html'), 'utf8')
      .replace(/\{\{KEEP\}\}/g, String(keep));
    // in the page: links relative to this page; in the <template> for the app: @ROOT@, the app puts the site url
    // there (the app shows the texts on any page)
    const parts = { intro: read('intro').replace(/\{\{ROOT\}\}/g, root),
      method: read('method').replace(/\{\{ROOT\}\}/g, root),
      providers: read('providers').replace(/\{\{ROOT\}\}/g, root) };
    const templates = { intro: read('intro').replace(/\{\{ROOT\}\}/g, '@ROOT@'),
      method: read('method').replace(/\{\{ROOT\}\}/g, '@ROOT@'),
      providers: read('providers').replace(/\{\{ROOT\}\}/g, '@ROOT@') };
    const ctx = { newest, stats, summaries, parts, root, repo, releaseUrl };
    const html = template
      .replace(/\{\{STATIC\}\}/g, () => Header(view.key, root) + '\n<main class="static">\n' + kStatic[view.key](ctx)
        + '\n</main>')
      .replace(/\{\{PART_INTRO\}\}/g, () => templates.intro)
      .replace(/\{\{PART_METHOD\}\}/g, () => templates.method)
      .replace(/\{\{PART_PROVIDERS\}\}/g, () => templates.providers)
      .replace(/\{\{VIEWS_JSON\}\}/g, () => JSON.stringify(views).replace(/</g, '\\u003c'))
      .replace(/\{\{TITLE\}\}/g, () => Esc(view.title))
      .replace(/\{\{DESCRIPTION\}\}/g, () => Esc(view.description))
      .replace(/\{\{CANONICAL\}\}/g, () => kSiteUrl + view.path)
      .replace(/\{\{SITE\}\}/g, () => kSiteUrl)
      .replace(/\{\{VIEW\}\}/g, () => view.key)
      .replace(/\{\{ROOT\}\}/g, () => root);
    const dir = path.join(site, view.path);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }

  const urls = kViews.map((v) => `  <url><loc>${kSiteUrl}${v.path}</loc><lastmod>${newest}</lastmod>`
    + `<changefreq>daily</changefreq></url>`).join('\n');
  fs.writeFileSync(path.join(site, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '\n</urlset>\n');
}
