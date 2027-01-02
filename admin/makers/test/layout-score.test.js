// הרצה: node admin/makers/test/layout-score.test.js
const assert = require('assert');
const E = require('../engine.js');
const LS = require('../layout-score.js');
const room = E.sampleRoom(), opts = { seatsWanted: LS.seatsWanted(room, {}) };
const L = E.autoLayout(room);
const s = LS.score(room, L.items, opts);
assert.ok(s.total >= 85, 'auto layout scores high: ' + s.total);
['circulation', 'egress', 'rules', 'capacity', 'sightline', 'open'].forEach(k => assert.ok(s.metrics.find(m => m.key === k), 'metric ' + k));
// שולחן שנדחף לשולחן הנגרים ושולחן שני צמוד אליו: הציון יורד, האופטימיזציה מחזירה מעברים בלי שגיאות
const bad = L.items.map(i => (i.group === 'rt0' ? Object.assign({}, i, { y: i.y + 0.9 }) : i.group === 'rt1' ? Object.assign({}, i, { x: i.x - 0.6 }) : i));
const sb = LS.score(room, bad, opts);
assert.ok(sb.total < s.total, 'degraded layout scores lower');
const op = LS.optimize(room, bad, Object.assign({ iters: 600 }, opts));
assert.ok(op.after > op.before, 'optimizer improves');
const v = E.validate(room, op.items);
assert.strictEqual(v.filter(x => x.level === 'error').length, 0, 'no errors after optimize');
assert.strictEqual(v.filter(x => x.rule === 'aisle').length, 0, 'aisles restored');
// חפצים שאינם שולחנות/פינה רכה לא זזים
L.items.filter(i => !/^(rt|st|rb)\d+$/.test(i.group || i.id) && i.id !== 'rug' && i.group !== 'rug').forEach(i => {
  const o = op.items.find(x => x.id === i.id); assert.ok(o && o.x === i.x && o.y === i.y, 'fixed item stays: ' + i.id);
});
// דלת חסומה: אין מעבר לאזורים
const walled = L.items.concat([{ id: 'blk', code: '5.1', x: 0.6, y: 1.5, rot: 90 }]);
const sw = LS.score(room, walled, opts);
assert.ok(sw.metrics.find(m => m.key === 'circulation').score < 1, 'blocked door hurts circulation');
// bestLayout: מחזיר סידור תקין ומכבד קיר מרכזי שנקבע
const b = LS.bestLayout(room, {});
assert.strictEqual(b.centralWall, 'N');
assert.strictEqual(E.validate(room, b.items).filter(x => x.level === 'error').length, 0);
const rows = LS.bestLayout(room, { seating: 'benchRows' });
assert.ok(rows.score.total >= 85, 'bench rows score');
// בטיחות, זרימת עבודה וצבע
const lo = Object.assign({ look: {} }, opts);
const sl = LS.score(room, L.items, lo), m = k => sl.metrics.find(x => x.key === k);
assert.strictEqual(m('safetyPoint').score, 1, 'safety point near door');
assert.strictEqual(m('workflow').score, 1, 'no route through the work zone');
assert.strictEqual(m('colorBalance').score, 1, 'default look is 60-30-10');
assert.strictEqual(m('contrast').score, 1, 'teal makes the birch panel stand out');
const loud = LS.score(room, L.items, Object.assign({}, opts, { look: { wall: 'red', floor: 'rubber', accentWall: 'E' } }));
assert.ok(loud.metrics.find(x => x.key === 'colorBalance').score < 0.5 && loud.tips.some(t => /ניטרלי/.test(t)), 'too much colour flagged');
const flat = LS.score(room, L.items, Object.assign({}, opts, { look: { central: 'birch' } }));
assert.strictEqual(flat.metrics.find(x => x.key === 'contrast').score, 0, 'birch on birch flagged');
// כוורת צמודה לדלת: אין מקום לעמדת בטיחות
const crowd = L.items.concat([{ id: 'k1', code: '5.1', x: 1.3, y: 0.2, rot: 0, wall: 'S' }, { id: 'k2', code: '5.1', x: 0.2, y: 3.2, rot: 90, wall: 'W' }]);
console.log('crowded safety:', LS.score(room, crowd, lo).metrics.find(x => x.key === 'safetyPoint').detail);
// המעבר בצד שמאחורי המצלם נשאר פנוי: אין עליו פריט, ויש מסלול של 90 ס"מ (אייל 2.1.2027)
{
  const En = require('../engine.js'), Ls = require('../layout-score.js'), as = require('assert');
  const R = { L: 3, W: 3.9, H: 2.8, tile: 0.3, open: ['S', 'E'], openings: [{ id: 'a', wall: 'N', type: 'window', offset: 0.55, width: 1.5, sill: 1.25, height: 1.1 }, { id: 'b', wall: 'E', type: 'low', offset: 0, width: 3.9, sill: 1.3, height: 1.5 }] };
  const r = Ls.bestLayout(R, En.stagePrefs({ seating: 'zones', age: 'young', fill: true, corner: 'lego' }, 'gan'));
  as.ok(!r.items.some(o => o.wall === 'S'), 'nothing stands in the passage'); as.ok(r.items.filter(o => !o.wall && o.group !== 'bench' && En.CATALOG[o.code].type !== 'rug').every(o => En.bbox(En.footprint(o)).y0 >= 0.85), 'the middle furniture leaves the passage free');
}
console.log('OK layout-score', s.total, sb.total, op.before + '->' + op.after, b.score.total, rows.score.total);
// ספר כללי העיצוב: כל קוד שמוזכר בו קיים בקטלוג
const DR = require('../design-rules.js');
const codes = DR.RULEBOOK.match(/\b[A-Z]\d{1,2}\b/g) || [];
codes.forEach(c => assert.ok(E.CATALOG[c], 'rulebook code in catalog: ' + c));
assert.ok(/60-30-10/.test(DR.RULEBOOK) && /מרחב המייקרים/.test(DR.RULEBOOK), 'rulebook core rules');
console.log('OK design-rules', DR.VERSION, codes.length + ' codes');
{ // אייל 2.1.2027: המחיצה הנמוכה "נשארת, ומשפיעה על הסידור של קיר הכוח" — קיר הכוח על הקיר המלא שממולה, ולא על חשבון פריטים
  const gan = () => ({ L: 2.6, W: 4.7, H: 2.8, open: ['E'], openings: [{ id: 'w', wall: 'N', type: 'window', offset: 0.34, width: 1.43, sill: 1.19, height: 1.2, depth: 0 }, { id: 'l', wall: 'E', type: 'low', offset: 2.9, width: 1.8, sill: 1.18, height: 1.62, depth: 0 }] });
  const pr = E.stagePrefs({ seating: 'zones', age: 'young', fill: true, corner: 'lego' }, 'gan'), r = LS.bestLayout(gan(), pr), has = c => r.items.some(i => i.code === c);
  assert.strictEqual(r.centralWall, 'W'); assert.ok(has('LG1') && has('3.3') && has('5.3') && has('X6'), 'nothing was given up'); assert.ok(r.notes.some(n => /מול חצי הקיר/.test(n)));
  const p = v => E.renderPrompt(gan(), r.items, '', E.stageLook({}, 'gan'), { view: v, photo: true }), v = { items: {}, walls: { N: { share: 0.3, u: 0.5 } }, fronts: ['E'], windows: 1 };
  assert.ok(/RIGHT side of this space is OPEN/.test(p(Object.assign({ open: { E: 'right' } }, v))) && !/is OPEN, there is no wall/.test(p(Object.assign({ open: {} }, v))));
}
{ // הפרויקט האמיתי של אייל (2.1.2027): נישה 3.6×3.9 פתוחה במזרח, חלון בצפון. קיר הכוח מול הצד הפתוח; לא על חשבון מקומות ישיבה
  const niche = (L, W, offset, width) => ({ L, W, H: 2.8, open: ['E'], centralWall: null, openings: [{ id: 'o1', wall: 'N', type: 'window', offset, width, sill: 1.1, height: 1.2, depth: 0 }] }), pr = E.stagePrefs({}, 'gan'), seats = r => r.items.filter(i => E.CATALOG[i.code].type === 'chair').length;
  [[3.6, 3.9, 1, 1.8], [3.6, 3.4, 1, 1.8], [3.6, 3, 0.4, 1.4]].forEach(a => assert.strictEqual(LS.bestLayout(niche(...a), pr).centralWall, 'W', a.join()));
  const r = niche(4, 3.6, 1, 1.8); assert.ok(seats(LS.bestLayout(r, pr)) >= seats(LS.bestLayout(Object.assign({}, r, { centralWall: 'S' }), pr)));
}
{ // גן דרור (אייל 2.1.2027: נכנסים גם מימין וגם משמאל): המעבר חוצה את החלל, ואין בו שום רהיט
  const prefs = E.stagePrefs({ seating: 'zones', age: 'young', fill: true, corner: 'none' }, 'gan'), hit = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.01;
  const room = (L, W, e0, pass) => ({ L, W, H: 2.8, open: ['E'], centralWall: null, openings: [{ id: 'n', wall: 'N', type: 'window', offset: 0.7, width: 1.4, sill: 1.2, height: 1, depth: 0 }, { id: 'l', wall: 'E', type: 'low', offset: e0, width: W - e0, sill: 1.2, height: 1.6, depth: 0 }, { id: 'w', wall: 'E', type: 'wall', offset: 0, width: e0 - 0.8, sill: 0, height: 2.8, depth: 0 }].concat(pass ? [{ id: 'p', wall: 'W', type: 'door', pass: true, offset: pass[0], width: pass[1], sill: 0, height: 2.8, depth: 0 }] : []) });
  const floor = r => r.items.filter(i => { const c = E.CATALOG[i.code]; return c.type !== 'rug' && !E.isWallItem(i.code) && !(i.z > 0.3); }).map(i => [i.code, E.bbox(E.footprint(i))]);
  [[2.8, 3.8, 2.15, [0.5, 1]], [3, 4.2, 2.4, [0.6, 1]], [3.5, 4.5, 2.6, [0.8, 1]]].forEach(a => { const R = room(...a), z = E.clearZones(R), r = LS.bestLayout(R, prefs); assert.ok(z.length > 3 && z.every(q => q.pass), 'crossing lane'); assert.deepStrictEqual(floor(r).filter(([, b]) => z.some(q => hit(b, q))).map(x => x[0]), [], 'lane is free ' + a.join()); assert.strictEqual(E.validate(R, r.items).filter(x => x.level === 'error').length, 0); });
  // פתח רק מימין, בין חצי קיר לקיר מלא: הרצועה שלפניו פנויה
  [[2.8, 3.8, 2.15], [2.7, 4.2, 2.4], [3.5, 4.2, 2.4], [4.2, 4.5, 2.4]].forEach(a => { const R = room(...a), z = { x0: a[0] - 0.9, x1: a[0], y0: a[2] - 0.8, y1: a[2] }; assert.deepStrictEqual(floor(LS.bestLayout(R, prefs)).filter(([, b]) => hit(b, z)).map(x => x[0]), [], 'gap is free ' + a.join()); });
}
{ // גן דרור (אייל 2.1.2027: "יש כאן עוד נישה בצד השני", "לא יהיה מקום לשולחן עגול קוטר 100?"): שתי נישות משני צידי המעבר, ובשתיהן עובדים
  const prefs = E.stagePrefs({ seating: 'zones', age: 'young', fill: true, corner: 'none' }, 'gan'), hit = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.01;
  // [רוחב, עומק, פתח מימין, פתח משמאל]: לפי המדידה מהצילומים, ולפי תשובות של ניתוח הצילומים
  const room = (L, W, e, w) => ({ L, W, H: 2.8, open: ['E'], centralWall: null, openings: [{ id: 'n', wall: 'N', type: 'window', offset: 0.5, width: 1.4, sill: 1.2, height: 1, depth: 0 }, { id: 'l', wall: 'E', type: 'low', offset: e[1], width: W - e[1], sill: 1.2, height: 1.6, depth: 0 }, { id: 'f', wall: 'E', type: 'wall', offset: 0, width: e[0], sill: 0, height: 2.8, depth: 0 }, { id: 'p', wall: 'W', type: 'door', pass: true, offset: w[0], width: w[1] - w[0], sill: 0, height: 2.8 }] });
  [[2.8, 4.7, [1.25, 2.05], [0.5, 2.05]], [2.5, 4.3, [1.5, 2.4], [0.8, 2.4]], [2.8, 4.2, [1.4, 2.2], [0.8, 2.1]], [3.1, 4.7, [1.5, 2.8], [1.15, 1.95]], [2.75, 4.4, [1.7, 2.4], [1.6, 2.4]]].forEach(a => {
    const R = room(...a), z = E.clearZones(R), r = LS.bestLayout(R, prefs), n = JSON.stringify(a), t = r.items.find(i => i.code === '3.3'), type = i => E.CATALOG[i.code].type, low = Math.min(...z.map(q => q.y0)), high = Math.max(...z.map(q => q.y1));
    assert.ok(t && t.y < low, 'round table in the second niche ' + n); assert.ok(r.items.filter(i => i.group === t.group && type(i) === 'chair').length >= 4, 'its chairs ' + n);
    ['bench', 'legotable'].forEach(k => assert.ok(r.items.some(i => type(i) === k && i.y > high - 0.3), k + ' in the window niche ' + n)); assert.ok(r.items.some(i => type(i) === 'shelf'), 'library ' + n);
    assert.deepStrictEqual(r.items.filter(i => E.onFloor(i.code) && type(i) !== 'rug' && z.some(q => hit(E.bbox(E.footprint(i)), q))).map(i => i.code), [], 'the passage is free ' + n);
    assert.deepStrictEqual(E.validate(R, r.items).filter(x => x.level !== 'info').map(x => x.msg), [], 'no warnings ' + n); assert.ok(r.notes.some(x => /שתי נישות/.test(x)));
  });
  assert.strictEqual(LS.nicheZones({ L: 6, W: 7, H: 2.8, open: [], openings: [] }), null, 'a plain room has no second niche');
}
