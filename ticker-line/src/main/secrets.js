'use strict';

const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

/**
 * Secrets (per key een string) worden versleuteld opgeslagen met Electron safeStorage
 * (DPAPI op Windows). Op systemen zonder OS-encryptie valt het terug op base64 met
 * een waarschuwing - genoeg voor dev op Linux, niet voor productie.
 *
 * Sleutelconventie: "<sourceId>.token", "<sourceId>.password", ...
 */

const FILE = path.join(app.getPath('userData'), 'secrets.enc');

function _readAll() {
  try {
    const raw = fs.readFileSync(FILE);
    const obj = JSON.parse(raw.toString('utf8'));
    return obj && typeof obj === 'object' ? obj : {};
  } catch (_e) {
    return {};
  }
}

function _writeAll(obj) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(obj), { mode: 0o600 });
}

function _enc(plain) {
  if (safeStorage.isEncryptionAvailable()) {
    return 'v1:' + safeStorage.encryptString(plain).toString('base64');
  }
  console.warn('[secrets] OS-encryptie niet beschikbaar, val terug op base64 (onveilig).');
  return 'b64:' + Buffer.from(plain, 'utf8').toString('base64');
}

function _dec(stored) {
  if (typeof stored !== 'string') return '';
  if (stored.startsWith('v1:')) {
    try {
      return safeStorage.decryptString(Buffer.from(stored.slice(3), 'base64'));
    } catch (_e) {
      return '';
    }
  }
  if (stored.startsWith('b64:')) return Buffer.from(stored.slice(4), 'base64').toString('utf8');
  return '';
}

module.exports = {
  set(key, value) {
    const all = _readAll();
    if (value === '' || value == null) delete all[key];
    else all[key] = _enc(String(value));
    _writeAll(all);
  },
  get(key) {
    const all = _readAll();
    return key in all ? _dec(all[key]) : '';
  },
  has(key) {
    const all = _readAll();
    return key in all && all[key] !== '';
  },
  /** Verwijder alle secrets die bij een bron-id horen. */
  clearForSource(sourceId) {
    const all = _readAll();
    let changed = false;
    for (const k of Object.keys(all)) {
      if (k.startsWith(sourceId + '.')) {
        delete all[k];
        changed = true;
      }
    }
    if (changed) _writeAll(all);
  },
};
