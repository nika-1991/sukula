/* სუკულა — ხმები (Web Audio, ფაილების გარეშე)
   ტრიალი: ნამდვილი კბილანების ჩანაწერი (public/gears.mp3, Pixabay-ს თავისუფალი ლიცენზია). */
(function () {
  let gearBuf = null, gearLoading = null;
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
  function loadGears() {
    if (gearBuf) return Promise.resolve(gearBuf);
    if (!gearLoading) gearLoading = fetch('gears.mp3').then(r => r.arrayBuffer())
      .then(a => new Promise((res, rej) => ctx.decodeAudioData(a, res, rej)))
      .then(b => (gearBuf = b)).catch(() => (gearLoading = null, null));
    return gearLoading;
  }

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

    // ტრიალი: ნამდვილი კბილანური მექანიზმის ჩანაწერი (gears.mp3).
    // სიჩქარე ოდნავ ნელდება სვეტებთან ერთად, ბოლოს რბილად ქრება.
    gears(durMs) {
      if (!ready()) return;
      const go = buf => {
        const t0 = ctx.currentTime + 0.01, D = durMs / 1000;
        const src = ctx.createBufferSource(); src.buffer = buf;
        src.playbackRate.setValueAtTime(1.08, t0);
        src.playbackRate.linearRampToValueAtTime(0.98, t0 + D * 0.55);
        src.playbackRate.linearRampToValueAtTime(0.72, t0 + D);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.9, t0 + 0.06);
        g.gain.setValueAtTime(0.9, t0 + D * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + D + 0.12);
        src.connect(g).connect(dry);
        src.start(t0); src.stop(t0 + D + 0.2);
      };
      if (gearBuf) go(gearBuf); else loadGears().then(b => b && go(b));
    },

    // სვეტის გაჩერება: მსუბუქი, მაღალი „ტინკ" (ყოველ სვეტზე ოდნავ მაღლა — C, E, G)
    stop(voice = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002, f = [1046.5, 1318.5, 1568][voice] || 1046.5;
      mode(t, f, 0.09, 0.35); mode(t, f * 2, 0.025, 0.18); mode(t, f * 3.01, 0.01, 0.1);
      burst(t, 0.004, 'highpass', 4000, 0.7, 0.05);
    },

    // შედეგის გამოჩენა: „საჩუქარი" — აღმავალი არპეჯიო, ზარების აკორდი და ნაპერწკლები
    reveal() {
      if (!ready()) return;
      const t = ctx.currentTime + 0.02;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {            // C E G C
        mode(t + i * 0.075, f, 0.11, 0.5); mode(t + i * 0.075, f * 2, 0.025, 0.25);
      });
      const c = t + 0.32;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {                  // ზარების აკორდი
        mode(c, f, 0.075 / (1 + i * 0.3), 1.4); mode(c, f * 2.76, 0.012, 0.5);
      });
      for (let i = 0; i < 9; i++) {                                     // ნაპერწკლები
        const st = c + 0.05 + i * 0.06 + Math.random() * 0.03, f = 2600 + Math.random() * 2400;
        mode(st, f, 0.025 * (1 - i / 10), 0.2);
      }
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

    // „დაიჭირე ყვავილები“: რბილი ხის/მარიმბას „პოპ“; step — ზედიზედ დაჭერისას ტონი მაღლა მიდის
    pop(step = 0) {
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5];
      const f = scale[Math.min(step, scale.length - 1)];
      mode(t, f, 0.11, 0.22); mode(t, f * 3.98, 0.018, 0.06);
      thump(t, 420, 260, 0.05, 0.06);
    },
    sparkle() {                                     // ოქროს / იშვიათი ყვავილი
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => { mode(t + i * 0.055, f, 0.07, 0.5); mode(t + i * 0.055, f * 2.01, 0.015, 0.2); });
    },
    ouch() {                                        // ეკალი
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      thump(t, 180, 70, 0.22, 0.2);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(150, t); o.frequency.linearRampToValueAtTime(95, t + 0.2);
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 900;
      const g = ctx.createGain(); env(g, t, 0.05, 0.005, 0.2);
      o.connect(fl).connect(g).connect(master); o.start(t); o.stop(t + 0.25);
    },
    whoosh() {                                      // სიჩქარის მატება
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 0.5);
    },

    water() {                                       // წყალი მილებში: ბუყბუყი
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      for (let i = 0; i < 9; i++) {
        const st = t + i * 0.09 + Math.random() * 0.04, f = 380 + Math.random() * 380 + i * 40;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * 1.9, st + 0.07);
        const g = ctx.createGain(); env(g, st, 0.07, 0.004, 0.08);
        o.connect(g).connect(master); o.start(st); o.stop(st + 0.12);
      }
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 900; fl.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      s.connect(fl).connect(g).connect(master); s.start(t); s.stop(t + 1.2);
    },

    clock() {                                       // საათი: ტიკ-ტაკ + ზარი
      if (!ready()) return;
      const t = ctx.currentTime + 0.002;
      burst(t, 0.012, 'highpass', 3200, 0.7, 0.2); burst(t + 0.11, 0.012, 'highpass', 2200, 0.7, 0.17);
      [1568, 2093, 2637].forEach((f, i) => { mode(t + 0.22 + i * 0.07, f, 0.08, 0.55); mode(t + 0.22 + i * 0.07, f * 2.4, 0.015, 0.25); });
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
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (on && init()) loadGears(); }, { once: true, passive: true }));
})();
