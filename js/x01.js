// X01-Spiellogik. Der Spielstand wird immer aus der Liste der Aufnahmen neu berechnet
// (dadurch sind Rückgängig, Speichern und Fortsetzen einfach und fehlerfrei).
import { dartValue, isFinishDart, onDouble, canFinish } from './checkout.js';

// cfg: { start, inMode: 'straight'|'double', outMode: 'double'|'single'|'master',
//        legs (First to), sets (First to, 0 = ohne Sätze), players: [{ name }] }
// Aufnahme (Event): { score, darts, dd, bust }  – dd = Darts aufs Doppel (oder null)

export function newGame(cfg) {
  return { id: Date.now().toString(36), type: 'x01', cfg, events: [], startedAt: Date.now(), finishedAt: null };
}

const emptyStats = () => ({ pts: 0, darts: 0, f9pts: 0, f9darts: 0, dd: 0, ddKnown: 0, hits: 0, hi: 0, n180: 0, n140: 0, n100: 0, best: 0, legDarts: [] });

export function replay(game) {
  const { cfg } = game, n = cfg.players.length;
  const st = {
    n, rem: Array(n).fill(cfg.start), isIn: Array(n).fill(cfg.inMode !== 'double'),
    legs: Array(n).fill(0), sets: Array(n).fill(0), totalLegs: Array(n).fill(0),
    legNo: 0, turn: 0, starter: 0, last: Array.from({ length: n }, () => []),
    legVisits: Array(n).fill(0), legDarts: Array(n).fill(0),
    stats: Array.from({ length: n }, emptyStats), winner: null, legWinner: null, legJustEnded: false,
    visits: [],   // für die Statistik: { p, before, isIn, ev }
  };
  const startLeg = () => {
    st.rem = Array(n).fill(cfg.start); st.isIn = Array(n).fill(cfg.inMode !== 'double');
    st.last = Array.from({ length: n }, () => []); st.legVisits = Array(n).fill(0); st.legDarts = Array(n).fill(0);
    st.starter = st.legNo % n; st.turn = st.starter;
  };
  for (const e of game.events) {
    if (st.winner !== null) break;
    st.legJustEnded = false;
    const p = st.turn, s = st.stats[p], vi = st.legVisits[p]++;
    st.visits.push({ p, before: st.rem[p], isIn: st.isIn[p], ev: e });
    s.darts += e.darts; st.legDarts[p] += e.darts;
    if (e.dd != null) { s.dd += e.dd; s.ddKnown++; }
    let score = e.bust ? 0 : e.score;
    if (!e.bust && cfg.inMode === 'double' && !st.isIn[p] && score > 0) st.isIn[p] = true;
    if (vi < 3) { s.f9pts += score; s.f9darts += e.darts; }
    st.last[p].push(e.bust ? 'B' : score); if (st.last[p].length > 5) st.last[p].shift();
    if (!e.bust) {
      s.pts += score; st.rem[p] -= score;
      if (score === 180) s.n180++; else if (score >= 140) s.n140++; else if (score >= 100) s.n100++;
    }
    if (st.rem[p] === 0) {
      s.hits++; s.hi = Math.max(s.hi, score); s.legDarts.push(st.legDarts[p]);
      s.best = s.best ? Math.min(s.best, st.legDarts[p]) : st.legDarts[p];
      st.legs[p]++; st.totalLegs[p]++; st.legWinner = p; st.legJustEnded = true;
      if (cfg.sets > 0) {
        if (st.legs[p] >= cfg.legs) { st.sets[p]++; st.legs = Array(n).fill(0); if (st.sets[p] >= cfg.sets) { st.winner = p; break; } }
      } else if (st.legs[p] >= cfg.legs) { st.winner = p; break; }
      st.legNo++; startLeg();
      continue;
    }
    st.turn = (p + 1) % n;
  }
  return st;
}

// Bewertet eine Aufnahme (Summe) für den Spieler am Zug: Bust? Finish?
export function evalVisit(st, cfg, score) {
  // Double In bei Eingabe pro Aufnahme: Punkte > 0 heißt „Doppel getroffen, Spieler ist drin“.
  const p = st.turn, rem = st.rem[p];
  const newRem = rem - score;
  if (newRem < 0) return { bust: true };
  if (cfg.outMode !== 'single' && newRem === 1) return { bust: true };
  if (newRem === 0) {
    if (!canFinish(rem, cfg.outMode) || score !== rem) return { bust: true };
    return { bust: false, finish: true, newRem: 0 };
  }
  return { bust: false, finish: false, newRem };
}

// Bewertet einzelne Darts genau (Eingabe pro Dart).
// Liefert { score, darts, dd, bust, finish, done } – done = Aufnahme ist beendet.
export function evalDarts(st, cfg, darts) {
  const p = st.turn;
  let rem = st.rem[p], isIn = st.isIn[p], score = 0, dd = 0;
  for (let i = 0; i < darts.length; i++) {
    const d = darts[i];
    if (!isIn) { if (d.m === 2) isIn = true; else continue; }
    if (cfg.outMode !== 'single' && onDouble(rem)) dd++;
    const v = dartValue(d), nr = rem - v;
    if (nr < 0 || (cfg.outMode !== 'single' && nr === 1) || (nr === 0 && !isFinishDart(d, cfg.outMode)))
      return { score: 0, darts: i + 1, dd, bust: true, finish: false, done: true };
    rem = nr; score += v;
    if (rem === 0) return { score, darts: i + 1, dd, bust: false, finish: true, done: true };
  }
  return { score, darts: darts.length, dd, bust: false, finish: false, done: darts.length >= 3 };
}

// Kennzahlen für die Anzeige
export const avg3 = s => s.darts ? (s.pts / s.darts) * 3 : 0;
export const avgF9 = s => s.f9darts ? (s.f9pts / s.f9darts) * 3 : 0;
export const checkoutRate = s => s.dd ? (s.hits / s.dd) * 100 : null;
