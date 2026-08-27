'use strict';

const track = document.getElementById('track');
const viewport = document.getElementById('viewport');
const bar = document.getElementById('bar');
const root = document.documentElement;

let style = {};
let items = [];
let enabled = true;
let pxPerSec = 90;
let direction = 'rtl';
let pauseOnHover = true;
let showLabel = true;
let separator = '  •  ';

let unitWidth = 0;
let pos = 0;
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
  return [s.fontFamily, s.fontSize, s.fontWeight, s.itemGap, s.separator, s.direction, s.showSourceLabel, s.barHeight].join('|');
}

function applyStyle(s) {
  const prevKey = structuralKey(style);
  style = s || {};
  pxPerSec = Math.max(10, Number(style.speedPxPerSec) || 90);
  direction = style.direction === 'ltr' ? 'ltr' : 'rtl';
  pauseOnHover = style.pauseOnHover !== false;
  showLabel = style.showSourceLabel !== false;
  separator = style.separator == null ? '  •  ' : String(style.separator);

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

  // Alleen herbouwen als de lay-out echt verandert (niet voor kleur/snelheid).
  if (structuralKey(style) !== prevKey || unitWidth === 0) build();
  else if (direction === 'ltr' && pos > 0) pos = -unitWidth;
}

function makeItemEl(it) {
  const el = document.createElement('span');
  el.className = 'item';
  if (showLabel && it.label) {
    const lab = document.createElement('span');
    lab.className = 'label';
    lab.textContent = it.label;
    lab.style.color = it.color || 'inherit';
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

function build() {
  track.innerHTML = '';

  if (!items.length) {
    const e = document.createElement('span');
    e.className = 'empty';
    e.textContent =
      'TickerLine — nog geen berichten. Open de instellingen (tray-icoon) om bronnen toe te voegen.';
    track.appendChild(e);
    unitWidth = 0;
    pos = 0;
    track.style.transform = 'translateX(0)';
    return;
  }

  for (const it of items) track.appendChild(makeItemEl(it));
  unitWidth = track.scrollWidth;

  // Herhaal het blok tot de strip ruim breder is dan het beeld -> naadloze lus.
  const need = viewport.clientWidth * 2 + 400;
  let guard = 0;
  while (track.scrollWidth < need + unitWidth && guard++ < 60) {
    for (const it of items) track.appendChild(makeItemEl(it));
  }

  pos = direction === 'ltr' ? -unitWidth : 0;
  track.style.transform = `translateX(${pos}px)`;
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastT ? Math.min(100, t - lastT) : 16;
  lastT = t;
  if (!enabled || paused || unitWidth === 0) return;

  const step = (pxPerSec * dt) / 1000;
  if (direction === 'ltr') {
    pos += step;
    if (pos >= 0) pos -= unitWidth;
  } else {
    pos -= step;
    if (pos <= -unitWidth) pos += unitWidth;
  }
  track.style.transform = `translateX(${pos}px)`;
}
requestAnimationFrame(frame);

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(build, 150);
});

bar.addEventListener('mouseenter', () => { if (pauseOnHover) paused = true; });
bar.addEventListener('mouseleave', () => { paused = false; });

if (window.ticker) {
  window.ticker.onStyle(applyStyle);
  window.ticker.onItems((next) => {
    const arr = Array.isArray(next) ? next : [];
    // Sleutel bevat ook tekst/label/kleur, zodat een hernoemde of herkleurde bron
    // (zelfde item-id's) de balk tóch meteen vernieuwt.
    const key = JSON.stringify(arr.map((i) => [i.id, i.text, i.label, i.color]));
    if (key === itemsKey) return;
    itemsKey = key;
    items = arr;
    build();
  });
  window.ticker.onEnabled((on) => { enabled = !!on; });
}
