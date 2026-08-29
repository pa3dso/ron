'use strict';

/**
 * Windows AppBar-integratie via SHAppBarMessage (shell32.dll), aangeroepen met koffi.
 *
 * Een geregistreerde AppBar laat Windows het bureaublad-werkgebied verkleinen, zodat
 * gemaximaliseerde vensters de tickerbalk niet overlappen.
 *
 * Op niet-Windows platforms zijn alle functies no-ops (retourneren false) zodat de app
 * op Linux/macOS te ontwikkelen is; het venster wordt dan alleen als overlay geplaatst.
 */

const IS_WIN = process.platform === 'win32';

// --- constanten -----------------------------------------------------------------
const ABM_NEW = 0x00000000;
const ABM_REMOVE = 0x00000001;
const ABM_QUERYPOS = 0x00000002;
const ABM_SETPOS = 0x00000003;

const ABE_BOTTOM = 3;

const WM_APPBAR_CALLBACK = 0x0400 + 1; // WM_USER + 1

let koffi = null;
let SHAppBarMessage = null;
let APPBARDATA = null;

function _init() {
  if (!IS_WIN || SHAppBarMessage) return SHAppBarMessage != null;
  try {
    koffi = require('koffi');
    const shell32 = koffi.load('shell32.dll');
    // RECT platgeslagen als 4x int32 -> zelfde geheugenlay-out als de echte struct.
    APPBARDATA = koffi.struct('APPBARDATA', {
      cbSize: 'uint32',
      hWnd: 'uintptr_t',
      uCallbackMessage: 'uint32',
      uEdge: 'uint32',
      rc_left: 'int32',
      rc_top: 'int32',
      rc_right: 'int32',
      rc_bottom: 'int32',
      lParam: 'int64',
    });
    // x64 kent maar één calling convention; geen __stdcall nodig.
    SHAppBarMessage = shell32.func(
      'uintptr_t SHAppBarMessage(uint32 dwMessage, _Inout_ APPBARDATA *pData)'
    );
    return true;
  } catch (e) {
    console.error('[appbar] koffi/shell32 laden mislukt, AppBar uitgeschakeld:', e.message);
    SHAppBarMessage = null;
    return false;
  }
}

function _hwnd(win) {
  const buf = win.getNativeWindowHandle();
  // x64: 8-byte pointer, little-endian.
  return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
}

function _baseData(win) {
  return {
    cbSize: koffi.sizeof(APPBARDATA),
    hWnd: _hwnd(win),
    uCallbackMessage: WM_APPBAR_CALLBACK,
    uEdge: ABE_BOTTOM,
    rc_left: 0,
    rc_top: 0,
    rc_right: 0,
    rc_bottom: 0,
    lParam: 0,
  };
}

const _registered = new WeakSet();

/**
 * Registreer (indien nodig) en positioneer de AppBar onderaan `workArea`.
 * @param {BrowserWindow} win
 * @param {{x:number,y:number,width:number,height:number}} workArea  volledig scherm-frame (in fysieke px)
 * @param {number} barHeight  hoogte van de balk in fysieke px
 * @returns {{x:number,y:number,width:number,height:number}|null} definitieve bounds, of null bij no-op
 */
function setAppBar(win, screenBounds, barHeight) {
  if (!IS_WIN || !_init()) return null;

  if (!_registered.has(win)) {
    const nw = _baseData(win);
    SHAppBarMessage(ABM_NEW, nw);
    _registered.add(win);
  }

  const desired = {
    ...( _baseData(win) ),
    rc_left: Math.round(screenBounds.x),
    rc_top: Math.round(screenBounds.y + screenBounds.height - barHeight),
    rc_right: Math.round(screenBounds.x + screenBounds.width),
    rc_bottom: Math.round(screenBounds.y + screenBounds.height),
  };

  // Windows mag de voorgestelde rechthoek aanpassen.
  SHAppBarMessage(ABM_QUERYPOS, desired);
  // Forceer de hoogte na QUERYPOS (QUERYPOS kan alleen de rand terugduwen).
  desired.rc_top = desired.rc_bottom - barHeight;
  SHAppBarMessage(ABM_SETPOS, desired);

  return {
    x: desired.rc_left,
    y: desired.rc_top,
    width: Math.max(0, desired.rc_right - desired.rc_left),
    height: Math.max(0, desired.rc_bottom - desired.rc_top),
  };
}

/** Verwijder de AppBar-registratie -> werkgebied wordt weer volledig. */
function removeAppBar(win) {
  if (!IS_WIN || !_init()) return false;
  if (!_registered.has(win)) return false;
  const data = _baseData(win);
  SHAppBarMessage(ABM_REMOVE, data);
  _registered.delete(win);
  return true;
}

module.exports = { setAppBar, removeAppBar, IS_WIN };
