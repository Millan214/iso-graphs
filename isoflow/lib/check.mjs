// Comprobación sin navegador: ejecuta el mismo enrutador que el visor y revisa la composición.
import { prepareNode, zoneBox, zoneLabelBoxes, nameOf, SIDE_NAMES, splitFloors } from './model.mjs';
import { routeAll, canPlace, MIN_GAP } from './router.mjs';

// Cada planta (el suelo y el interior de cada proceso) se comprueba por separado, como la enruta el visor; el resumen
// suma todas. Los avisos de una planta interior dicen en qué proceso están.
export function analyze(spec) {
  const issues = [];
  const add = (level, code, msg, extra) => issues.push({ level, code, msg, ...extra });
  const all = spec.nodes.map(n => prepareNode({ ...n }));
  const edges = spec.edges.map(e => ({ ...e, wps: e.wps.map(w => [...w]) }));
  const routes = [], tot = { routed: 0, bridges: 0, bends: 0, tight: 0, shared: 0, unrouted: 0 };
  for (const F of splitFloors(all, edges, spec.zones)) {
    const nodes = F.nodes, byId = Object.fromEntries(nodes.map(n => [n.id, n]));
    const where = F.f ? ` (dentro de "${F.f}")` : '', fl = F.f ? { floor: F.f } : {};

    // separación entre nodos (la misma regla que aplica el visor al arrastrar)
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (!canPlace(a, a.x, a.z, [b])) add('error', 'too-close', `"${a.id}" y "${b.id}" están demasiado juntos${where}: deja ${MIN_GAP} celdas libres entre sus bordes en x o en z`, { nodes: [a.id, b.id], ...fl });
    }

    const r = routeAll(nodes, F.edges, { soft: zoneLabelBoxes(F.zones, byId) });
    for (const e of r.unrouted) add('error', 'unrouted', `no hay ruta posible para ${e.a} → ${e.b}${where} (¿anclaje o punto de paso bloqueado?)`, { edge: [e.a, e.b], ...fl });
    for (const x of r.routes.filter(x => x.relaxed)) add('error', 'shared-segment', `${x.a.id} → ${x.b.id}${where} no encuentra un carril libre y comparte tramos con otra ruta: separa los nodos o ancla sus extremos`, { edge: [x.a.id, x.b.id], ...fl });
    for (const x of r.routes.filter(x => x.tight && !x.relaxed)) add('warning', 'tight-turn', `${x.a.id} → ${x.b.id}${where} gira pegada a un nodo en vez de entrar o salir recta: deja más sitio entre los nodos o ancla ese extremo en otro lado`, { edge: [x.a.id, x.b.id], ...fl });
    if (r.nBridges > Math.max(4, F.edges.length * .6)) add('warning', 'many-crossings', `${r.nBridges} cruces para ${F.edges.length} flechas${where}: reordena los nodos para que el flujo vaya en un solo sentido`, fl);

    // zonas
    const boxes = F.zones.map(z => ({ z, box: zoneBox(z, byId) }));
    const zname = z => z.label || z.members.join('+');
    for (const { z, box } of boxes) for (const n of nodes) {
      if (z.members.includes(n.id)) continue;
      if (n.x + n.vx > box[0] && n.x - n.vx < box[2] && n.z + n.vz > box[1] && n.z - n.vz < box[3]) add('warning', 'zone-intrusion', `"${n.id}" queda dentro de la zona "${zname(z)}" sin ser miembro`, { node: n.id, ...fl });
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box, b = boxes[j].box;
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) add('warning', 'zone-overlap', `las zonas "${zname(boxes[i].z)}" y "${zname(boxes[j].z)}" se solapan`, fl);
    }

    tot.routed += r.routes.length; tot.bridges += r.nBridges; tot.bends += r.routes.reduce((s, x) => s + x.bends, 0);
    tot.tight += r.nTight; tot.shared += r.nRelax; tot.unrouted += r.unrouted.length;
    for (const x of r.routes) routes.push({
      ...fl, from: x.a.id, to: x.b.id, length: x.pts.length - 1, bridges: x.bridges.length, bends: x.bends, tight: x.tight, relaxed: x.relaxed,
      fromSide: SIDE_NAMES[x.sp.d], toSide: SIDE_NAMES[x.tp.d], fromOffset: x.sp.o, toOffset: x.tp.o, label: nameOf(x.a) + ' → ' + nameOf(x.b)
    });
  }

  // extensión: la del suelo (las plantas interiores tienen sus propias coordenadas)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const n of all) if (!n.parent) { x0 = Math.min(x0, n.x - n.hx); x1 = Math.max(x1, n.x + n.hx); z0 = Math.min(z0, n.z - n.hz); z1 = Math.max(z1, n.z + n.hz); }
  const errors = issues.filter(i => i.level === 'error').length;
  const floors = new Set(all.map(n => n.parent || '')).size;
  return {
    ok: errors === 0,
    summary: { nodes: all.length, edges: spec.edges.length, floors, ...tot, extent: { x: [x0, x1], z: [z0, z1] } },
    issues, routes
  };
}
