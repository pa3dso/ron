'use strict';

// Minimale Electron-stub zodat src/main/* zonder echte Electron te testen is.
const { EventEmitter } = require('events');

function mk(extra = {}) {
  return Object.assign(new EventEmitter(), extra);
}

function makeElectronMock(opts = {}) {
  const sent = []; // [channel, payload] naar renderers gestuurd
  const state = { loginItem: null, windows: [] };

  const webContents = () =>
    mk({
      send: (c, p) => sent.push([c, p]),
      executeJavaScript: async () => '',
      insertCSS: async () => {},
      invalidate: () => {},
      openDevTools: () => {},
      on: EventEmitter.prototype.on,
    });

  class BrowserWindow extends EventEmitter {
    constructor(o = {}) {
      super();
      this.opts = o;
      this.webContents = webContents();
      this._destroyed = false;
      state.windows.push(this);
    }
    static getAllWindows() {
      return state.windows.filter((w) => !w._destroyed);
    }
    loadFile() {
      queueMicrotask(() => this.webContents.emit('did-finish-load'));
      return Promise.resolve();
    }
    loadURL() {
      queueMicrotask(() => this.webContents.emit('did-finish-load'));
      return Promise.resolve();
    }
    setBounds(b) { this.bounds = b; }
    getBounds() { return this.bounds || { x: 0, y: 0, width: 800, height: 34 }; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setBackgroundColor(c) { this.bg = c; }
    showInactive() { this.visible = true; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    isDestroyed() { return this._destroyed; }
    destroy() { this._destroyed = true; this.emit('closed'); }
    getNativeWindowHandle() { return Buffer.alloc(8); }
  }

  const app = mk({
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    quit() {},
    getPath: () => opts.userData || '/tmp/tl-test-userdata',
    setLoginItemSettings: (s) => { state.loginItem = s; },
    getLoginItemSettings: () => state.loginItem || { openAtLogin: false },
    getAppPath: () => opts.appPath || '/app',
    isPackaged: false,
  });

  const displays = (opts.displays || [
    { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 },
  ]).map((d) => ({
    // werkgebied = bounds minus een gesimuleerde taakbalk van 40 px onderaan
    workArea: d.workArea || { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height - 40 },
    ...d,
  }));
  const screen = mk({
    getPrimaryDisplay: () => displays[0],
    getAllDisplays: () => displays,
    dipToScreenRect: (_w, r) => r,
    screenToDipRect: (_w, r) => r,
  });

  const ipcMain = {
    handlers: {},
    handle(c, fn) { this.handlers[c] = fn; },
    on() {},
    removeListener() {},
    invoke(c, ...args) { return this.handlers[c]({}, ...args); },
  };

  const electron = {
    app,
    BrowserWindow,
    ipcMain,
    screen,
    dialog: {
      showSaveDialog: async () => ({ canceled: true }),
      showOpenDialog: async () => ({ canceled: true }),
      showErrorBox() {},
    },
    shell: { openExternal: async () => {} },
    Tray: class { setToolTip() {} setImage() {} setContextMenu() {} on() {} },
    Menu: { buildFromTemplate: (t) => ({ items: t }) },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true }), createEmpty: () => ({ isEmpty: () => true }) },
    globalShortcut: { register: () => true, unregister() {}, unregisterAll() {} },
    powerMonitor: mk(),
    safeStorage: {
      isEncryptionAvailable: () => false,
      encryptString: (s) => Buffer.from(s),
      decryptString: (b) => b.toString(),
    },
    contextBridge: { exposeInMainWorld() {} },
    ipcRenderer: mk({ invoke: async () => ({}), send() {} }),
  };

  return { electron, sent, state, ipcMain };
}

// Installeer de mock als 'electron' in require() en laad main.js vers.
function loadMain(mock) {
  const Module = require('module');
  const orig = Module.prototype.require;
  Module.prototype.require = function (id) {
    if (id === 'electron') return mock.electron;
    return orig.apply(this, arguments);
  };
  const p = require.resolve('../src/main/main.js');
  delete require.cache[p];
  // ook submodules die 'electron' cachen opnieuw laden
  for (const k of Object.keys(require.cache)) {
    if (k.includes('/src/main/') || k.includes('\\src\\main\\')) delete require.cache[k];
  }
  require(p);
  Module.prototype.require = orig;
}

module.exports = { makeElectronMock, loadMain };
