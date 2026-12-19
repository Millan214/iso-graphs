/* ---------- arranque: datos de la especificación, diseño guardado y deshacer ----------
   En este punto la build ya ha definido SPEC (especificación normalizada), TXT (textos de la interfaz),
   Model y Router (lib/model.mjs y lib/router.mjs). */
const fail = () => { document.getElementById('err').hidden = false; document.body.dataset.isoflow = 'error'; };
if (!window.THREE) { fail(); return; }
const T = THREE;
const COL = { bg: new T.Color(SPEC.bg).getHex() };
for (const k in SPEC.palette) COL[k] = new T.Color(SPEC.palette[k]).getHex();
const MAJOR = 3;                       // una línea marcada cada 3 celdas; Mayús+flecha mueve 3 celdas
const NODES = SPEC.nodes.map(n => Model.prepareNode({ ...n }));
const byId = {}; for (const n of NODES) byId[n.id] = n;
const ZONES = SPEC.zones.map(z => ({ ...z }));
const nameOf = Model.nameOf;
// una arista: origen, destino, anclajes fijados (lado + desplazamiento) y puntos de paso
let edges = Model.freshEdges(SPEC.edges);

const KEY = SPEC.meta.storageKey + '-layout-v1';
/* objetos añadidos en el visor (menú contextual): viven en el diseño, no en la especificación. Cada uno lleva added: true.
   Al quitarlos se apuntan en retired para que rebuild() retire su malla y su etiqueta (al arrancar aún no hay escena). */
const SPEC_IDS = new Set(NODES.map(n => n.id)), ADD_KINDS = ['source', 'process', 'database'];
let retired = [];
function makeAdded(d, x, z) {
  const n = Model.prepareNode({ id: d.id, kind: d.kind, label: d.label, tier: d.tier || 'neutral', hx: 1, hz: 1, x, z, added: true });
  if (n.kind === 'source') n.icon = d.icon || 'DATA';
  NODES.push(n); byId[n.id] = n; return n;
}
function dropAdded(n) {
  const k = NODES.indexOf(n); if (k < 0) return;
  NODES.splice(k, 1); delete byId[n.id]; retired.push(n);
  edges = edges.filter(e => e.a !== n.id && e.b !== n.id);
}
const okAdd = d => d && typeof d.id === 'string' && /^[\w-]{1,40}$/.test(d.id) && !SPEC_IDS.has(d.id) && ADD_KINDS.includes(d.kind)
  && typeof d.label === 'string' && d.label.length <= 60 && (d.tier == null || d.tier in COL) && (d.icon == null || (typeof d.icon === 'string' && d.icon.length <= 6));
// n: id → [x, z, hx, hz, bloqueado] (tamaño y bloqueo son opcionales al leer: los diseños antiguos no los guardaban)
// add: objetos añadidos [{id, kind, label, tier, icon}] (su posición va en n)
const layout = () => ({ n: Object.fromEntries(NODES.map(n => [n.id, [n.x, n.z, n.hx, n.hz, n.lock ? 1 : 0]])), e: edges.map(e => ({ a: e.a, b: e.b, sp: e.sp, tp: e.tp, w: e.wps })),
  add: NODES.filter(n => n.added).map(n => { const d = { id: n.id, kind: n.kind, label: n.label, tier: n.tier }; if (n.icon) d.icon = n.icon; return d; }) });
const snap = () => JSON.stringify(layout());
const isInt = Model.isGridInt;
function applyLayout(L) {
  if (!L || typeof L !== 'object') return;
  // los objetos añadidos son los que diga el diseño: sobran los que no estén, y se crean los que falten
  const want = (Array.isArray(L.add) ? L.add : []).filter(okAdd), wantIds = new Set(want.map(d => d.id));
  for (const n of NODES.filter(n => n.added && !wantIds.has(n.id))) dropAdded(n);
  for (const d of want) {
    const p = L.n && L.n[d.id]; if (!Array.isArray(p) || !isInt(p[0]) || !isInt(p[1])) continue;
    const n = byId[d.id];
    if (n && (n.kind !== d.kind || n.tier !== (d.tier || 'neutral'))) dropAdded(n);   // otro tipo u otro color: se rehace la malla
    if (!byId[d.id]) makeAdded(d, p[0], p[1]); else { byId[d.id].label = d.label; if (d.icon) byId[d.id].icon = d.icon; }
  }
  if (L.n) for (const id in L.n) {
    const n = byId[id], p = L.n[id]; if (!n || !Array.isArray(p) || !isInt(p[0]) || !isInt(p[1])) continue;
    n.x = p[0]; n.z = p[1];
    Model.sizeNode(n, ...(p.length >= 4 && Model.okSize(n, p[2], p[3]) ? [p[2], p[3]] : [n.hx0, n.hz0]));
    n.lock = p.length >= 5 ? !!p[4] : n.lock0;
  }
  if (Array.isArray(L.e)) {
    const out = [];
    for (const e of L.e) {
      if (!e || !byId[e.a] || !byId[e.b] || e.a === e.b) continue;
      const sp = e.sp ?? null, tp = e.tp ?? null; if (!Model.okPin(byId[e.a], sp) || !Model.okPin(byId[e.b], tp)) continue;
      const w = Array.isArray(e.w) ? e.w.filter(p => Array.isArray(p) && isInt(p[0]) && isInt(p[1])).map(p => [p[0], p[1]]) : [];
      const orig = SPEC.edges.find(s => s.a === e.a && s.b === e.b);
      out.push({ a: e.a, b: e.b, tier: orig ? orig.tier : null, sp: sp && { s: sp.s, o: sp.o }, tp: tp && { s: tp.s, o: tp.o }, wps: w });
    }
    if (out.length) edges = out;
  }
}
// estado de trabajo en el navegador y, si hay un diseño predeterminado abierto, autoguardado en él (06-layouts.js)
function save() { try { localStorage.setItem(KEY, snap()); } catch (e) {} autosave(); }
try { const s = localStorage.getItem(KEY); if (s) applyLayout(JSON.parse(s)); } catch (e) {}
const undoStack = [];
const bUndo = document.getElementById('bUndo');
function pushUndo(before) { undoStack.push(before); if (undoStack.length > 60) undoStack.shift(); bUndo.disabled = false; }
