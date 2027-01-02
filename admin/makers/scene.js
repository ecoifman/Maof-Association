/* סצנת תלת-ממד בקנה מידה 1:1 (מטרים). התוכנית: x→X, y→-Z, גובה→Y. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const E = window.MakerEngine, C = E.CATALOG;
const BIRCH = 0xe9d3b0, PINE = 0xd6b17a, WALL = 0xf6f1e9, TEAL = 0x8fbfb8;
const EXT = 2.6; // כמה מהגן מצויר מעבר לצד פתוח
let peg = E.PEG_GROUPS; // קבוצות הכלים על הלוח: בגן לפי הערכה הבטיחותית (E.pegGroups)
let theme = E.themeOf(null); // הפלטה שנבחרה (אייל 24.12): צבעי השטיח, הפופים וציור הקיר
const hexN = s => parseInt(s.slice(1), 16);
const LOGO_COLS = [0xd9645a, 0xe59bb6, 0x5eada3, 0xe8c55a, 0x5b8fc9]; // צבעי הלוגו, מעומעמים
// קופסאות הכוורת במראה החם (B2, 24.12): טרקוטה, חרדל, מרווה, קרם ופלסטיק שקוף
const BIN_COLS = [0xc9774f, 0xd89f1d, 0x9fae84, 0xf1e4cc, 0xdfe7ea];

/* סיבי עץ: מרקם בהיר עם סיבים עדינים, נכפל בצבע העץ (בירץ׳/אורן) */
let woodMap = null;
function woodTex() {
  if (woodMap) return woodMap;
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, n, n);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 140; i++) {
    const y0 = rnd() * n, a = 0.025 + rnd() * 0.07, amp = 2 + rnd() * 6, f = 1 + rnd() * 3, ph = rnd() * 6;
    x.strokeStyle = `rgba(${110 + rnd() * 40 | 0},${80 + rnd() * 30 | 0},${50 + rnd() * 20 | 0},${a})`; x.lineWidth = 0.6 + rnd() * 2.2; x.beginPath();
    for (let u = 0; u <= n; u += 8) { const v = y0 + Math.sin(u / n * Math.PI * 2 * f + ph) * amp; u ? x.lineTo(u, v) : x.moveTo(u, v); }
    x.stroke();
  }
  const im = x.getImageData(0, 0, n, n), d = im.data; for (let i = 0; i < d.length; i += 4) { const k = (rnd() - 0.5) * 10; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  x.putImageData(im, 0, 0);
  woodMap = new THREE.CanvasTexture(c); woodMap.colorSpace = THREE.SRGBColorSpace; woodMap.anisotropy = 8; woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  return woodMap;
}
/* חומרים מצולמים (Poly Haven, CC0, ראו assets/tex/LICENSE.md): עץ, פרקט, צמר ובד. נטענים לפני הציור הראשון; קובץ שלא נטען חוזר למרקם המצויר */
const TEX_M = { wood: 1, planks: 1.7, wool: 0.45, linen: 0.3 }; // כמה מטרים מכסה כל תמונה במציאות
const photoTex = {};
await Promise.all(Object.keys(TEX_M).map(k => new Promise(res => {
  const img = new Image(); img.onerror = () => res(); setTimeout(res, 8000);
  img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; photoTex[k] = t; res(); };
  img.src = 'assets/tex/' + k + '.jpg' + new URL(import.meta.url).search;
})));
/* קנה מידה אמיתי למרקם: UV במטרים, סיבי העץ לאורך הצד הארוך של כל לוח, והיסט שונה לכל חלק כדי שלא יחזרו על עצמם */
let uvSeed = 1;
function realUV(geo, faces, m) {
  const uv = geo.attributes.uv; uvSeed = (uvSeed * 16807) % 2147483647; const du = uvSeed % 97 / 97, dv = uvSeed % 89 / 89;
  let i = 0; faces.forEach(([a, b, n]) => { for (let k = 0; k < n; k++, i++) { const u = uv.getX(i) * a / m, v = uv.getY(i) * b / m; if (b > a) uv.setXY(i, v + du, u + dv); else uv.setXY(i, u + du, v + dv); } });
  return geo;
}
const texOf = (color, opts) => { const k = opts && opts.tex || (WOODS.has(color) && !(opts && (opts.map || opts.emissive)) ? 'wood' : null); return k && photoTex[k] ? k : null; };
const WOODS = new Set([0xe9d3b0, 0xd6b17a]);
const mats = {};
function mat(color, opts) {
  const k = color + JSON.stringify(opts || {});
  if (!mats[k]) {
    const wood = WOODS.has(color) && !(opts && (opts.map || opts.emissive)), tk = texOf(color, opts), { tex, ...rest } = opts || {};
    mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: wood ? 0.62 : 0.75, metalness: 0 }, tk ? { map: photoTex[tk] } : wood ? { map: woodTex() } : {}, rest));
  }
  return mats[k];
}
function box(w, h, d, color, x, y, z, opts) {
  const geo = new THREE.BoxGeometry(w, h, d), tk = texOf(color, opts); if (tk) realUV(geo, [[d, h, 8], [w, d, 8], [w, h, 8]], TEX_M[tk]);
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.position.set(x || 0, (y || 0) + h / 2, z || 0); m.castShadow = true; m.receiveShadow = true; return m;
}
function cyl(r, h, color, x, y, z, seg, opts) {
  const n = seg || 40, geo = new THREE.CylinderGeometry(r, r, h, n), tk = texOf(color, opts); if (tk) realUV(geo, [[2 * Math.PI * r, h, 2 * (n + 1)], [2 * r, 2 * r, 2 * (2 * n + 1)]], TEX_M[tk]);
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.position.set(x || 0, (y || 0) + h / 2, z || 0); m.castShadow = true; m.receiveShadow = true; return m;
}
function wheels(g, pts) { pts.forEach(p => g.add(cyl(0.035, 0.05, 0x333333, p[0], 0, p[1], 12))); }

/* מודלים שהורדו (models/, נוצרים בסקיל render-models): כל קובץ נטען פעם אחת, ורק כשפריט כזה נמצא בחדר */
const glbs = new Map();
function loadModel(file) {
  if (!glbs.has(file)) {
    const e = { g: null, p: null }; glbs.set(file, e);
    e.p = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync(file + new URL(import.meta.url).search)).then(r => {
      r.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; [].concat(o.material).forEach(m => { if (m.map) m.map.anisotropy = 8; }); } }); e.g = r.scene;
    }).catch(err => { glbs.delete(file); console.warn('model', file, err); }); // כישלון לא נשמר, כדי שהכניסה הבאה תנסה שוב
  }
  return glbs.get(file);
}

let logoTex = null;
function getLogoTex() {
  if (!logoTex) { logoTex = new THREE.TextureLoader().load('assets/maof-logo.png', redrawAll); logoTex.colorSpace = THREE.SRGBColorSpace; }
  return logoTex;
}
const live = new Set(); // סצנות פתוחות: מצוירות מחדש כשתמונה של שלט מסיימת להיטען
const redrawAll = () => live.forEach(f => f());
const cncCache = {};
function cncTex(src) {
  if (!cncCache[src]) { cncCache[src] = new THREE.TextureLoader().load(src, redrawAll); cncCache[src].colorSpace = THREE.SRGBColorSpace; }
  return cncCache[src];
}
function textTex(text, w, h, color, bg) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.fillStyle = color || '#0f1f2e'; x.font = `700 ${Math.round(h * 0.6)}px Heebo, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* אותיות עץ (אייל 24.12: "מאותיות עץ על הקיר, בגדלים שונים ופונטים שונים"). הגופנים מ-Google Fonts ונטענים לפני הציור הראשון;
   אם לא נטענו, מצוירים בגופן הרגיל */
const LETTER_FONTS = [...new Set(Object.values(C).map(c => c.font).filter(Boolean))];
await Promise.race([Promise.all(LETTER_FONTS.map(f => document.fonts.load(`700 80px "${f}"`, 'אבגם').catch(() => {}))), new Promise(r => setTimeout(r, 4000))]);
const letterCache = {};
function woodLetters(text, by, font, w, h) {
  const lines = Array.isArray(text) ? text : splitLines(String(text), w / h), k = JSON.stringify([lines, by, font, w, h]);
  if (letterCache[k]) return letterCache[k];
  const px = 1400 / Math.max(w, h * 2), c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(h * px);
  const layer = (col, tex) => { // כל השורות בצבע אחד, ואם יש, עם סיבי עץ
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d'), byH = by ? c.height * 0.17 : 0, lh = (c.height - byH) / lines.length;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillStyle = col;
    const put = (t, y, maxH, f) => { let s = maxH; x.font = `700 ${s}px "${f}", Heebo, Arial`; s *= Math.min(1, c.width * 0.94 / x.measureText(t).width); x.font = `700 ${s}px "${f}", Heebo, Arial`; x.fillText(t, c.width / 2, y); };
    lines.forEach((t, i) => put(t, lh * (i + 0.5), lh * 0.88, font)); if (by) put(by, c.height - byH * 0.55, byH * 0.85, 'Heebo');
    if (tex && photoTex.wood) { const im = photoTex.wood.image, n = Math.round(px * 0.6); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.28; for (let i = 0; i < c.width; i += n) for (let j = 0; j < c.height; j += n) x.drawImage(im, i, j, n, n); }
    return o;
  };
  const g = c.getContext('2d'), side = layer('#4a2c17'), th = Math.max(2, Math.round(px * 0.012));
  g.save(); g.filter = `blur(${th}px)`; g.globalAlpha = 0.35; g.drawImage(side, -th, th * 2); g.restore();
  for (let k = th; k > 0; k--) g.drawImage(side, -k * 0.6, k * 0.8);
  g.drawImage(layer('#8d5a33', true), 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (letterCache[k] = t);
}
function splitLines(t, ratio) { // משפט ארוך נשבר לשתי שורות מאוזנות
  const ws = t.trim().split(/\s+/); if (ws.length < 3 || t.length < ratio * 2.2) return [t];
  let best = null; for (let i = 1; i < ws.length; i++) { const a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '), d = Math.abs(a.length - b.length); if (!best || d < best.d) best = { d, l: [a, b] }; } return best.l;
}
/* איורי המצאות (24.12): ציורי קו שציירנו בעצמנו, בלי תמונות של אחרים. (cx, cy) = מרכז, s = גודל בפיקסלים */
function drawInvention(x, kind, cx, cy, s, col) {
  const L = (...p) => { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0] * s, q[1] * s)); x.stroke(); };
  const E2 = (a, b, r1, r2, t0 = 0, t1 = Math.PI * 2) => { x.beginPath(); x.ellipse(a * s, b * s, r1 * s, r2 * s, 0, t0, t1); x.stroke(); };
  x.save(); x.translate(cx, cy); x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1.5, s * 0.014); x.lineCap = x.lineJoin = 'round';
  if (kind === 'bulb') {
    x.beginPath(); x.moveTo(-0.11 * s, 0.2 * s); x.bezierCurveTo(-0.13 * s, 0.05 * s, -0.31 * s, 0, -0.3 * s, -0.19 * s); x.arc(0, -0.19 * s, 0.3 * s, Math.PI, 0); x.bezierCurveTo(0.31 * s, 0, 0.13 * s, 0.05 * s, 0.11 * s, 0.2 * s); x.stroke();
    for (let i = 0; i < 4; i++) L([-0.12, 0.21 + i * 0.05], [0.12, 0.235 + i * 0.05]); L([-0.12, 0.2], [-0.12, 0.38], [-0.05, 0.44], [0.05, 0.44], [0.12, 0.38], [0.12, 0.2]);
    L([-0.05, 0.2], [-0.05, 0.02], [-0.13, -0.16]); L([0.05, 0.2], [0.05, 0.02], [0.13, -0.16]);
    x.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; x[i ? 'lineTo' : 'moveTo']((-0.13 + 0.26 * t) * s, (-0.16 - 0.12 * Math.sin(t * Math.PI) - 0.03 * Math.sin(t * Math.PI * 9)) * s); } x.stroke();
  } else if (kind === 'flask') {
    L([-0.08, -0.42], [-0.08, -0.12], [-0.33, 0.33], [-0.28, 0.42], [0.28, 0.42], [0.33, 0.33], [0.08, -0.12], [0.08, -0.42]); E2(0, -0.42, 0.11, 0.03);
    x.save(); x.globalAlpha = 0.28; x.beginPath(); x.moveTo(-0.22 * s, 0.13 * s); x.lineTo(0.22 * s, 0.13 * s); x.lineTo(0.33 * s, 0.33 * s); x.lineTo(0.28 * s, 0.42 * s); x.lineTo(-0.28 * s, 0.42 * s); x.lineTo(-0.33 * s, 0.33 * s); x.fill(); x.restore();
    L([-0.22, 0.13], [0.22, 0.13]); [[-0.1, 0.26, 0.04], [0.08, 0.31, 0.055], [0.02, 0.19, 0.025], [-0.02, 0.02, 0.03], [0.03, -0.1, 0.02]].forEach(b => E2(b[0], b[1], b[2], b[2]));
    [-0.6, -0.2, 0.2, 0.6].forEach(a => L([0.36 * Math.sin(a) + 0, -0.5 - 0.02 * Math.cos(a)], [0.46 * Math.sin(a), -0.5 - 0.1 * Math.cos(a)]));
  } else if (kind === 'screw') {
    L([0, -0.46], [0, 0.36]); E2(0, 0.38, 0.34, 0.07); L([-0.34, 0.38], [0, 0.12], [0.34, 0.38]); L([-0.1, 0.44], [0, 0.12], [0.1, 0.44]);
    const R = t => 0.44 - 0.2 * t, pt = t => { const a = t * Math.PI * 3.4; return [Math.cos(a) * R(t), 0.02 - 0.42 * t + Math.sin(a) * R(t) * 0.24]; };
    x.beginPath(); for (let i = 0; i <= 90; i++) { const p = pt(i / 90); x[i ? 'lineTo' : 'moveTo'](p[0] * s, p[1] * s); } x.stroke();
    x.save(); x.lineWidth *= 0.6; for (let i = 0; i <= 26; i++) { const t = i / 26, p = pt(t); L([0, 0.02 - 0.42 * t], p); } x.restore();
  } else if (kind === 'flyer') {
    [-0.2, 0.1].forEach(y => { L([-0.48, y + 0.02], [-0.3, y - 0.01], [0.3, y - 0.01], [0.48, y + 0.02], [0.48, y + 0.045], [0.3, y + 0.015], [-0.3, y + 0.015], [-0.48, y + 0.045], [-0.48, y + 0.02]); });
    [-0.42, -0.27, -0.11, 0.11, 0.27, 0.42].forEach(a => L([a, -0.19], [a, 0.1])); x.save(); x.lineWidth *= 0.5; [[-0.42, -0.27], [-0.27, -0.11], [0.11, 0.27], [0.27, 0.42]].forEach(q => { L([q[0], -0.19], [q[1], 0.1]); L([q[1], -0.19], [q[0], 0.1]); }); x.restore();
    [-0.2, 0.2].forEach(a => { x.save(); x.translate(a * s, -0.04 * s); x.rotate(0.6); E2(0, -0.085, 0.022, 0.085); E2(0, 0.085, 0.022, 0.085); x.restore(); E2(a, -0.04, 0.012, 0.012); });
    L([-0.09, 0.11], [-0.13, 0.3], [0.13, 0.3], [0.09, 0.11]); L([-0.2, 0.3], [0.2, 0.3]); L([-0.16, -0.36], [0.16, -0.36], [0.16, -0.32], [-0.16, -0.32], [-0.16, -0.36]); L([-0.07, -0.32], [-0.05, -0.2]); L([0.07, -0.32], [0.05, -0.2]);
  }
  x.restore();
}
const inspTex = {};
function inspCanvas(key, w, h, paint) { // ציור פעם אחת לכל תמונה
  if (inspTex[key]) return inspTex[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (inspTex[key] = t);
}
const fitText = (x, t, cx, cy, px, maxW, col) => { x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.font = `700 ${px}px Heebo, Arial`; const m = x.measureText(t).width; if (m > maxW) x.font = `700 ${px * maxW / m}px Heebo, Arial`; x.fillText(t, cx, cy); };
const inventorTex = kind => inspCanvas((theme.neutral ? 'invm:' : 'inv:') + kind, 360, 468, (x, W, H) => { x.fillStyle = (theme.neutral ? { screw: '#eceae5', bulb: '#c9c8c4', flask: '#dcdad5', flyer: '#b5b5b2' } : { screw: '#f0ddb8', bulb: '#edc77a', flask: '#c9d6b8', flyer: '#e9c0a6' })[kind] || (theme.neutral ? '#eceae5' : '#f0ddb8'); x.fillRect(0, 0, W, H); drawInvention(x, kind, W / 2, H / 2, W * 0.86, theme.neutral ? '#232527' : '#3f2d1d'); });
const mirrorTex = () => inspCanvas('mirror', 256, 256, (x, W, H) => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#dfe8ea'); g.addColorStop(0.45, '#b9c8cc'); g.addColorStop(0.5, '#f7fbfc'); g.addColorStop(0.62, '#c3d1d4'); g.addColorStop(1, '#a9babf'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
const blueprintTex = p => inspCanvas((theme.neutral ? 'bpm:' : 'bp:') + p[0], 480, 640, (x, W, H) => {
  x.fillStyle = theme.neutral ? '#2b2e31' : '#1f4e79'; x.fillRect(0, 0, W, H); x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 1; for (let i = 0; i <= W; i += 24) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); } for (let i = 0; i <= H; i += 24) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i); x.stroke(); }
  x.strokeStyle = '#e8f1f8'; x.lineWidth = 3; x.strokeRect(18, 18, W - 36, H - 36); drawInvention(x, p[0], W / 2, 255, 400, '#f2f7fb');
  x.lineWidth = 2; x.beginPath(); x.moveTo(60, 478); x.lineTo(W - 60, 478); x.moveTo(60, 468); x.lineTo(60, 488); x.moveTo(W - 60, 468); x.lineTo(W - 60, 488); x.stroke();
  fitText(x, p[1], W / 2, 535, 46, W - 80, '#ffffff'); fitText(x, p[2], W / 2, 588, 30, W - 80, '#cfe0ee');
});
const SKETCHES = ['robot', 'house', 'rocket', 'car', 'boat', 'bulb'];
const sketchTex = i => inspCanvas('sk:' + i, 210, 297, (x, W, H) => {
  x.fillStyle = '#fdfcf7'; x.fillRect(0, 0, W, H); const col = ['#c46a55', '#4d6c9c', '#5e9e9c', '#c56b8e', '#b98a2f', '#5b4632'][i % 6], k = SKETCHES[i % 6]; x.strokeStyle = col; x.lineWidth = 5; x.lineJoin = x.lineCap = 'round';
  const R = (a, b, c, d) => x.strokeRect(a, b, c, d), C2 = (a, b, r) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); }, P = (...q) => { x.beginPath(); q.forEach((v, j) => x[j ? 'lineTo' : 'moveTo'](v[0], v[1])); x.stroke(); };
  if (k === 'robot') { R(65, 60, 80, 60); C2(88, 88, 8); C2(122, 88, 8); R(55, 130, 100, 80); P([105, 60], [105, 38]); C2(105, 32, 6); P([55, 150], [28, 185]); P([155, 150], [182, 185]); P([80, 210], [80, 250]); P([130, 210], [130, 250]); }
  else if (k === 'house') { R(50, 130, 110, 100); P([40, 134], [105, 65], [170, 134]); R(90, 175, 32, 55); C2(105, 118, 11); }
  else if (k === 'rocket') { P([105, 40], [140, 100], [140, 200], [70, 200], [70, 100], [105, 40]); C2(105, 120, 16); P([70, 160], [42, 215], [70, 200]); P([140, 160], [168, 215], [140, 200]); P([90, 205], [105, 250], [120, 205]); }
  else if (k === 'car') { P([25, 175], [25, 140], [65, 135], [85, 100], [140, 100], [160, 135], [187, 140], [187, 175], [25, 175]); C2(65, 180, 19); C2(148, 180, 19); }
  else if (k === 'boat') { P([30, 170], [180, 170], [155, 215], [55, 215], [30, 170]); P([105, 170], [105, 60], [165, 150], [105, 150]); }
  else drawInvention(x, 'bulb', W / 2, H / 2 - 10, 190, col);
  x.strokeStyle = 'rgba(90,80,70,.5)'; x.lineWidth = 3; P([35, 268], [150, 268]); P([35, 282], [110, 282]);
});
/* גלגל שיניים: N שיניים, מודול m, עובי t, עם חור מרכזי וידית */
function gearGeo(N, m, t) {
  const r = N * m / 2, ro = r + m * 0.9, ri = r - m * 1.1, s = new THREE.Shape(), a = Math.PI * 2 / N;
  for (let i = 0; i < N; i++) [[ri, -0.36], [r, -0.25], [ro, -0.12], [ro, 0.12], [r, 0.25], [ri, 0.36]].forEach((q, j) => { const f = (i + q[1]) * a, X = Math.cos(f) * q[0], Y = Math.sin(f) * q[0]; if (i || j) s.lineTo(X, Y); else s.moveTo(X, Y); });
  s.closePath();
  if (N >= 18) { const n = N > 26 ? 6 : 5, rh = r * 0.17; for (let i = 0; i < n; i++) { const f = i / n * Math.PI * 2, p = new THREE.Path(); p.absarc(Math.cos(f) * r * 0.56, Math.sin(f) * r * 0.56, rh, 0, Math.PI * 2, true); s.holes.push(p); } }
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 10 });
}
function woodGrain(x, W, H, px) { // סיבי עץ מצולמים על לוח שמצויר בקנבס (px פיקסלים למטר)
  if (!photoTex.wood) return; const im = photoTex.wood.image; x.save(); x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < W; i += px) for (let j = 0; j < H; j += px) x.drawImage(im, i, j, px, px); x.restore();
}
/* part = 'text': רק שמות הקבוצות, על רקע שקוף. הם לוחית נפרדת, כדי שאפשר יהיה להסתיר אותם מהמודל ולהדביק אותם מדויקים על ההדמיה */
function pegTex(w, h, kind, part) {
  // לוח בירץ' מסודר בקבוצות (shadow board): כל סוג כלי במקום אחד, בתוך מסגרת חרוטה עם שם (אייל 13.12)
  const px = 400, c = document.createElement('canvas'); c.width = Math.round(px * w); c.height = Math.round(px * h);
  const x = c.getContext('2d'), W = c.width, H = c.height, P = v => v * px, text = part === 'text';
  if (!text) { x.fillStyle = '#ecd8b6'; x.fillRect(0, 0, W, H); woodGrain(x, W, H, px); }
  x.fillStyle = '#c9ad80';
  if (!text) for (let i = 0.075; i < w; i += 0.075) for (let j = 0.1; j < h; j += 0.1) x.fillRect(P(i) - 6, P(j) - 1.2, 12, 2.4);
  const k = h / 1.2, bands = { top: [0.03 * k, 0.32 * k], mid: [0.37 * k, 0.72 * k], low: [0.77 * k, 1.17 * k] };
  const groups = (peg && peg[kind === 'side' ? 'side' : 'main']) || [];
  const R = (cx, cy, tw, th, col) => { x.fillStyle = col; x.fillRect(P(cx - tw / 2), P(cy - th / 2), P(tw), P(th)); };
  const draw = {
    drills: (cx, cy) => { R(cx, cy - 0.04, 0.17, 0.07, '#1f2937'); R(cx + 0.065, cy - 0.04, 0.03, 0.05, '#374151'); R(cx - 0.02, cy + 0.04, 0.045, 0.12, '#f59e0b'); R(cx - 0.02, cy + 0.11, 0.07, 0.03, '#1f2937'); },
    glasses: (cx, cy) => { x.strokeStyle = '#2563eb'; x.lineWidth = P(0.008); x.fillStyle = 'rgba(147,197,253,.55)'; [-1, 1].forEach(s2 => { x.beginPath(); x.ellipse(P(cx + s2 * 0.03), P(cy), P(0.026), P(0.02), 0, 0, Math.PI * 2); x.fill(); x.stroke(); }); x.beginPath(); x.moveTo(P(cx - 0.006), P(cy - 0.005)); x.lineTo(P(cx + 0.006), P(cy - 0.005)); x.stroke(); },
    earmuffs: (cx, cy) => { x.strokeStyle = '#b91c1c'; x.lineWidth = P(0.012); x.beginPath(); x.arc(P(cx), P(cy), P(0.045), Math.PI * 1.05, Math.PI * 1.95); x.stroke(); x.fillStyle = '#dc2626'; [-1, 1].forEach(s2 => { x.beginPath(); x.ellipse(P(cx + s2 * 0.045), P(cy + 0.01), P(0.018), P(0.03), 0, 0, Math.PI * 2); x.fill(); }); },
    screwdrivers: (cx, cy, i) => { R(cx, cy + 0.05, 0.007, 0.1, '#9ca3af'); R(cx, cy - 0.03, 0.026, 0.08, ['#c46a55', '#d8b062', '#5e9e9c', '#4d6c9c', '#c56b8e', '#c46a55'][i % 6]); },
    hammers: (cx, cy) => { R(cx, cy + 0.03, 0.022, 0.2, '#a16207'); R(cx, cy - 0.075, 0.1, 0.035, '#374151'); },
    files: (cx, cy) => { R(cx, cy - 0.06, 0.022, 0.07, '#78350f'); R(cx, cy + 0.05, 0.014, 0.15, '#6b7280'); },
    clamps: (cx, cy) => { x.strokeStyle = '#ea580c'; x.lineWidth = P(0.014); x.beginPath(); x.moveTo(P(cx + 0.03), P(cy - 0.07)); x.lineTo(P(cx - 0.03), P(cy - 0.07)); x.lineTo(P(cx - 0.03), P(cy + 0.07)); x.lineTo(P(cx + 0.03), P(cy + 0.07)); x.stroke(); R(cx + 0.02, cy, 0.008, 0.12, '#6b7280'); },
    saws: (cx, cy, i) => { if (i % 3 === 2) { x.strokeStyle = '#334155'; x.lineWidth = P(0.01); x.strokeRect(P(cx - 0.05), P(cy - 0.08), P(0.1), P(0.16)); R(cx, cy + 0.07, 0.03, 0.06, '#2563eb'); return; }
      x.fillStyle = '#cbd5e1'; x.beginPath(); x.moveTo(P(cx - 0.035), P(cy - 0.05)); x.lineTo(P(cx + 0.03), P(cy - 0.05)); x.lineTo(P(cx + 0.012), P(cy + 0.14)); x.lineTo(P(cx - 0.035), P(cy + 0.14)); x.closePath(); x.fill(); R(cx, cy - 0.1, 0.07, 0.06, '#b45309'); },
    measure: (cx, cy, i) => { if (i % 2) { R(cx, cy, 0.012, 0.2, '#facc15'); R(cx + 0.03, cy - 0.094, 0.07, 0.012, '#facc15'); } else { x.fillStyle = '#facc15'; x.beginPath(); x.arc(P(cx), P(cy), P(0.035), 0, 7); x.fill(); x.fillStyle = '#1f2937'; x.beginPath(); x.arc(P(cx), P(cy), P(0.014), 0, 7); x.fill(); } },
    scissors: (cx, cy, i) => { x.strokeStyle = ['#c46a55', '#5e9e9c', '#4d6c9c', '#d8b062'][i % 4]; x.lineWidth = P(0.008); [-1, 1].forEach(s2 => { x.beginPath(); x.arc(P(cx + s2 * 0.014), P(cy - 0.045), P(0.014), 0, 7); x.stroke(); }); R(cx - 0.005, cy + 0.03, 0.006, 0.1, '#9ca3af'); R(cx + 0.005, cy + 0.03, 0.006, 0.1, '#9ca3af'); },
    // ערכת הגן: כלים קטנים, מספריים בקצה מעוגל, מקדחת יד בלי חשמל
    kidhammer: (cx, cy) => { R(cx, cy + 0.025, 0.02, 0.15, '#c08a4a'); R(cx, cy - 0.055, 0.075, 0.03, '#4b5563'); },
    stubby: (cx, cy, i) => { R(cx, cy + 0.04, 0.008, 0.05, '#9ca3af'); R(cx, cy - 0.015, 0.034, 0.065, ['#c46a55', '#d8b062', '#5e9e9c', '#4d6c9c'][i % 4]); },
    kidscissors: (cx, cy, i) => { x.strokeStyle = ['#c46a55', '#5e9e9c', '#4d6c9c', '#d8b062'][i % 4]; x.lineWidth = P(0.009); [-1, 1].forEach(s2 => { x.beginPath(); x.arc(P(cx + s2 * 0.015), P(cy - 0.03), P(0.014), 0, 7); x.stroke(); }); x.strokeStyle = '#aab2bd'; x.lineWidth = P(0.011); x.lineCap = 'round'; [-1, 1].forEach(s2 => { x.beginPath(); x.moveTo(P(cx + s2 * 0.004), P(cy - 0.012)); x.lineTo(P(cx - s2 * 0.004), P(cy + 0.05)); x.stroke(); }); x.lineCap = 'butt'; },
    coping: (cx, cy) => { x.strokeStyle = '#334155'; x.lineWidth = P(0.01); x.beginPath(); x.moveTo(P(cx - 0.05), P(cy + 0.03)); x.lineTo(P(cx - 0.05), P(cy - 0.08)); x.lineTo(P(cx + 0.05), P(cy - 0.08)); x.lineTo(P(cx + 0.05), P(cy + 0.03)); x.stroke(); R(cx, cy + 0.03, 0.1, 0.004, '#94a3b8'); R(cx + 0.05, cy + 0.075, 0.028, 0.08, '#c08a4a'); },
    handdrill: (cx, cy) => { R(cx, cy - 0.085, 0.03, 0.05, '#c08a4a'); R(cx, cy, 0.012, 0.13, '#6b7280'); x.strokeStyle = '#dc2626'; x.lineWidth = P(0.01); x.beginPath(); x.arc(P(cx), P(cy - 0.015), P(0.032), 0, 7); x.stroke(); R(cx + 0.045, cy - 0.015, 0.03, 0.01, '#6b7280'); R(cx + 0.06, cy - 0.015, 0.014, 0.035, '#c08a4a'); R(cx, cy + 0.06, 0.02, 0.025, '#374151'); R(cx, cy + 0.09, 0.006, 0.04, '#9ca3af'); },
    tape: (cx, cy) => { R(cx, cy, 0.07, 0.065, '#facc15'); x.fillStyle = '#1f2937'; x.beginPath(); x.arc(P(cx), P(cy), P(0.02), 0, 7); x.fill(); R(cx + 0.045, cy + 0.028, 0.03, 0.008, '#e5e7eb'); },
    sand: (cx, cy, i) => { R(cx, cy, 0.08, 0.11, ['#b98a5e', '#8b5e3c'][i % 2]); R(cx, cy - 0.045, 0.08, 0.02, '#f1e4cf'); },
    pliers: (cx, cy) => { x.strokeStyle = '#dc2626'; x.lineWidth = P(0.014); x.beginPath(); x.moveTo(P(cx), P(cy - 0.04)); x.lineTo(P(cx - 0.025), P(cy + 0.08)); x.moveTo(P(cx), P(cy - 0.04)); x.lineTo(P(cx + 0.025), P(cy + 0.08)); x.stroke(); R(cx, cy - 0.07, 0.016, 0.06, '#4b5563'); }
  };
  Object.keys(bands).forEach(band => {
    const gs = groups.filter(g => g.band === band); if (!gs.length) return;
    const [y0, y1] = bands[band], margin = 0.04, gap = 0.05, tot = gs.reduce((a, g) => a + Math.max(g.n, 2), 0);
    let gx = margin; const avail = w - 2 * margin - gap * (gs.length - 1);
    gs.forEach(g => {
      const gw = avail * Math.max(g.n, 2) / tot;
      if (!text) { x.strokeStyle = '#a9875a'; x.lineWidth = 3; x.beginPath(); if (x.roundRect) x.roundRect(P(gx), P(y0), P(gw), P(y1 - y0), 10); else x.rect(P(gx), P(y0), P(gw), P(y1 - y0)); x.stroke(); }
      if (text) { x.fillStyle = '#7c5a2e'; x.font = `bold ${Math.round(P(0.045 * Math.max(k, 0.8)))}px Rubik, Arial, sans-serif`; x.textAlign = 'center'; x.direction = 'rtl'; x.fillText(g.he, P(gx + gw / 2), P(y0 + 0.05 * k), P(gw - 0.02)); gx += gw + gap; return; }
      const cy = (y0 + 0.075 * k + y1) / 2, step = gw / g.n;
      // צל קטן מתחת לכל כלי, כדי שהלוח ייראה מלא בכלים אמיתיים ולא מצויר; כלים צפופים מוקטנים
      const sc = Math.min(1, step / 0.1);
      x.save(); x.shadowColor = 'rgba(40,25,10,.45)'; x.shadowBlur = P(0.012); x.shadowOffsetX = P(0.006); x.shadowOffsetY = P(0.01);
      for (let i = 0; i < g.n; i++) { const tx = gx + step * (i + 0.5); x.save(); x.translate(P(tx), P(cy)); x.scale(sc, sc); x.translate(-P(tx), -P(cy)); (draw[g.key] || (() => {}))(tx, cy, i); x.restore(); }
      x.restore();
      gx += gw + gap;
    });
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function engraveTex(w, h) {
  // חריטה על דלת: גלגל שיניים ומסגרת דקה
  const px = 300, c = document.createElement('canvas'); c.width = Math.round(px * w); c.height = Math.round(px * h);
  const x = c.getContext('2d'), W = c.width, H = c.height;
  x.fillStyle = '#ecd8b6'; x.fillRect(0, 0, W, H); woodGrain(x, W, H, px);
  x.strokeStyle = '#a9875a'; x.lineWidth = 3; x.strokeRect(W * 0.1, H * 0.06, W * 0.8, H * 0.88);
  const cx = W / 2, cy = H * 0.3, r = Math.min(W, H) * 0.18;
  x.beginPath();
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, rr = i % 2 ? r : r * 1.22; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  x.closePath(); x.stroke(); x.beginPath(); x.arc(cx, cy, r * 0.45, 0, Math.PI * 2); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function floorTex(tile, L, W, base) {
  // אריח עם גוון משתנה קל ופוגה דקה, כדי שהרצפה לא תיראה כמו משטח פלסטיק אחיד
  const px = 256, c = document.createElement('canvas'); c.width = px; c.height = px;
  const x = c.getContext('2d'); x.fillStyle = base || '#d9d6cf'; x.fillRect(0, 0, px, px);
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + rnd() * 0.04})`; const r = 1 + rnd() * 3; x.fillRect(rnd() * px, rnd() * px, r, r); }
  const g = x.createLinearGradient(0, 0, px, px); g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.04)'); x.fillStyle = g; x.fillRect(0, 0, px, px);
  x.strokeStyle = 'rgba(70,60,50,0.28)'; x.lineWidth = 3; x.strokeRect(0, 0, px, px);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(L / tile, W / tile); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* טרצו: 4×4 מרצפות שונות זו מזו, עם שברי אבן, כדי שלא יראו חזרה */
function terrazzoTex(tile, L, W, base) {
  const n = 4, px = 256, S = n * px, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '120,95,60' : '255,255,255'},${rnd() * 0.07})`; x.fillRect(i * px, j * px, px, px); }
  const cols = ['#a98d6b', '#8c7a66', '#c9b797', '#f3eee2', '#b9ab98', '#7d736a'];
  for (let i = 0; i < 5200; i++) { const r = 1.2 + Math.pow(rnd(), 3) * 9, a = rnd() * 6.3, X = rnd() * S, Y = rnd() * S; x.fillStyle = cols[Math.floor(rnd() * cols.length)]; x.globalAlpha = 0.35 + rnd() * 0.4; x.beginPath(); for (let k = 0; k < 5; k++) { const q = a + k * 1.257, d = r * (0.6 + rnd() * 0.5); x[k ? 'lineTo' : 'moveTo'](X + Math.cos(q) * d, Y + Math.sin(q) * d); } x.closePath(); x.fill(); }
  x.globalAlpha = 1; x.strokeStyle = 'rgba(95,82,66,0.55)'; x.lineWidth = 3; for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * px, 0); x.lineTo(i * px, S); x.moveTo(0, i * px); x.lineTo(S, i * px); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(L / tile / n, W / tile / n); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* --- רהיטים, בקואורדינטות מקומיות: w לאורך X, d לאורך Z, חזית לכיוון +Z --- */
const isSign = it => { const c = C[it.code]; return !!(c && c.type === 'cnc' && ['T', 'Z', 'L', 'Q'].indexOf(c.group) >= 0); };
function buildItem(it, room) {
  const c = C[it.code], g = new THREE.Group(), w = it.w || c.w, d = it.d || c.d, h = it.h || c.h;
  if (c.type === 'model') { // מודל שהורד ממאגר (models/). עד שהקובץ מגיע מוצג נפח שקוף במידה הנכונה
    const m = glbs.get(c.glb), st = c.stand || 0, y0 = it.z != null ? it.z : c.wallMount ? c.z || 1.2 : c.ceiling ? (room && room.H || 2.8) - h : 0;
    if (st) { // עמדה מבירץ׳ למכונה שולחנית
      [-1, 1].forEach(i => [-1, 1].forEach(j => g.add(box(0.06, st - 0.03, 0.06, PINE, i * (w / 2 - 0.03), y0, j * (d / 2 - 0.03)))));
      g.add(box(w, 0.03, d, BIRCH, 0, y0 + st - 0.03, 0)); g.add(box(w - 0.06, 0.02, d - 0.06, BIRCH, 0, y0 + 0.15, 0));
    }
    if (c.hang) [-1, 1].forEach(i => g.add(box(0.006, c.hang, 0.006, 0x333333, i * w * 0.4, y0 + h - c.hang, 0))); // כבלים לתקרה
    if (m && m.g) { const o = m.g.clone(); o.position.y = y0 + st; g.add(o); }
    else g.add(box(w, h - st - (c.hang || 0), d, 0xcbd5e1, 0, y0 + st, 0, { transparent: true, opacity: 0.35 }));
  } else if (c.type === 'bench') {
    g.add(box(w, 0.018, d, BIRCH, 0, h - 0.018, 0));
    g.add(box(w, 0.12, 0.018, BIRCH, 0, h - 0.138, d / 2 - 0.009)); g.add(box(w, 0.12, 0.018, BIRCH, 0, h - 0.138, -d / 2 + 0.009));
    g.add(box(0.018, 0.12, d, BIRCH, w / 2 - 0.009, h - 0.138, 0)); g.add(box(0.018, 0.12, d, BIRCH, -w / 2 + 0.009, h - 0.138, 0));
    const nl = Math.max(2, Math.ceil(w / 1.25)), legs = Array.from({ length: nl + 1 }, (_, i) => -1 + 2 * i / nl); // רגל כל 1.2 מ׳ לכל היותר, גם בשולחן ברוחב הקיר
    legs.forEach(i => [-1, 1].forEach(j => g.add(box(0.07, h - 0.138 - 0.06, 0.07, PINE, i * (w / 2 - 0.06), 0.06, j * (d / 2 - 0.06)))));
    g.add(box(w - 0.15, 0.045, 0.045, PINE, 0, 0.18, 0));
    wheels(g, [[-w / 2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, -d / 2 + 0.06], [-w / 2 + 0.06, d / 2 - 0.06], [w / 2 - 0.06, d / 2 - 0.06]]);
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: getLogoTex(), transparent: true }));
    lg.position.set(0, h - 0.078, d / 2 + 0.002); lg.userData.print = true; g.add(lg);
    // מלחציים בשני הקצוות
    [-1, 1].forEach(s => g.add(box(0.1, 0.08, 0.14, 0x475569, s * (w / 2 - 0.08), h, d / 2 - 0.08)));
  } else if (c.type === 'heavy') { // שולחן נגרים כבד (אייל 24.12): משטח עבה מעץ מלא, רגליים 12×12, קושרות ומלחצי עץ בקצוות
    const T = 0.08, L = 0.12, lx = w / 2 - 0.2, lz = d / 2 - 0.13, under = h - T;
    g.add(box(w, T, d, BIRCH, 0, under, 0));
    [-1, 1].forEach(s => [-1, 1].forEach(q => g.add(box(L, under, L, PINE, s * lx, 0, q * lz))));
    [-1, 1].forEach(s => { g.add(box(L * 0.7, 0.1, 2 * lz - L, PINE, s * lx, 0.1, 0)); g.add(box(L * 0.7, 0.08, 2 * lz - L, PINE, s * lx, under - 0.08, 0)); g.add(box(2 * lx - L, 0.1, 0.06, PINE, 0, 0.1, s * lz)); });
    g.add(box(2 * lx - L, 0.02, 2 * lz - 0.06, BIRCH, 0, 0.2, 0)); // מדף תחתון
    for (let i = -4; i <= 4; i++) [-1, 1].forEach(q => g.add(cyl(0.01, 0.002, 0x4a3620, i * 0.2, h, q * d * 0.36, 12)));
    [-1, 1].forEach(s => { // מלחציים: לסת עץ, בורג פלדה וידית
      g.add(box(0.06, 0.13, 0.5, PINE, s * (w / 2 + 0.03), h - 0.13, 0));
      const scr = cyl(0.014, 0.1, 0x6b7280, 0, 0, 0, 16); scr.rotation.z = Math.PI / 2; scr.position.set(s * (w / 2 + 0.1), h - 0.07, 0); g.add(scr);
      g.add(box(0.022, 0.2, 0.022, BIRCH, s * (w / 2 + 0.14), h - 0.17, 0));
    });
  } else if (c.type === 'beechbench') { // שולחן נגרים מעץ בוק (R1), לפי תמונות המוצר: משטח 30 מ״מ עם סינר 90, רגלי מסגרת על אדני רצפה, מדף, 2 מלחציים
    const tw = w - 0.16, td = d - 0.15, tx = -0.08, tz = -0.075, top = h - 0.03, STEEL = 0x22262b; // מרכז המשטח: המלחציים בולטים קדימה ולימין
    g.add(box(tw, 0.03, td, BIRCH, tx, top, tz));
    [-1, 1].forEach(q => g.add(box(tw, 0.06, 0.03, BIRCH, tx, h - 0.09, tz + q * (td / 2 - 0.015))));
    [-1, 1].forEach(s => g.add(box(0.03, 0.06, td - 0.06, BIRCH, tx + s * (tw / 2 - 0.015), h - 0.09, tz)));
    [-1, 1].forEach(s => { const x = tx + s * (tw / 2 - 0.24);
      g.add(box(0.08, 0.05, td + 0.04, BIRCH, x, 0, tz));
      [-1, 1].forEach(q => g.add(box(0.07, h - 0.14, 0.05, BIRCH, x, 0.05, tz + q * (td / 2 - 0.07))));
      g.add(box(0.05, 0.06, td - 0.19, BIRCH, x, 0.34, tz)); });
    [-1, 1].forEach(q => g.add(box(tw - 0.55, 0.08, 0.025, BIRCH, tx, 0.36, tz + q * (td / 2 - 0.0325 - 0.05))));
    g.add(box(tw - 0.42, 0.018, td - 0.2, BIRCH, tx, 0.44, tz)); // מדף
    for (let i = 0; i < 9; i++) [-1, 1].forEach(q => g.add(cyl(0.01, 0.002, 0x4a3620, tx - tw / 2 + 0.16 + i * 0.19, h, tz + q * 0.16, 12)));
    // מלחציים קדמיים בקצה השמאלי וצדיים בקצה הימני: לסת 360×90, בורג וידית
    const vise = (x, z, side) => { const v = new THREE.Group();
      v.add(box(0.36, 0.09, 0.055, BIRCH, 0, h - 0.09, 0.0275)); v.add(box(0.13, 0.05, 0.012, STEEL, 0, h - 0.07, 0.06));
      const scr = cyl(0.016, 0.06, STEEL, 0, 0, 0, 16); scr.rotation.x = Math.PI / 2; scr.position.set(0, h - 0.045, 0.09); v.add(scr);
      const hd = cyl(0.011, 0.24, BIRCH, 0, 0, 0, 16); hd.rotation.z = 0.35; hd.position.set(0.03, h - 0.12, 0.125); v.add(hd);
      v.position.set(x, 0, z); v.rotation.y = side ? Math.PI / 2 : 0; g.add(v); };
    vise(tx - tw / 2 + 0.18, tz + td / 2, false); vise(tx + tw / 2, tz + td / 2 - 0.18, true);
  } else if (c.type === 'round' || c.type === 'square') {
    if (c.type === 'round') g.add(cyl(w / 2, 0.018, BIRCH, 0, h - 0.018, 0, 64));
    else g.add(box(w, 0.018, d, BIRCH, 0, h - 0.018, 0));
    const f = c.type === 'round' ? w * 0.32 : w / 2 - 0.08;
    g.add(box(f * 2, 0.07, f * 2, PINE, 0, h - 0.09, 0));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(p => g.add(box(0.07, h - 0.16, 0.07, PINE, p[0] * (f - 0.035), 0.06, p[1] * (f - 0.035))));
    wheels(g, [[-f + 0.035, -f + 0.035], [f - 0.035, -f + 0.035], [-f + 0.035, f - 0.035], [f - 0.035, f - 0.035]]);
  } else if (c.type === 'chair') {
    // לפי ה-RFQ: 2 מסגרות צד מחיתוך CNC (רגל קדמית, רגל אחורית עד המשענת, קושרות), מושב 300×300, משענת 300×200 עם חור אחיזה
    const s = it.seat || c.seat || 0.3, dd = Math.min(d, 0.35), leg = 0.04, t = 0.018;
    [-1, 1].forEach(i => {
      const x = i * (w / 2 - t / 2);
      g.add(box(t, s - t, leg, BIRCH, x, 0, dd / 2 - leg / 2));            // רגל קדמית
      g.add(box(t, h, leg, BIRCH, x, 0, -dd / 2 + leg / 2));               // רגל אחורית + משענת
      g.add(box(t, 0.05, dd, BIRCH, x, s - t - 0.05, 0));                  // קושרת מתחת למושב
      g.add(box(t, 0.04, dd, BIRCH, x, 0.08, 0));                          // קושרת תחתונה
    });
    g.add(box(w - 2 * t, t, dd - 0.01, BIRCH, 0, s - t, 0));               // מושב
    // משענת עם חור אחיזה (שני חלקים ופס עליון)
    const bh = 0.2, by = h - bh, bz = -dd / 2 + leg / 2;
    g.add(box(w - 2 * t, bh * 0.55, t, BIRCH, 0, by, bz));
    g.add(box(w - 2 * t, bh * 0.2, t, BIRCH, 0, h - bh * 0.2, bz));
    [-1, 1].forEach(i => g.add(box((w - 2 * t) * 0.3, bh * 0.25, t, BIRCH, i * (w - 2 * t) * 0.35, by + bh * 0.55, bz)));
    g.add(box(w - 2 * t, 0.05, t, PINE, 0, 0.1, -dd / 2 + leg));         // קושרת נסתרת
  } else if (c.type === 'shelf') {
    const t = 0.018, cols = Math.round(w / 0.4), rows = 4, cw = (w - t) / cols, rh = (h - t) / rows;
    g.add(box(w, t, d, BIRCH, 0, 0, 0)); g.add(box(w, t, d, BIRCH, 0, h - t, 0));
    for (let i = 0; i <= cols; i++) g.add(box(t, h, d, BIRCH, -w / 2 + t / 2 + i * cw, 0, 0));
    for (let j = 1; j < rows; j++) g.add(box(w, t, d, BIRCH, 0, j * rh, 0));
    g.add(box(w, h, 0.006, 0xd8c39d, 0, 0, -d / 2 + 0.003));
    // מגירות צבעוניות בשתי השורות התחתונות
    let k = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) g.add(box(cw - 0.04, rh - 0.05, d - 0.06, theme.bins ? hexN(theme.bins[k++ % theme.bins.length]) : BIN_COLS[k++ % 5], -w / 2 + t + cw * (i + 0.5) - t / 2, j * rh + t + 0.01, 0.02));
  } else if (c.type === 'panel') {
    const z0 = it.z != null ? it.z : E.RULES.panelBottom;
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.018), [mat(BIRCH), mat(BIRCH), mat(BIRCH), mat(BIRCH), new THREE.MeshStandardMaterial({ map: pegTex(w, h, it.id === 'panel' || it.id === 'panelB' ? 'main' : 'side'), roughness: 0.8 }), mat(BIRCH)]);
    p.position.set(0, z0 + h / 2, 0); p.castShadow = true; g.add(p);
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: pegTex(w, h, it.id === 'panel' || it.id === 'panelB' ? 'main' : 'side', 'text'), transparent: true }));
    nm.position.set(0, z0 + h / 2, 0.011); nm.userData.print = true; g.add(nm);
    if (it.id !== 'panel' || it.hasT01) return g; // לוגו + "מרחב המייקרים" רק מעל הלוח הראשי, ורק אם אין כותרת CNC
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: getLogoTex(), transparent: true }));
    lg.position.set(0.55, z0 + h + 0.2, 0.0); lg.userData.print = true; g.add(lg);
    const tx = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.2), new THREE.MeshBasicMaterial({ map: textTex('מרחב המייקרים', 1100, 200, '#0f3d3a'), transparent: true }));
    tx.position.set(-0.45, z0 + h + 0.2, 0.0); tx.userData.print = true; g.add(tx);
  } else if (c.type === 'bins') {
    // כוורת נגרות עם קופסאות שקופות נשלפות
    const t = 0.018, cols = c.cols || 4, rows = c.rows || 6, cw = (w - t) / cols, rh = (h - t) / rows;
    g.add(box(w, t, d, BIRCH, 0, 0, 0)); g.add(box(w, t, d, BIRCH, 0, h - t, 0));
    for (let i = 0; i <= cols; i++) g.add(box(t, h, d, BIRCH, -w / 2 + t / 2 + i * cw, 0, 0));
    for (let j = 1; j < rows; j++) g.add(box(w, t, d, BIRCH, 0, j * rh, 0));
    g.add(box(w, h, 0.006, 0xd8c39d, 0, 0, -d / 2 + 0.003));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = -w / 2 + t + cw * (i + 0.5) - t / 2, y = j * rh + t + 0.005, bh = Math.min(rh - t - 0.03, 0.25);
      const b = box(cw - 0.04, bh, d - 0.04, 0xdbeafe, x, y, 0.015, { transparent: true, opacity: 0.45, roughness: 0.15 }); b.castShadow = false; g.add(b);
      g.add(box(0.07, 0.03, 0.006, 0xbfdbfe, x, y + bh - 0.06, d / 2 - 0.01, { transparent: true, opacity: 0.8 })); // ידית
    }
  } else if (c.type === 'cabinet') {
    // ארון בירץ' סגור: גוף, שתי דלתות עם חריטה, ידיות
    const t = 0.018;
    g.add(box(w, h - 0.06, d - 0.02, BIRCH, 0, 0.06, -0.01));
    g.add(box(w - 0.04, 0.06, d - 0.06, 0xcfb58c, 0, 0, -0.02));
    const tex = engraveTex(w / 2 - 0.01, h - 0.08);
    [-1, 1].forEach(s => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.01, h - 0.08, t), [mat(BIRCH), mat(BIRCH), mat(BIRCH), mat(BIRCH), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }), mat(BIRCH)]);
      door.position.set(s * (w / 4), 0.06 + (h - 0.08) / 2, d / 2 - t / 2); door.castShadow = true; g.add(door);
      g.add(box(0.02, Math.min(0.25, h * 0.2), 0.02, 0x6b4f2a, s * 0.04, 0.06 + (h - 0.08) * 0.5 - 0.1, d / 2 + 0.01));
    });
  } else if (c.type === 'printer') {
    // בסיס: ארון בירץ' סגור עם שתי דלתות חרוטות
    const dh = c.deskH || 0.75, t = 0.018;
    g.add(box(w, dh - 0.06, d - 0.02, BIRCH, 0, 0.06, -0.01));
    g.add(box(w - 0.04, 0.06, d - 0.06, 0xcfb58c, 0, 0, -0.02));
    const tex = engraveTex(w / 2 - 0.01, dh - 0.08);
    [-1, 1].forEach(s => {
      const door = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.01, dh - 0.08, t), [mat(BIRCH), mat(BIRCH), mat(BIRCH), mat(BIRCH), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }), mat(BIRCH)]);
      door.position.set(s * (w / 4), 0.06 + (dh - 0.08) / 2, d / 2 - t / 2); door.castShadow = true; g.add(door);
      g.add(box(0.02, 0.12, 0.02, 0x6b4f2a, s * 0.04, dh - 0.25, d / 2 + 0.01));
    });
    // Bambu Lab P2S: 392×406×478, דלת זכוכית כהה, מסך; AMS 2 Pro מעליה 368×283×224
    const pw = 0.392, pd = 0.406, ph = 0.478, z = -(d - pd) / 2 + 0.02 - 0.05; // נסוג אחורה, משאיר מקום לדלת
    g.add(box(pw, ph, pd, 0x2b2f36, 0, dh, z));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.06, ph - 0.12), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85 }));
    glass.position.set(0, dh + ph / 2 + 0.02, z + pd / 2 + 0.002); g.add(glass);
    g.add(box(0.09, 0.05, 0.01, 0x60a5fa, pw / 2 - 0.08, dh + 0.03, z + pd / 2 + 0.004));
    g.add(box(0.368, 0.224, 0.283, 0x3b4048, 0, dh + ph, z));
    g.add(box(0.34, 0.012, 0.25, 0x9ca3af, 0, dh + ph + 0.224, z));
  } else if (c.type === 'cart') {
    g.add(box(w, h - 0.1, d, 0xb91c1c, 0, 0.1, 0));
    for (let i = 0; i < 6; i++) g.add(box(w * 0.55, 0.01, 0.005, 0x9ca3af, -w * 0.18, 0.2 + i * 0.11, d / 2 + 0.003));
    wheels(g, [[-w / 2 + 0.05, -d / 2 + 0.05], [w / 2 - 0.05, -d / 2 + 0.05], [-w / 2 + 0.05, d / 2 - 0.05], [w / 2 - 0.05, d / 2 - 0.05]]);
  } else if (c.type === 'shadow') {
    // לוח צל: מסגרת עץ עומדת עם מסך לבן שקוף-למחצה, רגליים לעומק
    const t = 0.04;
    [-1, 1].forEach(s => { g.add(box(t, h, t, BIRCH, s * (w / 2 - t / 2), 0, 0)); g.add(box(t, 0.03, d, BIRCH, s * (w / 2 - t / 2), 0, 0)); });
    g.add(box(w, t, t, BIRCH, 0, h - t, 0)); g.add(box(w, 0.12, 0.018, BIRCH, 0, 0.35, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, h - 0.47 - t), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7e6, emissiveIntensity: 0.25, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    scr.position.set(0, 0.47 + (h - 0.47 - t) / 2, 0); g.add(scr);
  } else if (c.type === 'cubby') {
    // ארונית מודולרית צרה: 8 מגשים נשלפים
    const t = 0.018, n = 8, rh = (h - 2 * t) / n;
    g.add(box(t, h, d, BIRCH, -w / 2 + t / 2, 0, 0)); g.add(box(t, h, d, BIRCH, w / 2 - t / 2, 0, 0));
    g.add(box(w, t, d, BIRCH, 0, 0, 0)); g.add(box(w, t, d, BIRCH, 0, h - t, 0)); g.add(box(w, h, 0.006, 0xd8c39d, 0, 0, -d / 2 + 0.003));
    for (let j = 0; j < n; j++) g.add(box(w - 2 * t - 0.01, rh * 0.55, d - 0.04, 0xf3e6cf, 0, t + j * rh + 0.01, 0.01));
  } else if (c.type === 'locker') {
    // כוורת לוקרים סגורה 3×3
    const t = 0.018, cw = (w - t) / 3, rh = (h - t) / 3;
    g.add(box(w, h, d - t, BIRCH, 0, 0, -t / 2));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      g.add(box(cw - 0.012, rh - 0.012, t, 0xf1e2c6, -w / 2 + t / 2 + cw * (i + 0.5), t / 2 + rh * j + 0.006, d / 2 - t / 2));
      g.add(cyl(0.012, 0.015, 0x6b4f2a, -w / 2 + t / 2 + cw * (i + 0.5) + cw * 0.3, t / 2 + rh * (j + 0.5), d / 2 + 0.004, 10));
    }
  } else if (c.type === 'lighttable') {
    const top = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbea, emissiveIntensity: 0.9 });
    g.add(box(w, 0.09, d, BIRCH, 0, h - 0.09, 0));
    const tp = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.006, d - 0.08), top); tp.position.set(0, h + 0.003, 0); g.add(tp);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(p => g.add(box(0.05, h - 0.09, 0.05, BIRCH, p[0] * (w / 2 - 0.04), 0, p[1] * (d / 2 - 0.04))));
  } else if (c.type === 'legotable' && c.legoStyle === 'yasha') { // שולחן הלגו של יאשה (Y5): לוח ירוק על גלגלים
    const top = mat(0x22a050);
    g.add(box(w, 0.09, d, BIRCH, 0, h - 0.09, 0));
    const tp = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.006, d - 0.08), top); tp.position.set(0, h + 0.003, 0); g.add(tp);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(p => g.add(box(0.05, h - 0.09 - (c.type === 'legotable' ? 0.05 : 0), 0.05, BIRCH, p[0] * (w / 2 - 0.04), c.type === 'legotable' ? 0.05 : 0, p[1] * (d / 2 - 0.04))));
    if (c.type === 'legotable') { // לוח לגו עם בליטות, לבנים צבעוניות ודגם חצי בנוי, שיהיה ברור שזה לגו
      const sm = mat(0x26a656), st = new THREE.CylinderGeometry(0.0048, 0.0048, 0.0034, 8), nx = Math.floor((w - 0.1) / 0.032), nz = Math.floor((d - 0.1) / 0.032);
      const studs = new THREE.InstancedMesh(st, sm, nx * nz); let k = 0; const m4 = new THREE.Matrix4();
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { m4.makeTranslation(-(nx - 1) * 0.016 + i * 0.032, h + 0.0077, -(nz - 1) * 0.016 + j * 0.032); studs.setMatrixAt(k++, m4); }
      studs.castShadow = true; g.add(studs);
      const cols = [0xd93a2b, 0xf2c230, 0x2f6fd6, 0xffffff, 0xf28c28, 0x2fa84f], rnd = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(7 + Math.round(w * 100));
      const brick = (bw, bd, bh, col, x, y, z, ry) => { const b = box(bw, bh, bd, col, x, y, z); b.rotation.y = ry || 0; g.add(b); };
      for (let i = 0; i < 14; i++) brick(rnd() < 0.5 ? 0.064 : 0.032, 0.032, 0.019, cols[i % cols.length], (rnd() - 0.5) * (w - 0.16), h + 0.006, (rnd() - 0.5) * (d - 0.14), rnd() * Math.PI);
      // דגם חצי בנוי: מגדל/בית קטן באמצע
      for (let lv = 0; lv < 5; lv++) for (let q = 0; q < 4 - (lv > 2 ? 2 : 0); q++) brick(0.064, 0.032, 0.019, cols[(lv + q) % cols.length], -0.05 + (q % 2) * 0.066 + (lv % 2) * 0.016, h + 0.006 + lv * 0.0195, -0.02 + Math.floor(q / 2) * 0.034);
      wheels(g, [[-w / 2 + 0.04, -d / 2 + 0.04], [w / 2 - 0.04, -d / 2 + 0.04], [-w / 2 + 0.04, d / 2 - 0.04], [w / 2 - 0.04, d / 2 - 0.04]]); }
  } else if (c.type === 'legotable') { // אייל 24.12: כמו בתמונה: גוף בירץ׳, רגלי לוח עבות ומעוגלות, לוח לגו אפור שקוע במרכז ותעלה מלאה לבנים מסביב
    const fr = 0.1, rim = 0.016, depth = 0.08, yb = h - depth; // רוחב התעלה, דופן, עומק התעלה
    // רגלי לוח בצורת קשת בכל צד קצר (כמו בתמונה), ולוח תחתון של התעלה
    const legS = new THREE.Shape(), lw = d, lh = yb, r = 0.07, ft = 0.07;
    legS.moveTo(-lw / 2, 0); legS.lineTo(-lw / 2 + ft, 0); legS.lineTo(-lw / 2 + ft, lh - r - 0.05); legS.quadraticCurveTo(-lw / 2 + ft, lh - 0.05, -lw / 2 + ft + r, lh - 0.05);
    legS.lineTo(lw / 2 - ft - r, lh - 0.05); legS.quadraticCurveTo(lw / 2 - ft, lh - 0.05, lw / 2 - ft, lh - r - 0.05); legS.lineTo(lw / 2 - ft, 0); legS.lineTo(lw / 2, 0); legS.lineTo(lw / 2, lh); legS.lineTo(-lw / 2, lh); legS.closePath();
    [-1, 1].forEach(sx => { const lg = new THREE.Mesh(new THREE.ExtrudeGeometry(legS, { depth: 0.036, bevelEnabled: false }), mat(BIRCH)); lg.rotation.y = Math.PI / 2; lg.position.set(sx * (w / 2 - 0.06) - 0.018, 0, 0); lg.castShadow = lg.receiveShadow = true; g.add(lg); });
    g.add(box(w, 0.018, d, BIRCH, 0, yb - 0.018, 0)); // תחתית התעלה
    g.add(box(w, depth, rim, BIRCH, 0, yb, d / 2 - rim / 2)); g.add(box(w, depth, rim, BIRCH, 0, yb, -d / 2 + rim / 2)); // דפנות חיצוניות
    g.add(box(rim, depth, d, BIRCH, w / 2 - rim / 2, yb, 0)); g.add(box(rim, depth, d, BIRCH, -w / 2 + rim / 2, yb, 0));
    const iw = w - 2 * fr, id = d - 2 * fr, py = h - 0.025; // אי מרכזי מוגבה עם לוח לגו אפור שקוע
    g.add(box(iw, py - yb, id, BIRCH, 0, yb, 0));
    g.add(box(iw - 0.02, 0.006, id - 0.02, 0x9da3a8, 0, py, 0));
    const nx = Math.floor((iw - 0.04) / 0.032), nz = Math.floor((id - 0.04) / 0.032);
    const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0034, 8), mat(0x9da3a8), nx * nz); let k = 0; const m4 = new THREE.Matrix4();
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { m4.makeTranslation(-(nx - 1) * 0.016 + i * 0.032, py + 0.0077, -(nz - 1) * 0.016 + j * 0.032); studs.setMatrixAt(k++, m4); }
    studs.castShadow = true; g.add(studs);
    const cols = [0xd93a2b, 0xf2c230, 0x2f6fd6, 0xffffff, 0xf28c28, 0x2fa84f, 0x222222], rnd = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(7 + Math.round(w * 100));
    const brick = (bw, bh, bd, col, x, y, z, ry) => { const b = box(bw, bh, bd, col, x, y, z); b.rotation.set((rnd() - 0.5) * 0.6, ry || 0, (rnd() - 0.5) * 0.6); g.add(b); };
    // התעלה מלאה בלבנים צבעוניות, בשתי שכבות
    const N = Math.round((w + d) * 2 / 0.045) * 2;
    for (let i = 0; i < N; i++) {
      const t = rnd() * 2 * (w + d - 4 * fr), off = fr / 2 + (rnd() - 0.5) * (fr - 0.04); let x, z;
      if (t < w - 2 * fr) { x = -w / 2 + fr + t; z = -d / 2 + off; } else if (t < 2 * (w - 2 * fr)) { x = -w / 2 + fr + t - (w - 2 * fr); z = d / 2 - off; }
      else if (t < 2 * (w - 2 * fr) + d) { x = -w / 2 + off; z = -d / 2 + (t - 2 * (w - 2 * fr)); } else { x = w / 2 - off; z = -d / 2 + (t - 2 * (w - 2 * fr) - d); }
      brick(rnd() < 0.5 ? 0.032 : 0.064, 0.019, 0.032, cols[i % cols.length], x, yb + (i % 2 ? 0.02 : 0) + rnd() * 0.02, z, rnd() * Math.PI);
    }
    // כמה דגמים בנויים על הלוח
    for (let lv = 0; lv < 4; lv++) for (let q = 0; q < 4 - (lv > 1 ? 2 : 0); q++) { const b = box(0.064, 0.019, 0.032, cols[(lv + q) % 6], 0.06 + (q % 2) * 0.066, py + 0.006 + lv * 0.0195, -0.02 + Math.floor(q / 2) * 0.034); g.add(b); }
    for (let i = 0; i < 5; i++) { const b = box(0.032, 0.019, 0.064, cols[i % 6], -0.2 + rnd() * 0.12, py + 0.006, (rnd() - 0.5) * (id - 0.1)); g.add(b); }
  } else if (c.type === 'dshelf') { // מדף תצוגה לפי מידה עם עבודות תלמידים
    const z0 = it.z != null ? it.z : c.z, dd = c.d;
    g.add(box(w, 0.022, dd, BIRCH, 0, z0, 0));
    for (let bx = -w / 2 + 0.08; bx <= w / 2 - 0.07; bx += Math.max(0.5, (w - 0.16) / Math.max(1, Math.round((w - 0.16) / 0.6)))) g.add(box(0.02, 0.12, 0.02, BIRCH, bx, z0 - 0.12, -dd / 2 + 0.012));
    const cols = [0xc46a55, 0xd8b062, 0x5e9e9c, 0x4d6c9c, 0xc56b8e, 0xb98b5a], n = Math.max(2, Math.floor(w / 0.22));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * w / n, col = cols[i % cols.length], k = i % 4, y = z0 + 0.022;
      if (k === 0) { g.add(box(0.1, 0.12, 0.09, 0xc9a77c, x, y, 0)); g.add(box(0.05, 0.05, 0.092, col, x, y + 0.04, 0)); } // דגם קרטון
      else if (k === 1) { g.add(box(0.07, 0.07, 0.06, 0x9aa3ad, x, y, 0)); g.add(box(0.05, 0.05, 0.05, 0x9aa3ad, x, y + 0.07, 0)); g.add(cyl(0.008, 0.04, col, x, y + 0.12, 0)); } // רובוט
      else if (k === 2) { g.add(cyl(0.04, 0.08, col, x, y, 0, 14)); g.add(cyl(0.025, 0.05, cols[(i + 2) % cols.length], x, y + 0.08, 0, 12)); } // פסל חימר
      else g.add(box(0.12, 0.09, 0.012, col, x, y, -dd / 2 + 0.03)); // ציור/לוח עבודה
    }
  } else if (c.type === 'gallery') { // גלריית מדפים ליצירות (אייל 24.12): גובה 180, עומק 30, מלאה בעבודות ילדים
    const t = 0.018, nCol = Math.max(2, Math.round(w / 0.55)), lv = [0.02, 0.38, 0.74, 1.1, 1.46, h - t];
    g.add(box(w, h, 0.012, BIRCH, 0, 0, -d / 2 + 0.006));
    for (let i = 0; i <= nCol; i++) g.add(box(t, h, d, BIRCH, -w / 2 + t / 2 + (w - t) * i / nCol, 0, 0));
    const cols = [0xc4714f, 0xd8a43c, 0x808a5f, 0x4a707a, 0xc08a78, 0xe6ad8c];
    lv.forEach((y, li) => {
      g.add(box(w, t, d, BIRCH, 0, y, 0));
      if (y >= h - 0.1) return;
      for (let i = 0; i < nCol; i++) {
        const x = -w / 2 + (w / nCol) * (i + 0.5), k = (li * 3 + i) % 5, col = cols[(li + i) % cols.length], yy = y + t;
        if (k === 0) { g.add(box(0.14, 0.16, 0.12, 0xc9a77c, x - 0.05, yy, 0)); g.add(box(0.06, 0.06, 0.122, col, x - 0.05, yy + 0.06, 0)); g.add(box(0.05, 0.09, 0.05, cols[(i + 3) % 6], x + 0.12, yy, 0.02)); }
        else if (k === 1) { g.add(box(0.08, 0.08, 0.07, 0x9aa3ad, x, yy, 0)); g.add(box(0.06, 0.06, 0.06, 0x9aa3ad, x, yy + 0.08, 0)); g.add(cyl(0.008, 0.05, col, x, yy + 0.14, 0)); }
        else if (k === 2) { g.add(cyl(0.05, 0.1, col, x - 0.06, yy, 0, 14)); g.add(cyl(0.03, 0.06, cols[(i + 2) % 6], x - 0.06, yy + 0.1, 0, 12)); g.add(box(0.1, 0.05, 0.08, cols[(li + 4) % 6], x + 0.1, yy, 0)); }
        else if (k === 3) { g.add(box(0.2, 0.15, 0.012, 0xf3ead8, x, yy, -d / 2 + 0.04)); g.add(box(0.14, 0.09, 0.013, col, x, yy + 0.03, -d / 2 + 0.041)); }
        else { g.add(box(0.12, 0.06, 0.12, col, x - 0.04, yy, 0)); g.add(box(0.08, 0.06, 0.08, cols[(i + 1) % 6], x - 0.04, yy + 0.06, 0)); g.add(box(0.04, 0.12, 0.04, cols[(i + 4) % 6], x + 0.12, yy, 0)); }
      }
    });
  } else if (c.type === 'inventors') { // פינת השראה: המצאות מאוירות ממוסגרות עם שם הממציא, ובסוף מראה: הממציאים הבאים
    const z0 = it.z != null ? it.z : c.z, n = Math.max(2, Math.min(c.people.length + 1, Math.floor(w / 0.33))), fw = Math.min(0.34, w / n - 0.06), fh = fw * 1.3;
    for (let i = 0; i < n; i++) {
      const x = w / 2 - (w / n) * (i + 0.5), mir = i === n - 1; // מימין לשמאל
      if (mir) {
        const fr = new THREE.Mesh(new THREE.CylinderGeometry(fw / 2 + 0.03, fw / 2 + 0.03, 0.022, 40), mat(BIRCH)); fr.rotation.x = Math.PI / 2; fr.position.set(x, z0 + 0.2 + fh / 2, -d / 2 + 0.011); fr.castShadow = true; g.add(fr);
        const mm = new THREE.Mesh(new THREE.CircleGeometry(fw / 2, 40), new THREE.MeshStandardMaterial({ map: mirrorTex(), roughness: 0.15, metalness: 0.2 })); mm.position.set(x, z0 + 0.2 + fh / 2, -d / 2 + 0.024); g.add(mm);
      } else {
        g.add(box(fw + 0.04, fh + 0.04, 0.02, BIRCH, x, z0 + 0.18, -d / 2 + 0.01));
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), new THREE.MeshStandardMaterial({ map: inventorTex(c.art[i]), roughness: 0.8 })); pm.position.set(x, z0 + 0.2 + fh / 2, -d / 2 + 0.022); g.add(pm);
      }
      const label = mir ? c.mirror : c.people[i];
      const nm = new THREE.Mesh(new THREE.PlaneGeometry(fw + 0.04, 0.08), new THREE.MeshBasicMaterial({ map: inspCanvas('nm:' + label, 480, Math.round(480 * 0.08 / (fw + 0.04)), (q, W, H) => { q.fillStyle = '#e9d3b0'; q.fillRect(0, 0, W, H); fitText(q, label, W / 2, H / 2, H * 0.62, W * 0.92, '#3a2a18'); }) })); nm.position.set(x, z0 + 0.07, -d / 2 + 0.012); g.add(nm);
    }
  } else if (c.type === 'gearwall') { // קיר גלגלי שיניים: לוח בירץ׳ וגלגלים משתלבים שאפשר לסובב
    const z0 = it.z != null ? it.z : c.z, k = w / c.w, m = 0.0125 * k, cols = [0xc46a55, 0xd8b062, 0x5e9e9c, 0xc56b8e, 0x4d6c9c, 0x808a5f, 0xd8b062];
    g.add(box(w, h, 0.018, BIRCH, 0, z0, -d / 2 + 0.009));
    // [שיניים, משתלב עם, זווית]
    const chain = [[32, -1, 0], [20, 0, 35], [36, 1, -30], [16, 2, 50], [28, 3, -40], [14, 4, -110], [18, 0, -50]], pos = [];
    chain.forEach((q, i) => {
      const N = q[0]; let X = -0.5 * k, Y = 0, ph = 0;
      if (q[1] >= 0) { const p = pos[q[1]], th = q[2] * Math.PI / 180, D = (p.N + N) * m / 2, u = (th - p.ph) * p.N / (2 * Math.PI); X = p.X + Math.cos(th) * D; Y = p.Y + Math.sin(th) * D; ph = th + Math.PI - (0.5 - u) * 2 * Math.PI / N; }
      pos.push({ N, X, Y, ph });
      const gr = new THREE.Mesh(gearGeo(N, m, 0.018), mat(cols[i], { roughness: 0.75 })); gr.rotation.z = ph; gr.position.set(X, z0 + h / 2 + Y, -d / 2 + 0.024); gr.castShadow = gr.receiveShadow = true; g.add(gr);
      const hub = (r, len, col, px, py) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), mat(col)); b.rotation.x = Math.PI / 2; b.position.set(px, z0 + h / 2 + py, -d / 2 + 0.024 + len / 2); b.castShadow = true; g.add(b); };
      hub(0.02 * k, 0.026, BIRCH, X, Y); if (N >= 18) { const f = ph + Math.PI / (N > 26 ? 6 : 5), rr = N * m / 2 * 0.62; hub(0.013 * k, 0.045, PINE, X + Math.cos(f) * rr, Y + Math.sin(f) * rr); } // ידית
    });
  } else if (c.type === 'blueprints') { // שרטוטי המצאות על רקע כחול, ממוסגרים
    const z0 = it.z != null ? it.z : c.z, n = c.plans.length, fw = Math.min(h * 0.75, w / n) - 0.05, fh = fw / 0.75;
    c.plans.forEach((p, i) => { const x = w / 2 - (w / n) * (i + 0.5); g.add(box(fw + 0.03, fh + 0.03, 0.018, BIRCH, x, z0 + (h - fh - 0.03) / 2, -d / 2 + 0.009));
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), new THREE.MeshStandardMaterial({ map: blueprintTex(p), roughness: 0.85 })); pm.position.set(x, z0 + h / 2, -d / 2 + 0.02); g.add(pm); });
  } else if (c.type === 'cliprail') { // מסילת קליפסים עם שרטוטים של הילדים
    const z0 = it.z != null ? it.z : c.z, n = Math.max(3, Math.round(w / 0.27)), sw = 0.2, sh = 0.283, top = z0 + h - 0.05;
    g.add(box(w, 0.05, 0.018, BIRCH, 0, top, -d / 2 + 0.009));
    for (let i = 0; i < n; i++) { const x = w / 2 - (w / n) * (i + 0.5), tilt = ((i * 37) % 5 - 2) * 0.012;
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshStandardMaterial({ map: sketchTex(i), roughness: 0.95, side: THREE.DoubleSide })); pm.position.set(x, top + 0.01 - sh / 2, -d / 2 + 0.022); pm.rotation.z = tilt; pm.castShadow = true; g.add(pm);
      g.add(box(0.03, 0.05, 0.012, [0xc46a55, 0x5e9e9c, 0xd8b062][i % 3], x, top - 0.01, -d / 2 + 0.028)); }
  } else if (c.type === 'quote') { // משפט השראה באותיות עץ
    const z0 = it.z != null ? it.z : c.z;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h * 0.7), new THREE.MeshBasicMaterial({ map: textTex(c.text || '', 1400, 160, '#7a4a28'), transparent: true })); m.position.set(0, z0 + h * 0.6, -d / 2 + 0.006); g.add(m);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.5, h * 0.3), new THREE.MeshBasicMaterial({ map: textTex('– ' + (c.by || ''), 700, 90, '#7a4a28'), transparent: true })); b.position.set(w * 0.2, z0 + h * 0.1, -d / 2 + 0.006); g.add(b);
  } else if (c.type === 'openshelf') { // ארונית מדפים פתוחה: 4 עמודים דקים, 5 מדפים, בלי גב
    const pp = 0.035, t = 0.018;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => g.add(box(pp, h, pp, BIRCH, q[0] * (w / 2 - pp / 2), 0, q[1] * (d / 2 - pp / 2))));
    const cols = [0xc46a55, 0xd8b062, 0x5e9e9c, 0x4d6c9c, 0xc56b8e];
    [0.04, 0.3, 0.56, 0.82, h - t].forEach((y, i) => {
      g.add(box(w - 0.01, t, d - 0.01, BIRCH, 0, y, 0));
      if (y < h - 0.1) { g.add(box(0.14, 0.1, 0.2, cols[i], -0.08, y + t, 0)); if (i % 2) g.add(box(0.03, 0.16, 0.12, cols[(i + 2) % 5], 0.11, y + t, 0)); }
    });
  } else if (c.type === 'boomerang') { // מדפיית בומרנג: גב עץ בצורת יהלום משופע עם 5 מדפים קצרים
    const z0 = it.z != null ? it.z : c.z, t = 0.018, lx = y => y < 0.42 * h ? -w / 2 + (0.42 * h - y) / (0.42 * h) * 0.7 * w : -w / 2 + (y - 0.42 * h) / (0.58 * h) * 0.7 * w;
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0.42 * h); sh.lineTo(0.2 * w, h); sh.lineTo(w / 2, h); sh.lineTo(w / 2, 0); sh.lineTo(0.2 * w, 0); sh.closePath();
    const back = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), mat(BIRCH)); back.position.set(0, z0, -d / 2); back.castShadow = back.receiveShadow = true; g.add(back);
    const cols = [0xc46a55, 0xd8b062, 0x5e9e9c, 0x4d6c9c, 0xc56b8e];
    [0.1, 0.3, 0.5, 0.7, 0.88].forEach((f, i) => {
      const y = f * h, x0 = lx(y) + 0.03, sw = w / 2 - x0;
      g.add(box(sw, t, d - t, BIRCH, x0 + sw / 2, z0 + y, t / 2));
      g.add(box(0.06, 0.07, 0.06, cols[i], x0 + sw * 0.35, z0 + y + t, 0.01)); // עבודה קטנה על המדף
      if (i % 2 === 0) g.add(box(0.03, 0.11, 0.08, cols[(i + 2) % 5], x0 + sw * 0.75, z0 + y + t, 0)); // ספר
    });
  } else if (c.type === 'magnet') {
    const z0 = it.z != null ? it.z : c.z, sw = 0.23, gap = w - 2 * sw;
    [-1, 1].forEach(s => g.add(box(sw, h, 0.004, 0xd9a89a, s * (sw / 2 + gap / 2), z0, d / 2 - 0.002)));
  } else if (c.type === 'sign') {
    const z0 = it.z != null ? it.z : c.z;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textTex('READING CORNER', 900, 120, '#8a5a2b'), transparent: true }));
    m.position.set(0, z0 + h / 2, d / 2 + 0.002); g.add(m);
  } else if (c.type === 'cnc' && c.lines) { // משפט באותיות עץ כהה חתוכות, עם עובי וצל (מצוירים במרקם, כדי שהאותיות יישארו חדות)
    const z0 = it.z != null ? it.z : 1.6, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: woodLetters(it.text || c.lines, it.text ? '' : c.by, c.font, w, h), transparent: true, alphaTest: 0.03, roughness: 0.7 }));
    m.position.set(0, z0 + h / 2, d / 2 + 0.004); g.add(m);
  } else if (c.type === 'cnc') {
    // שילוט/קישוט CNC: תמונת התצוגה של הקובץ כטקסטורה שקופה על הקיר, בגודל האמיתי
    const z0 = it.z != null ? it.z : (c.zc != null ? c.zc - h / 2 : 1.5);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: cncTex(c.img), color: c.group === 'T' && theme.letters || '#ffffff', transparent: true, alphaTest: 0.05, roughness: 0.8, emissive: c.group === 'T' && theme.bright ? 0xffffff : 0x000000, emissiveIntensity: 0.7 }));
    m.position.set(0, z0 + h / 2, d / 2 + 0.004); m.castShadow = true; g.add(m);
    if (c.group === 'Z') { // שלט אזור: לוח בירץ׳ עבה עם חריטת לייזר (הטקסט מעליו)
      const pl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.018), mat(0xe9d3b0)); pl.position.set(0, z0 + h / 2, d / 2 - 0.006); pl.castShadow = true; g.add(pl);
      m.position.z = d / 2 + 0.006;
    }
  } else if (c.type === 'shade') { // פינת צל כמו בהדמיה שאייל בחר (29.12): סוכך עגול מפוספס עם פסגה ושוליים מעוגלים, וילונות, כריות וארגז ספרים
    const rim = 1.45, r = 0.022, A = w / 2, B = d / 2, n = 20, cloth = c0 => mat(c0, { roughness: 1, side: THREE.DoubleSide }), stripes = [cloth(hexN(theme.poufs[0])), cloth(0xfaf7f0)];
    const pt = (a, y, k = 1) => [Math.cos(a) * A * k, y, Math.sin(a) * B * k];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, v = [...pt(a0, rim), 0, h, 0, ...pt(a1, rim)], S = 6;
      for (let q = 0; q < S; q++) { const p0 = q / S, p1 = (q + 1) / S, y = p => rim - 0.07 - 0.07 * Math.sin(Math.PI * p), a = p => a0 + (a1 - a0) * p; v.push(...pt(a(p0), rim), ...pt(a(p1), rim), ...pt(a(p0), y(p0)), ...pt(a(p1), rim), ...pt(a(p1), y(p1)), ...pt(a(p0), y(p0))); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, stripes[i % 2]); m.castShadow = m.receiveShadow = true; g.add(m);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 48), mat(BIRCH)); ring.rotation.x = Math.PI / 2; ring.scale.set(A, B, 1); ring.position.y = rim; g.add(ring);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const x = a * A * 0.707, z = b * B * 0.707; g.add(cyl(r, rim, BIRCH, x, 0, z, 16));
      if (b < 0) { const cu = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.05, 0.75, 20), stripes[1]), cd = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.7, 20), stripes[1]); cu.position.set(x, rim - 0.375, z); cd.position.set(x, 0.35, z); [cu, cd].forEach(q => { q.castShadow = true; g.add(q); }); g.add(cyl(0.058, 0.05, hexN(theme.poufs[0]), x, 0.68, z, 20)); } });
    [0, 1, 2].forEach(i => { const q = box(0.36, 0.36, 0.1, hexN(theme.poufs[[0, 2, 1][i]]), (i - 1) * 0.4, 0.03, -B * 0.72, { roughness: 1 }); q.rotation.x = -0.25; g.add(q); });
    const bx = -A * 0.72, bz = B * 0.1;
    g.add(box(0.42, 0.02, 0.26, BIRCH, bx, 0.02, bz)); [-1, 1].forEach(s => { g.add(box(0.42, 0.2, 0.016, BIRCH, bx, 0.02, bz + s * 0.13)); g.add(box(0.016, 0.24, 0.26, BIRCH, bx + s * 0.21, 0.02, bz)); });
    for (let i = 0; i < 9; i++) g.add(box(0.03, 0.2 + (i * 7 % 4) * 0.02, 0.17, hexN(theme.poufs[i % 5]), bx - 0.17 + i * 0.042, 0.04, bz));
  } else if (c.type === 'rug') { // שטיח עגול-אליפטי קרם (אייל 24.12)
    const m = new THREE.Mesh(realUV(new THREE.CircleGeometry(0.5, 48), [[w, d, 50]], TEX_M.wool), mat(hexN(theme.rug[0]), { roughness: 1, tex: 'wool' })); m.scale.set(w, d, 1); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.receiveShadow = true; g.add(m);
    const m2 = new THREE.Mesh(realUV(new THREE.CircleGeometry(0.5, 48), [[w * 0.55, d * 0.55, 50]], TEX_M.wool), mat(hexN(theme.rug[1]), { roughness: 1, tex: 'wool' })); m2.scale.set(w * 0.55, d * 0.55, 1); m2.rotation.x = -Math.PI / 2; m2.position.y = 0.008; m2.receiveShadow = true; g.add(m2);
  } else if (c.type === 'pouf') { // פופים בצבעי הטרקוטה והירוק הרך: עגולים וקוביות
    const k = it.id.charCodeAt(it.id.length - 1) % 5, col = hexN(theme.poufs[k]);
    if (k % 2) g.add(box(w * 0.9, h, w * 0.9, col, 0, 0, 0, { roughness: 1, tex: 'linen' })); else g.add(cyl(w / 2, h, col, 0, 0, 0, 24, { roughness: 1, tex: 'linen' }));
  }
  if (c.type === 'legotable' && !it.under) { // under = שטיח C1 כבר פרוס מתחתיו. שטיח טורקיז מאובק מתחת לשולחן הלגו (מראה טרקוטה וירוק רך, 24.12)
    // השטיח נחתך בקו הקירות, כדי שלא יבלוט מהחדר כשהשולחן קרוב לקיר
    const a = (it.rot || 0) * Math.PI / 180, turn = Math.abs(Math.sin(a)) > 0.7, hx = (turn ? d : w) / 2 + 0.65, hy = (turn ? w : d) / 2 + 0.65;
    const r = room ? { x0: Math.max(0.03, it.x - hx), x1: Math.min(room.L - 0.03, it.x + hx), y0: Math.max(0.03, it.y - hy), y1: Math.min(room.W - 0.03, it.y + hy) } : { x0: -hx, x1: hx, y0: -hy, y1: hy };
    const ox = room ? (r.x0 + r.x1) / 2 - it.x : 0, oy = room ? (r.y0 + r.y1) / 2 - it.y : 0, rw = turn ? r.y1 - r.y0 : r.x1 - r.x0, rd = turn ? r.x1 - r.x0 : r.y1 - r.y0;
    const rg = new THREE.Mesh(realUV(new THREE.PlaneGeometry(rw, rd), [[rw, rd, 4]], TEX_M.wool), mat(hexN(theme.lego), { roughness: 1, tex: 'wool' })); rg.rotation.x = -Math.PI / 2; rg.position.set(ox, 0, -oy).applyAxisAngle(new THREE.Vector3(0, 1, 0), a - Math.PI); rg.position.y = 0.005; rg.receiveShadow = true; g.add(rg);
  }
  return g;
}

/* מיזוג: פריט בנוי מעשרות לוחות, וכל לוח היה פקודת ציור נפרדת. חלקים מאותו חומר מתאחדים לגוף אחד, והמראה זהה.
   חומר שקוף לא מתאחד, כי סדר הציור שלו נקבע לפי המרחק של כל חלק */
function mergeParts(g) {
  const by = new Map();
  g.children.forEach(o => {
    if (!o.isMesh || o.isInstancedMesh || o.children.length || Array.isArray(o.material) || o.material.transparent || !o.visible) return;
    const k = [o.material.uuid, o.castShadow, o.receiveShadow, !!o.geometry.index].join(); by.has(k) ? by.get(k).push(o) : by.set(k, [o]);
  });
  by.forEach(list => {
    if (list.length < 2) return;
    const geos = list.map(o => { o.updateMatrix(); return o.geometry.applyMatrix4(o.matrix); }), geo = mergeGeometries(geos);
    const m = new THREE.Mesh(geo, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow;
    list.forEach(o => { g.remove(o); o.geometry.dispose(); }); g.add(m);
  });
  return g;
}
/* כל פריט נבנה פעם אחת לכל דגם ומידה, וכל המופעים שלו (18 כיסאות, למשל) משתמשים באותה גאומטריה ובאותן תמונות.
   הגובה על הקיר (z) הוא היסט בלבד, ולכן פריט שנגרר לאורך הקיר או לגובה לא נבנה מחדש */
const templates = new Map(), TPL_MAX = 300;
const LOOKS_BY_ID = { panel: 1, pouf: 1 }; // הלוח הראשי וצבע הפוף נקבעים לפי ה-id
const THEMED = { rug: 1, pouf: 1, legotable: 1, shade: 1, shelf: 1, inventors: 1, blueprints: 1 }; // צבעים מהפלטה. שטיח הלגו גם נחתך לפי המקום בחדר
function itemKey(it, room) {
  const { id, x, y, rot, wall, group, z, ...rest } = it;
  const type = C[it.code].type;
  return JSON.stringify([type === 'model' ? [!!(glbs.get(C[it.code].glb) || {}).g, room && room.H] : 0, LOOKS_BY_ID[type] ? id : 0, THEMED[type] ? theme : 0, type === 'panel' ? peg : 0, type === 'cnc' ? theme.letters || theme.bright || 0 : type === 'legotable' && room ? [x, y, rot || 0, room.L, room.W] : 0, z == null, Object.keys(rest).sort().map(k => [k, rest[k]])]);
}
function itemMesh(it, room) {
  const key = itemKey(it, room); let t = templates.get(key);
  if (!t) {
    if (templates.size >= TPL_MAX) { const k0 = templates.keys().next().value; templates.get(k0).g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); templates.delete(k0); }
    templates.set(key, t = { g: mergeParts(buildItem(it, room)), z: it.z });
  }
  const g = t.g.clone(); g.userData.key = key; g.userData.z0 = t.z; return g;
}
function placeMesh(g, it) {
  g.position.copy(P(it.x, it.y, it.z != null ? it.z - g.userData.z0 : 0)); g.rotation.y = Math.PI - (it.rot || 0) * Math.PI / 180;
  g.userData.itemId = it.id; g.userData.sign = isSign(it); return g;
}

/* נוף מחוץ לחלון (אייל 23.12: חלונות בגודל אמיתי ואור טבעי): שמיים בהירים, קו עצים ודשא, מעט חשוף מדי כמו בצילום פנים אמיתי */
let outTexC = null;
function outsideTex() {
  if (outTexC) return outTexC;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 170); sky.addColorStop(0, '#bcd9f2'); sky.addColorStop(1, '#eef6fb'); g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.filter = 'blur(5px) saturate(0.75)';
  for (let i = 0; i < 70; i++) { const x = rnd() * 512, r = 18 + rnd() * 34, y = 150 + rnd() * 25; g.fillStyle = `rgba(${90 + rnd() * 40 | 0},${130 + rnd() * 40 | 0},${80 + rnd() * 30 | 0},.9)`; g.beginPath(); g.arc(x, y - r * 0.6, r, 0, 7); g.fill(); }
  g.fillStyle = '#b9cf9e'; g.fillRect(0, 196, 512, 60); g.filter = 'none'; g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(0, 0, 512, 256);
  outTexC = new THREE.CanvasTexture(c); outTexC.colorSpace = THREE.SRGBColorSpace; return outTexC;
}
/* קיר עם פתחים אמיתיים לחלונות: כך אור השמש נכנס רק דרך החלונות ומצייר כתמי אור על הרצפה */
// notches = מחיצות נמוכות: שם הקיר נגמר בגובה v ומעליו פתוח
function wallGeometry(len, H, holes, notches) {
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(len, 0); let top = H;
  const go = (u, v) => sh.lineTo(u, v), ns = (notches || []).map(n => ({ u0: Math.max(0, n.u0), u1: Math.min(len, n.u1), v: Math.min(H, Math.max(0.002, n.v)) })).filter(n => n.u1 - n.u0 > 0.02).sort((a, b) => b.u1 - a.u1);
  go(len, ns.length && ns[0].u1 >= len - 0.001 ? ns[0].v : H); ns.forEach(n => { if (n.u1 < len - 0.001) { go(n.u1, H); go(n.u1, n.v); } go(n.u0, n.v); if (n.u0 > 0.001) go(n.u0, H); top = n.u0 > 0.001 ? H : n.v; });
  go(0, top); sh.lineTo(0, 0);
  holes.forEach(h => { const u0 = Math.max(0.03, h.u0), u1 = Math.min(len - 0.03, h.u1), v0 = Math.max(0.03, h.v0), v1 = Math.min(H - 0.03, h.v1); if (u1 - u0 < 0.05 || v1 - v0 < 0.05) return;
    const hp = new THREE.Path(); hp.moveTo(u0, v0); hp.lineTo(u0, v1); hp.lineTo(u1, v1); hp.lineTo(u1, v0); hp.lineTo(u0, v0); sh.holes.push(hp); });
  return new THREE.ShapeGeometry(sh);
}
// מטריצה מקואורדינטות הקיר (u לאורך הקיר, v גובה, w פנימה) לעולם
function wallBasis(f, len) {
  const d = new THREE.Vector3(f.dir[0], 0, -f.dir[1]), n = new THREE.Vector3(f.n[0], 0, -f.n[1]), up = new THREE.Vector3(0, 1, 0);
  const flip = new THREE.Vector3().crossVectors(d, up).dot(n) < 0;
  const X = flip ? d.clone().negate() : d, o = P(f.o[0], f.o[1], 0); if (flip) o.add(d.clone().multiplyScalar(len));
  const m = new THREE.Matrix4().makeBasis(X, up, n).setPosition(o);
  return { m, u: t => flip ? len - t : t };
}
function wallFrame(room, wall) {
  // מחזיר מיקום ההתחלה של הקיר בתלת-ממד ווקטור לאורכו ונורמל פנימה
  const L = room.L, W = room.W;
  return {
    S: { o: [0, 0], dir: [1, 0], n: [0, 1] }, N: { o: [0, W], dir: [1, 0], n: [0, -1] },
    W: { o: [0, 0], dir: [0, 1], n: [1, 0] }, E: { o: [L, 0], dir: [0, 1], n: [-1, 0] }
  }[wall];
}
const P = (x, y, h) => new THREE.Vector3(x, h || 0, -y);

/* מנוע הציור (הקשר WebGL, התוכניות המהודרות, הסביבה ומעבר האיכות) נשמר בין כניסות לתלת-ממד.
   ההידור בכרטיס המסך הוא החלק האיטי בפתיחה, ולכן הוא קורה פעם אחת ולא בכל מעבר בין שלבים */
let spare = null;
function takeEngine() {
  const e = spare; spare = null;
  if (e && !e.renderer.getContext().isContextLost()) return e;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), pmrem = new THREE.PMREMGenerator(renderer);
  return { renderer, env: pmrem.fromScene(new RoomEnvironment(), 0.04).texture, pmrem, hq: null };
}
function giveEngine(e) {
  if (!spare && !e.renderer.getContext().isContextLost()) { spare = e; return; }
  if (e.hq) e.hq.composer.dispose(); e.pmrem.dispose(); e.renderer.dispose(); e.renderer.forceContextLoss();
}
const floorMats = new Map();

export function createScene(host) {
  const engine = takeEngine(), renderer = engine.renderer, fullRatio = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(fullRatio);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  // עטיפה חדשה לכל סצנה: המאזינים של העכבר יושבים עליה ונעלמים איתה, גם כשהקנבס עצמו ממוחזר
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const el = document.createElement('div'); el.style.cssText = 'position:absolute;inset:0;touch-action:none';
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'; el.appendChild(renderer.domElement); host.appendChild(el);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe6ea);
  const camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 100);
  const controls = new OrbitControls(camera, el); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - 0.04; controls.minDistance = 0.5; controls.maxDistance = 30;
  // תאורה ריאליסטית: סביבת חדר (השתקפויות ואור עקיף) + שמש רכה מהחלון
  scene.environment = engine.env; scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc0, 0.75));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.02;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -6; sun.shadow.camera.right = sun.shadow.camera.top = 6; sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);
  let roomGroup = new THREE.Group(); scene.add(roomGroup);
  let backs = new Set(), mode = 'orbit', photoCam = null, room0 = null, cw0 = null, groups = {}, wallMeshes = [], frontMeshes = [], items0 = [];

  function resize() {
    const r = host.getBoundingClientRect(); if (!r.width) return;
    renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); if (composer) composer.setSize(r.width, r.height); invalidate(false);
  }
  const ro = new ResizeObserver(resize); ro.observe(host);
  let alive = true;
  // רינדור לפי דרישה: מציירים רק כשמשהו השתנה (מצלמה, פריט, גודל), לא 60 פעם בשנייה.
  // בזמן תנועה: רינדור מהיר. כשהתמונה נעצרת: מעבר איכות עם הצללה סביבתית (GTAO) בפינות ומתחת לרהיטים
  let dirty = true, shadowDirty = true, hqDone = false, lastChange = 0, onFrame = null;
  const invalidate = (sh) => { dirty = true; hqDone = false; lastChange = performance.now(); if (sh !== false) shadowDirty = true; };
  controls.addEventListener('change', () => invalidate(false));
  let composer = null;
  function hqRender() {
    try {
      if (!composer) {
        const sz = renderer.getSize(new THREE.Vector2());
        if (!engine.hq) {
          const c = new EffectComposer(renderer), rp = new RenderPass(scene, camera), gtao = new GTAOPass(scene, camera, sz.x, sz.y);
          gtao.blendIntensity = 1;
          gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1, scale: 1 }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
          c.addPass(rp); c.addPass(gtao); c.addPass(new OutputPass()); engine.hq = { composer: c, rp, gtao };
        }
        const h = engine.hq; h.rp.scene = h.gtao.scene = scene; h.rp.camera = h.gtao.camera = camera; composer = h.composer;
        composer.setPixelRatio(fullRatio); composer.setSize(sz.x, sz.y);
      }
      composer.render(); return true;
    } catch (e) { console.warn('GTAO off', e); composer = false; engine.hq = null; return false; }
  }
  // מחשב חלש: אם הפריימים בזמן תנועה איטיים, מציירים בתנועה ברזולוציה נמוכה יותר, וחוזרים לחדות מלאה כשנעצרים
  let lastFrame = 0, slow = 0, low = false;
  const setLow = v => { if (low === v) return; low = v; renderer.setPixelRatio(v ? Math.max(0.75, fullRatio * 0.55) : fullRatio); };
  (function loop() {
    if (!alive) return;
    if (!host.isConnected) { dispose(); return; } // המסך הוחלף בלי סגירה מסודרת: לא ממשיכים לצייר ברקע
    requestAnimationFrame(loop);
    const now = performance.now();
    if (mode === 'orbit') controls.update();
    if (dirty) {
      const dt = now - lastFrame; if (lastFrame && dt < 1000) { slow = slow * 0.8 + dt * 0.2; if (slow > 45) setLow(true); }
      lastFrame = now;
      hideBacks(); dirty = false; renderer.shadowMap.needsUpdate = shadowDirty; shadowDirty = false;
      renderer.render(scene, camera); if (onFrame) onFrame();
    } else {
      lastFrame = 0;
      if (!hqDone && now - lastChange > (low ? 400 : 220)) { hqDone = true; const was = low; setLow(false); slow = 0; if (composer === false || !hqRender()) { if (was) renderer.render(scene, camera); } }
    }
  })();
  const wake = () => invalidate(false); live.add(wake);
  function dispose() {
    if (!alive) return; alive = false; live.delete(wake); ro.disconnect(); controls.dispose(); sun.dispose(); clearShell(); el.remove(); giveEngine(engine);
  }
  // רק מעטפת החדר (קירות, פתחים, פנלים) נבנית מחדש ונמחקת מהזיכרון. הרהיטים משותפים ונשמרים
  function clearShell() { const own = new Set(Object.values(groups)); roomGroup.children.forEach(o => { if (!own.has(o)) o.traverse(m => { if (m.isMesh) m.geometry.dispose(); }); }); }

  function update(room, items, centralWall, look, pegs) {
    peg = pegs || E.PEG_GROUPS;
    theme = E.themeOf(look);
    const lk = E.lookOf(look); lk.accentWall = E.accentWallOf(room, items, centralWall, lk); const col = k => new THREE.Color((E.PALETTE[lk[k]] || [lk[k]])[0]).getHex();
    room0 = room; cw0 = centralWall; items0 = items;
    clearShell(); scene.remove(roomGroup); roomGroup = new THREE.Group(); scene.add(roomGroup); groups = {}; wallMeshes = []; frontMeshes = [];
    const L = room.L, W = room.W, H = room.H || 2.8;
    // רצפה ותקרה. בפינה פתוחה הן נמשכות 2.6 מ׳ לתוך הגן, כדי שיראו שזה חלק מחלל גדול ולא חדר סגור
    const lowOn = w => (room.openings || []).some(o => o.wall === w && o.type === 'low'), passOn = w => (room.openings || []).some(o => o.wall === w && E.isPass(o)), beyond = w => E.isOpen(room, w) || lowOn(w) || passOn(w); // מעל מחיצה נמוכה רואים את המשך הגן
    const niche = (room.open || []).length === 1 ? room.open[0] : null, latX = niche === 'N' || niche === 'S', latY = niche === 'E' || niche === 'W'; // נישה: הקירות נגמרים בחזית, ומשני צידיה ממשיך הקיר של הגן
    const op = w => beyond(w) ? EXT : 0, fx0 = latX ? -EXT : -op('W'), fx1 = latX ? L + EXT : L + op('E'), fy0 = latY ? -EXT : -op('S'), fy1 = latY ? W + EXT : W + op('N'), FL = fx1 - fx0, FW = fy1 - fy0, fcx = (fx0 + fx1) / 2, fcy = (fy0 + fy1) / 2;
    const fk = [lk.floor, room.tile, FL, FW].join(); let fm = floorMats.get(fk);
    if (!fm) {
    fm = new THREE.MeshStandardMaterial({ map: lk.floor === 'terrazzo' ? terrazzoTex(room.tile || 0.3, FL, FW, E.FLOORS.terrazzo[0]) : floorTex(lk.floor === 'tile' ? (room.tile || 0.6) : 0.3, FL, FW, (E.FLOORS[lk.floor] || E.FLOORS.tile)[0]), roughness: 0.55 });
    if (lk.floor === 'wood' && photoTex.planks) { const t = photoTex.planks.clone(); t.repeat.set(FL / TEX_M.planks, FW / TEX_M.planks); fm.map = t; fm.color.set((E.FLOORS.wood || E.FLOORS.tile)[0]); fm.roughness = 0.5; } // פרקט מצולם, בגוון מהבנק
    if (floorMats.size > 12) { const k0 = floorMats.keys().next().value, m0 = floorMats.get(k0); m0.map.dispose(); m0.dispose(); floorMats.delete(k0); }
    floorMats.set(fk, fm);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FL, FW), fm); floor.rotation.x = -Math.PI / 2; floor.position.set(fcx, 0, -fcy); floor.receiveShadow = true; roomGroup.add(floor);
    if (E.WALLS.some(beyond)) { // למבט הכולל: רק הרצפה של המרחב עצמו, בלי ההמשך אל תוך הגן, עם אותם אריחים בדיוק
      const g = new THREE.PlaneGeometry(L, W), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * L - fx0) / FL, (uv.getY(i) * W - fy0) / FW);
      const own = new THREE.Mesh(g, fm); own.rotation.x = -Math.PI / 2; own.position.set(L / 2, 0, -W / 2); own.receiveShadow = true; own.visible = false; own.userData.own = true; floor.userData.ext = true; roomGroup.add(own);
      // קיר שיורד במבט מלמעלה משאיר שוליים נמוכים, כדי שיראו איפה הקיר ואיפה המעבר (נישה ולא שטח פתוח)
      const tm = new THREE.MeshStandardMaterial({ color: '#e9e5dc', roughness: 0.9 });
      E.WALLS.forEach(w => { const len = E.wallLen(room, w), ops = (room.openings || []).filter(o => o.wall === w); let seg;
        if (E.isOpen(room, w)) seg = ops.filter(o => o.type === 'wall').map(o => [o.offset, o.offset + o.width]);
        else { seg = []; let cur = 0; ops.filter(E.isPass).sort((x, y) => x.offset - y.offset).concat([{ offset: len, width: 0 }]).forEach(o => { if (o.offset - cur > 0.05) seg.push([cur, o.offset]); cur = Math.max(cur, o.offset + o.width); }); }
        seg.forEach(([a0, b0]) => { const h = w === 'S' || w === 'N', m = new THREE.Mesh(h ? new THREE.BoxGeometry(b0 - a0, 0.12, 0.1) : new THREE.BoxGeometry(0.1, 0.12, b0 - a0), tm), c = (a0 + b0) / 2; m.position.set(h ? c : w === 'W' ? -0.05 : L + 0.05, 0.06, h ? (w === 'S' ? 0.05 : -W - 0.05) : -c); m.castShadow = m.receiveShadow = true; m.visible = false; m.userData.trace = w; roomGroup.add(m); }); });
    }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L, W), mat(0xffffff, { emissive: 0xe8e8e8, emissiveIntensity: 0.6 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(L / 2, H, -W / 2); ceil.material.shadowSide = THREE.DoubleSide; ceil.castShadow = !E.WALLS.some(beyond); ceil.userData.top = true; roomGroup.add(ceil);
    if (E.WALLS.some(beyond)) { const c2 = new THREE.Mesh(new THREE.PlaneGeometry(FL, FW), ceil.material); c2.rotation.x = Math.PI / 2; c2.position.set(fcx, H + 0.01, -fcy); c2.userData.top = c2.userData.ext = true; roomGroup.add(c2); }
    // קירות (פונים פנימה, כך שבמבט מבחוץ הם שקופים)
    const bright = (cl, k) => theme.bright ? { emissive: cl, emissiveIntensity: k || theme.bright } : {}; // פלטות הגן: הצבע נשאר נקי ובהיר ולא נהיה זיתי או אפור בצל
    E.WALLS.forEach(wl => {
      if (E.isOpen(room, wl)) return;
      const n0 = roomGroup.children.length;
      const f = wallFrame(room, wl), len = E.wallLen(room, wl);
      const wb = wallBasis(f, len), wins = (room.openings || []).filter(o => o.wall === wl && o.type === 'window');
      const holes = wins.map(o => { const a = wb.u(o.offset), b = wb.u(o.offset + o.width); return { u0: Math.min(a, b), u1: Math.max(a, b), v0: o.sill || 0, v1: (o.sill || 0) + (o.height || 1.2) }; });
      const wc = wl === centralWall ? col('central') : wl === lk.accentWall ? col('accent') : col('wall'), wm = mat(wc, bright(wc, wl === centralWall && theme.bright / 3)); wm.shadowSide = THREE.DoubleSide;
      const m = new THREE.Mesh(wallGeometry(len, H, holes, (room.openings || []).filter(o => o.wall === wl && (o.type === 'low' || E.isPass(o))).map(o => { const a = wb.u(o.offset), b = wb.u(o.offset + o.width); return { u0: Math.min(a, b), u1: Math.max(a, b), v: o.type === 'low' ? o.sill || 1.2 : 0.002 }; })), wm);
      m.applyMatrix4(wb.m); m.receiveShadow = true; m.castShadow = true; m.userData.wall = wl; wallMeshes.push(m); roomGroup.add(m);
      const inW = new THREE.Vector3(f.n[0], 0, -f.n[1]), along = new THREE.Vector3(f.dir[0], 0, -f.dir[1]);
      const at = (t, z, w) => P(f.o[0] + f.dir[0] * t + f.n[0] * w, f.o[1] + f.dir[1] * t + f.n[1] * w, z);
      const face = (obj, c) => { obj.position.copy(c); obj.lookAt(c.clone().add(inW)); };
      // הקיר נמשך אל תוך הגן, בצבע הכללי: הצבע והציור מסמנים איפה הפינה
      (wl === 'S' || wl === 'N' ? ['W', 'E'] : ['S', 'N']).forEach((side, k) => { if (!beyond(side) || lowOn(wl) || niche) return;
        const x = new THREE.Mesh(new THREE.PlaneGeometry(EXT, H), mat(col('wall'), bright(col('wall')))); face(x, at(k ? len + EXT / 2 : -EXT / 2, H / 2, 0)); x.receiveShadow = true; x.userData.ext = true; roomGroup.add(x); });
      const rug = (items || []).find(o => o.id === 'rug');
      if (theme.hills && wl === centralWall && !wins.length) { // גבעות, שמש ועננים על קיר הכוח בגן. בקיר עם מעבר: רק בקטע הארוך, כדי שהציור לא ירחף בפתח
        const full = len, seg = (room.openings || []).filter(o => o.wall === wl && E.isPass(o)).sort((a, b) => a.offset - b.offset).concat([{ offset: full, width: 0 }]).reduce((a, o) => ({ c: o.offset + o.width, b: o.offset - a.c > a.b[1] ? [a.c, o.offset - a.c] : a.b }), { c: 0, b: [0, 0] }).b;
        { const len = seg[1];
        const paint = (sh, t, z, cl, k) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 32), mat(cl, Object.assign({ roughness: 0.9 }, bright(cl)))); face(m, at(seg[0] + t, z, 0.002 + k * 0.0015)); m.receiveShadow = true; roomGroup.add(m); };
        const disc = q => { const sh = new THREE.Shape(); sh.absarc(0, 0, q, 0, Math.PI * 2); return sh; };
        const hill = (hw, hh) => { const sh = new THREE.Shape(); sh.moveTo(-hw, 0); for (let i = 1; i <= 40; i++) { const u = -1 + i / 20; sh.lineTo(u * hw, hh * Math.pow(1 - u * u, 0.6)); } sh.closePath(); return sh; };
        const tEdge = f.dir[0] - f.dir[1] >= 0 ? 0 : len; // קצה קבוע, לא חשוב איזה: הציור סימטרי
        paint(disc(Math.min(0.4, len * 0.07)), Math.abs(tEdge - len * 0.09), H - 0.55, hexN(theme.hills[2]), 0);
        paint(hill(len * 0.32, H * 0.76), len * 0.68, 0, hexN(theme.hills[1]), 1); paint(hill(len * 0.33, H * 0.82), len * 0.33, 0, hexN(theme.hills[0]), 2);
        [[0.86, 0.34, 0.15], [0.93, 0.6, 0.1]].forEach(([k, dz, q]) => [[-1.1, 0, 0.8], [0, 0.25, 1.1], [1.1, 0, 0.8]].forEach(([dx, dy, s]) => paint(disc(q * s), Math.abs(tEdge - len * k) + dx * q, H - dz + dy * q, 0xfdf9f2, 3)));
        }
      }
      if (rug && wl === lk.accentWall && !lowOn(wl) && (!E.isCorner(room) || rug.wall === wl)) { // ציור קיר: שלוש קשתות חרדל, אפרסק וקרם מאחורי הפינה הרכה
        const tc = (rug.x - f.o[0]) * f.dir[0] + (rug.y - f.o[1]) * f.dir[1];
        [[0.75, 1.5, hexN(theme.mural[0]), -0.35], [0.65, 1.25, hexN(theme.mural[1]), 0.15], [0.55, 1.0, hexN(theme.mural[2]), 0.6]].forEach(([r, hh, cl, dx], i) => {
          const c0 = Math.max(r, Math.min(len - r, tc + dx)), over = wins.filter(o => o.offset < c0 + r && o.offset + o.width > c0 - r).map(o => (o.sill || 0) - 0.24); // הציור נגמר מתחת לאדן ולא עולה על הזכוכית
          if (over.length) { const top = Math.min(...over) * (1 - i * 0.14); if (top < 0.3) return; if (top < hh) { hh = top; r = Math.min(r, hh); } }
          const sh = new THREE.Shape(); sh.moveTo(-r, 0); sh.lineTo(-r, hh - r); sh.absarc(0, hh - r, r, Math.PI, 0, true); sh.lineTo(r, 0); sh.closePath();
          const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), mat(cl, { roughness: 0.9 })); face(m, at(Math.max(r, Math.min(len - r, tc + dx)), 0.12, 0.004 + i * 0.002)); m.receiveShadow = true; roomGroup.add(m);
        });
      }
      if (wins.length) { // נוף בחוץ, 4 מ׳ מהקיר, פונה פנימה (מבחוץ שקוף, כך שמבט-על לא נחסם)
        const bd = new THREE.Mesh(new THREE.PlaneGeometry(len + 10, H + 4), new THREE.MeshBasicMaterial({ map: outsideTex(), toneMapped: false, color: 0xffffff }));
        face(bd, at(len / 2, H / 2 + 0.6, -4)); bd.visible = mode === 'photo'; bd.userData.outside = true; roomGroup.add(bd);
      }
      (room.openings || []).filter(o => o.wall === wl).forEach(o => {
        const oh = o.height || (o.type === 'door' ? 2.1 : 1.2), z0 = o.sill || 0, dep = o.depth || 0, t = o.offset + o.width / 2;
        if (o.type === 'low') { // הקצה העליון של המחיצה
          const cap = new THREE.Mesh(new THREE.BoxGeometry(o.width, 0.04, 0.14), mat(0xe9e6df, { roughness: 0.5 })); cap.castShadow = cap.receiveShadow = true; face(cap, at(t, z0 - 0.02, -0.05)); roomGroup.add(cap); return;
        }
        if (E.isPass(o)) { // מעבר פתוח: עובי הקיר משני הצדדים, ומאחוריו הקיר הרחוק של הגן
          const rv = mat(0xf1eee8), H1 = room.H || 2.8; [-1, 1].forEach(k => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.02, H1, 0.14), rv); r.castShadow = r.receiveShadow = true; face(r, at(t + k * (o.width / 2 + 0.01), H1 / 2, -0.07)); roomGroup.add(r); });
          const far = new THREE.Mesh(new THREE.PlaneGeometry(len + 2 * EXT, H1), mat(0xe9e5dc, { emissive: 0xe9e5dc, emissiveIntensity: 0.12 })); face(far, at(len / 2, H1 / 2, -EXT + 0.02)); far.userData.ext = true; roomGroup.add(far); return;
        }
        if (o.type === 'window') {
          const fw = 0.05, fd = 0.07, alu = mat(0xf3f4f2, { roughness: 0.35, metalness: 0.2 }), rv = mat(0xf1eee8);
          // עובי הקיר (25 ס״מ) סביב הפתח, אדן פנימי, מסגרת אלומיניום ומחיצות כל ~1 מ׳, וזכוכית
          const reveal = (w, h, dt, dz) => { const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), rv); r.castShadow = r.receiveShadow = true; face(r, at(t + dt, z0 + oh / 2 + dz, -0.125)); roomGroup.add(r); };
          reveal(o.width + 0.04, 0.02, 0, oh / 2 + 0.01); reveal(o.width + 0.04, 0.02, 0, -oh / 2 - 0.01); reveal(0.02, oh, o.width / 2 + 0.01, 0); reveal(0.02, oh, -o.width / 2 - 0.01, 0);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(o.width + 0.12, 0.03, 0.2), mat(0xe9e6df, { roughness: 0.3 })); sill.castShadow = sill.receiveShadow = true; face(sill, at(t, z0 - 0.015, 0.06)); roomGroup.add(sill);
          const bar = (w, h, dt, dz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, fd), alu); b.castShadow = true; face(b, at(t + dt, z0 + oh / 2 + dz, -0.12)); roomGroup.add(b); };
          bar(o.width, fw, 0, oh / 2 - fw / 2); bar(o.width, fw, 0, -oh / 2 + fw / 2); bar(fw, oh, o.width / 2 - fw / 2, 0); bar(fw, oh, -o.width / 2 + fw / 2, 0);
          const nP = Math.max(1, Math.round(o.width / 1.0)); for (let i = 1; i < nP; i++) bar(fw * 0.8, oh, -o.width / 2 + o.width * i / nP, 0);
          if (oh > 1.6) bar(o.width, fw * 0.8, 0, oh / 2 - 0.45); // כנף עליונה
          const gl = new THREE.Mesh(new THREE.PlaneGeometry(o.width, oh), new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.1, depthWrite: false }));
          face(gl, at(t, z0 + oh / 2, -0.12)); roomGroup.add(gl);
          return;
        }
        const col2 = o.type === 'door' ? 0x8b6a4a : /לוח|board/i.test(o.label || '') ? 0xffffff : 0xe5e7eb;
        const c = at(t, z0 + oh / 2, dep / 2 + 0.01);
        const g = dep > 0.02 ? new THREE.BoxGeometry(o.width, oh, dep) : new THREE.PlaneGeometry(o.width, oh);
        const om = new THREE.Mesh(g, mat(col2)); face(om, c); roomGroup.add(om);
        if (o.type === 'door') { const fr = new THREE.Mesh(new THREE.PlaneGeometry(o.width + 0.08, oh + 0.08), mat(0xffffff)); face(fr, c.clone().add(inW.clone().multiplyScalar(-0.004))); roomGroup.add(fr); }
      });
      roomGroup.children.slice(n0).forEach(o => { o.userData.side = wl; });
    });
    // גבולות המרחב: עובי הקירות בקצה הפתוח, מחיצה וקטעי קיר על הצד הפתוח, ובמבט החופשי גם קו מתאר לכל קיר (אייל 30.12: "אין את גבולות הנישה")
    E.WALLS.forEach(wl => {
      const f = wallFrame(room, wl), len = E.wallLen(room, wl), out = new THREE.Vector3(-f.n[0], 0, f.n[1]), TH = 0.12;
      const at = (t, z, w) => P(f.o[0] + f.dir[0] * t + f.n[0] * w, f.o[1] + f.dir[1] * t + f.n[1] * w, z);
      const box = (t0, t1, z0, z1, mt, u, w0, th) => { const b = new THREE.Mesh(new THREE.BoxGeometry(t1 - t0, z1 - z0, th || TH), mt); const c = at((t0 + t1) / 2, (z0 + z1) / 2, w0 == null ? -TH / 2 : w0); b.position.copy(c); b.lookAt(c.clone().sub(out)); b.receiveShadow = true; Object.assign(b.userData, u); roomGroup.add(b); return b; };
      const wm = mat(0xf1eee8), line = mat(0x4b5f73), adj = wl === 'S' || wl === 'N' ? ['W', 'E'] : ['S', 'N'];
      if (!E.isOpen(room, wl)) {
        adj.forEach((s, k) => { if (E.isOpen(room, s)) box(k ? len - 0.012 : 0, k ? len : 0.012, 0, H, wm, { side: wl }); });
        box(0, len, -0.04, -0.002, line, { edge: true }); if (!lowOn(wl)) box(0, len, H + 0.002, H + 0.04, line, { edge: true });
        return;
      }
      E.openGaps(room, wl).forEach(q => box(q[0], q[1], 0.002, 0.014, mat(0x0f766e, { emissive: 0x0f766e, emissiveIntensity: 0.35 }), { edge: true }, 0, 0.14)); // סף הפתח, בולט כדי שיראו איפה הנישה פתוחה
      (room.openings || []).filter(o => o.wall === wl && E.isBorder(o)).forEach(o => {
        const t1 = Math.min(len, o.offset + o.width), key = { front: wl };
        if (o.type === 'low') { // קיר אטום בצבע נפרד ומדף עליון רחב, שיראו אותו מיד (אייל 2.1.2027: "אני לא רואה בהדמיה חצי קיר")
          const z = o.sill || 1.2, b = box(o.offset, t1, 0, z - 0.05, mat(0xc0b3a3, { emissive: 0xc0b3a3, emissiveIntensity: 0.08 }), key), cap = box(o.offset - (o.offset > 0.02 ? 0.03 : 0), t1, z - 0.05, z, mat(0xf3eee4, { roughness: 0.45 }), key, null, 0.24);
          [b, cap].forEach(m => { m.castShadow = true; m.userData.low = wl; }); frontMeshes.push(b); return;
        }
        // קטע קיר מלא: פונה פנימה, ומבחוץ שקוף כמו שאר הקירות
        const m = new THREE.Mesh(new THREE.PlaneGeometry(t1 - o.offset, H), mat(col('wall'), bright(col('wall')))), c = at((o.offset + t1) / 2, H / 2, 0); m.position.copy(c); m.lookAt(c.clone().sub(out)); m.receiveShadow = true; Object.assign(m.userData, key); roomGroup.add(m); frontMeshes.push(m);
        [o.offset, t1 - 0.012].forEach(t => box(t, t + 0.012, 0, H, wm, key)); box(o.offset, t1, -0.04, -0.002, line, { edge: true }); box(o.offset, t1, H + 0.002, H + 0.04, line, { edge: true });
      });
      if (niche) { // מה שמעבר לחזית, רק במבט מגובה עין: הקיר של הגן משני צידי הנישה (פונה החוצה), וקיר רחוק
        const pl = (t, w, cx, inward) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat(0xf1eee8, { emissive: 0xf1eee8, emissiveIntensity: 0.15 })), c = at(t, H / 2, cx); m.position.copy(c); m.lookAt(inward ? c.clone().sub(out) : c.clone().add(out)); m.receiveShadow = true; m.userData.ext = true; roomGroup.add(m); };
        // קיר צמוד עם חלון הוא קיר חוץ, ולכן הוא ממשיך ישר אל מעבר לצד הפתוח, עם חלון נוסף, כמו בתמונה של גן דרור
        const ends = wl === 'N' || wl === 'S' ? ['W', 'E'] : ['S', 'N'];
        ends.forEach((a, k) => {
          const win = (room.openings || []).find(o => o.wall === a && o.type === 'window'); if (!win) { pl(k ? len + TH + EXT / 2 : -TH - EXT / 2, EXT, 0, false); return; }
          const t0 = k ? len : 0, sg = k ? -1 : 1, side = (d, ww, z, h, cl, em, off) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(ww, h), mat(cl, { emissive: cl, emissiveIntensity: em })), c = at(t0 + sg * off, z, -d); m.position.copy(c); m.lookAt(at(t0 + sg * (off + 1), z, -d)); m.userData.ext = true; roomGroup.add(m); };
          const zc = (win.sill || 1) + win.height / 2, W2 = EXT - 0.55;
          side(EXT / 2, EXT, H / 2, H, 0xe4e0d8, 0.1, 0); side(EXT / 2, W2, zc, win.height, 0x6f7f7a, 0.1, 0.01);
          [-1, 0, 1].forEach(q => side(EXT / 2 + q * W2 / 3, W2 / 3 - 0.07, zc, win.height - 0.12, 0xeaf4f8, 0.9, 0.02));
        });
        pl(len / 2, len + 2 * EXT, -EXT, true);
        // מה שרואים דרך הצד הפתוח חייב להיראות רחוק: קיר כהה יותר עם חלון רחב, ולא משטח בצבע הקיר (אייל 2.1.2027: "כל הצד הימני פתוח, אבל לא רואים את זה")
        const far = (t, w, z, h, cl, k, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(cl, { emissive: cl, emissiveIntensity: k })), c = at(t, z, d); m.position.copy(c); m.lookAt(c.clone().sub(out)); m.userData.ext = true; roomGroup.add(m); };
        far(len / 2, len + 2 * EXT, H / 2, H, 0xc9c3b8, 0.05, -EXT + 0.01);
        for (let t = -EXT + 0.9; t < len + EXT - 0.5; t += 2) { far(t, 1.5, 1.65, 1.2, 0x7d8a86, 0.1, -EXT + 0.02); [-0.35, 0.35].forEach(d => far(t + d, 0.64, 1.65, 1.08, 0xeaf4f8, 0.9, -EXT + 0.03)); }
        [-EXT, len + EXT].forEach((t, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(EXT, H), mat(0xf1eee8, { emissive: 0xf1eee8, emissiveIntensity: 0.15 })), c = at(t, H / 2, -EXT / 2); m.position.copy(c); m.lookAt(at(t + (k ? -1 : 1), H / 2, -EXT / 2)); m.userData.ext = true; roomGroup.add(m); });
      }
    });
    // פנלים לבנים בתחתית הקירות (בלי מעברי דלת) ופנלי תאורה בתקרה, לפרטים שהעין מצפה לראות בחדר אמיתי
    E.WALLS.forEach(wl => {
      const f = wallFrame(room, wl);
      E.freeSegments(room, wl, 0.1).forEach(sg => {
        const len = sg[1] - sg[0], t = (sg[0] + sg[1]) / 2, sk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.012), mat(0xf4f1ec, { roughness: 0.5 }));
        const c = P(f.o[0] + f.dir[0] * t + f.n[0] * 0.006, f.o[1] + f.dir[1] * t + f.n[1] * 0.006, 0.04);
        sk.position.copy(c); sk.lookAt(c.clone().add(new THREE.Vector3(f.n[0], 0, -f.n[1]))); sk.receiveShadow = true; sk.userData.side = wl; roomGroup.add(sk);
      });
    });
    if (theme.neutral) { // תיכון: פסי תאורה כהים וצרים, כמו בהדמיה שאייל אהב (29.12)
      const lx = L >= W, len = Math.min(1.5, (lx ? L : W) / 3), n1 = Math.max(1, Math.round((lx ? L : W) / 2.6)), n2 = Math.max(1, Math.round((lx ? W : L) / 2.2));
      for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
        const x = lx ? L * (i + 0.5) / n1 : L * (j + 0.5) / n2, y = lx ? W * (j + 0.5) / n2 : W * (i + 0.5) / n1, sz = (a, h, b) => lx ? new THREE.BoxGeometry(a, h, b) : new THREE.BoxGeometry(b, h, a);
        const hs = new THREE.Mesh(sz(len, 0.07, 0.09), mat(0x3b3937)), lt = new THREE.Mesh(sz(len - 0.03, 0.012, 0.07), mat(0xffffff, { emissive: 0xfffaf0, emissiveIntensity: 1.4 }));
        hs.position.set(x, H - 0.035, -y); lt.position.set(x, H - 0.074, -y); hs.userData.lamp = lt.userData.lamp = true; roomGroup.add(hs); roomGroup.add(lt);
      }
    } else {
    const nx = Math.max(1, Math.round(L / 2.2)), ny = Math.max(1, Math.round(W / 2.2));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), mat(0xffffff, { emissive: 0xfffaf0, emissiveIntensity: 1.4 }));
      lp.rotation.x = Math.PI / 2; lp.position.set(L * (i + 0.5) / nx, H - 0.004, -W * (j + 0.5) / ny); lp.userData.lamp = true; roomGroup.add(lp);
    }
    }
    // רהיטים
    awaitModels(items);
    items.forEach(it => {
      if (!C[it.code]) return;
      const g = placeMesh(itemMesh(it.id === 'panel' && items.some(o => o.code === 'T01') ? Object.assign({}, it, { hasT01: true }) : it, room), it); groups[it.id] = g; roomGroup.add(g);
    });
    // השמש נכנסת מהקיר עם הכי הרבה חלונות, בזווית של אור אחר הצהריים, כך שהצללים נופלים לתוך החדר
    const win = {}; (room.openings || []).filter(o => o.type === 'window').forEach(o => { win[o.wall] = (win[o.wall] || 0) + o.width; });
    const sw = Object.keys(win).sort((a, b) => win[b] - win[a])[0] || (room.open || [])[0] || 'S', sf = wallFrame(room, sw);
    const sx = L / 2 - sf.n[0] * Math.max(L, W) * 0.9 + 0.6, sy = W / 2 - sf.n[1] * Math.max(L, W) * 0.9 + 0.4;
    sun.position.copy(P(sx, sy, H + Math.max(L, W) * 0.55)); sun.target.position.set(L / 2, 0, -W / 2);
    const sc = Math.max(L, W) * 0.85; Object.assign(sun.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc }); sun.shadow.camera.updateProjectionMatrix();
    if (mode === 'orbit' && !controls._init) { controls._init = true; orbitHome(); }
    if (mode === 'photo' && photoCam) setCamera(photoCam); else showOutside(false);
    invalidate();
  }

  /* מצלמת "תמונה": x,y בתוכנית, h גובה עין, yaw (0 = מבט צפונה, 90 = מזרחה), pitch, fov אנכי */
  // הנוף מחוץ לחלונות נראה רק במבט מגובה עין; במבט-על הוא היה מסתיר את החדר
  // גם ההמשך אל תוך הגן מצויר רק שם; במבט החופשי רואים את המרחב עצמו עם קו הגבול שלו, ולא חלל גדול יותר
  function showOutside(v) { roomGroup.children.forEach(o => { const u = o.userData; if (u.outside || u.ext) o.visible = v; if (u.own || u.edge) o.visible = !v; }); }
  function setCamera(cam) {
    photoCam = Object.assign({ x: 1, y: 1, h: 1.5, yaw: 0, pitch: -5, fov: 60 }, cam);
    mode = 'photo'; hideBacks(); controls.enabled = false; showOutside(true);
    const yaw = photoCam.yaw * Math.PI / 180, pit = photoCam.pitch * Math.PI / 180;
    camera.position.copy(P(photoCam.x, photoCam.y, photoCam.h));
    camera.fov = photoCam.fov; camera.updateProjectionMatrix();
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit))));
    invalidate(false);
  }
  /* מבט כולל, כמו דגם פתוח: הקירות הקרובים (ומה שתלוי עליהם), גופי התאורה והנוף שמאחורי החלונות מוסתרים. null מחזיר הכל */
  function cutaway(walls) { // חצי קיר נשאר תמיד, גם כשהקיר הגבוה שלידו יורד
    const cut = walls || [], hung = new Set((items0 || []).filter(i => cut.includes(i.wall) && C[i.code] && (C[i.code].wallMount || C[i.code].type === 'panel')).map(i => i.id));
    roomGroup.children.forEach(o => { if (o.userData.side) o.visible = !cut.includes(o.userData.side) && !(walls && o.userData.ext); else if (o.userData.ext) o.visible = !walls; if (o.userData.own) o.visible = !!walls; if (o.userData.trace) o.visible = cut.includes(o.userData.trace); if (o.userData.front && !o.userData.low) o.visible = !cut.includes(o.userData.front); if (o.userData.lamp || o.userData.top) o.visible = !walls; if (o.userData.outside) o.visible = !walls && mode === 'photo'; });
    Object.entries(groups).forEach(([id, g]) => { g.visible = !hung.has(id) && !backs.has(id); if (walls && C[(items0.find(i => i.id === id) || {}).code] && C[items0.find(i => i.id === id).code].ceiling) g.visible = false; });
    invalidate(false);
  }
  // מבט-על מהצד שמול הקיר המרכזי, כדי שקיר הכלים ייראה מיד ולא מהגב
  /* yaw = כיוון התמונה: המבט הראשון מאותו צד כמו התמונה, כך שמה שפתוח מימין בתמונה פתוח מימין גם כאן */
  let homeYaw = null;
  function orbitHome() {
    const q = homeYaw == null ? null : ['N', 'E', 'S', 'W'][((Math.round(homeYaw / 90) % 4) + 4) % 4];
    if (q) { // תמיד מכיוון התמונה, גם כשקיר הכוח מאחורי המצלם: אחרת הצד הפתוח הוא הצד של הצופה, וקיר החלון נראה מימין (אייל 2.1.2027)
      const v = { N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] }[q], m = Math.max(room0.L, room0.W);
      camera.position.set(room0.L / 2 + v[0] * m * 1.25, 0.9 + m * 0.62, -room0.W / 2 + v[1] * m * 1.25); controls.target.set(room0.L / 2, 0.8, -room0.W / 2); return;
    }
    const L = room0.L, W = room0.W, m = Math.max(L, W), d = { N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] }[cw0] || [0, 1];
    if (E.isCorner(room0)) { // פינה: מסתכלים פנימה מהצדדים הפתוחים, בגובה נמוך יותר, כמו מתוך הגן
      let vx = 0, vz = 0; (room0.open || []).forEach(w => { vx += w === 'E' ? 1 : w === 'W' ? -1 : 0; vz += w === 'S' ? 1 : w === 'N' ? -1 : 0; }); const n = Math.hypot(vx, vz) || 1;
      camera.position.set(L / 2 + vx / n * m * 1.25, 0.9 + m * 0.62, -W / 2 + vz / n * m * 1.25); controls.target.set(L / 2, 0.8, -W / 2); return;
    }
    camera.position.set(L / 2 + d[0] * m * 0.9, m * 1.4, -W / 2 + d[1] * m * 0.9); controls.target.set(L / 2, 0.6, -W / 2);
  }
  /* מבט על: מעל מרכז החדר, הקירות והתקרה שקופים מבחוץ. צפון למעלה, כמו בתוכנית הקומה */
  function setTop() {
    if (!room0) return; const L = room0.L, W = room0.W, H = room0.H || 2.8, t = Math.tan(16 * Math.PI / 180);
    mode = 'top'; hideBacks(); controls.enabled = false; showOutside(false); camera.fov = 32; camera.updateProjectionMatrix();
    camera.position.set(L / 2, H + 1.05 * Math.max(W / 2 / t, L / 2 / t / camera.aspect), -W / 2 + 0.01); camera.lookAt(L / 2, 0, -W / 2);
    invalidate(false);
  }
  /* במבט החופשי קיר שרואים מבחוץ הוא שקוף, ולכן גם מה שתלוי עליו מוסתר: אחרת רואים את גב הלוח במקום את החדר */
  const behind = w => !!w && { N: -camera.position.z > room0.W, S: camera.position.z > 0, E: camera.position.x > room0.L, W: camera.position.x < 0 }[w];
  // רהיט גבוה שעומד על הקיר הזה (ספרייה) מסתיר את כל החדר בגב שלו, ולכן הוא שקוף: רואים שהוא שם ורואים דרכו
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x8fa3ad, transparent: true, opacity: 0.07, depthWrite: false });
  function ghost(g, on) {
    if (!!g.userData.ghost === on) return; g.userData.ghost = on;
    g.traverse(o => { if (!o.isMesh) return; if (on) { o.userData.solid = o.material; o.material = ghostMat; } else if (o.userData.solid) { o.material = o.userData.solid; delete o.userData.solid; } });
  }
  function hideBacks() {
    const now = new Set(), thru = new Set();
    if (mode === 'orbit' && room0) items0.forEach(i => { const c = C[i.code]; if (!c || !behind(i.wall)) return; if (c.wallMount || c.type === 'panel') now.add(i.id); else if (E.itemSize(i).h >= 1.1) thru.add(i.id); });
    // מי שצילם עמד עם הגב לקיר, ועכשיו עומד שם רהיט (ספרייה): המצלמה בתוכו, והדופן שלו היתה ממלאת את התמונה. הרהיט מאחורי המצלם, ולכן לא מצויר בתמונה הזו
    if (mode === 'photo' && photoCam && room0) items0.forEach(i => { const c = C[i.code]; if (!c || c.wallMount || c.type === 'panel' || E.itemSize(i).h < photoCam.h - 0.4) return; const b = E.bbox(E.footprint(i)), m = 0.12; if (photoCam.x > b.x0 - m && photoCam.x < b.x1 + m && photoCam.y > b.y0 - m && photoCam.y < b.y1 + m) now.add(i.id); });
    backs.forEach(id => { if (!now.has(id) && groups[id]) groups[id].visible = true; }); now.forEach(id => { if (groups[id]) groups[id].visible = false; }); backs = now;
    Object.entries(groups).forEach(([id, g]) => ghost(g, thru.has(id)));
    // חצי קיר הוא קיר אטום; שקוף למחצה רק כשמסתכלים מאחוריו, כדי שלא יסתיר את החדר
    roomGroup.children.forEach(o => { if (!o.userData.low) return; const t = mode === 'orbit' && behind(o.userData.low); if (o.material.transparent === t) return; o.material.transparent = t; o.material.opacity = t ? 0.35 : 1; o.material.depthWrite = !t; o.material.needsUpdate = true; });
  }
  function setOrbit(yaw) {
    homeYaw = yaw == null ? null : yaw; mode = 'orbit'; controls.enabled = true; showOutside(false); camera.fov = 50; camera.updateProjectionMatrix();
    if (room0) { orbitHome(); hideBacks(); }
    invalidate(false);
  }
  /* opts.hideSigns: שלטי CNC (כותרת, שלטי אזור, לוגו) מוסתרים רק בצילום הזה, כדי שמודל ההדמיה יקבל קיר נקי ולא ימציא עברית.
     השלטים האמיתיים מודבקים אחר כך מעל ההדמיה (signFix), מתוך צילום רגיל שבו הם גלויים */
  function snapshot(maxW, opts) { return shoot(maxW, opts).toDataURL('image/jpeg', 0.9); }
  /* כיתוב שהוא חלק מרהיט: שמות הקבוצות על לוח הכלים, הלוגו על השולחן. גם אותו המודל כותב בשגיאות (אייל 30.12: "פטעים קטנים") */
  const prints = () => { const out = []; Object.values(groups).forEach(g => { if (g.visible) g.traverse(o => { if (o.userData.print && o.visible) out.push(o); }); }); return out; };
  function shoot(maxW, opts) {
    const hid = opts && opts.hideSigns ? Object.values(groups).filter(g => g.userData.sign && g.visible).concat(prints()) : [];
    hid.forEach(g => { g.visible = false; });
    try { setLow(false); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); if (composer !== false) hqRender(); }
    finally { hid.forEach(g => { g.visible = true; }); if (hid.length) { renderer.shadowMap.needsUpdate = true; invalidate(); } }
    const src = renderer.domElement, s = Math.min(1, (maxW || 1600) / src.width);
    const c = document.createElement('canvas'); c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  /* השלטים בלבד, על רקע שקוף ובחדות מלאה: מצוירים ישר מקובצי השלטים, בלי תאורת התלת-ממד. כל שאר החדר מצויר "שקוף", כך שמה שעומד לפני שלט מסתיר אותו גם כאן */
  const facing = g => { const f = g.getWorldDirection(new THREE.Vector3()), p = g.getWorldPosition(new THREE.Vector3()); return f.dot(camera.position.clone().sub(p)) > 0; };
  function signLayer(w) {
    const signs = new Set(), h = Math.round(w / camera.aspect), undo = [], tmp = [], bg = scene.background, tm = renderer.toneMapping, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    Object.values(groups).forEach(g => { if (g.userData.sign && g.visible && facing(g)) g.traverse(o => signs.add(o)); }); // שלט שרואים מאחור לא מצויר על ההדמיה
    prints().forEach(o => { if (facing(o)) signs.add(o); });
    if (!signs.size) return null;
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType }), px = new Uint16Array(w * h * 4), hide = new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: false, blending: THREE.NoBlending, side: THREE.DoubleSide, toneMapped: false });
    hide.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace(/}\s*$/, ' gl_FragColor = vec4( 0.0 ); }'); }; const hideBy = { [THREE.DoubleSide]: hide, [THREE.FrontSide]: hide.clone(), [THREE.BackSide]: hide.clone() }; [THREE.FrontSide, THREE.BackSide].forEach(k => { hideBy[k].side = k; hideBy[k].onBeforeCompile = hide.onBeforeCompile; }); tmp.push(...Object.values(hideBy)); // קיר שרואים מאחור שקוף בתמונה, ולכן גם לא מסתיר שלט
    scene.traverse(o => {
      if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return; const m0 = [].concat(o.material)[0];
      if (signs.has(o)) { const m = new THREE.MeshBasicMaterial({ map: m0.map || null, color: m0.color, transparent: !!m0.transparent, alphaTest: 0.01, toneMapped: false }); if (m.map && m.map.anisotropy < 8) { m.map.anisotropy = 8; m.map.needsUpdate = true; } tmp.push(m); undo.push([o, o.material, true]); o.material = m; }
      else if (!o.isMesh || m0.transparent) { undo.push([o, o.material, o.visible]); o.visible = false; }
      else { undo.push([o, o.material, o.visible]); o.material = hideBy[m0.side] || hide; }
    });
    try { scene.background = null; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); }
    finally { renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.toneMapping = tm; scene.background = bg; undo.reverse().forEach(([o, m, v]) => { o.material = m; o.visible = v; }); rt.dispose(); tmp.forEach(m => m.dispose()); invalidate(); }
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), f = THREE.DataUtils.fromHalfFloat; let any = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4; if (!px[i + 3]) continue; const al = Math.min(1, f(px[i + 3])), j = (y * w + x) * 4; if (al < 0.01) continue; any = true;
      for (let k = 0; k < 3; k++) { const v = Math.min(1, f(px[i + k]) / al); im.data[j + k] = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }
      im.data[j + 3] = al * 255;
    }
    if (!any) return null; g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }
  /* מה המצלמה רואה: כל פריט וכל קיר נצבעים בצבע משלהם וסופרים פיקסלים. u = מיקום אופקי בתמונה (0 שמאל, 1 ימין) */
  function view() {
    const w = 320, h = Math.max(1, Math.round(w / camera.aspect)), rt = new THREE.WebGLRenderTarget(w, h), ids = [null], undo = [], bg = scene.background, tm = renderer.toneMapping;
    const flat = (n, side) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((n & 255) / 255, (n >> 8) / 255, 0, THREE.LinearSRGBColorSpace), side, toneMapped: false, fog: false });
    const black = flat(0, THREE.DoubleSide), own = new Map(), mats = [black];
    const reg = (key, side) => { ids.push(key); const m = flat(ids.length - 1, side); mats.push(m); return m; };
    Object.entries(groups).forEach(([id, g]) => { const m = reg(['items', id], THREE.DoubleSide); g.traverse(o => own.set(o, m)); });
    wallMeshes.forEach(o => own.set(o, reg(['walls', o.userData.wall], THREE.FrontSide)));
    const fk = frontMeshes.map(o => { own.set(o, reg(['fronts', o.userData.front], THREE.FrontSide)); return ids.length - 1; });
    scene.traverse(o => { if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return; if (o.isMesh) { undo.push([o, o.material]); if (o.material.transparent && !own.has(o)) { undo.push([o, o.material, o.visible]); o.visible = false; } o.material = own.get(o) || black; } });
    const out = { items: {}, walls: {} }, px = new Uint8Array(w * h * 4);
    try { scene.background = null; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); }
    finally { renderer.setRenderTarget(null); renderer.toneMapping = tm; scene.background = bg; undo.reverse().forEach(([o, m, v]) => { o.material = m; if (v != null) o.visible = v; }); rt.dispose(); mats.forEach(m => m.dispose()); invalidate(); }
    const n = new Uint32Array(ids.length), sx = new Float64Array(ids.length);
    for (let i = 0; i < w * h; i++) { const k = px[i * 4] + (px[i * 4 + 1] << 8); if (k && k < ids.length) { n[k]++; sx[k] += i % w; } }
    const fr = fk.map(k => () => n[k] >= w * h * 0.004);
    ids.forEach((q, k) => { if (q && q[0] !== 'fronts' && n[k] >= w * h * (q[0] === 'walls' ? 0.004 : 0.0006)) out[q[0]][q[1]] = { share: n[k] / (w * h), u: sx[k] / n[k] / w }; });
    out.fronts = [...new Set(frontMeshes.filter((o, i) => fr[i]()).map(o => o.userData.front))];
    out.lows = [...new Set(frontMeshes.filter((o, i) => o.userData.low && fr[i]()).map(o => o.userData.front))]; // חצי קיר שבאמת רואים, ולא רק קיר מלא שעל אותו צד
    // איפה בתמונה הצד הפתוח: כך המודל יודע שאין שם קיר
    out.open = {}; if (photoCam) (room0.open || []).forEach(o => { const d = (({ N: 0, E: 90, S: 180, W: -90 }[o] - photoCam.yaw + 540) % 360) - 180; if (Math.abs(d) < 125) out.open[o] = d > 35 ? 'right' : d < -35 ? 'left' : 'far'; });
    out.passes = {}; (room0.openings || []).filter(o => E.isPass(o)).forEach(o => { const us = []; [0.2, 0.5, 0.8].forEach(a => [0.1, 1, 2].forEach(z => { const t = o.offset + o.width * a, q = project(o.wall === 'E' ? room0.L : o.wall === 'W' ? 0 : t, o.wall === 'N' ? room0.W : o.wall === 'S' ? 0 : t, z); if (q.vis) us.push(q.u); })); if (us.length > 1) { const u = us.reduce((a, b) => a + b) / us.length; out.passes[o.wall] = u < 0.38 ? 'left' : u > 0.62 ? 'right' : 'far'; } });
    out.windows = (room0.openings || []).filter(o => o.type === 'window' && out.walls[o.wall]).filter(o => [0.1, 0.5, 0.9].some(a => [0.2, 0.8].some(b => { // חלון שרואים בתמונה. חלון שלא רואים לא מוזכר, אחרת המודל ממציא אותו
      const t = o.offset + o.width * a, q = project(o.wall === 'E' ? room0.L : o.wall === 'W' ? 0 : t, o.wall === 'N' ? room0.W : o.wall === 'S' ? 0 : t, (o.sill || 0) + (o.height || 1.2) * b); return q.vis; }))).length;
    return out;
  }
  /* ---------- בחירה וגרירה בתלת-ממד ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /* מודלים שעוד לא ירדו: כשהקובץ מגיע מחליפים רק את הפריטים שלו. לפני צילום מחכים ל-ready() */
  let pending = Promise.resolve(), itemsNow = [];
  function awaitModels(items) {
    itemsNow = items;
    const wait = [...new Set(items.map(it => (C[it.code] || {}).glb).filter(Boolean))].map(loadModel).filter(m => !m.g);
    pending = Promise.all(wait.map(m => m.p)).then(() => { if (alive && wait.length && itemsNow === items) items.forEach(it => { if ((C[it.code] || {}).glb) placeItem(it, items); }); });
  }
  function ready() { return Promise.race([pending, new Promise(r => setTimeout(r, 15000))]).then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); }
  function setRay(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
  }
  /* נקודה על הרצפה (בקואורדינטות התוכנית) מתחת לסמן */
  function floorAt(cx, cy) { setRay(cx, cy); const v = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, v) ? { x: v.x, y: -v.z } : null; }
  /* מה נמצא מתחת לסמן: פריט, קיר (עם הגובה), רצפה */
  function pick(cx, cy) {
    setRay(cx, cy);
    const hits = ray.intersectObjects(Object.values(groups).filter(g => g.visible && !g.userData.ghost).concat(wallMeshes), true);
    let id = null, wall = null;
    for (const h of hits) {
      let o = h.object; while (o && !o.userData.itemId && !o.userData.wall) o = o.parent;
      if (!o) continue;
      if (o.userData.itemId) { id = o.userData.itemId; break; }
      if (o.userData.wall) { wall = { wall: o.userData.wall, x: h.point.x, y: -h.point.z, z: h.point.y }; break; }
    }
    return { id, wall, floor: floorAt(cx, cy) };
  }
  function moveItem(id, x, y) { const g = groups[id]; if (g) { g.position.copy(P(x, y, 0)); invalidate(); } }
  /* בונה מחדש פריט אחד בלבד (גרירת פריט קיר), בלי לבנות את כל החדר */
  let hlId = null;
  function placeItem(it, items) {
    const old = groups[it.id]; if (!old || !C[it.code]) return;
    const full = it.id === 'panel' && (items || []).some(o => o.code === 'T01') ? Object.assign({}, it, { hasT01: true }) : it;
    if (old.userData.key === itemKey(full, room0)) { placeMesh(old, it); invalidate(); return; } // אותו פריט במקום אחר: רק מזיזים
    roomGroup.remove(old); const g = placeMesh(itemMesh(full, room0), it); groups[it.id] = g; roomGroup.add(g);
    if (hlId === it.id) highlight(it.id); invalidate();
  }
  /* רק קירות ורצפה (מהיר יותר מ-pick בזמן גרירה) */
  /* נקודה בחדר (x,y בתוכנית, z גובה) → מיקום יחסי על התמונה (0..1), כפי שהמצלמה הנוכחית רואה אותה */
  function project(x, y, z) {
    camera.updateMatrixWorld(); const v = P(x, y, z).project(camera), u = (v.x + 1) / 2, w = (1 - v.y) / 2;
    return { u, v: w, front: v.z > -1 && v.z < 1, vis: v.z > -1 && v.z < 1 && u > 0.02 && u < 0.98 && w > 0.02 && w < 0.98 };
  }
  function setOnFrame(fn) { onFrame = fn; invalidate(false); }
  function pickWall(cx, cy) {
    setRay(cx, cy); const h = ray.intersectObjects(wallMeshes, false)[0];
    return { wall: h ? { wall: h.object.userData.wall, x: h.point.x, y: -h.point.z, z: h.point.y } : null, floor: floorAt(cx, cy) };
  }
  function highlight(id) {
    hlId = id; invalidate(false);
    Object.entries(groups).forEach(([k, g]) => g.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { if (!o.userData.m0) o.userData.m0 = o.material; o.material = k === id ? o.userData.m0.clone() : o.userData.m0; if (k === id) { o.material.emissive = new THREE.Color(0x2563eb); o.material.emissiveIntensity = 0.35; } } }));
  }
  function setOrbitEnabled(v) { if (mode === 'orbit') controls.enabled = v; }
  return { update, hidden: id => backs.has(id), behind: w => mode === 'orbit' && !!room0 && behind(w), cutaway, setCamera, setOrbit, setTop, snapshot, signLayer, view, resize, dispose, pick, pickWall, project, setOnFrame, floorAt, moveItem, placeItem, highlight, ready, setOrbitEnabled, canvas: el, scene, camera, get mode() { return mode; } };
}

/* תמונה ממוזערת של פריט מהקטלוג (לגלריה). renderer אחד משותף, תוצאות נשמרות */
const thumbCache = {};
let thumbR = null;
export function thumbnail(code) {
  if (thumbCache[code]) return thumbCache[code];
  const c = C[code]; if (!c) return '';
  if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); thumbR.setSize(160, 120); thumbR.outputColorSpace = THREE.SRGBColorSpace; thumbR.toneMapping = THREE.ACESFilmicToneMapping; }
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xcfc6b8, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(2, 4, 3); sc.add(dl);
  const it = { id: 't', code, x: 0, y: 0, rot: 0 };
  if (c.scales) Object.assign(it, { size: 'M' });
  const g = buildItem(it); sc.add(g);
  const bb = new THREE.Box3().setFromObject(g), ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  const flat = sz.z < 0.08 && (c.wallMount || c.type === 'panel');
  const cam = new THREE.PerspectiveCamera(30, 4 / 3, 0.01, 50), r = Math.max(sz.x, sz.y, sz.z, 0.2);
  const dist = r / (2 * Math.tan(15 * Math.PI / 180)) * 1.25;
  cam.position.copy(ctr).add(flat ? new THREE.Vector3(0, 0, dist) : new THREE.Vector3(dist * 0.55, dist * 0.5, dist * 0.7));
  if (flat) { cam.position.set(ctr.x, ctr.y, ctr.z + dist); }
  cam.lookAt(ctr);
  thumbR.render(sc, cam);
  thumbCache[code] = thumbR.domElement.toDataURL('image/png');
  return thumbCache[code];
}
