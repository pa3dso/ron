'use strict';

const { load } = require('cheerio');

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'",
  '&nbsp;': ' ', '&hellip;': '…', '&mdash;': '—', '&ndash;': '–',
};

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 10)); } catch { return _; }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 16)); } catch { return _; }
    })
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

/**
 * Maak ruwe (HTML-)tekst geschikt voor een tickerregel:
 *  - optioneel HTML-tags strippen (scripts/styles worden altijd verwijderd)
 *  - entities decoderen
 *  - witruimte inklappen tot enkele spaties, geen nieuwe regels
 *  - optionele regex-vervanging (opts.replace = [{ pattern, flags, with }])
 *  - inkorten tot opts.maxLen met "…"
 */
function cleanText(input, opts = {}) {
  let s = String(input ?? '');

  if (opts.stripHtml !== false && /<[a-z!/]/i.test(s)) {
    try {
      const $ = load(`<div id="__root">${s}</div>`);
      $('#__root script, #__root style, #__root noscript').remove();
      s = $('#__root').text();
    } catch {
      s = s.replace(/<[^>]+>/g, ' ');
    }
  } else if (opts.stripHtml !== false) {
    s = s.replace(/<[^>]+>/g, ' ');
  }

  s = decodeEntities(s);

  for (const r of opts.replace || []) {
    try {
      s = s.replace(new RegExp(r.pattern, r.flags || 'g'), r.with ?? '');
    } catch { /* negeer ongeldige regex */ }
  }

  s = s.replace(/\s+/g, ' ').trim();

  const maxLen = opts.maxLen || 0;
  if (maxLen > 0 && s.length > maxLen) s = s.slice(0, maxLen - 1).trimEnd() + '…';

  return s;
}

module.exports = { cleanText, decodeEntities };
