// Colocación automática de los nodos sin coordenadas: capas por el camino más largo desde las fuentes,
// orden dentro de cada capa por zona y baricentro de los predecesores, separación suficiente para el enrutado.
import { prepareNode } from './model.mjs';
import { canPlace } from './router.mjs';

const AXES = { 'x+': ['x', 1, 'z'], 'x-': ['x', -1, 'z'], 'z+': ['z', 1, 'x'], 'z-': ['z', -1, 'x'] };
export const DIRECTIONS = Object.keys(AXES);

// muta spec.nodes (x, z) de los nodos sin colocar; devuelve la lista de ids colocados
export function place(spec, direction = 'z-') {
  const ax = AXES[direction]; if (!ax) throw new Error('dirección no válida: ' + direction);
  const [pAxis, sign, sAxis] = ax;
  const nodes = spec.nodes, byId = Object.fromEntries(nodes.map(n => [n.id, n]));
  const todo = nodes.filter(n => n.x == null);
  if (!todo.length) return [];

  // capas: camino más largo desde las fuentes, ignorando las aristas que cierran ciclos
  const out = {}, inc = {};
  for (const n of nodes) { out[n.id] = []; inc[n.id] = []; }
  for (const e of spec.edges) { out[e.a].push(e.b); inc[e.b].push(e.a); }
  const state = {}, order = [];
  const dfs = id => { state[id] = 1; for (const b of out[id]) if (!state[b]) dfs(b); state[id] = 2; order.push(id); };
  for (const n of nodes) if (!inc[n.id].length && !state[n.id]) dfs(n.id);
  for (const n of nodes) if (!state[n.id]) dfs(n.id);
  order.reverse();
  const pos = Object.fromEntries(order.map((id, i) => [id, i]));
  const rank = {};
  for (const id of order) rank[id] = Math.max(0, ...inc[id].filter(a => pos[a] < pos[id]).map(a => rank[a] + 1));

  const zoneOf = {}; spec.zones.forEach((z, i) => z.members.forEach(id => { if (!(id in zoneOf)) zoneOf[id] = i; }));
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
      if (i) { const m = L[i - 1]; s += half(m, sAxis) + half(n, sAxis) + 4 + ((zoneOf[m.id] ?? -1) !== (zoneOf[n.id] ?? -1) ? 4 : 0); }
      ss.push(s);
    });
    const c = Math.round(s / 2);
    L.forEach((n, i) => { if (n.x == null) { n[pAxis] = sign * p; n[sAxis] = ss[i] - c; } });
  });

  // nodos ya colocados por el autor: aparta los nuevos que choquen con ellos
  const geo = n => prepareNode({ ...n });
  const placed = nodes.filter(n => !todo.includes(n)).map(geo);
  for (const n of todo) {
    const g = geo(n); let k = 0;
    while (!canPlace(g, g.x, g.z, placed) && k < 400) { k++; g[sAxis] = n[sAxis] + (k % 2 ? 1 : -1) * Math.ceil(k / 2); }
    n.x = g.x; n.z = g.z; placed.push(g);
  }
  return todo.map(n => n.id);
}
