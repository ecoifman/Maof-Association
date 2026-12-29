#!/usr/bin/env node
/* Find, download and prepare 3D models for the maker-rooms tool.
   node models.mjs search <words> [--source polyhaven|polypizza|sketchfab]
   node models.mjs add <source> <id> --code M01 --name "..." [options]
   node models.mjs import <file.glb|.gltf> --code M01 --name "..." --license CC0 --author "..." --url https://... [options]
   node models.mjs check | build | remove <code>                                    (options: see SKILL.md) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, flatten, join, unpartition, textureCompress, getBounds, dequantize, metalRough } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.MODELS_DIR || path.resolve(here, '../../../../admin/makers/models');
const MANIFEST = path.join(OUT, 'manifest.json');
const UA = 'render-models-skill/1.0'; // Poly Haven requires an app name in the User-Agent
const MAX_BYTES = 900 * 1024, MAX_TRIS = 15000;
const die = m => { console.error('ERROR: ' + m); process.exit(1); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- licences: only what may be used in paid client work and be modified ---------- */
export function licence(raw) {
  const s = String(raw || '').toLowerCase().replace(/[_\s]+/g, '-');
  if (/\bnc\b|non-?commercial|\bnd\b|no-?deriv|\bsa\b|share-?alike|editorial/.test(s)) return null;
  if (/cc0|public-domain|creativecommons\.org\/publicdomain/.test(s)) return 'CC0';
  if (/cc-by|^by$|creativecommons\.org\/licenses\/by\/|creative-commons-attribution|^cc-attribution/.test(s)) return 'CC-BY';
  return null;
}

/* ---------- network ---------- */
async function get(url, headers = {}, tries = 4) {
  for (let i = 0; ; i++) {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': UA, ...headers } }); }
    catch (e) {
      if (i + 1 >= tries) throw new Error(`cannot reach ${new URL(url).host} (${e.cause?.message || e.message}). If the host is blocked, it must be allowed in the environment's network settings`);
      await sleep(1000 * 2 ** i); continue;
    }
    if (r.ok) return r;
    if ((r.status === 429 || r.status >= 500) && i + 1 < tries) { await sleep(2000 * 2 ** i); continue; }
    throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  }
}
const json = async (u, h) => (await get(u, h)).json();
/* A path that came from a remote file list must stay inside our folder */
function inside(dir, rel) { const p = path.resolve(dir, rel); if (p !== dir && !p.startsWith(dir + path.sep)) throw new Error('unsafe path in download: ' + rel); return p; }
async function save(url, file, md5, headers) {
  const b = Buffer.from(await (await get(url, headers)).arrayBuffer());
  if (md5 && crypto.createHash('md5').update(b).digest('hex') !== md5) throw new Error('checksum mismatch: ' + url);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b); return file;
}

/* ---------- sources. Each: search(words) → rows, fetch(id, dir) → { file, meta } ---------- */
const need = k => process.env[k] || die(`${k} is not set. Ask the user to add it to the environment's secrets; never paste keys in the chat`);
const SOURCES = {
  polyhaven: {
    async search(words) {
      const all = await json('https://api.polyhaven.com/assets?t=models');
      return Object.entries(all).map(([id, a]) => {
        const hay = [id, a.name, ...(a.tags || []), ...(a.categories || [])].join(' ').toLowerCase();
        return { id, name: a.name, licence: 'CC0', tris: a.polycount, size: (a.dimensions || []).map(v => Math.round(v / 10)).join('×') + ' cm', score: words.filter(w => hay.includes(w)).length, strong: words.some(w => id.toLowerCase().includes(w)) };
      }).filter(r => r.score).sort((a, b) => b.score - a.score || b.strong - a.strong);
    },
    async fetch(id, dir) {
      const [files, info] = await Promise.all([json(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`), json(`https://api.polyhaven.com/info/${encodeURIComponent(id)}`)]);
      const g = files.gltf?.['1k']?.gltf || die(`${id} has no glTF download`);
      const main = await save(g.url, path.join(dir, 'model.gltf'), g.md5);
      await Promise.all(Object.entries(g.include || {}).map(([rel, f]) => save(f.url, inside(dir, rel), f.md5)));
      return { file: main, meta: { license: 'CC0', author: Object.keys(info.authors || {}).join(', '), url: `https://polyhaven.com/a/${id}`, title: info.name, realHeight: (info.dimensions || [])[2] / 1000 || 0 } };
    }
  },
  polypizza: {
    async search(words) {
      const d = await json(`https://api.poly.pizza/v1.1/search/${encodeURIComponent(words.join(' '))}?Limit=32`, { 'x-auth-token': need('POLY_PIZZA_KEY') });
      return (d.results || []).map(m => ({ id: m.ID, name: m.Title, licence: licence(m.Licence), raw: m.Licence, tris: m['Tri Count'] })).filter(r => r.licence);
    },
    async fetch(id, dir) {
      const m = await json(`https://api.poly.pizza/v1.1/model/${encodeURIComponent(id)}`, { 'x-auth-token': need('POLY_PIZZA_KEY') });
      return { file: await save(m.Download, path.join(dir, 'model.glb')), meta: { license: m.Licence, author: m.Creator?.Username, url: `https://poly.pizza/m/${id}`, title: m.Title } };
    }
  },
  sketchfab: {
    async search(words) {
      const d = await json(`https://api.sketchfab.com/v3/search?type=models&downloadable=true&count=24&q=${encodeURIComponent(words.join(' '))}`);
      return (d.results || []).map(m => ({ id: m.uid, name: m.name, licence: licence(m.license?.label || m.license?.slug), raw: m.license?.label, tris: m.faceCount, url: m.viewerUrl })).filter(r => r.licence);
    },
    async fetch(id, dir) {
      const h = { Authorization: `Token ${need('SKETCHFAB_TOKEN')}` }, u = `https://api.sketchfab.com/v3/models/${encodeURIComponent(id)}`;
      const m = await json(u, h), lic = m.license?.label || m.license?.slug;
      if (!licence(lic)) die(`licence "${lic}" does not allow our use`);
      const d = await json(u + '/download', h), zip = await save(d.gltf.url, path.join(dir, 'model.zip')), un = path.join(dir, 'x');
      fs.mkdirSync(un); execFileSync('unzip', ['-q', zip, '-d', un]); // unzip refuses ".." paths
      const file = fs.readdirSync(un, { recursive: true }).find(f => /\.gl(tf|b)$/i.test(f)) || die('no glTF inside the download');
      return { file: path.join(un, file), meta: { license: lic, author: m.user?.displayName || m.user?.username, url: m.viewerUrl, title: m.name } };
    }
  }
};

/* ---------- clean-up: true size, on the floor, centred, front to +Z, light enough for the browser ---------- */
const tris = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() || p.getAttribute('POSITION')).getCount() / 3, 0);
async function prepare(file, o) {
  await Promise.all([MeshoptSimplifier.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).setVertexLayout(VertexLayout.SEPARATE);
  const doc = await io.read(file), root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
  root.listAnimations().forEach(a => a.dispose()); root.listSkins().forEach(s => s.dispose()); root.listCameras().forEach(c => c.dispose());
  if (o.only || o.drop) { // some files hold several variants side by side: keep the wanted ones by node name
    const re = new RegExp(o.only || o.drop, 'i'), hit = [];
    scene.traverse(n => { if (n.getMesh() && re.test(n.getName()) !== !!o.only) hit.push(n); });
    hit.forEach(n => n.setMesh(null));
  }
  if (!root.listNodes().some(n => n.getMesh())) throw new Error('no parts left. Node names: ' + root.listNodes().map(n => n.getName()).join(', '));
  await doc.transform(dequantize(), metalRough(), prune(), dedup(), flatten(), join(), weld());
  if (o.glow) { // lamps: the lit part, by material name
    const lit = root.listMaterials().filter(m => new RegExp(o.glow, 'i').test(m.getName()));
    if (!lit.length) throw new Error('--glow matched nothing. Material names: ' + root.listMaterials().map(m => m.getName()).join(', '));
    lit.forEach(m => m.setEmissiveFactor([1, 0.95, 0.86]).setEmissiveTexture(null));
  }
  const t0 = tris(doc), limit = o.tris || MAX_TRIS;
  if (t0 > limit) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: limit / t0, error: 0.01 }));
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [o.tex || 512, o.tex || 512], quality: 82 }), prune(), unpartition());

  // one parent node carries the size, the turn and the move to the floor
  const b0 = getBounds(scene), s0 = b0.max.map((v, i) => v - b0.min[i]);
  // files saved in the wrong unit (10 or 100 times too big) are corrected by the size the source declares
  const unit = o.realHeight && !o.only && !o.drop && Math.abs(Math.log10(s0[1] / o.realHeight)) > 0.5 ? o.realHeight / s0[1] : 1;
  const k = o.height ? o.height / s0[1] : o.width ? o.width / s0[0] : o.scale || unit, a = (o.turn || 0) * Math.PI / 360, t = (o.tip || 0) * Math.PI / 360;
  const base = doc.createNode('model').setScale([k, k, k]).setRotation([Math.cos(a) * Math.sin(t), Math.sin(a) * Math.cos(t), -Math.sin(a) * Math.sin(t), Math.cos(a) * Math.cos(t)]); // tip around the width axis, then turn around the vertical axis
  scene.listChildren().forEach(n => { scene.removeChild(n); base.addChild(n); }); scene.addChild(base);
  const b = getBounds(scene); base.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
  const size = b.max.map((v, i) => Math.round((v - b.min[i]) * 100) / 100);
  const bytes = await io.writeBinary(doc);
  return { bytes, size, tris: Math.round(tris(doc)), nodes: root.listNodes().filter(n => n.getMesh()).map(n => n.getName()) };
}

/* ---------- manifest and generated files ---------- */
const load = () => fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
function build(list) {
  list.sort((a, b) => a.code.localeCompare(b.code)); fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(list, null, 1) + '\n');
  const cat = {};
  list.forEach(m => { cat[m.code] = { type: 'model', name: m.name, w: m.w, d: m.d, h: m.h, extra: true, glb: 'models/' + m.file, thumb: 'models/' + m.code.toLowerCase() + '.webp', look: m.look, ages: m.ages, ...(m.stand ? { stand: m.stand } : {}), ...(m.hang ? { hang: m.hang } : {}), ...(m.mount === 'wall' ? { wallMount: true, z: m.z } : m.mount === 'ceiling' ? { ceiling: true } : m.mount === 'against-wall' ? { wallItem: true } : {}), ...(m.seat ? { seat: m.seat } : {}), ...(m.table ? { table: true } : {}), ...(m.base ? { base: true } : {}), unpriced: true }; });
  fs.writeFileSync(path.join(OUT, 'catalog.js'), `/* Generated by .claude/skills/render-models/scripts/models.mjs from manifest.json. Do not edit by hand. */\n(function (E) {\n  var M = ${JSON.stringify(cat, null, 1)};\n  Object.keys(M).forEach(function (k) { if (!E.CATALOG[k]) E.CATALOG[k] = M[k]; });\n})(typeof module === 'object' && module.exports ? require('../engine.js') : window.MakerEngine);\n`);
  fs.writeFileSync(path.join(OUT, 'CREDITS.md'), '# 3D model credits\n\nCC0 needs no credit. CC-BY does: keep the author and link wherever the model is shown.\nModels from Poly Haven are listed as such, as its API terms ask.\n\n| Code | Model | Author | Licence | Source |\n|---|---|---|---|---|\n' + list.map(m => `| ${m.code} | ${m.title || m.file} | ${m.author} | ${m.license} | ${m.url} |`).join('\n') + '\n');
}
function check(list) {
  const bad = [], seen = new Set();
  list.forEach(m => {
    const e = t => bad.push(`${m.code}: ${t}`), f = path.join(OUT, m.file);
    if (seen.has(m.code)) e('duplicate code'); seen.add(m.code);
    if (!licence(m.license)) e('licence not allowed: ' + m.license);
    if (!m.author || !/^https:\/\//.test(m.url || '')) e('missing author or source link');
    if (!fs.existsSync(f)) return e('missing file ' + m.file);
    if (fs.statSync(f).size > MAX_BYTES) e(`file is ${Math.round(fs.statSync(f).size / 1024)} KB, limit ${MAX_BYTES / 1024}`);
    if ([m.w, m.d, m.h].some(v => !(v > 0.02 && v < 4))) e(`size looks wrong: ${m.w}×${m.d}×${m.h} m`);
    if (m.mount !== 'ceiling' && m.h > 2.4) e('taller than a door frame allows (2.4 m)');
  });
  return bad;
}

async function register(file, meta, o) {
  if (!/^[A-Z]{1,3}\d{1,3}$/.test(o.code || '')) die('--code is required, like M07');
  if (!o.name) die('--name is required (Hebrew, as the client will read it)');
  const lic = licence(meta.license); if (!lic) die(`licence "${meta.license || 'unknown'}" does not allow our use. Only CC0 and CC-BY`);
  if (!meta.author || !/^https:\/\//.test(meta.url || '')) die('the author and an https source link are required');
  const r = await prepare(file, { ...o, realHeight: meta.realHeight }), slug = o.code.toLowerCase(), list = load().filter(m => m.code !== o.code);
  if (r.bytes.length > MAX_BYTES) die(`still ${Math.round(r.bytes.length / 1024)} KB after compression. Try --tris 8000 or --tex 256`);
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, slug + '.glb'), r.bytes);
  const m = { code: o.code, name: o.name, look: o.look || meta.title, ages: o.ages || 'all', mount: o.mount || 'floor', w: o.stand ? Math.max(0.5, r.size[0]) : r.size[0], d: o.stand ? Math.max(0.45, r.size[2]) : r.size[2] /* a stand needs a stable footprint */, h: Math.round((r.size[1] + (o.stand || 0) + (o.hang || 0)) * 100) / 100, ...(o.stand ? { stand: o.stand } : {}), ...(o.hang ? { hang: o.hang } : {}), ...(o.seat ? { seat: o.seat } : {}), ...(o.z ? { z: o.z } : {}), ...(o.table ? { table: true } : {}), ...(o.base ? { base: true } : {}), file: slug + '.glb', title: meta.title, license: lic, author: meta.author, url: meta.url };
  list.push(m); build(list);
  console.log(`${m.code} ${m.title}: ${Math.round(m.w * 100)}×${Math.round(m.d * 100)}×${Math.round(m.h * 100)} cm, ${r.tris} triangles, ${Math.round(r.bytes.length / 1024)} KB, ${lic}`);
  if (process.env.VERBOSE) console.log('  parts: ' + r.nodes.join(', '));
}

const NUM = new Set(['height', 'width', 'scale', 'turn', 'tip', 'stand', 'hang', 'seat', 'z', 'tris', 'tex']);
function parse(argv) {
  const o = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue; }
    const k = argv[i].slice(2); if (k === 'table' || k === 'base') { o[k] = true; continue; }
    const v = argv[++i]; if (v === undefined) die(`--${k} needs a value`);
    o[k] = NUM.has(k) ? Number(v) : v; if (NUM.has(k) && !Number.isFinite(o[k])) die(`--${k} must be a number`);
  }
  return { o, pos };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2), { o, pos } = parse(rest);
  if (cmd === 'search') {
    const words = pos.join(' ').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) die('what to search for?');
    const names = o.source ? [o.source] : ['polyhaven', ...(process.env.POLY_PIZZA_KEY ? ['polypizza'] : []), ...(process.env.SKETCHFAB_TOKEN ? ['sketchfab'] : [])];
    for (const n of names) {
      const s = SOURCES[n] || die('unknown source ' + n);
      try { const rows = await s.search(words); console.log(`## ${n}: ${rows.length} usable`); rows.slice(0, 20).forEach(r => console.log([r.id, r.name, r.licence, r.size, r.tris && r.tris + ' tris', r.url].filter(Boolean).join(' | '))); }
      catch (e) { console.log(`## ${n}: ${e.message}`); process.exitCode = 1; }
    }
  } else if (cmd === 'add' || cmd === 'import') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'model-'));
    try {
      if (cmd === 'add') { const s = SOURCES[pos[0]] || die('unknown source ' + pos[0]); if (!pos[1]) die('which model id?'); const r = await s.fetch(pos[1], dir); await register(r.file, r.meta, o); }
      else { if (!pos[0] || !fs.existsSync(pos[0])) die('file not found'); await register(path.resolve(pos[0]), { license: o.license, author: o.author, url: o.url, title: o.title || path.basename(pos[0]) }, o); }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  } else if (cmd === 'remove') {
    const list = load(), m = list.find(x => x.code === pos[0]) || die('no such code'); [m.file, m.code.toLowerCase() + '.webp'].forEach(f => fs.rmSync(path.join(OUT, f), { force: true })); build(list.filter(x => x !== m)); console.log('removed ' + m.code);
  } else if (cmd === 'build') { build(load()); console.log('built'); }
  else if (cmd === 'check') { const bad = check(load()); if (bad.length) { console.error(bad.join('\n')); process.exit(1); } console.log(`${load().length} models OK`); }
  else die('commands: search, add, import, remove, build, check');
}
// Node's fetch ignores HTTPS_PROXY unless this is set when it starts
function viaProxy() {
  if (!(process.env.HTTPS_PROXY || process.env.https_proxy) || process.env.NODE_USE_ENV_PROXY) return false;
  const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' } }); process.exitCode = r.status ?? 1; return true;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url) && !viaProxy()) main().catch(e => die(e.message));
