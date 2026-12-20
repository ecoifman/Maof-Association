/**
 * פעולת שרת למסך "רווחיות ותזרים" במערכת הניהול של מעוף.
 * להדבקה בפרויקט ה-Apps Script של המערכת, ולהוסיף בנתב של hubApi:
 *   if (action === 'profit_panel') return profitPanel_(user);
 * (user = המשתמש המחובר, כמו בשאר הפעולות). רק מנהלים רואים את הנתונים.
 * החישובים עצמם הם נוסחאות בגיליון; הפעולה רק קוראת את התוצאות.
 */
function profitPanel_(user) {
  if (!user || user.role !== 'admin') return { ok: false, error: 'אין הרשאה' };
  var ss = SpreadsheetApp.openById('1a6kyWBY1S797DKwkBhOq_2eBFaQJqqncBKgj7DsUOG0');
  var fmt = function (d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Jerusalem', 'MM/yyyy') : String(d); };
  var num = function (v) { return typeof v === 'number' ? Math.round(v) : 0; };
  var m = ss.getSheetByName('רווחיות חודשית').getRange('A4:M15').getValues();
  var monthly = m.map(function (r) {
    return { month: fmt(r[0]), fairs: num(r[1]), revenue: num(r[2]), supplier: num(r[3]), commission: num(r[4]),
             gross: num(r[5]), ads: num(r[6]), adsSource: String(r[7]), fixed: num(r[8]), net: num(r[9]), leads: num(r[10]) };
  });
  var c = ss.getSheetByName('צפי תזרים').getRange('A4:K9').getValues();
  var cash = c.map(function (r) {
    return { month: fmt(r[0]), opening: num(r[1]), inflow: num(r[8]), outflow: num(r[9]), closing: num(r[10]) };
  });
  var k = ss.getSheetByName('רווחיות חודשית').getRange('B19:B24').getValues();
  return { ok: true, monthly: monthly, cash: cash,
           kpi: { since: fmt(k[0][0]), clientLeads: num(k[1][0]), orders: num(k[2][0]), costPerLead: num(k[5][0]) } };
}
