/* מודול "חדרי מייקרים" במערכת הניהול של מעוף.
 * זרימה: תמונות → מידות (AI + אישור) → סידור לפי חוקים → תלת-ממד בזווית התמונה → הדמיה אוטומטית → דוח להדפסה. */
// אותה גרסה כמו app.js (מ-index.html), כדי שגם המודולים האלה ייטענו מחדש אחרי עדכון
const VQ = new URL(import.meta.url).search;
// התלת-ממד (three.js, תמונות החומרים) נטען ברקע, והמסך הראשון לא מחכה לו. need3d() לפני כל שימוש
let createScene = null, thumbnail = null;
const load3d = import('./scene.js' + VQ).then(m => { createScene = h => { const c = m.createScene(h), u = c.update; c.update = (r, i, w, l) => u(r, i, w, l, pegOf()); return c; }; thumbnail = m.thumbnail; });
load3d.catch(e => console.warn('3D', e));
const need3d = () => load3d.catch(() => { throw new Error('התלת-ממד לא נטען. בדקו את החיבור לאינטרנט ורעננו את הדף'); });
const [{ drawPlan, planSvg }, { quoteDoc, quoteDefaults, upgradeQuote, TEXTS, fmtDate, addDays }, { designData, openDesign, designKey, freeName }] = await Promise.all([import('./plan.js' + VQ), import('./quote.js' + VQ), import('./designs.js' + VQ)]); // quote.js: מסמך הצעת המחיר ללקוח

const E = window.MakerEngine, C = E.CATALOG;
const LS = window.MakerLayout; // ציון אדריכלי ואופטימיזציה (layout-score.js)
const CF = window.MakerCamFit; // התאמת מצלמה לתמונה לפי נקודות (camfit.js)
const DR = window.MakerDesignRules; // ספר כללי העיצוב של הסוכן המעצב (design-rules.js)
let designerRun = null; // תוצאות הסבב האחרון של הסוכן המעצב (לא נשמר)
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = v => Math.round(v * 100) / 100;

/* ---------- שרת (אותו Apps Script של מערכת הניהול) ---------- */
let API_URL = 'https://script.google.com/macros/s/AKfycbwTm9c5HPEDwkrHTjZs1ge1SSTdgYDT_7JwNFS361rQENnLscxjyaT5Z6YMe3scof_MFA/exec';
try { const q = new URLSearchParams(location.search); if (q.get('api')) API_URL = q.get('api'); } catch (e) {}
const hubGet = k => { try { return JSON.parse(localStorage.getItem('maofhub_' + k)); } catch (e) { return null; } };
async function api(action, data, timeoutMs) {
  const token = hubGet('token');
  if (!token) throw new Error('צריך להתחבר למערכת הניהול (חזרה לתפריט הראשי ← כניסה)');
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeoutMs || 120000);
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token }, data || {})), redirect: 'follow', signal: ctrl.signal, cache: 'no-store' });
    const txt = await res.text(); let r;
    try { r = JSON.parse(txt); } catch (e) { throw new Error('תשובה לא תקינה מהשרת'); }
    if (!r.ok) throw new Error(r.error === 'auth' ? 'פג תוקף ההתחברות — היכנסו שוב במערכת הניהול' : r.error === 'unknown action' || /unknown/i.test(r.error || '') ? 'השרת עוד לא מכיר את מודול המייקרים (צריך להוסיף את Makers.gs ל-Apps Script)' : (r.message || r.error || 'שגיאת שרת'));
    return r;
  } catch (e) { if (e.name === 'AbortError') throw new Error('השרת לא הגיב בזמן'); throw e; }
  finally { clearTimeout(t); }
}

/* ---------- אחסון פרויקטים (בדפדפן) ---------- */
const LSK = 'maofmk_', TRASH = 'trash_', TRASH_MS = 30 * 864e5;
/* תמונות והדמיות (אייל 24.12: "האחסון מלא"): localStorage מוגבל לכ-5 מגה, ולכן כל תמונה נשמרת פעם אחת ב-IndexedDB,
   ובפרויקט שב-localStorage נשארת רק הפניה "idb:<מפתח>". בזיכרון ובייצוא לקובץ הפרויקט תמיד מלא.
   כלל: הפניה נכתבת רק אחרי שהתמונה נקראה חזרה מ-IndexedDB, כך שעותק מלא לא נדרס לפני שיש לו מחליף */
const REF = 'idb:', isImg = v => typeof v === 'string' && v.length > 2000 && v.startsWith('data:');
const pics = {
  known: new Map(), saved: new Set(), dbp: null, // known: תוכן → מפתח
  db() {
    return pics.dbp || (pics.dbp = new Promise((res, rej) => {
      const q = indexedDB.open('maofmk', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('img', { keyPath: 'k' }); q.result.createObjectStore('backup', { keyPath: 'k' }); };
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
    }));
  },
  async tx(name, mode, fn) {
    const db = await pics.db();
    return new Promise((res, rej) => { const t = db.transaction(name, mode), out = fn(t.objectStore(name)); t.oncomplete = () => res(out && 'result' in out ? out.result : out); t.onerror = t.onabort = () => rej(t.error || new Error('idb')); });
  },
  key(v) { // cyrb53 בשני זרעים + אורך: אותה תמונה מקבלת אותו מפתח
    let k = pics.known.get(v); if (k) return k;
    let a = 0xdeadbeef, b = 0x41c6ce57, c = 0x9e3779b9, d = 0x85ebca6b;
    for (let i = 0; i < v.length; i++) { const ch = v.charCodeAt(i); a = Math.imul(a ^ ch, 2654435761); b = Math.imul(b ^ ch, 1597334677); c = Math.imul(c ^ ch, 3266489909); d = Math.imul(d ^ ch, 668265263); }
    k = [a, b, c, d].map(n => ((n ^ (n >>> 15)) >>> 0).toString(36)).join('') + '-' + v.length.toString(36);
    pics.known.set(v, k); return k;
  },
  split(p) { const imgs = new Map(); const json = JSON.stringify(p, (_, v) => { if (!isImg(v)) return v; const k = pics.key(v); imgs.set(k, v); return REF + k; }); return { json, imgs }; },
  async put(imgs) { // כותב, ואז קורא חזרה ומשווה
    const need = [...imgs].filter(([k]) => !pics.saved.has(k)); if (!need.length) return;
    await pics.tx('img', 'readwrite', s => { need.forEach(([k, d]) => s.put({ k, d, t: Date.now() })); });
    for (const [k, d] of need) { const r = await pics.tx('img', 'readonly', s => s.get(k)); if (!r || r.d !== d) throw new Error('התמונה לא נשמרה'); pics.saved.add(k); }
  },
  async join(p) { // מחזיר לפרויקט את התמונות עצמן; מה שחסר נשאר הפניה, כדי ששמירה לא תמחק אותו
    const keys = new Set(), walk = (o, f) => { if (o && typeof o === 'object') Object.keys(o).forEach(n => { const v = o[n]; if (typeof v === 'string') { if (v.startsWith(REF)) f(o, n, v.slice(REF.length)); } else walk(v, f); }); };
    walk(p, (o, n, k) => keys.add(k)); if (!keys.size) return 0;
    const got = new Map(); await Promise.all([...keys].map(async k => { const r = await pics.tx('img', 'readonly', s => s.get(k)); if (r) { got.set(k, r.d); pics.known.set(r.d, k); pics.saved.add(k); } }));
    walk(p, (o, n, k) => { if (got.has(k)) o[n] = got.get(k); }); return keys.size - got.size;
  }
};
const store = {
  index() { try { return JSON.parse(localStorage.getItem(LSK + 'index')) || { list: [], cur: null }; } catch (e) { return { list: [], cur: null }; } },
  saveIndex(ix) { try { localStorage.setItem(LSK + 'index', JSON.stringify(ix)); } catch (e) { console.warn(e); } },
  async load(id) {
    await store.flush();
    try {
      const raw = JSON.parse(localStorage.getItem(LSK + 'p_' + id)); if (!raw) return null;
      let miss = 0; try { miss = await pics.join(raw); } catch (e) { console.warn(e); miss = 1; }
      if (miss) toast('חלק מהתמונות של החדר לא נטענו. נסו לרענן את הדף, ואל תמחקו את החדר.', 9000);
      const p = migrate(raw); if (p && p.items && dropOrphanChairs(p)) p.layoutNotes = (p.layoutNotes || []).filter(n => !/^שורות שולחנות נגרים/.test(n)); return p;
    } catch (e) { return null; }
  },
  /* כמה שינויים רצופים נכתבים פעם אחת, רבע שנייה אחרי האחרון. flush כותב מיד: כשעוזבים את הדף, עוברים לשונית או טוענים פרויקט */
  pending: null, flying: null, epoch: 0, timer: 0, busy: Promise.resolve(), failed: 0, // flying = נכתב ברגע זה
  put(id, json) { localStorage.setItem(LSK + 'p_' + id, json); },
  flush() { clearTimeout(store.timer); return (store.busy = store.busy.then(() => store.write())); },
  async write(was) { // was = החדר שעזבנו: pending כבר שייך לחדר הבא
    const p = was || store.pending; if (!p) return; if (!was) store.pending = null; store.flying = p; const ep = store.epoch, ok = () => !store.gone.has(p.id) && ep === store.epoch; // leave כתב בינתיים מצב חדש יותר? לא דורסים
    const { json, imgs } = pics.split(p); // צילום מצב לפני כל המתנה
    try {
      try { await pics.put(imgs); if (ok()) store.put(p.id, json); }
      catch (e) { console.warn(e); if (ok()) store.put(p.id, JSON.stringify(p)); } // אין IndexedDB (למשל גלישה פרטית): כמו קודם
      store.failed = 0;
    } catch (e) {
      if (!store.pending) store.pending = p; // לא מוותרים על השינוי: ננסה שוב
      if (!store.failed++) toast('השמירה בדפדפן נכשלה. אל תסגרו את הלשונית: לחצו ⋯ ואז 1 כדי לייצא את החדר לקובץ.', 12000);
      clearTimeout(store.timer); store.timer = setTimeout(store.flush, 15000);
    } finally { store.flying = null; }
  },
  leave() { // הדף נסגר: אי אפשר לחכות ל-IndexedDB, ולכן כותבים מיד מה שאפשר
    const p = store.pending || store.flying; if (!p || store.gone.has(p.id)) return; const done = () => { store.pending = null; store.epoch++; }, { json, imgs } = pics.split(p);
    if ([...imgs.keys()].every(k => pics.saved.has(k))) { try { store.put(p.id, json); done(); } catch (e) {} return; }
    try { store.put(p.id, JSON.stringify(p)); done(); } catch (e) { store.flush(); }
  },
  gone: new Set(),
  save(p) {
    p.updated = Date.now();
    if (store.pending && store.pending.id !== p.id) { const was = store.pending; store.busy = store.busy.then(() => store.write(was)); } // בלי זה השינוי האחרון בחדר הקודם הלך לאיבוד במעבר מהיר
    store.pending = p; clearTimeout(store.timer);
    if (localStorage.getItem(LSK + 'p_' + p.id) == null) store.flush(); else store.timer = setTimeout(store.flush, 250);
    const ix = store.index(), row = ix.list.find(r => r.id === p.id);
    if (row) row.name = p.name; else ix.list.push({ id: p.id, name: p.name });
    ix.cur = p.id; store.saveIndex(ix);
  },
  remove(id) { store.gone.add(id); if (store.pending && store.pending.id === id) { clearTimeout(store.timer); store.pending = null; } localStorage.removeItem(LSK + 'p_' + id); const ix = store.index(); ix.list = ix.list.filter(r => r.id !== id); if (ix.cur === id) ix.cur = ix.list[0] && ix.list[0].id; store.saveIndex(ix); },
  /* חדר שנמחק עובר לסל ל-30 יום (החדרים קיימים רק בדפדפן הזה). מחזיר false אם אין איפה לשמור אותו, ואז לא מוחקים בלי לשאול */
  async trash(id) {
    await store.flush(); const d = localStorage.getItem(LSK + 'p_' + id), row = store.index().list.find(r => r.id === id); if (!d) return true;
    try {
      const e = { k: TRASH + id, d, name: (row && row.name) || '', t: Date.now() }; await pics.tx('backup', 'readwrite', s => s.put(e));
      const b = await pics.tx('backup', 'readonly', s => s.get(e.k)); return !!b && b.d === d;
    } catch (e) { console.warn(e); return false; }
  },
  async trashed() { try { return (await pics.tx('backup', 'readonly', s => s.getAll(IDBKeyRange.bound(TRASH, TRASH + '\uffff')))).filter(e => e.t > Date.now() - TRASH_MS).sort((a, b) => b.t - a.t); } catch (e) { return []; } },
  async restore(e) {
    const id = e.k.slice(TRASH.length), ix = store.index(); store.put(id, e.d); store.gone.delete(id); // נכשל (אין מקום)? החדר נשאר בסל
    if (!ix.list.some(r => r.id === id)) ix.list.push({ id, name: e.name }); store.saveIndex(ix);
    await pics.tx('backup', 'readwrite', s => { s.delete(e.k); });
  },
  raw(id) { try { return JSON.parse(localStorage.getItem(LSK + 'p_' + id)); } catch (e) { return null; } },
  rename(id, name) { // חדר שלא פתוח עכשיו
    const p = store.raw(id), ix = store.index(), row = ix.list.find(r => r.id === id); if (!p || !row) return;
    p.name = name; if (p.room) p.room.name = name; store.put(id, JSON.stringify(p)); row.name = name; store.saveIndex(ix);
  },
  /* פעם אחת לכל חדר ישן: עותק גיבוי מלא ב-IndexedDB, ורק אז התמונות עוברות. שום דבר לא נמחק אם שלב נכשל */
  async shrink() {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(LSK + 'p_'));
    for (const lk of keys) {
      const txt = localStorage.getItem(lk); if (!txt || txt.indexOf('"data:') < 0) continue;
      try {
        await pics.tx('backup', 'readwrite', s => s.put({ k: lk, d: txt, t: Date.now() }));
        const b = await pics.tx('backup', 'readonly', s => s.get(lk)); if (!b || b.d !== txt) continue;
        const { json, imgs } = pics.split(JSON.parse(txt)); await pics.put(imgs);
        if (localStorage.getItem(lk) === txt) localStorage.setItem(lk, json); // לשונית אחרת שמרה בינתיים? משאירים את שלה
      } catch (e) { console.warn('shrink', e); }
    }
  },
  async tidy() { // תמונות שאף חדר לא מפנה אליהן כבר 30 יום
    const bin = await pics.tx('backup', 'readonly', s => s.getAll(IDBKeyRange.bound(TRASH, TRASH + '\uffff'))), dead = bin.filter(e => e.t <= Date.now() - TRASH_MS);
    if (dead.length) await pics.tx('backup', 'readwrite', s => { dead.forEach(e => s.delete(e.k)); });
    // גם תמונות של חדר שעוד אפשר לשחזר מהסל נשארות
    const used = Object.keys(localStorage).filter(k => k.startsWith(LSK + 'p_')).map(k => localStorage.getItem(k)).concat(bin.filter(e => !dead.includes(e)).map(e => e.d)).join('\n'), old = Date.now() - 30 * 864e5;
    await pics.tx('img', 'readwrite', s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (c.value.t < old && !used.includes(REF + c.key)) c.delete(); c.continue(); }; });
  }
};
window.addEventListener('pagehide', () => store.leave());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.leave(); });
/* עדכון פרויקטים ישנים: לפחות 6 כיסאות סביב שולחן עגול (בקשת אייל, 13.12) — הכיסאות מתווספים בסידור הבא */
function migrate(p) {
  if (!p) return p;
  const canvas = q => { if (q.room) { E.emptyCanvas(q.room); q.room.centralWall = null; } q.v = 4; return warm(power(q)); };
  // קיר כוח (23.12): סידור ישיבה אוטומטי, כך שקיר ארוך ופנוי מקבל 2 שולחנות נגרים, לוחות ואחסון
  function power(q) { q.prefs = q.prefs || {}; if (!q.prefs.seating || q.prefs.seating === 'round') q.prefs.seating = 'auto'; q.prefs.panelFull = true; q.v = 5; return q; }
  // מראה חם (אייל 24.12): טרקוטה וירוק רך במקום הצבעים הקודמים
  function warm(q) { q.look = Object.assign({}, E.LOOK_DEFAULT); q.v = 6; return young(q); }
  // חבילת 24.12 (אייל: "מדוע הוא מופיע לי כמו בעבר?"): חדר שסודר לפני כן מסודר מחדש לפי ברירת המחדל החדשה
  // (18 מקומות, גובה גן–ב', גלריה, לגו עם שטיח ופופים). מה שהוספת בעצמך נשאר, והסידור הקודם נשמר לשחזור בלחיצה
  function young(q) {
    q.v = 7;
    if (q.prefs && q.prefs.seating === 'young') return zones(q);
    if (!q.room || !q.items || !q.items.length) { q.v = 8; return q; }
    q.prevLayout = { items: q.items, centralWall: q.centralWall, prefs: q.prefs, layoutNotes: q.layoutNotes, layoutVer: q.layoutVer };
    const ex = collectExtras(q, !!(q.prefs && q.prefs.cart));
    // פינת הלגו של ברירת המחדל היא תמיד LG1 כמו בתמונה של אייל, ולכן שולחן לגו ישן לא נכפה בנוסף לה
    ex.extras = ex.extras.filter(c => !(C[c] && C[c].type === 'legotable'));
    q.promptManual = false; q.prompt = null; // פרומפט שנערך ידנית לפי התכנון הישן כבר לא מתאים
    q.prefs = Object.assign({}, q.prefs, { age: (q.prefs && q.prefs.age) || 'young', extras: ex.extras, sizes: ex.sizes });
    toZones(q); q.v = 8;
    return q;
  }
  // סידור לפי אזורים (אייל 24.12): חדר בסידור ברירת המחדל הקודם, שלא היה בו קיר כוח, מסודר מחדש. אפשר להחזיר בלחיצה
  function zones(q) {
    q.v = 8;
    if (!q.room || !q.items || !q.items.length) { q.prefs = Object.assign({}, q.prefs, { seating: 'zones' }); return q; }
    q.prevLayout = { items: q.items, centralWall: q.centralWall, prefs: q.prefs, layoutNotes: q.layoutNotes, layoutVer: q.layoutVer };
    toZones(q); return q;
  }
  if (p.v === 7) { if (p.prefs && p.prefs.seating === 'young') return zones(p); p.v = 8; return p; } // סידור אחר נבחר ידנית: נשאר, עם הודעה וכפתור
  if (p.v === 6) return young(p);
  if (p.v === 5) return warm(p);
  if (p.v === 4) return warm(power(p)); // קנבס ריק (23.12): הקיר המרכזי נבחר מחדש מהחלל הריק
  if (p.v >= 3 && p.v < 4) return canvas(p); // קנבס ריק: רק קירות, חלונות ודלתות (23.12)
  if (p.v === 2 && p.room && p.items) { E.ensureTitleSign(p.room, p.items); return canvas(p); } // שלט קבוע מעל הלוח (13.12)
  if (p.v >= 7) return p;
  if (p.v >= 2) return p;
  p.prefs = p.prefs || {};
  if ((p.prefs.chairsPerRound || 0) < 6) p.prefs.chairsPerRound = 6;
  p.v = 2;
  // משלימים כיסאות סביב השולחנות הקיימים בלי להזיז שום דבר אחר
  (p.items || []).filter(t => C[t.code] && (C[t.code].type === 'round' || C[t.code].type === 'square') && t.group).forEach(t => {
    const chairs = p.items.filter(i => i.group === t.group && C[i.code] && C[i.code].type === 'chair');
    if (chairs.length >= 6) return;
    const code = (chairs[0] && chairs[0].code) || p.prefs.chairCode || '4.1';
    const fresh = E.tableGroup(t.code, t.x, t.y, Object.assign({}, p.prefs, { chairCode: code }), t.group).slice(1);
    p.items = p.items.filter(i => !chairs.includes(i)).concat(fresh);
  });
  if (p.room && p.items) { E.ensureTitleSign(p.room, p.items); p.v = 3; }
  return canvas(p);
}
/* מעבר לסידור לפי אזורים: שומרים רק מה שהמשתמש הוסיף. ערכת ברירת המחדל הישנה (לגו, גלריה, ממציאים, משפט, שלטי אזור) נבנית מחדש לבד */
function toZones(q) {
  const ex = collectExtras(q, !!(q.prefs && q.prefs.cart)), old = E.YOUNG_SET.slice();
  ex.extras = ex.extras.filter(c => { const k = old.indexOf(c); if (k >= 0) { old.splice(k, 1); return false; } return C[c].group !== 'Z' && C[c].group !== 'T' && C[c].group !== 'L'; });
  q.prefs = Object.assign({}, q.prefs, { seating: 'zones', middle: 'auto', extras: ex.extras, sizes: ex.sizes, roundTables: null, powerRows: undefined });
  q.promptManual = false; q.prompt = null; relayout(q);
}
function newProject(sample, name) {
  const room = sample ? E.sampleRoom() : { name: NO_NAME, L: 6, W: 7, H: 2.8, tile: 0.6, openings: [{ id: 'o1', wall: 'S', type: 'door', offset: 0.4, width: 0.9, sill: 0, height: 2.1, label: 'דלת' }] };
  if (sample) room.tile = 0.6;
  room.name = freeRoom(name || room.name);
  E.emptyCanvas(room);
  const p = { id: 'p' + Date.now().toString(36), v: 8, name: room.name, room, photos: [], items: [], centralWall: null, look: Object.assign({}, E.LOOK_DEFAULT), prefs: { seating: 'zones', age: 'young' }, askStage: true, toolsTier: 'age', renders: [], estimate: null, style: '', sel: null };
  relayout(p); return p;
}
// גרסת חוקי הסידור: סידור שמור מגרסה קודמת מקבל הודעה עם כפתור, כדי שלא ייראה כאילו החוקים החדשים לא עובדים
const LAYOUT_VER = '2026-12-30k'; // 30k = נישה: צד שיש בו חלון או שצולם הוא קיר; 30h = גן: הלגו תמיד נשאר; 30e = גן: קיר כוח מקצה לקצה, לגו ראשון, ספרייה אחת; 29a = שלטים למדפסות ולמקדחה; c = קנבס ריק, d-e = קיר כוח, 24a = 18 מקומות גן–ב׳, 24b = סידור לפי אזורים, 24d = שולחנות נגרים כבדים בחלל גדול
const staleLayout = p => p.layoutVer !== LAYOUT_VER && !((p.prefs || {}).stage !== 'gan' && p.layoutVer === '2026-12-29a') && !((p.layoutVer === '2026-12-24d' || p.layoutVer === '2026-12-24c' && p.room.L * p.room.W < E.RULES.hugeRoom) && !(p.items || []).some(i => i.id === 'press' || i.id === 'printer0')); // 24d לא משנה חדרים קטנים יותר
// המידות והפתחים שלפיהם סודר החדר. אם תוקנו אחר כך בשלב 1, הרהיטים צריכים סידור מחדש
const roomKey = R => JSON.stringify([R.L, R.W, R.H, R.centralWall || null, (R.openings || []).map(o => [o.wall, o.type, o.offset, o.width, o.sill, o.height, o.depth || 0])].concat(E.isCorner(R) ? [R.open] : []));
/* תיקון מידות בשלב 1: מסדרים מחדש למידות החדשות ושומרים על הפריטים שנוספו */
const oldGan = p => !!p.prefs && p.prefs.stage === 'gan' && !p.prefs.basic;
/* חדר גן שנשמר לפני חבילת הבסיס עובר אליה בכל סידור מחדש, גם בתיקון מידות. בלי זה הוא קיבל שוב לוח חלקי, סוכך, גלריה ומדפסת (אייל 30.12) */
function toGanPackage(p) {
  const x = (p.prefs.extras || []).filter(c => c !== 'P1' && c !== 'QK2');
  p.prefs = E.stagePrefs(Object.assign({}, p.prefs, { extras: x }), 'gan'); p.promptManual = false; p.prompt = null;
}
function relayoutToRoom(p) {
  if (oldGan(p)) pushHistory();
  const ex = collectExtras(p, !!(p.prefs && p.prefs.cart));
  p.prefs = Object.assign({}, p.prefs, { extras: ex.extras, sizes: ex.sizes });
  relayout(p);
}
/* פתח שה-AI ניחש ולא ראה (אייל 30.12: "זה לא מופיע בתמונות ולכן המודל מזייף"): לא נכנס לתוכנית ולא מקצר את קיר הכוח.
   הוא עובר ל-doubts, ושם שואלים אם הוא קיים. פתח שנמדד, נערך או נוסף ביד נשאר. seen מגיע מהערכה חדשה; בהערכות ישנות זה כתוב רק בהערות */
const doorUnseen = t => String(t || '').split(/[.!?]\s+/).some(s => /דלת/.test(s) && (/(לא|אינה|איננה)\s+(נראית|נראתה|מופיעה|מצולמת|צולמה|רואים)/.test(s) || /ניחוש/.test(s)));
function dropGuesses(p) {
  const R = p.room, ms = p.measured || {}, noDoor = !!p.estimate && doorUnseen(p.estimate.notes);
  const guess = o => !o.byHand && !(o.type === 'door' && ms.door) && !(o.type === 'window' && ms.window) && (o.seen === false || noDoor && o.type === 'door' && /^o\d+$/.test(o.id));
  const out = (R.openings || []).concat(R.shut || []).filter(guess); if (!out.length) return;
  p.doubts = (p.doubts || []).filter(d => !out.some(o => o.id === d.id)).concat(out);
  R.openings = (R.openings || []).filter(o => !guess(o)); if (R.shut) { R.shut = R.shut.filter(o => !guess(o)); if (!R.shut.length) delete R.shut; }
}
const doubtsHtml = () => (P.doubts || []).map(o => `<div class="fitbox"><b>${o.type === 'door' ? 'יש כאן דלת?' : o.type === 'low' ? 'יש כאן חצי קיר?' : 'יש כאן חלון?'}</b> ${esc(E.WALL_NAMES[o.wall])}, ${Math.round(o.offset * 100)} ס״מ מתחילת הקיר. לא רואים את זה בתמונות, ולכן זה לא בתוכנית.
  <div class="row"><button class="btn ghost sm" data-doubt="${esc(o.id)}" data-yes="1">כן, להוסיף</button> <button class="btn ghost sm" data-doubt="${esc(o.id)}">אין</button></div></div>`).join('');
function bindDoubts(refresh) {
  document.querySelectorAll('[data-doubt]').forEach(b => b.onclick = () => {
    const o = P.doubts.find(d => d.id === b.dataset.doubt); if (!o) return; const yes = !!b.dataset.yes;
    P.doubts = P.doubts.filter(d => d !== o); if (!P.doubts.length) delete P.doubts;
    if (yes) { pushHistory(); const w = Object.assign({}, o, { byHand: true, id: E.uid('o') }); delete w.seen; P.room.openings.push(w); if (E.isOpen(P.room, w.wall)) { P.wallsSet = true; E.setOpen(P.room, P.room.open.filter(x => x !== w.wall)); } relayoutToRoom(P); toast('נוסף, והחדר סודר מחדש'); }
    save(); refresh();
  });
}
function relayout(p) {
  if (oldGan(p)) toGanPackage(p);
  dropGuesses(p);
  delete p.roomMoved;
  p.layoutRoom = roomKey(p.room);
  const res = layoutFor(p.room, p.prefs);
  p.layoutVer = LAYOUT_VER;
  p.items = res.items; p.centralWall = res.centralWall; p.layoutNotes = res.notes; p.layoutSeating = res.seating || null;
}
/* סידור לפי החוקים, ואז מה שביקשת במפורש נכנס בכל מקרה (אייל 23.12: "אם אני מבקש 2 שולחנות, תוסיף, אל תתחשב באילוצים").
   החוקים קובעים רק את מה שהכלי מוסיף מעצמו; מעבר צר יופיע כהערה, לא כסירוב */
const roundsOf = items => items.filter(i => C[i.code] && C[i.code].type === 'round').length;
function layoutFor(room, prefs) {
  const run = pr => LS ? LS.bestLayout(room, pr) : E.autoLayout(room, pr);
  let res = run(prefs);
  const wantR = prefs && prefs.roundTables != null ? prefs.roundTables : null;
  // ביקשת שולחנות עגולים במצב אוטומטי והם לא נכנסים מול שורת שולחנות הנגרים: השולחנות העגולים במקום השורה
  if (wantR && (prefs.seating === 'auto' || prefs.seating === 'power' || !prefs.seating) && roundsOf(res.items) < wantR) {
    const alt = run(Object.assign({}, prefs, { seating: 'round' }));
    if (roundsOf(alt.items) > roundsOf(res.items)) { res = alt; res.notes = res.notes.concat(['השולחנות העגולים שביקשת במקום שורת שולחנות הנגרים']); }
  }
  res = Object.assign({}, res, { items: res.items.slice(), notes: (res.notes || []).slice() });
  const n0 = res.items.length;
  forceRequested(room, prefs || {}, res);
  applyRemoved(res, prefs);
  if (LS && res.items.length !== n0) { // הציון שבהערות חושב לפני ההכנסה/ההסרה: מחשבים מחדש על מה שבאמת בחדר
    const sc = LS.score(room, res.items, { seatsWanted: LS.seatsWanted(room, prefs || {}), centralWall: res.centralWall });
    res.notes = res.notes.filter(n => !/^ציון אדריכלי/.test(n)).concat(['ציון אדריכלי ' + sc.total + '/100']); res.score = sc;
  }
  return res;
}
/* שינוי בלי לסדר מחדש (אייל 23.12: "אני לוחץ על עיצוב והוא מבטל את הבחירה שלי"): הוספה והסרה נעשות על הסידור הקיים,
   כל מה שכבר בחדר נשאר בדיוק במקומו. רק שינוי הגדרות סידור (pref) מחייב סידור מחדש */
function placeNew(room, centralWall, items, code, prefs, k) {
  const c = C[code], id = E.uid('n'), rm = Object.assign({}, room, { centralWall });
  let add;
  if (c.wallMount || c.type === 'panel') {
    const walls = E.WALLS.filter(w => w !== centralWall), w = walls[k % walls.length], len = E.wallLen(room, w);
    const it = { id, code, x: 0, y: 0, rot: 0, wall: w, z: c.zc != null ? r2(c.zc - c.h / 2) : (c.z != null ? c.z : 1.2) };
    if (c.scales) Object.assign(it, { size: 'M', w: c.w, h: c.h });
    if (c.type === 'panel') it.z = E.RULES.panelBottom;
    const t = len / 2, pos = { S: { x: t, y: 0.02, rot: 0 }, N: { x: t, y: room.W - 0.02, rot: 180 }, W: { x: 0.02, y: t, rot: 90 }, E: { x: room.L - 0.02, y: t, rot: 270 } }[w];
    add = [Object.assign(it, pos)];
  } else {
    const x = r2(room.L / 2 + ((k % 3) - 1) * 0.6), y = r2(room.W / 2 + (Math.floor(k / 3) - 0.5) * 0.6);
    add = E.isTable(code) ? E.tableGroup(code, x, y, prefs, id) : E.isWallItem(code) ? [{ id, code, x, y: r2(c.d / 2), rot: 0, wall: 'S' }] : [{ id, code, x, y, rot: 0 }];
  }
  items.push(...add);
  try { E.smartPlace(rm, items, id, { drop: true, centralWall }); } catch (e) {}
  return add;
}
function incrementalOps(room, centralWall, items0, ops, prefs) {
  const items = items0.map(i => Object.assign({}, i)), notes = []; let k = 0, needRelayout = false;
  (ops || []).forEach(o => {
    const c = C[o.code];
    if (o.op === 'pref') { needRelayout = true; return; }
    if (o.op === 'add' && c) {
      if (['bench', 'panel'].indexOf(c.type) >= 0 && !c.extra) return;
      for (let q = 0; q < Math.min(o.qty || 1, 10); q++) { const a = placeNew(room, centralWall, items, o.code, prefs, k++); if (o.size && c.scales && c.scales[o.size]) Object.assign(a[0], { size: o.size, w: r2(c.w * c.scales[o.size]), h: r2(c.h * c.scales[o.size]) }); }
    }
    if (o.op === 'remove' && c) {
      let n = o.qty || 99;
      for (let j = items.length - 1; j >= 0 && n > 0; j--) {
        const it = items[j]; if (it.code !== o.code || lockedItem(it)) continue;
        const g = new Set(E.attachedGroup(items, it)); for (let m = items.length - 1; m >= 0; m--) if (g.has(items[m])) items.splice(m, 1);
        j = items.length; n--;
      }
    }
  });
  return { items, needRelayout };
}
function forceRequested(room, prefs, res) {
  const want = {};
  (prefs.extras || []).forEach(c => { if (C[c] && (E.onFloor(c) && !C[c].wallMount || C[c].ceiling)) want[c] = (want[c] || 0) + 1; });
  if (prefs.roundTables) { const rc = prefs.roundCode || '3.1'; want[rc] = Math.max(want[rc] || 0, prefs.roundTables - res.items.filter(i => C[i.code] && C[i.code].type === 'round' && i.code !== rc).length); }
  const forced = [];
  Object.keys(want).forEach((code, gi) => {
    let miss = want[code] - res.items.filter(i => i.code === code && (!i.auto || C[code].type === 'round')).length; // מה שהכלי הוסיף לבד לא נחשב כמה שביקשת
    for (let k = 0; miss > 0; k++, miss--) {
      const id = E.uid('f'), x = r2(room.L / 2 + ((forced.length % 3) - 1) * 0.6), y = r2(room.W / 2 + (Math.floor(forced.length / 3) - 0.5) * 0.6);
      const add = E.isTable(code) ? E.tableGroup(code, x, y, prefs, id) : E.isWallItem(code) ? [{ id, code, x, y: r2(C[code].d / 2), rot: 0, wall: 'S' }] : [{ id, code, x, y, rot: 0 }];
      res.items.push(...add);
      try { E.smartPlace(Object.assign({}, room, { centralWall: res.centralWall }), res.items, id, { drop: true, centralWall: res.centralWall }); } catch (e) {}
      forced.push(code);
    }
  });
  if (forced.length) {
    res.notes = res.notes.filter(n => !/^נכנסו רק \d+ שולחנות ישיבה/.test(n));
    res.notes.push('הוכנס לפי בקשתך גם בלי מקום מלא לפי החוקים: ' + [...new Set(forced)].map(c => { const n = forced.filter(x => x === c).length; return (n > 1 ? n + '× ' : '') + C[c].name; }).join(', ') + '. אפשר לגרור למקום אחר');
    if (res.seating && res.seating.missing) res.seating = Object.assign({}, res.seating, { placed: res.seating.wanted, missing: [] });
  }
}
/* רשימת המוצרים (אייל 23.12): מה שהוסר מהרשימה נשאר מחוץ לחדר גם אחרי סידור מחדש.
   חובה לפי התקן (קיר הכוח: 2 שולחנות נגרים, לוחות הבירץ׳ מקיר לקיר, הכותרת) לא מוסרים */
const LOCKED_ID = /^(bench|bench2|panel|panelB|panelx\d*|panel\d+|ttl.*)$/;
const lockedItem = i => LOCKED_ID.test(i.id || '') || i.code === 'X6' || (C[i.code] && C[i.code].type === 'chair');
/* כיסאות שנשארו בלי השולחן שלהם (קבוצה בלי שולחן) יורדים, גם בפרויקטים שנשמרו כך */
function dropOrphanChairs(p) {
  const hasParent = g => g === 'bench' ? p.items.some(t => t.id === 'bench' || t.id === 'bench2') : p.items.some(t => t.group === g && C[t.code] && C[t.code].type !== 'chair' && C[t.code].type !== 'pouf');
  const n = p.items.length;
  p.items = p.items.filter(o => !(o.group && C[o.code] && C[o.code].type === 'chair' && !hasParent(o.group)));
  return n - p.items.length;
}
function applyRemoved(p, prefs) {
  const rm = (prefs && prefs.removed) || {}, gone = [];
  Object.keys(rm).forEach(code => {
    let n = rm[code];
    for (let k = p.items.length - 1; k >= 0 && n > 0; k--) {
      const it = p.items[k]; if (it.code !== code || lockedItem(it)) continue;
      const grpSet = new Set(E.attachedGroup(p.items, it)); // השולחן עם הכיסאות שלו (גם שולחן נגרים בשורה)
      p.items = p.items.filter(o => !grpSet.has(o));
      k = p.items.length; n--; gone.push(code);
    }
  });
  dropOrphanChairs(p);
  if (gone.some(c => C[c].type === 'bench')) p.notes = (p.notes || []).filter(n => !/^שורות שולחנות נגרים/.test(n));
  if (gone.length) p.notes = (p.notes || []).concat(['הוסר לפי הרשימה שלך: ' + [...new Set(gone)].map(c => (gone.filter(x => x === c).length > 1 ? gone.filter(x => x === c).length + '× ' : '') + C[c].name).join(', ')]);
}
/* תלת-ממד מחוץ לשלב 3 (אייל 23.12): תמונות מבט-על לכל הצעה, וחלון סיבוב חופשי */
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
async function shots3d(list, w, cam) {
  await need3d();
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + (w || 640) + 'px;height:' + Math.round((w || 640) * 0.66) + 'px';
  document.body.appendChild(host);
  const sc = createScene(host); sc.resize(); const out = [];
  try { for (const r of list) { sc.update(r.room, r.items, r.centralWall, r.look); await sc.ready(); if (cam) sc.setCamera(cam); else sc.setOrbit(); for (let i = 0; i < 4; i++) await nextFrame(); out.push(sc.snapshot(w || 640)); } }
  finally { sc.dispose(); host.remove(); }
  return out;
}
function open3d(title, room, items, centralWall, look, listHtml) {
  const m = document.createElement('div'); m.className = 'modal3d';
  m.innerHTML = `<div class="box"><div class="hd"><b>${esc(title)}</b><button class="btn ghost sm" data-x>✕ סגירה</button></div><div class="v"></div><div class="hint">גוררים כדי לסובב, גלגלת או צביטה לזום</div>${listHtml || ''}</div>`;
  document.body.appendChild(m);
  let sc = null, open = true;
  need3d().then(() => { if (!open) return; sc = createScene(m.querySelector('.v')); sc.update(room, items, centralWall, look); sc.setOrbit(); }).catch(e => toast(e.message, 6000));
  const close = () => { open = false; if (sc) sc.dispose(); m.remove(); };
  m.querySelector('[data-x]').onclick = close; m.onclick = e => { if (e.target === m) close(); };
}
/* רשימת הרהיטים המוצעים בסידור (בלי שילוט CNC), לתצוגה ליד התלת-ממד */
function offerList(items) {
  const rows = E.bom(items).filter(r => C[r.code] && C[r.code].type !== 'cnc');
  return `<div class="offer">${rows.map(r => `<span>${r.qty > 1 ? r.qty + ' × ' : ''}${esc((r.code === 'X6' ? r.name.split(' · ')[0] : C[r.code].name).replace(/ \(.*\)$/, '').replace(/\(רוחב לפי הזמנה\) /, ''))}</span>`).join('')}</div>`;
}
/* מה באמת נכנס אחרי הסידור, וחלופות שכן נכנסות (נבדקות במנוע המהיר) */
function fitInfo(p) {
  const unmet = E.unmetNotes(p.layoutNotes);
  const fit = p.layoutSeating && p.layoutSeating.missing && p.layoutSeating.missing.length ? E.fitAlternatives(Object.assign({}, p.room, { centralWall: p.centralWall }), p.prefs, { items: p.items, seating: p.layoutSeating }) : null;
  return { unmet, alts: fit ? fit.alts : [], seating: p.layoutSeating, chairs: E.chairCount(p.items) };
}

let P = null, step = 'room', scene3 = null, photoSel = null;
function save() { store.save(P); renderHeader(); }
function toast(msg, ms) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), ms || 3500); }

/* ---------- כותרת ופרויקטים ---------- */
function renderHeader() {
  const ix = store.index();
  $('projList').textContent = 'החדרים שלי (' + ix.list.length + ')';
  const d = curDesign(), dirty = designDirty(), n = (P.designs || []).length;
  $('pname').textContent = P.name + ' · ' + r2(P.room.L) + '×' + r2(P.room.W) + ' מ׳' + (d ? ' · ' + d.name + (dirty ? ' (יש שינויים שלא נשמרו)' : '') : '');
  $('dsSave').textContent = d && !dirty ? 'העיצוב שמור ✓' : 'שמירת עיצוב'; $('dsSave').classList.toggle('ghost', !!d && !dirty);
  $('dsList').textContent = 'העיצובים שלי' + (n ? ' (' + n + ')' : '');
  document.querySelectorAll('#steps button').forEach(b => b.classList.toggle('on', b.dataset.step === step));
}
/* ---------- החדרים שלי (אייל 2.1.2027: "למה כל החדרים מופיעים בשם חדר חדש?") ----------
   שם נקבע לפני שהחדר נוצר. חדרים ישנים בלי שם מזהים לפי תמונה, מידות ותאריך, וכל חדר אפשר להמשיך או למחוק */
const NO_NAME = 'חדר חדש', unnamed = n => !String(n || '').trim() || /^חדר חדש( \d+)?$/.test(String(n).trim());
const freeRoom = (name, id) => freeName(store.index().list.filter(r => r.id !== id), name);
function useRoom(p) {
  P = p; themeShots = {}; designerRun = null; const ix = store.index(); ix.cur = p.id; store.saveIndex(ix); rememberRoom(P); repairRoom(P); fixFloor(P); save(); go('room');
}
async function openRoom(id) { if (id === P.id) return true; const p = await store.load(id); if (p) useRoom(p); else toast('החדר לא נטען. נסו לרענן את הדף'); return !!p; }
function renameRoom(id, v) { // מחזיר את השם שנקבע. שם ריק לא נשמר, ושם שכבר קיים מקבל מספר
  const row = store.index().list.find(r => r.id === id), was = id === P.id && !row ? P.name : (row || {}).name; v = String(v).trim(); if (!v || v === was) return was;
  v = freeRoom(v, id); if (id === P.id) { P.name = P.room.name = v; save(); } else store.rename(id, v); return v;
}
async function removeRoom(id) {
  const row = store.index().list.find(r => r.id === id), safe = await store.trash(id);
  if (!safe && !confirm('למחוק את "' + (row ? row.name : '') + '"? הדפדפן לא מאפשר לשמור עותק, ולכן אי אפשר יהיה לשחזר אותו.')) return false;
  store.remove(id);
  if (id === P.id) { // ממשיכים לחדר שנפתח אחרון; נמחק האחרון? חדר הדוגמה
    const rest = store.index().list.map(r => [r.id, (store.raw(r.id) || {}).updated || 0]).sort((a, b) => b[1] - a[1]); let p = null;
    for (const [k] of rest) if ((p = await store.load(k))) break;
    useRoom(p || newProject(true));
  } else renderHeader();
  return safe ? 'bin' : 'gone';
}
function askRoom() {
  const { m, close } = dialog('חדר חדש', `<form class="dsnew"><div class="f"><label for="nrName">שם החדר או המוסד</label><input id="nrName" maxlength="60" autocomplete="off" placeholder="לדוגמה: גן דרור, פינת מייקרים"></div><button class="btn">המשך</button></form>
    <p class="hint" id="nrMsg" role="status">אפשר לשנות את השם אחר כך.</p><button class="btn ghost sm" data-list>או להמשיך חדר קיים</button>`);
  m.querySelector('form').onsubmit = e => { e.preventDefault(); const v = $('nrName').value.trim(); if (!v) { $('nrMsg').textContent = 'כתבו שם, כדי שתמצאו את החדר אחר כך.'; return $('nrName').focus(); } close(); useRoom(newProject(false, v)); };
  m.querySelector('[data-list]').onclick = () => { close(); listRooms(); };
  $('nrName').focus();
}
async function listRooms() {
  const { m, close } = dialog('החדרים שלי', '<div data-body></div>'), body = m.querySelector('[data-body]'); let busy = false;
  const when = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '', count = (n, one, many) => n ? (n === 1 ? one : n + ' ' + many) : '';
  const act = fn => async () => { if (busy) return; busy = true; try { await fn(); } catch (e) { console.warn(e); toast('הפעולה לא הצליחה, ייתכן שאין מקום בדפדפן. שום דבר לא נמחק.', 6000); } busy = false; };
  async function paint() {
    await store.flush(); const bin = await store.trashed(), top = m.querySelector('.box').scrollTop;
    const rooms = store.index().list.map(r => ({ id: r.id, name: r.name, p: store.raw(r.id) || {} })).sort((a, b) => (b.id === P.id) - (a.id === P.id) || (b.p.updated || 0) - (a.p.updated || 0)), no = rooms.filter(r => unnamed(r.name)).length;
    body.innerHTML = `<div class="row"><button class="btn sm" data-new>+ חדר חדש</button>${no ? `<span class="hint">${no === 1 ? 'לחדר אחד' : 'ל-' + no + ' חדרים'} עוד אין שם. לוחצים על השם וכותבים.</span>` : ''}</div><div class="dsgrid" style="margin-top:12px">${rooms.map(({ id, name, p }) => {
      const on = id === P.id, R = p.room, st = p.prefs && E.STAGES[p.prefs.stage], ph = (p.photos || []).length, facts = [!p.askStage && st && st.name, R && r2(R.L) + '×' + r2(R.W) + ' מ׳', count(ph, 'תמונה אחת', 'תמונות') || 'בלי תמונות', count((p.renders || []).filter(r => r.status === 'done').length, 'הדמיה אחת', 'הדמיות'), count((p.designs || []).length, 'עיצוב שמור', 'עיצובים שמורים')].filter(Boolean);
      let plan = ''; try { plan = R ? planSvg(R, p.items || [], p.centralWall) : ''; } catch (e) { console.warn(e); }
      return `<div class="ds${on ? ' on' : ''}" data-room="${esc(id)}"><button class="dspic" data-go aria-label="המשך בחדר ${esc(name)}">${plan}</button>
        <input data-nm value="${esc(unnamed(name) ? '' : name)}" placeholder="${esc(name || NO_NAME)} · כתבו שם" maxlength="60" aria-label="שם החדר" title="לחיצה כדי לשנות את השם">
        <small>${esc(facts.join(' · '))}<br>${p.updated ? 'נפתח לאחרונה ' + when(p.updated) : ''}</small>
        <div class="row"><button class="btn sm" data-go>המשך</button>${on ? '<span class="pill">פתוח עכשיו</span>' : ''}<span class="sp"></span><button class="btn danger sm" data-rmroom aria-label="מחיקת ${esc(name)}">מחיקה</button></div></div>`;
    }).join('')}</div>${bin.length ? `<h3 style="margin:18px 0 4px">נמחקו לאחרונה</h3><p class="hint">אפשר לשחזר עד 30 יום מהמחיקה, בדפדפן הזה.</p>${bin.map((e, i) => `<div class="row rbin"><span><b>${esc(e.name || NO_NAME)}</b> <small>נמחק ${when(e.t)}</small></span><span class="sp"></span><button class="btn ghost sm" data-back="${i}">שחזור</button></div>`).join('')}` : ''}`;
    m.querySelector('.box').scrollTop = top;
    body.querySelector('[data-new]').onclick = () => { close(); askRoom(); };
    body.querySelectorAll('[data-room]').forEach(el => {
      const id = el.dataset.room, nm = el.querySelector('[data-nm]');
      el.querySelectorAll('[data-go]').forEach(b => b.onclick = act(async () => { if (await openRoom(id)) close(); }));
      nm.onchange = () => { try { const v = renameRoom(id, nm.value); nm.value = unnamed(v) ? '' : v; if (id === P.id && $('rName')) { $('rName').value = nm.value; $('rNo').hidden = !unnamed(v); } } catch (e) { toast('השם לא נשמר, ייתכן שאין מקום בדפדפן'); } };
      nm.onkeydown = e => { if (e.key === 'Enter') nm.blur(); };
      el.querySelector('[data-rmroom]').onclick = act(async () => { if (await removeRoom(id)) await paint(); });
    });
    body.querySelectorAll('[data-back]').forEach(b => b.onclick = act(async () => { await store.restore(bin[+b.dataset.back]); renderHeader(); await paint(); }));
    // התמונה הראשונה של החדר היא הדרך הקלה לזהות אותו; בלי תמונה נשארת תוכנית הקומה
    rooms.forEach(async ({ id, p }) => { const q = (p.photos || [])[0]; if (!q || !q.data) return; try { let u = q.data; if (u.startsWith(REF)) { const r = await pics.tx('img', 'readonly', s => s.get(u.slice(REF.length))); u = r && r.d; } if (!u) return; const im = new Image(); im.alt = ''; im.src = u; const el = [...body.querySelectorAll('[data-room]')].find(x => x.dataset.room === id); if (el) el.querySelector('.dspic').replaceChildren(im); } catch (e) { console.warn(e); } });
  }
  await paint();
}
$('projList').onclick = listRooms;
$('projNew').onclick = askRoom;
const deleteOpen = async () => { const n = P.name; if (await removeRoom(P.id) === 'bin') toast('"' + n + '" נמחק. אפשר לשחזר 30 יום דרך "החדרים שלי"', 7000); };
$('projMore').onclick = async () => {
  const a = prompt('פעולות: 1 = ייצוא לקובץ, 2 = ייבוא מקובץ, 3 = שכפול, 4 = מחיקה, 5 = טעינת חדר 1 לדוגמה', '1');
  if (a === '1') { const b = new Blob([JSON.stringify(P)], { type: 'application/json' }); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = 'maker-room-' + P.name + '.json'; l.click(); }
  else if (a === '2') $('jsonIn').click();
  else if (a === '3') { P = JSON.parse(JSON.stringify(P)); P.id = 'p' + Date.now().toString(36); P.name = P.room.name = freeRoom(P.name + ' (עותק)'); save(); go(step); }
  else if (a === '4' && confirm('למחוק את "' + P.name + '"' + ((P.designs || []).length ? ' עם ' + P.designs.length + ' העיצובים השמורים שלו' : '') + '?')) deleteOpen();
  else if (a === '5') { P = newProject(true); save(); go('room'); }
};
$('jsonIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const p = JSON.parse(await f.text()); p.id = 'p' + Date.now().toString(36); p.name = freeRoom(p.name || NO_NAME); if (p.room) p.room.name = p.name; P = p; save(); go('room'); } catch (x) { toast('הקובץ לא תקין'); } e.target.value = ''; };
document.querySelectorAll('#steps button').forEach(b => b.onclick = () => go(b.dataset.step));

/* ---------- עיצובים שמורים (אייל 24.12) ----------
   העבודה השוטפת נשמרת לבד כמו תמיד. עיצוב שמור משתנה רק בלחיצה על "עדכון", ולכן אפשר לנסות בלי לחשוש */
const curDesign = () => (P.designs || []).find(d => d.id === P.designId) || null;
const savedKeys = new WeakMap(); // מפתח ההשוואה של עותק שמור מחושב פעם אחת
const savedKey = d => { let k = savedKeys.get(d.data); if (k == null) savedKeys.set(d.data, k = designKey(d.data)); return k; };
const designDirty = () => { const d = curDesign(); return !d || designKey(designData(P)) !== savedKey(d); };
// הקיר המרכזי שנבחר הוא העדפה, לא מידה, ולכן שינוי שלו לא אומר שהסידור לא מתאים
const roomFit = k => { try { const a = JSON.parse(k); a.splice(3, 1); return JSON.stringify(a); } catch (e) { return null; } };
function syncRoom() { // המידות תוקנו בשלב 1: מסדרים לפני שממשיכים או שומרים
  if (!P.items.length || P.layoutRoom === roomKey(P.room)) return;
  relayoutToRoom(P); P.prompt = P.promptManual ? P.prompt : null; save(); toast('הרהיטים סודרו מחדש לפי המידות שתיקנת');
}
function saveDesign(name) { // name = עיצוב חדש, בלי name = עדכון הפתוח
  if (P.askStage) return toast('קודם בוחרים למי החדר: גן, יסודי או תיכון');
  if (step === 'room') syncRoom();
  P.designs = P.designs || [];
  let d = name ? null : curDesign();
  const fits = P.renders.filter(r => r.stamp === designStamp(P) && !geoDiff(r.geo, geoOf(P)) && !otherDesign(r));
  if (!d) { d = { id: E.uid('d') + Date.now().toString(36), name, created: Date.now() }; P.designs.push(d); }
  d.data = designData(P); d.data.layoutRoom = P.layoutRoom || roomKey(P.room); d.saved = Date.now(); d.shot = null; P.designId = d.id;
  fits.forEach(r => { r.designs = [...new Set((r.designs || []).concat(d.id))]; });
  save(); toast('נשמר: ' + d.name);
  shootDesign(P, d);
  return d;
}
/* תמונת הכרטיס מצוירת ברקע אחרי השמירה. אם היא נכשלת או שעברו לחדר אחר, הכרטיס מציג את תוכנית הקומה */
async function shootDesign(p, d) {
  const data = d.data;
  try {
    const [u] = await shots3d([{ room: p.room, items: data.items, centralWall: data.centralWall, look: data.look }], 480);
    if (d.data !== data || P.id !== p.id || !(P.designs || []).includes(d)) return;
    d.shot = u; save(); const el = document.querySelector(`[data-dspic="${d.id}"]`); if (el) el.innerHTML = `<img src="${u}" alt="">`;
  } catch (e) { console.warn('design shot', e); }
}
function loadDesign(d) {
  const moved = d.data.roomMoved || roomFit(d.data.layoutRoom) !== roomFit(roomKey(P.room));
  P = migrate(openDesign(P, d)); P.layoutRoom = roomKey(P.room);
  if (moved) P.roomMoved = true;
  themeShots = {}; designerRun = null;
  save(); go(step === 'room' ? 'plan' : step);
  toast('פתוח לעריכה: ' + d.name + (moved ? '. מידות החדר תוקנו מאז שנשמר, בדקו את הסידור בשלב 2' : ''), moved ? 7000 : 3500);
}
function dialog(title, body) {
  const m = document.createElement('div'), back = document.activeElement; m.className = 'modal3d dsm';
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="hd"><b>${esc(title)}</b><button class="btn ghost sm" data-x>✕ סגירה</button></div>${body}</div>`;
  const close = () => { document.removeEventListener('keydown', esc1, true); m.remove(); if (back && back.isConnected) back.focus(); };
  const esc1 = e => { if (e.key === 'Escape' && [...document.querySelectorAll('.dsm')].pop() === m) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc1, true);
  m.querySelector('[data-x]').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  document.body.appendChild(m); return { m, close };
}
/* next = עיצוב שעומדים לפתוח: אז יש גם אפשרות לפתוח בלי לשמור */
function askSave(next) {
  const d = curDesign();
  const { m, close } = dialog(next ? 'לשמור לפני שפותחים את "' + next.name + '"?' : 'שמירת עיצוב', `
    ${next ? `<p>${d ? 'ב"' + esc(d.name) + '" יש שינויים שלא נשמרו.' : 'מה שפתוח עכשיו עוד לא נשמר כעיצוב.'}</p>` : ''}
    ${d ? `<div class="row"><button class="btn" data-up>עדכון "${esc(d.name)}"</button><span class="hint">מחליף את הגרסה השמורה</span></div>` : ''}
    <form class="dsnew"><div class="f"><label for="dsName">${d ? 'או שמירה כעיצוב חדש, בשם' : 'שם העיצוב'}</label><input id="dsName" maxlength="60" value="${esc(freeName(P.designs))}"></div><button class="btn${d ? ' ghost' : ''}">${d ? 'שמירה כעיצוב חדש' : 'שמירה'}</button></form>
    ${next ? '<button class="btn danger sm" data-skip>פתיחה בלי לשמור</button>' : '<p class="hint">נשמרים הסידור, הצבעים, התוספות והמחירים. מידות החדר, התמונות ופרטי הלקוח משותפים לכל העיצובים של החדר.</p>'}`);
  const done = name => { close(); saveDesign(name); if (next) loadDesign(next); };
  if (d) m.querySelector('[data-up]').onclick = () => done();
  m.querySelector('form').onsubmit = e => { e.preventDefault(); done(freeName(P.designs, $('dsName').value.trim())); };
  if (next) m.querySelector('[data-skip]').onclick = () => { close(); loadDesign(next); };
  if (d) m.querySelector('[data-up]').focus(); else $('dsName').select();
}
function listDesigns() {
  const { m, close } = dialog('העיצובים של ' + P.name, '<div data-body></div>');
  const paintList = () => {
    const list = (P.designs || []).slice().sort((a, b) => b.saved - a.saved), dirty = designDirty();
    m.querySelector('[data-body]').innerHTML = list.length ? `<div class="dsgrid">${list.map(d => {
      const on = d.id === P.designId, n = P.renders.filter(r => r.status === 'done' && (r.designs || []).includes(d.id)).length;
      return `<div class="ds${on ? ' on' : ''}"><button class="dspic" data-open="${d.id}" data-dspic="${d.id}" aria-label="פתיחת ${esc(d.name)}">${d.shot ? `<img src="${d.shot}" alt="">` : planSvg(P.room, d.data.items, d.data.centralWall)}</button>
        <input data-name="${d.id}" value="${esc(d.name)}" maxlength="60" aria-label="שם העיצוב" title="לחיצה כדי לשנות את השם">
        <small>${E.chairCount(d.data.items)} כיסאות${n ? ' · ' + (n === 1 ? 'הדמיה אחת' : n + ' הדמיות') : ''} · ${new Date(d.saved).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
        <div class="row">${on && !dirty ? '<span class="pill">פתוח עכשיו</span>' : `<button class="btn sm" data-open="${d.id}">${on ? 'חזרה לגרסה השמורה' : 'פתיחה לעריכה'}</button>`}<span class="sp"></span><button class="btn danger sm" data-del-ds="${d.id}" aria-label="מחיקת ${esc(d.name)}">מחיקה</button></div></div>`;
    }).join('')}</div>` : '<p>עוד אין עיצובים שמורים לחדר הזה. "שמירת עיצוב" שומרת את מה שפתוח עכשיו, ואפשר להמשיך לנסות בלי לאבד אותו.</p>';
    const by = id => P.designs.find(d => d.id === id);
    m.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
      const d = by(b.dataset.open), on = d.id === P.designId;
      if (on && !dirty) return close();
      if (on) { if (confirm('לחזור לגרסה השמורה של "' + d.name + '"? השינויים שלא נשמרו יימחקו.')) { close(); loadDesign(d); } return; }
      close(); if (dirty) askSave(d); else loadDesign(d);
    });
    m.querySelectorAll('[data-name]').forEach(i => i.onchange = () => { const d = by(i.dataset.name), v = i.value.trim(); if (v && v !== d.name) { d.name = freeName(P.designs, v); save(); } i.value = d.name; });
    m.querySelectorAll('[data-del-ds]').forEach(b => b.onclick = () => {
      const d = by(b.dataset.delDs); if (!confirm('למחוק את העיצוב "' + d.name + '"? ' + (d.id === P.designId ? 'מה שפתוח עכשיו על המסך יישאר.' : 'אי אפשר לשחזר אותו.'))) return;
      P.designs = P.designs.filter(x => x !== d); if (P.designId === d.id) P.designId = null; save(); paintList();
    });
  };
  paintList();
}
$('dsSave').onclick = () => { if (curDesign() && !designDirty()) listDesigns(); else askSave(); };
$('dsList').onclick = listDesigns;

function go(s) {
  if (P.askStage && s !== 'room') { toast('קודם בוחרים למי החדר: גן, יסודי או תיכון'); s = 'room'; }
  if (step === 'room' && s !== 'room') syncRoom();
  if (realJob) { realJob.cancel(); realJob = null; } if (scene3) { scene3.dispose(); scene3 = null; } step = s; renderHeader();
  if (s === '3d' && !createScene) { $('main').innerHTML = '<p class="hint" style="text-align:center;padding:60px">טוען את התלת-ממד…</p>'; need3d().then(() => { if (step === '3d') go('3d'); }).catch(e => { if (step === '3d') $('main').firstChild.textContent = e.message; }); return; }
  ({ room: viewRoom, plan: viewPlan, '3d': view3d, render: viewRender, out: viewOut, quote: viewQuote })[s](); window.scrollTo(0, 0); }

/* ---------- תמונות ---------- */
function resizeImage(src, max) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.82)); };
    img.onerror = rej; img.src = src;
  });
}
function videoFrames(file, n) {
  return new Promise(res => {
    const v = document.createElement('video'), url = URL.createObjectURL(file), out = [];
    v.muted = true; v.playsInline = true; v.src = url;
    v.onloadedmetadata = async () => {
      for (let i = 0; i < n; i++) {
        await new Promise(r => { v.onseeked = r; v.currentTime = v.duration * (0.1 + 0.8 * i / Math.max(1, n - 1)); });
        const s = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        out.push(c.toDataURL('image/jpeg', 0.82));
      }
      URL.revokeObjectURL(url); res(out);
    };
    v.onerror = () => res(out);
  });
}
$('fileIn').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  toast('מעבד ' + files.length + ' קבצים…');
  for (const f of files) {
    if (f.type.startsWith('video/')) { (await videoFrames(f, 4)).forEach((d, i) => P.photos.push({ id: 'ph' + Date.now().toString(36) + i, name: f.name + ' #' + (i + 1), data: d })); }
    else { const d = await resizeImage(URL.createObjectURL(f), 1280); P.photos.push({ id: 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: f.name, data: d }); }
  }
  save(); go(step);
};
function photosHtml(selectable) {
  return '<div class="photos">' + P.photos.map(ph => `<div class="ph${selectable && photoSel === ph.id ? ' on' : ''}" data-ph="${ph.id}"><img src="${ph.data}" alt=""><button class="x" data-del="${ph.id}" title="מחיקה">×</button>${ph.cam ? `<span class="pill${ph.matched ? '' : ' warn'}" style="position:absolute;bottom:4px;right:4px">${ph.matched ? '✓ מותאם לתמונה' : '📷 זווית משוערת'}</span>` : ''}</div>`).join('') + '</div>';
}
function bindPhotos(onPick) {
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = ev => { ev.stopPropagation(); P.photos = P.photos.filter(p => p.id !== b.dataset.del); save(); go(step); });
  document.querySelectorAll('[data-ph]').forEach(d => d.onclick = () => onPick && onPick(d.dataset.ph));
}

/* ---------- שלב 1: החדר ---------- */
// מה נמדד בסרט מידה. הביטחון שה-AI החזיר לא משתנה, אבל מידה שנמדדה כבר לא תלויה בו
const MEASURES = [['L', 'רוחב'], ['W', 'עומק'], ['H', 'גובה תקרה'], ['door', 'דלתות'], ['window', 'חלונות']];
const measuredOf = p => MEASURES.filter(([k]) => (p.measured || {})[k]);
const missingOf = p => MEASURES.filter(([k]) => !(p.measured || {})[k]).map(m => m[1]);
const estPct = p => Math.round(((p.estimate && p.estimate.confidence) || 0) * 100);
function measurePill() {
  const n = measuredOf(P).length;
  return n === MEASURES.length ? '<span class="pill">✓ כל המידות נמדדו</span>'
    : `<span class="pill ${P.estimate.confidence < 0.6 ? 'warn' : ''}">ביטחון ${estPct(P)}%</span>${n ? ` <span class="pill">נמדדו ${n} מתוך ${MEASURES.length}</span>` : ''}`;
}
// החדר מתוכנן כקנבס ריק והכלי בוחר את הקיר המרכזי, ולכן משפטים של ה-AI על קיר מרכזי (ועל ארון שתופס אותו) לא מוצגים
/* הרצפה היא הרצפה שבתמונה (אייל 30.12: "לא טוב שהרצפה הופכת לפרקט"). מה שה-AI זיהה, ובהערכות ישנות לפי ההערות. בחירה ידנית קובעת */
const floorSeen = est => { if (!est) return null; if (E.FLOORS[est.floor]) return est.floor; const t = String(est.notes || ''); return /טרצו|terrazzo/i.test(t) ? 'terrazzo' : /פרקט/.test(t) ? 'wood' : /PVC|לינוליאום/i.test(t) ? 'vinyl' : /אריח|מרצפ|קרמיק|פורצלן/.test(t) ? 'tile' : null; };
function fixFloor(p) {
  const f = p && !p.floorSet && p.photos && p.photos.length && floorSeen(p.estimate); if (!f || E.lookOf(p.look).floor === f) return false;
  p.look = Object.assign({}, E.lookOf(p.look), { floor: f }); p.prompt = null; return true;
}
const floorField = id => `<div class="f"><label for="${id}">הרצפה בחדר (כמו שהיא היום)</label><select id="${id}">${Object.keys(E.FLOORS).map(k => `<option value="${k}"${E.lookOf(P.look).floor === k ? ' selected' : ''}>${esc(E.FLOORS[k][1])}</option>`).join('')}</select></div>`;
const setFloor = v => { P.look = Object.assign({}, E.lookOf(P.look), { floor: v }); P.floorSet = true; if (!P.promptManual) P.prompt = null; themeShots = {}; save(); };
const estNotes = t => String(t || '').split(/(?<=[.!?])\s+/).filter(x => !/קיר (ה)?מרכזי/.test(x)).join(' ');
/* ---------- למי החדר (אייל 29.12): ההחלטה הראשונה. ממנה נגזרים הגבהים, הסידור, הצבעים, ההשראה והציוד ---------- */
const curStage = () => (P.prefs && E.STAGES[P.prefs.stage]) ? P.prefs.stage : null;
/* פינה או חדר (אייל 30.12: "בגנים ברוב המקרים מדובר בפינה שרוצים להקצות"): בגן ברירת המחדל היא פינה עם 2 קירות. walls = הקירות שיש */
const WALL_SETS = [['NW', 'שניים: למעלה ומשמאל'], ['NE', 'שניים: למעלה ומימין'], ['SW', 'שניים: למטה ומשמאל'], ['SE', 'שניים: למטה ומימין'], ['ENW', 'שלושה: פתוח למטה'], ['ESW', 'שלושה: פתוח למעלה'], ['ENS', 'שלושה: פתוח משמאל'], ['NSW', 'שלושה: פתוח מימין'], ['N', 'אחד: למעלה'], ['S', 'אחד: למטה'], ['W', 'אחד: משמאל'], ['E', 'אחד: מימין']];
const photoYaws = () => P.photos.filter(p => p.cam).map(p => p.cam.yaw); // כל התמונות הן של אותו חלל מזוויות שונות (אייל 2.1.2027), וקיר שצולם הוא קיר אמיתי
const wallSet = R => E.WALLS.filter(w => !E.isOpen(R, w)).sort().join('');
// בחרת "פינה" במפורש: תמיד 2 קירות, גם אם זוהו 3
const cornerOpen = () => { const o = E.defaultOpen(P.room, photoYaws()); return o.length === 2 ? o : E.defaultOpen(Object.assign({}, P.room, { openings: [], shut: [] })); };
function setPlace(open) {
  if (!(P.prefs || {}).basic) return setStage('gan', open); // חדר גן שסודר לפני חבילת הבסיס עובר אליה
  pushHistory(); const ex = collectExtras(P, !!P.prefs.cart); P.prefs = Object.assign({}, P.prefs, { extras: ex.extras, sizes: ex.sizes });
  E.setOpen(P.room, open); P.lastDesign = null; P.prompt = null; themeShots = {}; relayout(P); save();
}
function setStage(stage, open) {
  const first = !!P.askStage;
  if (!first) { pushHistory(); Object.assign(P.history[P.history.length - 1], { toolsTier: P.toolsTier || 'ext', toolsCost: P.toolsCost != null ? P.toolsCost : null, toolsEdits: P.toolsEdits || {}, paint: P.paint !== false }); }
  const ex = collectExtras(P, !!(P.prefs && P.prefs.cart)); // מה שהוספת בעצמך נשאר
  if (stage !== 'gan') E.setOpen(P.room, []);
  else if (open) E.setOpen(P.room, open);
  else if (first) { // המידות של חדר חדש הן רק דוגמה: לפינה בגן מתחילים מ-5×4 בלי פתחים
    if (!P.photos.length && !P.estimate && !Object.keys(P.measured || {}).length && P.room.L === 6 && P.room.W === 7) Object.assign(P.room, { L: 5, W: 4, openings: [] });
    E.setOpen(P.room, E.defaultOpen(P.room, photoYaws()));
  }
  P.prefs = E.stagePrefs(Object.assign({}, P.prefs, { extras: ex.extras, sizes: ex.sizes }), stage);
  P.look = E.stageLook(P.look, stage); P.toolsTier = 'age'; P.toolsCost = null; P.toolsEdits = {}; P.paint = !P.prefs.basic; // בחבילת הבסיס לגן הצביעה והאיורים הם תוספת (סימון בשלב 5)
  delete P.askStage; delete P.prevLayout; P.promptManual = false; P.prompt = null; P.lastDesign = null; themeShots = {}; designerRun = null;
  relayout(P); save();
}
/* מה שמשתנה בתוך השכבה: הפינה בגן, הכיתות ביסודי, ומספר המדפסות. מופיע גם בשלב 1 וגם בשלב 2 */
/* חלון או דלת על צד שסומן "בלי קיר" לא מופיעים בתלת-ממד ובהדמיה (אייל 30.12: "בתמונה אחת יש חלון"). מציגים את זה, ולא מעלימים בשקט */
/* חצי קיר (אייל 2.1.2027: "יש שם חומה, חצי קיר, שצריך לתת אומדן של הגודל שלו, ולא משהו אחר"). ניתוח התמונות קרא לו "קיר עם אולי חלון גבוה מעליו":
   פתח גבוה על צד פתוח הוא האוויר שמעל חצי קיר. האורך מהניתוח; הגובה 1.2, כי האדן של מה שרואים מעל הקיר הוא לא הגובה שלו */
const halfLen = len => r2(Math.min(len, Math.max(1.8, len / 2)));
function toHalfWall(p) {
  const R = p.room, H = R.H || 2.8, high = o => o.type === 'window' && !o.byHand && o.sill >= 0.8 && E.isOpen(R, o.wall) && !(R.openings || []).some(x => x.wall === o.wall && E.isBorder(x));
  const hit = (p.doubts || []).concat(R.shut || []).filter(high); if (!hit.length) return false;
  hit.forEach((o, i) => { if (hit.findIndex(x => x.wall === o.wall) !== i) return; const len = E.wallLen(R, o.wall); let a = Math.max(0, o.offset), b = Math.min(len, a + o.width); if (a < 0.4) a = 0; if (len - b < 0.4) b = len;
    if (b - a < halfLen(len)) { if (b === len) a = len - halfLen(len); else if (!a) b = halfLen(len); } // הוא יוצא מהתמונה, ולכן לא קצר ממה שרואים בה
    R.openings.push({ id: E.uid('o'), wall: o.wall, type: 'low', offset: r2(a), width: r2(b - a), sill: 1.2, height: r2(H - 1.2), depth: 0, label: 'חצי קיר', est: true }); });
  p.doubts = (p.doubts || []).filter(o => !hit.includes(o)); if (!p.doubts.length) delete p.doubts;
  if (R.shut) { R.shut = R.shut.filter(o => !hit.includes(o)); if (!R.shut.length) delete R.shut; }
  return true;
}
/* נישה חייבת פתח (אייל 2.1.2027: "במקום שהחלל יהיה פתוח לכיוון אחד, נישה, הוא חדר"): חצי קיר שיוצא מהתמונה נרשם לכל אורך הצד הפתוח היחיד, והחלל נסגר מ-4 צדדים.
   הוא נשאר צמוד לקיר שצולם, והמשך הצד הוא הפתח. מידה שהוקלדה ביד לא משתנה */
const noWayIn = R => E.isCorner(R) && !(R.openings || []).some(o => o.type === 'door') && !R.open.some(w => E.openGaps(R, w).some(q => q[1] - q[0] >= 0.7));
const estHalf = (p, w) => { const len = E.wallLen(p.room, w), n = r2(Math.min(halfLen(len), Math.max(0.4, len - 0.9))); p.room.openings.push(Object.assign({ id: E.uid('o'), wall: w, type: 'low', sill: 1.2, height: r2((p.room.H || 2.8) - 1.2), depth: 0, label: 'חצי קיר', offset: halfAtEnd(w, p) ? r2(len - n) : 0, width: n, est: true })); };
/* הניתוח כותב בהערות שרואים מחיצה או חצי קיר, אבל לפעמים לא רושם אותו (החדר של אייל, 2.1.2027 16:25). הצד הפתוח היחיד הוא המקום שלו */
function halfFromNotes(p) {
  const R = p.room, n = (p.estimate || {}).notes || ''; if (p.wallsSet || (R.open || []).length !== 1 || (R.openings || []).some(E.isBorder) || !/(חצי[- ]קיר|מחיצה)/.test(n) || /(אין|בלי|לא (נראית|רואים|נראה)) (מחיצה|חצי[- ]קיר)/.test(n)) return false;
  estHalf(p, R.open[0]); return true;
}
function openNiche(p) {
  const R = p.room; if (!noWayIn(R)) return false;
  const o = R.openings.filter(x => x.type === 'low' && !x.byHand && E.isOpen(R, x.wall)).sort((a, b) => b.width - a.width)[0]; if (!o) return false;
  const len = E.wallLen(R, o.wall), n = Math.min(halfLen(len), r2(len - 0.9)); if (n < 0.4) return false;
  o.offset = halfAtEnd(o.wall, p) ? r2(len - n) : 0; o.width = n; o.est = true; return true;
}
/* איפה הפתח (אייל 2.1.2027: "צריך לאתר את הפתח מהתמונה", "שמת ספריית חומרים במעבר שאמור להיות פתוח").
   הניתוח מחזיר לכל צד איזה קטע ממנו כל תמונה מראה (seen). כל התמונות הן של אותו חלל, ולכן קיר שנראה באחת מהן הוא קיר. קטע שנראה פתוח הוא הפתח. אם לא נראה פתח:
   צד שלם שאף תמונה לא מראה הוא המעבר (משם צילמו), ורק אחריו קטע לא מצולם ליד חצי קיר */
const OPPO = { N: 'S', S: 'N', E: 'W', W: 'E' };
const yawWall = y => ['N', 'E', 'S', 'W'][((Math.round((y || 0) / 90) % 4) + 4) % 4];
const behindPhoto = p => { const ph = (p.photos || [])[0]; return OPPO[ph && ph.cam ? yawWall(ph.cam.yaw) : 'N']; };
function openSide(p, w, keep) { // w הוא המעבר. חצי קיר בצד אחר נשאר, וצד אחר נשאר קיר
  const R = p.room, all = (R.openings || []).concat(R.shut || []); R.openings = all.filter(o => o.wall !== w || o.type === 'low' && keep); delete R.shut;
  E.setOpen(R, E.WALLS.filter(x => x === w || R.openings.some(o => o.wall === x && o.type === 'low')));
}
function placeEntry(p, seen, openSides) {
  delete p.entry; const R = p.room, H = R.H || 2.8, had = (R.openings || []).some(o => o.type === 'door'); if (p.wallsSet && E.isCorner(R) || !Array.isArray(seen) || !seen.length || had) return false;
  const spans = seen.filter(s => s && E.WALLS.includes(s.wall) && s.to > s.from).map(s => ({ wall: s.wall, kind: s.kind, a: Math.max(0, +s.from), b: Math.min(E.wallLen(R, s.wall), +s.to) })).filter(s => s.b - s.a > 0.1);
  const on = w => spans.filter(s => s.wall === w), cand = [], also = []; if (!spans.length) return false;
  E.WALLS.forEach(w => { const len = E.wallLen(R, w), hint = (on(w).some(s => s.kind === 'low') ? 2 : 0) + ((openSides || []).includes(w) ? 1 : 0); let cur = 0;
    on(w).filter(s => s.kind === 'open' && s.b - s.a >= 0.6).forEach(s => cand.push({ wall: w, a: s.a, b: s.b, seen: true, n: 20 + hint }));
    if (!on(w).length) { cand.push({ wall: w, a: 0, b: len, seen: false, n: w === behindPhoto(p) ? 12 : 10 }); return; }
    on(w).sort((x, y) => x.a - y.a).concat([{ a: len, b: len }]).forEach(s => { if (s.a - cur >= 0.6) cand.push({ wall: w, a: cur, b: s.a, seen: false, n: hint }); cur = Math.max(cur, s.b); }); });
  const c = cand.sort((x, y) => y.n - x.n || y.b - y.a - x.b + x.a)[0]; if (!c) return false;
  cand.forEach(x => { if (x.wall !== c.wall && !also.includes(x.wall)) also.push(x.wall); });
  // קטע שלא רואים בו קיר, ומשני צידיו רואים קיר מלא: מעבר בתוך הקיר (אייל 2.1.2027: נכנסים גם מימין וגם משמאל). הקיר נשאר קיר, עם פתח ברוחב הזה
  const inWall = x => x.b - x.a <= 2.2 && on(x.wall).some(s => s.kind === 'wall' && Math.abs(s.b - x.a) < 0.06) && on(x.wall).some(s => s.kind === 'wall' && Math.abs(s.a - x.b) < 0.06), pass = x => R.openings.push({ id: E.uid('o'), wall: x.wall, type: 'door', pass: true, seen: true, offset: r2(x.a), width: r2(x.b - x.a), sill: 0, height: H, depth: 0, label: 'מעבר פתוח', est: true });
  // קטע צר שלא צולם, מול הפתח: ה-AI מתח את הקירות זה לקראת זה. לא מנחשים שם קיר, אלא מעבר ברוחב 80 ס״מ לפחות, ושואלים
  E.WALLS.filter(w => w === OPP[c.wall]).forEach(w => { const l = on(w).sort((x, y) => x.a - y.a); l.slice(1).forEach((s, i) => { const a = l[i].b, g = s.a - a, m = (a + s.a) / 2; if (g >= 0.1 && g < 0.6 && l[i].kind === 'wall' && s.kind === 'wall' && m > c.a - 0.4 && m < c.b + 0.4) { const o = Math.max(0, Math.min(E.wallLen(R, w) - 0.8, m - 0.4)); l[i].b = o; s.a = o + 0.8; cand.push({ wall: w, a: o, b: o + 0.8, seen: false, n: 0 }); } }); });
  const passes = cand.filter(inWall); if (inWall(c)) { E.setOpen(R, E.WALLS.filter(w => on(w).some(s => s.kind === 'low'))); passes.forEach(pass); p.entry = { wall: c.wall, seen: c.seen, also: [] }; return true; }
  const whole = c.b - c.a > E.wallLen(R, c.wall) - 0.05, border = (w, s) => { // מה שנראה בצד פתוח הוא הגבול שלו
    const len = E.wallLen(R, w); let x = R.openings.find(o => o.wall === w && o.type === s.kind && Math.min(o.offset + o.width, s.b) - Math.max(o.offset, s.a) > 0.1);
    if (!x) { x = { id: E.uid('o'), wall: w, type: s.kind, depth: 0, sill: s.kind === 'low' ? 1.2 : 0, height: s.kind === 'low' ? r2(H - 1.2) : H, label: s.kind === 'low' ? 'חצי קיר' : 'קטע קיר' }; R.openings.push(x); }
    Object.assign(x, { offset: r2(s.a), width: r2(s.b - s.a) }); if (s.kind === 'low') { x.est = true; if (whole) { x.offset = 0; x.width = len; } } }; // הנישה נפתחת בצד אחר, ולכן חצי הקיר נמשך עד סוף הצד
  openSide(p, c.wall, !whole); E.setOpen(R, E.WALLS.filter(w => w === c.wall || E.isOpen(R, w) || on(w).some(s => s.kind === 'low')));
  E.WALLS.filter(w => E.isOpen(R, w)).forEach(w => { const l = on(w).filter(s => s.kind === 'low' || s.kind === 'wall' && !whole); if (l.length) R.openings = R.openings.filter(o => o.wall !== w || o.type !== 'wall'); l.forEach(s => border(w, s)); });
  if (!whole) passes.forEach(pass); p.entry = { wall: c.wall, seen: c.seen, also: also.filter(w => whole || !passes.some(x => x.wall === w)) }; return true;
}
/* בדיקה אחת של חדר גן שמור, במקום ארבעה תיקונים שכל אחד מהם סידר את החדר מחדש (אייל 2.1.2027: "תבדוק את הקוד מהתחלה").
   כל שלב משנה רק צדדים ופתחים. אם משהו השתנה: סידור אחד, ביטול אחד והודעה אחת. קירות שנבחרו ביד (wallsSet) לא נפתחים ולא נסגרים, וכל שלב רץ פעם אחת לחדר */
function repairSides(p) {
  const R = p.room, why = [], faced = photoYaws().map(yawWall), half = w => (R.openings || []).some(o => o.wall === w && o.type === 'low' && !o.byHand);
  if (!p.nicheSeen && !p.wallsSet) { const next = E.provenOpen(R, photoYaws()); if (next) { p.nicheSeen = true; E.setOpen(R, next); why.push('walls'); } } // קיר שיש בו חלון או שצולם, וסומן פתוח
  if (!(p.items || []).length) return why;
  if (!p.entrySeen && (p.photos || []).length && (!E.isCorner(R) || noWayIn(R)) && !(R.openings || []).concat(p.doubts || []).some(o => o.type === 'door')) { // סגור מארבעה צדדים ובלי דלת
    const back = behindPhoto(p), side = [back].concat(E.WALLS.filter(w => half(w))).filter(w => !faced.includes(w) && !(R.openings || []).some(o => o.wall === w && o.type === 'window'))[0]; // קיר שתמונה אחרת מראה הוא לא המעבר
    if (side) { p.entrySeen = true; delete p.wallsSet; openSide(p, side, side !== back); p.entry = { wall: side, seen: false, also: [] }; why.push('entry'); }
  }
  if (!p.halfSeen) { const added = toHalfWall(p) || halfFromNotes(p); if (openNiche(p) || added) { p.halfSeen = true; why.push(added ? 'half' : 'niche'); } }
  return why;
}
function repairRoom(p) {
  if (!p || p.askStage || !LS || !p.prefs || p.prefs.stage !== 'gan') return; (p.photos || []).forEach(ph => { delete ph.other; });
  const room = JSON.parse(JSON.stringify(p.room)), was = Object.assign(snapshot(), { layoutVer: p.layoutVer, prompt: p.prompt || null, room, doubts: p.doubts || [], wallsSet: p.wallsSet });
  was.why = repairSides(p); if (fullWindows(p.room, p.photos, p.measured)) was.why.push('window');
  // קיר הכוח לא מול הצד הפתוח היחיד: רואים אותו רק מהכיוון ההפוך לתמונה. בודקים רק אם שום דבר אחר לא השתנה, כי סידור חדש ממילא שם אותו נכון
  const op = (p.room.open || []).length === 1 && OPP[p.room.open[0]]; if (!was.why.length && op && !p.powerSeen && !p.room.centralWall && (p.items || []).length && p.centralWall !== op) { p.powerSeen = true; if (layoutFor(p.room, p.prefs).centralWall === op) was.why.push('power'); }
  if (!was.why.length) return;
  if (was.why.some(x => x !== 'window')) p.halfSeen = p.powerSeen = true;
  const next = p.room; p.room = room; pushHistory(); p.history[p.history.length - 1].room = JSON.parse(JSON.stringify(room)); p.room = next;
  relayoutToRoom(p); p.powerFix = was; p.lastDesign = null; p.prompt = null;
}
/* חלון שהתמונה חתכה בראשו (אייל 2.1.2027): קצה התמונה נשמר כאילו הוא ראש החלון, והחלון יצא בגובה חצי מטר. הראש המקובל הוא כ-2.2 מ׳ */
function fullWindows(room, photos, ms) {
  let n = 0; const cut = o => (photos || []).some(ph => ['01', '11'].some(q => { const m = (ph.marks || {})[`o:${o.id}:${q}`]; return m && m.v < 0.04; }));
  if (!(ms || {}).window) (room.openings || []).forEach(o => { const top = Math.min((room.H || 2.8) - 0.1, 2.2); if (o.type === 'window' && o.height < 0.8 && (o.sill || 0) + o.height < top - 0.1 && cut(o)) { o.height = r2(top - (o.sill || 0)); o.est = true; n++; } });
  return n;
}
const entryHtml = () => { const e = P.entry, g = e && E.isOpen(P.room, e.wall) && E.openGaps(P.room, e.wall).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; if (!g) return '';
  const side = (sideNames().find(x => x[0] === e.wall) || [0, E.WALL_NAMES[e.wall]])[1];
  return `<div class="fitbox"><b>המעבר: ${esc(side)}, כ-${r2(g[1] - g[0])} מ׳.</b> ${e.seen ? 'הוא נראה בתמונות.' : 'הצד הזה לא מצולם כקיר, ולכן הוא נשאר פתוח ובלי רהיטים. אם הכניסה בצד אחר, משנים כאן למעלה.'}${(P.room.openings || []).some(E.isPass) ? ' <b>יש גם מעבר בקיר שממול, ולכן כל הרצועה ביניהם נשארת פנויה.</b>' : ''}</div>${gapAskHtml()}`; };
/* קטע שאף תמונה לא מראה: הכלי משאיר בו מעבר ושואל, ולא מנחש קיר (אייל 2.1.2027) */
const gapAskHtml = () => (P.room.openings || []).filter(o => E.isPass(o) && o.est).map(o => `<div class="fitbox"><b>מה יש בקטע שאף תמונה לא מראה?</b> ${esc((sideNames().find(x => x[0] === o.wall) || [0, E.WALL_NAMES[o.wall]])[1])}, כ-${o.width} מ׳. בתוכנית הוא מסומן "פתוח לגן". בינתיים השארנו שם מעבר. גם העומק של החדר חובר משתי תמונות, ולכן כדאי למדוד אותו בסרט.<div class="row"><button class="btn sm" data-gap="${o.id}" data-yes="1">יש שם מעבר</button><button class="btn ghost sm" data-gap="${o.id}">יש שם קיר</button></div></div>`).join('');
function bindGaps(refresh) {
  document.querySelectorAll('[data-gap]').forEach(b => b.onclick = () => {
    const o = P.room.openings.find(x => x.id === b.dataset.gap); if (!o) return;
    if (b.dataset.yes) { delete o.est; o.byHand = true; } else setSide(o.wall, 'wall');
    save(); refresh(); toast(b.dataset.yes ? 'המעבר נשאר, ובלי רהיטים לפניו' : 'הקטע סומן כקיר, והחדר סודר מחדש');
  });
}
const FIX_TEXT = { walls: '<b>קיר שצולם חזר להיות קיר.</b> הוא היה מסומן קודם כפתוח.', entry: '<b>המעבר נפתח.</b> החדר היה שמור סגור מארבעה צדדים. בצד של הכניסה אין רהיטים.', half: '<b>נוסף חצי הקיר שרואים בתמונה.</b> הגודל הוא אומדן.', niche: '<b>החלל הוא שוב נישה, פתוחה לצד אחד.</b> חצי הקיר נמשך לאורך כל הצד וסגר אותה. עכשיו הוא צמוד לקיר החלון, וההמשך שלו פתוח. האורך הוא אומדן.', window: '<b>החלון חזר לגובה מלא.</b> התמונה חתכה אותו למעלה, ולכן הוא נשמר נמוך מדי. הגובה הוא אומדן.', power: '<b>קיר הכוח עבר לקיר שמול הצד הפתוח.</b> כך רואים אותו מהכיוון של התמונה, יחד עם הצד הפתוח.' };
function powerHtml() {
  const q = P.powerFix; if (!q) return ''; const why = [].concat(q.why || (q.room ? 'half' : 'power'));
  return `<div class="fitbox">${why.map(k => FIX_TEXT[k] || '').join('<br>')} החדר סודר מחדש.<div class="row"><button class="btn sm" data-power="ok">מצוין</button><button class="btn ghost sm" data-power="back">להחזיר למה שהיה</button></div></div>`;
}
function bindPower(refresh) {
  document.querySelectorAll('[data-power]').forEach(b => b.onclick = () => { const q = P.powerFix; delete P.powerFix; if (b.dataset.power === 'back') { delete q.open; delete q.why; Object.assign(P, q); P.lastDesign = null; themeShots = {}; } save(); refresh(); });
}
function nicheHtml() {
  if (!P.nicheFix) return ''; const R = P.room, o = R.open || [], f = o[0], ms = P.measured || {}, w = f && E.wallLen(R, f), d = f && (f === 'N' || f === 'S' ? R.W : R.L);
  return `<div class="fitbox"><b>${o.length === 1 ? `לפי התמונות זו נישה: 3 קירות וחזית פתוחה, ${w} מ׳ רוחב × ${d} מ׳ עומק.` : 'לפי התמונות יש כאן קיר שסומן קודם כפתוח.'}</b> הקירות שצולמו חזרו לתוכנית ולתלת-ממד, והחדר סודר מחדש.${ms.L && ms.W ? '' : ' המידות הן הערכה מהתמונות, כדאי למדוד בסרט.'}
  <div class="row"><button class="btn sm" data-niche="ok">נכון</button>${P.photos.length ? '<button class="btn ghost sm" data-niche="est">לבדוק שוב את התמונות (מידות ומחיצה)</button>' : ''}${o.length === 1 && !(R.openings || []).some(x => x.wall === f && E.isBorder(x)) ? '<button class="btn ghost sm" data-niche="low">יש מחיצה נמוכה בחזית</button>' : ''}<button class="btn ghost sm" data-niche="back">להחזיר למה שהיה</button></div></div>`;
}
function bindNiche(refresh) {
  document.querySelectorAll('[data-niche]').forEach(b => b.onclick = () => {
    const k = b.dataset.niche, q = P.nicheFix;
    if (k === 'est') { delete P.nicheFix; save(); go('room'); return estimate(); }
    if (k === 'low') { addLow(P.room.open[0]); relayoutToRoom(P); P.prompt = null; save(); refresh(); return toast('נוספה מחיצה לכל אורך החזית. את האורך והמיקום מתקנים בטבלה בשלב 1', 6000); }
    delete P.nicheFix; if (k === 'back') { const op = q.open, was = q.layoutVer; delete q.open; Object.assign(P, q); E.setOpen(P.room, op); P.layoutVer = was; P.layoutRoom = roomKey(P.room); P.lastDesign = null; themeShots = {}; }
    save(); refresh();
  });
}
const lostWalls = () => E.WALLS.filter(w => (P.room.shut || []).some(o => o.wall === w && o.type !== 'wall'));
function lostHtml() {
  const s = (P.room.shut || []).filter(o => o.type !== 'wall'); if (!s.length) return '';
  return `<div class="fitbox"><b>${s.map(o => esc(o.label || (o.type === 'door' ? 'דלת' : 'חלון'))).join(', ')}: לא יופיע בהדמיה.</b> הצד הזה מסומן כפתוח, בלי קיר, ולכן הפתח שעליו ירד והרצפה נמשכת הלאה.<div class="row"><button class="btn sm" data-wallback>להחזיר את הקיר עם הפתח</button></div></div>`;
}
function bindLost(refresh) { document.querySelectorAll('[data-wallback]').forEach(b => b.onclick = () => { const l = lostWalls(); setPlace(P.wallsSet ? (P.room.open || []).filter(w => !l.includes(w)) : E.defaultOpen(P.room, photoYaws())); refresh(); toast('הקיר חזר והחדר סודר מחדש. ↶ בשלב 2 מחזיר למה שהיה'); }); }
function stageOptsHtml() {
  const s = curStage(), p = P.prefs || {}; if (!s) return '';
  const opt = (v, n, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${n}</option>`;
  const old = s === 'gan' && !p.basic, corner = E.isCorner(P.room), ws = wallSet(P.room), place = !corner ? 'room' : P.room.open.length === 1 ? 'niche' : 'corner';
  return `${nicheHtml()}${lostHtml()}${old ? '<div class="fitbox" style="margin-top:10px"><b>החדר סודר לפני עדכון חבילת הגן</b><div class="hint">לכן מופיעים בו מדפסת תלת-ממד ומשפטים שכבר לא חלק מהחבילה.</div><button class="btn sm" id="stNew" style="margin-top:6px">לסדר לפי חבילת הגן החדשה</button></div>' : ''}<div class="f3 stopts">
    ${s === 'gan' ? `<div class="f"><label for="stPlace">המקום</label><select id="stPlace">${opt('corner', 'פינה פתוחה בתוך הגן', place)}${opt('niche', 'נישה: 3 קירות וחזית פתוחה', place)}${opt('room', 'חדר סגור', place)}</select></div>` : ''}
    ${s === 'gan' && corner ? `<div class="f"><label for="stWalls">${place === 'niche' ? 'איפה החזית הפתוחה' : 'הקירות שיש (לפי התוכנית)'}</label><select id="stWalls">${WALL_SETS.filter(([k]) => (k.length === 3) === (place === 'niche')).map(([k, n]) => opt(k, n, ws)).join('')}</select></div>` : ''}
    ${s === 'gan' ? `<div class="f"><label for="stCorner">בפינה הרכה</label><select id="stCorner">${Object.keys(E.CORNERS).map(k => opt(k, E.CORNERS[k], p.corner || (p.basic ? 'lego' : 'both'))).join('')}</select></div>` : ''}
    ${s === 'gan' && p.basic ? `<div class="f"><label>מעבר לחבילת הבסיס</label><label class="chk"><input type="checkbox" id="stFill"${p.fill ? ' checked' : ''}> למלא את החדר בפריטים לפי המקום</label></div>` : ''}
    ${s === 'elementary' ? `<div class="f"><label for="stAge">כיתות (גובה הריהוט)</label><select id="stAge">${opt('young', 'א׳ וב׳: שולחן 55, מושב 30', p.age)}${opt('older', 'ג׳ עד ו׳: שולחן 64, מושב 38', p.age)}</select></div>` : ''}
    <div class="f"><label for="stPrn">מדפסות תלת-ממד</label><select id="stPrn">${[0, 1, 2, 3, 4].map(n => opt(n, n || 'בלי', E.stagePrinters(p))).join('')}</select></div></div>`;
}
function bindStage(refresh) {
  const set = o => { pushHistory(); const ex = collectExtras(P, !!(P.prefs && P.prefs.cart)); P.prefs = Object.assign({}, P.prefs, { extras: ex.extras, sizes: ex.sizes }, o); P.lastDesign = null; P.prompt = null; relayout(P); save(); refresh(); };
  bindLost(refresh); bindNiche(refresh);
  if ($('stCorner')) $('stCorner').onchange = () => { const rm = Object.assign({}, P.prefs.removed); delete rm.SH1; delete rm.LG1; set({ corner: $('stCorner').value, removed: rm }); };
  if ($('stNew')) $('stNew').onclick = () => { const keep = P.items; P.items = P.items.filter(i => i.code !== 'P1' && i.code !== 'QK2'); setStage('gan', P.room.open || []); P.history[P.history.length - 1].items = JSON.parse(JSON.stringify(keep)); save(); refresh(); toast('סודר מחדש לפי חבילת הגן. ↶ בשלב 2 מחזיר למה שהיה'); };
  if ($('stPlace')) $('stPlace').onchange = () => { dropGuesses(P); const v = $('stPlace').value; P.wallsSet = v !== 'room'; setPlace(v === 'corner' ? cornerOpen() : v === 'niche' ? E.nicheOpen(P.room, photoYaws()) : []); refresh(); };
  if ($('stWalls')) $('stWalls').onchange = () => { P.wallsSet = true; const v = $('stWalls').value; setPlace(E.WALLS.filter(w => v.indexOf(w) < 0)); refresh(); };
  if ($('stFill')) $('stFill').onchange = () => set({ fill: $('stFill').checked });
  if ($('stAge')) $('stAge').onchange = () => set({ age: $('stAge').value });
  if ($('stPrn')) $('stPrn').onchange = () => { const rm = Object.assign({}, P.prefs.removed); delete rm.P1; set({ printers: +$('stPrn').value, removed: rm }); };
  document.querySelectorAll('[data-stage]').forEach(b => b.onclick = () => {
    const k = b.dataset.stage, first = !!P.askStage; if (k === curStage()) return;
    setStage(k); refresh(); renderHeader(); toast(first ? 'נבחר: ' + E.STAGES[k].name + '. עכשיו תמונות ומידות' : 'החדר סודר מחדש ל' + E.STAGES[k].name + '. ↶ בשלב 2 מחזיר למה שהיה');
  });
}
function stageCardHtml() {
  const cur = curStage(), first = !!P.askStage;
  return `<div class="card stagecard"><h2>למי החדר?</h2>
    <p class="hint">${first ? 'זו ההחלטה הראשונה. ממנה נקבעים גובה הריהוט, הסידור, הצבעים, המשפטים על הקיר והציוד. אפשר להחליף אחר כך.' : cur ? 'החלפה מסדרת את החדר מחדש: גבהים, צבעים, השראה וציוד. מה שהוספת בעצמך נשאר.' : 'החדר הזה תוכנן לפני שהייתה בחירת שכבה, והוא נשאר בדיוק כמו שהוא עד שתבחרו.'}</p>
    <div class="stages" role="radiogroup" aria-label="למי החדר">${Object.keys(E.STAGES).map(k => { const s = E.STAGES[k], t = E.THEMES.find(x => x.id === s.theme); return `<button class="theme${k === cur ? ' on' : ''}" role="radio" aria-checked="${k === cur}" data-stage="${k}"><span class="sws">${[t.look.central, t.look.accent].map(c => sw(E.PALETTE[c][0])).join('')}${t.poufs.slice(0, 3).map(sw).join('')}</span><b>${esc(s.name)}</b><span class="hint">${esc(s.desc)}</span></button>`; }).join('')}</div>
    ${stageOptsHtml()}</div>`;
}
/* שם החדר הוא הדבר הראשון בשלב 1, גם לפני בחירת השכבה */
const nameCardHtml = () => `<div class="card rnamec"><div class="f"><label for="rName">שם החדר או המוסד</label><input id="rName" maxlength="60" autocomplete="off" value="${esc(unnamed(P.name) ? '' : P.name)}" placeholder="לדוגמה: גן דרור, פינת מייקרים"></div><button class="btn ghost" id="rDel">מחיקת החדר</button><p class="hint" id="rNo"${unnamed(P.name) ? '' : ' hidden'}>לחדר הזה עוד אין שם. כתבו שם כדי להבדיל בינו לבין החדרים האחרים.</p></div>`;
function bindName() {
  $('rName').onchange = () => { const v = renameRoom(P.id, $('rName').value); $('rName').value = unnamed(v) ? '' : v; $('rNo').hidden = !unnamed(v); };
  $('rName').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('rDel').onclick = async () => { $('rDel').disabled = true; await deleteOpen(); if ($('rDel')) $('rDel').disabled = false; };
}
function viewRoom() {
  if (P.askStage) { $('main').innerHTML = nameCardHtml() + stageCardHtml(); bindName(); return bindStage(viewRoom); }
  const R = P.room, est = P.estimate;
  if (!P.layoutRoom) P.layoutRoom = roomKey(R); // חדר שנשמר לפני שהמידות נרשמו עם הסידור
  $('main').innerHTML = nameCardHtml() + stageCardHtml() + `<div class="grid">
    <div>
      <div class="card"><h2>תמונות החדר</h2>
        <p class="hint">העלו 3–6 תמונות (או סרטון) מכל הפינות. ה-AI סופר את המרצפות ומצליב עם כל מה שגודלו ידוע: דלת, משקוף, שקעים, כיסאות ושולחנות. כדאי שיראו בתמונה כמה שיותר רצפה.</p>
        ${photosHtml(false)}
        <div class="drop" id="drop">+ העלאת תמונות / סרטון</div>
        <div class="row" style="margin-top:10px"><button class="btn" id="est" ${P.photos.length ? '' : 'disabled'}>🔍 הערכת מידות מהתמונות (AI)</button><span class="hint" id="estSt"></span></div>
        ${est ? `<div class="card" id="estCard" style="background:var(--soft);margin-top:10px;box-shadow:none"><b>הערכת ה-AI</b> <span id="estPill">${measurePill()}</span>
          <div class="hint" style="margin-top:4px">הביטחון מתייחס רק למידות שה-AI העריך מהתמונות. סמנו מה מדדתם בסרט מידה; תיקון של רוחב, עומק או גובה מסומן לבד.</div>
          <div class="row" style="margin:6px 0;gap:10px">${MEASURES.map(([k, n]) => `<label style="font-size:13px;color:var(--ink)"><input type="checkbox" data-ms="${k}"${(P.measured || {})[k] ? ' checked' : ''}> ${n}</label>`).join('')}</div>
          <div class="hint" style="margin-top:4px;white-space:pre-wrap">${esc(estNotes(est.notes))}</div></div>` : ''}
      </div>
    </div>
    <div>
      <div class="card"><h2>מידות ופתחים</h2>
        <div class="f3">
          <div class="f"><label>רוחב (מערב←מזרח) מ׳</label><input id="rL" type="number" step="0.01" value="${R.L}"></div>
          <div class="f"><label>עומק (דרום←צפון) מ׳</label><input id="rW" type="number" step="0.01" value="${R.W}"></div>
          <div class="f"><label>גובה תקרה מ׳</label><input id="rH" type="number" step="0.01" value="${R.H || 2.8}"></div>
        </div>
        <div class="f3">
          <div class="f"><label>קיר מרכזי</label><select id="rCW"><option value="">אוטומטי</option>${E.WALLS.filter(w => !E.isOpen(R, w)).map(w => `<option value="${w}"${R.centralWall === w ? ' selected' : ''}>${E.WALL_NAMES[w]}</option>`).join('')}</select></div>
          <div class="f"><label>&nbsp;</label><button class="btn ghost" id="addO">+ דלת / חלון</button><button class="btn ghost sm" id="addLow" style="margin-top:4px" title="קיר נמוך או מחיצה שמעליהם רואים את המשך הגן">+ מחיצה נמוכה</button>${E.isCorner(R) ? '<button class="btn ghost sm" id="addWl" style="margin-top:4px" title="קטע קיר עד התקרה, על הצד הפתוח">+ קטע קיר בחזית</button>' : ''}</div>
        </div>
        ${tileHtml()}
        <p class="hint">"מרחק" = מתחילת הקיר: בקירות צפון/דרום מהפינה המערבית (שמאל בתוכנית), בקירות מזרח/מערב מהפינה הדרומית (למטה).</p>
        ${doubtsHtml()}${entryHtml()}<table class="t"><thead><tr><th>קיר</th><th>סוג</th><th>תיאור</th><th>מרחק</th><th>רוחב</th><th>אדן</th><th>גובה</th><th>בולט</th><th></th></tr></thead><tbody>
        ${(R.openings || []).map((o, i) => `<tr data-o="${i}">
          <td><select data-k="wall">${E.WALLS.filter(w => o.type === 'low' || (o.type === 'wall') === E.isOpen(R, w)).map(w => `<option${o.wall === w ? ' selected' : ''}>${w}</option>`).join('')}</select></td>
          <td><select data-k="type">${[['door', 'דלת'], ['window', 'חלון'], ['low', 'חצי קיר']].concat(o.type === 'wall' ? [['wall', 'קטע קיר']] : []).map(t => `<option value="${t[0]}"${o.type === t[0] ? ' selected' : ''}>${t[1]}</option>`).join('')}</select></td>
          <td><input data-k="label" value="${esc(o.label || '')}" style="min-width:70px"></td>
          ${['offset', 'width', 'sill', 'height', 'depth'].map(k => `<td><input data-k="${k}" type="number" step="0.05" value="${o[k] || 0}" style="width:62px"></td>`).join('')}
          <td><button class="btn danger sm" data-rm="${i}">×</button></td></tr>`).join('')}
        </tbody></table>
        <p class="hint">החלל מתוכנן כקנבס ריק: נשארים רק הקירות, החלונות והדלתות. כל מה שיש בחדר היום (לוחות, כל מה שעל הקירות, ארונות, רהיטים) יורד, ומעצבים מחדש.</p>
        <div class="row" style="margin-top:12px"><button class="btn" id="toPlan">סידור לפי תקן מעוף ←</button></div>
      </div>
      <div class="card"><h3>תצוגה מקדימה</h3><div id="miniPlan"></div></div>
    </div></div>`;
  bindName(); bindStage(viewRoom); bindPhotos(); bindDoubts(viewRoom); bindGaps(viewRoom); bindTile();
  $('drop').onclick = () => $('fileIn').click();
  const mini = () => drawPlan($('miniPlan'), P.room, [], { centralWall: E.pickCentralWall(P.room) });
  mini();
  const num = id => parseFloat($(id).value);
  ['rL', 'rW', 'rH'].forEach(id => $(id).oninput = () => { const v = num(id); if (v > 0) { P.room[{ rL: 'L', rW: 'W', rH: 'H' }[id]] = v; mini(); } });
  const mark = (k, v) => { P.measured = Object.assign({}, P.measured, { [k]: v }); const c = document.querySelector(`[data-ms="${k}"]`); if (c) c.checked = v; if ($('estPill')) $('estPill').innerHTML = measurePill(); save(); };
  ['rL', 'rW', 'rH'].forEach(id => $(id).onchange = () => { if (num(id) > 0) mark(id[1], true); });
  document.querySelectorAll('[data-ms]').forEach(c => c.onchange = () => mark(c.dataset.ms, c.checked));
  $('rCW').onchange = () => { P.room.centralWall = $('rCW').value || null; save(); mini(); };
  document.querySelectorAll('tr[data-o]').forEach(tr => tr.querySelectorAll('[data-k]').forEach(inp => inp.oninput = inp.onchange = ev => {
    const o = P.room.openings[+tr.dataset.o], k = inp.dataset.k;
    o[k] = inp.type === 'number' ? parseFloat(inp.value) || 0 : inp.value; o.byHand = true; mini(); if (ev.type === 'change') save();
  }));
  document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { P.room.openings.splice(+b.dataset.rm, 1); save(); viewRoom(); });
  $('addO').onclick = () => { P.room.openings.push({ id: E.uid('o'), wall: E.WALLS.find(w => !E.isOpen(P.room, w)), type: 'window', offset: 1, width: 1.2, sill: 0.9, height: 1.3, depth: 0, label: '' }); save(); viewRoom(); };
  // מחיצה נמוכה: קיר עד גובה "אדן", פתוח מעליו. נוספת קודם בצד פתוח, כי שם היא בדרך כלל נמצאת
  $('addLow').onclick = () => { const w = E.WALLS.slice().reverse().find(x => E.isOpen(P.room, x) && x !== 'S') || (P.room.open || [])[0] || 'E'; addLow(w); save(); viewRoom(); };
  if ($('addWl')) $('addWl').onclick = () => { const w = P.room.open[0], H = P.room.H || 2.8; P.room.openings.push({ id: E.uid('o'), wall: w, type: 'wall', offset: 0, width: 1, sill: 0, height: H, depth: 0, label: 'קטע קיר', byHand: true }); P.wallsSet = true; save(); viewRoom(); };
  document.querySelectorAll('tr[data-o]').forEach(tr => { const o = P.room.openings[+tr.dataset.o], id = o.id; tr.querySelectorAll('select[data-k="type"],select[data-k="wall"]').forEach(s => s.addEventListener('change', () => {
    if (o.type !== 'low') return; Object.assign(o, lowWall(o.wall), { id }); // המחיצה תמיד לכל אורך הצד
    if (E.isOpen(P.room, o.wall)) P.wallsSet = true; save(); viewRoom();
  })); });
  $('toPlan').onclick = () => { relayoutToRoom(P); save(); go('plan'); };
  $('est').onclick = estimate;
}

/* גודל המרצפת (אייל 30.12: "הם בדכ 30 על 30 או 40 על 40... תנסה להשליך מזה על השאר"): הבחירה קובעת את קנה המידה של כל מה שלא נמדד בסרט */
let tileUndo = null;
const cm = v => Math.round(v * 100), TILE_KIND = { 0.2: 'ישן', 0.3: 'הנפוץ בטרצו', 0.4: 'טרצו חדש', 0.33: 'קרמיקה', 0.45: 'קרמיקה', 0.6: 'פורצלן' };
const tileOf = () => P.room.tile || 0.3, tileKnown = () => !!P.estimate || P.photos.some(p => p.matched && p.tiles);
const tileChips = (cur, attr) => { const l = CF.SIZES.slice(); if (!l.some(s => Math.abs(s - cur) < 0.004)) l.push(cur); return `<div class="tchips" role="group" aria-label="גודל מרצפת">${l.sort((a, b) => a - b).map(s => { const on = Math.abs(s - cur) < 0.004; return `<button type="button" class="tchip${on ? ' on' : ''}" aria-pressed="${on}" ${attr}="${s}"><b>${cm(s)}×${cm(s)}</b>${TILE_KIND[s] ? `<small>${TILE_KIND[s]}</small>` : ''}</button>`; }).join('')}</div>`; };
// טבלת ההצלבה: מה יוצא לכל דבר מוכר בכל גודל מרצפת. מציגים את הגודל הנוכחי, המתאים ביותר ועוד שניים קרובים
function tileTable(refs, cur) {
  if (!refs.length) return ''; const all = CF.tileCheck(cur, refs, CF.SIZES.filter(s => Math.abs(s - cur) >= 0.004).concat([cur])), best = all.find(a => a.best);
  const show = [all.find(a => a.size === cur), best].concat(all.filter(a => [0.3, 0.4].includes(a.size)), all.slice().sort((a, b) => a.miss - b.miss)).filter((a, i, l) => a && l.indexOf(a) === i).slice(0, 4).sort((a, b) => a.size - b.size);
  return `<table class="t ttab"><thead><tr><th>מרצפת</th>${show.map(a => `<th${a.size === cur ? ' class="on"' : ''}>${cm(a.size)}</th>`).join('')}<th>מקובל</th></tr></thead><tbody>${refs.map((r, i) => `<tr><td>${esc(r.name)}</td>${show.map(a => `<td class="${a.rows[i].ok ? 'ok' : 'no'}">${cm(a.rows[i].val)} <span aria-label="${a.rows[i].ok ? 'סביר' : 'לא סביר'}">${a.rows[i].ok ? '✓' : '✗'}</span></td>`).join('')}<td>${cm(r.lo)}–${cm(r.hi)}</td></tr>`).join('')}</tbody></table>
    <p class="hint">המספרים בס״מ. ${best.size === cur ? `${cm(cur)} ס״מ הוא הגודל הסביר ביותר.` : `<b>${cm(cur)} ס״מ לא מסתדר עם מה שרואים: ${refs.filter((r, i) => !all.find(a => a.size === cur).rows[i].ok).slice(0, 2).map(r => `${esc(r.name)} יוצא ${cm(r.val)}`).join(', ') || 'יש גודל מתאים יותר'}.</b> <button class="btn sm" data-tilefix="${best.size}">לעבור ל-${cm(best.size)}</button>`}${(l => l.length ? ` גם ${l.map(a => cm(a.size)).join(' או ')} אפשרי, ומדידה של מרצפת אחת בסרט תכריע.` : '')(all.filter(a => a.ok && a !== best && a.size !== cur || a.ok && a.size === cur && a !== best))}</p>`;
}
const estRefs = () => ((P.estimate && P.estimate.refs) || []).map(r => ({ name: r.name, val: r.tiles * tileOf(), lo: r.lo, hi: r.hi }));
function tileHtml() {
  const u = tileUndo && tileUndo.p === P.id ? tileUndo : null, d = u && [['L', 'רוחב'], ['W', 'עומק']].filter(([k]) => Math.abs(u.room[k] - P.room[k]) > 0.004).map(([k, n]) => `${n} ${r2(u.room[k])} ← <b>${r2(P.room[k])}</b> מ׳`);
  return `<div class="f tilebox"><label>גודל מרצפת ברצפה (ס״מ)</label>${tileChips(tileOf(), 'data-tile')}
    <p class="hint">${tileKnown() ? 'המידות מהתמונות נספרו במרצפות. אם הגודל לא נכון, בוחרים את הנכון וכל מה שלא נמדד בסרט מתעדכן באותו יחס.' : 'כדאי למדוד מרצפת אחת בסרט: ממנה הכלי מחשב את שאר המידות בתמונות.'} <button class="linkb" id="tileOther">גודל אחר</button></p>
    ${u ? `<div class="fitbox">${d.length ? `מרצפת ${cm(u.room.tile || 0.3)} ← ${cm(tileOf())}: ${d.join(', ')}` : 'גודל המרצפת עודכן. המידות של החדר לא השתנו, כי הן נמדדו בסרט.'} <button class="btn ghost sm" id="tileBack">↶ ביטול</button></div>` : ''}${tileTable(estRefs(), tileOf())}</div>`;
}
function setTile(v) {
  const old = P.room.tile, ms = P.measured || {}, k = v / (old || 0.3); if (!(v >= 0.05 && v <= 1.5) || Math.abs(k - 1) < 0.001 && old) return;
  tileUndo = { p: P.id, room: JSON.parse(JSON.stringify(P.room)), cams: P.photos.map(p => p.cam), set: P.tileSet };
  if (tileKnown() && old && !ms.L && !ms.W) { P.room = CF.scaleRoom(P.room, k, ms); P.photos.forEach(p => { if (p.cam) p.cam = CF.scaleCam(p.cam, k); }); } // רוחב או עומק שנמדדו כבר קובעים את קנה המידה
  P.room.tile = v; P.tileSet = true; save(); viewRoom();
}
function bindTile() {
  document.querySelectorAll('[data-tile]').forEach(b => b.onclick = () => setTile(+b.dataset.tile));
  document.querySelectorAll('.tilebox [data-tilefix]').forEach(b => b.onclick = () => setTile(+b.dataset.tilefix));
  $('tileOther').onclick = () => { const b = $('tileOther'), i = document.createElement('input'); i.type = 'number'; i.min = 5; i.max = 150; i.id = 'tileCm'; i.placeholder = 'ס״מ'; i.setAttribute('aria-label', 'גודל מרצפת בס״מ'); i.onchange = () => setTile(parseFloat(i.value) / 100); b.replaceWith(i); i.focus(); };
  if ($('tileBack')) $('tileBack').onclick = () => { P.room = tileUndo.room; P.photos.forEach((p, i) => { if (tileUndo.cams[i]) p.cam = tileUndo.cams[i]; }); P.tileSet = tileUndo.set; tileUndo = null; save(); viewRoom(); };
}
const lowWall = w => ({ id: E.uid('o'), wall: w, type: 'low', offset: 0, width: E.wallLen(P.room, w), sill: 1.2, height: r2((P.room.H || 2.8) - 1.2), depth: 0, label: 'חצי קיר' });
const addLow = w => { const g = E.openGaps(P.room, w).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; P.room.openings.push(Object.assign(lowWall(w), g ? { offset: g[0], width: r2(g[1] - g[0]) } : {}, { byHand: true })); if (E.isOpen(P.room, w)) P.wallsSet = true; }; // על צד פתוח הצד נשאר פתוח, והמחיצה היא הגבול שלו
async function estimate() {
  $('est').disabled = true; $('estSt').textContent = 'ה-AI מנתח את התמונות (עד דקה)…';
  try {
    const r = await api('mk_estimate', { images: P.photos.slice(0, 6).map(p => p.data), tile: P.tileSet ? P.room.tile : undefined }, 150000);
    const room = r.room || {};
    const kept = P.photos.some(p => p.matched && p.marks); // תמונה שהותאמה לפי נקודות מדויקת יותר מהערכה חדשה
    const ms = P.measured || {}, byTiles = P.photos.some(p => p.matched && p.tiles); tileUndo = null; // מה שנמדד בסרט מידה לא נדרס בהערכה חדשה
    if (P.tileSet && room.tile > 0 && room.L > 0 && room.W > 0 && Math.abs(room.tile - P.room.tile) > 0.004) { // גודל המרצפת נבחר ביד: ההערכה עוברת אליו
      const k = P.room.tile / room.tile; Object.assign(room, CF.scaleRoom(room, k, {}), { tile: P.room.tile }); r.cameras = (r.cameras || []).map(c => CF.scaleCam(Object.assign({}, c, { h: c.h || 1.5 }), k)); }
    ['L', 'W', 'H', 'tile'].forEach(k => { if (room[k] > 0 && !ms[k] && !(kept && k !== 'H' && k !== 'tile') && !(k === 'tile' && byTiles)) P.room[k] = r2(room[k]); });
    if (Array.isArray(room.openings) && !(ms.door || ms.window) && !kept) { P.room.openings = room.openings.map((o, i) => Object.assign({ id: 'o' + (i + 1), sill: 0, depth: 0, height: o.type === 'door' ? 2.1 : 1.2 }, o)).map(o => o.type === 'wall' ? Object.assign(o, { sill: 0, height: P.room.H || 2.8, label: 'קטע קיר' }) : o).map(o => o.type === 'low' && o.seen !== false ? Object.assign(o, o.width > 0.3 && o.width < 0.85 * E.wallLen(P.room, o.wall) ? {} : { offset: 0, width: E.wallLen(P.room, o.wall) }, { sill: o.sill > 0.4 ? o.sill : 1.2, height: r2((P.room.H || 2.8) - (o.sill > 0.4 ? o.sill : 1.2)) }) : o); E.emptyCanvas(P.room); delete P.room.shut; if (E.isCorner(P.room)) E.setOpen(P.room, P.room.open); }
    // קנבס ריק: הקיר המרכזי נבחר מהחלל עצמו, לא לפי מה שעומד בו היום (ה-AI נמנע מקיר הלוח)
    P.room.centralWall = null; P.estimate = { floor: r.floor, confidence: r.confidence, notes: r.notes, refs: (r.refs || []).filter(x => x && x.name && x.tiles > 0 && x.lo > 0 && x.hi >= x.lo).slice(0, 8) }; delete P.doubts; dropGuesses(P); // לפני שקובעים אילו קירות יש: ניחוש לא מוכיח קיר
    delete P.nicheFix; P.nicheSeen = true;
    (r.cameras || []).forEach(c => { const ph = P.photos[c.photo]; if (ph && !ph.matched) ph.cam = { x: c.x, y: c.y, h: c.h || 1.5, yaw: c.yaw || 0, pitch: c.pitch || 0, fov: c.fov || 60 }; });
    if (E.isCorner(P.room) && !P.wallsSet && !kept) { // אחרי המצלמות: קיר שצולם או שיש בו פתח נשאר. צד שה-AI ראה שהוא פתוח קודם לניחוש שלנו
      const seenOpen = (room.openSides || []).filter(w => E.WALLS.includes(w) && !P.room.openings.concat(P.room.shut || []).some(o => o.wall === w && !E.isBorder(o)));
      E.setOpen(P.room, seenOpen.length && seenOpen.length < 4 ? seenOpen : E.defaultOpen(P.room, photoYaws()));
    }
    toHalfWall(P); if (kept || !placeEntry(P, r.seen, room.openSides)) halfFromNotes(P); openNiche(P); fixFloor(P); relayout(P); save(); toast(P.doubts ? 'המידות עודכנו. יש פתח שלא רואים בתמונות: ענו עליו לפני שממשיכים.' : 'המידות עודכנו. בדקו ותקנו לפני שממשיכים.'); viewRoom();
  } catch (e) { $('estSt').textContent = e.message; $('est').disabled = false; }
}

/* ---------- שלב 2: תכנון ---------- */
/* ---------- שלב 2: תכנון (אייל 24.12: "אני רושם את הדברים, ואז יש שם סידור שאני יכול להזיז אותו") ----------
   תיבת טקסט אחת, סידור מלמעלה וגרירה. צבע ואווירה עברו לשלב 3. כל השאר מקופל תחת "עוד אפשרויות" */
const pushHistory = () => { P.history = (P.history || []).slice(-9); P.history.push(snapshot()); };
const zonesOn = p => !!p && (!p.seating || p.seating === 'zones' || p.seating === 'young');
const scoreOpts = () => ({ seatsWanted: LS.seatsWanted(P.room, P.prefs || {}), look: P.look || {}, centralWall: P.centralWall });
/* מצב המעברים: הציון והקטעים הצרים מסומנים גם על התוכנית. שולחן לא יורד בגלל מעבר צר, ההחלטה של אייל */
function passHtml() {
  const t = E.tightSpots(P.items), worst = t[0], bad = t.filter(s => s.gap < 0.75), name = k => k === 'bench' ? 'קיר הכוח' : k === 'lego' ? 'הלגו' : 'שולחן ' + (+String(k).replace(/\D/g, '') + 1 || '');
  if (!worst || worst.gap >= 0.88) return '<span class="pass ok">מעברים 100/100 · כל המעברים בין השולחנות 90 ס״מ ומעלה</span>';
  return `<span class="pass ${worst.gap < 0.6 ? 'bad' : 'mid'}">מעברים ${worst.score}/100 · הצר ביותר ${Math.round(worst.gap * 100)} ס״מ, בין ${name(worst.a)} ל${name(worst.b)}${bad.length > 1 ? ` · עוד ${bad.length - 1} צרים` : ''}</span>`;
}
/* מה ירד או השתנה בגלל המקום, ליד התוכנית ולא רק ברשימה שבצד (גן, 30.12) */
function leftOutHtml() {
  const l = P.prefs && P.prefs.basic ? (P.layoutNotes || []).filter(n => /^(שולחן עגול|סביב השולחן|שטיח ושולחן|נכנסו שטיח|לא נמצא קיר פנוי לספריי)/.test(n)) : [];
  return l.length ? `<div class="fitbox leftout">${l.map(n => '<div>' + esc(n) + '</div>').join('')}</div>` : '';
}
/* שינוי לפי טקסט או רשימה. full = לסדר את כל החדר מחדש; אחרת מה שכבר בחדר נשאר במקומו */
function applyOps(ops, summary, full) {
  pushHistory();
  const ex = collectExtras(), base = Object.assign({}, P.prefs, { extras: ex.extras, sizes: ex.sizes });
  const res = E.applyDesignOps({ items: P.items, prefs: base, look: P.look, material: P.material, notes: P.style }, ops);
  P.prefs = res.state.prefs; if ((ops || []).some(o => o.op === 'pref' && o.key === 'benchChairs')) P.prefs.benchChairsSet = true;
  if (P.prefs.roundTables != null && P.prefs.roundTables !== base.roundTables) P.prefs.midTables = null; // הבקשה החדשה קובעת
  if (P.prefs.stage && P.prefs.stage !== base.stage) { P.toolsTier = 'age'; P.paint = !P.prefs.basic; delete P.askStage; }
  P.look = res.state.look; P.material = res.state.material; P.style = res.state.notes;
  (ops || []).forEach(o => { // מה שהכלי מוסיף לבד לא נמצא ברשימת התוספות, ולכן הסרה שלו נזכרת בנפרד, והוספה מבטלת הסרה קודמת
    const rm = Object.assign({}, P.prefs.removed);
    if (o.op === 'remove' && C[o.code] && C[o.code].type !== 'round') { const n = P.items.filter(i => i.code === o.code && i.auto).length; if (!o.qty) rm[o.code] = Math.max(1, n, rm[o.code] || 0); else if (n) rm[o.code] = (rm[o.code] || 0) + Math.min(n, o.qty); }
    if (o.op === 'add' && rm[o.code]) delete rm[o.code];
    P.prefs.removed = rm;
  });
  const inc = incrementalOps(P.room, P.centralWall, P.items, ops, P.prefs);
  if (full || inc.needRelayout) relayout(P); else if (res.relayout) { P.items = inc.items; dropOrphanChairs(P); }
  P.prompt = null; P.lastDesign = Object.assign({ summary, applied: res.applied, rejected: res.rejected }, res.relayout ? fitInfo(P) : {});
  save();
}
const askDesign = text => api('mk_design', { text, state: designState(), catalog: designCatalog(), palette: Object.keys(E.PALETTE).map(k => [k, E.PALETTE[k][1]]), floors: Object.keys(E.FLOORS).map(k => [k, E.FLOORS[k][1]]), prefKeys: E.PREF_KEYS }, 90000);
function viewPlan() {
  const pr = Object.assign({ benchChairs: 4, chairCode: '4.1', roundCode: '3.1', roundTables: null, chairsPerRound: 6, softCorner: true, cart: false, panelFull: true, extras: [], seating: 'zones', middle: 'auto', benchRows: 2, benchesPerRow: 1, chairsPerSide: 4 }, P.prefs);
  const zones = zonesOn(P.prefs), sel = (v, x) => v === x ? ' selected' : '';
  const stage = curStage(), midN = pr.midTables != null ? pr.midTables : stage ? null : pr.roundTables;
  if (zones && !(P.prefs && P.prefs.benchChairsSet)) pr.benchChairs = stage === 'high' ? 0 : 6; // כמו שהמנוע מסדר בפועל
  $('main').innerHTML = `<div class="grid">
    <div>
      ${stage ? `<div class="card"><div class="row"><b>החדר מתוכנן ל${esc(E.STAGES[stage].name)}</b><span class="sp"></span><button class="btn ghost sm" id="stChange">החלפת שכבה</button></div>${stageOptsHtml()}</div>` : ''}
      <div class="card"><h2>מה צריך להיות בחדר?</h2>
        <textarea id="brief" rows="4" style="width:100%" placeholder="לדוגמה: שני שולחנות עגולים, עגלת כלים, בלי שולחן לגו. אפשר גם להשאיר ריק">${esc(P.brief || '')}</textarea>
        <div class="row"><button class="btn" id="re">סידור אוטומטי</button><button class="btn ghost" id="addOnly" title="מוסיף או מוריד רק את מה שכתבת">שינוי בלי להזיז את השאר</button></div>
        <div class="hint" id="planStat" role="status"></div>
        <div id="dOut">${P.lastDesign ? designOutHtml(P.lastDesign) : ''}</div>
        <div class="row">${(P.history || []).length ? '<button class="btn ghost sm" id="dUndo">↶ ביטול השינוי האחרון</button>' : ''}</div>
        ${P.prevLayout ? '<div class="fitbox"><b>החדר סודר מחדש לפי האזורים החדשים.</b> מה שהוספת בעצמך נשאר. <div class="row"><button class="btn ghost sm" id="prevLay">החזרת הסידור הקודם</button> <button class="btn ghost sm" id="keepLay">להשאיר</button></div></div>' : ''}
        ${P.roomMoved ? '<div class="fitbox"><b>מידות החדר תוקנו אחרי שהעיצוב הזה נשמר.</b> הסידור נשאר כמו ששמרת, וייתכן שפריטים כבר לא יושבים נכון. <div class="row"><button class="btn ghost sm" id="fitRoom">סידור מחדש למידות החדשות</button> <button class="btn ghost sm" id="keepRoom">להשאיר</button></div></div>' : ''}
        ${P.items.length && !P.prevLayout && staleLayout(P) ? '<div class="fitbox"><b>הסידור הזה נשמר לפני שחוקי הסידור עודכנו.</b><div class="row"><button class="btn ghost sm" id="toZones">סידור לפי האזורים החדשים</button></div></div>' : ''}
      </div>
      ${(P.layoutNotes || []).length ? `<div class="card"><h3>מה סודר</h3><ul class="notes">${P.layoutNotes.filter(n => !/^ציון אדריכלי \d/.test(n)).map(n => '<li>' + esc(n) + '</li>').join('')}</ul></div>` : ''}
      <details class="card more" id="planMore"${planMore ? ' open' : ''}><summary>עוד אפשרויות</summary>
        <h3>המוצרים בחדר</h3>
        <div id="itemsList"></div>
        <div class="row" style="margin-top:8px"><select id="ilAdd" aria-label="מוצר להוספה" style="flex:1;min-width:0"><option value="">הוספת מוצר מהקטלוג…</option>${Object.keys(C).filter(k => bulkable(k) || k === '1.1').map(k => `<option value="${k}">${esc(k + ' · ' + C[k].name)}</option>`).join('')}</select><button class="btn sm" id="ilAddGo">הוספה</button></div>
        <h3>הגדרות סידור</h3>
        <div class="f3">
          <div class="f"><label>שיטת סידור</label><select id="pSeat"><option value="zones"${zones ? ' selected' : ''}>לפי אזורים (מומלץ)</option><option value="auto"${pr.seating === 'auto' || pr.seating === 'power' ? ' selected' : ''}>קיר כוח ומולו שורת שולחנות נגרים</option><option value="round"${sel(pr.seating, 'round')}>שולחנות עגולים בלבד</option><option value="benchRows"${sel(pr.seating, 'benchRows')}>שורות שולחנות נגרים</option></select></div>
          ${zones ? `<div class="f"><label>באמצע החדר</label><select id="pMid"><option value="auto">הכלי בוחר לפי המרחב</option><option value="round"${sel(pr.middle, 'round')}>שולחנות עגולים</option><option value="bench"${sel(pr.middle, 'bench')}>שולחנות נגרים</option><option value="heavy"${sel(pr.middle, 'heavy')}>שולחנות נגרים כבדים 200×100</option><option value="square"${sel(pr.middle, 'square')}>שולחנות מרובעים</option><option value="pro"${sel(pr.middle, 'pro')}>שולחנות נגרים מקצועיים (בוק)</option></select></div>` : ''}
          ${pr.seating === 'benchRows' ? `<div class="f"><label>שורות</label><select id="pBR">${[1, 2, 3].map(n => `<option${sel(pr.benchRows, n)}>${n}</option>`).join('')}</select></div>
          <div class="f"><label>שולחנות בשורה</label><select id="pBP">${[1, 2].map(n => `<option${sel(pr.benchesPerRow, n)}>${n}</option>`).join('')}</select></div>
          <div class="f"><label>כיסאות בכל צד</label><select id="pCS">${[2, 3, 4].map(n => `<option${sel(pr.chairsPerSide, n)}>${n}</option>`).join('')}</select></div>` : ''}
          <div class="f"><label>${zones ? 'שולחנות באמצע' : 'שולחנות עגולים'}</label><select id="pT"><option value="">${zones ? 'רגיל' : 'לפי השטח'}</option>${[1, 2, 3, 4].map(n => `<option${sel(midN, n)}>${n}</option>`).join('')}</select></div>
          <div class="f"><label>כיסאות לשולחן</label><select id="pCR">${[4, 5, 6, 7, 8].map(n => `<option${sel(pr.chairsPerRound, n)}>${n}</option>`).join('')}</select></div>
          <div class="f"><label>כיסאות בקיר הכוח</label><select id="pBC">${[0, 2, 3, 4, 5, 6, 8].map(n => `<option${sel(pr.benchChairs, n)}>${n}</option>`).join('')}</select></div>
          <div class="f"><label>שולחן עגול</label><select id="pRC"><option value="3.3"${sel(pr.roundCode, '3.3')}>Ø1000</option><option value="3.1"${sel(pr.roundCode, '3.1')}>Ø1100${pr.basic ? ', או 1000 אם צפוף' : ''}</option><option value="3.2"${sel(pr.roundCode, '3.2')}>Ø1200</option></select></div>
          <div class="f"><label>גיל (גובה הריהוט)</label><select id="pAge"><option value="young"${sel(pr.age || 'young', 'young')}>גנים וא'-ב': שולחן 55, מושב 30</option><option value="older"${sel(pr.age, 'older')}>ג'-ו': שולחן 64, מושב 38</option><option value="teen"${sel(pr.age, 'teen')}>תיכון: שולחן 76, מושב 46</option></select></div>
          <div class="f"><label>כיסא</label><select id="pCC"><option value="4.1"${sel(pr.chairCode, '4.1')}>מושב 300</option><option value="4.2"${sel(pr.chairCode, '4.2')}>מושב 340</option><option value="Y8"${sel(pr.chairCode, 'Y8')}>כיסא תלמיד (יאשה)</option></select></div>
          <div class="f"><label>תוספות</label><label class="chk"><input type="checkbox" id="pSC"${pr.softCorner ? ' checked' : ''}> שטיח ופופים</label><label class="chk"><input type="checkbox" id="pCart"${pr.cart || P.items.some(i => i.code === 'A1') ? ' checked' : ''}> עגלת כלים</label></div>
        </div>
        <button class="btn ghost sm" id="auto">איפוס: סידור בסיסי בלי התוספות שלי</button>
        <h3>פריט נבחר</h3><div id="selBox" class="hint"></div>
        <h3>בדיקת חוקים</h3><ul class="issues" id="issues"></ul>
        ${LS ? '<h3>ציון אדריכלי</h3><div id="archScore"></div><div class="row"><button class="btn ghost sm" id="archOpt">שיפור הסידור</button></div>' : ''}
      </details>
    </div>
    <div class="plan-wrap"><div class="row planbar"><span id="passBox"></span><span class="sp"></span><button class="btn ghost sm" id="see3d">הצצה בתלת-ממד</button><button class="btn sm" id="to3d">הלאה לצבעים ולעיצוב</button></div>
      <p class="hint">גוררים פריט כדי להזיז אותו. לחיצה בוחרת, R מסובב, Delete מוחק.</p>${doubtsHtml()}${leftOutHtml()}<div id="selTools" class="seltools" hidden></div><div id="plan"></div></div></div>`;
  bindDoubts(viewPlan);
  $('planMore').ontoggle = () => { planMore = $('planMore').open; };
  $('brief').onchange = () => { P.brief = $('brief').value; save(); };
  // מספר הכיסאות בקיר הכוח נרשם כבחירה רק אם שינית אותו; אחרת כל שיטת סידור משתמשת בברירת המחדל שלה
  const benchPref = () => { const v = +$('pBC').value, old = P.prefs || {}; return old.benchChairsSet || v !== pr.benchChairs ? { benchChairs: v, benchChairsSet: true } : { benchChairs: old.benchChairs != null ? old.benchChairs : 4 }; };
  const val = (id, d) => $(id) ? +$(id).value : d;
  // כמות השולחנות באמצע. roundTables = בקשה מפורשת לשולחנות עגולים (נכנסים בכל מקרה), לכן כשבאמצע יש סוג אחר הכמות נרשמת ב-midTables
  const midPref = () => { const n = $('pT').value ? +$('pT').value : null, m = $('pMid') ? $('pMid').value : 'auto', old = (P.prefs || {}).roundTables; return stage || (zones && m !== 'auto' && m !== 'round') ? { midTables: n, roundTables: stage && old != null ? old : null } : { midTables: null, roundTables: n }; };
  const prefs = () => { const ex = collectExtras(); return { seating: $('pSeat').value, middle: $('pMid') ? $('pMid').value : pr.middle, benchRows: val('pBR', pr.benchRows), benchesPerRow: val('pBP', pr.benchesPerRow), chairsPerSide: val('pCS', pr.chairsPerSide), ...midPref(), stage: stage || undefined, ...(P.prefs && P.prefs.basic ? { basic: true, fill: !!P.prefs.fill } : {}), corner: P.prefs && P.prefs.corner, printers: P.prefs ? P.prefs.printers : undefined, chairsPerRound: +$('pCR').value, ...benchPref(), roundCode: $('pRC').value, chairCode: $('pCC').value, age: $('pAge').value, softCorner: $('pSC').checked, cart: $('pCart').checked, panelFull: true, extras: ex.extras, sizes: ex.sizes, removed: Object.assign({}, P.prefs && P.prefs.removed), powerRows: P.prefs && P.prefs.powerRows }; };
  ['pSeat', 'pMid', 'pBR', 'pBP', 'pCS', 'pT', 'pCR', 'pBC', 'pRC', 'pCC', 'pAge', 'pSC', 'pCart'].filter(id => $(id)).forEach(id => $(id).onchange = () => { pushHistory(); const next = prefs(); if (id === 'pSeat') { adopt(); next.extras = collectExtras().extras; next.sizes = collectExtras().sizes; } if (stage && (id === 'pT' || id === 'pMid')) next.roundTables = null; P.prefs = next; P.lastDesign = null; relayout(P); P.prompt = null; save(); viewPlan(); });
  bindStage(viewPlan); if ($('stChange')) $('stChange').onclick = () => go('room');
  $('see3d').onclick = () => open3d(P.name + ' · הסידור הנוכחי', P.room, P.items, P.centralWall, P.look, offerList(P.items));
  $('to3d').onclick = () => go('3d');
  $('auto').onclick = () => { pushHistory(); P.prefs = Object.assign(prefs(), { extras: [], sizes: {}, removed: {}, cart: false, roundTables: null, midTables: null, powerRows: undefined }); P.lastDesign = null; relayout(P); P.prompt = null; save(); viewPlan(); };
  if ($('fitRoom')) $('fitRoom').onclick = () => { pushHistory(); relayoutToRoom(P); P.prompt = null; save(); viewPlan(); };
  if ($('keepRoom')) $('keepRoom').onclick = () => { delete P.roomMoved; save(); viewPlan(); };
  if ($('prevLay')) $('prevLay').onclick = () => { const q = P.prevLayout; Object.assign(P, { items: q.items, centralWall: q.centralWall, prefs: q.prefs, layoutNotes: q.layoutNotes, layoutVer: LAYOUT_VER }); delete P.prevLayout; P.prompt = null; save(); viewPlan(); toast('הסידור הקודם הוחזר'); };
  if ($('keepLay')) $('keepLay').onclick = () => { delete P.prevLayout; save(); viewPlan(); };
  if ($('toZones')) $('toZones').onclick = () => { pushHistory(); toZones(P); save(); viewPlan(); };
  // סידור מגרסה קודמת (בלי סימון של מה שהכלי הוסיף לבד): עוברים לאזורים בלי לספור את ברירת המחדל הישנה כבקשה שלך
  const adopt = () => { if ($('pSeat').value === 'zones' && P.items.length && !P.items.some(i => i.auto)) toZones(P); };
  /* הכפתור הראשי: מה שנכתב הופך לשינויים, ואז כל החדר מסודר. בלי טקסט (או כשהשרת לא זמין) מסדרים לפי האזורים */
  const run = async full => {
    const text = $('brief').value.trim(), st = $('planStat'); P.brief = text;
    if (!text && !full) { st.textContent = 'כתבו בתיבה מה להוסיף או להוריד.'; return $('brief').focus(); }
    if (!text) { pushHistory(); adopt(); P.prefs = prefs(); P.lastDesign = null; relayout(P); P.prompt = null; save(); viewPlan(); return toast('החדר סודר'); }
    [$('re'), $('addOnly')].forEach(b => { b.disabled = true; }); st.textContent = 'קורא את מה שכתבת ומסדר…';
    if (full) adopt(); P.prefs = prefs(); const id = P.id;
    try {
      const r = await askDesign(text); if (!r.ok) throw new Error(r.message || r.error);
      if (P.id !== id) return; // עברו לפרויקט אחר בזמן ההמתנה
      applyOps(r.ops || [], r.summary || '', full); if (step === 'plan') viewPlan(); toast(full ? 'החדר סודר לפי מה שכתבת' : 'השינוי הוחל, שאר החדר לא זז');
    } catch (e) {
      if (P.id !== id) return;
      if (full) { pushHistory(); P.lastDesign = null; relayout(P); save(); }
      if (step !== 'plan') return;
      viewPlan(); $('planStat').textContent = (full ? 'החדר סודר, אבל בלי מה שכתבת: ' : 'לא בוצע: ') + e.message + '. אפשר לנסות שוב, או להוסיף ידנית תחת "עוד אפשרויות".';
    }
  };
  $('re').onclick = () => run(true); $('addOnly').onclick = () => run(false);
  if ($('archOpt')) $('archOpt').onclick = () => {
    const r = LS.optimize(P.room, P.items, Object.assign(scoreOpts(), { iters: 300, seed: Date.now() % 100000 }));
    if (r.after <= r.before) { toast('לא נמצא סידור טוב יותר מהנוכחי (' + r.before + '/100)'); return; }
    pushHistory(); P.items = r.items; P.prompt = null; save(); viewPlan(); toast('הציון עלה מ-' + r.before + ' ל-' + r.after + '. אפשר לבטל עם "ביטול השינוי האחרון"');
  };
  document.querySelectorAll('[data-fit]').forEach(b => b.onclick = () => {
    const a = P.lastDesign && P.lastDesign.alts && P.lastDesign.alts[+b.dataset.fit]; if (!a) return;
    pushHistory(); P.prefs = Object.assign({}, P.prefs, a.patch); relayout(P); P.prompt = null;
    P.lastDesign = Object.assign({ summary: '', applied: ['הוחל: ' + a.label], rejected: [] }, fitInfo(P));
    save(); viewPlan(); toast('הוחל: ' + a.label);
  });
  if ($('dUndo')) $('dUndo').onclick = () => { undoLast(); viewPlan(); };
  const listChange = (code, dir) => {
    const c = C[code]; if (!c) return;
    const rm = Object.assign({}, P.prefs && P.prefs.removed);
    if (dir > 0 && rm[code]) { // מחזירים פריט שהוסר
      pushHistory(); rm[code]--; if (!rm[code]) delete rm[code];
      P.prefs = Object.assign(prefs(), { removed: rm }); placeNew(P.room, P.centralWall, P.items, code, P.prefs, 0); P.prompt = null; save(); viewPlan(); return toast('הוחזר: ' + c.name + '. אפשר לגרור למקום אחר');
    }
    if (dir > 0 && c.type === 'bench') { // עוד שולחן נגרים
      if (stage === 'high' && (pr.middle === 'auto' || pr.middle === 'pro')) return toast('בתיכון מוסיפים שולחן נגרים מקצועי (R1), או בוחרים "שולחנות נגרים" באמצע החדר');
      pushHistory(); const pr0 = prefs();
      if (zones) { const n = P.items.filter(i => /^rb\d+$/.test(i.id || '')).length; pr0.middle = 'bench'; pr0.midTables = Math.min(4, n + 1); pr0.roundTables = null; }
      else { pr0.powerRows = Math.min(3, (pr0.powerRows || 1) + 1); if (pr0.seating === 'benchRows') pr0.benchRows = Math.min(3, (pr0.benchRows || 2) + 1); }
      P.prefs = pr0; relayout(P); P.prompt = null; save(); viewPlan(); return toast('שולחנות נגרים נוספו באמצע החדר. אם אין מקום, תופיע הערה');
    }
    if (dir > 0) { applyOps([{ op: 'add', code, qty: 1 }], 'רשימת המוצרים'); return viewPlan(); }
    if (c.type === 'round') { applyOps([{ op: 'remove', code, qty: 1 }], 'רשימת המוצרים'); return viewPlan(); }
    pushHistory(); const pr1 = prefs();
    rm[code] = (rm[code] || 0) + 1; // נזכר שהורדת, גם אם הכלי מוסיף אותו לבד (שלטים, ספרייה)
    P.prefs = Object.assign(pr1, { removed: rm });
    P.items = incrementalOps(P.room, P.centralWall, P.items, [{ op: 'remove', code, qty: 1 }], P.prefs).items; dropOrphanChairs(P); // שאר החדר נשאר במקומו
    P.prompt = null; save(); viewPlan(); toast('הוסר: ' + c.name);
  };
  $('itemsList').onclick = e => { const b = e.target.closest('[data-il]'); if (b) listChange(b.dataset.il, +b.dataset.d); };
  $('ilAddGo').onclick = () => { const code = $('ilAdd').value; if (!code) return toast('בחרו מוצר מהרשימה'); listChange(code, 1); };
  paint();
}
let planMore = false;
function undoLast() { const h = (P.history || []).pop(); if (!h) return; const op = h.open; delete h.open; Object.assign(P, h); if (op) { E.setOpen(P.room, op); P.layoutRoom = roomKey(P.room); } P.lastDesign = null; P.prompt = null; save(); toast('בוטל'); }

/* ---------- צבעים ואווירה, רק בשלב 3 (אייל 24.12) ----------
   הפלטה צובעת קירות, שטיח, פופים וציור קיר. הרצפה נשארת כמו בחדר האמיתי, והרהיטים נשארים עץ */
const themeOf = l => E.themeOf(l);
const stageThemes = () => E.themesFor(curStage(), P.look); // רק הפלטות של השכבה, והנוכחית
const sw = hex => `<i style="background:${hex}"></i>`;
function paletteCardHtml() {
  const cur = themeOf(P.look).id, l = E.lookOf(P.look);
  return `<div class="card"><h2>צבעים ואווירה</h2>
    <div class="themes" role="radiogroup" aria-label="פלטת צבעים">${stageThemes().map(t => `<button class="theme${t.id === cur ? ' on' : ''}" role="radio" aria-checked="${t.id === cur}" data-theme="${t.id}">${(themeShots[t.id] || []).map(u => `<img src="${u}" alt="">`).join('')}<span class="sws">${[t.look.central, t.look.accent, t.look.wall].map(k => sw(E.PALETTE[k][0])).join('')}${t.poufs.slice(0, 3).map(sw).join('')}</span><b>${esc(t.name)}</b></button>`).join('')}</div>
    <div class="row"><button class="btn ghost sm" id="cmpThemes">להראות את כל הפלטות על החדר</button></div>
    ${floorField('floorSel')}
    ${LS && DR ? `<div class="f"><label for="dzBrief">סוכן מעצב: אווירה ותוספות</label><textarea id="dzBrief" rows="2" style="width:100%" placeholder="לדוגמה: חלל וטכנולוגיה, חגיגי, הרבה השראה">${esc(P.styleBrief || '')}</textarea></div>
    <div class="row"><button class="btn" id="dzGo">3 הצעות עיצוב</button>${(P.history || []).length ? '<button class="btn ghost sm" id="dUndo3">↶ ביטול</button>' : ''}</div><div class="hint" id="dzStat" role="status">הרהיטים נשארים במקום. הסוכן מציע צבעים, שילוט, משפטים וקישוטים.</div><div id="dzOut"></div>` : ''}</div>`;
}
let themeShots = {};
function bindPalette(refresh) {
  document.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => {
    pushHistory(); const t = E.THEMES.find(x => x.id === b.dataset.theme);
    P.look = Object.assign({}, P.look, t.look, { theme: t.id }); P.prompt = null; save(); refresh();
  });
  $('floorSel').onchange = () => { setFloor($('floorSel').value); refresh(); };
  $('cmpThemes').onclick = async () => {
    const b = $('cmpThemes'); b.disabled = true; b.textContent = 'מצייר את הפלטות…'; const out = {}, sc = scene3;
    // שני מבטים לכל פלטה: קיר הכוח, וקיר ההשראה עם השטיח והפופים
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:480px;height:320px'; document.body.appendChild(host);
    const s = createScene(host); s.resize();
    try { for (const t of stageThemes()) { s.update(P.room, P.items, P.centralWall, Object.assign({}, P.look, t.look, { theme: t.id })); await s.ready(); out[t.id] = []; for (const c of viewCams()) { s.setCamera(c); for (let i = 0; i < 2; i++) await nextFrame(); out[t.id].push(s.snapshot(480)); } } themeShots = out; }
    catch (e) { toast('לא הצלחתי לצייר את הפלטות: ' + e.message); } finally { s.dispose(); host.remove(); }
    if (scene3 === sc && step === '3d') refresh();
  };
  bindDesigner(refresh);
}
/* מבט בגובה עין אל קיר הכוח ואל קיר ההשראה שמולו */
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const secondWall = () => { const cw = P.centralWall || 'N'; return !E.isOpen(P.room, OPP[cw]) ? OPP[cw] : E.WALLS.find(w => w !== cw && !E.isOpen(P.room, w)) || null; }; // בפינה: הקיר השני שיש
const viewCams = () => { const cw = P.centralWall || 'N', w2 = secondWall(); return [defaultCam(cw), Object.assign(defaultCam(w2 || cw), { pitch: -14 })]; };
/* ---------- סוכן מעצב ---------- */
function bindDesigner(refresh) {
  if (!$('dzGo')) return;
  const LOOK_ONLY = o => !(o.op === 'pref' || (o.op === 'look' && o.key === 'floor')) && !((o.op === 'add' || o.op === 'remove') && C[o.code] && !C[o.code].wallMount && ['rug', 'pouf'].indexOf(C[o.code].type) < 0);
  const dzEval = c => {
    const all = c.ops || [], ops = all.filter(LOOK_ONLY), ex = collectExtras(); // הרהיטים, המיקומים והרצפה נעולים
    const res = E.applyDesignOps({ items: P.items, prefs: Object.assign({}, P.prefs, { extras: ex.extras, sizes: ex.sizes }), look: P.look, material: P.material, notes: P.style }, ops);
    if (ops.length < all.length) res.rejected.push('שינויי רהיטים ורצפה לא בוצעו: עושים אותם בשלב התכנון');
    const lay = { centralWall: P.centralWall, notes: (P.layoutNotes || []).slice(), seating: P.layoutSeating, items: incrementalOps(P.room, P.centralWall, P.items, ops, res.state.prefs).items };
    const sc = LS.score(P.room, lay.items, Object.assign(scoreOpts(), { look: res.state.look })), iss = E.validate(P.room, lay.items).filter(i => i.level !== 'info');
    return { c, res, lay, sc, iss };
  };
  const rules = () => DR.RULEBOOK + '\n\n## Colour themes (look op key "theme")\n' + JSON.stringify(stageThemes().map(t => [t.id, t.name, t.look])) + (curStage() ? '\n\n## THIS ROOM\n' + E.STAGES[curStage()].brief + ' This section wins over any general rule above. Use only the colour themes listed.' : '') + (E.PEG_GROUPS ? '\n\n## Live engine data (always applied by the engine, do not add these items yourself)\n- Pegboard tool groups: ' + JSON.stringify(pegOf()) : '') + '\n\n## FURNITURE AND FLOOR ARE LOCKED\nThe user already chose and placed the furniture, and the floor is the real floor of the room. Do NOT use pref ops, floor look ops, or add/remove tables, chairs, benches, cabinets or libraries. Design the walls and atmosphere: one theme (look theme) or look ops (wall, central, accent, accentWall), wall decor, inspiration quotes and signs, project display on the walls, and a render note. Make each concept warm, inviting and clearly different from the others.';
  const dzReq = extra => Object.assign({ rulebook: rules(), output: DR.OUTPUT, state: designState(), catalog: designCatalog(), palette: Object.keys(E.PALETTE).map(k => [k, E.PALETTE[k][1]]), floors: [], prefKeys: {}, brief: [P.brief && 'Room request: ' + P.brief, $('dzBrief').value].filter(Boolean).join('\n') }, extra);
  const dzPaint = () => {
    const out = $('dzOut'); if (!out || !designerRun || designerRun.pid !== P.id) return;
    out.innerHTML = designerRun.map((r, i) => { const t = themeOf(r.res.state.look), l = E.lookOf(r.res.state.look); return `<div class="dzc">
      <b>${esc(r.c.name)}</b><div class="hint">${esc(r.c.idea)}</div>
      ${r.shot ? `<img class="dz3d" src="${r.shot}" alt="${esc(r.c.name)}" data-dz3d="${i}">` : '<div class="dz3d hint">מכין תמונה…</div>'}
      <span class="sws">${[l.central, l.accent, l.wall].filter(k => E.PALETTE[k]).map(k => sw(E.PALETTE[k][0])).join('')}${t.poufs.slice(0, 3).map(sw).join('')}</span>
      ${r.res.rejected.length ? `<div class="hint">לא בוצע: ${esc(r.res.rejected.join('; '))}</div>` : ''}
      <div class="row">${r.applied ? '<b class="okt">מוצג עכשיו בחדר</b>' : `<button class="btn sm" data-dzpick="${i}">בחירה</button>`}<button class="btn ghost sm" data-dz3d="${i}">סיבוב</button><button class="btn ghost sm" data-dzfb="${i}" data-like="1" aria-label="אהבתי">👍</button><button class="btn ghost sm" data-dzfb="${i}" data-like="0" aria-label="לא אהבתי">👎</button></div></div>`; }).join('');
    out.querySelectorAll('[data-dz3d]').forEach(b => b.onclick = () => { const r = designerRun[+b.dataset.dz3d]; open3d(r.c.name, P.room, r.lay.items, r.lay.centralWall, r.res.state.look, ''); });
    out.querySelectorAll('[data-dzpick]').forEach(b => b.onclick = () => {
      const r = designerRun[+b.dataset.dzpick]; pushHistory();
      P.prefs = r.res.state.prefs; P.look = r.res.state.look; P.material = r.res.state.material; P.style = r.res.state.notes; P.items = JSON.parse(JSON.stringify(r.lay.items)); P.prompt = null;
      designerRun.forEach(x => { x.applied = x === r; }); save(); refresh(); toast('העיצוב "' + r.c.name + '" הוחל. אפשר לבטל');
    });
    out.querySelectorAll('[data-dzfb]').forEach(b => b.onclick = async () => {
      const r = designerRun[+b.dataset.dzfb], liked = b.dataset.like === '1', comment = prompt(liked ? 'מה אהבת בעיצוב? (לא חובה)' : 'מה לא אהבת? (לא חובה)', '') || '';
      try { const x = await api('mk_design_feedback', { liked, comment, concept: r.c }, 30000); toast('נשמר. הסוכן יתחשב בזה מהסבב הבא (' + x.count + ' דוגמאות)'); }
      catch (e) { toast('שגיאה: ' + e.message, 6000); }
    });
  };
  $('dzBrief').onchange = () => { P.styleBrief = $('dzBrief').value; save(); };
  if ($('dUndo3')) $('dUndo3').onclick = () => { undoLast(); if (designerRun) designerRun.forEach(x => { x.applied = false; }); refresh(); };
  $('dzGo').onclick = async () => {
    const b = $('dzGo'), id = P.id, say = t => { if ($('dzStat')) $('dzStat').textContent = t; }; b.disabled = true; P.styleBrief = $('dzBrief').value;
    try {
      say('הסוכן מציע עיצובים…');
      const r1 = await api('mk_designer', dzReq({ mode: 'concepts', n: 3 }), 150000);
      if (!(r1.concepts || []).length) throw new Error('הסוכן לא החזיר עיצובים');
      if (P.id !== id) return;
      const runs = r1.concepts.map(dzEval);
      say('הסוכן משפר…');
      try {
        const r2x = await api('mk_designer', dzReq({ mode: 'refine', concepts: runs.map(r => ({ name: r.c.name, idea: r.c.idea, ops: r.c.ops, score: r.sc.total, weak: r.sc.metrics.filter(m => m.score < 0.85).map(m => m.name + ': ' + m.detail), tips: r.sc.tips, rejected: r.res.rejected, issues: r.iss.map(i => i.msg), notes: r.lay.notes })) }), 150000);
        if (P.id !== id) return;
        (r2x.concepts || []).forEach((c, i) => { if (!runs[i]) return; const e = dzEval(c); if (e.sc.total >= runs[i].sc.total) runs[i] = e; });
      } catch (e) { /* סבב השיפור לא חובה: מציגים את ההצעות הראשונות */ }
      designerRun = runs.sort((a, b2) => b2.sc.total - a.sc.total); designerRun.pid = id; const mine = designerRun;
      say('לחצו "בחירה" כדי להחיל הצעה על החדר.'); dzPaint();
      shots3d(mine.map(r => ({ room: P.room, items: r.lay.items, centralWall: r.lay.centralWall, look: r.res.state.look })), 480, viewCams()[1]).then(sh => { if (designerRun !== mine) return; sh.forEach((u, i) => { mine[i].shot = u; }); dzPaint(); }).catch(() => {});
    } catch (e) { say('לא הצלחתי לקבל הצעות: ' + e.message + '. הפלטות למעלה עובדות גם בלי הסוכן.'); }
    if (b.isConnected) b.disabled = false;
  };
  dzPaint();
}
/* עיצוב בטקסט: מה שנשלח ל-AI ואיך מציגים את התוצאה */
const bulkable = k => { const c = C[k]; return !c.comfort && c.type !== 'chair' && c.type !== 'bench' && !(c.type === 'panel' && !c.extra); };
function designCatalog() { return Object.keys(C).filter(k => !C[k].base).map(k => { const c = C[k]; return { code: k, name: c.name, type: c.type, w: c.w, d: c.d, h: c.h, sizes: c.scales ? Object.keys(c.scales) : undefined, group: c.group, supplier: c.supplier, ages: c.ages, noPriceYet: c.unpriced, fixedBySpec: c.type === 'bench' || (c.type === 'panel' && !c.extra) || undefined }; }); }
function designState() {
  return { room: { L: P.room.L, W: P.room.W, H: P.room.H, openSides: P.room.open || undefined, openings: (P.room.openings || []).map(o => ({ wall: o.wall, type: o.type, label: o.label, offset: o.offset, width: o.width })) }, centralWall: P.centralWall,
    items: E.bom(P.items, P.material).map(r => ({ code: r.code, name: r.name, qty: r.qty, size: r.size || undefined })), prefs: P.prefs, look: E.lookOf(P.look), material: P.material || 'birch', notes: P.style || '' };
}
function designOutHtml(d) {
  const s = d.seating, short = d.unmet && d.unmet.length;
  const real = short ? `<div class="fitbox"><b>⚠️ בפועל לא הכל נכנס לחדר${s && s.missing && s.missing.length ? `: נכנסו ${s.placed} מתוך ${s.wanted} שולחנות ישיבה, ${d.chairs} כיסאות בסך הכל` : ''}</b>
      <ul>${d.unmet.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      ${d.alts && d.alts.length ? `<div class="hint" style="margin-top:6px">מה כן נכנס:</div>${d.alts.map((a, i) => `<button class="btn ghost sm" data-fit="${i}" style="margin:4px 0;display:block;text-align:right">${esc(a.label)} · ${a.tables ? a.tables + ' שולחנות, ' : ''}${a.chairs} כיסאות</button>`).join('')}` : s && s.missing && s.missing.length ? `<div class="hint">לא מצאתי שינוי קטן שמכניס את כל השולחנות. אפשר להוריד שולחן או לבחור שולחן קטן יותר.</div>` : ''}</div>`
    : s && d.chairs != null ? `<div class="hint" style="margin:6px 0">✓ נבדק אחרי הסידור: הכל נכנס${s.wanted ? ` (${s.placed} שולחנות ישיבה)` : ''}, ${d.chairs} כיסאות בסך הכל.</div>` : '';
  return `${real}${d.summary ? `<p style="margin:8px 0 4px">${short ? '<span class="hint">תשובת העוזר (לפני הבדיקה בחדר): </span>' : ''}${esc(d.summary)}</p>` : ''}<ul class="issues">${d.applied.map(a => `<li class="ok">✓ ${esc(a)}</li>`).join('')}${d.rejected.map(a => `<li class="warn">✗ ${esc(a)}</li>`).join('')}</ul>`;
}

/* כל הפריטים שהמשתמש הוסיף מעבר לבסיס, כדי שסידור מחדש ישמור אותם */
function collectExtras(proj, cartOn) {
  const Q = proj || P; // בלי פרויקט: הפרויקט הפתוח
  const mine = Q.items.filter(i => C[i.code] && !i.auto); // auto = הכלי הוסיף לבד, והוא יוסיף אותו שוב בסידור הבא
  const T = t => mine.filter(i => C[i.code].type === t);
  const extras = [];
  ['cabinet', 'bins', 'printer', 'square'].forEach(t => T(t).forEach(i => extras.push(i.code)));
  T('shelf').slice(Q.items.some(i => i.auto && C[i.code] && C[i.code].type === 'shelf') ? 0 : 1).forEach(i => extras.push(i.code));
  if (cartOn != null ? cartOn : (!$('pCart') || $('pCart').checked)) T('cart').forEach(i => extras.push(i.code)); // עגלה רק כשהתיבה מסומנת
  mine.filter(i => C[i.code].supplier && C[i.code].type !== 'chair').forEach(i => extras.push(i.code)); // ספקים (העץ של יאשה)
  mine.filter(i => C[i.code].extra && !C[i.code].supplier && !['cabinet', 'bins', 'printer', 'square', 'shelf', 'cart', 'cnc', 'panel'].includes(C[i.code].type)).forEach(i => extras.push(i.code)); // נגרות וקישוט נוספים (לגו, גלריה, השראה, מדף תצוגה)
  const sizes = {}; T('cnc').filter(i => !/^ttl/.test(i.id || '')).forEach(i => { extras.push(i.code); sizes[i.code] = i.size || 'M'; }); // שילוט וקישוטי CNC
  const rounds = Q.items.filter(i => C[i.code] && C[i.code].type === 'round');
  // אין שולחנות עגולים בחדר = "לפי השטח" (לא אפס קבוע), כדי שסידור חוזר ינסה שוב להכניס אותם
  const out = { extras, sizes, roundTables: rounds.length || null };
  if (rounds[0]) out.roundCode = rounds[0].code;
  if (Q.items.some(i => C[i.code].type === 'panel' && i.id !== 'panel')) out.panelFull = true;
  return out;
}
/* סיבוב רהיט (אייל 24.12: "אני רוצה אפשרות לסובב רהיטים"): כל פריט רצפה, יחד עם הכיסאות הצמודים אליו, סביב המרכז שלו */
const canRotate = it => !!(it && C[it.code] && !C[it.code].wallMount && C[it.code].type !== 'panel' && (E.onFloor(it.code) || C[it.code].ceiling));
function rotateItem(it, deg) {
  if (!canRotate(it)) return false;
  const a = deg * Math.PI / 180, ca = Math.round(Math.cos(a) * 1e6) / 1e6, sa = Math.round(Math.sin(a) * 1e6) / 1e6;
  E.attachedGroup(P.items, it).forEach(i => { const dx = i.x - it.x, dy = i.y - it.y; i.x = r2(it.x + dx * ca + dy * sa); i.y = r2(it.y - dx * sa + dy * ca); i.rot = (((i.rot || 0) + deg) % 360 + 360) % 360; });
  const w = E.wallOfFloorItem(P.room, it); if (w) it.wall = w; else delete it.wall;
  P.prompt = null; save(); return true;
}
function paintSelTools() {
  const t = $('selTools'); if (!t) return;
  const it = P.sel && P.items.find(i => i.id === P.sel);
  if (!it) { t.hidden = true; return; }
  t.hidden = false;
  t.innerHTML = `<span>${esc(it.code)}</span>${canRotate(it) ? '<button class="btn ghost sm" data-r="-90" title="סיבוב נגד כיוון השעון (Shift+R)">⟲ 90°</button><button class="btn ghost sm" data-r="90" title="סיבוב עם כיוון השעון (R)">⟳ 90°</button><button class="btn ghost sm" data-r="45" title="סיבוב של 45°">⟳ 45°</button>' : '<span class="hint">פריט קיר: זז לאורך הקיר</span>'}<button class="btn danger sm" data-del="1">מחיקה</button>`;
  t.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { if (rotateItem(it, +b.dataset.r)) paint(); });
  t.querySelector('[data-del]').onclick = () => { if (deleteItem(it.id)) viewPlan(); };
}
function paint() {
  const issues = E.validate(P.room, P.items);
  drawPlan($('plan'), P.room, P.items, {
    selected: P.sel, issues, tight: E.tightSpots(P.items), editable: true, centralWall: P.centralWall,
    onSelect: id => { P.sel = id; paint(); },
    onEnd: id => { P.sel = id; snapWall(); save(); paint(); }
  });
  $('issues').innerHTML = issues.length ? issues.map((i, k) => `<li class="${i.level}" data-i="${k}">${i.level === 'error' ? '⛔' : i.level === 'warn' ? '⚠️' : 'ℹ️'} ${esc(i.msg)}</li>`).join('') : '<li class="ok">✅ כל החוקים מתקיימים</li>';
  document.querySelectorAll('#issues [data-i]').forEach(li => li.onclick = () => { const i = issues[+li.dataset.i]; if (i.ids[0]) { P.sel = i.ids[0]; paint(); paintSel(); } });
  if ($('archScore')) $('archScore').innerHTML = archScoreHtml();
  if ($('itemsList')) $('itemsList').innerHTML = itemsListHtml();
  if ($('passBox')) $('passBox').innerHTML = passHtml();
  paintSel(); paintSelTools();
}
function itemsListHtml() {
  const TYPE_ORDER = ['bench', 'heavy', 'beechbench', 'panel', 'round', 'square', 'chair', 'shelf', 'cabinet', 'bins', 'printer', 'cart', 'legotable', 'shade', 'rug', 'pouf'];
  const by = {};
  P.items.forEach(i => { const c = C[i.code]; if (!c) return; const k = i.code; by[k] = by[k] || { code: k, c, n: 0, free: 0 }; by[k].n++; if (!lockedItem(i)) by[k].free++; });
  const rows = Object.values(by).sort((a, b) => { const ta = TYPE_ORDER.indexOf(a.c.type), tb = TYPE_ORDER.indexOf(b.c.type); return (ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb) || (a.code > b.code ? 1 : -1); });
  const rm = (P.prefs && P.prefs.removed) || {};
  const why = r => r.c.type === 'chair' ? 'לפי השולחנות' : r.free < r.n ? (r.free ? (r.n - r.free) + ' חובה (קיר כוח)' : 'חובה לפי התקן') : '';
  const name = r => (r.code === 'X6' ? 'לוחות בירץ׳ להשלמה מקיר לקיר' : r.c.name).replace(/ \(.*\)$/, '');
  return `<table class="t il"><tbody>${rows.map(r => `<tr><td class="hint">${esc(r.code)}</td><td>${esc(name(r))}${why(r) ? ` <span class="hint">· ${why(r)}</span>` : ''}</td><td style="white-space:nowrap;text-align:center">
      <button class="btn ghost sm" data-il="${r.code}" data-d="-1"${r.free && r.c.type !== 'chair' ? '' : ' disabled'} title="הורדה">−</button>
      <b style="display:inline-block;min-width:22px">${r.n}</b>
      <button class="btn ghost sm" data-il="${r.code}" data-d="1"${r.c.type === 'chair' || (r.code === 'X6') || (r.c.type === 'panel' && !r.c.extra) ? ' disabled' : ''} title="הוספה">+</button></td></tr>`).join('')}</tbody></table>
    ${Object.keys(rm).filter(k => C[k] && rm[k]).length ? `<div class="hint" style="margin-top:6px">הוסרו על ידך: ${Object.keys(rm).filter(k => C[k] && rm[k]).map(k => `<button class="btn ghost sm" data-il="${k}" data-d="1">↶ ${esc((rm[k] > 1 ? rm[k] + '× ' : '') + C[k].name.replace(/ \(.*\)$/, ''))}</button>`).join(' ')}</div>` : ''}`;
}
function archScoreHtml() {
  const s = LS.score(P.room, P.items, scoreOpts());
  const col = v => v >= 0.85 ? '#16a34a' : v >= 0.6 ? '#d97706' : '#dc2626';
  return `<div style="font-size:28px;font-weight:700;color:${col(s.total / 100)}">${s.total}<span style="font-size:14px;color:var(--muted)">/100</span></div>
    <div style="margin-top:6px">${s.metrics.map(m => `<div title="${esc(m.detail)}" style="margin:5px 0;font-size:12.5px"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(m.name)}</span><b>${Math.round(m.score * 100)}</b></div><div style="height:5px;background:#e5e7eb;border-radius:3px"><div style="height:5px;width:${Math.round(m.score * 100)}%;background:${col(m.score)};border-radius:3px"></div></div>${m.score < 0.85 ? `<div class="hint" style="font-size:11.5px">${esc(m.detail)}</div>` : ''}</div>`).join('')}</div>
    ${s.tips.length ? '<ul class="issues" style="margin-top:6px">' + s.tips.map(t => `<li class="info">💡 ${esc(t)}</li>`).join('') + '</ul>' : ''}`;
}
function snapWall() {
  const it0 = P.items.find(i => i.id === P.sel); if (!it0) return;
  if (E.onFloor(it0.code) && !C[it0.code].wallMount && C[it0.code].type !== 'panel') { // פריט רצפה נשאר איפה ששחררו (אייל 23.12), רק מסמנים אם הוא צמוד לקיר
    const w = E.wallOfFloorItem(P.room, it0); if (w) it0.wall = w; else delete it0.wall; return;
  }
  snapWallDecor();
}
function snapWallDecor() {
  // פריט קיר שנגרר: נצמד לקיר הקרוב
  const it = P.items.find(i => i.id === P.sel); if (!it || !it.wall) return;
  const c = C[it.code], d = { S: it.y, N: P.room.W - it.y, W: it.x, E: P.room.L - it.x };
  const w = Object.keys(d).sort((a, b) => d[a] - d[b])[0];
  const t = w === 'S' || w === 'N' ? it.x : it.y, p = { S: { x: t, y: c.d / 2, rot: 0 }, N: { x: t, y: P.room.W - c.d / 2, rot: 180 }, W: { x: c.d / 2, y: t, rot: 90 }, E: { x: P.room.L - c.d / 2, y: t, rot: 270 } }[w];
  Object.assign(it, { x: r2(p.x), y: r2(p.y), rot: p.rot, wall: w });
}
function paintSel() {
  const it = P.items.find(i => i.id === P.sel), box = $('selBox'); if (!box) return;
  if (!it) { box.innerHTML = 'לחצו על פריט בתוכנית. גוררים כדי להזיז (קפיצות של 5 ס״מ); שולחן זז עם הכיסאות שלו. R מסובב 90°, ו-Shift+R לכיוון השני.'; return; }
  const c = C[it.code];
  box.innerHTML = `<b style="color:var(--ink)">${esc(it.code)} · ${esc(c.name)}</b><div>${Math.round((it.w || c.w) * 1000)}×${Math.round(c.d * 1000)} מ״מ, גובה ${Math.round((it.h || c.h) * 1000)}</div>${c.supplier ? `<div>${esc(c.supplier)}${c.price ? ' · ' + c.price + ' ₪' : ''} · <a href="${esc(c.url)}" target="_blank" rel="noopener">דף המוצר</a></div>${c.img ? `<img src="${esc(c.img)}" alt="" style="max-width:140px;max-height:110px;margin-top:6px;border-radius:6px">` : ''}${c.dimGuess ? `<div style="color:#b45309">⚠️ ${esc(c.dimGuess)}</div>` : ''}` : ''}
    <div class="f3" style="margin-top:6px"><div class="f"><label>X מ׳</label><input id="sx" type="number" step="0.05" value="${it.x}"></div><div class="f"><label>Y מ׳</label><input id="sy" type="number" step="0.05" value="${it.y}"></div>
    ${c.type === 'panel' || c.wallMount ? `<div class="f"><label>גובה תחתית מ׳</label><input id="sz" type="number" step="0.05" value="${it.z != null ? it.z : (c.z != null ? c.z : E.RULES.panelBottom)}"></div>` : `<div class="f"><label>סיבוב°</label><input id="sr" type="number" step="15" value="${it.rot || 0}"></div>`}</div>
    ${c.scales ? `<div class="f"><label>גודל</label><select id="ssize">${['S', 'M', 'L'].map(k => `<option${(it.size || 'M') === k ? ' selected' : ''}>${k}</option>`).join('')}</select></div><div class="hint">${esc(c.place || '')}</div>${c.img ? `<img src="${esc(c.img)}" alt="" style="max-width:160px;max-height:90px;margin-top:4px">` : ''}` : ''}
    ${c.lines ? `<div class="f"><label>הטקסט באותיות עץ</label><input id="stext" maxlength="60" value="${esc(it.text || c.lines.join(' '))}"></div>` : ''}
    ${E.hasMaterial(it.code) ? `<div class="f"><label>חומר</label><select id="smat"><option value="">ברירת מחדל של הפרויקט (${E.MATERIALS[P.material || 'birch']})</option>${Object.keys(E.MATERIALS).map(k => `<option value="${k}"${it.material === k ? ' selected' : ''}>${E.MATERIALS[k]}</option>`).join('')}</select></div>` : ''}
    ${c.widths ? `<div class="f"><label>רוחב</label><select id="swid">${c.widths.map(v => `<option value="${v}"${(it.w || c.w) === v ? ' selected' : ''}>${Math.round(v * 100)} ס״מ</option>`).join('')}</select></div>` : ''}
    ${c.customW ? `<div class="f"><label>אורך המדף (מ׳)</label><input id="slen" type="number" step="0.1" min="0.4" max="6" value="${it.w || c.w}"></div>` : ''}
    ${c.type === 'legotable' ? `<label style="font-size:13px;color:var(--ink);display:block;margin:4px 0"><input type="checkbox" id="slc"${P.items.some(o => o !== it && o.group && o.group === it.group && C[o.code].type === 'chair') ? ' checked' : ''}> כיסאות סביב השולחן</label>` : ''}
    <div class="row"><button class="btn ghost sm" id="rot90">⟳ 90°</button>${c.type !== 'panel' ? `<select id="swap" style="width:auto">${Object.keys(C).filter(k => C[k].type === c.type).map(k => `<option${k === it.code ? ' selected' : ''}>${k}</option>`).join('')}</select>` : ''}<button class="btn danger sm" id="delIt">מחיקה</button></div>`;
  const upd = () => { save(); paint(); };
  $('sx').onchange = () => { it.x = r2(+$('sx').value); upd(); }; $('sy').onchange = () => { it.y = r2(+$('sy').value); upd(); };
  if ($('sz')) $('sz').onchange = () => { it.z = r2(+$('sz').value); upd(); };
  if ($('swid')) $('swid').onchange = () => { it.w = +$('swid').value; try { E.smartPlace(Object.assign({}, P.room), P.items, it.id, { centralWall: P.centralWall }); } catch (e) {} upd(); paintSel(); };
  if ($('slen')) $('slen').onchange = () => { it.w = Math.max(0.4, Math.min(6, r2(+$('slen').value))); try { E.smartPlace(Object.assign({}, P.room), P.items, it.id, { centralWall: P.centralWall }); } catch (e) {} upd(); paintSel(); };
  if ($('slc')) $('slc').onchange = () => { // שולחן לגו: לבד או עם כיסאות
    const g = it.group || it.id; it.group = g;
    P.items = P.items.filter(o => !(o !== it && o.group === g && C[o.code].type === 'chair'));
    if ($('slc').checked) {
      const a = (it.rot || 0) * Math.PI / 180, ch = E.tableGroup(it.code, 0, 0, Object.assign({}, P.prefs, { legoChairs: true }), g).slice(1);
      ch.forEach(o => { const x = o.x, y = o.y; o.x = r2(it.x + x * Math.cos(a) + y * Math.sin(a)); o.y = r2(it.y - x * Math.sin(a) + y * Math.cos(a)); o.rot = ((o.rot || 0) + (it.rot || 0)) % 360; });
      P.items.push(...ch);
    }
    upd(); paintSel();
  };
  if ($('ssize')) $('ssize').onchange = () => { const k = $('ssize').value, sc = c.scales[k]; const zc = (it.z != null ? it.z : 0) + (it.h || c.h) / 2; Object.assign(it, { size: k, w: r2(c.w * sc), h: r2(c.h * sc) }); if (it.code !== 'T01') it.z = r2(zc - it.h / 2); upd(); };
  if ($('stext')) $('stext').onchange = () => { const t = $('stext').value.trim(); if (t && t !== c.lines.join(' ')) it.text = t; else delete it.text; upd(); };
  if ($('smat')) $('smat').onchange = () => { if ($('smat').value) it.material = $('smat').value; else delete it.material; upd(); };
  if ($('sr')) $('sr').onchange = () => { it.rot = ((+$('sr').value % 360) + 360) % 360; upd(); };
  $('rot90').onclick = () => { if (rotateItem(it, 90)) paint(); };
  if ($('swap')) $('swap').onchange = () => { it.code = $('swap').value; upd(); };
  $('delIt').onclick = () => { deleteItem(it.id); paint(); };
}
function snapshot() { return JSON.parse(JSON.stringify({ items: P.items, prefs: P.prefs, look: P.look || null, material: P.material || 'birch', style: P.style || '', centralWall: P.centralWall, layoutNotes: P.layoutNotes, open: P.room.open || [] })); }
/* מחיקת פריט (כפתור, או מקש Delete בתוכנית ובתלת-ממד): יחד עם הכיסאות הצמודים אליו, אפשר לבטל,
   ונזכר ב"הוסרו על ידך" כדי שסידור מחדש לא יחזיר אותו */
function deleteItem(id) {
  const it = P.items.find(i => i.id === id); if (!it) return false;
  P.history = (P.history || []).slice(-9); P.history.push(snapshot());
  const gone = new Set(E.attachedGroup(P.items, it));
  P.items = P.items.filter(i => !gone.has(i)); dropOrphanChairs(P);
  if (C[it.code].type !== 'chair') { P.prefs = Object.assign({}, P.prefs); P.prefs.removed = Object.assign({}, P.prefs.removed); P.prefs.removed[it.code] = (P.prefs.removed[it.code] || 0) + 1; }
  P.sel = null; P.prompt = null; save();
  toast('נמחק: ' + C[it.code].name.replace(/ \(.*\)$/, '') + (gone.size > 1 ? ' עם ' + (gone.size - 1) + ' כיסאות' : '') + (lockedItem(it) ? '. זה חלק מקיר הכוח, ו"סידור מחדש" יחזיר אותו' : '') + ' · "ביטול השינוי האחרון" מחזיר');
  return true;
}
document.addEventListener('keydown', ev => {
  if (step !== 'plan' || !P || !P.sel || !$('plan') || /input|textarea|select/i.test((document.activeElement || {}).tagName || '')) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { if (deleteItem(P.sel)) { ev.preventDefault(); viewPlan(); } }
  if (ev.key === 'Escape') { P.sel = null; paint(); }
  if (ev.key === 'r' || ev.key === 'R' || ev.key === 'ק') { const it = P.items.find(i => i.id === P.sel); if (rotateItem(it, ev.shiftKey ? -90 : 90)) { ev.preventDefault(); paint(); } }
});

/* ---------- תמחור והעברה להצעת מחיר ---------- */
const ils = v => v == null ? '—' : '₪' + Math.round(v).toLocaleString('he-IL');
function currentPricing() {
  P.costs = P.costs || {}; if (P.markup == null) P.markup = 80; if (P.delivery == null) P.delivery = 'ta';
  if (!P.material) P.material = 'birch';
  return E.pricing(P.items, { stage: curStage() || undefined, age: P.prefs && P.prefs.age, toolsEdits: P.toolsEdits, qty: P.quoteQty, custom: P.quoteItems, paint: P.paint !== false, paintCost: P.paintCost, tools: P.tools !== false, toolsTier: P.toolsTier || 'ext', toolsCnc: P.toolsCnc === true, toolsPress: P.toolsPress === true, printerTier: P.printerTier || null, toolsCost: P.toolsCost, softCornerCost: P.softCornerCost, install: P.install !== false, installCost: P.installCost, markup: P.markup, costs: P.costs, material: P.material, delivery: P.delivery === 'other' ? null : P.delivery, deliveryCost: P.delivery === 'other' ? P.deliveryCost : null, deliveryName: P.deliveryName });
}
/* פרטי הצעת המחיר של החדר: מחירים שנקבעו ידנית לכל חבילה, חבילות נוספות, פרטי הלקוח ונוסח */
function quoteState() {
  const q = P.quote = P.quote || {};
  q.prices = q.prices || {}; q.base = q.base || {}; q.extras = q.extras || []; q.pics = q.pics || {};
  return q;
}
/* מחיר ללקוח לפי חבילות (אייל 24.12). העלות והרווח מוצגים רק כאן, במסך הפנימי */
function packagesHtml(qp) {
  const pct = p => p.cost ? Math.round(p.profit / p.cost * 100) + '%' : '—';
  const sum = p => p.lines.map(l => (l.qty > 1 ? l.qty + ' ' : '') + l.name).join(', ');
  return `<h2>מחיר ללקוח לפי חבילות</h2>
    <p class="hint">כאן קובעים כמה הלקוח משלם על כל חבילה. העלות והרווח מופיעים רק במסך הזה. להסיר או להוסיף פריט, או לשנות כמות וכלים לפי הגיל: בשלב 6, הצעת מחיר. בהצעה עצמה הלקוח רואה שם חבילה, כמויות ומחיר. שדה ריק מחזיר למחיר המחושב.</p>
    <table class="t pk"><thead><tr><th>חבילה</th><th>עלות (רק לך)</th><th>מחיר מחושב</th><th>מחיר ללקוח ₪</th><th>רווח ₪</th><th>% מעל עלות</th></tr></thead><tbody>
    ${qp.packages.map(p => p.extra ? `<tr><td><input data-xn="${esc(p.key)}" value="${esc(p.name)}" placeholder="שם החבילה, למשל: הדרכת צוות"><textarea data-xd="${esc(p.key)}" rows="2" placeholder="מה כלול, שורה לכל פריט" style="margin-top:4px">${esc((P.quote.extras.find(x => x.id === p.key) || {}).desc || '')}</textarea>${p.name ? '' : '<div class="pkw">בלי שם החבילה לא תופיע בהצעה, והיא עדיין נספרת בסה״כ</div>'}</td>
        <td><input type="number" min="0" data-xc="${esc(p.key)}" value="${p.cost || ''}" placeholder="0"></td><td>—</td><td><input type="number" min="0" data-xp="${esc(p.key)}" value="${p.price || ''}" placeholder="0"></td>`
      : `<tr><td><b>${esc(p.name)}</b><div class="muted">${esc(sum(p))}</div>${p.missing.length ? `<div class="pkw">⚠️ בלי מחיר ולכן לא נספר: ${esc(p.missing.join(', '))}</div>` : ''}${p.moved != null ? `<div class="pkw">⚠️ המחיר המחושב היה ${ils(p.moved)} כשקבעת את המחיר, ועכשיו הוא ${ils(p.calc)}</div>` : ''}</td>
        <td class="ltr">${ils(p.cost)}</td><td class="ltr">${ils(p.calc)}</td><td><input type="number" min="0" data-pp="${p.key}" value="${p.price}"${p.manual ? ' class="man"' : ''}>${p.manual ? `<button class="lnk" data-pr="${p.key}">↺ חזרה למחושב</button>` : ''}</td>`).map((h, i) => {
      const p = qp.packages[i];
      return h + `<td class="ltr"${p.profit < 0 ? ' style="color:var(--danger);font-weight:700"' : ''}>${ils(p.profit)}</td><td class="ltr">${pct(p)}${p.extra ? ` <button data-xdel="${esc(p.key)}" title="מחיקת החבילה">🗑</button>` : ''}</td></tr>`;
    }).join('')}
    </tbody><tfoot><tr style="font-weight:700"><td>סה״כ <span class="muted">(ללא תוספת מע״מ, עמותה)</span></td><td class="ltr">${ils(qp.cost)}</td><td></td><td class="ltr" id="pkTotal">${ils(qp.total)}</td><td class="ltr"${qp.profit < 0 ? ' style="color:var(--danger)"' : ''}>${ils(qp.profit)}</td><td class="ltr">${pct(qp)}</td></tr></tfoot></table>
    ${qp.packages.some(p => p.profit < 0) ? '<p class="pkw">⚠️ יש חבילה שהמחיר שלה נמוך מהעלות.</p>' : ''}
    ${qp.orphans.length ? `<p class="pkw">⚠️ נמצאים בחדר אבל לא מתומחרים ולא מופיעים בהצעה: ${esc(qp.orphans.join(', '))}</p>` : ''}
    <div class="row" style="margin:8px 0 14px"><button class="btn" id="toDoc">📄 לעריכת ההצעה ולהדפסה</button><button class="btn ghost" id="pkAdd">+ חבילה נוספת</button><button class="btn ghost" id="toQuote">שליחה למסך ההצעות במערכת</button></div>`;
}
/* עריכת ההצעה לפני הדפסה (אייל 24.12: "בשלב הצעת המחיר לפני הדפסה"). כל שינוי נשמר בנתונים שמהם שלב 5 מחשב, ולכן שניהם תמיד זהים.
   P.toolsEdits = שינויים בערכת הכלים, P.quoteQty = כמות שונה מהתוכנית (0 = הוסר), P.quoteItems = פריטים שנוספו, P.quote.text = שורות פירוט */
const toolsTierSelect = () => `<select id="tlsTier">${[['none', 'בלי חבילת כלים']].concat(Object.keys(E.TOOL_TIERS).map(k => [k, 'חבילה ' + E.TOOL_TIERS[k]])).map(o => `<option value="${o[0]}"${(P.tools === false ? 'none' : P.toolsTier || 'ext') === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>`;
function setToolsTier(v) { P.tools = v !== 'none'; if (v !== 'none') P.toolsTier = v; P.toolsCost = null; P.toolsEdits = {}; }
let qeOpen = new Set(['tools']), qeCosts = true; // חבילות פתוחות בעורך, והאם להציג עלויות
function quoteEditHtml(qp) {
  const kit = E.toolsKit({ tier: P.toolsTier || 'ext', age: P.prefs && P.prefs.age, stage: curStage() || undefined, edits: P.toolsEdits, press: E.pressCount(P.items, P.toolsPress) > 0 }), a = l => `data-m="${l.mode}" data-id="${esc(l.id)}"`;
  const inPrice = { paint: 1, soft: 1 };
  const row = l => `<tr><td>${esc(l.name)}${l.size ? ` <span class="muted">${esc(l.size)}</span>` : ''}${l.planQty && l.planQty !== l.qty ? ` <span class="muted">(${l.mode === 'kit' ? 'בערכה' : 'בתוכנית'} ${l.planQty})</span>` : ''}</td>
    <td>${!l.mode || l.fixed ? l.qty : `<input type="number" min="0" step="1" ${a(l)} data-qe="qty" aria-label="כמות: ${esc(l.name)}" value="${l.qty}">`}</td>
    <td class="qecost">${l.mode === 'kit' || l.mode === 'custom' ? `<input type="number" min="0" step="any" ${a(l)} data-qe="cost" aria-label="עלות ליחידה: ${esc(l.name)}" value="${l.cost != null ? l.cost : ''}" placeholder="חסר">` : ''}</td>
    <td>${l.mode ? `<button class="qex" ${a(l)} data-qe="del" title="להסיר מההצעה" aria-label="להסיר: ${esc(l.name)}">✕</button>` : ''}</td></tr>`;
  const chip = (l, qty) => `<button class="qechip" ${a(l)} data-qe="back"${qty ? ` data-n="${qty}"` : ''}>+ ${esc(l.name)}</button>`;
  const byKey = {}; qp.packages.forEach(p => { byKey[p.key] = p; });
  const section = (k, p) => {
    const off = qp.off.filter(o => o.pkg === k), tools = k === 'tools', kitOff = tools && P.tools !== false ? kit.off.map(t => ({ id: t.id, mode: 'kit', name: E.cleanName(t.name), n: t.baseQty || 1 })) : [];
    if (!p && !off.length && !tools) return '';
    return `<details class="qepkg" data-k="${k}"${qeOpen.has(k) ? ' open' : ''}><summary><b>${esc(p ? p.name : E.PACKAGES[k])}</b>${p ? `<span class="qep"><span class="qecost">עלות ${ils(p.cost)} · רווח <span${p.profit < 0 ? ' style="color:var(--danger)"' : ''}>${ils(p.profit)}</span></span><label>ללקוח ₪ <input type="number" min="0" data-pp="${k}" value="${p.price}"${p.manual ? ' class="man"' : ''} aria-label="מחיר ללקוח: ${esc(p.name)}"></label></span>` : '<span class="muted">לא בהצעה</span>'}</summary>
      ${p && p.manual ? `<div class="hint">המחיר נקבע ידנית ולא משתנה כשמוסיפים או מסירים פריטים. המחיר המחושב עכשיו: ${ils(p.calc)}. <button class="lnk" style="display:inline" data-pr="${k}">↺ למחיר המחושב</button></div>` : ''}
      ${p && p.missing.length ? `<div class="pkw">⚠️ חסרה עלות, ולכן לא נספר במחיר: ${esc(p.missing.join(', '))}</div>` : ''}
      ${tools ? `<div class="row qetier"><label>ערכת התחלה</label>${toolsTierSelect()}${P.toolsEdits && Object.keys(P.toolsEdits).length ? '<button class="lnk" data-qe="kitreset">↺ ביטול השינויים בערכה</button>' : ''}</div>${P.toolsCost != null && P.tools !== false ? `<div class="pkw">בשלב 5 הוזנה עלות ידנית לכל הערכה (${ils(P.toolsCost)}). שינוי של כלי יחזיר לחישוב לפי הפריטים.</div>` : ''}${curStage() === 'gan' && P.tools !== false ? `<div class="${P.toolsTier === 'age' ? 'hint' : 'pkw'}">${P.toolsTier === 'age' ? 'ערכת הגן נבנתה לפי חוזר מנכ״ל 0390 (נוהלי הבטיחות בגן הילדים). כלי חשמל רק בידי מבוגר, ופטיש ומסור רק בהשגחה צמודה.' : '⚠️ הערכה הזו לא מותאמת לגן. לערכה לפי נוהלי הבטיחות בגן בחרו "חבילה מותאמת לגיל".'}</div>` : ''}` : ''}
      ${p && inPrice[k] ? '<div class="hint">המחיר כאן הוא לכל החבילה. הסרת שורה משנה רק את הפירוט, ואת המחיר קובעים למעלה.</div>' : ''}
      ${p && p.lines.length ? `<table class="t"><thead><tr><th>פריט</th><th>כמות</th><th class="qecost">עלות ליח׳ ₪</th><th></th></tr></thead><tbody>${p.lines.map(row).join('')}</tbody></table>` : ''}
      ${off.length || kitOff.length ? `<div class="qeoff"><span class="muted">להוסיף או להחזיר:</span> ${off.map(o => chip(o)).join('')}${kitOff.map(o => chip(o, o.n)).join('')}</div>` : ''}
      <form class="row qeadd" data-pkg="${k}"><input name="n" placeholder="פריט חדש" aria-label="שם פריט חדש" required><input name="q" type="number" min="1" step="1" value="1" aria-label="כמות"><input name="c" class="qecost" type="number" min="0" step="any" placeholder="עלות ליח׳" aria-label="עלות ליחידה"><button class="btn ghost sm">הוספה</button></form>
      ${p ? `<button class="lnk" data-qe="pkgdel" data-id="${k}">להסיר את כל החבילה מההצעה</button>` : ''}</details>`;
  };
  return `<div class="row qehead"><h2>עריכת ההצעה</h2><label class="chk"><input type="checkbox" id="qeCosts"${qeCosts ? ' checked' : ''}> להציג עלויות ורווח</label></div>
    <p class="hint">האזור הזה לא מודפס. מסירים, מוסיפים ומשנים כמויות ומחירים, והמסמך למטה ושלב 5 מתעדכנים. התוכנית והתלת-ממד לא משתנים.</p>
    ${Object.keys(E.PACKAGES).map(k => section(k, byKey[k])).join('')}
    ${qp.off.some(o => ['carpentry', 'soft', 'signs'].includes(o.pkg) && o.mode !== 'custom') ? '<div class="pkw">⚠️ הפריטים שהוסרו מהחדר עדיין מופיעים בתוכנית ובתמונות שבהצעה. כדי שייעלמו גם משם, מוחקים אותם בשלב 2.</div>' : ''}
    ${qp.packages.filter(p => p.extra).map(p => `<div class="qepkg qextra"><input data-xn="${esc(p.key)}" value="${esc(p.name)}" placeholder="שם החבילה, למשל: הדרכת צוות" aria-label="שם החבילה"><textarea data-xd="${esc(p.key)}" rows="2" placeholder="מה כלול, שורה לכל פריט" aria-label="מה כלול">${esc((P.quote.extras.find(x => x.id === p.key) || {}).desc || '')}</textarea>${p.name ? '' : '<div class="pkw">בלי שם החבילה לא תופיע בהצעה, והיא עדיין נספרת בסה״כ</div>'}<div class="row"><label class="qecost">עלות ₪ <input type="number" min="0" data-xc="${esc(p.key)}" value="${p.cost || ''}"></label><label>ללקוח ₪ <input type="number" min="0" data-xp="${esc(p.key)}" value="${p.price || ''}"></label><button class="qex" data-xdel="${esc(p.key)}" title="מחיקת החבילה" aria-label="מחיקת החבילה">✕</button></div></div>`).join('')}
    <div class="row qetot"><button class="btn ghost sm" id="pkAdd">+ חבילה נוספת</button><b>סה״כ ללקוח ${ils(qp.total)}</b><span class="qecost">עלות ${ils(qp.cost)} · רווח ${ils(qp.profit)}</span><button class="btn sm" id="qePrint">🖨 הדפסה / PDF</button></div>`;
}
function bindQuoteEdit(box, redo) {
  const q = quoteState(), edits = () => P.toolsEdits = P.toolsEdits || {}, qty = () => P.quoteQty = P.quoteQty || {}, custom = id => (P.quoteItems || []).find(x => x.id === id);
  const kitTouched = () => { if (P.toolsCost != null) { P.toolsCost = null; toast('העלות הידנית של ערכת הכלים בוטלה, והעלות מחושבת עכשיו לפי הפריטים.'); } };
  const setQty = (m, id, n) => {
    if (m === 'kit') { kitTouched(); edits()[id] = Object.assign({}, edits()[id], { qty: n }); }
    else if (m === 'row') qty()[id] = n;
    else if (m === 'text') { q.text = q.text || {}; q.text[id] = n; }
    else if (custom(id)) { if (n) custom(id).qty = n; else P.quoteItems = P.quoteItems.filter(x => x.id !== id); }
  };
  box.querySelectorAll('details.qepkg').forEach(d => d.ontoggle = () => { if (d.isConnected) qeOpen[d.open ? 'add' : 'delete'](d.dataset.k); });
  box.querySelectorAll('summary input').forEach(i => { i.onclick = e => { e.preventDefault(); i.focus(); }; i.onkeyup = e => { if (e.key === ' ') e.preventDefault(); }; });
  box.querySelectorAll('[data-qe]').forEach(el => {
    const { qe, m, id } = el.dataset;
    if (el.tagName === 'INPUT') el.onchange = () => {
      if (qe === 'qty') { if (el.value !== '') setQty(m, id, Math.max(0, Math.round(+el.value) || 0)); }
      else {
        const v = el.value === '' ? null : Math.max(0, +el.value || 0);
        if (m === 'custom') custom(id).cost = v;
        else { kitTouched(); const e = edits()[id] = Object.assign({}, edits()[id]); if (v == null) delete e.cost; else e.cost = v; if (!Object.keys(e).length) delete edits()[id]; }
      }
      redo();
    };
    else el.onclick = () => {
      if (qe === 'del') setQty(m, id, 0);
      else if (qe === 'back') { if (m === 'row') delete qty()[id]; else if (m === 'text') delete q.text[id]; else if (m === 'custom') custom(id).qty = 1; else setQty(m, id, +el.dataset.n || 1); }
      else if (qe === 'kitreset') { P.toolsEdits = {}; }
      else if (qe === 'pkgdel') {
        const p = E.quotePackages(currentPricing(), P.items, q).packages.find(x => x.key === id);
        p.rows.forEach(r => { if (r.code === 'TLS') P.tools = false; else if (r.custom) custom(r.key).qty = 0; else qty()[r.key] = 0; });
      }
      redo();
    };
  });
  box.querySelectorAll('.qeadd').forEach(f => f.onsubmit = e => {
    e.preventDefault(); const name = f.n.value.trim(); if (!name) return;
    (P.quoteItems = P.quoteItems || []).push({ id: E.uid('q'), pkg: f.dataset.pkg, name, qty: Math.max(1, Math.round(+f.q.value) || 1), cost: f.c.value === '' ? null : Math.max(0, +f.c.value || 0) });
    redo();
  });
  $('tlsTier').onchange = () => { setToolsTier($('tlsTier').value); redo(); };
  $('qeCosts').onchange = () => { qeCosts = $('qeCosts').checked; box.classList.toggle('nocost', !qeCosts); };
  box.classList.toggle('nocost', !qeCosts);
  $('qePrint').onclick = () => $('qPrint').click();
  bindPackages(box, redo);
}
function bindPackages(box, again) {
  const q = P.quote, redo = again || (() => { save(); paintPricing(); }), x = id => q.extras.find(e => e.id === id);
  const calc = k => (E.quotePackages(currentPricing(), P.items, {}).packages.find(p => p.key === k) || {}).calc;
  const on = (attr, fn) => box.querySelectorAll('[data-' + attr + ']').forEach(el => { el[el.tagName === 'BUTTON' ? 'onclick' : 'onchange'] = () => { fn(el.getAttribute('data-' + attr), el.value); redo(); }; });
  const num = v => Math.max(0, +v || 0);
  on('pp', (k, v) => { if (v === '') { delete q.prices[k]; delete q.base[k]; } else { q.prices[k] = num(v); q.base[k] = calc(k); } });
  on('pr', k => { delete q.prices[k]; delete q.base[k]; });
  on('xn', (k, v) => { x(k).name = v.trim(); }); on('xd', (k, v) => { x(k).desc = v; });
  on('xc', (k, v) => { x(k).cost = num(v); }); on('xp', (k, v) => { x(k).price = num(v); });
  on('xdel', k => { q.extras = q.extras.filter(e => e.id !== k); });
  $('pkAdd').onclick = () => { q.extras.push({ id: E.uid('x'), name: '', desc: '', cost: 0, price: 0 }); redo(); };
  if ($('toDoc')) $('toDoc').onclick = () => go('quote');
}
function paintPricing() {
  const box = $('priceCard'); if (!box) return;
  const pr = currentPricing(), qp = E.quotePackages(pr, P.items, quoteState());
  const open = box.querySelector('#costDet') && box.querySelector('#costDet').open;
  box.innerHTML = packagesHtml(qp) + `<details id="costDet"${open ? ' open' : ''}><summary><b>עלויות, מה כלול בחדר ורווח לכל פריט (פנימי)</b></summary>
    <p class="hint">מעוף היא עמותה: לא מזדכה על מע״מ ולא מוסיפה מע״מ ללקוח, לכן העלות היא מה שמשלמים בפועל כולל מע״מ. מחירוני ספקים שניתנו לפני מע״מ מוכפלים ב-1.18: הנגרות לפי הצעת העץ של יאשה מ-15.12 (שולחן נגרים 1,400, מרובע 900, עגול 2,150 כולל 6 כיסאות, כוורת 1,950, פגבורד 1,800, התקנה 1,000 לסט), וגם עגלה 1,500, שילוט CNC והובלה. הכיסאות סביב שולחן עגול כלולים במחירו ולא מתומחרים שוב. חבילת הכלים בשלוש רמות (בסיסית, מורחבת, מלאה עם מדפסת תלת-ממד) מחושבת מהפירוק שלה (מחירי חנות כוללים מע״מ). מדפסת תלת-ממד (שלוש רמות: A1 mini, A1, P2S, כל אחת עם גלילי פילמנט) ומכונת CNC (לפי דולר) הן תוספות בשורה נפרדת. אביזרים מאתר יאשה: מחיר האתר (כולל מע״מ) פחות 35%. מחיר ללקוח: נגרות (יאשה), התקנה וייצור = עלות + רווח הנגרות; רכש (יאשה, כיסאות, עגלה, כלים) = עלות + ${E.PURCHASE_MARKUP_MAX}% לכל היותר; הובלה בעלות. אפשר לדרוס כל עלות ידנית (כולל מע״מ). הטבלה פנימית ולא מודפסת בדוח.</p>
    <div class="row"><div class="f" style="max-width:160px"><label>רווח נגרות % (רכש: ${E.PURCHASE_MARKUP_MAX}%)</label><input id="mk" type="number" min="0" step="1" value="${P.markup}"></div>
      <div class="f" style="max-width:220px"><label>הובלה והתקנה</label><select id="dlv">${[['', 'בלי'], ['ta', 'עד תל אביב · 4,000'], ['bs', 'באר שבע · 6,000'], ['other', 'אזור אחר (סכום ידני)']].map(o => `<option value="${o[0]}"${(P.delivery || '') === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>${P.delivery === 'other' ? `<input id="dlvName" placeholder="אזור" value="${esc(P.deliveryName || '')}" style="margin-top:4px"><input id="dlvCost" type="number" min="0" placeholder="סכום ללא מע״מ" value="${P.deliveryCost != null ? P.deliveryCost : ''}" style="margin-top:4px">` : ''}</div>
      <div class="f" style="max-width:170px"><label>צביעה וציורי קיר</label><label style="font-size:13px;color:var(--ink)"><input type="checkbox" id="pnt"${P.paint !== false ? ' checked' : ''}> צביעה, איורי קיר וקיר השראה</label></div>
      <div class="f" style="max-width:280px"><label>אבזור וכלים</label>${toolsTierSelect()}<select id="prnTier" style="margin-top:4px">${[['', P.tools !== false && P.toolsTier === 'full' ? 'מדפסת: מתקדמת (כלולה במלאה)' : 'בלי מדפסת תלת-ממד']].concat(Object.keys(E.PRINTER_TIERS).map(k => [k, 'מדפסת ' + E.PRINTER_TIERS[k].name + ' · ' + E.PRINTER_TIERS[k].model.split(' (')[0].replace('Bambu Lab ', '') + ' · ' + E.printerCost(k).toLocaleString('he-IL')])).map(o => `<option value="${o[0]}"${(P.printerTier || '') === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select><label style="font-size:13px;color:var(--ink)"><input type="checkbox" id="tlsCnc"${P.toolsCnc === true ? ' checked' : ''}> תוספת: מכונת CNC</label><label style="font-size:13px;color:var(--ink)"><input type="checkbox" id="tlsPress"${E.pressCount(P.items, P.toolsPress) ? ' checked' : ''}${E.pressModels(P.items) ? ' disabled' : ''}> תוספת: מקדחת עמוד בשורה נפרדת (${E.TOOL_ADDONS.PRS.price.toLocaleString('he-IL')}), במקום בתוך הערכה${E.pressModels(P.items) ? ' (מוצבת בחדר)' : ''}</label><label style="font-size:13px;color:var(--ink)"><input type="checkbox" id="ins"${P.install !== false ? ' checked' : ''}> התקנת יאשה (1,000 לסט)</label></div>
      <div class="f" style="max-width:200px"><label>חומר נגרות (ברירת מחדל)</label><select id="mat">${Object.keys(E.MATERIALS).map(k => `<option value="${k}"${P.material === k ? ' selected' : ''}>${E.MATERIALS[k]}</option>`).join('')}</select></div></div>
    <table class="t"><thead><tr><th>קוד</th><th>פריט</th><th>כמות</th><th>עלות בפועל ליח׳ (כולל מע״מ)</th><th>רווח</th><th>מחיר ללקוח ליח׳</th><th>סה״כ עלות</th><th>סה״כ ללקוח</th><th>רווח ₪</th></tr></thead><tbody>
    ${pr.rows.map(r => `<tr><td class="ltr">${esc(r.code)}</td><td>${esc(r.name)}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">↗</a>` : ''}${r.cost == null ? ' <span style="color:#b45309;font-size:12px">⚠️ ללא מחיר: להזין עלות</span>' : ''}</td><td>${r.qty}</td>
      <td>${r.delivery ? ils(r.cost) : r.kit ? `<input id="${r.code === 'SFT' ? 'sftCost' : r.code === 'INS' ? 'insCost' : r.code === 'PNT' ? 'pntCost' : 'tlsCost'}" type="number" min="0" step="100" style="width:110px" value="${r.cost}">` : `<input data-cost="${esc(r.key)}" type="number" min="0" step="1" style="width:110px" value="${r.cost != null ? r.cost : ''}" placeholder="${r.cost == null ? 'חסר מחיר' : ''}">${r.costSrc === 'std' ? ' <span class="muted">מחירון</span>' : ''}${r.costSrc === 'site' ? ' <span class="muted" title="מחיר האתר ' + r.price + ' ₪ באתר, פחות הנחת ספק">אתר</span>' : ''}`}</td>
      <td class="ltr">${r.delivery ? '—' : r.markup + '%'}</td><td class="ltr">${ils(r.unit)}</td><td class="ltr">${ils(r.costTotal)}</td><td class="ltr">${ils(r.total)}</td><td class="ltr">${r.total != null && r.costTotal != null ? ils(r.total - r.costTotal) : '—'}</td></tr>`).join('')}
    </tbody><tfoot>
      <tr><td></td><td colspan="5"><b>סה״כ</b>${pr.vatExempt ? ' <span class="muted">(עמותה, ללא תוספת מע״מ ללקוח)</span>' : ' <span class="muted">(ללא מע״מ)</span>'}</td><td class="ltr"><b>${ils(pr.cost)}</b></td><td class="ltr"><b>${ils(pr.subtotal)}</b></td><td class="ltr"><b>${ils(pr.profit)}</b></td></tr>
      ${pr.vatExempt ? '' : `<tr><td></td><td colspan="6">מע״מ ${Math.round(pr.vat * 100)}%</td><td class="ltr">${ils(pr.vatAmount)}</td><td></td></tr><tr><td></td><td colspan="6"><b>סה״כ כולל מע״מ</b></td><td class="ltr"><b>${ils(pr.total)}</b></td><td></td></tr>`}
    </tfoot></table>
    ${(() => { const t = pr.rows.find(r => r.code === 'TLS'); if (!t || !t.breakdown) return ''; const sum = t.breakdown.reduce((a, b) => a + b.total, 0);
      return `<details style="margin-top:10px"><summary><b>פירוק חבילת הכלים</b> · ${t.breakdown.length} פריטים · ${ils(sum)} עלות בפועל${P.toolsCost != null ? ' <span style="color:#b45309">(בהצעה מוזנת עלות ידנית ' + ils(P.toolsCost) + ')</span>' : ''}</summary>
      <table class="t"><thead><tr><th>קבוצה</th><th>פריט</th><th>כמות</th><th>עלות ליח׳</th><th>סה״כ</th><th>מקור</th></tr></thead><tbody>
      ${t.breakdown.map(b => `<tr><td>${esc(b.group)}</td><td>${esc(b.name)}</td><td>${b.qty}</td><td class="ltr">${ils(b.unit)}</td><td class="ltr">${ils(b.total)}</td><td class="muted">${b.est ? '<b>הערכה</b> · ' : ''}${esc(b.src)}</td></tr>`).join('')}
      </tbody></table></details>`; })()}
    <h3 style="margin-top:14px">סיכום עלות ורווח</h3>
    <table class="t" style="max-width:640px"><thead><tr><th>קבוצה</th><th>עלות</th><th>ללקוח</th><th>רווח</th><th>% מההצעה</th><th>% מעל עלות</th></tr></thead><tbody>
    ${(() => {
      const G = [['נגרות וייצור', r => !r.purchased && !r.delivery], ['רכש (ספקים, כיסאות, כלים)', r => r.purchased], ['הובלה והתקנה', r => r.delivery]].map(([n, f]) => {
        const rs = pr.rows.filter(f), c = rs.reduce((a, r) => a + (r.costTotal || 0), 0), t = rs.reduce((a, r) => a + (r.total || 0), 0);
        return { n, c, t, p: t - c };
      }).filter(g => g.t || g.c);
      G.push({ n: 'סה״כ', c: pr.cost, t: pr.subtotal, p: pr.profit, b: 1 });
      return G.map(g => `<tr${g.b ? ' style="font-weight:700"' : ''}><td>${g.n}</td><td class="ltr">${ils(g.c)}</td><td class="ltr">${ils(g.t)}</td><td class="ltr">${ils(g.p)}</td><td class="ltr">${g.t ? Math.round(g.p / g.t * 100) + '%' : '—'}</td><td class="ltr">${g.c ? Math.round(g.p / g.c * 100) + '%' : '—'}</td></tr>`).join('');
    })()}
    </tbody></table>
    ${pr.missing ? `<p class="hint" style="color:#b45309">⚠️ ל-${pr.missing} פריטים אין עדיין מחיר. הזינו עלות, או השלימו אותה במסך ההצעה.</p>` : ''}
</details>`;
  bindPackages(box);
  $('tlsTier').onchange = () => { setToolsTier($('tlsTier').value); save(); paintPricing(); };
  $('prnTier').onchange = () => { P.printerTier = $('prnTier').value || null; delete P.costs.PRN; save(); paintPricing(); };
  $('tlsPress').onchange = () => { P.toolsPress = $('tlsPress').checked; if (P.quoteQty) delete P.quoteQty.PRS; save(); paintPricing(); };
  $('tlsCnc').onchange = () => { P.toolsCnc = $('tlsCnc').checked; save(); paintPricing(); };
  if ($('sftCost')) $('sftCost').onchange = () => { P.softCornerCost = $('sftCost').value === '' ? null : +$('sftCost').value; save(); paintPricing(); };
  $('ins').onchange = () => { P.install = $('ins').checked; save(); paintPricing(); };
  if ($('insCost')) $('insCost').onchange = () => { P.installCost = $('insCost').value === '' ? null : +$('insCost').value; save(); paintPricing(); };
  $('pnt').onchange = () => { P.paint = $('pnt').checked; save(); paintPricing(); };
  if ($('pntCost')) $('pntCost').onchange = () => { P.paintCost = $('pntCost').value === '' ? null : +$('pntCost').value; save(); paintPricing(); };
  if ($('tlsCost')) $('tlsCost').onchange = () => { P.toolsCost = $('tlsCost').value === '' ? null : +$('tlsCost').value; save(); paintPricing(); };
  $('dlv').onchange = () => { P.delivery = $('dlv').value; save(); paintPricing(); };
  if ($('dlvCost')) { $('dlvCost').onchange = () => { P.deliveryCost = $('dlvCost').value === '' ? null : +$('dlvCost').value; save(); paintPricing(); }; $('dlvName').onchange = () => { P.deliveryName = $('dlvName').value; save(); paintPricing(); }; }
  $('mat').onchange = () => { P.material = $('mat').value; save(); paintPricing(); };
  $('mk').onchange = () => { P.markup = Math.max(0, +$('mk').value || 0); save(); paintPricing(); };
  box.querySelectorAll('[data-cost]').forEach(inp => inp.onchange = () => {
    const k = inp.getAttribute('data-cost'), c = (P.quoteItems || []).find(x => x.id === k); if (c) c.cost = inp.value === '' ? null : +inp.value; else if (inp.value === '') delete P.costs[k]; else P.costs[k] = +inp.value; save(); paintPricing();
  });
  $('toQuote').onclick = () => {
    // למסך ההצעות עוברות אותן חבילות ואותם מחירים, בנוסח של הלקוח (ה-PDF שם נשלח ללקוח, לכן בלי שמות ספקים והערות עלות)
    const q = quoteState(), items = qp.packages.filter(p => p.name).map(p => ({ code: 'MK-' + p.key, name: p.name, desc: p.lines.length ? 'כולל: ' + p.lines.map(l => (l.qty > 1 ? l.qty + ' ' : '') + l.name).join(', ') : '',
      qty: 1, price: p.price, unit: 'חבילה', makers: true, cost: p.cost, costCurrency: 'ILS', fx: 1, markupPct: p.cost ? Math.round((p.price / p.cost - 1) * 1e6) / 1e4 : 0 }));
    localStorage.setItem('maofmk_quoteDraft', JSON.stringify({ items, customer: q.to || '', org: q.school || '', subject: 'הצעת מחיר: מרחב מייקרים' + (q.school ? ' · ' + q.school : ''), note: 'תכנון לפי תקן מעוף לחינוך. חדר ' + r2(P.room.L) + '×' + r2(P.room.W) + ' מ׳.', at: Date.now() }));
    location.href = '../?makersQuote=1';
  };
}

/* ---------- שלב 3: תלת-ממד ---------- */
/* מה יש בכל צד של החלל: קיר, פתוח או מחיצה נמוכה. הצדדים נקראים כמו שרואים אותם בתמונה הראשונה (אייל 2.1.2027: "כל הצד הימני פתוח") */
const sideKind = w => E.isOpen(P.room, w) ? ((P.room.openings || []).some(o => o.wall === w && o.type === 'low') ? 'low' : 'open') : (P.room.openings || []).some(o => o.wall === w && E.isPass(o)) ? 'pass' : 'wall';
function sideNames() {
  const ph = P.photos.find(p => p.cam), ring = ['N', 'E', 'S', 'W']; if (!ph) return ring.map(w => [w, E.WALL_NAMES[w]]);
  const k = ((Math.round(ph.cam.yaw / 90) % 4) + 4) % 4; return [['מימין בתמונה', 1], ['משמאל בתמונה', 3], ['ממול', 0], ['מאחורי המצלם', 2]].map(([n, d]) => [ring[(k + d) % 4], n]);
}
const sidesHtml = () => !(E.isCorner(P.room) || (P.prefs || {}).basic) ? '' : `<div class="card" id="sidesCard"><h3>מה יש בכל צד?</h3><div class="f3">${sideNames().map(([w, n]) => `<div class="f"><label for="sd${w}">${esc(n)}</label><select id="sd${w}" data-sd="${w}">${[['wall', 'קיר'], ['pass', 'קיר עם מעבר'], ['open', 'פתוח'], ['low', 'חצי קיר']].map(([v, t]) => `<option value="${v}"${sideKind(w) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`).join('')}</div>${entryHtml()}${halfHtml()}${passSizeHtml()}<p class="hint">שינוי כאן מסדר את החדר מחדש. ↶ בשלב 2 מחזיר.</p></div>`;
/* הגודל של חצי הקיר: אומדן מהתמונה, ואפשר לתקן כאן */
const passSizeHtml = () => (P.room.openings || []).filter(E.isPass).map(o => `<div class="f3" style="margin-top:8px"><div class="f"><label for="pw${o.id}">רוחב המעבר (מ׳)</label><input id="pw${o.id}" type="number" step="0.05" min="0.6" max="3" value="${o.width}" data-pass="${o.id}" data-k="width"></div><div class="f"><label for="po${o.id}">מרחק מהפינה (מ׳)</label><input id="po${o.id}" type="number" step="0.05" min="0" max="${E.wallLen(P.room, o.wall)}" value="${o.offset}" data-pass="${o.id}" data-k="offset"></div></div>${o.est ? '<p class="hint">המעבר הזה הוא קטע שלא רואים בו קיר באף תמונה. הרוחב והמקום הם אומדן.</p>' : ''}`).join('');
function setPass(id, k, v) { const o = P.room.openings.find(x => x.id === id), len = o && E.wallLen(P.room, o.wall); if (!o || !(v >= 0)) return;
  pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room));
  if (k === 'width') { o.width = r2(Math.min(len, Math.max(0.6, v))); o.offset = Math.min(o.offset, r2(len - o.width)); } else o.offset = r2(Math.min(len - o.width, v));
  delete o.est; o.byHand = true; P.wallsSet = true; relayoutToRoom(P); P.lastDesign = null; P.prompt = null; themeShots = {}; save(); }
const halves = () => (P.room.openings || []).filter(o => o.type === 'low' && E.isOpen(P.room, o.wall));
const halfHtml = () => halves().map(o => `<div class="f3" style="margin-top:8px"><div class="f"><label for="hh${o.id}">גובה חצי הקיר (מ׳)</label><input id="hh${o.id}" type="number" step="0.05" min="0.5" max="2" value="${o.sill}" data-half="${o.id}" data-k="sill"></div><div class="f"><label for="hl${o.id}">אורך (מ׳)</label><input id="hl${o.id}" type="number" step="0.05" min="0.3" max="${E.wallLen(P.room, o.wall)}" value="${o.width}" data-half="${o.id}" data-k="width"></div></div>${o.est === 'len' ? '<p class="hint">הגובה לפי הסימון בתמונה. האורך הוא אומדן, כי הקצה לא סומן. כדאי למדוד אותו ולתקן כאן.</p>' : o.est ? '<p class="hint">הגודל הוא אומדן. בוחרים את התמונה וגוררים את הנקודות של חצי הקיר למקומן, או מתקנים כאן.</p>' : ''}`).join('') + (noWayIn(P.room) ? '<div class="fitbox"><b>אין פתח לנישה.</b> החלל סגור מכל הצדדים. מקצרים את חצי הקיר, או בוחרים "פתוח" באחד הצדדים.</div>' : '');
// הקצה של חצי הקיר שצמוד לקיר שמולו צילמו: משם הוא מתחיל, ולשם הוא נשאר צמוד כשמשנים אורך
function halfAtEnd(w, p) { const ph = (p || P).photos.find(p => p.cam), q = ph ? ['N', 'E', 'S', 'W'][((Math.round(ph.cam.yaw / 90) % 4) + 4) % 4] : 'N'; return q === 'N' || q === 'E'; }
function setHalf(id, k, v) {
  const o = P.room.openings.find(x => x.id === id), len = o && E.wallLen(P.room, o.wall); if (!o || !(v > 0)) return false;
  pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room));
  if (k === 'sill') { o.sill = r2(Math.min(2, Math.max(0.5, v))); o.height = r2((P.room.H || 2.8) - o.sill); }
  else { const was = o.offset + o.width, n = r2(Math.min(len, Math.max(0.3, v))); o.offset = was > len - 0.02 ? r2(len - n) : Math.min(o.offset, r2(len - n)); o.width = n; }
  delete o.est; o.byHand = true; P.wallsSet = true; relayoutToRoom(P); P.lastDesign = null; P.prompt = null; themeShots = {}; save(); return true;
}
function setSide(w, v) {
  const open = (P.room.open || []).filter(x => x !== w).concat(v === 'wall' || v === 'pass' ? [] : [w]); if (open.length > 3) { toast('חייב להישאר לפחות קיר אחד'); return false; }
  pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room));
  ['openings', 'shut'].forEach(k => { if (P.room[k]) P.room[k] = P.room[k].filter(o => o.wall !== w || !E.isBorder(o) && !E.isPass(o)); });
  if (v === 'pass') { const len = E.wallLen(P.room, w), g = Math.min(1, r2(len * 0.5)), end = halfAtEnd(w); P.room.openings.push({ id: E.uid('o'), wall: w, type: 'door', pass: true, seen: true, byHand: true, offset: w === 'N' || w === 'S' ? r2((len - g) / 2) : end ? 0.5 : r2(len - g - 0.5), width: g, sill: 0, height: P.room.H || 2.8, depth: 0, label: 'מעבר פתוח' }); } // קרוב לצד של המצלם: משם נכנסים
  E.setOpen(P.room, open); P.wallsSet = true;
  if (v === 'low' && !toHalfWall(P)) estHalf(P, w);
  relayoutToRoom(P); P.lastDesign = null; P.prompt = null; themeShots = {}; save(); return true;
}
function bindSides() { document.querySelectorAll('[data-sd]').forEach(s => s.onchange = () => { const w = s.dataset.sd; if (setSide(w, s.value)) toast(s.value === 'wall' ? 'הצד סומן כקיר, והחדר סודר מחדש' : s.value === 'pass' ? 'נוסף מעבר פתוח בקיר, והחדר סודר מחדש. את הרוחב והמקום מתקנים למטה' : s.value === 'low' ? 'נוסף חצי קיר, והחדר סודר מחדש' : 'הצד פתוח עכשיו, והחדר סודר מחדש', 5000); view3d(); }); document.querySelectorAll('[data-half]').forEach(i => i.onchange = () => { setHalf(i.dataset.half, i.dataset.k, +i.value); view3d(); }); document.querySelectorAll('[data-pass]').forEach(i => i.onchange = () => { setPass(i.dataset.pass, i.dataset.k, +i.value); view3d(); }); }
/* תווית על כל צד פתוח במבט החופשי, כדי שלא ייראה כמו קיר חסר */
function sideLabels(sc) {
  if (sc.mode !== 'orbit') return []; const R = P.room;
  const gaps = (R.open || []).filter(w => halves().some(x => x.wall === w)).map(w => { const g = E.openGaps(R, w).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; if (!g || g[1] - g[0] < 0.5) return null; const t = (g[0] + g[1]) / 2, q = sc.project(...({ N: [t, R.W], S: [t, 0], E: [R.L, t], W: [0, t] }[w]), 0.1); return q.front && q.u > 0.02 && q.u < 0.98 && q.v > 0.05 && q.v < 0.98 ? { text: 'הפתח של הנישה', key: 'open', u: Math.min(0.9, Math.max(0.1, q.u)), v: q.v } : null; });
  // הקיר שהוסר מהמבט כדי לראות פנימה נראה כמו עוד פתח, ולכן כתוב שהוא קיר
  E.WALLS.filter(w => E.isCorner(R) && !E.isOpen(R, w) && sc.behind(w)).slice(0, 1).forEach(w => { const t = E.wallLen(R, w) / 2, q = sc.project(...({ N: [t, R.W], S: [t, 0], E: [R.L, t], W: [0, t] }[w]), 0.05); if (q.front && q.u > 0.02 && q.u < 0.98 && q.v > 0.05 && q.v < 0.98) gaps.push({ text: 'כאן יש קיר, הוא שקוף כדי לראות פנימה', key: 'open', u: Math.min(0.8, Math.max(0.2, q.u)), v: q.v }); });
  return gaps.concat((R.open || []).map(w => { const o = halves().find(x => x.wall === w), t = o ? o.offset + o.width / 2 : E.wallLen(R, w) / 2, q = sc.project(...({ N: [t, R.W], S: [t, 0], E: [R.L, t], W: [0, t] }[w]), o ? o.sill : 0.1); return q.front && q.u > 0.02 && q.u < 0.98 && q.v > 0.05 && q.v < 0.98 ? { text: o ? `חצי קיר, גובה ${o.sill} מ׳` : 'צד פתוח', key: 'open', u: Math.min(0.9, Math.max(0.1, q.u)), v: q.v } : null; })).filter(Boolean);
}
function view3d() {
  const cam = (photoSel && (P.photos.find(p => p.id === photoSel) || {}).cam) || { x: r2(P.room.L / 2), y: 0.4, h: 1.5, yaw: 0, pitch: -8, fov: 60 };
  $('main').innerHTML = `<div class="grid">
    <div>
      ${nicheHtml()}${powerHtml()}${sidesHtml()}<div id="palCard">${paletteCardHtml()}</div>
      <details class="card more"><summary>הוספת פריטים בגרירה</summary>
        <p class="hint">גוררים פריט לתוך החדר בתלת-ממד. פריטי קיר ושלטים נצמדים לקיר שעליו משחררים. בתוך החדר: לחיצה בוחרת, גרירה מזיזה, R מסובב, Delete מוחק.</p>
        <div class="row" style="gap:6px"><input id="gq" placeholder="חיפוש פריט…" style="flex:1"><select id="gcat" style="width:auto">${GAL_CATS.map((c, i) => `<option value="${i}"${i === galCat ? ' selected' : ''}>${c[0]}</option>`).join('')}</select></div>
        <div class="gal" id="gal"></div>
        <div id="sel3" class="hint" style="margin-top:8px"></div>
        <ul class="issues" id="issues3" style="margin-top:6px"></ul>
      </details>
      <details class="card more"${photoSel ? ' open' : ''}><summary>התאמה לזווית של תמונה מהחדר</summary>
        <p class="hint">בחרו תמונה, וגררו כמה נקודות למקום שלהן בתמונה: פינת חלון, פינת רצפה, הקו שבו הקיר פוגש את הרצפה. הקוד מוצא מהן את המצלמה ומתקן את מידות החדר, כדי שההדמיה תשב בדיוק על התמונה.</p>
        ${photosHtml(true)}
        <div class="row"><button class="btn ghost sm" id="orbit">🌐 מבט חופשי</button><button class="btn ghost sm" id="upl">+ תמונה</button></div>
      ${photoSel ? '<div id="matchCard"></div>' : ''}
      <details id="camCard"><summary class="hint" style="cursor:pointer">כוונון ידני של המצלמה</summary>
        ${[['x', 'מיקום X', 0, P.room.L, 0.05], ['y', 'מיקום Y', 0, P.room.W, 0.05], ['h', 'גובה עין', 0.5, 2.6, 0.05], ['yaw', 'כיוון מבט°', -180, 180, 1], ['pitch', 'הטיה°', -40, 30, 1], ['fov', 'זווית עדשה°', 30, 100, 1]].map(s => `<div class="sl"><span>${s[1]}</span><input type="range" id="c_${s[0]}" min="${s[2]}" max="${s[3]}" step="${s[4]}" value="${cam[s[0]]}"><span id="v_${s[0]}">${cam[s[0]]}</span></div>`).join('')}
        <div class="sl"><span>שקיפות תמונה</span><input type="range" id="opac" min="0" max="1" step="0.05" value="0.7"><span></span></div>
        <div class="row"><button class="btn" id="saveCam" ${photoSel ? '' : 'disabled'}>💾 שמירת המצלמה לתמונה</button></div>
      </details></details>
    </div>
    <div><div class="row" style="margin-bottom:8px"><button class="btn" id="r3d">✨ הדמיה מהזווית הזו</button><button class="btn ghost" id="real3d" title="תאורה אמיתית על הסידור המדויק, במחשב שלך, בלי קרדיטים">☀️ תמונה ריאליסטית</button><label class="hint"><input type="checkbox" id="lblOn"${showLabels() ? ' checked' : ''}> 🏷 תוויות הסבר</label><span class="hint">שולח את התלת-ממד כפי שהוא מוצג עכשיו${photoSel ? ' יחד עם התמונה הנבחרת' : ''} ל-Higgsfield. הגדלים והמיקומים נשמרים.</span></div>
    <div class="row views" role="group" aria-label="מבט"><button class="btn ghost sm" data-view="0">קיר הכוח</button>${secondWall() ? `<button class="btn ghost sm" data-view="1">${E.isCorner(P.room) ? 'הקיר השני' : 'קיר ההשראה'}</button>` : ''}<button class="btn ghost sm" data-view="top">${P.photos.some(p => p.cam) ? 'מכיוון התמונה' : 'מבט מלמעלה'}</button></div>
    <div id="three">${photoSel ? `<img class="overlay" id="ov" src="${(P.photos.find(p => p.id === photoSel) || {}).data}" style="opacity:.7">` : ''}</div>
    <p class="hint">כל הגדלים בסצנה במטרים אמיתיים מהקטלוג. הצבעים לפי המראה שנבחר לחדר.</p></div></div>`;
  bindNiche(view3d);
  const host = $('three');
  scene3 = createScene(host);
  const ph = P.photos.find(p => p.id === photoSel);
  if (ph) {
    const img = new Image(); img.onload = () => { host.style.aspectRatio = img.width + '/' + img.height; scene3.resize(); }; img.src = ph.data;
  }
  scene3.update(P.room, P.items, P.centralWall, P.look);
  const lblHost = document.createElement('div'); lblHost.className = 'lbls'; host.appendChild(lblHost);
  // מסתובבים לצד הפתוח ומסתכלים ממנו פנימה: "ימין" על המסך הוא כבר לא הימין של התמונה, ולכן אומרים איפה עומדים
  const fromHost = document.createElement('div'); fromHost.className = 'from3d'; host.appendChild(fromHost); let fromW = null;
  const paintFrom = () => { const w = (P.room.open || []).find(o => scene3.behind(o)) || null; if (w === fromW) return; fromW = w; fromHost.innerHTML = w ? `<span>מבט מהצד הפתוח (${esc((sideNames().find(n => n[0] === w) || [])[1] || '')}) פנימה</span><button class="btn ghost sm">חזרה לכיוון התמונה</button>` : ''; if (w) fromHost.querySelector('button').onclick = () => scene3.setOrbit(orbitYaw); };
  const paintL = () => { paintFrom(); lblHost.innerHTML = showLabels() ? labelsHtml(labelsFor(scene3, P.items.filter(i => !scene3.hidden(i.id))).concat(sideLabels(scene3))) : ''; };
  scene3.setOnFrame(paintL);
  $('lblOn').onchange = () => { P.showLabels = $('lblOn').checked; save(); scene3.setOnFrame(paintL); };
  let match = null;
  const readCam = () => { const c = {}; ['x', 'y', 'h', 'yaw', 'pitch', 'fov'].forEach(k => { c[k] = +$('c_' + k).value; $('v_' + k).textContent = c[k]; }); return c; };
  const front = P.photos.find(p => p.cam), orbitYaw = front ? front.cam.yaw : null;
  if (photoSel) scene3.setCamera(cam); else scene3.setOrbit(orbitYaw);
  bindSides(); bindGaps(view3d); bindPower(view3d);
  ['x', 'y', 'h', 'yaw', 'pitch', 'fov'].forEach(k => $('c_' + k).oninput = () => { const c = readCam(); scene3.setCamera(c); if (match) match.set(c); });
  $('opac').oninput = () => { if ($('ov')) $('ov').style.opacity = $('opac').value; };
  $('orbit').onclick = () => { photoSel = null; view3d(); };
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { if ($('ov')) $('ov').style.opacity = 0; if (match) match.hide(); if (b.dataset.view === 'top') scene3.setOrbit(orbitYaw); else scene3.setCamera(viewCams()[+b.dataset.view]); });
  $('upl').onclick = () => $('fileIn').click();
  $('r3d').onclick = async () => {
    // הדמיה תמיד מגובה עין: מהתמונה הנבחרת, ואם מסתכלים מבחוץ, מהתמונה המכוילת הראשונה (או מהכניסה)
    let ph = P.photos.find(p => p.id === photoSel);
    if (scene3.mode !== 'photo') { ph = P.photos.find(p => p.cam); scene3.setCamera(ph ? ph.cam : defaultCam()); await new Promise(r => setTimeout(r, 300)); toast(ph ? 'ההדמיה נוצרת מהזווית של תמונה מכוילת, לא מהמבט מבחוץ' : 'ההדמיה נוצרת מגובה עין מהכניסה, לא מהמבט מבחוץ', 5000); }
    if (!await askMatch([ph])) return;
    await scene3.ready();
    const cap = capture(scene3);
    go('render');
    await renderShot(cap, ph || null);
  };
  $('real3d').onclick = () => realistic3d(host);
  $('saveCam').onclick = () => { const p = P.photos.find(x => x.id === photoSel); if (p) { p.cam = readCam(); p.matched = true; delete p.marks; save(); toast('המצלמה נשמרה לתמונה'); } };
  if (ph) match = matchPhoto(host, ph);
  bindPhotos(id => { photoSel = id; view3d(); });
  bind3dEditing(host);
  const repaint = () => { scene3.update(P.room, P.items, P.centralWall, P.look); $('palCard').innerHTML = paletteCardHtml(); bindPalette(repaint); };
  bindPalette(repaint);
}

/* ---------- התאמת המצלמה לתמונה לפי נקודות (אייל 30.12: "עומק לא פרופורציונלי לקיר") ----------
   קווי החדר מצוירים על התמונה. גוררים נקודה למקומה, והמצלמה והמידות שלא נמדדו מתעדכנות מיד (camfit.js) */
function matchPhoto(host, ph) {
  let last = null, marks = JSON.parse(JSON.stringify(ph.marks || {})), room = JSON.parse(JSON.stringify(P.room)), cam = Object.assign({}, ph.cam || defaultCam()), errs = 0, drag = null, raf = 0;
  let tiles = ph.tiles ? Object.assign({}, ph.tiles) : null, tile = tileOf(), grid = null, refs = [];
  const lay = document.createElement('div'); lay.className = 'match'; host.appendChild(lay);
  const asp = () => host.clientWidth / host.clientHeight, ms = P.measured || {}, soft = { L: ms.L, W: ms.W, window: ms.window, door: ms.door }; let on = {}, conflict = [], sol = null, freed = 0, loose = false;
  const others = P.photos.filter(p => p !== ph && p.cam && p.marks && p.matched);
  let otherCams = others.map(p => p.cam);
  const gridOn = () => !!tiles && CF.GRID.every(k => marks[k]), GRID0 = { 'g:00': [0.36, 0.95], 'g:10': [0.64, 0.95], 'g:11': [0.58, 0.76], 'g:01': [0.42, 0.76] }, GRIDN = { 'g:00': 'פינה קרובה, שמאל', 'g:10': 'פינה קרובה, ימין', 'g:11': 'פינה רחוקה, ימין', 'g:01': 'פינה רחוקה, שמאל' };
  /* הנקודה שגוררים קובעת: הקו שלה הולך איתה, וכל שאר הנקודות נשארות על הקווים שלהן. בשחרור, סימון ישן שסותר אותה חוזר להיות נקודה לא מסומנת (אייל 2.1.2027: "הנקודות זזות לא בהתאמה") */
  const fitNow = () => { if (!Object.keys(marks).length) return;
    const k = tile / tileOf(), sc = c => CF.scaleCam(c, k), base = Object.assign(CF.scaleRoom(P.room, k, ms), { tile }), views = [{ cam: sc(ph.cam || defaultCam()), aspect: asp(), marks, tiles }].concat(others.map(p => ({ cam: sc(p.cam), aspect: p.aspect || 4 / 3, marks: p.marks, tiles: p.tiles })));
    const go = o => CF.fit(base, views, Object.assign({ soft, loose, last, start: sol, quick: !!drag }, o)), worst = q => Math.max(0, ...Object.values(q.on[0]).map(x => x.off)), told = Object.keys(soft).some(q => soft[q]);
    let f; if (drag) f = go(); else { // קודם מנסים עם המידות שנמדדו בדיוק, אחר כך כשהן זזות, ורק אם גם זה לא מסתדר משחררים סימון ישן
      loose = false; f = told ? CF.fit(base, views, { fixed: soft, last, start: sol }) : go({ start: null }); f.conflict = [];
      if (told && worst(f) > 0.006) { loose = true; f = go({ start: null }); }
      if (last) for (let n = 0; n < 12 && worst(f) > 0.012; n++) { const w = Object.keys(f.on[0]).filter(id => id !== last).sort((a, b) => f.on[0][b].off - f.on[0][a].off)[0]; if (!w) break; delete marks[w]; freed++; f = go({ start: null }); } }
    on = f.on[0]; conflict = f.conflict || []; sol = { room: f.room, cams: f.cams };
    grid = f.grids[0]; refs = [];
    if (gridOn()) { const free = ms.L || ms.W ? CF.fit(base, views, { soft: { window: ms.window, door: ms.door } }) : f; refs = CF.references(free.room, free.cams, views.map(v => v.marks)); // מידה מהסרט היא ההצלבה הטובה ביותר
      [['L', 'הרוחב שמדדתם'], ['W', 'העומק שמדדתם']].forEach(([d, n]) => { if (ms[d]) refs.unshift({ key: d, name: n, val: free.room[d], lo: P.room[d] * 0.97, hi: P.room[d] * 1.03 }); }); } room = f.room; cam = f.cams[0]; otherCams = f.cams.slice(1); errs = f.strain > 2.5 ? 1 : f.err[0]; scene3.setCamera(cam); };
  const yawOf = { N: 0, E: 90, S: 180, W: -90 }, facing = (w, lim) => Math.abs(((cam.yaw - yawOf[w] + 540) % 360) - 180) < (lim || 75);
  const hasLow = w => (room.openings || []).some(o => o.wall === w && o.type === 'low'); // חצי קיר בצד: הנקודות שלו מופיעות בשולי התמונה גם כשהמצלמה עוד רק ניחוש
  const line = (a, b) => { // קטע בחדר, חתוך למה שלפני המצלמה
    const n = 24, pts = []; for (let i = 0; i <= n; i++) { const t = i / n, q = CF.project(cam, asp(), a.map((v, k) => v + (b[k] - v) * t)); if (q) pts.push((q.u * 100).toFixed(2) + ',' + (q.v * 100).toFixed(2)); } return pts.length > 1 ? `<polyline points="${pts.join(' ')}"/>` : ''; };
  function paint() {
    const H = room.H || 2.8, wp = (w, t, z) => w === 'N' ? [t, room.W, z] : w === 'S' ? [t, 0, z] : w === 'E' ? [room.L, t, z] : [0, t, z];
    let g = '';
    (room.openings || []).filter(o => E.isOpen(room, o.wall) && E.isBorder(o)).forEach(o => { const a = o.offset, b = a + o.width, y = o.type === 'low' ? o.sill : H; g += line(wp(o.wall, a, 0), wp(o.wall, b, 0)) + line(wp(o.wall, a, y), wp(o.wall, b, y)) + line(wp(o.wall, a, 0), wp(o.wall, a, y)) + line(wp(o.wall, b, 0), wp(o.wall, b, y)); });
    E.WALLS.filter(w => !E.isOpen(room, w)).forEach(w => { const len = E.wallLen(room, w), low = (room.openings || []).find(o => o.wall === w && o.type === 'low'), top = low ? low.sill : H; g += line(wp(w, 0, 0), wp(w, len, 0)) + line(wp(w, 0, top), wp(w, len, top)) + line(wp(w, 0, 0), wp(w, 0, top)) + line(wp(w, len, 0), wp(w, len, top)); });
    (room.openings || []).filter(o => o.type !== 'low' && !E.isOpen(room, o.wall)).forEach(o => { const a = o.offset, b = a + o.width, z = o.sill || 0, y = z + o.height; g += line(wp(o.wall, a, z), wp(o.wall, b, z)) + line(wp(o.wall, a, y), wp(o.wall, b, y)) + line(wp(o.wall, a, z), wp(o.wall, a, y)) + line(wp(o.wall, b, z), wp(o.wall, b, y)); });
    if (tiles) { const at = k => { const m = marks[k] || { u: GRID0[k][0], v: GRID0[k][1] }; return (m.u * 100).toFixed(2) + ',' + (m.v * 100).toFixed(2); }; // רשת המרצפות: אחרי 4 הפינות מציירים את כל המישקים, וככה רואים אם הספירה נכונה
      let t = ''; if (gridOn() && grid) { for (let i = 0; i <= tiles.nx; i++) t += line(CF.gridPoint(grid, tile, i, 0), CF.gridPoint(grid, tile, i, tiles.ny)); for (let j = 0; j <= tiles.ny; j++) t += line(CF.gridPoint(grid, tile, 0, j), CF.gridPoint(grid, tile, tiles.nx, j)); }
      g += `<g class="tg">${t || `<polyline points="${CF.GRID.concat(CF.GRID[0]).map(at).join(' ')}"/>`}</g>`; }
    let edge = 0; const cl = v => Math.min(0.985, Math.max(0.015, v));
    const dots = CF.handles(room).map(h => {
      const m = marks[h.id]; let q = m && h.id !== drag && on[h.id] ? on[h.id] : m;
      if (m && q !== m && (q.u < 0 || q.u > 1 || q.v < 0 || q.v > 1)) q = { u: cl(q.u), v: cl(q.v) };
      if (!q) { q = CF.project(cam, asp(), h.at(room, h.len ? h.len(room) * h.t0 : 0)); const out = !q || q.u < 0 || q.u > 1 || q.v < 0 || q.v > 1; if (out) { if (h.half || !facing(h.wall, h.kind !== 'line' ? 75 : hasLow(h.wall) ? 140 : 100)) return ''; /* קיר צד רואים בקצה התמונה גם כשהמצלמה ישרה */ q = q ? { u: cl(q.u), v: cl(q.v) } : { u: 0.03 + 0.05 * edge++, v: 0.97 }; } }
      return `<button type="button" class="mk${m ? ' on' : ''}${h.kind === 'line' ? ' ln' : ''}${q.u > 0.86 ? ' er' : q.u < 0.14 ? ' el' : ''}" data-mk="${h.id}" style="left:${(q.u * 100).toFixed(2)}%;top:${(q.v * 100).toFixed(2)}%" aria-label="${esc(h.name)}"><span>${esc(h.name)}</span></button>`;
    }).join('');
    const tdots = tiles ? CF.GRID.map(k => { const m = marks[k] || { u: GRID0[k][0], v: GRID0[k][1] }; return `<button type="button" class="mk tl${marks[k] ? ' on' : ''}" data-mk="${k}" style="left:${(m.u * 100).toFixed(2)}%;top:${(m.v * 100).toFixed(2)}%" aria-label="${GRIDN[k]}"><span>${GRIDN[k]}</span></button>`; }).join('') : '';
    lay.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${g}</svg>${dots}${tdots}`;
    status();
  }
  // מידה נמדדת מתמונה רק אם באותה תמונה סומנו שני הקירות שביניהם
  const seenBoth = k => [marks].concat(others.map(p => p.marks)).some(m => (k === 'L' ? ['E', 'W'] : ['N', 'S']).every(w => Object.keys(m).some(id => { const [t, q] = id.split(':'); return 'cvf'.includes(t) ? q.includes(w) : (P.room.openings || []).some(o => o.id === q && o.wall === w); })));
  const dims = () => { const d = []; [['L', 'רוחב'], ['W', 'עומק']].forEach(([k, n]) => { if (Math.abs(room[k] - P.room[k]) > 0.02) d.push(`${n} ${r2(P.room[k])} ← <b>${r2(room[k])}</b> מ׳${seenBoth(k) ? '' : ' (משוער: אין תמונה אחת שרואים בה את שני הקצוות, כדאי למדוד בסרט)'}`); }); return d; };
  const lows = () => E.WALLS.filter(w => facing(w, E.isOpen(P.room, w) ? 140 : 100) && !(P.room.openings || []).some(o => o.wall === w && (o.type === 'low' || o.type === 'window' || o.type === 'door'))).map(w => { const d = ((yawOf[w] - cam.yaw + 540) % 360) - 180; return [w, d > 30 ? 'מימין' : d < -30 ? 'משמאל' : 'ממול']; });
  function status() {
    if (drag && innerWidth < 900) return; // בטלפון הכרטיס נמצא מעל התמונה, ושינוי שלו באמצע גרירה מזיז אותה מתחת לאצבע
    const st = CF.strength(room, marks), ok = st >= CF.NEED && errs < 0.012, d = dims(), c = $('matchCard'); if (!c) return;
    const front = E.WALLS.slice().sort((a, b) => Math.abs(((cam.yaw - yawOf[a] + 540) % 360) - 180) - Math.abs(((cam.yaw - yawOf[b] + 540) % 360) - 180))[0];
    const html = `<h3>התאמה לתמונה ${ph.matched && !Object.keys(marks).length ? '<span class="pill">✓ הותאמה ידנית</span>' : ok ? '<span class="pill">✓ יושב על התמונה</span>' : ''}</h3>
      <p class="hint">${!Object.keys(marks).length ? 'גררו על התמונה נקודות לבנות למקום הנכון. מתחילים מפינות החלון ומפינת הרצפה. נקודה שלא רואים בתמונה פשוט משאירים.' : st < CF.NEED ? 'עוד נקודה או שתיים, עדיף על קיר אחר או על הרצפה.' : errs >= 0.012 ? 'הנקודות לא מסתדרות זו עם זו. כדאי לבדוק אם אחת מהן לא במקום. לחיצה כפולה מוחקת סימון.' : 'הקווים הירוקים אמורים לשבת על הקירות והחלון. אם כן, שומרים.'}</p>
      ${d.length ? `<p class="hint">לפי התמונה המידות הן: ${d.join(', ')}. ${measuredOf(P).length ? '' : 'מדידה אחת בסרט מידה בשלב 1 תדייק את כולן.'}</p>` : ''}
      ${freed ? `<p class="hint">${freed === 1 ? 'נקודה ירוקה אחת לא הסתדרה עם הנקודה שגררתם, והיא חזרה להיות לבנה.' : `${freed} נקודות ירוקות לא הסתדרו עם הנקודה שגררתם, והן חזרו להיות לבנות.`} אפשר לגרור שוב.</p>` : ''}
      ${conflict.length ? `<p class="hint" style="color:var(--warn,#9a3412)"><b>המידה שסומנה בשלב 1 כנמדדה לא מתאימה לתמונה: ${conflict.map(k => (MEASURES.find(m => m[0] === k) || [0, k])[1]).join(', ')}.</b> שמירה תחליף אותה במידה שיוצאת מהתמונה ותוריד ממנה את הסימון "נמדד".</p>` : ''}
      <div class="f"><label for="mkFace">איזה קיר רואים ממול בתמונה? (לפי התוכנית בשלב 1)</label><select id="mkFace">${E.WALLS.map(w => `<option value="${w}"${w === front ? ' selected' : ''}>${esc(E.WALL_NAMES[w])}${E.isOpen(P.room, w) ? ', מסומן פתוח' : ''}</option>`).join('')}</select></div>
      ${tileCard()}
      <div class="row"><button class="btn" id="mkSave"${st >= CF.NEED ? '' : ' disabled'}>שמירת ההתאמה</button><button class="btn ghost sm" id="mkClear"${Object.keys(marks).length ? '' : ' disabled'}>ניקוי הסימונים</button></div>
      ${lows().map(([w, n]) => `<button class="btn ghost sm" data-low="${w}" style="margin-top:6px">רואים ${n} חצי קיר? להוסיף אותו</button>`).join(' ')}`;
    if (c._h !== html) { c._h = html; c.innerHTML = html; c.querySelectorAll('[data-low]').forEach(b => b.onclick = () => { pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room)); ph.marks = marks; if (E.isCorner(P.room)) { P.history.pop(); setSide(b.dataset.low, 'low'); } else { addLow(b.dataset.low); relayoutToRoom(P); save(); } view3d(); }); bindTiles(); $('mkFace').onchange = () => faceWall($('mkFace').value); $('mkSave').onclick = keep; $('mkClear').onclick = () => { marks = {}; on = {}; conflict = []; sol = last = null; freed = 0; loose = false; tiles = null; tile = tileOf(); grid = null; refs = []; room = JSON.parse(JSON.stringify(P.room)); cam = Object.assign({}, ph.cam || defaultCam()); errs = 0; scene3.setCamera(cam); paint(); }; }
  }
  // מדידה לפי מרצפות: 4 פינות של מלבן מרצפות שלמות, כמה יש בו, ומה גודל כל אחת
  function tileCard() {
    if (!tiles) return `<button class="btn ghost sm" id="tgOn" style="margin-bottom:8px">מדידה לפי המרצפות ברצפה</button>`;
    const n = (id, v, l) => `<label class="f">${l}<input type="number" id="${id}" min="1" max="20" step="1" value="${v}"></label>`, left = CF.GRID.filter(k => !marks[k]).length;
    return `<div class="tilebox"><b>מדידה לפי המרצפות</b><p class="hint">${left ? 'גוררים את 4 הנקודות הכתומות לפינות של מלבן מרצפות שלמות, כמה שיותר גדול, וכותבים כמה מרצפות יש בו.' : 'הקווים הכתומים אמורים לשבת בדיוק על המישקים. אם לא, הספירה או אחת הפינות לא נכונות.'}</p>
      <div class="f2">${n('tgX', tiles.nx, 'מרצפות לרוחב')}${n('tgY', tiles.ny, 'מרצפות לעומק')}</div>${tileChips(tile, 'data-mtile')}${left ? '' : tileTable(refs, tile)}<button class="linkb" id="tgOff">בלי מרצפות</button></div>`;
  }
  function bindTiles() {
    const again = () => { sol = null; fitNow(); paint(); };
    if ($('tgOn')) $('tgOn').onclick = () => { tiles = { nx: 2, ny: 2 }; again(); };
    if ($('tgOff')) $('tgOff').onclick = () => { tiles = null; CF.GRID.forEach(k => delete marks[k]); tile = tileOf(); if (Object.keys(marks).length) again(); else $('mkClear').onclick(); };
    [['tgX', 'nx'], ['tgY', 'ny']].forEach(([id, k]) => { if ($(id)) $(id).onchange = () => { tiles[k] = Math.max(1, Math.min(20, Math.round(+$(id).value) || 1)); again(); }; });
    document.querySelectorAll('#matchCard [data-tilefix]').forEach(b => b.onclick = () => { tile = +b.dataset.tilefix; again(); });
    document.querySelectorAll('[data-mtile]').forEach(b => b.onclick = () => { tile = +b.dataset.mtile; again(); });
  }
  /* התמונה מסתכלת לקיר אחר ממה שה-AI חשב (30.12: תמונה של הקצה השני קיבלה מצלמה מחוץ לקיר). מתחילים מחדש מול הקיר הנכון. קיר שצולם הוא קיר אמיתי */
  function faceWall(w) {
    pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room));
    ph.cam = Object.assign(defaultCam(w), { h: 1.5, pitch: -16, fov: 55 }); ph.marks = {}; ph.matched = false; delete ph.tiles;
    if (E.isOpen(P.room, w) && !(P.room.openings || []).some(o => o.wall === w && E.isBorder(o))) {
      let open = P.room.open.filter(x => x !== w); if (!open.length) open = E.nicheOpen(P.room, photoYaws()).filter(x => x !== w);
      P.wallsSet = true; E.setOpen(P.room, open); relayoutToRoom(P); P.prompt = null; themeShots = {}; toast(`${E.WALL_NAMES[w]} היה מסומן פתוח. הוא מצולם, ולכן הוא חזר להיות קיר${open.length ? ', והחזית הפתוחה עברה אל ' + E.WALL_NAMES[open[0]] : ''}. ↶ בשלב 2 מחזיר`, 8000);
    }
    save(); view3d();
  }
  function keep() {
    const rd = o => { const q = {}; for (const k in o) q[k] = typeof o[k] === 'number' ? Math.round(o[k] * 1000) / 1000 : o[k]; return q; };
    const mk = [marks].concat(others.map(p => p.marks)).reduce((a, m) => a.concat(Object.keys(m)), []);
    conflict.forEach(k => { P.measured = Object.assign({}, P.measured); delete P.measured[k]; });
    const next = CF.scaleRoom(P.room, gridOn() ? tile / tileOf() : 1, ms); next.L = r2(room.L); next.W = r2(room.W); if (gridOn()) { next.tile = tile; P.tileSet = true; tileUndo = null; }
    next.openings = (room.openings || []).map(o => { const len = E.wallLen(next, o.wall); if (o.type === 'low') return Object.assign({}, o, (() => { const end = Math.min(len, o.offset + o.width > E.wallLen(room, o.wall) - 0.03 ? len : r2(o.offset + o.width)), a = r2(Math.max(0, Math.min(o.offset, end - 0.3))), up = mk.includes('t:' + o.id) || mk.some(k => k.startsWith('l:' + o.id)), long = [0, 1].some(q => mk.includes('l:' + o.id + ':' + q) && (q ? end < len - 0.03 : a > 0.03)); return Object.assign({ offset: a, width: r2(end - a) }, !o.est ? {} : long ? { est: false, byHand: true } : up ? { est: 'len' } : {}); })(), { sill: r2(o.sill), height: r2((next.H || 2.8) - o.sill) }); const w = Math.min(len, r2(o.width)), sill = r2(o.sill || 0); return Object.assign({}, o, { width: w, offset: r2(Math.max(0, Math.min(len - w, o.offset))), sill, height: r2(Math.min(o.height, (next.H || 2.8) - sill)) }); });
    fullWindows(next, [{ marks }].concat(others), ms);
    ['L', 'W'].forEach(k => { if (ms[k] && Math.abs(next[k] - P.room[k]) > 0.01 && P.measured[k]) { P.measured = Object.assign({}, P.measured); delete P.measured[k]; } }); // ערך שהתמונה שינתה כבר לא המספר מהסרט
    const L0 = P.room.L, W0 = P.room.W, scale = tile / tileOf(), moved = roomKey(next) !== roomKey(P.room);
    if (moved) { pushHistory(); P.history[P.history.length - 1].room = JSON.parse(JSON.stringify(P.room)); P.room = next; } else if (gridOn()) P.room.tile = tile;
    P.photos.forEach(p => { if (p !== ph && !others.includes(p) && p.cam) p.cam = Object.assign({}, p.cam, { x: p.cam.x * r2(room.L) / L0, y: p.cam.y * r2(room.W) / W0, h: p.cam.h * scale }); }); // תמונה שעוד לא הותאמה נשארת באותו מקום יחסי בחדר
    if (!gridOn()) { CF.GRID.forEach(k => delete marks[k]); delete ph.tiles; } else ph.tiles = tiles;
    Object.assign(ph, { cam: rd(cam), marks, matched: true, aspect: Math.round(asp() * 1000) / 1000 }); others.forEach((p, i) => { p.cam = rd(otherCams[i]); });
    if (moved) { relayoutToRoom(P); P.lastDesign = null; P.prompt = null; themeShots = {}; }
    save(); view3d(); toast(moved ? 'נשמר. המידות תוקנו לפי התמונה והחדר סודר מחדש. ↶ בשלב 2 מחזיר למה שהיה' : 'ההתאמה נשמרה. ההדמיה תצא בדיוק מהזווית של התמונה', 6000);
  }
  lay.onpointerdown = ev => { const b = ev.target.closest('[data-mk]'); if (!b) return; ev.preventDefault(); ev.stopPropagation(); drag = last = b.dataset.mk; freed = 0; lay.setPointerCapture(ev.pointerId); };
  lay.onpointermove = ev => {
    if (!drag) return; ev.stopPropagation(); const r = host.getBoundingClientRect();
    marks[drag] = { u: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), v: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!lay.isConnected) return; fitNow(); paint(); });
  };
  lay.onpointerup = lay.onpointercancel = ev => { if (!drag) return; ev.stopPropagation(); drag = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } if (Object.keys(marks).length) fitNow(); paint(); };
  lay.ondblclick = ev => { const b = ev.target.closest('[data-mk]'); if (!b || !marks[b.dataset.mk]) return; ev.stopPropagation(); delete marks[b.dataset.mk]; if (last === b.dataset.mk) last = null; if (Object.keys(marks).length) fitNow(); else $('mkClear').onclick(); paint(); };
  if (Object.keys(marks).length) fitNow();
  paint(); new ResizeObserver(() => { if (lay.isConnected) paint(); }).observe(host);
  return { hide: () => { lay.style.display = 'none'; }, set: c => { cam = c; paint(); } };
}
/* לפני הדמיה מתמונה שהמצלמה שלה היא רק ניחוש של ה-AI: מציעים לסמן קודם נקודות. מחזיר true אם ממשיכים */
function askMatch(list) {
  // מצלמה שעומדת מאחורי קיר לא יכולה להיות נכונה, ואי אפשר לדלג עליה. דילוג תקף לסבב הזה בלבד (אייל 30.12: דילוג אחד השאיר ניחוש לתמיד)
  const todo = list.filter(p => p && p.cam && !p.matched), bad = todo.filter(p => CF.camBad(P.room, p.cam)), ready = list.filter(p => p && p.matched); if (!todo.length) return Promise.resolve(true);
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal3d';
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="התאמה לתמונה" style="width:min(520px,94vw)"><div class="hd"><b>${todo.length === 1 ? 'התמונה עוד לא הותאמה' : todo.length + ' תמונות עוד לא הותאמו'}</b></div>
      <p>המצלמה והמידות הן ניחוש מהתמונות. בלי התאמה, העומק והקירות בהדמיה עלולים לא להתאים לתמונה. סימון של 4 נקודות לוקח בערך חצי דקה.${bad.length ? ` <b>${bad.length === 1 ? 'באחת התמונות' : 'ב-' + bad.length + ' תמונות'} המצלמה יוצאת מאחורי קיר, ולכן אי אפשר ליצור ממנה הדמיה לפני התאמה.</b>` : ''}</p>
      <div class="row"><button class="btn" data-a="mark">סימון נקודות בתמונה</button>${ready.length ? '<button class="btn ghost" data-a="ready">רק התמונות שהותאמו</button>' : ''}${bad.length ? '' : '<button class="btn ghost" data-a="skip">הדמיה בלי התאמה, לא לדוח</button>'}</div></div>`;
    document.body.appendChild(m); m.querySelector('[data-a="mark"]').focus();
    m.onclick = ev => { const a = ev.target.closest('[data-a]'); if (!a && ev.target !== m) return; m.remove(); if (a && a.dataset.a === 'skip') return res(true); if (a && a.dataset.a === 'ready') return res('ready'); if (a) { photoSel = (bad[0] || todo[0]).id; go('3d'); } res(false); };
  });
}

/* ---------- תמונה ריאליסטית (אייל 24.12): מעקב קרני אור על הסצנה עצמה, בדפדפן. realistic.js והספרייה נטענים רק בלחיצה ---------- */
let realJob = null;
async function realistic3d(host) {
  if (realJob) return;
  const sc = scene3, ph = P.photos.find(p => p.id === photoSel), box = document.createElement('div');
  realJob = { cancel() {} };
  const close = () => { box.remove(); realJob = null; if ($('real3d')) $('real3d').disabled = false; };
  $('real3d').disabled = true; box.className = 'realbox';
  box.innerHTML = `<div class="realbar"><progress max="1" value="0"></progress><span>מכין את התאורה…</span><button class="btn sm" data-a="finish" disabled>סיום עכשיו</button><button class="btn ghost sm" data-a="cancel">ביטול</button></div>`;
  host.appendChild(box);
  const bar = box.querySelector('progress'), msg = box.querySelector('span'), btn = a => box.querySelector(`[data-a="${a}"]`);
  let dead = false; btn('cancel').onclick = () => { dead = true; realJob && realJob.cancel(); close(); };
  try {
    sel3 = null; sc.highlight(null); // בלי סימון הבחירה בתמונה
    const labels = labelsFor(sc, P.items), r = host.getBoundingClientRect(), W = 1200, H = Math.round(W * r.height / r.width);
    await sc.ready(); const { traceScene } = await import('./realistic.js' + VQ); if (dead) return;
    const job = await traceScene(sc.scene, sc.camera, { width: W, height: H, onProgress: (p, n) => { bar.value = p; if (n >= 1) { msg.textContent = `מצייר אור… ${Math.round(p * 100)}%`; btn('finish').disabled = false; } } });
    if (dead) { job.cancel(); return; }
    realJob = job; box.prepend(job.canvas); btn('finish').onclick = job.finish;
    const url = await job.done; if (!url || dead) return;
    box.innerHTML = `<img src="${url}" alt="תמונה ריאליסטית של החדר"><div class="realbar"><button class="btn sm" data-a="save">💾 שמירה להדמיות ולדוח</button><a class="btn ghost sm" download="maker-room.jpg" href="${url}">⬇ הורדה</a><button class="btn ghost sm" data-a="cancel">סגירה</button></div>`;
    btn('cancel').onclick = close;
    btn('save').onclick = () => { P.renders.push({ id: E.uid('r'), stamp: designStamp(P), geo: geoOf(P), designs: P.designId ? [P.designId] : [], photoId: ph && ph.cam ? ph.id : null, url, scene: null, labels, signs: [], model: 'local', status: 'done', created: Date.now(), inReport: true }); save(); close(); toast('נשמר בשלב ההדמיות ובדוח'); };
  } catch (e) { console.warn(e); close(); toast('המחשב הזה לא הצליח לצייר תמונה ריאליסטית. אפשר להשתמש בהדמיה הרגילה. (' + (e.message || e) + ')', 7000); }
}

/* ---------- גלריה וגרירה בתלת-ממד ---------- */
const forAge = (c, a) => c.type === 'model' && (c.ages === 'all' || c.ages.split(',').includes(a)); // פריטים שהורדו ממאגר, עוד בלי ספק ומחיר
const GAL_CATS = [
  ['הכל', () => true],
  ['ריהוט ונגרות', c => !(c.type === 'model' && c.base) && c.supplier !== 'העץ של יאשה' && !c.wallMount && c.type !== 'cnc' && !['chair', 'pouf', 'rug', 'panel'].includes(c.type)],
  ['ישיבה ופינה רכה', c => ['chair', 'pouf', 'rug'].includes(c.type)],
  ['קיר, לוחות ושילוט', c => c.type === 'panel' || c.wallMount || c.type === 'cnc'],
  ['העץ של יאשה', c => c.supplier === 'העץ של יאשה'],
  ['מודלים להדמיה: גנים', c => forAge(c, 'kinder')],
  ['מודלים להדמיה: יסודי', c => forAge(c, 'elementary')],
  ['מודלים להדמיה: חטיבה ותיכון', c => forAge(c, 'high')]
];
let galCat = 0, sel3 = null;
function galleryItems() {
  const q = ($('gq') && $('gq').value || '').trim().toLowerCase();
  return Object.keys(C).filter(k => GAL_CATS[galCat][1](C[k]) && (!q || (k + ' ' + C[k].name).toLowerCase().includes(q)));
}
function paintGallery() {
  const g = $('gal'); if (!g) return;
  const ks = galleryItems();
  g.innerHTML = ks.map(k => `<div class="gtile" draggable="true" data-code="${esc(k)}" title="${esc(k + ' · ' + C[k].name)}"><img data-th="${esc(k)}" alt=""><span><b class="ltr">${esc(k)}</b> ${esc(C[k].name)}</span><small class="ltr">${Math.round(C[k].w * 100)}×${Math.round(C[k].d * 100)}×${Math.round(C[k].h * 100)}</small></div>`).join('') || '<p class="hint">אין פריטים מתאימים.</p>';
  g.querySelectorAll('.gtile').forEach(t => t.ondragstart = ev => { ev.dataTransfer.setData('text/maker-code', t.dataset.code); ev.dataTransfer.effectAllowed = 'copy'; });
  // תמונות ממוזערות: רק למה שנראה בגלריה, אחת בכל פעם ובזמן פנוי, כדי שהחדר עצמו ייפתח קודם
  const queue = [], idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1000 }) : f => setTimeout(f, 30);
  let busy = false;
  const next = () => { const im = queue.shift(); if (!im || !im.isConnected) { if (queue.length && im) return next(); busy = false; return; } im.src = thumbnail(im.dataset.th); idle(next); };
  const io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); queue.push(e.target); } }); if (queue.length && !busy) { busy = true; idle(next); } }, { root: g, rootMargin: '150px' });
  g.querySelectorAll('img[data-th]').forEach(im => { const c = C[im.dataset.th]; if (c.thumb || c.type === 'cnc' && c.img) { im.loading = 'lazy'; im.src = c.thumb || c.img; } else io.observe(im); });
}
function bind3dEditing(host) {
  galCat = galCat || 0;
  paintGallery();
  $('gq').oninput = paintGallery;
  $('gcat').onchange = () => { galCat = +$('gcat').value; paintGallery(); };
  const clampIn = (it) => { const c = C[it.code], m = Math.min(c.w, c.d) / 2; it.x = r2(Math.min(P.room.L - m, Math.max(m, it.x))); it.y = r2(Math.min(P.room.W - m, Math.max(m, it.y))); };
  const refresh = () => { scene3.update(P.room, P.items, P.centralWall, P.look); scene3.highlight(sel3); paintSel3(); };
  const wallPlace = (it, wall, t, z) => {
    const c = C[it.code], len = wall === 'S' || wall === 'N' ? P.room.L : P.room.W, w = it.w || c.w, h = it.h || c.h;
    t = Math.min(len - w / 2, Math.max(w / 2, t));
    const p = E.onWall(P.room, wall, t, it.d || c.d);
    Object.assign(it, { x: r2(p.x), y: r2(p.y), rot: p.rot, wall });
    if (z != null && (c.wallMount || c.type === 'panel')) it.z = r2(Math.max(0, Math.min((P.room.H || 2.8) - h, z - h / 2)));
  };
  const nearestWall = (x, y) => { const d = { S: y, N: P.room.W - y, W: x, E: P.room.L - x }; return Object.keys(d).sort((a, b) => d[a] - d[b])[0]; };
  const tAlong = (wall, x, y) => wall === 'S' || wall === 'N' ? x : y;
  const isWallish = code => C[code].wallMount || C[code].type === 'panel' || E.isWallItem(code);

  // שחרור פריט מהגלריה
  host.ondragover = ev => { if ([...ev.dataTransfer.types].includes('text/maker-code')) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } };
  host.ondrop = ev => {
    const code = ev.dataTransfer.getData('text/maker-code'); if (!code || !C[code]) return;
    ev.preventDefault();
    const hit = scene3.pick(ev.clientX, ev.clientY), c = C[code], id = E.uid('u');
    let added = [];
    if (isWallish(code)) {
      const it = { id, code, x: 0, y: 0, rot: 0 };
      if (c.scales) Object.assign(it, { size: 'M', w: c.w, h: c.h });
      if (c.wallMount) it.z = c.zc != null ? r2(c.zc - c.h / 2) : (c.z != null ? c.z : 1.2);
      if (c.type === 'panel') it.z = E.RULES.panelBottom;
      if (hit.wall) wallPlace(it, hit.wall.wall, tAlong(hit.wall.wall, hit.wall.x, hit.wall.y), (c.wallMount || c.type === 'panel') && !E.isWallItem(code) ? hit.wall.z : null);
      else if (hit.floor) { const w = nearestWall(hit.floor.x, hit.floor.y); wallPlace(it, w, tAlong(w, hit.floor.x, hit.floor.y)); }
      else return toast('שחררו את הפריט על קיר או על הרצפה');
      added = [it];
    } else {
      const f = hit.floor || (hit.wall && { x: hit.wall.x, y: hit.wall.y });
      if (!f || f.x < 0 || f.y < 0 || f.x > P.room.L || f.y > P.room.W) return toast('שחררו את הפריט על רצפת החדר');
      if (E.isTable(code)) added = E.tableGroup(code, r2(f.x), r2(f.y), P.prefs, id);
      else added = [{ id, code, x: r2(f.x), y: r2(f.y), rot: 0 }];
      clampIn(added[0]);
    }
    P.items.push(...added); sel3 = added[0].id; P.sel = sel3;
    const sp = isWallish(code) ? E.smartPlace(P.room, P.items, added[0].id, { drop: true, centralWall: P.centralWall }) : null; // פריט רצפה נשאר איפה ששחררו
    save(); refresh();
    toast('נוסף: ' + c.name + (sp && sp.note ? ' · ' + sp.note : ''));
  };

  // בחירה וגרירה של פריטים קיימים
  const cv = scene3.canvas; let drag = null;
  cv.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    const hit = scene3.pick(ev.clientX, ev.clientY);
    if (!hit.id) { if (sel3) { sel3 = null; scene3.highlight(null); paintSel3(); } return; }
    const it = P.items.find(i => i.id === hit.id); if (!it) return;
    ev.stopImmediatePropagation(); // לא לסובב את המצלמה בזמן גרירת פריט
    sel3 = it.id; P.sel = it.id; scene3.highlight(sel3); paintSel3();
    const grp = E.attachedGroup(P.items, it);
    // רק שלטים, קישוטים ולוחות נצמדים לקיר. פריטי רצפה (גם שולחן נגרים וארונות) נגררים חופשי על הרצפה
    drag = { it, grp, f0: hit.floor, orig: grp.map(i => ({ i, x: i.x, y: i.y })), moved: false, wallish: !!(C[it.code].wallMount || C[it.code].type === 'panel') };
    scene3.setOrbitEnabled(false); cv.setPointerCapture(ev.pointerId); ev.preventDefault();
  }, true);
  // גרירה מהירה: אירוע אחד לכל פריים, ורק הפריט הנגרר מתעדכן. בדיקת חוקים, הצמדה ושמירה רק בשחרור
  let pend = null, raf = 0;
  const step = () => {
    raf = 0; const ev = pend; pend = null; if (!drag || !ev) return;
    const snap = v => Math.round(v * 20) / 20;
    if (drag.wallish) {
      const hit = scene3.pickWall(ev.clientX, ev.clientY), it = drag.it;
      if (hit.wall) wallPlace(it, hit.wall.wall, snap(tAlong(hit.wall.wall, hit.wall.x, hit.wall.y)), (C[it.code].wallMount || C[it.code].type === 'panel') && !E.isWallItem(it.code) ? hit.wall.z : null);
      else if (hit.floor) { const w = nearestWall(hit.floor.x, hit.floor.y); wallPlace(it, w, snap(tAlong(w, hit.floor.x, hit.floor.y))); }
      else return;
      drag.moved = true; scene3.placeItem(it, P.items); return;
    }
    const f = scene3.floorAt(ev.clientX, ev.clientY); if (!f || !drag.f0) return;
    const dx = snap(f.x - drag.f0.x), dy = snap(f.y - drag.f0.y);
    if (dx || dy) drag.moved = true;
    drag.orig.forEach(o => { o.i.x = r2(o.x + dx); o.i.y = r2(o.y + dy); scene3.moveItem(o.i.id, o.i.x, o.i.y); });
  };
  cv.addEventListener('pointermove', ev => { if (!drag) return; pend = ev; if (!raf) raf = requestAnimationFrame(step); });
  const end = () => {
    if (!drag) return; if (raf) { cancelAnimationFrame(raf); raf = 0; step(); }
    const d = drag; drag = null; scene3.setOrbitEnabled(true); if (!d.moved) return;
    let sp = null;
    if (d.wallish) sp = E.smartPlace(P.room, P.items, d.it.id, { centralWall: P.centralWall }); // שלט/קישוט: נשאר על הקיר בלי לחפוף
    else { const w = E.wallOfFloorItem(P.room, d.it); if (w) d.it.wall = w; else delete d.it.wall; } // פריט רצפה נשאר בדיוק איפה ששחררו; מרווחים רק כאזהרה
    save(); refresh(); if (sp && sp.note) toast(sp.note);
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  document.onkeydown = ev => {
    if (!$('three') || !sel3 || /input|textarea|select/i.test(document.activeElement.tagName)) return;
    if (ev.key === 'r' || ev.key === 'R' || ev.key === 'ק') { rotSel3(ev.shiftKey ? -90 : 90); ev.preventDefault(); }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { delSel3(); ev.preventDefault(); }
  };
  function rotSel3(deg) {
    const it = P.items.find(i => i.id === sel3); // שולחן מסתובב יחד עם הכיסאות שלו סביב המרכז שלו
    if (rotateItem(it, typeof deg === 'number' ? deg : 90)) refresh();
  }
  function delSel3() { if (!sel3 || !deleteItem(sel3)) return; sel3 = null; refresh(); }
  function paintSel3() {
    const box = $('sel3'), iss = $('issues3'); if (!box) return;
    const it = P.items.find(i => i.id === sel3), c = it && C[it.code];
    box.innerHTML = it ? `<b style="color:var(--ink)">${esc(it.code)} · ${esc(c.name)}</b> <span class="ltr">X ${it.x} · Y ${it.y}${it.z != null ? ' · Z ' + it.z : ''}</span>
      <div class="row" style="margin-top:6px">${canRotate(it) ? '<button class="btn ghost sm" id="r3rotL">⟲ 90°</button><button class="btn ghost sm" id="r3rot">⟳ 90°</button>' : ''}<button class="btn danger sm" id="r3del">מחיקה</button></div>` : 'לא נבחר פריט.';
    if ($('r3rot')) $('r3rot').onclick = () => rotSel3(90);
    if ($('r3rotL')) $('r3rotL').onclick = () => rotSel3(-90);
    if ($('r3del')) $('r3del').onclick = delSel3;
    const issues = E.validate(P.room, P.items).filter(i => i.level !== 'info');
    const mine = sel3 ? issues.filter(i => (i.ids || []).includes(sel3)) : [];
    const list = mine.length ? mine : issues.slice(0, 4);
    iss.innerHTML = list.length ? list.map(i => `<li class="${i.level}">${i.level === 'error' ? '⛔' : '⚠️'} ${esc(i.msg)}</li>`).join('') + (!mine.length && issues.length > 4 ? `<li class="hint">ועוד ${issues.length - 4} הערות (בשלב התכנון)</li>` : '') : '<li class="ok">✅ כל החוקים מתקיימים</li>';
  }
  paintSel3();
}

/* ---------- שלב 4: הדמיה ---------- */
/* ---------- תוויות הסבר (אייל 23.12): מחושבות מהמצלמה של התלת-ממד ומצוירות מעל התמונה, לא בתוך ההדמיה ---------- */
function labelsFor(sc, items) {
  const out = [];
  E.labelPoints(items).forEach(p => {
    const q = sc.project(p.x, p.y, p.z); if (!q.vis) return;
    if (out.some(o => o.text === p.text && Math.hypot(o.u - q.u, o.v - q.v) < 0.06)) return; // אותה תווית צמודה: פעם אחת
    let v = q.v; while (out.some(o => Math.abs(o.u - q.u) < 0.12 && Math.abs(o.v - v) < 0.035)) v -= 0.04; // לא אחת על השנייה
    out.push({ text: p.text, key: p.key, u: Math.round(Math.min(0.93, Math.max(0.07, q.u)) * 1000) / 1000, v: Math.round(v * 1000) / 1000 });
  });
  return out;
}
/* עברית מדויקת (אייל 23.12): מודלי התמונה משבשים אותיות. מכל שלט עם טקסט (כותרת, שלטי אזור, לוגו) שומרים את הצורה שלו בתמונה,
   ומעל ההדמיה מציירים את אותו אזור מהתלת-ממד, שבו העברית נכונה. אותה מצלמה, לכן אותו מקום בתמונה */
function signsFor(sc, items) {
  const out = [];
  items.forEach(it => {
    const c = C[it.code]; if (!c || c.type !== 'cnc' || ['T', 'Z', 'L', 'Q'].indexOf(c.group) < 0) return;
    const sz = E.itemSize(it), z0 = it.z != null ? it.z : (c.z != null ? c.z : 1.2), a = (it.rot || 0) * Math.PI / 180, ax = Math.cos(a), ay = Math.sin(a), pw = sz.w / 2 + 0.03;
    const pts = [[-pw, z0 - 0.03], [pw, z0 - 0.03], [pw, z0 + sz.h + 0.03], [-pw, z0 + sz.h + 0.03]].map(([t, z]) => sc.project(it.x + ax * t, it.y + ay * t, z));
    if (pts.every(q => q.front)) out.push(pts.map(q => [Math.round(q.u * 1000) / 1000, Math.round(q.v * 1000) / 1000]));
  });
  return out;
}
const signFixOn = () => P.signFix !== false;
const hasSigns = r => !!(r && (r.layer || r.signs && r.signs.length && r.scene));
const signFixHtml = r => hasSigns(r) && signFixOn() ? `<canvas class="signfix" data-sf="${esc(r.id)}"></canvas>` : '';
function paintSignFix(root) {
  (root || document).querySelectorAll('canvas.signfix').forEach(cv => {
    const r = P.renders.find(x => x.id === cv.dataset.sf); if (!r) return;
    const W = cv.clientWidth || 600, H = cv.clientHeight || 400; cv.width = W * 2; cv.height = H * 2; drawSigns(cv, r).catch(e => console.warn('signs', e));
  });
}
const loadImg = (src, cors) => new Promise((res, rej) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('התמונה לא נטענה')); i.src = src; });
/* המודל מזיז לפעמים רהיט או קיר בכמה ס״מ, והשלט שמודבק לפי התלת-ממד יושב ליד. signAreas מוצא כל שלט בשכבה, וב-checkRender מודדים כמה זז מה שמסביבו */
function signAreas(layer) { // תיבות [u0,v0,u1,v1] של כתמים בשכבה, כתמים קרובים יחד
  const w = 192, h = 144, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(layer, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), out = [];
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3] > 24) { const x = i % w, y = (i - x) / w; for (let b = Math.max(0, y - 2); b <= Math.min(h - 1, y + 2); b++) for (let a = Math.max(0, x - 3); a <= Math.min(w - 1, x + 3); a++) on[b * w + a] = 1; }
  for (let i = 0; i < w * h; i++) if (on[i]) { let x0 = w, y0 = h, x1 = 0, y1 = 0; const q = [i]; on[i] = 0; while (q.length) { const k = q.pop(), x = k % w, y = (k - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([a, b]) => { const n = b * w + a; if (a >= 0 && b >= 0 && a < w && b < h && on[n]) { on[n] = 0; q.push(n); } }); } out.push([x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h]); }
  return out;
}
function moveAreas(img, fix) {
  const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), at = b => [b[0] * W, b[1] * H, (b[2] - b[0]) * W, (b[3] - b[1]) * H]; g.drawImage(img, 0, 0);
  fix.forEach(f => g.clearRect(...at(f.b))); fix.forEach(f => { const [x, y, w, h] = at(f.b); g.drawImage(img, x, y, w, h, x + f.dx * W, y + f.dy * H, w, h); }); return c;
}
/* מצייר את השלטים על הקנבס: שכבת השלטים, ובהדמיות מלפני 29.12 את המלבנים מתוך צילום התלת-ממד */
async function drawSigns(cv, r) {
  const g = cv.getContext('2d'); let img = await loadImg(r.layer || r.scene);
  if (r.layer) { if ((r.fix || []).length) img = moveAreas(img, r.fix); g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = cv.width * 0.0025; g.shadowOffsetX = cv.width * 0.0008; g.shadowOffsetY = cv.width * 0.0014; g.imageSmoothingQuality = 'high'; g.globalAlpha = 0.96; g.drawImage(img, 0, 0, cv.width, cv.height); g.restore(); return; }
  r.signs.forEach(poly => { g.save(); g.beginPath(); poly.forEach(([u, v], i) => i ? g.lineTo(u * cv.width, v * cv.height) : g.moveTo(u * cv.width, v * cv.height)); g.closePath(); g.clip(); g.drawImage(img, 0, 0, cv.width, cv.height); g.restore(); });
}
/* תמונה אחת מוכנה, עם השלטים בתוכה (אייל 29.12: "אין כותרות, אין שילט של כל מרחב"): הקישור הישיר ל-Higgsfield מראה את התמונה לפני השלטים.
   אם שרת התמונות לא מרשה לדפדפן לקרוא את הקובץ, מבקשים אותו מהשרת שלנו */
async function bakeRender(r) {
  const draw = async src => { const im = await loadImg(src, true), cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0); if (hasSigns(r) && signFixOn()) await drawSigns(cv, r); return new Promise((res, rej) => { try { cv.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/jpeg', 0.93); } catch (e) { rej(e); } }); };
  try { return await draw(r.url + (/^data:/.test(r.url) ? '' : (r.url.includes('?') ? '&' : '?') + 'c=1')); } // c=1: לא להשתמש בעותק שבמטמון, שנשמר בלי הרשאת קריאה
  catch (e) { const x = await api('mk_render_image', { url: r.url }, 60000); return draw(x.data); }
}
async function openRender(r) {
  const m = document.createElement('div'); m.className = 'modal3d'; let url = null, open = true;
  m.innerHTML = `<div class="box rview"><div class="hd"><b>הדמיה</b><span><a class="btn sm" data-dl hidden>⬇ הורדת התמונה</a> <button class="btn ghost sm" data-x>✕ סגירה</button></span></div>${staleRender(r) ? `<div class="stalenote">${esc(staleWhy(r))}</div>` : ''}${withLabels(`<img src="${esc(r.url)}" alt="">`, [], r)}<div class="hint" data-st>מכין תמונה להורדה, עם השלטים…</div></div>`;
  document.body.appendChild(m);
  const key = e => { if (e.key === 'Escape') close(); }, close = () => { open = false; removeEventListener('keydown', key); if (url) URL.revokeObjectURL(url); m.remove(); };
  addEventListener('keydown', key); m.querySelector('[data-x]').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  const im = m.querySelector('img'); if (im.complete) paintSignFix(m); else im.onload = () => paintSignFix(m);
  try {
    const b = await bakeRender(r); if (!open) return; url = URL.createObjectURL(b);
    const a = m.querySelector('[data-dl]'); a.href = url; a.download = 'הדמיה - ' + (P.name || 'חדר') + '.jpg'; a.hidden = false;
    im.onload = () => { const c = m.querySelector('canvas'); if (c) c.remove(); }; im.src = url; m.querySelector('[data-st]').textContent = '';
  } catch (e) { if (open) m.querySelector('[data-st]').textContent = 'השלטים מוצגים כאן, אבל לא הצלחתי להכין קובץ להורדה. אפשר לצלם את המסך.'; }
}
const labelsHtml = list => (list || []).map(l => `<span class="lbl lbl-${esc(l.key || '')}" style="left:${(l.u * 100).toFixed(1)}%;top:${(l.v * 100).toFixed(1)}%">${esc(l.text)}</span>`).join('');
/* תוויות לא עולות זו על זו ולא נחתכות: מודדים בגודל שבו התמונה מוצגת, מזיזים למעלה או למטה, ומה שאין לו מקום לא מוצג */
function tidyLabels(root) {
  (root || document).querySelectorAll('.lblwrap').forEach(w => {
    const W = w.clientWidth, H = w.clientHeight, els = [...w.querySelectorAll('.lbl')]; if (!W || H < 40 || !els.length) return;
    const put = [];
    els.map(e => { if (!e.dataset.u) { e.dataset.u = parseFloat(e.style.left); e.dataset.v = parseFloat(e.style.top); } e.style.visibility = ''; return { e, x: e.dataset.u / 100 * W, y: e.dataset.v / 100 * H, w: e.offsetWidth, h: e.offsetHeight }; })
      .sort((a, b) => b.y - a.y).forEach(q => {
        const x = Math.min(W - q.w / 2 - 2, Math.max(q.w / 2 + 2, q.x)), step = q.h + 3;
        const ok = y => y - q.h >= 2 && y <= H - 2 && !put.some(r => Math.abs(r.x - x) < (r.w + q.w) / 2 + 3 && Math.abs(r.y - y) < step);
        const y = [0, -1, -2, 1, -3, 2].map(n => q.y + n * step).find(ok);
        if (y == null) { q.e.style.visibility = 'hidden'; return; }
        q.e.style.left = (x / W * 100).toFixed(2) + '%'; q.e.style.top = (y / H * 100).toFixed(2) + '%'; put.push({ x, y, w: q.w });
      });
  });
}
document.addEventListener('load', e => { const w = e.target.closest && e.target.closest('.lblwrap'); if (w) tidyLabels(w.parentNode); }, true);
window.addEventListener('resize', () => tidyLabels());
const showLabels = () => P.showLabels !== false;
const withLabels = (imgHtml, labels, rec) => `<div class="lblwrap">${imgHtml}${signFixHtml(rec)}${showLabels() ? labelsHtml(labels) : ''}</div>`;

// פריטים שהורדו ממאגר מודלים ומתחרים בריהוט שלנו (מדפי פלדה, ארגזי כלים, עציצים). הסוכן כבר לא מוסיף אותם, אבל בחדרים קיימים הם עוד מופיעים
const foreignCodes = p => [...new Set((p.items || []).map(i => i.code))].filter(c => C[c] && C[c].type === 'model' && C[c].base);
function viewRender() {
  if (!P.promptManual || !P.prompt) P.prompt = promptOf(); // תמיד לפי התכנון העדכני, אלא אם נערך ידנית
  const errs = E.validate(P.room, P.items).filter(i => i.level === 'error');
  $('main').innerHTML = `<div class="grid">
    <div>
      <div class="card"><h2>הדמיה אוטומטית</h2>
        ${errs.length ? `<div class="issues"><li class="error">⛔ ${errs.length === 1 ? 'יש שגיאה אחת בתכנון' : 'יש ' + errs.length + ' שגיאות בתכנון'}. מומלץ לתקן לפני הדמיה: ${errs.slice(0, 3).map(i => esc(E.cleanName(i.msg))).join('; ')} <button class="btn ghost sm" id="fixPlan">לתכנון</button></li></div>` : ''}
        ${(f => f.length ? `<div class="fitbox"><b>בחדר יש פריטים שאינם מהריהוט שלנו:</b> ${f.map(c => esc(C[c].name)).join(', ')}. הם יופיעו גם בהדמיה.<div class="row"><button class="btn ghost sm" id="dropForeign">הסרת הפריטים האלה</button></div></div>` : '')(foreignCodes(P))}
        <p class="hint">בלי תמונות: ההדמיה נוצרת ישירות מהתלת-ממד, במבט מהכניסה אל הקיר המרכזי. לזווית אחרת: בשלב 3 מסובבים את המבט ולוחצים "הדמיה מהזווית הזו".<br>לכל תמונה מכוילת (📷) נשלחת הסצנה התלת-ממדית מאותה זווית. ה-AI (Higgsfield) מחליף רק חומרים ותאורה, בלי לשנות גדלים, מיקומים או זווית. בפינת כל הדמיה מוצג התלת-ממד שממנו נוצרה, להשוואה.</p>
        ${lostHtml()}${photosHtml(true)}
        ${floorField('floorR')}
        <div class="row"><div class="f"><label>מודל הדמיה</label><select id="rModel">${E.RENDER_MODELS.map(m => `<option value="${m.id}"${(P.renderModel || 'sunburst') === m.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
          <label class="hint" style="align-self:end"><input type="checkbox" id="usePhoto"${P.usePhoto ? ' checked' : ''}> לשלוח גם את התמונה המקורית (פחות מדויק)</label>
          <label class="hint" style="align-self:end"><input type="checkbox" id="styleRef"${P.styleRef !== false ? ' checked' : ''}> ${styleRefs(P).length ? 'לפי תמונות הייחוס: ' + styleRefs(P).map(r => r.kind === 'style' ? 'סגנון (' + E.themeOf(P.look).name + ')' : 'שולחן הלגו').join(' ו') : 'תמונות ייחוס (אין כאלה לעיצוב הזה)'}</label></div>
        <div class="f"><label>הערות סגנון (לא חובה)</label><input id="style" value="${esc(P.style || '')}" placeholder="למשל: תאורת בוקר, רצפה בהירה"></div>
        <details><summary class="hint" style="cursor:pointer">הפרומפט (נבנה מהתכנון, ובשליחה מתואר רק מה שרואים בכל זווית)</summary><textarea class="prompt" id="prompt">${esc(P.prompt)}</textarea><button class="btn ghost sm" id="rebuild">↻ בנייה מחדש מהתכנון</button></details>
        <div class="row" style="margin-top:10px"><button class="btn" id="go">✨ יצירת הדמיה ${photoSel ? 'לתמונה הנבחרת' : P.photos.some(p => p.cam) ? 'לכל התמונות המכוילות' : 'מהתלת-ממד'}</button><button class="btn ghost" id="goAll" title="תמונה אחת של כל המרחב, המשך של ההדמיות מהתמונות">הדמיה כוללת</button><span class="hint" id="rst"></span></div>
        <div class="card" style="margin-top:12px;background:#fbf7ef"><h3>🎨 עיצוב קירות ואווירה</h3><p class="hint">הרהיטים נעולים. הסוכן מציע 3 אפשרויות לצבע הקירות, קיר הדגשה, שילוט, קישוטי מייקרים, מדפי תצוגה לעבודות ותוספות שהופכות את המרחב לחם ומזמין. בוחרים אחת ומייצרים הדמיה חדשה.</p>
          <div class="row"><button class="btn ghost" id="wallOpts">🎨 3 אפשרויות לקירות ולאווירה</button></div></div>
      </div>
    </div>
    <div><div class="card"><h2>הדמיות <label class="hint" style="font-weight:400;font-size:13px"><input type="checkbox" id="lblOnR"${showLabels() ? ' checked' : ''}> 🏷 תוויות הסבר</label> <label class="hint" style="font-size:12px;font-weight:400"><input type="checkbox" id="sfOn"${signFixOn() ? ' checked' : ''}> עברית מדויקת בשלטים</label></h2><div class="renders" id="renders"></div></div><div id="three" style="position:fixed;left:0;top:0;width:1280px;height:960px;opacity:0;pointer-events:none;z-index:-1"></div></div></div>`;
  bindPhotos(id => { photoSel = photoSel === id ? null : id; viewRender(); });
  $('style').onchange = () => { P.style = $('style').value; P.prompt = promptOf(); $('prompt').value = P.prompt; save(); };
  $('prompt').onchange = () => { P.prompt = $('prompt').value; P.promptManual = true; save(); };
  $('rebuild').onclick = () => { P.promptManual = false; P.prompt = promptOf(); $('prompt').value = P.prompt; save(); };
  $('rModel').onchange = () => { P.renderModel = $('rModel').value; save(); };
  $('usePhoto').onchange = () => { P.usePhoto = $('usePhoto').checked; save(); };
  $('floorR').onchange = () => { setFloor($('floorR').value); viewRender(); toast('הרצפה עודכנה. הדמיות קיימות נשארות עם הרצפה הקודמת, צריך ליצור חדשה', 6000); };
  $('styleRef').onchange = () => { P.styleRef = $('styleRef').checked; save(); };
  bindLost(viewRender);
  if ($('fixPlan')) $('fixPlan').onclick = () => go('plan');
  if ($('dropForeign')) $('dropForeign').onclick = () => {
    const f = foreignCodes(P); pushHistory(); P.items = P.items.filter(i => !f.includes(i.code)); P.prefs = Object.assign({}, P.prefs, { extras: ((P.prefs || {}).extras || []).filter(c => !f.includes(c)) });
    P.prompt = null; save(); viewRender(); toast('הוסר. כדי לנצל את המקום שהתפנה (למשל למדפסות), אפשר ללחוץ "סידור" בשלב 2', 7000);
  };
  $('go').onclick = startRenders; $('goAll').onclick = startOverview;
  $('wallOpts').onclick = () => {
    go('3d');
    const br = $('dzBrief'); if (!br || !$('dzGo')) return toast('הסוכן המעצב לא זמין כרגע');
    br.value = 'עיצוב קירות ואווירה בלבד, הרהיטים נעולים: צבע קירות וקיר הדגשה בגווני הלוגו המעומעמים, קישוטי מייקרים מבירץ׳ (בלי צמחים), שלטי אזור, מדפי תצוגה לעבודות תלמידים (S1), טקסטיל חם בפינה הרכה. שיהיה נעים, חם ומזמין.';
    br.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('dzGo').click();
  };
  $('lblOnR').onchange = () => { P.showLabels = $('lblOnR').checked; save(); paintRenders(); };
  $('sfOn').onchange = () => { P.signFix = $('sfOn').checked; save(); paintRenders(); };
  paintRenders();
  P.renders.filter(r => r.status === 'pending').forEach(poll);
}
/* חותמת תכנון (אייל 24.12: "בהדמיות של התמונות המכוילות יש שאריות מהעבר"): כל הדמיה שומרת אילו פריטים ואיזה מראה היו בחדר כשנוצרה.
   הזזה קטנה לא משנה את החותמת; הוספה, הסרה או החלפת פריט, או שינוי צבעים, כן. הדמיה ישנה נשמרת, אבל מסומנת ולא נכנסת לדוח */
/* לוח הכלים מצויר ומתואר מהערכה של החדר: בגן רק הכלים הבטיחותיים (אייל 30.12) */
const pegOf = () => E.pegGroups({ stage: curStage(), tier: P.toolsTier || 'ext', age: P.prefs && P.prefs.age, edits: P.toolsEdits, off: P.tools === false });
const promptOf = o => E.renderPrompt(P.room, P.items, P.style, P.look, Object.assign({ peg: pegOf() }, o));
function designStamp(p) {
  const c = {}; (p.items || []).forEach(i => { if (C[i.code] && C[i.code].type !== 'chair') c[i.code] = (c[i.code] || 0) + 1; });
  return JSON.stringify([Object.keys(c).sort().map(k => k + ':' + c[k]).join(','), p.look || null]);
}
/* כל הדמיה זוכרת גם את החדר עצמו: מידות, צדדים פתוחים, פתחים ומיקום הרהיטים (אייל 2.1.2027: "אין התאמה בכלל" על שתי הדמיות של שני סידורים).
   החותמת סופרת רק פריטים וצבעים, ולכן חדר שמידותיו או הצדדים שלו השתנו נראה עדכני. הזזה של עד 12 ס״מ לא נחשבת שינוי */
const geoOf = p => { const R = p.room, q = v => Math.round((v || 0) * 100) / 100; return { r: [q(R.L), q(R.W), q(R.H)], s: (R.open || []).slice().sort().join(''), w: p.centralWall || '', o: (R.openings || []).map(o => [o.wall + o.type, q(o.offset), q(o.width), q(o.sill), q(o.height)]), i: (p.items || []).filter(i => C[i.code] && C[i.code].type !== 'chair').map(i => [i.code + (i.wall || ''), q(i.x), q(i.y)]) }; };
function geoDiff(a, b) { // מה השתנה: 'size' | 'sides' | 'openings' | 'items' | null
  if (!a || !b) return null; const far = (x, y, t) => x.some((v, k) => typeof v === 'number' ? Math.abs(v - y[k]) > t : v !== y[k]), list = (x, y, t) => { if (x.length !== y.length) return true; const left = y.slice(); return x.some(v => { const k = left.findIndex(u => !far(v, u, t)); if (k < 0) return true; left.splice(k, 1); return false; }); };
  return far(a.r, b.r, 0.05) ? 'size' : a.s !== b.s ? 'sides' : list(a.o, b.o, 0.08) ? 'openings' : a.w !== b.w || list(a.i, b.i, 0.12) ? 'items' : null;
}
// הדמיה של עיצוב שמור אחר באותו חדר: שני עיצובים יכולים להיות עם אותם פריטים בסידור שונה, ולכן החותמת לבדה לא מספיקה
const otherDesign = r => { if (!P.designId) return null; const ds = (P.designs || []).filter(d => (r.designs || []).includes(d.id)); return ds.length && !ds.some(d => d.id === P.designId) ? ds[0] : null; };
const staleRender = r => !!otherDesign(r) || (r.model !== 'local' && r.stamp !== designStamp(P)) || !!geoDiff(r.geo, geoOf(P));
/* הדמיות מלפני הגרסה הזו לא זוכרות את החדר. מה שעוד תואם לחותמת מקבל את החדר כפי שהוא בפתיחה, לפני שמשהו משתנה */
function rememberRoom(p) { if (!p || !p.room) return; (p.renders || []).forEach(r => { if (!r.geo && r.status === 'done' && r.stamp === designStamp(p)) r.geo = geoOf(p); }); }
function staleWhy(r) {
  const od = otherDesign(r); if (od) return `ההדמיה שייכת לעיצוב "${od.name}", ולא לעיצוב הפתוח.`;
  const g = r.geo, d = geoDiff(g, geoOf(P));
  return 'ההדמיה הזו היא של סידור קודם, ולא של החדר כפי שהוא עכשיו. ' + (d === 'size' ? `החדר היה ${g.r[0]}×${g.r[1]} מ׳, ועכשיו הוא ${r2(P.room.L)}×${r2(P.room.W)} מ׳.` : d === 'sides' ? 'מאז השתנו הצדדים הפתוחים.' : d === 'openings' ? 'מאז השתנו החלון, הדלת או חצי הקיר.' : 'מאז השתנו הרהיטים או הצבעים.');
}
const freshOverview = () => P.renders.some(r => r.overview && (r.status === 'done' || r.status === 'pending') && !r.off && !staleRender(r));
let oldOpen = false;
function paintRenders() {
  const host = $('renders'); if (!host) return;
  const fig = r => `<figure${staleRender(r) && r.status === 'done' ? ' class="stale"' : ''}>${staleRender(r) && r.status === 'done' ? '<div class="stalenote">' + esc(staleWhy(r)) + '</div>' : ''}${(() => { const ph = r.photoId && P.photos.find(p => p.id === r.photoId); return ph ? `<div class="vsphoto"><img src="${ph.data}" alt=""><span>התמונה שבחרת${ph.cam ? '' : ' (לא מכוילת)'}</span></div>` : ''; })()}${r.off ? '<div class="stalenote">⛔ ההדמיה הזו לא תואמת לחדר: ה-AI צייר משהו אחר מהתלת-ממד. היא לא נכנסת לדוח. כדאי ליצור שוב.</div>' : r.loose ? '<div class="stalenote">⚠ התמונה הזו לא הותאמה, ולכן הזווית היא ניחוש. ההדמיה לא נכנסת לדוח. בשלב 3 מסמנים בה נקודות ויוצרים שוב.</div>' : ''}${r.url ? `<div class="pair"><button type="button" class="ropen" data-ropen="${esc(r.id)}" title="פתיחה בגדול והורדה, עם השלטים">${withLabels(`<img src="${esc(r.url)}" alt="">`, r.labels, r)}</button>${r.scene ? `<img class="src3d" src="${r.scene}" alt="" title="התלת-ממד שממנו נוצרה ההדמיה">` : ''}</div>` : `<img src="${r.scene}" style="opacity:.5" alt="">`}
    <figcaption><span>${r.overview ? '<b>המרחב כולו</b> · ' : ''}${r.status === 'pending' ? '⏳ בעבודה…' : r.status === 'done' ? (r.off ? '⛔ לא תואמת לחדר · ' : '✅ ') + new Date(r.created).toLocaleString('he-IL') : '⛔ ' + esc(r.error || 'נכשל')}${r.model === 'local' ? ' · תמונה ריאליסטית מהתלת-ממד' : r.model ? ' · ' + esc((E.RENDER_MODELS.find(m => m.id === r.model) || {}).name || r.model) : ''}</span>
    <span><label><input type="checkbox" data-pick="${r.id}"${r.inReport && !staleRender(r) ? ' checked' : ''}${staleRender(r) ? ' disabled title="ההדמיה לא תואמת לעיצוב הפתוח"' : ''}> בדוח</label> <button data-rdel="${r.id}">🗑</button></span></figcaption></figure>`;
  const old = P.renders.filter(r => staleRender(r) && r.status === 'done').reverse(), now = P.renders.filter(r => !old.includes(r)).reverse(), done = now.filter(r => r.status === 'done' && !r.off);
  // רק ההדמיות של החדר כפי שהוא עכשיו מוצגות יחד. הדמיות של סידור קודם מקופלות בנפרד, כדי שלא ישוו בין שני חדרים שונים
  host.innerHTML = !P.renders.length ? '<p class="hint">עוד אין הדמיות.</p>' : (now.length ? now.map(fig).join('') : '<p class="fitbox">החדר השתנה מאז ההדמיות הקודמות, ועוד אין הדמיה שלו כפי שהוא עכשיו. לוחצים על "יצירת הדמיה".</p>')
    + (old.length ? `<details class="oldr"${oldOpen ? ' open' : ''}><summary>הדמיות מסידורים קודמים (${old.length})</summary><div class="renders">${old.map(fig).join('')}</div></details>` : '');
  const dt = host.querySelector('.oldr'); if (dt) dt.ontoggle = () => { oldOpen = dt.open; if (dt.open) { paintSignFix(dt); tidyLabels(dt); } };
  paintSignFix(host); tidyLabels(host);
  host.querySelectorAll('[data-ropen]').forEach(b => b.onclick = () => openRender(P.renders.find(r => r.id === b.dataset.ropen)));
  host.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => { P.renders.find(r => r.id === c.dataset.pick).inReport = c.checked; save(); });
  host.querySelectorAll('[data-rdel]').forEach(b => b.onclick = () => { P.renders = P.renders.filter(r => r.id !== b.dataset.rdel); save(); paintRenders(); });
}
/* כל מה שהדמיה צריכה מהזווית הנוכחית: shot = הצילום כפי שהוא; aiShot = בלי שלטים, נשלח למודל; layer = השלטים בלבד על רקע שקוף, מונחים על ההדמיה;
   view = הפריטים והקירות שהמצלמה רואה, כדי שהמודל לא ימציא את מה שמאחוריה */
function capture(sc) {
  const signs = signsFor(sc, P.items), layer = sc.signLayer(2336), hide = (signs.length || layer) && signFixOn(), shot = sc.snapshot(1280), view = Object.assign(sc.view(), { centralWall: P.centralWall, accentWall: E.accentWallOf(P.room, P.items, P.centralWall, P.look) });
  return { shot, signs, view, labels: labelsFor(sc, P.items), aiShot: hide ? sc.snapshot(1280, { hideSigns: true }) : null, layer };
}
async function renderShot({ shot, aiShot, labels, signs, layer, view }, ph, all) {
  const rec = { overview: all ? all.mode : undefined, id: E.uid('r'), stamp: designStamp(P), geo: geoOf(P), designs: P.designId ? [P.designId] : [], photoId: ph ? ph.id : null, scene: shot, labels: labels || [], signs: signs || [], layer: layer || null, model: P.renderModel || 'sunburst', status: 'pending', created: Date.now(), inReport: true, loose: !!(ph && !ph.matched) };
  if (rec.loose) rec.inReport = false; // הזווית היא ניחוש: לא נכנסת לדוח מעצמה
  P.renders.push(rec); P.lastScene = shot; save(); paintRenders();
  try {
    const r = await api('mk_render', { prompt: (P.promptManual && P.prompt && !all ? P.prompt : promptOf({ signsHidden: !!aiShot, view, photo: !!ph || !!(all && P.photos.length), overview: all && all.mode, matched: all && all.refs.length })) + (ph && P.usePhoto ? '\nThe real-room photo shows the room as it is today. Treat it as an empty shell: take only bare wall paint, floor, ceiling, windows, doors and daylight from it. Remove everything that is in it today (whiteboard, boards, posters, cabinets, AC units, furniture); none of it appears in the result.' : ''), scene: aiShot || shot, photo: ph && P.usePhoto ? ph.data : null, usePhoto: !!P.usePhoto, refs: (P.styleRef !== false ? styleRefs(P).filter(x => !(all && all.refs.length && x.kind === 'style') && !(x.kind === 'lego' && !P.items.some(i => i.code === 'LG1' && view.items[i.id] && view.items[i.id].share > 0.015))) : []).concat(all ? all.refs : []), model: P.renderModel || 'sunburst', aspect: '4:3' }, 120000);
    rec.request_id = r.request_id; save(); poll(rec);
  } catch (e) { rec.status = 'error'; rec.error = e.message; save(); paintRenders(); }
  return rec;
}
/* ---------- הדמיה כוללת (אייל 30.12: "בסוף צריך לייצר גם תמונה שיש לה הדמייה כוללת שהיא המשך של התמונות הקיימות") ----------
   תמיד מאותו כיוון של התמונה הראשית, כדי שקיר החלון, חצי הקיר והשמאל והימין יהיו באותו מקום בשתי ההדמיות (אייל 2.1.2027: "אין התאמה בכלל").
   הכלי בוחר את הנקודה: מאחורי המצלם, גבוה יותר, ולא מעל חצי קיר. אם משם לא רואים הכל, אותו כיוון מלמעלה, בלי הקיר הקרוב */
async function overviewShot(sc) {
  const R = P.room, H = R.H || 2.8, asp = 4 / 3, big = P.items.filter(i => C[i.code] && !['chair', 'cnc', 'pouf'].includes(C[i.code].type)), cw = P.centralWall;
  const ph = P.photos.find(p => p.cam && p.matched) || P.photos.find(p => p.cam), face = ph ? yawWall(ph.cam.yaw) : cw || 'N', flip = OPP[face] === cw, adj = 'NS'.includes(face) ? ['E', 'W'] : ['N', 'S'], near = flip ? adj.find(w => E.isOpen(R, w)) || adj[0] : OPP[face]; // קיר הכוח מאחורי המצלם: מסתכלים מהצד הפתוח, ואז רואים גם אותו וגם את קיר החלון. מבט הפוך נראה כמו חדר אחר
  const len = E.wallLen(R, near), D = near === 'N' || near === 'S' ? R.W : R.L, pt = (t, d) => near === 'S' ? [t, d] : near === 'N' ? [t, R.W - d] : near === 'W' ? [d, t] : [R.L - d, t];
  const aim = ([x, y], h, [tx, ty], th, fov) => ({ x, y, h, yaw: Math.atan2(tx - x, ty - y) * 180 / Math.PI, pitch: Math.atan2(th - h, Math.hypot(tx - x, ty - y)) * 180 / Math.PI, fov });
  const frame = async (cam, cut) => { sc.setCamera(cam); sc.cutaway(cut); for (let i = 0; i < 2; i++) await nextFrame(); const v = sc.view(); return { cam, cut, v, cover: big.length ? big.filter(i => v.items[i.id]).length / big.length : 1 }; };
  const best = l => l.sort((a, b) => b.score - a.score)[0], inside = [], cuts = [], free = t => E.openGaps(R, near).some(g => t > g[0] + 0.2 && t < g[1] - 0.2);
  const backs = P.items.filter(i => C[i.code] && i.wall === near && !C[i.code].wallMount && C[i.code].type !== 'panel' && C[i.code].h > 1.2).length; // רהיט גבוה על הקיר שהוסר היה מראה רק את הגב שלו
  // קיר הכוח על קיר צד: מסתכלים באלכסון מהצד שמולו, והקיר הגבוה שם יורד גם הוא (חצי קיר נשאר). מלפנים רואים את קיר הכוח רק מהצד, בלי הכותרת
  const sideCut = !flip && cw && cw !== near && cw !== OPP[near] ? OPP[cw] : null, far = sideCut && (near === 'N' || near === 'S' ? sideCut === 'E' : sideCut === 'N') ? 1 : -1, TURN = 0.62;
  for (const f of sideCut ? [0.5, 0.3, 0.7, 0] : [0.5, 0.3, 0.7]) {
    const turn = f === 0;
    const t = len * f, a = f > 0.7 || f < 0.3 ? null : await frame(aim(pt(t, free(t) ? -1.3 : 0.2), Math.min(2.1, H - 0.4), pt(len / 2, D * 0.6), 0.75, 72), null); if (a) inside.push(Object.assign(a, { score: a.cover + (a.v.walls[cw] ? 0.1 : 0) - Math.abs(f - 0.5) * 0.1 }));
    const box = []; for (const x of [0, len]) for (const d of [0, D]) for (const z of [0, H]) if (!(z && !d)) box.push([...pt(x, d), z]); // מתרחקים עד שכל החדר בתוך התמונה
    const up = backs ? [0.46, 0.89] : [0.74, 0.67]; // רהיט גבוה על הקיר שהוסר: מסתכלים תלול יותר, מעליו
    let cam; for (let d = 2; d < 40; d += 0.25) { // המצלמה מכוונת כך שהחדר באמצע התמונה לגובה, וממלא אותה: בתמונה עם שוליים ריקים המודל מגדיל את החדר והשלטים לא יושבים
      cam = aim(turn ? pt(len / 2 + far * d * up[0] * Math.sin(TURN), D / 2 - d * up[0] * Math.cos(TURN)) : pt(t, D / 2 - d * up[0]), 0.7 + d * up[1], pt(len / 2, D / 2), 0.7, 36); let q;
      for (let i = 0; i < 4; i++) { q = box.map(p => CF.project(cam, asp, p)); if (q.some(x => !x)) break; const v = q.map(x => x.v); cam.pitch += (0.5 - (Math.min(...v) + Math.max(...v)) / 2) * 36; }
      if (q.every(x => x && x.u > 0.05 && x.u < 0.95 && x.v > 0.05 && x.v < 0.95)) break; }
    const c = await frame(cam, turn ? [near, sideCut] : [near]), floor = big.filter(i => !C[i.code].wallMount && C[i.code].type !== 'panel' || i.wall === cw); cuts.push(Object.assign(c, { score: floor.filter(i => c.v.items[i.id]).length / (floor.length || 1) + 0.3 * c.cover - (turn ? -1 : Math.abs(f - 0.5) * 0.1) }));
  }
  const a = best(inside), pick = !flip && a.cover >= 0.9 && (a.v.walls[cw] || !cw) ? a : best(cuts);
  sc.setCamera(pick.cam); sc.cutaway(pick.cut); await new Promise(r => setTimeout(r, 400)); await sc.ready(); sc.cutaway(pick.cut);
  return Object.assign(capture(sc), { mode: pick.cut ? 'cut' : 'room' });
}
/* ההדמיות הגמורות של התמונות, האחרונה לכל תמונה: מהן ההדמיה הכוללת לוקחת חומרים, צבעים ואור */
const photoRenders = () => { const seen = new Set(); return P.renders.slice().reverse().filter(r => r.photoId && r.model !== 'local' && r.status === 'done' && r.url && !r.off && !r.loose && !staleRender(r) && !seen.has(r.photoId) && seen.add(r.photoId)); };
const renderOverview = cap => renderShot(cap, null, { mode: cap.mode, refs: photoRenders().slice(0, 2).map(r => ({ kind: 'match', url: r.url })) });
async function startOverview() {
  $('goAll').disabled = true;
  try { await need3d(); if (!$('three')) return; const sc = createScene($('three')); sc.update(P.room, P.items, P.centralWall, P.look); await sc.ready(); const cap = await overviewShot(sc); sc.dispose(); await renderOverview(cap); }
  catch (e) { toast(e.message, 6000); } finally { if ($('goAll')) $('goAll').disabled = false; }
}
let allRun = 0;
async function startRenders() {
  // תמונות מכוילות → הדמיה לכל אחת מהזווית שלה. בלי תמונות → הדמיה מזווית ברירת מחדל (מהכניסה אל הקיר המרכזי)
  if (photoSel && !(P.photos.find(p => p.id === photoSel) || {}).cam) return toast('לתמונה הזו עוד אין זווית מכוילת, ולכן אי אפשר להשוות אליה. בשלב 3 בחרו אותה, כוונו את המצלמה ולחצו "שמירת מצלמה"', 7000);
  let targets = photoSel ? P.photos.filter(p => p.id === photoSel) : P.photos.filter(p => p.cam);
  const fromScene = !targets.length;
  if (fromScene) targets = [null];
  const okd = await askMatch(targets); if (!okd) return; if (okd === 'ready') targets = targets.filter(p => p.matched);
  $('go').disabled = true;
  try { await need3d(); } catch (e) { if ($('go')) $('go').disabled = false; return toast(e.message, 6000); }
  if (!$('three')) return;
  const sc = createScene($('three'));
  sc.update(P.room, P.items, P.centralWall, P.look);
  const p0 = P, recs = [];
  for (const ph of targets) {
    if (P !== p0) { toast('ההדמיות שעוד לא התחילו נעצרו, כי נפתח עיצוב אחר', 6000); break; }
    sc.setCamera((ph && ph.cam) || defaultCam());
    await new Promise(r => setTimeout(r, 400)); await sc.ready();
    recs.push(await renderShot(capture(sc), ph || null));
  }
  // כל התמונות נשלחו: בסוף גם הדמיה כוללת. גם אחרי תמונה אחת, אם אין עדיין הדמיה כוללת של הסידור הזה: כך שתי ההדמיות הן תמיד של אותו חדר. מחכים שיסתיימו, כדי שהיא תהיה המשך שלהן
  const run = ++allRun, all = (!photoSel || !freshOverview()) && !fromScene && P === p0 && recs.some(x => x.status !== 'error') ? await overviewShot(sc) : null, stamp = designStamp(P);
  sc.dispose();
  if ($('go')) $('go').disabled = false;
  if (!all) return;
  if ($('rst')) $('rst').textContent = 'ההדמיה הכוללת תיווצר מיד אחרי שההדמיות של התמונות יסתיימו. להשאיר את הדף פתוח.';
  for (let i = 0; i < 200 && recs.some(x => x.status === 'pending'); i++) await new Promise(r => setTimeout(r, 2000));
  if (run !== allRun) return; // התחיל סבב חדש, וההדמיה הכוללת שלו תבוא במקום
  if ($('rst')) $('rst').textContent = '';
  if (P === p0 && designStamp(P) === stamp) await renderOverview(all); else toast('ההדמיה הכוללת לא נוצרה, כי העיצוב השתנה בינתיים. אפשר ליצור אותה בכפתור "הדמיה כוללת"', 7000);
}
function defaultCam(toWall) {
  // עומדים ליד הקיר שמול הקיר המרכזי ומסתכלים אליו
  const R = P.room, cw = toWall || P.centralWall || 'N';
  const pos = { N: { x: R.L / 2, y: 0.35, yaw: 0 }, S: { x: R.L / 2, y: R.W - 0.35, yaw: 180 }, E: { x: 0.35, y: R.W / 2, yaw: 90 }, W: { x: R.L - 0.35, y: R.W / 2, yaw: -90 } }[cw];
  // בפינה עומדים בתוך הגן, 1.3 מ׳ מחוץ לצד הפתוח, ורואים את כולה
  if (E.isOpen(R, OPP[cw])) { if (cw === 'N') pos.y = -1.3; else if (cw === 'S') pos.y = R.W + 1.3; else if (cw === 'E') pos.x = -1.3; else pos.x = R.L + 1.3; }
  // הסוכך של פינת הצל לא מסתיר את המבט: אם הנקודה מתחתיו, עומדים לפניו
  P.items.filter(i => C[i.code] && C[i.code].type === 'shade').forEach(i => {
    const b = E.bbox(E.footprint(i)), m = 0.25; if (pos.x < b.x0 - m || pos.x > b.x1 + m || pos.y < b.y0 - m || pos.y > b.y1 + m) return;
    if (cw === 'N') pos.y = b.y1 + m; else if (cw === 'S') pos.y = b.y0 - m; else if (cw === 'E') pos.x = b.x1 + m; else pos.x = b.x0 - m;
  });
  return Object.assign({ h: 1.6, pitch: -10, fov: 70 }, pos);
}
/* הדמיה שלא דומה לתלת-ממד שממנו נוצרה לא מוצגת כגמורה (אייל 30.12: יצא תקריב של שולחן לגו מתמונת הייחוס) */
async function checkRender(rec) {
  if (!rec.scene) return;
  try {
    let gray = null; const px = im => { const c = document.createElement('canvas'); c.width = 96; c.height = 72; const m = document.createElement('canvas'); m.width = 384; m.height = 288; const g = m.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 384, 288); { const d = g.getImageData(0, 0, 384, 288).data; gray = new Float32Array(384 * 288); for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; } const q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(m, 0, 0, 96, 72); return q.getImageData(0, 0, 96, 72).data; };
    const read = async () => { try { return px(await loadImg(rec.url + (rec.url.includes('?') ? '&' : '?') + 'c=1', true)); } catch (e) { return px(await loadImg((await api('mk_render_image', { url: rec.url }, 60000)).data)); } };
    const a = px(await loadImg(rec.scene)), ga = CF.grad(gray, 384, 288), b = await read(), gb = CF.grad(gray, 384, 288); rec.match = Math.round(CF.sameScene(a, b, 96, 72) * 100) / 100; if (rec.match < CF.SAME) { rec.off = true; rec.inReport = false; }
    else if (rec.layer) { const ar = signAreas(await loadImg(rec.layer)); rec.fix = ar.map(b => Object.assign({ b }, CF.localShift(ga, gb, 384, 288, [b[0] - 0.06, b[1] - 0.08, b[2] + 0.06, b[3] + 0.08], ar, 0.05))).filter(f => f.dx || f.dy).map(f => ({ b: f.b, dx: f.dx, dy: f.dy })); }
  } catch (e) { console.warn('render check', e); }
}
const polling = new Set();
async function poll(rec) {
  if (polling.has(rec.id) || !rec.request_id) return; polling.add(rec.id);
  for (let i = 0; i < 60 && rec.status === 'pending'; i++) {
    await new Promise(r => setTimeout(r, 5000));
    try {
      const r = await api('mk_render_status', { request_id: rec.request_id }, 30000);
      if (r.status === 'completed' && r.url) { rec.url = r.url; await checkRender(rec); rec.status = 'done'; }
      else if (/failed|nsfw|cancel/.test(r.status)) { rec.status = 'error'; rec.error = r.status; }
    } catch (e) { if (i > 3) { rec.status = 'error'; rec.error = e.message; } }
  }
  if (rec.status === 'pending') { rec.status = 'error'; rec.error = 'עבר זמן רב מדי'; }
  polling.delete(rec.id); save(); paintRenders();
}

/* ---------- שלב 5: פלט ---------- */
function viewOut() {
  const issues = E.validate(P.room, P.items), b = E.bom(P.items);
  const renders = P.renders.filter(r => r.inReport && r.url && !staleRender(r)); // הדמיות מתכנון קודם לא נכנסות לדוח
  const scene = P.lastScene, lastAll = renders.filter(r => r.overview).pop(), flat = renders.filter(r => !r.overview);
  $('main').innerHTML = `<div class="row noprint" style="justify-content:center;margin-bottom:12px"><button class="btn" id="print">🖨 הדפסה / שמירה כ-PDF</button><button class="btn ghost" id="snap">📸 צילום תלת-ממד עדכני</button></div>
  <div class="row noprint" style="justify-content:center;margin:-4px 0 10px"><label class="hint"><input type="checkbox" id="lblOnO"${showLabels() ? ' checked' : ''}> 🏷 תוויות הסבר על ההדמיות</label></div>
  <div class="card noprint" id="priceCard" style="max-width:1000px;margin:0 auto 14px"></div>
  <div class="report">
    <div class="rh"><div><h1>תכנון מרחב מייקרים · ${esc(P.name)}</h1><div class="muted">${new Date().toLocaleDateString('he-IL')} · לפי תקן מעוף לחינוך</div></div><img src="assets/maof-logo.png" alt="מעוף לחינוך"></div>
    <section class="two">
      <div><h3>תוכנית קומה (מ׳)</h3>${planSvg(P.room, P.items, P.centralWall)}</div>
      <div><h3>נתוני החדר</h3><table class="t"><tbody>
        <tr><td>מידות</td><td class="ltr">${r2(P.room.L)} × ${r2(P.room.W)} m · H ${r2(P.room.H || 2.8)}</td></tr>
        <tr><td>שטח</td><td>${r2(P.room.L * P.room.W)} מ״ר</td></tr>
        <tr><td>קיר מרכזי</td><td>${esc(E.WALL_NAMES[P.centralWall] || '')}</td></tr>
        <tr><td>מקור המידות</td><td>${!P.estimate ? 'הזנה ידנית' : !missingOf(P).length ? 'מדידה בחדר' : 'הערכה מתמונות (ביטחון ' + estPct(P) + '%)' + (measuredOf(P).length ? '. נמדדו: ' + measuredOf(P).map(m => m[1]).join(', ') : '') + '. עוד לא נמדדו: ' + missingOf(P).join(', ')}</td></tr>
        ${LS ? `<tr><td>ציון אדריכלי</td><td>${LS.score(P.room, P.items, scoreOpts()).total}/100</td></tr>
        <tr><td>תאורה</td><td>${LS.CFG.lux.work} לוקס על שולחן הנגרים ושולחנות העבודה, ${LS.CFG.lux.general} לוקס כללי, בלי סנוור (EN 12464-1)</td></tr>
        <tr><td>בטיחות</td><td>מטף ועזרה ראשונה ליד הדלת עם מטר פנוי מולם; משקפי מגן ואוזניות על לוח התלייה</td></tr>` : ''}
        <tr><td>בדיקת חוקים</td><td>${issues.filter(i => i.level === 'error').length ? '⛔ ' + issues.filter(i => i.level === 'error').length + ' שגיאות' : '✅ תקין'}${issues.filter(i => i.level === 'warn').length ? ' · ⚠️ ' + issues.filter(i => i.level === 'warn').length + ' הערות' : ''}</td></tr>
      </tbody></table>
      ${issues.length ? '<ul class="issues" style="margin-top:8px">' + issues.map(i => `<li class="${i.level}">${esc(i.msg)}</li>`).join('') + '</ul>' : ''}
      ${scene ? `<h3 style="margin-top:12px">סצנה בקנה מידה</h3><img class="full" src="${scene}" alt="">` : ''}</div>
    </section>
    ${(() => { // השוואה סופית: תמונת הייחוס של החדר מול ההדמיה מאותה זווית (אייל 23.12)
      const pairs = renders.map(r => ({ r, ph: P.photos.find(p => p.id === r.photoId && p.cam) })).filter(x => x.ph);
      const seen = new Set(), last = pairs.slice().reverse().filter(x => !seen.has(x.ph.id) && seen.add(x.ph.id)).reverse(); // ההדמיה האחרונה לכל תמונה
      if (!last.length) return P.photos.length ? '<section class="noprint"><p class="hint">להשוואה לפני/אחרי מאותה זווית: בשלב 3 בוחרים תמונה, מיישרים את המצלמה, שומרים מצלמה לתמונה, ויוצרים לה הדמיה.</p></section>' : '';
      return `<section><h3>השוואה: המרחב היום מול ההדמיה, מאותה זווית</h3>${last.map(x => `<div class="cmp"><figure><img class="full" src="${x.ph.data}" alt=""><figcaption>היום</figcaption></figure><figure>${withLabels(`<img class="full" src="${esc(x.r.url)}" alt="">`, x.r.labels, x.r)}<figcaption>אחרי: מרחב מייקרים מעוף</figcaption></figure></div>`).join('')}</section>`;
    })()}
    ${flat.length ? `<section><h3>הדמיות</h3><div class="two">${flat.map(r => withLabels(`<img class="full" src="${esc(r.url)}" alt="">`, r.labels, r)).join('')}</div></section>` : ''}
    ${lastAll ? `<section><h3>המרחב כולו: ההמשך של התמונות</h3>${withLabels(`<img class="full" src="${esc(lastAll.url)}" alt="">`, lastAll.labels, lastAll)}</section>` : ''}
    <section><h3>רשימת כמויות</h3><table class="t"><thead><tr><th>קוד</th><th>פריט</th><th>מידות (מ״מ)</th><th>כמות</th><th>הערה</th></tr></thead><tbody>
      ${b.map(r => `<tr><td class="ltr">${r.comfort ? '—' : esc(r.code)}</td><td>${esc(E.clientName(r))}</td><td class="ltr">${Math.round(r.w * 1000)}×${Math.round(r.d * 1000)}×${Math.round(r.h * 1000)}</td><td>${r.qty}</td><td class="muted">${C[r.code] && C[r.code].type === 'chair' && b.some(x => C[x.code] && C[x.code].type === 'round') ? 'כולל הכיסאות של השולחנות העגולים' : r.dimGuess ? 'מידות משוערות, ייסגרו לפני הייצור' : r.optional ? 'אופציונלי' : ''}</td></tr>`).join('')}
      <tr><td class="ltr">—</td><td>הובלה והתקנה</td><td></td><td>1</td><td></td></tr>
    </tbody></table></section>
  </div>`;
  paintPricing();
  $('lblOnO').onchange = () => { P.showLabels = $('lblOnO').checked; save(); viewOut(); };
  paintSignFix($("main")); tidyLabels($("main"));
  $('print').onclick = () => window.print();
  $('snap').onclick = async () => { P.lastScene = (await shoot())[0].data; save(); viewOut(); };
}

/* צילומי תלת-ממד עדכניים של החדר: מהזווית של התמונה המכוילת (או מהכניסה). both = להצעת המחיר: מבט אל הקיר המרכזי ומבט ממנו */
// שתי פינות פנויות מארונות גבוהים, כדי שהמצלמה לא תעמוד בתוך רהיט
function cornerCams() {
  const R = P.room, d = 0.35, tall = P.items.filter(i => C[i.code] && !C[i.code].wallMount && (i.h || C[i.code].h) > 1.2);
  return [[d, d], [R.L - d, R.W - d], [R.L - d, d], [d, R.W - d]].map(([x, y]) => ({ x, y, h: 1.9, pitch: -16, fov: 72, yaw: Math.atan2(R.L / 2 - x, R.W / 2 - y) * 180 / Math.PI, near: Math.min(9, ...tall.map(i => Math.hypot(i.x - x, i.y - y))) }))
    .sort((a, b) => (b.near > 1.3) - (a.near > 1.3)).slice(0, 2);
}
// both = כל התמונות להצעת המחיר: שני כיוונים, שתי פינות ומבט על
async function shoot(both) {
  await need3d();
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:960px;opacity:0;pointer-events:none;z-index:-1'; document.body.appendChild(d);
  const sc = createScene(d), ph = P.photos.find(p => p.cam), out = [];
  sc.update(P.room, P.items, P.centralWall, P.look);
  await sc.ready();
  const opp = { N: 'S', S: 'N', E: 'W', W: 'E' };
  for (const cam of both ? [defaultCam(), defaultCam(opp[P.centralWall || 'N']), ...cornerCams()] : [ph ? ph.cam : defaultCam()]) {
    sc.setCamera(cam); await new Promise(r => setTimeout(r, 500));
    out.push({ data: sc.snapshot(1280), labels: labelsFor(sc, P.items) });
  }
  if (both) {
    d.style.width = Math.round(960 * Math.min(1.8, Math.max(0.6, P.room.L / P.room.W))) + 'px'; sc.resize(); sc.setTop(); await new Promise(r => setTimeout(r, 500));
    out.push({ data: sc.snapshot(1280), labels: [] });
  }
  sc.dispose(); d.remove(); return out;
}

/* ---------- שלב 6: הצעת מחיר ללקוח ----------
   המסמך (#qdoc) מקבל רק את clientQuote (שם, מחיר וכמויות). העלויות והעריכה נמצאות רק בכרטיס #qedit, שלא מודפס */
let quoteShots = null; // צילום התלת-ממד להצעה, לא נשמר באחסון; מתרענן כשהתכנון משתנה
function viewQuote() {
  const q = upgradeQuote(quoteState()), packs = () => E.quotePackages(currentPricing(), P.items, q); let doc = E.clientQuote(packs());
  if (!q.date) q.date = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  if (!q.days) q.days = 30;
  const T = Object.assign({ free: 4, hours: 20, rate: 600 }, q.training), chosen = () => q.extras.some(x => x.id === 'training');
  // לוח הצל של יאשה: תוספת לבחירה במחיר מיוחד, מחוץ לסכום. מופיע מעצמו בחבילת הבסיס לגן, ולא כשהוא כבר בחדר או בסכום
  const shIn = () => P.items.some(i => i.code === 'Y1') || q.extras.some(x => x.id === 'shadow'), shOn = () => (q.shadowOn != null ? q.shadowOn : !!(P.prefs && P.prefs.basic)) && !shIn(), sh = () => E.shadowOffer(q.shadowMarkup);
  // ההקדמה לא מבטיחה ריהוט שהוסר מההצעה
  const defaults = () => { const gone = new Set(packs().off.map(o => String(o.id).split(':')[0])); return quoteDefaults(Object.assign({}, P, { items: P.items.filter(i => !gone.has(i.code) && !(gone.has('SFT') && (i.code === 'C1' || i.code === 'C2'))) }), E, r2, doc); };
  let def = defaults();
  const done = P.renders.filter(r => r.url && r.status === 'done'), renders = done.filter(r => !staleRender(r)).sort((a, b) => !!a.overview - !!b.overview), old = done.filter(r => staleRender(r) && !otherDesign(r)).length;
  const key = JSON.stringify([P.id, P.room, P.items, P.look]);
  if (!quoteShots || quoteShots.key !== key) quoteShots = null;
  // תמונות החדר היום: המכוילות, ואם אין אז ארבע הראשונות
  const today = P.photos.some(p => p.cam) ? P.photos.filter(p => p.cam).map(p => p.id) : P.photos.slice(0, 4).map(p => p.id);
  const shotPic = (n, name, caption) => { const s = quoteShots && quoteShots.list[n]; return { id: ['shot', 'shot2', 'shot3', 'shot4', 'top'][n], kind: n === 4 ? 'top' : 'shot', name, caption, on: n === 4 || renders.filter(r => r.inReport !== false).length < 3, html: s ? `<img src="${s.data}" alt="">` : '<p class="hint">מכין תמונה…</p>', plain: s && `<img src="${s.data}" alt="">` }; };
  const pics = () => P.photos.map((p, i) => ({ id: p.id, kind: 'today', name: 'החדר היום, תמונה ' + (i + 1), caption: 'המרחב היום', on: today.includes(p.id), html: `<img src="${p.data}" alt="">` }))
    .concat(renders.map((r, i) => ({ id: r.id, kind: r.overview ? 'overview' : 'render', name: r.overview ? 'הדמיה כוללת' : 'הדמיה ' + (i + 1), caption: r.overview ? 'המרחב כולו' : 'הדמיה של המרחב', on: r.inReport !== false, html: withLabels(`<img src="${esc(r.url)}" alt="">`, r.labels, r), plain: `<div class="lblwrap"><img src="${esc(r.url)}" alt="">${signFixHtml(r)}</div>` })),
      shotPic(0, 'תלת-ממד, מבט אל קיר הכלים', 'מבט אל קיר הכלים'), shotPic(1, 'תלת-ממד, מבט לכיוון השני', 'מבט לכיוון השני'), shotPic(2, 'תלת-ממד, מהפינה', 'מבט מהפינה'), shotPic(3, 'תלת-ממד, מפינה נוספת', 'מבט מפינה נוספת'), shotPic(4, 'תלת-ממד, מבט על', 'המרחב בפריסה, מבט על'),
      { id: 'plan', kind: 'plan', name: 'תוכנית קומה', caption: 'תוכנית קומה (מ׳)', on: true, html: planSvg(P.room, P.items, P.centralWall) })
    .map(p => Object.assign(p, { on: q.pics[p.id] != null ? q.pics[p.id] : p.on }));
  const F = (k, label, inp) => `<div class="f"><label>${label}</label>${inp}</div>`;
  const val = k => q[k] != null ? q[k] : def[k];
  $('main').innerHTML = `<div class="qgrid"><div class="card noprint">
      <h2>פרטי ההצעה</h2>
      ${F('to', 'לכבוד (שם)', `<input data-q="to" value="${esc(q.to)}" placeholder="שם איש או אשת הקשר">`)}
      ${F('role', 'תפקיד (לא חובה)', `<input data-q="role" value="${esc(q.role)}" placeholder="למשל: מנהל/ת בית הספר">`)}
      ${F('school', 'בית ספר / מוסד', `<input data-q="school" value="${esc(q.school)}">`)}
      <div class="row" style="flex-wrap:nowrap">${F('date', 'תאריך', `<input type="date" data-q="date" value="${esc(q.date)}">`)}${F('days', 'תוקף (ימים)', `<input type="number" min="1" data-q="days" value="${esc(q.days)}">`)}</div>
      ${F('intro', 'חזון (פתיחת ההצעה)', `<textarea data-q="intro" rows="9">${esc(val('intro'))}</textarea>`)}
      ${F('uses', 'מה עושים בחדר (שורה לכל שימוש, כותרת: הסבר)', `<textarea data-q="uses" rows="6">${esc(val('uses'))}</textarea>`)}
      ${F('addons', 'תוספות אפשריות, בלי מחיר (שורה לכל תוספת)', `<textarea data-q="addons" rows="5">${esc(val('addons'))}</textarea>`)}
      <div class="f"><label>הדרכת צוות</label><div class="qtr"><label>שעות כלולות <input type="number" min="0" data-tr="free" value="${T.free}"></label><label>שעות בחבילה <input type="number" min="0" data-tr="hours" value="${T.hours}"></label><label>₪ לשעה <input type="number" min="0" data-tr="rate" value="${T.rate}"></label></div>
        <span class="hint">השעות הכלולות מופיעות בלי חיוב. החבילה מופיעה כתוספת לבחירה, מחוץ לסכום. 0 = לא יופיע.</span> <button class="lnk" id="qTrain">הלקוח בחר בחבילה: להוסיף לסכום</button></div>
      ${shIn() ? '' : `<div class="f"><label>לוח צל, תוספת במחיר מיוחד</label><div class="qtr"><label><input type="checkbox" id="shOn"${shOn() ? ' checked' : ''}> להציע בהצעה</label><label>רווח % <input type="number" min="0" id="shPct" value="${sh().markup}"></label></div>
        <span class="hint" id="shInfo"></span> <button class="lnk" id="shAdd">הלקוח בחר בלוח הצל: להוסיף לסכום</button></div>`}
      ${F('age', 'התאמה לגיל', `<textarea data-q="age" rows="4">${esc(val('age'))}</textarea>`)}
      ${F('pay', 'תנאי תשלום (____ = קו למילוי)', `<textarea data-q="pay" rows="2">${esc(val('pay'))}</textarea>${q.payOld ? `<span class="hint">הנוסח הקודם בחדר הזה: ${esc(q.payOld)}</span>` : ''}`)}
      ${F('time', 'לוח זמנים', `<textarea data-q="time" rows="2" placeholder="אם נשאר ריק, יודפס קו למילוי">${esc(val('time'))}</textarea>`)}
      ${F('excluded', 'מה לא כלול במחיר (שורה לכל סעיף)', `<textarea data-q="excluded" rows="3">${esc(val('excluded'))}</textarea>`)}
      ${F('terms', 'הערות ותנאים (שורה לכל סעיף)', `<textarea data-q="terms" rows="5">${esc(val('terms'))}</textarea>`)}
      <button class="lnk" id="qReset">↺ חזרה לנוסח ברירת המחדל</button>
      <div class="f" style="margin-top:10px"><label>תמונות בהצעה</label>${pics().map(p => `<label class="qpic"><input type="checkbox" data-pic="${esc(p.id)}"${p.on ? ' checked' : ''}> ${esc(p.name)}</label>`).join('')}${renders.length ? (old ? `<span class="hint">עוד ${old} הדמיות נוצרו לפני השינויים האחרונים בתכנון ולכן לא נכנסות להצעה.</span>` : '') : `<div class="fitbox">${old ? `לחדר יש ${old} הדמיות, אבל כולן נוצרו לפני השינויים האחרונים בתכנון ולא תואמות לחדר, ולכן הן לא בהצעה.` : 'עוד אין הדמיות לחדר הזה.'} בינתיים מופיעות תמונות התלת-ממד. <button class="lnk" id="qRender">ליצירת הדמיות עדכניות ←</button></div>`}${P.photos.length ? '' : '<span class="hint">לא הועלו תמונות של החדר. מעלים אותן בשלב 1, והן יופיעו כאן.</span>'}</div>
      ${P.estimate && missingOf(P).length ? `<div class="fitbox">המידות של החדר הן עדיין הערכה מתמונות (ביטחון ${estPct(P)}%). לפני שליחה ללקוח כדאי למדוד: ${missingOf(P).join(', ')}. <button class="lnk" id="qMeasure">לעדכון המידות ←</button></div>` : ''}
      <div class="row"><button class="btn" id="qPrint">🖨 הדפסה / שמירה כ-PDF</button><button class="btn ghost" id="qBack">לעלויות (שלב 5)</button></div>
      <p class="hint" id="qMiss"></p>
    </div><div class="qcol"><div class="card noprint" id="qedit"></div><div class="report quote" id="qdoc"></div></div></div>`;
  const draw = () => {
    $('qdoc').innerHTML = quoteDoc({ to: q.to, role: q.role, school: q.school, date: fmtDate(q.date), until: fmtDate(addDays(q.date, q.days)), intro: val('intro'), uses: val('uses'), addons: val('addons'), age: val('age'), training: { free: T.free, hours: chosen() ? 0 : T.hours, rate: T.rate }, offers: shOn() ? [sh()].map(o => ({ name: o.name, size: o.size, price: o.price })) : [], ageGroup: P.prefs && P.prefs.age, stage: curStage(), pay: val('pay'), time: val('time'), excluded: val('excluded'), days: q.days, terms: val('terms'), quote: doc, pics: pics().filter(p => p.on) });
    paintSignFix($('qdoc')); tidyLabels($('qdoc'));
    $('qTrain').hidden = chosen() || !T.hours;
    if ($('shOn')) { const o = sh(); $('shInfo').innerHTML = `ללקוח ${ils(o.price)}. עלות ${ils(o.cost)}, רווח ${ils(o.profit)}. מופיע מחוץ לסכום.`; $('shAdd').hidden = !shOn(); }
    const miss = [['to', 'שם'], ['school', 'בית ספר']].filter(m => !q[m[0]]).map(m => m[1]).concat(/_{3,}/.test(val('pay')) ? 'יתרת התשלום' : [], val('time').trim() && !/_{3,}/.test(val('time')) ? [] : 'לוח זמנים');
    $('qMiss').textContent = miss.length ? 'עוד לא מולא: ' + miss.join(', ') + '. בהצעה יישאר שם קו ריק.' : '';
  };
  /* אחרי שינוי מציירים מחדש, ומחזירים את הסמן לשדה שאליו עברו (Tab), כדי שאפשר יהיה לעבור על כמויות ברצף */
  const edit = () => { $('qedit').innerHTML = quoteEditHtml(packs()); bindQuoteEdit($('qedit'), () => { save(); setTimeout(() => {
    if (step !== 'quote' || !$('qedit')) return;
    const f = document.activeElement, sel = f && f.tagName === 'INPUT' && $('qedit').contains(f) ? (f.dataset.pp ? `[data-pp="${f.dataset.pp}"]` : f.dataset.qe ? `[data-qe="${f.dataset.qe}"][data-id="${CSS.escape(f.dataset.id)}"]` : '') : '';
    doc = E.clientQuote(packs()); def = defaults(); TEXTS.forEach(k => { if (q[k] == null) document.querySelector(`[data-q="${k}"]`).value = def[k]; });
    draw(); edit(); const n = sel && $('qedit').querySelector(sel); if (n) { n.focus({ preventScroll: true }); n.select(); }
  }, 0); }); };
  draw(); edit();
  document.querySelectorAll('[data-q]').forEach(el => el.oninput = () => {
    const k = el.dataset.q, v = el.value;
    if (k === 'date' && !v) return;
    if (k === 'days') { if (!(+v >= 1)) return; q.days = Math.round(+v); }
    else if (TEXTS.includes(k) && v === def[k]) delete q[k]; // נוסח שלא נערך ממשיך להתעדכן עם החדר
    else q[k] = v;
    save(); draw();
  });
  document.querySelectorAll('[data-pic]').forEach(el => el.onchange = () => { q.pics[el.dataset.pic] = el.checked; save(); draw(); });
  document.querySelectorAll('[data-tr]').forEach(el => el.oninput = () => { if (el.value === '') return; T[el.dataset.tr] = Math.max(0, +el.value || 0); q.training = Object.assign({}, T); save(); draw(); });
  $('qTrain').onclick = () => { q.extras.push({ id: 'training', name: 'חבילת הדרכה על עבודה במרחב', desc: T.hours + ' שעות הדרכה לצוות', cost: 0, price: T.hours * T.rate }); save(); viewQuote(); };
  if ($('shOn')) {
    $('shOn').onchange = () => { q.shadowOn = $('shOn').checked; save(); draw(); };
    $('shPct').oninput = () => { if ($('shPct').value === '') return; q.shadowMarkup = Math.max(0, +$('shPct').value || 0); save(); draw(); };
    $('shAdd').onclick = () => { const o = sh(); q.extras.push({ id: 'shadow', name: o.name, desc: o.size, cost: o.cost, price: o.price }); save(); viewQuote(); };
  }
  $('qReset').onclick = () => { TEXTS.forEach(k => delete q[k]); save(); viewQuote(); };
  if ($('qMeasure')) $('qMeasure').onclick = () => go('room');
  if ($('qRender')) $('qRender').onclick = () => go('render');
  $('qBack').onclick = () => go('out');
  $('qPrint').onclick = async () => {
    if (shooting && !quoteShots) { toast('מכין את תמונות התלת-ממד, וההדפסה תיפתח מיד.'); await shooting; if (step !== 'quote' || !$('qdoc')) return; }
    await Promise.all([...$('qdoc').querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    const t = document.title; document.title = ['הצעת מחיר', q.school || P.name, (curDesign() || {}).name, q.date].filter(Boolean).join(' - '); // שם קובץ ה-PDF
    window.addEventListener('afterprint', () => { document.title = t; }, { once: true });
    window.print();
  };
  const shooting = quoteShots ? null : shoot(true).then(list => { quoteShots = { key, list }; if (step === 'quote' && $('qdoc')) draw(); }).catch(e => console.warn('quote shots', e));
  // התוקף שכבר הוגדר במסך ההצעות של מערכת הניהול, פעם אחת לכל חדר. תנאי התשלום הם של הצעת המייקרים (אייל 27.12)
  if (!q.termsAsked && hubGet('token')) api('quote_catalog', {}, 30000).then(c => {
    q.termsAsked = true;
    if (q.days === 30 && +c.validDays >= 1) q.days = +c.validDays;
    save(); if (step === 'quote' && $('qdoc') && !document.activeElement.matches('input,textarea,select')) viewQuote();
  }).catch(() => {});
}

/* דף שנשאר פתוח לא יודע שעלתה גרסה חדשה (אייל 30.12 עבד על גרסה ישנה): בודקים כשחוזרים לדף וכל 5 דקות, ומציעים רענון. הכול נשמר קודם */
async function checkVersion() {
  if ($('newVer') || document.visibilityState === 'hidden') return;
  try {
    const r = await fetch('version.txt', { cache: 'no-store' }), v = r.ok ? (await r.text()).trim() : ''; if (!v || v.length > 40 || v === window.MK_VER || /^\d{13}$/.test(window.MK_VER) || $('newVer')) return;
    const d = document.createElement('div'); d.id = 'newVer'; d.setAttribute('role', 'status'); d.innerHTML = '<b>יש גרסה חדשה של הכלי.</b> <button class="btn sm">לשמור ולרענן</button>';
    d.querySelector('button').onclick = async () => { save(); await store.flush(); location.reload(); }; document.body.prepend(d);
  } catch (e) {}
}
document.addEventListener('visibilitychange', checkVersion); setInterval(checkVersion, 5 * 60000);

/* ---------- התחלה ---------- */
(async function init() {
  await store.shrink(); // חדרים שנשמרו עם התמונות בפנים
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const ix = store.index();
  P = ix.cur && await store.load(ix.cur);
  setTimeout(() => store.tidy().catch(() => {}), 8000);
  if (!P) P = newProject(true); rememberRoom(P); repairRoom(P); fixFloor(P);
  save(); // שומר גם עדכון גרסה של פרויקט ישן
  go('room');
})();

/* תמונות ייחוס להדמיה (24.12): סגנון B2 שאייל בחר, ושולחן הלגו כמו בתמונה שלו. כתובות ציבוריות ב-GitHub Pages */
function styleRefs(p) {
  const base = new URL('ref/', location.href).href.replace(/^http:\/\/localhost:\d+/, 'https://ecoifman.github.io/Maof-Association');
  // תמונת סגנון רק לפלטה שיש לה הדמיה שאייל אישר; תמונה בפלטה אחרת תטה את הצבעים. בתיכון: ההדמיות מ-29.12
  const st = { terracotta: 'style-terracotta-sage.jpg', ember: 'style-high-ember.jpg', olive: 'style-high-olive.jpg' }[E.themeOf(p.look).id], out = st ? [{ kind: 'style', url: base + st }] : [];
  if ((p.items || []).some(i => i.code === 'LG1')) out.push({ kind: 'lego', url: base + 'lego-table-cut.jpg' });
  return out;
}
