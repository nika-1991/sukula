/* Google Maps JS — ზარმაცი ჩატვირთვა. გასაღები მოდის /api/maps-config-დან (GOOGLE_MAPS_BROWSER_KEY — მხოლოდ referrer-ით შეზღუდული ბრაუზერის გასაღები).
   თუ გასაღები არ არის, load() აბრუნებს შეცდომას 'no_key' და ინტერფეისი ტექსტურ რეჟიმზე გადადის. */
window.GMaps = (() => {
  let cfgP = null, loadP = null, authFailed = false;
  const config = () => cfgP || (cfgP = fetch('/api/maps-config').then(r => r.json()).catch(() => ({ key: null })));
  window.gm_authFailure = () => { authFailed = true; document.dispatchEvent(new CustomEvent('gmaps-auth-fail')); };
  async function load() {
    if (window.google && google.maps && google.maps.Map) return google.maps;
    const c = await config();
    if (!c.key) { const e = new Error('no_key'); e.code = 'no_key'; throw e; }
    if (authFailed) { const e = new Error('auth'); e.code = 'auth'; throw e; }
    if (!loadP) loadP = new Promise((res, rej) => {
      const cb = '__gmReady' + Date.now();
      window[cb] = () => { delete window[cb]; res(); };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(c.key)}&v=weekly&libraries=places,marker,geometry&language=${c.language || 'ka'}&region=${c.region || 'GE'}&loading=async&callback=${cb}`;
      s.async = true; s.onerror = () => { loadP = null; const e = new Error('load_failed'); e.code = 'load_failed'; rej(e); };
      document.head.appendChild(s);
      setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), 15000);
    });
    await loadP;
    return google.maps;
  }
  /* მისამართის კომპონენტები → ჩვენი ველები (Geocoder და Places New ორივე ფორმატი) */
  function parts(comps) {
    const get = (...types) => { for (const t of types) { const c = (comps || []).find(x => (x.types || []).includes(t)); if (c) return c.long_name || c.longText || ''; } return ''; };
    return { city: get('locality', 'administrative_area_level_2', 'administrative_area_level_1'), street: get('route'), building: get('street_number', 'premise'),
      area: get('sublocality_level_1', 'sublocality', 'neighborhood', 'sublocality_level_2') };
  }
  const navUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return { config, load, parts, navUrl, get authFailed() { return authFailed; } };
})();
