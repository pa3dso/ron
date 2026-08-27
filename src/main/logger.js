'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/**
 * Logbestand dat alles wat via console.log/warn/error gaat óók naar
 * <userData>/tickerline.log schrijft, met tijdstempels.
 *
 * Aanzetten:
 *   - CLI-vlag  --log   (forceert aan voor deze sessie)
 *   - config    debugLog: true
 *   - runtime   logger.setEnabled(true/false)  (tray / instellingen)
 *
 * Schrijft synchroon (appendFileSync) zodat het bestand altijd actueel is als je
 * het opent terwijl de app draait. Roteert bij ~2 MB (één .1 backup).
 */

const MAX_BYTES = 2 * 1024 * 1024;

let filePath = null;
let enabled = false;
let wrapped = false;
let sinceRotateCheck = 0;
const original = {};

function tsFmt() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function fmtArg(a) {
  if (typeof a === 'string') return a;
  if (a instanceof Error) return a.stack || a.message;
  try { return JSON.stringify(a); } catch { return String(a); }
}

function getPath() {
  if (!filePath) filePath = path.join(app.getPath('userData'), 'tickerline.log');
  return filePath;
}

function maybeRotate() {
  if (++sinceRotateCheck < 200) return;
  sinceRotateCheck = 0;
  try {
    const st = fs.statSync(getPath());
    if (st.size > MAX_BYTES) fs.renameSync(getPath(), getPath() + '.1');
  } catch { /* bestaat nog niet */ }
}

function writeLine(line) {
  if (!enabled) return;
  try {
    fs.appendFileSync(getPath(), tsFmt() + '  ' + line + '\n');
    maybeRotate();
  } catch { /* schrijffout niet fataal */ }
}

function wrapConsole() {
  if (wrapped) return;
  wrapped = true;
  for (const level of ['log', 'warn', 'error']) {
    original[level] = console[level].bind(console);
    console[level] = (...args) => {
      original[level](...args);
      writeLine((level === 'log' ? '' : `[${level.toUpperCase()}] `) + args.map(fmtArg).join(' '));
    };
  }
}

function setEnabled(on) {
  on = !!on;
  if (on === enabled) return;
  if (on) {
    try { fs.mkdirSync(path.dirname(getPath()), { recursive: true }); } catch {}
    enabled = true;
    wrapConsole(); // console blijft daarna gewrapt; writeLine() checkt zelf `enabled`
    writeLine('==================== logboek AAN ' + tsFmt() + ' ====================');
    console.log('[log] logbestand: ' + getPath());
  } else {
    writeLine('==================== logboek UIT ====================');
    enabled = false;
  }
}

module.exports = {
  setEnabled,
  isEnabled: () => enabled,
  path: getPath,
};
