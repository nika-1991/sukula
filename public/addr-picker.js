/* შეკვეთის ფორმის მიწოდების ბლოკი: შენახული მისამართები, რუკა (ცენტრალური პინი), ძიება (Places), „ჩემი მდებარეობა“,
   უკუ-გეოკოდირება, დეტალები (სადარბაზო/სართული/ბინა/შენიშვნა), თარიღი და დროის მონაკვეთი.
   გამოყენება: const P = AddrPicker.mount(el, lang); … const v = P.value(); if (v.error) …; payload.customer.delivery = v; */
window.AddrPicker = (() => {
  const L = {
    ka: { title: 'მიწოდება', saved: 'შენახული მისამართები', newAddr: '+ ახალი მისამართი', search: 'მოძებნე ქუჩა ან ადგილი…', locate: 'ჩემი მდებარეობა',
      locating: 'ვეძებ…', pinHint: 'გადაადგილე რუკა, რომ პინი ზუსტად კარზე იყოს', selected: 'არჩეული მისამართი', notSelected: 'მისამართი ჯერ არ არის მონიშნული',
      city: 'ქალაქი', street: 'ქუჩა *', building: 'კორპ./სახლი', entrance: 'სადარბაზო', floor: 'სართული', apt: 'ბინა', instr: 'შენიშვნა კურიერისთვის',
      instrPh: 'მაგ.: კოდი 1234, დარეკეთ მისვლამდე', date: 'მიწოდების დღე', slot: 'დრო', any: 'ნებისმიერ დროს', today: 'დღეს', tomorrow: 'ხვალ',
      save: 'დაიმახსოვრე ეს მისამართი შემდეგი შეკვეთისთვის', noMap: 'რუკა დროებით მიუწვდომელია — მისამართი ჩაწერე ხელით', geoDenied: 'მდებარეობაზე წვდომა არ არის — მონიშნე რუკაზე',
      needPin: 'მონიშნე მისამართი რუკაზე (ძიებით, „ჩემი მდებარეობით“ ან რუკის გადაადგილებით)', needStreet: 'მიუთითე ქუჩა და სახლი', needSlot: 'აირჩიე მიწოდების დრო',
      del: 'წაშლა', loading: 'რუკა იტვირთება…', other: 'სხვა დღე' },
    en: { title: 'Delivery', saved: 'Saved addresses', newAddr: '+ New address', search: 'Search a street or place…', locate: 'My location',
      locating: 'Locating…', pinHint: 'Move the map so the pin is on the door', selected: 'Selected address', notSelected: 'No address selected yet',
      city: 'City', street: 'Street *', building: 'Building', entrance: 'Entrance', floor: 'Floor', apt: 'Apt', instr: 'Note for the courier',
      instrPh: 'e.g. door code 1234, call before arriving', date: 'Delivery day', slot: 'Time', any: 'Any time', today: 'Today', tomorrow: 'Tomorrow',
      save: 'Remember this address for next time', noMap: 'Map is unavailable — type the address', geoDenied: 'Location access denied — pick on the map',
      needPin: 'Pick the address on the map (search, “My location” or move the map)', needStreet: 'Enter street and building', needSlot: 'Choose a delivery time',
      del: 'Delete', loading: 'Loading map…', other: 'Other day' }
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PIN = `<svg viewBox="0 0 40 52" aria-hidden="true"><path d="M20 51s17-17.6 17-30A17 17 0 0 0 3 21c0 12.4 17 30 17 30z" fill="#E5484D" stroke="#fff" stroke-width="2.5"/><circle cx="20" cy="20" r="6.5" fill="#fff"/></svg>`;
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const WD = { ka: ['კვ', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
  const MO = { ka: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
  const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

  function mount(root, lang) {
    const t = L[lang] || L.ka, lg = lang === 'en' ? 'en' : 'ka';
    const dayName = d => { const x = new Date(d + 'T12:00:00Z'); return `${WD[lg][x.getUTCDay()]}, ${x.getUTCDate()} ${MO[lg][x.getUTCMonth()]}`; };
    const st = { cfg: null, saved: [], useId: null, map: null, geocoder: null, pin: null, picked: false, area: '', placeId: null, formatted: '', date: null, slot: null, busy: 0, cache: new Map() };
    root.classList.add('ap');
    root.innerHTML = `
      <div class="ap-h">🚚 ${t.title}</div>
      <div class="ap-saved" hidden></div>
      <div class="ap-new">
        <div class="ap-search"></div>
        <div class="ap-mapwrap"><div class="ap-map"><div class="ap-load">${t.loading}</div></div><div class="ap-pin">${PIN}</div>
          <button type="button" class="ap-loc">◎ ${t.locate}</button></div>
        <div class="ap-sel"><small>${t.selected}</small><b>${t.notSelected}</b><span class="ap-hint">${t.pinHint}</span></div>
        <div class="ap-grid">
          <label class="ap-f ap-city"><span>${t.city}</span><input data-k="city" autocomplete="address-level2"></label>
          <label class="ap-f ap-street"><span>${t.street}</span><input data-k="street" autocomplete="address-line1"></label>
          <label class="ap-f"><span>${t.building}</span><input data-k="building"></label>
          <label class="ap-f"><span>${t.entrance}</span><input data-k="entrance" inputmode="numeric"></label>
          <label class="ap-f"><span>${t.floor}</span><input data-k="floor" inputmode="numeric"></label>
          <label class="ap-f"><span>${t.apt}</span><input data-k="apartment"></label>
        </div>
        <label class="ap-save"><input type="checkbox" checked> <span>${t.save}</span></label>
      </div>
      <label class="ap-f ap-instr"><span>${t.instr}</span><textarea data-k="instructions" rows="2" placeholder="${esc(t.instrPh)}"></textarea></label>
      <div class="ap-when"><div class="ap-lbl">${t.date}</div><div class="ap-days"></div><div class="ap-lbl">${t.slot}</div><div class="ap-slots"></div></div>`;
    const $ = s => root.querySelector(s), inp = k => root.querySelector(`[data-k="${k}"]`);
    const selB = $('.ap-sel b');
    ['city', 'street', 'building'].forEach(k => inp(k).addEventListener('input', () => { st.manual = true; }));
    const setSel = txt => { selB.textContent = txt || t.notSelected; root.classList.toggle('ap-has', !!txt); };

    /* ---------- თარიღი და დრო ---------- */
    function renderWhen() {
      const c = st.cfg; if (!c) return;
      const days = [];
      for (let i = 0; i <= Math.min(c.daysAhead, 6); i++) days.push(addDays(c.today, i));
      const slotsFor = d => {
        const now = d === c.today ? c.nowMin + (c.leadMin || 0) : -1;
        return c.slots.map(s => ({ s, ok: hm(s.split('-')[1]) > now }));
      };
      const todayOk = slotsFor(c.today).some(x => x.ok);
      if (!st.date || (st.date === c.today && !todayOk)) st.date = todayOk ? c.today : addDays(c.today, 1);
      const label = d => d === c.today ? t.today : d === addDays(c.today, 1) ? t.tomorrow
        : dayName(d);
      $('.ap-days').innerHTML = days.map(d => `<button type="button" class="ap-chip${d === st.date ? ' on' : ''}" data-d="${d}" ${d === c.today && !todayOk ? 'disabled' : ''}>${esc(label(d))}</button>`).join('');
      const S = slotsFor(st.date);
      if (st.slot && st.slot !== 'any' && !S.find(x => x.s === st.slot && x.ok)) st.slot = null;
      $('.ap-slots').innerHTML = `<button type="button" class="ap-chip${st.slot === 'any' ? ' on' : ''}" data-s="any">${t.any}</button>` +
        S.map(x => `<button type="button" class="ap-chip${st.slot === x.s ? ' on' : ''}" data-s="${x.s}" ${x.ok ? '' : 'disabled'}>${x.s.replace('-', '–')}</button>`).join('');
    }
    $('.ap-days').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b || b.disabled) return; st.date = b.dataset.d; renderWhen(); });
    $('.ap-slots').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; st.slot = b.dataset.s; renderWhen(); });

    /* ---------- შენახული მისამართები ---------- */
    function renderSaved() {
      const box = $('.ap-saved');
      if (!st.saved.length) { box.hidden = true; st.useId = null; $('.ap-new').hidden = false; return; }
      box.hidden = false;
      box.innerHTML = `<div class="ap-lbl">${t.saved}</div>` + st.saved.map(a => `
        <label class="ap-card${st.useId === a.id ? ' on' : ''}"><input type="radio" name="apSaved" value="${a.id}" ${st.useId === a.id ? 'checked' : ''}>
          <span><b>${esc(a.label || a.formatted)}</b><small>${esc([a.label ? a.formatted : '', a.entrance && (lang === 'en' ? 'ent. ' : 'სად. ') + a.entrance, a.floor && (lang === 'en' ? 'fl. ' : 'სართ. ') + a.floor, a.apartment && (lang === 'en' ? 'apt ' : 'ბინა ') + a.apartment].filter(Boolean).join(' · '))}</small></span>
          <button type="button" class="ap-del" data-del="${a.id}" title="${t.del}">✕</button></label>`).join('') +
        `<label class="ap-card ap-card-new${st.useId === null ? ' on' : ''}"><input type="radio" name="apSaved" value="" ${st.useId === null ? 'checked' : ''}><span><b>${t.newAddr}</b></span></label>`;
      $('.ap-new').hidden = st.useId !== null;
      const a = st.saved.find(x => x.id === st.useId);
      inp('instructions').value = a ? a.instructions || '' : inp('instructions').value;
      if (st.useId === null) initMap();
    }
    $('.ap-saved').addEventListener('change', e => { if (e.target.name !== 'apSaved') return; st.useId = e.target.value ? +e.target.value : null; renderSaved(); });
    $('.ap-saved').addEventListener('click', async e => {
      const b = e.target.closest('[data-del]'); if (!b) return; e.preventDefault();
      await fetch('/api/me/addresses/' + b.dataset.del, { method: 'DELETE' }).catch(() => {});
      st.saved = st.saved.filter(a => a.id !== +b.dataset.del); if (st.useId === +b.dataset.del) st.useId = st.saved[0] ? st.saved[0].id : null; renderSaved();
    });

    /* ---------- რუკა ---------- */
    let mapTried = false;
    function noMap(msg) {
      root.classList.add('ap-nomap'); $('.ap-mapwrap').hidden = true; $('.ap-sel').hidden = true; $('.ap-save').hidden = true;
      $('.ap-search').innerHTML = msg ? `<div class="ap-note">${esc(msg)}</div>` : '';
    }
    function fill(p, formatted) {
      st.manual = false; st.formatted = formatted || ''; st.area = p.area || ''; setSel(st.formatted);
      if (p.city) inp('city').value = p.city;
      if (p.street) inp('street').value = p.street;
      if (p.building !== undefined) inp('building').value = p.building || '';
    }
    async function reverse(latLng) {
      const k = latLng.lat().toFixed(5) + ',' + latLng.lng().toFixed(5);
      if (st.cache.has(k)) { const c = st.cache.get(k); st.placeId = c.placeId; return fill(c.p, c.f); }
      try {
        const { results } = await st.geocoder.geocode({ location: latLng });
        const r = (results || []).find(x => x.types.includes('street_address') || x.types.includes('premise')) || (results || [])[0];
        if (!r) return;
        const c = { p: GMaps.parts(r.address_components), f: r.formatted_address, placeId: r.place_id };
        st.cache.set(k, c); st.placeId = c.placeId; fill(c.p, c.f);
      } catch (e) { setSel(`${latLng.lat().toFixed(5)}, ${latLng.lng().toFixed(5)}`); }
    }
    async function initMap() {
      if (mapTried) return; mapTried = true;
      let g;
      try { g = await GMaps.load(); } catch (e) { return noMap(e.code === 'no_key' ? '' : t.noMap); }
      try {
        const c = st.cfg;
        st.map = new g.Map($('.ap-map'), { center: c.center, zoom: 13, mapId: c.mapId, disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false });
        st.geocoder = new g.Geocoder();
        let tm = null;
        const touch = () => { st.picked = true; root.classList.add('ap-picked'); };
        st.map.addListener('dragstart', touch);
        st.map.addListener('idle', () => { if (!st.picked) return; clearTimeout(tm); tm = setTimeout(() => reverse(st.map.getCenter()), 600); });
        // ძიება — Places API (New) ავტოშევსება
        if (g.places && g.places.PlaceAutocompleteElement) {
          const ac = new g.places.PlaceAutocompleteElement({ includedRegionCodes: ['ge'], locationBias: c.center });
          ac.setAttribute('placeholder', t.search);
          $('.ap-search').appendChild(ac);
          ac.addEventListener('gmp-select', async ({ placePrediction }) => {
            const place = placePrediction.toPlace();
            await place.fetchFields({ fields: ['formattedAddress', 'location', 'addressComponents', 'id'] });
            touch(); st.placeId = place.id;
            st.map.setCenter(place.location); st.map.setZoom(18);
            const k = place.location.lat().toFixed(5) + ',' + place.location.lng().toFixed(5);
            const cc = { p: GMaps.parts(place.addressComponents), f: place.formattedAddress, placeId: place.id }; st.cache.set(k, cc); fill(cc.p, cc.f);
          });
        }
        document.addEventListener('gmaps-auth-fail', () => noMap(t.noMap), { once: true });
      } catch (e) { noMap(t.noMap); }
    }
    $('.ap-loc').addEventListener('click', () => {
      if (!navigator.geolocation || !st.map) return;
      const b = $('.ap-loc'); b.disabled = true; b.textContent = t.locating;
      navigator.geolocation.getCurrentPosition(p => {
        b.disabled = false; b.textContent = '◎ ' + t.locate;
        st.picked = true; root.classList.add('ap-picked');
        st.map.setCenter({ lat: p.coords.latitude, lng: p.coords.longitude }); st.map.setZoom(18);
      }, () => { b.disabled = false; b.textContent = '◎ ' + t.locate; (window.toast || alert)(t.geoDenied); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    });

    /* ---------- ჩატვირთვა ---------- */
    Promise.all([GMaps.config(), fetch('/api/me/addresses').then(r => r.ok ? r.json() : []).catch(() => [])]).then(([c, saved]) => {
      st.cfg = c && c.slots ? c : { slots: [], today: new Date().toISOString().slice(0, 10), daysAhead: 0, nowMin: 0, leadMin: 0, center: { lat: 41.7151, lng: 44.8271 } };
      st.saved = Array.isArray(saved) ? saved : []; st.useId = st.saved[0] ? st.saved[0].id : null;
      if (!c || !c.key) noMap('');
      renderSaved(); renderWhen(); if (st.useId === null) initMap();
    });

    /* ---------- მნიშვნელობა შეკვეთისთვის ---------- */
    function value() {
      if (!st.cfg) return { error: t.needStreet };
      if (!st.slot) return { error: t.needSlot, focus: $('.ap-slots') };
      const base = { date: st.date, slot: st.slot, instructions: inp('instructions').value.trim() };
      const a = st.useId !== null && st.saved.find(x => x.id === st.useId);
      if (a) return { ...base, addressId: a.id, formatted: a.formatted, lat: a.lat, lng: a.lng, placeId: a.placeId, area: a.area, city: a.city, street: a.street,
        building: a.building, entrance: a.entrance, floor: a.floor, apartment: a.apartment, instructions: base.instructions || a.instructions || '' };
      const v = k => inp(k).value.trim();
      const o = { ...base, city: v('city'), street: v('street'), building: v('building'), entrance: v('entrance'), floor: v('floor'), apartment: v('apartment') };
      if (st.map) {
        if (!st.picked) return { error: t.needPin, focus: $('.ap-mapwrap') };
        const c = st.map.getCenter();
        Object.assign(o, { lat: +c.lat().toFixed(6), lng: +c.lng().toFixed(6), placeId: st.placeId, area: st.area, save: $('.ap-save input').checked });
        o.formatted = (!st.manual && st.formatted) || [[o.street, o.building].filter(Boolean).join(' '), o.city].filter(Boolean).join(', ') || st.formatted;
      } else {
        if (!o.street) return { error: t.needStreet, focus: inp('street') };
        o.formatted = [[o.street, o.building].filter(Boolean).join(' '), o.city].filter(Boolean).join(', ');
      }
      if (!o.formatted) return { error: t.needStreet, focus: inp('street') };
      return o;
    }
    return { value };
  }
  return { mount };
})();
