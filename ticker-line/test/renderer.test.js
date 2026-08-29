'use strict';

/* Renderer-tests met jsdom: bewijzen dat weergave-instellingen echt doorkomen.
   Draai: node test/renderer.test.js   (of: npm test) */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

let passed = 0;
let failed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra != null ? '\n     ' + extra : ''); }
}
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
function cspTests() {
  console.log('\nCSP — externe stylesheet mag laden (style-src bevat \'self\')');
  for (const f of ['src/renderer/ticker/index.html', 'src/renderer/settings/index.html']) {
    const html = R(f);
    const m = /style-src([^;"]*)/.exec(html);
    ok(`${path.basename(path.dirname(f))}: style-src bevat 'self'`, !!m && /'self'/.test(m[1]),
      m ? m[0] : '(geen style-src)');
    ok(`${path.basename(path.dirname(f))}: <link rel=stylesheet> aanwezig`, /<link[^>]+stylesheet/.test(html));
  }
}

async function tickerTests() {
  console.log('\nticker.js — applyStyle zet CSS-variabelen');
  const html = R('src/renderer/ticker/index.html');
  const tickerDir = path.join(__dirname, '..', 'src', 'renderer', 'ticker');
  // stylesheet handmatig inline zetten (jsdom laadt file:// resources niet betrouwbaar),
  // zodat we de cascade kunnen controleren.
  const cssInline = R('src/renderer/ticker/ticker.css');
  const htmlInline = html.replace(
    '<link rel="stylesheet" href="ticker.css" />',
    `<style>${cssInline}</style>`
  );
  const dom = new JSDOM(htmlInline, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'file://' + tickerDir + '/index.html',
  });
  const { window } = dom;

  const barCS = window.getComputedStyle(window.document.getElementById('bar'));
  ok('ticker.css toegepast (#bar position:fixed)', barCS.position === 'fixed', 'position=' + barCS.position);
  ok('ticker.css: .item gebruikt var(--text-color)', /\.item\s*\{[^}]*var\(--text-color\)/.test(cssInline));

  // meet-stubs
  Object.defineProperty(window.HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return 5000; } });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1920; } });
  window.requestAnimationFrame = () => 0;

  let styleCb, itemsCb, enabledCb;
  window.ticker = {
    onStyle: (cb) => { styleCb = cb; },
    onItems: (cb) => { itemsCb = cb; },
    onEnabled: (cb) => { enabledCb = cb; },
  };

  vm.runInContext(R('src/renderer/ticker/ticker.js'), dom.getInternalVMContext());

  ok('onStyle-listener geregistreerd', typeof styleCb === 'function');
  ok('onItems-listener geregistreerd', typeof itemsCb === 'function');

  // vul items + pas custom stijl toe (zoals de gebruiker: rood op lichtgrijs, Arial 32)
  itemsCb([{ id: 'a:1', text: 'Kop een', label: 'NOS', color: '#ff7a1a', ts: Date.now() }]);
  styleCb({
    speedPxPerSec: 150, barHeight: 40, fontFamily: 'Arial', fontSize: 32, fontWeight: '700',
    textColor: '#f20707', bgColor: '#ededed', bgOpacity: 0.54, itemGap: 105,
    separator: '  |  ', direction: 'rtl', pauseOnHover: true, showSourceLabel: true,
  });

  const rootStyle = window.document.documentElement.style;
  ok('--text-color = #f20707', rootStyle.getPropertyValue('--text-color').trim() === '#f20707',
    'kreeg: ' + rootStyle.getPropertyValue('--text-color'));
  ok('--bg = rgba(237,237,237,0.54)', rootStyle.getPropertyValue('--bg').replace(/\s/g, '') === 'rgba(237,237,237,0.54)',
    'kreeg: ' + rootStyle.getPropertyValue('--bg'));
  ok('--font-family bevat Arial', /Arial/.test(rootStyle.getPropertyValue('--font-family')));
  ok('--font-size = 32px', rootStyle.getPropertyValue('--font-size').trim() === '32px');
  ok('--font-weight = 700', rootStyle.getPropertyValue('--font-weight').trim() === '700');
  ok('--bar-height = 40px', rootStyle.getPropertyValue('--bar-height').trim() === '40px');
  ok('--item-gap = 105px', rootStyle.getPropertyValue('--item-gap').trim() === '105px');

  // tweede, losse wijziging (alleen kleur) moet ook meteen doorkomen
  styleCb({
    speedPxPerSec: 150, barHeight: 40, fontFamily: 'Arial', fontSize: 32, fontWeight: '700',
    textColor: '#00aa00', bgColor: '#000000', bgOpacity: 1, itemGap: 105,
    separator: '  |  ', direction: 'rtl', pauseOnHover: true, showSourceLabel: true,
  });
  ok('losse kleurwijziging -> --text-color = #00aa00', rootStyle.getPropertyValue('--text-color').trim() === '#00aa00');
  ok('losse kleurwijziging -> --bg = rgba(0,0,0,1)', rootStyle.getPropertyValue('--bg').replace(/\s/g, '') === 'rgba(0,0,0,1)');

  // item met tekst gerenderd?
  const items = window.document.querySelectorAll('.seg-track .item');
  ok('minstens 1 .item in een fragment-track', items.length >= 1, 'aantal: ' + items.length);
  ok('itemtekst aanwezig', /Kop een/.test(window.document.querySelector('.seg-track').textContent));

  // --- cosmetica: per-bron label-font/-grootte + logo -----------------------
  console.log('\nticker.js — per-bron tag-opmaak + logo');
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  itemsCb([
    { id: 'b:1', text: 'Met opmaak', label: 'BEURS', color: '#0af', ts: Date.now(),
      labelFont: 'Consolas', labelSize: '11px', logoData: png1x1, segment: 1 },
  ]);
  const lab = window.document.querySelector('.seg-track .item .label');
  ok('label bestaat', !!lab);
  ok('label-lettertype per bron toegepast', /Consolas/.test(lab.style.fontFamily), lab.style.fontFamily);
  ok('label-grootte per bron toegepast', lab.style.fontSize === '11px', lab.style.fontSize);
  const logo = window.document.querySelector('.seg-track .item img.logo');
  ok('logo-afbeelding gerenderd', !!logo && logo.getAttribute('src') === png1x1);

  // geen logo -> geen img
  itemsCb([{ id: 'c:1', text: 'Zonder logo', label: 'X', color: '#fff', ts: Date.now(), segment: 1 }]);
  ok('geen logo -> geen img in het item', !window.document.querySelector('.seg-track .item img.logo'));

  // --- fragmenten -------------------------------------------------------------
  console.log('\nticker.js — 1/2/3 fragmenten');
  styleCb({ ...style2(), segments: 2 });
  itemsCb([
    { id: 'f1:1', text: 'Links', label: 'A', color: '#fff', ts: Date.now(), segment: 1 },
    { id: 'f2:1', text: 'Rechts', label: 'B', color: '#fff', ts: Date.now(), segment: 2 },
  ]);
  const segEls = window.document.querySelectorAll('#bar .segment');
  ok('2 fragment-elementen', segEls.length === 2, 'aantal: ' + segEls.length);
  ok('bron voor fragment 1 in fragment 1', /Links/.test(segEls[0].textContent) && !/Rechts/.test(segEls[0].textContent));
  ok('bron voor fragment 2 in fragment 2', /Rechts/.test(segEls[1].textContent) && !/Links/.test(segEls[1].textContent));

  // fragment zonder bron -> leeg
  styleCb({ ...style2(), segments: 3 });
  itemsCb([{ id: 'g:1', text: 'Alleen1', label: 'A', color: '#fff', ts: Date.now(), segment: 1 }]);
  const seg3 = window.document.querySelectorAll('#bar .segment');
  ok('3 fragmenten', seg3.length === 3);
  ok('leeg fragment toont niets', seg3[1].textContent.trim() === '' && seg3[2].textContent.trim() === '',
    JSON.stringify([seg3[1].textContent, seg3[2].textContent]));

  // --- ruimte tussen fragmenten + per-fragment overrides --------------------
  console.log('\nticker.js — fragmentruimte + per-fragment instellingen');
  styleCb({
    ...style2(), segments: 2, fragmentGap: 80,
    fragments: [
      {}, // fragment 1 erft alles
      { speedPxPerSec: 40, textColor: '#00ff00', bgColor: '#123456', fontSize: 30 }, // fragment 2 wijkt af
    ],
  });
  itemsCb([
    { id: 'h1:1', text: 'Een', label: 'A', color: '#fff', ts: Date.now(), segment: 1 },
    { id: 'h2:1', text: 'Twee', label: 'B', color: '#fff', ts: Date.now(), segment: 2 },
  ]);
  ok('--fragment-gap = 80px', window.document.documentElement.style.getPropertyValue('--fragment-gap').trim() === '80px');
  const segs = window.document.querySelectorAll('#bar .segment');
  ok('fragment 1 heeft GEEN eigen tekstkleur (erft)', segs[0].style.getPropertyValue('--f-text-color').trim() === '');
  ok('fragment 2 heeft eigen tekstkleur #00ff00', segs[1].style.getPropertyValue('--f-text-color').trim() === '#00ff00');
  ok('fragment 2 heeft eigen tekstgrootte 30px', segs[1].style.getPropertyValue('--f-font-size').trim() === '30px');
  ok('fragment 2 heeft eigen achtergrond', /rgba\(18,\s*52,\s*86/.test(segs[1].style.getPropertyValue('--f-bg')),
    segs[1].style.getPropertyValue('--f-bg'));

  // 1 fragment -> gap wordt 0 en geen per-fragment vars
  styleCb({ ...style2(), segments: 1, fragmentGap: 80, fragments: [{ textColor: '#f00' }] });
  ok('bij 1 fragment is --fragment-gap 0px', window.document.documentElement.style.getPropertyValue('--fragment-gap').trim() === '0px');
  ok('terug naar 1 fragment', window.document.querySelectorAll('#bar .segment').length === 1);

  // --- knipperende tag voor net-binnengekomen items ------------------------
  console.log('\nticker.js — nieuwe items laten de tag knipperen');
  styleCb({ ...style2(), segments: 1, blinkNew: true });
  itemsCb([
    { id: 'n1:1', text: 'Vers bericht', label: 'NIEUW', color: '#fff', ts: Date.now(), segment: 1, fresh: true },
    { id: 'n2:1', text: 'Oud bericht', label: 'OUD', color: '#fff', ts: Date.now(), segment: 1, fresh: false },
  ]);
  ok('root heeft klasse blink-new', window.document.documentElement.classList.contains('blink-new'));
  const freshItems = [...window.document.querySelectorAll('.seg-track .item.fresh')];
  ok('vers item krijgt .fresh', freshItems.length >= 1 && freshItems.every((n) => /Vers bericht/.test(n.textContent)),
    'aantal .fresh: ' + freshItems.length);
  ok('vers item heeft een tag (.label) om te knipperen', !!window.document.querySelector('.seg-track .item.fresh .label'));
  ok('oud item krijgt géén .fresh',
    [...window.document.querySelectorAll('.seg-track .item')].some((n) => /Oud bericht/.test(n.textContent) && !n.classList.contains('fresh')));

  // uitgeschakeld -> geen blink-new klasse, dus geen animatie
  styleCb({ ...style2(), segments: 1, blinkNew: false });
  ok('blinkNew:false -> geen blink-new klasse', !window.document.documentElement.classList.contains('blink-new'));

  // fresh weer weg (na volgende verversing) -> item verliest .fresh
  styleCb({ ...style2(), segments: 1, blinkNew: true });
  itemsCb([{ id: 'n1:1', text: 'Vers bericht', label: 'NIEUW', color: '#fff', ts: Date.now(), segment: 1, fresh: false }]);
  ok('na verversing knippert het item niet meer', !window.document.querySelector('.seg-track .item.fresh'));

  function style2() {
    return { speedPxPerSec: 150, barHeight: 40, fontFamily: 'Arial', fontSize: 20, fontWeight: '600',
      textColor: '#fff', bgColor: '#000', bgOpacity: 1, itemGap: 60, separator: ' | ',
      direction: 'rtl', pauseOnHover: true, showSourceLabel: true };
  }
}

// ---------------------------------------------------------------------------
async function settingsTests() {
  console.log('\nsettings.js — weergave-wijziging stuurt patch naar main');
  const html = R('src/renderer/settings/index.html');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'file:///s/' });
  const { window } = dom;
  window.requestAnimationFrame = () => 0;

  const calls = [];
  // "server"-config die main zou bijhouden; setConfig merget de patch erin en
  // vuurt onConfigChanged -> simuleert de echte round-trip (incl. state-swap-risico).
  const server = {
    enabled: true, display: 'primary', hotkey: 'Control+Alt+T', autostart: false,
    appbar: { reserveSpace: true }, mergeMode: 'round-robin', itemTtlMinutes: 120,
    appearance: {
      speedPxPerSec: 90, barHeight: 34, fontFamily: 'Segoe UI', fontSize: 18, fontWeight: 600,
      textColor: '#e8e8e8', bgColor: '#101014', bgOpacity: 0.92, itemGap: 60,
      separator: '  •  ', direction: 'rtl', pauseOnHover: true, showSourceLabel: true,
      windowTransparent: false,
    },
    sources: [
      { id: 'src1', type: 'rss', label: 'Test', color: '#ffffff', enabled: true, pollSeconds: 300, maxItems: 10,
        cfg: { url: 'https://a.example/feed', fields: 'title', stripHtml: true } },
    ],
  };
  const schemas = {
    rss: { label: 'RSS', fields: [
      { key: 'url', label: 'URL', type: 'text' },
      { key: 'fields', label: 'Toon', type: 'select', options: ['title', 'title+summary'], default: 'title' },
    ] },
  };
  const dm = (t, s) => { for (const k of Object.keys(s)) t[k] = (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k]) ? dm(t[k], s[k]) : s[k]; return t; };
  let cfgChangedCb = () => {};
  window.api = {
    getConfig: async () => ({ config: JSON.parse(JSON.stringify(server)), schemas: JSON.parse(JSON.stringify(schemas)), status: {} }),
    listFonts: async () => ['Arial', 'Segoe UI', 'Consolas'],
    listDisplays: async () => [{ id: '1', label: 'Scherm 1', primary: true }],
    setConfig: async (scope, patch) => {
      calls.push({ scope, patch });
      dm(server, patch);
      cfgChangedCb(JSON.parse(JSON.stringify(server))); // main -> renderer
      return JSON.parse(JSON.stringify(server));
    },
    setSecret: async () => true, hasSecret: async () => false,
    exportConfig: async () => true, importConfig: async () => JSON.parse(JSON.stringify(server)),
    toggleTicker: async () => true, getTickerState: async () => true,
    refreshSources: async () => {}, testSource: async () => ({ ok: true, items: [] }),
    openPicker: async () => ({ selectors: [], cancelled: true }), openExternal: async () => {},
    openLog: async () => {}, logPath: async () => 'C:\\Users\\x\\AppData\\Roaming\\ticker-line\\tickerline.log',
    pickLogo: async () => 'data:image/png;base64,AAAA',
    onConfigChanged: (cb) => { cfgChangedCb = cb; }, onStatus: () => {},
  };

  vm.runInContext(R('src/renderer/settings/settings.js'), dom.getInternalVMContext());
  await new Promise((r) => setTimeout(r, 60)); // init() klaar laten lopen

  // Bij 1 fragment is er precies één "Fragment"-blok = de balkinstellingen.
  const frag0blocks = window.document.querySelectorAll('#fragment-overrides .source');
  ok('exact 1 instellingen-blok bij 1 fragment', frag0blocks.length === 1, 'aantal: ' + frag0blocks.length);

  const textColorInput = window.document.getElementById('frag-0-textColor');
  ok('tekstkleur-veld (fragment 1) bestaat', !!textColorInput);
  textColorInput.value = '#123456';
  textColorInput.dispatchEvent(new window.Event('input'));

  const fontInput = window.document.getElementById('frag-0-fontFamily');
  ok('lettertype-veld (fragment 1) bestaat', !!fontInput);
  fontInput.value = 'Consolas';
  fontInput.dispatchEvent(new window.Event('change'));

  await new Promise((r) => setTimeout(r, 250)); // debounce-flush afwachten

  const appCalls = calls.filter((c) => c.scope === 'appearance');
  ok('minstens 1 appearance-patch verstuurd', appCalls.length >= 1, 'calls: ' + JSON.stringify(calls));
  ok('fragment 1 kreeg beide wijzigingen (geen verlies)',
    server.appearance.fragments[0].textColor === '#123456' && server.appearance.fragments[0].fontFamily === 'Consolas',
    JSON.stringify(server.appearance.fragments[0]));

  // NA een onConfigChanged-round-trip: nóg een wijziging moet nog steeds werken
  calls.length = 0;
  const bgInput = window.document.getElementById('frag-0-bgColor');
  bgInput.value = '#abcdef';
  bgInput.dispatchEvent(new window.Event('input'));
  await new Promise((r) => setTimeout(r, 250));
  const later = calls.filter((c) => c.scope === 'appearance');
  ok('derde wijziging (na state-sync) komt ook door', later.length >= 1,
    JSON.stringify(later));
  ok('fragment 1 behield eerdere waarden',
    server.appearance.fragments[0].textColor === '#123456' && server.appearance.fragments[0].fontFamily === 'Consolas' && server.appearance.fragments[0].bgColor === '#abcdef',
    JSON.stringify(server.appearance.fragments[0]));

  ok('doorzichtig-venster toggle bestaat', !!window.document.getElementById('ap-windowTransparent'));

  // --- bron-veld wijzigen slaat automatisch op (zonder "Opslaan"-klik) -------
  console.log('\nsettings.js — bron-veld wijzigen wordt automatisch opgeslagen');
  // naar tab Bronnen + kaart openklappen
  window.document.querySelector('.tabs button[data-tab="sources"]').dispatchEvent(new window.Event('click'));
  const editBtn = [...window.document.querySelectorAll('.source .head button')].find((b) => b.textContent === 'Bewerken');
  ok('bron-kaart met "Bewerken" aanwezig', !!editBtn);
  editBtn.dispatchEvent(new window.Event('click'));

  const urlInput = window.document.getElementById('f-src1-url');
  ok('URL-veld van de bron aanwezig', !!urlInput);
  calls.length = 0;
  urlInput.value = 'https://nieuw.example/rss';
  urlInput.dispatchEvent(new window.Event('input'));
  await new Promise((r) => setTimeout(r, 500)); // debounce 400ms

  const srcCall = calls.find((c) => c.scope === 'sources');
  ok('bron-wijziging automatisch verstuurd (geen Opslaan-klik)', !!srcCall, JSON.stringify(calls));
  ok('server-config heeft de nieuwe URL', server.sources[0].cfg.url === 'https://nieuw.example/rss',
    JSON.stringify(server.sources[0].cfg));
  ok('logboek-instelling in Algemeen aanwezig', !!window.document.getElementById('g-debugLog'));

  // cosmetica-velden aanwezig
  ok('aantal-fragmenten in Weergave', !!window.document.getElementById('ap-segments'));
  ok('fragmentruimte-veld in Weergave', !!window.document.getElementById('ap-fragmentGap'));
  ok('knipper-nieuwe-items-toggle in Weergave', !!window.document.getElementById('ap-blinkNew'));

  // 3 fragmenten -> precies 3 instelling-blokken, elk veld direct bewerkbaar
  const segSel = window.document.getElementById('ap-segments');
  segSel.value = '3';
  segSel.dispatchEvent(new window.Event('change'));
  await new Promise((r) => setTimeout(r, 40));
  ok('3 instelling-blokken bij 3 fragmenten',
    window.document.querySelectorAll('#fragment-overrides .source').length === 3);
  const f2col = window.document.getElementById('frag-2-textColor');
  const f2size = window.document.getElementById('frag-2-fontSize');
  ok('fragment 3 heeft een eigen tekstkleur- en grootte-veld', !!f2col && !!f2size);
  ok('fragment 3-velden zijn direct bewerkbaar (niet disabled)', !f2col.disabled && !f2size.disabled);

  // fragment 3 speed wijzigen -> schrijft direct naar fragments[2], persistent
  calls.length = 0;
  const f2speed = window.document.getElementById('frag-2-speedPxPerSec');
  f2speed.value = '55';
  f2speed.dispatchEvent(new window.Event('input'));
  await new Promise((r) => setTimeout(r, 250));
  ok('fragment 3-wijziging automatisch verstuurd', calls.some((c) => c.scope === 'appearance' && c.patch.appearance.fragments),
    JSON.stringify(calls));
  ok('fragments[2].speedPxPerSec = 55 (opgeslagen)', Number(server.appearance.fragments[2].speedPxPerSec) === 55,
    JSON.stringify(server.appearance.fragments[2]));

  // "Standaardwaarden" wist alle afwijkingen van fragment 3
  calls.length = 0;
  const resetBtns = [...window.document.querySelectorAll('#fragment-overrides button')].filter((b) => b.textContent === 'Standaardwaarden');
  ok('een "Standaardwaarden"-knop per fragment', resetBtns.length === 3, 'aantal: ' + resetBtns.length);
  resetBtns[2].dispatchEvent(new window.Event('click'));
  await new Promise((r) => setTimeout(r, 250));
  ok('na "Standaardwaarden" is fragment 3 weer leeg', Object.keys(server.appearance.fragments[2]).length === 0,
    JSON.stringify(server.appearance.fragments[2]));

  segSel.value = '1';
  segSel.dispatchEvent(new window.Event('change'));
  await new Promise((r) => setTimeout(r, 40));
  ok('bij 1 fragment blijft er precies 1 instelling-blok',
    window.document.querySelectorAll('#fragment-overrides .source').length === 1);
  ok('geen fragment 2/3-velden bij 1 fragment', !window.document.getElementById('frag-1-textColor') && !window.document.getElementById('frag-2-textColor'));

  function hasV(v) { return v !== undefined && v !== null && v !== ''; }
  ok('tag-lettertype-veld op bron-kaart', !!window.document.getElementById('f-src1-labelFont'));
  ok('tag-grootte-veld op bron-kaart', !!window.document.getElementById('f-src1-labelSize'));
  ok('fragment-keuze op bron-kaart', !!window.document.getElementById('f-src1-segment'));

  // logo kiezen -> data-URL in de bronconfig
  calls.length = 0;
  const logoBtn = [...window.document.querySelectorAll('.source .body button')].find((b) => b.textContent === 'Kies logo…');
  ok('"Kies logo…"-knop aanwezig', !!logoBtn);
  logoBtn.dispatchEvent(new window.Event('click'));
  await new Promise((r) => setTimeout(r, 550));
  ok('logo opgeslagen als data-URL in de bron', server.sources[0].logoData === 'data:image/png;base64,AAAA',
    JSON.stringify(server.sources[0].logoData));

  // tag-grootte wijzigen slaat op
  calls.length = 0;
  const lsz = window.document.getElementById('f-src1-labelSize');
  lsz.value = '13px';
  lsz.dispatchEvent(new window.Event('input'));
  await new Promise((r) => setTimeout(r, 550));
  ok('tag-grootte per bron opgeslagen', server.sources[0].labelSize === '13px', JSON.stringify(server.sources[0].labelSize));

  // tag-lettertype op "(zelfde als balk)" -> wist ook de tag-grootte
  const lft = window.document.getElementById('f-src1-labelFont');
  ok('tag-lettertype-veld heeft optie "(zelfde als balk)"',
    [...lft.options].some((o) => o.value === '' && /zelfde als balk/i.test(o.textContent)));
  lft.value = '';
  lft.dispatchEvent(new window.Event('change'));
  await new Promise((r) => setTimeout(r, 550));
  ok('"(zelfde als balk)" wist ook tag-grootte', server.sources[0].labelSize === '' || server.sources[0].labelSize == null,
    JSON.stringify(server.sources[0].labelSize));
}

(async () => {
  cspTests();
  await tickerTests();
  await settingsTests();
  console.log(`\n${passed} ok, ${failed} fout`);
  process.exit(failed ? 1 : 0);
})();
