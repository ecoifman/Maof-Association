// הרצה: node admin/makers/test/rules-rooms.js · דוח: האם הסידור האוטומטי עומד בכללי אייל (23.12) בכמה צורות חדר
const E = require('../engine.js');
const W = (wall, type, offset, width, sill, height, extra) => Object.assign({ wall, type, offset, width, sill, height }, extra || {});
const rooms = {
  'חדר 1': E.sampleRoom(),
  'חדר 2 (6.8×4.9)': { L: 6.8, W: 4.9, H: 2.8, openings: [W('N', 'window', 2.21, 1.87, 0.9, 1.3), W('W', 'window', 0, 4.4, 0.9, 1.3), W('E', 'window', 0, 1.8, 0.9, 1.3), W('E', 'door', 1.9, 0.88, 0, 2.1), W('E', 'window', 2.9, 1.9, 0.9, 1.3), W('S', 'obstacle', 2, 3, 0.8, 1.2, { label: 'לוח מחיק', depth: 0.02 })] },
  'ריבועי 6×6': { L: 6, W: 6, H: 2.8, openings: [W('S', 'door', 0.5, 0.9, 0, 2.1), W('E', 'window', 1, 4, 0.9, 1.3)] },
  'ארוך 9×4.5': { L: 9, W: 4.5, H: 2.8, openings: [W('W', 'door', 1.5, 0.9, 0, 2.1), W('N', 'window', 1, 7, 0.9, 1.3)] },
  'קטן 4.5×5': { L: 4.5, W: 5, H: 2.7, openings: [W('S', 'door', 3.3, 0.9, 0, 2.1), W('N', 'window', 1, 2.5, 1.0, 1.2)] },
  'חלונות בכל הקירות 7×6': { L: 7, W: 6, H: 3, openings: [W('S', 'door', 0.3, 0.9, 0, 2.1), W('S', 'window', 3, 2, 0.9, 1.3), W('N', 'window', 2.5, 2, 0.9, 1.3), W('E', 'window', 2, 2, 0.9, 1.3), W('W', 'window', 2, 2, 0.9, 1.3)] },
};
const extras = ['Z01', 'Z02', 'Z03', 'Z06', 'D06', 'Y6', 'P1'];
for (const [name, room] of Object.entries(rooms)) {
  const L = E.autoLayout(room, { extras }), it = L.items, cw = (L.notes[0].match(/קיר (\S+)/) || [])[1];
  const bench = it.find(i => i.id === 'bench'), panel = it.find(i => i.id === 'panel'), shelf = it.find(i => i.id === 'shelf');
  const cwall = bench && bench.wall;
  const tables = it.filter(i => E.isTable(i.code) && !/c\d+$/.test(i.id));
  const cx = room.L / 2, cy = room.W / 2;
  const v = E.validate(room, it).filter(i => i.level !== 'info');
  const chk = [
    ['לוח תלייה', !!panel], ['שולחן נגרים צמוד לקיר המרכזי', !!bench && bench.wall === (panel || bench).wall],
    ['השולחן מתחת ללוח', !!(bench && panel) && Math.abs((cwall === 'N' || cwall === 'S' ? bench.x - panel.x : bench.y - panel.y)) < 0.7],
    ['ספרייה צמודה לקיר', !!shelf && !!shelf.wall],
    ['שולחנות ישיבה', tables.length + ' (מרחק ממוצע מהמרכז ' + (tables.reduce((s, t) => s + Math.hypot(t.x - cx, t.y - cy), 0) / Math.max(1, tables.length)).toFixed(2) + ' מ׳)'],
    ['שלטים על חלון/דלת', !v.some(i => /תלוי על/.test(i.msg))],
  ];
  console.log('\n== ' + name + ' · ' + L.notes[0]);
  chk.forEach(([k, ok]) => console.log((ok === true ? '✓ ' : ok === false ? '✗ ' : '• ') + k + (typeof ok === 'string' ? ': ' + ok : '')));
  E.unmetNotes(L.notes).concat(L.notes.filter(n => /אין|לא נמצא|קצר/.test(n))).filter((x, i, a) => a.indexOf(x) === i).forEach(n => console.log('  הערה: ' + n));
  v.forEach(i => console.log('  ' + i.level + ': ' + i.msg));
}
