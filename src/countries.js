'use strict';
// [ISO code, name, dial code] for every country the registration form offers.
const raw = require('./countries.json');
const list = raw.map(([iso, name, dial]) => ({ iso, name, dial }));

// when several countries share one dial code (+1, +44, +7 ...) the main one is used if only digits are known
const MAIN = ['US', 'GB', 'RU'];

const byIso = (iso) => list.find((c) => c.iso === String(iso || '').toUpperCase()) || null;

/** Country whose dial code is the longest prefix of these digits (e.g. 1242... is the Bahamas, 1... is the US/Canada). */
function byNumber(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  let best = null;
  for (const c of list) {
    if (!d.startsWith(c.dial)) continue;
    const longer = best && c.dial.length > best.dial.length;
    const sameButMain = best && c.dial.length === best.dial.length && MAIN.includes(c.iso) && !MAIN.includes(best.iso);
    if (!best || longer || sameButMain) best = c;
  }
  return best;
}

module.exports = { list, raw, byIso, byNumber };
