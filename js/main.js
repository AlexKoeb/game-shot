// Game Shot – Oberfläche (Startseite, Einrichtung, Zählen, Ergebnis, Einstellungen)
import { newGame, replay, evalVisit, evalDarts, avg3, avgF9, checkoutRate } from './x01.js';
import { checkoutRoute, dartLabel, IMPOSSIBLE, minDartsToFinish, onDouble } from './checkout.js';
import * as V from './voice.js';
import { botVisit, sigmaFor, BOT_LEVELS } from './bot.js';
import { aggregate, playerNames, DAY } from './stats.js';
import { renderTV } from './tv.js';
import { tvHost, tvClient, cleanCode } from './link.js';
import { TRAININGS, state as tstate, optKey, optText, defaults as tdefaults, isBetter, unitOf } from './training.js';

// ---------- Speicher (nur im Browser dieses Geräts) ----------
const K = { settings: 'gs-settings', current: 'gs-current', history: 'gs-history', players: 'gs-players', usage: 'gs-usage', last: 'gs-lastcfg', tcur: 'gs-tcurrent', thist: 'gs-thistory', topts: 'gs-topts' };
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { } };

const QN = 12; // Anzahl Felder der Schnellleiste
const DEFAULT_QUICK = [26, 41, 45, 60, 81, 85, 95, 100, 121, 140, 180, null];
const settings = Object.assign({ quick: DEFAULT_QUICK, learn: true, doubleStats: true, voice: true, voiceSrc: 'device', voiceName: '', rate: 0.92, pitch: 0.9, inputMode: 'visit' }, load(K.settings, {}));
// feste Plätze: immer genau 12 Felder, leere Felder = null
settings.quick = Array.from({ length: QN }, (_, i) => { const v = settings.quick[i]; return Number.isInteger(v) && v >= 0 && v <= 180 && !IMPOSSIBLE.has(v) ? v : null; });
const saveSettings = () => store(K.settings, settings);

let game = load(K.current, null);
let view = game && !game.finishedAt ? 'game' : 'home';
const ui = { input: '', darts: [], mult: 1, prompt: null, toast: null, msg: '', qsel: null, qval: '', qfresh: true, qmsg: '' };
let setup = Object.assign({ players: ['Spieler 1', 'Spieler 2'], start: 501, inMode: 'straight', outMode: 'double', legs: 3, sets: 0 }, load(K.last, {}));

// Spieler in der Einrichtung: Name (Text) oder Dartbot { bot: Schnitt }
const isBot = p => p && typeof p === 'object' && p.bot;
const botName = (list, i) => { const k = list.slice(0, i + 1).filter(isBot).length; return k > 1 ? `Dartbot ${k}` : 'Dartbot'; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = document.getElementById('app');

// ---------- Ansage ----------
// Beste deutsche Stimme des Geräts suchen: natürliche/Premium-Stimmen zuerst, Spaß-Stimmen (Mac) aussortieren
const NICE = /natural|neural|online|premium|enhanced|erweitert|verbessert/i;
const SILLY = /grandma|grandpa|oma|opa|eddy|flo\b|reed|rocko|sandy|shelley|bad news|bahh|bells|boing|bubbles|cellos|wobble|good news|jester|organ|superstar|trinoids|whisper|zarvox|albert|fred|junior|ralph|kathy/i;
function germanVoices() {
  if (!('speechSynthesis' in window)) return [];
  const rank = v => (NICE.test(v.name) ? 20 : 0) + (/google/i.test(v.name) ? 8 : 0) + (!v.localService ? 4 : 0)
    + (/conrad|katja|seraphina|florian|amala|killian|anna|markus|yannick|helena|petra|viktor/i.test(v.name) ? 5 : 0)
    + (v.lang === 'de-DE' ? 2 : 0) - (SILLY.test(v.name) ? 50 : 0);
  return speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang) && !SILLY.test(v.name)).sort((a, b) => rank(b) - rank(a));
}
function pickVoice() {
  const all = germanVoices();
  return all.find(v => v.name === settings.voiceName) || all[0] || null;
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { if (view === 'settings') render(); });
function deviceSay(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text); const v = pickVoice();
    if (v) u.voice = v; u.lang = v?.lang || 'de-DE';
    u.rate = settings.rate; u.pitch = settings.pitch; u.volume = 1;
    speechSynthesis.speak(u);
  } catch { }
}
let wakeLock = null;
async function keepAwake() { try { if (!wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); } } catch { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && view === 'game') keepAwake(); });

// Ansage: keys = Aufnahmen der eigenen Stimme, text = dasselbe für Geräte-/Claude-Stimme
let ownKeys = new Set(); const refreshOwn = async () => { ownKeys = await V.clipKeys(); };
refreshOwn();
function announce(keys, text, force) {
  if (!settings.voice && !force) return;
  V.stopAll();
  if (settings.voiceSrc === 'own') {
    // nur wenn alle nötigen Teile aufgenommen sind (Namen sind freiwillig) – sonst die Gerätestimme für den ganzen Satz
    if (keys.filter(k => !k.startsWith('name:')).every(k => ownKeys.has(k))) return V.playKeys(keys.filter(k => ownKeys.has(k)));
  }
  if (settings.voiceSrc === 'claude' && V.sayClaude(text, settings.rate * 1.08)) return;
  deviceSay(text);
}
const SAMPLE = [['n180', 'require', 'n121'], 'Hundert … achtzig! … du brauchst 121.'];

// ---------- Schnellleiste: eigene Liste + gelernte Lieblings-Scores ----------
function quickScores(name) {
  const base = settings.quick.slice(0, QN);
  if (!settings.learn) return base;
  const u = (load(K.usage, {})[name]) || {};
  const learned = Object.entries(u).filter(([v, c]) => c >= 3 && !base.includes(+v) && +v > 0).sort((a, b) => b[1] - a[1]).map(([v]) => +v);
  return base.map(v => v ?? learned.shift() ?? null);
}
function countUsage(name, score) {
  const all = load(K.usage, {}); const u = all[name] = all[name] || {};
  u[score] = (u[score] || 0) + 1; store(K.usage, all);
}

// ---------- Spielablauf ----------
const st = () => replay(game);
function persist() { store(K.current, game); }

function addVisit(ev) {
  const before = st(), p = before.turn, name = game.cfg.players[p].name;
  game.events.push(ev); persist();
  if (!ev.bust && settings.learn && !game.cfg.players[p].bot) countUsage(name, ev.score);
  const after = st();
  if (after.winner !== null) {
    game.finishedAt = Date.now(); persist();
    const hist = load(K.history, []); hist.unshift(game); store(K.history, hist.slice(0, 200));
    announce(['match', 'name:' + name], `Game Shot … und das Match für ${name}!`); view = 'result';
  } else if (after.legJustEnded) {
    ui.toast = { text: `Game Shot! Leg für ${name}`, until: Date.now() + 1600 };
    announce(['leg', 'name:' + name], `Game Shot … und das Leg für ${name}!`);
  } else {
    const np = after.turn, rem = after.rem[np];
    const sk = ev.bust ? 'bust' : ev.score === 0 ? 'nopoints' : 'n' + ev.score;
    const st_ = ev.bust ? 'Überworfen' : ev.score === 180 ? 'Hundert … achtzig!' : ev.score === 0 ? 'Keine Punkte' : `${ev.score}!`;
    const need = game.cfg.outMode !== 'single' && rem <= 170 && checkoutRoute(rem, game.cfg.outMode);
    const nn = game.cfg.players[np].name;
    announce(need ? [sk, 'name:' + nn, 'require', 'n' + rem] : [sk], st_ + (need ? ` … ${nn}, du brauchst ${rem}.` : ''));
  }
  ui.input = ''; ui.darts = []; ui.mult = 1; ui.prompt = null; ui.msg = '';
  render();
}

// Aufnahme als Summe eingegeben
function submitScore(raw) {
  if (raw === '' || raw == null) { ui.msg = 'Erst Punkte eingeben.'; return render(); }
  const score = Number(raw), cfg = game.cfg, s = st(), rem = s.rem[s.turn];
  if (!Number.isInteger(score) || score < 0 || score > 180) { ui.msg = 'Mit drei Darts sind 0 bis 180 möglich.'; return render(); }
  if (IMPOSSIBLE.has(score)) { ui.msg = `${score} kann man mit drei Darts nicht werfen.`; return render(); }
  const r = evalVisit(s, cfg, score);
  if (r.bust) return askBust(rem);
  const askDouble = settings.doubleStats && cfg.outMode !== 'single' && onDouble(rem) !== false && rem <= 50 && s.isIn[s.turn];
  if (r.finish) {
    const min = minDartsToFinish(rem, cfg.outMode);
    if (min >= 3 && !settings.doubleStats) return addVisit({ score, darts: 3, dd: null, bust: false });
    ui.prompt = { type: 'finish', score, min, darts: min >= 3 ? 3 : null, dd: null };
    ui.input = ''; return render();
  }
  if (askDouble) { ui.prompt = { type: 'double', score }; ui.input = ''; return render(); }
  addVisit({ score, darts: 3, dd: settings.doubleStats && cfg.outMode !== 'single' ? 0 : null, bust: false });
}
function askBust(rem) {
  // Bust: Darts aufs Doppel nur abfragen, wenn ein Doppel möglich war
  if (settings.doubleStats && game.cfg.outMode !== 'single' && rem <= 50) { ui.prompt = { type: 'bust' }; ui.input = ''; return render(); }
  addVisit({ score: 0, darts: 3, dd: null, bust: true });
}

// Eingabe pro Dart
function addDart(n, m) {
  if (ui.prompt) return;
  const d = { n, m: n === 0 ? 1 : (n === 25 && m === 3 ? 2 : m) };
  ui.darts.push(d); ui.mult = 1; ui.msg = '';
  const r = evalDarts(st(), game.cfg, ui.darts);
  if (r.done) return addVisit({ score: r.score, darts: r.darts, dd: game.cfg.outMode !== 'single' ? r.dd : null, bust: r.bust, d: ui.darts.slice(0, r.darts) });
  render();
}

function undo() {
  const wasBot = stopBot();
  if (ui.prompt) { ui.prompt = null; return render(); }
  if (ui.darts.length) { ui.darts.pop(); return render(); }
  if (!game.events.length) { if (wasBot) render(); return; }
  game.events.pop();
  // Würfe des Dartbots mit zurücknehmen, bis wieder ein Mensch dran ist
  const humans = game.cfg.players.some(p => !p.bot);
  while (humans && game.events.length && game.cfg.players[st().turn].bot) game.events.pop();
  game.finishedAt = null; persist();
  const hist = load(K.history, []); if (hist[0] && hist[0].id === game.id) { hist.shift(); store(K.history, hist); }
  view = 'game'; ui.msg = ''; botHold = humans && game.cfg.players[st().turn].bot; render();
}

// ---------- Dartbot am Zug ----------
let botTimer = null, botHold = false;
function stopBot() { const was = !!botTimer || !!ui.bot; clearTimeout(botTimer); botTimer = null; ui.bot = null; return was; }
function maybeBot() {
  if (view !== 'game' || !game || game.finishedAt || botTimer || botHold) return;
  const s = st(), pl = game.cfg.players[s.turn];
  if (!pl.bot || s.winner !== null) return;
  const darts = botVisit(s.rem[s.turn], game.cfg, s.isIn[s.turn], sigmaFor(pl.bot));
  ui.bot = { darts: [], all: darts };
  const step = () => {
    if (!ui.bot) return;
    if (ui.bot.darts.length < ui.bot.all.length) { ui.bot.darts.push(ui.bot.all[ui.bot.darts.length]); botTimer = setTimeout(step, ui.bot.darts.length < ui.bot.all.length ? 650 : 900); return render(); }
    const r = evalDarts(st(), game.cfg, ui.bot.all);
    botTimer = null; ui.bot = null;
    addVisit({ score: r.score, darts: r.darts, dd: game.cfg.outMode !== 'single' ? r.dd : null, bust: r.bust, d: darts.slice(0, r.darts) });
  };
  botTimer = setTimeout(step, 700);
}

function startGame(cfg) {
  stopBot(); botHold = false;
  game = newGame(cfg); persist(); store(K.last, setup);
  const recent = load(K.players, []); store(K.players, [...new Set([...cfg.players.filter(p => !p.bot).map(p => p.name), ...recent])].slice(0, 30));
  ui.input = ''; ui.darts = []; ui.prompt = null; ui.msg = ''; view = 'game'; keepAwake(); render();
}
function rematch() {
  const cfg = JSON.parse(JSON.stringify(game.cfg));
  cfg.players.push(cfg.players.shift());   // anderer Spieler beginnt
  startGame(cfg);
}

// ---------- Darstellung ----------
function render() {
  if (TV) return;
  document.body.dataset.view = view;
  app.innerHTML = view === 'game' ? viewGame() : view === 'result' ? viewResult() : view === 'setup' ? viewSetup() : view === 'settings' ? viewSettings() : view === 'record' ? viewRecord() : view === 'stats' ? viewStats() : view === 'training' ? viewTraining() : view === 'tsetup' ? viewTSetup() : view === 'tgame' ? viewTGame() : view === 'histgame' ? viewResult(histGame, true) : view === 'tvhelp' ? viewTvHelp() : viewHome();
  if (view === 'game') setTimeout(maybeBot, 0);
  tvSend();
}

// ---------- Zuschauer-Anzeige (zweites Fenster / Bildschirm) ----------
const TV = new URLSearchParams(location.search).has('tv');
let tvWin = null, tvConn = null, tvLastJson = '';
function tvPayload() {
  const showT = view === 'tgame' || view === 'tsetup' || (view === 'training' && tg && !tg.finishedAt && tg.events.length);
  if (showT && tg) return { mode: 'training', tg };
  if (game && (view === 'game' || view === 'result' || !game.finishedAt)) return { mode: 'x01', game, live: ui.bot?.darts || (settings.inputMode === 'dart' ? ui.darts : []) };
  return { mode: 'idle' };
}
function tvSend(force) {
  if (TV) return;
  const json = JSON.stringify(tvPayload());
  if (json === tvLastJson && !force) return; tvLastJson = json;
  try { localStorage.setItem('gs-tv', json); } catch { }
  try { if (tvWin && !tvWin.closed) tvWin.postMessage({ gs: 'tv', json }, '*'); } catch { }
  try { if (tvConn && tvConn.state === 'connected') tvConn.send(json); } catch { }
  link?.send(json);
}
// Verbindung per Code: TV zeigt Code, hier eingeben. Code wird gemerkt und beim Start wieder verbunden.
let link = null;
const LINK_TXT = { connecting: 'Verbinde …', on: 'Verbunden ✓ – der TV zeigt jetzt den Spielstand.', notfound: 'TV mit diesem Code nicht gefunden. Läuft die TV-Seite noch? Ich versuche es weiter …', offline: 'Keine Internetverbindung zum Verbindungsdienst. Ich versuche es weiter …', lost: 'Verbindung zum TV verloren – verbinde neu …' };
function linkStart(code) {
  if (!link) link = tvClient(() => JSON.stringify(tvPayload()), (st, c) => {
    ui.link = st; ui.linkCode = c;
    if (view === 'tvhelp' || view === 'home') render();
  });
  link.connect(code);
}
function tvLink() {
  const code = cleanCode(ui.tvcode);
  if (code.length !== 4) { ui.linkErr = 'Bitte den 4-stelligen Code vom TV eingeben.'; return render(); }
  ui.linkErr = ''; ui.tvcode = ''; store('gs-tvlink', code); linkStart(code);
}
function tvUnlink() { try { localStorage.removeItem('gs-tvlink'); } catch { } link?.disconnect(); ui.link = 'off'; render(); }
window.addEventListener('message', e => { if (e.data?.gs === 'tvhello') { tvWin = e.source; tvSend(true); } });
function tvOpen() {
  const url = location.href.split('#')[0].split('?')[0] + '?tv=1';
  tvWin = window.open(url, 'gameshot-tv', 'popup,width=1280,height=720');
  ui.tvmsg = tvWin ? 'TV-Fenster ist offen. Zieh es auf den TV-Bildschirm und klick hinein für Vollbild.' : 'Das Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben und nochmal tippen.';
  setTimeout(() => tvSend(true), 800); render();
}
async function tvCast() {
  try {
    const url = location.href.split('#')[0].split('?')[0] + '?tv=1';
    tvConn = await new PresentationRequest([url]).start();
    tvConn.onconnect = () => tvSend(true); tvConn.onclose = () => { tvConn = null; };
    ui.tvmsg = 'Anzeige wird an den TV gesendet.'; setTimeout(() => tvSend(true), 1500);
  } catch (e) { ui.tvmsg = e?.name === 'NotAllowedError' || e?.name === 'AbortError' ? '' : 'Senden hat nicht geklappt. Nimm im Browser-Menü „Streamen …“ für das TV-Fenster.'; }
  render();
}
function tvUrl() { const base = location.href.split('#')[0].split('?')[0].replace(/index\.html$/, ''); return /github\.io/.test(base) ? base + 'tv/' : base + '?tv=1'; }
function viewTvHelp() {
  const cast = 'PresentationRequest' in window;
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>📺 Zuschauer-Anzeige</h1><span></span></header>
    <section class="card"><h2>📺 Mit Code verbinden <small class="muted">– wie bei Dartsliebe, auch fürs iPad</small></h2>
      ${ui.link && ui.link !== 'off' ? `<div class="linkst ${ui.link === 'on' ? 'on' : ''}"><b>TV ${esc(ui.linkCode || '')}</b><span>${esc(LINK_TXT[ui.link] || '')}</span></div>
        <button class="big" data-act="tvunlink">Verbindung trennen</button>` : `
      <ol class="steps"><li>Am TV (oder zweitem Gerät) im Browser öffnen:<br><b class="url">${esc(tvUrl().replace(/^https?:\/\//, ''))}</b></li><li>Der TV zeigt einen 4-stelligen Code.</li><li>Code hier eingeben → Verbinden.</li></ol>
      <div class="codein"><input id="tvcodein" data-tvcode inputmode="numeric" autocomplete="off" maxlength="4" placeholder="Code" value="${esc(ui.tvcode || '')}"><button class="primary" data-act="tvlink">Verbinden</button></div>
      ${ui.linkErr ? `<div class="errmsg">${esc(ui.linkErr)}</div>` : ''}`}
      <p class="muted small">Beide Geräte brauchen Internet. Am besten im selben WLAN.</p></section>
    <section class="card"><h2>🖥️ Zweites Fenster</h2><p class="rules">Ein zweites Fenster zeigt den Spielstand groß für die Zuschauer – Rest, Legs, Schnitt, Checkout-Weg und jede Aufnahme. Eingegeben wird weiter hier.</p>
      <button class="big primary" data-act="tvopen">TV-Fenster öffnen<small>dann auf den TV ziehen – per Kabel oder kabellos</small></button>
      ${cast ? `<button class="big" data-act="tvcast">Kabellos an TV senden<small>Chromecast / Google TV / Smart-TV mit Cast</small></button>` : ''}
      ${ui.tvmsg ? `<div class="okmsg">${esc(ui.tvmsg)}</div>` : ''}</section>
    <section class="card"><h2>So kommt das Fenster auf den TV</h2>
      <div class="howto">
        <div><b>🔌 Mit Kabel (HDMI)</b><span>Laptop oder PC an den TV anschließen, Bildschirm auf <i>Erweitern</i> stellen (Windows: Windows-Taste + P). TV-Fenster hinüberziehen, hineinklicken → Vollbild.</span></div>
        <div><b>🍎 Mac kabellos (AirPlay)</b><span>Kontrollzentrum → Bildschirmsynchronisierung → Apple TV oder AirPlay-TV wählen → <i>Als separaten Bildschirm verwenden</i>. TV-Fenster hinüberziehen.</span></div>
        <div><b>🪟 Windows/Surface kabellos (Miracast)</b><span>Windows-Taste + K → TV wählen → Projektionsmodus <i>Erweitern</i>. TV-Fenster hinüberziehen.</span></div>
        <div><b>📡 Chrome/Edge an Chromecast</b><span>Im TV-Fenster: Menü ⋮ → <i>Streamen …</i> → TV wählen. Dann wird nur dieses Fenster gezeigt.</span></div>
        <div><b>📱 iPad/iPhone</b><span>Kann nur den ganzen Bildschirm spiegeln, kein zweites Fenster. Nimm dafür oben „Mit Code verbinden“.</span></div>
      </div></section>
  </main>`;
}
function startTV() {
  document.body.dataset.view = 'tv'; document.title = 'Game Shot – TV';
  let seen = '';
  const show = json => { if (!json || json === seen) return; seen = json; try { renderTV(app, JSON.parse(json)); } catch { } };
  show(localStorage.getItem('gs-tv') || '{"mode":"idle"}');
  window.addEventListener('message', e => { if (e.data?.gs === 'tv') show(e.data.json); });
  window.addEventListener('storage', e => { if (e.key === 'gs-tv' && e.newValue) show(e.newValue); });
  try { window.opener?.postMessage({ gs: 'tvhello' }, '*'); } catch { }
  // Eigenständig geöffnet (z. B. im Browser des Smart-TV): Code zeigen und auf das Eingabe-Gerät warten
  if (!window.opener && !navigator.presentation?.receiver) {
    const badge = document.createElement('div'); badge.id = 'tvcode'; document.body.append(badge);
    tvHost(show, ({ code, status }) => {
      badge.className = status === 'on' ? 'small' : '';
      document.body.classList.toggle('tvwait', status !== 'on');
      badge.innerHTML = status === 'on' ? `TV-Code <b>${code}</b>`
        : status === 'offline' ? `<span>Keine Verbindung zum Internet – versuche es weiter …</span>`
        : `<span>Code am Eingabe-Gerät eingeben</span><b>${status === 'start' ? '····' : code}</b><span class="muted">Game Shot → 📺 Zuschauer-Anzeige → Mit Code verbinden</span>`;
    });
  }
  navigator.presentation?.receiver?.connectionList.then(list => {
    const hook = c => { c.onmessage = m => show(m.data); };
    list.connections.forEach(hook); list.onconnectionavailable = e => hook(e.connection);
  }).catch(() => { });
  document.addEventListener('click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => { }); });
  keepAwake();
}

const logo = `<div class="logo"><span class="ring"></span><span class="t1">Game</span><span class="t2">Shot</span></div>`;

function viewHome() {
  const running = game && !game.finishedAt;
  const last = load(K.last, null);
  return `<main class="home">
    ${logo}
    <p class="tag">Darts zählen. Trainieren. Turniere spielen.</p>
    <div class="homebtns">
      ${running ? `<button class="big primary" data-act="resume">Weiterspielen<small>${esc(game.cfg.players.map(p => p.name).join(' · '))} · ${game.cfg.start}</small></button>` : ''}
      <button class="big ${running ? '' : 'primary'}" data-act="newgame">Neues Spiel<small>X01 – 301, 501, 701 …</small></button>
      ${last ? `<button class="big" data-act="quick">Schnellstart<small>${last.start} · ${esc(last.players.join(' · '))}</small></button>` : ''}
      <button class="big" data-act="training">Training<small>${Object.values(TRAININGS).map(t => t.name).join(' · ')}</small></button>
      <button class="big soon" disabled>Turnier<small>kommt bald</small></button>
      <button class="big" data-act="stats">Verlauf & Statistik<small>${load(K.history, []).length} Spiele gespeichert</small></button>
      <button class="big" data-act="tvhelp">📺 Zuschauer-Anzeige<small>${ui.link === 'on' ? `Verbunden mit TV ${esc(ui.linkCode)} ✓` : 'Spielstand groß auf TV oder zweitem Bildschirm'}</small></button>
      <button class="big ghost" data-act="settings">Einstellungen</button>
    </div>
  </main>`;
}

function seg(key, vals, label = v => v) {
  return `<div class="seg">${vals.map(v => `<button data-set="${key}" data-val="${v}" aria-pressed="${setup[key] === v}">${label(v)}</button>`).join('')}</div>`;
}
function viewSetup() {
  const recent = load(K.players, []).filter(n => !setup.players.includes(n)).slice(0, 12);
  const bots = setup.players.filter(isBot);
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Neues Spiel</h1><span></span></header>
    <section class="card">
      <h2>Spieler <small>(Reihenfolge = Wurfreihenfolge)</small></h2>
      <ol class="plist">${setup.players.map((p, i) => `<li>${isBot(p)
        ? `<div class="botrow"><span class="botname">🤖 ${botName(setup.players, i)}</span><label class="botlvl">Ø <select data-botlvl="${i}" aria-label="Stärke ${botName(setup.players, i)}">${BOT_LEVELS.map(l => `<option value="${l}" ${l === p.bot ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>`
        : `<input data-pname="${i}" value="${esc(p)}" maxlength="20" aria-label="Name Spieler ${i + 1}">`}
        <button class="icon" data-pup="${i}" ${i ? '' : 'disabled'} aria-label="Nach oben">↑</button>
        <button class="icon" data-pdel="${i}" ${setup.players.length > 1 ? '' : 'disabled'} aria-label="Entfernen">✕</button></li>`).join('')}</ol>
      <div class="row">${setup.players.length < 8 ? '<button data-act="padd">+ Spieler</button><button data-act="pbot">+ 🤖 Dartbot</button>' : ''}<button data-act="pshuffle">Zufällige Reihenfolge</button></div>
      ${bots.length ? `<p class="muted small">Der Dartbot wirft wie ein Mensch: Er zielt auf ein Feld und streut. Ø = sein Schnitt mit 3 Darts (Anfänger ca. 30–40, Kneipe 50–60, Liga 70–80, Profi 95+).</p>` : ''}
      ${recent.length ? `<div class="chips"><span class="muted">Zuletzt:</span>${recent.map(n => `<button class="chip" data-precent="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    </section>
    <section class="card">
      <h2>Startpunkte</h2>${seg('start', [301, 501, 701, 1001])}
      <h2>Check-out</h2>${seg('outMode', ['double', 'single', 'master'], v => ({ double: 'Double Out', single: 'Single Out', master: 'Master Out' }[v]))}
      <h2>Check-in</h2>${seg('inMode', ['straight', 'double'], v => v === 'double' ? 'Double In' : 'Straight In')}
      <h2>Legs zum Sieg</h2>${seg('legs', [1, 2, 3, 4, 5, 6, 7], v => v === 1 ? '1 Leg' : `First to ${v}`)}
      <h2>Sätze</h2>${seg('sets', [0, 2, 3, 4, 5], v => v ? `First to ${v} Sätze` : 'ohne Sätze')}
    </section>
    <button class="big primary" data-act="start">Los geht's</button>
  </main>`;
}

function viewGame() {
  const s = st(), cfg = game.cfg, p = s.turn, rem = s.rem[p], name = cfg.players[p].name;
  // Rest nach den schon eingegebenen Darts dieser Aufnahme (bei Eingabe pro Dart)
  const pending = settings.inputMode === 'dart' && ui.darts.length ? evalDarts(s, cfg, ui.darts).score : 0;
  const route = checkoutRoute(rem - pending, cfg.outMode, 3 - (settings.inputMode === 'dart' ? ui.darts.length : 0));
  const cards = cfg.players.map((pl, i) => {
    const sx = s.stats[i], act = i === p;
    return `<div class="pcard ${act ? 'active' : ''}">
      <div class="pname">${esc(pl.name)}${s.starter === i ? '<span class="dot" title="Anwurf in diesem Leg"></span>' : ''}</div>
      <div class="pscore">${cfg.sets ? `<span>Sätze <b>${s.sets[i]}</b></span>` : ''}<span>Legs <b>${s.legs[i]}</b></span></div>
      <div class="rem">${cfg.inMode === 'double' && !s.isIn[i] ? `<span class="in">D-In</span>` : ''}${s.rem[i]}</div>
      <div class="pstat"><span>Ø ${avg3(sx).toFixed(1)}</span><span>${s.legDarts[i]} Darts</span></div>
      <div class="last">${s.last[i].slice(-4).map(v => `<i class="${v === 'B' ? 'bust' : ''}">${v === 'B' ? 'Bust' : v}</i>`).join('')}</div>
    </div>`;
  }).join('');
  const toast = ui.toast && ui.toast.until > Date.now() ? `<div class="toast">${esc(ui.toast.text)}</div>` : '';
  return `<main class="game">
    <header class="bar g"><button class="icon" data-act="home" aria-label="Pause, zur Startseite">‹</button>
      <h1>${cfg.start} · ${{ double: 'DO', single: 'SO', master: 'MO' }[cfg.outMode]}${cfg.inMode === 'double' ? ' · DI' : ''} · ${cfg.sets ? `FT ${cfg.sets} Sätze à ${cfg.legs}` : `First to ${cfg.legs}`}</h1>
      <button class="icon" data-act="mute" aria-pressed="${!settings.voice}" aria-label="Ansage ${settings.voice ? 'ausschalten' : 'einschalten'}">${settings.voice ? '🔊' : '🔇'}</button>
      <button class="icon" data-act="undo" aria-label="Rückgängig" ${game.events.length || ui.darts.length || ui.prompt ? '' : 'disabled'}>↶</button></header>
    <section class="board n${Math.min(cfg.players.length, 4)}">${cards}</section>
    <div class="turnline"><b>${esc(name)}</b> wirft${route ? ` · <span class="route">${route.map(dartLabel).join(' · ')}</span>` : ''}</div>
    ${toast}
    <section class="input">${cfg.players[p].bot ? viewBotPad(s) : ui.prompt ? viewPrompt(s) : settings.inputMode === 'dart' ? viewDartPad(s) : viewVisitPad(name)}</section>
  </main>`;
}

function viewBotPad(s) {
  const pl = game.cfg.players[s.turn], ds = ui.bot?.darts || [];
  const slots = [0, 1, 2].map(i => ds[i] ? `<i>${dartLabel(ds[i])}</i>` : `<i class="empty">${i + 1}.</i>`).join('');
  return `<div class="botpad"><div class="botwho">🤖 <b>${esc(pl.name)}</b> <span class="muted">Ø ${pl.bot}</span></div>
    <div class="slots big">${slots}</div>
    <div class="sum">${ds.reduce((a, d) => a + d.n * d.m, 0)}</div>
    ${botHold ? `<button class="primary" data-act="botgo">▶ Dartbot wirft weiter</button>` : `<div class="muted">wirft …</div>`}</div>`;
}

function viewVisitPad(name) {
  const q = quickScores(name);
  return `<div class="entry"><div class="val ${ui.input ? '' : 'empty'}">${ui.input || '0'}</div><div class="msg">${esc(ui.msg)}</div>
      <button class="mini" data-act="mode" title="Eingabe pro Dart">Pro Dart</button></div>
    <div class="quick">${q.map(v => v == null ? '<span class="qempty"></span>' : `<button data-q="${v}">${v}</button>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-d="${d}">${d}</button>`).join('')}
      <button class="bust" data-act="bust">Bust</button><button data-d="0">0</button><button data-act="back" aria-label="Löschen">⌫</button>
      <button class="rest" data-act="rest">Rest</button><button class="ok" data-act="ok">OK</button></div>`;
}

function viewDartPad() {
  const slots = [0, 1, 2].map(i => ui.darts[i] ? `<i>${dartLabel(ui.darts[i])}</i>` : `<i class="empty">${i + 1}.</i>`).join('');
  const sum = ui.darts.reduce((a, d) => a + d.n * d.m, 0);
  return `<div class="entry"><div class="slots">${slots}</div><div class="sum">${sum}</div>
      <button class="mini" data-act="mode" title="Eingabe pro Aufnahme">Aufnahme</button></div>
    <div class="mults">${[[1, 'Single'], [2, 'Double'], [3, 'Triple']].map(([m, l]) => `<button data-mult="${m}" aria-pressed="${ui.mult === m}">${l}</button>`).join('')}</div>
    <div class="dpad">${Array.from({ length: 20 }, (_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join('')}
      <button data-n="25">${ui.mult >= 2 ? 'Bull' : '25'}</button><button class="miss" data-n="0">Daneben</button><button data-act="undo" aria-label="Letzten Dart löschen">⌫</button></div>`;
}

function viewPrompt(s) {
  const pr = ui.prompt;
  if (pr.type === 'double' || pr.type === 'bust') {
    return `<div class="prompt"><h3>${pr.type === 'bust' ? 'Überworfen – ' : ''}Wie viele Darts aufs Doppel?</h3>
      <div class="choices">${[0, 1, 2, 3].map(v => `<button data-dd="${v}">${v}</button>`).join('')}</div>
      <button class="mini" data-act="undo">Abbrechen</button></div>`;
  }
  // Finish
  const dartsOpts = [1, 2, 3].filter(v => v >= pr.min);
  return `<div class="prompt finish"><h3>Game Shot! ${pr.score} gecheckt</h3>
    ${pr.min < 3 ? `<p>Mit welchem Dart?</p><div class="choices">${dartsOpts.map(v => `<button data-fdarts="${v}" aria-pressed="${pr.darts === v}">${v}.</button>`).join('')}</div>` : ''}
    ${settings.doubleStats ? `<p>Darts aufs Doppel (mit dem Treffer)?</p><div class="choices">${[1, 2, 3].filter(v => !pr.darts || v <= pr.darts).map(v => `<button data-fdd="${v}" aria-pressed="${pr.dd === v}">${v}</button>`).join('')}</div>` : ''}
    <div class="row"><button class="mini" data-act="undo">Abbrechen</button><button class="primary" data-act="finishok" ${pr.darts && (pr.dd || !settings.doubleStats) ? '' : 'disabled'}>Leg eintragen</button></div></div>`;
}

function viewResult(g = game, past = false) {
  if (!g) { view = 'stats'; return viewStats(); }
  const s = replay(g), cfg = g.cfg, w = s.winner;
  const rows = [
    ['Sätze', i => cfg.sets ? s.sets[i] : null],
    ['Legs', i => s.totalLegs[i]],
    ['Ø 3 Darts', i => avg3(s.stats[i]).toFixed(1)],
    ['Ø First 9', i => avgF9(s.stats[i]).toFixed(1)],
    ['Check-out-Quote', i => { const r = checkoutRate(s.stats[i]); return r == null ? '–' : `${r.toFixed(0)} % (${s.stats[i].hits}/${s.stats[i].dd})`; }],
    ['Höchstes Finish', i => s.stats[i].hi || '–'],
    ['Bestes Leg', i => s.stats[i].best ? `${s.stats[i].best} Darts` : '–'],
    ['180er', i => s.stats[i].n180], ['140+', i => s.stats[i].n140], ['100+', i => s.stats[i].n100],
  ].filter(([, f]) => f(0) !== null);
  return `<main class="page">
    <header class="bar">${past ? `<button class="icon" data-act="stats" aria-label="Zurück zur Statistik">‹</button><h1>${fmtDate(g.finishedAt)}</h1><span></span>` : `<button class="icon" data-act="home" aria-label="Startseite">‹</button><h1>Ergebnis</h1><button class="icon" data-act="undo" aria-label="Letzte Aufnahme zurück">↶</button>`}</header>
    <section class="winner"><div class="cup">🏆</div><div class="muted">Game Shot und das Spiel für</div><div class="wname">${esc(cfg.players[w].name)}</div></section>
    <section class="card"><table class="stats"><thead><tr><th></th>${cfg.players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([l, f]) => `<tr><td>${l}</td>${cfg.players.map((_, i) => `<td>${f(i)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>
    ${past ? `<p class="muted center">${cfg.start} · ${{ double: 'Double Out', single: 'Single Out', master: 'Master Out' }[cfg.outMode]}${cfg.inMode === 'double' ? ' · Double In' : ''} · ${cfg.sets ? `First to ${cfg.sets} Sätze` : `First to ${cfg.legs}`} · ${Math.max(1, Math.round((g.finishedAt - g.startedAt) / 6e4))} Min.</p>
    <div class="row wide"><button class="big primary" data-act="histagain">Nochmal so spielen</button><button class="big" data-act="histdel">Spiel löschen</button></div>`
    : `<div class="row wide"><button class="big primary" data-act="rematch">Revanche</button><button class="big" data-act="newgame">Neues Spiel</button></div>`}
  </main>`;
}

// ---------- Training ----------
let tg = load(K.tcur, null), tkind = 'atc', tinput = '';
const soloOnly = (kind, o) => kind !== 'cricket' || (o.n || 1) === 1;
const topts = kind => Object.assign(tdefaults(kind), (load(K.topts, {}))[kind] || {});
const tHist = (kind, opts) => load(K.thist, []).filter(x => x.kind === kind && (!opts || optKey(kind, x.opts) === optKey(kind, opts)));
function tBest(kind, opts) { let b = null; for (const x of tHist(kind, opts)) if (isBetter(kind, x.value, b?.value)) b = x; return b; }
const tUnit = unitOf; let tmult = 1;
function viewTraining() {
  const run = tg && !tg.finishedAt && tg.events.length ? tg : null;
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Training</h1><span></span></header>
    ${run ? `<button class="big primary" data-act="tresume">Weiter trainieren<small>${TRAININGS[run.kind].name} · ${optText(run.kind, run.opts) || 'Standard'}</small></button>` : ''}
    <div class="tgrid">${Object.entries(TRAININGS).map(([k, t]) => { const o = topts(k), b = tBest(k, o); return `<button class="tcard" data-tkind="${k}">
      <span class="ticon">${t.icon}</span><span class="tname">${t.name}</span><span class="tdesc">${t.desc}</span>
      <span class="tbest">${b ? `Bestwert: <b>${tUnit(k, b.value)}</b>${optText(k, o) ? ` <span class="muted">(${optText(k, o)})</span>` : ''}` : '<span class="muted">noch nicht gespielt</span>'}</span></button>`; }).join('')}</div>
    <p class="muted center small">Weitere Übungen (Catch 40, Killer …) folgen.</p>
  </main>`;
}
function viewTSetup() {
  const t = TRAININGS[tkind], o = topts(tkind), b = tBest(tkind, o), last = tHist(tkind, o).slice(0, 5);
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="training" aria-label="Zurück">‹</button><h1>${t.icon} ${t.name}</h1><span></span></header>
    <section class="card"><h2>So geht's</h2><p class="rules">${t.rules}</p></section>
    ${t.options.length ? `<section class="card">${t.options.map(op => `<h2>${op.label}</h2><div class="seg">${op.vals.map(([v, l]) => `<button data-topt="${op.key}" data-tval="${v}" aria-pressed="${o[op.key] === v}">${l}</button>`).join('')}</div>`).join('')}
      ${t.names && o.n > 1 ? `<h2>Namen</h2>${Array.from({ length: o.n }, (_, i) => `<input data-tname="${i}" value="${esc(o.names?.[i] ?? (setup.players.filter(x => !isBot(x))[i] || `Spieler ${i + 1}`))}" maxlength="20" aria-label="Name Spieler ${i + 1}">`).join('')}` : ''}</section>` : ''}
    <button class="big primary" data-act="tstart">Los geht's</button>
    ${last.length ? `<section class="card"><h2>Deine letzten Ergebnisse${optText(tkind, o) ? ` <small>(${optText(tkind, o)})</small>` : ''}</h2>
      <div class="tlast">${last.map(x => `<div><span class="muted">${fmtDate(x.at)}</span><span>${esc(x.summary)}${b && x.id === b.id ? ' 🏆' : ''}</span></div>`).join('')}</div></section>` : ''}
  </main>`;
}
function viewTGame() {
  if (!tg) { view = 'training'; return viewTraining(); }
  const t = TRAININGS[tg.kind], s = tstate(tg), [pd, pn] = s.progress;
  const head = `<header class="bar"><button class="icon" data-act="training" aria-label="Zurück zum Training">‹</button><h1>${t.name}</h1><button class="icon" data-act="tundo" aria-label="Rückgängig" ${tg.events.length ? '' : 'disabled'}>↶</button></header>
    <div class="meter"><i style="width:${Math.round(pd / pn * 100)}%"></i></div>`;
  if (s.done && !soloOnly(tg.kind, tg.opts)) {
    return `<main class="page">${head}
      <section class="winner"><div class="cup">🏆</div><div class="muted">Gewonnen hat</div><div class="wname">${esc(s.winner)}</div><div>${esc(s.summary)}</div></section>
      ${cricketBoard(s)}
      <div class="row wide"><button class="big primary" data-act="tagain">Revanche</button><button class="big" data-act="training">Andere Übung</button></div>
    </main>`;
  }
  if (s.done) {
    const prev = tHist(tg.kind, tg.opts).filter(x => x.id !== tg.id), pb = prev.reduce((b, x) => isBetter(tg.kind, x.value, b?.value) ? x : b, null);
    const rec = isBetter(tg.kind, s.value, pb?.value);
    return `<main class="page">${head}
      <section class="winner"><div class="cup">${rec ? '🏆' : s.shanghai ? '🀄' : '🎯'}</div><div class="muted">${rec ? (pb ? 'Neuer Bestwert!' : 'Erster Eintrag – dein Bestwert!') : 'Geschafft'}</div>
        <div class="wname">${tUnit(tg.kind, s.value)}</div><div>${esc(s.summary)}</div>
        ${pb ? `<div class="muted">Bisher bester Wert: ${tUnit(tg.kind, pb.value)}</div>` : ''}</section>
      <div class="row wide"><button class="big primary" data-act="tagain">Nochmal</button><button class="big" data-act="training">Andere Übung</button></div>
    </main>`;
  }
  let input = '';
  if (t.input === 'hitmiss') input = `<div class="tbtns two"><button class="miss" data-tin="miss">✗ Daneben</button><button class="hit" data-tin="hit">✓ Treffer</button></div>`;
  else if (t.input === 'count') input = `<div class="tlabel">${s.countLabel}</div><div class="tbtns four">${[0, 1, 2, 3].map(v => `<button class="${v ? 'hit' : 'miss'}" data-tin="${v}">${v}</button>`).join('')}</div>`;
  else if ((t.input === 'sdt' || s.mode === 'sdt') && s.n === 25) input = `<div class="tbtns three"><button class="miss" data-tin="0">✗ Daneben</button><button class="hit" data-tin="1">25<small>Bull außen</small></button><button class="hit" data-tin="2">Bull<small>50</small></button></div>`;
  else if (t.input === 'sdt' || s.mode === 'sdt') input = `<div class="tbtns four"><button class="miss" data-tin="0">✗ Daneben</button>${[1, 2, 3].map(m => `<button class="hit" data-tin="${m}">${['', 'Single', 'Double', 'Triple'][m]}<small>${['', 'S', 'D', 'T'][m]}${s.n} = ${s.n * m}</small></button>`).join('')}</div>`;
  else if (s.mode === 'points') input = `<div class="tlabel">${s.pointsLabel}</div><div class="entry"><div class="val ${tinput ? '' : 'empty'}">${tinput || '0'}</div><div class="msg">${esc(ui.msg)}</div></div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-td="${d}">${d}</button>`).join('')}
      <button data-tq="0">0 P.</button><button data-td="0">0</button><button data-act="tback" aria-label="Löschen">⌫</button>
      <button class="rest" data-act="tundo">↶</button><button class="ok" data-act="tok">OK</button></div>`;
  else if (t.input === 'cricket') input = `<div class="mults">${[[1, 'Single'], [2, 'Double'], [3, 'Triple']].map(([m, l]) => `<button data-tmult="${m}" aria-pressed="${tmult === m}">${l}</button>`).join('')}</div>
    <div class="cpad">${[20, 19, 18, 17, 16, 15].map(f => `<button data-cf="${f}">${tmult > 1 ? ['', '', 'D', 'T'][tmult] : ''}${f}</button>`).join('')}
      <button data-cf="25">${tmult >= 2 ? 'Bull' : '25'}</button><button class="miss" data-cf="0">Daneben</button>
      <button data-act="tcend" ${s.dartNo ? '' : 'disabled'}>Aufnahme beenden</button></div>`;
  else if (t.input === 'ladder') input = `<div class="tlabel">Ausgecheckt?</div><div class="tbtns four">${[3, 6, 9].map((d, i) => `<button class="hit" data-tin="${d}">✓ ${i + 1}. Aufnahme<small>${d} Darts</small></button>`).join('')}<button class="miss" data-tin="0">✗ Nicht geschafft</button></div>`;
  else if (t.input === 'score') input = `<div class="entry"><div class="val ${tinput ? '' : 'empty'}">${tinput || '0'}</div><div class="msg">${esc(ui.msg)}</div></div>
    <div class="quick">${settings.quick.map(v => v == null ? '<span class="qempty"></span>' : `<button data-tq="${v}">${v}</button>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-td="${d}">${d}</button>`).join('')}
      <button data-tq="0">0 P.</button><button data-td="0">0</button><button data-act="tback" aria-label="Löschen">⌫</button>
      <button class="rest" data-act="tundo">↶</button><button class="ok" data-act="tok">OK</button></div>`;
  return `<main class="page tgame">${head}
    ${s.cricket ? cricketBoard(s) : ''}
    <section class="tstage">
      ${s.target ? `<div class="ttarget"><span class="muted">Ziel</span><b>${esc(s.target)}</b>${s.hint ? `<span class="muted small">${esc(s.hint)}</span>` : ''}</div>` : ''}
      ${s.big != null ? `<div class="tbig"><b>${s.big}</b><span class="muted">${s.bigLabel}</span></div>` : ''}
    </section>
    ${s.slots ? `<div class="slots tslots">${[0, 1, 2].map(i => s.slots[i] != null ? `<i class="${s.slots[i] === '✗' ? 'bad' : 'good'}">${s.slots[i]}</i>` : `<i class="empty">${i + 1}.</i>`).join('')}</div>` : ''}
    <div class="tinfo">${s.info.map(([l, v]) => `<span>${l}: <b>${v}</b></span>`).join('')}${s.last ? `<span>Zuletzt: <b>${s.last.join(' · ') || '–'}</b></span>` : ''}</div>
    <section class="input">${input}</section>
  </main>`;
}
function cricketBoard(s) {
  const { F, P, turn, scoring } = s.cricket, mk = v => ['', '/', '✕', 'Ⓧ'][Math.min(v, 3)];
  return `<section class="cboard" style="--n:${P.length}">
    <div class="crow chead"><span></span>${P.map((q, i) => `<span class="${i === turn ? 'act' : ''}"><b>${esc(q.name)}</b>${scoring ? `<em>${q.pts}</em>` : ''}</span>`).join('')}</div>
    ${F.map(f => { const closed = P.every(q => q.marks[f] >= 3); return `<div class="crow ${closed ? 'closed' : ''}"><span class="cf">${f === 25 ? 'Bull' : f}</span>${P.map((q, i) => `<span class="cm ${q.marks[f] >= 3 ? 'zu' : ''} ${i === turn ? 'act' : ''}">${mk(q.marks[f])}</span>`).join('')}</div>`; }).join('')}
  </section>`;
}
function tPush(ev) {
  tg.events.push(ev); ui.msg = ''; tinput = '';
  const s = tstate(tg);
  if (s.done && !tg.finishedAt) {
    tg.finishedAt = Date.now();
    if (!soloOnly(tg.kind, tg.opts)) { announce([], s.summary.split('·')[0]); store(K.tcur, tg); return render(); }
    const h = load(K.thist, []); const prevBest = tBest(tg.kind, tg.opts);
    h.unshift({ id: tg.id, kind: tg.kind, opts: tg.opts, at: tg.finishedAt, value: s.value, summary: s.summary, events: tg.events }); store(K.thist, h.slice(0, 500));
    announce([], (isBetter(tg.kind, s.value, prevBest?.value) && prevBest ? 'Neuer Bestwert! ' : '') + s.summary.replace(/·/g, ','));
  }
  store(K.tcur, tg); render();
}
function tInput(v) {
  const t = TRAININGS[tg.kind];
  if (t.input === 'hitmiss') return tPush({ hit: v === 'hit' });
  if (t.input === 'count') return tPush({ hits: +v });
  if (t.input === 'sdt' || t.input === 'halveit') return tPush({ m: +v });
  if (t.input === 'ladder') return tPush({ darts: +v });
}
function tScore(raw) {
  const v = Number(raw);
  if (raw === '' || !Number.isInteger(v) || v < 0 || v > 180) { ui.msg = raw === '' ? 'Erst Punkte eingeben.' : 'Mit drei Darts sind 0 bis 180 möglich.'; return render(); }
  if (IMPOSSIBLE.has(v)) { ui.msg = `${v} kann man mit drei Darts nicht werfen.`; return render(); }
  const s = tstate(tg);
  if (s.mode === 'points') { const err = s.check?.(v); if (err) { ui.msg = err; tinput = ''; return render(); } return tPush({ pts: v }); }
  tPush({ score: v });
}
function tStart(kind) {
  if (tg && !tg.finishedAt && tg.events.length && !confirm('Das laufende Training wird abgebrochen. Neu starten?')) return;
  tg = { id: 't' + Date.now().toString(36), type: 'training', kind, opts: Object.assign(topts(kind), { seed: Math.floor(Math.random() * 1e9) }), events: [], startedAt: Date.now(), finishedAt: null };
  store(K.tcur, tg); tinput = ''; ui.msg = ''; view = 'tgame'; keepAwake(); render();
}
function tUndo() {
  if (!tg || !tg.events.length) return;
  if (tg.finishedAt) { store(K.thist, load(K.thist, []).filter(x => x.id !== tg.id)); tg.finishedAt = null; }
  const gone = tg.events.pop(); if (gone?.auto) while (tg.events.at(-1)?.auto) tg.events.pop(); tinput = ''; ui.msg = ''; store(K.tcur, tg); render();
}

// ---------- Verlauf & Statistik ----------
let histGame = null;
const sv = { who: null, range: 0, more: false, allDbl: false };
const fmtDate = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ', ' + new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtDay = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
let chartPts = [];
function viewStats() {
  const hist = load(K.history, []), names = playerNames(hist);
  const head = `<header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Verlauf & Statistik</h1><span></span></header>`;
  if (!names.length) return `<main class="page">${head}<section class="card center"><p>Noch keine fertigen Spiele.</p><p class="muted">Sobald du ein Spiel zu Ende gespielt hast, siehst du hier deinen Schnitt, deine Doppelquote und alle Spiele.</p><button class="primary" data-act="newgame">Neues Spiel</button></section></main>`;
  if (!names.includes(sv.who)) sv.who = names[0];
  const since = sv.range ? Date.now() - sv.range * DAY : 0;
  const { T, bands, dbl, games } = aggregate(hist, sv.who, since);
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const tile = (v, l, sub = '') => `<div class="tile"><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const avg = T.darts ? (T.pts / T.darts * 3).toFixed(1) : '–';
  const tiles = T.games ? `<div class="tiles">
      ${tile(avg, 'Ø 3 Darts')}${tile(T.f9darts ? (T.f9pts / T.f9darts * 3).toFixed(1) : '–', 'Ø First 9')}
      ${tile(T.dd ? pct(T.hits, T.dd) + ' %' : '–', 'Check-out-Quote', T.dd ? `${T.hits} von ${T.dd}` : '')}
      ${tile(T.games, 'Spiele', `${T.wins} gewonnen (${pct(T.wins, T.games)} %)`)}${tile(T.legsWon, 'Legs gewonnen', `von ${T.legs}`)}
      ${tile(T.hi || '–', 'Höchstes Finish')}${tile(T.best ? T.best : '–', 'Bestes Leg', T.best ? 'Darts' : '')}
      ${tile(T.hiVisit || '–', 'Höchste Aufnahme')}${tile(T.n180, '180er')}${tile(T.n140, '140+')}${tile(T.n100, '100+')}
    </div>` : `<p class="muted center">In diesem Zeitraum keine Spiele.</p>`;
  // Verlauf des Schnitts
  const g = games.slice(-40);
  let chart = '';
  if (g.length >= 2) {
    const W = Math.min(Math.max(app.clientWidth - 58, 280), 900), H = 190, L = 34, R = 10, Tp = 12, B = 24;
    const vals = g.map(x => x.avg), lo0 = Math.min(...vals), hi0 = Math.max(...vals);
    const step = hi0 - lo0 > 40 ? 20 : 10, lo = Math.max(0, Math.floor((lo0 - 2) / step) * step), hi = Math.ceil((hi0 + 2) / step) * step;
    const X = i => L + (g.length === 1 ? 0 : i * (W - L - R) / (g.length - 1)), Y = v => Tp + (hi - v) * (H - Tp - B) / (hi - lo || 1);
    chartPts = g.map((x, i) => ({ x: X(i), y: Y(x.avg), t: `${fmtDay(x.at)} · Ø ${x.avg.toFixed(1)} · ${x.won ? 'gewonnen' : 'verloren'} gegen ${x.opp.map(o => o.bot ? `Dartbot Ø ${o.bot}` : o.name).join(', ')}`, id: x.id }));
    const grid = []; for (let v = lo; v <= hi; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${L - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    chart = `<section class="card"><h2>Ø pro Spiel <small>(letzte ${g.length} Spiele)</small></h2>
      <div class="chart" style="width:${W}px"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Schnitt pro Spiel von ${vals.at(0).toFixed(1)} bis ${vals.at(-1).toFixed(1)}">
        ${grid.join('')}
        <line x1="${L}" x2="${W - R}" y1="${Y(mean)}" y2="${Y(mean)}" class="mean"/><text x="${W - R}" y="${Y(mean) - 5}" class="ax" text-anchor="end">Ø ${mean.toFixed(1)}</text>
        <polyline points="${chartPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" class="ln"/>
        ${chartPts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" class="pt"/>`).join('')}
        <line class="cross" y1="${Tp}" y2="${H - B}" x1="-10" x2="-10"/><circle class="hl" r="6" cx="-10" cy="-10"/>
        <text x="${L}" y="${H - 6}" class="ax">${fmtDay(g[0].at)}</text><text x="${W - R}" y="${H - 6}" class="ax" text-anchor="end">${fmtDay(g.at(-1).at)}</text>
      </svg><div class="tip" hidden></div></div>
      <p class="muted small">Tippe auf einen Punkt für Details. Die gestrichelte Linie ist dein Schnitt in diesem Zeitraum.</p></section>`;
  }
  // Doppelquote pro Feld
  const dl = Object.entries(dbl).sort((a, b) => b[1].att - a[1].att);
  const dshow = sv.allDbl ? dl : dl.slice(0, 8);
  const dblCard = dl.length ? `<section class="card"><h2>Doppelquote pro Feld</h2>
      <div class="bars">${dshow.map(([k, v]) => `<div class="brow"><span class="bl">${k}</span><span class="bt"><i style="width:${Math.max(pct(v.hit, v.att), 1)}%"></i></span><span class="bv"><b>${pct(v.hit, v.att)} %</b> <small>${v.hit}/${v.att}</small></span></div>`).join('')}</div>
      ${dl.length > 8 ? `<button class="mini" data-act="dblall">${sv.allDbl ? 'Weniger zeigen' : `Alle ${dl.length} Felder zeigen`}</button>` : ''}
      <p class="muted small">Sortiert nach Anzahl der Versuche. Bei Eingabe pro Aufnahme zählt das Doppel, das vor der Aufnahme übrig war.</p></section>` : '';
  const bsum = Object.values(bands).reduce((a, b) => a + b, 0);
  const bandCard = bsum ? `<section class="card"><h2>Aufnahmen nach Punkten <small>(${bsum} Aufnahmen)</small></h2>
      <div class="bars">${Object.entries(bands).map(([k, v]) => `<div class="brow"><span class="bl">${k}</span><span class="bt"><i style="width:${Math.max(pct(v, bsum), v ? 1 : 0)}%"></i></span><span class="bv"><b>${pct(v, bsum)} %</b> <small>${v}</small></span></div>`).join('')}</div></section>` : '';
  const list = games.slice().reverse(), lshow = sv.more ? list : list.slice(0, 15);
  const listCard = list.length ? `<section class="card"><h2>Spiele</h2><div class="glist">${lshow.map(x => `<button class="gitem" data-hist="${x.id}">
      <span class="gtop"><span class="${x.won ? 'win' : 'loss'}">${x.won ? 'Sieg' : 'Niederlage'}</span> <span class="muted">${fmtDate(x.at)} · ${x.cfg.start}</span></span>
      <span class="gmid">${esc(x.cfg.players.map((p, j) => `${p.bot ? '🤖 ' : ''}${p.name} ${x.legs[j]}`).join(' : '))}</span>
      <span class="gavg">Ø ${x.avg.toFixed(1)}</span></button>`).join('')}</div>
      ${list.length > 15 ? `<button class="mini" data-act="histmore">${sv.more ? 'Weniger zeigen' : `Alle ${list.length} Spiele zeigen`}</button>` : ''}</section>` : '';
  return `<main class="page">${head}
    <div class="seg">${names.map(n => `<button data-who="${esc(n)}" aria-pressed="${n === sv.who}">${esc(n)}</button>`).join('')}</div>
    <div class="seg">${[[0, 'Alle'], [30, '30 Tage'], [7, '7 Tage']].map(([v, l]) => `<button data-range="${v}" aria-pressed="${sv.range === v}">${l}</button>`).join('')}</div>
    ${tiles}${chart}${dblCard}${bandCard}${listCard}
  </main>`;
}
function chartTip(e) {
  const c = e.target.closest?.('.chart'); if (!c || !chartPts.length) return;
  const svg = c.querySelector('svg'), r = svg.getBoundingClientRect(), x = e.clientX - r.left;
  let best = chartPts[0]; for (const p of chartPts) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
  const tip = c.querySelector('.tip'); tip.hidden = false; tip.textContent = best.t;
  tip.style.left = Math.min(Math.max(best.x - 110, 0), r.width - 220) + 'px'; tip.style.top = Math.max(best.y - 64, 0) + 'px';
  svg.querySelector('.cross').setAttribute('x1', best.x); svg.querySelector('.cross').setAttribute('x2', best.x);
  const h = svg.querySelector('.hl'); h.setAttribute('cx', best.x); h.setAttribute('cy', best.y);
  c.dataset.id = best.id;
}
app.addEventListener('pointermove', chartTip);
app.addEventListener('pointerdown', chartTip);
app.addEventListener('pointerleave', e => { document.querySelectorAll('.chart .tip').forEach(t => t.hidden = true); }, true);

function viewQuickEditor() {
  const sel = ui.qsel;
  const grid = `<div class="quick qedit">${settings.quick.map((v, i) => `<button data-qslot="${i}" aria-pressed="${sel === i}" class="${v == null ? 'free' : ''}" aria-label="Feld ${i + 1}">${sel === i ? (ui.qval || '–') : v ?? '+'}</button>`).join('')}</div>`;
  if (sel == null) return grid + `<div class="row"><button class="mini" data-act="quickreset">Standard wiederherstellen</button></div>`;
  return grid + `<div class="qpanel">
      <div class="entry"><div class="muted">Feld ${sel + 1}</div><div class="val ${ui.qval ? '' : 'empty'}">${ui.qval || '0'}</div><div class="msg">${esc(ui.qmsg)}</div></div>
      <div class="qpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-qd="${d}">${d}</button>`).join('')}
        <button data-act="qclear">Feld leeren</button><button data-qd="0">0</button><button data-act="qback" aria-label="Löschen">⌫</button></div>
      <div class="row wide"><button data-act="qcancel">Abbrechen</button><button class="primary" data-act="qok">Übernehmen</button></div>
    </div>`;
}
function quickPick(i) { ui.qsel = i; ui.qval = settings.quick[i] == null ? '' : String(settings.quick[i]); ui.qfresh = true; ui.qmsg = ''; render(); }
function quickSave() {
  const i = ui.qsel;
  if (ui.qval === '') { settings.quick[i] = null; }
  else {
    const v = +ui.qval;
    if (v > 180) { ui.qmsg = 'Höchstens 180'; ui.qfresh = true; return render(), false; }
    if (IMPOSSIBLE.has(v)) { ui.qfresh = true; ui.qmsg = `${v} kann man mit 3 Darts nicht werfen`; return render(), false; }
    if (settings.quick.some((x, j) => x === v && j !== i)) { ui.qfresh = true; ui.qmsg = `${v} ist schon in Feld ${settings.quick.indexOf(v) + 1}`; return render(), false; }
    settings.quick[i] = v;
  }
  saveSettings(); ui.qsel = null; ui.qmsg = ''; render(); return true;
}

function viewVoice() {
  const srcs = [['device', 'Gerätestimme'], ['own', 'Eigene Stimme']];
  if (claudeOk) srcs.push(['claude', 'Claude (rund)']);
  const src = srcs.some(x => x[0] === settings.voiceSrc) ? settings.voiceSrc : 'device';
  let body = '';
  if (src === 'device') {
    const vs = germanVoices(), cur = pickVoice();
    body = !vs.length ? `<p class="muted">Auf diesem Gerät ist keine deutsche Stimme installiert.</p>` : `
    <label>Stimme<select data-voice>${vs.map(v => `<option value="${esc(v.name)}" ${cur && v.name === cur.name ? 'selected' : ''}>${esc(v.name.replace(/^Microsoft |^Google /, ''))}${NICE.test(v.name) ? ' ★' : ''}</option>`).join('')}</select></label>
    <label>Stimmlage <span class="muted">${settings.pitch < 0.85 ? 'tief' : settings.pitch > 1.1 ? 'hoch' : 'mittel'}</span><input type="range" min="0.5" max="1.5" step="0.05" value="${settings.pitch}" data-vset="pitch"></label>
    <p class="muted">★ = besonders natürliche Stimme. Tipp: Auf dem iPhone/iPad unter Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch eine „Premium“-Stimme laden (z. B. Anna oder Markus). Am PC klingen die Edge-Stimmen „Natural“ am besten.</p>`;
  } else if (src === 'own') {
    const total = V.clipList([]).length, have = V.clipList([]).filter(c => ownKeys.has(c.key)).length;
    body = `<div class="ownstat"><b>${have}</b> von ${total} Ansagen aufgenommen${have < total ? '' : ' ✔'}</div>
    <div class="meter"><i style="width:${Math.round(have / total * 100)}%"></i></div>
    <button class="primary" data-act="record">🎙 ${have ? 'Aufnahmen bearbeiten' : 'Stimme aufnehmen'}</button>
    <p class="muted">Fehlt für eine Ansage noch eine Aufnahme, spricht so lange die Gerätestimme.</p>
    <div class="xfer"><h3>Auf ein anderes Gerät übertragen</h3>
      <div class="row"><button data-act="vexport" ${ownKeys.size ? '' : 'disabled'}>⬇ Exportieren</button><button data-act="vimport">⬆ Importieren</button></div>
      ${xmsg ? `<div class="${xmsg.err ? 'warn' : 'okmsg'}">${esc(xmsg.text)}</div>` : ''}
      <p class="muted">Exportieren speichert alle Aufnahmen in einer Datei. Die schickst du dir z. B. per AirDrop, Mail oder WhatsApp aufs andere Gerät und tippst dort auf „Importieren“. Vorhandene Aufnahmen mit gleichem Namen werden ersetzt.</p></div>`;
  } else {
    body = `<p class="muted">Eine warme, runde Stimme von Claude. Gibt es nur, solange die App über claude.ai läuft.</p>`;
  }
  return `<div class="voice">
    <div class="seg">${srcs.map(([v, l]) => `<button data-vsrc="${v}" aria-pressed="${src === v}">${l}</button>`).join('')}</div>
    ${body}
    ${src !== 'own' ? `<label>Tempo <span class="muted">${settings.rate < 0.9 ? 'ruhig' : settings.rate > 1.05 ? 'flott' : 'normal'}</span><input type="range" min="0.7" max="1.3" step="0.02" value="${settings.rate}" data-vset="rate"></label>` : ''}
    <div class="row"><button data-act="vtest">▶ Probe hören</button>${src === 'device' ? '<button class="mini" data-act="vreset">Zurücksetzen</button>' : ''}</div>
  </div>`;
}
let claudeOk = false; V.claudeVoice.then(t => { if (t) { claudeOk = true; if (view === 'settings') render(); } });

// ---------- Aufnahme-Modus für die eigene Stimme ----------
let xmsg = null; // Meldung zu Export/Import
const fileIn = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
fileIn.addEventListener('change', async () => {
  const f = fileIn.files[0]; fileIn.value = ''; if (!f) return;
  try { const n = await V.importClips(f); await refreshOwn(); xmsg = n ? { text: `${n} Aufnahmen übernommen ✔` } : { err: 1, text: 'In der Datei waren keine Aufnahmen.' }; }
  catch (e) { xmsg = { err: 1, text: e.message || 'Import hat nicht geklappt.' }; }
  render();
});
async function voiceExport(share) {
  xmsg = { text: 'Datei wird erstellt …' }; render();
  try {
    const { blob, count } = await V.exportClips();
    const name = `game-shot-stimme-${new Date().toISOString().slice(0, 10)}.json`;
    if (share && V.canShareFile(blob, name)) await V.shareFile(blob, name); else await V.saveFile(blob, name);
    xmsg = { text: `${count} Aufnahmen exportiert (${blob.size < 1e6 ? Math.ceil(blob.size / 1e3) + " KB" : (blob.size / 1e6).toFixed(1) + " MB"}) ✔` };
  } catch (e) {
    xmsg = e?.name === 'AbortError' || e?.code === 'declined' ? null : { err: 1, text: e?.code === 'host_unavailable' ? 'Hier kann die App keine Dateien speichern. Bitte im Browser oder am Computer öffnen.' : 'Export hat nicht geklappt.' };
  }
  render();
}
const rec = { i: 0, live: null, busy: false, msg: '', open: false };
app.addEventListener('toggle', e => { if (e.target.matches?.('details.allrec')) rec.open = e.target.open; }, true);
function recList() { return V.clipList(load(K.players, []).filter(n => !/^Spieler \d+$/.test(n))); }
function viewRecord() {
  const list = recList(); rec.i = Math.min(rec.i, list.length - 1);
  const c = list[rec.i], have = list.filter(x => ownKeys.has(x.key)).length, done = ownKeys.has(c.key);
  const state = rec.live ? 'Aufnahme läuft … zum Stoppen tippen' : rec.busy ? 'Wird gespeichert …' : done ? 'Aufgenommen ✔ – nochmal tippen zum Überschreiben' : 'Zum Aufnehmen tippen';
  return `<main class="page rec">
    <header class="bar"><button class="icon" data-act="recback" aria-label="Zurück">‹</button><h1>Eigene Stimme</h1><span class="muted small">${have}/${list.length}</span></header>
    <div class="meter"><i style="width:${Math.round(have / list.length * 100)}%"></i></div>
    <section class="card say">
      <div class="muted">${rec.i + 1}. von ${list.length} · Sprich:</div>
      <div class="sayit ${c.text.length > 5 ? 'long' : ''}">${esc(c.text)}</div>
      ${c.hint ? `<div class="muted">${esc(c.hint)}</div>` : ''}
    </section>
    <button class="recbtn ${rec.live ? 'live' : ''}" data-act="rectoggle" ${rec.busy ? 'disabled' : ''} aria-label="${rec.live ? 'Aufnahme stoppen' : 'Aufnahme starten'}"><span></span></button>
    <div class="center ${rec.msg ? 'warn' : 'muted'}">${esc(rec.msg || state)}</div>
    <div class="row wide"><button data-act="recprev" ${rec.i ? '' : 'disabled'}>‹ Zurück</button><button data-act="recplay" ${done ? '' : 'disabled'}>▶ Anhören</button><button data-act="recnext">Weiter ›</button></div>
    <div class="row wide"><button class="mini" data-act="recmissing">Zur nächsten fehlenden</button><button class="mini" data-act="recdel" ${done ? '' : 'disabled'}>Diese löschen</button></div>
    <details class="card allrec" ${rec.open ? 'open' : ''}><summary>Alle Ansagen (${have} von ${list.length})</summary>
      <div class="chips">${list.map((x, i) => `<button class="chip ${ownKeys.has(x.key) ? 'ok' : ''} ${i === rec.i ? 'cur' : ''}" data-rec="${i}">${esc(x.text)}</button>`).join('')}</div>
      <button class="mini danger" data-act="recclear" ${have ? '' : 'disabled'}>Alle Aufnahmen löschen</button>
    </details>
    <section class="card"><div class="xfer"><h3>Auf ein anderes Gerät übertragen</h3>
      <div class="row"><button data-act="vexport" ${ownKeys.size ? '' : 'disabled'}>⬇ Exportieren</button><button data-act="vimport">⬆ Importieren</button></div>
      ${xmsg ? `<div class="${xmsg.err ? 'warn' : 'okmsg'}">${esc(xmsg.text)}</div>` : ''}
      <p class="muted">Exportieren speichert alle Aufnahmen in einer Datei. Die schickst du dir z. B. per AirDrop, Mail oder WhatsApp aufs andere Gerät und tippst dort auf „Importieren“. Vorhandene Aufnahmen mit gleichem Namen werden ersetzt.</p></div></section>
    <p class="muted">Tipp: In ruhiger Umgebung, Handy etwa eine Handbreit vom Mund. Sprich jede Ansage so, wie ein Caller sie rufen würde. Stille vorne und hinten schneidet die App selbst ab. Spielernamen erscheinen hier, sobald sie einmal gespielt haben.</p>
  </main>`;
}
async function recToggle() {
  rec.msg = '';
  if (rec.live) {
    const r = rec.live; rec.live = null; rec.busy = true; render();
    try {
      const key = recList()[rec.i].key;
      const blob = await V.cleanUp(await r.stop());
      await V.putClip(key, blob); await refreshOwn();
      V.playClip(key);
      const list = recList(); if (rec.i < list.length - 1) rec.i++;
    } catch (e) { rec.msg = e.message === 'silent' ? 'Es war nichts zu hören. Bitte nochmal.' : 'Speichern hat nicht geklappt. Bitte nochmal.'; }
    rec.busy = false; return render();
  }
  try { V.stopAll(); V.audio(); rec.live = await V.startRecording(); }
  catch (e) { rec.msg = e.name === 'NotAllowedError' ? 'Kein Zugriff aufs Mikrofon. Bitte im Browser erlauben.' : 'Das Mikrofon ist hier nicht verfügbar. In der App mit eigener Adresse (oder installiert) geht es.'; }
  render();
}


function viewSettings() {
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Einstellungen</h1><span></span></header>
    <section class="card">
      <h2>Schnellleiste</h2>
      <p class="muted">Tippe ein Feld an und gib die neue Zahl ein. So sieht die Leiste auch beim Zählen aus.</p>
      ${viewQuickEditor()}
      <label class="tog"><input type="checkbox" data-tog="learn" ${settings.learn ? 'checked' : ''}> Lieblings-Scores dazulernen <span class="muted">(was ein Spieler oft wirft, kommt automatisch in die Leiste)</span></label>
    </section>
    <section class="card">
      <h2>Zählen</h2>
      <label class="tog"><input type="checkbox" data-tog="doubleStats" ${settings.doubleStats ? 'checked' : ''}> Darts aufs Doppel erfassen <span class="muted">(für die Check-out-Quote; fragt nur, wenn ein Doppel möglich war)</span></label>
      <label class="tog"><input type="checkbox" data-tog="voice" ${settings.voice ? 'checked' : ''}> Ansage <span class="muted">(im Spiel auch über 🔊 oben ein- und ausschalten)</span></label>
      ${viewVoice()}
      <h2>Eingabe beim Start</h2>
      <div class="seg">${[['visit', 'Pro Aufnahme'], ['dart', 'Pro Dart']].map(([v, l]) => `<button data-imode="${v}" aria-pressed="${settings.inputMode === v}">${l}</button>`).join('')}</div>
    </section>
    <p class="muted center">Alles wird nur auf diesem Gerät gespeichert. Kein Konto nötig.</p>
  </main>`;
}

// ---------- Bedienung ----------
app.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.q !== undefined) return submitScore(d.q);
  if (d.d !== undefined) { if (ui.input.length < 3) ui.input = (ui.input === '0' ? '' : ui.input) + d.d; ui.msg = ''; return render(); }
  if (d.n !== undefined) return addDart(+d.n, ui.mult);
  if (d.mult !== undefined) { ui.mult = ui.mult === +d.mult ? 1 : +d.mult; return render(); }
  if (d.dd !== undefined) {
    const pr = ui.prompt;
    return pr.type === 'bust' ? addVisit({ score: 0, darts: 3, dd: +d.dd, bust: true }) : addVisit({ score: pr.score, darts: 3, dd: +d.dd, bust: false });
  }
  if (d.fdarts !== undefined) { ui.prompt.darts = +d.fdarts; if (ui.prompt.dd > +d.fdarts) ui.prompt.dd = null; return autoFinish(); }
  if (d.fdd !== undefined) { ui.prompt.dd = +d.fdd; return autoFinish(); }
  if (d.set !== undefined) { const v = d.val; setup[d.set] = isNaN(+v) ? v : +v; return render(); }
  if (d.pdel !== undefined) { setup.players.splice(+d.pdel, 1); return render(); }
  if (d.pup !== undefined) { const i = +d.pup; [setup.players[i - 1], setup.players[i]] = [setup.players[i], setup.players[i - 1]]; return render(); }
  if (d.precent !== undefined) { if (setup.players.length < 8) setup.players.push(d.precent); return render(); }
  if (d.qslot !== undefined) {
    const i = +d.qslot;
    if (ui.qsel === i) return;
    if (ui.qsel != null && ui.qval !== String(settings.quick[ui.qsel] ?? '') && !quickSave()) return;
    return quickPick(i);
  }
  if (d.qd !== undefined) { ui.qval = ui.qfresh ? (d.qd === '0' ? '' : d.qd) : (ui.qval + d.qd).slice(0, 3); if (ui.qval === '0') ui.qval = ''; ui.qfresh = false; ui.qmsg = ''; return render(); }
  if (d.vsrc !== undefined) { settings.voiceSrc = d.vsrc; saveSettings(); render(); if (d.vsrc !== 'own' || ownKeys.size) announce(SAMPLE[0], SAMPLE[1], true); return; }
  if (d.rec !== undefined) { if (!rec.live) { rec.i = +d.rec; rec.msg = ''; } return render(); }
  if (d.tkind !== undefined) { tkind = d.tkind; view = 'tsetup'; window.scrollTo(0, 0); return render(); }
  if (d.topt !== undefined) { const all = load(K.topts, {}), o = topts(tkind), raw = d.tval; o[d.topt] = isNaN(+raw) ? raw : +raw; all[tkind] = o; store(K.topts, all); return render(); }
  if (d.tin !== undefined) return tInput(d.tin);
  if (d.tmult !== undefined) { tmult = tmult === +d.tmult ? 1 : +d.tmult; return render(); }
  if (d.cf !== undefined) { const m = +d.cf === 0 ? 1 : tmult; tmult = 1; return tPush({ f: +d.cf, m }); }
  if (d.tq !== undefined) return tScore(d.tq);
  if (d.td !== undefined) { if (tinput.length < 3) tinput = (tinput === '0' ? '' : tinput) + d.td; ui.msg = ''; return render(); }
  if (d.who !== undefined) { sv.who = d.who; return render(); }
  if (d.range !== undefined) { sv.range = +d.range; return render(); }
  if (d.hist !== undefined) { histGame = load(K.history, []).find(x => x.id === d.hist) || null; view = 'histgame'; window.scrollTo(0, 0); return render(); }
  if (d.imode !== undefined) { settings.inputMode = d.imode; saveSettings(); return render(); }
  switch (d.act) {
    case 'home': stopBot(); view = 'home'; ui.prompt = null; ui.qsel = null; return render();
    case 'resume': view = 'game'; keepAwake(); return render();
    case 'newgame': view = 'setup'; return render();
    case 'quick': { const l = load(K.last, null); if (l) { setup = l; startFromSetup(); } return; }
    case 'settings': view = 'settings'; xmsg = null; return render();
    case 'start': return startFromSetup();
    case 'pbot': setup.players.push({ bot: [...setup.players].reverse().find(isBot)?.bot || 50 }); return render();
    case 'botgo': botHold = false; return render();
    case 'padd': setup.players.push(`Spieler ${setup.players.length + 1}`); render(); app.querySelector(`[data-pname="${setup.players.length - 1}"]`)?.select(); return;
    case 'pshuffle': for (let i = setup.players.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [setup.players[i], setup.players[j]] = [setup.players[j], setup.players[i]]; } return render();
    case 'ok': return submitScore(ui.input);
    case 'back': ui.input = ui.input.slice(0, -1); return render();
    case 'bust': return askBust(st().rem[st().turn]);
    case 'rest': { const s = st(); return submitScore(String(s.rem[s.turn])); }
    case 'mode': settings.inputMode = settings.inputMode === 'dart' ? 'visit' : 'dart'; ui.darts = []; ui.input = ''; saveSettings(); return render();
    case 'undo': return undo();
    case 'finishok': return finishPrompt();
    case 'rematch': return rematch();
    case 'quickreset': settings.quick = [...DEFAULT_QUICK]; ui.qsel = null; saveSettings(); return render();
    case 'qback': ui.qval = ui.qval.slice(0, -1); ui.qfresh = false; ui.qmsg = ''; return render();
    case 'qclear': ui.qval = ''; ui.qfresh = false; return quickSave();
    case 'qcancel': ui.qsel = null; ui.qmsg = ''; return render();
    case 'qok': return quickSave();
    case 'vtest': return announce(SAMPLE[0], SAMPLE[1], true);
    case 'vexport': return voiceExport(/iPhone|iPad|Android/i.test(navigator.userAgent));
    case 'vimport': xmsg = null; fileIn.click(); return;
    case 'training': stopBot(); view = 'training'; window.scrollTo(0, 0); return render();
    case 'tstart': return tStart(tkind);
    case 'tagain': return tStart(tg.kind);
    case 'tresume': view = 'tgame'; keepAwake(); return render();
    case 'tundo': return tUndo();
    case 'tcend': { const k = 3 - tstate(tg).dartNo; for (let i = 0; i < k - 1; i++) tg.events.push({ f: 0, m: 1, auto: true }); return tPush({ f: 0, m: 1, auto: true }); }
    case 'tback': tinput = tinput.slice(0, -1); return render();
    case 'tok': return tScore(tinput);
    case 'tvhelp': view = 'tvhelp'; ui.tvmsg = ''; return render();
    case 'tvopen': return tvOpen();
    case 'tvcast': return tvCast();
    case 'tvlink': return tvLink();
    case 'tvunlink': return tvUnlink();
    case 'stats': stopBot(); view = 'stats'; histGame = null; window.scrollTo(0, 0); return render();
    case 'dblall': sv.allDbl = !sv.allDbl; return render();
    case 'histmore': sv.more = !sv.more; return render();
    case 'histagain': { const c = JSON.parse(JSON.stringify(histGame.cfg)); setup = Object.assign(setup, { players: c.players.map(p => p.bot ? { bot: p.bot } : p.name), start: c.start, inMode: c.inMode, outMode: c.outMode, legs: c.legs, sets: c.sets }); return startGame(c); }
    case 'histdel': if (confirm('Dieses Spiel aus dem Verlauf löschen?')) { store(K.history, load(K.history, []).filter(x => x.id !== histGame.id)); histGame = null; view = 'stats'; render(); } return;
    case 'mute': settings.voice = !settings.voice; saveSettings(); if (!settings.voice) V.stopAll(); return render();
    case 'record': view = 'record'; rec.msg = ''; { const l = recList(), m = l.findIndex(x => !ownKeys.has(x.key)); rec.i = m < 0 ? 0 : m; } return render();
    case 'recback': if (rec.live) return; view = 'settings'; return render();
    case 'rectoggle': return recToggle();
    case 'recprev': if (!rec.live) { rec.i--; rec.msg = ''; } return render();
    case 'recnext': if (!rec.live) { rec.i = Math.min(rec.i + 1, recList().length - 1); rec.msg = ''; } return render();
    case 'recplay': V.audio(); V.playClip(recList()[rec.i].key); return;
    case 'recmissing': { const l = recList(); const m = l.findIndex((x, i) => i > rec.i && !ownKeys.has(x.key)); const m2 = m < 0 ? l.findIndex(x => !ownKeys.has(x.key)) : m; if (m2 >= 0) rec.i = m2; else rec.msg = 'Alles aufgenommen 🎉'; return render(); }
    case 'recdel': return V.delClip(recList()[rec.i].key).then(refreshOwn).then(render);
    case 'recclear': if (confirm('Wirklich alle Aufnahmen der eigenen Stimme löschen?')) return V.clearClips().then(refreshOwn).then(render); return;
    case 'vreset': settings.voiceName = ''; settings.rate = 0.92; settings.pitch = 0.9; saveSettings(); return render();
  }
});
function autoFinish() {
  const pr = ui.prompt;
  if (pr.darts && (pr.dd || !settings.doubleStats)) return finishPrompt();
  render();
}
function finishPrompt() {
  const pr = ui.prompt;
  addVisit({ score: pr.score, darts: pr.darts || 3, dd: settings.doubleStats ? pr.dd : null, bust: false });
}
function startFromSetup() {
  setup.players = setup.players.map((n, i) => isBot(n) ? n : (n || '').trim() || `Spieler ${i + 1}`);
  const players = setup.players.map((n, i) => isBot(n) ? { name: botName(setup.players, i), bot: n.bot } : { name: n });
  startGame({ start: setup.start, inMode: setup.inMode, outMode: setup.outMode, legs: setup.legs, sets: setup.sets, players });
}
app.addEventListener('input', e => {
  if (e.target.dataset.pname !== undefined) setup.players[+e.target.dataset.pname] = e.target.value;
  if (e.target.dataset.tvcode !== undefined) { ui.tvcode = e.target.value = cleanCode(e.target.value); if (ui.tvcode.length === 4) tvLink(); }
});
app.addEventListener('change', e => {
  if (e.target.dataset.tname !== undefined) { const all = load(K.topts, {}), o = topts(tkind); o.names = o.names || []; o.names[+e.target.dataset.tname] = e.target.value; all[tkind] = o; store(K.topts, all); return; }
  if (e.target.dataset.botlvl !== undefined) { setup.players[+e.target.dataset.botlvl] = { bot: +e.target.value }; return; }
  const t = e.target.dataset.tog; if (t) { settings[t] = e.target.checked; saveSettings(); }
  if (e.target.dataset.voice !== undefined) { settings.voiceName = e.target.value; saveSettings(); deviceSay('Game Shot … und das Leg!'); }
  if (e.target.dataset.vset) { settings[e.target.dataset.vset] = +e.target.value; saveSettings(); render(); announce(['n180'], 'Hundert … achtzig!', true); }
});
document.addEventListener('keydown', e => {
  if (view === 'tgame' && tg && !tg.finishedAt && !e.target.matches('input, select')) {
    const it = TRAININGS[tg.kind].input;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return tUndo(); }
    if (it === 'score') { if (/^\d$/.test(e.key) && tinput.length < 3) { tinput += e.key; render(); } else if (e.key === 'Backspace') { tinput = tinput.slice(0, -1); render(); } else if (e.key === 'Enter') tScore(tinput); return; }
    if (it === 'hitmiss') { if (e.key === '1' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tInput('hit'); } else if (e.key === '0') tInput('miss'); return; }
    if (it === 'halveit' && tstate(tg).mode === 'points') { if (/^\d$/.test(e.key) && tinput.length < 3) { tinput += e.key; render(); } else if (e.key === 'Backspace') { tinput = tinput.slice(0, -1); render(); } else if (e.key === 'Enter') tScore(tinput); return; }
    if ((it === 'count' || it === 'sdt' || it === 'halveit') && /^[0-3]$/.test(e.key)) return tInput(e.key);
    return;
  }
  if (view === 'tvhelp' && e.key === 'Enter' && e.target.dataset.tvcode !== undefined) return tvLink();
  if (view !== 'game' || e.target.matches('input, select')) return;
  if (game.cfg.players[st().turn].bot) { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } return; }
  if (ui.prompt) { if (e.key === 'Escape') undo(); return; }
  if (settings.inputMode === 'visit') {
    if (/^\d$/.test(e.key)) { if (ui.input.length < 3) ui.input += e.key; render(); }
    else if (e.key === 'Backspace') { ui.input = ui.input.slice(0, -1); render(); }
    else if (e.key === 'Enter') submitScore(ui.input);
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});
setInterval(() => { if (ui.toast && ui.toast.until < Date.now()) { ui.toast = null; if (view === 'game') render(); } }, 400);

// Offline-Fähigkeit
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });

if (TV) startTV();
else {
  if (view === 'game') keepAwake(); render();
  const saved = load('gs-tvlink', null); if (saved) linkStart(saved);
}
