'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');
const { getSource } = require('./sources');

function hash(s) {
  return crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
}

/**
 * Beheert alle bronnen: pollt op interval, luistert op realtime-subscriptions en
 * bestandswijzigingen, ontdubbelt, mengt en zendt de samengevoegde itemlijst uit.
 *
 * events:
 *   'items'  -> Array<{ id, text, label, color, sourceId, ts }>
 *   'status' -> { [sourceId]: { ok, error, count, lastRun } }
 */
class Aggregator extends EventEmitter {
  constructor({ config, secrets }) {
    super();
    this.config = config;
    this.secrets = secrets;
    this.timers = new Map(); // sourceId -> interval handle
    this.disposers = new Map(); // sourceId -> stop-fn (subscribe/watch)
    this.buckets = new Map(); // sourceId -> Map(hash -> item)
    this._inflight = new Set(); // sourceId's met een lopende ophaalronde
    this.status = {};
    this.running = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._wireAll();
  }

  stop() {
    this.running = false;
    for (const t of this.timers.values()) clearInterval(t);
    for (const d of this.disposers.values()) { try { d(); } catch {} }
    this.timers.clear();
    this.disposers.clear();
  }

  /** Alleen opnieuw mengen/uitzenden (bv. na wijziging mergeMode of TTL). */
  remerge() {
    this._emitMerged();
  }

  /** Na configwijziging: alles opnieuw bedraden. */
  reload() {
    this.stop();
    // buckets bewust behouden zodat de balk niet leeg knippert
    this.start();
  }

  _ctxFor(source) {
    return {
      getSecret: (name) => this.secrets.get(`${source.id}.${name}`),
    };
  }

  _bucket(sourceId) {
    if (!this.buckets.has(sourceId)) this.buckets.set(sourceId, new Map());
    return this.buckets.get(sourceId);
  }

  _wireAll() {
    const cfg = this.config.get();
    const active = new Set();

    for (const source of cfg.sources || []) {
      if (!source.enabled) continue;
      active.add(source.id);
      const mod = getSource(source.type);
      if (!mod) continue;

      // 1) directe poll bij (her)start
      this._runOnce(source).catch(() => {});

      // 2) periodieke poll
      const secs = Number(source.pollSeconds);
      if (Number.isFinite(secs) && secs > 0) {
        const jitter = Math.floor(Math.random() * 1000);
        const t = setInterval(() => this._runOnce(source).catch(() => {}), secs * 1000 + jitter);
        this.timers.set(source.id, t);
      }

      // 3) realtime subscribe (bv. Home Assistant websocket)
      if (typeof mod.subscribe === 'function') {
        try {
          const stop = mod.subscribe(source, this._ctxFor(source), (items) =>
            this._ingest(source, items)
          );
          this.disposers.set(source.id + ':sub', stop);
        } catch (e) {
          this._setStatus(source.id, { ok: false, error: 'subscribe: ' + e.message });
        }
      }

      // 4) bestandswatcher (bv. tekstbestand)
      if (typeof mod.watch === 'function') {
        try {
          const stop = mod.watch(source, () => this._runOnce(source).catch(() => {}));
          this.disposers.set(source.id + ':watch', stop);
        } catch { /* niet fataal */ }
      }
    }

    // buckets van verwijderde/uitgeschakelde bronnen opruimen
    for (const id of [...this.buckets.keys()]) if (!active.has(id)) this.buckets.delete(id);

    this._emitMerged();
  }

  async refreshNow(sourceId) {
    const cfg = this.config.get();
    const list = (cfg.sources || []).filter((s) => s.enabled && (!sourceId || s.id === sourceId));
    await Promise.all(list.map((s) => this._runOnce(s).catch(() => {})));
  }

  /** Test een (mogelijk nog niet opgeslagen) bronconfig; gooit bij fout. */
  async testSource(source) {
    const mod = getSource(source.type);
    if (!mod) throw new Error('onbekend brontype: ' + source.type);
    const items = await mod.fetchItems(source, this._ctxFor(source));
    return items.slice(0, 5);
  }

  async _runOnce(source) {
    const mod = getSource(source.type);
    if (!mod || typeof mod.fetchItems !== 'function') return;
    // Niet stapelen: als er al een ophaalronde voor deze bron loopt, sla over.
    if (this._inflight.has(source.id)) return;
    this._inflight.add(source.id);
    try {
      const items = await mod.fetchItems(source, this._ctxFor(source));
      this._ingest(source, items, /*replace*/ true);
      this._setStatus(source.id, { ok: true, error: null, count: items.length, lastRun: Date.now() });
      console.log(`[bron ${source.id}/${source.type}] ${items.length} item(s)`);
    } catch (e) {
      this._setStatus(source.id, { ok: false, error: e.message, lastRun: Date.now() });
      console.warn(`[bron ${source.id}/${source.type}] FOUT: ${e.message}`);
    } finally {
      this._inflight.delete(source.id);
    }
  }

  _ingest(source, items, replace = false) {
    if (!Array.isArray(items) || items.length === 0) {
      if (replace) this._emitMerged();
      return;
    }
    const bucket = this._bucket(source.id);
    const now = Date.now();
    if (replace) bucket.clear();
    for (const it of items) {
      const text = (it.text || '').trim();
      if (!text) continue;
      const h = hash(source.id + '|' + text);
      bucket.set(h, {
        id: source.id + ':' + h,
        text,
        label: source.label || source.type,
        color: source.color || '#9aa',
        // cosmetische per-bron-opties (allemaal optioneel):
        labelFont: source.labelFont || null,
        labelSize: source.labelSize || null,
        logoData: source.logoData || null,
        segment: Number(source.segment) || 1,
        sourceId: source.id,
        ts: it.ts || now, // publicatietijd (voor sorteren op recentheid)
        addedAt: now,      // wanneer wij het zagen (voor de bewaartijd/TTL)
      });
    }
    this._emitMerged();
  }

  _setStatus(sourceId, patch) {
    this.status[sourceId] = { ...(this.status[sourceId] || {}), ...patch };
    this.emit('status', this.status);
  }

  _emitMerged() {
    const cfg = this.config.get();
    const ttl = (cfg.itemTtlMinutes || 120) * 60 * 1000;
    const cutoff = Date.now() - ttl;

    // per bron: geldige items, nieuwste eerst
    const perSource = [];
    for (const source of cfg.sources || []) {
      if (!source.enabled) continue;
      const bucket = this.buckets.get(source.id);
      if (!bucket) continue;
      // TTL telt vanaf ingest-tijd (addedAt), niet vanaf de publicatiedatum:
      // een RSS-kop van vanmorgen mag niet meteen sneuvelen bij een lage TTL.
      const arr = [...bucket.values()].filter((x) => (x.addedAt || x.ts) >= cutoff);
      for (const [h, x] of bucket) if ((x.addedAt || x.ts) < cutoff) bucket.delete(h);
      arr.sort((a, b) => b.ts - a.ts);
      if (arr.length) perSource.push(arr);
    }

    let merged = [];
    const mode = cfg.mergeMode || 'round-robin';
    if (mode === 'recency') {
      merged = perSource.flat().sort((a, b) => b.ts - a.ts);
    } else if (mode === 'priority') {
      merged = perSource.flat(); // perSource staat al in configvolgorde
    } else {
      // round-robin: om beurten één item per bron
      const max = Math.max(0, ...perSource.map((a) => a.length));
      for (let i = 0; i < max; i++) {
        for (const arr of perSource) if (arr[i]) merged.push(arr[i]);
      }
    }

    this.emit('items', merged);
  }
}

module.exports = { Aggregator };
