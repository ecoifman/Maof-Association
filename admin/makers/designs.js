/* עיצובים שמורים לכל חדר (אייל 24.12: "לשמור עיצובים, כדי לחזור לדייק ולערוך אותם").
   עיצוב = כל מה שנקבע בשלבים 2-6: סידור, צבעים, תוספות, כלים, מחירים ונוסח ההצעה.
   משותף לכל העיצובים של החדר: מידות, פתחים, תמונות, הדמיות (כל הדמיה זוכרת לאיזה עיצוב היא שייכת) ופרטי הלקוח.
   שדה חדש בפרויקט נחשב אוטומטית חלק מהעיצוב, אלא אם מוסיפים אותו לאחת הרשימות כאן */
const SHARED = ['id', 'name', 'room', 'photos', 'renders', 'estimate', 'measured', 'designs', 'designId', 'renderModel', 'usePhoto', 'styleRef', 'showLabels', 'signFix', 'lastScene'];
const PASSING = ['updated', 'history', 'sel', 'lastDesign']; // מצב רגעי: לא נשמר בעיצוב ולא עובר בין עיצובים
const CLIENT = ['to', 'role', 'school', 'date', 'days', 'pay', 'payRev', 'payOld', 'termsAsked'];
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

export function designData(p) {
  const d = {};
  Object.keys(p).forEach(k => { if (!SHARED.includes(k) && !PASSING.includes(k)) d[k] = clone(p[k]); });
  if (d.quote) CLIENT.forEach(k => delete d.quote[k]);
  if (!d.promptManual) d.prompt = null; // נבנה מחדש מהתכנון
  return d;
}

/* מחזיר פרויקט חדש: העיצוב השמור על החדר כפי שהוא היום. העותק השמור לא משתנה בעריכה */
export function openDesign(p, design) {
  const out = clone(design.data);
  SHARED.forEach(k => { if (p[k] !== undefined) out[k] = p[k]; });
  const client = {}; CLIENT.forEach(k => { if (p.quote && p.quote[k] !== undefined) client[k] = p.quote[k]; });
  if (out.quote || Object.keys(client).length) out.quote = Object.assign({}, out.quote, client);
  out.designId = design.id;
  return out;
}

/* השוואה לפי תוכן. ערכי ברירת מחדל ושדות ריקים שהמסכים ממלאים בכניסה לא נחשבים שינוי */
const DEFAULTS = { material: 'birch', markup: 80, delivery: 'ta' };
const QUIET = ['v', 'layoutRoom', 'layoutVer', 'layoutNotes', 'layoutSeating', 'prevLayout', 'roomMoved'];
function tidy(v) {
  if (Array.isArray(v)) return v.length ? v.map(x => { const t = tidy(x); return t === undefined ? null : t; }) : undefined;
  if (!v || typeof v !== 'object') return v === null || v === '' ? undefined : v;
  const o = {}; Object.keys(v).sort().forEach(k => { const t = tidy(v[k]); if (t !== undefined) o[k] = t; });
  return Object.keys(o).length ? o : undefined;
}
export function designKey(data) {
  const d = Object.assign({}, data);
  QUIET.forEach(k => delete d[k]);
  Object.keys(DEFAULTS).forEach(k => { if (d[k] === DEFAULTS[k]) delete d[k]; });
  return JSON.stringify(tidy(d)) || '';
}

/* שם פנוי: "עיצוב 3", ולא שם שכבר קיים */
export function freeName(designs, base) {
  const used = new Set((designs || []).map(d => d.name));
  if (base && !used.has(base)) return base;
  for (let n = base ? 2 : (designs || []).length + 1; ; n++) { const s = base ? base + ' ' + n : 'עיצוב ' + n; if (!used.has(s)) return s; }
}
