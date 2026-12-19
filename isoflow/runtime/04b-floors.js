/* ---------- expandir un proceso: su planta sube sobre él, más grande y sin tapa ----------
   Al expandir un proceso, su planta interior (floorOf(id)) aparece encima de su sitio: un suelo propio con cuadrícula,
   una valla cuyas paredes se desvanecen hacia arriba y, dentro, sus nodos, que también se pueden expandir. Las plantas
   de abajo se oscurecen y no se editan: solo la de arriba (activeFloor). Hay una sola cadena abierta (openChain):
   suelo › proceso › proceso… Abrir y cerrar no cambia el diagrama: no es un paso de deshacer ni se guarda. */
const WALL_H = 2.2, FENCE_PAD = 3, OPEN_MS = 520;
const camStack = [];   // encuadre de antes de abrir cada planta de openChain: se recupera al cerrarla
const easeIO = k => k < .5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;

// rectángulo [x0,z0,x1,z1] de la valla de la planta f, en sus coordenadas: sus nodos, sus zonas y los nombres de zona,
// con margen; nunca más pequeña que el proceso, y de 12×12 si está vacía
function fenceBox(f) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const grow = (a, b, c, d) => { x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d); };
  for (const n of onFloor(f)) grow(n.x - n.vx, n.z - n.vz, n.x + n.vx, n.z + n.vz);
  for (const z of ZONES) if (z.f === f && z.box) { grow(...z.box); const lb = Model.zoneLabelBox(z, z.box); if (lb) grow(...lb); }
  if (x0 === Infinity) { x0 = z0 = -6; x1 = z1 = 6; }
  else { x0 -= FENCE_PAD; z0 -= FENCE_PAD; x1 += FENCE_PAD; z1 += FENCE_PAD; }
  const p = byId[f]; if (p) grow(-p.vx - 1, -p.vz - 1, p.vx + 1, p.vz + 1);
  return [Math.floor(x0), Math.floor(z0), Math.ceil(x1), Math.ceil(z1)];
}

/* la valla: suelo oscuro con cuadrícula, borde inferior y cuatro paredes con un degradado que se apaga hacia arriba.
   Debajo, un velo grande y oscuro que apaga lo que queda por debajo (las plantas inferiores). renderOrder: los objetos
   transparentes de la planta de nivel L van en 10·L; el velo y el suelo, justo antes, para tapar lo de abajo. */
const wallTex = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.7, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128); return new T.CanvasTexture(c);
})();
const wallMat = new T.MeshBasicMaterial({ color: 0xb4b9c1, map: wallTex, transparent: true, opacity: .42, side: T.DoubleSide, depthWrite: false });
const plateMat = new T.MeshBasicMaterial({ color: new T.Color(COL.bg).lerp(new T.Color(0xffffff), .035), transparent: true, opacity: .95, depthWrite: false });
const rimMat = new T.MeshBasicMaterial({ color: 0xb4b9c1 });
const fenceGrid = [new T.LineBasicMaterial({ color: new T.Color(COL.bg).lerp(new T.Color(0xffffff), .07) }), new T.LineBasicMaterial({ color: new T.Color(COL.bg).lerp(new T.Color(0xffffff), .13) })];
const riserMat = new T.LineBasicMaterial({ color: 0xb4b9c1, transparent: true, opacity: .4, depthWrite: false });
function buildFence(F) {
  const box = fenceBox(F.f), key = box.join() + '|' + F.level;
  if (F.fence && F.fenceKey === key) return;
  F.box = box; F.fenceKey = key;
  if (!F.fence) {
    F.fence = new T.Group(); F.grp.add(F.fence);
    F.dimMat = new T.MeshBasicMaterial({ color: COL.bg, transparent: true, opacity: 0, depthWrite: false });
  }
  clearGroup(F.fence);
  const [x0, z0, x1, z1] = box, w = x1 - x0, h = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, base = 10 * F.level;
  const dim = new T.Mesh(new T.PlaneGeometry(4000, 4000), F.dimMat); dim.rotation.x = -Math.PI / 2; dim.position.y = -FLOOR_H * .4; dim.renderOrder = base - 2; F.fence.add(dim);
  const plate = new T.Mesh(new T.PlaneGeometry(w, h), plateMat); plate.rotation.x = -Math.PI / 2; plate.position.set(cx, -.04, cz); plate.renderOrder = base - 1; F.fence.add(plate);
  const a = [], b = [];
  for (let x = x0 + 1; x < x1; x++) (x % MAJOR === 0 ? b : a).push(x, -.02, z0, x, -.02, z1);
  for (let z = z0 + 1; z < z1; z++) (z % MAJOR === 0 ? b : a).push(x0, -.02, z, x1, -.02, z);
  [a, b].forEach((arr, k) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(arr, 3)); F.fence.add(new T.LineSegments(g, fenceGrid[k])); });
  const P = []; dashRect(P, box, .09, .01, 1e9, 0); F.fence.add(quadsMesh(P, rimMat));
  for (const [len, x, z, ry] of [[w, cx, z0, 0], [w, cx, z1, 0], [h, x0, cz, Math.PI / 2], [h, x1, cz, Math.PI / 2]]) {
    const m = new T.Mesh(new T.PlaneGeometry(len, WALL_H), wallMat); m.position.set(x, WALL_H / 2, z); m.rotation.y = ry; m.renderOrder = base + 3; F.fence.add(m);
  }
}

// líneas del sitio del proceso (su huella en la planta de abajo) a las esquinas de su valla: se ve de dónde ha subido
const riserGrp = new T.Group(); scene.add(riserGrp);
function drawRisers() {
  clearGroup(riserGrp);
  const pts = [], v = new T.Vector3();
  for (const F of FLOORS.values()) {
    if (!F.f || !F.t || !F.box) continue;
    const p = byId[F.f], o = p && floorOrigin(p.f); if (!o) continue;
    const y = o.y + .02, fx = [p.x - p.vx, p.x + p.vx], fz = [p.z - p.vz, p.z + p.vz], [x0, z0, x1, z1] = F.box;
    const foot = [[fx[0], fz[0]], [fx[1], fz[0]], [fx[1], fz[1]], [fx[0], fz[1]]].map(([x, z]) => [o.x + x, y, o.z + z]);
    const top = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { F.grp.localToWorld(v.set(x, 0, z)); return [v.x, v.y, v.z]; });
    for (let k = 0; k < 4; k++) pts.push(...foot[k], ...foot[(k + 1) % 4], ...foot[k], ...top[k]);
  }
  if (!pts.length) return;
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); riserGrp.add(new T.LineSegments(g, riserMat));
}

// coloca una planta según su avance t (0 cerrada, 1 abierta): sube desde el proceso y crece
function placeFloor(F) {
  const o = floorOrigin(F.f);
  if (!F.f) { F.grp.visible = true; return; }
  if (!o) { F.grp.visible = false; F.t = 0; F.dir = 0; return; }
  const e = easeIO(F.t || 0);
  F.grp.visible = F.t > 0;
  F.grp.position.set(o.x, o.y - (1 - e) * FLOOR_H * .85, o.z); F.grp.scale.setScalar(.15 + .85 * e);
  if (F.dimMat) F.dimMat.opacity = .64 * e;
}
// tras cualquier cambio (rebuild): vallas al día, plantas en su sitio, procesos abiertos sin caja (queda su huella)
function placeFloors() {
  for (const F of FLOORS.values()) { if (F.f && (floorShown(F.f) || F.t > 0)) buildFence(F); placeFloor(F); }
  for (const n of NODES) if (n.kind === 'process' && n.grp) { const F = FLOORS.get(n.id); n.grp.visible = !(floorShown(n.id) || (F && F.t > 0)); }
  drawRisers(); renderCrumbs();
}
// avanza las animaciones de abrir y cerrar; devuelve si algo se ha movido
function stepFloors(dt) {
  let moved = false, ended = false;
  for (const F of FLOORS.values()) {
    if (!F.f || !F.dir) continue;
    F.t = Math.min(1, Math.max(0, (F.t || 0) + F.dir * (reduce ? 1 : dt / OPEN_MS)));
    if (F.t === 0 || F.t === 1) { F.dir = 0; ended = true; }
    placeFloor(F); moved = true;
  }
  if (moved) { for (const n of NODES) if (n.kind === 'process' && n.grp) { const F = FLOORS.get(n.id); n.grp.visible = !(floorShown(n.id) || (F && F.t > 0)); } drawRisers(); }
  if (ended) syncLabels();
  return moved;
}

// la cadena abierta sigue siendo válida (deshacer, cargar un diseño o borrar pueden quitar un proceso abierto)
function checkChain() {
  let k = 0;
  while (k < openChain.length) { const n = byId[openChain[k]]; if (!n || n.kind !== 'process' || n.f !== (k ? openChain[k - 1] : '')) break; k++; }
  if (k === openChain.length) return;
  for (const id of openChain.splice(k)) { const F = FLOORS.get(id); if (F) F.dir = byId[id] ? -1 : 0; }
  activeFloor = openChain.length ? openChain[openChain.length - 1] : '';
  const cam = camStack[k]; camStack.length = k; sel = null; hov = null;
  if (cam) tweenTo(cam, OPEN_MS);
}
// abre el proceso id (de la planta activa): su planta pasa a ser la activa
function openFloor(id) {
  const n = byId[id]; if (!n || n.kind !== 'process' || n.f !== activeFloor || tidyRun) return;
  if (tidyBefore) tidyApply();
  flushKb(); if (link) endLink(); closeCtx(); showMargins(null);
  camStack.push({ tx: st.tx, tz: st.tz, zoom: st.zoom, el: st.el, az: st.az });
  openChain.push(id); activeFloor = id;
  const F = floorOf(id); F.level = openChain.length; F.dir = 1; F.t = F.t || 0;
  sel = null; hov = null; rebuild(); tweenTo(fit(), OPEN_MS + 80);
  flash(TXT.inside.replace('{name}', nameOf(n)));
}
// cierra hasta dejar k plantas abiertas (por defecto, la de arriba); el proceso cerrado queda seleccionado
function closeFloor(k = openChain.length - 1) {
  if (k < 0 || k >= openChain.length || tidyRun) return;
  if (tidyBefore) tidyApply();
  flushKb(); if (link) endLink(); closeCtx(); showMargins(null);
  const shut = openChain.splice(k);
  for (const id of shut) floorOf(id).dir = -1;
  activeFloor = openChain.length ? openChain[openChain.length - 1] : '';
  const cam = camStack[k]; camStack.length = k;
  sel = { t: 'node', id: shut[0] }; hov = null; rebuild();
  tweenTo(cam || fit(), OPEN_MS);
}

/* migas: «Suelo › ingest › …» bajo el título mientras hay algo abierto; cada una vuelve a esa planta */
const crumbsEl = document.getElementById('crumbs');
let crumbsKey = null;
function renderCrumbs() {
  const key = openChain.join('>') + '|' + openChain.map(id => nameOf(byId[id])).join('>');
  if (key === crumbsKey) return; crumbsKey = key;
  crumbsEl.textContent = ''; crumbsEl.hidden = !openChain.length;
  const names = [TXT.ground, ...openChain.map(id => nameOf(byId[id]))];
  names.forEach((name, k) => {
    if (k) { const s = document.createElement('span'); s.className = 'sep'; s.setAttribute('aria-hidden', 'true'); s.textContent = '›'; crumbsEl.append(s); }
    if (k === names.length - 1) { const c = document.createElement('span'); c.className = 'cur'; c.setAttribute('aria-current', 'location'); c.textContent = name; crumbsEl.append(c); return; }
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.title = TXT.backTo.replace('{name}', name);
    b.onclick = () => { closeFloor(k); stage.focus(); };
    crumbsEl.append(b);
  });
  // el panel de detalles empieza bajo la cabecera, que crece o encoge con las migas
  if (!infoEl.hidden) infoEl.style.top = Math.round(document.querySelector('header').getBoundingClientRect().bottom + 10) + 'px';
}
