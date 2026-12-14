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
const layout = () => ({ n: Object.fromEntries(NODES.map(n => [n.id, [n.x, n.z]])), e: edges.map(e => ({ a: e.a, b: e.b, sp: e.sp, tp: e.tp, w: e.wps })) });
const snap = () => JSON.stringify(layout());
const isInt = Model.isGridInt;
function applyLayout(L) {
  if (!L || typeof L !== 'object') return;
  if (L.n) for (const id in L.n) { const n = byId[id], p = L.n[id]; if (n && Array.isArray(p) && isInt(p[0]) && isInt(p[1])) { n.x = p[0]; n.z = p[1]; } }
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
function save() { try { localStorage.setItem(KEY, snap()); } catch (e) {} }
try { const s = localStorage.getItem(KEY); if (s) applyLayout(JSON.parse(s)); } catch (e) {}
const undoStack = [];
const bUndo = document.getElementById('bUndo');
function pushUndo(before) { undoStack.push(before); if (undoStack.length > 60) undoStack.shift(); bUndo.disabled = false; }
