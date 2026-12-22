// Game Shot – Zuschauer-Anzeige (TV / zweiter Bildschirm). Zeigt nur an, keine Eingabe.
// Bekommt den Spielstand vom Eingabe-Fenster (postMessage, localStorage oder Presentation-API).
import { replay, avg3 } from './x01.js';
import { checkoutRoute, dartLabel } from './checkout.js';
import { TRAININGS, state as tstate, optText, unitOf } from './training.js';
import * as TO from './tourney.js';
import { fitNums, fitBest, FIT } from './fit.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clubImg = (c, cls = '') => c?.logo && /^data:image\//.test(c.logo) ? `<img class="tvlogo ${cls}" src="${c.logo}" alt="">` : '';
const OUT = { double: 'Double Out', single: 'Single Out', master: 'Master Out' };
let last = { id: null, n: 0 }, flashT = null, rotT = null, rotBig = true, rotArgs = null;

export function renderTV(root, data) {
  if (data?.mode !== 'tourney') { clearInterval(rotT); rotT = null; }
  if (!data || data.mode === 'idle') return idle(root);
  if (data.mode === 'x01' && data.game) return x01(root, data);
  if (data.mode === 'training' && data.tg) return training(root, data.tg);
  if (data.mode === 'tourney' && data.T) return tourneyView(root, data.T, data.live || {}, data.tv || 'over');
  idle(root);
}

function idle(root) {
  root.innerHTML = `<div class="tv tvidle"><div class="logo"><span class="ring"></span><span class="t1">Game</span><span class="t2">Shot</span></div>
    <p>Zuschauer-Anzeige bereit</p><p class="muted">Sobald am Eingabe-Gerät ein Spiel oder Training läuft, erscheint es hier.</p></div>`;
}

function flash(root, text, cls) {
  clearTimeout(flashT);
  const f = document.createElement('div'); f.className = 'tvflash ' + (cls || ''); f.textContent = text; document.querySelectorAll('.tvflash').forEach(x => x.remove()); document.body.append(f);
  flashT = setTimeout(() => f.remove(), 2200);
}

function x01(root, { game: g, live, club, size = 1 }) {
  const s = replay(g), cfg = g.cfg, n = cfg.players.length, done = s.winner !== null;
  const fmt = `${cfg.tlabel ? cfg.tlabel + ' · ' : ''}${cfg.start} · ${OUT[cfg.outMode]}${cfg.inMode === 'double' ? ' · Double In' : ''} · ${cfg.sets ? `First to ${cfg.sets} Sätze (à ${cfg.legs} Legs)` : `First to ${cfg.legs} Legs`}`;
  if (done) {
    const w = cfg.players[s.winner].name;
    root.innerHTML = `<div class="tv tvres"><div class="tvhead">${clubImg(club)}${esc(fmt)}</div>
      <div class="tvwin"><div class="cup">🏆</div><div class="muted">Game Shot und das Match für</div><b>${esc(w)}</b></div>
      <table class="tvtab"><thead><tr><th></th>${cfg.players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>
      ${[['Legs', i => s.totalLegs[i]], ['Ø 3 Darts', i => avg3(s.stats[i]).toFixed(1)], ['Höchstes Finish', i => s.stats[i].hi || '–'], ['180er', i => s.stats[i].n180], ['100+', i => s.stats[i].n100 + s.stats[i].n140 + s.stats[i].n180]]
        .map(([l, f]) => `<tr><td>${l}</td>${cfg.players.map((_, i) => `<td>${f(i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  } else {
    const p = s.turn, pend = (live || []).reduce((a, d) => a + d.n * d.m, 0);
    const route = checkoutRoute(s.rem[p] - pend, cfg.outMode, 3 - (live || []).length);
    root.innerHTML = `<div class="tv ${size > 1 ? 'fit' : ''} ${n <= 2 ? 'duo' : ''}" style="--n:${n}"><div class="tvhead">${clubImg(club)}${esc(fmt)}</div>
      <div class="tvplayers">${cfg.players.map((pl, i) => { const st = s.stats[i], act = i === p; return `<div class="tvp ${act ? 'act' : ''}">
        <div class="tvname">${pl.bot ? '🤖 ' : ''}${esc(pl.name)}${s.starter === i ? '<span class="dot"></span>' : ''}</div>
        <div class="tvlegs">${cfg.sets ? `Sätze <b>${s.sets[i]}</b> · ` : ''}Legs <b>${s.legs[i]}</b></div>
        <div class="tvrem ${s.isIn[i] && checkoutRoute(act && pend ? s.rem[i] - pend : s.rem[i], cfg.outMode, 3) ? 'fin' : ''}"><span class="fitn">${act && pend ? s.rem[i] - pend : s.rem[i]}</span></div>
        ${(() => { const r = act && pend ? s.rem[i] - pend : s.rem[i], ro = s.isIn[i] ? checkoutRoute(r, cfg.outMode, act ? 3 - (live || []).length : 3) : null, dn = Math.max(0, Math.min(1, (cfg.start - s.rem[i]) / cfg.start));
          return `<div class="tvfin"><div class="pbar"><i style="width:${(dn * 100).toFixed(1)}%"></i></div><div class="tvco">${ro ? ro.map(d => `<b>${dartLabel(d)}</b>`).join('') : ''}</div></div>`; })()}
        <div class="tvstat"><span>Ø ${avg3(st).toFixed(1)}</span><span>${s.legDarts[i]} Darts</span></div>
        <div class="tvlast">${s.last[i].slice(-3).map(v => `<i class="${v === 'B' ? 'bust' : ''}">${v === 'B' ? 'Überworfen' : v}</i>`).join('')}</div>
      </div>`; }).join('')}</div>
      <div class="tvfoot">${live && live.length ? `<div class="tvlive">${live.map(d => `<i>${dartLabel(d)}</i>`).join('')}</div>` : ''}
        ${route ? `<div class="tvroute"><span class="muted">${esc(cfg.players[p].name)} braucht ${s.rem[p] - pend}:</span> ${route.map(d => `<b>${dartLabel(d)}</b>`).join('')}</div>` : `<div class="tvroute"><span class="muted">${esc(cfg.players[p].name)} ist dran</span></div>`}</div></div>`;
  }
  fitArgs = size > 1 && !done ? { root, k: FIT[size] || 1, digits: String(cfg.start).length } : null; fitRem();
  // neue Aufnahme groß einblenden
  if (last.id === g.id && g.events.length === last.n + 1) {
    const e = g.events.at(-1), prev = replay({ ...g, events: g.events.slice(0, -1) });
    if (prev.legNo !== s.legNo || done) flash(root, 'Game Shot!', 'gs');
    else flash(root, e.bust ? 'Überworfen' : String(e.score), e.score >= 100 ? 'big' : e.bust ? 'bust' : '');
  }
  last = { id: g.id, n: g.events.length };
}

// Rest so groß wie der freie Platz in der Karte erlaubt (mal Stufe). Alles andere bleibt gleich groß.
let fitArgs = null;
function fitRem() {
  if (!fitArgs) return;
  const tv = fitArgs.root.querySelector('.tv.fit');
  if (tv?.classList.contains('duo')) fitBest(tv, '.tvrem', fitArgs.digits, fitArgs.k); else fitNums(fitArgs.root.querySelectorAll('.tvrem'), fitArgs.digits, fitArgs.k);
}
addEventListener('resize', () => fitRem());

function training(root, tg) {
  const t = TRAININGS[tg.kind], s = tstate(tg), [pd, pn] = s.progress;
  let body = '';
  if (s.cricket) {
    const { F, P, turn, scoring } = s.cricket, mk = v => ['', '/', '✕', 'Ⓧ'][Math.min(v, 3)];
    body = `<div class="tvcricket" style="--n:${P.length}">
      <div class="crow chead"><span></span>${P.map((q, i) => `<span class="${i === turn && !s.done ? 'act' : ''}"><b>${esc(q.name)}</b>${scoring ? `<em>${q.pts}</em>` : ''}</span>`).join('')}</div>
      ${F.map(f => `<div class="crow ${P.every(q => q.marks[f] >= 3) ? 'closed' : ''}"><span class="cf">${f === 25 ? 'Bull' : f}</span>${P.map((q, i) => `<span class="cm ${q.marks[f] >= 3 ? 'zu' : ''}">${mk(q.marks[f])}</span>`).join('')}</div>`).join('')}</div>`;
  } else if (s.killer) {
    const { P, turn, L } = s.killer;
    body = `<div class="tvkiller" style="--n:${Math.min(P.length, 4)}">${P.map((q, i) => `<div class="tvkp ${i === turn && !s.done ? 'act' : ''} ${q.lives <= 0 ? 'out' : ''}"><b>D${q.num}</b><span>${esc(q.name)}</span><em>${q.lives > 0 ? (q.killer ? '🔪 ' : '') + '❤️'.repeat(q.lives) + '🤍'.repeat(L - q.lives) : 'raus'}</em></div>`).join('')}</div>
      ${s.note && !s.done ? `<div class="tvinfo center"><b>${esc(s.note)}</b></div>` : ''}`;
  } else {
    body = `<div class="tvtrain">${s.target ? `<div class="tvtarget"><span class="muted">${s.done ? 'Fertig' : 'Ziel'}</span><b>${esc(s.target)}</b>${s.hint ? `<small>${esc(s.hint)}</small>` : ''}</div>` : ''}
      ${s.big != null ? `<div class="tvbig"><b>${s.big}</b><span class="muted">${s.bigLabel}</span></div>` : ''}</div>`;
  }
  const slots = s.slots ? `<div class="tvlive">${s.slots.map(x => `<i class="${x === '✗' ? 'bad' : ''}">${x}</i>`).join('')}</div>` : '';
  root.innerHTML = `<div class="tv"><div class="tvhead">${t.icon} ${t.name}${optText(tg.kind, tg.opts) ? ' · ' + esc(optText(tg.kind, tg.opts)) : ''} <span class="muted">· ${pd} / ${pn}</span></div>
    ${body}
    <div class="tvfoot">${slots}<div class="tvinfo">${s.done ? `<b>${esc(s.winner ? s.winner + ' gewinnt' : unitOf(tg.kind, s.value))}</b> · ` : ''}${s.info.map(([l, v]) => `${esc(l)}: <b>${esc(v)}</b>`).join(' · ')}</div></div></div>`;
}

// ---------- Turnier: Ansicht wählen (Übersicht / alle Boards groß / abwechselnd) ----------
function tourneyView(root, T, lv, mode) {
  rotArgs = { root, T, lv };
  if (mode !== 'rot') { clearInterval(rotT); rotT = null; return mode === 'big' ? tourBig(root, T, lv) : tourney(root, T, lv); }
  if (!rotT) { rotBig = true; rotT = setInterval(() => { rotBig = !rotBig; const a = rotArgs; if (a) (rotBig ? tourBig : tourney)(a.root, a.T, a.lv); }, 20000); }
  return (rotBig ? tourBig : tourney)(root, T, lv);
}
// Alle laufenden Boards groß nebeneinander: pro Board beide Spieler, Legs, Rest groß, Finish-Weg beim Spieler am Zug
function tourBig(root, T, lv) {
  if (TO.champion(T) != null) return tourney(root, T, lv);
  const nm = id => esc(TO.nameOf(T, id)), pr = TO.progress(T), n = T.cfg.boards, out = T.cfg.outMode;
  const live = T.matches.filter(m => m.status === 'live'), next = TO.queue(T);
  const head = `<div class="tvhead">${clubImg(T.cfg.club) || '🏆'} ${T.cfg.club?.name ? esc(T.cfg.club.name) + ' · ' : ''}${esc(T.cfg.name || 'Turnier')} <span class="muted">· ${pr.done} / ${pr.total} Spiele</span></div>`;
  const cols = n <= 4 ? n : Math.ceil(n / 2);
  const boards = Array.from({ length: n }, (_, i) => {
    const b = i + 1, m = live.find(x => x.board === b), L = m && lv[m.id];
    if (!m) return `<div class="tvbb free"><div class="tvbbh"><b>${esc(TO.boardName(T, b))}</b></div><div class="tvbfree">frei</div></div>`;
    const side = (id, k) => {
      const act = L && L.turn === id, rem = L ? L.rem[k] : null, isIn = !L?.in || L.in[k];
      const ro = act && rem != null && isIn ? checkoutRoute(rem, out, 3) : null;
      return `<div class="tvbp ${act ? 'act' : ''}"><div class="tvbpn"><span>${act ? '● ' : ''}${nm(id)}</span><em>${L ? L.legs[k] : ''}</em></div>
        <div class="tvbrem ${ro ? 'fin' : ''}"><span class="fitn">${rem ?? '–'}</span></div><div class="tvbco">${ro ? ro.map(d => `<b>${dartLabel(d)}</b>`).join('') : ''}</div></div>`;
    };
    return `<div class="tvbb"><div class="tvbbh"><b>${esc(TO.boardName(T, b))}</b><span>${esc(TO.matchLabel(T, m))}${L ? '' : ' · läuft'}</span></div>${side(m.a, 0)}${side(m.b, 1)}</div>`;
  }).join('');
  const k = TO.bullKing(T);
  root.innerHTML = `<div class="tv tvboards">${head}<div class="tvbgrid" style="--c:${cols}">${boards}</div>
    <div class="tvbfoot">${next.length ? `<span><small>Als Nächstes</small> ${next.slice(0, 3).map(m => `${nm(m.a)} – ${nm(m.b)}`).join(' · ')}</span>` : '<span></span>'}${k ? `<span>🎯 ${k.names.map(esc).join(' & ')} <span class="muted">(${k.w}×)</span></span>` : ''}</div></div>`;
  fitArgs = null;
  const rems = root.querySelectorAll('.tvbrem'); if (rems.length) fitNums(rems, String(T.cfg.start).length, 1);
}
addEventListener('resize', () => { const r = document.querySelectorAll('.tvboards .tvbrem'); if (r.length && rotArgs) fitNums(r, String(rotArgs.T.cfg.start).length, 1); });

// ---------- Turnier: Boards, Tabelle / Gruppen, Turnierbaum ----------
function tourney(root, T, lv = {}) {
  const pr = TO.progress(T), champ = TO.champion(T), md = T.cfg.mode, nm = id => esc(TO.nameOf(T, id));
  const head = `<div class="tvhead">${clubImg(T.cfg.club) || '🏆'} ${T.cfg.club?.name ? esc(T.cfg.club.name) + ' · ' : ''}${esc(T.cfg.name || 'Turnier')} <span class="muted">· ${pr.done} / ${pr.total} Spiele</span></div>`;
  if (champ != null) {
    root.innerHTML = `<div class="tv tvres">${head}<div class="tvwin">${T.cfg.club?.logo ? `<div>${clubImg(T.cfg.club, 'big')}</div>` : ''}<div class="cup">🏆</div><div class="muted">Turniersieger</div><b>${nm(champ)}</b>${(k => k ? `<div class="tvbk">🎯 Ausbull-König: <b>${k.names.map(esc).join(' & ')}</b> (${k.w}×)</div>` : '')(TO.bullKing(T))}</div></div>`;
    return;
  }
  const live = T.matches.filter(m => m.status === 'live').sort((a, b) => a.board - b.board), next = TO.queue(T).slice(0, 4);
  const left = `<div class="tvt-boards">${live.map(m => `<div class="tvt-b"><small>${esc(TO.boardName(T, m.board))} · ${esc(TO.matchLabel(T, m))}</small><div><b>${nm(m.a)}${lv[m.id] ? ` <em>${lv[m.id].rem[0]}</em>` : ''}</b><i>${lv[m.id] ? `Legs ${lv[m.id].legs[0]} : ${lv[m.id].legs[1]}` : 'gegen'}</i><b>${nm(m.b)}${lv[m.id] ? ` <em>${lv[m.id].rem[1]}</em>` : ''}</b></div></div>`).join('')}
    ${next.length ? `<div class="tvt-next"><small>Als Nächstes</small>${next.map(m => `<div>${nm(m.a)} – ${nm(m.b)}</div>`).join('')}</div>` : ''}
    ${(k => k ? `<div class="tvt-next"><small>🎯 Ausbull-König</small><div>${k.names.map(esc).join(' & ')} <span class="muted">(${k.w}×)</span></div></div>` : '')(TO.bullKing(T))}</div>`;
  const table = (rows, adv) => `<table class="tvt-tab"><thead><tr><th></th><th></th><th>Sp</th><th>Legs</th><th>Pkt</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${adv && i < adv ? 'adv' : ''}"><td>${i + 1}</td><td class="l">${esc(r.p.name)}</td><td>${r.sp}</td><td>${r.lw}:${r.ll}</td><td><b>${r.pts}</b>${r.byH2H ? "<sup>dV</sup>" : ""}</td></tr>`).join('')}</tbody></table>`;
  let right;
  if (md !== 'liga' && T.koSeeds) {
    const R = Math.log2(T.cfg.size), ko = T.matches.filter(TO.isKO);
    right = `<div class="tvt-tree">${Array.from({ length: R }, (_, r) => `<div class="tvt-col"><h3>${TO.koName(T, r)}</h3><div class="tvt-ms">${ko.filter(m => m.kr === r).sort((a, b) => a.slot - b.slot).map(m => { const w = TO.koWinner(m), done = m.status === 'done';
      const line = (id, l) => `<div class="${w != null && w === id && id !== TO.BYE ? 'w' : ''} ${id === TO.BYE ? 'bye' : ''}"><span>${nm(id)}</span><b>${done ? l : ''}</b></div>`;
      return `<div class="tvt-m ${m.status}">${line(m.a, m.legs?.[0])}${line(m.b, m.legs?.[1])}</div>`; }).join('')}</div></div>`).join('')}</div>`;
  } else if (md === 'gruppen') {
    right = `<div class="tvt-groups" style="--g:${Math.min(T.groups.length, 4)}">${T.groups.map((g, i) => `<div><h3>${TO.groupName(i)}</h3>${table(TO.standings(T, g), T.cfg.adv)}</div>`).join('')}</div>`;
  } else right = `<div class="tvt-single">${table(TO.standings(T), md === 'ligako' ? T.cfg.size : 0)}</div>`;
  root.innerHTML = `<div class="tv tvtour">${head}<div class="tvt-main">${left}${right}</div></div>`;
}
