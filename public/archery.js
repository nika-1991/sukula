/* „მოარტყი და აირჩიე“ — მშვილდოსნობა: ისარს ისვრი მოძრავ სამიზნეებზე (მცენარე → ქოთანი → შეფუთვა).
   რასაც მოხვდება, ის აირჩევა კონფიგურატორში (app.js-ის select). */
(function () {
  const $ = id => document.getElementById(id);
  const ROUNDS = ['plant', 'pot', 'pkg'];
  const L = {
    ka: { title: ['მოარტყი მცენარეს 🌱', 'ახლა ქოთანს 🪴', 'და ბოლოს შეფუთვას 🎁'], step: ['მცენარე', 'ქოთანი', 'შეფუთვა'],
      hint: 'მოქაჩე თითი უკან და გაუშვი — ან უბრალოდ დააჭირე სამიზნეს', hintD: 'დაუმიზნე მაუსით და დააჭირე',
      hit: 'მოხვდა!', bull: '🎯 ზუსტად ცენტრში!', miss: ['აცდა 🙈', 'ცოტა წინ დაუმიზნე', 'კიდევ სცადე!', 'ახლოს იყო!'],
      none: 'შესაფერისი არ მოიძებნა — ვტოვებთ', done: 'შენი კომპოზიცია მზადაა!', total: 'სულ', shots: 'ისარი',
      cart: '🛒 კალათაში', see: 'ვნახოთ', again: '↻ თავიდან', close: 'დახურვა' },
    en: { title: ['Hit a plant 🌱', 'Now a pot 🪴', 'And finally a wrap 🎁'], step: ['Plant', 'Pot', 'Wrap'],
      hint: 'Pull your finger back and release — or just tap a target', hintD: 'Aim with the mouse and click',
      hit: 'Hit!', bull: '🎯 Bullseye!', miss: ['Missed 🙈', 'Aim a bit ahead', 'Try again!', 'So close!'],
      none: 'Nothing fits — skipping', done: 'Your composition is ready!', total: 'Total', shots: 'arrows',
      cart: '🛒 Add to cart', see: 'Show me', again: '↻ Again', close: 'Close' }
  };
  const tx = () => L[(typeof lang !== 'undefined' && lang === 'en') ? 'en' : 'ka'];
  const sfx = (n, ...a) => { try { if (window.Sfx && Sfx[n]) Sfx[n](...a); } catch (e) {} };
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const BOW = `<svg viewBox="-40 -60 80 90" aria-hidden="true"><path class="ar-limb" d="M-34 6 C-30 -34 30 -34 34 6"/><path class="ar-grip" d="M-6 -24.5h12"/>
    <path class="ar-string" id="arString" d="M-34 6 L0 6 L34 6"/><g id="arNock"><path class="ar-shaft" d="M0 6V-52"/><path class="ar-head" d="M-5 -46 0 -58 5 -46Z"/><path class="ar-fl" d="M0 4l-5 6M0 4l5 6M0 -1l-5 6M0 -1l5 6"/></g></svg>`;
  const ARROW = `<svg viewBox="-6 -60 12 72" aria-hidden="true"><path class="ar-shaft" d="M0 10V-52"/><path class="ar-head" d="M-5 -46 0 -58 5 -46Z"/><path class="ar-fl" d="M0 8l-5 6M0 8l5 6M0 3l-5 6M0 3l5 6"/></svg>`;

  let root, field, bowEl, guide, st = null, raf = 0;

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'ar'; root.id = 'arch';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'მოარტყი და აირჩიე');
    root.innerHTML = `<div class="ar-card">
      <div class="ar-top"><div class="ar-steps" id="arSteps"></div><button class="ar-x" id="arX" type="button" aria-label="დახურვა">×</button></div>
      <div class="ar-title" id="arTitle"></div>
      <div class="ar-field" id="arField">
        <svg class="ar-guide" id="arGuide" aria-hidden="true"><line id="arGl" x1="0" y1="0" x2="0" y2="0"/></svg>
        <div class="ar-bow" id="arBow">${BOW}</div>
        <div class="ar-msg" id="arMsg"></div>
      </div>
      <div class="ar-hint" id="arHint"></div>
      <div class="ar-done" id="arDone" hidden></div>
    </div>`;
    document.body.appendChild(root);
    field = $('arField'); bowEl = $('arBow'); guide = $('arGl');
    $('arX').addEventListener('click', close);
    root.addEventListener('click', e => { if (e.target === root) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('open')) close(); });
    field.addEventListener('pointerdown', down);
    field.addEventListener('pointermove', move);
    field.addEventListener('pointerup', up);
    field.addEventListener('pointercancel', () => { if (st) { st.drag = null; aimOff(); } });
    field.addEventListener('pointerleave', e => { if (st && !st.drag && e.pointerType === 'mouse') aimOff(); });
    addEventListener('resize', () => { if (st && root.classList.contains('open')) layout(); });
  }

  function open() {
    if (typeof DATA === 'undefined' || !DATA.plant || !DATA.plant.length) return;
    build();
    root.classList.add('open');
    document.documentElement.classList.add('quiz-lock');
    $('arHint').textContent = fine.matches ? tx().hintD : tx().hint;
    st = { round: 0, picks: {}, shots: 0, busy: false, arrows: [], lanes: [], drag: null, aim: null, t: performance.now() };
    requestAnimationFrame(() => startRound(0));
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() {
    if (!root) return;
    root.classList.remove('open');
    document.documentElement.classList.remove('quiz-lock');
    cancelAnimationFrame(raf); raf = 0; st = null;
    if (typeof renderPreview === 'function') renderPreview(false);
  }

  function steps() {
    const t = tx();
    $('arSteps').innerHTML = ROUNDS.map((r, i) => {
      const p = st.picks[r];
      return `<div class="ar-step${i === st.round ? ' on' : ''}${p ? ' got' : ''}"><i>${p ? thumb(r, p) : i + 1}</i><span>${t.step[i]}</span></div>`;
    }).join('<b class="ar-sep" aria-hidden="true"></b>');
  }

  // რაუნდის სამიზნეები: მხოლოდ ის, რაც არჩეულ მცენარეს ერგება
  function pool(type) {
    const all = DATA[type] || [];
    return all.filter(p => typeof fitsSel !== 'function' || fitsSel(type, p));
  }
  function startRound(i) {
    st.round = i; st.busy = false;
    if (i >= ROUNDS.length) return finish();
    const type = ROUNDS[i], items = pool(type);
    steps();
    $('arTitle').textContent = tx().title[i];
    field.querySelectorAll('.ar-t,.ar-arrow').forEach(e => e.remove());
    st.arrows = [];
    if (!items.length) { msg(tx().none); st.busy = true; setTimeout(() => startRound(i + 1), 1200); return; }
    st.type = type; st.items = items;
    layout(true);
  }

  // ზოლები და სამიზნეები ველის ზომის მიხედვით
  function layout(fresh) {
    const W = field.clientWidth, H = field.clientHeight;
    if (!W || !H || !st.items) return;
    const R = Math.round(Math.max(30, Math.min(52, W / 9, H / 11)));
    st.R = R; st.W = W; st.H = H;
    st.bow = { x: W / 2, y: H - Math.max(46, R * 1.15) };
    bowEl.style.transform = `translate(${st.bow.x}px,${st.bow.y}px) translate(-50%,-62%) rotate(${st.ang || 0}rad)`;
    if (!fresh) return;
    const n = st.items.length, nl = n === 1 ? 1 : n >= 6 && H > 420 ? 3 : 2;
    const shuffled = st.items.slice().sort(() => Math.random() - .5);
    const top = R + 22, bottom = st.bow.y - R * 3.3;
    const gapY = nl > 1 ? (bottom - top) / (nl - 1) : 0;
    const speedK = calm.matches ? .45 : 1 + st.round * .18;
    st.lanes = [];
    for (let l = 0; l < nl; l++) {
      let li = shuffled.filter((_, k) => k % nl === l);
      const sp = Math.max(R * 2 + 34, Math.min(W / 2.2, W / Math.max(1, li.length)));
      const need = Math.ceil((W + sp * 2) / sp);
      const base = li.slice(); while (li.length < need) li = li.concat(base);
      const lane = { y: nl > 1 ? top + gapY * l : (top + bottom) / 2, dir: l % 2 ? -1 : 1, v: (52 + l * 14 + Math.random() * 12) * speedK, sp, len: li.length * sp, off: Math.random() * sp, ts: [] };
      li.forEach((p, k) => {
        const el = document.createElement('div');
        el.className = 'ar-t';
        el.style.setProperty('--r', R + 'px');
        el.innerHTML = `<div class="ar-ring"><div class="ar-th">${thumb(st.type, p)}</div></div><div class="ar-nm">${esc(pName(p))}<b>${p.price ? GEL(p.price) : T[lang].free}</b></div>`;
        field.insertBefore(el, bowEl);
        lane.ts.push({ el, p, k, x: 0 });
      });
      st.lanes.push(lane);
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!st) return;
    const dt = Math.min(.05, (now - st.t) / 1000); st.t = now;
    for (const lane of st.lanes) {
      if (!lane.hold) lane.off = (lane.off + lane.v * dt * lane.dir) % lane.len;
      for (const t of lane.ts) {
        let x = (t.k * lane.sp + lane.off) % lane.len; if (x < 0) x += lane.len;
        x -= lane.sp;
        t.x = x; t.y = lane.y;
        t.el.style.transform = `translate(${x}px,${lane.y}px)`;
      }
    }
    for (const a of st.arrows) {
      if (a.done) continue;
      a.x += a.vx * dt; a.y += a.vy * dt;
      a.el.style.transform = `translate(${a.x}px,${a.y}px) rotate(${a.ang}rad)`;
      const hit = findHit(a);
      if (hit) { stick(a, hit); continue; }
      if (a.y < -80 || a.x < -80 || a.x > st.W + 80) { a.done = true; a.el.remove(); missed(); }
    }
    st.arrows = st.arrows.filter(a => !a.gone);
  }
  function findHit(a) {
    let best = null, bd = Infinity;
    for (const lane of st.lanes) for (const t of lane.ts) {
      const d = Math.hypot(a.x - t.x, a.y - t.y);
      if (d < st.R * .95 && d < bd) { bd = d; best = { t, lane, d }; }
    }
    return best;
  }

  /* ---------- დამიზნება: მოქაჩვა უკან (ტელეფონი) / მაუსი (კომპიუტერი) / დაჭერა ---------- */
  function pt(e) { const r = field.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function down(e) {
    if (!st || st.busy || !st.lanes.length) return;
    e.preventDefault();
    try { field.setPointerCapture(e.pointerId); } catch (x) {}
    st.drag = { s: pt(e), c: pt(e), mouse: e.pointerType === 'mouse' };
    if (st.drag.mouse) aimAt(st.drag.c);
  }
  function move(e) {
    if (!st || st.busy) return;
    const p = pt(e);
    if (!st.drag) { if (e.pointerType === 'mouse') aimAt(p); return; }
    st.drag.c = p;
    if (st.drag.mouse) return aimAt(p);
    const dx = p.x - st.drag.s.x, dy = p.y - st.drag.s.y, d = Math.hypot(dx, dy);
    if (d > 12) aimDir(-dx / d, -dy / d, Math.min(1, d / 120));
  }
  function up(e) {
    if (!st || !st.drag) return;
    const dr = st.drag; st.drag = null;
    if (st.busy) return aimOff();
    const p = pt(e), dx = p.x - dr.s.x, dy = p.y - dr.s.y, d = Math.hypot(dx, dy);
    if (dr.mouse || d <= 12) aimAt(p);           // დაჭერა სამიზნეზე / მაუსი
    if (st.aim) shoot(st.aim);
  }
  function aimAt(p) {
    const dx = p.x - st.bow.x, dy = p.y - st.bow.y, d = Math.hypot(dx, dy);
    if (d < 8) return;
    aimDir(dx / d, dy / d, .7);
  }
  function aimDir(ux, uy, pow) {
    if (uy > -0.18) { uy = -0.18; const k = Math.sqrt(1 - uy * uy); ux = Math.sign(ux || 1) * k; }  // მხოლოდ ზემოთ
    st.aim = { ux, uy, pow };
    st.ang = Math.atan2(ux, -uy);
    layout(false);
    const len = Math.max(st.H, st.W) * 1.2, b = st.bow;
    guide.setAttribute('x1', b.x + ux * 40); guide.setAttribute('y1', b.y + uy * 40);
    guide.setAttribute('x2', b.x + ux * len); guide.setAttribute('y2', b.y + uy * len);
    field.classList.add('aiming');
    field.style.setProperty('--pow', pow.toFixed(2));
    const s = $('arString'); if (s) s.setAttribute('d', `M-34 6 L0 ${6 + pow * 14} L34 6`);
    const n = $('arNock'); if (n) n.setAttribute('transform', `translate(0 ${pow * 14})`);
  }
  function aimOff() {
    field.classList.remove('aiming');
    const s = $('arString'); if (s) s.setAttribute('d', 'M-34 6 L0 6 L34 6');
    const n = $('arNock'); if (n) n.removeAttribute('transform');
  }
  function shoot(aim) {
    const el = document.createElement('div');
    el.className = 'ar-arrow'; el.innerHTML = ARROW;
    field.insertBefore(el, bowEl);
    const v = 1250 + aim.pow * 600, b = st.bow;
    st.arrows.push({ el, x: b.x + aim.ux * 30, y: b.y + aim.uy * 30, vx: aim.ux * v, vy: aim.uy * v, ang: Math.atan2(aim.ux, -aim.uy) });
    st.shots++;
    st.aim = null; aimOff();
    bowEl.classList.remove('twang'); void bowEl.offsetWidth; bowEl.classList.add('twang');
    sfx('whoosh');
  }
  function missed() {
    if (!st || st.busy) return;
    const m = tx().miss; msg(m[Math.floor(Math.random() * m.length)], 'miss');
    sfx('tick', 0, true);
  }

  /* ---------- მოხვედრა: ისარი რჩება სამიზნეში, ის აირჩევა ---------- */
  function stick(a, h) {
    if (st.busy) { a.done = true; a.el.remove(); return; }
    a.done = true; st.busy = true;
    const { t, lane, d } = h, R = st.R;
    lane.hold = true; st.lanes.forEach(l => { l.v *= .25; });
    a.el.classList.add('stuck');
    a.el.style.transform = `translate(${a.x - t.x + R}px,${a.y - t.y + R}px) rotate(${a.ang}rad)`;
    t.el.querySelector('.ar-ring').appendChild(a.el);
    t.el.classList.add('hit');
    const bull = d < R * .38;
    if (bull) t.el.classList.add('bull');
    msg(bull ? tx().bull : tx().hit, 'hit');
    sfx('pop', 2 + st.round * 2); if (bull) setTimeout(() => sfx('sparkle'), 90);
    const type = st.type, p = t.p;
    st.picks[type] = p;
    if (typeof select === 'function') select(type, p.id);
    if (typeof centerSelected === 'function') { centerSelected(type); if (typeof markCenter === 'function') markCenter(reelOf(type)); }
    steps();
    setTimeout(() => { if (st) startRound(st.round + 1); }, 1250);
  }

  let msgT;
  function msg(s, cls) {
    const m = $('arMsg'); m.textContent = s; m.className = 'ar-msg show ' + (cls || '');
    clearTimeout(msgT); msgT = setTimeout(() => { m.className = 'ar-msg'; }, 1000);
  }

  function finish() {
    st.busy = true;
    const t = tx(), c = typeof cur === 'function' ? cur() : {};
    const rows = ROUNDS.filter(r => c[r]).map(r => `<div class="ar-pick"><i>${thumb(r, c[r])}</i><span>${esc(pName(c[r]))}</span><b>${c[r].price ? GEL(c[r].price) : T[lang].free}</b></div>`).join('');
    const total = typeof curPrice === 'function' ? curPrice() : 0;
    const d = $('arDone');
    d.innerHTML = `<h3>${t.done}</h3><div class="ar-picks">${rows}</div>
      <div class="ar-sum"><span>${t.total}</span><b>${GEL(total)}</b><small>${st.shots} ${t.shots} 🏹</small></div>
      <div class="ar-btns"><button type="button" class="ar-b pri" data-a="cart">${t.cart}</button><button type="button" class="ar-b" data-a="see">${t.see}</button><button type="button" class="ar-b" data-a="again">${t.again}</button></div>`;
    d.hidden = false; root.classList.add('fin');
    sfx('reveal');
    d.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a; sfx('tap');
      if (a === 'again') { d.hidden = true; root.classList.remove('fin'); st.picks = {}; st.shots = 0; startRound(0); return; }
      d.hidden = true; root.classList.remove('fin'); close();
      if (a === 'cart') { const ab = $('addBtn'); if (ab && !ab.disabled) ab.click(); }
      else { const v = $('viewer'); if (v) v.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }));
  }

  /* ---------- გახსნის ღილაკები + პანელის შესავალი (ნამდვილი პროდუქტები სამიზნეებზე) ---------- */
  document.addEventListener('click', e => {
    if (e.target.closest('#archMini,[data-gi-start="archery"]')) { sfx('tap'); open(); }
  });
  function teaser() {
    const box = $('arTeaser');
    if (!box || typeof DATA === 'undefined' || !DATA.plant || !DATA.plant.length) return false;
    const pick = t => { const a = DATA[t] || []; return a[Math.floor(Math.random() * a.length)]; };
    box.innerHTML = ROUNDS.map(r => { const p = pick(r); return p ? `<div class="ar-t ar-demo" style="--r:34px"><div class="ar-ring"><div class="ar-th">${thumb(r, p)}</div></div></div>` : ''; }).join('');
    return true;
  }
  const tw = setInterval(() => { if (teaser()) clearInterval(tw); }, 500);
  setTimeout(() => clearInterval(tw), 30000);
  window.Archery = { open, close };
})();
