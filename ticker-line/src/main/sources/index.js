'use strict';

const rss = require('./rss');
const homeassistant = require('./homeassistant');
const email = require('./email');
const textfile = require('./textfile');
const webscrape = require('./webscrape');

const REGISTRY = { rss, homeassistant, email, textfile, webscrape };

function getSource(type) {
  return REGISTRY[type] || null;
}

/** Metadata voor de instellingen-UI: welke velden heeft elk brontype. */
const SCHEMAS = {
  rss: {
    label: 'RSS / Atom',
    fields: [
      { key: 'url', label: 'Feed-URL', type: 'text', required: true },
      { key: 'fields', label: 'Toon', type: 'select', options: ['title', 'title+summary'], default: 'title' },
      { key: 'stripHtml', label: 'HTML verwijderen', type: 'bool', default: true },
    ],
  },
  homeassistant: {
    label: 'Home Assistant',
    fields: [
      { key: 'baseUrl', label: 'Basis-URL (https://ha:8123)', type: 'text', required: true },
      { key: 'mode', label: 'Modus', type: 'select', options: ['notifications', 'push', 'entities'], default: 'notifications' },
      { key: 'entities', label: 'Entiteiten (komma-gescheiden)', type: 'csv', when: { mode: 'entities' } },
      { key: 'pushEvent', label: 'HA custom-event (push)', type: 'text', default: 'tickerline_notify', when: { mode: 'push' } },
      { key: 'token', label: 'Long-lived token', type: 'secret', secretName: 'token', required: true },
    ],
  },
  email: {
    label: 'E-mail (alleen onderwerp)',
    fields: [
      { key: 'host', label: 'IMAP-server', type: 'text', default: 'mail.pa3dso.nl', required: true },
      { key: 'port', label: 'Poort (993 = TLS, 143 = STARTTLS)', type: 'number', default: 993 },
      { key: 'tls', label: 'Impliciete TLS (poort 993)', type: 'bool', default: true },
      { key: 'allowInvalidCert', label: 'Certificaat niet verifiëren', type: 'bool', default: false },
      { key: 'allowInsecure', label: 'Onversleuteld toestaan (server zonder STARTTLS)', type: 'bool', default: false },
      { key: 'user', label: 'Gebruiker (evt. volledig e-mailadres)', type: 'text', required: true },
      { key: 'password', label: 'Wachtwoord', type: 'secret', secretName: 'password', required: true },
      { key: 'trimPassword', label: 'Spaties om wachtwoord negeren', type: 'bool', default: false },
      { key: 'folder', label: 'Map', type: 'text', default: 'INBOX' },
      { key: 'filter', label: 'Welke berichten', type: 'select', options: ['recent', 'unseen', 'sinceHours'], default: 'recent' },
      { key: 'sinceHours', label: 'Uren terug', type: 'number', default: 24, when: { filter: 'sinceHours' } },
    ],
  },
  textfile: {
    label: 'Tekstbestand',
    fields: [
      { key: 'path', label: 'Pad naar .txt', type: 'text', required: true },
      { key: 'splitMode', label: 'Splitsen', type: 'select', options: ['lines', 'whole'], default: 'lines' },
    ],
  },
  webscrape: {
    label: 'Web-element (F12-picker)',
    fields: [
      { key: 'url', label: 'Pagina-URL', type: 'text', required: true },
      { key: 'renderJs', label: 'JavaScript uitvoeren', type: 'bool', default: false },
      { key: 'selectors', label: 'Geselecteerde elementen', type: 'picker' },
      { key: 'joinMultiple', label: 'Meerdere treffers', type: 'select', options: ['items', 'join'], default: 'items' },
    ],
  },
};

module.exports = { getSource, REGISTRY, SCHEMAS };
