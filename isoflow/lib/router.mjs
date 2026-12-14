// Enrutado ortogonal compartido por la CLI (check) y el visor. Puro: sin imports ni DOM.
//
// A* sobre estados (punto de la cuadrícula, sentido). Coste 1 por paso; los giros y los cruces solo desempatan,
// así que cada ruta es de longitud mínima dentro del hueco que le dejan las anteriores.
// Reglas: ninguna ruta comparte un tramo con otra; en un cruce se sigue recto y la ruta posterior hace un puente.
// Si una arista no tiene hueco limpio se enruta en modo relajado (puede compartir tramos) y se cuenta en nRelax.

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export const MIN_GAP = 3;   // carriles libres mínimos entre los bordes de dos nodos
const TURN = .01, CROSS = .05, MARGIN = 9;

// puerto = punto de la cuadrícula junto al borde de un nodo; s = sentido hacia dentro del nodo, o = desplazamiento sobre ese lado
export function portAt(n, s, o) {
  if (s === 0) return { x: n.x - n.hx - 1, z: n.z + o, d: 0, o };
  if (s === 2) return { x: n.x + n.hx + 1, z: n.z + o, d: 2, o };
  if (s === 1) return { x: n.x + o, z: n.z - n.hz - 1, d: 1, o };
  return { x: n.x + o, z: n.z + n.hz + 1, d: 3, o };
}
export function ports(n) {
  const P = [];
  for (let o = -n.hz; o <= n.hz; o++) P.push(portAt(n, 0, o), portAt(n, 2, o));
  for (let o = -n.hx; o <= n.hx; o++) P.push(portAt(n, 1, o), portAt(n, 3, o));
  return P;
}
// punto donde la flecha toca el contorno visible del nodo
export function stubEnd(n, p) {
  const ux = DX[p.d], uz = DZ[p.d];
  if (n.kind === 'database') {
    const o = (p.d & 1) ? p.x - n.x : p.z - n.z, a = Math.sqrt(Math.max(0, n.r * n.r - o * o));
    return (p.d & 1) ? [p.x, n.z - uz * a] : [n.x - ux * a, p.z];
  }
  return (p.d & 1) ? [p.x, n.z - uz * n.vz] : [n.x - ux * n.vx, p.z];
}
// ¿cabe el nodo n en (x,z) dejando al menos MIN_GAP carriles con los demás?
export function canPlace(n, x, z, nodes) {
  for (const m of nodes) {
    if (m === n) continue;
    if (Math.abs(x - m.x) < n.hx + m.hx + MIN_GAP && Math.abs(z - m.z) < n.hz + m.hz + MIN_GAP) return false;
  }
  return true;
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

// edges: [{a,b,sp,tp,wps}] · devuelve {routes:[{e,a,b,pts,bridges,relaxed}], nBridges, nRelax, unrouted:[e]}
export function routeAll(nodes, edges) {
  const byId = {}; for (const n of nodes) byId[n.id] = n;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x - n.hx); x1 = Math.max(x1, n.x + n.hx); z0 = Math.min(z0, n.z - n.hz); z1 = Math.max(z1, n.z + n.hz); }
  for (const e of edges) for (const w of e.wps) { x0 = Math.min(x0, w[0]); x1 = Math.max(x1, w[0]); z0 = Math.min(z0, w[1]); z1 = Math.max(z1, w[1]); }
  const GX0 = x0 - MARGIN, GX1 = x1 + MARGIN, GZ0 = z0 - MARGIN, GZ1 = z1 + MARGIN;
  const W = GX1 - GX0 + 1, H = GZ1 - GZ0 + 1, NN = W * H;
  const blk = new Uint8Array(NN);
  let occ = new Uint8Array(NN);   // 0 libre, 1 tramo recto en x, 2 recto en z, 3 bloqueado (giro, extremo o cruce)
  let segs = new Set();
  const id = (x, z) => (x < GX0 || x > GX1 || z < GZ0 || z > GZ1) ? -1 : (z - GZ0) * W + (x - GX0);
  const sk = (a, b) => a < b ? a * NN + b : b * NN + a;
  for (const n of nodes) for (let x = n.x - n.hx; x <= n.x + n.hx; x++) for (let z = n.z - n.hz; z <= n.z + n.hz; z++) blk[id(x, z)] = 1;

  function search(starts, tgt, relax) {
    const S = NN * 4, g = new Float64Array(S).fill(Infinity), pv = new Int32Array(S).fill(-1), closed = new Uint8Array(S);
    let tx0 = Infinity, tx1 = -Infinity, tz0 = Infinity, tz1 = -Infinity;
    for (const i of tgt.keys()) { const x = i % W + GX0, z = ((i / W) | 0) + GZ0; tx0 = Math.min(tx0, x); tx1 = Math.max(tx1, x); tz0 = Math.min(tz0, z); tz1 = Math.max(tz1, z); }
    const hs = (x, z) => Math.max(0, tx0 - x, x - tx1) + Math.max(0, tz0 - z, z - tz1);
    const heap = new Heap();
    for (const s0 of starts) { const s = s0.i * 4 + s0.d; g[s] = 0; heap.push(hs(s0.i % W + GX0, ((s0.i / W) | 0) + GZ0), s); }
    while (heap.size) {
      const s = heap.pop(); if (closed[s]) continue; closed[s] = 1;
      const i = s >> 2, d = s & 3, x = i % W + GX0, z = ((i / W) | 0) + GZ0;
      if (tgt.has(i)) { const ids = [], ds = []; let c = s; while (c !== -1) { ids.push(c >> 2); ds.push(c & 3); c = pv[c]; } ids.reverse(); ds.reverse(); return { ids, ds }; }
      const o = relax ? 0 : occ[i], crossing = o === 1 || o === 2;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === ((d + 2) & 3)) continue;
        if (crossing && nd !== d) continue;            // en un cruce solo se sigue recto
        const j = id(x + DX[nd], z + DZ[nd]); if (j < 0 || blk[j]) continue;
        let c = 1 + (nd !== d ? TURN : 0);
        if (!relax) {
          if (segs.has(sk(i, j))) continue;             // nunca compartir tramos
          const oj = occ[j]; if (oj === 3) continue;
          if (oj) { if ((nd & 1) === oj - 1) continue; c += CROSS; }
        }
        const ns = j * 4 + nd, ng = g[s] + c;
        if (ng < g[ns]) { g[ns] = ng; pv[ns] = s; heap.push(ng + hs(x + DX[nd], z + DZ[nd]), ns); }
      }
    }
    return null;
  }

  // origen → puntos de paso → destino, marcando la ocupación tramo a tramo
  function routeEdge(e, relax) {
    const A = byId[e.a], B = byId[e.b];
    const free = p => { const i = id(p.x, p.z); return i >= 0 && !blk[i] && (relax || !occ[i]); };
    let starts = (e.sp ? [portAt(A, e.sp.s, e.sp.o)] : ports(A)).filter(free).map(p => ({ i: id(p.x, p.z), d: (p.d + 2) & 3, p }));
    if (!starts.length) return null;
    const dst = new Map(); for (const p of (e.tp ? [portAt(B, e.tp.s, e.tp.o)] : ports(B))) if (free(p)) dst.set(id(p.x, p.z), p);
    if (!dst.size) return null;
    const legs = [];
    for (const w of e.wps) {
      const i = id(w[0], w[1]); if (i < 0 || blk[i] || (!relax && occ[i])) continue;
      const prev = legs[legs.length - 1]; if (prev && prev.has(i)) continue;
      legs.push(new Map([[i, null]]));
    }
    legs.push(dst);
    const ids = [], ds = [], br = []; let sp = null, tp = null;
    for (const L of legs) {
      const r = search(starts, L, relax); if (!r) return null;
      const from = ids.length ? ids.length - 1 : 0;
      if (!ids.length) { ids.push(...r.ids); ds.push(...r.ds); sp = starts.find(s => s.i === r.ids[0]).p; }
      else { ids.push(...r.ids.slice(1)); ds.push(...r.ds.slice(1)); }
      if (!relax) {
        for (let k = from; k <= ids.length - 2; k++) {
          const i = ids[k];
          if (k === 0) { occ[i] = 3; continue; }
          if (ds[k] !== ds[k + 1]) occ[i] = 3; else if (occ[i] === 0) occ[i] = (ds[k] & 1) + 1; else { occ[i] = 3; br.push(k); }
        }
        for (let k = from + 1; k < ids.length; k++) segs.add(sk(ids[k - 1], ids[k]));
      }
      starts = [{ i: ids[ids.length - 1], d: ds[ds.length - 1] }];
      tp = L.get(ids[ids.length - 1]);
    }
    if (!relax) occ[ids[ids.length - 1]] = 3;
    return { ids, ds, br, sp, tp };
  }

  const routes = [], unrouted = []; let nBridges = 0, nRelax = 0;
  const man = e => Math.abs(byId[e.a].x - byId[e.b].x) + Math.abs(byId[e.a].z - byId[e.b].z);
  const pri = e => (e.sp || e.tp || e.wps.length ? 0 : 1e4) + man(e);   // primero las rutas fijadas a mano, luego las cortas
  for (const e of edges.slice().sort((p, q) => pri(p) - pri(q))) {
    const occS = occ.slice(), segS = new Set(segs);
    let r = routeEdge(e, false), relaxed = false;
    if (!r) { occ = occS; segs = segS; r = routeEdge(e, true); relaxed = true; }
    if (!r) { unrouted.push(e); continue; }
    if (relaxed) nRelax++;
    const A = byId[e.a], B = byId[e.b], pts = [stubEnd(A, r.sp)];
    for (const i of r.ids) pts.push([i % W + GX0, ((i / W) | 0) + GZ0]);
    pts.push(stubEnd(B, r.tp));
    routes.push({ e, a: A, b: B, pts, bridges: r.br.map(k => pts[k + 1]), relaxed, sp: r.sp, tp: r.tp });
    nBridges += r.br.length;
  }
  return { routes, nBridges, nRelax, unrouted };
}
