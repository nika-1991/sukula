require('dotenv').config();
const express = require('express');
const session = require('express-session');
const nodemailer = require('nodemailer');
const XLSX = require('xlsx');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-me-please',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 }
}));

// ---------- email transport ----------
let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE) === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

async function sendOrderEmail(order, lines) {
  const to = process.env.ORDER_EMAIL;
  const itemsTxt = lines.map(l => `• ${l.label} × ${l.qty} — ₾${l.lineTotal}`).join('\n');
  const itemsHtml = lines.map(l => `<li>${l.label} × ${l.qty} — <b>₾${l.lineTotal}</b></li>`).join('');
  const subject = `ახალი შეკვეთა ${order.code || '#' + order.id} — ₾${order.total}`;
  const text =
`ახალი შეკვეთა ${order.code || '#' + order.id}
თარიღი: ${order.created_at}

კლიენტი: ${order.customer_name}
ტელეფონი: ${order.phone || '—'}
იმეილი: ${order.email || '—'}
მისამართი: ${order.address || '—'}

ნივთები:
${itemsTxt}

ჯამი: ₾${order.total}`;
  const html =
`<div style="font-family:sans-serif;max-width:520px">
  <h2 style="margin:0 0 4px">ახალი შეკვეთა ${order.code || '#' + order.id}</h2>
  <p style="color:#666;margin:0 0 16px">${order.created_at}</p>
  <p><b>კლიენტი:</b> ${order.customer_name}<br>
     <b>ტელეფონი:</b> ${order.phone || '—'}<br>
     <b>იმეილი:</b> ${order.email || '—'}<br>
     <b>მისამართი:</b> ${order.address || '—'}</p>
  <ul>${itemsHtml}</ul>
  <p style="font-size:18px"><b>ჯამი: ₾${order.total}</b></p>
</div>`;

  if (!transporter || !to) {
    console.log('ℹ️  SMTP არ არის გამართული — იმეილი არ გაიგზავნა. შეკვეთა ბაზაში შენახულია.');
    console.log(text);
    return { sent: false };
  }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to, subject, text, html
  });
  return { sent: true };
}

// ---------- products helpers ----------
const PRODUCT_COLS = 'id,code,type,name,price,shape,color,attrs,active,sort,stock,discount,discount_from,discount_until,discount_group,image_v,(image IS NOT NULL) AS has_image';
// ფასდაკლება მოქმედებს, თუ % > 0 და ვადა არ გასულა
const discOn = p => { const now = new Date().toISOString(); return p.discount > 0 && (!p.discount_from || p.discount_from <= now) && (!p.discount_until || p.discount_until > now); };
// ფასდაკლების შემდეგ ფასი (2 ათწილადამდე)
const finalPrice = p => discOn(p) ? Math.round(p.price * (100 - p.discount)) / 100 : p.price;
// მაღაზიისთვის: price = საბოლოო ფასი, oldPrice = ძველი, discount = %
function publicPrice(r) { if (r.stock !== null && r.stock !== undefined) r.stock = Math.max(0, r.stock - reservedOf(r.id)); if (discOn(r)) { r.oldPrice = r.price; r.price = finalPrice(r); } else { r.discount = 0; r.discount_until = null; } delete r.discount_group; delete r.discount_from; return r; }
// ვადაგასული ფასდაკლებები ბაზიდანაც იხსნება
// დასრულებული ფასდაკლების ისტორიაში ჩაწერა (მხოლოდ ის, რაც რეალურად დაიწყო)
const _histIns = db.prepare('INSERT INTO discount_history (product_id, code, name, discount, grp, started_at, ended_at, reason) VALUES (?,?,?,?,?,?,?,?)');
function archiveDisc(row, reason, endedAt) {
  if (!row || !(row.discount > 0)) return;
  const end = endedAt || new Date().toISOString();
  if (row.discount_from && row.discount_from > end) return; // დაგეგმილი, ჯერ არ დაწყებულა
  try { _histIns.run(row.id, row.code ?? null, row.name ?? null, row.discount, row.discount_group || null, row.discount_from || null, end, reason); } catch (e) {}
}
const _discRow = db.prepare('SELECT id, code, name, discount, discount_from, discount_until, discount_group FROM products WHERE id = ?');
function sweepDiscounts() {
  try {
    const now = new Date().toISOString();
    const rows = db.prepare('SELECT id, code, name, discount, discount_from, discount_until, discount_group FROM products WHERE discount > 0 AND discount_until IS NOT NULL AND discount_until <= ?').all(now);
    if (!rows.length) return;
    db.transaction(() => {
      rows.forEach(r => archiveDisc(r, 'expired', r.discount_until));
      db.prepare('UPDATE products SET discount = 0, discount_from = NULL, discount_until = NULL, discount_group = NULL WHERE discount_until IS NOT NULL AND discount_until <= ?').run(now);
      db.prepare('DELETE FROM discount_history WHERE id NOT IN (SELECT id FROM discount_history ORDER BY id DESC LIMIT 3000)').run();
    })();
  } catch (e) {}
}
setInterval(sweepDiscounts, 60 * 1000).unref();
// ვადა: ISO თარიღი მომავალში, ან null (უვადო); არასწორი/წარსული → undefined
function untilVal(v) {
  if (v === null || v === undefined || v === '') return null;
  const t = new Date(v); if (isNaN(t)) return undefined;
  return t.getTime() > Date.now() ? t.toISOString() : undefined;
}
// დაჯავშნილი = ღია შეკვეთების (stock_state = 'res') რაოდენობა; თავისუფალი = მარაგი − დაჯავშნილი
const RES_SQL = "COALESCE((SELECT SUM(os.qty) FROM order_stock os JOIN orders o ON o.id = os.order_id WHERE o.stock_state = 'res' AND os.product_id = products.id), 0)";
const IN_STOCK = `(stock IS NULL OR stock - ${RES_SQL} > 0)`;
const _resOf = db.prepare("SELECT COALESCE(SUM(os.qty), 0) AS n FROM order_stock os JOIN orders o ON o.id = os.order_id WHERE o.stock_state = 'res' AND os.product_id = ?");
const reservedOf = id => _resOf.get(id).n;
function shapeProduct(r) {
  r.attrs = JSON.parse(r.attrs || '{}');
  r.image = r.has_image ? `/img/${r.id}?v=${r.image_v}` : null;
  delete r.has_image; delete r.image_v;
  return r;
}
// data:image/...;base64,... → { buf, type } ან null
function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) return null;
  return { buf, type: m[1] };
}
// მარაგი: ცარიელი/null = შეუზღუდავი, სხვა შემთხვევაში 0-ზე მეტი ან ტოლი მთელი რიცხვი
const discVal = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(90, Math.max(0, n)) : 0; };
function stockVal(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}
// მარაგის მოძრაობები: შემოსვლა / ჩამოწერა / გაყიდვა / ხელით შეცვლა
db.exec(`CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, kind TEXT NOT NULL, qty INTEGER NOT NULL,
  balance INTEGER, note TEXT, order_id INTEGER, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS stock_moves_p ON stock_moves(product_id, id DESC);`);
{ const mc = db.prepare('PRAGMA table_info(stock_moves)').all().map(c => c.name);
  if (!mc.includes('value')) db.exec('ALTER TABLE stock_moves ADD COLUMN value REAL'); // მოძრაობის ღირებულება (₾)
  if (!mc.includes('reason')) db.exec('ALTER TABLE stock_moves ADD COLUMN reason TEXT'); // ჩამოწერის მიზეზი
  if (!mc.includes('priced')) { db.exec('ALTER TABLE stock_moves ADD COLUMN priced INTEGER NOT NULL DEFAULT 0'); // 1 = შემოსვლის ფასი ხელით მითითებულია
    db.exec("UPDATE stock_moves SET priced = 1 WHERE kind = 'in' AND value IS NOT NULL"); } }
const OUT_REASONS = ['გაფუჭდა', 'დაზიანდა', 'დაიკარგა', 'შიდა მოხმარება', 'ვადა გაუვიდა', 'სხვა'];
function logMove(pid, kind, qty, note, orderId, value, priced, reason) {
  const b = db.prepare('SELECT stock, cost FROM products WHERE id = ?').get(pid);
  // ღირებულება: შემოსვლაზე — მითითებული; დანარჩენზე — საშუალო თვითღირებულებით
  const val = value !== undefined && value !== null ? value : (b && b.cost !== null && b.cost !== undefined ? Math.round(qty * b.cost * 100) / 100 : null);
  db.prepare('INSERT INTO stock_moves (product_id, kind, qty, balance, note, order_id, created_at, value, priced, reason) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(pid, kind, qty, b ? b.stock : null, note || null, orderId || null, new Date().toISOString(), val, priced ? 1 : 0, reason || null);
}
// თვითღირებულების გადათვლა მოძრაობების მიხედვით (საშუალო შეწონილი):
// ფასიანი შემოსვლა ცვლის საშუალოს; უფასო შემოსვლა / ჩამოწერა / გაყიდვა — მიმდინარე საშუალოთი
function recalcCost(pid) {
  const moves = db.prepare('SELECT id, kind, qty, balance, value, priced FROM stock_moves WHERE product_id = ? ORDER BY id').all(pid);
  let qty = moves.length && moves[0].balance !== null ? moves[0].balance - moves[0].qty : 0, cost = null, changed = 0;
  const upd = db.prepare('UPDATE stock_moves SET value = ? WHERE id = ?');
  const r2 = n => n === null ? null : Math.round(n * 100) / 100;
  for (const m of moves) {
    let v;
    if (m.qty > 0 && m.priced && m.value !== null) {
      v = m.value; const base = cost === null ? 0 : Math.max(0, qty);
      cost = ((cost === null ? 0 : base * cost) + v) / (base + m.qty);
    } else v = cost === null ? null : r2(m.qty * cost);
    if (v !== m.value && !(m.priced && m.qty > 0)) { upd.run(v, m.id); changed++; }
    qty += m.qty;
  }
  db.prepare('UPDATE products SET cost = ?, cost_dirty = 0 WHERE id = ?').run(cost === null ? null : Math.round(cost * 10000) / 10000, pid);
  return changed;
}
function saveImage(id, b) {
  if (b.removeImage) {
    db.prepare('UPDATE products SET image=NULL,image_type=NULL,image_v=image_v+1 WHERE id=?').run(id);
  } else if (b.image) {
    const img = parseImage(b.image);
    if (!img) return 'ფოტო ვერ წავიკითხე (JPG/PNG/WEBP, მაქს. 5MB)';
    db.prepare('UPDATE products SET image=?,image_type=?,image_v=image_v+1 WHERE id=?').run(img.buf, img.type, id);
  }
  return null;
}

app.get('/img/:id', (req, res) => {
  const r = db.prepare('SELECT image,image_type FROM products WHERE id = ?').get(req.params.id);
  if (!r || !r.image) return res.status(404).end();
  res.setHeader('Content-Type', r.image_type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(r.image);
});

// ---------- public API ----------
app.get('/api/products', (req, res) => {
  const rows = db.prepare(
    `SELECT ${PRODUCT_COLS} FROM products
     WHERE active = 1 AND ${IN_STOCK} ORDER BY type, sort, id`
  ).all();
  const out = { plant: [], pot: [], pkg: [], extra: [] };
  for (const r of rows) {
    shapeProduct(r); publicPrice(r);
    if (out[r.type]) out[r.type].push(r);
  }
  // მარაგში არ არის, მაგრამ ადმინმა „ჩანს“ დატოვა — მაღაზიაში მკრთლად ჩანს და ვერ აირჩევა
  out.soldout = { plant: [], pot: [], pkg: [], extra: [] };
  for (const r of db.prepare(`SELECT ${PRODUCT_COLS} FROM products WHERE active = 1 AND stock IS NOT NULL AND stock <= 0 ORDER BY type, sort, id`).all()) {
    shapeProduct(r); publicPrice(r);
    if (out.soldout[r.type]) out.soldout[r.type].push(r);
  }
  res.json(out);
});

// ---------- თამაში: „რომელი ყვავილი შეგეფერება?“ ----------
const QuizEngine = require('./public/quiz-engine.js');
const Compat = require('./public/compat.js');
app.post('/api/quiz/result', (req, res) => {
  const answers = Array.isArray(req.body.answers) ? req.body.answers.slice(0, 30) : [];
  if (!answers.length) return res.status(400).json({ error: 'პასუხები არ არის' });
  // მარაგი მოწმდება ახლავე: მხოლოდ აქტიური და მარაგში არსებული პროდუქტები
  const rows = db.prepare(`SELECT ${PRODUCT_COLS} FROM products WHERE active = 1 AND ${IN_STOCK} ORDER BY type, sort, id`).all();
  const grouped = { plant: [], pot: [], pkg: [] };
  for (const r of rows) { shapeProduct(r); publicPrice(r); if (grouped[r.type]) grouped[r.type].push(r); }
  const out = QuizEngine.result(answers, grouped);
  if (!out.picks.length) return res.status(404).json({ error: 'ამჟამად შესაფერისი პროდუქტი მარაგში არ არის' });
  res.json(out);
});

app.post('/api/orders', async (req, res) => {
  try {
    const { customer = {}, items = [], coupon: couponCode } = req.body;
    if (!customer.name || !customer.name.trim())
      return res.status(400).json({ error: 'სახელი სავალდებულოა' });
    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ error: 'კალათა ცარიელია' });
    // მიწოდება: მისამართი (რუკიდან ან ტექსტით), თარიღი და დროის მონაკვეთი — მოწმდება შეკვეთამდე
    const dprep = Delivery.prepare(req, customer);
    if (dprep.error) return res.status(400).json({ error: dprep.error });
    if (customer.delivery) customer.address = Delivery.addrText(dprep.value);
    else if (!String(customer.address || '').trim()) return res.status(400).json({ error: 'მიუთითე მიწოდების მისამართი' });

    const getProd = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
    const lines = [];
    const need = {};
    let total = 0;
    for (const it of items) {
      const plant = getProd.get(it.plantId);
      const pot   = getProd.get(it.potId);
      const pkg   = getProd.get(it.pkgId);
      if (!plant || !pot || !pkg)
        return res.status(400).json({ error: 'ნივთი ვეღარ მოიძებნა' });
      if (!Compat.fits(plant, pot) || !Compat.fits(plant, pkg))
        return res.status(400).json({ error: `${plant.name} ვერ ჩაეტევა: ${!Compat.fits(plant, pot) ? pot.name : pkg.name}` });
      const qty = Math.max(1, parseInt(it.qty, 10) || 1);
      // დამატებები (არასავალდებულო) და მისალოცი ტექსტი
      const extraIds = [...new Set((Array.isArray(it.extras) ? it.extras : []).map(Number).filter(Boolean))].slice(0, 10);
      const extras = extraIds.map(id => db.prepare("SELECT * FROM products WHERE id = ? AND active = 1 AND type = 'extra'").get(id));
      if (extras.some(x => !x)) return res.status(400).json({ error: 'დამატება ვეღარ მოიძებნა' });
      const note = String(it.note || '').trim().slice(0, 300);
      for (const p of [plant, pot, pkg, ...extras]) {
        need[p.id] = (need[p.id] || 0) + qty;
        if (p.stock !== null && p.stock - reservedOf(p.id) < need[p.id])
          return res.status(400).json({ error: `მარაგში საკმარისი აღარ არის: ${p.name}` });
      }
      const unit = Math.round((finalPrice(plant) + finalPrice(pot) + finalPrice(pkg) + extras.reduce((a, x) => a + finalPrice(x), 0)) * 100) / 100;
      const lineTotal = Math.round(unit * qty * 100) / 100;
      total += lineTotal;
      lines.push({
        plant: plant.name, pot: pot.name, pkg: pkg.name,
        extras: extras.map(x => x.name), note: note || undefined,
        // შემადგენლობა ფასებით (ფინანსების ანალიტიკისთვის)
        parts: [plant, pot, pkg, ...extras].map(x => ({ id: x.id, type: x.type, name: x.name, unit: finalPrice(x), base: x.price })),
        label: `${plant.name} · ${pot.name} · ${pkg.name}` + (extras.length ? ' + ' + extras.map(x => x.name).join(', ') : '') + (note ? ` — „${note}“` : ''),
        unit, qty, lineTotal
      });
    }

    // მინიმალური შეკვეთა (საიტის პარამეტრი)
    { const mo = Number(siteCfg().minOrder) || 0; if (mo > 0 && total < mo - 0.004) return res.status(400).json({ error: `მინიმალური შეკვეთა ₾${mo} — აკლია ₾${(Math.round((mo - total) * 100) / 100).toFixed(2)}` }); }

    // სათამაშო კუპონი (ერთ შეკვეთაზე მხოლოდ ერთი)
    const subtotal = total;
    let discount = 0, usedCoupon = null;
    if (couponCode) {
      const cr = Memory.checkCoupon(couponCode, customer.phone, subtotal, req);
      if (cr.error) return res.status(400).json({ error: cr.error });
      discount = cr.discount; usedCoupon = cr.coupon.code;
      total = Math.round((subtotal - discount) * 100) / 100;
      const cl = Memory.couponLabel(cr.coupon.kind);
      if (cr.coupon.percent > 0) lines.push({ label: `🎟 ${cl} ${cr.coupon.percent}%`, unit: -discount, qty: 1, lineTotal: -discount });
      if (cr.coupon.gift) {
        // საჩუქრის ყვავილი სკივრიდან (სერვერზე შერჩეული და კუპონზე მიბმული)
        const g = Memory.giftFor(cr.coupon);
        const gp = g ? [g.plant, g.pot, g.pkg].map(x => getProd.get(x.id)) : null;
        if (gp && gp.every(Boolean)) {
          for (const x of gp) {
            need[x.id] = (need[x.id] || 0) + 1;
            if (x.stock !== null && x.stock - reservedOf(x.id) < need[x.id]) return res.status(400).json({ error: `საჩუქრისთვის მარაგში აღარ არის: ${x.name}` });
          }
        }
        lines.push({ label: `🎁 საჩუქარი (${cl}): ${gp && gp.every(Boolean) ? gp.map(x => x.name).join(' · ') : 'დაზუსტდეს'}`, unit: 0, qty: 1, lineTotal: 0, gift: true,
          parts: gp && gp.every(Boolean) ? gp.map(x => ({ id: x.id, type: x.type, name: x.name, unit: 0 })) : [] });
      }
    }

    // მარაგი იჯავშნება (ჩამოიწერება მხოლოდ შეკვეთის დასრულებისას); ყველაფერი ერთ ტრანზაქციაში
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const code = db.nextOrderCode();
    const tracked = db.prepare('SELECT id FROM products WHERE id = ? AND stock IS NOT NULL');
    let info;
    try {
      info = db.transaction(() => {
        for (const [id, q] of Object.entries(need)) {
          const pr = db.prepare('SELECT name, stock FROM products WHERE id = ?').get(id);
          if (pr && pr.stock !== null && pr.stock - reservedOf(id) < q) throw new Error(`მარაგში საკმარისი აღარ არის: ${pr.name}`);
        }
        const r = db.prepare(
          `INSERT INTO orders (created_at,customer_name,phone,email,address,total,items,status,coupon,discount,subtotal,code,stock_state)
           VALUES (?,?,?,?,?,?,?, 'new',?,?,?,?, 'res')`
        ).run(now, customer.name.trim(), customer.phone || '', customer.email || '',
              customer.address || '', total, JSON.stringify(lines), usedCoupon, discount, subtotal, code);
        const insR = db.prepare('INSERT INTO order_stock (order_id, product_id, qty) VALUES (?,?,?)');
        for (const [id, q] of Object.entries(need)) if (tracked.get(id)) insR.run(r.lastInsertRowid, id, q);
        return r;
      })();
    } catch (e) { return res.status(400).json({ error: e.message }); }
    if (usedCoupon && !Memory.markUsed(usedCoupon, info.lastInsertRowid)) {
      db.prepare('DELETE FROM order_stock WHERE order_id = ?').run(info.lastInsertRowid);
      db.prepare('DELETE FROM orders WHERE id = ?').run(info.lastInsertRowid);
      return res.status(400).json({ error: 'კუპონი უკვე გამოყენებულია' });
    }
    try { db.transaction(() => Delivery.attach(info.lastInsertRowid, dprep.value, req, res, customer, lines.reduce((a, l) => a + (l.gift ? 1 : (l.qty > 0 && l.lineTotal >= 0 ? l.qty : 0)), 0)))(); }
    catch (e) { console.error('მიწოდების ჩანაწერი ვერ შეიქმნა:', e.message); }

    const order = { id: info.lastInsertRowid, code, created_at: now, total,
      customer_name: customer.name.trim(), phone: customer.phone,
      email: customer.email, address: customer.address };

    let mail = { sent: false };
    try { mail = await sendOrderEmail(order, lines); }
    catch (e) { console.error('იმეილის შეცდომა:', e.message); }

    res.json({ ok: true, orderId: order.id, orderCode: code, total, discount, emailSent: mail.sent });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'სერვერის შეცდომა' });
  }
});

// ---------- admin auth ----------
function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  res.status(401).json({ error: 'საჭიროა ავტორიზაცია' });
}

app.post('/api/admin/login', (req, res) => {
  if ((req.body.password || '') === ADMIN_PASSWORD) {
    req.session.admin = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'პაროლი არასწორია' });
});
app.post('/api/admin/logout', (req, res) => { req.session.destroy(() => res.json({ ok: true })); });
app.get('/api/admin/me', (req, res) => res.json({ admin: !!(req.session && req.session.admin) }));

// ---------- მიწოდება: მისამართები, კურიერები, მარშრუტები ----------
const Delivery = require('./delivery.js')(app, db, { requireAdmin, setOrderStatus });

// ---------- თამაში „იპოვე წყვილები“ + კუპონები ----------
const Memory = require('./memory-game.js')(app, db, { secret: process.env.SESSION_SECRET || 'change-me-please', requireAdmin });

// ---------- admin: products ----------
// ადმინის პარამეტრები: „მცირე მარაგის“ ზღვარი
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  const r = db.prepare("SELECT value FROM meta WHERE key = 'low_stock'").get();
  res.json({ lowStock: r ? Number(r.value) : 3 });
});
app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const n = Math.round(Number(req.body.lowStock));
  if (!(n >= 1 && n <= 10000)) return res.status(400).json({ error: 'ზღვარი უნდა იყოს 1-დან 10000-მდე' });
  db.prepare("INSERT INTO meta (key,value) VALUES ('low_stock', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(n));
  res.json({ lowStock: n });
});

app.get('/api/admin/products', requireAdmin, (req, res) => {
  sweepDiscounts();
  const rows = db.prepare(`SELECT ${PRODUCT_COLS},cost,cost_dirty,(SELECT COUNT(*) FROM stock_moves m WHERE m.product_id = products.id AND m.qty > 0 AND m.priced = 0 AND m.kind IN ('in','set')) AS unpriced,${RES_SQL} AS reserved FROM products ORDER BY type, sort, id`).all();
  rows.forEach(shapeProduct);
  res.json(rows);
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const b = req.body;
  if (!['plant', 'pot', 'pkg', 'extra'].includes(b.type))
    return res.status(400).json({ error: 'ტიპი არასწორია' });
  if (!b.name || !String(b.name).trim())
    return res.status(400).json({ error: 'სახელი სავალდებულოა' });
  const info = db.prepare(
    `INSERT INTO products (type,name,price,shape,color,attrs,active,sort,stock,discount,discount_until,code)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(b.type, String(b.name).trim(), Number(b.price) || 0,
        b.shape || null, b.color || null,
        JSON.stringify(b.attrs || {}),
        b.active === false ? 0 : 1, Number(b.sort) || 0, stockVal(b.stock), discVal(b.discount),
        discVal(b.discount) ? (untilVal(b.discount_until) || null) : null, db.nextCode(b.type));
  const err = saveImage(info.lastInsertRowid, b);
  res.json({ ok: true, id: info.lastInsertRowid, warning: err || undefined });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const b = req.body;
  const exists = db.prepare('SELECT id, stock, discount, discount_until, discount_group FROM products WHERE id = ?').get(req.params.id);
  if (!exists) return res.status(404).json({ error: 'ვერ მოიძებნა' });
  const newStock = b.stock === undefined ? exists.stock : stockVal(b.stock);
  if (b.stock === undefined) b.stock = exists.stock;
  const d = discVal(b.discount), until = b.discount_until === undefined ? exists.discount_until : untilVal(b.discount_until);
  if (until === undefined && d) return res.status(400).json({ error: 'ფასდაკლების ვადა წარსულშია ან არასწორია' });
  // % ან ვადა თუ შეიცვალა — პროდუქტი ჯგუფიდან გამოდის (გამონაკლისი ხდება)
  if (exists.discount > 0 && d !== exists.discount) archiveDisc(_discRow.get(req.params.id), d ? 'changed' : 'removed');
  const nowIso = new Date().toISOString();
  const grp = d && d === exists.discount && (until || null) === (exists.discount_until || null) ? exists.discount_group : null;
  db.prepare(
    `UPDATE products SET name=?,price=?,shape=?,color=?,attrs=?,active=?,sort=?,stock=?,discount=?,discount_until=?,discount_group=?,discount_from=CASE WHEN ? > 0 THEN (CASE WHEN discount_from > ? THEN discount_from WHEN discount > 0 AND discount = ? THEN COALESCE(discount_from, ?) ELSE ? END) END WHERE id=?`
  ).run(String(b.name).trim(), Number(b.price) || 0, b.shape || null, b.color || null,
        JSON.stringify(b.attrs || {}), b.active === false ? 0 : 1,
        Number(b.sort) || 0, stockVal(b.stock), d, d ? (until || null) : null, grp, d, nowIso, d, nowIso, nowIso, req.params.id);
  if (newStock !== exists.stock) logMove(req.params.id, 'set', (newStock ?? 0) - (exists.stock ?? 0), newStock === null ? 'შეუზღუდავი' : 'ხელით შეცვლა');
  const err = saveImage(req.params.id, b);
  if (err) return res.status(400).json({ error: err });
  res.json({ ok: true });
});

// „ჩანს მაღაზიაში“ — სწრაფი ჩართვა/გამორთვა სიიდან
app.put('/api/admin/products/:id/visible', requireAdmin, (req, res) => {
  const r = db.prepare('UPDATE products SET active = ? WHERE id = ?').run(req.body.visible ? 1 : 0, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'ვერ მოიძებნა' });
  res.json({ ok: true });
});

// ფასდაკლება % — პირდაპირ ცხრილიდან
// ცხრილიდან ცვლილება პროდუქტს ჯგუფიდან გამოიყვანს (გამონაკლისი); ვადა რჩება, თუ ახალი არ მოვიდა
app.put('/api/admin/products/:id/discount', requireAdmin, (req, res) => {
  const d = discVal(req.body.discount);
  const cur = _discRow.get(req.params.id);
  if (!cur) return res.status(404).json({ error: 'ვერ მოიძებნა' });
  let until = req.body.until === undefined ? (cur.discount_until && cur.discount_until > new Date().toISOString() ? cur.discount_until : null) : untilVal(req.body.until);
  if (until === undefined) return res.status(400).json({ error: 'ვადა წარსულშია ან არასწორია' });
  if (cur.discount > 0 && d !== cur.discount) archiveDisc(cur, d ? 'changed' : 'removed');
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE products SET discount = ?, discount_until = ?, discount_group = NULL, discount_from = CASE WHEN ? > 0 THEN (CASE WHEN discount_from > ? THEN discount_from WHEN discount > 0 AND discount = ? THEN COALESCE(discount_from, ?) ELSE ? END) END WHERE id = ?').run(d, d ? until : null, d, nowIso, d, nowIso, nowIso, req.params.id);
  res.json({ ok: true, discount: d, discount_until: d ? until : null });
});

// ჯგუფური ფასდაკლება — მოფილტრულ პროდუქტებზე ერთად (0% = მოხსნა)
app.put('/api/admin/discounts/bulk', requireAdmin, (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))].slice(0, 5000);
  if (!ids.length) return res.status(400).json({ error: 'პროდუქტები არ არის არჩეული' });
  const d = discVal(req.body.discount);
  const until = d ? untilVal(req.body.until) : null;
  if (until === undefined) return res.status(400).json({ error: 'ვადა წარსულშია ან არასწორია' });
  // დაწყება: მომავალი თარიღი = დაგეგმილი; ცარიელი ან წარსული = მაშინვე
  let from = null;
  if (d && req.body.from) { const t = new Date(req.body.from); if (isNaN(t)) return res.status(400).json({ error: 'დაწყების თარიღი არასწორია' }); if (t.getTime() > Date.now()) from = t.toISOString(); }
  if (from && until && from >= until) return res.status(400).json({ error: 'დასრულება დაწყებაზე ადრეა' });
  const group = d ? (String(req.body.group || '').trim().slice(0, 80) || 'ჯგუფური ფასდაკლება') : null;
  const keep = d && req.body.keepExisting;
  const st = db.prepare(`UPDATE products SET discount = ?, discount_until = ?, discount_group = ?, discount_from = ? WHERE id = ?${keep ? ' AND discount = 0' : ''}`);
  let changed = 0;
  const startAt = from || (d ? new Date().toISOString() : null);
  db.transaction(() => { for (const id of ids) {
    const old = _discRow.get(id);
    if (!old || (keep && old.discount > 0)) continue;
    if (old.discount > 0) archiveDisc(old, d ? 'changed' : 'removed');
    changed += st.run(d, until, group, startAt, id).changes;
  } })();
  res.json({ ok: true, changed, skipped: ids.length - changed });
});

// დასრულებული ფასდაკლებების ისტორია
app.get('/api/admin/discounts/history', requireAdmin, (req, res) => {
  sweepDiscounts();
  res.json(db.prepare('SELECT * FROM discount_history ORDER BY ended_at DESC, id DESC LIMIT 1000').all());
});

// მარაგის კორექტირება: შემოსვლა (in) ან ჩამოწერა (out)
app.post('/api/admin/products/:id/stock', requireAdmin, (req, res) => {
  const p = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'ვერ მოიძებნა' });
  const kind = req.body.kind === 'out' ? 'out' : 'in';
  const qty = parseInt(req.body.qty, 10);
  if (!(qty > 0 && qty <= 100000)) return res.status(400).json({ error: 'რაოდენობა უნდა იყოს დადებითი რიცხვი' });
  const cur = p.stock ?? 0, free = cur - reservedOf(p.id);
  const reason = kind === 'out' ? String(req.body.reason || '') : null;
  if (kind === 'out' && !OUT_REASONS.includes(reason)) return res.status(400).json({ error: 'მიუთითე ჩამოწერის მიზეზი' });
  if (kind === 'out' && qty > free) return res.status(400).json({ error: `ჩამოსაწერად თავისუფალი მარაგი მხოლოდ ${Math.max(0, free)} ცალია${free < cur ? ` (${cur - free} დაჯავშნილია)` : ''}` });
  const next = kind === 'in' ? cur + qty : cur - qty;
  db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(next, p.id);
  logMove(p.id, kind, kind === 'in' ? qty : -qty, String(req.body.note || '').slice(0, 120) || null, null, undefined, false, reason);
  res.json({ ok: true, stock: next });
});
// მასობრივი მოქმედებები მოფილტრულ პროდუქტებზე: ხილვადობა / ფასის ცვლილება
app.put('/api/admin/bulk/products', requireAdmin, (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))].slice(0, 5000);
  if (!ids.length) return res.status(400).json({ error: 'პროდუქტები არ არის არჩეული' });
  const a = req.body.action;
  if (a === 'visible') {
    const st = db.prepare('UPDATE products SET active = ? WHERE id = ?'); let n = 0;
    db.transaction(() => { for (const id of ids) n += st.run(req.body.value ? 1 : 0, id).changes; })();
    return res.json({ ok: true, changed: n });
  }
  if (a === 'price') {
    const mode = req.body.mode === 'fix' ? 'fix' : 'pct', amt = Number(req.body.amount), step = [0, 0.1, 0.5, 1].includes(Number(req.body.round)) ? Number(req.body.round) : 0;
    if (!isFinite(amt) || amt === 0 || Math.abs(amt) > (mode === 'pct' ? 500 : 100000)) return res.status(400).json({ error: 'ცვლილება არასწორია' });
    const get = db.prepare('SELECT id, price FROM products WHERE id = ?'), st = db.prepare('UPDATE products SET price = ? WHERE id = ?');
    const rows = [];
    for (const id of ids) { const p = get.get(id); if (!p) continue;
      let np = mode === 'pct' ? p.price * (1 + amt / 100) : p.price + amt;
      np = step ? Math.round(np / step) * step : Math.round(np * 100) / 100;
      np = Math.max(0, Math.round(np * 100) / 100);
      if (np !== p.price) rows.push([np, id]); }
    db.transaction(() => rows.forEach(r => st.run(...r)))();
    return res.json({ ok: true, changed: rows.length });
  }
  res.status(400).json({ error: 'უცნობი მოქმედება' });
});
// საიტზე განლაგება (Merchandising): მიმდევრობა გადათრევით
app.put('/api/admin/sort/products', requireAdmin, (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger).slice(0, 5000);
  if (!ids.length) return res.status(400).json({ error: 'სია ცარიელია' });
  const st = db.prepare('UPDATE products SET sort = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => st.run((i + 1) * 10, id)))();
  res.json({ ok: true });
});

// ჯგუფური შემოსვლა / ჩამოწერა — ყველა სტრიქონი ერთად (ან არცერთი)
app.post('/api/admin/stock/bulk', requireAdmin, (req, res) => {
  const kind = req.body.kind === 'out' ? 'out' : 'in';
  const note = String(req.body.note || '').trim().slice(0, 120) || null;
  const reason = kind === 'out' ? String(req.body.reason || '') : null;
  if (kind === 'out' && !OUT_REASONS.includes(reason)) return res.status(400).json({ error: 'მიუთითე ჩამოწერის მიზეზი' });
  const sum = new Map();
  for (const it of (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 500)) {
    const id = Number(it && it.id), q = parseInt(it && it.qty, 10);
    if (!Number.isInteger(id)) continue;
    if (!(q > 0 && q <= 100000)) return res.status(400).json({ error: 'რაოდენობა უნდა იყოს დადებითი რიცხვი' });
    let v = null;
    if (kind === 'in' && it.value !== undefined && it.value !== null && it.value !== '') {
      v = Number(it.value);
      if (!(v >= 0 && v <= 1e9)) return res.status(400).json({ error: 'ღირებულება არასწორია', id });
    }
    const o = sum.get(id) || { q: 0, v: 0, vKnown: true };
    o.q += q; if (v === null) o.vKnown = false; else o.v += v;
    sum.set(id, o);
  }
  if (!sum.size) return res.status(400).json({ error: 'პროდუქტი არ არის არჩეული' });
  const get = db.prepare('SELECT id, name, stock, cost FROM products WHERE id = ?');
  const rows = [];
  for (const [id, o] of sum) {
    const p = get.get(id);
    if (!p) return res.status(404).json({ error: 'პროდუქტი ვერ მოიძებნა', id });
    const cur = p.stock ?? 0, q = o.q;
    const free = cur - reservedOf(id);
    if (kind === 'out' && q > free) return res.status(400).json({ error: `„${p.name}“ — თავისუფალი მარაგი მხოლოდ ${Math.max(0, free)} ცალია`, id });
    let cost = p.cost, value;
    if (kind === 'in') {
      // ღირებულება არ მიუთითეს → შემოდის არსებული საშუალო თვითღირებულებით
      value = o.vKnown ? o.v : (p.cost !== null ? q * p.cost : null);
      if (value !== null) {
        const curVal = p.cost !== null ? Math.max(0, cur) * p.cost : 0, base = p.cost !== null ? Math.max(0, cur) : 0;
        cost = Math.round((curVal + value) / (base + q) * 10000) / 10000;
      }
    } else value = p.cost !== null ? -q * p.cost : null;
    rows.push({ id, q, next: kind === 'in' ? cur + q : cur - q, cost, value: value === null ? null : Math.round(value * 100) / 100, priced: kind === 'in' && o.vKnown });
  }
  const up = db.prepare('UPDATE products SET stock = ?, cost = ? WHERE id = ?');
  db.transaction(() => rows.forEach(r => { up.run(r.next, r.cost, r.id); logMove(r.id, kind, kind === 'in' ? r.q : -r.q, note || (kind === 'in' ? 'ჯგუფური შემოსვლა' : 'ჯგუფური ჩამოწერა'), null, r.value, kind === 'in' && r.priced, reason); }))();
  res.json({ ok: true, changed: rows.length, qty: rows.reduce((a, r) => a + r.q, 0), value: Math.round(rows.reduce((a, r) => a + Math.abs(r.value || 0), 0) * 100) / 100 });
});
// მოძრაობის ბარათი: ყველა მოძრაობა (ან ერთი პროდუქტის), მიმდინარე ნაშთით და ღირებულებით
app.get('/api/admin/stock/card', requireAdmin, (req, res) => {
  const pid = req.query.product ? Number(req.query.product) : null;
  const from = req.query.from || null, to = req.query.to || null, kind = ['in', 'out', 'sale', 'set', 'ret', 'unp'].includes(req.query.kind) ? req.query.kind : null;
  const all = db.prepare(`SELECT m.*, p.code, p.name FROM stock_moves m JOIN products p ON p.id = m.product_id ${pid ? 'WHERE m.product_id = ?' : ''} ORDER BY m.id`).all(...(pid ? [pid] : []));
  const run = new Map();   // product_id → { q, v } (v = null, თუ ღირებულება უცნობია)
  const out = []; let opening = null;
  for (const m of all) {
    let r = run.get(m.product_id);
    if (!r) { r = { q: m.balance !== null ? m.balance - m.qty : 0, v: 0 }; run.set(m.product_id, r); if (r.q > 0) r.v = null; }
    const before = { q: r.q, v: r.v };
    r.q += m.qty; r.v = r.v === null || m.value === null ? (r.q <= 0 ? 0 : null) : Math.round((r.v + m.value) * 100) / 100;
    if (r.q <= 0 && r.v !== null && Math.abs(r.v) < 0.05) r.v = 0;
    const d = m.created_at;
    if (from && d < from) { if (pid) opening = { q: r.q, v: r.v }; continue; }
    if (to && d >= to) continue;
    if (pid && opening === null) opening = before;
    if (kind && (kind === 'unp' ? !(m.qty > 0 && !m.priced && (m.kind === 'in' || m.kind === 'set')) : m.kind !== kind)) continue;
    out.push({ id: m.id, created_at: d, kind: m.kind, qty: m.qty, value: m.value, priced: m.priced, note: m.note, reason: m.reason, order_id: m.order_id,
      product_id: m.product_id, code: m.code, name: m.name, bal_q: r.q, bal_v: r.v });
  }
  const rows = out.reverse().slice(0, 3000);
  if (pid && !all.length) { const pr = db.prepare('SELECT stock, cost FROM products WHERE id = ?').get(pid); opening = { q: pr ? (pr.stock ?? 0) : 0, v: pr && pr.cost !== null && pr.stock ? Math.round(pr.stock * pr.cost * 100) / 100 : null }; }
  res.json({ rows, opening: pid ? opening : null, total: out.length });
});

// შემოსვლები (ფასით / ფასის გარეშე) — თვითღირებულების კორექტირებისთვის
const LATER_OUTS = db.prepare('SELECT COUNT(*) AS n FROM stock_moves WHERE product_id = ? AND id > ? AND qty < 0');
app.get('/api/admin/stock/receipts', requireAdmin, (req, res) => {
  const unp = req.query.filter !== 'all';
  const rows = db.prepare(`SELECT m.id, m.product_id, m.kind, m.qty, m.value, m.priced, m.note, m.created_at, p.code, p.name, p.cost
    FROM stock_moves m JOIN products p ON p.id = m.product_id
    WHERE m.qty > 0 AND m.kind IN ('in','set') ${unp ? 'AND m.priced = 0' : ''} ORDER BY m.id DESC LIMIT 500`).all();
  rows.forEach(r => { r.laterOuts = LATER_OUTS.get(r.product_id, r.id).n; });
  res.json(rows);
});
// შემოსვლის ფასის მითითება / შესწორება
app.put('/api/admin/stock/moves/:id', requireAdmin, (req, res) => {
  const m = db.prepare('SELECT id, product_id, qty, kind FROM stock_moves WHERE id = ?').get(req.params.id);
  if (!m || !(m.qty > 0)) return res.status(404).json({ error: 'შემოსვლა ვერ მოიძებნა' });
  const raw = req.body.value, clear = raw === null || raw === '';
  const v = clear ? null : Number(raw);
  if (!clear && !(v >= 0 && v <= 1e9)) return res.status(400).json({ error: 'ღირებულება არასწორია' });
  db.prepare('UPDATE stock_moves SET value = ?, priced = ? WHERE id = ?').run(clear ? null : Math.round(v * 100) / 100, clear ? 0 : 1, m.id);
  const laterOuts = LATER_OUTS.get(m.product_id, m.id).n;
  // შემდეგ ჩამოწერები არ არის → მაშინვე ვითვლით; არის → ვნიშნავთ და ადმინს ვეკითხებით
  if (laterOuts) db.prepare('UPDATE products SET cost_dirty = 1 WHERE id = ?').run(m.product_id); else recalcCost(m.product_id);
  res.json({ ok: true, laterOuts, product_id: m.product_id });
});
// თვითღირებულების გადათვლა (ids — ცალკეული; ცარიელი — ყველა)
app.post('/api/admin/stock/recalc', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body.ids) && req.body.ids.length ? req.body.ids.map(Number).filter(Number.isInteger)
    : db.prepare('SELECT DISTINCT product_id AS id FROM stock_moves').all().map(r => r.id);
  let moves = 0;
  db.transaction(() => { for (const id of ids) moves += recalcCost(id); })();
  res.json({ ok: true, products: ids.length, moves });
});
app.get('/api/admin/products/:id/moves', requireAdmin, (req, res) => {
  res.json({ rows: db.prepare('SELECT * FROM stock_moves WHERE product_id = ? ORDER BY id DESC LIMIT 30').all(req.params.id) });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- admin: orders ----------
app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  rows.forEach(r => r.items = JSON.parse(r.items || '[]'));
  res.json(rows);
});

// სტატუსი → მარაგი: „დასრულდა“ = ჩამოწერა (გაყიდვა), „გაუქმდა“ = ჯავშნის მოხსნა, დანარჩენი = დაჯავშნილი
const ORDER_SOLD = 'დასრულდა', ORDER_CANCEL = 'გაუქმდა';
const stateFor = st => st === ORDER_SOLD ? 'sold' : st === ORDER_CANCEL ? 'rel' : 'res';
// შეკვეთის სტატუსის შეცვლა (ადმინიდან და მიწოდების სისტემიდან) — აბრუნებს { ok, stock_state } ან { error, code }
function setOrderStatus(id, statusIn) {
  const o = db.prepare('SELECT id, code, stock_state FROM orders WHERE id = ?').get(id);
  if (!o) return { error: 'შეკვეთა ვერ მოიძებნა', code: 404 };
  const status = String(statusIn || 'new').slice(0, 40);
  const from = o.stock_state, to = from === 'legacy' ? 'legacy' : stateFor(status);
  const items = db.prepare('SELECT product_id, qty FROM order_stock WHERE order_id = ?').all(o.id);
  if (to === 'sold' && from !== 'sold') {
    for (const it of items) { const p = db.prepare('SELECT name, stock FROM products WHERE id = ?').get(it.product_id);
      if (p && p.stock !== null && p.stock < it.qty) return { error: `ჩამოსაწერად მარაგში აღარ არის: ${p.name} (${p.stock} ც.)`, code: 400 }; }
  }
  db.transaction(() => {
    db.prepare('UPDATE orders SET status = ?, stock_state = ? WHERE id = ?').run(status, to, o.id);
    // გაყიდვის თარიღი: „დასრულდა“ → ახლა (თუ ჯერ არ ჰქონდა); სხვა სტატუსი → იშლება
    if (status === ORDER_SOLD) db.prepare('UPDATE orders SET sold_at = COALESCE(sold_at, ?) WHERE id = ?').run(new Date().toISOString().replace('T', ' ').slice(0, 16), o.id);
    else db.prepare('UPDATE orders SET sold_at = NULL WHERE id = ?').run(o.id);
    if (from === to || to === 'legacy') return;
    const upd = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL');
    if (to === 'sold') for (const it of items) { upd.run(-it.qty, it.product_id); logMove(it.product_id, 'sale', -it.qty, 'შეკვეთა ' + (o.code || '#' + o.id), o.id); }
    if (from === 'sold') for (const it of items) { upd.run(it.qty, it.product_id); logMove(it.product_id, 'ret', it.qty, 'დაბრუნება · შეკვეთა ' + (o.code || '#' + o.id), o.id); }
  })();
  try { Delivery.onOrderStatus(o.id, status); } catch (e) { console.error('delivery sync:', e.message); }
  return { ok: true, stock_state: to };
}
app.put('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const r = setOrderStatus(req.params.id, req.body.status);
  if (r.error) return res.status(r.code || 400).json({ error: r.error });
  res.json(r);
});

/* ---------- ფინანსები: გაყიდვები (შემადგენლობით) + თვითღირებულება + ჩამოწერები ----------
   შემოსავალი აღიარდება გაყიდვის თარიღით (sold_at = სტატუსი „დასრულდა“).
   თვითღირებულება: შეკვეთის „გაყიდვის“ მოძრაობებიდან (საშუალო შეწონილი იმ მომენტში);
   აღურიცხავ პროდუქტზე — მიმდინარე თვითღირებულება × რაოდენობა; უცნობი → known = false. */
const toIso = v => { if (!v) return null; const t = String(v); return t.includes('T') ? t : t.replace(' ', 'T') + ':00Z'; };
const fromIsoToOrderFmt = v => { const d = new Date(v); return isNaN(d) ? null : d.toISOString().replace('T', ' ').slice(0, 16); };
app.get('/api/admin/finance', requireAdmin, (req, res) => {
  const fromO = req.query.from ? fromIsoToOrderFmt(req.query.from) : null, toO = req.query.to ? fromIsoToOrderFmt(req.query.to) : null;
  const fromI = req.query.from ? new Date(req.query.from).toISOString() : null, toI = req.query.to ? new Date(req.query.to).toISOString() : null;
  const prods = new Map(db.prepare('SELECT id, type, name, price, cost FROM products').all().map(p => [p.id, p]));
  const byName = new Map(); for (const p of prods.values()) byName.set(p.type + '|' + p.name, p);
  const moveCost = db.prepare("SELECT product_id, -SUM(value) AS v, -SUM(qty) AS q, SUM(value IS NULL) AS nul FROM stock_moves WHERE order_id = ? AND kind IN ('sale','ret') GROUP BY product_id");
  const orders = db.prepare(`SELECT id, code, created_at, sold_at, items, discount, coupon, subtotal, total FROM orders
    WHERE sold_at IS NOT NULL AND (? IS NULL OR sold_at >= ?) AND (? IS NULL OR sold_at < ?) ORDER BY sold_at`).all(fromO, fromO, toO, toO);
  const sales = [];
  for (const o of orders) {
    let items = []; try { items = JSON.parse(o.items || '[]'); } catch (e) {}
    const parts = [];
    for (const it of items) {
      if (!(it.qty > 0) || (it.unit < 0)) continue; // კუპონის სტრიქონი → ცალკე (discount)
      const qty = it.qty;
      if (Array.isArray(it.parts)) { for (const x of it.parts) parts.push({ pid: x.id, type: x.type, name: x.name, qty, rev: Math.round(x.unit * qty * 100) / 100, gift: !!it.gift,
        pdisc: x.base > x.unit && !it.gift ? Math.round((x.base - x.unit) * qty * 100) / 100 : 0, baseKnown: x.base !== undefined }); continue; }
      // ძველი შეკვეთა: შემადგენლობა სახელებით, შემოსავალი — მიმდინარე ფასების პროპორციით (შეფასებითი)
      const names = [['plant', it.plant], ['pot', it.pot], ['pkg', it.pkg], ...((it.extras || []).map(n => ['extra', n]))].filter(x => x[1]);
      const found = names.map(([t, n]) => byName.get(t + '|' + n) || { id: null, type: t, name: n, price: 0 });
      const sumP = found.reduce((a, p) => a + (p.price || 0), 0);
      found.forEach(p => parts.push({ pid: p.id, type: p.type, name: p.name, qty, est: true, gift: !!it.gift,
        rev: Math.round((it.lineTotal || 0) * (sumP ? (p.price || 0) / sumP : 1 / found.length) * 100) / 100 }));
    }
    // თვითღირებულება პროდუქტის მიხედვით, შემდეგ ნაწილებზე რაოდენობის პროპორციით
    const mc = new Map(moveCost.all(o.id).map(r => [r.product_id, r]));
    const qBy = {}; parts.forEach(x => { if (x.pid) qBy[x.pid] = (qBy[x.pid] || 0) + x.qty; });
    for (const x of parts) {
      const m = x.pid && mc.get(x.pid), p = x.pid && prods.get(x.pid);
      if (m && m.q > 0 && !m.nul) { x.cost = Math.round(m.v * x.qty / qBy[x.pid] * 100) / 100; x.known = true; }
      else if (p && p.cost !== null && p.cost !== undefined) { x.cost = Math.round(p.cost * x.qty * 100) / 100; x.known = true; x.costEst = true; }
      else { x.cost = 0; x.known = false; }
    }
    sales.push({ id: o.id, code: o.code || '#' + o.id, at: toIso(o.sold_at), discount: o.discount || 0, coupon: o.coupon || '', parts });
  }
  const writeoffs = db.prepare(`SELECT m.created_at AS at, m.product_id AS pid, p.type, p.name, -m.qty AS qty, m.value, m.reason
    FROM stock_moves m LEFT JOIN products p ON p.id = m.product_id
    WHERE m.kind = 'out' AND (? IS NULL OR m.created_at >= ?) AND (? IS NULL OR m.created_at < ?) ORDER BY m.id`).all(fromI, fromI, toI, toI)
    .map(w => ({ ...w, value: w.value === null ? null : Math.abs(w.value), known: w.value !== null, reason: w.reason || 'მიზეზის გარეშე' }));
  // ღია (ჯერ გაუყიდავი) შეკვეთები — ინფორმაციისთვის
  const open = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS v FROM orders WHERE stock_state = 'res'").get();
  res.json({ sales, writeoffs, open });
});

// ზოგადი xlsx: ადმინის ეკრანზე ნაჩვენები ცხრილი (rows = [[...], ...])
app.post('/api/admin/xlsx', requireAdmin, (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 20000).map(r => (Array.isArray(r) ? r.slice(0, 200).map(v => typeof v === 'number' ? v : String(v ?? '').slice(0, 500)) : [])) : [];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 40 }, ...Array(Math.max(0, ...rows.map(r => r.length)) - 1).fill({ wch: 13 })];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, String(req.body.name || 'ცხრილი').replace(/[\\/?*\[\]:]/g, '').slice(0, 31) || 'ცხრილი');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
});

app.get('/api/admin/orders/export.xlsx', requireAdmin, (req, res) => {
  // პერიოდი (ISO საზღვრები) → created_at-ის ფორმატი „YYYY-MM-DD HH:MM“ (UTC)
  const fmt = v => { const d = new Date(v); return isNaN(d) ? null : d.toISOString().replace('T', ' ').slice(0, 16); };
  const from = req.query.from ? fmt(req.query.from) : null, to = req.query.to ? fmt(req.query.to) : null;
  const rows = db.prepare('SELECT * FROM orders WHERE (? IS NULL OR created_at >= ?) AND (? IS NULL OR created_at < ?) ORDER BY id DESC').all(from, from, to, to);
  const data = rows.map(r => {
    const items = JSON.parse(r.items || '[]');
    const itemsStr = items.map(i => `${i.label} ×${i.qty} (₾${i.lineTotal})`).join('\n');
    const qtyTotal = items.reduce((a, i) => a + i.qty, 0);
    return {
      'ID': r.code || r.id,
      'თარიღი': r.created_at,
      'სახელი': r.customer_name,
      'ტელეფონი': r.phone,
      'იმეილი': r.email,
      'მისამართი': r.address,
      'ნივთები': itemsStr,
      'რაოდენობა': qtyTotal,
      'ჯამი (₾)': r.total,
      'ფასდაკლება (₾)': r.discount || 0,
      'კუპონი': r.coupon || '',
      'სტატუსი': r.status
    };
  });
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    { wch: 5 }, { wch: 17 }, { wch: 18 }, { wch: 15 }, { wch: 24 },
    { wch: 28 }, { wch: 40 }, { wch: 11 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 14 }
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'შეკვეთები');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fname = `shekvetebi_${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.setHeader('Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

// ---------- static + pages ----------
app.use(express.static(path.join(__dirname, 'public')));
// ---------- საიტის ინფორმაცია (კონტაქტი, ჩვენს შესახებ, ჩატი) ----------
const SITE_DEFAULT = {
  phone: '', whatsapp: '', messenger: '', email: '', address: 'თბილისი', hours: 'ყოველდღე 10:00–20:00',
  about: 'სუკულა — პატარა ყვავილების სტუდია თბილისში. ვაგროვებთ სუკულენტებს, კაქტუსებს და სეზონურ ყვავილებს, ვარჩევთ ქოთანს და ვფუთავთ ისე, რომ საჩუქარი მზად იყოს. შენ თავად აწყობ კომპოზიციას — ჩვენ ვზრუნავთ, რომ ცოცხალი და ჯანსაღი ჩაგაბაროთ.',
  freeFrom: 80,
  // მობილურზე არჩევის პანელის გამჭვირვალობა (%)
  pickerAlpha: 65,
  luckStyle: 'drum', // იღბლის პანელის დიზაინი: 'drum' (ბარაბანი), 'candy' (ფერადი ბორბლები), 'random' (ყოველ შესვლაზე შემთხვევით) ან 'classic' (ძველი)
  // მინიმალური შეკვეთა (₾, ფასდაკლებების შემდეგ, კუპონამდე); 0 = არ არის
  minOrder: 0,
  // ბანერი კონფიგურატორის ქვეშ
  bnOn: true,
  // იღბლის პანელის თამაშები (ჩართული / გამორთული)
  games: { quiz: true, slot: true, catch: true, memory: false, pipes: false },
  bnTitle: 'დაიჭირე ფასდაკლება', bnCta: 'ითამაშე', bnLink: 'game', bnImg: ''
};
function siteCfg() {
  const r = db.prepare("SELECT value FROM meta WHERE key = 'site_cfg'").get();
  let v = {}; try { v = r ? JSON.parse(r.value) : {}; } catch (e) {}
  const c = Object.assign({}, SITE_DEFAULT, v);
  c.games = Object.assign({}, SITE_DEFAULT.games, v.games || {});
  // ძველი ნაგულისხმევი ტექსტები → ახალი
  if (!c.bnTitle || c.bnTitle === 'ითამაშე და მოიგე დამატებითი ფასდაკლება') c.bnTitle = SITE_DEFAULT.bnTitle;
  if (!c.bnCta || c.bnCta === 'სცადე იღბალი') c.bnCta = SITE_DEFAULT.bnCta;
  return c;
}
app.get('/api/site', (req, res) => res.json(siteCfg()));
app.get('/api/admin/site', requireAdmin, (req, res) => res.json(siteCfg()));
app.put('/api/admin/site', requireAdmin, (req, res) => {
  const b = req.body || {}, c = siteCfg();
  for (const k of ['phone', 'whatsapp', 'messenger', 'email', 'address', 'hours']) if (b[k] !== undefined) c[k] = String(b[k]).trim().slice(0, 160);
  if (b.about !== undefined) c.about = String(b.about).trim().slice(0, 2000);
  if (b.freeFrom !== undefined) { const n = Number(b.freeFrom); if (Number.isFinite(n) && n >= 0) c.freeFrom = n; }
  if (b.pickerAlpha !== undefined) { const n = Number(b.pickerAlpha); if (Number.isFinite(n) && n >= 0 && n <= 95) c.pickerAlpha = Math.round(n); }
  if (b.luckStyle !== undefined && ['drum', 'candy', 'classic', 'random'].includes(String(b.luckStyle))) c.luckStyle = String(b.luckStyle);
  if (b.minOrder !== undefined) { const n = Number(b.minOrder); if (Number.isFinite(n) && n >= 0) c.minOrder = Math.round(n * 100) / 100; }
  if (b.games && typeof b.games === 'object') for (const g of Object.keys(SITE_DEFAULT.games)) if (b.games[g] !== undefined) c.games[g] = b.games[g] === true || b.games[g] === 'true';
  if (b.bnOn !== undefined) c.bnOn = !!b.bnOn && b.bnOn !== 'false';
  if (b.bnTitle !== undefined) c.bnTitle = String(b.bnTitle).trim().slice(0, 120);
  if (b.bnCta !== undefined) c.bnCta = String(b.bnCta).trim().slice(0, 60);
  if (b.bnLink !== undefined) { const v = String(b.bnLink).trim().slice(0, 300); if (/^(game|discounts|about|plant|pot|pkg)$/.test(v) || /^https?:\/\//i.test(v) || v === '') c.bnLink = v; }
  if (b.bnImg !== undefined) { const v = String(b.bnImg).trim().slice(0, 500); if (v === '' || /^https?:\/\//i.test(v) || /^\/[\w\-./]+$/.test(v)) c.bnImg = v; }
  db.prepare("INSERT INTO meta (key,value) VALUES ('site_cfg', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));
  res.json(c);
});

// ---------- უკუკავშირი ----------
db.exec(`CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, name TEXT, contact TEXT, rating INTEGER,
  message TEXT NOT NULL, ip TEXT, status TEXT NOT NULL DEFAULT 'new'
)`);
if (!db.prepare('PRAGMA table_info(feedback)').all().some(c => c.name === 'ratings')) db.exec('ALTER TABLE feedback ADD COLUMN ratings TEXT');
const FB_QS = ['quality', 'delivery', 'site', 'service'];
app.post('/api/feedback', (req, res) => {
  const b = req.body || {};
  const ratings = {};
  if (b.ratings && typeof b.ratings === 'object') for (const k of FB_QS) { const v = Math.round(Number(b.ratings[k])); if (v >= 1 && v <= 5) ratings[k] = v; }
  const rv = Object.values(ratings);
  if (rv.length && !(Number(b.rating) >= 1)) b.rating = rv.reduce((a, c) => a + c, 0) / rv.length;
  let message = String(b.message || '').trim().slice(0, 2000);
  if (message.length < 3 && rv.length) message = '';
  else if (message.length < 3) return res.status(400).json({ error: 'დაწერე შეტყობინება' });
  if (String(b.website || '')) return res.json({ ok: true });                     // ბოტების ხაფანგი
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  if (db.prepare('SELECT COUNT(*) c FROM feedback WHERE ip = ? AND created_at > ?').get(req.ip, hourAgo).c >= 5)
    return res.status(429).json({ error: 'ძალიან ბევრი შეტყობინება. სცადე მოგვიანებით' });
  const rating = Math.round(Number(b.rating));
  db.prepare('INSERT INTO feedback (created_at, name, contact, rating, message, ip, ratings) VALUES (?,?,?,?,?,?,?)')
    .run(new Date().toISOString(), String(b.name || '').trim().slice(0, 80) || null, String(b.contact || '').trim().slice(0, 120) || null,
      rating >= 1 && rating <= 5 ? rating : null, message, req.ip, rv.length ? JSON.stringify(ratings) : null);
  res.json({ ok: true });
});
app.get('/api/admin/feedback', requireAdmin, (req, res) => {
  res.json({ rows: db.prepare('SELECT id, created_at, name, contact, rating, ratings, message, status FROM feedback ORDER BY id DESC LIMIT 300').all() });
});
app.put('/api/admin/feedback/:id', requireAdmin, (req, res) => {
  const st = ['new', 'done'].includes(req.body.status) ? req.body.status : 'done';
  db.prepare('UPDATE feedback SET status = ? WHERE id = ?').run(st, req.params.id);
  res.json({ ok: true });
});

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/courier', (req, res) => res.sendFile(path.join(__dirname, 'public', 'courier.html')));

app.listen(PORT, () => {
  console.log(`\n🌱 სუკულა გაეშვა: http://localhost:${PORT}`);
  console.log(`   ადმინი:        http://localhost:${PORT}/admin\n`);
});
