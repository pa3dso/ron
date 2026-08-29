'use strict';

/* Integratietests voor het main-proces met een Electron-stub.
   Draai: node test/main.test.js */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeElectronMock, loadMain } = require('./electron-mock');

let passed = 0;
let failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra != null ? '\n     ' + extra : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const realPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true }); // autostart-pad testen
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-main-'));
  const mock = makeElectronMock({
    userData,
    appPath: userData,
    displays: [
      { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 },
      { id: 2, bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, size: { width: 2560, height: 1440 }, scaleFactor: 1 },
    ],
  });
  loadMain(mock);
  await sleep(150); // whenReady().then(init) + did-finish-load

  const H = mock.ipcMain.handlers;
  const styleEvents = () => mock.sent.filter(([c]) => c === 'ticker:setStyle');
  const itemEvents = () => mock.sent.filter(([c]) => c === 'ticker:setItems');

  console.log('\nopstart');
  const need = ['config:get', 'config:set', 'config:export', 'config:import', 'secret:set', 'fonts:list',
    'displays:list', 'ticker:toggle', 'sources:refresh', 'source:test', 'picker:open', 'log:open', 'log:path', 'logo:pick'];
  ok('alle kern-IPC-handlers geregistreerd', need.every((k) => k in H),
    'ontbreekt: ' + need.filter((k) => !(k in H)).join(','));
  ok('ticker kreeg een setStyle bij opstart', styleEvents().length >= 1);
  ok('ticker kreeg items bij opstart', itemEvents().length >= 1);

  console.log('\nconfig:set appearance -> ticker + persistentie');
  mock.sent.length = 0;
  await H['config:set']({}, { scope: 'appearance', patch: { appearance: { textColor: '#f20707', bgColor: '#ededed', fontSize: 30 } } });
  const st = styleEvents().at(-1);
  ok('setStyle verstuurd', !!st);
  ok('setStyle.textColor = #f20707', st && st[1].textColor === '#f20707', JSON.stringify(st && st[1]));
  ok('setStyle.fontSize = 30', st && st[1].fontSize === 30);
  const persisted = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('config.json bevat textColor #f20707', persisted.appearance.textColor === '#f20707');
  ok('config.json bevat fontSize 30', persisted.appearance.fontSize === 30);

  console.log('\nconfig:set general enabled=false/true -> ticker:setEnabled');
  mock.sent.length = 0;
  await H['config:set']({}, { scope: 'general', patch: { enabled: false } });
  await H['config:set']({}, { scope: 'general', patch: { enabled: true } });
  const en = mock.sent.filter(([c]) => c === 'ticker:setEnabled').map(([, v]) => v);
  ok('setEnabled false en true gestuurd', en.includes(false) && en.includes(true), JSON.stringify(en));

  console.log('\nwindowTransparent toggle -> venster opnieuw opgebouwd, geen crash');
  const before = mock.state.windows.length;
  await H['config:set']({}, { scope: 'appearance', patch: { appearance: { windowTransparent: true } } });
  await sleep(30);
  ok('nieuw ticker-venster aangemaakt', mock.state.windows.length > before);
  ok('oude ticker-venster vernietigd', mock.state.windows.some((w) => w._destroyed));

  console.log('\nconfig:export / import');
  const expFile = path.join(userData, 'exp.json');
  mock.electron.dialog.showSaveDialog = async () => ({ canceled: false, filePath: expFile });
  ok('export true', (await H['config:export']()) === true);
  ok('exportbestand bestaat', fs.existsSync(expFile));

  const impFile = path.join(userData, 'imp.json');
  fs.writeFileSync(impFile, JSON.stringify({
    appearance: { textColor: '#0011ff', fontFamily: 'Consolas' },
    sources: [{ id: 'imp1', type: 'rss', label: 'Imp', enabled: true, pollSeconds: 0, maxItems: 5, cfg: { url: 'https://feeds.nos.nl/nosnieuwsalgemeen', fields: 'title', stripHtml: true }, _secrets: { x: true } }],
  }));
  mock.electron.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [impFile] });
  const impRes = await H['config:import']();
  ok('import gaf config terug', impRes && impRes.appearance.textColor === '#0011ff', JSON.stringify(impRes && impRes.appearance));
  const afterImport = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('geïmporteerde textColor gepersisteerd', afterImport.appearance.textColor === '#0011ff');
  ok('geïmporteerde bron aanwezig', afterImport.sources.some((s) => s.id === 'imp1'));
  ok('_secrets uit gepersisteerde config gestript', afterImport.sources.every((s) => !('_secrets' in s)),
    JSON.stringify(afterImport.sources));

  console.log('\nsource:test geeft gestructureerd resultaat (geen throw)');
  const good = await H['source:test']({}, { id: 't', type: 'rss', maxItems: 2, cfg: { url: 'https://feeds.nos.nl/nosnieuwsalgemeen', fields: 'title', stripHtml: true } });
  ok('rss test ok:true met items', good.ok === true && Array.isArray(good.items), JSON.stringify(good).slice(0, 120));
  const bad = await H['source:test']({}, { id: 't', type: 'email', cfg: { host: 'x.invalid', user: 'u', port: 993, tls: true } });
  ok('email test ok:false met error-tekst', bad.ok === false && typeof bad.error === 'string', JSON.stringify(bad));

  console.log('\nbron-instelling wijzigen -> direct gepersisteerd (config:set sources)');
  const cur = (await H['config:get']()).config;
  const srcs = cur.sources.map(({ _secrets, ...s }) => s);
  srcs.push({ id: 'edit1', type: 'rss', label: 'Bewerk', enabled: true, pollSeconds: 0, maxItems: 7,
    cfg: { url: 'https://example.com/feed.xml', fields: 'title', stripHtml: true } });
  await H['config:set']({}, { scope: 'sources', patch: { sources: srcs } });
  let disk = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('nieuwe bron staat op schijf', disk.sources.some((s) => s.id === 'edit1'));
  // en een wijziging van een bestaande bron
  const srcs2 = disk.sources.map((s) => (s.id === 'edit1' ? { ...s, cfg: { ...s.cfg, url: 'https://changed.example/feed' } } : s));
  await H['config:set']({}, { scope: 'sources', patch: { sources: srcs2 } });
  disk = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('gewijzigde URL staat op schijf', disk.sources.find((s) => s.id === 'edit1').cfg.url === 'https://changed.example/feed');

  console.log('\natomische opslag: backup + herstel bij corrupte config.json');
  ok('config.json.bak bestaat na meerdere writes', fs.existsSync(path.join(userData, 'config.json.bak')));
  const goodBak = fs.readFileSync(path.join(userData, 'config.json'), 'utf8');
  fs.writeFileSync(path.join(userData, 'config.json.bak'), goodBak);
  fs.writeFileSync(path.join(userData, 'config.json'), '{ dit is kapotte json ]');
  const { Config } = require('../src/main/config');
  const c2 = new Config();
  ok('corrupte config -> hersteld uit .bak (bronnen intact)', Array.isArray(c2.get().sources) && c2.get().sources.some((s) => s.id === 'edit1'),
    JSON.stringify(c2.get().sources && c2.get().sources.map((s) => s.id)));

  console.log('\nlogboek');
  const lp = await H['log:path']();
  ok('log:path geeft een pad', typeof lp === 'string' && lp.length > 3, lp);
  await H['config:set']({}, { scope: 'general', patch: { debugLog: true } });
  await H['config:set']({}, { scope: 'general', patch: { debugLog: false } });
  ok('debugLog aan/uit zonder crash', true);

  console.log('\nautostart met Windows (met Windows starten)');
  await H['config:set']({}, { scope: 'general', patch: { autostart: true } });
  const li = mock.state.loginItem;
  ok('setLoginItemSettings aangeroepen met openAtLogin:true', li && li.openAtLogin === true, JSON.stringify(li));
  ok('niet-packaged: expliciet pad + app-pad meegegeven', li && !!li.path && Array.isArray(li.args) && li.args.length === 1,
    JSON.stringify(li));
  const afterCfg = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('autostart:true gepersisteerd (herstart-bestendig)', afterCfg.autostart === true);
  await H['config:set']({}, { scope: 'general', patch: { autostart: false } });
  ok('autostart uitzetten -> openAtLogin:false', mock.state.loginItem.openAtLogin === false);

  console.log('\nscherm-keuze: onbeschikbaar scherm -> balk tijdelijk op primair, keuze blijft bewaard');
  await H['config:set']({}, { scope: 'general', patch: { display: '999999999' } });
  await sleep(50);
  const dcfg = (await H['config:get']()).config;
  ok('gekozen scherm-id blijft bewaard (herstel na slaapstand mogelijk)', dcfg.display === '999999999', dcfg.display);
  const tw = mock.state.windows.find((w) => !w._destroyed);
  const b = tw && tw.bounds;
  ok('balk toch zichtbaar: bounds op het primaire scherm', b && b.x === 0 && b.width === 1920, JSON.stringify(b));

  console.log('\nscherm onthouden na slaapstand: scherm-id wisselt -> teruggevonden via resolutie/positie');
  await H['config:set']({}, { scope: 'general', patch: { display: '2' } });
  await sleep(30);
  let c3 = (await H['config:get']()).config;
  ok('displaySig van het gekozen scherm onthouden', c3.displaySig === '2560x1440@1920,0', c3.displaySig);
  // reboot/slaapstand nagebootst: scherm 2 krijgt een nieuw id, zelfde afmetingen + positie
  mock.electron.screen.getAllDisplays()[1].id = 424242;
  mock.electron.screen.emit('display-metrics-changed');
  await sleep(30);
  c3 = (await H['config:get']()).config;
  ok('nieuw scherm-id overgenomen (balk komt terug op hetzelfde scherm)', c3.display === '424242', c3.display);
  await H['config:set']({}, { scope: 'general', patch: { display: 'primary' } }); // opruimen voor de rest

  console.log('\npowerMonitor: resume/unlock-screen -> balk opnieuw geplaatst (geen crash)');
  mock.electron.powerMonitor.emit('resume');
  mock.electron.powerMonitor.emit('unlock-screen');
  await sleep(20);
  ok('resume/unlock-screen zonder crash afgehandeld', true);

  console.log('\ncosmetica: fragmenten + logo');
  await H['config:set']({}, { scope: 'appearance', patch: { appearance: { segments: 3 } } });
  const stg = styleEvents().at(-1);
  ok('segments=3 doorgestuurd naar ticker', stg && Number(stg[1].segments) === 3, JSON.stringify(stg && stg[1].segments));
  const diskSeg = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('segments gepersisteerd', Number(diskSeg.appearance.segments) === 3);

  await H['config:set']({}, { scope: 'appearance', patch: { appearance: {
    fragmentGap: 80, fragments: [{}, { speedPxPerSec: 40, textColor: '#00ff00' }, {}],
  } } });
  const st2 = styleEvents().at(-1);
  ok('fragmentGap + fragments doorgestuurd naar ticker', st2 && st2[1].fragmentGap === 80 && st2[1].fragments[1].textColor === '#00ff00',
    JSON.stringify(st2 && { fg: st2[1].fragmentGap, f1: st2[1].fragments && st2[1].fragments[1] }));
  const diskFr = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  ok('fragment-overrides gepersisteerd', diskFr.appearance.fragments[1].speedPxPerSec === 40 && diskFr.appearance.fragmentGap === 80);
  const logoRes = await H['logo:pick'](); // mock-dialog geannuleerd -> null, geen crash
  ok('logo:pick zonder keuze -> null', logoRes === null);

  console.log('\naggregator: alleen items van ná de vorige verversing laten knipperen');
  {
    const { Aggregator } = require('../src/main/aggregator');
    const fakeCfg = { get: () => ({ itemTtlMinutes: 120, mergeMode: 'recency', sources: [{ id: 'q', enabled: true }] }) };
    const agg = new Aggregator({ config: fakeCfg, secrets: { get: () => null } });
    let last = [];
    agg.on('items', (it) => { last = it; });
    const src = { id: 'q', label: 'Q' };
    agg._ingest(src, [{ text: 'een' }, { text: 'twee' }], true); // 1e lading
    ok('1e lading knippert niet', last.length === 2 && last.every((i) => !i.fresh),
      JSON.stringify(last.map((i) => [i.text, i.fresh])));
    agg._ingest(src, [{ text: 'een' }, { text: 'twee' }, { text: 'drie' }], true); // 1 nieuw item
    const fresh = last.filter((i) => i.fresh).map((i) => i.text);
    ok('alleen het nieuwe item ("drie") knippert', fresh.length === 1 && fresh[0] === 'drie', JSON.stringify(fresh));
    agg._ingest(src, [{ text: 'een' }, { text: 'twee' }, { text: 'drie' }], true); // niets nieuw
    ok('na de volgende verversing knippert er niets meer', last.every((i) => !i.fresh),
      JSON.stringify(last.map((i) => [i.text, i.fresh])));
    agg.stop();
  }

  console.log('\nHome Assistant push: tickerline_notify-event -> tickeritem');
  {
    const ha = require('../src/main/sources/homeassistant');
    ok('standaard-eventnaam is tickerline_notify', ha.DEFAULT_PUSH_EVENT === 'tickerline_notify');
    ok('titel + bericht', ha.pushItemFromEvent({ title: 'Wasmachine', message: 'Klaar' }).text === 'Wasmachine: Klaar');
    ok('alleen bericht', ha.pushItemFromEvent({ message: 'Voordeur geopend' }).text === 'Voordeur geopend');
    ok('leeg -> null', ha.pushItemFromEvent({}) === null);
    ok('niet-object -> null', ha.pushItemFromEvent(undefined) === null);
    ok('HTML wordt gestript', !/[<>]/.test(ha.pushItemFromEvent({ message: '<b>hoi</b><script>x()</script>' }).text));
    ok('inkorten tot maxLen', ha.pushItemFromEvent({ message: 'x'.repeat(400) }, { maxLen: 50 }).text.length <= 50);
    const none = await ha.fetchItems(
      { cfg: { baseUrl: 'http://ha.invalid:8123', mode: 'push', pushEvent: 'tickerline_notify' }, maxItems: 5 },
      { getSecret: () => 'tok' },
    );
    ok('push-modus pollt niets (fetchItems -> [])', Array.isArray(none) && none.length === 0);
  }

  console.log('\nschema: Home Assistant kent de push-modus + pushEvent-veld');
  {
    const { SCHEMAS } = require('../src/main/sources');
    const modeField = SCHEMAS.homeassistant.fields.find((f) => f.key === 'mode');
    ok('mode-optie "push" aanwezig', modeField.options.includes('push'), JSON.stringify(modeField.options));
    const pe = SCHEMAS.homeassistant.fields.find((f) => f.key === 'pushEvent');
    ok('pushEvent-veld met default tickerline_notify, when mode=push',
      pe && pe.default === 'tickerline_notify' && pe.when && pe.when.mode === 'push', JSON.stringify(pe));
  }

  console.log(`\n${passed} ok, ${failed} fout`);
  Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
  try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
