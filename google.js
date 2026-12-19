/* Google Maps Platform — სერვერული გამოძახებები (გასაღებები მხოლოდ გარემოს ცვლადებიდან).
   - GOOGLE_MAPS_SERVER_KEY: Geocoding API + Routes API (computeRouteMatrix / computeRoutes)
   - GOOGLE_CLOUD_PROJECT + GOOGLE_SERVICE_ACCOUNT_JSON: Route Optimization API (OAuth, სერვის-ანგარიში)
   ყველა ფუნქცია აგდებს შეცდომას { code: 'not_configured' } თუ სერვისი არ არის ჩართული — არაფერს ვიგონებთ. */
const crypto = require('crypto');

const env = k => (process.env[k] || '').trim();
const serverKey = () => env('GOOGLE_MAPS_SERVER_KEY');
const browserKey = () => env('GOOGLE_MAPS_BROWSER_KEY');
function serviceAccount() {
  const raw = env('GOOGLE_SERVICE_ACCOUNT_JSON'); if (!raw) return null;
  try { const j = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')); return j.client_email && j.private_key ? j : null; }
  catch (e) { return null; }
}
const optProject = () => env('GOOGLE_CLOUD_PROJECT') || (serviceAccount() || {}).project_id || '';

function status() {
  return {
    maps: !!browserKey(),            // რუკა + Places + კლიენტის reverse geocoding
    geocoding: !!serverKey(),        // სერვერზე მისამართის → კოორდინატები
    routes: !!serverKey(),           // Routes API (რეალური გზის დრო/მანძილი)
    optimization: !!(serviceAccount() && optProject()) // Route Optimization API
  };
}

class GError extends Error { constructor(code, msg, http) { super(msg); this.code = code; this.http = http; } }
const notConf = what => new GError('not_configured', `${what} არ არის ჩართული (Google API გასაღები არ არის მითითებული)`);

async function gfetch(url, opts = {}, timeoutMs = 20000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opts, signal: ac.signal });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      const m = (j && j.error && (j.error.message || j.error.status)) || txt.slice(0, 200) || r.statusText;
      throw new GError('google_error', `Google API შეცდომა (${r.status}): ${m}`, r.status);
    }
    return j;
  } catch (e) {
    if (e instanceof GError) throw e;
    throw new GError('network', e.name === 'AbortError' ? 'Google API-მ დროულად ვერ უპასუხა' : 'Google API მიუწვდომელია: ' + e.message);
  } finally { clearTimeout(t); }
}

/* ---------- Geocoding (ქეშით ბაზაში) ---------- */
let db = null;
function init(database) {
  db = database;
  db.exec('CREATE TABLE IF NOT EXISTS geocode_cache (key TEXT PRIMARY KEY, result TEXT NOT NULL, at TEXT NOT NULL)');
  // გზის დრო/მანძილი წყვილებისთვის (ფულის დაზოგვა: იგივე წყვილს თავიდან არ ვითხოვთ)
  db.exec('CREATE TABLE IF NOT EXISTS matrix_cache (k TEXT PRIMARY KEY, d INTEGER NOT NULL, m INTEGER NOT NULL, at INTEGER NOT NULL)');
}
const GEO_TTL_DAYS = 60;
function cacheGet(key) {
  if (!db) return null;
  const r = db.prepare('SELECT result, at FROM geocode_cache WHERE key = ?').get(key);
  if (!r || Date.now() - Date.parse(r.at) > GEO_TTL_DAYS * 864e5) return null;
  try { return JSON.parse(r.result); } catch (e) { return null; }
}
function cachePut(key, v) { if (db) db.prepare('INSERT OR REPLACE INTO geocode_cache (key, result, at) VALUES (?,?,?)').run(key, JSON.stringify(v), new Date().toISOString()); }

function parseGeo(r) {
  const comp = t => { const c = (r.address_components || []).find(x => x.types.includes(t)); return c ? c.long_name : ''; };
  return { formatted: r.formatted_address, lat: r.geometry.location.lat, lng: r.geometry.location.lng, placeId: r.place_id,
    city: comp('locality') || comp('administrative_area_level_1'), street: comp('route'), building: comp('street_number'),
    area: comp('sublocality_level_1') || comp('sublocality') || comp('administrative_area_level_2') || comp('locality') };
}
async function geocode(address) {
  const q = String(address || '').trim().slice(0, 300); if (!q) throw new GError('bad_request', 'მისამართი ცარიელია');
  const key = 'a:' + q.toLowerCase();
  const c = cacheGet(key); if (c) return c;
  if (!serverKey()) throw notConf('Geocoding API');
  const u = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&region=ge&language=ka&key=${serverKey()}`;
  const j = await gfetch(u);
  if (j.status === 'ZERO_RESULTS') throw new GError('not_found', 'მისამართი ვერ მოიძებნა');
  if (j.status !== 'OK') throw new GError('google_error', 'Geocoding: ' + j.status + (j.error_message ? ' — ' + j.error_message : ''));
  const v = parseGeo(j.results[0]); cachePut(key, v); return v;
}

/* ---------- Routes API: მანძილების/დროების მატრიცა (ბლოკებად, ქეშით) ---------- */
const mCache = new Map();
const travelMode = v => ({ foot: 'WALK', bike: 'BICYCLE', moto: 'TWO_WHEELER', car: 'DRIVE' })[v] || 'DRIVE';
const ll = p => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });
const pkey = p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5);
/* points: [{lat,lng}], returns { dur: s[][], dist: m[][] } */
async function routeMatrix(points, { vehicle = 'car', departure = null, traffic = true } = {}) {
  if (!serverKey()) throw notConf('Routes API');
  const n = points.length, dur = [...Array(n)].map(() => Array(n).fill(0)), dist = [...Array(n)].map(() => Array(n).fill(0));
  const mode = travelMode(vehicle), useTraffic = traffic && (mode === 'DRIVE' || mode === 'TWO_WHEELER');
  const hourBucket = departure ? Math.floor(Date.parse(departure) / 36e5) : 0;
  const ck = (a, b) => `${mode}|${useTraffic ? hourBucket : 'x'}|${pkey(a)}|${pkey(b)}`;
  // ქეში: საცობების გარეშე — 14 დღე (ბაზაში), საცობებით — 6 საათი (იმავე გასვლის საათისთვის)
  const ttl = useTraffic ? 6 * 36e5 : 14 * 864e5;
  const getC = k => { let c = mCache.get(k); if (!c && db) { c = db.prepare('SELECT d, m, at FROM matrix_cache WHERE k = ?').get(k); if (c) mCache.set(k, c); } return c && Date.now() - c.at < ttl ? c : null; };
  const putC = (k, d, m) => { const c = { d, m, at: Date.now() }; mCache.set(k, c); if (db) db.prepare('INSERT OR REPLACE INTO matrix_cache (k, d, m, at) VALUES (?,?,?,?)').run(k, d, m, c.at); };
  const need = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue;
    const c = getC(ck(points[i], points[j]));
    if (c) { dur[i][j] = c.d; dist[i][j] = c.m; } else need.push([i, j]);
  }
  if (need.length) {
    const rows = [...new Set(need.map(x => x[0]))], B = 25; // 25×25 = 625 ელემენტი — Routes API-ის ლიმიტი
    for (let a = 0; a < rows.length; a += B) for (let b = 0; b < n; b += B) {
      const oi = rows.slice(a, a + B), di = [...Array(Math.min(B, n - b))].map((_, k) => b + k);
      if (!need.some(([i, j]) => oi.includes(i) && di.includes(j))) continue;
      const body = { origins: oi.map(i => ll(points[i])), destinations: di.map(j => ll(points[j])), travelMode: mode };
      if (mode === 'DRIVE' || mode === 'TWO_WHEELER') body.routingPreference = useTraffic ? 'TRAFFIC_AWARE' : 'TRAFFIC_UNAWARE';
      if (useTraffic && departure && Date.parse(departure) > Date.now() + 60e3) body.departureTime = new Date(departure).toISOString();
      const res = await gfetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': serverKey(),
          'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,condition,status' }, body: JSON.stringify(body) }, 30000);
      for (const e of Array.isArray(res) ? res : []) {
        const i = oi[e.originIndex], j = di[e.destinationIndex]; if (i === j) continue;
        const ok = e.condition === 'ROUTE_EXISTS';
        const d = ok ? parseInt(String(e.duration || '0').replace('s', ''), 10) : 1e7, m = ok ? (e.distanceMeters || 0) : 1e7;
        dur[i][j] = d; dist[i][j] = m; if (ok) putC(ck(points[i], points[j]), d, m);
      }
    }
    if (mCache.size > 50000) mCache.clear();
  }
  return { dur, dist, source: 'routes', traffic: useTraffic };
}

/* მარშრუტის ხაზი (polyline) რუკისთვის: ერთი გამოძახება კურიერზე */
async function routePolyline(points, vehicle = 'car') {
  if (!serverKey()) throw notConf('Routes API');
  if (points.length < 2) return null;
  const pts = points.slice(0, 27); // origin + 25 intermediate + destination
  const body = { origin: ll(pts[0]), destination: ll(pts[pts.length - 1]), intermediates: pts.slice(1, -1).map(ll), travelMode: travelMode(vehicle), polylineQuality: 'OVERVIEW' };
  const j = await gfetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': serverKey(), 'X-Goog-FieldMask': 'routes.polyline.encodedPolyline' }, body: JSON.stringify(body) });
  return j && j.routes && j.routes[0] && j.routes[0].polyline ? j.routes[0].polyline.encodedPolyline : null;
}

/* ---------- Route Optimization API (OAuth სერვის-ანგარიშით, JWT → access token) ---------- */
let tok = null;
async function accessToken() {
  const sa = serviceAccount(); if (!sa) throw notConf('Route Optimization API');
  if (tok && tok.exp - 60 > Date.now() / 1000) return tok.v;
  const now = Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url');
  const j = await gfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + unsigned + '.' + sig });
  tok = { v: j.access_token, exp: now + (j.expires_in || 3600) }; return tok.v;
}
async function optimizeTours(model) {
  if (!status().optimization) throw notConf('Route Optimization API');
  const t = await accessToken();
  return gfetch(`https://routeoptimization.googleapis.com/v1/projects/${encodeURIComponent(optProject())}:optimizeTours`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(model) }, 60000);
}

module.exports = { init, status, browserKey, geocode, routeMatrix, routePolyline, optimizeTours, GError, travelMode };
