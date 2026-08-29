'use strict';

const WebSocket = require('ws');
const { cleanText } = require('./clean');

/**
 * Home Assistant.
 * cfg: {
 *   baseUrl: 'https://ha.local:8123',
 *   mode: 'notifications' | 'push' | 'entities',
 *   entities: ['sensor.x', ...]     // alleen voor mode 'entities'
 *   pushEvent: 'tickerline_notify'  // alleen voor mode 'push'
 * }
 * Secret: "<sourceId>.token"  (long-lived access token)
 *
 * fetchItems() gebruikt de REST-API (poll). subscribe() opent daarnaast een websocket
 * voor near-realtime meldingen.
 *
 * mode 'push': de app abonneert zich UITSLUITEND op een eigen HA-event (standaard
 * 'tickerline_notify'). Een kleine HA-automation/script zendt notify-meldingen
 * (ook companion-app push) als dat event opnieuw uit — zie docs/homeassistant/.
 * Zo passeert geen enkele andere serviceoproep de verbinding.
 */

const DEFAULT_PUSH_EVENT = 'tickerline_notify';

function pushEventName(cfg) {
  const e = String((cfg && cfg.pushEvent) || '').trim();
  return e || DEFAULT_PUSH_EVENT;
}

/**
 * Zet de data van een 'tickerline_notify'-event om naar een tickeritem.
 * Verwacht { title?, message? }; tolerant voor ontbrekende/rare waarden.
 * Retourneert { text } of null. (De aanroeper zet zelf ts.)
 */
function pushItemFromEvent(data, opts = {}) {
  const d = data && typeof data === 'object' ? data : {};
  const title = d.title != null ? String(d.title).trim() : '';
  const msg = d.message != null ? String(d.message).trim() : '';
  if (!title && !msg) return null;
  const text = cleanText(title && msg ? `${title}: ${msg}` : (msg || title), {
    stripHtml: true,
    maxLen: opts.maxLen || 300,
  });
  return text ? { text } : null;
}

function httpBase(baseUrl) {
  let s = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!s) throw new Error('geen Home Assistant basis-URL ingesteld');
  // veelvoorkomende typfouten repareren: "http//host", "http:/host", "host:8123"
  s = s.replace(/^(https?)[:/]+/i, '$1://');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    new URL(s);
  } catch {
    throw new Error(`ongeldige basis-URL: "${baseUrl}" (verwacht bv. http://192.168.1.127:8123)`);
  }
  return s;
}
function wsUrl(baseUrl) {
  return httpBase(baseUrl).replace(/^http/i, 'ws') + '/api/websocket';
}

function stateToItem(st) {
  const attr = st.attributes || {};
  if (st.entity_id.startsWith('persistent_notification.')) {
    const title = attr.title ? String(attr.title).trim() : '';
    const msg = attr.message ? String(attr.message).trim() : st.state;
    const text = cleanText(title ? `${title}: ${msg}` : msg, { stripHtml: true, maxLen: 300 });
    return text ? { text, ts: Date.parse(st.last_changed) || Date.now() } : null;
  }
  const name = attr.friendly_name || st.entity_id;
  const unit = attr.unit_of_measurement ? ` ${attr.unit_of_measurement}` : '';
  const text = cleanText(`${name}: ${st.state}${unit}`, { stripHtml: true, maxLen: 200 });
  return text ? { text, ts: Date.parse(st.last_changed) || Date.now() } : null;
}

async function fetchItems(source, ctx) {
  const cfg = source.cfg || {};
  if (!cfg.baseUrl) return [];
  const token = ctx.getSecret('token');
  if (!token) throw new Error('geen Home Assistant token ingesteld');

  // push-modus heeft geen REST-equivalent (serviceoproepen/events kennen geen historie).
  if (cfg.mode === 'push') return [];

  const res = await fetch(httpBase(cfg.baseUrl) + '/api/states', {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HA API ${res.status}`);
  const states = await res.json();

  let picked;
  if (cfg.mode === 'entities') {
    const want = new Set(cfg.entities || []);
    picked = states.filter((s) => want.has(s.entity_id));
  } else {
    picked = states.filter((s) => s.entity_id.startsWith('persistent_notification.'));
  }

  return picked.map(stateToItem).filter(Boolean).slice(0, source.maxItems || 20);
}

/**
 * Realtime: open websocket en roep onItems([...]) aan bij relevante state-wijzigingen.
 * Retourneert een stop-functie.
 */
function subscribe(source, ctx, onItems) {
  const cfg = source.cfg || {};
  const token = ctx.getSecret('token');
  if (!cfg.baseUrl || !token) return () => {};

  let ws = null;
  let closed = false;
  let reconnectTimer = null;
  let msgId = 1;
  const isPush = cfg.mode === 'push';
  const eventType = isPush ? pushEventName(cfg) : 'state_changed';
  const want = cfg.mode === 'entities' ? new Set(cfg.entities || []) : null;

  function connect() {
    if (closed) return;
    ws = new WebSocket(wsUrl(cfg.baseUrl), { handshakeTimeout: 15000 });

    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      } else if (m.type === 'auth_ok') {
        // push: alleen het eigen event; anders: state-wijzigingen.
        ws.send(JSON.stringify({ id: msgId++, type: 'subscribe_events', event_type: eventType }));
      } else if (m.type === 'auth_invalid') {
        ws.close();
      } else if (m.type === 'event' && m.event && isPush) {
        const item = pushItemFromEvent(m.event.data, { maxLen: 300 });
        if (item) {
          item.ts = Date.parse(m.event.time_fired) || Date.now();
          onItems([item]);
        }
      } else if (m.type === 'event' && m.event && m.event.data && m.event.data.new_state) {
        const st = m.event.data.new_state;
        const relevant = want ? want.has(st.entity_id) : st.entity_id.startsWith('persistent_notification.');
        if (!relevant) return;
        const item = stateToItem(st);
        if (item) onItems([item]);
      }
    });

    ws.on('close', scheduleReconnect);
    ws.on('error', () => { try { ws.close(); } catch {} });
  }

  function scheduleReconnect() {
    if (closed) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 5000);
  }

  connect();

  return () => {
    closed = true;
    clearTimeout(reconnectTimer);
    if (ws) { try { ws.removeAllListeners(); ws.close(); } catch {} }
  };
}

module.exports = {
  type: 'homeassistant',
  fetchItems,
  subscribe,
  pushItemFromEvent,
  DEFAULT_PUSH_EVENT,
};
