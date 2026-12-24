/* ספר כללי העיצוב של הסוכן המעצב.
 * הטקסט נשלח ל-Claude כחלק מהנחיית המערכת בכל סבב. זה ה"אימון" של הסוכן: כללים קבועים בריפו,
 * ועוד דוגמאות שאייל סימן "אהבתי"/"לא אהבתי" (נשמרות בשרת). שינוי כלל = שינוי בקובץ הזה.
 * מקורות: תקן מעוף (catalog/maof-standard-spec.md), ספריית ה-CNC (catalog/cnc-decor/README.md),
 * Clever Classrooms (Barrett), The Third Teacher, Maker Ed Playbook, MIT K-12 Maker, תקן קלגרי 2023, EN 12464-1, 60-30-10.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MakerDesignRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = '2026-12-24.3';
  var RULEBOOK = [
    '# Maof maker-room design rulebook (v' + VERSION + ')',
    'Goal: a highly designed, usable and impressive maker room for young children (grades 1-6) that a principal photographs on day one. Calm base, a few confident accents, everything in its place.',
    '',
    '## Fixed by the Maof standard (never remove or move away)',
    '- Central wall: birch pegboard 2400x1200 (6.x) above the carpentry workbench 2400x600 (1.x), vises free at both bench ends, 4 chairs in front of the bench.',
    '- POWER WALL, ALWAYS (every room, every concept): the central wall is the longest clear wall, wall to wall: 2 carpentry workbenches with vises, a birch pegboard over each, birch panels edge to edge, storage if it fits, title T01 in cut-out letters with gears and hammer and a small Maof logo. The engine builds it by itself; never ask for a smaller central wall and never remove its benches or panels.',
    '- YOUNG CHILDREN DEFAULT (kindergarten, grades 1-2; pref seating=young): 18 children working at once: carpentry bench on the tool wall with 6 chairs + 2 round tables with 6 chairs each; a pleasant Lego corner (LG1 without chairs, rug and poufs); G1 gallery shelving (180 high, 30 deep, 200/220/240 wide) for the children\'s works; I1 inventors inspiration corner and Q1 inspiration quote. The whole space should spark curiosity and imagination. If the room is too small, drop the Lego corner first; the 18 places and the gallery stay.',
    '- FURNITURE HEIGHT (pref age): young = kindergarten to grade 2 (tables 55, bench 60, seat 30, EN 1729 size 3); older = grades 3-6 (tables 64, bench 70, seat 38, EN 1729 size 5).',
    '- LEGO TABLE: use LG1 (Maof custom birch table with a sunken brick trough around a grey baseplate, the look Eyal chose). Use Y5 (Yasha mobile Lego table) only when the brief names Yasha or wheels.',
    '- EXPLICIT REQUESTS WIN: when the brief names items or quantities (e.g. "2 round tables Ø120 with 6 chairs", "a Lego table", "poufs"), every concept includes exactly those ops; the engine places what was asked even where the aisles get tight. Round tables INSTEAD of the carpentry row: pref seating round + roundTables N + roundCode. Never describe in idea something your ops do not do.',
    '- Facing the power wall: a parallel row of carpentry tables with chairs (seating auto). Round tables are optional extras, only if they fit with 0.8 m aisles.',
    '- Above the pegboard ALWAYS the title "מרחב המייקרים" (T01), centred, with small maker motifs beside it (gears D01 size S, hammer D03 size S). Full Maof logo L01 once per room.',
    '- Tools on the pegboard are grouped and symmetric: 6 ear muffs together, 6 safety glasses together, screwdrivers, hammers, files each as a group; adult-only tools (drills) in the top row above 1.6 m, children\'s tools low near the bench.',
    '- A materials library (cubby 5.x) with drawers in the muted Maof logo colours (red, pink, teal, yellow, blue).',
    '- Seating (in front of the power wall): auto = row of carpentry tables + optional round tables; round = round tables with 6 chairs each; benchRows = more rows of carpentry tables. Round tables 3.1/3.2.',
    '',
    '## Zoning (learning-space design)',
    '- Zones: work (bench + pegboard), make/design (tables), materials (library), display (student projects), talk (soft corner). Each zone is readable from the door.',
    '- Noisy/dusty work (bench, 3D printer P1) far from the quiet soft corner (3 m+). No walking route through the strip in front of the bench.',
    '- Primary route 0.9 m from the door to every zone, 0.6 m from every chair to the door. Keep one open area of about 2.4 m for gathering and presenting projects.',
    '- Safety station by the door: free wall for extinguisher and first-aid kit with 1 m clear in front. Safety sign Z06 beside the pegboard at child eye height.',
    '- Zone signs (birch, laser-engraved title): Z01 work, Z02 materials, Z03 design, Z06 safety always; Z04 display and Z05 talk only when that zone exists. Max 2 zone signs per wall.',
    '- Display: custom-length birch display shelves S1 for student projects (add with qty; length set later by the user), or a project display (Y1 shadow board, Y6 magnetic strips, Y9 boomerang wall shelf, or cubbies Y2/Y3, Y10 open shelf unit) on a side wall near the tables, at child height.',
    '- Daylight: never put tall storage in front of windows. Lighting target 500 lux on work surfaces, 300 lux general.',
    '',
    '## Colour and materials',
    '- 60-30-10: about 60% calm neutral (walls white/cream/grey/sand, floor tile or wood), 30% natural birch wood (furniture), 10% accent in the muted logo colours. At most 30% of walls+floor coloured.',
    '- General walls always neutral. Colour goes to the central wall behind the pegboard (default muted teal; must contrast with birch, never birch/sand) and at most ONE accent wall that is not the central wall and not the door wall.',
    '- One accent hue family per room besides the central wall; the accent wall hue should differ from the central wall hue (e.g. teal central + yellow accent, blue central + red accent).',
    '- No plants or flowers: decoration is maker motifs (gears, robot, hammer, wrench, screwdriver, light bulb, rocket) cut from birch, clustered 3-5 per cluster, max one cluster per wall, max 2 on the accent wall, under 10% of a wall. Central wall holds only the title, logo, safety sign and the small motifs beside the title.',
    '- Keep 20-50% of wall area clean. Less is more: an impressive room is calm with a few strong moments, not full walls.',
    '- Natural birch everywhere; pine only when the budget asks for it.',
    '',
    '## Making it impressive',
    '- One hero moment seen from the door: the central wall (coloured wall + birch pegboard + title + motifs).',
    '- One secondary moment: the accent wall with a motif cluster and the project display.',
    '- Soft corner with rug and poufs in the accent colour, under a Z05 sign, away from the bench.',
    '- Repeat the accent colour 2-3 times (accent wall, poufs, library drawers) so the room feels designed, not random.'
  ].join('\n');

  /* מה הסוכן מחזיר. אותו פורמט פעולות כמו "עיצוב בטקסט" (engine.applyDesignOps) */
  var OUTPUT = [
    'Return ONLY JSON: {"concepts":[{"name":"<Hebrew, 2-4 words>","idea":"<Hebrew, one sentence: the concept and why it works>","ops":[...]}]}',
    'ops are applied to the CURRENT STATE in order, then the rules engine places everything. Allowed ops:',
    '- {"op":"add","code":"<catalog code>","qty":1,"size":"S|M|L (only items with sizes)"}',
    '- {"op":"remove","code":"<catalog code>","qty":<optional>}',
    '- {"op":"pref","key":"<prefKey>","value":<value>}  seating auto|round|benchRows, roundTables, chairsPerRound, benchRows, benchesPerRow, chairsPerSide, benchChairs, softCorner, cart, panelFull, chairCode, roundCode',
    '- {"op":"look","key":"wall|central|accent|accentWall|floor","value":"<palette key | floor key | N/E/S/W | null>"}',
    '- {"op":"material","value":"pine|birch"}',
    '- {"op":"note","text":"<short English note for the photoreal render: light and mood only>"}',
    'Use only catalog codes, palette keys and floor keys given. Do not add items already present unless you want more of them. Never touch fixedBySpec items.'
  ].join('\n');

  return { VERSION: VERSION, RULEBOOK: RULEBOOK, OUTPUT: OUTPUT };
});
