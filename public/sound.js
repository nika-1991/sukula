/* სუკულა — ხმები (Web Audio, ფაილების გარეშე)
   ტრიალი: კინოს სტილის დიდი ფოლადის კბილანები (მძიმე დარტყმები, გუგუნი, დიდი დარბაზის ექო). */
(function () {
  let ctx = null, master = null, big = null, dry = null, wet = null, noiseBuf = null;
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
    // „დიდი დარბაზი" კინემატოგრაფიული მექანიზმისთვის: გრძელი რევერბი
    big = ctx.createGain(); big.gain.value = 0.95;
    const hall = ctx.createConvolver(); hall.buffer = makeIR(1.6);
    const hallTone = ctx.createBiquadFilter(); hallTone.type = 'lowpass'; hallTone.frequency.value = 3200;
    const hallWet = ctx.createGain(); hallWet.gain.value = 0.42;
    big.connect(comp);
    big.connect(hallTone).connect(hall).connect(hallWet).connect(comp);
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
  function mode(t, f, peak, decay, dest) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); env(g, t, peak, 0.0008, decay);
    o.connect(g).connect(dest || master); o.start(t); o.stop(t + decay + 0.03);
  }
  function burst(t, dur, type, freq, q, peak, dest) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, peak, 0.0006, dur);
    s.connect(f).connect(g).connect(dest || master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
  }
  function thump(t, f0, f1, dur, peak, dest) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); env(g, t, peak, 0.002, dur);
    o.connect(g).connect(dest || master); o.start(t); o.stop(t + dur + 0.03);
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

    // ტრიალი: ერთმანეთში ჩასმული დიდი, ზუსტი კბილანები (ფიზიკური მოდელი).
    // კბილების მოდების იმპულსები (სიჩქარეს მიჰყვება) აჟღერებს ლითონის კორპუსის რეზონანსებს;
    // დიდი (24 კბილი) და პატარა (9 კბილი) კბილანის ბრუნვა ქმნის ბუნებრივ, მეორებად რიტმს.
    gears(durMs) {
      if (!ready()) return;
      const sr = ctx.sampleRate, D = durMs / 1000, len = Math.floor(sr * (D + 0.1));
      const buf = ctx.createBuffer(1, len, sr), x = buf.getChannelData(0);
      const fMax = 96;                                   // კბილის მოდება/წამში მაქსიმუმზე
      const pulseLen = Math.floor(sr * 0.0016);
      let ph = 0, n = 0;
      for (let i = 0; i < Math.floor(sr * D); i++) {
        const k = i / (sr * D), v = (1 - k) * (1 - k);   // სვეტების easeOut-ის სიჩქარე
        ph += (fMax * v) / sr;
        if (ph >= 1) {
          ph -= 1; n++;
          let a = (0.5 + 0.5 * Math.sqrt(v)) * (0.85 + Math.random() * 0.3);
          if (n % 24 === 0) a *= 1.45;                   // დიდი კბილანის სრული წრე
          if (n % 9 === 0) a *= 1.2;                     // პატარა კბილანის წრე
          for (let j = 0; j < pulseLen && i + j < len; j++) {
            const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / pulseLen);
            x[i + j] += a * w * (1 - j / pulseLen) + (Math.random() - 0.5) * 0.15 * a * w;
          }
        }
      }
      const t0 = ctx.currentTime + 0.02;
      const src = ctx.createBufferSource(); src.buffer = buf;
      // ლითონის კორპუსის რეზონანსები
      [[310, 5, 0.9], [740, 7, 0.75], [1290, 9, 0.5], [2150, 11, 0.32], [3400, 12, 0.18]].forEach(([f, q, g]) => {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
        const gn = ctx.createGain(); gn.gain.value = g * 0.9;
        src.connect(bp).connect(gn).connect(big);
      });
      // მძიმე სხეული / ლილვი
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 0.8;
      const lg = ctx.createGain(); lg.gain.value = 0.9;
      src.connect(lp).connect(lg).connect(big);
      src.start(t0);
      // ზეთიანი საკისრის ჩუმი შრიალი
      const N = 32, gn2 = new Float32Array(N);
      for (let i = 0; i < N; i++) { const k = i / (N - 1); gn2[i] = 0.0001 + 0.02 * (1 - k) * (1 - k); }
      const s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
      const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 520; bp2.Q.value = 0.7;
      const g2 = ctx.createGain(); g2.gain.setValueCurveAtTime(gn2, t0, D);
      s2.connect(bp2).connect(g2).connect(big); s2.start(t0); s2.stop(t0 + D + 0.05);
    },

    // სვეტის გაჩერება: მძიმე, ბოლომდე ჩაკეტილი „კლანკ" ბუმით
    stop(voice = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002, base = 140 - voice * 12;
      thump(t, 95, 34, 0.5, 0.75, big);
      [1, 2.32, 3.89, 5.41].forEach((r, i) => mode(t, base * r, 0.14 / (i + 1), 0.7 - i * 0.12, big));
      burst(t, 0.08, 'bandpass', 1100, 0.8, 0.3, big);
      burst(t + 0.02, 0.03, 'highpass', 3000, 0.7, 0.1, big);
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
