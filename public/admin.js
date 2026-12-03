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
function showLogin() { $('loginView').style.display = 'block'; $('dashView').style.display = 'none'; $('logoutBtn').style.display = 'none'; }
function showDash() { $('loginView').style.display = 'none'; $('dashView').style.display = 'block'; $('logoutBtn').style.display = 'inline-block'; loadProducts(); loadOrders(); }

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
}));

/* ---------- products ---------- */
function thumbFor(p) {
  if (p.image) return `<img src="${esc(p.image)}" alt="">`;
  if (p.type === 'plant') return FesviSVG.plantThumb(p);
  if (p.type === 'pot') return FesviSVG.potThumb(p);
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
function stockBadge(p) {
  if (p.stock === null || p.stock === undefined) return '<span class="stk inf" title="შეუზღუდავი">∞</span>';
  return `<span class="stk ${p.stock <= 0 ? 'zero' : p.stock <= 3 ? 'low' : ''}">${p.stock}</span>`;
}
let PRODUCTS = [];
const KIND_LABEL = { plant: 'ქოთნის მცენარე', bouquet: 'თაიგული' };
const BOUQUET_SHAPES = ['peony', 'ranunculus', 'wildmix'];
const plantKind = p => KIND_LABEL[(p.attrs && p.attrs.quiz && p.attrs.quiz.kind) || (BOUQUET_SHAPES.includes(p.shape) ? 'bouquet' : 'plant')];
const stockState = p => p.stock === null || p.stock === undefined ? 'inf' : p.stock <= 0 ? 'zero' : p.stock <= 3 ? 'low' : 'ok';
// სვეტები: key, სათაური, მნიშვნელობა, ფილტრის სახე (select | text | stock | vis | none)
const COLS = {
  plant: [
    { k: 'kind', t: 'ტიპი', v: plantKind, f: 'select' },
    { k: 'size', t: 'ზომა', v: p => (p.attrs || {}).h || '', f: 'select', num: true },
    { k: 'name', t: 'დასახელება', v: p => p.name, f: 'text', main: true },
    { k: 'water', t: 'მორწყვა', v: p => (p.attrs || {}).water || '', f: 'select' },
    { k: 'light', t: 'განათება', v: p => (p.attrs || {}).light || '', f: 'select' },
    { k: 'price', t: 'ფასი', v: p => p.price, f: 'text', num: true, fmt: p => p.price ? GEL(p.price) : 'უფასო' }
  ],
  pot: [
    { k: 'kind', t: 'ტიპი', v: p => SHAPE_LABEL[p.shape] || p.shape || '', f: 'select' },
    { k: 'size', t: 'ზომა', v: p => (p.attrs || {}).size || '', f: 'select', num: true },
    { k: 'name', t: 'დასახელება', v: p => p.name, f: 'text', main: true, fmt: p => `<i class="sw" style="background:${esc(p.color || '#ccc')}"></i>${esc(p.name)}` },
    { k: 'price', t: 'ფასი', v: p => p.price, f: 'text', num: true, fmt: p => p.price ? GEL(p.price) : 'უფასო' }
  ],
  pkg: [
    { k: 'kind', t: 'ტიპი', v: p => SHAPE_LABEL[p.shape] || p.shape || '', f: 'select' },
    { k: 'name', t: 'დასახელება', v: p => p.name, f: 'text', main: true },
    { k: 'price', t: 'ფასი', v: p => p.price, f: 'text', num: true, fmt: p => p.price ? GEL(p.price) : 'უფასო' }
  ]
};
const EXTRA = [
  { k: 'stock', t: 'მარაგი', v: p => p.stock ?? Infinity, f: 'stock', num: true },
  { k: 'vis', t: 'ჩანს', v: p => p.active ? 1 : 0, f: 'vis', num: true }
];
const TV = { plant: { sort: null, dir: 1, f: {} }, pot: { sort: null, dir: 1, f: {} }, pkg: { sort: null, dir: 1, f: {} } };
const numOf = x => { if (typeof x === 'number') return x; const m = String(x).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : Infinity; };
function priceMatch(price, q) {
  q = q.replace(/\s/g, '').replace(',', '.'); if (!q) return true;
  let m;
  if ((m = q.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/))) return price >= +m[1] && price <= +m[2];
  if ((m = q.match(/^(<=?|>=?)(\d+(?:\.\d+)?)$/))) return m[1] === '<' ? price < +m[2] : m[1] === '<=' ? price <= +m[2] : m[1] === '>' ? price > +m[2] : price >= +m[2];
  return String(price).startsWith(q);
}
function rowsFor(type, all) {
  const st = TV[type], cols = COLS[type].concat(EXTRA);
  let out = all.filter(p => cols.every(c => {
    const fv = st.f[c.k]; if (fv === undefined || fv === '') return true;
    if (c.f === 'select') return String(c.v(p)) === fv;
    if (c.f === 'text') return c.k === 'price' ? priceMatch(p.price, fv) : String(c.v(p)).toLowerCase().includes(fv.toLowerCase());
    if (c.f === 'stock') return fv === 'in' ? stockState(p) !== 'zero' : stockState(p) === fv;
    if (c.f === 'vis') return fv === '1' ? p.active : !p.active;
    return true;
  }));
  if (st.sort) {
    const c = cols.find(x => x.k === st.sort);
    out = out.slice().sort((a, b) => {
      const x = c.v(a), y = c.v(b);
      const r = c.num ? numOf(x) - numOf(y) : String(x).localeCompare(String(y), 'ka');
      return (r || a.name.localeCompare(b.name, 'ka')) * st.dir;
    });
  }
  return out;
}
function filterCell(type, c, all) {
  const cur = TV[type].f[c.k] ?? '';
  const sel = (opts) => `<select data-flt="${type}:${c.k}"><option value="">ყველა</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  if (c.f === 'select') {
    const vals = [...new Set(all.map(p => String(c.v(p))).filter(Boolean))].sort((a, b) => c.num ? numOf(a) - numOf(b) : a.localeCompare(b, 'ka'));
    return sel(vals.map(v => [v, v]));
  }
  if (c.f === 'text') return `<input data-flt="${type}:${c.k}" value="${esc(cur)}" placeholder="${c.k === 'price' ? 'მაგ. 10-30' : 'ძებნა'}">`;
  if (c.f === 'stock') return sel([['in', 'მარაგშია'], ['low', 'მცირე (1–3)'], ['zero', 'ამოიწურა'], ['inf', '∞ აღურიცხავი']]);
  if (c.f === 'vis') return sel([['1', 'ჩანს'], ['0', 'დამალული']]);
  return '';
}
function tableHTML(type, all) {
  const st = TV[type], cols = COLS[type].concat(EXTRA), rows = rowsFor(type, all);
  const head = cols.map(c => `<th class="c-${c.k}${c.num ? ' num' : ''}"><button class="srt${st.sort === c.k ? ' on' : ''}" data-sort="${type}:${c.k}">${c.t}<i>${st.sort === c.k ? (st.dir > 0 ? '▲' : '▼') : '↕'}</i></button></th>`).join('');
  const flt = cols.map(c => `<th class="c-${c.k}">${filterCell(type, c, all)}</th>`).join('');
  const body = rows.map(p => `<tr class="${p.active ? '' : 'off'} ${stockState(p) === 'zero' ? 'out' : ''}">
      <td class="c-img"><div class="pth">${thumbFor(p)}</div></td>
      ${COLS[type].map(c => `<td class="c-${c.k}${c.num ? ' num' : ''}${c.main ? ' main' : ''}">${c.fmt ? c.fmt(p) : esc(c.v(p)) || '<span class="muted">—</span>'}</td>`).join('')}
      <td class="c-stock"><button class="stk-btn" data-stock="${p.id}" title="მარაგის კორექტირება">${stockBadge(p)}<small>±</small></button></td>
      <td class="c-vis"><label class="vis" title="ჩანს მაღაზიაში"><input type="checkbox" data-vis="${p.id}" ${p.active ? 'checked' : ''}><i></i></label></td>
      <td class="c-act"><div class="pmenu"><button data-edit="${p.id}" title="რედაქტირება">✎</button><button class="del" data-del="${p.id}" title="წაშლა">🗑</button></div></td>
    </tr>`).join('') || `<tr><td colspan="${cols.length + 2}" class="empty">ფილტრით ვერაფერი მოიძებნა</td></tr>`;
  const active = Object.values(st.f).some(v => v);
  return `<div class="pcol-h"><b>${COL_LABEL[type]}</b><span>${rows.length}${rows.length !== all.length ? ' / ' + all.length : ''}</span>${active ? `<button class="clr" data-clear="${type}">ფილტრების გასუფთავება ×</button>` : ''}</div>
    <div class="ptable-wrap"><table class="ptable"><thead><tr><th class="c-img"></th>${head}<th class="c-act"></th></tr><tr class="frow"><th></th>${flt}<th></th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function renderType(type) {
  const all = PRODUCTS.filter(p => p.type === type);
  const box = document.querySelector(`.pcol[data-type="${type}"]`);
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.flt : null;
  box.innerHTML = tableHTML(type, all);
  if (focus) { const el = box.querySelector(`[data-flt="${focus}"]`); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } }
  bindRows(box);
}
function bindRows(box) {
  box.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
    const [type, k] = b.dataset.sort.split(':'), st = TV[type];
    if (st.sort === k) { if (st.dir > 0) st.dir = -1; else { st.sort = null; st.dir = 1; } } else { st.sort = k; st.dir = 1; }
    renderType(type);
  }));
  box.querySelectorAll('[data-flt]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    const [type, k] = el.dataset.flt.split(':'); TV[type].f[k] = el.value; renderType(type);
  }));
  box.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => { TV[b.dataset.clear].f = {}; renderType(b.dataset.clear); }));
  box.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEdit(PRODUCTS.find(r => r.id == b.dataset.edit))));
  box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => delProduct(b.dataset.del)));
  box.querySelectorAll('[data-stock]').forEach(b => b.addEventListener('click', () => openStock(PRODUCTS.find(r => r.id == b.dataset.stock))));
  box.querySelectorAll('[data-vis]').forEach(c => c.addEventListener('change', async () => {
    try { await api(`/api/admin/products/${c.dataset.vis}/visible`, { method: 'PUT', body: JSON.stringify({ visible: c.checked }) });
      const p = PRODUCTS.find(r => r.id == c.dataset.vis); if (p) p.active = c.checked ? 1 : 0;
      c.closest('tr').classList.toggle('off', !c.checked); toast(c.checked ? 'ჩანს მაღაზიაში' : 'დამალულია'); }
    catch (e) { c.checked = !c.checked; toast(e.message); }
  }));
}
async function loadProducts() {
  PRODUCTS = await api('/api/admin/products');
  $('productList').innerHTML = '<div class="ptables">' + ['plant', 'pot', 'pkg'].map(t => `<section class="pcol" data-type="${t}"></section>`).join('') + '</div>';
  ['plant', 'pot', 'pkg'].forEach(renderType);
}

/* ---------- მარაგი: შემოსვლა / ჩამოწერა ---------- */
const MOVE_LABEL = { in: 'შემოსვლა', out: 'ჩამოწერა', sale: 'გაყიდვა', set: 'შეცვლა' };
let stockProd = null, stockKind = 'in';
async function openStock(p) {
  stockProd = p; stockKind = 'in';
  $('stTitle').textContent = p.name;
  $('stThumb').innerHTML = thumbFor(p);
  $('stNow').textContent = p.stock === null || p.stock === undefined ? '∞ (შეუზღუდავი)' : p.stock;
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
}
document.querySelectorAll('.st-kind button').forEach(b => b.addEventListener('click', () => setKind(b.dataset.k)));
$('stClose').addEventListener('click', () => $('stockModal').classList.remove('open'));
$('stockModal').addEventListener('click', e => { if (e.target.id === 'stockModal') $('stockModal').classList.remove('open'); });
$('stQty').addEventListener('keydown', e => { if (e.key === 'Enter') $('stSave').click(); });
$('stSave').addEventListener('click', async () => {
  try {
    const d = await api(`/api/admin/products/${stockProd.id}/stock`, { method: 'POST', body: JSON.stringify({ kind: stockKind, qty: $('stQty').value, note: $('stNote').value }) });
    toast(`მარაგი: ${d.stock}`);
    $('stockModal').classList.remove('open');
    loadProducts();
  } catch (e) { toast(e.message); }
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
function syncGroups() {
  const t = $('fType').value;
  $('grpPlant').style.display = t === 'plant' ? 'block' : 'none';
  $('grpPot').style.display = t === 'pot' ? 'block' : 'none';
  $('grpPkg').style.display = t === 'pkg' ? 'block' : 'none';
  $('grpQuizPlant').style.display = t === 'plant' ? 'block' : 'none';
  updateModalPreview();
}
function updateModalPreview() {
  const t = $('fType').value;
  let svg = '';
  if (t === 'plant') svg = FesviSVG.plantThumb({ shape: $('fShapePlant').value });
  else if (t === 'pot') svg = FesviSVG.potThumb({ shape: $('fPotShape').value, color: $('fColor').value });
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
$('fColor').addEventListener('input', updateModalPreview);
$('fPotShape').addEventListener('change', updateModalPreview);

function openCreate() {
  $('modalTitle').textContent = 'ახალი პროდუქტი';
  $('fId').value = ''; $('fType').value = 'plant'; $('fType').disabled = false;
  $('fName').value = ''; $('fPrice').value = '0'; $('fSort').value = '0'; $('fActive').value = '1';
  $('fShapePlant').value = FesviSVG.PLANT_SHAPES[0]; $('fShapePkg').value = 'plain';
  $('fColor').value = '#C77B53'; $('fH').value = ''; $('fLight').value = ''; $('fWater').value = '';
  $('fPotShape').value = 'pot';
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
  } else if (p.type === 'pot') {
    $('fColor').value = p.color || '#C77B53';
    $('fPotShape').value = p.shape === 'vase' ? 'vase' : 'pot';
    $('fPotSize').value = (p.attrs && p.attrs.size) || '';
  } else {
    $('fShapePkg').value = p.shape || 'plain';
  }
  imgState = { url: p.image, data: null, remove: false };
  fillQuiz(p, p.type);
  $('modalErr').style.display = 'none';
  syncGroups(); openModal();
}
function openModal() { $('prodModal').classList.add('open'); }
function closeModal() { $('prodModal').classList.remove('open'); }
$('addProductBtn').addEventListener('click', openCreate);
$('modalClose').addEventListener('click', closeModal);
$('prodModal').addEventListener('click', e => { if (e.target.id === 'prodModal') closeModal(); });

$('saveProduct').addEventListener('click', async () => {
  const id = $('fId').value;
  const type = $('fType').value;
  const body = {
    type, name: $('fName').value.trim(), price: Number($('fPrice').value) || 0,
    sort: Number($('fSort').value) || 0, active: $('fActive').value === '1', attrs: {}
  };
  if (!body.name) { $('modalErr').textContent = 'სახელი სავალდებულოა'; $('modalErr').style.display = 'block'; return; }
  if (type === 'plant') { body.shape = $('fShapePlant').value; body.attrs = { h: $('fH').value.trim(), light: $('fLight').value.trim(), water: $('fWater').value.trim() }; }
  else if (type === 'pot') { body.shape = $('fPotShape').value; body.color = $('fColor').value; body.attrs = { size: $('fPotSize').value.trim() }; }
  else { body.shape = $('fShapePkg').value; }
  body.stock = $('fStock').value === '' ? null : Number($('fStock').value);
  body.attrs = Object.assign({}, body.attrs, { quiz: readQuiz(type) });
  if (imgState.data) body.image = imgState.data;
  else if (imgState.remove) body.removeImage = true;
  const btn = $('saveProduct'); btn.disabled = true;
  try {
    if (id) await api('/api/admin/products/' + id, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) });
    closeModal(); toast('შენახულია'); loadProducts();
  } catch (e) { $('modalErr').textContent = e.message; $('modalErr').style.display = 'block'; }
  finally { btn.disabled = false; }
});

/* ---------- orders ---------- */
async function loadOrders() {
  const rows = await api('/api/admin/orders');
  if (!rows.length) { $('orderList').innerHTML = '<p class="muted-note">ჯერ შეკვეთები არ არის.</p>'; return; }
  $('orderList').innerHTML = `<table>
    <thead><tr>
      <th>#</th><th>თარიღი</th><th>კლიენტი</th><th>კონტაქტი</th><th>ნივთები</th><th>ჯამი</th><th>სტატუსი</th>
    </tr></thead>
    <tbody>${rows.map(o => `
      <tr>
        <td>${o.id}</td>
        <td>${o.created_at}</td>
        <td><b>${o.customer_name}</b><br><span class="muted-note">${o.address || ''}</span></td>
        <td>${o.phone || '—'}<br><span class="muted-note">${o.email || ''}</span></td>
        <td class="it-line">${o.items.map(i => `${i.label} ×${i.qty}`).join('\n')}</td>
        <td><b>${GEL(o.total)}</b>${o.discount ? `<br><span class="muted-note">−${GEL(o.discount)} · ${esc(o.coupon || '')}</span>` : ''}</td>
        <td>
          <select class="status-sel" data-id="${o.id}">
            ${['new', 'მუშავდება', 'გაგზავნილი', 'დასრულდა'].map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </td>
      </tr>`).join('')}</tbody></table>`;
  document.querySelectorAll('.status-sel').forEach(sel => sel.addEventListener('change', async () => {
    await api('/api/admin/orders/' + sel.dataset.id + '/status', { method: 'PUT', body: JSON.stringify({ status: sel.value }) });
    toast('სტატუსი განახლდა');
  }));
}
$('refreshOrders').addEventListener('click', loadOrders);
$('exportBtn').addEventListener('click', () => { window.location = '/api/admin/orders/export.xlsx'; });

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
  loadGameResults(); loadGameCoupons(); loadCatch();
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
document.querySelector('.tab[data-tab="game"]').addEventListener('click', loadGame);

/* ---------- თამაში „დაიჭირე ყვავილები!“ ---------- */
async function loadCatch() {
  try {
    const [cfg, st] = await Promise.all([api('/api/admin/catch/config'), api('/api/admin/catch/stats')]);
    $('cgStats').innerHTML = [
      ['თამაში დღეს', st.runsToday], ['მოთამაშე დღეს', st.playersToday], ['საშუალო ქულა დღეს', st.avgScore],
      ['საუკეთესო დღეს', st.bestToday], ['რეკორდი', st.bestAll], ['შემოწმებაზე', st.review], ['გაცემული კუპონი', st.coupons]
    ].map(([k, v]) => `<div class="gm-stat"><span>${k}</span><b>${v}</b></div>`).join('');
    const f = $('cgForm');
    f.enabled.checked = cfg.enabled; f.seconds.value = cfg.seconds;
    const tiers = cfg.tiers.slice(); while (tiers.length < 3) tiers.push({ score: 0, percent: 0 });
    $('cgTiers').innerHTML = tiers.map((t, i) => `<div class="gm-lv cg-tier"><b>${i + 1}</b>
      <input type="number" name="t${i}.score" value="${t.score}" min="0"><input type="number" name="t${i}.percent" value="${t.percent}" min="0" max="90"></div>`).join('');
    f.couponHours.value = cfg.couponHours; f.minOrder.value = cfg.minOrder; f.maxDiscount.value = cfg.maxDiscount;
  } catch (e) { if (e.message !== 'auth') toast(e.message); }
  loadCatchResults();
  loadPipes();
}
$('cgSave').addEventListener('click', async () => {
  const f = $('cgForm'), v = n => f[n].value;
  const tiers = [...$('cgTiers').querySelectorAll('.cg-tier')].map((_, i) => ({ score: +v(`t${i}.score`), percent: +v(`t${i}.percent`) })).filter(t => t.score > 0);
  const body = { enabled: f.enabled.checked, seconds: +v('seconds'), tiers, couponHours: +v('couponHours'), minOrder: +v('minOrder'), maxDiscount: +v('maxDiscount') };
  try { await api('/api/admin/catch/config', { method: 'PUT', body: JSON.stringify(body) }); toast('შენახულია'); loadCatch(); }
  catch (e) { toast(e.message); }
});
$('cgFilter').addEventListener('change', loadCatchResults);
async function loadCatchResults() {
  const d = await api('/api/admin/catch/results' + ($('cgFilter').value === 'review' ? '?filter=review' : ''));
  $('cgResults').innerHTML = d.rows.length ? `<div class="gm-wrap"><table class="gm-table"><thead><tr><th>მოთამაშე</th><th>ქულა</th><th>დაჭერილი</th><th>ეკალი</th><th>სტატუსი</th><th></th></tr></thead><tbody>${
    d.rows.map(r => `<tr class="${r.status}"><td>${esc(r.name)}<br><span class="muted-note">${esc(r.created_at.slice(0, 16).replace('T', ' '))}</span></td>
      <td><b>${r.score}</b></td><td>${r.caught}/${r.total}</td><td>${r.thorns}</td>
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
