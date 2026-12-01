/* „გადაარჩინე ყვავილი“ — საერთო ბირთვი (ბრაუზერი + სერვერი).
   დონეები დეტერმინისტულად იქმნება: ჯერ იხაზება წყლის სწორი გზა წყაროდან ყვავილამდე,
   მერე მილები ირევა. ამიტომ ყოველ დონეს აუცილებლად აქვს ამოხსნა.
   მიმართულებები: 0 = ზემოთ, 1 = მარჯვნივ, 2 = ქვემოთ, 3 = მარცხნივ; მილი = ბიტების ნიღაბი. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PipesCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DR = [-1, 0, 1, 0], DC = [0, 1, 0, -1];
  const bit = d => 1 << d;
  const opp = d => (d + 2) % 4;
  const rot = m => ((m << 1) | (m >> 3)) & 15;          // 90° საათის ისრის მიმართულებით
  const rotN = (m, k) => { for (let i = 0; i < k; i++) m = rot(m); return m; };
  const has = (m, d) => (m >> d) & 1;
  const kindOf = m => { const n = (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1); return n === 4 ? 'X' : n === 3 ? 'T' : n === 1 ? 'E' : (m === 5 || m === 10) ? 'I' : 'L'; };
  const BASE = { I: 5, L: 3, T: 7, X: 15, E: 1 };      // ტიპის საწყისი ნიღაბი (ხატვისთვის)
  const LEVELS = 20;

  function rng(seed) {                                   // mulberry32
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // დონის პარამეტრები სირთულის მიხედვით
  function spec(level) {
    if (level === 'daily') return { n: 6, minLen: 15, maxLen: 24, tee: 0.3, cross: 0.06, keep: 0.08 };
    if (level <= 3) return { n: 3, minLen: [3, 5, 5][level - 1], maxLen: [4, 7, 7][level - 1], tee: 0, cross: 0, keep: 0 };
    if (level <= 7) return { n: 4, minLen: 6 + (level - 4), maxLen: 9 + (level - 4), tee: level >= 6 ? 0.08 : 0, cross: 0, keep: 0.1 };
    if (level <= 12) return { n: 5, minLen: 9 + (level - 8), maxLen: 14 + (level - 8), tee: 0.18, cross: 0, keep: 0.1 };
    return { n: 6, minLen: 12 + Math.floor((level - 13) * 1.2), maxLen: 20 + (level - 13), tee: 0.28, cross: level >= 16 ? 0.05 : 0, keep: 0.08 };
  }

  // შემთხვევითი თვითგადაუკვეთი გზა საწყისიდან ბოლო უჯრამდე, სასურველი სიგრძით
  function findPath(r, n, s, e, minLen, maxLen) {
    let budget = 60000, out = null;
    const seen = new Uint8Array(n * n), path = [];
    function dfs(cell) {
      if (out || --budget < 0) return;
      path.push(cell); seen[cell] = 1;
      if (cell === e) { if (path.length >= minLen && path.length <= maxLen) out = path.slice(); }
      else if (path.length < maxLen) {
        const rr = Math.floor(cell / n), cc = cell % n, dirs = [0, 1, 2, 3];
        for (let i = 3; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [dirs[i], dirs[j]] = [dirs[j], dirs[i]]; }
        for (const d of dirs) {
          const nr = rr + DR[d], nc = cc + DC[d];
          if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
          const nx = nr * n + nc;
          if (!seen[nx]) dfs(nx);
          if (out) break;
        }
      }
      path.pop(); seen[cell] = 0;
    }
    dfs(s);
    return out;
  }

  function generate(level, dayKey) {
    const sp = spec(level);
    const r = rng(level === 'daily' ? hash('daily:' + dayKey) : 7919 * level + 104729);
    const n = sp.n;
    let path = null, sRow = 0, eRow = 0, minLen = sp.minLen;
    for (let tries = 0; !path; tries++) {
      sRow = Math.floor(r() * n); eRow = Math.floor(r() * n);
      path = findPath(r, n, sRow * n, eRow * n + n - 1, Math.max(n, minLen), sp.maxLen);
      if (tries % 6 === 5) minLen--;                       // იშვიათად: სიგრძის მოთხოვნას ვამსუბუქებთ
    }
    // საჭირო შეერთებები გზის თითო უჯრაში
    const need = new Array(n * n).fill(0), onPath = new Array(n * n).fill(-1);
    path.forEach((cell, k) => {
      onPath[cell] = k;
      const dirTo = (a, b) => { const ar = Math.floor(a / n), ac = a % n, br = Math.floor(b / n), bc = b % n; return br < ar ? 0 : bc > ac ? 1 : br > ar ? 2 : 3; };
      const din = k === 0 ? 3 : opp(dirTo(path[k - 1], cell));      // წყარო მარცხნიდანაა
      const dout = k === path.length - 1 ? 1 : dirTo(cell, path[k + 1]); // ყვავილი მარჯვნივაა
      need[cell] = bit(din) | bit(dout);
    });
    const solved = new Array(n * n), tiles = new Array(n * n);
    for (let c = 0; c < n * n; c++) {
      if (onPath[c] >= 0) {
        let m = need[c];
        if (sp.tee && r() < sp.tee) { const free = [0, 1, 2, 3].filter(d => !has(m, d)); m |= bit(free[Math.floor(r() * free.length)]); }
        solved[c] = m;
      } else {
        const q = r();
        const k = sp.cross && q < sp.cross ? 'X' : q < sp.cross + (sp.tee ? 0.2 : 0) ? 'T' : q < 0.62 ? 'L' : 'I';
        solved[c] = rotN(BASE[k], Math.floor(r() * 4));
      }
    }
    // არევა: გზის უჯრები არასწორ მდგომარეობაში (სირთულეზე დამოკიდებით ზოგი სწორი რჩება)
    for (let c = 0; c < n * n; c++) {
      if (onPath[c] < 0) { tiles[c] = rotN(solved[c], Math.floor(r() * 4)); continue; }
      if (sp.keep && r() < sp.keep) { tiles[c] = solved[c]; continue; }
      let m = solved[c];
      for (let g = 0; g < 8; g++) {
        const q = r(), k = q < 0.5 ? 1 : q < (typeof level === 'number' && level <= 3 ? 1 : 0.85) ? 2 : 3;   // უფრო ხშირად 1–2 დატრიალება
        m = rotN(solved[c], 4 - k); if ((m & need[c]) !== need[c]) break;
      }
      tiles[c] = m;
    }
    const lv = { level, n, sRow, eRow, path, need, tiles, solved: solved };
    // უკვე ამოხსნილი არ უნდა იყოს
    for (let g = 0; flow(lv, tiles).win && g < 20; g++) { const c = path[Math.floor(r() * path.length)]; tiles[c] = rot(tiles[c]); }
    lv.par = parOf(lv, tiles);
    lv.flower = Math.floor(r() * 6);
    return lv;
  }

  // რამდენი დატრიალებაა საჭირო, რომ უჯრამ საჭირო შეერთებები დაფაროს
  function turnsFor(m, need) { for (let k = 0; k < 4; k++) { if ((m & need) === need) return k; m = rot(m); } return 99; }
  function parOf(lv, tiles) { return lv.path.reduce((s, c) => s + turnsFor(tiles[c], lv.need[c]), 0); }

  // წყლის ნაკადი: მხოლოდ ორმხრივად შეერთებულ მილებში
  function flow(lv, tiles) {
    const n = lv.n, wet = new Array(n * n).fill(-1), from = new Array(n * n).fill(-1), order = [];
    const s = lv.sRow * n;
    if (!has(tiles[s], 3)) return { wet, from, order, win: false };
    wet[s] = 0; from[s] = 3; order.push(s);
    for (let q = 0; q < order.length; q++) {
      const c = order[q], cr = Math.floor(c / n), cc = c % n;
      for (let d = 0; d < 4; d++) {
        if (!has(tiles[c], d)) continue;
        const nr = cr + DR[d], nc = cc + DC[d];
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const x = nr * n + nc;
        if (wet[x] >= 0 || !has(tiles[x], opp(d))) continue;
        wet[x] = wet[c] + 1; from[x] = opp(d); order.push(x);
      }
    }
    const e = lv.eRow * n + n - 1;
    return { wet, from, order, win: wet[e] >= 0 && !!has(tiles[e], 1) };
  }

  // მინიშნება: გზის პირველი უჯრა, რომელიც ჯერ არასწორადაა
  function hint(lv, tiles) {
    for (const c of lv.path) { const k = turnsFor(tiles[c], lv.need[c]); if (k > 0) return { cell: c, turns: k }; }
    return null;
  }

  // სვლების გადათამაშება (სერვერი ამით ამოწმებს შედეგს)
  function replay(lv, taps) {
    const t = lv.tiles.slice();
    for (const c of taps) t[c] = rot(t[c]);
    return t;
  }

  function scoreOf(moves, par, hints, cfg) {
    const extra = Math.max(0, moves - par);
    const score = Math.max(10, 100 - extra * cfg.movePenalty - hints * cfg.hintCost);
    const stars = moves <= par ? 3 : moves <= par + Math.max(2, Math.ceil(par * 0.4)) ? 2 : 1;
    return { score, stars, extra };
  }

  return { LEVELS, BASE, DR, DC, rot, rotN, has, kindOf, generate, flow, hint, replay, turnsFor, parOf, scoreOf, spec };
});
