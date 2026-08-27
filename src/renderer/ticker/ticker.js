'use strict';

const bar = document.getElementById('bar');
const root = document.documentElement;

let style = {};
let allItems = [];
let enabled = true;
let pxPerSec = 90;
let direction = 'rtl';
let pauseOnHover = true;
let showLabel = true;
let separator = '  •  ';
let segCount = 1;

let segments = []; // [{ root, viewport, track, items, unitWidth, pos }]
let paused = false;
let lastT = 0;
let itemsKey = '';

function hexToRgba(hex, a) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || '');
  const alpha = a == null ? 0.92 : Math.max(0, Math.min(1, Number(a)));
  if (!m) return `rgba(16,16,20,${alpha})`;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function structuralKey(s) {
  return [s.fontFamily, s.fontSize, s.fontWeight, s.itemGap, s.separator, s.direction,
    s.showSourceLabel, s.barHeight, s.segments].join('|');
}

function applyStyle(s) {
  const prevKey = structuralKey(style);
  style = s || {};
  pxPerSec = Math.max(10, Number(style.speedPxPerSec) || 90);
  direction = style.direction === 'ltr' ? 'ltr' : 'rtl';
  pauseOnHover = style.pauseOnHover !== false;
  showLabel = style.showSourceLabel !== false;
  separator = style.separator == null ? '  •  ' : String(style.separator);
  segCount = Math.min(3, Math.max(1, Number(style.segments) || 1));

  root.style.setProperty('--bar-height', (Number(style.barHeight) || 34) + 'px');
  root.style.setProperty(
    '--font-family',
    style.fontFamily ? `"${style.fontFamily}", system-ui, sans-serif` : '"Segoe UI", system-ui, sans-serif'
  );
  root.style.setProperty('--font-size', (Number(style.fontSize) || 18) + 'px');
  root.style.setProperty('--font-weight', String(Number(style.fontWeight) || 600));
  root.style.setProperty('--text-color', style.textColor || '#e8e8e8');
  root.style.setProperty('--item-gap', (Number(style.itemGap) || 60) + 'px');
  root.style.setProperty('--bg', hexToRgba(style.bgColor || '#101014', style.bgOpacity));

  ensureSegments(segCount);
  if (structuralKey(style) !== prevKey || segments.some((s) => s.unitWidth === 0 && s.items.length)) {
    distribute(allItems);
    segments.forEach(buildSegment);
  }
}

function ensureSegments(n) {
  if (segments.length === n && bar.childElementCount === n) return;
  bar.innerHTML = '';
  segments = [];
  for (let i = 0; i < n; i++) {
    const segRoot = document.createElement('div');
    segRoot.className = 'segment';
    const viewport = document.createElement('div');
    viewport.className = 'seg-viewport';
    const track = document.createElement('div');
    track.className = 'seg-track';
    viewport.appendChild(track);
    segRoot.appendChild(viewport);
    bar.appendChild(segRoot);
    segments.push({ root: segRoot, viewport, track, items: [], unitWidth: 0, pos: 0 });
  }
}

function distribute(items) {
  for (const s of segments) s.items = [];
  for (const it of items) {
    let seg = Number(it.segment) || 1;
    if (seg < 1) seg = 1;
    if (seg > segCount) seg = segCount; // bron wijst naar een niet-bestaand fragment -> laatste
    segments[seg - 1].items.push(it);
  }
}

function makeItemEl(it) {
  const el = document.createElement('span');
  el.className = 'item';

  if (it.logoData) {
    const img = document.createElement('img');
    img.className = 'logo';
    img.src = it.logoData;
    img.alt = '';
    el.appendChild(img);
  }
  if (showLabel && it.label) {
    const lab = document.createElement('span');
    lab.className = 'label';
    lab.textContent = it.label;
    lab.style.color = it.color || 'inherit';
    if (it.labelFont) lab.style.fontFamily = `"${it.labelFont}", var(--font-family)`;
    if (it.labelSize != null && it.labelSize !== '') {
      lab.style.fontSize = /^\d+(\.\d+)?$/.test(String(it.labelSize)) ? it.labelSize + 'px' : String(it.labelSize);
    }
    el.appendChild(lab);
  }
  const txt = document.createElement('span');
  txt.className = 'text';
  txt.textContent = it.text;
  el.appendChild(txt);

  const sep = document.createElement('span');
  sep.className = 'sep';
  sep.textContent = separator;
  el.appendChild(sep);
  return el;
}

function buildSegment(s) {
  s.track.innerHTML = '';

  if (!s.items.length) {
    // Leeg fragment -> gewoon niets tonen.
    s.unitWidth = 0;
    s.pos = 0;
    s.track.style.transform = 'translateX(0)';
    return;
  }

  for (const it of s.items) s.track.appendChild(makeItemEl(it));
  s.unitWidth = s.track.scrollWidth;

  const need = s.viewport.clientWidth * 2 + 400;
  let guard = 0;
  while (s.track.scrollWidth < need + s.unitWidth && guard++ < 60) {
    for (const it of s.items) s.track.appendChild(makeItemEl(it));
  }

  s.pos = direction === 'ltr' ? -s.unitWidth : 0;
  s.track.style.transform = `translateX(${s.pos}px)`;
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastT ? Math.min(100, t - lastT) : 16;
  lastT = t;
  if (!enabled || paused) return;

  const stepBase = (pxPerSec * dt) / 1000;
  for (const s of segments) {
    if (s.unitWidth === 0) continue;
    if (direction === 'ltr') {
      s.pos += stepBase;
      if (s.pos >= 0) s.pos -= s.unitWidth;
    } else {
      s.pos -= stepBase;
      if (s.pos <= -s.unitWidth) s.pos += s.unitWidth;
    }
    s.track.style.transform = `translateX(${s.pos}px)`;
  }
}
requestAnimationFrame(frame);

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => segments.forEach(buildSegment), 150);
});

bar.addEventListener('mouseenter', () => { if (pauseOnHover) paused = true; });
bar.addEventListener('mouseleave', () => { paused = false; });

if (window.ticker) {
  window.ticker.onStyle(applyStyle);
  window.ticker.onItems((next) => {
    const arr = Array.isArray(next) ? next : [];
    const key = JSON.stringify(arr.map((i) => [
      i.id, i.text, i.label, i.color, i.segment || 1,
      i.labelFont || '', i.labelSize || '',
      (i.logoData || '').length + ':' + (i.logoData || '').slice(-24),
    ]));
    if (key === itemsKey) return;
    itemsKey = key;
    allItems = arr;
    distribute(allItems);
    segments.forEach(buildSegment);
  });
  window.ticker.onEnabled((on) => { enabled = !!on; });
}

// Startsituatie: 1 leeg fragment tot de eerste stijl/items binnenkomen.
ensureSegments(1);
