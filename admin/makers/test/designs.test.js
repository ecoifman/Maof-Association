/* node admin/makers/test/designs.test.js */
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url');
(async () => {
  const { designData, openDesign, designKey, freeName } = await import(pathToFileURL(path.join(__dirname, '../designs.js')).href);
  const base = () => ({ id: 'p1', v: 8, name: 'חדר', room: { L: 6, W: 7 }, photos: [{ id: 'ph1', data: 'x' }], renders: [{ id: 'r1' }], designs: [], items: [{ id: 'a', code: '3.1', x: 1, y: 2 }], look: { wall: 'white' }, prefs: { seating: 'zones' }, history: [1], sel: 'a', prompt: 'auto', quote: { to: 'דנה', prices: { a: 5 } } });
  const p = base(), d = { id: 'd1', name: 'א', data: designData(p) };
  assert(!('photos' in d.data) && !('renders' in d.data) && !('history' in d.data) && !('room' in d.data));
  assert.strictEqual(d.data.prompt, null); assert(!('to' in d.data.quote));
  // עריכה אחרי שמירה לא נוגעת בעותק השמור
  p.items[0].x = 4; p.quote.prices.a = 9; assert.strictEqual(d.data.items[0].x, 1);
  assert.notStrictEqual(designKey(designData(p)), designKey(d.data));
  // פתיחה: הסידור חוזר, החדר, התמונות, ההדמיות ופרטי הלקוח של היום נשארים
  p.room.L = 6.2; p.quote.to = 'רון'; p.newField = 1;
  const o = openDesign(p, d);
  assert.strictEqual(o.items[0].x, 1); assert.strictEqual(o.room.L, 6.2); assert.strictEqual(o.renders, p.renders);
  assert.strictEqual(o.quote.to, 'רון'); assert.strictEqual(o.quote.prices.a, 5); assert.strictEqual(o.designId, 'd1');
  assert(!('newField' in o) && !('history' in o));
  assert.strictEqual(designKey(designData(o)), designKey(d.data));
  o.items[0].x = 3; assert.strictEqual(d.data.items[0].x, 1);
  // ערכים שהמסכים ממלאים לבד אינם שינוי, ושינוי אמיתי כן
  const v = openDesign(p, d); Object.assign(v, { costs: {}, markup: 80, delivery: 'ta', material: 'birch', prompt: 'נבנה' }); v.quote.base = {}; v.quote.days = 30;
  assert.strictEqual(designKey(designData(v)), designKey(d.data));
  v.markup = 60; assert.notStrictEqual(designKey(designData(v)), designKey(d.data));
  assert.strictEqual(freeName([]), 'עיצוב 1'); assert.strictEqual(freeName([{ name: 'עיצוב 2' }]), 'עיצוב 3'); assert.strictEqual(freeName([{ name: 'חם' }], 'חם'), 'חם 2');
  console.log('designs OK');
})().catch(e => { console.error(e); process.exit(1); });
