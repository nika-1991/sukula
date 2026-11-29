/* ფონზე ფოთლების რბილი, მოძრავი ჩრდილები (მზის შუქი ფოთლებში) */
(function () {
  const host = document.createElement('div');
  host.className = 'leaf-shade';
  host.setAttribute('aria-hidden', 'true');

  let seed = 11;
  const rnd = (a, b) => { seed = (seed * 9301 + 49297) % 233280; return a + (seed / 233280) * (b - a); };

  // ერთი ტოტი ფოთლებით, ფუძე (0,0)-ზე, იზრდება ზემოთ
  function branch(len, leaves, size) {
    let d = `<path d="M0,0 Q${len * .12},${-len * .5} ${len * .05},${-len}" stroke="#06140B" stroke-width="5" fill="none"/>`;
    for (let i = 1; i <= leaves; i++) {
      const t = i / (leaves + 1), y = -len * t, x = len * .1 * Math.sin(t * 3);
      for (const side of [-1, 1]) {
        const L = size * rnd(.75, 1.15), W = L * .38, a = side * rnd(35, 65) - 10;
        d += `<path d="M0,0 C${-W},${-L * .35} ${-W * .6},${-L * .85} 0,${-L} C${W * .6},${-L * .85} ${W},${-L * .35} 0,0Z" fill="#06140B" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${a.toFixed(1)})"/>`;
      }
    }
    d += `<path d="M0,0 C-${size * .4},-${size * .4} -${size * .25},-${size * .9} 0,-${size} C${size * .25},-${size * .9} ${size * .4},-${size * .4} 0,0Z" fill="#06140B" transform="translate(${len * .05},${-len})"/>`;
    return d;
  }

  // [მდებარეობა, ზომა, მიმართულება]
  const spots = [
    { left: '-6%', top: '-10%', w: 620, rot: 145 },
    { left: '68%', top: '-14%', w: 560, rot: -150 },
    { left: '-10%', top: '55%', w: 520, rot: 60 },
    { left: '78%', top: '48%', w: 600, rot: -70 },
    { left: '35%', top: '-18%', w: 420, rot: 175 },
  ];
  spots.forEach((s, k) => {
    const n = 3 + (k % 2);
    let g = '';
    for (let i = 0; i < n; i++) {
      g += `<g transform="translate(300,560) rotate(${(i - (n - 1) / 2) * rnd(16, 26)})">${branch(rnd(330, 470), Math.round(rnd(6, 9)), rnd(52, 70))}</g>`;
    }
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 600 600');
    el.setAttribute('width', s.w); el.setAttribute('height', s.w);
    el.innerHTML = `<g transform="rotate(${s.rot} 300 300)">${g}</g>`;
    el.style.left = s.left; el.style.top = s.top;
    el.style.setProperty('--ox', '50%'); el.style.setProperty('--oy', '50%');
    el.style.setProperty('--r', rnd(1.2, 2.6).toFixed(2) + 'deg');
    el.style.setProperty('--tx', rnd(-14, 14).toFixed(0) + 'px');
    el.style.setProperty('--ty', rnd(-10, 10).toFixed(0) + 'px');
    el.style.setProperty('--d', rnd(5.5, 9).toFixed(1) + 's');
    el.style.setProperty('--delay', (-rnd(0, 6)).toFixed(1) + 's');
    host.appendChild(el);
  });
  // მზის ლაქები ფოთლებს შორის
  for (let i = 0; i < 16; i++) {
    const sp = document.createElement('span');
    sp.className = 'sun';
    const r = rnd(60, 190);
    sp.style.width = sp.style.height = r + 'px';
    sp.style.left = rnd(-5, 95).toFixed(1) + '%';
    sp.style.top = rnd(-5, 92).toFixed(1) + '%';
    sp.style.setProperty('--tx', rnd(-26, 26).toFixed(0) + 'px');
    sp.style.setProperty('--ty', rnd(-18, 18).toFixed(0) + 'px');
    sp.style.setProperty('--d', rnd(4, 8).toFixed(1) + 's');
    sp.style.setProperty('--delay', (-rnd(0, 6)).toFixed(1) + 's');
    host.appendChild(sp);
  }
  document.body.prepend(host);
})();
