const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'shop.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  type    TEXT    NOT NULL,            -- 'plant' | 'pot' | 'pkg'
  name    TEXT    NOT NULL,
  price   REAL    NOT NULL DEFAULT 0,
  shape   TEXT,                        -- plant/pkg style key
  color   TEXT,                        -- pot color (hex)
  attrs   TEXT    DEFAULT '{}',        -- JSON (plant specs: h/light/water)
  active  INTEGER NOT NULL DEFAULT 1,
  sort    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT    NOT NULL,
  customer_name TEXT    NOT NULL,
  phone         TEXT,
  email         TEXT,
  address       TEXT,
  total         REAL    NOT NULL,
  items         TEXT    NOT NULL,      -- JSON array
  status        TEXT    NOT NULL DEFAULT 'new'
);
`);

// ---- seed defaults on first run ----
const count = db.prepare('SELECT COUNT(*) c FROM products').get().c;
if (count === 0) {
  const ins = db.prepare(
    `INSERT INTO products (type,name,price,shape,color,attrs,active,sort)
     VALUES (@type,@name,@price,@shape,@color,@attrs,1,@sort)`
  );
  const seed = [
    { type:'plant', name:'ექევერია',        price:15, shape:'echeveria', color:null, attrs:JSON.stringify({h:'12 სმ',light:'მკვეთრი',water:'იშვიათი'}),     sort:1 },
    { type:'plant', name:'კაქტუსი',          price:18, shape:'cactus',    color:null, attrs:JSON.stringify({h:'18 სმ',light:'მკვეთრი',water:'ძ. იშვიათი'}),  sort:2 },
    { type:'plant', name:'ალოე',             price:22, shape:'aloe',      color:null, attrs:JSON.stringify({h:'25 სმ',light:'ნათელი',water:'იშვიათი'}),       sort:3 },
    { type:'plant', name:'ზებრა',            price:14, shape:'zebra',     color:null, attrs:JSON.stringify({h:'9 სმ',light:'ნაწ. ჩრდილი',water:'იშვიათი'}),   sort:4 },
    { type:'plant', name:'მარგალიტის ძაფი',  price:25, shape:'pearls',    color:null, attrs:JSON.stringify({h:'30 სმ ↓',light:'ნათელი',water:'ზომიერი'}),     sort:5 },

    { type:'pot', name:'ტერაკოტა',       price:12, shape:'pot', color:'#C77B53', attrs:'{}', sort:1 },
    { type:'pot', name:'თეთრი კერამიკა', price:20, shape:'pot', color:'#F1EFE9', attrs:'{}', sort:2 },
    { type:'pot', name:'შავი მატი',      price:24, shape:'pot', color:'#2C2C2C', attrs:'{}', sort:3 },
    { type:'pot', name:'ბეტონი',         price:28, shape:'pot', color:'#B7B8B1', attrs:'{}', sort:4 },

    { type:'pkg', name:'უბრალო',          price:0,  shape:'plain',   color:null, attrs:'{}', sort:1 },
    { type:'pkg', name:'ქრაფტ შეფუთვა',   price:6,  shape:'kraft',   color:null, attrs:'{}', sort:2 },
    { type:'pkg', name:'სასაჩუქრე ყუთი',  price:14, shape:'premium', color:null, attrs:'{}', sort:3 },
  ];
  const tx = db.transaction(rows => rows.forEach(r => ins.run(r)));
  tx(seed);
  console.log('✓ საწყისი პროდუქტები ჩაიტვირთა ბაზაში');
}

// ---- migrations ----
const cols = db.prepare('PRAGMA table_info(products)').all().map(c => c.name);
if (!cols.includes('image'))      db.exec('ALTER TABLE products ADD COLUMN image BLOB');
if (!cols.includes('image_type')) db.exec('ALTER TABLE products ADD COLUMN image_type TEXT');
if (!cols.includes('image_v'))    db.exec('ALTER TABLE products ADD COLUMN image_v INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
if (!cols.includes('stock')) db.exec('ALTER TABLE products ADD COLUMN stock INTEGER'); // NULL = შეუზღუდავი
if (!cols.includes('code')) db.exec('ALTER TABLE products ADD COLUMN code INTEGER'); // 1001… / 2001… / 3001…
if (!cols.includes('discount')) db.exec('ALTER TABLE products ADD COLUMN discount INTEGER NOT NULL DEFAULT 0'); // ფასდაკლება %
if (!cols.includes('discount_until')) db.exec('ALTER TABLE products ADD COLUMN discount_until TEXT'); // ვადა (ISO, UTC); NULL = უვადო
if (!cols.includes('discount_from')) db.exec('ALTER TABLE products ADD COLUMN discount_from TEXT'); // დაწყება (ISO, UTC); NULL = მაშინვე
if (!cols.includes('discount_group')) db.exec('ALTER TABLE products ADD COLUMN discount_group TEXT'); // ჯგუფური ფასდაკლების სახელი; NULL = ინდივიდუალური
if (!cols.includes('cost')) db.exec('ALTER TABLE products ADD COLUMN cost REAL'); // საშუალო შეწონილი თვითღირებულება 1 ცალზე; NULL = უცნობი
if (!cols.includes('cost_dirty')) db.exec('ALTER TABLE products ADD COLUMN cost_dirty INTEGER NOT NULL DEFAULT 0'); // 1 = შემოსვლის ფასი შეიცვალა, ჩამოწერები გადასათვლელია
db.exec(`CREATE TABLE IF NOT EXISTS discount_history (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, code INTEGER, name TEXT, discount INTEGER, grp TEXT, started_at TEXT, ended_at TEXT, reason TEXT)`); // დასრულებული ფასდაკლებები

function migrateOnce(key, fn) {
  if (db.prepare('SELECT 1 FROM meta WHERE key = ?').get(key)) return;
  db.transaction(() => { fn(); db.prepare('INSERT INTO meta (key,value) VALUES (?,?)').run(key, new Date().toISOString()); })();
}

// ყვავილები და ვაზები (ერთხელ ემატება; ადმინში წაშლის შემდეგ აღარ ბრუნდება)
migrateOnce('add_flowers_vases', () => {
  const has = db.prepare('SELECT 1 FROM products WHERE type = ? AND name = ?');
  const ins = db.prepare(
    `INSERT INTO products (type,name,price,shape,color,attrs,active,sort)
     VALUES (@type,@name,@price,@shape,@color,@attrs,1,@sort)`
  );
  const flower = { light: 'ნათელი', water: 'ყოველდღე' };
  [
    { type:'plant', name:'პიონები',        price:45, shape:'peony',     color:null, attrs:JSON.stringify({h:'40 სმ',...flower}), sort:10 },
    { type:'plant', name:'რანუნკულუსი',    price:38, shape:'ranunculus',color:null, attrs:JSON.stringify({h:'35 სმ',...flower}), sort:11 },
    { type:'plant', name:'მინდვრის მიქსი', price:32, shape:'wildmix',   color:null, attrs:JSON.stringify({h:'45 სმ',...flower}), sort:12 },
    { type:'pot',   name:'კერამიკული ვაზა', price:18, shape:'vase',     color:'#ECEAE4', attrs:'{}', sort:10 },
    { type:'pot',   name:'ქრაფტ ვაზა',      price:6,  shape:'vase',     color:'#C9A87C', attrs:'{}', sort:11 },
  ].forEach(r => { if (!has.get(r.type, r.name)) ins.run(r); });
});

// „რომელი ყვავილი ხარ?“ თამაშის ტეგები (ერთხელ; არსებულ ტეგებს არ ეხება)
migrateOnce('quiz_tags_v1', () => {
  const { PRODUCT_TAGS } = require('./public/quiz-data.js');
  const rows = db.prepare('SELECT id,name,attrs FROM products').all();
  const upd = db.prepare('UPDATE products SET attrs = ? WHERE id = ?');
  for (const r of rows) {
    const a = JSON.parse(r.attrs || '{}');
    if (a.quiz || !PRODUCT_TAGS[r.name]) continue;
    a.quiz = PRODUCT_TAGS[r.name];
    upd.run(JSON.stringify(a), r.id);
  }
});

// პროდუქტის „ტიპი“ (attrs.cat): მცენარე — სუკულენტი/კაქტუსი/თაიგული, ქოთანი — მასალა
migrateOnce('product_cat_v1', () => {
  const CAT = { echeveria: 'სუკულენტი', aloe: 'სუკულენტი', zebra: 'სუკულენტი', pearls: 'სუკულენტი', cactus: 'კაქტუსი',
    peony: 'თაიგული', ranunculus: 'თაიგული', wildmix: 'თაიგული', plain: 'უბრალო', kraft: 'ქრაფტი', premium: 'სასაჩუქრე ყუთი' };
  const POT = { 'ტერაკოტა': 'თიხა', 'თეთრი კერამიკა': 'კერამიკა', 'შავი მატი': 'კერამიკა', 'ბეტონი': 'ბეტონი', 'კერამიკული ვაზა': 'კერამიკა', 'ქრაფტ ვაზა': 'ქაღალდი' };
  const upd = db.prepare('UPDATE products SET attrs = ? WHERE id = ?');
  for (const r of db.prepare('SELECT id, type, name, shape, attrs FROM products').all()) {
    const a = JSON.parse(r.attrs || '{}');
    if (a.cat) continue;
    a.cat = r.type === 'pot' ? (POT[r.name] || '') : (CAT[r.shape] || '');
    if (a.cat) upd.run(JSON.stringify(a), r.id);
  }
});

// დამატებები (ბარათი, შოკოლადი, სანთელი, ბუშტი) — ერთხელ ემატება
migrateOnce('add_extras_v1', () => {
  const ins = db.prepare("INSERT INTO products (type,name,price,shape,attrs,active,sort) VALUES ('extra',?,?,?,?,1,?)");
  [['მისალოცი ბარათი', 3, 'card', 'ბარათი'], ['შოკოლადის ყუთი', 9, 'choco', 'ტკბილეული'], ['არომატული სანთელი', 12, 'candle', 'სანთელი'], ['გულის ფორმის ბუშტი', 5, 'balloon', 'ბუშტი']]
    .forEach(([n, pr, sh, cat], i) => ins.run(n, pr, sh, JSON.stringify({ cat }), i + 1));
});

// პროდუქტის კოდი: მცენარე 1001…, ქოთანი 2001…, შეფუთვა 3001… (ცარიელებს ერთხელ ვანიჭებთ, ყოველ გაშვებაზე ვამოწმებთ)
const CODE_BASE = { plant: 1000, pot: 2000, pkg: 3000, extra: 4000 };
function nextCode(type) {
  const m = db.prepare('SELECT MAX(code) m FROM products WHERE type = ?').get(type).m;
  return Math.max(m || 0, CODE_BASE[type] || 9000) + 1;
}
db.transaction(() => {
  for (const r of db.prepare('SELECT id, type FROM products WHERE code IS NULL ORDER BY type, sort, id').all())
    db.prepare('UPDATE products SET code = ? WHERE id = ?').run(nextCode(r.type), r.id);
})();
db.nextCode = nextCode;

// შეკვეთის კოდი: SK-YYYYMMDD-NNNN (დღიური რიგითი)
{ const oc = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
  if (!oc.includes('code')) db.exec('ALTER TABLE orders ADD COLUMN code TEXT');
  // მარაგის მდგომარეობა: res = დაჯავშნილი, sold = ჩამოწერილი (გაყიდული), rel = გათავისუფლებული; legacy = ძველი (უკვე ჩამოწერილი)
  if (!oc.includes('stock_state')) { db.exec("ALTER TABLE orders ADD COLUMN stock_state TEXT"); db.exec("UPDATE orders SET stock_state = 'legacy'"); }
  // გაყიდვის თარიღი (ფინანსებისთვის): როცა სტატუსი „დასრულდა“ გახდა; ძველებზე — შეკვეთის თარიღი
  if (!oc.includes('sold_at')) { db.exec('ALTER TABLE orders ADD COLUMN sold_at TEXT'); db.exec("UPDATE orders SET sold_at = created_at WHERE status = 'დასრულდა'"); } }
db.exec('CREATE TABLE IF NOT EXISTS order_stock (order_id INTEGER NOT NULL, product_id INTEGER NOT NULL, qty INTEGER NOT NULL)');
db.nextOrderCode = (d = new Date()) => {
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const pre = `SK-${ymd}-`;
  const r = db.prepare("SELECT MAX(CAST(substr(code, 13) AS INTEGER)) n FROM orders WHERE code LIKE ?").get(pre + '%');
  return pre + String((r && r.n || 0) + 1).padStart(4, '0');
};
// კუპონის შიდა id: CP-00001 (მხოლოდ ბაზაში)
db.nextCouponCode = () => {
  const r = db.prepare("SELECT MAX(CAST(substr(code, 4) AS INTEGER)) n FROM coupons WHERE code LIKE 'CP-%'").get();
  return 'CP-' + String((r && r.n || 0) + 1).padStart(5, '0');
};

module.exports = db;
