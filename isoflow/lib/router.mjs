// Enrutado ortogonal compartido por la CLI (check) y el visor. Puro: sin imports ni DOM.
//
// A* sobre estados (punto de la cuadrícula, sentido). Cada paso cuesta 1 y encima se suman las preferencias de COST:
//  · zona de entrada: en el anillo de celdas que rodea a cada nodo solo es gratis moverse en perpendicular a su cara,
//    así que una flecha sale y llega recta y gira, como pronto, en la segunda celda (un giro pegado al nodo o pasar
//    rozándolo solo se acepta si no hay otro camino razonable);
//  · cruces: cruzar otra flecha cuesta como un rodeo de COST.cross celdas;
//  · mazos: avanzar pegada a un tramo paralelo ya trazado sale algo más barato, de modo que las flechas que van
//    hacia el mismo sitio comparten pasillo en carriles contiguos y giran juntas;
//  · nombres de zona: pasar por encima de un rótulo (opts.soft) cuesta COST.label por celda;
//  · centro: cada celda que un extremo se aparta del centro de su lado cuesta OFF_COST.
// Reglas fijas: ninguna ruta comparte un tramo con otra; en un cruce se sigue recto y una de las dos hace un puente.
// Tras la primera pasada (primero las rutas fijadas a mano, luego las cortas) se repasa: cada flecha se quita y se
// vuelve a trazar con las demás puestas, hasta que ninguna cambia; se conserva el mejor resultado.
// Si una arista no tiene hueco limpio se enruta en modo relajado (puede compartir tramos) y se cuenta en nRelax.

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export const MIN_GAP = 3;   // carriles libres mínimos entre los bordes de dos nodos
const MARGIN = 9;
// coste por celda de separación entre un puerto y el centro de su lado
export const OFF_COST = 1.6;
export const COST = { turn: .8, cross: 20, zone: 3, bundle: .15, label: 1.5 };
export const PASSES = 4;    // repasos como máximo
const offCost = p => p ? OFF_COST * Math.abs(p.o) : 0;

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

// edges: [{a,b,sp,tp,wps}] · opts.passes: repasos (0 = solo la primera pasada, más rápida)
// opts.soft: rectángulos [x0,z0,x1,z1] que conviene no pisar (los nombres de las zonas)
// devuelve {routes:[{e,a,b,pts,bridges,relaxed,sp,tp,bends,tight}], nBridges, nRelax, nTight, unrouted:[e]}
export function routeAll(nodes, edges, opts = {}) {
  const passes = opts.passes == null ? PASSES : opts.passes;
  const { turn: TURN, cross: CROSS, zone: ZONE, bundle: BUNDLE, label: LABEL } = COST;
  const byId = {}; for (const n of nodes) byId[n.id] = n;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x - n.hx); x1 = Math.max(x1, n.x + n.hx); z0 = Math.min(z0, n.z - n.hz); z1 = Math.max(z1, n.z + n.hz); }
  for (const e of edges) for (const w of e.wps) { x0 = Math.min(x0, w[0]); x1 = Math.max(x1, w[0]); z0 = Math.min(z0, w[1]); z1 = Math.max(z1, w[1]); }
  const GX0 = x0 - MARGIN, GX1 = x1 + MARGIN, GZ0 = z0 - MARGIN, GZ1 = z1 + MARGIN;
  const W = GX1 - GX0 + 1, H = GZ1 - GZ0 + 1, NN = W * H;
  const blk = new Uint8Array(NN);
  const zone = new Uint8Array(NN);  // anillo de un nodo: 1 solo es gratis moverse en x, 2 solo en z, 3 en ninguno (esquina)
  const occ = new Uint8Array(NN);   // 0 libre, 1 tramo recto en x, 2 recto en z, 3 bloqueado (giro, extremo o cruce)
  const own = new Array(NN);        // camino que ocupa cada celda con un tramo recto (para saber a quién cruza otro)
  const segs = new Set();
  const id = (x, z) => (x < GX0 || x > GX1 || z < GZ0 || z > GZ1) ? -1 : (z - GZ0) * W + (x - GX0);
  const sk = (a, b) => a < b ? a * NN + b : b * NN + a;
  const soft = new Uint8Array(NN);
  for (const b of opts.soft || []) for (let x = Math.ceil(b[0] - .3); x <= Math.floor(b[2] + .3); x++) for (let z = Math.ceil(b[1] - .3); z <= Math.floor(b[3] + .3); z++) { const i = id(x, z); if (i >= 0) soft[i] = 1; }
  const ring = (x, z, v) => { const i = id(x, z); if (i >= 0) zone[i] = zone[i] && zone[i] !== v ? 3 : v; };
  for (const n of nodes) {
    for (let x = n.x - n.hx; x <= n.x + n.hx; x++) for (let z = n.z - n.hz; z <= n.z + n.hz; z++) blk[id(x, z)] = 1;
    for (let o = -n.hz; o <= n.hz; o++) { ring(n.x - n.hx - 1, n.z + o, 1); ring(n.x + n.hx + 1, n.z + o, 1); }
    for (let o = -n.hx; o <= n.hx; o++) { ring(n.x + o, n.z - n.hz - 1, 2); ring(n.x + o, n.z + n.hz + 1, 2); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) ring(n.x + sx * (n.hx + 1), n.z + sz * (n.hz + 1), 3);
  }

  // starts: [{i, d, p?}] · tgt: Map(índice → puerto o null). El coste de un extremo (descentrado, o al que se llega
  // de lado) se suma al salir y al llegar; una llegada entra en el montón como estado «final» (S + s) con su coste
  // completo, así que la primera que sale es la de menor coste total.
  const S = NN * 4, g = new Float64Array(S), pv = new Int32Array(S), closed = new Uint8Array(S), HK = 1 - BUNDLE;
  function search(starts, tgt, relax) {
    g.fill(Infinity); pv.fill(-1); closed.fill(0);
    let tx0 = Infinity, tx1 = -Infinity, tz0 = Infinity, tz1 = -Infinity;
    for (const i of tgt.keys()) { const x = i % W + GX0, z = ((i / W) | 0) + GZ0; tx0 = Math.min(tx0, x); tx1 = Math.max(tx1, x); tz0 = Math.min(tz0, z); tz1 = Math.max(tz1, z); }
    const hs = (x, z) => HK * (Math.max(0, tx0 - x, x - tx1) + Math.max(0, tz0 - z, z - tz1));
    const heap = new Heap();
    for (const s0 of starts) { const s = s0.i * 4 + s0.d, c0 = offCost(s0.p); if (c0 >= g[s]) continue; g[s] = c0; heap.push(c0 + hs(s0.i % W + GX0, ((s0.i / W) | 0) + GZ0), s); }
    while (heap.size) {
      const v = heap.pop();
      if (v >= S) { const ids = [], ds = []; let c = v - S; while (c !== -1) { ids.push(c >> 2); ds.push(c & 3); c = pv[c]; } ids.reverse(); ds.reverse(); return { ids, ds }; }
      const s = v; if (closed[s]) continue; closed[s] = 1;
      const i = s >> 2, d = s & 3, x = i % W + GX0, z = ((i / W) | 0) + GZ0;
      if (tgt.has(i)) { const p = tgt.get(i); heap.push(g[s] + offCost(p) + (p && d !== p.d ? ZONE + TURN : 0), S + s); continue; }
      const o = relax ? 0 : occ[i], crossing = o === 1 || o === 2;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === ((d + 2) & 3)) continue;
        if (crossing && nd !== d) continue;            // en un cruce solo se sigue recto
        const jx = x + DX[nd], jz = z + DZ[nd], j = id(jx, jz); if (j < 0 || blk[j]) continue;
        const ax = (nd & 1) + 1;
        let c = 1 + (nd !== d ? TURN : 0);
        if (zone[i] && zone[i] !== ax) c += ZONE;       // dentro de una zona de entrada solo se va en perpendicular al nodo
        if (zone[j] && zone[j] !== ax) c += ZONE;
        if (soft[j]) c += LABEL;
        if (!relax) {
          if (segs.has(sk(i, j))) continue;             // nunca compartir tramos
          const oj = occ[j]; if (oj === 3) continue;
          if (oj) { if (oj === ax) continue; c += CROSS; }
          else {                                        // pegada a un tramo paralelo: mazo
            const a = (nd & 1) ? id(jx - 1, jz) : id(jx, jz - 1), b = (nd & 1) ? id(jx + 1, jz) : id(jx, jz + 1);
            if ((a >= 0 && occ[a] === ax) || (b >= 0 && occ[b] === ax)) c -= BUNDLE;
          }
        }
        const ns = j * 4 + nd, ng = g[s] + c;
        if (ng < g[ns]) { g[ns] = ng; pv[ns] = s; heap.push(ng + hs(jx, jz), ns); }
      }
    }
    return null;
  }

  // marca en occ/segs las celdas ids[from..] de un camino; devuelve los índices donde cruza por encima de otra ruta
  function mark(ids, ds, from, br, p) {
    for (let k = from; k <= ids.length - 2; k++) {
      const i = ids[k];
      if (k === 0) { occ[i] = 3; continue; }
      if (ds[k] !== ds[k + 1]) occ[i] = 3; else if (occ[i] === 0) { occ[i] = (ds[k] & 1) + 1; own[i] = p; }
      else { occ[i] = 3; br.push(k); if (p && own[i] && own[i] !== p) p.over.push(own[i]); }
    }
    for (let k = from + 1; k < ids.length; k++) segs.add(sk(ids[k - 1], ids[k]));
  }
  // deja occ/segs como si solo existieran los caminos de list (en ese orden: el posterior hace el puente)
  function replay(list) {
    occ.fill(0); segs.clear();
    for (const p of list) { p.br = []; p.over = []; if (p.relaxed) continue; mark(p.ids, p.ds, 0, p.br, p); occ[p.ids[p.ids.length - 1]] = 3; }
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
    const ids = [], ds = []; let sp = null, tp = null;
    for (const L of legs) {
      const r = search(starts, L, relax); if (!r) return null;
      const from = ids.length ? ids.length - 1 : 0;
      if (!ids.length) { ids.push(...r.ids); ds.push(...r.ds); sp = starts.find(s => s.i === r.ids[0]).p; }
      else { ids.push(...r.ids.slice(1)); ds.push(...r.ds.slice(1)); }
      if (!relax) mark(ids, ds, from, [], null);
      starts = [{ i: ids[ids.length - 1], d: ds[ds.length - 1] }];
      tp = L.get(ids[ids.length - 1]);
    }
    // giros y extremos pegados al nodo (la flecha no sale o no llega recta)
    let bends = 0; for (let k = 1; k < ids.length - 1; k++) if (ds[k] !== ds[k + 1]) bends++;
    const tight = (ids.length > 1 && ds[1] !== ds[0] ? 1 : 0) + (ds[ds.length - 1] !== tp.d ? 1 : 0);
    // lo que paga este camino por sí solo, con los mismos pesos que la búsqueda (sin cruces ni mazos)
    let pen = offCost(sp) + offCost(tp) + (ds[ds.length - 1] !== tp.d ? ZONE + TURN : 0);
    for (let k = 1; k < ids.length; k++) {
      const ax = (ds[k] & 1) + 1;
      if (zone[ids[k - 1]] && zone[ids[k - 1]] !== ax) pen += ZONE;
      if (zone[ids[k]] && zone[ids[k]] !== ax) pen += ZONE;
      if (soft[ids[k]]) pen += LABEL;
    }
    return { e, ids, ds, sp, tp, relaxed: relax, bends, tight, cost: ids.length + TURN * bends + pen, br: [], over: [] };
  }
  // traza e con los demás caminos ya puestos
  function place(e, others) {
    replay(others); let r = routeEdge(e, false);
    if (!r) { replay(others); r = routeEdge(e, true); }
    return r;
  }
  // menor es mejor: sin ruta, tramos compartidos y, después, el coste del conjunto con los pesos de la búsqueda
  // (un cruce pesa COST.cross; un garabato pegado a un nodo, más que un cruce)
  function score(list) {
    replay(list);
    let relaxed = 0, total = 0;
    for (const p of list) { if (p.relaxed) relaxed++; total += CROSS * p.br.length + p.cost; }
    return [edges.length - list.length, relaxed, total];
  }
  const better = (a, b) => { for (let k = 0; k < a.length; k++) if (Math.abs(a[k] - b[k]) > 1e-9) return a[k] < b[k]; return false; };

  // Varios órdenes de partida (el resultado de trazar una a una depende de quién pasa primero): en todos van antes
  // las rutas fijadas a mano; luego las cortas, las largas o el orden de la especificación. Gana el mejor conjunto.
  const man = e => Math.abs(byId[e.a].x - byId[e.b].x) + Math.abs(byId[e.a].z - byId[e.b].z);
  const fixed = e => e.sp || e.tp || e.wps.length ? 0 : 1e4, idx = new Map(edges.map((e, k) => [e, k]));
  const orders = [e => fixed(e) + man(e), e => fixed(e) - man(e), e => fixed(e) + idx.get(e)].slice(0, passes ? 3 : 1)
    .map(pri => edges.slice().sort((p, q) => pri(p) - pri(q) || idx.get(p) - idx.get(q)));
  let order = orders[0], best = null, bestScore = null, bestOrder = order;
  const listOf = (m, skip) => order.filter(e => e !== skip && m.get(e)).map(e => m.get(e));
  const keep = m => { const sc = score(listOf(m)); if (!best || better(sc, bestScore)) { best = new Map(m); bestScore = sc; bestOrder = order; return true; } return false; };
  for (order of orders) {
    const cur = new Map();
    for (const e of order) cur.set(e, place(e, listOf(cur, e)));
    keep(cur);
    // repasos: cada flecha se quita y se vuelve a trazar con las demás puestas
    for (let pass = 0; pass < passes; pass++) {
      let changed = false;
      for (const e of order) {
        const old = cur.get(e), r = place(e, listOf(cur, e));
        if (!old !== !r || (r && (r.relaxed !== old.relaxed || r.ids.length !== old.ids.length || r.ids.some((v, k) => v !== old.ids[k])))) changed = true;
        cur.set(e, r);
      }
      if (!changed) break;
      keep(cur);
    }
    // cruces que quedan: se quitan a la vez las dos flechas de cada cruce y se vuelven a trazar en los dos órdenes,
    // por si una cede el paso a la otra; se acepta lo que mejore el conjunto
    let mine = new Map(cur), mineScore = score(listOf(mine));
    for (let round = 0; round < passes; round++) {
      replay(listOf(mine));
      const pairs = []; for (const p of listOf(mine)) for (const q of p.over) if (!pairs.some(([a, b]) => (a === p.e && b === q.e) || (a === q.e && b === p.e))) pairs.push([p.e, q.e]);
      let improved = false;
      for (const [a, b] of pairs) for (const [first, second] of [[a, b], [b, a]]) {
        const m = new Map(mine); m.set(first, null); m.set(second, null);
        m.set(first, place(first, listOf(m))); m.set(second, place(second, listOf(m)));
        const sc = score(listOf(m));
        if (better(sc, mineScore)) { mine = m; mineScore = sc; improved = true; }
      }
      if (!improved) break;
    }
    keep(mine);
  }
  order = bestOrder;

  const list = listOf(best); replay(list);
  const routes = [], unrouted = order.filter(e => !best.get(e)); let nBridges = 0, nRelax = 0, nTight = 0;
  for (const r of list) {
    const A = byId[r.e.a], B = byId[r.e.b], pts = [stubEnd(A, r.sp)];
    for (const i of r.ids) pts.push([i % W + GX0, ((i / W) | 0) + GZ0]);
    pts.push(stubEnd(B, r.tp));
    routes.push({ e: r.e, a: A, b: B, pts, bridges: r.br.map(k => pts[k + 1]), relaxed: r.relaxed, sp: r.sp, tp: r.tp, bends: r.bends, tight: r.tight });
    nBridges += r.br.length; nTight += r.tight; if (r.relaxed) nRelax++;
  }
  return { routes, nBridges, nRelax, nTight, unrouted };
}
