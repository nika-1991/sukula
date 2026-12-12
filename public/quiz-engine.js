/* „რომელი ყვავილი შეგეფერება?“ — კითხვების შერჩევა, პროფილი და პროდუქტის ქულებით შერჩევა.
   მუშაობს სერვერზეც (Node) და ბრაუზერშიც. მონაცემები: quiz-data.js */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./quiz-data.js'), require('./compat.js'));
  else root.QuizEngine = factory(root.QuizData, root.Compat);
})(typeof self !== 'undefined' ? self : this, function (D, C) {
  const fitsOk = (pl, x) => !C || C.fits(pl, x);

  const BOUQUET_SHAPES = ['peony', 'ranunculus', 'wildmix'];
  const NO_LIMIT = 99999;

  const groupOf = rec => (D.RECIPIENTS[rec] || {}).group || 'anon';
  const qById = id => (id === D.FIRST.id ? D.FIRST : D.POOL.find(q => q.id === id));
  const qText = (q, group) => (q.textBy && q.textBy[group]) || q.text;
  const eligible = (q, group) => !q.for || q.for.includes(group);
  const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
  function shuffle(a, rnd) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /* ---------- კითხვების თანმიმდევრობა (პირველის შემდეგ) ---------- */
  function buildSequence(rec, rnd = Math.random) {
    const group = groupOf(rec);
    const need = D.SETTINGS.total - 1;
    const pool = D.POOL.filter(q => eligible(q, group));
    const usedSlots = new Set();
    const take = q => { if (q.slot) usedSlots.add(q.slot); return q; };
    const required = {};
    for (const slot of D.SETTINGS.required) {
      const q = pool.find(x => x.slot === slot || x.id === slot);
      if (q) required[slot] = take(q);
    }
    const free = q => !(q.slot && usedSlots.has(q.slot)) && !Object.values(required).includes(q);
    // ჯერ ჯგუფისთვის სპეციფიკური კითხვები (მაქს. 3), მერე — დანარჩენი
    const specific = shuffle(pool.filter(q => q.for && q.for.length <= 2 && free(q)), rnd);
    const extra = [];
    for (const q of specific) { if (extra.length >= 3) break; if (free(q)) extra.push(take(q)); }
    for (const q of shuffle(pool, rnd)) {
      if (extra.length >= need - Object.keys(required).length) break;
      if (free(q) && !extra.includes(q)) extra.push(take(q));
    }
    const rest = shuffle(extra, rnd);
    const seq = [required.why, required.occasion || rest.shift(), rest[0], required.budget, rest[1], required.color, ...rest.slice(2)].filter(Boolean);
    return seq.slice(0, need).map(q => q.id);
  }

  /* ---------- პასუხებიდან პროფილი ---------- */
  // answers: [[questionId, optionIndex], ...]
  function profile(answers) {
    const p = { U: {}, rec: null, budget: [0, NO_LIMIT], color: null, tones: [], echoes: [] };
    for (const a of answers || []) {
      if (!Array.isArray(a)) continue;
      const q = qById(String(a[0])); if (!q) continue;
      const o = q.options[Number(a[1])]; if (!o) continue;
      for (const [k, v] of Object.entries(o.t || {})) p.U[k] = (p.U[k] || 0) + v;
      if (o.rec) p.rec = o.rec;
      if (o.budget) p.budget = o.budget.slice();
      if (o.color) p.color = o.color;
      if (o.tone && !p.tones.includes(o.tone)) p.tones.push(o.tone);
      if (o.echo) p.echoes.push(o.echo);
    }
    p.group = groupOf(p.rec);
    return p;
  }

  /* ---------- პროდუქტის ტეგები ---------- */
  function tagsOf(prod) {
    const q = (prod.attrs && prod.attrs.quiz) || {};
    const base = D.PRODUCT_TAGS[prod.name] || {};
    const isBouquet = BOUQUET_SHAPES.includes(prod.shape);
    return {
      kind: q.kind || base.kind || (prod.type === 'pot' ? (prod.shape === 'vase' ? 'vase' : 'pot') : (isBouquet ? 'bouquet' : 'plant')),
      colors: q.colors || base.colors || (isBouquet ? ['pink'] : ['green']),
      traits: q.traits || base.traits || (prod.type === 'plant' ? (isBouquet ? ['rom', 'ten'] : ['easy', 'calm']) : []),
      recipients: q.recipients || base.recipients || [],
      desc: q.desc || base.desc || ''
    };
  }
  const available = p => p && p.active !== 0 && p.active !== false && !(p.stock !== null && p.stock !== undefined && Number(p.stock) <= 0);

  /* ---------- რეკომენდაცია ---------- */
  // products: { plant: [...], pot: [...], pkg: [...] } — მხოლოდ რეალური მონაცემები ბაზიდან
  function recommend(prof, products, rnd = Math.random) {
    const U = prof.U, maxU = Math.max(1, ...Object.values(U));
    const w = t => (U[t] || 0) / maxU;
    const traitFit = traits => traits.length ? traits.reduce((s, t) => s + w(t), 0) / Math.sqrt(traits.length) : 0;
    const [bMin, bMax] = prof.budget;

    const plants = (products.plant || []).filter(available);
    const pots = (products.pot || []).filter(available);
    const pkgs = (products.pkg || []).filter(available);
    if (!plants.length || !pots.length || !pkgs.length) return { picks: [], alt: false };

    const scoredPlants = plants.map(pl => {
      const tg = tagsOf(pl);
      let s = traitFit(tg.traits) * 2;
      const colorHit = prof.color && prof.color !== 'any' && tg.colors.includes(prof.color);
      if (colorHit) s += 1.6;
      const recHit = prof.rec && tg.recipients.includes(prof.rec);
      if (recHit) s += 1.0;
      if ((U.easy || 0) > 0 && tg.traits.includes('easy')) s += 0.8 * (w('easy') + 0.5);
      return { pl, tg, s, colorHit, recHit };
    });

    // საუკეთესო ქოთანი + შეფუთვა თითოეული მცენარისთვის, ბიუჯეტის ფარგლებში
    function bestCombo(sp, enforceBudget) {
      const wantVase = sp.tg.kind === 'bouquet';
      const okPots = pots.filter(p => fitsOk(sp.pl, p)), okPkgs = pkgs.filter(p => fitsOk(sp.pl, p));
      let potList = okPots.filter(p => (tagsOf(p).kind === 'vase') === wantVase);
      if (!potList.length) potList = okPots;
      let best = null;
      for (const pot of potList) for (const pkg of okPkgs) {
        const price = sp.pl.price + pot.price + pkg.price;
        if (enforceBudget && price > bMax) continue;
        let s = sp.s + 0.4 * traitFit(tagsOf(pot).traits) + 0.3 * traitFit(tagsOf(pkg).traits);
        if (price < bMin) s -= 0.6 * Math.min(1, (bMin - price) / Math.max(1, bMin)); // მაღალი ბიუჯეტი ≠ ყველაზე ძვირი
        if (!enforceBudget) s = -price; // ალტერნატივისთვის — უახლოესი ფასი
        if (!best || s > best.score) best = { plant: sp.pl, pot, pkg, price, score: s, sp };
      }
      return best;
    }

    let combos = scoredPlants.map(sp => bestCombo(sp, true)).filter(Boolean)
      .map(c => ({ ...c, score: c.score + rnd() * 0.05 }))
      .sort((a, b) => b.score - a.score);
    let alt = false;
    if (!combos.length) { // ბიუჯეტში არაფერი ჯდება → უახლოესი ალტერნატივები
      alt = true;
      combos = scoredPlants.map(sp => bestCombo(sp, false)).sort((a, b) => a.price - b.price);
    }
    const picks = combos.slice(0, 3).map(c => ({
      plant: c.plant, pot: c.pot, pkg: c.pkg, price: c.price, score: c.score,
      desc: c.sp.tg.desc, reason: reasonFor(c, prof, alt)
    }));
    return { picks, alt };
  }

  function topTraits(U) {
    return Object.entries(U).filter(([k, v]) => v > 0 && D.TEXTS.noun[k]).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }

  function reasonFor(c, prof, alt) {
    const T = D.TEXTS, parts = [];
    if (c.sp.colorHit) parts.push(D.COLORS[prof.color] + ', როგორც აირჩიე');
    const shared = topTraits(prof.U).filter(t => c.sp.tg.traits.includes(t));
    if (shared[0]) parts.push(T.reason[shared[0]]);
    if (c.sp.recHit && parts.length < 2) parts.push(T.recipientReason[prof.rec]);
    if (shared[1] && parts.length < 2) parts.push(T.reason[shared[1]]);
    if (alt) parts.push('ბიუჯეტს ოდნავ სცდება');
    else if (prof.budget[1] < NO_LIMIT && parts.length < 3) parts.push('ბიუჯეტში ჯდება');
    if (!parts.length) parts.push('შენი პასუხების საუკეთესო დამთხვევა');
    return parts.slice(0, 3).join(' · ');
  }

  /* ---------- შედეგის ტექსტი პასუხებიდან ---------- */
  function story(prof, rnd = Math.random) {
    const T = D.TEXTS;
    const tops = topTraits(prof.U);
    const t1 = tops[0] || 'fun', t2 = tops.find(t => t !== t1) || (t1 === 'fun' ? 'ten' : 'fun');
    const title = (T.adj[t2] + ' ' + T.noun[t1]);
    const sentences = [pick(T.opener[prof.group] || T.opener.anon, rnd)];
    const echoes = shuffle(prof.echoes, rnd);
    if (echoes[0]) sentences.push(echoes[0]);
    sentences.push(pick(T.trait[t1], rnd));
    const tone = T.tonePriority.find(k => prof.tones.includes(k));
    if (tone && T.tone[tone]) sentences.push(pick(T.tone[tone], rnd));
    else if (echoes[1]) sentences.push(echoes[1]);
    else sentences.push(pick(T.trait[t2], rnd));
    const surprise = rnd() < T.surpriseChance ? pick(T.surprise, rnd) : null;
    return { title, emoji: T.emoji[t1] || '🌸', text: sentences.join(' '), surprise, traits: [t1, t2] };
  }

  function result(answers, products, rnd = Math.random) {
    const prof = profile(answers);
    const rec = recommend(prof, products, rnd);
    const st = story(prof, rnd);
    return {
      flower: rec.picks[0] ? rec.picks[0].plant.name : null,
      title: st.title, emoji: st.emoji, text: st.text, surprise: st.surprise,
      alt: rec.alt, altNote: rec.alt ? D.TEXTS.altNote : null,
      picks: rec.picks
    };
  }

  return { buildSequence, profile, recommend, story, result, tagsOf, qById, qText, groupOf };
});
