'use strict';

/**
 * Compacte generator voor een uniek CSS-selectorpad naar een element.
 * Vergelijkbaar met "Copy selector" in de browser-DevTools.
 * Draait in de renderer (heeft `document` nodig).
 */

function cssEscape(s) {
  if (typeof window !== 'undefined' && window.CSS && CSS.escape) return CSS.escape(s);
  return String(s).replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
}

function nthOfType(el) {
  let i = 1;
  let sib = el;
  while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) i++;
  return i;
}

const UNSTABLE = /^(is-|has-|js-)|(active|hover|focus|focused|selected|open|current|ng-|css-[a-z0-9]+$)/i;

function simplePart(el) {
  const tag = el.tagName.toLowerCase();
  const classes = Array.from(el.classList)
    .filter((c) => /^[a-zA-Z_-][\w-]*$/.test(c) && !UNSTABLE.test(c))
    .slice(0, 2);
  let part = tag;
  if (classes.length) part += '.' + classes.map(cssEscape).join('.');
  const parent = el.parentElement;
  if (parent) {
    const sameType = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
    if (sameType.length > 1) part += `:nth-of-type(${nthOfType(el)})`;
  }
  return part;
}

function isUnique(sel) {
  try {
    return document.querySelectorAll(sel).length === 1;
  } catch (_e) {
    return false;
  }
}

function finder(el) {
  if (!el || el.nodeType !== 1) return null;

  if (el.id) {
    const s = '#' + cssEscape(el.id);
    if (isUnique(s)) return s;
  }

  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && node !== document.documentElement) {
    if (node.id) {
      parts.unshift('#' + cssEscape(node.id));
      const withId = parts.join(' > ');
      if (isUnique(withId)) return withId;
      break;
    }
    parts.unshift(simplePart(node));
    const candidate = parts.join(' > ');
    if (isUnique(candidate)) return candidate;
    node = node.parentElement;
  }
  return parts.join(' > ');
}

module.exports = { finder, cssEscape };
