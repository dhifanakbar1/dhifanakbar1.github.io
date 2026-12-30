/* Original, generated ambient music (no recordings): slow pad chords, soft bells and reverb.
   Off by default; browsers only allow sound after a click. */
(function () {
  const btn = document.getElementById('music');
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!btn || !AC) { if (btn) btn.remove(); return; }
  const label = btn.querySelector('span');
  let ctx, master, wet, timer, on = false, step = 0;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // Fmaj9, Dm9, Bbmaj7, C6/9 as MIDI notes
  const CHORDS = [[41, 53, 57, 60, 64, 67], [38, 50, 53, 57, 60, 64], [34, 46, 50, 53, 57, 62], [36, 48, 52, 55, 57, 62]];
  const BELL = [72, 74, 76, 79, 81, 84];
  const BAR = 8;

  function impulse(sec) {
    const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    return b;
  }
  function setup() {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.3;
    const rev = ctx.createConvolver(); rev.buffer = impulse(4.5);
    wet = ctx.createGain(); wet.gain.value = 0.55;
    const dry = ctx.createGain(); dry.gain.value = 0.6;
    lp.connect(dry); lp.connect(rev); rev.connect(wet); dry.connect(master); wet.connect(master); master.connect(ctx.destination);
    master.bus = lp;
  }
  function pad(t, notes) {
    notes.forEach((m, i) => {
      [-4, 4].forEach(det => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = i === 0 ? 'sine' : 'triangle'; o.frequency.value = hz(m); o.detune.value = det;
        const peak = (i === 0 ? 0.05 : 0.022);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 2.8); g.gain.setValueAtTime(peak, t + BAR - 1); g.gain.linearRampToValueAtTime(0, t + BAR + 2.5);
        o.connect(g); g.connect(master.bus); o.start(t); o.stop(t + BAR + 2.6);
      });
    });
  }
  function bell(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = hz(BELL[Math.floor(Math.random() * BELL.length)]);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
    o.connect(g); g.connect(master.bus); o.start(t); o.stop(t + 3.6);
  }
  function schedule() {
    const t = ctx.currentTime + 0.1;
    pad(t, CHORDS[step % CHORDS.length]);
    for (let k = 0; k < 3; k++) if (Math.random() < 0.7) bell(t + 1 + Math.random() * (BAR - 2));
    step++;
  }
  btn.addEventListener('click', () => {
    if (!ctx) setup();
    on = !on;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); label.textContent = 'Calm music: ' + (on ? 'on' : 'off');
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(master.gain.value, now);
    if (on) { ctx.resume(); master.gain.linearRampToValueAtTime(0.9, now + 2); schedule(); timer = setInterval(schedule, BAR * 1000); }
    else { master.gain.linearRampToValueAtTime(0, now + 1.2); clearInterval(timer); }
  });
})();
