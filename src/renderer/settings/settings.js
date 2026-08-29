'use strict';

// ---------------------------------------------------------------------------
// mini helpers
// ---------------------------------------------------------------------------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
}
const debounce = (fn, ms = 250) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};
const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  const last = ks.pop();
  let cur = o;
  for (const k of ks) cur = cur[k] = cur[k] || {};
  cur[last] = v;
  return o;
}
const nestedPatch = (p, v) => setPath({}, p, v);

// Diep in-place samenvoegen: behoudt bestaande object-referenties (belangrijk omdat
// render-functies state.config(.appearance / .fragments) vasthouden in closures).
// `sources` en `appearance.fragments` worden met opzet NIET meegemerged: zolang het
// instellingenvenster open is, is de renderer de eigenaar van die lijsten (de
// bewerk-closures wijzen naar de objecten erin). Import/herladen ververst expliciet
// via loadState() + renderAll().
const DEEP_ASSIGN_SKIP = ['sources', 'fragments'];
function deepAssign(target, src) {
  if (!src || typeof src !== 'object') return target;
  for (const k of Object.keys(src)) {
    if (DEEP_ASSIGN_SKIP.includes(k)) continue;
    const sv = src[k];
    if (sv && typeof sv === 'object' && !Array.isArray(sv) && target[k] && typeof target[k] === 'object') {
      deepAssign(target[k], sv);
    } else {
      target[k] = sv;
    }
  }
  return target;
}

const DEFAULT_POLL = { rss: 300, homeassistant: 60, email: 120, textfile: 30, webscrape: 600 };

// ---------------------------------------------------------------------------
let state = { config: null, schemas: {}, status: {} };
let fonts = [];
let displays = [];

async function loadState() {
  const r = await window.api.getConfig();
  state.config = r.config;
  state.schemas = r.schemas || {};
  state.status = r.status || {};
  [fonts, displays] = await Promise.all([window.api.listFonts(), window.api.listDisplays()]);
}

function renderAll() {
  renderMaster();
  renderAppearance();
  renderAddTypes();
  renderSources();
  renderGeneral();
}

async function init() {
  await loadState();
  setupTabs();
  renderAll();

  window.api.onStatus((s) => { state.status = s; updateStatusBadges(); });
  // In-place samenvoegen i.p.v. state.config vervangen, zodat closures die
  // state.config(.appearance) vasthouden geldig blijven.
  window.api.onConfigChanged((cfg) => { if (cfg) deepAssign(state.config, cfg); });
}

// ---------------------------------------------------------------------------
function setupTabs() {
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
      const id = b.dataset.tab;
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + id));
    });
  });
}

function renderMaster() {
  const t = document.getElementById('master-toggle');
  const lab = document.getElementById('master-label');
  const sync = () => { lab.textContent = t.checked ? 'Tickerbalk aan' : 'Tickerbalk uit'; };
  t.checked = !!state.config.enabled;
  sync();
  t.onchange = async () => {
    state.config.enabled = t.checked;
    sync();
    await window.api.setConfig('general', { enabled: t.checked });
  };
}

// ---------------------------------------------------------------------------
// Weergave
// ---------------------------------------------------------------------------
// Balkbrede instellingen (niet per fragment).
const BAR_CONTROLS = [
  { key: 'barHeight', label: 'Balkhoogte (px)', type: 'range', min: 16, max: 90, step: 1 },
  { key: 'segments', label: 'Aantal fragmenten', type: 'select', options: [[1, '1'], [2, '2'], [3, '3']] },
  { key: 'fragmentGap', label: 'Ruimte tussen fragmenten (px)', type: 'range', min: 0, max: 200, step: 4 },
  { key: 'blinkNew', label: 'Nieuwe items: tag laten knipperen', type: 'bool' },
  { key: 'windowTransparent', label: 'Doorzichtig venster', type: 'bool' },
];

// Instellingen die per fragment gelden. Bij 1 fragment is dit gewoon "de balk".
const FRAGMENT_CONTROLS = [
  { key: 'speedPxPerSec', label: 'Snelheid (px/s)', type: 'range', min: 10, max: 400, step: 5 },
  { key: 'direction', label: 'Looprichting', type: 'select', options: [['rtl', 'Naar links'], ['ltr', 'Naar rechts']] },
  { key: 'fontFamily', label: 'Lettertype', type: 'font' },
  { key: 'fontSize', label: 'Tekstgrootte (px)', type: 'range', min: 10, max: 54, step: 1 },
  { key: 'fontWeight', label: 'Gewicht', type: 'select', options: [300, 400, 500, 600, 700, 800] },
  { key: 'textColor', label: 'Tekstkleur', type: 'color' },
  { key: 'bgColor', label: 'Achtergrondkleur', type: 'color' },
  { key: 'bgOpacity', label: 'Achtergrond-dekking', type: 'range', min: 0, max: 1, step: 0.02 },
  { key: 'itemGap', label: 'Tussenruimte (px)', type: 'range', min: 10, max: 240, step: 5 },
  { key: 'separator', label: 'Scheidingsteken', type: 'text' },
  { key: 'pauseOnHover', label: 'Pauze bij muis-over', type: 'bool' },
  { key: 'showSourceLabel', label: 'Bronlabel (tag) tonen', type: 'bool' },
];

// Accumuleer deel-patches: bij snel achter elkaar wijzigen (kleur, dan font, dan grootte)
// mag geen enkele wijziging verloren gaan. Een gewone debounce hield alleen de laatste call.
let _apPending = null;
let _apTimer = null;
function pushAppearance(partial) {
  _apPending = Object.assign(_apPending || {}, partial);
  clearTimeout(_apTimer);
  _apTimer = setTimeout(() => {
    const patch = _apPending;
    _apPending = null;
    window.api.setConfig('appearance', { appearance: patch });
  }, 150);
}

// Bouwt één invoerbesturing voor waarde-key `c`. get()/set(v) lezen/schrijven de waarde;
// onCommit() wordt na elke wijziging aangeroepen. Retourneert het input-element.
function buildControl(c, id, get, set, onCommit) {
  let input;
  let valSpan;
  const commit = (val) => { set(val); onCommit(val); if (valSpan) valSpan.textContent = String(val); };

  if (c.type === 'range') {
    input = el('input', { type: 'range', id, min: c.min, max: c.max, step: c.step });
    input.value = get() ?? c.min;
    valSpan = el('span', { class: 'hint', text: String(get() ?? '') });
    input.addEventListener('input', () => commit(c.step < 1 ? parseFloat(input.value) : parseInt(input.value, 10)));
  } else if (c.type === 'color') {
    input = el('input', { type: 'color', id });
    input.value = get() || '#000000';
    input.addEventListener('input', () => commit(input.value));
  } else if (c.type === 'bool') {
    input = el('input', { type: 'checkbox', id });
    input.checked = !!get();
    input.addEventListener('change', () => commit(input.checked));
  } else if (c.type === 'select') {
    input = el('select', { id });
    for (const o of c.options) {
      const [v, lbl] = Array.isArray(o) ? o : [o, o];
      input.append(el('option', { value: v }, String(lbl)));
    }
    input.value = get();
    input.addEventListener('change', () => commit(input.value));
  } else if (c.type === 'font') {
    input = el('select', { id });
    const cur = get() || 'Segoe UI';
    const list = fonts.length ? [...fonts] : [cur];
    if (cur && !list.includes(cur)) list.unshift(cur);
    for (const f of list) input.append(el('option', { value: f }, f));
    input.value = cur;
    input.addEventListener('change', () => commit(input.value));
  } else {
    input = el('input', { type: 'text', id });
    input.value = get() ?? '';
    input.addEventListener('input', () => commit(input.value));
  }
  return valSpan ? el('div', {}, input, ' ', valSpan) : input;
}

function fragCount() {
  return Math.min(3, Math.max(1, Number(state.config.appearance.segments) || 1));
}

function renderAppearance() {
  const grid = document.getElementById('appearance-grid');
  grid.innerHTML = '';
  const ap = state.config.appearance;
  ap.fragments = Array.isArray(ap.fragments) ? ap.fragments : [];
  while (ap.fragments.length < 3) ap.fragments.push({});

  for (const c of BAR_CONTROLS) {
    const node = buildControl(c, 'ap-' + c.key,
      () => ap[c.key],
      (v) => { ap[c.key] = v; },
      (v) => {
        pushAppearance({ [c.key]: v });
        updatePreview();
        if (c.key === 'segments') onSegmentsChanged(Number(v) || 1);
      });
    grid.append(el('label', { for: 'ap-' + c.key }, c.label), node);
  }

  renderFragments();
  updatePreview();
}

// Bij méér fragmenten: nieuwe fragmenten starten als kopie van fragment 1,
// zodat ze direct los verder in te stellen zijn.
function onSegmentsChanged(n) {
  const ap = state.config.appearance;
  for (let i = 1; i < n; i++) {
    if (!ap.fragments[i] || Object.keys(ap.fragments[i]).length === 0) {
      ap.fragments[i] = JSON.parse(JSON.stringify(ap.fragments[0] || {}));
    }
  }
  pushAppearance({ fragments: ap.fragments });
  renderFragments();
  updatePreview();
}

// Precies zoveel instelling-blokken als er fragmenten zijn (1, 2 of 3).
function renderFragments() {
  const host = document.getElementById('fragment-overrides');
  if (!host) return;
  host.innerHTML = '';
  const ap = state.config.appearance;
  const n = fragCount();

  host.append(el('h2', {}, n === 1 ? 'Weergave' : 'Weergave per fragment'));

  for (let i = 0; i < n; i++) {
    const frag = ap.fragments[i] || (ap.fragments[i] = {});
    const grid = el('div', { class: 'field-grid' });
    const reset = el('button', {
      class: 'ghost',
      onclick: () => { ap.fragments[i] = {}; pushAppearance({ fragments: ap.fragments }); renderFragments(); updatePreview(); },
    }, 'Standaardwaarden');
    const block = el('div', { class: 'source' },
      el('div', { class: 'head' },
        el('span', { class: 'name' }, n === 1 ? 'Fragment' : `Fragment ${i + 1}`),
        el('span', { class: 'spacer' }), reset),
      el('div', { class: 'body' }, grid));

    for (const c of FRAGMENT_CONTROLS) {
      const id = `frag-${i}-${c.key}`;
      const node = buildControl(c, id,
        () => (hasVal(frag[c.key]) ? frag[c.key] : ap[c.key]), // voorgevuld met de standaardwaarde
        (v) => { frag[c.key] = v; },
        () => { pushAppearance({ fragments: ap.fragments }); updatePreview(); });
      grid.append(el('label', { for: id }, c.label), node);
    }
    host.append(block);
  }
}

function hasVal(v) { return v !== undefined && v !== null && v !== ''; }

function updatePreview() {
  const ap = state.config.appearance;
  const f0 = (Array.isArray(ap.fragments) && ap.fragments[0]) || {};
  const v = (k) => (hasVal(f0[k]) ? f0[k] : ap[k]); // toon fragment 1
  const box = document.querySelector('.preview');
  const track = document.getElementById('preview-track');
  const hex = /^#?[0-9a-f]{6}$/i.test(v('bgColor') || '') ? v('bgColor') : '#101014';
  const n = parseInt(hex.replace('#', ''), 16);
  box.style.background = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${v('bgOpacity') ?? 0.92})`;
  Object.assign(track.style, {
    fontFamily: `"${v('fontFamily') || 'Segoe UI'}", system-ui, sans-serif`,
    fontSize: (v('fontSize') || 18) + 'px',
    fontWeight: v('fontWeight') || 600,
    color: v('textColor') || '#e8e8e8',
    animationDuration: Math.max(3, 1200 / (v('speedPxPerSec') || 90)) + 's',
    animationDirection: v('direction') === 'ltr' ? 'reverse' : 'normal',
  });
}

// ---------------------------------------------------------------------------
// Bronnen
// ---------------------------------------------------------------------------
const META_FIELDS = [
  { key: 'label', label: 'Naam / label (tag)', type: 'text' },
  { key: 'color', label: 'Tag-kleur', type: 'color' },
  { key: 'labelFont', label: 'Tag-lettertype', type: 'font', allowEmpty: true, clearWithEmpty: ['labelSize'] },
  { key: 'labelSize', label: 'Tag-grootte (px)', type: 'text', hint: 'leeg = zelfde verhouding als de balk' },
  { key: 'logoData', label: 'Tag-logo', type: 'logo' },
  { key: 'segment', label: 'Fragment', type: 'select', options: [1, 2, 3], hint: 'in welk fragment van de balk' },
  { key: 'pollSeconds', label: 'Ververs-interval (s)', type: 'number', hint: '0 = alleen realtime/bij start' },
  { key: 'maxItems', label: 'Max. items', type: 'number' },
];

function renderAddTypes() {
  const sel = document.getElementById('add-type');
  sel.innerHTML = '';
  for (const [k, v] of Object.entries(state.schemas)) sel.append(el('option', { value: k }, v.label));

  document.getElementById('add-source').onclick = async () => {
    const type = sel.value;
    const schema = state.schemas[type];
    const cfg = {};
    for (const f of schema.fields) {
      if (f.type === 'secret' || f.type === 'picker') continue;
      if ('default' in f) cfg[f.key] = f.default;
    }
    if (type === 'webscrape') cfg.selectors = [];
    const src = {
      id: 's' + Date.now().toString(36),
      type,
      label: schema.label,
      color: '#5b8def',
      enabled: true,
      pollSeconds: DEFAULT_POLL[type] ?? 300,
      maxItems: 15,
      cfg,
    };
    state.config.sources.push(src);
    await saveSources();
    renderSources();
    const card = document.querySelector(`[data-src="${src.id}"] .body`);
    if (card) card.hidden = false;
  };

  document.getElementById('refresh-all').onclick = () => window.api.refreshSources();
}

async function saveSources() {
  // UI-only velden (bv. _secrets) niet mee terugschrijven naar de config.
  const payload = state.config.sources.map(({ _secrets, ...s }) => s);
  await window.api.setConfig('sources', { sources: payload });
}

function renderSources() {
  const wrap = document.getElementById('source-list');
  wrap.innerHTML = '';
  if (!state.config.sources.length) {
    wrap.append(el('p', { class: 'hint' }, 'Nog geen bronnen. Kies een type en klik "Bron toevoegen".'));
    return;
  }
  for (const src of state.config.sources) wrap.append(renderSourceCard(src));
  updateStatusBadges();
}

function renderSourceCard(src) {
  const schema = state.schemas[src.type] || { label: src.type, fields: [] };
  const body = el('div', { class: 'body', hidden: true });

  const head = el('div', { class: 'head' },
    el('span', { class: 'dot', style: `background:${src.color || '#9aa'}` }),
    el('span', { class: 'name' }, src.label || src.type),
    el('span', { class: 'type' }, schema.label),
    el('span', { class: 'spacer' }),
    el('span', { class: 'badge', 'data-badge': src.id }, '—'),
    (() => {
      const cb = el('input', { type: 'checkbox', title: 'Ingeschakeld' });
      cb.checked = !!src.enabled;
      cb.addEventListener('change', async () => { src.enabled = cb.checked; await saveSources(); });
      return el('label', { class: 'hint' }, cb, ' aan');
    })(),
    el('button', { class: 'ghost', onclick: () => (body.hidden = !body.hidden) }, 'Bewerken'),
    el('button', {
      class: 'danger',
      onclick: async () => {
        if (!confirm(`Bron "${src.label}" verwijderen?`)) return;
        state.config.sources = state.config.sources.filter((s) => s !== src);
        await saveSources();
        renderSources();
      },
    }, 'Verwijderen'),
  );

  // Elke veldwijziging wordt automatisch (debounced) opgeslagen, zodat de config
  // op schijf altijd de actuele instellingen bevat — ook zonder op "Opslaan" te klikken.
  const scheduleSave = debounce(() => saveSources(), 400);

  const fg = el('div', { class: 'field-grid' });
  const rerender = () => {
    const card = renderSourceCard(src);
    card.querySelector('.body').hidden = false;
    body.closest('.source').replaceWith(card);
  };

  const addField = (f, container, readVal, writeValRaw) => {
    const id = `f-${src.id}-${f.key}`;
    const writeVal = (v) => { writeValRaw(v); scheduleSave(); }; // muteren + autosave
    let input;
    if (f.type === 'bool') {
      input = el('input', { type: 'checkbox', id });
      input.checked = !!readVal();
      input.addEventListener('change', () => { writeVal(input.checked); rerender(); });
    } else if (f.type === 'select') {
      input = el('select', { id });
      for (const o of f.options) input.append(el('option', { value: o }, o));
      input.value = readVal() ?? f.default ?? f.options[0];
      input.addEventListener('change', () => { writeVal(input.value); rerender(); });
    } else if (f.type === 'font') {
      input = el('select', { id });
      if (f.allowEmpty) input.append(el('option', { value: '' }, '(zelfde als balk)'));
      const cur = readVal() || '';
      const list = fonts.length ? [...fonts] : [cur || 'Segoe UI'];
      if (cur && !list.includes(cur)) list.unshift(cur);
      for (const fam of list) input.append(el('option', { value: fam }, fam));
      input.value = cur;
      input.addEventListener('change', () => {
        writeVal(input.value || '');
        // "(zelfde als balk)" -> ook de bijbehorende grootte terug naar de balk
        if (!input.value && Array.isArray(f.clearWithEmpty)) {
          for (const k of f.clearWithEmpty) src[k] = '';
          scheduleSave();
          rerender();
        }
      });
    } else if (f.type === 'logo') {
      input = renderLogoField(src, readVal, writeVal);
    } else if (f.type === 'color') {
      input = el('input', { type: 'color', id });
      input.value = readVal() || '#5b8def';
      input.addEventListener('input', () => writeVal(input.value));
    } else if (f.type === 'number') {
      input = el('input', { type: 'number', id });
      input.value = readVal() ?? '';
      input.addEventListener('input', () => writeVal(input.value === '' ? '' : Number(input.value)));
    } else if (f.type === 'csv') {
      input = el('input', { type: 'text', id, placeholder: 'sensor.x, binary_sensor.y' });
      input.value = (readVal() || []).join(', ');
      input.addEventListener('input', () =>
        writeVal(input.value.split(',').map((s) => s.trim()).filter(Boolean)));
    } else if (f.type === 'secret') {
      const has = (src._secrets || {})[f.secretName];
      input = el('input', { type: 'password', id, autocomplete: 'off', placeholder: has ? '•••••• (ingesteld — leeg laten om te behouden)' : 'niet ingesteld' });
      const saveSecret = debounce(async () => {
        if (input.value === '') return;
        await window.api.setSecret(`${src.id}.${f.secretName}`, input.value);
        input.dataset.saved = '1';
        input.placeholder = '•••••• (opgeslagen, ' + input.value.length + ' tekens)';
      }, 500);
      // Op 'input' opslaan (debounced) zodat een getypte waarde niet verloren gaat
      // als de kaart opnieuw rendert; en op 'change' meteen.
      input.addEventListener('input', saveSecret);
      input.addEventListener('change', () => {
        if (input.value === '') return;
        window.api.setSecret(`${src.id}.${f.secretName}`, input.value);
        input.placeholder = '•••••• (opgeslagen, ' + input.value.length + ' tekens)';
      });
    } else if (f.type === 'picker') {
      input = renderPickerField(src, rerender);
    } else {
      input = el('input', { type: 'text', id });
      input.value = readVal() ?? '';
      input.addEventListener('input', () => writeVal(input.value));
    }
    container.append(el('label', { for: id }, f.label), input);
  };

  for (const f of META_FIELDS) {
    addField(f, fg,
      () => src[f.key],
      (v) => { src[f.key] = v; if (f.key === 'label') head.querySelector('.name').textContent = v; if (f.key === 'color') head.querySelector('.dot').style.background = v; });
  }

  for (const f of schema.fields) {
    if (f.when) {
      const [k, val] = Object.entries(f.when)[0];
      if ((src.cfg || {})[k] !== val) continue;
    }
    if (f.type === 'secret') { addField(f, fg, () => null, () => {}); continue; }
    addField(f, fg,
      () => (src.cfg || {})[f.key],
      (v) => { src.cfg = src.cfg || {}; src.cfg[f.key] = v; });
  }

  const testOut = el('pre', { class: 'test-out' });
  const actions = el('div', { class: 'row' },
    el('button', {
      class: 'primary',
      onclick: async () => { await saveSources(); testOut.textContent = 'Opgeslagen.'; },
    }, 'Opslaan'),
    el('button', {
      class: 'ghost',
      onclick: async () => {
        testOut.textContent = 'Testen…';
        try {
          const r = await window.api.testSource(JSON.parse(JSON.stringify(src)));
          if (!r || r.ok === false) {
            testOut.textContent = 'Fout: ' + ((r && r.error) || 'onbekend');
          } else if (!r.items || !r.items.length) {
            testOut.textContent = '(verbinding ok, maar geen items — bv. geen ongelezen mail / geen meldingen)';
          } else {
            testOut.textContent = r.items.map((i) => '• ' + i.text).join('\n');
          }
        } catch (e) { testOut.textContent = 'Fout: ' + (e.message || e); }
      },
    }, 'Testen'),
  );

  body.append(fg, actions, testOut);
  return el('div', { class: 'source', 'data-src': src.id }, head, body);
}

function renderPickerField(src, rerender) {
  const box = el('div', {});
  const list = el('div', { class: 'selectors-box' });
  const sels = (src.cfg && src.cfg.selectors) || [];
  if (sels.length) for (const s of sels) list.append(el('code', {}, s.selector || s));
  else list.append(el('span', { class: 'hint' }, 'nog niets geselecteerd'));

  const btn = el('button', {
    onclick: async () => {
      const url = (src.cfg || {}).url;
      if (!url) { alert('Vul eerst de pagina-URL in.'); return; }
      btn.disabled = true;
      btn.textContent = 'Picker geopend…';
      try {
        const res = await window.api.openPicker(url, sels);
        if (res && !res.cancelled) {
          src.cfg = src.cfg || {};
          src.cfg.selectors = res.selectors || [];
          await saveSources();
          rerender();
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Selecteer elementen';
      }
    },
  }, 'Selecteer elementen');

  box.append(list, el('div', { class: 'row' }, btn));
  return box;
}

function renderLogoField(src, readVal, writeVal) {
  const box = el('div', {});
  const preview = el('img', { alt: '' });
  preview.style.cssText = 'height:28px;width:auto;max-width:120px;object-fit:contain;background:#000;border-radius:4px;vertical-align:middle;';
  const setPreview = () => {
    const v = readVal();
    if (v) { preview.src = v; preview.style.display = 'inline-block'; }
    else { preview.removeAttribute('src'); preview.style.display = 'none'; }
  };
  const pick = el('button', {
    onclick: async () => {
      pick.disabled = true;
      try {
        const dataUrl = await window.api.pickLogo();
        if (dataUrl) { writeVal(dataUrl); setPreview(); }
      } finally { pick.disabled = false; }
    },
  }, 'Kies logo…');
  const clear = el('button', {
    class: 'ghost',
    onclick: () => { writeVal(''); setPreview(); },
  }, 'Wissen');

  setPreview();
  box.append(el('div', { class: 'row' }, preview, pick, clear));
  return box;
}

function updateStatusBadges() {
  for (const [id, st] of Object.entries(state.status || {})) {
    const b = document.querySelector(`[data-badge="${id}"]`);
    if (!b) continue;
    if (st.ok) { b.className = 'badge ok'; b.textContent = `ok · ${st.count ?? 0}`; }
    else { b.className = 'badge err'; b.textContent = st.error ? 'fout' : '—'; b.title = st.error || ''; }
  }
}

// ---------------------------------------------------------------------------
// Algemeen
// ---------------------------------------------------------------------------
function renderGeneral() {
  const grid = document.getElementById('general-grid');
  grid.innerHTML = '';
  const cfg = state.config;

  const controls = [
    {
      key: 'display', label: 'Scherm', type: 'select',
      options: [['primary', 'Primair scherm (automatisch)'], ...displays.map((d) => [d.id, d.label])],
    },
    { key: 'hotkey', label: 'Sneltoets aan/uit', type: 'text', hint: 'bv. Control+Alt+T' },
    { key: 'autostart', label: 'Met Windows starten', type: 'bool' },
    { key: 'appbar.reserveSpace', label: 'Schermruimte reserveren (AppBar)', type: 'bool' },
    {
      key: 'mergeMode', label: 'Volgorde van bronnen', type: 'select',
      options: [['round-robin', 'Om beurten'], ['recency', 'Nieuwste eerst'], ['priority', 'Bronvolgorde']],
    },
    { key: 'itemTtlMinutes', label: 'Bewaartijd items (min)', type: 'number' },
    { key: 'debugLog', label: 'Logboek schrijven', type: 'bool', hint: 'uitgebreid logbestand voor probleemanalyse' },
  ];

  for (const c of controls) {
    const id = 'g-' + c.key.replace('.', '-');
    let input;
    const commit = (v) => {
      setPath(state.config, c.key, v);
      window.api.setConfig('general', nestedPatch(c.key, v));
    };
    if (c.type === 'bool') {
      input = el('input', { type: 'checkbox', id });
      input.checked = !!getPath(cfg, c.key);
      input.addEventListener('change', () => commit(input.checked));
    } else if (c.type === 'select') {
      input = el('select', { id });
      for (const [v, lbl] of c.options) input.append(el('option', { value: v }, lbl));
      input.value = getPath(cfg, c.key) ?? c.options[0][0];
      input.addEventListener('change', () => commit(input.value));
    } else if (c.type === 'number') {
      input = el('input', { type: 'number', id });
      input.value = getPath(cfg, c.key) ?? '';
      input.addEventListener('change', () => commit(Number(input.value)));
    } else {
      input = el('input', { type: 'text', id });
      input.value = getPath(cfg, c.key) ?? '';
      input.addEventListener('change', () => commit(input.value));
    }
    grid.append(el('label', { for: id }, c.label), c.hint ? el('div', {}, input, ' ', el('span', { class: 'hint' }, c.hint)) : input);
  }

  document.getElementById('export-cfg').onclick = async () => {
    const done = await window.api.exportConfig();
    flash(done ? 'Config geëxporteerd.' : 'Export geannuleerd.');
  };
  document.getElementById('import-cfg').onclick = async () => {
    let r;
    try {
      r = await window.api.importConfig();
    } catch (e) {
      flash('Import mislukt: ' + (e.message || e));
      return;
    }
    if (!r) { flash('Import geannuleerd.'); return; }
    // config is toegepast in main; hier de UI opnieuw opbouwen (geen page-reload).
    await loadState();
    renderAll();
    flash('Config geïmporteerd en toegepast.');
  };
  document.getElementById('open-log').onclick = () => window.api.openLog();
  window.api.logPath().then((p) => { document.getElementById('log-path').textContent = p || ''; });
}

function flash(msg) {
  let n = document.getElementById('flash');
  if (!n) {
    n = el('div', { id: 'flash' });
    n.style.cssText =
      'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#232733;' +
      'border:1px solid #3a3f4b;border-radius:8px;padding:8px 14px;font-size:13px;z-index:99;';
    document.body.appendChild(n);
  }
  n.textContent = msg;
  n.style.opacity = '1';
  clearTimeout(flash._t);
  flash._t = setTimeout(() => { n.style.opacity = '0'; }, 2500);
}

init();
