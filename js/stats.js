// Game Shot – Auswertung über alle gespeicherten Spiele eines Spielers
import { replay, avg3, avgF9 } from './x01.js';
import { dartValue, isFinishDart, onDouble } from './checkout.js';

export const DAY = 864e5;
const dname = rem => rem === 50 ? 'Bull' : 'D' + rem / 2;

// Alle Spielernamen (ohne Dartbots), die häufigsten zuerst
export function playerNames(hist) {
  const c = {};
  for (const g of hist) for (const p of g.cfg.players) if (!p.bot) c[p.name] = (c[p.name] || 0) + 1;
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

export function aggregate(hist, name, since = 0) {
  const T = { games: 0, wins: 0, legs: 0, legsWon: 0, pts: 0, darts: 0, f9pts: 0, f9darts: 0, dd: 0, hits: 0, hi: 0, best: 0, hiVisit: 0, n180: 0, n140: 0, n100: 0, visits: 0 };
  const bands = { '180': 0, '140–179': 0, '100–139': 0, '60–99': 0, '0–59': 0, 'Überworfen': 0 };
  const dbl = {};          // { D16: { att, hit } }
  const games = [];
  for (const g of hist) {
    if (!g.finishedAt || g.finishedAt < since || g.type !== 'x01') continue;
    const i = g.cfg.players.findIndex(p => p.name === name && !p.bot); if (i < 0) continue;
    const st = replay(g), s = st.stats[i];
    T.games++; if (st.winner === i) T.wins++;
    T.legs += st.totalLegs.reduce((a, b) => a + b, 0); T.legsWon += st.totalLegs[i];
    for (const k of ['pts', 'darts', 'f9pts', 'f9darts', 'dd', 'hits', 'n180', 'n140', 'n100']) T[k] += s[k];
    T.hi = Math.max(T.hi, s.hi); if (s.best) T.best = T.best ? Math.min(T.best, s.best) : s.best;
    const dOut = g.cfg.outMode !== 'single';
    for (const v of st.visits) {
      if (v.p !== i) continue;
      const e = v.ev; T.visits++;
      if (!e.bust) T.hiVisit = Math.max(T.hiVisit, e.score);
      bands[e.bust ? 'Überworfen' : e.score === 180 ? '180' : e.score >= 140 ? '140–179' : e.score >= 100 ? '100–139' : e.score >= 60 ? '60–99' : '0–59']++;
      if (!dOut) continue;
      if (Array.isArray(e.d)) {            // Eingabe pro Dart / Dartbot: genau
        let rem = v.before, isIn = v.isIn;
        for (const d of e.d) {
          if (!isIn) { if (d.m === 2) isIn = true; else continue; }
          const t = onDouble(rem) ? dname(rem) : null;
          if (t) (dbl[t] ||= { att: 0, hit: 0 }).att++;
          const nr = rem - dartValue(d);
          if (nr < 0 || nr === 1 || (nr === 0 && !isFinishDart(d, g.cfg.outMode))) break;
          rem = nr; if (rem === 0) { if (t) dbl[t].hit++; break; }
        }
      } else if (e.dd > 0 && onDouble(v.before)) { // Eingabe pro Aufnahme: Doppel des Rests vor der Aufnahme
        const t = dname(v.before); (dbl[t] ||= { att: 0, hit: 0 }).att += e.dd;
        if (!e.bust && e.score === v.before) dbl[t].hit++;
      }
    }
    const opp = g.cfg.players.filter((_, j) => j !== i).map((p, k) => ({ name: p.name, bot: p.bot }));
    games.push({ id: g.id, at: g.finishedAt, avg: avg3(s), f9: avgF9(s), won: st.winner === i, legs: st.totalLegs, me: i, opp, cfg: g.cfg });
  }
  games.sort((a, b) => a.at - b.at);
  return { T, bands, dbl, games };
}
