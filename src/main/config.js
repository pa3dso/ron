'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { EventEmitter } = require('events');

/**
 * Config wordt bewaard als JSON in de userData-map van de app.
 * Secrets (HA-token, IMAP-wachtwoord) staan NIET hier maar in secrets.js.
 */

const DEFAULTS = {
  enabled: true,
  display: 'primary', // 'primary' of een display-id (string)
  hotkey: 'Control+Alt+T',
  autostart: false,
  appbar: { reserveSpace: true },
  mergeMode: 'round-robin', // 'round-robin' | 'recency' | 'priority'
  itemTtlMinutes: 120,
  appearance: {
    speedPxPerSec: 90,
    barHeight: 34,
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: 600,
    textColor: '#e8e8e8',
    bgColor: '#101014',
    bgOpacity: 0.92,
    itemGap: 60,
    separator: '  •  ',
    direction: 'rtl', // 'rtl' = tekst beweegt naar links, 'ltr' = naar rechts
    pauseOnHover: true,
    showSourceLabel: true,
    windowTransparent: false, // doorzichtig venster kan op sommige Windows/GPU's slecht hertekenen
  },
  sources: [
    {
      id: 's1',
      type: 'rss',
      label: 'NOS',
      color: '#ff7a1a',
      enabled: true,
      pollSeconds: 300,
      maxItems: 15,
      cfg: { url: 'https://feeds.nos.nl/nosnieuwsalgemeen', fields: 'title', stripHtml: true },
    },
  ],
};

function deepMerge(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) {
    return override === undefined ? base : override;
  }
  if (typeof base === 'object' && base && typeof override === 'object' && override) {
    const out = { ...base };
    for (const k of Object.keys(override)) out[k] = deepMerge(base[k], override[k]);
    return out;
  }
  return override === undefined ? base : override;
}

class Config extends EventEmitter {
  constructor() {
    super();
    this.file = path.join(app.getPath('userData'), 'config.json');
    this.data = this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const merged = deepMerge(DEFAULTS, JSON.parse(raw));
      // UI-only rommel opruimen die oudere versies konden wegschrijven.
      for (const s of merged.sources || []) delete s._secrets;
      return merged;
    } catch (_e) {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }

  get() {
    return this.data;
  }

  /** Patch een deel van de config (shallow-deep merge) en persist. */
  set(patch) {
    this.data = deepMerge(this.data, patch);
    this._save();
    this.emit('changed', this.data);
    return this.data;
  }

  /** Vervang de volledige config (bv. bij import). */
  replace(next) {
    const merged = deepMerge(DEFAULTS, next && typeof next === 'object' ? next : {});
    for (const s of merged.sources || []) delete s._secrets;
    this.data = merged;
    this._save();
    this.emit('changed', this.data);
    return this.data;
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (e) {
      console.error('[config] opslaan mislukt:', e.message);
    }
  }
}

module.exports = { Config, DEFAULTS };
