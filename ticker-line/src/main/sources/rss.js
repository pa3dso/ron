'use strict';

const RSSParser = require('rss-parser');
const { cleanText } = require('./clean');

// Sommige feeds (Cloudflare/mod_security) geven 406 op een kale User-Agent of
// zonder Accept-header; doe ons daarom voor als een browser.
const parser = new RSSParser({
  timeout: 15000,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36',
    Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
  },
});

/**
 * RSS/Atom-feed -> items op basis van titel (en optioneel samenvatting).
 * cfg: { url, fields: 'title' | 'title+summary', stripHtml: bool }
 */
async function fetchItems(source) {
  const cfg = source.cfg || {};
  if (!cfg.url) return [];
  const feed = await parser.parseURL(cfg.url);
  const max = source.maxItems || 20;
  const out = [];
  for (const entry of (feed.items || []).slice(0, max)) {
    let text = (entry.title || '').trim();
    if (cfg.fields === 'title+summary') {
      const summary = entry.contentSnippet || entry.content || entry.summary || '';
      if (summary) text += ' — ' + summary;
    }
    text = cleanText(text, { stripHtml: cfg.stripHtml !== false, maxLen: cfg.maxLen || 300 });
    if (!text) continue;
    const ts = entry.isoDate ? Date.parse(entry.isoDate) : Date.now();
    out.push({ text, ts: Number.isFinite(ts) ? ts : Date.now() });
  }
  return out;
}

module.exports = { type: 'rss', fetchItems };
