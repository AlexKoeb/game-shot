// Game Shot – Oberfläche (Startseite, Einrichtung, Zählen, Ergebnis, Einstellungen)
import { newGame, replay, evalVisit, evalDarts, avg3, avgF9, checkoutRate } from './x01.js';
import { checkoutRoute, dartLabel, IMPOSSIBLE, minDartsToFinish, onDouble } from './checkout.js';
import * as V from './voice.js';
import { botVisit, sigmaFor, BOT_LEVELS } from './bot.js';
import { aggregate, playerNames, DAY } from './stats.js';
import { renderTV } from './tv.js';
import { fitNums, fitBest, FIT } from './fit.js';
import { COLORS, DEFAULT_COLOR, applyColor, APP_FONTS, NUM_FONTS, applyFonts } from './theme.js';
import { tvHost, tvClient, cleanCode, peerHost, peerClient, CUP } from './link.js';
import * as TO from './tourney.js';
import { TRAININGS, state as tstate, optKey, optText, defaults as tdefaults, isBetter, unitOf } from './training.js';

// ---------- Speicher (nur im Browser dieses Geräts) ----------
const K = { settings: 'gs-settings', current: 'gs-current', history: 'gs-history', players: 'gs-players', usage: 'gs-usage', last: 'gs-lastcfg', tcur: 'gs-tcurrent', thist: 'gs-thistory', topts: 'gs-topts' };
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { } };

const QN = 12; // Anzahl Felder der Schnellleiste
const DEFAULT_QUICK = [26, 41, 45, 60, 81, 85, 95, 100, 121, 140, 180, null];
const settings = Object.assign({ quick: DEFAULT_QUICK, learn: true, doubleStats: true, voice: true, voiceSrc: 'device', voiceName: '', rate: 0.92, pitch: 0.9, inputMode: 'visit', tvSize: 3, gameSize: 1, color: '#ff5a36', appFont: '', numFont: '', tourTv: 'rot' }, load(K.settings, {}));
// feste Plätze: immer genau 12 Felder, leere Felder = null
settings.quick = Array.from({ length: QN }, (_, i) => { const v = settings.quick[i]; return Number.isInteger(v) && v >= 0 && v <= 180 && !IMPOSSIBLE.has(v) ? v : null; });
const saveSettings = () => store(K.settings, settings);
applyColor(settings.color); applyFonts(settings.appFont, settings.numFont);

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
    tourResult(game);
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
  const back = game.events.at(-1), who = game.cfg.players[replay({ ...game, events: game.events.slice(0, -1) }).turn].name;
  game.events.pop(); ui.input = '';
  ui.toast = { text: `↶ ${who}: ${back.bust ? 'Überworfen' : back.score} zurückgenommen`, until: Date.now() + 1600 };
  // Würfe des Dartbots mit zurücknehmen, bis wieder ein Mensch dran ist
  const humans = game.cfg.players.some(p => !p.bot);
  while (humans && game.events.length && game.cfg.players[st().turn].bot) game.events.pop();
  if (game.finishedAt) tourUnresult(game);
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
  app.innerHTML = view === 'game' ? viewGame() : view === 'result' ? viewResult() : view === 'setup' ? viewSetup() : view === 'settings' ? viewSettings() : view === 'record' ? viewRecord() : view === 'stats' ? viewStats() : view === 'training' ? viewTraining() : view === 'tsetup' ? viewTSetup() : view === 'tgame' ? viewTGame() : view === 'histgame' ? viewResult(histGame, true) : view === 'tvhelp' ? viewTvHelp() : view === 'tarch' ? viewTArch() : view === 'tarchone' ? viewTArchOne() : view === 'tnew' ? viewTNew() : view === 'tour' ? (tour ? viewTour() : isClient() ? viewCupWait() : viewHome()) : view === 'tres' && tour ? viewTRes() : view === 'tstart' && tour ? viewTStart() : viewHome();
  if (view === 'game') { fitGame(); setTimeout(maybeBot, 0); }
  cupLiveTick();
  tvSend();
}

// ---------- Zuschauer-Anzeige (zweites Fenster / Bildschirm) ----------
const TV = new URLSearchParams(location.search).has('tv');
let tvWin = null, tvConn = null, tvLastJson = '';
function tvPayload() { return { ...tvPayload0(), color: settings.color, fonts: [settings.appFont, settings.numFont] }; }
function tvPayload0() {
  const showT = view === 'tgame' || view === 'tsetup' || (view === 'training' && tg && !tg.finishedAt && tg.events.length);
  if (showT && tg) return { mode: 'training', tg };
  if (tour && (view === 'tour' || view === 'tres' || view === 'tstart')) return { mode: 'tourney', T: tour, live: liveAll(), tv: settings.tourTv };
  if (game && (view === 'game' || view === 'result' || !game.finishedAt)) return { mode: 'x01', size: settings.tvSize, club: game.cfg.tmatch && tour?.id === game.cfg.tmatch.tid ? tour.cfg.club : null, game, live: ui.bot?.darts || (settings.inputMode === 'dart' ? ui.darts : []) };
  // Turnierleitung zählt gerade nichts: TV zeigt weiter das Turnier
  if (tour && !isClient() && !tour.finishedAt) return { mode: 'tourney', T: tour, live: liveAll(), tv: settings.tourTv };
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
const TVSIZES = [[1, 'Normal'], [2, 'Groß'], [3, 'Sehr groß'], [4, 'Maximal']];
const tvSizeSeg = () => `<div class="seg">${TVSIZES.map(([v, l]) => `<button data-tvsz="${v}" aria-pressed="${settings.tvSize === v}">${l}</button>`).join('')}</div>`;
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
    <section class="card"><h2>🔢 Zahlengröße auf der Anzeige</h2>
      <p class="muted">Wie groß der Rest auf der Anzeige steht. „Maximal“ füllt den ganzen freien Platz – Namen, Legs und Schnitt bleiben gleich groß.</p>
      ${tvSizeSeg()}</section>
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
  let seen = '', busy = false, paint = () => { };
  const show = json => { if (!json || json === seen) return; seen = json; try { const d = JSON.parse(json); busy = d.mode !== 'idle'; if (d.color) applyColor(d.color); if (d.fonts) applyFonts(...d.fonts); renderTV(app, d); paint(); } catch { } };
  show(localStorage.getItem('gs-tv') || '{"mode":"idle"}');
  window.addEventListener('message', e => { if (e.data?.gs === 'tv') show(e.data.json); });
  window.addEventListener('storage', e => { if (e.key === 'gs-tv' && e.newValue) show(e.newValue); });
  try { window.opener?.postMessage({ gs: 'tvhello' }, '*'); } catch { }
  // Eigenständig geöffnet (z. B. im Browser des Smart-TV): Code zeigen und auf das Eingabe-Gerät warten
  if (!window.opener && !navigator.presentation?.receiver) {
    const badge = document.createElement('div'); badge.id = 'tvcode'; document.body.append(badge);
    // Klein in der Ecke, sobald verbunden oder schon etwas angezeigt wird
    let last = { code: '', status: 'start' };
    paint = () => {
      const { code, status } = last, small = status === 'on' || busy;
      badge.className = small ? 'small' : '';
      document.body.classList.toggle('tvwait', !small);
      badge.innerHTML = small ? (status === 'offline' ? 'offline' : `TV-Code <b>${code}</b>`)
        : status === 'offline' ? `<span>Keine Verbindung zum Internet – versuche es weiter …</span>`
        : `<span>Code am Eingabe-Gerät eingeben</span><b>${status === 'start' ? '····' : code}</b><span class="muted">Game Shot → 📺 Zuschauer-Anzeige → Mit Code verbinden</span>`;
    };
    tvHost(show, st => { last = st; paint(); });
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
    ${clubHead(club)}
    <div class="homebtns">
      ${running ? `<button class="big primary" data-act="resume">Weiterspielen<small>${esc(game.cfg.players.map(p => p.name).join(' · '))} · ${game.cfg.start}</small></button>` : ''}
      <button class="big ${running ? '' : 'primary'}" data-act="newgame">Neues Spiel<small>X01 – 301, 501, 701 …</small></button>
      ${last ? `<button class="big" data-act="quick">Schnellstart<small>${last.start} · ${esc(last.players.join(' · '))}</small></button>` : ''}
      <button class="big" data-act="training">Training<small>${Object.values(TRAININGS).map(t => t.name).join(' · ')}</small></button>
      <button class="big" data-act="tourney">🏆 Turnier<small>${tour ? (tour.finishedAt ? `${esc(tour.cfg.name)} · Sieger: ${esc(TO.nameOf(tour, TO.champion(tour)))}` : `${esc(tour.cfg.name)} · ${TO.progress(tour).done}/${TO.progress(tour).total} Spiele`) : 'Liga, Gruppen, K.-o. – mit mehreren Boards'}</small></button>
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
      <div class="rem ${s.isIn[i] && checkoutRoute(s.rem[i], cfg.outMode, 3) ? 'fin' : ''}">${cfg.inMode === 'double' && !s.isIn[i] ? `<span class="in">D-In</span>` : ''}<span class="fitn">${s.rem[i]}</span></div>
      ${finBox(s.rem[i], cfg, s.isIn[i], act)}
      <div class="pstat"><span>Ø ${avg3(sx).toFixed(1)}</span><span>${s.legDarts[i]} Darts</span></div>
      <div class="last">${s.last[i].slice(-4).map(v => `<i class="${v === 'B' ? 'bust' : ''}">${v === 'B' ? 'Überworfen' : v}</i>`).join('')}</div>
    </div>`;
  }).join('');
  const toast = ui.toast && ui.toast.until > Date.now() ? `<div class="toast">${esc(ui.toast.text)}</div>` : '';
  const only = ui.scoreOnly && !ui.prompt, fit = only || settings.gameSize > 1;
  return `<main class="game ${fit ? 'fit' : ''} ${only ? 'only' : ''} ${cfg.players.length <= 2 ? 'duo' : ''}">
    <header class="bar g"><button class="icon" data-act="${cfg.tmatch && tour ? 'tour' : 'home'}" aria-label="Pause, zurück">‹</button>
      <h1>${cfg.tmatch && tour ? `<small class="tlabel">${esc(TO.matchLabel(tour, TO.M(tour, cfg.tmatch.mid) || {}))}</small> ` : ''}${cfg.start} · ${{ double: 'DO', single: 'SO', master: 'MO' }[cfg.outMode]}${cfg.inMode === 'double' ? ' · DI' : ''} · ${cfg.sets ? `FT ${cfg.sets} Sätze à ${cfg.legs}` : `First to ${cfg.legs}`}</h1>
      <button class="icon" data-act="sizemenu" aria-pressed="${!!ui.sizeMenu}" aria-label="Zahlengröße">🔢</button>
      <button class="icon" data-act="mute" aria-pressed="${!settings.voice}" aria-label="Ansage ${settings.voice ? 'ausschalten' : 'einschalten'}">${settings.voice ? '🔊' : '🔇'}</button>
      <button class="icon" data-act="undo" aria-label="Rückgängig" ${game.events.length || ui.darts.length || ui.prompt ? '' : 'disabled'}>↶</button></header>
    <section class="board n${Math.min(cfg.players.length, 4)}">${cards}</section>
    ${settings.inputMode === 'dart' || cfg.players[p].bot ? `<div class="turnline"><b>${esc(name)}</b> wirft${route ? ` · <span class="route">${route.map(dartLabel).join(' · ')}</span>` : ''}</div>` : ''}
    ${toast}
    ${ui.sizeMenu ? viewSizeMenu() : ''}
    ${only ? `<button class="showpad" data-act="scoreonly">⌨️ Eingabe</button>` : ''}
    <section class="input" ${only ? 'hidden' : ''}>${cfg.players[p].bot ? viewBotPad(s) : ui.prompt ? viewPrompt(s) : settings.inputMode === 'dart' ? viewDartPad(s) : viewVisitPad(name)}</section>
  </main>`;
}

const GSIZES = [[1, 'Normal'], [2, 'Groß'], [3, 'Sehr groß'], [4, 'Maximal']];
function viewSizeMenu() {
  return `<div class="sizemenu"><b>Zahlengröße</b>
    <div class="seg">${GSIZES.map(([v, l]) => `<button data-gsz="${v}" aria-pressed="${settings.gameSize === v}">${l}</button>`).join('')}</div>
    <button class="${ui.scoreOnly ? 'primary' : ''}" data-act="scoreonly">${ui.scoreOnly ? '⌨️ Ziffernblock wieder zeigen' : '🖥️ Nur Zahlen zeigen (Ziffernblock ausblenden)'}</button>
    <button data-act="sizemenu">Fertig</button></div>`;
}
function fitGame() {
  if (view !== 'game' || !game) return;
  const g = document.querySelector('.game.fit');
  if (!g) return;
  const dg = String(game.cfg.start).length, k = ui.scoreOnly ? 1 : FIT[settings.gameSize] || 1;
  if (g.classList.contains('duo')) fitBest(g, '.rem', dg, k); else fitNums(g.querySelectorAll('.rem'), dg, k);
}
addEventListener('resize', fitGame);

// Restpunkte anschaulich: Balken (wie viel schon geworfen) und – wenn möglich – der Finish-Weg
function finBox(rem, cfg, isIn, act) {
  const route = isIn ? checkoutRoute(rem, cfg.outMode, 3) : null, done = Math.max(0, Math.min(1, (cfg.start - rem) / cfg.start));
  return `<div class="pfin"><div class="pbar"><i style="width:${(done * 100).toFixed(1)}%"></i></div>
    <div class="pco ${act ? 'act' : ''}">${route ? route.map(d => `<b>${dartLabel(d)}</b>`).join('') : rem > 170 || !isIn ? '' : '<span class="muted">kein Finish</span>'}</div></div>`;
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
  // Finish-Weg groß neben der Eingabe; beim Tippen: was danach übrig bliebe
  const s = st(), cfg = game.cfg, rem = s.rem[s.turn], typed = ui.input ? +ui.input : 0, after = rem - typed;
  const route = s.isIn[s.turn] ? checkoutRoute(typed && after > 1 ? after : rem, cfg.outMode, typed ? 3 : 3) : null;
  const info = ui.msg ? `<div class="msg">${esc(ui.msg)}</div>`
    : `<div class="eroute">${typed ? `<span class="muted">${after === 0 ? 'Finish!' : after < 0 || after === 1 ? 'überworfen' : `danach ${after}`}</span>` : ''}${route && !(typed && (after <= 1)) ? route.map(d => `<b>${dartLabel(d)}</b>`).join('') : !typed && rem <= 170 && s.isIn[s.turn] ? '<span class="muted">kein Finish</span>' : ''}</div>`;
  return `<div class="entry"><div class="val ${ui.input ? '' : 'empty'}">${ui.input || '0'}</div>${info}
      <button class="mini" data-act="mode" title="Eingabe pro Dart">Pro Dart</button></div>
    <div class="quick">${q.map(v => v == null ? '<span class="qempty"></span>' : `<button data-q="${v}">${v}</button>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-d="${d}">${d}</button>`).join('')}
      <button class="undo" data-act="undo" ${game.events.length ? '' : 'disabled'} aria-label="Letzte Aufnahme zurücknehmen">↶<small>Zurück</small></button><button class="zero" data-d="0">0</button>
      <button class="del" data-act="back" aria-label="Eine Ziffer löschen">⌫<small>Löschen</small></button><button class="ok" data-act="ok">OK</button></div>
    <p class="muted small center padhint">Einfach die geworfene Zahl eingeben – Finish und Überworfen erkennt die App selbst.</p>`;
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
    : g.cfg.tmatch ? `<button class="big primary" data-act="tour">Zurück zum Turnier<small>Ergebnis ist eingetragen</small></button>`
    : `<div class="row wide"><button class="big primary" data-act="rematch">Revanche</button><button class="big" data-act="newgame">Neues Spiel</button></div>`}
  </main>`;
}

// ---------- Turnier ----------
const K_TOUR = 'gs-tourney', K_TARCH = 'gs-tarchive', K_TDRAFT = 'gs-tdraft';
let tour = load(K_TOUR, null);
const tdraft = Object.assign({ name: '', players: ['', ''], mode: 'liga', start: 501, inMode: 'straight', outMode: 'double', firstTo: 2, finalTo: 0, rueck: false, groups: 2, adv: 2, koN: 4, boards: 1, estLo: 15, estHi: 25, estPause: 3, estStart: '' }, load(K_TDRAFT, {}));
// ---------- Mehrere Tablets: eine Turnierleitung, beliebig viele Board-Tablets ----------
// Die Turnierleitung hat das Turnier. Board-Tablets bekommen eine Kopie und schicken nur Aktionen (Ergebnis, Live-Stand …).
const DEV = load('gs-dev', null) || (() => { const d = Math.random().toString(36).slice(2, 7); store('gs-dev', d); return d; })();
let cupMode = load('gs-cupmode', null);   // { role: 'host' } oder { role: 'client', code }
let cup = null, cupc = null, cupRemoteLive = {};
const cupLive = {};                        // Live-Stände der Board-Tablets (nur bei der Leitung)
const isClient = () => cupMode?.role === 'client';
if (isClient()) tour = load('gs-cupmirror', null);
const saveTour = () => store(isClient() ? 'gs-cupmirror' : K_TOUR, tour);
function liveSnap(g) {
  const tm = g?.cfg.tmatch, m = tm && tour && tour.id === tm.tid && TO.M(tour, tm.mid); if (!m || g.finishedAt) return null;
  const s = replay(g), ix = id => tm.order.indexOf(id);
  return { legs: [s.legs[ix(m.a)], s.legs[ix(m.b)]], rem: [s.rem[ix(m.a)], s.rem[ix(m.b)]], in: [s.isIn[ix(m.a)], s.isIn[ix(m.b)]], turn: tm.order[s.turn] };
}
function liveAll() {
  if (isClient()) return cupRemoteLive;
  const all = { ...cupLive }, own = liveSnap(game); if (own) all[game.cfg.tmatch.mid] = own;
  return all;
}
function tAct(a) {
  if (isClient()) {
    if (a.t === 'result') { const p = load('gs-cuppending', []); p.push(a); store('gs-cuppending', p); }
    const sent = cupc?.send({ act: a });
    if (!sent && a.t !== 'live' && a.t !== 'result') { ui.ttoast = 'Keine Verbindung zur Turnierleitung – bitte kurz warten und nochmal.'; render(); }
    return;
  }
  applyAct(a); if (a.t !== 'live') saveTour(); cupPush();
}
function applyAct(a) {
  if (!tour) return;
  if ((a.t === 'claim' || a.t === 'result') && !tour.startedAt) tour.startedAt = Date.now();
  const m = a.mid != null ? TO.M(tour, a.mid) : null;
  switch (a.t) {
    case 'result':
      if (!m) return;
      if (a.gameId) {
        if (m.gameId === a.gameId && m.status === 'done') return;          // schon da
        if (m.a !== a.a || m.b !== a.b) return;                            // Spiel hat sich inzwischen geändert
        TO.setResult(tour, m, a.legs, a.stats, { gameId: a.gameId, first: a.first, dev: null });
      } else TO.setResult(tour, m, a.legs, a.keep ? m.stats : null, { ...(a.keep ? { dev: null } : { gameId: null, dev: null }), ...('first' in a ? { first: a.first } : {}) });
      delete cupLive[m.id]; break;
    case 'unresult': if (m && m.gameId === a.gameId) { Object.assign(m, { status: 'live', legs: null, stats: null, gameId: null }); TO.update(tour); } break;
    case 'reopen': if (m) { TO.reopen(tour, m); delete cupLive[m.id]; } break;
    case 'defer': if (m) { TO.deferMatch(tour, m); m.dev = null; delete cupLive[m.id]; } break;
    case 'boards': TO.setBoards(tour, a.n); break;
    case 'claim': if (m && m.status === 'live') { m.first = a.first; m.dev = a.dev; } break;
    case 'live': if (m && m.status === 'live') { if (a.snap) cupLive[m.id] = a.snap; else delete cupLive[m.id]; } break;
  }
}
let cupLastPush = '';
function cupPush() {
  if (!cup) return;
  const json = JSON.stringify({ cup: tour, live: liveAll() });
  if (json === cupLastPush) return; cupLastPush = json;
  cup.broadcast(json);
}
// Live-Stand des eigenen Turnierspiels weitergeben (Leitung: an die Tablets, Tablet: an die Leitung)
let liveLast = '';
function cupLiveTick() {
  if (!game?.cfg.tmatch || !tour) return;
  const snap = liveSnap(game), j = JSON.stringify(snap);
  if (j === liveLast) return; liveLast = j;
  if (isClient()) cupc?.send({ act: { t: 'live', mid: game.cfg.tmatch.mid, snap } }); else cupPush();
}
function cupStart() {
  cupMode = { role: 'host' }; store('gs-cupmode', cupMode);
  cup = peerHost({ prefix: CUP, key: 'gs-cupcode',
    onState: st => { ui.cup = st; if (view === 'tour') render(); },
    onOpen: c => { cupLastPush = ''; cup.send(c, JSON.stringify({ cup: tour, live: liveAll() })); },
    onMsg: (c, d) => {
      if (!d?.act) return;
      applyAct(d.act); if (d.act.t !== 'live') saveTour(); cupPush();
      if (view === 'tour' || view === 'tres') render(); else tvSend();
    } });
}
function cupStop() { cup?.stop(); cup = null; ui.cup = null; cupMode = null; store('gs-cupmode', null); render(); }
function cupJoin(code) {
  code = cleanCode(code);
  if (code.length !== 4) { ui.cupErr = 'Bitte den 4-stelligen Code der Turnierleitung eingeben.'; return render(); }
  if (game && !game.finishedAt && game.cfg.tmatch && !confirm('Hier läuft noch ein Turnierspiel. Trotzdem wechseln?')) return;
  ui.cupErr = ''; ui.cupcode = '';
  cupMode = { role: 'client', code }; store('gs-cupmode', cupMode);
  tour = load('gs-cupmirror', null); if (tour && tour._code !== code) tour = null;
  cupConnect(); view = 'tour'; render();
}
function cupConnect() {
  cupc?.disconnect();
  cupc = peerClient({ prefix: CUP,
    onState: st => { ui.cupc = st; if (['tour', 'tres', 'tstart', 'home'].includes(view)) render(); },
    onOpen: send => { load('gs-cuppending', []).forEach(a => send({ act: a })); liveLast = ''; cupLiveTick(); },
    onMsg: d => {
      let x; try { x = typeof d === 'string' ? JSON.parse(d) : d; } catch { return; }
      if (!x?.cup) return;
      tour = x.cup; tour._code = cupMode.code; cupRemoteLive = x.live || {}; saveTour();
      // Erledigte oder überholte Ergebnisse aus der Warteschlange nehmen
      store('gs-cuppending', load('gs-cuppending', []).filter(a => { const m = TO.M(tour, a.mid); return m && m.a === a.a && m.b === a.b && !(m.status === 'done' && m.gameId === a.gameId); }));
      if (['tour', 'tres', 'tstart', 'home'].includes(view)) render(); else tvSend();
    } });
  cupc.connect(cupMode.code);
}
function cupLeave() {
  if (!confirm('Turnier auf diesem Tablet verlassen? Das Turnier bei der Turnierleitung bleibt unverändert.')) return;
  cupc?.disconnect(); cupc = null; cupMode = null; store('gs-cupmode', null); store('gs-cupmirror', null); store('gs-cuppending', null);
  tour = load(K_TOUR, null); view = 'home'; render();
}
const CUPTXT = { connecting: 'Verbinde …', on: 'Verbunden ✓', notfound: 'Turnierleitung nicht gefunden – läuft sie noch? Ich versuche es weiter …', offline: 'Keine Internetverbindung – ich versuche es weiter …', lost: 'Verbindung verloren – verbinde neu …' };
const TOURTV = [['over', 'Übersicht', 'Boards klein + Tabelle/Baum'], ['big', 'Alle Boards groß', 'Rest, Legs, Finish-Weg'], ['rot', 'Abwechselnd', 'alle 20 Sekunden']];
function tourTvCard() {
  return `<section class="card"><h2>📺 Was zeigt der TV?</h2>
    <div class="seg tvsel">${TOURTV.map(([v, l, h]) => `<button data-tourtv="${v}" aria-pressed="${settings.tourTv === v}">${l}<small>${h}</small></button>`).join('')}</div>
    <p class="muted small">Gilt für den TV, der mit diesem Gerät verbunden ist (📺 Zuschauer-Anzeige). ${ui.link === 'on' ? `Verbunden mit TV ${esc(ui.linkCode || '')} ✓` : 'Noch kein TV verbunden.'}</p></section>`;
}
function cupCard() {
  if (isClient()) {
    const pend = load('gs-cuppending', []).length;
    return `<section class="card cupcard"><div class="tbh"><b>📱 Board-Tablet</b><span class="${ui.cupc === 'on' ? 'okmsg' : 'muted'}">${esc(CUPTXT[ui.cupc] || '')}</span></div>
      <p class="muted small">Verbunden mit der Turnierleitung (Code ${esc(cupMode.code)}). Ergebnisse von hier gehen automatisch dorthin.${pend ? ` <b>${pend} Ergebnis${pend > 1 ? 'se' : ''} wartet auf Verbindung.</b>` : ''}</p>
      <button class="link" data-act="cupleave">Turnier auf diesem Tablet verlassen</button></section>`;
  }
  if (cup) {
    const st = ui.cup || {};
    return `<section class="card cupcard host"><div class="tbh"><b>📱 Weitere Tablets</b><span class="muted">${st.n ? `${st.n} verbunden` : st.status === 'offline' ? 'keine Internetverbindung' : 'noch keins verbunden'}</span></div>
      <div class="cupcode">${st.status === 'start' || !st.code ? '····' : esc(st.code)}</div>
      <p class="muted small">Auf dem anderen Tablet: Game Shot → 🏆 Turnier → „Bei einem Turnier mitzählen“ → diesen Code eingeben.</p>
      <button class="link" data-act="cupstop">Keine weiteren Tablets mehr</button></section>`;
  }
  return `<button class="big" data-act="cupstart">📱 Weitere Tablets verbinden<small>z. B. ein Tablet pro Board – alle zählen ins selbe Turnier</small></button>`;
}
function viewCupJoin() {
  return `<section class="card"><h2>📱 Bei einem Turnier mitzählen</h2>
    <p class="muted small">Für ein zweites Tablet: Code von der Turnierleitung eingeben.</p>
    <div class="codein"><input data-cupcode inputmode="numeric" autocomplete="off" maxlength="4" placeholder="Code" value="${esc(ui.cupcode || '')}"><button class="primary" data-act="cupjoin">Verbinden</button></div>
    ${ui.cupErr ? `<div class="errmsg">${esc(ui.cupErr)}</div>` : ''}</section>`;
}
function viewCupWait() {
  return `<main class="page"><header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Turnier</h1><span></span></header>
    ${cupCard()}<p class="muted center">Warte auf das Turnier von der Turnierleitung …</p></main>`;
}
const saveDraft = () => store(K_TDRAFT, tdraft);
const tname = id => TO.nameOf(tour, id);
const tplayer = id => TO.P(tour, id);
const legsTxt = ft => ft === 1 ? '1 Leg' : `First to ${ft}`;
function draftPlayers() {
  return tdraft.players.map((p, i) => isBot(p) ? { name: botName(tdraft.players, i), bot: p.bot } : { name: String(p || '').trim() }).filter(p => p.name);
}
function draftCfg() {
  const { name, mode, start, inMode, outMode, firstTo, finalTo, rueck, groups, adv, koN, boards } = tdraft;
  return { name: name.trim(), mode, start, inMode, outMode, firstTo, finalTo: mode === 'liga' ? 0 : finalTo, rueck, groups, adv, koN, boards };
}
function tseg(key, vals, label = v => v) {
  return `<div class="seg">${vals.map(v => `<button data-tdk="${key}" data-tdv="${v}" aria-pressed="${tdraft[key] === v}">${label(v)}</button>`).join('')}</div>`;
}
// ---------- Verein & Logo (für jeden Verein frei einstellbar) ----------
let club = Object.assign({ name: '', logo: '' }, load('gs-club', {}));
const clubLogo = (c, cls = '') => c?.logo && /^data:image\//.test(c.logo) ? `<img class="clublogo ${cls}" src="${c.logo}" alt="${esc(c.name || 'Logo')}">` : '';
function clubHead(c) { return c && (c.logo || c.name) ? `<div class="tclub">${clubLogo(c)}${c.name ? `<span>${esc(c.name)}</span>` : ''}</div>` : ''; }
function clubCard() {
  return `<section class="card"><h2>Verein & Logo</h2>
    <div class="clubrow"><div class="clubpic">${clubLogo(club) || '<span class="muted">kein Logo</span>'}</div>
      <div class="clubin"><input data-clubname value="${esc(club.name)}" maxlength="40" placeholder="Name des Vereins / der Kneipe">
        <div class="row"><button data-act="clublogo">${club.logo ? 'Anderes Logo' : 'Logo hochladen'}</button>${club.logo ? '<button data-act="clubnologo">Entfernen</button>' : ''}</div></div></div>
    ${ui.clubmsg ? `<div class="errmsg">${esc(ui.clubmsg)}</div>` : ''}
    <p class="muted small">Erscheint im Turnier, auf den Board-Tablets und am TV. Bild als PNG oder JPG, wird automatisch verkleinert.</p></section>`;
}
function saveClub() {
  store('gs-club', club);
  if (tour && !isClient()) { tour.cfg.club = { ...club }; saveTour(); cupPush(); }
}
const logoIn = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
logoIn.addEventListener('change', async () => {
  const f = logoIn.files[0]; logoIn.value = ''; if (!f) return;
  ui.clubmsg = '';
  try {
    const url = URL.createObjectURL(f), img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const k = Math.min(1, 240 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    let data = cv.toDataURL('image/webp', 0.85); if (!data.startsWith('data:image/webp')) data = cv.toDataURL('image/png');
    club.logo = data; saveClub();
  } catch { ui.clubmsg = 'Das Bild konnte nicht gelesen werden. Bitte ein PNG oder JPG nehmen.'; }
  render();
});

// ---------- Zeitschätzung beim Einrichten ----------
function estCard(cfg, n) {
  const d = tdraft, lo = Math.max(1, Math.min(d.estLo, d.estHi)), hi = Math.max(1, d.estLo, d.estHi), pause = Math.max(0, d.estPause);
  const a = TO.estimate(cfg, n, lo, pause), b = TO.estimate(cfg, n, hi, pause);
  const range = TO.fmtDur(a.total) === TO.fmtDur(b.total) ? TO.fmtDur(a.total) : `${TO.fmtDur(a.total).replace(' Std.', '')} – ${TO.fmtDur(b.total)}`;
  const parts = [];
  if (cfg.mode !== 'ko') parts.push(`${cfg.mode === 'liga' ? 'Spiele' : cfg.mode === 'gruppen' ? 'Gruppenphase' : 'Liga'}: <b>${a.ligaGames}</b> Spiele, ca. ${TO.fmtDur(a.liga)} – ${TO.fmtDur(b.liga)}`);
  if (cfg.mode !== 'liga') parts.push(`K.-o.: <b>${a.koGames}</b> Spiele, ca. ${TO.fmtDur(a.ko)} – ${TO.fmtDur(b.ko)}`);
  const free = cfg.boards > Math.floor(n / 2) ? `<div class="warnmsg">Bei ${n} Spielern laufen höchstens ${Math.floor(n / 2)} Spiele gleichzeitig – ${cfg.boards - Math.floor(n / 2)} Board${cfg.boards - Math.floor(n / 2) > 1 ? 's bleiben' : ' bleibt'} frei.</div>` : '';
  return `<section class="card est"><h2>⏱ Zeitschätzung</h2>
    <div class="estbig">${range}</div>
    ${/^\d\d:\d\d$/.test(d.estStart) ? `<div class="center">Ende ca. <b>${TO.fmtClock(d.estStart, a.total)} – ${TO.fmtClock(d.estStart, b.total)} Uhr</b></div>` : ''}
    <p class="muted small">${parts.join('<br>')}<br>Bis zu ${a.par} Spiele gleichzeitig.</p>${free}
    <div class="estin">
      <label><div>Minuten pro Spiel<small>bei First to 2, 501</small></div><span><input type="number" inputmode="numeric" min="3" max="90" data-tdnum="estLo" value="${lo}"> – <input type="number" inputmode="numeric" min="3" max="90" data-tdnum="estHi" value="${hi}"></span></label>
      <label><div>Pause pro Board<small>Minuten bis zum nächsten Spiel</small></div><span><input type="number" inputmode="numeric" min="0" max="30" data-tdnum="estPause" value="${pause}"></span></label>
      <label><div>Beginn<small>für die Uhrzeit vom Ende</small></div><span><input type="time" data-tdtime value="${esc(d.estStart)}"></span></label>
    </div></section>`;
}
// Während des Turniers: Restzeit nach dem bisherigen Tempo, vorher nach der Planung
function tourEta(T) {
  const pr = TO.progress(T); if (T.finishedAt || !pr.total) return '';
  const left = pr.total - pr.done;
  if (pr.done >= 3 && T.startedAt) {
    const per = (Date.now() - T.startedAt) / 6e4 / pr.done, rest = left * per, end = new Date(Date.now() + rest * 6e4);
    return `⏱ noch ca. ${TO.fmtDur(rest)} · Ende ca. ${String(end.getHours()).padStart(2, '0')}:${String(Math.round(end.getMinutes() / 5) * 5 % 60).padStart(2, '0')} Uhr`;
  }
  const e = T.cfg.est; if (!e) return '';
  const a = TO.estimate(T.cfg, T.players.length, e.lo, e.pause).total, b = TO.estimate(T.cfg, T.players.length, e.hi, e.pause).total;
  return `⏱ geplant: ${TO.fmtDur(a)} – ${TO.fmtDur(b)}`;
}

function viewTNew() {
  const pl = draftPlayers(), cfg = draftCfg(), err = TO.checkSetup(cfg, pl.length);
  const names = pl.map(p => p.name), dupl = names.find((n, i) => names.indexOf(n) !== i);
  const recent = load(K.players, []).filter(n => !tdraft.players.includes(n)).slice(0, 16);
  let info = '';
  if (!err) { const T = TO.createTourney(cfg, pl, 1); const pr = TO.progress(T); info = `${pl.length} Spieler · ${pr.total} Spiele${T.cfg.size ? ` · K.-o. mit ${T.cfg.size}` : ''}`; }
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Turnier einrichten</h1><span></span></header>
    ${viewCupJoin()}
    ${load(K_TARCH, []).length ? `<button class="big" data-act="tarch">📚 Frühere Turniere<small>${load(K_TARCH, []).length} gespeichert – ansehen oder nochmal so anlegen</small></button>` : ''}
    <section class="card"><h2>Name des Turniers</h2><input data-tdname value="${esc(tdraft.name)}" maxlength="40" placeholder="z. B. Neujahrsturnier"></section>
    <section class="card">
      <h2>Spieler <small>(${pl.length})</small></h2>
      <ol class="plist">${tdraft.players.map((p, i) => `<li>${isBot(p)
        ? `<div class="botrow"><span class="botname">🤖 ${botName(tdraft.players, i)}</span><label class="botlvl">Ø <select data-tdbot="${i}">${BOT_LEVELS.map(l => `<option value="${l}" ${l === p.bot ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>`
        : `<input data-tdp="${i}" value="${esc(p)}" maxlength="20" placeholder="Name ${i + 1}" aria-label="Name Spieler ${i + 1}">`}
        <button class="icon" data-tdpdel="${i}" aria-label="Entfernen">✕</button></li>`).join('')}</ol>
      <div class="row"><button data-act="tdpadd">+ Spieler</button><button data-act="tdpbot">+ 🤖 Dartbot</button></div>
      ${recent.length ? `<div class="chips"><span class="muted">Zuletzt:</span>${recent.map(n => `<button class="chip" data-tdrecent="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
      <details class="bulk"><summary>Viele Namen auf einmal eintragen</summary>
        <textarea id="tdbulk" rows="5" placeholder="Ein Name pro Zeile (oder mit Komma getrennt)"></textarea>
        <button data-act="tdbulk">Namen übernehmen</button></details>
      ${dupl ? `<div class="errmsg">„${esc(dupl)}“ steht doppelt drin – bitte unterscheidbar machen.</div>` : ''}
    </section>
    <section class="card">
      <h2>Modus</h2>${tseg('mode', Object.keys(TO.MODES), v => TO.MODES[v].name)}
      <p class="muted small">${TO.MODES[tdraft.mode].help}</p>
      ${tdraft.mode === 'gruppen' ? `<h2>Gruppen</h2>${tseg('groups', [2, 3, 4, 6, 8])}<h2>Pro Gruppe weiter</h2>${tseg('adv', [1, 2, 4], v => v === 1 ? 'nur Gruppensieger' : `die besten ${v}`)}` : ''}
      ${tdraft.mode === 'ligako' ? `<h2>In die K.-o.-Runde kommen</h2>${tseg('koN', [2, 4, 8, 16], v => v === 2 ? 'Top 2 (nur Finale)' : `Top ${v}`)}` : ''}
      ${tdraft.mode === 'liga' || tdraft.mode === 'gruppen' || tdraft.mode === 'ligako' ? `<label class="tog"><input type="checkbox" data-tdtog="rueck" ${tdraft.rueck ? 'checked' : ''}> Hin- und Rückspiel</label>` : ''}
    </section>
    <section class="card">
      <h2>Startpunkte</h2>${tseg('start', [301, 501, 701])}
      <h2>Check-out</h2>${tseg('outMode', ['double', 'single', 'master'], v => ({ double: 'Double Out', single: 'Single Out', master: 'Master Out' }[v]))}
      <h2>Check-in</h2>${tseg('inMode', ['straight', 'double'], v => v === 'double' ? 'Double In' : 'Straight In')}
      <h2>Legs pro Spiel</h2>${tseg('firstTo', [1, 2, 3, 4, 5], legsTxt)}
      ${tdraft.mode !== 'liga' ? `<h2>Finale</h2>${tseg('finalTo', [0, 2, 3, 4, 5, 6, 7], v => v ? legsTxt(v) : 'wie die anderen')}` : ''}
    </section>
    <section class="card"><h2>Boards (Dartscheiben)</h2>${tseg('boards', [1, 2, 3, 4, 5, 6, 8])}
      <p class="muted small">Gespielt wird gleichzeitig auf allen Boards. Die Spiele werden automatisch verteilt.</p></section>
    ${err ? '' : estCard({ ...cfg, size: 0 }, pl.length)}
    ${clubCard()}
    ${err ? `<div class="errmsg center">${esc(err)}</div>` : `<p class="muted center">${info}</p>`}
    <button class="big primary" data-act="tcreate" ${err || dupl ? 'disabled' : ''}>Turnier starten</button>
  </main>`;
}
function tCreate() {
  const pl = draftPlayers(), cfg = draftCfg();
  if (TO.checkSetup(cfg, pl.length)) return render();
  if (tour && !tour.finishedAt && !confirm('Das laufende Turnier wird beendet und archiviert. Neues Turnier starten?')) return;
  if (tour) tArchive();
  tour = TO.createTourney({ ...cfg, name: cfg.name || 'Turnier', club: { ...club }, est: { lo: Math.min(tdraft.estLo, tdraft.estHi), hi: Math.max(tdraft.estLo, tdraft.estHi), pause: tdraft.estPause } }, pl, Math.floor(Math.random() * 1e9));
  const recent = load(K.players, []); store(K.players, [...new Set([...pl.filter(p => !p.bot).map(p => p.name), ...recent])].slice(0, 30));
  saveTour(); cupPush(); ui.ttab = 'boards'; view = 'tour'; window.scrollTo(0, 0); render();
}
function tArchive() { const a = load(K_TARCH, []); a.unshift(tour); store(K_TARCH, a.slice(0, 20)); tour = null; saveTour(); }

// Läuft gerade ein Turnierspiel auf diesem Gerät?
const countingHere = m => game && !game.finishedAt && game.cfg.tmatch?.tid === tour?.id && game.cfg.tmatch.mid === m.id;
function vs(m) { return `<span class="tvs"><b>${esc(tname(m.a))}</b><i>gegen</i><b>${esc(tname(m.b))}</b></span>`; }
function resTxt(m) { return m.status === 'done' && m.legs ? `<b class="tres">${m.legs[0]} : ${m.legs[1]}</b>` : ''; }
let tRO = false, tArchId = null;
function viewTArch() {
  const a = load(K_TARCH, []);
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="tourney" aria-label="Zurück">‹</button><h1>📚 Frühere Turniere</h1><span></span></header>
    ${a.length ? a.map(T => { const w = TO.champion(T), pr = TO.progress(T); return `<button class="big tarchrow" data-tarch="${esc(T.id)}">
      <span class="tah">${T.cfg.club?.logo ? clubLogo(T.cfg.club, 'mini') : ''}<b>${esc(T.cfg.name || 'Turnier')}</b><span class="muted">${fmtDate(T.finishedAt || T.createdAt).split(',')[0]}</span></span>
      <small>${w != null ? `🏆 ${esc(TO.nameOf(T, w))}` : `nicht beendet (${pr.done}/${pr.total} Spiele)`} · ${T.players.length} Spieler · ${TO.MODES[T.cfg.mode].name}</small></button>`; }).join('')
    : '<p class="muted center">Noch keine früheren Turniere. Ein Turnier kommt hierher, sobald du ein neues anlegst oder es beendest.</p>'}
    <p class="muted small center">Gespeichert werden die letzten 20 Turniere auf diesem Gerät.</p>
  </main>`;
}
function viewTArchOne() {
  const T = load(K_TARCH, []).find(x => x.id === tArchId); if (!T) { view = 'tarch'; return viewTArch(); }
  const keep = tour; tour = T; tRO = true;
  try { return viewTour(); } finally { tour = keep; tRO = false; }
}
function tArchCopy() {
  const T = load(K_TARCH, []).find(x => x.id === tArchId); if (!T) return;
  const c = T.cfg;
  Object.assign(tdraft, { name: c.name || '', mode: c.mode, start: c.start, inMode: c.inMode, outMode: c.outMode, firstTo: c.firstTo, finalTo: c.finalTo || 0, rueck: !!c.rueck, groups: c.groups, adv: c.adv, koN: c.koN, boards: c.boards,
    players: T.players.map(p => p.bot ? { bot: p.bot } : p.name) });
  if (c.est) Object.assign(tdraft, { estLo: c.est.lo, estHi: c.est.hi, estPause: c.est.pause });
  saveDraft(); view = 'tnew'; window.scrollTo(0, 0); render();
}   // Archiv: nur ansehen
function tMatchRow(m) {
  const done = m.status === 'done', bye = m.a === TO.BYE || m.b === TO.BYE;
  const wA = done && m.legs[0] > m.legs[1], wB = done && m.legs[1] > m.legs[0];
  return `<button class="tmrow ${done ? 'done' : ''} ${m.status === 'live' ? 'live' : ''}" ${TO.playable(m) && !tRO ? `data-tres="${m.id}"` : 'disabled'}>
    <span class="tml">${esc(TO.matchLabel(tour, m))}${m.status === 'live' ? ` · <em>${esc(TO.boardName(tour, m.board))}</em>` : ''}</span>
    <span class="tmn ${wA ? 'w' : ''}">${esc(tname(m.a))}</span><span class="tmr">${done ? `${m.legs[0]} : ${m.legs[1]}` : bye ? 'Freilos' : '–'}</span><span class="tmn r ${wB ? 'w' : ''}">${esc(tname(m.b))}</span></button>`;
}
function tStandTable(rows, adv = 0) {
  const st = rows.some(r => r.darts);
  return `<div class="tablewrap"><table class="stand"><thead><tr><th>#</th><th class="l">Spieler</th><th>Sp</th><th>S</th><th>N</th><th>Legs</th><th>Pkt</th>${st ? '<th>Ø</th>' : ''}</tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${adv && i < adv ? 'adv' : ''}"><td>${i + 1}</td><td class="l">${r.p.bot ? '🤖 ' : ''}${esc(r.p.name)}</td><td>${r.sp}</td><td>${r.s}</td><td>${r.n}</td><td>${r.lw}:${r.ll}</td><td><b>${r.pts}</b>${r.byH2H ? '<sup title="direkter Vergleich">dV</sup>' : ''}</td>${st ? `<td>${r.darts ? r.avg.toFixed(1) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>
    ${rows.some(r => r.byH2H) ? '<p class="muted small">dV = bei Punktgleichheit entscheidet der direkte Vergleich</p>' : ''}`;
}
function tBracket() {
  const T = tour, R = Math.log2(T.cfg.size), ko = T.matches.filter(TO.isKO);
  return `<div class="bracket">${Array.from({ length: R }, (_, r) => `<div class="bcol"><h3>${TO.koName(T, r)}</h3><div class="bms">
    ${ko.filter(m => m.kr === r).sort((x, y) => x.slot - y.slot).map(m => {
      const done = m.status === 'done', w = TO.koWinner(m);
      const line = (id, l) => `<div class="bp ${w != null && w === id && id !== TO.BYE ? 'w' : ''} ${id === TO.BYE ? 'bye' : ''}"><span>${esc(tname(id))}</span><b>${done ? l : ''}</b></div>`;
      return `<button class="bm ${m.status}" ${TO.playable(m) && !tRO ? `data-tres="${m.id}"` : 'disabled'}>${line(m.a, m.legs?.[0])}${line(m.b, m.legs?.[1])}</button>`;
    }).join('')}</div></div>`).join('')}</div>`;
}
function viewTour() {
  const T = tour, md = T.cfg.mode, pr = TO.progress(T), champ = TO.champion(T);
  const tabs = [...(tRO ? [] : [['boards', 'Boards']]), ...(md === 'ko' ? [] : [['table', md === 'gruppen' ? 'Gruppen' : 'Tabelle']]), ...(md === 'liga' ? [] : [['tree', 'Turnierbaum']]), ['bull', 'Ausbullen'], ['all', 'Alle Spiele']];
  const tab = tabs.some(([k]) => k === ui.ttab) ? ui.ttab : tabs[0][0];
  let body = '';
  if (tab === 'boards') {
    const live = T.matches.filter(m => m.status === 'live'), next = TO.queue(T).slice(0, 8);
    body = `${Array.from({ length: T.cfg.boards }, (_, i) => {
      const b = i + 1, m = live.find(x => x.board === b);
      if (!m) return `<section class="card tboard free"><div class="tbh"><b>${esc(TO.boardName(T, b))}</b><span class="muted">frei</span></div>${champ == null ? '<p class="muted small">Wartet, bis Spieler frei sind.</p>' : ''}</section>`;
      const here = countingHere(m), lv = liveAll()[m.id], other = m.dev && m.dev !== DEV && !here;
      return `<section class="card tboard"><div class="tbh"><b>${esc(TO.boardName(T, b))}</b><span class="muted">${esc(TO.matchLabel(T, m))} · ${legsTxt(TO.ftOf(T, m))}</span></div>
        ${vs(m)}
        ${lv ? `<div class="tlive">Legs <b>${lv.legs[0]} : ${lv.legs[1]}</b> · Rest <b>${lv.rem[0]}</b> – <b>${lv.rem[1]}</b></div>` : ''}
        ${other ? `<div class="muted small center">📱 wird an einem anderen Tablet gezählt</div>` : ''}
        <div class="row wide">${here ? `<button class="primary" data-act="resume">▶ Weiter zählen</button>` : `<button class="${other ? '' : 'primary'}" data-tplay="${m.id}">▶ ${other ? 'Doch hier zählen' : 'Hier zählen'}</button>`}<button data-tres="${m.id}">Ergebnis eintragen</button></div>
        ${here ? '' : `<button class="link" data-tdefer="${m.id}">Später spielen</button>`}</section>`;
    }).join('')}
    ${isClient() ? '' : `<div class="row tbcount"><span class="muted">Boards:</span><button class="icon" data-act="tbminus" aria-label="Board weniger">−</button><b>${T.cfg.boards}</b><button class="icon" data-act="tbplus" aria-label="Board mehr">+</button></div>`}
    ${next.length ? `<section class="card"><h2>Als Nächstes</h2>${next.map(tMatchRow).join('')}</section>` : ''}`;
  } else if (tab === 'table') {
    body = md === 'gruppen' ? T.groups.map((g, i) => `<section class="card"><h2>${TO.groupName(i)}</h2>${tStandTable(TO.standings(T, g), T.cfg.adv)}</section>`).join('')
      : `<section class="card">${tStandTable(TO.standings(T), md === 'ligako' ? T.cfg.size : 0)}</section>`;
    body += `<p class="muted small center">Sieg = 2 Punkte. Bei Punktgleichheit zählt zuerst der direkte Vergleich (nur die Spiele der Punktgleichen untereinander), dann die Leg-Differenz, die gewonnenen Legs und der Schnitt.${md !== 'liga' ? ' Grün = kommt weiter.' : ''}</p>`;
  } else if (tab === 'bull') {
    const bt = TO.bullTable(T), k = TO.bullKing(T), real = T.matches.filter(m => TO.playable(m) && (m.status === 'done' || m.status === 'live')), rec = real.filter(m => m.first != null).length;
    body = `<section class="card">${k ? `<div class="bullking"><div class="bkb">🎯</div><div><div class="muted small">Ausbull-König${k.names.length > 1 ? ' (gleichauf)' : ''}</div><div class="wname">${k.names.map(esc).join(' & ')}</div><div class="muted small">${k.w}× das Ausbullen gewonnen</div></div></div>` : '<p class="muted">Noch kein Ausbullen erfasst.</p>'}
      <div class="tablewrap"><table class="stand"><thead><tr><th>#</th><th class="l">Spieler</th><th>Gewonnen</th><th>Ausgebullt</th><th>Quote</th></tr></thead><tbody>
      ${bt.filter(x => x.n).map((x, i) => `<tr class="${k && x.w === k.w ? 'adv' : ''}"><td>${i + 1}</td><td class="l">${x.p.bot ? '🤖 ' : ''}${esc(x.p.name)}</td><td><b>${x.w}</b></td><td>${x.n}</td><td>${Math.round(x.w / x.n * 100)} %</td></tr>`).join('')}</tbody></table></div></section>
      <p class="muted small center">Erfasst wird es beim Zählen („Wer hat das Ausbullen gewonnen?“) oder beim Ergebnis-Eintragen. Bisher bei ${rec} von ${real.length} Spielen.</p>`;
  } else if (tab === 'tree') {
    body = `${!T.koSeeds ? `<p class="muted center">Der Turnierbaum füllt sich, sobald die ${md === 'gruppen' ? 'Gruppenspiele' : 'Ligaspiele'} fertig sind.</p>` : ''}<section class="card scrollx">${tBracket()}</section>`;
  } else {
    const groups = [];
    for (const m of T.matches) { if (m.a === TO.BYE || m.b === TO.BYE) continue; const k = TO.isKO(m) ? TO.koName(T, m.kr) : `Runde ${m.round}`; let g = groups.find(x => x.k === k); if (!g) groups.push(g = { k, ms: [] }); g.ms.push(m); }
    body = groups.map(g => `<section class="card"><h2>${esc(g.k)}</h2>${g.ms.map(tMatchRow).join('')}</section>`).join('') + '<p class="muted small center">Tippe auf ein Spiel, um das Ergebnis einzutragen oder zu ändern.</p>';
  }
  return `<main class="page tour">
    <header class="bar"><button class="icon" data-act="${tRO ? 'tarch' : 'home'}" aria-label="Zurück">‹</button><h1>${esc(T.cfg.name || 'Turnier')}</h1><span class="small muted">${tRO ? fmtDate(T.finishedAt || T.createdAt).split(',')[0] : `${pr.done}/${pr.total}`}</span></header>
    ${clubHead(T.cfg.club)}
    <div class="tprog"><i style="width:${pr.total ? pr.done / pr.total * 100 : 0}%"></i></div>
    <p class="muted small center">${TO.MODES[md].name} · ${T.cfg.start} · ${({ double: 'Double Out', single: 'Single Out', master: 'Master Out' })[T.cfg.outMode]} · ${legsTxt(T.cfg.firstTo)}${T.cfg.finalTo ? ` · Finale ${legsTxt(T.cfg.finalTo)}` : ''}${!tRO && tourEta(T) ? `<br>${tourEta(T)}` : ''}${tRO ? `<br>${T.players.length} Spieler${T.startedAt && T.finishedAt ? ` · Dauer ${TO.fmtDur((T.finishedAt - T.startedAt) / 6e4)}` : ''}${!T.finishedAt ? ' · nicht zu Ende gespielt' : ''}` : ''}</p>
    ${champ != null ? `<section class="winner"><div class="cup">🏆</div><div class="muted">Turniersieger</div><div class="wname">${esc(tname(champ))}</div>${(k => k ? `<div class="muted">🎯 Ausbull-König: <b>${k.names.map(esc).join(' & ')}</b> (${k.w}×)</div>` : '')(TO.bullKing(T))}</section>` : ''}
    ${ui.ttoast ? `<div class="okmsg center">${esc(ui.ttoast)}</div>` : ''}
    <nav class="tabs">${tabs.map(([k, l]) => `<button data-ttab="${k}" aria-pressed="${k === tab}">${l}</button>`).join('')}</nav>
    ${body}
    ${tRO ? `<div class="row wide"><button class="big primary" data-act="tarchcopy">Nochmal so anlegen<small>gleiche Spieler und Einstellungen</small></button><button class="big" data-act="tarchdel">Löschen</button></div>`
    : `${isClient() ? '' : tourTvCard()}${cupCard()}<button class="big ghost" data-act="tarch">📚 Frühere Turniere<small>${load(K_TARCH, []).length} gespeichert</small></button>`}
    ${isClient() || tRO ? '' : `<button class="big ghost" data-act="tend">${champ != null ? 'Neues Turnier' : 'Turnier beenden …'}</button>`}
  </main>`;
}

// Ergebnis eintragen / ändern
function viewTRes() {
  const T = tour, m = TO.M(T, ui.tm.mid); if (!m) { view = 'tour'; return viewTour(); }
  const ft = TO.ftOf(T, m), sel = ui.tm.legs, ok = sel[0] != null && sel[1] != null && (sel[0] === ft) !== (sel[1] === ft);
  const pick = i => `<div class="seg">${Array.from({ length: ft + 1 }, (_, v) => `<button data-tleg="${i}" data-tlv="${v}" aria-pressed="${sel[i] === v}">${v}</button>`).join('')}</div>`;
  const g = m.gameId ? load(K.history, []).find(x => x.id === m.gameId) : null;
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="tour" aria-label="Zurück">‹</button><h1>Ergebnis</h1><span></span></header>
    <p class="muted center">${esc(TO.matchLabel(T, m))} · ${legsTxt(ft)}</p>
    <section class="card"><h2>${esc(tname(m.a))} – gewonnene Legs</h2>${pick(0)}<h2>${esc(tname(m.b))} – gewonnene Legs</h2>${pick(1)}
      ${sel[0] != null && sel[1] != null && !ok ? `<div class="errmsg">Genau einer muss ${ft} Leg${ft > 1 ? 's' : ''} haben.</div>` : ''}</section>
    <section class="card"><h2>🎯 Ausbullen gewonnen</h2><p class="muted small">Für die Ausbull-Wertung (Ausbull-König).</p>
      <div class="seg">${[[m.a, tname(m.a)], [m.b, tname(m.b)], [null, 'nicht erfasst']].map(([v, l]) => `<button data-tbull="${v ?? ''}" aria-pressed="${(ui.tm.first ?? null) === v}">${esc(l)}</button>`).join('')}</div></section>
    ${g ? `<p class="muted small center">Gezählt mit Game Shot · Ø ${(m.stats.pts[0] / Math.max(1, m.stats.darts[0]) * 3).toFixed(1)} / ${(m.stats.pts[1] / Math.max(1, m.stats.darts[1]) * 3).toFixed(1)} · <button class="link" data-hist="${g.id}">Statistik ansehen</button></p>` : ''}
    <button class="big primary" data-act="tressave" ${ok ? '' : 'disabled'}>Speichern</button>
    ${m.status === 'done' ? `<button class="big ghost" data-act="tresclear">Ergebnis löschen</button>` : ''}
  </main>`;
}
function tResSave() {
  const m = TO.M(tour, ui.tm.mid), legs = ui.tm.legs.slice();
  const keep = m.status === 'done' && m.legs && m.legs[0] === legs[0] && m.legs[1] === legs[1];
  if (!keep && TO.isKO(m) && m.status === 'done' && nextStarted(m) && !confirm('Die nächste K.-o.-Runde hat schon begonnen. Ändert sich der Sieger, wird das folgende Spiel zurückgesetzt. Trotzdem ändern?')) return;
  tAct({ t: 'result', mid: m.id, legs, keep, first: ui.tm.first ?? null });
  view = 'tour'; render();
}
function nextStarted(m) { const nx = tour.matches.find(x => TO.isKO(x) && x.kr === m.kr + 1 && x.slot === Math.floor(m.slot / 2)); return nx && nx.status === 'done'; }

// Spiel am Gerät zählen
function viewTStart() {
  const m = TO.M(tour, ui.tm.mid);
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="tour" aria-label="Zurück">‹</button><h1>${esc(TO.boardName(tour, m.board))}</h1><span></span></header>
    <p class="muted center">${esc(TO.matchLabel(tour, m))} · ${legsTxt(TO.ftOf(tour, m))}</p>
    <section class="card"><h2>Wer hat das Ausbullen gewonnen?</h2><p class="muted small">Der Gewinner wirft im ersten Leg zuerst.</p>
      <div class="row wide"><button class="big primary" data-tfirst="${m.a}">${esc(tname(m.a))}</button><button class="big primary" data-tfirst="${m.b}">${esc(tname(m.b))}</button></div></section>
  </main>`;
}
function tPlay(mid) {
  const m = TO.M(tour, mid), pa = tplayer(m.a), pb = tplayer(m.b);
  if (pa.bot && pb.bot) return tSimulate(m);
  ui.tm = { mid }; view = 'tstart'; render();
}
function tBegin(first) {
  const m = TO.M(tour, ui.tm.mid);
  if (game && !game.finishedAt && game.events.length && !countingHere(m) && !confirm('Ein anderes Spiel läuft noch und wird abgebrochen. Trotzdem starten?')) return;
  const order = first === m.b ? [m.b, m.a] : [m.a, m.b];
  tAct({ t: 'claim', mid: m.id, first: order[0], dev: DEV });
  startGame({ start: tour.cfg.start, inMode: tour.cfg.inMode, outMode: tour.cfg.outMode, legs: TO.ftOf(tour, m), sets: 0,
    players: order.map(id => { const p = tplayer(id); return p.bot ? { name: p.name, bot: p.bot } : { name: p.name }; }),
    tmatch: { tid: tour.id, mid: m.id, order }, tlabel: `${tour.cfg.name ? tour.cfg.name + ' · ' : ''}${TO.matchLabel(tour, m)} · ${TO.boardName(tour, m.board)}` });
}
// Spiel fertig gezählt → Ergebnis ins Turnier
function tourResult(g) {
  const tm = g.cfg.tmatch; if (!tm || !tour || tour.id !== tm.tid) return;
  const m = TO.M(tour, tm.mid); if (!m || m.a == null) return;
  const s = replay(g), ix = id => tm.order.indexOf(id), two = f => [f(ix(m.a)), f(ix(m.b))];
  const legs = two(i => s.totalLegs[i]);
  tAct({ t: 'result', mid: m.id, a: m.a, b: m.b, legs, stats: { pts: two(i => s.stats[i].pts), darts: two(i => s.stats[i].darts), n180: two(i => s.stats[i].n180), hi: two(i => s.stats[i].hi) }, gameId: g.id, first: tm.order[0] });
  return legs;
}
// Rückgängig nach Spielende: Ergebnis wieder aus dem Turnier nehmen
function tourUnresult(g) {
  const tm = g.cfg.tmatch; if (!tm || !tour || tour.id !== tm.tid) return;
  const m = TO.M(tour, tm.mid); if (!m || m.gameId !== g.id) return;
  tAct({ t: 'unresult', mid: m.id, gameId: g.id });
}
// Dartbot gegen Dartbot: sofort ausspielen
function tSimulate(m) {
  const order = Math.random() < 0.5 ? [m.a, m.b] : [m.b, m.a];
  const g = newGame({ start: tour.cfg.start, inMode: tour.cfg.inMode, outMode: tour.cfg.outMode, legs: TO.ftOf(tour, m), sets: 0, players: order.map(id => ({ name: tplayer(id).name, bot: tplayer(id).bot })), tmatch: { tid: tour.id, mid: m.id, order } });
  for (let guard = 0; guard < 3000; guard++) {
    const s = replay(g); if (s.winner !== null) break;
    const pl = g.cfg.players[s.turn], darts = botVisit(s.rem[s.turn], g.cfg, s.isIn[s.turn], sigmaFor(pl.bot)), r = evalDarts(s, g.cfg, darts);
    g.events.push({ score: r.score, darts: r.darts, dd: g.cfg.outMode !== 'single' ? r.dd : null, bust: r.bust, d: darts.slice(0, r.darts) });
  }
  g.finishedAt = Date.now();
  const legs = tourResult(g) || ['?', '?']; ui.ttoast = `🤖 ${TO.nameOf(tour, m.a)} – ${TO.nameOf(tour, m.b)}: ${legs[0]} : ${legs[1]}`;
  render();
}

// ---------- Training ----------
let tg = load(K.tcur, null), tkind = 'atc', tinput = '';
const soloOnly = (kind, o) => kind === 'killer' ? false : kind !== 'cricket' || (o.n || 1) === 1;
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
      ${s.cricket ? cricketBoard(s) : s.killer ? killerBoard(s) : ''}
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
  else if (t.input === 'catch') input = `<div class="tlabel">Ausgecheckt?</div><div class="tbtns four"><button class="hit" data-tin="3" ${s.twoOk ? '' : 'disabled'}>✓ mit 2 Darts<small>${s.twoOk ? '3 Punkte' : 'mit 2 nicht möglich'}</small></button><button class="hit" data-tin="2">✓ mit 3 Darts<small>2 Punkte</small></button><button class="hit" data-tin="1">✓ mit 4–6 Darts<small>1 Punkt</small></button><button class="miss" data-tin="0">✗ Nicht geschafft<small>0 Punkte</small></button></div>`;
  else if (t.input === 'killer') { const { P } = s.killer; input = `<div class="tlabel">Welches Doppel getroffen? (Dart ${s.dartNo + 1} von 3)</div><div class="kpad">${P.map((q, i) => q.lives > 0 ? `<button class="${i === s.killer.turn ? 'own' : ''}" data-kt="${i}"><b>D${q.num}</b><small>${esc(q.name)}</small></button>` : '').join('')}<button class="miss" data-kt="-1">✗ Daneben</button></div>`; }
  else if (t.input === 'ladder') input = `<div class="tlabel">Ausgecheckt?</div><div class="tbtns four">${[3, 6, 9].map((d, i) => `<button class="hit" data-tin="${d}">✓ ${i + 1}. Aufnahme<small>${d} Darts</small></button>`).join('')}<button class="miss" data-tin="0">✗ Nicht geschafft</button></div>`;
  else if (t.input === 'score') input = `<div class="entry"><div class="val ${tinput ? '' : 'empty'}">${tinput || '0'}</div><div class="msg">${esc(ui.msg)}</div></div>
    <div class="quick">${settings.quick.map(v => v == null ? '<span class="qempty"></span>' : `<button data-tq="${v}">${v}</button>`).join('')}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-td="${d}">${d}</button>`).join('')}
      <button data-tq="0">0 P.</button><button data-td="0">0</button><button data-act="tback" aria-label="Löschen">⌫</button>
      <button class="rest" data-act="tundo">↶</button><button class="ok" data-act="tok">OK</button></div>`;
  return `<main class="page tgame">${head}
    ${s.cricket ? cricketBoard(s) : s.killer ? killerBoard(s) : ''}
    <section class="tstage">
      ${s.target ? `<div class="ttarget"><span class="muted">Ziel</span><b>${esc(s.target)}</b>${s.hint ? `<span class="muted small">${esc(s.hint)}</span>` : ''}</div>` : ''}
      ${s.big != null ? `<div class="tbig"><b>${s.big}</b><span class="muted">${s.bigLabel}</span></div>` : ''}
    </section>
    ${s.slots ? `<div class="slots tslots">${[0, 1, 2].map(i => s.slots[i] != null ? `<i class="${s.slots[i] === '✗' ? 'bad' : 'good'}">${s.slots[i]}</i>` : `<i class="empty">${i + 1}.</i>`).join('')}</div>` : ''}
    ${s.note ? `<div class="tnote">${esc(s.note)}</div>` : ''}
    <div class="tinfo">${s.info.map(([l, v]) => `<span>${l}: <b>${esc(String(v))}</b></span>`).join('')}${s.last ? `<span>Zuletzt: <b>${s.last.join(' · ') || '–'}</b></span>` : ''}</div>
    <section class="input">${input}</section>
  </main>`;
}
function killerBoard(s) {
  const { P, turn, L } = s.killer;
  return `<section class="kboard">${P.map((q, i) => `<div class="kp ${i === turn && !s.done ? 'act' : ''} ${q.lives <= 0 ? 'out' : ''}">
    <b class="kn">D${q.num}</b><span class="kname">${esc(q.name)}${q.killer && q.lives > 0 ? ' <em>🔪 Killer</em>' : ''}</span>
    <span class="klives">${q.lives > 0 ? '❤️'.repeat(q.lives) + '<i>' + '🤍'.repeat(L - q.lives) + '</i>' : 'raus'}</span></div>`).join('')}</section>`;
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
  if (t.input === 'catch') return tPush({ pts: +v });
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


function colorPicker() {
  const own = !COLORS.some(([c]) => c === settings.color);
  return `<div class="swatches">${COLORS.map(([c, n]) => `<button style="--sw:${c}" data-color="${c}" aria-pressed="${settings.color === c}" title="${n}" aria-label="${n}"></button>`).join('')}
    <label class="own ${own ? 'on' : ''}" title="Eigene Farbe" style="${own ? `background:${esc(settings.color)}` : ''}">${own ? '' : '+'}<input type="color" data-owncolor value="${esc(settings.color)}" aria-label="Eigene Farbe wählen"></label></div>
    <p class="muted small">„+“ = eigene Farbe frei wählen.${settings.color !== DEFAULT_COLOR ? ' <button class="link" data-color="' + DEFAULT_COLOR + '">Zurück auf Orange</button>' : ''}</p>`;
}
function setColor(c) { settings.color = c; saveSettings(); applyColor(c); render(); }
function viewSettings() {
  return `<main class="page">
    <header class="bar"><button class="icon" data-act="home" aria-label="Zurück">‹</button><h1>Einstellungen</h1><span></span></header>
    ${clubCard()}
    <section class="card"><h2>🎨 Farbe der App</h2><p class="muted">Zum Beispiel in den Vereinsfarben. Die Zuschauer-Anzeige am TV übernimmt die Farbe.</p>
      ${colorPicker()}</section>
    <section class="card"><h2>🔤 Schrift</h2>
      <p class="muted">Schrift der App</p>
      <div class="fontpick">${APP_FONTS.map(([f, l]) => `<button data-appfont="${f}" aria-pressed="${settings.appFont === f}"><b style="font-family:${f ? `'${f}',` : ''}var(--font0)">Game Shot</b><small>${l}</small></button>`).join('')}</div>
      <p class="muted">Schrift der Zahlen (Restpunkte)</p>
      <div class="fontpick">${NUM_FONTS.map(([f, l]) => `<button data-numfont="${f}" aria-pressed="${settings.numFont === f}"><b style="font-family:${f ? `'${f}',` : ''}var(--font);font-weight:${['Bebas Neue', 'Archivo Black'].includes(f) ? 400 : 900}">501</b><small>${l}</small></button>`).join('')}</div>
      <p class="muted small">Gilt auch für die Zuschauer-Anzeige am TV. Schmale Schriften machen die Zahlen bei „Maximal“ noch größer.</p></section>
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
    <section class="card"><h2>📺 Zahlengröße auf der Anzeige</h2><p class="muted">Für TV oder Tablet an der Wand: „Maximal“ macht den Rest so groß wie der Platz erlaubt.</p>${tvSizeSeg()}</section>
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
  if (d.kt !== undefined && view === 'tgame' && tg && !tg.finishedAt) return tPush({ t: +d.kt });
  if (d.tarch !== undefined) { tArchId = d.tarch; ui.ttab = ''; view = 'tarchone'; window.scrollTo(0, 0); return render(); }
  if (d.tdk !== undefined) { const v = d.tdv; tdraft[d.tdk] = isNaN(+v) ? v : +v; saveDraft(); return render(); }
  if (d.tdpdel !== undefined) { tdraft.players.splice(+d.tdpdel, 1); if (!tdraft.players.length) tdraft.players.push(''); saveDraft(); return render(); }
  if (d.tdrecent !== undefined) { const i = tdraft.players.findIndex(p => p === ''); if (i >= 0) tdraft.players[i] = d.tdrecent; else tdraft.players.push(d.tdrecent); saveDraft(); return render(); }
  if (d.ttab !== undefined) { ui.ttab = d.ttab; ui.ttoast = ''; return render(); }
  if (d.tplay !== undefined) return tPlay(+d.tplay);
  if (d.tfirst !== undefined) return tBegin(+d.tfirst);
  if (d.tdefer !== undefined) { tAct({ t: 'defer', mid: +d.tdefer }); return render(); }
  if (d.tbull !== undefined && view === 'tres') { ui.tm.first = d.tbull === '' ? null : +d.tbull; return render(); }
  if (d.tres !== undefined) { const m = TO.M(tour, +d.tres); ui.tm = { mid: m.id, legs: m.legs ? m.legs.slice() : [null, null], first: m.first ?? null }; view = 'tres'; window.scrollTo(0, 0); return render(); }
  if (d.tleg !== undefined) { const ft = TO.ftOf(tour, TO.M(tour, ui.tm.mid)), i = +d.tleg, v = +d.tlv; ui.tm.legs[i] = v; if (v < ft && ui.tm.legs[1 - i] == null) ui.tm.legs[1 - i] = ft; else if (v === ft && ui.tm.legs[1 - i] === ft) ui.tm.legs[1 - i] = null; return render(); }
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
  if (d.tourtv !== undefined) { settings.tourTv = d.tourtv; saveSettings(); return render(); }
  if (d.color !== undefined) return setColor(d.color);
  if (d.appfont !== undefined) { settings.appFont = d.appfont; saveSettings(); applyFonts(settings.appFont, settings.numFont); return render(); }
  if (d.numfont !== undefined) { settings.numFont = d.numfont; saveSettings(); applyFonts(settings.appFont, settings.numFont); return render(); }
  if (d.gsz !== undefined) { settings.gameSize = +d.gsz; saveSettings(); return render(); }
  if (d.tvsz !== undefined) { settings.tvSize = +d.tvsz; saveSettings(); return render(); }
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
    case 'tourney': stopBot(); view = tour || isClient() ? 'tour' : 'tnew'; ui.ttoast = ''; window.scrollTo(0, 0); return render();
    case 'tour': stopBot(); view = tour ? 'tour' : 'home'; return render();
    case 'tdpadd': tdraft.players.push(''); saveDraft(); render(); app.querySelector(`[data-tdp="${tdraft.players.length - 1}"]`)?.focus(); return;
    case 'tdpbot': tdraft.players.push({ bot: [...tdraft.players].reverse().find(isBot)?.bot || 50 }); saveDraft(); return render();
    case 'tdbulk': { const add = (app.querySelector('#tdbulk')?.value || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 20));
      tdraft.players = [...tdraft.players.filter(p => isBot(p) || String(p).trim()), ...add]; if (!tdraft.players.length) tdraft.players.push(''); saveDraft(); return render(); }
    case 'tcreate': return tCreate();
    case 'tarch': view = 'tarch'; window.scrollTo(0, 0); return render();
    case 'tarchcopy': return tArchCopy();
    case 'tarchdel': if (confirm('Dieses Turnier endgültig löschen?')) { store(K_TARCH, load(K_TARCH, []).filter(x => x.id !== tArchId)); view = 'tarch'; render(); } return;
    case 'tend': if (tour.finishedAt || confirm('Turnier beenden? Es wird archiviert und du kannst ein neues anlegen.')) { tArchive(); view = 'tnew'; window.scrollTo(0, 0); render(); } return;
    case 'tbminus': tAct({ t: 'boards', n: tour.cfg.boards - 1 }); return render();
    case 'tbplus': tAct({ t: 'boards', n: tour.cfg.boards + 1 }); return render();
    case 'cupstart': cupStart(); return render();
    case 'clublogo': logoIn.click(); return;
    case 'clubnologo': club.logo = ''; saveClub(); return render();
    case 'cupstop': if (confirm('Verbindung zu den anderen Tablets beenden?')) cupStop(); return;
    case 'cupjoin': return cupJoin(ui.cupcode || app.querySelector('[data-cupcode]')?.value);
    case 'cupleave': return cupLeave();
    case 'tressave': return tResSave();
    case 'tresclear': if (confirm('Ergebnis löschen? Das Spiel kommt wieder in die Warteschlange.')) { tAct({ t: 'reopen', mid: ui.tm.mid }); view = 'tour'; render(); } return;
    case 'tvunlink': return tvUnlink();
    case 'stats': stopBot(); view = 'stats'; histGame = null; window.scrollTo(0, 0); return render();
    case 'dblall': sv.allDbl = !sv.allDbl; return render();
    case 'histmore': sv.more = !sv.more; return render();
    case 'histagain': { const c = JSON.parse(JSON.stringify(histGame.cfg)); setup = Object.assign(setup, { players: c.players.map(p => p.bot ? { bot: p.bot } : p.name), start: c.start, inMode: c.inMode, outMode: c.outMode, legs: c.legs, sets: c.sets }); return startGame(c); }
    case 'histdel': if (confirm('Dieses Spiel aus dem Verlauf löschen?')) { store(K.history, load(K.history, []).filter(x => x.id !== histGame.id)); histGame = null; view = 'stats'; render(); } return;
    case 'sizemenu': ui.sizeMenu = !ui.sizeMenu; return render();
    case 'scoreonly': ui.scoreOnly = !ui.scoreOnly; ui.sizeMenu = false; return render();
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
  if (e.target.dataset.cupcode !== undefined) { ui.cupcode = e.target.value = cleanCode(e.target.value); if (ui.cupcode.length === 4) cupJoin(ui.cupcode); return; }
  if (e.target.dataset.clubname !== undefined) { club.name = e.target.value; store('gs-club', club); return; }
  if (e.target.dataset.tdname !== undefined) { tdraft.name = e.target.value; saveDraft(); }
  if (e.target.dataset.tdp !== undefined) { tdraft.players[+e.target.dataset.tdp] = e.target.value; saveDraft(); }
  if (e.target.dataset.tvcode !== undefined) { ui.tvcode = e.target.value = cleanCode(e.target.value); if (ui.tvcode.length === 4) tvLink(); }
});
app.addEventListener('change', e => {
  if (e.target.dataset.tname !== undefined) { const all = load(K.topts, {}), o = topts(tkind); o.names = o.names || []; o.names[+e.target.dataset.tname] = e.target.value; all[tkind] = o; store(K.topts, all); return; }
  if (e.target.dataset.tdp !== undefined) return render();
  if (e.target.dataset.clubname !== undefined) { saveClub(); return render(); }
  if (e.target.dataset.tdnum !== undefined) { const v = Math.round(+e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 120) tdraft[e.target.dataset.tdnum] = v; saveDraft(); return render(); }
  if (e.target.dataset.tdtime !== undefined) { tdraft.estStart = e.target.value; saveDraft(); return render(); }
  if (e.target.dataset.tdbot !== undefined) { tdraft.players[+e.target.dataset.tdbot] = { bot: +e.target.value }; saveDraft(); return; }
  if (e.target.dataset.tdtog !== undefined) { tdraft[e.target.dataset.tdtog] = e.target.checked; saveDraft(); return render(); }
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
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // Neue Version da → einmal neu laden (Spielstand liegt gespeichert, geht also nicht verloren)
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => { }); setInterval(() => r.update().catch(() => { }), 30 * 60e3); }).catch(() => { });
}

if (TV) startTV();
else {
  if (view === 'game') keepAwake(); render();
  const saved = load('gs-tvlink', null); if (saved) linkStart(saved);
  if (cupMode?.role === 'host' && tour) cupStart(); else if (isClient()) cupConnect();
}

app.addEventListener('input', e => { if (e.target.dataset?.owncolor !== undefined) { settings.color = e.target.value; applyColor(settings.color); } });
app.addEventListener('change', e => { if (e.target.dataset?.owncolor !== undefined) setColor(e.target.value); });
