/* מסמך הצעת המחיר ללקוח (אייל 24.12). מקבל רק נתונים שמותר ללקוח לראות (E.clientQuote), ומחזיר HTML להדפסה. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ils = v => '₪' + Math.round(v || 0).toLocaleString('he-IL');

// הפרטים כפי שהם בחוברת המידע של מעוף ובעמוד הפרטיות של האתר
export const CONTACT = { name: 'אייל קויפמן', role: 'מנכ״ל עמותת מעוף לחינוך', phone: '054-2363473', email: 'maofassociation@gmail.com', site: 'maof-edu.org', reg: '580793099' };

export const fmtDate = iso => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return m ? +m[3] + '.' + +m[2] + '.' + m[1] : ''; };
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + (+n || 0)); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };

/* נוסח ברירת מחדל: ההקדמה נבנית ממה שבאמת נמצא בחדר */
export function quoteDefaults(P, E, r2) {
  const C = E.CATALOG, has = (...t) => P.items.some(i => C[i.code] && t.includes(C[i.code].type));
  const seats = E.chairCount(P.items), age = P.prefs && P.prefs.age === 'older' ? 'כיתות ג׳ עד ו׳' : P.prefs && P.prefs.age === 'young' ? 'גן עד כיתה ב׳' : '';
  const zones = [has('bench', 'panel') && 'אזור עבודה עם שולחן נגרות וקיר כלים', has('heavy') && 'שולחנות נגרים גדולים מעץ מלא לעבודה משותפת', has('round', 'square') && 'שולחנות ליצירה בקבוצות', has('shelf', 'bins') && 'ספריית חומרים', has('legotable') && 'פינת לגו', has('gallery', 'dshelf') && 'גלריה ליצירות הילדים', has('inventors') && 'פינת השראה עם ממציאים'].filter(Boolean);
  const list = zones.length > 1 ? zones.slice(0, -1).join(', ') + ' ו' + zones[zones.length - 1] : zones[0] || '';
  return {
    intro: ['תודה שפניתם לעמותת מעוף לחינוך. אנחנו מאפיינים, מקימים ומטמיעים מרחבי מייקרים בגנים ובבתי ספר.',
      'מרחב מייקרים הוא חדר שבו ילדים בונים, ממציאים ויוצרים בידיים. הם מתחילים בשאלה, מתכננים, בונים, מנסים ומשפרים, וכך לומדים מדע, הנדסה ועבודת צוות מתוך עשייה.',
      `המרחב שתכננו עבורכם הוא חדר של ${r2(P.room.L)} על ${r2(P.room.W)} מטר${seats ? `, עם ${seats} מקומות ישיבה` : ''}${age ? ` וריהוט בגובה שמתאים לילדי ${age}` : ''}.${list ? ' יש בו ' + list + '.' : ''} בעמודים הבאים מפורט מה כלול בכל חבילה, ובסוף מצורפות תמונות של המרחב.`].join('\n\n'),
    terms: ['המחירים בשקלים. מעוף לחינוך היא עמותה, ולכן לא מתווסף מע״מ למחיר.', 'העבודה מתחילה לאחר אישור ההצעה והעברת מקדמה.', 'התמונות הן הדמיות להמחשה. ייתכנו הבדלים קלים בגוון ובמידות.'].join('\n')
  };
}

const paras = t => String(t || '').split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const blank = '<span class="qblank"></span>';

export function quoteDoc(d) {
  const line = l => `<li><span>${esc(l.name)}${l.size ? ` <small>${esc(l.size)}</small>` : ''}</span>${l.qty != null ? `<b>${l.qty}${l.unit ? '' : ' יח׳'}${l.unit ? ' ' + esc(l.unit) : ''}</b>` : ''}</li>`;
  const terms = String(d.terms || '').split('\n').map(t => t.trim()).filter(Boolean);
  const c = CONTACT;
  const kind = k => d.pics.filter(p => p.kind === k), hero = kind('render')[0] || kind('shot')[0];
  const fig = p => `<figure class="${p.kind}">${p.html}<figcaption>${esc(p.caption)}</figcaption></figure>`;
  const group = (title, list, cls) => list.length ? `<section class="${cls}"><h2>${title}</h2><div class="${list.length > 1 && cls === 'qtoday' ? 'qg2' : ''}">${list.map(fig).join('')}</div></section>` : '';
  return `<header class="qh"><div><div class="qorg">עמותת מעוף לחינוך</div><div>הקמת מרחבי מייקרים בגנים ובבתי ספר · ע״ר ${c.reg}</div></div><span class="qlogo"><img src="assets/maof-logo.png" alt="מעוף לחינוך"></span></header>
  <h1>הצעת מחיר להקמת מרחב מייקרים</h1>
  ${hero && hero.plain ? `<div class="qhero">${hero.plain}</div>` : ''}
  <div class="qmeta"><div><span>לכבוד</span><b>${esc(d.to) || blank}</b>${d.role ? `<small>${esc(d.role)}</small>` : ''}</div><div><span>בית ספר / מוסד</span><b>${esc(d.school) || blank}</b></div><div><span>תאריך</span><b>${esc(d.date)}</b></div><div><span>ההצעה בתוקף עד</span><b>${esc(d.until)}</b></div></div>
  <section class="qintro">${paras(d.intro)}</section>
  <section class="qsum"><h2>סיכום ההצעה</h2><table class="t"><tbody>${d.quote.packages.map(p => `<tr><td>${esc(p.name)}</td><td>${ils(p.price)}</td></tr>`).join('')}</tbody><tfoot><tr><td>סה״כ לתשלום</td><td>${ils(d.quote.total)}</td></tr></tfoot></table></section>
  <h2 class="qbreak">מה כלול בכל חבילה</h2>
  ${d.quote.packages.map(p => `<section class="qpkg"><h3><span>${esc(p.name)}</span><span>${ils(p.price)}</span></h3>${p.lines.length ? `<ul${p.lines.length > 5 ? ' class="two"' : ''}>${p.lines.map(line).join('')}</ul>` : ''}</section>`).join('')}
  ${d.pay || terms.length ? `<section class="qterms"><h2>תנאים</h2><ul>${d.pay ? `<li>תנאי תשלום: ${esc(d.pay).replace(/\n/g, '<br>')}</li>` : ''}${terms.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
  ${d.pics.length ? `<div class="qpics">${group('המרחב היום', kind('today'), 'qtoday')}${group('כך המרחב ייראה: הדמיות', kind('render'), 'qr')}${group('המרחב בתלת-ממד', kind('shot'), 'qr')}${group('תוכנית המרחב', kind('plan'), 'qplan')}</div>` : ''}
  <section class="qend"><div><h2>לאישור ולשאלות</h2><p>לאישור ההצעה, חתמו והחזירו אותה בדוא״ל או בוואטסאפ. לכל שאלה או שינוי, נשמח לשיחה.</p>
      <p><b>${c.name}</b><br>${c.role}<br>טלפון: <a href="tel:+972${c.phone.replace(/\D/g, '').slice(1)}"><bdi dir="ltr">${c.phone}</bdi></a><br>דוא״ל: <a href="mailto:${c.email}">${c.email}</a><br>אתר: <a href="https://${c.site}">${c.site}</a></p></div>
    <div class="qsign"><h2>אישור הלקוח</h2><p>אנחנו מאשרים את ההצעה על סך <b>${ils(d.quote.total)}</b>.</p>${['שם ותפקיד', 'תאריך', 'חתימה וחותמת'].map(t => `<div><span>${t}</span>${blank}</div>`).join('')}</div></section>`;
}
