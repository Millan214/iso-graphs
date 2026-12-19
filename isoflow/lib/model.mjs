// Modelo compartido por la CLI (Node) y el visor (navegador).
// Debe seguir siendo puro: sin imports, sin DOM, sin THREE. La build lo inyecta en el HTML.

export const BG = '#121212';
export const DEFAULT_PALETTE = {
  neutral: '#e6e6e6',
  bronze: '#d0700f',
  silver: '#b59f95',
  gold: '#e58be8',
  quarantine: '#ff7f7f'
};
export const KINDS = { source: 'source', src: 'source', process: 'process', proc: 'process', database: 'database', db: 'database' };
// lado del nodo en el que se ancla una flecha → sentido del puerto hacia dentro del nodo (0:+x 1:+z 2:-x 3:-z)
export const SIDES = { 'x-': 0, 'z-': 1, 'x+': 2, 'z+': 3 };
export const SIDE_NAMES = ['x-', 'z-', 'x+', 'z+'];

// medio tamaño visible (borde de la malla) de un nodo de tipo kind con medio tamaño h en celdas
export function visualHalf(kind, h) {
  return kind === 'database' ? h * 1.15 : kind === 'process' ? h + .25 : h + .1;
}
export const MAX_HALF = 4;
// fija el medio tamaño (hx, hz en celdas, de 1 a MAX_HALF) y recalcula la geometría derivada
export function sizeNode(n, hx, hz) {
  if (n.kind === 'database') hz = hx;
  n.hx = hx; n.hz = hz;
  n.vx = visualHalf(n.kind, hx); n.vz = visualHalf(n.kind, hz);
  if (n.kind === 'database') { n.r = n.vx; n.ht = hx >= 2 ? 2.6 : 1.9; }
  else n.ht = n.kind === 'process' ? 1.5 : .3;
  return n;
}
export const okSize = (n, hx, hz) => [hx, hz].every(v => Number.isInteger(v) && v >= 1 && v <= MAX_HALF) && (n.kind !== 'database' || hx === hz);

// Añade la geometría derivada de un nodo. hx/hz = medio tamaño en celdas (1 → ocupa 3×3 puntos de la cuadrícula).
export function prepareNode(n) {
  n.kind = KINDS[n.kind] || n.kind;
  n.tier = n.tier || 'neutral';
  n.x0 = n.x; n.z0 = n.z; n.hx0 = n.hx; n.hz0 = n.hz;
  n.lock = !!n.lock; n.lock0 = n.lock;   // bloqueado: «Ordenar» y `arrange` no lo mueven
  return sizeNode(n, n.hx, n.hz);
}

export const nameOf = n => n.label || n.name || n.id;

// color (nombre de tono) de una flecha: el de la base de datos a la que llega, si no el de la que sale, si no neutro
export function edgeTier(a, b, e) {
  if (e && e.tier) return e.tier;
  if (b.kind === 'database') return b.tier;
  if (a.kind === 'database') return a.tier;
  return 'neutral';
}

// rectángulo [x0,z0,x1,z1] de una zona a partir de la posición de sus nodos
export function zoneBox(z, byId) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const id of z.members) {
    const n = byId[id];
    x0 = Math.min(x0, n.x - n.vx); x1 = Math.max(x1, n.x + n.vx);
    z0 = Math.min(z0, n.z - n.vz); z1 = Math.max(z1, n.z + n.vz);
  }
  return [x0 - z.pad, z0 - z.pad, x1 + z.pad, z1 + z.pad];
}

// rectángulo aproximado [x0,z0,x1,z1] que ocupa en el suelo el nombre de una zona (fuera de ella, junto a su borde −x,
// desde la esquina +z). El ancho real depende de la fuente; aquí se estima por letras para que la CLI y el visor
// enruten igual. El enrutador procura no pasar flechas por encima.
export const ZONE_LABEL_H = 2;
export function zoneLabelBox(z, box) {
  if (!z.label) return null;
  const w = .9 * z.label.length + .8;
  return [box[0] - .05 - ZONE_LABEL_H, box[3] - .2 - w, box[0] - .05, box[3] - .2];
}
export function zoneLabelBoxes(zones, byId) {
  return zones.map(z => zoneLabelBox(z, zoneBox(z, byId))).filter(Boolean);
}

// copia limpia de las aristas de la especificación (estado editable del visor)
export function freshEdges(specEdges) {
  return specEdges.map(e => ({
    a: e.a, b: e.b, tier: e.tier || null,
    sp: e.sp ? { s: e.sp.s, o: e.sp.o } : null,
    tp: e.tp ? { s: e.tp.s, o: e.tp.o } : null,
    wps: (e.wps || []).map(w => [w[0], w[1]])
  }));
}

export const isGridInt = v => Number.isInteger(v) && Math.abs(v) < 500;
export function okPin(n, p) {
  return p === null || (!!p && [0, 1, 2, 3].includes(p.s) && isGridInt(p.o) && Math.abs(p.o) <= ((p.s & 1) ? n.hx : n.hz));
}

// Plantas: un nodo con parent vive dentro de ese proceso, en coordenadas relativas a su centro; sin parent, en el suelo
// (''). Las flechas y las zonas van dentro de una planta. Devuelve [{f, nodes, edges, zones}], el suelo primero; las
// listas son los mismos objetos que se reciben (mutar un nodo de una planta muta el de entrada).
export const floorKey = n => n.parent || '';
export function splitFloors(nodes, edges, zones = []) {
  const byId = {}, map = new Map([['', { f: '', nodes: [], edges: [], zones: [] }]]);
  const get = f => { if (!map.has(f)) map.set(f, { f, nodes: [], edges: [], zones: [] }); return map.get(f); };
  for (const n of nodes) { byId[n.id] = n; get(floorKey(n)).nodes.push(n); }
  for (const e of edges) get(floorKey(byId[e.a])).edges.push(e);
  for (const z of zones) get(floorKey(byId[z.members[0]])).zones.push(z);
  return [...map.values()].filter(F => F.nodes.length);
}
