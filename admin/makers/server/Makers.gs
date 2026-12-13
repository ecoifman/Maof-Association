/**
 * מודול "חדרי מייקרים" — צד שרת (Google Apps Script, אותו פרויקט של מערכת הניהול).
 *
 * התקנה: ראו admin/makers/README.md. בקצרה:
 *   1. מוסיפים את הקובץ הזה לפרויקט ה-Apps Script של מערכת הניהול.
 *   2. בפונקציה שמטפלת בקריאות (hubApi / doPost), אחרי בדיקת ההתחברות, מוסיפים:
 *        if (String(body.action).indexOf('mk_') === 0) return makersRoute(body, user);
 *   3. ב-Project Settings ← Script Properties מוסיפים את המפתחות (רשימה למטה).
 *
 * Script Properties:
 *   ANTHROPIC_API_KEY   מפתח Claude להערכת מידות מתמונות (חובה ל-mk_estimate)
 *   MK_CLAUDE_MODEL     ברירת מחדל: claude-sonnet-5-5
 *   HF_API_KEY          מפתח Higgsfield אחד, כפי שהועתק מ-open.higgsfield.ai ← API keys (מדביקים כמו שהוא)
 *   HF_KEY_ID + HF_KEY_SECRET  חלופה ישנה (מפתח בשני חלקים), נתמכת אם HF_API_KEY חסר
 *   HF_EDIT_MODEL       לא חובה. ברירת מחדל: marketing-studio/image/sunburst (הכלי שולח body.model: sunburst או qwen)
 *   HF_IMAGES_FIELD     לא חובה. ברירת מחדל: image_urls
 *   HF_BASE             ברירת מחדל: https://api.higgsfield.ai
 */

function makersRoute(body, user) {
  try {
    switch (body.action) {
      case 'mk_estimate': return mkEstimate_(body);
      case 'mk_design': return mkDesign_(body);
      case 'mk_render': return mkRender_(body);
      case 'mk_render_status': return mkRenderStatus_(body);
      case 'mk_config': return mkConfig_();
      default: return { ok: false, error: 'unknown action' };
    }
  } catch (e) {
    return { ok: false, error: 'server', message: String(e && e.message || e) };
  }
}

function mkProp_(k, d) { var v = PropertiesService.getScriptProperties().getProperty(k); return v == null || v === '' ? d : v; }

function mkConfig_() {
  return { ok: true, claude: !!mkProp_('ANTHROPIC_API_KEY'), higgsfield: !!mkHfKey_(), model: mkProp_('HF_EDIT_MODEL', MK_MODELS_.sunburst), models: Object.keys(MK_MODELS_) };
}

/* ---------- הערכת מידות מתמונות (Claude Vision) ---------- */
var MK_ESTIMATE_PROMPT = [
  'You are a careful interior surveyor. Estimate the real dimensions of ONE rectangular classroom from the photos.',
  'Use standard references and say which you used: interior door leaf width 0.80-0.90 m (frame ~0.93 m), door height 2.05-2.10 m,',
  'floor tiles (count them; common sizes 0.33, 0.45, 0.60 m), electrical outlets ~0.30 m above floor, light switches ~1.10 m,',
  'school desks ~0.75 m, ceiling panels 0.60 m, window sills ~0.90 m. Cross-check at least two references.',
  '',
  'Coordinate system (plan view): x runs along the SOUTH wall from the WEST corner (0) to the EAST corner (L).',
  'y runs from the south wall (0) to the NORTH wall (W). Choose NORTH = the wall facing the viewer in the first photo.',
  'Openings: wall is one of S,E,N,W. offset = distance (m) from the start of that wall axis to the start of the opening:',
  'for S/N walls measured from the west end (x), for W/E walls measured from the south end (y).',
  'type is door | window | obstacle (closets, whiteboards, AC units, radiators, columns). sill = height of bottom edge above floor.',
  'depth = how far an obstacle protrudes into the room (0 for flat things like whiteboards).',
  'Suggest centralWall: the best wall for a 2.4 m pegboard + workbench (no windows, long free span, ideally facing the entrance, not the whiteboard wall).',
  'Also estimate the camera for each photo: x,y (m), h = camera height (m), yaw in degrees (0 = looking north, 90 = east, -90 = west, 180 = south), pitch (degrees, negative = down), fov = vertical field of view in degrees.',
  '',
  'Reply with JSON only, no prose, exactly in this shape:',
  '{"room":{"L":0,"W":0,"H":0,"tile":0,"centralWall":"N","openings":[{"wall":"W","type":"door","label":"דלת כניסה","offset":0,"width":0,"sill":0,"height":0,"depth":0}]},',
  ' "cameras":[{"photo":0,"x":0,"y":0,"h":1.5,"yaw":0,"pitch":-5,"fov":60}],',
  ' "confidence":0.0, "notes":"בעברית: אילו ייחוסים שימשו, מה לא בטוח, ומה כדאי למדוד בסרט מדידה"}',
  'Labels and notes in Hebrew. confidence between 0 and 1.'
].join('\n');

function mkEstimate_(body) {
  var key = mkProp_('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, error: 'config', message: 'חסר ANTHROPIC_API_KEY ב-Script Properties' };
  var imgs = (body.images || []).slice(0, 6);
  if (!imgs.length) return { ok: false, error: 'input', message: 'לא נשלחו תמונות' };
  var content = [];
  imgs.forEach(function (d, i) {
    var m = String(d).match(/^data:(image\/[a-z]+);base64,(.*)$/);
    if (!m) return;
    content.push({ type: 'text', text: 'Photo ' + i + ':' });
    content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  });
  content.push({ type: 'text', text: MK_ESTIMATE_PROMPT });
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: mkProp_('MK_CLAUDE_MODEL', 'claude-sonnet-5-5'), max_tokens: 4000, messages: [{ role: 'user', content: content }] })
  });
  var code = res.getResponseCode(), txt = res.getContentText();
  if (code !== 200) return { ok: false, error: 'ai', message: 'Claude ' + code + ': ' + txt.slice(0, 300) };
  var out = JSON.parse(txt), text = (out.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
  var j = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  var parsed = JSON.parse(j);
  return { ok: true, room: parsed.room, cameras: parsed.cameras || [], confidence: parsed.confidence, notes: parsed.notes };
}

/* ---------- עיצוב בטקסט: Claude מתרגם בקשה חופשית לפעולות מובנות. הלקוח מאמת מול הקטלוג והחוקים ומסדר מחדש ---------- */
var MK_DESIGN_PROMPT = [
  'You are the design assistant of a maker-room planning tool for "מעוף לחינוך" (Maof). The user writes a free-text request in Hebrew.',
  'Translate it into a JSON object: {"ops":[...],"summary":"<one or two short Hebrew sentences describing what you changed and anything you could not do>"}.',
  'Allowed ops (nothing else, no geometry: the rules engine places everything):',
  '- {"op":"add","code":"<catalog code>","qty":1,"size":"S|M|L (only for items that have sizes)"}',
  '- {"op":"remove","code":"<catalog code>","qty":<optional>}',
  '- {"op":"pref","key":"<one of prefKeys>","value":<value>}  e.g. roundTables, chairsPerRound, benchChairs, softCorner(true/false), cart(true/false), panelFull(true/false), chairCode, roundCode',
  '- {"op":"look","key":"wall|central|accent|accentWall|floor","value":"<palette key, floor key, or wall letter N/E/S/W/null for accentWall>"}',
  '- {"op":"material","value":"pine|birch"}  (carpentry material: solid pine or birch)',
  '- {"op":"note","text":"<short English style note for the photoreal render, only for things not covered above, e.g. lighting, mood; never furniture>"}',
  'Rules: use ONLY codes from the catalog, palette keys and floor keys given below. Never add or remove items marked fixedBySpec (central workbench and pegboard). If the user asks for something outside the catalog or bank, do not invent it: say so in the summary.',
  'Wall letters: S = y=0 side, N = far side, W = x=0 side, E = x=L side; the central wall is given. The door wall is the entrance.',
  'Return ONLY the JSON object.'
].join('\n');

function mkDesign_(body) {
  var key = mkProp_('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, error: 'config', message: 'חסר ANTHROPIC_API_KEY ב-Script Properties' };
  var text = String(body.text || '').slice(0, 2000);
  if (!text) return { ok: false, error: 'input', message: 'לא נכתבה בקשה' };
  var ctx = 'CATALOG: ' + JSON.stringify(body.catalog || []) + '\nPALETTE: ' + JSON.stringify(body.palette || []) + '\nFLOORS: ' + JSON.stringify(body.floors || []) +
    '\nPREF KEYS: ' + JSON.stringify(body.prefKeys || {}) + '\nCURRENT STATE: ' + JSON.stringify(body.state || {}) + '\n\nUSER REQUEST (Hebrew): ' + text;
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: mkProp_('MK_CLAUDE_MODEL', 'claude-sonnet-5-5'), max_tokens: 2000, system: MK_DESIGN_PROMPT, messages: [{ role: 'user', content: ctx }] })
  });
  var code = res.getResponseCode(), txt = res.getContentText();
  if (code !== 200) return { ok: false, error: 'ai', message: 'Claude ' + code + ': ' + txt.slice(0, 300) };
  var out = JSON.parse(txt), t2 = (out.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
  var parsed = JSON.parse(t2.slice(t2.indexOf('{'), t2.lastIndexOf('}') + 1));
  return { ok: true, ops: (parsed.ops || []).slice(0, 40), summary: String(parsed.summary || '').slice(0, 600) };
}

/* ---------- הדמיה (Higgsfield) ---------- */
/* open.higgsfield.ai נותן מפתח אחד; שולחים אותו כמו שהוא: "Authorization: Key <api-key>" */
function mkHfKey_() {
  var k = String(mkProp_('HF_API_KEY', '')).trim().replace(/^Key\s+/i, '');
  if (k) return k;
  var id = mkProp_('HF_KEY_ID'), sec = mkProp_('HF_KEY_SECRET');
  return id && sec ? id + ':' + sec : '';
}
function mkHfHeaders_() {
  var k = mkHfKey_();
  if (!k) throw new Error('חסר HF_API_KEY ב-Script Properties');
  return { Authorization: 'Key ' + k };
}
function mkHfBase_() { return mkProp_('HF_BASE', 'https://api.higgsfield.ai').replace(/\/$/, ''); }

/* מעלה תמונה (data URL) ל-Higgsfield ומחזיר כתובת ציבורית */
function mkHfUpload_(dataUrl) {
  var m = String(dataUrl).match(/^data:(image\/[a-z]+);base64,(.*)$/);
  if (!m) throw new Error('תמונה לא תקינה');
  var r = UrlFetchApp.fetch(mkHfBase_() + '/files/generate-upload-url', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: mkHfHeaders_(),
    payload: JSON.stringify({ content_type: m[1] })
  });
  if (r.getResponseCode() >= 300) throw new Error('Higgsfield upload-url ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  var u = JSON.parse(r.getContentText());
  var put = u.upload_url, pub = u.public_url;
  if (!put || !pub) throw new Error('תשובת העלאה לא מוכרת: ' + r.getContentText().slice(0, 200));
  // לפי docs.higgsfield.ai/docs/concepts/file-uploads: שולחים את כל upload_headers, בלי פרטי ההתחברות של Higgsfield
  var hdr = u.upload_headers || { 'Content-Type': m[1] }, ct = hdr['Content-Type'] || m[1], extra = {};
  Object.keys(hdr).forEach(function (k) { if (k.toLowerCase() !== 'content-type') extra[k] = hdr[k]; });
  var bytes = Utilities.base64Decode(m[2]);
  var pr = UrlFetchApp.fetch(put, { method: 'put', contentType: ct, headers: extra, payload: bytes, muteHttpExceptions: true });
  if (pr.getResponseCode() >= 300) throw new Error('העלאה ל-Higgsfield נכשלה ' + pr.getResponseCode());
  return pub;
}

/* מודלים מותרים להדמיה. sunburst = GPT Image (נאמן מאוד לגיאומטריה), qwen = זול ומהיר */
var MK_MODELS_ = { sunburst: 'marketing-studio/image/sunburst', qwen: 'alibaba/qwen-image-3/edit' };

function mkRender_(body) {
  if (!body.scene) return { ok: false, error: 'input', message: 'חסרה תמונת סצנה' };
  var key = MK_MODELS_[body.model] ? body.model : null;
  var model = key ? MK_MODELS_[key] : mkProp_('HF_EDIT_MODEL', MK_MODELS_.sunburst);
  // ברירת מחדל: רק הסצנה התלת-ממדית נשלחת. תמונת החדר האמיתית נשלחת רק כשמבקשים במפורש (usePhoto),
  // כי שתי תמונות ייחוס גרמו למודל לצייר את החדר מחדש ולהזיז ריהוט
  var urls = [mkHfUpload_(body.scene)];
  var usePhoto = !!(body.photo && body.usePhoto);
  if (usePhoto) urls.push(mkHfUpload_(body.photo));
  var prompt = String(body.prompt || '') + (usePhoto ? '\nImage 2 is a photo of the real room from the same camera: copy only its wall finish, floor, ceiling, windows and light. All furniture comes from image 1 only.' : '');
  var payload = { prompt: prompt.slice(0, 4900), aspect_ratio: body.aspect || '4:3' };
  if (/qwen-image/.test(model)) {
    payload.resolution = '2k'; payload.prompt_extend = false; payload.enable_thinking = false;
    payload.negative_prompt = 'moved furniture, extra furniture, missing furniture, duplicated furniture, resized furniture, distorted proportions, changed camera angle, zoomed in, cropped, added shelves, wall mural, posters, extra signs, plants, flowers, toys, clutter';
  } else if (/sunburst/.test(model)) {
    payload.resolution = '2k'; payload.quality = 'high'; payload.enhance_prompt = false;
  }
  payload[mkProp_('HF_IMAGES_FIELD', 'image_urls')] = urls;
  var r = UrlFetchApp.fetch(mkHfBase_() + '/' + model.replace(/^\//, ''), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: mkHfHeaders_(), payload: JSON.stringify(payload)
  });
  var txt = r.getContentText();
  if (r.getResponseCode() >= 300) return { ok: false, error: 'ai', message: 'Higgsfield ' + r.getResponseCode() + ': ' + txt.slice(0, 300) };
  var j = JSON.parse(txt);
  return { ok: true, request_id: j.request_id || j.id, model: model };
}

function mkRenderStatus_(body) {
  if (!/^[\w-]{8,}$/.test(String(body.request_id || ''))) return { ok: false, error: 'input', message: 'מזהה בקשה לא תקין' };
  var r = UrlFetchApp.fetch(mkHfBase_() + '/requests/' + body.request_id + '/status', { method: 'get', muteHttpExceptions: true, headers: mkHfHeaders_() });
  if (r.getResponseCode() >= 300) return { ok: false, error: 'ai', message: 'Higgsfield ' + r.getResponseCode() };
  var j = JSON.parse(r.getContentText());
  var url = (j.images && j.images[0] && j.images[0].url) || (j.image && j.image.url) || (j.output && j.output[0] && (j.output[0].url || j.output[0]));
  return { ok: true, status: j.status, url: url || null };
}
