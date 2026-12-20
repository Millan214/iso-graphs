/* ---------- escena: cuadrícula, zonas y nodos ---------- */
const stage = document.getElementById('stage'), labelsEl = document.getElementById('labels');
let renderer;
try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (e) { fail(); return; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.localClippingEnabled = true;   // la máscara que destapa los nodos de una planta mientras sube la cuadrícula (04b-floors.js)
stage.appendChild(renderer.domElement);
const scene = new T.Scene(); scene.background = new T.Color(COL.bg);
const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
scene.add(new T.AmbientLight(0xffffff, .5));
const sun = new T.DirectionalLight(0xffffff, .75); sun.position.set(.55, 1, .2); scene.add(sun);
let dirty = true;

/* plantas en la escena: cada una es un grupo con sus nodos, sus zonas y sus rutas, en coordenadas locales. El grupo del
   suelo está en el origen; el de un proceso, una planta (FLOOR_H) por encima de él (floorOrigin), y no se mueve de ahí.
   Solo se ven el suelo y las plantas abiertas. La cuadrícula es una sola para todas y sube y baja (04b-floors.js).
   F.clip es la máscara de la planta: de sus nodos solo se dibuja lo que queda por debajo. */
const FLOOR_H = 4, ZERO = new T.Vector3();
const FLOORS = new Map();
function floorOf(f) {
  let F = FLOORS.get(f);
  if (!F) {
    F = { f, grp: new T.Group(), zoneGrp: new T.Group(), routeGrp: new T.Group(), routes: [], key: '', mats: [], stat: { bridges: 0, relaxed: 0, tight: 0, unrouted: 0 },
      clip: new T.Plane(new T.Vector3(0, -1, 0), 1e9) };
    F.grp.add(F.zoneGrp, F.routeGrp); scene.add(F.grp); FLOORS.set(f, F);
  }
  return F;
}
const floorShown = f => f === '' || openChain.includes(f);
// nivel de una planta abierta (0 el suelo, 1 la del primer proceso abierto…); decide el orden de dibujo de lo transparente.
// Una planta que se está cerrando ya no está en openChain, pero conserva su nivel mientras se ve.
const levelOf = f => { if (f === '') return 0; const k = openChain.indexOf(f), F = FLOORS.get(f); return k >= 0 ? k + 1 : F && F.t > 0 ? F.level || 0 : 0; };
// origen en el mundo de la planta f (null si su proceso ya no existe)
function floorOrigin(f) {
  if (f === '') return ZERO;
  const p = byId[f], o = p && floorOrigin(p.f);
  return o ? new T.Vector3(o.x + p.x, o.y + FLOOR_H, o.z + p.z) : null;
}

function quadsMesh(pos, mat) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); return new T.Mesh(g, mat); }
function quad(P, a, b, c, d) { P.push(...a, ...b, ...c, ...a, ...c, ...d); }
function clearGroup(g) { for (const c of [...g.children]) { g.remove(c); if (c.geometry) c.geometry.dispose(); } }
// tramo discontinuo de (ax,az) a (bx,bz) sobre el suelo: ancho W, altura Y
function dashLine(P, ax, az, bx, bz, W, Y, DASH = .45, GAP = .3) {
  const L = Math.hypot(bx - ax, bz - az); if (L < 1e-6) return;
  const ux = (bx - ax) / L, uz = (bz - az) / L, wx = -uz * W / 2, wz = ux * W / 2;
  for (let s = 0; s < L; s += DASH + GAP) {
    const e = Math.min(L, s + DASH), p = [ax + ux * s, az + uz * s], q = [ax + ux * e, az + uz * e];
    quad(P, [p[0] - wx, Y, p[1] - wz], [p[0] + wx, Y, p[1] + wz], [q[0] + wx, Y, q[1] + wz], [q[0] - wx, Y, q[1] - wz]);
  }
}
// contorno discontinuo de un rectángulo [x0,z0,x1,z1]
function dashRect(P, [x0, z0, x1, z1], W, Y, DASH, GAP) {
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) dashLine(P, ax, az, bx, bz, W, Y, DASH, GAP);
}

/* zonas: se recalculan a partir de la posición de sus nodos; cada una se dibuja en la planta de sus nodos */
for (const z of ZONES) {
  z.dm = new T.MeshBasicMaterial({ color: COL[z.tier], transparent: true, opacity: z.tier === 'neutral' ? .45 : .8, side: T.DoubleSide, depthWrite: false });
  z.fm = new T.MeshBasicMaterial({ color: COL[z.tier], transparent: true, opacity: .035, depthWrite: false });
}
function buildZones() {
  for (const F of FLOORS.values()) clearGroup(F.zoneGrp);
  for (const z of ZONES) {
    // la zona sigue a sus nodos vivos: los borrados salen de ella, y una zona sin ninguno no se dibuja
    z.live = z.members.filter(id => byId[id]);
    if (!z.live.length) { z.box = null; continue; }
    const [x0, z0, x1, z1] = z.box = Model.zoneBox({ members: z.live, pad: z.pad }, byId), zg = floorOf(z.f).zoneGrp;
    const P = [], lv = 10 * Math.max(0, levelOf(z.f)); dashRect(P, z.box, .07, .012);
    const line = quadsMesh(P, z.dm); line.renderOrder = lv; zg.add(line);
    const f = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), z.fm);
    f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, .006, (z0 + z1) / 2); f.renderOrder = lv; zg.add(f);
  }
  placeZoneLabels();
}
/* nombre de zona: texto tumbado en el suelo a lo largo del borde superior izquierdo */
const labelBasis = new T.Matrix4().makeBasis(new T.Vector3(0, 0, -1), new T.Vector3(-1, 0, 0), new T.Vector3(0, 1, 0));
function makeZoneLabels() {
  for (const z of ZONES) {
    if (!z.label) continue;
    if (z.lab) { z.lab.parent.remove(z.lab); z.lab.geometry.dispose(); z.lab.material.map.dispose(); z.lab.material.dispose(); }
    const c = document.createElement('canvas'), g = c.getContext('2d'), F = '800 120px Nunito, system-ui, sans-serif';
    g.font = F; const w = Math.ceil(g.measureText(z.label).width) + 64; c.width = w; c.height = 160;
    // fondo oscuro redondeado para que el nombre se lea sobre la cuadrícula, las flechas o los nodos
    const hex = '#' + new T.Color(COL[z.tier]).getHexString(), R = 30;
    g.beginPath(); g.moveTo(R + 3, 3); g.arcTo(w - 3, 3, w - 3, 157, R); g.arcTo(w - 3, 157, 3, 157, R); g.arcTo(3, 157, 3, 3, R); g.arcTo(3, 3, w - 3, 3, R); g.closePath();
    g.fillStyle = 'rgba(10,10,12,.88)'; g.fill(); g.lineWidth = 4; g.strokeStyle = hex + '66'; g.stroke();
    g.font = F; g.fillStyle = hex; g.fillText(z.label, 32, 124);
    const tex = new T.CanvasTexture(c); tex.anisotropy = 8;
    const PH = 2, PW = PH * w / 160;
    const m = new T.Mesh(new T.PlaneGeometry(PW, PH), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.quaternion.setFromRotationMatrix(labelBasis); m.userData.sz = [PW, PH];
    z.lab = m; floorOf(z.f).grp.add(m);
  }
  placeZoneLabels();
}
function placeZoneLabels() {
  for (const z of ZONES) { if (!z.lab) continue; z.lab.visible = !!z.box; z.lab.renderOrder = 10 * Math.max(0, levelOf(z.f)) + 1; if (!z.box) continue; const [PW, PH] = z.lab.userData.sz, [x0, , , z1] = z.box; z.lab.position.set(x0 - .05 - PH / 2, .015, z1 - .2 - PW / 2); }
  dirty = true;
}

/* nodos: procesos (caja gris con motor), bases de datos (cilindro con anillos) y fuentes (losa con icono) */
const ENGINE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="none" stroke="#24272c" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><path d="M14 24h6v-6h20l6 6h6v-4h6v24h-6v-4h-6l-8 8H22l-8-8z"/><path d="M6 26v16M6 34h8"/><path d="M26 12h12M32 12v6"/><path d="M34 24l-6 10h8l-5 9"/></g></svg>';
function engineTex(nx, nz) {
  const c = document.createElement('canvas'); c.width = 256 * nx; c.height = 256 * nz;
  const g = c.getContext('2d'); g.fillStyle = '#c3c7ce'; g.fillRect(0, 0, c.width, c.height);
  const tex = new T.CanvasTexture(c); tex.anisotropy = 8;
  const img = new Image();
  img.onload = () => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) g.drawImage(img, i * 256 + 36, j * 256 + 36, 184, 184); tex.needsUpdate = true; dirty = true; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ENGINE);
  return tex;
}
const srcTops = [];
function drawSrcTop(o) {
  const g = o.c.getContext('2d'); g.fillStyle = '#2b2b31'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#e6e6e6'; g.lineWidth = 6; g.strokeRect(22, 22, 212, 212);
  g.fillStyle = '#e6e6e6'; g.font = '800 ' + (o.t.length > 4 ? 52 : o.t.length > 3 ? 64 : 84) + 'px Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(o.t, 128, 134); o.tex.needsUpdate = true; dirty = true;
}
const edgeLine = new T.LineBasicMaterial({ color: 0xe6e6e6 });
// los materiales de un nodo de dentro de un proceso se cortan con la máscara de su planta
const masked = (n, m) => { if (n.f) m.clippingPlanes = [floorOf(n.f).clip]; return m; };
const edgeFor = n => { if (!n.f) return edgeLine; const F = floorOf(n.f); return F.edgeMat || (F.edgeMat = masked(n, new T.LineBasicMaterial({ color: 0xe6e6e6 }))); };
// materiales de cada nodo: se crean una vez y se reutilizan al cambiar su tamaño
function nodeMats(n) {
  if (n.mats) return n.mats;
  if (n.kind === 'process') n.mats = { gray: masked(n, new T.MeshLambertMaterial({ color: 0x8d929a })), top: null, lid: null, topKey: '' };
  else if (n.kind === 'database') {
    const c = new T.Color(COL[n.tier]);
    const tc = c.clone().lerp(new T.Color(0xffffff), .35);
    n.mats = { side: masked(n, new T.MeshLambertMaterial({ color: c })), top: masked(n, new T.MeshLambertMaterial({ color: tc })), lid: new T.MeshLambertMaterial({ color: tc }),
      dark: masked(n, new T.MeshBasicMaterial({ color: c.clone().multiplyScalar(.42) })), light: masked(n, new T.MeshBasicMaterial({ color: c.clone().lerp(new T.Color(0xffffff), .6) })) };
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 256; const tex = new T.CanvasTexture(c); tex.anisotropy = 8; tex.center.set(.5, .5);
    const o = { c, tex, t: n.icon }; srcTops.push(o); drawSrcTop(o);
    n.mats = { side: masked(n, new T.MeshLambertMaterial({ color: 0x2b2b31 })), top: masked(n, new T.MeshBasicMaterial({ map: tex })), lid: new T.MeshBasicMaterial({ map: tex }) };
  }
  return n.mats;
}
// (re)construye la malla de un nodo con su tamaño actual
function buildNodeMesh(n) {
  const grp = n.grp, M = nodeMats(n);
  for (const c of [...grp.children]) { grp.remove(c); c.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  let m;
  if (n.kind === 'process') {
    const tx = Math.max(1, Math.round(n.hx / n.hz)), tz = Math.max(1, Math.round(n.hz / n.hx)), key = tx + 'x' + tz;
    if (M.topKey !== key) { if (M.top) { M.top.map.dispose(); M.top.dispose(); M.lid.dispose(); } const tex = engineTex(tx, tz); M.top = masked(n, new T.MeshLambertMaterial({ map: tex })); M.lid = new T.MeshLambertMaterial({ map: tex }); M.topKey = key; }
    const geo = new T.BoxGeometry(n.vx * 2, n.ht, n.vz * 2);
    m = new T.Mesh(geo, [M.gray, M.gray, M.top, M.gray, M.gray, M.gray]);
    const e = new T.LineSegments(new T.EdgesGeometry(geo), edgeFor(n)); e.position.y = n.ht / 2; grp.add(e);
  } else if (n.kind === 'database') {
    m = new T.Mesh(new T.CylinderGeometry(n.r, n.r, n.ht, 56, 1), [M.side, M.top, M.side]);
    for (const [f, mat] of [[1 / 3, M.dark], [2 / 3, M.dark], [1, M.light], [0, M.dark]]) {
      const ring = new T.Mesh(new T.TorusGeometry(n.r + .005, n.hx >= 2 ? .06 : .045, 6, 72), mat); ring.rotation.x = Math.PI / 2; ring.position.y = n.ht * f; grp.add(ring);
    }
  } else {
    const geo = new T.BoxGeometry(n.vx * 2, n.ht, n.vz * 2);
    m = new T.Mesh(geo, [M.side, M.side, M.top, M.side, M.side, M.side]);
    const e = new T.LineSegments(new T.EdgesGeometry(geo), edgeFor(n)); e.position.y = n.ht / 2; grp.add(e);
  }
  m.position.y = n.ht / 2; grp.add(m); n.pickMesh = m;   // la malla que se elige con el puntero (pickNode)
  /* la tapa: un nodo de dentro de un proceso cortado por la máscara de su planta se vería hueco, así que una pieza plana
     con la forma y el aspecto de su cara de arriba lo cierra a la altura del corte (flood, en 04b-floors.js). Todos los
     nodos son cajas o cilindros, así que el corte siempre tiene la forma de la cara de arriba. La máscara no la corta. */
  n.lid = null;
  if (n.f) {
    const lid = new T.Group(), face = new T.Mesh(n.kind === 'database' ? new T.CircleGeometry(n.r, 56) : new T.PlaneGeometry(n.vx * 2, n.vz * 2), M.lid);
    face.rotation.x = -Math.PI / 2; lid.add(face);
    if (n.kind !== 'database') lid.add(new T.LineLoop(new T.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new T.Vector3(x * n.vx, 0, z * n.vz))), edgeLine));
    lid.visible = false; grp.add(lid); n.lid = lid;
  }
  n.meshKey = n.hx + ',' + n.hz; dirty = true;
}
function mountNode(n) {
  const grp = new T.Group(); grp.userData.id = n.id;
  floorOf(n.f).grp.add(grp); n.grp = grp; buildNodeMesh(n);
}
// retira de la escena un nodo quitado (objetos añadidos en el visor)
function unmountNode(n) {
  if (!n.grp) return;
  n.pickMesh = null; n.lid = null; n.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); n.grp.parent.remove(n.grp); n.grp = null; n.meshKey = '';
  if (n.mats) {
    const k = srcTops.findIndex(o => o.tex === (n.mats.top && n.mats.top.map)); if (k >= 0) srcTops.splice(k, 1);
    for (const m of Object.values(n.mats)) if (m && m.dispose) { if (m.map) m.map.dispose(); m.dispose(); }
    n.mats = null;
  }
  dirty = true;
}
for (const n of NODES) mountNode(n);
