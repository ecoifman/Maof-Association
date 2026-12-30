// הרצה: node admin/makers/test/camfit.test.js
const assert = require('assert');
const E = require('../engine.js'), F = require('../camfit.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, m + ': ' + a + ' / ' + b);
const win = { id: 'o1', wall: 'N', type: 'window', offset: 0.5, width: 1.4, sill: 1.2, height: 1.3 }, low = { id: 'p', wall: 'E', type: 'low', offset: 0, width: 3.7, sill: 1.25, height: 1.55 };
const real = { L: 2.8, W: 3.7, H: 2.8, openings: [win, low], open: ['S'] }, cam = { x: 1.5, y: 0.1, h: 1.52, yaw: -4, pitch: -21, fov: 54.5 }, A = 4 / 3;
const marksOf = (R, c, ids) => { const o = {}; F.handles(R).forEach(h => { if (ids && !ids.includes(h.id)) return; const q = F.project(c, A, h.at(R, h.len ? h.len(R) * 0.7 : 0)); if (q && q.u > 0 && q.u < 1 && q.v > 0 && q.v < 1) o[h.id] = q; }); return o; };
// קדימה = צפונה, מרכז התמונה
near(F.project({ x: 1, y: 0, h: 1, yaw: 0, pitch: 0, fov: 60 }, A, [1, 3, 1]).u, 0.5, 1e-9, 'centre');
assert.ok(F.project({ x: 1, y: 0, h: 1, yaw: 0, pitch: 0, fov: 60 }, A, [2, 3, 1]).u > 0.5, 'east is right when facing north');
assert.strictEqual(F.project({ x: 1, y: 2, h: 1, yaw: 0, pitch: 0, fov: 60 }, A, [1, 0, 1]), null, 'behind');
// ההערכה של ה-AI (4×3.6, חלון לא במקום, מצלמה רחוקה) → אחרי סימון יושב על התמונה והמידות קרובות לאמת
const guess = JSON.parse(JSON.stringify(real)); Object.assign(guess, { L: 4, W: 3.6 }); Object.assign(guess.openings[0], { offset: 1.6, width: 1.5 }); guess.openings[1].sill = 1.2;
const cam0 = { x: 1, y: 0.4, h: 1.4, yaw: 15, pitch: -12, fov: 62 }, ids = ['c:NE', 'v:NW', 'f:E', 'f:W', 'o:o1:00', 'o:o1:10', 't:p'];
{
  const m = marksOf(real, cam, ids); assert.ok(F.strength(real, m) >= F.NEED);
  const r = F.fit(guess, [{ cam: cam0, aspect: A, marks: m }]);
  assert.ok(r.err[0] < 0.004, 'fits the photo: ' + r.err[0]);
  near(r.room.L / r.room.openings[0].width, 2, 0.1, 'window to wall proportion'); near(r.room.L, 2.8, 0.3, 'width'); near(r.cams[0].yaw, -4, 1.5, 'yaw'); near(r.cams[0].pitch, -21, 1.5, 'pitch');
  assert.strictEqual(guess.L, 4, 'input untouched'); assert.ok(r.strain < 2.5, 'plausible: ' + r.strain);
  const bad = JSON.parse(JSON.stringify(m)); bad['c:NE'].v += 0.15; const q = F.fit(guess, [{ cam: cam0, aspect: A, marks: bad }]); assert.ok(q.strain > 2.5 || q.err[0] > 0.012, 'a badly misplaced point is noticed: ' + q.strain + ' ' + q.err[0]);
  // מידה שנמדדה בסרט לא זזה, ומדייקת את השאר
  const f = F.fit(Object.assign({}, guess, { L: 2.8 }), [{ cam: cam0, aspect: A, marks: m }], { fixed: { L: true } });
  assert.strictEqual(f.room.L, 2.8); near(f.room.openings[0].width, 1.4, 0.05, 'window from a measured wall'); assert.ok(f.err[0] < 0.004);
}
// שתי תמונות יחד: אותו חדר, שתי מצלמות
{
  const c2 = { x: 2.5, y: 1.8, h: 1.45, yaw: -88, pitch: -16, fov: 55 }, R3 = Object.assign({}, real, { open: undefined });
  const r = F.fit(Object.assign({}, guess, { open: undefined }), [{ cam: cam0, aspect: A, marks: marksOf(R3, cam, ids) }, { cam: { x: 3.4, y: 1.8, h: 1.4, yaw: -75, pitch: -15, fov: 62 }, aspect: A, marks: marksOf(R3, c2, ['c:NW', 'c:SW', 'v:NW', 'v:SW']) }]);
  assert.ok(Math.max(...r.err) < 0.006, 'both fit: ' + r.err);
}
// צד פתוח: אין עליו נקודות לסימון
assert.ok(!F.handles(real).some(h => h.wall === 'S')); assert.deepStrictEqual(F.fit(guess, [{ cam: cam0, aspect: A, marks: {} }]).room.L, 4);
console.log('OK camera fit');
