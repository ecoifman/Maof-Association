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
      case 'mk_designer': return mkDesigner_(body);
      case 'mk_design_feedback': return mkDesignFeedback_(body, user);
      case 'mk_render': return mkRender_(body);
      case 'mk_render_status': return mkRenderStatus_(body);
      case 'mk_render_image': return mkRenderImage_(body);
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
  'SCALE FROM THE FLOOR TILES FIRST. If floor tiles are visible, work in tile units: count the tiles along each wall and under each object, then find the tile size that makes everything else come out right.',
  'Israeli floors: speckled terrazzo (common in kindergartens and schools) is usually 0.30 m, sometimes 0.40 m, and 0.20 m in old buildings. Ceramic is 0.33 or 0.45 m, porcelain 0.60 m. Decide the material from the photo before choosing a size, and do not default to 0.33.',
  'CROSS-CHECK the tile size against EVERY reference you can see, not just one: door leaf width 0.80-0.90 m (frame ~0.93), door height 2.00-2.10, ceiling height 2.60-3.00, outlets ~0.30 above the floor, light switches ~1.10, window sill 0.90-1.20,',
  'school desk 0.70-0.76 high, kindergarten table 0.46-0.55 high, kindergarten chair seat 0.26-0.32, kindergarten bed 1.20-1.35 long, round rug 1.33, 1.60 or 2.00 across, ceiling panels 0.60, phone held at 1.35-1.65. If one tile size makes most of them right and another does not, take the first one.',
  'If no tiles are visible, use at least two of these references instead and set tile to 0.',
  '',
  'Coordinate system (plan view): x runs along the SOUTH wall from the WEST corner (0) to the EAST corner (L).',
  'y runs from the south wall (0) to the NORTH wall (W). Choose NORTH = the wall facing the viewer in the first photo.',
  'Openings: wall is one of S,E,N,W. offset = distance (m) from the start of that wall axis to the start of the opening:',
  'for S/N walls measured from the west end (x), for W/E walls measured from the south end (y).',
  'type is door | window | low | wall. sill = height of bottom edge above floor. depth = 0. low = a low partition wall that does not reach the ceiling: sill = its height. Give a low partition its true offset and width: it often covers only part of a side.',
  'NEVER INVENT OPENINGS. List a door or window only if you can actually see it, at least partly, in a photo, and give it "seen": true. Do not assume that a room must have a door: if no door is visible, list no door. If something in a photo hints at an opening but you are not sure, list it with "seen": false; the user will be asked.',
  'The space may be a closed room, an open corner, or a niche (a recess with walls on three sides and an open front) inside a larger classroom. openSides = the sides where the photos show there is no wall. Leave it empty if you cannot tell. A niche front is often partly closed: keep that side in openSides, list a low partition on it as type low, and a stretch of full-height wall on it as type wall (only for an openSides side), each with its true offset and width. List only the parts you can see, and say in the notes which part of the front no photo shows. Go over the left side, the far side and the right side of every photo and decide for each: full wall to the ceiling, low partition, or nothing. A side where you can look over a low partition into another room is an OPEN side, never a wall: put it in openSides and list the partition as type low. A pinboard or pictures on a partition do not make it a full wall. HALF WALL TEST: if the top edge of a wall is visible below the ceiling, or things stand on its top, or another window, a blind or a room shows right above it, it is a HALF WALL (type low), not a full wall with a high window, even when it carries a notice board. Never describe what you see above it as a window of this room. ESTIMATE ITS SIZE like every other dimension: height (sill) = the top edge at the corner where it meets the next wall, counted in floor tiles and compared with the window sill and the chairs beside it (usually 1.0-1.3 m); width = from the corner where it starts, counting the tiles along its base, to where it ends. If it runs out of the frame, give only the length you can see, never the whole side, and say so in the notes: a niche is open on one side and people walk in there, so the open side always keeps a free gap of at least 0.9 m unless a door is visible. Furniture standing there is not a border.',
  'EMPTY CANVAS: the room is redesigned from scratch. Furniture, cabinets, shelving, whiteboards, AC units and anything on the walls are removed. Use them only as size references. Never list them as openings, and never write in the notes that they block a wall or need to be moved.',
  'WINDOWS matter most for the render: list every window separately at its true size. Measure from frame edge to frame edge; school windows often run almost the whole wall, so do not shrink them. Count the panes (usually 0.9-1.2 m each) to check the width. Give sill (bottom of the glass above the floor) and height (glass to top of frame). If the edge of the photo cuts the top of a window, do not take the photo edge as its top: window tops are usually 2.1-2.2 m above the floor.',
  'ALL PHOTOS SHOW THE SAME SPACE. Every photo is this one space from another angle, or a part of it that the other photos miss. They were taken by people who did not aim carefully. Never call a photo another room or another corner, and never leave one out. COMBINE THEM INTO ONE PLAN: find what appears in two photos (a cabinet, a chair, a partition, a corner) and use it to decide which wall each photo faces. Two photos often look in opposite directions: then the far wall of one is the wall behind the photographer of the other, and left and right are swapped. A painted band, another colour or other light on a wall is not proof of another space. The full depth is the distance from the far wall of Photo 0 to a shared object plus the length of that object along the same line plus the distance from its other end to the far wall of the opposite photo, all counted in floor tiles. Do not leave out the object itself: the two photos usually show two different ends of it. In the notes say which object joined the photos.',
  'TWO NICHES FACING EACH OTHER. If the photo that looks the other way also ends in a wall with side walls (a bed corner, a storage corner), it shows a SECOND NICHE, and people walk through the passage between the two niches. Put both niches and the passage into one plan: W = depth of the first niche + the passage + depth of the second niche. Look on both side walls for the place where a full wall ENDS (an outside corner, a skirting board that stops): the passage starts there. Report each full wall only up to that end, on both sides, and leave the stretch between the two niches out of "seen", or report it as open if you see floor continuing there. A bed, a table or a cabinet standing in the second niche means it is at least as deep as that piece of furniture. In the notes give the depth of each niche and the width of the passage.',
  'FIND THE ENTRANCE FROM ALL THE PHOTOS TOGETHER. A wall seen in any photo is a real wall, also when it stands behind the photographer of Photo 0. People enter through a stretch that no photo shows as a wall: often between the end of a half wall and the start of a full wall, or beside a cabinet on castors. Only when no photo at all looks back is the whole side behind the photographer of Photo 0 the entrance.',
  'For each side (N,E,S,W) and each photo, write in "seen" the stretch of that side which the photo really shows: from and to in metres along the same axis as offset, and kind: wall = full height, low = half wall, open = floor and space continue with nothing closing the side, door. Count floor tiles from the corner to where the side leaves the frame or ends. A wall partly behind furniture is seen. Never stretch a wall beyond the frame and never report a side that no photo shows: leave it out, the tool keeps the passage there. When no photo looks back and shows where the front of a niche ends, the space reaches at least to where the photographer of Photo 0 stood: W = the distance from the far wall to that point, so that camera has y between 0 and 0.5, and the offsets on E and W are measured from that front line.',
  'Do not choose or mention a central wall: the planning tool chooses it from the empty room.',
  'Also estimate the camera for each photo: x,y (m), h = camera height (m), yaw in degrees (0 = looking north, 90 = east, -90 = west, 180 = south), pitch (degrees, negative = down), fov = vertical field of view in degrees.',
  'PHOTOS OFTEN LOOK IN OPPOSITE DIRECTIONS. Before placing the cameras, find objects that appear in more than one photo (a cabinet, a partition, a chair) and use them to decide which end of the space each photo shows. A photo whose back wall has no window cannot be looking at the window wall. Every camera stands inside the space or beyond an open side, never behind a wall it would have to see through.',
  'floor = what the floor is made of today: terrazzo (speckled stone chips), tile (plain ceramic or porcelain), wood, vinyl or rubber.',
  '',
  'Reply with JSON only, no prose, exactly in this shape:',
  '{"room":{"L":0,"W":0,"H":0,"tile":0,"openSides":[],"openings":[{"wall":"N","type":"window","seen":true,"label":"חלון","offset":0,"width":0,"sill":0,"height":0,"depth":0}]},',
  ' "seen":[{"photo":0,"wall":"N","from":0,"to":0,"kind":"wall"}],',
  ' "cameras":[{"photo":0,"x":0,"y":0,"h":1.5,"yaw":0,"pitch":-5,"fov":60}],',
  ' "floor":"terrazzo", "refs":[{"name":"גובה הדלת","tiles":6.9,"lo":2.0,"hi":2.1}],',
  ' "confidence":0.0, "notes":"בעברית: אילו ייחוסים שימשו, מה לא בטוח, ומה כדאי למדוד בסרט מדידה"}',
  'refs = every reference you measured in tile units: tiles = its size counted in floor tiles (a decimal number), lo and hi = its usual real size in metres, name = short Hebrew name. Leave it empty if no tiles are visible.',
  'Labels and notes in Hebrew. confidence between 0 and 1: how sure you are of the room length, width, ceiling height and the openings, and nothing else.'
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
  var tile = Number(body.tile), known = tile >= 0.05 && tile <= 1.5 ? '\n\nThe user measured or chose the floor tile size: ' + tile + ' m. Use exactly this size for the scale and return it as tile.' : '';
  content.push({ type: 'text', text: MK_ESTIMATE_PROMPT + known });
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
  return { ok: true, room: parsed.room, seen: parsed.seen || [], cameras: parsed.cameras || [], confidence: parsed.confidence, notes: parsed.notes, refs: parsed.refs || [], floor: parsed.floor };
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

/* ---------- סוכן מעצב: קונספטים שלמים, סבב שיפור לפי הציון, ולמידה מאהבתי/לא אהבתי ----------
   ספר הכללים (design-rules.js) מגיע מהלקוח, כך ששינוי כלל לא דורש פריסה מחדש של השרת.
   דוגמאות המשוב נשמרות ב-Script Properties (MK_DESIGN_EXAMPLES) ונכנסות לכל סבב. */
var MK_DESIGNER_ROLE = [
  'You are the senior interior designer of "מעוף לחינוך" (Maof), designing school maker rooms with a fixed furniture catalog.',
  'You propose complete designs as structured operations. You never set coordinates: a rules engine places everything and scores it.',
  'Follow the rulebook strictly. Make the concepts clearly different from each other (seating, accent colour and wall, decor story), and each one coherent and impressive.'
].join('\n');

function mkDesignExamples_() {
  try { return JSON.parse(mkProp_('MK_DESIGN_EXAMPLES', '[]')) || []; } catch (e) { return []; }
}

function mkDesigner_(body) {
  var key = mkProp_('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, error: 'config', message: 'חסר ANTHROPIC_API_KEY ב-Script Properties' };
  var mode = body.mode === 'refine' ? 'refine' : 'concepts', n = Math.max(1, Math.min(4, +body.n || 3));
  var ex = mkDesignExamples_();
  var liked = ex.filter(function (e) { return e.liked; }), disliked = ex.filter(function (e) { return !e.liked; });
  var system = [
    { type: 'text', text: MK_DESIGNER_ROLE + '\n\n' + String(body.rulebook || '').slice(0, 12000) + '\n\n' + String(body.output || '').slice(0, 4000), cache_control: { type: 'ephemeral' } }
  ];
  var ctx = 'CATALOG: ' + JSON.stringify(body.catalog || []) + '\nPALETTE: ' + JSON.stringify(body.palette || []) + '\nFLOORS: ' + JSON.stringify(body.floors || []) +
    '\nPREF KEYS: ' + JSON.stringify(body.prefKeys || {}) + '\nCURRENT STATE: ' + JSON.stringify(body.state || {}) +
    (liked.length ? '\n\nDESIGNS EYAL LIKED (learn from them):\n' + liked.map(function (e) { return '- ' + e.name + ': ' + e.idea + (e.comment ? ' | comment: ' + e.comment : '') + ' | ops: ' + JSON.stringify(e.ops); }).join('\n') : '') +
    (disliked.length ? '\n\nDESIGNS EYAL DISLIKED (avoid what made them weak):\n' + disliked.map(function (e) { return '- ' + e.name + ': ' + e.idea + (e.comment ? ' | comment: ' + e.comment : ''); }).join('\n') : '') +
    (body.brief ? '\n\nBRIEF FROM THE USER (Hebrew): ' + String(body.brief).slice(0, 1500) : '');
  if (mode === 'concepts') ctx += '\n\nTASK: propose ' + n + ' different complete design concepts for this room.';
  else ctx += '\n\nYOUR CONCEPTS AFTER THE RULES ENGINE PLACED AND SCORED THEM (score 0-100, weak metrics, tips, rejected ops):\n' + JSON.stringify(body.concepts || []).slice(0, 20000) +
    '\n\nTASK: improve each concept so its score rises and it looks more impressive, keeping its idea. Return the SAME number of concepts, each with its COMPLETE ops list (applied again to the current state from scratch). Fix rejected ops. Update "idea" if it changed.';
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: mkProp_('MK_DESIGNER_MODEL', mkProp_('MK_CLAUDE_MODEL', 'claude-sonnet-5-5')), max_tokens: 6000, system: system, messages: [{ role: 'user', content: ctx }] })
  });
  var code = res.getResponseCode(), txt = res.getContentText();
  if (code !== 200) return { ok: false, error: 'ai', message: 'Claude ' + code + ': ' + txt.slice(0, 300) };
  var out = JSON.parse(txt), t2 = (out.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
  var parsed = JSON.parse(t2.slice(t2.indexOf('{'), t2.lastIndexOf('}') + 1));
  var concepts = (parsed.concepts || []).slice(0, 4).map(function (c) { return { name: String(c.name || '').slice(0, 60), idea: String(c.idea || '').slice(0, 400), ops: (c.ops || []).slice(0, 40) }; });
  return { ok: true, concepts: concepts, examples: ex.length };
}

function mkDesignFeedback_(body, user) {
  var c = body.concept || {};
  var e = { liked: !!body.liked, name: String(c.name || '').slice(0, 60), idea: String(c.idea || '').slice(0, 300), comment: String(body.comment || '').slice(0, 300), ops: (c.ops || []).slice(0, 25), at: new Date().toISOString().slice(0, 10) };
  var ex = mkDesignExamples_().filter(function (x) { return !(x.name === e.name && x.idea === e.idea); });
  ex.push(e);
  while (ex.length > 12 || JSON.stringify(ex).length > 8500) ex.shift(); // מגבלת Script Property: 9KB לערך
  PropertiesService.getScriptProperties().setProperty('MK_DESIGN_EXAMPLES', JSON.stringify(ex));
  return { ok: true, count: ex.length };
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
  // תמונות ייחוס (24.12): סגנון (צבעים, אור, אווירה) ושולחן הלגו. רק מהאתר שלנו ב-GitHub Pages
  var refs = (body.refs || []).filter(function (r) { return r && /^https:\/\/ecoifman\.github\.io\/Maof-Association\/admin\/makers\/ref\/[\w-]+\.(jpg|png)$/.test(String(r.url)) && /^(style|lego)$/.test(r.kind); }).slice(0, 2);
  // הדמיה כוללת (30.12): הדמיות גמורות של אותו חדר מהתמונות, כדי שתהיה המשך שלהן. רק מאחסון התוצאות של Higgsfield
  var match = (body.refs || []).filter(function (r) { return r && r.kind === 'match' && /^https:\/\/[a-z0-9]+\.cloudfront\.net\/[\w\/.-]+\.(png|jpe?g|webp)$/i.test(String(r.url)); }).slice(0, 2);
  var tail = ''; // הסבר על כל תמונת ייחוס. נשמר גם כשהפרומפט ארוך: מקצרים את גוף הפרומפט ולא את ההסבר
  refs.forEach(function (r) {
    urls.push(r.url);
    tail += r.kind === 'style'
      ? '\nImage ' + urls.length + ' is a STYLE reference only: copy its colour palette, matte paint finish, ' + (/style-high/.test(r.url) ? 'neutral bright light and professional workshop interior-photo mood' : 'warm golden daylight, lamps, rug and pouf fabrics and cosy editorial interior-photo mood') + '. Never copy its layout, furniture, objects or camera. Image 1 is the only source of layout.'
      : '\nImage ' + urls.length + ' is a product cut-out of the LEGO table only, for its material and details: the LEGO table in image 1 must look like it, at the place, size and angle it has in image 1. Never use image ' + urls.length + ' as the scene, the camera or the background; the room is image 1.';
  });
  match.forEach(function (r) {
    urls.push(r.url);
    tail += '\nImage ' + urls.length + ' is a finished photograph of this same room from another angle: match its materials, wall colours, floor, fabrics and daylight exactly. Camera, layout and the number of objects come from image 1 only.';
  });
  var payload = { prompt: prompt.slice(0, 4900 - tail.length) + tail, aspect_ratio: body.aspect || '4:3' };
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

/* קובץ ההדמיה עצמו כ-data URL, כדי שהכלי יצייר עליו את השלטים ויאפשר הורדה. רק מכתובות התוצאה של Higgsfield */
function mkRenderImage_(body) {
  var url = String(body.url || '');
  if (!/^https:\/\/[a-z0-9]+\.cloudfront\.net\/[\w\/.-]+\.(png|jpe?g|webp)$/i.test(url)) return { ok: false, error: 'input', message: 'כתובת תמונה לא מוכרת' };
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'ai', message: 'התמונה לא זמינה (' + r.getResponseCode() + ')' };
  var b = r.getBlob(), t = String(b.getContentType());
  if (!/^image\//.test(t)) return { ok: false, error: 'ai', message: 'הקובץ אינו תמונה' };
  return { ok: true, data: 'data:' + t + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
