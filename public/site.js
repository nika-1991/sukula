/* სუკულა — მენიუ (ჩვენს შესახებ / ფასდაკლებები / შეთავაზებები), უკუკავშირი, კონტაქტი, ჩატი.
   app.js-ის გლობალურ ცვლადებს იყენებს (DATA, select, showTab, GEL, esc, lang). */
(function () {
  const $ = id => document.getElementById(id);
  let SITE = { phone: '', whatsapp: '', messenger: '', email: '', address: 'თბილისი', hours: '', about: 'სუკულა — პატარა ყვავილების სტუდია თბილისში. ვაგროვებთ სუკულენტებს, კაქტუსებს და სეზონურ ყვავილებს, ვარჩევთ ქოთანს და ვფუთავთ ისე, რომ საჩუქარი მზად იყოს.', freeFrom: 80 };
  fetch('/api/site').then(r => r.ok ? r.json() : null).then(d => { if (d) { SITE = d; syncChat(); } }).catch(() => {});

  const digits = v => String(v || '').replace(/[^\d+]/g, '');
  const waLink = () => { const d = digits(SITE.whatsapp || SITE.phone).replace(/^\+/, ''); return d ? 'https://wa.me/' + (d.length === 9 ? '995' + d : d) : ''; };
  const msLink = () => { const m = String(SITE.messenger || '').trim(); return !m ? '' : /^https?:/.test(m) ? m : 'https://m.me/' + m.replace(/^@/, ''); };

  /* ---------- ფანჯარა ---------- */
  const TITLES = { about: 'ჩვენს შესახებ', discounts: 'ფასდაკლებები', offers: 'შეთავაზებები', feedback: 'უკუკავშირი', contact: 'კონტაქტი' };
  function open(kind) {
    closeChat();
    $('infoTitle').textContent = TITLES[kind];
    $('infoBody').innerHTML = ({ about, discounts, offers, feedback, contact })[kind]();
    $('infoModal').dataset.kind = kind;
    $('infoModal').classList.add('open');
    document.querySelectorAll('.snav-i').forEach(b => b.classList.toggle('on', b.dataset.info === kind));
    bind[kind] && bind[kind]();
    try { Sfx.tap(); } catch (e) {}
  }
  function close() {
    $('infoModal').classList.remove('open');
    document.querySelectorAll('.snav-i').forEach(b => b.classList.remove('on'));
  }
  document.querySelectorAll('[data-info]').forEach(b => b.addEventListener('click', () => open(b.dataset.info)));
  $('infoClose').addEventListener('click', close);
  $('infoModal').addEventListener('click', e => { if (e.target.id === 'infoModal') close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { close(); closeChat(); } });

  /* ---------- შიგთავსი ---------- */
  function about() {
    return `<div class="ab-hero"><img src="logo-sticker.png" alt="სუკულა"></div>
      <p class="ab-txt">${esc(SITE.about || '')}</p>
      <ul class="ab-pts">
        <li><b>🌱</b><span><b>შენ აწყობ</b> მცენარე, ქოთანი და შეფუთვა — ერთ კომპოზიციად</span></li>
        <li><b>🚚</b><span><b>უფასო მიწოდება</b> ₾${esc(SITE.freeFrom)}-დან</span></li>
        <li><b>🎁</b><span><b>თამაშები</b> და ფასდაკლების კუპონები</span></li>
      </ul>`;
  }
  const all = () => ['plant', 'pot', 'pkg'].flatMap(t => (DATA[t] || []).map(p => Object.assign({ _t: t }, p)));
  function discounts() {
    const list = all().filter(p => p.discount > 0 && p.oldPrice).sort((a, b) => b.discount - a.discount);
    if (!list.length) return `<div class="inf-empty"><b>🌿</b><p>ამჟამად ფასდაკლებული პროდუქტი არ არის.<br>თამაშებში ფასდაკლების კუპონის მოგება შეგიძლია!</p><button type="button" class="inf-btn" data-go-game>თამაშები →</button></div>`;
    return `<div class="dsc-grid">${list.map(p => `
      <button type="button" class="dsc" data-pick="${p._t}:${p.id}">
        <span class="dsc-tag">−${p.discount}%</span>
        <span class="dsc-img">${p.image ? `<img src="${esc(p.image)}" alt="">` : (p._t === 'plant' ? FesviSVG.plantThumb(p) : p._t === 'pot' ? FesviSVG.potThumb(p) : FesviSVG.pkgThumb(p))}</span>
        <span class="dsc-n">${esc(p.name)}</span>
        <span class="dsc-p"><s>${GEL(p.oldPrice)}</s> <b>${GEL(p.price)}</b></span>
      </button>`).join('')}</div>`;
  }
  function offers() {
    const G = [
      ['/memory', '🃏', 'იპოვე წყვილები', 'რეკორდისთვის — ფასდაკლების კუპონი'],
      ['/catch', '🧺', 'დაიჭირე ყვავილები', 'ახალი რეკორდი = 3–10% ფასდაკლება'],
      ['/pipes', '💧', 'გადაარჩინე ყვავილი', 'შეაგროვე ვარსკვლავები — 5–15%'],
      ['#quiz', '🌸', 'რომელი ყვავილია შესაფერისი?', '10 კითხვა და შენი ყვავილი']
    ];
    const n = all().filter(p => p.discount > 0).length;
    return `<div class="of-row">
        <div class="of-card of-green"><b>🚚</b><div><h4>უფასო მიწოდება</h4><p>შეკვეთაზე ₾${esc(SITE.freeFrom)}-დან</p></div></div>
        <button type="button" class="of-card of-pink" data-open="discounts"><b>%</b><div><h4>ფასდაკლებები</h4><p>${n ? n + ' პროდუქტი ფასდაკლებით' : 'მალე დაემატება'}</p></div></button>
      </div>
      <h4 class="of-h">ითამაშე და მოიგე კუპონი</h4>
      <div class="of-games">${G.map(([h, ic, t, d]) => `<a class="of-g" href="${h}"${h === '#quiz' ? ' data-quiz' : ''}><b>${ic}</b><span><strong>${t}</strong><small>${d}</small></span><i>→</i></a>`).join('')}</div>`;
  }
  function feedback() {
    return `<form class="fb" id="fbForm" novalidate>
      <p class="fb-sub">გვითხარი, რა მოგეწონა ან რა გავაუმჯობესოთ — ყველა შეტყობინებას ვკითხულობთ 💚</p>
      <div class="fb-stars" role="radiogroup" aria-label="შეფასება">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-r="${i}" aria-label="${i}">★</button>`).join('')}</div>
      <div class="fb-two"><label>სახელი<input name="name" maxlength="80" autocomplete="name"></label><label>ტელეფონი ან ელფოსტა<input name="contact" maxlength="120" autocomplete="tel"></label></div>
      <label>შეტყობინება<textarea name="message" rows="4" maxlength="2000" required></textarea></label>
      <input name="website" class="hp" tabindex="-1" autocomplete="off">
      <button class="inf-btn" type="submit">გაგზავნა</button>
    </form>`;
  }
  function contact() {
    const rows = [
      SITE.phone && ['📞', 'ტელეფონი', `<a href="tel:${esc(digits(SITE.phone))}">${esc(SITE.phone)}</a>`],
      SITE.email && ['✉️', 'ელფოსტა', `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`],
      SITE.address && ['📍', 'მისამართი', esc(SITE.address)],
      SITE.hours && ['🕘', 'სამუშაო საათები', esc(SITE.hours)]
    ].filter(Boolean);
    const wa = waLink(), ms = msLink();
    return `<div class="ct-list">${rows.map(([i, k, v]) => `<div class="ct"><b>${i}</b><span><small>${k}</small>${v}</span></div>`).join('') || '<p class="fb-sub">საკონტაქტო ინფორმაცია მალე დაემატება.</p>'}</div>
      ${wa || ms ? `<div class="ct-btns">${wa ? `<a class="inf-btn wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${ms ? `<a class="inf-btn ms" href="${esc(ms)}" target="_blank" rel="noopener">Messenger</a>` : ''}</div>` : ''}
      <button type="button" class="inf-link" data-open="feedback">ან დაგვიტოვე შეტყობინება →</button>`;
  }

  /* ---------- მოქმედებები ფანჯარაში ---------- */
  const bind = {
    discounts() {
      document.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
        const [t, id] = b.dataset.pick.split(':');
        close(); showTab(t); select(t, Number(id));
        try { centerSelected(t); markCenter(reelOf(t)); } catch (e) {}
        scrollTo({ top: 0, behavior: 'smooth' });
      }));
      const g = document.querySelector('[data-go-game]'); if (g) g.addEventListener('click', () => { close(); showTab('game'); });
    },
    offers() {
      document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => open(b.dataset.open)));
      const q = document.querySelector('[data-quiz]');
      if (q) q.addEventListener('click', e => { e.preventDefault(); close(); const s = document.querySelector('[data-gi-start="quiz"]'); if (s) s.click(); });
    },
    contact() { document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => open(b.dataset.open))); },
    feedback() {
      const f = $('fbForm'); let rating = 0;
      f.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
        rating = +b.dataset.r;
        f.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', +x.dataset.r <= rating));
      }));
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(f)); d.rating = rating;
        if (String(d.message || '').trim().length < 3) { f.message.focus(); toast('დაწერე შეტყობინება'); return; }
        const btn = f.querySelector('[type=submit]'); btn.disabled = true;
        try {
          const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'ვერ გაიგზავნა');
          $('infoBody').innerHTML = '<div class="inf-empty"><b>💚</b><p><strong>მადლობა!</strong><br>შენი შეტყობინება მივიღეთ.</p></div>';
          try { Sfx.chime(); } catch (er) {}
        } catch (er) { toast(er.message); btn.disabled = false; }
      });
      setTimeout(() => f.message.focus(), 60);
    }
  };

  /* ---------- ჩატი: WhatsApp / Messenger ---------- */
  function syncChat() {
    const wa = waLink(), ms = msLink();
    $('chatPop').innerHTML = `<div class="cp-h"><b>მოგვწერე 👋</b><button type="button" class="info-x" id="cpX" aria-label="დახურვა">×</button></div>
      <p>ჩვეულებრივ რამდენიმე წუთში გპასუხობთ.</p>
      ${wa ? `<a class="cp-b wa" href="${esc(wa)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" fill="currentColor"/><path d="M8.5 7.5c.3-.6.6-.6.9-.6h.6c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.6.8c-.1.2-.1.3 0 .5a7 7 0 0 0 3.2 2.8c.2.1.3.1.5-.1l.8-1c.2-.2.4-.2.6-.1l1.9.9c.2.1.4.2.4.4 0 .5-.2 1.4-1 1.9-.8.5-1.9.5-3.4-.1a10 10 0 0 1-4.7-4.4c-.7-1.3-.8-2.4-.5-3.2z" fill="#fff"/></svg>WhatsApp</a>` : ''}
      ${ms ? `<a class="cp-b ms" href="${esc(ms)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><path d="M12 2C6.4 2 2 6.1 2 11.5c0 3 1.4 5.6 3.7 7.3V22l3.4-1.9c.9.3 1.9.4 2.9.4 5.6 0 10-4.1 10-9.5S17.6 2 12 2z" fill="currentColor"/><path d="M6 14.5l4.4-4.7 2.2 2.3 4.2-2.3-4.4 4.7-2.2-2.3z" fill="#fff"/></svg>Messenger</a>` : ''}
      ${!wa && !ms ? `<button type="button" class="cp-b fb" data-info2="feedback">✉️ შეტყობინების დატოვება</button>` : ''}
      ${SITE.phone ? `<a class="cp-tel" href="tel:${esc(digits(SITE.phone))}">📞 ${esc(SITE.phone)}</a>` : ''}`;
    $('cpX').addEventListener('click', closeChat);
    const fb = $('chatPop').querySelector('[data-info2]'); if (fb) fb.addEventListener('click', () => open('feedback'));
  }
  function closeChat() { $('chatPop').classList.remove('open'); $('chatFab').classList.remove('on'); }
  $('chatFab').addEventListener('click', e => {
    e.preventDefault();
    const on = !$('chatPop').classList.contains('open');
    $('chatPop').classList.toggle('open', on); $('chatFab').classList.toggle('on', on);
    try { Sfx.tap(); } catch (er) {}
  });
  syncChat();

  /* ---------- მთავარი ---------- */
  document.querySelectorAll('[data-home]').forEach(b => b.addEventListener('click', () => {
    close(); closeChat(); scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelectorAll('.snav-i').forEach(x => x.classList.toggle('on', x.hasAttribute('data-home')));
  }));
  const homeOn = () => document.querySelectorAll('.snav-i').forEach(x => x.classList.toggle('on', x.hasAttribute('data-home')));
  $('infoClose').addEventListener('click', homeOn);
  $('infoModal').addEventListener('click', e => { if (e.target.id === 'infoModal') homeOn(); });

  /* ---------- რაოდენობა ---------- */
  const qv = $('qVal');
  if (qv) {
    $('qMinus').addEventListener('click', () => { qv.textContent = Math.max(1, (+qv.textContent || 1) - 1); });
    $('qPlus').addEventListener('click', () => { qv.textContent = Math.min(99, (+qv.textContent || 1) + 1); });
  }

  /* ---------- პრევიუს ისრები: მცენარეებში გადართვა ---------- */
  function stepPlant(d) {
    const list = DATA.plant || []; if (!list.length) return;
    const i = list.findIndex(p => p.id === state.plant);
    const nx = list[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + list.length) % list.length];
    select('plant', nx.id);
    try { centerSelected('plant'); markCenter(reelOf('plant')); } catch (e) {}
    try { Sfx.tap(); } catch (e) {}
  }
  if ($('pvPrev')) { $('pvPrev').addEventListener('click', () => stepPlant(-1)); $('pvNext').addEventListener('click', () => stepPlant(1)); }

  /* ---------- „როგორ შევქმნათ?“ და წერტილები ---------- */
  const art = $('promoArt');
  const fillArt = () => { const p = (DATA.plant || []).find(x => x.shape === 'peony') || (DATA.plant || [])[0], pot = (DATA.pot || []).find(x => x.shape === 'vase') || (DATA.pot || [])[0];
    if (art && p && pot) art.innerHTML = FesviSVG.compose(p, pot, (DATA.pkg || [])[0]); };
  function syncExtras() {
    const list = DATA.plant || [], i = list.findIndex(p => p.id === state.plant);
    const dots = $('pvDots');
    if (dots) dots.innerHTML = list.slice(0, 12).map((p, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    if (art && !art.innerHTML) fillArt();
    const cur = !state.plant ? 'plant' : !state.pot ? 'pot' : 'pkg';
    document.querySelectorAll('#howto li').forEach(li => {
      const st = li.dataset.step;
      li.classList.toggle('done', (st === 'plant' && state.plant) || (st === 'pot' && state.pot));
      li.classList.toggle('cur', st === cur);
    });
  }
  document.querySelectorAll('#howto li').forEach(li => li.addEventListener('click', () => showTab(li.dataset.step)));
  const _rp = renderPreview;
  renderPreview = function (a) { _rp(a); syncExtras(); };
  syncExtras();
  fillArt(); if (art && !art.innerHTML) setTimeout(fillArt, 800);
})();
