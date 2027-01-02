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
// צד פתוח עם חצי קיר: מסמנים את הפינה, קו הרצפה, הגובה והקצה, ומהם יוצאים הגובה והאורך (אייל 2.1.2027)
{
  const hw = { id: 'h', wall: 'E', type: 'low', offset: 2.1, width: 1.6, sill: 1.2, height: 1.6 }, T = { L: 2.8, W: 3.7, H: 2.8, openings: [win, hw], open: ['E'] }, c = { x: 1.3, y: 0.1, h: 1.5, yaw: 12, pitch: -18, fov: 62 };
  const all = F.handles(T).map(h => h.id); ['c:NE', 'v:NE', 'f:E', 't:h', 'l:h:0', 'l:h:1'].forEach(k => assert.ok(all.includes(k), 'handle ' + k));
  const g = JSON.parse(JSON.stringify(T)); Object.assign(g, { L: 3.3, W: 3.5 }); Object.assign(g.openings[1], { offset: 1.3, width: 2.2, sill: 1.1 });
  const m = marksOf(T, c, ['c:NE', 'c:NW', 'f:E', 'o:o1:00', 'o:o1:10', 'l:h:0', 'l:h:1']); assert.ok(m['l:h:0'], 'near end in the frame');
  const r = F.fit(g, [{ cam: { x: 1.6, y: 0.4, h: 1.4, yaw: 0, pitch: -12, fov: 60 }, aspect: A, marks: m }], { fixed: { L: true } }), o = r.room.openings[1], k = r.room.openings[0].width / 1.4;
  assert.ok(r.err[0] < 0.005, 'half wall fits: ' + r.err[0]); near(o.offset + o.width, r.room.W, 1e-6, 'stays attached to the corner'); near(o.sill / k, 1.2, 0.06, 'height from the photo'); near(o.width / k, 1.6, 0.12, 'length from the photo');
  const q = F.fit(g, [{ cam: { x: 1.6, y: 0.4, h: 1.4, yaw: 0, pitch: -12, fov: 60 }, aspect: A, marks: marksOf(T, c, ['c:NE', 'c:NW', 'f:E', 'o:o1:00', 'o:o1:10', 't:h']) }]); near(q.room.openings[1].width, 2.2, 1e-6, 'an unmarked end keeps the length');
}
// מידה שסומנה "נמדד" אבל סותרת את התמונה: עם loose הקווים יושבים על הנקודות, והסתירה מדווחת (אייל 2.1.2027: "הנקודות זזות לא בהתאמה")
{
  const g = JSON.parse(JSON.stringify(real)); g.L = r0(real.L * 1.5); function r0(v) { return Math.round(v * 100) / 100; }
  const v = [{ cam: { x: g.L / 2, y: 0.4, h: 1.4, yaw: 0, pitch: -12, fov: 60 }, aspect: A, marks: marksOf(real, cam, ['c:NE', 'v:NW', 'f:E', 'f:W', 'o:o1:00', 'o:o1:10']) }], off = f => Math.max(...Object.values(f.on[0]).map(x => x.off));
  const hard = F.fit(g, v, { fixed: { L: true, W: true, window: true } }), loose = F.fit(g, v, { soft: { L: true, W: true, window: true }, loose: true });
  assert.ok(off(hard) > 0.006, 'the wrong measure really conflicts: ' + off(hard)); assert.ok(off(loose) < 0.004, 'every point sits on its line: ' + off(loose)); assert.ok(loose.conflict.length, 'the conflict is reported');
}
console.log('OK camera fit');
/* מרצפות (אייל 30.12): 4 פינות של 2×2 מרצפות נותנות את קנה המידה, גם כשה-AI טעה לגמרי במידות */
{
  const R4 = Object.assign({}, real, { tile: 0.3 }), g = { x: 0.6, y: 1.2, k: 0 }, m = marksOf(R4, cam, ids), T = { nx: 2, ny: 2 };
  [[0, 0], [2, 0], [2, 2], [0, 2]].forEach((c, i) => { m[F.GRID[i]] = F.project(cam, A, F.gridPoint(g, 0.3, c[0], c[1])); });
  const far = Object.assign(JSON.parse(JSON.stringify(guess)), { L: 5.5, W: 6, tile: 0.3 }), r = F.fit(far, [{ cam: cam0, aspect: A, marks: m, tiles: T }]);
  assert.ok(r.err[0] < 0.004, 'grid fit ' + r.err[0]); near(r.room.L, 2.8, 0.08, 'width from tiles'); near(r.room.W - r.cams[0].y, 3.6, 0.1, 'distance to the far wall') /* קצה פתוח שלא רואים אי אפשר למדוד מתמונה אחת */; near(r.cams[0].h, 1.52, 0.05, 'camera height');
  // אותם סימונים עם מרצפת 40: הכל גדל באותו יחס, וההצלבה מעדיפה 30
  const q = F.fit(Object.assign({}, far, { tile: 0.4 }), [{ cam: cam0, aspect: A, marks: m, tiles: T }]); near(q.room.L / r.room.L, 4 / 3, 0.07, 'scales');
  const refs = F.references(r.room, r.cams, [m]), t = F.tileCheck(0.3, refs); assert.strictEqual(t.find(x => x.best).size, 0.3); assert.strictEqual(F.tileCheck(0.3, [{ name: 'c', val: 1.45, lo: 1.3, hi: 1.65 }]).find(x => x.best).size, 0.3, 'tie goes to the common terrazzo size'); assert.ok(!t.find(x => x.size === 0.4).ok, '40 cm: phone at 2 m');
  assert.ok(refs.some(x => x.key === 'low') && refs.some(x => x.key === 'sill'));
  // מצלמה שפונה דרומה: הרשת מסתובבת איתה
  const s = { x: 1.2, y: 3.2, h: 1.5, yaw: 172, pitch: -20, fov: 54 }, gs = { x: 1.8, y: 2, k: 2 }, R5 = Object.assign({}, R4, { open: undefined }), ms = marksOf(R5, s, ['c:SE', 'c:SW', 'v:SE']);
  [[0, 0], [2, 0], [2, 2], [0, 2]].forEach((c, i) => { ms[F.GRID[i]] = F.project(s, A, F.gridPoint(gs, 0.3, c[0], c[1])); });
  const z = F.fit(Object.assign({}, R5, { L: 4 }), [{ cam: { x: 1, y: 3, h: 1.4, yaw: 150, pitch: -12, fov: 60 }, aspect: A, marks: ms, tiles: T }]); near(z.room.L, 2.8, 0.1, 'facing south'); assert.ok(z.err[0] < 0.004);
  console.log('OK tiles give the scale');
}
/* בחירת גודל מרצפת אחר: הכל באותו יחס, חוץ ממה שנמדד בסרט ומגובה התקרה */
{
  const a = F.scaleRoom({ L: 2.85, W: 5, H: 2.8, tile: 0.33, openings: [{ id: 'o1', wall: 'N', type: 'window', offset: 0.46, width: 1.49, sill: 1.25, height: 1.3 }, { id: 'p', wall: 'E', type: 'low', offset: 0, width: 5, sill: 1.3, height: 1.5 }] }, 0.3 / 0.33);
  near(a.L, 2.59, 0.005, 'L'); near(a.W, 4.55, 0.005, 'W'); assert.strictEqual(a.H, 2.8); near(a.openings[0].sill, 1.14, 0.005, 'sill'); assert.strictEqual(a.openings[1].width, a.W); near(a.openings[1].sill + a.openings[1].height, 2.8, 0.005, 'partition stays under the ceiling');
  const b = F.scaleRoom({ L: 3, W: 4, H: 2.8, openings: [{ id: 'w', wall: 'N', type: 'window', offset: 1, width: 1.5, sill: 1, height: 1.2 }] }, 1.5, { window: true }); assert.strictEqual(b.openings[0].width, 1.5); assert.strictEqual(b.openings[0].offset, 1.5);
}
/* הדמיה שלא דומה לסצנה, ומצלמה מאחורי קיר (אייל 30.12) */
{
  const R = { L: 3.31, W: 4.05, H: 2.8, openings: [], open: ['S'] }, c = { x: 4.4, y: 2.13, h: 1.87 };
  assert.ok(F.camBad(R, c), 'behind the east wall'); assert.ok(!F.camBad(Object.assign({}, R, { open: ['E'] }), c)); assert.ok(!F.camBad(Object.assign({}, R, { openings: [{ wall: 'E', type: 'low', sill: 1.2 }] }), c), 'above a low partition');
  assert.ok(!F.camBad(R, { x: 1.7, y: -1.2, h: 1.6 })); assert.ok(F.camBad(R, { x: 1, y: 1, h: 3.4 }));
  const img = f => { const a = new Uint8ClampedArray(96 * 72 * 4); for (let y = 0; y < 72; y++) for (let x = 0; x < 96; x++) for (let k = 0; k < 3; k++) a[(y * 96 + x) * 4 + k] = f(x, y, k); return a; };
  const A1 = img((x, y) => (x > 20 && x < 50 && y > 30 ? 180 : 90)), A2 = img((x, y, k) => (x > 20 && x < 50 && y > 30 ? 230 : 120) - k * 20), B1 = img((x, y) => (y > 10 && y < 25 && x > 55 ? 220 : 60));
  assert.ok(F.sameScene(A1, A2, 96, 72) > 0.9, 'same layout, other colours'); assert.ok(F.sameScene(A1, B1, 96, 72) < F.SAME, 'another picture');
}
{ // השלטים זזים עם מה שצויר: אזור שזז 6 פיקסלים נמצא, ותמונה זהה לא זזה
  const w = 384, h = 288, pic = d => { const a = new Float32Array(w * h).fill(90); for (let y = 80; y < 180; y++) for (let x = 100 + d; x < 220 + d; x++) a[y * w + x] = ((x - d) * (x - d) / 97 | 0) % 2 ? 200 : 140; return F.grad(a, w, h); }, box = [0.2, 0.2, 0.65, 0.7];
  const s = F.localShift(pic(0), pic(6), w, h, box, [], 0.05), n = F.localShift(pic(0), pic(0), w, h, box, [], 0.05); assert.ok(Math.abs(s.dx * w - 6) <= 1 && Math.abs(s.dy * h) <= 1, 'shift ' + s.dx * w); assert.ok(!n.dx && !n.dy);
}
console.log('OK signs follow the render');
