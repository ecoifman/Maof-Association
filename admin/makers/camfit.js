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

  /* כל הנקודות שאפשר לסמן. pt = נקודה מדויקת; line = כל נקודה על הקו (כשהפינה עצמה מוסתרת) */
  function handles(room) {
    var out = [], H = room.H || 2.8, on = function (w) { return !E.isOpen(room, w); };
    [['N', 'W'], ['N', 'E'], ['S', 'W'], ['S', 'E']].forEach(function (c) {
      if (!on(c[0]) || !on(c[1])) return;
      var x = c[1] === 'W' ? 0 : 1, y = c[0] === 'S' ? 0 : 1, k = c.join('');
      out.push({ id: 'c:' + k, kind: 'pt', wall: c[0], name: 'פינת הרצפה', at: function (R) { return [x * R.L, y * R.W, 0]; } });
      out.push({ id: 'v:' + k, kind: 'line', wall: c[0], name: 'הקו האנכי בפינה', len: function () { return H; }, t0: 0.55, at: function (R, t) { return [x * R.L, y * R.W, t]; } });
    });
    E.WALLS.filter(on).forEach(function (w) {
      out.push({ id: 'f:' + w, kind: 'line', wall: w, name: 'קו הרצפה ליד הקיר', len: function (R) { return E.wallLen(R, w); }, t0: 0.5, at: function (R, t) { return wallPoint(R, w, t, 0); } });
    });
    (room.openings || []).forEach(function (o, i) {
      if (o.type === 'low') { out.push({ id: 't:' + o.id, kind: 'line', wall: o.wall, name: 'הקצה העליון של המחיצה', len: function (R) { return E.wallLen(R, o.wall); }, t0: 0.6, at: function (R, t) { return wallPoint(R, o.wall, t, R.openings[i].sill || 0); } }); return; }
      if (o.type !== 'window' && o.type !== 'door') return;
      var nm = o.type === 'door' ? 'דלת' : 'חלון';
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

  /* room; views: [{cam, aspect, marks: {handleId: {u,v}}}]; opts.fixed: {L,W,window,door} = נמדד ולא משתנה.
     מחזיר {room, cams, err} כאשר err = טעות ממוצעת לכל תמונה, כחלק מגובה התמונה */
  function fit(room, views, opts) {
    var fixed = (opts || {}).fixed || {}, R0 = JSON.parse(JSON.stringify(room)), vars = [], prior = [];
    var add = function (v, mean, sig, step) { vars.push(v); prior.push([mean, sig, step]); return vars.length - 1; };
    var hs = {}; handles(R0).forEach(function (h) { hs[h.id] = h; });
    var used = {}; views.forEach(function (vw) { Object.keys(vw.marks || {}).forEach(function (k) { if (hs[k]) used[k] = hs[k]; }); });
    var ks = Object.keys(used), free = !!ks.length, iL = -1, iW = -1, ops = [];
    if (free && !fixed.L) iL = add(R0.L, R0.L, R0.L * 0.3, 1e-4);
    if (free && !fixed.W) iW = add(R0.W, R0.W, R0.W * 0.3, 1e-4);
    (R0.openings || []).forEach(function (o, i) {
      if (!ks.some(function (k) { return k.split(':')[1] === o.id && /^[ot]:/.test(k); }) || fixed[o.type]) return;
      if (o.type === 'low') { ops.push([i, 'sill', add(o.sill, o.sill, 0.12, 1e-4)]); return; }
      ops.push([i, 'offset', add(o.offset, o.offset, 0.8, 1e-4)], [i, 'width', add(o.width, o.width, o.width * 0.12, 1e-4)], [i, 'height', add(o.height, o.height, o.height * 0.15, 1e-4)]);
      if (o.type === 'window') ops.push([i, 'sill', add(o.sill || 0, o.sill || 0, 0.12, 1e-4)]);
    });
    var cams = views.map(function (vw) {
      var c = vw.cam; return { x: add(c.x, c.x, 2.5, 1e-4), y: add(c.y, c.y, 2.5, 1e-4), h: add(c.h, 1.5, 0.15, 1e-4), yaw: add(c.yaw, c.yaw, 60, 1e-3), pitch: add(c.pitch, c.pitch, 25, 1e-3), fov: add(c.fov, 54, 5, 1e-3) }; // מצלמה ראשית של טלפון, תמונה לרוחב: כ-54 מעלות
    });
    var nHard = vars.length, res = []; // [תמונה, נקודה, סימון, אינדקס המיקום לאורך הקו]
    views.forEach(function (vw, i) { if (vw.aspect < 1) prior[cams[i].fov][0] = 68; Object.keys(vw.marks || {}).forEach(function (k) { var h = hs[k]; if (!h) return; var n = h.len ? h.len(R0) : 0; res.push([i, h, vw.marks[k], h.kind === 'line' ? add(n * h.t0, n * h.t0, n * 2, 1e-4) : -1]); }); });
    var roomOf = function (p) { var r = Object.assign({}, R0, { openings: (R0.openings || []).map(function (o) { return Object.assign({}, o); }) }); if (iL >= 0) r.L = p[iL]; if (iW >= 0) r.W = p[iW]; ops.forEach(function (q) { r.openings[q[0]][q[1]] = p[q[2]]; }); return r; };
    var camOf = function (p, i) { var c = {}; for (var k in cams[i]) c[k] = p[cams[i][k]]; return c; };
    var SIG = 0.004; // דיוק הסימון ביד: 0.4% מגובה התמונה
    var residuals = function (p) {
      var r = roomOf(p), cs = cams.map(function (_, i) { return camOf(p, i); }), out = [];
      res.forEach(function (q) { var a = views[q[0]].aspect, m = project(cs[q[0]], a, q[1].at(r, q[3] < 0 ? 0 : p[q[3]])); if (!m) { out.push(300, 300); return; } out.push(Math.max(-300, Math.min(300, (m.u - q[2].u) * a / SIG)), Math.max(-300, Math.min(300, (m.v - q[2].v) / SIG))); });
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
    var best = run(vars.slice());
    // ניחוש התחלתי של ה-AI יכול להיות רחוק: מנסים גם כמה כיוונים והטיות
    [[-20, 0], [20, 0], [0, -12], [0, 12]].forEach(function (d) { var p = vars.slice(); cams.forEach(function (c) { p[c.yaw] += d[0]; p[c.pitch] += d[1]; }); var t = run(p); if (t.c < best.c - 1e-6) best = t; });
    var p = best.p, r = roomOf(p), cs = views.map(function (_, i) { return camOf(p, i); });
    var err = views.map(function (vw, i) { var s = 0, n = 0; res.forEach(function (q) { if (q[0] !== i) return; var m = project(cs[i], vw.aspect, q[1].at(r, q[3] < 0 ? 0 : p[q[3]])); n++; s += m ? Math.pow((m.u - q[2].u) * vw.aspect, 2) + Math.pow(m.v - q[2].v, 2) : 1; }); return n ? Math.sqrt(s / n) : 0; });
    // strain: כמה נאלצנו לחרוג ממה שסביר (גובה עין, עדשה, מידות). מעל 2.5 כנראה נקודה אחת סומנה לא במקום
    var strain = 0; for (var i = 0; i < nHard; i++) strain = Math.max(strain, Math.abs(p[i] - prior[i][0]) / prior[i][1]);
    return { room: r, cams: cs, err: err, strain: strain };
  }
  /* כמה מידע נתנו הסימונים: נקודה = 2, קו = 1. מתחת ל-7 ההתאמה עוד מנחשת */
  function strength(room, marks) { var hs = {}; handles(room).forEach(function (h) { hs[h.id] = h; }); return Object.keys(marks || {}).reduce(function (a, k) { return a + (!hs[k] ? 0 : hs[k].kind === 'pt' ? 2 : 1); }, 0); }
  return { project: project, handles: handles, fit: fit, strength: strength, NEED: 7 };
});
