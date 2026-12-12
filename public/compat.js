/* თავსებადობა: რომელ ქოთანში/შეფუთვაში ეტევა მცენარე.
   1) ავტომატური — ზომით: ქოთანს/შეფუთვას აქვს attrs.maxh („მცენარე ეტევა სიმაღლემდე, სმ“),
      მცენარეს — attrs.h („45 სმ“). თუ მცენარე უფრო მაღალია → არ ეტევა.
   2) ხელით — მცენარის attrs.fit = { "<id>": 1 | 0 } აუქმებს ავტომატურს კონკრეტულ ქოთანზე/შეფუთვაზე.
   სერვერიც, საიტიც და ადმინიც ერთსა და იმავე წესს იყენებს. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Compat = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const attrsOf = p => {
    if (!p) return {};
    const a = p.attrs;
    if (typeof a === 'string') { try { return JSON.parse(a) || {}; } catch (e) { return {}; } }
    return a || {};
  };
  // „45 სმ“, „30 სმ ↓“, „12“ → რიცხვი; ვერ ამოიცნო → null
  const num = v => {
    if (v === null || v === undefined || v === '') return null;
    const m = String(v).replace(',', '.').match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const heightOf = plant => num(attrsOf(plant).h);
  const maxhOf = other => { const v = num(attrsOf(other).maxh); return v > 0 ? v : null; };
  // ზომით (ხელით მონიშვნის გარეშე)
  function autoFits(plant, other) {
    const h = heightOf(plant), mx = maxhOf(other);
    return !(h !== null && mx !== null && h > mx);
  }
  // საბოლოო: ხელით მონიშნული → ის; თორემ ზომით
  function fits(plant, other) {
    if (!plant || !other) return true;
    const f = attrsOf(plant).fit;
    if (f && Object.prototype.hasOwnProperty.call(f, String(other.id))) return !!Number(f[other.id]);
    return autoFits(plant, other);
  }
  return { fits, autoFits, heightOf, maxhOf, num };
});
