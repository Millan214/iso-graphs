// Colocación de los nodos, compartida por la CLI (place, arrange) y el visor (botón «Ordenar»).
// Puro: sin imports ni DOM. Lo que necesita de model.mjs y router.mjs llega en `deps`
// ({ routeAll, canPlace, zoneBox, zoneLabelBoxes, prepareNode }), porque la build inyecta cada módulo por separado.
//
// Dos piezas:
//  · layerPlace: colocación por capas de los nodos sin coordenadas (camino más largo desde las fuentes);
//  · arrangeSteps / arrange: búsqueda local que mueve nodos y zonas y se queda con la disposición cuyas flechas
//    salen más limpias. El juez es el propio enrutador: se enruta cada candidata y se puntúa con WEIGHTS.

const AXES = { 'x+': ['x', 1, 'z'], 'x-': ['x', -1, 'z'], 'z+': ['z', 1, 'x'], 'z-': ['z', -1, 'x'] };
export const DIRECTIONS = Object.keys(AXES);

// lo que pesa cada defecto de una disposición (menor es mejor)
export const WEIGHTS = {
  cross: 20, tight: 6, bend: .8,                // flechas: cruces, giros pegados a un nodo y giros
  detour: .4, len: .03,                         // celdas de rodeo (lo que una flecha excede la distancia entre sus nodos) y,
                                                // casi nada, longitud: acercar nodos no puntúa, quitar rodeos sí
  relaxed: 500, unrouted: 2000,                 // flechas sin carril propio o sin ruta
  clash: 150,                                   // zonas que se rozan, nodos ajenos pegados a una zona o sobre su nombre
  move: .12                                     // por celda que se aparta un nodo de donde estaba (ordenar «suave»)
};
// candidatas como mucho · celdas que puede alejarse un nodo · hueco entre nodos al moverlos (no se apelotona:
// acortar flechas casi no puntúa y un nodo no se acerca a otro a menos de `comfort` celdas, salvo que ya lo estuviera)
export const LIMITS = { maxEvals: 900, reach: 9, comfort: 5, zoneMargin: 1 };

// nodes: [{id, kind, hx, hz, x, z}] con x == null en los que hay que colocar; los muta y devuelve sus ids
export function layerPlace(nodes, edges, zones, direction, deps) {
  const ax = AXES[direction || 'z-']; if (!ax) throw new Error('dirección no válida: ' + direction);
  const [pAxis, sign, sAxis] = ax;
  const byId = Object.fromEntries(nodes.map(n => [n.id, n]));
  const todo = nodes.filter(n => n.x == null);
  if (!todo.length) return [];

  // capas: camino más largo desde las fuentes, ignorando las aristas que cierran ciclos
  const out = {}, inc = {};
  for (const n of nodes) { out[n.id] = []; inc[n.id] = []; }
  for (const e of edges) { out[e.a].push(e.b); inc[e.b].push(e.a); }
  const state = {}, order = [];
  const dfs = id => { state[id] = 1; for (const b of out[id]) if (!state[b]) dfs(b); state[id] = 2; order.push(id); };
  for (const n of nodes) if (!inc[n.id].length && !state[n.id]) dfs(n.id);
  for (const n of nodes) if (!state[n.id]) dfs(n.id);
  order.reverse();
  const pos = Object.fromEntries(order.map((id, i) => [id, i]));
  const rank = {};
  for (const id of order) rank[id] = Math.max(0, ...inc[id].filter(a => pos[a] < pos[id]).map(a => rank[a] + 1));

  const zoneOf = {}; zones.forEach((z, i) => z.members.forEach(id => { if (!(id in zoneOf)) zoneOf[id] = i; }));
  const layers = [];
  for (const id of order) (layers[rank[id]] ||= []).push(byId[id]);
  // orden dentro de la capa: zona y luego baricentro de los predecesores (dos pasadas)
  const slot = {};
  layers.forEach(L => L.forEach((n, i) => slot[n.id] = i));
  for (let pass = 0; pass < 2; pass++) for (const L of layers) {
    if (!L) continue;
    const bc = n => { const p = inc[n.id].filter(a => rank[a] < rank[n.id]); return p.length ? p.reduce((s, a) => s + slot[a], 0) / p.length : slot[n.id]; };
    const key = new Map(L.map(n => [n, [zoneOf[n.id] ?? -1, bc(n)]]));
    L.sort((a, b) => { const ka = key.get(a), kb = key.get(b); return ka[0] - kb[0] || ka[1] - kb[1]; });
    L.forEach((n, i) => slot[n.id] = i);
  }

  const half = (n, axis) => axis === 'x' ? n.hx : n.hz;
  let p = 0, prevMax = 0;
  layers.forEach((L, r) => {
    if (!L) return;
    const maxP = Math.max(...L.map(n => half(n, pAxis)));
    if (r > 0) p += prevMax + maxP + 8;   // carriles para rutas, márgenes de zona y etiquetas
    prevMax = maxP;
    const ss = []; let s = 0;
    L.forEach((n, i) => {
      if (i) { const m = L[i - 1]; s += half(m, sAxis) + half(n, sAxis) + 5 + ((zoneOf[m.id] ?? -1) !== (zoneOf[n.id] ?? -1) ? 4 : 0); }
      ss.push(s);
    });
    const c = Math.round(s / 2);
    L.forEach((n, i) => { if (n.x == null) { n[pAxis] = sign * p; n[sAxis] = ss[i] - c; } });
  });

  // nodos ya colocados por el autor: aparta los nuevos que choquen con ellos
  const geo = n => deps.prepareNode({ ...n });
  const placed = nodes.filter(n => !todo.includes(n)).map(geo);
  for (const n of todo) {
    const g = geo(n); let k = 0;
    while (!deps.canPlace(g, g.x, g.z, placed) && k < 400) { k++; g[sAxis] = n[sAxis] + (k % 2 ? 1 : -1) * Math.ceil(k / 2); }
    n.x = g.x; n.z = g.z; placed.push(g);
  }
  return todo.map(n => n.id);
}

// Mide una disposición: enruta y cuenta. nodes: nodos preparados (prepareNode) · home: Map(id → [x, z]) de referencia
// passes: repasos del enrutador (0 = pasada rápida; undefined = el enrutado completo, el que verá el usuario)
export function measure(nodes, edges, zones, deps, passes, home, weights) {
  const W = weights || WEIGHTS, byId = {}; for (const n of nodes) byId[n.id] = n;
  const r = deps.routeAll(nodes, edges, { soft: deps.zoneLabelBoxes(zones, byId), passes });
  let bends = 0, length = 0, detour = 0;
  for (const x of r.routes) { const L = x.pts.length - 1; bends += x.bends; length += L; detour += Math.max(0, L - Math.abs(x.a.x - x.b.x) - Math.abs(x.a.z - x.b.z)); }
  const G = LIMITS.zoneMargin, boxes = zones.map(z => deps.zoneBox(z, byId)), labels = deps.zoneLabelBoxes(zones, byId); let clashes = 0;
  const hits = (n, b, g) => n.x + n.vx > b[0] - g && n.x - n.vx < b[2] + g && n.z + n.vz > b[1] - g && n.z - n.vz < b[3] + g;
  zones.forEach((z, i) => {
    const b = boxes[i];
    for (const n of nodes) if (!z.members.includes(n.id) && hits(n, b, G)) clashes++;
    for (let j = i + 1; j < zones.length; j++) { const c = boxes[j]; if (b[0] < c[2] + G && c[0] < b[2] + G && b[1] < c[3] + G && c[1] < b[3] + G) clashes++; }
  });
  for (const b of labels) for (const n of nodes) if (hits(n, b, 0)) clashes++;        // un nodo encima del nombre de una zona
  let dist = 0;
  if (home) for (const n of nodes) { const h = home.get(n.id); dist += Math.abs(n.x - h[0]) + Math.abs(n.z - h[1]); }
  const m = { bridges: r.nBridges, tight: r.nTight, bends, length, relaxed: r.nRelax, unrouted: r.unrouted.length, clashes, detour };
  m.value = W.unrouted * m.unrouted + W.relaxed * m.relaxed + W.cross * m.bridges + W.tight * m.tight + W.bend * bends + W.detour * detour + W.len * length + W.clash * clashes + W.move * dist;
  return m;
}

// Búsqueda local, por pasos (generador) para que el visor pueda mostrar el avance y cancelarla.
// nodes: nodos preparados y colocados; se mutan (x, z) y quedan en la mejor disposición encontrada, o donde estaban.
// edges: [{a, b, sp, tp, wps}] · zones: [{members, pad, label}]
// opts.locked: ids que no se mueven (además de los nodos con lock y de los extremos de flechas con puntos de paso)
// opts.start: Map(id → [x, z]) desde donde empezar a buscar (ordenar «de cero»); el antes sigue siendo lo que había
// opts.reach, opts.maxEvals, opts.weights: límites y pesos · opts.always: devolver el resultado aunque no mejore
// Cada paso entrega {evals, max}; al terminar devuelve {improved, before, after, positions, evals}.
export function* arrangeSteps(nodes, edges, zones, deps, opts = {}) {
  const W = { ...WEIGHTS, ...(opts.weights || {}) };
  const maxEvals = opts.maxEvals == null ? LIMITS.maxEvals : opts.maxEvals, reach = opts.reach == null ? LIMITS.reach : opts.reach;
  const home = new Map(nodes.map(n => [n.id, [n.x, n.z]]));
  const locked = new Set(opts.locked || []);
  for (const n of nodes) if (n.lock) locked.add(n.id);
  for (const e of edges) if (e.wps && e.wps.length) { locked.add(e.a); locked.add(e.b); }   // ruta afinada a mano
  const free = n => !locked.has(n.id);
  const score = passes => measure(nodes, edges, zones, deps, passes, origin, W);
  const snapshot = () => Object.fromEntries(nodes.map(n => [n.id, [n.x, n.z]]));
  let origin = home; const before = score();
  if (opts.start) for (const n of nodes) { const p = opts.start.get(n.id); if (p && free(n)) { n.x = p[0]; n.z = p[1]; } }
  // el punto de referencia de «cuánto se aparta» es donde arranca la búsqueda
  origin = new Map(nodes.map(n => [n.id, [n.x, n.z]]));
  const comfort = opts.comfort == null ? LIMITS.comfort : opts.comfort;
  const apart = (a, ax, az, b, bx, bz, g) => Math.abs(ax - bx) >= a.hx + b.hx + g || Math.abs(az - bz) >= a.hz + b.hz + g;

  // aplica [[nodo, x, z], …] si cabe (y, en los desplazamientos, si no se aleja demasiado); devuelve cómo deshacerlo
  function apply(changes, bounded) {
    const old = changes.map(([n]) => [n, n.x, n.z]);
    for (const [n, x, z] of changes) { n.x = x; n.z = z; }
    const moving = new Set(changes.map(c => c[0]));
    const ok = changes.every(([n]) => {
      const o = origin.get(n.id);
      if (!deps.canPlace(n, n.x, n.z, nodes)) return false;
      if (!bounded) return true;        // intercambios y espejos reutilizan sitios que ya existían
      if (Math.abs(n.x - o[0]) > reach || Math.abs(n.z - o[1]) > reach) return false;
      return nodes.every(m => { if (moving.has(m)) return true; const p = origin.get(m.id); return apart(n, n.x, n.z, m, m.x, m.z, comfort) || !apart(n, o[0], o[1], m, p[0], p[1], comfort); });
    });
    if (!ok) { for (const [n, x, z] of old) { n.x = x; n.z = z; } return null; }
    return old;
  }
  const byId = {}; for (const n of nodes) byId[n.id] = n;
  const zoneOf = {}; zones.forEach((z, i) => z.members.forEach(id => { if (!(id in zoneOf)) zoneOf[id] = i; }));
  const blocks = zones.map(z => z.members.map(id => byId[id])).filter(ms => ms.length > 1 && ms.every(free));
  // movimientos, del más amplio al más fino; cada uno calcula sus cambios con las posiciones del momento
  const moves = [];
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    if (free(a) && free(b) && (zoneOf[a.id] ?? -1) === (zoneOf[b.id] ?? -1)) moves.push([() => [[a, b.x, b.z], [b, a.x, a.z]], false]);   // intercambiar hermanos
  }
  for (const ms of blocks) {
    for (const k of ['x', 'z']) moves.push([() => {                                           // zona en espejo
      const c = Math.min(...ms.map(n => n[k])) + Math.max(...ms.map(n => n[k]));
      return ms.map(n => k === 'x' ? [n, c - n.x, n.z] : [n, n.x, c - n.z]);
    }, false]);
    for (const s of [3, -3, 6, -6]) for (const [dx, dz] of [[s, 0], [0, s]]) moves.push([() => ms.map(n => [n, n.x + dx, n.z + dz]), true]);   // zona entera
  }
  for (const n of nodes) if (free(n)) for (const s of [1, -1, 3, -3, 6, -6]) for (const [dx, dz] of [[s, 0], [0, s]]) moves.push([() => [[n, n.x + dx, n.z + dz]], true]);

  let cur = score(0), evals = 1, improved = true;
  while (improved && evals < maxEvals) {
    improved = false;
    for (const [make, bounded] of moves) {
      if (evals >= maxEvals) break;
      const old = apply(make(), bounded); if (!old) continue;
      const m = score(0); evals++;
      if (m.value < cur.value - 1e-6) { cur = m; improved = true; } else for (const [n, x, z] of old) { n.x = x; n.z = z; }
      yield { evals, max: maxEvals };
    }
  }
  // la búsqueda usa la pasada rápida del enrutador; el veredicto, el enrutado completo
  let after = score();
  const better = after.value < before.value - 1e-6;
  if (!better && !opts.always) { for (const n of nodes) { const h = home.get(n.id); n.x = h[0]; n.z = h[1]; } after = before; }
  return { improved: better, before, after, positions: snapshot(), evals };
}

export function arrange(nodes, edges, zones, deps, opts) {
  const it = arrangeSteps(nodes, edges, zones, deps, opts);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}
