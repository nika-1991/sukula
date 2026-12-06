/* „დაიჭირე ფასდაკლება!“ — Canvas თამაში.
   ყვავილების რიგი მოდის სერვერის seed-დან (catch-core.js), კალათის მოძრაობა იწერება
   და ბოლოს სერვერს ეგზავნება — ქულას სერვერი თავად ითვლის იგივე წესებით. */
(function () {
  const K = window.CatchCore, C = K.C;
  const CATCH_HALF = C.BASKET_W / 2 + 0.025;
  const $ = id => document.getElementById(id);
  const stage = $('stage'), cv = $('cv'), ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAU = Math.PI * 2;
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeOut = k => 1 - Math.pow(1 - k, 3);

  async function api(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'შეცდომა, სცადე თავიდან');
    return d;
  }
  let toastT = 0;
  function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

  /* ---------- ხმა ---------- */
  function syncSound() { const b = $('soundBtn'); b.classList.toggle('off', !Sfx.on); b.setAttribute('aria-pressed', String(Sfx.on)); b.setAttribute('aria-label', Sfx.on ? 'ხმის გამორთვა' : 'ხმის ჩართვა'); }
  $('soundBtn').addEventListener('click', e => { e.stopPropagation(); Sfx.set(!Sfx.on); syncSound(); if (Sfx.on) Sfx.tap(); });
  syncSound();

  /* ═════════════ ზომები ═════════════ */
  let W = 0, H = 0, DPR = 1, R = 20, BW = 90, BH = 56, rimY = 0, groundY = 0;
  let bgCanvas = null;
  const spriteCache = new Map();

  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    DPR = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const U = Math.min(W, H * 0.75);
    R = U * 0.056;
    BW = C.BASKET_W * W; BH = BW * 0.6;
    rimY = C.YC * H; groundY = rimY + BH * 0.82;
    spriteCache.clear();
    bgCanvas = buildBackground();
    drawLegend();
  }

  /* ═════════════ ყვავილების ხატვა ═════════════ */
  function radial(g, r, c0, c1, c2) {
    const gr = g.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
    gr.addColorStop(0, c0); if (c2) { gr.addColorStop(0.55, c1); gr.addColorStop(1, c2); } else gr.addColorStop(1, c1);
    return gr;
  }
  function ring(g, n, rx, ry, dist, rot, fill, stroke, lw) {
    for (let i = 0; i < n; i++) {
      g.save(); g.rotate(rot + i * TAU / n);
      g.beginPath(); g.ellipse(0, -dist, rx, ry, 0, 0, TAU);
      g.fillStyle = fill; g.fill();
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
      g.restore();
    }
  }
  function pointed(g, n, len, wid, rot, fill, stroke) {          // წვეტიანი ფურცლები (შროშანი, ლოტოსი)
    for (let i = 0; i < n; i++) {
      g.save(); g.rotate(rot + i * TAU / n);
      g.beginPath(); g.moveTo(0, 0);
      g.bezierCurveTo(wid, -len * 0.3, wid * 0.8, -len * 0.75, 0, -len);
      g.bezierCurveTo(-wid * 0.8, -len * 0.75, -wid, -len * 0.3, 0, 0);
      g.fillStyle = fill; g.fill();
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
      g.restore();
    }
  }
  function stem(g, r, curve) {
    g.save();
    g.strokeStyle = '#4E9A55'; g.lineWidth = Math.max(1.5, r * 0.11); g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, r * 0.35); g.quadraticCurveTo(r * 0.18 * curve, r * 0.95, r * 0.05 * curve, r * 1.5); g.stroke();
    g.fillStyle = '#62B36A';
    g.save(); g.translate(r * 0.1 * curve, r * 1.02); g.rotate(-0.7 * curve);
    g.beginPath(); g.ellipse(r * 0.24 * curve, 0, r * 0.28, r * 0.11, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(40,100,50,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(r * 0.45 * curve, 0); g.stroke();
    g.restore();
    g.restore();
  }
  function glow(g, r, color) {
    const gr = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.45);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * 1.45, 0, TAU); g.fill();
  }
  function star(g, x, y, s, color) {
    g.save(); g.translate(x, y); g.fillStyle = color; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? s * 0.28 : s; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    g.closePath(); g.fill(); g.restore();
  }
  function roseHead(g, r, c) {
    ring(g, 5, r * 0.5, r * 0.56, r * 0.44, 0, radial(g, r, c[0], c[1], c[2]));
    ring(g, 5, r * 0.4, r * 0.42, r * 0.27, 0.63, c[1]);
    g.fillStyle = c[2]; g.beginPath(); g.arc(0, 0, r * 0.33, 0, TAU); g.fill();
    g.strokeStyle = c[3]; g.lineWidth = Math.max(1, r * 0.07); g.lineCap = 'round';
    g.beginPath(); for (let a = 0; a < 9; a += 0.25) { const d = r * 0.03 * a; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.stroke();
  }

  // წითელი ყვავილი: გულისებრი ფურცლები ორ რიგად + ყვითელი მტვრიანები
  function petal(g, len, w) {
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(-w, -len * 0.25, -w * 1.05, -len * 0.95, -w * 0.35, -len);
    g.quadraticCurveTo(0, -len * 0.86, w * 0.35, -len);
    g.bezierCurveTo(w * 1.05, -len * 0.95, w, -len * 0.25, 0, 0); g.closePath();
  }
  function redFlower(g, r) {
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i * TAU / 5);
      const gr = g.createLinearGradient(0, 0, 0, -r); gr.addColorStop(0, '#9E0F28'); gr.addColorStop(0.45, '#E3263F'); gr.addColorStop(1, '#FF6F7F');
      petal(g, r, r * 0.52); g.fillStyle = gr; g.fill();
      g.strokeStyle = 'rgba(120,8,30,.55)'; g.lineWidth = Math.max(1, r * 0.04); g.stroke();
      g.strokeStyle = 'rgba(255,190,200,.55)'; g.lineWidth = Math.max(.8, r * 0.03); g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, -r * 0.22); g.lineTo(0, -r * 0.8); g.moveTo(0, -r * 0.3); g.lineTo(-r * 0.2, -r * 0.72); g.moveTo(0, -r * 0.3); g.lineTo(r * 0.2, -r * 0.72); g.stroke();
      g.restore();
    }
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i * TAU / 5 + TAU / 10);
      const gr = g.createLinearGradient(0, 0, 0, -r * 0.6); gr.addColorStop(0, '#B0122E'); gr.addColorStop(1, '#FF8D9B');
      petal(g, r * 0.58, r * 0.3); g.fillStyle = gr; g.fill(); g.restore();
    }
    g.fillStyle = radial(g, r * 0.26, '#FFF2A8', '#E8A400'); g.beginPath(); g.arc(0, 0, r * 0.24, 0, TAU); g.fill();
    g.fillStyle = '#8A5200';
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.beginPath(); g.arc(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15, r * 0.035, 0, TAU); g.fill(); }
  }

  // სუკულას ლოგო (+10): ფერადი ნათება და ვარსკვლავები
  const logoImg = new Image();
  logoImg.onload = () => { spriteCache.clear(); drawLegend(); };
  logoImg.src = 'logo.png';

  // მაღვიძარა საათი: +2 მწვანე, +3 ცისფერი, +4 იისფერი, +5 ოქროსფერი
  const CLOCK_COL = { 2: ['#4CBF86', '#2E8B5E'], 3: ['#4DA3F0', '#2A6FC0'], 4: ['#A47BEA', '#6F44C2'], 5: ['#FFC93C', '#D49A00'] };
  function drawClock(g, r, n) {
    const [c1, c2] = CLOCK_COL[n];
    glow(g, r, c1 + '88');
    g.lineCap = 'round';
    g.strokeStyle = c2; g.lineWidth = r * 0.12;                        // ფეხები
    g.beginPath(); g.moveTo(-r * 0.5, r * 0.62); g.lineTo(-r * 0.72, r * 0.98); g.moveTo(r * 0.5, r * 0.62); g.lineTo(r * 0.72, r * 0.98); g.stroke();
    g.lineWidth = r * 0.08;                                            // ზარების ჩაქუჩი
    g.beginPath(); g.moveTo(0, -r * 0.82); g.lineTo(0, -r * 1.0); g.stroke();
    g.fillStyle = c2; g.beginPath(); g.arc(0, -r * 1.02, r * 0.08, 0, TAU); g.fill();
    for (const sgn of [-1, 1]) {                                       // ორი ზარი
      g.save(); g.translate(sgn * r * 0.55, -r * 0.72); g.rotate(sgn * 0.6);
      const bg = g.createLinearGradient(0, -r * 0.3, 0, r * 0.1); bg.addColorStop(0, c1); bg.addColorStop(1, c2);
      g.fillStyle = bg; g.beginPath(); g.arc(0, 0, r * 0.3, Math.PI, 0); g.closePath(); g.fill();
      g.restore();
    }
    const fg = g.createLinearGradient(0, -r * 0.8, 0, r * 0.8); fg.addColorStop(0, c1); fg.addColorStop(1, c2);
    g.fillStyle = fg; g.beginPath(); g.arc(0, 0, r * 0.82, 0, TAU); g.fill();      // კორპუსი
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(0, 0, r * 0.64, 0, TAU); g.fill(); // ციფერბლატი
    g.strokeStyle = 'rgba(40,40,60,.35)'; g.lineWidth = Math.max(1, r * 0.05);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12, d0 = r * (i % 3 ? 0.55 : 0.5); g.beginPath(); g.moveTo(Math.cos(a) * d0, Math.sin(a) * d0); g.lineTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); g.stroke(); }
    g.fillStyle = c2; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.round(r * 0.62)}px system-ui, sans-serif`;
    g.fillText('+' + n, 0, r * 0.04);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-r * 0.38, -r * 0.5, r * 0.16, r * 0.08, -0.7, 0, TAU); g.fill();
  }

  const DRAW = {
    clock2: (g, r) => drawClock(g, r, 2), clock3: (g, r) => drawClock(g, r, 3), clock4: (g, r) => drawClock(g, r, 4), clock5: (g, r) => drawClock(g, r, 5),
    logo(g, r) {
      // თეთრი „ნიშანი“ ოქროსფერი ჩარჩოთი — ფერად ფონზე ლოგო არ იკარგება
      const bw = r * 3.3, bh = r * 1.8, rad = r * 0.42;
      const rr = (x, y, w, h, k) => { g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath(); };
      g.save(); g.shadowColor = 'rgba(60,30,110,.45)'; g.shadowBlur = r * 0.5; g.shadowOffsetY = r * 0.18;
      rr(-bw / 2, -bh / 2, bw, bh, rad); g.fillStyle = '#5E3B9E'; g.fill(); g.restore();
      const gg = g.createLinearGradient(0, -bh / 2, 0, bh / 2); gg.addColorStop(0, '#FFE58A'); gg.addColorStop(.5, '#F2B705'); gg.addColorStop(1, '#C98E00');
      rr(-bw / 2 + r * .09, -bh / 2 + r * .09, bw - r * .18, bh - r * .18, rad * .85); g.fillStyle = gg; g.fill();
      rr(-bw / 2 + r * .2, -bh / 2 + r * .2, bw - r * .4, bh - r * .4, rad * .7); g.fillStyle = '#FFFFFF'; g.fill();
      if (logoImg.complete && logoImg.naturalWidth) {
        const w = bw - r * .55, h = w * 421 / 914;
        g.drawImage(logoImg, -w / 2, -h / 2, w, h);
      }
      // „+10“ იარლიყი
      g.save(); g.translate(bw / 2 - r * .25, bh / 2 - r * .05); g.rotate(-0.18);
      rr(-r * .62, -r * .3, r * 1.24, r * .6, r * .3); g.fillStyle = '#E0578C'; g.fill();
      g.lineWidth = r * .07; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = `900 ${Math.round(r * .44)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1%', 0, r * .02);
      g.restore();
      star(g, -bw / 2 + r * .1, -bh / 2 + r * .05, r * 0.28, '#FFFFFF');
    },
    // ყვავილის თავები (ღეროს გარეშე) — თამაშის ძირითადი ნივთები
    hwhite(g, r) {
      ring(g, 14, r * 0.17, r * 0.6, r * 0.78, 0, '#FFFFFF', '#D9D0E6', 0.8);
      g.fillStyle = radial(g, r * 0.36, '#FFE27A', '#F2A900'); g.beginPath(); g.arc(0, 0, r * 0.36, 0, TAU); g.fill();
    },
    hred(g, r) { redFlower(g, r * 1.12); },
    hgold(g, r) {
      glow(g, r * 1.2, 'rgba(255,214,80,.8)');
      roseHead(g, r * 1.3, ['#FFF6C8', '#FFD24A', '#E8A800', '#B47F00']);
      star(g, r * 0.95, -r * 0.85, r * 0.3, '#FFF'); star(g, -r * 1.0, r * 0.2, r * 0.2, '#FFF6C8');
    },
    rose(g, r) { stem(g, r, 1); roseHead(g, r, ['#FFB3C4', '#F0587B', '#D42A52', '#A0173A']); },
    gold(g, r) {
      glow(g, r, 'rgba(255,214,80,.75)');
      stem(g, r, -1);
      roseHead(g, r, ['#FFF6C8', '#FFD24A', '#E8A800', '#B47F00']);
      star(g, r * 0.75, -r * 0.7, r * 0.3, '#FFF'); star(g, -r * 0.8, r * 0.1, r * 0.2, '#FFF6C8'); star(g, r * 0.2, -r * 1.05, r * 0.16, '#FFE27A');
    },
    tulip(g, r) {
      stem(g, r, -1);
      const gr = g.createLinearGradient(0, -r, 0, r * 0.8); gr.addColorStop(0, '#FFB27A'); gr.addColorStop(1, '#E8405E');
      g.fillStyle = '#D6345A';
      g.beginPath(); g.ellipse(-r * 0.32, -r * 0.05, r * 0.36, r * 0.66, -0.25, 0, TAU); g.ellipse(r * 0.32, -r * 0.05, r * 0.36, r * 0.66, 0.25, 0, TAU); g.fill();
      g.fillStyle = gr; g.beginPath();
      g.moveTo(-r * 0.58, -r * 0.15); g.quadraticCurveTo(-r * 0.68, r * 0.72, 0, r * 0.72); g.quadraticCurveTo(r * 0.68, r * 0.72, r * 0.58, -r * 0.15);
      g.lineTo(r * 0.4, -r * 0.78); g.lineTo(r * 0.17, -r * 0.28); g.lineTo(0, -r * 0.88); g.lineTo(-r * 0.17, -r * 0.28); g.lineTo(-r * 0.4, -r * 0.78); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = Math.max(1, r * 0.06); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-r * 0.28, r * 0.45); g.quadraticCurveTo(-r * 0.38, 0, -r * 0.22, -r * 0.3); g.stroke();
    },
    sunflower(g, r) {
      stem(g, r, 1);
      ring(g, 16, r * 0.15, r * 0.4, r * 0.6, 0.2, '#F2A900');
      ring(g, 16, r * 0.15, r * 0.4, r * 0.58, 0, '#FFCE2E');
      g.fillStyle = radial(g, r * 0.42, '#8A5A2B', '#5A3519'); g.beginPath(); g.arc(0, 0, r * 0.42, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,220,140,.35)';
      for (let i = 0; i < 26; i++) { const a = i * 2.4, d = r * 0.38 * Math.sqrt(i / 26); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.035, 0, TAU); g.fill(); }
    },
    daisy(g, r) {
      stem(g, r, -1);
      ring(g, 14, r * 0.12, r * 0.4, r * 0.52, 0, '#FFFFFF', '#E4DCEE', 0.8);
      g.fillStyle = radial(g, r * 0.26, '#FFE27A', '#F2A900'); g.beginPath(); g.arc(0, 0, r * 0.26, 0, TAU); g.fill();
    },
    lily(g, r) {
      stem(g, r, 1);
      const gr = g.createRadialGradient(0, 0, r * 0.05, 0, 0, r * 0.95); gr.addColorStop(0, '#F06292'); gr.addColorStop(0.45, '#FFC1D9'); gr.addColorStop(1, '#FFF5F9');
      pointed(g, 6, r * 0.95, r * 0.32, 0.26, gr, 'rgba(220,110,150,.35)');
      g.fillStyle = '#C2185B';
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + 0.5, d = r * (0.22 + (i % 3) * 0.08); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.03, 0, TAU); g.fill(); }
      g.strokeStyle = '#9CCC65'; g.lineWidth = Math.max(1, r * 0.04);
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.45; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); g.stroke();
        g.fillStyle = '#E65100'; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.07, r * 0.035, a, 0, TAU); g.fill(); }
    },
    poppy(g, r) {
      stem(g, r, -1);
      ring(g, 4, r * 0.48, r * 0.46, r * 0.42, 0.35, radial(g, r, '#FF8A65', '#F4511E', '#C62828'));
      g.strokeStyle = 'rgba(120,0,0,.25)'; g.lineWidth = 1;
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75); g.stroke(); }
      g.fillStyle = '#2B1B1B'; g.beginPath(); g.arc(0, 0, r * 0.2, 0, TAU); g.fill();
      g.fillStyle = '#4A3A6A'; for (let i = 0; i < 10; i++) { const a = i * TAU / 10; g.beginPath(); g.arc(Math.cos(a) * r * 0.27, Math.sin(a) * r * 0.27, r * 0.04, 0, TAU); g.fill(); }
    },
    peony(g, r) {
      stem(g, r, 1);
      ring(g, 8, r * 0.42, r * 0.4, r * 0.5, 0, radial(g, r, '#FFE0EC', '#F9A8C9', '#F07AA8'));
      ring(g, 7, r * 0.36, r * 0.34, r * 0.32, 0.4, '#F48FB1');
      ring(g, 6, r * 0.27, r * 0.25, r * 0.16, 0.15, '#EC6E9C');
      g.fillStyle = '#E0578C'; g.beginPath(); g.arc(0, 0, r * 0.16, 0, TAU); g.fill();
    },
    bluebell(g, r) {
      g.save(); g.strokeStyle = '#4E9A55'; g.lineWidth = Math.max(1.5, r * 0.1); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-r * 0.1, r * 1.5); g.quadraticCurveTo(-r * 0.2, -r * 0.6, r * 0.55, -r * 0.75); g.stroke(); g.restore();
      const bell = (x, y, s, rot) => {
        g.save(); g.translate(x, y); g.rotate(rot);
        const gr = g.createLinearGradient(0, -s, 0, s); gr.addColorStop(0, '#B6C2FF'); gr.addColorStop(1, '#5C6BD8');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-s * 0.45, -s * 0.6);
        g.quadraticCurveTo(-s * 0.55, s * 0.3, -s * 0.75, s * 0.75);
        for (let i = 0; i < 4; i++) { const x0 = -s * 0.75 + i * s * 0.375; g.quadraticCurveTo(x0 + s * 0.19, s * 0.5, x0 + s * 0.375, s * 0.75); }
        g.quadraticCurveTo(s * 0.55, s * 0.3, s * 0.45, -s * 0.6); g.quadraticCurveTo(0, -s * 0.85, -s * 0.45, -s * 0.6); g.fill();
        g.restore();
      };
      bell(-r * 0.28, -r * 0.05, r * 0.55, 0.15); bell(r * 0.45, -r * 0.3, r * 0.45, -0.2); bell(r * 0.05, r * 0.55, r * 0.42, 0.3);
    },
    orchid(g, r) {
      glow(g, r, 'rgba(200,140,255,.6)');
      stem(g, r, 1);
      pointed(g, 3, r * 0.92, r * 0.25, 0, '#E3C4FF');
      ring(g, 2, r * 0.42, r * 0.38, r * 0.42, Math.PI / 2, radial(g, r, '#F3E2FF', '#C77DFF', '#9D4EDD'));
      g.fillStyle = '#7B2CBF'; g.beginPath(); g.ellipse(0, r * 0.32, r * 0.26, r * 0.3, 0, 0, TAU); g.fill();
      g.fillStyle = '#FFD54F'; g.beginPath(); g.ellipse(0, r * 0.08, r * 0.1, r * 0.13, 0, 0, TAU); g.fill();
      star(g, -r * 0.85, -r * 0.6, r * 0.2, '#FFFFFF');
    },
    lotus(g, r) {
      glow(g, r, 'rgba(255,150,200,.6)');
      stem(g, r, -1);
      const gr = g.createLinearGradient(0, -r, 0, r * 0.4); gr.addColorStop(0, '#FF6F9C'); gr.addColorStop(1, '#FFE3EC');
      g.save(); g.translate(0, r * 0.4);
      [-1.15, -0.6, 0.6, 1.15].forEach(a => { g.save(); g.rotate(a); pointed(g, 1, r * 0.95, r * 0.34, 0, gr, 'rgba(220,80,130,.35)'); g.restore(); });
      [-0.3, 0.3, 0].forEach(a => { g.save(); g.rotate(a); pointed(g, 1, r * 1.1, r * 0.36, 0, gr, 'rgba(220,80,130,.35)'); g.restore(); });
      g.restore();
      star(g, r * 0.8, -r * 0.7, r * 0.2, '#FFFFFF');
    },
    thorn(g, r) {
      glow(g, r, 'rgba(255,90,90,.28)');
      g.save(); g.rotate(-0.5);
      g.strokeStyle = '#5B3A29'; g.lineWidth = Math.max(2, r * 0.16); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-r * 1.05, r * 0.15); g.quadraticCurveTo(0, -r * 0.25, r * 1.05, r * 0.05); g.stroke();
      g.fillStyle = '#3B2418';
      const spikes = [[-0.75, 1], [-0.4, -1], [-0.05, 1], [0.3, -1], [0.65, 1]];
      for (const [k, s] of spikes) {
        const x = k * r, y = -0.1 * r + Math.abs(k) * 0.12 * r;
        g.beginPath(); g.moveTo(x - r * 0.1, y); g.lineTo(x + r * 0.06, y - s * r * 0.42); g.lineTo(x + r * 0.12, y); g.closePath(); g.fill();
      }
      g.fillStyle = '#7A8A4A'; g.save(); g.translate(r * 0.5, -r * 0.08); g.rotate(-0.9);
      g.beginPath(); g.ellipse(r * 0.2, 0, r * 0.25, r * 0.1, 0, 0, TAU); g.fill(); g.restore();
      g.restore();
    }
  };

  function sprite(kind, r) {
    const key = kind + '|' + Math.round(r * 10);
    let s = spriteCache.get(key);
    if (s) return s;
    const S = Math.ceil(r * (kind === 'logo' ? 4.8 : 3.6) * DPR);
    s = document.createElement('canvas'); s.width = S; s.height = S;
    const g = s.getContext('2d');
    g.translate(S / 2, S / 2); g.scale(DPR, DPR);
    (DRAW[kind] || DRAW.rose)(g, r);
    s.cssSize = S / DPR;
    spriteCache.set(key, s);
    return s;
  }
  function drawSprite(kind, r, x, y, rot, scale, alpha) {
    const s = sprite(kind, r), z = s.cssSize * (scale || 1);
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    if (alpha !== undefined && alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
    ctx.drawImage(s, -z / 2, -z / 2, z, z);
    ctx.restore();
  }
  function drawLegend() {
    document.querySelectorAll('.cg-legend canvas').forEach(c => {
      const d = Math.min(2.5, window.devicePixelRatio || 1), kind = c.dataset.k;
      const pw = kind === "logo" ? 38 : 34, ph = 34;
      c.width = pw * d; c.height = ph * d;
      const g = c.getContext('2d');
      if (kind.startsWith('clock')) { g.translate(pw * d / 2, ph * d / 2 + 1 * d); g.scale(d, d); DRAW[kind](g, 12); return; }
      if (kind === 'logo') { g.translate(pw * d / 2, ph * d / 2); g.scale(d, d); DRAW.logo(g, 10.5); return; }
      g.translate(pw * d / 2, ph * d / 2 - 2 * d); g.scale(d, d); g.scale(0.85, 0.85);
      DRAW[kind](g, 11);
    });
  }

  const PCT = v => (Math.round(v) / 10).toFixed(1).replace(/\.0$/, '').replace('.', ',') + '%';
  // პატარა ნიშანი ყვავილზე: რამდენი ქულაა (+2 / +5 / +10 / −10)
  const BADGE = { normal: ['#6B6F80'], rare: ['#C8233F'], logo: ['#E0578C'], gold: ['#C98A00'], thorn: ['#C0392B'], time: ['#1F8A70'] };
  function ptsBadge(type, x, y, alpha, bonus) {
    const b = BADGE[type]; if (!b) return;
    const v = C.POINTS[type], txt = type === 'time' ? '+' + bonus + 'წ' : (v < 0 ? '−' : '') + PCT(Math.abs(v));
    const fs = Math.max(10, Math.round(R * 0.5));
    ctx.save(); if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = `800 ${fs}px "Noto Sans Georgian", system-ui, sans-serif`;
    const w = Math.max(fs * 1.5, ctx.measureText(txt).width + fs * 0.7), h = fs * 1.35;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = b[0]; ctx.stroke();
    ctx.fillStyle = b[0]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5);
    ctx.restore();
  }
  function logoRays(x, y, now, alpha) {
    const n = 12, rIn = R * 1.6, rOut = R * 4, a0 = now / 1400;
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = 0.5 * (alpha ?? 1);
    const gr = ctx.createRadialGradient(0, 0, rIn * .5, 0, 0, rOut);
    gr.addColorStop(0, 'rgba(255,214,60,.95)'); gr.addColorStop(1, 'rgba(255,214,60,0)');
    ctx.fillStyle = gr; ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n; ctx.moveTo(Math.cos(a - .1) * rIn, Math.sin(a - .1) * rIn); ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut); ctx.lineTo(Math.cos(a + .1) * rIn, Math.sin(a + .1) * rIn); }
    ctx.fill(); ctx.restore();
  }

  /* ═════════════ ფონი: პასტელური ცა და ბაღი ═════════════ */
  function buildBackground() {
    const b = document.createElement('canvas'); b.width = cv.width; b.height = cv.height;
    const g = b.getContext('2d'); g.scale(DPR, DPR);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#BFE3F8'); sky.addColorStop(0.45, '#E4EEFB'); sky.addColorStop(0.72, '#F9E6F1'); sky.addColorStop(1, '#FFF1E2');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // მზე
    const sx = W * 0.82, sy = H * 0.13, sr = Math.min(W, H) * 0.09;
    const sun = g.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 3.2);
    sun.addColorStop(0, 'rgba(255,246,214,1)'); sun.addColorStop(0.3, 'rgba(255,236,190,.55)'); sun.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = sun; g.beginPath(); g.arc(sx, sy, sr * 3.2, 0, TAU); g.fill();
    g.fillStyle = '#FFF7DA'; g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();
    // შორეული ბორცვები
    const hill = (y0, amp, color, ph) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) g.lineTo(x, y0 - amp * (0.6 + 0.4 * Math.sin(x / W * 4.2 + ph)) - amp * 0.3 * Math.sin(x / W * 9 + ph * 2));
      g.lineTo(W, H); g.closePath(); g.fill();
    };
    hill(groundY - BH * 0.55, H * 0.05, '#CFE7D2', 0.4);
    hill(groundY - BH * 0.2, H * 0.035, '#B5DDB9', 2.1);
    // ბაღის ბალახი
    const gr = g.createLinearGradient(0, groundY - 10, 0, H);
    gr.addColorStop(0, '#9ED39F'); gr.addColorStop(1, '#6DB27A');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) g.lineTo(x, groundY + 4 * Math.sin(x * 0.05));
    g.lineTo(W, H); g.closePath(); g.fill();
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.lineCap = 'round';
    for (let i = 0; i < W / 3; i++) {                              // ბალახის ღეროები
      const x = rnd() * W, y = groundY + rnd() * (H - groundY), h = 5 + rnd() * 9;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(70,140,80,.55)' : 'rgba(150,210,140,.7)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - h * 0.6, x + (rnd() - 0.5) * 6, y - h); g.stroke();
    }
    const tiny = ['#FFFFFF', '#FFC1D9', '#FFE27A', '#C9B6FF', '#FF9E9E'];
    for (let i = 0; i < W / 14; i++) {                             // პატარა მინდვრის ყვავილები
      const x = rnd() * W, y = groundY + 6 + rnd() * (H - groundY - 6), s = 1.6 + rnd() * 1.8;
      g.fillStyle = tiny[i % tiny.length];
      for (let k = 0; k < 5; k++) { const a = k * TAU / 5; g.beginPath(); g.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.8, 0, TAU); g.fill(); }
      g.fillStyle = '#F2A900'; g.beginPath(); g.arc(x, y, s * 0.6, 0, TAU); g.fill();
    }
    return b;
  }
  const clouds = [];
  function initClouds() {
    clouds.length = 0;
    for (let i = 0; i < 4; i++) clouds.push({ x: Math.random(), y: 0.08 + Math.random() * 0.32, s: 0.7 + Math.random() * 0.6, v: 0.004 + Math.random() * 0.006 });
  }
  function drawCloud(x, y, s) {
    const u = Math.min(W, H) * 0.06 * s;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.arc(x, y, u, 0, TAU); ctx.arc(x + u * 1.1, y - u * 0.45, u * 1.2, 0, TAU); ctx.arc(x + u * 2.3, y, u * 0.95, 0, TAU);
    ctx.ellipse(x + u * 1.1, y + u * 0.35, u * 2.1, u * 0.6, 0, 0, TAU); ctx.fill();
  }

  /* ═════════════ კალათა ═════════════ */
  const weave = { canvas: null, key: '' };
  function wicker(w, h) {                                           // წნული ტექსტურა (ერთხელ იხატება)
    const key = Math.round(w) + 'x' + Math.round(h) + '@' + DPR;
    if (weave.key === key) return weave.canvas;
    const c = document.createElement('canvas'); c.width = Math.ceil(w * DPR); c.height = Math.ceil(h * DPR);
    const g = c.getContext('2d'); g.scale(DPR, DPR);
    const base = g.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, '#B57A3C'); base.addColorStop(0.5, '#E2AE68'); base.addColorStop(1, '#A86C30');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const rows = 6, rh = h / rows, cw = w / 9;
    for (let r = 0; r < rows; r++) {
      for (let k = -1; k < 10; k++) {
        const x = k * cw + (r % 2 ? cw / 2 : 0), y = r * rh;
        const gg = g.createLinearGradient(x, y, x, y + rh);
        gg.addColorStop(0, 'rgba(255,235,190,.55)'); gg.addColorStop(0.5, 'rgba(255,220,160,.1)'); gg.addColorStop(1, 'rgba(90,50,15,.35)');
        g.fillStyle = gg; g.beginPath(); g.ellipse(x + cw / 2, y + rh / 2, cw * 0.52, rh * 0.42, 0, 0, TAU); g.fill();
      }
      g.strokeStyle = 'rgba(90,50,15,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, r * rh); g.lineTo(w, r * rh); g.stroke();
    }
    g.strokeStyle = 'rgba(80,45,12,.3)'; g.lineWidth = 1.2;
    for (let k = 0; k <= 9; k++) { g.beginPath(); g.moveTo(k * cw, 0); g.lineTo(k * cw, h); g.stroke(); }
    weave.canvas = c; weave.key = key;
    return c;
  }
  function bodyPath(x, y, w, h) {
    const ry = w * 0.12;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.ellipse(x, y, w / 2, ry, 0, Math.PI, 0, true);             // რკალის წინა ნახევარი
    ctx.bezierCurveTo(x + w * 0.5, y + h * 0.55, x + w * 0.42, y + h, x + w * 0.3, y + h);
    ctx.lineTo(x - w * 0.3, y + h);
    ctx.bezierCurveTo(x - w * 0.42, y + h, x - w * 0.5, y + h * 0.55, x - w / 2, y);
    ctx.closePath();
  }
  // back: კალათის შიგნით (ყვავილებამდე); front: კალათის წინა კედელი (ყვავილების შემდეგ)
  function basketBack(x, y, w) {
    const ry = w * 0.12;
    ctx.save();
    ctx.fillStyle = 'rgba(60,90,50,.22)';
    ctx.beginPath(); ctx.ellipse(x, groundY + BH * 0.15, w * 0.46, w * 0.07, 0, 0, TAU); ctx.fill();
    const g = ctx.createLinearGradient(0, y - ry, 0, y + ry);
    g.addColorStop(0, '#7A4A1E'); g.addColorStop(1, '#5A3412');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, w / 2, ry, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#C98E4C'; ctx.lineWidth = w * 0.05;
    ctx.beginPath(); ctx.ellipse(x, y, w / 2 - w * 0.02, ry - w * 0.01, 0, Math.PI, TAU); ctx.stroke();
    ctx.restore();
  }
  function basketFront(x, y, w, h) {
    ctx.save();
    bodyPath(x, y, w, h); ctx.save(); ctx.clip();
    ctx.drawImage(wicker(w, h + w * 0.12), x - w / 2, y - w * 0.12, w, h + w * 0.12);
    const sh = ctx.createLinearGradient(0, y, 0, y + h);
    sh.addColorStop(0, 'rgba(60,30,5,.35)'); sh.addColorStop(0.25, 'rgba(60,30,5,0)'); sh.addColorStop(1, 'rgba(60,30,5,.25)');
    ctx.fillStyle = sh; ctx.fillRect(x - w / 2, y - w * 0.12, w, h + w * 0.2);
    ctx.restore();
    // წინა ნაპირი: დაწნული თოკი
    const ry = w * 0.12, lw = w * 0.075;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#B8793A'; ctx.lineWidth = lw * 1.15;
    ctx.beginPath(); ctx.ellipse(x, y, w / 2, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = '#E9B877'; ctx.lineWidth = lw * 0.75;
    ctx.beginPath(); ctx.ellipse(x, y - lw * 0.12, w / 2, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,70,25,.55)'; ctx.lineWidth = 1.2;
    for (let a = 0.12; a < Math.PI; a += 0.19) {
      const px = x + Math.cos(a) * w / 2, py = y + Math.sin(a) * ry;
      ctx.beginPath(); ctx.moveTo(px - lw * 0.3, py - lw * 0.35); ctx.lineTo(px + lw * 0.3, py + lw * 0.35); ctx.stroke();
    }
    // ვარდისფერი ლენტი
    const bx = x + w * 0.3, by = y + ry * 0.75;
    ctx.fillStyle = '#F48FB1';
    ctx.beginPath(); ctx.ellipse(bx - w * 0.07, by, w * 0.075, w * 0.045, -0.4, 0, TAU); ctx.ellipse(bx + w * 0.07, by, w * 0.075, w * 0.045, 0.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx - w * 0.01, by); ctx.lineTo(bx - w * 0.06, by + w * 0.13); ctx.lineTo(bx - w * 0.02, by + w * 0.12); ctx.lineTo(bx + w * 0.01, by);
    ctx.lineTo(bx + w * 0.05, by + w * 0.12); ctx.lineTo(bx + w * 0.08, by + w * 0.11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#E0578C'; ctx.beginPath(); ctx.arc(bx, by, w * 0.025, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* ═════════════ თამაშის მდგომარეობა ═════════════ */
  const G = {
    state: 'idle', run: null, seconds: 45, flowers: [], next: 0, live: [], t: 0, t0: 0,
    x: 0.5, target: 0.5, keyL: false, keyR: false, samples: [], lastS: null,
    score: 0, caught: 0, combo: 0, pile: [], parts: [], floats: [], fallen: [], toHud: [], end: 30, bonus: 0,
    shake: 0, squash: 0, flash: 0, phaseShown: 0, lastSec: -1, endT: 0, endFrom: 0.5, home: null
  };
  const deco = [];                                                   // საწყის ეკრანზე ნელა ცვივა

  function pileSlot(k) {
    let seed = (k + 1) * 9301 + 49297;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const level = Math.sqrt(k + 1) * 0.085;                       // რაც მეტია, მით მაღლა იზრდება თაიგული
    const spread = 0.36 - Math.min(0.12, level * 0.12);
    const xo = (rnd() * 2 - 1) * spread;
    const mound = level * (1 - Math.pow(xo / 0.5, 2) * 0.9);
    return { xo, yo: 0.05 - mound, rot: xo * 1.5 + (rnd() - 0.5) * 0.7, sc: 0.72 + rnd() * 0.16 };
  }

  function resetGame() {
    Object.assign(G, { flowers: [], next: 0, live: [], t: 0, x: 0.5, target: 0.5, samples: [], lastS: null, score: 0, caught: 0, combo: 0,
      pile: [], parts: [], floats: [], fallen: [], toHud: [], end: G.seconds, bonus: 0, shake: 0, squash: 0, flash: 0, phaseShown: 0, lastSec: -1, endT: 0, taunted: false });
    const tn = $('taunt'); if (tn) tn.classList.remove('on');
    setScore(0); setTime(G.seconds, 1);
  }
  function setScore(v, dir) {
    const b = $('score'); b.textContent = PCT(v);
    if (dir) { b.classList.remove('up', 'down'); void b.offsetWidth; b.classList.add(dir > 0 ? 'up' : 'down'); }
  }
  function setTime(sec, frac) {
    $('time').textContent = Math.max(0, Math.ceil(sec));
    $('timeBar').style.transform = `scaleX(${clamp(frac, 0, 1)})`;
    $('hudTime').classList.toggle('hurry', sec <= 5 && G.state === 'play');
  }
  function banner(text) {
    const b = $('banner'); b.textContent = text; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  }

  /* ---------- მართვა ---------- */
  const xFromEvent = e => { const r = cv.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
  let pDown = false;
  cv.addEventListener('pointerdown', e => {
    pDown = true; try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    G.target = xFromEvent(e); e.preventDefault();
  });
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || pDown) G.target = xFromEvent(e); });
  const up = () => { pDown = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  stage.addEventListener('touchmove', e => { if (G.state === 'play' || G.state === 'count' || G.state === 'pause') e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { G.keyL = true; e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { G.keyR = true; e.preventDefault(); }
    if ((e.key === ' ' || e.key === 'Enter') && G.state === 'idle' && $('ovStart').classList.contains('on') && document.activeElement === document.body) { e.preventDefault(); start(); }
  });
  addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') G.keyL = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') G.keyR = false;
  });
  addEventListener('blur', () => { G.keyL = G.keyR = false; pDown = false; });

  const LO = C.BASKET_W / 2, HI = 1 - C.BASKET_W / 2;
  function moveBasket(dt) {
    const maxStep = C.VMAX * 0.96 * dt;                            // სერვერი ამაზე სწრაფ მოძრაობას არ მიიღებს
    const kd = (G.keyR ? 1 : 0) - (G.keyL ? 1 : 0);
    let nx;
    if (kd) { nx = G.x + kd * maxStep; G.target = clamp(nx, LO, HI); }
    else {
      const diff = clamp(G.target, LO, HI) - G.x;
      nx = G.x + clamp(diff * Math.min(1, dt * 20), -maxStep, maxStep);
    }
    G.x = Math.round(clamp(nx, LO, HI) * 1e4) / 1e4;
  }

  /* ---------- ეფექტები ---------- */
  const COLORS = { rose: '#F0587B', tulip: '#FF8A65', sunflower: '#FFCE2E', daisy: '#FFFFFF', lily: '#F8A5C2', poppy: '#F4511E', peony: '#F48FB1',
    bluebell: '#8C9AF0', logo: '#F48FB1', orchid: '#C77DFF', lotus: '#FF8FB1', gold: '#FFD24A', thorn: '#6B4A35', hwhite: '#FFFFFF', hred: '#E8354F', hgold: '#FFD24A' };
  function burst(x, y, color, n, big) {
    if (reduce) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3, v = (big ? 160 : 110) * (0.4 + Math.random());
      G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.5 + Math.random() * 0.4, color: Math.random() < 0.3 ? '#FFFFFF' : color,
        s: R * (0.08 + Math.random() * 0.12), star: big && Math.random() < 0.6 });
    }
  }
  function floatText(x, y, text, color) { G.floats.push({ x, y, text, color, life: 0 }); }

  /* ---------- თამაშის დაწყება ---------- */
  async function start() {
    if (G.state === 'count' || G.state === 'play' || G.state === 'pause' || G.busy) return;
    G.busy = true; $('startBtn').disabled = true;
    try {
      Sfx.tap();
      const d = await api('/api/catch/start', {});
      G.run = d.run; G.seconds = d.seconds;
      resetGame();
      G.flowers = K.schedule(d.seed, d.seconds, d.odds);
      $('ovStart').classList.remove('on'); $('ovResult').classList.remove('on');
      stage.classList.remove('idle');
      G.state = 'count';
      const cnt = $('count');
      const seq = [3, 2, 1];
      for (let i = 0; i < seq.length; i++) {
        setTimeout(() => { cnt.innerHTML = `<span>${seq[i]}</span>`; Sfx.count(seq[i]); }, i * 900);
      }
      setTimeout(() => {
        cnt.innerHTML = '<span class="go">დაიჭირე! 🌸</span>'; Sfx.chime();
        G.state = 'play'; G.t0 = performance.now(); G.prevT = 0;
        G.samples = [[0, G.x]]; G.lastS = [0, G.x];
        setTimeout(() => { cnt.innerHTML = ''; }, 800);
      }, seq.length * 900);
    } catch (e) { toast(e.message); stage.classList.add('idle'); $('ovStart').classList.add('on'); }
    finally { G.busy = false; $('startBtn').disabled = false; }
  }
  $('startBtn').addEventListener('click', start);

  /* ---------- ერთი კადრი თამაშში ---------- */
  function stepPlay(now) {
    const t = Math.round(now - G.t0) / 1000;
    const dt = Math.min(0.1, Math.max(0, t - G.prevT)); G.prevT = t;
    moveBasket(dt);
    // ახალი ყვავილები
    while (G.next < G.flowers.length && G.flowers[G.next].t <= t) { G.live.push({ f: G.flowers[G.next], done: false }); G.next++; }
    // დაჭერის შემოწმება (სერვერზეც ზუსტად ასე მოწმდება)
    let decided = false;
    const due = G.live.filter(L => !L.done && t >= K.arrival(L.f)).sort((a, b) => K.arrival(a.f) - K.arrival(b.f));
    for (const L of due) {
      const ta = K.arrival(L.f);
      L.done = true; decided = true;
      if (ta > G.end + 0.05 || t - ta > 0.25) { L.missed = true; continue; }
      const p = K.posAt(L.f, t);
      if (Math.abs(p.x - G.x) <= CATCH_HALF) onCatch(L, p); else { L.missed = true; if (L.f.type !== 'thorn') G.combo = 0; }
    }
    G.live = G.live.filter(L => !L.caught);
    const final = t >= G.end;
    // ტრაექტორიის ჩანაწერი
    const ls = G.lastS;
    if (t <= ls[0]) ls[1] = G.x;                                  // იგივე მილიწამი — ბოლო ჩანაწერს ვაახლებთ
    else if (decided || final || Math.abs(G.x - ls[1]) > 0.0015 || t - ls[0] >= 0.2) { G.lastS = [t, G.x]; G.samples.push(G.lastS); }
    // ფაზები
    const third = G.seconds / 3;
    if (G.phaseShown === 0 && t >= third) { G.phaseShown = 1; banner('⚡ უფრო სწრაფად!'); Sfx.whoosh(); }
    if (G.phaseShown === 1 && t >= third * 2) { G.phaseShown = 2; banner('🔥 მაქსიმალური სიჩქარე!'); Sfx.whoosh(); }
    if (!G.taunted && t >= G.seconds - C.STORM) { G.t = t; taunt(now); return; }
    const left = G.end - t;
    const sec = Math.ceil(left);
    if (sec !== G.lastSec) { G.lastSec = sec; if (sec <= 5 && sec > 0) Sfx.tick(0, true); }
    setTime(left, left / G.seconds);
    G.t = t;
    if (final) finish();
  }

  /* ბოლო 10 წამი: თამაში ჩერდება, ეკრანი იბინდება, დამცინავი სმაილი + ფრაზა, მერე „ეკლების წვიმა“ */
  const FACES = {
    smirk: '<defs><radialGradient id="tnG" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#FFE97A"/><stop offset=".7" stop-color="#FFC53D"/><stop offset="1" stop-color="#F29D0B"/></radialGradient></defs><circle cx="60" cy="60" r="52" fill="url(#tnG)" stroke="#D98200" stroke-width="2"/><path d="M30 40q10-9 22-3" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M70 34q11-4 20 6" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M33 54q8-6 16 0" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="80" cy="54" rx="7" ry="8.5" fill="#4A2606"/><circle cx="82.5" cy="51" r="2.6" fill="#fff"/><path d="M36 76q22 20 50-4" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M66 82q8 18 18 4q-6-6-18-4z" fill="#F2557A" stroke="#4A2606" stroke-width="3" stroke-linejoin="round"/><ellipse cx="26" cy="68" rx="8" ry="5" fill="#FF8A7A" opacity=".55"/><ellipse cx="94" cy="68" rx="8" ry="5" fill="#FF8A7A" opacity=".55"/>',
    tired: '<defs><radialGradient id="tnG" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#FFE97A"/><stop offset=".7" stop-color="#FFC53D"/><stop offset="1" stop-color="#F29D0B"/></radialGradient></defs><circle cx="60" cy="60" r="52" fill="url(#tnG)" stroke="#D98200" stroke-width="2"/><path d="M28 44l18 5M92 44l-18 5" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M30 58q8 6 16 0M74 58q8 6 16 0" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="60" cy="86" rx="12" ry="10" fill="#7A2E10" stroke="#4A2606" stroke-width="4"/><path d="M52 90q8-5 16 0" stroke="#F2557A" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M98 22q-9 14 0 20q9-6 0-20z" fill="#7CC8F5" stroke="#3E8FC4" stroke-width="2"/><path d="M14 52q4-6 8 0" stroke="#7CC8F5" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M22 96c6-2 10 0 12 4M8 86c4 0 7 2 8 5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>',
    angry: '<defs><radialGradient id="tnA" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#FFB07A"/><stop offset=".65" stop-color="#F25C3B"/><stop offset="1" stop-color="#C62828"/></radialGradient></defs><circle cx="60" cy="60" r="52" fill="url(#tnA)" stroke="#9C1C1C" stroke-width="2"/><path d="M28 38l22 12M92 38l-22 12" stroke="#4A0E0E" stroke-width="5" fill="none" stroke-linecap="round" stroke-width="6"/><ellipse cx="42" cy="60" rx="6" ry="6.5" fill="#4A0E0E"/><ellipse cx="78" cy="60" rx="6" ry="6.5" fill="#4A0E0E"/><circle cx="43.5" cy="58" r="1.8" fill="#fff"/><circle cx="79.5" cy="58" r="1.8" fill="#fff"/><path d="M38 92q22-18 44 0" stroke="#4A0E0E" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M86 14q6 4 2 9t2 9M100 20q6 4 2 9t2 9" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/><path d="M84 66l6 6M90 66l-6 6M87 62v14M80 69h14" stroke="#7A1010" stroke-width="2.6" stroke-linecap="round" opacity=".6"/>',
    devil: '<defs><radialGradient id="tnG" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#FFE97A"/><stop offset=".7" stop-color="#FFC53D"/><stop offset="1" stop-color="#F29D0B"/></radialGradient></defs><circle cx="60" cy="60" r="52" fill="url(#tnG)" stroke="#D98200" stroke-width="2"/><path d="M22 22l8 22 14-12zM98 22l-8 22-14-12z" fill="#E53950" stroke="#9C1C2E" stroke-width="2" stroke-linejoin="round"/><path d="M30 42l20 8M90 42l-20 8" stroke="#4A2606" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="42" cy="58" rx="6" ry="7" fill="#4A2606"/><ellipse cx="78" cy="58" rx="6" ry="7" fill="#4A2606"/><circle cx="44" cy="55.5" r="2" fill="#fff"/><circle cx="80" cy="55.5" r="2" fill="#fff"/><path d="M30 74q30 30 60 0z" fill="#fff" stroke="#4A2606" stroke-width="4" stroke-linejoin="round"/><path d="M38 78h44" stroke="#4A2606" stroke-width="2"/>'
  };
  const TAUNTS = [
    ['smirk', 'ახლა ეკლებს გამოვუშვებ! რა გეგონა, გაგვაკოტრებდი?'],
    ['smirk', 'ამდენი ფასდაკლება? არა, ძვირფასო — ეკლები!'],
    ['smirk', 'კარგი იყო, ხომ? ახლა ნახე ეკლების წვიმა!'],
    ['tired', 'მოიცა, ამომასუნთქე… ახლა ნახე, რას გიზამ!'],
    ['tired', 'უჰ, გამაწვალე… კარგი, ახლა ეკლების ჯერია!'],
    ['tired', 'სულ ამომხადე! ცოტა დავისვენებ და… ეკლები!'],
    ['angry', 'ეკლები, ჩქარა!'],
    ['angry', 'ეს რა ამბავია?! ეკლებო, ჩქარა!'],
    ['angry', 'გეყოფა! ახლა ეკლებთან გექნება საქმე!'],
    ['devil', 'ეგრე იოლად ვერ გაგვძარცვავ! ეკლებო, წინ!'],
    ['devil', 'ფიქრობდი, ასე გაგრძელდებოდა? ჰაჰა, ეკლები მოდის!'],
    ['devil', 'ბიზნესი ბიზნესია — ფასდაკლების უკან დაბრუნების დროა!']
  ];
  function taunt(now) {
    G.taunted = true; G.state = 'pause';
    const el = $('taunt'), i = Math.floor(Math.random() * TAUNTS.length);
    if (el) { el.querySelector('.tn-face').innerHTML = FACES[TAUNTS[i][0]]; el.querySelector('.tn-txt').textContent = TAUNTS[i][1]; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
    Sfx.whoosh();
    const ms = 3600;
    setTimeout(() => {
      if (G.state !== 'pause') return;
      if (el) el.classList.remove('on');
      G.t0 += performance.now() - now;                            // თამაშის საათი პაუზის დროს გაჩერებულია
      G.state = 'play';
      banner('🌵 ეკლების წვიმა!');
    }, ms);
  }

  function onCatch(L, p) {
    const f = L.f, px = p.x * W, py = p.y * H;
    L.caught = true;
    const pts = C.POINTS[f.type];
    G.score = Math.max(0, G.score + pts);
    setScore(G.score, pts);
    if (f.type === 'time') {                                       // საათი: დრო ემატება
      const add = Math.min(f.bonus, G.seconds + C.MAX_BONUS - G.end);
      G.end += add; G.bonus += add; G.lastSec = -1;
      floatText(px, rimY - R * 1.2, `+${add} წმ`, '#1F8A70');
      burst(px, rimY - R * 0.3, '#5FD3B0', 14, true);
      G.toHud.push({ kind: f.kind, x: px, y: py, t: 0 });
      Sfx.clock();
      const b = $('time'); b.classList.remove('up'); void b.offsetWidth; b.classList.add('up');
      return;
    }
    if (f.type === 'thorn') {
      G.combo = 0; G.shake = 1; G.flash = 1;
      floatText(px, rimY - R, '−' + PCT(Math.abs(C.POINTS.thorn)), '#D64545');
      burst(px, rimY, '#8A5A44', 10, false);
      Sfx.ouch();
      if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {}
      // ეკალი კალათიდან გადმოხტება და ძირს ვარდება
      G.fallen.push({ kind: 'thorn', x: px, y: rimY - R * 0.5, vx: (Math.random() < 0.5 ? -1 : 1) * 120, vy: -260, rot: 0, vr: 6, life: 0, bounce: true });
      return;
    }
    G.caught++; G.combo++;
    G.squash = 1;
    const slot = pileSlot(G.pile.length);
    G.pile.push({ kind: f.kind, slot, from: { x: px, y: py, rot: f.spin * G.t * 1.2 }, t: 0 });
    floatText(px, rimY - R * 1.2, '+' + PCT(pts), f.type === 'logo' ? '#E0578C' : f.type === 'gold' ? '#E0A800' : f.type === 'rare' ? '#D6336C' : '#5B6070');
    if (f.type === 'logo') { banner('სუკულა! +1% 🌟'); burst(px, rimY - R, '#FFD24A', 16, true); burst(px, rimY - R, '#C77DFF', 12, true); Sfx.reveal(); }
    burst(px, rimY - R * 0.2, COLORS[f.kind] || '#F48FB1', f.type === 'normal' ? 9 : 18, f.type !== 'normal');
    if (f.type === 'normal') Sfx.pop(Math.min(7, G.combo - 1)); else { Sfx.pop(Math.min(7, G.combo)); Sfx.sparkle(); }
    if (G.combo > 0 && G.combo % 5 === 0) floatText(W / 2, H * 0.32, `${G.combo} ზედიზედ! ✨`, '#5E3B9E');
  }

  /* ---------- დასასრული ---------- */
  async function finish() {
    G.state = 'end'; G.endT = performance.now(); G.endFrom = G.x;
    G.keyL = G.keyR = false;
    setTime(0, 0); $('hudTime').classList.remove('hurry');
    banner('დრო ამოიწურა! 🌸');
    Sfx.chime();
    const payload = { run: G.run, samples: G.samples };
    let d = null, err = null;
    const send = async () => { try { d = await api('/api/catch/finish', payload); } catch (e) { err = e; } };
    await Promise.all([send(), new Promise(r => setTimeout(r, 1500))]);
    if (!d && err && /ჯერ არ/.test(err.message)) { await new Promise(r => setTimeout(r, 1500)); err = null; await send(); }
    stage.classList.add('idle');
    if (!d) { renderError(err); return; }
    if (d.score !== G.score) { G.score = d.score; setScore(d.score); }
    renderResult(d);
  }
  function renderError(err) {
    $('result').innerHTML = `<p class="r-title">ვერ შევინახეთ შედეგი 😔</p><p class="r-msg">${esc(err ? err.message : 'კავშირის შეცდომა')}</p>
      <div class="r-btns"><button class="cg-btn" type="button" id="againBtn">კიდევ ერთხელ ვითამაშოთ</button><a class="cg-btn ghost" href="/">მაღაზიაში დაბრუნება</a></div>`;
    $('ovResult').classList.add('on'); $('againBtn').addEventListener('click', start);
  }

  const FUN = [
    'ყვავილები ცოტა სწრაფები აღმოჩნდნენ 😄 კიდევ სცადე!',
    'კარგი ხელი გაქვს! შემდეგ ჯერზე კალათა უფრო სავსე იქნება 🌷',
    'ლამაზი თაიგული შეაგროვე! 💐',
    'ეკლებს შორის გაძვერი და სუკულას ლოგოს დაედევნე — ის 1%-ია ✨'
  ];
  function renderResult(d) {
    const parts = [];
    parts.push(`<p class="r-title">დაგროვებული ფასდაკლება</p><div class="r-score${d.isRecord ? ' rec' : ''}">${PCT(d.score)}</div>`);
    if (d.review) parts.push('<p class="r-msg warn">შედეგი შემოწმებაზეა 🔍 ძალიან იდეალური თამაში იყო — ადმინისტრატორი გადახედავს.</p>');
    if (d.isMonthRecord) parts.push('<p class="r-rec">🏆 თვის საერთო რეკორდი! საჩუქრად 1 დამატებითი ყვავილი გეკუთვნის 🌸</p>');
    else if (d.isRecord) parts.push('<p class="r-rec">შენ ახალი პირადი რეკორდი დაამყარე! 🏆</p>');
    parts.push(`<div class="r-grid r-grid2">
      <div><span>თვის რეკორდი</span><b>${d.monthBest ? PCT(d.monthBest) : '—'}</b></div>
      <div><span>ჩემი რეკორდი</span><b>${d.record ? PCT(d.record) : '—'}</b></div></div>`);
    const prizeTxt = cp => [cp.percent > 0 ? `<b>${String(cp.percent).replace('.', ',')}%</b>-იანი ფასდაკლება` : '', cp.gift ? '<b>1 ყვავილი</b> საჩუქრად' : ''].filter(Boolean).join(' + ');
    if (d.coupon) parts.push(`<div class="r-coupon" id="couponBox">
      <div class="h">🎁 შენ მოიგე ${prizeTxt(d.coupon)}!</div>
      <p>ჩაწერე ტელეფონის ნომერი — კუპონი მასზე მიიბმება. შეკვეთისას იგივე ნომერი გამოიყენე.</p>
      <div class="r-row"><input id="phoneIn" inputmode="tel" autocomplete="tel" placeholder="5xx xx xx xx"><button class="cg-btn sm" type="button" id="claimBtn">მიღება</button></div>
      <p class="r-small" style="margin-top:6px">მოქმედებს ${d.coupon.hours} საათი · ₾${d.coupon.minOrder}-დან · მაქს. ₾${d.coupon.maxDiscount}</p></div>`);
    else if (d.review) {}
    else if (d.pct > 0) parts.push(`<p class="r-next">ეს თამაში <b>${PCT(d.score)}</b>-ს უდრის, მაგრამ აქამდე უკვე მოიგე მეტი ან იგივე — ახალი კუპონი მაშინ გაიცემა, როცა მეტს დააგროვებ.</p>`);
    else parts.push(`<p class="r-next">🎁 დაიჭირე ყვავილის თავები — თითოეულზე წერია, რამდენი % ფასდაკლება ემატება. ეკალს მოერიდე (−1%)!</p>`);
    parts.push(`<div class="r-btns"><button class="cg-btn" type="button" id="againBtn">კიდევ ერთხელ ვითამაშოთ</button><a class="cg-btn ghost" href="/">მაღაზიაში დაბრუნება</a></div>`);
    $('result').innerHTML = parts.join('');
    $('ovResult').classList.add('on');
    Sfx.reveal();
    if (d.isRecord) celebrate();
    $('againBtn').addEventListener('click', start);
    if (d.coupon) $('claimBtn').addEventListener('click', async () => {
      try {
        const c = await api('/api/memory/claim', { run: G.run, phone: $('phoneIn').value });
        const until = new Date(c.expires).toLocaleString('ka-GE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        $('couponBox').innerHTML = `<div class="h">🎁 შენი კუპონი — ${[c.percent > 0 ? String(c.percent).replace('.', ',') + '%' : '', c.gift ? '🌸 1 ყვავილი საჩუქრად' : ''].filter(Boolean).join(' + ')}</div>
          <div class="r-code"><code id="ccode">${esc(c.code)}</code><button class="cg-btn sm" type="button" id="copyBtn">კოპირება</button></div>
          <p class="r-small">მოქმედებს ${esc(until)}-მდე · ნომერი ${esc(c.phone)}. კალათაში შეკვეთისას კოდი ავტომატურად შემოგთავაზებთ.</p>`;
        try { localStorage.setItem('sk_coupon', c.code); } catch (e) {}
        Sfx.chime();
        $('copyBtn').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(c.code); toast('დაკოპირდა ✓'); }
          catch (e) { const rg = document.createRange(); rg.selectNodeContents($('ccode')); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
        });
      } catch (e) { toast(e.message); }
    });
    loadHome();
  }
  function celebrate() {
    const kinds = ['rose', 'gold', 'tulip', 'peony', 'daisy', 'orchid', 'sunflower', 'lotus'];
    for (let i = 0; i < (reduce ? 10 : 34); i++) {
      G.fallen.push({ kind: kinds[i % kinds.length], x: Math.random() * W, y: -R * 2 - Math.random() * H * 0.6, vx: (Math.random() - 0.5) * 30,
        vy: 90 + Math.random() * 90, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 3, life: 0, confetti: true, sc: 0.6 + Math.random() * 0.4 });
    }
    for (let i = 0; i < 4; i++) setTimeout(() => burst(W * (0.2 + Math.random() * 0.6), H * (0.25 + Math.random() * 0.3), ['#FFD24A', '#F48FB1', '#C77DFF'][i % 3], 22, true), i * 260);
  }

  /* ═════════════ ხატვა ═════════════ */
  let lastNow = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000); lastNow = now;
    if (G.state === 'play') stepPlay(now);
    draw(now, dt);
    requestAnimationFrame(frame);
  }

  function basketPose(now) {
    if (G.state !== 'end' && !(G.state === 'idle' && G.endT)) return { x: G.x * W, s: 1 };
    const k = easeOut(clamp((now - G.endT) / 900, 0, 1));
    return { x: lerp(G.endFrom, 0.5, k) * W, s: lerp(1, Math.min(1.45, (H * 0.3) / BW + 0.6), k) };
  }

  function draw(now, dt) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.drawImage(bgCanvas, 0, 0, W, H);
    for (const c of clouds) { c.x += c.v * dt; if (c.x > 1.15) c.x = -0.35; drawCloud(c.x * W, c.y * H * 0.6, c.s); }

    // დეკორატიული ნელი ყვავილები (საწყისი ეკრანი)
    if (G.state === 'idle' && !G.endT) {
      if (deco.length < 7 && Math.random() < dt * 1.2) deco.push({ kind: K.NORMAL[Math.floor(Math.random() * K.NORMAL.length)], x: Math.random() * W, y: -R * 2, v: 40 + Math.random() * 30, rot: Math.random() * 6, ph: Math.random() * 6 });
      for (const d of deco) { d.y += d.v * dt; d.rot += dt * 0.6; drawSprite(d.kind, R, d.x + Math.sin(now / 900 + d.ph) * 10, d.y, Math.sin(now / 700 + d.ph) * 0.4, 0.9, 0.75); }
      for (let i = deco.length - 1; i >= 0; i--) if (deco[i].y > groundY) deco.splice(i, 1);
    }

    const t = G.t;
    // ვარდნილი ყვავილები
    const gameT = G.state === 'play' ? t : G.t + (G.state === 'end' ? (now - G.endT) / 1000 : 0);
    for (const L of G.live) {
      const f = L.f;
      let y = (C.Y0 + (gameT - f.t) * f.speed) * H;
      const x = K.posAt(f, gameT).x * W;
      const rot = f.type === 'logo' || f.type === 'time' ? Math.sin(f.phase + gameT * 2.6) * 0.15 : Math.sin(f.phase + gameT * 2.2) * 0.35 + f.spin * 0.3;
      let alpha = 1;
      if (L.missed) {
        const yl = groundY + R * 0.6 + (f.i % 3) * R * 0.3;
        if (y >= yl) { L.landT = L.landT || now; y = yl; alpha = 1 - (now - L.landT) / 900; }
      }
      if (G.state === 'end') alpha = Math.min(alpha, 1 - (now - G.endT) / 600);
      if (alpha <= 0) { L.gone = true; continue; }
      if (f.type === 'logo' && !L.landT) logoRays(x, y, now, alpha);
      drawSprite(f.kind, f.type === 'logo' ? R * 1.75 : R, x, y, L.landT ? 1.3 : rot, 1, alpha);
      if (!L.landT && !L.caught && f.type !== 'logo') ptsBadge(f.type, x, y + R * (f.type === 'thorn' ? 0.95 : f.type === 'time' ? 1.35 : 1.15), alpha, f.bonus);
    }
    G.live = G.live.filter(L => !L.gone);

    // კალათა + თაიგული
    const pose = basketPose(now);
    let sx = 0;
    if (G.shake > 0) { sx = Math.sin(now / 22) * 6 * G.shake; G.shake = Math.max(0, G.shake - dt * 2.5); }
    const sq = G.squash > 0 ? Math.sin((1 - G.squash) * Math.PI) * 0.06 : 0;
    G.squash = Math.max(0, G.squash - dt * 4);
    const bx = pose.x + sx;
    ctx.save();
    ctx.translate(bx, rimY + BH); ctx.scale(pose.s * (1 + sq * 0.5), pose.s * (1 - sq)); ctx.translate(-bx, -(rimY + BH));
    basketBack(bx, rimY, BW);
    for (const p of G.pile) {
      p.t = Math.min(1, p.t + dt / 0.3);
      const k = easeOut(p.t);
      const tx = bx + p.slot.xo * BW, ty = rimY + p.slot.yo * BW;
      const fx = lerp(p.from.x, tx, k), fy = lerp(p.from.y, ty, k) - Math.sin(k * Math.PI) * R * 0.8;
      drawSprite(p.kind, R, fx, fy, lerp(p.from.rot, p.slot.rot, k), lerp(1, p.slot.sc, k));
    }
    basketFront(bx, rimY, BW, BH);
    ctx.restore();

    // ნაწილაკები
    for (const p of G.parts) {
      p.life += dt; p.vy += 380 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const a = 1 - p.life / p.max; if (a <= 0) continue;
      ctx.globalAlpha = a;
      if (p.star) star(ctx, p.x, p.y, p.s * 1.8, p.color);
      else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    G.parts = G.parts.filter(p => p.life < p.max);

    // გადმოვარდნილი ეკალი / ზეიმის ყვავილები
    for (const q of G.fallen) {
      q.life += dt;
      q.vy += (q.confetti ? 20 : 900) * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      if (q.confetti) q.x += Math.sin(now / 500 + q.rot) * 0.6;
      const yl = groundY + R * 0.7;
      if (!q.confetti && q.y > yl) { q.y = yl; q.vy = 0; q.vx *= 0.9; q.vr *= 0.8; }
      const a = q.confetti ? (q.y > groundY ? 1 - (q.y - groundY) / (R * 3) : 1) : 1 - Math.max(0, q.life - 0.9) / 0.6;
      if (a <= 0) { q.dead = true; continue; }
      drawSprite(q.kind, R, q.x, q.y, q.rot, q.sc || 1, a);
    }
    G.fallen = G.fallen.filter(q => !q.dead);

    // საათი მიფრინავს დროის მაჩვენებელთან
    if (G.toHud.length) {
      const hr = $('hudTime').getBoundingClientRect(), sr = stage.getBoundingClientRect();
      const hx = hr.left - sr.left + hr.width / 2, hy = hr.top - sr.top + hr.height / 2;
      for (const q of G.toHud) {
        q.t = Math.min(1, q.t + dt / 0.55);
        const k = easeOut(q.t);
        drawSprite(q.kind, R, lerp(q.x, hx, k), lerp(q.y, hy, k) - Math.sin(k * Math.PI) * R * 1.5, Math.sin(q.t * 12) * 0.2, lerp(1.1, 0.35, k), q.t > 0.85 ? (1 - q.t) / 0.15 : 1);
      }
      G.toHud = G.toHud.filter(q => q.t < 1);
    }

    // „+1“ წარწერები
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of G.floats) {
      f.life += dt;
      const a = 1 - f.life / 0.9; if (a <= 0) continue;
      const k = easeOut(Math.min(1, f.life / 0.9));
      ctx.globalAlpha = a;
      ctx.font = `900 ${Math.round(R * (f.text.length > 3 ? 0.8 : 1.15) * (1 + 0.25 * Math.sin(Math.min(1, f.life * 5) * Math.PI)))}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.strokeText(f.text, f.x, f.y - k * R * 2.2);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - k * R * 2.2);
    }
    ctx.globalAlpha = 1;
    G.floats = G.floats.filter(f => f.life < 0.9);

    // ეკლის წითელი ციმციმი
    if (G.flash > 0) {
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(220,40,60,0)'); v.addColorStop(1, `rgba(220,40,60,${0.35 * G.flash})`);
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
      G.flash = Math.max(0, G.flash - dt * 3);
    }
    // შედეგის ფანჯარა კალათას არ უნდა ფარავდეს
    if (G.state === 'end' || G.endT) {
      const top = rimY + BH - (BH + G.pile.reduce((m, p) => Math.max(m, -p.slot.yo * BW), 0) + R * 1.2) * pose.s;
      $('ovResult').style.setProperty('--basket-h', Math.max(120, Math.round(H - top + 6)) + 'px');
    }
  }

  /* ---------- საწყისი მონაცემები ---------- */
  async function loadHome() {
    try {
      const d = await api('/api/catch/home');
      G.home = d; if (G.state === 'idle') G.seconds = d.seconds;
      $('offMsg').hidden = d.enabled; $('startBtn').disabled = !d.enabled;
      if (G.state === 'idle') setTime(d.seconds, 1);
      // ინსტრუქცია აღარ არის — ბანერიდან მოსული თამაში მაშინვე იწყება
      if (!G.autoStarted && G.state === 'idle') { G.autoStarted = true; if (d.enabled) start(); else $('ovStart').classList.add('on'); }
    } catch (e) { if (!G.autoStarted) { G.autoStarted = true; $('ovStart').classList.add('on'); } }
  }

  if (matchMedia('(pointer: coarse)').matches) $('ctlHint').textContent = '👆 გადაათრიე კალათა თითით ან შეეხე ეკრანს';
  stage.classList.add('idle');
  initClouds();
  resize();
  addEventListener('resize', () => { resize(); });
  loadHome();
  requestAnimationFrame(frame);
})();
