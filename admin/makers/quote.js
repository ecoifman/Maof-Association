/* מסמך הצעת המחיר ללקוח (אייל 24.12). מקבל רק נתונים שמותר ללקוח לראות (E.clientQuote), ומחזיר HTML להדפסה. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ils = v => '₪' + Math.round(v || 0).toLocaleString('he-IL');

// הפרטים כפי שהם בחוברת המידע של מעוף ובעמוד הפרטיות של האתר
export const CONTACT = { name: 'אייל קויפמן', role: 'מנכ״ל עמותת מעוף לחינוך', phone: '054-2363473', email: 'maofassociation@gmail.com', site: 'maof-edu.org', reg: '580793099' };

export const fmtDate = iso => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return m ? +m[3] + '.' + +m[2] + '.' + m[1] : ''; };
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + (+n || 0)); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };

/* מה כל שכבה עושה: מתוך חוברת הבנייה של מעוף. המלצה שלנו ולא תקן */
const AGES = [
  { s: 'gan', g: 'young', name: 'גן', kids: 'דופקים מסמרים בפטיש קטן, מלטשים, מדביקים וגוזרים. מנסרים וקודחים ביד רק אחד-אחד, צמוד למבוגר', adult: 'כל כלי חשמלי', ratio: 4, make: 'מכונית על גלגלים, סירה שצפה, מלון לחרקים' },
  { s: 'elementary', g: 'young', name: 'כיתות א׳ וב׳', kids: 'מודדים ומסמנים, מבריגים בחורים מוכנים, ומנסרים בליווי צמוד של מבוגר', adult: 'קידוח ודבק חם', ratio: 5, make: 'מסלול גולות, מאזניים, קסילופון עץ' },
  { s: 'elementary', g: 'older', name: 'כיתות ג׳ וד׳', kids: 'קודחים ביד, מנסרים בתחנה מסומנת ובונים מנגנונים שזזים', adult: 'כלי חשמל', ratio: 6, make: 'קטפולטה, בית קינון, מנוף עם גלגלת' },
  { s: 'elementary', g: 'older', name: 'כיתות ה׳ וו׳', kids: 'מתכננים על נייר, חותכים צורות עקומות ומבריגים בהשגחה', adult: 'ניסור במכונות', ratio: 8, make: 'גשר מסבכים, מנורת לילה עם מעגל חשמלי, אב טיפוס יזמי' },
  { s: 'high', g: 'teen', name: 'תיכון', kids: 'קודחים, מנסרים, מלטשים ומלחימים אחרי הדרכה, ומדפיסים דגמים שתכננו', adult: 'אישור הפעלה לכל כלי חשמלי, והשגחה צמודה במקדחת העמוד', ratio: 10, make: 'אב טיפוס למיזם, רהיט קטן, מעגל אלקטרוני בקופסה מודפסת' }
];
// בתיכון כותבים "תלמידים" ולא "ילדים"
const forTeens = t => t.replace(/לילדי /g, 'לתלמידי ').replace(/ילדים/g, 'תלמידים').replace(/ילדה/g, 'תלמידה');

/* נוסח ברירת מחדל, נבנה ממה שבאמת נמצא בחדר ובהצעה. uses ו-addons: שורה לכל סעיף, "כותרת: הסבר" */
// הסתייגויות (אייל 26-27.12): כוכבית אחת להדמיות ולתכנון, שתיים למחיר
const NOTE_PICS = 'ההדמיות, תמונות התלת-ממד והתוכנית נועדו לשקף בקווים כלליים כיצד ייראה המרחב הקיים אחרי השינוי. הן הערכה בלבד ואינן מחייבות.';
const NOTE_PLAN = 'העיצוב הסופי ייקבע לפי מדידה וביקור במתחם בפועל, ובהתאמה סופית מול המזמין.';
const NOTE_PRICE = ['המחיר הוא הערכה, לצורך התרשמות וקבלת קנה מידה בלבד.', 'הערכת המחיר יכולה להשתנות בהתאם לתכולה.', 'מעוף לחינוך היא עמותה, ולכן לא מתווסף מע״מ למחיר.'];
export const TEXTS = ['intro', 'uses', 'addons', 'age', 'pay', 'time', 'excluded', 'terms'];
export function quoteDefaults(P, E, r2, quote) {
  const C = E.CATALOG, find = (...t) => P.items.find(i => C[i.code] && t.includes(C[i.code].type)), has = (...t) => !!find(...t);
  const pk = quote && quote.packages || [], inside = (re, keys) => pk.some(p => keys.includes(p.key) && [p.name].concat(p.lines.map(l => l.name)).some(n => re.test(n) && !/לא כלולה/.test(n)));
  const printer = inside(/מדפסת/, ['tech', 'extra']), cnc = inside(/CNC|חריטה/, ['tech', 'extra']);
  const seats = E.chairCount(P.items), cm = (k, ...t) => { const i = find(...t); return i ? Math.round((i[k] != null ? i[k] : C[i.code][k]) * 100) : null; };
  const age = P.prefs && P.prefs.age, stage = P.prefs && P.prefs.stage, high = stage === 'high' || age === 'teen';
  const who = high ? 'התיכון' : stage === 'gan' ? 'הגן' : age === 'older' ? 'כיתות ג׳ עד ו׳' : stage === 'elementary' ? 'כיתות א׳ וב׳' : age === 'young' ? 'גן עד כיתה ב׳' : '';
  const heights = [[cm('h', 'round', 'square'), 'שולחנות היצירה'], [cm('h', 'bench', 'heavy'), 'שולחן הנגרים'], [cm('seat', 'chair'), 'מושב הכיסא']].filter(x => x[0]).map(x => `${x[1]} בגובה ${x[0]} ס״מ`);
  const and = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' ו' + l[l.length - 1] : l[0] || '';
  const out = {
    intro: ['דמיינו ילדה שנכנסת לחדר עם שאלה, ויוצאת ממנו עם משהו שבנתה בעצמה. בדרך היא תכננה, ניסתה, טעתה, תיקנה וביקשה עזרה מחבר.',
      'זה מרחב מייקרים: חדר שבו ילדים מפסיקים רק לשמוע איך דברים עובדים, ומתחילים לבנות אותם. מדע, הנדסה ועבודת צוות נלמדים שם דרך הידיים.',
      `את המרחב הזה תכננו במיוחד עבורכם: ${r2(P.room.L)} על ${r2(P.room.W)} מטר${seats ? `, ${seats} מקומות ישיבה` : ''}${who ? `, לילדי ${who}` : ''}. בעמודים הבאים תראו איך הוא ייראה ומה יהיה בו.`].join('\n\n'),
    uses: [has('bench', 'panel', 'heavy', 'beechbench') && 'בונים בעץ: מודדים, מחברים ומלטשים ליד שולחן הנגרים, כשלכל כלי יש מקום קבוע.',
      has('round', 'square') && 'יוצרים בקבוצה: פותרים אתגר סביב שולחן משותף, מחלקים תפקידים ומציגים פתרון.',
      has('shelf', 'bins') && 'ממציאים מחומרים: בוחרים לבד חומרים מהספרייה והופכים רעיון לדגם.',
      has('shade') && 'נרגעים בצל: יושבים על הפופים מתחת לסוכך, קוראים וממציאים סיפור.',
      has('legotable') && 'בונים בלגו: מנסים מבנים ומנגנונים, מפרקים ובונים שוב.',
      printer && 'מתכננים ומדפיסים: מציירים דגם במחשב ורואים אותו יוצא מהמדפסת.',
      has('gallery', 'dshelf') && 'מציגים: היצירות נשארות בגלריה, והילדים מספרים איך בנו אותן.',
      has('inventors') && 'מקבלים השראה: פוגשים על הקיר ממציאים שגם הם התחילו משאלה.'].filter(Boolean).join('\n'),
    addons: [!printer && 'הדפסת תלת-ממד: מדפסת, חומרי הדפסה והיכרות עם תכנון דגמים.', !cnc && 'חריטה וחיתוך במחשב: מכונה סגורה שחורטת שלטים וחלקים לפי ציור של הילדים.',
      !pk.some(p => /מחשב/.test(p.name)) && 'עמדת מחשבים: לתכנון, לתכנות ולחיפוש רעיונות.'].filter(Boolean).join('\n'),
    age: `${who ? `המרחב מותאם לילדי ${who}. ` : ''}${heights.length ? and(heights) + '. ' : ''}גם הפעילויות משתנות עם הגיל: הילדים מתחילים בהצלחה קצרה, ומתקדמים לכלים ולפרויקטים מורכבים יותר.`,
    // אייל 27.12: 20% בחתימה, 30% באישור התכנון הסופי, 50% במסירה; החדר מוכן תוך 45 ימי עסקים
    pay: '20% במעמד החתימה, 30% באישור התכנון הסופי ו-50% במסירת החדר.',
    time: 'החדר מוכן תוך 45 ימי עסקים מהחתימה.',
    excluded: ['עבודות חשמל, תקשורת ואינסטלציה', 'עבודות בנייה ותשתית', 'כל פריט או עבודה שלא מפורטים בהצעה'].join('\n'),
    terms: 'העבודה מתחילה לאחר החתימה והתשלום הראשון.'
  };
  if (P.paint === false && P.prefs && P.prefs.basic) out.excluded = 'צביעה ואיורי קיר: צבעי הקירות בתמונות הם להמחשה\n' + out.excluded;
  if (high) TEXTS.forEach(k => { out[k] = forTeens(out[k]); });
  return out;
}

/* חדרים ועיצובים שנשמרו לפני 27.12: שורות שהיו בנוסח הקודם ועברו לכוכביות או השתנו יורדות, ושורות שנוספו ביד נשארות.
   תנאי תשלום ישנים (שלא הוקלדו מאז) מפנים מקום ל-20/30/50, והנוסח הקודם נשמר ב-payOld. אפשר להריץ שוב בלי נזק */
const OLD_TERMS = ['המחירים בשקלים. מעוף לחינוך היא עמותה, ולכן לא מתווסף מע״מ למחיר.', 'העבודה מתחילה לאחר אישור ההצעה והעברת מקדמה.', 'התמונות הן הדמיות להמחשה. ייתכנו הבדלים קלים בגוון ובמידות.',
  'ההדמיות, תמונות התלת-ממד והתוכנית הן הערכה והמחשה בלבד, ואינן מחייבות. התוכנית בפועל כפופה למדידה, לביקור במקום ולהתאמה סופית מול המזמין.'];
export function upgradeQuote(q) {
  if (q.terms != null && OLD_TERMS.some(t => q.terms.includes(t))) {
    const keep = q.terms.split('\n').map(t => t.trim()).filter(t => t && !OLD_TERMS.includes(t));
    if (keep.length) q.terms = keep.join('\n'); else delete q.terms;
  }
  if (!q.payRev) { if (q.pay) q.payOld = q.pay; delete q.pay; q.payRev = 1; }
  return q;
}

const paras = t => String(t || '').split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const blank = '<span class="qblank"></span>';

const cards = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => { const m = /^([^:]{2,40}):\s*(.+)$/.exec(x); return m ? `<li><b>${esc(m[1])}</b><span>${esc(m[2])}</span></li>` : `<li><span>${esc(x)}</span></li>`; }).join('');

/* הסדר (אייל 26.12): חזון ושימושים, מצב קיים ומיד אחריו השינוי,  חבילת הבסיס, תוספות, התאמה לגיל, ורק בסוף המחיר. אין סכומים לפני החלק האחרון */
export function quoteDoc(d) {
  const notes = (mark, list) => list.map(t => `<div>${mark} ${t}</div>`).join('');
  const qty = l => l.qty != null ? `${l.qty} ${l.unit ? esc(l.unit) : 'יח׳'}` : '';
  const line = l => `<li><span>${esc(l.name)}${l.size ? ` <small>${esc(l.size)}</small>` : ''}</span>${l.qty != null ? `<b>${qty(l)}</b>` : ''}</li>`;
  const pkg = p => `<section class="qpkg"><h3>${esc(p.name)}</h3>${p.lines.length ? `<ul${p.lines.length > 5 ? ' class="two"' : ''}>${p.lines.map(line).join('')}</ul>` : ''}</section>`;
  const rows = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean), terms = rows(d.terms), out = rows(d.excluded);
  const fill = t => esc(t).replace(/_{3,}/g, blank).replace(/\n/g, '<br>'); // ____ = קו למילוי
  const c = CONTACT, isAdd = p => p.key === 'tech' || p.key === 'extra', base = d.quote.packages.filter(p => !isAdd(p)), added = d.quote.packages.filter(isAdd);
  const kind = k => d.pics.filter(p => p.kind === k), hero = kind('render')[0] || kind('shot')[0];
  const fig = p => `<figure class="${p.kind}">${p.html}<figcaption>${esc(p.caption)}${p.kind === 'today' ? '' : ' *'}</figcaption></figure>`;
  const group = (title, list, cls) => list.length ? `<section class="${cls}"><h2>${title}</h2><div class="${list.length > 1 && cls !== 'qr' ? 'qg2' : ''}">${list.map(fig).join('')}</div></section>` : '';
  const teens = d.stage === 'high' || d.ageGroup === 'teen', ages = AGES.filter(a => d.stage === 'gan' || teens ? a.s === (d.stage || 'high') : d.stage ? a.s === d.stage && a.g === d.ageGroup : a.s !== 'high' && (!d.ageGroup || a.g === d.ageGroup)), uses = cards(d.uses), change = d.pics.some(p => p.kind !== 'today');
  const offers = d.offers || [], tr = d.training || {}, more = offers.map(o => `<li><b>${esc(o.name)}</b><span>מסך עץ לתיאטרון צללים וסיפורים, במחיר מיוחד למזמיני החדר.</span></li>`).join('') + (tr.hours ? cards(`חבילת הדרכה לצוות: ${tr.hours} שעות הדרכה על עבודה במרחב, מעבר להדרכה הבסיסית.`) : '') + cards(d.addons);
  const basic = tr.free ? { name: 'הדרכה בסיסית לצוות', lines: ['תקני בטיחות', 'הוראות שימוש והפעלה'].map(name => ({ name })) } : null;
  const row = p => `<tr><td><b>${esc(p.name)}</b>${p.lines.length ? `<small>${p.lines.map(l => esc(l.name) + (l.qty > 1 ? ` (${l.qty})` : '')).join(' · ')}</small>` : ''}</td><td>${ils(p.price)}</td></tr>`;
  const sub = (name, list) => `<tr class="sub"><td>${name}</td><td>${ils(list.reduce((a, p) => a + p.price, 0))}</td></tr>`;
  return `<header class="qh"><div><div class="qorg">עמותת מעוף לחינוך</div><div>הקמת מרחבי מייקרים בגנים ובבתי ספר · ע״ר ${c.reg}</div></div><span class="qlogo"><img src="assets/maof-logo.png" alt="מעוף לחינוך"></span></header>
  <h1>מרחב שבו ${teens ? 'תלמידים' : 'ילדים'} בונים, ממציאים ויוצרים</h1>
  ${hero && hero.plain ? `<div class="qhero">${hero.plain}</div><p class="qnote qhn">* הדמיה להמחשה</p>` : ''}
  <div class="qmeta"><div><span>לכבוד</span><b>${esc(d.to) || blank}</b>${d.role ? `<small>${esc(d.role)}</small>` : ''}</div><div><span>בית ספר / מוסד</span><b>${esc(d.school) || blank}</b></div><div><span>תאריך</span><b>${esc(d.date)}</b></div></div>
  <section class="qintro">${paras(d.intro)}</section>
  ${uses ? `<section class="quses"><h2>מה עושים בחדר</h2><ul class="qcards">${uses}</ul></section>` : ''}
  ${d.pics.length ? `<div class="qpics">${group('המצב הקיים', kind('today'), 'qtoday')}${group('השינוי: כך המרחב ייראה *', kind('render'), 'qr')}${group('המרחב כולו, ההמשך של התמונות *', kind('overview'), 'qall')}${group(kind('render').length ? 'מזוויות נוספות, במודל תלת-ממד *' : 'השינוי: כך המרחב ייראה *', kind('shot'), 'qshots')}${group('פריסת המרחב במבט על *', kind('top').concat(kind('plan')), 'qplan')}${change ? `<div class="qnote qres">${notes('*', [NOTE_PICS, NOTE_PLAN])}</div>` : ''}</div>` : ''}
  ${base.length ? `<h2 class="qbreak">חבילת הבסיס: מה כלול</h2>${base.map(pkg).join('')}${basic ? pkg(Object.assign({}, basic, { name: `${basic.name}: ${tr.free} שעות, ללא חיוב` })) : ''}` : ''}
  ${added.length || more ? `<section class="qadd"><h2>תוספות אפשריות</h2>${added.length ? `<h4>כבר כלולות בהצעה הזו</h4>${added.map(pkg).join('')}` : ''}${more ? `${added.length ? '<h4>אפשר להוסיף, עכשיו או בהמשך</h4>' : '<p>המרחב עובד גם בלעדיהן, ואפשר להוסיף אותן עכשיו או בהמשך.</p>'}<ul class="qcards">${more}</ul>` : ''}</section>` : ''}
  <section class="qage"><h2>התאמה לשכבת הגיל</h2>${paras(d.age)}
    <table class="t"><thead><tr><th>שכבה</th><th>מה ${teens ? 'התלמידים' : 'הילדים'} עושים</th><th>נשאר למבוגר</th><th>${teens ? 'תלמידים' : 'ילדים'} לכל מבוגר</th><th>פעילויות לדוגמה</th></tr></thead><tbody>${ages.map(a => `<tr><td><b>${a.name}</b></td><td>${a.kids}</td><td>${a.adult}</td><td>עד ${a.ratio}</td><td>${a.make}</td></tr>`).join('')}</tbody></table>
    <p class="qnote">זו ההמלצה שלנו. לפני ההפעלה מתאימים אותה להנחיות הבטיחות של משרד החינוך ושל המוסד.</p></section>
  <section class="qsum"><h2>הצעת המחיר המפורטת **</h2><p>ההצעה בתוקף עד <b>${esc(d.until)}</b>${d.days ? ` (${esc(d.days)} ימים)` : ''}, כי מחירי הציוד משתנים.</p><table class="t"><tbody>${base.map(row).join('')}${basic ? `<tr><td><b>${basic.name}, ${tr.free} שעות</b><small>תקני בטיחות · הוראות שימוש והפעלה</small></td><td>כלול, ללא חיוב</td></tr>` : ''}${added.length && base.length ? sub('סה״כ חבילת הבסיס', base) : ''}${added.map(row).join('')}</tbody><tfoot><tr><td>סה״כ משוער **</td><td>${ils(d.quote.total)}</td></tr></tfoot></table><div class="qnote">${notes('**', change ? NOTE_PRICE : NOTE_PRICE.concat(NOTE_PLAN))}</div>${tr.hours || offers.length ? `<h4 class="qopt">${tr.hours && offers.length ? 'תוספות לבחירה, לא כלולות בסכום' : 'תוספת לבחירה, לא כלולה בסכום'}</h4><table class="t"><tbody>${offers.map(o => `<tr><td><b>${esc(o.name)}</b><small>${o.size ? esc(o.size) + ' · ' : ''}מחיר מיוחד למזמיני החדר</small></td><td>${ils(o.price)}</td></tr>`).join('')}${tr.hours ? `<tr><td><b>חבילת הדרכה על עבודה במרחב</b><small>${tr.hours} שעות × ${ils(tr.rate)} לשעה</small></td><td>${ils(tr.hours * tr.rate)}</td></tr>` : ''}</tbody></table>` : ''}${d.addons && d.addons.trim() ? '<p class="qnote">שאר התוספות האפשריות יתומחרו בנפרד, לפי בחירתכם.</p>' : ''}</section>
  <div class="qtwo"><section class="qterms"><h2>תנאים</h2><ul>${d.pay ? `<li>תנאי תשלום:${/\n/.test(d.pay.trim()) ? '<br>' : ' '}${fill(d.pay.trim())}</li>` : ''}<li>לוח זמנים: ${d.time ? fill(d.time) : blank}</li>${terms.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>
  ${out.length ? `<section class="qterms"><h2>מה לא כלול במחיר</h2><ul>${out.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}</div>
  <section class="qend"><div><h2>לאישור ולשאלות</h2><p>לאישור ההצעה, חתמו והחזירו אותה בדוא״ל או בוואטסאפ. לכל שאלה או שינוי, נשמח לשיחה.</p>
      <p><b>${c.name}</b><br>${c.role}<br>טלפון: <a href="tel:+972${c.phone.replace(/\D/g, '').slice(1)}"><bdi dir="ltr">${c.phone}</bdi></a><br>דוא״ל: <a href="mailto:${c.email}">${c.email}</a><br>אתר: <a href="https://${c.site}">${c.site}</a></p></div>
    <div class="qsign"><h2>אישור הלקוח</h2><p>אנחנו מאשרים להתקדם לפי ההצעה, בסכום משוער של <b>${ils(d.quote.total)}</b>. המחיר הסופי ייקבע אחרי המדידה וסיכום התכולה.</p>${['שם ותפקיד', 'תאריך', 'חתימה וחותמת'].map(t => `<div><span>${t}</span>${blank}</div>`).join('')}</div></section>`;
}
