/* מנוע הכללים של חדר המייקרים.
 * כל הגיאומטריה כאן, במטרים. ה-AI לא קובע מידות ומיקומים, רק מלביש את הסצנה.
 *
 * מערכת צירים (מבט על): x לאורך קיר S (מ-0 עד L), y לעומק החדר (מ-0 עד W).
 *   קיר S: y=0 · קיר N: y=W · קיר W: x=0 · קיר E: x=L
 *   offset של פתח = מרחק תחילת הפתח מתחילת הציר של הקיר (x לקירות S/N, y לקירות W/E).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MakerEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- קטלוג: מידות אמיתיות מבקשת הצעת המחיר (מ"מ → מ') ---------- */
  var CATALOG = {
    '1.1': { type: 'bench', name: 'שולחן נגרות 2400', w: 2.4, d: 0.6, h: 0.6 },
    '1.2': { type: 'bench', name: 'שולחן נגרות 2200', w: 2.2, d: 0.6, h: 0.6 },
    '1.3': { type: 'bench', name: 'שולחן נגרות 2000', w: 2.0, d: 0.6, h: 0.6 },
    '2.1': { type: 'square', name: 'שולחן מרובע 1200×1200', w: 1.2, d: 1.2, h: 0.55 },
    '3.1': { type: 'round', name: 'שולחן עגול Ø1100', w: 1.1, d: 1.1, h: 0.55 },
    '3.2': { type: 'round', name: 'שולחן עגול Ø1200', w: 1.2, d: 1.2, h: 0.55 },
    '4.1': { type: 'chair', name: 'כיסא בירץ׳ מושב 300', w: 0.35, d: 0.35, h: 0.6, seat: 0.3 },
    '4.2': { type: 'chair', name: 'כיסא בירץ׳ מושב 340', w: 0.35, d: 0.35, h: 0.64, seat: 0.34 },
    '5.1': { type: 'shelf', name: 'כוורת 1600 (ספריית חומרים)', w: 1.6, d: 0.4, h: 1.6 },
    '5.2': { type: 'shelf', name: 'כוורת 1800 (ספריית חומרים)', w: 1.8, d: 0.4, h: 1.6 },
    '5.3': { type: 'shelf', name: 'כוורת 2000 (ספריית חומרים)', w: 2.0, d: 0.4, h: 1.6 },
    // לוח תלייה מותקן לרוחב: w = רוחב על הקיר, h = גובה, d = עובי כולל סרגלי ריחוק
    '6.1': { type: 'panel', name: 'לוח תלייה 1200×2400', w: 2.4, d: 0.05, h: 1.2 },
    '6.2': { type: 'panel', name: 'לוח תלייה 1000×2400', w: 2.4, d: 0.05, h: 1.0 },
    '6.3': { type: 'panel', name: 'לוח תלייה 1000×2200', w: 2.2, d: 0.05, h: 1.0 },
    '6.4': { type: 'panel', name: 'לוח תלייה 1000×2000', w: 2.0, d: 0.05, h: 1.0 },
    'A1': { type: 'cart', name: 'עגלת כלים Enduro YS-277', w: 0.84, d: 0.46, h: 0.96, optional: true },
    // שכבת נוחות (תקן מעוף), ללא קוד תמחור בבקשה להצעת מחיר
    'C1': { type: 'rug', name: 'שטיח לפינה רכה', w: 2.0, d: 1.4, h: 0.01, comfort: true },
    'C2': { type: 'pouf', name: 'פוף / כרית ישיבה', w: 0.45, d: 0.45, h: 0.35, comfort: true }
  };

  var RULES = {
    aisle: 1.0,          // מעבר מינימלי בין אזור שולחן הנגרים לשולחנות (מ')
    tableGap: 0.8,       // מרחק בין קבוצות שולחן+כיסאות (מעבר בין כיסאות)
    wallGapChairs: 0.15, // מרווח בין כיסא לקיר
    chairDepth: 0.45,    // עומק אזור הכיסא מקצה השולחן
    doorClear: 1.0,      // עומק אזור חופשי מול דלת
    viseClear: 0.4,      // מקום פנוי בכל קצה של שולחן הנגרים למלחציים
    panelBottom: 0.8,    // גובה תחתית לוח התלייה מהרצפה
    adultRow: 1.6,       // שורה עליונה (רק למבוגר) מעל גובה זה
    freeWallMin: 0.2, freeWallMax: 0.5
  };

  var WALLS = ['S', 'E', 'N', 'W'];
  var WALL_NAMES = { S: 'קיר דרומי (תחתון בתוכנית)', E: 'קיר מזרחי (ימני)', N: 'קיר צפוני (עליון)', W: 'קיר מערבי (שמאלי)' };

  function wallLen(room, wall) { return wall === 'S' || wall === 'N' ? room.L : room.W; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function uid(p) { return p + '-' + Math.random().toString(36).slice(2, 7); }

  /* פתחים על קיר, כקטעים [a,b] לאורך הציר שלו */
  function wallSpans(room, wall, opts) {
    opts = opts || {};
    return (room.openings || []).filter(function (o) {
      if (o.wall !== wall) return false;
      if (opts.belowHeight != null) return (o.sill || 0) < opts.belowHeight; // פתח שמתחיל נמוך מגובה הפריט
      return true;
    }).map(function (o) { return [o.offset, o.offset + o.width, o]; }).sort(function (a, b) { return a[0] - b[0]; });
  }
  /* קטעים פנויים על קיר, לפריט בגובה h (0 = כל פתח חוסם) */
  function freeSegments(room, wall, h) {
    var len = wallLen(room, wall), spans = wallSpans(room, wall, { belowHeight: h == null ? 99 : h }), out = [], cur = 0;
    spans.forEach(function (s) { if (s[0] > cur) out.push([cur, s[0]]); cur = Math.max(cur, s[1]); });
    if (cur < len) out.push([cur, len]);
    return out.filter(function (s) { return s[1] - s[0] > 0.05; });
  }
  function longestFree(room, wall, h) {
    return freeSegments(room, wall, h).reduce(function (b, s) { return !b || s[1] - s[0] > b[1] - b[0] ? s : b; }, null);
  }

  /* מיקום פריט צמוד לקיר: t = מרכז לאורך הקיר, מחזיר x,y,rot (rot = כיוון ה"פנים" של הפריט) */
  function onWall(room, wall, t, depth) {
    var d = depth / 2;
    if (wall === 'S') return { x: t, y: d, rot: 0 };
    if (wall === 'N') return { x: t, y: room.W - d, rot: 180 };
    if (wall === 'W') return { x: d, y: t, rot: 90 };
    return { x: room.L - d, y: t, rot: 270 };
  }

  /* טביעת רגל במבט על: מלבן מיושר לצירים [x0,y0,x1,y1] או עיגול */
  function footprint(it) {
    var c = CATALOG[it.code], w = it.w || c.w, d = it.d || c.d;
    if (c.type === 'round') return { circle: true, x: it.x, y: it.y, r: w / 2 };
    var r = ((it.rot || 0) % 180 + 180) % 180, sw, sd;
    if (r === 0) { sw = w; sd = d; } else if (r === 90) { sw = d; sd = w; } else { sw = sd = Math.max(w, d); } // זווית חופשית (כיסא סביב שולחן)
    return { x0: it.x - sw / 2, y0: it.y - sd / 2, x1: it.x + sw / 2, y1: it.y + sd / 2 };
  }
  function bbox(fp) { return fp.circle ? { x0: fp.x - fp.r, y0: fp.y - fp.r, x1: fp.x + fp.r, y1: fp.y + fp.r } : fp; }
  function inflate(b, m) { return { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m }; }
  function rectGap(a, b) { // מרחק בין מלבנים (0 = נוגעים/חופפים)
    var dx = Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1)), dy = Math.max(0, Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
    return Math.sqrt(dx * dx + dy * dy);
  }
  function overlapArea(a, b) {
    var w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function fpGap(a, b) {
    if (a.circle && b.circle) return Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r);
    if (a.circle || b.circle) {
      var c = a.circle ? a : b, r = a.circle ? b : a;
      var dx = Math.max(r.x0 - c.x, 0, c.x - r.x1), dy = Math.max(r.y0 - c.y, 0, c.y - r.y1);
      return Math.max(0, Math.hypot(dx, dy) - c.r);
    }
    return rectGap(a, b);
  }
  function fpOverlap(a, b) {
    if (a.circle || b.circle) return fpGap(a, b) === 0 && overlapArea(bbox(a), bbox(b)) > 0.01;
    return overlapArea(a, b) > 0.0025;
  }

  /* אזור חופשי מול דלת (מלבן בתוך החדר) */
  function doorZone(room, o) {
    var dep = Math.max(RULES.doorClear, o.width);
    if (o.wall === 'S') return { x0: o.offset, y0: 0, x1: o.offset + o.width, y1: dep };
    if (o.wall === 'N') return { x0: o.offset, y0: room.W - dep, x1: o.offset + o.width, y1: room.W };
    if (o.wall === 'W') return { x0: 0, y0: o.offset, x1: dep, y1: o.offset + o.width };
    return { x0: room.L - dep, y0: o.offset, x1: room.L, y1: o.offset + o.width };
  }
  /* מכשול בולט (ארון קיר וכו') כמלבן על הרצפה */
  function obstacleRect(room, o) {
    var dep = o.depth || 0;
    if (!dep || (o.sill || 0) > 1.0) return null; // מכשול גבוה (מזגן) לא תופס רצפה
    if (o.wall === 'S') return { x0: o.offset, y0: 0, x1: o.offset + o.width, y1: dep };
    if (o.wall === 'N') return { x0: o.offset, y0: room.W - dep, x1: o.offset + o.width, y1: room.W };
    if (o.wall === 'W') return { x0: 0, y0: o.offset, x1: dep, y1: o.offset + o.width };
    return { x0: room.L - dep, y0: o.offset, x1: room.L, y1: o.offset + o.width };
  }

  /* ---------- בחירת הקיר המרכזי ---------- */
  function pickCentralWall(room) {
    if (room.centralWall) return room.centralWall;
    var best = null;
    WALLS.forEach(function (w) {
      var hasWin = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'window'; });
      var hasDoor = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'door'; });
      var seg = longestFree(room, w, 2.2), span = seg ? seg[1] - seg[0] : 0;
      var facesDoor = (room.openings || []).some(function (o) { return o.type === 'door' && o.wall === opposite(w); });
      var hasBoard = (room.openings || []).some(function (o) { return o.wall === w && /לוח|board/i.test(o.label || ''); });
      // קיר ארוך ופנוי, בלי חלונות, מול הכניסה (נראה מהדלת), לא הקיר של הלוח המחיק
      var score = span - (hasWin ? 3 : 0) - (hasDoor ? 1.5 : 0) - (hasBoard ? 2 : 0) + (facesDoor ? 1.2 : 0);
      if (!best || score > best.score) best = { wall: w, score: score };
    });
    return best.wall;
  }
  function opposite(w) { return { S: 'N', N: 'S', E: 'W', W: 'E' }[w]; }
  function adjacent(w) { return w === 'S' || w === 'N' ? ['W', 'E'] : ['S', 'N']; }

  /* ---------- סידור אוטומטי לפי תקן מעוף ---------- */
  function autoLayout(room, prefs) {
    prefs = Object.assign({ benchChairs: 4, chairCode: '4.1', roundCode: '3.1', roundTables: null, chairsPerRound: 2, softCorner: true, cart: false }, prefs || {});
    var items = [], notes = [];
    var cw = pickCentralWall(room);
    notes.push('קיר מרכזי: ' + WALL_NAMES[cw]);

    // 1. לוח תלייה + שולחן נגרים במרכז הקטע הפנוי הארוך בקיר המרכזי
    var seg = longestFree(room, cw, 2.2) || [0, wallLen(room, cw)];
    var span = seg[1] - seg[0];
    var benchCode = span >= 2.4 + 2 * RULES.viseClear ? '1.1' : span >= 2.2 + 2 * RULES.viseClear ? '1.2' : span >= 2.0 + 2 * RULES.viseClear ? '1.3' : null;
    var panelCode = span >= 2.6 ? '6.1' : span >= 2.4 ? '6.3' : span >= 2.2 ? '6.4' : null;
    var mid = (seg[0] + seg[1]) / 2;
    if (panelCode) {
      var pp = onWall(room, cw, mid, CATALOG[panelCode].d);
      items.push({ id: 'panel', code: panelCode, x: pp.x, y: pp.y, rot: pp.rot, wall: cw, z: RULES.panelBottom });
    } else notes.push('אין בקיר המרכזי קטע פנוי של 2.2 מ׳ ללוח תלייה');
    if (benchCode) {
      var bp = onWall(room, cw, mid, CATALOG[benchCode].d);
      items.push({ id: 'bench', code: benchCode, x: bp.x, y: bp.y, rot: bp.rot, wall: cw });
      // כיסאות מול שולחן הנגרים
      var bw = CATALOG[benchCode].w, n = Math.min(prefs.benchChairs, Math.floor(bw / 0.55));
      for (var i = 0; i < n; i++) {
        var t = mid - bw / 2 + bw * (i + 0.5) / n, off = CATALOG[benchCode].d + 0.3;
        var cp = onWall(room, cw, t, 0);
        var nx = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[cw];
        items.push({ id: 'bc' + i, code: prefs.chairCode, x: cp.x + nx[0] * off, y: cp.y + nx[1] * off, rot: (cp.rot + 180) % 360, group: 'bench' });
      }
    } else notes.push('הקיר המרכזי קצר מדי לשולחן נגרים עם מקום למלחציים');

    // 2. ספריית חומרים: קיר צמוד לקיר המרכזי, קרוב לפינה, לא מול חלון/דלת
    var shelfPlaced = false;
    adjacent(cw).concat([opposite(cw)]).some(function (w) {
      var segs = freeSegments(room, w, CATALOG['5.1'].h);
      // מעדיפים קטע קרוב לקיר המרכזי
      var nearEnd = (cw === 'N' || cw === 'E') ? 1 : 0; // 1 = סוף הציר
      if (w === opposite(cw)) nearEnd = -1;
      segs.sort(function (a, b) {
        if (nearEnd < 0) return (b[1] - b[0]) - (a[1] - a[0]);
        var len = wallLen(room, w);
        var da = nearEnd ? len - a[1] : a[0], db = nearEnd ? len - b[1] : b[0];
        return da - db;
      });
      return segs.some(function (s) {
        var clr = 0.65; // מרווח מהפינה (מקום לכיסאות/מעבר מול הספסל)
        var code = ['5.3', '5.2', '5.1'].filter(function (c) { return s[1] - s[0] - clr >= CATALOG[c].w; })[0];
        if (!code) return false;
        var len = wallLen(room, w), cw2 = CATALOG[code].w, t;
        if (nearEnd === 1) t = Math.min(s[1], len - clr) - cw2 / 2;
        else if (nearEnd === 0) t = Math.max(s[0], clr) + cw2 / 2;
        else t = (s[0] + s[1]) / 2;
        // לא לחסום דלת
        var p = onWall(room, w, t, CATALOG[code].d), cand = { id: 'shelf', code: code, x: p.x, y: p.y, rot: p.rot, wall: w };
        var fp = footprint(cand);
        var blocked = (room.openings || []).some(function (o) { return o.type === 'door' && overlapArea(fp, doorZone(room, o)) > 0; }) ||
          (room.openings || []).some(function (o) { var r = obstacleRect(room, o); return r && overlapArea(fp, r) > 0; });
        if (blocked) return false;
        items.push(cand); shelfPlaced = true; return true;
      });
    });
    if (!shelfPlaced) notes.push('לא נמצא קיר פנוי לספריית החומרים (כוורת 1.6 מ׳ לפחות)');

    // 3. שולחנות עגולים בשטח הפתוח
    var area = room.L * room.W;
    var nTables = prefs.roundTables != null ? prefs.roundTables : area < 25 ? 1 : area < 50 ? 2 : 3;
    var rc = CATALOG[prefs.roundCode], groupR = rc.w / 2 + RULES.chairDepth;
    // אזור אסור: שולחן הנגרים + כיסאות + מעבר
    var benchBand = 0.6 + 0.3 + 0.35 / 2 + RULES.aisle;
    var zone = { x0: 0, y0: 0, x1: room.L, y1: room.W };
    if (cw === 'N') zone.y1 -= benchBand; else if (cw === 'S') zone.y0 += benchBand; else if (cw === 'W') zone.x0 += benchBand; else zone.x1 -= benchBand;
    var fixedBlocks = (room.openings || []).filter(function (o) { return o.type === 'door'; }).map(function (o) { return doorZone(room, o); })
      .concat((room.openings || []).map(function (o) { return obstacleRect(room, o); }).filter(Boolean));
    var blockers = items.map(footprint).map(bbox).concat(fixedBlocks);
    var cands = [];
    for (var x = zone.x0 + groupR + RULES.wallGapChairs; x <= zone.x1 - groupR - RULES.wallGapChairs + 1e-9; x += 0.1)
      for (var y = zone.y0 + groupR + RULES.wallGapChairs; y <= zone.y1 - groupR - RULES.wallGapChairs + 1e-9; y += 0.1) {
        var g = { circle: true, x: round2(x), y: round2(y), r: groupR };
        if (!blockers.some(function (b) { return fpGap(g, b) < 0.5; })) cands.push([round2(x), round2(y)]);
      }
    var cx = (zone.x0 + zone.x1) / 2, cy = (zone.y0 + zone.y1) / 2, minD = 2 * groupR + RULES.tableGap;
    function greedy(first, n) {
      var pl = [first];
      while (pl.length < n) {
        var best = null;
        cands.forEach(function (c) {
          if (pl.some(function (p) { return Math.hypot(p[0] - c[0], p[1] - c[1]) < minD; })) return;
          var s = -Math.min.apply(null, pl.map(function (p) { return Math.hypot(p[0] - c[0], p[1] - c[1]); })); // הכי קרוב שאפשר: משאיר שטח פתוח
          if (!best || s > best.s) best = { s: s, c: c };
        });
        if (!best) break;
        pl.push(best.c);
      }
      return pl;
    }
    var placed = [];
    if (nTables > 0 && cands.length) {
      var bestSet = null;
      cands.filter(function (c, i) { return i % 2 === 0; }).forEach(function (c) {
        var pl = greedy(c, nTables);
        var mx = pl.reduce(function (a, p) { return a + p[0]; }, 0) / pl.length, my = pl.reduce(function (a, p) { return a + p[1]; }, 0) / pl.length;
        var score = pl.length * 100 - Math.hypot(mx - cx, my - cy); // קודם כמה שיותר שולחנות, אחר כך מרוכזים במרכז האזור
        if (!bestSet || score > bestSet.score) bestSet = { score: score, pl: pl };
      });
      placed = bestSet.pl;
    }
    if (placed.length < nTables) notes.push('נכנסו רק ' + placed.length + ' שולחנות עגולים מתוך ' + nTables + ' עם מעברים של ' + RULES.tableGap + ' מ׳');
    placed.forEach(function (c, ti) {
      items.push({ id: 'rt' + ti, code: prefs.roundCode, x: c[0], y: c[1], rot: 0, group: 'rt' + ti });
      for (var j = 0; j < prefs.chairsPerRound; j++) {
        var a = Math.PI * 2 * j / prefs.chairsPerRound + Math.PI / 4, rr = rc.w / 2 + 0.12;
        items.push({ id: 'rt' + ti + 'c' + j, code: prefs.chairCode, x: round2(c[0] + Math.cos(a) * rr), y: round2(c[1] + Math.sin(a) * rr),
          rot: Math.round((Math.atan2(-Math.cos(a), -Math.sin(a)) * 180 / Math.PI + 360) % 360), group: 'rt' + ti });
      }
    });

    // 4. פינה רכה: שטיח + פופים בפינה הרחוקה מהקיר המרכזי, לא מול דלת
    if (prefs.softCorner) {
      var rugC = CATALOG.C1, done = false;
      var corners = [[0, 0], [room.L, 0], [0, room.W], [room.L, room.W]].filter(function (p) {
        return cw === 'N' ? p[1] === 0 : cw === 'S' ? p[1] === room.W : cw === 'W' ? p[0] === room.L : p[0] === 0;
      });
      corners.some(function (p) {
        [0, 90].some(function (rot) {
          var sw = rot ? rugC.d : rugC.w, sd = rot ? rugC.w : rugC.d, m = 0.1;
          var x = p[0] === 0 ? m + sw / 2 : room.L - m - sw / 2, y = p[1] === 0 ? m + sd / 2 : room.W - m - sd / 2;
          var r = { id: 'rug', code: 'C1', x: round2(x), y: round2(y), rot: rot };
          var fp = footprint(r), all = items.map(footprint);
          if (all.some(function (f) { return fpGap(f, fp) < 0.6; })) return false;
          if (fixedBlocks.some(function (b) { return overlapArea(inflate(fp, 0.3), b) > 0; })) return false;
          items.push(r);
          [[-0.5, -0.3], [0.5, -0.3], [0, 0.35]].forEach(function (o, i) {
            items.push({ id: 'pf' + i, code: 'C2', x: round2(x + (rot ? o[1] : o[0])), y: round2(y + (rot ? o[0] : o[1])), rot: 0, group: 'rug' });
          });
          done = true; return true;
        });
        return done;
      });
      if (!done) notes.push('אין מקום לפינה רכה בלי לחסום מעבר');
    }

    // 5. עגלת כלים (רק לפי בקשה): ליד קצה שולחן הנגרים
    if (prefs.cart) {
      var bench = items.filter(function (i) { return i.id === 'bench'; })[0];
      if (bench) {
        var along = cw === 'S' || cw === 'N', cc = CATALOG.A1, half = CATALOG[bench.code].w / 2 + RULES.viseClear + cc.w / 2;
        var cp2 = along ? { x: bench.x + half, y: bench.y } : { x: bench.x, y: bench.y + half };
        var wpos = onWall(room, cw, along ? cp2.x : cp2.y, cc.d);
        items.push({ id: 'cart', code: 'A1', x: round2(wpos.x), y: round2(wpos.y), rot: wpos.rot, wall: cw });
      }
    }
    items.forEach(function (it) { it.x = round2(it.x); it.y = round2(it.y); });
    return { centralWall: cw, items: items, notes: notes };
  }

  /* ---------- בדיקת חוקים ---------- */
  function validate(room, items) {
    var out = [];
    function add(level, rule, msg, ids) { out.push({ level: level, rule: rule, msg: msg, ids: ids || [] }); }
    var floor = items.filter(function (i) { return CATALOG[i.code] && CATALOG[i.code].type !== 'panel'; });
    // R1 בתוך החדר
    items.forEach(function (it) {
      var b = bbox(footprint(it));
      if (b.x0 < -0.01 || b.y0 < -0.01 || b.x1 > room.L + 0.01 || b.y1 > room.W + 0.01) add('error', 'bounds', CATALOG[it.code].name + ' יוצא מגבולות החדר', [it.id]);
    });
    // R2 חפיפות (רהיטים שמונחים זה על זה), חוץ משטיח
    for (var i = 0; i < floor.length; i++) for (var j = i + 1; j < floor.length; j++) {
      var a = floor[i], b = floor[j];
      if (a.code === 'C1' || b.code === 'C1') continue;
      var ta = CATALOG[a.code].type, tb = CATALOG[b.code].type;
      if ((ta === 'chair' && (tb === 'round' || tb === 'square' || tb === 'bench')) || (tb === 'chair' && (ta === 'round' || ta === 'square' || ta === 'bench'))) {
        // כיסא נכנס קצת מתחת לשולחן: מותר עד 12 ס"מ
        var fa = footprint(a), fb = footprint(b), ch = ta === 'chair' ? fa : fb, tb2 = ta === 'chair' ? fb : fa;
        var deep = tb2.circle ? (tb2.r - Math.hypot((ch.x0 + ch.x1) / 2 - tb2.x, (ch.y0 + ch.y1) / 2 - tb2.y)) : overlapArea(ch, tb2) / 0.35;
        if (deep > 0.12) add('error', 'overlap', 'כיסא נכנס עמוק מדי לתוך ' + CATALOG[ta === 'chair' ? b.code : a.code].name, [a.id, b.id]);
        continue;
      }
      if (fpOverlap(footprint(a), footprint(b))) add('error', 'overlap', CATALOG[a.code].name + ' חופף ל' + CATALOG[b.code].name, [a.id, b.id]);
    }
    // R3 דלתות פנויות
    (room.openings || []).filter(function (o) { return o.type === 'door'; }).forEach(function (o) {
      var z = doorZone(room, o);
      floor.forEach(function (it) { if (it.code !== 'C1' && overlapArea(bbox(footprint(it)), z) > 0.005) add('error', 'door', CATALOG[it.code].name + ' חוסם את הכניסה מהדלת (נדרש ' + Math.max(RULES.doorClear, o.width).toFixed(2) + ' מ׳ פנויים)', [it.id]); });
    });
    // R3b מכשולים
    (room.openings || []).forEach(function (o) {
      var r = obstacleRect(room, o); if (!r) return;
      floor.forEach(function (it) { if (overlapArea(bbox(footprint(it)), r) > 0.005) add('error', 'obstacle', CATALOG[it.code].name + ' מתנגש ב' + (o.label || 'מכשול'), [it.id]); });
    });
    // R4 מעבר בין שולחנות (קבוצות) ובין שולחן הנגרים לשולחנות
    var groups = {};
    floor.forEach(function (it) {
      var g = it.group || it.id, b = bbox(footprint(it));
      if (it.id === 'bench') g = 'bench';
      if (!groups[g]) groups[g] = { ids: [], b: b }; else groups[g].b = { x0: Math.min(groups[g].b.x0, b.x0), y0: Math.min(groups[g].b.y0, b.y0), x1: Math.max(groups[g].b.x1, b.x1), y1: Math.max(groups[g].b.y1, b.y1) };
      groups[g].ids.push(it.id);
    });
    var gk = Object.keys(groups).filter(function (k) { return k === 'bench' || /^rt|^st/.test(k); });
    for (var p = 0; p < gk.length; p++) for (var q = p + 1; q < gk.length; q++) {
      var gap = rectGap(groups[gk[p]].b, groups[gk[q]].b);
      var need = gk[p] === 'bench' || gk[q] === 'bench' ? RULES.aisle : RULES.tableGap;
      if (gap < need - 0.02) add('warn', 'aisle', 'מעבר של ' + gap.toFixed(2) + ' מ׳ בלבד בין ' + label(gk[p]) + ' ל' + label(gk[q]) + ' (נדרש ' + need.toFixed(1) + ')', groups[gk[p]].ids.concat(groups[gk[q]].ids));
    }
    function label(g) { return g === 'bench' ? 'אזור שולחן הנגרים' : 'השולחן ' + (+g.replace(/\D/g, '') + 1); }
    // R5 פריט גבוה מול חלון
    floor.forEach(function (it) {
      var c = CATALOG[it.code]; if (!it.wall || c.h < 1.0) return;
      var fp = footprint(it), a0 = it.wall === 'S' || it.wall === 'N' ? fp.x0 : fp.y0, a1 = it.wall === 'S' || it.wall === 'N' ? fp.x1 : fp.y1;
      wallSpans(room, it.wall).forEach(function (s) { if (s[2].type === 'window' && (s[2].sill || 0) < c.h && Math.min(a1, s[1]) - Math.max(a0, s[0]) > 0.05) add('warn', 'window', c.name + ' מסתיר חלון', [it.id]); });
    });
    // R6 הקיר המרכזי: לוח תלייה מעל שולחן הנגרים, גבהים
    var panel = items.filter(function (i) { return CATALOG[i.code].type === 'panel'; })[0];
    var bench = items.filter(function (i) { return CATALOG[i.code].type === 'bench'; })[0];
    if (!panel) add('error', 'spec', 'חסר לוח תלייה בקיר המרכזי (תקן מעוף)');
    if (!bench) add('error', 'spec', 'חסר שולחן נגרים (תקן מעוף)');
    if (panel) {
      var pc = CATALOG[panel.code], top = (panel.z || RULES.panelBottom) + pc.h;
      if (top < RULES.adultRow + 0.2) add('warn', 'panel', 'הלוח נמוך מדי: אין שורה עליונה לכלים של מבוגר מעל ' + RULES.adultRow + ' מ׳', ['panel']);
      if (room.H && top > room.H - 0.25) add('warn', 'panel', 'אין מקום ללוגו "מרחב המייקרים" מעל הלוח (תקרה ' + room.H + ' מ׳)', ['panel']);
      var pa = panel.wall === 'S' || panel.wall === 'N' ? panel.x : panel.y;
      wallSpans(room, panel.wall).forEach(function (s) {
        var o = s[2], z0 = panel.z || RULES.panelBottom, z1 = z0 + pc.h, oz0 = o.sill || 0, oz1 = oz0 + (o.height || 2.1);
        if (Math.min(pa + pc.w / 2, s[1]) - Math.max(pa - pc.w / 2, s[0]) > 0.02 && Math.min(z1, oz1) - Math.max(z0, oz0) > 0.02) add('error', 'panel', 'לוח התלייה עולה על ' + (o.label || o.type), ['panel']);
      });
      if (bench && (bench.wall !== panel.wall || Math.abs((bench.wall === 'S' || bench.wall === 'N' ? bench.x : bench.y) - pa) > 0.3)) add('warn', 'spec', 'שולחן הנגרים צריך לעמוד מתחת ללוח התלייה', ['bench', 'panel']);
    }
    // R7 מלחציים בשני הקצוות
    if (bench) {
      var bb = bbox(footprint(bench)), along = bench.rot % 180 === 0;
      var ends = along ? [{ x0: bb.x0 - RULES.viseClear, y0: bb.y0, x1: bb.x0, y1: bb.y1 }, { x0: bb.x1, y0: bb.y0, x1: bb.x1 + RULES.viseClear, y1: bb.y1 }]
                       : [{ x0: bb.x0, y0: bb.y0 - RULES.viseClear, x1: bb.x1, y1: bb.y0 }, { x0: bb.x0, y0: bb.y1, x1: bb.x1, y1: bb.y1 + RULES.viseClear }];
      ends.forEach(function (e) {
        var hit = e.x0 < -0.01 || e.y0 < -0.01 || e.x1 > room.L + 0.01 || e.y1 > room.W + 0.01 ||
          floor.some(function (it) { return it.id !== 'bench' && it.group !== 'bench' && it.code !== 'C1' && overlapArea(bbox(footprint(it)), e) > 0.002; });
        if (hit) add('warn', 'vise', 'אין ' + (RULES.viseClear * 100) + ' ס״מ פנויים בקצה שולחן הנגרים למלחציים', ['bench']);
      });
    }
    // R8 פריטי חובה
    if (!items.some(function (i) { return CATALOG[i.code].type === 'shelf'; })) add('warn', 'spec', 'חסרה ספריית חומרים (כוורת)');
    if (!items.some(function (i) { return CATALOG[i.code].type === 'round' || CATALOG[i.code].type === 'square'; })) add('warn', 'spec', 'חסרים שולחנות ישיבה');
    // R9 קירות נקיים 20–50%
    var wallTotal = 2 * (room.L + room.W), covered = 0;
    items.forEach(function (it) { if (it.wall && CATALOG[it.code].h >= 0.9) covered += CATALOG[it.code].w; });
    (room.openings || []).forEach(function (o) { covered += o.width; });
    var free = 1 - covered / wallTotal;
    if (free < RULES.freeWallMin) add('info', 'walls', 'רק ' + Math.round(free * 100) + '% מהקירות נקיים (מומלץ 20–50%)');
    return out;
  }

  /* ---------- רשימת כמויות ---------- */
  function bom(items) {
    var m = {};
    items.forEach(function (it) { var c = CATALOG[it.code]; if (!c) return; m[it.code] = m[it.code] || { code: it.code, name: c.name, qty: 0, comfort: !!c.comfort, optional: !!c.optional }; m[it.code].qty++; });
    var order = Object.keys(CATALOG);
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return order.indexOf(a.code) - order.indexOf(b.code); });
  }

  /* ---------- פרומפט להדמיה: ה-AI מלביש בלבד ---------- */
  function renderPrompt(room, items, style) {
    var b = bom(items).filter(function (r) { return !r.comfort; }).map(function (r) { return r.qty + '× ' + r.name; }).join(', ');
    return [
      'Photorealistic interior render of a school maker room for young children (kindergarten to grade 3).',
      'STRICT: keep the exact camera, room geometry, furniture positions, sizes and proportions from the reference 3D image. Do not add, remove, move or resize furniture. Only apply materials, lighting and styling.',
      'Room ' + room.L.toFixed(2) + ' × ' + room.W.toFixed(2) + ' m, ceiling ' + (room.H || 2.8).toFixed(2) + ' m. Furniture (true size): ' + b + '.',
      'Materials: light birch plywood 18mm surfaces with clear lacquer, planed pine frames, locking caster wheels on all tables.',
      'Central wall: birch pegboard with slots, painted wall behind it in muted teal; tools hung symmetrically: 2 cordless drills in the top row (adult only), 6 safety glasses and 6 ear muffs in the middle row, small hammers, screwdrivers and files in the bottom row near the workbench; vises on both ends of the workbench.',
      'Above the pegboard: the Maof logo with the Hebrew text "מרחב המייקרים"; another logo on the workbench front apron.',
      'Materials library shelf with removable drawers in muted red, pink, teal, yellow and blue.',
      'Comfort layer: warm white walls, one accent mural wall with maker motifs (gears, robots, hammers) in the muted logo palette, floating birch shelves for student projects, Hebrew zone signs ("אזור עבודה", "ספריית חומרים", "תכנון ויצירה"), a soft corner with a rug and poufs. No plants or flowers. Natural daylight.',
      style ? 'Extra style notes: ' + style : ''
    ].filter(Boolean).join('\n');
  }

  /* ---------- חדר לדוגמה: חדר 1 (5.60 × 6.56) ---------- */
  function sampleRoom() {
    return {
      name: 'חדר 1', L: 5.6, W: 6.56, H: 2.8, centralWall: 'N',
      openings: [
        { id: 'o1', wall: 'W', type: 'door', offset: 1.0, width: 0.93, sill: 0, height: 2.1, label: 'דלת כניסה' },
        { id: 'o2', wall: 'W', type: 'obstacle', offset: 2.3, width: 1.2, sill: 0, height: 2.4, depth: 0.6, label: 'ארון קיר' },
        { id: 'o3', wall: 'E', type: 'window', offset: 0.7, width: 1.5, sill: 0.9, height: 1.3, label: 'חלון' },
        { id: 'o4', wall: 'E', type: 'window', offset: 2.55, width: 1.5, sill: 0.9, height: 1.3, label: 'חלון' },
        { id: 'o5', wall: 'E', type: 'window', offset: 4.4, width: 1.5, sill: 0.9, height: 1.3, label: 'חלון' },
        { id: 'o6', wall: 'S', type: 'obstacle', offset: 1.3, width: 3.0, sill: 0.9, height: 1.2, depth: 0, label: 'לוח מחיק' },
        { id: 'o7', wall: 'N', type: 'obstacle', offset: 4.3, width: 0.9, sill: 2.15, height: 0.35, depth: 0, label: 'מזגן' }
      ]
    };
  }

  return {
    CATALOG: CATALOG, RULES: RULES, WALLS: WALLS, WALL_NAMES: WALL_NAMES,
    autoLayout: autoLayout, validate: validate, bom: bom, renderPrompt: renderPrompt, sampleRoom: sampleRoom,
    footprint: footprint, bbox: bbox, freeSegments: freeSegments, pickCentralWall: pickCentralWall, doorZone: doorZone,
    obstacleRect: obstacleRect, wallLen: wallLen, uid: uid
  };
});
