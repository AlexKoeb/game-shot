// Game Shot – Dartbot. Simuliert echte Würfe auf eine Dartscheibe:
// Der Bot zielt auf ein Feld, der Pfeil streut (Normalverteilung). Die Streuung ergibt sich aus dem gewünschten Schnitt.
import { checkoutRoute, dartValue, isFinishDart } from './checkout.js';

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// Maße einer Turnierscheibe in mm (Abstand vom Mittelpunkt)
const R = { bull: 6.35, outer: 15.9, tIn: 99, tOut: 107, dIn: 162, dOut: 170 };

function aimPoint(t) {
  if (t.n === 25) return [0, 0];
  const a = ORDER.indexOf(t.n) * Math.PI / 10;            // 18° pro Segment, 20 oben
  const r = t.m === 3 ? (R.tIn + R.tOut) / 2 : t.m === 2 ? (R.dIn + R.dOut) / 2 : 134; // Single: großes Feld außen
  return [Math.sin(a) * r, Math.cos(a) * r];
}
function hit(x, y) {
  const r = Math.hypot(x, y);
  if (r < R.bull) return { n: 25, m: 2 };
  if (r < R.outer) return { n: 25, m: 1 };
  if (r >= R.dOut) return { n: 0, m: 1 };
  let a = Math.atan2(x, y); if (a < 0) a += 2 * Math.PI;
  const n = ORDER[Math.round(a / (Math.PI / 10)) % 20];
  return { n, m: r >= R.dIn ? 2 : r >= R.tIn && r < R.tOut ? 3 : 1 };
}
let spare = null;
function gauss(rnd) {
  if (spare != null) { const s = spare; spare = null; return s; }
  let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd();
  const k = Math.sqrt(-2 * Math.log(u)); spare = k * Math.sin(2 * Math.PI * v); return k * Math.cos(2 * Math.PI * v);
}
export function throwAt(t, sigma, rnd = Math.random) {
  const [x, y] = aimPoint(t);
  return hit(x + gauss(rnd) * sigma, y + gauss(rnd) * sigma);
}

// Welche Reste sind gut? (Doppel, die sich oft halbieren lassen, zuerst)
const LEAVE = { 32: 100, 40: 96, 16: 94, 24: 90, 36: 88, 20: 86, 8: 84, 12: 80, 28: 78, 4: 74, 18: 70, 10: 68, 30: 66, 34: 64, 26: 62, 38: 60, 22: 58, 14: 56, 6: 54, 2: 50, 50: 48 };
const ALL = [{ n: 25, m: 1 }, { n: 25, m: 2 }];
for (let n = 1; n <= 20; n++) ALL.push({ n, m: 1 }, { n, m: 3 });

// Ziel für den nächsten Dart
export function chooseTarget(rem, dartsLeft, cfg, isIn) {
  if (!isIn) return { n: 20, m: 2 };                       // Double In
  const route = checkoutRoute(rem, cfg.outMode, dartsLeft);
  if (route) return route[0];
  const single = cfg.outMode === 'single';
  const bad = l => l < 0 || (!single && l === 1);
  if (rem > 100) return { n: 20, m: 3 };                    // Punkte machen
  // Stellen: Rest auf ein gutes Doppel bringen (Single bevorzugt, weil sicherer)
  let best = null, bs = -1;
  for (const t of ALL) {
    const l = rem - dartValue(t); if (bad(l) || l === 0) continue;
    let sc = single ? (l <= 60 ? 60 : 10) : (LEAVE[l] ?? (checkoutRoute(l, cfg.outMode, 2) ? 40 : l <= 60 ? 20 : 5));
    if (t.m === 1) sc += 3; if (t.n === 25) sc -= 6;
    if (sc > bs) { bs = sc; best = t; }
  }
  return best || { n: 20, m: 1 };
}

// Eine Aufnahme (bis zu 3 Darts) – liefert die geworfenen Darts
export function botVisit(rem, cfg, isIn, sigma, rnd = Math.random) {
  const darts = [];
  for (let i = 0; i < 3; i++) {
    const t = chooseTarget(rem, 3 - i, cfg, isIn);
    const d = throwAt(t, sigma, rnd); darts.push(d);
    if (!isIn) { if (d.m === 2) isIn = true; else continue; }
    const nr = rem - dartValue(d);
    if (nr < 0 || (cfg.outMode !== 'single' && nr === 1) || (nr === 0 && !isFinishDart(d, cfg.outMode))) break; // überworfen
    rem = nr; if (rem === 0) break;
  }
  return darts;
}

// Streuung (mm) für einen gewünschten 3-Dart-Schnitt – vorab durch Simulation von 501 Double Out ermittelt
const CAL = [[120, 4.5], [110, 5.3], [100, 6.4], [90, 7.7], [80, 9.2], [70, 11], [60, 13.3], [50, 16.2], [40, 20.6], [30, 28], [25, 34.5], [20, 42.5]];
export function sigmaFor(avg) {
  if (avg >= CAL[0][0]) return CAL[0][1];
  for (let i = 1; i < CAL.length; i++) {
    const [a1, s1] = CAL[i - 1], [a2, s2] = CAL[i];
    if (avg >= a2) return s2 + (s1 - s2) * (avg - a2) / (a1 - a2);
  }
  return CAL[CAL.length - 1][1];
}
export const BOT_LEVELS = [25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110];
