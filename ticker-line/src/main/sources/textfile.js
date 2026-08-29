'use strict';

const fs = require('fs');
const { cleanText } = require('./clean');

/**
 * Plat tekstbestand -> items.
 * cfg: { path, splitMode: 'lines' | 'whole', maxLen }
 * Live updates: de aggregator pollt op interval; watch() hieronder triggert extra ververs.
 */
async function fetchItems(source) {
  const cfg = source.cfg || {};
  if (!cfg.path) return [];
  let raw = '';
  try {
    raw = await fs.promises.readFile(cfg.path, 'utf8');
  } catch (e) {
    throw new Error(`kan bestand niet lezen: ${e.message}`);
  }
  const now = Date.now();
  const maxLen = cfg.maxLen || 300;

  if (cfg.splitMode === 'whole') {
    const text = cleanText(raw.replace(/\r?\n/g, ' '), { stripHtml: false, maxLen });
    return text ? [{ text, ts: now }] : [];
  }

  const lines = raw.split(/\r?\n/).map((l) => cleanText(l, { stripHtml: false, maxLen }));
  const max = source.maxItems || 50;
  return lines.filter(Boolean).slice(0, max).map((text) => ({ text, ts: now }));
}

/**
 * Optionele fs.watch-hook. Roept `onChange()` aan (debounced) bij bestandswijziging.
 * Retourneert een stop-functie.
 */
function watch(source, onChange) {
  const p = source.cfg && source.cfg.path;
  if (!p) return () => {};
  let timer = null;
  let watcher = null;
  try {
    watcher = fs.watch(p, () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 400);
    });
  } catch {
    return () => {};
  }
  return () => {
    clearTimeout(timer);
    if (watcher) watcher.close();
  };
}

module.exports = { type: 'textfile', fetchItems, watch };
