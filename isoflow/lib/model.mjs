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

// Añade la geometría derivada de un nodo. hx/hz = medio tamaño en celdas (1 → ocupa 3×3 puntos de la cuadrícula).
export function prepareNode(n) {
  n.kind = KINDS[n.kind] || n.kind;
  n.tier = n.tier || 'neutral';
  n.x0 = n.x; n.z0 = n.z;
  if (n.kind === 'database') {
    n.r = n.hx * 1.15; n.vx = n.vz = n.r; n.ht = n.hx >= 2 ? 2.6 : 1.9;
  } else if (n.kind === 'process') {
    n.vx = n.hx + .25; n.vz = n.hz + .25; n.ht = 1.5;
  } else {
    n.vx = n.hx + .1; n.vz = n.hz + .1; n.ht = .3;
  }
  return n;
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
