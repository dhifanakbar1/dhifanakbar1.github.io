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
  btn.addEventListener('click', () => {
    if (!a) { a = new Audio('audio/boarding.mp3'); a.loop = true; a.preload = 'auto'; a.volume = 0; }
    on = !on;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); label.textContent = 'Music: ' + (on ? 'on' : 'off');
    if (on) { a.play().catch(() => {}); ramp(0.55, 1500); } else ramp(0, 800, () => a.pause());
  });
})();
