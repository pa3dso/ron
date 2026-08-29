'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, screen, dialog, shell, nativeImage, powerMonitor } = require('electron');

const CH = require('./ipc');
const { Config } = require('./config');
const secrets = require('./secrets');
const appbar = require('./appbar');
const logger = require('./logger');
const { Aggregator } = require('./aggregator');
const { createTray } = require('./tray');
const { registerToggleHotkey, unregister: unregisterHotkey } = require('./hotkey');
const { SCHEMAS } = require('./sources');

const isDev = process.argv.includes('--dev');
const forceLog = process.argv.includes('--log') || isDev;

let config;
let aggregator;
let tray;
let tickerWin = null;
let settingsWin = null;
let quitting = false;
let lastItems = [];

// ---------------------------------------------------------------------------
// Single instance
// ---------------------------------------------------------------------------
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e && e.stack ? e.stack : e));
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e && e.stack ? e.stack : e));

if (!app.requestSingleInstanceLock()) {
  console.error('[start] er draait al een TickerLine-instantie; deze wordt afgesloten.');
  app.quit();
} else {
  app.on('second-instance', () => openSettings());
  app.whenReady().then(() => {
    try {
      init();
    } catch (e) {
      console.error('[init] FATALE fout:', e && e.stack ? e.stack : e);
    }
  });
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
function init() {
  // --- essentieel: config, IPC, aggregator, ticker-venster -------------------
  config = new Config();
  logger.setEnabled(forceLog || !!config.get().debugLog);
  aggregator = new Aggregator({ config, secrets });

  aggregator.on('items', (items) => {
    lastItems = items;
    sendToTicker(CH.TICKER_SET_ITEMS, items);
  });
  aggregator.on('status', (status) => sendToSettings(CH.STATUS_UPDATE, status));
  config.on('changed', (data) => sendToSettings(CH.CONFIG_CHANGED, publicConfig(data)));

  registerIpc();
  createTickerWindow();

  // Inventaris van geladen bronnen (zonder secrets) -> zichtbaar in de terminal.
  const cfgNow = config.get();
  console.log(`[config] ${config.file}`);
  console.log(`[config] enabled=${cfgNow.enabled} display=${cfgNow.display} bronnen=${(cfgNow.sources || []).length}`);
  for (const s of cfgNow.sources || []) {
    const c = s.cfg || {};
    let detail = c.url || c.baseUrl || c.path || '';
    if (s.type === 'email') {
      detail = `${c.host || '?'}:${c.port || 993} tls=${c.tls !== false} allowInsecure=${!!c.allowInsecure} user=${c.user || '(leeg!)'}`;
    }
    console.log(`  - ${s.id} ${s.type} enabled=${s.enabled} poll=${s.pollSeconds}s ${detail ? '→ ' + detail : ''}`);
  }
  if (!cfgNow.enabled) {
    console.log('[config] LET OP: de tickerbalk staat UIT (enabled=false). ' +
      'Zet aan via het tray-icoon, de sneltoets, of de schakelaar in Instellingen.');
  }

  aggregator.start();
  setEnabled(config.get().enabled, /*persist*/ false);
  setTimeout(ensureTickerOnScreen, 800); // vangnet: nooit onzichtbaar buiten beeld

  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) {
    screen.on(ev, () => { layoutTicker(); setTimeout(ensureTickerOnScreen, 300); });
  }

  // Na een slaapstand / vergrendeld scherm: de monitor(en) worden vaak pas een paar
  // seconden later weer gemeld. Meerdere keren opnieuw plaatsen zodat de balk terugkomt
  // op het scherm waar hij liep (targetDisplay() herkent dat aan resolutie + positie).
  try {
    for (const ev of ['resume', 'unlock-screen']) {
      powerMonitor.on(ev, () => {
        console.log(`[power] ${ev} -> balk opnieuw plaatsen`);
        for (const ms of [400, 2000, 6000]) {
          setTimeout(() => { layoutTicker(); ensureTickerOnScreen(); }, ms);
        }
      });
    }
  } catch (e) {
    console.error('[power] powerMonitor niet beschikbaar:', e.message);
  }

  // --- niet-essentieel: tray, sneltoets, autostart (mogen falen) ------------
  try {
    tray = createTray({
      isEnabled: () => config.get().enabled,
      onToggle: () => setEnabled(!config.get().enabled),
      onSettings: openSettings,
      onRefresh: () => aggregator.refreshNow(),
      onPrimaryScreen: () => { config.set({ display: 'primary' }); layoutTicker(); tickerWin?.showInactive(); },
      isLogging: () => logger.isEnabled(),
      onToggleLog: () => {
        const next = !logger.isEnabled();
        config.set({ debugLog: next });
        logger.setEnabled(forceLog || next);
        tray?.refresh();
      },
      onOpenLog: () => shell.openPath(logger.path()),
      onQuit: () => { quitting = true; app.quit(); },
    });
  } catch (e) {
    console.error('[tray] aanmaken mislukt (geen tray-icoon):', e.message);
    openSettings(); // zonder tray heeft de gebruiker anders geen ingang
  }

  try { registerHotkeyFromConfig(); } catch (e) { console.error('[hotkey]', e.message); }
  try { applyAutostart(); } catch (e) { console.error('[autostart]', e.message); }

  if (isDev) openSettings();
}

app.on('window-all-closed', () => {
  // Tray-app: het enkele feit dat we op dit event luisteren voorkomt de default-quit.
  if (quitting) app.quit();
});
app.on('before-quit', () => {
  quitting = true;
  try { appbar.removeAppBar(tickerWin); } catch {}
  unregisterHotkey();
  aggregator?.stop();
});

// ---------------------------------------------------------------------------
// Ticker window
// ---------------------------------------------------------------------------
// '#rrggbb' -> '#rrggbb' (validatie); anders donkere fallback.
function solidHex(v) {
  return /^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : '#101014';
}

function createTickerWindow() {
  const transparent = !!config.get().appearance.windowTransparent;
  tickerWin = new BrowserWindow({
    width: 800,
    height: 34,
    frame: false,
    transparent,
    backgroundColor: transparent ? '#00000000' : solidHex(config.get().appearance.bgColor),
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'ticker.preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false, // voorkomt het downloaden van woordenboeken (ssl_client_socket-ruis)
    },
  });

  tickerWin.setAlwaysOnTop(true, 'screen-saver');
  try { tickerWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {}

  tickerWin.loadFile(path.join(__dirname, '..', 'renderer', 'ticker', 'index.html'));

  tickerWin.webContents.on('did-finish-load', () => {
    pushStyle();
    sendToTicker(CH.TICKER_SET_ITEMS, lastItems);
    sendToTicker(CH.TICKER_SET_ENABLED, config.get().enabled);
  });

  tickerWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); tickerWin.hide(); }
  });
}

// "BxH@X,Y" — genoeg om een scherm na een id-wissel te herkennen aan resolutie + positie.
function displaySig(d) {
  return `${d.size.width}x${d.size.height}@${d.bounds.x},${d.bounds.y}`;
}

function targetDisplay() {
  const cfg = config.get();
  const displays = screen.getAllDisplays();
  if (cfg.display && cfg.display !== 'primary') {
    const byId = displays.find((x) => String(x.id) === String(cfg.display));
    if (byId) {
      const sig = displaySig(byId);
      if (cfg.displaySig !== sig) config.set({ displaySig: sig }); // onthouden voor na een slaapstand/reboot
      return byId;
    }
    // Scherm-id niet gevonden. Schermnummers wisselen soms na een reboot of nadat
    // een monitor uit/aan is geweest (slaapstand) -> herken het oorspronkelijke
    // scherm aan resolutie + positie en neem het nieuwe id over.
    if (cfg.displaySig) {
      const bySig = displays.find((x) => displaySig(x) === cfg.displaySig);
      if (bySig) {
        console.warn(`[layout] scherm-id "${cfg.display}" gewijzigd -> teruggevonden als ${bySig.id} (${cfg.displaySig})`);
        config.set({ display: String(bySig.id) });
        return bySig;
      }
    }
    // Nog niet beschikbaar (bv. net uit slaapstand, de monitor is nog niet wakker).
    // De keuze NIET overschrijven: zodra het scherm terugkomt vuurt er een
    // display-event en zet layoutTicker() de balk er vanzelf weer op.
    console.warn(`[layout] gekozen scherm "${cfg.display}" is nu niet beschikbaar; balk tijdelijk op het primaire scherm`);
  }
  return screen.getPrimaryDisplay();
}

function layoutTicker() {
  if (!tickerWin || tickerWin.isDestroyed() || !config.get().enabled) return;
  const cfg = config.get();
  const d = targetDisplay();
  const h = Math.max(12, Math.round(Number(cfg.appearance.barHeight) || 34));
  console.log(`[layout] scherm ${d.id} bounds=${d.bounds.width}x${d.bounds.height}@${d.bounds.x},${d.bounds.y} ` +
    `workArea=${d.workArea.width}x${d.workArea.height}@${d.workArea.x},${d.workArea.y} ` +
    `balkhoogte=${h} appbar-gewenst=${!!(cfg.appbar && cfg.appbar.reserveSpace)}`);
  const wantReserve = !!(cfg.appbar && cfg.appbar.reserveSpace) && appbar.IS_WIN;

  if (wantReserve) {
    const physRect = screen.dipToScreenRect(null, d.bounds);
    const physH = Math.round(h * d.scaleFactor);
    const got = appbar.setAppBar(tickerWin, physRect, physH);
    if (got) {
      const dip = screen.screenToDipRect(null, got);
      tickerWin.setBounds({
        x: Math.round(dip.x), y: Math.round(dip.y),
        width: Math.round(dip.width), height: Math.round(dip.height),
      });
      console.log(`[layout] via AppBar: ${Math.round(dip.width)}x${Math.round(dip.height)}@${Math.round(dip.x)},${Math.round(dip.y)}`);
      return;
    }
    console.warn('[layout] AppBar-registratie niet beschikbaar; val terug op een gewone strook boven de taakbalk');
  }

  // Fallback / niet-Windows: strook onder in het WERKGEBIED (dus BOVEN de taakbalk),
  // niet in d.bounds -> anders komt de balk achter de taakbalk en is hij onzichtbaar.
  appbar.removeAppBar(tickerWin);
  const wa = d.workArea;
  const bounds = { x: wa.x, y: wa.y + wa.height - h, width: wa.width, height: h };
  tickerWin.setBounds(bounds);
  console.log(`[layout] balk geplaatst (fallback) op ${bounds.width}x${bounds.height}@${bounds.x},${bounds.y}`);
}

// Ligt het venster (deels) binnen een zichtbaar scherm? Zo niet -> naar primair.
function ensureTickerOnScreen() {
  if (!tickerWin || tickerWin.isDestroyed()) return;
  const wb = tickerWin.getBounds();
  const onAny = screen.getAllDisplays().some((disp) => {
    const a = disp.bounds;
    return wb.x < a.x + a.width && wb.x + wb.width > a.x && wb.y < a.y + a.height && wb.y + wb.height > a.y;
  });
  if (!onAny) {
    console.warn('[layout] balk viel buiten alle schermen; opnieuw plaatsen');
    // NIET config.display overschrijven: targetDisplay() valt zelf veilig terug op
    // het primaire scherm zolang het gekozen scherm er (nog) niet is, en herstelt
    // de balk zodra dat scherm weer opduikt.
    layoutTicker();
    if (config.get().enabled) tickerWin.showInactive();
  }
}

function setEnabled(on, persist = true) {
  if (persist) config.set({ enabled: !!on });
  if (on) {
    layoutTicker();
    if (tickerWin && !tickerWin.isDestroyed()) tickerWin.showInactive();
  } else {
    try { appbar.removeAppBar(tickerWin); } catch {}
    if (tickerWin && !tickerWin.isDestroyed()) tickerWin.hide();
  }
  sendToTicker(CH.TICKER_SET_ENABLED, !!on);
  tray?.refresh();
}

function pushStyle() {
  const ap = config.get().appearance;
  sendToTicker(CH.TICKER_SET_STYLE, ap);
  if (tickerWin && !tickerWin.isDestroyed()) {
    // Bij een ondoorzichtig venster ook de vensterachtergrond meekleuren,
    // en een hertekening forceren (transparante vensters updaten soms niet vanzelf).
    if (!ap.windowTransparent) {
      try { tickerWin.setBackgroundColor(solidHex(ap.bgColor)); } catch {}
    }
    try { tickerWin.webContents.invalidate(); } catch {}
  }
}

// Venster opnieuw opbouwen (nodig bij het omzetten van doorzichtig <-> ondoorzichtig).
function recreateTickerWindow() {
  const wasEnabled = config.get().enabled;
  try { appbar.removeAppBar(tickerWin); } catch {}
  if (tickerWin && !tickerWin.isDestroyed()) tickerWin.destroy();
  createTickerWindow();
  if (wasEnabled) setEnabled(true, false);
}

// ---------------------------------------------------------------------------
// Settings window
// ---------------------------------------------------------------------------
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 860,
    height: 680,
    minWidth: 620,
    minHeight: 460,
    title: 'TickerLine — instellingen',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'settings.preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  settingsWin.loadFile(path.join(__dirname, '..', 'renderer', 'settings', 'index.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// ---------------------------------------------------------------------------
// Element picker window
// ---------------------------------------------------------------------------
function openPicker(url, existing = []) {
  return new Promise((resolve) => {
    let win = new BrowserWindow({
      width: 1100,
      height: 800,
      title: 'TickerLine — selecteer elementen',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'picker.preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false, // preload mag lokale modules requiren (clean.js, finder.js)
        webSecurity: true,
      },
    });

    const chan = 'picker:done:' + Date.now();
    win.webContents.on('did-finish-load', () => {
      win.webContents.send('picker:init', { channel: chan, existing });
    });

    const onDone = (_e, payload) => {
      if (!payload || payload.channel !== chan) return;
      cleanup();
      resolve({ selectors: payload.selectors || [], cancelled: !!payload.cancelled });
    };
    ipcMain.on('picker:done', onDone);

    function cleanup() {
      ipcMain.removeListener('picker:done', onDone);
      if (win && !win.isDestroyed()) win.destroy();
      win = null;
    }

    win.on('closed', () => {
      ipcMain.removeListener('picker:done', onDone);
      if (win) { win = null; resolve({ selectors: existing, cancelled: true }); }
    });

    win.loadURL(url).catch((err) => {
      dialog.showErrorBox('Pagina laden mislukt', String(err));
      cleanup();
      resolve({ selectors: existing, cancelled: true });
    });
  });
}

// ---------------------------------------------------------------------------
// Hotkey / autostart
// ---------------------------------------------------------------------------
function registerHotkeyFromConfig() {
  const acc = config.get().hotkey;
  registerToggleHotkey(acc, () => setEnabled(!config.get().enabled));
}

function applyAutostart() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  const openAtLogin = !!config.get().autostart;
  const custom =
    process.platform === 'win32' && !app.isPackaged
      ? { path: process.execPath, args: [path.resolve(app.getAppPath())] }
      : {};
  try {
    // Niet-geïnstalleerd (dev/portable): expliciet electron.exe + het app-pad
    // registreren, anders start Windows bij het inloggen kale Electron.
    app.setLoginItemSettings({ openAtLogin, openAsHidden: false, ...custom });
    // Uitlezen MET hetzelfde pad/args, anders is de meting altijd false op Windows.
    const eff = app.getLoginItemSettings(custom);
    console.log(`[autostart] met Windows starten = ${openAtLogin} (in register: ${eff.openAtLogin}` +
      `${custom.path ? `, via "${custom.path}" "${custom.args[0]}"` : ''})`);
  } catch (e) {
    console.error('[autostart]', e.message);
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
function publicConfig(data) {
  // Voeg per bron toe of er secrets aanwezig zijn (waarden zelf gaan nooit naar de renderer).
  const d = JSON.parse(JSON.stringify(data));
  for (const s of d.sources || []) {
    const schema = SCHEMAS[s.type];
    if (!schema) continue;
    s._secrets = {};
    for (const f of schema.fields) {
      if (f.type === 'secret') s._secrets[f.secretName] = secrets.has(`${s.id}.${f.secretName}`);
    }
  }
  return d;
}

function registerIpc() {
  ipcMain.handle(CH.CONFIG_GET, () => ({
    config: publicConfig(config.get()),
    schemas: SCHEMAS,
    status: aggregator.status,
  }));

  ipcMain.handle(CH.CONFIG_SET, (_e, { scope, patch }) => {
    config.set(patch);
    switch (scope) {
      case 'appearance':
        if (patch.appearance && ('windowTransparent' in patch.appearance)) {
          recreateTickerWindow(); // transparent is alleen bij aanmaak te zetten
        } else {
          pushStyle();
          if (patch.appearance && ('barHeight' in patch.appearance)) layoutTicker();
        }
        break;
      case 'sources':
        aggregator.reload();
        break;
      case 'general':
        if ('enabled' in patch) setEnabled(patch.enabled, false);
        if ('hotkey' in patch) registerHotkeyFromConfig();
        if ('autostart' in patch) applyAutostart();
        if ('debugLog' in patch) { logger.setEnabled(forceLog || !!patch.debugLog); tray?.refresh(); }
        if ('display' in patch || 'appbar' in patch) layoutTicker();
        if ('mergeMode' in patch || 'itemTtlMinutes' in patch) aggregator.remerge();
        break;
      default:
        pushStyle(); layoutTicker(); aggregator.reload();
    }
    return publicConfig(config.get());
  });

  ipcMain.handle(CH.CONFIG_EXPORT, async () => {
    const r = await dialog.showSaveDialog(settingsWin, {
      defaultPath: 'tickerline-config.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(config.get(), null, 2));
    return true;
  });

  ipcMain.handle(CH.CONFIG_IMPORT, async () => {
    const r = await dialog.showOpenDialog(settingsWin, {
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return false;
    const next = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    config.replace(next);
    pushStyle(); layoutTicker(); registerHotkeyFromConfig(); applyAutostart(); aggregator.reload();
    return publicConfig(config.get());
  });

  ipcMain.handle(CH.SECRET_SET, (_e, { key, value }) => {
    if (!/^[\w-]+\.[\w-]+$/.test(key)) throw new Error('ongeldige secret-key');
    secrets.set(key, value);
    return true;
  });
  ipcMain.handle(CH.SECRET_HAS, (_e, key) => secrets.has(key));

  ipcMain.handle(CH.FONTS_LIST, async () => {
    try {
      const fl = require('font-list');
      const fonts = await fl.getFonts({ disableQuoting: true });
      return [...new Set(fonts)].sort((a, b) => a.localeCompare(b));
    } catch {
      return ['Segoe UI', 'Arial', 'Tahoma', 'Verdana', 'Consolas', 'Georgia', 'Times New Roman'];
    }
  });

  ipcMain.handle(CH.DISPLAYS_LIST, () => {
    const primary = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id),
      label: `Scherm ${i + 1} — ${d.size.width}×${d.size.height}${d.id === primary ? ' (primair)' : ''}`,
      primary: d.id === primary,
    }));
  });

  ipcMain.handle(CH.TICKER_TOGGLE, () => { setEnabled(!config.get().enabled); return config.get().enabled; });
  ipcMain.handle(CH.TICKER_STATE, () => config.get().enabled);
  ipcMain.handle(CH.SOURCES_REFRESH, () => aggregator.refreshNow());
  ipcMain.handle(CH.SOURCE_TEST, async (_e, source) => {
    // Nette gestructureerde uitkomst i.p.v. een throw (voorkomt stack-spam in de console).
    try {
      const items = await aggregator.testSource(source);
      return { ok: true, items };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  });

  ipcMain.handle(CH.PICKER_OPEN, (_e, { url, existing }) => openPicker(url, existing || []));
  ipcMain.handle(CH.OPEN_SETTINGS, () => openSettings());

  ipcMain.handle('util:openExternal', (_e, url) => shell.openExternal(url));
  ipcMain.handle('log:open', () => shell.openPath(logger.path()));
  ipcMain.handle('log:path', () => logger.path());

  ipcMain.handle('logo:pick', async () => {
    const r = await dialog.showOpenDialog(settingsWin, {
      properties: ['openFile'],
      filters: [{ name: 'Afbeeldingen', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'ico'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    try {
      let img = nativeImage.createFromPath(r.filePaths[0]);
      if (img.isEmpty()) throw new Error('niet-ondersteund of leeg beeldbestand');
      if (img.getSize().height > 64) img = img.resize({ height: 64, quality: 'good' });
      return img.toDataURL(); // genormaliseerde PNG data-URL
    } catch (e) {
      dialog.showErrorBox('Logo laden mislukt', String(e && e.message ? e.message : e));
      return null;
    }
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sendToTicker(channel, payload) {
  if (tickerWin && !tickerWin.isDestroyed()) tickerWin.webContents.send(channel, payload);
}
function sendToSettings(channel, payload) {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send(channel, payload);
}
