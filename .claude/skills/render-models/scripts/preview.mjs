#!/usr/bin/env node
/* Draws every model in the manifest: one thumbnail each (used by the tool's gallery) and one contact sheet to look at.
   node preview.mjs [sheet.png]     On the sheet: red pole = 1 metre, green line on the floor = the FRONT side. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), OUT = process.env.MODELS_DIR || path.resolve(here, '../../../../admin/makers/models');
const req = createRequire(import.meta.url); let pw;
try { pw = req('playwright'); } catch { pw = req(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); }
const list = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')), sheet = path.resolve(process.argv[2] || 'models-sheet.png');
const page0 = `<!doctype html><style>body{margin:0;font:13px sans-serif;background:#fff;width:1240px;display:flex;flex-wrap:wrap}figure{margin:4px;width:240px}img{width:240px;height:180px;display:block}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(480, 360); R.toneMapping = THREE.ACESFilmicToneMapping;
const env = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
window.shot = async (m, guides) => {
  const g = (await new GLTFLoader().loadAsync('/m/' + m.file)).scene, s = new THREE.Scene(); s.background = new THREE.Color(m.mount === 'ceiling' ? 0x8a949c : 0xf4f2ee); s.environment = env;
  const l = new THREE.DirectionalLight(0xffffff, 2); l.position.set(2, 4, 3); s.add(l, g);
  const y = m.stand || 0; g.position.y = y; if (y) { const b = new THREE.Mesh(new THREE.BoxGeometry(m.w, y, m.d), new THREE.MeshStandardMaterial({ color: 0xe9d3b0 })); b.position.y = y / 2; s.add(b); }
  if (guides) { const p = new THREE.Mesh(new THREE.BoxGeometry(.02, 1, .02), new THREE.MeshBasicMaterial({ color: 0xdd2222 })); p.position.set(-m.w / 2 - .12, .5, 0); const f = new THREE.Mesh(new THREE.BoxGeometry(m.w, .01, .02), new THREE.MeshBasicMaterial({ color: 0x119944 })); f.position.set(0, 0, m.d / 2 + .06); s.add(p, f); }
  const bb = new THREE.Box3().setFromObject(s), c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length() / 2, cam = new THREE.PerspectiveCamera(30, 4 / 3, .01, 100);
  cam.position.copy(c).add(new THREE.Vector3(.55, .42, .75).normalize().multiplyScalar(r / Math.sin(Math.PI / 12) * .98)); cam.lookAt(c); R.render(s, cam);
  return R.domElement.toDataURL('image/webp', .85);
}; window.ready = 1;
</script><body></body>`;
const browser = await pw.chromium.launch(), page = await browser.newPage({ viewport: { width: 1240, height: 800 } });
page.on('pageerror', e => console.error('page: ' + e.message));
const three = path.join(here, 'node_modules/three');
await page.route('http://preview.local/**', r => {
  const p = decodeURIComponent(new URL(r.request().url()).pathname); if (p === '/') return r.fulfill({ contentType: 'text/html', body: page0 });
  const f = p.startsWith('/three/') ? path.join(three, p.slice(7)) : path.join(OUT, p.slice(3));
  return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }) : r.fulfill({ status: 404 });
});
await page.goto('http://preview.local/'); await page.waitForFunction(() => window.ready);
for (const m of list) {
  const t = await page.evaluate(m => window.shot(m, false), m); fs.writeFileSync(path.join(OUT, m.code.toLowerCase() + '.webp'), Buffer.from(t.split(',')[1], 'base64'));
  await page.evaluate(async m => { const f = document.createElement('figure'), i = new Image(); i.src = await window.shot(m, true); await i.decode(); f.append(i, `${m.code} ${m.title} ${Math.round(m.w * 100)}×${Math.round(m.d * 100)}×${Math.round(m.h * 100)}`); document.body.append(f); }, m);
}
await page.screenshot({ path: sheet, fullPage: true }); await browser.close(); console.log(`${list.length} models drawn: ${sheet}`);
