// Colocación automática para la CLI: por capas (lib/arrange.mjs → layerPlace) y, después, la búsqueda que mueve los
// nodos recién colocados hasta que las flechas salen limpias (arrange). Los nodos que el autor ya colocó no se tocan.
import * as Model from './model.mjs';
import * as Router from './router.mjs';
import { layerPlace, arrange, arrangeSteps, measure, DIRECTIONS } from './arrange.mjs';

export { DIRECTIONS };
export const DEPS = { ...Router, ...Model };
const prepared = spec => spec.nodes.map(n => Model.prepareNode({ ...n }));

// muta spec.nodes (x, z) de los nodos sin colocar; devuelve la lista de ids colocados
// opts.optimize: false deja la colocación por capas tal cual (más rápido)
export function place(spec, direction = 'z-', opts = {}) {
  const fixed = spec.nodes.filter(n => n.x != null).map(n => n.id);
  const ids = layerPlace(spec.nodes, spec.edges, spec.zones, direction, DEPS);
  if (ids.length && opts.optimize !== false) {
    const nodes = prepared(spec);
    const res = arrange(nodes, Model.freshEdges(spec.edges), spec.zones, DEPS, { locked: fixed, reach: 1e9 });
    if (res.improved) for (const n of spec.nodes) [n.x, n.z] = res.positions[n.id];
  }
  return ids;
}

// Reordena un diagrama ya colocado. Muta spec.nodes y devuelve {improved, before, after, moved: [ids]}.
// opts.scratch: recoloca por capas todo lo que no esté bloqueado y busca desde ahí · opts.direction: sentido del flujo
export function rearrange(spec, opts = {}) {
  const nodes = prepared(spec), was = Object.fromEntries(spec.nodes.map(n => [n.id, [n.x, n.z]]));
  const o = {};
  if (opts.scratch) {
    const pinned = new Set(spec.nodes.filter(n => n.lock).map(n => n.id));
    for (const e of spec.edges) if (e.wps.length) { pinned.add(e.a); pinned.add(e.b); }
    const blank = spec.nodes.map(n => pinned.has(n.id) ? { ...n } : { ...n, x: null, z: null });
    layerPlace(blank, spec.edges, spec.zones, opts.direction || 'z-', DEPS);
    Object.assign(o, { start: new Map(blank.map(n => [n.id, [n.x, n.z]])), reach: 1e9 });
  }
  const res = arrange(nodes, Model.freshEdges(spec.edges), spec.zones, DEPS, o);
  for (const n of spec.nodes) [n.x, n.z] = res.positions[n.id];
  return { improved: res.improved, before: res.before, after: res.after, evals: res.evals, moved: spec.nodes.filter(n => n.x !== was[n.id][0] || n.z !== was[n.id][1]).map(n => n.id) };
}
export { arrangeSteps, measure };
