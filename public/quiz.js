/* „რომელი ყვავილი შეგეფერება?“ — თამაშის ეკრანები.
   კითხვები: quiz-data.js · თანმიმდევრობა: quiz-engine.js · შედეგი და მარაგი: POST /api/quiz/result */
(function () {
  const QD = window.QuizData, QE = window.QuizEngine;
  const qz = { seq: [], idx: -1, answers: [], busy: false, last: null };
  const el = id => document.getElementById(id);
  const total = () => 1 + qz.seq.length;

  /* ---------- გახსნა: პატარა ღილაკი სლოტის გვერდით ---------- */
  el('quizMini').addEventListener('click', () => { Sfx.tap(); openQuiz(); });
  document.querySelectorAll('[data-gi-start="quiz"]').forEach(b => b.addEventListener('click', () => { Sfx.tap(); openQuiz(); }));
  el('soonGame').addEventListener('click', () => { Sfx.tap(); toast('ახალი თამაში მალე 🎁'); });

  /* ---------- თამაშების „საათის ბორბალი“: აქტიური შუაშია და დიდი ---------- */
  const wheel = el('gameWheel');
  const items = [...wheel.querySelectorAll('.gw-item')];
  const centerOf = it => it.offsetTop + it.offsetHeight / 2;
  function nearestItem() {
    const mid = wheel.scrollTop + wheel.clientHeight / 2;
    return items.reduce((a, b) => Math.abs(centerOf(a) - mid) <= Math.abs(centerOf(b) - mid) ? a : b);
  }
  function paintWheel() {
    const mid = wheel.scrollTop + wheel.clientHeight / 2;
    const step = items[1] ? Math.abs(centerOf(items[1]) - centerOf(items[0])) : 100;
    const near = nearestItem();
    for (const it of items) {
      const k = Math.min(1, Math.abs(centerOf(it) - mid) / step);
      it.style.setProperty('--k', k.toFixed(3));
      it.classList.toggle('active', it === near);
    }
    // მარცხენა მხარე აქტიურ თამაშს ერგება
    const slots = el('slots');
    if (slots.dataset.game !== near.dataset.g) {
      slots.dataset.game = near.dataset.g;
      if (near.dataset.g === 'slot') requestAnimationFrame(() => TYPES.forEach(t => { centerSelected(t); markCenter(reelOf(t)); }));
    }
    if (wheel._last && wheel._last !== near) Sfx.tick(1, true);
    wheel._last = near;
  }
  function centerItemW(it, smooth) {
    wheel.scrollTo({ top: centerOf(it) - wheel.clientHeight / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
  window.sizeWheel = function () {
    if (!wheel.clientHeight) return;
    const pad = Math.max(0, (wheel.clientHeight - items[0].offsetHeight) / 2);
    wheel.style.paddingTop = wheel.style.paddingBottom = pad + 'px';
    centerItemW(wheel.querySelector('.gw-item.active') || items.find(i => i.dataset.g === 'slot'), false);
    wheel._last = null; paintWheel();
  };
  let wraf;
  wheel.addEventListener('scroll', () => { if (!wraf) wraf = requestAnimationFrame(() => { wraf = 0; paintWheel(); }); }, { passive: true });
  // ნელი, ნაბიჯ-ნაბიჯ მოძრაობა: ერთი სვაიპი / ბორბლის ერთი ბრუნი = ერთი თამაში
  let anim = null;
  const ease = x => 1 - Math.pow(1 - x, 3);
  function goTo(i) {
    i = Math.max(0, Math.min(items.length - 1, i));
    const it = items[i];
    const from = wheel.scrollTop, to = centerOf(it) - wheel.clientHeight / 2;
    if (Math.abs(to - from) < 1) return;
    cancelAnimationFrame(anim && anim.raf);
    const dur = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.min(520, 200 + Math.abs(to - from) * 2.2), t0 = performance.now();
    anim = { busy: true };
    (function step(now) {
      const k = dur ? Math.min(1, (now - t0) / dur) : 1;
      wheel.scrollTop = from + (to - from) * ease(k);
      if (k < 1) anim.raf = requestAnimationFrame(step);
      else anim = null;
    })(t0);
  }
  const activeIdx = () => Math.max(0, items.indexOf(wheel.querySelector('.gw-item.active')));
  const posOf = i => centerOf(items[Math.max(0, Math.min(items.length - 1, i))]) - wheel.clientHeight / 2;
  const stop = () => { if (anim) { cancelAnimationFrame(anim.raf); anim = null; } };
  // გაშვებისას: უახლოესი თამაში, მაგრამ საწყისიდან მაქსიმუმ ერთი ნაბიჯით
  function settle(fromIdx) {
    const step = Math.abs(posOf(1) - posOf(0)) || 100;
    const off = (wheel.scrollTop - posOf(fromIdx)) / step;
    const dir = off > 0.22 ? 1 : off < -0.22 ? -1 : 0;
    goTo(fromIdx + dir);
  }
  // თითით: ბორბალი თითს მიჰყვება (ცოტა ნელა), გაშვებისას რბილად ჩერდება
  const DRAG = 0.6;
  let drag = null;
  wheel.addEventListener('touchstart', e => {
    stop();
    drag = { y: e.touches[0].clientY, top: wheel.scrollTop, idx: activeIdx() };
  }, { passive: true });
  wheel.addEventListener('touchmove', e => {
    if (!drag) return;
    e.preventDefault();
    const lo = posOf(drag.idx - 1), hi = posOf(drag.idx + 1);
    const t = drag.top + (drag.y - e.touches[0].clientY) * DRAG;
    wheel.scrollTop = Math.max(lo, Math.min(hi, t));
  }, { passive: false });
  wheel.addEventListener('touchend', () => { if (drag) { const i = drag.idx; drag = null; settle(i); } });
  wheel.addEventListener('touchcancel', () => { if (drag) { const i = drag.idx; drag = null; settle(i); } });
  // მაუსის ბორბლით / თაჩპადით: უწყვეტი, შენელებული მოძრაობა და შემდეგ რბილი გაჩერება
  let wg = null, wgT;
  wheel.addEventListener('wheel', e => {
    e.preventDefault();
    if (!wg) { stop(); wg = { idx: activeIdx() }; }
    const lo = posOf(wg.idx - 1), hi = posOf(wg.idx + 1);
    wheel.scrollTop = Math.max(lo, Math.min(hi, wheel.scrollTop + e.deltaY * 0.35));
    clearTimeout(wgT);
    wgT = setTimeout(() => { const i = wg.idx; wg = null; settle(i); }, 160);
  }, { passive: false });
  wheel.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); goTo(activeIdx() + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); goTo(activeIdx() - 1); }
  });
  // არააქტიურ თამაშზე დაჭერა → ჯერ შუაში მოდის; აქტიურზე → იწყება
  wheel.addEventListener('click', e => {
    const it = e.target.closest('.gw-item');
    if (!it || it.classList.contains('active')) return;
    e.preventDefault(); e.stopPropagation();
    Sfx.tap(); goTo(items.indexOf(it));
  }, true);
  requestAnimationFrame(() => window.sizeWheel());

  /* ---------- გახსნა / დახურვა ---------- */
  function openQuiz() {
    qz.seq = []; qz.idx = -1; qz.answers = []; qz.last = null;
    el('quiz').classList.add('open');
    document.documentElement.classList.add('quiz-lock');
    renderIntro();
    setTimeout(() => { const b = el('qzBody').querySelector('button'); if (b) b.focus(); }, 60);
  }
  function closeQuiz() {
    el('quiz').classList.remove('open');
    document.documentElement.classList.remove('quiz-lock');
    el('qzPetals').innerHTML = '';
  }
  el('qzClose').addEventListener('click', closeQuiz);
  el('quiz').addEventListener('click', e => { if (e.target.id === 'quiz') closeQuiz(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && el('quiz').classList.contains('open')) closeQuiz(); });
  el('qzBack').addEventListener('click', () => {
    if (qz.busy) return;
    Sfx.tap();
    if (qz.idx <= 0) renderIntro(); else { qz.idx--; renderQuestion(-1); }
  });

  /* ---------- ეკრანების შეცვლა რბილი გადასვლით ---------- */
  function swap(html, dir = 1) {
    const body = el('qzBody');
    const old = body.firstElementChild;
    const next = document.createElement('div');
    next.className = 'qz-screen enter' + (dir < 0 ? ' back' : '');
    next.innerHTML = html;
    if (old) { old.classList.add('leave'); if (dir < 0) old.classList.add('back'); setTimeout(() => old.remove(), 260); }
    body.appendChild(next);
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.remove('enter')));
    body.scrollTop = 0;
    return next;
  }
  function setTop(mode) {
    el('qzBack').style.visibility = mode === 'question' ? 'visible' : 'hidden';
    el('qzProgress').style.visibility = mode === 'question' ? 'visible' : 'hidden';
  }
  function setProgress() {
    const n = qz.idx + 1, t = qz.seq.length ? total() : QD.SETTINGS.total;
    el('qzCount').textContent = n + '/' + t;
    el('qzBar').style.width = Math.round(n / t * 100) + '%';
  }

  /* ---------- 1. დასაწყისი ---------- */
  function renderIntro() {
    qz.idx = -1; setTop('intro');
    const s = swap(`
      <div class="qz-intro">
        <div class="qz-bloom" aria-hidden="true">🌸</div>
        <h2>მოდი, გავარკვიოთ, რომელი ყვავილი შეგეფერება...</h2>
        <p>არ ინერვიულო, პასუხებს არავინ შეინახავს. მაქსიმუმ შენმა მეორე ნახევარმა გაიგოს, რამდენად რთული ადამიანი ხარ.</p>
        <button class="qz-primary" type="button" data-start>დავიწყოთ 🌸</button>
      </div>`);
    s.querySelector('[data-start]').addEventListener('click', () => { Sfx.wind(); qz.idx = 0; renderQuestion(1); });
  }

  /* ---------- 2. კითხვები ---------- */
  function currentQ() { return qz.idx === 0 ? QD.FIRST : QE.qById(qz.seq[qz.idx - 1]); }
  function renderQuestion(dir) {
    setTop('question'); setProgress();
    const q = currentQ();
    const group = qz.idx === 0 ? null : QE.groupOf(recOf());
    const chosen = qz.answers[qz.idx] ? qz.answers[qz.idx][1] : -1;
    const s = swap(`
      <div class="qz-q">
        <div class="qz-num">კითხვა ${qz.idx + 1}</div>
        <h2 class="qz-text">${esc(QE.qText(q, group))}</h2>
        <div class="qz-opts">${q.options.map((o, i) => `
          <button class="qz-opt${i === chosen ? ' sel' : ''}" type="button" data-i="${i}">
            <span>${esc(o.text)}</span><i aria-hidden="true">✓</i>
          </button>`).join('')}</div>
      </div>`, dir);
    s.querySelectorAll('.qz-opt').forEach(b => b.addEventListener('click', e => choose(q, Number(b.dataset.i), b, e)));
  }
  function recOf() { const a = qz.answers[0]; return a ? QD.FIRST.options[a[1]].rec : null; }

  function choose(q, i, btn, ev) {
    if (qz.busy) return;
    const o = q.options[i];
    if (o.confirm && !btn.dataset.ok) return askConfirm(o.confirm, () => { btn.dataset.ok = '1'; choose(q, i, btn, ev); });
    qz.busy = true;
    btn.parentElement.querySelectorAll('.qz-opt').forEach(b => b.classList.toggle('sel', b === btn));
    btn.classList.add('pop');
    Sfx.tap();
    burst(ev, btn);
    const prevRec = recOf();
    qz.answers[qz.idx] = [q.id, i];
    if (qz.idx === 0 && (recOf() !== prevRec || !qz.seq.length)) {   // ადრესატი შეიცვალა → ახალი კითხვები
      qz.seq = QE.buildSequence(recOf());
      qz.answers.length = 1;
    }
    setTimeout(() => {
      qz.busy = false;
      if (qz.idx + 1 >= total()) analyze();
      else { qz.idx++; renderQuestion(1); }
    }, 360);
  }

  // ხუმრობით „დადასტურების“ ფანჯარა
  function askConfirm(c, onYes) {
    Sfx.tap();
    const scr = el('qzBody').lastElementChild;
    const box = document.createElement('div');
    box.className = 'qz-confirm';
    box.innerHTML = `<div class="qz-confirm-card" role="alertdialog" aria-live="assertive">
        <div class="qz-confirm-emo" aria-hidden="true">🤨</div>
        <p>${esc(c.text)}</p>
        <div class="qz-confirm-btns">
          <button class="qz-primary sm" type="button" data-yes>${esc(c.yes || 'კი')}</button>
          <button class="qz-ghost sm" type="button" data-no>${esc(c.no || 'არა')}</button>
        </div></div>`;
    scr.appendChild(box);
    requestAnimationFrame(() => box.classList.add('show'));
    const done = () => { box.classList.remove('show'); setTimeout(() => box.remove(), 200); };
    box.querySelector('[data-yes]').addEventListener('click', () => { done(); onYes(); });
    box.querySelector('[data-no]').addEventListener('click', () => { Sfx.tap(); done(); });
    box.querySelector('[data-yes]').focus();
  }

  // პასუხის არჩევისას ფურცლების პატარა აფეთქება
  function burst(ev, btn) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = btn.getBoundingClientRect();
    const x = ev && ev.clientX ? ev.clientX : r.left + r.width / 2, y = ev && ev.clientY ? ev.clientY : r.top + r.height / 2;
    for (let k = 0; k < 7; k++) {
      const p = document.createElement('span');
      p.className = 'qz-spark'; p.textContent = ['🌸', '🌷', '🌼', '💮'][k % 4];
      p.style.left = x + 'px'; p.style.top = y + 'px';
      const a = (Math.PI * 2 * k) / 7 + Math.random() * 0.6, d = 40 + Math.random() * 40;
      p.style.setProperty('--dx', Math.cos(a) * d + 'px'); p.style.setProperty('--dy', Math.sin(a) * d - 20 + 'px');
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 700);
    }
  }

  /* ---------- 3. ანალიზი ---------- */
  const THINK = ['ვითვლით რომანტიკის დონეს…', 'ვამოწმებთ, რამდენად რთული ადამიანი ხარ…', 'ვეკითხებით ყვავილებს…', 'ვამოწმებთ მარაგს…', 'ვთათბირობთ ფლორისტთან…'];
  async function analyze() {
    setTop('analyze');
    const s = swap(`
      <div class="qz-analyze">
        <div class="qz-spin" aria-hidden="true"><span>🌸</span></div>
        <h2>მოიცა, შენს პასუხებს ვაანალიზებთ... 🌸</h2>
        <p class="qz-think" id="qzThink">${THINK[0]}</p>
      </div>`);
    let n = 0;
    const tick = setInterval(() => { const t = s.querySelector('#qzThink'); if (t) t.textContent = THINK[++n % THINK.length]; }, 650);
    const minWait = new Promise(r => setTimeout(r, 2300));
    let data = null, err = null;
    try {
      const res = await fetch('/api/quiz/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: qz.answers }) });
      data = await res.json();
      if (!res.ok) err = data.error || 'შეცდომა';
    } catch (e) { err = 'კავშირი ვერ დამყარდა'; }
    await minWait;
    clearInterval(tick);
    if (err) return renderError(err);
    qz.last = data;
    renderResult(data);
  }
  function renderError(msg) {
    const s = swap(`<div class="qz-intro"><div class="qz-bloom" aria-hidden="true">🥀</div><h2>უი, ყვავილებმა ვერ გადაწყვიტეს</h2><p>${esc(msg)}</p>
      <button class="qz-primary" type="button" data-again>თავიდან ვცადოთ</button></div>`);
    s.querySelector('[data-again]').addEventListener('click', restart);
  }

  /* ---------- 4. შედეგი ---------- */
  function renderResult(d) {
    setTop('result');
    const top = d.picks[0], maxS = Math.max(...d.picks.map(p => p.score));
    const minS = Math.min(...d.picks.map(p => p.score));
    const pct = p => d.alt ? null : Math.round(99 - (maxS - p.score) / Math.max(0.01, maxS - minS || 1) * 14);
    const thumbOf = p => p.plant.image ? `<img src="${esc(p.plant.image)}" alt="${esc(p.plant.name)}" loading="lazy">` : FesviSVG.compose(p.plant, p.pot, p.pkg);
    const s = swap(`
      <div class="qz-result">
        <div class="qz-badge">${esc(d.emoji)} შენი შედეგი</div>
        <h2 class="qz-res-h">შენი ყვავილია — <b>${esc(d.flower)}</b>!</h2>
        <div class="qz-archetype">${esc(d.flower)} — ${esc(d.title)}</div>
        <p class="qz-res-text">${esc(d.text)}</p>
        ${d.surprise ? `<p class="qz-surprise">${esc(d.surprise)}</p>` : ''}
        ${d.altNote ? `<p class="qz-alt">${esc(d.altNote)}</p>` : ''}
        <div class="qz-picks">${d.picks.map((p, i) => `
          <article class="qz-pick${i === 0 ? ' best' : ''}">
            ${i === 0 ? '<span class="qz-ribbon">საუკეთესო დამთხვევა</span>' : ''}
            <div class="qz-pthumb">${thumbOf(p)}</div>
            <div class="qz-pinfo">
              <h3>${esc(p.plant.name)}</h3>
              <div class="qz-psub">${esc(p.pot.name)} · ${esc(p.pkg.name)}</div>
              ${p.desc ? `<p class="qz-pdesc">${esc(p.desc)}</p>` : ''}
              <p class="qz-why">💡 ${esc(p.reason)}</p>
              <div class="qz-prow"><b class="qz-price">${GEL(p.price)}</b>${pct(p) ? `<span class="qz-match">${pct(p)}% დამთხვევა</span>` : ''}</div>
              <div class="qz-pbtns">
                <button class="qz-primary sm" type="button" data-add="${i}">კალათაში დამატება</button>
                <button class="qz-ghost sm" type="button" data-view="${i}">პროდუქტის ნახვა</button>
              </div>
            </div>
          </article>`).join('')}</div>
        <div class="qz-share">
          <span>გაუზიარე მეგობრებს:</span>
          ${navigator.share ? '<button class="qz-ghost sm" type="button" data-share="native">📤 გაზიარება</button>' : ''}
          <a class="qz-ghost sm" target="_blank" rel="noopener" data-share="fb">Facebook</a>
          <a class="qz-ghost sm" target="_blank" rel="noopener" data-share="wa">WhatsApp</a>
          <button class="qz-ghost sm" type="button" data-share="copy">🔗 ბმული</button>
        </div>
        <button class="qz-again" type="button" data-again>არ მოგეწონა შენი ბედი? თავიდან ვითამაშოთ 😁</button>
      </div>`);
    Sfx.reveal();
    petals();
    s.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const p = d.picks[Number(b.dataset.add)];
      addComboToCart(p.plant, p.pot, p.pkg);
      b.textContent = 'დაემატა ✓'; b.classList.add('done');
    }));
    s.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => viewPick(d.picks[Number(b.dataset.view)])));
    s.querySelector('[data-again]').addEventListener('click', restart);
    // გაზიარება
    const url = location.origin + '/?quiz=1';
    const msg = `ჩემი ყვავილია — ${d.flower} 🌸 (${d.title}). შენ რომელი ხარ?`;
    const fb = s.querySelector('[data-share="fb"]'), wa = s.querySelector('[data-share="wa"]');
    fb.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '&quote=' + encodeURIComponent(msg);
    wa.href = 'https://wa.me/?text=' + encodeURIComponent(msg + ' ' + url);
    const nat = s.querySelector('[data-share="native"]');
    if (nat) nat.addEventListener('click', () => navigator.share({ title: 'სუკულა', text: msg, url }).catch(() => {}));
    s.querySelector('[data-share="copy"]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(msg + ' ' + url); toast('ბმული დაკოპირდა 🔗'); }
      catch (e) { window.prompt('დააკოპირე:', msg + ' ' + url); }
    });
  }

  function restart() { Sfx.wind(); qz.seq = QE.buildSequence(recOf() || 'anon'); qz.answers = []; qz.idx = 0; el('qzPetals').innerHTML = ''; renderQuestion(1); }

  // „პროდუქტის ნახვა“ — მაღაზიაში ამ კომბინაციის ჩვენება
  function viewPick(p) {
    closeQuiz();
    const has = (t, id) => DATA[t].some(x => x.id === id);
    if (has('plant', p.plant.id)) state.plant = p.plant.id;
    if (has('pot', p.pot.id)) state.pot = p.pot.id;
    if (has('pkg', p.pkg.id)) state.pkg = p.pkg.id;
    renderPreview(true);
    TYPES.forEach(t => centerSelected(t));
    syncSel();
    showTab('plant');
    cheer(pName(p.plant) + ' · ' + pName(p.pot));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // შედეგზე ფურცლების წვიმა
  function petals() {
    const box = el('qzPetals');
    box.innerHTML = '';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let k = 0; k < 14; k++) {
      const p = document.createElement('span');
      p.textContent = ['🌸', '🌷', '💮', '🌹'][k % 4];
      p.style.left = Math.random() * 100 + '%';
      p.style.animationDelay = (Math.random() * 1.2) + 's';
      p.style.animationDuration = (2.6 + Math.random() * 1.8) + 's';
      p.style.fontSize = (14 + Math.random() * 14) + 'px';
      box.appendChild(p);
    }
    setTimeout(() => { box.innerHTML = ''; }, 5200);
  }

  // გაზიარებული ბმულიდან (?quiz=1) შემოსვლისას თამაში თავისით იხსნება
  try {
    if (new URLSearchParams(location.search).get('quiz') === '1') {
      setTimeout(() => { showTab('game'); openQuiz(); }, 400);
    }
  } catch (e) {}
})();
