/* „იპოვე წყვილები“ — თამაშის გვერდი. ყველა ბარათს, ქულას და შედეგს სერვერი ამოწმებს. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GEL = n => '₾' + (Math.round(n * 100) / 100);
  const LV = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const api = async (url, body) => {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'შეცდომა'); e.data = d; e.status = r.status; throw e; }
    return d;
  };
  let toastT;
  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); };

  let H = null, PRODUCTS = [], level = 'easy';
  try { level = localStorage.getItem('sk_mem_level') || 'easy'; } catch (e) {}

  function show(id) {
    document.querySelectorAll('.mem-screen').forEach(s => s.classList.toggle('on', s.id === id));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.querySelectorAll('[data-home]').forEach(b => b.addEventListener('click', () => { loadHome(); show('scrHome'); }));

  /* ---------- ხმა ---------- */
  function syncSound() { const b = $('soundBtn'); b.classList.toggle('off', !Sfx.on); b.setAttribute('aria-pressed', String(Sfx.on)); }
  $('soundBtn').addEventListener('click', () => { Sfx.set(!Sfx.on); syncSound(); if (Sfx.on) Sfx.tap(); });
  syncSound();

  /* ---------- მთავარი ---------- */
  async function loadHome() {
    try {
      const [h, prods] = await Promise.all([api('/api/memory/home'), PRODUCTS.length ? null : api('/api/products')]);
      H = h; if (prods) PRODUCTS = prods.plant || [];
    } catch (e) { toast('ვერ ჩაიტვირთა, სცადე თავიდან'); return; }
    $('memOff').hidden = H.enabled;
    $('startBtn').disabled = !H.enabled;
    $('stRecord').textContent = H.record || '—';
    $('stDay').textContent = H.dayRecord ?? '—';
    $('stRank').textContent = H.myRank ? '#' + H.myRank : '—';
    if (!$('nameIn').value) $('nameIn').value = H.name || '';
    if (!H.levels[level]) level = 'easy';
    $('levels').innerHTML = Object.entries(H.levels).map(([k, v]) => `
      <button class="lvl${k === level ? ' on' : ''}" type="button" role="radio" aria-checked="${k === level}" data-lv="${k}">
        <b>${esc(v.label)}</b><span>${v.cols}×${v.rows} · ${v.pairs} წყვილი</span><em>×${v.mult} ქულა</em>
      </button>`).join('');
    $('levels').querySelectorAll('.lvl').forEach(b => b.addEventListener('click', () => {
      level = b.dataset.lv; try { localStorage.setItem('sk_mem_level', level); } catch (e) {}
      Sfx.tap(); loadHomeLevels();
    }));
    const medal = ['🥇', '🥈', '🥉'];
    $('podium').innerHTML = H.top.slice(0, 3).map((r, i) => `
      <li class="${r.me ? 'me' : ''}"><span class="pm">${medal[i]}</span><span class="pn">${esc(r.name)}</span><span class="pl">${LV[r.level] || ''}</span><b>${r.score}</b></li>`).join('')
      || '<li class="empty">დღეს ჯერ არავის უთამაშია — იყავი პირველი! 🌱</li>';
    const D = H.discounts, parts = [];
    if (D.record) parts.push(`<li><b>${D.record}%</b> — პირადი რეკორდის გაუმჯობესება</li>`);
    if (D.globalRecord) parts.push(`<li><b>${D.globalRecord}%</b> — საერთო რეკორდის გაუმჯობესება</li>`);
    if (D.top10) parts.push(`<li><b>${D.top10}%</b> — დღის TOP 10-ში მოხვედრა</li>`);
    if (D.first) parts.push(`<li><b>${D.first}%</b> — დღის პირველი ადგილი</li>`);
    $('rules').innerHTML = `<div class="mem-h2"><span>🎁 როგორ მოიგო ფასდაკლება</span></div>
      <ul>${parts.join('')}</ul>
      <p>ერთ თამაშზე — ერთი, ყველაზე დიდი ფასდაკლება. კუპონი ${H.couponHours} საათი მოქმედებს, ₾${H.minOrder}-იანი შეკვეთიდან, მაქსიმუმ ₾${H.maxDiscount}-ის ფასდაკლებით. კუპონი ტელეფონის ნომერზე მიიბმება და შეკვეთისასაც იგივე ნომერი უნდა მიუთითო.</p>
      <p class="mem-small">ქულა: წყვილი ${H.points.pair} · ზედიზედ გამოცნობის ბონუსი · შეცდომა −${H.points.miss} · დარჩენილი წამი +${H.points.timeBonus} · სირთულის კოეფიციენტი.</p>`;
  }
  function loadHomeLevels() {
    $('levels').querySelectorAll('.lvl').forEach(b => { const on = b.dataset.lv === level; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  }
  $('toBoard').addEventListener('click', () => openBoard('today'));

  /* ---------- თამაში ---------- */
  const G = { run: null, faces: [], open: [], busy: 0, done: false, timer: null, endAt: 0, seconds: 60, pairs: 0, total: 0, lock: false };

  $('startBtn').addEventListener('click', start);
  async function start() {
    const nm = $('nameIn').value.trim();
    if (nm && nm !== (H && H.name)) { try { const r = await api('/api/memory/name', { name: nm }); H.name = r.name; } catch (e) { /* მერეც შეიძლება */ } }
    let st;
    try { st = await api('/api/memory/start', { level }); } catch (e) { toast(e.message); return; }
    Sfx.wind();
    Object.assign(G, { run: st.run, faces: st.faces, open: [], busy: 0, done: false, pairs: 0, total: st.pairs, seconds: st.seconds, lock: true });
    const b = $('board');
    b.style.setProperty('--cols', st.cols); b.style.setProperty('--rows', st.rows);
    b.innerHTML = Array.from({ length: st.cols * st.rows }, (_, i) => `
      <button class="card" type="button" data-i="${i}" aria-label="ბარათი ${i + 1}">
        <span class="cin"><span class="cb"><img src="logo.png" alt=""></span><span class="cf"></span></span>
      </button>`).join('');
    b.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => flip(Number(c.dataset.i), c)));
    $('hTime').textContent = st.seconds; $('hPairs').textContent = `0/${st.pairs}`; $('hTries').textContent = '0'; $('hScore').textContent = '0';
    $('hBar').style.width = '100%';
    show('scrGame');
    // 3-2-1
    const cd = $('countdown'); cd.hidden = false;
    for (const n of [3, 2, 1]) { cd.firstElementChild.textContent = n; cd.firstElementChild.classList.remove('pop'); void cd.offsetWidth; cd.firstElementChild.classList.add('pop'); Sfx.count(n); await sleep(1000); }
    cd.hidden = true;
    G.lock = false;
    G.endAt = performance.now() + st.seconds * 1000;
    clearInterval(G.timer);
    G.timer = setInterval(tick, 100);
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function tick() {
    const left = Math.max(0, (G.endAt - performance.now()) / 1000);
    $('hTime').textContent = Math.ceil(left);
    $('hBar').style.width = (left / G.seconds * 100) + '%';
    $('hTime').parentElement.classList.toggle('warn', left <= 10);
    if (left <= 0 && !G.done) finish();
  }

  async function flip(i, el) {
    if (G.lock || G.done || el.classList.contains('up') || G.open.length >= 2) return;
    G.open.push(i);
    el.classList.add('up', 'loading');
    Sfx.tap();
    let r;
    try { r = await api('/api/memory/flip', { run: G.run, i }); }
    catch (e) {
      el.classList.remove('up', 'loading'); G.open = G.open.filter(x => x !== i);
      if (e.data && e.data.done) finish(); else if (e.status !== 429) toast(e.message);
      return;
    }
    const f = MemoryFaces.render(r.face, PRODUCTS);
    el.querySelector('.cf').innerHTML = f.html + (f.name ? `<small>${esc(f.name)}</small>` : '');
    el.classList.remove('loading');
    $('hTries').textContent = r.attempts; $('hScore').textContent = r.score; $('hPairs').textContent = `${r.pairs}/${G.total}`;
    if (r.match === true) {
      G.open = [];
      r.pair.forEach(k => cardAt(k).classList.add('matched'));
      Sfx.stop(r.streak >= 2 ? 2 : 0);
      if (r.streakBonus) floatText(el, `+${r.streakBonus} 🔥`);
    } else if (r.match === false) {
      G.lock = true;
      await sleep(750);
      r.pair.forEach(k => { const c = cardAt(k); c.classList.add('shake'); setTimeout(() => c.classList.remove('up', 'shake'), 250); });
      await sleep(260);
      G.open = []; G.lock = false;
    }
    if (r.done) finish();
  }
  const cardAt = k => $('board').querySelector(`.card[data-i="${k}"]`);
  function floatText(el, txt) {
    const r = el.getBoundingClientRect(), s = document.createElement('span');
    s.className = 'mem-float'; s.textContent = txt;
    s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + window.scrollY) + 'px';
    document.body.appendChild(s); setTimeout(() => s.remove(), 900);
  }
  $('quitBtn').addEventListener('click', () => { clearInterval(G.timer); G.done = true; loadHome(); show('scrHome'); });

  async function finish() {
    if (G.done) return;
    G.done = true; G.lock = true; clearInterval(G.timer);
    $('hTime').textContent = '0';
    // სერვერზე დრო მკაცრად მოწმდება — თუ ყველა წყვილი არ არის ნაპოვნი, დრო უნდა ამოიწუროს
    let res = null;
    for (let k = 0; k < 6 && !res; k++) {
      try { res = await api('/api/memory/finish', { run: G.run, name: $('nameIn').value.trim() }); }
      catch (e) { if (e.status === 425) await sleep(800); else { toast(e.message); loadHome(); show('scrHome'); return; } }
    }
    if (!res) { toast('შედეგი ვერ ჩაიწერა'); return; }
    renderResult(res);
  }

  /* ---------- შედეგი ---------- */
  function renderResult(d) {
    const msgs = [];
    if (d.review) msgs.push(`<p class="rm warn">შედეგი შემოწმებაზეა 🔍 ძალიან სწრაფი თამაში იყო — ადმინისტრატორი გადახედავს და მერე აისახება რეიტინგში.</p>`);
    if (d.isGlobalRecord) msgs.push(`<p class="rm big">საერთო რეკორდი! 🌍 ყველა მოთამაშეს აჯობე!</p>`);
    if (d.isRecord) msgs.push(`<p class="rm big">ახალი რეკორდი! 🏆 შენ საკუთარ თავს აჯობე!</p>`);
    if (d.isFirst) msgs.push(`<p class="rm">შენ დღეს ყვავილების მეხსიერების ჩემპიონი ხარ! 👑</p>`);
    else if (d.inTop10) msgs.push(`<p class="rm">შენ უკვე საუკეთესო მოთამაშეებს შორის ხარ! 🌸</p>`);
    if (!d.isRecord && !d.review) msgs.push(`<p class="rm">ყვავილები გახსოვს, მაგრამ სად დადე ტელეფონი, ეგ აღარ გახსოვს? კიდევ სცადე 😁</p>`);
    const cmp = d.prevBest ? (d.score > d.prevBest ? `+${d.score - d.prevBest} წინა რეკორდთან (${d.prevBest})` : `რეკორდამდე აკლდა ${d.prevBest - d.score} (${d.prevBest})`) : 'პირველი თამაში 🌱';
    const coupon = d.coupon ? `
      <div class="mem-coupon" id="couponBox">
        <div class="mc-h">🎁 შენი ჯილდო: <b>${d.coupon.percent}%</b>-იანი ფასდაკლება!</div>
        ${d.coupon.kind === 'record' ? '<p>როგორც ჩანს, ყვავილებზე უკეთესად მეხსიერება გიმუშავებს.</p>' : ''}
        <p>კუპონის მისაღებად ჩაწერე ტელეფონის ნომერი — კუპონი მასზე მიიბმება და შეკვეთისას იგივე ნომერი გამოიყენე.</p>
        <div class="mc-row"><input id="phoneIn" inputmode="tel" autocomplete="tel" placeholder="5xx xx xx xx"><button class="mem-start sm" type="button" id="claimBtn">კუპონის მიღება</button></div>
        <p class="mem-small">მოქმედებს ${d.coupon.hours} საათი · ₾${d.coupon.minOrder}-დან · მაქს. ₾${d.coupon.maxDiscount}</p>
      </div>` : '';
    const needName = !d.name || d.name === 'სტუმარი';
    $('result').innerHTML = `
      <div class="mr-score${d.isRecord ? ' rec' : ''}"><span>ქულა</span><b>${d.score}</b></div>
      ${msgs.join('')}
      <div class="mr-grid">
        <div><span>წყვილი</span><b>${d.pairs}/${d.totalPairs}</b></div>
        <div><span>მცდელობა</span><b>${d.attempts}</b></div>
        <div><span>დრო</span><b>${d.duration} წმ</b></div>
        <div><span>ადგილი დღეს</span><b>${d.rank ? '#' + d.rank : '—'}</b></div>
      </div>
      <p class="mr-cmp">${cmp} · სირთულე: ${LV[d.level]}</p>
      ${coupon}
      ${needName ? `<div class="mem-name inline"><span>რეიტინგში რა სახელით გამოჩნდე?</span><div class="mc-row"><input id="name2" maxlength="20" placeholder="მეტსახელი"><button class="mem-start sm ghost" type="button" id="nameBtn">შენახვა</button></div></div>` : ''}
      <div class="mr-btns">
        <button class="mem-start" type="button" id="againBtn">კიდევ ერთხელ ვითამაშოთ</button>
        <button class="mem-start ghost" type="button" id="boardBtn">რეიტინგის ნახვა</button>
        <a class="mem-start ghost" href="/">შევიძინო ყვავილები</a>
      </div>`;
    show('scrResult');
    Sfx.reveal();
    if (d.isRecord || d.isGlobalRecord || d.inTop10) petals();
    $('againBtn').addEventListener('click', () => start());
    $('boardBtn').addEventListener('click', () => openBoard('today'));
    if (needName) $('nameBtn').addEventListener('click', async () => {
      try { const r = await api('/api/memory/name', { name: $('name2').value }); $('nameIn').value = r.name; toast('შენახულია ✓'); $('nameBtn').closest('.mem-name').remove(); }
      catch (e) { toast(e.message); }
    });
    if (d.coupon) $('claimBtn').addEventListener('click', async () => {
      try {
        const c = await api('/api/memory/claim', { run: G.run, phone: $('phoneIn').value });
        const until = new Date(c.expires).toLocaleString('ka-GE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        $('couponBox').innerHTML = `<div class="mc-h">🎁 შენი კუპონი — ${c.percent}%</div>
          <div class="mc-code"><code id="ccode">${esc(c.code)}</code><button class="mem-start sm" type="button" id="copyBtn">კოპირება</button></div>
          <p>მოქმედებს ${until}-მდე · ნომერი ${esc(c.phone)}. კალათაში შეკვეთისას ჩაწერე კოდი და იგივე ტელეფონის ნომერი.</p>
          <a class="mem-start" href="/">ახლავე გამოვიყენებ 🌸</a>`;
        try { localStorage.setItem('sk_coupon', c.code); } catch (e) {}
        Sfx.chime();
        $('copyBtn').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(c.code); toast('დაკოპირდა ✓'); }
          catch (e) { const rg = document.createRange(); rg.selectNodeContents($('ccode')); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
        });
      } catch (e) { toast(e.message); }
    });
  }

  function petals() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = $('petals'); box.innerHTML = '';
    for (let k = 0; k < 18; k++) {
      const p = document.createElement('span'); p.textContent = ['🌸', '🌷', '🏆', '✨'][k % 4];
      p.style.left = Math.random() * 100 + '%'; p.style.animationDelay = Math.random() * 1 + 's';
      p.style.animationDuration = (2.4 + Math.random() * 1.6) + 's'; box.appendChild(p);
    }
    setTimeout(() => { box.innerHTML = ''; }, 5000);
  }

  /* ---------- რეიტინგი ---------- */
  document.querySelectorAll('.bt').forEach(b => b.addEventListener('click', () => openBoard(b.dataset.bt)));
  let boardPoll = null;
  async function openBoard(tab) {
    document.querySelectorAll('.bt').forEach(b => b.classList.toggle('on', b.dataset.bt === tab));
    show('scrBoard');
    clearInterval(boardPoll);
    if (tab === 'today') { await renderToday(); boardPoll = setInterval(() => { if ($('scrBoard').classList.contains('on')) renderToday(); else clearInterval(boardPoll); }, 15000); }
    else renderArchive();
  }
  const row = r => `<tr class="${r.me ? 'me' : ''}"><td>${r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : r.place}</td><td>${esc(r.name)}${r.me ? ' <em>(შენ)</em>' : ''}</td><td><b>${r.score}</b></td><td>${LV[r.level] || ''}</td><td>${esc(r.date)}</td></tr>`;
  async function renderToday() {
    let d; try { d = await api('/api/memory/board'); } catch (e) { return; }
    $('boardBody').innerHTML = `
      <div class="mem-stats">
        <div class="ms"><span class="ms-k">დღის რეკორდი</span><b>${d.top[0] ? d.top[0].score : '—'}</b></div>
        <div class="ms"><span class="ms-k">ჩემი შედეგი დღეს</span><b>${d.myBest ?? '—'}</b></div>
        <div class="ms"><span class="ms-k">ჩემი ადგილი</span><b>${d.myRank ? '#' + d.myRank : '—'}</b></div>
      </div>
      <div class="mem-table-wrap"><table class="mem-table"><thead><tr><th>#</th><th>მოთამაშე</th><th>ქულა</th><th>დონე</th><th>თარიღი</th></tr></thead>
      <tbody>${d.top.map(row).join('') || '<tr><td colspan="5" class="empty">დღეს ჯერ შედეგები არ არის</td></tr>'}</tbody></table></div>
      <p class="mem-small">რეიტინგი ყოველდღე 00:00-ზე (საქართველოს დროით) იწყება თავიდან. ითვლება თითოეული მოთამაშის მხოლოდ საუკეთესო შედეგი. გვერდი ავტომატურად ახლდება.</p>`;
  }
  async function renderArchive() {
    let d; try { d = await api('/api/memory/archive'); } catch (e) { return; }
    $('boardBody').innerHTML = d.days.length ? d.days.map(x => `
      <div class="mem-arch"><div class="ma-day">${esc(x.day)}</div><ol>${x.top.map((r, i) => `<li><span>${['🥇', '🥈', '🥉'][i]}</span>${esc(r.name)} <b>${r.score}</b> <em>${LV[r.level] || ''}</em></li>`).join('')}</ol></div>`).join('')
      : '<p class="mem-small center">არქივი ჯერ ცარიელია — პირველი გამარჯვებულები ხვალ გამოჩნდებიან 🌱</p>';
  }

  loadHome();
})();
