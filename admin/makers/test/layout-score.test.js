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
console.log('OK layout-score', s.total, sb.total, op.before + '->' + op.after, b.score.total, rows.score.total);
// ספר כללי העיצוב: כל קוד שמוזכר בו קיים בקטלוג
const DR = require('../design-rules.js');
const codes = DR.RULEBOOK.match(/\b[A-Z]\d{1,2}\b/g) || [];
codes.forEach(c => assert.ok(E.CATALOG[c], 'rulebook code in catalog: ' + c));
assert.ok(/60-30-10/.test(DR.RULEBOOK) && /מרחב המייקרים/.test(DR.RULEBOOK), 'rulebook core rules');
console.log('OK design-rules', DR.VERSION, codes.length + ' codes');
