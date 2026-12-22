// Game Shot – Turnier-Logik (aus der Turnier-App vom Mad House Mehring übernommen und aufgeräumt).
// Vier Modi: Jeder gegen jeden, Liga + K.-o., Gruppen + K.-o., K.-o.-System. Freilose, Boards, Warteschlange.
// Reine Logik ohne Oberfläche: alle Funktionen bekommen das Turnier T.

export const MODES = {
  liga: { name: 'Jeder gegen jeden', help: 'Alle spielen gegeneinander. Wer am Ende die meisten Siege hat, gewinnt.' },
  ligako: { name: 'Liga + K.-o.', help: 'Erst jeder gegen jeden, dann spielen die Besten im K.-o.-System den Sieger aus.' },
  gruppen: { name: 'Gruppen + K.-o.', help: 'Gruppen mit jeder gegen jeden, die Besten jeder Gruppe kommen in die K.-o.-Runde. Gut für viele Spieler.' },
  ko: { name: 'K.-o.-System', help: 'Wer verliert, ist raus. Schnell, auch mit vielen Spielern. Fehlende Plätze werden Freilose.' },
};
export const BYE = -1;

const pow2 = n => { let s = 1; while (s < n) s *= 2; return s; };
const pow2floor = n => { let s = 1; while (s * 2 <= n) s *= 2; return s; };
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function shuffle(arr, rand) { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

// Rundenplan „jeder gegen jeden“ (Kreis-Methode), Heimrecht wechselt
export function roundRobin(ids) {
  const a = ids.slice(); if (a.length % 2) a.push(null);
  const n = a.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) { const x = a[i], y = a[n - 1 - i]; if (x !== null && y !== null) pairs.push(r % 2 && i === 0 ? [y, x] : [x, y]); }
    rounds.push(pairs); a.splice(1, 0, a.pop());
  }
  return rounds;
}
export function seedOrder(size) { let o = [1]; while (o.length < size) { const n = o.length * 2; o = o.flatMap(s => [s, n + 1 - s]); } return o; }

// Größe der K.-o.-Runde für die Einrichtung (auch zur Anzeige vorab)
export function koSize(cfg, nPlayers) {
  if (cfg.mode === 'liga') return 0;
  if (cfg.mode === 'ko') return Math.max(2, pow2(nPlayers));
  if (cfg.mode === 'gruppen') return Math.max(2, pow2(cfg.groups * cfg.adv));
  return Math.max(2, Math.min(cfg.koN, pow2floor(nPlayers)));
}
// Prüft die Einrichtung, gibt eine Fehlermeldung oder '' zurück
export function checkSetup(cfg, n) {
  if (n < 2) return 'Mindestens 2 Spieler eintragen.';
  if (cfg.mode === 'gruppen') {
    if (cfg.groups < 2) return 'Mindestens 2 Gruppen.';
    if (n < cfg.groups * 2) return `Für ${cfg.groups} Gruppen braucht es mindestens ${cfg.groups * 2} Spieler.`;
    if (cfg.adv >= Math.floor(n / cfg.groups)) return `Pro Gruppe kommen ${cfg.adv} weiter – dafür sind die Gruppen zu klein.`;
  }
  if (cfg.mode === 'ligako' && n < 3) return 'Für Liga + K.-o. braucht es mindestens 3 Spieler.';
  return '';
}

// cfg: { name, mode, start, inMode, outMode, firstTo, finalTo, rueck, groups, adv, koN, boards, boardNames }
// players: [{ name, bot? }]
export function createTourney(cfg, players, seed = Date.now()) {
  const rand = rng(seed);
  const P = players.map((p, i) => ({ id: i, name: p.name, ...(p.bot ? { bot: p.bot } : {}) }));
  const ids = P.map(p => p.id), md = cfg.mode, matches = []; let id = 0;
  const mk = o => matches.push({ id: id++, status: 'open', a: null, b: null, legs: null, stats: null, board: null, first: null, ...o });
  let groups = null;
  if (md === 'gruppen') {
    groups = Array.from({ length: cfg.groups }, () => []);
    shuffle(ids, rand).forEach((pid, i) => groups[i % cfg.groups].push(pid));
    const per = groups.map(g => { let r = roundRobin(g); if (cfg.rueck) r = r.concat(r.map(x => x.map(([a, b]) => [b, a]))); return r; });
    const RR = Math.max(...per.map(r => r.length));
    for (let ri = 0; ri < RR; ri++) per.forEach((rs, gi) => (rs[ri] || []).forEach(([a, b]) => mk({ phase: 'liga', group: gi, round: ri + 1, a, b })));
  } else if (md !== 'ko') {
    let rounds = roundRobin(shuffle(ids, rand));
    if (cfg.rueck) rounds = rounds.concat(rounds.map(r => r.map(([x, y]) => [y, x])));
    rounds.forEach((r, ri) => r.forEach(([a, b]) => mk({ phase: 'liga', round: ri + 1, a, b })));
  }
  const size = koSize(cfg, P.length);
  for (let r = 0; r < Math.log2(size || 1); r++) for (let i = 0; i < size / 2 ** (r + 1); i++) mk({ phase: 'ko', kr: r, slot: i });
  const T = {
    id: 'T' + Date.now().toString(36), createdAt: Date.now(), finishedAt: null,
    cfg: { ...cfg, size }, players: P, groups, matches, koSeeds: md === 'ko' ? shuffle(ids, rand) : null,
  };
  update(T);
  return T;
}

export const P = (T, id) => T.players.find(p => p.id === id);
export const M = (T, id) => T.matches.find(m => m.id === id);
export const nameOf = (T, id) => id === BYE ? 'Freilos' : id == null ? 'offen' : P(T, id)?.name ?? '?';
export const isKO = m => m.phase === 'ko';
export const playable = m => m.a != null && m.b != null && m.a >= 0 && m.b >= 0;
export const isFinal = (T, m) => !!m && isKO(m) && m.kr === Math.log2(T.cfg.size) - 1;
export const ftOf = (T, m) => (isFinal(T, m) && T.cfg.finalTo) || T.cfg.firstTo;
export const groupName = i => `Gruppe ${String.fromCharCode(65 + i)}`;
export const boardName = (T, b) => ((T.cfg.boardNames || [])[b - 1] || '').trim() || `Board ${b}`;
export function koName(T, r) {
  const left = Math.log2(T.cfg.size) - r;
  return left === 1 ? 'Finale' : left === 2 ? 'Halbfinale' : left === 3 ? 'Viertelfinale' : left === 4 ? 'Achtelfinale' : `K.-o.-Runde ${r + 1}`;
}
export const matchLabel = (T, m) => isKO(m) ? koName(T, m.kr) : m.group != null ? `${groupName(m.group)} · Runde ${m.round}` : `Runde ${m.round}`;

export function koWinner(m) {
  if (!m || m.a == null || m.b == null) return null;
  if (m.a === BYE) return m.b; if (m.b === BYE) return m.a;
  if (m.status !== 'done') return null;
  return m.legs[0] > m.legs[1] ? m.a : m.b;
}

// Tabelle: 2 Punkte pro Sieg, dann direkter Vergleich, Leg-Differenz, gewonnene Legs, Schnitt
export function standings(T, ids) {
  const t = (ids ? ids.map(i => P(T, i)) : T.players).map(p => ({ p, sp: 0, s: 0, n: 0, lw: 0, ll: 0, pts: 0, sc: 0, darts: 0, n180: 0, hi: 0 }));
  const row = id => t.find(x => x.p.id === id);
  for (const m of T.matches) {
    if (m.status !== 'done' || !playable(m)) continue;
    const A = row(m.a), B = row(m.b); if (!A || !B) continue;
    const [la, lb] = m.legs;
    if (T.cfg.mode === 'ko' || !isKO(m)) {
      A.sp++; B.sp++; A.lw += la; A.ll += lb; B.lw += lb; B.ll += la;
      if (la > lb) { A.s++; B.n++; A.pts += 2; } else { B.s++; A.n++; B.pts += 2; }
    }
    if (m.stats) [[A, 0], [B, 1]].forEach(([X, i]) => { X.sc += m.stats.pts[i]; X.darts += m.stats.darts[i]; X.n180 += m.stats.n180[i]; X.hi = Math.max(X.hi, m.stats.hi[i]); });
  }
  const avg = x => x.darts ? x.sc / x.darts * 3 : 0;
  t.forEach(x => x.avg = avg(x));
  // Reihenfolge: Punkte → direkter Vergleich (nur Spiele der Punktgleichen untereinander) → Leg-Differenz → Legs → Schnitt
  const rest = (x, y) => (y.lw - y.ll) - (x.lw - x.ll) || y.lw - x.lw || y.avg - x.avg;
  t.sort((x, y) => y.pts - x.pts || rest(x, y));
  const out = [];
  for (let i = 0; i < t.length;) {
    let j = i; while (j < t.length && t[j].pts === t[i].pts) j++;
    const tie = t.slice(i, j);
    if (tie.length > 1) {
      const ids = new Set(tie.map(x => x.p.id)), h = new Map(tie.map(x => [x.p.id, { pts: 0, ld: 0 }]));
      for (const m of T.matches) {
        if (m.status !== 'done' || !playable(m) || !ids.has(m.a) || !ids.has(m.b)) continue;
        if (!(T.cfg.mode === 'ko' || !isKO(m))) continue;
        const [la, lb] = m.legs, A = h.get(m.a), B = h.get(m.b);
        A.ld += la - lb; B.ld += lb - la; if (la > lb) A.pts += 2; else B.pts += 2;
      }
      tie.forEach(x => { const v = h.get(x.p.id); x.h2h = v.pts; x.h2hld = v.ld; });
      tie.sort((x, y) => y.h2h - x.h2h || y.h2hld - x.h2hld || rest(x, y));
      // merken, ob der direkte Vergleich entschieden hat (für den Hinweis in der Tabelle)
      for (let k = 1; k < tie.length; k++) if (tie[k].h2h !== tie[k - 1].h2h || tie[k].h2hld !== tie[k - 1].h2hld) { tie[k].byH2H = true; tie[k - 1].byH2H = true; }
    }
    out.push(...tie); i = j;
  }
  return out;
}

// Ausbull-Wertung: m.first = wer das Ausbullen gewonnen hat. Zählt bei laufenden und fertigen Spielen, nicht bei Bot gegen Bot.
export function bullTable(T) {
  const t = T.players.map(p => ({ p, w: 0, n: 0 }));
  for (const m of T.matches) {
    if (m.first == null || !playable(m) || (m.status !== 'done' && m.status !== 'live')) continue;
    const A = t.find(x => x.p.id === m.a), B = t.find(x => x.p.id === m.b); if (!A || !B || (A.p.bot && B.p.bot)) continue;
    A.n++; B.n++; (m.first === m.a ? A : B).w++;
  }
  t.sort((x, y) => y.w - x.w || (y.n ? y.w / y.n : 0) - (x.n ? x.w / x.n : 0) || x.p.name.localeCompare(y.p.name));
  return t;
}
export function bullKing(T) {
  const t = bullTable(T); if (!t.length || !t[0].w) return null;
  return { names: t.filter(x => x.w === t[0].w).map(x => x.p.name), w: t[0].w };
}

function koSeeds(T) {
  if (T.koSeeds) return T.koSeeds;
  const md = T.cfg.mode;
  if (md !== 'ligako' && md !== 'gruppen') return null;
  if (!T.matches.filter(m => !isKO(m)).every(m => m.status === 'done')) return null;
  if (md === 'ligako') return standings(T).slice(0, T.cfg.size).map(x => x.p.id);
  // Gruppen: erst alle Gruppensieger, dann alle Zweiten … So trifft der Erste aus A nicht gleich auf den Zweiten aus A.
  const tabs = T.groups.map(g => standings(T, g)), seeds = [];
  for (let L = 0; L < T.cfg.adv; L++) tabs.forEach(t => { if (t[L]) seeds.push(t[L].p.id); });
  return seeds;
}

// Nach jeder Änderung: K.-o.-Baum füllen, Boards belegen, Ende prüfen
export function update(T) {
  if (T.cfg.mode !== 'liga') {
    const ko = T.matches.filter(isKO);
    // Setzliste festhalten, sobald sie feststeht (nach der Vorrunde)
    if (!T.koSeeds) { const s = koSeeds(T); if (s) T.koSeeds = s; }
    // Setzliste wieder lösen, wenn ein Vorrundenspiel nachträglich geöffnet wurde
    if (T.koSeeds && T.cfg.mode !== 'ko' && !T.matches.filter(m => !isKO(m)).every(m => m.status === 'done') && !ko.some(m => m.status !== 'open' && playable(m))) T.koSeeds = null;
    const size = T.cfg.size, R = Math.log2(size), seeds = T.koSeeds, order = seedOrder(size);
    const get = (r, i) => ko.find(m => m.kr === r && m.slot === i);
    for (let r = 0; r < R; r++) for (let i = 0; i < size / 2 ** (r + 1); i++) {
      const m = get(r, i); let a, b;
      if (r === 0) {
        const sa = order[2 * i], sb = order[2 * i + 1];
        a = seeds ? (sa <= seeds.length ? seeds[sa - 1] : BYE) : null;
        b = seeds ? (sb <= seeds.length ? seeds[sb - 1] : BYE) : null;
      } else { a = koWinner(get(r - 1, 2 * i)); b = koWinner(get(r - 1, 2 * i + 1)); }
      if (m.a !== a || m.b !== b) Object.assign(m, { a, b, status: 'open', first: null, legs: null, stats: null, board: null, gameId: null });
    }
  }
  autoAssign(T);
  const w = champion(T);
  T.finishedAt = w != null ? (T.finishedAt || Date.now()) : null;
  return T;
}

// Warteschlange: nach Runde, K.-o. danach; verschobene Spiele innerhalb der Runde hinten
const qRound = m => isKO(m) ? 1000 + m.kr : (m.round || 0);
export const queue = T => T.matches.filter(m => m.status === 'open' && playable(m)).sort((x, y) => qRound(x) - qRound(y) || (x.defer || 0) - (y.defer || 0) || x.id - y.id);
function autoAssign(T) {
  const busy = new Set(), used = new Set();
  T.matches.forEach(m => { if (m.status === 'live') { busy.add(m.a); busy.add(m.b); if (m.board) used.add(m.board); } });
  for (let b = 1; b <= T.cfg.boards; b++) {
    if (used.has(b)) continue;
    const c = queue(T).find(m => !busy.has(m.a) && !busy.has(m.b));
    if (!c) break;
    c.board = b; c.status = 'live'; busy.add(c.a); busy.add(c.b);
  }
}
// „Später spielen“: Spiel vom Board nehmen und in der Runde nach hinten
export function deferMatch(T, m) {
  if (!isKO(m)) {
    const same = T.matches.filter(x => !isKO(x) && x.group === m.group && x.id !== m.id);
    const maxR = Math.max(m.round, ...same.map(x => x.round));
    const open = same.filter(x => x.status !== 'done').map(x => x.round);
    m.round = Math.min(maxR, Math.max(m.round, open.length ? Math.min(...open) : m.round) + 1);
  }
  Object.assign(m, { status: 'open', board: null, first: null, defer: Date.now() });
  // dieses Spiel nicht sofort wieder aufs Board holen
  const others = queue(T).filter(x => x.id !== m.id);
  if (others.length) { m.status = 'wait'; autoAssign(T); m.status = 'open'; } else autoAssign(T);
}
export function setResult(T, m, legs, stats = null, extra = {}) {
  Object.assign(m, { status: 'done', legs, stats, ...extra });
  return update(T);
}
export function reopen(T, m) {
  Object.assign(m, { status: 'open', legs: null, stats: null, board: null, first: null, gameId: null });
  return update(T);
}
export function setBoards(T, n) {
  T.cfg.boards = Math.max(1, Math.min(16, n));
  T.matches.forEach(m => { if (m.status === 'live' && m.board > T.cfg.boards) { m.status = 'open'; m.board = null; } });
  return update(T);
}

export function champion(T) {
  if (T.cfg.mode === 'liga') {
    if (!T.matches.length || !T.matches.every(m => m.status === 'done')) return null;
    return standings(T)[0].p.id;
  }
  const fin = T.matches.find(m => isFinal(T, m));
  return fin ? koWinner(fin) : null;
}
export function progress(T) {
  const total = T.matches.filter(m => m.a !== BYE && m.b !== BYE).length;
  return { done: T.matches.filter(m => m.status === 'done' && playable(m)).length, total };
}

// ---------- Zeitschätzung ----------
// perGame = Minuten für ein Spiel „First to 2, 501“; wird auf die eigene Einstellung umgerechnet.
// Simuliert die Verteilung auf die Boards (niemand spielt zweimal gleichzeitig), plus Pause pro Board.
function expLegs(k) { let e = 0, c = 1; for (let j = 0; j < k; j++) { if (j) c = c * (k - 1 + j) / j; e += (k + j) * 2 * c * 0.5 ** (k + j); } return e; }
const START_F = { 301: .65, 501: 1, 701: 1.4 };
export function estimate(cfg, n, perGame, pause) {
  const { boards: B, mode: md, rueck, firstTo, start, groups: G, adv } = cfg, finalTo = cfg.finalTo || firstTo;
  const dur = ft => perGame * (START_F[start] || 1) * expLegs(ft) / expLegs(2) * (cfg.inMode === 'double' ? 1.1 : 1);
  let t = 0, liga = 0, ko = 0, ligaGames = 0, koGames = 0;
  if (md !== 'ko') {
    let list = [];
    if (md === 'gruppen') {
      const gs = Array.from({ length: G }, () => []); for (let i = 0; i < n; i++) gs[i % G].push(i);
      const per = gs.map(g => { const r = roundRobin(g); return rueck ? r.concat(r) : r; });
      const RR = Math.max(...per.map(r => r.length));
      for (let ri = 0; ri < RR; ri++) per.forEach(rs => (rs[ri] || []).forEach(x => list.push(x)));
    } else {
      let rounds = roundRobin(Array.from({ length: n }, (_, i) => i)); if (rueck) rounds = rounds.concat(rounds);
      list = rounds.flat();
    }
    const d = dur(firstTo), bf = Array(B).fill(0), pf = Array(n).fill(0);
    ligaGames = list.length; let end = 0;
    while (list.length) {
      let bi = 0; for (let i = 1; i < B; i++) if (bf[i] < bf[bi]) bi = i;
      let T = bf[bi], k = list.findIndex(([a, b]) => Math.max(pf[a], pf[b]) <= T);
      if (k < 0) { T = Math.min(...list.map(([a, b]) => Math.max(pf[a], pf[b]))); k = list.findIndex(([a, b]) => Math.max(pf[a], pf[b]) <= T); }
      const [a, b] = list.splice(k, 1)[0];
      end = Math.max(end, T + d); bf[bi] = pf[a] = pf[b] = T + d + pause;
    }
    liga = t = end;
  }
  if (md !== 'liga') {
    const q = md === 'ko' ? n : md === 'gruppen' ? G * adv : Math.min(cfg.koN, pow2floor(n));
    const size = Math.max(2, pow2(q)), R = Math.log2(size);
    if (t) t += pause;
    for (let r = 0; r < R; r++) {
      const c = r === 0 ? q - size / 2 : size / 2 ** (r + 1);
      if (!c) continue;
      const waves = Math.ceil(c / B), d = dur(r === R - 1 ? finalTo : firstTo);
      ko += waves * d + (waves - 1) * pause + (r < R - 1 ? pause : 0); koGames += c;
    }
    t += ko;
  }
  return { total: t, liga, ko, ligaGames, koGames, par: Math.min(B, Math.floor(n / 2)) };
}
export const fmtDur = m => { m = Math.round(m / 5) * 5; const h = Math.floor(m / 60), r = m % 60; return h ? `${h}:${String(r).padStart(2, '0')} Std.` : `${r} Min.`; };
export const fmtClock = (hhmm, add) => { const [h, mi] = hhmm.split(':').map(Number); const x = Math.round((h * 60 + mi + add) / 5) * 5; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
