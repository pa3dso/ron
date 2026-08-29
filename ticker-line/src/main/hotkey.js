'use strict';

const { globalShortcut } = require('electron');

let current = null;

/**
 * (Her)registreer de globale sneltoets die de ticker aan/uit zet.
 * @param {string} accelerator  bv. 'Control+Alt+T'
 * @param {Function} cb
 * @returns {boolean} of registratie lukte
 */
function registerToggleHotkey(accelerator, cb) {
  unregister();
  if (!accelerator) return false;
  try {
    const ok = globalShortcut.register(accelerator, cb);
    if (ok) current = accelerator;
    return ok;
  } catch (e) {
    console.error('[hotkey] registreren mislukt:', e.message);
    return false;
  }
}

function unregister() {
  if (current) {
    try { globalShortcut.unregister(current); } catch {}
    current = null;
  }
}

module.exports = { registerToggleHotkey, unregister };
