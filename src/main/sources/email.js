'use strict';

const net = require('net');
const { ImapFlow } = require('imapflow');
const libmime = require('libmime');
const { cleanText } = require('./clean');

// Rauwe TCP-check: is de poort bereikbaar en stuurt hij een IMAP-banner?
function probe(host, port, ms = 4000) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let banner = '';
    const done = (result) => { try { sock.destroy(); } catch {} resolve(result); };
    sock.setTimeout(ms);
    sock.on('connect', () => {});
    sock.on('data', (d) => { banner += d.toString('latin1'); if (banner.length > 200) done({ tcp: true, banner: banner.trim() }); });
    sock.on('timeout', () => done({ tcp: true, banner: banner.trim(), noBanner: !banner }));
    sock.on('error', (e) => done({ tcp: false, error: e.message }));
    sock.on('close', () => done({ tcp: true, banner: banner.trim(), noBanner: !banner }));
  });
}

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
  const user = String(cfg.user || '').trim(); // gebruikersnaam heeft nooit spaties
  if (!cfg.host || !user) return [];
  const rawPass = ctx.getSecret('password');
  if (!rawPass) throw new Error('geen wachtwoord ingesteld voor deze e-mailbron');
  // Optioneel spaties/nieuwe regels om het wachtwoord strippen (classic copy/paste-fout).
  const password = cfg.trimPassword ? rawPass.trim() : rawPass;

  const port = Number(cfg.port) || 993;
  // 993 = impliciete TLS; 143 = STARTTLS (of plain als allowInsecure). Expliciete cfg.tls wint.
  const secure = cfg.tls != null ? cfg.tls !== false : port === 993;

  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(cfg.host) || cfg.host.includes(':');
  const tlsOpts = { rejectUnauthorized: !cfg.allowInvalidCert };
  if (!isIp) tlsOpts.servername = cfg.host; // SNI mag geen IP-adres zijn

  const client = new ImapFlow({
    host: cfg.host,
    port,
    secure,
    // Alleen STARTTLS afdwingen als de gebruiker onversleuteld NIET expliciet toestaat.
    requireTLS: !secure && !cfg.allowInsecure,
    tls: tlsOpts,
    auth: { user, pass: password },
    logger: false,
    socketTimeout: 20000,
    greetingTimeout: 12000,
  });

  const wsAround = rawPass !== rawPass.trim();
  console.log(
    `[email ${source.id}] verbinden met ${cfg.host}:${port} ` +
    `(secure=${secure}, allowInsecure=${!!cfg.allowInsecure}) ` +
    `user="${user}" wachtwoord: ${password.length} tekens${wsAround ? ' — LET OP: spaties/regeleinde eromheen!' : ''}`
  );

  // Late socketfouten van imapflow nooit ongevangen laten (zou de app doen crashen).
  client.on('error', () => {});

  const out = [];
  try {
    await client.connect();
  } catch (e) {
    try { client.close(); } catch {}
    if (e.authenticationFailed) {
      throw new Error(
        `inloggen geweigerd (user="${user}", wachtwoord ${password.length} tekens). ` +
        'Werkt Thunderbird wél? Probeer dan: gebruiker als volledig e-mailadres, ' +
        'of zet "Spaties om wachtwoord negeren" aan, of voer het wachtwoord opnieuw in ' +
        '(veld verlaten zodat het opslaat).'
      );
    }
    // Diagnose: kale TCP-check om "netwerk" van "verkeerde TLS-modus" te scheiden.
    const p = await probe(cfg.host, port);
    let diag;
    if (!p.tcp) {
      diag = ` — TCP naar ${cfg.host}:${port} lukt niet (${p.error}); firewall of verkeerde poort.`;
    } else if (p.banner && /^\*\s*OK/i.test(p.banner) && secure) {
      diag = ` — de server stuurt een PLAT-TEXT IMAP-banner op ${port}: zet "Impliciete TLS" UIT en "Onversleuteld toestaan" AAN.`;
    } else if (p.banner && /^\*\s*OK/i.test(p.banner)) {
      diag = ` — de poort reageert wél met een IMAP-banner; controleer gebruiker/wachtwoord en "Onversleuteld toestaan".`;
    } else if (p.banner) {
      diag = ` — onverwachte banner op poort ${port}: "${p.banner.slice(0, 50)}…" (verkeerde poort? IMAP = 143 of 993).`;
    } else {
      diag = ` — TCP verbindt maar geen banner op ${port}; server verwacht wsl. TLS (probeer 993 + "Impliciete TLS" AAN) of verkeerde poort.`;
    }
    throw new Error(e.message + diag);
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
