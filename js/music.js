/* Background music toggle. Off by default: browsers only allow sound after a click. */
(function () {
  const btn = document.getElementById('music');
  if (!btn) return;
  const label = btn.querySelector('span');
  let a = null, on = false, fade = null;
  function ramp(to, ms, done) {
    clearInterval(fade);
    const from = a.volume, t0 = performance.now();
    fade = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); a.volume = from + (to - from) * k; if (k >= 1) { clearInterval(fade); done && done(); } }, 40);
  }
  let touched = false;
  function set(v) {
    if (!a) { a = new Audio('audio/boarding.mp3'); a.loop = true; a.preload = 'auto'; a.volume = 0; }
    on = v;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); label.textContent = 'Music: ' + (on ? 'on' : 'off');
    if (on) { a.play().catch(() => {}); ramp(0.55, 1500); } else ramp(0, 800, () => a.pause());
  }
  btn.addEventListener('click', e => { e.stopPropagation(); touched = true; set(!on); });
  // start on the visitor's first click, tap or key press anywhere (browsers block sound before that)
  const first = e => { if (touched || btn.contains(e.target)) return; touched = true; set(true); off(); };
  const off = () => ['pointerdown', 'keydown'].forEach(t => removeEventListener(t, first, true));
  ['pointerdown', 'keydown'].forEach(t => addEventListener(t, first, true));
})();
