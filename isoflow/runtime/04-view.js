/* ---------- etiquetas HTML sobre los nodos ---------- */
const labels = [];
function mountLabel(n) {
  // un nodo sin texto propio (lo nombra su zona) lleva una etiqueta vacía: solo se ve, con el candado, si está bloqueado
  const el = document.createElement('div'); el.className = n.label ? 'lb' : 'lb bare'; el.textContent = n.label || '';
  el.style.color = '#' + new T.Color(COL[n.tier]).getHexString();
  labelsEl.appendChild(el);
  labels.push({ id: n.id, n, el, pos: new T.Vector3() });
}
for (const n of NODES) mountLabel(n);
let nb = {};

/* posición y estado de cada etiqueta. Se ven las de las plantas abiertas cuando su cuadrícula ha terminado de subir. Las
   de las plantas de abajo se apagan lo mismo que sus nodos bajo la cuadrícula (updLabels, en 08-loop.js). Un proceso con
   nodos dentro lleva una marca. */
function syncLabels() {
  for (const L of labels) {
    const n = byId[L.id], o = floorOrigin(n.f) || ZERO;
    L.baseY = o.y; L.pos.set(o.x + n.x, o.y + n.ht + .35, o.z + n.z);
    const ready = !n.f || (floorOf(n.f).t === 1 && floorShown(n.f));
    L.el.classList.toggle('locked', n.lock);
    L.el.classList.toggle('away', !ready);   // mientras sube o baja su planta, sin etiqueta
    L.el.classList.toggle('nest', n.kind === 'process' && NODES.some(c => c.f === n.id));
  }
  dirty = true;
}

/* ---------- reconstrucción tras cualquier cambio ---------- */
const statsEl = document.getElementById('stats');
function rebuild() {
  checkChain();   // un proceso abierto puede haber desaparecido (deshacer, cargar un diseño, borrar)
  // objetos añadidos o quitados desde el último dibujo (menú contextual, deshacer, cargar un diseño)
  for (const n of retired) unmountNode(n); retired = [];
  for (let i = labels.length - 1; i >= 0; i--) if (byId[labels[i].id] !== labels[i].n) { labels[i].el.remove(); labels.splice(i, 1); }
  for (const n of NODES) { if (!n.grp) mountNode(n); if (!labels.some(L => L.n === n)) mountLabel(n); }
  for (const L of labels) { const n = byId[L.id]; if (n.added && L.el.textContent !== n.label) L.el.textContent = n.label; }
  for (const n of NODES) { if (n.meshKey !== n.hx + ',' + n.hz) buildNodeMesh(n); n.grp.position.set(n.x, 0, n.z); }
  buildZones(); routeAll();
  // cada planta abierta en su sitio y la cuadrícula a su altura (04b-floors.js); las asas, los márgenes y la flecha nueva
  // se dibujan en la planta activa
  placeFloors();
  for (const g of [handleGroup, marginGroup, linkGroup]) if (g.parent !== floorOf(activeFloor).grp) floorOf(activeFloor).grp.add(g);
  syncLabels();
  nb = {}; for (const n of NODES) nb[n.id] = new Set([n.id]);
  for (const r of routes) { nb[r.a.id].add(r.b.id); nb[r.b.id].add(r.a.id); }
  // el pie cuenta las rutas de la planta que se ve; data-* cuenta todas (lo comparan `finalize` y las pruebas)
  const S = floorOf(activeFloor), nR = S.routes.length, st0 = S.stat;
  statsEl.textContent = (activeFloor ? TXT.level + ' ' + openChain.length + ' · ' : '') + nR + ' ' + TXT.routes + ' · ' + st0.bridges + ' ' + TXT.bridges + (st0.relaxed ? ' · ' + st0.relaxed + ' ' + TXT.relaxed : '') + (st0.unrouted ? ' · ' + st0.unrouted + ' ' + TXT.unrouted : '');
  // estado legible por `isoflow shot` y por pruebas
  Object.assign(document.body.dataset, { isoflow: 'ready', routes: routes.length, bridges: nBridges, relaxed: nRelax, tight: nTight, unrouted: nUnrouted, floor: activeFloor });
  focus();
  if (!infoEl.hidden) renderInfo();
}

/* ---------- cámara: isométrica fija, desplazamiento y zoom ---------- */
// el: elevación de la cámara · az: rumbo horizontal desde el que mira (π/4 = desde +x+z, el isométrico clásico).
// La vista superior gira 45° (az 0, desde +x): la cuadrícula queda recta en pantalla y los nombres de zona, en horizontal.
const ISO = Math.atan(Math.SQRT1_2), TOP = Math.PI / 2, VH = 34;
const VIEWS = { iso: { el: ISO, az: Math.PI / 4 }, top: { el: TOP, az: 0 } };
let view = 'iso';
const st = { tx: 0, tz: 0, zoom: 1, ...VIEWS.iso };
// ejes del suelo que se ven hacia la derecha y hacia arriba en pantalla con el rumbo az
const camRight = az => new T.Vector3(Math.sin(az), 0, -Math.cos(az)), camUp = az => new T.Vector3(-Math.cos(az), 0, -Math.sin(az));
let anim = null;
// altura a la que mira la cámara: la de la cuadrícula (flood, en 04b-floors.js). Al subir una planta la cámara sube con
// ella, así que la cuadrícula se queda en el mismo sitio de la pantalla y las plantas de abajo se hunden.
let camY = 0, camGoal = 0;
// la cámara no va pegada a la cuadrícula: la sigue con un poco de retraso (CAM_LAG ms), para que el movimiento sea más natural
const CAM_LAG = 170;
function stepCam(dt) {
  const d = camGoal - camY; if (!d) return false;
  camY = reduce || Math.abs(d) < .002 ? camGoal : camY + d * (1 - Math.exp(-dt / CAM_LAG));
  return true;
}
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function applyCam() {
  const c = Math.cos(st.el), s = Math.sin(st.el), D = 200;
  cam.position.set(st.tx + D * c * Math.cos(st.az), camY + D * s, st.tz + D * c * Math.sin(st.az));
  cam.up.copy(camUp(st.az)); cam.lookAt(st.tx, camY, st.tz);
  // el texto de las fuentes gira con la cámara: inclinado en isométrica, horizontal en la vista superior
  const rot = (VIEWS.iso.az - st.az) * 2; for (const o of srcTops) o.tex.rotation = rot;
  cam.zoom = st.zoom; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), ndc = new T.Vector2();
function setNdc(cx, cy) { const b = renderer.domElement.getBoundingClientRect(); ndc.set((cx - b.left) / b.width * 2 - 1, -((cy - b.top) / b.height) * 2 + 1); }
// punto del suelo de la planta activa bajo el puntero, en sus coordenadas locales
function groundAt(cx, cy) {
  const o = floorOrigin(activeFloor) || ZERO; plane.constant = -o.y;
  applyCam(); setNdc(cx, cy); ray.setFromCamera(ndc, cam); const p = new T.Vector3(); ray.ray.intersectPlane(plane, p); p.x -= o.x; p.z -= o.z; return p;
}
const ppu = () => renderer.domElement.clientHeight / ((cam.top - cam.bottom) / cam.zoom);
const clampZ = z => Math.min(12, Math.max(.25, z));
function zoomAt(cx, cy, f) { const g0 = groundAt(cx, cy); st.zoom = clampZ(st.zoom * f); const g1 = groundAt(cx, cy); st.tx += g0.x - g1.x; st.tz += g0.z - g1.z; dirty = true; }
// encuadre que muestra el diagrama entero (la huella de los nodos y zonas de todas las plantas, a la altura de la
// cuadrícula) dejando sitio a la cabecera y al pie. No depende de la planta abierta: la cámara sube y baja con la
// cuadrícula (camY), así que el encuadre sigue valiendo.
// want: vista de VIEWS (por defecto, la actual)
function fit(want = VIEWS[view]) {
  const { el, az } = want, B = new Map();   // planta → [x0, z0, x1, z1, y] en el mundo
  const grow = (f, a, b, c, d) => {
    let q = B.get(f); if (q === undefined) { const o = floorOrigin(f); q = o ? [Infinity, Infinity, -Infinity, -Infinity, o] : null; B.set(f, q); }
    if (q) { const o = q[4]; q[0] = Math.min(q[0], o.x + a); q[1] = Math.min(q[1], o.z + b); q[2] = Math.max(q[2], o.x + c); q[3] = Math.max(q[3], o.z + d); }
  };
  for (const zn of ZONES) if (zn.box) grow(zn.f, ...zn.box);
  for (const n of NODES) grow(n.f, n.x - 2, n.z - 2, n.x + 2, n.z + 2);
  const boxes = [...B.values()].filter(Boolean);
  if (!boxes.length) boxes.push([-6, -6, 6, 6, ZERO]);   // diagrama vacío
  const x0 = Math.min(...boxes.map(q => q[0])), z0 = Math.min(...boxes.map(q => q[1])), x1 = Math.max(...boxes.map(q => q[2])), z1 = Math.max(...boxes.map(q => q[3]));
  const keep = { ...st }; st.tx = (x0 + x1) / 2; st.tz = (z0 + z1) / 2; st.el = el; st.az = az; st.zoom = 1; applyCam();
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; const v = new T.Vector3();
  for (const q of boxes) for (const X of [q[0] - 2, q[2]]) for (const Z of [q[1] - 2, q[3]]) for (const Yy of [camY, camY + 2.8]) { v.set(X, Yy, Z).applyMatrix4(cam.matrixWorldInverse); a = Math.min(a, v.x); b = Math.max(b, v.x); c = Math.min(c, v.y); d = Math.max(d, v.y); }
  const vw = cam.right - cam.left, vh = cam.top - cam.bottom, top = 86, bot = 40, hp = renderer.domElement.clientHeight || 1;
  const zoom = clampZ(Math.min(vw / (b - a), vh * (1 - (top + bot) / hp) / (d - c)) * .94);
  const mx = (a + b) / 2, my = (c + d) / 2;
  const r = camRight(az), up = camUp(az), sn = Math.max(.2, Math.sin(el));
  const shiftY = my + ((top - bot) / 2) / hp * vh / zoom;
  const res = { tx: st.tx + r.x * mx + up.x * shiftY / sn, tz: st.tz + r.z * mx + up.z * shiftY / sn, zoom, el, az };
  Object.assign(st, keep); return res;
}
function tweenTo(to, ms) {
  if (reduce || !ms) { Object.assign(st, to); anim = null; dirty = true; return; }
  anim = { from: { ...st }, to: { ...st, ...to }, t0: performance.now(), ms };
}
/* ---------- vista isométrica / superior: un conmutador junto al menú, siempre a mano ---------- */
const bView = document.getElementById('bView');
// si el encuadre es el de «ver todo» (no se ha desplazado ni acercado), la otra vista también lo encuadra todo;
// si no, gira sobre el centro de la pantalla y conserva el zoom
function setView(v, ms = 450) {
  const f = fit(), whole = !anim && Math.hypot(st.tx - f.tx, st.tz - f.tz) < .5 && Math.abs(st.zoom / f.zoom - 1) < .03;
  view = v; bView.setAttribute('aria-pressed', String(v === 'top'));
  tweenTo(whole ? fit(VIEWS[v]) : VIEWS[v], ms);
}
bView.onclick = () => { closeMenu(); setView(view === 'top' ? 'iso' : 'top'); };
/* ---------- menú (hamburguesa) con los botones de vista, deshacer y diseños ---------- */
const bMenu = document.getElementById('bMenu'), menuEl = document.getElementById('menu');
function openMenu() { menuEl.hidden = false; bMenu.setAttribute('aria-expanded', 'true'); }
function closeMenu(refocus) { if (menuEl.hidden) return; menuEl.hidden = true; bMenu.setAttribute('aria-expanded', 'false'); if (refocus) bMenu.focus(); }
bMenu.onclick = () => menuEl.hidden ? openMenu() : closeMenu();
// una acción cierra el menú, salvo Deshacer, que se puede pulsar varias veces seguidas
menuEl.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.id !== 'bUndo') closeMenu(); });
document.addEventListener('pointerdown', e => { if (!menuEl.hidden && !e.target.closest('nav')) closeMenu(); });
menuEl.addEventListener('focusout', e => { if (!menuEl.hidden && e.relatedTarget && !e.relatedTarget.closest('nav')) closeMenu(); });

document.getElementById('bReset').onclick = () => { view = 'iso'; bView.setAttribute('aria-pressed', 'false'); sel = null; hov = null; focus(); tweenTo(fit(VIEWS.iso), 550); };

/* ---------- panel de detalles de un nodo (doble clic, botón «Detalles» o Intro) ---------- */
const infoEl = document.getElementById('info'), infoName = document.getElementById('infoName'), infoSw = document.getElementById('infoSw'),
  infoKind = document.getElementById('infoKind'), infoDesc = document.getElementById('infoDesc'), infoDl = document.getElementById('infoDl'),
  infoMsg = document.getElementById('infoMsg'), infoIO = document.getElementById('infoIO'), infoConnN = document.getElementById('infoConnN');
let infoId = null;
const hexOf = tier => '#' + new T.Color(COL[tier]).getHexString();
function openInfo(id) {
  infoId = id; infoMsg.textContent = '';
  infoEl.style.top = Math.round(document.querySelector('header').getBoundingClientRect().bottom + 10) + 'px';
  infoEl.hidden = false; document.body.classList.add('info-open'); focus(); renderInfo(); infoEl.focus();
}
function closeInfo() { if (infoEl.hidden) return; infoEl.hidden = true; document.body.classList.remove('info-open'); infoId = null; focus(); stage.focus(); }
document.getElementById('infoX').onclick = closeInfo;
function renderInfo() {
  const n = byId[infoId]; if (!n) { closeInfo(); return; }
  infoSw.style.background = hexOf(n.tier);
  infoName.textContent = nameOf(n);
  infoKind.textContent = (TXT['kind_' + n.kind] || n.kind) + (n.label && n.name && n.name !== n.label ? ' · ' + n.name : '');
  const desc = n.description || ''; infoDesc.textContent = desc || TXT.noDesc; infoDesc.classList.toggle('none', !desc);
  infoDl.textContent = ''; infoIO.textContent = '';
  const row = (k, v, dl = infoDl) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; if (typeof v === 'string') dd.textContent = v; else dd.append(v); dl.append(dt, dd); };
  // enlaces a los nodos vecinos: seleccionan ese nodo y muestran sus detalles
  const links = ids => {
    const box = document.createElement('div'); box.className = 'links';
    if (!ids.length) { box.textContent = '—'; return box; }
    for (const id of ids) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = nameOf(byId[id]); b.style.color = hexOf(byId[id].tier);
      b.onclick = () => { sel = { t: 'node', id }; focus(); openInfo(id); };
      box.append(b);
    }
    return box;
  };
  const uniq = a => [...new Set(a)];
  if (n.kind === 'source') row(TXT.icon, n.icon);
  row(TXT.tier, n.tier);
  const zs = ZONES.filter(z => z.live && z.live.includes(n.id)).map(z => z.label).filter(Boolean);
  if (zs.length) row(TXT.zone, zs.join(', '));
  // posición y candado: un nodo bloqueado no lo mueve «Ordenar» (a mano sí se puede)
  const pos = document.createElement('div'); pos.className = 'step';
  const xy = document.createElement('span'); xy.textContent = 'x ' + n.x + ' · z ' + n.z; xy.style.color = 'inherit';
  const lk = document.createElement('button'); lk.type = 'button'; lk.className = 'lockb'; lk.style.width = 'auto'; lk.style.padding = '0 12px'; lk.style.fontSize = '14px';
  lk.setAttribute('aria-pressed', String(n.lock)); lk.textContent = n.lock ? TXT.locked : TXT.lock; lk.title = TXT.lockHelp;
  lk.onclick = () => { const before = snap(); n.lock = !n.lock; commit(before); rebuild(); infoDl.querySelector('.lockb').focus(); };
  pos.append(xy, lk); row(TXT.position, pos);
  // entradas y salidas: en una sección plegable (cerrada al principio; se queda como la deje quien la abre)
  const ins = uniq(edges.filter(e => e.b === n.id).map(e => e.a)), outs = uniq(edges.filter(e => e.a === n.id).map(e => e.b));
  infoConnN.textContent = TXT.inputs + ' ' + ins.length + ' · ' + TXT.outputs + ' ' + outs.length;
  row(TXT.inputs, links(ins), infoIO); row(TXT.outputs, links(outs), infoIO);
  // expandir (un proceso de la planta activa) o contraer (un proceso abierto)
  const ob = document.getElementById('infoOpen'), isOpen = openChain.includes(n.id);
  ob.hidden = n.kind !== 'process' || (!isOpen && n.f !== activeFloor);
  ob.querySelector('span').textContent = isOpen ? TXT.collapse : TXT.expand;
  ob.onclick = () => { if (isOpen) closeFloor(openChain.indexOf(n.id)); else openFloor(n.id); };
}
