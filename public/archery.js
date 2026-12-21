/* „მოარტყი და აირჩიე“ — მშვილდოსნობა პირდაპირ „იღბლის“ ჩანართში (სლოტის ადგილას).
   მშვილდოსანი ზურგით დგას, ისარს ისვრი მოძრავ სამიზნეებზე: მცენარე → ქოთანი → შეფუთვა.
   რასაც მოხვდება, ის აირჩევა კონფიგურატორში (app.js-ის select). */
(function () {
  const $ = id => document.getElementById(id);
  const ROUNDS = ['plant', 'pot', 'pkg'];
  const L = {
    ka: { title: ['მოარტყი მცენარეს 🌱', 'ახლა ქოთანს 🪴', 'ბოლოს შეფუთვას 🎁'], step: ['მცენარე', 'ქოთანი', 'შეფუთვა'],
      hint: 'მოქაჩე თითი უკან და გაუშვი', hintD: 'დაუმიზნე მაუსით და დააჭირე',
      hit: 'მოხვდა!', bull: '🎯 ცენტრში!', miss: ['აცდა 🙈', 'ცოტა წინ დაუმიზნე', 'კიდევ სცადე!', 'ახლოს იყო!'],
      none: 'შესაფერისი არ მოიძებნა', done: 'კომპოზიცია მზადაა!', total: 'სულ', shots: 'ისარი',
      cart: '🛒 კალათაში', again: '↻ თავიდან' },
    en: { title: ['Hit a plant 🌱', 'Now a pot 🪴', 'Finally a wrap 🎁'], step: ['Plant', 'Pot', 'Wrap'],
      hint: 'Pull your finger back and release', hintD: 'Aim with the mouse and click',
      hit: 'Hit!', bull: '🎯 Bullseye!', miss: ['Missed 🙈', 'Aim a bit ahead', 'Try again!', 'So close!'],
      none: 'Nothing fits', done: 'Your composition is ready!', total: 'Total', shots: 'arrows',
      cart: '🛒 Add to cart', again: '↻ Again' }
  };
  const tx = () => L[(typeof lang !== 'undefined' && lang === 'en') ? 'en' : 'ka'];
  const sfx = (n, ...a) => { try { if (window.Sfx && Sfx[n]) Sfx[n](...a); } catch (e) {} };
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* მშვილდოსანი ზურგიდან (0,0 = მხრების ცენტრი, მბრუნავი წერტილი). k = PX / ერთეული */
  const VB = { x: -66, y: -140, w: 132, h: 180 };
  const ARCHER = `<svg viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" aria-hidden="true">
    <path class="ar-arm" d="M-31 -2 Q-30 -58 -4 -100"/>
    <path class="ar-arm" id="arPull" d="M31 -2 Q30 -38 4 -72"/>
    <path class="ar-body" d="M-50 40 C-50 4 -38 -8 0 -10 C38 -8 50 4 50 40Z"/>
    <path class="ar-tail" d="M5 -24 C14 -10 6 6 13 22"/>
    <circle class="ar-hair" cx="0" cy="-30" r="16"/>
    <path class="ar-band" d="M-14 -38 Q0 -46 14 -38"/>
    <path class="ar-limb" d="M-36 -70 C-32 -114 32 -114 36 -70"/>
    <path class="ar-grip" d="M-6 -102.5h12"/>
    <path class="ar-string" id="arString" d="M-36 -70 L0 -70 L36 -70"/>
    <g id="arNock"><path class="ar-shaft" d="M0 -70V-128"/><path class="ar-head" d="M-5 -122 0 -135 5 -122Z"/><path class="ar-fl" d="M0 -72l-5 6M0 -72l5 6M0 -77l-5 6M0 -77l5 6"/></g>
  </svg>`;
  const ARROW = `<svg viewBox="-6 -60 12 72" aria-hidden="true"><path class="ar-shaft" d="M0 10V-52"/><path class="ar-head" d="M-5 -46 0 -58 5 -46Z"/><path class="ar-fl" d="M0 8l-5 6M0 8l5 6M0 3l-5 6M0 3l5 6"/></svg>`;

  let host, field, archer, guide, st = null, raf = 0, built = false;

  function build() {
    host = $('arInline'); if (!host || built) return !!host;
    built = true;
    host.innerHTML = `<div class="ar-hd"><div class="ar-steps" id="arSteps"></div><div class="ar-title" id="arTitle"></div><div class="ar-hint" id="arHint"></div></div>
      <div class="ar-field" id="arField">
        <svg class="ar-guide" aria-hidden="true"><line id="arGl" x1="0" y1="0" x2="0" y2="0"/></svg>
        <div class="ar-archer" id="arArcher">${ARCHER}</div>
        <div class="ar-msg" id="arMsg"></div>
        <div class="ar-done" id="arDone" hidden></div>
      </div>`;
    field = $('arField'); archer = $('arArcher'); guide = $('arGl');
    field.addEventListener('pointerdown', down);
    field.addEventListener('pointermove', move);
    field.addEventListener('pointerup', up);
    field.addEventListener('pointercancel', () => { if (st) { st.drag = null; aimOff(); } });
    field.addEventListener('pointerleave', e => { if (st && !st.drag && e.pointerType === 'mouse') aimOff(); });
    addEventListener('resize', () => { if (st) { clearTimeout(st.rz); st.rz = setTimeout(() => { if (st && st.items) layout(true); }, 150); } });
    return true;
  }

  // ჩანს თუ არა: „იღბლის“ ჩანართი + ბორბალში აქტიური თამაში = archery
  function visible() {
    const s = $('slots'), pnl = document.querySelector('.panel[data-panel="game"]');
    return !!(s && s.dataset.game === 'archery' && pnl && pnl.classList.contains('on') && $('arInline') && $('arInline').clientWidth);
  }
  function sync() {
    if (visible()) {
      if (typeof DATA === 'undefined' || !DATA.plant || !DATA.plant.length) return;
      if (!build()) return;
      if (!st) start(); else if (!raf) { st.t = performance.now(); raf = requestAnimationFrame(loop); }
    } else if (raf) { cancelAnimationFrame(raf); raf = 0; if (st) { st.drag = null; aimOff(); } }
  }
  function start() {
    $('arHint').textContent = fine.matches ? tx().hintD : tx().hint;
    $('arDone').hidden = true; $('arHint').classList.remove('gone');
    st = { round: 0, picks: {}, shots: 0, busy: false, arrows: [], lanes: [], drag: null, aim: null, ang: 0, t: performance.now() };
    startRound(0);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }

  function steps() {
    const t = tx();
    $('arSteps').innerHTML = ROUNDS.map((r, i) => {
      const p = st.picks[r];
      return `<div class="ar-step${i === st.round ? ' on' : ''}${p ? ' got' : ''}" title="${t.step[i]}"><i>${p ? thumb(r, p) : i + 1}</i></div>`;
    }).join('<b class="ar-sep" aria-hidden="true"></b>');
  }
  const pool = type => (DATA[type] || []).filter(p => typeof fitsSel !== 'function' || fitsSel(type, p));
  function startRound(i) {
    st.round = i; st.busy = false;
    if (i >= ROUNDS.length) return finish();
    const type = ROUNDS[i], items = pool(type);
    steps();
    $('arTitle').textContent = tx().title[i];
    field.querySelectorAll('.ar-t,.ar-arrow').forEach(e => e.remove());
    st.arrows = []; st.lanes = [];
    if (!items.length) { msg(tx().none); st.busy = true; setTimeout(() => { if (st) startRound(i + 1); }, 1200); return; }
    st.type = type; st.items = items;
    layout(true);
  }

  // ზომები: მშვილდოსანი ქვემოთ, სამიზნეები შორს (ზემოთ პატარები — პერსპექტივა)
  const depth = y => .58 + .42 * Math.max(0, Math.min(1, y / st.H));
  function layout(fresh) {
    const W = field.clientWidth, H = field.clientHeight;
    if (!W || !H) return;
    st.W = W; st.H = H;
    const AH = Math.round(Math.min(170, Math.max(110, H * .34)));
    st.k = AH / VB.h;
    st.piv = { x: W / 2, y: H - 40 * st.k };
    archer.style.height = AH + 'px'; archer.style.width = Math.round(AH * VB.w / VB.h) + 'px';
    placeArcher();
    if (!fresh || !st.items) return;
    field.querySelectorAll('.ar-t').forEach(e => e.remove());
    const R0 = Math.round(Math.max(28, Math.min(50, W / 8.5)));
    const topY = R0 * .62 + 10, botY = st.piv.y - 140 * st.k - R0 - 14;
    const n = st.items.length, nl = n === 1 || botY - topY < R0 * 2.2 ? 1 : n >= 6 && botY - topY > R0 * 4.6 ? 3 : 2;
    const shuffled = st.items.slice().sort(() => Math.random() - .5);
    const speedK = calm.matches ? .45 : 1 + st.round * .18;
    st.lanes = [];
    for (let l = 0; l < nl; l++) {
      const y = nl > 1 ? topY + (botY - topY) * l / (nl - 1) : (topY + botY) / 2;
      const R = Math.round(R0 * depth(y));
      let li = shuffled.filter((_, k) => k % nl === l);
      const sp = Math.max(R * 2 + 26, Math.min(W / 2, W / Math.max(1, li.length)));
      const need = Math.ceil((W + sp * 2) / sp);
      const base = li.slice(); while (li.length < need) li = li.concat(base);
      const lane = { y, R, dir: l % 2 ? -1 : 1, v: (40 + l * 12 + Math.random() * 10) * speedK * depth(y), sp, len: li.length * sp, off: Math.random() * sp, ts: [] };
      li.forEach((p, k) => {
        const el = document.createElement('div');
        el.className = 'ar-t';
        el.style.setProperty('--r', R + 'px');
        el.innerHTML = `<div class="ar-ring"><div class="ar-th">${thumb(st.type, p)}</div></div><div class="ar-nm">${esc(pName(p))}</div>`;
        field.insertBefore(el, archer);
        lane.ts.push({ el, p, k, x: -999 });
      });
      st.lanes.push(lane);
    }
  }
  function placeArcher() {
    archer.style.transform = `translate(${st.piv.x}px,${st.piv.y}px) translate(-50%,${(VB.y / VB.h * 100).toFixed(2)}%) rotate(${st.ang}rad)`;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!st) return;
    const dt = Math.min(.05, (now - st.t) / 1000); st.t = now;
    for (const lane of st.lanes) {
      if (!lane.hold) lane.off = (lane.off + lane.v * dt * lane.dir) % lane.len;
      for (const t of lane.ts) {
        let x = (t.k * lane.sp + lane.off) % lane.len; if (x < 0) x += lane.len;
        x -= lane.sp; t.x = x; t.y = lane.y;
        t.el.style.transform = `translate(${x}px,${lane.y}px)`;
      }
    }
    for (const a of st.arrows) {
      if (a.done) continue;
      a.x += a.vx * dt; a.y += a.vy * dt;
      a.el.style.transform = `translate(${a.x}px,${a.y}px) rotate(${a.ang}rad) scale(${depth(a.y).toFixed(3)})`;
      const hit = findHit(a);
      if (hit) { stick(a, hit); continue; }
      if (a.y < -60 || a.x < -60 || a.x > st.W + 60) { a.done = true; a.el.remove(); missed(); }
    }
    st.arrows = st.arrows.filter(a => !a.done || a.el.isConnected && a.stuck);
  }
  function findHit(a) {
    let best = null, bd = Infinity;
    for (const lane of st.lanes) for (const t of lane.ts) {
      const d = Math.hypot(a.x - t.x, a.y - t.y);
      if (d < lane.R * .95 && d < bd) { bd = d; best = { t, lane, d }; }
    }
    return best;
  }

  /* ---------- დამიზნება ---------- */
  function pt(e) { const r = field.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function down(e) {
    if (!st || st.busy || !st.lanes.length || e.target.closest('.ar-done')) return;
    e.preventDefault();
    try { field.setPointerCapture(e.pointerId); } catch (x) {}
    st.drag = { s: pt(e), mouse: e.pointerType === 'mouse' };
    if (st.drag.mouse) aimAt(st.drag.s);
  }
  function move(e) {
    if (!st || st.busy) return;
    const p = pt(e);
    if (!st.drag) { if (e.pointerType === 'mouse') aimAt(p); return; }
    if (st.drag.mouse) return aimAt(p);
    const dx = p.x - st.drag.s.x, dy = p.y - st.drag.s.y, d = Math.hypot(dx, dy);
    if (d > 10) aimDir(-dx / d, -dy / d, Math.min(1, d / 110));
  }
  function up(e) {
    if (!st || !st.drag) return;
    const dr = st.drag; st.drag = null;
    if (st.busy) return aimOff();
    const p = pt(e), d = Math.hypot(p.x - dr.s.x, p.y - dr.s.y);
    if (dr.mouse || d <= 10) aimAt(p);           // მაუსი / უბრალო დაჭერა სამიზნეზე
    if (st.aim) shoot(st.aim);
  }
  function aimAt(p) {
    const o = launch(), dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy);
    if (d < 8) return;
    aimDir(dx / d, dy / d, .7);
  }
  function aimDir(ux, uy, pow) {
    const MAX = 1.05;                                   // ±60°
    let ang = Math.atan2(ux, -uy); ang = Math.max(-MAX, Math.min(MAX, ang));
    ux = Math.sin(ang); uy = -Math.cos(ang);
    st.aim = { ux, uy, pow }; st.ang = ang;
    placeArcher();
    const o = launch(), len = Math.max(st.H, st.W) * 1.3;
    guide.setAttribute('x1', o.x); guide.setAttribute('y1', o.y);
    guide.setAttribute('x2', o.x + ux * len); guide.setAttribute('y2', o.y + uy * len);
    field.classList.add('aiming'); field.style.setProperty('--pow', pow.toFixed(2));
    const dp = pow * 16;
    $('arString').setAttribute('d', `M-36 -70 L0 ${-70 + dp} L36 -70`);
    $('arNock').setAttribute('transform', `translate(0 ${dp})`);
    $('arPull').setAttribute('d', `M31 -2 Q30 ${-38 + dp / 2} 4 ${-72 + dp}`);
  }
  function aimOff() {
    if (!field) return;
    field.classList.remove('aiming');
    $('arString').setAttribute('d', 'M-36 -70 L0 -70 L36 -70');
    $('arNock').removeAttribute('transform');
    $('arPull').setAttribute('d', 'M31 -2 Q30 -38 4 -72');
  }
  // ისრის წვერი მშვილდზე (მბრუნავი წერტილიდან 135 ერთეულით მიზნის მიმართულებით)
  function launch() {
    const r = 135 * st.k, a = st.ang;
    return { x: st.piv.x + Math.sin(a) * r, y: st.piv.y - Math.cos(a) * r };
  }
  function shoot(aim) {
    const el = document.createElement('div');
    el.className = 'ar-arrow'; el.innerHTML = ARROW;
    field.insertBefore(el, archer);
    const o = launch(), v = 1150 + aim.pow * 550;
    st.arrows.push({ el, x: o.x, y: o.y, vx: aim.ux * v, vy: aim.uy * v, ang: Math.atan2(aim.ux, -aim.uy) });
    st.shots++; st.aim = null; aimOff();
    $('arHint').classList.add('gone');
    archer.classList.remove('twang'); void archer.offsetWidth; archer.classList.add('twang');
    sfx('whoosh');
  }
  function missed() {
    if (!st || st.busy) return;
    const m = tx().miss; msg(m[Math.floor(Math.random() * m.length)], 'miss');
    sfx('tick', 0, true);
  }

  /* ---------- მოხვედრა ---------- */
  function stick(a, h) {
    a.done = true;
    if (st.busy) { a.el.remove(); return; }
    st.busy = true; a.stuck = true;
    const { t, lane, d } = h, R = lane.R;
    lane.hold = true; st.lanes.forEach(l => { l.v *= .25; });
    a.el.classList.add('stuck');
    a.el.style.transform = `translate(${a.x - t.x + R}px,${a.y - t.y + R}px) rotate(${a.ang}rad) scale(${depth(a.y).toFixed(3)})`;
    t.el.querySelector('.ar-ring').appendChild(a.el);
    t.el.classList.add('hit');
    const bull = d < R * .38; if (bull) t.el.classList.add('bull');
    msg(bull ? tx().bull : tx().hit, 'hit');
    sfx('pop', 2 + st.round * 2); if (bull) setTimeout(() => sfx('sparkle'), 90);
    const type = st.type, p = t.p;
    st.picks[type] = p;
    if (typeof select === 'function') select(type, p.id);
    if (typeof centerSelected === 'function') centerSelected(type);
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
    const picks = ROUNDS.filter(r => c[r]).map(r => `<i title="${esc(pName(c[r]))}">${thumb(r, c[r])}</i>`).join('<b>+</b>');
    const d = $('arDone');
    d.innerHTML = `<h3>${t.done}</h3><div class="ar-picks">${picks}</div>
      <div class="ar-sum">${t.total} <b>${GEL(typeof curPrice === 'function' ? curPrice() : 0)}</b> <small>· ${st.shots} ${t.shots} 🏹</small></div>
      <div class="ar-btns"><button type="button" class="ar-b pri" data-a="cart">${t.cart}</button><button type="button" class="ar-b" data-a="again">${t.again}</button></div>`;
    d.hidden = false;
    sfx('reveal');
    d.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      sfx('tap');
      if (b.dataset.a === 'cart') { const ab = $('addBtn'); if (ab && !ab.disabled) ab.click(); }
      start();
    }));
  }

  // აქტიური თამაში / ჩანართი იცვლება → ვრთავთ ან ვაჩერებთ
  const slots = $('slots');
  if (slots) new MutationObserver(sync).observe(slots, { attributes: true, attributeFilter: ['data-game'] });
  const pnl = document.querySelector('.panel[data-panel="game"]');
  if (pnl) new MutationObserver(sync).observe(pnl, { attributes: true, attributeFilter: ['class'] });
  const boot = setInterval(() => { if (typeof DATA !== 'undefined' && DATA.plant && DATA.plant.length) { clearInterval(boot); sync(); } }, 300);
  document.addEventListener('click', e => { if (e.target.closest('#archMini') && st && !st.busy && $('arDone').hidden === false) start(); });
  window.Archery = { sync };
})();
