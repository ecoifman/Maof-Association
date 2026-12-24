// הרצה: node admin/makers/test/fuzz-rooms.js [n] · חדרים אקראיים: אסור שסידור אוטומטי ישאיר התנגשות, פריט על פתח או בלי שולחן נגרים
const E = require('../engine.js');
let seed = +(process.argv[3] || 1); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = +(process.argv[2] || 300), pick = a => a[Math.floor(rnd() * a.length)];
const fails = {}, ex = {};
const note = (k, room, msg) => { fails[k] = (fails[k] || 0) + 1; if (!ex[k]) ex[k] = { room, msg }; };
const extrasPool = [['P1'], ['Y5'], ['A1'], ['K3'], ['Z01', 'Z02', 'Z03', 'Z06'], ['D06', 'Y6'], []];
for (let n = 0; n < N; n++) {
  const L = Math.round((4.5 + rnd() * 5) * 10) / 10, W = Math.round((4.5 + rnd() * 4) * 10) / 10, room = { L, W, H: 2.8, openings: [] };
  const walls = ['S', 'E', 'N', 'W'], len = w => w === 'S' || w === 'N' ? L : W;
  const dw = pick(walls), doff = Math.round(rnd() * (len(dw) - 1.2) * 10) / 10 + 0.1; room.openings.push({ id: 'd', wall: dw, type: 'door', offset: doff, width: 0.9, sill: 0, height: 2.1 });
  walls.forEach(w => { if (rnd() < 0.55) { const wl = Math.round((1 + rnd() * (len(w) - 1.5)) * 10) / 10, off = Math.round(rnd() * (len(w) - wl) * 10) / 10;
    const o = { id: 'w' + w, wall: w, type: 'window', offset: off, width: wl, sill: 0.9, height: 1.3 };
    if (!room.openings.some(q => q.wall === w && q.offset < o.offset + o.width && o.offset < q.offset + q.width)) room.openings.push(o); } });
  if (rnd() < 0.4) room.centralWall = pick(walls);
  const prefs = { extras: [].concat(pick(extrasPool), pick(extrasPool)), roundTables: rnd() < 0.5 ? null : 1 + Math.floor(rnd() * 3), softCorner: rnd() < 0.7, cart: false, panelFull: rnd() < 0.5 };
  if (process.argv[5] === 'zones' || n % 2) prefs.seating = 'zones'; // חצי מהחדרים בסידור ברירת המחדל לפי אזורים
  const R = E.autoLayout(room, prefs), it = R.items, tag = JSON.stringify({ room, prefs });
  const v = E.validate(room, it);
  v.filter(i => i.level === 'error').forEach(i => note('error: ' + i.rule, tag, i.msg));
  v.filter(i => i.rule === 'overlap' || /חופ|מתנגש/.test(i.msg)).forEach(i => note('overlap', tag, i.msg));
  v.filter(i => /תלוי על/.test(i.msg)).forEach(i => note('decor-on-opening', tag, i.msg));
  v.filter(i => /מסתיר חלון/.test(i.msg)).forEach(i => note('hides-window', tag, i.msg));
  if (it.some(i => i.code === 'A1') && !prefs.cart && prefs.extras.indexOf('A1') < 0) note('cart-unasked', tag, '');
  if (prefs.seating === 'zones' && it.some(i => i.auto)) { // האזורים הקבועים (אייל 24.12)
    const has = c => it.some(i => i.code === c), q = it.filter(i => /^QW/.test(i.code)).length;
    if (!it.some(i => i.id === 'bench') || !it.some(i => i.id === 'panel')) note('zones: no power wall', tag, '');
    if (!it.some(i => i.id === 'bench2' || i.id === 'drawers')) note('zones: single bench only', tag, '');
    if (!it.some(i => E.CATALOG[i.code].type === 'shelf')) note('zones: no library', tag, '');
    if (!has('T01')) note('zones: no title', tag, ''); if (q < 3) note('zones: quotes < 3', tag, q + ' quotes'); if (!has('G1')) note('zones: no gallery', tag, '');
    if (R.seating.missing.length) note('zones: tables missing', tag, R.notes.join(' | ')); if (!has('LG1')) note('zones: no lego', tag, '');
  } else if (prefs.seating === 'zones') note('zones: fallback', tag, '');
  // התנגשות גאומטרית בין פריטי רצפה (חוץ מפופים על השטיח)
  const fl = it.filter(i => E.onFloor(i.code) && E.CATALOG[i.code].type !== 'rug' && i.group !== 'rug');
  for (let a = 0; a < fl.length; a++) for (let b = a + 1; b < fl.length; b++) {
    const p = fl[a], q = fl[b], chair = i => E.CATALOG[i.code].type === 'chair';
    if ((chair(p) || chair(q)) && (p.group && (p.group === q.group || p.group === q.id) || q.group && q.group === p.id)) continue; // כיסא מתחת לשולחן שלו
    const A = E.bbox(E.footprint(p)), B = E.bbox(E.footprint(q));
    const ov = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oh = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
    if (ov > 0.03 && oh > 0.03) note('collision', tag, fl[a].id + ' x ' + fl[b].id);
  }
}
console.log('rooms', N); Object.keys(fails).sort().forEach(k => console.log(k.padEnd(28), fails[k], '·', ex[k].msg.slice(0, 90)));
if (process.argv[4] === 'ex') Object.keys(ex).forEach(k => console.log('\n' + k + '\n' + ex[k].room));
