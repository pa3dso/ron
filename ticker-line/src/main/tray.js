'use strict';

const path = require('path');
const fs = require('fs');
const { Tray, Menu, nativeImage } = require('electron');

function icon(name) {
  const p = path.join(__dirname, '..', '..', 'assets', name);
  try {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  } catch {}
  return nativeImage.createEmpty();
}

/**
 * @param {object} h  handlers: { onToggle, onSettings, onRefresh, onQuit, isEnabled: () => bool }
 */
function createTray(h) {
  const tray = new Tray(icon(h.isEnabled() ? 'tray-on.png' : 'tray-off.png'));
  tray.setToolTip('TickerLine');

  function rebuild() {
    const on = h.isEnabled();
    tray.setImage(icon(on ? 'tray-on.png' : 'tray-off.png'));
    tray.setToolTip('TickerLine — ' + (on ? 'aan' : 'uit'));
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: on ? 'Tickerbalk uitschakelen' : 'Tickerbalk inschakelen', click: h.onToggle },
        { type: 'separator' },
        { label: 'Instellingen…', click: h.onSettings },
        { label: 'Bronnen nu verversen', click: h.onRefresh },
        { label: 'Balk naar primair scherm', click: h.onPrimaryScreen },
        { type: 'separator' },
        { label: 'Logboek schrijven', type: 'checkbox', checked: !!(h.isLogging && h.isLogging()), click: h.onToggleLog },
        { label: 'Open logbestand', click: h.onOpenLog },
        { type: 'separator' },
        { label: 'Afsluiten', click: h.onQuit },
      ])
    );
  }

  // Linkerklik = snelle toggle (de "eenvoudige handeling").
  tray.on('click', () => h.onToggle());
  rebuild();

  return { tray, refresh: rebuild };
}

module.exports = { createTray };
