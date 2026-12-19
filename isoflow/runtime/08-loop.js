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
  for (const L of labels) { v3.copy(L.pos).project(cam); L.el.style.transform = 'translate(' + ((v3.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - v3.y) / 2 * h).toFixed(1) + 'px) translate(-50%,-100%)'; }
}
function loop(now) {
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
  get routes() { return routes.map(r => ({ floor: r.a.f, from: r.a.id, to: r.b.id, pts: r.pts, bridges: r.bridges.length, bends: r.bends, tight: r.tight, relaxed: r.relaxed })); } };
