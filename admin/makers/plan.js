/* תוכנית קומה (SVG) במטרים, עם גרירה, סיבוב ומידות. צפון למעלה. */
const E = window.MakerEngine;
const C = E.CATALOG;
const M = 0.7; // שוליים למידות
const COLORS = { bench: '#d9b98a', heavy: '#cda06a', beechbench: '#ecd9bd', square: '#e8d2ad', round: '#e8d2ad', chair: '#c9a46c', shelf: '#b98d57', panel: '#0f766e', cart: '#b91c1c', cabinet: '#c8a06a', bins: '#5eada3', printer: '#94a3b8', rug: '#fde68a', pouf: '#f9a8d4', shadow: '#f1e4cc', cubby: '#e3c99c', locker: '#d4b384', lighttable: '#fef9c3', legotable: '#86efac', magnet: '#d9a89a', sign: '#a16207', gearwall: '#5e9e9c', blueprints: '#1f4e79', cliprail: '#d9b98a', inventors: '#c9a46c' };
const fmt = v => (Math.round(v * 100) / 100).toFixed(2);

function sy(room, y) { return room.W - y; }

function openingRect(room, o, t) {
  // מלבן דק על הקיר לציור הפתח
  t = t || 0.12;
  if (o.wall === 'S') return [o.offset, sy(room, 0) - t / 2, o.width, t];
  if (o.wall === 'N') return [o.offset, sy(room, room.W) - t / 2, o.width, t];
  if (o.wall === 'W') return [-t / 2, sy(room, o.offset + o.width), t, o.width];
  return [room.L - t / 2, sy(room, o.offset + o.width), t, o.width];
}

// שם קצר למודל שהורד, אם הוא נכנס ברוחב הפריט
function shortName(c, len) { const n = c.type === 'model' ? c.name.split(/[,(]/)[0].trim() : ''; return n.length * 0.075 < len + 0.1 ? n : ''; }
function itemShape(room, it) {
  const c = C[it.code], col = COLORS[c.type] || '#ccc';
  const w = it.w || c.w, d = it.d || c.d;
  let inner;
  if (c.type === 'round') inner = `<circle cx="0" cy="0" r="${w / 2}" fill="${col}" stroke="#7c5a2e" stroke-width="0.015"/>`;
  else if (c.type === 'pouf') inner = `<circle cx="0" cy="0" r="${w / 2}" fill="${col}" stroke="#9d174d" stroke-width="0.01"/>`;
  else if (c.wallMount) { // תלוי על הקיר: פס דק בצד הפנימי של הקיר
    const t = 0.06;
    inner = `<rect x="${-w / 2}" y="${d / 2 - t}" width="${w}" height="${t}" fill="${col}" stroke="#7c2d12" stroke-width="0.008" stroke-dasharray="0.03 0.02"/>`;
  } else if (c.ceiling) { // מנורת תקרה: קו מתאר מקווקו מעל הרהיטים
    inner = `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="${Math.min(w, d) / 2}" fill="#fef08a" fill-opacity="0.7" stroke="#a16207" stroke-width="0.012" stroke-dasharray="0.05 0.03"/>`;
  } else {
    inner = `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="0.02" fill="${col}" stroke="#7c5a2e" stroke-width="0.015" ${c.type === 'rug' ? 'fill-opacity="0.6" stroke-dasharray="0.05 0.04"' : ''}/>`;
    if (c.type === 'shade') inner = `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${d / 2}" fill="#ee8d79" fill-opacity="0.25" stroke="#c2503a" stroke-width="0.02" stroke-dasharray="0.08 0.05"/>`; // סוכך: רואים דרכו את הפופים
    if (c.type === 'chair') inner += `<rect x="${-w / 2}" y="${d / 2 - 0.06}" width="${w}" height="0.06" fill="#7c5a2e"/>`; // משענת מאחור
    if (c.type === 'heavy') [-1, 1].forEach(s => { inner += `<rect x="${s * (w / 2 + 0.03) - 0.03}" y="-0.25" width="0.06" height="0.5" fill="#8a5a2b"/>`; for (let i = -4; i <= 4; i++) inner += `<circle cx="${i * 0.2}" cy="${s * d * 0.36}" r="0.015" fill="#7c5a2e"/>`; }); // מלחציים בקצוות וחורי הידוק
    if (c.type === 'beechbench') { // משטח 184×50 בתוך המידה הכוללת, מלחציים קדמיים בקצה אחד וצדיים בקצה השני
      inner = `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" fill="transparent"/><rect x="${-w / 2 + 0.16}" y="${-d / 2 + 0.15}" width="${w - 0.16}" height="${d - 0.15}" rx="0.02" fill="${col}" stroke="#7c5a2e" stroke-width="0.015"/><rect x="${w / 2 - 0.36}" y="${-d / 2 + 0.08}" width="0.36" height="0.07" fill="#8a5a2b"/><rect x="${-w / 2 + 0.09}" y="${-d / 2 + 0.15}" width="0.07" height="0.36" fill="#8a5a2b"/>`;
      for (let i = 0; i < 9; i++) [0.23, 0.55].forEach(q => { inner += `<circle cx="${-w / 2 + 0.28 + i * 0.19}" cy="${-d / 2 + q}" r="0.012" fill="#7c5a2e"/>`; });
    }
    if (c.type === 'cabinet') inner += `<line x1="0" y1="${-d / 2}" x2="0" y2="${d / 2}" stroke="#7c5a2e" stroke-width="0.012"/>`;
    if (c.type === 'printer') inner += `<rect x="-0.22" y="-0.22" width="0.44" height="0.44" fill="#334155" rx="0.03"/>`;
    if (c.type === 'locker') for (let i = 1; i < 3; i++) inner += `<line x1="${-w / 2 + w * i / 3}" y1="${-d / 2}" x2="${-w / 2 + w * i / 3}" y2="${d / 2}" stroke="#7c5a2e" stroke-width="0.01"/>`;
    if (c.type === 'shadow') inner += `<line x1="${-w / 2 + 0.04}" y1="0" x2="${w / 2 - 0.04}" y2="0" stroke="#fff" stroke-width="0.03"/>`;
    if (c.type === 'legotable') for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) if (j) inner += `<circle cx="${i * w / 6}" cy="${j * d / 3}" r="0.02" fill="#15803d"/>`;
    if (c.type === 'lighttable') inner += `<rect x="${-w / 2 + 0.05}" y="${-d / 2 + 0.05}" width="${w - 0.1}" height="${d - 0.1}" fill="#fff" stroke="#facc15" stroke-width="0.01"/>`;
    if (c.type === 'shelf') for (let i = 1; i < 4; i++) inner += `<line x1="${-w / 2 + w * i / 4}" y1="${-d / 2}" x2="${-w / 2 + w * i / 4}" y2="${d / 2}" stroke="#7c5a2e" stroke-width="0.01"/>`;
  }
  // ב-SVG ציר y הפוך: rot 0 = פונה צפונה (+y בתוכנית) = למעלה במסך
  const rot = it.rot || 0; // rot 0 = פונה צפונה = למעלה במסך; SVG מסובב עם כיוון השעון
  const up = c.type !== 'round' && c.type !== 'rug' && Math.abs(Math.sin(rot * Math.PI / 180)) > 0.7 && w > 1; // רהיט ארוך שעומד לאורך: הטקסט לאורכו
  const lbl = c.ceiling || c.type === 'model' && Math.max(w, d) < 0.4 || c.type === 'chair' || c.type === 'pouf' || c.type === 'panel' || c.wallMount ? '' : `<text x="0" y="0.04" font-size="0.14" text-anchor="middle" fill="#3b2a12" transform="rotate(${(up ? -90 : 0) - rot})" style="pointer-events:none">${E.labelText(it) || shortName(c, Math.max(w, d)) || it.code}</text>`;
  return `<g transform="translate(${it.x},${sy(room, it.y)}) rotate(${rot})">${inner}${lbl}</g>`;
}

function dimLine(x1, y1, x2, y2, text, off) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), nx = -dy / len * off, ny = dx / len * off;
  const ax = x1 + nx, ay = y1 + ny, bx = x2 + nx, by = y2 + ny, mx = (ax + bx) / 2, my = (ay + by) / 2;
  const ang = Math.atan2(dy, dx) * 180 / Math.PI, a2 = ang > 90 || ang < -90 ? ang + 180 : ang;
  return `<g class="dim" stroke="#64748b" stroke-width="0.008" fill="#334155">
    <line x1="${x1}" y1="${y1}" x2="${ax}" y2="${ay}" stroke-dasharray="0.02 0.02"/><line x1="${x2}" y1="${y2}" x2="${bx}" y2="${by}" stroke-dasharray="0.02 0.02"/>
    <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/>
    <circle cx="${ax}" cy="${ay}" r="0.02"/><circle cx="${bx}" cy="${by}" r="0.02"/>
    <text x="${mx}" y="${my}" dy="-0.04" font-size="0.13" text-anchor="middle" stroke="none" transform="rotate(${a2} ${mx} ${my})">${text}</text></g>`;
}

/* מציג את התוכנית. opts: { selected, issues, editable, onSelect(id), onMove(id,x,y), onEnd() , printMode } */
export function drawPlan(host, room, items, opts) {
  opts = opts || {};
  const bad = new Set();
  (opts.issues || []).forEach(i => { if (i.level === 'error' || i.level === 'warn') i.ids.forEach(id => bad.add(id)); });
  const vbW = room.L + 2 * M, vbH = room.W + 2 * M;
  let s = `<svg class="plan" viewBox="${-M} ${-M} ${vbW} ${vbH}" xmlns="http://www.w3.org/2000/svg" font-family="Heebo,Arial">`;
  // אריחי רצפה (עוזר לבדוק מול התמונות)
  const tile = room.tile || 0;
  s += `<rect x="0" y="0" width="${room.L}" height="${room.W}" fill="#f8fafc"/>`;
  if (tile > 0.15) {
    s += '<g stroke="#e2e8f0" stroke-width="0.006">';
    for (let x = tile; x < room.L; x += tile) s += `<line x1="${x}" y1="0" x2="${x}" y2="${room.W}"/>`;
    for (let y = tile; y < room.W; y += tile) s += `<line x1="0" y1="${sy(room, y)}" x2="${room.L}" y2="${sy(room, y)}"/>`;
    s += '</g>';
  }
  // אזורי חובה: מול דלתות
  E.clearZones(room).forEach(z => {
    if (z.pass) return;
    s += `<rect x="${z.x0}" y="${sy(room, z.y1)}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" fill="#fee2e2" fill-opacity="0.5" stroke="#fca5a5" stroke-width="0.008" stroke-dasharray="0.04 0.03"/>`;
  });
  const cross = E.clearZones(room).filter(z => z.pass); // המעבר שחוצה את החלל: רצועה אחת חלקה
  if (cross.length) { const hz = (room.openings || []).some(o => E.isPass(o) && (o.wall === 'W' || o.wall === 'E')), c = cross.slice().sort((a, b) => hz ? a.x0 - b.x0 : a.y0 - b.y0), m = z => hz ? (z.x0 + z.x1) / 2 : (z.y0 + z.y1) / 2, D = hz ? room.L : room.W, p = (t, v) => hz ? `${t},${sy(room, v)}` : `${v},${sy(room, t)}`, lo = z => hz ? z.y0 : z.x0, hi = z => hz ? z.y1 : z.x1, e = c[c.length - 1], a = c[0];
    const ext = f => { const k = c.length > 1 ? (f(e) - f(a)) / (m(e) - m(a)) : 0; return [f(a) - k * m(a), f(e) + k * (D - m(e))]; }, l = ext(lo), h = ext(hi);
    s += `<polygon points="${p(0, l[0])} ${p(D, l[1])} ${p(D, h[1])} ${p(0, h[0])}" fill="#dcfce7" fill-opacity="0.8"/><text x="${hz ? room.L / 2 : (l[0] + h[0] + l[1] + h[1]) / 4}" y="${hz ? sy(room, (l[0] + h[0] + l[1] + h[1]) / 4) : room.W / 2}" font-size="0.14" text-anchor="middle" fill="#3f6212">מעבר פנוי</text>`; }
  (room.openings || []).forEach(o => { const r = E.obstacleRect(room, o); if (r) s += `<rect x="${r.x0}" y="${sy(room, r.y1)}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}" fill="#cbd5e1" stroke="#94a3b8" stroke-width="0.01"/><text x="${(r.x0 + r.x1) / 2}" y="${sy(room, (r.y0 + r.y1) / 2)}" font-size="0.11" text-anchor="middle" fill="#475569">${o.label || ''}</text>`; });
  // קירות
  const cw = opts.centralWall;
  const segOf = w => ({ S: [0, room.W, room.L, room.W], N: [0, 0, room.L, 0], W: [0, 0, 0, room.W], E: [room.L, 0, room.L, room.W] }[w]);
  if (!E.isCorner(room)) s += `<rect x="0" y="0" width="${room.L}" height="${room.W}" fill="none" stroke="#0f1f2e" stroke-width="0.1"/>`;
  else E.WALLS.forEach(w => { // צד פתוח: קו מקווקו דק, בלי קיר
    const q = segOf(w), op = E.isOpen(room, w), mx = (q[0] + q[2]) / 2, my = (q[1] + q[3]) / 2, v = w === 'W' || w === 'E', d = 0.13;
    s += `<line x1="${q[0]}" y1="${q[1]}" x2="${q[2]}" y2="${q[3]}" ${op ? 'stroke="#94a3b8" stroke-width="0.025" stroke-dasharray="0.1 0.08"' : 'stroke="#0f1f2e" stroke-width="0.1" stroke-linecap="square"'}/>`;
    const gp = op ? E.openGaps(room, w).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0] : null;
    if (gp && gp[1] - gp[0] > 0.6) { const c = (gp[0] + gp[1]) / 2, mx = v ? q[0] : c, my = v ? room.W - c : q[1], tx = mx + (w === 'E' ? d : w === 'W' ? -d : 0), ty = my + (w === 'S' ? d + 0.04 : w === 'N' ? -d + 0.05 : 0); s += `<text x="${tx}" y="${ty}" font-size="0.12" text-anchor="middle" fill="#64748b"${v ? ` transform="rotate(-90 ${tx} ${ty})"` : ''}>פתוח לגן</text>`; }
  });
  if (cw) {
    const seg = segOf(cw);
    s += `<line x1="${seg[0]}" y1="${seg[1]}" x2="${seg[2]}" y2="${seg[3]}" stroke="#5eada3" stroke-width="0.1"/>`;
  }
  // פתחים
  // חלון עליון (מעל גובה דלת) מצויר ראשון ודק, כדי שלא יסתיר דלת שמתחתיו
  const high = o => o.type === 'window' && (o.sill || 0) >= 2;
  (room.openings || []).slice().sort((a, b) => high(b) - high(a)).forEach(o => {
    const r = openingRect(room, o, high(o) ? 0.05 : undefined);
    const col = o.type === 'door' ? '#fff' : o.type === 'window' ? '#bae6fd' : o.type === 'low' ? '#d6cfc2' : o.type === 'wall' ? '#0f1f2e' : (o.sill || 0) > 1.0 || !o.depth ? '#e2e8f0' : '#94a3b8';
    s += `<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" fill="${col}" stroke="#0f1f2e" stroke-width="0.012"/>`;
    if (E.isPass(o)) { const v = o.wall === 'W' || o.wall === 'E', x = v ? (o.wall === 'E' ? room.L : 0) : o.offset + o.width / 2, y = v ? sy(room, o.offset + o.width / 2) : o.wall === 'N' ? 0 : room.W, tx = x + (o.wall === 'E' ? 0.13 : o.wall === 'W' ? -0.13 : 0), ty = y + (o.wall === 'S' ? 0.17 : o.wall === 'N' ? -0.08 : 0); s += `<text x="${tx}" y="${ty}" font-size="0.12" text-anchor="middle" fill="#64748b"${v ? ` transform="rotate(-90 ${tx} ${ty})"` : ''}>פתוח לגן</text>`; }
    else if (o.type === 'door') {
      // קשת פתיחה
      const p = { S: [o.offset, sy(room, 0), 1, -1], N: [o.offset, sy(room, room.W), 1, 1], W: [0, sy(room, o.offset), 1, -1], E: [room.L, sy(room, o.offset), -1, -1] }[o.wall];
      const w = o.width;
      if (o.wall === 'S' || o.wall === 'N') s += `<path d="M ${p[0]} ${p[1]} l 0 ${p[3] * w} A ${w} ${w} 0 0 ${o.wall === 'S' ? 1 : 0} ${p[0] + w} ${p[1]}" fill="none" stroke="#94a3b8" stroke-width="0.01"/>`;
      else s += `<path d="M ${p[0]} ${p[1]} l ${p[2] * w} 0 A ${w} ${w} 0 0 ${o.wall === 'W' ? 0 : 1} ${p[0]} ${p[1] - w}" fill="none" stroke="#94a3b8" stroke-width="0.01"/>`;
    }
  });
  // מידות חדר
  s += dimLine(0, room.W, room.L, room.W, fmt(room.L) + ' מ׳', 0.35);
  s += dimLine(0, room.W, 0, 0, fmt(room.W) + ' מ׳', -0.35);
  // פריטים
  const sheltered = items.some(i => C[i.code] && C[i.code].type === 'shade');
  items.filter(it => C[it.code]).sort((a, b) => ((C[a.code].type === 'rug' ? -2 : C[a.code].type === 'shade' ? -1 : 0) + (C[a.code].wallMount || C[a.code].ceiling ? 1 : 0)) - ((C[b.code].type === 'rug' ? -2 : C[b.code].type === 'shade' ? -1 : 0) + (C[b.code].wallMount || C[b.code].ceiling ? 1 : 0))).forEach(it => {
    s += `<g class="it${it.id === opts.selected ? ' sel' : ''}${bad.has(it.id) ? ' bad' : ''}" data-id="${it.id}">${sheltered && C[it.code].type === 'rug' ? itemShape(room, it).replace('פינת ישיבה', 'פינת צל') : itemShape(room, it).replace(/>SH1</, '><')}</g>`;
  });
  // מעברים צרים: קו מקווקו עם המרחק, בין שני האזורים
  (opts.tight || []).filter(t => t.gap < 0.75).forEach(t => {
    const x1 = t.from.x, y1 = sy(room, t.from.y), x2 = t.to.x, y2 = sy(room, t.to.y), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, col = t.gap < 0.6 ? '#dc2626' : '#d97706';
    s += `<g style="pointer-events:none"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="0.035" stroke-dasharray="0.07 0.05"/><rect x="${mx - 0.24}" y="${my - 0.1}" width="0.48" height="0.2" rx="0.1" fill="${col}"/><text x="${mx}" y="${my + 0.045}" font-size="0.13" font-weight="700" text-anchor="middle" fill="#fff">${Math.round(t.gap * 100)} ס״מ</text></g>`;
  });
  // מרחקים לפריט הנבחר
  const sel = items.find(i => i.id === opts.selected);
  if (sel && !opts.printMode) {
    const b = E.bbox(E.footprint(sel));
    s += `<g opacity="0.9">` +
      dimLine(0, sy(room, (b.y0 + b.y1) / 2), b.x0, sy(room, (b.y0 + b.y1) / 2), fmt(b.x0), 0) +
      dimLine(b.x1, sy(room, (b.y0 + b.y1) / 2), room.L, sy(room, (b.y0 + b.y1) / 2), fmt(room.L - b.x1), 0) +
      dimLine((b.x0 + b.x1) / 2, sy(room, b.y0), (b.x0 + b.x1) / 2, sy(room, 0), fmt(b.y0), 0) +
      dimLine((b.x0 + b.x1) / 2, sy(room, room.W), (b.x0 + b.x1) / 2, sy(room, b.y1), fmt(room.W - b.y1), 0) + '</g>';
  }
  // שושנת רוחות
  s += `<text x="${room.L + 0.35}" y="${-0.3}" font-size="0.16" text-anchor="middle" fill="#64748b">N ↑</text>`;
  s += '</svg>';
  host.innerHTML = s;
  if (!opts.editable) return;

  const svg = host.querySelector('svg');
  const toRoom = ev => {
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: room.W - p.y };
  };
  let drag = null;
  svg.addEventListener('pointerdown', ev => {
    const g = ev.target.closest('.it');
    if (!g) { opts.onSelect && opts.onSelect(null); return; }
    const id = g.getAttribute('data-id'), it = items.find(i => i.id === id), p = toRoom(ev);
    svg.querySelectorAll('.it.sel').forEach(n => n.classList.remove('sel')); g.classList.add('sel');
    // גרירת שולחן מזיזה גם את הכיסאות שלו
    const grp = E.attachedGroup(items, it);
    drag = { id, moved: false, p0: p, orig: grp.map(i => ({ i, x: i.x, y: i.y, g: svg.querySelector('.it[data-id="' + i.id + '"] > g') })) };
    svg.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  svg.addEventListener('pointermove', ev => {
    if (!drag) return;
    const p = toRoom(ev), snap = v => Math.round(v * 20) / 20; // 5 ס"מ
    const dx = snap(p.x - drag.p0.x), dy = snap(p.y - drag.p0.y);
    if (dx || dy) drag.moved = true;
    drag.orig.forEach(o => {
      o.i.x = Math.round((o.x + dx) * 100) / 100; o.i.y = Math.round((o.y + dy) * 100) / 100;
      if (o.g) o.g.setAttribute('transform', `translate(${o.i.x},${sy(room, o.i.y)}) rotate(${o.i.rot || 0})`);
    });
  });
  const end = () => { if (drag) { const d = drag; drag = null; if (d.moved) opts.onEnd && opts.onEnd(d.id); else opts.onSelect && opts.onSelect(d.id); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
}

/* מחזיר את ה-SVG כמחרוזת (לדוח) */
export function planSvg(room, items, centralWall) {
  const d = document.createElement('div');
  drawPlan(d, room, items, { centralWall, printMode: true });
  return d.innerHTML;
}
