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
const op = LS.optimize(room, bad, opts);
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
console.log('OK layout-score', s.total, sb.total, op.before + '->' + op.after, b.score.total, rows.score.total);
