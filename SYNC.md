# סנכרון מערכת הניהול של מעוף

הריפו הזה הוא המקור של צד הלקוח של מערכת הניהול (GitHub Pages: `admin/`). כדי שכל שיחה עם Claude תעבוד מאותה גרסה, כל שינוי נכנס לכאן ומתמזג ל-`main`.

## מה נמצא בריפו
- `admin/index.html` – מערכת הניהול (דשבורד, לידים, הצעות, ספקים, תפוצה, רווחיות).
- `admin/makers/` – מודול חדרי המייקרים (מנוע, תמחור, חבילת כלים, תלת-ממד). בדיקות: `node admin/makers/test/engine.test.js`.
- `admin/makers/server/Makers.gs` – צד השרת של מודול המייקרים (Apps Script).
- `admin/server/profit_panel.gs` – פעולת השרת של מסך הרווחיות והתזרים (Apps Script).

## מה לא נמצא בריפו
- קוד ה-Apps Script הראשי (`hubApi` / `doPost`, התחברות, לידים, הצעות). הוא חי רק בעורך של גוגל. כדי שהריפו יהיה מקור יחיד, צריך להעתיק אותו לתיקייה `apps-script/` (ידנית, או עם `clasp pull`).
- הנתונים עצמם (גיליון "לידים - מעוף לחינוך"). הם בגוגל דרייב של העמותה.

## אחרי מיזוג ל-main
1. GitHub Pages מעדכן את `admin/` לבד תוך כמה דקות.
2. בעורך ה-Apps Script: להדביק את `admin/server/profit_panel.gs` כקובץ חדש, ולהוסיף בנתב של hubApi:
   `if (action === 'profit_panel') return profitPanel_(user);`
3. Deploy ← Manage deployments ← גרסה חדשה לאותו Web App.
