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
  displaySig: '', // "BxH@X,Y" van het gekozen scherm; om het na een id-wissel (reboot/slaapstand) terug te vinden
  hotkey: 'Control+Alt+T',
  autostart: false,
  debugLog: false, // schrijf een uitgebreid logbestand (ook via --log te forceren)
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
    segments: 1, // 1, 2 of 3 fragmenten
    fragmentGap: 76, // px ruimte tussen fragmenten (~2 cm); toont alleen de achtergrond
    blinkNew: true, // laat de tag van net-binnengekomen items even van licht naar donker knipperen
    // Per-fragment overrides; lege/afwezige sleutels erven de globale waarde hierboven.
    // fragments[0] = fragment 1, enz. Overschrijfbaar: speedPxPerSec, direction,
    // fontFamily, fontSize, fontWeight, textColor, bgColor, bgOpacity, itemGap,
    // separator, showSourceLabel, pauseOnHover.
    fragments: [{}, {}, {}],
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

  _parse(raw) {
    const merged = deepMerge(DEFAULTS, JSON.parse(raw));
    for (const s of merged.sources || []) delete s._secrets; // UI-only rommel
    return merged;
  }

  _load() {
    // 1) hoofdbestand
    try {
      return this._parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('[config] config.json onleesbaar/corrupt:', e.message);
    }
    // 2) laatste bekende goede backup
    try {
      const data = this._parse(fs.readFileSync(this.file + '.bak', 'utf8'));
      console.warn('[config] hersteld uit config.json.bak');
      return data;
    } catch (_e) { /* geen bruikbare backup */ }
    // 3) standaardwaarden
    return JSON.parse(JSON.stringify(DEFAULTS));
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
      const json = JSON.stringify(this.data, null, 2);
      // Atomisch: eerst naar .tmp schrijven, dan hernoemen. Zo blijft er bij een
      // crash tijdens het schrijven altijd een geldig config.json staan.
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, json, 'utf8');
      try {
        if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
      } catch { /* backup is best-effort */ }
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error('[config] opslaan mislukt:', e.message);
    }
  }
}

module.exports = { Config, DEFAULTS };
