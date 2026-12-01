/* „გადაარჩინე ყვავილი“ — ინტერფეისი.
   დონე იქმნება PipesCore-ით, ყოველი დაწკაპუნება იწერება და დასრულებისას სერვერს ეგზავნება.
   სერვერი სვლებს თავიდან ათამაშებს და თავად ითვლის ქულას/ვარსკვლავებს. */
(function () {
  const P = window.PipesCore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function api(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'შეცდომა, სცადე თავიდან');
    return d;
  }
  let toastT = 0;
  function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

  /* ---------- ხმა ---------- */
  function syncSound() { const b = $('soundBtn'); b.classList.toggle('off', !Sfx.on); b.setAttribute('aria-pressed', String(Sfx.on)); }
  $('soundBtn').addEventListener('click', () => { Sfx.set(!Sfx.on); syncSound(); if (Sfx.on) Sfx.tap(); });
  syncSound();

  /* ---------- ლოკალური პროგრესი (სერვერის ასლი) ---------- */
  const LS = 'sk_pipes_v1';
  function local() { try { return JSON.parse(localStorage.getItem(LS)) || { stars: {} }; } catch (e) { return { stars: {} }; } }
  function saveLocal(level, stars) {
    const l = local(); l.stars[level] = Math.max(l.stars[level] || 0, stars);
    try { localStorage.setItem(LS, JSON.stringify(l)); } catch (e) {}
  }

  let H = null;                                  // /api/pipes/home
  const CFG = () => H || { hintCost: 20, movePenalty: 5, tiers: [] };
  function starsMap() {
    const m = Object.assign({}, local().stars);
    if (H) for (const p of H.progress) m[p.level] = Math.max(m[p.level] || 0, p.stars);
    return m;
  }

  /* ═════════════ ხატვა: მილები ═════════════ */
  const NS = 'http://www.w3.org/2000/svg';
  const KIND_OF = {};                            // ნიღაბი → [ტიპი, დატრიალება]
  for (const k of ['I', 'L', 'T', 'X', 'E']) for (let r = 0; r < 4; r++) { const m = P.rotN(P.BASE[k], r); if (!(m in KIND_OF)) KIND_OF[m] = [k, r]; }

  function tileSVG(kind) {
    const arms = [0, 1, 2, 3].filter(d => P.has(P.BASE[kind], d));
    const g = (d, inner) => `<g transform="rotate(${d * 90} 50 50)">${inner}</g>`;
    let s = `<svg viewBox="0 0 100 100" aria-hidden="true"><g class="rot">`;
    s += arms.map(d => g(d, '<line class="p-out" x1="50" y1="50" x2="50" y2="0"/>')).join('');
    if (kind !== 'I') s += '<circle class="p-joint" cx="50" cy="50" r="15.5"/>';
    s += arms.map(d => g(d, '<line class="p-body" x1="50" y1="50" x2="50" y2="0"/><line class="p-hi" x1="42" y1="50" x2="42" y2="9"/>')).join('');
    if (kind !== 'I') s += '<circle cx="50" cy="50" r="12.5" fill="#E6EEF3"/>';
    s += arms.map(d => g(d, '<line class="p-ch" x1="50" y1="50" x2="50" y2="2"/>')).join('');
    if (kind !== 'I') s += '<circle class="p-jin" cx="50" cy="50" r="6"/>';
    s += arms.map(d => g(d, `<path class="w" data-d="${d}" d="M50 0 L50 50"/><path class="wf" d="M50 0 L50 50"/><rect class="p-col" x="34" y="0" width="32" height="7" rx="2"/>`)).join('');
    s += '<circle class="w-j" cx="50" cy="50" r="7"/>';
    return s + '</g></svg>';
  }

  // ონკანი / წყლის ავზი
  const SRC_SVG = `<svg viewBox="0 0 100 150" aria-hidden="true">
    <defs><linearGradient id="tankG" x1="0" x2="1"><stop offset="0" stop-color="#8FD3FF"/><stop offset=".55" stop-color="#5BB8F0"/><stop offset="1" stop-color="#3C97D6"/></linearGradient></defs>
    <rect x="-6" y="34" width="66" height="104" rx="16" fill="url(#tankG)" stroke="#2F6F95" stroke-width="3"/>
    <path d="M-3 66 q 10 -7 20 0 t 20 0 t 20 0 v 66 a 13 13 0 0 1 -13 13 h-34 a 13 13 0 0 1 -13 -13z" fill="#2E9BEA" opacity=".55"/>
    <rect x="2" y="26" width="50" height="12" rx="6" fill="#3C97D6" stroke="#2F6F95" stroke-width="3"/>
    <path d="M26 82 c -6 9 -9 13 -9 18 a 9 9 0 0 0 18 0 c 0 -5 -3 -9 -9 -18z" fill="#fff" opacity=".9"/>
    <ellipse cx="10" cy="52" rx="4" ry="10" fill="#fff" opacity=".45"/>
    <line x1="58" y1="93" x2="101" y2="93" stroke="#5F7F95" stroke-width="30"/>
    <line x1="58" y1="93" x2="101" y2="93" stroke="#E6EEF3" stroke-width="24"/>
    <line x1="58" y1="93" x2="101" y2="93" stroke="#AFC2CF" stroke-width="11"/>
    <line class="stream" x1="58" y1="93" x2="101" y2="93" stroke="#2E9BEA" stroke-width="12"/>
    <line x1="80" y1="80" x2="80" y2="64" stroke="#5F7F95" stroke-width="5"/>
    <g class="valve" style="transform-origin:80px 60px"><circle cx="80" cy="60" r="12" fill="none" stroke="#E8505B" stroke-width="5"/>
      <path d="M80 48 V72 M68 60 H92" stroke="#E8505B" stroke-width="4"/><circle cx="80" cy="60" r="3.5" fill="#B83A44"/></g>
    <path class="drip" d="M92 110 c -3 5 -5 7 -5 9.5 a 5 5 0 0 0 10 0 c 0 -2.5 -2 -4.5 -5 -9.5z" fill="#2E9BEA"/>
  </svg>`;

  // ყვავილი ქოთანში (დამჭკნარი → აყვავებული)
  const FLOWERS = [
    { p: '#F7A1C4', p2: '#E0578C', c: '#FFD54F' },     // ვარდისფერი
    { p: '#FF6B81', p2: '#D6304F', c: '#FFE082' },     // წითელი
    { p: '#FFD02E', p2: '#F2A900', c: '#7A4A1E' },     // მზესუმზირა
    { p: '#C3A0FF', p2: '#8E5BD8', c: '#FFD54F' },     // იისფერი
    { p: '#FFA36C', p2: '#F06B2D', c: '#FFF1A8' },     // ნარინჯისფერი
    { p: '#FFFFFF', p2: '#E8DDF5', c: '#FFC93C' }      // გვირილა
  ];
  function flowerSVG(v) {
    const F = FLOWERS[v % FLOWERS.length], cx = 60, cy = 66;
    let petals = '';
    for (let i = 0; i < 8; i++) petals += `<ellipse cx="${cx}" cy="${cy - 15}" rx="8.5" ry="15" transform="rotate(${i * 45} ${cx} ${cy})" fill="url(#ptG${v})" stroke="${F.p2}" stroke-width="1.2"/>`;
    for (let i = 0; i < 8; i++) petals += `<ellipse cx="${cx}" cy="${cy - 10}" rx="6" ry="10" transform="rotate(${i * 45 + 22.5} ${cx} ${cy})" fill="${F.p2}" opacity=".55"/>`;
    return `<svg viewBox="0 0 115 250" aria-hidden="true">
      <defs><radialGradient id="ptG${v}"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${F.p}"/><stop offset="1" stop-color="${F.p2}"/></radialGradient>
        <radialGradient id="glG"><stop offset="0" stop-color="rgba(255,240,170,.95)"/><stop offset="1" stop-color="rgba(255,240,170,0)"/></radialGradient>
        <linearGradient id="potG" x1="0" x2="1"><stop offset="0" stop-color="#E98C5F"/><stop offset=".5" stop-color="#F3A47A"/><stop offset="1" stop-color="#C96B42"/></linearGradient></defs>
      <line x1="-14" y1="182" x2="26" y2="182" stroke="#5F7F95" stroke-width="30"/>
      <line x1="-14" y1="182" x2="26" y2="182" stroke="#E6EEF3" stroke-width="24"/>
      <line x1="-14" y1="182" x2="26" y2="182" stroke="#AFC2CF" stroke-width="11"/>
      <line class="fl-water" x1="-14" y1="182" x2="26" y2="182" stroke="#2E9BEA" stroke-width="12" opacity="0"/>
      <g class="fl-color">
        <circle class="fl-glow" cx="${cx}" cy="${cy}" r="48" fill="url(#glG)"/>
        <path d="M60 162 V132" stroke="#4E9A55" stroke-width="6" stroke-linecap="round"/>
        <g class="fl-leafL"><path d="M60 156 C 44 148 32 152 26 160 C 38 166 50 164 60 156Z" fill="#62B36A" stroke="#3F8A47" stroke-width="1.5"/></g>
        <g class="fl-leafR"><path d="M60 146 C 74 136 88 138 94 146 C 82 154 70 153 60 146Z" fill="#62B36A" stroke="#3F8A47" stroke-width="1.5"/></g>
        <g class="fl-top">
          <path d="M60 134 V${cy + 8}" stroke="#4E9A55" stroke-width="6" stroke-linecap="round"/>
          <path d="M60 104 C 70 96 80 98 84 104 C 76 110 68 109 60 104Z" fill="#62B36A" stroke="#3F8A47" stroke-width="1.2"/>
          <g class="fl-petals" style="--cx:${cx}px;--cy:${cy}px">${petals}
            <circle cx="${cx}" cy="${cy}" r="9.5" fill="${F.c}" stroke="rgba(0,0,0,.15)" stroke-width="1"/>
            <circle cx="${cx - 3}" cy="${cy - 3}" r="3" fill="#fff" opacity=".55"/></g>
        </g>
      </g>
      <rect x="14" y="158" width="92" height="16" rx="5" fill="#EE9A70" stroke="#B25A34" stroke-width="2"/>
      <ellipse cx="60" cy="160" rx="40" ry="5" fill="#6B4A2E"/>
      <path d="M22 174 H98 L88 238 a6 6 0 0 1 -6 5 H38 a6 6 0 0 1 -6 -5Z" fill="url(#potG)" stroke="#B25A34" stroke-width="2"/>
      <path d="M40 190 q 20 8 40 0" stroke="#fff" stroke-width="3" fill="none" opacity=".45" stroke-linecap="round"/>
    </svg>`;
  }

  /* ═════════════ რუკა ═════════════ */
  function show(id) { document.querySelectorAll('.pp-screen').forEach(s => s.classList.toggle('on', s.id === id)); scrollTo(0, 0); }

  async function loadHome() {
    try { H = await api('/api/pipes/home'); } catch (e) { toast(e.message); }
    renderMap();
  }
  function renderMap() {
    const sm = starsMap();
    const tot = H ? H.totals : { stars: 0, score: 0, done: 0 };
    $('sumStars').textContent = tot.stars; $('sumScore').textContent = tot.score; $('sumDone').textContent = tot.done;
    $('offMsg').hidden = !H || H.enabled;
    // ჯილდოების ზოლი
    const tiers = (CFG().tiers || []).filter(t => t.percent > 0), max = P.LEVELS * 3;
    $('trackFill').style.width = Math.min(100, tot.stars / max * 100) + '%';
    $('track').querySelectorAll('.pp-mark').forEach(m => m.remove());
    for (const t of tiers) {
      const m = document.createElement('span'); m.className = 'pp-mark' + (tot.stars >= t.stars ? ' got' : '');
      m.style.left = (t.stars / max * 100) + '%'; m.innerHTML = `🎁<em>${t.percent}% · ${t.stars}★</em>`;
      $('track').appendChild(m);
    }
    const nx = tiers.find(t => t.stars > tot.stars);
    $('nextTier').innerHTML = nx ? `კიდევ <b>${nx.stars - tot.stars} ★</b> და მიიღებ <b>${nx.percent}%</b>-იან ფასდაკლებას 🎁` : tiers.length ? 'ყველა ჯილდო მოგიპოვებია! 🏆' : '';
    // აუღებელი კუპონი
    $('pendingBox').innerHTML = '';
    if (H && H.pending && H.pending.length) couponBox($('pendingBox'), H.pending[0].run, H.pending[0].percent);
    // დღის თავსატეხი
    $('dailySub').textContent = H && H.daily ? `დღეს ამოხსნილია ${'★'.repeat(H.daily.stars)} · ხვალ ახალი` : 'ახალი თავსატეხი ყოველდღე · 6×6';
    $('streak').textContent = H && H.streak ? `🔥 ${H.streak} დღე` : '';
    // დონეები
    const box = $('levels'); box.innerHTML = '';
    const secs = [[1, '🌱 დამწყები · 3×3'], [4, '🌿 4×4'], [8, '🌷 5×5'], [13, '🌻 ოსტატი · 6×6']];
    let cur = 1; while (sm[cur] && cur < P.LEVELS) cur++;
    for (let L = 1; L <= P.LEVELS; L++) {
      const sec = secs.find(s => s[0] === L);
      if (sec) { const h = document.createElement('div'); h.className = 'lv-sec'; h.textContent = sec[1]; box.appendChild(h); }
      const open = L === 1 || sm[L - 1] > 0 || sm[L] > 0;
      const st = sm[L] || 0;
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'lv' + (!open ? ' lock' : '') + (open && L === cur && !sm[L] ? ' cur' : '');
      b.innerHTML = `<b>${L}</b><span class="st">${'<i>★</i>'.repeat(st)}${'★'.repeat(3 - st)}</span>`;
      b.setAttribute('aria-label', `დონე ${L}${open ? '' : ' (დაკეტილია)'}, ${st} ვარსკვლავი`);
      if (open) b.addEventListener('click', () => openLevel(L)); else b.disabled = true;
      box.appendChild(b);
    }
  }
  $('dailyBtn').addEventListener('click', () => openLevel('daily'));

  function couponBox(el, run, percent) {
    el.innerHTML = `<div class="pp-coupon">
      <div class="h">🎁 შენ მოიგე <b>${percent}%</b>-იანი ფასდაკლება!</div>
      <p>ჩაწერე ტელეფონის ნომერი — კუპონი მასზე მიიბმება. შეკვეთისას იგივე ნომერი გამოიყენე.</p>
      <div class="pp-row"><input inputmode="tel" autocomplete="tel" placeholder="5xx xx xx xx"><button class="pp-btn sm" type="button">მიღება</button></div>
      <p class="pp-small" style="margin-top:6px">მოქმედებს ${CFG().couponHours || 48} საათი · ₾${CFG().minOrder ?? 30}-დან · მაქს. ₾${CFG().maxDiscount ?? 30}</p></div>`;
    const box = el.querySelector('.pp-coupon');
    box.querySelector('button').addEventListener('click', async () => {
      try {
        const c = await api('/api/memory/claim', { run, phone: box.querySelector('input').value });
        const until = new Date(c.expires).toLocaleString('ka-GE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        box.innerHTML = `<div class="h">🎁 შენი კუპონი — ${c.percent}%</div>
          <div class="pp-code"><code>${esc(c.code)}</code><button class="pp-btn sm" type="button">კოპირება</button></div>
          <p class="pp-small">მოქმედებს ${esc(until)}-მდე · ნომერი ${esc(c.phone)}. კალათაში შეკვეთისას კოდი ავტომატურად შემოგთავაზებთ.</p>`;
        try { localStorage.setItem('sk_coupon', c.code); } catch (e) {}
        Sfx.chime();
        if (H) H.pending = (H.pending || []).filter(x => x.run !== run);
        box.querySelector('button').addEventListener('click', async () => { try { await navigator.clipboard.writeText(c.code); toast('დაკოპირდა ✓'); } catch (e) {} });
      } catch (e) { toast(e.message); }
    });
  }

  /* ═════════════ თამაში ═════════════ */
  const G = { level: 1, lv: null, tiles: [], angles: [], taps: [], hints: 0, run: null, locked: false, hint: null, els: [] };

  async function openLevel(level, keepHints) {
    if (H && !H.enabled) { toast('თამაში დროებით გამორთულია'); return; }
    let d;
    try { d = await api('/api/pipes/start', { level, from: keepHints ? G.run : undefined }); }
    catch (e) { toast(e.message); return; }
    const lv = P.generate(level, d.day);
    Object.assign(G, { level, lv, run: d.run, tiles: lv.tiles.slice(), taps: [], hints: d.hints || 0, locked: false, hint: null });
    G.angles = G.tiles.map(m => KIND_OF[m][1] * 90);
    show('scrGame');
    renderBoard();
    updateHud();
    $('tip').textContent = level === 'daily' ? '🌞 დღის თავსატეხი — დააჭირე მილს, რომ შემოაბრუნო' : level <= 2 ? 'დააჭირე მილს, რომ 90°-ით შემოაბრუნო 💧' : '';
    $('backBtn').setAttribute('href', '#map');
    Sfx.tap();
  }

  const sideW = n => n <= 4 ? [1.0, 1.0] : [0.62, 0.78];        // ონკნისა და ყვავილის სვეტები (უჯრის წილით)
  function tileSize(n) {
    const main = document.querySelector('.pp-main'), w = Math.min(main.clientWidth, 760) - 20 - 12;
    const [a, c] = sideW(n);
    const byW = w / (n + a + c);
    const byH = (innerHeight - 62 - 70 - 36 - 50) / (n + 0.9);
    return Math.max(34, Math.floor(Math.min(byW, byH, 86)));
  }

  function renderBoard() {
    const { lv } = G, n = lv.n, b = $('board');
    const t = tileSize(n);
    b.className = 'pp-board';
    b.style.setProperty('--t', t + 'px');
    b.style.setProperty('--sw', n <= 4 ? .98 : .7); b.style.setProperty('--fw', n <= 4 ? 1.15 : .88);
    const [a, c] = sideW(n);
    b.style.gridTemplateColumns = `${Math.round(t * a)}px repeat(${n}, ${t}px) ${Math.round(t * c)}px`;
    b.style.gridTemplateRows = `repeat(${n}, ${t}px)`;
    $('stage').style.setProperty('--padTop', Math.max(8, Math.round(t * 0.9 - lv.eRow * t)) + 'px');
    b.innerHTML = '';
    G.els = [];
    for (let i = 0; i < n * n; i++) {
      const [kind] = KIND_OF[G.tiles[i]];
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'pp-tile'; el.dataset.i = i;
      el.style.gridRow = Math.floor(i / n) + 1; el.style.gridColumn = (i % n) + 2;
      el.setAttribute('aria-label', 'მილი — დააჭირე შესაბრუნებლად');
      el.innerHTML = '<span class="bg"></span>' + tileSVG(kind);
      el.querySelector('.rot').style.setProperty('--a', G.angles[i] + 'deg');
      b.appendChild(el); G.els.push(el);
    }
    const src = document.createElement('div'); src.className = 'pp-src'; src.id = 'src';
    src.style.gridRow = lv.sRow + 1; src.style.gridColumn = 1; src.innerHTML = SRC_SVG; b.appendChild(src);
    const fl = document.createElement('div'); fl.className = 'pp-flw sad'; fl.id = 'flw';
    fl.style.gridRow = lv.eRow + 1; fl.style.gridColumn = n + 2; fl.innerHTML = flowerSVG(lv.flower); b.appendChild(fl);
    paintWet();
  }
  $('board').addEventListener('click', e => {
    const el = e.target.closest('.pp-tile'); if (!el) return;
    tap(+el.dataset.i);
  });

  function paintWet() {
    const f = P.flow(G.lv, G.tiles);
    G.els.forEach((el, i) => el.classList.toggle('wet', f.wet[i] >= 0));
    return f;
  }

  function tap(i) {
    if (G.locked) return;
    G.tiles[i] = P.rot(G.tiles[i]);
    G.angles[i] += 90;
    G.els[i].querySelector('.rot').style.setProperty('--a', G.angles[i] + 'deg');
    G.taps.push(i);
    Sfx.tap();
    if (G.hint && G.hint.cell === i) {
      G.hint.turns--;
      const bd = G.els[i].querySelector('.hbadge');
      if (G.hint.turns <= 0) { G.els[i].classList.remove('hint'); if (bd) bd.remove(); G.hint = null; }
      else if (bd) bd.textContent = '↻×' + G.hint.turns;
    }
    updateHud(true);
    const f = paintWet();
    if (f.win) win(f);
  }

  function projected() { return P.scoreOf(G.taps.length, G.lv.par, G.hints, CFG()); }
  function updateHud(bump) {
    const pr = projected();
    $('hLevel').textContent = G.level === 'daily' ? '🌞' : G.level;
    $('hMoves').textContent = G.taps.length;
    $('hPar').textContent = 'მინ. ' + G.lv.par;
    $('hScore').textContent = pr.score;
    $('hStars').textContent = '★'.repeat(pr.stars) + '☆'.repeat(3 - pr.stars);
    $('hintCost').textContent = '−' + CFG().hintCost;
    if (bump) { const b = $('hMoves'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  }

  $('hintBtn').addEventListener('click', async () => {
    if (G.locked || !G.run) return;
    if (G.hint) { toast('მონიშნული მილი შემოაბრუნე 💡'); return; }
    $('hintBtn').disabled = true;
    try {
      const d = await api('/api/pipes/hint', { run: G.run, taps: G.taps });
      G.hints = d.hints;
      if (d.hint) {
        G.hint = { cell: d.hint.cell, turns: d.hint.turns };
        const el = G.els[d.hint.cell]; el.classList.add('hint');
        const bd = document.createElement('span'); bd.className = 'hbadge'; bd.textContent = '↻×' + d.hint.turns; el.appendChild(bd);
        Sfx.chime();
      }
      updateHud();
    } catch (e) { toast(e.message); }
    finally { $('hintBtn').disabled = false; }
  });
  $('resetBtn').addEventListener('click', () => { if (!G.locked) openLevel(G.level, true); });

  /* ---------- გამარჯვება ---------- */
  async function win(f) {
    G.locked = true;
    $('board').classList.add('locked');
    const send = api('/api/pipes/finish', { run: G.run, taps: G.taps }).then(d => ({ d }), e => ({ e }));
    // წყალი გადის მილებში: წყაროდან მანძილის მიხედვით
    const T = reduce ? 0.04 : 0.16;
    let maxD = 0;
    G.els.forEach((el, i) => {
      const dist = f.wet[i]; if (dist < 0) return;
      maxD = Math.max(maxD, dist);
      const k = ((G.angles[i] / 90) % 4 + 4) % 4, entry = ((f.from[i] - k) % 4 + 4) % 4;
      el.querySelectorAll('.w').forEach(w => {
        const d = +w.dataset.d;
        w.style.setProperty('--o0', d === entry ? '50' : '-50');
        w.style.setProperty('--dl', (dist * T + (d === entry ? 0 : T * 0.55)) + 's');
      });
      el.querySelector('.w-j').style.setProperty('--dj', (dist * T + T * 0.45) + 's');
      el.style.setProperty('--td', (dist * T + T * 1.2) + 's');
    });
    await wait(260);                                  // ბოლო დატრიალების ანიმაცია
    $('src').classList.add('on');
    Sfx.water && Sfx.water();
    $('board').classList.add('fill');
    const total = (maxD + 1) * T * 1000 + 250;
    await wait(total);
    const fl = $('flw'); fl.querySelector('.fl-water').setAttribute('opacity', '1');
    fl.classList.remove('sad'); fl.classList.add('bloom');
    Sfx.reveal();
    confetti(['🌸', '💧', '✨', '🌼', '💐']);
    await wait(reduce ? 400 : 1700);
    const r = await send;
    renderWin(r.d, r.e);
  }

  function confetti(list) {
    if (reduce) return;
    const box = $('confetti'); box.innerHTML = '';
    for (let k = 0; k < 22; k++) {
      const p = document.createElement('span'); p.textContent = list[k % list.length];
      p.style.left = Math.random() * 100 + '%'; p.style.animationDelay = Math.random() * 0.8 + 's';
      p.style.animationDuration = (2.4 + Math.random() * 1.8) + 's'; box.appendChild(p);
    }
    setTimeout(() => { box.innerHTML = ''; }, 5200);
  }

  const MSG = {
    3: ['იდეალურია! მინიმალური სვლებით 👏', 'ნამდვილი მებაღე ხარ! 🌿', 'ყვავილი გიღიმის! 😊'],
    2: ['კარგია! ნაკლები სვლით 3 ვარსკვლავს მიიღებ ⭐', 'ყვავილი გადარჩა! სცადე უფრო ზუსტად 💧'],
    1: ['ყვავილი გადარჩა, მაგრამ წყალი ცოტა გზას აცდა 😄', 'კიდევ სცადე — 3 ვარსკვლავი ახლოსაა!']
  };
  function renderWin(d, err) {
    const isDaily = G.level === 'daily';
    const pr = projected();
    const stars = d ? d.stars : pr.stars, score = d ? d.score : pr.score;
    const msgs = MSG[stars];
    let h = `<h2 id="winTitle">შენ გადაარჩინე ყვავილი! 🌸</h2>
      <div class="w-stars"><span>★</span><span>★</span><span>★</span></div>
      <div class="w-score">${score}</div>`;
    if (err) h += `<p class="w-msg warn">შედეგი ვერ შეინახა: ${esc(err.message)}</p>`;
    else if (d.review) h += '<p class="w-msg warn">ძალიან სწრაფი თამაში იყო — შედეგი შემოწმებაზეა 🔍</p>';
    else h += `<p class="w-msg">${msgs[Math.floor(Math.random() * msgs.length)]}</p>`;
    h += `<div class="w-grid"><div><span>სვლა</span><b>${G.taps.length}</b></div><div><span>მინიმუმი</span><b>${G.lv.par}</b></div><div><span>მინიშნება</span><b>${G.hints}</b></div></div>`;
    if (d && isDaily) h += `<p class="w-msg">🔥 ზედიზედ <b>${d.streak}</b> დღე! ხვალ ახალი თავსატეხი დაგხვდება.</p>`;
    if (d && !isDaily && d.next) h += `<p class="w-msg">⭐ სულ: <b>${d.totals.stars}</b> · კიდევ ${d.next.stars - d.totals.stars} ★ და მიიღებ ${d.next.percent}%-იან ფასდაკლებას</p>`;
    h += '<div id="winCoupon"></div><div class="w-btns">';
    if (!isDaily && G.level < P.LEVELS) h += '<button class="pp-btn" type="button" id="wNext">შემდეგი დონე →</button>';
    if (!isDaily && G.level === P.LEVELS) h += '<p class="w-msg"><b>ყველა დონე გაიარე! 🏆</b> დაბრუნდი ხვალ დღის თავსატეხისთვის.</p>';
    h += `<div class="two"><button class="pp-btn ghost" type="button" id="wAgain">↻ თავიდან</button><button class="pp-btn ghost" type="button" id="wMap">დონეები</button></div></div>`;
    $('win').innerHTML = h;
    if (d && d.coupon) couponBox($('winCoupon'), d.coupon.run, d.coupon.percent);
    $('winModal').classList.add('on');
    const sp = $('win').querySelectorAll('.w-stars span');
    sp.forEach((s, i) => setTimeout(() => { s.classList.add('in'); if (i < stars) { s.classList.add('on'); Sfx.pop(i * 2); } }, 250 + i * 320));
    if (d && !d.review) { if (!isDaily) saveLocal(G.level, d.stars); loadHomeQuiet(); }
    const close = () => $('winModal').classList.remove('on');
    if ($('wNext')) $('wNext').addEventListener('click', () => { close(); openLevel(G.level + 1); });
    $('wAgain').addEventListener('click', () => { close(); openLevel(G.level); });
    $('wMap').addEventListener('click', () => { close(); goMap(); });
  }
  async function loadHomeQuiet() { try { H = await api('/api/pipes/home'); } catch (e) {} }

  function goMap() { show('scrMap'); $('backBtn').setAttribute('href', '/'); renderMap(); loadHome(); }
  $('backBtn').addEventListener('click', e => {
    if ($('scrGame').classList.contains('on')) { e.preventDefault(); goMap(); }
  });
  addEventListener('resize', () => { if ($('scrGame').classList.contains('on') && !G.locked) { renderBoard(); } });

  /* ---------- ბაღის ფონი ---------- */
  (function garden() {
    const g = $('gFlowers'); let s = '';
    const cols = ['#F48FB1', '#FFD54F', '#B39DDB', '#FF8A65', '#FFFFFF', '#F06292'];
    for (let i = 0; i < 26; i++) {
      const x = 20 + i * 46 + (i % 3) * 7, y = 200 + (i % 4) * 12, c = cols[i % cols.length], r = 5 + (i % 3);
      s += `<path d="M${x} ${y + 30} Q ${x + 3} ${y + 14} ${x} ${y}" stroke="#4E9A55" stroke-width="2" fill="none"/>`;
      for (let k = 0; k < 5; k++) { const a = k * 72 * Math.PI / 180; s += `<circle cx="${(x + Math.cos(a) * r).toFixed(1)}" cy="${(y + Math.sin(a) * r).toFixed(1)}" r="${r * 0.7}" fill="${c}"/>`; }
      s += `<circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="#FFC93C"/>`;
    }
    g.innerHTML = s;
  })();

  loadHome();
})();
