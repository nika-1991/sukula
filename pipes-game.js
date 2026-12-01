/* „გადაარჩინე ყვავილი“ — სერვერული ლოგიკა.
   დონეები იგივე ბირთვით იქმნება (public/pipes-core.js). ბრაუზერი აგზავნის დაწკაპუნებების
   სიას, სერვერი მას თავიდან ათამაშებს და ამოწმებს, მართლა მიდის თუ არა წყალი ყვავილამდე.
   სვლები, ქულა, ვარსკვლავები და კუპონები მხოლოდ აქ ითვლება. */
const crypto = require('crypto');
const path = require('path');
const P = require('./public/pipes-core.js');

const DEFAULT_CFG = {
  enabled: true,
  tiers: [{ stars: 15, percent: 5 }, { stars: 35, percent: 10 }, { stars: 55, percent: 15 }],
  couponHours: 48,
  minOrder: 30,
  maxDiscount: 30,
  maxPerCustomer: 3,      // ამ თამაშიდან მაქსიმუმ რამდენი კუპონი ერთ მომხმარებელზე (ტელეფონზე)
  hintCost: 20,
  movePenalty: 5
};

module.exports = function mountPipes(app, db, h) {
  const { player, today, requireAdmin } = h;

  db.exec(`
  CREATE TABLE IF NOT EXISTS pipes_runs (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, level TEXT NOT NULL, day TEXT, hints INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL, finished INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS pipes_progress (
    player_id TEXT NOT NULL, level INTEGER NOT NULL, stars INTEGER NOT NULL, score INTEGER NOT NULL, moves INTEGER NOT NULL,
    updated_at TEXT NOT NULL, PRIMARY KEY (player_id, level)
  );
  CREATE TABLE IF NOT EXISTS pipes_daily (
    player_id TEXT NOT NULL, day TEXT NOT NULL, stars INTEGER NOT NULL, score INTEGER NOT NULL, moves INTEGER NOT NULL,
    PRIMARY KEY (player_id, day)
  );
  CREATE TABLE IF NOT EXISTS pipes_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT UNIQUE NOT NULL, player_id TEXT NOT NULL, level TEXT NOT NULL, day TEXT NOT NULL,
    moves INTEGER NOT NULL, par INTEGER NOT NULL, hints INTEGER NOT NULL, stars INTEGER NOT NULL, score INTEGER NOT NULL,
    seconds REAL NOT NULL, suspicious INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
  );`);

  function cfg() {
    const r = db.prepare("SELECT value FROM meta WHERE key = 'pipes_cfg'").get();
    let saved = {};
    try { saved = r ? JSON.parse(r.value) : {}; } catch (e) {}
    return Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)), saved);
  }
  const saveCfg = c => db.prepare("INSERT INTO meta (key,value) VALUES ('pipes_cfg', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(c));

  // დონეების ქეში (გენერაცია სწრაფია, მაგრამ მაინც)
  const cache = new Map();
  function levelOf(level, day) {
    const key = level === 'daily' ? 'daily:' + day : String(level);
    if (!cache.has(key)) { if (cache.size > 60) cache.clear(); cache.set(key, P.generate(level, day)); }
    return cache.get(key);
  }

  const progressOf = pid => db.prepare('SELECT level, stars, score, moves FROM pipes_progress WHERE player_id = ?').all(pid);
  const totals = pid => db.prepare('SELECT COALESCE(SUM(stars),0) stars, COALESCE(SUM(score),0) score, COUNT(*) done FROM pipes_progress WHERE player_id = ?').get(pid);
  function streak(pid) {
    const days = new Set(db.prepare('SELECT day FROM pipes_daily WHERE player_id = ?').all(pid).map(r => r.day));
    let d = new Date(today() + 'T00:00:00Z'), n = 0;
    if (!days.has(today())) d = new Date(d.getTime() - 864e5);           // დღევანდელი ჯერ არ უთამაშია — გუშინდლიდან ვითვლით
    while (days.has(d.toISOString().slice(0, 10))) { n++; d = new Date(d.getTime() - 864e5); }
    return n;
  }
  const pending = pid => db.prepare("SELECT run_id run, percent FROM coupons WHERE player_id = ? AND kind = 'pipes' AND claimed = 0 ORDER BY percent DESC").all(pid);
  const publicCfg = c => ({ enabled: c.enabled, tiers: c.tiers, couponHours: c.couponHours, minOrder: c.minOrder, maxDiscount: c.maxDiscount, hintCost: c.hintCost, movePenalty: c.movePenalty });

  app.get('/pipes', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pipes.html')));

  app.get('/api/pipes/home', (req, res) => {
    const c = cfg(), p = player(req, res), day = today();
    const dl = db.prepare('SELECT stars, score, moves FROM pipes_daily WHERE player_id = ? AND day = ?').get(p.id, day) || null;
    res.json(Object.assign(publicCfg(c), {
      levels: P.LEVELS, day, progress: progressOf(p.id), totals: totals(p.id), daily: dl, streak: streak(p.id), pending: pending(p.id)
    }));
  });

  app.post('/api/pipes/start', (req, res) => {
    const c = cfg();
    if (!c.enabled) return res.status(403).json({ error: 'თამაში დროებით გამორთულია' });
    const p = player(req, res);
    const lvRaw = req.body.level;
    const level = lvRaw === 'daily' ? 'daily' : parseInt(lvRaw, 10);
    if (level !== 'daily' && !(level >= 1 && level <= P.LEVELS)) return res.status(400).json({ error: 'ასეთი დონე არ არსებობს' });
    const n1 = db.prepare('SELECT COUNT(*) c FROM pipes_runs WHERE player_id = ? AND started_at > ?').get(p.id, Date.now() - 3600e3).c;
    if (n1 > 300) return res.status(429).json({ error: 'ძალიან ბევრი თამაში ზედიზედ. ცოტა დაისვენე 🌿' });
    const id = crypto.randomBytes(16).toString('hex'), now = Date.now(), day = today();
    db.prepare('DELETE FROM pipes_runs WHERE started_at < ?').run(now - 2 * 864e5);
    // „თავიდან“: იგივე დონის მინიშნებები გადმოდის, რომ მინიშნება უფასო არ გახდეს
    let hints = 0;
    const prev = req.body.from ? db.prepare('SELECT * FROM pipes_runs WHERE id = ?').get(String(req.body.from)) : null;
    if (prev && prev.player_id === p.id && prev.level === String(level) && !prev.finished && prev.day === day) hints = prev.hints;
    db.prepare('INSERT INTO pipes_runs (id, player_id, level, day, hints, started_at) VALUES (?,?,?,?,?,?)').run(id, p.id, String(level), day, hints, now);
    res.json({ run: id, level, day, hints });
  });

  function loadRun(req, res) {
    const p = player(req, res, false);
    const r = db.prepare('SELECT * FROM pipes_runs WHERE id = ?').get(String(req.body.run || ''));
    if (!r || !p || r.player_id !== p.id) return null;
    const lv = levelOf(r.level === 'daily' ? 'daily' : +r.level, r.day);
    const taps = req.body.taps;
    if (!Array.isArray(taps) || taps.length > 3000 || taps.some(t => !Number.isInteger(t) || t < 0 || t >= lv.n * lv.n)) return { bad: true };
    return { r, p, lv, taps };
  }

  // მინიშნება სერვერიდან, რომ მისი ფასი ქულიდან აუცილებლად გამოაკლდეს
  app.post('/api/pipes/hint', (req, res) => {
    const x = loadRun(req, res);
    if (!x) return res.status(404).json({ error: 'თამაში ვერ მოიძებნა' });
    if (x.bad) return res.status(400).json({ error: 'არასწორი მონაცემები' });
    if (x.r.finished) return res.status(409).json({ error: 'დონე უკვე დასრულებულია' });
    const hnt = P.hint(x.lv, P.replay(x.lv, x.taps));
    if (!hnt) return res.json({ hint: null, hints: x.r.hints });
    db.prepare('UPDATE pipes_runs SET hints = hints + 1 WHERE id = ?').run(x.r.id);
    res.json({ hint: hnt, hints: x.r.hints + 1, cost: cfg().hintCost });
  });

  app.post('/api/pipes/finish', (req, res) => {
    const c = cfg(), x = loadRun(req, res);
    if (!x) return res.status(404).json({ error: 'თამაში ვერ მოიძებნა' });
    if (x.bad) return res.status(400).json({ error: 'არასწორი მონაცემები' });
    const { r, p, lv, taps } = x;
    if (r.finished) return res.status(409).json({ error: 'შედეგი უკვე ჩაწერილია' });
    if (!P.flow(lv, P.replay(lv, taps)).win) return res.status(400).json({ error: 'წყალი ჯერ ყვავილამდე ვერ მიდის 💧' });
    if (db.prepare('UPDATE pipes_runs SET finished = 1 WHERE id = ? AND finished = 0').run(r.id).changes !== 1) return res.status(409).json({ error: 'შედეგი უკვე ჩაწერილია' });
    const seconds = (Date.now() - r.started_at) / 1000;
    const suspicious = taps.length > 4 && seconds < taps.length * 0.07 ? 1 : 0;      // არაადამიანური სისწრაფე
    const { score, stars } = P.scoreOf(taps.length, lv.par, r.hints, c);
    const day = today(), now = new Date().toISOString();
    db.prepare(`INSERT INTO pipes_results (run_id, player_id, level, day, moves, par, hints, stars, score, seconds, suspicious, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(r.id, p.id, r.level, day, taps.length, lv.par, r.hints, stars, score, seconds, suspicious, now);

    let best = null, newBest = false;
    if (!suspicious) {
      if (r.level === 'daily') {
        const old = db.prepare('SELECT * FROM pipes_daily WHERE player_id = ? AND day = ?').get(p.id, r.day);
        if (!old || score > old.score) {
          db.prepare('INSERT INTO pipes_daily (player_id, day, stars, score, moves) VALUES (?,?,?,?,?) ON CONFLICT(player_id, day) DO UPDATE SET stars = MAX(stars, excluded.stars), score = excluded.score, moves = excluded.moves')
            .run(p.id, r.day, stars, score, taps.length);
          newBest = !!old;
        }
        best = db.prepare('SELECT stars, score, moves FROM pipes_daily WHERE player_id = ? AND day = ?').get(p.id, r.day);
      } else {
        const old = db.prepare('SELECT * FROM pipes_progress WHERE player_id = ? AND level = ?').get(p.id, +r.level);
        if (!old || stars > old.stars || (stars === old.stars && score > old.score)) {
          db.prepare(`INSERT INTO pipes_progress (player_id, level, stars, score, moves, updated_at) VALUES (?,?,?,?,?,?)
            ON CONFLICT(player_id, level) DO UPDATE SET stars = excluded.stars, score = excluded.score, moves = excluded.moves, updated_at = excluded.updated_at`)
            .run(p.id, +r.level, Math.max(stars, old ? old.stars : 0), score, taps.length, now);
          newBest = !!old;
        }
        best = db.prepare('SELECT stars, score, moves FROM pipes_progress WHERE player_id = ? AND level = ?').get(p.id, +r.level);
      }
    }
    // ჯილდო: ვარსკვლავების ჯამი აღწევს ახალ ზღვარს
    const tot = totals(p.id);
    let coupon = null;
    if (!suspicious && r.level !== 'daily') {
      const reached = c.tiers.filter(t => t.percent > 0 && tot.stars >= t.stars).sort((a, b) => b.percent - a.percent)[0];
      const had = db.prepare("SELECT COALESCE(MAX(percent),0) m, COUNT(*) n FROM coupons WHERE player_id = ? AND kind = 'pipes'").get(p.id);
      if (reached && reached.percent > had.m && had.n < c.maxPerCustomer) {
        const code = 'SK-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        db.prepare('INSERT INTO coupons (code, player_id, run_id, kind, percent, created_at, min_order, max_discount) VALUES (?,?,?,?,?,?,?,?)')
          .run(code, p.id, r.id, 'pipes', reached.percent, now, c.minOrder, c.maxDiscount);
        coupon = { run: r.id, percent: reached.percent, minOrder: c.minOrder, maxDiscount: c.maxDiscount, hours: c.couponHours, stars: reached.stars };
      }
    }
    const next = c.tiers.filter(t => t.percent > 0 && t.stars > tot.stars).sort((a, b) => a.stars - b.stars)[0] || null;
    res.json({
      level: r.level === 'daily' ? 'daily' : +r.level, moves: taps.length, par: lv.par, hints: r.hints, stars, score, best, newBest,
      totals: tot, coupon, next, review: !!suspicious, streak: streak(p.id)
    });
  });

  /* ---------- ადმინი ---------- */
  app.get('/api/admin/pipes/config', requireAdmin, (req, res) => res.json(cfg()));
  app.put('/api/admin/pipes/config', requireAdmin, (req, res) => {
    const b = req.body || {}, c = cfg();
    const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    c.enabled = b.enabled !== false;
    if (Array.isArray(b.tiers)) c.tiers = b.tiers.slice(0, 6).map(t => ({ stars: Math.round(num(t.stars, 0, 0, P.LEVELS * 3)), percent: Math.round(num(t.percent, 0, 0, 90)) }))
      .filter(t => t.stars > 0).sort((a, b2) => a.stars - b2.stars);
    c.couponHours = Math.round(num(b.couponHours, c.couponHours, 1, 24 * 60));
    c.minOrder = num(b.minOrder, c.minOrder, 0, 100000);
    c.maxDiscount = num(b.maxDiscount, c.maxDiscount, 0, 100000);
    c.maxPerCustomer = Math.round(num(b.maxPerCustomer, c.maxPerCustomer, 0, 100));
    c.hintCost = Math.round(num(b.hintCost, c.hintCost, 0, 100));
    c.movePenalty = Math.round(num(b.movePenalty, c.movePenalty, 0, 50));
    saveCfg(c);
    res.json(c);
  });
  app.get('/api/admin/pipes/stats', requireAdmin, (req, res) => {
    const day = today(), q = (sql, ...a) => db.prepare(sql).get(...a);
    res.json({
      day,
      solvedToday: q('SELECT COUNT(*) c FROM pipes_results WHERE day = ?', day).c,
      playersToday: q('SELECT COUNT(DISTINCT player_id) c FROM pipes_results WHERE day = ?', day).c,
      playersAll: q('SELECT COUNT(DISTINCT player_id) c FROM pipes_progress').c,
      dailyToday: q('SELECT COUNT(*) c FROM pipes_daily WHERE day = ?', day).c,
      finishedAll: q('SELECT COUNT(DISTINCT player_id) c FROM pipes_progress WHERE level = ?', P.LEVELS).c,
      suspicious: q('SELECT COUNT(*) c FROM pipes_results WHERE suspicious = 1').c,
      coupons: q("SELECT COUNT(*) c FROM coupons WHERE kind = 'pipes' AND claimed = 1").c,
      levels: db.prepare("SELECT level, COUNT(*) n, ROUND(AVG(stars),1) stars FROM pipes_results WHERE level != 'daily' GROUP BY level ORDER BY CAST(level AS INTEGER)").all()
    });
  });

  return {
    couponHours: () => cfg().couponHours,
    maxPerCustomer: () => cfg().maxPerCustomer
  };
};
