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
    POINTS: { normal: 1, rare: 3, gold: 5, logo: 10, thorn: -3, time: 0 },
    MAX_BONUS: 30       // საათებით მაქსიმუმ რამდენი წამის დამატება შეიძლება
  };
  const NORMAL = ['rose', 'tulip', 'sunflower', 'daisy', 'lily', 'poppy', 'peony', 'bluebell'];
  const RARE = ['orchid', 'lotus'];
  // საათები: რაც მეტ წამს აძლევს, მით იშვიათია
  const CLOCKS = [[2, 0.45], [3, 0.3], [4, 0.17], [5, 0.08]];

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
    const o = Object.assign({ thorn: 0.1, gold: 0.05, rare: 0.15, logo: 0.035, time: 0.07 }, odds || {});
    let t = 0.4, lastX = 0.5, i = 0;
    while (t < seconds + C.MAX_BONUS - 0.2) {
      const ph = phaseOf(t, seconds);
      const roll = r();
      const type = roll < o.thorn ? 'thorn' : roll < o.thorn + o.gold ? 'gold' : roll < o.thorn + o.gold + o.rare ? 'rare' : roll < o.thorn + o.gold + o.rare + o.logo ? 'logo' : roll < o.thorn + o.gold + o.rare + o.logo + o.time ? 'time' : 'normal';
      let x = 0.07 + r() * 0.86;
      if (Math.abs(x - lastX) < 0.08) x = Math.min(0.93, Math.max(0.07, x + (x < 0.5 ? 0.15 : -0.15)));
      const speed = ph.speed[0] + r() * (ph.speed[1] - ph.speed[0]);
      let bonus = 0;
      if (type === 'time') { let q = r(); for (const [n, w] of CLOCKS) { bonus = n; if ((q -= w) < 0) break; } }
      const kind = type === 'normal' ? NORMAL[Math.floor(r() * NORMAL.length)] : type === 'rare' ? RARE[Math.floor(r() * RARE.length)] : type === 'time' ? 'clock' + bonus : type;
      const f = { i: i++, t: Math.round(t * 1000) / 1000, x, speed, type, kind, spin: r() * 2 - 1, phase: r() * Math.PI * 2 };
      if (bonus) f.bonus = bonus;
      out.push(f);
      lastX = x;
      t += ph.gap[0] + r() * (ph.gap[1] - ph.gap[0]);
    }
    return out;
  }
  const arrival = f => f.t + (C.YC - C.Y0) / f.speed;   // როდის აღწევს კალათის პირს
  const posAt = (f, t) => ({ x: f.x + C.WOBBLE * Math.sin(f.phase + t * 3.1), y: C.Y0 + (t - f.t) * f.speed });

  // ქულის დათვლა ტრაექტორიიდან (სერვერი იყენებს; ბრაუზერი კადრ-კადრ იგივე წესს მისდევს)
  const HALF = C.BASKET_W / 2 + 0.025;
  function judge(flowers, seconds, S) {
    const sorted = flowers.slice().sort((a, b) => arrival(a) - arrival(b));
    let end = seconds, score = 0, caught = 0, thorns = 0, bonus = 0, clocks = 0, positives = 0, posCaught = 0, j = 0;
    const got = [];
    for (const f of sorted) {
      const ta = arrival(f);
      if (ta > end + 0.05) break;                   // დრო ამოიწურა
      if (f.type !== 'thorn' && f.type !== 'time') positives++;
      while (j < S.length && S[j][0] < ta) j++;
      if (j >= S.length || S[j][0] - ta > 0.25) continue;
      if (Math.abs(posAt(f, S[j][0]).x - S[j][1]) > HALF) continue;
      got.push(f.i);
      if (f.type === 'time') { const add = Math.min(f.bonus, seconds + C.MAX_BONUS - end); end += add; bonus += add; clocks++; continue; }
      score += C.POINTS[f.type];
      if (f.type === 'thorn') thorns++; else { caught++; posCaught++; }
    }
    return { score: Math.max(0, score), caught, thorns, bonus, clocks, end, positives, posCaught, got };
  }

  return { C, HALF, schedule, arrival, posAt, judge, NORMAL, RARE, CLOCKS };
});
