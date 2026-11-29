/* სუკულა — ხმები (Web Audio, ფაილების გარეშე)
   ტრიალი: ზუსტი მექანიზმის რბილი „ტიკი" (როგორც ძვირფასი საათის თავაკის ან კარგი ბორბლის ხრახნის ხმა),
   გაჩერება: მკვრივი, ხავერდოვანი „თოკ", არჩევა: მსუბუქი შეხება, კალათა: ნაზი ორნოტიანი ზარი. */
(function () {
  let ctx = null, master = null, noiseBuf = null;
  let on = true;
  try { on = localStorage.getItem('sukula_sound') !== 'off'; } catch (e) {}

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    // რბილი კომპრესია, რომ სამი სვეტის ერთდროული ტიკი არ „დაიმტვრეს"
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.08;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const ready = () => on && init();

  function noise(t, dur, type, freq, q, gain) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.2); src.stop(t + dur + 0.02);
  }
  function tone(t, f0, f1, dur, gain, type) {
    const o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  const Sfx = {
    get on() { return on; },
    set(v) { on = !!v; try { localStorage.setItem('sukula_sound', on ? 'on' : 'off'); } catch (e) {} if (on) init(); },
    // ტრიალის ერთი „კბილი"; voice = სვეტის ნომერი (ოდნავ განსხვავებული ტემბრი)
    tick(voice = 0, soft = false) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.001, k = soft ? 0.5 : 1;
      const f = 3400 + voice * 380 + Math.random() * 120;
      noise(t, 0.018, 'bandpass', f, 9, 0.5 * k);        // ლითონის ზუსტი „ტიკ"
      tone(t, 1900 + voice * 140, 1500, 0.025, 0.05 * k); // პატარა რეზონანსი
      tone(t, 210, 150, 0.03, 0.12 * k);                  // მექანიზმის სხეული
    },
    // სვეტის გაჩერება
    stop(voice = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.001;
      tone(t, 150 - voice * 10, 70, 0.16, 0.42);
      noise(t, 0.05, 'lowpass', 1200, 0.7, 0.35);
      noise(t, 0.012, 'bandpass', 4200, 6, 0.25);
    },
    // ბერკეტის/ღილაკის დაჭერა: მექანიზმის „დაძვრა"
    wind() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.001;
      for (let i = 0; i < 4; i++) noise(t + i * 0.035, 0.014, 'bandpass', 2800 + i * 260, 8, 0.32);
      tone(t, 95, 140, 0.18, 0.18, 'triangle');
    },
    tap() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.001;
      tone(t, 900, 620, 0.06, 0.12);
      noise(t, 0.01, 'bandpass', 3000, 5, 0.18);
    },
    chime() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.001;
      [[880, 0], [1318.5, 0.09]].forEach(([f, d]) => {
        tone(t + d, f, f, 0.55, 0.16);
        tone(t + d, f * 2, f * 2, 0.25, 0.035);
      });
    }
  };
  window.Sfx = Sfx;
  // iOS/Safari: ხმის ჩართვა პირველი შეხებისას
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (on) init(); }, { once: true, passive: true }));
})();
