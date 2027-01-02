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
    // שולחן נגרים לפי מידה (אייל 30.12: "שולחן נגרים ברוחב של נישה, או קיר כוח שיש"). w = רוחב הקטע הפנוי בקיר
    '1.4': { type: 'bench', name: 'שולחן נגרות לפי מידה', w: 2.4, d: 0.6, h: 0.6, customW: true, fitWall: true },
    '2.1': { type: 'square', name: 'שולחן מרובע 1200×1200', w: 1.2, d: 1.2, h: 0.55 },
    '3.1': { type: 'round', name: 'שולחן עגול Ø1100', w: 1.1, d: 1.1, h: 0.55 },
    '3.2': { type: 'round', name: 'שולחן עגול Ø1200', w: 1.2, d: 1.2, h: 0.55 },
    // שולחן נגרים כבד לחללים גדולים (אייל 24.12): 200×100, עץ מלא, רגלי עץ מסיביות, עומד באמצע ועובדים סביבו מכל הצדדים.
    // המבנה לפי שולחנות נגרים לבתי ספר (4 עמדות, משטח עבה, מלחציים בקצוות). העלות היא הערכה: שולחן בוק מוכן עם 4 עמדות עולה 3,389 לפני מע״מ
    // (בר-גל BU-WB-24B, 24.12.2026), וזה גדול ממנו ובהזמנה. להחליף כשתגיע הצעה מנגר
    'W1': { type: 'heavy', name: 'שולחן נגרים כבד מעץ מלא, רגליים מסיביות, 2 מלחציים (מחיר משוער)', w: 2.0, d: 1.0, h: 0.6, extra: true, table: true, costNet: 4500 },
    // שולחן נגרים קנוי (אייל 24.12): מידות ומחיר מדף המוצר, 24.12.2026. המידה כוללת מלחציים; המשטח עצמו 184×50. המחיר לצרכן כולל מע״מ, בלי הובלה והרכבה
    'R1': { type: 'beechbench', name: 'שולחן נגרים מקצועי מעץ בוק, 2 מלחציים ומדף (RAMIA ADVANCED 2000, צלח)', w: 2.0, d: 0.65, h: 0.85, extra: true, table: true, supplier: 'צלח', price: 2898, sku: 'HB-N2000', url: 'https://www.z-tools.co.il/page_24974', img: 'https://www.z-tools.co.il/Media/Uploads/bsmedium/HB-N2000_1021_766.webp' },
    '3.3': { type: 'round', name: 'שולחן עגול Ø1000', w: 1.0, d: 1.0, h: 0.55 }, // אייל 30.12: "בקוטר 100 או 110 אם נכנס". מחיר כמו Ø110 (אייל)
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
    // לוח תלייה בהתאמה אישית (רוחב לפי הזמנה), להשלמת קיר מקיר לקיר
    'S1': { type: 'dshelf', name: 'מדף תצוגה לפי מידה לעבודות תלמידים', w: 1.2, d: 0.22, h: 0.32, z: 1.15, extra: true, wallMount: true, customW: true, unpriced: true }, // אייל 23.12: אורך לפי מידה; מחיר עדיין לא נקבע
    'LG1': { type: 'legotable', name: 'שולחן לגו עם תעלת לבנים (לפי תמונת הייחוס; מחיר לפי שולחן הלגו של יאשה, הערכה)', w: 1.2, d: 0.75, h: 0.55, extra: true, table: true, supplier: 'העץ של יאשה', price: 1396, dimGuess: 'מידות משוערות (120×75, גובה 55); המחיר הוא הערכה לפי Y5 של יאשה, אין עדיין הצעה לשולחן הזה' }, // אייל 24.12: ככה שולחן לגו צריך להיראות; "קח את המחיר שיש אצל יאשה"
    'G1': { type: 'gallery', name: 'גלריית מדפים ליצירות הילדים, גובה 180, עומק 30', w: 2.2, d: 0.3, h: 1.8, extra: true, wallItem: true, widths: [2.0, 2.2, 2.4], clientPrice: 4000, costVatIncl: 2500 }, // אייל 24.12: 4,000 ללקוח, עלות כ-2,000-2,500 כולל מע״מ // אייל 24.12: רוחב 200/220/240
    'I1': { type: 'inventors', name: 'פינת השראה: ממציאים עם תמונות ושמות', w: 1.8, d: 0.03, h: 0.9, z: 1.05, extra: true, wallMount: true, inPaint: true, people: ['לאונרדו דה וינצ׳י', 'תומאס אדיסון', 'מארי קירי', 'האחים רייט'], art: ['screw', 'bulb', 'flask', 'flyer'], mirror: 'הממציאים הבאים: אתם!' },
    // פריטי השראה (24.12). costNet = עלות משוערת ללא מע״מ, עד שתהיה הצעת מחיר
    'GW1': { type: 'gearwall', name: 'קיר גלגלי שיניים שהילדים מסובבים, לוח בירץ׳ (מחיר משוער)', w: 1.6, d: 0.07, h: 0.9, z: 0.5, extra: true, wallMount: true, scales: { S: 0.7, M: 1 }, costs: { S: 650, M: 900 } },
    'BP1': { type: 'blueprints', name: 'לוחות שרטוט של המצאות, 3 תמונות ממוסגרות (מחיר משוער)', w: 1.5, d: 0.02, h: 0.6, z: 1.3, extra: true, wallMount: true, costNet: 240, plans: [['screw', 'הבורג האווירי', 'לאונרדו דה וינצ׳י'], ['bulb', 'נורת הלהט', 'תומאס אדיסון'], ['flyer', 'המטוס הראשון', 'האחים רייט']] },
    'CL1': { type: 'cliprail', name: 'קיר רעיונות: מסילת בירץ׳ עם קליפסים לשרטוטי הילדים (מחיר משוער)', w: 1.6, d: 0.03, h: 0.5, z: 0.85, extra: true, wallMount: true, costNet: 120 },
    'Q1': { type: 'quote', name: 'משפט השראה על הקיר', w: 1.8, d: 0.02, h: 0.3, z: 1.75, extra: true, wallMount: true, inPaint: true, text: 'הדמיון חשוב יותר מהידע', by: 'אלברט איינשטיין' },
    'X6': { type: 'panel', name: 'לוח תלייה בהתאמה (רוחב לפי הזמנה) 1200×', w: 1.0, d: 0.05, h: 1.2, extra: true },
    // פריטים נוספים (לא בבקשה להצעת המחיר הנוכחית). מידות משוערות, לעדכון
    // ארון בסיס למדפסת Bambu Lab P2S Combo: מדפסת 392×406×478 + AMS 2 Pro מעליה (368×283×224) ≈ 702 מ"מ.
    // בסיס בירץ' סגור 600×600×750: 10 ס"מ מרווח בכל צד, ~15 ס"מ מאחור לאוורור, גובה שמרחיק את המדפסת מהילדים.
    'P1': { type: 'printer', name: 'ארון מדפסת תלת-ממד (בסיס בירץ׳ סגור + Bambu Lab P2S Combo)', w: 0.6, d: 0.6, h: 1.45, deskH: 0.75, extra: true },
    /* ארונות ביצוע יאשה (אייל 29.12: "הוא יכול לבנות, תתבסס על מחירי ארוניות שיש לך"). הערכה שלנו, לא הצעה של יאשה, ללא מע״מ:
       כוורת הלוקרים הסגורה Y3 (120×120, 2,419 באתר פחות 35%) = 1,332 נטו = כ-925 למ״ר חזית סגורה. K1 = 2 מ״ר, K2 = 1 מ״ר */
    'K1': { type: 'cabinet', name: 'ארון בירץ׳ סגור עם דלתות וחריטה, גבוה (מחיר משוער)', w: 1.0, d: 0.45, h: 2.0, extra: true, costNet: 1850 },
    'K2': { type: 'cabinet', name: 'ארון בירץ׳ סגור עם דלתות וחריטה, חצי גובה (מחיר משוער)', w: 1.0, d: 0.45, h: 1.0, extra: true, costNet: 925 },
    // כוורת נגרות עם קופסאות שקופות נשלפות (אייל 13.12): כמו הכוורת שאנחנו בונים, 160×200, בפנים קופסאות שקופות. עלות: כמו כוורת (הנחה שלי, לאישור)
    'K3': { type: 'bins', name: 'כוורת 1600×2000 עם קופסאות שקופות נשלפות', w: 1.6, d: 0.4, h: 2.0, extra: true, cols: 4, rows: 6, dimGuess: '4×6 קופסאות משוער. עלות לפי הכוורת בהצעת יאשה (160×200×40)' },
    'A1': { type: 'cart', name: 'עגלת כלים Enduro YS-277', w: 0.84, d: 0.46, h: 0.96, optional: true },
    // שכבת נוחות (תקן מעוף), ללא קוד תמחור בבקשה להצעת מחיר
    // העץ של יאשה (yashas-wood.co.il): מידות מדף המוצר באתר
    'Y1': { type: 'shadow', name: 'לוח צל – צל של סיפור (העץ של יאשה)', w: 1.1, d: 0.3, h: 1.23, extra: true, wallItem: true, supplier: 'העץ של יאשה', price: 2749, markup: 50, sku: 'YSH0401', url: 'https://yashas-wood.co.il/product/%d7%9c%d7%95%d7%97-%d7%a6%d7%9c-%d7%a6%d7%9c-%d7%a9%d7%9c-%d7%a1%d7%99%d7%a4%d7%95%d7%a8', img: 'https://yashas-wood.co.il/wp-content/uploads/2025/02/לוח-צל-של-סיפור.jpg' },
    'Y2': { type: 'cubby', name: 'ארונית אחסון מודולרית גבוהה, 8 מגשים (העץ של יאשה)', w: 0.43, d: 0.3, h: 1.12, extra: true, wallItem: true, dimGuess: 'עומק 30 ס״מ משוער, לא מופיע באתר', supplier: 'העץ של יאשה', price: 799, sku: 'YSH0841', url: 'https://yashas-wood.co.il/product/ysh0841', img: 'https://yashas-wood.co.il/wp-content/uploads/2026/09/ארונית-אחסון-מודולארית-גבוהה.jpg' },
    'Y3': { type: 'locker', name: 'כוורת אחסון לוקרים סגורה, 9 תאים (העץ של יאשה)', w: 1.2, d: 0.3, h: 1.2, extra: true, wallItem: true, supplier: 'העץ של יאשה', price: 2419, sku: 'YSH0549', url: 'https://yashas-wood.co.il/product/%d7%9b%d7%95%d7%95%d7%a8%d7%aa-%d7%90%d7%97%d7%a1%d7%95%d7%9f-%d7%a1%d7%92%d7%95%d7%a8%d7%94', img: 'https://yashas-wood.co.il/wp-content/uploads/2025/04/כוורת-אחסון-סגורה.jpeg' },
    'Y4': { type: 'lighttable', name: 'שולחן אור (העץ של יאשה)', w: 1.09, d: 0.57, h: 0.52, extra: true, table: true, supplier: 'העץ של יאשה', price: 1619, sku: 'YSH0028', url: 'https://yashas-wood.co.il/product/%d7%a9%d7%95%d7%9c%d7%97%d7%9f-%d7%90%d7%95%d7%a8', img: 'https://yashas-wood.co.il/wp-content/uploads/2023/03/שולחן-אור.jpg' },
    'Y5': { type: 'legotable', legoStyle: 'yasha', name: 'שולחן לגו נייד על גלגלים (העץ של יאשה)', w: 1.09, d: 0.57, h: 0.52, extra: true, table: true, supplier: 'העץ של יאשה', price: 1396, sku: 'YSH0320', url: 'https://yashas-wood.co.il/product/%d7%a9%d7%95%d7%9c%d7%97%d7%9f-%d7%9c%d7%92%d7%95-%d7%a2%d7%9c-%d7%92%d7%9c%d7%92%d7%9c%d7%99%d7%9d-%d7%a0%d7%99%d7%aa%d7%9f-%d7%9c%d7%a9%d7%99%d7%9e%d7%95%d7%a9-%d7%9b%d7%a9%d7%95%d7%9c%d7%97%d7%9f', img: 'https://yashas-wood.co.il/wp-content/uploads/2024/05/שולחן-לגו.jpg' },
    'Y6': { type: 'magnet', name: 'רצועות קיר מגנטיות, סט 2 רצועות 23×58 (העץ של יאשה)', w: 0.56, d: 0.01, h: 0.58, z: 0.75, extra: true, wallMount: true, supplier: 'העץ של יאשה', price: 115, sku: 'PO059', url: 'https://yashas-wood.co.il/product/%d7%a8%d7%a6%d7%95%d7%a2%d7%95%d7%aa-%d7%9e%d7%92%d7%a0%d7%98%d7%99%d7%95%d7%aa-%d7%9c%d7%a7%d7%99%d7%a8-%d7%a8%d7%91-%d7%a4%d7%a2%d7%9e%d7%99%d7%95%d7%aa-%d7%9c%d7%95%d7%97-%d7%9e%d7%92%d7%a0%d7%98-5', img: 'https://yashas-wood.co.il/wp-content/uploads/2026/03/רצועות-מגנטיות-קרמל-רוז-1.jpg' },
    'Y7': { type: 'sign', name: 'משפט עץ READING CORNER (העץ של יאשה)', w: 0.9, d: 0.01, h: 0.12, z: 1.45, extra: true, wallMount: true, dimGuess: 'מידות משוערות (90×12 ס״מ), לא מופיעות באתר', supplier: 'העץ של יאשה', price: 274, sku: 'YSH0571', url: 'https://yashas-wood.co.il/product/%d7%9e%d7%a9%d7%a4%d7%98-%d7%a2%d7%a5-reading-corner', img: 'https://yashas-wood.co.il/wp-content/uploads/2025/04/readingcorner-ponponi-01.jpg' },
    'Y8': { type: 'chair', name: 'כיסא ילדים בעיצוב כיסא תלמיד, בירץ׳ (העץ של יאשה)', w: 0.32, d: 0.32, h: 0.55, seat: 0.28, extra: true, dimGuess: 'מידות משוערות (מושב 28 ס״מ, מתאים לשולחן 52), לא מופיעות באתר', supplier: 'העץ של יאשה', price: 274, sku: 'YSH0701', url: 'https://yashas-wood.co.il/product/%D7%9B%D7%99%D7%A1%D7%90-%D7%99%D7%9C%D7%93%D7%99%D7%9D-%D7%91%D7%A2%D7%99%D7%A6%D7%95%D7%91-%D7%9B%D7%99%D7%A1%D7%90-%D7%AA%D7%9C%D7%9E%D7%99%D7%93', img: 'https://yashas-wood.co.il/wp-content/uploads/2026/01/כיסא-תלמיד-נורדי.jpg' },
    'Y9': { type: 'boomerang', name: 'מדפיית בומרנג לקיר, 110×60 (העץ של יאשה)', w: 0.6, d: 0.16, h: 1.1, z: 0.6, extra: true, wallMount: true, dimGuess: 'עומק המדפים (16 ס״מ) משוער, לא מופיע באתר', supplier: 'העץ של יאשה', price: 399, sku: 'YSH0833', url: 'https://yashas-wood.co.il/product/ysh0833', img: 'https://yashas-wood.co.il/wp-content/uploads/2026/09/מדפיית-בומרנג.jpg' }, // אייל 24.12: להטמעה על הקיר
    'Y10': { type: 'openshelf', name: 'ארונית מדפים עומדת פתוחה, 5 מדפים (העץ של יאשה)', w: 0.4, d: 0.3, h: 1.14, extra: true, wallItem: true, supplier: 'העץ של יאשה', price: 549, sku: 'YSH0788', url: 'https://yashas-wood.co.il/product/ysh0788', img: 'https://yashas-wood.co.il/wp-content/uploads/2026/06/ארונית-מדפים.jpg' }, // אייל 24.12

    // ספריית שילוט וקישוטי CNC (catalog/cnc-decor, 13.12): מידות בגודל M, גדלים S/M/L בהגדלה אחידה, עלות חיתוך ללא מע״מ לפי גודל
    'T01': {"type": "cnc", "group": "T", "name": "כותרת \"מרחב המייקרים\" (אותיות בודדות) (CNC בירץ׳)", "w": 1.993, "d": 0.01, "h": 0.214, "extra": true, "wallMount": true, "scales": {"S": 0.75, "M": 1, "L": 1.2}, "costs": {"S": 145, "M": 145, "L": 145}, "zc": null, "img": "assets/cnc/T01.png", "place": "מעל לוח התלייה, ממורכז. תחתית האותיות 100–150 מ\"מ מעל הלוח. מתחת לתקרה נמוכה מ-2.6 מ' לבחור S. אחת לחדר, רק בקיר המרכזי.", "prefer": "central"},
    'L01': {"type": "cnc", "group": "L", "name": "לוגו מעוף לחינוך מלא על לוח גב (CNC בירץ׳)", "w": 1.0, "d": 0.01, "h": 0.393, "extra": true, "wallMount": true, "scales": {"S": 0.7, "M": 1, "L": 1.3}, "costs": {"S": 255, "M": 255, "L": 255}, "zc": 1.5, "img": "assets/cnc/L01.png", "place": "בקיר המרכזי לפי האפיון (למטה), או בקיר הכניסה במרכז בגובה 1500 מ\"מ. אחד לחדר.", "prefer": "entrance"},
    'L02': {"type": "cnc", "group": "L", "name": "סמל מעוף (5 הדמויות) בלבד (CNC בירץ׳)", "w": 0.6, "d": 0.01, "h": 0.592, "extra": true, "wallMount": true, "scales": {"S": 0.67, "M": 1, "L": 1.33}, "costs": {"S": 120, "M": 120, "L": 120}, "zc": 1.5, "img": "assets/cnc/L02.png", "place": "ליד הכותרת T01 (לצד ימין שלה) או בקיר הדגשה. לכל היותר אחד לחדר מלבד L01."},
    'Z01': {"type": "cnc", "group": "Z", "name": "שלט אזור: אזור עבודה (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 45}, "zc": 1.65, "img": "assets/cnc/Z01.png", "place": "ליד שולחן הנגרים, לא על לוח התלייה עצמו."},
    'Z02': {"type": "cnc", "group": "Z", "name": "שלט אזור: ספריית חומרים (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 40}, "zc": 1.65, "img": "assets/cnc/Z02.png", "place": "מעל הכוורת, ממורכז."},
    'Z03': {"type": "cnc", "group": "Z", "name": "שלט אזור: תכנון ויצירה (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 40}, "zc": 1.65, "img": "assets/cnc/Z03.png", "place": "בקיר הסמוך לשולחנות העגולים."},
    'Z04': {"type": "cnc", "group": "Z", "name": "שלט אזור: תצוגת פרויקטים (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 40}, "zc": 1.65, "img": "assets/cnc/Z04.png", "place": "מעל קיר/מדפי התצוגה."},
    'Z05': {"type": "cnc", "group": "Z", "name": "שלט אזור: פינת שיח (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 40}, "zc": 1.65, "img": "assets/cnc/Z05.png", "place": "מעל הפינה הרכה. רק אם יש פינה רכה בחדר."},
    'Z06': {"type": "cnc", "group": "Z", "name": "שלט בטיחות: \"בטיחות קודם!\" (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 45}, "zc": 1.35, "img": "assets/cnc/Z06.png", "place": "בצד לוח התלייה, ליד המשקפיים והאוזניות. מרכז בגובה 1300–1400 מ\"מ (גובה עיני ילדים).", "prefer": "central"},
    // שלט לכל אזור (אייל 29.12: "אין שילט של כל מרחב"): מדפסות ומקדחה
    'Z07': {"type": "cnc", "group": "Z", "name": "שלט אזור: הדפסת תלת-ממד (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 45}, "zc": 1.65, "img": "assets/cnc/Z07.png", "place": "מעל ארון המדפסות, ממורכז."},
    'Z08': {"type": "cnc", "group": "Z", "name": "שלט אזור: עמדת קידוח (לוח בירץ׳, חריטת לייזר)", "w": 0.52, "d": 0.01, "h": 0.17, "extra": true, "wallMount": true, "scales": {"S": 0.77, "M": 1, "L": 1.23}, "costs": {"S": 25, "M": 30, "L": 45}, "zc": 1.65, "img": "assets/cnc/Z08.png", "place": "מעל מקדחת העמוד, ממורכז. חדרי תיכון."},
    'D01': {"type": "cnc", "group": "D", "name": "שלישיית גלגלי שיניים משתלבים (CNC בירץ׳)", "w": 0.593, "d": 0.01, "h": 0.402, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 40, "M": 40, "L": 45}, "zc": 1.75, "img": "assets/cnc/D01.png", "place": "קיר הדגשה או פינה עליונה של קיר צד. אפשר זוג קטן (S) משני צידי הכותרת."},
    'D02': {"type": "cnc", "group": "D", "name": "רובוט (CNC בירץ׳)", "w": 0.5, "d": 0.01, "h": 0.623, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 15, "M": 40, "L": 75}, "zc": 1.75, "img": "assets/cnc/D02.png", "place": "קיר הדגשה או ליד פינת השיח."},
    'D03': {"type": "cnc", "group": "D", "name": "פטיש (CNC בירץ׳)", "w": 0.265, "d": 0.01, "h": 0.49, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 15, "M": 15, "L": 25}, "zc": 1.75, "img": "assets/cnc/D03.png", "place": "באשכול כלים (D03–D05) בקיר צד."},
    'D04': {"type": "cnc", "group": "D", "name": "מפתח ברגים (CNC בירץ׳)", "w": 0.43, "d": 0.01, "h": 0.298, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 15, "M": 15, "L": 20}, "zc": 1.75, "img": "assets/cnc/D04.png", "place": "באשכול כלים (D03–D05) בקיר צד."},
    'D05': {"type": "cnc", "group": "D", "name": "מברג (CNC בירץ׳)", "w": 0.278, "d": 0.01, "h": 0.379, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 15, "M": 15, "L": 15}, "zc": 1.75, "img": "assets/cnc/D05.png", "place": "באשכול כלים (D03–D05) בקיר צד."},
    'D06': {"type": "cnc", "group": "D", "name": "נורת רעיון עם קרניים (CNC בירץ׳)", "w": 0.663, "d": 0.01, "h": 0.69, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 25, "M": 30, "L": 60}, "zc": 1.75, "img": "assets/cnc/D06.png", "place": "מעל אזור תכנון ויצירה, ליד שלט Z03."},
    'D07': {"type": "cnc", "group": "D", "name": "טיל (CNC בירץ׳)", "w": 0.308, "d": 0.01, "h": 0.532, "extra": true, "wallMount": true, "scales": {"S": 0.6, "M": 1, "L": 1.4}, "costs": {"S": 25, "M": 25, "L": 35}, "zc": 1.75, "img": "assets/cnc/D07.png", "place": "קיר הדגשה או קיר התצוגה (\"ההמצאות שלנו ממריאות\")."},

    // משפטי השראה באותיות עץ חתוכות (אייל 24.12): גדלים וגופנים שונים. העלות היא הערכה לפי כותרת T01, אין עדיין הצעה
    'QW1': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ: "הדמיון חשוב יותר מהידע"', lines: ["הדמיון חשוב", "יותר מהידע"], by: "אלברט איינשטיין", font: "Suez One", w: 1.8, d: 0.02, h: 0.7, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QW2': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ: "כל המצאה מתחילה בשאלה"', lines: ["כל המצאה מתחילה בשאלה"], by: "", font: "Secular One", w: 2.0, d: 0.02, h: 0.24, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QW3': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ: "מנסים, טועים, לומדים, מנסים שוב"', lines: ["מנסים, טועים,", "לומדים, מנסים שוב"], by: "", font: "Varela Round", w: 1.3, d: 0.02, h: 0.38, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QW4': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ: "מה נמציא היום?"', lines: ["מה נמציא היום?"], by: "", font: "Karantina", w: 1.4, d: 0.02, h: 0.4, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QW5': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ: "הידיים חושבות"', lines: ["הידיים חושבות"], by: "", font: "Rubik", w: 1.1, d: 0.02, h: 0.2, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },

    // משפטים לפי גיל (אייל 29.12): בגן משפטים קצרים ושובבים, בתיכון ציטוטים מתקדמים של ממציאים ומדענים. מקורות הציטוטים: README
    'QK1': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לגן: "מה נבנה היום?"', lines: ["מה נבנה היום?"], by: "", font: "Karantina", w: 1.4, d: 0.02, h: 0.4, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QK2': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לגן: "אופס! ננסה שוב"', lines: ["אופס! ננסה שוב"], by: "", font: "Varela Round", w: 1.4, d: 0.02, h: 0.26, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QK3': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לגן: "ידיים קטנות, רעיונות גדולים"', lines: ["ידיים קטנות,", "רעיונות גדולים"], by: "", font: "Secular One", w: 1.3, d: 0.02, h: 0.42, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QH1': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לתיכון: "את העתיד אי אפשר לחזות, אבל אפשר להמציא אותו"', lines: ["את העתיד אי אפשר לחזות,", "אבל אפשר להמציא אותו"], by: "דניס גאבור, ממציא ההולוגרפיה", font: "Rubik", w: 2.0, d: 0.02, h: 0.6, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QH2': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לתיכון: "מה שאינני יכול ליצור, אינני מבין"', lines: ["מה שאינני יכול ליצור,", "אינני מבין"], by: "ריצ׳רד פיינמן", font: "Suez One", w: 1.7, d: 0.02, h: 0.56, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    'QH3': { type: 'cnc', group: 'Q', name: 'משפט באותיות עץ לתיכון: "המקרה מאיר פנים רק למי שמוכן"', lines: ["המקרה מאיר פנים", "רק למי שמוכן"], by: "לואי פסטר", font: "Secular One", w: 1.5, d: 0.02, h: 0.54, extra: true, wallMount: true, scales: { S: 0.7, M: 1, L: 1.3 }, costs: { S: 145, M: 145, L: 145 }, zc: 1.9, place: 'קיר ההשראה, מול קיר הכוח.' },
    // פינת צל לגן (אייל 29.12: "פינת צל, או שולחן לגו או גם וגם"). הפירוש שלנו: סוכך בד מעל השטיח והפופים, עם ספרים. בלי ספק ומחיר עדיין
    'SH1': { type: 'shade', name: 'פינת צל: סוכך בד מפוספס, כריות וארגז ספרים (עוד בלי מחיר)', w: 2.0, d: 1.4, h: 2.1, extra: true, unpriced: true },

    'C1': { type: 'rug', name: 'שטיח לפינה רכה', w: 2.0, d: 1.4, h: 0.01, comfort: true },
    'C2': { type: 'pouf', name: 'פוף / כרית ישיבה', w: 0.45, d: 0.45, h: 0.35, comfort: true }
  };

  var RULES = {
    aisle: 1.0,          // מעבר מינימלי בין אזור שולחן הנגרים לשולחנות (מ')
    thirdTable: 45, hugeRoom: 60, hugeRoom2: 80, // מ״ר: מ-60 הכלי מוסיף לבד שולחן נגרים כבד, מ-80 שניים (הצעה, אייל לא נתן מספר)
    tableGap: 0.8,       // מרחק בין קבוצות שולחן+כיסאות (מעבר בין כיסאות)
    wallGapChairs: 0.15, // מרווח בין כיסא לקיר
    chairDepth: 0.45,    // עומק אזור הכיסא מקצה השולחן
    doorClear: 1.0,      // עומק אזור חופשי מול דלת
    viseClear: 0.4,      // מקום פנוי בכל קצה של שולחן הנגרים למלחציים
    titleMotifs: [['D01', 'S', -1], ['D03', 'S', 1], ['L02', 'S', 1]], // שלט קבוע: גלגלי שיניים משמאל לכותרת, פטיש מימין (אייל 13.12), ולוגו מעוף קטן אחרי הפטיש (קיר כוח, 23.12)
    panelBottom: 0.8,    // גובה תחתית לוח התלייה מהרצפה
    adultRow: 1.6,       // שורה עליונה (רק למבוגר) מעל גובה זה
    freeWallMin: 0.2, freeWallMax: 0.5
  };

  var WALLS = ['S', 'E', 'N', 'W'];
  var WALL_NAMES = { S: 'קיר דרומי (תחתון בתוכנית)', E: 'קיר מזרחי (ימני)', N: 'קיר צפוני (עליון)', W: 'קיר מערבי (שמאלי)' };

  function wallLen(room, wall) { return wall === 'S' || wall === 'N' ? room.L : room.W; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function uid(p) { return p + '-' + Math.random().toString(36).slice(2, 7); }

  /* פינה בתוך חלל גדול (אייל 30.12: "בגנים ברוב המקרים מדובר בפינה"): room.open = הצדדים בלי קיר. שום דבר לא נתלה ולא נצמד אליהם */
  function isOpen(room, w) { return !!(room && room.open && room.open.indexOf(w) >= 0); }
  function isCorner(room) { return !!(room && room.open && room.open.length); }
  function isBorder(o) { return o.type === 'low' || o.type === 'wall'; }
  /* הקטעים שבאמת פתוחים לאורך צד פתוח, בין המחיצות וקטעי הקיר */
  function openGaps(room, w) {
    var len = wallLen(room, w), cur = 0, out = []; if (!isOpen(room, w)) return out;
    (room.openings || []).filter(function (o) { return o.wall === w && isBorder(o); }).map(function (o) { return [o.offset, o.offset + o.width]; }).sort(function (a, b) { return a[0] - b[0]; }).concat([[len, len]]).forEach(function (q) {
      if (q[0] - cur > 0.05) out.push([round2(cur), round2(Math.min(q[0], len))]); cur = Math.max(cur, q[1]); });
    return out;
  }
  /* צד שיש בו מחיצה או קיר רק בחלק מהאורך: זו חזית פתוחה עם גבולות, ולא קיר */
  function partFront(room, w) { return (room.openings || []).concat(room.shut || []).some(function (o) { return o.wall === w && (o.type === 'wall' || o.type === 'low' && o.width < 0.85 * wallLen(room, w)); }); }
  /* קובע אילו צדדים פתוחים. פתחים על צד פתוח נשמרים בצד (room.shut) וחוזרים כשהקיר חוזר */
  function setOpen(room, open) {
    var all = (room.openings || []).concat(room.shut || []);
    room.open = WALLS.filter(function (w) { return (open || []).indexOf(w) >= 0; }); if (room.open.length > 3) room.open = room.open.slice(0, 3);
    // על צד פתוח נשארים רק הגבולות שלו: מחיצה נמוכה (low) וקטע קיר מלא (wall)
    room.openings = all.filter(function (o) { return isOpen(room, o.wall) ? isBorder(o) : o.type !== 'wall'; }); room.shut = all.filter(function (o) { return isOpen(room, o.wall) ? !isBorder(o) : o.type === 'wall'; }); // קטע קיר על צד סגור ממתין בצד
    if (!room.open.length) { delete room.open; delete room.shut; } else if (!room.shut.length) delete room.shut;
    if (isOpen(room, room.centralWall)) room.centralWall = null;
    return room;
  }
  /* ברירת המחדל לפינה: שני קירות צמודים, הזוג עם הכי הרבה קיר פנוי מדלתות ומחלונות.
     קיר שיש בו חלון או דלת, או שתמונה מסתכלת אליו (yaws = כיווני המצלמות), הוא קיר אמיתי ולא צד פתוח (אייל 30.12: החלון נעלם מההדמיה) */
  function defaultOpen(room, yaws) {
    var all = (room.openings || []).concat(room.shut || []), r0 = Object.assign({}, room, { open: null, openings: all }), best = null;
    var free = function (w) { return freeSegmentsZ(r0, w, 0.3, 2).reduce(function (a, q) { return Math.max(a, q[1] - q[0]); }, 0); };
    var front = WALLS.filter(function (w) { return partFront(room, w); }), real = WALLS.filter(function (w) { return front.indexOf(w) < 0 && all.some(function (o) { return o.wall === w; }); });
    var seen = WALLS.filter(function (w) { return front.indexOf(w) < 0 && (real.indexOf(w) >= 0 || (yaws || []).some(function (y) { return ['N', 'E', 'S', 'W'][((Math.round(y / 90) % 4) + 4) % 4] === w; })); });
    if (seen.length > 3) seen = real; // צילמו לכל הכיוונים: רק חלון או דלת מעידים על קיר
    [['N', 'W'], ['N', 'E'], ['S', 'W'], ['S', 'E']].forEach(function (c) {
      var sc = free(c[0]) + free(c[1]) + 100 * c.filter(function (w) { return seen.indexOf(w) >= 0; }).length - 1000 * c.filter(function (w) { return front.indexOf(w) >= 0; }).length;
      if (!best || sc > best.sc + 0.05) best = { sc: sc, c: c };
    });
    return WALLS.filter(function (w) { return best.c.indexOf(w) < 0 && seen.indexOf(w) < 0; });
  }

  /* חדר ישן שסומן כפתוח בצד שיש בו חלון או דלת, או שצולם: מחזיר את הצדדים הפתוחים הנכונים, או null אם אין מה לתקן (אייל 30.12: "אין את גבולות הנישה") */
  function provenOpen(room, yaws) {
    if (!isCorner(room)) return null;
    var next = defaultOpen(room, yaws); return next.length && next.length < room.open.length ? next : null;
  }

  /* נישה (אייל 30.12): 3 קירות וחזית פתוחה. החזית = צד בלי חלון ובלי דלת, שלא צולם, ומביניהם הארוך; מחיצה נמוכה היא סימן לחזית */
  function nicheOpen(room, yaws) {
    var all = (room.openings || []).concat(room.shut || []), best = null;
    ['S', 'E', 'W', 'N'].forEach(function (w) {
      var sc = wallLen(room, w) * 0.1, on = all.filter(function (o) { return o.wall === w; });
      if (on.some(function (o) { return o.type === 'window'; })) sc -= 10; if (on.some(function (o) { return o.type === 'door'; })) sc -= 5; if (on.some(isBorder)) sc += 5;
      if ((yaws || []).some(function (y) { return ['N', 'E', 'S', 'W'][((Math.round(y / 90) % 4) + 4) % 4] === w; })) sc -= 3;
      if (!best || sc > best.sc + 1e-6) best = { sc: sc, w: w };
    });
    return [best.w];
  }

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
    if (isOpen(room, wall)) return [];
    var len = wallLen(room, wall), spans = wallSpans(room, wall, { belowHeight: h == null ? 99 : h }), out = [], cur = 0;
    spans.forEach(function (s) { if (s[0] > cur) out.push([cur, s[0]]); cur = Math.max(cur, s[1]); });
    if (cur < len) out.push([cur, len]);
    return out.filter(function (s) { return s[1] - s[0] > 0.05; });
  }
  /* קטעים פנויים לפריט שתופס את טווח הגבהים [z0,z1] על הקיר (למשל לוח תלייה) */
  function freeSegmentsZ(room, wall, z0, z1) {
    if (isOpen(room, wall)) return [];
    var len = wallLen(room, wall), out = [], cur = 0;
    (room.openings || []).filter(function (o) {
      var oz0 = o.sill || 0, oz1 = oz0 + (o.height || 2.1);
      return o.wall === wall && Math.min(z1, oz1) - Math.max(z0, oz0) > 0.01;
    }).map(function (o) { return [o.offset, o.offset + o.width]; }).sort(function (a, b) { return a[0] - b[0]; })
      .forEach(function (sp) { if (sp[0] > cur) out.push([cur, sp[0]]); cur = Math.max(cur, sp[1]); });
    if (cur < len) out.push([cur, len]);
    return out.filter(function (q) { return q[1] - q[0] > 0.05; });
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

  // שולחן ישיבה: עגול/מרובע או שולחן ספק עם כיסאות סביבו; פריט קיר: נצמד לקיר עם 0.7 מ׳ פנויים מלפניו
  function isTable(code) { var c = CATALOG[code]; return !!c && (c.type === 'round' || c.type === 'square' || !!c.table); }
  function isWallItem(code) { var c = CATALOG[code]; return !!c && (['cabinet', 'shelf', 'printer', 'cart', 'bins'].indexOf(c.type) >= 0 || !!c.wallItem); }
  function onFloor(code) { var c = CATALOG[code]; return !!c && c.type !== 'panel' && !c.wallMount && !c.ceiling; } // מנורה מהתקרה לא תופסת מקום על הרצפה
  function itemSize(it) { var c = CATALOG[it.code]; return { w: it.w || c.w, d: it.d || c.d, h: it.h || c.h }; }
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
  /* מעבר פתוח: פתח ברוחב מלא בתוך קיר, בלי דלת ועד התקרה (אייל 2.1.2027: נכנסים גם מימין וגם משמאל). נשמר כ-type door עם pass, כדי שכל כללי הכניסה יחולו עליו */
  function isPass(o) { return o.type === 'door' && !!o.pass; }
  /* השטח שנשאר פנוי מול הכניסות. מעבר שיש מולו פתח בצד השני חוצה את כל החלל, ולכן כל הרצועה ביניהם פנויה: פרוסות, כי שני הפתחים לא תמיד בדיוק זה מול זה */
  function clearZones(room) {
    return (room.openings || []).filter(function (o) { return o.type === 'door'; }).reduce(function (acc, o) {
      if (!isPass(o)) return acc.concat([doorZone(room, o)]);
      var op = opposite(o.wall), a = [o.offset, o.offset + o.width], facing = openGaps(room, op).concat((room.openings || []).filter(function (q) { return q.wall === op && isPass(q); }).map(function (q) { return [q.offset, q.offset + q.width]; })).filter(function (g) { return g[1] - g[0] >= 0.5; });
      if (!facing.length) return acc.concat([doorZone(room, o)]);
      var mid = (a[0] + a[1]) / 2, b = facing.sort(function (p, q) { return Math.abs((p[0] + p[1]) / 2 - mid) - Math.abs((q[0] + q[1]) / 2 - mid); })[0]; if (b[1] - b[0] > o.width + 0.5) { var c = Math.min(b[1] - o.width / 2, Math.max(b[0] + o.width / 2, mid)); b = [c - o.width / 2, c + o.width / 2]; }
      // פתח רחב ממטר: המעבר עצמו הוא נתיב ברוחב 80 עד 100 ס״מ בתוכו, ישר מול הפתח שבצד השני, ומה שנשאר שייך לנישה שלידו
      var lane = function (g, t, w) { if (g[1] - g[0] <= w) return g; var l = Math.min(g[1] - w, Math.max(g[0], t - w / 2)); return [l, l + w]; }, wa = a[1] - a[0], wb = b[1] - b[0], lw = Math.max(0.8, Math.min(1, wa, wb)), o0 = Math.max(a[0], b[0]), o1 = Math.min(a[1], b[1]), side = o.wall === 'W' || o.wall === 'E' ? room.W : room.L, t = wa < wb ? mid : (b[0] + b[1]) / 2;
      if (o1 - o0 > lw) { var near = o0 <= side - o1, l0 = near ? Math.min(Math.max(o0, 1.25), o1 - lw) : Math.max(Math.min(o1, side - 1.25) - lw, o0); t = l0 + lw / 2; }
      a = lane(a, t, lw); b = lane(b, (a[0] + a[1]) / 2, lw);
      var along = o.wall === 'W' || o.wall === 'E', D = along ? room.L : room.W, flip = o.wall === 'E' || o.wall === 'N', n = Math.max(2, Math.ceil(D / 0.35)), out = [];
      for (var i = 0; i < n; i++) { var t = (i + 0.5) / n, lo = a[0] + (b[0] - a[0]) * t, hi = a[1] + (b[1] - a[1]) * t, d0 = D * i / n, d1 = D * (i + 1) / n, p0 = flip ? D - d1 : d0, p1 = flip ? D - d0 : d1; out.push(along ? { x0: p0, x1: p1, y0: lo, y1: hi, pass: true } : { x0: lo, x1: hi, y0: p0, y1: p1, pass: true }); }
      return acc.concat(out);
    }, []);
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
  /* מה קיר יכול להכיל: קטע ללוח התלייה (גובה 0.8 עד 1.8/2.0, חלון מעל אדן 0.9 חוסם) וקטע רצפה לשולחן הנגרים
     (רק דלת או מכשול נמוך חוסמים; מתחת לחלון אפשר) */
  function wallCaps(room, w) {
    var lng = function (segs) { return segs.reduce(function (b, q) { return !b || q[1] - q[0] > b[1] - b[0] ? q : b; }, null); };
    var floor = freeSegments(room, w, 0.65), obs = (room.openings || []).filter(function (o) { return o.wall === w && obstacleRect(room, o); });
    if (obs.length) floor = floor.reduce(function (acc, f) { // מכשול בולט מהקיר (ארון, לוח עם עומק) חוסם גם את הרצפה
      var parts = [f]; obs.forEach(function (o) { parts = parts.reduce(function (pp, q) { if (o.offset >= q[1] || o.offset + o.width <= q[0]) return pp.concat([q]); return pp.concat([[q[0], o.offset], [o.offset + o.width, q[1]]].filter(function (r) { return r[1] - r[0] > 0.05; })); }, []); });
      return acc.concat(parts); }, []);
    // בין קטעים פנויים ללוח מעדיפים את זה ששולחן הנגרים (2.4 + מלחציים) נכנס ממורכז מתחתיו
    var fitsUnder = function (q) { var m = (q[0] + q[1]) / 2, h = 1.2 + RULES.viseClear; return floor.some(function (f) { return f[0] <= m - h + 1e-9 && f[1] >= m + h - 1e-9; }); };
    var pick = function (segs) { return segs.reduce(function (b, q) { var sc = Math.min(q[1] - q[0], 3) + (fitsUnder(q) ? 1 : 0); return !b || sc > b.sc + 1e-9 ? { q: q, sc: sc } : b; }, null); };
    var p12 = pick(freeSegmentsZ(room, w, RULES.panelBottom, RULES.panelBottom + 1.2)), p10 = pick(freeSegmentsZ(room, w, RULES.panelBottom, RULES.panelBottom + 1.0));
    var panelSeg = p12 && p12.q[1] - p12.q[0] >= 2.6 ? p12.q : p10 && p10.q, panelSpan = panelSeg ? panelSeg[1] - panelSeg[0] : 0;
    var mid = panelSeg ? (panelSeg[0] + panelSeg[1]) / 2 : null;
    var benchSeg = (mid != null && floor.filter(function (q) { return q[0] <= mid && q[1] >= mid; })[0]) || lng(floor);
    return { panelSeg: panelSeg, panelSpan: panelSpan, benchSeg: benchSeg, benchSpan: benchSeg ? benchSeg[1] - benchSeg[0] : 0 };
  }
  function pickCentralWall(room) {
    if (room.centralWall) {
      // קיר שנקבע (ידנית או בהערכת התמונות) נשמר רק אם לוח התלייה ושולחן הנגרים נכנסים בו, או שאין קיר טוב יותר (אייל 23.12)
      var fc = wallCaps(room, room.centralWall);
      var full = function (c) { return c.panelSpan >= 2.2 && c.benchSpan >= 2.0 + 2 * RULES.viseClear; };
      if (full(fc)) return room.centralWall;
      var alt = pickCentralWall(Object.assign({}, room, { centralWall: null })), ac = wallCaps(room, alt);
      return full(ac) ? alt : room.centralWall;
    }
    var best = null;
    WALLS.forEach(function (w) {
      var hasWin = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'window'; });
      var hasDoor = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'door'; }), low = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'low'; });
      var cap = wallCaps(room, w);
      var facesDoor = (room.openings || []).some(function (o) { return o.type === 'door' && o.wall === opposite(w); });
      var hasBoard = (room.openings || []).some(function (o) { return o.wall === w && /לוח|board/i.test(o.label || ''); });
      // קודם כל: שלוח התלייה ושולחן הנגרים באמת נכנסים (אייל 23.12). אחר כך: פנוי, בלי חלונות, מול הכניסה, לא קיר הלוח המחיק
      var fits = (cap.panelSpan >= 2.2 ? 6 : 0) + (cap.benchSpan >= 2.0 + 2 * RULES.viseClear ? 6 : cap.benchSpan >= 2.0 ? 3 : 0);
      var score = fits + Math.min(cap.panelSpan, 4) * 0.4 + Math.max(0, Math.min(cap.panelSpan, cap.benchSpan) - 5.8) * 3 /* קיר כוח: קיר ארוך ופנוי (אייל 23.12) */ - (hasWin ? 1 : 0) - (hasDoor ? 1.5 : 0) - (hasBoard ? 2 : 0) - (low ? 20 : 0) + (facesDoor ? 1.2 : 0);
      if (!best || score > best.score) best = { wall: w, score: score };
    });
    return best.wall;
  }
  function opposite(w) { return { S: 'N', N: 'S', E: 'W', W: 'E' }[w]; }
  function adjacent(w) { return w === 'S' || w === 'N' ? ['W', 'E'] : ['S', 'N']; }

  /* ---------- סידור אוטומטי לפי תקן מעוף ---------- */
  var PAINT = { name: 'צביעה, איורי קיר וקיר השראה (ממציאים ומשפט השראה); מחיר ללקוח. העלות כ-4,000 היא לצביעה ולאיורים בלבד, להדפסת תמונות הממציאים עוד אין עלות', price: 10000, cost: 4000 };
  var YOUNG_SET = ['LG1', 'G1', 'I1', 'Q1'];
  // פינת הלגו בגנים: מנסים פינה לפני השולחנות, אחרי השולחנות, ובלי לגו; בוחרים לפי מספר השולחנות ואז פינה ולגו.
  // אייל 24.12: "אם החדר קטן מדי, אנחנו מוותרים על הלגו" — 18 המקומות והגלריה קודמים.
  // שתי קבוצות גובה (אייל 24.12). המספרים הם הצעה לפי התקן האירופי לריהוט כיתה EN 1729-1:
  // גן עד ב' (גובה ילד בערך 1.05-1.30 מ׳): קרוב למידה 2, מושב 30 וש. עבודה 55; ג' עד ו' (1.30-1.55 מ׳): מידה 4, מושב 38 ושולחן 64.
  // שולחן הנגרים גבוה ב-5 ס״מ משולחן העבודה כי עובדים עליו גם בעמידה ובמלחציים.
  var AGE_GROUPS = {
    young: { name: "גנים וכיתות א'-ב'", table: 0.55, bench: 0.6, seat: 0.3, chairH: 0.6 },
    older: { name: "כיתות ג'-ו'", table: 0.64, bench: 0.7, seat: 0.38, chairH: 0.72 },
    // תיכון (29.12): שולחן 76 ומושב 46 = מידה 6 ב-EN 1729-1. שולחן הנגרים 85 ס״מ, עובדים עליו בעמידה, כמו שולחן הבוק R1
    teen: { name: 'תיכון', table: 0.76, bench: 0.85, seat: 0.46, chairH: 0.84 }
  };
  var ageKey = function (age) { return AGE_GROUPS[age] ? age : 'young'; };
  /* שכבת הגיל היא הבחירה הראשונה (אייל 29.12: "שנגדיר קודם האם מדובר בגן, יסודי או תיכון"), וממנה נגזרים צבעים, ריהוט, השראה וציוד.
     חדר בלי stage (נשמר לפני 29.12) מסודר בדיוק כמו קודם. printers = כמה ארונות מדפסת הכלי מנסה להציב; press = מקדחת עמוד (M01, מתומחרת כתוספת) */
  var STAGES = {
    gan: { name: 'גן', age: 'young', theme: 'sky', middle: ['round', 'bench'], quotes: ['QK1', 'QK3'], /* בלי "אופס! ננסה שוב" (אייל 30.12); נשאר ברשימת המוצרים */ lego: true, soft: true, gallery: true, gears: true, plans: false, ideas: true, printers: 0 /* אייל 30.12: אין מדפסת תלת-ממד בגן, רק כתוספת */, corner: 'lego', basic: true, /* חבילת בסיס (אייל 30.12): שולחן נגרים ולוח כלים ברוחב הקיר, 2 עגולים, ספריית חומרים. שטיח ולגו רק אם יש מקום */
      desc: 'חבילת בסיס: שולחן נגרים ולוח כלים ברוחב הקיר, 2 שולחנות עגולים נמוכים וספריית חומרים. אחריה הכלי ממלא את החדר לפי המקום: שטיח ולגו, גלריה, ארון, גלגלי שיניים ועוד',
      brief: 'KINDERGARTEN (ages 3-6): playful, childlike and colourful; short playful lines, never long inventor quotes; round low tables, LEGO table and/or a shade corner (SH1 fabric canopy over rug and poufs). No power tools for children.' },
    elementary: { name: 'יסודי', age: 'older', theme: 'haze', middle: ['square', 'bench'], quotes: ['QW2', 'QW3', 'QW1', 'QW5', 'QW4'], lego: false, soft: true, gallery: true, gears: true, plans: true, ideas: true, printers: 2,
      desc: 'גוונים רכים ורגועים, שולחנות מרובעים לעבודה בצוות, ממציאים, שרטוטים וגלגלי שיניים',
      brief: 'ELEMENTARY SCHOOL (ages 6-12): a step more mature than kindergarten: soft, calm tones: one muted wall colour with two warm accents; square team tables, inventors and blueprints. No LEGO table unless the brief asks.' },
    high: { name: 'תיכון', age: 'teen', theme: 'ember', middle: ['pro'], quotes: ['QH1', 'QH2', 'QH3'], lego: false, soft: false, gallery: false, gears: false, plans: true, ideas: false, printers: 3, press: true,
      desc: 'בסיס מאופק עם צבע אחד נעים ועץ טבעי, שולחנות נגרים מקצועיים מעץ בוק, מקדחת עמוד וכלים לבוגרים, ציטוטים של ממציאים',
      brief: 'HIGH SCHOOL (ages 15-18): an inviting, grown-up professional workshop: a restrained neutral base (warm greys, white, natural wood) with ONE pleasant accent colour (orange, olive or dusty blue), few colours, never dominated by black. Real beech joiner benches (R1), electronics table, drill press, 3D printers. Advanced inventor quotes only (QH1-QH3). Never add rugs, poufs, LEGO, gear walls or childish decor.' }
  };
  // מה שנוסף לחדר גן אחרי חבילת הבסיס, לפי הסדר. מסך תיאטרון הצללים (Y1) לא כאן: הוא תוספת לבחירה בהצעה
  var GAN_FILL = [ // ספרייה אחת בלבד: ארונות, קופסאות ומגשים נוספים רק מרשימת המוצרים (אייל 30.12: "חדר צפוף, עם 3 ספריות")
    { code: 'G1', name: 'גלריה ליצירות הילדים', opp: true, min: 45 },
    { code: 'Y4', name: 'שולחן אור', min: 28 }
  ];
  var CORNERS = { both: 'פינת צל ושולחן לגו', shade: 'פינת צל', lego: 'שולחן לגו', none: 'בלי שטיח ופינה' };
  function stagePrinters(p) { var s = STAGES[(p || {}).stage]; return !s ? 0 : p.printers != null ? p.printers : p.basic ? 0 : s.printers; }
  /* ההגדרות שנגזרות מהשכבה. מה שהמשתמש הוסיף או הסיר (extras, sizes, removed, cart) נשאר */
  function stagePrefs(prefs, stage) {
    var s = STAGES[stage]; if (!s) return prefs;
    var q = Object.assign({}, prefs, { stage: stage, seating: 'zones', age: s.age, middle: 'auto', softCorner: s.soft, roundTables: null, midTables: null, benchChairsSet: false, corner: s.corner || null });
    if (s.basic) q.basic = q.fill = true; else { delete q.basic; delete q.fill; } // חדרי גן שסודרו לפני 30.12 נשארים בלי basic, ולכן לא משתנים
    delete q.powerRows; return q;
  }
  function stageLook(look, stage) { // הפלטה מתחלפת רק אם הנוכחית לא מתאימה לשכבה; הרצפה נשארת
    var s = STAGES[stage]; if (!s) return look;
    var cur = look && look.theme, ok = THEMES.some(function (t) { return t.id === cur && t.stages && t.stages.indexOf(stage) >= 0; });
    var th = THEMES.filter(function (t) { return t.id === (ok ? cur : s.theme); })[0];
    return ok ? look : Object.assign({}, look, th.look, { theme: th.id });
  }
  function themesFor(stage, look) { var cur = themeOf(look).id; return THEMES.filter(function (t) { return STAGES[stage] ? (t.stages || []).indexOf(stage) >= 0 || t.id === cur : !t.only || t.id === cur; }); }
  function applyAge(items, age) {
    var g = AGE_GROUPS[age]; if (!g || age === 'young') return items;
    items.forEach(function (o) {
      var c = CATALOG[o.code]; if (!c) return;
      if (c.type === 'bench' && age === 'teen' && o.group && o.group !== 'bench') o.h = g.table; // שולחן ישיבה באמצע החדר, עם כיסאות
      else if (c.type === 'bench' || c.type === 'heavy') o.h = g.bench;
      else if ((c.type === 'round' || c.type === 'square') && o.code !== 'LG1') o.h = g.table;
      else if (c.type === 'chair') { o.seat = g.seat; o.h = g.chairH; }
    });
    return items;
  }
  /* מעברים צרים (אייל 24.12: "שייתן ציון למעבר לא טוב"): המרווח בין אזור שולחן הנגרים, השולחנות ושולחן הלגו,
     מהצר לרחב. from/to = קטע הקו שמסמנים בתוכנית; score 0–100 (מ-90 ס״מ ומעלה = 100) */
  function tightSpots(items) {
    var g = {}, out = [];
    items.forEach(function (o) {
      var c = CATALOG[o.code]; if (!c || !onFloor(o.code) || c.type === 'rug' || c.type === 'pouf') return;
      var k = o.id === 'bench' || o.id === 'bench2' || o.group === 'bench' ? 'bench' : o.group || o.id, b = bbox(footprint(o));
      if (!g[k]) g[k] = { k: k, b: b, table: false };
      else g[k].b = { x0: Math.min(g[k].b.x0, b.x0), y0: Math.min(g[k].b.y0, b.y0), x1: Math.max(g[k].b.x1, b.x1), y1: Math.max(g[k].b.y1, b.y1) };
      if (isTable(o.code) || c.type === 'bench') g[k].table = true;
    });
    var ks = Object.keys(g).map(function (k) { return g[k]; }).filter(function (q) { return q.table; });
    ks.forEach(function (a, i) {
      ks.slice(i + 1).forEach(function (q) {
        var A = a.b, B = q.b, gap = rectGap(A, B); if (gap >= 0.9) return;
        var mid = function (a0, a1, b0, b1) { var lo = Math.max(a0, b0), hi = Math.min(a1, b1); return lo <= hi ? [(lo + hi) / 2, (lo + hi) / 2] : a1 < b0 ? [a1, b0] : [a0, b1]; };
        var x = mid(A.x0, A.x1, B.x0, B.x1), y = mid(A.y0, A.y1, B.y0, B.y1);
        out.push({ a: a.k, b: q.k, gap: round2(gap), from: { x: x[0], y: y[0] }, to: { x: x[1], y: y[1] }, score: Math.round(100 * Math.min(1, gap / 0.9)) });
      });
    });
    return out.sort(function (a, b) { return a.gap - b.gap; });
  }

  /* ---------- סידור לפי אזורים (אייל 24.12) ----------
     ברירת המחדל. בכל חדר יש אזורים קבועים:
       קיר כוח: לוחות כלים מקיר לקיר, 2 שולחנות נגרים צמודים (או שולחן אחד וצמודה אליו ספריית מגירות), כותרת מעל;
       ספריית חומרים עם שלט, על הקיר הצמוד וקרוב לקיר הכוח;
       קיר השראה מול קיר הכוח: לפחות 3 משפטים באותיות עץ, תמונות ממציאים, גלריית עבודות הילדים, שטיח ופופים לפניו.
     באמצע: שולחנות עגולים או שולחנות נגרים, מה שנכנס מרווח יותר. שולחן לגו (בלי כיסאות, ליד השטיח והפופים) רק אם נשאר מקום.
     כשצפוף לא מוותרים על פריטים: מקטינים את המרווחים, מדרגה אחר מדרגה. */
  var ZONE_GAPS = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];
  var QUOTES = ['QW1', 'QW2', 'QW4', 'QW3', 'QW5'];
  /* חבילת הגן: אם הספרייה לא נכנסה כי הכיסאות תפסו את הקיר הצמוד, מנסים שוב כשהיא חלק מקיר הכוח */
  function zoneLayout(room, prefs) {
    var a = zoneLayout0(room, prefs), has = function (x) { return x && x.items.some(function (o) { return o.id === 'shelf'; }); };
    if (!a || has(a) || !prefs || !prefs.basic) return a;
    var b = zoneLayout0(room, Object.assign({}, prefs, { libIn: true })); return has(b) ? b : a;
  }
  function zoneLayout0(room, prefs) {
    var p = Object.assign({ chairCode: '4.1', roundCode: '3.1', chairsPerRound: 6, roundTables: null, middle: 'auto', softCorner: true, extras: [], sizes: {} }, prefs || {}), stage = STAGES[p.stage] || null, basic = !!(stage && p.basic), full = basic && !!p.fill;
    var nBench = p.benchChairsSet ? p.benchChairs : stage && stage.age === 'teen' ? 0 : 6, // בתיכון עובדים בקיר הכוח בעמידה
      H = room.H || 2.8, items = [], notes = [];
    var doors = clearZones(room);
    var solid = doors.concat((room.openings || []).map(function (o) { return obstacleRect(room, o); }).filter(Boolean));
    var IN = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] };
    var auto = function (o) { o.auto = true; items.push(o); return o; }; // auto = הכלי הוסיף לבד, ולכן סידור חוזר לא מחשיב אותו כבקשה שלך
    // רצועה לאורך קיר w, מ-t0 עד t1, בעומק d מהקיר
    function band(w, t0, t1, d) {
      var a = onWall(room, w, t0, 0), b = onWall(room, w, t1, 0), n = IN[w];
      return { x0: Math.min(a.x, b.x, a.x + n[0] * d), x1: Math.max(a.x, b.x, a.x + n[0] * d), y0: Math.min(a.y, b.y, a.y + n[1] * d), y1: Math.max(a.y, b.y, a.y + n[1] * d) };
    }
    var hits = function (r, list) { return list.some(function (q) { return overlapArea(r, q) > 1e-6; }); };
    var boxes = function () { return items.filter(function (o) { return onFloor(o.code); }).map(function (o) { return bbox(footprint(o)); }); };
    // קטעי קיר פנויים בטווח גבהים, שגם הרצפה לפניהם (בעומק d) לא באזור של דלת
    function segs(w, z0, z1, d) {
      var out = [], cur = null, len = wallLen(room, w), free = freeSegmentsZ(room, w, z0, z1);
      for (var t = 0; t < len - 1e-9; t += 0.05) {
        var a = t, b = Math.min(len, t + 0.05), ok = free.some(function (q) { return q[0] <= a + 1e-6 && q[1] >= b - 1e-6; }) && !(d && hits(band(w, a, b, d), solid));
        if (ok) { if (cur) cur[1] = b; else cur = [a, b]; } else if (cur) { out.push(cur); cur = null; }
      }
      if (cur) out.push(cur);
      return out;
    }

    // 1. קיר הכוח: לכל קיר, ההרכב העשיר ביותר שנכנס בו
    /* חבילת הבסיס: שולחן אחד ולוח אחד מעליו, שניהם ברוחב הקטע הפנוי (נישה או קיר שלם) */
    // יש בקיר a מקום לספרייה (1.6 מ׳ לפחות), אחרי מה ששולחן הנגרים בקיר w תופס מהפינה
    function libRoom(a, w) {
      if (isOpen(room, a)) return false; var c = CATALOG['5.1'], len = wallLen(room, a), cut = a === opposite(w) ? 0 : p.libIn ? 0.6 + 0.475 : 0.6; // libIn: גם הכיסאות של שולחן הנגרים נחשבים
      return freeSegments(room, a, c.h).some(function (s) { return Math.min(s[1], w === 'N' || w === 'E' ? len - cut : len) - Math.max(s[0], w === 'S' || w === 'W' ? cut : 0) >= c.w; });
    }
    function fitOn(w) {
      var best = null;
      [1.2, 1.0].forEach(function (ph) {
        segs(w, 0, 0.65, 0.6 + 0.475).forEach(function (f) {
          freeSegmentsZ(room, w, RULES.panelBottom, RULES.panelBottom + ph).forEach(function (q) {
            var s = [Math.max(f[0], q[0]), Math.min(f[1], q[1])], bw = Math.floor((s[1] - s[0] - 0.04) * 100 + 1e-6) / 100; if (bw < 1.2) return;
            if (isCorner(room)) bw = room.open.length === 3 ? Math.min(bw, Math.max(1.8, bw - CATALOG['5.3'].w)) : bw; // קיר הכוח תמיד מקצה לקצה (אייל 30.12). רק כשיש קיר אחד נשאר בו מקום לספרייה
            if (isCorner(room) && room.open.length < 3 && !WALLS.some(function (a) { return a !== w && libRoom(a, w); })) bw = bw >= 4.2 ? round2(bw - CATALOG['5.3'].w - 0.14) : bw >= 3.4 ? round2(bw - CATALOG['5.1'].w - 0.14) : bw; // חלון תופס את הקיר השני: הספרייה משלימה את קיר הכוח
            var sc = Math.min(bw, 3.6) * 8 + ph * 3;
            if (!best || sc > best.score) best = { score: sc, wall: w, seg: s, n: 1, drawers: false, bc: '1.4', bw: bw, pc: 'X6', ph: ph, v: 0.02, need: bw + 0.04, fit: true };
          });
        });
      });
      return best;
    }
    function powerOn(w) {
      var best = basic ? fitOn(w) : null, D = 0.6 + 0.475;
      if (!basic) [[1.2, { '2.4': '6.1' }], [1.0, { '2.4': '6.2', '2.2': '6.3', '2': '6.4' }]].forEach(function (hp) {
        segs(w, 0, 0.65, D).forEach(function (f) {
          freeSegmentsZ(room, w, RULES.panelBottom, RULES.panelBottom + hp[0]).forEach(function (q) {
            var s = [Math.max(f[0], q[0]), Math.min(f[1], q[1])], L = s[1] - s[0];
            [RULES.viseClear, 0.2].forEach(function (v) {
              ['1.1', '1.2', '1.3'].forEach(function (bc) {
                var bw = CATALOG[bc].w, pc = hp[1][String(bw)]; if (!pc) return;
                [[2, 1, 50], [2, 0, 40], [1, 1, 30], [1, 0, 10]].forEach(function (k) {
                  var need = k[0] * bw + 2 * v + (k[1] ? CATALOG.K3.w : 0); if (L < need - 1e-9) return;
                  // עם 2 שולחנות לוחות הכלים קודמים: ספריית מגירות מצטרפת רק כשהלוחות נשארים בגודל מלא (אייל 24.12: קיר מרשים, מקיר לקיר, עם כל הכלים)
                  if (k[0] === 2 && k[1] && (bw < 2.4 || v < RULES.viseClear)) return;
                  if (k[1] && !freeSegments(room, w, CATALOG.K3.h).some(function (g) { return g[1] - g[0] >= CATALOG.K3.w && g[0] <= s[0] + 0.01 && g[1] >= s[1] - 0.01; })) return;
                  var sc = k[2] + bw * 2 + (v === RULES.viseClear ? 3 : 0) + hp[0];
                  if (!best || sc > best.score) best = { score: sc, wall: w, seg: s, n: k[0], drawers: !!k[1], bc: bc, bw: bw, pc: pc, ph: hp[0], v: v, need: need };
                });
              });
            });
          });
        });
      });
      if (!best) return null;
      // קיר השראה טוב ממול, ספרייה על קיר צמוד, ומבט מהדלת
      var opp = segs(opposite(w), 1.2, 2.2, 0).reduce(function (a, s) { return Math.max(a, s[1] - s[0]); }, 0);
      var lib = adjacent(w).some(function (a) { return segs(a, 0, 1.6, 0.4).some(function (s) { return s[1] - s[0] >= 1.6; }); });
      best.score += Math.min(opp, 5) + (lib ? 4 : 0) + (doors.length && (room.openings || []).some(function (o) { return o.type === 'door' && o.wall === opposite(w); }) ? 1 : 0);
      return best;
    }
    var pw = room.centralWall ? powerOn(room.centralWall) : null;
    if (!pw) {
      WALLS.forEach(function (w) { var c = powerOn(w); if (c && (!pw || c.score > pw.score)) pw = c; });
      if (pw && room.centralWall) notes.push('ב' + WALL_NAMES[room.centralWall].split(' (')[0] + ' שנבחר אין מקום לשולחן נגרים וללוח כלים, ולכן קיר הכוח הוא ' + WALL_NAMES[pw.wall].split(' (')[0]);
    }
    if (!pw) return null; // אין בחדר קיר לשולחן נגרים עם לוח: הסידור הכללי מטפל
    var cw = pw.wall, opp = opposite(cw), K3 = CATALOG.K3;
    // ספריית המגירות בקצה שקרוב לקיר הצמוד הפנוי יותר, כדי שכל האחסון יהיה יחד
    var lowSide = segs(adjacent(cw)[0], 0, 1.6, 0.4).reduce(function (a, s) { return a + s[1] - s[0]; }, 0) >= segs(adjacent(cw)[1], 0, 1.6, 0.4).reduce(function (a, s) { return a + s[1] - s[0]; }, 0);
    var slack = pw.seg[1] - pw.seg[0] - pw.need, g0 = pw.drawers ? (lowSide ? pw.seg[0] : pw.seg[1] - pw.need) + (lowSide ? 1 : -1) * Math.min(slack / 2, 0.3) : pw.seg[0] + slack / 2;
    // בפינה עם קיר צמוד אחד: השולחן נצמד לצד הפתוח, והספרייה יושבת בפינה שבין הקירות
    if (pw.fit && isCorner(room)) { var shutA = adjacent(cw).filter(function (w) { return !isOpen(room, w); }); if (!shutA.length || shutA.length === 2 && slack > 1.5) g0 = pw.seg[0]; /* קיר אחד, או נישה שהספרייה משלימה בה את הקיר: השולחן בקצה והספרייה לידו */ else if (shutA.length === 1) g0 = shutA[0] === 'W' || shutA[0] === 'S' ? pw.seg[1] - pw.need - Math.min(slack, 0.1) : pw.seg[0] + Math.min(slack, 0.1); }
    var b0 = g0 + pw.v + (pw.drawers && lowSide ? K3.w : 0), k3t = pw.drawers ? (lowSide ? g0 + K3.w / 2 : g0 + pw.need - K3.w / 2) : null;
    for (var i = 0; i < pw.n; i++) {
      var t = b0 + pw.bw * (i + 0.5), bp = onWall(room, cw, t, 0.6), pp = onWall(room, cw, t, 0.05);
      auto({ id: i ? 'panelB' : 'panel', code: pw.pc, x: pp.x, y: pp.y, rot: pp.rot, wall: cw, z: RULES.panelBottom }); if (pw.fit) { items[items.length - 1].w = pw.bw; items[items.length - 1].h = pw.ph; }
      auto({ id: i ? 'bench2' : 'bench', code: pw.bc, x: bp.x, y: bp.y, rot: bp.rot, wall: cw }); if (pw.fit) items[items.length - 1].w = pw.bw;
      var nc = Math.min(Math.floor(pw.bw / 0.4 + 1e-9), pw.n === 2 ? (i ? Math.floor(nBench / 2) : Math.ceil(nBench / 2)) : nBench);
      for (var c = 0; c < nc; c++) {
        var q0 = onWall(room, cw, t - pw.bw / 2 + pw.bw * (c + 0.5) / nc, 0);
        auto({ id: (i ? 'bd' : 'bc') + c, code: p.chairCode, x: q0.x + IN[cw][0] * 0.9, y: q0.y + IN[cw][1] * 0.9, rot: (q0.rot + 180) % 360, group: 'bench' });
      }
    }
    if (pw.drawers) { var kp = onWall(room, cw, k3t, K3.d); auto({ id: 'drawers', code: 'K3', x: kp.x, y: kp.y, rot: kp.rot, wall: cw }); }
    // לוחות כלים מקיר לקיר בשאר הקיר, חוץ ממה שספריית המגירות מסתירה
    var fill = 0, taken = items.filter(function (o) { return o.wall === cw && o.code !== pw.bc; }).map(function (o) { var tt = cw === 'S' || cw === 'N' ? o.x : o.y, w = CATALOG[o.code].w; return [tt - w / 2 - 0.02, tt + w / 2 + 0.02]; });
    if (!pw.fit) freeSegmentsZ(room, cw, RULES.panelBottom, RULES.panelBottom + pw.ph).forEach(function (s) {
      var parts = [[s[0] + 0.03, s[1] - 0.03]];
      taken.forEach(function (k) { parts = parts.reduce(function (a, q) { return a.concat(k[0] >= q[1] || k[1] <= q[0] ? [q] : [[q[0], k[0]], [k[1], q[1]]]); }, []); });
      parts.forEach(function (q) {
        var len = q[1] - q[0]; if (len < 0.3) return;
        for (var n = Math.ceil(len / 2.4), j = 0; j < n; j++) {
          var wd = Math.floor((len / n - (n > 1 ? 0.02 : 0)) * 100) / 100, f = onWall(room, cw, q[0] + len * (j + 0.5) / n, 0.05);
          auto({ id: 'panelx' + (++fill), code: 'X6', x: f.x, y: f.y, rot: f.rot, wall: cw, z: RULES.panelBottom, w: wd, h: pw.ph });
        }
      });
    });
    if (pw.fit) notes.push('קיר כוח ב' + WALL_NAMES[cw].split(' (')[0] + ': שולחן נגרים ולוח כלים מעליו, שניהם ברוחב ' + Math.round(pw.bw * 100) + ' ס״מ' + (isCorner(room) && pw.bw < wallLen(room, cw) - 1.5 ? ', והספרייה משלימה את הקיר' : ', מקצה לקצה'));
    else notes.push('קיר כוח ב' + WALL_NAMES[cw].split(' (')[0] + ': ' + (pw.n === 2 ? '2 שולחנות נגרים צמודים' : 'שולחן נגרים') + (pw.drawers ? (pw.n === 2 ? ', ספריית מגירות' : ' וצמודה אליו ספריית מגירות') : '') + ', ולוחות כלים לאורך הקיר');

    // 2. ספריית חומרים: קיר צמוד, הכי קרוב לקיר הכוח; אם אין, בכל קיר אחר
    var occupied = function (r, m) { return hits(inflate(r, m || 0), boxes()) || hits(r, solid); };
    var hidesPanel = function (w, a, b, h) { return items.some(function (o) { var ty = CATALOG[o.code].type; if (o.wall !== w || onFloor(o.code)) return false; var s = itemSize(o), tt = w === 'S' || w === 'N' ? o.x : o.y, z = o.z != null ? o.z : 1.2; return h > z && Math.min(b, tt + s.w / 2) - Math.max(a, tt - s.w / 2) > 0.01 && (ty === 'panel' || ty === 'cnc' || CATALOG[o.code].wallMount); }); };
    function wallSpot(code, walls, near, front, ok) { // המקום הטוב ביותר לפריט צמוד קיר; near(w, t) = מרחק מהיעד
      var cc = CATALOG[code], best = null;
      walls.forEach(function (w) {
        freeSegments(room, w, cc.h).forEach(function (s) {
          for (var t0 = s[0] + cc.w / 2, t1 = s[1] - cc.w / 2, t = t0, tn = false; t <= t1 + 1e-9 && !tn; tn = t >= t1 - 1e-9, t = Math.min(t + 0.05, t1)) { // כולל המיקום הצמוד לקצה
            var r = band(w, t - cc.w / 2, t + cc.w / 2, cc.d);
            if (occupied(r, -0.001) || hidesPanel(w, t - cc.w / 2, t + cc.w / 2, cc.h)) continue;
            if (front && occupied(band(w, t - cc.w / 2, t + cc.w / 2, cc.d + front), -0.001)) continue;
            if (ok && !ok(r)) continue;
            var sc = near(w, t); if (!best || sc < best.sc) best = { sc: sc, w: w, t: t };
          }
        });
      });
      if (!best) return null;
      var q = onWall(room, best.w, best.t, cc.d);
      return { code: code, x: round2(q.x), y: round2(q.y), rot: q.rot, wall: best.w, sc: best.sc };
    }
    var fromPower = function (w, t) { return cw === 'S' || cw === 'W' ? t : wallLen(room, w) - t; };
    var lib = null;
    (pw.fit && isCorner(room) && pw.bw < pw.seg[1] - pw.seg[0] - 1.5 ? [[[cw], 0]] : []).concat([[adjacent(cw), 0.45], [adjacent(cw), 0], [[opp], 0.45], [[cw], 0], [[opp], 0]]).some(function (a) {
      ['5.3', '5.2', '5.1'].forEach(function (code) {
        var s = wallSpot(code, a[0], function (w, t) { return fromPower(w, t) - CATALOG[code].w / 2 + (2 - CATALOG[code].w) * 1.5; }, a[1]);
        if (s && (!lib || s.sc < lib.sc)) lib = s;
      });
      return !!lib;
    });
    if (lib) { delete lib.sc; lib.id = 'shelf'; auto(lib); notes.push('ספריית חומרים ב' + WALL_NAMES[lib.wall].split(' (')[0] + (lib.wall === opp ? '' : ', קרוב לקיר הכוח')); }
    else notes.push('לא נמצא קיר פנוי לספריית החומרים (כוורת 1.6 מ׳ לפחות)');

    // 3. ריהוט קיר שביקשת במפורש: המרווח לפניו קטן לפי הצורך
    var ex = (p.extras || []).filter(function (c) { return CATALOG[c]; });
    ex.filter(isWallItem).sort(function (a, b) { return CATALOG[b].h - CATALOG[a].h; }).forEach(function (code, k) {
      var s = null; [0.6, 0.4, 0.2, 0].some(function (f) { s = wallSpot(code, WALLS, function (w, t) { return w === cw ? 9 : (w === opp ? 4 : 0) + fromPower(w, t) * 0.1; }, f); return s; });
      if (s) { delete s.sc; s.id = 'x' + k + '-' + code.replace('.', ''); items.push(s); } else notes.push('לא נמצא מקום על הקירות ל' + CATALOG[code].name);
    });
    // גלריית עבודות הילדים: על קיר ההשראה מול קיר הכוח (אייל 24.12), בקצה הקיר, כדי שלידה יישאר רצף למשפטים ולשטיח
    if (stage && stage.press && CATALOG.M01 && ex.indexOf('M01') < 0) { // מקדחת העמוד לפני השולחנות, כי היא הפריט שהכי קל למקם
      var dp = null; [[adjacent(cw), 0.8], [adjacent(cw).concat([opp]), 0.6], [WALLS, 0.4]].some(function (a) { dp = wallSpot('M01', a[0], fromPower, a[1]); return dp; });
      if (dp) { delete dp.sc; dp.id = 'press'; auto(dp); notes.push('מקדחת עמוד ליד קיר הכוח (מתומחרת כתוספת נפרדת)'); } else notes.push('לא נמצא קיר פנוי למקדחת העמוד');
    }
    if (!basic && (!stage || stage.gallery)) { // בחבילת הבסיס הגלריה היא תוספת מרשימת המוצרים
      var gs = null, gNear = function (w, t) { return (w === opp ? 0 : 5) + Math.min(t, wallLen(room, w) - t); };
      [[[opp], 0.6], [[opp], 0.3], [adjacent(cw), 0.6], [adjacent(cw), 0.3]].some(function (a) { gs = wallSpot('G1', a[0], gNear, a[1]); return gs; });
      if (gs) { delete gs.sc; gs.id = 'gallery'; auto(gs); } else notes.push('לא נמצא קיר פנוי לגלריית העבודות (2.2 מ׳)');
    }

    // 4. האמצע ופינת הישיבה, יחד, במרווח הגדול ביותר שמכניס הכל
    var along = cw === 'S' || cw === 'N';
    var gb = function (g) { return g.map(function (o) { return bbox(footprint(o)); }).reduce(function (a, b) { return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }; }); };
    var proMid = !!stage && stage.middle[0] === 'pro' && (p.middle === 'auto' || p.middle === 'pro'), // בתיכון שולחן עגול שביקשת נוסף לשולחנות המקצועיים, לא במקומם
      nWanted = p.midTables != null ? p.midTables : p.roundTables != null && !proMid ? p.roundTables : 2, nDesk = 0;
    function island(rot, x, y, gid) { // שולחן נגרים עם 3 כיסאות מכל צד
      var out = [{ id: gid, code: '1.1', x: x, y: y, rot: rot, group: gid }], ns = p.chairsPerSide && p.chairsPerSideSet ? p.chairsPerSide : 3;
      for (var s = 0; s < 2; s++) for (var j = 0; j < ns; j++) {
        var u = -1.2 + 2.4 * (j + 0.5) / ns, v = (s ? 1 : -1) * 0.6;
        out.push({ id: gid + 'c' + (s * ns + j), code: p.chairCode, x: round2(x + (rot ? v : u)), y: round2(y + (rot ? u : v)), rot: rot ? (s ? 270 : 90) : (s ? 180 : 0), group: gid });
      }
      return out;
    }
    var tableEx = ex.filter(function (c) { return isTable(c) && CATALOG[c].type !== 'round'; });
    // שולחן הנגרים הכבד, לאורך קיר הכוח או לרוחבו
    function heavyObj(user) { return { make: (along ? [0, 90] : [90, 0]).map(function (r) { return function (x, y, id) { return tableGroup('W1', x, y, Object.assign({}, p, { rot: r }), id); }; }), pre: 'st', user: user }; }
    var kinds = { round: function () { var a = []; for (var i = 0; i < nWanted; i++) a.push({ make: [function (x, y, id) { return tableGroup(p.roundCode, x, y, p, id); }], pre: 'rt' }); return a; },
      bench: function () { var a = []; for (var i = 0; i < nWanted; i++) a.push({ make: [function (x, y, id) { return island(along ? 0 : 90, x, y, id); }, function (x, y, id) { return island(along ? 90 : 0, x, y, id); }], pre: 'rb' }); return a; },
      square: function () { var a = []; for (var i = 0; i < nWanted; i++) a.push({ make: [function (x, y, id) { return tableGroup('2.1', x, y, p, id); }], pre: 'rt' }); return a; },
      // תיכון: שולחנות נגרים מקצועיים (R1, עובדים בעמידה) ושולחן ארוך עם כיסאות לתכנון ולאלקטרוניקה
      pro: function () {
        var a = [], r1 = function (r) { return function (x, y, id) { var g = tableGroup('R1', x, y, p, id); g[0].rot = r; return g; }; };
        for (var i = 0; i < nWanted; i++) a.push({ make: (along ? [0, 90] : [90, 0]).map(r1), pre: 'st' });
        for (var j = 0; j < nDesk; j++) a.push({ make: [function (x, y, id) { return island(along ? 0 : 90, x, y, id); }, function (x, y, id) { return island(along ? 90 : 0, x, y, id); }], pre: 'rb' });
        return a;
      },
      heavy: function () { var a = []; for (var i = 0; i < nWanted; i++) a.push(heavyObj()); return a; } };
    var fixedEx = tableEx.map(function (c) { return c === 'W1' ? heavyObj(true) : { make: [function (x, y, id) { return tableGroup(c, x, y, p, id); }], pre: 'st', user: true, corner: CATALOG[c].type === 'legotable' }; });
    var lego = { make: [0, 90].map(function (r) { return function (x, y, id) { var g = tableGroup('LG1', x, y, p, id); g[0].rot = r; return g; }; }), pre: 'lg', corner: true };
    var stat = boxes().concat(doors), solids = solid;
    var benchB = items.filter(function (o) { return o.group === 'bench' || o.id === 'bench' || o.id === 'bench2'; }).map(function (o) { return bbox(footprint(o)); });
    var otherB = items.filter(function (o) { return onFloor(o.code) && o.group !== 'bench' && o.id !== 'bench' && o.id !== 'bench2'; }).map(function (o) { return bbox(footprint(o)); });
    var rugC = CATALOG.C1;
    function rugSpots(sw, sd) { // שטיח צמוד לקיר ההשראה; אם אין שם מקום, צמוד לקיר אחר
      var out = [];
      [opp].concat(adjacent(cw)).forEach(function (w, wi) {
        if (isOpen(room, w)) return; var n = w === 'S' || w === 'N', len = wallLen(room, w);
        [0, 90].forEach(function (rot) {
          var al = (rot === 0) === n ? sw : sd, dp = (rot === 0) === n ? sd : sw;
          for (var t = al / 2 + 0.1; t <= len - al / 2 - 0.1 + 1e-9; t += 0.4) {
            var r = band(w, t - al / 2, t + al / 2, dp + 0.05); if (hits(r, stat) || hits(r, solids) || shelfFront && !smallRug && hits(r, [shelfFront])) continue;
            var q = onWall(room, w, t, dp + 0.1);
            out.push({ box: r, wall: w, x: round2(q.x), y: round2(q.y), rot: rot, w: sw, d: sd, cost: wi * 2 + (al < dp ? 0.6 : 0) });
          }
        });
      });
      // בפינה פתוחה השטיח לא חייב קיר: גם באמצע ועד הצד הפתוח
      if (isCorner(room)) [0, 90].forEach(function (rot) {
        var a = (rot ? sd : sw) / 2, b = (rot ? sw : sd) / 2;
        var ticks = function (m, len) { var t = [], v; for (v = len - m - 0.05; v >= m + 0.05 - 1e-9; v -= 0.3) t.push(v); if (len >= 2 * m + 0.1) t.push(m + 0.05); return t; };
        ticks(a, room.L).forEach(function (x) { ticks(b, room.W).forEach(function (y) {
          var q = { x0: x - a, x1: x + a, y0: y - b, y1: y + b }; if (hits(q, stat) || hits(q, solids) || shelfFront && !smallRug && hits(q, [shelfFront])) return;
          out.push({ box: q, wall: null, x: round2(x), y: round2(y), rot: rot, w: sw, d: sd, cost: 0.6 + 0.5 * Math.min(q.x0, room.L - q.x1) + 0.5 * Math.min(q.y0, room.W - q.y1) }); // הפינה הרכה בקצה, לא בין השולחנות
        }); });
      });
      return out;
    }
    // בפינה פתוחה לא מניחים שטיח ופופים לפני הספרייה
    var smallRug = false, shelfFront = isCorner(room) && lib ? band(lib.wall, (lib.wall === 'S' || lib.wall === 'N' ? lib.x : lib.y) - CATALOG[lib.code].w / 2, (lib.wall === 'S' || lib.wall === 'N' ? lib.x : lib.y) + CATALOG[lib.code].w / 2, CATALOG[lib.code].d + 0.45) : null, legoNear = 0; // המרחק הגדול ביותר בין הלגו לשטיח (0 = בלי הגבלה)
    function pack(objs, gap, rug) {
      var g2 = Math.min(gap, 0.7), blocks = benchB.map(function (b) { return inflate(b, gap); }).concat(otherB.map(function (b) { return inflate(b, g2); })), placed = [], cx = room.L / 2, cy = room.W / 2;
      solids.forEach(function (b) { blocks.push(b); });
      if (rug) blocks.push(inflate(rug.box, smallRug ? 0.15 : gap / 2));
      var cands = objs.map(function (o) {
        var out = [];
        o.make.forEach(function (mk, mi) {
          var b = o.bx = gb(mk(0, 0, 'g'));
          for (var x = 0.08 - b.x0; x <= room.L - 0.08 - b.x1 + 1e-9; x += 0.2) for (var y = 0.08 - b.y0; y <= room.W - 0.08 - b.y1 + 1e-9; y += 0.2) {
            var r = { x0: x + b.x0, x1: x + b.x1, y0: y + b.y0, y1: y + b.y1 };
            if (!hits(r, blocks)) out.push({ x: round2(x), y: round2(y), r: r, m: mi });
          }
        });
        return out;
      });
      if (cands.some(function (c) { return !c.length; })) return null;
      var best = null, first = cands[0], stride = Math.max(1, Math.floor(first.length / 110));
      for (var f = 0; f < first.length; f += stride) {
        placed = [first[f]];
        for (var k = 1; k < objs.length && placed; k++) {
          var bk = null;
          for (var j = 0; j < cands[k].length; j++) {
            var c = cands[k][j]; if (placed.some(function (q) { return rectGap(q.r, c.r) < gap - 1e-6; }) || legoNear && rug && objs[k].corner && rectGap(rug.box, c.r) > legoNear) continue;
            var a = placed[0], s = objs[k].corner && rug ? Math.hypot(c.x - rug.x, c.y - rug.y)
              : Math.abs((a.x + c.x) / 2 - cx) + Math.abs((a.y + c.y) / 2 - cy) + 1.5 * Math.abs(along ? c.y - a.y : c.x - a.x) + (c.m !== a.m ? 2 : 0);
            if (!bk || s < bk.s) bk = { s: s, c: c };
          }
          if (bk) placed.push(bk.c); else placed = null;
        }
        if (!placed) continue;
        var core = placed.filter(function (q, i) { return !objs[i].corner; }); if (!core.length) core = placed;
        var mx = core.reduce(function (a, q) { return a + q.x; }, 0) / core.length, my = core.reduce(function (a, q) { return a + q.y; }, 0) / core.length;
        var sp = core.reduce(function (a, q) { return a + Math.abs(along ? q.y - my : q.x - mx); }, 0);
        var sc = Math.hypot(mx - cx, my - cy) + sp * 0.8 + (placed[0].m ? 0.5 : 0);
        if (!best || sc < best.s) best = { s: sc, pl: placed };
      }
      return best;
    }
    function solve(kind, more, floorGap, rugs) { // rugs = לנסות רק את מקומות השטיח האלה (חיסכון בזמן בחדר גדול)
      var objs = kinds[kind]().concat(fixedEx, more || []), res = null;
      if (!objs.length && !p.softCorner) return { gap: 0.9, objs: [], pl: [], rug: null };
      ZONE_GAPS.some(function (gap) {
        if (floorGap && gap < floorGap - 1e-9) return true;
        var sizes = p.softCorner ? (gap > 0.5 && !smallRug ? [[rugC.w, rugC.d]] : [[rugC.w, rugC.d], [1.6, 1.1]]) : [null];
        return sizes.some(function (sz) {
          (rugs || (sz ? rugSpots(sz[0], sz[1]) : [null])).forEach(function (rug) {
            var r = objs.length ? pack(objs, gap, rug) : { s: 0, pl: [] }; if (!r) return;
            var s = r.s + (rug ? rug.cost : 0); if (!res || s < res.s) res = { s: s, gap: gap, objs: objs, pl: r.pl, rug: rug, kind: kind };
          });
          return !!res;
        });
      });
      return res;
    }
    var pick = null, askedN = nWanted, askedRug = p.softCorner, midKinds = p.middle !== 'auto' && kinds[p.middle] ? [p.middle] : basic ? ['round'] : proMid ? ['pro'] : p.roundTables != null ? ['round'] : stage ? stage.middle : null;
    if (midKinds && midKinds[0] === 'pro') { // הרכב עשיר קודם, במעברים של 80 ס״מ לפחות; תמיד עדיף שולחן עם כיסאות על עוד שולחן עבודה
      var area = room.L * room.W, combos = p.midTables != null ? [[nWanted, 1], [nWanted, 0]] : (area >= 70 ? [[3, 2], [3, 1]] : []).concat([[2, 1], [1, 1], [0, 1], [1, 0]]);
      [0.8, 0.6, 0.1].some(function (g) { return combos.some(function (c) { nWanted = c[0]; nDesk = c[1]; pick = solve('pro', null, g); return pick; }); });
      if (!pick) nWanted = nDesk = 0;
      askedN = p.midTables != null ? askedN : nWanted;
    }
    if (basic && midKinds[0] !== 'pro') { // קודם הבסיס לבד: Ø110 אם נשארים מעברים של 70 ס״מ, ואם לא Ø100. השטיח והלגו מצטרפים אחר כך
      p.softCorner = askedRug = false;
      var user110 = p.roundCode, codes = midKinds[0] === 'round' && user110 === '3.1' ? ['3.1', '3.3'] : [user110];
      // שולחן שני שהכלי מוסיף מעצמו נכנס רק אם אפשר לעבור לידו (50 ס״מ). שולחן אחד, או מספר שביקשת במפורש, נכנס גם בצפיפות
      var freeN = p.midTables == null && p.roundTables == null, tight, n0 = nWanted;
      while (!pick) {
        tight = !freeN || nWanted <= 1;
        codes.some(function (c, i) { p.roundCode = c; pick = solve(midKinds[0], null, i < codes.length - 1 ? 0.7 : tight ? 0 : 0.5); return pick; });
        if (pick || (!nWanted && !fixedEx.length)) break;
        if (nWanted > 0) nWanted--; else { fixedEx = []; nWanted = askedN; } // מה שביקשת ולא נכנס נוסף אחר כך בכל מקרה
      }
      if (freeN && pick && n0 > 1 && nWanted === 1) { askedN = 1; notes.push('שולחן עגול שני לא נכנס: היו נשארים מעברים של פחות מ-50 ס״מ. אפשר להוסיף אותו ברשימת המוצרים'); }
    }
    while (!pick && !(midKinds && midKinds[0] === 'pro')) {
      var want = midKinds ? midKinds : p.roundTables != null ? ['round'] : p.age === 'older' ? ['bench', 'round'] : ['round', 'bench'];
      want.map(function (k) { return solve(k); }).filter(Boolean).forEach(function (r) { if (!pick || r.gap > pick.gap + 1e-9 && pick.gap < 0.75) pick = r; });
      if (pick) break;
      if (p.softCorner) { p.softCorner = false; continue; } // קודם מוותרים על השטיח, ורק אז על שולחן
      if (nWanted > 0) { nWanted--; p.softCorner = askedRug; continue; }
      if (fixedEx.length) { fixedEx = []; nWanted = askedN; p.softCorner = askedRug; continue; } // מה שביקשת ולא נכנס נוסף אחר כך בכל מקרה
      break;
    }
    // חלל גדול מאוד (אייל 24.12): מתווסף שולחן נגרים כבד, ומ-80 מ״ר שניים, רק אם נשאר מטר שלם מכל צד. לא באים במקום שולחן אחר
    var heavyN = 0;
    if (pick && !basic && p.middle === 'auto' && pick.kind !== 'pro' && nWanted === askedN && room.L * room.W >= RULES.hugeRoom) (room.L * room.W >= RULES.hugeRoom2 ? [2, 1] : [1]).some(function (n) {
      var hv = []; for (var i = 0; i < n; i++) hv.push(heavyObj());
      var wh = solve(pick.kind || 'round', hv, 1.0, [pick.rug]) || solve(pick.kind || 'round', hv, 1.0); if (!wh || (pick.rug && !wh.rug)) return false;
      pick = wh; heavyN = n; return true;
    });
    var middle = pick && pick.kind === 'heavy' ? 'שולחנות נגרים כבדים' : pick && pick.kind === 'bench' ? 'שולחנות נגרים' : pick && pick.kind === 'square' ? 'שולחנות מרובעים' : 'שולחנות עגולים';
    // לגו מצטרף אחרי שכל השאר כבר בפנים, ורק אם נשארים מעברים של 60 ס״מ לפחות
    if (!basic && pick && pick.rug && nWanted === askedN && (!stage || stage.lego && p.corner !== 'shade') && !ex.some(function (c) { return CATALOG[c].type === 'legotable'; })) {
      var heavies = []; for (var hi = 0; hi < heavyN; hi++) heavies.push(heavyObj());
      var withLego = heavies.concat([lego]), wl = (heavyN && solve(pick.kind || 'round', withLego, 0.8, [pick.rug])) || solve(pick.kind || 'round', withLego, heavyN ? 0.8 : 0.6);
      if (wl && wl.rug) pick = wl; else notes.push('שולחן לגו לא נכנס בלי לצופף את המעברים. אפשר להוסיף אותו ברשימת המוצרים');
    }
    if (basic && pick && prefs.softCorner !== false && p.corner !== 'none') {
      var wantLego = p.corner !== 'shade' && !ex.some(function (c) { return CATALOG[c].type === 'legotable'; }), big = null;
      p.softCorner = true;
      var oppRugs = rugSpots(rugC.w, rugC.d).filter(function (q) { return q.wall === opp; }), more = wantLego ? [lego] : null, kd = pick.kind || 'round', nBase = nWanted, codeBase = p.roundCode; // קודם ליד קיר ההשראה (מהיר יותר בחדר גדול), ואז בכל קיר
      var corner = function () { // השטיח ושולחן הלגו הם פינה אחת; רק אם אי אפשר, הלגו רחוק יותר. חלל קטן: שטיח קטן
        var b = null;
        (isCorner(room) ? [0.6] : [0.6, 0]).some(function (d) { legoNear = d; b = (oppRugs.length && solve(kd, more, d ? 0.7 : 0.8, oppRugs)) || solve(kd, more, 0.6); return b; });
        if (!(b && b.rug)) { smallRug = true; legoNear = wantLego ? 0.6 : 0; b = solve(kd, more, 0.5); if (!b && wantLego && !isCorner(room)) { legoNear = 0; b = solve(kd, more, 0.5); } }
        smallRug = false; legoNear = 0; return b && b.rug ? b : null;
      };
      /* סדר העדיפויות של אייל (30.12: "לא שולחן לגו שביקשתי ראשון"): הלגו והשטיח קודמים לשולחן עגול שני. מספר שולחנות שביקשת במפורש לא יורד */
      var tries = [[nBase, codeBase]], free = kd === 'round' && p.midTables == null && p.roundTables == null, small = kd === 'round' && user110 === '3.1' && codeBase !== '3.3';
      if (small) tries.push([nBase, '3.3']);
      if (wantLego && free && nBase > 1) { tries.push([1, user110]); if (user110 === '3.1') tries.push([1, '3.3']); }
      tries.some(function (t) { nWanted = t[0]; p.roundCode = t[1]; big = corner(); return big; });
      if (!big && wantLego) { // בלי שטיח: שולחן הלגו לבדו
        p.softCorner = false; tries.some(function (t) { nWanted = t[0]; p.roundCode = t[1]; big = solve(kd, more, 0.5); return big; });
        if (!big && free && p.chairsPerRound > 4) { // חלל קטן: 4 כיסאות סביב השולחן העגול, כדי שהלגו ייכנס
          var ch0 = p.chairsPerRound; p.chairsPerRound = 4; nWanted = 1; p.roundCode = user110 === '3.1' ? '3.3' : user110; big = solve(kd, more, 0.45);
          if (big) notes.push('סביב השולחן העגול 4 כיסאות במקום 6, כדי ששולחן הלגו ייכנס'); else p.chairsPerRound = ch0;
        }
        if (!big && free) { // הלגו תמיד נשאר (אייל 30.12: "עכשיו כבר אין פינת לגו"): השולחן העגול יורד
          nWanted = 0; p.softCorner = true; big = corner();
          if (!big) { p.softCorner = false; [0.5, 0.4, 0.3].some(function (g) { big = solve(kd, more, g); return big; }); }
        }
        if (big) pick = big;
      }
      if (!big) { // גם הלגו לבדו לא נכנס
        nWanted = nBase; p.roundCode = codeBase; p.softCorner = true; smallRug = true; big = solve(kd, null, 0.5); smallRug = false;
        if (big && !big.rug) big = null;
        if (big && wantLego) notes.push('נכנסו שטיח ופופים, בלי שולחן לגו: לא נשאר לו מקום');
      }
      if (big && wantLego && free && nWanted < askedN && big.objs.some(function (o) { return o.pre === 'lg'; })) { notes.push((nWanted ? 'שולחן עגול שני לא נכנס' : 'שולחן עגול לא נכנס') + ': שולחן הלגו קודם לו, וביחד היו נשארים מעברים של פחות מ-50 ס״מ'); askedN = nWanted; }
      if (big) pick = big; else notes.push(wantLego ? 'שטיח ושולחן לגו לא נכנסו: אחרי חבילת הבסיס לא נשאר להם מקום עם מעברים של 50 ס״מ' : 'השטיח והפופים לא נכנסו: אחרי חבילת הבסיס לא נשאר להם מקום');
    }
    // מילוי החדר (אייל 30.12: "לדחוף כמה שיותר מהפריטים במרחב"): שולחן עגול שלישי, רק בחדר גדול ובמעברים של 90 ס״מ
    if (full && pick && pick.kind === 'round' && nWanted === 2 && askedN === 2 && p.midTables == null && p.roundTables == null && room.L * room.W >= RULES.thirdTable) {
      nWanted = askedN = 3;
      var had = pick.objs.some(function (o) { return o.pre === 'lg'; }), third = solve('round', had ? [lego] : null, 0.9, [pick.rug]);
      if (third) pick = third; else nWanted = askedN = 2;
    }
    if (pick) {
      pick.pl.forEach(function (c, k) {
        var o = pick.objs[k], id = o.pre === 'lg' ? 'lego' : o.pre + (o.user && pick.kind !== 'heavy' ? k - nWanted : k);
        o.make[c.m](c.x, c.y, id).forEach(function (it) { if (!o.user) it.auto = true; items.push(it); });
      });
      if (pick.rug) {
        var rg = pick.rug, rug = auto({ id: 'rug', code: 'C1', x: rg.x, y: rg.y, rot: rg.rot, group: 'rug' }), f = rg.w / rugC.w;
        if (f < 1) { rug.w = rg.w; rug.d = rg.d; }
        if (stage && stage.corner && p.corner !== 'lego' && ex.indexOf('SH1') < 0) {
          var sh = auto({ id: 'shade', code: 'SH1', x: rg.x, y: rg.y, rot: rg.rot, wall: rg.wall, group: 'rug' }); if (f < 1) { sh.w = rg.w; sh.d = rg.d; }
          notes.push('פינת צל: סוכך בד מעל השטיח והפופים');
        }
        [[-0.5, -0.3], [0.5, -0.3], [0, 0.35]].forEach(function (o, k) { auto({ id: 'pf' + k, code: 'C2', x: round2(rg.x + (rg.rot ? o[1] : o[0]) * f), y: round2(rg.y + (rg.rot ? o[0] : o[1]) * f), rot: 0, group: 'rug' }); });
      }
      /* אין מקום לשטיח נפרד: השטיח נפרס מתחת לשולחן הלגו, והפופים סביבו איפה שפנוי (אייל 30.12: "שטיח עם שולחן לגו") */
      var lg = !pick.rug && basic && prefs.softCorner !== false && items.filter(function (o) { return o.id === 'lego'; })[0];
      if (lg) {
        var side = lg.rot % 180 !== 0, cl = function (v, h, len) { return round2(Math.max(h + 0.03, Math.min(len - h - 0.03, v))); };
        auto({ id: 'rug', code: 'C1', x: cl(lg.x, side ? 0.7 : 1, room.L), y: cl(lg.y, side ? 1 : 0.7, room.W), rot: side ? 90 : 0, group: 'rug', under: true }); lg.under = true;
        var busy = items.filter(function (o) { return onFloor(o.code) && o.code !== 'C1'; }).map(function (o) { return inflate(bbox(footprint(o)), o === lg ? 0.03 : o.wall ? 0.45 : 0.1); }).concat(solid), np0 = 0;
        [[-0.35, -0.62], [0.35, 0.62], [0.9, 0], [-0.9, 0], [0.35, -0.62], [-0.35, 0.62], [0, 0.62], [0, -0.62]].forEach(function (o) {
          var x = round2(lg.x + (side ? o[1] : o[0])), y = round2(lg.y + (side ? o[0] : o[1])), h = CATALOG.C2.w / 2, q = { x0: x - h, x1: x + h, y0: y - h, y1: y + h };
          if (np0 >= 3 || q.x0 < 0.05 || q.y0 < 0.05 || q.x1 > room.L - 0.05 || q.y1 > room.W - 0.05 || hits(q, busy)) return;
          auto({ id: 'pf' + np0++, code: 'C2', x: x, y: y, rot: 0, group: 'rug' }); busy.push(inflate(q, 0.05));
        });
      }
      var seats = items.filter(function (o) { return /^r[tb]\d+c/.test(o.id); }).length;
      if (pick.kind === 'pro') notes.push('באמצע: ' + [nWanted && (nWanted === 1 ? 'שולחן נגרים מקצועי אחד מעץ בוק, לעבודה בעמידה' : nWanted + ' שולחנות נגרים מקצועיים מעץ בוק, לעבודה בעמידה'), nDesk && ((nDesk === 1 ? 'שולחן ארוך' : nDesk + ' שולחנות ארוכים') + ' לתכנון ולאלקטרוניקה עם ' + seats + ' כיסאות')].filter(Boolean).join(', ו').replace(/ו(?=\d)/, 'ו-'));
      else if (nWanted) notes.push('באמצע: ' + (nWanted === 1 && pick.kind === 'round' ? 'שולחן עגול אחד' : nWanted + ' ' + middle) + (basic && pick.kind === 'round' ? ' בקוטר ' + Math.round(CATALOG[p.roundCode].w * 100) + ' ס״מ' : '') + ' עם ' + items.filter(function (o) { return (pick.kind === 'heavy' ? /^st\d+c/ : /^r[tb]\d+c/).test(o.id); }).length + ' כיסאות');
      if (heavyN) notes.push('החלל גדול (' + Math.round(room.L * room.W) + ' מ״ר), ולכן ' + (heavyN === 2 ? 'נוספו 2 שולחנות נגרים כבדים' : 'נוסף שולחן נגרים כבד') + ' 200×100, עם 6 מקומות סביב כל אחד');
      if (items.some(function (o) { return o.id === 'lego'; })) notes.push(lg ? 'שולחן לגו על שטיח' + (np0 ? ', עם ' + (np0 === 1 ? 'פוף אחד' : np0 + ' פופים') : '') : 'שולחן לגו ליד השטיח והפופים');
      var tight = tightSpots(items)[0];
      if (tight && tight.gap < 0.75) notes.push('המעבר הצר ביותר בין השולחנות הוא ' + Math.round(tight.gap * 100) + ' ס״מ: צמצמנו מרווחים ולא הורדנו שולחנות. פחות מ-90 ס״מ לא מתאים לכיסא גלגלים');
    }
    if (nWanted < askedN) notes.push('נכנסו רק ' + nWanted + ' שולחנות ישיבה מתוך ' + askedN + ': גם עם מרווח של 10 ס״מ אין רצפה פנויה לעוד שולחן עם הכיסאות שלו');
    if (askedRug && !(pick && pick.rug) && !basic) notes.push('השטיח והפופים לא נכנסו, כדי לא לוותר על שולחנות');

    // מדפסות לפי השכבה (29.12): אחרי השולחנות, זו ליד זו, רק איפה שנשארת רצפה פנויה לעמוד לפניהן
    if (stage && stagePrinters(p)) {
      var np = stagePrinters(p), got = [];
      while (got.length < np) {
        var ps = null, pNear = function (w, t) { var g0 = got[0]; return g0 ? (w === g0.wall ? Math.abs(t - (w === 'S' || w === 'N' ? g0.x : g0.y)) : 20) : fromPower(w, t) + (w === opp ? 4 : 0); };
        [0.7, 0.5].some(function (f) { ps = wallSpot('P1', adjacent(cw).concat([opp]), pNear, f); return ps; });
        if (!ps) break; delete ps.sc; ps.id = 'printer' + got.length; got.push(auto(ps));
      }
      if (got.length) notes.push((got.length === 1 ? 'ארון למדפסת תלת-ממד' : got.length + ' ארונות למדפסות תלת-ממד') + ' (המדפסות עצמן נבחרות בשלב המחירים)');
      if (got.length < np) notes.push('מדפסות: יש מקום ל-' + got.length + ' מתוך ' + np + ' בלי לחסום מעבר');
    }

    /* מילוי החדר בגן: ריהוט קיר אחרי השולחנות, לפי התאמה לגן ואז לפי רווח. פריט נכנס רק אם נשארים לפניו 70 ס״מ פנויים,
       ורק אם אחריו נשארים 20% מהקירות נקיים (RULES.freeWallMin). הסדר הוא הצעה שלנו, אייל לא קבע פריטים */
    if (full) {
      var put = [], wallSum = WALLS.reduce(function (a, w) { return a + (isOpen(room, w) ? 0 : wallLen(room, w)); }, 0), usedWall = function () { return items.reduce(function (a, o) { var s = itemSize(o); return a + (o.wall && s.h >= 0.9 ? s.w : 0); }, 0) + (room.openings || []).reduce(function (a, o) { return a + o.width; }, 0); };
      var side = adjacent(cw), cornerNear = function (w, t) { return Math.min(t, wallLen(room, w) - t); };
      // לא חוסמים את הגישה לפריטי קיר אחרים (60 ס״מ לפניהם), ולא מתקרבים לשולחנות ולכיסאות שלהם מכל צד
      var fits = function (r) {
        return !items.some(function (o) {
          var ty = CATALOG[o.code].type; if (!onFloor(o.code) || ty === 'rug' || ty === 'pouf' || ty === 'shade') return false;
          var b = bbox(footprint(o)); if (!o.wall) return rectGap(r, b) < 0.6;
          return hits(r, [{ x0: b.x0 - (o.wall === 'E' ? 0.6 : 0), x1: b.x1 + (o.wall === 'W' ? 0.6 : 0), y0: b.y0 - (o.wall === 'N' ? 0.6 : 0), y1: b.y1 + (o.wall === 'S' ? 0.6 : 0) }]);
        });
      };
      GAN_FILL.forEach(function (f) {
        if (room.L * room.W < f.min || ex.indexOf(f.code) >= 0) return; // חדר קטן נשאר מאוורר
        if (1 - (usedWall() + CATALOG[f.code].w) / wallSum < RULES.freeWallMin) return;
        var fs = wallSpot(f.code, WALLS, function (w, t) { return (f.opp ? (w === opp ? 0 : 5) : w === opp ? 5 : 0) + (w === cw ? 9 : 0) + (f.power ? fromPower(w, t) * 0.5 : cornerNear(w, t)); }, 0.7, fits);
        if (!fs) return; delete fs.sc; fs.id = 'fill-' + f.code; auto(fs); put.push(f.code);
      });
      if (put.length) notes.push('נוספו לפי המקום: ' + GAN_FILL.filter(function (f) { return put.indexOf(f.code) >= 0; }).map(function (f) { return f.name; }).join(', '));
    }

    // 5. שילוט וקיר השראה
    ensureTitleSign(room, items).forEach(function (o) { o.auto = true; });
    // תולה פריט במקום הפנוי הקרוב ביותר ל-(t, z) הרצויים, לפי סדר הקירות
    function hang(code, walls, aim, opts) {
      var c0 = CATALOG[code], o = opts || {}, size = o.size || (p.sizes || {})[code] || 'M', k = c0.scales ? c0.scales[size] || 1 : 1, w = round2((o.w || c0.w) * k), h = round2(c0.h * k), best = null, m = o.margin != null ? o.margin : 0.08;
      walls.forEach(function (wl, wi) {
        if (best && !o.any || isOpen(room, wl)) return;
        var len = wallLen(room, wl), goal = aim(wl);
        var on = items.filter(function (i) { return i.wall === wl; }).map(function (i) { var s = itemSize(i), tt = wl === 'S' || wl === 'N' ? i.x : i.y, z = onFloor(i.code) ? 0 : i.z != null ? i.z : 1.2; return [tt - s.w / 2 - m, tt + s.w / 2 + m, z - m, z + s.h + m]; })
          .concat((room.openings || []).filter(function (i) { return i.wall === wl; }).map(function (i) { var z = i.sill || 0; return [i.offset - 0.05, i.offset + i.width + 0.05, z - 0.05, z + (i.height || 2.1) + 0.05]; }));
        // o.clear: פריט שהילדים מפעילים, ולכן צריך רצפה פנויה לפניו (שטיח ופופים לא מפריעים)
        if (o.clear) items.forEach(function (i) { var ty = CATALOG[i.code].type; if (!onFloor(i.code) || ty === 'rug' || ty === 'pouf' || ty === 'shade') return; var b = bbox(footprint(i)); if (nearWallDist(room, b, wl) < o.clear) on.push(wl === 'S' || wl === 'N' ? [b.x0, b.x1, 0, 9] : [b.y0, b.y1, 0, 9]); });
        if (o.clear && full) doors.forEach(function (b) { if (nearWallDist(room, b, wl) < o.clear) on.push(wl === 'S' || wl === 'N' ? [b.x0, b.x1, 0, 9] : [b.y0, b.y1, 0, 9]); }); // ילדים לא משחקים בתוך פתח הדלת
        for (var z = o.z0 != null ? o.z0 : 1.0; z <= Math.min(o.z1 || 9, H - 0.08) - h + 1e-9; z += 0.05) for (var t = w / 2 + 0.08; t <= len - w / 2 - 0.08 + 1e-9; t += 0.1) {
          if (on.some(function (r) { return t + w / 2 > r[0] && t - w / 2 < r[1] && z + h > r[2] && z < r[3]; })) continue;
          var sc = Math.abs(t - goal[0]) + 1.6 * Math.abs(z + h / 2 - goal[1]) + wi * 10; if (!best || sc < best.sc) best = { sc: sc, w: wl, t: t, z: z };
        }
      });
      if (!best) return null;
      var q = onWall(room, best.w, best.t, c0.d), it = { id: (o.id || 'm-' + code), code: code, x: round2(q.x), y: round2(q.y), rot: q.rot, wall: best.w, z: round2(best.z) };
      if (c0.scales) Object.assign(it, { size: size, w: w, h: h }); else if (o.w) it.w = o.w;
      return it;
    }
    var at = function (it) { return function (wl) { return wl === 'S' || wl === 'N' ? it.x : it.y; }; }, by = function (it, z) { var f = at(it); return function (wl) { return [f(wl), z]; }; };
    var find = function (id) { return items.filter(function (o) { return o.id === id; })[0]; };
    var seg = segs(opp, 1.2, 2.2, 0).sort(function (a, b) { return b[1] - b[0] - a[1] + a[0]; })[0], rugI = find('rug');
    var mid = function (wl) { var l = wallLen(room, wl); return wl !== opp ? l / 2 : rugI && rugI.wall !== cw ? at(rugI)(wl) : seg ? (seg[0] + seg[1]) / 2 : l / 2; };
    if (lib) { var z2 = ((p.sizes || {}).Z02 ? null : hang('Z02', [lib.wall], by(find('shelf'), CATALOG[lib.code].h + 0.2), { size: 'L', z0: CATALOG[lib.code].h + 0.05 }) ) || hang('Z02', [lib.wall], by(find('shelf'), CATALOG[lib.code].h + 0.2), { z0: CATALOG[lib.code].h + 0.05 }) || hang('Z02', [lib.wall], by(find('shelf'), 1.8), { z0: 1.2 }); if (z2) auto(z2); }
    var insp = 0, iWalls = [opp].concat(adjacent(cw).filter(function (w) { return !lib || w !== lib.wall; }), adjacent(cw).filter(function (w) { return lib && w === lib.wall; }));
    if (!basic) [1.8, 1.4, 1.0].some(function (w) { var iv = hang('I1', [opp], function (wl) { return [mid(wl), 1.45]; }, { w: w, z0: 0.95, z1: 2.0 }); if (iv) { iv.id = 'inventors'; auto(iv); } return !!iv; });
    // פריטי השראה: גלגלי שיניים בגובה הילדים, לוחות שרטוט וקיר רעיונות. נתלים רק במקום פנוי, אחרי 3 המשפטים הראשונים
    var decor = function (code, walls, z, o) { var d = hang(code, walls, function (wl) { return [mid(wl), z]; }, Object.assign({ id: 'insp-' + code }, o)); if (d) auto(d); return d; };
    var extraInsp = [], gearsIn = false;
    var placeGears = function () { if (gearsIn || basic && !full || stage && !stage.gears) return; gearsIn = true; if ([['M', 0.7], ['S', 0.7], ['S', 0.45]].some(function (s) { return decor('GW1', iWalls, 0.95, { size: s[0], clear: s[1], z0: 0.45, z1: 1.5 }); })) extraInsp.push('קיר גלגלי שיניים שהילדים מסובבים'); };
    (stage ? stage.quotes : QUOTES).forEach(function (code) {
      if (insp >= 3) placeGears();
      var qi = hang(code, iWalls, function (wl) { return [mid(wl), 1.9]; }, { z0: 1.15, id: 'quote-' + code, margin: 0.12 }); if (!qi) return;
      if (insp >= 3 && qi.wall !== opp) return; // מעבר ל-3 משפטים רק אם יש מקום בקיר ההשראה עצמו
      auto(qi); insp++;
    });
    placeGears();
    notes.push((isOpen(room, opp) ? 'השראה על הקירות: ' : 'קיר השראה ב' + WALL_NAMES[opp].split(' (')[0] + ', מול קיר הכוח: ') + (!insp ? 'אין קיר פנוי למשפטים' : (insp === 1 ? 'משפט אחד' : insp + ' משפטים') + ' באותיות עץ') + (find('inventors') ? ', תמונות של ממציאים' : '') + ((find('gallery') || {}).wall === opp ? ' וגלריית עבודות הילדים' : ''));
    if (p.zoneSigns !== false) {
      var few = !!basic; // בגן שלט רק לספרייה ולפינה הרכה: פחות עומס על הקירות (אייל 30.12)
      var zone = function (code, walls, aim, o) { return !(p.sizes || {})[code] && hang(code, walls, aim, Object.assign({ size: 'L' }, o)) || hang(code, walls, aim, o); }; // שלט גדול, שיהיה קריא מהכניסה. במקום צר: רגיל
      var z1 = few ? null : zone('Z01', [cw].concat(adjacent(cw)), function (wl) { return wl === cw ? [wallLen(room, wl) - 0.4, RULES.panelBottom + pw.ph + 0.25] : [wallLen(room, wl) / 2, 1.6]; }, { z0: 1.3 }); if (z1) auto(z1);
      var tb = few ? null : find('rt0') || find('rb0') || find('st0'); if (tb) { var z3 = zone('Z03', adjacent(cw).concat([opp]), by(tb, 1.75), { z0: 1.3 }); if (z3) auto(z3); }
      [['Z07', 'printer' + (items.some(function (o) { return o.id === 'printer2'; }) ? 1 : 0)], ['Z08', 'press']].forEach(function (s) { // מעל הציוד עצמו, ורק על אותו קיר
        var m = find(s[1]); if (!m) return; var top = CATALOG[m.code].h, z = zone(s[0], [m.wall], by(m, top + 0.25), { z0: top + 0.06 }); if (z) auto(z);
      });
      if (rugI) { var z5 = zone('Z05', [opp].concat(adjacent(cw)), by(rugI, 1.5), { z0: 1.0 }); if (z5) auto(z5); }
    }
    if ((!stage || stage.plans) && decor('BP1', iWalls, 1.6, { z0: 1.1, z1: 2.1 })) extraInsp.push('לוחות שרטוט של המצאות');
    if ((!basic || full) && (!stage || stage.ideas) && [1.6, 1.1, 0.8].some(function (w) { return decor('CL1', iWalls, 1.1, { w: w, z0: 0.7, z1: 1.7 }); })) extraInsp.push('קיר רעיונות עם קליפסים לשרטוטי הילדים');
    if (extraInsp.length) notes.push('נוספו לקירות: ' + extraInsp.join(', '));
    // 6. קישוטים ושלטים שביקשת, ועגלה
    ex.filter(function (c) { return CATALOG[c].wallMount && c !== 'T01'; }).forEach(function (code, k) {
      var c0 = CATALOG[code], zc = c0.zc != null ? c0.zc : (c0.z != null ? c0.z : 1.4) + c0.h / 2;
      var u = hang(code, iWalls.concat([cw]), function (wl) { return [wallLen(room, wl) / 2, zc]; }, { z0: Math.max(0.3, zc - 0.9), id: 'm' + k + '-' + code });
      if (u) items.push(u); else notes.push('לא נמצא מקום פנוי על הקירות ל' + c0.name);
    });
    if (p.cart && ex.indexOf('A1') < 0) {
      var ct = null; [0.5, 0.2, 0].some(function (f) { ct = wallSpot('A1', WALLS, function (w, t) { return fromPower(w, t) + (w === cw ? 4 : 0); }, f); return ct; });
      if (ct) { delete ct.sc; ct.id = 'cart'; items.push(ct); } else notes.push('לא נמצא מקום לעגלת הכלים');
    }
    items.forEach(function (o) { o.x = round2(o.x); o.y = round2(o.y); });
    return { centralWall: cw, items: items, notes: notes, gap: pick ? pick.gap : null, middle: pick ? pick.kind : null, seating: { wanted: askedN, placed: nWanted, missing: askedN > nWanted ? new Array(askedN - nWanted).fill(pick && pick.kind === 'pro' ? 'R1' : pick && pick.kind === 'square' ? '2.1' : p.roundCode) : [] } };
  }

  function autoLayout(room, prefs) {
    var zones = prefs && (prefs.seating === 'zones' || prefs.seating === 'young');
    var r0 = (zones && zoneLayout(room, prefs)) || autoLayout0(room, zones ? Object.assign({}, prefs, { seating: 'young', extras: (prefs.extras || []).slice() }) : prefs);
    applyAge(r0.items, (prefs && prefs.age) || 'young');
    return r0;
  }
  function autoLayout0(room, prefs) {
    var young = prefs && (prefs.seating === 'young' || prefs.young);
    if (!young || prefs._legoLast || prefs._noLego || prefs._one) return autoLayout1(room, prefs);
    var nT = function (r) { return r.items.filter(function (o) { return /^(rt|st)\d+$/.test(o.id); }).length; };
    var soft = function (r) { return (r.items.some(function (o) { return o.id === 'rug'; }) ? 1 : 0) + (r.items.some(function (o) { return o.code === 'LG1'; }) ? 2 : 0); }; // שולחן הלגו קודם לשטיח העגול
    var vs = [autoLayout1(room, Object.assign({}, prefs, { _one: true })), autoLayout1(room, Object.assign({}, prefs, { _legoLast: true })), autoLayout1(room, Object.assign({}, prefs, { _noLego: true }))];
    var best = vs.reduce(function (a, r) { return nT(r) > nT(a) || (nT(r) === nT(a) && soft(r) > soft(a)) ? r : a; });
    return best;
  }
  function autoLayout1(room, prefs) {
    prefs = Object.assign({ benchChairs: 4, chairCode: '4.1', roundCode: '3.1', roundTables: null, chairsPerRound: 6, softCorner: true, cart: false, panelFull: true, extras: [], seating: 'auto', benchRows: 2, benchesPerRow: 1, rowBenchCode: '1.1', chairsPerSide: 4 }, prefs || {});
    // אייל 24.12: ברירת מחדל לגנים ולכיתות א'-ב': שולחן נגרים לקיר הכלים עם 6 כיסאות, 2 שולחנות עגולים של 6,
    // פינת לגו נעימה (שולחן לגו בלי כיסאות, שטיח ופופים), גלריית מדפים ליצירות, פינת השראה של ממציאים ומשפט השראה. 18 ילדים בבת אחת
    if (prefs.seating === 'young') {
      prefs = Object.assign({}, prefs, { seating: 'round', young: true, softCorner: prefs.softCorner !== false });
      if (prefs.benchChairs == null || (prefs.benchChairs === 4 && !prefs.benchChairsSet)) prefs.benchChairs = 6; // 4 = ברירת המחדל הישנה, אלא אם נבחר במפורש
      if (prefs.roundTables == null) prefs.roundTables = 2;
      var rmv = prefs.removed || {};
      prefs.extras = (prefs.extras || []).slice();
      YOUNG_SET.forEach(function (c) { if (prefs.extras.indexOf(c) < 0 && !rmv[c]) prefs.extras.push(c); });
    }
    var items = [], notes = [];
    var cw = pickCentralWall(room);
    notes.push('קיר מרכזי: ' + WALL_NAMES[cw]);
    if (room.centralWall && cw !== room.centralWall) notes.push('ב' + WALL_NAMES[room.centralWall].split(' (')[0] + ' שנבחר אין מקום ללוח תלייה ולשולחן נגרים עם מלחציים, ולכן הקיר המרכזי הוא ' + WALL_NAMES[cw].split(' (')[0]);

    // 1. לוח תלייה + שולחן נגרים במרכז הקטע הפנוי הארוך בקיר המרכזי
    var cap = wallCaps(room, cw), seg = cap.panelSeg || cap.benchSeg || [0, wallLen(room, cw)];
    var span = cap.panelSpan, bseg = cap.benchSeg || seg, bspan = cap.benchSpan;
    var panelCode = span >= 2.6 ? '6.1' : span >= 2.4 ? '6.3' : span >= 2.2 ? '6.4' : null;
    // שולחן הנגרים: הגדול שנכנס עם מקום למלחציים; אם אין, הקטן שנכנס בלי (עם הערה), כדי שתמיד יהיה שולחן צמוד לקיר המרכזי
    var benchCode = ['1.1', '1.2', '1.3'].filter(function (c) { return bspan >= CATALOG[c].w + 2 * RULES.viseClear; })[0] || null, tightVise = false;
    if (!benchCode) { benchCode = ['1.1', '1.2', '1.3'].filter(function (c) { return bspan >= CATALOG[c].w; })[0] || null; tightVise = !!benchCode; }
    var mid = (seg[0] + seg[1]) / 2;
    // 1א. קיר כוח (אייל 23.12): קיר מרכזי ארוך ופנוי מקבל 2 שולחנות נגרים עם מלחציים, לוח בירץ׳ מעל כל אחד ואחסון באותו קיר
    var power = prefs.powerWall !== false && !prefs.young ? powerWall() : null; // בגנים וא'-ב' (אייל 24.12): שולחן נגרים אחד עם 6 כיסאות בקיר הכלים // תמיד, בכל סידור ישיבה (אייל 23.12: "בכל מקרה תמיד קיר אחד ... קיר כוח")
    function powerWall() {
      var a = bseg[0], b = bseg[1], v = RULES.viseClear, chD = (CATALOG[prefs.chairCode] || CATALOG['4.1']).d;
      var dzs = clearZones(room);
      var nx = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[cw];
      var band = function (t0, t1, dep) { var p0 = onWall(room, cw, t0, 0), p1 = onWall(room, cw, t1, 0); return { x0: Math.min(p0.x, p1.x, p0.x + nx[0] * dep, p1.x + nx[0] * dep), x1: Math.max(p0.x, p1.x, p0.x + nx[0] * dep, p1.x + nx[0] * dep), y0: Math.min(p0.y, p1.y, p0.y + nx[1] * dep, p1.y + nx[1] * dep), y1: Math.max(p0.y, p1.y, p0.y + nx[1] * dep, p1.y + nx[1] * dep) }; };
      var free = function (t0, t1, dep) { var r = band(t0, t1, dep); return !dzs.some(function (z) { return overlapArea(r, z) > 1e-6; }); };
      var panelFor = function (bw) { return bw >= 2.4 ? '6.1' : bw >= 2.2 ? '6.3' : '6.4'; };
      var tries = [];
      // רק קיר באמת ארוך: שני שולחנות של 2.2 מ׳ לפחות (קיר פנוי של 6 מ׳ ומעלה)
      ['1.1', '1.2'].forEach(function (bc) { ['5.3', '5.2', '5.1'].forEach(function (sc) { tries.push([bc, sc]); }); });
      ['1.1', '1.2'].forEach(function (bc) { tries.push([bc, null]); });
      for (var i = 0; i < tries.length; i++) {
        var bc = tries[i][0], sc = tries[i][1], bw = CATALOG[bc].w, sw = sc ? CATALOG[sc].w + 0.1 : 0, need = 2 * bw + 4 * v + sw;
        if (b - a < need - 1e-9) continue;
        // האחסון בקצה אחד, קבוצת השולחנות ממורכזת ביתר; מנסים את שני הקצוות
        for (var side = 0; side < 2; side++) {
          var g0 = side ? a : a + sw, g1 = side ? b - sw : b, gm = (g0 + g1) / 2, gl = 2 * bw + 4 * v;
          var t1 = gm - gl / 2 + v + bw / 2, t2 = gm + gl / 2 - v - bw / 2, ts = side ? b - sw / 2 + 0.05 : a + sw / 2 - 0.05;
          var dep = CATALOG[bc].d + 0.3 + chD / 2 + 0.02;
          if (!free(t1 - bw / 2 - v, t1 + bw / 2 + v, dep) || !free(t2 - bw / 2 - v, t2 + bw / 2 + v, dep)) continue;
          if (sc && !free(ts - CATALOG[sc].w / 2, ts + CATALOG[sc].w / 2, CATALOG[sc].d + 0.6)) continue;
          if (sc && !freeSegments(room, cw, CATALOG[sc].h).some(function (q) { return q[0] <= ts - CATALOG[sc].w / 2 + 0.01 && q[1] >= ts + CATALOG[sc].w / 2 - 0.01; })) continue; // לא מול חלון
          var out = [], pc = panelFor(bw), zsegs = freeSegmentsZ(room, cw, RULES.panelBottom, RULES.panelBottom + CATALOG[pc].h);
          var panelOk = function (t) { return zsegs.some(function (q) { return q[0] <= t - CATALOG[pc].w / 2 + 0.01 && q[1] >= t + CATALOG[pc].w / 2 - 0.01; }); };
          if (!panelOk(t1) || !panelOk(t2)) continue; // קיר כוח רק כשמעל כל שולחן יש לוח בירץ׳ (בלי חלון באמצע)
          [t1, t2].forEach(function (t, k) {
            var bp = onWall(room, cw, t, CATALOG[bc].d), bid = k ? 'bench2' : 'bench';
            out.push({ id: bid, code: bc, x: bp.x, y: bp.y, rot: bp.rot, wall: cw });
            if (zsegs.some(function (q) { return q[0] <= t - CATALOG[pc].w / 2 + 0.01 && q[1] >= t + CATALOG[pc].w / 2 - 0.01; })) {
              var pp = onWall(room, cw, t, CATALOG[pc].d); out.push({ id: k ? 'panelB' : 'panel', code: pc, x: pp.x, y: pp.y, rot: pp.rot, wall: cw, z: RULES.panelBottom });
            }
            var n = Math.min(prefs.benchChairs, Math.floor(bw / 0.4 + 1e-9));
            for (var c = 0; c < n; c++) {
              var tt = t - bw / 2 + bw * (c + 0.5) / n, cp = onWall(room, cw, tt, 0), off = CATALOG[bc].d + 0.3;
              out.push({ id: (k ? 'bd' : 'bc') + c, code: prefs.chairCode, x: cp.x + nx[0] * off, y: cp.y + nx[1] * off, rot: (cp.rot + 180) % 360, group: 'bench' });
            }
          });
          if (sc) { var sp = onWall(room, cw, ts, CATALOG[sc].d); out.push({ id: 'shelf', code: sc, x: sp.x, y: sp.y, rot: sp.rot, wall: cw }); }
          // מקיר לקיר (אייל 23.12): משלימים לוחות בירץ׳ בכל הרווחים לאורך הקיר, מעל האחסון לא
          if (true) { // בקיר כוח תמיד מקיר לקיר
            var pw = CATALOG[pc].w, zs0 = zsegs.filter(function (q) { return q[0] <= t1 - pw / 2 + 0.01 && q[1] >= t2 + pw / 2 - 0.01; })[0];
            if (zs0) {
              var lo = zs0[0] + 0.03, hi = zs0[1] - 0.03, kk = 0;
              if (sc) { if (side) hi = Math.min(hi, ts - CATALOG[sc].w / 2 - 0.05); else lo = Math.max(lo, ts + CATALOG[sc].w / 2 + 0.05); }
              [[lo, t1 - pw / 2 - 0.02], [t1 + pw / 2 + 0.02, t2 - pw / 2 - 0.02], [t2 + pw / 2 + 0.02, hi]].forEach(function (gp) {
                var gw = Math.floor((gp[1] - gp[0]) * 100) / 100; if (gw < 0.3) return;
                var std = ['6.1', '6.2', '6.3', '6.4'].filter(function (c) { return CATALOG[c].h === CATALOG[pc].h && Math.abs(CATALOG[c].w - gw) < 0.005; })[0];
                var q = onWall(room, cw, gp[0] + gw / 2, CATALOG[pc].d), it = { id: 'panelx' + (++kk), code: std || 'X6', x: q.x, y: q.y, rot: q.rot, wall: cw, z: RULES.panelBottom };
                if (!std) { it.w = gw; it.h = CATALOG[pc].h; }
                out.push(it);
              });
            }
          }
          return { items: out, mid: (t1 + t2) / 2, shelf: !!sc, bench: bc };
        }
      }
      return null;
    }
    if (power) {
      power.items.forEach(function (o) { items.push(o); }); mid = power.mid;
      notes.push('קיר כוח: 2 שולחנות נגרים עם מלחציים' + (power.items.some(function (o) { return o.id === 'panelB'; }) ? ', 2 לוחות בירץ׳' : '') + (power.shelf ? ' וספריית חומרים' : '') + ' ב' + WALL_NAMES[cw].split(' (')[0]);
    }
    if (!power) {
    if (panelCode) {
      var pp = onWall(room, cw, mid, CATALOG[panelCode].d);
      items.push({ id: 'panel', code: panelCode, x: pp.x, y: pp.y, rot: pp.rot, wall: cw, z: RULES.panelBottom });
      if (prefs.panelFull !== false) {
        // משלימים לוחות משני הצדדים עד סוף הקטע הפנוי בגובה הלוח (דלת/חלון/לוח מחיק עוצרים)
        var z0 = RULES.panelBottom, z1 = z0 + CATALOG[panelCode].h, pw = CATALOG[panelCode].w, gap = 0.02;
        var zs = freeSegmentsZ(room, cw, z0, z1).filter(function (q) { return q[0] <= mid - pw / 2 + 0.01 && q[1] >= mid + pw / 2 - 0.01; })[0];
        if (zs) {
          var k = 0;
          [[-1, mid - pw / 2 - gap, zs[0] + 0.03], [1, mid + pw / 2 + gap, zs[1] - 0.03]].forEach(function (side) {
            var dir = side[0], edge = side[1], limit = side[2];
            while (Math.abs(limit - edge) >= 0.3) {
              var wdt = Math.min(2.4, Math.abs(limit - edge));
              // רק לוחות באותו גובה כמו הלוח הראשי, כדי שהשורה תהיה רציפה
              var std = ['6.1', '6.2', '6.3', '6.4'].filter(function (c) { return CATALOG[c].h === CATALOG[panelCode].h && Math.abs(CATALOG[c].w - wdt) < 0.005; })[0];
              var code = std || 'X6', w2 = std ? CATALOG[std].w : Math.floor(wdt * 100) / 100;
              var c2 = edge + dir * w2 / 2, q = onWall(room, cw, c2, CATALOG[code].d);
              var it = { id: 'panel' + (++k), code: code, x: q.x, y: q.y, rot: q.rot, wall: cw, z: RULES.panelBottom };
              if (code === 'X6') { it.w = w2; it.h = CATALOG[panelCode].h; }
              items.push(it);
              edge += dir * (w2 + gap);
            }
          });
          if (k) notes.push('נוספו ' + k + ' לוחות תלייה להשלמת הקיר המרכזי');
        }
      }
    } else notes.push('אין בקיר המרכזי קטע פנוי של 2.2 מ׳ ללוח תלייה');
    if (benchCode) {
      // ממורכז מתחת ללוח, אבל בתוך הקטע הפנוי ברצפה (עם מקום למלחציים אם אפשר)
      var bm = tightVise ? 0 : RULES.viseClear, bw0 = CATALOG[benchCode].w;
      var lo = bseg[0] + bw0 / 2 + bm, hi = bseg[1] - bw0 / 2 - bm, want = Math.min(hi, Math.max(lo, mid));
      // השולחן, הכיסאות שמולו ואזור המלחציים לא נכנסים לאזור הכניסה של דלת (גם בקיר סמוך) או למכשול
      var dz = clearZones(room).concat((room.openings || []).map(function (o) { return obstacleRect(room, o); }).filter(Boolean));
      var nx0 = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[cw];
      var band = function (t0, t1, dep) { var a = onWall(room, cw, t0, 0), b = onWall(room, cw, t1, 0); return { x0: Math.min(a.x, b.x, a.x + nx0[0] * dep, b.x + nx0[0] * dep), x1: Math.max(a.x, b.x, a.x + nx0[0] * dep, b.x + nx0[0] * dep), y0: Math.min(a.y, b.y, a.y + nx0[1] * dep, b.y + nx0[1] * dep), y1: Math.max(a.y, b.y, a.y + nx0[1] * dep, b.y + nx0[1] * dep) }; };
      var bandOk = function (m) { // שולחן + מלחציים בעומק השולחן, כיסאות רק מול השולחן עצמו
        var r1 = band(m - bw0 / 2 - bm, m + bw0 / 2 + bm, CATALOG[benchCode].d), r2 = band(m - bw0 / 2, m + bw0 / 2, CATALOG[benchCode].d + 0.3 + (CATALOG[prefs.chairCode] || CATALOG['4.1']).d / 2 + 0.02);
        return !dz.some(function (z) { return overlapArea(r1, z) > 1e-6 || overlapArea(r2, z) > 1e-6; });
      };
      mid = want;
      if (!bandOk(want)) for (var dm = 0.05; dm <= hi - lo + 1e-9; dm += 0.05) { if (want - dm >= lo - 1e-9 && bandOk(want - dm)) { mid = want - dm; break; } if (want + dm <= hi + 1e-9 && bandOk(want + dm)) { mid = want + dm; break; } }
      if (tightVise) notes.push('אין בקיר המרכזי 40 ס״מ פנויים בכל צד של שולחן הנגרים למלחציים');
      var bp = onWall(room, cw, mid, CATALOG[benchCode].d);
      items.push({ id: 'bench', code: benchCode, x: bp.x, y: bp.y, rot: bp.rot, wall: cw });
      // כיסאות מול שולחן הנגרים
      var bw = CATALOG[benchCode].w, n = Math.min(prefs.benchChairs, Math.floor(bw / 0.4 + 1e-9));
      for (var i = 0; i < n; i++) {
        var t = mid - bw / 2 + bw * (i + 0.5) / n, off = CATALOG[benchCode].d + 0.3;
        var cp = onWall(room, cw, t, 0);
        var nx = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[cw];
        items.push({ id: 'bc' + i, code: prefs.chairCode, x: cp.x + nx[0] * off, y: cp.y + nx[1] * off, rot: (cp.rot + 180) % 360, group: 'bench' });
      }
    } else notes.push('הקיר המרכזי קצר מדי לשולחן נגרים עם מקום למלחציים');
    }

    // 2. ספריית חומרים: קיר צמוד לקיר המרכזי, קרוב לפינה, לא מול חלון/דלת
    var shelfPlaced = !!(power && power.shelf);
    if (!shelfPlaced) [0.65, 0].some(function (clr0) { return adjacent(cw).concat([opposite(cw)]).some(function (w) {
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
        var clr = clr0; // מרווח מהפינה (מקום לכיסאות/מעבר מול הספסל); בחדר צפוף מוותרים עליו
        var code = ['5.3', '5.2', '5.1'].filter(function (c) { return s[1] - s[0] - clr >= CATALOG[c].w; })[0];
        if (!code) return false;
        var len = wallLen(room, w), cw2 = CATALOG[code].w, t;
        if (nearEnd === 1) t = Math.min(s[1], len - clr) - cw2 / 2;
        else if (nearEnd === 0) t = Math.max(s[0], clr) + cw2 / 2;
        else t = (s[0] + s[1]) / 2;
        // לא לחסום דלת
        var p = onWall(room, w, t, CATALOG[code].d), cand = { id: 'shelf', code: code, x: p.x, y: p.y, rot: p.rot, wall: w };
        var fp = footprint(cand);
        var blocked = items.some(function (o) { return onFloor(o.code) && overlapArea(inflate(fp, o.id === 'bench' ? RULES.viseClear : 0.1), bbox(footprint(o))) > 0; }) ||
          clearZones(room).some(function (z) { return overlapArea(fp, z) > 0; }) ||
          (room.openings || []).some(function (o) { var r = obstacleRect(room, o); return r && overlapArea(fp, r) > 0; });
        if (blocked) return false;
        items.push(cand); shelfPlaced = true; return true;
      });
    }); });
    if (!shelfPlaced) { // מוצא אחרון: הקיר המרכזי, בצד שולחן הנגרים (מחוץ לאזור המלחציים)
      var bi = items.filter(function (i) { return i.id === 'bench'; })[0], len0 = wallLen(room, cw);
      var bz = bi ? (function () { var f = bbox(footprint(bi)); return cw === 'S' || cw === 'N' ? [f.x0 - RULES.viseClear, f.x1 + RULES.viseClear] : [f.y0 - RULES.viseClear, f.y1 + RULES.viseClear]; })() : null;
      freeSegments(room, cw, CATALOG['5.1'].h).some(function (s0) {
        var parts = bz ? [[s0[0], Math.min(s0[1], bz[0])], [Math.max(s0[0], bz[1]), s0[1]]] : [s0];
        return parts.some(function (s) {
          return ['5.3', '5.2', '5.1'].some(function (code) {
            var w0 = CATALOG[code].w; if (s[1] - s[0] < w0) return false;
            for (var t = s[0] + w0 / 2; t <= s[1] - w0 / 2 + 1e-9; t += 0.05) {
              var p = onWall(room, cw, t, CATALOG[code].d), cand = { id: 'shelf', code: code, x: p.x, y: p.y, rot: p.rot, wall: cw }, fp = footprint(cand);
              if (clearZones(room).concat((room.openings || []).map(function (o) { return obstacleRect(room, o); })).some(function (z) { return z && overlapArea(fp, z) > 0; })) continue;
              if (items.some(function (o) { return onFloor(o.code) && overlapArea(inflate(fp, 0.1), bbox(footprint(o))) > 0; })) continue;
              items.push(cand); shelfPlaced = true; notes.push('ספריית החומרים הוצבה בקיר המרכזי, ליד שולחן הנגרים (אין מקום בקירות האחרים)'); return true;
            }
            return false;
          });
        });
      });
    }
    if (!shelfPlaced) notes.push('לא נמצא קיר פנוי לספריית החומרים (כוורת 1.6 מ׳ לפחות)');

    // 2ב. פריטי קיר נוספים שהמשתמש הוסיף (ארונות, מדפסת, כוורות, עגלה): צמודים לקיר, קרוב לפינות, לא מול דלת/חלון
    var doorBlocks = clearZones(room)
      .concat((room.openings || []).map(function (o) { return obstacleRect(room, o); }).filter(Boolean));
    var benchIt = items.filter(function (i) { return i.id === 'bench'; })[0];
    function viseZones() {
      return items.filter(function (o) { return o.id === 'bench' || o.id === 'bench2'; }).reduce(function (acc, bi) { return acc.concat(viseZone1(bi)); }, []);
    }
    function viseZone1(benchIt) {
      var bb = bbox(footprint(benchIt)), v = RULES.viseClear;
      return benchIt.rot % 180 === 0 ? [{ x0: bb.x0 - v, y0: bb.y0, x1: bb.x0, y1: bb.y1 }, { x0: bb.x1, y0: bb.y0, x1: bb.x1 + v, y1: bb.y1 }]
        : [{ x0: bb.x0, y0: bb.y0 - v, x1: bb.x1, y1: bb.y0 }, { x0: bb.x0, y0: bb.y1, x1: bb.x1, y1: bb.y1 + v }];
    }
    function placeOnWall(code, id) {
      var c = CATALOG[code], walls = adjacent(cw).concat([opposite(cw), cw]), best = null;
      walls.forEach(function (w, wi) {
        var len = wallLen(room, w);
        freeSegments(room, w, c.h).forEach(function (sg) {
          for (var t = sg[0] + c.w / 2; t <= sg[1] - c.w / 2 + 1e-9; t += 0.05) {
            var p = onWall(room, w, t, c.d), cand = { id: id, code: code, x: round2(p.x), y: round2(p.y), rot: p.rot, wall: w };
            var fp = footprint(cand), nx = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] }[w];
            // אזור עבודה מול הפריט (0.7 מ׳) חייב להיות פנוי
            var front = { x0: fp.x0 + Math.min(0, nx[0]) * 0.7 + (nx[0] > 0 ? fp.x1 - fp.x0 : 0), y0: fp.y0 + Math.min(0, nx[1]) * 0.7 + (nx[1] > 0 ? fp.y1 - fp.y0 : 0), x1: 0, y1: 0 };
            front = nx[0] ? { x0: nx[0] > 0 ? fp.x1 : fp.x0 - 0.7, x1: nx[0] > 0 ? fp.x1 + 0.7 : fp.x0, y0: fp.y0, y1: fp.y1 } : { y0: nx[1] > 0 ? fp.y1 : fp.y0 - 0.7, y1: nx[1] > 0 ? fp.y1 + 0.7 : fp.y0, x0: fp.x0, x1: fp.x1 };
            var bad = items.some(function (o) { return o.code !== 'C1' && onFloor(o.code) && (overlapArea(inflate(bbox(footprint(o)), 0.02), fp) > 0 || overlapArea(bbox(footprint(o)), front) > 0.01); }) ||
              doorBlocks.some(function (b) { return overlapArea(b, fp) > 0 || overlapArea(b, front) > 0.05; }) ||
              viseZones().some(function (v) { return overlapArea(v, fp) > 0; }) ||
              // לא מסתירים לוח תלייה
              items.some(function (o) {
                if (CATALOG[o.code].type !== 'panel' || o.wall !== w) return false;
                var sz = itemSize(o), ot = w === 'S' || w === 'N' ? o.x : o.y;
                return c.h > (o.z != null ? o.z : RULES.panelBottom) && Math.min(t + c.w / 2, ot + sz.w / 2) - Math.max(t - c.w / 2, ot - sz.w / 2) > 0;
              });
            if (bad) continue;
            var corner = Math.min(t - c.w / 2, len - t - c.w / 2); // צמוד לפינה או לפריט אחר עדיף
            var neighbor = items.some(function (o) { return o.wall === w && onFloor(o.code) && rectGap(bbox(footprint(o)), fp) < 0.06; });
            var score = wi * 10 + (neighbor ? 0 : Math.min(corner, 3));
            if (!best || score < best.score) best = { score: score, it: cand };
          }
        });
      });
      if (best) { items.push(best.it); return true; }
      notes.push('לא נמצא מקום על הקירות ל' + c.name); return false;
    }
    var extras = (prefs.extras || []).slice(), tableExtras = [];
    // גבוהים קודם (פחות מקומות מתאימים), אחר כך נמוכים
    extras.filter(function (c) { return CATALOG[c] && isTable(c) && CATALOG[c].type !== 'round' && !(prefs.young && c === 'LG1'); }).forEach(function (c) { tableExtras.push(c); });
    extras.filter(function (c) { return isWallItem(c); })
      .sort(function (a, b) { return CATALOG[b].h - CATALOG[a].h; })
      .forEach(function (c, i) { placeOnWall(c, 'x' + i + '-' + c.replace('.', '')); });

    // 3. שולחנות ישיבה (עגולים + מרובעים שנוספו) בשטח הפתוח
    var area = room.L * room.W;
    var autoSeat = prefs.seating === 'auto' || prefs.seating === 'power', rowsMode = (power && autoSeat) || prefs.seating === 'benchRows';
    var nTables = power && autoSeat ? (prefs.roundTables != null ? prefs.roundTables : 2) : prefs.seating === 'benchRows' ? (prefs.roundTables || 0) : prefs.roundTables != null ? prefs.roundTables : area < 25 ? 1 : area < 50 ? 2 : 3;
    var tables = [];
    // שולחנות שהמשתמש הוסיף במפורש קודם; אם אין מקום, יורד שולחן עגול מהתקן
    tableExtras.forEach(function (c) { tables.push(c); });
    for (var ti0 = 0; ti0 < nTables; ti0++) tables.push(prefs.roundCode);
    function groupR(code) { var c = CATALOG[code]; if (c.table) return Math.hypot(c.w / 2, c.d / 2 + RULES.chairDepth); return (c.type === 'round' ? c.w / 2 : c.w / 2 * 1.15) + RULES.chairDepth; }
    // אזור אסור: שולחן הנגרים + כיסאות + מעבר
    var benchBand = 0.6 + 0.3 + 0.35 / 2 + RULES.aisle;
    var zone = { x0: 0, y0: 0, x1: room.L, y1: room.W };
    if (cw === 'N') zone.y1 -= benchBand; else if (cw === 'S') zone.y0 += benchBand; else if (cw === 'W') zone.x0 += benchBand; else zone.x1 -= benchBand;
    var fixedBlocks = doorBlocks;
    var blockers = items.filter(function (o) { return onFloor(o.code); }).map(footprint).map(bbox).concat(fixedBlocks);
    // שולחנות עגולים: במקום רצועה לכל רוחב הקיר המרכזי, חוסמים רק את אזור שולחן הנגרים בפועל (שולחן + כיסאות + מעבר),
    // כך שהשטח שליד השולחן לא מתבזבז (אייל 23.12: "שולחנות במרכז", חדר 6.8×4.9)
    if (!rowsMode && benchIt) {
      zone = { x0: 0, y0: 0, x1: room.L, y1: room.W };
      var bArea = items.filter(function (o) { return o === benchIt || o.id === 'bench2' || o.group === 'bench'; }).map(function (o) { return bbox(footprint(o)); })
        .reduce(function (a, q) { return { x0: Math.min(a.x0, q.x0), y0: Math.min(a.y0, q.y0), x1: Math.max(a.x1, q.x1), y1: Math.max(a.y1, q.y1) }; });
      bArea = inflate(bArea, RULES.aisle - 0.3);
      blockers.push({ x0: bArea.x0 - RULES.viseClear, y0: bArea.y0, x1: bArea.x1 + RULES.viseClear, y1: bArea.y1 });
    }
    // מול פריטי קיר משאירים 0.7 מ׳ פנויים
    items.forEach(function (o) { if (o.wall && onFloor(o.code)) blockers.push(inflate(bbox(footprint(o)), 0.2)); });
    // פינה רכה: שטיח + פופים בפינה הרחוקה מהקיר המרכזי, לא מול דלת. עם שולחנות עגולים נשמרת לפניהם; עם שורות שולחנות נגרים, אחריהן
    function placeSoftCorner() {
    if (prefs.softCorner) {
      var rugC = CATALOG.C1, done = false;
      var far = function (p) { return cw === 'N' ? p[1] === 0 : cw === 'S' ? p[1] === room.W : cw === 'W' ? p[0] === room.L : p[0] === 0; };
      var all4 = [[0, 0], [room.L, 0], [0, room.W], [room.L, room.W]];
      // קודם הפינות הרחוקות מהקיר המרכזי; אם תפוסות (ספרייה, עגלה), גם הפינות האחרות
      var corners = all4.filter(far).concat(all4.filter(function (p) { return !far(p); }));
      var cand = [];
      corners.forEach(function (p) { [0, 90].forEach(function (rot) {
        var sw = rot ? rugC.d : rugC.w, sd = rot ? rugC.w : rugC.d, m = 0.1;
        cand.push([p[0] === 0 ? m + sw / 2 : room.L - m - sw / 2, p[1] === 0 ? m + sd / 2 : room.W - m - sd / 2, rot]);
      }); });
      // גנים: אם אין פינה פנויה, השטיח צמוד לקיר במקום פנוי כלשהו (פינת הלגו צריכה שטיח ופופים)
      if (prefs.young) [0, 90].forEach(function (rot) {
        var sw = rot ? rugC.d : rugC.w, sd = rot ? rugC.w : rugC.d, m = 0.1;
        for (var t = 0.1 + sw / 2; t <= room.L - 0.1 - sw / 2 + 1e-9; t += 0.1) { cand.push([t, m + sd / 2, rot]); cand.push([t, room.W - m - sd / 2, rot]); }
        for (var u = 0.1 + sd / 2; u <= room.W - 0.1 - sd / 2 + 1e-9; u += 0.1) { cand.push([m + sw / 2, u, rot]); cand.push([room.L - m - sw / 2, u, rot]); }
      });
      cand.some(function (cd) {
        [cd[2]].some(function (rot) {
          var x = cd[0], y = cd[1];
          var r = { id: 'rug', code: 'C1', x: round2(x), y: round2(y), rot: rot };
          var fp = footprint(r), all = items.map(footprint);
          if (all.some(function (f) { return fpGap(f, fp) < 0.6; })) return false;
          if (fixedBlocks.some(function (b) { return overlapArea(inflate(fp, 0.3), b) > 0; })) return false;
          items.push(r);
          [[-0.5, -0.3], [0.5, -0.3], [0, 0.35]].forEach(function (o, i) {
            items.push({ id: 'pf' + i, code: 'C2', x: round2(x + (rot ? o[1] : o[0])), y: round2(y + (rot ? o[0] : o[1])), rot: 0, group: 'rug' });
          });
          blockers.push(bbox(fp)); // השולחנות לא ייכנסו לפינה הרכה
          done = true; return true;
        });
        return done;
      });
      if (!done) notes.push('אין מקום לפינה רכה בלי לחסום מעבר');
    }
    }
    // פינת לגו (גנים וא'-ב'): שולחן הלגו צמוד לשטיח, בלי כיסאות, הפופים הם המושבים
    function placeLego() {
    if (prefs.young && (prefs.extras || []).indexOf('LG1') >= 0) {
      var rugI = items.filter(function (o) { return o.id === 'rug'; })[0], lg = CATALOG.LG1, okL = false;
      var cx = room.L / 2, cy = room.W / 2, base = rugI ? [rugI.x, rugI.y] : [cx, cy];
      var cands = [];
      for (var ddx = -2.6; ddx <= 2.6 + 1e-9; ddx += 0.1) for (var ddy = -2.6; ddy <= 2.6 + 1e-9; ddy += 0.1) [0, 90].forEach(function (rot) { cands.push({ x: round2(base[0] + ddx), y: round2(base[1] + ddy), rot: rot }); });
      cands.sort(function (a, b) { return Math.hypot(a.x - base[0], a.y - base[1]) - Math.hypot(b.x - base[0], b.y - base[1]); });
      cands.some(function (c) {
        var it = { id: 'lego', code: 'LG1', x: c.x, y: c.y, rot: c.rot, group: 'rug' }, fp = footprint(it), b = bbox(fp);
        if (b.x0 < 0.25 || b.y0 < 0.25 || b.x1 > room.L - 0.25 || b.y1 > room.W - 0.25) return false;
        if (items.some(function (o) { return o.id !== 'rug' && o.group !== 'rug' && fpGap(footprint(o), fp) < 0.7; })) return false;
        if (items.some(function (o) { return (o.id === 'rug' || o.group === 'rug') && fpGap(footprint(o), fp) < 0.05; })) return false;
        if (fixedBlocks.some(function (bb) { return overlapArea(inflate(fp, 0.3), bb) > 0; })) return false;
        items.push(it); blockers.push(inflate(b, 0.5)); okL = true;
        if (!rugI) { // אין מקום לשטיח העגול: הפופים סביב שולחן הלגו (על השטיח הטורקיז שמתחתיו)
          var lw = c.rot ? lg.d : lg.w, ld = c.rot ? lg.w : lg.d, k = 0;
          [[-lw / 4, -(ld / 2 + 0.35)], [lw / 4, -(ld / 2 + 0.35)], [-lw / 4, ld / 2 + 0.35], [lw / 4, ld / 2 + 0.35], [-(lw / 2 + 0.35), 0], [lw / 2 + 0.35, 0]].forEach(function (o) {
            if (k >= 3) return;
            var pf = { id: 'pf' + k, code: 'C2', x: round2(c.x + o[0]), y: round2(c.y + o[1]), rot: 0, group: 'rug' }, pfp = footprint(pf), pb = bbox(pfp);
            if (pb.x0 < 0.1 || pb.y0 < 0.1 || pb.x1 > room.L - 0.1 || pb.y1 > room.W - 0.1) return;
            if (items.some(function (q) { return q !== it && q.group !== 'rug' && fpGap(footprint(q), pfp) < 0.45; })) return;
            if (items.some(function (q) { return q.group === 'rug' && q !== it && fpGap(footprint(q), pfp) < 0.05; })) return;
            if (fixedBlocks.some(function (bb) { return overlapArea(pfp, bb) > 0; })) return;
            items.push(pf); k++;
          });
        }
        return true;
      });
      if (!okL) notes.push('שולחן הלגו לא נכנס ליד הפינה הרכה');
    }
    }
    // אייל 24.12: פינה רכה (שטיח ופופים) היא חלק מהמראה החם, ולכן בקיר כוח היא נכנסת לפני שורות השולחנות
    if ((!rowsMode || power) && !prefs.young) placeSoftCorner();
    if (prefs.young && !prefs._noLego && !prefs._legoLast) placeSoftCorner(); // פינת הלגו קודם, כדי שלא תישאר בלי מקום; אם השולחנות לא נכנסים מוותרים עליה (למטה) // בגנים: קודם עמדות העבודה (שולחנות), אחר כך פינת הלגו
    // 3א. סידור "שורות שולחנות נגרים": שורות מקבילות לקיר המרכזי, בכל שולחן כיסאות משני הצדדים הארוכים
    if (rowsMode) {
      // בקיר כוח: שורה אחת של שולחנות נגרים מקבילה לקיר, עם כיסאות משני הצדדים (עד 2 שולחנות בשורה)
      var rowsRes = benchRowsLayout(room, power ? Object.assign({}, prefs, { benchRows: prefs.powerRows || 1, benchesPerRow: prefs.powerPerRow || 2 }) : prefs, zone, blockers, cw);
      rowsRes.items.forEach(function (o) { items.push(o); });
      rowsRes.notes.forEach(function (n) { notes.push(n); });
      rowsRes.blocks.forEach(function (b) { blockers.push(b); });
    }
    if (rowsMode && !power) placeSoftCorner();
    var candCache = {};
    function candsFor(r) {
      if (candCache[r]) return candCache[r];
      var out = [];
      for (var x = zone.x0 + r + RULES.wallGapChairs; x <= zone.x1 - r - RULES.wallGapChairs + 1e-9; x += 0.1)
        for (var y = zone.y0 + r + RULES.wallGapChairs; y <= zone.y1 - r - RULES.wallGapChairs + 1e-9; y += 0.1) {
          var g = { circle: true, x: round2(x), y: round2(y), r: r };
          if (!blockers.some(function (b) { return fpGap(g, b) < 0.3; })) out.push([round2(x), round2(y)]);
        }
      return (candCache[r] = out);
    }
    var cx = (zone.x0 + zone.x1) / 2, cy = (zone.y0 + zone.y1) / 2;
    // תיבת הקבוצה בפועל (שולחן + כל הכיסאות), כדי שהמעבר בין קבוצות יעמוד בבדיקת החוקים
    // אותן נקודות נבדקות שוב ושוב לכל נקודת פתיחה, ולכן התיבה מחושבת פעם אחת לכל סוג שולחן ונקודה
    var boxCache = {};
    function groupBox(code, c) {
      var m = boxCache[code] || (boxCache[code] = new Map()), b = m.get(c);
      if (!b) m.set(c, b = groupBox1(code, c));
      return b;
    }
    function groupBox1(code, c) {
      return tableGroup(code, c[0], c[1], prefs, 'g').map(function (o) { return bbox(footprint(o)); }).reduce(function (a, b) { return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }; });
    }
    function greedy(first) {
      var pl = [{ c: first, r: groupR(tables[0]), b: groupBox(tables[0], first) }];
      for (var k2 = 1; k2 < tables.length; k2++) {
        var r = groupR(tables[k2]), best = null, code2 = tables[k2];
        candsFor(r).forEach(function (c) {
          var near = Infinity, i, p, h;
          for (i = 0; i < pl.length; i++) {
            p = pl[i]; h = Math.hypot(p.c[0] - c[0], p.c[1] - c[1]);
            if (h < p.r + r + RULES.tableGap - 0.4) return;
            if (h < near) near = h;
          }
          if (best && -near <= best.s) return; // לא טוב מהמועמד הקיים, אין צורך לבדוק מעברים
          var gb = groupBox(code2, c);
          for (i = 0; i < pl.length; i++) if (rectGap(pl[i].b, gb) < RULES.tableGap) return;
          best = { s: -near, c: c };
        });
        if (!best) break;
        pl.push({ c: best.c, r: r, b: groupBox(code2, best.c) });
      }
      return pl;
    }
    var placed = [];
    if (tables.length && candsFor(groupR(tables[0])).length) {
      var bestSet = null;
      candsFor(groupR(tables[0])).filter(function (c, i) { return i % 2 === 0; }).forEach(function (c) {
        var pl = greedy(c);
        var mx = pl.reduce(function (a, p) { return a + p.c[0]; }, 0) / pl.length, my = pl.reduce(function (a, p) { return a + p.c[1]; }, 0) / pl.length;
        var score = pl.length * 100 - Math.hypot(mx - cx, my - cy);
        if (!bestSet || score > bestSet.score) bestSet = { score: score, pl: pl };
      });
      placed = bestSet.pl.map(function (p) { return p.c; });
    }
    var optionalRounds = power && autoSeat && prefs.roundTables == null && !(prefs.extras || []).some(function (c) { return CATALOG[c] && CATALOG[c].table; }); // בקיר כוח השולחנות העגולים הם "אולי": אם אין מקום לא מתריעים
    if (placed.length < tables.length && !optionalRounds) notes.push('נכנסו רק ' + placed.length + ' שולחנות ישיבה מתוך ' + tables.length + ' עם מעברים של ' + RULES.tableGap + ' מ׳. לא נכנסו: ' + tables.slice(placed.length).map(function (c) { return CATALOG[c].name; }).join(', '));
    placed.forEach(function (c, ti) {
      var code = tables[ti], tc = CATALOG[code], gid = (tc.type === 'round' ? 'rt' : 'st') + ti;
      tableGroup(code, c[0], c[1], prefs, gid).forEach(function (o) { items.push(o); });
    });
    if (prefs.young && !prefs._noLego && prefs._legoLast) placeSoftCorner();
    if (prefs.young && !prefs._noLego) placeLego();
    if (prefs._noLego && (prefs.extras || []).indexOf('LG1') >= 0) notes.push('החדר קטן מדי לכל עמדות הישיבה ופינת הלגו, ולכן ויתרנו על פינת הלגו (שולחן, שטיח ופופים)');

    // 2ב'. שלט אזור מעץ בחריטת לייזר לכל אזור שיש בחדר (אייל 23.12: "לכל מרחב כותרת מעץ")
    if (prefs.zoneSigns !== false) {
      var zoneOf = { Z01: items.some(function (o) { return o.id === 'bench'; }), Z02: items.some(function (o) { return o.id === 'shelf'; }),
        Z03: items.some(function (o) { return /^(rt|st|rb)\d+$/.test(o.id); }), Z05: items.some(function (o) { return o.id === 'rug'; }) };
      Object.keys(zoneOf).forEach(function (z) { if (zoneOf[z] && CATALOG[z] && extras.indexOf(z) < 0) extras.push(z); });
    }
    // 2ג. פריטים שנתלים על הקיר (רצועות מגנטיות, שלט): בגובה שלהם, לא על פתח, לוח תלייה או מאחורי פריט גבוה
    extras.filter(function (c) { return CATALOG[c] && CATALOG[c].wallMount; }).forEach(function (code, i) {
      var c0 = CATALOG[code], size = (prefs.sizes || {})[code] || 'M', sc = c0.scales ? c0.scales[size] || 1 : 1;
      var c = { w: round2(c0.w * sc), h: round2(c0.h * sc), d: c0.d, type: c0.type, name: c0.name }, best = null;
      var z0 = c0.zc != null ? round2(c0.zc - c.h / 2) : c0.z, z1;
      var mainPanel = items.filter(function (o) { return o.id === 'panel'; })[0];
      if (code === 'T01' && mainPanel) { // כותרת: ממורכזת מעל לוח התלייה הראשי, 12 ס״מ מעליו
        var ps = itemSize(mainPanel), pz = mainPanel.z != null ? mainPanel.z : RULES.panelBottom;
        var p2b = items.filter(function (o) { return o.id === 'panelB'; })[0], alongP = function (o) { return mainPanel.wall === 'S' || mainPanel.wall === 'N' ? o.x : o.y; };
        var tp = onWall(room, mainPanel.wall, p2b ? (alongP(mainPanel) + alongP(p2b)) / 2 : alongP(mainPanel), c.d);
        items.push({ id: 'm' + i + '-' + code, code: code, x: round2(tp.x), y: round2(tp.y), rot: tp.rot, wall: mainPanel.wall, z: round2(pz + ps.h + 0.12), w: c.w, h: c.h, size: size });
        return;
      }
      if (code === 'Z05' && !items.some(function (o) { return o.id === 'rug'; })) { notes.push('שלט "פינת שיח" לא נתלה כי אין פינה רכה בחדר'); return; }
      // שלטי אזור ליד האזור שלהם: Z01 שולחן נגרים, Z02 מעל הכוורת, Z03 שולחנות, Z05 פינה רכה
      var tgtId = { Z01: 'bench', Z02: 'shelf', Z03: 'rt0', Z05: 'rug' }[code], tgt = tgtId && items.filter(function (o) { return o.id === tgtId || (tgtId === 'rt0' && /^(rt|st|rb)\d+$/.test(o.id)); })[0];
      if (code === 'Z02' && tgt) z0 = Math.max(z0, round2(itemSize(tgt).h + 0.1));
      z1 = z0 + c.h;
      var entrance = ((room.openings || []).filter(function (o) { return o.type === 'door'; })[0] || {}).wall;
      var wallOrder = c0.prefer === 'central' ? [cw].concat(adjacent(cw), [opposite(cw)]) : c0.prefer === 'entrance' && entrance ? [entrance].concat(WALLS.filter(function (w) { return w !== entrance; })) : adjacent(cw).concat([opposite(cw), cw]);
      function search(z0, z1) { wallOrder.forEach(function (w, wi) {
        var len = wallLen(room, w);
        freeSegmentsZ(room, w, z0, z1).forEach(function (sg) {
          for (var t = sg[0] + c.w / 2 + 0.1; t <= sg[1] - c.w / 2 - 0.1 + 1e-9; t += 0.05) {
            var hit = items.some(function (o) {
              if (o.wall !== w) return false;
              var sz = itemSize(o), ot = w === 'S' || w === 'N' ? o.x : o.y, oz0 = CATALOG[o.code].type === 'panel' || CATALOG[o.code].wallMount ? (o.z != null ? o.z : CATALOG[o.code].z || RULES.panelBottom) : 0;
              return Math.min(t + c.w / 2, ot + sz.w / 2) - Math.max(t - c.w / 2, ot - sz.w / 2) > -0.05 && Math.min(z1, oz0 + sz.h) - Math.max(z0, oz0) > 0;
            });
            if (hit) continue;
            // לכל היותר 2 שלטי אזור על קיר אחד (R10)
            if (c0.group === 'Z' && items.filter(function (o) { return o.wall === w && CATALOG[o.code] && CATALOG[o.code].group === 'Z'; }).length >= 2) continue;
            var p0 = onWall(room, w, t, c.d), rug = items.filter(function (o) { return o.id === 'rug'; })[0];
            // שלט "פינת קריאה" מעל הפינה הרכה; השאר באמצע קיר פנוי
            var score = tgt ? Math.hypot(p0.x - tgt.x, p0.y - tgt.y) + (w === cw && code !== 'Z06' && !(power && code === 'Z01') ? 5 : 0) : c.type === 'sign' && rug ? Math.hypot(p0.x - rug.x, p0.y - rug.y) : wi * 10 + Math.abs(t - len / 2) * 0.1;
            if (!best || score < best.score) { var p = onWall(room, w, t, c.d); best = { score: score, it: { id: 'm' + i + '-' + code, code: code, x: round2(p.x), y: round2(p.y), rot: p.rot, wall: w, z: z0 } }; if (c0.scales) Object.assign(best.it, { w: c.w, h: c.h, size: size }); }
          }
        });
      }); }
      var zHigh = round2(Math.min((room.H || 2.8) - 0.12 - c.h, 2.42)), wo0 = wallOrder;
      if (power && code === 'Z01' && zHigh > z1) { wallOrder = [cw]; search(zHigh, zHigh + c.h); wallOrder = wo0; if (best) best.it.z = zHigh; } // שלט "אזור עבודה" בקיר הכוח, מעל הכותרת בצד
      if (!best) search(z0, z1);
      // שלט אזור שאין לו מקום בגובה הרגיל (קירות מלאים בחלונות ולוחות): רצועה עליונה, מעל החלונות ומתחת לתקרה
      if (!best && c0.group === 'Z' && zHigh > z1) { z0 = zHigh; z1 = zHigh + c.h; wallOrder = wo0.filter(function (w) { return w !== cw; }); search(z0, z1); wallOrder = wo0; }
      if (best) items.push(best.it); else notes.push('לא נמצא מקום פנוי על הקירות ל' + c.name);
    });

    // 5. עגלת כלים (רק לפי בקשה): ליד קצה שולחן הנגרים
    if (prefs.cart && (prefs.extras || []).indexOf('A1') < 0) {
      var bench = items.filter(function (i) { return i.id === 'bench'; })[0];
      if (bench) {
        var along = cw === 'S' || cw === 'N', cc = CATALOG.A1, half = CATALOG[bench.code].w / 2 + RULES.viseClear + cc.w / 2;
        var cp2 = along ? { x: bench.x + half, y: bench.y } : { x: bench.x, y: bench.y + half };
        var wpos = onWall(room, cw, along ? cp2.x : cp2.y, cc.d);
        items.push({ id: 'cart', code: 'A1', x: round2(wpos.x), y: round2(wpos.y), rot: wpos.rot, wall: cw });
      }
    }
    items.forEach(function (it) { it.x = round2(it.x); it.y = round2(it.y); });
    ensureTitleSign(room, items);
    var missing = tables.slice(placed.length);
    // קיר כוח: אם שורה של 2 שולחנות דוחקת שולחן שהמשתמש הוסיף (למשל שולחן לגו), שורה של שולחן אחד
    if (power && !prefs.powerPerRow && missing.some(function (c) { return tableExtras.indexOf(c) >= 0; })) return autoLayout1(room, Object.assign({}, prefs, { powerPerRow: 1 }));
    return { centralWall: cw, items: items, notes: notes, seating: { wanted: tables.length, placed: placed.length, missing: missing } };
  }

  /* ---------- בדיקת חוקים ---------- */
  function validate(room, items) {
    var out = [];
    function add(level, rule, msg, ids) { out.push({ level: level, rule: rule, msg: msg, ids: ids || [] }); }
    var floor = items.filter(function (i) { return onFloor(i.code); });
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
      if ((ta === 'shade' && tb === 'pouf') || (tb === 'shade' && ta === 'pouf')) continue; // הסוכך עומד מעל הפופים
      if ((ta === 'chair' && (isTable(b.code) || tb === 'bench')) || (tb === 'chair' && (isTable(a.code) || ta === 'bench'))) {
        // כיסא נכנס קצת מתחת לשולחן: מותר עד 12 ס"מ
        var fa = footprint(a), fb = footprint(b), ch = ta === 'chair' ? fa : fb, tb2 = ta === 'chair' ? fb : fa;
        var deep = tb2.circle ? (tb2.r - Math.hypot((ch.x0 + ch.x1) / 2 - tb2.x, (ch.y0 + ch.y1) / 2 - tb2.y)) : overlapArea(ch, tb2) / 0.35;
        if (deep > 0.12) add('error', 'overlap', 'כיסא נכנס עמוק מדי לתוך ' + CATALOG[ta === 'chair' ? b.code : a.code].name, [a.id, b.id]);
        continue;
      }
      if (fpOverlap(footprint(a), footprint(b))) add(ta === 'pouf' || tb === 'pouf' ? 'warn' : 'error', 'overlap', CATALOG[a.code].name + ' חופף ל' + CATALOG[b.code].name, [a.id, b.id]);
    }
    // R3 דלתות פנויות
    var crossing = clearZones(room).filter(function (z) { return z.pass; });
    floor.forEach(function (it) { if (CATALOG[it.code].type !== 'rug' && crossing.some(function (z) { return overlapArea(bbox(footprint(it)), z) > 0.005; })) add('error', 'door', CATALOG[it.code].name + ' עומד במעבר שחוצה את החלל', [it.id]); });
    (room.openings || []).filter(function (o) { return o.type === 'door' && !(isPass(o) && crossing.length); }).forEach(function (o) {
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
    var gk = Object.keys(groups).filter(function (k) { return k === 'bench' || /^rt|^st|^rb/.test(k); });
    for (var p = 0; p < gk.length; p++) for (var q = p + 1; q < gk.length; q++) {
      var gap = rectGap(groups[gk[p]].b, groups[gk[q]].b);
      var need = gk[p] === 'bench' || gk[q] === 'bench' ? RULES.aisle : RULES.tableGap;
      if (gap < need - 0.02) add(gap >= 0.6 ? 'info' : 'warn', 'aisle', 'מעבר של ' + gap.toFixed(2) + ' מ׳ בלבד בין ' + label(gk[p]) + ' ל' + label(gk[q]).replace(/^ה/, '') + ' (מומלץ ' + need.toFixed(1) + ')', groups[gk[p]].ids.concat(groups[gk[q]].ids));
    }
    function label(g) { return g === 'bench' ? 'קיר הכוח' : /^rb/.test(g) ? 'שולחן הנגרים בשורה ' + (+g.replace(/\D/g, '') + 1) : 'השולחן ' + (+g.replace(/\D/g, '') + 1); }
    // R5 פריט גבוה מול חלון
    floor.forEach(function (it) {
      var c = CATALOG[it.code]; if (!it.wall || c.h < 1.0 || c.type === 'shade') return;
      var fp = footprint(it), a0 = it.wall === 'S' || it.wall === 'N' ? fp.x0 : fp.y0, a1 = it.wall === 'S' || it.wall === 'N' ? fp.x1 : fp.y1;
      wallSpans(room, it.wall).forEach(function (s) { if (s[2].type === 'window' && (s[2].sill || 0) < c.h && Math.min(a1, s[1]) - Math.max(a0, s[0]) > 0.05) add('warn', 'window', c.name + ' מסתיר חלון', [it.id]); });
    });
    // R5ב שלט, קישוט או לוח שנתלה על חלון או דלת (אייל 23.12)
    items.forEach(function (it) {
      var c = CATALOG[it.code]; if (!c || !it.wall || !(c.wallMount || c.type === 'panel')) return;
      var sz = itemSize(it), t = it.wall === 'S' || it.wall === 'N' ? it.x : it.y, z0 = it.z != null ? it.z : (c.z || 0);
      (room.openings || []).forEach(function (o) {
        if (o.wall !== it.wall || !SHELL[o.type] || o.type === 'wall') return; // על קטע קיר מלא מותר לתלות
        var oz0 = o.sill || 0, oz1 = oz0 + (o.height || (o.type === 'door' ? 2.1 : 1.2));
        if (Math.min(t + sz.w / 2, o.offset + o.width) - Math.max(t - sz.w / 2, o.offset) > 0.02 && Math.min(z0 + sz.h, oz1) - Math.max(z0, oz0) > 0.02)
          add('warn', 'window', c.name + ' תלוי על ' + (o.type === 'door' ? 'דלת' : o.type === 'low' ? 'המחיצה הנמוכה, מעל הקצה שלה' : 'חלון'), [it.id]);
      });
    });
    // R6 הקיר המרכזי: לוח תלייה מעל שולחן הנגרים, גבהים
    var panel = items.filter(function (i) { return CATALOG[i.code].type === 'panel'; })[0];
    var bench = items.filter(function (i) { return i.id === 'bench'; })[0] || items.filter(function (i) { return CATALOG[i.code].type === 'bench' && !i.group; })[0];
    if (!panel) add('error', 'spec', 'חסר לוח תלייה בקיר המרכזי (תקן מעוף)');
    if (!bench) add('error', 'spec', 'חסר שולחן נגרים (תקן מעוף)');
    if (panel) {
      var pc = CATALOG[panel.code], top = (panel.z || RULES.panelBottom) + pc.h;
      if (top < RULES.adultRow + 0.2) add('warn', 'panel', 'הלוח נמוך מדי: אין שורה עליונה לכלים של מבוגר מעל ' + RULES.adultRow + ' מ׳', ['panel']);
      if (room.H && top > room.H - 0.25) add('warn', 'panel', 'אין מקום ללוגו "מרחב המייקרים" מעל הלוח (תקרה ' + room.H + ' מ׳)', ['panel']);
      var pa = panel.wall === 'S' || panel.wall === 'N' ? panel.x : panel.y;
      items.filter(function (i) { return CATALOG[i.code].type === 'panel' && i.wall; }).forEach(function (pn) {
        var sz = itemSize(pn), pt = pn.wall === 'S' || pn.wall === 'N' ? pn.x : pn.y;
        wallSpans(room, pn.wall).forEach(function (s) {
          var o = s[2], z0 = pn.z != null ? pn.z : RULES.panelBottom, z1 = z0 + sz.h, oz0 = o.sill || 0, oz1 = oz0 + (o.height || 2.1);
          if (Math.min(pt + sz.w / 2, s[1]) - Math.max(pt - sz.w / 2, s[0]) > 0.02 && Math.min(z1, oz1) - Math.max(z0, oz0) > 0.02) add('error', 'panel', 'לוח התלייה עולה על ' + (o.label || o.type), [pn.id]);
        });
      });
      if (bench && (bench.wall !== panel.wall || Math.abs((bench.wall === 'S' || bench.wall === 'N' ? bench.x : bench.y) - pa) > 0.3)) add('warn', 'spec', 'שולחן הנגרים צריך לעמוד מתחת ללוח התלייה', ['bench', 'panel']);
    }
    // R7 מלחציים בשני הקצוות
    if (bench && !CATALOG[bench.code].fitWall) { // שולחן ברוחב הנישה: המלחציים על החזית, לא בקצוות
      var bb = bbox(footprint(bench)), along = bench.rot % 180 === 0;
      var ends = along ? [{ x0: bb.x0 - RULES.viseClear, y0: bb.y0, x1: bb.x0, y1: bb.y1 }, { x0: bb.x1, y0: bb.y0, x1: bb.x1 + RULES.viseClear, y1: bb.y1 }]
                       : [{ x0: bb.x0, y0: bb.y0 - RULES.viseClear, x1: bb.x1, y1: bb.y0 }, { x0: bb.x0, y0: bb.y1, x1: bb.x1, y1: bb.y1 + RULES.viseClear }];
      // 20 ס״מ מספיקים למלחציים צרים: הערה בלבד. פחות מזה אזהרה
      var squeeze = function (e) { var k = 0.18 / RULES.viseClear, c = { x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1 }; if (along) { if (e.x1 <= bb.x0 + 1e-9) c.x0 = e.x1 - RULES.viseClear * k; else c.x1 = e.x0 + RULES.viseClear * k; } else if (e.y1 <= bb.y0 + 1e-9) c.y0 = e.y1 - RULES.viseClear * k; else c.y1 = e.y0 + RULES.viseClear * k; return c; };
      var blocked = function (e) { return e.x0 < -0.01 || e.y0 < -0.01 || e.x1 > room.L + 0.01 || e.y1 > room.W + 0.01 ||
          floor.some(function (it) { return it.id !== 'bench' && it.id !== 'bench2' && it.group !== 'bench' && it.code !== 'C1' && overlapArea(bbox(footprint(it)), e) > 0.002; });
      };
      ends.forEach(function (e) {
        if (blocked(e)) add(blocked(squeeze(e)) ? 'warn' : 'info', 'vise', 'אין ' + (RULES.viseClear * 100) + ' ס״מ פנויים בקצה שולחן הנגרים למלחציים', ['bench']);
      });
    }
    // R8 פריטי חובה
    if (!items.some(function (i) { return CATALOG[i.code].type === 'shelf'; })) add('warn', 'spec', 'חסרה ספריית חומרים (כוורת)');
    if (!items.some(function (i) { return isTable(i.code) || (/^rb/.test(i.group || '') && CATALOG[i.code].type === 'bench'); })) add('warn', 'spec', 'חסרים שולחנות ישיבה');
    if (!items.some(function (i) { return i.seat >= 0.42; })) items.filter(function (i) { return CATALOG[i.code].type === 'beechbench'; }).forEach(function (i) { add('info', 'height', 'שולחן הנגרים המקצועי בגובה קבוע של ' + Math.round(CATALOG[i.code].h * 100) + ' ס״מ, גבוה משולחנות הנגרים לגן עד ו׳ (' + Math.round(AGE_GROUPS.young.bench * 100) + '–' + Math.round(AGE_GROUPS.older.bench * 100) + ' ס״מ). מתאים לצוות ולתלמידים גבוהים', [i.id]); });
    // R10 שילוט וקישוטי CNC (catalog/cnc-decor/README.md)
    var cnc = items.filter(function (i) { return CATALOG[i.code] && CATALOG[i.code].type === 'cnc'; }), cwall = (items.filter(function (i) { return i.id === 'panel'; })[0] || {}).wall;
    ['T01', 'L01'].forEach(function (k) {
      var its = cnc.filter(function (i) { return i.code === k; });
      if (its.length > 1) add('warn', 'cnc', CATALOG[k].name + ': אחד לחדר בלבד', its.map(function (i) { return i.id; }));
    });
    cnc.filter(function (i) { return i.code === 'T01' && cwall && i.wall !== cwall; }).forEach(function (i) { add('warn', 'cnc', 'הכותרת "מרחב המייקרים" צריכה להיות בקיר המרכזי, מעל לוח התלייה', [i.id]); });
    if (cnc.some(function (i) { return i.code === 'T01'; }) && room.H && room.H < 2.6 && cnc.some(function (i) { return i.code === 'T01' && (i.size || 'M') !== 'S'; })) add('info', 'cnc', 'תקרה נמוכה מ-2.6 מ׳: לכותרת עדיף גודל S');
    WALLS.forEach(function (w) {
      var on = cnc.filter(function (i) { return i.wall === w; });
      var zs = on.filter(function (i) { return CATALOG[i.code].group === 'Z'; });
      if (zs.length > 2) add('warn', 'cnc', 'יותר מ-2 שלטי אזור על ה' + WALL_NAMES[w], zs.map(function (i) { return i.id; }));
      var dArea = on.filter(function (i) { return CATALOG[i.code].group === 'D'; }).reduce(function (a, i) { var s = itemSize(i); return a + s.w * s.h; }, 0);
      if (dArea > 0.1 * wallLen(room, w) * (room.H || 2.8)) add('warn', 'cnc', 'קישוטים תופסים יותר מ-10% מה' + WALL_NAMES[w], on.map(function (i) { return i.id; }));
      if (w === cwall) on.filter(function (i) { return ['T', 'L', 'Z'].indexOf(CATALOG[i.code].group) < 0 && !(i.code === 'D01' && i.size === 'S') && !/^ttl-/.test(i.id); }).forEach(function (i) { add('info', 'cnc', 'בקיר המרכזי רק כותרת, לוגו ושלט בטיחות: ' + CATALOG[i.code].name, [i.id]); });
    });
    // R9 קירות נקיים 20–50%
    var wallTotal = WALLS.reduce(function (a, w) { return a + (isOpen(room, w) ? 0 : wallLen(room, w)); }, 0), covered = 0;
    items.forEach(function (it) { if (it.wall && itemSize(it).h >= 0.9) covered += itemSize(it).w; });
    (room.openings || []).forEach(function (o) { if (!isOpen(room, o.wall)) covered += o.width; });
    var free = Math.max(0, 1 - covered / wallTotal);
    if (free < RULES.freeWallMin) add('info', 'walls', 'רק ' + Math.round(free * 100) + '% מהקירות נקיים (מומלץ 20–50%)');
    return out;
  }

  /* ---------- רשימת כמויות ---------- */
  /* עלויות נגרות: הצעת המחיר של העץ של יאשה (15.12.2026), ש״ח ליחידה ללא מע״מ. נגרות כולה נרכשת מיאשה, והרווח עליה הוא רווח
     הנגרות (80%, אייל 20.12). ההצעה היא מחיר אחד (רגלי אורן), לכן אותו מחיר לאורן ולבירץ׳ עד שיגיע מחיר שונה לבירץ׳.
     שולחן נגרים 240×60×60 על גלגלים 1,400; מרובע 120×120 900; עגול Ø110 כולל 6 כיסאות 2,150; כוורת גובה 160, רוחב עד 200,
     עומק 40 1,950 (גם לספריית החומרים וגם לכוורת הקופסאות); פגבורד מודולרי 240×100 1,800; התקנה 1,000 לסט.
     עד 15.12: אורן 2,500–2,700 / בירץ׳ 4,000, לוח 2,000 (אייל 13.12). */
  var MATERIALS = { pine: 'אורן מלא (ללא בירץ׳)', birch: 'בירץ׳' };
  var RFQ_COSTS = { bench: { pine: 1400, birch: 1400 }, round: { pine: 2150, birch: 2150 }, square: { pine: 900, birch: 900 }, shelf: { pine: 1950, birch: 1950 }, bins: { pine: 1950, birch: 1950 } };
  var ROUND_CHAIRS = 6; // השולחן העגול של יאשה כולל 6 כיסאות, לכן הם לא מתומחרים שוב
  var INSTALL = { name: 'התקנה (העץ של יאשה)', cost: 1000 }; // לסט (חדר), ללא מע״מ
  // עלויות קבועות ללא מע״מ: פגבורד יאשה 1,800 (לוח בהתאמה לפי רוחב יחסית ל-2.4 מ׳); עגלת כלים 1,500; כיסא = כיסא התלמיד של יאשה
  var FLAT_COSTS = { panel: 1800, cart: 1500, printer: 1800 }; // ארון מדפסת 1800 (אייל 13.12), המדפסת עצמה לא כלולה
  var SOFT_CORNER = { name: 'פינה רכה (שטיח ופופים)', cost: 2500 }; // אייל 13.12, ללא מע״מ
  var SUPPLIER_DISCOUNT = { 'העץ של יאשה': 0.35 }; // אביזרים מהאתר: 35% הנחה (הצעת יאשה 15.12; עד אז 20%)
  var DELIVERY = { ta: { name: 'הובלה והתקנה (עד תל אביב)', cost: 4000 }, bs: { name: 'הובלה והתקנה (באר שבע)', cost: 6000 } };
  /* מעוף היא עמותה: לא מזדכה על מע״מ ולא מוסיפה מע״מ ללקוח (אייל 13.12). לכן העלות = מה שמשלמים בפועל כולל מע״מ:
     מחיר אתר (כולל מע״מ) פחות הנחה; מחירי ספקים "לפני מע״מ" × 1.18. exempt=false מחזיר את המודל העסקי (עלות ללא מע״מ, מע״מ ללקוח) */
  function siteCost(price, supplier, vat, exempt) { return Math.round(price * (1 - (SUPPLIER_DISCOUNT[supplier] || 0)) / (exempt ? 1 : 1 + vat) * 100) / 100; }
  function stdCost(r, vat, exempt) {
    var c = CATALOG[r.code], g = exempt ? 1 + vat : 1, net = stdCostNet(r, vat, exempt);
    if (net == null) return null;
    return c.type === 'chair' && !c.supplier ? net : Math.round(net * g * 100) / 100;
  }
  function stdCostNet(r, vat, exempt) {
    var c = CATALOG[r.code];
    if (r.material) return Math.round(RFQ_COSTS[c.type][r.material] * (c.fitWall ? Math.max(1, r.w / 2.4) : 1)); // לפי מידה: מחיר ה-240 יחסית לרוחב, ולא פחות ממנו. הערכה, עד הצעה של יאשה
    if (c.costs) return c.costs[r.size || 'M'];
    if (c.costNet != null) return c.costNet;
    if (c.type === 'panel') return Math.round(FLAT_COSTS.panel * (r.code === 'X6' ? r.w / 2.4 : 1));
    if (c.type === 'cart') return FLAT_COSTS.cart;
    if (c.type === 'printer') return FLAT_COSTS.printer;
    if (c.type === 'chair' && !c.supplier) return siteCost(CATALOG.Y8.price, CATALOG.Y8.supplier, vat, exempt);
    return null;
  }
  // רכש (פריטי ספק, עגלה, כיסאות שנקנים): פער 30% ולא יותר; ייצור עצמי (נגרות): רווח הפרויקט
  var PURCHASE_MARKUP_MAX = 30;
  /* חבילת כלים (אייל 20.12): שורה אחת בהצעה, עם פירוק לכל פריט. price = המחיר כפי שהמקור נתן אותו; vat = האם הוא כולל מע״מ.
     est = הערכה ולא מחיר מאומת. ה-CNC יצא מהחבילה לתוספת נפרדת (TOOL_ADDONS, 20.12). עלות החבילה = סכום הפריטים ללא מע״מ.
     לפני 20.12 החבילה הייתה סכום אחד של ~5,000 ללא מע״מ (אייל 13.12). */
  /* מחירי הכלים: בראנד אספקה טכנית (brandtools.co.il), מחירי אתר כולל מע״מ, נסרקו 29.12.2026 (אייל: זו העלות האמיתית שלנו).
     oldPrice = העלות עד 29.12. מחיר המכירה לכל כלי הוא לפי הגבוה מבין השניים, כך שהוא עולה כשהעלות עלתה ולא יורד כשירדה.
     מחירי חיסול זמניים (סוף שנה) לא נלקחו. הנגרות והאביזרים של יאשה, המדפסות, ה-CNC ועגלת הכלים לא נמכרים שם ולא השתנו. */
  var USD_ILS = 3.32; // שער יציג אחרון שפורסם בביזפורטל, 1.12.2026. הערכה, לעדכן ביום ההזמנה
  var TOOLS_KIT = {
    name: 'חבילת כלים לחדר מייקרים',
    items: [
      { id: 'drill', age: [1, 4], gan: 1, ganName: 'מברגה/מקדחה 18V · לצוות בלבד', g: 'power', name: 'מברגה/מקדחה 18V עם סוללה ומטען (CAT DX1010 או מקביל)', qty: 4, basicQty: 2, price: 499, oldPrice: 649.9, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: CAT DX1010 ללא פחמים 50Nm עם סוללה 2Ah ומטען. מקיטה DHP490X2 עם סוללה 5Ah: 799' },
      { id: 'press', age: [0, 1], g: 'power', name: 'מקדחת עמוד שולחנית 13 מ״מ 400W (HUNTER)', qty: 1, tier: 'ext', price: 399, oldPrice: 499.9, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER 13 מ״מ 400W (מק״ט 100210-001)' },
      { id: 'clamp', age: [10, 10], gan: 4, g: 'hand', name: 'קליבת נגרים', qty: 10, price: 36, oldPrice: 10, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER 50×150 מ״מ (מק״ט 1127344)' },
      { id: 'hammer', age: [6, 8], gan: 1, ganName: 'פטיש תפסן לשליפת מסמרים · לצוות בלבד', g: 'hand', name: 'פטיש תפסן', qty: 8, price: 29, oldPrice: 25, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER 240 גרם, ידית פיבר (מק״ט 1127102)' },
      { id: 'file', age: [6, 6], g: 'hand', name: 'שופין / פצירה', qty: 6, price: 45, oldPrice: 10, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: שופין ROHER 300 מ״מ עם ידית (מק״ט 1125318)' },
      { id: 'saw', age: [0, 3], g: 'hand', name: 'מסור יד 500 מ״מ', qty: 3, price: 51, oldPrice: 30, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: STANLEY 20 אינץ׳ (מק״ט TRADECUT)' },
      { id: 'minisaw', age: [3, 3], g: 'hand', name: 'מסור ברזל יונקי', qty: 3, price: 49, oldPrice: 15, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER מסור קשת 6 אינץ׳ (מק״ט 1126105)' },
      { id: 'tape', age: [3, 3], gan: 2, g: 'hand', name: 'מטר מתקפל 3 מ׳', qty: 3, price: 15, oldPrice: 15, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: SIGNET 3 מ׳ (מק״ט 075323)' },
      { id: 'square', age: [2, 4], g: 'hand', name: 'זוויתן משולב', qty: 4, price: 56, oldPrice: 25, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER זווית נעה 300 מ״מ (מק״ט 1126548)' },
      { id: 'magnet', age: [4, 4], g: 'hand', name: 'פס מגנטי 60 ס״מ לתליית כלים', qty: 4, price: 72, oldPrice: 30, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER 630 מ״מ (מק״ט 1093655)' },
      { id: 'scraper', age: [0, 2], g: 'hand', name: 'מגרדת / שפכטל', qty: 2, price: 18, oldPrice: 10, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER שפכטל נירוסטה 2.5 אינץ׳ (מק״ט 1126169)' },
      { id: 'pliers', age: [0, 12], g: 'hand', name: 'פלאייר, שפיץ, קאטר, חותך כבלים', qty: 12, price: 40.25, oldPrice: 20, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ממוצע: פלאייר 34, שפיץ 37, קטר 41 (KENDO), חותך כבלים 49 (ROHER)' },
      { id: 'scissors', age: [12, 6], g: 'hand', name: 'מספריים', qty: 6, price: 19, oldPrice: 10, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: KENDO נירוסטה 8.25 אינץ׳ (מק״ט 830731)' },
      { id: 'driver', age: [8, 12], g: 'hand', name: 'מברג', qty: 12, price: 82 / 6, oldPrice: 10, pack: 6, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: KENDO, סט 6 מברגים ב-82 (מק״ט 885114)' },
      { id: 'ruler', age: [1, 2], g: 'hand', name: 'סרגל פלדה 1 מ׳', qty: 2, price: 69, oldPrice: 15, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER נירוסטה 1000 מ״מ (מק״ט 1126458)' },
      { id: 'ears', age: [2, 2], g: 'safety', name: 'אוזניות מגן', qty: 2, price: 39, oldPrice: 30, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER (מק״ט 130410-001)' },
      { id: 'goggles', age: [18, 18], gan: 2, ganName: 'משקפי מגן · לצוות', g: 'safety', name: 'משקפי מגן', qty: 10, price: 19, oldPrice: 10, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: WORKER TEXAS, תקן EN 166 (מק״ט 3394-00-OS)' },
      { id: 'gloves', age: [18, 20], gan: 2, ganName: 'כפפות עבודה · לצוות', g: 'safety', name: 'כפפות עבודה (זוג)', qty: 20, price: 7, oldPrice: 5, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: SIGNET PU, מידה M ומעלה (מק״ט 049017)' },
      // כלים לתיכון (אייל 29.12: "ציוד שמתאים יותר לבוגרים"). teen = הכמות בערכה לתיכון; בשאר הערכות הם 0, ואפשר להוסיף ידנית. הבחירה והכמויות הן הצעה שלנו
      { id: 'jigsaw', age: [0, 0], teen: 2, g: 'power', name: 'מסור אנכי 520W (BOSCH GST 750)', qty: 0, price: 389, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: BOSCH GST 750' },
      { id: 'sander', age: [0, 0], teen: 2, g: 'power', name: 'מלטשת אקצנטרית 125 מ״מ עם שק אבק', qty: 0, price: 199, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER 300W (מק״ט 100500-020)' },
      { id: 'trimmer', age: [0, 0], teen: 1, g: 'power', name: 'טרימר חשמלי 710W', qty: 0, price: 368, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER (מק״ט 103101-001)' },
      { id: 'vac', age: [0, 0], teen: 1, g: 'power', name: 'שואב אבק 30 ליטר לעמדת הכלים', qty: 0, price: 319, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER 1200W (מק״ט 102201-007)' },
      { id: 'solder', age: [0, 0], teen: 4, g: 'power', name: 'מלחם 40W', qty: 0, price: 102, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER (מק״ט 100800-003)' },
      { id: 'meter', age: [0, 0], teen: 4, g: 'hand', name: 'רב מודד דיגיטלי', qty: 0, price: 61, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: M832 / DT-832' },
      { id: 'chisels', age: [0, 0], teen: 2, g: 'hand', name: 'סט 4 מפסלות עץ', qty: 0, price: 103, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER (מק״ט 111723-001)' },
      /* ערכת הגן (אייל 30.12: "התאמה של חבילת הכלים לגן, לתקני הבטיחות והעבודה"). gan = הכמות בערכה לגן; כלי בלי gan לא נכנס אליה.
         הבסיס: חוזר מנכ״ל 0390 "נוהלי הבטיחות בגן הילדים" (בתוקף מ-1.3.2023, apps.education.gov.il/Mankal/horaa.aspx?siduri=490):
         9.1.5 כלי חשמל רק בידי מבוגר · 9.6.1 מספריים בקצה קטום ומעוגל · 9.6.3 מסור קטן · 9.6.4 פטיש קטן, מסמרים חדשים בלבד והשגחה צמודה · 11 בלי סכינים וחפצים חדים.
         200 גרם לפטיש, מברגים, כליבות וניירות 80-120: המלצת משרד החינוך ("נגריה - אפשר בגן!"). הכמויות הן הצעה שלנו. מחירי מבצע לא נלקחו */
      { id: 'ghammer', age: [0, 0], gan: 4, only: 'gan', g: 'hand', name: 'פטיש קטן 200 גרם, ידית עץ', qty: 0, price: 19, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER, ידית 260 מ״מ (מק״ט 1021136)' },
      { id: 'gsaw', age: [0, 0], gan: 1, only: 'gan', g: 'hand', name: 'מסור נימה קטן לעץ, להב 165 מ״מ', qty: 0, price: 79, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER עם 5 להבים (מק״ט 1021292)' },
      { id: 'gdrill', age: [0, 0], gan: 1, only: 'gan', g: 'hand', name: 'מקדחת יד ידנית, בלי חשמל', qty: 0, price: 169, vat: true, src: 'גולן לגן, מחיר אתר 30.12.2026: W-91362 (מק״ט 11286), 148 במבצע' },
      { id: 'gdriver', age: [0, 0], gan: 4, only: 'gan', g: 'hand', name: 'מברג קצר לידיים קטנות', qty: 0, price: 16, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: ROHER 38 מ״מ: פיליפס 15 (מק״ט 1128307), שטוח 16 (מק״ט 1128302)' },
      { id: 'gsand', age: [0, 0], gan: 2, only: 'gan', g: 'hand', name: 'חבילת 10 ניירות שיוף, גרעין 80 או 120', qty: 0, price: 29, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: BRAND 80P / 120P' },
      { id: 'gscissors', age: [0, 0], gan: 12, only: 'gan', g: 'hand', name: 'מספרי ילדים 13 ס״מ, קצה מעוגל', qty: 0, price: 10, vat: true, src: 'גולן לגן, מחיר אתר 30.12.2026: Westcott Kids round (מק״ט 158004), 6 במבצע. לא לקחת את "מספרי גן Acme": הקצה שלהם מחודד' },
      { id: 'ggoggles', age: [0, 0], gan: 6, only: 'gan', g: 'safety', name: 'משקפי מגן במידת ילדים, רצועה מתכווננת', qty: 0, price: 29, vat: true, src: 'קסם של מדע, מחיר אתר 30.12.2026. לוודא סימון EN 166 לפני הזמנה: לא מצוין באתר' },
      { id: 'gbox', age: [0, 0], gan: 1, only: 'gan', g: 'store', name: 'ארגז לכלי הצוות, מחוץ להישג יד', qty: 0, price: 88, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: SUPER BAG 16 אינץ׳, סגר מתכת (מק״ט 170115-002)' },
      { id: 'bins', age: [4, 4], gan: 1, ganName: 'ארונית תאים לברגים, מחוץ להישג יד', g: 'store', name: 'ארונית תאים לברגים', qty: 4, price: 103, oldPrice: 40, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: SUPER BAG 20 מגירות (מק״ט 170125-005)' },
      { id: 'screws', age: [1, 1], gan: 1, ganName: 'ברגים, אומים ומסמרים חדשים', g: 'store', name: 'מילוי ברגים, אומים ומסמרים', qty: 1, price: 178, oldPrice: 150, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: 2 סטים של 270 חלקים, 89 לסט' }
    ]
  };
  /* רמות חבילת הכלים (אייל 20.12): בסיסית = כלי יד, בטיחות ואחסון + 2 מברגות; מורחבת = 4 מברגות + מקדחת עמוד;
     מלאה = מורחבת + מדפסת תלת-ממד. המדפסת וה-CNC הן תוספות, כל אחת בשורה נפרדת בהצעה (רכש, עד 30%). ה-CNC כבוי כברירת מחדל. */
  /* מותאמת לגיל (אייל 24.12: "לעדכן כדי שיתאים לגיל"): age = [גן עד ב׳, ג׳ עד ו׳]. הכמויות הן הצעה שלנו ל-18 ילדים, לא תקן, וניתנות לעריכה בכל חדר:
     לקטנים בלי מקדחת עמוד, מסור גדול, שפכטל וכלי חיתוך, ומברגה אחת לצוות. משקפי מגן לכל ילד בשתי הקבוצות */
  var TOOL_TIERS = { age: 'מותאמת לגיל', basic: 'בסיסית', ext: 'מורחבת', full: 'מלאה (מורחבת + מדפסת תלת-ממד)' };
  /* מדפסת תלת-ממד בשלוש רמות (אייל 20.12), מחירים כולל מע״מ. כל רמה = מדפסת + גלילי פילמנט PLA Basic 1 ק״ג להתחלה.
     מחירי המדפסות לפי דף המותג של באג (bug.co.il/bambulab) כפי שהופיע בחיפוש, דצמבר 2026; לא נבדק ישירות (האתר חסום מכאן).
     P2S: בדף המותג 3,299, בדף המוצר 4,290 (מכירה מוקדמת), לקחתי את הגבוה. פילמנט: ספיידר תלת מימד 96 לגליל. */
  var FILAMENT = { name: 'גליל פילמנט Bambu Lab PLA Basic 1 ק״ג', price: 96, src: 'ספיידר תלת מימד, מחיר אתר, דצמבר 2026 (בחנויות אחרות 89–129)' };
  var PRINTER_TIERS = {
    basic: { name: 'בסיסית', model: 'Bambu Lab A1 mini Combo (שולחן 18×18 ס״מ, AMS lite ל-4 צבעים)', price: 1490, rolls: 4, src: 'באג, 1,490 (3DbotX 1,990)' },
    adv: { name: 'מתקדמת', model: 'Bambu Lab A1 Combo (שולחן 25.6×25.6 ס״מ, AMS lite ל-4 צבעים)', price: 1690, rolls: 6, src: 'באג, 1,690 (3DbotX 1,890)' },
    pro: { name: 'מקצועית', model: 'Bambu Lab P2S Combo (סגורה עם סינון אוויר, 25.6×25.6 ס״מ, AMS 2 Pro)', price: 4290, rolls: 8, est: true, src: 'באג: 4,290 בדף המוצר (מכירה מוקדמת), 3,299 בדף המותג; קופיטק 3,879, 3DbotX 3,990' }
  };
  function printerCost(tier) { var t = PRINTER_TIERS[tier]; return t ? t.price + t.rolls * FILAMENT.price : null; }
  var TOOL_ADDONS = {
    // שולחנית, לפי בחירת אייל 29.12 (דגם עומד KARNAF ZJQ5116 עולה בבראנד 1,404). oldPrice = רצפה למחיר המכירה, כמו בערכה
    PRS: { code: 'PRS', name: 'מקדחת עמוד שולחנית 13 מ״מ 400W (HUNTER)', qty: 1, price: 399, oldPrice: 499.9, vat: true, src: 'בראנד אספקה טכנית, מחיר אתר 29.12.2026: HUNTER 13 מ״מ 400W (מק״ט 100210-001)' },
    CNC: { code: 'CNC', name: 'מכונת CNC שולחנית סגורה (Makera Carvera Air, 30×20×13 ס״מ)', qty: 1, price: Math.round(2699 * USD_ILS), vat: false, usd: 2699, est: true, src: 'makera.com: 2,699$ מחיר רגיל (2,199$ במבצע), דצמבר 2026, לפי 3.32 ₪ לדולר. בלי משלוח ומכס, לא נבדקו' }
  };
  var TOOL_GROUPS = { power: 'כלי חשמל ומקדחות', hand: 'כלי יד', safety: 'בטיחות', store: 'אחסון וחומרי חיבור' };
  /* פירוק החבילה: עלות ליחידה וסה״כ, ללא מע״מ (net) ובפועל (gross: כולל מע״מ כשמעוף פטורה) */
  function addonCost(a, vat, exempt) { var net = a.vat ? a.price / (1 + vat) : a.price; return Math.round((exempt ? net * (1 + vat) : net) * 100) / 100; }
  /* מקדחת עמוד כתוספת בתמחור נפרד (אייל 29.12, לתיכון). כשהיא נבחרת, המקדחה יוצאת מהערכה, כדי שלא תיספר פעמיים.
     M01 = המודל התלת-ממדי של מקדחת העמוד: כשהוא בחדר, התוספת נכנסת להצעה לפי מספר המקדחות שהוצבו */
  var PRESS_MODEL = 'M01';
  /* הארון הנמוך שמתחת למקדחה (50×45×80), ביצוע יאשה, רווח נגרות. הערכה שלנו: הארונית Y2 באותו גודל (43×30×112), 799 באתר פחות 35% = 440 ללא מע״מ */
  var PRESS_STAND = { code: 'PST', name: 'ארון בירץ׳ נמוך למקדחה (מחיר משוער)', cost: 440, w: 0.5, d: 0.45, h: 0.8, src: 'הערכה לפי ארונית Y2 של יאשה (799 באתר פחות 35%), לא הצעה' };
  function pressModels(items) { return CATALOG[PRESS_MODEL] ? (items || []).filter(function (i) { return i.code === PRESS_MODEL; }).length : 0; }
  function pressCount(items, on) { return pressModels(items) || (on === true ? 1 : 0); }
  function toolsKit(opts) {
    opts = opts || {};
    var vat = opts.vat != null ? opts.vat : VAT, exempt = opts.vatExempt !== false, tier = TOOL_TIERS[opts.tier] ? opts.tier : 'ext', edits = opts.edits || {}, edited = false, gan = tier === 'age' && opts.stage === 'gan';
    // edits = { מזהה כלי: { qty, cost } }: שינויים של החדר הזה מעל ערכת ההתחלה. cost = עלות ליחידה בפועל
    // press = מקדחת העמוד מתומחרת כתוספת נפרדת, ולכן לא נספרת גם בערכה
    var all = TOOLS_KIT.items.filter(function (it) { return !(opts.press && it.id === 'press'); }).map(function (it) {
      var base = gan ? it.gan || 0 : tier === 'age' ? (opts.age === 'teen' ? (it.teen != null ? it.teen : Math.max(it.qty, it.age[1])) : it.age[opts.age === 'older' ? 1 : 0]) : tier === 'basic' ? (it.tier === 'ext' ? 0 : it.basicQty || it.qty) : it.qty;
      var e = edits[it.id] || {}, q = e.qty != null ? Math.max(0, Math.round(+e.qty) || 0) : base;
      if (q !== base) edited = true;
      var net = it.vat ? it.price / (1 + vat) : it.price, unit = Math.round((exempt ? net * (1 + vat) : net) * 100) / 100;
      if (e.cost != null) { unit = Math.max(0, +e.cost || 0); net = exempt ? unit / (1 + vat) : unit; }
      var buy = it.pack && e.cost == null ? Math.ceil(q / it.pack) * it.pack : q, total = Math.round(unit * buy * 100) / 100; // נמכר במארז: משלמים על מארז שלם
      return Object.assign({}, it, gan && it.ganName ? { name: it.ganName } : {}, e.cost != null ? { est: false, src: 'עלות שהוזנה ידנית' } : {}, { qty: q, baseQty: base, group: TOOL_GROUPS[it.g], net: Math.round(net * 100) / 100, unit: unit, buy: buy, total: total, sellBase: e.cost != null || it.oldPrice == null ? total : Math.max(total, Math.round((it.vat && !exempt ? it.oldPrice / (1 + vat) : it.oldPrice) * q * 100) / 100) });
    });
    var rows = all.filter(function (r) { return r.qty > 0; });
    var total = Math.round(rows.reduce(function (a, r) { return a + r.total; }, 0)), net = Math.round(rows.reduce(function (a, r) { return a + r.net * r.buy; }, 0));
    return { rows: rows, off: all.filter(function (r) { return !r.qty && (!r.only || opts.stage === r.only) && !(opts.stage === 'gan' && r.teen != null); }), edited: edited, cost: total, sellBase: Math.round(rows.reduce(function (a, r) { return a + r.sellBase; }, 0)), net: net, tier: tier, tierName: TOOL_TIERS[tier], est: rows.filter(function (r) { return r.est; }).length };
  }
  function isPurchased(code) { var c = CATALOG[code]; return !!c && (!!c.supplier || c.type === 'cart' || c.type === 'chair'); }
  function hasMaterial(code) { var c = CATALOG[code]; return !!c && !!RFQ_COSTS[c.type]; }
  function bom(items, defMaterial) {
    var m = {};
    items.forEach(function (it) {
      var c = CATALOG[it.code]; if (!c) return;
      var mat = hasMaterial(it.code) ? (it.material || defMaterial || 'birch') : '';
      var sz = c.scales ? (it.size || 'M') : '';
      var k = (it.code === 'X6' || c.customW ? it.code + ':' + itemSize(it).w : it.code) + (mat ? ':' + mat : '') + (sz ? ':' + sz : ''); // לוח בהתאמה: שורה לכל רוחב; שורה לכל חומר
      m[k] = m[k] || { code: it.code, key: k, material: mat, name: c.name + (it.code === 'X6' ? Math.round(itemSize(it).w * 1000) : c.customW ? ' ' + Math.round(itemSize(it).w * 100) + ' ס״מ' : '') + (mat ? ' · ' + MATERIALS[mat] : '') + (sz ? ' · גודל ' + sz : ''), size: sz, qty: 0, comfort: !!c.comfort, optional: !!c.optional, extra: !!c.extra, supplier: c.supplier || '', price: c.price || null, url: c.url || '', dimGuess: c.dimGuess || '', w: itemSize(it).w, d: itemSize(it).d, h: itemSize(it).h };
      m[k].qty++;
    });
    var order = Object.keys(CATALOG);
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return order.indexOf(a.code) - order.indexOf(b.code) || a.w - b.w || (a.material > b.material ? 1 : -1); });
  }

  /* ---------- תמחור: עלות (ללא מע״מ) + אחוז רווח ----------
     מחירי אתר של ספקים כוללים מע״מ; costs = עלויות ידניות ללא מע״מ לפי קוד (לפריטי בקשת הצעת המחיר) */
  var VAT = 0.18;
  function pricing(items, opts) {
    opts = opts || {};
    var markup = opts.markup != null ? opts.markup : 80, costs = opts.costs || {}, vat = opts.vat != null ? opts.vat : VAT, exempt = opts.vatExempt !== false, gross = exempt ? 1 + vat : 1;
    var nPress = pressCount(items, opts.toolsPress);
    var rows = bom(items, opts.material).filter(function (r) { return r.code !== PRESS_MODEL && (!r.comfort || costs[r.code] != null) && !(CATALOG[r.code].inPaint && opts.paint !== false); }).map(function (r) {
      var key = r.key, manual = costs[key] != null ? costs[key] : costs[r.code], std = stdCost(r, vat, exempt);
      var cost = manual != null && manual !== '' ? Number(manual) : std != null ? std : r.price ? siteCost(r.price, r.supplier, vat, exempt) : null;
      var mk = CATALOG[r.code].markup != null ? CATALOG[r.code].markup : isPurchased(r.code) ? Math.min(opts.purchaseMarkup != null ? opts.purchaseMarkup : PURCHASE_MARKUP_MAX, PURCHASE_MARKUP_MAX) : markup;
      var unit = cost != null ? Math.round(cost * (1 + mk / 100)) : null;
      var cp = CATALOG[r.code].clientPrice;
      if (cp) { // מחיר ללקוח קבוע מאייל (לא עלות + רווח); העלות כוללת מע״מ
        if (manual == null || manual === '') cost = exempt ? CATALOG[r.code].costVatIncl : Math.round(CATALOG[r.code].costVatIncl / (1 + vat) * 100) / 100;
        unit = cp; mk = cost ? Math.round((cp / cost - 1) * 100) : 0; std = std != null ? std : cost;
      }
      if (CATALOG[r.code].type === 'printer') r = Object.assign({}, r, { name: r.name + ' · המדפסת עצמה לא כלולה' });
      return Object.assign({}, r, { key: key, markup: mk, purchased: isPurchased(r.code), cost: cost, costSrc: manual != null && manual !== '' ? 'manual' : std != null ? 'std' : r.price ? 'site' : '', unit: unit, total: unit != null ? unit * r.qty : null, costTotal: cost != null ? cost * r.qty : null });
    });
    // הכיסאות סביב שולחן עגול כלולים במחיר השולחן (יאשה): מורידים 6 כיסאות לכל שולחן עגול משורות הכיסאות
    var nRound = rows.reduce(function (a, r) { return a + (CATALOG[r.code].type === 'round' ? r.qty : 0); }, 0), incl = nRound * ROUND_CHAIRS;
    if (incl) {
      rows = rows.map(function (r) {
        if (CATALOG[r.code].type === 'round') return Object.assign({}, r, { name: r.name + ' · כולל ' + ROUND_CHAIRS + ' כיסאות' });
        if (CATALOG[r.code].type !== 'chair' || !incl) return r;
        var take = Math.min(incl, r.qty), q = r.qty - take; incl -= take;
        return Object.assign({}, r, { qty: q, inRound: take, total: r.unit != null ? r.unit * q : null, costTotal: r.cost != null ? r.cost * q : null });
      }).filter(function (r) { return r.qty > 0; });
    }
    // התקנה של יאשה: שורה אחת לסט, כשיש נגרות בחדר; רווח הנגרות
    if (opts.install !== false && rows.some(function (r) { return hasMaterial(r.code) || CATALOG[r.code].type === 'panel'; })) {
      var ic = opts.installCost != null ? Number(opts.installCost) : Math.round(INSTALL.cost * gross), iu = Math.round(ic * (1 + markup / 100));
      rows.push({ key: 'INS', code: 'INS', name: INSTALL.name, qty: 1, w: 0, d: 0, h: 0, kit: true, purchased: false, markup: markup, cost: ic, costSrc: opts.installCost != null ? 'manual' : 'std', unit: iu, total: iu, costTotal: ic });
    }
    // פינה רכה: שורה אחת כשיש שטיח בחדר, רכש (פער 30% לכל היותר)
    if (items.some(function (i) { return i.code === 'C1'; }) && opts.softCorner !== false) {
      var sc = opts.softCornerCost != null ? Number(opts.softCornerCost) : Math.round(SOFT_CORNER.cost * gross), sm = Math.min(opts.purchaseMarkup != null ? opts.purchaseMarkup : PURCHASE_MARKUP_MAX, PURCHASE_MARKUP_MAX), su = Math.round(sc * (1 + sm / 100));
      rows.push({ key: 'SFT', code: 'SFT', name: SOFT_CORNER.name, qty: 1, w: 0, d: 0, h: 0, kit: true, purchased: true, markup: sm, cost: sc, costSrc: opts.softCornerCost != null ? 'manual' : 'std', unit: su, total: su, costTotal: sc });
    }
    // צביעה, ציורי קיר וקיר תמונות (אייל 24.12): 10,000 ללקוח, עלות צבע ועבודה כ-4,000 (הערכה)
    if (opts.paint !== false && items.length) {
      var pc = opts.paintCost != null ? Number(opts.paintCost) : PAINT.cost;
      rows.push({ key: 'PNT', code: 'PNT', name: PAINT.name, qty: 1, w: 0, d: 0, h: 0, kit: true, markup: pc ? Math.round((PAINT.price / pc - 1) * 100) : 0, cost: pc, costSrc: opts.paintCost != null ? 'manual' : 'std', unit: PAINT.price, total: PAINT.price, costTotal: pc, estimate: opts.paintCost == null });
    }
    // אבזור וכלים: שורה אחת לפי רמה, רכש (פער 30% לכל היותר); מדפסת ו-CNC בשורות נפרדות
    var pm = Math.min(opts.purchaseMarkup != null ? opts.purchaseMarkup : PURCHASE_MARKUP_MAX, PURCHASE_MARKUP_MAX);
    if (opts.tools !== false) {
      var tk = toolsKit({ vat: vat, vatExempt: exempt, tier: opts.toolsTier, age: opts.age, stage: opts.stage, edits: opts.toolsEdits, press: nPress > 0 });
      var tc = opts.toolsCost != null ? Number(opts.toolsCost) : tk.cost, tu = Math.round((opts.toolsCost != null ? tc : tk.sellBase) * (1 + pm / 100)); // אייל 29.12: מחיר המכירה עולה כשהעלות עולה, ולא יורד כשהיא יורדת (oldPrice = העלות הקודמת)
      if (tk.rows.length) rows.push({ key: 'TLS', code: 'TLS', kitName: tk.edited ? 'חבילת כלים' : tk.tier === 'age' ? 'חבילת כלים ל' + (opts.stage === 'gan' ? 'גן' : AGE_GROUPS[ageKey(opts.age)].name.replace(/'/g, '׳')) : 'חבילת כלים ' + TOOL_TIERS[tk.tier === 'full' ? 'ext' : tk.tier], name: TOOLS_KIT.name + ' · ' + TOOL_TIERS[tk.tier === 'full' ? 'ext' : tk.tier], qty: 1, w: 0, d: 0, h: 0, kit: true, purchased: true, markup: tc ? Math.round((tu / tc - 1) * 100) : pm, cost: tc, costSrc: opts.toolsCost != null ? 'manual' : 'std', unit: tu, total: tu, costTotal: tc, breakdown: tk.rows, tier: tk.tier });
    }
    // מדפסת: שורה לפי רמה (מדפסת + פילמנט). חבילה מלאה בלי רמה שנבחרה = מתקדמת
    var ptier = PRINTER_TIERS[opts.printerTier] ? opts.printerTier : opts.tools !== false && opts.toolsTier === 'full' ? 'adv' : null;
    if (ptier) {
      var nPrn = opts.stage ? Math.max(1, items.filter(function (i) { return i.code === 'P1'; }).length) : 1; // לפי שכבת גיל: מדפסת לכל ארון שבחדר
      var pt = PRINTER_TIERS[ptier], pman = costs.PRN != null && costs.PRN !== '', pc = pman ? Number(costs.PRN) : addonCost({ price: printerCost(ptier), vat: true }, vat, exempt), pu = Math.round(pc * (1 + pm / 100));
      rows.push({ key: 'PRN', code: 'PRN', name: 'מדפסת תלת-ממד · ' + pt.name + ': ' + pt.model + ' + ' + pt.rolls + ' גלילי PLA', qty: nPrn, w: 0, d: 0, h: 0, addon: true, purchased: true, markup: pm, cost: pc, costSrc: pman ? 'manual' : 'std', unit: pu, total: pu * nPrn, costTotal: pc * nPrn, est: !!pt.est, src: pt.src, tier: ptier,
        breakdown: [{ name: pt.model, qty: nPrn, unit: pt.price, total: pt.price * nPrn, src: pt.src, est: !!pt.est }, { name: FILAMENT.name, qty: pt.rolls * nPrn, unit: FILAMENT.price, total: FILAMENT.price * pt.rolls * nPrn, src: FILAMENT.src }] });
    }
    if (nPress) {
      var pi = TOOL_ADDONS.PRS, xman = costs.PRS != null && costs.PRS !== '', xc = xman ? Number(costs.PRS) : addonCost(pi, vat, exempt);
      var xu = Math.round((xman ? xc : Math.max(xc, addonCost({ price: pi.oldPrice || 0, vat: pi.vat }, vat, exempt))) * (1 + pm / 100));
      rows.push({ key: 'PRS', code: 'PRS', name: pi.name, qty: nPress, w: 0, d: 0, h: 0, addon: true, purchased: true, markup: xc ? Math.round((xu / xc - 1) * 100) : pm, cost: xc, costSrc: xman ? 'manual' : 'std', unit: xu, total: xu * nPress, costTotal: xc * nPress, src: pi.src });
      // הארון מופיע רק כשהמקדחה עומדת בחדר, ויורד יחד איתה
      var nStand = pressModels(items), so = opts.qty || {}, sq = so.PRS != null ? Math.max(0, Math.round(+so.PRS) || 0) : 1;
      if (nStand && sq) {
        var sm2 = costs.PST != null && costs.PST !== '', sc2 = sm2 ? Number(costs.PST) : Math.round(PRESS_STAND.cost * gross * 100) / 100, su2 = Math.round(sc2 * (1 + markup / 100));
        rows.push({ key: 'PST', code: 'PST', name: PRESS_STAND.name, qty: nStand, w: PRESS_STAND.w, d: PRESS_STAND.d, h: PRESS_STAND.h, addon: true, purchased: false, markup: markup, cost: sc2, costSrc: sm2 ? 'manual' : 'std', unit: su2, total: su2 * nStand, costTotal: sc2 * nStand, est: true, src: PRESS_STAND.src });
      }
    }
    if (opts.toolsCnc === true) {
      var a = TOOL_ADDONS.CNC, man = costs.CNC != null && costs.CNC !== '', ac = man ? Number(costs.CNC) : addonCost(a, vat, exempt), au = Math.round(ac * (1 + pm / 100));
      rows.push({ key: 'CNC', code: 'CNC', name: a.name, qty: 1, w: 0, d: 0, h: 0, addon: true, purchased: true, markup: pm, cost: ac, costSrc: man ? 'manual' : 'std', unit: au, total: au, costTotal: ac, est: !!a.est, src: a.src });
    }
    // הובלה והתקנה: לפי אזור, מחיר ללקוח בלי רווח נוסף; אזור אחר = סכום ידני
    var dv = opts.delivery && (DELIVERY[opts.delivery] || (opts.deliveryCost != null ? { name: 'הובלה והתקנה' + (opts.deliveryName ? ' (' + opts.deliveryName + ')' : ''), cost: Number(opts.deliveryCost) } : null));
    if (dv && DELIVERY[opts.delivery]) dv = { name: dv.name, cost: Math.round(dv.cost * gross) };
    if (dv) rows.push({ key: 'DLV', code: 'DLV', name: dv.name, qty: 1, w: 0, d: 0, h: 0, delivery: true, markup: 0, cost: dv.cost, costSrc: 'std', unit: dv.cost, total: dv.cost, costTotal: dv.cost });
    // שינויים בהצעה עצמה (שלב 6): פריט שנוסף ידנית, וכמות שונה מהתוכנית לפי מפתח השורה (0 = הוסר). התוכנית לא משתנה
    (opts.custom || []).forEach(function (x) {
      var q = Math.max(0, Math.round(+x.qty) || 0), c = x.cost != null && x.cost !== '' ? Number(x.cost) : null, u = c != null ? Math.round(c * (1 + pm / 100)) : null;
      rows.push({ key: x.id, code: '+', name: x.name, pkg: x.pkg, custom: true, qty: q, w: 0, d: 0, h: 0, purchased: true, markup: pm, cost: c, costSrc: 'manual', unit: u, total: u != null ? u * q : null, costTotal: c != null ? c * q : null });
    });
    var ov = opts.qty || {}, removed = [];
    rows = rows.filter(function (r) {
      if (r.custom && !r.qty) { removed.push(r); return false; }
      if (r.custom || r.code === 'TLS' || ov[r.key] == null) return true;
      var q = Math.max(0, Math.round(+ov[r.key]) || 0);
      if (!q) { removed.push(r); return false; }
      if (r.kit || r.addon || r.delivery) return true; // שירותים ותוספות: רק להסיר או להחזיר
      r.planQty = r.qty; r.qty = q; r.total = r.unit != null ? r.unit * q : null; r.costTotal = r.cost != null ? r.cost * q : null;
      return true;
    });
    var sub = rows.reduce(function (a, r) { return a + (r.total || 0); }, 0), costSum = rows.reduce(function (a, r) { return a + (r.costTotal || 0); }, 0);
    return { rows: rows, removed: removed, markup: markup, vat: vat, vatExempt: exempt, subtotal: sub, vatAmount: exempt ? 0 : Math.round(sub * vat), total: exempt ? sub : Math.round(sub * (1 + vat)), cost: Math.round(costSum), profit: Math.round(sub - costSum), missing: rows.filter(function (r) { return r.cost == null; }).length };
  }

  /* ---------- הצעת מחיר ללקוח: חבילות (אייל 24.12) ----------
     הלקוח רואה חבילה, מחיר אחד לחבילה, ופירוט פריטים וכמויות. העלות והרווח נשארים בשדות cost/profit לשימוש פנימי בלבד,
     והטקסטים שיוצאים ללקוח עוברים דרך clientName, שמוריד שמות ספקים, מקורות מחיר והערות עלות */
  var CLIENT_NAMES = { '5.1': 'כוורת אחסון לספריית חומרים', '5.2': 'כוורת אחסון לספריית חומרים', '5.3': 'כוורת אחסון לספריית חומרים', K3: 'כוורת אחסון עם קופסאות שקופות נשלפות', X6: 'לוח תלייה לכלים בהתאמה', G1: 'גלריית מדפים ליצירות הילדים', L02: 'סמל מעוף', '4.1': 'כיסא בירץ׳', '4.2': 'כיסא בירץ׳',
    '6.1': 'לוח תלייה לכלים', '6.2': 'לוח תלייה לכלים', '6.3': 'לוח תלייה לכלים', '6.4': 'לוח תלייה לכלים' };
  /* לוח הצל של יאשה (Y1) כתוספת לבחירה בהצעה, מחוץ לסכום (אייל 30.12). המחיר: מה שיאשה גובה מאיתנו + 50%
     ("אפשר לתמחר אותו ברווח של 50% בלבד מהמחיר של יאשה"), במקום 80% של נגרות. markup = לשנות בהצעה אחת */
  function shadowOffer(markup, vat, exempt) {
    var c = CATALOG.Y1, m = markup == null || markup === '' ? c.markup : Math.max(0, +markup || 0), cost = Math.round(siteCost(c.price, c.supplier, vat != null ? vat : VAT, exempt !== false)), price = Math.round(cost * (1 + m / 100));
    return { code: 'Y1', name: cleanName(c.name), size: clientSize({ code: 'Y1', w: c.w, d: c.d, h: c.h }), markup: m, price: price, cost: cost, profit: price - cost };
  }
  function cleanName(s) { return String(s || '').replace(/\s*\([^()]*\)/g, '').replace(/ · גודל [SML]/g, '').replace(/\s*Ø?\d{4}(×\d{4})?/g, '').replace(/\s{2,}/g, ' ').trim(); }
  function clientName(r) {
    var c = CATALOG[r.code], base = cleanName(CLIENT_NAMES[r.code] || (c && c.name) || r.name);
    return base + (r.material ? ' · ' + MATERIALS[r.material] : '') + (c && c.type === 'round' ? ' · כולל ' + ROUND_CHAIRS + ' כיסאות' : '');
  }
  function clientSize(r) { // בס״מ; מידה משוערת לא נכתבת ללקוח
    var c = CATALOG[r.code]; if (!c || !r.w || c.dimGuess || c.type === 'chair') return '';
    var f = function (v) { return Math.round(v * 100); };
    return c.type === 'rug' ? f(r.w) + '×' + f(r.d) + ' ס״מ' : c.type === 'round' ? 'קוטר ' + f(r.w) + ', גובה ' + f(r.h) + ' ס״מ' : c.wallMount || c.type === 'panel' ? f(r.w) + '×' + f(r.h) + ' ס״מ' : f(r.w) + '×' + f(r.d) + '×' + f(r.h) + ' ס״מ';
  }
  var PACKAGES = { carpentry: 'חבילת נגרות וריהוט', paint: 'צביעה והכנה', signs: 'שילוט וקישוטי קיר', soft: 'פינה רכה', tools: 'חבילת כלים', tech: 'טכנולוגיה', press: 'תוספת: מקדחת עמוד', install: 'הובלה והתקנה' };
  function packageOf(r) {
    var c = CATALOG[r.code];
    if (r.custom) return PACKAGES[r.pkg] ? r.pkg : 'carpentry';
    if (r.code === 'PNT') return 'paint';
    if (r.code === 'SFT') return 'soft';
    if (r.code === 'TLS' || (c && c.type === 'cart')) return 'tools';
    if (r.code === 'PRN' || r.code === 'CNC') return 'tech';
    if (r.code === 'PRS' || r.code === 'PST') return 'press';
    if (r.code === 'INS' || r.code === 'DLV') return 'install';
    if (c && (c.type === 'cnc' || c.type === 'sign')) return 'signs';
    return 'carpentry';
  }
  /* pr = תוצאת pricing; q = { prices: {חבילה: מחיר שנקבע ידנית}, base: {חבילה: המחיר המחושב כשנקבע}, extras: [{id,name,desc,cost,price}] } */
  function quotePackages(pr, items, q) {
    q = q || {}; var by = {}, off = [], text = q.text || {}, prices = q.prices || {}, base = q.base || {};
    var has = function (code) { return pr.rows.some(function (r) { return r.code === code; }); };
    // כל שורה יודעת איך עורכים אותה: kit = כלי מהערכה, row = שורת מחיר, custom = נוסף ידנית, text = פירוט בלבד (המחיר הוא של כל החבילה)
    var textLine = function (p, id, l) {
      var n = text[id]; l.id = id; l.mode = 'text';
      if (n != null) { l.planQty = l.qty; l.qty = Math.max(0, Math.round(+n) || 0); }
      if (l.qty) p.lines.push(l); else off.push({ pkg: p.key, id: id, mode: 'text', name: l.name });
    };
    pr.rows.forEach(function (r) {
      var k = packageOf(r), p = by[k] = by[k] || { key: k, name: PACKAGES[k], rows: [], lines: [], calc: 0, cost: 0, missing: [] };
      p.rows.push({ key: r.key, code: r.code, custom: !!r.custom });
      p.calc += r.total || 0; p.cost += r.costTotal || 0;
      if (r.total == null) p.missing.push(r.custom ? r.name : clientName(r));
      if (r.custom) p.lines.push({ name: r.name, qty: r.qty, id: r.key, mode: 'custom', cost: r.cost });
      else if (r.code === 'PNT') {
        textLine(p, 'paint:walls', { name: 'הכנת הקירות וצביעה', qty: 1, unit: 'חדר' }); textLine(p, 'paint:art', { name: 'איורי קיר', qty: 1, unit: 'חדר' });
        bom(items).filter(function (b) { return CATALOG[b.code].inPaint; }).forEach(function (b) { textLine(p, b.key, { name: clientName(b), size: clientSize(b), qty: b.qty }); });
      } else if (r.code === 'SFT') {
        bom(items).filter(function (b) { return b.comfort; }).forEach(function (b) { textLine(p, b.key, { name: clientName(b), size: clientSize(b), qty: b.qty }); });
      } else if (r.breakdown) {
        if (r.code === 'TLS') p.name = r.kitName;
        r.breakdown.forEach(function (b, i) { p.lines.push({ name: (r.code === 'PRN' && !i ? 'מדפסת תלת-ממד ' : '') + cleanName(b.name), qty: b.qty, id: r.code === 'TLS' ? b.id : i ? '' : r.key, mode: r.code === 'TLS' ? 'kit' : i ? '' : 'row', fixed: r.code !== 'TLS', cost: r.code === 'TLS' ? b.unit : undefined, planQty: b.baseQty }); });
      } else if (r.code === 'INS') p.lines.push({ name: 'הרכבה והתקנה בחדר', qty: 1, id: r.key, mode: 'row', fixed: true });
      else if (r.code === 'DLV') p.lines.push({ name: has('INS') ? r.name.replace('הובלה והתקנה', 'הובלה') : r.name, qty: 1, id: r.key, mode: 'row', fixed: true });
      else p.lines.push({ name: clientName(r) + (CATALOG[r.code] && CATALOG[r.code].type === 'printer' && !has('PRN') ? ' (המדפסת עצמה לא כלולה)' : ''), size: clientSize(r), qty: r.qty, id: r.key, mode: 'row', fixed: !!r.addon, planQty: r.planQty });
    });
    (pr.removed || []).forEach(function (r) { off.push({ pkg: packageOf(r), id: r.key, mode: r.custom ? 'custom' : 'row', name: r.custom ? r.name : r.code === 'INS' ? 'הרכבה והתקנה בחדר' : r.code === 'PNT' ? PACKAGES.paint : r.code === 'SFT' ? PACKAGES.soft : r.code === 'DLV' ? 'הובלה' : r.code === 'PRN' ? 'מדפסת תלת-ממד' : clientName(r) }); });
    if (by.install && !has('DLV')) by.install.name = 'התקנה';
    var list = Object.keys(PACKAGES).filter(function (k) { return by[k]; }).map(function (k) {
      var p = by[k], man = prices[k] != null && prices[k] !== '';
      p.calc = Math.round(p.calc); p.manual = man; p.price = man ? Number(prices[k]) : p.calc;
      p.moved = man && base[k] != null && base[k] !== p.calc ? base[k] : null; // המחיר המחושב השתנה מאז שנקבע מחיר ידני
      return p;
    });
    (q.extras || []).forEach(function (x) {
      list.push({ key: x.id, extra: true, name: x.name || '', lines: String(x.desc || '').split('\n').map(function (t) { return t.trim(); }).filter(Boolean).map(function (t) { return { name: t, qty: null }; }), calc: null, cost: Number(x.cost) || 0, price: Number(x.price) || 0, manual: true, moved: null, missing: [] });
    });
    var costSum = Math.round(list.reduce(function (a, p) { return a + p.cost; }, 0)); // עיגול פעם אחת, כדי שהסכום יהיה זהה לטבלת המחירים
    list.forEach(function (p) { p.cost = Math.round(p.cost); p.profit = p.price - p.cost; });
    var sum = function (f) { return list.reduce(function (a, p) { return a + p[f]; }, 0); };
    // פריטים שבחדר אבל בלי שום חבילה (למשל פופים בלי שטיח): ההצעה לא מבטיחה אותם
    var orphans = has('SFT') ? [] : bom(items).filter(function (b) { return b.comfort; });
    if (!has('PNT')) orphans = orphans.concat(bom(items).filter(function (b) { return CATALOG[b.code].inPaint && !has(b.code); }));
    return { packages: list, off: off, total: sum('price'), cost: costSum, profit: sum('price') - costSum, missing: list.reduce(function (a, p) { return a.concat(p.missing); }, []), orphans: orphans.map(clientName) };
  }
  // מה שיוצא במסמך ללקוח: רק שם, מחיר ופירוט. בלי עלות, רווח או מחיר מחושב
  function clientQuote(qp) {
    return { total: qp.total, packages: qp.packages.filter(function (p) { return p.name; }).map(function (p) { return { key: p.extra ? 'extra' : p.key, name: p.name, price: p.price, lines: p.lines.map(function (l) { return { name: l.name, size: l.size || '', qty: l.qty, unit: l.unit || '' }; }) }; }) };
  }

  /* ---------- מה באמת נכנס: הערות כשל מהסידור, וחלופות שכן נכנסות (אייל 23.12) ---------- */
  var UNMET_RE = /^(נכנסו רק|לא נמצא|אין מקום|אין מספיק|אין בקיר|הקיר המרכזי קצר|נכנסו \d+ שורות)/;
  function unmetNotes(notes) { return (notes || []).filter(function (n) { return UNMET_RE.test(n); }); }
  function chairCount(items) { return items.filter(function (i) { return CATALOG[i.code] && CATALOG[i.code].type === 'chair'; }).length; }
  /* כשלא כל שולחנות הישיבה נכנסו: מנסה שינויים קטנים בהגדרות ומחזיר את אלה שבהם הכל נכנס, עם מספר הכיסאות.
     lay = פונקציית הסידור (ברירת מחדל autoLayout, מהירה). base = תוצאת הסידור הנוכחית אם כבר חושבה */
  function fitAlternatives(room, prefs, base, lay) {
    lay = lay || autoLayout; prefs = prefs || {};
    base = base && base.seating ? base : lay(room, prefs);
    var s = base.seating || { missing: [] }, out = { missing: s.missing.length, wanted: s.wanted, placed: s.placed, chairs: chairCount(base.items), alts: [] };
    if (!s.missing.length) return out;
    var tries = [], cpr = prefs.chairsPerRound || 6;
    for (var n = cpr - 1; n >= 4; n--) tries.push({ label: n + ' כיסאות לכל שולחן עגול במקום ' + cpr, patch: { chairsPerRound: n }, one: 'cpr' });
    if (prefs.softCorner) tries.push({ label: 'בלי פינה רכה', patch: { softCorner: false } });
    if (prefs.cart) tries.push({ label: 'בלי עגלת כלים', patch: { cart: false } });
    if (prefs.seating !== 'benchRows') tries.push({ label: 'שורות של שולחנות נגרים עם כיסאות משני הצדדים, במקום שולחנות עגולים', patch: { seating: 'benchRows', roundTables: 0 } });
    var gotCpr = false;
    tries.forEach(function (t) {
      if (t.one === 'cpr' && gotCpr) return;
      var L = lay(room, Object.assign({}, prefs, t.patch)), ss = L.seating || { missing: [] }, ch = chairCount(L.items);
      if (ss.missing.length) return;
      if (t.patch.seating === 'benchRows' && ch <= out.chairs) return;
      if (t.one === 'cpr') gotCpr = true;
      out.alts.push({ label: t.label, patch: t.patch, tables: ss.placed, chairs: ch });
    });
    return out;
  }

  /* ---------- עיצוב בטקסט: פעולות מובנות שה-AI מחזיר, מוגבלות לקטלוג, לחוקים ולבנק החומרים ---------- */
  // בנק הצבעים: צבעי הלוגו המעומעמים + ניטרליים (מספריית ה-CNC והאפיון)
  var PALETTE = { white: ['#f6f1e9', 'לבן חם'], cream: ['#f3e6d2', 'קרם'], grey: ['#d9d6cf', 'אפור בהיר'], teal: ['#8fbfb8', 'טורקיז מעומעם'], tealDeep: ['#5e9e9c', 'טורקיז עמוק'],
    red: ['#c46a55', 'אדום מעומעם'], pink: ['#c56b8e', 'ורוד מעומעם'], yellow: ['#d8b062', 'צהוב מעומעם'], blue: ['#4d6c9c', 'כחול מעומעם'], sand: ['#e4d3b4', 'חול'], birch: ['#e9d3b0', 'בירץ׳'],
    navy: ['#46607f', 'כחול לילה'], forest: ['#6f8a6a', 'ירוק יער'], coral: ['#d9806a', 'אלמוג'], sky: ['#bcd3dd', 'תכלת רך'], mustard: ['#dcae55', 'חרדל'], terracotta: ['#d08a62', 'טרקוטה'], sage: ['#b7c39c', 'ירוק מרווה רך'], peach: ['#edb083', 'אפרסק'],
    skyBlue: ['#8cc6e3', 'תכלת שמיים'], butter: ['#f5dd90', 'צהוב חמאה'], mint: ['#a8dbc2', 'מנטה'], clay: ['#c9785f', 'ורוד חימר'], blush: ['#f0cdbd', 'ורוד אפרסק'], haze: ['#7fa9a3', 'כחול-ירוק מאובק'], honey: ['#e6b85c', 'דבש'], offwhite: ['#f5f2eb', 'לבן שבור'], charcoal: ['#4a4643', 'פחם חם'], olive: ['#5c6844', 'ירוק זית'], dustBlue: ['#6d8ba0', 'כחול מאובק'], warmSand: ['#e2c9a0', 'חול חם'], concrete: ['#bdbbb6', 'אפור בטון'], graphite: ['#6c6f72', 'גרפיט'] };
  var FLOORS = { terrazzo: ['#d3c4a8', 'טרצו מנוקד (בלטות)'], tile: ['#d9d6cf', 'אריחים אפורים (קיים)'], wood: ['#c9a87c', 'פרקט עץ בהיר'], vinyl: ['#b8c4c2', 'PVC אפור-ירוק'], rubber: ['#7a8b99', 'גומי כחול-אפור'] };
  // אייל 24.12: "תעבור לטרקוטה וירוק רך": קיר הכוח טרקוטה, קיר הפינה הרכה ירוק מרווה, שאר הקירות קרם, פרקט עץ בהיר
  var LOOK_DEFAULT = { wall: 'cream', central: 'terracotta', accentWall: 'auto', accent: 'sage', floor: 'wood' };
  /* פלטות לבחירה בשלב התלת-ממד (אייל 24.12): צובעות קירות, שטיח, פופים וציור קיר. הרצפה והרהיטים לא משתנים.
     rug = [חוץ, פנים], lego = השטיח שמתחת לשולחן הלגו, mural = שלוש הקשתות */
  var THEMES = [
    { id: 'terracotta', name: 'טרקוטה וירוק רך', stages: ['gan', 'elementary'], look: { wall: 'cream', central: 'terracotta', accentWall: 'auto', accent: 'sage' }, rug: ['#f7e3c8', '#dda63a'], lego: '#657f7a', poufs: ['#d89f1d', '#808a5f', '#c08a78', '#9d562c', '#4a707a'], mural: ['#e3a63c', '#edb083', '#f7e3c8'] },
    { id: 'sea', name: 'ים וחול', stages: ['elementary'], look: { wall: 'white', central: 'tealDeep', accentWall: 'auto', accent: 'sand' }, rug: ['#e9f0ec', '#5e9e9c'], lego: '#4d6c9c', poufs: ['#5e9e9c', '#d9806a', '#dcae55', '#4d6c9c', '#8fbfb8'], mural: ['#5e9e9c', '#8fbfb8', '#f6f1e9'] },
    { id: 'night', name: 'כחול לילה וחרדל', stages: ['elementary'], look: { wall: 'cream', central: 'navy', accentWall: 'auto', accent: 'mustard' }, rug: ['#f1e7d6', '#46607f'], lego: '#46607f', poufs: ['#dcae55', '#46607f', '#c46a55', '#8fa6bd', '#e4d3b4'], mural: ['#46607f', '#c46a55', '#f3e6d2'] },
    { id: 'forest', name: 'יער ואפרסק', stages: ['elementary'], look: { wall: 'white', central: 'forest', accentWall: 'auto', accent: 'peach' }, rug: ['#f3ead8', '#6f8a6a'], lego: '#a3b18a', poufs: ['#6f8a6a', '#edb083', '#b7c39c', '#b4654a', '#dcae55'], mural: ['#6f8a6a', '#b7c39c', '#f6f1e9'] },
    { id: 'coral', name: 'אלמוג ותכלת', stages: ['gan'], look: { wall: 'white', central: 'coral', accentWall: 'auto', accent: 'sky' }, rug: ['#f7efe4', '#d9806a'], lego: '#8fb3c4', poufs: ['#d9806a', '#8fb3c4', '#dcae55', '#5e9e9c', '#eab6a4'], mural: ['#d9806a', '#dcae55', '#f6f1e9'] },
    { id: 'berry', name: 'ורוד וטורקיז', stages: ['gan'], look: { wall: 'cream', central: 'pink', accentWall: 'auto', accent: 'teal' }, rug: ['#f5e8e2', '#c56b8e'], lego: '#5e9e9c', poufs: ['#c56b8e', '#5e9e9c', '#dcae55', '#8d5a7b', '#e6b3c3'], mural: ['#c56b8e', '#dcae55', '#f3e6d2'] },
    // פלטות לפי שכבת גיל (אייל 29.12): בגן צבעים ילדותיים, ביסודי גוונים רכים ובוגרים יותר, בתיכון בסיס מאופק. bins = קופסאות הכוורת
    { id: 'sky', name: 'שמיים, מנטה ואלמוג', only: true, bright: 0.26, stages: ['gan'], look: { wall: 'offwhite', central: 'skyBlue', accentWall: 'auto', accent: 'butter' }, rug: ['#f5dd90', '#a8dbc2'], lego: '#a8dbc2', poufs: ['#ee8d79', '#6fb7dc', '#f2c84b', '#8fd0b0', '#f3a7b5'], mural: ['#a8dbc2', '#ee8d79', '#fff6df'], bins: ['#ee8d79', '#f2c84b', '#8fd0b0', '#6fb7dc', '#fff6df'], hills: ['#a8d5ae', '#f3cf6b', '#ee8d79'] },
    { id: 'clay', name: 'ורוד חימר, חרדל וזית', only: true, bright: 0.22, stages: ['gan'], look: { wall: 'cream', central: 'clay', accentWall: 'auto', accent: 'blush' }, rug: ['#e3b45c', '#f3dfb6'], lego: '#e3b45c', poufs: ['#e0b252', '#d58a86', '#7d8260', '#edc3b4', '#c9785f'], mural: ['#e0b252', '#c9785f', '#f6efe2'], bins: ['#e0b252', '#d58a86', '#7d8260', '#d9b98c', '#f6efe2'] },
    { id: 'haze', name: 'כחול מאובק, דבש ואפרסק', only: true, stages: ['elementary'], look: { wall: 'cream', central: 'haze', accentWall: 'auto', accent: 'honey' }, rug: ['#f6efe2', '#7fa9a3'], lego: '#7fa9a3', poufs: ['#e6b85c', '#7fa9a3', '#d9947a', '#b9cfca', '#f0d9b0'], mural: ['#7fa9a3', '#d9947a', '#f6efe2'], bins: ['#7fa9a3', '#e6b85c', '#d9947a', '#f6efe2', '#b9cfca'] },
    // תיכון (אייל 29.12, אחרי ההדמיה): בסיס מאופק וצבע אחד נעים, לא שחור. letters = צבע הכותרת, neutral = איורים ושרטוטים באפור, one = הצבע היחיד, להדמיה
    { id: 'ember', name: 'כתום ופחם', only: true, neutral: true, letters: '#ee7f2d', one: 'warm orange (#ee7f2d) on the storage boxes and a few tool handles', stages: ['high'], look: { wall: 'offwhite', central: 'charcoal', accentWall: 'auto', accent: 'peach' }, rug: ['#cfcac2', '#8a857f'], lego: '#8a857f', poufs: ['#ee7f2d', '#cfcac2', '#8a857f', '#f3b283', '#4a4643'], mural: ['#ee7f2d', '#cfcac2', '#f5f2eb'], bins: ['#ee7f2d', '#4a4643', '#cfcac2', '#ee7f2d', '#8a857f'] },
    { id: 'olive', name: 'ירוק זית וחול', only: true, neutral: true, one: 'muted olive green (#5c6844) with sand', stages: ['high'], look: { wall: 'cream', central: 'olive', accentWall: 'auto', accent: 'warmSand' }, rug: ['#e9dfca', '#5c6844'], lego: '#5c6844', poufs: ['#5c6844', '#d8c6a5', '#97a285', '#efe5d0', '#a9896a'], mural: ['#5c6844', '#d8c6a5', '#f6efe2'], bins: ['#5c6844', '#d8c6a5', '#97a285', '#efe5d0', '#5c6844'] },
    { id: 'steel', name: 'כחול מאובק ובטון', only: true, neutral: true, one: 'dusty blue (#6d8ba0) with warm sand', stages: ['high'], look: { wall: 'offwhite', central: 'dustBlue', accentWall: 'auto', accent: 'warmSand' }, rug: ['#dfe3e4', '#6d8ba0'], lego: '#6d8ba0', poufs: ['#6d8ba0', '#cfcac2', '#a9bccb', '#f5f2eb', '#8a857f'], mural: ['#6d8ba0', '#cfcac2', '#f5f2eb'], bins: ['#6d8ba0', '#cfcac2', '#a9bccb', '#6d8ba0', '#f5f2eb'] },
    { id: 'concrete', name: 'בטון ועץ', only: true, neutral: true, stages: ['high'], look: { wall: 'grey', central: 'graphite', accentWall: 'auto', accent: 'concrete' }, rug: ['#d9d6cf', '#6c6f72'], lego: '#6c6f72', poufs: ['#6c6f72', '#bdbbb6', '#3b3e41', '#8b8e90', '#d9d6cf'], mural: ['#8b8e90', '#bdbbb6', '#f5f2eb'], bins: ['#6c6f72', '#bdbbb6', '#3b3e41', '#d9d6cf', '#8b8e90'] }
  ];
  function themeOf(look) { var id = look && look.theme; return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0]; }
  var LOOK_OLD_DEFAULT = { wall: 'white', central: 'teal', accentWall: null, accent: 'yellow', floor: 'tile' };
  /* קיר ההדגשה 'auto': הקיר הקרוב לפינה הרכה (שטיח), ואם אין, קיר צמוד לקיר הכוח */
  /* הקיר שעליו מצוירות הקשתות שמאחורי הפינה הרכה, או null. בפינה פתוחה רק אם השטיח צמוד לקיר, ואף פעם לא על מחיצה נמוכה */
  function archWall(room, items, look, centralWall) {
    var rug = (items || []).filter(function (o) { return o.id === 'rug'; })[0], w = rug && accentWallOf(room, items, centralWall, look);
    if (!w || (isCorner(room) && rug.wall !== w) || (room.openings || []).some(function (o) { return o.wall === w && o.type === 'low'; })) return null;
    return w;
  }
  function accentWallOf(room, items, centralWall, look) {
    var l = lookOf(look); if (l.accentWall !== 'auto') return isOpen(room, l.accentWall) ? null : l.accentWall;
    if (isCorner(room)) { var lw = (items || []).filter(function (o) { return o.id === 'shelf'; })[0]; return lw && lw.wall && lw.wall !== centralWall ? lw.wall : WALLS.filter(function (w) { return w !== centralWall && !isOpen(room, w); })[0] || null; }
    var rug = (items || []).filter(function (o) { return o.id === 'rug' || (CATALOG[o.code] && CATALOG[o.code].type === 'rug'); })[0]
      || (items || []).filter(function (o) { return o.code === 'LG1'; })[0]; // בלי שטיח עגול: הקיר הקרוב לפינת הלגו
    if (rug && room) {
      var d = { S: rug.y, N: room.W - rug.y, W: rug.x, E: room.L - rug.x };
      var w = Object.keys(d).filter(function (k) { return k !== centralWall; }).sort(function (a, b) { return d[a] - d[b]; })[0];
      if (w) return w;
    }
    if (themeOf(look).neutral) return ({ N: 'S', S: 'N', E: 'W', W: 'E' })[centralWall] || 'S'; // תיכון, בלי פינה רכה: קיר המשפטים שמול קיר הכוח
    return ({ N: 'W', S: 'E', E: 'N', W: 'S' })[centralWall] || 'W';
  }
  var PREF_KEYS = { seating: ['zones', 'auto', 'power', 'round', 'benchRows', 'young'], stage: ['gan', 'elementary', 'high'], corner: ['both', 'shade', 'lego', 'none'], printers: 'int', middle: ['auto', 'round', 'square', 'bench', 'heavy', 'pro'], benchRows: 'int', benchesPerRow: 'int', chairsPerSide: 'int', roundTables: 'int', chairsPerRound: 'int', benchChairs: 'int', roundCode: ['3.1', '3.2', '3.3'], chairCode: ['4.1', '4.2', 'Y8'], age: ['young', 'older', 'teen'], softCorner: 'bool', cart: 'bool', panelFull: 'bool', fill: 'bool' };
  function lookOf(look) { return Object.assign({}, LOOK_DEFAULT, look || {}); }
  function applyDesignOps(state, ops) {
    // state: { items, prefs, look, material, notes }. מחזיר state חדש + מה בוצע/נדחה. סידור מחדש נעשה אחר כך בצד הלקוח
    var st = { items: state.items.slice(), prefs: Object.assign({ extras: [], sizes: {} }, state.prefs), look: lookOf(state.look), material: state.material || 'birch', notes: state.notes || '' };
    st.prefs.extras = (st.prefs.extras || []).slice(); st.prefs.sizes = Object.assign({}, st.prefs.sizes);
    var applied = [], rejected = [], relayout = false;
    (ops || []).forEach(function (o) {
      try {
        if (o.op === 'add') {
          var c = CATALOG[o.code]; if (!c) throw 'קוד לא בקטלוג: ' + o.code;
          if (['bench', 'panel'].indexOf(c.type) >= 0 && !c.extra) throw c.name + ': הקיר המרכזי נקבע לפי התקן, לא מוסיפים ידנית';
          if (c.type === 'round') { st.prefs.roundTables = (st.prefs.roundTables != null ? st.prefs.roundTables : st.items.filter(function (i) { return CATALOG[i.code] && CATALOG[i.code].type === 'round'; }).length) + (o.qty || 1); st.prefs.roundCode = o.code; }
          else for (var q = 0; q < Math.min(o.qty || 1, 10); q++) st.prefs.extras.push(o.code);
          if (c.scales && o.size && c.scales[o.size]) st.prefs.sizes[o.code] = o.size;
          applied.push('נוסף: ' + (o.qty > 1 ? o.qty + '× ' : '') + c.name + (o.size ? ' (' + o.size + ')' : '')); relayout = true;
        } else if (o.op === 'remove') {
          var c2 = CATALOG[o.code]; if (!c2) throw 'קוד לא בקטלוג: ' + o.code;
          if (c2.type === 'bench' || (c2.type === 'panel' && !c2.extra)) throw 'שולחן הנגרים ולוח התלייה הם חובה לפי התקן';
          if (c2.type === 'round') st.prefs.roundTables = Math.max(0, (st.prefs.roundTables != null ? st.prefs.roundTables : st.items.filter(function (i) { return i.code === o.code; }).length) - (o.qty || 99));
          var n = o.qty || 99; st.prefs.extras = st.prefs.extras.filter(function (x) { if (x === o.code && n > 0) { n--; return false; } return true; });
          if (c2.type === 'cart') st.prefs.cart = false;
          if (c2.type === 'rug' || c2.type === 'pouf') st.prefs.softCorner = false;
          if (c2.type === 'shade' && st.prefs.stage === 'gan') st.prefs.corner = 'lego';
          applied.push('הוסר: ' + c2.name); relayout = true;
        } else if (o.op === 'pref') {
          var t = PREF_KEYS[o.key]; if (!t) throw 'הגדרה לא מוכרת: ' + o.key;
          var v = t === 'int' ? Math.max(0, Math.min(12, parseInt(o.value, 10) || 0)) : t === 'bool' ? !!o.value : (t.indexOf(String(o.value)) >= 0 ? String(o.value) : null);
          if (v === null) throw 'ערך לא חוקי ל-' + o.key;
          if (o.key === 'stage') { st.prefs = stagePrefs(st.prefs, v); st.look = stageLook(st.look, v); } else st.prefs[o.key] = v;
          applied.push(o.key === 'stage' ? 'שכבת גיל: ' + STAGES[v].name : 'הגדרה: ' + o.key + ' = ' + v); relayout = true;
        } else if (o.op === 'look') {
          if (o.key === 'theme') { var th = THEMES.filter(function (t) { return t.id === o.value; })[0]; if (!th) throw 'פלטה לא מוכרת: ' + o.value; Object.assign(st.look, th.look, { theme: th.id }); applied.push('פלטה: ' + th.name); }
          else if (o.key === 'floor') { if (!FLOORS[o.value]) throw 'רצפה לא בבנק החומרים: ' + o.value; st.look.floor = o.value; applied.push('רצפה: ' + FLOORS[o.value][1]); }
          else if (o.key === 'accentWall') { if (o.value && o.value !== 'auto' && WALLS.indexOf(o.value) < 0) throw 'קיר לא מוכר: ' + o.value; st.look.accentWall = o.value || null; applied.push(o.value ? 'קיר הדגשה: ' + WALL_NAMES[o.value] : 'בלי קיר הדגשה'); }
          else if (['wall', 'central', 'accent'].indexOf(o.key) >= 0) { if (!PALETTE[o.value]) throw 'צבע לא בבנק החומרים: ' + o.value; st.look[o.key] = o.value; applied.push({ wall: 'צבע קירות', central: 'צבע הקיר המרכזי', accent: 'צבע קיר ההדגשה' }[o.key] + ': ' + PALETTE[o.value][1]); }
          else throw 'מאפיין עיצוב לא מוכר: ' + o.key;
        } else if (o.op === 'material') {
          if (!MATERIALS[o.value]) throw 'חומר לא מוכר: ' + o.value; st.material = o.value; applied.push('חומר נגרות: ' + MATERIALS[o.value]);
        } else if (o.op === 'note') {
          var txt = String(o.text || '').slice(0, 300); if (!txt) throw 'הערה ריקה';
          st.notes = (st.notes ? st.notes + '; ' : '') + txt; applied.push('הערת עיצוב להדמיה: ' + txt);
        } else throw 'פעולה לא מוכרת: ' + o.op;
      } catch (e) { rejected.push(typeof e === 'string' ? e : (e && e.message) || String(e)); }
    });
    return { state: st, applied: applied, rejected: rejected, relayout: relayout };
  }
  /* view = מה שהמצלמה רואה (scene.view). אז כל קיר מתואר לפי מקומו בתמונה; "קיר דרומי" לא אומר למודל כלום, והוא צבע קיר לא נכון */
  /* הצד הפתוח, לפי מקומו בתמונה (אייל 2.1.2027: "כל הצד הימני פתוח, אבל לא רואים את זה בהדמיה") */
  function openText(room, view, cut) {
    if (cut) return 'The sides with no wall, and the gaps in the walls, are open: past them there is only the plain light background of the cutaway, with no other room, no floor and no furniture. '; // במבט מלמעלה לא מצויר המשך הגן, ואסור לתאר אותו
    var at = view && view.open ? Object.keys(view.open) : []; if (!at.length) return 'Outside the front there is only a plain, softly lit floor, with no furniture. ';
    return at.map(function (w) {
      var low = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'low'; }), full = (room.openings || []).some(function (o) { return o.wall === w && o.type === 'wall'; }), s = view.open[w] === 'far' ? 'The FAR side' : 'The ' + view.open[w].toUpperCase() + ' side';
      return s + ' of this space is OPEN, there is no wall there: ' + (low && full ? 'only the pieces that are drawn stand on it (a full-height wall piece, or the half wall), and past their ends' : low ? 'only the half wall stands on it, and above and past the half wall' : 'past the end of the wall') + ' one looks straight through into the large kindergarten room behind, clearly several metres deeper: its floor continues, and its own far wall with wide windows is further away, slightly darker and softly out of focus, without furniture. ' + (adjacent(w).some(function (a) { return (room.openings || []).some(function (o) { return o.wall === a && o.type === 'window'; }); }) ? 'The window wall runs straight on past the open side and has another window there, as drawn. ' : '') + 'The edge where the wall of this space ends must be clearly visible, and that far wall must never read as a wall of this space. ';
    }).join('');
  }
  function passText(room, view, cut) {
    var ps = (room.openings || []).filter(function (o) { return isPass(o) && (!view || !view.passes || view.passes[o.wall]); }); if (!ps.length) return '';
    return ps.map(function (o) { var s = view && view.passes && view.passes[o.wall]; return 'In the ' + (s ? s + ' ' : '') + 'wall there is an OPEN PASSAGE exactly as drawn, about ' + o.width.toFixed(1) + ' m wide, from the floor to the ceiling: a plain gap in the wall with no door, no door frame, no curtain and no arch. ' + (cut ? '' : 'The same floor continues through it into the kindergarten. ') + 'Keep it open and empty, and never close it with a wall. '; }).join('');
  }
  function lookPrompt(look, room, items, view) {
    var l = lookOf(look), cw = view && view.centralWall || null; if (!cw) { var bn = (items || []).filter(function (o) { return o.id === 'bench'; })[0]; cw = bn && room ? wallOfFloorItem(room, bn) : null; }
    if (view && view.accentWall) l.accentWall = view.accentWall; else if (l.accentWall === 'auto') l.accentWall = accentWallOf(room, items, cw, l);
    var c = function (k) { return PALETTE[l[k]] ? PALETTE[l[k]][0] + ' (' + l[k] + ')' : l[k]; };
    var floor = '. Floor: ', floorText = function () { return ({ terrazzo: 'the existing speckled terrazzo tile floor, ' + Math.round((room && room.tile || 0.3) * 100) + ' cm square cream tiles with small brown, grey and white stone chips and thin grout lines, matte, no wood flooring', tile: 'light grey ceramic floor tiles', wood: 'light oak parquet', vinyl: 'grey-green vinyl', rubber: 'blue-grey rubber flooring' }[l.floor] || l.floor) + (FLOORS[l.floor] ? ' ' + FLOORS[l.floor][0] : '') + '.'; };
    if (view) {
      var ws = Object.keys(view.walls).sort(function (a, b) { return view.walls[a].u - view.walls[b].u; });
      var where = function (i) { return ws.length === 1 ? 'the wall in view' : i === 0 ? 'the wall on the left' : i === ws.length - 1 ? 'the wall on the right' : 'the back wall in the middle'; };
      return (ws.length ? 'Wall colours, keep each wall exactly in its own colour: ' : 'Wall colours exactly as drawn') + ws.map(function (w, i) { return where(i) + ' ' + c(w === cw ? 'central' : w === l.accentWall ? 'accent' : 'wall'); }).join(', ') + floor + floorText();
    }
    return 'Wall colours: walls ' + c('wall') + ', central wall behind the workbench ' + c('central') + (l.accentWall ? ', accent wall (' + l.accentWall + ' side) ' + c('accent') : '') + floor + floorText();
  }

  /* שלט קבוע (אייל 13.12): "מרחב המייקרים" (T01) תמיד מעל לוח הבירץ' הראשי, ומשני צדדיו מוטיבים של מייקרים
     (גלגלי שיניים D01 ופטיש D03, גודל S). מוסיף רק מה שחסר, לא מזיז שום דבר קיים */
  function ensureTitleSign(room, items) {
    var panel = items.filter(function (o) { return o.id === 'panel'; })[0];
    if (!panel || !CATALOG.T01) return [];
    var added = [], ps = itemSize(panel), pz = panel.z != null ? panel.z : RULES.panelBottom, wall = panel.wall;
    var along = function (o) { return wall === 'S' || wall === 'N' ? o.x : o.y; };
    var wallLen = wall === 'S' || wall === 'N' ? room.L : room.W;
    var title = items.filter(function (o) { return o.code === 'T01'; })[0];
    var p2 = items.filter(function (o) { return o.id === 'panelB'; })[0], tmid = p2 ? (along(panel) + along(p2)) / 2 : along(panel); // קיר כוח: באמצע בין שני הלוחות
    if (!title) {
      var tc = CATALOG.T01, ts = room.H && room.H < 2.6 || ps.w < CATALOG.T01.w ? 'S' : 'M', tsc = tc.scales[ts] || 1;
      var tp = onWall(room, wall, tmid, tc.d);
      title = { id: 'ttl', code: 'T01', x: round2(tp.x), y: round2(tp.y), rot: tp.rot, wall: wall, z: round2(pz + ps.h + 0.12), w: round2(tc.w * tsc), h: round2(tc.h * tsc), size: ts };
      items.push(title); added.push(title);
    }
    var tt = along(title), tw = title.w || CATALOG.T01.w, tz = title.z != null ? title.z : pz + ps.h + 0.12, th = title.h || CATALOG.T01.h;
    var ops = (room.openings || []).filter(function (o) { return o.wall === wall; });
    var used = { '-1': tw / 2, '1': tw / 2 }; // כמה מקום כבר תפוס מכל צד של הכותרת
    RULES.titleMotifs.forEach(function (m) {
      var code = m[0], c0 = CATALOG[code]; if (!c0) return;
      var sc = c0.scales[m[1]] || 1, w = round2(c0.w * sc), h = round2(c0.h * sc);
      var t = tt + m[2] * (used[m[2]] + 0.12 + w / 2), z = round2(tz + th / 2 - h / 2);
      used[m[2]] += 0.12 + w;
      if (items.some(function (o) { return o.code === code && o.wall === wall && Math.abs(along(o) - tt) < used[m[2]] + 0.6; })) return;
      if (t - w / 2 < 0.05 || t + w / 2 > wallLen - 0.05) return;
      if (room.H && z + h > room.H - 0.05) z = round2(room.H - 0.05 - h);
      var hit = ops.some(function (o) { var o0 = o.offset, o1 = o.offset + o.width, s0 = o.sill || 0, s1 = s0 + (o.height || 0); return t + w / 2 > o0 && t - w / 2 < o1 && z + h > s0 && z < s1; });
      if (hit) return;
      var q = onWall(room, wall, t, c0.d);
      var it = { id: 'ttl-' + code, code: code, x: round2(q.x), y: round2(q.y), rot: q.rot, wall: wall, z: z, w: w, h: h, size: m[1] };
      items.push(it); added.push(it);
    });
    return added;
  }

  /* לוח הכלים מסודר בקבוצות (אייל 13.12): כל סוג כלי במקום אחד, עם מסגרת ושם. band: top=למבוגר, mid=ציוד מגן, low=לילדים ליד שולחן העבודה */
  // לוח כלים מלא ועשיר (אייל 23.12: "ההדמיה מוכרת את החלל"), מכלי חבילת הכלים בלבד, מקובצים לפי סוג (אייל 13.12)
  var PEG_GROUPS = {
    main: [
      { key: 'drills', he: 'מקדחות · מבוגר בלבד', n: 2, band: 'top' },
      { key: 'saws', he: 'מסורים · מבוגר', n: 3, band: 'top' },
      { key: 'measure', he: 'מדידה', n: 4, band: 'top' },
      { key: 'glasses', he: 'משקפי מגן', n: 6, band: 'mid' },
      { key: 'earmuffs', he: 'אוזניות', n: 6, band: 'mid' },
      { key: 'scissors', he: 'מספריים', n: 4, band: 'mid' },
      { key: 'screwdrivers', he: 'מברגים', n: 8, band: 'low' },
      { key: 'hammers', he: 'פטישים', n: 4, band: 'low' },
      { key: 'pliers', he: 'צבתות וקאטרים', n: 5, band: 'low' },
      { key: 'files', he: 'פצירות', n: 4, band: 'low' }
    ],
    side: [
      { key: 'measure', he: 'זוויתנים', n: 2, band: 'top' },
      { key: 'clamps', he: 'מלחציים', n: 4, band: 'mid' },
      { key: 'pliers', he: 'צבתות', n: 3, band: 'low' }
    ]
  };

  /* לוח הכלים בגן (אייל 30.12: ערכה "שתתאים לתקני הבטיחות והעבודה"): מצויר מהערכה עצמה, כדי שהלקוח יראה בדיוק מה הוא מקבל.
     כלים לצוות בלבד לא על הלוח: הם בארגז מחוץ להישג יד. כלי שנוסף לערכה ביד מופיע גם על הלוח. [מזהה, ציור, שם, גובה] */
  var PEG_GAN = [
    ['gdrill', 'handdrill', 'מקדחת יד', 'top'], ['gsaw', 'coping', 'מסור קטן · עם מבוגר', 'top'], ['saw', 'saws', 'מסור יד · מבוגר', 'top'], ['tape', 'tape', 'מטר', 'top'], ['square', 'measure', 'זוויתנים', 'top'],
    ['ggoggles', 'glasses', 'משקפי מגן', 'mid'], ['ears', 'earmuffs', 'אוזניות', 'mid'], ['gscissors', 'kidscissors', 'מספריים בקצה מעוגל', 'mid'], ['scissors', 'scissors', 'מספריים', 'mid'],
    ['gdriver', 'stubby', 'מברגים קצרים', 'low'], ['driver', 'screwdrivers', 'מברגים', 'low'], ['ghammer', 'kidhammer', 'פטישים קטנים', 'low'], ['clamp', 'clamps', 'כליבות', 'low'], ['gsand', 'sand', 'נייר שיוף', 'low'], ['pliers', 'pliers', 'צבתות', 'low'], ['file', 'files', 'פצירות', 'low']
  ];
  // o = { stage, tier, age, edits, off }. ערכת גן בלבד; בשאר החדרים הלוח כמו שהיה
  function pegGroups(o) {
    if (!o || o.stage !== 'gan' || o.tier !== 'age' || o.off) return PEG_GROUPS;
    var q = {}; toolsKit({ tier: 'age', age: o.age, stage: 'gan', edits: o.edits }).rows.forEach(function (x) { q[x.id] = x.qty; });
    return { gan: true, main: PEG_GAN.filter(function (g) { return q[g[0]]; }).map(function (g) { return { key: g[1], he: g[2], n: Math.min(q[g[0]], 12), band: g[3] }; }), side: [] };
  }

  /* ---------- פרומפט להדמיה: ה-AI מלביש בלבד ----------
     קצר ומחייב: "רק חומרים ותאורה". רשימות פריטים ארוכות גרמו למודל לצייר מחדש את החדר (13.12) */
  /* ההדמיה הכוללת (אייל 30.12: "הדמייה כוללת שהיא המשך של התמונות הקיימות") */
  function overviewText(o) {
    return 'This is the OVERALL VIEW of the whole space, the last picture of a set.' + (o.overview === 'cut' ? ' It is an architectural cutaway seen from above: the near walls and the ceiling are deliberately removed, so everything is visible at once. Do not add them back. A low light kerb on the floor marks where a removed wall stands: keep it exactly as drawn, low, and with its gaps. Outside the room there is only a plain, soft, light background.' : '') +
      (o.matched ? ' The last ' + (o.matched > 1 ? o.matched + ' reference images are finished photographs' : 'reference image is a finished photograph') + ' of this same room from other angles: this picture must look like the same place on the same day.' : '');
  }
  function renderPrompt(room, items, style, look, opts) {
    var th = themeOf(look), teen = items.some(function (i) { return i.seat >= 0.42; }) || (th.neutral && !items.some(function (i) { return i.seat; }));
    var noSigns = !!(opts && opts.signsHidden), view = opts && opts.view;
    /* רק מה שנראה בזווית הזו (אייל 29.12, "מדפים לא קשורים"): כשהפרומפט מנה את כל החדר, המודל צייר בתמונה גם פריטים שנמצאים מאחורי המצלמה */
    if (view) items = items.filter(function (i) { return view.items[i.id]; });
    var island = items.some(function (i) { return /^rb\d+$/.test(i.id || ''); }), plant = items.some(function (i) { return /plant/.test((CATALOG[i.code] || {}).look || ''); });
    var has = function (t) { return items.some(function (i) { return CATALOG[i.code] && CATALOG[i.code].type === t; }); };
    var sup = items.some(function (i) { return CATALOG[i.code] && CATALOG[i.code].supplier; });
    var mats = [
      'all carpentry furniture in light birch plywood (18 mm, clear lacquer) with planed pine frames',
      !items.some(function (i) { return (CATALOG[i.code] || {}).type === 'chair'; }) ? '' : (teen ? 'adult-size' : 'child-size') + ' birch plywood chairs with CNC-cut side frames and a hand-hole in the backrest',
      has('panel') && opts && opts.peg && opts.peg.gan ? 'the birch pegboard as a tidy kindergarten tool board with real depth and soft shadows, holding ONLY the child-safe tools drawn, in the same engraved frames and the same number of each' + (noSigns ? ', the frames carry no names, letters or numbers' : '') + ': small hammers with wooden handles, short stubby screwdrivers, small clamps, child safety glasses, round-tip children\'s scissors, a small coping saw, a hand-crank drill, tape measures and sandpaper. Nothing else hangs on it: no pliers, cutters, files, knives, chisels, power tools or large saws, and empty board stays empty' : '',
      !has('panel') || opts && opts.peg && opts.peg.gan ? '' : 'the birch pegboards as a richly stocked, tidy shadow board, full of real tools with real depth and soft shadows: tools hang in groups exactly as drawn (drills and saws at the top, all safety glasses together, all ear muffs together, measuring tools, scissors, screwdrivers, hammers, pliers and files together), each group inside a thin engraved outline, every hook filled',
      has('heavy') ? 'the large heavy carpentry island tables: thick solid beech tops with visible end grain and rows of round dog holes, massive square solid-wood legs with sturdy lower stretchers, a wooden-jaw vise at each short end' : '',
      has('beechbench') ? 'the professional solid beech workbench: a pale unfinished edge-glued beech top with two rows of round dog holes, two wooden-jaw vises with black metal screws and wooden handles (one on the front at one end, one on the opposite end), trestle legs on floor runners and an open lower shelf' : '',
      has('printer') ? 'the black 3D printer on its birch cabinet' : '',
      has('cabinet') ? 'closed birch cabinets with engraved doors' : '',
      has('bins') ? 'the tall birch cubby unit with transparent clear-plastic pull-out boxes' : '',
      has('shelf') ? 'the cubby bins exactly in the colours drawn; the open cells hold only neatly sorted maker materials (wood pieces, cardboard, small parts boxes), no ornaments' : '',
      has('rug') ? 'a soft round wool rug (' + th.rug[0] + ' with a ' + th.rug[1] + ' inner circle)' + (has('pouf') ? ' with fabric poufs (round and cube) in ' + th.poufs.join(', ') + ', in the colours and places drawn' : '') + (archWall(room, items, look) && (!view || view.walls[archWall(room, items, look)]) ? '; on the wall behind it a painted mural of three overlapping arches in ' + th.mural.join(', ') : '') : '',
      has('shade') ? 'a cosy shade corner: a round tent-like canopy with a striped conical fabric roof in ' + th.poufs[0] + ' and white with a scalloped edge, white side curtains tied back, soft cushions and a small birch crate of picture books, standing over the rug and poufs' : '',
      (th.neutral ? 'restrained, inviting colour scheme: neutral warm greys, white and natural wood' + (th.one ? ' with one accent colour only, ' + th.one : '') + ', no other bright colours, not dominated by black: matte painted walls exactly in the colours given, neutral white light from ' : 'warm, inviting colour scheme: matte painted walls exactly in the colours given, warm white light from ') + (items.some(function (i) { return (CATALOG[i.code] || {}).ceiling; }) ? 'the ceiling lamps drawn' : th.neutral ? 'the slim dark linear LED lamps on the ceiling, exactly as drawn' : opts && opts.photo ? 'daylight and the flat ceiling light panels, only where drawn; no hanging or pendant lamps, the real room has none' : 'the flat ceiling light panels, exactly as drawn; no hanging or pendant lamps'),
      th.hills ? 'a painted mural on the power wall behind the tool boards, exactly as drawn: rolling hills in ' + th.hills[0] + ' and ' + th.hills[1] + ', a round sun in ' + th.hills[2] + ' and small white clouds' : '',
      has('model') ? 'these items exactly in the shape, size, colour and place drawn: ' + items.map(function (i) { var c = CATALOG[i.code]; return c && c.type === 'model' ? c.look : ''; }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }).join(', ') : '',
      has('cnc') ? (noSigns ? 'CNC-cut birch plywood wall decor (gears, tools) exactly as drawn. There are NO signs, plaques, letters, words or logos anywhere in the room: the wall areas around the decor stay plain painted wall (the real signs are added afterwards)' : 'CNC-cut birch plywood title letters and wall decor, and zone signs as birch plywood plaques with laser-engraved dark Hebrew text, same shapes, sizes and colours as drawn') : '',
      has('dshelf') ? 'birch wall display shelves with students\' maker projects on them (cardboard models, small robots, clay figures, colourful 3D prints), exactly where drawn' : '',
      has('openshelf') ? 'a tall narrow open birch shelf unit (slim square posts, five open shelves, no back) with materials boxes, books and small projects on it' : '',
has('gallery') ? 'a tall open birch gallery shelving unit (180 cm high, 30 cm deep shelves) full of the children\'s own creations: cardboard models, small robots, clay figures, wooden toys and colourful 3D prints, like a small exhibition' : '',
      has('inventors') ? 'an inventors inspiration corner on the wall: a row of framed pictures, each a hand-drawn ink sketch of a famous invention exactly as drawn, with a small birch name plate, and at the end of the row a real round mirror in a birch frame' : '',
      has('gearwall') ? 'an interactive gear wall: a birch plywood board with large meshing wooden gears in the colours drawn, thick gears that children can turn by hand' : '',
      has('blueprints') ? 'three framed blueprint posters: white technical line drawings of inventions on deep blue paper, exactly as drawn' : '',
      has('cliprail') ? 'a slim birch rail with small clips holding children\'s pencil sketches on paper' : '',
      has('quote') ? 'an inspiration quote in cut birch letters on the wall, exactly as drawn' : '',
            has('boomerang') ? 'the birch boomerang-shaped wall shelf unit (a tall slanted diamond-shaped plywood back with five short shelves) holding books, small maker projects and a plant, exactly where drawn' : '',
      has('legotable') ? 'a low-pile ' + th.lego + ' rug under the LEGO table' : '',
      items.some(function (i) { return i.code === 'LG1'; }) ? 'the LEGO table: a light birch plywood table with thick rounded panel legs, a recessed grey LEGO baseplate with visible studs in the middle with small colourful LEGO models built on it, surrounded by a sunken trough all around the edge filled to the brim with loose colourful LEGO bricks, clearly recognisable as a LEGO building table' : '',
      items.some(function (i) { return i.code === 'Y5'; }) ? 'the low mobile LEGO table: its top is a green LEGO baseplate with visible round studs, with colourful LEGO bricks scattered on it and a half-built colourful LEGO model in the middle, clearly recognisable as a LEGO building table' : '',
      sup ? 'supplier furniture in natural light wood' : '',
      th.neutral && island ? 'on the long table with chairs only a few student works in progress: a laptop, a small electronics kit, a small wooden bridge model' : '',
      noSigns ? 'no letters, words, labels or logos anywhere, not on the boards and not on the tables' : 'Hebrew text and logos kept exactly as drawn'
    ].filter(Boolean).join('; ');
    return [
      opts && opts.overview ? overviewText(opts) : '',
      'Edit this image: turn this simple 3D render into a photorealistic photograph of the same school maker room for ' + (teen ? 'high school students aged 15 to 18, with furniture at adult height, looking like a professional workshop' : items.some(function (i) { return i.seat >= 0.36; }) ? 'children aged 8 to 12 (grades 3-6), with furniture at their height' : 'young children aged 4 to 8 (kindergarten to grade 2), with low child-size furniture') + '.',
      'Keep the exact same camera, framing, perspective and room shape, and every object in exactly the same position, size, count, orientation and colour. Do not add, remove, duplicate, move or resize anything. Empty walls stay empty and empty floor stays empty: no whiteboard, notice board, posters, air conditioner, cabinets or furniture that are not drawn (the room is designed from an empty shell). ' + (opts && opts.overview ? '' : view ? 'This camera sees only part of the room: show only furniture, shelves, machines and wall pictures that are visible in the image, and invent none. ' : '') + (plant ? '' : 'No plants. ') + (isCorner(room) && room.open.length === 1 ? 'This is a NICHE, a recess inside a larger kindergarten. ' + (opts && opts.overview === 'cut' ? '' : room.openings.some(isPass) ? 'Its walls end exactly where drawn, and their thickness is visible there. ' : 'It has solid walls on three sides that end exactly at the open front, where their thickness is visible. ') + 'The space is exactly as wide and as deep as drawn: do not widen it, do not continue its side walls past the front edge except where drawn, and do not open or remove any wall. ' + openText(room, view, opts && opts.overview === 'cut') + 'Do not add walls, partitions, doors or windows that are not drawn.' : isCorner(room) ? 'This is an OPEN CORNER inside a larger kindergarten classroom, not a closed room: only the walls drawn exist, the other sides are open, and the floor and the plain walls simply continue into the kindergarten. Do not add walls, partitions, doors, windows or furniture there.' : 'Anything outside the room stays a plain light grey background.') + ' ' + passText(room, view, opts && opts.overview === 'cut'),
      (room.openings || []).some(function (o) { return o.type === 'low' && (!view || view.lows ? !view || view.lows.indexOf(o.wall) >= 0 : view.walls[o.wall] || (view.fronts || []).indexOf(o.wall) >= 0); }) ? 'There is a HALF WALL, clearly visible: a solid, opaque, matt greige plastered masonry wall, exactly as high and as long as drawn, with a wide light ledge along its whole top. Keep its greige colour so that it stands out from the white walls; never make it glass, see-through or shorter. Above it is open air and the rest of the kindergarten: never raise it to the ceiling, no glass on it.' : '',
      'Only upgrade materials, textures and lighting: ' + mats + '.',
      'Make it look like a real professional interior photograph: physically accurate light and soft shadows, real wood grain, fine material detail, natural colour, slight depth of field, no CGI or cartoon look.',
      lookPrompt(look, room, items, view) + (view && view.windows === 0 ? ' There is NO window in this picture: every wall shown is solid, so draw no window, no glass and no outdoor view. Soft even daylight comes from behind the camera, with gentle bounce light on the walls and ceiling, like a real daytime interior photograph. Clean and tidy.' : ' Every window stays exactly as drawn: same size, position, sill height, frames and panes. ' + ((room.openings || []).some(function (o) { return o.type === 'window' && /תריס|וילון|זברה/.test(o.label || ''); }) ? 'It has the white horizontal-stripe roller blind of the real room, fully lowered inside the frame and glowing softly with daylight; no outdoor view. Soft even daylight' : 'Bright natural daylight streams in through these windows only, with soft sunlit patches on the floor exactly where they are drawn, ' + (opts && opts.photo ? 'and only pale overexposed daylight behind the glass, no trees and no outdoor scene' : 'and through the glass a softly overexposed outdoor view of sky and trees')) + ', gentle bounce light on the walls and ceiling, like a real daytime interior photograph. Clean and tidy.'),
      style ? 'Extra style notes (materials and light only, never layout): ' + style : ''
    ].filter(Boolean).join('\n');
  }

  /* מודלי הדמיה זמינים ב-Higgsfield API. ברירת מחדל: הכי נאמן לגיאומטריה */
  var RENDER_MODELS = [
    { id: 'sunburst', name: 'מדויק ומציאותי (GPT Image)' },
    { id: 'qwen', name: 'מהיר וזול (Qwen)' }
  ];

  /* שורות של שולחנות נגרים ארוכים עם כיסאות משני הצדדים (לבחירה במקום שולחנות עגולים) */
  function benchRowsLayout(room, prefs, zone, blockers, cw) {
    var code = CATALOG[prefs.rowBenchCode] ? prefs.rowBenchCode : '1.1', bc = CATALOG[code], ch = CATALOG[prefs.chairCode] || CATALOG['4.1'];
    var alongX = cw === 'N' || cw === 'S'; // שורות מקבילות לקיר המרכזי
    var nSide = Math.max(1, Math.min(prefs.chairsPerSide || 4, Math.floor(bc.w / (ch.w + 0.1))));
    var chairOff = bc.d / 2 + 0.1 + ch.d / 2, gDepth = bc.d + 2 * (0.1 + ch.d), gap = 0.15;
    var out = { items: [], notes: [], blocks: [] };
    for (var rows = Math.max(1, prefs.benchRows || 2); rows >= 1; rows--) {
      for (var per = Math.max(1, prefs.benchesPerRow || 1); per >= 1; per--) {
        var blockLen = per * bc.w + (per - 1) * gap, blockDep = rows * gDepth + (rows - 1) * RULES.tableGap;
        var zw = alongX ? zone.x1 - zone.x0 : zone.y1 - zone.y0, zd = alongX ? zone.y1 - zone.y0 : zone.x1 - zone.x0;
        if (blockLen > zw - 2 * RULES.wallGapChairs || blockDep > zd - 2 * RULES.wallGapChairs) continue;
        // מחפשים מיקום פנוי הקרוב למרכז האזור
        var best = null;
        for (var a = (alongX ? zone.x0 : zone.y0) + blockLen / 2 + RULES.wallGapChairs; a <= (alongX ? zone.x1 : zone.y1) - blockLen / 2 - RULES.wallGapChairs + 1e-9; a += 0.05)
          for (var b = (alongX ? zone.y0 : zone.x0) + blockDep / 2 + RULES.wallGapChairs; b <= (alongX ? zone.y1 : zone.x1) - blockDep / 2 - RULES.wallGapChairs + 1e-9; b += 0.05) {
            var r = alongX ? { x0: a - blockLen / 2, x1: a + blockLen / 2, y0: b - blockDep / 2, y1: b + blockDep / 2 } : { x0: b - blockDep / 2, x1: b + blockDep / 2, y0: a - blockLen / 2, y1: a + blockLen / 2 };
            if (blockers.some(function (k) { return overlapArea(inflate(r, 0.3), k) > 0; })) continue;
            var cx = (r.x0 + r.x1) / 2 - (zone.x0 + zone.x1) / 2, cy = (r.y0 + r.y1) / 2 - (zone.y0 + zone.y1) / 2, sc = Math.hypot(cx, cy);
            if (!best || sc < best.s) best = { s: sc, r: r };
          }
        if (!best) continue;
        var R = best.r;
        for (var i = 0; i < rows; i++) for (var j = 0; j < per; j++) {
          var gid = 'rb' + (i * per + j), t = (alongX ? R.x0 : R.y0) + bc.w / 2 + j * (bc.w + gap), u = (alongX ? R.y0 : R.x0) + gDepth / 2 + i * (gDepth + RULES.tableGap);
          var bx = alongX ? t : u, by = alongX ? u : t;
          out.items.push({ id: gid, code: code, x: round2(bx), y: round2(by), rot: alongX ? 0 : 90, group: 'rb' + i }); // שולחנות באותה שורה צמודים = שולחן עבודה אחד ארוך
          for (var k = 0; k < nSide; k++) {
            var s2 = -bc.w / 2 + bc.w * (k + 0.5) / nSide;
            [-1, 1].forEach(function (side, si) {
              var px = alongX ? bx + s2 : bx + side * chairOff, py = alongX ? by + side * chairOff : by + s2;
              out.items.push({ id: gid + 'c' + (si * nSide + k), code: prefs.chairCode, x: round2(px), y: round2(py), rot: alongX ? (side < 0 ? 0 : 180) : (side < 0 ? 90 : 270), group: 'rb' + i });
            });
          }
        }
        out.blocks.push(R);
        if (rows < (prefs.benchRows || 2) || per < (prefs.benchesPerRow || 1)) out.notes.push('נכנסו ' + rows + ' שורות × ' + per + ' שולחנות נגרים בשורה (ביקשת ' + (prefs.benchRows || 2) + ' × ' + (prefs.benchesPerRow || 1) + ')');
        out.notes.push('שורות שולחנות נגרים: ' + rows * per + ' שולחנות, ' + rows * per * nSide * 2 + ' כיסאות');
        return out;
      }
    }
    out.notes.push('אין מספיק מקום לשורת שולחנות נגרים עם כיסאות משני הצדדים');
    return out;
  }

  /* שולחן ישיבה עם הכיסאות שלו סביבו (משמש בסידור האוטומטי ובגרירה מהגלריה) */
  function tableGroup(code, x, y, prefs, gid) {
    var tc = CATALOG[code], out = [{ id: gid, code: code, x: x, y: y, rot: 0, group: gid }];
    prefs = Object.assign({ chairCode: '4.1', chairsPerRound: 6 }, prefs || {});
    if (tc.type === 'legotable' && !prefs.legoChairs) return out; // שולחן לגו עומד לבד (אייל 23.12), כיסאות רק כשמבקשים
    if (tc.type === 'beechbench') return out; // עובדים בעמידה, בלי כיסאות, והגובה קבוע ולא לפי גיל
    if (tc.type === 'heavy') { // 3 כיסאות בכל צד ארוך; הקצוות פנויים למלחציים
      out[0].rot = prefs.rot || 0;
      for (var hs = 0; hs < 2; hs++) for (var hj = 0; hj < 3; hj++) {
        var hu = tc.w * ((hj + 0.5) / 3 - 0.5), hv = (hs ? 1 : -1) * (tc.d / 2 + 0.2), turned = out[0].rot % 180 !== 0;
        out.push({ id: gid + 'c' + (hs * 3 + hj), code: prefs.chairCode, x: round2(x + (turned ? hv : hu)), y: round2(y + (turned ? hu : hv)), rot: turned ? (hs ? 270 : 90) : (hs ? 180 : 0), group: gid });
      }
      return applyAge(out, prefs.age || 'young');
    }
    if (tc.table) { // שולחן מלבני של ספק: 2 כיסאות בכל צד ארוך
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q, j) {
        var px = q[0] * tc.w / 4, py = q[1] * (tc.d / 2 + 0.1);
        out.push({ id: gid + 'c' + j, code: prefs.chairCode, x: round2(x + px), y: round2(y + py), rot: q[1] < 0 ? 0 : 180, group: gid });
      });
      return out;
    }
    var n2 = tc.type === 'square' ? Math.max(prefs.chairsPerRound, 2) : prefs.chairsPerRound;
    for (var j = 0; j < n2; j++) {
      var a, rr;
      if (tc.type === 'square') { a = Math.PI / 2 * (j % 4) + (j >= 4 ? 0.35 : 0) - (n2 > 4 && j < 4 ? 0.35 : 0); rr = tc.w / 2 + 0.1; }
      else { a = Math.PI * 2 * j / n2 + Math.PI / 4; rr = tc.w / 2 + 0.12; }
      out.push({ id: gid + 'c' + j, code: prefs.chairCode, x: round2(x + Math.cos(a) * rr), y: round2(y + Math.sin(a) * rr),
        rot: Math.round((Math.atan2(-Math.cos(a), -Math.sin(a)) * 180 / Math.PI + 360) % 360), group: gid });
    }
    return applyAge(out, prefs.age || 'young');
  }

  /* ---------- הצמדה חכמה אחרי גרירה או שחרור בתלת-ממד (אייל 23.12) ----------
     שלטים וקישוטים: לקיר, בלי לחפוף פתחים ופריטים אחרים, מיושרים לגובה השכנים ולמרכז הקיר.
     ספריות וארונות: צמודים לקיר, מחליקים לקטע פנוי. שולחן נגרים ראשון: לקיר המרכזי, הבאים במרחק מעבר.
     שולחנות ישיבה: למקום הפנוי הקרוב (בשחרור מהגלריה, עם משיכה למרכז החדר).
     מחזיר { moved, note } ומשנה את הפריטים במקום. */
  function wallT(it) { return it.wall === 'S' || it.wall === 'N' ? it.x : it.y; }
  function groupOf(items, it) {
    var c = CATALOG[it.code];
    if (it.group && (isTable(it.code) || c.type === 'rug' || c.type === 'shade' || c.type === 'bench')) return items.filter(function (i) { return i.group === it.group || i === it; });
    return [it];
  }
  function groupBox(grp) {
    var b = null;
    grp.forEach(function (i) { if (!CATALOG[i.code] || !onFloor(i.code) || CATALOG[i.code].type === 'rug' && grp.length > 1) return; var f = bbox(footprint(i)); b = b ? { x0: Math.min(b.x0, f.x0), y0: Math.min(b.y0, f.y0), x1: Math.max(b.x1, f.x1), y1: Math.max(b.y1, f.y1) } : f; });
    return b;
  }
  /* מה זז יחד עם פריט שגוררים או מסובבים (אייל 23.12: "הכסאות יהיו מוצמדים"): שולחן (גם שולחן נגרים) + הכיסאות שלו.
     כיסא שייך לשולחן הקרוב אליו מבין השולחנות באותה קבוצה. שטיח + הפופים. כיסא לבד זז לבד */
  function attachedGroup(items, it) {
    var c = CATALOG[it.code]; if (!c || c.type === 'chair' || c.type === 'pouf') return [it];
    var g = it.group || ((it.id === 'bench' || it.id === 'bench2') ? 'bench' : null); if (!g) return [it];
    if (c.type === 'rug' || c.type === 'shade') return items.filter(function (o) { return o === it || o.group === g; });
    if (!isTable(it.code) && c.type !== 'bench') return [it];
    var parents = items.filter(function (o) { var oc = CATALOG[o.code]; return oc && (isTable(o.code) || oc.type === 'bench') && (o.group || ((o.id === 'bench' || o.id === 'bench2') ? 'bench' : null)) === g; });
    var d2 = function (a, b) { return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y); };
    return [it].concat(items.filter(function (o) {
      if (o === it || o.group !== g || !CATALOG[o.code] || CATALOG[o.code].type !== 'chair') return false;
      var best = parents.reduce(function (b, t) { return !b || d2(o, t) < d2(o, b) ? t : b; }, null);
      return best === it;
    }));
  }
  /* פריט רצפה שנגרר נשאר איפה ששחררו. רק מעדכנים אם הוא צמוד לקיר (גב עד 5 ס"מ מהקיר) */
  function wallOfFloorItem(room, it) {
    var s = itemSize(it), r = ((it.rot || 0) % 360 + 360) % 360, half = (r === 90 || r === 270) ? s.w / 2 : s.d / 2, halfX = (r === 90 || r === 270) ? s.d / 2 : s.w / 2;
    var hy = (r === 90 || r === 270) ? s.w / 2 : s.d / 2;
    var d = { S: it.y - hy, N: room.W - it.y - hy, W: it.x - halfX, E: room.L - it.x - halfX };
    var w = Object.keys(d).sort(function (a, b) { return d[a] - d[b]; })[0];
    return d[w] < 0.06 ? w : null;
  }
  function smartPlace(room, items, id, opts) {
    opts = opts || {};
    var it = items.filter(function (i) { return i.id === id; })[0]; if (!it || !CATALOG[it.code]) return { moved: false };
    var c = CATALOG[it.code], cw = opts.centralWall || room.centralWall || 'N';
    if (c.ceiling) return { moved: false }; // נשארת איפה ששחררו
    if (c.wallMount || c.type === 'panel') return placeDecor(room, items, it);
    if (isWallItem(it.code)) return placeWallFloor(room, items, it);
    if (c.type === 'rug') return { moved: false };
    return placeFloorGroup(room, items, it, cw, opts);
  }
  /* שלט/קישוט על קיר: מלבן (t,z) */
  function placeDecor(room, items, it) {
    var c = CATALOG[it.code], wall = it.wall || nearestWallOf(room, it.x, it.y), len = wallLen(room, wall), H = room.H || 2.8;
    var w = it.w || c.w, h = it.h || c.h, t0 = wallT(it), z0 = it.z != null ? it.z : (c.z != null ? c.z : 1.2), note = null;
    var blocks = (room.openings || []).filter(function (o) { return o.wall === wall; }).map(function (o) { var oh = o.height || (o.type === 'door' ? 2.1 : 1.2), s = o.sill || 0; return { a: o.offset - 0.03, b: o.offset + o.width + 0.03, z0: s - 0.03, z1: s + oh + 0.03 }; });
    items.forEach(function (o) {
      if (o === it || !CATALOG[o.code] || o.wall !== wall) return; var oc = CATALOG[o.code], ow = o.w || oc.w, oh = o.h || oc.h, oz = oc.wallMount || oc.type === 'panel' ? (o.z || 0) : 0;
      blocks.push({ a: wallT(o) - ow / 2 - 0.05, b: wallT(o) + ow / 2 + 0.05, z0: oz - 0.05, z1: oz + oh + 0.05, other: o });
    });
    // יישור: לגובה המרכז של שכן על אותו קיר, ולמרכז הקיר
    var zc = z0 + h / 2, bestZ = null;
    blocks.forEach(function (b) { if (!b.other || !(CATALOG[b.other.code].wallMount)) return; var oc = (b.z0 + b.z1) / 2; if (Math.abs(oc - zc) < 0.12 && (bestZ == null || Math.abs(oc - zc) < Math.abs(bestZ - zc))) bestZ = oc; });
    if (bestZ != null) z0 = bestZ - h / 2;
    if (Math.abs(t0 - len / 2) < 0.12) t0 = len / 2;
    var free = function (t, z) {
      if (t - w / 2 < 0.02 || t + w / 2 > len - 0.02 || z < 0.05 || z + h > H - 0.02) return false;
      return !blocks.some(function (b) { return t + w / 2 > b.a && t - w / 2 < b.b && z + h > b.z0 && z < b.z1; });
    };
    var best = null;
    if (free(t0, z0)) best = [t0, z0];
    else for (var r = 0.05; r <= Math.max(len, H) && !best; r += 0.05)
      for (var k = -r; k <= r + 1e-9 && !best; k += 0.05) { // קודם לאורך הקיר, אחר כך בגובה
        [[t0 + k, z0 + (r - Math.abs(k))], [t0 + k, z0 - (r - Math.abs(k))]].forEach(function (q) { if (!best && free(q[0], q[1])) best = q; });
      }
    if (!best) return { moved: false, note: 'אין מקום פנוי על הקיר הזה' };
    var p = onWall(room, wall, best[0], it.d || c.d), moved = Math.abs(best[0] - wallT(it)) > 0.01 || Math.abs(best[1] - (it.z || 0)) > 0.01;
    if (Math.abs(best[0] - t0) > 0.06 || Math.abs(best[1] - z0) > 0.06) note = 'הוזז כדי לא לחפוף פתח או פריט אחר על הקיר';
    else if (bestZ != null) note = 'יושר לגובה הפריט השכן';
    Object.assign(it, { x: round2(p.x), y: round2(p.y), rot: p.rot, wall: wall, z: round2(best[1]) });
    return { moved: moved, note: note };
  }
  function nearestWallOf(room, x, y) { var d = { S: y, N: room.W - y, W: x, E: room.L - x }; return Object.keys(d).sort(function (a, b) { return d[a] - d[b]; })[0]; }
  /* ספרייה/ארון: צמוד לקיר, בקטע פנוי מדלתות/חלונות נמוכים ומפריטי קיר אחרים */
  function placeWallFloor(room, items, it) {
    var s = itemSize(it), wall0 = it.wall || nearestWallOf(room, it.x, it.y), x0 = it.x, y0 = it.y;
    var slotOn = function (wall) {
      var len = wallLen(room, wall), along = wall === 'S' || wall === 'N', t0 = Math.min(len, Math.max(0, along ? x0 : y0));
      var occ = wallSpans(room, wall, { belowHeight: s.h }).map(function (q) { return [q[0], q[1]]; });
      clearZones(room).forEach(function (z) { if (nearWallDist(room, z, wall) < s.d) occ.push(along ? [z.x0, z.x1] : [z.y0, z.y1]); });
      items.forEach(function (o) {
        if (o === it || !CATALOG[o.code] || !onFloor(o.code)) return; var ob = bbox(footprint(o));
        if (nearWallDist(room, ob, wall) < s.d - 0.01 && (along ? ob.x1 > 0 && ob.x0 < len : ob.y1 > 0 && ob.y0 < len)) occ.push(along ? [ob.x0, ob.x1] : [ob.y0, ob.y1]);
      });
      var free = function (t) { return t - s.w / 2 >= -1e-9 && t + s.w / 2 <= len + 1e-9 && !occ.some(function (q) { return t + s.w / 2 > q[0] + 0.01 && t - s.w / 2 < q[1] - 0.01; }); };
      for (var r = 0; r <= len; r += 0.05) { if (free(t0 - r)) return t0 - r; if (free(t0 + r)) return t0 + r; }
      return null;
    };
    var best = null;
    [wall0].concat(WALLS.filter(function (w) { return w !== wall0; })).forEach(function (w) {
      if (isOpen(room, w)) return;
      var t = slotOn(w); if (t == null) return; var p = onWall(room, w, t, s.d), d = Math.hypot(p.x - x0, p.y - y0) + (w === wall0 ? 0 : 0.5);
      if (!best || d < best.d) best = { w: w, t: t, p: p, d: d };
    });
    if (!best) return { moved: false, note: 'אין קטע פנוי לרוחב ' + Math.round(s.w * 100) + ' ס״מ על הקירות' };
    var moved = Math.abs(best.p.x - x0) > 0.01 || Math.abs(best.p.y - y0) > 0.01 || it.wall !== best.w;
    var note = best.w !== wall0 ? 'אין מקום על הקיר הזה, הועבר ל' + WALL_NAMES[best.w].split(' (')[0] : best.d > 0.06 ? 'הוחלק לקטע פנוי על הקיר' : null;
    Object.assign(it, { x: round2(best.p.x), y: round2(best.p.y), rot: best.p.rot, wall: best.w });
    return { moved: moved, note: note };
  }
  /* שולחן נגרים / שולחן ישיבה / פריט רצפה: מקום פנוי קרוב */
  function placeFloorGroup(room, items, it, cw, opts) {
    var c = CATALOG[it.code], grp = groupOf(items, it), bench = c.type === 'bench', note = null;
    var shift = function (dx, dy) { grp.forEach(function (i) { i.x = round2(i.x + dx); i.y = round2(i.y + dy); }); };
    var others = items.filter(function (o) { return grp.indexOf(o) < 0 && CATALOG[o.code] && onFloor(o.code) && CATALOG[o.code].type !== 'rug'; });
    var isSeat = function (o) { var oc = CATALOG[o.code]; return isTable(o.code) || oc.type === 'chair' || oc.type === 'bench'; };
    var hasChairs = grp.some(function (i) { return CATALOG[i.code].type === 'chair'; });
    if (bench) {
      var benches = items.filter(function (o) { return o !== it && CATALOG[o.code] && CATALOG[o.code].type === 'bench'; });
      var onCw = benches.some(function (o) { return o.wall === cw || Math.abs(nearWallDist(room, bbox(footprint(o)), cw)) < 0.05; });
      var b0 = bbox(footprint(it)), nw = nearestWallOfBox(room, b0), dist = nearWallDist(room, b0, nw);
      var target = null;
      if (opts.drop && !onCw) { // הראשון: צמוד לקיר המרכזי, ממורכז מול לוח התלייה
        var pan = items.filter(function (o) { return o.id === 'panel'; })[0];
        target = { wall: cw, t: pan ? wallT(pan) : wallLen(room, cw) / 2 };
        note = 'שולחן הנגרים הראשון הוצמד לקיר המרכזי';
      } else if (dist < 0.6 && !(opts.drop && onCw)) target = { wall: nw, t: nw === 'S' || nw === 'N' ? it.x : it.y };
      if (target && !hasChairs) {
        var p = onWall(room, target.wall, Math.min(wallLen(room, target.wall) - c.w / 2, Math.max(c.w / 2, target.t)), c.d);
        Object.assign(it, { x: round2(p.x), y: round2(p.y), rot: p.rot, wall: target.wall });
        if (!note) note = 'הוצמד לקיר';
      } else { delete it.wall; if (opts.drop && onCw) { var ref = benches.filter(function (o) { return o.wall === cw; })[0] || benches[0]; if (ref && !hasChairs) it.rot = ref.rot; note = 'שולחן נגרים נוסף: במרחק מעבר מהשולחן הראשון'; } }
    }
    // מרווחים: בין קבוצות ישיבה 0.8, שולחן נגרים 1.0 מכל מקום ישיבה, אחרת 0.1
    var gapTo = function (o) { if (isWallItem(o.code) && (hasChairs || isTable(it.code) || bench)) return 0.7; if (bench && isSeat(o) || CATALOG[o.code].type === 'bench' && (hasChairs || isTable(it.code))) return RULES.aisle; return isSeat(o) && (hasChairs || isTable(it.code)) ? RULES.tableGap : 0.1; };
    var wallM = hasChairs ? 0.3 : 0;
    var blocks = [];
    clearZones(room).forEach(function (z) { blocks.push(z); }); (room.openings || []).forEach(function (o) { var r = obstacleRect(room, o); if (r) blocks.push(r); });
    var B = groupBox(grp); if (!B) return { moved: false };
    var free = function (dx, dy) {
      var b = { x0: B.x0 + dx, y0: B.y0 + dy, x1: B.x1 + dx, y1: B.y1 + dy };
      var flush = bench && it.wall;
      var m = flush ? 0 : wallM;
      if (b.x0 < m - 1e-9 || b.y0 < m - 1e-9 || b.x1 > room.L - m + 1e-9 || b.y1 > room.W - m + 1e-9) return false;
      if (blocks.some(function (k) { return overlapArea(b, k) > 1e-6; })) return false;
      return !others.some(function (o) { return rectGap(b, bbox(footprint(o))) < gapTo(o) - 1e-6; });
    };
    var cx = room.L / 2, cy = room.W / 2, bx = (B.x0 + B.x1) / 2, by = (B.y0 + B.y1) / 2;
    var pull = opts.drop && !bench ? 0.6 : 0, best = null;
    if (!pull && free(0, 0)) best = [0, 0, 0];
    var R = Math.max(room.L, room.W), st = 0.05;
    if (bench && it.wall) { // מחליק רק לאורך הקיר
      var along = it.wall === 'S' || it.wall === 'N';
      for (var r = 0; r <= R && !best; r += st) [-r, r].forEach(function (k) { if (!best && free(along ? k : 0, along ? 0 : k)) best = [along ? k : 0, along ? 0 : k, 0]; });
    } else {
      for (var dx = -R; dx <= R; dx += st * 2) for (var dy = -R; dy <= R; dy += st * 2) {
        var d0 = Math.hypot(dx, dy); if (best && d0 > best[2] + 2) continue;
        var sc = d0 + pull * Math.hypot(bx + dx - cx, by + dy - cy);
        if ((!best || sc < best[2]) && free(dx, dy)) best = [dx, dy, sc];
      }
    }
    if (!best) return { moved: false, note: 'אין מקום פנוי שמכבד את המרווחים, בדקו את ההערות' };
    if (Math.abs(best[0]) > 1e-9 || Math.abs(best[1]) > 1e-9) { shift(best[0], best[1]); if (!note) note = opts.drop && !bench ? 'הונח במקום הפנוי הקרוב למרכז החדר' : 'הוזז למקום פנוי שמכבד את המרווחים'; }
    return { moved: true, note: note };
  }
  function nearestWallOfBox(room, b) { var d = { S: b.y0, N: room.W - b.y1, W: b.x0, E: room.L - b.x1 }; return Object.keys(d).sort(function (a, c) { return d[a] - d[c]; })[0]; }
  function nearWallDist(room, b, w) { return w === 'S' ? b.y0 : w === 'N' ? room.W - b.y1 : w === 'W' ? b.x0 : room.L - b.x1; }

  /* ---------- תוויות הסבר בתלת-ממד ובהדמיה (אייל 23.12) ----------
     תווית לכל אזור: שולחן נגרים, לוח כלי עבודה, שולחן עבודה, שולחן לגו, פינת ישיבה, ספריית חומרים (וגם מדפסת תלת-ממד).
     נקודת העיגון בראש הפריט (מטרים), כדי שהתווית תשב מעליו מכל זווית. */
  var LABELS = { bench: 'שולחן נגרים', heavy: 'שולחן נגרים כבד', beechbench: 'שולחן נגרים מקצועי', panel: 'לוח כלי עבודה', round: 'שולחן עבודה', square: 'שולחן עבודה', table: 'שולחן עבודה',
    legotable: 'שולחן לגו', lighttable: 'שולחן אור', rug: 'פינת ישיבה', shelf: 'ספריית חומרים', bins: 'ספריית מגירות', printer: 'מדפסת תלת-ממד', gallery: 'גלריית יצירות', gearwall: 'קיר גלגלי שיניים' };
  function labelText(it) { var c = CATALOG[it.code]; return c ? LABELS[LABELS[c.type] ? c.type : c.table ? 'table' : c.type] || '' : ''; }
  function labelPoints(items) {
    var out = [];
    items.forEach(function (it) {
      var c = CATALOG[it.code]; if (!c) return;
      var key = LABELS[c.type] ? c.type : c.table ? 'table' : c.type, text = labelText(it); if (!text) return;
      if (it.code === 'C1' && it.under) return; // השטיח שמתחת ללגו: התווית של הלגו מספיקה
      if (key === 'panel' && it.id !== 'panel') return; // לוח אחד מקבל תווית, לא כל לוח משלים
      var s = itemSize(it), z = key === 'panel' ? (it.z != null ? it.z : RULES.panelBottom) + s.h * 0.55 : key === 'rug' ? 0.55 : key === 'gearwall' ? (it.z != null ? it.z : c.z) + s.h + 0.08 : s.h + 0.12;
      out.push({ id: it.id, key: key, text: text, x: it.x, y: it.y, z: round2(z) });
    });
    return out;
  }

  /* ---------- קנבס ריק (אייל 23.12) ----------
     מהחדר הקיים נשארים רק הקירות, החלונות והדלתות. כל מה שעומד או תלוי בו היום (לוח מחיק, ארונות, מזגן, רהיטים)
     לא נכנס לתכנון ולא מוצג בכלי: הכל יורד ומעצבים מחדש, בכל חדר (הנחייה גורפת). */
  var SHELL = { door: 1, window: 1, low: 1, wall: 1 }; // low = מחיצה נמוכה: קיר עד גובה sill, פתוח מעליו
  function emptyCanvas(room) {
    var gone = (room.openings || []).filter(function (o) { return !SHELL[o.type]; });
    room.openings = (room.openings || []).filter(function (o) { return SHELL[o.type]; });
    delete room.cleared;
    return gone;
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
    pegGroups: pegGroups, PACKAGES: PACKAGES, shadowOffer: shadowOffer, stagePrinters: stagePrinters, pressModels: pressModels, pressCount: pressCount, cleanName: cleanName, labelText: labelText, THEMES: THEMES, themeOf: themeOf, zoneLayout: zoneLayout, tightSpots: tightSpots, autoLayout: autoLayout, AGE_GROUPS: AGE_GROUPS, STAGES: STAGES, CORNERS: CORNERS, stagePrefs: stagePrefs, stageLook: stageLook, themesFor: themesFor, applyAge: applyAge, YOUNG_SET: YOUNG_SET, PAINT: PAINT, validate: validate, bom: bom, pricing: pricing, quotePackages: quotePackages, clientQuote: clientQuote, clientName: clientName, fitAlternatives: fitAlternatives, unmetNotes: unmetNotes, chairCount: chairCount, VAT: VAT, PALETTE: PALETTE, FLOORS: FLOORS, LOOK_DEFAULT: LOOK_DEFAULT, LOOK_OLD_DEFAULT: LOOK_OLD_DEFAULT, accentWallOf: accentWallOf, PREF_KEYS: PREF_KEYS, applyDesignOps: applyDesignOps, lookOf: lookOf, TOOLS_KIT: TOOLS_KIT, toolsKit: toolsKit, TOOL_TIERS: TOOL_TIERS, TOOL_ADDONS: TOOL_ADDONS, PRINTER_TIERS: PRINTER_TIERS, FILAMENT: FILAMENT, printerCost: printerCost, TOOL_GROUPS: TOOL_GROUPS, USD_ILS: USD_ILS, PURCHASE_MARKUP_MAX: PURCHASE_MARKUP_MAX, isPurchased: isPurchased, DELIVERY: DELIVERY, SUPPLIER_DISCOUNT: SUPPLIER_DISCOUNT, MATERIALS: MATERIALS, RFQ_COSTS: RFQ_COSTS, ROUND_CHAIRS: ROUND_CHAIRS, INSTALL: INSTALL, FLAT_COSTS: FLAT_COSTS, hasMaterial: hasMaterial, renderPrompt: renderPrompt, RENDER_MODELS: RENDER_MODELS, ensureTitleSign: ensureTitleSign, PEG_GROUPS: PEG_GROUPS, sampleRoom: sampleRoom, tableGroup: tableGroup, onWall: onWall,
    archWall: archWall, isPass: isPass, clearZones: clearZones, isOpen: isOpen, isCorner: isCorner, setOpen: setOpen, defaultOpen: defaultOpen, nicheOpen: nicheOpen, provenOpen: provenOpen, openGaps: openGaps, isBorder: isBorder, footprint: footprint, bbox: bbox, freeSegments: freeSegments, pickCentralWall: pickCentralWall, doorZone: doorZone,
    obstacleRect: obstacleRect, isTable: isTable, isWallItem: isWallItem, onFloor: onFloor, wallLen: wallLen, uid: uid, freeSegmentsZ: freeSegmentsZ, itemSize: itemSize, smartPlace: smartPlace, attachedGroup: attachedGroup, wallOfFloorItem: wallOfFloorItem, wallCaps: wallCaps, emptyCanvas: emptyCanvas, labelPoints: labelPoints, LABELS: LABELS
  };
});
