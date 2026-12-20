/* ---------- expandir un proceso: la cuadrícula sube una planta, como una marea ----------
   Solo hay una cuadrícula. Al expandir un proceso no aparece otra ni cambia el zoom: la cámara sube con la cuadrícula
   (camY, en 04-view.js), que se queda en el mismo sitio de la pantalla. La cuadrícula entera sube una
   planta (FLOOR_H) y se vuelve una lámina oscura y translúcida, así que la planta de abajo se queda donde estaba y se ve
   a través de ella, muy apagada. Los nodos de dentro del proceso no se mueven: están en su sitio, en la planta de
   arriba, y los destapa una máscara invisible que viaja un poco por encima de la cuadrícula (MASK): solo se dibuja lo
   que queda por debajo de la máscara, y un nodo cortado por ella lleva una tapa para no verse hueco.
   Solo se edita la planta de arriba (activeFloor). Hay una sola cadena abierta (openChain): suelo › proceso › proceso…
   Abrir y cerrar no cambia el diagrama: no es un paso de deshacer ni se guarda. */
const MASK = 2.9;        // lo que va la máscara por encima de la cuadrícula: algo más que el nodo más alto y menos que FLOOR_H
const OPEN_MS = 690;     // lo que tarda la cuadrícula en subir o bajar una planta
const SHEET_A = .95;     // opacidad de la cuadrícula subida: deja pasar un 5 % de lo que tiene debajo
const DEEP_A = .5;       // lo que apaga además cada planta que queda más abajo
const SHEET_PAD = 4;
const upFrom = {};       // planta → último proceso que se abrió desde ella (la tecla E vuelve a él)
const easeIO = k => k < .5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
// altura a la que va ahora la cuadrícula de la planta f: la de la planta de abajo más lo que haya subido la suya
const floorY = f => { const p = f && byId[f]; return p ? floorY(p.f) + FLOOR_H * easeIO(floorOf(f).t || 0) : 0; };
let surfaceY = 0;        // altura de la cuadrícula ahora mismo

/* la cuadrícula: líneas tenues y amplias para poder mover cosas lejos (GRID, fijado al arrancar). Subida, es una lámina:
   el rectángulo que abarca los nodos de todas las plantas (sheetBox) se rellena de un tono casi igual al fondo, con
   borde, un punto en cada esquina, el número de planta y un poste que baja de cada esquina al suelo, donde queda su
   contorno. Las líneas de fuera de la lámina se apagan al subir. En cada planta que la cuadrícula ya ha dejado atrás
   queda una capa lisa (sin líneas) que apaga un poco más lo que hay debajo.
   renderOrder: lo transparente de la planta de nivel L va en 10·L; la lámina que está sobre el nivel L−1, justo antes. */
const GRID = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const n of onFloor('')) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); z0 = Math.min(z0, n.z); z1 = Math.max(z1, n.z); }
  if (x0 === Infinity) x0 = x1 = z0 = z1 = 0;
  return [Math.floor((x0 - 45) / 3) * 3, Math.floor((z0 - 45) / 3) * 3, Math.ceil((x1 + 45) / 3) * 3, Math.ceil((z1 + 45) / 3) * 3];
})();
// rectángulo [x0,z0,x1,z1], en el mundo, de la lámina: los nodos, las zonas y los nombres de zona de todas las plantas
function sheetBox() {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const at = new Map(), org = f => { if (!at.has(f)) at.set(f, floorOrigin(f)); return at.get(f); };
  const grow = (o, a, b, c, d) => { x0 = Math.min(x0, o.x + a); z0 = Math.min(z0, o.z + b); x1 = Math.max(x1, o.x + c); z1 = Math.max(z1, o.z + d); };
  for (const n of NODES) { const o = org(n.f); if (o) grow(o, n.x - n.vx, n.z - n.vz, n.x + n.vx, n.z + n.vz); }
  for (const z of ZONES) { const o = z.box && org(z.f); if (!o) continue; grow(o, ...z.box); const lb = Model.zoneLabelBox(z, z.box); if (lb) grow(o, ...lb); }
  if (x0 === Infinity) { x0 = z0 = -6; x1 = z1 = 6; }
  return [Math.floor((x0 - SHEET_PAD) / MAJOR) * MAJOR, Math.floor((z0 - SHEET_PAD) / MAJOR) * MAJOR, Math.ceil((x1 + SHEET_PAD) / MAJOR) * MAJOR, Math.ceil((z1 + SHEET_PAD) / MAJOR) * MAJOR];
}
const SHEET_COL = new T.Color(COL.bg).lerp(new T.Color(0xffffff), .025), SHEET_HI = 0xd6d6dc;
const flatMat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide });
const gridMat = () => new T.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
const sheetMat = flatMat(SHEET_COL, 0), rimMat = flatMat(SHEET_HI, 0), shoreMat = flatMat(SHEET_HI, 0), postMat = gridMat(), tagMat = new T.MeshBasicMaterial({ color: SHEET_HI, transparent: true, opacity: 0, depthWrite: false });
postMat.color.setHex(SHEET_HI);
// líneas finas y marcadas (una de cada MAJOR), de dentro y de fuera de la lámina: [material, opacidad en el suelo, subida]
const LINES = { minorIn: [gridMat(), .018, .06], majorIn: [gridMat(), .04, .13], minorOut: [gridMat(), .018, 0], majorOut: [gridMat(), .04, 0] };
const unitPlane = new T.PlaneGeometry(1, 1), dotGeo = new T.CircleGeometry(.2, 20);
const sheetGrp = new T.Group(), underGrp = new T.Group(), deepGrp = new T.Group(); scene.add(deepGrp, underGrp, sheetGrp);
const fillMesh = new T.Mesh(unitPlane, sheetMat); fillMesh.rotation.x = -Math.PI / 2;
const tagMesh = new T.Mesh(new T.PlaneGeometry(4.4, 2.2), tagMat); tagMesh.quaternion.setFromRotationMatrix(labelBasis);
const postLines = new T.LineSegments(new T.BufferGeometry(), postMat);
const sheetParts = new T.Group(), shoreParts = new T.Group();   // lo que se rehace cuando cambia el rectángulo
sheetGrp.add(fillMesh, sheetParts, tagMesh); underGrp.add(postLines, shoreParts);
let sheetKey = '', SHEET = [-6, -6, 6, 6];
const tagTex = new Map();   // número de planta → textura («01», «02»…)
function levelTex(L) {
  let t = tagTex.get(L);
  if (!t) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.font = '800 104px Nunito, system-ui, sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(String(L).padStart(2, '0'), 6, 70);
    t = new T.CanvasTexture(c); t.anisotropy = 8; tagTex.set(L, t);
  }
  return t;
}
function buildSheet() {
  const box = sheetBox(), key = box.join(); if (key === sheetKey) return;
  sheetKey = key; SHEET = box;
  const [x0, z0, x1, z1] = box, [gx0, gz0, gx1, gz1] = GRID, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  clearGroup(sheetParts); clearGroup(shoreParts); dirty = true;
  fillMesh.scale.set(x1 - x0, z1 - z0, 1); fillMesh.position.set(cx, -.03, cz);
  for (const m of deepGrp.children) { m.scale.set(x1 - x0, z1 - z0, 1); m.position.x = cx; m.position.z = cz; }
  // cada línea de la cuadrícula se parte en el tramo de dentro de la lámina y los de fuera
  const P = { minorIn: [], majorIn: [], minorOut: [], majorOut: [] };
  const cut = (k, inside, lo, hi, a0, a1, seg) => {
    const a = Math.max(lo, a0), b = Math.min(hi, a1);
    if (!inside || a >= b) { seg(P[k + 'Out'], lo, hi); return; }
    seg(P[k + 'In'], a, b); if (lo < a) seg(P[k + 'Out'], lo, a); if (b < hi) seg(P[k + 'Out'], b, hi);
  };
  for (let x = gx0; x <= gx1; x++) cut(x % MAJOR === 0 ? 'major' : 'minor', x >= x0 && x <= x1, gz0, gz1, z0, z1, (arr, a, b) => arr.push(x, 0, a, x, 0, b));
  for (let z = gz0; z <= gz1; z++) cut(z % MAJOR === 0 ? 'major' : 'minor', z >= z0 && z <= z1, gx0, gx1, x0, x1, (arr, a, b) => arr.push(a, 0, z, b, 0, z));
  for (const k in P) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P[k], 3)); const l = new T.LineSegments(g, LINES[k][0]); l.userData.order = -3; sheetParts.add(l); }
  { const Q = []; dashRect(Q, box, .09, .01, 1e9, 0); const rim = quadsMesh(Q, rimMat); rim.userData.order = -2; sheetParts.add(rim); }
  for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) { const d = new T.Mesh(dotGeo.clone(), rimMat); d.rotation.x = -Math.PI / 2; d.position.set(x, .02, z); d.userData.order = -1; sheetParts.add(d); }
  tagMesh.position.set(x0 + .6 + 1.1, .02, z1 - 1 - 2.2);   // tumbado como los nombres de zona, junto a la esquina de la izquierda
  postLines.geometry.dispose(); postLines.geometry = new T.BufferGeometry();
  postLines.geometry.setAttribute('position', new T.Float32BufferAttribute([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => [x, 0, z, x, 1, z]), 3));
  { const Q = []; dashRect(Q, box, .06, .02, .5, .4); shoreParts.add(quadsMesh(Q, shoreMat)); }
}
// con la fuente cargada se repintan los números de planta (08-loop.js)
function redrawSheet() { for (const t of tagTex.values()) t.dispose(); tagTex.clear(); tagMat.map = null; flood(); dirty = true; }

/* coloca todo lo que depende de cuánto ha subido cada planta: la cuadrícula, las máscaras, las tapas y lo que se ve */
function flood() {
  surfaceY = 0;
  const rest = new Map();   // planta → altura a la que están sus nodos (no cambia mientras sube)
  for (const F of FLOORS.values()) {
    if (!F.f) continue;
    const o = floorOrigin(F.f); if (!o || !(F.t > 0)) { F.clip.constant = 1e9; continue; }
    const y = floorY(F.f), mask = y + MASK, open = F.t >= 1; surfaceY = Math.max(surfaceY, y); rest.set(F.f, [o.y, open ? Infinity : mask]);
    // lo plano (flechas, zonas y sus nombres) aparece de golpe cuando la máscara pasa de su altura
    const flat = mask >= o.y + .05; F.clip.constant = open ? 1e9 : mask; F.zoneGrp.visible = F.routeGrp.visible = flat;
    for (const z of ZONES) if (z.lab && z.f === F.f) z.lab.visible = !!z.box && flat;
  }
  // la tapa de un nodo va a la altura a la que lo corta la máscara de su planta, mientras lo corta
  for (const n of NODES) { if (!n.lid) continue; const r = rest.get(n.f), cut = r ? r[1] - r[0] : Infinity; n.lid.visible = cut > 0 && cut < n.ht; n.lid.position.y = cut < n.ht ? cut : 0; }
  const w = surfaceY / FLOOR_H, k = clamp01(w), L = Math.ceil(w - 1e-6), base = 10 * L;
  camGoal = surfaceY; if (reduce) camY = camGoal; sheetGrp.position.y = surfaceY; fillMesh.renderOrder = base - 4; tagMesh.renderOrder = base - 1;
  for (const o of sheetParts.children) o.renderOrder = base + o.userData.order;
  sheetMat.opacity = SHEET_A * k; rimMat.opacity = .8 * k; postMat.opacity = .45 * k; shoreMat.opacity = .18 * k;
  for (const id in LINES) { const [m, lo, hi] = LINES[id]; m.opacity = lo + (hi - lo) * k; }
  underGrp.visible = surfaceY > .01; postLines.scale.y = Math.max(surfaceY, 1e-4);
  const n = Math.max(1, Math.round(w)); if (tagMat.map !== levelTex(n)) { tagMat.map = levelTex(n); tagMat.needsUpdate = true; }
  tagMat.opacity = .4 * clamp01((w - .5) * 2); tagMesh.visible = tagMat.opacity > 0;
  // capas lisas en las plantas que la cuadrícula ya ha dejado atrás
  const [x0, z0, x1, z1] = SHEET;
  for (let i = deepGrp.children.length + 1; i < L; i++) {
    const m = new T.Mesh(unitPlane, flatMat(SHEET_COL, 0)); m.rotation.x = -Math.PI / 2; m.scale.set(x1 - x0, z1 - z0, 1);
    m.position.set((x0 + x1) / 2, i * FLOOR_H - .03, (z0 + z1) / 2); m.renderOrder = 10 * i - 4; deepGrp.add(m);
  }
  deepGrp.children.forEach((m, i) => { m.material.opacity = DEEP_A * clamp01(w - (i + 1)); m.visible = m.material.opacity > 0; });
  dirty = true;
}
/* cuánto de un nodo que está a la altura y (y mide ht) llega a verse a través de las láminas que tiene encima (1 si no
   tiene ninguna): su etiqueta se apaga lo mismo (08-loop.js). Una lámina cuenta poco a poco según pasa sobre el nodo. */
function through(y, ht) {
  const over = sy => clamp01((sy - y) / ht);
  let tr = 1 - sheetMat.opacity * over(surfaceY);
  for (const m of deepGrp.children) if (m.visible) tr *= 1 - m.material.opacity * over(m.position.y);
  return tr;
}

// tras cualquier cambio (rebuild): cada planta abierta en su sitio (no se mueve al subir la cuadrícula) y la lámina al día
function placeFloors() {
  for (const F of FLOORS.values()) {
    if (!F.f) continue;
    const o = floorOrigin(F.f);
    if (!o) { F.grp.visible = false; F.t = 0; F.dir = 0; continue; }
    F.grp.visible = F.t > 0; F.grp.position.copy(o);
  }
  buildSheet(); flood(); renderCrumbs();
}
// avanza las animaciones de abrir y cerrar; devuelve si algo se ha movido
function stepFloors(dt) {
  let moved = false, ended = false;
  for (const F of FLOORS.values()) {
    if (!F.f || !F.dir) continue;
    F.t = clamp01((F.t || 0) + F.dir * (reduce ? 1 : dt / OPEN_MS));
    if (F.t === 0 || F.t === 1) { F.dir = 0; ended = true; }
    F.grp.visible = F.t > 0; moved = true;
  }
  if (moved) flood();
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
  sel = null; hov = null;
}
// abre el proceso id (de la planta activa): su planta pasa a ser la activa. La cámara sube con la cuadrícula.
function openFloor(id) {
  const n = byId[id]; if (!n || n.kind !== 'process' || n.f !== activeFloor || tidyRun) return;
  if (tidyBefore) tidyApply();
  flushKb(); if (link) endLink(); closeCtx(); showMargins(null);
  upFrom[activeFloor] = id; openChain.push(id); activeFloor = id;
  const F = floorOf(id); F.level = openChain.length; F.dir = 1; F.t = F.t || 0;
  sel = null; hov = null; rebuild();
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
  note = ''; clearTimeout(noteTimer);   // el aviso «Dentro de…» ya no vale
  sel = { t: 'node', id: shut[0] }; hov = null; rebuild();
}
// teclas E y Q, como en shapez 2: E sube a la planta de un proceso y Q baja una planta.
// E elige el proceso seleccionado (o bajo el puntero); si no, el último que se abrió desde aquí; si no, el único con algo dentro
function floorUp() {
  const f = sel || hov, pick = f && f.t === 'node' ? byId[f.id] : null, here = n => n && n.kind === 'process' && n.f === activeFloor;
  let n = here(pick) ? pick : here(byId[upFrom[activeFloor]]) ? byId[upFrom[activeFloor]] : null;
  if (!n) { const full = onFloor().filter(p => p.kind === 'process' && NODES.some(c => c.f === p.id)); if (full.length === 1) n = full[0]; }
  if (n) openFloor(n.id); else flash(TXT.pickUp);
}
function floorDown() { if (openChain.length) closeFloor(); else flash(TXT.atGround); }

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
