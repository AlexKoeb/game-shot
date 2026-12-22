// Farbe der App: eine Grundfarbe, daraus die helle Zweitfarbe und die Schriftfarbe auf der Farbe.
export const COLORS = [
  ['#ff5a36', 'Orange'], ['#e53935', 'Rot'], ['#ec407a', 'Pink'], ['#8e5cf7', 'Lila'], ['#2f7bf6', 'Blau'],
  ['#14b8c4', 'Türkis'], ['#22c55e', 'Grün'], ['#f5b301', 'Gold'], ['#9aa4b1', 'Silber'],
];
export const DEFAULT_COLOR = '#ff5a36';
const rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export function applyColor(h) {
  const c = rgb(h) || rgb(DEFAULT_COLOR), r = document.documentElement.style;
  const c2 = c.map(v => v + (255 - v) * .3);                                     // etwas heller
  const lum = (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255;
  r.setProperty('--accent', hex(c)); r.setProperty('--accent2', hex(c2)); r.setProperty('--accent-rgb', c.join(','));
  r.setProperty('--on-accent', lum > .62 ? '#111' : '#fff');
}

// Schriften: App-Schrift und Zahlen-Schrift (Dateien liegen in fonts/, gehen also auch offline)
const SYS = '-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,"Helvetica Neue",Arial,sans-serif';
export const APP_FONTS = [['', 'Standard'], ['Nunito', 'Rund'], ['Barlow', 'Sportlich'], ['Oswald', 'Schmal']];
export const NUM_FONTS = [['', 'Wie die App'], ['Oswald', 'Schmal'], ['Bebas Neue', 'Sport'], ['Archivo Black', 'Kräftig'], ['Orbitron', 'Anzeigetafel'], ['Nunito', 'Rund']];
const ONE_WEIGHT = ['Bebas Neue', 'Archivo Black'];
const fam = f => f ? `"${f}",${SYS}` : SYS;
let lastFonts = '';
export function applyFonts(app = '', num = '') {
  const key = app + '|' + num; if (key === lastFonts) return; lastFonts = key;
  const r = document.documentElement.style, n = num || app;
  r.setProperty('--font', fam(app)); r.setProperty('--numfont', fam(n));
  r.setProperty('--numweight', ONE_WEIGHT.includes(n) ? '400' : n === 'Oswald' ? '700' : '900');
  // Zahlen erst neu einpassen, wenn die Schrift geladen ist
  if (document.fonts) Promise.all([app, n].filter(Boolean).map(f => document.fonts.load(`700 100px "${f}"`))).then(() => dispatchEvent(new Event('resize'))).catch(() => { });
}
