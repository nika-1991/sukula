/* „იპოვე წყვილები“ — სერვერული ლოგიკა.
   დაფა მხოლოდ სერვერზე ინახება: ბრაუზერი ყოველ ბარათს სერვერს ეკითხება (/flip),
   ამიტომ ბრაუზერიდან ბარათების მდებარეობის გაგება ან ქულის გაყალბება შეუძლებელია.
   ქულა, დრო, რეიტინგი და კუპონები მთლიანად აქ ითვლება. */
const crypto = require('crypto');

const DEFAULT_CFG = {
  enabled: true,
  seconds: 60,
  levels: {
    easy:   { label: 'Easy',   cols: 4, rows: 4, pairs: 8,  mult: 1.0 },
    medium: { label: 'Medium', cols: 5, rows: 4, pairs: 10, mult: 1.15 },
    hard:   { label: 'Hard',   cols: 6, rows: 4, pairs: 12, mult: 1.3 }
  },
  points: { pair: 100, streak: 30, streakCap: 120, miss: 10, timeBonus: 10 },
  discounts: { record: 5, globalRecord: 10, top10: 0, first: 0 },
  couponHours: 48,
  minOrder: 30,
  maxDiscount: 30,
  minFlipMs: 140,        // ბოტების წინააღმდეგ: ორ დაჭერას შორის მინიმალური დრო
  maxRunsPerHour: 40     // ერთ მოთამაშეზე / IP-ზე
};

// დამატებითი დახატული ყვავილები (თუ მაღაზიაში საკმარისი მცენარე არ არის)
const EXTRA_FACES = ['x:tulip', 'x:rose', 'x:sunflower', 'x:lavender', 'x:daisy', 'x:orchid', 'x:poppy', 'x:iris'];

module.exports = function mountMemory(app, db, opts) {
  const SECRET = opts.secret;
  const requireAdmin = opts.requireAdmin;
  let Catch = null, Pipes = null;

  /* ---------- ბაზა ---------- */
  db.exec(`
  CREATE TABLE IF NOT EXISTS memory_players (
    id TEXT PRIMARY KEY, name TEXT, phone TEXT, created_at TEXT NOT NULL, ip TEXT
  );
  CREATE TABLE IF NOT EXISTS memory_runs (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, level TEXT NOT NULL, ip TEXT,
    started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
    board TEXT NOT NULL, state TEXT NOT NULL, finished INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS memory_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT UNIQUE NOT NULL, player_id TEXT NOT NULL,
    name TEXT NOT NULL, day TEXT NOT NULL, level TEXT NOT NULL, score INTEGER NOT NULL,
    pairs INTEGER NOT NULL, total_pairs INTEGER NOT NULL, attempts INTEGER NOT NULL, misses INTEGER NOT NULL,
    duration REAL NOT NULL, suspicious INTEGER NOT NULL DEFAULT 0, reason TEXT,
    status TEXT NOT NULL DEFAULT 'ok', created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS memory_results_day ON memory_results(day, score DESC);
  CREATE INDEX IF NOT EXISTS memory_results_player ON memory_results(player_id, score DESC);
  CREATE TABLE IF NOT EXISTS coupons (
    code TEXT PRIMARY KEY, player_id TEXT, run_id TEXT UNIQUE, kind TEXT NOT NULL, percent INTEGER NOT NULL,
    phone TEXT, claimed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, expires_at TEXT,
    min_order REAL NOT NULL, max_discount REAL NOT NULL, used_order_id INTEGER, used_at TEXT
  );`);
  const ocols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
  if (!ocols.includes('coupon')) db.exec('ALTER TABLE orders ADD COLUMN coupon TEXT');
  if (!ocols.includes('discount')) db.exec('ALTER TABLE orders ADD COLUMN discount REAL NOT NULL DEFAULT 0');
  if (!ocols.includes('subtotal')) db.exec('ALTER TABLE orders ADD COLUMN subtotal REAL');
  if (!db.prepare('PRAGMA table_info(coupons)').all().some(c => c.name === 'gift_pick')) db.exec('ALTER TABLE coupons ADD COLUMN gift_pick TEXT');

  /* ---------- საჩუქრის სკივრი: ყვავილი + ქოთანი + შეფუთვა, თითო მარაგით ყველაზე მეტი 3-დან შემთხვევით ---------- */
  const GIFT_TYPES = ['plant', 'pot', 'pkg'];
  const Compat = require('./public/compat.js');
  const inStock = db.prepare("SELECT id, name, type, attrs FROM products WHERE id = ? AND active = 1 AND (stock IS NULL OR stock > 0)");
  // ქოთანი/შეფუთვა მხოლოდ ისეთი, რომელშიც საჩუქრის მცენარე ეტევა
  const top3 = (t, plant) => db.prepare("SELECT id, name, type, attrs FROM products WHERE type = ? AND active = 1 AND (stock IS NULL OR stock > 0) ORDER BY COALESCE(stock, 1000000) DESC, sort, id").all(t).filter(x => !plant || Compat.fits(plant, x)).slice(0, 3);
  function giftFor(cp) {
    if (!cp || !cp.gift) return null;
    let pick = {}; try { pick = JSON.parse(cp.gift_pick || '{}') || {}; } catch (e) {}
    const out = {}; let changed = false;
    for (const t of GIFT_TYPES) {
      let p = pick[t] ? inStock.get(pick[t]) : null;
      if (p && t !== 'plant' && !Compat.fits(out.plant, p)) p = null;
      if (!p) { const L = top3(t, t === 'plant' ? null : out.plant); if (!L.length) return null; p = L[crypto.randomInt(L.length)]; pick[t] = p.id; changed = true; }
      out[t] = p;
    }
    if (changed) db.prepare('UPDATE coupons SET gift_pick = ? WHERE code = ?').run(JSON.stringify(pick), cp.code);
    return out;
  }

  /* ---------- პარამეტრები (ადმინიდან იცვლება) ---------- */
  function cfg() {
    const r = db.prepare("SELECT value FROM meta WHERE key = 'memory_cfg'").get();
    let saved = {};
    try { saved = r ? JSON.parse(r.value) : {}; } catch (e) {}
    const c = JSON.parse(JSON.stringify(DEFAULT_CFG));
    for (const k of Object.keys(saved)) {
      if (c[k] && typeof c[k] === 'object' && !Array.isArray(c[k])) {
        for (const kk of Object.keys(saved[k])) {
          c[k][kk] = (typeof c[k][kk] === 'object' && c[k][kk]) ? Object.assign({}, c[k][kk], saved[k][kk]) : saved[k][kk];
        }
      } else c[k] = saved[k];
    }
    return c;
  }
  function saveCfg(c) {
    db.prepare("INSERT INTO meta (key,value) VALUES ('memory_cfg', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));
  }

  /* ---------- დრო: საქართველო UTC+4 ---------- */
  const dayOf = ms => new Date(ms + 4 * 3600e3).toISOString().slice(0, 10);
  const today = () => dayOf(Date.now());

  /* ---------- მოთამაშე: ხელმოწერილი cookie ---------- */
  const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url').slice(0, 22);
  function readCookie(req, name) {
    const m = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
    return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
  }
  function player(req, res, create = true) {
    const raw = readCookie(req, 'sk_mp');
    if (raw) {
      const [id, sig] = raw.split('.');
      if (id && sig === sign(id)) {
        const p = db.prepare('SELECT * FROM memory_players WHERE id = ?').get(id);
        if (p) return p;
        if (create) {
          db.prepare('INSERT INTO memory_players (id, created_at, ip) VALUES (?,?,?)').run(id, new Date().toISOString(), req.ip);
          return db.prepare('SELECT * FROM memory_players WHERE id = ?').get(id);
        }
      }
    }
    if (!create) return null;
    const id = crypto.randomBytes(12).toString('hex');
    db.prepare('INSERT INTO memory_players (id, created_at, ip) VALUES (?,?,?)').run(id, new Date().toISOString(), req.ip);
    res.setHeader('Set-Cookie', `sk_mp=${id}.${sign(id)}; Path=/; Max-Age=${3600 * 24 * 400}; HttpOnly; SameSite=Lax`);
    return db.prepare('SELECT * FROM memory_players WHERE id = ?').get(id);
  }
  const cleanName = n => String(n || '').replace(/[<>"'`\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const cleanPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };

  /* ---------- სახეები (ყვავილები) ---------- */
  function faces(n) {
    const plants = db.prepare("SELECT id FROM products WHERE type = 'plant' AND active = 1 AND (stock IS NULL OR stock > 0) ORDER BY sort, id").all().map(r => 'p:' + r.id);
    const list = plants.concat(EXTRA_FACES);
    return list.slice(0, Math.max(n, 0));
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ---------- ქულა ---------- */
  function scoreOf(st, lv, c, remainingSec) {
    const p = c.points;
    let s = st.pairs * p.pair + st.bonus - st.misses * p.miss;
    if (st.pairs === lv.pairs && remainingSec > 0) s += Math.floor(remainingSec) * p.timeBonus;
    return Math.max(0, Math.round(s * lv.mult));
  }

  /* ---------- რეიტინგი ---------- */
  // ერთ მოთამაშეზე დღეში მხოლოდ საუკეთესო შედეგი ითვლება
  function board(day, limit = 10) {
    return db.prepare(`
      SELECT r.player_id, r.name, r.score, r.level, r.pairs, r.created_at FROM memory_results r
      JOIN (SELECT player_id, MAX(score) best FROM memory_results WHERE day = ? AND status = 'ok' GROUP BY player_id) b
        ON b.player_id = r.player_id AND b.best = r.score
      WHERE r.day = ? AND r.status = 'ok'
      GROUP BY r.player_id ORDER BY r.score DESC, MIN(r.id) ASC LIMIT ?`).all(day, day, limit);
  }
  function rankOf(day, playerId) {
    const me = db.prepare("SELECT MAX(score) s FROM memory_results WHERE day = ? AND player_id = ? AND status = 'ok'").get(day, playerId).s;
    if (me === null || me === undefined) return { rank: null, best: null };
    const better = db.prepare(`SELECT COUNT(*) c FROM (SELECT player_id, MAX(score) s FROM memory_results WHERE day = ? AND status = 'ok' GROUP BY player_id) WHERE s > ?`).get(day, me).c;
    return { rank: better + 1, best: me };
  }
  const personalBest = (pid, excludeRun) =>
    db.prepare("SELECT MAX(score) s FROM memory_results WHERE player_id = ? AND status = 'ok' AND run_id != ?").get(pid, excludeRun || '').s || 0;
  const publicRow = (r, i) => ({ place: i + 1, name: r.name, score: r.score, level: r.level, date: r.created_at.slice(0, 10), me: undefined });

  /* ---------- მარშრუტები ---------- */
  app.get('/memory', (req, res) => res.sendFile(require('path').join(__dirname, 'public', 'memory.html')));

  app.get('/api/memory/home', (req, res) => {
    const c = cfg(), p = player(req, res);
    const day = today(), top = board(day, 10);
    const me = rankOf(day, p.id);
    res.json({
      enabled: c.enabled, seconds: c.seconds,
      levels: Object.fromEntries(Object.entries(c.levels).map(([k, v]) => [k, { label: v.label, cols: v.cols, rows: v.rows, pairs: v.pairs, mult: v.mult }])),
      points: c.points, discounts: c.discounts, couponHours: c.couponHours, minOrder: c.minOrder, maxDiscount: c.maxDiscount,
      day, name: p.name || '', record: personalBest(p.id), todayBest: me.best, myRank: me.rank,
      dayRecord: top[0] ? top[0].score : null,
      top: top.map((r, i) => Object.assign(publicRow(r, i), { me: r.player_id === p.id }))
    });
  });

  app.get('/api/memory/board', (req, res) => {
    const p = player(req, res);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.day || '') ? req.query.day : today();
    const top = board(day, 10), me = rankOf(day, p.id);
    res.json({ day, today: today(), top: top.map((r, i) => Object.assign(publicRow(r, i), { me: r.player_id === p.id })), myRank: me.rank, myBest: me.best, record: personalBest(p.id) });
  });

  app.get('/api/memory/archive', (req, res) => {
    const days = db.prepare("SELECT DISTINCT day FROM memory_results WHERE status = 'ok' AND day < ? ORDER BY day DESC LIMIT 30").all(today()).map(r => r.day);
    res.json({ days: days.map(d => ({ day: d, top: board(d, 3).map(publicRow) })) });
  });

  app.post('/api/memory/start', (req, res) => {
    const c = cfg();
    if (!c.enabled) return res.status(403).json({ error: 'თამაში დროებით გამორთულია' });
    const p = player(req, res);
    const lvKey = c.levels[req.body.level] ? req.body.level : 'easy';
    const lv = c.levels[lvKey];
    const hourAgo = Date.now() - 3600e3;
    const n1 = db.prepare('SELECT COUNT(*) c FROM memory_runs WHERE player_id = ? AND started_at > ?').get(p.id, hourAgo).c;
    const n2 = db.prepare('SELECT COUNT(*) c FROM memory_runs WHERE ip = ? AND started_at > ?').get(req.ip, hourAgo).c;
    if (n1 >= c.maxRunsPerHour || n2 >= c.maxRunsPerHour * 2) return res.status(429).json({ error: 'ძალიან ბევრი თამაში ზედიზედ. ცოტა დაისვენე და მერე სცადე 🌿' });
    const f = faces(lv.pairs);
    if (f.length < lv.pairs) return res.status(500).json({ error: 'ბარათები არ არის საკმარისი' });
    const cards = shuffle(f.concat(f));
    const id = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    const state = { open: [], matched: [], pairs: 0, attempts: 0, misses: 0, streak: 0, bestStreak: 0, bonus: 0, flips: 0, last: 0, firstSeen: [] };
    db.prepare('DELETE FROM memory_runs WHERE started_at < ?').run(now - 6 * 3600e3);
    // 3 წამი ბარათების დასალაგებლად/უკუთვლისთვის
    db.prepare('INSERT INTO memory_runs (id, player_id, level, ip, started_at, ends_at, board, state) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, p.id, lvKey, req.ip, now, now + (c.seconds + 3) * 1000, JSON.stringify(cards), JSON.stringify(state));
    res.json({ run: id, level: lvKey, cols: lv.cols, rows: lv.rows, pairs: lv.pairs, seconds: c.seconds, startsIn: 3, faces: f });
  });

  function loadRun(id) {
    const r = db.prepare('SELECT * FROM memory_runs WHERE id = ?').get(String(id || ''));
    if (!r) return null;
    r.board = JSON.parse(r.board); r.state = JSON.parse(r.state);
    return r;
  }
  const saveState = r => db.prepare('UPDATE memory_runs SET state = ? WHERE id = ?').run(JSON.stringify(r.state), r.id);

  app.post('/api/memory/flip', (req, res) => {
    const c = cfg(), p = player(req, res, false);
    const r = loadRun(req.body.run);
    if (!r || !p || r.player_id !== p.id) return res.status(404).json({ error: 'თამაში ვერ მოიძებნა' });
    if (r.finished) return res.status(409).json({ error: 'თამაში დასრულებულია', done: true });
    const now = Date.now(), st = r.state, lv = c.levels[r.level];
    if (now < r.started_at + 3000 - 300) return res.status(425).json({ error: 'ჯერ არ დაწყებულა' });
    if (now > r.ends_at + 1500) return res.status(409).json({ error: 'დრო ამოიწურა', done: true });
    const i = parseInt(req.body.i, 10);
    if (!(i >= 0 && i < r.board.length)) return res.status(400).json({ error: 'არასწორი ბარათი' });
    if (st.matched.includes(i) || st.open.includes(i)) return res.status(400).json({ error: 'ეს ბარათი უკვე ღიაა' });
    if (now - st.last < c.minFlipMs) return res.status(429).json({ error: 'ძალიან სწრაფად' });
    st.last = now; st.flips++;
    if (!st.firstSeen.includes(i)) st.firstSeen.push(i);
    const face = r.board[i];
    let out = { i, face };
    if (st.open.length === 0) {
      st.open = [i];
    } else {
      const j = st.open[0];
      st.open = [];
      st.attempts++;
      if (r.board[j] === face) {
        st.matched.push(i, j); st.pairs++; st.streak++;
        st.bestStreak = Math.max(st.bestStreak, st.streak);
        const b = st.streak >= 2 ? Math.min(c.points.streakCap, c.points.streak * (st.streak - 1)) : 0;
        st.bonus += b;
        out = Object.assign(out, { match: true, pair: [j, i], streakBonus: b });
      } else {
        st.misses++; st.streak = 0;
        out = Object.assign(out, { match: false, pair: [j, i] });
      }
    }
    const remaining = Math.max(0, (r.ends_at - now) / 1000);
    out.pairs = st.pairs; out.attempts = st.attempts; out.misses = st.misses; out.streak = st.streak;
    out.score = scoreOf(st, lv, c, st.pairs === lv.pairs ? remaining : 0);
    out.done = st.pairs === lv.pairs;
    if (out.done) st.doneAt = now;
    saveState(r);
    res.json(out);
  });

  app.post('/api/memory/finish', (req, res) => {
    const c = cfg(), p = player(req, res, false);
    const r = loadRun(req.body.run);
    if (!r || !p || r.player_id !== p.id) return res.status(404).json({ error: 'თამაში ვერ მოიძებნა' });
    if (r.finished) return res.status(409).json({ error: 'შედეგი უკვე ჩაწერილია' });
    const now = Date.now(), st = r.state, lv = c.levels[r.level];
    const allFound = st.pairs === lv.pairs;
    if (!allFound && now < r.ends_at - 1500) return res.status(425).json({ error: 'დრო ჯერ არ ამოწურულა' });
    db.prepare('UPDATE memory_runs SET finished = 1 WHERE id = ? AND finished = 0').run(r.id);
    const endAt = allFound ? (st.doneAt || now) : r.ends_at;
    const duration = Math.max(0, Math.min(c.seconds, (endAt - (r.started_at + 3000)) / 1000));
    const remaining = allFound ? Math.max(0, c.seconds - duration) : 0;
    const score = scoreOf(st, lv, c, remaining);

    // საეჭვო შედეგის აღმოჩენა: შეუძლებლად ცოტა შეცდომა ან არაადამიანური სიჩქარე
    const reasons = [];
    const minMisses = Math.floor(lv.pairs * 0.35);
    if (st.pairs >= 6 && st.misses < minMisses) reasons.push(`ძალიან ცოტა შეცდომა (${st.misses})`);
    if (st.flips > 0 && duration > 0 && st.flips / duration > 4) reasons.push('არაადამიანური სიჩქარე');
    const suspicious = reasons.length ? 1 : 0;
    const name = cleanName(req.body.name) || p.name || 'სტუმარი';
    if (cleanName(req.body.name)) db.prepare('UPDATE memory_players SET name = ? WHERE id = ?').run(name, p.id);
    const day = today();
    const prevBest = personalBest(p.id, r.id);
    const prevRank = rankOf(day, p.id);
    db.prepare(`INSERT INTO memory_results (run_id, player_id, name, day, level, score, pairs, total_pairs, attempts, misses, duration, suspicious, reason, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(r.id, p.id, name, day, r.level, score, st.pairs, lv.pairs, st.attempts, st.misses, duration, suspicious, reasons.join('; ') || null,
        suspicious ? 'review' : 'ok', new Date().toISOString());

    const me = rankOf(day, p.id);
    const isRecord = !suspicious && score > 0 && score > prevBest;
    const inTop10 = !suspicious && me.rank !== null && me.rank <= 10 && me.best === score;
    const isFirst = inTop10 && me.rank === 1;
    // საერთო (ყველა დროის) რეკორდი — ყველა მოთამაშეს შორის
    const prevGlobal = db.prepare("SELECT MAX(score) s FROM memory_results WHERE status = 'ok' AND run_id != ?").get(r.id).s || 0;
    const isGlobalRecord = !suspicious && score > 0 && score > prevGlobal;

    // ფასდაკლება: მხოლოდ საუკეთესო ერთი; იგივე დონის კუპონი დღეში ერთხელ (გარდა ახალი პირადი რეკორდისა)
    let award = null;
    if (!suspicious) {
      const had = kind => db.prepare("SELECT 1 FROM coupons WHERE player_id = ? AND kind = ? AND substr(created_at,1,10) >= ?").get(p.id, kind, day);
      const tiers = [];
      if (isGlobalRecord && c.discounts.globalRecord > 0) tiers.push({ kind: 'globalRecord', percent: c.discounts.globalRecord });
      if (isFirst && c.discounts.first > 0 && !had('first')) tiers.push({ kind: 'first', percent: c.discounts.first });
      if (inTop10 && c.discounts.top10 > 0 && !had('top10') && !had('first') && (prevRank.rank === null || prevRank.rank > 10)) tiers.push({ kind: 'top10', percent: c.discounts.top10 });
      if (isRecord && c.discounts.record > 0) tiers.push({ kind: 'record', percent: c.discounts.record });
      award = tiers.sort((a, b) => b.percent - a.percent)[0] || null;
    }
    let coupon = null;
    if (award) {
      const code = db.nextCouponCode();
      db.prepare(`INSERT INTO coupons (code, player_id, run_id, kind, percent, created_at, min_order, max_discount) VALUES (?,?,?,?,?,?,?,?)`)
        .run(code, p.id, r.id, award.kind, award.percent, new Date().toISOString(), c.minOrder, c.maxDiscount);
      coupon = { kind: award.kind, percent: award.percent, needsPhone: true, minOrder: c.minOrder, maxDiscount: c.maxDiscount, hours: c.couponHours };
    }
    const top = board(day, 10);
    res.json({
      score, pairs: st.pairs, totalPairs: lv.pairs, attempts: st.attempts, misses: st.misses, duration: Math.round(duration * 10) / 10,
      level: r.level, prevBest, isRecord, isGlobalRecord, prevGlobal, inTop10, isFirst, rank: me.rank, todayBest: me.best,
      review: !!suspicious, coupon, name, phone: p.phone ? '•••' + p.phone.slice(-3) : null,
      top: top.map((x, i) => Object.assign(publicRow(x, i), { me: x.player_id === p.id }))
    });
  });

  // კუპონის მიღება: ტელეფონზე მიბმა (ერთი ტელეფონი — დღეში მაქს. 3 კუპონი)
  app.post('/api/memory/claim', (req, res) => {
    const c = cfg(), p = player(req, res, false);
    const phone = cleanPhone(req.body.phone);
    if (!p) return res.status(404).json({ error: 'მოთამაშე ვერ მოიძებნა' });
    if (!phone) return res.status(400).json({ error: 'ჩაწერე სწორი ტელეფონის ნომერი (9 ციფრი)' });
    const cp = db.prepare('SELECT * FROM coupons WHERE run_id = ? AND player_id = ?').get(String(req.body.run || ''), p.id);
    if (!cp) return res.status(404).json({ error: 'კუპონი ვერ მოიძებნა' });
    if (cp.claimed) return res.json({ code: cp.code, percent: cp.percent, gift: !!cp.gift, expires: cp.expires_at, phone: '•••' + cp.phone.slice(-3) });
    if (p.phone && p.phone !== phone) return res.status(400).json({ error: 'ამ მოწყობილობაზე სხვა ნომერი უკვე მიბმულია' });
    const n = db.prepare("SELECT COUNT(*) c FROM coupons WHERE phone = ? AND claimed = 1 AND substr(created_at,1,10) >= ?").get(phone, today()).c;
    if (n >= 3) return res.status(429).json({ error: 'ამ ნომერზე დღევანდელი კუპონების ლიმიტი ამოიწურა' });
    const other = db.prepare('SELECT COUNT(DISTINCT player_id) c FROM coupons WHERE phone = ? AND player_id != ?').get(phone, p.id).c;
    if (other >= 2) return res.status(429).json({ error: 'ეს ნომერი უკვე სხვა მოწყობილობებზე გამოიყენება' });
    if (cp.kind === 'pipes' && Pipes) {                             // „გადაარჩინე ყვავილი“: ლიმიტი ერთ მომხმარებელზე
      const used = db.prepare("SELECT COUNT(*) c FROM coupons WHERE kind = 'pipes' AND claimed = 1 AND (phone = ? OR player_id = ?)").get(phone, p.id).c;
      if (used >= Pipes.maxPerCustomer()) return res.status(429).json({ error: 'ამ თამაშის კუპონების ლიმიტი ამ ნომერზე ამოიწურა' });
    }
    const hours = cp.kind === 'catch' && Catch ? Catch.couponHours() : cp.kind === 'pipes' && Pipes ? Pipes.couponHours() : c.couponHours;
    const expires = new Date(Date.now() + hours * 3600e3).toISOString();
    db.prepare('UPDATE coupons SET claimed = 1, phone = ?, expires_at = ? WHERE code = ?').run(phone, expires, cp.code);
    if (!p.phone) db.prepare('UPDATE memory_players SET phone = ? WHERE id = ?').run(phone, p.id);
    res.json({ code: cp.code, percent: cp.percent, gift: !!cp.gift, expires, phone: '•••' + phone.slice(-3) });
  });

  // მეტსახელის შეცვლა (დღევანდელ შედეგებზეც აისახება)
  app.post('/api/memory/name', (req, res) => {
    const p = player(req, res, false), name = cleanName(req.body.name);
    if (!p) return res.status(404).json({ error: 'მოთამაშე ვერ მოიძებნა' });
    if (name.length < 2) return res.status(400).json({ error: 'მეტსახელი მინიმუმ 2 სიმბოლო' });
    db.prepare('UPDATE memory_players SET name = ? WHERE id = ?').run(name, p.id);
    db.prepare('UPDATE memory_results SET name = ? WHERE player_id = ? AND day = ?').run(name, p.id, today());
    res.json({ name });
  });

  // ჩემი კუპონები (შედეგის ეკრანისა და კალათისთვის)
  app.get('/api/memory/my-coupons', (req, res) => {
    const p = player(req, res, false);
    if (!p) return res.json({ coupons: [] });
    const rows = db.prepare("SELECT code, percent, kind, gift, gift_pick, expires_at, min_order, max_discount FROM coupons WHERE player_id = ? AND claimed = 1 AND used_order_id IS NULL AND expires_at > ? ORDER BY percent DESC").all(p.id, new Date().toISOString());
    res.json({ coupons: rows.map(r => ({ ...r, label: couponLabel(r.kind) })) });
  });

  /* ---------- კუპონი შეკვეთისას ---------- */
  // კალათაში ჩანს მხოლოდ კუპონის ტიპი (კოდი შიდაა)
  function couponLabel(kind) { return kind === 'catch' ? 'Catch Sale' : kind === 'pipes' ? 'Pipes Bonus' : 'Game Bonus'; }
  function checkCoupon(code, phone, subtotal, req) {
    const cp = db.prepare('SELECT * FROM coupons WHERE code = ?').get(String(code || '').trim().toUpperCase());
    if (!cp || !cp.claimed) return { error: 'კუპონი ვერ მოიძებნა' };
    if (cp.used_order_id) return { error: 'კუპონი უკვე გამოყენებულია' };
    if (cp.expires_at && cp.expires_at < new Date().toISOString()) return { error: 'კუპონს ვადა გაუვიდა' };
    if (cp.phone) { if (cleanPhone(phone) !== cp.phone) return { error: 'კუპონი სხვა ტელეფონის ნომერზეა გაცემული' }; }
    else { const p = req && player(req, null, false); if (!p || p.id !== cp.player_id) return { error: 'კუპონი სხვა მოწყობილობაზეა მოგებული' }; }
    if (subtotal < cp.min_order) return { error: `კუპონი მოქმედებს ₾${cp.min_order}-დან` };
    const discount = cp.percent > 0 ? Math.min(cp.max_discount, Math.round(subtotal * cp.percent) / 100) : 0;
    return { coupon: cp, discount: Math.round(discount * 100) / 100 };
  }
  app.post('/api/coupon/gift-open', (req, res) => {
    const p = player(req, null, false);
    if (!p) return res.status(400).json({ error: 'კუპონი ვერ მოიძებნა' });
    const cp = db.prepare("SELECT * FROM coupons WHERE player_id = ? AND gift = 1 AND claimed = 1 AND used_order_id IS NULL AND expires_at > ? ORDER BY percent DESC LIMIT 1").get(p.id, new Date().toISOString());
    const g = giftFor(cp);
    if (!g) return res.status(400).json({ error: 'საჩუქარი ვერ მოიძებნა' });
    res.json({ plant: g.plant.id, pot: g.pot.id, pkg: g.pkg.id });
  });
  app.post('/api/coupon/check', (req, res) => {
    const r = checkCoupon(req.body.code, req.body.phone, Number(req.body.subtotal) || 0, req);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ code: r.coupon.code, label: couponLabel(r.coupon.kind), percent: r.coupon.percent, discount: r.discount, gift: !!r.coupon.gift, expires: r.coupon.expires_at });
  });

  /* ---------- ადმინი ---------- */
  app.get('/api/admin/memory/config', requireAdmin, (req, res) => res.json(cfg()));
  app.put('/api/admin/memory/config', requireAdmin, (req, res) => {
    const b = req.body || {}, c = cfg();
    const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    c.enabled = b.enabled !== false;
    c.seconds = Math.round(num(b.seconds, c.seconds, 15, 600));
    for (const k of Object.keys(c.levels)) {
      const L = (b.levels || {})[k] || {}, cur = c.levels[k];
      cur.cols = Math.round(num(L.cols, cur.cols, 2, 8));
      cur.rows = Math.round(num(L.rows, cur.rows, 2, 8));
      cur.pairs = Math.round(Math.min(cur.cols * cur.rows / 2, num(L.pairs, cur.pairs, 2, 16)));
      cur.cols = cur.pairs * 2 > cur.cols * cur.rows ? cur.cols : cur.cols;
      cur.mult = num(L.mult, cur.mult, 0.1, 10);
    }
    for (const k of Object.keys(c.points)) c.points[k] = Math.round(num((b.points || {})[k], c.points[k], 0, 10000));
    for (const k of Object.keys(c.discounts)) c.discounts[k] = Math.round(num((b.discounts || {})[k], c.discounts[k], 0, 90));
    c.couponHours = Math.round(num(b.couponHours, c.couponHours, 1, 24 * 60));
    c.minOrder = num(b.minOrder, c.minOrder, 0, 100000);
    c.maxDiscount = num(b.maxDiscount, c.maxDiscount, 0, 100000);
    saveCfg(c);
    res.json(c);
  });
  app.get('/api/admin/memory/stats', requireAdmin, (req, res) => {
    const day = today();
    const q = (sql, ...a) => db.prepare(sql).get(...a);
    res.json({
      day,
      runsToday: q('SELECT COUNT(*) c FROM memory_results WHERE day = ?', day).c,
      playersToday: q('SELECT COUNT(DISTINCT player_id) c FROM memory_results WHERE day = ?', day).c,
      playersAll: q('SELECT COUNT(*) c FROM memory_players').c,
      avgScore: Math.round(q("SELECT AVG(score) a FROM memory_results WHERE day = ? AND status = 'ok'", day).a || 0),
      review: q("SELECT COUNT(*) c FROM memory_results WHERE status = 'review'").c,
      couponsIssued: q('SELECT COUNT(*) c FROM coupons WHERE claimed = 1').c,
      couponsUsed: q('SELECT COUNT(*) c FROM coupons WHERE used_order_id IS NOT NULL').c,
      discountTotal: q('SELECT COALESCE(SUM(discount),0) s FROM orders').s
    });
  });
  app.get('/api/admin/memory/results', requireAdmin, (req, res) => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.day || '') ? req.query.day : today();
    const filter = req.query.filter === 'review' ? "status = 'review'" : 'day = ?';
    const rows = filter.includes('?')
      ? db.prepare(`SELECT * FROM memory_results WHERE ${filter} ORDER BY score DESC LIMIT 200`).all(day)
      : db.prepare(`SELECT * FROM memory_results WHERE ${filter} ORDER BY id DESC LIMIT 200`).all();
    res.json({ day, rows });
  });
  app.put('/api/admin/memory/results/:id', requireAdmin, (req, res) => {
    const st = ['ok', 'rejected', 'review'].includes(req.body.status) ? req.body.status : 'ok';
    db.prepare('UPDATE memory_results SET status = ? WHERE id = ?').run(st, req.params.id);
    res.json({ ok: true });
  });
  app.get('/api/admin/memory/coupons', requireAdmin, (req, res) => {
    res.json({ rows: db.prepare('SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200').all() });
  });

  // „დაიჭირე ყვავილები!“ — იგივე მოთამაშე და კუპონების სისტემა
  Catch = require('./catch-game.js')(app, db, { player, cleanName, today, requireAdmin });
  // „გადაარჩინე ყვავილი“
  Pipes = require('./pipes-game.js')(app, db, { player, today, requireAdmin });

  return { checkCoupon, couponLabel, giftFor, markUsed: (code, orderId) => db.prepare('UPDATE coupons SET used_order_id = ?, used_at = ? WHERE code = ? AND used_order_id IS NULL').run(orderId, new Date().toISOString(), code).changes === 1 };
};
