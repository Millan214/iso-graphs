/* ---------- rutas: cintas planas, giros a 90°, puentes, punta de flecha y destellos de flujo ---------- */
// routes: las de todas las plantas (cada una guarda las suyas en floorOf(f).routes); los totales suman todas
let routes = [], nBridges = 0, nRelax = 0, nTight = 0, nUnrouted = 0;
// mientras se arrastra algo se enruta en una sola pasada (rápida); al soltar se hace el repaso completo,
// que es el que da el mismo resultado que `isoflow check`
let quickRoute = false;
/* cada planta se enruta por separado y solo si ha cambiado algo en ella: sus nodos, sus flechas, sus zonas o la pasada
   (rápida o completa). Si las flechas o los nodos son objetos nuevos (deshacer, cargar un diseño) también se rehace, para
   que las rutas apunten a los objetos vivos. */
function routeAll() {
  const live = new Set(edges), present = new Set(NODES.map(n => n.f));
  for (const F of FLOORS.values()) if (!present.has(F.f) && F.key) { F.routes = []; F.key = ''; F.stat = { bridges: 0, relaxed: 0, tight: 0, unrouted: 0 }; buildRoutes(F); }
  for (const f of present) {
    const F = floorOf(f), ns = onFloor(f), es = edgesOn(f), soft = Model.zoneLabelBoxes(liveZones(f), byId);
    const key = (quickRoute ? 'q' : 'f') + JSON.stringify([ns.map(n => [n.id, n.x, n.z, n.hx, n.hz]), es.map(e => [e.a, e.b, e.sp, e.tp, e.wps]), soft]);
    if (key === F.key && F.nEdges === es.length && F.routes.every(r => live.has(r.e) && byId[r.a.id] === r.a && byId[r.b.id] === r.b)) continue;
    const r = Router.routeAll(ns, es, { soft, passes: quickRoute ? 0 : undefined });
    F.routes = r.routes; F.key = key; F.nEdges = es.length;
    F.stat = { bridges: r.nBridges, relaxed: r.nRelax, tight: r.nTight, unrouted: r.unrouted.length };
    buildRoutes(F);
  }
  routes = []; nBridges = nRelax = nTight = nUnrouted = 0;
  for (const F of FLOORS.values()) { routes.push(...F.routes); nBridges += F.stat.bridges; nRelax += F.stat.relaxed; nTight += F.stat.tight; nUnrouted += F.stat.unrouted; }
}
const casingMat = new T.MeshBasicMaterial({ color: COL.bg, side: T.DoubleSide });
const flowT = { value: 0 };
const FLOW_VS = 'attribute float dist;varying float vD;void main(){vD=dist;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
// destello: aclara las flechas de color y oscurece las claras (en una flecha blanca un destello blanco no se vería)
const FLOW_FS = 'uniform vec3 color;uniform float t;uniform float amp;varying float vD;void main(){float k=fract((vD-t)/3.0);float p=smoothstep(0.0,0.42,k)*(1.0-smoothstep(0.42,0.47,k));'
  + 'float lum=dot(color,vec3(0.299,0.587,0.114));float light=step(0.75,lum);'
  + 'vec3 tgt=mix(vec3(1.0),vec3(0.07,0.07,0.09),light);float s=mix(0.55,0.8,light);'
  + 'gl_FragColor=vec4(mix(color,tgt,s*p*amp),1.0);}';
/* geometría de una cinta: media anchura, altura sobre el suelo, puente (alto y media longitud), punta de flecha (largo y
   medio ancho) y radio de un giro suelto; en un mazo, cada carril hacia fuera suma 1 al radio (arcos concéntricos) */
const HW = .085, RY = .03, BH = .5, BL = .42, AL = .62, AW = .3, R0 = .5, R_NEST = 3;
// dibuja las rutas de la planta F en su grupo (los mazos y los cruces se miran dentro de la planta)
function buildRoutes(F) {
  const routes = F.routes, routeGroup = F.routeGrp;
  clearGroup(routeGroup); for (const m of F.mats) m.dispose(); F.mats = []; dirty = true;
  const key = (x, z) => x + ',' + z, unit = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]; };
  // esquinas de cada ruta (sin los puntos intermedios de los tramos rectos) y dónde gira cada una
  const crossAt = new Set(), cornerAt = new Map();
  for (const r of routes) {
    const cs = [r.pts[0]];
    for (let k = 1; k < r.pts.length - 1; k++) {
      const a = r.pts[k - 1], b = r.pts[k], c = r.pts[k + 1];
      const col = (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]); if (!col) cs.push(b);
    }
    cs.push(r.pts[r.pts.length - 1]);
    r.cs = cs.filter((p, k) => k === 0 || Math.hypot(p[0] - cs[k - 1][0], p[1] - cs[k - 1][1]) > 1e-6);
    for (const b of r.bridges) crossAt.add(key(b[0], b[1]));
    r.turns = [];
    for (let k = 1; k < r.cs.length - 1; k++) {
      const [ux, uz] = unit(r.cs[k - 1], r.cs[k]), [vx, vz] = unit(r.cs[k], r.cs[k + 1]);
      // hacia dentro del giro: −u + v; dos giros «iguales» recorren la misma L, en un sentido o en el contrario
      const t = { ix: Math.round(vx - ux), iz: Math.round(vz - uz), x: Math.round(r.cs[k][0]), z: Math.round(r.cs[k][1]) };
      r.turns[k] = t; const kk = key(t.x, t.z); if (!cornerAt.has(kk)) cornerAt.set(kk, []); cornerAt.get(kk).push(t);
    }
  }
  for (const r of routes) {
    const cs = r.cs, m = cs.length - 1, rad = new Array(m + 1).fill(0);
    // radio de cada giro: lo que pide su sitio en el mazo, recortado por la longitud de sus tramos y por los cruces
    for (let k = 1; k < m; k++) {
      const t = r.turns[k]; let lvl = 0;
      while (lvl < R_NEST && (cornerAt.get(key(t.x + (lvl + 1) * t.ix, t.z + (lvl + 1) * t.iz)) || []).some(o => o.ix === t.ix && o.iz === t.iz)) lvl++;
      let want = R0 + lvl;
      for (const [o, far, endCut] of [[cs[k - 1], k - 1 === 0, 0], [cs[k + 1], k + 1 === m, AL]]) {
        const [dx, dz, L] = unit(cs[k], o);
        if (far) want = Math.min(want, L - endCut - .05);
        for (let s = 1; s <= Math.min(L, want + 1); s++) if (crossAt.has(key(Math.round(cs[k][0] + dx * s), Math.round(cs[k][1] + dz * s)))) { want = Math.min(want, s - BL - .04); break; }
      }
      rad[k] = want;
    }
    for (let k = 1; k < m - 1; k++) {          // dos giros seguidos se reparten el tramo que los une
      const L = unit(cs[k], cs[k + 1])[2]; if (rad[k] + rad[k + 1] <= L) continue;
      if (Math.min(rad[k], rad[k + 1]) > L / 2) rad[k] = rad[k + 1] = L / 2;
      else if (rad[k] < rad[k + 1]) rad[k + 1] = L - rad[k]; else rad[k] = L - rad[k + 1];
    }
    for (let k = 1; k < m; k++) if (rad[k] < .12) rad[k] = 0;   // sin sitio para un arco: esquina viva

    // eje de la cinta: tramos rectos (con la joroba de los puentes) unidos por arcos
    const line = [];
    const put = (x, z, y) => { const q = line[line.length - 1]; if (!q || Math.hypot(q[0] - x, q[2] - z) > 1e-5) line.push([x, y, z]); };
    let tip = cs[m], tu = [1, 0];
    for (let k = 0; k < m; k++) {
      const A = cs[k], B = cs[k + 1], [ux, uz, L] = unit(A, B);
      const s0 = rad[k], s1 = k === m - 1 ? L - AL * .6 : L - rad[k + 1];
      const cen = r.bridges.filter(p => { const t = (p[0] - A[0]) * ux + (p[1] - A[1]) * uz; return t > 0 && t < L && Math.abs((p[0] - A[0]) * uz - (p[1] - A[1]) * ux) < 1e-6; })
        .map(p => (p[0] - A[0]) * ux + (p[1] - A[1]) * uz).sort((a, b) => a - b);
      put(A[0] + ux * s0, A[1] + uz * s0, 0);
      for (const c of cen) for (let t = 0; t <= 16; t++) { const f = t / 16, sa = c - BL + 2 * BL * f; if (sa > s0 && sa < s1) put(A[0] + ux * sa, A[1] + uz * sa, BH * (1 - Math.cos(2 * Math.PI * f)) / 2); }
      put(A[0] + ux * s1, A[1] + uz * s1, 0);
      if (k === m - 1) { tu = [ux, uz]; break; }
      const R = rad[k + 1]; if (!R) continue;
      const [vx, vz] = unit(B, cs[k + 2]), cx = B[0] - ux * R + vx * R, cz = B[1] - uz * R + vz * R, N = Math.max(5, Math.ceil(R * 9));
      for (let t = 1; t < N; t++) { const th = Math.PI / 2 * t / N, sn = Math.sin(th), cn = Math.cos(th); put(cx + ux * R * sn - vx * R * cn, cz + uz * R * sn - vz * R * cn, 0); }
    }
    // la cinta: en cada punto, el ancho se abre en la bisectriz de los dos tramos que se juntan (inglete)
    const P = [], C = [], Dd = [], n = line.length, off = [], dist = [0];
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)], b = line[i], c = line[Math.min(n - 1, i + 1)];
      const t1 = i > 0 ? unit([a[0], a[2]], [b[0], b[2]]) : null, t2 = i < n - 1 ? unit([b[0], b[2]], [c[0], c[2]]) : null;
      const n1 = t1 ? [-t1[1], t1[0]] : [-t2[1], t2[0]], n2 = t2 ? [-t2[1], t2[0]] : n1;
      let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = HW / Math.max(.5, mx * n1[0] + mz * n1[1]);
      off.push([mx * k, mz * k]); if (i) dist.push(dist[i - 1] + t1[2]);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = line[i], b = line[i + 1], oa = off[i], ob = off[i + 1], ya = RY + a[1], yb = RY + b[1];
      quad(P, [a[0] - oa[0], ya, a[2] - oa[1]], [a[0] + oa[0], ya, a[2] + oa[1]], [b[0] + ob[0], yb, b[2] + ob[1]], [b[0] - ob[0], yb, b[2] - ob[1]]);
      Dd.push(dist[i], dist[i], dist[i + 1], dist[i], dist[i + 1], dist[i + 1]);
      if (a[1] > 0 || b[1] > 0) {      // borde oscuro bajo el puente para separarlo de la línea que cruza
        const k2 = (HW + .07) / HW;
        quad(C, [a[0] - oa[0] * k2, ya - .025, a[2] - oa[1] * k2], [a[0] + oa[0] * k2, ya - .025, a[2] + oa[1] * k2], [b[0] + ob[0] * k2, yb - .025, b[2] + ob[1] * k2], [b[0] - ob[0] * k2, yb - .025, b[2] - ob[1] * k2]);
      }
    }
    { // punta de flecha
      const bx = tip[0] - tu[0] * AL, bz = tip[1] - tu[1] * AL, px = -tu[1] * AW, pz = tu[0] * AW, ya = RY + .004, De = dist[n - 1];
      P.push(tip[0], ya, tip[1], bx + px, ya, bz + pz, bx - px, ya, bz - pz); Dd.push(De + AL * .6, De - AL * .4, De - AL * .4);
    }
    r.poly = line.map(p => [p[0], p[2]]); r.poly.push(tip);   // eje dibujado: lo usan la selección y los puntos de paso
    r.col = new T.Color(COL[Model.edgeTier(r.a, r.b, r.e)]); r.dim = r.col.clone().lerp(new T.Color(COL.bg), .78);
    r.mat = new T.ShaderMaterial({ uniforms: { color: { value: r.col.clone() }, amp: { value: 1 }, t: flowT }, vertexShader: FLOW_VS, fragmentShader: FLOW_FS, side: T.DoubleSide });
    F.mats.push(r.mat);
    const rm = quadsMesh(P, r.mat); rm.geometry.setAttribute('dist', new T.Float32BufferAttribute(Dd, 1));
    routeGroup.add(rm);
    if (C.length) routeGroup.add(quadsMesh(C, casingMat));
  }
}

/* asas de edición: extremos (anillo = automático, disco = anclado) y puntos de paso */
const handleGroup = new T.Group();
const hRing = new T.RingGeometry(.15, .26, 28), hDisk = new T.CircleGeometry(.26, 28), hBack = new T.CircleGeometry(.34, 28);
const hMat = new T.MeshBasicMaterial({ color: 0xf2f2f2, depthTest: false }), hBackMat = new T.MeshBasicMaterial({ color: COL.bg, depthTest: false });
function addHandle(x, z, geo, mat) {
  for (const [g, m, o] of [[hBack, hBackMat, 96], [geo, mat, 97]]) { const h = new T.Mesh(g, m); h.rotation.x = -Math.PI / 2; h.position.set(x, .08, z); h.renderOrder = o; handleGroup.add(h); }
}
/* asas de tamaño: un cuadrado en las tres esquinas visibles del nodo seleccionado. La cámara mira siempre desde +x+z,
   así que la esquina −x−z queda detrás del nodo y su asa taparía la cara superior (y robaría los clics al nodo). */
const SIZE_OUT = .35;                                        // separación entre el borde visible y el asa
const hSq = new T.PlaneGeometry(.36, .36), hSqBack = new T.PlaneGeometry(.52, .52);
const sizeCorners = n => [[1, 1], [1, -1], [-1, 1]].map(([sx, sz]) => ({ sx, sz, x: n.x + sx * (n.vx + SIZE_OUT), z: n.z + sz * (n.vz + SIZE_OUT) }));
function addSquare(x, z) {
  for (const [g, m, o] of [[hSqBack, hBackMat, 96], [hSq, hMat, 97]]) { const h = new T.Mesh(g, m); h.rotation.x = -Math.PI / 2; h.position.set(x, .08, z); h.renderOrder = o; handleGroup.add(h); }
}
/* margen de colisión: mientras se mueve o redimensiona un nodo se ve el área que reserva (su medio tamaño + MIN_GAP/2
   por lado), y la de los nodos cercanos. Dos nodos chocan justo cuando sus márgenes se solapan (Router.canPlace),
   así que los márgenes pueden tocarse pero no montarse. Los que bloquean el último intento se ven en rojo. */
const marginGroup = new T.Group();
const M_HALF = Router.MIN_GAP / 2, M_NEAR = 6, M_BLOCK = 0xff6161;   // M_NEAR: holgura (celdas) hasta la que un vecino aún se muestra
const marginBox = (n, x = n.x, z = n.z, hx = n.hx, hz = n.hz) => [x - hx - M_HALF, z - hz - M_HALF, x + hx + M_HALF, z + hz + M_HALF];
// nodos con los que chocaría n en (x,z) con medio tamaño (hx,hz)
const blockersAt = (n, x, z, hx = n.hx, hz = n.hz) => onFloor(n.f).filter(m => m !== n && Math.abs(x - m.x) < hx + m.hx + Router.MIN_GAP && Math.abs(z - m.z) < hz + m.hz + Router.MIN_GAP);
let marginMats = [], marginKey = '';
// solid: contorno continuo (el nodo que se mueve), para no confundirlo con el discontinuo de las zonas
function addMargin(box, color, k, solid) {
  const line = new T.MeshBasicMaterial({ color, transparent: true, opacity: .9 * k, depthWrite: false, side: T.DoubleSide });
  const fillM = new T.MeshBasicMaterial({ color, transparent: true, opacity: .1 * k, depthWrite: false });
  marginMats.push(line, fillM);
  // por encima del suelo y de las paredes de cualquier planta abierta (renderOrder de 04b-floors.js)
  const P = []; if (solid) dashRect(P, box, .07, .016, 1e9, 0); else dashRect(P, box, .06, .016, .3, .22); const lm = quadsMesh(P, line); lm.renderOrder = 95; marginGroup.add(lm);
  const [x0, z0, x1, z1] = box, f = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), fillM);
  f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, .009, (z0 + z1) / 2); f.renderOrder = 95; marginGroup.add(f);
}
// n: nodo que se mueve (null quita los márgenes) · block: nodos que han impedido el último movimiento
function showMargins(n, block = []) {
  const key = n ? [n.id, n.x, n.z, n.hx, n.hz, ...block.map(m => m.id)].join() : '';
  if (key === marginKey) return; marginKey = key;
  clearGroup(marginGroup); for (const m of marginMats) m.dispose(); marginMats = []; dirty = true;
  if (!n) return;
  const bl = new Set(block);
  addMargin(marginBox(n), bl.size ? M_BLOCK : COL[n.tier], 1, true);
  for (const m of onFloor(n.f)) {
    if (m === n) continue;
    // holgura entre los dos márgenes (0 = se tocan): cuanto más cerca, más visible
    const gap = Math.max(Math.abs(n.x - m.x) - n.hx - m.hx - Router.MIN_GAP, Math.abs(n.z - m.z) - n.hz - m.hz - Router.MIN_GAP);
    if (bl.has(m)) addMargin(marginBox(m), M_BLOCK, 1);
    else if (gap < M_NEAR) addMargin(marginBox(m), COL[m.tier], .3 + .5 * (1 - Math.max(0, gap) / M_NEAR));
  }
}
let wpMats = [];
// e: flecha cuyas asas se muestran · n: nodo seleccionado (asas de tamaño)
function showHandles(e, n) {
  for (const c of [...handleGroup.children]) handleGroup.remove(c);
  for (const m of wpMats) m.dispose(); wpMats = [];
  if (n) for (const c of sizeCorners(n)) addSquare(c.x, c.z);
  const r = e && routes.find(r => r.e === e); if (!r) { dirty = true; return; }
  const a = r.pts[0], b = r.pts[r.pts.length - 1];
  addHandle(a[0], a[1], e.sp ? hDisk : hRing, hMat);
  addHandle(b[0], b[1], e.tp ? hDisk : hRing, hMat);
  const wm = new T.MeshBasicMaterial({ color: r.col, depthTest: false }); wpMats.push(wm);
  for (const w of e.wps) addHandle(w[0], w[1], hDisk, wm);
  dirty = true;
}
