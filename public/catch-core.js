/* „დაიჭირე ყვავილები!“ — საერთო ბირთვი (ბრაუზერი + სერვერი).
   ყვავილების ჩამოცვენის რიგს სერვერის seed განსაზღვრავს, ამიტომ სერვერს შეუძლია
   ყოველი „დაჭერა“ გადაამოწმოს: მართლა იყო თუ არა ის ყვავილი იმ წამს კალათასთან. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CatchCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // სამყარო ნორმალიზებულია: სიგანე 0..1, სიმაღლე 0..1
  const C = {
    Y0: -0.08,          // სადაც ყვავილი ჩნდება
    YC: 0.80,           // კალათის პირი (დაჭერის ხაზი)
    BASKET_W: 0.24,     // კალათის სიგანე
    VMAX: 1.7,          // კალათის მაქსიმალური სიჩქარე (სიგანე/წამში)
    WOBBLE: 0.018,      // ყვავილის ჰორიზონტალური რხევა
    POINTS: { normal: 1, rare: 3, gold: 5, logo: 10, thorn: -3 }
  };
  const NORMAL = ['rose', 'tulip', 'sunflower', 'daisy', 'lily', 'poppy', 'peony', 'bluebell'];
  const RARE = ['orchid', 'lotus'];

  function rng(seed) {                       // mulberry32
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // სამი ფაზა: ნელი → საშუალო → სწრაფი (ხანგრძლივობის მესამედებად)
  function phaseOf(t, seconds) {
    const k = t / seconds;
    if (k < 1 / 3) return { gap: [0.85, 1.25], speed: [0.24, 0.32] };
    if (k < 2 / 3) return { gap: [0.6, 0.9], speed: [0.34, 0.46] };
    return { gap: [0.42, 0.68], speed: [0.48, 0.64] };
  }

  function schedule(seed, seconds, odds) {
    const r = rng(seed), out = [];
    const o = Object.assign({ thorn: 0.1, gold: 0.05, rare: 0.15, logo: 0.035 }, odds || {});
    let t = 0.4, lastX = 0.5, i = 0;
    while (t < seconds - 0.2) {
      const ph = phaseOf(t, seconds);
      const roll = r();
      const type = roll < o.thorn ? 'thorn' : roll < o.thorn + o.gold ? 'gold' : roll < o.thorn + o.gold + o.rare ? 'rare' : roll < o.thorn + o.gold + o.rare + o.logo ? 'logo' : 'normal';
      let x = 0.07 + r() * 0.86;
      if (Math.abs(x - lastX) < 0.08) x = Math.min(0.93, Math.max(0.07, x + (x < 0.5 ? 0.15 : -0.15)));
      const speed = ph.speed[0] + r() * (ph.speed[1] - ph.speed[0]);
      const kind = type === 'normal' ? NORMAL[Math.floor(r() * NORMAL.length)] : type === 'rare' ? RARE[Math.floor(r() * RARE.length)] : type;
      out.push({ i: i++, t: Math.round(t * 1000) / 1000, x, speed, type, kind, spin: r() * 2 - 1, phase: r() * Math.PI * 2 });
      lastX = x;
      t += ph.gap[0] + r() * (ph.gap[1] - ph.gap[0]);
    }
    return out;
  }
  const arrival = f => f.t + (C.YC - C.Y0) / f.speed;   // როდის აღწევს კალათის პირს
  const posAt = (f, t) => ({ x: f.x + C.WOBBLE * Math.sin(f.phase + t * 3.1), y: C.Y0 + (t - f.t) * f.speed });

  return { C, schedule, arrival, posAt, NORMAL, RARE };
});
