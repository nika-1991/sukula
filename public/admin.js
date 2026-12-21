const $ = id => document.getElementById(id);
const GEL = n => '₾' + n;
const TYPE_LABEL = { plant: 'მცენარეები და ყვავილები', pot: 'ქოთნები და ვაზები', pkg: 'შეფუთვა' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  if (res.status === 401) { showLogin(); throw new Error('auth'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'შეცდომა');
  return data;
}

/* ---------- auth ---------- */
function showLogin() { $('loginView').style.display = 'block'; $('dashView').style.display = 'none'; $('logoutBtn').style.display = 'none'; $('topTabs').hidden = true; $('tbAv').hidden = true; }
function showDash() { setTimeout(loadSite, 0); $('loginView').style.display = 'none'; $('dashView').style.display = 'block'; $('logoutBtn').style.display = 'grid'; $('topTabs').hidden = false; $('tbAv').hidden = false; loadProducts(); loadOrders(); }

async function checkAuth() {
  try { const d = await api('/api/admin/me'); d.admin ? showDash() : showLogin(); }
  catch (e) { showLogin(); }
}
$('loginBtn').addEventListener('click', login);
$('pw').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
async function login() {
  $('loginErr').style.display = 'none';
  try {
    await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: $('pw').value }) });
    $('pw').value = ''; showDash();
  } catch (e) { $('loginErr').textContent = e.message; $('loginErr').style.display = 'block'; }
}
$('logoutBtn').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }); showLogin(); });

/* ---------- tabs ---------- */
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('on'));
  document.querySelectorAll('.panel').forEach(x => x.classList.remove('on'));
  t.classList.add('on');
  $('panel-' + t.dataset.tab).classList.add('on');
  document.body.classList.toggle('no-rb', !['products', 'games', 'finance'].includes(t.dataset.tab));
  window.scrollTo(0, 0);
}));
/* თამაშები: ერთი ჩანართი, თამაშები რიბონზე */
let GAME_CUR = 'catch';
function showGame(g) {
  GAME_CUR = g;
  document.querySelectorAll('.gr-game').forEach(b => b.classList.toggle('on', b.dataset.game === g));
  document.querySelectorAll('.gpanel').forEach(x => x.classList.toggle('on', x.id === 'panel-' + g));
  (g === 'catch' ? loadCatch : loadGame)();
}
document.querySelectorAll('.gr-game').forEach(b => b.addEventListener('click', () => showGame(b.dataset.game)));
document.querySelector('.tab[data-tab="games"]').addEventListener('click', () => showGame(GAME_CUR));

/* ---------- products ---------- */
function thumbFor(p) {
  if (p.image) return `<img src="${esc(p.image)}" alt="">`;
  if (p.type === 'plant') return FesviSVG.plantThumb(p);
  if (p.type === 'pot') return FesviSVG.potThumb(p);
  if (p.type === 'extra') return FesviSVG.extraThumb(p);
  return FesviSVG.pkgThumb(p);
}
const COL_LABEL = { plant: '🌱 მცენარე', pot: '🪴 ქოთანი', pkg: '🎁 შეფუთვა' };
const SHAPE_LABEL = { pot: 'ქოთანი', vase: 'ვაზა', plain: 'უბრალო', kraft: 'ქრაფტი', premium: 'სასაჩუქრე ყუთი' };
function attrLine(p) {
  const a = p.attrs || {};
  if (p.type === 'plant') return [a.h && '↕ ' + a.h, a.light && '☀ ' + a.light, a.water && '💧 ' + a.water].filter(Boolean).map(esc).join(' · ');
  if (p.type === 'pot') return `<i class="sw" style="background:${esc(p.color || '#ccc')}"></i>${esc(SHAPE_LABEL[p.shape] || p.shape || '')}`;
  return esc(SHAPE_LABEL[p.shape] || p.shape || '');
}
// თავისუფალი = მარაგი − დაჯავშნილი (ღია შეკვეთები)
const freeOf = p => p.stock === null || p.stock === undefined ? null : p.stock - (p.reserved || 0);
function stockBadge(p) {
  if (p.stock === null || p.stock === undefined) return '<span class="stk inf" title="შეუზღუდავი">∞</span>';
  const f = freeOf(p);
  return `<span class="stk ${f <= 0 ? 'zero' : f <= LOW ? 'low' : ''}" title="${p.reserved ? `მარაგში ${p.stock} · დაჯავშნილი ${p.reserved} · თავისუფალი ${f}` : 'მარაგში ' + p.stock}">${f}</span>${p.reserved ? `<i class="stk-res" title="დაჯავშნილი ღია შეკვეთებში">+${p.reserved} დაჯ.</i>` : ''}`;
}
let PRODUCTS = [];
const TYPE_ONE = { plant: 'მცენარე', pot: 'ქოთანი', pkg: 'შეფუთვა', extra: 'სხვა' };
const TYPE_ORDER = { plant: 0, pot: 1, pkg: 2, extra: 3 };
const CAT_SUGGEST = { plant: ['სუკულენტი', 'კაქტუსი', 'თაიგული', 'ოთახის მცენარე', 'ყვავილი'], pot: ['კერამიკა', 'პლასტმასი', 'თიხა', 'ბეტონი', 'მინა', 'ქაღალდი', 'ლითონი'], pkg: ['უბრალო', 'ქრაფტი', 'სასაჩუქრე ყუთი'], extra: ['ბარათი', 'ტკბილეული', 'სანთელი', 'ბუშტი', 'სათამაშო'] };
let LOW = 3;   // „მცირე მარაგის“ ზღვარი (ადმინი ცვლის)
const stockState = p => p.stock === null || p.stock === undefined ? 'inf' : freeOf(p) <= 0 ? 'zero' : freeOf(p) <= LOW ? 'low' : 'ok';
const A = p => p.attrs || {};
const dash = '<span class="muted">—</span>';
const discOn = p => p.discount > 0 && (!p.discount_from || new Date(p.discount_from) <= new Date()) && (!p.discount_until || new Date(p.discount_until) > new Date());
const finalPrice = p => discOn(p) ? Math.round(p.price * (100 - p.discount)) / 100 : p.price;
// ვადა: ISO → „14.12 18:00“ და დარჩენილი დრო; datetime-local ველისთვის ადგილობრივი დრო
const pad2 = n => String(n).padStart(2, '0');
const toLocalInput = iso => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fromLocalInput = v => v ? new Date(v).toISOString() : null;
// end=true: შუაღამე (00:00) ნაჩვენებია როგორც წინა დღის 24:00 — „ამ დღის ბოლომდე“
const midnight = d => d.getHours() === 0 && d.getMinutes() === 0;
function fmtUntil(iso, end) { if (!iso) return ''; let d = new Date(iso); if (end && midnight(d)) { d = new Date(d.getTime() - 60000); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)} 24:00`; } return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function leftTxt(iso) {
  if (!iso) return 'უვადო'; const ms = new Date(iso) - Date.now(); if (ms <= 0) return 'ვადა გავიდა';
  const h = Math.floor(ms / 36e5), dd = Math.floor(h / 24);
  return dd >= 1 ? `${dd} დღე${h % 24 ? ' ' + (h % 24) + ' სთ' : ''} დარჩა` : h >= 1 ? `${h} სთ დარჩა` : `${Math.max(1, Math.round(ms / 6e4))} წთ დარჩა`;
}
// თვითღირებულება / მარჟა (გასაყიდი ფასიდან — ფასდაკლების გათვალისწინებით)
const GEL2 = n => (n < 0 ? '−' : '') + '₾' + Math.abs(n).toFixed(2);
const marginOf = p => { if (p.cost === null || p.cost === undefined) return null; const sp = discOn(p) ? finalPrice(p) : p.price; if (!(sp > 0)) return null; const amt = Math.round((sp - p.cost) * 100) / 100; return { amt, pct: Math.round(amt / sp * 100) }; };
// სვეტები: key, სათაური, მნიშვნელობა, ფილტრი (select | text | stock | vis | disc)
const COLS = [
  { k: 'code', t: 'კოდი', v: p => p.code || '', f: 'text', num: true, fmt: p => `<span class="pcode">${esc(p.code || '')}</span>` },
  { k: 'type', t: 'პროდუქტი', v: p => TYPE_ONE[p.type], f: 'select', ord: p => TYPE_ORDER[p.type], fmt: p => `<span class="tchip ${p.type}">${TYPE_ONE[p.type]}</span>` },
  { k: 'cat', t: 'ტიპი', v: p => A(p).cat || '', f: 'select' },
  { k: 'size', t: 'ზომა', v: p => p.type === 'plant' ? A(p).h || '' : p.type === 'pot' ? A(p).size || '' : '', f: 'select', num: true },
  { k: 'name', t: 'დასახელება', v: p => p.name, f: 'text', main: true, fmt: p => (p.type === 'pot' ? `<i class="sw" style="background:${esc(p.color || '#ccc')}"></i>` : '') + esc(p.name) },
  { k: 'water', t: 'მორწყვა', v: p => p.type === 'plant' ? A(p).water || '' : '', f: 'select', fmt: p => p.type === 'plant' && A(p).water ? `<span class="care w"><i>💧</i>${esc(A(p).water)}</span>` : '<span class="mut">—</span>' },
  { k: 'light', t: 'განათება', v: p => p.type === 'plant' ? A(p).light || '' : '', f: 'select', fmt: p => p.type === 'plant' && A(p).light ? `<span class="care l"><i>🌞</i>${esc(A(p).light)}</span>` : '<span class="mut">—</span>' },
  { k: 'price', t: 'ფასი', v: p => p.price, f: 'text', num: true, fmt: p => discOn(p) ? `<s>${GEL(p.price)}</s> <b>${GEL(finalPrice(p))}</b>` : (p.price ? GEL(p.price) : 'უფასო') },
  { k: 'cost', t: 'თვითღ.', v: p => p.cost ?? '', f: 'text', num: true, fmt: p => (p.cost === null || p.cost === undefined ? '<span class="mut">—</span>' : GEL2(p.cost)) + (p.cost_dirty ? '<i class="cw dirty" title="შემოსვლის ფასი შეიცვალა — თვითღირებულება გადასათვლელია">↻</i>' : '') + (p.unpriced ? `<i class="cw unp" title="${p.unpriced} შემოსვლა ფასის გარეშე">₾?</i>` : '') },
  { k: 'margin', t: 'მარჟა', v: p => marginOf(p)?.pct ?? '', f: 'text', num: true, fmt: p => { const m = marginOf(p); return m ? `<span class="mg ${m.amt < 0 ? 'neg' : m.pct < 20 ? 'low' : ''}">${GEL2(m.amt)} <small>${m.pct}%</small></span>` : '<span class="mut">—</span>'; } },
  { k: 'disc', t: 'ფასდაკლება', v: p => p.discount || 0, f: 'disc', num: true, fmt: p => `<span class="dcell"><input type="number" min="0" max="90" step="1" value="${p.discount || ''}" placeholder="0" data-disc="${p.id}"><i>%</i></span>${p.discount > 0 && (p.discount_until || p.discount_group || p.discount_from) ? `<small class="dmeta" title="${esc(p.discount_group ? 'ჯგუფი: ' + p.discount_group : 'ინდივიდუალური (გამონაკლისი)')}">${p.discount_group ? '<i class="dg">●</i>' : '<i class="dx">◆</i>'}${p.discount_from && new Date(p.discount_from) > new Date() ? '⏳ ' + fmtUntil(p.discount_from) + '-დან ' : ''}${p.discount_until ? '⏱ ' + fmtUntil(p.discount_until, true) : 'უვადო'}</small>` : ''}` },
  { k: 'stock', t: 'მარაგი', v: p => freeOf(p) ?? Infinity, f: 'stock', num: true, fmt: p => `<button class="stk-btn" data-stock="${p.id}" title="მარაგის კორექტირება">${stockBadge(p)}<small>±</small></button>` },
  { k: 'vis', t: 'ჩანს', v: p => p.active ? 1 : 0, f: 'vis', num: true, fmt: p => `<label class="vis" title="ჩანს მაღაზიაში"><input type="checkbox" data-vis="${p.id}" ${p.active ? 'checked' : ''}><i></i></label>` }
];
const TV = { sort: 'code', dir: 1, f: {} };
const numOf = x => { if (typeof x === 'number') return x; const m = String(x).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : Infinity; };
function priceMatch(price, q) {
  q = q.replace(/\s/g, '').replace(',', '.'); if (!q) return true;
  let m;
  if ((m = q.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/))) return price >= +m[1] && price <= +m[2];
  if ((m = q.match(/^(<=?|>=?)(\d+(?:\.\d+)?)$/))) return m[1] === '<' ? price < +m[2] : m[1] === '<=' ? price <= +m[2] : m[1] === '>' ? price > +m[2] : price >= +m[2];
  return String(price).startsWith(q);
}
// ძებნა როგორც ექსელში: * — ნებისმიერი სიმბოლოები, ? — ერთი სიმბოლო, ~* / ~? — თვითონ ნიშანი
function wildRegex(q) {
  let re = '';
  for (let i = 0; i < q.length; i++) {
    const ch = q[i];
    if (ch === '~' && (q[i + 1] === '*' || q[i + 1] === '?' || q[i + 1] === '~')) { re += '\\' + q[++i]; continue; }
    re += ch === '*' ? '.*' : ch === '?' ? '.' : ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}
function textMatch(val, q, prefix) {
  q = q.trim(); if (!q) return true;
  if (!/[*?]/.test(q)) return prefix ? val.startsWith(q) : val.toLowerCase().includes(q.toLowerCase());
  // კოდი მთლიანად უნდა დაემთხვეს (2* → ქოთნები, *3 → 3-ით მთავრდება); სახელში — „შეიცავს“, როგორც ექსელის ფილტრის ძებნა
  try { return new RegExp(prefix ? '^' + wildRegex(q) + '$' : wildRegex(q), 'i').test(val); } catch (e) { return true; }
}
// ექსელის ავტოფილტრი: TV.sel[col] = მონიშნული მნიშვნელობების Set
TV.sel = {};
const STOCK_LBL = { zero: 'ამოიწურა', low: 'მცირე', ok: 'მარაგშია', inf: '∞ აღურიცხავი' };
function keyOf(c, p) {
  if (c.k === 'price') return p.price ? GEL(p.price) : 'უფასო';
  if (c.k === 'disc') return (p.discount || 0) + '%';
  if (c.k === 'stock') return STOCK_LBL[stockState(p)];
  if (c.k === 'vis') return p.active ? 'ჩანს' : 'დამალული';
  return String(c.v(p) ?? '');
}
function ribbonOk(p) {
  const f = TV.f;
  if (f.type && TYPE_ONE[p.type] !== f.type) return false;
  if (f.vis && (f.vis === '1') !== !!p.active) return false;
  if (f.stock) { const st = stockState(p); if (f.stock === 'in' ? st === 'zero' : st !== f.stock) return false; }
  if (f.disc && (f.disc === '1') !== (p.discount > 0)) return false;
  if (f.cst && !(f.cst === 'unp' ? p.unpriced > 0 : p.cost_dirty)) return false;
  if (f.dgroup && (f.dgroup === '∅' ? !(p.discount > 0 && !p.discount_group) : p.discount_group !== f.dgroup)) return false;
  return true;
}
function passes(p, exceptK) {
  const q = (TV.q || '').trim();
  if (q && ![p.code, p.name, A(p).cat, TYPE_ONE[p.type]].some(v => textMatch(String(v || ''), q, false))) return false;
  if (!ribbonOk(p)) return false;
  return COLS.every(c => c.k === exceptK || !TV.sel[c.k] || TV.sel[c.k].has(keyOf(c, p)));
}
function visibleRows() {
  let out = PRODUCTS.filter(p => passes(p, null));
  if (TV.sort) {
    const c = COLS.find(x => x.k === TV.sort);
    out = out.slice().sort((a, b) => {
      const x = c.ord ? c.ord(a) : c.v(a), y = c.ord ? c.ord(b) : c.v(b);
      const r = (c.num || c.ord) ? numOf(x) - numOf(y) : String(x).localeCompare(String(y), 'ka');
      return (r || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || (a.sort - b.sort) || a.name.localeCompare(b.name, 'ka')) * TV.dir;
    });
  }
  return out;
}
/* ---------- ავტოფილტრის მენიუ ---------- */
let AF = null;
function closeAF() { if (AF) { AF.remove(); AF = null; document.removeEventListener('mousedown', afOut, true); } }
function afOut(e) { if (AF && !AF.contains(e.target) && !e.target.closest('[data-af]')) closeAF(); }
addEventListener('keydown', e => { if (e.key === 'Escape') closeAF(); });
function openAF(k, btn) {
  if (AF && AF.dataset.k === k) { closeAF(); return; }
  closeAF();
  const c = COLS.find(x => x.k === k), cur = TV.sel[k];
  const base = PRODUCTS.filter(p => passes(p, k));        // სხვა ფილტრების გათვალისწინებით, როგორც ექსელში
  const sample = new Map(); base.forEach(p => { const v = keyOf(c, p); if (!sample.has(v)) sample.set(v, p); });
  if (cur) cur.forEach(v => { if (!sample.has(v)) sample.set(v, null); });
  const order = ['ამოიწურა', 'მცირე', 'მარაგშია', '∞ აღურიცხავი'];
  const vals = [...sample.keys()].sort((x, y) => {
    if (k === 'stock') return order.indexOf(x) - order.indexOf(y);
    if (c.ord) { const px = sample.get(x), py = sample.get(y); return (px ? c.ord(px) : 9) - (py ? c.ord(py) : 9); }
    if (c.num) return numOf(x === 'უფასო' ? 0 : x) - numOf(y === 'უფასო' ? 0 : y);
    return x.localeCompare(y, 'ka');
  });
  AF = document.createElement('div'); AF.className = 'afm'; AF.dataset.k = k;
  const num = c.num || c.ord;
  AF.innerHTML = `<button type="button" class="af-s" data-s="1"><b>↑</b> ${num ? 'ზრდადობით (1→9)' : 'ანბანით (ა→ჰ)'}</button>
    <button type="button" class="af-s" data-s="-1"><b>↓</b> ${num ? 'კლებადობით (9→1)' : 'უკუღმა (ჰ→ა)'}</button>
    ${cur ? `<button type="button" class="af-s af-clr"><b>✕</b> ფილტრის მოხსნა „${esc(c.t)}“</button>` : ''}
    <div class="af-sep"></div>
    <label class="af-q"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input placeholder="ძებნა (* ?)"></label>
    <div class="af-list"><label class="af-all"><input type="checkbox"><span>(ყველას მონიშვნა)</span></label>
      ${vals.map(v => `<label class="af-v"><input type="checkbox" value="${esc(v)}" ${!cur || cur.has(v) ? 'checked' : ''}><span>${v === '' ? '(ცარიელი)' : esc(v)}</span></label>`).join('')}</div>
    <div class="af-btns"><button type="button" class="af-ok">OK</button><button type="button" class="af-no">გაუქმება</button></div>`;
  document.body.appendChild(AF);
  const r = btn.getBoundingClientRect(), w = AF.offsetWidth;
  AF.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  AF.style.top = Math.min(r.bottom + 4, innerHeight - AF.offsetHeight - 8) + 'px';
  const boxes = () => [...AF.querySelectorAll('.af-v')].filter(l => !l.hidden).map(l => l.querySelector('input'));
  const all = AF.querySelector('.af-all input');
  const syncAll = () => { const b = boxes(), n = b.filter(x => x.checked).length; all.checked = n === b.length && n > 0; all.indeterminate = n > 0 && n < b.length; };
  syncAll();
  all.addEventListener('change', () => { boxes().forEach(x => { x.checked = all.checked; }); });
  AF.querySelectorAll('.af-v input').forEach(x => x.addEventListener('change', syncAll));
  const q = AF.querySelector('.af-q input');
  q.addEventListener('input', () => {
    AF.querySelectorAll('.af-v').forEach(l => { const v = l.querySelector('input').value; l.hidden = !textMatch(v, q.value, false); if (q.value.trim()) l.querySelector('input').checked = !l.hidden; });
    syncAll();
  });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') AF.querySelector('.af-ok').click(); });
  AF.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { TV.sort = k; TV.dir = +b.dataset.s; closeAF(); renderTable(); }));
  const clr = AF.querySelector('.af-clr'); if (clr) clr.addEventListener('click', () => { delete TV.sel[k]; closeAF(); renderTable(); });
  AF.querySelector('.af-no').addEventListener('click', closeAF);
  AF.querySelector('.af-ok').addEventListener('click', () => {
    const chosen = [...AF.querySelectorAll('.af-v')].filter(l => !l.hidden && l.querySelector('input').checked).map(l => l.querySelector('input').value);
    if (!q.value.trim() && chosen.length === vals.length) delete TV.sel[k]; else TV.sel[k] = new Set(chosen);
    closeAF(); renderTable();
  });
  setTimeout(() => q.focus(), 0);
  document.addEventListener('mousedown', afOut, true);
}
function filterCell(c) {
  const cur = TV.f[c.k] ?? '';
  const sel = opts => `<select data-flt="${c.k}"><option value="">ყველა</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  if (c.f === 'select') {
    // სხვა ფილტრების გათვალისწინებით (მაგ. „ქოთანი“ → მხოლოდ ქოთნის ტიპები)
    const base = PRODUCTS.filter(p => !TV.f.type || c.k === 'type' || TV.f.type === TYPE_ONE[p.type]);
    const vals = [...new Set(base.map(p => String(c.v(p))).filter(Boolean))]
      .sort((a, b) => c.k === 'type' ? 0 : c.num ? numOf(a) - numOf(b) : a.localeCompare(b, 'ka'));
    return sel(vals.map(v => [v, v]));
  }
  if (c.f === 'text') return `<input data-flt="${c.k}" value="${esc(cur)}" placeholder="${c.k === 'price' ? 'მაგ. 10-30' : c.k === 'code' ? 'მაგ. 10*' : 'ძებნა  * ?'}" title="${c.k === 'price' ? '10-30, <20, >25' : '* — ნებისმიერი სიმბოლოები, ? — ერთი სიმბოლო, ~* — თვითონ ვარსკვლავი'}">`;
  if (c.f === 'stock') return sel([['in', 'მარაგშია'], ['low', `≤ ${LOW}`], ['zero', 'ამოიწურა'], ['inf', '∞ აღურიცხავი']]);
  if (c.f === 'vis') return sel([['1', 'ჩანს'], ['0', 'დამალული']]);
  if (c.f === 'disc') return sel([['1', 'აქვს'], ['0', 'არ აქვს']]);
  return '';
}
function renderTable() {
  const rows = visibleRows();
  const FUN = '<svg viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4 2v-8z" fill="currentColor"/></svg>';
  const head = COLS.map(c => { const on = !!TV.sel[c.k], s = TV.sort === c.k;
    return `<th class="c-${c.k}${c.num ? ' num' : ''}"><div class="hc"><button type="button" class="srt${s ? ' on' : ''}" data-sort="${c.k}" title="სორტირება">${c.t}${s ? `<i>${TV.dir > 0 ? '▲' : '▼'}</i>` : ''}</button><button type="button" class="afb${on ? ' on' : ''}" data-af="${c.k}" title="ფილტრი" aria-label="ფილტრი: ${c.t}">${on ? FUN : '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z" fill="currentColor"/></svg>'}</button></div></th>`; }).join('');
  const body = rows.map(p => `<tr data-pid="${p.id}" class="${p.active ? '' : 'off'} ${stockState(p) === 'zero' ? 'out' : ''}">
      <td class="c-img"><div class="pth">${thumbFor(p)}</div></td>
      ${COLS.map(c => { const raw = c.v(p); return `<td class="c-${c.k}${c.num ? ' num' : ''}${c.main ? ' main' : ''}">${c.fmt ? c.fmt(p) : (raw === '' ? dash : esc(raw))}</td>`; }).join('')}
      <td class="c-act"><div class="pmenu"><button data-edit="${p.id}" title="რედაქტირება">✎</button><button class="del" data-del="${p.id}" title="წაშლა">🗑</button></div></td>
    </tr>`).join('') || `<tr><td colspan="${COLS.length + 2}" class="empty">ფილტრით ვერაფერი მოიძებნა</td></tr>`;
  const active = Object.values(TV.f).some(v => v) || Object.keys(TV.sel).length > 0 || !!(TV.q || '').trim();
  const box = $('productList');
  renderRibbon();
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.flt : null;
  box.innerHTML = `<section class="pcol"><div class="pcol-h"><b>ყველა პროდუქტი</b><span>${rows.length}${rows.length !== PRODUCTS.length ? ' / ' + PRODUCTS.length : ''}</span>${active ? '<button class="clr" data-clear>ფილტრების გასუფთავება ×</button>' : ''}</div>
    <div class="ptable-wrap"><table class="ptable"><thead><tr><th class="c-img"></th>${head}<th class="c-act"></th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  const tbl = box.querySelector('.ptable'), h1 = tbl && tbl.querySelector('thead tr');
  if (h1) tbl.style.setProperty('--h1', h1.getBoundingClientRect().height + 'px');   // მეორე სათაურის რიგი პირველის ქვეშ მიემაგრება
  const wrap = box.querySelector('.ptable-wrap'); if (wrap && window.__ptScroll) { wrap.scrollTop = window.__ptScroll[0]; wrap.scrollLeft = window.__ptScroll[1]; }
  if (wrap) wrap.addEventListener('scroll', () => { window.__ptScroll = [wrap.scrollTop, wrap.scrollLeft]; }, { passive: true });
  if (focus) { const el = box.querySelector(`[data-flt="${focus}"]`); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } }
  bindRows(box);
}
function bindRows(box) {
  box.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    if (TV.sort === k) { if (TV.dir > 0) TV.dir = -1; else { TV.sort = 'code'; TV.dir = 1; } } else { TV.sort = k; TV.dir = 1; }
    renderTable();
  }));
  box.querySelectorAll('[data-flt]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    TV.f[el.dataset.flt] = el.value;
    if (el.dataset.flt === 'type') { TV.f.cat = ''; TV.f.size = ''; }
    renderTable();
  }));
  box.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => { TV.f = {}; TV.sel = {}; TV.q = ''; $('rbSearch').value = ''; renderTable(); }));
  box.querySelectorAll('[data-af]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openAF(b.dataset.af, b); }));
  box.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEdit(PRODUCTS.find(r => r.id == b.dataset.edit))));
  box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => delProduct(b.dataset.del)));
  box.querySelectorAll('[data-stock]').forEach(b => b.addEventListener('click', () => openStock(PRODUCTS.find(r => r.id == b.dataset.stock))));
  // პროდუქტზე დაჭერა (ველების/ღილაკების გარდა) → მენიუ: მოძრაობის ბარათი / მარაგი / რედაქტირება
  box.querySelectorAll('tr[data-pid]').forEach(tr => { const h = e => {
    if (e.target.closest('input,button,select,label,a,textarea')) return;
    e.preventDefault(); openRowMenu(PRODUCTS.find(r => r.id == tr.dataset.pid), e.clientX, e.clientY);
  }; tr.addEventListener('click', h); tr.addEventListener('contextmenu', h); });
  box.querySelectorAll('[data-vis]').forEach(c => c.addEventListener('change', async () => {
    try { await api(`/api/admin/products/${c.dataset.vis}/visible`, { method: 'PUT', body: JSON.stringify({ visible: c.checked }) });
      const p = PRODUCTS.find(r => r.id == c.dataset.vis); if (p) p.active = c.checked ? 1 : 0;
      c.closest('tr').classList.toggle('off', !c.checked); toast(c.checked ? 'ჩანს მაღაზიაში' : 'დამალულია'); }
    catch (e) { c.checked = !c.checked; toast(e.message); }
  }));
  box.querySelectorAll('[data-disc]').forEach(inp => {
    const save = async () => {
      const p = PRODUCTS.find(r => r.id == inp.dataset.disc); if (!p) return;
      const v = Math.min(90, Math.max(0, Math.round(Number(inp.value) || 0)));
      if (v === (p.discount || 0)) { inp.value = v || ''; return; }
      try { const d = await api(`/api/admin/products/${p.id}/discount`, { method: 'PUT', body: JSON.stringify({ discount: v }) });
        p.discount = v; p.discount_until = d.discount_until; p.discount_group = null; toast(v ? `ფასდაკლება ${v}% — ახალი ფასი ${GEL(finalPrice(p))}` : 'ფასდაკლება მოიხსნა'); renderTable(); }
      catch (e) { toast(e.message); inp.value = p.discount || ''; }
    };
    inp.addEventListener('change', save);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  });
}
/* ---------- ზედა ზოლი (ribbon): ჯგუფური ფილტრები ---------- */
const IC = {
  all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  plant: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21V11"/><path d="M12 11c-4 0-7-3-7-7 4 0 7 3 7 7z"/><path d="M12 14c3 0 6-2.5 6-6-3.5 0-6 2.5-6 6z"/></svg>',
  pot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h16l-2 12H6L4 8z"/><path d="M3 5h18v3H3z"/></svg>',
  pkg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="1"/><path d="M2 6h20v3H2zM12 6v15"/><path d="M12 6c-2-3-6-3-6-1s4 1 6 1c2 0 6 1 6-1s-4-2-6 1"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.4-1"/></svg>'
};
function rbItem(key, val, label, icon, count) {
  const on = (key === 'q' ? '' : (TV.f[key] || '')) === val;
  return `<div role="button" tabindex="0" aria-pressed="${on}" class="rb-it${on ? ' on' : ''}" data-rb="${key}:${val}">${icon || ''}<span>${label}</span>${count !== undefined ? `<b>${count}</b>` : ''}</div>`;
}
function renderRibbon() {
  const n = f => PRODUCTS.filter(f).length;
  const tIt = t => rbItem('type', TYPE_ONE[t], TYPE_ONE[t], IC[t] || IC.all, n(p => p.type === t));
  $('rbType').innerHTML = rbItem('type', '', 'ყველა', IC.all) + ['plant', 'pot', 'pkg'].map(tIt).join('');
  $('rbType2').innerHTML = tIt('extra');   // „სხვა“ — მეორე სვეტში
  $('rbVis').innerHTML = rbItem('vis', '', 'ყველა', IC.all) + rbItem('vis', '1', 'ჩანს', IC.eye, n(p => p.active)) + rbItem('vis', '0', 'დამალული', IC.eyeOff, n(p => !p.active));
  const dot = c => `<i class="dot" style="background:${c}"></i>`;
  $('rbStock').innerHTML = rbItem('stock', '', 'ყველა', IC.all)
    + rbItem('stock', 'zero', 'ამოიწურა', dot('#D64545'), n(p => stockState(p) === 'zero'))
    + rbItem('stock', 'low', `≤ <input class="rb-low" type="number" min="1" max="10000" value="${LOW}" title="მცირე მარაგის ზღვარი — ჩაწერე და Enter" aria-label="მცირე მარაგის ზღვარი">`, dot('#E0A100'), n(p => stockState(p) === 'low'))
    + rbItem('stock', 'in', 'მარაგშია', dot('#2E9E5B'), n(p => stockState(p) !== 'zero'))
    + (n(p => p.unpriced > 0) ? rbItem('cst', 'unp', 'ფასის გარეშე', dot('#8E5BD6'), n(p => p.unpriced > 0)) : '')
    + (n(p => p.cost_dirty) ? rbItem('cst', 'dirty', 'გადასათვლელი', dot('#E06A2C'), n(p => p.cost_dirty)) : '');
  const dirN = n(p => p.cost_dirty);
  $('rlBadge').hidden = !dirN; $('rlBadge').textContent = dirN;
  const pct = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 5L5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>';
  $('rbDisc').innerHTML = rbItem('disc', '', 'ყველა', IC.all) + rbItem('disc', '1', 'აქვს', pct, n(p => p.discount > 0)) + rbItem('disc', '0', 'არ აქვს', IC.all, n(p => !(p.discount > 0)))
    + (TV.f.dgroup ? rbItem('dgroup', TV.f.dgroup, TV.f.dgroup === '∅' ? 'გამონაკლისები' : esc(TV.f.dgroup), '<i class="dot" style="background:#E2557F"></i>') : '');
  const li = document.querySelector('.rb-low');
  if (li) {
    ['click', 'mousedown'].forEach(ev => li.addEventListener(ev, e => e.stopPropagation()));
    const save = async () => {
      const v = Math.round(Number(li.value));
      if (!(v >= 1) || v === LOW) { li.value = LOW; return; }
      try { const d = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ lowStock: v }) }); LOW = d.lowStock; toast(`მცირე მარაგი: ≤ ${LOW}`); renderTable(); }
      catch (e) { toast(e.message); li.value = LOW; }
    };
    li.addEventListener('change', save);
    li.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); li.blur(); } });
  }
  document.querySelectorAll('[data-rb]').forEach(b => b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); b.click(); } }));
  document.querySelectorAll('[data-rb]').forEach(b => b.addEventListener('click', () => {
    const i = b.dataset.rb.indexOf(':'), k = b.dataset.rb.slice(0, i), v = b.dataset.rb.slice(i + 1);
    if (k === 'dgroup') { TV.f.dgroup = ''; renderTable(); return; }
    if (k === 'cst' && TV.f.cst === v) { TV.f.cst = ''; renderTable(); return; }   // მეორე დაჭერა — მოხსნა
    TV.f[k] = v;
    if (k === 'stock' && !v) TV.f.cst = '';
    if (k === 'type') { TV.f.cat = ''; TV.f.size = ''; }
    renderTable();
  }));
}
$('rbSearch').addEventListener('input', e => { TV.q = e.target.value; renderTable(); });
$('rbFold').addEventListener('click', () => { const r = $('ribbon'); r.classList.toggle('folded'); $('rbFold').title = r.classList.contains('folded') ? 'გაშლა' : 'ჩაკეცვა'; });

/* ---------- ფასდაკლებები: ჯგუფური მინიჭება და მიმოხილვა ---------- */
function filterDesc() {
  const f = TV.f, out = [];
  if (f.type) out.push(f.type);
  if (f.vis) out.push(f.vis === '1' ? 'ჩანს' : 'დამალული');
  if (f.stock) out.push({ zero: 'ამოიწურა', low: 'მცირე მარაგი', in: 'მარაგშია' }[f.stock] || f.stock);
  if (f.cst) out.push(f.cst === 'unp' ? 'ფასის გარეშე შემოსვლა' : 'გადასათვლელი');
  if (f.disc) out.push(f.disc === '1' ? 'ფასდაკლებით' : 'ფასდაკლების გარეშე');
  if (f.dgroup) out.push(f.dgroup === '∅' ? 'გამონაკლისები' : f.dgroup);
  if ((TV.q || '').trim()) out.push('„' + TV.q.trim() + '“');
  for (const k in TV.sel) { const c = COLS.find(x => x.k === k); const v = [...TV.sel[k]]; if (c) out.push(c.t + ': ' + v.slice(0, 3).join(', ') + (v.length > 3 ? '…' : '')); }
  return out.join(' · ') || 'ყველა პროდუქტი';
}
let dzRows = [];
const KA_MON = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const KA_MS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
const KA_WD = ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვი'];
const DZ = { mode: 'range', from: null, to: null, view: null, pick: 'to' };   // from/to — დღის დასაწყისი (Date), view — მარცხენა თვე
const dayOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) => a && b && a.getTime() === b.getTime();
function normTime(t, end) { const m = String(t || '').replace(/[^\d:]/g, '').match(/^(\d{1,2}):?(\d{0,2})$/); if (!m) return end ? '24:00' : '00:00'; if (end && (+m[1] >= 24 || (+m[1] === 0 && !+(m[2] || 0)))) return '24:00'; return pad2(Math.min(23, +m[1])) + ':' + pad2(Math.min(59, +(m[2] || 0))); }
const dShort = d => `${pad2(d.getDate())} ${KA_MS[d.getMonth()]}`;
function withTime(d, t, end) { const [h, m] = normTime(t, end).split(':').map(Number); const x = new Date(d); x.setHours(h || 0, m || 0, 0, 0); return x; }
function dzTimes() {
  if (DZ.mode === 'open') return { from: null, until: null };
  const from = DZ.from ? withTime(DZ.from, $('dzFromTime').value) : null, until = DZ.to ? withTime(DZ.to, $('dzToTime').value, true) : null;
  return { from, until };
}
function dzMonth(y, m) {
  const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), today = dayOf(new Date());
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="dz-d empty"></span>';
  for (let n = 1; n <= days; n++) {
    const d = new Date(y, m, n), past = d < today;
    const s = sameDay(d, DZ.from), e = sameDay(d, DZ.to), inR = DZ.from && DZ.to && d > DZ.from && d < DZ.to;
    const cls = ['dz-d', past && 'past', inR && 'in', (s || e) && 'end', s && 'rs', e && 'reN', s && DZ.to && 'hasR', sameDay(d, today) && 'today'].filter(Boolean).join(' ');
    // დასაწყისსა და დასასრულზე — დრო ქვემოთ
    const tm = s && e ? `${normTime($('dzFromTime').value)}–${normTime($('dzToTime').value, true)}` : s ? normTime($('dzFromTime').value) : e ? normTime($('dzToTime').value, true) : '';
    cells += `<button type="button" class="${cls}" data-day="${y}-${m}-${n}" ${past ? 'disabled' : ''}><span>${pad2(n)}${tm ? `<small class="dz-t">${tm}</small>` : ''}</span></button>`;
  }
  return `<div class="dz-m"><div class="dz-mh">${KA_MON[m]} ${y}</div><div class="dz-wd">${KA_WD.map(w => `<span>${w}</span>`).join('')}</div><div class="dz-days">${cells}</div></div>`;
}
function dzRenderCal() {
  const v = DZ.view, n = new Date(v.getFullYear(), v.getMonth() + 1, 1), today = dayOf(new Date());
  const canPrev = v > new Date(today.getFullYear(), today.getMonth(), 1);
  $('dzCal').innerHTML = `<button type="button" class="dz-nav prev" ${canPrev ? '' : 'disabled'} aria-label="წინა თვე">‹</button>${dzMonth(v.getFullYear(), v.getMonth())}<i class="dz-vsep"></i>${dzMonth(n.getFullYear(), n.getMonth())}<button type="button" class="dz-nav next" aria-label="შემდეგი თვე">›</button>`;
  $('dzCal').querySelector('.prev').addEventListener('click', () => { DZ.view = new Date(v.getFullYear(), v.getMonth() - 1, 1); dzRenderCal(); });
  $('dzCal').querySelector('.next').addEventListener('click', () => { DZ.view = new Date(v.getFullYear(), v.getMonth() + 1, 1); dzRenderCal(); });
  $('dzCal').querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => {
    const [y, m, d] = b.dataset.day.split('-').map(Number), day = new Date(y, m, d);
    // არჩეულ ველს (დაწყება/დასრულება) ეწერება; დაწყების მერე ავტომატურად დასრულებაზე გადადის
    if (DZ.pick === 'from') { DZ.from = day; if (DZ.to && DZ.to < day) DZ.to = null; DZ.pick = 'to'; }
    else if (DZ.from && day < DZ.from) { DZ.from = day; DZ.to = null; }
    else DZ.to = day;
    dzRenderCal(); dzRender();
  }));
  $('dzFromTxt').textContent = DZ.from ? dShort(DZ.from) + ',' : 'დაწყება';
  $('dzToTxt').textContent = DZ.to ? dShort(DZ.to) + ',' : 'დასრულება';
  $('dzToChip').classList.toggle('empty', !DZ.to);
  $('dzFromChip').classList.toggle('pick', DZ.pick === 'from'); $('dzToChip').classList.toggle('pick', DZ.pick === 'to');
}
function dzRender() {
  const pct = Math.min(90, Math.max(0, Math.round(Number($('dzPct').value) || 0))), keep = $('dzKeep').checked;
  const had = dzRows.filter(p => p.discount > 0).length, tgt = keep ? dzRows.filter(p => !(p.discount > 0)) : dzRows;
  $('dzBadge').textContent = `${dzRows.length} პროდუქტი`;
  $('dzKeepSub').textContent = had ? `${dzRows.length}-დან ${had}-ს უკვე აქვს ფასდაკლება` : 'მოფილტრულებში ფასდაკლებიანი არ არის';
  $('dzTerm').classList.toggle('open', DZ.mode === 'open');
  document.querySelectorAll('.dz-seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === DZ.mode));
  const np = p => GEL(Math.round(p.price * (100 - pct)) / 100);
  $('dzPrev').innerHTML = `<table class="dz-t"><thead><tr><th>ID</th><th>პროდუქტი</th><th class="num">ძველი ფასი</th><th class="c">ფასდაკლება</th><th class="num">ახალი ფასი</th></tr></thead><tbody>${tgt.map(p => `<tr><td class="id">${esc(p.code || '')}</td><td class="nm">${esc(p.name)}${p.discount > 0 ? ` <small>ახლა ${p.discount}%</small>` : ''}</td><td class="num old">${GEL(p.price)}</td><td class="c">${pct ? `<span class="dz-off">-${pct}%</span>` : '<span class="dz-off none">—</span>'}</td><td class="num new">${pct ? np(p) : GEL(p.price)}</td></tr>`).join('') || '<tr><td colspan="5" class="dz-none">შესაცვლელი პროდუქტი არ არის</td></tr>'}</tbody></table>`;
  const { from, until } = dzTimes();
  $('dzInfo').textContent = `შეიცვლება ${tgt.length} პროდუქტი` + (DZ.mode === 'open' ? ' · უვადოდ' : until ? ` · ${dShort(from || new Date())} → ${dShort(midnight(until) ? new Date(until - 60000) : until)}` : '');
  $('dzApply').disabled = !pct || !tgt.length;
}
function dzErr(m) { $('dzErr').textContent = m || ''; }
$('discBulkBtn').addEventListener('click', () => {
  dzRows = visibleRows();
  if (!dzRows.length) { toast('ცხრილში პროდუქტი არ ჩანს — ჯერ გაფილტრე'); return; }
  const now = new Date();
  $('dzPct').value = ''; $('dzName').value = filterDesc() === 'ყველა პროდუქტი' ? '' : filterDesc(); $('dzKeep').checked = false; dzErr('');
  DZ.mode = 'range'; DZ.from = dayOf(now); DZ.to = null; DZ.pick = 'to'; DZ.view = new Date(now.getFullYear(), now.getMonth(), 1);
  $('dzFromTime').value = '00:00'; $('dzToTime').value = '24:00';
  dzRenderCal(); dzRender(); $('discModal').classList.add('open'); setTimeout(() => $('dzName').focus(), 50);
});
['input', 'change'].forEach(ev => { $('dzPct').addEventListener(ev, dzRender); $('dzKeep').addEventListener(ev, dzRender); });
document.querySelectorAll('.dz-step button').forEach(b => b.addEventListener('click', () => { const v = Math.round(Number($('dzPct').value) || 0) + (+b.dataset.st); $('dzPct').value = Math.min(90, Math.max(1, v)); dzRender(); }));
document.querySelectorAll('.dz-seg button').forEach(b => b.addEventListener('click', () => { DZ.mode = b.dataset.mode; dzRenderCal(); dzRender(); }));
['dzFromChip', 'dzToChip'].forEach(id => $(id).addEventListener('click', () => { DZ.pick = id === 'dzFromChip' ? 'from' : 'to'; dzRenderCal(); }));
['dzFromTime', 'dzToTime'].forEach(id => $(id).addEventListener('blur', () => { $(id).value = normTime($(id).value, id === 'dzToTime'); dzTimeLabels(); }));
// დროის წარწერები კალენდარში — მხოლოდ ტექსტი იცვლება (ხელახლა ხატვა დღეზე დაწკაპებას დაკარგავდა)
function dzTimeLabels() {
  const f = normTime($('dzFromTime').value), t = normTime($('dzToTime').value, true);
  document.querySelectorAll('#dzCal .dz-d.end .dz-t').forEach(el => { const b = el.closest('.dz-d'); el.textContent = b.classList.contains('rs') && b.classList.contains('reN') ? `${f}–${t}` : b.classList.contains('rs') ? f : t; });
}   // აქ კალენდარი არ ხელახლა იხატება — თორემ დღეზე დაწკაპება დაიკარგება
const dzClose = () => $('discModal').classList.remove('open');
$('dzClose').addEventListener('click', dzClose); $('dzCancel').addEventListener('click', dzClose);
$('discModal').addEventListener('click', e => { if (e.target.id === 'discModal') dzClose(); });
async function bulkDisc(ids, discount, extra = {}) {
  const d = await api('/api/admin/discounts/bulk', { method: 'PUT', body: JSON.stringify({ ids, discount, ...extra }) });
  await loadProducts(); return d;
}
$('dzApply').addEventListener('click', async () => {
  const pct = Math.round(Number($('dzPct').value) || 0), { from, until } = dzTimes();
  if (!(pct >= 1 && pct <= 90)) return dzErr('ფასდაკლება 1-დან 90%-მდე');
  if (DZ.mode === 'range' && !until) return dzErr('კალენდარში აირჩიე დასრულების დღე, ან „უვადო“');
  if (until && until <= new Date()) return dzErr('დასრულების დრო წარსულშია');
  if (from && until && from >= until) return dzErr('დასრულება დაწყებაზე ადრეა');
  $('dzApply').disabled = true;
  try {
    const d = await bulkDisc(dzRows.map(p => p.id), pct, { from: from ? from.toISOString() : null, until: until ? until.toISOString() : null, group: $('dzName').value.trim() || filterDesc(), keepExisting: $('dzKeep').checked });
    dzClose();
    toast(`${pct}% მიენიჭა ${d.changed} პროდუქტს${d.skipped ? ` · ${d.skipped} გამოტოვდა` : ''}${until ? ' · ' + fmtUntil(until.toISOString(), true) + '-მდე' : ''}`);
  } catch (e) { dzErr(e.message); $('dzApply').disabled = false; }
});
$('dzRemove').addEventListener('click', async () => {
  const ids = dzRows.filter(p => p.discount > 0).map(p => p.id);
  if (!ids.length) return dzErr('მოფილტრულებში ფასდაკლებიანი არ არის');
  if (!confirm(`მოვხსნა ფასდაკლება ${ids.length} პროდუქტს?`)) return;
  try { await bulkDisc(ids, 0); dzClose(); toast(`ფასდაკლება მოეხსნა ${ids.length} პროდუქტს`); } catch (e) { dzErr(e.message); }
});

let DV_TAB = 'on', DV_HIST = null;
const fmtDay = (iso, end) => { let d = new Date(iso); if (end && midnight(d)) d = new Date(d.getTime() - 60000); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`; };
const DV_REASON = { expired: 'ვადა ამოიწურა', removed: 'მოხსნილი', changed: 'შეცვლილი' };
function renderDiscView() {
  const now = new Date();
  const isSched = p => p.discount > 0 && p.discount_from && new Date(p.discount_from) > now;
  const actList = PRODUCTS.filter(discOn), schList = PRODUCTS.filter(isSched);
  $('dvCntOn').textContent = actList.length; $('dvCntSched').textContent = schList.length;
  document.querySelectorAll('#dvTabs [data-dvt]').forEach(b => b.classList.toggle('on', b.dataset.dvt === DV_TAB));
  if ($('dvPer')) $('dvPer').hidden = DV_TAB !== 'done';
  $('dvBadge').textContent = `${actList.length} აქტიური`;
  if (DV_TAB === 'done') return renderDiscDone();
  const on = DV_TAB === 'on' ? actList : schList, groups = new Map();
  for (const p of on.filter(p => p.discount_group)) { const k = p.discount_group; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const exc = on.filter(p => !p.discount_group);
  const sets = (arr, f) => [...new Set(arr.map(f))];
  $('dvStats').innerHTML = `<span class="dv-st g"><i></i>${on.length} პროდუქტი</span><span class="dv-st n"><i></i>${groups.size} ჯგუფი</span><span class="dv-st a"><i></i>${exc.length} გამონაკლისი</span>`;
  const grpHtml = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([name, arr]) => {
    const pc = sets(arr, p => p.discount + '%'), un = sets(arr, p => p.discount_until || '');
    const when = un.length > 1 ? 'სხვადასხვა ვადა' : (isSched(arr[0]) ? `იწყება ${fmtUntil(arr[0].discount_from)} · ` : '') + (un[0] ? leftTxt(un[0]) : 'უვადო');
    return `<div class="dv-card"><b class="dv-pct">${pc.join('/')}</b><div class="dv-gt"><b>${esc(name)}</b><span>${arr.length} პროდუქტი<i>•</i>${when}</span></div>
      <div class="dv-ga"><button type="button" class="dv-btn" data-dvshow="${esc(name)}">ცხრილში</button><button type="button" class="dv-btn del" data-dvrm="${esc(name)}">მოხსნა</button></div></div>`;
  }).join('');
  const excHtml = exc.map(p => `<div class="dv-row"><span class="id">${esc(p.code || '')}</span><span class="nm">${esc(p.name)}</span><span class="pc"><b>${p.discount}%</b></span><span class="un">${isSched(p) ? '⏳ ' + fmtUntil(p.discount_from) + '-დან · ' : ''}${p.discount_until ? fmtUntil(p.discount_until, true) + ' · ' + leftTxt(p.discount_until) : 'უვადო'}</span><button type="button" class="dv-lnk" data-dvone="${p.id}">მოხსნა</button></div>`).join('');
  const emptyG = DV_TAB === 'on' ? 'აქტიური ჯგუფური ფასდაკლება არ არის. გაფილტრე ცხრილი და დააჭირე „ფასდაკლების დამატებას“.' : 'დაგეგმილი ჯგუფური ფასდაკლება არ არის. დაამატე და მიუთითე მომავალი დაწყების თარიღი.';
  $('dvBody').innerHTML = `<h4 class="dv-h">ჯგუფები</h4>${grpHtml || `<div class="dv-empty">${emptyG}</div>`}
    <div class="dv-h2"><h4 class="dv-h">გამონაკლისები</h4></div><p class="dv-hint">ინდივიდუალური</p>
    ${exc.length ? `<div class="dv-list">${excHtml}</div>` : '<div class="dv-empty">გამონაკლისი არ არის.</div>'}`;
  const inTab = DV_TAB === 'on' ? discOn : isSched;
  $('dvBody').querySelectorAll('[data-dvshow]').forEach(b => b.addEventListener('click', () => {
    TV.f = { dgroup: b.dataset.dvshow }; TV.sel = {}; TV.q = ''; $('rbSearch').value = ''; $('discView').classList.remove('open'); renderTable();
  }));
  $('dvBody').querySelectorAll('[data-dvrm]').forEach(b => b.addEventListener('click', async () => {
    const ids = PRODUCTS.filter(p => p.discount_group === b.dataset.dvrm && inTab(p)).map(p => p.id);
    if (!confirm(`მოვხსნა ჯგუფის „${b.dataset.dvrm}“ ფასდაკლება (${ids.length} პროდუქტი)?`)) return;
    try { await bulkDisc(ids, 0); DV_HIST = null; toast('ჯგუფის ფასდაკლება მოიხსნა'); renderDiscView(); } catch (e) { toast(e.message); }
  }));
  $('dvBody').querySelectorAll('[data-dvone]').forEach(b => b.addEventListener('click', async () => {
    try { await bulkDisc([+b.dataset.dvone], 0); DV_HIST = null; toast('ფასდაკლება მოიხსნა'); renderDiscView(); } catch (e) { toast(e.message); }
  }));
}
async function renderDiscDone() {
  if (!DV_HIST) {
    $('dvStats').innerHTML = ''; $('dvBody').innerHTML = '<div class="dv-empty">იტვირთება…</div>';
    try { DV_HIST = await api('/api/admin/discounts/history'); } catch (e) { $('dvBody').innerHTML = `<div class="dv-empty">${esc(e.message)}</div>`; return; }
    if (DV_TAB !== 'done') return;
  }
  // ჯგუფური: ერთი სახელი + % + დასრულების წუთი = ერთი ბარათი
  const cards = new Map(), singles = [], PB = perBounds(DV_PER);
  // პერიოდი: ფასდაკლება, რომელიც ამ პერიოდში ერთი წუთითაც მოქმედებდა
  const hist = PB ? DV_HIST.filter(h => (h.ended_at || '') >= PB.from && (h.started_at || h.ended_at || '') < PB.to) : DV_HIST;
  for (const h of hist) {
    if (!h.grp) { singles.push(h); continue; }
    const k = `${h.grp}|${h.discount}|${(h.ended_at || '').slice(0, 16)}`;
    if (!cards.has(k)) cards.set(k, []); cards.get(k).push(h);
  }
  const period = h => `${h.started_at ? fmtDay(h.started_at) + ' – ' : ''}${fmtDay(h.ended_at, true)}`;
  const cal = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  $('dvStats').innerHTML = `<span class="dv-st n"><i></i>${cards.size} ჯგუფი</span><span class="dv-st a"><i></i>${singles.length} ინდივიდუალური</span>`;
  const cHtml = [...cards.values()].map(arr => { const h = arr[0];
    return `<div class="dv-card done"><b class="dv-pct">−${h.discount}%</b><div class="dv-gt"><b>${esc(h.grp)}</b><span>${arr.length} პროდუქტი<i>•</i><em class="dv-per">${cal}${period(h)}</em></span></div><span class="dv-why ${h.reason}">${DV_REASON[h.reason] || ''}</span></div>`; }).join('');
  const sHtml = singles.map(h => `<div class="dv-row done"><span class="id">${esc(h.code || '')}</span><span class="nm">${esc(h.name || '')}</span><span class="pc"><b>${h.discount}%</b></span><span class="un">${cal}${period(h)}</span><span class="dv-why ${h.reason}">${DV_REASON[h.reason] || ''}</span></div>`).join('');
  $('dvBody').innerHTML = `<h4 class="dv-h">ჯგუფები</h4>${cHtml || '<div class="dv-empty">დასრულებული ჯგუფური ფასდაკლება ჯერ არ არის.</div>'}
    <div class="dv-h2"><h4 class="dv-h">ინდივიდუალური</h4></div>
    ${sHtml ? `<div class="dv-list">${sHtml}</div>` : '<div class="dv-empty">დასრულებული ინდივიდუალური ფასდაკლება არ არის.</div>'}`;
}
document.querySelectorAll('#dvTabs [data-dvt]').forEach(b => b.addEventListener('click', () => { DV_TAB = b.dataset.dvt; renderDiscView(); }));
$('dvAdd').addEventListener('click', () => { $('discView').classList.remove('open'); $('discBulkBtn').click(); });
$('discViewBtn').addEventListener('click', async () => { DV_TAB = 'on'; DV_HIST = null; try { PRODUCTS = await api('/api/admin/products'); renderTable(); } catch (e) {} renderDiscView(); $('discView').classList.add('open'); });
$('dvClose').addEventListener('click', () => $('discView').classList.remove('open'));
$('discView').addEventListener('click', e => { if (e.target.id === 'discView') $('discView').classList.remove('open'); });

async function loadProducts() {
  try { LOW = (await api('/api/admin/settings')).lowStock || 3; } catch (e) {}
  PRODUCTS = await api('/api/admin/products');
  renderTable();
}

/* ---------- მარაგი: შემოსვლა / ჩამოწერა ---------- */
const MOVE_LABEL = { in: 'შემოსვლა', out: 'ჩამოწერა', sale: 'გაყიდვა', set: 'შეცვლა', ret: 'დაბრუნება' };
let stockProd = null, stockKind = 'in';
async function openStock(p) {
  stockProd = p; stockKind = 'in';
  $('stTitle').textContent = p.name;
  $('stThumb').innerHTML = thumbFor(p);
  $('stNow').textContent = p.stock === null || p.stock === undefined ? '∞ (შეუზღუდავი)' : p.stock;
  $('stRes').textContent = p.reserved ? `· დაჯავშნილი ${p.reserved} · თავისუფალი ${freeOf(p)}` : '';
  $('stReason').value = '';
  $('stQty').value = ''; $('stNote').value = '';
  setKind('in');
  $('stockModal').classList.add('open');
  setTimeout(() => $('stQty').focus(), 50);
  $('stMoves').innerHTML = '<p class="muted-note">იტვირთება…</p>';
  try {
    const d = await api(`/api/admin/products/${p.id}/moves`);
    $('stMoves').innerHTML = d.rows.length ? `<table class="mv"><tbody>${d.rows.map(m => `
      <tr><td>${esc(m.created_at.slice(0, 16).replace('T', ' '))}</td><td><span class="mvk ${m.kind}">${MOVE_LABEL[m.kind] || m.kind}</span></td>
      <td class="q ${m.qty < 0 ? 'neg' : 'pos'}">${m.qty > 0 ? '+' : ''}${m.qty}</td><td>${m.balance ?? '∞'}</td><td class="nt">${esc(m.note || '')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted-note">მოძრაობები ჯერ არ არის.</p>';
  } catch (e) { $('stMoves').innerHTML = ''; }
}
function setKind(k) {
  stockKind = k;
  document.querySelectorAll('.st-kind button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $('stSave').textContent = k === 'in' ? '+ შემოსვლის დამატება' : '− ჩამოწერა';
  $('stReasonW').hidden = k !== 'out';
}
document.querySelectorAll('.st-kind button').forEach(b => b.addEventListener('click', () => setKind(b.dataset.k)));
$('stClose').addEventListener('click', () => $('stockModal').classList.remove('open'));
$('stockModal').addEventListener('click', e => { if (e.target.id === 'stockModal') $('stockModal').classList.remove('open'); });
$('stQty').addEventListener('keydown', e => { if (e.key === 'Enter') $('stSave').click(); });
$('stSave').addEventListener('click', async () => {
  try {
    if (stockKind === 'out' && !$('stReason').value) { toast('მიუთითე ჩამოწერის მიზეზი'); $('stReason').focus(); return; }
    const d = await api(`/api/admin/products/${stockProd.id}/stock`, { method: 'POST', body: JSON.stringify({ kind: stockKind, qty: $('stQty').value, note: $('stNote').value, reason: stockKind === 'out' ? $('stReason').value : undefined }) });
    toast(`მარაგი: ${d.stock}`);
    $('stockModal').classList.remove('open');
    loadProducts();
  } catch (e) { toast(e.message); }
});

/* ---------- ჯგუფური შემოსვლა / ჩამოწერა ---------- */
const BS = { kind: 'in', rows: [] }; let bsDDRow = null, bsDDIdx = 0, bsDDList = [];
const bsStock = p => p.stock === null || p.stock === undefined ? null : p.stock;
function bsOpen(kind) {
  BS.kind = kind; BS.rows = []; $('bsNote').value = ''; $('bsErr').textContent = ''; $('bsReason').value = '';
  $('bsRows').innerHTML = ''; bsAddRow(); bsKind(kind);
  $('bsModal').classList.add('open');
  setTimeout(() => $('bsRows').querySelector('.bs-q').focus(), 60);
}
function bsKind(k) {
  BS.kind = k;
  $('bsModal').classList.toggle('out', k === 'out');
  $('bsTitle').textContent = k === 'in' ? 'ჯგუფური შემოსვლა' : 'ჯგუფური ჩამოწერა';
  $('bsIc').innerHTML = k === 'in' ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 12h12"/></svg>';
  $('bsSave').textContent = k === 'in' ? '+ შემოსვლის შენახვა' : '− ჩამოწერა';
  document.querySelectorAll('#bsModal [data-bsk]').forEach(b => b.classList.toggle('on', b.dataset.bsk === k));
  bsCalc();
}
const money = n => n === null || n === undefined || isNaN(n) ? '—' : '₾' + (Math.round(n * 100) / 100).toFixed(2);
function bsAddRow() {
  const r = { p: null, el: document.createElement('div'), edit: null }; BS.rows.push(r);
  r.el.className = 'bs-row empty';
  r.el.innerHTML = `<span class="bs-n"></span><div class="bs-pick"><div class="bs-sel" hidden></div><label class="bs-find"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="bs-q" type="text" placeholder="კოდი ან სახელი…" autocomplete="off"></label></div>
    <span class="bs-c s1 bs-nq">—</span><span class="bs-c bs-nv">—</span><span class="bs-c bs-nu">—</span>
    <span class="bs-c s2"><span class="bs-stp"><input class="bs-qty" type="number" min="1" step="1" placeholder="0" disabled><span class="bs-ar"><button type="button" tabindex="-1" data-st="1">+</button><button type="button" tabindex="-1" data-st="-1">−</button></span></span></span>
    <span class="bs-c"><label class="bs-mon"><i>₾</i><input class="bs-val" type="number" min="0" step="0.01" disabled></label><span class="bs-ov">—</span></span>
    <span class="bs-c"><label class="bs-mon sm"><i>₾</i><input class="bs-unit" type="number" min="0" step="0.01" disabled></label><span class="bs-ou">—</span></span>
    <span class="bs-c s3 bs-fq">—</span><span class="bs-c bs-fv">—</span><span class="bs-c bs-fu">—</span>
    <button type="button" class="bs-x" aria-label="წაშლა" hidden>×</button>`;
  $('bsRows').appendChild(r.el);
  const q = r.el.querySelector('.bs-q'), qty = r.el.querySelector('.bs-qty'), val = r.el.querySelector('.bs-val'), unit = r.el.querySelector('.bs-unit');
  q.addEventListener('input', () => bsSearch(r));
  q.addEventListener('focus', () => { if (q.value.trim()) bsSearch(r); });
  q.addEventListener('blur', () => setTimeout(() => { if (bsDDRow === r) bsDDHide(); }, 150));
  q.addEventListener('keydown', e => {
    if ($('bsDD').hidden || bsDDRow !== r) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bsDDIdx = (bsDDIdx + (e.key === 'ArrowDown' ? 1 : -1) + bsDDList.length) % bsDDList.length; bsDDPaint(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (bsDDList[bsDDIdx]) bsPick(r, bsDDList[bsDDIdx]); }
    else if (e.key === 'Escape') { e.stopPropagation(); bsDDHide(); }
  });
  // ღირ. ↔ ერთ. ღირ.: ბოლოს რომელსაც შეცვლი, ის რჩება, მეორე ითვლება
  const syncMoney = () => { const n = parseInt(qty.value, 10) || 0;
    if (r.edit === 'unit' && unit.value !== '') val.value = n ? (Math.round(+unit.value * n * 100) / 100) : '';
    else if (r.edit === 'val' && val.value !== '') unit.value = n ? (Math.round(+val.value / n * 100) / 100) : '';
  };
  qty.addEventListener('input', () => { syncMoney(); bsCalc(); });
  val.addEventListener('input', () => { r.edit = val.value === '' ? null : 'val'; if (r.edit) syncMoney(); else unit.value = ''; bsCalc(); });
  unit.addEventListener('input', () => { r.edit = unit.value === '' ? null : 'unit'; if (r.edit) syncMoney(); else val.value = ''; bsCalc(); });
  r.el.querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => { if (qty.disabled) return; qty.value = Math.max(1, (parseInt(qty.value, 10) || 0) + +b.dataset.st); syncMoney(); bsCalc(); }));
  const toNext = e => { if (e.key === 'Enter') { e.preventDefault(); const nx = BS.rows[BS.rows.indexOf(r) + 1]; if (nx) nx.el.querySelector('.bs-q').focus(); } };
  qty.addEventListener('keydown', e => { if (e.key === 'Enter' && BS.kind === 'in') { e.preventDefault(); val.focus(); val.select(); } else toNext(e); });
  val.addEventListener('keydown', toNext); unit.addEventListener('keydown', toNext);
  r.el.querySelector('.bs-x').addEventListener('click', () => { BS.rows.splice(BS.rows.indexOf(r), 1); r.el.remove(); if (!BS.rows.some(x => !x.p)) bsAddRow(); bsCalc(); });
  r.el.querySelector('.bs-sel').addEventListener('click', () => { r.el.querySelector('.bs-sel').hidden = true; r.el.querySelector('.bs-find').hidden = false; const i = r.el.querySelector('.bs-q'); i.value = ''; i.focus(); });
  bsCalc();
  return r;
}
function bsSearch(r) {
  const t = r.el.querySelector('.bs-q').value.trim().toLowerCase();
  if (!t) return bsDDHide();
  const used = new Set(BS.rows.filter(x => x !== r && x.p).map(x => x.p.id));
  const score = p => { const c = String(p.code || ''), n = String(p.name || '').toLowerCase();
    return c === t ? 0 : c.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(t) ? 3 : c.includes(t) ? 4 : 9; };
  bsDDList = PRODUCTS.filter(p => !used.has(p.id)).map(p => [score(p), p]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || (a[1].code || 0) - (b[1].code || 0)).slice(0, 8).map(x => x[1]);
  const raw = r.el.querySelector('.bs-q').value.trim();
  bsDDList.push({ __new: true, name: /^\d+$/.test(raw) ? '' : raw });   // ბოლოში ყოველთვის: ახალი პროდუქტის შექმნა
  bsDDRow = r; bsDDIdx = 0;
  const dd = $('bsDD');
  dd.innerHTML = (bsDDList.length === 1 ? '<div class="bs-ddnone">ვერ მოიძებნა</div>' : '') + bsDDList.map((p, i) => p.__new
    ? `<button type="button" class="bs-ddi bs-ddnew" data-i="${i}"><span class="bs-ddplus">+</span><span class="bs-ddn">ახალი პროდუქტის შექმნა${p.name ? `: „${esc(p.name)}“` : ''}</span></button>`
    : `<button type="button" class="bs-ddi" data-i="${i}"><span class="pth">${thumbFor(p)}</span><span class="bs-ddc">${esc(p.code || '')}</span><span class="bs-ddn">${esc(p.name)}</span><span class="bs-dds">${bsStock(p) === null ? '∞' : bsStock(p) + ' ც.'}</span></button>`).join('');
  dd.querySelectorAll('.bs-ddi').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); bsPick(r, bsDDList[+b.dataset.i]); }));
  const rc = r.el.querySelector('.bs-find').getBoundingClientRect();
  Object.assign(dd.style, { left: rc.left + 'px', top: rc.bottom + 4 + 'px', width: Math.max(rc.width, 340) + 'px' });
  dd.hidden = false; bsDDPaint();
}
function bsDDPaint() { $('bsDD').querySelectorAll('.bs-ddi').forEach((b, i) => b.classList.toggle('on', i === bsDDIdx)); }
function bsDDHide() { $('bsDD').hidden = true; bsDDRow = null; }
let BS_NEW = null;   // სტრიქონი, რომლისთვისაც ახალი პროდუქტი იქმნება
function bsPick(r, p) {
  bsDDHide();
  if (p.__new) {
    BS_NEW = r; openCreate();
    $('modalTitle').textContent = 'ახალი პროდუქტი — მარაგისთვის';
    $('fName').value = p.name; $('fStock').value = '0';
    setTimeout(() => $('fName').focus(), 60);
    return;
  }
  const wasEmpty = !r.p; r.p = p;
  const sel = r.el.querySelector('.bs-sel');
  sel.innerHTML = `<span class="pth">${thumbFor(p)}</span><span class="bs-sc">${esc(p.code || '')}</span><span class="bs-sn">${esc(p.name)}</span>`;
  sel.hidden = false; r.el.querySelector('.bs-find').hidden = true;
  r.el.classList.remove('empty'); r.el.querySelector('.bs-x').hidden = false;
  const qty = r.el.querySelector('.bs-qty'); qty.disabled = false; if (!qty.value) qty.value = 1;
  r.el.querySelector('.bs-val').disabled = false; r.el.querySelector('.bs-unit').disabled = false;
  if (wasEmpty && !BS.rows.some(x => !x.p)) bsAddRow();   // შევსებულის ქვემოთ — ახალი ცარიელი სტრიქონი
  bsCalc(); qty.focus(); qty.select();
}
function bsCalc() {
  let n = 0, tot = 0, bad = 0, sumV = 0, sumKnown = true;
  const out = BS.kind === 'out';
  BS.rows.forEach((r, i) => {
    r.el.querySelector('.bs-n').textContent = i + 1;
    const $r = c => r.el.querySelector(c), setT = (c, t, cls) => { const e = $r(c); e.textContent = t; if (cls !== undefined) e.className = e.className.split(' ').filter(x => !['pos', 'neg', 'dn'].includes(x)).concat(cls ? [cls] : []).join(' '); };
    const val = $r('.bs-val'), unit = $r('.bs-unit');
    if (!r.p) { ['.bs-nq', '.bs-nv', '.bs-nu', '.bs-fq', '.bs-fv', '.bs-fu', '.bs-ov', '.bs-ou'].forEach(c => setT(c, '—', '')); r.el.classList.remove('bad'); return; }
    const cur = bsStock(r.p), c0 = r.p.cost ?? null, base = Math.max(0, cur ?? 0), free = cur === null ? 0 : cur - (r.p.reserved || 0);
    const q = Math.max(0, parseInt($r('.bs-qty').value, 10) || 0);
    setT('.bs-nq', cur === null ? '∞' : cur); setT('.bs-nv', c0 === null ? '—' : money(base * c0)); setT('.bs-nu', money(c0));
    // მოძრაობის ღირებულება
    let mv = null;
    if (out) mv = c0 === null ? null : q * c0;
    else mv = val.value !== '' ? +val.value : (c0 === null ? null : q * c0);
    val.placeholder = c0 !== null && q ? (Math.round(q * c0 * 100) / 100).toFixed(2) : '0.00';
    unit.placeholder = c0 !== null ? c0.toFixed(2) : '0.00';
    setT('.bs-ov', q ? money(mv) : '—'); setT('.bs-ou', money(c0));
    const fq = out ? base - q : base + q;
    let fv = null, fu = c0;
    if (out) { fv = c0 === null ? null : fq * c0; }
    else if (mv !== null) { const cv = c0 === null ? 0 : base * c0, bq = c0 === null ? 0 : base; fv = cv + mv; fu = (bq + q) ? fv / (bq + q) : null; if (c0 === null && base) fv = null; }
    setT('.bs-fq', q ? (cur === null && !out ? q : fq) : '—', q ? (fq < 0 ? 'neg' : out ? 'dn' : 'pos') : '');
    setT('.bs-fv', q ? money(fv) : '—'); setT('.bs-fu', q ? money(fu) : '—');
    const over = out && q > free;   // ჩამოწერა — მხოლოდ თავისუფალი მარაგიდან (დაჯავშნილი ხელშეუხებელია)
    r.el.classList.toggle('bad', q > 0 && (fq < 0 || over));
    r.el.title = r.p.reserved ? `დაჯავშნილი ${r.p.reserved} ც. · თავისუფალი ${Math.max(0, free)} ც.` : '';
    if (q) { n++; tot += q; if (mv === null) sumKnown = false; else sumV += mv; }
    if (!q || fq < 0 || over) bad++;
  });
  $('bsMvH').textContent = out ? 'ჩამოწერა' : 'შემოსვლა';
  $('bsSum').innerHTML = n ? `${out ? 'ჩამოსაწერი' : 'ჯამური'} თვითღირებულება: ${sumKnown ? money(sumV) : '—'} <span>(${n} პროდუქტი · ${tot} ცალი)</span>` : '';
  const needReason = out && !$('bsReason').value;
  $('bsErr').textContent = BS.rows.some(r => r.el.classList.contains('bad')) ? 'თავისუფალ მარაგზე მეტს ვერ ჩამოწერ' : needReason && n ? 'მიუთითე ჩამოწერის მიზეზი' : '';
  $('bsReasonW').hidden = !out;
  $('bsSave').disabled = !n || !!bad || needReason;
}
$('bsInBtn').addEventListener('click', () => bsOpen('in'));
$('bsReason').addEventListener('change', bsCalc);
$('bsOutBtn').addEventListener('click', () => bsOpen('out'));
document.querySelectorAll('#bsModal [data-bsk]').forEach(b => b.addEventListener('click', () => bsKind(b.dataset.bsk)));
const bsClose = () => { bsDDHide(); $('bsModal').classList.remove('open'); };
$('bsClose').addEventListener('click', bsClose); $('bsCancel').addEventListener('click', bsClose);
$('bsModal').addEventListener('click', e => { if (e.target.id === 'bsModal') bsClose(); });
$('bsRows').addEventListener('scroll', bsDDHide);
$('bsSave').addEventListener('click', async () => {
  const items = BS.rows.filter(r => r.p).map(r => { const v = r.el.querySelector('.bs-val').value; return { id: r.p.id, qty: parseInt(r.el.querySelector('.bs-qty').value, 10) || 0, value: BS.kind === 'in' && v !== '' ? +v : null }; }).filter(x => x.qty > 0);
  if (!items.length) return;
  $('bsSave').disabled = true;
  try {
    const d = await api('/api/admin/stock/bulk', { method: 'POST', body: JSON.stringify({ kind: BS.kind, note: $('bsNote').value, reason: BS.kind === 'out' ? $('bsReason').value : undefined, items }) });
    toast(`${BS.kind === 'in' ? 'შემოვიდა' : 'ჩამოიწერა'}: ${d.changed} პროდუქტი · ${d.qty} ცალი${d.value ? ' · ' + money(d.value) : ''}`);
    bsClose(); loadProducts();
  } catch (e) { $('bsErr').textContent = e.message; $('bsSave').disabled = false; }
});

/* ---------- თვითღირებულების გადათვლა ---------- */
const fmtDT = iso => { const d = new Date(iso); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
$('recalcBtn').addEventListener('click', async () => {
  const dirty = PRODUCTS.filter(p => p.cost_dirty);
  const msg = dirty.length ? `${dirty.length} პროდუქტი მონიშნულია „გადასათვლელად“.\n\nგადავთვალო ყველა პროდუქტის თვითღირებულება და ჩამოწერების ღირებულება მოძრაობების მიხედვით (საშუალო შეწონილით)?`
    : 'გადავთვალო ყველა პროდუქტის თვითღირებულება და ჩამოწერების ღირებულება მოძრაობების მიხედვით (საშუალო შეწონილით)?';
  if (!confirm(msg)) return;
  try { const r = await api('/api/admin/stock/recalc', { method: 'POST', body: JSON.stringify({}) }); toast(`გადაითვალა: ${r.products} პროდუქტი · ${r.moves} მოძრაობა შესწორდა`); loadProducts(); }
  catch (e) { toast(e.message); }
});

// ერთი პროდუქტის თვითღირებულების გადათვლა მოძრაობების მიხედვით
async function recalcOne(p) {
  const before = p.cost;
  try {
    const r = await api('/api/admin/stock/recalc', { method: 'POST', body: JSON.stringify({ ids: [p.id] }) });
    await loadProducts();
    const q = PRODUCTS.find(x => x.id === p.id), after = q ? q.cost : null;
    const f = v => v === null || v === undefined ? '—' : GEL2(v);
    toast(`${p.name}: თვითღირებულება ${f(before)} → ${f(after)} · ${r.moves} მოძრაობა შესწორდა`);
  } catch (e) { toast(e.message); }
}
/* ---------- მოძრაობის ბარათი ---------- */
function openRowMenu(p, x, y) {
  if (!p) return;
  const m = $('rowMenu');
  m.innerHTML = `<div class="rm-h"><span class="pth">${thumbFor(p)}</span><span><small>${esc(p.code || '')}</small><b>${esc(p.name)}</b></span></div>
    <button type="button" data-rm="card"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 4v16"/></svg>მოძრაობის ბარათის გახსნა</button>
    <button type="button" data-rm="stock"><span class="rm-pm">±</span>მარაგის კორექტირება</button>
    <button type="button" data-rm="recalc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>თვითღირებულების გადათვლა${p.cost_dirty ? ' <i class="rm-dot" title="მონიშნულია გადასათვლელად">●</i>' : ''}</button>
    <button type="button" data-rm="edit"><span class="rm-pm">✎</span>რედაქტირება</button>`;
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(x, innerWidth - w - 8) + 'px'; m.style.top = Math.min(y, innerHeight - h - 8) + 'px';
  m.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { m.hidden = true; const a = b.dataset.rm;
    if (a === 'card') openCard(p.id); else if (a === 'stock') openStock(p); else if (a === 'recalc') recalcOne(p); else openEdit(p); }));
}
addEventListener('mousedown', e => { const m = $('rowMenu'); if (!m.hidden && !m.contains(e.target)) m.hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape') $('rowMenu').hidden = true; });
addEventListener('scroll', () => { $('rowMenu').hidden = true; }, true);

const MC = { pid: null, kind: '', q: '' };
const KIND_CLS = { in: 'in', out: 'out', sale: 'sale', set: 'set', ret: 'in' };
function openCard(pid) {
  MC.pid = pid || null; MC.kind = ''; MC.q = ''; $('mcFind').value = ''; $('mcFrom').value = ''; $('mcTo').value = ''; if (window.MC_PER) MC_PER.paint();
  $('mcModal').classList.add('open'); mcLoad();
}
async function mcLoad() {
  const p = MC.pid ? PRODUCTS.find(x => x.id === MC.pid) : null;
  $('mcSub').textContent = p ? 'მხოლოდ ამ პროდუქტის მოძრაობა' : 'ყველა პროდუქტის მოძრაობა';
  $('mcProd').innerHTML = p ? `<span class="mc-chip"><span class="pth">${thumbFor(p)}</span><small>${esc(p.code || '')}</small><b>${esc(p.name)}</b><button type="button" id="mcAll" title="ყველა პროდუქტი">×</button></span>` : '';
  $('mcProd').hidden = !p; $('mcFindW').hidden = !!p;
  if (p) $('mcAll').addEventListener('click', () => { MC.pid = null; mcLoad(); });
  document.querySelectorAll('#mcKinds [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === MC.kind));
  const qs = new URLSearchParams();
  if (MC.pid) qs.set('product', MC.pid);
  if (MC.kind) qs.set('kind', MC.kind);
  if ($('mcFrom').value) qs.set('from', new Date($('mcFrom').value + 'T00:00').toISOString());
  if ($('mcTo').value) { const t = new Date($('mcTo').value + 'T00:00'); t.setDate(t.getDate() + 1); qs.set('to', t.toISOString()); }
  $('mcBody').innerHTML = '<div class="dv-empty">იტვირთება…</div>';
  let d; try { d = await api('/api/admin/stock/card?' + qs); } catch (e) { $('mcBody').innerHTML = `<div class="dv-empty">${esc(e.message)}</div>`; return; }
  mcRender(d);
}
function mcRender(d) {
  const single = !!MC.pid, t = (MC.q || '').trim();
  let rows = d.rows;
  if (!single && t) rows = rows.filter(r => textMatch(String(r.code || ''), t, false) || textMatch(r.name || '', t, false));
  if (single) rows = rows.slice().reverse();   // ერთი პროდუქტი — ქრონოლოგიურად: საწყისი → მოძრაობები → საბოლოო
  const q = n => n === null || n === undefined ? '' : n, mv = n => n === null || n === undefined ? '<span class="mut">—</span>' : money(Math.abs(n));
  const unit = (qq, vv) => qq > 0 && vv !== null && vv !== undefined ? money(vv / qq) : '<span class="mut">—</span>';
  let tin = 0, tinV = 0, tout = 0, toutV = 0, vKnown = true;
  const body = rows.map(r => {
    const isIn = r.qty > 0;
    if (isIn) { tin += r.qty; if (r.value === null) vKnown = false; else tinV += r.value; } else { tout += -r.qty; if (r.value === null) vKnown = false; else toutV += -r.value; }
    const note = [r.reason ? `<b class="mc-rsn">${esc(r.reason)}</b>` : '', esc([r.order_id && !/შეკვეთა/.test(r.note || '') ? `შეკვეთა #${r.order_id}` : '', r.note || ''].filter(Boolean).join(' · '))].filter(Boolean).join(' ');
    return `<tr><td class="dt">${fmtDT(r.created_at)}</td><td><span class="mvk ${KIND_CLS[r.kind] || ''}">${MOVE_LABEL[r.kind] || r.kind}</span>${isIn && !r.priced ? ' <i class="cw unp" title="ფასის გარეშე შემოსვლა">₾?</i>' : ''}</td>
      ${single ? '' : `<td class="id">${esc(r.code || '')}</td><td class="nm"><button type="button" class="mc-pl" data-mcp="${r.product_id}">${esc(r.name)}</button></td>`}
      <td class="nt">${note}</td>
      <td class="n in">${isIn ? r.qty : ''}</td><td class="n in v">${isIn ? `<button type="button" class="mc-ev${r.priced ? '' : ' unp'}" data-ev="${r.id}" data-q="${r.qty}" data-name="${esc(r.name)}" data-val="${r.priced && r.value !== null ? r.value : ''}" title="${r.priced ? 'ღირებულების შესწორება' : 'ფასის მითითება'}">${r.priced ? mv(r.value) : 'ფასი?'}</button>` : ''}</td>
      <td class="n out">${!isIn ? -r.qty : ''}</td><td class="n out v">${!isIn ? mv(r.value) : ''}</td>
      <td class="n b">${q(r.bal_q)}</td><td class="n b v">${mv(r.bal_v)}</td><td class="n b u">${unit(r.bal_q, r.bal_v)}</td></tr>`;
  }).join('');
  const cols = single ? 3 : 5;
  const op = single && d.opening ? `<tr class="mc-open"><td colspan="${cols}">საწყისი ნაშთი</td><td class="n in"></td><td class="n in v"></td><td class="n out"></td><td class="n out v"></td><td class="n b">${d.opening.q}</td><td class="n b v">${mv(d.opening.v)}</td><td class="n b u">${unit(d.opening.q, d.opening.v)}</td></tr>` : '';
  const last = single && rows.length ? rows[rows.length - 1] : null;
  const tot = `<tr class="mc-tot"><td colspan="${cols}">${single ? 'ბრუნვა / საბოლოო ნაშთი' : `სულ (${rows.length} მოძრაობა)`}</td><td class="n in">${tin || ''}</td><td class="n in v">${tin ? (vKnown ? money(tinV) : '—') : ''}</td><td class="n out">${tout || ''}</td><td class="n out v">${tout ? (vKnown ? money(toutV) : '—') : ''}</td>
    <td class="n b">${last ? q(last.bal_q) : ''}</td><td class="n b v">${last ? mv(last.bal_v) : ''}</td><td class="n b u">${last ? unit(last.bal_q, last.bal_v) : ''}</td></tr>`;
  $('mcBody').innerHTML = rows.length || op ? `<table class="mc-t"><thead>
      <tr><th rowspan="2">თარიღი</th><th rowspan="2">ოპერაცია</th>${single ? '' : '<th rowspan="2">კოდი</th><th rowspan="2">პროდუქტი</th>'}<th rowspan="2">შენიშვნა</th><th colspan="2" class="g in">შემოსვლა</th><th colspan="2" class="g out">გასვლა</th><th colspan="3" class="g b">ნაშთი</th></tr>
      <tr><th class="n in">რაოდ.</th><th class="n in">ღირ.</th><th class="n out">რაოდ.</th><th class="n out">ღირ.</th><th class="n b">რაოდ.</th><th class="n b">ღირ.</th><th class="n b">ერთ. ღირ.</th></tr></thead>
    <tbody>${single ? op : ''}${body || `<tr><td colspan="${cols + 7}" class="mc-none">ამ პერიოდში მოძრაობა არ არის</td></tr>`}${rows.length ? tot : ''}</tbody></table>` : '<div class="dv-empty">მოძრაობა არ არის.</div>';
  $('mcBody').querySelectorAll('[data-mcp]').forEach(b => b.addEventListener('click', () => { MC.pid = +b.dataset.mcp; mcLoad(); }));
  $('mcBody').querySelectorAll('[data-ev]').forEach(b => b.addEventListener('click', () => mcEditValue(b)));
  MC_LAST = d;
}
let MC_LAST = null;
// შემოსვლის ღირებულების მითითება / შესწორება პირდაპირ ბარათიდან
function mcEditValue(b) {
  const td = b.parentNode, q = +b.dataset.q;
  td.innerHTML = `<span class="mc-ed"><label class="bs-mon"><i>₾</i><input type="number" min="0" step="0.01" value="${b.dataset.val}" placeholder="ჯამი"></label><small>${q} ც.</small><button type="button" class="ok" title="შენახვა">✓</button><button type="button" class="no" title="გაუქმება">×</button></span>`;
  const inp = td.querySelector('input'); inp.focus(); inp.select();
  const save = async () => {
    try {
      const d = await api('/api/admin/stock/moves/' + b.dataset.ev, { method: 'PUT', body: JSON.stringify({ value: inp.value === '' ? null : +inp.value }) });
      if (d.laterOuts && confirm(`„${b.dataset.name}“ — ამ შემოსვლის შემდეგ არის ${d.laterOuts} ჩამოწერა/გაყიდვა, რომელთა ღირებულებაც ძველი ფასით დაითვალა.\n\nგადავთვალო ამ პროდუქტის თვითღირებულება ავტომატურად?`)) {
        const r = await api('/api/admin/stock/recalc', { method: 'POST', body: JSON.stringify({ ids: [d.product_id] }) });
        toast(`გადაითვალა · ${r.moves} მოძრაობა შესწორდა`);
      } else toast(d.laterOuts ? 'შენახულია · პროდუქტი მონიშნულია „გადასათვლელად“' : 'შენახულია · თვითღირებულება განახლდა');
      await loadProducts(); mcLoad();
    } catch (e) { toast(e.message); }
  };
  td.querySelector('.ok').addEventListener('click', save);
  td.querySelector('.no').addEventListener('click', () => MC_LAST && mcRender(MC_LAST));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); MC_LAST && mcRender(MC_LAST); } });
}
$('mcBtn').addEventListener('click', () => openCard(null));
$('mcClose').addEventListener('click', () => $('mcModal').classList.remove('open'));
$('mcModal').addEventListener('click', e => { if (e.target.id === 'mcModal') $('mcModal').classList.remove('open'); });
document.querySelectorAll('#mcKinds [data-k]').forEach(b => b.addEventListener('click', () => { MC.kind = b.dataset.k; mcLoad(); }));
$('mcFrom').addEventListener('change', mcLoad); $('mcTo').addEventListener('change', mcLoad);
$('mcFind').addEventListener('input', () => { MC.q = $('mcFind').value; if (MC_LAST) mcRender(MC_LAST); });

/* ---------- მასობრივი მოქმედებები (მოფილტრულებზე) ---------- */
const filteredIds = () => visibleRows().map(p => p.id);
async function baVisible(show) {
  const ids = filteredIds();
  if (!ids.length) return toast('ცხრილში პროდუქტი არ ჩანს');
  const desc = filterDesc();
  if (!confirm(`${show ? 'გამოვაჩინო' : 'დავმალო'} საიტზე ${ids.length} პროდუქტი${desc ? ` (${desc})` : ' (ყველა!)'}?`)) return;
  try { const d = await api('/api/admin/bulk/products', { method: 'PUT', body: JSON.stringify({ ids, action: 'visible', value: show }) }); toast(`${show ? 'გამოჩნდა' : 'დაიმალა'}: ${d.changed} პროდუქტი`); loadProducts(); }
  catch (e) { toast(e.message); }
}
$('baHideBtn').addEventListener('click', () => baVisible(false));
$('baShowBtn').addEventListener('click', () => baVisible(true));

const BA = { dir: 1, mode: 'fix', rows: [] };
function baNew(p) {
  const a = (+$('baAmt').value || 0) * BA.dir, step = +$('baRound').value;
  let np = BA.mode === 'pct' ? p.price * (1 + a / 100) : p.price + a;
  np = step ? Math.round(np / step) * step : Math.round(np * 100) / 100;
  return Math.max(0, Math.round(np * 100) / 100);
}
function baRender() {
  document.querySelectorAll('#baDir [data-d]').forEach(b => b.classList.toggle('on', +b.dataset.d === BA.dir));
  document.querySelectorAll('#baMode [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === BA.mode));
  const amt = +$('baAmt').value || 0;
  let ch = 0, neg = 0;
  $('baPrev').innerHTML = `<table class="dz-t"><thead><tr><th>ID</th><th>პროდუქტი</th><th class="num">ძველი ფასი</th><th class="c">ცვლილება</th><th class="num">ახალი ფასი</th><th class="num">მარჟა</th></tr></thead><tbody>${BA.rows.map(p => {
    const np = baNew(p), d = Math.round((np - p.price) * 100) / 100; if (d) ch++;
    const m = p.cost !== null && p.cost !== undefined && np > 0 ? Math.round((np - p.cost) / np * 100) : null; if (m !== null && m < 0) neg++;
    return `<tr><td class="id">${esc(p.code || '')}</td><td class="nm">${esc(p.name)}</td><td class="num old">${GEL2(p.price)}</td><td class="c">${d ? `<span class="dz-off ${d > 0 ? 'up' : ''}">${d > 0 ? '+' : '−'}${GEL2(Math.abs(d)).replace('−', '')}</span>` : '<span class="dz-off none">—</span>'}</td><td class="num new">${GEL2(np)}</td><td class="num ${m !== null && m < 0 ? 'negm' : ''}">${m === null ? '—' : m + '%'}</td></tr>`; }).join('')}</tbody></table>`;
  $('baSum').textContent = amt ? `შეიცვლება ${ch} პროდუქტის ფასი` : 'მიუთითე ცვლილება';
  $('baErr').textContent = neg ? `${neg} პროდუქტი ზარალში გავა (ფასი < თვითღირებულება)` : '';
  $('baSave').disabled = !amt || !ch;
}
$('baPriceBtn').addEventListener('click', () => {
  BA.rows = visibleRows(); if (!BA.rows.length) return toast('ცხრილში პროდუქტი არ ჩანს');
  const desc = filterDesc();
  $('baSub').textContent = `${BA.rows.length} პროდუქტი${desc ? ' · ' + desc : ' · ყველა'}`;
  BA.dir = 1; BA.mode = 'fix'; $('baAmt').value = ''; $('baRound').value = '0';
  $('baModal').classList.add('open'); baRender(); setTimeout(() => $('baAmt').focus(), 60);
});
document.querySelectorAll('#baDir [data-d]').forEach(b => b.addEventListener('click', () => { BA.dir = +b.dataset.d; baRender(); }));
document.querySelectorAll('#baMode [data-m]').forEach(b => b.addEventListener('click', () => { BA.mode = b.dataset.m; baRender(); }));
$('baAmt').addEventListener('input', baRender); $('baRound').addEventListener('change', baRender);
const baClose = () => $('baModal').classList.remove('open');
$('baClose').addEventListener('click', baClose); $('baCancel').addEventListener('click', baClose);
$('baModal').addEventListener('click', e => { if (e.target.id === 'baModal') baClose(); });
$('baSave').addEventListener('click', async () => {
  const amt = (+$('baAmt').value || 0) * BA.dir;
  $('baSave').disabled = true;
  try {
    const d = await api('/api/admin/bulk/products', { method: 'PUT', body: JSON.stringify({ ids: BA.rows.map(p => p.id), action: 'price', mode: BA.mode, amount: amt, round: +$('baRound').value }) });
    toast(`ფასი შეიცვალა ${d.changed} პროდუქტზე`); baClose(); loadProducts();
  } catch (e) { $('baErr').textContent = e.message; $('baSave').disabled = false; }
});

/* ---------- საიტზე განლაგება (Merchandising) — გადათრევით ---------- */
const MG = { type: 'plant', order: [], dirty: false };
function mgLoad() {
  MG.order = PRODUCTS.filter(p => p.type === MG.type).sort((a, b) => (a.sort - b.sort) || (a.id - b.id)).map(p => p.id);
  MG.dirty = false; mgRender();
}
function mgRender() {
  document.querySelectorAll('#mgTabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === MG.type));
  const byId = new Map(PRODUCTS.map(p => [p.id, p]));
  $('mgGrid').innerHTML = MG.order.map((id, i) => { const p = byId.get(id); const f = freeOf(p);
    return `<div class="mg-card${p.active ? '' : ' off'}${f !== null && f <= 0 ? ' out' : ''}" draggable="true" data-id="${id}">
      <span class="mg-n">${i + 1}</span><span class="mg-grip">⠿</span>
      <div class="mg-th">${thumbFor(p)}</div><b>${esc(p.name)}</b>
      <span class="mg-p">${discOn(p) ? `<s>${GEL2(p.price)}</s> ${GEL2(finalPrice(p))}` : GEL2(p.price)}</span>
      ${!p.active ? '<i class="mg-tag">დამალული</i>' : f !== null && f <= 0 ? '<i class="mg-tag">ამოიწურა</i>' : ''}</div>`; }).join('') || '<div class="dv-empty">ამ კატეგორიაში პროდუქტი არ არის.</div>';
  $('mgSave').disabled = !MG.dirty;
  $('mgSum').textContent = MG.dirty ? 'განლაგება შეიცვალა — არ დაგავიწყდეს შენახვა' : 'დაიჭირე ბარათი და გადაიტანე სასურველ ადგილას. დამალული და ამოწურული საიტზე არ ჩანს.';
  let drag = null;
  $('mgGrid').querySelectorAll('.mg-card').forEach(c => {
    c.addEventListener('dragstart', e => { drag = c; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.dataset.id); });
    c.addEventListener('dragend', () => { c.classList.remove('drag'); $('mgGrid').querySelectorAll('.over').forEach(x => x.classList.remove('over')); drag = null; });
    c.addEventListener('dragover', e => { if (!drag || drag === c) return; e.preventDefault();
      const r = c.getBoundingClientRect(), after = (e.clientX - r.left) > r.width / 2;
      c.parentNode.insertBefore(drag, after ? c.nextSibling : c);
      MG.order = [...$('mgGrid').querySelectorAll('.mg-card')].map(x => +x.dataset.id); MG.dirty = true;
      $('mgGrid').querySelectorAll('.mg-n').forEach((n, i) => { n.textContent = i + 1; });
      $('mgSave').disabled = false; $('mgSum').textContent = 'განლაგება შეიცვალა — არ დაგავიწყდეს შენახვა'; });
  });
}
$('merchBtn').addEventListener('click', () => { MG.type = 'plant'; $('mgModal').classList.add('open'); mgLoad(); });
document.querySelectorAll('#mgTabs [data-t]').forEach(b => b.addEventListener('click', () => {
  if (MG.dirty && !confirm('განლაგება არ შეინახა. გადავიდე მაინც?')) return; MG.type = b.dataset.t; mgLoad(); }));
$('mgReset').addEventListener('click', mgLoad);
const mgClose = () => { if (MG.dirty && !confirm('განლაგება არ შეინახა. დავხურო მაინც?')) return; $('mgModal').classList.remove('open'); };
$('mgClose').addEventListener('click', mgClose);
$('mgModal').addEventListener('click', e => { if (e.target.id === 'mgModal') mgClose(); });
$('mgSave').addEventListener('click', async () => {
  try { await api('/api/admin/sort/products', { method: 'PUT', body: JSON.stringify({ ids: MG.order }) }); toast('განლაგება შენახულია — საიტზე ასე გამოჩნდება'); await loadProducts(); mgLoad(); }
  catch (e) { $('mgErr').textContent = e.message; }
});

async function delProduct(id) {
  if (!confirm('წავშალო ეს პროდუქტი?')) return;
  await api('/api/admin/products/' + id, { method: 'DELETE' });
  toast('წაიშალა'); loadProducts();
}

/* ---------- თამაშის ტეგები ---------- */
const Q = window.QuizData;
function chipBox(id, map, name) {
  $(id).innerHTML = Object.entries(map).map(([k, v]) =>
    `<label><input type="checkbox" name="${name}" value="${k}">${esc(typeof v === 'string' ? v : v.label)}</label>`).join('');
}
chipBox('fTraits', Q.TRAITS, 'trait');
chipBox('fColors', Q.COLORS, 'color');
chipBox('fRecips', Q.RECIPIENTS, 'rec');
const setChecks = (name, vals) => document.querySelectorAll(`input[name="${name}"]`).forEach(i => { i.checked = (vals || []).includes(i.value); });
const getChecks = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);
function fillQuiz(p, type) {
  const q = (p && p.attrs && p.attrs.quiz) || {};
  setChecks('trait', q.traits); setChecks('color', q.colors); setChecks('rec', q.recipients);
  $('fKind').value = q.kind || ((p && ['peony', 'ranunculus', 'wildmix'].includes(p.shape)) ? 'bouquet' : 'plant');
  $('fDesc').value = q.desc || '';
  $('fStock').value = p && p.stock !== null && p.stock !== undefined ? p.stock : '';
}
function readQuiz(type) {
  const q = { traits: getChecks('trait') };
  if (type === 'plant') Object.assign(q, { colors: getChecks('color'), recipients: getChecks('rec'), kind: $('fKind').value, desc: $('fDesc').value.trim() });
  return q;
}

/* ---------- product modal ---------- */
function fillShapeSelect() {
  $('fShapePlant').innerHTML = FesviSVG.PLANT_SHAPES
    .map(s => `<option value="${s}">${s}</option>`).join('');
}
/* ---------- თავსებადობა: მცენარე → რომელ ქოთნებსა/შეფუთვებში ეტევა ----------
   მონიშვნა ავტომატურია ზომით (ქოთნის „ეტევა სიმაღლემდე“ vs მცენარის სიმაღლე);
   ხელით შეცვლილი ინახება attrs.fit-ში და ზომით წესს აუქმებს მხოლოდ იმ ერთზე. */
let FIT_OV = {};
const fitDraft = () => ({ attrs: { h: $('fH').value, fit: FIT_OV } });
function fitRender() {
  const d = fitDraft(), h = Compat.heightOf(d);
  let manual = 0, off = 0;
  const one = p => {
    const auto = Compat.autoFits(d, p), on = Compat.fits(d, p), man = Object.prototype.hasOwnProperty.call(FIT_OV, String(p.id));
    if (man) manual++; if (!on) off++;
    const mx = Compat.maxhOf(p);
    return `<label class="fit-chip${on ? ' on' : ''}${man ? ' man' : ''}" title="${man ? 'ხელით მონიშნული' : auto ? 'ეტევა ზომით' : 'ზომით არ ეტევა'}">
      <input type="checkbox" data-fit="${p.id}"${on ? ' checked' : ''}><span>${esc(p.name)}</span>${mx ? `<em>≤${mx}</em>` : ''}${man ? '<i>ხელით</i>' : ''}</label>`;
  };
  const list = t => PRODUCTS.filter(p => p.type === t).sort((a, b) => (a.sort - b.sort) || (a.id - b.id));
  $('fFitPot').innerHTML = list('pot').map(one).join('') || '<span class="fit-none">ქოთანი არ არის</span>';
  $('fFitPkg').innerHTML = list('pkg').map(one).join('') || '<span class="fit-none">შეფუთვა არ არის</span>';
  $('fFitAuto').hidden = !manual;
  $('fFitHint').textContent = (h === null ? 'სიმაღლე მიუთითე (მაგ. 30 სმ), რომ ზომით ავტომატურად მოინიშნოს. ' : `სიმაღლე ${h} სმ. `)
    + (off ? `საიტზე ${off} ქოთანი/შეფუთვა მკრთლად გამოჩნდება და ვერ აირჩევა.` : 'ეტევა ყველაში.');
}
document.addEventListener('change', e => {
  const c = e.target.closest && e.target.closest('[data-fit]'); if (!c) return;
  const p = PRODUCTS.find(x => x.id === Number(c.dataset.fit)); if (!p) return;
  const auto = Compat.autoFits({ attrs: { h: $('fH').value } }, p);
  if (c.checked === auto) delete FIT_OV[p.id]; else FIT_OV[p.id] = c.checked ? 1 : 0;
  fitRender();
});
$('fFitAuto').addEventListener('click', () => { FIT_OV = {}; fitRender(); });
$('fH').addEventListener('input', () => { if ($('fType').value === 'plant') fitRender(); });

function syncGroups() {
  const t = $('fType').value;
  $('catList').innerHTML = [...new Set((CAT_SUGGEST[t] || []).concat(PRODUCTS.filter(p => p.type === t).map(p => (p.attrs || {}).cat).filter(Boolean)))].map(c => `<option value="${esc(c)}">`).join('');
  $('grpPlant').style.display = t === 'plant' ? 'block' : 'none';
  $('grpPot').style.display = t === 'pot' ? 'block' : 'none';
  $('grpPkg').style.display = t === 'pkg' ? 'block' : 'none';
  $('grpExtra').style.display = t === 'extra' ? 'block' : 'none';
  $('fMaxHRow').style.display = t === 'pot' || t === 'pkg' ? 'block' : 'none';
  if (t === 'plant') fitRender();
  $('grpQuizPlant').style.display = t === 'plant' ? 'block' : 'none';
  $('grpFit').style.display = t === 'plant' ? '' : 'none';
  $('peSub').textContent = { plant: 'მცენარე / ყვავილი', pot: 'ქოთანი / ვაზა', pkg: 'შეფუთვა', extra: 'სხვა' }[t] || '';
  updateModalPreview();
}
function updateModalPreview() {
  const t = $('fType').value;
  let svg = '';
  if (t === 'plant') svg = FesviSVG.plantThumb({ shape: $('fShapePlant').value });
  else if (t === 'pot') svg = FesviSVG.potThumb({ shape: $('fPotShape').value, color: $('fColor').value });
  else if (t === 'extra') svg = FesviSVG.extraThumb({ shape: $('fShapeExtra').value });
  else svg = FesviSVG.pkgThumb({ shape: $('fShapePkg').value });
  if (imgState.remove) imgState.url = null;
  const src = imgState.data || imgState.url;
  $('modalPreview').innerHTML = src ? `<img src="${esc(src)}" alt="">` : svg;
  $('fImageRemove').style.display = src ? 'inline-block' : 'none';
}

/* ფოტო: ბრაუზერშივე ვაპატარავებთ (მაქს. 1000px, JPEG) */
let imgState = { url: null, data: null, remove: false };
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 1000, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('ფოტო ვერ წავიკითხე'));
    img.src = URL.createObjectURL(file);
  });
}
$('fImage').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { imgState.data = await resizeImage(f); imgState.remove = false; updateModalPreview(); }
  catch (err) { toast(err.message); }
  e.target.value = '';
});
$('fImageRemove').addEventListener('click', () => { imgState = { url: null, data: null, remove: true }; updateModalPreview(); });
['fType', 'fShapePlant', 'fShapePkg', 'fColor'].forEach(id =>
  document.addEventListener('DOMContentLoaded', () => {}));

$('fType').addEventListener('change', syncGroups);
$('fShapePlant').addEventListener('change', updateModalPreview);
$('fShapePkg').addEventListener('change', updateModalPreview);
$('fShapeExtra').addEventListener('change', updateModalPreview);
$('fColor').addEventListener('input', updateModalPreview);
$('fPotShape').addEventListener('change', updateModalPreview);

function openCreate() {
  $('modalTitle').textContent = 'ახალი პროდუქტი';
  $('fId').value = ''; $('fType').value = 'plant'; $('fType').disabled = false;
  $('fName').value = ''; $('fPrice').value = '0'; $('fSort').value = '0'; $('fActive').value = '1';
  $('fShapePlant').value = FesviSVG.PLANT_SHAPES[0]; $('fShapePkg').value = 'plain';
  $('fColor').value = '#C77B53'; $('fH').value = ''; $('fLight').value = ''; $('fWater').value = ''; $('fTemp').value = ''; $('fCare').value = ''; $('fPDesc').value = ''; $('fPDescEn').value = '';
  FIT_OV = {}; $('fMaxH').value = '';
  $('fPotShape').value = 'pot'; $('fPotSize').value = ''; $('fCat').value = ''; $('fDiscount').value = ''; $('fDiscountUntil').value = ''; $('fStock').value = '';
  fillQuiz(null, 'plant');
  imgState = { url: null, data: null, remove: false };
  $('modalErr').style.display = 'none';
  syncGroups(); openModal();
}
function openEdit(p) {
  $('modalTitle').textContent = 'რედაქტირება';
  $('fId').value = p.id; $('fType').value = p.type; $('fType').disabled = true;
  $('fName').value = p.name; $('fPrice').value = p.price; $('fSort').value = p.sort; $('fActive').value = p.active ? '1' : '0';
  if (p.type === 'plant') {
    $('fShapePlant').value = p.shape || FesviSVG.PLANT_SHAPES[0];
    $('fH').value = p.attrs.h || ''; $('fLight').value = p.attrs.light || ''; $('fWater').value = p.attrs.water || '';
    $('fTemp').value = p.attrs.temp || ''; $('fCare').value = p.attrs.care || ''; $('fPDesc').value = p.attrs.desc || ''; $('fPDescEn').value = p.attrs.descEn || '';
  } else if (p.type === 'pot') {
    $('fColor').value = p.color || '#C77B53';
    $('fPotShape').value = p.shape === 'vase' ? 'vase' : 'pot';
    $('fPotSize').value = (p.attrs && p.attrs.size) || '';
  } else if (p.type === 'extra') {
    $('fShapeExtra').value = p.shape || 'card';
  } else {
    $('fShapePkg').value = p.shape || 'plain';
  }
  FIT_OV = Object.assign({}, (p.attrs && p.attrs.fit) || {}); $('fMaxH').value = (p.attrs && p.attrs.maxh) || '';
  imgState = { url: p.image, data: null, remove: false };
  $('fCat').value = (p.attrs && p.attrs.cat) || ''; $('fDiscount').value = p.discount || ''; $('fDiscountUntil').value = toLocalInput(p.discount_until);
  fillQuiz(p, p.type);
  $('modalErr').style.display = 'none';
  syncGroups(); openModal();
}
function openModal() { $('prodModal').classList.add('open'); }
function closeModal() { $('prodModal').classList.remove('open'); BS_NEW = null; }
$('addProductBtn').addEventListener('click', openCreate);
$('modalClose').addEventListener('click', closeModal);
$('peCancel').addEventListener('click', closeModal);
$('prodModal').addEventListener('click', e => { if (e.target.id === 'prodModal') closeModal(); });

$('saveProduct').addEventListener('click', async () => {
  const id = $('fId').value;
  const type = $('fType').value;
  const body = {
    type, name: $('fName').value.trim(), price: Number($('fPrice').value) || 0,
    sort: Number($('fSort').value) || 0, active: $('fActive').value === '1', attrs: {}
  };
  if (!body.name) { $('modalErr').textContent = 'სახელი სავალდებულოა'; $('modalErr').style.display = 'block'; return; }
  const maxh = Number($('fMaxH').value) > 0 ? Number($('fMaxH').value) : undefined;
  if (type === 'plant') { body.shape = $('fShapePlant').value; body.attrs = { h: $('fH').value.trim(), light: $('fLight').value.trim(), water: $('fWater').value.trim() }; for (const [k, id] of [['temp', 'fTemp'], ['care', 'fCare'], ['desc', 'fPDesc'], ['descEn', 'fPDescEn']]) { const v = $(id).value.trim(); if (v) body.attrs[k] = v; } if (Object.keys(FIT_OV).length) body.attrs.fit = FIT_OV; }
  else if (type === 'pot') { body.shape = $('fPotShape').value; body.color = $('fColor').value; body.attrs = { size: $('fPotSize').value.trim(), maxh }; }
  else if (type === 'extra') { body.shape = $('fShapeExtra').value; }
  else { body.shape = $('fShapePkg').value; body.attrs = { maxh }; }
  body.stock = $('fStock').value === '' ? null : Number($('fStock').value);
  body.attrs.cat = $('fCat').value.trim();
  body.discount = Number($('fDiscount').value) || 0;
  body.discount_until = fromLocalInput($('fDiscountUntil').value);
  if (body.discount && body.discount_until && new Date(body.discount_until) <= new Date()) { $('modalErr').textContent = 'ფასდაკლების ვადა წარსულშია'; $('modalErr').style.display = 'block'; return; }
  body.attrs = Object.assign({}, body.attrs, { quiz: readQuiz(type) });
  if (imgState.data) body.image = imgState.data;
  else if (imgState.remove) body.removeImage = true;
  const btn = $('saveProduct'); btn.disabled = true;
  try {
    if (id) await api('/api/admin/products/' + id, { method: 'PUT', body: JSON.stringify(body) });
    const res = id ? null : await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) });
    const bsRow = BS_NEW; closeModal(); toast('შენახულია'); await loadProducts();
    if (!id && bsRow && res && res.id && BS.rows.includes(bsRow)) { const np = PRODUCTS.find(x => x.id === res.id); if (np) bsPick(bsRow, np); }
  } catch (e) { $('modalErr').textContent = e.message; $('modalErr').style.display = 'block'; }
  finally { btn.disabled = false; }
});

/* ---------- orders ---------- */
const OS_LBL = { res: '🔒 მარაგი დაჯავშნილია', sold: '✓ მარაგი ჩამოწერილია', rel: '↺ ჯავშანი მოხსნილია' };
async function loadOrders() {
  let rows = await api('/api/admin/orders');
  const all = rows.length, B = perBounds(ORD_PER);
  // created_at = „YYYY-MM-DD HH:MM“ (UTC)
  if (B) rows = rows.filter(o => { const t = new Date(String(o.created_at).replace(' ', 'T') + 'Z').toISOString(); return t >= B.from && t < B.to; });
  if (!rows.length) { $('orderList').innerHTML = `<p class="muted-note">${all ? 'ამ პერიოდში შეკვეთა არ არის.' : 'ჯერ შეკვეთები არ არის.'}</p>`; return; }
  $('orderList').innerHTML = `<table>
    <thead><tr>
      <th>#</th><th>თარიღი</th><th>კლიენტი</th><th>კონტაქტი</th><th>ნივთები</th><th>ჯამი</th><th>სტატუსი</th>
    </tr></thead>
    <tbody>${rows.map(o => `
      <tr>
        <td><b>${esc(o.code || '#' + o.id)}</b></td>
        <td>${o.created_at}</td>
        <td><b>${o.customer_name}</b><br><span class="muted-note">${o.address || ''}</span></td>
        <td>${o.phone || '—'}<br><span class="muted-note">${o.email || ''}</span></td>
        <td class="it-line">${o.items.map(i => `${i.label} ×${i.qty}`).join('\n')}</td>
        <td><b>${GEL(o.total)}</b>${o.discount ? `<br><span class="muted-note">−${GEL(o.discount)} · ${esc(o.coupon || '')}</span>` : ''}</td>
        <td>
          <select class="status-sel" data-id="${o.id}" data-prev="${esc(o.status)}">
            ${['new', 'მუშავდება', 'გაგზავნილი', 'დასრულდა', 'გაუქმდა'].map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <div class="os-st ${o.stock_state || ''}">${OS_LBL[o.stock_state] || ''}</div>
        </td>
      </tr>`).join('')}</tbody></table>`;
  document.querySelectorAll('.status-sel').forEach(sel => sel.addEventListener('change', async () => {
    try {
      const d = await api('/api/admin/orders/' + sel.dataset.id + '/status', { method: 'PUT', body: JSON.stringify({ status: sel.value }) });
      sel.dataset.prev = sel.value; const b = sel.parentNode.querySelector('.os-st'); b.className = 'os-st ' + d.stock_state; b.textContent = OS_LBL[d.stock_state] || '';
      toast({ sold: 'სტატუსი განახლდა · მარაგი ჩამოიწერა', rel: 'სტატუსი განახლდა · ჯავშანი მოიხსნა', res: 'სტატუსი განახლდა · მარაგი დაჯავშნილია' }[d.stock_state] || 'სტატუსი განახლდა');
      loadProducts();
    } catch (e) { sel.value = sel.dataset.prev; toast(e.message); }
  }));
}
$('refreshOrders').addEventListener('click', loadOrders);
$('exportBtn').addEventListener('click', () => { const B = perBounds(ORD_PER); window.location = '/api/admin/orders/export.xlsx' + (B ? `?from=${encodeURIComponent(B.from)}&to=${encodeURIComponent(B.to)}` : ''); });

/* ---------- init ---------- */
fillShapeSelect();
checkAuth();

/* ---------- თამაში „იპოვე წყვილები“ ---------- */
let gmCfg = null;
const LVN = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
async function loadGame() {
  try {
    const [cfg, st] = await Promise.all([api('/api/admin/memory/config'), api('/api/admin/memory/stats')]);
    gmCfg = cfg;
    $('gmStats').innerHTML = [
      ['თამაში დღეს', st.runsToday], ['მოთამაშე დღეს', st.playersToday], ['მოთამაშე სულ', st.playersAll],
      ['საშუალო ქულა დღეს', st.avgScore], ['შემოწმებაზე', st.review], ['გაცემული კუპონი', st.couponsIssued],
      ['გამოყენებული კუპონი', st.couponsUsed], ['ფასდაკლება სულ', GEL(Math.round(st.discountTotal * 100) / 100)]
    ].map(([k, v]) => `<div class="gm-stat"><span>${k}</span><b>${v}</b></div>`).join('');
    const f = $('gmForm');
    f.enabled.checked = cfg.enabled; f.seconds.value = cfg.seconds;
    $('gmLevels').innerHTML = '<div class="gm-lv"><b></b><b>სვეტი</b><b>რიგი</b><b>წყვილი</b><b>×ქულა</b></div>' +
      Object.entries(cfg.levels).map(([k, v]) => `<div class="gm-lv"><b>${LVN[k]}</b>
        <input type="number" name="l.${k}.cols" value="${v.cols}" min="2" max="8"><input type="number" name="l.${k}.rows" value="${v.rows}" min="2" max="8">
        <input type="number" name="l.${k}.pairs" value="${v.pairs}" min="2" max="16"><input type="number" name="l.${k}.mult" value="${v.mult}" step="0.05" min="0.1"></div>`).join('');
    for (const k in cfg.points) f['p.' + k].value = cfg.points[k];
    for (const k in cfg.discounts) if (f['d.' + k]) f['d.' + k].value = cfg.discounts[k];
    f.couponHours.value = cfg.couponHours; f.minOrder.value = cfg.minOrder; f.maxDiscount.value = cfg.maxDiscount;
  } catch (e) { if (e.message !== 'auth') toast(e.message); }
  loadGameResults(); loadGameCoupons(); loadPipes();
}
$('gmSave').addEventListener('click', async () => {
  const f = $('gmForm'), v = n => f[n].value;
  const body = { enabled: f.enabled.checked, seconds: +v('seconds'), levels: {}, points: {}, discounts: {}, couponHours: +v('couponHours'), minOrder: +v('minOrder'), maxDiscount: +v('maxDiscount') };
  for (const k of Object.keys(gmCfg.levels)) body.levels[k] = { cols: +v(`l.${k}.cols`), rows: +v(`l.${k}.rows`), pairs: +v(`l.${k}.pairs`), mult: +v(`l.${k}.mult`) };
  for (const k of Object.keys(gmCfg.points)) body.points[k] = +v('p.' + k);
  for (const k of Object.keys(gmCfg.discounts)) body.discounts[k] = +v('d.' + k);
  for (const [k, L] of Object.entries(body.levels)) if (L.pairs * 2 > L.cols * L.rows) { toast(`${LVN[k]}: ${L.pairs} წყვილი ${L.cols}×${L.rows} დაფაზე ვერ დაეტევა`); return; }
  try { await api('/api/admin/memory/config', { method: 'PUT', body: JSON.stringify(body) }); toast('შენახულია'); loadGame(); }
  catch (e) { toast(e.message); }
});
$('gmFilter').addEventListener('change', loadGameResults);
$('gmRefresh').addEventListener('click', loadGame);
async function loadGameResults() {
  const flt = $('gmFilter').value;
  const d = await api('/api/admin/memory/results' + (flt === 'review' ? '?filter=review' : ''));
  $('gmResults').innerHTML = d.rows.length ? `<div class="gm-wrap"><table class="gm-table"><thead><tr><th>მოთამაშე</th><th>ქულა</th><th>დონე</th><th>წყვ./მცდ.</th><th>დრო</th><th>სტატუსი</th><th></th></tr></thead><tbody>${
    d.rows.map(r => `<tr class="${r.status}"><td>${esc(r.name)}<br><span class="muted-note">${esc(r.created_at.slice(0, 16).replace('T', ' '))}</span></td>
      <td><b>${r.score}</b></td><td>${LVN[r.level]}</td><td>${r.pairs}/${r.total_pairs} · ${r.attempts}</td><td>${r.duration}წ</td>
      <td><span class="st">${r.status === 'ok' ? 'დადასტ.' : r.status === 'review' ? 'შემოწმება' : 'უარყოფილი'}</span>${r.reason ? `<br><span class="muted-note">${esc(r.reason)}</span>` : ''}</td>
      <td>${r.status !== 'ok' ? `<button class="btn-sm" data-gmok="${r.id}">დადასტურება</button>` : ''} ${r.status !== 'rejected' ? `<button class="btn-sm" data-gmno="${r.id}">უარყოფა</button>` : ''}</td></tr>`).join('')
  }</tbody></table></div>` : '<p class="muted-note">შედეგები არ არის.</p>';
  const set = (id, status) => api('/api/admin/memory/results/' + id, { method: 'PUT', body: JSON.stringify({ status }) }).then(() => { toast('განახლდა'); loadGame(); });
  document.querySelectorAll('[data-gmok]').forEach(b => b.addEventListener('click', () => set(b.dataset.gmok, 'ok')));
  document.querySelectorAll('[data-gmno]').forEach(b => b.addEventListener('click', () => set(b.dataset.gmno, 'rejected')));
}
async function loadGameCoupons() {
  const d = await api('/api/admin/memory/coupons');
  const KIND = { record: 'პირადი რეკ.', globalRecord: 'საერთო რეკ.', top10: 'TOP 10', first: '1-ლი ადგილი', catch: '🧺 დაიჭირე ყვავ.', pipes: '💧 გადაარჩინე ყვ.' };
  $('gmCoupons').innerHTML = d.rows.length ? `<div class="gm-wrap"><table class="gm-table"><thead><tr><th>კოდი</th><th>%</th><th>მიზეზი</th><th>ტელეფონი</th><th>ვადა</th><th>სტატუსი</th></tr></thead><tbody>${
    d.rows.map(c => `<tr><td><b>${esc(c.code)}</b></td><td>${c.percent}%</td><td>${KIND[c.kind] || c.kind}</td><td>${c.phone ? esc(c.phone) : '—'}</td>
      <td>${c.expires_at ? esc(c.expires_at.slice(0, 16).replace('T', ' ')) : '—'}</td>
      <td>${c.used_order_id ? 'გამოყენებულია (#' + c.used_order_id + ')' : !c.claimed ? 'არ აუღია' : c.expires_at < new Date().toISOString() ? 'ვადაგასული' : 'აქტიური'}</td></tr>`).join('')
  }</tbody></table></div>` : '<p class="muted-note">კუპონები ჯერ არ გაცემულა.</p>';
}

/* ---------- თამაში „დაიჭირე ფასდაკლება!“ ---------- */
let cfgC = null;
const TN_KEYS = ['smirk', 'tired', 'angry', 'devil'];
function loadTaunts(cfg) {
  if (!cfg) return;
  for (const k of TN_KEYS) {
    $('tnImg-' + k).src = `/catch-face/${k}?v=${(cfg.faceV || {})[k] || 0}`;
    $('tnTxt-' + k).value = ((cfg.taunts || {})[k] || []).join('\n');
  }
}
$('tnSave').addEventListener('click', async () => {
  const taunts = {}; for (const k of TN_KEYS) taunts[k] = $('tnTxt-' + k).value.split('\n').map(x => x.trim()).filter(Boolean);
  try { cfgC = await api('/api/admin/catch/taunts', { method: 'PUT', body: JSON.stringify({ taunts }) }); loadTaunts(cfgC); toast('ფრაზები შენახულია'); }
  catch (e) { toast(e.message); }
});
// სურათი ბრაუზერშივე მცირდება 320×320-მდე (კვადრატად ჩამოჭრით)
function squareImage(file) {
  return new Promise((ok, bad) => { const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => { const s = Math.min(im.width, im.height), N = 320, c = document.createElement('canvas'); c.width = c.height = N;
      c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, N, N); URL.revokeObjectURL(u);
      ok(c.toDataURL('image/webp', 0.9).startsWith('data:image/webp') ? c.toDataURL('image/webp', 0.9) : c.toDataURL('image/png')); };
    im.onerror = () => bad(new Error('სურათი ვერ წაიკითხა')); im.src = u; });
}
document.querySelectorAll('[data-face]').forEach(inp => inp.addEventListener('change', async () => {
  const f = inp.files[0]; inp.value = ''; if (!f) return;
  try { const data = await squareImage(f); cfgC = await api('/api/admin/catch/face/' + inp.dataset.face, { method: 'PUT', body: JSON.stringify({ data }) }); loadTaunts(cfgC); toast('ავატარი განახლდა'); }
  catch (e) { toast(e.message); }
}));
document.querySelectorAll('[data-facereset]').forEach(b => b.addEventListener('click', async () => {
  try { cfgC = await api('/api/admin/catch/face/' + b.dataset.facereset, { method: 'PUT', body: JSON.stringify({ data: null }) }); loadTaunts(cfgC); toast('დაბრუნდა ნაგულისხმევი'); }
  catch (e) { toast(e.message); }
}));
async function loadCatch() {
  try {
    const [cfg, st] = await Promise.all([api('/api/admin/catch/config'), api('/api/admin/catch/stats')]); cfgC = cfg;
    $('cgStats').innerHTML = [
      ['თამაში დღეს', st.runsToday], ['მოთამაშე დღეს', st.playersToday], ['საშუალო დღეს', st.avgScore / 10 + '%'],
      ['საუკეთესო დღეს', st.bestToday / 10 + '%'], ['რეკორდი', st.bestAll / 10 + '%'], ['შემოწმებაზე', st.review], ['გაცემული კუპონი', st.coupons]
    ].map(([k, v]) => `<div class="gm-stat"><span>${k}</span><b>${v}</b></div>`).join('');
    const f = $('cgForm');
    f.enabled.checked = cfg.enabled; f.seconds.value = cfg.seconds;
    f.monthMin.value = cfg.monthMin ?? 5; f.maxPercent.value = cfg.maxPercent ?? 90; f.monthGift.checked = cfg.monthGift !== false;
    f.couponMinutes.value = cfg.couponMinutes ?? 60; f.minOrder.value = cfg.minOrder; f.maxDiscount.value = cfg.maxDiscount;
  } catch (e) { if (e.message !== 'auth') toast(e.message); }
  loadCatchResults();
  loadTaunts(cfgC);
}
$('cgSave').addEventListener('click', async () => {
  const f = $('cgForm'), v = n => f[n].value;
  const body = { enabled: f.enabled.checked, seconds: +v('seconds'), monthMin: +v('monthMin'), maxPercent: +v('maxPercent'), monthGift: f.monthGift.checked, couponMinutes: +v('couponMinutes'), minOrder: +v('minOrder'), maxDiscount: +v('maxDiscount') };
  try { await api('/api/admin/catch/config', { method: 'PUT', body: JSON.stringify(body) }); toast('შენახულია'); loadCatch(); }
  catch (e) { toast(e.message); }
});
$('cgFilter').addEventListener('change', loadCatchResults);
async function loadCatchResults() {
  const d = await api('/api/admin/catch/results' + ($('cgFilter').value === 'review' ? '?filter=review' : ''));
  $('cgResults').innerHTML = d.rows.length ? `<div class="gm-wrap"><table class="gm-table"><thead><tr><th>მოთამაშე</th><th>ფასდაკლება</th><th>დაჭერილი</th><th>ეკალი</th><th>სტატუსი</th><th></th></tr></thead><tbody>${
    d.rows.map(r => `<tr class="${r.status}"><td>${esc(r.name)}<br><span class="muted-note">${esc(r.created_at.slice(0, 16).replace('T', ' '))}</span></td>
      <td><b>${r.score / 10}%</b></td><td>${r.caught}/${r.total}</td><td>${r.thorns}</td>
      <td><span class="st">${r.status === 'ok' ? 'დადასტ.' : r.status === 'review' ? 'შემოწმება' : 'უარყოფილი'}</span>${r.reason ? `<br><span class="muted-note">${esc(r.reason)}</span>` : ''}</td>
      <td>${r.status !== 'ok' ? `<button class="btn-sm" data-cgok="${r.id}">დადასტურება</button>` : ''} ${r.status !== 'rejected' ? `<button class="btn-sm" data-cgno="${r.id}">უარყოფა</button>` : ''}</td></tr>`).join('')
  }</tbody></table></div>` : '<p class="muted-note">შედეგები არ არის.</p>';
  const set = (id, status) => api('/api/admin/catch/results/' + id, { method: 'PUT', body: JSON.stringify({ status }) }).then(() => { toast('განახლდა'); loadCatch(); });
  document.querySelectorAll('[data-cgok]').forEach(b => b.addEventListener('click', () => set(b.dataset.cgok, 'ok')));
  document.querySelectorAll('[data-cgno]').forEach(b => b.addEventListener('click', () => set(b.dataset.cgno, 'rejected')));
}

/* ---------- თამაში „გადაარჩინე ყვავილი“ ---------- */
async function loadPipes() {
  try {
    const [cfg, st] = await Promise.all([api('/api/admin/pipes/config'), api('/api/admin/pipes/stats')]);
    $('ppStats').innerHTML = [
      ['ამოხსნა დღეს', st.solvedToday], ['მოთამაშე დღეს', st.playersToday], ['მოთამაშე სულ', st.playersAll],
      ['დღის თავსატეხი დღეს', st.dailyToday], ['ყველა დონე გაიარა', st.finishedAll], ['საეჭვო', st.suspicious], ['გაცემული კუპონი', st.coupons]
    ].map(([k, v]) => `<div class="gm-stat"><span>${k}</span><b>${v}</b></div>`).join('');
    const f = $('ppForm');
    f.enabled.checked = cfg.enabled;
    const tiers = cfg.tiers.slice(); while (tiers.length < 3) tiers.push({ stars: 0, percent: 0 });
    $('ppTiers').innerHTML = tiers.map((t, i) => `<div class="gm-lv cg-tier"><b>${i + 1}</b>
      <input type="number" name="t${i}.stars" value="${t.stars}" min="0" max="60"><input type="number" name="t${i}.percent" value="${t.percent}" min="0" max="90"></div>`).join('');
    for (const k of ['movePenalty', 'hintCost', 'couponHours', 'maxPerCustomer', 'minOrder', 'maxDiscount']) f[k].value = cfg[k];
    $('ppLevels').innerHTML = st.levels.length ? `<div class="gm-wrap"><table class="gm-table"><thead><tr><th>დონე</th><th>ამოხსნა</th><th>საშ. ★</th></tr></thead><tbody>${
      st.levels.map(r => `<tr><td><b>${esc(r.level)}</b></td><td>${r.n}</td><td>${r.stars}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted-note">ჯერ არავის უთამაშია.</p>';
  } catch (e) { if (e.message !== 'auth') toast(e.message); }
}
$('ppSave').addEventListener('click', async () => {
  const f = $('ppForm'), v = n => f[n].value;
  const tiers = [...$('ppTiers').querySelectorAll('.cg-tier')].map((_, i) => ({ stars: +v(`t${i}.stars`), percent: +v(`t${i}.percent`) })).filter(t => t.stars > 0);
  const body = { enabled: f.enabled.checked, tiers };
  for (const k of ['movePenalty', 'hintCost', 'couponHours', 'maxPerCustomer', 'minOrder', 'maxDiscount']) body[k] = +v(k);
  try { await api('/api/admin/pipes/config', { method: 'PUT', body: JSON.stringify(body) }); toast('შენახულია'); loadPipes(); }
  catch (e) { toast(e.message); }
});

/* ---------- საიტი: უკუკავშირი და კონტაქტი ---------- */
async function loadSite() {
  try {
    const [c, f] = await Promise.all([api('/api/admin/site'), api('/api/admin/feedback')]);
    const form = $('siteForm');
    for (const k of ['phone', 'whatsapp', 'messenger', 'email', 'address', 'hours', 'freeFrom', 'minOrder', 'pickerAlpha', 'about']) form[k].value = c[k] ?? '';
    if (form.luckStyle) form.luckStyle.value = c.luckStyle || 'drum';
    const gf = $('siteGamesForm'), gs = c.games || {}; for (const g of ['memory', 'quiz', 'slot', 'catch', 'pipes']) gf[g].checked = !!gs[g];
    const bf = $('bnForm'); bf.bnOn.checked = c.bnOn !== false; bf.bnTitle.value = c.bnTitle || ''; bf.bnCta.value = c.bnCta || ''; bf.bnImg.value = c.bnImg || '';
    const internal = ['game', 'discounts', 'plant', 'about'].includes(c.bnLink || 'game');
    bf.bnLinkSel.value = internal ? (c.bnLink || 'game') : 'url'; bf.bnUrl.value = internal ? '' : (c.bnLink || '');
    FB = f.rows; renderFb();
  } catch (e) { if (e.message !== 'auth') toast(e.message); }
}
let FB = [];
const FB_Q = { quality: 'ხარისხი', delivery: 'მიწოდება', site: 'საიტის სიმარტივე', service: 'მომსახურება' };
function fbRatings(js) {
  let o; try { o = JSON.parse(js || 'null'); } catch (e) { o = null; }
  if (!o) return '';
  return `<div class="fbi-rs">${Object.keys(FB_Q).filter(k => o[k]).map(k => `<span>${FB_Q[k]}: <b class="fbi-st">${'★'.repeat(o[k])}<i>${'★'.repeat(5 - o[k])}</i></b></span>`).join('')}</div>`;
}
function renderFb() {
  const flt = $('fbFilter').value, rows = FB.filter(r => !flt || r.status === flt);
  const n = FB.filter(r => r.status === 'new').length;
  $('fbBadge').hidden = !n; $('fbBadge').textContent = n;
  $('fbList').innerHTML = rows.length ? rows.map(r => `<div class="fbi ${r.status}">
      <div class="fbi-h"><b>${esc(r.name || 'სტუმარი')}</b>${r.rating ? `<span class="fbi-st">${'★'.repeat(r.rating)}<i>${'★'.repeat(5 - r.rating)}</i></span>` : ''}<small>${esc(r.created_at.slice(0, 16).replace('T', ' '))}</small></div>
      ${r.contact ? `<div class="fbi-c">${esc(r.contact)}</div>` : ''}
      ${fbRatings(r.ratings)}
      ${r.message ? `<p>${esc(r.message)}</p>` : ''}
      <button class="btn-sm" data-fb="${r.id}" data-st="${r.status === 'new' ? 'done' : 'new'}">${r.status === 'new' ? '✓ წაკითხულია' : 'ახალად მონიშვნა'}</button>
    </div>`).join('') : '<p class="muted-note">შეტყობინებები არ არის.</p>';
  document.querySelectorAll('[data-fb]').forEach(b => b.addEventListener('click', async () => {
    await api('/api/admin/feedback/' + b.dataset.fb, { method: 'PUT', body: JSON.stringify({ status: b.dataset.st }) });
    const r = FB.find(x => x.id == b.dataset.fb); if (r) r.status = b.dataset.st; renderFb();
  }));
}
$('fbFilter').addEventListener('change', renderFb);
$('siteSave').addEventListener('click', async () => {
  const f = $('siteForm'), body = {};
  for (const k of ['phone', 'whatsapp', 'messenger', 'email', 'address', 'hours', 'freeFrom', 'minOrder', 'pickerAlpha', 'about']) body[k] = f[k].value;
  if (f.luckStyle) body.luckStyle = f.luckStyle.value;
  try { await api('/api/admin/site', { method: 'PUT', body: JSON.stringify(body) }); toast('შენახულია'); } catch (e) { toast(e.message); }
});
$('siteGamesSave').addEventListener('click', async () => {
  const f = $('siteGamesForm'), games = {};
  for (const g of ['memory', 'quiz', 'slot', 'catch', 'pipes']) games[g] = f[g].checked;
  if (!Object.values(games).some(Boolean)) { toast('ერთი თამაში მაინც უნდა იყოს ჩართული'); return; }
  try { await api('/api/admin/site', { method: 'PUT', body: JSON.stringify({ games }) }); toast('თამაშები შენახულია'); } catch (e) { toast(e.message); }
});
$('bnSave').addEventListener('click', async () => {
  const f = $('bnForm'), sel = f.bnLinkSel.value;
  if (sel === 'url' && !/^https?:\/\//i.test(f.bnUrl.value.trim())) { toast('ბმული უნდა იწყებოდეს https://-ით'); return; }
  const body = { bnOn: f.bnOn.checked, bnTitle: f.bnTitle.value, bnCta: f.bnCta.value, bnLink: sel === 'url' ? f.bnUrl.value.trim() : sel, bnImg: f.bnImg.value.trim() };
  try { await api('/api/admin/site', { method: 'PUT', body: JSON.stringify(body) }); toast('ბანერი შენახულია'); } catch (e) { toast(e.message); }
});
document.querySelector('.tab[data-tab="site"]').addEventListener('click', loadSite);

/* ---------- პერიოდის ამრჩევი (dpr-web-დან): ღილაკი → ფანჯარა „დან/მდე“ + 3 წლის თვეების ბადე ----------
   perPicker({ get, set, label }) → <button>. get() აბრუნებს {from,to} (YYYY-MM-DD) ან null; set(P) — არჩევისას. */
const PER_MN = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const p2 = n => String(n).padStart(2, '0');
const perH = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v);
  }
  kids.flat().forEach(c => c != null && el.append(c));
  return el;
};
const dmy = iso => iso ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4) : '';
const todayLocal = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const monthEndOf = ym => { const [y, m] = ym.split('-').map(Number); return ym + '-' + p2(new Date(y, m, 0).getDate()); };
// მთელი თვეები → „MM.YYYY – MM.YYYY“, თორემ ზუსტი დღეები
const perShort = P => {
  const whole = P.from.slice(8) === '01' && P.to === monthEndOf(P.to.slice(0, 7));
  if (!whole) return dmy(P.from) + ' – ' + dmy(P.to);
  const a = dmy(P.from).slice(3), b = dmy(P.to).slice(3);
  return a === b ? a : a + ' – ' + b;
};
// ლოკალური დღის საზღვრები → ISO (UTC), სერვერთან შესადარებლად
const perBounds = P => P ? { from: new Date(P.from + 'T00:00').toISOString(), to: new Date(new Date(P.to + 'T00:00').getTime() + 864e5).toISOString() } : null;
const CAL_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
function perPicker(o) {
  const btn = perH('button', { type: 'button', class: 'per-btn', title: 'პერიოდის არჩევა', onclick: () => openPerDialog(o, paint) });
  function paint() {
    const P = o.get();
    btn.innerHTML = `<span class="ico">${CAL_ICO}</span><span class="per-l">${esc(o.label || 'პერიოდი')}:</span><b>${P ? perShort(P) : 'ყველა'}</b>`;
    btn.classList.toggle('set', !!P);
  }
  paint(); btn.paint = paint;
  return btn;
}
function openPerDialog(o, paint) {
  const cur = o.get();
  const st = { from: cur ? cur.from : null, to: cur ? cur.to : null, anchor: null, Y: +((cur ? cur.from : todayLocal()).slice(0, 4)) };
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const fIn = perH('input', { type: 'date', class: 'per-inp', 'aria-label': 'საწყისი თარიღი', onchange: e => { st.from = e.target.value || null; if (st.from && st.to && st.to < st.from) st.to = st.from; st.anchor = null; draw(); } });
  const tIn = perH('input', { type: 'date', class: 'per-inp', 'aria-label': 'საბოლოო თარიღი', onchange: e => { st.to = e.target.value || null; if (st.from && st.to && st.to < st.from) st.from = st.to; st.anchor = null; draw(); } });
  const grid = perH('div', { class: 'per-grid' });
  const pickM = ym => {
    if (!st.anchor) { st.anchor = ym; st.from = ym + '-01'; st.to = monthEndOf(ym); }
    else { const a = st.anchor < ym ? st.anchor : ym, b = st.anchor < ym ? ym : st.anchor; st.from = a + '-01'; st.to = monthEndOf(b); st.anchor = null; }
    draw();
  };
  function draw() {
    fIn.value = st.from || ''; tIn.value = st.to || '';
    const inR = ym => st.from && st.to && ym >= st.from.slice(0, 7) && ym <= st.to.slice(0, 7);
    const cover = ym => {
      const n = +monthEndOf(ym).slice(8), d1 = st.from.slice(0, 7) === ym ? +st.from.slice(8) : 1, d2 = st.to.slice(0, 7) === ym ? +st.to.slice(8) : n;
      return { full: d1 === 1 && d2 === n, a: Math.round((d1 - 1) / n * 100), b: Math.round(d2 / n * 100) };
    };
    grid.replaceChildren(
      perH('button', { type: 'button', class: 'per-nav', 'aria-label': 'წინა წელი', onclick: () => { st.Y--; draw(); } }, '◂'),
      ...[st.Y - 1, st.Y, st.Y + 1].map(y => perH('div', { class: 'per-year' }, perH('div', { class: 'per-yt' }, String(y)), perH('div', { class: 'per-ms' },
        PER_MN.map((m, i) => {
          const ym = y + '-' + p2(i + 1), part = inR(ym) ? cover(ym) : null;
          const rs = part && st.from.slice(0, 7) === ym, re = part && st.to.slice(0, 7) === ym, col = i % 3;
          // ზოლი: შიგნით — ღია ფონი; საწყისი/საბოლოო თვე — მუქი, მომრგვალებული; ნაწილობრივ თვეზე — დღეც ჩანს
          const cls = ['per-m', part && 'in', rs && 'rs', re && 're', part && !rs && col === 0 && 'l', part && !re && col === 2 && 'r', st.anchor === ym && 'anc', ym === todayLocal().slice(0, 7) && 'now'].filter(Boolean).join(' ');
          // ნაწილობრივ თვეზე — დღე + თვე (მაგ. „7 მარ“, „16 აგვ“), გამოკვეთილი ფერით
          const d1 = rs ? +st.from.slice(8) : 1, d2 = re ? +st.to.slice(8) : 31;
          const lbl = rs && re && !part.full ? `${d1}–${d2} ${m.slice(0, 3)}` : rs && d1 > 1 ? `${d1} ${m.slice(0, 3)}` : re && !part.full ? `${d2} ${m.slice(0, 3)}` : '';
          return perH('button', { type: 'button', class: cls, title: m + ' ' + y, onclick: () => pickM(ym) }, perH('span', { class: 'per-mi' }, m.slice(0, 3), lbl ? perH('small', null, lbl) : null));
        })))),
      perH('button', { type: 'button', class: 'per-nav', 'aria-label': 'შემდეგი წელი', onclick: () => { st.Y++; draw(); } }, '▸'));
  }
  const box = perH('div', { class: 'per-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'პერიოდის არჩევა' },
    perH('div', { class: 'per-h' }, perH('h3', null, 'პერიოდის არჩევა'), perH('button', { type: 'button', class: 'per-x', 'aria-label': 'დახურვა', onclick: close }, '✕')),
    perH('div', { class: 'per-in' }, fIn, perH('span', null, '–'), tIn, perH('button', { type: 'button', class: 'per-clr', onclick: () => { st.from = st.to = st.anchor = null; draw(); } }, 'პერიოდის გასუფთავება')),
    perH('div', { class: 'per-body' }, grid),
    perH('div', { class: 'per-f' }, perH('span', { class: 'per-tip' }, 'აირჩიე საწყისი და საბოლოო თვე'),
      perH('button', { type: 'button', class: 'per-ok', onclick: () => { o.set(st.from && st.to ? { from: st.from, to: st.to } : null); close(); paint(); } }, 'არჩევა'),
      perH('button', { type: 'button', class: 'per-cancel', onclick: close }, 'გაუქმება')));
  const ov = perH('div', { class: 'per-ov', onclick: e => { if (e.target === ov) close(); } }, box);
  document.body.append(ov); document.addEventListener('keydown', key, true); draw();
}

/* მოძრაობის ბარათი: ძველი date ველები დამალულია, ამრჩევი მათ ავსებს */
(() => {
  const wrap = document.querySelector('.mc-per'); if (!wrap) return;
  wrap.querySelectorAll('span, i').forEach(x => x.hidden = true);
  $('mcFrom').hidden = true; $('mcTo').hidden = true;
  const b = perPicker({
    get: () => $('mcFrom').value && $('mcTo').value ? { from: $('mcFrom').value, to: $('mcTo').value } : null,
    set: P => { $('mcFrom').value = P ? P.from : ''; $('mcTo').value = P ? P.to : ''; mcLoad(); }
  });
  wrap.append(b); window.MC_PER = b;
})();

/* შეკვეთები: სია და ექსელი პერიოდით */
let ORD_PER = null;
(() => {
  const bar = $('refreshOrders').parentNode;
  bar.insertBefore(perPicker({ get: () => ORD_PER, set: P => { ORD_PER = P; loadOrders(); } }), bar.firstChild);
})();

/* ფასდაკლებების ისტორია: დასრულებულები პერიოდით (გადაკვეთით) */
let DV_PER = null;
(() => {
  const b = perPicker({ get: () => DV_PER, set: P => { DV_PER = P; if (DV_TAB === 'done') renderDiscView(); } });
  b.id = 'dvPer'; b.hidden = true;
  $('dvStats').parentNode.insertBefore(b, $('dvAdd'));
})();

/* =====================================================================
   ფინანსები: მოგება-ზარალი პერიოდებით, ტიპების/პროდუქტების ჭრილი, ჩამოწერები
   ===================================================================== */
const FIN = { vw: 'tbl', per: null, gran: 'm', view: 'pl', data: null, open: new Set(), sort: { k: 'rev', d: -1 }, ptype: '' };
(() => { const y = new Date().getFullYear(); FIN.per = { from: y + '-01-01', to: y + '-12-31' }; })();
const finMoney = v => (v < 0 ? '−' : '') + '₾' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const finMoney0 = v => (v < 0 ? '−' : '') + '₾' + Math.round(Math.abs(v)).toLocaleString('en-US');
const finPct = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '—';
const FIN_TYPE = t => TYPE_ONE[t] || (t ? t : 'უცნობი');
const FIN_TYPES = ['plant', 'pot', 'pkg', 'extra'];
// ლოკალური თარიღი → სეგმენტის გასაღები
function finKey(iso, g) {
  const d = new Date(iso), y = d.getFullYear(), m = d.getMonth() + 1;
  return g === 'y' ? String(y) : g === 'q' ? y + '-Q' + Math.ceil(m / 3) : y + '-' + p2(m);
}
const FIN_MS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
function finLabel(k) {
  if (/^\d{4}$/.test(k)) return k;
  if (k.includes('Q')) return 'Q' + k.slice(-1) + ' ' + k.slice(0, 4);
  return FIN_MS[+k.slice(5) - 1] + ' ' + k.slice(2, 4);
}
// პერიოდის ყველა სეგმენტი (ცარიელიც), რომ სვეტები არ „გამოტოვდეს“
function finBuckets(g, d) {
  let a, b;
  if (FIN.per) { a = new Date(FIN.per.from + 'T00:00'); b = new Date(FIN.per.to + 'T00:00'); }
  else {
    const ts = [...d.sales.map(s => s.at), ...d.writeoffs.map(w => w.at)].map(x => new Date(x)).sort((x, y) => x - y);
    if (!ts.length) return [];
    a = ts[0]; b = ts[ts.length - 1];
  }
  const out = [], c = new Date(a.getFullYear(), a.getMonth(), 1);
  while (c <= b && out.length < 400) { const k = finKey(c.toISOString(), g); if (out[out.length - 1] !== k) out.push(k); c.setMonth(c.getMonth() + 1); }
  return out;
}
async function loadFinance() {
  $('finView').innerHTML = '<div class="dv-empty">იტვირთება…</div>';
  const B = perBounds(FIN.per);
  try { FIN.data = await api('/api/admin/finance' + (B ? `?from=${encodeURIComponent(B.from)}&to=${encodeURIComponent(B.to)}` : '')); }
  catch (e) { $('finView').innerHTML = `<div class="dv-empty">${esc(e.message)}</div>`; return; }
  renderFinance();
}
/* ერთი გამოთვლა ყველა ხედისთვის */
function finCompute() {
  const d = FIN.data, g = FIN.gran, keys = finBuckets(g, d);
  const z = () => Object.fromEntries(keys.map(k => [k, 0]));
  const M = { rev: z(), disc: z(), cost: z(), wo: z(), orders: z() };
  const revT = {}, costT = {}, revP = {}, costP = {}, qtyP = {}, woR = {}, woRP = {};
  const cpn = {}, pdP = {}; M.pdisc = z(); let noBase = 0;
  const prodInfo = {};
  let unknownCost = 0, estRev = 0, estCost = 0, giftCost = 0;
  const add = (o, a, b, k, v) => { o[a] = o[a] || {}; o[a][b] = o[a][b] || z(); o[a][b][k] = (o[a][b][k] || 0) + v; };
  for (const s of d.sales) {
    const k = finKey(s.at, g); if (!(k in M.rev)) continue;
    M.orders[k] += 1; M.disc[k] += s.discount;
    if (s.discount > 0) { const c = s.coupon || 'კოდის გარეშე'; cpn[c] = cpn[c] || { n: 0, v: z(), rev: 0 }; cpn[c].n++; cpn[c].v[k] += s.discount; cpn[c].rev += s.parts.reduce((a, x) => a + x.rev, 0); }
    for (const x of s.parts) {
      const pk = x.pid ? String(x.pid) : 'n:' + x.type + ':' + x.name;
      prodInfo[pk] = prodInfo[pk] || { name: x.name, type: x.type };
      M.rev[k] += x.rev; M.cost[k] += x.cost;
      add(revT, x.type, '_', k, x.rev); add(costT, x.type, '_', k, x.cost);
      add(revP, x.type, pk, k, x.rev); add(costP, x.type, pk, k, x.cost);
      qtyP[pk] = (qtyP[pk] || 0) + x.qty;
      if (!x.baseKnown && !x.gift) noBase++;
      if (x.pdisc > 0) { M.pdisc[k] += x.pdisc; pdP[pk] = pdP[pk] || { qty: 0, v: 0, rev: 0 }; pdP[pk].qty += x.qty; pdP[pk].v += x.pdisc; pdP[pk].rev += x.rev; }
      if (!x.known) unknownCost++; if (x.est) estRev++; if (x.costEst) estCost++; if (x.gift) giftCost += x.cost;
    }
  }
  let unknownWo = 0;
  for (const w of d.writeoffs) {
    const k = finKey(w.at, g); if (!(k in M.wo)) continue;
    const v = w.value || 0; if (!w.known) unknownWo++;
    M.wo[k] += v;
    woR[w.reason] = woR[w.reason] || z(); woR[w.reason][k] += v;
    const pk = String(w.pid); prodInfo[pk] = prodInfo[pk] || { name: w.name || '—', type: w.type };
    woRP[w.reason] = woRP[w.reason] || {}; woRP[w.reason][pk] = woRP[w.reason][pk] || { qty: 0, v: z() };
    woRP[w.reason][pk].qty += w.qty; woRP[w.reason][pk].v[k] += v;
  }
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const net = k => M.rev[k] - M.disc[k], gross = k => net(k) - M.cost[k], op = k => gross(k) - M.wo[k];
  return { keys, M, revT, costT, revP, costP, qtyP, woR, woRP, prodInfo, cpn, pdP, noBase, sum, net, gross, op, unknownCost, unknownWo, estRev, estCost, giftCost };
}
function renderFinance() {
  if (!FIN.data) return;
  const C = finCompute(), { keys, M, sum } = C;
  const T = { rev: sum(M.rev), disc: sum(M.disc), cost: sum(M.cost), wo: sum(M.wo), orders: sum(M.orders) };
  T.net = T.rev - T.disc; T.gross = T.net - T.cost; T.op = T.gross - T.wo;
  const kpi = (lbl, val, sub, cls) => `<div class="fin-kpi ${cls || ''}"><span>${lbl}</span><b>${val}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  $('finKpis').innerHTML =
    kpi('წმინდა შემოსავალი', finMoney0(T.net), T.disc ? `ფასდაკლება −${finMoney0(T.disc)}` : `${T.orders} შეკვეთა`) +
    kpi('თვითღირებულება', finMoney0(T.cost), finPct(T.cost, T.net) + ' შემოსავლის') +
    kpi('მთლიანი მოგება', finMoney0(T.gross), 'მარჟა ' + finPct(T.gross, T.net), T.gross < 0 ? 'neg' : 'pos') +
    kpi('ჩამოწერები', finMoney0(T.wo), Object.keys(C.woR).length ? Object.keys(C.woR).length + ' მიზეზი' : 'არ ყოფილა', T.wo ? 'warn' : '') +
    kpi('საოპერაციო მოგება', finMoney0(T.op), 'მარჟა ' + finPct(T.op, T.net), T.op < 0 ? 'neg' : 'pos') +
    kpi('შეკვეთები', T.orders, T.orders ? 'საშუალო ' + finMoney(T.net / T.orders) : '—');
  const V = FIN_VIEWS[FIN.view] || FIN_VIEWS.pl;
  $('finTitle').innerHTML = `<small>სუკულა</small><span>${esc(V.t)} <em>(ფაქტი, ლარი)</em></span>`; $('finVh').textContent = ''; // სათაური ზემოთაა — ცხრილთან აღარ მეორდება
  $('finVwG').hidden = !V.chart;
  $('finKpis').hidden = !!V.noKpi; // მოგება-ზარალსა და CF-ში დეშბორდი (KPI ბარათები) არ ჩანს
  document.querySelectorAll('#finVwG [data-vw]').forEach(b => b.classList.toggle('on', b.dataset.vw === FIN.vw));
  document.querySelectorAll('#finRibbon [data-fv]').forEach(b => b.classList.toggle('on', b.dataset.fv === FIN.view));
  const showCh = V.chart && FIN.vw === 'chart';
  $('finChartCard').hidden = !showCh; $('finTblCard').hidden = showCh;
  if (showCh) finChart(C);
  finLevels(null); V.fn(C, T);
  const notes = [];
  if (C.unknownCost) notes.push(`⚠ ${C.unknownCost} გაყიდულ პოზიციას თვითღირებულება არ აქვს (ფასის გარეშე შემოსვლა) — მოგება გაზრდილად ჩანს.`);
  if (C.estCost) notes.push(`ℹ ${C.estCost} პოზიციის თვითღირებულება აღებულია მიმდინარე საშუალოთი (აღურიცხავი მარაგი ან ძველი შეკვეთა).`);
  if (C.estRev) notes.push(`ℹ ${C.estRev} პოზიცია ძველი შეკვეთიდანაა — შემოსავალი ტიპებზე მიმდინარე ფასების პროპორციით არის გადანაწილებული.`);
  if (C.unknownWo) notes.push(`⚠ ${C.unknownWo} ჩამოწერას ღირებულება არ აქვს.`);
  if (C.giftCost) notes.push(`🎁 საჩუქრების თვითღირებულება: ${finMoney(C.giftCost)} (შედის თვითღირებულებაში, შემოსავალი 0).`);
  const o = FIN.data.open; if (o && o.n) notes.push(`🔒 ღია შეკვეთები (ჯერ არ დასრულებულა): ${o.n} · ${finMoney(o.v)} — შემოსავალში ჯერ არ შედის.`);
  notes.push('შემოსავალი აღიარდება შეკვეთის „დასრულდა“ სტატუსის თარიღით.');
  $('finNotes').innerHTML = notes.map(n => `<p>${esc(n)}</p>`).join('');
}
/* ---------- დიაგრამა: სეგმენტებად სვეტები (შემოსავალი / მთლიანი მოგება) ---------- */
function finChart(C) {
  const { keys } = C, el = $('finChart');
  if (!keys.length) { el.innerHTML = '<div class="dv-empty">მონაცემი არ არის</div>'; return; }
  const rows = keys.map(k => ({ k, net: C.net(k), gross: C.gross(k) }));
  const W = Math.max(300, el.clientWidth || 900), H = 230, L = 56, R = 12, Tp = 12, Bt = 28;
  let mx = Math.max(0, ...rows.map(r => Math.max(r.net, r.gross))), mn = Math.min(0, ...rows.map(r => Math.min(r.net, r.gross)));
  if (mx === mn) mx = mn + 100;
  const step = (() => { const raw = (mx - mn) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw); })();
  mx = Math.ceil(mx / step) * step; mn = Math.floor(mn / step) * step;
  const y = v => Tp + (mx - v) / (mx - mn) * (H - Tp - Bt), y0 = y(0);
  const bw = (W - L - R) / keys.length, barW = Math.max(3, Math.min(26, (bw - 10) / 2));
  const bar = (x, v, cls) => {
    const top = Math.min(y(v), y0), h = Math.abs(y(v) - y0); if (h < 0.5) return '';
    const r = Math.min(4, h, barW / 2), up = v >= 0;
    // მომრგვალებული მხოლოდ თავისუფალი ბოლო (ნულის ხაზთან სწორი)
    const d = up ? `M${x},${y0}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${y0}Z`
                 : `M${x},${y0}V${top + h - r}Q${x},${top + h} ${x + r},${top + h}H${x + barW - r}Q${x + barW},${top + h} ${x + barW},${top + h - r}V${y0}Z`;
    return `<path class="${cls}" d="${d}"/>`;
  };
  let grid = '';
  for (let v = mn; v <= mx + 1e-9; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${Math.abs(v) < 1e-9 ? 'zero' : 'gl'}"/><text x="${L - 8}" y="${y(v) + 4}" class="yl">${finMoney0(v)}</text>`;
  const every = Math.ceil(keys.length / Math.max(3, Math.floor((W - L) / 60)));
  const bars = rows.map((r, i) => {
    const cx = L + bw * i + bw / 2;
    return `<g class="fin-b" data-i="${i}"><rect class="hit" x="${L + bw * i}" y="${Tp}" width="${bw}" height="${H - Tp - Bt}"/>
      ${bar(cx - barW - 1, r.net, 's1')}${bar(cx + 1, r.gross, 's2')}
      ${i % every === 0 ? `<text x="${cx}" y="${H - 8}" class="xl">${finLabel(r.k)}</text>` : ''}</g>`;
  }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="შემოსავალი და მთლიანი მოგება სეგმენტებით">${grid}${bars}</svg><div class="fin-tip" hidden></div>`;
  const tip = el.querySelector('.fin-tip');
  el.querySelectorAll('.fin-b').forEach(gEl => {
    gEl.addEventListener('mouseenter', () => {
      const r = rows[+gEl.dataset.i]; gEl.classList.add('hov');
      tip.innerHTML = `<b>${finLabel(r.k)}</b><span><i class="sw s1"></i>წმინდა შემოსავალი<em>${finMoney(r.net)}</em></span><span><i class="sw s2"></i>მთლიანი მოგება<em>${finMoney(r.gross)}</em></span><span class="m">მარჟა<em>${finPct(r.gross, r.net)}</em></span>`;
      tip.hidden = false;
      const box = el.getBoundingClientRect(), gb = gEl.querySelector('.hit').getBoundingClientRect();
      let left = gb.left - box.left + gb.width / 2 + 10; if (left + 210 > box.width) left = gb.left - box.left + gb.width / 2 - 220;
      tip.style.left = Math.max(0, left) + 'px'; tip.style.top = '8px';
    });
    gEl.addEventListener('mouseleave', () => { gEl.classList.remove('hov'); tip.hidden = true; });
  });
}
/* ---------- ცხრილის დამხმარეები ---------- */
// ფორმატი (dpr-web): უარყოფითი ფრჩხილებში, ნული „—“, ვალუტის ნიშნის გარეშე (სათაურშია „ლარი“)
const finNum = v => Math.abs(v || 0) < 0.005 ? '<span class="mut">—</span>' : (v < 0 ? '(' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (v < 0 ? ')' : '');
const finCells = (keys, o, cls = '') => keys.map(k => `<td class="n ${cls}${(o[k] || 0) < -0.004 ? ' neg' : ''}">${finNum(o[k])}</td>`).join('');
const finTot = (o, cls = '') => { const v = Object.values(o).reduce((a, b) => a + b, 0); return `<td class="n tot ${cls}${v < -0.004 ? ' neg' : ''}">${finNum(v)}</td>`; };
const finSumOf = (objs, keys) => Object.fromEntries(keys.map(k => [k, objs.reduce((a, o) => a + (o[k] || 0), 0)]));
const finTog = (id, lvl, has) => has ? `<button type="button" class="fin-tg${FIN.open.has(id) ? ' on' : ''}" data-tg="${esc(id)}" style="margin-left:${lvl * 18}px">▸</button>` : `<span class="fin-tg-sp" style="margin-left:${lvl * 18}px"></span>`;
function finBindToggles() {
  $('finView').querySelectorAll('[data-tg]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.tg; FIN.open.has(id) ? FIN.open.delete(id) : FIN.open.add(id); renderFinance();
  }));
}
/* ---------- დონეები (dpr-web: ფენების იქონი + 1 2 3) — levels[i] = გასაშლელი id-ები i+2 დონისთვის ---------- */
function finLevels(levels) {
  const box = $('finLv'); box.hidden = !levels;
  if (!levels) return;
  const all = [[], ...levels], same = ids => ids.length === FIN.open.size && ids.every(x => FIN.open.has(x));
  $('finLvB').innerHTML = all.map((ids, i) => `<button type="button" class="fs-lb${same(ids) ? ' on' : ''}" data-lv="${i}" title="${i ? 'გაშლა ' + (i + 1) + ' დონემდე' : 'მხოლოდ ჯამები'}">${i + 1}</button>`).join('');
  $('finLvB').querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => { FIN.open = new Set(all[+b.dataset.lv]); renderFinance(); }));
}
/* ---------- 1) მოგება-ზარალი ---------- */
function finPL(C) {
  const { keys, M } = C;
  const head = `<tr><th class="lbl">მუხლი</th>${keys.map(k => `<th class="n">${finLabel(k)}</th>`).join('')}<th class="n tot">ჯამი</th></tr>`;
  const row = (id, lvl, label, o, cls, kids) => `<tr class="${cls || ''}"><td class="lbl">${finTog(id, lvl, !!kids)}${label}</td>${finCells(keys, o)}${finTot(o)}</tr>` + (kids && FIN.open.has(id) ? kids() : '');
  const typeRows = (id, T, P) => () => FIN_TYPES.concat(Object.keys(T).filter(t => !FIN_TYPES.includes(t))).filter(t => T[t]).map(t =>
    row(id + ':' + t, 1, esc(FIN_TYPE(t)), T[t]._, 'sub', () => Object.entries(P[t] || {}).sort((a, b) => C.sum(b[1]) - C.sum(a[1])).map(([pk, o]) =>
      row('', 2, esc(C.prodInfo[pk].name), o, 'sub2')).join(''))).join('');
  const neg = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, -v]));
  const netO = Object.fromEntries(keys.map(k => [k, C.net(k)])), grossO = Object.fromEntries(keys.map(k => [k, C.gross(k)])), opO = Object.fromEntries(keys.map(k => [k, C.op(k)]));
  const marg = (o, base) => `<tr class="pct"><td class="lbl"><span class="fin-tg-sp"></span>მარჟა</td>${keys.map(k => `<td class="n">${base[k] ? finPct(o[k], base[k]) : '<span class="mut">—</span>'}</td>`).join('')}<td class="n tot">${finPct(C.sum(o), C.sum(base))}</td></tr>`;
  const woKids = () => Object.entries(C.woR).sort((a, b) => C.sum(b[1]) - C.sum(a[1])).map(([r, o]) =>
    row('wo:' + r, 1, esc(r), neg(o), 'sub', () => Object.entries(C.woRP[r] || {}).map(([pk, x]) => row('', 2, `${esc(C.prodInfo[pk].name)} <span class="mut">· ${x.qty} ც.</span>`, neg(x.v), 'sub2')).join(''))).join('');
  $('finTools').innerHTML = '';
  const l2 = ['rev', 'cost'].concat(Object.keys(C.woR).length ? ['wo'] : []);
  finLevels([l2, l2.concat(FIN_TYPES.flatMap(t => ['rev:' + t, 'cost:' + t]), Object.keys(C.woR).map(r => 'wo:' + r))]);
  $('finView').innerHTML = `<div class="fin-scroll"><table class="fin-t pl"><thead>${head}</thead><tbody>
    ${row('rev', 0, 'შემოსავალი (გაყიდვები)', M.rev, 'grp', typeRows('rev', C.revT, C.revP))}
    ${row('', 0, 'ფასდაკლება (კუპონები)', neg(M.disc), 'minus')}
    ${row('', 0, 'წმინდა შემოსავალი', netO, 'res')}
    ${row('cost', 0, 'თვითღირებულება', neg(M.cost), 'grp minus', () => { const n = {}; for (const t in C.costT) n[t] = { _: neg(C.costT[t]._) }; const P = {}; for (const t in C.costP) { P[t] = {}; for (const pk in C.costP[t]) P[t][pk] = neg(C.costP[t][pk]); } return typeRows('cost', n, P)(); })}
    ${row('', 0, 'მთლიანი მოგება', grossO, 'res big')}
    ${marg(grossO, netO)}
    ${row('wo', 0, 'ჩამოწერები (ზარალი)', neg(M.wo), 'grp minus', Object.keys(C.woR).length ? woKids : null)}
    ${row('', 0, 'საოპერაციო მოგება', opO, 'res big final')}
    ${marg(opO, netO)}
  </tbody></table></div>`;
  finBindToggles();
}
/* ---------- 2) ტიპების ჭრილი (ჩაშლით პროდუქტებამდე) ---------- */
function finByType(C, T) {
  $('finTools').innerHTML = '';
  finLevels([Object.keys(C.revP).map(t => 't:' + t)]);
  const tot = o => C.sum(o || {});
  const types = FIN_TYPES.concat(Object.keys(C.revT).filter(t => !FIN_TYPES.includes(t))).filter(t => C.revT[t] || C.costT[t]);
  const line = (id, lvl, label, qty, rev, cost, cls, has) => {
    const gp = rev - cost;
    return `<tr class="${cls}"><td class="lbl">${finTog(id, lvl, has)}${label}</td><td class="n">${qty}</td><td class="n">${finMoney(rev)}</td><td class="n">${finMoney(cost)}</td>
      <td class="n${gp < 0 ? ' neg' : ''}"><b>${finMoney(gp)}</b></td><td class="n">${finPct(gp, rev)}</td>
      <td class="n"><span class="fin-share"><i style="width:${T.rev ? Math.max(0, rev / T.rev * 100) : 0}%"></i></span>${finPct(rev, T.rev)}</td></tr>`;
  };
  const body = types.map(t => {
    const pks = Object.keys(C.revP[t] || {});
    const qty = pks.reduce((a, pk) => a + (C.qtyP[pk] || 0), 0);
    return line('t:' + t, 0, esc(FIN_TYPE(t)), qty, tot(C.revT[t] && C.revT[t]._), tot(C.costT[t] && C.costT[t]._), 'grp', pks.length) +
      (FIN.open.has('t:' + t) ? pks.map(pk => ({ pk, rev: tot(C.revP[t][pk]), cost: tot((C.costP[t] || {})[pk]) })).sort((a, b) => b.rev - a.rev)
        .map(x => line('', 1, esc(C.prodInfo[x.pk].name), C.qtyP[x.pk] || 0, x.rev, x.cost, 'sub', false)).join('') : '');
  }).join('');
  $('finView').innerHTML = types.length ? `<div class="fin-scroll"><table class="fin-t ty"><thead><tr><th class="lbl">ტიპი / პროდუქტი</th><th class="n">რაოდ.</th><th class="n">შემოსავალი</th><th class="n">თვითღირ.</th><th class="n">მოგება</th><th class="n">მარჟა</th><th class="n">წილი</th></tr></thead>
    <tbody>${body}<tr class="res big"><td class="lbl"><span class="fin-tg-sp"></span>სულ</td><td class="n">${Object.values(C.qtyP).reduce((a, b) => a + b, 0)}</td><td class="n">${finMoney(T.rev)}</td><td class="n">${finMoney(T.cost)}</td><td class="n${T.rev - T.cost < 0 ? ' neg' : ''}"><b>${finMoney(T.rev - T.cost)}</b></td><td class="n">${finPct(T.rev - T.cost, T.rev)}</td><td class="n">100%</td></tr></tbody></table></div>
    <p class="fin-hint">შემოსავალი აქ ფასდაკლებამდეა (კუპონები ცალკე მუხლია მოგება-ზარალში).</p>` : '<div class="dv-empty">ამ პერიოდში გაყიდვა არ ყოფილა.</div>';
  finBindToggles();
}
/* ---------- 3) პროდუქტები: დალაგებადი სია ---------- */
function finByProd(C, T) {
  const tot = o => C.sum(o || {});
  let rows = [];
  for (const t in C.revP) for (const pk in C.revP[t]) { const rev = tot(C.revP[t][pk]), cost = tot((C.costP[t] || {})[pk]); rows.push({ pk, t, name: C.prodInfo[pk].name, qty: C.qtyP[pk] || 0, rev, cost, gp: rev - cost, m: rev ? (rev - cost) / rev : -Infinity }); }
  if (FIN.ptype) rows = rows.filter(r => r.t === FIN.ptype);
  const s = FIN.sort; rows.sort((a, b) => (typeof a[s.k] === 'string' ? a[s.k].localeCompare(b[s.k]) : a[s.k] - b[s.k]) * s.d);
  $('finTools').innerHTML = `<select id="finPType" class="fin-sel"><option value="">ყველა ტიპი</option>${FIN_TYPES.map(t => `<option value="${t}"${FIN.ptype === t ? ' selected' : ''}>${FIN_TYPE(t)}</option>`).join('')}</select>`;
  $('finPType').addEventListener('change', e => { FIN.ptype = e.target.value; renderFinance(); });
  const th = (k, l, n) => `<th class="${n ? 'n ' : ''}srt${s.k === k ? ' on' : ''}" data-sk="${k}">${l}${s.k === k ? (s.d < 0 ? ' ↓' : ' ↑') : ''}</th>`;
  $('finView').innerHTML = rows.length ? `<div class="fin-scroll"><table class="fin-t pr"><thead><tr><th class="n">#</th>${th('name', 'პროდუქტი')}${th('t', 'ტიპი')}${th('qty', 'რაოდ.', 1)}${th('rev', 'შემოსავალი', 1)}${th('cost', 'თვითღირ.', 1)}${th('gp', 'მოგება', 1)}${th('m', 'მარჟა', 1)}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td class="n mut">${i + 1}</td><td class="lbl">${esc(r.name)}</td><td><span class="fin-ty ${r.t}">${esc(FIN_TYPE(r.t))}</span></td><td class="n">${r.qty}</td><td class="n">${finMoney(r.rev)}</td><td class="n">${finMoney(r.cost)}</td><td class="n${r.gp < 0 ? ' neg' : ''}"><b>${finMoney(r.gp)}</b></td><td class="n">${finPct(r.gp, r.rev)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="dv-empty">ამ პერიოდში გაყიდვა არ ყოფილა.</div>';
  $('finView').querySelectorAll('[data-sk]').forEach(h => h.addEventListener('click', () => { const k = h.dataset.sk; FIN.sort = { k, d: FIN.sort.k === k ? -FIN.sort.d : (k === 'name' || k === 't' ? 1 : -1) }; renderFinance(); }));
}
/* ---------- 4) ჩამოწერები: მიზეზით, ჩაშლით პროდუქტებამდე ---------- */
function finWo(C, T) {
  $('finTools').innerHTML = '';
  finLevels(Object.keys(C.woR).length ? [Object.keys(C.woR).map(r => 'w:' + r)] : null);
  const rs = Object.entries(C.woR).sort((a, b) => C.sum(b[1]) - C.sum(a[1]));
  const body = rs.map(([r, o]) => {
    const ps = Object.entries(C.woRP[r] || {}), qty = ps.reduce((a, [, x]) => a + x.qty, 0), v = C.sum(o);
    return `<tr class="grp"><td class="lbl">${finTog('w:' + r, 0, ps.length)}${esc(r)}</td><td class="n">${qty}</td><td class="n neg">${finMoney(-v)}</td><td class="n"><span class="fin-share wo"><i style="width:${T.wo ? v / T.wo * 100 : 0}%"></i></span>${finPct(v, T.wo)}</td></tr>` +
      (FIN.open.has('w:' + r) ? ps.sort((a, b) => C.sum(b[1].v) - C.sum(a[1].v)).map(([pk, x]) => `<tr class="sub"><td class="lbl"><span class="fin-tg-sp" style="margin-left:18px"></span>${esc(C.prodInfo[pk].name)} <span class="fin-ty ${C.prodInfo[pk].type}">${esc(FIN_TYPE(C.prodInfo[pk].type))}</span></td><td class="n">${x.qty}</td><td class="n neg">${finMoney(-C.sum(x.v))}</td><td class="n">${finPct(C.sum(x.v), T.wo)}</td></tr>`).join('') : '');
  }).join('');
  $('finView').innerHTML = rs.length ? `<div class="fin-scroll"><table class="fin-t wo"><thead><tr><th class="lbl">მიზეზი / პროდუქტი</th><th class="n">რაოდ.</th><th class="n">ზარალი</th><th class="n">წილი</th></tr></thead>
    <tbody>${body}<tr class="res big"><td class="lbl"><span class="fin-tg-sp"></span>სულ</td><td class="n">${rs.reduce((a, [r]) => a + Object.values(C.woRP[r] || {}).reduce((b, x) => b + x.qty, 0), 0)}</td><td class="n neg">${finMoney(-T.wo)}</td><td class="n">${T.net ? finPct(T.wo, T.net) + ' შემოს.' : '—'}</td></tr></tbody></table></div>` : '<div class="dv-empty">ამ პერიოდში ჩამოწერა არ ყოფილა.</div>';
  finBindToggles();
}
/* ---------- ფასდაკლებები: კუპონები + პროდუქტის ფასდაკლება ---------- */
function finDisc(C, T) {
  $('finTools').innerHTML = '';
  finLevels(Object.keys(C.cpn).length ? [['d:c']] : null);
  const { keys, M } = C, cp = Object.entries(C.cpn).sort((a, b) => C.sum(b[1].v) - C.sum(a[1].v));
  const pT = C.sum(M.pdisc), all = T.disc + pT;
  const head = `<tr><th class="lbl">სახეობა / კუპონი</th>${keys.map(k => `<th class="n">${finLabel(k)}</th>`).join('')}<th class="n tot">ჯამი</th></tr>`;
  const neg = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, -v]));
  const row = (id, lvl, label, o, cls, has) => `<tr class="${cls}"><td class="lbl">${finTog(id, lvl, has)}${label}</td>${finCells(keys, neg(o))}${finTot(neg(o))}</tr>`;
  const pRows = Object.entries(C.pdP).sort((a, b) => b[1].v - a[1].v);
  $('finView').innerHTML = (all ? `<div class="fin-scroll"><table class="fin-t pl"><thead>${head}</thead><tbody>
    ${row('d:c', 0, 'კუპონები (შეკვეთის ფასდაკლება)', M.disc, 'grp', cp.length)}
    ${FIN.open.has('d:c') ? cp.map(([c, x]) => row('', 1, `${esc(c)} <span class="mut">· ${x.n} შეკვ.</span>`, x.v, 'sub', false)).join('') : ''}
    ${row('', 0, 'პროდუქტის ფასდაკლება (აქციის ფასი)', M.pdisc, 'grp', false)}
    ${row('', 0, 'სულ ფასდაკლება', finSumOf([M.disc, M.pdisc], keys), 'res big', false)}
  </tbody></table></div>` : '<div class="dv-empty">ამ პერიოდში ფასდაკლება არ ყოფილა.</div>') +
  (pRows.length ? `<h4 class="fin-sub">პროდუქტები აქციის ფასით</h4><div class="fin-scroll"><table class="fin-t pr"><thead><tr><th class="lbl">პროდუქტი</th><th>ტიპი</th><th class="n">რაოდ.</th><th class="n">გაყიდვა</th><th class="n">ფასდაკლება</th><th class="n">% სრულ ფასზე</th></tr></thead><tbody>
    ${pRows.map(([pk, x]) => `<tr><td class="lbl">${esc(C.prodInfo[pk].name)}</td><td><span class="fin-ty ${C.prodInfo[pk].type}">${esc(FIN_TYPE(C.prodInfo[pk].type))}</span></td><td class="n">${x.qty}</td><td class="n">${finMoney(x.rev)}</td><td class="n neg">${finMoney(-x.v)}</td><td class="n">${finPct(x.v, x.rev + x.v)}</td></tr>`).join('')}
  </tbody></table></div>` : '') +
  `<p class="fin-hint">სულ ფასდაკლება ${finMoney(all)} · ${finPct(all, T.rev + pT)} სრული ფასით გაყიდვიდან.${C.noBase ? ' ძველ შეკვეთებში (' + C.noBase + ' პოზიცია) აქციის ფასი არ ინახებოდა — მათი პროდუქტის ფასდაკლება არ ჩანს.' : ''}</p>`;
  finBindToggles();
}
/* ---------- ხარჯების სტრუქტურა: დონატი + ცხრილი ---------- */
function finCost(C, T) {
  $('finTools').innerHTML = '';
  const pT = C.sum(C.M.pdisc);
  const items = [
    ...FIN_TYPES.concat(Object.keys(C.costT).filter(t => !FIN_TYPES.includes(t))).filter(t => C.costT[t]).map(t => ({ g: 'თვითღირებულება', l: FIN_TYPE(t), v: C.sum(C.costT[t]._) })),
    ...Object.entries(C.woR).map(([r, o]) => ({ g: 'ჩამოწერები', l: r, v: C.sum(o) })),
    { g: 'ფასდაკლებები', l: 'კუპონები', v: T.disc }, { g: 'ფასდაკლებები', l: 'აქციის ფასი', v: pT }
  ].filter(x => x.v > 0.004);
  const tot = items.reduce((a, x) => a + x.v, 0);
  if (!tot) { $('finView').innerHTML = '<div class="dv-empty">ამ პერიოდში ხარჯი არ ყოფილა.</div>'; return; }
  const COL = { 'თვითღირებულება': ['#1F6B43', '#3E8E62', '#6DB08A', '#A3CFB4', '#CFE6D8'], 'ჩამოწერები': ['#C2410C', '#E06A2C', '#F09A62', '#F7C39C'], 'ფასდაკლებები': ['#3B6FC4', '#8DB0E6'] };
  const gi = {}; items.forEach(x => { gi[x.g] = (gi[x.g] || 0); x.c = COL[x.g][Math.min(gi[x.g]++, COL[x.g].length - 1)]; });
  let a0 = -Math.PI / 2; const R = 80, r0 = 50, cx = 95, cy = 95;
  const arcs = items.map(x => {
    const a1 = a0 + x.v / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, P = (rr, a) => `${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`;
    const d = items.length === 1 ? `M${cx - R},${cy}a${R},${R} 0 1,0 ${2 * R},0a${R},${R} 0 1,0 ${-2 * R},0M${cx - r0},${cy}a${r0},${r0} 0 1,1 ${2 * r0},0a${r0},${r0} 0 1,1 ${-2 * r0},0`
      : `M${P(R, a0)}A${R},${R} 0 ${big} 1 ${P(R, a1)}L${P(r0, a1)}A${r0},${r0} 0 ${big} 0 ${P(r0, a0)}Z`;
    a0 = a1; return `<path d="${d}" fill="${x.c}" stroke="#fff" stroke-width="1.5" fill-rule="evenodd"><title>${esc(x.g + ' · ' + x.l)}: ${finMoney(x.v)}</title></path>`;
  }).join('');
  let lastG = '';
  const rows = items.map(x => {
    const gh = x.g !== lastG ? (lastG = x.g, `<tr class="grp"><td class="lbl" colspan="2">${esc(x.g)}</td><td class="n">${finMoney(items.filter(y => y.g === x.g).reduce((a, y) => a + y.v, 0))}</td><td class="n">${finPct(items.filter(y => y.g === x.g).reduce((a, y) => a + y.v, 0), tot)}</td><td class="n">${finPct(items.filter(y => y.g === x.g).reduce((a, y) => a + y.v, 0), T.net)}</td></tr>`) : '';
    return gh + `<tr class="sub"><td class="sw-c"><i class="sw" style="background:${x.c}"></i></td><td class="lbl">${esc(x.l)}</td><td class="n">${finMoney(x.v)}</td><td class="n">${finPct(x.v, tot)}</td><td class="n">${finPct(x.v, T.net)}</td></tr>`;
  }).join('');
  $('finView').innerHTML = `<div class="fin-cost"><svg viewBox="0 0 190 190" width="190" height="190" role="img" aria-label="ხარჯების სტრუქტურა">${arcs}<text x="95" y="90" class="dn-l">სულ</text><text x="95" y="108" class="dn-v">${finMoney0(tot)}</text></svg>
    <div class="fin-scroll"><table class="fin-t cs"><thead><tr><th></th><th class="lbl">მუხლი</th><th class="n">თანხა</th><th class="n">წილი</th><th class="n">% შემოს.</th></tr></thead><tbody>${rows}
    <tr class="res big"><td></td><td class="lbl">სულ</td><td class="n">${finMoney(tot)}</td><td class="n">100%</td><td class="n">${finPct(tot, T.net)}</td></tr></tbody></table></div></div>`;
}
/* ---------- გაყიდვების დინამიკა: ტიპებით დაწყობილი სვეტები + ზრდა ---------- */
function finDyn(C, T) {
  $('finTools').innerHTML = '';
  const { keys, M } = C;
  if (!keys.length) { $('finView').innerHTML = '<div class="dv-empty">მონაცემი არ არის</div>'; return; }
  const types = FIN_TYPES.filter(t => C.revT[t]), TC = { plant: '#2E7D4F', pot: '#C2571E', pkg: '#3B6FC4', extra: '#B08A1E' };
  const W = Math.max(300, ($('finView').clientWidth || 900) - 4), H = 220, L = 56, R = 12, Tp = 10, Bt = 26;
  const totK = k => types.reduce((a, t) => a + (C.revT[t]._[k] || 0), 0);
  let mx = Math.max(1, ...keys.map(totK));
  const step = (() => { const raw = mx / 4, p = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw); })();
  mx = Math.ceil(mx / step) * step;
  const y = v => Tp + (mx - v) / mx * (H - Tp - Bt), bw = (W - L - R) / keys.length, barW = Math.max(4, Math.min(34, bw - 12));
  let grid = ''; for (let v = 0; v <= mx + 1e-9; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'gl' : 'zero'}"/><text x="${L - 8}" y="${y(v) + 4}" class="yl">${finMoney0(v)}</text>`;
  const every = Math.ceil(keys.length / Math.max(3, Math.floor((W - L) / 60)));
  const bars = keys.map((k, i) => {
    let acc = 0; const x = L + bw * i + (bw - barW) / 2;
    const seg = types.map(t => { const v = C.revT[t]._[k] || 0; if (v <= 0) return ''; const y1 = y(acc + v), y0 = y(acc); acc += v; return `<rect x="${x}" y="${y1}" width="${barW}" height="${Math.max(0, y0 - y1 - 1)}" fill="${TC[t]}"><title>${finLabel(k)} · ${FIN_TYPE(t)}: ${finMoney(v)}</title></rect>`; }).join('');
    return seg + (i % every === 0 ? `<text x="${L + bw * i + bw / 2}" y="${H - 8}" class="xl">${finLabel(k)}</text>` : '');
  }).join('');
  const gr = (k, i) => { if (!i) return '<span class="mut">—</span>'; const a = C.net(keys[i - 1]), b = C.net(k); if (!a) return '<span class="mut">—</span>'; const g = (b - a) / Math.abs(a) * 100; return `<span class="${g < 0 ? 'neg' : 'pos'}">${g > 0 ? '+' : ''}${g.toFixed(1)}%</span>`; };
  const tr = (l, f, cls) => `<tr class="${cls || ''}"><td class="lbl">${l}</td>${keys.map((k, i) => `<td class="n">${f(k, i)}</td>`).join('')}</tr>`;
  $('finView').innerHTML = `<div class="fin-legend fin-dyn-lg">${types.map(t => `<span><i class="sw" style="background:${TC[t]}"></i>${FIN_TYPE(t)}</span>`).join('')}</div>
    <div class="fin-chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="გაყიდვები ტიპებით">${grid}${bars}</svg></div>
    <div class="fin-scroll"><table class="fin-t pl"><thead><tr><th class="lbl">მაჩვენებელი</th>${keys.map(k => `<th class="n">${finLabel(k)}</th>`).join('')}</tr></thead><tbody>
    ${types.map(t => tr(esc(FIN_TYPE(t)), k => (C.revT[t]._[k] ? finMoney(C.revT[t]._[k]) : '<span class="mut">—</span>'), 'sub')).join('')}
    ${tr('წმინდა შემოსავალი', k => (Math.abs(C.net(k)) > 0.004 ? finMoney(C.net(k)) : '<span class="mut">—</span>'), 'res')}
    ${tr('ზრდა წინასთან', gr, 'pct')}
    ${tr('შეკვეთები', k => M.orders[k] || '<span class="mut">—</span>')}
    ${tr('საშუალო ჩეკი', k => (M.orders[k] ? finMoney(C.net(k) / M.orders[k]) : '<span class="mut">—</span>'))}
    </tbody></table></div>`;
}
/* ---------- მომგებიანი პროდუქტები: ტოპ-10 ზოლები + სრული სია ---------- */
function finTop(C, T) {
  finByProd(C, T);
  const tot = o => C.sum(o || {}), rows = [];
  for (const t in C.revP) for (const pk in C.revP[t]) rows.push({ pk, t, gp: tot(C.revP[t][pk]) - tot((C.costP[t] || {})[pk]) });
  const top = rows.filter(r => !FIN.ptype || r.t === FIN.ptype).sort((a, b) => b.gp - a.gp).slice(0, 10), mx = Math.max(1, ...top.map(r => Math.abs(r.gp)));
  if (top.length) $('finView').insertAdjacentHTML('afterbegin', `<div class="fin-top">${top.map((r, i) => `<div class="ft-r"><span class="ft-n">${i + 1}</span><span class="ft-l">${esc(C.prodInfo[r.pk].name)}</span><span class="ft-b"><i class="${r.gp < 0 ? 'neg' : ''}" style="width:${Math.abs(r.gp) / mx * 100}%"></i></span><b class="${r.gp < 0 ? 'neg' : ''}">${finMoney(r.gp)}</b></div>`).join('')}</div>`);
}
/* ---------- xlsx: ეკრანზე ნაჩვენები ცხრილ(ებ)ი ---------- */
async function finExportXlsx() {
  const tbls = [...$('finView').querySelectorAll('table')];
  if (!tbls.length) return toast('ცხრილი არ არის');
  const rows = [];
  tbls.forEach((t, i) => {
    if (i) rows.push([]);
    t.querySelectorAll('tr').forEach(tr => rows.push([...tr.children].map(c => {
      const tx = c.textContent.replace(/[▸▾]/g, '').trim();
      if (c.tagName !== 'TD' || !c.classList.contains('n') || tx === '—') return tx === '—' ? '' : tx;
      const neg = /^\(.*\)$/.test(tx) || /^[−-]/.test(tx), num = parseFloat(tx.replace(/[^\d.]/g, ''));
      return /%$/.test(tx) || isNaN(num) ? tx : (neg ? -num : num);
    })));
  });
  const name = (FIN_VIEWS[FIN.view] || FIN_VIEWS.pl).t;
  const r = await fetch('/api/admin/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, rows }) });
  if (!r.ok) return toast('ექსპორტი ვერ მოხერხდა');
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob());
  a.download = `${name}${FIN.per ? '_' + FIN.per.from + '_' + FIN.per.to : ''}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const FIN_VIEWS = {
  pl: { t: 'მოგება-ზარალი', h: 'ფაქტი · P&L', fn: finPL, chart: true, noKpi: true },
  sales: { t: 'გაყიდვები', h: 'ტიპების ჭრილი, ჩაშლით პროდუქტებამდე', fn: finByType },
  disc: { t: 'ფასდაკლებები', h: 'კუპონები და აქციის ფასები', fn: finDisc },
  wo: { t: 'ჩამოწერები', h: 'მიზეზების მიხედვით', fn: finWo },
  cost: { t: 'ხარჯების სტრუქტურა', h: 'თვითღირებულება, ჩამოწერები, ფასდაკლებები', fn: finCost },
  dyn: { t: 'გაყიდვების დინამიკა', h: 'შემოსავალი ტიპებით და ზრდა', fn: finDyn },
  top: { t: 'მომგებიანი პროდუქტები', h: 'მოგების მიხედვით', fn: finTop }
};
/* ---------- მართვა ---------- */
(() => {
  const ctl = $('finCtl');
  const pb = perPicker({ get: () => FIN.per, set: P => { FIN.per = P; loadFinance(); } }); pb.classList.add('ptg-i'); $('finPerG').appendChild(pb);
  document.querySelectorAll('#finVwG [data-vw]').forEach(b => b.addEventListener('click', () => { FIN.vw = b.dataset.vw; renderFinance(); }));
  $('finPrint').addEventListener('click', () => window.print());
  $('finPdf').addEventListener('click', () => { toast('ბეჭდვის ფანჯარაში აირჩიე „Save as PDF“'); setTimeout(() => window.print(), 300); });
  $('finXlsx').addEventListener('click', finExportXlsx);
  $('finFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else (document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : Promise.reject()).catch(() => document.body.classList.toggle('fin-full'));
  });
  document.addEventListener('fullscreenchange', () => { document.body.classList.toggle('fin-full', !!document.fullscreenElement); if (FIN.data) renderFinance(); });
  document.querySelectorAll('#finGran [data-g]').forEach(b => b.addEventListener('click', () => {
    FIN.gran = b.dataset.g; document.querySelectorAll('#finGran [data-g]').forEach(x => x.classList.toggle('on', x === b)); renderFinance();
  }));
  document.querySelectorAll('#finRibbon [data-fv]').forEach(b => b.addEventListener('click', () => {
    FIN.view = b.dataset.fv; FIN.open.clear();
    if (FIN.view === 'top') FIN.sort = { k: 'gp', d: -1 };
    if (FIN.data) renderFinance(); else loadFinance();
  }));
  $('finFold').addEventListener('click', () => { const r = $('finRibbon'); r.classList.toggle('folded'); $('finFold').title = r.classList.contains('folded') ? 'გაშლა' : 'ჩაკეცვა'; });
  $('finRefresh').addEventListener('click', loadFinance);
  document.querySelector('.tab[data-tab="finance"]').addEventListener('click', loadFinance);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if ($('panel-finance').classList.contains('on') && FIN.data) renderFinance(); }, 150); });
})();
