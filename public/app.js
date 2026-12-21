/* სუკულა — მაღაზიის ლოგიკა (პროდუქტები: /api/products, შეკვეთა: /api/orders) */
const GEL = n => '₾' + n;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let DATA = { plant: [], pot: [], pkg: [], extra: [] };
let SOLD = { plant: [], pot: [], pkg: [], extra: [] };   // მარაგში არაა, მაგრამ ჩანს (მკრთლად)
const state = { plant: null, pot: null, pkg: null, extras: [], note: '' };
let lang = 'ka';
let cart = [];

try { cart = JSON.parse(localStorage.getItem('sukula_cart') || '[]'); } catch (e) { cart = []; }
// ძველი ფორმატის კალათა (შეფუთვის გარეშე) აღარ გამოდგება
cart = cart.filter(c => c && c.plantId && c.potId && c.pkgId);
const save = () => { try { localStorage.setItem('sukula_cart', JSON.stringify(cart)); } catch (e) {} };

/* ---------- ტექსტები ---------- */
const T = {
  ka: {
    plant: 'მცენარე და ყვავილი', pot: 'ქოთანი და ვაზა', pkg: 'შეფუთვა', free: 'უფასო',
    addCart: 'კალათაში', addCartM: 'გააქანე', added: 'დაემატა კალათაში · ',
    cartTitle: 'კალათა', orderTitle: 'შეკვეთა',
    checkout: 'შეკვეთის გაფორმება', confirm: 'დადასტურება', backCart: '← კალათა',
    total: 'ჯამი', payable: 'გადასახდელი',
    emptyTitle: 'კალათა ცარიელია', emptySub: 'ააწყვე შენი პირველი სუკულენტი.',
    nameLabel: 'სახელი *', phoneLbl: 'ტელეფონი *', phoneReq: 'მიუთითე ტელეფონის ნომერი — კურიერი დაგიკავშირდება', emailLbl: 'იმეილი', addrLbl: 'მისამართი',
    namePh: 'მარიამ გელაშვილი', emailPh: 'mariam@example.com', addrPh: 'თბილისი, ქუჩა 45',
    sending: 'იგზავნება…', nameReq: 'გთხოვ, შეავსე სახელი', sendFail: 'ვერ გაიგზავნა',
    thanks: 'მადლობა!', orderNo: 'შეკვეთა ', received: 'მიღებულია. დაგიკავშირდებით მალე. ჯამი: ',
    keepOn: 'გააგრძელე', noProducts: 'პროდუქტები არ არის. დაამატე ადმინ-პანელში.',
    loadFail: 'პროდუქტები ვერ ჩაიტვირთა',
    delivery: '↳ <b>უფასო მიწოდება</b>&nbsp;₾80-დან', contact: 'კონტაქტი',
    plantS: 'შეარჩიე', potS: 'ჩაასახლე', pkgS: 'გაპრანჭე', extraS: 'დამატებები', navCat: 'კატალოგი', spin: 'დატრიალე', game: 'იღბალი', gameSlot: '🎰 იღბლის სლოტი', gameQuiz: '🌸 რომელი ყვავილია შესაფერისი?', gameQuizShort: 'რომელი ყვავილია შესაფერისი?', gameSoon: 'მალე', gameMemory: 'იპოვე წყვილები', gameCatch: 'დაიჭირე ფასდაკლება', gamePipes: 'გადაარჩინე ყვავილი', livePrev: 'ცოცხალი პრევიუ', soldOut: 'მარაგში არაა', navAbout: 'ჩვენ შესახებ', navHome: 'მთავარი', navContact: 'კონტაქტი', navDisc: 'აქციები', navOffers: 'შეთავაზებები', feedback: 'უკუკავშირი',
    sumLabel: 'ჯამი', mH_lbl: 'სიმაღლე', mL_lbl: 'განათება', mW_lbl: 'მორწყვა', livePrev: 'ცოცხალი პრევიუ'
  },
  en: {
    plant: 'Plants & Flowers', pot: 'Pots & Vases', pkg: 'Packaging', free: 'Free',
    addCart: 'Add to cart', addCartM: 'Add to cart', added: 'Added to cart · ',
    cartTitle: 'Cart', orderTitle: 'Order',
    checkout: 'Place Order', confirm: 'Confirm', backCart: '← Cart',
    total: 'Total', payable: 'Total',
    emptyTitle: 'Your cart is empty', emptySub: 'Build your first succulent.',
    nameLabel: 'Name *', phoneLbl: 'Phone *', phoneReq: 'Enter your phone number — the courier will call you', emailLbl: 'Email', addrLbl: 'Address',
    namePh: 'Mary Smith', emailPh: 'mary@example.com', addrPh: 'Tbilisi, Street 45',
    sending: 'Sending…', nameReq: 'Please enter your name', sendFail: 'Could not send',
    thanks: 'Thank you!', orderNo: 'Order ', received: "Received. We'll contact you soon. Total: ",
    keepOn: 'Continue', noProducts: 'No products yet. Add them in the admin panel.',
    loadFail: 'Could not load products',
    delivery: '↳ <b>Free delivery</b>&nbsp;from ₾80', contact: 'Contact',
    plantS: 'Flowers', potS: 'Pot', pkgS: 'Wrap', extraS: 'Add-ons', navCat: 'Catalog', spin: 'Spin', game: 'Luck', gameSlot: '🎰 Lucky slot', gameQuiz: '🌸 Which flower suits best?', gameQuizShort: 'Which flower suits best?', gameSoon: 'Soon', gameMemory: 'Find the pairs', gameCatch: 'Catch the discount', gamePipes: 'Save the flower', livePrev: 'Live preview', soldOut: 'Out of stock', navAbout: 'About us', navHome: 'Home', navContact: 'Contact', navDisc: 'Sale', navOffers: 'Offers', feedback: 'Feedback',
    sumLabel: 'Total', mH_lbl: 'Height', mL_lbl: 'Light', mW_lbl: 'Water', livePrev: 'Live Preview'
  }
};

/* ინგლისური სახელები/მახასიათებლები. ადმინში დამატებულ პროდუქტს
   თუ თარგმანი არ აქვს, ქართული სახელი გამოჩნდება. */
const EN_NAMES = {
  'ექევერია': 'Echeveria', 'კაქტუსი': 'Cactus', 'ალოე': 'Aloe', 'ზებრა': 'Zebra',
  'მარგალიტის ძაფი': 'String of Pearls',
  'ტერაკოტა': 'Terracotta', 'თეთრი კერამიკა': 'White Ceramic', 'შავი მატი': 'Matte Black', 'ბეტონი': 'Concrete',
  'უბრალო': 'Plain', 'ქრაფტ შეფუთვა': 'Kraft Wrap', 'სასაჩუქრე ყუთი': 'Gift Box',
  'პიონები': 'Peonies', 'რანუნკულუსი': 'Ranunculus', 'მინდვრის მიქსი': 'Wildflower Mix',
  'კერამიკული ვაზა': 'Ceramic Vase', 'ქრაფტ ვაზა': 'Kraft Vase'
};
const EN_ATTRS = {
  'მკვეთრი': 'Direct', 'ნათელი': 'Bright', 'ნაწ. ჩრდილი': 'Part shade',
  'იშვიათი': 'Rare', 'ძ. იშვიათი': 'Very rare', 'ზომიერი': 'Moderate', 'ყოველდღე': 'Daily'
};
const pName = p => !p ? '' : (lang === 'en' ? (p.attrs?.nameEn || EN_NAMES[p.name] || p.name) : p.name);
const attrTxt = v => {
  if (!v) return '—';
  if (lang !== 'en') return v;
  return EN_ATTRS[v] || String(v).replace('სმ', 'cm');
};

const byId = (t, id) => DATA[t].find(p => p.id === id);

/* ---------- ჩატვირთვა ---------- */
async function init() {
  try {
    const res = await fetch('/api/products');
    if (!res.ok) throw new Error();
    DATA = await res.json();
    SOLD = Object.assign({ plant: [], pot: [], pkg: [], extra: [] }, DATA.soldout || {}); delete DATA.soldout;
    DATA.extra = DATA.extra || [];
  } catch (e) {
    toast(T[lang].loadFail);
  }
  state.plant = null; state.pot = null;
  state.pkg = DATA.pkg[0]?.id ?? null;   // უბრალო შეფუთვა (უფასო)
  buildOpts();
  syncSel();
  renderPreview(false);
  renderCart();
  bumpCnt();
}

// ფოტო თუ აქვს — ფოტო, თუ არა — ნახატი
const imgTag = p => `<img src="${esc(p.image)}" alt="${esc(pName(p))}" loading="lazy">`;
const thumb = (type, p) => p.image ? imgTag(p)
  : type === 'plant' ? FesviSVG.plantThumb(p) : type === 'pot' ? FesviSVG.potThumb(p) : FesviSVG.pkgThumb(p);

// ფასი ფასდაკლებით: ძველი გადახაზული, ახალი გამოკვეთილი
const priceHTML = p => p.oldPrice ? `<s class="old">${GEL(p.oldPrice)}</s> <b class="new">${GEL(p.price)}</b>` : (p.price ? GEL(p.price) : T[lang].free);
const TYPES = ['plant', 'pot', 'pkg'];
const reelOf = type => $(type + 'Car');

/* უწყვეტი სლოტი: სია რამდენჯერმე მეორდება, ჩვენ ყოველთვის შუა ასლთან ვრჩებით
   და კიდესთან მიახლოებისას უხილავად ვხტებით ერთი სრული ასლით. */
const COPIES = 7, MID = 3;

function buildOpts() {
  TYPES.forEach(type => {
    const one = DATA[type].map(p => `
      <button class="opt" data-type="${type}" data-id="${p.id}">
        <div class="opt-thumb">${thumb(type, p)}</div>
        <div class="opt-txt">
          <div class="opt-name">${esc(pName(p))}</div>
          <div class="opt-price">${priceHTML(p)}</div>
        </div>
        <div class="check-mark">✓</div>${p.discount > 0 ? `<span class="disc-tag">−${p.discount}%</span>` : ''}
      </button>`).join('');
    const reel = reelOf(type);
    reel.innerHTML = Array.from({ length: COPIES }, (_, c) => one.replace(/class="opt"/g, `class="opt" data-copy="${c}"`)).join('');
  });
  // ბარათზე დაჭერა → ცენტრში გადადის და აირჩევა
  document.querySelectorAll('.reel .opt').forEach(el => el.addEventListener('click', () => {
    if (el.classList.contains('nofit')) { noFitMsg(el.dataset.type, Number(el.dataset.id)); return; }
    centerItem(el, true);
    select(el.dataset.type, Number(el.dataset.id));
    Sfx.tap();
  }));
  buildGrids();
  buildExtras();
  requestAnimationFrame(sizeReels);
}

/* ---------- ჩანართები: მცენარე / ქოთანი / შეფუთვა / თამაში ---------- */
const gridOf = type => $(type + 'Grid');
function buildGrids() {
  TYPES.forEach(type => {
    gridOf(type).innerHTML = DATA[type].map(p => `
      <button class="opt gcard" data-type="${type}" data-id="${p.id}">
        <div class="opt-thumb">${thumb(type, p)}</div>
        <div class="opt-txt">
          <div class="opt-name">${esc(pName(p))}</div>
          <div class="opt-price">${priceHTML(p)}</div>
        </div>
        <div class="check-mark">✓</div>${p.discount > 0 ? `<span class="disc-tag">−${p.discount}%</span>` : ''}
      </button>`).join('') + (SOLD[type] || []).map(p => `
      <div class="opt gcard soldout" aria-disabled="true" title="${esc(T[lang].soldOut)}">
        <div class="opt-thumb">${thumb(type, p)}</div>
        <div class="opt-txt">
          <div class="opt-name">${esc(pName(p))}</div>
          <div class="opt-price">${esc(T[lang].soldOut)}</div>
        </div>
      </div>`).join('');
    gridOf(type).querySelectorAll('.gcard:not(.soldout)').forEach(el => el.addEventListener('click', () => {
      Sfx.tap();
      select(type, Number(el.dataset.id));
      centerSelected(type); markCenter(reelOf(type));
    }));
  });
  syncGrids();
}
/* ---------- დამატებები: რამდენიმეს არჩევა შეიძლება ---------- */
function buildExtras() {
  const g = $('extraGrid'); if (!g) return;
  g.innerHTML = (DATA.extra || []).map(p => `
    <button class="opt gcard xcard" data-xid="${p.id}" type="button">
      <div class="opt-thumb">${p.image ? imgTag(p) : FesviSVG.extraThumb(p)}</div>
      <div class="opt-txt"><div class="opt-name">${esc(pName(p))}</div><div class="opt-price">+ ${priceHTML(p)}</div></div>
      <div class="check-mark">✓</div>${p.discount > 0 ? `<span class="disc-tag">−${p.discount}%</span>` : ''}
    </button>`).join('') || `<p class="muted-x">${lang === 'en' ? 'No add-ons yet' : 'დამატებები ჯერ არ არის'}</p>`;
  g.querySelectorAll('[data-xid]').forEach(el => el.addEventListener('click', () => {
    const id = Number(el.dataset.xid), i = state.extras.indexOf(id);
    if (i >= 0) state.extras.splice(i, 1); else state.extras.push(id);
    Sfx.tap(); syncExtras(); renderPreview(false);
  }));
  syncExtras();
}
function syncExtras() {
  document.querySelectorAll('[data-xid]').forEach(el => el.classList.toggle('sel', state.extras.includes(Number(el.dataset.xid))));
  const n = state.extras.length, b = document.querySelector('.tab[data-tab="extra"] .tcount');
  if (b) { b.textContent = n; b.hidden = !n; }
}
function syncGrids() {
  document.querySelectorAll('.gcard').forEach(el =>
    el.classList.toggle('sel', state[el.dataset.type] === Number(el.dataset.id)));
  document.querySelectorAll('.opt[data-type="pot"], .opt[data-type="pkg"]').forEach(el => {
    const t = el.dataset.type, bad = !el.classList.contains('soldout') && !fitsSel(t, byId(t, Number(el.dataset.id)));
    el.classList.toggle('nofit', bad);
    let tag = el.querySelector('.nofit-tag');
    if (bad && !tag) { tag = document.createElement('span'); tag.className = 'nofit-tag'; el.appendChild(tag); }
    if (tag) { tag.textContent = NOFIT[lang] || NOFIT.ka; tag.hidden = !bad; }
  });
}
function showTab(name) {
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.tab === name;
    t.classList.toggle('on', on); t.setAttribute('aria-selected', on);
  });
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.dataset.panel === name));
  const pk = document.querySelector('.picker'); if (pk) pk.dataset.tab = name;
  if (name === 'game') requestAnimationFrame(sizeReels);
  try { localStorage.setItem('sukula_tab', name); } catch (e) {}
}
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
try { const t = localStorage.getItem('sukula_tab'); showTab(t && document.querySelector(`.tab[data-tab="${t}"]`) ? t : (innerWidth >= 1024 ? 'plant' : 'pot')); } catch (e) { showTab(innerWidth >= 1024 ? 'plant' : 'pot'); }

// სვეტის სიმაღლე ტელეფონზე ეკრანს ერგება: შუა ბარათი ზუსტად ცენტრში რომ მოხვდეს
function sizeReels() {
  TYPES.forEach(t => {
    const reel = reelOf(t), it = reel.querySelector('.opt');
    if (!it || !reel.clientHeight) return;
    const pad = Math.max(0, (reel.clientHeight - it.offsetHeight) / 2);
    reel.style.paddingTop = reel.style.paddingBottom = pad + 'px';
    centerSelected(t); markCenter(reel);
  });
  placeBand();
  if (window.sizeWheel) window.sizeWheel();
}
let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(sizeReels, 150); });

/* თავსებადობა: ქოთანი/შეფუთვა, რომელშიც არჩეული მცენარე ვერ ჩაეტევა, მკრთალდება და ვერ აირჩევა */
const fitsSel = (type, p) => type === 'plant' || !window.Compat || Compat.fits(byId('plant', state.plant), p);
const NOFIT = { ka: 'ვერ ჩაეტევა', en: "Doesn't fit" };
function noFitMsg(type, id) {
  const pl = byId('plant', state.plant), x = byId(type, id);
  toast(lang === 'en' ? `${pName(pl)} doesn't fit in ${pName(x)} — pick another` : `${pName(pl)} ვერ ჩაეტევა: ${pName(x)} — სხვა აირჩიე`);
}
// მცენარის შეცვლისას შეუთავსებელი ქოთანი იხსნება, შეფუთვა კი პირველ თავსებადზე გადადის
function fixCompat() {
  let moved = false;
  if (state.pot != null && !fitsSel('pot', byId('pot', state.pot))) { state.pot = null; moved = true; centerSelected('pot'); }
  if (state.pkg != null && !fitsSel('pkg', byId('pkg', state.pkg))) {
    const ok = DATA.pkg.find(p => fitsSel('pkg', p)); state.pkg = ok ? ok.id : null; moved = true; centerSelected('pkg');
  }
  return moved;
}
function select(type, id) {
  if (state[type] === id) return;
  if (!fitsSel(type, byId(type, id))) { noFitMsg(type, id); syncSel(); return; }
  state[type] = id;
  const moved = type === 'plant' && fixCompat();
  syncGrids();
  renderPreview(true);
  syncSel();
  cheer(pName(byId(type, id)));
  if (moved && state.pot == null) setTimeout(() => toast(lang === 'en' ? 'That pot is too small for this plant — pick another' : 'ეს მცენარე წინა ქოთანში ვერ ჩაეტევა — სხვა აირჩიე'), 600);
}

/* ---------- არჩევის შეტყობინება: დასახელება + შემთხვევითი ფრაზა ---------- */
const CHEERS = {
  ka: [
    'ცუდი არაა!', 'მშვენიერი არჩევანია!', 'გემოვნება გაქვს 👌', 'აი, ეს მომწონს!', 'ზუსტად შენი სტილია',
    'ბრავო, თვალი გჭრის!', 'ძალიან ლამაზი იქნება', 'ჩინებულია!', 'ეს უკვე ხელოვნებაა 🎨', 'სწორი გადაწყვეტილება',
    'იდეალური კომბინაციისკენ მიდიხარ', 'ოჰო, კარგი ნაბიჯია!', 'ესეც ფავორიტია', 'დახვეწილი არჩევანია ✨',
    'მწვანე თითები გაქვს 🌱', 'კარგად დაფიქრდი, ჩანს', 'ვიღაცას ნამდვილად გაახარებ 😉', 'ვიღაც დღეს გაიღიმებს 😊',
    'ასეთი საჩუქრის მერე პაემანი გარანტირებულია 😉', 'ეს გული მოიგებს 💜', 'რომანტიკოსი ჩანხარ 😏',
    'ვინც მიიღებს, შენზე იფიქრებს 😉', 'ეს ნამდვილად შთაბეჭდილებას მოახდენს 😎', 'ფლირტის დონე: ექსპერტი 😉',
    'თვალს ვერ მოაშორებენ 😍', 'ესეც შენსავით მომხიბვლელია 😉'
  ],
  en: [
    'Not bad!', 'Lovely choice!', 'You have taste 👌', 'Now that I like!', 'So your style',
    'Great eye!', 'This will look beautiful', 'Excellent!', 'Pure art 🎨', 'Good call',
    'Heading for the perfect combo', 'Ooh, nice move!', 'A favourite of ours', 'Refined choice ✨',
    'Green fingers 🌱', 'Someone is going to be very happy 😉', 'Someone will smile today 😊',
    'A second date is guaranteed 😉', 'This one wins hearts 💜', 'You romantic, you 😏',
    'They will think of you every time 😉', 'This will impress 😎', 'Flirting level: expert 😉',
    'They won\'t take their eyes off it 😍', 'Charming, just like you 😉'
  ]
};
let lastCheer = -1, cheerT;
function cheer(name) {
  const list = CHEERS[lang] || CHEERS.ka;
  let i;
  do { i = Math.floor(Math.random() * list.length); } while (i === lastCheer && list.length > 1);
  lastCheer = i;
  const el = $('cheer');
  el.innerHTML = `<b>${esc(name)}</b><span>${esc(list[i])}</span>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(cheerT); cheerT = setTimeout(() => el.classList.remove('show'), 4600);
}

// ერთი ასლის სიმაღლე (პიქსელებში)
function setSize(reel) {
  const n = DATA[reel.dataset.type].length, items = reel.children;
  return n && items.length > n ? items[n].offsetTop - items[0].offsetTop : 0;
}
function topFor(reel, el) { return el.offsetTop - (reel.clientHeight - el.offsetHeight) / 2; }
function centerItem(el, smooth) {
  const reel = el.parentElement;
  reel.scrollTo({ top: topFor(reel, el), behavior: smooth ? 'smooth' : 'auto' });
}
function centerSelected(type) {
  const reel = reelOf(type);
  // არჩეული თუ არ არის, შუა ასლზე ვდგავართ, რომ კითხვის ნიშნის ზემოთ და ქვემოთაც ბარათები ჩანდეს
  const el = reel.querySelector(`.opt[data-copy="${MID}"][data-id="${state[type]}"]`)
          || reel.querySelector(`.opt[data-copy="${MID}"]`);
  if (el) centerItem(el, false);
}
// შუა ასლის ფარგლებში დაბრუნება (ვიზუალურად იგივე ადგილი)
function normalize(reel) {
  const S = setSize(reel); if (!S) return;
  const base = topFor(reel, reel.children[0]) + S * MID;
  let k = Math.round((reel.scrollTop - base) / S);
  if (k !== 0) reel.scrollTop -= k * S;
}

// ყოველი ბარათის ცენტრზე გავლისას — მექანიზმის ერთი „კბილი"
function tickIfMoved(reel, voice, soft) {
  const a = reel.children[0], b = reel.children[1];
  if (!a || !b) return;
  const pos = Math.round(reel.scrollTop / (b.offsetTop - a.offsetTop));
  if (reel._pos !== undefined && pos !== reel._pos) Sfx.tick(voice, soft);
  reel._pos = pos;
}
function nearestCenter(reel) {
  const mid = reel.scrollTop + reel.clientHeight / 2;
  let best = null, dist = Infinity;
  for (const el of reel.children) {
    const d = Math.abs(el.offsetTop + el.offsetHeight / 2 - mid);
    if (d < dist) { dist = d; best = el; }
  }
  return best;
}
// შუაში მყოფი ბარათი ცოცხლად გამოიყოფა
/* იღბლის პანელის დიზაინი ადმინიდან: 'drum' — ბარაბანი, 'classic' — ძველი */
// 'random' — ყოველ შესვლაზე (გვერდის ჩატვირთვაზე) ერთ-ერთი თანამედროვე დიზაინი შემთხვევით
const LUCK_RANDOM = ['drum', 'candy'];
let luckPick = null;
window.applyLuckStyle = function (style) {
  const slots = $('slots'); if (!slots) return;
  if (style === 'random') style = luckPick || (luckPick = LUCK_RANDOM[Math.floor(Math.random() * LUCK_RANDOM.length)]);
  const drum = style !== 'classic', candy = style === 'candy';
  if (slots.classList.contains('drum2') === drum && slots.classList.contains('candy') === candy) return;
  slots.classList.toggle('drum2', drum);
  slots.classList.toggle('candy', candy);
  if (!drum) for (const r of slots.querySelectorAll('.reel')) for (const el of r.children) { el.style.removeProperty('--cv-t'); el.style.removeProperty('--cv-o'); el._cv = 0; }
  requestAnimationFrame(() => { try { sizeReels(); } catch (e) {} });
};
/* ფერადი ბორბლები: ბარათები ზუსტად იმ მოდელით ეწყობა, რითაც ბორბლის ფორმაა დახატული (candy_svg.py).
   ერთი თვალი შუაში, D = 5.5R; კიდის ბორბლები ოდნავ შემობრუნებულია. ყოველ ბარათს ვითვლით, ბორბლის ზედაპირზე
   სად ხვდება მისი ზედა და ქვედა კიდე და იმ სიმაღლეზე რა სიგანისაა ზედაპირი — ბარათი ზუსტად ამ ზოლში ჯდება */
// ბორბლების სურათის გეომეტრია (სურათის პიქსელებში): სვეტის ჭრილი x0..x0+w, y 284..868; საბურავის წინა მხარის კიდეები
// L(v)=L0+kL·f, R(v)=R0+kR·f, სადაც f=1-√(1-v²), v = (y-575)/287 — გაზომილია სურათზე (კიდე ზემოთ/ქვემოთ შუისკენ ინაცვლებს).
const WHEELS = { 1: { x0: 96, w: 235, L0: 105, kL: 45, R0: 290, kR: 18 }, 2: { x0: 331, w: 202, L0: 340, kL: 15, R0: 520, kR: -13 }, 3: { x0: 533, w: 235, L0: 577, kL: -24, R0: 757, kR: -46 } };
const WY0 = 284, WH = 584, WYC = 575, WR = 287;
function curveWheel(reel, H) {
  const col = reel.closest('.reel-col'); if (!col) return;
  const idx = [...col.parentElement.querySelectorAll('.reel-col')].indexOf(col) + 1, g = WHEELS[idx]; if (!g) return;
  const sx = col.clientWidth / g.w, sy = col.clientHeight / WH;
  const edges = yc => { let v = ((yc / sy + WY0) - WYC) / WR; v = Math.max(-1, Math.min(1, v)); const f = 1 - Math.sqrt(1 - v * v); return [(g.L0 + g.kL * f - g.x0) * sx, (g.R0 + g.kR * f - g.x0) * sx]; };
  const [FL0, FR0] = edges((WYC - WY0) * sy);
  // ვერტიკალი: ბარათი ცილინდრზეა დამაგრებული (კუთხე = რკალი / რადიუსი), რადიუსი = საბურავის ნახევარსიმაღლე
  const Rv = WR * sy, mid = reel.offsetTop + H / 2, yMid = (WYC - WY0) * sy;
  const TM = Math.PI / 2 - 0.08;
  for (const el of reel.children) {
    const h = el.offsetHeight, s = reel.offsetTop + el.offsetTop - reel.scrollTop + h / 2 - mid;
    if (Math.abs(s) > H * 1.6) { if (el._cv) { el.style.removeProperty('--cv-t'); el.style.removeProperty('--cv-o'); el._cv = 0; } continue; }
    const tc = s / Rv;
    if (Math.abs(tc) > TM) { el.style.setProperty('--cv-o', '0'); el._cv = 1; continue; }
    const cl = v => Math.max(-TM, Math.min(TM, v));
    const y1 = Rv * Math.sin(cl((s - h / 2) / Rv)), y2 = Rv * Math.sin(cl((s + h / 2) / Rv));
    const scy = Math.max(0.02, (y2 - y1) / h), ny = (y1 + y2) / 2;            // ახალი ცენტრი (შუასთან მიმართებით)
    const [a1, b1] = edges(yMid + y1), [a2, b2] = edges(yMid + y2), [ac, bc] = edges(yMid + ny);
    const cx = reel.offsetLeft + el.offsetLeft + el.offsetWidth / 2;
    const rel = (cx - FL0) / (FR0 - FL0);
    const ncx = ac + rel * (bc - ac), scx = (bc - ac) / (FR0 - FL0);
    const top = a1 + rel * (b1 - a1), bot = a2 + rel * (b2 - a2);              // ზედა/ქვედა კიდის ცენტრები → დახრა
    const sk = Math.atan2(bot - top, Math.max(1, y2 - y1)) * 180 / Math.PI;
    el.style.setProperty('--cv-t', `translate(${(ncx - cx).toFixed(1)}px,${(ny - s).toFixed(1)}px) skewX(${sk.toFixed(2)}deg) scale(${scx.toFixed(3)},${scy.toFixed(3)})`);
    const q = Math.abs(tc) / TM;
    el.style.setProperty('--cv-o', (1 - Math.pow(q, 5) * .6).toFixed(3));
    el._cv = 1;
  }
}
/* ბარაბანი: ბარათები ოდნავ ცილინდრზე იხრება — შუა სწორად, ზემოთ/ქვემოთ უკან იწევს და პატარავდება */
function curveReel(reel) {
  if (!$('slots').classList.contains('drum2')) return;
  const H = reel.clientHeight; if (!H) return;
  // ბარათები ცილინდრის ზედაპირზეა „დამაგრებული“: კუთხე = რკალი / რადიუსი.
  // ზემოთ/ქვემოთ უკან იხრება (rotateX), სიღრმეში მიდის (translateZ), იბრტყელება და ბნელდება
  if ($('slots').classList.contains('candy')) return curveWheel(reel, H);
  const R = H * 0.6, mid = reel.scrollTop + H / 2, LIM = 1.35;
  reel.style.setProperty('--drum-p', Math.round(H * 1.7) + 'px');
  for (const el of reel.children) {
    const y = el.offsetTop + el.offsetHeight / 2 - mid;
    if (Math.abs(y) > H * 1.2) { if (el._cv) { el.style.removeProperty('--cv-t'); el.style.removeProperty('--cv-o'); el.style.removeProperty('--cv-b'); el._cv = 0; } continue; }
    const a = y / R, c = Math.max(-LIM, Math.min(LIM, a)), k = Math.abs(c) / LIM;
    const ty = R * Math.sin(c) - y, tz = R * (Math.cos(c) - 1);
    el.style.setProperty('--cv-t', `translate3d(0,${ty.toFixed(1)}px,${tz.toFixed(1)}px) rotateX(${(-c * 57.3).toFixed(2)}deg)`);
    el.style.setProperty('--cv-o', (Math.abs(a) > LIM ? 0 : 1 - Math.pow(k, 2.5) * .7).toFixed(3));
    el.style.setProperty('--cv-b', (1 - k * .55).toFixed(3));
    el._cv = 1;
  }
}
/* შუა ზოლი: თხელი ფერადი ჩარჩო, რომელიც სამ არჩეულ ბარათს აერთებს; ისრები — მის სიმაღლეზე */
function placeBand() {
  const slots = $('slots'), reel = reelOf('plant'), it = reel && reel.querySelector('.opt');
  if (!slots.classList.contains('drum2') || !it || !reel.clientHeight) return;
  const sr = slots.getBoundingClientRect(), rr = reel.getBoundingClientRect();
  const cols = slots.querySelectorAll('.reel-col'), c1 = cols[0].getBoundingClientRect(), c3 = cols[2].getBoundingClientRect();
  const i1 = it.getBoundingClientRect(), i3 = reelOf('pkg').querySelector('.opt').getBoundingClientRect();
  const h = it.offsetHeight, top = rr.top - sr.top + rr.height / 2 - h / 2;
  const S = (k, v) => slots.style.setProperty(k, Math.round(v) + 'px');
  S('--band-top', top); S('--band-h', h); S('--band-l', i1.left - sr.left); S('--band-r', sr.right - i3.right);
  S('--ptr-l', c1.left - sr.left); S('--ptr-r', sr.right - c3.right);
  const c2 = cols[1].getBoundingClientRect();
  S('--reel-top', c1.top - sr.top); S('--reel-bot', sr.bottom - c1.bottom);
  S('--gap1', (c1.right + c2.left) / 2 - sr.left); S('--gap2', (c2.right + c3.left) / 2 - sr.left);
}
function markCenter(reel) {
  // ჯერ არაფერია არჩეული → სვეტი „იდუმალია": არცერთი ბარათი არ გამოიყოფა
  const t = reel.dataset.type;
  const idle = !reel.dataset.spinning && (state[t] == null || (t === 'pkg' && state.plant == null));
  reel.parentElement.classList.toggle('idle', idle);
  $('slots').classList.toggle('all-idle', TYPES.every(t => state[t] == null || (t === 'pkg' && state.plant == null)));
  const c = idle ? null : nearestCenter(reel);
  for (const el of reel.children) el.classList.toggle('sel', el === c);
  curveReel(reel);
}
function syncSel() { TYPES.forEach(t => markCenter(reelOf(t))); }

TYPES.forEach(type => {
  const reel = reelOf(type);
  let t, raf, userT;
  // არჩევა მხოლოდ სტუმრის მიერ დატრიალებისას (ჩატვირთვისას/ზომის შეცვლისას თავისით არ აირჩევა)
  const touched = () => { reel._user = true; clearTimeout(userT); userT = setTimeout(() => { reel._user = false; }, 1500); };
  ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(ev => reel.addEventListener(ev, touched, { passive: true }));
  reel.addEventListener('scroll', () => {
    if (reel._user) touched();
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; markCenter(reel); if (reel._user || reel.dataset.spinning) tickIfMoved(reel, TYPES.indexOf(type), !reel.dataset.spinning); else reel._pos = undefined; });
    if (reel.dataset.spinning || !reel._user) return;
    clearTimeout(t);
    t = setTimeout(() => {
      if (!reel._user) return;
      normalize(reel);
      const el = nearestCenter(reel);
      if (el) select(type, Number(el.dataset.id));
    }, 140);
  }, { passive: true });
});

/* ---------- შემთხვევითი არჩევა: სლოტივით ტრიალი ქვემოთ ---------- */
const easeOut = x => 1 - Math.pow(1 - x, 3);
// შემთხვევითი კომბინაცია: ჯერ მცენარე, მერე მხოლოდ ისეთი ქოთანი/შეფუთვა, რომელშიც ის ეტევა
function randomCombo() {
  const rnd = (a, not) => { const b = a.length > 1 ? a.filter(x => x.id !== not) : a; return b.length ? b[Math.floor(Math.random() * b.length)].id : null; };
  const plant = rnd(DATA.plant, state.plant), pl = byId('plant', plant);
  const ok = t => DATA[t].filter(p => !window.Compat || Compat.fits(pl, p));
  return { plant, pot: rnd(ok('pot'), state.pot), pkg: rnd(ok('pkg'), state.pkg) };
}
function spinReel(type, delay, id) {
  return new Promise(resolve => {
    const reel = reelOf(type), list = DATA[type];
    if (id == null) { state[type] = null; return resolve(); }
    if (list.length < 2 || id === state[type]) { state[type] = id; centerSelected(type); return resolve(); }
    normalize(reel);
    // ორი სრული ასლით ქვემოთ + არჩეულამდე
    const target = reel.querySelector(`.opt[data-copy="${MID + 2}"][data-id="${id}"]`);
    const start = reel.scrollTop, end = topFor(reel, target);
    const dur = 2300 + delay;
    reel.dataset.spinning = '1';
    reel.style.scrollSnapType = 'none';
    reel.classList.add('spinning');
    const t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - t0) / dur);
      reel.scrollTop = start + (end - start) * easeOut(k);
      reel._pos = undefined;
      if (k > .82) reel.classList.remove('spinning');
      if (k < 1) return requestAnimationFrame(step);
      reel.style.scrollSnapType = '';
      Sfx.stop(TYPES.indexOf(type));
      normalize(reel);
      markCenter(reel);
      state[type] = id;
      setTimeout(() => { delete reel.dataset.spinning; }, 200);
      resolve();
    })(t0);
  });
}
/* ---------- უკუთვლა პრევიუზე ტრიალის დროს ---------- */
const WELCOME = {
  ka: [
    ['აბა, დავიწყოთ! 🌱', 'აირჩიე ყვავილები, მერე ქოთანი — დანარჩენს ჩვენ მივხედავთ 😉'],
    ['მცენარე მარტოობას ვერ იტანს 🥺', 'აარჩიე ყვავილი და მოუძებნე საყვარელი ქოთანი 🪴'],
    ['აქ ჯერ ცარიელია… 👀', 'ქოთანი ელოდება თავის მცენარეს, ნუ ალოდინებ 💜'],
    ['მწვანე თითების დრო დადგა 🌿', 'აირჩიე ყვავილი, ქოთანი და გააჩინე სილამაზე ✨'],
    ['ვერ წყვეტ? 🤔', 'სცადე ♥ იღბალი — ბედი აგირჩევს 🎲']
  ],
  en: [
    ["Let's begin! 🌱", 'Pick flowers, then a pot — we handle the rest 😉'],
    ['Plants hate being alone 🥺', 'Choose a flower and find it a lovely pot 🪴'],
    ['Nothing here yet… 👀', 'A pot is waiting for its plant — don\'t keep it waiting 💜'],
    ['Green-finger time 🌿', 'Pick a flower and a pot and make some beauty ✨'],
    ["Can't decide? 🤔", 'Try ♥ Luck — let fate choose 🎲']
  ]
};
const NEED = {
  ka: { plant: 'შეარჩიე ყვავილები 🌸', pot: 'ახლა ქოთანი აირჩიე 🪴', pickPlant: 'აირჩიე მცენარე 🌱', pickPot: 'აირჩიე ქოთანი 🪴', title: 'შენი კომპოზიცია ✨' },
  en: { plant: 'Pick a plant first 🌱', pot: 'Now choose a pot 🪴', pickPlant: 'Pick a plant 🌱', pickPot: 'Pick a pot 🪴', title: 'Your arrangement ✨' }
};
let welcomeIdx = Math.floor(Math.random() * 5);

const TEASE = {
  ka: ['აბა, ვნახოთ რა ხელი გაქვს…', 'ბედი წყვეტს…', 'ვარჩევთ საუკეთესოს…', 'მცენარე ქოთანს ეძებს…',
       'სიყვარული ჰაერშია 💜', 'ვარსკვლავები ლაგდება ✨', 'გული მიგრძნობს, კარგი იქნება…', 'ხელი არ აგიკანკალდეს 😉',
       'ჯადოქრობა მიმდინარეობს 🪄', 'ბედნიერი ხელი გაქვს?', 'ცოტაც და…', 'იღბალი შენს მხარესაა 🍀'],
  en: ['Let\'s see how lucky you are…', 'Fate is deciding…', 'Picking the best…', 'A plant is looking for its pot…',
       'Love is in the air 💜', 'The stars are aligning ✨', 'I have a good feeling…', 'Steady hands 😉',
       'Magic in progress 🪄', 'Feeling lucky?', 'Almost there…', 'Luck is on your side 🍀']
};
function countdown(total) {
  const box = $('countdown'), num = box.querySelector('.cd-num'), msg = box.querySelector('.cd-msg');
  const list = TEASE[lang] || TEASE.ka;
  const picks = [...list].sort(() => Math.random() - .5).slice(0, 3);
  $('viewer').classList.add('counting');
  box.classList.add('show');
  const step = total / 3;
  return new Promise(resolve => {
    [3, 2, 1].forEach((n, i) => setTimeout(() => {
      num.textContent = n; msg.textContent = picks[i];
      num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop');
      Sfx.count(n);
    }, i * step));
    setTimeout(() => { box.classList.remove('show'); $('viewer').classList.remove('counting'); resolve(); }, total);
  });
}

/* ---------- თამაშისას პრევიუს ფანჯარა იზრდება მთელ ზედა ბლოკზე, მერე ბრუნდება ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
let viewerPh = null;
let vaseFx = null;
/* SVG-ის რეალურად დახატული ზომა (viewBox-ის პროპორციით) */
function drawnBox(el) { const r = el.getBoundingClientRect(); let aw = r.width, ah = r.height;
  const vb = el.viewBox && el.viewBox.baseVal; if (vb && vb.width) { const s = Math.min(r.width / vb.width, r.height / vb.height); aw = vb.width * s; ah = vb.height * s; }
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return { cx, cy, w: aw, h: ah, bottom: cy + ah / 2 }; }
/* იღბლის წარწერა დიდ ლარნაკზე: ყვავილის ქვეშ, ორ ხაზად (სახელები / კომენტარი) */
let cheerFly = null, cheerFlyT = 0;
function showCheerFly() {
  const ch = $('cheer'); if (!ch.innerHTML || !viewerPh) return;
  clearTimeout(cheerT); ch.classList.remove('show'); ch.classList.add('hush');
  clearTimeout(cheerFlyT);
  cheerFlyT = setTimeout(() => {
    const art = $('previewWrap').firstElementChild, g = document.querySelector('.gblob'); if (!art || !viewerPh) return;
    if (cheerFly) cheerFly.remove();
    const el = document.createElement('div'); el.className = 'cheer-fly'; el.innerHTML = ch.innerHTML;
    el.style.maxWidth = Math.round(viewerPh.getBoundingClientRect().width * .92) + 'px';
    document.body.appendChild(el);
    const d = drawnBox(art), r = el.getBoundingClientRect(), gb = g ? g.getBoundingClientRect().bottom : innerHeight;
    el.style.left = Math.round(d.cx - r.width / 2) + 'px';
    el.style.top = Math.round(Math.min(d.bottom + 6, gb - r.height - 70)) + 'px';
    cheerFly = el; requestAnimationFrame(() => el.classList.add('on'));
  }, 380);
}
async function expandViewer() {
  const v = $('viewer'), box = $('specimen') || v.closest('.specimen');
  const gb0 = innerWidth >= 1024 && document.querySelector('.gblob'), gb = gb0 && gb0.offsetWidth > 0 ? gb0 : null;
  if (gb) {
    /* დესკტოპი: მთელი ლარნაკი იბუნდება, რიცხვები და შედეგი მთელ ლარნაკზე */
    const gr = gb.getBoundingClientRect(), br0 = box.getBoundingClientRect();
    const mask = getComputedStyle(gb, '::before').backgroundImage;
    vaseFx = document.createElement('div'); vaseFx.className = 'vase-fx';
    Object.assign(vaseFx.style, { left: (gr.left - br0.left) + 'px', top: (gr.top - br0.top) + 'px', width: gr.width + 'px', height: gr.height + 'px' });
    if (mask && mask !== 'none') { vaseFx.style.webkitMaskImage = mask; vaseFx.style.maskImage = mask; }
    box.appendChild(vaseFx); void vaseFx.offsetWidth; vaseFx.classList.add('on');
    document.body.classList.add('vase-spin');
    const vr = v.getBoundingClientRect();
    viewerPh = document.createElement('div'); viewerPh.className = 'viewer-ph';
    viewerPh.style.width = vr.width + 'px'; viewerPh.style.height = vr.height + 'px';
    v.parentNode.insertBefore(viewerPh, v);
    Object.assign(v.style, { position: 'absolute', zIndex: 20, margin: 0,
      left: (vr.left - br0.left) + 'px', top: (vr.top - br0.top) + 'px', width: vr.width + 'px', height: vr.height + 'px' });
    void v.offsetWidth; v.classList.add('grow');
    const tg = { left: (gr.left - br0.left + gr.width * .04) + 'px', top: (gr.top - br0.top + gr.height * .1) + 'px',
      width: (gr.width * .84) + 'px', height: (gr.height * .78) + 'px', 'max-width': 'none', 'max-height': 'none' };
    for (const k in tg) v.style.setProperty(k, tg[k], 'important');
    await sleep(480);
    return;
  }
  // ტელეფონი: პრევიუ იზრდება ეკრანის ზედა ნაწილზე (ლოგოსა და კალათასაც ფარავს), არჩევის პანელამდე
  const vr = v.getBoundingClientRect();
  viewerPh = document.createElement('div');
  viewerPh.className = 'viewer-ph';
  viewerPh.style.width = vr.width + 'px'; viewerPh.style.height = vr.height + 'px';
  v.parentNode.insertBefore(viewerPh, v);
  // !important — ტელეფონის სტილები viewer-ს height:auto!important-ს აძლევს
  const setI = o => { for (const k in o) v.style.setProperty(k, o[k], 'important'); };
  setI({ position: 'fixed', 'z-index': '95', margin: '0', left: vr.left + 'px', top: vr.top + 'px',
    width: vr.width + 'px', height: vr.height + 'px', 'min-height': '0', 'max-height': 'none', 'aspect-ratio': 'auto' });
  void v.offsetWidth;
  v.classList.add('grow');
  const pk = document.querySelector('.picker'), pad = 8;
  if (innerWidth >= 1024) {
    /* დესკტოპი: პრევიუ იზრდება მთელ მარცხენა სვეტზე (ფასის ზოლსა და მაჩვენებლებსაც ფარავს) */
    const st = (v.closest('.stage') || box || v.parentNode).getBoundingClientRect();
    const bot = Math.min(innerHeight - pad, Math.max(st.bottom, vr.bottom));
    setI({ left: st.left + 'px', top: vr.top + 'px', width: st.width + 'px', height: Math.max(vr.height, bot - vr.top) + 'px' });
    await sleep(480);
    return;
  }
  const bottom = pk ? pk.getBoundingClientRect().top - pad : Math.round(innerHeight * .5);
  setI({ left: pad + 'px', top: pad + 'px', width: (innerWidth - pad * 2) + 'px', height: Math.max(vr.height, bottom - pad) + 'px' });
  await sleep(480);
}
async function collapseViewer() {
  const v = $('viewer'), box = v.closest('.specimen');
  if (!viewerPh) return;
  if (vaseFx) {
    /* დესკტოპი: დიდი შედეგი მიფრინავს ზუსტად იქ, სადაც პრევიუში დარჩება; წარწერა თან მიჰყვება */
    const bigArt = $('previewWrap').firstElementChild;
    let fly = null, from = null;
    if (bigArt) {
      const r = bigArt.getBoundingClientRect(); from = drawnBox(bigArt);
      fly = bigArt.cloneNode(true); fly.classList.remove('pop');
      Object.assign(fly.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 60, pointerEvents: 'none', transformOrigin: '50% 50%' });
      document.body.appendChild(fly);
    }
    const f = vaseFx; vaseFx = null;
    const ch = $('cheer'), cf = cheerFly; cheerFly = null; clearTimeout(cheerFlyT);
    const cr = cf && cf.getBoundingClientRect();
    v.classList.remove('grow'); v.removeAttribute('style'); viewerPh.remove(); viewerPh = null;
    document.body.classList.remove('vase-spin');
    renderPreview(false);
    const small = $('previewWrap').firstElementChild;
    f.classList.remove('on'); setTimeout(() => f.remove(), 650);
    const ease = { duration: 650, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'forwards' };
    if (cf && cr) {
      const vr = v.getBoundingClientRect(), cx = small ? drawnBox(small).cx : vr.left + vr.width / 2;
      const tx = Math.max(vr.left + 6, Math.min(vr.right - cr.width - 6, cx - cr.width / 2)), ty = vr.bottom - cr.height - 8;
      cf.animate([{ transform: 'none' }, { transform: `translate(${tx - cr.left}px, ${ty - cr.top}px)` }], ease);
    }
    if (fly && small) {
      small.style.visibility = 'hidden';
      const to = drawnBox(small), k = to.w / from.w;
      fly.animate([{ transform: 'none' }, { transform: `translate(${to.cx - from.cx}px, ${to.cy - from.cy}px) scale(${k})` }], ease);
      await sleep(660);
      small.style.visibility = ''; fly.remove();
    } else { if (fly) fly.remove(); await sleep(660); }
    ch.classList.remove('hush');
    if (cf) setTimeout(() => { cf.classList.remove('on'); setTimeout(() => cf.remove(), 400); }, 3800);
    return;
  }
  // ტელეფონი: ყვავილი პირდაპირ თავის ბოლო ადგილზე და ბოლო ზომაზე მიფრინავს, ჩარჩოც შეუფერხებლად პატარავდება
  const bigArt = $('previewWrap').firstElementChild;
  let fly = null, from = null;
  if (bigArt) {
    const r = bigArt.getBoundingClientRect(); from = drawnBox(bigArt);
    fly = bigArt.cloneNode(true); fly.classList.remove('pop');
    Object.assign(fly.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 96, pointerEvents: 'none', transformOrigin: '50% 50%' });
    document.body.appendChild(fly);
  }
  // ჩარჩო რჩება fixed და თანაბრად პატარავდება თავის ადგილამდე (ადგილის დამჭერი ბოლომდე რჩება — განლაგება არ ხტება)
  const setI = o => { for (const k in o) v.style.setProperty(k, o[k], 'important'); };
  const rect = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  const big = v.getBoundingClientRect(), sm = viewerPh.getBoundingClientRect();
  v.classList.remove('grow'); setI({ transition: 'none' });
  renderPreview(false);
  const small = $('previewWrap').firstElementChild;
  if (small) small.style.visibility = 'hidden';
  setI(rect(sm)); const to = fly && small ? drawnBox(small) : null;
  setI(rect(big)); void v.offsetWidth;
  const ez = 'cubic-bezier(.45,.05,.2,1)';
  setI({ transition: ['left', 'top', 'width', 'height'].map(k => `${k} .52s ${ez}`).join(','), ...rect(sm) });
  if (to) fly.animate([{ transform: 'none' }, { transform: `translate(${to.cx - from.cx}px, ${to.cy - from.cy}px) scale(${to.w / from.w})` }], { duration: 520, easing: ez, fill: 'forwards' });
  await sleep(540);
  v.removeAttribute('style'); viewerPh.remove(); viewerPh = null;
  if (small) small.style.visibility = '';
  if (fly) fly.remove();
  if (vaseFx) { const f = vaseFx; vaseFx = null; f.classList.remove('on'); document.body.classList.remove('vase-spin'); setTimeout(() => f.remove(), 450); }
}

$('spinBtn').addEventListener('click', async () => {
  const btn = $('spinBtn');
  if (btn.disabled) return;
  btn.disabled = true; btn.classList.add('busy');
  Sfx.wind();
  clearTimeout(cheerT); $('cheer').classList.remove('show');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const rc = randomCombo();
    TYPES.forEach(t => { state[t] = rc[t]; centerSelected(t); });
    syncGrids(); syncSel();
  } else {
    await expandViewer();
    Sfx.gears(3000);
    const cd = countdown(3000);
    const rc = randomCombo();
    await Promise.all(TYPES.map((t, i) => spinReel(t, i * 350, rc[t])));
    syncGrids();
    await cd;
    renderPreview(true);
    Sfx.reveal();
    const c = cur(); if (c.plant && c.pot) { cheer(pName(c.plant) + ' · ' + pName(c.pot)); if (vaseFx) showCheerFly(); }
    await new Promise(r => setTimeout(r, 1800));
    await collapseViewer();
  }
  renderPreview(false);
  btn.disabled = false; btn.classList.remove('busy');
});


function cur() { return { plant: byId('plant', state.plant), pot: byId('pot', state.pot), pkg: byId('pkg', state.pkg) }; }
const curExtras = () => state.extras.map(id => (DATA.extra || []).find(x => x.id === id)).filter(Boolean);
function curPrice() { const c = cur(); return Math.round(((c.plant?.price || 0) + (c.pot?.price || 0) + (c.pkg?.price || 0) + curExtras().reduce((a, x) => a + x.price, 0)) * 100) / 100; }
const complete = c => c.plant && c.pot && c.pkg;

function renderPreview(anim) {
  syncGrids();
  pvBackSync(null);
  const c = cur();
  const N = NEED[lang] || NEED.ka;
  if (!DATA.plant.length || !DATA.pot.length) {
    $('previewWrap').innerHTML = `<p style="opacity:.6;padding:40px;text-align:center">${T[lang].noProducts}</p>`;
    $('addBtn').disabled = true;
    return;
  }
  $('addBtn').disabled = false;
  $('viewer').classList.toggle('empty', !c.plant && !c.pot);
  if (!c.plant && c.pot) {
    $('viewer').classList.remove('photo');
    $('previewWrap').innerHTML = FesviSVG.compose(null, c.pot, c.pkg);
    if (anim) { const s = $('previewWrap').firstElementChild; s.classList.add('pop'); }
    $('mH').textContent = '—'; $('mL').textContent = '—'; $('mW').textContent = '—';
    $('total').textContent = GEL(curPrice());
    return;
  }
  if (!c.plant) {
    const [h, sub] = (WELCOME[lang] || WELCOME.ka)[welcomeIdx % 5];
    $('viewer').classList.remove('photo');
    const en = lang === 'en', st = en ? ['Pick a plant', 'Pick a pot', 'Pick a wrap', 'Add to cart'] : ['შეარჩიე', 'ჩაასახლე', 'გაპრანჭე', 'გააქანე'];
    $('previewWrap').innerHTML = `<div class="welcome"><div class="w-emoji">🪴</div><div class="w-h">${h}</div><div class="w-sub">${sub}</div>
      <div class="w-steps"><h5>💡 ${en ? 'How to create?' : 'როგორ შექმნა?'}</h5><ol>${st.map((t, i) => `<li><b>${i + 1}</b>${t}</li>`).join('')}</ol>
      <button type="button" class="w-or" data-goluck>♥ ${en ? 'or try Luck — let fate choose!' : 'ან სცადე იღბალი — ბედი აგირჩევს!'}</button></div></div>`;
    const gl = $('previewWrap').querySelector('[data-goluck]'); if (gl) gl.addEventListener('click', () => { if (window.goGame) window.goGame('slot'); else showTab('game'); });
    $('specTitle').textContent = N.title;
    $('mH').textContent = '—'; $('mL').textContent = '—'; $('mW').textContent = '—';
    $('dimTag').textContent = '';
    $('total').textContent = GEL(curPrice());
    return;
  }
  const photo = !!c.plant.image;
  $('viewer').classList.toggle('photo', photo);
  $('previewWrap').innerHTML = photo ? imgTag(c.plant) : FesviSVG.compose(c.plant, c.pot, c.pkg);
  if (anim) { const s = $('previewWrap').firstElementChild; s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop'); }
  $('chips').innerHTML = [c.plant, c.pot, c.pkg].map(p => `<span class="chip">${esc(pName(p))}</span>`).join('');
  $('specTitle').textContent = c.pot ? [c.plant, c.pot].map(pName).join(' · ') : pName(c.plant) + ' · ' + N.pickPot;
  const a = c.plant.attrs || {};
  $('mH').textContent = attrTxt(a.h);
  $('mL').textContent = attrTxt(a.light);
  $('mW').textContent = attrTxt(a.water);
  $('dimTag').textContent = attrTxt(a.h);
  $('total').textContent = GEL(curPrice());
  pvBackSync(c.plant);
}

/* ---------- პრევიუს ბარათი: შეხებით ტრიალდება, უკანა მხარეს — მცენარის აღწერა და მოვლა ---------- */
const PLANT_DESC = {
  echeveria: ['ვარდისებრი როზეტის ფორმის სუკულენტი ხორციანი ფოთლებით. მზე უყვარს, წყალს ფოთლებში ინახავს და მოვლას თითქმის არ ითხოვს.', 'A rosette-shaped succulent with plump leaves. Loves sun, stores water in its leaves and needs almost no care.'],
  cactus: ['ყველაზე მომთმენი მეგობარი — მზიან ფანჯარაზე კარგად გრძნობს თავს და მორწყვის დავიწყებასაც გაპატიებს.', 'The most patient friend — happy on a sunny windowsill and forgiving if you forget to water it.'],
  aloe: ['სამკურნალო მცენარე სქელი, წვნიანი ფოთლებით. ნათელ ადგილას სწრაფად იზრდება, მორწყვა იშვიათად სჭირდება.', 'A healing plant with thick, juicy leaves. Grows fast in a bright spot and needs watering only rarely.'],
  zebra: ['პატარა სუკულენტი თეთრი ზოლებით ფოთლებზე. ნახევრად ჩრდილსაც ეგუება — იდეალურია სამუშაო მაგიდისთვის.', 'A small succulent with white stripes on its leaves. Tolerates part shade — perfect for a desk.'],
  pearls: ['ჩამოკიდებული ღეროები პატარა მწვანე „მარგალიტებით“. ლამაზია მაღალ თაროზე ან ჩამოსაკიდ ქოთანში.', 'Trailing stems covered in little green “pearls”. Looks great on a high shelf or in a hanging pot.'],
  peony: ['ფუმფულა, სურნელოვანი ყვავილები — რომანტიკული საჩუქრის კლასიკა. წყალი ყოველდღე გამოუცვალე და ღეროები ირიბად წაჭერი.', 'Fluffy, fragrant blooms — the classic romantic gift. Change the water daily and trim the stems at an angle.'],
  ranunculus: ['ფენებად დალაგებული ფურცლები, ნაზი და ელეგანტური ყვავილი. გრილ ადგილას დიდხანს ინარჩუნებს სილამაზეს.', 'Layer upon layer of delicate petals — an elegant flower that stays beautiful longer in a cool spot.'],
  wildmix: ['მინდვრის ყვავილების ფერადი მიქსი — ბუნებრივი, მხიარული და ყოველდღიური სიხარულისთვის.', 'A colourful mix of wildflowers — natural, cheerful and made for everyday joy.']
};
const pvIco = {
  h: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  water: '<path d="M12 3c3.5 4.5 6 7.6 6 10.8A6 6 0 0 1 6 13.8C6 10.6 8.5 7.5 12 3Z"/>',
  temp: '<path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0Z"/>',
  care: '<path d="M12 21s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 8.4 4.3 4.3 0 0 1 19.5 11c0 5.4-7.5 10-7.5 10z"/>'
};
let pvBackFor = null;
function pvBackSync(plant) {
  const v = $('viewer'); if (!v) return;
  let back = $('pvBack');
  if (!back) { back = document.createElement('div'); back.id = 'pvBack'; back.className = 'pv-back'; back.setAttribute('aria-hidden', 'true'); v.appendChild(back);
    const hint = document.createElement('span'); hint.className = 'pv-flip-hint'; hint.id = 'pvFlipHint'; hint.setAttribute('aria-hidden', 'true');
    hint.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v.01M11 12h1v5h1"/><circle cx="12" cy="12" r="9.5"/></svg>';
    v.appendChild(hint); }
  v.classList.toggle('can-flip', !!plant);
  if (!plant) { v.classList.remove('flipped'); document.body.classList.remove('pv-flipped'); pvBackFor = null; return; }
  if (pvBackFor !== plant.id) { v.classList.remove('flipped'); document.body.classList.remove('pv-flipped'); }
  pvBackFor = plant.id;
  const en = lang === 'en', a = plant.attrs || {};
  const d = (en ? a.descEn : a.desc) || (PLANT_DESC[plant.shape] || [])[en ? 1 : 0] || (!en && a.quiz && a.quiz.desc) || '';
  const L = en ? { h: 'Height', light: 'Light', water: 'Watering', temp: 'Temperature', care: 'Care' }
               : { h: 'სიმაღლე', light: 'განათება', water: 'მორწყვა', temp: 'ტემპერატურა', care: 'მოვლა' };
  const rows = ['light', 'water', 'h', 'temp', 'care'].filter(k => a[k]).map(k =>
    `<li class="pb-${k}" title="${L[k]}"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${pvIco[k]}</svg></i><span>${L[k]}</span><b>${esc(attrTxt(a[k]))}</b></li>`).join('');
  back.innerHTML = `<div class="pb-in"><h4>${esc(pName(plant))}</h4>${d ? `<p>${esc(d)}</p>` : ''}</div>${rows ? `<ul class="pb-band">${rows}</ul>` : ''}`;
}
// უკანა მხარე: აღწერის შრიფტი პატარავდება, სანამ ყველაფერი ჩაეტევა — მოვლის ბარათები ყოველთვის სრულად ჩანს
function pvBackFit() {
  // მოვლის ზოლი (ერთ ხაზზე): თუ მნიშვნელობა არ ეტევა, ასოები პატარავდება
  const ul = document.querySelector('#pvBack ul');
  if (ul) { const bs = [...ul.querySelectorAll('b')]; bs.forEach(b => b.style.removeProperty('font-size'));
    if (innerWidth < 1024 && bs.length) { let f = parseFloat(getComputedStyle(bs[0]).fontSize) || 10;
      const cut = () => ul.scrollWidth > ul.clientWidth + 0.5;
      while (cut() && f > 8.5) { f -= 0.25; bs.forEach(b => b.style.setProperty('font-size', f + 'px', 'important')); } } }
  const p = document.querySelector('#pvBack .pb-in p'); if (!p) return;
  p.style.removeProperty('font-size'); p.classList.remove('cut');
  let fs = parseFloat(getComputedStyle(p).fontSize) || 12;
  while (p.scrollHeight > p.clientHeight + 1 && fs > 9.5) { fs -= 0.5; p.style.setProperty('font-size', fs + 'px'); }
  p.classList.toggle('cut', p.scrollHeight > p.clientHeight + 1);
}
addEventListener('resize', () => { if ($('viewer') && $('viewer').classList.contains('flipped')) pvBackFit(); });
let pvFlipping = false;
async function pvFlip() {
  const v = $('viewer'); if (pvFlipping || !v.classList.contains('can-flip') || v.classList.contains('grow')) return;
  pvFlipping = true;
  try { Sfx.whoosh(); } catch (e) {}
  v.classList.add('flip-out'); await sleep(230);
  v.classList.toggle('flipped'); document.body.classList.toggle('pv-flipped', v.classList.contains('flipped'));
  if (v.classList.contains('flipped')) pvBackFit();
  v.classList.remove('flip-out'); v.classList.add('flip-in'); void v.offsetWidth;
  v.classList.remove('flip-in'); await sleep(320);
  pvFlipping = false;
}
document.addEventListener('click', e => {
  const v = e.target.closest('#viewer'); if (!v) return;
  if (e.target.closest('button,a,input,select,.pv-dots,[data-goluck]') && !e.target.closest('.pv-back')) return;
  pvFlip();
});

/* ---------- კალათა ---------- */
function addToCart() {
  const c = cur();
  if (!complete(c)) {
    const N = NEED[lang] || NEED.ka;
    const miss = !c.pot ? 'pot' : 'plant';
    toast(N[miss]); Sfx.tap();
    showTab(miss);
    return;
  }
  const n = Math.max(1, Math.min(99, parseInt(($('qVal') || {}).textContent, 10) || 1));
  addComboToCart(c.plant, c.pot, c.pkg, n, curExtras(), state.note);
  state.extras = []; state.note = ''; if ($('noteIn')) $('noteIn').value = ''; syncExtras(); renderPreview(false);
  if ($('qVal')) $('qVal').textContent = '1';
}
// ერთი კომბინაცია (მცენარე + ქოთანი + შეფუთვა) კალათაში — იყენებს თამაშიც
function addComboToCart(plant, pot, pkg, n = 1, extras = [], note = '') {
  const price = Math.round((plant.price + pot.price + pkg.price + extras.reduce((a, x) => a + x.price, 0)) * 100) / 100;
  const key = `${plant.id}|${pot.id}|${pkg.id}|${extras.map(x => x.id).sort().join(',')}|${note}`;
  const ex = cart.find(i => i.key === key);
  if (ex) ex.qty += n;
  else cart.push({
    key, plantId: plant.id, potId: pot.id, pkgId: pkg.id,
    plant: plant.name, pot: pot.name, pkg: pkg.name,
    price, qty: n, extras: extras.map(x => x.id), extraNames: extras.map(x => x.name), note: note || undefined,
    svg: plant.image ? imgTag(plant) : FesviSVG.compose(plant, pot, pkg)
  });
  save(); renderCart(); bumpCnt();
  Sfx.chime();
  const sum = GEL(Math.round(price * n * 100) / 100) + (n > 1 ? ` (×${n})` : '');
  if (innerWidth < 1024 && $('viewer')) showAddedBox(plant, sum); else toast(T[lang].added + sum);
}
// მობილური: „დაემატა კალათაში“ — ლამაზი ბოქსი პრევიუს ადგილას
let addedT;
function showAddedBox(plant, sum, kind) {
  const v = $('viewer'); let b = v.querySelector('.added-box');
  if (!b) { b = document.createElement('div'); b.className = 'added-box'; v.appendChild(b); }
  const en = lang === 'en', fav = kind === 'fav' || kind === 'unfav';
  b.classList.toggle('ab-fav', fav);
  const ico = fav
    ? `<svg viewBox="0 0 24 24" fill="${kind === 'fav' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const title = kind === 'fav' ? (en ? 'Added to favorites!' : 'დაემატა რჩეულებში!')
    : kind === 'unfav' ? (en ? 'Removed from favorites' : 'ამოიშალა რჩეულებიდან')
    : (en ? 'Added to cart!' : 'დაემატა კალათაში!');
  b.innerHTML = `<div class="ab-card" role="status">
    <span class="ab-ok">${ico}</span>
    <b class="ab-t">${title}</b>
    <span class="ab-n">${esc(pName(plant))}${sum ? ` · <strong>${sum}</strong>` : ''}</span></div>`;
  const hide = () => { clearTimeout(addedT); b.classList.remove('show'); };
  b.onclick = hide;
  const cd = b.querySelector('.ab-card'); cd.style.removeProperty('--abs');
  const fit = Math.min(1, (v.clientHeight - 12) / cd.offsetHeight, (v.clientWidth - 12) / Math.max(cd.offsetWidth, cd.scrollWidth));
  if (fit < 1) cd.style.setProperty('--abs', fit.toFixed(3));
  requestAnimationFrame(() => b.classList.add('show'));
  clearTimeout(addedT); addedT = setTimeout(hide, 2800);
}
function bumpCnt() { $('cartCount').textContent = cart.reduce((a, c) => a + c.qty, 0); }

// კალათის ნივთის სახელი მიმდინარე ენაზე
const itemName = (type, id, fallback) => { const p = byId(type, id); return p ? pName(p) : fallback; };

// ჯამები: თანხა → სხვა ფასდაკლება → კუპონი (Catch Sale) → გადასახდელი
const r2 = v => Math.round(v * 100) / 100;
// ერთი ცალის სრული (ფასდაკლებამდე) ფასი
function lineOrig(c) {
  const parts = [byId('plant', c.plantId), byId('pot', c.potId), byId('pkg', c.pkgId), ...(c.extras || []).map(id => byId('extra', id))];
  const o = parts.every(Boolean) ? parts.reduce((a, p) => a + (p.oldPrice || p.price), 0) : c.price;
  return Math.max(r2(o), c.price);
}
// მინიმალური შეკვეთა (საიტის პარამეტრი; 0 = არ არის)
const minOrder = () => Number((window.SITE_CFG || {}).minOrder) || 0;
function cartSums() {
  let sub = 0, orig = 0;
  for (const c of cart) { sub += c.price * c.qty; orig += lineOrig(c) * c.qty; }
  sub = r2(sub); orig = r2(orig);
  const cp = window.SK_COUPON || null;
  let cd = 0, ok = false;
  if (cp && sub > 0) { ok = sub >= (cp.min_order || 0); if (ok && cp.percent > 0) cd = r2(Math.min(cp.max_discount || 1e9, Math.round(sub * cp.percent) / 100)); }
  return { orig, sub, other: r2(orig - sub), cp, ok, cd, pay: r2(sub - cd) };
}
const pctTxt = v => String(Math.round(v * 10) / 10).replace('.', ',') + '%';
function totalsHTML(S) {
  const L = lang === 'en' ? { sum: 'Amount', disc: 'Discount', from: 'from' } : { sum: 'თანხა', disc: 'ფასდაკლება', from: '-დან' };
  let h = '<div class="sums">';
  h += `<div class="sum-r"><span>${L.sum}</span><b>${GEL(S.orig)}</b></div>`;
  if (S.other > 0.004) h += `<div class="sum-r sum-d"><span>${L.disc}</span><b>−${GEL(S.other)}</b></div>`;
  if (S.cp && S.sub > 0) {
    const lbl = esc(S.cp.label || 'Catch Sale'), pc = S.cp.percent > 0 ? `<i>${pctTxt(S.cp.percent)}</i>` : '';
    const gift = S.cp.gift ? ' <em>🎁+1</em>' : '';
    h += S.ok
      ? `<div class="sum-r sum-c"><span><svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M9 6v12" stroke-dasharray="2 2"/></svg>${lbl} ${pc}${gift}</span><b>${S.cd > 0 ? '−' + GEL(S.cd) : ''}</b></div>`
      : `<div class="sum-r sum-c off"><span><svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/></svg>${lbl} ${pc}</span><b class="cp-need">${lang === 'en' ? GEL(r2(S.cp.min_order - S.sub).toFixed(2)) + ' to go' : 'აკლია ' + GEL(r2(S.cp.min_order - S.sub).toFixed(2))}</b></div>`;
  }
  h += `<div class="total-row"><span class="total-label">${T[lang].payable}</span><span class="total-amount" id="payTotal">${GEL(S.pay)}</span></div></div>`;
  return h;
}
function renderCart() {
  $('drawerTitle').textContent = T[lang].cartTitle;
  const body = $('drawerBody'), foot = $('drawerFoot');
  if (!cart.length) {
    body.innerHTML = `<div class="empty-state"><div class="empty-big">${T[lang].emptyTitle}</div><div class="empty-sub">${T[lang].emptySub}</div></div>`;
    foot.innerHTML = `<div class="total-row"><span class="total-label">${T[lang].total}</span><span class="total-amount">₾0</span></div><button class="btn-primary" disabled>${T[lang].checkout}</button>`;
    return;
  }
  body.innerHTML = cart.map((c, i) => `
    <div class="citem">
      <div class="citem-thumb">${c.svg}</div>
      <div style="flex:1">
        <div class="citem-name">${esc(itemName('plant', c.plantId, c.plant))}</div>
        <div class="citem-detail">${esc(itemName('pot', c.potId, c.pot))} · ${esc(itemName('pkg', c.pkgId, c.pkg))}${c.extraNames && c.extraNames.length ? ' + ' + esc(c.extraNames.join(', ')) : ''}</div>${c.note ? `<div class="citem-note">✉️ „${esc(c.note)}“</div>` : ''}
        <div class="citem-row">
          <div class="qty">
            <button data-act="dec" data-i="${i}">−</button>
            <span>${c.qty}</span>
            <button data-act="inc" data-i="${i}">+</button>
          </div>
          <div class="citem-price">${lineOrig(c) > c.price + 0.004 ? `<s class="c-old">${GEL(r2(lineOrig(c) * c.qty))}</s><b class="c-new">${GEL(r2(c.price * c.qty))}</b>` : GEL(r2(c.price * c.qty))}</div>
        </div>
      </div>
      <button class="rm-btn" data-act="rm" data-i="${i}">×</button>
    </div>`).join('');
  const S0 = cartSums(), mo = minOrder(), need = mo > 0 ? r2(mo - S0.sub) : 0, en = lang === 'en';
  foot.innerHTML = totalsHTML(S0) + (need > 0.004
    ? `<button class="btn-primary mo-btn" id="toCheckout" disabled>${en ? 'Min. order ' + GEL(mo) : 'მინ. შეკვეთა ' + GEL(mo)}</button>`
    : `<button class="btn-primary" id="toCheckout">${T[lang].checkout}</button>`);
  giftPicker(body);
  body.querySelectorAll('button[data-act]').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.i, act = b.dataset.act;
    if (act === 'inc') cart[i].qty++;
    else if (act === 'dec') { cart[i].qty--; if (cart[i].qty <= 0) cart.splice(i, 1); }
    else cart.splice(i, 1);
    save(); renderCart(); bumpCnt();
  }));
  if (!$('toCheckout').disabled) $('toCheckout').addEventListener('click', renderCheckout);
}

/* ---------- შეკვეთა ---------- */
let addrPicker = null;
function renderCheckout() {
  const total = cart.reduce((a, c) => a + c.price * c.qty, 0);
  $('drawerTitle').textContent = T[lang].orderTitle;
  $('drawerBody').innerHTML = `
    <button class="back-link" id="backCart">${T[lang].backCart}</button>
    <div id="giftSel"></div>
    <div class="field"><label>${T[lang].nameLabel}</label><input id="cName" autocomplete="name" placeholder="${T[lang].namePh}"></div>
    <div class="field"><label>${T[lang].phoneLbl}</label><input id="cPhone" autocomplete="tel" inputmode="tel" placeholder="+995 5xx xxx xxx"></div>
    <div class="field"><label>${T[lang].emailLbl}</label><input id="cEmail" type="email" autocomplete="email" placeholder="${T[lang].emailPh}"></div>
    <div id="cDeliv"></div>`;
  $('drawerFoot').innerHTML = `<div id="sumBox">${totalsHTML(cartSums())}</div><button class="btn-primary" id="placeOrder">${T[lang].confirm}</button>`;
  $('backCart').addEventListener('click', renderCart);
  $('placeOrder').addEventListener('click', placeOrder);
  addrPicker = window.AddrPicker ? AddrPicker.mount($('cDeliv'), lang) : null;
  coupon = null; applyCoupon();
}

// სათამაშო კუპონი: ერთ შეკვეთაზე მხოლოდ ერთი; „დაიჭირე ფასდაკლების“ კუპონი ამ მოწყობილობაზეა მიბმული
let coupon = null;
// საჩუქრის ყუთი: ყვავილი + ქოთანი + შეფუთვა (სერვერი ირჩევს მარაგით ყველაზე მეტი 3-დან შემთხვევით)
const CHEST = `<svg class="chest" viewBox="0 0 120 120" aria-hidden="true">
  <defs>
    <linearGradient id="gbP" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B455F0"/><stop offset=".55" stop-color="#8A2BC8"/><stop offset="1" stop-color="#5A1690"/></linearGradient>
    <linearGradient id="gbL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C46BFA"/><stop offset="1" stop-color="#8B2FCB"/></linearGradient>
    <linearGradient id="gbY" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF08A"/><stop offset=".5" stop-color="#FFD02A"/><stop offset="1" stop-color="#F29A0C"/></linearGradient>
    <linearGradient id="gbY2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE45C"/><stop offset="1" stop-color="#F5A913"/></linearGradient>
    <radialGradient id="gbR" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF7C2"/><stop offset=".6" stop-color="#FFE27A" stop-opacity=".55"/><stop offset="1" stop-color="#FFE27A" stop-opacity="0"/></radialGradient>
  </defs>
  <g class="gb-rays"><circle cx="60" cy="58" r="54" fill="url(#gbR)"/>
    <g fill="#FFE27A" opacity=".75">${[0,30,60,90,120,150,180,210,240,270,300,330].map(a => `<path d="M60 58 L57 6 L63 6Z" transform="rotate(${a} 60 58)"/>`).join('')}</g></g>
  <ellipse cx="60" cy="111" rx="36" ry="5" fill="#3B0F5E" opacity=".18"/>
  <g class="gb-body">
    <path d="M22 60 H98 V100 Q98 108 90 108 H30 Q22 108 22 100Z" fill="url(#gbP)"/>
    <path d="M74 60 H98 V100 Q98 108 90 108 H74Z" fill="#3E0A68" opacity=".22"/>
    <path d="M26 64 Q26 98 30 102" stroke="#fff" stroke-opacity=".25" stroke-width="3" fill="none" stroke-linecap="round"/>
    <rect x="53" y="60" width="14" height="48" fill="url(#gbY2)"/><rect x="53" y="60" width="4" height="48" fill="#FFF6B0" opacity=".7"/>
  </g>
  <g class="gb-lid">
    <rect x="16" y="46" width="88" height="18" rx="6" fill="url(#gbL)"/>
    <rect x="16" y="58" width="88" height="6" rx="3" fill="#5A1690" opacity=".35"/>
    <rect x="22" y="49" width="40" height="3" rx="1.5" fill="#fff" opacity=".3"/>
    <rect x="52" y="46" width="16" height="18" fill="url(#gbY2)"/><rect x="52" y="46" width="5" height="18" fill="#FFF6B0" opacity=".7"/>
    <g transform="translate(60 47) scale(1.45) translate(-60 -47)">
    <path d="M57 47 C52 54 48 60 44 64 L50 64 L53 59 L56 64 L58 50Z" fill="#E8930C"/><path d="M63 47 C68 54 72 60 76 64 L70 64 L67 59 L64 64 L62 50Z" fill="#E8930C"/>
    <path d="M58 46 C40 22 18 30 26 42 C30 48 46 48 58 46Z" fill="url(#gbY)"/>
    <path d="M62 46 C80 22 102 30 94 42 C90 48 74 48 62 46Z" fill="url(#gbY)"/>
    <path d="M56 45 C44 32 32 32 32 38" stroke="#C97A06" stroke-width="2" fill="none" opacity=".5"/>
    <path d="M64 45 C76 32 88 32 88 38" stroke="#C97A06" stroke-width="2" fill="none" opacity=".5"/>
    <path d="M30 36 C34 31 40 30 44 32" stroke="#FFFBD6" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".9"/>
    <path d="M76 32 C82 30 88 31 91 35" stroke="#FFFBD6" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".9"/>
    <ellipse cx="60" cy="44" rx="9" ry="7.5" fill="url(#gbY)"/><ellipse cx="57.5" cy="41.5" rx="3.5" ry="2.2" fill="#FFFBD6" opacity=".9"/></g>
  </g>
  <g class="gb-spk" fill="#FFD84A"><path d="M14 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M104 16l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><path d="M108 70l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/></g>
</svg>`;
function giftPick() {
  const c = window.SK_COUPON; if (!c || !c.gift || !c.gift_pick) return null;
  let g = c.gift_pick; if (typeof g === 'string') { try { g = JSON.parse(g); } catch (e) { return null; } }
  const P = { plant: byId('plant', g.plant), pot: byId('pot', g.pot), pkg: byId('pkg', g.pkg) };
  return P.plant && P.pot && P.pkg ? P : null;
}
const giftArt = P => P.plant.image ? imgTag(P.plant) : FesviSVG.compose(P.plant, P.pot, P.pkg);
const giftNames = P => [P.plant, P.pot, P.pkg].map(x => esc(pName(x))).join(' · ');
function giftPicker(body) {
  const S = cartSums();
  if (!S.cp || !S.cp.gift || !S.ok) return;
  const P = giftPick(), en = lang === 'en';
  const box = document.createElement('div'); box.className = P ? 'citem gift-item' : 'gift-chest';
  const full = P ? r2([P.plant, P.pot, P.pkg].reduce((a, x) => a + (x.oldPrice || x.price), 0)) : 0;
  box.innerHTML = P
    ? `<div class="citem-thumb">${giftArt(P)}</div><div style="flex:1"><div class="citem-name">${esc(pName(P.plant))}</div><div class="citem-detail">${esc(pName(P.pot))} · ${esc(pName(P.pkg))}</div>
        <div class="citem-row"><span class="gi-tag">🎁 ${en ? 'Gift' : 'საჩუქარი'}</span><div class="citem-price"><s class="c-old">${GEL(full)}</s><b class="c-free">₾0</b></div></div></div>`
    : `<button type="button" class="gc-btn">${CHEST}<span class="gc-txt"><small>${en ? 'Catch Sale bonus' : 'Catch Sale-ის ბონუსი'}</small><b>${en ? 'A gift is waiting!' : 'საჩუქარი გელოდება!'}</b><span>${en ? 'Flower + pot + wrap' : 'ყვავილი + ქოთანი + შეფუთვა'}</span><em class="gc-cta">${en ? 'Open' : 'გახსენი'} 🎁</em></span></button>`;
  body.insertBefore(box, body.firstChild); // საჩუქარი — სიის თავში
  const btn = box.querySelector('.gc-btn'); if (!btn) return;
  btn.addEventListener('click', async () => {
    if (box.classList.contains('busy')) return; box.classList.add('busy', 'shake');
    try {
      const [d] = await Promise.all([fetch('/api/coupon/gift-open', { method: 'POST' }).then(r => r.json()), new Promise(r => setTimeout(r, 650))]);
      if (!d.plant) throw new Error(d.error);
      window.SK_COUPON.gift_pick = d;
      box.classList.remove('shake'); box.classList.add('open'); Sfx.chime && Sfx.chime();
      setTimeout(() => { const nb = document.createElement('div'); giftPicker(nb); const n = nb.firstChild; if (n) { n.classList.add('reveal'); box.replaceWith(n); } }, 900);
    } catch (e) { box.classList.remove('busy', 'shake'); toast(e.message || 'შეცდომა'); }
  });
}

// აქტიური კუპონი (ამ მოწყობილობაზე მოგებული) ავტომატურად მოწმდება სერვერზე
async function applyCoupon() {
  const S = cartSums();
  coupon = null;
  if (!S.cp || !S.ok) return;
  try {
    const r = await fetch('/api/coupon/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: S.cp.code, subtotal: S.sub }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    coupon = d.code;
    const g = d.gift && giftPick();
    if (g && $('giftSel')) $('giftSel').innerHTML = `<div class="gift-sel"><span class="gp-th">${giftArt(g)}</span><span>🎁 ${lang === 'en' ? 'Gift' : 'საჩუქარი'}: <b>${giftNames(g)}</b></span></div>`;
    S.cd = d.discount; S.pay = r2(S.sub - d.discount);
  } catch (e) { S.cp = null; S.cd = 0; S.pay = S.sub; }
  if ($('sumBox')) $('sumBox').innerHTML = totalsHTML(S);
}

async function placeOrder() {
  const name = $('cName').value.trim();
  if (!name) { toast(T[lang].nameReq); $('cName').focus(); return; }
  if ($('cPhone').value.replace(/\D/g, '').length < 9) { toast(T[lang].phoneReq); $('cPhone').focus(); return; }
  const deliv = addrPicker ? addrPicker.value() : null;
  if (deliv && deliv.error) { toast(deliv.error); if (deliv.focus) { deliv.focus.scrollIntoView({ block: 'center', behavior: 'smooth' }); deliv.focus.focus && deliv.focus.focus(); } return; }
  const btn = $('placeOrder'); btn.disabled = true; btn.textContent = T[lang].sending;
  const payload = {
    customer: { name, phone: $('cPhone').value.trim(), email: $('cEmail').value.trim(), delivery: deliv || undefined },
    items: cart.map(c => ({ plantId: c.plantId, potId: c.potId, pkgId: c.pkgId, qty: c.qty, extras: c.extras || [], note: c.note || '' })),
    coupon: coupon || undefined
  };
  try {
    const res = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || T[lang].sendFail);
    cart = []; save(); bumpCnt();
    if (coupon) { try { localStorage.removeItem('sk_coupon'); sessionStorage.removeItem('sk_cpn'); } catch (e) {} coupon = null; if (window.refreshCoupon) window.refreshCoupon(); }
    $('drawerTitle').textContent = T[lang].thanks;
    $('drawerBody').innerHTML = `<div class="empty-state"><div class="empty-big">${T[lang].orderNo}<span class="ord-code">${esc(data.orderCode || data.orderId)}</span></div><div class="empty-sub">${T[lang].received}<strong>${GEL(data.total)}</strong></div></div>`;
    $('drawerFoot').innerHTML = `<button class="btn-primary" id="keepOn">${T[lang].keepOn}</button>`;
    $('keepOn').addEventListener('click', () => { renderCart(); closeDrawer(); });
  } catch (e) {
    toast(e.message || T[lang].sendFail);
    btn.disabled = false; btn.textContent = T[lang].confirm;
  }
}

/* ---------- უჯრა + შეტყობინება ---------- */
function openDrawer() { $('toast').classList.remove('show'); $('drawer').classList.add('open'); $('scrim').classList.add('open'); $('drawer').setAttribute('aria-hidden', 'false'); document.body.classList.add('drawer-on'); }
function closeDrawer() { $('drawer').classList.remove('open'); $('scrim').classList.remove('open'); $('drawer').setAttribute('aria-hidden', 'true'); document.body.classList.remove('drawer-on'); }
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2300); }

/* ---------- ენა ---------- */
function applyLang(l) {
  lang = l;
  document.documentElement.lang = l;
  $('langBtn').textContent = l === 'ka' ? 'EN' : 'ქა';
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const v = T[l][el.getAttribute('data-i18n')];
    if (v === undefined) return;
    if (el.hasAttribute('data-i18n-html')) el.innerHTML = v; else el.textContent = v;
  });
  try { localStorage.setItem('sukula_lang', l); } catch (e) {}
  buildOpts(); syncSel(); renderPreview(false);
  if ($('placeOrder')) renderCheckout(); else renderCart();
}

/* ---------- ლოგოს თეთრი ფონის მოცილება (მუქ ფონზე) ---------- */
function removeWhiteBg(img) {
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const w = (px[i] + px[i + 1] + px[i + 2]) / 3;
      if (w > 200) px[i + 3] = Math.round(px[i + 3] * (1 - (w - 200) / 55));
    }
    ctx.putImageData(d, 0, 0);
    img.src = c.toDataURL('image/png');
  } catch (e) {}
}
(function () {
  const img = $('logoImg');
  img.addEventListener('error', () => { img.style.display = 'none'; $('logoFallback').style.display = 'flex'; }, { once: true });
  if (/logo-(sticker|sukula)/.test(img.getAttribute('src') || '')) return;  // გამჭვირვალე ლოგო/სტიკერი — თეთრს არ ვშლით
  if (img.complete && img.naturalWidth) removeWhiteBg(img);
  else img.addEventListener('load', () => removeWhiteBg(img), { once: true });
})();

$('addBtn').addEventListener('click', addToCart);
$('openCart').addEventListener('click', openDrawer);
$('closeCart').addEventListener('click', closeDrawer);
$('scrim').addEventListener('click', closeDrawer);
$('langBtn').addEventListener('click', () => applyLang(lang === 'ka' ? 'en' : 'ka'));
function syncSoundBtn() {
  const b = $('soundBtn');
  b.classList.toggle('off', !Sfx.on);
  b.setAttribute('aria-pressed', String(Sfx.on));
  b.setAttribute('aria-label', Sfx.on ? (lang === 'en' ? 'Mute sound' : 'ხმის გამორთვა') : (lang === 'en' ? 'Turn sound on' : 'ხმის ჩართვა'));
}
$('soundBtn').addEventListener('click', () => { Sfx.set(!Sfx.on); syncSoundBtn(); if (Sfx.on) Sfx.tap(); });
syncSoundBtn();
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

let savedLang = 'ka';
try { savedLang = localStorage.getItem('sukula_lang') || 'ka'; } catch (e) {}
if (savedLang === 'en') { lang = 'en'; }
init().then(() => { if (lang === 'en') applyLang('en'); });
