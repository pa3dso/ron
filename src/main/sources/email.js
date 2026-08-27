'use strict';

const { ImapFlow } = require('imapflow');
const libmime = require('libmime');
const { cleanText } = require('./clean');

/**
 * IMAP -> ALLEEN het onderwerp van berichten. De body wordt nooit opgehaald.
 * cfg: {
 *   host, port=993, tls=true, user, folder='INBOX',
 *   filter: 'unseen' | 'sinceHours', sinceHours=24, maxItems
 * }
 * Secret: "<sourceId>.password"
 */
async function fetchItems(source, ctx) {
  const cfg = source.cfg || {};
  if (!cfg.host || !cfg.user) return [];
  const password = ctx.getSecret('password');
  if (!password) throw new Error('geen wachtwoord ingesteld voor deze e-mailbron');

  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port || 993,
    secure: cfg.tls !== false,
    auth: { user: cfg.user, pass: password },
    logger: false,
    socketTimeout: 20000,
  });

  const out = [];
  await client.connect();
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
