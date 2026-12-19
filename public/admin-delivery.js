/* ადმინი → „მიწოდება“: შეკვეთების სია + რუკა, დაჯგუფება, კურიერები, მარშრუტის ოპტიმიზაცია (ადმინის დადასტურებით), პარამეტრები.
   იყენებს admin.js-ის $, esc, toast, api ფუნქციებს. რუკა: Google Maps (თუ GOOGLE_MAPS_BROWSER_KEY არის) ან სქემატური SVG ხედი იგივე კოორდინატებით. */
(() => {
  const ST = { pending: ['მიუბმელი', '#E59A13'], assigned: ['მიბმული', '#2F6FDB'], out: ['გზაშია', '#7C4DDB'], delivered: ['ჩაბარდა', '#1E9E62'], failed: ['ვერ ჩაბარდა', '#D93D43'], cancelled: ['გაუქმდა', '#8C9399'] };
  const VEH = { foot: '🚶 ფეხით', bike: '🚲 ველოსიპედი', moto: '🛵 მოტო', car: '🚗 მანქანა' };
  const CC = ['#2F6FDB', '#D9480F', '#0F9D8A', '#9C36B5', '#C2255C', '#5C940D', '#1971C2', '#E67700'];
  const S = { date: null, rows: [], areas: [], couriers: [], cfg: null, sel: new Set(), f: { status: '', courier: '', area: '' }, by: 'area', groups: [], routes: [],
    view: 'list', prop: null, plan: null, dirty: false, detail: null, map: null, timer: null };
  const colorOf = id => CC[(S.couriers.findIndex(c => c.id === id) + CC.length) % CC.length];
  const fmtKm = m => (m / 1000).toFixed(1) + ' კმ', fmtMin = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} სთ ${m % 60} წთ` : `${m} წთ`; };
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const pill = st => `<span class="dl-pill" style="--c:${ST[st][1]}">${ST[st][0]}</span>`;
  const host = () => $('panel-delivery');

  /* ================= ჩარჩო ================= */
  function frame() {
    host().innerHTML = `
      <div class="bar dl-bar">
        <h2>მიწოდება</h2>
        <div class="dl-sub" role="tablist">
          <button data-v="list" class="on">შეკვეთები და რუკა</button><button data-v="couriers">კურიერები</button><button data-v="settings">პარამეტრები</button>
        </div>
        <div class="dl-gs" id="dlGs"></div>
      </div>
      <div id="dlBody"></div>`;
    host().querySelector('.dl-sub').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.view = b.dataset.v; host().querySelectorAll('.dl-sub button').forEach(x => x.classList.toggle('on', x === b)); render(); });
  }
  function gstatus() {
    const g = (S.cfg && S.cfg.google) || {};
    const item = (on, t) => `<span class="${on ? 'on' : ''}" title="${on ? 'ჩართულია' : 'არ არის კონფიგურირებული'}">${on ? '●' : '○'} ${t}</span>`;
    $('dlGs').innerHTML = item(g.maps, 'რუკა') + item(g.routes, 'Routes') + item(g.optimization, 'Route Optimization');
  }
  function render() {
    clearInterval(S.timer); S.timer = null;
    if (S.view === 'couriers') return renderCouriers();
    if (S.view === 'settings') return renderSettings();
    renderMain();
    S.timer = setInterval(() => { if (host().classList.contains('on') && S.view === 'list' && !S.prop && document.visibilityState === 'visible') load(true); }, 30000);
  }

  /* ================= მონაცემები ================= */
  async function loadCfg() { S.cfg = await api('/api/admin/delivery/config'); if (!S.date) S.date = S.cfg.today; gstatus(); }
  async function load(quiet) {
    const q = new URLSearchParams({ date: S.date }); if (S.f.status) q.set('status', S.f.status); if (S.f.courier) q.set('courier', S.f.courier); if (S.f.area) q.set('area', S.f.area);
    try {
      const [d, cs, rs, gs] = await Promise.all([api('/api/admin/deliveries?' + q), api('/api/admin/couriers?date=' + S.date), api('/api/admin/routes?date=' + S.date),
        api(`/api/admin/delivery/groups?date=${S.date}&by=${S.by}`)]);
      S.rows = d.rows; S.areas = d.areas; S.couriers = cs; S.routes = rs; S.groups = gs;
      const ids = new Set(S.rows.map(r => r.id)); [...S.sel].forEach(id => ids.has(id) || S.sel.delete(id));
      if (S.view === 'list') { renderList(); renderGroups(); renderActions(); drawMap(); if (S.detail) showDetail(S.detail, true); }
    } catch (e) { if (!quiet && e.message !== 'auth') toast(e.message); }
  }

  /* ================= მთავარი ხედი ================= */
  function renderMain() {
    $('dlBody').innerHTML = `
      <div class="dl-filters">
        <div class="dl-date"><button class="btn-sm" data-dd="-1" aria-label="წინა დღე">‹</button><input type="date" id="dlDate" value="${S.date}"><button class="btn-sm" data-dd="1" aria-label="შემდეგი დღე">›</button>
          <button class="btn-sm" data-dd="0">დღეს</button></div>
        <select id="dlFs"><option value="">ყველა სტატუსი</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${S.f.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
        <select id="dlFc"></select>
        <select id="dlFa"></select>
        <button class="btn-sm" id="dlReload">განახლება</button>
      </div>
      <div class="dl-groups"><span class="dl-lbl">დაჯგუფება:</span>
        <div class="dl-seg">${[['area', 'უბანი'], ['proximity', 'სიახლოვე'], ['slot', 'დრო']].map(([k, t]) => `<button data-by="${k}" class="${S.by === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="dl-chips" id="dlGroups"></div></div>
      <div class="dl-main">
        <div class="dl-left"><div id="dlActions"></div><div id="dlList"></div><div id="dlOpt" hidden></div></div>
        <div class="dl-right"><div class="dl-map" id="dlMap"></div><div class="dl-legend">${['pending', 'assigned', 'out', 'delivered', 'failed'].map(k => `<span><i style="background:${ST[k][1]}"></i>${ST[k][0]}</span>`).join('')}</div>
          <div class="dl-detail" id="dlDetail" hidden></div></div>
      </div>`;
    const b = $('dlBody');
    b.querySelector('.dl-date').addEventListener('click', e => { const x = e.target.closest('[data-dd]'); if (!x) return; S.date = x.dataset.dd === '0' ? S.cfg.today : addDays(S.date, +x.dataset.dd); $('dlDate').value = S.date; S.sel.clear(); closeProp(); load(); });
    $('dlDate').addEventListener('change', e => { if (e.target.value) { S.date = e.target.value; S.sel.clear(); closeProp(); load(); } });
    $('dlFs').addEventListener('change', e => { S.f.status = e.target.value; load(); });
    $('dlFc').addEventListener('change', e => { S.f.courier = e.target.value; load(); });
    $('dlFa').addEventListener('change', e => { S.f.area = e.target.value; load(); });
    $('dlReload').addEventListener('click', () => load());
    b.querySelector('.dl-seg').addEventListener('click', e => { const x = e.target.closest('[data-by]'); if (!x) return; S.by = x.dataset.by; b.querySelectorAll('.dl-seg button').forEach(y => y.classList.toggle('on', y === x)); load(); });
    S.map = null; initMap();
    load();
  }
  function renderFilters() {
    $('dlFc').innerHTML = `<option value="">ყველა კურიერი</option><option value="none" ${S.f.courier === 'none' ? 'selected' : ''}>— მიუბმელი</option>` +
      S.couriers.map(c => `<option value="${c.id}" ${String(c.id) === S.f.courier ? 'selected' : ''}>${esc(c.name)}${c.active ? '' : ' (არააქტ.)'}</option>`).join('');
    $('dlFa').innerHTML = `<option value="">ყველა უბანი</option>` + S.areas.map(a => `<option ${a.area === S.f.area ? 'selected' : ''}>${esc(a.area)}</option>`).join('');
  }
  function renderGroups() {
    $('dlGroups').innerHTML = S.groups.length ? S.groups.map((g, i) => `<button class="dl-chip" data-g="${i}" title="მონიშნე ჯგუფი">${esc(g.label)} <b>${g.count}</b></button>`).join('')
      : '<span class="dl-muted">მიუბმელი მიწოდებები ამ დღეს არ არის</span>';
    $('dlGroups').onclick = e => { const x = e.target.closest('[data-g]'); if (!x) return; const g = S.groups[+x.dataset.g]; const all = g.ids.every(id => S.sel.has(id));
      g.ids.forEach(id => all ? S.sel.delete(id) : S.sel.add(id)); renderList(); renderActions(); drawMap(); };
  }
  function renderList() {
    renderFilters();
    const rows = S.rows;
    if (!rows.length) { $('dlList').innerHTML = `<div class="dl-empty">ამ დღეს მიწოდება არ არის${S.f.status || S.f.courier || S.f.area ? ' (ფილტრით)' : ''}.</div>`; return; }
    const allOn = rows.every(r => S.sel.has(r.id));
    $('dlList').innerHTML = `<div class="dl-tw"><table class="dl-t"><thead><tr><th><input type="checkbox" id="dlAll" ${allOn ? 'checked' : ''} aria-label="ყველას მონიშვნა"></th><th>№ · შეკვეთის დრო</th><th>მომხმარებელი · ტელეფონი</th><th>მისამართი</th>
      <th>მიწოდება · დრო</th><th>სტატუსი</th><th>კურიერი</th></tr></thead><tbody>` +
      rows.map(r => `<tr data-id="${r.id}" class="${S.sel.has(r.id) ? 'sel' : ''}${S.detail === r.id ? ' cur' : ''}">
        <td><input type="checkbox" data-sel="${r.id}" ${S.sel.has(r.id) ? 'checked' : ''}></td>
        <td class="dl-code">${esc(r.order_code || '#' + r.order_id)}<small>${esc((r.order_created || '').slice(5, 16))}</small></td>
        <td><b>${esc(r.customer_name)}</b><small>${esc(r.phone)}</small></td>
        <td class="dl-addr">${esc(r.full_address || '—')}${r.area ? ` <span class="dl-area">${esc(r.area)}</span>` : ''}${r.lat == null ? ' <span class="dl-warn" title="კოორდინატები აკლია">⚠ რუკაზე არ არის</span>' : ''}</td>
        <td class="dl-nw">${esc((r.delivery_date || '').slice(5))}<small>${r.slot === 'any' ? 'ნებისმიერ დროს' : esc((r.slot || '').replace('-', '–'))}</small></td>
        <td>${pill(r.status)}</td>
        <td class="dl-nw">${r.courier_name ? `<span class="dl-cdot" style="--c:${colorOf(r.courier_id)}"></span>${esc(r.courier_name)}${r.seq ? ` <b>#${r.seq}</b>` : ''}${r.eta ? ` <span class="dl-muted">~${r.eta}</span>` : ''}` : '<span class="dl-muted">—</span>'}</td></tr>`).join('') + '</tbody></table></div>';
    $('dlAll').onchange = e => { rows.forEach(r => e.target.checked ? S.sel.add(r.id) : S.sel.delete(r.id)); renderList(); renderActions(); drawMap(); };
    $('dlList').querySelector('tbody').onclick = e => {
      const cb = e.target.closest('[data-sel]');
      if (cb) { const id = +cb.dataset.sel; cb.checked ? S.sel.add(id) : S.sel.delete(id); cb.closest('tr').classList.toggle('sel', cb.checked); renderActions(); drawMap(); return; }
      const tr = e.target.closest('tr[data-id]'); if (tr) showDetail(+tr.dataset.id);
    };
  }
  function renderActions() {
    const n = S.sel.size, el = $('dlActions');
    if (!n) { el.innerHTML = `<div class="dl-hint">მონიშნე მიწოდებები სიაში, რუკაზე (Ctrl/Shift + დაწკაპება) ან ჯგუფის ღილაკით — შემდეგ მიაბი კურიერს ან გამოთვალე მარშრუტი.</div>`; return; }
    const act = S.couriers.filter(c => c.active);
    el.innerHTML = `<div class="dl-actbar"><b>${n} მონიშნული</b>
      <select id="dlAsg"><option value="">— აირჩიე კურიერი —</option>${act.map(c => `<option value="${c.id}">${esc(c.name)} · ${VEH[c.vehicle] || ''}</option>`).join('')}</select>
      <button class="btn-sm" id="dlAsgBtn">მიბმა</button><button class="btn-sm" id="dlUnasg">მოხსნა</button>
      <button class="btn-sm solid" id="dlOptBtn">⚡ მარშრუტის ოპტიმიზაცია</button><button class="dl-x" id="dlClr" title="მონიშვნის მოხსნა">✕</button></div>`;
    $('dlClr').onclick = () => { S.sel.clear(); renderList(); renderActions(); drawMap(); };
    $('dlAsgBtn').onclick = async () => { const cid = $('dlAsg').value; if (!cid) return toast('აირჩიე კურიერი'); await assign(cid); };
    $('dlUnasg').onclick = () => assign(null);
    $('dlOptBtn').onclick = openOpt;
  }
  async function assign(cid) {
    try { const r = await api('/api/admin/deliveries/assign', { method: 'POST', body: JSON.stringify({ ids: [...S.sel], courierId: cid ? +cid : null }) });
      toast(r.errors && r.errors.length ? 'ნაწილი ვერ შეიცვალა: ' + r.errors[0] : (cid ? 'მიება ✓' : 'მოიხსნა ✓')); S.sel.clear(); load(); } catch (e) { toast(e.message); }
  }

  /* ================= დეტალები ================= */
  async function showDetail(id, quiet) {
    S.detail = id; const box = $('dlDetail'); if (!box) return;
    let d; try { d = await api('/api/admin/deliveries/' + id); } catch (e) { if (!quiet) toast(e.message); return; }
    box.hidden = false;
    const can = { pending: ['cancelled'], assigned: ['pending', 'out', 'delivered', 'failed', 'cancelled'], out: ['delivered', 'failed', 'pending', 'cancelled'], failed: ['pending', 'cancelled'], cancelled: ['pending'], delivered: [] }[d.status];
    box.innerHTML = `<div class="dl-dh"><b>${esc(d.order_code)}</b> ${pill(d.status)}<button class="dl-x" id="dlDx" title="დახურვა">✕</button></div>
      <div class="dl-dg">
        <span>მომხმარებელი</span><b>${esc(d.customer_name)}</b>
        <span>ტელეფონი</span><b><a href="tel:${esc(d.phone)}">${esc(d.phone)}</a></b>
        <span>მისამართი</span><b>${esc(d.full_address || '—')}</b>
        ${d.instructions ? `<span>შენიშვნა</span><b>${esc(d.instructions)}</b>` : ''}
        <span>შეკვეთა</span><b>${esc(d.items)} · ₾${d.total}</b>
        <span>მიწოდება</span><b>${esc(d.delivery_date)} · ${d.slot === 'any' ? 'ნებისმიერ დროს' : esc(d.slot.replace('-', '–'))}</b>
        ${d.courier_name ? `<span>კურიერი</span><b>${esc(d.courier_name)}${d.seq ? ` · #${d.seq}` : ''}${d.eta ? ` · ~${d.eta}` : ''}</b>` : ''}
        ${d.fail_reason ? `<span>მიზეზი</span><b class="dl-bad">${esc(d.fail_reason)}</b>` : ''}
      </div>
      <div class="dl-dact">
        ${d.lat != null ? `<a class="btn-sm" target="_blank" rel="noopener" href="${GMaps.navUrl(d.lat, d.lng)}">Google Maps ↗</a>` : `<button class="btn-sm" id="dlGeo">📍 კოორდინატების დადგენა</button>`}
        ${can.map(s => `<button class="btn-sm" data-st="${s}">${{ pending: '↩ მიუბმელად', out: 'გზაშია', delivered: '✓ ჩაბარდა', failed: '✕ ვერ ჩაბარდა', cancelled: 'გაუქმება' }[s]}</button>`).join('')}
        ${d.status !== 'delivered' ? `<button class="btn-sm" id="dlEditW">თარიღი / დრო</button>` : ''}
      </div>
      <div id="dlEditBox"></div>
      <details class="dl-hist"><summary>ისტორია (${d.events.length})</summary>${d.events.map(ev => `<div><span>${esc(ev.at.slice(5, 16).replace('T', ' '))}</span> ${ev.from_status && ev.from_status !== ev.to_status ? `${ST[ev.from_status] ? ST[ev.from_status][0] : ''} → ` : ''}<b>${ST[ev.to_status] ? ST[ev.to_status][0] : ''}</b> <i>${esc(ev.actor)}</i>${ev.note ? ' — ' + esc(ev.note) : ''}</div>`).join('')}</details>`;
    $('dlDx').onclick = () => { box.hidden = true; S.detail = null; renderList(); };
    box.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
      const st = b.dataset.st; let note = '';
      if (st === 'failed') { note = prompt('ვერ ჩაბარების მიზეზი:') || ''; if (!note.trim()) return; }
      if (st === 'delivered' && !confirm('მონიშნო ჩაბარებულად? ეს საბოლოოა — შეკვეთა გადავა „დასრულდა“ სტატუსზე და მარაგი ჩამოიწერება.')) return;
      if (st === 'cancelled' && !confirm('გავაუქმო მიწოდება?')) return;
      try { await api(`/api/admin/deliveries/${id}/status`, { method: 'POST', body: JSON.stringify({ status: st, note }) }); toast('შეიცვალა ✓'); load(); } catch (e) { toast(e.message); }
    });
    if ($('dlGeo')) $('dlGeo').onclick = async () => { try { const g = await api(`/api/admin/deliveries/${id}/geocode`, { method: 'POST', body: '{}' }); toast('დადგინდა: ' + g.formatted); load(); } catch (e) { toast(e.message); } };
    if ($('dlEditW')) $('dlEditW').onclick = () => {
      const sl = (S.cfg.slots || []);
      $('dlEditBox').innerHTML = `<div class="dl-edit"><input type="date" id="dlEd" value="${d.delivery_date}"><select id="dlEs"><option value="any">ნებისმიერ დროს</option>${sl.map(s => `<option ${s === d.slot ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn-sm solid" id="dlEsv">შენახვა</button></div>`;
      $('dlEsv').onclick = async () => { try { await api('/api/admin/deliveries/' + id, { method: 'PUT', body: JSON.stringify({ date: $('dlEd').value, slot: $('dlEs').value }) }); toast('შენახულია ✓'); load(); } catch (e) { toast(e.message); } };
    };
    if (!quiet && S.map) S.map.focus(id);
  }

  /* ================= რუკა ================= */
  async function initMap() {
    const el = $('dlMap'); if (!el) return;
    try { const g = await GMaps.load(); S.map = gMap(el, g); }
    catch (e) { S.map = svgMap(el, e.code === 'no_key' ? 'სქემატური ხედი — Google რუკის გასაღები (GOOGLE_MAPS_BROWSER_KEY) ჯერ არ არის დამატებული' : 'Google რუკა ვერ ჩაიტვირთა — ნაჩვენებია სქემატური ხედი'); }
    drawMap();
  }
  function mapData() {
    const pts = S.rows.filter(r => r.lat != null).map(r => ({ id: r.id, lat: r.lat, lng: r.lng, color: ST[r.status][1], sel: S.sel.has(r.id), label: r.seq || '', title: `${r.order_code} · ${r.customer_name} · ${ST[r.status][0]}` }));
    const lines = [];
    const depot = S.cfg && S.cfg.depot;
    if (S.prop) {
      const byId = new Map(S.rows.map(r => [r.id, r]));
      for (const r of S.prop.routes) { const c = S.couriers.find(x => x.id === r.courierId);
        lines.push({ color: colorOf(r.courierId), dashed: true, path: [r.start || depot, ...r.stops.map(s => ({ lat: s.lat, lng: s.lng }))], poly: r.polyline });
        r.stops.forEach((s, i) => { const p = pts.find(x => x.id === s.deliveryId); if (p) { p.label = i + 1; p.ring = colorOf(r.courierId); } }); }
    } else {
      for (const r of S.routes) { const live = r.stops.filter(s => ['assigned', 'out', 'delivered', 'failed'].includes(s.status)); if (!live.length) continue;
        lines.push({ color: colorOf(r.courier_id), path: [r.start_lat != null ? { lat: r.start_lat, lng: r.start_lng } : depot, ...live.map(s => ({ lat: s.lat, lng: s.lng }))], poly: r.polyline }); }
    }
    return { pts, lines, depot };
  }
  function drawMap() { if (S.map) S.map.draw(mapData()); }
  function onPick(id, multi) {
    if (multi) { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); renderList(); renderActions(); drawMap(); }
    else { showDetail(id, true); renderList(); }
  }
  function gMap(el, g) {
    const map = new g.Map(el, { center: S.cfg.depot, zoom: 12, mapId: (S.cfg.mapId || 'DEMO_MAP_ID'), streetViewControl: false, mapTypeControl: false, fullscreenControl: true, clickableIcons: false });
    let marks = [], polys = [], fitted = false;
    return {
      draw({ pts, lines, depot }) {
        marks.forEach(m => m.map = null); polys.forEach(p => p.setMap(null)); marks = []; polys = [];
        const bounds = new g.LatLngBounds();
        const dep = document.createElement('div'); dep.className = 'dl-mk dl-dep'; dep.textContent = '🏠';
        marks.push(new g.marker.AdvancedMarkerElement({ map, position: depot, content: dep, title: 'საწყობი' })); bounds.extend(depot);
        for (const p of pts) {
          const d = document.createElement('div'); d.className = 'dl-mk' + (p.sel ? ' sel' : ''); d.style.setProperty('--c', p.color); if (p.ring) d.style.setProperty('--r', p.ring); d.textContent = p.label;
          const m = new g.marker.AdvancedMarkerElement({ map, position: p, content: d, title: p.title, gmpClickable: true });
          m.addListener('gmp-click', e => onPick(p.id, !!(e.domEvent && (e.domEvent.ctrlKey || e.domEvent.shiftKey || e.domEvent.metaKey)))); marks.push(m); bounds.extend(p);
        }
        for (const l of lines) {
          const path = l.poly && g.geometry ? g.geometry.encoding.decodePath(l.poly) : l.path;
          polys.push(new g.Polyline({ map, path, strokeColor: l.color, strokeOpacity: l.dashed ? 0 : .85, strokeWeight: 4,
            icons: l.dashed ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3 }, offset: '0', repeat: '14px' }] : [] }));
        }
        if (!fitted && pts.length) { map.fitBounds(bounds, 40); fitted = true; }
      },
      focus(id) { const r = S.rows.find(x => x.id === id); if (r && r.lat != null) { map.panTo(r); if (map.getZoom() < 14) map.setZoom(15); } }
    };
  }
  function svgMap(el, note) {
    el.innerHTML = `<svg class="dl-svg" preserveAspectRatio="xMidYMid meet"></svg><div class="dl-mnote">${esc(note)}</div>`;
    const svg = el.querySelector('svg');
    svg.addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) onPick(+c.dataset.id, e.ctrlKey || e.shiftKey || e.metaKey); });
    let last = null;
    return {
      draw(data) {
        last = data; const { pts, lines, depot } = data; const all = [depot, ...pts, ...lines.flatMap(l => l.path)].filter(Boolean);
        const W = el.clientWidth || 600, H = el.clientHeight || 500; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        let [a, b, c, d] = [Math.min(...all.map(p => p.lat)), Math.max(...all.map(p => p.lat)), Math.min(...all.map(p => p.lng)), Math.max(...all.map(p => p.lng))];
        const k = Math.cos((a + b) / 2 * Math.PI / 180), pad = 36;
        let w = Math.max((d - c) * k, .004), h = Math.max(b - a, .004);
        const sc = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h), ox = (W - w * sc) / 2, oy = (H - h * sc) / 2;
        const X = p => ox + ((p.lng - c) * k + (w - (d - c) * k) / 2) * sc, Y = p => oy + (b - p.lat + (h - (b - a)) / 2) * sc;
        const grid = []; for (let i = 1; i < 6; i++) grid.push(`<line x1="${W * i / 6}" y1="0" x2="${W * i / 6}" y2="${H}"/><line x1="0" y1="${H * i / 6}" x2="${W}" y2="${H * i / 6}"/>`);
        svg.innerHTML = `<g class="dl-grid">${grid.join('')}</g>` +
          lines.map(l => `<polyline points="${l.path.filter(Boolean).map(p => X(p).toFixed(1) + ',' + Y(p).toFixed(1)).join(' ')}" fill="none" stroke="${l.color}" stroke-width="3" ${l.dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>`).join('') +
          (depot ? `<g transform="translate(${X(depot)},${Y(depot)})"><rect x="-11" y="-11" width="22" height="22" rx="6" fill="#173B2B"/><text y="5" text-anchor="middle" font-size="12">🏠</text></g>` : '') +
          pts.map(p => `<g class="dl-sp${p.sel ? ' sel' : ''}" data-id="${p.id}" transform="translate(${X(p).toFixed(1)},${Y(p).toFixed(1)})" style="cursor:pointer"><title>${esc(p.title)}</title>
            ${p.sel ? '<circle r="17" fill="none" stroke="#111" stroke-width="2.5"/>' : ''}${p.ring ? `<circle r="14" fill="none" stroke="${p.ring}" stroke-width="3"/>` : ''}
            <circle r="11" fill="${p.color}" stroke="#fff" stroke-width="2"/><text y="4" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${p.label}</text></g>`).join('');
      },
      focus(id) { if (!last) return; svg.querySelectorAll('.dl-sp').forEach(g => g.classList.toggle('focus', +g.dataset.id === id)); }
    };
  }

  /* ================= ოპტიმიზაცია ================= */
  function closeProp() { S.prop = null; S.plan = null; S.dirty = false; if ($('dlOpt')) { $('dlOpt').hidden = true; $('dlList').hidden = false; $('dlActions').hidden = false; } drawMap(); }
  function openOpt() {
    const act = S.couriers.filter(c => c.active), g = S.cfg.google || {};
    if (!act.length) return toast('ჯერ დაამატე კურიერი („კურიერები“)');
    $('dlList').hidden = true; $('dlActions').hidden = true; const box = $('dlOpt'); box.hidden = false;
    const engines = `<option value="auto" ${g.optimization || g.routes ? '' : 'disabled'}>Google — ${g.optimization ? 'Route Optimization API' : g.routes ? 'Routes API (რეალური გზის დრო)' : 'არ არის ჩართული'}</option><option value="approx" ${g.optimization || g.routes ? '' : 'selected'}>მიახლოებითი (Google-ის გარეშე)</option>`;
    box.innerHTML = `<div class="dl-ophead"><b>⚡ მარშრუტის ოპტიმიზაცია</b> <span class="dl-muted">${S.sel.size} მიწოდება · ${S.date}</span><button class="dl-x" id="dlOx" title="დახურვა">✕</button></div>
      <div class="dl-opform">
        <div class="dl-seg" id="dlMode"><button data-m="single" class="on">A · ერთი კურიერი</button><button data-m="multi">B · რამდენიმე კურიერი</button></div>
        <div id="dlCsel"></div>
        <label class="dl-row"><span>გამოთვლა</span><select id="dlEng">${engines}</select></label>
        <label class="dl-row dl-bal" hidden><input type="checkbox" id="dlBal"> <span>თანაბრად გადანაწილება კურიერებს შორის</span></label>
        <button class="btn-sm solid" id="dlRun">გამოთვლა</button>
        <p class="dl-muted dl-small">გათვალისწინებულია: კლიენტის დროის მონაკვეთი, კურიერის სამუშაო საათები და ტევადობა, საწყისი წერტილი${g.routes || g.optimization ? ', რეალური გზის დრო' + (S.cfg.traffic ? ' და საცობები' : '') : ''}. შედეგი მხოლოდ შეთავაზებაა — ბაზაში არაფერი იცვლება, სანამ არ დაადასტურებ.</p>
      </div><div id="dlProp"></div>`;
    let mode = 'single';
    const cs = () => { $('dlCsel').innerHTML = mode === 'single'
      ? `<label class="dl-row"><span>კურიერი</span><select id="dlC1">${act.map(c => `<option value="${c.id}">${esc(c.name)} · ${VEH[c.vehicle]}${c.capacity ? ' · ტევ. ' + c.capacity : ''} · ${c.work_from}–${c.work_to}</option>`).join('')}</select></label>`
      : `<div class="dl-cks">${act.map(c => `<label><input type="checkbox" value="${c.id}" checked> <i style="background:${colorOf(c.id)}"></i>${esc(c.name)} <span class="dl-muted">${VEH[c.vehicle]}${c.open_count ? ' · ' + c.open_count + ' აქტიური' : ''}</span></label>`).join('')}</div>`;
      box.querySelector('.dl-bal').hidden = mode === 'single'; };
    cs();
    $('dlMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; $('dlMode').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); cs(); };
    $('dlOx').onclick = closeProp;
    $('dlRun').onclick = async () => {
      const courierIds = mode === 'single' ? [+$('dlC1').value] : [...box.querySelectorAll('.dl-cks input:checked')].map(i => +i.value);
      if (!courierIds.length) return toast('აირჩიე კურიერი');
      const btn = $('dlRun'); btn.disabled = true; btn.textContent = 'ითვლება…';
      try {
        const r = await api('/api/admin/routes/optimize', { method: 'POST', body: JSON.stringify({ date: S.date, mode, deliveryIds: [...S.sel], courierIds, engine: $('dlEng').value === 'approx' ? 'approx' : undefined, balance: $('dlBal').checked }) });
        setProp(r, courierIds);
      } catch (e) { toast(e.message); $('dlProp').innerHTML = `<div class="dl-err">${esc(e.message)}</div>`; }
      btn.disabled = false; btn.textContent = 'გამოთვლა';
    };
  }
  function setProp(r, courierIds) {
    S.prop = r; S.dirty = false;
    const ids = courierIds || (S.plan ? S.plan.couriers : r.routes.map(x => x.courierId));
    S.plan = { couriers: ids, engine: r.engine, routes: ids.map(cid => ({ courierId: cid, deliveryIds: (r.routes.find(x => x.courierId === cid) || { stops: [] }).stops.map(s => s.deliveryId) })),
      unassigned: (r.unassigned || []).map(u => u.deliveryId) };
    renderProp(); drawMap();
  }
  function renderProp() {
    const r = S.prop, P = S.plan, byId = new Map(S.rows.map(x => [x.id, x])), cname = id => (S.couriers.find(c => c.id === id) || {}).name || '?';
    const tot = r.routes.reduce((a, x) => ({ d: a.d + x.distance, t: a.t + x.duration }), { d: 0, t: 0 });
    const opts = cur => P.couriers.map(c => `<option value="${c}" ${c === cur ? 'selected' : ''}>${esc(cname(c))}</option>`).join('');
    $('dlProp').innerHTML = `
      ${(r.warnings || []).map(w => `<div class="dl-warnbox">${esc(w)}</div>`).join('')}
      <div class="dl-sum"><span>${r.approximate ? 'მიახლოებითი' : r.engine === 'google-opt' ? 'Google Route Optimization' : 'Google Routes + ოპტიმიზატორი'}</span><b>${fmtKm(tot.d)}</b><b>${fmtMin(tot.t)} გზაში</b>${S.dirty ? '<em>შეცვლილია — გადათვალე</em>' : ''}</div>
      ${P.routes.map(pr => { const rr = r.routes.find(x => x.courierId === pr.courierId) || { stops: [], distance: 0, duration: 0 };
        const stopOf = id => rr.stops.find(s => s.deliveryId === id) || {};
        return `<div class="dl-route" style="--c:${colorOf(pr.courierId)}"><div class="dl-rh"><i></i><b>${esc(cname(pr.courierId))}</b><span>${pr.deliveryIds.length} გაჩერება</span>
          ${!S.dirty && rr.stops.length ? `<span>${fmtKm(rr.distance)} · ${fmtMin(rr.duration)}</span><span>${rr.startAt}${rr.endAt ? '–' + rr.endAt : ''}</span>` : ''}
          ${rr.overCapacity ? '<em>ტევადობა გადაჭარბებულია</em>' : ''}${rr.overtime ? `<em>სამუშაო დროს სცდება ${Math.round(rr.overtime / 60)} წთ</em>` : ''}</div>
          <ol>${pr.deliveryIds.map((id, i) => { const d = byId.get(id) || {}, s = stopOf(id);
            return `<li><span class="dl-sq">${i + 1}</span><div class="dl-si"><b>${esc(d.order_code || id)}</b> ${esc(d.customer_name || '')}<small>${esc(d.full_address || '')}</small></div>
              <div class="dl-se">${!S.dirty && s.eta ? `<b>${s.eta}</b>` : ''}<small>${d.slot === 'any' ? 'ნებისმიერ' : esc((d.slot || '').replace('-', '–'))}</small>${!S.dirty && s.late ? `<em>${s.late} წთ დაგვიანება</em>` : ''}</div>
              <div class="dl-sb"><button data-mv="${pr.courierId}:${i}:-1" ${i ? '' : 'disabled'} title="ზემოთ">↑</button><button data-mv="${pr.courierId}:${i}:1" ${i < pr.deliveryIds.length - 1 ? '' : 'disabled'} title="ქვემოთ">↓</button>
              ${P.couriers.length > 1 ? `<select data-to="${pr.courierId}:${i}" title="სხვა კურიერზე გადატანა">${opts(pr.courierId)}</select>` : ''}<button data-rm="${pr.courierId}:${i}" title="გეგმიდან ამოღება">✕</button></div></li>`; }).join('') || '<li class="dl-muted">ცარიელი</li>'}</ol></div>`; }).join('')}
      ${P.unassigned.length ? `<div class="dl-route dl-un"><div class="dl-rh"><b>ვერ განაწილდა (${P.unassigned.length})</b></div><ol>${P.unassigned.map((id, i) => { const d = byId.get(id) || {}, u = (r.unassigned || []).find(x => x.deliveryId === id);
        return `<li><div class="dl-si"><b>${esc(d.order_code || id)}</b> ${esc(d.customer_name || '')}<small>${esc(u ? u.reason : 'ხელით ამოღებული')}</small></div><div class="dl-sb"><select data-add="${i}"><option value="">დამატება…</option>${opts(-1)}</select></div></li>`; }).join('')}</ol></div>` : ''}
      <div class="dl-opfoot"><button class="btn-sm" id="dlEval">↻ გადათვლა</button><button class="btn-sm solid" id="dlConf">✓ დადასტურება და მიბმა</button><button class="btn-sm" id="dlCancel">გაუქმება</button></div>`;
    const box = $('dlProp'), find = k => { const [c, i, dir] = k.split(':').map(Number); return { pr: P.routes.find(x => x.courierId === c), i, dir }; };
    const changed = () => { S.dirty = true; renderProp(); };
    box.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const { pr, i, dir } = find(b.dataset.mv); const a = pr.deliveryIds; [a[i], a[i + dir]] = [a[i + dir], a[i]]; changed(); });
    box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const { pr, i } = find(b.dataset.rm); P.unassigned.push(...pr.deliveryIds.splice(i, 1)); changed(); });
    box.querySelectorAll('[data-to]').forEach(s => s.onchange = () => { const { pr, i } = find(s.dataset.to); const id = pr.deliveryIds.splice(i, 1)[0]; P.routes.find(x => x.courierId === +s.value).deliveryIds.push(id); changed(); });
    box.querySelectorAll('[data-add]').forEach(s => s.onchange = () => { if (!s.value) return; const id = P.unassigned.splice(+s.dataset.add, 1)[0]; P.routes.find(x => x.courierId === +s.value).deliveryIds.push(id); changed(); });
    $('dlEval').onclick = async () => {
      try { const r2 = await api('/api/admin/routes/evaluate', { method: 'POST', body: JSON.stringify({ date: S.date, routes: P.routes.filter(x => x.deliveryIds.length), engine: S.prop.approximate ? 'approx' : undefined }) });
        const keep = P.unassigned.slice(); S.prop = { ...r2, unassigned: (S.prop.unassigned || []).filter(u => keep.includes(u.deliveryId)), engine: S.prop.engine === 'google-opt' ? 'routes' : r2.engine };
        S.dirty = false; S.plan.unassigned = keep; renderProp(); drawMap(); } catch (e) { toast(e.message); }
    };
    $('dlConf').onclick = async () => {
      const routes = P.routes.filter(x => x.deliveryIds.length); if (!routes.length) return toast('გეგმა ცარიელია');
      const n = routes.reduce((a, x) => a + x.deliveryIds.length, 0);
      if (!confirm(`დავადასტურო? ${n} მიწოდება მიება ${routes.length} კურიერს მითითებული თანმიმდევრობით.`)) return;
      try { await api('/api/admin/routes/confirm', { method: 'POST', body: JSON.stringify({ date: S.date, routes, engine: S.prop.approximate ? 'approx' : S.prop.engine }) });
        toast('მარშრუტი დადასტურდა ✓'); S.sel.clear(); closeProp(); load(); } catch (e) { toast(e.message); }
    };
    $('dlCancel').onclick = closeProp;
  }

  /* ================= კურიერები ================= */
  async function renderCouriers() {
    $('dlBody').innerHTML = `<div class="dl-ch"><p class="dl-muted">კურიერი შედის <a href="/courier" target="_blank">${location.host}/courier</a> მისამართზე ტელეფონის ნომრით და პაროლით და ხედავს მხოლოდ თავის მიწოდებებს.</p>
      <button class="btn-sm solid" id="dlCadd">+ კურიერის დამატება</button></div><div id="dlCl"></div><div id="dlCf"></div>`;
    $('dlCadd').onclick = () => courierForm(null);
    try { S.couriers = await api('/api/admin/couriers?date=' + S.date); } catch (e) { return; }
    $('dlCl').innerHTML = S.couriers.length ? `<div class="dl-tw"><table class="dl-t"><thead><tr><th>სახელი</th><th>ტელეფონი</th><th>ტრანსპორტი</th><th>ტევადობა</th><th>სამუშაო საათები</th><th>საწყისი წერტილი</th><th>დღეს</th><th>სტატუსი</th><th></th></tr></thead><tbody>` +
      S.couriers.map(c => `<tr class="${c.active ? '' : 'off'}"><td><span class="dl-cdot" style="--c:${colorOf(c.id)}"></span><b>${esc(c.name)}</b>${c.email ? `<br><small class="dl-muted">${esc(c.email)}</small>` : ''}</td><td>${esc(c.phone)}</td><td>${VEH[c.vehicle]}</td><td>${c.capacity || '—'}</td>
        <td>${c.work_from}–${c.work_to}</td><td class="dl-muted">${c.start_lat != null ? esc(c.start_addr || `${c.start_lat.toFixed(4)}, ${c.start_lng.toFixed(4)}`) : 'საწყობი'}</td>
        <td>${c.open_count} აქტ. · ${c.done_count} ✓</td><td>${c.active ? '<span class="dl-pill" style="--c:#1E9E62">აქტიური</span>' : '<span class="dl-pill" style="--c:#8C9399">არააქტიური</span>'}</td>
        <td class="dl-nw"><button class="btn-sm" data-ed="${c.id}">რედაქტირება</button> <button class="btn-sm" data-act="${c.id}">${c.active ? 'დეაქტივაცია' : 'აქტივაცია'}</button></td></tr>`).join('') + '</tbody></table></div>'
      : '<div class="dl-empty">კურიერი ჯერ არ არის დამატებული.</div>';
    $('dlCl').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => courierForm(S.couriers.find(c => c.id === +b.dataset.ed)));
    $('dlCl').querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const c = S.couriers.find(x => x.id === +b.dataset.act);
      try { await api(`/api/admin/couriers/${c.id}/active`, { method: 'PUT', body: JSON.stringify({ active: !c.active }) }); renderCouriers(); }
      catch (e) { if (/აქტიური მიწოდება/.test(e.message) && confirm(e.message + '\n\nმოვხსნა მიწოდებები და დავადეაქტივირო?')) { await api(`/api/admin/couriers/${c.id}/active`, { method: 'PUT', body: JSON.stringify({ active: false, unassign: true }) }).catch(x => toast(x.message)); renderCouriers(); } else toast(e.message); }
    });
  }
  function courierForm(c) {
    const v = c || { vehicle: 'car', work_from: '10:00', work_to: '20:00' };
    $('dlCf').innerHTML = `<div class="dl-form"><h3>${c ? 'კურიერის რედაქტირება' : 'ახალი კურიერი'}</h3><div class="dl-fg">
      <label><span>სახელი *</span><input id="cfN" value="${esc(v.name || '')}"></label>
      <label><span>ტელეფონი * (შესვლისთვის)</span><input id="cfP" inputmode="tel" value="${esc(v.phone || '')}"></label>
      <label><span>ელფოსტა</span><input id="cfE" type="email" value="${esc(v.email || '')}"></label>
      <label><span>ტრანსპორტი</span><select id="cfV">${Object.entries(VEH).map(([k, t]) => `<option value="${k}" ${v.vehicle === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><span>ტევადობა (შეკვეთა)</span><input id="cfC" type="number" min="1" placeholder="შეუზღუდავი" value="${v.capacity || ''}"></label>
      <label><span>სამუშაო საათები</span><span class="dl-2"><input id="cfF" type="time" value="${v.work_from}"><input id="cfT" type="time" value="${v.work_to}"></span></label>
      <label class="dl-wide"><span>საწყისი წერტილი (ცარიელი = საწყობი) — განედი, გრძედი</span><span class="dl-2"><input id="cfLa" inputmode="decimal" placeholder="41.7151" value="${v.start_lat ?? ''}"><input id="cfLo" inputmode="decimal" placeholder="44.8271" value="${v.start_lng ?? ''}"></span></label>
      <label><span>საწყისი წერტილის აღწერა</span><input id="cfSa" value="${esc(v.start_addr || '')}"></label>
      <label><span>${c ? 'ახალი პაროლი (ცარიელი = არ იცვლება)' : 'პაროლი * (მინ. 6)'}</span><input id="cfPw" type="password" autocomplete="new-password"></label>
      </div><div class="dl-ff"><button class="btn-sm solid" id="cfSave">შენახვა</button><button class="btn-sm" id="cfX">გაუქმება</button></div></div>`;
    $('cfX').onclick = () => $('dlCf').innerHTML = '';
    $('cfSave').onclick = async () => {
      const body = { name: $('cfN').value, phone: $('cfP').value, email: $('cfE').value, vehicle: $('cfV').value, capacity: $('cfC').value, work_from: $('cfF').value, work_to: $('cfT').value,
        start_lat: $('cfLa').value, start_lng: $('cfLo').value, start_addr: $('cfSa').value, password: $('cfPw').value };
      try { await api('/api/admin/couriers' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', body: JSON.stringify(body) }); toast('შენახულია ✓'); renderCouriers(); } catch (e) { toast(e.message); }
    };
    $('cfN').focus();
  }

  /* ================= პარამეტრები ================= */
  function renderSettings() {
    const c = S.cfg, g = c.google || {};
    const row = (on, name, env, what) => `<tr><td>${on ? '<b class="dl-ok">● ჩართულია</b>' : '<span class="dl-muted">○ არ არის</span>'}</td><td><b>${name}</b><br><small class="dl-muted">${what}</small></td><td><code>${env}</code></td></tr>`;
    $('dlBody').innerHTML = `<div class="dl-form"><h3>მიწოდების პარამეტრები</h3><div class="dl-fg">
      <label class="dl-wide"><span>საწყობი / მაღაზია (მარშრუტის საწყისი) — განედი, გრძედი</span><span class="dl-2"><input id="sLa" inputmode="decimal" value="${c.depot.lat}"><input id="sLo" inputmode="decimal" value="${c.depot.lng}"></span></label>
      <label><span>საწყობის მისამართი</span><input id="sAd" value="${esc(c.depot.addr || '')}"></label>
      <label><span>ჩაბარების დრო ერთ მისამართზე (წთ)</span><input id="sSv" type="number" min="1" max="60" value="${c.service}"></label>
      <label class="dl-wide"><span>დროის მონაკვეთები (მძიმით)</span><input id="sSl" value="${esc(c.slots.join(', '))}"></label>
      <label><span>რამდენი დღით ადრე შეიძლება შეკვეთა</span><input id="sDa" type="number" min="0" max="30" value="${c.daysAhead}"></label>
      <label><span>დღევანდელ მონაკვეთამდე მინ. დრო (წთ)</span><input id="sLm" type="number" min="0" max="600" value="${c.leadMin}"></label>
      <label class="dl-ck"><input type="checkbox" id="sRt" ${c.returnToDepot ? 'checked' : ''}> <span>კურიერი ბრუნდება საწყობში</span></label>
      <label class="dl-ck"><input type="checkbox" id="sTr" ${c.traffic ? 'checked' : ''}> <span>საცობების გათვალისწინება (Routes API, TRAFFIC_AWARE — უფრო ძვირია)</span></label>
      </div><div class="dl-ff"><button class="btn-sm solid" id="sSave">შენახვა</button></div></div>
      <div class="dl-form"><h3>Google API-ების მდგომარეობა</h3><table class="dl-t dl-gt"><tbody>
        ${row(g.maps, 'Maps JavaScript + Places + Geocoding (ბრაუზერი)', 'GOOGLE_MAPS_BROWSER_KEY', 'რუკა, მისამართის ძიება, უკუ-გეოკოდირება შეკვეთისას და ადმინში')}
        ${row(g.geocoding && g.routes, 'Geocoding + Routes API (სერვერი)', 'GOOGLE_MAPS_SERVER_KEY', 'რეალური გზის დრო/მანძილი (Route Matrix), მარშრუტის ხაზი, მისამართის გეოკოდირება')}
        ${row(g.optimization, 'Route Optimization API', 'GOOGLE_CLOUD_PROJECT + GOOGLE_SERVICE_ACCOUNT_JSON', 'რამდენიმე კურიერის სრული ოპტიმიზაცია Google-ის მხარეს')}
      </tbody></table><p class="dl-muted dl-small">გასაღებები ემატება Render → Environment-ში. სანამ არ არის, სისტემა მუშაობს „მიახლოებით“ რეჟიმში და ეს ყოველთვის მკაფიოდ ეწერება.</p></div>`;
    $('sSave').onclick = async () => {
      try { S.cfg = { ...(await api('/api/admin/delivery/config', { method: 'PUT', body: JSON.stringify({ depot: { lat: $('sLa').value, lng: $('sLo').value, addr: $('sAd').value }, service: $('sSv').value,
        slots: $('sSl').value, daysAhead: $('sDa').value, leadMin: $('sLm').value, returnToDepot: $('sRt').checked, traffic: $('sTr').checked }) })), today: S.cfg.today, mapId: S.cfg.mapId }; toast('შენახულია ✓'); gstatus(); }
      catch (e) { toast(e.message); }
    };
  }

  /* ================= ჩართვა ================= */
  let booted = false;
  document.querySelector('.tab[data-tab="delivery"]').addEventListener('click', async () => {
    if (!booted) { booted = true; frame(); try { await loadCfg(); const mc = await GMaps.config(); S.cfg.mapId = mc.mapId; } catch (e) { booted = false; return; } }
    render();
  });
})();
