'use strict';

const RSSParser = require('rss-parser');
const { cleanText } = require('./clean');

const parser = new RSSParser({ timeout: 15000, headers: { 'User-Agent': 'TickerLine/0.1' } });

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
