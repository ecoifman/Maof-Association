/* התאמת מצלמה לתמונה אמיתית (אייל 30.12: "עומק לא פרופורציונלי לקיר").
 * המשתמש גורר נקודות מוכרות (פינות רצפה, פינות חלון, קו רצפה ליד קיר) למקומן בתמונה, והקוד מוצא מיקום, גובה, כיוון ועדשה
 * שמסבירים אותן. מידות החדר והחלון שלא נמדדו בסרט מידה מתעדכנות יחד עם המצלמה, כי הערכה מתמונה טועה בהן בקלות.
 * Levenberg-Marquardt עם הנחות רכות (גובה עין, עדשה של טלפון, מידות קרובות להערכה). בלי תלות ב-DOM: בדיקות ב-test/camfit.test.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.MakerCamFit = factory(root.MakerEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  var D = Math.PI / 180;

  /* נקודה בחדר → מיקום יחסי בתמונה (0..1). זהה ל-setCamera ב-scene.js. מאחורי המצלמה: null */
  function project(cam, aspect, p) {
    var cy = Math.cos(cam.yaw * D), sy = Math.sin(cam.yaw * D), cp = Math.cos(cam.pitch * D), sp = Math.sin(cam.pitch * D);
    var dx = p[0] - cam.x, dy = p[1] - cam.y, dz = p[2] - cam.h, fwd = dx * sy + dy * cy;
    var z = fwd * cp + dz * sp, X = dx * cy - dy * sy, Y = dz * cp - fwd * sp;
    if (z < 0.05) return null;
    var f = 0.5 / Math.tan(cam.fov * D / 2);
    return { u: 0.5 + f * X / z / aspect, v: 0.5 - f * Y / z };
  }
  function wallPoint(room, w, t, z) { return w === 'N' ? [t, room.W, z] : w === 'S' ? [t, 0, z] : w === 'E' ? [room.L, t, z] : [0, t, z]; }

  /* פינה עליונה של חלון או דלת שסומנה על שפת התמונה: הצילום חתך את הפתח, והוא ממשיך למעלה. היא קובעת רק ימין ושמאל, לא גובה (אייל 2.1.2027: החלון יצא נמוך ורחב) */
  function cutTop(id, m) { return /^o:.*:[01]1$/.test(id) && !!m && m.v < 0.04; }

  function lowsOn(room, w) { return (room.openings || []).filter(function (o) { return o.wall === w && o.type === 'low'; }); }
  /* אילו קצוות של חצי הקיר צמודים לקיר הסמוך (התחלה, סוף). הם נשארים צמודים גם כשמידות החדר משתנות */
  function lowEnds(room, o) { return [(o.offset || 0) < 0.03, (o.offset || 0) + o.width > E.wallLen(room, o.wall) - 0.03]; }
  function lowT0(room, o) { var e = lowEnds(room, o); return ((o.offset || 0) + o.width * (e[1] && !e[0] ? 0.7 : e[0] && !e[1] ? 0.3 : 0.6)) / E.wallLen(room, o.wall); }
  /* כל הנקודות שאפשר לסמן. pt = נקודה מדויקת; line = כל נקודה על הקו (כשהפינה עצמה מוסתרת) */
  function handles(room) {
    var out = [], H = room.H || 2.8, on = function (w) { return !E.isOpen(room, w); };
    [['N', 'W'], ['N', 'E'], ['S', 'W'], ['S', 'E']].forEach(function (c) {
      // פינה שרק צד אחד שלה הוא קיר היא עדיין קצה של קיר אמיתי, ורואים אותה בתמונה (אייל 2.1.2027: "אין לי אפשרות לכוון את הקיר מצד ימין")
      if (!on(c[0]) && !on(c[1])) return; var half = !on(c[0]) || !on(c[1]), ww = on(c[0]) ? c[0] : c[1];
      var x = c[1] === 'W' ? 0 : 1, y = c[0] === 'S' ? 0 : 1, k = c.join('');
      out.push({ id: 'c:' + k, kind: 'pt', wall: ww, half: half, name: 'פינת הרצפה', at: function (R) { return [x * R.L, y * R.W, 0]; } });
      out.push({ id: 'v:' + k, kind: 'line', wall: ww, half: half, name: half ? 'קצה הקיר' : 'הקו האנכי בפינה', len: function () { return H; }, t0: 0.55, at: function (R, t) { return [x * R.L, y * R.W, t]; } });
    });
    E.WALLS.filter(function (w) { return on(w) || lowsOn(room, w).length; }).forEach(function (w) {
      out.push({ id: 'f:' + w, kind: 'line', wall: w, name: on(w) ? 'קו הרצפה ליד הקיר' : 'קו הרצפה ליד חצי הקיר', len: function (R) { return E.wallLen(R, w); }, t0: on(w) ? 0.5 : lowT0(room, lowsOn(room, w)[0]), at: function (R, t) { return wallPoint(R, w, t, 0); } });
    });
    (room.openings || []).forEach(function (o, i) {
      if (o.type === 'low') {
        out.push({ id: 't:' + o.id, kind: 'line', wall: o.wall, name: 'הקצה העליון של חצי הקיר', len: function (R) { return E.wallLen(R, o.wall); }, t0: lowT0(room, o), at: function (R, t) { return wallPoint(R, o.wall, t, R.openings[i].sill || 0); } });
        // שני הקצוות העליונים: ליד הקיר הסמוך, והקצה החופשי שקובע את האורך
        [0, 1].forEach(function (q) { var free = !lowEnds(room, o)[q]; out.push({ id: 'l:' + o.id + ':' + q, kind: 'pt', wall: o.wall, half: true, name: free ? 'הקצה של חצי הקיר' : 'הפינה העליונה של חצי הקיר', at: function (R) { var r = R.openings[i]; return wallPoint(R, o.wall, r.offset + q * r.width, r.sill || 0); } }); });
        return;
      }
      if (o.type !== 'window' && o.type !== 'door') return;
      var nm = o.type === 'door' ? o.pass ? 'מעבר' : 'דלת' : 'חלון';
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (q) {
        out.push({ id: 'o:' + o.id + ':' + q.join(''), kind: 'pt', wall: o.wall, name: nm + ', פינה ' + (q[1] ? 'עליונה' : 'תחתונה'), at: function (R) { var r = R.openings[i]; return wallPoint(R, o.wall, r.offset + q[0] * r.width, (r.sill || 0) + q[1] * r.height); } });
      });
    });
    return out;
  }

  /* פתרון מערכת משוואות סימטרית קטנה */
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return null; var t = M[c]; M[c] = M[p]; M[p] = t;
      for (r = c + 1; r < n; r++) { var k = M[r][c] / M[c][c]; if (k) for (var j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
    }
    var x = new Array(n); for (c = n - 1; c >= 0; c--) { var s = M[c][n]; for (j = c + 1; j < n; j++) s -= M[c][j] * x[j]; x[c] = s / M[c][c]; }
    return x;
  }

  /* מרצפות (אייל 30.12: "תסתכל על מרצפות הטרצו... תנסה להשליך מזה על השאר"): מסמנים 4 פינות של מלבן מרצפות שלמות על הרצפה,
     וסופרים כמה מרצפות יש בו לרוחב ולעומק. מגודל המרצפת יוצא קנה המידה של כל החדר. הסימונים: g:00 קרובה שמאלית, g:10 קרובה ימנית, g:01 ו-g:11 הרחוקות */
  var GRID = ['g:00', 'g:10', 'g:11', 'g:01'], SIZES = [0.2, 0.25, 0.3, 0.33, 0.4, 0.45, 0.6];
  var hasGrid = function (vw) { return !!vw && !!vw.tiles && GRID.every(function (k) { return (vw.marks || {})[k]; }); };
  /* נקודה על רשת המרצפות. g = {x,y,k}: פינה קרובה שמאלית וכיוון הצילום ברבעי סיבוב. i ימינה, j קדימה, ביחידות של מרצפת */
  function gridPoint(g, T, i, j) { var a = g.k * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a)); return [g.x + T * (i * c + j * s), g.y + T * (j * c - i * s), 0]; }

  /* room; views: [{cam, aspect, tiles: {nx,ny}, marks: {handleId: {u,v}}}]; opts.fixed: {L,W,window,door} = נמדד ולא משתנה.
     מחזיר {room, cams, err} כאשר err = טעות ממוצעת לכל תמונה, כחלק מגובה התמונה */
  function fit(room, views, opts) {
    // צילום באלכסון: לא ברור איזה כיוון של הרצפה הוא "קדימה", ולכן בודקים את שני הכיוונים הקרובים
    var qs = views.map(function (vw) { if (!hasGrid(vw)) return [0]; var t = vw.cam.yaw / 90, k = Math.round(t); return Math.abs(t - k) > 0.25 ? [k, t > k ? k + 1 : k - 1] : [k]; }), combos = [[]];
    qs.forEach(function (o) { combos = combos.reduce(function (a, c) { return a.concat(o.map(function (k) { return c.concat([k]); })); }, []); });
    return combos.slice(0, 4).map(function (ks) { return fitOne(room, views, opts, ks); }).sort(function (a, b) { return a.cost - b.cost; })[0];
  }
  function fitOne(room, views, opts, quarter) {
    // soft: סומן כ"נמדד". קשיח כמעט לגמרי. loose: הסימונים על התמונה סותרים אותו, ולכן הוא זז כמו הערכה והסתירה מדווחת (conflict)
    var fixed = (opts || {}).fixed || {}, soft = (opts || {}).soft || {}, start = (opts || {}).start, last = (opts || {}).last, loose = (opts || {}).loose, told = [], R0 = JSON.parse(JSON.stringify(room)), vars = [], prior = [];
    var add = function (v, mean, sig, step) { vars.push(v); prior.push([mean, sig, step]); return vars.length - 1; };
    var hs = {}; handles(R0).forEach(function (h) { hs[h.id] = h; });
    var used = {}; views.forEach(function (vw) { Object.keys(vw.marks || {}).forEach(function (k) { if (hs[k]) used[k] = hs[k]; }); });
    var ks = Object.keys(used), grid = views.some(hasGrid), T = R0.tile || 0.3, wide = grid ? 1 : 0.3, free = !!ks.length, iL = -1, iW = -1, ops = [], ends = [];
    if (free && !fixed.L) { iL = add(R0.L, R0.L, R0.L * (soft.L && !loose ? 0.02 : wide), 1e-4); if (soft.L) told.push([iL, 'L', R0.L]); }
    if (free && !fixed.W) { iW = add(R0.W, R0.W, R0.W * (soft.W && !loose ? 0.02 : wide), 1e-4); if (soft.W) told.push([iW, 'W', R0.W]); }
    (R0.openings || []).forEach(function (o, i) {
      if (!ks.some(function (k) { return k.split(':')[1] === o.id && /^[otl]:/.test(k); }) || fixed[o.type]) return;
      if (o.type === 'low') { ops.push([i, 'sill', add(o.sill, o.sill, grid ? 0.5 : 0.12, 1e-4)]); [0, 1].forEach(function (q) { if (!lowEnds(R0, o)[q] && used['l:' + o.id + ':' + q]) { var at = (o.offset || 0) + q * o.width; ends.push([i, q, add(at, at, 2, 1e-4)]); } }); return; }
      var ms = soft[o.type] && !loose, iw;
      ops.push([i, 'offset', add(o.offset, o.offset, grid ? 2 : 0.8, 1e-4)], [i, 'width', iw = add(o.width, o.width, o.width * (ms ? 0.03 : grid ? 0.6 : 0.12), 1e-4)], [i, 'height', add(o.height, o.height, o.height * (ms ? 0.03 : grid ? 0.5 : 0.15), 1e-4)]);
      if (soft[o.type]) told.push([iw, o.type, o.width], [iw + 1, o.type, o.height]);
      if (o.type === 'window') ops.push([i, 'sill', add(o.sill || 0, o.sill || 0, grid ? 0.5 : ms ? 0.05 : 0.12, 1e-4)]);
    });
    var cams = views.map(function (vw) {
      var c = vw.cam; return { x: add(c.x, c.x, 2.5, 1e-4), y: add(c.y, c.y, 2.5, 1e-4), h: add(c.h, 1.5, grid ? 0.5 : 0.15, 1e-4), yaw: add(c.yaw, c.yaw, 60, 1e-3), pitch: add(c.pitch, c.pitch, 25, 1e-3), fov: add(c.fov, 54, 5, 1e-3) }; // מצלמה ראשית של טלפון, תמונה לרוחב: כ-54 מעלות
    });
    var nHard = vars.length;
    // פינת הרשת של כל תמונה: מתחילים מהמקום שהניחוש הנוכחי של המצלמה נותן
    var grids = views.map(function (vw, i) { if (!hasGrid(vw)) return null; var q = floorPoint(vw.cam, vw.aspect, vw.marks['g:00']) || [vw.cam.x, vw.cam.y]; return { x: add(q[0], q[0], 6, 1e-4), y: add(q[1], q[1], 6, 1e-4), k: quarter[i] }; });
    var res = []; // [תמונה, נקודה, סימון, אינדקס המיקום לאורך הקו]
    views.forEach(function (vw, i) { if (vw.aspect < 1) prior[cams[i].fov][0] = 68; Object.keys(vw.marks || {}).forEach(function (k) { var h = hs[k]; if (!h) return; var n = h.len ? h.len(R0) : 0; res.push([i, h, vw.marks[k], h.kind === 'line' ? add(n * h.t0, n * h.t0, n * 2, 1e-4) : -1]); }); });
    var roomOf = function (p) { var r = Object.assign({}, R0, { openings: (R0.openings || []).map(function (o) { return Object.assign({}, o); }) }); if (iL >= 0) r.L = p[iL]; if (iW >= 0) r.W = p[iW]; ops.forEach(function (q) { r.openings[q[0]][q[1]] = p[q[2]]; });
      r.openings.forEach(function (o, i) { // חצי קיר: קצה צמוד נשאר צמוד, קצה שסומן זז לפי הסימון, וקצה אחר שומר על האורך
        if (o.type !== 'low') return; var o0 = R0.openings[i], e = lowEnds(R0, o0), len = E.wallLen(r, o.wall), a = null, b = null;
        ends.forEach(function (q) { if (q[0] === i) { if (q[1]) b = p[q[2]]; else a = p[q[2]]; } });
        if (a == null) a = e[0] ? 0 : e[1] ? len - o0.width : o0.offset; if (b == null) b = e[1] ? len : a + o0.width; o.offset = a; o.width = b - a;
      });
      return r; };
    var camOf = function (p, i) { var c = {}; for (var k in cams[i]) c[k] = p[cams[i][k]]; return c; };
    var SIG = 0.004; // דיוק הסימון ביד: 0.4% מגובה התמונה
    var residuals = function (p) {
      var r = roomOf(p), cs = cams.map(function (_, i) { return camOf(p, i); }), out = [];
      res.forEach(function (q) { var a = views[q[0]].aspect, m = project(cs[q[0]], a, q[1].at(r, q[3] < 0 ? 0 : p[q[3]])); if (!m) { out.push(300, 300); return; } var sg = q[0] === 0 && q[1].id === last ? SIG / 4 : SIG; out.push(Math.max(-300, Math.min(300, (m.u - q[2].u) * a / sg)), Math.max(-300, Math.min(300, (cutTop(q[1].id, q[2]) ? 0 : m.v - q[2].v) / sg))); });
      grids.forEach(function (g, i) { if (!g) return; var vw = views[i], at = { x: p[g.x], y: p[g.y], k: g.k }; [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(function (c, n) { var m = project(cs[i], vw.aspect, gridPoint(at, T, c[0] * vw.tiles.nx, c[1] * vw.tiles.ny)), t = vw.marks[GRID[n]]; if (!m) { out.push(300, 300); return; } out.push(Math.max(-300, Math.min(300, (m.u - t.u) * vw.aspect / SIG)), Math.max(-300, Math.min(300, (m.v - t.v) / SIG))); }); });
      // סימון על קו נשאר בין שני קצות הקו, כדי שהקיר יגיע עד אליו ולא ייגמר לפניו
      res.forEach(function (q) { if (q[3] < 0) return; var t = p[q[3]], n = q[1].len(r); out.push((t < 0 ? t : t > n ? t - n : 0) / 0.01); });
      prior.forEach(function (q, i) { out.push((p[i] - q[0]) / q[1]); });
      return out;
    };
    var cost = function (r) { return r.reduce(function (a, v) { return a + v * v; }, 0); };
    var run = function (p) {
      var r = residuals(p), c = cost(r), lam = 1e-2, n = p.length;
      for (var it = 0; it < 120; it++) {
        var J = p.map(function (_, j) { var q = p.slice(), s = prior[j][2]; q[j] += s; return residuals(q).map(function (v, k) { return (v - r[k]) / s; }); });
        var g = J.map(function (Jj) { return -Jj.reduce(function (a, v, k) { return a + v * r[k]; }, 0); }), A = J.map(function (a) { return J.map(function (b) { var s = 0; for (var k = 0; k < a.length; k++) s += a[k] * b[k]; return s; }); });
        var ok = false, dc = 0;
        for (var tr = 0; tr < 10; tr++) {
          var d = solve(A.map(function (row, i) { return row.map(function (v, j) { return i === j ? v * (1 + lam) : v; }); }), g);
          var q = d && p.map(function (v, i) { return v + d[i]; }), rq = d && residuals(q), cq = d ? cost(rq) : Infinity;
          if (cq < c) { dc = c - cq; p = q; r = rq; c = cq; lam = Math.max(1e-7, lam / 5); ok = true; break; } lam *= 6;
        }
        if (!ok || dc < 1e-7 * (1 + c)) break;
      }
      return { p: p, c: c };
    };
    // ממשיכים מהפתרון הקודם, כדי שבזמן גרירה הקווים יזוזו ברצף ולא יקפצו לפתרון אחר
    var from = vars.slice(); if (start) { if (iL >= 0) from[iL] = start.room.L; if (iW >= 0) from[iW] = start.room.W; ops.forEach(function (q) { var o = start.room.openings[q[0]]; if (o && o[q[1]] != null) from[q[2]] = o[q[1]]; });
      ends.forEach(function (q) { var o = start.room.openings[q[0]]; if (o) from[q[2]] = o.offset + q[1] * o.width; }); cams.forEach(function (c, i) { if (start.cams[i]) for (var k in c) from[c[k]] = start.cams[i][k]; }); }
    var best = run(from); if (start && !opts.quick) { var fresh = run(vars.slice()); if (fresh.c < best.c * 0.7 - 1) best = fresh; }
    // ניחוש התחלתי של ה-AI יכול להיות רחוק: מנסים גם כמה כיוונים והטיות
    if (!(opts || {}).quick) [[-20, 0], [20, 0], [0, -12], [0, 12]].forEach(function (d) { var p = vars.slice(); cams.forEach(function (c) { p[c.yaw] += d[0]; p[c.pitch] += d[1]; }); var t = run(p); if (t.c < (start ? best.c * 0.7 - 1 : best.c - 1e-6)) best = t; });
    var p = best.p, r = roomOf(p), cs = views.map(function (_, i) { return camOf(p, i); });
    var gridOf = function (i) { return grids[i] && { x: p[grids[i].x], y: p[grids[i].y], k: grids[i].k }; };
    var err = views.map(function (vw, i) { var s = 0, n = 0; res.forEach(function (q) { if (q[0] !== i) return; var m = project(cs[i], vw.aspect, q[1].at(r, q[3] < 0 ? 0 : p[q[3]])); n++; s += m ? Math.pow((m.u - q[2].u) * vw.aspect, 2) + (cutTop(q[1].id, q[2]) ? 0 : Math.pow(m.v - q[2].v, 2)) : 1; }); if (grids[i]) [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(function (c, k) { var m = project(cs[i], vw.aspect, gridPoint(gridOf(i), T, c[0] * vw.tiles.nx, c[1] * vw.tiles.ny)), t = vw.marks[GRID[k]]; n++; s += m ? Math.pow((m.u - t.u) * vw.aspect, 2) + Math.pow(m.v - t.v, 2) : 1; }); return n ? Math.sqrt(s / n) : 0; });
    // strain: כמה נאלצנו לחרוג ממה שסביר (גובה עין, עדשה, מידות). מעל 2.5 כנראה נקודה אחת סומנה לא במקום
    var strain = 0; for (var i = 0; i < nHard; i++) if (!told.some(function (t) { return t[0] === i; })) strain = Math.max(strain, Math.abs(p[i] - prior[i][0]) / prior[i][1]);
    // איפה כל סימון יושב על הקו שלו, וכמה הוא רחוק מהמקום שסומן
    var on = views.map(function () { return {}; }); res.forEach(function (q) { var m = project(cs[q[0]], views[q[0]].aspect, q[1].at(r, q[3] < 0 ? 0 : p[q[3]])); if (m) on[q[0]][q[1].id] = { u: m.u, v: m.v, off: Math.sqrt(Math.pow((m.u - q[2].u) * views[q[0]].aspect, 2) + (cutTop(q[1].id, q[2]) ? 0 : Math.pow(m.v - q[2].v, 2))) }; });
    var conflict = told.filter(function (t) { return Math.abs(p[t[0]] - t[2]) > 0.05 * t[2]; }).map(function (t) { return t[1]; }).filter(function (k, i, a) { return a.indexOf(k) === i; });
    return { on: on, conflict: conflict, room: r, cams: cs, err: err, strain: strain, cost: best.c, grids: views.map(function (_, i) { return gridOf(i); }) };
  }
  /* כמה מידע נתנו הסימונים: נקודה = 2, קו = 1. מתחת ל-7 ההתאמה עוד מנחשת */
  function floorPoint(cam, aspect, m, z) { // סימון בתמונה → הנקודה על הרצפה (או בגובה z)
    var f = 0.5 / Math.tan(cam.fov * D / 2), X = (m.u - 0.5) * aspect / f, Y = (0.5 - m.v) / f, cp = Math.cos(cam.pitch * D), sp = Math.sin(cam.pitch * D), dz = Y * cp + sp, t = ((z || 0) - cam.h) / dz;
    if (!(t > 0) || t > 60) return null; var fw = cp - Y * sp, cy = Math.cos(cam.yaw * D), sy = Math.sin(cam.yaw * D); return [cam.x + t * (fw * sy + X * cy), cam.y + t * (fw * cy - X * sy)];
  }
  /* הצלבה: מה יוצא לכל גודל מרצפת, ומה מזה סביר. הכל נמדד ביחידות של מרצפת, ולכן גודל אחר רק מכפיל. חדר: {name, val, lo, hi} */
  var RULES = { cam: ['גובה הצילום', 1.3, 1.65], door: ['רוחב הדלת', 0.78, 1.02], doorH: ['גובה הדלת', 1.98, 2.15], sill: ['גובה אדן החלון', 0.75, 1.3], low: ['גובה המחיצה', 0.8, 1.35] };
  function references(room, cams, marks) {
    var out = [], on = function (id) { return (marks || []).some(function (m) { return Object.keys(m || {}).some(function (k) { return k.split(':')[1] === id; }); }); };
    var push = function (k, v) { out.push({ key: k, name: RULES[k][0], val: v, lo: RULES[k][1], hi: RULES[k][2] }); };
    (cams || []).forEach(function (c) { push('cam', c.h); });
    (room.openings || []).forEach(function (o) { if (!on(o.id)) return; if (o.pass) return; if (o.type === 'door') { push('door', o.width); push('doorH', o.height); } else if (o.type === 'window') push('sill', o.sill || 0); else if (o.type === 'low') push('low', o.sill); });
    return out;
  }
  function tileCheck(tile, refs, sizes) {
    var list = (sizes || SIZES).map(function (s) {
      var k = s / tile, miss = 0, rows = refs.map(function (r) { var v = r.val * k, w = Math.max(0.02, (r.hi - r.lo) / 2), off = Math.max(0, Math.abs(v - (r.hi + r.lo) / 2) / w - 1); miss += off * off; return { name: r.name, val: v, ok: off < 0.15 }; });
      return { size: s, k: k, rows: rows, ok: rows.every(function (r) { return r.ok; }), miss: miss };
    });
    // כמה גדלים יכולים להיות סבירים באותה מידה: 30 הוא הנפוץ בטרצו, ולכן הוא קודם בתיקו
    var rank = function (a) { return a.miss + ({ 0.3: 0.01, 0.4: 0.02, 0.33: 0.03, 0.6: 0.04, 0.45: 0.05, 0.2: 0.05, 0.25: 0.06 }[a.size] || 0.05); }, best = refs.length ? list.slice().sort(function (a, b) { return rank(a) - rank(b); })[0] : null;
    list.forEach(function (a) { a.best = a === best; }); return list;
  }
  /* גודל מרצפת אחר = כל מה שלא נמדד בסרט גדל או קטן באותו יחס. גובה התקרה נשאר, כי הוא בדרך כלל לא נמדד מהרצפה */
  function scaleRoom(room, k, measured) {
    var ms = measured || {}, r = JSON.parse(JSON.stringify(room)), q = function (v) { return Math.round(v * k * 100) / 100; }, H = r.H || 2.8;
    ['L', 'W'].forEach(function (d) { if (!ms[d]) r[d] = q(r[d]); });
    var one = function (o) {
      var len = o.wall === 'N' || o.wall === 'S' ? r.L : r.W, len0 = o.wall === 'N' || o.wall === 'S' ? room.L : room.W, full = o.type === 'low' && o.width >= len0 - 0.05;
      o.offset = q(o.offset || 0); if (!ms[o.type]) { o.width = q(o.width); o.sill = q(o.sill || 0); o.height = q(o.height); if (o.depth) o.depth = q(o.depth); }
      if (full) { o.offset = 0; o.width = len; } o.width = Math.min(o.width, len); o.offset = Math.max(0, Math.min(o.offset, Math.round((len - o.width) * 100) / 100));
      o.height = Math.round((o.type === 'low' ? H - o.sill : Math.min(o.height, H - (o.sill || 0))) * 100) / 100; return o;
    };
    ['openings', 'shut'].forEach(function (f) { if (r[f]) r[f] = r[f].map(one); }); return r;
  }
  /* מצלמה שלא יכולה להיות נכונה: עומדת מאחורי קיר אמיתי, כלומר מצלמת דרכו. מחוץ לצד פתוח או מעל מחיצה נמוכה זה בסדר */
  function camBad(room, c, tol) {
    if (!c) return true; var t = tol == null ? 0.15 : tol, H = room.H || 2.8;
    var ok = function (w) { return (room.open || []).indexOf(w) >= 0 || (room.openings || []).some(function (o) { return o.wall === w && o.type === 'low' && c.h > o.sill; }); };
    return !(c.h > 0.3 && c.h < H) || c.x < -t && !ok('W') || c.x > room.L + t && !ok('E') || c.y < -t && !ok('S') || c.y > room.W + t && !ok('N');
  }
  /* האם ההדמיה שחזרה היא של אותה סצנה: משווים מפות קווים מטושטשות (96×72, RGBA). הדמיות תקינות יוצאות 0.69 ומעלה, תמונה אחרת 0.3 ומטה */
  function edgeMap(px, w, h) {
    var g = new Float64Array(w * h), out = new Float64Array(w * h), i, x, y, k, at = function (X, Y, K) { return px[(Math.max(0, Math.min(h - 1, Y)) * w + Math.max(0, Math.min(w - 1, X))) * 4 + K]; };
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var s = 0; for (k = 0; k < 3; k++) { var a = (at(x + 1, y, k) - at(x - 1, y, k)) / 2, b = (at(x, y + 1, k) - at(x, y - 1, k)) / 2; s += Math.sqrt(a * a + b * b); } g[y * w + x] = Math.min(120, s); }
    var m = 0, v = 0; for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var t = 0; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) t += g[Math.max(0, Math.min(h - 1, y + dy)) * w + Math.max(0, Math.min(w - 1, x + dx))]; out[y * w + x] = t; m += t; }
    m /= w * h; for (i = 0; i < out.length; i++) { out[i] -= m; v += out[i] * out[i]; } v = Math.sqrt(v) || 1; for (i = 0; i < out.length; i++) out[i] /= v; return out;
  }
  function sameScene(a, b, w, h) { var p = edgeMap(a, w, h), q = edgeMap(b, w, h), s = 0; for (var i = 0; i < p.length; i++) s += p[i] * q[i]; return s; }
  /* כמה זז אזור בהדמיה לעומת התלת-ממד, כדי שהשלטים ישבו על מה שצויר. a, b = גווני אפור w×h, box = [u0, v0, u1, v1], skip = אזורים שקיימים רק בתלת-ממד (השלטים עצמם) */
  function grad(a, w, h) { var g = new Float32Array(w * h); for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) { var i = y * w + x; g[i] = Math.min(60, Math.hypot(a[i + 1] - a[i - 1], a[i + w] - a[i - w])); } return g; }
  function localShift(ga, gb, w, h, box, skip, max) {
    var x0 = Math.max(1, Math.floor(box[0] * w)), x1 = Math.min(w - 2, Math.ceil(box[2] * w)), y0 = Math.max(1, Math.floor(box[1] * h)), y1 = Math.min(h - 2, Math.ceil(box[3] * h)), pts = [], M = Math.round((max || 0.05) * w);
    for (var y = y0; y <= y1; y += 2) for (var x = x0; x <= x1; x += 2) { var u = x / w, v = y / h; if ((skip || []).some(function (q) { return u > q[0] && u < q[2] && v > q[1] && v < q[3]; })) continue; pts.push(x, y); }
    var n = pts.length / 2, zero = { dx: 0, dy: 0, s: 0, s0: 0 }; if (n < 60) return zero;
    var score = function (dx, dy) { var sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, c = 0; for (var k = 0; k < pts.length; k += 2) { var X = pts[k] + dx, Y = pts[k + 1] + dy; if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue; var p = ga[pts[k + 1] * w + pts[k]], q = gb[Y * w + X]; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; c++; } if (c < n * 0.6) return -1; var d = Math.sqrt((aa - sa * sa / c) * (bb - sb * sb / c)); return d > 1e-6 ? (ab - sa * sb / c) / d : -1; };
    var s0 = score(0, 0), best = { s: s0, x: 0, y: 0 }, t = function (X, Y) { var s = score(X, Y) - 0.0015 * Math.hypot(X, Y); if (s > best.s) best = { s: s, x: X, y: Y }; };
    for (var dy = -M; dy <= M; dy += 2) for (var dx = -M; dx <= M; dx += 2) t(dx, dy);
    var bx = best.x, by = best.y; for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) t(bx + dx, by + dy);
    return best.s > 0.25 && best.s > s0 + 0.04 ? { dx: best.x / w, dy: best.y / h, s: best.s, s0: s0 } : { dx: 0, dy: 0, s: s0, s0: s0 };
  }
  var scaleCam = function (c, k) { return Object.assign({}, c, { x: c.x * k, y: c.y * k, h: c.h * k }); };
  function strength(room, marks) { var hs = {}, g = GRID.every(function (k) { return (marks || {})[k]; }); handles(room).forEach(function (h) { hs[h.id] = h; }); return Object.keys(marks || {}).reduce(function (a, k) { return a + (GRID.indexOf(k) >= 0 ? (g ? 0.5 : 0) : !hs[k] ? 0 : hs[k].kind === 'pt' ? 2 : 1); }, 0); }
  return { cutTop: cutTop, GRID: GRID, SIZES: SIZES, gridPoint: gridPoint, floorPoint: floorPoint, references: references, scaleRoom: scaleRoom, scaleCam: scaleCam, camBad: camBad, sameScene: sameScene, grad: grad, localShift: localShift, SAME: 0.5, tileCheck: tileCheck, project: project, handles: handles, fit: fit, strength: strength, NEED: 7 };
});
