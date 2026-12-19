/* მარშრუტის ოპტიმიზატორი (როცა Google Route Optimization API არ არის ჩართული, ვიყენებთ Routes API-ის რეალურ გზის დროებს).
   ამოცანა: რამდენიმე კურიერი, თითოეულს აქვს საწყისი წერტილი, სამუშაო საათები და ტევადობა;
   მიწოდებებს აქვს დროის ფანჯარა (მკაცრი) და მომსახურების დრო.
   ალგორითმი: regret-2 ჩასმა → შიდა 2-opt / or-opt → მარშრუტებს შორის გადატანა. მიზანი: ჯამური მგზავრობის დრო.
   ყველა დრო წამებშია დღის დასაწყისიდან (ადგილობრივი დრო). */

/* vehicles: [{ id, startIdx, endIdx|null, from, to, capacity|null }]
   stops:    [{ id, idx, from, to, demand, service }]
   M: (vehicle, i, j) => წამები; D: (vehicle, i, j) => მეტრები */
function simulate(v, seq, stops, M, D) {
  let t = v.from, load = 0, dist = 0, travel = 0, prev = v.startIdx; const etas = [];
  for (const k of seq) {
    const s = stops[k];
    const tt = M(v, prev, s.idx); travel += tt; dist += D(v, prev, s.idx); t += tt;
    if (t < s.from) t = s.from;                 // ადრე მივიდა — ელოდება ფანჯრის დაწყებას
    if (t > s.to) return null;                   // დაგვიანება — დაუშვებელია
    etas.push(t); t += s.service; load += s.demand; prev = s.idx;
  }
  if (v.capacity != null && load > v.capacity) return null;
  if (v.endIdx != null) { const tt = M(v, prev, v.endIdx); travel += tt; dist += D(v, prev, v.endIdx); t += tt; }
  if (t > v.to) return null;                     // სამუშაო საათების მიღმა
  return { etas, end: t, travel, dist, load };
}
/* ხელით შეცვლილი გეგმის შეფასება: დაგვიანებებს არ ვკრძალავთ, ვაჩვენებთ */
function evaluate(v, seq, stops, M, D) {
  let t = v.from, load = 0, dist = 0, travel = 0, prev = v.startIdx; const out = [];
  for (const k of seq) {
    const s = stops[k], tt = M(v, prev, s.idx), dd = D(v, prev, s.idx);
    travel += tt; dist += dd; t += tt; const wait = t < s.from ? s.from - t : 0; t += wait;
    out.push({ k, eta: t, late: t > s.to ? t - s.to : 0, legDur: tt, legDist: dd, wait }); t += s.service; load += s.demand; prev = s.idx;
  }
  let back = 0; if (v.endIdx != null) { back = M(v, prev, v.endIdx); travel += back; dist += D(v, prev, v.endIdx); t += back; }
  return { stops: out, end: t, travel, dist, load, overCapacity: v.capacity != null && load > v.capacity, overtime: t > v.to ? t - v.to : 0 };
}

/* balance (წამი): რბილი ჯარიმა n² — რამდენიმე კურიერისას გაჩერებები უფრო თანაბრად ნაწილდება */
function solve({ vehicles, stops, M, D, timeLimitMs = 2500, balance = 0 }) {
  const pen = n => balance * n * n;
  const routes = vehicles.map(() => []), cost = r => { const s = simulate(vehicles[r], routes[r], stops, M, D); return s ? s.travel : Infinity; };
  const unassigned = new Set(stops.map((_, k) => k)), cur = routes.map((_, r) => cost(r));
  // regret-2 ჩასმა
  while (unassigned.size) {
    let pick = null;
    for (const k of unassigned) {
      const opts = [];
      for (let r = 0; r < routes.length; r++) {
        let best = null;
        for (let p = 0; p <= routes[r].length; p++) {
          const seq = routes[r].slice(0, p).concat(k, routes[r].slice(p)), s = simulate(vehicles[r], seq, stops, M, D);
          if (s && (!best || s.travel - cur[r] + pen(routes[r].length + 1) - pen(routes[r].length) < best.d)) best = { d: s.travel - cur[r] + pen(routes[r].length + 1) - pen(routes[r].length), r, p };
        }
        if (best) opts.push(best);
      }
      if (!opts.length) continue;
      opts.sort((a, b) => a.d - b.d);
      const regret = (opts[1] ? opts[1].d : 1e9) - opts[0].d;
      if (!pick || regret > pick.regret || (regret === pick.regret && opts[0].d < pick.o.d)) pick = { k, o: opts[0], regret };
    }
    if (!pick) break;                                   // დარჩენილები ვერცერთ მარშრუტში ვერ ეტევა
    routes[pick.o.r].splice(pick.o.p, 0, pick.k); cur[pick.o.r] = cost(pick.o.r); unassigned.delete(pick.k);
  }
  // გაუმჯობესება (დროის ლიმიტით)
  const t0 = Date.now(); let improved = true;
  const tryRoute = (r, seq) => { const s = simulate(vehicles[r], seq, stops, M, D); if (s && s.travel < cur[r] - 1e-6) { routes[r] = seq; cur[r] = s.travel; return true; } return false; };
  while (improved && Date.now() - t0 < timeLimitMs) {
    improved = false;
    for (let r = 0; r < routes.length; r++) {
      const R = routes[r];
      for (let i = 0; i < R.length - 1 && !improved; i++) for (let j = i + 1; j < R.length && !improved; j++)
        improved = tryRoute(r, R.slice(0, i).concat(R.slice(i, j + 1).reverse(), R.slice(j + 1)));            // 2-opt
      for (let i = 0; i < R.length && !improved; i++) for (let len = 1; len <= 3 && i + len <= R.length && !improved; len++) {
        const seg = R.slice(i, i + len), rest = R.slice(0, i).concat(R.slice(i + len));
        for (let p = 0; p <= rest.length && !improved; p++) if (p !== i) improved = tryRoute(r, rest.slice(0, p).concat(seg, rest.slice(p)));  // or-opt
      }
    }
    for (let a = 0; a < routes.length && !improved; a++) for (let b = 0; b < routes.length && !improved; b++) {  // მარშრუტებს შორის გადატანა
      if (a === b) continue;
      for (let i = 0; i < routes[a].length && !improved; i++) {
        const k = routes[a][i], ra = routes[a].slice(0, i).concat(routes[a].slice(i + 1)), sa = simulate(vehicles[a], ra, stops, M, D); if (!sa) continue;
        for (let p = 0; p <= routes[b].length && !improved; p++) {
          const rb = routes[b].slice(0, p).concat(k, routes[b].slice(p)), sb = simulate(vehicles[b], rb, stops, M, D);
          if (sb && sa.travel + sb.travel + pen(ra.length) + pen(rb.length) < cur[a] + cur[b] + pen(routes[a].length) + pen(routes[b].length) - 1e-6) { routes[a] = ra; routes[b] = rb; cur[a] = sa.travel; cur[b] = sb.travel; improved = true; }
        }
      }
    }
  }
  return { routes, unassigned: [...unassigned] };
}

module.exports = { solve, simulate, evaluate };
