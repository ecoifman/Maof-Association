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
const pr = E.pricing(L3.items, { markup: 30, costs: { '1.1:birch': 2000 } });
const y3 = pr.rows.find(r => r.code === 'Y3'), bench = pr.rows.find(r => r.code === '1.1');
assert.strictEqual(y3.cost, Math.round(2419 * 0.65 * 100) / 100, 'site price -35% (non-profit: VAT is a cost)');
assert.strictEqual(y3.unit, Math.round(2419 * 0.65 * 1.3), 'purchase markup 30%');
assert.strictEqual(bench.unit, 2600, 'manual cost + markup');
assert.ok(pr.total === pr.subtotal && pr.vatAmount === 0, 'non-profit: no VAT added');
const prB = E.pricing(L3.items, { vatExempt: false }); assert.ok(prB.total === Math.round(prB.subtotal * 1.18), 'business totals');
console.log('pricing:', pr.subtotal, pr.total, 'missing', pr.missing, 'OK6');
const pp = E.pricing(L3.items.map(i => i.code === '5.3' ? Object.assign({}, i, { material: 'pine' }) : i), { markup: 20 });
assert.strictEqual(pp.rows.find(r => r.code === '1.1').cost, 1652, 'Yasha bench 1400 + VAT');
assert.strictEqual(pp.rows.find(r => r.code === '5.3').cost, 2301, 'Yasha cubby 1950 + VAT');
assert.strictEqual(E.pricing(L.items, { markup: 20 }).rows.find(r => r.code === '3.1').unit, Math.round(2537 * 1.2), 'Yasha round + 20%');
console.log('OK7');
const pd = E.pricing(L.items, { delivery: 'bs' });
assert.strictEqual(pd.markup, 80); assert.strictEqual(pd.rows.find(r => r.code === 'DLV').total, 7080);
assert.strictEqual(pd.rows.find(r => r.code === '6.1').cost, 2124); assert.strictEqual(pd.missing, 0, 'no missing prices in base layout');
console.log('OK8', pd.subtotal, pd.total);
assert.strictEqual(pd.rows.find(r => r.code === '3.1').unit, Math.round(2537 * 1.8), 'carpentry 80% on Yasha cost');
assert.strictEqual(E.pricing(L2.items, { markup: 80 }).rows.find(r => r.code === '2.1').cost, 1062, 'Yasha square 900 + VAT');
const pc = E.pricing(L.items.concat([{ id: 'xc', code: '4.1', x: 0, y: 0, rot: 0 }]), {});
assert.strictEqual(pc.rows.find(r => r.code === '4.1').markup, 30, 'chair purchase 30%');
console.log('OK9');
const tk = E.toolsKit(), tkNo = E.toolsKit({ tier: 'basic' }), tls = pd.rows.find(r => r.code === 'TLS');
assert.strictEqual(tls.cost, tk.cost, 'tools kit cost = sum of breakdown');
assert.strictEqual(tls.total, Math.round(tk.sellBase * 1.3), 'tools kit + 30%');
{ // מחירי בראנד (אייל 29.12): מחיר המכירה עולה כשהעלות עולה, ולא יורד כשהיא יורדת
  const only = (id, e) => E.pricing([], { paint: false, toolsEdits: Object.fromEntries(E.TOOLS_KIT.items.map(i => [i.id, i.id === id ? Object.assign({ qty: 1 }, e) : { qty: 0 }])) }).rows.find(r => r.code === 'TLS');
  assert.strictEqual(only('press').cost, 399); assert.strictEqual(only('press').total, 650, 'cheaper cost keeps the old client price');
  assert.strictEqual(only('clamp').cost, 36); assert.strictEqual(only('clamp').total, Math.round(36 * 1.3), 'higher cost raises the client price');
  assert.strictEqual(only('press', { cost: 300 }).total, 390, 'a manual cost is priced as typed');
  assert.strictEqual(only('driver').cost, 82, 'sold in sets of 6: one screwdriver costs a whole set');
  assert.ok(E.toolsKit({ vatExempt: false }).sellBase < tk.sellBase, 'ex-VAT floor too');
}
assert.strictEqual(tls.breakdown.length, E.TOOLS_KIT.items.filter(i => i.qty > 0).length, 'breakdown has every item (high-school tools only in the high-school kit)');
assert.ok(!tk.rows.some(r => r.g === 'cnc') && tkNo.cost < tk.cost, 'no CNC in kit; basic cheaper');
assert.strictEqual(Math.round(tkNo.rows.reduce((a, r) => a + r.total, 0)), tkNo.cost, 'kit total');
assert.strictEqual(E.pricing(L.items, { toolsTier: 'basic' }).rows.find(r => r.code === 'TLS').cost, tkNo.cost);
assert.strictEqual(E.pricing(L.items, { toolsCost: 6000 }).rows.find(r => r.code === 'TLS').cost, 6000, 'manual override');
assert.ok(E.toolsKit({ vatExempt: false }).cost < tk.cost, 'business model: ex-VAT cost');
assert.ok(!E.pricing(L.items, { tools: false }).rows.some(r => r.code === 'TLS'));
{ // מקדחת עמוד כתוספת נפרדת (אייל 29.12), בלי כפל עם הערכה
  const P = o => E.pricing(L.items, Object.assign({ toolsTier: 'ext' }, o)), row = (p, c) => p.rows.find(r => r.code === c), inKit = p => row(p, 'TLS').breakdown.some(b => b.id === 'press');
  const off = P({}), on = P({ toolsPress: true });
  assert.ok(!row(off, 'PRS') && inKit(off), 'default: unchanged, in the kit'); assert.ok(row(on, 'PRS') && !inKit(on), 'add-on: out of the kit');
  assert.deepStrictEqual([row(on, 'PRS').cost, row(on, 'PRS').total], [399, 650]); assert.ok(Math.abs(on.subtotal - off.subtotal) <= 1, 'moved out of the kit, not charged twice');
  assert.strictEqual(row(P({ toolsPress: true, tools: false }), 'PRS').total, 650, 'without a kit too'); assert.strictEqual(row(P({ toolsPress: true, costs: { PRS: 1000 } }), 'PRS').total, 1300);
  const cq = E.clientQuote(E.quotePackages(on, L.items, {})), pk = cq.packages.find(p => p.key === 'press');
  assert.strictEqual(pk.price, 650); assert.strictEqual(pk.lines.length, 1); assert.ok(!/HUNTER|KARNAF|בראנד/.test(JSON.stringify(cq)));
  const gone = P({ toolsPress: true, qty: { PRS: 0 } }); assert.ok(!row(gone, 'PRS') && !inKit(gone) && gone.removed.some(r => r.code === 'PRS'), 'removed from the quote');
  const had = E.CATALOG.M01; E.CATALOG.M01 = had || { type: 'model', name: 'מקדחת עמוד', w: 0.53, d: 0.61, h: 1.75, extra: true, unpriced: true };
  const m = E.pricing(L.items.concat([1, 2].map(n => ({ id: 'dp' + n, code: 'M01', x: n, y: 1, rot: 0 }))), { toolsTier: 'ext' }); if (!had) delete E.CATALOG.M01;
  assert.ok(row(m, 'PRS').qty === 2 && row(m, 'PRS').total === 1300 && !row(m, 'M01') && !inKit(m) && !m.missing, 'the 3D model is priced as the add-on');
}
console.log('OK10');
// ספריית CNC
const L6 = E.autoLayout(room, { extras: ['T01', 'L01', 'Z01', 'Z02', 'Z06', 'D01', 'D02', 'D03'], sizes: { D02: 'S' } });
console.log('cnc notes', L6.notes.slice(1));
L6.items.filter(i => E.CATALOG[i.code].type === 'cnc').forEach(i => console.log(i.code, i.wall, i.x, i.y, 'z', i.z, i.w, i.h, i.size));
const t01 = L6.items.find(i => i.code === 'T01'), pnl = L6.items.find(i => i.id === 'panel');
assert.ok(t01 && t01.wall === pnl.wall && Math.abs(t01.z - (E.RULES.panelBottom + 1.2 + 0.12)) < 0.01, 'T01 above panel');
assert.strictEqual(L6.items.find(i => i.code === 'D02').h, Math.round(0.623 * 0.6 * 100) / 100, 'size S scales');
const v6 = E.validate(room, L6.items); console.log('cnc validate', v6.map(x => x.level + ' ' + x.msg));
assert.strictEqual(v6.filter(x => x.level === 'error').length, 0);
const p6 = E.pricing(L6.items, { tools: false });
assert.strictEqual(p6.rows.find(r => r.code === 'D02').cost, 17.7, 'cnc cost by size');
assert.strictEqual(p6.rows.find(r => r.code === 'T01').unit, Math.round(145 * 1.18 * 1.8), 'cnc 145 + 80%');
console.log('OK11');
// עיצוב בטקסט
const D = E.applyDesignOps({ items: L.items, prefs: { roundTables: 2 }, look: null }, [
  { op: 'add', code: 'P1' }, { op: 'add', code: 'Z01', size: 'L' }, { op: 'add', code: 'XX9' }, { op: 'remove', code: '1.1' },
  { op: 'look', key: 'central', value: 'blue' }, { op: 'look', key: 'accentWall', value: 'E' }, { op: 'look', key: 'wall', value: '#ff0000' },
  { op: 'pref', key: 'roundTables', value: 1 }, { op: 'material', value: 'pine' }, { op: 'note', text: 'more daylight' }]);
console.log('design applied', D.applied, 'rejected', D.rejected);
assert.ok(D.state.prefs.extras.includes('P1') && D.state.prefs.sizes.Z01 === 'L');
assert.strictEqual(D.rejected.length, 3, 'unknown code, bench removal, off-palette colour rejected');
assert.strictEqual(D.state.look.central, 'blue'); assert.strictEqual(D.state.prefs.roundTables, 1); assert.strictEqual(D.state.material, 'pine');
const L7 = E.autoLayout(room, D.state.prefs); assert.ok(L7.items.find(i => i.code === 'P1') && L7.items.find(i => i.code === 'Z01').size === 'L');
assert.ok(/blue/.test(E.renderPrompt(room, L7.items, '', D.state.look)));
console.log('OK12');

// 6 כיסאות לשולחן עגול כברירת מחדל, ושורות שולחנות נגרים
{
  const room = E.sampleRoom();
  const Ld = E.autoLayout(room, {});
  const rt = Ld.items.filter(i => i.code === '3.1');
  rt.forEach(t => assert.strictEqual(Ld.items.filter(i => i.group === t.group && E.CATALOG[i.code].type === 'chair').length, 6, '6 chairs per round table'));
  const Lr = E.autoLayout(room, { seating: 'benchRows', benchRows: 2, chairsPerSide: 4 });
  const rows = Lr.items.filter(i => /^rb\d+$/.test(i.id));
  assert.strictEqual(rows.length, 2, '2 bench rows');
  rows.forEach(r => assert.strictEqual(Lr.items.filter(i => i.group === r.id && E.CATALOG[i.code].type === 'chair').length, 8, '4 chairs per side'));
  assert.strictEqual(E.validate(room, Lr.items).filter(i => i.level !== 'info').length, 0, 'bench rows pass rules');
  assert.strictEqual(E.bom(Lr.items).find(r => r.code === '4.1').qty, 20, 'chairs counted for pricing');
  console.log('OK13 bench rows + 6 chairs');
}
{
  const r = Object.assign(E.sampleRoom(), { L: 8, W: 9 });
  const L = E.autoLayout(r, { softCorner: true, extras: ['P1', 'K3'] }), pr = E.pricing(L.items, {});
  assert.strictEqual(pr.rows.find(x => x.code === 'SFT').cost, Math.round(2500 * 1.18), 'soft corner 2500 + VAT');
  assert.strictEqual(pr.rows.find(x => x.code === 'P1').cost, Math.round(1800 * 1.18 * 100) / 100, 'printer cabinet 1800 + VAT');
  assert.strictEqual(pr.rows.find(x => x.code === 'K3').cost, 2301, 'K3 = Yasha cubby 1950 + VAT');
  console.log('OK14 printer cabinet, soft corner, K3');
}

// OK15: שלט קבוע מעל הלוח + מוטיבים, ובלי כפילות בהרצה חוזרת
(function () {
  const room = E.sampleRoom(), L = E.autoLayout(room, {});
  const t = L.items.filter(i => i.code === 'T01'), g = L.items.filter(i => i.id === 'ttl-D01'), h = L.items.filter(i => i.id === 'ttl-D03');
  if (t.length !== 1 || g.length !== 1 || h.length !== 1) throw new Error('OK15 title sign set missing');
  const p = L.items.find(i => i.id === 'panel');
  if (!(t[0].z > p.z + 1.2)) throw new Error('OK15 title not above panel');
  const again = E.ensureTitleSign(room, L.items);
  if (again.length) throw new Error('OK15 duplicated sign');
  if (E.validate(room, L.items).some(i => /ttl-/.test((i.ids || []).join(',')))) throw new Error('OK15 motif flagged');
  if (!E.PEG_GROUPS.main.some(g => g.key === 'earmuffs')) throw new Error('OK15 peg groups');
  console.log('OK15 title sign + motifs, peg groups');
})();
{
  // הצעת יאשה 15.12: 6 כיסאות כלולים בכל שולחן עגול, התקנה 1,000 לסט, רווח נגרות 80% על עלות יאשה
  const nR = L.items.filter(i => E.CATALOG[i.code].type === 'round').length, nC = L.items.filter(i => E.CATALOG[i.code].type === 'chair').length;
  const p = E.pricing(L.items, {}), ch = p.rows.filter(r => E.CATALOG[r.code] && E.CATALOG[r.code].type === 'chair').reduce((a, r) => a + r.qty, 0);
  assert.ok(nR > 0, 'base layout has round tables');
  assert.strictEqual(ch, Math.max(0, nC - 6 * nR), 'chairs around round tables not priced again');
  assert.ok(/כולל 6 כיסאות/.test(p.rows.find(r => r.code === '3.1').name), 'round row says chairs included');
  const ins = p.rows.find(r => r.code === 'INS');
  assert.strictEqual(ins.cost, 1180); assert.strictEqual(ins.unit, Math.round(1180 * 1.8), 'install 1000 + VAT + 80%');
  assert.ok(!E.pricing(L.items, { install: false }).rows.some(r => r.code === 'INS'));
  assert.strictEqual(E.pricing(L.items, { material: 'pine' }).rows.find(r => r.code === '1.1').cost, 1652, 'same Yasha price for pine');
  console.log('OK16 Yasha quote: chairs in round, install');
}
{
  // רמות כלים ותוספות (אייל 20.12): CNC כבוי כברירת מחדל, מדפסת ו-CNC בשורות נפרדות
  const b = E.toolsKit({ tier: 'basic' }), x = E.toolsKit({ tier: 'ext' });
  assert.strictEqual(b.rows.find(r => /מברגה/.test(r.name)).qty, 2, 'basic: 2 drills');
  assert.ok(!b.rows.some(r => /מקדחת עמוד/.test(r.name)) && x.rows.some(r => /מקדחת עמוד/.test(r.name)), 'drill press only in extended');
  const p0 = E.pricing(L.items, {});
  assert.ok(!p0.rows.some(r => r.code === 'CNC' || r.code === 'PRN'), 'no add-ons by default');
  const pf = E.pricing(L.items, { toolsTier: 'full', toolsCnc: true });
  const prn = pf.rows.find(r => r.code === 'PRN'), cnc = pf.rows.find(r => r.code === 'CNC');
  assert.strictEqual(prn.cost, 1690 + 6 * 96, 'full kit: advanced printer A1 Combo + 6 rolls'); assert.strictEqual(prn.tier, 'adv'); assert.strictEqual(prn.markup, 30);
  assert.strictEqual(cnc.cost, Math.round(E.TOOL_ADDONS.CNC.price * 1.18 * 100) / 100, 'CNC USD price + VAT');
  assert.strictEqual(pf.rows.find(r => r.code === 'TLS').cost, x.cost, 'full = extended kit + printer row');
  assert.strictEqual(E.pricing(L.items, { printerTier: 'basic', toolsTier: 'basic' }).rows.find(r => r.code === 'PRN').cost, 1490 + 4 * 96, 'basic printer A1 mini + 4 rolls');
  const pp3 = E.pricing(L.items, { printerTier: 'pro' }).rows.find(r => r.code === 'PRN');
  assert.strictEqual(pp3.cost, 4290 + 8 * 96); assert.strictEqual(pp3.unit, Math.round((4290 + 8 * 96) * 1.3), 'pro printer + 30%');
  assert.strictEqual(E.pricing(L.items, { printerTier: 'pro', vatExempt: false }).rows.find(r => r.code === 'PRN').cost, Math.round((4290 + 8 * 96) / 1.18 * 100) / 100, 'business model ex VAT');
  assert.strictEqual(E.pricing(L.items, { toolsCnc: true, costs: { CNC: 9000 } }).rows.find(r => r.code === 'CNC').cost, 9000, 'manual add-on cost');
  console.log('OK17 tool tiers + add-ons');
}
{
  // מה באמת נכנס (אייל 23.12): חדר 1, 3 שולחנות עגולים × 6 כיסאות לא נכנסים; החלופות שמוצעות כן נכנסות
  const r1 = { name: 'r1', L: 5.6, W: 6.56, H: 2.8, centralWall: 'N', openings: [{ id: 'o1', wall: 'W', type: 'door', offset: 1, width: 0.93, sill: 0, height: 2.1 }, { id: 'o2', wall: 'W', type: 'obstacle', offset: 2.3, width: 1.2, sill: 0, height: 2.4, depth: 0.6 }, { id: 'o3', wall: 'E', type: 'window', offset: 0.7, width: 1.5, sill: 0.9, height: 1.3 }, { id: 'o4', wall: 'E', type: 'window', offset: 2.55, width: 1.5, sill: 0.9, height: 1.3 }, { id: 'o5', wall: 'E', type: 'window', offset: 4.4, width: 1.5, sill: 0.9, height: 1.3 }] };
  const pr = { roundTables: 3, chairsPerRound: 6, benchChairs: 4, roundCode: '3.1', chairCode: '4.1', softCorner: true, panelFull: true, extras: ['P1', 'A1'] };
  const L = E.autoLayout(r1, pr);
  assert.strictEqual(L.seating.wanted, 3); assert.ok(L.seating.placed < 3, 'third table does not fit');
  assert.ok(E.unmetNotes(L.notes).some(n => /נכנסו רק/.test(n)), 'unmet note');
  const f = E.fitAlternatives(r1, pr, L);
  assert.ok(f.missing > 0 && f.alts.length > 0, 'alternatives offered');
  f.alts.forEach(a => { const L2 = E.autoLayout(r1, Object.assign({}, pr, a.patch)); assert.strictEqual(L2.seating.missing.length, 0, a.label + ' fits'); assert.strictEqual(E.chairCount(L2.items), a.chairs); });
  assert.strictEqual(E.fitAlternatives(r1, Object.assign({}, pr, { roundTables: 2 })).alts.length, 0, 'nothing to suggest when all fits');
  console.log('OK18 fit check + alternatives');
}
{
  // הצמדה חכמה בתלת-ממד (אייל 23.12)
  const room = E.sampleRoom(), L = E.autoLayout(room, {}), items = L.items;
  const errs0 = E.validate(room, items).filter(i => i.level === 'error').length;
  // שלט שנגרר על חלון/פריט אחר מוחלק לנקודה פנויה, נשאר על הקיר
  const sign = { id: 'sg', code: 'Z01', x: 0, y: 0, rot: 0, z: 1.3 };
  const pan = items.find(i => i.id === 'panel'), cw = room.centralWall;
  Object.assign(sign, E.onWall(room, cw, cw === 'N' || cw === 'S' ? pan.x : pan.y, 0.01), { wall: cw, z: pan.z + 0.3 });
  items.push(sign);
  const r1 = E.smartPlace(room, items, 'sg');
  const sw = E.CATALOG.Z01.w, sh = E.CATALOG.Z01.h, pw = E.CATALOG[pan.code].w, ph = E.CATALOG[pan.code].h;
  const t = i => i.wall === 'N' || i.wall === 'S' ? i.x : i.y;
  const overlap = Math.abs(t(sign) - t(pan)) < (sw + pw) / 2 && sign.z < pan.z + ph && sign.z + sh > pan.z;
  assert.ok(!overlap && sign.wall === cw && r1.moved, 'sign moved off the panel');
  // שולחן עגול שהונח על שולחן אחר: זז למקום פנוי ולא מוסיף שגיאות
  const big = Object.assign(E.sampleRoom(), { L: 8, W: 9 }), BL = E.autoLayout(big, {}).items;
  const rt = BL.find(i => E.CATALOG[i.code].type === 'round');
  const e0 = E.validate(big, BL).filter(i => i.level === 'error').length;
  const add = E.tableGroup(rt.code, rt.x + 0.2, rt.y, { chairsPerRound: 6 }, 'tx'); BL.push(...add);
  const r2 = E.smartPlace(big, BL, 'tx', { drop: true });
  assert.ok(r2.moved, 'table placed: ' + r2.note);
  assert.ok(Math.hypot(add[0].x - rt.x, add[0].y - rt.y) > E.CATALOG[rt.code].w + 0.8, 'table away from the other');
  assert.strictEqual(E.validate(big, BL).filter(i => i.level === 'error').length, e0, 'no new errors');
  const full = E.tableGroup(rt.code, rt.x, rt.y, { chairsPerRound: 6 }, 'ty'); items.push(...full);
  const r3 = E.smartPlace(room, items, 'ty', { drop: true });
  assert.ok(r3.moved || /אין מקום/.test(r3.note), 'full room reports');
  // שולחן נגרים ראשון שנגרר לחדר בלי שולחן נגרים: נצמד לקיר המרכזי
  const its2 = items.filter(i => E.CATALOG[i.code].type !== 'bench' && !/^bc/.test(i.id));
  const b = { id: 'b2', code: '1.1', x: room.L / 2, y: room.W / 2, rot: 0 }; its2.push(b);
  E.smartPlace(room, its2, 'b2', { drop: true });
  assert.strictEqual(b.wall, cw, 'first bench on central wall');
  // ספרייה שנגררה לתוך דלת מחליקה הצידה
  const door = room.openings.find(o => o.type === 'door');
  const sh2 = { id: 'lib', code: '5.1', x: 0, y: 0, rot: 0 }; Object.assign(sh2, E.onWall(room, door.wall, door.offset + door.width / 2, 0.4), { wall: door.wall }); items.push(sh2);
  E.smartPlace(room, items, 'lib');
  const tl = t(sh2);
  assert.ok(sh2.wall !== door.wall || tl + 0.8 <= door.offset + 0.011 || tl - 0.8 >= door.offset + door.width - 0.011, 'library off the door');
  console.log('OK19 smart placement (sign, table, bench, library)', errs0);
}
{
  // הצעת מחיר לפי חבילות (אייל 24.12): מחיר ידני לחבילה, חבילה נוספת, והעלות לא יוצאת ללקוח
  const room = E.sampleRoom(), items = E.autoLayout(room, { seating: 'young', age: 'young' }).items.concat([{ id: 'y1', code: 'Y1', x: 1, y: 1, rot: 0 }, { id: 'p1', code: 'P1', x: 1, y: 1, rot: 0 }, { id: 'z', code: 'Z03', x: 1, y: 1, rot: 0 }]);
  const pr = E.pricing(items, { toolsTier: 'basic', printerTier: 'pro', toolsCnc: true, delivery: 'ta' });
  const q0 = E.quotePackages(pr, items, {});
  assert.strictEqual(q0.total, pr.subtotal, 'packages sum to the priced rows'); assert.strictEqual(q0.cost, pr.cost); assert.strictEqual(q0.profit, pr.profit);
  assert.strictEqual(q0.packages.filter(p => /התקנה/.test(p.name)).length, 1, 'one delivery + install package');
  const inst = q0.packages.find(p => p.key === 'install');
  const q1 = E.quotePackages(pr, items, { prices: { install: 9000 }, base: { install: inst.calc - 100 }, extras: [{ id: 'x1', name: 'הדרכת צוות', desc: 'שני מפגשים\nחוברת פעילויות', cost: 1000, price: 2500 }] });
  assert.strictEqual(q1.total, q0.total - inst.calc + 9000 + 2500); assert.strictEqual(q1.profit, q1.total - q0.cost - 1000);
  assert.strictEqual(q1.packages.find(p => p.key === 'install').moved, inst.calc - 100, 'warns that the calculated price moved');
  assert.strictEqual(E.quotePackages(pr, items, { prices: { install: 0 } }).packages.find(p => p.key === 'install').price, 0, 'zero is a price');
  const out = JSON.stringify(E.clientQuote(q1));
  assert.ok(!/cost|profit|calc|markup|moved/.test(out), 'no internal fields'); assert.ok(!/יאשה|עלות|הערכה|מחיר לפי|₪|מקסטוק|הום סנטר|בראנד|HUNTER/.test(out), 'no supplier or cost text');
  Object.keys(E.CATALOG).forEach(code => assert.ok(!/יאשה|עלות|מחיר|הערכה/.test(E.clientName({ code, name: '' })), code + ' client name is clean'));
  console.log('OK20 client quote packages');
  // מבנה ההצעה (אייל 26.12): חזון ושימושים, הדמיות, בסיס, תוספות, גיל, ורק בסוף כסף
  import('../quote.js').then(({ quoteDoc, quoteDefaults, upgradeQuote }) => {
    // חדר ישן: הנוסח הקודם מתחלף, תוספת ידנית נשארת, והרצה חוזרת לא נוגעת במה שהוקלד אחר כך
    const old = upgradeQuote({ pay: 'שוטף 30', terms: 'העבודה מתחילה לאחר אישור ההצעה והעברת מקדמה.\nההתקנה בחופשת פסח.' });
    assert.deepStrictEqual(old, { terms: 'ההתקנה בחופשת פסח.', payOld: 'שוטף 30', payRev: 1 });
    assert.strictEqual(upgradeQuote(Object.assign(old, { pay: '100% מראש' })).pay, '100% מראש');
    assert.ok(!('terms' in upgradeQuote({ terms: 'העבודה מתחילה לאחר אישור ההצעה והעברת מקדמה.' })));
    const quote = E.clientQuote(q1), P = { room, items, prefs: { age: 'young' } }, def = quoteDefaults(P, E, v => v, quote);
    const html = quoteDoc(Object.assign({ training: { free: 4, hours: 20, rate: 600 }, to: 'א', school: 'ב', date: '1', until: '2', ageGroup: 'young', quote, pics: [{ kind: 'plan', html: '<svg>', caption: 'תוכנית' }, { kind: 'today', html: '<img>', caption: 'היום' }, { kind: 'render', html: '<img>', caption: 'הדמיה' }] }, def));
    const at = ['מה עושים בחדר', 'המצב הקיים', 'השינוי: כך המרחב ייראה', 'פריסת המרחב במבט על', 'אינן מחייבות', 'לפי מדידה וביקור', 'חבילת הבסיס', 'תוספות אפשריות', 'התאמה לשכבת הגיל', 'הצעת המחיר המפורטת', 'סה״כ משוער', 'קנה מידה בלבד', 'בהתאם לתכולה'].map(s => html.indexOf(s));
    assert.ok(at.every((x, i) => x > (i ? at[i - 1] : 0)), 'section order ' + at);
    assert.ok(!/₪/.test(html.slice(0, at[9])), 'no money before the price section'); assert.ok(!/יאשה|עלות|רווח/.test(html), 'nothing internal');
    assert.ok(html.includes('₪12,000') && html.indexOf('₪12,000') > at[10] && html.includes('כלול, ללא חיוב'), 'training: 4 hours free, 20 hours optional and outside the total');
    ['20% במעמד החתימה', '30% באישור', '50% במסירת החדר', '45 ימי עסקים', 'לוח זמנים', 'מה לא כלול במחיר', 'לא מתווסף מע״מ'].forEach(t => assert.ok(html.indexOf(t) > at[9], t)); assert.ok(/היתרה: <span class="qblank">/.test(quoteDoc({ to: '', school: '', until: '', quote, pics: [], pay: 'היתרה: ____' })), 'open terms print as a blank line');
    assert.ok(!/הדפסת תלת|חריטה וחיתוך|הכשרת הצוות/.test(def.addons), 'what is already in the quote is not offered again');
    assert.ok(/הדפסת תלת/.test(quoteDefaults(P, E, v => v, { packages: [] }).addons));
    console.log('OK21 client quote structure');
  }).catch(e => { console.error(e); process.exit(1); });
}

{
  // סידור לפי אזורים (אייל 24.12): קיר כוח, ספרייה, קיר השראה, גלריה ולגו; מרווחים קטנים לפני שמורידים שולחן
  const door = { id: 'd', wall: 'S', type: 'door', offset: 0.4, width: 0.9, sill: 0, height: 2.1 }, mk = (L, W) => ({ L, W, H: 2.8, openings: [door] });
  [[5, 5], [4.5, 6], [6, 7], [7.2, 5.6], [9, 7]].forEach(([L, W]) => {
    const room = mk(L, W), r = E.autoLayout(room, { seating: 'zones' }), n = L + 'x' + W, code = c => r.items.filter(i => i.code === c).length;
    assert.strictEqual(E.validate(room, r.items).filter(i => i.level === 'error').length, 0, n + ' no errors');
    assert.ok(r.items.some(i => i.id === 'bench2' || i.id === 'drawers'), n + ' full power wall'); assert.ok(code('T01'), n + ' title');
    assert.strictEqual(r.seating.placed, 2, n + ' keeps both tables'); assert.strictEqual(E.chairCount(r.items), L * W >= E.RULES.hugeRoom ? 24 : 18, n + ' 18 places, and 6 more at the heavy table of a very large room');
    const opp = { N: 'S', S: 'N', E: 'W', W: 'E' }[r.centralWall], q = r.items.filter(i => /^QW/.test(i.code));
    assert.ok(q.length >= 3, n + ' quotes'); assert.ok(new Set(q.map(i => E.CATALOG[i.code].font)).size >= 3); assert.ok(q.some(i => i.wall === opp));
    const sh = r.items.find(i => i.id === 'shelf'); assert.ok(sh && sh.wall !== opp, n + ' library by the power wall');
  });
  const big = E.autoLayout(mk(8, 7), { seating: 'zones' }); assert.ok(big.items.some(i => i.code === 'LG1') && !big.items.some(i => i.group === 'lego' && E.CATALOG[i.code].type === 'chair'), 'lego without chairs');
  assert.ok(E.autoLayout(mk(8, 7), { seating: 'zones', middle: 'bench' }).items.some(i => i.id === 'rb0'), 'carpentry tables in the middle');
  const small = E.autoLayout(mk(5, 5), { seating: 'zones' }), t = E.tightSpots(small.items); assert.ok(t.length && t[0].score < 90, 'tight passage gets a low score');
  assert.ok(E.THEMES.length >= 4 && E.THEMES.every(x => E.PALETTE[x.look.central] && E.PALETTE[x.look.accent] && E.PALETTE[x.look.wall] && x.poufs.length === 5 && !x.look.floor));
  const d = E.applyDesignOps({ items: [], prefs: {}, look: { floor: 'tile' } }, [{ op: 'look', key: 'theme', value: 'sea' }]); assert.strictEqual(d.state.look.floor, 'tile', 'theme keeps the floor'); assert.strictEqual(E.themeOf(d.state.look).id, 'sea');
  console.log('OK21 zones layout');
}

{
  // פריטי השראה (24.12): קיר גלגלי שיניים נגיש, לוחות שרטוט וקיר רעיונות, עם מחיר משוער ובלי ההערה בטקסט ללקוח
  const door = { id: 'd', wall: 'E', type: 'door', offset: 4.6, width: 0.9, sill: 0, height: 2.05 }, room = { L: 7, W: 7, H: 2.9, openings: [door] };
  const r = E.autoLayout(room, { seating: 'zones' }), it = c => r.items.find(i => i.code === c);
  ['GW1', 'BP1', 'CL1', 'I1'].forEach(c => assert.ok(it(c) && it(c).auto, c));
  assert.ok(it('GW1').z <= 1, 'gears at child height'); assert.strictEqual(E.validate(room, r.items).filter(i => i.level === 'error').length, 0);
  const rows = E.pricing(r.items, {}).rows; ['GW1', 'BP1', 'CL1'].forEach(c => { const q = rows.find(x => x.code === c); assert.ok(q.cost > 0 && q.unit > q.cost, c + ' priced'); assert.ok(!/משוער/.test(E.clientName(q)), 'client text has no cost note'); });
  console.log('OK22 inspiration items');
}

{
  // עריכת ההצעה (אייל 24.12): ערכה לפי גיל, הסרה והוספה, והמחיר והעלות עוקבים
  const room = E.sampleRoom(), items = E.autoLayout(room, { seating: 'zones' }).items.filter(i => !['G1', 'C1', 'C2'].includes(i.code)).concat(['G1', 'C1', 'C2'].map(code => ({ id: 't' + code, code, x: 1, y: 1, rot: 0 }))), T = o => E.pricing(items, Object.assign({ delivery: 'ta' }, o)), Q = (pr, q) => E.quotePackages(pr, items, q || {});
  const y = E.toolsKit({ tier: 'age', age: 'young' }), o = E.toolsKit({ tier: 'age', age: 'older' });
  assert.ok(!y.rows.some(r => ['press', 'saw', 'pliers'].includes(r.id)) && o.rows.some(r => r.id === 'press'), 'no drill press for the young');
  assert.strictEqual(new Set(E.TOOLS_KIT.items.map(i => i.id)).size, E.TOOLS_KIT.items.length, 'unique tool ids');
  const a = T({ toolsTier: 'ext' }), b = T({ toolsTier: 'ext', toolsEdits: { press: { qty: 0 }, clamp: { qty: 4, cost: 20 } } }), tls = p => p.rows.find(r => r.code === 'TLS');
  assert.strictEqual(tls(b).cost, Math.round(tls(a).cost - 399 - 360 + 80)); assert.strictEqual(Q(b).packages.find(p => p.key === 'tools').name, 'חבילת כלים');
  assert.ok(!/מקדחת עמוד/.test(JSON.stringify(E.clientQuote(Q(b)))));
  const c = T({ qty: { G1: 0, DLV: 0 }, custom: [{ id: 'q1', pkg: 'soft', name: 'וילון', qty: 2, cost: 100 }, { id: 'q2', pkg: 'tools', name: 'אקדח דבק', qty: 3, cost: null }] }), qc = Q(c, { text: { C2: 1, 'paint:art': 0 } });
  const g = a.rows.find(r => r.code === 'G1'), base = T({});
  assert.strictEqual(c.subtotal, base.subtotal - g.total - base.rows.find(r => r.code === 'DLV').total + 260); assert.strictEqual(qc.total, c.subtotal); assert.strictEqual(qc.cost, c.cost);
  assert.deepStrictEqual(qc.off.map(x => x.id).sort(), ['DLV', 'G1', 'paint:art']); assert.deepStrictEqual(qc.missing, ['אקדח דבק']);
  const out = JSON.stringify(E.clientQuote(qc)); assert.ok(/וילון/.test(out) && !/איורי קיר|גלריית/.test(out) && !/cost|mode|"id"|planQty/.test(out));
  assert.ok(!T({ toolsEdits: Object.fromEntries(E.TOOLS_KIT.items.map(i => [i.id, { qty: 0 }])) }).rows.some(r => r.code === 'TLS'), 'empty kit is no row');
  console.log('OK23 quote editing');
}

{
  // שולחן נגרים כבד 200×100 (אייל 24.12): נוסף לבד רק בחלל גדול מאוד, בלי לבוא במקום שולחן אחר; בכל חדר לפי בקשה
  const door = { id: 'd', wall: 'S', type: 'door', offset: 0.4, width: 0.9, sill: 0, height: 2.1 }, mk = (L, W) => ({ L, W, H: 2.9, openings: [door] });
  const lay = (L, W, p) => { const room = mk(L, W), r = E.autoLayout(room, Object.assign({ seating: 'zones' }, p)); assert.deepStrictEqual(E.validate(room, r.items).filter(i => i.level === 'error'), [], L + 'x' + W); assert.strictEqual(new Set(r.items.map(i => i.id)).size, r.items.length, 'unique ids'); return r; };
  const n = (r, c) => r.items.filter(i => i.code === c).length;
  assert.strictEqual(n(lay(7, 8), 'W1'), 0, 'not in a regular room');
  const one = lay(8, 8), two = lay(10, 8.5);
  assert.strictEqual(n(one, 'W1'), 1); assert.strictEqual(n(two, 'W1'), 2); assert.strictEqual(n(two, '3.1'), 2, 'round tables stay');
  assert.ok(!E.tightSpots(two.items).length, 'wide passages around the heavy tables');
  assert.strictEqual(E.CATALOG.W1.w, 2); assert.strictEqual(E.CATALOG.W1.d, 1);
  const w = two.items.find(i => i.code === 'W1'); assert.strictEqual(two.items.filter(i => i.group === w.group && i !== w).length, 6, '6 seats');
  const older = lay(7, 7, { middle: 'heavy', age: 'older', extras: ['W1'] }); assert.strictEqual(n(older, 'W1'), 3); assert.ok(older.items.filter(i => i.code === 'W1').every(i => i.h === 0.7), 'bench height by age');
  assert.strictEqual(older.items.filter(i => i.code === 'W1' && !i.auto).length, 1, 'only the asked one counts as a request');
  const row = E.pricing(two.items, {}).rows.find(r => r.code === 'W1'); assert.strictEqual(row.cost, 5310); assert.strictEqual(row.markup, 80); assert.strictEqual(E.clientName(row), 'שולחן נגרים כבד מעץ מלא, רגליים מסיביות, 2 מלחציים'); assert.strictEqual(E.clientSize ? E.clientSize(row) : '', E.clientSize ? '200×100×60 ס״מ' : '');
  console.log('OK24 heavy carpentry table');
}
{
  // שולחן נגרים קנוי R1 (אייל 24.12): רק לפי בקשה, בלי כיסאות, גובה קבוע, רכש 30%, בלי שם הספק ללקוח
  const room = { L: 7, W: 7, H: 2.9, openings: [{ id: 'd', wall: 'S', type: 'door', offset: 0.4, width: 0.9, sill: 0, height: 2.1 }] };
  const lay = p => E.autoLayout(room, Object.assign({ seating: 'zones' }, p)), n = r => r.items.filter(i => i.code === 'R1').length;
  assert.strictEqual(n(lay()), 0, 'never by itself');
  ['young', 'older'].forEach(age => {
    const r = lay({ age, extras: ['R1'] }), it = r.items.find(i => i.code === 'R1'); assert.strictEqual(n(r), 1);
    assert.strictEqual(r.items.filter(i => i !== it && i.group === it.group).length, 0, 'no chairs'); assert.strictEqual(it.h || E.CATALOG.R1.h, 0.85, 'fixed height');
    const v = E.validate(room, r.items); assert.deepStrictEqual(v.filter(i => i.level === 'error'), []); assert.ok(v.some(i => i.rule === 'height' && i.level === 'info'), 'height note');
    const row = E.pricing(r.items, {}).rows.find(x => x.code === 'R1'); assert.strictEqual(row.cost, 2898); assert.strictEqual(row.markup, 30); assert.strictEqual(row.purchased, true);
    assert.strictEqual(E.clientName(row), 'שולחן נגרים מקצועי מעץ בוק, 2 מלחציים ומדף'); console.log('R1 client unit', row.unit);
  });
  console.log('OK25 bought beech workbench');
}
{
  require('../models/catalog.js'); // מקדחת העמוד
  // שכבת גיל (אייל 29.12): קודם בוחרים גן, יסודי או תיכון, והכל נגזר מזה
  const mk = (L, W) => ({ L, W, H: 2.9, openings: [{ id: 'd', wall: 'S', type: 'door', offset: 0.4, width: 0.9, sill: 0, height: 2.1 }] });
  const lay = (stage, room, o) => E.autoLayout(room, Object.assign(E.stagePrefs({ seating: 'zones' }, stage), o)), n = (r, c) => r.items.filter(i => i.code === c).length, qs = r => r.items.map(i => i.code).filter(c => /^Q[A-Z]\d/.test(c));
  [mk(7, 6), mk(8, 7), mk(10, 8)].forEach(room => {
    const g = lay('gan', room, { basic: false, corner: 'both' }) /* חדר גן שנשמר לפני 30.12 */, y = lay('elementary', room), h = lay('high', room);
    [g, y, h].forEach(r => assert.deepStrictEqual(E.validate(room, r.items).filter(i => i.level === 'error'), []));
    assert.strictEqual(n(g, 'LG1'), 1); assert.strictEqual(n(g, 'SH1'), 1); assert.ok(n(g, '3.1') >= 2); assert.strictEqual(n(g, 'R1'), 0);
    assert.strictEqual(n(y, 'LG1') + n(y, 'SH1') + n(y, 'R1'), 0); assert.ok(n(y, '2.1') >= 2);
    assert.ok(n(h, 'R1') >= 1, 'real joiner benches'); assert.strictEqual(n(h, 'M01'), 1); ['LG1', 'SH1', 'G1', 'GW1', 'CL1', '3.1'].forEach(c => assert.strictEqual(n(h, c), 0, c + ' is not for high school')); assert.ok(!h.items.some(i => ['rug', 'pouf'].includes(E.CATALOG[i.code].type)));
    assert.ok(qs(g).length && qs(g).every(c => /^QK/.test(c)) && qs(y).length && qs(y).every(c => /^QW/.test(c)) && qs(h).length && qs(h).every(c => /^QH/.test(c)), 'quotes by stage');
    assert.ok(h.items.filter(i => E.CATALOG[i.code].type === 'chair').every(i => i.seat === 0.46));
  });
  const R = mk(8, 7);
  assert.strictEqual(n(lay('gan', R, { basic: false, corner: 'shade' }), 'LG1'), 0); assert.strictEqual(n(lay('gan', R, { basic: false, corner: 'shade' }), 'SH1'), 1);
  assert.strictEqual(n(lay('gan', R, { corner: 'lego' }), 'LG1'), 1); assert.strictEqual(n(lay('gan', R, { corner: 'lego' }), 'SH1'), 0);
  assert.ok(n(lay('high', R, { roundTables: 1 }), 'R1') >= 1, 'asking for a round table does not drop the joiner benches');
  assert.strictEqual(n(lay('high', R, { printers: 0 }), 'P1'), 0);
  // הפלטה מתחלפת לשכבה, הרצפה נשארת, ופלטה שמתאימה לשכבה לא נדרסת
  const lk = E.stageLook(Object.assign({}, E.LOOK_DEFAULT, { floor: 'wood' }), 'high'); assert.strictEqual(E.themeOf(lk).neutral, true); assert.strictEqual(lk.floor, 'wood'); assert.strictEqual(E.stageLook(lk, 'high'), lk);
  assert.ok(E.themesFor('high', lk).every(t => t.neutral) && E.themesFor('high', lk).length >= 3); assert.ok(E.themesFor(null, E.LOOK_DEFAULT).every(t => !t.only), 'rooms without a stage keep their palettes');
  // מה שהמשתמש הוסיף או הוריד נשאר בהחלפת שכבה
  const kept = E.stagePrefs({ extras: ['A1'], removed: { K1: 1 }, roundTables: 2 }, 'high'); assert.deepStrictEqual([kept.extras, kept.removed, kept.roundTables, kept.age], [['A1'], { K1: 1 }, null, 'teen']);
  // כלים לבוגרים רק בתיכון
  const kit = age => E.toolsKit({ tier: 'age', age }).rows.filter(r => r.qty > 0).map(r => r.id); assert.ok(kit('teen').includes('jigsaw')); assert.ok(!kit('young').includes('jigsaw') && !kit('older').includes('solder'));
  // מחירי הנגרות של יאשה תקפים בכל גובה (אייל 29.12)
  const cost = age => E.pricing([{ id: 'b', code: '1.1', x: 1, y: 1, rot: 0, h: age === 'teen' ? 0.85 : 0.6 }], { age }).rows.find(r => r.code === '1.1').cost; assert.strictEqual(cost('teen'), cost('young'));
  assert.ok(!lay('high', R).notes.some(t => /מחיר.*גובה/.test(t)));
  // ארונות לפי מחירי יאשה (אייל 29.12): הערכה, רווח נגרות 80%, והארון הנמוך יורד יחד עם המקדחה
  const it = (code, h) => ({ id: code, code, x: 1, y: 1, rot: 0 }), pr = (codes, o) => E.pricing(codes.map(c => it(c)), Object.assign({ stage: 'high', age: 'teen', toolsTier: 'age' }, o)), rw = (p, c) => p.rows.find(x => x.code === c);
  const cab = pr(['K1', 'K2', 'M01']); assert.strictEqual(cab.missing, 0); assert.deepStrictEqual(['K1', 'K2', 'PST'].map(c => [rw(cab, c).cost, rw(cab, c).markup, rw(cab, c).unit]), [[2183, 80, 3929], [1091.5, 80, 1965], [519.2, 80, 935]]);
  assert.ok(!rw(pr(['K1'], { toolsPress: true }), 'PST'), 'only when the press stands in the room'); assert.ok(!rw(pr(['M01'], { qty: { PRS: 0 } }), 'PST')); assert.ok(!rw(pr(['M01'], { qty: { PST: 0 } }), 'PST'));
  const pk = E.quotePackages(cab, ['K1', 'K2', 'M01'].map(c => it(c)), {}), names = JSON.stringify(E.clientQuote(pk)); assert.ok(names.includes('ארון בירץ׳ נמוך למקדחה') && !/משוער|יאשה/.test(names), 'client text is clean'); assert.strictEqual(pk.packages.find(p => p.key === 'press').price, 650 + 935);
  console.log('OK26 age stages');
}
{ // 27. הדמיות מדויקות (אייל 29.12): שלט לכל אזור, הפרומפט מתאר רק את מה שהזווית רואה, ורהיטים שאינם שלנו לא מוצעים מעצמם
  const room = { L: 7, W: 6, H: 2.8, openings: [{ id: 'd', wall: 'E', type: 'door', offset: 0.6, width: 0.9, sill: 0, height: 2.1 }] }, L = E.autoLayout(room, E.stagePrefs({ seating: 'zones' }, 'high'));
  const has = c => L.items.some(i => i.code === c), look = E.stageLook(E.LOOK_DEFAULT, 'high');
  ['T01', 'Z01', 'Z02', 'Z07', 'Z08'].forEach(c => assert.ok(has(c), 'high school has ' + c));
  [['Z07', /^printer/], ['Z08', /^press$/]].forEach(([z, id]) => { const s = L.items.find(i => i.code === z); assert.ok(L.items.some(i => id.test(i.id) && i.wall === s.wall), z + ' hangs on the wall of its machine'); });
  const all = Object.fromEntries(L.items.map(i => [i.id, { share: 0.1, u: 0.5 }])), noPress = Object.assign({}, all); delete noPress.press;
  const pr = (items, windows) => E.renderPrompt(room, L.items, '', look, { signsHidden: true, view: { items, walls: { N: { share: 0.3, u: 0.5 }, W: { share: 0.1, u: 0.1 } }, windows } });
  assert.ok(/drill press/.test(pr(all, 1)) && !/drill press/.test(pr(noPress, 1)), 'only what the camera sees');
  assert.ok(/NO window/.test(pr(all, 0)) && !/through these windows/.test(pr(all, 0)) && /Every window stays/.test(pr(all, 1)));
  assert.ok(!/Hebrew text and logos kept/.test(pr(all, 1)) && pr(all, 1).length < 4500);
  ['M02', 'M03', 'M04', 'M06', 'M15'].forEach(c => assert.ok(E.CATALOG[c].base, c + ' is gallery only'));
  console.log('OK27 accurate renders');
}
{ // 28. חבילת בסיס לגן (אייל 30.12): שולחן נגרים ולוח כלים ברוחב הקיר, 2 עגולים (110, ובצפוף 100), ספריית חומרים, ושטיח + לגו רק אם יש מקום
  const LS = require('../layout-score.js'), door = { id: 'd', wall: 'S', type: 'door', offset: 0.3, width: 0.9, sill: 0, height: 2.1 };
  const pf = o => Object.assign(E.stagePrefs({ seating: 'zones' }, 'gan'), { fill: false }, o), lay = (room, o) => LS.bestLayout(room, pf(o)), n = (r, ...c) => r.items.filter(i => c.includes(i.code)).length;
  const big = { L: 6, W: 7, H: 2.8, openings: [door] }, small = { L: 4, W: 5, H: 2.8, openings: [door] };
  const niche = { L: 5.5, W: 6, H: 2.8, centralWall: 'N', openings: [door, { id: 'a', wall: 'N', type: 'obstacle', offset: 0, width: 1.4, sill: 0, height: 2.8, depth: 0.6 }, { id: 'b', wall: 'N', type: 'obstacle', offset: 3.5, width: 2, sill: 0, height: 2.8, depth: 0.6 }] };
  [big, niche].forEach(room => {
    const r = lay(room), b = r.items.find(i => i.id === 'bench'), p = r.items.find(i => i.id === 'panel');
    assert.deepStrictEqual(E.validate(room, r.items).filter(i => i.level !== 'info'), []);
    assert.strictEqual(b.code, '1.4'); assert.strictEqual(b.w, p.w, 'board as wide as the bench'); assert.strictEqual(b.wall, p.wall);
    assert.strictEqual(n(r, '3.1', '3.3'), 2); assert.strictEqual(n(r, '5.1', '5.2', '5.3'), 1);
    assert.strictEqual(n(r, 'SH1', 'P1', 'G1', 'GW1', 'CL1', 'I1'), 0, 'not in the base'); assert.strictEqual(n(r, 'C1'), n(r, 'LG1'), 'rug and Lego come together');
    assert.ok(r.items.some(i => i.code === 'T01'), 'title sign stays'); assert.ok(r.score.total > 70);
  });
  assert.strictEqual(lay(niche).items.find(i => i.id === 'bench').w, 2.06, 'fills the niche');
  assert.strictEqual(n(lay(big), 'LG1'), 1); assert.strictEqual(n(lay(big), '3.1'), 2);
  assert.strictEqual(n(lay(small), 'LG1'), 1, 'Lego before a second round table'); assert.strictEqual(n(lay(small), '3.1', '3.3'), 1); assert.ok(lay(small).notes.some(t => /שולחן עגול שני לא נכנס/.test(t)));
  assert.strictEqual(n(lay(big, { corner: 'none' }), 'C1', 'LG1'), 0); assert.strictEqual(n(lay(big, { corner: 'both' }), 'SH1'), 1); assert.strictEqual(n(lay(big, { printers: 1 }), 'P1'), 1);
  const cost = w => E.pricing([{ id: 'bench', code: '1.4', x: 1, y: 1, rot: 0, w }], {}).rows.find(r => r.code === '1.4').cost; assert.deepStrictEqual([cost(2), cost(2.4), cost(4.8)], [1652, 1652, 3304]);
  assert.strictEqual(E.pricing([{ id: 'a', code: '3.3', x: 1, y: 1, rot: 0 }], {}).rows.find(r => r.code === '3.3').cost, 2537);
  // לוח הצל: מחיר יאשה + 50%
  const o = E.shadowOffer(); assert.deepStrictEqual([o.cost, o.price, o.profit, o.markup], [1787, 2681, 894, 50]); assert.ok(!/יאשה/.test(o.name));
  assert.strictEqual(E.pricing([{ id: 'y', code: 'Y1', x: 1, y: 1, rot: 0 }], {}).rows.find(r => r.code === 'Y1').markup, 50);
  assert.ok(!E.stagePrefs(pf(), 'elementary').basic);
  console.log('OK28 kindergarten base package');
  // מילוי החדר לפי המקום (אייל 30.12)
  assert.strictEqual(E.stagePrefs({}, 'gan').fill, true); assert.ok(!E.stagePrefs(pf({ fill: true }), 'high').fill);
  [[small, 0], [niche, 0], [big, 0], [{ L: 7, W: 8, H: 2.8, openings: [door] }, 1]].forEach(([room, min]) => {
    const a = lay(room), b = lay(room, { fill: true }), add = b.items.filter(i => /^fill-/.test(i.id)), money = r => E.pricing(r.items, { stage: 'gan' });
    assert.ok(add.length >= min, 'filled ' + add.length); assert.ok(add.every(i => i.auto), 'removing one is remembered');
    assert.deepStrictEqual(E.validate(room, b.items).filter(i => i.level !== 'info'), []); assert.ok(money(b).profit > money(a).profit);
    assert.ok(n(b, 'LG1') >= n(a, 'LG1')); assert.strictEqual(n(b, 'Y1', 'SH1', 'P1'), 0); assert.strictEqual(b.items.filter(i => /^quote-/.test(i.id)).length, 2);
    add.forEach(i => { const f = E.bbox(E.footprint(i)); b.items.filter(t => /^(rt|lego)/.test(t.id)).forEach(t => { const g = E.bbox(E.footprint(t)); assert.ok(Math.hypot(Math.max(0, g.x0 - f.x1, f.x0 - g.x1), Math.max(0, g.y0 - f.y1, f.y0 - g.y1)) >= 0.59, i.id + ' near ' + t.id); }); });
  });
  console.log('OK30 kindergarten fill');
  // פינה פתוחה בתוך הגן, ובלי מדפסת ובלי "אופס" בברירת המחדל (אייל 30.12)
  const oldGan = E.stagePrefs({ seating: 'zones' }, 'gan'); delete oldGan.basic; delete oldGan.fill;
  [oldGan, E.stagePrefs({ seating: 'zones' }, 'gan')].forEach(q => assert.strictEqual(LS.bestLayout(big, q).items.filter(i => i.code === 'P1' || i.code === 'QK2').length, 0));
  const w0 = { id: 'w', wall: 'E', type: 'window', offset: 1, width: 1.5, sill: 0.9, height: 1.2 };
  [[5, 4, 'SE'], [3.6, 3.4, 'NE'], [6, 5, 'SW'], [5, 3.5, 'SEW'], [4, 4, 'S'], [4, 3.5, 'NW']].forEach(([L, W, op]) => {
    const R = E.setOpen({ L, W, H: 2.8, openings: [Object.assign({}, w0), Object.assign({}, door)] }, op.split('')), b = LS.bestLayout(R, E.stagePrefs({ seating: 'zones' }, 'gan'));
    assert.ok(R.openings.every(o => op.indexOf(o.wall) < 0)); assert.ok(op.indexOf(b.centralWall) < 0);
    assert.ok(b.items.every(i => !i.wall || op.indexOf(i.wall) < 0), 'nothing hangs on an open side'); assert.ok(b.items.every(i => { const f = E.bbox(E.footprint(i)); return f.x0 > -0.05 && f.y0 > -0.05 && f.x1 < L + 0.05 && f.y1 < W + 0.05; }), 'inside');
    assert.ok((op.length === 3 || b.items.some(i => i.id === 'shelf' && i.wall === b.centralWall) || R.openings.some(o => o.wall === b.centralWall) || b.items.find(i => i.id === 'bench').w >= E.wallLen(R, b.centralWall) - 0.05) && (b.items.some(i => i.id === 'shelf') || b.notes.some(t => /לספריית החומרים/.test(t))) && b.items.some(i => i.id === 'rt0' || i.code === 'LG1'), 'base ' + op);
    assert.deepStrictEqual(E.validate(R, b.items).filter(i => i.level === 'error'), []);
    E.setOpen(R, []); assert.ok(!R.open && !R.shut && R.openings.length === 2, 'openings come back');
  });
  assert.deepStrictEqual(E.defaultOpen({ L: 5, W: 4, H: 2.8, openings: [] }), ['S', 'E']);
  console.log('OK31 kindergarten corner');
  // החדר של אייל (30.12): קיר כוח מקצה לקצה, לגו ראשון, ספרייה אחת, בלי סוכך. נבדק כחדר וכפינה
  const store = ['5.1', '5.2', '5.3', 'K1', 'K2', 'K3', 'Y2'], win = { id: 'o1', wall: 'N', type: 'window', offset: 1.4, width: 1.6, sill: 1.1, height: 1.2 };
  [[4.2, 3.5, []], [4.2, 3.5, ['N', 'E']], [4, 3.5, ['S', 'E']], [5, 4, ['S', 'E']], [6, 5, ['S', 'E']], [5, 6, []]].forEach(([L, W, op]) => {
    const R = E.setOpen({ L, W, H: 2.8, openings: L === 4 ? [] : [Object.assign({}, win)] }, op), b = LS.bestLayout(R, E.stagePrefs({ seating: 'zones', corner: 'both' }, 'gan')), len = E.wallLen(R, b.centralWall);
    ['bench', 'panel'].forEach(id => assert.ok(b.items.find(i => i.id === id).w >= len - 0.05, id + ' wall to wall ' + L));
    assert.strictEqual(n(b, 'LG1'), 1, 'Lego ' + L + op); assert.strictEqual(n(b, 'C1'), 1); assert.strictEqual(n(b, ...store), 1, 'one library'); assert.strictEqual(n(b, 'SH1', 'G1', 'P1'), 0);
    assert.ok(n(b, '3.1', '3.3') >= 1); assert.deepStrictEqual(E.validate(R, b.items).filter(i => i.level === 'error'), []);
  });
  // "עכשיו כבר אין פינת לגו" (אייל 30.12, 3.6×3.2): בגן הלגו נשאר גם במקום קטן, והשולחן העגול קטן או יורד לפניו. קיר הכוח והספרייה נשארים
  const wn = { id: 'o1', wall: 'N', type: 'window', offset: 0.34, width: 1.43, sill: 1.19, height: 1.1 };
  [[3.6, 3.2, ['N', 'E'], 0], [3.6, 3.2, ['N'], 0], [3.6, 3.4, ['S', 'E'], 0], [3, 3, ['S', 'E'], 0], [2.85, 5, ['E'], 1], [2.85, 5, ['S', 'E'], 0], [2.85, 5, ['S', 'W'], 1], [4.2, 3.5, ['S', 'E'], 1], [2.6, 4.7, ['E'], 1], [2.45, 4.4, ['E'], 1]].forEach(([L, W, op, k]) => {
    const R = E.setOpen({ L, W, H: 2.8, openings: k ? [Object.assign({}, wn)] : [] }, op), b = LS.bestLayout(R, E.stagePrefs({ seating: 'zones' }, 'gan')), len = Math.max(0, ...E.freeSegmentsZ(R, b.centralWall, 1.3, 2.3).map(q => q[1] - q[0])), sh = b.items.find(i => i.id === 'shelf'), t = L + 'x' + W + op;
    assert.strictEqual(n(b, 'LG1'), 1, 'Lego stays ' + t); assert.strictEqual(n(b, 'C1'), 1, 'rug ' + t); assert.strictEqual(n(b, ...store), 1, 'library ' + t);
    const wl = b.items.find(i => i.id === 'bench').w + (sh.wall === b.centralWall ? E.itemSize(sh).w : 0); assert.ok(wl >= len - 0.35, 'power wall end to end ' + t + ' ' + wl);
    if (!n(b, '3.1', '3.3')) assert.ok(b.notes.some(x => /^שולחן עגול לא נכנס/.test(x)), 'says what was left out ' + t);
    assert.deepStrictEqual(E.validate(R, b.items).filter(i => i.level === 'error').map(i => i.msg), [], t);
  });
  assert.deepStrictEqual(E.nicheOpen({ L: 2.85, W: 5, H: 2.8, openings: [wn] }, [0, 180]).length, 1);
  assert.ok(!['N'].includes(E.nicheOpen({ L: 5, W: 3, H: 2.8, openings: [wn] })[0]), 'the front is never the window side');
  assert.deepStrictEqual(E.nicheOpen({ L: 3, W: 4, H: 2.8, openings: [{ id: 'p', wall: 'N', type: 'low', offset: 0, width: 3, sill: 1.2, height: 1.6 }] }), ['N'], 'a low partition is the front');
  console.log('OK32 power wall end to end, Lego first');
}
{
  // ערכת כלים לגן לפי חוזר מנכ״ל 0390 (אייל 30.12)
  const g = E.toolsKit({ tier: 'age', age: 'young', stage: 'gan' }), ids = g.rows.map(r => r.id), y = E.toolsKit({ tier: 'age', age: 'young', stage: 'elementary' });
  ['press', 'saw', 'minisaw', 'file', 'scraper', 'pliers', 'scissors', 'driver', 'ruler', 'square', 'jigsaw', 'solder', 'chisels'].forEach(id => assert.ok(!ids.includes(id), id + ' not in the kindergarten kit'));
  assert.deepStrictEqual(g.rows.filter(r => r.g === 'power').map(r => r.id), ['drill']); assert.ok(/לצוות בלבד/.test(g.rows.find(r => r.id === 'drill').name), '9.1.5 power tools: staff only');
  ['ghammer', 'gsaw', 'gscissors', 'ggoggles'].forEach(id => assert.ok(ids.includes(id), id));
  assert.ok(!y.rows.concat(y.off).some(r => r.only === 'gan') && !/לצוות/.test(y.rows.map(r => r.name).join()), 'other ages unchanged');
  assert.strictEqual(E.toolsKit({ tier: 'age', age: 'young' }).cost, y.cost); assert.ok(!g.off.some(r => r.teen != null));
  const t = E.pricing([], { toolsTier: 'age', age: 'young', stage: 'gan' }).rows.find(r => r.code === 'TLS');
  assert.strictEqual(t.kitName, 'חבילת כלים לגן'); assert.strictEqual(t.cost, g.cost); assert.strictEqual(t.total, Math.round(g.sellBase * 1.3));
  assert.strictEqual(E.toolsKit({ tier: 'age', stage: 'gan', edits: { saw: { qty: 1 } } }).rows.find(r => r.id === 'saw').qty, 1, 'an explicit request still wins');
  // לוח הכלים בתלת-ממד ובהדמיה = הערכה הבטיחותית, בלי צבתות, פצירות וכלי צוות
  const pg = E.pegGroups({ stage: 'gan', tier: 'age', age: 'young' }), keys = pg.main.map(x => x.key);
  ['pliers', 'files', 'drills', 'saws', 'scissors', 'screwdrivers', 'hammers', 'earmuffs'].forEach(k => assert.ok(!keys.includes(k), k + ' not on the kindergarten board'));
  ['kidhammer', 'stubby', 'kidscissors', 'coping', 'handdrill', 'glasses', 'clamps', 'tape', 'sand'].forEach(k => assert.ok(keys.includes(k), k)); assert.strictEqual(pg.main.find(x => x.key === 'kidhammer').n, 4);
  assert.strictEqual(E.pegGroups({ stage: 'elementary', tier: 'age' }), E.PEG_GROUPS); assert.strictEqual(E.pegGroups({ stage: 'gan', tier: 'full' }), E.PEG_GROUPS, 'a full kit shows the full board');
  assert.ok(E.pegGroups({ stage: 'gan', tier: 'age', edits: { pliers: { qty: 2 } } }).main.some(x => x.key === 'pliers'), 'a tool added by hand is shown');
  const pb = [{ id: 'panel', code: 'X6', x: 1, y: 0, rot: 0, wall: 'S' }], rm = { L: 4, W: 4, H: 2.8, openings: [] };
  assert.ok(/no pliers/.test(E.renderPrompt(rm, pb, '', null, { peg: pg }))); assert.ok(!/files together/.test(E.renderPrompt(rm, pb, '', null, { peg: pg }))); assert.ok(/files together/.test(E.renderPrompt(rm, pb, '', null)));
  { // הרצפה והתריס שבתמונה נשארים (אייל 30.12)
  const E2 = require('../engine.js'), rm = { L: 2.6, W: 4.7, H: 2.8, tile: 0.3, openings: [{ id: 'o1', wall: 'N', type: 'window', offset: 0.3, width: 1.4, sill: 1.2, height: 1.2, label: 'חלון עם תריס זברה' }] };
  const t = E2.renderPrompt(rm, [], '', { floor: 'terrazzo' }, { photo: true }); require('assert').ok(/speckled terrazzo tile floor, 30 cm/.test(t) && !/parquet/.test(t) && /roller blind/.test(t) && !/sky and trees/.test(t));
}
console.log('OK29 kindergarten tool kit');
}
/* אייל 30.12: "בתמונה אחת יש חלון ובשנייה עומק לא פרופורציונלי לקיר". קיר שצולם או שיש בו חלון או דלת הוא קיר אמיתי, ולעולם לא נעלם לבד */
{
  const win = { id: 'o1', wall: 'N', type: 'window', offset: 1.6, width: 1.5, sill: 1.2, height: 1.3 }, gan = { L: 4, W: 3.6, H: 2.8, openings: [win] };
  { // נישה (אייל 30.12: "אין את גבולות הנישה"): החדר השמור שלו, חלון על קיר שסומן פתוח, תמונות צפונה ודרומה
    const w0 = { id: 'o1', wall: 'N', type: 'window', offset: 1, width: 1.8, sill: 1, height: 1.2, depth: 0 }, old = { L: 3.6, W: 4, H: 2.8, openings: [], open: ['E', 'N'], shut: [w0] };
    const next = E.provenOpen(old, [0, 180]); assert.deepStrictEqual(next, ['E'], 'three walls and one front');
    E.setOpen(old, next); assert.ok(old.openings.length === 1 && !old.shut, 'the window is back'); assert.strictEqual(E.provenOpen(old, [0, 180]), null, 'fixed once');
    assert.strictEqual(E.provenOpen({ L: 5, W: 4, H: 2.8, openings: [], open: ['S', 'E'] }, []), null, 'no evidence, no change');
    const low = { id: 'l', wall: 'E', type: 'low', offset: 2.9, width: 1.8, sill: 1.18, height: 1.62, depth: 0 }, wl = { id: 'w', wall: 'E', type: 'wall', offset: 0, width: 1.2, sill: 0, height: 2.8, depth: 0 };
    const R = { L: 2.6, W: 4.7, H: 2.8, openings: [Object.assign({}, w0, { offset: 0.34, width: 1.43 }), low, wl] };
    assert.deepStrictEqual(E.defaultOpen(R, [0, 180]), ['E'], 'a partly closed side is the front'); E.setOpen(R, ['E']);
    assert.strictEqual(R.openings.length, 3, 'borders stay on the open side'); assert.deepStrictEqual(E.openGaps(R, 'E'), [[1.2, 2.9]]);
    const p = E.renderPrompt(R, [], {}, 'birch', ''); assert.ok(/NICHE/.test(p) && !/OPEN CORNER/.test(p) && /LOW PARTITION/.test(p));
    E.emptyCanvas(R); assert.strictEqual(R.openings.length, 3); E.setOpen(R, []); assert.ok(!R.openings.some(o => o.type === 'wall'));
  }
  assert.deepStrictEqual(E.defaultOpen(gan, [15, -90]), ['S', 'E'], 'photographed walls stay (the real kindergarten)');
  assert.ok(E.defaultOpen(gan).indexOf('N') < 0, 'a wall with a window stays even without cameras');
  assert.ok(E.defaultOpen({ L: 4, W: 3.6, H: 2.8, openings: [], shut: [win] }).indexOf('N') < 0, 'also when the window was set aside');
  assert.deepStrictEqual(E.defaultOpen({ L: 5, W: 4, H: 2.8, openings: [Object.assign({}, win), Object.assign({}, win, { id: 'o2', wall: 'S' })] }, [0]).filter(w => w === 'N' || w === 'S'), [], 'two facing window walls both stay');
  assert.strictEqual(E.defaultOpen({ L: 5, W: 4, H: 2.8, openings: [win] }, [0, 90, 180, -90]).length, 2, 'photos in all directions do not close the corner');
  // מחיצה נמוכה: קיר עד גובה 1.2, פתוח מעליו. לא נמחקת בקנבס ריק, ופריט גבוה לא נתלה עליה
  const low = { id: 'p', wall: 'E', type: 'low', offset: 0, width: 3.6, sill: 1.2, height: 1.6 }, R = { L: 3, W: 3.6, H: 2.8, openings: [low, { id: 'x', wall: 'N', type: 'obstacle', offset: 0, width: 1, height: 1 }] };
  E.emptyCanvas(R); assert.deepStrictEqual(R.openings.map(o => o.id), ['p']);
  assert.deepStrictEqual(E.freeSegments(R, 'E', 2), []); assert.strictEqual(E.freeSegments(R, 'E', 0.6).length, 1);
  assert.notStrictEqual(E.pickCentralWall(R), 'E', 'never the power wall');
}
/* אייל 30.12: "בסוף צריך לייצר גם תמונה שיש לה הדמייה כוללת". הפרומפט מתאר רק קירות שרואים בה */
{
  const room = { L: 2.85, W: 5, H: 2.8, openings: [{ id: 'o', wall: 'N', type: 'window', offset: 0.46, width: 1.49, sill: 1.25, height: 1.3 }, { id: 'p', wall: 'E', type: 'low', offset: 2.4, width: 2.6, sill: 1.33, height: 1.47 }] };
  const items = E.autoLayout(room, E.stagePrefs({}, 'gan')).items, look = E.stageLook({}, 'gan'), seen = {}; items.forEach(i => { seen[i.id] = { share: 0.1, u: 0.5 }; });
  const view = { items: seen, walls: { S: { share: 0.2, u: 0.3 }, W: { share: 0.2, u: 0.7 } }, windows: 0 };
  const p = E.renderPrompt(room, items, '', look, { overview: 'cut', matched: 2, view, photo: true, signsHidden: true });
  assert.ok(/OVERALL VIEW/.test(p) && /cutaway/.test(p) && /last 2 reference images/.test(p)); assert.ok(!/LOW PARTITION|overlapping arches|sees only part/.test(p)); assert.ok(p.length < 4300, 'room for the reference notes, ' + p.length);
  assert.ok(!/OVERALL|cutaway/.test(E.renderPrompt(room, items, '', look, { view, photo: true })), 'photo renders unchanged'); assert.ok(!/cutaway/.test(E.renderPrompt(room, items, '', look, { overview: 'room', view })));
}
