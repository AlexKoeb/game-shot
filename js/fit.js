// Zahl so groß machen, wie der Kasten erlaubt. els: Kästen (flex:1), darin ein <span> mit der Zahl.
// k: Anteil vom Maximum (0.75 … 1). Nie kleiner als die normale CSS-Größe, nie größer als der Platz.
export function fitNums(els, digits, k = 1) {
  els = [...els]; if (!els.length) return;
  let fs = Infinity, base = 0;
  for (const el of els) {
    el.style.fontSize = ''; base = Math.max(base, parseFloat(getComputedStyle(el).fontSize) || 0);
    const sp = el.querySelector('.fitn'); if (!sp) continue;
    const keep = sp.textContent;
    el.style.fontSize = '100px'; sp.textContent = '8'.repeat(digits);
    const w = sp.offsetWidth, h = sp.offsetHeight, extra = [...el.children].filter(c => c !== sp).reduce((a, c) => a + c.offsetWidth, 0);
    const W = el.clientWidth - extra, H = el.clientHeight;
    sp.textContent = keep;
    if (w && h && W > 0 && H > 0) fs = Math.min(fs, 100 * Math.min(W * .96 / w, H / h));
  }
  if (!isFinite(fs)) { els.forEach(el => el.style.fontSize = ''); return 0; }
  const px = Math.max(20, Math.floor(Math.min(fs, Math.max(base, fs * k))));
  els.forEach(el => el.style.fontSize = px + 'px');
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
