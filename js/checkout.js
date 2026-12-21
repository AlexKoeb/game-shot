// Checkout-Wege und Hilfsfunktionen rund ums Finish.
// Ein Dart ist {n, m}: n = Feld (1–20, 25 = Bull, 0 = daneben), m = Faktor (1, 2, 3).

export const dartValue = d => d.n * d.m;
export const dartLabel = d => !d.n ? '0' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;

// Mit drei Darts nicht werfbare Summen
export const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

const SINGLES = [...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 1 })), { n: 25, m: 1 }];
const DOUBLES = [...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 2 })), { n: 25, m: 2 }];
const TRIPLES = Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 3 }));

// Bevorzugte Doppel (wie Profis sie mögen) – bestimmt die Reihenfolge der Vorschläge
const DOUBLE_PREF = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1, 25];
const FINISH_DARTS = {
  double: DOUBLE_PREF.map(n => ({ n, m: 2 })),
  single: [...DOUBLE_PREF.map(n => ({ n, m: 2 })), ...TRIPLES, ...SINGLES],
  master: [...DOUBLE_PREF.map(n => ({ n, m: 2 })), ...TRIPLES],
};
// Setup-Darts: zuerst Triple 20/19, dann große Singles, dann Rest
const SETUP = [...TRIPLES, { n: 25, m: 2 }, { n: 25, m: 1 }, ...SINGLES.filter(d => d.n !== 25), ...DOUBLES.filter(d => d.n !== 25)];

// Wie gern nimmt man ein Doppel zum Auschecken? (D16 lässt sich am öftesten halbieren)
const DRANK = [16, 20, 8, 18, 12, 10, 4, 14, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1, 25];
// „Kosten“ eines Wurfs: je kleiner, desto lieber. Stellwürfe: T20/T19 und große Singles sind leicht, Doppel als Stellwurf schlecht.
function setupCost(d) {
  if (d.n === 25) return 4;
  if (d.m === 3) return d.n === 20 ? 0 : d.n === 19 ? 1 : d.n === 18 ? 1.5 : 3;
  if (d.m === 2) return 6;
  return 1;
}
function finishCost(d, out) {
  if (d.m === 2) return DRANK.indexOf(d.n) * 0.5;
  if (d.m === 3) return out === 'master' ? 2 : 3;   // Master Out / Single Out
  return 0.5;                                        // Single Out
}
const cache = new Map();
// Bester Checkout-Weg für den Rest (oder null). maxDarts = verbleibende Darts in der Aufnahme.
// Es werden alle Wege mit möglichst wenigen Darts verglichen und der „menschlichste“ genommen.
export function checkoutRoute(rem, out = 'double', maxDarts = 3) {
  const key = `${rem}|${out}|${maxDarts}`;
  if (cache.has(key)) return cache.get(key);
  let res = null, best = Infinity;
  const fin = FINISH_DARTS[out] || FINISH_DARTS.double;
  const take = (route, cost) => { if (cost < best) { best = cost; res = route; } };
  if (rem > 0 && rem <= 180) {
    for (const f of fin) if (dartValue(f) === rem) take([f], finishCost(f, out));
    if (!res && maxDarts >= 2)
      for (const f of fin) { const r = rem - dartValue(f); if (r > 0) for (const a of SETUP) if (dartValue(a) === r) take([a, f], setupCost(a) + finishCost(f, out)); }
    if (!res && maxDarts >= 3)
      for (const f of fin) { const r = rem - dartValue(f); if (r > 1) for (const a of SETUP) { const r2 = r - dartValue(a); if (r2 > 0) for (const b of SETUP) if (dartValue(b) === r2) take([a, b, f], setupCost(a) * 1.1 + setupCost(b) + finishCost(f, out)); } }
  }
  cache.set(key, res);
  return res;
}

// Ist der Rest mit dieser Out-Regel überhaupt finishbar (mit höchstens 3 Darts)?
export const canFinish = (rem, out = 'double') => out === 'single' ? rem > 0 && rem <= 180 && !IMPOSSIBLE.has(rem) : !!checkoutRoute(rem, out, 3);

// Mindestzahl Darts für ein Finish
export function minDartsToFinish(rem, out = 'double') {
  for (let k = 1; k <= 3; k++) if (checkoutRoute(rem, out, k)) return k;
  return 99;
}

// Ist mit einem Dart ein Doppel-Finish möglich (für „Darts aufs Doppel“)?
export const onDouble = rem => rem === 50 || (rem >= 2 && rem <= 40 && rem % 2 === 0);

// Ist der letzte Dart ein gültiger Finish-Dart?
export function isFinishDart(d, out = 'double') {
  if (out === 'single') return true;
  if (out === 'master') return d.m >= 2;
  return d.m === 2;
}
