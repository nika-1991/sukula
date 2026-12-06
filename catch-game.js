/* „დაიჭირე ფასდაკლება!“ — სერვერული ლოგიკა.
   სერვერი აძლევს seed-ს (ყვავილების რიგი), ბრაუზერი თამაშის ბოლოს აგზავნის კალათის
   მოძრაობის ტრაექტორიას. სერვერი თავად ითვლის, რომელი ყვავილი ჩავარდა კალათაში,
   ამოწმებს, რომ კალათა ფიზიკურად ვერ იმოძრავებდა უფრო სწრაფად, და ითვლის ქულას. */
const crypto = require('crypto');
const path = require('path');
const K = require('./public/catch-core.js');

const DEFAULT_CFG = {
  enabled: true,
  seconds: 45,
  // ქულა = დაგროვებული ფასდაკლება (0.1%-ის ერთეულებში); maxPercent მხოლოდ უსაფრთხოებისთვის
  maxPercent: 90,
  monthMin: 5,                       // თვის რეკორდის საჩუქარი — მინიმუმ ამდენი % უნდა დააგროვოს
  monthGift: true,                   // თვის საერთო რეკორდი = 1 დამატებითი ყვავილი უფასოდ
  tiers: [],
  couponHours: 48,
  couponMinutes: 60,                // კუპონი ამ მოწყობილობის სესიაზეა მიბმული და მალევე იწურება
  minOrder: 30,
  maxDiscount: 30,
  odds: {},
  maxRunsPerHour: 60,
  // ბოლო წამების დაცინვა: ავატარი (სახე) + ფრაზები; ერთი შემთხვევით ირჩევა
  taunts: {
    smirk: ['რა გეგონა, გაგვაკოტრებდი? ახლა ეკლების ჯერია!', 'ამდენი ფასდაკლება? ოცნებაც კი არ გაბედო!', 'კარგად აგროვებდი… ახლა ყველაფერს უკან დაგვიბრუნებ!'],
    tired: ['მოიცა, ამომასუნთქე… ახლა ნახე, რას გიზამ!', 'უჰ, გამაწვალე! სამაგიეროდ, ეკლებს გამოგიგზავნი!', 'სული ამომხადე… მაგრამ ბოლო სიტყვა მაინც ჩემია!'],
    angry: ['ეკლებო, ჩქარა! ეს რა ამბავია?!', 'ვინ მოგცა ამდენის აკრეფის უფლება?! ეკლებო, წინ!', 'გეყოფა! ახლა ეკლები გაგისწორდებიან!'],
    devil: ['ეგრე იოლად ვერ გაგვძარცვავ! ეკლებო, წინ!', 'ფიქრობდი, ასე გაგრძელდებოდა? ჰაჰა, ნამდვილი თამაში ახლა იწყება!', 'ფასდაკლება გინდა? კი, ბატონო… ოღონდ ეკლებთან ერთად!']
  },
  faceV: {}
};
const FACE_KEYS = ['smirk', 'tired', 'angry', 'devil'];

module.exports = function mountCatch(app, db, h) {
  const { player, cleanName, today, requireAdmin } = h;

  db.exec(`
  CREATE TABLE IF NOT EXISTS catch_runs (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, ip TEXT, seed INTEGER NOT NULL, seconds INTEGER NOT NULL,
    odds TEXT NOT NULL, started_at INTEGER NOT NULL, finished INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS catch_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT UNIQUE NOT NULL, player_id TEXT NOT NULL,
    name TEXT NOT NULL, day TEXT NOT NULL, score INTEGER NOT NULL, caught INTEGER NOT NULL,
    thorns INTEGER NOT NULL, total INTEGER NOT NULL, suspicious INTEGER NOT NULL DEFAULT 0, reason TEXT,
    status TEXT NOT NULL DEFAULT 'ok', created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS catch_results_day ON catch_results(day, score DESC);
  CREATE INDEX IF NOT EXISTS catch_results_player ON catch_results(player_id, score DESC);`);
  // კუპონს შეიძლება საჩუქარიც ახლდეს (1 დამატებითი ყვავილი)
  try { if (!db.prepare('PRAGMA table_info(coupons)').all().some(c => c.name === 'gift')) db.exec('ALTER TABLE coupons ADD COLUMN gift INTEGER NOT NULL DEFAULT 0'); } catch (e) {}

  function cfg() {
    const r = db.prepare("SELECT value FROM meta WHERE key = 'catch_cfg'").get();
    let saved = {};
    try { saved = r ? JSON.parse(r.value) : {}; } catch (e) {}
    const c = JSON.parse(JSON.stringify(DEFAULT_CFG));
    Object.assign(c, saved);
    c.odds = Object.assign({}, DEFAULT_CFG.odds, saved.odds || {});
    c.taunts = Object.assign({}, DEFAULT_CFG.taunts, saved.taunts || {});
    c.faceV = Object.assign({}, saved.faceV || {});
    return c;
  }
  const saveCfg = c => db.prepare("INSERT INTO meta (key,value) VALUES ('catch_cfg', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));

  const best = (pid, exclude) => db.prepare("SELECT MAX(score) s FROM catch_results WHERE player_id = ? AND status = 'ok' AND run_id != ?").get(pid, exclude || '').s || 0;
  const dayBest = (day, exclude) => db.prepare("SELECT MAX(score) s FROM catch_results WHERE day = ? AND status = 'ok' AND run_id != ?").get(day, exclude || '').s || 0;
  const monthBest = (day, exclude) => db.prepare("SELECT MAX(score) s FROM catch_results WHERE substr(day,1,7) = ? AND status = 'ok' AND run_id != ?").get(day.slice(0, 7), exclude || '').s || 0;
  const allBest = exclude => db.prepare("SELECT MAX(score) s FROM catch_results WHERE status = 'ok' AND run_id != ?").get(exclude || '').s || 0;
  const percentOf = (c, score) => Math.min(c.maxPercent, K.discountOf(score));

  app.get('/catch', (req, res) => res.sendFile(path.join(__dirname, 'public', 'catch.html')));

  // ავატარი: ადმინიდან ატვირთული ან ნაგულისხმევი ფაილი
  const faceKey = k => 'catch_face_' + k;
  app.get('/catch-face/:k', (req, res) => {
    const k = req.params.k; if (!FACE_KEYS.includes(k)) return res.status(404).end();
    const r = db.prepare('SELECT value FROM meta WHERE key = ?').get(faceKey(k));
    const m = r && /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(r.value);
    if (!m) return res.sendFile(path.join(__dirname, 'public', `taunt-${k}.png`));
    res.setHeader('Content-Type', m[1]); res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.send(Buffer.from(m[2], 'base64'));
  });

  app.get('/api/catch/home', (req, res) => {
    const c = cfg(), p = player(req, res), day = today();
    res.json({
      enabled: c.enabled, seconds: c.seconds, monthMin: c.monthMin, points: K.C.POINTS,
      couponHours: c.couponHours, minOrder: c.minOrder, maxDiscount: c.maxDiscount,
      record: best(p.id), todayBest: dayBest(day), monthBest: monthBest(day), monthGift: c.monthGift, allBest: allBest(), name: p.name || '',
      taunts: c.taunts, faceV: c.faceV, couponMinutes: c.couponMinutes
    });
  });

  app.post('/api/catch/start', (req, res) => {
    const c = cfg();
    if (!c.enabled) return res.status(403).json({ error: 'თამაში დროებით გამორთულია' });
    const p = player(req, res);
    const hourAgo = Date.now() - 3600e3;
    const n1 = db.prepare('SELECT COUNT(*) c FROM catch_runs WHERE player_id = ? AND started_at > ?').get(p.id, hourAgo).c;
    const n2 = db.prepare('SELECT COUNT(*) c FROM catch_runs WHERE ip = ? AND started_at > ?').get(req.ip, hourAgo).c;
    if (n1 >= c.maxRunsPerHour || n2 >= c.maxRunsPerHour * 2) return res.status(429).json({ error: 'ძალიან ბევრი თამაში ზედიზედ. ცოტა დაისვენე და მერე სცადე 🌿' });
    const id = crypto.randomBytes(16).toString('hex'), seed = crypto.randomInt(1, 2 ** 31), now = Date.now();
    db.prepare('DELETE FROM catch_runs WHERE started_at < ?').run(now - 6 * 3600e3);
    db.prepare('INSERT INTO catch_runs (id, player_id, ip, seed, seconds, odds, started_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, p.id, req.ip, seed, c.seconds, JSON.stringify(c.odds), now);
    res.json({ run: id, seed, seconds: c.seconds, odds: c.odds, startsIn: 3 });
  });

  // ტრაექტორიის შემოწმება და ქულის დათვლა
  function judge(run, samples) {
    const flowers = K.schedule(run.seed, run.seconds, JSON.parse(run.odds));
    const reasons = [];
    if (!Array.isArray(samples) || samples.length < 2 || samples.length > 6000) return { error: 'არასწორი მონაცემები' };
    const S = [];
    for (const s of samples) {
      if (!Array.isArray(s) || s.length !== 2) return { error: 'არასწორი მონაცემები' };
      const t = Number(s[0]), x = Number(s[1]);
      if (!Number.isFinite(t) || !Number.isFinite(x) || x < 0 || x > 1 || t < -0.5 || t > run.seconds + K.C.MAX_BONUS + 3) return { error: 'არასწორი მონაცემები' };
      if (S.length && t < S[S.length - 1][0]) return { error: 'არასწორი მონაცემები' };
      S.push([t, x]);
    }
    // კალათის სიჩქარის შემოწმება
    let fast = 0;
    for (let k = 1; k < S.length; k++) {
      const dt = S[k][0] - S[k - 1][0], dx = Math.abs(S[k][1] - S[k - 1][1]);
      if (dx > K.C.VMAX * 1.2 * dt + 0.012) fast++;
    }
    if (fast > 2) reasons.push('კალათა შეუძლებლად სწრაფად მოძრაობდა');
    const r = K.judge(flowers, run.seconds, S);
    if (r.positives >= 25 && r.posCaught / r.positives >= 0.97 && r.thorns === 0) reasons.push('თითქმის იდეალური თამაში');
    return Object.assign(r, { total: flowers.filter(f => K.arrival(f) <= r.end + 0.05 && f.type !== 'time').length, reasons });
  }

  app.post('/api/catch/finish', (req, res) => {
    const c = cfg(), p = player(req, res, false);
    const run = db.prepare('SELECT * FROM catch_runs WHERE id = ?').get(String(req.body.run || ''));
    if (!run || !p || run.player_id !== p.id) return res.status(404).json({ error: 'თამაში ვერ მოიძებნა' });
    if (run.finished) return res.status(409).json({ error: 'შედეგი უკვე ჩაწერილია' });
    const now = Date.now();
    if (now < run.started_at + (3 + run.seconds - 2) * 1000) return res.status(425).json({ error: 'დრო ჯერ არ ამოწურულა' });
    const late = now > run.started_at + (3 + run.seconds + K.C.MAX_BONUS + 120) * 1000;
    const j = judge(run, req.body.samples);
    if (j.error) return res.status(400).json({ error: j.error });
    if (db.prepare('UPDATE catch_runs SET finished = 1 WHERE id = ? AND finished = 0').run(run.id).changes !== 1)
      return res.status(409).json({ error: 'შედეგი უკვე ჩაწერილია' });
    if (late) j.reasons.push('შედეგი ძალიან გვიან გამოიგზავნა');
    const suspicious = j.reasons.length ? 1 : 0;
    const day = today();
    const prevBest = best(p.id, run.id), prevDay = dayBest(day, run.id), prevAll = allBest(run.id), prevMonth = monthBest(day, run.id);
    const name = cleanName(req.body.name) || p.name || 'სტუმარი';
    db.prepare(`INSERT INTO catch_results (run_id, player_id, name, day, score, caught, thorns, total, suspicious, reason, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(run.id, p.id, name, day, j.score, j.caught, j.thorns, j.total, suspicious,
      j.reasons.join('; ') || null, suspicious ? 'review' : 'ok', new Date().toISOString());

    const isRecord = !suspicious && j.score > 0 && j.score > prevBest;
    // კუპონი: მხოლოდ ახალი პირადი რეკორდი, რომელიც უფრო მაღალ ზღვარს აღწევს, ვიდრე აქამდე მიღებული
    let coupon = null;
    const pct = suspicious ? 0 : percentOf(c, j.score);
    // თვის საერთო რეკორდი (მინიმუმ monthMin %) → 1 დამატებითი ყვავილი უფასოდ
    const isMonthRecord = !suspicious && c.monthGift && j.score >= c.monthMin * 10 && j.score > prevMonth;
    // კუპონი ტელეფონზე აღარ არის მიბმული: ავტომატურად ეძლევა ამ მოწყობილობას და couponMinutes წუთში იწურება.
    // აქტიური კუპონი მხოლოდ მაშინ იცვლება, თუ ახალი შედეგი უკეთესია (ან თვის რეკორდის საჩუქარი ემატება).
    const nowIso = new Date().toISOString();
    const active = db.prepare("SELECT * FROM coupons WHERE player_id = ? AND kind = 'catch' AND claimed = 1 AND used_order_id IS NULL AND expires_at > ? ORDER BY percent DESC LIMIT 1").get(p.id, nowIso);
    const curPct = active ? active.percent : 0, curGift = !!(active && active.gift);
    const newPct = Math.max(pct, curPct), newGift = isMonthRecord || curGift;
    const asJson = r => ({ code: r.code, percent: r.percent, gift: !!r.gift, expires: r.expires_at, minOrder: r.min_order, maxDiscount: r.max_discount });
    let kept = null;
    if ((pct > curPct || (isMonthRecord && !curGift)) && (newPct > 0 || newGift)) {
      const code = 'SK-' + crypto.randomBytes(4).toString('hex').toUpperCase();
      const expires = new Date(Date.now() + c.couponMinutes * 60e3).toISOString();
      if (active) db.prepare('UPDATE coupons SET expires_at = ? WHERE code = ?').run(nowIso, active.code);
      db.prepare(`INSERT INTO coupons (code, player_id, run_id, kind, percent, created_at, min_order, max_discount, gift, claimed, expires_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)`)
        .run(code, p.id, run.id, 'catch', newPct, nowIso, c.minOrder, c.maxDiscount, newGift ? 1 : 0, expires);
      coupon = asJson(db.prepare('SELECT * FROM coupons WHERE code = ?').get(code));
    } else if (active) kept = asJson(active);
    const next = null;
    res.json({
      score: j.score, caught: j.caught, thorns: j.thorns, total: j.total, got: j.got, bonus: j.bonus, clocks: j.clocks,
      prevBest, record: Math.max(prevBest, suspicious ? 0 : j.score), isRecord,
      todayBest: Math.max(prevDay, suspicious ? 0 : j.score), allBest: Math.max(prevAll, suspicious ? 0 : j.score),
      isDayRecord: !suspicious && j.score > prevDay && j.score > 0,
      monthBest: Math.max(prevMonth, suspicious ? 0 : j.score), isMonthRecord, pct,
      review: !!suspicious, coupon, kept, next
    });
  });

  /* ---------- ადმინი ---------- */
  app.get('/api/admin/catch/config', requireAdmin, (req, res) => res.json(cfg()));
  app.put('/api/admin/catch/config', requireAdmin, (req, res) => {
    const b = req.body || {}, c = cfg();
    const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    c.enabled = b.enabled !== false;
    c.seconds = Math.round(num(b.seconds, c.seconds, 15, 120));
    c.monthMin = Math.round(num(b.monthMin, c.monthMin, 0, 90) * 10) / 10;
    c.maxPercent = Math.round(num(b.maxPercent, c.maxPercent, 1, 90));
    if (b.monthGift !== undefined) c.monthGift = !!b.monthGift;
    if (Array.isArray(b.tiers)) {
      c.tiers = b.tiers.slice(0, 6).map(t => ({ score: Math.round(num(t.score, 0, 1, 10000)), percent: Math.round(num(t.percent, 0, 0, 90)) }))
        .filter(t => t.score > 0).sort((a, b2) => a.score - b2.score);
    }
    c.couponHours = Math.round(num(b.couponHours, c.couponHours, 1, 24 * 60));
    if (b.couponMinutes !== undefined) c.couponMinutes = Math.round(num(b.couponMinutes, c.couponMinutes, 5, 24 * 60));
    c.minOrder = num(b.minOrder, c.minOrder, 0, 100000);
    c.maxDiscount = num(b.maxDiscount, c.maxDiscount, 0, 100000);
    saveCfg(c);
    res.json(c);
  });
  // დაცინვის ტექსტები და ავატარები
  app.put('/api/admin/catch/taunts', requireAdmin, (req, res) => {
    const b = (req.body || {}).taunts || {}, c = cfg();
    for (const k of FACE_KEYS) if (Array.isArray(b[k]))
      c.taunts[k] = b[k].map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 140)).filter(Boolean).slice(0, 12);
    if (!FACE_KEYS.some(k => (c.taunts[k] || []).length)) return res.status(400).json({ error: 'მინიმუმ ერთი ფრაზა მაინც უნდა იყოს' });
    saveCfg(c); res.json(c);
  });
  app.put('/api/admin/catch/face/:k', requireAdmin, (req, res) => {
    const k = req.params.k; if (!FACE_KEYS.includes(k)) return res.status(404).json({ error: 'უცნობი ავატარი' });
    const d = req.body && req.body.data, c = cfg();
    if (d) {
      if (typeof d !== 'string' || d.length > 1.5e6 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(d)) return res.status(400).json({ error: 'სურათი არასწორია ან ძალიან დიდია' });
      db.prepare("INSERT INTO meta (key,value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(faceKey(k), d);
    } else db.prepare('DELETE FROM meta WHERE key = ?').run(faceKey(k));
    c.faceV[k] = Date.now(); saveCfg(c); res.json(c);
  });
  app.get('/api/admin/catch/stats', requireAdmin, (req, res) => {
    const day = today(), q = (sql, ...a) => db.prepare(sql).get(...a);
    res.json({
      day,
      runsToday: q('SELECT COUNT(*) c FROM catch_results WHERE day = ?', day).c,
      playersToday: q('SELECT COUNT(DISTINCT player_id) c FROM catch_results WHERE day = ?', day).c,
      avgScore: Math.round(q("SELECT AVG(score) a FROM catch_results WHERE day = ? AND status = 'ok'", day).a || 0),
      bestToday: q("SELECT MAX(score) s FROM catch_results WHERE day = ? AND status = 'ok'", day).s || 0,
      bestAll: q("SELECT MAX(score) s FROM catch_results WHERE status = 'ok'").s || 0,
      review: q("SELECT COUNT(*) c FROM catch_results WHERE status = 'review'").c,
      coupons: q("SELECT COUNT(*) c FROM coupons WHERE kind = 'catch' AND claimed = 1").c
    });
  });
  app.get('/api/admin/catch/results', requireAdmin, (req, res) => {
    const rows = req.query.filter === 'review'
      ? db.prepare("SELECT * FROM catch_results WHERE status = 'review' ORDER BY id DESC LIMIT 200").all()
      : db.prepare('SELECT * FROM catch_results WHERE day = ? ORDER BY score DESC LIMIT 200').all(today());
    res.json({ rows });
  });
  app.put('/api/admin/catch/results/:id', requireAdmin, (req, res) => {
    const st = ['ok', 'rejected', 'review'].includes(req.body.status) ? req.body.status : 'ok';
    db.prepare('UPDATE catch_results SET status = ? WHERE id = ?').run(st, req.params.id);
    res.json({ ok: true });
  });

  return { couponHours: () => cfg().couponHours };
};
