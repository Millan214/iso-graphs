/* ---------- tamaño, primer dibujo y bucle ---------- */
function resize() {
  const w = window.innerWidth, h = window.innerHeight, asp = w / Math.max(1, h);
  renderer.setSize(w, h); cam.left = -VH * asp / 2; cam.right = VH * asp / 2; cam.top = VH / 2; cam.bottom = -VH / 2; cam.updateProjectionMatrix(); dirty = true;
}
new ResizeObserver(resize).observe(document.body);
resize();
rebuild();
Object.assign(st, fit(VIEWS.iso));

const v3 = new T.Vector3();
function updLabels() {
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, u = ppu();
  labelsEl.classList.toggle('tiny', u < 5);
  labelsEl.style.setProperty('--fs', Math.max(11, Math.min(17, u * .5)).toFixed(1) + 'px');
  // silueta en pantalla de cada valla abierta: las etiquetas de las plantas de abajo que quedan detrás no se ven
  const fences = [];
  for (const id of openChain) {
    const F = floorOf(id), q = floorOrigin(id); if (F.t !== 1 || !F.box || !q) continue;
    const [x0, z0, x1, z1] = F.box, pts = [];
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) for (const y of [0, WALL_H]) { v3.set(q.x + x, q.y + y, q.z + z).project(cam); pts.push([(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]); }
    fences.push({ lv: levelOf(id), hull: hull(pts) });
  }
  for (const L of labels) {
    v3.copy(L.pos).project(cam); const sx = (v3.x + 1) / 2 * w, sy = (1 - v3.y) / 2 * h;
    L.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%)';
    const lv = levelOf(L.n.f);
    L.el.classList.toggle('under', fences.some(f => f.lv > lv && !L.el.classList.contains('opened') && inHull(f.hull, sx, sy)));
  }
}
// envolvente convexa (cadena monótona) y punto dentro de ella
function hull(p) {
  p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function inHull(H, x, y) {
  for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; }
  return H.length > 2;
}
let lastNow = 0;
function loop(now) {
  // abrir y cerrar procesos (04b-floors.js); un fotograma lento no se salta la animación
  if (stepFloors(lastNow ? Math.min(64, now - lastNow) : 16)) dirty = true;
  lastNow = now;
  if (anim) {
    const k = Math.min(1, (now - anim.t0) / anim.ms), e = k < .5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
    for (const key of ['tx', 'tz', 'zoom', 'el', 'az']) st[key] = anim.from[key] + (anim.to[key] - anim.from[key]) * e;
    if (k >= 1) anim = null; dirty = true;
  }
  if (!reduce) flowT.value = now * .0011; // los destellos del flujo redibujan cada fotograma
  if (dirty) { dirty = false; applyCam(); renderer.render(scene, cam); updLabels(); }
  else if (!reduce) renderer.render(scene, cam);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* con la fuente cargada se redibujan los textos pintados en lienzo (zonas e iconos de las fuentes) */
const fontsReady = document.fonts && document.fonts.load ? Promise.race([document.fonts.load('800 120px Nunito'), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve();
fontsReady.catch(() => {}).then(() => { makeZoneLabels(); for (const o of srcTops) drawSrcTop(o); });

// acceso para depurar desde la consola
// project(x, z, y): punto de la cuadrícula → coordenadas de pantalla (para pruebas que simulan el puntero)
window.isoflow = { spec: SPEC, layout,
  // x, z en coordenadas de la planta activa
  project(x, z, y = 0) { applyCam(); const o = floorOrigin(activeFloor) || ZERO, p = new T.Vector3(o.x + x, o.y + y, o.z + z).project(cam), b = renderer.domElement.getBoundingClientRect(); return { x: b.left + (p.x + 1) / 2 * b.width, y: b.top + (1 - p.y) / 2 * b.height }; },
  // abrir y cerrar procesos desde pruebas: open(id) expande un proceso de la planta activa, close(k) deja k abiertos
  open: id => openFloor(id), close: k => closeFloor(k), get floor() { return activeFloor; }, get chain() { return [...openChain]; },
  get routes() { return routes.map(r => ({ floor: r.a.f, from: r.a.id, to: r.b.id, pts: r.pts, bridges: r.bridges.length, bends: r.bends, tight: r.tight, relaxed: r.relaxed })); } };
