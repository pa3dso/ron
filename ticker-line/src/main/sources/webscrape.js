'use strict';

const { load } = require('cheerio');
const { cleanText } = require('./clean');

/**
 * Haal specifiek aangewezen elementen uit een URL (selectors komen uit de element-picker).
 * cfg: {
 *   url,
 *   renderJs: bool,                       // true = via verborgen Chromium (voor JS/SPA-pagina's)
 *   selectors: [ { selector, clean:{ maxLen, replace:[{pattern,flags,with}], stripHtml } } ],
 *   joinMultiple: 'items' | 'join'        // meerdere matches per selector: aparte items of samenvoegen
 * }
 */

async function getHtml(url, renderJs) {
  if (!renderJs) {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 TickerLine/0.1' },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  }
  return await renderWithChromium(url);
}

async function renderWithChromium(url) {
  const { BrowserWindow } = require('electron');
  const win = new BrowserWindow({
    show: false,
    webPreferences: { javascript: true, images: false, offscreen: true, sandbox: true },
  });
  try {
    await win.loadURL(url, { userAgent: 'Mozilla/5.0 TickerLine/0.1' });
    // korte adempauze voor client-side rendering
    await new Promise((r) => setTimeout(r, 1200));
    return await win.webContents.executeJavaScript('document.documentElement.outerHTML');
  } finally {
    win.destroy();
  }
}

async function fetchItems(source) {
  const cfg = source.cfg || {};
  if (!cfg.url || !Array.isArray(cfg.selectors) || cfg.selectors.length === 0) return [];

  const html = await getHtml(cfg.url, !!cfg.renderJs);
  const $ = load(html);
  const now = Date.now();
  const out = [];

  for (const sel of cfg.selectors) {
    if (!sel || !sel.selector) continue;
    const cleanOpts = { stripHtml: true, maxLen: 300, ...(sel.clean || {}) };
    const matches = $(sel.selector);
    const texts = [];
    matches.each((_, el) => {
      const t = cleanText($(el).text(), cleanOpts);
      if (t) texts.push(t);
    });
    if (texts.length === 0) continue;
    if (cfg.joinMultiple === 'join') {
      out.push({ text: texts.join(' · '), ts: now });
    } else {
      for (const t of texts) out.push({ text: t, ts: now });
    }
  }

  return out.slice(0, source.maxItems || 30);
}

module.exports = { type: 'webscrape', fetchItems, renderWithChromium };
