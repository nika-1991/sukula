/* სუკულა — მენიუ (ჩვენს შესახებ / ფასდაკლებები / შეთავაზებები), უკუკავშირი, კონტაქტი, ჩატი.
   app.js-ის გლობალურ ცვლადებს იყენებს (DATA, select, showTab, GEL, esc, lang). */
(function () {
  const $ = id => document.getElementById(id);
  const FBQ = [['quality', 'ხარისხი'], ['delivery', 'მიწოდება'], ['site', 'საიტის სიმარტივე']];
  let SITE = { phone: '', whatsapp: '', messenger: '', email: '', address: 'თბილისი', hours: '', about: 'სუკულა — პატარა ყვავილების სტუდია თბილისში. ვაგროვებთ სუკულენტებს, კაქტუსებს და სეზონურ ყვავილებს, ვარჩევთ ქოთანს და ვფუთავთ ისე, რომ საჩუქარი მზად იყოს.', freeFrom: 80 };
  fetch('/api/site').then(r => r.ok ? r.json() : null).then(d => { if (d) { SITE = d; window.SITE_CFG = d; window.SITE_GAMES = d.games; if (window.renderCart && document.getElementById('drawer') && document.getElementById('drawer').classList.contains('open') && document.getElementById('toCheckout')) window.renderCart(); if (window.applyGames) window.applyGames(d.games); syncChat(); syncVm(); const f = document.getElementById('dlFree'); if (f && d.freeFrom) f.textContent = d.freeFrom; document.querySelectorAll('.vbFree').forEach(x => { if (d.freeFrom) x.textContent = d.freeFrom; }); syncBanner(); } }).catch(() => {});

  const digits = v => String(v || '').replace(/[^\d+]/g, '');
  const waLink = () => { const d = digits(SITE.whatsapp || SITE.phone).replace(/^\+/, ''); return d ? 'https://wa.me/' + (d.length === 9 ? '995' + d : d) : ''; };
  const msLink = () => { const m = String(SITE.messenger || '').trim(); return !m ? '' : /^https?:/.test(m) ? m : 'https://m.me/' + m.replace(/^@/, ''); };

  // ტელეფონი: ქვედა მარჯვენა კუთხის ღილაკი — ერთი ღილაკი; დაჭერისას ბინდი და სამი ბარათი: მიწოდება / კონტაქტი / შეფასება
  { const qf = $('qf');
    if (qf) {
      const IC = {
        truck: '<path d="M2 7h12v9H2z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
        chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
        star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
        gift: '<rect x="4" y="10" width="16" height="10" rx="1"/><path d="M3 7h18v3H3zM12 7v13"/><path d="M12 7c-2-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3-2-5 1"/>',
        bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
        clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
        plane: '<path d="M21 3 3 10.5l7 2.5 2.5 7z"/><path d="M21 3 10 13"/>' };
      const ico = k => `<i class="qs-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg></i>`;
      let sheet = null;
      const TOP = '<div class="qs-top"><button type="button" class="qs-back" aria-label="უკან"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" class="qs-close" data-qf-close aria-label="დახურვა"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>';
      if (matchMedia('(max-width:1023px)').matches) ['art-contact-pencil.webp', 'art-feedback-pencil.webp', 'art-delivery-pencil.webp'].forEach(u => { const im = new Image(); im.src = u; });
      let builtKey = '';
      const build = () => {
        const key = JSON.stringify([SITE.phone, SITE.whatsapp, SITE.messenger, SITE.minOrder, SITE.freeFrom, SITE.hours]); if (sheet && key === builtKey) return; builtKey = key;
        if (!sheet) { sheet = document.createElement('div'); sheet.className = 'qf-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'მიწოდება, კონტაქტი, შეფასება'); qf.appendChild(sheet); sheet.addEventListener('scroll', onScroll, { passive: true }); }
        const mo = Number(SITE.minOrder) || 0, ff = Number(SITE.freeFrom) || 0;
        const vmHTML = document.querySelector('.qf .qf-vm').innerHTML;
        sheet.innerHTML = `
          <section class="qs-card qs-ct" data-k="contact">${TOP}<img class="qs-art" src="art-contact-pencil.webp" alt=""><h4>დაგვიკავშირდი</h4><p class="qs-sub">მოგვწერე ან დაგვირეკე</p>
            <div class="qs-vm">${vmHTML}</div>
            ${SITE.phone ? `<a class="qs-tel" href="tel:${esc(digits(SITE.phone))}">${esc(SITE.phone)}</a>` : ''}</section>
          <section class="qs-card qs-fb" data-k="feedback">${TOP}<img class="qs-art" src="art-feedback-pencil.webp" alt=""><h4>შეგვაფასე</h4><p class="qs-sub">გაგვიზიარე შენი აზრი</p>
            <form id="qsForm" novalidate>
              <div class="qs-qs">${FBQ.map(([k, t]) => `<div class="qs-q" data-q="${k}"><span>${t}</span><div class="qs-stars" role="radiogroup" aria-label="${t}">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-r="${i}" aria-label="${i}">★</button>`).join('')}</div></div>`).join('')}</div>
              <textarea name="message" rows="2" maxlength="2000" placeholder="დაგვიწერე, რა მოგეწონა ან რა გავაუმჯობესოთ…"></textarea>
              <input name="website" class="hp" tabindex="-1" autocomplete="off">
              <button class="qs-send" type="submit">გაგზავნა<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC.plane}</svg></button>
            </form></section>
          <section class="qs-card qs-dl" data-k="delivery">${TOP}<img class="qs-art" src="art-delivery-pencil.webp" alt=""><h4>მიწოდების პირობები</h4>
            <ul><li>${ico('truck')}<span>თბილისში — <em class="qs-pill">იმავე დღეს</em></span></li>
            ${ff ? `<li>${ico('gift')}<span>უფასო მიწოდება <strong>₾${esc(ff)}</strong>-დან</span></li>` : ''}
            ${mo ? `<li>${ico('bill')}<span>მინიმალური შეკვეთა <strong>₾${esc(mo)}</strong></span></li>` : ''}
            ${SITE.hours ? `<li>${ico('clock')}<span>${esc(SITE.hours)}</span></li>` : ''}</ul></section>`;
        const f = sheet.querySelector('#qsForm'); const ratings = {};
        f.querySelectorAll('.qs-q').forEach(q => q.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { const v = +b.dataset.r; ratings[q.dataset.q] = v; q.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', +x.dataset.r <= v)); })));
        f.addEventListener('submit', async e => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(f)), rv = Object.values(ratings); d.ratings = ratings;
          if (rv.length) d.rating = rv.reduce((a, c) => a + c, 0) / rv.length;
          if (!rv.length && String(d.message || '').trim().length < 3) { toast('მონიშნე ვარსკვლავები ან დაწერე შეტყობინება'); return; }
          const btn = f.querySelector('[type=submit]'); btn.disabled = true;
          try {
            const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(j.error || 'ვერ გაიგზავნა');
            f.outerHTML = '<p class="qs-thx">💚 <strong>მადლობა!</strong> შენი შეფასება მივიღეთ.</p>';
            try { Sfx.chime(); } catch (er) {}
          } catch (er) { toast(er.message); btn.disabled = false; }
        });
      };
      let vt = 0, lockAct = 0;
      // the card nearest the top of the list lights its ring button
      const onScroll = () => { if (Date.now() - lockAct < 700) return; const cards = [...sheet.querySelectorAll('.qs-card')]; if (!cards.length) return;
        const atEnd = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 4; let k = atEnd ? cards[cards.length - 1].dataset.k : cards[0].dataset.k;
        if (!atEnd) for (const c of cards) if (c.offsetTop - sheet.scrollTop < sheet.clientHeight * .35) k = c.dataset.k; qf.dataset.act = k; };
      const setView = k => {
        clearTimeout(vt);
        if (k) { qf.dataset.view = k; const cd = sheet.querySelector(`.qs-card[data-k="${k}"]`); if (cd) cd.scrollTop = 0; void sheet.offsetWidth; qf.classList.add('full'); }
        else { qf.classList.remove('full'); vt = setTimeout(() => { delete qf.dataset.view; }, 320); }
      };
      // hand-drawn pencil frames: wobbly double strokes drawn to each element's real size
      const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const roughPath = (x, y, w, h, r, R) => {
        r = Math.min(r, w / 2, h / 2); const pts = [], step = 5, ph = [R() * 6.3, R() * 6.3, R() * 6.3], amp = .55 + R() * .5;
        const seg = (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / step)); for (let i = 0; i < n; i++) pts.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n]); };
        const arc = (cx, cy, a0) => { for (let i = 0; i < 6; i++) { const a = a0 + Math.PI / 2 * i / 6; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
        seg(x + r, y, x + w - r, y); arc(x + w - r, y + r, -Math.PI / 2); seg(x + w, y + r, x + w, y + h - r); arc(x + w - r, y + h - r, 0);
        seg(x + w - r, y + h, x + r, y + h); arc(x + r, y + h - r, Math.PI / 2); seg(x, y + h - r, x, y + r); arc(x + r, y + r, Math.PI);
        const N = pts.length, cx0 = x + w / 2, cy0 = y + h / 2;
        const p = pts.map(([px, py], i) => { const t = i / N * 6.283, d = amp * (Math.sin(t * 3 + ph[0]) + .6 * Math.sin(t * 7 + ph[1]) + .35 * Math.sin(t * 13 + ph[2])), dx = px - cx0, dy = py - cy0, l = Math.hypot(dx, dy) || 1; return [px + dx / l * d, py + dy / l * d]; });
        const o = Math.floor(R() * N), q = p.slice(o).concat(p.slice(0, o)); q.push(q[0], q[1], q[2]);   // start anywhere, overshoot a little
        return 'M' + q.map(([a, b]) => a.toFixed(1) + ' ' + b.toFixed(1)).join('L');
      };
      const sketch = () => {
        if (!sheet || innerWidth >= 1024) return;
        sheet.querySelectorAll('.qs-sk').forEach(n => n.remove());
        let seed = 7;
        sheet.querySelectorAll('.qs-card').forEach(card => {
          const cr = card.getBoundingClientRect(); if (!cr.width) return; const k = card.offsetWidth / cr.width;
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'qs-sk'); svg.setAttribute('aria-hidden', 'true');
          let d1 = '', d2 = '';
          const add = (el, r, pad = 0) => { const b = el.getBoundingClientRect(); if (!b.width) return; const x = (b.left - cr.left) * k - pad, y = (b.top - cr.top) * k - pad, w = b.width * k + pad * 2, h = b.height * k + pad * 2;
            const R = rnd(++seed * 9973); d1 += roughPath(x, y, w, h, r === 'c' ? w / 2 : r, R); d2 += roughPath(x + .6, y + .4, w - 1, h - .8, r === 'c' ? w / 2 : r, R); };
          add(card, 22, -1.5);
          card.querySelectorAll('.vm-ic').forEach(e => add(e, 'c'));
          card.querySelectorAll('.qs-q').forEach(e => add(e, 10));
          card.querySelectorAll('textarea').forEach(e => add(e, 14));
          card.querySelectorAll('.qs-dl .qs-ic').forEach(e => add(e, 9));
          card.querySelectorAll('.qs-pill').forEach(e => add(e, 12));
          svg.innerHTML = `<path d="${d1}" fill="none" stroke="#2b2b2b" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/><path d="${d2}" fill="none" stroke="#3a3a3a" stroke-width=".8" stroke-linecap="round" opacity=".45"/>`;
          card.appendChild(svg);
        });
      };
      // shrink the pictures (then the text box) until all three cards fit on one screen
      const fit = () => {
        const arts = [...sheet.querySelectorAll('.qs-art')], ta = sheet.querySelector('textarea');
        arts.forEach(a => a.style.removeProperty('max-height')); if (ta) ta.style.removeProperty('height');
        const over = () => {
          sheet.classList.add('qf-measure');
          const cs = [...sheet.querySelectorAll('.qs-card')], gap = parseFloat(getComputedStyle(sheet).rowGap) || 0; let need = gap * (cs.length - 1);
          cs.forEach((c, i) => { const r = c.getBoundingClientRect(); if (i < cs.length - 1) { need += r.height; return; }
            let b = r.top; [...c.children].forEach(k => { if (getComputedStyle(k).display !== 'none') b = Math.max(b, k.getBoundingClientRect().bottom); });
            need += b - r.top + (parseFloat(getComputedStyle(c).paddingBottom) || 0) * ((parseFloat(c.style.zoom) || 1)); });
          sheet.classList.remove('qf-measure'); return need > sheet.clientHeight + 1; };
        for (let i = 0; i < 14 && over(); i++) arts.forEach(a => { const h = a.getBoundingClientRect().height; if (h > 54) a.style.setProperty('max-height', Math.max(54, Math.floor(h * .88)) + 'px', 'important'); });
        if (ta && over()) ta.style.setProperty('height', '48px', 'important');
        // still too tall (big system font, short screen): scale the cards down as a last resort
        const cards = [...sheet.querySelectorAll('.qs-card')]; cards.forEach(c => { c.style.removeProperty('zoom'); c.style.removeProperty('width'); });
        for (let z = .95; z >= .6 && over(); z -= .05) cards.forEach(c => c.style.setProperty('zoom', z.toFixed(2)));
        sketch();
      };
      addEventListener('resize', () => { if (qf.classList.contains('full') && sheet) fit(); });
      const setOpen = o => {
        if (o) { syncVm(); build(); clearTimeout(vt); qf.classList.remove('full'); qf.dataset.view = 'all'; qf.dataset.act = 'contact'; sheet.scrollTop = 0; void sheet.offsetWidth; qf.classList.add('full'); setTimeout(fit, 60); sheet.querySelectorAll('.qs-art').forEach(a => { if (!a.complete) a.addEventListener('load', fit, { once: true }); }); }
        else { qf.classList.remove('full'); clearTimeout(vt); vt = setTimeout(() => { delete qf.dataset.view; }, 320); }
        qf.classList.toggle('open', o); $('qfBtn').setAttribute('aria-expanded', o);
        document.body.classList.toggle('qf-on', o);
      };
      $('qfBtn').addEventListener('click', () => setOpen(!qf.classList.contains('open')));
      qf.addEventListener('click', e => {
        if (e.target.closest('[data-qf-close]')) return setOpen(false);
        if (e.target.closest('.qs-back')) return setView('');
        const it = e.target.closest('.qf-item'); if (it && qf.classList.contains('open')) { const cd = sheet.querySelector(`.qs-card[data-k="${it.dataset.qf}"]`); qf.dataset.act = it.dataset.qf; lockAct = Date.now(); if (cd) sheet.scrollTo({ top: cd.offsetTop - 2, behavior: 'smooth' }); return; }
        const vm = e.target.closest('.qf-sheet [data-vm]');
        if (vm) { const k = vm.dataset.vm; if (k === 'chat') { e.preventDefault(); setOpen(false); $('chatFab').click(); }
          else if (vm.getAttribute('href') === '#') { e.preventDefault(); setOpen(false); const x = document.querySelector('.edge [data-info="contact"]'); if (x) x.click(); }
          return; }
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && qf.classList.contains('open')) setOpen(false); });
    } }
  function syncVm() {
    const tel = digits(SITE.phone), set = (k, h) => document.querySelectorAll(`[data-vm="${k}"]`).forEach(a => { a.href = h || '#'; });
    set('tel', tel ? 'tel:' + tel : ''); set('wa', waLink()); set('ms', msLink());
  }

  /* ---------- ფანჯარა ---------- */
  const TITLES = { about: 'ჩვენ შესახებ', discounts: 'აქციები', offers: 'შეთავაზებები', feedback: 'უკუკავშირი', contact: 'კონტაქტი', catalog: 'კატალოგი', search: 'ძებნა', favs: 'რჩეულები', user: 'ჩემი კაბინეტი' };
  function open(kind) {
    closeChat();
    $('infoTitle').textContent = TITLES[kind];
    $('infoBody').innerHTML = ({ about, discounts, offers, feedback, contact, catalog, search, favs, user })[kind]();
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

  /* ---------- კომპიუტერის პატარა თამაშის ბანერი: დიდი ბანერის ნახატი (კალათა, ყვავილები, %) ---------- */
  { const src = document.querySelector('#bnPic .bn-art'), dst = $('hgArt');
    if (src && dst) dst.innerHTML = src.outerHTML.replace(/bxgb/g, 'bxgh'); }
  /* ---------- ბანერი (ადმინიდან იცვლება) ---------- */
  function syncBanner() {
    const box = $('bnBox'); if (!box) return;
    box.hidden = SITE.bnOn === false;
    if (SITE.bnTitle) { const t = $('bnTitle'); t.textContent = SITE.bnTitle; const m = SITE.bnTitle.match(/^(\S+)\s+(.+)$/); if (m) { t.textContent = ''; const a = document.createElement('span'); a.className = 'a'; a.textContent = m[1]; t.append(a, ' ' + m[2]); } }
    if (SITE.bnCta) $('bnCta').textContent = SITE.bnCta;
    const pic = $('bnPic');
    if (SITE.bnImg && /^(https?:\/\/|\/)/i.test(SITE.bnImg)) { pic.innerHTML = ''; const im = new Image(); im.alt = ''; im.src = SITE.bnImg; im.onerror = () => { im.remove(); }; pic.appendChild(im); }
  }
  { const vb = $('vbar'); if (vb) vb.addEventListener('click', e => {
    // ტელეფონზე: პირველი შეხება შლის წარწერას, მეორე — ხსნის
    const it = e.target.closest('.vb-i');
    // კონტაქტის მენიუ: ჩატი / დარეკვა / WhatsApp / Messenger — პანელზე არ გადადის
    const vm = e.target.closest('[data-vm]');
    if (vm) {
      const k = vm.dataset.vm;
      it.classList.remove('open');
      if (k === 'chat') { e.preventDefault(); $('chatFab').click(); }
      else if (vm.getAttribute('href') === '#') { e.preventDefault(); const x = document.querySelector('.edge [data-info="contact"]'); if (x) x.click(); }
      return;
    }
    if (it && it.classList.contains('vb-ct')) { const o = !it.classList.contains('open'); vb.querySelectorAll('.vb-i.open').forEach(x => x.classList.remove('open')); it.classList.toggle('open', o); e.stopPropagation(); return; }
    if (it && it.classList.contains('vb-fb')) { vb.querySelectorAll('.vb-i.open').forEach(x => x.classList.remove('open')); }
    else if (it && innerWidth < 1024 && it.classList.contains('open') && !it.dataset.vb) { it.classList.remove('open'); e.stopPropagation(); return; }
    else if (it && innerWidth < 1024 && !it.classList.contains('open')) { vb.querySelectorAll('.vb-i.open').forEach(x => x.classList.remove('open')); it.classList.add('open'); e.stopPropagation(); return; }
    const b = e.target.closest('[data-vb]'); if (!b) return;
    const k = b.dataset.vb; if (k === 'chat') $('chatFab').click(); else { const x = document.querySelector(`.edge [data-info="${k}"]`); if (x) x.click(); } }); }
  /* ბანერი მთლიანად ბმულია — ნებისმიერ ადგილას დაჭერა = ღილაკი */
  { const box = $('bnBox'), b = $('bnBtn'); if (box && b) { box.setAttribute('role', 'link'); box.tabIndex = 0;
    box.addEventListener('click', e => { if (!e.target.closest('#bnBtn')) b.click(); });
    box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === box) { e.preventDefault(); b.click(); } }); } }
  { const b = $('bnBtn'); if (b) b.addEventListener('click', () => {
    const l = (SITE.bnLink || 'game');
    if (/^https?:\/\//i.test(l)) { window.open(l, '_blank', 'noopener'); return; }
    if (l === 'discounts' || l === 'about') { const x = document.querySelector(`[data-info="${l}"]`); if (x) x.click(); return; }
    if (l === 'game' || !['plant', 'pot', 'pkg'].includes(l)) { if (window.goGame) window.goGame('catch'); else showTab('game'); }
    else showTab(l);
    const pk = document.querySelector('.picker'); if (pk) pk.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }); }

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
  const all = () => ['pot', 'plant', 'pkg', 'extra'].flatMap(t => (DATA[t] || []).map(p => Object.assign({ _t: t }, p)));
  function discounts() {
    const list = all().filter(p => p.discount > 0 && p.oldPrice).sort((a, b) => b.discount - a.discount);
    if (!list.length) return `<div class="inf-empty"><b>🌿</b><p>ამჟამად ფასდაკლებული პროდუქტი არ არის.<br>თამაშებში ფასდაკლების კუპონის მოგება შეგიძლია!</p><button type="button" class="inf-btn" data-go-game>თამაშები →</button></div>`;
    return `<div class="dsc-grid">${list.map(itemCard).join('')}</div>`;
  }
  function offers() {
    const G = [
      ['/memory', '🃏', 'იპოვე წყვილები', 'რეკორდისთვის — ფასდაკლების კუპონი'],
      ['/catch', '🧺', 'დაიჭირე ფასდაკლება', 'ყვავილის თავები = ფასდაკლება'],
      ['/pipes', '💧', 'გადაარჩინე ყვავილი', 'შეაგროვე ვარსკვლავები — 5–15%'],
      ['#quiz', '🌸', 'რომელი ყვავილია შესაფერისი?', '10 კითხვა და შენი ყვავილი']
    ].filter(([h]) => !window.gameOn || window.gameOn(h.replace(/^[/#]/, '')));
    const n = all().filter(p => p.discount > 0).length;
    return `<div class="of-row">
        <div class="of-card of-green"><b>🚚</b><div><h4>უფასო მიწოდება</h4><p>შეკვეთაზე ₾${esc(SITE.freeFrom)}-დან</p></div></div>
        <button type="button" class="of-card of-pink" data-open="discounts"><b>%</b><div><h4>ფასდაკლებები</h4><p>${n ? n + ' პროდუქტი ფასდაკლებით' : 'მალე დაემატება'}</p></div></button>
      </div>
      <h4 class="of-h">ითამაშე და მოიგე კუპონი</h4>
      <div class="of-games">${G.map(([h, ic, t, d]) => `<a class="of-g" href="${h}"${h === '#quiz' ? ' data-quiz' : ''}><b>${ic}</b><span><strong>${t}</strong><small>${d}</small></span><i>→</i></a>`).join('')}</div>`;
  }
  const TYPE_KA = { pot: 'ქოთნები', plant: 'ყვავილები', pkg: 'შეფუთვა', extra: 'დამატებები' };
  const thumbOf = p => p.image ? `<img src="${esc(p.image)}" alt="">` : p._t === 'plant' ? FesviSVG.plantThumb(p) : p._t === 'pot' ? FesviSVG.potThumb(p) : p._t === 'pkg' ? FesviSVG.pkgThumb(p) : FesviSVG.extraThumb(p);
  const priceOf = p => p.oldPrice ? `<s>${GEL(p.oldPrice)}</s> <b>${GEL(p.price)}</b>` : `<b class="np">${p.price ? GEL(p.price) : 'უფასო'}</b>`;
  const itemCard = p => `<button type="button" class="dsc" data-pick="${p._t}:${p.id}">${p.discount > 0 ? `<span class="dsc-tag">−${p.discount}%</span>` : ''}<span class="dsc-img">${thumbOf(p)}</span><span class="dsc-n">${esc(p.name)}</span><span class="dsc-p">${priceOf(p)}</span></button>`;
  function catalog() {
    return ['pot', 'plant', 'pkg', 'extra'].map(t => {
      const L = all().filter(p => p._t === t); if (!L.length) return '';
      return `<h4 class="cat-h">${TYPE_KA[t]} <small>${L.length}</small></h4><div class="dsc-grid">${L.map(itemCard).join('')}</div>`;
    }).join('');
  }
  function search() {
    return `<label class="srch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="srchIn" placeholder="მოძებნე: ვარდი, კერამიკა, ბარათი…" autocomplete="off"></label><div id="srchOut" class="srch-out"></div>`;
  }
  // რჩეულები: კომპოზიციები ბრაუზერში
  const FK = 'sukula_favs';
  const favList = () => { try { return JSON.parse(localStorage.getItem(FK) || '[]'); } catch (e) { return []; } };
  const saveFavs = L => { try { localStorage.setItem(FK, JSON.stringify(L.slice(0, 30))); } catch (e) {} syncFav(); };
  const favKey = o => `${o.plant}|${o.pot}|${o.pkg}`;
  function favsHTML() {
    const L = favList().map(f => ({ f, plant: DATA.plant.find(x => x.id === f.plant), pot: DATA.pot.find(x => x.id === f.pot), pkg: DATA.pkg.find(x => x.id === f.pkg) })).filter(x => x.plant && x.pot && x.pkg);
    if (!L.length) return '<div class="inf-empty"><b>♡</b><p>რჩეულები ჯერ ცარიელია.<br>შექმენი კომპოზიცია და დააჭირე ♡ ღილაკს.</p></div>';
    return `<div class="fav-list">${L.map(x => `<div class="fav-it"><span class="fav-img">${FesviSVG.compose(x.plant, x.pot, x.pkg)}</span>
      <span class="fav-t"><b>${esc(x.plant.name)}</b><small>${esc(x.pot.name)} · ${esc(x.pkg.name)}</small><em>${GEL(Math.round((x.plant.price + x.pot.price + x.pkg.price) * 100) / 100)}</em></span>
      <span class="fav-a"><button type="button" class="inf-btn sm" data-fopen="${esc(favKey(x.f))}">ნახვა</button><button type="button" class="fav-x" data-fdel="${esc(favKey(x.f))}" aria-label="წაშლა">×</button></span></div>`).join('')}</div>`;
  }
  function favs() { return favsHTML(); }
  function user() {
    return `<div class="usr"><div class="usr-av">🌿</div><p class="fb-sub">აქ ინახება შენი სათამაშო კუპონები. ანგარიშის გახსნა არ არის საჭირო — კუპონები ამ მოწყობილობაზეა მიბმული.</p></div>
      <h4 class="cat-h">ჩემი კუპონები</h4><div id="myCpn" class="cpn-list"><p class="fb-sub">იტვირთება…</p></div>
      <div class="ct-btns"><button type="button" class="inf-btn" data-open="offers">ითამაშე და მოიგე →</button><button type="button" class="inf-btn ghost" data-open="favs">♡ რჩეულები</button></div>`;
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
  function pick(t, id) {
    close(); showTab(t);
    if (t === 'extra') { if (!state.extras.includes(id)) state.extras.push(id); syncExtras(); renderPreview(false); }
    else { select(t, id); try { centerSelected(t); markCenter(reelOf(t)); } catch (e) {} }
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  const bindPick = () => document.querySelectorAll('#infoBody [data-pick]').forEach(b => b.addEventListener('click', () => { const [t, id] = b.dataset.pick.split(':'); pick(t, Number(id)); }));
  const bind = {
    catalog: bindPick,
    search() {
      const inp = $('srchIn'), out = $('srchOut');
      const go = () => {
        const q = inp.value.trim().toLowerCase();
        const L = !q ? [] : all().filter(p => [p.name, (p.attrs || {}).cat, TYPE_KA[p._t]].some(v => String(v || '').toLowerCase().includes(q)));
        out.innerHTML = !q ? '<p class="fb-sub">დაიწყე წერა…</p>' : L.length ? `<div class="dsc-grid">${L.map(itemCard).join('')}</div>` : '<p class="fb-sub">ვერაფერი მოიძებნა 🌿</p>';
        bindPick();
      };
      inp.addEventListener('input', go); go(); setTimeout(() => inp.focus(), 50);
    },
    favs() {
      document.querySelectorAll('[data-fdel]').forEach(b => b.addEventListener('click', () => { saveFavs(favList().filter(f => favKey(f) !== b.dataset.fdel)); $('infoBody').innerHTML = favsHTML(); bind.favs(); }));
      document.querySelectorAll('[data-fopen]').forEach(b => b.addEventListener('click', () => {
        const [pl, po, pk] = b.dataset.fopen.split('|').map(Number);
        close(); select('pot', po); select('plant', pl); select('pkg', pk);
        try { ['pot', 'plant', 'pkg'].forEach(t => { centerSelected(t); markCenter(reelOf(t)); }); } catch (e) {}
        scrollTo({ top: 0, behavior: 'smooth' });
      }));
    },
    user() {
      document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => open(b.dataset.open)));
      fetch('/api/memory/my-coupons').then(r => r.json()).then(d => {
        const L = (d && d.coupons) || [];
        $('myCpn').innerHTML = L.length ? L.map(c => `<div class="cpn-it"><b>${c.percent > 0 ? c.percent + '%' : ''}${c.gift ? (c.percent > 0 ? '+' : '') + '🌸' : ''}</b><span><code>${esc(c.code)}</code><small>მოქმედებს ${esc(String(c.expires_at || '').slice(0, 10))}-მდე · ₾${esc(c.min_order)}-დან</small></span></div>`).join('') : '<p class="fb-sub">კუპონები ჯერ არ გაქვს — ითამაშე და მოიგე! 🎁</p>';
      }).catch(() => { $('myCpn').innerHTML = '<p class="fb-sub">ვერ ჩაიტვირთა.</p>'; });
    },
    discounts() {
      bindPick();
      const g = document.querySelector('[data-go-game]'); if (g) g.addEventListener('click', () => { close(); if (window.goGame) window.goGame('catch'); else showTab('game'); });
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
  function syncFav() {
    const n = favList().length; $('favCount').textContent = n; $('favCount').hidden = !n;
    const k = favKey(state), on = !!(state.plant && state.pot && state.pkg) && favList().some(f => favKey(f) === k);
    $('pvFav').classList.toggle('on', on); $('pvFav').setAttribute('aria-pressed', String(on));
  }
  function syncSide() {
    const list = DATA.plant || [], i = list.findIndex(p => p.id === state.plant);
    const pl = DATA.plant.find(x => x.id === state.plant), po = DATA.pot.find(x => x.id === state.pot), pk = DATA.pkg.find(x => x.id === state.pkg);
    const ex = curExtras();
    // სახელი და აღწერა
    $('pvName').textContent = pl ? pl.name + (po ? ' — ' + po.name : '') : po ? po.name : 'შექმენი შენი კომპოზიცია';
    $('pvDesc').textContent = pl ? (((pl.attrs || {}).quiz || {}).desc || 'ცოცხალი, ჯანსაღი და ლამაზად შეფუთული.') + (ex.length ? ' + ' + ex.map(x => x.name).join(', ') : '')
      : po ? 'ახლა შეარჩიე ყვავილები 🌸' : 'აირჩიე ყვავილები, ქოთანი და შეფუთვა — ჩვენ ლამაზად შევკრავთ.';
    // ძველი ფასი (თუ რამეზე ფასდაკლებაა)
    const old = [pl, po, pk, ...ex].filter(Boolean).reduce((a, x) => a + (x.oldPrice || x.price), 0);
    const nowP = curPrice();
    $('oldTotal').hidden = !(old > nowP + 0.001); $('oldTotal').textContent = GEL(Math.round(old * 100) / 100);
    // მარაგის ნიშანი
    const st = [pl, po, pk].filter(Boolean).map(x => x.stock).filter(v => v !== null && v !== undefined);
    const min = st.length ? Math.min(...st) : null;
    $('pvStock').textContent = !pl && !po ? '' : min !== null && min <= 3 ? `ბოლო ${min} ცალი` : 'ხელმისაწვდომია';
    $('pvStock').className = 'pv-stock' + (!pl && !po ? ' off' : min !== null && min <= 3 ? ' low' : '');
    syncFav();
    const dots = $('pvDots');
    if (dots) dots.innerHTML = list.slice(0, 12).map((p, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    if (art && !art.innerHTML) fillArt();
  }
  document.querySelectorAll('#howto li, #sideSteps li').forEach(li => li.addEventListener('click', () => { if (li.dataset.step === 'cart') { const a = $('addBtn'); if (a) { a.classList.remove('nudge'); void a.offsetWidth; a.classList.add('nudge'); a.focus(); } } else showTab(li.dataset.step); }));
  const dlf = $('dlFree'); if (dlf) dlf.textContent = SITE.freeFrom;
  const ssl = $('ssLuck'); if (ssl) ssl.addEventListener('click', () => window.goGame ? window.goGame('slot') : showTab('game'));
  /* ტელეფონზე: მახასიათებლები (სიმაღლე/განათება/მორწყვა) პრევიუს ფანჯრის ძირში, მხოლოდ იქონებით */
  const ro = document.querySelector('.readout'), roHome = ro && ro.parentNode, mqM = matchMedia('(max-width:1023px)');
  const placeRo = () => { if (!ro) return; if (mqM.matches) { if (ro.parentNode !== $('viewer')) $('viewer').appendChild(ro); } else if (ro.parentNode !== roHome) roHome.insertBefore(ro, roHome.firstChild); };
  placeRo(); mqM.addEventListener ? mqM.addEventListener('change', placeRo) : mqM.addListener(placeRo);
  const hg = $('howtoGame'); if (hg) { const go = () => window.goGame ? window.goGame('slot') : showTab('game'); hg.addEventListener('click', go); hg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); }
  const _rp = renderPreview;
  renderPreview = function (a) { _rp(a); syncSide(); $('viewer').classList.toggle('has-ro', !!state.plant); };
  syncSide();
  fillArt(); if (art && !art.innerHTML) setTimeout(fillArt, 800);

  /* ---------- თავის ღილაკები ---------- */
  const ub = $('userBtn');
  ub.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/></svg>';
  $('openCart').after(ub); ub.hidden = false;
  ub.addEventListener('click', () => open('user'));
  $('searchBtn').addEventListener('click', () => open('search'));
  /* რჩეულები: კალათა + მის მარცხნივ რჩეულების სვეტი */
  const favDr = $('favDrawer');
  function renderFavDrawer() {
    const L = favList().map(f => ({ f, plant: DATA.plant.find(x => x.id === f.plant), pot: DATA.pot.find(x => x.id === f.pot), pkg: DATA.pkg.find(x => x.id === f.pkg) })).filter(x => x.plant && x.pot && x.pkg);
    const body = $('favBody');
    if (!L.length) { body.innerHTML = '<div class="empty-state"><div class="empty-big">♡</div><div class="empty-sub">რჩეულები ჯერ ცარიელია.<br>შექმენი კომპოზიცია და დააჭირე ♡ ღილაკს.</div></div>'; return; }
    body.innerHTML = L.map(x => `<div class="citem fav-ci">
      <div class="citem-thumb">${FesviSVG.compose(x.plant, x.pot, x.pkg)}</div>
      <div style="flex:1;min-width:0">
        <div class="citem-name">${esc(x.plant.name)}</div>
        <div class="citem-detail">${esc(x.pot.name)} · ${esc(x.pkg.name)}</div>
        <div class="citem-price">${GEL(Math.round((x.plant.price + x.pot.price + x.pkg.price) * 100) / 100)}</div>
        <div class="fav-acts"><button type="button" class="fav-view" data-fv="${esc(favKey(x.f))}">ნახვა</button><button type="button" class="fav-cart" data-fc="${esc(favKey(x.f))}">კალათაში</button></div>
      </div>
      <button class="rm-btn" data-fd="${esc(favKey(x.f))}" aria-label="წაშლა">×</button>
    </div>`).join('');
    const get = k => L.find(x => favKey(x.f) === k);
    body.querySelectorAll('[data-fd]').forEach(b => b.addEventListener('click', () => { saveFavs(favList().filter(f => favKey(f) !== b.dataset.fd)); renderFavDrawer(); }));
    body.querySelectorAll('[data-fc]').forEach(b => b.addEventListener('click', () => { const x = get(b.dataset.fc); if (x) addComboToCart(x.plant, x.pot, x.pkg, 1); }));
    body.querySelectorAll('[data-fv]').forEach(b => b.addEventListener('click', () => {
      const x = get(b.dataset.fv); if (!x) return;
      closeFavs(); closeDrawer();
      select('pot', x.pot.id); select('plant', x.plant.id); select('pkg', x.pkg.id);
      try { ['pot', 'plant', 'pkg'].forEach(t => { centerSelected(t); markCenter(reelOf(t)); }); } catch (e) {}
      scrollTo({ top: 0, behavior: 'smooth' });
    }));
  }
  const narrow = () => innerWidth < 800;
  function openFavs() {
    renderFavDrawer();
    if (narrow()) { closeDrawer(); $('scrim').classList.add('open'); }   // ტელეფონზე რჩეულები ცალკე, კალათის გარეშე
    else { renderCart(); openDrawer(); }
    favDr.classList.add('open'); favDr.setAttribute('aria-hidden', 'false');
  }
  function closeFavs() { favDr.classList.remove('open'); favDr.setAttribute('aria-hidden', 'true'); if (!$('drawer').classList.contains('open')) $('scrim').classList.remove('open'); }
  $('favBtn').addEventListener('click', openFavs);
  $('closeFavs').addEventListener('click', closeFavs);
  $('closeCart').addEventListener('click', closeFavs);
  $('scrim').addEventListener('click', closeFavs);
  /* რჩეულებში დამატება */
  $('pvFav').addEventListener('click', () => {
    if (!(state.plant && state.pot && state.pkg)) { toast('ჯერ შეარჩიე ყვავილები და ქოთანი'); return; }
    const k = favKey(state), L = favList(), i = L.findIndex(f => favKey(f) === k);
    if (i >= 0) { L.splice(i, 1); toast('რჩეულებიდან ამოიშალა'); } else { L.unshift({ plant: state.plant, pot: state.pot, pkg: state.pkg }); toast('დაემატა რჩეულებში ♡'); }
    saveFavs(L);
    const b = $('pvFav'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    try { Sfx.pop(3); } catch (e) {}
  });
  /* 360° — კომპოზიციის შემობრუნება */
  $('pv360').addEventListener('click', () => {
    const w = $('previewWrap'); w.classList.remove('spin360'); void w.offsetWidth; w.classList.add('spin360');
    try { Sfx.whoosh(); } catch (e) {}
  });
  /* მისალოცი ტექსტი */
  const ni = $('noteIn'); if (ni) ni.addEventListener('input', () => { state.note = ni.value.slice(0, 300); });
  syncFav();
  // ფორმის სიმაღლე: ფასის ბარათის შუამდე
  // ლარნაკი: სიმაღლე = სიგანე × 1.22 (როგორც ნიმუშზე), კონტენტი ამ სიმაღლეში ეტევა
  // ლარნაკი: სიგანე პანელამდე, სიმაღლე ეკრანზე მორგებული; ქვეშ — მიწოდების პირობები
  const dl = document.querySelector('.services.delivery');
  const fitBlob = () => { const g = document.querySelector('.gblob'), sp = document.querySelector('.specimen'), pk = document.querySelector('.picker'); if (!g || !sp || !pk) return;
    if (innerWidth < 1024) { if (dl && dl.parentElement === document.body) pk.appendChild(dl); return; }
    if (dl && dl.parentElement !== document.body) document.body.appendChild(dl);
    const R = document.documentElement.style, sn = document.querySelector('.snav');
    if (sn) { const ml = parseFloat(getComputedStyle(sn).marginLeft) || 0; R.setProperty('--nav-ml', Math.max(0, Math.round(ml + pk.getBoundingClientRect().left - sn.getBoundingClientRect().left)) + 'px'); 
      // ვიწრო ეკრანზე თავის ღილაკები (კალათა, რჩეული...) ეკრანს არ უნდა გასცდეს
      const hb = sn.parentElement, lc = hb && hb.lastElementChild;
      if (lc) { const over = lc.getBoundingClientRect().right - (hb.getBoundingClientRect().right - (parseFloat(getComputedStyle(hb).paddingRight) || 0));
        if (over > 0) R.setProperty('--nav-ml', Math.max(0, Math.round((parseFloat(getComputedStyle(sn).marginLeft) || 0) - over)) + 'px'); } }
    const w = Math.round(pk.getBoundingClientRect().left - 14), top = sp.getBoundingClientRect().top + scrollY;
    const h = Math.max(innerHeight, Math.round(top + 440));
    R.setProperty('--blob-w', w + 'px'); R.setProperty('--blob-h', h + 'px'); R.setProperty('--spec-h', Math.round(h * 727 / 760 - top - 26) + 'px');
    const lg = document.getElementById('logoImg'), st = document.querySelector('.stage');
    if (lg) R.setProperty('--logo-x', Math.round(lg.getBoundingClientRect().left + scrollX) + 'px');
    if (lg && st) R.setProperty('--spec-pl', Math.max(0, Math.round(lg.getBoundingClientRect().left - st.getBoundingClientRect().left)) + 'px');
    // ხელმისაწვდომი სიგანე ფორმის შიგნით (ძირში ფორმა ვიწროვდება ≈76%-მდე)
    // შიგთავსი მწვანე ფორმის შუაში (არაუმეტეს ლოგოს სიმაღლისა), სიგანეები ფორმის კიდემდე
    const stL = st ? st.getBoundingClientRect().left + scrollX : 0, lgX = lg ? lg.getBoundingClientRect().left + scrollX : 40;
    const cw = Math.min(w * 0.66, w - 48), L = Math.round(Math.min(lgX, Math.max(24, (w * 0.8 - cw) / 2)));
    R.setProperty('--spec-pl', (L - stL) + 'px');
    R.setProperty('--spec-vw', Math.max(300, Math.round(w * 0.68 - L)) + 'px');
    R.setProperty('--spec-av', Math.max(300, Math.round(w * 0.76 - L - 12)) + 'px');
    // დაზღვევა: მწვანე ფონი ყოველთვის ფასის/კალათის ღილაკის ქვემოთ ჩადის
    const by = document.querySelector('.specimen .buy') || sp, bot = Math.round(Math.max(sp.getBoundingClientRect().bottom, by.getBoundingClientRect().bottom) + scrollY + 40);
    if (bot > h) R.setProperty('--blob-h', bot + 'px'); };
  addEventListener('resize', fitBlob); setTimeout(fitBlob, 50); setTimeout(fitBlob, 600); addEventListener('load', fitBlob);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitBlob);
  if (window.ResizeObserver) { let rq = 0; new ResizeObserver(() => { cancelAnimationFrame(rq); rq = requestAnimationFrame(fitBlob); }).observe(document.documentElement); }
  { const pk = document.querySelector('.picker'); if (innerWidth >= 1024 && pk && pk.dataset.tab === 'extra') showTab('pkg'); }
})();

/* ჩემი კუპონი: იქონი კალათასთან; შეხებისას პატარა ფანჯარაში ჩანს რა კუპონი გაქვს */
(function () {
  const btn = document.getElementById('cpnBtn'), pop = document.getElementById('cpnPop'); if (!btn || !pop) return;
  document.addEventListener('click', e => { if (!e.target.closest('#vbar')) document.querySelectorAll('#vbar .vb-i.open').forEach(x => x.classList.remove('open')); });
  const pct = c => [c.percent > 0 ? String(c.percent).replace('.', ',') + '%' : '', c.gift ? '🌸' : ''].filter(Boolean).join(' + ');
  function render() {
    const c = window.SK_COUPON;
    if (!c) { pop.innerHTML = `<div class="cp-h">🎟 კუპონი ჯერ არ გაქვს</div><a class="cp-go" href="/catch">დაიჭირე ფასდაკლება →</a>`; return; }
    const m = Math.max(1, Math.round((new Date(c.expires_at) - Date.now()) / 60000));
    pop.innerHTML = `${c.percent > 0 ? `<div class="cp-big">${String(c.percent).replace('.', ',')}%</div>` : ''}${c.gift ? '<div class="cp-gift">' + (c.percent > 0 ? '+ ' : '') + '🎁 საჩუქრის ყუთი<small>კალათაში გახსნი</small></div>' : ''}
      <div class="cp-meta"><span>⏱ ${m} წთ</span><span>₾${c.min_order}-დან</span></div>
      <button type="button" class="cp-go" id="cpUse">კალათაში →</button>`;
    document.getElementById('cpUse').addEventListener('click', () => { pop.hidden = true; document.getElementById('openCart').click(); });
  }
  async function refresh() {
    try {
      const d = await fetch('/api/memory/my-coupons').then(r => r.json());
      const c = (d.coupons || [])[0];
      window.SK_COUPON = c || null;
      const n = c ? ((c.percent > 0 ? 1 : 0) + (c.gift ? 1 : 0)) : 0, cnt = document.getElementById('cpnCnt'); cnt.hidden = !n; cnt.textContent = n;
      if (typeof renderCart === 'function' && !document.getElementById('placeOrder') && !document.getElementById('keepOn')) renderCart(); else if (typeof applyCoupon === 'function' && document.getElementById('sumBox')) applyCoupon();
      if (!pop.hidden) render();
    } catch (e) {}
  }
  btn.addEventListener('click', e => { e.stopPropagation(); render(); pop.hidden = !pop.hidden; });
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('#cpnPop')) pop.hidden = true; });
  refresh(); setInterval(refresh, 60000);
  if (/[?&]coupon=1/.test(location.search)) setTimeout(() => { document.getElementById('openCart').click(); history.replaceState(null, '', location.pathname); }, 600);
  window.refreshCoupon = refresh;
})();
// ფასი/გული/კალათაში პრევიუს ბარათის ქვედა ნაწილშია (.buy-card) — მობილურზეც და დესკტოპზეც
// მობილურზე (<1024) ფასის/კალათის ზოლი body-ში გადაგვაქვს, რომ ქვემოთ მიმაგრდეს ყველაფრის ზემოთ
(() => {
  const buy = document.querySelector('.builder .buy'); if (!buy) return;
  const home = buy.parentElement, next = buy.nextSibling, mq = matchMedia('(max-width:1023px)');
  const place = () => {
    // ფასი/გული/კალათაში პრევიუს ბარათის ქვედა ნაწილშია (grid-area), ქვედა ზოლი აღარ არის
    buy.classList.remove('buy-dock'); buy.classList.add('buy-card'); // ყველა ეკრანზე — პრევიუს ქვეშ
    if (buy.parentElement !== home) home.insertBefore(buy, next);
  };
  place(); mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place);

  // ბოტანიკური დეკორი: ფასი ფოთოლში, 3D გული, ფოთლის „ჯიბე“ (შეფასება / მიწოდება / კონტაქტი)
  const LF = 'M0 0C7-9 21-11 32-5 24 4 9 5 0 0Z'; // ფოთოლი (მარჯვნივ მიმართული, სიგრძე 32)
  const lf = (x, y, r, s, g) => `<path d="${LF}" fill="url(#${g || 'bkLf'})" transform="translate(${x} ${y}) rotate(${r}) scale(${s})"/><path d="M1 0C10-3 20-4 30-5" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1" transform="translate(${x} ${y}) rotate(${r}) scale(${s})"/>`;
  const defs = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>'
    + '<linearGradient id="bkLf" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2E8B3A"/><stop offset=".6" stop-color="#5DBB4A"/><stop offset="1" stop-color="#9BDB6A"/></linearGradient>'
    + '<linearGradient id="bkLf2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#256F30"/><stop offset="1" stop-color="#6CC24F"/></linearGradient>'
    + '<linearGradient id="bkPl" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2A7F36"/><stop offset=".55" stop-color="#4FAE45"/><stop offset="1" stop-color="#8DD35C"/></linearGradient>'
    + '<radialGradient id="bkHt" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#FFF3A6"/><stop offset=".38" stop-color="#FFD43B"/><stop offset=".8" stop-color="#F4AC0C"/><stop offset="1" stop-color="#DB8F00"/></radialGradient>'
    + '<linearGradient id="bkGd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE680"/><stop offset=".5" stop-color="#FFC928"/><stop offset="1" stop-color="#E89A00"/></linearGradient>'
    + '<linearGradient id="bkPd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#43A24E"/><stop offset=".55" stop-color="#2C7E38"/><stop offset="1" stop-color="#1C5E28"/></linearGradient>'
    + '<filter id="bkGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>'
    + '</defs></svg>';
  buy.insertAdjacentHTML('afterbegin', defs);
  const fav = buy.querySelector('.fav-btn');
  if (fav) fav.insertAdjacentHTML('beforeend', '<svg class="fav-3d" viewBox="0 0 60 54" aria-hidden="true">'
    + '<path d="M30 52C12 40 3 30 3 18 3 9 10 3 18 3c5 0 9 2.5 12 6.5C33 5.5 37 3 42 3c8 0 15 6 15 15 0 12-9 22-27 34z" fill="#B97A00" transform="translate(0 2)"/>'
    + '<path d="M30 52C12 40 3 30 3 18 3 9 10 3 18 3c5 0 9 2.5 12 6.5C33 5.5 37 3 42 3c8 0 15 6 15 15 0 12-9 22-27 34z" fill="url(#bkHt)"/>'
    + '<path class="h-in" d="M30 37C22 31.5 17.5 27.5 17.5 22.3c0-3.6 2.6-6.3 5.9-6.3 2.8 0 4.7 1.5 6.6 4 1.9-2.5 3.8-4 6.6-4 3.3 0 5.9 2.7 5.9 6.3C42.5 27.5 38 31.5 30 37z" fill="none" stroke="#6B3F00" stroke-width="2.4" stroke-linejoin="round"/>'
    + '<ellipse cx="16" cy="12" rx="7" ry="3.6" fill="rgba(255,255,255,.6)" transform="rotate(-35 16 12)"/></svg>');
  const ic = {
    feedback: '<path d="M12 2.5l2.9 6 6.5.8-4.8 4.5 1.3 6.5L12 17.1l-5.9 3.2 1.3-6.5-4.8-4.5 6.5-.8z" fill="url(#bkGd)"/>',
    delivery: '<path d="M7 6.5h9v9.5H7z" fill="url(#bkGd)"/><path d="M16 9.5h3.6l3 3.4V16H16z" fill="url(#bkGd)"/><path d="M1 8.5h4.5M2 11.5h3.5M3 14.5h2.5" stroke="#FFC928" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="17.6" r="2" fill="url(#bkGd)" stroke="#1C5E28" stroke-width="1.3"/><circle cx="19" cy="17.6" r="2" fill="url(#bkGd)" stroke="#1C5E28" stroke-width="1.3"/>',
    contact: '<path d="M5 3.5h4l2 5-2.5 1.6a11 11 0 0 0 5.4 5.4L15.5 13l5 2v4a2 2 0 0 1-2 2A16.5 16.5 0 0 1 3 5.5a2 2 0 0 1 2-2z" fill="url(#bkGd)"/>' };
  const lab = { feedback: 'შეფასება / უკუკავშირი', delivery: 'მიწოდება', contact: 'კონტაქტი' };
  const pod = document.createElement('div'); pod.className = 'leaf-pod';
  pod.innerHTML = ''
    + ['feedback', 'delivery', 'contact'].map(k => `<button type="button" class="pod-ic" data-pod="${k}" aria-label="${lab[k]}" title="${lab[k]}"><svg viewBox="0 0 24 24">${ic[k]}</svg></button>`).join('')
    + '<button type="button" class="pod-x" aria-label="დამალვა" title="დამალვა"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button>'
    + '<div class="pod-pop" hidden></div>';
  const mini = document.createElement('button'); mini.type = 'button'; mini.className = 'pod-mini'; mini.setAttribute('aria-label', 'კონტაქტი და მიწოდება');
  mini.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">${lf(4, 34, -45, 1.3)}</svg>`;
  buy.appendChild(pod); buy.appendChild(mini);
  const pop = pod.querySelector('.pod-pop');
  let hidden = false; try { hidden = sessionStorage.getItem('podHidden') === '1'; } catch (e) {}
  const setHidden = h => { hidden = h; buy.classList.toggle('pod-off', h); pop.hidden = true; pod.querySelectorAll('.pod-ic.on').forEach(x => x.classList.remove('on')); try { sessionStorage.setItem('podHidden', h ? '1' : '0'); } catch (e) {} };
  setHidden(hidden);
  const closePop = () => { pop.hidden = true; pod.querySelectorAll('.pod-ic.on').forEach(x => x.classList.remove('on')); };
  pod.addEventListener('click', e => {
    if (e.target.closest('.pod-x')) return setHidden(true);
    const a = e.target.closest('.pod-pop [data-vm]');
    if (a) { const k = a.dataset.vm; closePop();
      if (k === 'chat') { e.preventDefault(); const c = document.getElementById('chatFab'); if (c) c.click(); }
      else if (a.getAttribute('href') === '#') { e.preventDefault(); const x = document.querySelector('.edge [data-info="contact"]'); if (x) x.click(); }
      return; }
    const b = e.target.closest('.pod-ic'); if (!b) return;
    const k = b.dataset.pod;
    if (k === 'feedback') { closePop(); const x = document.querySelector('.edge [data-info="feedback"]'); if (x) x.click(); return; }
    if (b.classList.contains('on')) return closePop();
    closePop(); b.classList.add('on');
    const src = document.querySelector(k === 'delivery' ? '.qf .qf-txt' : '.qf .qf-vm');
    pop.className = 'pod-pop ' + (k === 'delivery' ? 'pp-txt' : 'pp-vm');
    pop.innerHTML = src ? src.innerHTML : ''; pop.hidden = false;
  });
  mini.addEventListener('click', () => setHidden(false));
  document.addEventListener('click', e => { if (!pop.hidden && !pod.contains(e.target)) closePop(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
})();

// ქარდის გადატანა პრივიუში: დაჭერა = არჩევა, დაჭერა და გაწევა = ქარდი თითს მიჰყვება, ჩაგდება = არჩევა
(() => {
  const MOVE = 6;
  let st = null, muteClick = 0;
  const viewer = () => document.getElementById('viewer');
  const over = (x, y) => { const v = viewer(); if (!v) return false; const r = v.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const place = (x, y) => { st.ghost.style.left = (x - st.ox) + 'px'; st.ghost.style.top = (y - st.oy) + 'px'; const v = viewer(); if (v) v.classList.toggle('drop-hot', over(x, y)); };
  const start = () => {
    if (!st || st.active) return;
    const c = st.card, r = c.getBoundingClientRect(), g = c.cloneNode(true);
    g.classList.remove('sel'); g.classList.add('drag-ghost'); g.removeAttribute('id');
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    st.ox = st.x0 - (r.left + r.width / 2); st.oy = st.y0 - (r.top + r.height / 2);
    st.home = [r.left + r.width / 2, r.top + r.height / 2];
    document.body.appendChild(g); st.ghost = g; st.active = true;
    c.classList.add('drag-src'); document.documentElement.classList.add('dragging-card');
    place(st.x, st.y);
    requestAnimationFrame(() => g.classList.add('lift'));
    try { navigator.vibrate && navigator.vibrate(10); } catch (e) {}
  };
  const end = cancel => {
    if (!st) return; clearTimeout(st.timer);
    const s = st; st = null;
    if (!s.active) return;
    const v = viewer(); if (v) v.classList.remove('drop-hot');
    const g = s.ghost, c = s.card, hit = !cancel && over(s.x, s.y);
    document.documentElement.classList.remove('dragging-card');
    c.classList.remove('drag-src');
    if (hit) { g.classList.add('drop'); c.click(); }
    else { g.classList.remove('lift'); g.classList.add('back'); g.style.left = s.home[0] + 'px'; g.style.top = s.home[1] + 'px'; }
    if (s.moved || s.mouse) muteClick = Date.now() + 350;
    setTimeout(() => g.remove(), 260);
  };
  document.addEventListener('pointerdown', e => {
    if (e.button > 0 || st) return;
    const c = e.target.closest('.pick-grid .opt:not(.soldout)'); if (!c) return;
    st = { card: c, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', active: false };
  });
  document.addEventListener('pointermove', e => {
    if (!st) return;
    st.x = e.clientX; st.y = e.clientY;
    if (!st.active) {
      if (Math.hypot(st.x - st.x0, st.y - st.y0) > MOVE) { start(); st.moved = true; place(st.x, st.y); }
      return;
    }
    if (Math.hypot(st.x - st.x0, st.y - st.y0) > MOVE) st.moved = true;
    place(st.x, st.y); e.preventDefault();
  });
  document.addEventListener('touchmove', e => { if (st && st.active) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerup', () => end(false));
  document.addEventListener('pointercancel', () => end(true));
  document.addEventListener('contextmenu', e => { if (st || e.target.closest('.pick-grid .opt')) e.preventDefault(); });
  document.addEventListener('click', e => { if (Date.now() < muteClick && e.isTrusted && e.target.closest('.pick-grid .opt')) { e.stopPropagation(); e.preventDefault(); } }, true);
})();

// არჩევის პანელის ჩანართები: თუ წარწერა ჩანართს არ ეტევა (მომხმარებლის შრიფტი/ზომა განსხვავდება),
// ჯერ ხატულები იმალება, მერე შრიფტი პატარავდება — ტექსტი ჩარჩოდან არასდროს გადის
(() => {
  const bar = document.querySelector('.picker .tabs'); if (!bar) return;
  const tabs = () => [...bar.querySelectorAll('.tab')].filter(t => t.offsetParent);
  const over = () => tabs().some(t => {
    const cs = getComputedStyle(t), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const kids = [...t.children].filter(k => getComputedStyle(k).display !== 'none' && getComputedStyle(k).position !== 'absolute');
    const gap = parseFloat(cs.columnGap) || 0;
    const w = kids.reduce((a, k) => a + (k.tagName === 'SPAN' ? k.scrollWidth : k.getBoundingClientRect().width), 0) + gap * Math.max(0, kids.length - 1);
    return w + pad > t.clientWidth + 0.5 || t.scrollWidth > t.clientWidth + 0.5;
  });
  let busy = false;
  const fit = () => {
    if (busy) return; busy = true;
    bar.classList.remove('tabs-noic'); tabs().forEach(t => t.style.removeProperty('font-size'));
    if (over()) {
      bar.classList.add('tabs-noic');
      let fs = parseFloat(getComputedStyle(tabs()[0] || bar).fontSize) || 14;
      while (over() && fs > 10) { fs -= 0.5; tabs().forEach(t => t.style.setProperty('font-size', fs + 'px', 'important')); }
    }
    requestAnimationFrame(() => { busy = false; });
  };
  let tm; const later = () => { clearTimeout(tm); tm = setTimeout(fit, 60); };
  fit(); addEventListener('load', fit); addEventListener('resize', later);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  if (window.ResizeObserver) new ResizeObserver(later).observe(bar);
  new MutationObserver(later).observe(bar, { subtree: true, characterData: true, childList: true });
})();

/* ტელეფონი: ფასის ზოლი — გრძელი ფასიც (მაგ. ₾174.50) სრულად ჩანდეს და „კალათაში“ ღილაკში წარწერაც დაეტიოს */
(function () {
  const buy = document.querySelector('.buy'), total = document.getElementById('total');
  if (!buy || !total) return;
  const add = buy.querySelector('.add-btn');
  if (!add) return;
  const over = () => {
    const ar = add.getBoundingClientRect();
    return [...add.childNodes].some(n => {
      if (n.nodeType === 1 && getComputedStyle(n).display === 'none') return false;
      const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect();
      return r.width && (r.left < ar.left + 3 || r.right > ar.right - 3);
    });
  };
  let busy = false;
  const fit = () => {
    if (busy) return; busy = true;
    buy.classList.remove('buy-tight', 'buy-xtight'); total.style.removeProperty('font-size');
    if (innerWidth < 1024 && over()) {
      buy.classList.add('buy-tight');
      let fs = parseFloat(getComputedStyle(total).fontSize);
      while (over() && fs > 15) { fs -= 1; total.style.setProperty('font-size', fs + 'px', 'important'); }
      if (over()) buy.classList.add('buy-xtight');
    }
    busy = false;
  };
  addEventListener('resize', fit);
  new MutationObserver(fit).observe(total, { childList: true, characterData: true, subtree: true });
  const old = document.getElementById('oldTotal'); if (old) new MutationObserver(fit).observe(old, { attributes: true, childList: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  addEventListener('load', fit); fit();
  if (window.ResizeObserver) { let lw = 0; new ResizeObserver(() => { const w = add.offsetWidth; if (w !== lw) { lw = w; requestAnimationFrame(fit); } }).observe(buy); }
})();
