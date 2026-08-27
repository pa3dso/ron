'use strict';

/**
 * Element-picker overlay. Draait als preload in het venster dat de doel-URL laadt.
 * Injecteert een balk + hover-highlight; klikken legt een uniek CSS-selectorpad vast.
 * Resultaat gaat via ipcRenderer 'picker:done' terug naar het main-proces.
 */

const { ipcRenderer } = require('electron');
const { finder } = require('../../vendor/finder');
const { cleanText } = require('../main/sources/clean');

let DONE_CHANNEL = null;
let selected = []; // [{ selector }]
let host, shadow, listEl, countEl;
let hoverBox, markerLayer;

ipcRenderer.on('picker:init', (_e, { channel, existing }) => {
  DONE_CHANNEL = channel;
  selected = (existing || []).map((s) => ({ selector: typeof s === 'string' ? s : s.selector }));
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
});

function boot() {
  buildUI();
  bindEvents();
  renderList();
  renderMarkers();
}

// ---------------------------------------------------------------------------
function buildUI() {
  host = document.createElement('div');
  host.id = '__tickerline_picker_host';
  host.style.cssText = 'all:initial;position:fixed;inset:0 0 auto 0;z-index:2147483647;';
  shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .bar {
        font: 13px/1.4 -apple-system, Segoe UI, Roboto, sans-serif;
        background: #14161c; color: #e8e8e8; border-bottom: 2px solid #3b82f6;
        padding: 8px 12px; display: flex; gap: 12px; align-items: flex-start;
        box-shadow: 0 6px 20px rgba(0,0,0,.45);
      }
      .col { display: flex; flex-direction: column; gap: 6px; }
      .grow { flex: 1; min-width: 0; }
      button {
        font: inherit; padding: 5px 12px; border-radius: 6px; border: 1px solid #3a3f4b;
        background: #232733; color: #e8e8e8; cursor: pointer;
      }
      button.primary { background: #3b82f6; border-color: #3b82f6; color: #fff; }
      button:hover { filter: brightness(1.15); }
      .hint { color: #9aa3b2; }
      ul { list-style: none; margin: 4px 0 0; padding: 0; max-height: 96px; overflow: auto; }
      li { display: flex; gap: 8px; align-items: center; padding: 3px 0; }
      li code { color: #7ee787; font-size: 11px; white-space: nowrap;
        overflow: hidden; text-overflow: ellipsis; max-width: 240px; }
      li .sample { color: #c9d1d9; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      li button { padding: 1px 7px; }
    </style>
    <div class="bar">
      <div class="col grow">
        <strong>Klik elementen aan om als tickertekst te gebruiken</strong>
        <span class="hint">Nogmaals klikken verwijdert de selectie · <b>Esc</b> = annuleren</span>
        <ul id="list"></ul>
      </div>
      <div class="col">
        <span class="hint"><b id="count">0</b> geselecteerd</span>
        <button class="primary" id="done">Klaar</button>
        <button id="cancel">Annuleren</button>
        <button id="undo">Laatste ongedaan</button>
        <button id="clear">Wis alles</button>
      </div>
    </div>`;
  (document.documentElement || document.body).appendChild(host);

  listEl = shadow.getElementById('list');
  countEl = shadow.getElementById('count');
  shadow.getElementById('done').onclick = () => finish(false);
  shadow.getElementById('cancel').onclick = () => finish(true);
  shadow.getElementById('undo').onclick = () => { selected.pop(); renderList(); renderMarkers(); };
  shadow.getElementById('clear').onclick = () => { selected = []; renderList(); renderMarkers(); };

  hoverBox = document.createElement('div');
  hoverBox.style.cssText =
    'position:absolute;z-index:2147483646;pointer-events:none;border:2px solid #3b82f6;' +
    'background:rgba(59,130,246,.12);border-radius:2px;transition:all .04s linear;display:none;';
  markerLayer = document.createElement('div');
  markerLayer.style.cssText = 'position:absolute;top:0;left:0;z-index:2147483645;pointer-events:none;';
  document.documentElement.appendChild(hoverBox);
  document.documentElement.appendChild(markerLayer);
}

// ---------------------------------------------------------------------------
function inOverlay(e) {
  return e.composedPath().some((n) => n === host || n === hoverBox || n === markerLayer);
}

function bindEvents() {
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(true); }, true);
  window.addEventListener('scroll', renderMarkers, true);
  window.addEventListener('resize', renderMarkers, true);
}

function onMove(e) {
  if (inOverlay(e)) { hoverBox.style.display = 'none'; return; }
  const el = e.target;
  if (!el || el.nodeType !== 1) return;
  const r = el.getBoundingClientRect();
  Object.assign(hoverBox.style, {
    display: 'block',
    left: r.left + window.scrollX + 'px',
    top: r.top + window.scrollY + 'px',
    width: r.width + 'px',
    height: r.height + 'px',
  });
}

function onClick(e) {
  if (inOverlay(e)) return;
  e.preventDefault();
  e.stopPropagation();
  const sel = finder(e.target);
  if (!sel) return;
  const idx = selected.findIndex((s) => s.selector === sel);
  if (idx >= 0) selected.splice(idx, 1);
  else selected.push({ selector: sel });
  renderList();
  renderMarkers();
}

// ---------------------------------------------------------------------------
function sampleFor(sel) {
  try {
    const el = document.querySelector(sel);
    if (!el) return '(geen match)';
    return cleanText(el.textContent, { stripHtml: true, maxLen: 100 }) || '(leeg)';
  } catch {
    return '(ongeldige selector)';
  }
}

function renderList() {
  countEl.textContent = String(selected.length);
  listEl.innerHTML = '';
  for (const s of selected) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = s.selector;
    const sample = document.createElement('span');
    sample.className = 'sample';
    sample.textContent = '→ ' + sampleFor(s.selector);
    const rm = document.createElement('button');
    rm.textContent = '×';
    rm.onclick = () => {
      selected = selected.filter((x) => x !== s);
      renderList();
      renderMarkers();
    };
    li.append(code, sample, rm);
    listEl.appendChild(li);
  }
}

function renderMarkers() {
  if (!markerLayer) return;
  markerLayer.innerHTML = '';
  for (const s of selected) {
    let els = [];
    try { els = Array.from(document.querySelectorAll(s.selector)); } catch {}
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const m = document.createElement('div');
      m.style.cssText =
        'position:absolute;border:2px solid #22c55e;background:rgba(34,197,94,.12);' +
        `left:${r.left + window.scrollX}px;top:${r.top + window.scrollY}px;` +
        `width:${r.width}px;height:${r.height}px;border-radius:2px;`;
      markerLayer.appendChild(m);
    }
  }
}

// ---------------------------------------------------------------------------
function finish(cancelled) {
  document.removeEventListener('mousemove', onMove, true);
  document.removeEventListener('click', onClick, true);
  ipcRenderer.send('picker:done', {
    channel: DONE_CHANNEL,
    cancelled: !!cancelled,
    selectors: cancelled ? null : selected.map((s) => ({ selector: s.selector })),
  });
}
