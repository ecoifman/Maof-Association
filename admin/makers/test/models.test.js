/* מודלים שהורדו (models/): node admin/makers/test/models.test.js */
const assert = require('assert'), fs = require('fs'), path = require('path');
const E = require('../engine.js'); require('../models/catalog.js');
const dir = path.join(__dirname, '..'), list = JSON.parse(fs.readFileSync(path.join(dir, 'models/manifest.json'), 'utf8'));
assert.ok(list.length >= 1);
list.forEach(m => {
  const c = E.CATALOG[m.code];
  assert.ok(c && c.type === 'model', m.code + ' in catalog');
  assert.ok(['CC0', 'CC-BY'].includes(m.license), m.code + ' licence'); assert.ok(m.author && /^https:/.test(m.url), m.code + ' source');
  [c.glb, c.thumb].forEach(f => assert.ok(fs.existsSync(path.join(dir, f)), f));
  // הקובץ עצמו במידה שבקטלוג ועומד על הרצפה: קוראים את הגבולות מתוך ה-GLB
  const b = fs.readFileSync(path.join(dir, c.glb)); assert.strictEqual(b.toString('ascii', 0, 4), 'glTF');
  const j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  assert.ok(!(j.extensionsRequired || []).some(x => /quantization|draco|meshopt/.test(x)), m.code + ' readable by realistic.js');
  assert.ok((j.bufferViews || []).every(v => !v.byteStride || v.byteStride <= 16), m.code + ' not interleaved');
});
const room = { L: 6, W: 6, H: 2.8, openings: [] };
const table = { id: 'a', code: 'R1', x: 3, y: 3, rot: 0 }, codes = is => E.validate(room, is).filter(i => i.rule === 'overlap');
const lamp = list.find(m => m.mount === 'ceiling'), cart = list.find(m => m.mount === 'floor');
assert.strictEqual(codes([table, { id: 'b', code: lamp.code, x: 3, y: 3, rot: 0 }]).length, 0, 'ceiling lamp may hang over a table');
assert.strictEqual(codes([table, { id: 'b', code: cart.code, x: 3, y: 3, rot: 0 }]).length, 1, 'floor model collides with a table');
const hung = { id: 'b', code: lamp.code, x: 3, y: 3, rot: 0 }; E.smartPlace(room, [table, hung], 'b', {}); assert.deepStrictEqual([hung.x, hung.y], [3, 3], 'lamp stays where dropped');
const row = E.pricing([{ id: 'b', code: cart.code, x: 3, y: 3 }], {}).rows.find(r => r.code === cart.code); assert.strictEqual(row.unit, null, 'no price is invented');
assert.ok(E.renderPrompt(room, [hung], '', null).includes(E.CATALOG[lamp.code].look));
list.filter(m => m.seat || m.table).forEach(m => assert.ok(E.CATALOG[m.code].base, m.code + ': our own tables and seats stay the default'));
console.log('OK models', list.length);
