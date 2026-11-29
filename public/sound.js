/* სუკულა — ხმები (Web Audio, ფაილების გარეშე)
   ტრიალი: ზეთიანი კბილანური მექანიზმი (სპილენძის კბილები + კბილანების დაბალი ტონი + მცირე რევერბი). */
(function () {
  let ctx = null, master = null, dry = null, wet = null, noiseBuf = null;
  let on = true;
  try { on = localStorage.getItem('sukula_sound') !== 'off'; } catch (e) {}

  function makeIR(sec) {
    const len = Math.floor(ctx.sampleRate * sec), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return ir;
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.003; comp.release.value = 0.12;
    const out = ctx.createGain(); out.gain.value = 0.9;
    comp.connect(out).connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = 0.7;
    dry = ctx.createGain(); dry.gain.value = 1;
    wet = ctx.createGain(); wet.gain.value = 0.22;
    const verb = ctx.createConvolver(); verb.buffer = makeIR(0.45);
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 6500;
    master.connect(dry).connect(comp);
    master.connect(tone).connect(verb).connect(wet).connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const ready = () => on && init();

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  // ერთი რეზონანსული „მოდა": სინუსი ექსპონენციალური ჩაქრობით
  function mode(t, f, peak, decay) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); env(g, t, peak, 0.0008, decay);
    o.connect(g).connect(master); o.start(t); o.stop(t + decay + 0.03);
  }
  function burst(t, dur, type, freq, q, peak) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, peak, 0.0006, dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  }
  function thump(t, f0, f1, dur, peak) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); env(g, t, peak, 0.002, dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.03);
  }

  // ფოლადის პატარა დეტალის არაჰარმონიული რეზონანსები
  const STEEL = [1, 1.58, 2.31, 3.07, 4.12];

  const Sfx = {
    get on() { return on; },
    set(v) { on = !!v; try { localStorage.setItem('sukula_sound', on ? 'on' : 'off'); } catch (e) {} if (on) init(); },

    // ტრიალის ერთი „კბილი"; voice = სვეტი (ოდნავ სხვა ტონი), soft = ხელით სქროლვა
    tick(voice = 0, soft = false) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002, k = soft ? 0.55 : 1;
      const base = (2150 + voice * 170) * (1 + (Math.random() - 0.5) * 0.012);
      burst(t, 0.004, 'highpass', 2500, 0.7, 0.22 * k);                 // დარტყმის მომენტი
      STEEL.forEach((r, i) => mode(t, base * r, (0.075 / (i + 1)) * k, 0.045 - i * 0.007));
      thump(t, 340, 190, 0.028, 0.09 * k);                            // სხეულის მცირე „ჩაჯდომა"
      burst(t + 0.011, 0.006, 'bandpass', 5200, 3, 0.05 * k);         // ბიძგის დაბრუნება
    },

    // ტრიალი: ზეთიანი, ზუსტი კბილანური მექანიზმი. კბილების სიხშირე მიჰყვება სვეტის სიჩქარეს
    // (easeOut-ის წარმოებული), ამიტომ მექანიზმი თანაბრად ნელდება და ჩერდება.
    gears(durMs, voice = 0) {
      if (!ready()) return;
      const t0 = ctx.currentTime + 0.01, D = durMs / 1000;
      const speed = k => 3 * (1 - k) * (1 - k);            // easeOut' (0..3)
      const r0 = 26 + voice * 3;                             // კბილი/წამში საშუალო სიჩქარეზე
      const toothF = 980 + voice * 70;                       // სპილენძის კბილის რეზონანსი
      // კბილების მოდება
      let t = 0;
      while (t < D) {
        const k = t / D, v = speed(k);
        const rate = r0 * v;
        if (rate < 3) break;
        const at = t0 + t, a = Math.min(1, 0.45 + v / 3);   // სწრაფად — ოდნავ უფრო ძლიერი
        const tf = toothF * (1 + (Math.random() - 0.5) * 0.02);
        mode(at, tf, 0.05 * a, 0.022);
        mode(at, tf * 1.53, 0.022 * a, 0.016);
        mode(at, tf * 0.5, 0.03 * a, 0.03);
        burst(at, 0.003, 'bandpass', 2600, 1.2, 0.06 * a);
        t += 1 / rate;
      }
      // კბილანების „სიმღერა" — მოდების სიხშირის დაბალი ტონი, ფილტრით დარბილებული
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.9;
      const g = ctx.createGain();
      const N = 32, fr = new Float32Array(N), gn = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = speed(i / (N - 1)); fr[i] = Math.max(30, r0 * v * 2.2 + 30); gn[i] = 0.0001 + 0.026 * (v / 3); }
      o.frequency.setValueCurveAtTime(fr, t0, D);
      g.gain.setValueCurveAtTime(gn, t0, D);
      o.connect(lp).connect(g).connect(master); o.start(t0); o.stop(t0 + D + 0.05);
      // საკისრის ძალიან ჩუმი შრიალი
      const s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.8;
      const g2 = ctx.createGain(); const gn2 = new Float32Array(N);
      for (let i = 0; i < N; i++) gn2[i] = 0.0001 + 0.018 * (speed(i / (N - 1)) / 3);
      g2.gain.setValueCurveAtTime(gn2, t0, D);
      s2.connect(bp).connect(g2).connect(master); s2.start(t0); s2.stop(t0 + D + 0.05);
    },

    // სვეტის გაჩერება: ფიქსატორის მკვრივი „ჩაკეტვა"
    stop(voice = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002, f = 760 - voice * 50;
      [0, 0.028].forEach((d, i) => {
        mode(t + d, f * (i ? 1.12 : 1), 0.09, 0.05);
        mode(t + d, f * 1.53, 0.035, 0.03);
        burst(t + d, 0.004, 'bandpass', 2400, 1.2, 0.12);
      });
      thump(t + 0.028, 120, 64, 0.14, 0.3);
    },

    // უკუთვლის ნაბიჯი: რბილი, ხის „ტუკ"
    count(n) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002, f = n === 1 ? 660 : 520;
      mode(t, f, 0.12, 0.12); mode(t, f * 2.76, 0.03, 0.05);
      thump(t, 220, 150, 0.06, 0.1);
    },

    // გულზე დაჭერა: მექანიზმის მოზიდვა (სამი სწრაფი კბილი + ზამბარა)
    wind() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      [0, 0.045, 0.085].forEach((d, i) => {
        const base = 1700 + i * 260;
        STEEL.slice(0, 3).forEach((r, j) => mode(t + d, base * r, 0.06 / (j + 1), 0.035));
        burst(t + d, 0.004, 'highpass', 2500, 0.7, 0.16);
      });
      thump(t, 90, 150, 0.2, 0.14);
    },

    tap() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      [1, 2.4].forEach((r, i) => mode(t, 1250 * r, 0.07 / (i + 1), 0.05));
      thump(t, 520, 300, 0.04, 0.08);
    },

    chime() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      [[880, 0], [1318.5, 0.1]].forEach(([f, d]) => {
        mode(t + d, f, 0.13, 0.8);
        mode(t + d, f * 2.01, 0.03, 0.35);
        mode(t + d, f * 3.0, 0.012, 0.2);
      });
    }
  };
  window.Sfx = Sfx;
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (on) init(); }, { once: true, passive: true }));
})();
