// Game Shot – Verbindung per Code (wie bei Dartsliebe).
// Der TV zeigt einen 4-stelligen Code, das Eingabe-Gerät verbindet sich damit.
// Die Daten gehen direkt von Gerät zu Gerät (WebRTC). Der kostenlose PeerJS-Dienst hilft nur beim Finden.
const PEER_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const PREFIX = 'gameshot-tv-';
let lib = null;

function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!lib) lib = new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = PEER_URL; s.async = true;
    s.onload = () => window.Peer ? ok(window.Peer) : bad(new Error('peer'));
    s.onerror = () => { lib = null; s.remove(); bad(new Error('load')); };
    document.head.append(s);
  });
  return lib;
}
// Nur zum Testen: ?peerhost=localhost:9000 nimmt einen eigenen PeerJS-Server
function peerOpts() {
  const q = new URLSearchParams(location.search).get('peerhost');
  if (!q) return { debug: 0 };
  const [host, port] = q.split(':');
  return { host, port: +port || 443, path: '/', secure: false, debug: 0 };
}
const newCode = () => String(Math.floor(1000 + Math.random() * 9000));
export const cleanCode = s => String(s || '').replace(/\D/g, '').slice(0, 4);

// ---------- Allgemein: Gastgeber mit Code (TV oder Turnierleitung) ----------
// onState({ code, status: 'start' | 'wait' | 'on' | 'offline', n }), onOpen(conn), onMsg(conn, data)
export function peerHost({ prefix, key, onState, onOpen = () => { }, onMsg = () => { } }) {
  let code = null, peer = null, retry = null, dead = false;
  const conns = new Set();
  try { code = localStorage.getItem(key); } catch { }
  if (!/^\d{4}$/.test(code || '')) code = newCode();
  const save = () => { try { localStorage.setItem(key, code); } catch { } };
  const tell = status => onState({ code, status, n: conns.size });
  const again = ms => { clearTimeout(retry); if (!dead) retry = setTimeout(start, ms); };
  async function start() {
    let Peer;
    try { Peer = await loadPeer(); } catch { tell('offline'); return again(5000); }
    if (dead) return;
    try { peer?.destroy(); } catch { }
    tell('start');
    const p = peer = new Peer(prefix + code, peerOpts());
    p.on('open', () => { save(); tell(conns.size ? 'on' : 'wait'); });
    p.on('connection', c => {
      c.on('open', () => { conns.add(c); tell('on'); onOpen(c); });
      c.on('data', d => onMsg(c, d));
      const gone = () => { if (!conns.delete(c)) return; if (p === peer) tell(conns.size ? 'on' : 'wait'); };
      c.on('close', gone); c.on('error', gone);
    });
    p.on('disconnected', () => { if (p === peer && !p.destroyed && !dead) setTimeout(() => { try { p.reconnect(); } catch { again(3000); } }, 2000); });
    p.on('error', e => {
      if (p !== peer || dead) return;
      if (e.type === 'unavailable-id') { code = newCode(); return again(200); }   // Code schon vergeben → neuer Code
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(e.type)) { tell('offline'); again(5000); }
    });
  }
  start();
  const send = (c, d) => { try { if (c.open) c.send(d); } catch { } };
  return {
    get code() { return code; }, get count() { return conns.size; },
    send, broadcast(d) { conns.forEach(c => send(c, d)); },
    stop() { dead = true; clearTimeout(retry); conns.forEach(c => { try { c.close(); } catch { } }); try { peer?.destroy(); } catch { } try { localStorage.removeItem(key); } catch { } },
  };
}

// ---------- Allgemein: mit einem Code verbinden ----------
// onState(status, code): 'off' | 'connecting' | 'on' | 'notfound' | 'offline' | 'lost'
export function peerClient({ prefix, onState, onOpen = () => { }, onMsg = () => { } }) {
  let peer = null, conn = null, code = null, want = false, retry = null, timer = null;
  const tell = s => onState(s, code);
  function stop() {
    want = false; clearTimeout(retry); clearTimeout(timer);
    try { conn?.close(); } catch { } try { peer?.destroy(); } catch { }
    conn = peer = null;
  }
  async function dial() {
    clearTimeout(retry); clearTimeout(timer);
    if (!want) return;
    let Peer;
    try { Peer = await loadPeer(); } catch { tell('offline'); retry = setTimeout(dial, 5000); return; }
    if (!want) return;
    if (!peer || peer.destroyed || peer.disconnected) {
      try { peer?.destroy(); } catch { }
      peer = new Peer(peerOpts());
      peer.on('error', e => {
        if (!want) return;
        if (e.type === 'peer-unavailable') { tell('notfound'); retry = setTimeout(dial, 4000); }
        else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) { tell('offline'); try { peer?.destroy(); } catch { } peer = null; retry = setTimeout(dial, 5000); }
      });
      await new Promise(ok => { peer.on('open', ok); setTimeout(ok, 8000); });
      if (!want || !peer?.open) { if (want) { tell('offline'); retry = setTimeout(dial, 5000); } return; }
    }
    try { conn?.close(); } catch { }
    const c = conn = peer.connect(prefix + code, { reliable: true });
    timer = setTimeout(() => { if (want && c === conn && !c.open) { tell('notfound'); try { c.close(); } catch { } retry = setTimeout(dial, 4000); } }, 10000);
    c.on('open', () => { clearTimeout(timer); tell('on'); onOpen(send); });
    c.on('data', d => onMsg(d, send));
    c.on('close', () => { if (want && c === conn) { tell('lost'); retry = setTimeout(dial, 2000); } });
    c.on('error', () => { });
  }
  function send(d) { try { if (conn && conn.open) { conn.send(d); return true; } } catch { } return false; }
  return {
    connect(c) { stop(); code = cleanCode(c); want = true; tell('connecting'); dial(); },
    disconnect() { stop(); code = null; tell('off'); },
    send,
    get code() { return code; }, get open() { return !!conn?.open; },
  };
}

// ---------- TV: Code zeigen und auf Eingabe-Geräte warten ----------
export function tvHost(onData, onState) {
  return peerHost({ prefix: PREFIX, key: 'gs-tvcode', onState, onOpen: c => { try { c.send({ hello: 1 }); } catch { } }, onMsg: (c, d) => { if (typeof d === 'string') onData(d); } });
}
// ---------- Eingabe-Gerät: mit dem TV verbinden und den Spielstand schicken ----------
export function tvClient(getJson, onState) {
  return peerClient({ prefix: PREFIX, onState, onOpen: send => send(getJson()), onMsg: (d, send) => { if (d && d.hello) send(getJson()); } });
}

// ---------- Turnier mit mehreren Tablets ----------
export const CUP = 'gameshot-cup-';
