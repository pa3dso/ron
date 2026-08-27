'use strict';

// Centrale lijst met IPC-kanaalnamen zodat main/preload/renderer nooit uit de pas lopen.
module.exports = {
  // renderer (settings) -> main
  CONFIG_GET: 'config:get',
  CONFIG_SET: 'config:set',
  CONFIG_EXPORT: 'config:export',
  CONFIG_IMPORT: 'config:import',
  SECRET_SET: 'secret:set',
  SECRET_HAS: 'secret:has',
  FONTS_LIST: 'fonts:list',
  DISPLAYS_LIST: 'displays:list',
  TICKER_TOGGLE: 'ticker:toggle',
  TICKER_STATE: 'ticker:state',
  SOURCES_REFRESH: 'sources:refresh',
  SOURCE_TEST: 'source:test',
  PICKER_OPEN: 'picker:open',
  PICKER_RESULT: 'picker:result',
  OPEN_SETTINGS: 'settings:open',

  // main -> renderer (ticker)
  TICKER_SET_ITEMS: 'ticker:setItems',
  TICKER_SET_STYLE: 'ticker:setStyle',
  TICKER_SET_ENABLED: 'ticker:setEnabled',

  // main -> renderer (settings)
  CONFIG_CHANGED: 'config:changed',
  STATUS_UPDATE: 'status:update',
};
