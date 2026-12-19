/* მიწოდების სისტემა: მომხმარებლის მისამართები, მიწოდებები, კურიერები, მარშრუტები, ისტორია.
   ჩართვა server.js-დან: const Delivery = require('./delivery.js')(app, db, { requireAdmin, setOrderStatus }); */
const crypto = require('crypto');
const G = require('./google.js');
const VRP = require('./vrp.js');

module.exports = function (app, db, { requireAdmin, setOrderStatus }) {
  G.init(db);

  /* ================= ბაზა ================= */
  db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, name TEXT, phone TEXT, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS customer_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    label TEXT, formatted TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, place_id TEXT, area TEXT,
    city TEXT, street TEXT, building TEXT, entrance TEXT, floor TEXT, apartment TEXT, instructions TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_used_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_caddr_customer ON customer_addresses(customer_id);

  CREATE TABLE IF NOT EXISTS couriers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, email TEXT,
    vehicle TEXT NOT NULL DEFAULT 'car' CHECK (vehicle IN ('foot','bike','moto','car')), capacity INTEGER,
    work_from TEXT NOT NULL DEFAULT '10:00', work_to TEXT NOT NULL DEFAULT '20:00',
    start_lat REAL, start_lng REAL, start_addr TEXT, active INTEGER NOT NULL DEFAULT 1, pass_hash TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

  CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    customer_id INTEGER REFERENCES customers(id), address_id INTEGER REFERENCES customer_addresses(id),
    formatted TEXT, lat REAL, lng REAL, place_id TEXT, area TEXT,
    city TEXT, street TEXT, building TEXT, entrance TEXT, floor TEXT, apartment TEXT, instructions TEXT,
    delivery_date TEXT, slot TEXT, win_from TEXT, win_to TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','assigned','out','delivered','failed','cancelled')),
    courier_id INTEGER REFERENCES couriers(id), route_id INTEGER, seq INTEGER, eta TEXT,
    fail_reason TEXT, attempts INTEGER NOT NULL DEFAULT 0, items_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_del_date_status ON deliveries(delivery_date, status);
  CREATE INDEX IF NOT EXISTS idx_del_courier_date ON deliveries(courier_id, delivery_date);
  CREATE INDEX IF NOT EXISTS idx_del_area ON deliveries(area);
  CREATE INDEX IF NOT EXISTS idx_del_geo ON deliveries(lat, lng);
  CREATE INDEX IF NOT EXISTS idx_del_route ON deliveries(route_id, seq);

  CREATE TABLE IF NOT EXISTS delivery_routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, courier_id INTEGER NOT NULL REFERENCES couriers(id), delivery_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed', source TEXT NOT NULL, distance_m INTEGER, duration_s INTEGER,
    start_at TEXT, end_at TEXT, polyline TEXT, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_routes_date ON delivery_routes(delivery_date, courier_id);
  CREATE TABLE IF NOT EXISTS route_stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT, route_id INTEGER NOT NULL REFERENCES delivery_routes(id) ON DELETE CASCADE,
    delivery_id INTEGER NOT NULL REFERENCES deliveries(id), seq INTEGER NOT NULL, eta TEXT, leg_distance_m INTEGER, leg_duration_s INTEGER,
    UNIQUE (route_id, seq));
  CREATE INDEX IF NOT EXISTS idx_stops_delivery ON route_stops(delivery_id);

  CREATE TABLE IF NOT EXISTS delivery_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, delivery_id INTEGER NOT NULL REFERENCES deliveries(id), at TEXT NOT NULL,
    from_status TEXT, to_status TEXT, actor TEXT NOT NULL, note TEXT);
  CREATE INDEX IF NOT EXISTS idx_events_delivery ON delivery_events(delivery_id);

  -- ჩაბარებული მიწოდება საბოლოოა: წინა სტატუსზე ვეღარ დაბრუნდება
  CREATE TRIGGER IF NOT EXISTS trg_delivery_final BEFORE UPDATE OF status ON deliveries
    WHEN OLD.status = 'delivered' AND NEW.status <> 'delivered'
    BEGIN SELECT RAISE(ABORT, 'ჩაბარებული მიწოდების სტატუსი ვეღარ შეიცვლება'); END;
  -- ისტორია მხოლოდ ემატება
  CREATE TRIGGER IF NOT EXISTS trg_events_no_delete BEFORE DELETE ON delivery_events BEGIN SELECT RAISE(ABORT, 'ისტორია ვერ წაიშლება'); END;
  CREATE TRIGGER IF NOT EXISTS trg_events_no_update BEFORE UPDATE ON delivery_events BEGIN SELECT RAISE(ABORT, 'ისტორია ვერ შეიცვლება'); END;
  `);

  /* ================= კონფიგურაცია ================= */
  const DEF_CFG = {
    depot: { lat: 41.7151, lng: 44.8271, addr: '' },   // მაღაზია/საწყობი — ადმინიდან ყენდება (ნაგულისხმევი: თბილისის ცენტრი)
    service: 6,             // ჩაბარების დრო (წუთი)
    returnToDepot: false,
    traffic: false,         // საცობები: Routes API „Pro“ ტარიფი (ორჯერ ძვირი) — ადმინიდან ირთვება
    slots: ['10:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00', '18:00-20:00'],
    daysAhead: 7,
    leadMin: 60             // დღევანდელ მონაკვეთამდე მინიმუმ ამდენი წუთი უნდა დარჩეს
  };
  const cfg = () => { const r = db.prepare("SELECT value FROM meta WHERE key = 'delivery_cfg'").get(); let c = {}; try { c = r ? JSON.parse(r.value) : {}; } catch (e) {} return { ...DEF_CFG, ...c, depot: { ...DEF_CFG.depot, ...(c.depot || {}) } }; };

  /* ================= დამხმარეები ================= */
  const TZ_OFF = 4 * 3600e3; // თბილისი: UTC+4 (ზაფხულის დრო არ აქვს)
  const tbNow = () => new Date(Date.now() + TZ_OFF);
  const today = () => tbNow().toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const nowIso = () => new Date().toISOString();
  const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const hm2s = s => { const m = HM.exec(s || ''); return m ? (+m[1]) * 3600 + (+m[2]) * 60 : null; };
  const s2hm = s => { s = Math.max(0, Math.round(s / 60)); return String(Math.floor(s / 60) % 24).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const nowSec = () => { const n = tbNow(); return n.getUTCHours() * 3600 + n.getUTCMinutes() * 60; };
  const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const num = v => (v === '' || v == null ? null : Number(v));
  const validLL = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const digits = s => String(s || '').replace(/\D/g, '');
  const haversine = (a, b) => { const R = 6371e3, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const err = (res, code, msg) => res.status(code).json({ error: msg });

  /* ================= მომხმარებელი (მოწყობილობის ქუქი, ანგარიშის გარეშე) ================= */
  const CK = 'sk_cust';
  const cookieOf = (req, k) => { const m = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(k + '=')); return m ? decodeURIComponent(m.slice(k.length + 1)) : null; };
  function customerOf(req) { const t = cookieOf(req, CK); return t && /^[a-f0-9]{48}$/.test(t) ? db.prepare('SELECT * FROM customers WHERE token = ?').get(t) : null; }
  function ensureCustomer(req, res) {
    const c = customerOf(req); if (c) return c;
    const token = crypto.randomBytes(24).toString('hex');
    const id = db.prepare('INSERT INTO customers (token, created_at) VALUES (?,?)').run(token, nowIso()).lastInsertRowid;
    res.cookie(CK, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 400 * 864e5, path: '/' });
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  }

  /* მისამართის ველების ნორმალიზაცია (სერვერზე ვამოწმებთ ყველაფერს) */
  function normAddr(a) {
    if (!a || typeof a !== 'object') return { error: 'მისამართი არ არის მითითებული' };
    const o = { formatted: str(a.formatted, 300), lat: num(a.lat), lng: num(a.lng), placeId: str(a.placeId, 300) || null, area: str(a.area, 80) || null,
      city: str(a.city, 80), street: str(a.street, 120), building: str(a.building, 40), entrance: str(a.entrance, 20), floor: str(a.floor, 20),
      apartment: str(a.apartment, 20), instructions: str(a.instructions, 500), label: str(a.label, 40) };
    if (o.lat != null || o.lng != null) { if (!validLL(o.lat, o.lng)) return { error: 'მდებარეობის კოორდინატები არასწორია' }; }
    if (!o.formatted && !o.street) return { error: 'მიუთითე მიწოდების მისამართი' };
    if (!o.formatted) o.formatted = [o.street, o.building, o.city].filter(Boolean).join(' ');
    return { value: o };
  }
  /* თარიღი + დროის მონაკვეთი */
  function normWhen(date, slot) {
    const c = cfg(), t = today();
    date = str(date, 10) || t;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { error: 'მიწოდების თარიღი არასწორია' };
    if (date < t) return { error: 'მიწოდების თარიღი წარსულშია' };
    if (date > addDays(t, c.daysAhead)) return { error: `მიწოდება შესაძლებელია მაქსიმუმ ${c.daysAhead} დღით ადრე` };
    slot = str(slot, 11) || 'any';
    if (slot !== 'any' && !c.slots.includes(slot)) return { error: 'მიწოდების დროის მონაკვეთი არასწორია' };
    const [f, to] = slot === 'any' ? [c.slots[0].split('-')[0], c.slots[c.slots.length - 1].split('-')[1]] : slot.split('-');
    if (date === t && hm2s(to) - c.leadMin * 60 < nowSec()) return { error: 'ეს დროის მონაკვეთი დღეს უკვე აღარ არის ხელმისაწვდომი — აირჩიე სხვა' };
    return { value: { date, slot, from: f, to } };
  }
  const fullAddr = d => [d.formatted, d.entrance && `სადარბაზო ${d.entrance}`, d.floor && `სართ. ${d.floor}`, d.apartment && `ბინა ${d.apartment}`].filter(Boolean).join(', ');

  /* შეკვეთის გაფორმებამდე: ვამოწმებთ მიწოდების მონაცემებს (შეცდომა → 400) */
  function prepare(req, customer) {
    const d = customer.delivery;
    if (!d) { // ძველი კლიენტი: მხოლოდ ტექსტური მისამართი
      const w = normWhen(null, 'any'); const addr = str(customer.address, 300);
      return { value: { addr: { formatted: addr, lat: null, lng: null }, when: w.value || { date: today(), slot: 'any', from: '10:00', to: '20:00' }, save: false } };
    }
    if (digits(customer.phone).length < 9) return { error: 'მიუთითე ტელეფონის ნომერი — კურიერი დაგიკავშირდება' };
    const a = normAddr(d); if (a.error) return a;
    const w = normWhen(d.date, d.slot); if (w.error) return w;
    let addressId = d.addressId ? parseInt(d.addressId, 10) : null;
    if (addressId) { const c = customerOf(req); if (!c || !db.prepare('SELECT 1 FROM customer_addresses WHERE id = ? AND customer_id = ?').get(addressId, c.id)) addressId = null; }
    return { value: { addr: a.value, when: w.value, save: !!d.save && a.value.lat != null, addressId } };
  }
  /* შეკვეთის ტრანზაქციის შიგნით: მიწოდების ჩანაწერი (+ მისამართის შენახვა) */
  function attach(orderId, prep, req, res, customer, itemsCount) {
    const { addr, when } = prep; let custId = null, addressId = prep.addressId || null;
    if (prep.save || addressId) {
      const c = ensureCustomer(req, res); custId = c.id;
      db.prepare('UPDATE customers SET name = ?, phone = ? WHERE id = ?').run(str(customer.name, 80), str(customer.phone, 30), c.id);
      if (prep.save && !addressId) {
        const dup = db.prepare('SELECT id FROM customer_addresses WHERE customer_id = ? AND formatted = ? AND IFNULL(apartment,\'\') = ?').get(c.id, addr.formatted, addr.apartment || '');
        if (dup) addressId = dup.id;
        else if (db.prepare('SELECT COUNT(*) n FROM customer_addresses WHERE customer_id = ?').get(c.id).n < 10)
          addressId = insertAddr(c.id, addr).lastInsertRowid;
      }
      if (addressId) db.prepare('UPDATE customer_addresses SET last_used_at = ? WHERE id = ?').run(nowIso(), addressId);
    }
    const now = nowIso();
    const id = db.prepare(`INSERT INTO deliveries (order_id, customer_id, address_id, formatted, lat, lng, place_id, area, city, street, building, entrance, floor, apartment, instructions,
      delivery_date, slot, win_from, win_to, status, items_count, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending', ?, ?, ?)`)
      .run(orderId, custId, addressId, addr.formatted || null, addr.lat, addr.lng, addr.placeId || null, addr.area || null, addr.city || null, addr.street || null, addr.building || null,
        addr.entrance || null, addr.floor || null, addr.apartment || null, addr.instructions || null, when.date, when.slot, when.from, when.to, itemsCount || 1, now, now).lastInsertRowid;
    event(id, null, 'pending', 'customer', 'შეკვეთა შეიქმნა');
    return id;
  }
  const addrText = prep => { const a = prep.addr, w = prep.when; const base = fullAddr(a);
    return [base, w && `📅 ${w.date}${w.slot !== 'any' ? ', ' + w.slot.replace('-', '–') : ''}`, a.instructions && `შენიშვნა: ${a.instructions}`].filter(Boolean).join(' · '); };
  function insertAddr(custId, a) {
    const n = nowIso();
    return db.prepare(`INSERT INTO customer_addresses (customer_id, label, formatted, lat, lng, place_id, area, city, street, building, entrance, floor, apartment, instructions, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(custId, a.label || null, a.formatted, a.lat, a.lng, a.placeId || null, a.area || null, a.city || null, a.street || null, a.building || null,
      a.entrance || null, a.floor || null, a.apartment || null, a.instructions || null, n, n);
  }

  /* ================= სტატუსები და ისტორია ================= */
  const ALLOWED = { pending: ['assigned', 'cancelled'], assigned: ['pending', 'assigned', 'out', 'delivered', 'failed', 'cancelled'],
    out: ['assigned', 'pending', 'delivered', 'failed', 'cancelled'], failed: ['pending', 'assigned', 'cancelled'], cancelled: ['pending'], delivered: [] };
  const ST_KA = { pending: 'მიუბმელი', assigned: 'მიბმული', out: 'გზაშია', delivered: 'ჩაბარდა', failed: 'ვერ ჩაბარდა', cancelled: 'გაუქმდა' };
  function event(id, from, to, actor, note) { db.prepare('INSERT INTO delivery_events (delivery_id, at, from_status, to_status, actor, note) VALUES (?,?,?,?,?,?)').run(id, nowIso(), from, to, actor, note || null); }
  /* ერთადერთი გზა სტატუსის შესაცვლელად (ტრანზაქციაში) */
  function transition(id, to, actor, note, set = {}) {
    const d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id);
    if (!d) return { error: 'მიწოდება ვერ მოიძებნა', code: 404 };
    if (!(ALLOWED[d.status] || []).includes(to)) return { error: `სტატუსის შეცვლა „${ST_KA[d.status]}“ → „${ST_KA[to]}“ დაუშვებელია`, code: 409 };
    const fields = { status: to, updated_at: nowIso(), ...set };
    if (to === 'pending' || to === 'cancelled') Object.assign(fields, { courier_id: null, route_id: null, seq: null, eta: null });
    if (to === 'delivered') fields.completed_at = nowIso();
    if (to === 'failed') { fields.attempts = d.attempts + 1; fields.fail_reason = note || null; }
    const keys = Object.keys(fields);
    db.prepare(`UPDATE deliveries SET ${keys.map(k => k + ' = ?').join(', ')} WHERE id = ?`).run(...keys.map(k => fields[k]), id);
    event(id, d.status, to, actor, note);
    return { ok: true, before: d };
  }
  /* შეკვეთის სტატუსის სინქრონიზაცია (მარაგის ლოგიკა server.js-შია) */
  let syncing = false;
  function afterDelivery(d, to, actor) {
    if (syncing) return; syncing = true;
    try {
      const o = db.prepare('SELECT status FROM orders WHERE id = ?').get(d.order_id); if (!o) return;
      if (to === 'delivered' && o.status !== 'დასრულდა') {
        const r = setOrderStatus(d.order_id, 'დასრულდა');
        if (r && r.error) event(d.id, 'delivered', 'delivered', 'system', 'შეკვეთის სტატუსი ვერ განახლდა: ' + r.error);
      } else if (to === 'out' && ['new', 'მუშავდება'].includes(o.status)) setOrderStatus(d.order_id, 'გაგზავნილი');
    } finally { syncing = false; }
  }
  function onOrderStatus(orderId, status) {
    if (syncing) return; syncing = true;
    try {
      const d = db.prepare('SELECT id, status FROM deliveries WHERE order_id = ?').get(orderId); if (!d) return;
      if (status === 'გაუქმდა' && d.status !== 'delivered' && d.status !== 'cancelled') transition(d.id, 'cancelled', 'admin', 'შეკვეთა გაუქმდა');
    } finally { syncing = false; }
  }

  /* ================= კურიერის ავტორიზაცია ================= */
  const hashPass = p => { const salt = crypto.randomBytes(16); return 'scrypt$' + salt.toString('hex') + '$' + crypto.scryptSync(p, salt, 32).toString('hex'); };
  const checkPass = (p, h) => { if (!h) return false; const [, s, k] = h.split('$'); const a = crypto.scryptSync(String(p), Buffer.from(s, 'hex'), 32), b = Buffer.from(k, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const tries = new Map();
  function requireCourier(req, res, next) {
    const id = req.session && req.session.courierId;
    const c = id && db.prepare('SELECT id, name, active FROM couriers WHERE id = ?').get(id);
    if (!c || !c.active) { if (req.session) req.session.courierId = null; return err(res, 401, 'გაიარე ავტორიზაცია'); }
    req.courier = c; next();
  }

  /* ================= მომხმარებლის API ================= */
  app.get('/api/maps-config', (req, res) => {
    const c = cfg();
    res.json({ key: G.browserKey() || null, mapId: (process.env.GOOGLE_MAPS_MAP_ID || '').trim() || 'DEMO_MAP_ID', region: 'GE', language: 'ka',
      center: { lat: c.depot.lat, lng: c.depot.lng }, slots: c.slots, daysAhead: c.daysAhead, leadMin: c.leadMin, today: today(), nowMin: Math.floor(nowSec() / 60) });
  });
  const pubAddr = a => ({ id: a.id, label: a.label, formatted: a.formatted, lat: a.lat, lng: a.lng, placeId: a.place_id, area: a.area, city: a.city, street: a.street,
    building: a.building, entrance: a.entrance, floor: a.floor, apartment: a.apartment, instructions: a.instructions });
  app.get('/api/me/addresses', (req, res) => {
    const c = customerOf(req); if (!c) return res.json([]);
    res.json(db.prepare('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY COALESCE(last_used_at, created_at) DESC').all(c.id).map(pubAddr));
  });
  app.post('/api/me/addresses', (req, res) => {
    const a = normAddr(req.body); if (a.error) return err(res, 400, a.error);
    if (a.value.lat == null) return err(res, 400, 'მისამართის შესანახად რუკაზე მონიშნე ადგილი');
    const c = ensureCustomer(req, res);
    if (db.prepare('SELECT COUNT(*) n FROM customer_addresses WHERE customer_id = ?').get(c.id).n >= 10) return err(res, 400, 'მაქსიმუმ 10 მისამართის შენახვაა შესაძლებელი');
    const id = insertAddr(c.id, a.value).lastInsertRowid;
    res.json(pubAddr(db.prepare('SELECT * FROM customer_addresses WHERE id = ?').get(id)));
  });
  app.put('/api/me/addresses/:id', (req, res) => {
    const c = customerOf(req); const row = c && db.prepare('SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?').get(req.params.id, c.id);
    if (!row) return err(res, 404, 'მისამართი ვერ მოიძებნა');
    const a = normAddr({ ...pubAddr(row), ...req.body }); if (a.error) return err(res, 400, a.error);
    const v = a.value;
    db.prepare(`UPDATE customer_addresses SET label=?, formatted=?, lat=?, lng=?, place_id=?, area=?, city=?, street=?, building=?, entrance=?, floor=?, apartment=?, instructions=?, updated_at=? WHERE id = ?`)
      .run(v.label || null, v.formatted, v.lat, v.lng, v.placeId, v.area, v.city || null, v.street || null, v.building || null, v.entrance || null, v.floor || null, v.apartment || null, v.instructions || null, nowIso(), row.id);
    res.json(pubAddr(db.prepare('SELECT * FROM customer_addresses WHERE id = ?').get(row.id)));
  });
  app.delete('/api/me/addresses/:id', (req, res) => {
    const c = customerOf(req); if (!c) return err(res, 404, 'მისამართი ვერ მოიძებნა');
    db.transaction(() => {
      db.prepare('UPDATE deliveries SET address_id = NULL WHERE address_id = ?').run(req.params.id);
      db.prepare('DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?').run(req.params.id, c.id);
    })();
    res.json({ ok: true });
  });

  /* ================= ადმინი: კონფიგურაცია ================= */
  app.get('/api/admin/delivery/config', requireAdmin, (req, res) => res.json({ ...cfg(), google: G.status(), today: today() }));
  app.put('/api/admin/delivery/config', requireAdmin, (req, res) => {
    const b = req.body || {}, c = cfg();
    if (b.depot) { const lat = num(b.depot.lat), lng = num(b.depot.lng); if (!validLL(lat, lng)) return err(res, 400, 'საწყობის კოორდინატები არასწორია'); c.depot = { lat, lng, addr: str(b.depot.addr, 200) }; }
    if (b.service !== undefined) { const n = Number(b.service); if (!(n >= 1 && n <= 60)) return err(res, 400, 'ჩაბარების დრო: 1–60 წუთი'); c.service = Math.round(n); }
    if (b.returnToDepot !== undefined) c.returnToDepot = !!b.returnToDepot;
    if (b.traffic !== undefined) c.traffic = !!b.traffic;
    if (b.daysAhead !== undefined) { const n = Number(b.daysAhead); if (!(n >= 0 && n <= 30)) return err(res, 400, 'წინასწარ დღეები: 0–30'); c.daysAhead = Math.round(n); }
    if (b.leadMin !== undefined) { const n = Number(b.leadMin); if (!(n >= 0 && n <= 600)) return err(res, 400, 'მინიმალური დრო: 0–600 წუთი'); c.leadMin = Math.round(n); }
    if (b.slots !== undefined) {
      const L = (Array.isArray(b.slots) ? b.slots : String(b.slots).split(/[,\n]/)).map(s => String(s).trim().replace('–', '-')).filter(Boolean);
      if (!L.length || L.length > 12 || L.some(s => { const [a, z] = s.split('-'); return !(hm2s(a) != null && hm2s(z) != null && hm2s(a) < hm2s(z)); }))
        return err(res, 400, 'დროის მონაკვეთები ასე ჩაწერე: 10:00-12:00, 12:00-14:00');
      c.slots = L.sort();
    }
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('delivery_cfg', ?)").run(JSON.stringify(c));
    res.json({ ...c, google: G.status() });
  });

  /* ================= ადმინი: მიწოდებები ================= */
  const LIST_SQL = `SELECT d.*, o.code AS order_code, o.customer_name, o.phone, o.total, o.items, o.created_at AS order_created, o.status AS order_status,
      c.name AS courier_name, c.vehicle AS courier_vehicle
    FROM deliveries d JOIN orders o ON o.id = d.order_id LEFT JOIN couriers c ON c.id = d.courier_id`;
  const itemsSummary = j => { try { return JSON.parse(j || '[]').map(l => l.label + (l.qty > 1 ? ' ×' + l.qty : '')).join('; '); } catch (e) { return ''; } };
  const adminRow = r => ({ ...r, items: itemsSummary(r.items), status_ka: ST_KA[r.status], full_address: fullAddr(r) });
  app.get('/api/admin/deliveries', requireAdmin, (req, res) => {
    const w = [], p = [];
    if (req.query.date) { w.push('d.delivery_date = ?'); p.push(str(req.query.date, 10)); }
    if (req.query.from) { w.push('d.delivery_date >= ?'); p.push(str(req.query.from, 10)); }
    if (req.query.status) { const L = String(req.query.status).split(',').filter(s => ST_KA[s]); if (L.length) { w.push(`d.status IN (${L.map(() => '?').join(',')})`); p.push(...L); } }
    if (req.query.courier === 'none') w.push('d.courier_id IS NULL');
    else if (req.query.courier) { w.push('d.courier_id = ?'); p.push(parseInt(req.query.courier, 10) || 0); }
    if (req.query.area) { w.push('d.area = ?'); p.push(str(req.query.area, 80)); }
    const rows = db.prepare(`${LIST_SQL} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY d.delivery_date, d.win_from, COALESCE(d.courier_id, 0), COALESCE(d.seq, 9999), d.id LIMIT 1000`).all(...p);
    const areas = db.prepare("SELECT area, COUNT(*) n FROM deliveries WHERE area IS NOT NULL AND area <> '' GROUP BY area ORDER BY n DESC").all();
    res.json({ rows: rows.map(adminRow), areas, today: today() });
  });
  app.get('/api/admin/deliveries/:id', requireAdmin, (req, res) => {
    const r = db.prepare(`${LIST_SQL} WHERE d.id = ?`).get(req.params.id); if (!r) return err(res, 404, 'ვერ მოიძებნა');
    res.json({ ...adminRow(r), events: db.prepare('SELECT * FROM delivery_events WHERE delivery_id = ? ORDER BY id').all(r.id) });
  });
  app.put('/api/admin/deliveries/:id', requireAdmin, (req, res) => {
    const d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id); if (!d) return err(res, 404, 'ვერ მოიძებნა');
    if (d.status === 'delivered') return err(res, 409, 'ჩაბარებული მიწოდება ვეღარ შეიცვლება');
    const b = req.body || {}, cur = { formatted: d.formatted, lat: d.lat, lng: d.lng, placeId: d.place_id, area: d.area, city: d.city, street: d.street, building: d.building,
      entrance: d.entrance, floor: d.floor, apartment: d.apartment, instructions: d.instructions };
    const a = normAddr({ ...cur, ...b }); if (a.error) return err(res, 400, a.error);
    let when = { date: d.delivery_date, slot: d.slot, from: d.win_from, to: d.win_to };
    if (b.date !== undefined || b.slot !== undefined) {
      const c = cfg(); const date = str(b.date ?? d.delivery_date, 10), slot = str(b.slot ?? d.slot, 11) || 'any';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err(res, 400, 'თარიღი არასწორია');
      if (slot !== 'any' && !/^\d\d:\d\d-\d\d:\d\d$/.test(slot)) return err(res, 400, 'მონაკვეთი არასწორია');
      const [f, t] = slot === 'any' ? [c.slots[0].split('-')[0], c.slots[c.slots.length - 1].split('-')[1]] : slot.split('-'); when = { date, slot, from: f, to: t };
    }
    const v = a.value, moved = when.date !== d.delivery_date;
    db.transaction(() => {
      db.prepare(`UPDATE deliveries SET formatted=?, lat=?, lng=?, place_id=?, area=?, city=?, street=?, building=?, entrance=?, floor=?, apartment=?, instructions=?,
        delivery_date=?, slot=?, win_from=?, win_to=?, updated_at=? WHERE id = ?`).run(v.formatted, v.lat, v.lng, v.placeId, v.area, v.city || null, v.street || null, v.building || null,
        v.entrance || null, v.floor || null, v.apartment || null, v.instructions || null, when.date, when.slot, when.from, when.to, nowIso(), d.id);
      event(d.id, d.status, d.status, 'admin', 'მონაცემები შეიცვალა' + (moved ? ` (თარიღი: ${when.date})` : ''));
      if (moved && ['assigned', 'out'].includes(d.status)) transition(d.id, 'pending', 'admin', 'თარიღი შეიცვალა — კურიერი მოიხსნა');
    })();
    res.json({ ok: true });
  });
  app.post('/api/admin/deliveries/:id/geocode', requireAdmin, async (req, res) => {
    const d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id); if (!d) return err(res, 404, 'ვერ მოიძებნა');
    try {
      const g = await G.geocode(str(req.body && req.body.address, 300) || d.formatted);
      db.prepare('UPDATE deliveries SET lat = ?, lng = ?, place_id = ?, area = COALESCE(area, ?), city = COALESCE(city, ?), updated_at = ? WHERE id = ?').run(g.lat, g.lng, g.placeId, g.area, g.city, nowIso(), d.id);
      event(d.id, d.status, d.status, 'admin', 'კოორდინატები დადგინდა: ' + g.formatted);
      res.json({ ok: true, ...g });
    } catch (e) { err(res, e.code === 'not_configured' ? 503 : 400, e.message); }
  });
  app.post('/api/admin/deliveries/:id/status', requireAdmin, (req, res) => {
    const to = str(req.body && req.body.status, 20), note = str(req.body && req.body.note, 300);
    if (!ST_KA[to]) return err(res, 400, 'სტატუსი არასწორია');
    if (to === 'failed' && !note) return err(res, 400, 'მიუთითე მიზეზი');
    if (to === 'assigned') return err(res, 400, 'კურიერის მისაბმელად გამოიყენე „მიბმა“');
    let r; try { r = db.transaction(() => transition(+req.params.id, to, 'admin', note))(); } catch (e) { return err(res, 409, e.message); }
    if (r.error) return err(res, r.code || 400, r.error);
    afterDelivery(r.before, to, 'admin');
    res.json({ ok: true });
  });
  /* ხელით მიბმა / მოხსნა (courierId = null → მიუბმელი) */
  app.post('/api/admin/deliveries/assign', requireAdmin, (req, res) => {
    const ids = [...new Set((req.body.ids || []).map(Number).filter(Boolean))].slice(0, 500);
    const cid = req.body.courierId ? parseInt(req.body.courierId, 10) : null;
    if (!ids.length) return err(res, 400, 'მონიშნე მიწოდებები');
    const c = cid && db.prepare('SELECT * FROM couriers WHERE id = ?').get(cid);
    if (cid && (!c || !c.active)) return err(res, 400, 'კურიერი ვერ მოიძებნა ან არააქტიურია');
    const errors = [];
    db.transaction(() => {
      for (const id of ids) {
        const d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id); if (!d) continue;
        if (!cid) { if (['assigned', 'out'].includes(d.status)) { const r = transition(id, 'pending', 'admin', 'კურიერი მოიხსნა'); if (r.error) errors.push(r.error); } continue; }
        const mx = db.prepare('SELECT MAX(seq) m FROM deliveries WHERE courier_id = ? AND delivery_date = ? AND status IN (\'assigned\',\'out\')').get(cid, d.delivery_date).m || 0;
        const r = transition(id, 'assigned', 'admin', 'მიება: ' + c.name, { courier_id: cid, route_id: null, seq: d.courier_id === cid && d.seq ? d.seq : mx + 1, eta: d.courier_id === cid ? d.eta : null });
        if (r.error) errors.push(`#${id}: ${r.error}`);
      }
    })();
    res.json({ ok: true, errors });
  });

  /* ================= დაჯგუფება (უბანი / სიახლოვე / დრო) ================= */
  app.get('/api/admin/delivery/groups', requireAdmin, (req, res) => {
    const date = str(req.query.date, 10) || today(), by = str(req.query.by, 12) || 'area', radius = Math.min(10, Math.max(0.3, Number(req.query.km) || 1.5)) * 1000;
    const st = String(req.query.status || 'pending,failed').split(',').filter(s => ST_KA[s]);
    const rows = db.prepare(`SELECT id, lat, lng, area, slot, win_from, win_to FROM deliveries WHERE delivery_date = ? AND status IN (${st.map(() => '?').join(',')})`).all(date, ...st);
    let groups = [];
    if (by === 'slot') {
      const m = new Map(); rows.forEach(r => { const k = r.slot || 'any'; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
      groups = [...m].map(([k, L]) => ({ key: k, label: k === 'any' ? 'ნებისმიერ დროს' : k.replace('-', '–'), rows: L }));
    } else if (by === 'proximity') {
      // ცენტრის მიხედვით დაჯგუფება: ყველაზე „მჭიდრო“ წერტილი ხდება ცენტრი, მის რადიუსში მყოფები — ერთი ჯგუფი
      let P = rows.filter(r => r.lat != null); const out = [];
      while (P.length) {
        let best = null, bestN = -1;
        for (const a of P) { const n = P.filter(b => haversine(a, b) <= radius).length; if (n > bestN) { best = a; bestN = n; } }
        const L = P.filter(b => haversine(best, b) <= radius); P = P.filter(b => !L.includes(b));
        const ar = mode(L.map(r => r.area).filter(Boolean)); out.push({ key: 'g' + out.length, label: (ar || 'ზონა') + ` · ${radius / 1000} კმ`, rows: L });
      }
      groups = out;
      const noGeo = rows.filter(r => r.lat == null); if (noGeo.length) groups.push({ key: 'nogeo', label: 'კოორდინატების გარეშე', rows: noGeo });
    } else {
      const m = new Map(); rows.forEach(r => { const k = r.area || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
      groups = [...m].map(([k, L]) => ({ key: k, label: k === '—' ? 'უბანი უცნობია' : k, rows: L }));
    }
    res.json(groups.map(g => { const P = g.rows.filter(r => r.lat != null);
      return { key: g.key, label: g.label, ids: g.rows.map(r => r.id), count: g.rows.length,
        center: P.length ? { lat: P.reduce((a, r) => a + r.lat, 0) / P.length, lng: P.reduce((a, r) => a + r.lng, 0) / P.length } : null }; })
      .sort((a, b) => b.count - a.count));
  });
  function mode(L) { const m = {}; let best = null; for (const x of L) { m[x] = (m[x] || 0) + 1; if (!best || m[x] > m[best]) best = x; } return best; }

  /* ================= კურიერები (ადმინი) ================= */
  const pubCourier = c => { const { pass_hash, ...o } = c; return { ...o, has_password: !!pass_hash }; };
  function normCourier(b, isNew) {
    const o = { name: str(b.name, 80), phone: digits(b.phone).slice(-15), email: str(b.email, 120) || null, vehicle: str(b.vehicle, 8) || 'car',
      capacity: b.capacity === '' || b.capacity == null ? null : parseInt(b.capacity, 10), work_from: str(b.work_from, 5) || '10:00', work_to: str(b.work_to, 5) || '20:00',
      start_lat: num(b.start_lat), start_lng: num(b.start_lng), start_addr: str(b.start_addr, 200) || null };
    if (o.name.length < 2) return { error: 'სახელი სავალდებულოა' };
    if (o.phone.length < 9) return { error: 'ტელეფონის ნომერი არასწორია' };
    if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) return { error: 'ელფოსტა არასწორია' };
    if (!['foot', 'bike', 'moto', 'car'].includes(o.vehicle)) return { error: 'ტრანსპორტის ტიპი არასწორია' };
    if (o.capacity !== null && !(o.capacity >= 1 && o.capacity <= 500)) return { error: 'ტევადობა: 1–500 ან ცარიელი' };
    if (hm2s(o.work_from) == null || hm2s(o.work_to) == null || hm2s(o.work_from) >= hm2s(o.work_to)) return { error: 'სამუშაო საათები არასწორია' };
    if (o.start_lat != null || o.start_lng != null) { if (!validLL(o.start_lat, o.start_lng)) return { error: 'საწყისი წერტილის კოორდინატები არასწორია' }; }
    const pw = b.password == null ? '' : String(b.password);
    if (pw && pw.length < 6) return { error: 'პაროლი მინიმუმ 6 სიმბოლო' };
    if (isNew && !pw) return { error: 'კურიერს პაროლი სჭირდება შესასვლელად' };
    return { value: o, pw };
  }
  app.get('/api/admin/couriers', requireAdmin, (req, res) => {
    const d = str(req.query.date, 10) || today();
    res.json(db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM deliveries d WHERE d.courier_id = c.id AND d.delivery_date = ? AND d.status IN ('assigned','out')) AS open_count,
      (SELECT COUNT(*) FROM deliveries d WHERE d.courier_id = c.id AND d.delivery_date = ? AND d.status = 'delivered') AS done_count FROM couriers c ORDER BY c.active DESC, c.name`).all(d, d).map(pubCourier));
  });
  app.post('/api/admin/couriers', requireAdmin, (req, res) => {
    const n = normCourier(req.body || {}, true); if (n.error) return err(res, 400, n.error);
    const v = n.value, t = nowIso();
    try {
      const id = db.prepare(`INSERT INTO couriers (name, phone, email, vehicle, capacity, work_from, work_to, start_lat, start_lng, start_addr, active, pass_hash, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?)`).run(v.name, v.phone, v.email, v.vehicle, v.capacity, v.work_from, v.work_to, v.start_lat, v.start_lng, v.start_addr, hashPass(n.pw), t, t).lastInsertRowid;
      res.json(pubCourier(db.prepare('SELECT * FROM couriers WHERE id = ?').get(id)));
    } catch (e) { err(res, 400, /UNIQUE/.test(e.message) ? 'ამ ნომრით კურიერი უკვე არსებობს' : e.message); }
  });
  app.put('/api/admin/couriers/:id', requireAdmin, (req, res) => {
    const c = db.prepare('SELECT * FROM couriers WHERE id = ?').get(req.params.id); if (!c) return err(res, 404, 'ვერ მოიძებნა');
    const n = normCourier({ ...c, ...req.body, password: req.body.password }, false); if (n.error) return err(res, 400, n.error);
    const v = n.value;
    try {
      db.prepare(`UPDATE couriers SET name=?, phone=?, email=?, vehicle=?, capacity=?, work_from=?, work_to=?, start_lat=?, start_lng=?, start_addr=?, updated_at=?${n.pw ? ', pass_hash=?' : ''} WHERE id = ?`)
        .run(v.name, v.phone, v.email, v.vehicle, v.capacity, v.work_from, v.work_to, v.start_lat, v.start_lng, v.start_addr, nowIso(), ...(n.pw ? [hashPass(n.pw)] : []), c.id);
      res.json(pubCourier(db.prepare('SELECT * FROM couriers WHERE id = ?').get(c.id)));
    } catch (e) { err(res, 400, /UNIQUE/.test(e.message) ? 'ამ ნომრით კურიერი უკვე არსებობს' : e.message); }
  });
  app.put('/api/admin/couriers/:id/active', requireAdmin, (req, res) => {
    const c = db.prepare('SELECT * FROM couriers WHERE id = ?').get(req.params.id); if (!c) return err(res, 404, 'ვერ მოიძებნა');
    const on = !!req.body.active;
    const open = db.prepare("SELECT COUNT(*) n FROM deliveries WHERE courier_id = ? AND status IN ('assigned','out')").get(c.id).n;
    if (!on && open && !req.body.unassign) return err(res, 409, `კურიერს ${open} აქტიური მიწოდება აქვს — ჯერ გადაანაწილე ან დაადასტურე მოხსნა`);
    db.transaction(() => {
      if (!on && open) for (const d of db.prepare("SELECT id FROM deliveries WHERE courier_id = ? AND status IN ('assigned','out')").all(c.id)) transition(d.id, 'pending', 'admin', 'კურიერი დეაქტივირდა');
      db.prepare('UPDATE couriers SET active = ?, updated_at = ? WHERE id = ?').run(on ? 1 : 0, nowIso(), c.id);
    })();
    res.json({ ok: true });
  });

  /* ================= მარშრუტის ოპტიმიზაცია ================= */
  const SPEED = { foot: 4.5, bike: 13, moto: 24, car: 22 }; // კმ/სთ — მხოლოდ მიახლოებითი რეჟიმისთვის (Google-ის გარეშე)
  function loadProblem(date, deliveryIds, courierIds) {
    const c = cfg(), dIds = [...new Set((deliveryIds || []).map(Number).filter(Boolean))].slice(0, 300), cIds = [...new Set((courierIds || []).map(Number).filter(Boolean))].slice(0, 30);
    if (!dIds.length) return { error: 'მონიშნე მიწოდებები' };
    if (!cIds.length) return { error: 'აირჩიე კურიერი' };
    const D = db.prepare(`${LIST_SQL} WHERE d.id IN (${dIds.map(() => '?').join(',')})`).all(...dIds);
    const bad = D.filter(d => !['pending', 'assigned', 'failed'].includes(d.status));
    if (bad.length) return { error: `ეს მიწოდებები ვეღარ გადანაწილდება (${bad.map(d => d.order_code + ': ' + ST_KA[d.status]).join(', ')})` };
    const noGeo = D.filter(d => d.lat == null);
    if (noGeo.length) return { error: `კოორდინატები აკლია: ${noGeo.map(d => d.order_code).join(', ')} — ჯერ დაადგინე მისამართი` };
    const other = D.filter(d => d.delivery_date !== date); if (other.length) return { error: `სხვა დღის მიწოდებები მონიშნულია: ${other.map(d => d.order_code).join(', ')}` };
    const C = db.prepare(`SELECT * FROM couriers WHERE active = 1 AND id IN (${cIds.map(() => '?').join(',')})`).all(...cIds);
    if (C.length !== cIds.length) return { error: 'ერთ-ერთი კურიერი ვერ მოიძებნა ან არააქტიურია' };
    const t = today(), startMin = date === t ? nowSec() + 10 * 60 : 0;
    const points = [], pIdx = new Map(), at = p => { const k = p.lat.toFixed(6) + ',' + p.lng.toFixed(6); if (!pIdx.has(k)) { pIdx.set(k, points.length); points.push({ lat: p.lat, lng: p.lng }); } return pIdx.get(k); };
    const depotIdx = at(c.depot);
    const vehicles = C.map(x => { const st = x.start_lat != null ? { lat: x.start_lat, lng: x.start_lng } : c.depot;
      return { id: x.id, name: x.name, vehicle: x.vehicle, startIdx: at(st), endIdx: c.returnToDepot ? depotIdx : null, from: Math.max(hm2s(x.work_from), startMin), to: hm2s(x.work_to), capacity: x.capacity, start: st }; });
    const stops = D.map(d => ({ id: d.id, idx: at(d), from: hm2s(d.win_from) ?? 0, to: hm2s(d.win_to) ?? 86399, demand: Math.max(1, d.items_count || 1), service: c.service * 60, lat: d.lat, lng: d.lng, code: d.order_code }));
    const expired = stops.filter(s => s.to < startMin); 
    return { cfg: c, date, D, C, vehicles, stops, points, expired: expired.map(s => s.id) };
  }
  const noMode = new Map(); // Google-მა ამ რეჟიმზე უარი თქვა — დღის განმავლობაში აღარ ვცდით (ზედმეტი ხარჯი)
  async function matrices(P, engine) {
    const modes = [...new Set(P.vehicles.map(v => v.vehicle))], byMode = {};
    const dep = P.date + 'T' + s2hm(Math.min(...P.vehicles.map(v => v.from))) + ':00+04:00';
    for (const m of modes) {
      if (engine === 'approx') {
        const n = P.points.length, dur = [...Array(n)].map(() => Array(n).fill(0)), dist = [...Array(n)].map(() => Array(n).fill(0));
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { const d = haversine(P.points[i], P.points[j]) * 1.35; dist[i][j] = d; dur[i][j] = d / (SPEED[m] * 1000 / 3600); }
        byMode[m] = { dur, dist };
      } else {
        try { if (m !== 'car' && Date.now() - (noMode.get(m) || 0) < 864e5) throw new Error('unsupported'); byMode[m] = await G.routeMatrix(P.points, { vehicle: m, departure: dep, traffic: P.cfg.traffic }); }
        catch (e) {
          if (e.code === 'google_error') noMode.set(m, Date.now());
          // ზოგ ქვეყანაში მოტო/ველო რეჟიმი მიუწვდომელია — ვიყენებთ მანქანის გზის დროს და ვაფრთხილებთ
          if (m === 'car' || e.code === 'not_configured' || e.code === 'network') throw e;
          byMode[m] = await G.routeMatrix(P.points, { vehicle: 'car', departure: dep, traffic: P.cfg.traffic });
          (P.warn = P.warn || []).push(`${{ foot: 'ფეხით', bike: 'ველოსიპედის', moto: 'მოტოციკლის' }[m]} მარშრუტი Google-მა ვერ დათვალა — გამოყენებულია მანქანის გზის დრო`);
        }
      }
    }
    return { M: (v, i, j) => byMode[v.vehicle].dur[i][j], Dd: (v, i, j) => byMode[v.vehicle].dist[i][j] };
  }
  const pickEngine = want => { const s = G.status(); if (want === 'approx') return 'approx'; if (s.optimization && want !== 'routes') return 'google-opt'; if (s.routes) return 'routes'; return null; };
  function planOut(P, routes, engine, extra = {}) {
    const byId = new Map(P.stops.map(s => [s.id, s]));
    return { engine, approximate: engine === 'approx', date: P.date, ...extra,
      routes: routes.map(r => { const v = P.vehicles.find(x => x.id === r.courierId);
        return { courierId: r.courierId, courierName: v.name, vehicle: v.vehicle, start: v.start, startAt: s2hm(v.from), distance: Math.round(r.distance), duration: Math.round(r.duration), endAt: r.end != null ? s2hm(r.end) : null,
          overCapacity: !!r.overCapacity, overtime: r.overtime || 0, polyline: r.polyline || null,
          stops: r.stops.map((s, i) => { const st = byId.get(s.id); return { deliveryId: s.id, code: st.code, seq: i + 1, eta: s.eta != null ? s2hm(s.eta) : null, late: Math.round((s.late || 0) / 60), legDur: Math.round(s.legDur || 0), legDist: Math.round(s.legDist || 0), lat: st.lat, lng: st.lng, win: s2hm(st.from) + '–' + s2hm(st.to) }; }) }; }) };
  }
  async function evaluatePlan(P, plan, engine) {
    const { M, Dd } = await matrices(P, engine === 'google-opt' ? (G.status().routes ? 'routes' : 'approx') : engine);
    const idx = new Map(P.stops.map((s, k) => [s.id, k]));
    return plan.map(r => { const v = P.vehicles.find(x => x.id === r.courierId), seq = r.deliveryIds.map(id => idx.get(id));
      const e = VRP.evaluate(v, seq, P.stops, M, Dd);
      return { courierId: v.id, distance: e.dist, duration: e.travel, end: e.end, overCapacity: e.overCapacity, overtime: e.overtime,
        stops: e.stops.map(s => ({ id: P.stops[s.k].id, eta: s.eta, late: s.late, legDur: s.legDur, legDist: s.legDist })) }; });
  }
  function parsePlan(P, routes) {
    const valid = new Set(P.stops.map(s => s.id)), seen = new Set();
    const plan = (Array.isArray(routes) ? routes : []).map(r => ({ courierId: parseInt(r.courierId, 10), deliveryIds: (r.deliveryIds || []).map(Number).filter(id => valid.has(id) && !seen.has(id) && seen.add(id)) }))
      .filter(r => P.vehicles.some(v => v.id === r.courierId));
    return plan;
  }

  async function googleOptimize(P) {
    const T = s => P.date + 'T' + s2hm(s) + ':00+04:00';
    const pt = p => ({ latitude: p.lat, longitude: p.lng });
    const model = { model: { globalStartTime: P.date + 'T00:00:00+04:00', globalEndTime: P.date + 'T23:59:00+04:00',
      shipments: P.stops.map(s => ({ label: String(s.id), deliveries: [{ arrivalLocation: pt(s), duration: s.service + 's', timeWindows: [{ startTime: T(s.from), endTime: T(Math.min(s.to, 86340)) }] }],
        loadDemands: { items: { amount: String(s.demand) } } })),
      vehicles: P.vehicles.map(v => ({ label: String(v.id), startLocation: pt(P.points[v.startIdx]), ...(v.endIdx != null ? { endLocation: pt(P.points[v.endIdx]) } : {}),
        travelMode: v.vehicle === 'foot' ? 'WALKING' : 'DRIVING', ...(v.vehicle === 'bike' ? { travelDurationMultiple: 1.6 } : {}),
        ...(v.capacity ? { loadLimits: { items: { maxLoad: String(v.capacity) } } } : {}),
        startTimeWindows: [{ startTime: T(v.from) }], endTimeWindows: [{ endTime: T(Math.min(v.to, 86340)) }], costPerHour: 60, costPerKilometer: 1 })) },
      considerRoadTraffic: !!P.cfg.traffic, populatePolylines: true, populateTransitionPolylines: false, timeout: '20s' };
    const r = await G.optimizeTours(model);
    const secOf = iso => { const d = new Date(Date.parse(iso) + TZ_OFF); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds(); };
    const dur = x => parseFloat(String(x || '0').replace('s', '')) || 0;
    const routes = (r.routes || []).map((rt, i) => { const v = P.vehicles[rt.vehicleIndex ?? i];
      const visits = rt.visits || [], tr = rt.transitions || [];
      return { courierId: v.id, polyline: rt.routePolyline ? rt.routePolyline.points : null,
        distance: (rt.metrics && rt.metrics.travelDistanceMeters) || tr.reduce((a, t) => a + (t.travelDistanceMeters || 0), 0),
        duration: rt.metrics ? dur(rt.metrics.travelDuration) : tr.reduce((a, t) => a + dur(t.travelDuration), 0),
        end: rt.vehicleEndTime ? secOf(rt.vehicleEndTime) : null,
        stops: visits.map((vi, k) => ({ id: P.stops[vi.shipmentIndex || 0].id, eta: secOf(vi.startTime), legDur: tr[k] ? dur(tr[k].travelDuration) : 0, legDist: tr[k] ? tr[k].travelDistanceMeters || 0 : 0 })) }; })
      .filter(rt => rt.stops.length);
    const skipped = (r.skippedShipments || []).map(s => ({ deliveryId: P.stops[s.index || 0].id, reason: 'ვერ ეტევა დროის ფანჯარაში / ტევადობაში' }));
    return { routes, skipped };
  }

  app.post('/api/admin/routes/optimize', requireAdmin, async (req, res) => {
    const b = req.body || {}, date = str(b.date, 10) || today();
    const P = loadProblem(date, b.deliveryIds, b.mode === 'single' ? (b.courierIds || []).slice(0, 1) : b.courierIds); if (P.error) return err(res, 400, P.error);
    const engine = pickEngine(b.engine);
    if (!engine) return err(res, 503, 'Google Routes / Route Optimization API არ არის ჩართული. დაამატე GOOGLE_MAPS_SERVER_KEY (ან Route Optimization-ის სერვის-ანგარიში), ან აირჩიე „მიახლოებითი“ რეჟიმი.');
    const warnings = [];
    if (P.expired.length) warnings.push(`${P.expired.length} მიწოდების დროის ფანჯარა უკვე გავიდა`);
    try {
      let routes, unassigned;
      if (engine === 'google-opt') {
        const g = await googleOptimize(P); routes = g.routes; unassigned = g.skipped;
      } else {
        const { M, Dd } = await matrices(P, engine);
        const sol = VRP.solve({ vehicles: P.vehicles, stops: P.stops, M, D: Dd, balance: P.vehicles.length > 1 && b.balance ? 120 : 0 });
        const plan = sol.routes.map((seq, r) => ({ courierId: P.vehicles[r].id, deliveryIds: seq.map(k => P.stops[k].id) })).filter(r => r.deliveryIds.length);
        routes = await evaluatePlan(P, plan, engine);
        unassigned = sol.unassigned.map(k => ({ deliveryId: P.stops[k].id, reason: 'ვერ ეტევა დროის ფანჯარაში, სამუშაო საათებში ან ტევადობაში' }));
      }
      if (P.warn) warnings.push(...P.warn);
      if (engine === 'approx') warnings.push('მიახლოებითი რეჟიმი: მანძილი პირდაპირი ხაზით × 1.35, დრო საშუალო სიჩქარით. Google-ის გზის მონაცემები არ არის გამოყენებული.');
      const byId = new Map(P.D.map(d => [d.id, d]));
      res.json(planOut(P, routes, engine, { warnings, unassigned: unassigned.map(u => ({ ...u, code: byId.get(u.deliveryId).order_code })) }));
    } catch (e) { console.error('optimize:', e.message); err(res, e.code === 'not_configured' ? 503 : 502, e.message); }
  });
  /* ხელით შეცვლილი გეგმის გადათვლა (ოპტიმიზაციის გარეშე) */
  app.post('/api/admin/routes/evaluate', requireAdmin, async (req, res) => {
    const b = req.body || {}, date = str(b.date, 10) || today(), routes = Array.isArray(b.routes) ? b.routes : [];
    const P = loadProblem(date, routes.flatMap(r => r.deliveryIds || []), routes.map(r => r.courierId)); if (P.error) return err(res, 400, P.error);
    const engine = b.engine === 'approx' || !G.status().routes ? 'approx' : 'routes';
    try { res.json(planOut(P, await evaluatePlan(P, parsePlan(P, routes), engine), engine, { warnings: engine === 'approx' ? ['მიახლოებითი გამოთვლა (Google Routes API არ არის ჩართული)'] : [] })); }
    catch (e) { err(res, e.code === 'not_configured' ? 503 : 502, e.message); }
  });
  /* დადასტურება — მხოლოდ აქ იცვლება ბაზა */
  app.post('/api/admin/routes/confirm', requireAdmin, async (req, res) => {
    const b = req.body || {}, date = str(b.date, 10) || today(), routes = Array.isArray(b.routes) ? b.routes : [];
    const P = loadProblem(date, routes.flatMap(r => r.deliveryIds || []), routes.map(r => r.courierId)); if (P.error) return err(res, 400, P.error);
    const plan = parsePlan(P, routes).filter(r => r.deliveryIds.length); if (!plan.length) return err(res, 400, 'გეგმა ცარიელია');
    const engine = b.engine === 'approx' || !G.status().routes ? 'approx' : 'routes';
    let ev; try { ev = await evaluatePlan(P, plan, engine); } catch (e) { return err(res, 502, e.message); }
    const polys = {};
    if (G.status().routes) for (const r of plan) { const v = P.vehicles.find(x => x.id === r.courierId);
      try { polys[r.courierId] = await G.routePolyline([P.points[v.startIdx], ...r.deliveryIds.map(id => P.stops.find(s => s.id === id))], v.vehicle); } catch (e) { console.error('polyline:', e.message); } }
    const src = b.engine === 'google-opt' ? 'google-opt' : engine;
    try {
      const out = db.transaction(() => {
        const ids = [];
        for (const r of ev) {
          const v = P.vehicles.find(x => x.id === r.courierId), c = P.C.find(x => x.id === r.courierId);
          const rid = db.prepare(`INSERT INTO delivery_routes (courier_id, delivery_date, status, source, distance_m, duration_s, start_at, end_at, polyline, created_at) VALUES (?,?, 'confirmed', ?,?,?,?,?,?,?)`)
            .run(r.courierId, date, src, Math.round(r.distance), Math.round(r.duration), s2hm(v.from), s2hm(r.end), polys[r.courierId] || null, nowIso()).lastInsertRowid;
          r.stops.forEach((s, i) => {
            db.prepare('INSERT INTO route_stops (route_id, delivery_id, seq, eta, leg_distance_m, leg_duration_s) VALUES (?,?,?,?,?,?)').run(rid, s.id, i + 1, s2hm(s.eta), Math.round(s.legDist), Math.round(s.legDur));
            const d = db.prepare('SELECT status, courier_id FROM deliveries WHERE id = ?').get(s.id);
            const set = { courier_id: r.courierId, route_id: rid, seq: i + 1, eta: s2hm(s.eta) };
            const t = transition(s.id, 'assigned', 'admin', (d.courier_id === r.courierId ? 'მარშრუტი განახლდა' : 'მიება: ' + c.name) + ` · #${i + 1}, ~${s2hm(s.eta)}`, set);
            if (t.error) throw new Error(t.error);
          });
          ids.push(rid);
        }
        return ids;
      })();
      res.json({ ok: true, routeIds: out });
    } catch (e) { err(res, 409, e.message); }
  });
  app.get('/api/admin/routes', requireAdmin, (req, res) => {
    const date = str(req.query.date, 10) || today();
    const R = db.prepare(`SELECT r.*, c.name AS courier_name, c.vehicle, c.start_lat, c.start_lng FROM delivery_routes r JOIN couriers c ON c.id = r.courier_id WHERE r.delivery_date = ? ORDER BY r.id DESC`).all(date);
    // მხოლოდ ის მარშრუტები, რომლებზეც ჯერ კიდევ მიბმულია მიწოდება
    const live = R.filter(r => db.prepare('SELECT 1 FROM deliveries WHERE route_id = ?').get(r.id));
    res.json(live.map(r => ({ ...r, stops: db.prepare(`SELECT s.seq, s.eta, d.id AS delivery_id, d.lat, d.lng, d.status FROM route_stops s JOIN deliveries d ON d.id = s.delivery_id WHERE s.route_id = ? AND d.route_id = s.route_id ORDER BY s.seq`).all(r.id) })));
  });

  /* ================= კურიერის API ================= */
  app.post('/api/courier/login', (req, res) => {
    const ip = req.ip || 'x', t = tries.get(ip) || { n: 0, at: Date.now() };
    if (Date.now() - t.at > 15 * 60e3) { t.n = 0; t.at = Date.now(); }
    if (t.n >= 10) return err(res, 429, 'ძალიან ბევრი მცდელობა — სცადე 15 წუთში');
    const phone = digits(req.body && req.body.phone).slice(-15), c = phone && db.prepare('SELECT * FROM couriers WHERE phone = ? OR substr(phone, -9) = ?').get(phone, phone.slice(-9));
    if (!c || !c.active || !checkPass(String(req.body.password || ''), c.pass_hash)) { t.n++; tries.set(ip, t); return err(res, 401, 'ნომერი ან პაროლი არასწორია'); }
    tries.delete(ip);
    const wasAdmin = !!req.session.admin;
    req.session.regenerate(() => { req.session.courierId = c.id; if (wasAdmin) req.session.admin = true; res.json({ ok: true, name: c.name }); });
  });
  app.post('/api/courier/logout', (req, res) => { if (req.session) req.session.courierId = null; res.json({ ok: true }); });
  app.get('/api/courier/me', requireCourier, (req, res) => res.json({ id: req.courier.id, name: req.courier.name, today: today() }));
  app.get('/api/courier/deliveries', requireCourier, (req, res) => {
    const date = str(req.query.date, 10) || today();
    const rows = db.prepare(`SELECT d.id, d.status, d.seq, d.eta, d.formatted, d.lat, d.lng, d.entrance, d.floor, d.apartment, d.instructions, d.slot, d.win_from, d.win_to, d.fail_reason, d.completed_at,
        o.code, o.customer_name, o.phone, o.items, o.total FROM deliveries d JOIN orders o ON o.id = d.order_id
      WHERE d.courier_id = ? AND d.delivery_date = ? AND d.status IN ('assigned','out','delivered','failed') ORDER BY CASE WHEN d.status IN ('assigned','out') THEN 0 ELSE 1 END, COALESCE(d.seq, 999), d.id`).all(req.courier.id, date);
    // დასრულებულებზე პირადი მონაცემები აღარ ჩანს
    res.json({ date, rows: rows.map(r => { const done = r.status === 'delivered' || r.status === 'failed';
      return { ...r, items: itemsSummary(r.items), phone: done ? null : r.phone, lat: done ? null : r.lat, lng: done ? null : r.lng, instructions: done ? null : r.instructions }; }) });
  });
  app.post('/api/courier/deliveries/:id/status', requireCourier, (req, res) => {
    const to = str(req.body && req.body.status, 20), note = str(req.body && req.body.note, 300);
    if (!['out', 'delivered', 'failed'].includes(to)) return err(res, 400, 'სტატუსი არასწორია');
    if (to === 'failed' && !note) return err(res, 400, 'მიუთითე მიზეზი');
    const d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id);
    if (!d || d.courier_id !== req.courier.id) return err(res, 404, 'მიწოდება ვერ მოიძებნა'); // სხვისი მიწოდება არ ჩანს
    let r; try { r = db.transaction(() => transition(d.id, to, 'courier:' + req.courier.id, note || (to === 'delivered' ? 'ჩაბარდა' : 'გზაშია')))(); } catch (e) { return err(res, 409, e.message); }
    if (r.error) return err(res, r.code || 400, r.error);
    afterDelivery(r.before, to, 'courier');
    res.json({ ok: true });
  });

  return { prepare, attach, addrText, onOrderStatus, status: G.status };
};
