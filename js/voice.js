// Game Shot – Ansage: Gerätestimme, eigene aufgenommene Stimme oder Claude-Stimme (nur in der claude.ai-Vorschau)
import { IMPOSSIBLE } from './checkout.js';

// ---------- Zahlen in Worten (als Sprechhilfe beim Aufnehmen) ----------
const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
export function numWords(n) {
  if (n >= 100) return 'hundert' + (n > 100 ? numWords(n - 100) : '');
  if (n < 20) return ONES[n];
  const o = n % 10, t = TENS[Math.floor(n / 10)];
  return o ? (o === 1 ? 'ein' : ONES[o]) + 'und' + t : t;
}

// ---------- Was man aufnehmen kann ----------
export const PHRASES = [
  { key: 'leg', text: 'Game Shot – und das Leg!' },
  { key: 'match', text: 'Game Shot – und das Match!' },
  { key: 'require', text: 'du brauchst …', hint: 'ruhig, wie vor einer Zahl' },
  { key: 'bust', text: 'Überworfen!' },
  { key: 'nopoints', text: 'Keine Punkte!' },
];
export function clipList(names = []) {
  const nums = [];
  for (let n = 1; n <= 180; n++) if (!IMPOSSIBLE.has(n)) nums.push({ key: 'n' + n, text: String(n), hint: numWords(n) + (n === 180 ? ' – schön lang ziehen!' : '') });
  const ppl = [...new Set(names.map(s => (s || '').trim()).filter(Boolean))].map(s => ({ key: 'name:' + s, text: s, hint: 'Spielername', name: true }));
  return [...PHRASES, ...ppl, ...nums];
}

// ---------- Speicher für Aufnahmen (IndexedDB, nur auf diesem Gerät) ----------
let dbp = null;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('gs-voice', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('clips', mode); const q = fn(t.objectStore('clips')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
export const clipKeys = async () => { try { return new Set(await tx('readonly', s => s.getAllKeys())); } catch { return new Set(); } };
const getClip = key => tx('readonly', s => s.get(key));
export const putClip = (key, blob) => { buffers.delete(key); return tx('readwrite', s => s.put(blob, key)); };
export const delClip = key => { buffers.delete(key); return tx('readwrite', s => s.delete(key)); };
export const clearClips = () => { buffers.clear(); return tx('readwrite', s => s.clear()); };

// ---------- Abspielen ----------
let ctx = null;
export function audio() { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
const buffers = new Map();
async function buffer(key) {
  if (buffers.has(key)) return buffers.get(key);
  const blob = await getClip(key); if (!blob) return null;
  const b = await audio().decodeAudioData(await blob.arrayBuffer()); buffers.set(key, b); return b;
}
let playing = []; let seq = 0;
export function stopAll() {
  seq++; playing.forEach(s => { try { s.stop(); } catch { } }); playing = [];
  try { speechSynthesis.cancel(); } catch { }
  claudeTts?.stop?.();
}
export async function playKeys(keys) {
  const my = ++seq; const bufs = [];
  for (const k of keys) { const b = await buffer(k); if (b) bufs.push(b); }
  if (my !== seq) return;
  playing.forEach(s => { try { s.stop(); } catch { } }); playing = [];
  const c = audio(); let t = c.currentTime + 0.03;
  for (const b of bufs) { const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(t); playing.push(s); t += b.duration + 0.12; }
}
export const playClip = key => playKeys([key]);

// ---------- Aufnehmen ----------
export async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('nomedia');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } });
  const rec = new MediaRecorder(stream); const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.start();
  try { navigator.storage?.persist?.(); } catch { }
  return {
    stop: () => new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); }; rec.stop(); }),
  };
}
// Stille vorne/hinten abschneiden, gleich laut machen, als kleine WAV-Datei (mono, 24 kHz) speichern
export async function cleanUp(blob) {
  const src = await audio().decodeAudioData(await blob.arrayBuffer());
  const rate = 24000, len = Math.max(1, Math.ceil(src.duration * rate));
  const off = new OfflineAudioContext(1, len, rate); const s = off.createBufferSource(); s.buffer = src; s.connect(off.destination); s.start();
  const d = (await off.startRendering()).getChannelData(0);
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.01) throw new Error('silent');
  const win = Math.round(rate * 0.02), thr = Math.max(0.012, peak * 0.08);
  const loud = i => { let m = 0; for (let j = i; j < Math.min(d.length, i + win); j++) m = Math.max(m, Math.abs(d[j])); return m > thr; };
  let a = 0; while (a < d.length && !loud(a)) a += win;
  let b = d.length - win; while (b > a && !loud(b)) b -= win;
  a = Math.max(0, a - Math.round(rate * 0.05)); b = Math.min(d.length, b + win + Math.round(rate * 0.12));
  const g = 0.9 / peak, out = d.slice(a, b).map(v => v * g);
  const fade = Math.min(out.length >> 1, Math.round(rate * 0.01));
  for (let i = 0; i < fade; i++) { out[i] *= i / fade; out[out.length - 1 - i] *= i / fade; }
  return wav(out, rate);
}
function wav(f, rate) {
  const buf = new ArrayBuffer(44 + f.length * 2), v = new DataView(buf); let p = 0;
  const str = s => { for (const c of s) v.setUint8(p++, c.charCodeAt(0)); }, u32 = x => { v.setUint32(p, x, true); p += 4; }, u16 = x => { v.setUint16(p, x, true); p += 2; };
  str('RIFF'); u32(36 + f.length * 2); str('WAVEfmt '); u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16); str('data'); u32(f.length * 2);
  for (const x of f) { v.setInt16(p, Math.max(-1, Math.min(1, x)) * 0x7fff, true); p += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}

// ---------- Claude-Stimme „rund“ (gibt es nur, wenn die App als claude.ai-Vorschau läuft) ----------
let claudeTts = null;
export const claudeVoice = (async () => {
  try {
    for (let i = 0; i < 30 && !window.claude?.use; i++) await new Promise(r => setTimeout(r, 100));
    if (!window.claude?.use) return null;
    claudeTts = await window.claude.use('tts'); return claudeTts;
  } catch { return null; }
})();
export function sayClaude(text, rate = 1) {
  if (!claudeTts) return false;
  claudeTts.speak(text, { voice: 'rounded', language: 'de', rate: Math.max(0.7, Math.min(1.5, rate)) }).catch(() => { });
  return true;
}

// ---------- Übertragen auf ein anderes Gerät: alle Aufnahmen als eine Datei ----------
const KEY_OK = /^(leg|match|require|bust|nopoints|n\d{1,3}|name:[^\n]{1,40})$/;
const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export async function exportClips() {
  const d = await db();
  const all = await new Promise((res, rej) => { const out = []; const t = d.transaction('clips'); const c = t.objectStore('clips').openCursor(); c.onsuccess = () => { const r = c.result; if (r) { out.push([r.key, r.value]); r.continue(); } }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); });
  const clips = {}; for (const [k, v] of all) clips[k] = { type: v.type || 'audio/wav', data: await b64(v) };
  const json = JSON.stringify({ app: 'game-shot', kind: 'stimme', version: 1, created: new Date().toISOString(), count: all.length, clips });
  return { blob: new Blob([json], { type: 'application/json' }), count: all.length };
}
export async function importClips(file) {
  if (file.size > 60e6) throw new Error('Die Datei ist zu groß.');
  let j; try { j = JSON.parse(await file.text()); } catch { throw new Error('Das ist keine Stimmen-Datei von Game Shot.'); }
  if (j?.app !== 'game-shot' || j.kind !== 'stimme' || typeof j.clips !== 'object') throw new Error('Das ist keine Stimmen-Datei von Game Shot.');
  let n = 0;
  for (const [k, v] of Object.entries(j.clips)) {
    if (!KEY_OK.test(k) || typeof v?.data !== 'string' || !/^audio\//.test(v.type || '')) continue;
    try { const bin = atob(v.data); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); await putClip(k, new Blob([u], { type: v.type })); n++; } catch { }
  }
  try { navigator.storage?.persist?.(); } catch { }
  return n;
}
// Datei speichern: claude.ai-Vorschau → downloads-Funktion, sonst normaler Download
let dl = null; (async () => { try { for (let i = 0; i < 30 && !window.claude?.use; i++) await new Promise(r => setTimeout(r, 100)); dl = window.claude?.use ? await window.claude.use('downloads') : null; } catch { } })();
export async function saveFile(blob, filename) {
  if (dl) { await dl.save({ filename, data: blob }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function canShareFile(blob, name) { try { return !!navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] }); } catch { return false; } }
export const shareFile = (blob, name) => navigator.share({ files: [new File([blob], name, { type: blob.type })], title: 'Game Shot – eigene Stimme' });
