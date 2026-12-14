/* ---------- etiquetas HTML sobre los nodos ---------- */
const labels = [];
for (const n of NODES) {
  if (!n.label) continue;
  const el = document.createElement('div'); el.className = 'lb'; el.textContent = n.label;
  el.style.color = '#' + new T.Color(COL[n.tier]).getHexString();
  labelsEl.appendChild(el);
  labels.push({ id: n.id, el, pos: new T.Vector3() });
}
let nb = {};

/* ---------- reconstrucción tras cualquier cambio ---------- */
const statsEl = document.getElementById('stats');
function rebuild() {
  for (const n of NODES) n.grp.position.set(n.x, 0, n.z);
  for (const L of labels) { const n = byId[L.id]; L.pos.set(n.x, n.ht + .35, n.z); }
  buildZones(); routeAll(); buildRoutes();
  nb = {}; for (const n of NODES) nb[n.id] = new Set([n.id]);
  for (const r of routes) { nb[r.a.id].add(r.b.id); nb[r.b.id].add(r.a.id); }
  statsEl.textContent = routes.length + ' ' + TXT.routes + ' · ' + nBridges + ' ' + TXT.bridges + (nRelax ? ' · ' + nRelax + ' ' + TXT.relaxed : '') + (nUnrouted ? ' · ' + nUnrouted + ' ' + TXT.unrouted : '');
  // estado legible por `isoflow shot` y por pruebas
  Object.assign(document.body.dataset, { isoflow: 'ready', routes: routes.length, bridges: nBridges, relaxed: nRelax, unrouted: nUnrouted });
  focus();
}

/* ---------- cámara: isométrica fija, desplazamiento y zoom ---------- */
const ISO = Math.atan(Math.SQRT1_2), TOP = Math.PI / 2, VH = 34;
const st = { tx: 0, tz: 0, zoom: 1, el: ISO };
let anim = null;
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function applyCam() {
  const c = Math.cos(st.el), s = Math.sin(st.el), D = 200;
  cam.position.set(st.tx + D * c * Math.SQRT1_2, D * s, st.tz + D * c * Math.SQRT1_2);
  cam.up.set(-1, 0, -1).normalize(); cam.lookAt(st.tx, 0, st.tz);
  cam.zoom = st.zoom; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), ndc = new T.Vector2();
function setNdc(cx, cy) { const b = renderer.domElement.getBoundingClientRect(); ndc.set((cx - b.left) / b.width * 2 - 1, -((cy - b.top) / b.height) * 2 + 1); }
function groundAt(cx, cy) { applyCam(); setNdc(cx, cy); ray.setFromCamera(ndc, cam); const p = new T.Vector3(); ray.ray.intersectPlane(plane, p); return p; }
const ppu = () => renderer.domElement.clientHeight / ((cam.top - cam.bottom) / cam.zoom);
const clampZ = z => Math.min(12, Math.max(.25, z));
function zoomAt(cx, cy, f) { const g0 = groundAt(cx, cy); st.zoom = clampZ(st.zoom * f); const g1 = groundAt(cx, cy); st.tx += g0.x - g1.x; st.tz += g0.z - g1.z; dirty = true; }
// encuadre que muestra todo el diagrama dejando sitio a la cabecera y al pie
function fit(el) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of zoneBoxes) { x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); }
  for (const n of NODES) { x0 = Math.min(x0, n.x - 2); x1 = Math.max(x1, n.x + 2); z0 = Math.min(z0, n.z - 2); z1 = Math.max(z1, n.z + 2); }
  const keep = { ...st }; st.tx = (x0 + x1) / 2; st.tz = (z0 + z1) / 2; st.el = el; st.zoom = 1; applyCam();
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; const v = new T.Vector3();
  for (const X of [x0 - 2, x1]) for (const Z of [z0 - 2, z1]) for (const Yy of [0, 2.8]) { v.set(X, Yy, Z).applyMatrix4(cam.matrixWorldInverse); a = Math.min(a, v.x); b = Math.max(b, v.x); c = Math.min(c, v.y); d = Math.max(d, v.y); }
  const vw = cam.right - cam.left, vh = cam.top - cam.bottom, top = 86, bot = 40, hp = renderer.domElement.clientHeight || 1;
  const zoom = clampZ(Math.min(vw / (b - a), vh * (1 - (top + bot) / hp) / (d - c)) * .94);
  const mx = (a + b) / 2, my = (c + d) / 2;
  const r = new T.Vector3(1, 0, -1).normalize(), up = new T.Vector3(-1, 0, -1).normalize(), sn = Math.max(.2, Math.sin(el));
  const shiftY = my + ((top - bot) / 2) / hp * vh / zoom;
  const res = { tx: st.tx + r.x * mx + up.x * shiftY / sn, tz: st.tz + r.z * mx + up.z * shiftY / sn, zoom, el };
  Object.assign(st, keep); return res;
}
function tweenTo(to, ms) {
  if (reduce || !ms) { Object.assign(st, to); anim = null; dirty = true; return; }
  anim = { from: { ...st }, to: { ...st, ...to }, t0: performance.now(), ms };
}
function setViewBtns(el) { document.getElementById('bIso').setAttribute('aria-pressed', String(el === ISO)); document.getElementById('bTop').setAttribute('aria-pressed', String(el === TOP)); }
document.getElementById('bIso').onclick = () => { setViewBtns(ISO); tweenTo({ el: ISO }, 450); };
document.getElementById('bTop').onclick = () => { setViewBtns(TOP); tweenTo({ el: TOP }, 450); };
document.getElementById('bReset').onclick = () => { setViewBtns(ISO); sel = null; hov = null; focus(); tweenTo(fit(ISO), 550); };
