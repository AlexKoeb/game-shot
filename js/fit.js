// Zahl so groß machen, wie der Kasten erlaubt. els: Kästen (flex:1), darin ein <span class="fitn"> mit der Zahl.
// k: Anteil vom Maximum (0.75 … 1). Nie kleiner als die normale CSS-Größe, nie größer als der Platz.
// Gemessen wird die echte Höhe der Ziffern (jede Schrift sitzt anders in ihrer Zeile) – so wird nichts abgeschnitten
// und die Zahl kann trotzdem den ganzen Platz nutzen.
const cv = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
function glyph(sp) {
  const cs = getComputedStyle(sp);
  if (!cv) return null;
  cv.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
  const m = cv.measureText('0123456789');
  if (!(m.actualBoundingBoxAscent > 0) || !(m.fontBoundingBoxAscent > 0)) return null;
  // Lage der Ziffern in einer Zeile mit line-height:1 (Angaben je 100px Schriftgröße)
  const base = (100 - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
  const top = base - m.actualBoundingBoxAscent, bot = base + m.actualBoundingBoxDescent;
  return { h: bot - top, mid: (top + bot) / 2 };
}
export function fitNums(els, digits, k = 1) {
  els = [...els]; if (!els.length) return 0;
  let fs = Infinity, base = 0, g = null;
  for (const el of els) {
    el.style.fontSize = ''; base = Math.max(base, parseFloat(getComputedStyle(el).fontSize) || 0);
    const sp = el.querySelector('.fitn'); if (!sp) continue;
    const keep = sp.textContent;
    el.style.fontSize = '100px'; sp.textContent = '8'.repeat(digits);
    g = g || glyph(sp);
    const w = sp.offsetWidth, h = g ? g.h : sp.offsetHeight, extra = [...el.children].filter(c => c !== sp).reduce((a, c) => a + c.offsetWidth, 0);
    const W = el.clientWidth - extra, H = el.clientHeight;
    sp.textContent = keep;
    if (w && h && W > 0 && H > 0) fs = Math.min(fs, 100 * Math.min(W * .96 / w, H * .94 / h));
  }
  if (!isFinite(fs)) { els.forEach(el => el.style.fontSize = ''); return 0; }
  const px = Math.max(20, Math.floor(Math.min(fs, Math.max(base, fs * k))));
  // Ziffern mittig in den Kasten schieben (die Zeile selbst darf über den Kasten hinausgehen)
  const shift = g ? (50 - g.mid) * px / 100 : 0;
  els.forEach(el => { el.style.fontSize = px + 'px'; const sp = el.querySelector('.fitn'); if (sp) sp.style.transform = `translate(-50%,-50%) translateY(${shift.toFixed(1)}px)`; });
  return px;
}
export const FIT = { 2: .75, 3: .88, 4: 1 };
// Bei 1–2 Spielern: nebeneinander oder untereinander – je nachdem, wo die Zahl größer wird
export function fitBest(box, remSel, digits, k) {
  const go = () => fitNums(box.querySelectorAll(remSel), digits, k);
  box.classList.remove('stack'); const a = go();
  box.classList.add('stack'); const b = go();
  if (a >= b) { box.classList.remove('stack'); go(); }
}
