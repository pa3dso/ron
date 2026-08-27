'use strict';

const { ImapFlow } = require('imapflow');
const libmime = require('libmime');
const { cleanText } = require('./clean');

/**
 * IMAP -> ALLEEN het onderwerp van berichten. De body wordt nooit opgehaald.
 * cfg: {
 *   host, port=993, tls=true, user, folder='INBOX',
 *   allowInvalidCert: bool,   // eigen/self-signed certificaat toestaan
 *   allowInsecure: bool,      // login zonder TLS toestaan (server zonder STARTTLS/IMAPS)
 *   filter: 'unseen' | 'sinceHours', sinceHours=24, maxItems
 * }
 * Secret: "<sourceId>.password"
 */
async function fetchItems(source, ctx) {
  const cfg = source.cfg || {};
  if (!cfg.host || !cfg.user) return [];
  const password = ctx.getSecret('password');
  if (!password) throw new Error('geen wachtwoord ingesteld voor deze e-mailbron');

  const port = Number(cfg.port) || 993;
  // 993 = impliciete TLS; 143 = STARTTLS (of plain als allowInsecure). Expliciete cfg.tls wint.
  const secure = cfg.tls != null ? cfg.tls !== false : port === 993;

  const client = new ImapFlow({
    host: cfg.host,
    port,
    secure,
    // Alleen STARTTLS afdwingen als de gebruiker onversleuteld NIET expliciet toestaat.
    requireTLS: !secure && !cfg.allowInsecure,
    tls: {
      servername: cfg.host,
      rejectUnauthorized: !cfg.allowInvalidCert, // homelab-mailservers hebben vaak een eigen cert
    },
    auth: { user: cfg.user, pass: password },
    logger: false,
    socketTimeout: 20000,
    greetingTimeout: 12000,
  });

  const out = [];
  try {
    await client.connect();
  } catch (e) {
    const hint = /greeting|version number|ECONNRESET|EPROTO|starttls/i.test(e.message)
      ? ' — controleer poort/TLS: 993 = TLS aan; 143 = TLS uit; biedt de server geen STARTTLS, zet dan "Onversleuteld toestaan" aan'
      : '';
    throw new Error(e.message + hint);
  }
  try {
    const lock = await client.getMailboxLock(cfg.folder || 'INBOX');
    try {
      let searchQuery;
      if (cfg.filter === 'sinceHours') {
        const since = new Date(Date.now() - (cfg.sinceHours || 24) * 3600 * 1000);
        searchQuery = { since };
      } else {
        searchQuery = { seen: false };
      }

      // Haal per bericht UITSLUITEND envelope (bevat subject + date), geen body.
      const max = source.maxItems || 15;
      const seen = new Set();
      for await (const msg of client.fetch(searchQuery, { envelope: true })) {
        const env = msg.envelope || {};
        let subject = env.subject || '(geen onderwerp)';
        try { subject = libmime.decodeWords(subject); } catch { /* laat staan */ }
        subject = cleanText(subject, { stripHtml: false, maxLen: cfg.maxLen || 200 });
        if (!subject || seen.has(subject)) continue;
        seen.add(subject);
        const ts = env.date ? new Date(env.date).getTime() : Date.now();
        out.push({ text: subject, ts: Number.isFinite(ts) ? ts : Date.now() });
        if (out.length >= max) break;
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }

  // nieuwste eerst
  out.sort((a, b) => b.ts - a.ts);
  return out;
}

module.exports = { type: 'email', fetchItems };
