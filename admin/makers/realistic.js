/* תמונה ריאליסטית (אייל 24.12): מעקב קרני אור (path tracing) על אותה סצנה בדיוק, בדפדפן, בלי שרת ובלי קרדיטים.
   הספרייה נטענת רק בלחיצה. three-gpu-pathtracer (MIT) נעול על 0.0.23: גרסאות חדשות דורשות three 0.187 ומעלה.
   הסצנה מועתקת ומאוחדת לפי חומר, כי הספרייה מבלבלת חומרים כשמוסרים לה מאות גופים עם מערכי חומרים. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const LIGHT0 = { sun: 5, outside: 1.1, ceiling: 0.28, exposure: 0.72 };

const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

/* חלק מגאומטריה (קבוצת חומר) → גאומטריה נקייה בקואורדינטות עולם */
function part(src, start, count, matrix) {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = src.attributes[k], out = new Float32Array(count * n);
    if (a) out.set(a.array.subarray(start * n, (start + count) * n));
    g.setAttribute(k, new THREE.BufferAttribute(out, n));
  }
  return g.applyMatrix4(matrix);
}
/* חומרים בלי תמונה שנראים אותו דבר נספרים כחומר אחד */
const matKey = m => m.map || m.transparent ? m.uuid : [m.type, m.color && m.color.getHex(), m.roughness, m.metalness, m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.side].join();

export function flatten(scene) {
  scene.updateMatrixWorld(true);
  const by = new Map(), m4 = new THREE.Matrix4();
  const add = (m, g) => { const k = matKey(m); if (!by.has(k)) by.set(k, { m, gs: [] }); by.get(k).gs.push(g); };
  scene.traverse(o => {
    if (!o.isMesh || !shown(o)) return;
    const multi = Array.isArray(o.material), g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const parts = multi && o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    parts.forEach(p => {
      const m = multi ? o.material[p.materialIndex] : o.material; if (!m) return;
      if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); add(m, part(g, p.start, p.count, m4.premultiply(o.matrixWorld))); }
      else { const pg = part(g, p.start, p.count, o.matrixWorld); if (o.userData.outside) pg.userData.outside = true; add(m, pg); }
    });
  });
  return [...by.values()].map(({ m, gs }) => ({ m, outside: !!gs[0].userData.outside, geometry: mergeGeometries(gs) }));
}

function lightScene(src, Gradient, LIGHT) {
  const S = new THREE.Scene(), own = [];
  const keep = x => { own.push(x); return x; };
  flatten(src).forEach(({ m, outside, geometry }) => {
    keep(geometry); let mm = m;
    if (outside) { // הנוף מחוץ לחלון מאיר את החדר, ולא חוסם את השמש
      mm = keep(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: m.map, emissiveIntensity: LIGHT.outside, roughness: 1 })); mm.castShadow = false;
    } else if (m.emissive && m.emissive.getHex() === 0xe8e8e8) { mm = keep(m.clone()); mm.emissiveIntensity = LIGHT.ceiling; } // תקרה: אור כללי רך
    S.add(new THREE.Mesh(geometry, mm));
  });
  src.traverse(o => {
    if (!o.isDirectionalLight) return;
    const l = new THREE.DirectionalLight(o.color.clone().lerp(new THREE.Color(0xffffff), 0.5), LIGHT.sun); o.getWorldPosition(l.position); o.target.getWorldPosition(l.target.position); S.add(l, l.target);
  });
  const sky = keep(new Gradient()); sky.topColor.set(0xffffff); sky.bottomColor.set(0xd9d2c6); sky.update();
  S.environment = sky; S.background = sky; S.updateMatrixWorld(true);
  return { S, own };
}

/* מתחיל ציור. מחזיר { canvas, finish(), cancel(), done } ; done = Promise של תמונת JPEG, או null אם בוטל.
   opts: width, height, samples (יעד), maxMs (תקרת זמן), onProgress(0..1, samples) */
export async function traceScene(scene, camera, opts) {
  const { WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial } = await import('three-gpu-pathtracer');
  const o = Object.assign({ width: 1200, height: 900, samples: 250, maxMs: 120000, onProgress: () => {} }, opts);
  const LIGHT = Object.assign({}, LIGHT0, o.light);
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(o.width, o.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = LIGHT.exposure;
  const cam = camera.clone(); cam.aspect = o.width / o.height; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const { S, own } = lightScene(scene, GradientEquirectTexture, LIGHT);
  const pt = new WebGLPathTracer(renderer);
  let stop = false, cancelled = false, raf = 0;
  const free = () => { cancelAnimationFrame(raf); try { pt.dispose(); } catch (e) {} own.forEach(x => x.dispose()); renderer.dispose(); renderer.forceContextLoss(); };
  try {
    Object.assign(pt, { bounces: 6, filterGlossyFactor: 0.5, renderDelay: 0, fadeDuration: 0, minSamples: 1, dynamicLowRes: false, rasterizeScene: false });
    pt.tiles.set(3, 3); pt.textureSize.set(1024, 1024); // אריחים קטנים כדי שהדף לא ייתקע במחשב חלש
    pt.setScene(S, cam);
  } catch (e) { free(); throw e; }
  const done = new Promise((res, rej) => {
    let t0 = 0, fence = null; const gl = renderer.getContext();
    const step = () => {
      try {
        if (cancelled) { free(); return res(null); }
        // מחכים שהכרטיס הגרפי יסיים את הדגימה הקודמת. בלי זה הספירה רצה קדימה והדפדפן נתקע על תור ארוך
        if (fence) { const st = gl.clientWaitSync(fence, 0, 0); if (st === gl.TIMEOUT_EXPIRED) { raf = requestAnimationFrame(step); return; } gl.deleteSync(fence); fence = null; }
        pt.renderSample(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
        if (!t0 && pt.samples >= 1) t0 = performance.now(); // הזמן נספר רק אחרי שההכנה הסתיימה
        const el = t0 ? performance.now() - t0 : 0;
        o.onProgress(Math.min(1, Math.max(pt.samples / o.samples, el / o.maxMs)), Math.floor(pt.samples));
        if (pt.samples < 1 || (!stop && pt.samples < o.samples && el < o.maxMs)) { raf = requestAnimationFrame(step); return; }
        const dm = new DenoiseMaterial(), q = new FullScreenQuad(dm); // ניקוי הגרעיניות שנשארה, חזק יותר כשיש מעט דגימות
        dm.map = pt.target.texture; dm.sigma = pt.samples < 80 ? 5 : 3; dm.threshold = Math.min(0.3, 0.8 / Math.sqrt(pt.samples)); dm.kSigma = 1.5;
        q.render(renderer); q.dispose(); dm.dispose();
        const url = renderer.domElement.toDataURL('image/jpeg', 0.88); free(); res(url);
      } catch (e) { free(); rej(e); }
    };
    raf = requestAnimationFrame(step);
  });
  return { canvas: renderer.domElement, done, finish: () => { stop = true; }, cancel: () => { cancelled = true; } };
}
