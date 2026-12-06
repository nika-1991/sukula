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
    POINTS: { normal: 2, rare: 5, logo: 10, gold: 10, thorn: -10, time: 0 },
    MAX_BONUS: 20,      // საათებით მაქსიმუმ რამდენი წამის დამატება შეიძლება
    TARGET: 100         // 100-ს ზემოთ ყოველი ქულა = 1% ფასდაკლება
  };
  // სულ სამი ქულა: გვირილა +2, ვარდი +5, სუკულას ლოგო +10 — და ეკალი −10
  const NORMAL = ['daisy'];
  const RARE = ['rose'];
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

  /* სამი ფაზა (ხანგრძლივობის მესამედებად):
     1) ნელი, თითქმის ეკლების გარეშე; 2) საშუალო — აქ უკვე ~100 ქულამდე ადის კარგი მოთამაშე;
     3) სწრაფი „ეკლების წვიმა“: ოქროსა და ვარდებს ეკლები ორივე მხრიდან ახლავს — უნდა გაძვრე.
     მესამე ფაზაში ლოგოს რაოდენობა თამაშიდან თამაშზე იცვლება (იღბალი). */
  function phaseOf(t, seconds) {
    const k = t / seconds;
    if (k < 1 / 3) return { n: 1, gap: [0.62, 0.86], speed: [0.26, 0.34], thorn: 0.04, logo: 0.04, rare: 0.48, time: 0.05, flank: 0 };
    if (k < 2 / 3) return { n: 2, gap: [0.54, 0.76], speed: [0.36, 0.46], thorn: 0.08, logo: 0.08, rare: 0.48, time: 0.05, flank: 0.1 };
    // მესამე ფაზა ბოლომდე თანდათან მძიმდება: უფრო სწრაფი, უფრო ხშირი და მეტი ეკალი
    // საათით მოგებულ დამატებით დროს (45 წამის მერე) ოდნავ ნაკლები ეკალი აქვს, ვიდრე პიკს
    const e = k <= 1 ? Math.min(1, (k - 2 / 3) * 3) : 0.55;
    return { n: 3, e, gap: [0.42 - 0.08 * e, 0.58 - 0.12 * e], speed: [0.48 + 0.14 * e, 0.6 + 0.2 * e],
      thorn: 0.36 + 0.16 * e, logo: 0.075, rare: 0.22 - 0.04 * e, time: 0.045, flank: 0.75 + 0.25 * e };
  }
  const FLANK = 0.175;                       // ეკლები ყვავილის ორივე მხარეს (კალათა ვიწროდ უნდა გაეტიოს)

  function schedule(seed, seconds) {
    const r = rng(seed), out = [];
    const luck = 0.55 + r() * 1.1;           // მესამე ფაზის ლოგოს სიუხვე
    let t = 0.4, lastX = 0.5, i = 0;
    while (t < seconds + C.MAX_BONUS - 0.3) {
      const ph = phaseOf(t, seconds);
      const logo = ph.n === 3 ? ph.logo * luck : ph.logo;
      const roll = r();
      const type = roll < ph.thorn ? 'thorn' : roll < ph.thorn + logo ? 'logo' : roll < ph.thorn + logo + ph.rare ? 'rare' : roll < ph.thorn + logo + ph.rare + ph.time ? 'time' : 'normal';
      let x = 0.07 + r() * 0.86;
      if (Math.abs(x - lastX) < 0.08) x = Math.min(0.93, Math.max(0.07, x + (x < 0.5 ? 0.15 : -0.15)));
      const speed = ph.speed[0] + r() * (ph.speed[1] - ph.speed[0]);
      let bonus = 0;
      if (type === 'time') { let q = r(); for (const [n, w] of CLOCKS) { bonus = n; if ((q -= w) < 0) break; } }
      const kind = type === 'normal' ? NORMAL[0] : type === 'rare' ? RARE[0] : type === 'time' ? 'clock' + bonus : type;
      const f = { i: i++, t: Math.round(t * 1000) / 1000, x, speed, type, kind, spin: r() * 2 - 1, phase: r() * Math.PI * 2 };
      if (bonus) f.bonus = bonus;
      out.push(f);
      if ((type === 'logo' || type === 'rare') && r() < ph.flank) {
        const fl = ph.n === 3 ? FLANK - 0.015 * ph.e : FLANK;
        for (const d of [-fl, fl]) {
          const fx = x + d;
          if (fx < 0.03 || fx > 0.97) continue;
          out.push({ i: i++, t: f.t, x: fx, speed, type: 'thorn', kind: 'thorn', spin: r() * 2 - 1, phase: f.phase });
        }
      }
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

  const discountOf = score => Math.max(0, Math.round(score) - C.TARGET);
  return { C, HALF, discountOf, schedule, arrival, posAt, judge, NORMAL, RARE, CLOCKS };
});
