/* კურიერის პანელი: მხოლოდ საკუთარი მიწოდებები (სერვერი ამოწმებს courier_id-ს ყოველ მოთხოვნაზე). */
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REASONS = ['არავინ იყო მისამართზე', 'ტელეფონს არ პასუხობს', 'მისამართი ვერ ვიპოვე', 'კლიენტმა უარი თქვა', 'შეკვეთა დაზიანდა'];
  const S = { me: null, date: null, today: null, rows: [], timer: null, failId: null, busy: false };
  let tt;
  const toast = m => { const t = $('crToast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2600); };
  async function api(url, opts = {}) {
    const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error(d.error || 'auth'); }
    if (!r.ok) throw new Error(d.error || 'შეცდომა');
    return d;
  }
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  function showLogin() { clearInterval(S.timer); $('crApp').hidden = true; $('crLogin').hidden = false; $('crOut').hidden = true; $('crWho').textContent = ''; }
  async function boot() {
    try { S.me = await api('/api/courier/me'); } catch (e) { return showLogin(); }
    S.today = S.me.today; S.date = S.date || S.today;
    $('crLogin').hidden = true; $('crApp').hidden = false; $('crOut').hidden = false;
    $('crWho').innerHTML = `<b>${esc(S.me.name)}</b><small>კურიერი</small>`;
    renderDays(); load();
    clearInterval(S.timer); S.timer = setInterval(() => document.visibilityState === 'visible' && !S.busy && load(true), 45000);
  }
  $('crGo').onclick = async () => {
    $('crErr').hidden = true;
    try { await api('/api/courier/login', { method: 'POST', body: JSON.stringify({ phone: $('crPhone').value, password: $('crPass').value }) }); $('crPass').value = ''; boot(); }
    catch (e) { $('crErr').textContent = e.message; $('crErr').hidden = false; }
  };
  $('crPass').addEventListener('keydown', e => { if (e.key === 'Enter') $('crGo').click(); });
  $('crOut').onclick = async () => { await api('/api/courier/logout', { method: 'POST' }).catch(() => {}); showLogin(); };

  function renderDays() {
    const D = [[S.today, 'დღეს'], [addDays(S.today, 1), 'ხვალ']];
    $('crDays').innerHTML = D.map(([d, t]) => `<button data-d="${d}" class="${d === S.date ? 'on' : ''}">${t} <small>${d.slice(5).replace('-', '.')}</small></button>`).join('');
    $('crDays').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; S.date = b.dataset.d; renderDays(); load(); };
  }
  async function load(quiet) {
    try { const d = await api('/api/courier/deliveries?date=' + S.date); S.rows = d.rows; render(); }
    catch (e) { if (!quiet && e.message !== 'auth') toast(e.message); }
  }
  function render() {
    const open = S.rows.filter(r => r.status === 'assigned' || r.status === 'out'), done = S.rows.filter(r => r.status === 'delivered' || r.status === 'failed');
    const ok = done.filter(r => r.status === 'delivered').length, n = S.rows.length;
    $('crProg').innerHTML = n ? `<div class="cr-bar"><i style="width:${Math.round(done.length / n * 100)}%"></i></div><span>${ok} ჩაბარდა${done.length - ok ? ` · ${done.length - ok} ვერ` : ''} · ${open.length} დარჩა</span>` : '';
    if (!n) { $('crList').innerHTML = `<div class="cr-empty">ამ დღეს მიწოდება არ გაქვს მიბმული.</div>`; return; }
    const card = (r, i) => {
      const live = r.status === 'assigned' || r.status === 'out';
      const extra = [r.entrance && 'სადარბაზო ' + esc(r.entrance), r.floor && 'სართული ' + esc(r.floor), r.apartment && 'ბინა ' + esc(r.apartment)].filter(Boolean).join(' · ');
      return `<article class="cr-card st-${r.status}${i === 0 && live ? ' next' : ''}">
        <div class="cr-ch"><span class="cr-seq">${r.seq || '•'}</span><div class="cr-time">${r.eta ? `<b>~${r.eta}</b>` : ''}<small>${r.slot === 'any' ? 'ნებისმიერ დროს' : esc((r.slot || '').replace('-', '–'))}</small></div>
          <span class="cr-st">${{ assigned: 'მიბმული', out: 'გზაში', delivered: '✓ ჩაბარდა', failed: '✕ ვერ ჩაბარდა' }[r.status]}</span></div>
        <div class="cr-name">${esc(r.customer_name)} <small>${esc(r.code)}</small></div>
        <div class="cr-addr">${esc(r.formatted || '')}${extra ? `<b>${extra}</b>` : ''}</div>
        ${live && r.instructions ? `<div class="cr-note">📝 ${esc(r.instructions)}</div>` : ''}
        <div class="cr-items">${esc(r.items)} · <b>₾${r.total}</b></div>
        ${r.status === 'failed' && r.fail_reason ? `<div class="cr-note cr-fail">${esc(r.fail_reason)}</div>` : ''}
        ${live ? `<div class="cr-acts">
          ${r.lat != null ? `<a class="cr-btn" href="https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}" target="_blank" rel="noopener" data-nav="${r.id}">🧭 ნავიგაცია</a>` : ''}
          ${r.phone ? `<a class="cr-btn" href="tel:${esc(r.phone)}">📞 დარეკვა</a>` : ''}
          ${r.status === 'assigned' ? `<button class="cr-btn" data-out="${r.id}">🛵 გზაში ვარ</button>` : ''}
          <button class="cr-btn cr-ok" data-ok="${r.id}">✓ ჩაბარდა</button><button class="cr-btn cr-bad" data-fail="${r.id}">✕ ვერ ჩაბარდა</button></div>` : ''}
      </article>`;
    };
    $('crList').innerHTML = open.map(card).join('') + (done.length ? `<h4 class="cr-dh">დასრულებული (${done.length})</h4>` + done.map(card).join('') : '');
  }
  async function setStatus(id, status, note) {
    S.busy = true;
    try { await api(`/api/courier/deliveries/${id}/status`, { method: 'POST', body: JSON.stringify({ status, note }) });
      toast(status === 'delivered' ? 'ჩაბარდა ✓' : status === 'failed' ? 'დაფიქსირდა' : 'გზაში ხარ ✓'); await load(); }
    catch (e) { toast(e.message); } finally { S.busy = false; }
  }
  $('crList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.out) setStatus(+b.dataset.out, 'out');
    if (b.dataset.ok && confirm('დაადასტურე: შეკვეთა ჩაბარდა?')) { b.disabled = true; setStatus(+b.dataset.ok, 'delivered'); }
    if (b.dataset.fail) openFail(+b.dataset.fail);
  });
  function openFail(id) {
    S.failId = id; $('crReason').value = '';
    $('crReasons').innerHTML = REASONS.map(r => `<button type="button" class="cr-chip">${esc(r)}</button>`).join('');
    $('crSheet').hidden = false;
  }
  $('crReasons').addEventListener('click', e => { const b = e.target.closest('.cr-chip'); if (!b) return; $('crReasons').querySelectorAll('.cr-chip').forEach(x => x.classList.toggle('on', x === b)); });
  $('crSheetX').onclick = () => { $('crSheet').hidden = true; };
  $('crSheetOk').onclick = () => {
    const chip = $('crReasons').querySelector('.cr-chip.on'), txt = $('crReason').value.trim();
    const note = [chip && chip.textContent, txt].filter(Boolean).join(' — ');
    if (!note) return toast('აირჩიე ან ჩაწერე მიზეზი');
    $('crSheet').hidden = true; setStatus(S.failId, 'failed', note);
  };
  boot();
})();
