/* ציון אדריכלי ואופטימיזציה של סידור חדר המייקרים.
 * מימוש עצמאי בהשראת כללי עיצוב הפנים ב-Merrell et al., SIGGRAPH 2011 (מרווחים, מעברים, קווי ראייה, איזון),
 * עם מספרים מקובלים לתכנון מרחבי למידה: מעבר ראשי 0.9 מ׳, מעבר משני 0.6 מ׳.
 * לא משנה את כללי מעוף: הוא מקבל את הסידור של engine.js, מודד אותו ומזיז רק קבוצות שלמות (שולחן + כיסאות, פינה רכה)
 * כל עוד לא נוספת שגיאה בבדיקת החוקים.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.MakerLayout = factory(root.MakerEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  var CFG = {
    cell: 0.05,          // רזולוציית הרשת (מ')
    primary: 0.9,        // רוחב מעבר ראשי מהדלת לכל אזור
    secondary: 0.6,      // רוחב מעבר משני (מכל כיסא אל הדלת)
    gather: 1.2,         // רדיוס שטח פתוח להתכנסות כל הקבוצה / הצגת פרויקטים (עיגול בקוטר 2.4 מ')
    tall: 1.2,           // פריט מעל גובה זה חוסם קו ראייה
    quietGap: 3.0,       // מרחק רצוי בין הפינה הרכה לשולחן הנגרים
    weights: { passages: 14, circulation: 22, egress: 14, rules: 18, capacity: 15, workflow: 8, safetyPoint: 6, sightline: 9, open: 9, zoning: 7, balance: 3, daylight: 6, colorBalance: 12, contrast: 8 },
    safetyClear: 1.0,    // מטר פנוי מול עמדת בטיחות (תקן המייקרספייס של קלגרי 2023)
    accentMax: 0.3,      // 60-30-10: עד 30% מהקירות והרצפה בצבע (השאר ניטרלי ועץ)
    neutrals: ['white', 'cream', 'grey', 'sand', 'birch'],
    lux: { work: 500, general: 300 } // EN 12464-1: משטחי עבודה בכיתות ובחדרי מלאכה
  };
  var NAMES = {
    passages: 'מעברים בין השולחנות (90 ס״מ)',
    circulation: 'מעבר ראשי (0.9 מ׳) מהדלת לכל אזור',
    egress: 'יציאה מכל כיסא לדלת (0.6 מ׳)',
    rules: 'כללי מעוף ובטיחות',
    capacity: 'מקומות ישיבה שנכנסו מתוך המבוקש',
    sightline: 'קו ראייה לקיר המרכזי',
    open: 'שטח פתוח להתכנסות והצגה',
    zoning: 'הפרדה בין אזור רועש לשקט',
    workflow: 'בלי מעבר דרך אזור העבודה בכלים',
    safetyPoint: 'מקום לעמדת בטיחות ליד הדלת (מטף ועזרה ראשונה)',
    colorBalance: 'צבע 60-30-10 (רוב ניטרלי, מעט הדגשה)',
    contrast: 'לוח התלייה בולט על הקיר המרכזי',
    balance: 'איזון חזותי',
    daylight: 'חלונות ואור יום פנויים'
  };

  var FLOOR_NEUTRAL = { terrazzo: true, tile: true, wood: true, vinyl: true, rubber: false };
  function overlapArea(a, b) { return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)); }
  /* ΔE76 בין שני צבעי hex (מרחב Lab) */
  function lab(hex) {
    var v = [1, 3, 5].map(function (i) { var c = parseInt(hex.substr(i, 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    var X = (v[0] * 0.4124 + v[1] * 0.3576 + v[2] * 0.1805) / 0.95047, Y = v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722, Z = (v[0] * 0.0193 + v[1] * 0.1192 + v[2] * 0.9505) / 1.08883;
    var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  }
  function deltaE(a, b) { var p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function cat(it) { return E.CATALOG[it.code] || {}; }
  function fpBox(it) { return E.bbox(E.footprint(it)); }
  function unitKey(it) { return it.group || it.id; }
  function overlap1(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); }

  /* ---------- רשת תפוסה ומפת מרחק ---------- */
  function buildGrid(room, items) {
    var c = CFG.cell, nx = Math.max(1, Math.round(room.L / c)), ny = Math.max(1, Math.round(room.W / c));
    var occ = new Uint8Array(nx * ny);
    function mark(b) {
      var i0 = Math.max(0, Math.floor(b.x0 / c)), i1 = Math.min(nx - 1, Math.ceil(b.x1 / c) - 1);
      var j0 = Math.max(0, Math.floor(b.y0 / c)), j1 = Math.min(ny - 1, Math.ceil(b.y1 / c) - 1);
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) occ[j * nx + i] = 1;
    }
    function markCircle(f) {
      var b = E.bbox(f);
      var i0 = Math.max(0, Math.floor(b.x0 / c)), i1 = Math.min(nx - 1, Math.ceil(b.x1 / c) - 1);
      var j0 = Math.max(0, Math.floor(b.y0 / c)), j1 = Math.min(ny - 1, Math.ceil(b.y1 / c) - 1);
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) if (Math.hypot((i + 0.5) * c - f.x, (j + 0.5) * c - f.y) <= f.r) occ[j * nx + i] = 1;
    }
    items.forEach(function (it) {
      if (!E.onFloor(it.code) || it.code === 'C1' || it.code === 'SH1') return; // שטיח = אפשר לדרוך
      var f = E.footprint(it);
      if (f.circle) markCircle(f); else mark(f);
    });
    (room.openings || []).forEach(function (o) { var r = E.obstacleRect(room, o); if (r) mark(r); });
    // מפת מרחק (chamfer 3-4) מהמכשול או הקיר הקרוב, במטרים
    var INF = 1e9, d = new Float64Array(nx * ny), a = c, b2 = c * Math.SQRT2;
    for (var k = 0; k < nx * ny; k++) d[k] = occ[k] ? 0 : INF;
    function wallDist(i, j) { return Math.min((i + 0.5) * c, (nx - i - 0.5) * c, (j + 0.5) * c, (ny - j - 0.5) * c); }
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var p = j * nx + i; if (!d[p]) continue;
      var v = Math.min(d[p], wallDist(i, j));
      if (i > 0) v = Math.min(v, d[p - 1] + a);
      if (j > 0) { v = Math.min(v, d[p - nx] + a); if (i > 0) v = Math.min(v, d[p - nx - 1] + b2); if (i < nx - 1) v = Math.min(v, d[p - nx + 1] + b2); }
      d[p] = v;
    }
    for (j = ny - 1; j >= 0; j--) for (i = nx - 1; i >= 0; i--) {
      p = j * nx + i; if (!d[p]) continue;
      v = d[p];
      if (i < nx - 1) v = Math.min(v, d[p + 1] + a);
      if (j < ny - 1) { v = Math.min(v, d[p + nx] + a); if (i < nx - 1) v = Math.min(v, d[p + nx + 1] + b2); if (i > 0) v = Math.min(v, d[p + nx - 1] + b2); }
      d[p] = v;
    }
    return { nx: nx, ny: ny, c: c, occ: occ, dist: d };
  }
  function cellsIn(g, b) {
    var out = [], c = g.c;
    var i0 = Math.max(0, Math.floor(b.x0 / c)), i1 = Math.min(g.nx - 1, Math.ceil(b.x1 / c) - 1);
    var j0 = Math.max(0, Math.floor(b.y0 / c)), j1 = Math.min(g.ny - 1, Math.ceil(b.y1 / c) - 1);
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) out.push(j * g.nx + i);
    return out;
  }
  /* הצפה מהדלתות: אילו תאים נגישים לאדם ברוחב width (מרכז האדם במרחק width/2 לפחות מכל מכשול) */
  function flood(g, sources, width) {
    // נקראת אלפי פעמים בכל סידור: תור קבוע מראש ובלי הקצאות בתוך הלולאה
    var half = width / 2 - g.c / 2, nx = g.nx, N = nx * g.ny, dist = g.dist, seen = new Uint8Array(N), q = new Int32Array(N), len = 0;
    for (var k = 0; k < sources.length; k++) { var p0 = sources[k]; if (dist[p0] >= half && !seen[p0]) { seen[p0] = 1; q[len++] = p0; } }
    for (var h = 0; h < len; h++) {
      var p = q[h], i = p % nx, n;
      if (i + 1 < nx) { n = p + 1; if (!seen[n] && !(dist[n] < half)) { seen[n] = 1; q[len++] = n; } }
      if (i > 0) { n = p - 1; if (!seen[n] && !(dist[n] < half)) { seen[n] = 1; q[len++] = n; } }
      n = p + nx; if (n < N && !seen[n] && !(dist[n] < half)) { seen[n] = 1; q[len++] = n; }
      n = p - nx; if (n >= 0 && !seen[n] && !(dist[n] < half)) { seen[n] = 1; q[len++] = n; }
    }
    return seen;
  }
  function doorSources(room, g) {
    var out = [];
    (room.openings || []).filter(function (o) { return o.type === 'door'; }).forEach(function (o) {
      // רצועה של 0.6 מ' מהדלת פנימה
      var z = E.doorZone(room, o), b = { x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1 }, s = 0.6;
      if (o.wall === 'S') b.y1 = s; else if (o.wall === 'N') b.y0 = room.W - s; else if (o.wall === 'W') b.x1 = s; else b.x0 = room.L - s;
      out = out.concat(cellsIn(g, b));
    });
    // פינה בתוך חלל גדול: נכנסים מכל צד פתוח
    (room.open || []).forEach(function (w) {
      var s = 0.3, gaps = E.openGaps(room, w).filter(function (q) { return q[1] - q[0] >= 0.6; }); // לא נכנסים דרך מחיצה או קטע קיר
      (gaps.length ? gaps : [[0, E.wallLen(room, w)]]).forEach(function (q) {
        out = out.concat(cellsIn(g, w === 'S' ? { x0: q[0], x1: q[1], y0: 0, y1: s } : w === 'N' ? { x0: q[0], x1: q[1], y0: room.W - s, y1: room.W } : w === 'W' ? { x0: 0, x1: s, y0: q[0], y1: q[1] } : { x0: room.L - s, x1: room.L, y0: q[0], y1: q[1] }));
      });
    });
    return out;
  }
  /* רצועת גישה מול פריט קיר (בכיוון פנים החדר) */
  function frontBand(room, it, depth) {
    var b = fpBox(it);
    if (it.wall === 'S') return { x0: b.x0, x1: b.x1, y0: b.y1, y1: b.y1 + depth };
    if (it.wall === 'N') return { x0: b.x0, x1: b.x1, y0: b.y0 - depth, y1: b.y0 };
    if (it.wall === 'W') return { x0: b.x1, x1: b.x1 + depth, y0: b.y0, y1: b.y1 };
    return { x0: b.x0 - depth, x1: b.x0, y0: b.y0, y1: b.y1 };
  }
  function ring(b, m) { return { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m }; }
  function reached(g, seen, b) {
    var c = g.c, i0 = Math.max(0, Math.floor(b.x0 / c)), i1 = Math.min(g.nx - 1, Math.ceil(b.x1 / c) - 1);
    var j0 = Math.max(0, Math.floor(b.y0 / c)), j1 = Math.min(g.ny - 1, Math.ceil(b.y1 / c) - 1);
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) if (seen[j * g.nx + i]) return true;
    return false;
  }

  /* קטע חוצה מלבן? (Liang–Barsky) */
  function segHitsBox(x0, y0, x1, y1, b) {
    var t0 = 0, t1 = 1, dx = x1 - x0, dy = y1 - y0;
    var P = [-dx, dx, -dy, dy], Q = [x0 - b.x0, b.x1 - x0, y0 - b.y0, b.y1 - y0];
    for (var k = 0; k < 4; k++) {
      if (P[k] === 0) { if (Q[k] < 0) return false; continue; }
      var r = Q[k] / P[k];
      if (P[k] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return t1 - t0 > 0.02;
  }

  /* ---------- הציון ---------- */
  /* opts.seatsWanted: כמה כיסאות ישיבה (סביב שולחנות/בשורות) ביקשו. בלי זה המדד לא נספר */
  function score(room, items, opts) {
    opts = opts || {};
    var g = buildGrid(room, items), M = {}, tips = [];
    function put(k, s, detail) { M[k] = { key: k, name: NAMES[k], score: s == null ? null : clamp01(s), weight: CFG.weights[k], detail: detail || '' }; }
    var floor = items.filter(function (it) { return E.onFloor(it.code); });
    var src = doorSources(room, g);
    var seenP = flood(g, src, CFG.primary), seenS = flood(g, src, CFG.secondary);

    // 1. מעבר ראשי לכל אזור
    var zones = [];
    var bench = items.filter(function (i) { return i.id === 'bench'; })[0];
    if (bench) zones.push({ name: 'שולחן הנגרים', b: frontBand(room, bench, 0.9) });
    items.filter(function (i) { return i.wall && E.onFloor(i.code) && i.id !== 'bench' && E.isWallItem(i.code); })
      .forEach(function (i) { zones.push({ name: cat(i).name, b: frontBand(room, i, 0.7) }); });
    var groups = {};
    floor.forEach(function (it) { var k = unitKey(it); if (!/^(rt|st|rb)/.test(k)) return; var b = fpBox(it); groups[k] = groups[k] ? { x0: Math.min(groups[k].x0, b.x0), y0: Math.min(groups[k].y0, b.y0), x1: Math.max(groups[k].x1, b.x1), y1: Math.max(groups[k].y1, b.y1) } : b; });
    Object.keys(groups).forEach(function (k) { zones.push({ name: /^rb/.test(k) ? 'שורת שולחנות ' + (+k.slice(2) + 1) : 'שולחן ' + (+k.slice(2) + 1), b: ring(groups[k], 0.5) }); });
    var rug = items.filter(function (i) { return i.id === 'rug'; })[0];
    if (rug) zones.push({ name: 'הפינה הרכה', b: fpBox(rug) });
    if (!src.length) put('circulation', null, 'לא הוגדרה דלת');
    else if (!zones.length) put('circulation', 1);
    else {
      var miss = [], half = [], sum = 0;
      zones.forEach(function (z) {
        if (reached(g, seenP, z.b)) sum += 1;
        else if (reached(g, seenS, z.b)) { sum += 0.5; half.push(z.name); }
        else miss.push(z.name);
      });
      put('circulation', sum / zones.length, miss.length ? 'אין גישה ל' + miss.join(', ') : half.length ? 'מעבר צר (פחות מ-0.9 מ׳) אל ' + half.join(', ') : 'כל האזורים נגישים במעבר ראשי');
      if (miss.length) tips.push('לפנות מעבר אל ' + miss.join(', '));
      else if (half.length) tips.push('להרחיב ל-0.9 מ׳ את המעבר אל ' + half.join(', '));
    }

    // 2. יציאה מכל כיסא
    var chairs = floor.filter(function (i) { return cat(i).type === 'chair'; });
    if (!chairs.length || !src.length) put('egress', null);
    else {
      var stuck = chairs.filter(function (ch) { return !reached(g, seenS, ring(fpBox(ch), 0.35)); });
      put('egress', 1 - stuck.length / chairs.length, stuck.length ? stuck.length + ' כיסאות בלי מעבר של 0.6 מ׳ אל הדלת' : 'מכל כיסא יש מעבר אל הדלת');
      if (stuck.length) tips.push('לרווח סביב ' + stuck.length + ' כיסאות שנחסמו');
    }

    // 3. כללים (validate של המנוע)
    var v = E.validate(room, items), errs = v.filter(function (x) { return x.level === 'error'; }).length, warns = v.filter(function (x) { return x.level === 'warn'; }).length;
    // חוסר במעברים בין קבוצות (מ'), כדי שמעבר של 0 ייענש יותר ממעבר של 0.75
    var gb = {}; floor.forEach(function (it) { var k = it.id === 'bench' ? 'bench' : unitKey(it); if (k !== 'bench' && !/^(rt|st|rb)\d+$/.test(k)) return; var b = fpBox(it); gb[k] = gb[k] ? { x0: Math.min(gb[k].x0, b.x0), y0: Math.min(gb[k].y0, b.y0), x1: Math.max(gb[k].x1, b.x1), y1: Math.max(gb[k].y1, b.y1) } : b; });
    var gk = Object.keys(gb), deficit = 0;
    for (var p1 = 0; p1 < gk.length; p1++) for (var q1 = p1 + 1; q1 < gk.length; q1++) {
      var A = gb[gk[p1]], B = gb[gk[q1]], gp = Math.hypot(Math.max(0, A.x0 - B.x1, B.x0 - A.x1), Math.max(0, A.y0 - B.y1, B.y0 - A.y1));
      var need = gk[p1] === 'bench' || gk[q1] === 'bench' ? E.RULES.aisle : E.RULES.tableGap;
      if (gp < need) deficit += need - gp;
    }
    put('rules', 1 - 0.34 * errs - 0.08 * warns - 0.5 * deficit, errs || warns ? errs + ' שגיאות, ' + warns + ' הערות בבדיקת החוקים' : 'אין שגיאות והערות');

    // 2ב. מעבר צר מוריד ציון, ולא מוריד שולחן (אייל 24.12)
    var ts = E.tightSpots(items);
    put('passages', ts.length ? ts[0].score / 100 : 1, ts.length ? 'הצר ביותר ' + Math.round(ts[0].gap * 100) + ' ס״מ' : 'כל המעברים 90 ס״מ ומעלה');

    // 3א. קיבולת: כיסאות סביב שולחנות ישיבה / בשורות מול המבוקש
    var seated = chairs.filter(function (ch) { return /^(rt|st|rb)\d+$/.test(ch.group || ''); }).length;
    if (!opts.seatsWanted) put('capacity', null);
    else {
      put('capacity', seated / opts.seatsWanted, seated + ' מתוך ' + opts.seatsWanted + ' מקומות ישיבה נכנסו');
      if (seated < opts.seatsWanted) tips.push('נכנסו רק ' + seated + ' מתוך ' + opts.seatsWanted + ' מקומות ישיבה: לשקול שולחן קטן יותר או סידור שורות');
    }

    // 4. קו ראייה מכל כיסא לקיר המרכזי (מרכז לוח התלייה)
    var panel = items.filter(function (i) { return i.id === 'panel'; })[0] || items.filter(function (i) { return cat(i).type === 'panel'; })[0];
    if (!panel || !chairs.length) put('sightline', null);
    else {
      var pb = fpBox(panel), px = (pb.x0 + pb.x1) / 2, py = (pb.y0 + pb.y1) / 2;
      var tall = floor.filter(function (i) { return (i.h || cat(i).h || 0) >= CFG.tall; }).map(fpBox)
        .concat((room.openings || []).filter(function (o) { return o.type === 'obstacle' && (o.sill || 0) < 1.0 && (o.sill || 0) + (o.height || 0) >= CFG.tall; }).map(function (o) { return E.obstacleRect(room, o); }).filter(Boolean));
      var blind = 0, far = 0;
      chairs.forEach(function (ch) {
        var hit = tall.some(function (b) { return segHitsBox(ch.x, ch.y, px, py, b); });
        var dd = Math.hypot(ch.x - px, ch.y - py);
        if (hit) blind++; else if (dd > 7) far++;
      });
      put('sightline', 1 - (blind + 0.5 * far) / chairs.length, blind ? blind + ' כיסאות לא רואים את לוח התלייה' : far ? far + ' כיסאות רחוקים מ-7 מ׳ מהלוח' : 'כל הכיסאות רואים את הקיר המרכזי');
      if (blind) tips.push('להזיז פריט גבוה שמסתיר את לוח התלייה מ-' + blind + ' כיסאות');
    }

    // 5. שטח פתוח: העיגול הגדול ביותר בלי רהיטים
    var maxR = 0; for (var k2 = 0; k2 < g.dist.length; k2++) if (g.dist[k2] > maxR) maxR = g.dist[k2];
    put('open', maxR / CFG.gather, 'שטח פתוח בקוטר ' + (2 * maxR).toFixed(1) + ' מ׳ (רצוי ' + (2 * CFG.gather).toFixed(1) + ')');
    if (maxR < CFG.gather * 0.8) tips.push('לפנות שטח פתוח של כ-' + (2 * CFG.gather).toFixed(1) + ' מ׳ להתכנסות והצגת פרויקטים');

    // 6. אזור שקט (פינה רכה) רחוק מאזור רועש (שולחן נגרים)
    var noisy = items.filter(function (i) { return i.id === 'bench' || cat(i).type === 'printer'; });
    if (!rug || !noisy.length) put('zoning', null);
    else {
      var rb = fpBox(rug), bb = noisy.map(fpBox).reduce(function (best, b) { var gg = Math.hypot(Math.max(0, rb.x0 - b.x1, b.x0 - rb.x1), Math.max(0, rb.y0 - b.y1, b.y0 - rb.y1)); return !best || gg < best.g ? { g: gg, b: b } : best; }, null).b, gx = Math.max(0, rb.x0 - bb.x1, bb.x0 - rb.x1), gy = Math.max(0, rb.y0 - bb.y1, bb.y0 - rb.y1), gap = Math.hypot(gx, gy);
      put('zoning', (gap - 1) / (CFG.quietGap - 1), 'הפינה הרכה במרחק ' + gap.toFixed(1) + ' מ׳ מאזור רועש (שולחן נגרים / מדפסת, רצוי ' + CFG.quietGap + '+)');
      if (gap < CFG.quietGap - 0.5) tips.push('להרחיק את הפינה הרכה משולחן הנגרים ומהמדפסת');
    }

    // 7. איזון חזותי: מרכז הכובד (שטח × גובה) קרוב למרכז החדר
    var wsum = 0, mx = 0, my = 0;
    floor.forEach(function (it) { if (it.code === 'C1') return; var b = fpBox(it), w = (b.x1 - b.x0) * (b.y1 - b.y0) * Math.max(0.3, it.h || cat(it).h || 0.5); wsum += w; mx += w * (b.x0 + b.x1) / 2; my += w * (b.y0 + b.y1) / 2; });
    if (!wsum) put('balance', null);
    else {
      var off = Math.hypot(mx / wsum - room.L / 2, my / wsum - room.W / 2), hd = Math.hypot(room.L, room.W) / 2;
      put('balance', 1 - off / (0.7 * hd), 'מרכז הכובד ' + off.toFixed(1) + ' מ׳ ממרכז החדר');
    }

    // 8. חלונות: פריטים שמסתירים חלון (גבוהים מהאדן, צמודים לקיר החלון)
    var wins = (room.openings || []).filter(function (o) { return o.type === 'window'; });
    if (!wins.length) put('daylight', null);
    else {
      var tot = 0, blocked = 0;
      wins.forEach(function (o) {
        tot += o.width;
        floor.forEach(function (it) {
          if ((it.h || cat(it).h || 0) <= (o.sill || 0) + 0.05) return;
          var b = fpBox(it), near = o.wall === 'S' ? b.y0 < 0.6 : o.wall === 'N' ? b.y1 > room.W - 0.6 : o.wall === 'W' ? b.x0 < 0.6 : b.x1 > room.L - 0.6;
          if (!near) return;
          var ov = o.wall === 'S' || o.wall === 'N' ? overlap1(b.x0, b.x1, o.offset, o.offset + o.width) : overlap1(b.y0, b.y1, o.offset, o.offset + o.width);
          if (ov > 0) blocked += ov;
        });
      });
      put('daylight', 1 - blocked / tot, blocked > 0.05 ? (blocked).toFixed(1) + ' מ׳ מתוך ' + tot.toFixed(1) + ' מ׳ חלון מוסתרים' : 'החלונות פנויים');
      if (blocked > 0.05) tips.push('להזיז פריט גבוה מהחלון');
    }

    // 9. זרימת עבודה: אפשר להגיע מהדלת לשולחנות ולפינה הרכה בלי לעבור ברצועת העבודה מול שולחן הנגרים
    if (!bench || !src.length) put('workflow', null);
    else {
      var band = frontBand(room, bench, 0.9), g2 = { nx: g.nx, ny: g.ny, c: g.c, dist: Float64Array.from(g.dist) };
      cellsIn(g, band).forEach(function (p) { g2.dist[p] = 0; });
      var seen2 = flood(g2, src, CFG.secondary);
      var others = zones.filter(function (z) { return z.name !== 'שולחן הנגרים' && overlapArea(z.b, band) <= 0; }), through = [];
      others.forEach(function (z) { if (reached(g, seenS, z.b) && !reached(g2, seen2, z.b)) through.push(z.name); });
      put('workflow', others.length ? 1 - through.length / others.length : 1, through.length ? 'הדרך אל ' + through.join(', ') + ' עוברת מול שולחן הנגרים' : 'אין מעבר דרך אזור העבודה');
      if (through.length) tips.push('לפתוח דרך אל ' + through.join(', ') + ' שלא עוברת מול שולחן הנגרים');
    }

    // 10. עמדת בטיחות (מטף + עזרה ראשונה) על קיר פנוי עד 2.5 מ' מהדלת, עם מטר פנוי מולה
    var doors = (room.openings || []).filter(function (o) { return o.type === 'door'; });
    if (!doors.length) put('safetyPoint', null);
    else {
      var spot = null;
      doors.some(function (d) {
        var dc = E.doorZone(room, d), dcx = (dc.x0 + dc.x1) / 2, dcy = (dc.y0 + dc.y1) / 2;
        return E.WALLS.some(function (w) {
          return E.freeSegmentsZ(room, w, 0.9, 1.7).some(function (sg) {
            for (var t = sg[0] + 0.3; t <= sg[1] - 0.3 + 1e-9; t += 0.1) {
              var pos = E.onWall(room, w, t, 0.15);
              if (Math.hypot(pos.x - dcx, pos.y - dcy) > 2.5) continue;
              var onIt = items.some(function (o) { if (o.wall !== w) return false; var sz = E.itemSize(o), ot = w === 'S' || w === 'N' ? o.x : o.y; return Math.abs(ot - t) < sz.w / 2 + 0.3 && (E.onFloor(o.code) || cat(o).type === 'panel'); });
              if (onIt) continue;
              var k1 = CFG.safetyClear, fb = w === 'S' ? { x0: t - 0.3, x1: t + 0.3, y0: 0, y1: k1 } : w === 'N' ? { x0: t - 0.3, x1: t + 0.3, y0: room.W - k1, y1: room.W } : w === 'W' ? { x0: 0, x1: k1, y0: t - 0.3, y1: t + 0.3 } : { x0: room.L - k1, x1: room.L, y0: t - 0.3, y1: t + 0.3 };
              if (cellsIn(g, fb).some(function (p) { return g.occ[p]; })) continue;
              spot = { w: w, t: t }; return true;
            }
            return false;
          });
        });
      });
      put('safetyPoint', spot ? 1 : 0, spot ? 'יש מקום ליד הדלת על ה' + E.WALL_NAMES[spot.w] + ' עם מטר פנוי מולו' : 'אין קיר פנוי ליד הדלת עם מטר פנוי מולו');
      if (!spot) tips.push('לפנות קטע קיר ליד הדלת למטף ולעזרה ראשונה, עם מטר פנוי מולו');
    }

    // 11-12. צבע: 60-30-10 ובולטות לוח התלייה מול הקיר המרכזי (לפי הבחירה בעיצוב)
    if (!opts.look) { put('colorBalance', null); put('contrast', null); }
    else {
      var lk = E.lookOf(opts.look), H = room.H || 2.8, cwall = (panel && panel.wall) || opts.centralWall;
      var wallArea = function (w) { return E.wallLen(room, w) * H - (room.openings || []).filter(function (o) { return o.wall === w && o.type !== 'obstacle'; }).reduce(function (a, o) { return a + o.width * (o.height || 2.1); }, 0); };
      var total = room.L * room.W, colored = FLOOR_NEUTRAL[lk.floor] ? 0 : room.L * room.W, wallCols = {};
      E.WALLS.forEach(function (w) { if (E.isOpen(room, w)) return; var a = wallArea(w), k = w === cwall ? lk.central : w === lk.accentWall ? lk.accent : lk.wall; total += a; wallCols[w] = k; if (CFG.neutrals.indexOf(k) < 0) colored += a; });
      var share = colored / total, doorWalls = (room.openings || []).filter(function (o) { return o.type === 'door'; }).map(function (o) { return o.wall; });
      var badAccent = lk.accentWall && (lk.accentWall === cwall || doorWalls.indexOf(lk.accentWall) >= 0);
      if (badAccent) tips.push('קיר ההדגשה צריך להיות קיר צד, לא הקיר המרכזי ולא קיר הדלת');
      put('colorBalance', (CFG.neutrals.indexOf(lk.wall) < 0 ? 0.2 : 1 - Math.max(0, share - CFG.accentMax) / 0.3) - (badAccent ? 0.4 : 0), Math.round(share * 100) + '% מהקירות והרצפה צבעוניים (רצוי עד ' + Math.round(CFG.accentMax * 100) + '%)' + (CFG.neutrals.indexOf(lk.wall) < 0 ? '. צבע הקירות הכללי צריך להיות ניטרלי' : ''));
      if (CFG.neutrals.indexOf(lk.wall) < 0) tips.push('קירות כלליים בצבע ניטרלי (לבן חם, קרם, אפור בהיר, חול), והצבע רק בקיר המרכזי או בקיר ההדגשה');
      else if (share > CFG.accentMax + 0.05) tips.push('יותר מדי צבע: לוותר על קיר ההדגשה או לבחור רצפה ניטרלית');
      var pal = E.PALETTE, cc = pal[lk.central] ? pal[lk.central][0] : null, de = cc ? deltaE(cc, pal.birch[0]) : null;
      put('contrast', de == null ? null : (de - 8) / 12, de == null ? '' : 'ניגוד ΔE ' + Math.round(de) + ' בין הבירץ׳ לצבע הקיר המרכזי (רצוי 20+)');
      if (de != null && de < 15) tips.push('לבחור לקיר המרכזי צבע שמבליט את לוח הבירץ׳ (למשל טורקיז או כחול מעומעם)');
    }

    var W = 0, S = 0;
    Object.keys(M).forEach(function (k) { if (M[k].score != null) { W += M[k].weight; S += M[k].weight * M[k].score; } });
    var metrics = Object.keys(CFG.weights).map(function (k) { return M[k]; }).filter(function (m) { return m && m.score != null; });
    var total = W ? Math.round(S / W * 100) : 0;
    // כלל קבוע (אייל 23.12): בכל חדר קיר כוח, 2 שולחנות נגרים עם לוחות על קיר אחד. בלעדיו הסידור לא מקבל ציון גבוה
    // או שולחן אחד וצמודה אליו ספריית מגירות (אייל 24.12)
    var hasPower = items.some(function (i) { return i.id === 'bench'; }) && items.some(function (i) { return i.id === 'bench2' || i.id === 'drawers' || i.id === 'bench' && E.CATALOG[i.code].fitWall; }); // שולחן ברוחב כל הקיר הוא קיר כוח (גן, אייל 30.12)
    if (!hasPower && items.some(function (i) { return E.onFloor(i.code); })) {
      var longest = Math.max(room.L, room.W);
      // מורידים ציון רק כשיש קיר פנוי של 6 מ׳ ומעלה (שם קיר הכוח נכנס). בחדר קטן יותר רק הערה
      var feasible = E.WALLS.some(function (w) { var c = E.wallCaps(room, w); return Math.min(c.benchSpan, c.panelSpan) >= 5.9; });
      if (feasible) total = Math.min(total, 70);
      tips.unshift(longest < 6 ? 'אין קיר כוח: הקיר הארוך (' + longest + ' מ׳) קצר מ-6 מ׳, שצריך ל-2 שולחנות נגרים עם מלחציים' : 'אין קיר כוח: חסרים 2 שולחנות נגרים עם לוחות בירץ׳ על קיר אחד');
    }
    return { total: total, metrics: metrics, tips: tips, errors: errs, grid: g, power: hasPower };
  }

  /* ---------- אופטימיזציה: הזזת קבוצות שלמות (שולחן+כיסאות, פינה רכה) ---------- */
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function clone(items) { return items.map(function (i) { return Object.assign({}, i); }); }
  function movableUnits(items) {
    var u = {};
    items.forEach(function (it) {
      var k = it.id === 'rug' ? 'rug' : unitKey(it);
      if (/^(rt|st|rb)\d+$/.test(k) || k === 'rug') (u[k] = u[k] || []).push(it.id);
    });
    return Object.keys(u).map(function (k) { return { key: k, ids: u[k] }; });
  }
  /* מרווח מינימלי של הקבוצה מהקירות: כיסא 0.3 מ' (להזזה אחורה), שאר הפריטים RULES.wallGapChairs */
  function roomy(room, items, ids) {
    return items.every(function (it) {
      if (ids.indexOf(it.id) < 0 || !E.onFloor(it.code) || it.code === 'C1' || it.code === 'SH1') return true;
      var b = fpBox(it), m = cat(it).type === 'chair' ? 0.3 : it.group === 'rug' ? 0.05 : E.RULES.wallGapChairs;
      return b.x0 >= m - 1e-6 && b.y0 >= m - 1e-6 && b.x1 <= room.L - m + 1e-6 && b.y1 <= room.W - m + 1e-6;
    });
  }
  function errCount(room, items) { var v = E.validate(room, items); return { e: v.filter(function (x) { return x.level === 'error'; }).length, w: v.filter(function (x) { return x.level === 'warn'; }).length }; }

  function optimize(room, items, opts) {
    opts = Object.assign({ iters: 150, seed: 7, T0: 4, keep: [] }, opts || {});
    var units = movableUnits(items).filter(function (u) { return opts.keep.indexOf(u.key) < 0; });
    var cur = clone(items), curS = score(room, cur, opts).total, curE = errCount(room, cur);
    var start = curS, best = { items: cur, s: curS }, rand = rng(opts.seed), moves = 0;
    if (!units.length) return { items: cur, before: start, after: curS, moves: 0 };
    for (var n = 0; n < opts.iters; n++) {
      var T = opts.T0 * (1 - n / opts.iters) + 0.05;
      var u = units[Math.floor(rand() * units.length)], step = 0.1 + rand() * 0.5 * (1 - n / opts.iters);
      var ang = rand() * Math.PI * 2, dx = Math.round(Math.cos(ang) * step / 0.05) * 0.05, dy = Math.round(Math.sin(ang) * step / 0.05) * 0.05;
      if (!dx && !dy) continue;
      var cand = cur.map(function (i) { return u.ids.indexOf(i.id) >= 0 ? Object.assign({}, i, { x: Math.round((i.x + dx) * 100) / 100, y: Math.round((i.y + dy) * 100) / 100 }) : i; });
      if (!roomy(room, cand, u.ids)) continue; // כיסא צריך מקום להזזה אחורה מהקיר
      var e = errCount(room, cand); if (e.e > curE.e || (e.e === curE.e && e.w > curE.w)) continue; // לא מוסיפים שגיאות או הערות
      var s = score(room, cand, opts).total;
      if (s >= curS || rand() < Math.exp((s - curS) / T)) {
        cur = cand; curS = s; curE = e;
        if (s > best.s) { best = { items: cur, s: s }; moves++; }
      }
    }
    return { items: best.items, before: start, after: best.s, moves: moves };
  }

  /* דירוג קירות מרכזיים: אותו חישוב כמו pickCentralWall במנוע, כדי לנסות גם את החלופה הקרובה */
  function wallCandidates(room) {
    if (room.centralWall) return [room.centralWall];
    var best = E.pickCentralWall(room), out = [best];
    E.WALLS.forEach(function (w) {
      if (w === best) return;
      var hasWin = (room.openings || []).some(function (o) { return o.wall === w && (o.type === 'window' || o.type === 'door'); });
      var seg = E.freeSegments(room, w, 2.2).reduce(function (b, s) { return Math.max(b, s[1] - s[0]); }, 0);
      if (!hasWin && seg >= 2.8) out.push(w); // רק קיר בלי חלון ובלי דלת, עם מקום ללוח + מלחציים
    });
    // בחדר ריק (קנבס) לפעמים רק קיר אחד בלי פתחים: משווים גם קירות עם חלון שהלוח ושולחן הנגרים נכנסים בהם במלואם
    if (out.length < 2 && E.wallCaps) E.WALLS.forEach(function (w) {
      if (out.indexOf(w) >= 0) return; var c = E.wallCaps(room, w);
      if (c.panelSpan >= 2.4 && c.benchSpan >= 2.4 + 2 * 0.4) out.push(w);
    });
    return out.slice(0, 3);
  }

  /* סידור אוטומטי + אופטימיזציה: מנסה את הקיר המרכזי המומלץ וחלופות סבירות, ומחזיר את הסידור עם הציון הגבוה */
  function seatsWanted(room, prefs) {
    var p = Object.assign({ roundTables: null, chairsPerRound: 6, seating: 'round', benchRows: 2, benchesPerRow: 1, chairsPerSide: 4 }, prefs || {});
    if (p.seating === 'zones' || p.seating === 'young') return p.stage === 'high' ? 6 : (p.midTables != null ? p.midTables : p.roundTables != null ? p.roundTables : 2) * p.chairsPerRound; // בתיכון רוב העבודה בעמידה
    if (p.seating === 'benchRows') return p.benchRows * p.benchesPerRow * p.chairsPerSide * 2 + (p.roundTables || 0) * p.chairsPerRound;
    var area = room.L * room.W, n = p.roundTables != null ? p.roundTables : area < 25 ? 1 : area < 50 ? 2 : 3;
    return n * p.chairsPerRound;
  }
  /* המעבר אל הנישה נשאר פנוי (אייל 2.1.2027: "שמת ספריית חומרים במעבר שאמור להיות פתוח"). אם אין בצד הפתוח מסלול של 90 ס"מ בין הרהיטים,
     הקבוצה שבאמצע (שולחן עגול, לגו, שטיח) זזה יחד פנימה, כמה שצריך ובלי לפגוע בכלל אחר */
  function clearPassage(room, items, fixed) {
    // הפתח הרחב ביותר: צד שלם, או רק הקטע שבין חצי קיר לקיר מלא. שם נכנסים, ולכן משאירים בו מעבר של 90 ס״מ, או את כל הפתח אם הוא צר יותר
    var gap = (room.open || []).reduce(function (a, w) { return a.concat(E.openGaps(room, w).map(function (g) { return { w: w, a: g[0], b: g[1] }; })); }, []).sort(function (p, q) { return q.b - q.a - p.b + p.a; })[0]; if (!gap || gap.b - gap.a < 0.5) return;
    var side = gap.w, len = gap.b, need = Math.min(0.9, gap.b - gap.a - 0.05), mid = items.filter(function (o) { return !o.wall && o.group !== 'bench'; }), solid = function (o) { var c = E.CATALOG[o.code] || {}; return c.type !== 'rug' && !(E.isWallItem && E.isWallItem(o.code)) && (!o.z || o.z < 0.3); };
    var lane = function () { var cur = gap.a, best = 0; items.filter(solid).map(function (o) { return E.bbox(E.footprint(o)); }).filter(function (b) { return side === 'S' ? b.y0 < 0.9 : side === 'N' ? b.y1 > room.W - 0.9 : side === 'W' ? b.x0 < 0.9 : b.x1 > room.L - 0.9; })
      .map(function (b) { return side === 'S' || side === 'N' ? [b.x0, b.x1] : [b.y0, b.y1]; }).sort(function (a, b) { return a[0] - b[0]; }).concat([[len, len]]).forEach(function (q) { best = Math.max(best, Math.min(q[0], len) - cur); cur = Math.max(cur, q[1]); }); return best; };
    var bad = function () { return E.validate(room, items).filter(function (i) { return i.level !== 'info'; }).length; }, before = bad(), d = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[side], at = mid.map(function (o) { return [o.x, o.y]; }); if (!mid.length || lane() >= need) return;
    var inside = function () { return mid.every(function (o) { var b = E.bbox(E.footprint(o)); return b.x0 > 0.02 && b.y0 > 0.02 && b.x1 < room.L - 0.02 && b.y1 < room.W - 0.02; }); };
    for (var s = 0.1; s <= 1.5; s += 0.05) { mid.forEach(function (o, i) { o.x = Math.round((at[i][0] + d[0] * s) * 100) / 100; o.y = Math.round((at[i][1] + d[1] * s) * 100) / 100; }); if (!inside()) break; if (lane() >= need && bad() <= before) return; }
    mid.forEach(function (o, i) { o.x = at[i][0]; o.y = at[i][1]; });
    // אי אפשר להזיז את הכל יחד (הפתח הוא רק חלק מהצד): מזיזים רק את מה שעומד בו, למקום הקרוב ביותר שבו הוא לא מפריע. הכיסאות שלו זזים איתו
    var horiz = side === 'S' || side === 'N', inGap = function (o) { var b = E.bbox(E.footprint(o)); return (horiz ? b.x0 < gap.b && b.x1 > gap.a : b.y0 < gap.b && b.y1 > gap.a) && (side === 'S' ? b.y0 < 0.9 : side === 'N' ? b.y1 > room.W - 0.9 : side === 'W' ? b.x0 < 0.9 : b.x1 > room.L - 0.9); };
    var steps = []; for (var i = -20; i <= 20; i++) for (var j = -20; j <= 20; j++) if (i || j) steps.push([i * 0.1, j * 0.1, Math.hypot(i, j)]); steps.sort(function (p, q) { return p[2] - q[2]; });
    var isPouf = function (o) { return (E.CATALOG[o.code] || {}).type === 'pouf'; }, boxOf = function (o) { return E.bbox(E.footprint(o)); }, apart = function (p, q) { return Math.hypot(Math.max(0, p.x0 - q.x1, q.x0 - p.x1), Math.max(0, p.y0 - q.y1, q.y0 - p.y1)); };
    var hits = function (p, q) { return p.x0 < q.x1 - 0.01 && q.x0 < p.x1 - 0.01 && p.y0 < q.y1 - 0.01 && q.y0 < p.y1 - 0.01; }, dropped = [];
    mid.filter(function (o) { return solid(o) && inGap(o) && (E.CATALOG[o.code] || {}).type !== 'chair' && !isPouf(o); }).forEach(function (o) {
      if (lane() >= need) return; var g = E.attachedGroup(mid, o), p0 = g.map(function (x) { return [x.x, x.y]; }), best = null, base = E.validate(room, items.filter(function (x) { return !isPouf(x); })).filter(function (i) { return i.level !== 'info'; }).length;
      var put = function (q) { g.forEach(function (x, k) { x.x = Math.round((p0[k][0] + q[0]) * 100) / 100; x.y = Math.round((p0[k][1] + q[1]) * 100) / 100; }); };
      var rest = items.filter(function (x) { return solid(x) && !isPouf(x) && g.indexOf(x) < 0; }).map(boxOf);
      var seek = function (q) { // מרווח של עד חצי מטר משאר הרהיטים חשוב יותר ממרחק ההזזה
        put(q); if (!inside() || g.some(function (x) { return solid(x) && inGap(x); })) return;
        var bs = g.filter(solid).map(boxOf), clear = 0.5; bs.forEach(function (p) { rest.forEach(function (r) { clear = Math.min(clear, hits(p, r) ? -1 : apart(p, r)); }); }); var v = clear * 10 - q[2] * 0.03;
        if (clear < 0 || best && v <= best.v) return; if (E.validate(room, items.filter(function (x) { return !isPouf(x); })).filter(function (i) { return i.level !== 'info'; }).length > base) return; best = { q: q, v: v, c: clear };
      }; steps.forEach(seek);
      put(best ? best.q : [0, 0]);
      // נשאר פחות מ-45 ס״מ לידו: שולחן עגול שהכלי הוסיף לבד יורד, ומחפשים שוב (שולחן הלגו קודם לשולחן העגול, וספרייה צריכה גישה)
      if (!fixed && !/^rt\d+$/.test(o.id) && (!best || best.c < 0.45)) { var rts = mid.filter(function (x) { return /^rt\d+$/.test(x.id); }); if (rts.length) { rts.forEach(function (t) { E.attachedGroup(mid, t).forEach(function (x) { var k = items.indexOf(x); if (k >= 0) items.splice(k, 1); }); }); mid = mid.filter(function (x) { return items.indexOf(x) >= 0; }); dropped = dropped.concat(rts); put([0, 0]); best = null; rest = items.filter(function (x) { return solid(x) && !isPouf(x) && g.indexOf(x) < 0; }).map(boxOf); steps.forEach(seek); put(best ? best.q : [0, 0]); } }
      if (!best && /^rt\d+$/.test(o.id) && !fixed) { g.concat([o]).forEach(function (x) { var k = items.indexOf(x); if (k >= 0) items.splice(k, 1); }); mid = mid.filter(function (x) { return items.indexOf(x) >= 0; }); dropped.push(o); }
    });
    // הפופים קלים: כל אחד זז למקום הפנוי הקרוב, ולא נשאר בפתח או מתחת לשולחן
    mid.filter(isPouf).forEach(function (o) {
      var rest = items.filter(function (x) { return x !== o && solid(x); }).map(boxOf), ok = function () { var p = boxOf(o); return p.x0 > 0.02 && p.y0 > 0.02 && p.x1 < room.L - 0.02 && p.y1 < room.W - 0.02 && !inGap(o) && !rest.some(function (r) { return hits(p, r); }); }; if (ok()) return;
      var x0 = o.x, y0 = o.y; if (steps.some(function (q) { o.x = Math.round((x0 + q[0]) * 100) / 100; o.y = Math.round((y0 + q[1]) * 100) / 100; return ok(); })) return; items.splice(items.indexOf(o), 1);
    });
    return dropped.length ? 'שולחן עגול לא נכנס: הפתח שנכנסים ממנו נשאר פנוי, ולא נשאר מקום גם לשולחן וגם למעבר' : null;
  }

  /* שתי נישות שפונות זו לזו, והמעבר חוצה ביניהן (גן דרור, אייל 2.1.2027: "יש כאן עוד נישה בצד השני").
     המעבר הוא רצועה לכל רוחב החלל שנשארת פנויה לגמרי. הנישה הגדולה מקבלת את קיר הכוח ואת הלגו, והשנייה שולחן עגול וספרייה. */
  function nicheZones(room) {
    var z = E.clearZones(room).filter(function (r) { return r.pass; }); if (!z.length) return null;
    var box = z.reduce(function (b, r) { return { x0: Math.min(b.x0, r.x0), y0: Math.min(b.y0, r.y0), x1: Math.max(b.x1, r.x1), y1: Math.max(b.y1, r.y1) }; });
    var vert = box.x0 < 0.05 && box.x1 > room.L - 0.05, D = vert ? room.W : room.L, lo = vert ? box.y0 : box.x0, hi = vert ? box.y1 : box.x1;
    if (!vert && !(box.y0 < 0.05 && box.y1 > room.W - 0.05) || hi - lo > 1.8 || lo < 1.05 || D - hi < 1.05) return null;
    var mk = function (a, b, side) { // side = הצד שפונה למעבר
      var ops = []; (room.openings || []).forEach(function (o) {
        if ((o.wall === 'E' || o.wall === 'W') !== vert) { if (o.wall !== side) ops.push(Object.assign({}, o)); return; }
        var p = Math.max(a, o.offset), q = Math.min(b, o.offset + o.width); if (q - p > 0.05) ops.push(Object.assign({}, o, { offset: Math.round((p - a) * 100) / 100, width: Math.round((q - p) * 100) / 100 }));
      });
      var r = Object.assign({}, room, { openings: ops, open: (room.open || []).filter(function (w) { return w !== side; }).concat([side]), centralWall: null }); r[vert ? 'W' : 'L'] = Math.round((b - a) * 100) / 100;
      r.open = r.open.filter(function (w) { if (w === side) return true; var len = E.wallLen(r, w), full = ops.filter(function (o) { return o.wall === w && o.type === 'wall'; }); if (full.reduce(function (n, o) { return n + o.width; }, 0) < len - 0.06) return true; r.openings = r.openings.filter(function (o) { return full.indexOf(o) < 0; }); return false; }); // צד פתוח שכל הקטע שלו כאן הוא קיר מלא הוא קיר
      return { room: r, a: a, depth: b - a, side: side, win: ops.some(function (o) { return o.type === 'window'; }) };
    };
    var two = [mk(0, lo, vert ? 'N' : 'E'), mk(hi, D, vert ? 'S' : 'W')];
    two.sort(function (p, q) { return q.depth - p.depth; }); if (two[0].depth - two[1].depth < 0.3 && two[1].win && !two[0].win) two.reverse();
    return two[0].depth < 1.9 || two[1].depth > 2.6 ? null : { vert: vert, main: two[0], far: two[1], strip: [lo, hi] };
  }
  function shiftItems(items, n, vert) { items.forEach(function (o) { if (vert) o.y = Math.round((o.y + n.a) * 100) / 100; else o.x = Math.round((o.x + n.a) * 100) / 100; }); return items; }
  /* הנישה השנייה: שולחן עגול בקוטר 100 עם כמה שיותר כיסאות (עד 6), וספרייה צמודה לקיר. שום דבר לא יוצא אל המעבר */
  function fillFar(room, prefs, needLib, vert) {
    var L = room.L, W = room.W, best = null, c = E.CATALOG['5.1'], ch = E.CATALOG[prefs.chairCode || '4.1'], R = 0.5, grp = E.tableGroup('3.3', 0, 0, { chairsPerRound: 4, chairCode: prefs.chairCode || '4.1' }, 'rt0'), rr = Math.hypot(grp[1].x, grp[1].y), rc = ch.w / 2;
    var libs = [null]; if (needLib) ['S', 'N', 'W', 'E'].forEach(function (w) {
      if (E.isOpen(room, w)) return; var horiz = w === 'S' || w === 'N';
      E.freeSegments(room, w, 0.02).forEach(function (s) { for (var k = 1.6; k > 0.95; k -= 0.2) { if (s[1] - s[0] < k - 0.001) continue; [s[0] + k / 2, s[1] - k / 2].forEach(function (t) { var d = c.d / 2; libs.push({ wall: w, w: Math.round(k * 10) / 10, x: horiz ? t : w === 'W' ? d : L - d, y: horiz ? (w === 'S' ? d : W - d) : t, b: horiz ? { x0: t - k / 2, x1: t + k / 2, y0: w === 'S' ? 0 : W - c.d, y1: w === 'S' ? c.d : W } : { x0: w === 'W' ? 0 : L - c.d, x1: w === 'W' ? c.d : L, y0: t - k / 2, y1: t + k / 2 } }); }); } });
    });
    var gap = function (x, y, b) { return Math.hypot(Math.max(0, b.x0 - x, x - b.x1), Math.max(0, b.y0 - y, y - b.y1)); };
    libs.forEach(function (l) { for (var x = 0.56; x <= L - 0.56; x += 0.06) for (var y = 0.56; y <= W - 0.56 + 0.001; y += 0.06) {
      if (l && gap(x, y, l.b) < R + 0.35) continue;
      var ok = []; for (var a = 0; a < 360; a += 10) { var t = a * Math.PI / 180, cx = x + Math.cos(t) * rr, cy = y + Math.sin(t) * rr, bx = cx + Math.cos(t) * 0.25, by = cy + Math.sin(t) * 0.25, e = rc * (Math.abs(Math.cos(t)) + Math.abs(Math.sin(t))); // 25 ס״מ מאחורי הכיסא, כדי לקום
        if (cx - e < 0.02 || cy - e < 0.02 || cx + e > L - 0.02 || cy + e > W - 0.02 || l && (gap(bx, by, l.b) < rc)) continue;
        if (!E.isOpen(room, 'W') && bx - rc < 0 || !E.isOpen(room, 'E') && bx + rc > L || !E.isOpen(room, 'S') && by - rc < 0 || !E.isOpen(room, 'N') && by + rc > W) continue; ok.push(a); }
      if (ok.length < 3) continue;
      var pick = null; ok.forEach(function (s0) { var got = [s0], last = s0; ok.map(function (q) { return q < s0 ? q + 360 : q; }).sort(function (p, q) { return p - q; }).forEach(function (q) { if (q - last >= 40 && s0 + 360 - q >= 40) { got.push(q); last = q; } }); var skew = Math.abs(got.reduce(function (m, q) { var t = q * Math.PI / 180; return m + (vert ? Math.cos(t) : Math.sin(t)); }, 0)); got.skew = skew; if (!pick || got.length > pick.length || got.length === pick.length && skew < pick.skew - 1e-6) pick = got; });
      var skew = pick.skew; if (pick.length > 6) pick = pick.slice(0, 6); if (pick.length < 3) continue;
      var b0 = 0, b1 = vert ? L : W; if (l) { if (l.wall === (vert ? 'W' : 'S')) b0 = c.d; if (l.wall === (vert ? 'E' : 'N')) b1 -= c.d; } var off = Math.abs((vert ? x : y) - (b0 + b1) / 2); // השולחן במרכז המקום שנשאר, והכיסאות סימטריים
      var clear = Math.min(x, L - x, y, W - y, l ? gap(x, y, l.b) : 9) - R, v = pick.length * 2 + (l ? l.w * 4 : 0) + clear - off * 0.5 - skew * 0.2; if (!best || v > best.v + 1e-6) best = { v: v, x: x, y: y, ang: pick, lib: l };
    } });
    var out = [], lib = best ? best.lib : null; if (!best && needLib) lib = libs.slice(1).sort(function (p, q) { return q.w - p.w; })[0] || null;
    if (lib) { var rot = { S: 0, E: 270, N: 180, W: 90 }[lib.wall]; out.push({ id: 'shelf', code: '5.1', x: lib.x, y: lib.y, rot: rot, wall: lib.wall, auto: true, w: lib.w });
      var on = { S: [lib.x, 0], N: [lib.x, W], W: [0, lib.y], E: [L, lib.y] }[lib.wall]; out.push({ id: 'm-Z02', code: 'Z02', x: on[0], y: on[1], rot: rot, wall: lib.wall, z: 1.7, size: 'M', w: 0.52, h: 0.17, auto: true }); }
    if (best) { out.push({ id: 'rt0', code: '3.3', x: best.x, y: best.y, rot: 0, group: 'rt0', auto: true }); best.ang.forEach(function (a, i) { var t = a * Math.PI / 180; out.push({ id: 'rt0c' + i, code: prefs.chairCode || '4.1', x: best.x + Math.cos(t) * rr, y: best.y + Math.sin(t) * rr, rot: Math.round((Math.atan2(-Math.cos(t), -Math.sin(t)) * 180 / Math.PI + 360) % 360), group: 'rt0', auto: true }); }); }
    out.forEach(function (o) { o.x = Math.round(o.x * 100) / 100; o.y = Math.round(o.y * 100) / 100; });
    return { items: out, chairs: best ? best.ang.length : 0, lib: lib };
  }
  /* הלגו תמיד נשאר בגן (אייל 30.12): לא נכנס עם כל המרווחים, אז צמוד לצד שמול קיר הכוח, כשנשארים 50 ס״מ עד הכיסאות */
  function legoStays(room, r, prefs) {
    if (prefs.corner === 'none' || prefs.corner === 'shade' || r.items.some(function (o) { return o.code === 'LG1'; })) return;
    var w = r.centralWall, h = w === 'W' || w === 'E', c = E.CATALOG.LG1, D = h ? room.L : room.W, len = h ? room.W : room.L, d = c.d / 2 + 0.08, t = len / 2, o = { id: 'lego', code: 'LG1', x: h ? (w === 'W' ? D - d : d) : t, y: h ? t : (w === 'S' ? D - d : d), rot: h ? 90 : 0, group: 'lego', auto: true };
    if (len < c.w + 0.1) return; o.x = Math.round(o.x * 100) / 100; o.y = Math.round(o.y * 100) / 100;
    var b = E.bbox(E.footprint(o)), box = function (x) { return E.bbox(E.footprint(x)); }, gapTo = function (q) { return Math.hypot(Math.max(0, q.x0 - b.x1, b.x0 - q.x1), Math.max(0, q.y0 - b.y1, b.y0 - q.y1)); }, ty = function (x) { return (E.CATALOG[x.code] || {}).type; };
    if (r.items.some(function (x) { return E.onFloor(x.code) && ty(x) !== 'rug' && ty(x) !== 'pouf' && gapTo(box(x)) < 0.5; })) return;
    r.items = r.items.filter(function (x) { return ty(x) !== 'pouf' || gapTo(box(x)) > 0.02; }).concat([o]); r.notes = r.notes.map(function (n) { return /בלי שולחן לגו/.test(n) ? 'שולחן לגו צמוד לצד שמול קיר הכוח, על השטיח' : n; });
  }
  function nicheLayout(room, prefs, opts) {
    if (!prefs || !prefs.basic || prefs.seating !== 'zones' || prefs.midTables != null || prefs.roundTables != null && prefs.roundTables !== 1 || (prefs.extras || []).length) return null;
    var nz = nicheZones(room); if (!nz) return null;
    var cw = room.centralWall, sub = Object.assign({}, nz.main.room, { centralWall: cw && cw !== nz.main.side && !E.isOpen(nz.main.room, cw) ? cw : null });
    var r = bestLayout(sub, Object.assign({}, prefs, { roundTables: 0 }), opts); if (!r.items.some(function (o) { return (E.CATALOG[o.code] || {}).type === 'bench'; })) return null;
    legoStays(nz.main.room, r, prefs);
    var items = shiftItems(r.items, nz.main, nz.vert), hasLib = items.some(function (o) { return o.id === 'shelf'; }), far = fillFar(nz.far.room, prefs, !hasLib, nz.vert); if (!far.items.length) return null;
    // קיר ההשראה עובר לקיר האחורי של הנישה השנייה, מעל השולחן העגול
    var t = far.items.filter(function (o) { return o.id === 'rt0'; })[0], g = items.filter(function (o) { return o.id === 'insp-GW1'; })[0], back = { S: 'N', N: 'S', E: 'W', W: 'E' }[nz.far.side];
    if (t && g && !(room.openings || []).some(function (o) { return o.wall === back; }) && !(far.lib && far.lib.wall === back)) { var fr = nz.far.room, w = g.w || 1.12, lim = function (v, D) { return Math.round(Math.min(D - w / 2 - 0.1, Math.max(w / 2 + 0.1, v)) * 100) / 100; }; g.wall = back; g.z = 1.0; g.rot = { S: 0, E: 270, N: 180, W: 90 }[back]; g.x = back === 'W' ? 0.04 : back === 'E' ? fr.L - 0.04 : lim(t.x, fr.L); g.y = back === 'S' ? 0.04 : back === 'N' ? fr.W - 0.04 : lim(t.y, fr.W); items = items.filter(function (o) { return o !== g; }); far.items.push(g); }
    items.forEach(function (o) { if ((E.CATALOG[o.code] || {}).type !== 'rug') return; var b = E.bbox(E.footprint(o)), k = nz.vert ? 'y' : 'x', h = (nz.vert ? b.y1 - b.y0 : b.x1 - b.x0) / 2; if (h * 2 < nz.main.depth) o[k] = Math.round(Math.min(nz.main.a + nz.main.depth - h - 0.02, Math.max(nz.main.a + h + 0.02, o[k])) * 100) / 100; }); // השטיח נשאר בנישה שלו
    items = items.concat(shiftItems(far.items, nz.far, nz.vert));
    var sc = score(room, items, Object.assign({ seatsWanted: seatsWanted(room, prefs) }, opts || {})), cm = function (v) { return Math.round(v * 100); };
    var notes = r.notes.filter(function (n) { return !/^שולחן עגול|^ציון אדריכלי|^לא נמצא קיר פנוי לספריי/.test(n); }).map(function (n) { return n.replace(/^קיר השראה ב[^:]*:/, 'השראה על הקירות:'); });
    notes.splice(1, 0, 'שתי נישות פונות זו לזו, והמעבר ביניהן (' + cm(nz.strip[1] - nz.strip[0]) + ' ס״מ) נשאר פנוי לגמרי');
    notes.push(t ? 'בנישה השנייה: שולחן עגול בקוטר 100 ס״מ עם ' + far.chairs + ' כיסאות' + (far.lib ? ', וספריית חומרים ברוחב ' + cm(far.lib.w) + ' ס״מ' : '') : 'שולחן עגול לא נכנס בנישה השנייה בלי לצאת אל המעבר');
    if (!hasLib && !far.lib) notes.push('לא נמצא קיר פנוי לספריית החומרים');
    notes.push('ציון אדריכלי ' + sc.total + '/100');
    return { centralWall: r.centralWall, items: items, notes: notes, seating: r.seating, score: sc, niches: nz, alternatives: [{ wall: r.centralWall, total: sc.total }] };
  }

  function bestLayout(room, prefs, opts) {
    var nl = nicheLayout(room, prefs, opts); if (nl) return nl;
    opts = Object.assign({ seatsWanted: seatsWanted(room, prefs) }, opts || {});
    var cands = wallCandidates(room), results = [], zones = !!prefs && (prefs.seating === 'zones' || prefs.seating === 'young');
    // סידור לפי אזורים בוחר בעצמו קיר ומקום לכל פריט, ולכן משווים בין קירות ולא מזיזים אחר כך שולחנות
    if (zones && !room.centralWall) { var z0 = E.zoneLayout(room, prefs); if (z0) cands = [z0.centralWall].concat(cands.filter(function (w) { return w !== z0.centralWall; })); }
    // מחיצה נמוכה משפיעה על מקום קיר הכוח (אייל 2.1.2027): על קיר מלא שממול לה רואים אותו מעליה מכל הגן. עדיפות, ורק אם שאר החדר נכנס.
    // כך גם בנישה בלי מחיצה: קיר כוח שמאחורי המצלם נראה רק כשמסתכלים מהצד הפתוח, ואז הצד הפתוח לא נראה (הפרויקט של אייל, 2.1.2027)
    var faceLow = function (w) { var op = { S: 'N', N: 'S', E: 'W', W: 'E' }[w]; return (room.open || []).length === 1 && room.open[0] === op || (room.openings || []).some(function (o) { return o.wall === op && o.type === 'low'; }); };
    cands.forEach(function (w, wi) {
      var r2 = Object.assign({}, room, { centralWall: w });
      var base = E.autoLayout(r2, prefs);
      if (base.centralWall !== w) { w = base.centralWall; r2 = Object.assign({}, room, { centralWall: w }); } // המנוע העביר את הקיר המרכזי (אין בו מקום)
      if (results.some(function (x) { return x.wall === w; })) return;
      var opt = zones && base.gap !== undefined ? { items: base.items, before: 0, after: 0 } : optimize(r2, base.items, opts), sc = score(r2, opt.items, opts);
      // הקיר שמנוע מעוף בחר מקבל עדיפות קטנה: חלופה צריכה להיות טובה ממנו בבירור
      results.push({ wall: w, base: base, opt: opt, sc: sc, rank: sc.total - sc.errors * 30 - 3 * (E.unmetNotes ? E.unmetNotes(base.notes).length : 0) + (wi === 0 ? 4 : 0) + (base.items.some(function (o) { return o.id === 'bench2'; }) ? 10 : 0) + (base.items.some(function (o) { return o.id === 'drawers'; }) ? 3 : 0) + (prefs.basic ? 15 * Math.min(2, base.items.filter(function (o) { return /^rt\d+$/.test(o.id); }).length) + (base.items.some(function (o) { return o.id === 'shelf'; }) ? 20 : 0) + (base.items.some(function (o) { return o.id === 'lego'; }) ? 25 : 0) + (base.items.some(function (o) { return o.id === 'rug'; }) ? 8 : 0) : 0) }); // בגן: קיר שמשאיר מקום ללגו קודם (אייל 30.12)
      // קיר כוח (2 שולחנות נגרים בקיר ארוך) מועדף בבירור, אייל 23.12. כל דבר שלא נכנס (שולחן, פינה רכה, שלט) מוריד
    });
    // העדיפות חלה רק כשלא מוותרים על מקומות ישיבה
    var chairs = function (x) { return x.opt.items.filter(function (o) { return E.CATALOG[o.code] && E.CATALOG[o.code].type === 'chair'; }).length; }, most = Math.max.apply(null, results.map(chairs));
    results.forEach(function (x) { if (faceLow(x.wall) && chairs(x) === most) x.rank += 20; });
    results.sort(function (a, b) { return b.rank - a.rank; });
    var r = results[0], notes = r.base.notes.slice();
    if (faceLow(r.wall)) notes.splice(1, 0, (room.openings || []).some(function (o) { return o.type === 'low'; }) ? 'קיר הכוח מול חצי הקיר, ורואים אותו מעליו גם מחוץ לפינה' : 'קיר הכוח מול הצד הפתוח, ורואים אותו גם מחוץ לפינה');
    if (r.wall !== cands[0] && results.some(function (x) { return x.wall === cands[0]; })) notes.push(prefs && prefs.basic && r.sc.total <= results.filter(function (x) { return x.wall === cands[0]; })[0].sc.total ? 'ציון אדריכלי: נבחר ' + E.WALL_NAMES[r.wall] + ' לקיר הכוח, כי כך נכנסים יותר מפריטי החבילה' : 'ציון אדריכלי: נבחר ' + E.WALL_NAMES[r.wall] + ' כקיר מרכזי, כי הסידור סביבו קיבל ציון גבוה יותר (' + r.sc.total + ' לעומת ' + results.filter(function (x) { return x.wall === cands[0]; })[0].sc.total + ')');
    notes.push('ציון אדריכלי ' + r.sc.total + '/100' + (r.opt.after > r.opt.before ? ' (לפני שיפור ' + r.opt.before + ')' : ''));
    if (zones) { var out = clearPassage(room, r.opt.items, prefs.roundTables != null); if (out) notes.push(out); } // מספר שולחנות שביקשו במפורש לא משתנה
    if (notes.some(function (n) { return /^שולחן עגול לא נכנס/.test(n); })) notes = notes.filter(function (n) { return !/^שולחן עגול שני/.test(n); });
    return { centralWall: r.wall, items: r.opt.items, notes: notes, seating: r.base.seating, score: r.sc, alternatives: results.map(function (x) { return { wall: x.wall, total: x.sc.total }; }) };
  }

  return { CFG: CFG, NAMES: NAMES, score: score, seatsWanted: seatsWanted, optimize: optimize, bestLayout: bestLayout, nicheZones: nicheZones, wallCandidates: wallCandidates, _flood: flood, _buildGrid: buildGrid };
});
