/* „დაიჭირე ფასდაკლება!“ — საერთო ბირთვი (ბრაუზერი + სერვერი).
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
    // ქულა = ფასდაკლება პროცენტის მეათედებში: 1 = 0.1%
    POINTS: { normal: 1, rare: 3, gold: 5, logo: 10, thorn: -10, time: 0 },
    MAX_BONUS: 8, 
    FL4: 0.12,          // წვიმაში ეკლები ყვავილიდან ამ მანძილზე (< HALF): ყვავილს ეკლის გარეშე ვერ დაიჭერ
    GAP: 0.22,          // კედლის ღრიჭოს ნახევარი სიგანე
    STORM: 10,          // ბოლო წამები: „ეკლების წვიმა“ (+ დამცინავი პაუზა ბრაუზერში)      // საათებით მაქსიმუმ რამდენი წამის დამატება შეიძლება
    TARGET: 0
  };
  // ყვავილის თავები: თეთრი 0.1%, წითელი 0.3%, ოქროსფერი 0.5%, სუკულა 1%, ეკალი −1%
  const NORMAL = ['hwhite'];
  const RARE = ['hred'];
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

  /* ფაზები: 1–2) თავიდან ხელგაშლილად — ბევრი ოქრო/ვარდი, თითქმის ეკლების გარეშე;
     3) სწრაფი, ეკლები მატულობს; 4) ბოლო STORM წამი (საათით მოგებული დროის ჩათვლით) —
     „ეკლების წვიმა“: ძალიან ბევრი ეკალი, ოქროსა და ლოგოს ორივე მხრიდან ეკალი ახლავს. */
  function phaseOf(t, seconds) {
    const k = t / seconds;
    if (t >= seconds - C.STORM) {               // „ეკლების წვიმა“: ბევრი ეკალი, ცოტა ქულა, საათი = სასჯელი (წვიმას აგრძელებს)
      const e = Math.min(1, (t - (seconds - C.STORM)) / C.STORM);
      return { n: 4, e: 1, gap: [0.46 - 0.04 * e, 0.62 - 0.06 * e], speed: [0.54 + 0.06 * e, 0.68 + 0.08 * e],
        thorn: 0.24 + 0.05 * e, gold: 0.05, logo: 0.025, rare: 0.15, time: 0.05, flank: 1 };
    }
    if (k < 1 / 3) return { n: 1, gap: [0.42, 0.58], speed: [0.26, 0.34], thorn: 0.02, gold: 0.14, logo: 0.06, rare: 0.48, time: 0.01, flank: 0 };
    if (k < 2 / 3) return { n: 2, gap: [0.36, 0.5], speed: [0.34, 0.44], thorn: 0.03, gold: 0.16, logo: 0.07, rare: 0.45, time: 0.01, flank: 0.03 };
    const e = Math.min(1, (t - seconds * 2 / 3) / Math.max(1, seconds / 3 - C.STORM));
    return { n: 3, e: 0.3 * e, gap: [0.42, 0.58], speed: [0.44 + 0.04 * e, 0.56 + 0.04 * e],
      thorn: 0.06 + 0.03 * e, gold: 0.12, logo: 0.06, rare: 0.4, time: 0.01, flank: 0.15 };
  }
  const FLANK = 0.175;                       // ეკლები ყვავილის ორივე მხარეს (კალათა ვიწროდ უნდა გაეტიოს)

  function schedule(seed, seconds) {
    const r = rng(seed), out = [];
    const luck = 0.55 + r() * 1.1;           // მესამე ფაზის ლოგოს სიუხვე
    let t = 0.4, lastX = 0.5, i = 0, wall = seconds - C.STORM + 0.6;
    while (t < seconds + C.MAX_BONUS - 0.3) {
      const ph = phaseOf(t, seconds);
      // ეკლების „კედელი“: მთელ სიგანეზე, ერთი ვიწრო ღრიჭოთი — ზუსტად უნდა გაძვრე
      if (ph.n === 4 && t >= wall) {
        const gap = 0.16 + r() * 0.68, sp = 0.62 + r() * 0.1, wt = Math.round(t * 1000) / 1000;
        const d = C.GAP + r() * 0.14;              // ღრიჭოს ნახევარი: ხშირად ისეთი ვიწრო, რომ საათს გვერდს ვერ აუვლი
        for (const side of [-1, 1]) for (let wx = gap + side * d; wx > 0.02 && wx < 0.98; wx += side * 0.155)
          out.push({ i: i++, t: wt, x: wx, speed: sp, type: 'thorn', kind: 'thorn', spin: r() * 2 - 1, phase: r() * Math.PI * 2 });
        // ღრიჭოში ხშირად საათი დგას: ან ეკალი მოგხვდება, ან დრო (წვიმა გრძელდება)
        if (r() < 0.65) { const b = 2; out.push({ i: i++, t: wt, x: gap, speed: sp, type: 'time', kind: 'clock' + b, bonus: b, spin: 0, phase: r() * Math.PI * 2 }); }
        wall = t + 1.6 + r() * 0.5;
      }
      const lk = ph.n >= 3 ? luck : 1, gold = ph.gold * lk, logo = ph.logo * lk;
      const roll = r(); let acc = 0;
      const pick = p => (acc += p, roll < acc);
      const type = pick(ph.thorn) ? 'thorn' : pick(gold) ? 'gold' : pick(logo) ? 'logo' : pick(ph.rare) ? 'rare' : pick(ph.time) ? 'time' : 'normal';
      let x = 0.07 + r() * 0.86;
      if (ph.n === 4 && type !== 'thorn' && type !== 'time') x = Math.min(0.97 - C.FL4, Math.max(0.03 + C.FL4, x));   // ეკალი ორივე მხრიდან ყოველთვის ეტევა
      if (Math.abs(x - lastX) < 0.08) x = Math.min(0.93, Math.max(0.07, x + (x < 0.5 ? 0.15 : -0.15)));
      const speed = ph.speed[0] + r() * (ph.speed[1] - ph.speed[0]);
      let bonus = 0;
      if (type === 'time') { let q = r(); for (const [n, w] of CLOCKS) { bonus = n; if ((q -= w) < 0) break; } }
      const kind = type === 'normal' ? NORMAL[0] : type === 'rare' ? RARE[0] : type === 'gold' ? 'hgold' : type === 'time' ? 'clock' + bonus : type;
      const f = { i: i++, t: Math.round(t * 1000) / 1000, x, speed, type, kind, spin: r() * 2 - 1, phase: r() * Math.PI * 2 };
      if (bonus) f.bonus = bonus;
      out.push(f);
      if ((type === 'logo' || type === 'gold' || type === 'rare' || (ph.n === 4 && type === 'normal')) && r() < ph.flank) {
        const fl = ph.n === 4 ? C.FL4 : ph.n === 3 ? FLANK - 0.015 * ph.e : FLANK;   // წვიმაში: ეკლის გარეშე ვერ დაიჭერ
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

  const discountOf = score => Math.max(0, Math.round(score)) / 10;   // ქულა → %
  return { C, HALF, discountOf, schedule, arrival, posAt, judge, NORMAL, RARE, CLOCKS };
});
