// הרצה: node admin/makers/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const room = E.sampleRoom();
const L = E.autoLayout(room);
console.log('notes:', L.notes);
L.items.forEach(i => console.log(i.id, i.code, i.x, i.y, i.rot, i.wall || ''));
const v = E.validate(room, L.items);
console.log('validation:', v);
assert.strictEqual(L.centralWall, 'N');
assert.ok(L.items.find(i => i.code === '6.1'), 'panel 6.1');
assert.ok(L.items.find(i => i.code === '1.1'), 'bench 1.1');
assert.ok(L.items.find(i => E.CATALOG[i.code].type === 'shelf'), 'shelf');
assert.strictEqual(L.items.filter(i => i.code === '3.1').length, 2, '2 round tables');
assert.strictEqual(v.filter(x => x.level === 'error').length, 0, 'no errors on auto layout');
// הזזת שולחן לתוך הדלת → שגיאה
const moved = L.items.map(i => i.id === 'rt0' ? Object.assign({}, i, { x: 0.6, y: 1.4 }) : i);
assert.ok(E.validate(room, moved).some(x => x.rule === 'door' || x.rule === 'obstacle'), 'door block detected');
// חדר קטן: שולחן אחד
const small = { L: 4, W: 5, H: 2.7, openings: [{ wall: 'S', type: 'door', offset: 0.3, width: 0.9, sill: 0, height: 2.1 }] };
const s = E.autoLayout(small);
console.log('small:', s.centralWall, s.notes, E.bom(s.items));
assert.strictEqual(s.centralWall, 'N');
console.log('BOM:', E.bom(L.items));
console.log('OK');
// v2: פריטים נוספים, לוח מקיר לקיר
const L2 = E.autoLayout(room, { panelFull: true, extras: ['K1', 'K2', 'P1', '2.1'] });
console.log('v2 notes:', L2.notes);
L2.items.filter(i => /panel|^x|^st/.test(i.id)).forEach(i => console.log(i.id, i.code, i.x, i.y, i.rot, i.w || ''));
const v2 = E.validate(room, L2.items);
console.log('v2 validation:', v2.map(x => x.level + ' ' + x.msg));
assert.ok(L2.items.filter(i => E.CATALOG[i.code].type === 'panel').length >= 2, 'extra panels');
assert.ok(L2.items.find(i => i.code === 'K1') && L2.items.find(i => i.code === 'P1'), 'extras placed');
assert.strictEqual(v2.filter(x => x.level === 'error').length, 0, 'v2 no errors');
console.log('BOM2:', E.bom(L2.items).map(r => r.code + ' ' + r.name + ' ×' + r.qty).join(' | '));
console.log('OK2');
// v3: רהיטים מהעץ של יאשה
const L3 = E.autoLayout(room, { extras: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'] });
console.log('v3 notes:', L3.notes);
L3.items.filter(i => /^x|^st|^m/.test(i.id)).forEach(i => console.log(i.id, i.code, i.x, i.y, i.rot, i.wall || ''));
const v3 = E.validate(room, L3.items);
console.log('v3 validation:', v3.map(x => x.level + ' ' + x.msg));
['Y1', 'Y2', 'Y3'].forEach(c => assert.ok(L3.items.find(i => i.code === c), c + ' placed'));
const L4 = E.autoLayout(room, { extras: ['Y6', 'Y4'] });
const m = L4.items.find(i => i.code === 'Y6');
assert.ok(m && m.z === 0.75, 'magnet strips on wall at child height');
assert.ok(L4.items.find(i => i.code === 'Y4') && L4.items.filter(i => i.group === L4.items.find(j => j.code === 'Y4').group).length === 5, 'light table + 4 chairs');
assert.strictEqual(E.validate(room, L4.items).filter(x => x.level === 'error').length, 0, 'v4 no errors');
assert.strictEqual(v3.filter(x => x.level === 'error').length, 0, 'v3 no errors');
assert.ok(E.bom(L3.items).some(r => r.supplier === 'העץ של יאשה'), 'supplier in BOM');
console.log('OK3');
const L5 = E.autoLayout(room, { extras: ['Y7'], softCorner: true, roundTables: 1 });
const sg = L5.items.find(i => i.code === 'Y7'), rug = L5.items.find(i => i.id === 'rug');
console.log('sign', sg, 'rug', rug && [rug.x, rug.y]);
assert.ok(sg && sg.z === 1.45, 'sign placed');
console.log('OK5');
