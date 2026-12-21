// Game Shot – Zuschauer-Anzeige (TV / zweiter Bildschirm). Zeigt nur an, keine Eingabe.
// Bekommt den Spielstand vom Eingabe-Fenster (postMessage, localStorage oder Presentation-API).
import { replay, avg3 } from './x01.js';
import { checkoutRoute, dartLabel } from './checkout.js';
import { TRAININGS, state as tstate, optText, unitOf } from './training.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OUT = { double: 'Double Out', single: 'Single Out', master: 'Master Out' };
let last = { id: null, n: 0 }, flashT = null;

export function renderTV(root, data) {
  if (!data || data.mode === 'idle') return idle(root);
  if (data.mode === 'x01' && data.game) return x01(root, data);
  if (data.mode === 'training' && data.tg) return training(root, data.tg);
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

function x01(root, { game: g, live }) {
  const s = replay(g), cfg = g.cfg, n = cfg.players.length, done = s.winner !== null;
  const fmt = `${cfg.start} · ${OUT[cfg.outMode]}${cfg.inMode === 'double' ? ' · Double In' : ''} · ${cfg.sets ? `First to ${cfg.sets} Sätze (à ${cfg.legs} Legs)` : `First to ${cfg.legs} Legs`}`;
  if (done) {
    const w = cfg.players[s.winner].name;
    root.innerHTML = `<div class="tv tvres"><div class="tvhead">${esc(fmt)}</div>
      <div class="tvwin"><div class="cup">🏆</div><div class="muted">Game Shot und das Match für</div><b>${esc(w)}</b></div>
      <table class="tvtab"><thead><tr><th></th>${cfg.players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>
      ${[['Legs', i => s.totalLegs[i]], ['Ø 3 Darts', i => avg3(s.stats[i]).toFixed(1)], ['Höchstes Finish', i => s.stats[i].hi || '–'], ['180er', i => s.stats[i].n180], ['100+', i => s.stats[i].n100 + s.stats[i].n140 + s.stats[i].n180]]
        .map(([l, f]) => `<tr><td>${l}</td>${cfg.players.map((_, i) => `<td>${f(i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  } else {
    const p = s.turn, pend = (live || []).reduce((a, d) => a + d.n * d.m, 0);
    const route = checkoutRoute(s.rem[p] - pend, cfg.outMode, 3 - (live || []).length);
    root.innerHTML = `<div class="tv" style="--n:${n}"><div class="tvhead">${esc(fmt)}</div>
      <div class="tvplayers">${cfg.players.map((pl, i) => { const st = s.stats[i], act = i === p; return `<div class="tvp ${act ? 'act' : ''}">
        <div class="tvname">${pl.bot ? '🤖 ' : ''}${esc(pl.name)}${s.starter === i ? '<span class="dot"></span>' : ''}</div>
        <div class="tvlegs">${cfg.sets ? `Sätze <b>${s.sets[i]}</b> · ` : ''}Legs <b>${s.legs[i]}</b></div>
        <div class="tvrem">${act && pend ? s.rem[i] - pend : s.rem[i]}</div>
        <div class="tvstat"><span>Ø ${avg3(st).toFixed(1)}</span><span>${s.legDarts[i]} Darts</span></div>
        <div class="tvlast">${s.last[i].slice(-3).map(v => `<i class="${v === 'B' ? 'bust' : ''}">${v === 'B' ? 'Bust' : v}</i>`).join('')}</div>
      </div>`; }).join('')}</div>
      <div class="tvfoot">${live && live.length ? `<div class="tvlive">${live.map(d => `<i>${dartLabel(d)}</i>`).join('')}</div>` : ''}
        ${route ? `<div class="tvroute"><span class="muted">${esc(cfg.players[p].name)} braucht ${s.rem[p] - pend}:</span> ${route.map(d => `<b>${dartLabel(d)}</b>`).join('')}</div>` : `<div class="tvroute"><span class="muted">${esc(cfg.players[p].name)} ist dran</span></div>`}</div></div>`;
  }
  // neue Aufnahme groß einblenden
  if (last.id === g.id && g.events.length === last.n + 1) {
    const e = g.events.at(-1), prev = replay({ ...g, events: g.events.slice(0, -1) });
    if (prev.legNo !== s.legNo || done) flash(root, 'Game Shot!', 'gs');
    else flash(root, e.bust ? 'Bust' : String(e.score), e.score >= 100 ? 'big' : e.bust ? 'bust' : '');
  }
  last = { id: g.id, n: g.events.length };
}

function training(root, tg) {
  const t = TRAININGS[tg.kind], s = tstate(tg), [pd, pn] = s.progress;
  let body = '';
  if (s.cricket) {
    const { F, P, turn, scoring } = s.cricket, mk = v => ['', '/', '✕', 'Ⓧ'][Math.min(v, 3)];
    body = `<div class="tvcricket" style="--n:${P.length}">
      <div class="crow chead"><span></span>${P.map((q, i) => `<span class="${i === turn && !s.done ? 'act' : ''}"><b>${esc(q.name)}</b>${scoring ? `<em>${q.pts}</em>` : ''}</span>`).join('')}</div>
      ${F.map(f => `<div class="crow ${P.every(q => q.marks[f] >= 3) ? 'closed' : ''}"><span class="cf">${f === 25 ? 'Bull' : f}</span>${P.map((q, i) => `<span class="cm ${q.marks[f] >= 3 ? 'zu' : ''}">${mk(q.marks[f])}</span>`).join('')}</div>`).join('')}</div>`;
  } else {
    body = `<div class="tvtrain">${s.target ? `<div class="tvtarget"><span class="muted">${s.done ? 'Fertig' : 'Ziel'}</span><b>${esc(s.target)}</b>${s.hint ? `<small>${esc(s.hint)}</small>` : ''}</div>` : ''}
      ${s.big != null ? `<div class="tvbig"><b>${s.big}</b><span class="muted">${s.bigLabel}</span></div>` : ''}</div>`;
  }
  const slots = s.slots ? `<div class="tvlive">${s.slots.map(x => `<i class="${x === '✗' ? 'bad' : ''}">${x}</i>`).join('')}</div>` : '';
  root.innerHTML = `<div class="tv"><div class="tvhead">${t.icon} ${t.name}${optText(tg.kind, tg.opts) ? ' · ' + esc(optText(tg.kind, tg.opts)) : ''} <span class="muted">· ${pd} / ${pn}</span></div>
    ${body}
    <div class="tvfoot">${slots}<div class="tvinfo">${s.done ? `<b>${esc(s.winner ? s.winner + ' gewinnt' : unitOf(tg.kind, s.value))}</b> · ` : ''}${s.info.map(([l, v]) => `${esc(l)}: <b>${esc(v)}</b>`).join(' · ')}</div></div></div>`;
}
