/* ---------- arranque: datos de la especificación, diseño guardado y deshacer ----------
   En este punto la build ya ha definido SPEC (especificación normalizada), TXT (textos de la interfaz),
   Model y Router (lib/model.mjs y lib/router.mjs). */
const fail = () => { document.getElementById('err').hidden = false; document.body.dataset.isoflow = 'error'; };
if (!window.THREE) { fail(); return; }
const T = THREE;
const COL = { bg: new T.Color(SPEC.bg).getHex() };
for (const k in SPEC.palette) COL[k] = new T.Color(SPEC.palette[k]).getHex();
const MAJOR = 3;                       // una línea marcada cada 3 celdas; Mayús+flecha mueve 3 celdas
/* ---------- plantas ----------
   Cada nodo vive en una planta: la del suelo ('') o la de dentro de un proceso (su id). n.f dice cuál, y x/z son
   coordenadas locales de esa planta (las de dentro de un proceso, relativas a su centro). Las flechas unen nodos de una
   misma planta y las zonas agrupan nodos de una misma planta. NODES y edges tienen todo; cada planta se enruta y se
   dibuja por separado (03-routes.js) y solo se edita la planta activa (activeFloor). */
const NODES = SPEC.nodes.map(n => Object.assign(Model.prepareNode({ ...n }), { f: n.parent || '' }));
const byId = {}; for (const n of NODES) byId[n.id] = n;
// procesos abiertos, del suelo hacia arriba; la planta activa es la del último ('' si no hay ninguno abierto)
const openChain = [];
let activeFloor = '';
const onFloor = (f = activeFloor) => NODES.filter(n => n.f === f);
const edgesOn = (f = activeFloor) => edges.filter(e => byId[e.a] && byId[e.a].f === f);
// la planta de una zona es la de sus nodos
const ZONES = SPEC.zones.map(z => ({ ...z, f: byId[z.members[0]].f }));
// zonas de la planta f que aún tienen algún nodo, con solo esos nodos (live y box los pone buildZones en 02-scene.js)
const liveZones = (f = activeFloor) => ZONES.filter(z => z.f === f && z.box).map(z => ({ label: z.label, members: z.live, pad: z.pad }));
const nameOf = Model.nameOf;
// una arista: origen, destino, anclajes fijados (lado + desplazamiento) y puntos de paso
let edges = Model.freshEdges(SPEC.edges);

const KEY = SPEC.meta.storageKey + '-layout-v1';
/* objetos añadidos en el visor (menú contextual): viven en el diseño, no en la especificación. Cada uno lleva added: true.
   Al quitarlos se apuntan en retired para que rebuild() retire su malla y su etiqueta (al arrancar aún no hay escena). */
const SPEC_IDS = new Set(NODES.map(n => n.id)), ADD_KINDS = ['source', 'process', 'database'];
/* los nodos de la especificación también se pueden borrar en el visor: el diseño apunta sus ids en del y Deshacer (o
   «Diseño original») los devuelve. SPEC_NODES guarda los objetos para recuperarlos tal cual, en su orden original. */
const SPEC_NODES = [...NODES], specOrder = new Map(SPEC_NODES.map((n, i) => [n.id, i]));
let retired = [];
function makeAdded(d, x, z) {
  const n = Model.prepareNode({ id: d.id, kind: d.kind, label: d.label, tier: d.tier || 'neutral', hx: 1, hz: 1, x, z, added: true, f: d.p || '' });
  if (n.kind === 'source') n.icon = d.icon || 'DATA';
  NODES.push(n); byId[n.id] = n; return n;
}
// quita un nodo (añadido o de la especificación), sus flechas y todo lo que haya dentro de él
function removeNode(n) {
  const k = NODES.indexOf(n); if (k < 0) return;
  for (const c of NODES.filter(c => c.f === n.id)) removeNode(c);
  NODES.splice(NODES.indexOf(n), 1); delete byId[n.id]; retired.push(n);
  edges = edges.filter(e => e.a !== n.id && e.b !== n.id);
}
// quita los nodos cuya planta ya no existe (su proceso se borró): un diseño mal formado no deja nodos sueltos
function pruneOrphans() { for (let again = true; again;) { again = false; for (const n of NODES) if (n.f && !byId[n.f]) { removeNode(n); again = true; break; } } }
// devuelve un nodo borrado de la especificación, con su posición, tamaño y candado originales (el diseño los corrige después)
function restoreSpec(n) {
  if (byId[n.id]) return;
  n.x = n.x0; n.z = n.z0; n.lock = n.lock0; Model.sizeNode(n, n.hx0, n.hz0);
  const r = retired.indexOf(n); if (r >= 0) retired.splice(r, 1);   // aún no se había retirado su malla: se queda
  byId[n.id] = n; NODES.push(n);
  // el orden de NODES decide el orden de enrutado: los de la especificación en su sitio, los añadidos detrás
  const ord = m => specOrder.has(m.id) ? specOrder.get(m.id) : 1e9; NODES.sort((a, b) => ord(a) - ord(b));
}
const okAdd = d => d && typeof d.id === 'string' && /^[\w-]{1,40}$/.test(d.id) && !SPEC_IDS.has(d.id) && ADD_KINDS.includes(d.kind)
  && typeof d.label === 'string' && d.label.length <= 60 && (d.tier == null || d.tier in COL) && (d.icon == null || (typeof d.icon === 'string' && d.icon.length <= 6))
  && (d.p == null || typeof d.p === 'string');
// n: id → [x, z, hx, hz, bloqueado] (tamaño y bloqueo son opcionales al leer: los diseños antiguos no los guardaban)
// add: objetos añadidos [{id, kind, label, tier, icon, p}] (su posición va en n; p: el proceso en el que está, si no está
// en el suelo) · del: ids de la especificación borrados en el visor
const layout = () => ({ n: Object.fromEntries(NODES.map(n => [n.id, [n.x, n.z, n.hx, n.hz, n.lock ? 1 : 0]])), e: edges.map(e => ({ a: e.a, b: e.b, sp: e.sp, tp: e.tp, w: e.wps })),
  add: NODES.filter(n => n.added).map(n => { const d = { id: n.id, kind: n.kind, label: n.label, tier: n.tier }; if (n.icon) d.icon = n.icon; if (n.f) d.p = n.f; return d; }),
  del: SPEC_NODES.filter(n => byId[n.id] !== n).map(n => n.id) });
const snap = () => JSON.stringify(layout());
const isInt = Model.isGridInt;
function applyLayout(L) {
  if (!L || typeof L !== 'object') return;
  // los nodos de la especificación son todos menos los que el diseño da por borrados (un diseño sin del no borra ninguno)
  const del = new Set(Array.isArray(L.del) ? L.del : []);
  for (const n of SPEC_NODES) if (del.has(n.id)) removeNode(n); else restoreSpec(n);
  pruneOrphans();
  // los objetos añadidos son los que diga el diseño: sobran los que no estén, y se crean los que falten
  const want = (Array.isArray(L.add) ? L.add : []).filter(okAdd), wantIds = new Set(want.map(d => d.id));
  for (const n of NODES.filter(n => n.added && !wantIds.has(n.id))) removeNode(n);
  for (const d of want) {
    const p = L.n && L.n[d.id]; if (!Array.isArray(p) || !isInt(p[0]) || !isInt(p[1])) continue;
    const n = byId[d.id], par = d.p && byId[d.p];
    if (d.p && (!par || par.kind !== 'process')) { if (n) removeNode(n); continue; }   // su proceso ya no está: él tampoco
    // otro tipo, otro color u otra planta: se rehace
    if (n && (n.kind !== d.kind || n.tier !== (d.tier || 'neutral') || n.f !== (d.p || ''))) removeNode(n);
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
      if (!e || !byId[e.a] || !byId[e.b] || e.a === e.b || byId[e.a].f !== byId[e.b].f) continue;   // una flecha no cambia de planta
      const sp = e.sp ?? null, tp = e.tp ?? null; if (!Model.okPin(byId[e.a], sp) || !Model.okPin(byId[e.b], tp)) continue;
      const w = Array.isArray(e.w) ? e.w.filter(p => Array.isArray(p) && isInt(p[0]) && isInt(p[1])).map(p => [p[0], p[1]]) : [];
      const orig = SPEC.edges.find(s => s.a === e.a && s.b === e.b);
      out.push({ a: e.a, b: e.b, tier: orig ? orig.tier : null, sp: sp && { s: sp.s, o: sp.o }, tp: tp && { s: tp.s, o: tp.o }, wps: w });
    }
    // flechas de la especificación que el diseño no pudo conocer (une nodos que no existían cuando se guardó, p. ej. los
    // de dentro de un proceso añadidos después): se conservan; las borradas a mano unen nodos que el diseño sí conoce
    const known = L.n && typeof L.n === 'object' ? L.n : {};
    for (const s of Model.freshEdges(SPEC.edges)) if (byId[s.a] && byId[s.b] && !(s.a in known && s.b in known) && !out.some(e => e.a === s.a && e.b === s.b)) out.push(s);
    // un diseño sin flechas es válido (se borraron todas); si traía flechas y no sirve ninguna, se quedan las que había
    if (out.length || !L.e.length) edges = out;
  }
}
// estado de trabajo en el navegador y, si hay un diseño predeterminado abierto, autoguardado en él (06-layouts.js)
function save() { try { localStorage.setItem(KEY, snap()); } catch (e) {} autosave(); }
try { const s = localStorage.getItem(KEY); if (s) applyLayout(JSON.parse(s)); } catch (e) {}
const undoStack = [];
const bUndo = document.getElementById('bUndo');
function pushUndo(before) { undoStack.push(before); if (undoStack.length > 60) undoStack.shift(); bUndo.disabled = false; }
