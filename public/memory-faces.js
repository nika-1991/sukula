/* „იპოვე წყვილები“ — ბარათის სახეები.
   p:<id> — მაღაზიის მცენარე (ფოტო, თუ ადმინში ატვირთულია; თუ არა — მისი ნახატი)
   x:<name> — დამატებითი დახატული ყვავილები */
(function () {
  const leaf = (x, y, r, c) => `<path d="M0 0C-7-8-6-20 0-28C6-20 7-8 0 0Z" fill="${c || '#5E9A5A'}" transform="translate(${x} ${y}) rotate(${r})"/>`;
  const stem = (y1, y2, c) => `<path d="M60 ${y1}V${y2}" stroke="${c || '#4F8A4C'}" stroke-width="4" stroke-linecap="round"/>`;
  const petalsAround = (cx, cy, n, rx, ry, dist, fill, rot = 0) => {
    let s = '';
    for (let i = 0; i < n; i++) s += `<ellipse cx="${cx}" cy="${cy - dist}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${rot + i * 360 / n} ${cx} ${cy})"/>`;
    return s;
  };
  const wrap = (inner, defs = '') => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>${inner}</svg>`;

  const X = {
    tulip: () => wrap(stem(62, 112) + leaf(60, 104, -35) + leaf(60, 98, 38) +
      `<path d="M36 34C36 58 46 70 60 70S84 58 84 34L72 44 60 26 48 44Z" fill="url(#tg)"/>
       <path d="M60 26L48 44 52 66C55 69 58 70 60 70Z" fill="#fff" opacity=".18"/>`,
      `<linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF7AA8"/><stop offset="1" stop-color="#D93A6E"/></linearGradient>`),
    rose: () => wrap(stem(66, 112, '#3F7A44') + leaf(60, 100, -40, '#4C8B4E') + leaf(60, 92, 45, '#4C8B4E') +
      `<circle cx="60" cy="46" r="26" fill="#C9263C"/>
       <path d="M38 44C42 26 78 26 82 44C76 34 44 34 38 44Z" fill="#E0465A"/>
       <path d="M44 52C46 38 74 38 76 52C70 44 50 44 44 52Z" fill="#A81A30"/>
       <path d="M50 48C52 40 68 40 70 48C64 44 56 44 50 48Z" fill="#E86171"/>
       <circle cx="60" cy="46" r="5" fill="#8E1426"/>`),
    sunflower: () => wrap(stem(70, 114, '#5A8F3C') + leaf(60, 104, -45, '#6BA344') +
      petalsAround(60, 50, 16, 6, 14, 20, '#F7C21B') + petalsAround(60, 50, 16, 5, 11, 18, '#FFD84A', 11) +
      `<circle cx="60" cy="50" r="15" fill="#6B3E1E"/><circle cx="60" cy="50" r="9" fill="#4A2A12"/>`),
    lavender: () => {
      let s = '';
      for (const [x, tilt] of [[48, -10], [60, 0], [72, 10]]) {
        s += `<path d="M60 112Q${x} 80 ${x + tilt * .6} 40" stroke="#5E8C55" stroke-width="3" fill="none"/>`;
        for (let k = 0; k < 7; k++) {
          const y = 40 + k * 7, xx = x + tilt * .6 * (1 - k / 10);
          s += `<ellipse cx="${xx - 4}" cy="${y}" rx="4" ry="5.5" fill="#8B6CD1"/><ellipse cx="${xx + 4}" cy="${y + 3}" rx="4" ry="5.5" fill="#A88BE3"/>`;
        }
      }
      return wrap(s);
    },
    daisy: () => wrap(`<circle cx="60" cy="48" r="38" fill="#E7F1E5"/>` + stem(66, 112) + leaf(60, 100, 40) +
      petalsAround(60, 48, 14, 6, 17, 19, '#FFFFFF') + `<circle cx="60" cy="48" r="12" fill="#F6B928"/><circle cx="57" cy="45" r="4" fill="#FFD866"/>`),
    orchid: () => wrap(`<path d="M30 112Q40 80 60 70" stroke="#5E8C55" stroke-width="3" fill="none"/>` +
      `<ellipse cx="60" cy="34" rx="13" ry="20" fill="#E6A8E8"/>
       <ellipse cx="38" cy="54" rx="20" ry="12" fill="#D98BDB" transform="rotate(-20 38 54)"/>
       <ellipse cx="82" cy="54" rx="20" ry="12" fill="#D98BDB" transform="rotate(20 82 54)"/>
       <ellipse cx="46" cy="70" rx="10" ry="16" fill="#F0C6F1" transform="rotate(30 46 70)"/>
       <ellipse cx="74" cy="70" rx="10" ry="16" fill="#F0C6F1" transform="rotate(-30 74 70)"/>
       <path d="M50 58Q60 84 70 58Q60 64 50 58Z" fill="#B0398F"/><circle cx="60" cy="54" r="5" fill="#FFE07A"/>`),
    poppy: () => wrap(stem(70, 114, '#4F7D3E') + leaf(60, 102, -40, '#5F8F48') +
      petalsAround(60, 50, 4, 20, 20, 13, '#E8432B', 45) + petalsAround(60, 50, 4, 16, 16, 10, '#F2614A') +
      `<circle cx="60" cy="50" r="9" fill="#2B2530"/><g stroke="#2B2530" stroke-width="1.6">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M60 50l0 -14" transform="rotate(${a} 60 50)"/>`).join('')}</g>`),
    iris: () => wrap(stem(70, 114, '#4E8A55') + leaf(60, 108, -12, '#5C9B60') +
      `<path d="M60 18C70 30 72 46 60 56C48 46 50 30 60 18Z" fill="#6A5BD6"/>
       <path d="M60 56C44 50 28 56 26 74C40 74 52 68 60 56Z" fill="#5A4BC4"/>
       <path d="M60 56C76 50 92 56 94 74C80 74 68 68 60 56Z" fill="#5A4BC4"/>
       <path d="M60 56C54 66 54 78 60 86C66 78 66 66 60 56Z" fill="#8576EA"/>
       <path d="M40 64Q50 62 58 58M80 64Q70 62 62 58" stroke="#F6C543" stroke-width="3" stroke-linecap="round"/>`)
  };
  const NAMES = { tulip: 'ტიტა', rose: 'ვარდი', sunflower: 'მზესუმზირა', lavender: 'ლავანდა', daisy: 'გვირილა', orchid: 'ორქიდეა', poppy: 'ყაყაჩო', iris: 'ზამბახი' };

  window.MemoryFaces = {
    render(face, products) {
      if (face.startsWith('x:')) { const k = face.slice(2); return { html: X[k] ? X[k]() : '', name: NAMES[k] || '' }; }
      const id = Number(face.slice(2));
      const p = (products || []).find(x => x.id === id);
      if (!p) return { html: '', name: '' };
      if (p.image) return { html: `<img src="${p.image}" alt="" loading="eager">`, name: p.name };
      return { html: window.FesviSVG ? FesviSVG.plantThumb(p) : '', name: p.name };
    }
  };
})();
