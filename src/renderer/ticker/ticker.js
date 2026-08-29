'use strict';

const bar = document.getElementById('bar');
const root = document.documentElement;

let style = {};
let allItems = [];
let enabled = true;
let segCount = 1;
let segments = []; // [{ root, viewport, track, items, unitWidth, pos, speed, direction, separator, showLabel, pauseOnHover, paused }]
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

const has = (v) => v !== undefined && v !== null && v !== '';

// Effectieve stijl voor fragment i: globale stijl + niet-lege overrides van fragments[i].
function effFor(i) {
  const ov = (style.fragments && style.fragments[i]) || {};
  const out = { ...style };
  for (const k of Object.keys(ov)) if (has(ov[k])) out[k] = ov[k];
  return out;
}

function structuralKey() {
  const g = style;
  const frags = (g.fragments || []).slice(0, 3).map((f) => f || {});
  return JSON.stringify([
    segCount, g.fragmentGap, g.barHeight, g.fontFamily, g.fontSize, g.fontWeight,
    g.itemGap, g.separator, g.direction, g.showSourceLabel, frags,
  ]);
}

let prevStructural = '';

function applyStyle(s) {
  style = s || {};
  segCount = Math.min(3, Math.max(1, Number(style.segments) || 1));

  // Globale fallback-variabelen op :root
  root.style.setProperty('--bar-height', (Number(style.barHeight) || 34) + 'px');
  root.style.setProperty('--font-family',
    style.fontFamily ? `"${style.fontFamily}", system-ui, sans-serif` : '"Segoe UI", system-ui, sans-serif');
  root.style.setProperty('--font-size', (Number(style.fontSize) || 18) + 'px');
  root.style.setProperty('--font-weight', String(Number(style.fontWeight) || 600));
  root.style.setProperty('--text-color', style.textColor || '#e8e8e8');
  root.style.setProperty('--item-gap', (Number(style.itemGap) || 60) + 'px');
  root.style.setProperty('--bg', hexToRgba(style.bgColor || '#101014', style.bgOpacity));
  root.style.setProperty('--fragment-gap', (segCount > 1 ? Math.max(0, Number(style.fragmentGap) || 0) : 0) + 'px');
  root.classList.toggle('blink-new', style.blinkNew !== false);

  ensureSegments(segCount);

  // Per-fragment: JS-state uit de effectieve stijl; scoped CSS-vars ALLEEN als het
  // fragment die sleutel echt overschrijft (anders leeg -> CSS valt terug op globaal).
  segments.forEach((sg, i) => {
    const e = effFor(i);
    sg.speed = Math.max(10, Number(e.speedPxPerSec) || 90);
    sg.direction = e.direction === 'ltr' ? 'ltr' : 'rtl';
    sg.separator = e.separator == null ? '  •  ' : String(e.separator);
    sg.showLabel = e.showSourceLabel !== false;
    sg.pauseOnHover = e.pauseOnHover !== false;

    const ov = (style.fragments && style.fragments[i]) || {};
    const st = sg.root.style;
    st.setProperty('--f-font-family', has(ov.fontFamily) ? `"${ov.fontFamily}", system-ui, sans-serif` : '');
    st.setProperty('--f-font-size', has(ov.fontSize) ? Number(ov.fontSize) + 'px' : '');
    st.setProperty('--f-font-weight', has(ov.fontWeight) ? String(Number(ov.fontWeight)) : '');
    st.setProperty('--f-text-color', has(ov.textColor) ? ov.textColor : '');
    st.setProperty('--f-item-gap', has(ov.itemGap) ? Number(ov.itemGap) + 'px' : '');
    st.setProperty('--f-bg', (has(ov.bgColor) || has(ov.bgOpacity))
      ? hexToRgba(ov.bgColor || style.bgColor || '#101014', has(ov.bgOpacity) ? ov.bgOpacity : style.bgOpacity)
      : '');
  });

  const sk = structuralKey();
  if (sk !== prevStructural || segments.some((sg) => sg.unitWidth === 0 && sg.items.length)) {
    prevStructural = sk;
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
    const sg = { root: segRoot, viewport, track, items: [], unitWidth: 0, pos: 0,
      speed: 90, direction: 'rtl', separator: '  •  ', showLabel: true, pauseOnHover: true, paused: false };
    segRoot.addEventListener('mouseenter', () => { if (sg.pauseOnHover) sg.paused = true; });
    segRoot.addEventListener('mouseleave', () => { sg.paused = false; });
    segments.push(sg);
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

function makeItemEl(it, sep, showLabel) {
  const el = document.createElement('span');
  el.className = it.fresh ? 'item fresh' : 'item';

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

  const s = document.createElement('span');
  s.className = 'sep';
  s.textContent = sep;
  el.appendChild(s);
  return el;
}

function buildSegment(s) {
  s.track.innerHTML = '';

  if (!s.items.length) {
    s.unitWidth = 0;
    s.pos = 0;
    s.track.style.transform = 'translateX(0)';
    return;
  }

  for (const it of s.items) s.track.appendChild(makeItemEl(it, s.separator, s.showLabel));
  s.unitWidth = s.track.scrollWidth;

  const need = s.viewport.clientWidth * 2 + 400;
  let guard = 0;
  while (s.track.scrollWidth < need + s.unitWidth && guard++ < 60) {
    for (const it of s.items) s.track.appendChild(makeItemEl(it, s.separator, s.showLabel));
  }

  s.pos = s.direction === 'ltr' ? -s.unitWidth : 0;
  s.track.style.transform = `translateX(${s.pos}px)`;
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastT ? Math.min(100, t - lastT) : 16;
  lastT = t;
  if (!enabled) return;

  for (const s of segments) {
    if (s.unitWidth === 0 || s.paused) continue;
    const step = (s.speed * dt) / 1000;
    if (s.direction === 'ltr') {
      s.pos += step;
      if (s.pos >= 0) s.pos -= s.unitWidth;
    } else {
      s.pos -= step;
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

if (window.ticker) {
  window.ticker.onStyle(applyStyle);
  window.ticker.onItems((next) => {
    const arr = Array.isArray(next) ? next : [];
    const key = JSON.stringify(arr.map((i) => [
      i.id, i.text, i.label, i.color, i.segment || 1,
      i.labelFont || '', i.labelSize || '', i.fresh ? 1 : 0,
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

ensureSegments(1);
