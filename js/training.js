// Game Shot – Trainingsspiele. Wie bei X01 wird der Stand immer aus der Liste der Eingaben neu berechnet.
import { checkoutRoute, dartLabel } from './checkout.js';

const T21 = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];
// gleichbleibend „zufällig“ (aus einer Startzahl), damit Rückgängig und Fortsetzen dieselbe Reihenfolge ergeben
function shuffle(a, seed) { let x = seed >>> 0 || 1; const r = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const fmt = (n, m = 1) => n === 25 ? (m === 2 ? 'Bull' : m === 3 ? 'Bull' : '25') : (m === 2 ? 'D' : m === 3 ? 'T' : '') + n;

// Jede Übung: name, desc, rules, options, input (Art der Eingabe), better ('high'|'low'), unit, run(opts, events) → Stand
export const TRAININGS = {
  atc: {
    name: 'Around the Clock', icon: '🕐', desc: '1 bis 20 und Bull der Reihe nach treffen.',
    rules: 'Triff die Felder von 1 bis 20 und zum Schluss das Bull, immer der Reihe nach. Erst wenn das aktuelle Feld getroffen ist, geht es weiter. Ziel: so wenige Darts wie möglich.',
    options: [{ key: 'mode', label: 'Was zählt als Treffer?', vals: [['any', 'Jedes Segment'], ['double', 'Nur Doppel'], ['triple', 'Nur Triple']] }],
    input: 'hitmiss', better: 'low', unit: 'Darts',
    run(o, ev) {
      const m = o.mode === 'double' ? 2 : o.mode === 'triple' ? 3 : 1;
      let i = 0, darts = 0, hits = 0, visit = [];
      for (const e of ev) { if (visit.length === 3) visit = []; darts++; visit.push(e.hit); if (e.hit) { hits++; i++; } if (i >= 21) break; }
      const done = i >= 21, t = T21[Math.min(i, 20)];
      return {
        done, target: done ? '✔' : t === 25 ? (m === 2 ? 'Bull' : 'Bull (25/50)') : fmt(t, m), progress: [i, 21], slots: (visit.length === 3 && !done ? [] : visit).map(h => h ? '✓' : '✗'),
        info: [['Darts', darts], ['Trefferquote', darts ? Math.round(hits / darts * 100) + ' %' : '–']],
        value: darts, summary: `${darts} Darts · ${darts ? Math.round(21 / darts * 100) : 0} % Trefferquote`,
      };
    },
  },
  bobs27: {
    name: "Bob's 27", icon: '🎯', desc: 'Doppel-Training: D1 bis Bull, Punkte sammeln.',
    rules: 'Du startest mit 27 Punkten und wirfst je 3 Darts auf D1, D2 … D20 und Bull. Jeder Treffer bringt den Wert des Doppels (D7 = 14). Triffst du in einer Runde gar nicht, wird der Wert einmal abgezogen. Fällst du unter 0, ist das Spiel vorbei. Höchstmöglich: 1437.',
    options: [],
    input: 'count', better: 'high', unit: 'Punkte',
    run(o, ev) {
      let r = 0, score = 27; const log = [];
      for (const e of ev) { const v = T21[r] === 25 ? 50 : T21[r] * 2; const d = e.hits ? e.hits * v : -v; score += d; log.push(d); r++; if (score < 0 || r >= 21) break; }
      const out = score < 0, done = out || r >= 21;
      return {
        done, target: done ? (out ? '✗' : '✔') : fmt(T21[r], 2), progress: [r, 21], countLabel: done ? '' : `Treffer auf ${fmt(T21[r], 2)} (je ${T21[r] === 25 ? 50 : T21[r] * 2})`,
        big: score, bigLabel: 'Punkte', info: [['Letzte Runde', log.length ? (log.at(-1) > 0 ? '+' : '') + log.at(-1) : '–']],
        value: score, summary: out ? `Ausgeschieden bei ${fmt(T21[r - 1], 2)} (${score})` : `${score} Punkte`,
      };
    },
  },
  shanghai: {
    name: 'Shanghai', icon: '🀄', desc: 'Single, Double, Triple auf die Rundenzahl.',
    rules: 'In Runde 1 zählt nur die 1, in Runde 2 nur die 2 und so weiter. Punkte = Wert × Single/Double/Triple. Triffst du in einer Runde Single, Double und Triple, ist das ein „Shanghai“ – sofort gewonnen!',
    options: [{ key: 'rounds', label: 'Runden', vals: [[7, '1 bis 7'], [10, '1 bis 10'], [20, '1 bis 20']] }],
    input: 'sdt', better: 'high', unit: 'Punkte',
    run(o, ev) {
      const R = o.rounds || 7; let r = 0, pts = 0, visit = [], sh = false;
      for (const e of ev) {
        if (visit.length === 3) visit = [];
        visit.push({ m: e.m, n: r + 1 }); pts += (r + 1) * e.m;
        if (visit.length === 3) { r++; if ([1, 2, 3].every(m => visit.some(v => v.m === m))) { sh = true; break; } if (r >= R) break; }
      }
      const done = sh || r >= R;
      return {
        done, target: done ? (sh ? 'Shanghai!' : '✔') : String(Math.min(r + 1, R)), progress: [r, R], n: Math.min(r + 1, R),
        slots: (visit.length === 3 && !done ? [] : visit).map(v => v.m ? ['', 'S', 'D', 'T'][v.m] + v.n : '✗'),
        big: pts, bigLabel: 'Punkte', info: [['Runde', `${Math.min(r + 1, R)} von ${R}`]],
        value: pts, summary: sh ? `Shanghai in Runde ${r}! (${pts} Punkte)` : `${pts} Punkte`, shanghai: sh,
      };
    },
  },
  ladder: {
    name: 'Checkout-Leiter', icon: '🪜', desc: '9 Darts zum Auschecken – wie hoch kommst du?',
    rules: 'Du hast 9 Darts (3 Aufnahmen), um die Zahl mit einem Doppel auszuchecken. Geschafft: die nächste Zahl ist eins höher. Nicht geschafft: eins runter (nie unter die Startzahl). Ziel: möglichst hoch kommen.',
    options: [{ key: 'start', label: 'Startzahl', vals: [[121, '121'], [81, '81'], [61, '61']] }, { key: 'tries', label: 'Versuche', vals: [[10, '10'], [20, '20']] }],
    input: 'ladder', better: 'high', unit: 'höchste Zahl',
    run(o, ev) {
      const S = o.start || 121, N = o.tries || 10; let t = S, ok = 0, best = 0;
      for (const e of ev) { if (e.darts) { ok++; best = Math.max(best, t); t++; } else t = Math.max(S, t - 1); }
      const done = ev.length >= N, route = checkoutRoute(t, 'double', 3);
      return {
        done, target: done ? '✔' : String(t), progress: [ev.length, N], hint: done ? '' : route ? 'Weg: ' + route.map(dartLabel).join(' · ') : 'mit 3 Darts nicht möglich – erst stellen',
        info: [['Geschafft', `${ok} von ${ev.length}`], ['Höchste gecheckt', best || '–']],
        value: best || S - 1, summary: `${ok} von ${N} gecheckt · höchste: ${best || '–'}`,
      };
    },
  },
  doubles: {
    name: 'Doppel-Runde', icon: '🔁', desc: 'Je 3 Darts auf jedes Doppel – deine Doppelquote.',
    rules: 'Du wirfst auf jedes Doppel genau 3 Darts und tippst danach an, wie oft du getroffen hast. Am Ende siehst du deine Trefferquote und welche Doppel gut oder schlecht liefen.',
    options: [{ key: 'set', label: 'Welche Doppel?', vals: [['all', 'Alle (D1–D20, Bull)'], ['top', 'Die wichtigsten 10']] }, { key: 'order', label: 'Reihenfolge', vals: [['seq', 'Der Reihe nach'], ['rnd', 'Zufällig']] }],
    input: 'count', better: 'high', unit: '%',
    run(o, ev) {
      let list = o.set === 'top' ? [20, 16, 8, 18, 12, 10, 4, 14, 6, 2] : T21.slice();
      if (o.order === 'rnd') list = shuffle(list, o.seed || 1);
      let hits = 0; const per = [];
      for (const e of ev.slice(0, list.length)) { hits += e.hits; per.push([list[per.length], e.hits]); }
      const r = per.length, done = r >= list.length, darts = r * 3, q = darts ? Math.round(hits / darts * 100) : 0;
      const bad = per.filter(x => x[1] === 0).map(x => fmt(x[0], 2));
      return {
        done, target: done ? '✔' : fmt(list[r], 2), progress: [r, list.length], countLabel: done ? '' : `Treffer auf ${fmt(list[r], 2)}`,
        big: q + ' %', bigLabel: 'Trefferquote', info: [['Treffer', `${hits} von ${darts}`], ['Doppel', `${Math.min(r + 1, list.length)} von ${list.length}`]],
        value: q, summary: `${q} % (${hits} von ${darts})${done && bad.length ? ' · ohne Treffer: ' + bad.slice(0, 6).join(', ') + (bad.length > 6 ? ' …' : '') : ''}`,
      };
    },
  },
  halveit: {
    name: 'Halve-It', icon: '✂️', desc: 'Triff das Ziel – sonst werden deine Punkte halbiert.',
    rules: 'Neun Runden mit je 3 Darts: 15, 16, ein beliebiges Doppel, 17, 18, ein beliebiges Triple, 19, 20 und Bull. Du startest mit 40 Punkten. Was du auf das Ziel triffst, wird addiert. Triffst du in einer Runde gar nicht, werden deine Punkte halbiert (abgerundet).',
    options: [],
    input: 'halveit', better: 'high', unit: 'Punkte',
    run(o, ev) {
      const R = [15, 16, 'D', 17, 18, 'T', 19, 20, 25];
      let r = 0, score = 40, visit = [], last = null, pts = 0;
      for (const e of ev) {
        if (r >= R.length) break;
        const t = R[r];
        if (typeof t === 'string') pts = e.pts;
        else { visit.push(e.m); if (visit.length < 3) continue; pts = visit.reduce((a, m) => a + t * m, 0); }
        last = pts > 0 ? `+${pts}` : `halbiert (${score} → ${Math.floor(score / 2)})`;
        score = pts > 0 ? score + pts : Math.floor(score / 2); visit = []; r++;
      }
      const done = r >= R.length, t = R[Math.min(r, R.length - 1)];
      const label = t === 'D' ? 'beliebiges Doppel' : t === 'T' ? 'beliebiges Triple' : t === 25 ? 'Bull' : String(t);
      return {
        done, target: done ? '✔' : t === 'D' ? 'Doppel' : t === 'T' ? 'Triple' : t === 25 ? 'Bull' : String(t), progress: [r, R.length],
        hint: done ? '' : `Runde ${r + 1} von 9 · ${label}`, big: score, bigLabel: 'Punkte', n: typeof t === 'number' ? t : null,
        mode: typeof t === 'string' ? 'points' : 'sdt',
        check: typeof t === 'string' ? (v => t === 'D' ? (v % 2 || v > 150 ? 'Mit 3 Doppeln sind nur gerade Zahlen bis 150 möglich.' : '') : (v % 3 || v > 180 ? 'Mit 3 Triples sind nur durch 3 teilbare Zahlen bis 180 möglich.' : '')) : null,
        pointsLabel: t === 'D' ? 'Punkte auf Doppel in dieser Runde (0 = keins getroffen)' : 'Punkte auf Triple in dieser Runde (0 = keins getroffen)',
        slots: typeof t === 'number' ? visit.map(m => m ? (t === 25 ? (m === 2 ? 'Bull' : '25') : ['', 'S', 'D', 'T'][m] + t) : '✗') : null,
        info: [['Letzte Runde', last || '–']],
        value: score, summary: `${score} Punkte`,
      };
    },
  },
  cricket: {
    name: 'Cricket', icon: '🏏', desc: '15 bis 20 und Bull schließen – allein oder gegeneinander.',
    rules: 'Gespielt wird auf 15, 16, 17, 18, 19, 20 und Bull. Ein Feld ist „zu“, wenn du es dreimal getroffen hast (Single = 1, Double = 2, Triple = 3; Bull außen 1, innen 2). Mit Punkten: Triffst du ein Feld, das du schon zu hast, der Gegner aber noch nicht, gibt es Punkte. Gewonnen hat, wer alle Felder zu hat und mindestens so viele Punkte wie die anderen. Allein: alle Felder so schnell wie möglich schließen. Gemessen wird in Marks pro Runde (MPR).',
    options: [{ key: 'n', label: 'Spieler', vals: [[1, 'Allein'], [2, '2'], [3, '3'], [4, '4']] }, { key: 'pts', label: 'Wertung (ab 2 Spielern)', vals: [['on', 'Mit Punkten'], ['off', 'Ohne Punkte']] }],
    names: true, input: 'cricket', better: 'high', unit: 'MPR',
    run(o, ev) {
      const n = o.n || 1, F = [20, 19, 18, 17, 16, 15, 25], scoring = n > 1 && o.pts !== 'off';
      const names = Array.from({ length: n }, (_, i) => (o.names?.[i] || '').trim() || (n === 1 ? 'Du' : `Spieler ${i + 1}`));
      const P = names.map(name => ({ name, marks: Object.fromEntries(F.map(f => [f, 0])), pts: 0, hits: 0, darts: 0 }));
      let p = 0, d = 0, win = null, visit = [];
      for (const e of ev) {
        if (win !== null) break;
        if (d === 0) visit = [];
        const pl = P[p]; pl.darts++; d++; visit.push(e);
        if (e.f) {
          const add = e.f === 25 ? Math.min(e.m, 2) : e.m; pl.hits += add;
          const use = Math.min(add, 3 - pl.marks[e.f]); pl.marks[e.f] += use;
          if (scoring && add > use && P.some((q, j) => j !== p && q.marks[e.f] < 3)) pl.pts += (add - use) * e.f;
        }
        if (F.every(f => pl.marks[f] >= 3) && (!scoring || P.every((q, j) => j === p || pl.pts >= q.pts))) { win = p; break; }
        if (d === 3) { d = 0; p = (p + 1) % n; }
      }
      const done = win !== null, me = P[done ? win : p];
      const mpr = q => q.darts ? +(q.hits / q.darts * 3).toFixed(2) : 0;
      return {
        done, progress: [F.filter(f => me.marks[f] >= 3).length, 7], cricket: { F, P, turn: done ? win : p, scoring }, dartNo: d,
        slots: (d === 0 && !done ? [] : visit).map(e => e.f ? (e.f === 25 ? (e.m >= 2 ? 'Bull' : '25') : ['', 'S', 'D', 'T'][e.m] + e.f) : '✗'),
        info: P.map(q => [q.name, `MPR ${mpr(q).toFixed(2)}`]),
        value: mpr(P[0]), winner: done ? P[win].name : null,
        summary: n === 1 ? `Alles zu nach ${P[0].darts} Darts · MPR ${mpr(P[0]).toFixed(2)}` : `${P[win]?.name} gewinnt${scoring ? ` (${P.map(q => q.pts).join(' : ')})` : ''} · MPR ${P.map(q => mpr(q).toFixed(2)).join(' / ')}`,
      };
    },
  },
  catch40: {
    name: 'Catch 40', icon: '🧤', desc: 'Checkouts 61 bis 100 – je 6 Darts, Punkte fürs schnelle Auschecken.',
    rules: 'Du spielst die Checkouts von 61 bis 100 der Reihe nach, für jede Zahl hast du 6 Darts (2 Aufnahmen). Ausgecheckt mit 2 Darts = 3 Punkte, mit 3 Darts = 2 Punkte, mit 4 bis 6 Darts = 1 Punkt, nicht geschafft = 0. Höchstens 120 Punkte (bei 61–80: 60).',
    options: [{ key: 'range', label: 'Zahlen', vals: [['full', '61 – 100 (40 Zahlen)'], ['half', '61 – 80 (20 Zahlen)']] }],
    input: 'catch', better: 'high', unit: 'Punkte',
    run(o, ev) {
      const N = o.range === 'half' ? 20 : 40, list = Array.from({ length: N }, (_, i) => 61 + i);
      let pts = 0, ok = 0, three = 0; const log = [];
      for (const e of ev.slice(0, N)) { pts += e.pts; if (e.pts) ok++; if (e.pts === 3) three++; log.push(e.pts); }
      const r = log.length, done = r >= N, t = list[Math.min(r, N - 1)];
      const route = !done && checkoutRoute(t, 'double', 3);
      return {
        done, target: done ? '✔' : String(t), progress: [r, N], hint: done ? '' : route ? 'Weg: ' + route.map(dartLabel).join(' · ') : '',
        twoOk: !done && !!checkoutRoute(t, 'double', 2),
        big: pts, bigLabel: `von ${N * 3} Punkten`,
        info: [['Gecheckt', `${ok} von ${r}`], ['Mit 2 Darts', three], ['Zahl', `${Math.min(r + 1, N)} von ${N}`]],
        value: pts, summary: `${pts} von ${N * 3} Punkten · ${ok} von ${N} gecheckt${three ? ` · ${three}× mit 2 Darts` : ''}`,
      };
    },
  },
  killer: {
    name: 'Killer', icon: '🔪', desc: 'Partyspiel für 2–8: Werde Killer und nimm den anderen die Leben.',
    rules: 'Jeder bekommt per Zufall eine Zahl. Zuerst musst du das Doppel deiner eigenen Zahl treffen – dann bist du „Killer“. Als Killer kostet jeder Treffer auf das Doppel eines anderen diesem ein Leben. Triffst du als Killer dein eigenes Doppel, verlierst du selbst ein Leben. Wer keine Leben mehr hat, ist raus. Wer übrig bleibt, gewinnt. Pro Runde 3 Darts.',
    options: [{ key: 'n', label: 'Spieler', vals: [[2, '2 Spieler'], [3, '3 Spieler'], [4, '4 Spieler'], [5, '5 Spieler'], [6, '6 Spieler'], [8, '8 Spieler']] }, { key: 'lives', label: 'Leben', vals: [[3, '3 Leben'], [5, '5 Leben']] }],
    names: true, input: 'killer', better: 'high', unit: 'Leben',
    run(o, ev) {
      const n = o.n || 2, L = o.lives || 3, nums = shuffle(Array.from({ length: 20 }, (_, i) => i + 1), o.seed || 1).slice(0, n);
      const P = nums.map((num, i) => ({ name: (o.names?.[i] || '').trim() || `Spieler ${i + 1}`, num, lives: L, killer: false, kills: 0 }));
      const alive = () => P.filter(q => q.lives > 0);
      let p = 0, d = 0, visit = [], win = null, last = '';
      const next = () => { d = 0; do { p = (p + 1) % n; } while (P[p].lives <= 0); };
      for (const e of ev) {
        if (win !== null) break;
        if (d === 0) visit = [];
        const me = P[p]; d++; visit.push(e.t);
        if (e.t >= 0) {
          const tq = P[e.t];
          if (e.t === p) { if (!me.killer) { me.killer = true; last = `${me.name} ist Killer!`; } else { me.lives--; last = `${me.name} trifft sich selbst – ein Leben weg`; } }
          else if (me.killer && tq.lives > 0) { tq.lives--; me.kills++; last = tq.lives ? `${tq.name} verliert ein Leben` : `${tq.name} ist raus!`; }
          else last = me.killer ? '' : `Erst D${me.num} treffen, dann zählt es`;
        } else last = '';
        if (alive().length <= 1) { win = alive()[0] ? P.indexOf(alive()[0]) : p; break; }
        if (me.lives <= 0 || d === 3) next();
      }
      const done = win !== null, cur = P[done ? win : p];
      const dl = t => t < 0 ? '✗' : `D${P[t].num}`;
      return {
        done, progress: [n - alive().length, n - 1], killer: { P, turn: done ? win : p, L }, dartNo: d,
        target: done ? '✔' : cur.killer ? 'Killer!' : `D${cur.num}`, hint: done ? '' : cur.killer ? `${cur.name}: Doppel der anderen treffen` : `${cur.name}: erst das eigene Doppel treffen`,
        slots: (d === 0 && !done ? [] : visit).map(dl),
        info: [['Am Zug', cur.name]], note: last,
        value: done ? P[win].lives : 0, winner: done ? P[win].name : null,
        summary: done ? `${P[win].name} gewinnt mit ${P[win].lives} Leben übrig` : '',
      };
    },
  },
  scoring: {
    name: 'Scoring-Training', icon: '💯', desc: 'Nur Punkte: Schnitt über 10, 20 oder 33 Aufnahmen.',
    rules: 'Wirf auf die T20 (oder dein Lieblings-Scoring-Feld) und gib nach jeder Aufnahme die Punkte ein. Am Ende siehst du deinen Schnitt. 33 Aufnahmen sind fast genau 100 Darts.',
    options: [{ key: 'visits', label: 'Aufnahmen', vals: [[10, '10'], [20, '20'], [33, '33 (≈ 100 Darts)']] }],
    input: 'score', better: 'high', unit: 'Ø',
    run(o, ev) {
      const N = o.visits || 10, sum = ev.reduce((a, e) => a + e.score, 0), avg = ev.length ? sum / ev.length : 0;
      const c = f => ev.filter(e => f(e.score)).length;
      return {
        done: ev.length >= N, target: ev.length >= N ? '✔' : '', progress: [ev.length, N], big: avg.toFixed(1), bigLabel: 'Ø 3 Darts',
        info: [['Aufnahme', `${Math.min(ev.length + 1, N)} von ${N}`], ['100+', c(s => s >= 100)], ['140+', c(s => s >= 140)], ['180', c(s => s === 180)]],
        last: ev.slice(-5).map(e => e.score),
        value: +avg.toFixed(1), summary: `Ø ${avg.toFixed(1)} · 100+: ${c(s => s >= 100)} · 140+: ${c(s => s >= 140)} · 180: ${c(s => s === 180)}`,
      };
    },
  },
};

export const optKey = (kind, opts) => kind + ':' + (TRAININGS[kind].options.map(o => opts[o.key]).join('/'));
export const unitOf = (kind, v) => { const u = TRAININGS[kind].unit; return u === 'Ø' ? `Ø ${v}` : u === '%' ? `${v} %` : u === 'MPR' ? `MPR ${(+v).toFixed(2)}` : `${v} ${u}`; };
export const optText = (kind, opts) => TRAININGS[kind].options.map(o => (o.vals.find(v => v[0] === opts[o.key]) || [])[1]).filter(Boolean).join(' · ');
export const defaults = kind => Object.fromEntries(TRAININGS[kind].options.map(o => [o.key, o.vals[0][0]]));
export const state = tg => TRAININGS[tg.kind].run(tg.opts, tg.events);
export const isBetter = (kind, a, b) => b == null || (TRAININGS[kind].better === 'low' ? a < b : a > b);
