// Colocación automática para la CLI: por capas (lib/arrange.mjs → layerPlace) y, después, la búsqueda que mueve los
// nodos recién colocados hasta que las flechas salen limpias (arrange). Los nodos que el autor ya colocó no se tocan.
import * as Model from './model.mjs';
import * as Router from './router.mjs';
import { layerPlace, arrange, arrangeSteps, measure, DIRECTIONS } from './arrange.mjs';

export { DIRECTIONS };
export const DEPS = { ...Router, ...Model };
const prepared = ns => ns.map(n => Model.prepareNode({ ...n }));

// Cada planta (el suelo y el interior de cada proceso) se coloca y se ordena por separado: sus nodos no chocan ni se
// enrutan con los de otra planta. Una planta interior colocada entera aquí se centra sobre su proceso (0, 0).
const floors = spec => Model.splitFloors(spec.nodes, spec.edges, spec.zones);
function center(F, placed) {
  if (!F.f || placed.length !== F.nodes.length) return;   // en el suelo, o con nodos que el autor ya colocó: tal cual
  const g = F.nodes.map(n => Model.prepareNode({ ...n }));
  const cx = Math.round((Math.min(...g.map(n => n.x - n.hx)) + Math.max(...g.map(n => n.x + n.hx))) / 2);
  const cz = Math.round((Math.min(...g.map(n => n.z - n.hz)) + Math.max(...g.map(n => n.z + n.hz))) / 2);
  for (const n of F.nodes) { n.x -= cx; n.z -= cz; }
}

// muta spec.nodes (x, z) de los nodos sin colocar; devuelve la lista de ids colocados
// opts.optimize: false deja la colocación por capas tal cual (más rápido)
export function place(spec, direction = 'z-', opts = {}) {
  const all = [];
  for (const F of floors(spec)) {
    const fixed = F.nodes.filter(n => n.x != null).map(n => n.id);
    const ids = layerPlace(F.nodes, F.edges, F.zones, direction, DEPS);
    if (ids.length && opts.optimize !== false) {
      const res = arrange(prepared(F.nodes), Model.freshEdges(F.edges), F.zones, DEPS, { locked: fixed, reach: 1e9 });
      if (res.improved) for (const n of F.nodes) [n.x, n.z] = res.positions[n.id];
    }
    center(F, ids); all.push(...ids);
  }
  return all;
}

// Reordena un diagrama ya colocado, planta a planta. Muta spec.nodes y devuelve {improved, before, after, moved: [ids]};
// before y after suman las medidas de todas las plantas.
// opts.scratch: recoloca por capas todo lo que no esté bloqueado y busca desde ahí · opts.direction: sentido del flujo
export function rearrange(spec, opts = {}) {
  const was = Object.fromEntries(spec.nodes.map(n => [n.id, [n.x, n.z]]));
  const sum = (a, b) => { const o = { ...a }; for (const k in b) if (typeof b[k] === 'number') o[k] = (o[k] || 0) + b[k]; return o; };
  let improved = false, before = {}, after = {}, evals = 0;
  for (const F of floors(spec)) {
    const o = {};
    if (opts.scratch) {
      const pinned = new Set(F.nodes.filter(n => n.lock).map(n => n.id));
      for (const e of F.edges) if (e.wps.length) { pinned.add(e.a); pinned.add(e.b); }
      const blank = F.nodes.map(n => pinned.has(n.id) ? { ...n } : { ...n, x: null, z: null });
      layerPlace(blank, F.edges, F.zones, opts.direction || 'z-', DEPS);
      Object.assign(o, { start: new Map(blank.map(n => [n.id, [n.x, n.z]])), reach: 1e9 });
    }
    const res = arrange(prepared(F.nodes), Model.freshEdges(F.edges), F.zones, DEPS, o);
    if (res.improved) for (const n of F.nodes) [n.x, n.z] = res.positions[n.id];
    improved ||= res.improved; evals += res.evals;
    before = sum(before, res.before); after = sum(after, res.improved ? res.after : res.before);
  }
  return { improved, before, after, evals, moved: spec.nodes.filter(n => n.x !== was[n.id][0] || n.z !== was[n.id][1]).map(n => n.id) };
}
export { arrangeSteps, measure };
