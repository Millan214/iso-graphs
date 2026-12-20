/* ---------- selección y resaltado ---------- */
let hov = null, sel = null; // {t:'node',id} | {t:'edge',e}
// «Ordenar» (07-tidy.js): estado anterior a una propuesta que se está viendo, y búsqueda en curso
let tidyBefore = null, tidyRun = null;
// menú contextual: link = flecha nueva que se está tendiendo desde un nodo · note = aviso breve en la barra inferior
let link = null, note = '', noteTimer = 0;
const editEl = document.getElementById('edit'), editTxt = document.getElementById('editTxt'), bAutoEl = document.getElementById('bAuto'), bInfoEl = document.getElementById('bInfo');
function focus() {
  if (sel && (sel.t === 'edge' ? !edges.includes(sel.e) : !byId[sel.id])) sel = null;
  if (hov && (hov.t === 'edge' ? !edges.includes(hov.e) : !byId[hov.id])) hov = null;
  const f = sel || hov;
  for (const r of routes) {
    const on = !f || (f.t === 'node' ? (r.a.id === f.id || r.b.id === f.id) : r.e === f.e);
    r.mat.uniforms.color.value.copy(on ? r.col : r.dim); r.mat.uniforms.amp.value = on ? 1 : .15;
  }
  const lit = !f ? null : f.t === 'node' ? nb[f.id] : new Set([f.e.a, f.e.b]);
  for (const L of labels) L.el.classList.toggle('off', !!lit && !lit.has(L.id));
  const sn = sel && sel.t === 'node' ? byId[sel.id] : null;
  showHandles(f && f.t === 'edge' ? f.e : null, sn);
  if (link || note) { editTxt.textContent = link ? TXT.linkHint : note; bAutoEl.hidden = true; bInfoEl.hidden = true; editEl.hidden = false; }
  else if (sel && sel.t === 'edge') { editTxt.textContent = nameOf(byId[sel.e.a]) + ' → ' + nameOf(byId[sel.e.b]); bAutoEl.hidden = false; bInfoEl.hidden = true; editEl.hidden = false; }
  else if (sn) { editTxt.textContent = nameOf(sn) + ' · ' + TXT.nodeHint; bAutoEl.hidden = true; bInfoEl.hidden = !infoEl.hidden && infoId === sn.id; editEl.hidden = false; }
  else editEl.hidden = true;
  dirty = true;
}
// las mallas recién movidas o creadas aún no tienen su matriz al día si no se ha dibujado un fotograma
// solo se eligen nodos de la planta activa
function pickNode(cx, cy) {
  applyCam(); scene.updateMatrixWorld(); setNdc(cx, cy); ray.setFromCamera(ndc, cam);
  const h = ray.intersectObjects(onFloor().map(n => n.pickMesh).filter(Boolean), false)[0]; return h ? h.object.parent.userData.id : null;
}
function segDist(px, pz, a, b) { const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1; let t = ((px - a[0]) * vx + (pz - a[1]) * vz) / L2; t = Math.max(0, Math.min(1, t)); return [Math.hypot(px - a[0] - vx * t, pz - a[1] - vz * t), t]; }
// qué hay bajo el puntero: asa de punto de paso, extremo de flecha, nodo, cuerpo de una ruta o nada
function hitTest(cx, cy, touch) {
  const g = groundAt(cx, cy), u = ppu(), k = touch ? 1.7 : 1;
  const thrE = Math.min(.55, 13 * k / u);
  let best = null, bd = Infinity;
  if (sel && sel.t === 'node') for (const c of sizeCorners(byId[sel.id])) {   // asas de tamaño del nodo seleccionado
    const d = Math.hypot(c.x - g.x, c.z - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'size', n: byId[sel.id], sx: c.sx, sz: c.sz }; }
  }
  if (best) return best;
  const here = floorOf(activeFloor).routes;   // solo las flechas de la planta activa
  for (const r of here) {
    const e = r.e;
    e.wps.forEach((w, j) => { const d = Math.hypot(w[0] - g.x, w[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'wp', e, idx: j }; } });
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    let d = Math.hypot(a[0] - g.x, a[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'end', e, which: 'a' }; }
    d = Math.hypot(b[0] - g.x, b[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'end', e, which: 'b' }; }
  }
  if (best) return best;
  const nid = pickNode(cx, cy); if (nid) return { t: 'node', id: nid };
  const thrR = 9 * k / u; bd = thrR;
  for (const r of here) for (let s = 0; s < r.poly.length - 1; s++) { const [d] = segDist(g.x, g.z, r.poly[s], r.poly[s + 1]); if (d < bd) { bd = d; best = { t: 'route', e: r.e, r }; } }
  return best || { t: 'none' };
}

/* ---------- edición ---------- */
const insideNode = (x, z) => onFloor().some(n => Math.abs(x - n.x) <= n.hx && Math.abs(z - n.z) <= n.hz);
const canPlace = (n, x, z) => Router.canPlace(n, x, z, onFloor(n.f));
function along(poly, x, z) { // distancia sobre la ruta del punto más cercano
  let best = Infinity, acc = 0, res = 0;
  for (let s = 0; s < poly.length - 1; s++) { const a = poly[s], b = poly[s + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); const [d, t] = segDist(x, z, a, b); if (d < best) { best = d; res = acc + t * L; } acc += L; }
  return res;
}
// cambia el medio tamaño de un nodo si cabe sin acercarse demasiado a otro; recoloca los anclajes que queden fuera
function resizeNode(n, hx, hz) {
  if (n.kind === 'database') hz = hx;
  if (!Model.okSize(n, hx, hz)) return false;
  if (hx === n.hx && hz === n.hz) return true;
  const ohx = n.hx, ohz = n.hz; Model.sizeNode(n, hx, hz);
  if (!canPlace(n, n.x, n.z)) { Model.sizeNode(n, ohx, ohz); return false; }
  for (const e of edges) for (const [end, key] of [['a', 'sp'], ['b', 'tp']]) {
    const p = e[key]; if (e[end] !== n.id || !p) continue;
    const lim = (p.s & 1) ? n.hx : n.hz; p.o = Math.max(-lim, Math.min(lim, p.o));
  }
  for (const e of edgesOn(n.f)) e.wps = e.wps.filter(w => !(Math.abs(w[0] - n.x) <= n.hx && Math.abs(w[1] - n.z) <= n.hz));
  rebuild(); return true;
}
// medio tamaño cuyo borde visible queda más cerca de la distancia d al centro
function halfFor(n, d) {
  let best = n.hx, bd = Infinity;
  for (let h = 1; h <= Model.MAX_HALF; h++) { const v = Math.abs(Model.visualHalf(n.kind, h) - d); if (v < bd) { bd = v; best = h; } }
  return best;
}
function editMove(cx, cy) {
  const g = groundAt(cx, cy); quickRoute = true;
  if (drag.t === 'size') {               // arrastrar una esquina cambia el tamaño, con el centro fijo
    const n = drag.n, ex = (g.x - n.x) * drag.sx - SIZE_OUT, ez = (g.z - n.z) * drag.sz - SIZE_OUT;
    const hx = n.kind === 'database' ? halfFor(n, (ex + ez) / 2) : halfFor(n, ex), hz = n.kind === 'database' ? hx : halfFor(n, ez);
    if (hx !== n.hx || hz !== n.hz) {
      // si no cabe con los dos ejes, prueba con uno solo
      if (!resizeNode(n, hx, hz) && n.kind !== 'database' && !resizeNode(n, hx, n.hz)) resizeNode(n, n.hx, hz);
    }
    const short = (hx !== n.hx || hz !== n.hz) && Model.okSize(n, hx, hz);   // no llegó al tamaño pedido: ¿quién estorba?
    showMargins(n, short ? blockersAt(n, n.x, n.z, hx, hz) : []);
  } else if (drag.t === 'node') {
    const n = drag.n, x = Math.round(g.x + drag.off[0]), z = Math.round(g.z + drag.off[1]);
    if (x === n.x && z === n.z) showMargins(n);
    else if (canPlace(n, x, z)) { n.x = x; n.z = z; rebuild(); showMargins(n); }
    else showMargins(n, blockersAt(n, x, z));
  } else if (drag.t === 'body') {          // arrastrar una línea crea un punto de paso
    const p = [Math.round(g.x), Math.round(g.z)]; if (insideNode(p[0], p[1])) return;
    const e = drag.e, r = drag.r, s = along(r.poly, g.x, g.z);
    const idx = e.wps.filter(w => along(r.poly, w[0], w[1]) < s).length;
    e.wps.splice(idx, 0, p); drag = { ...drag, t: 'wp', idx }; sel = { t: 'edge', e }; rebuild();
  } else if (drag.t === 'wp') {
    const p = [Math.round(g.x), Math.round(g.z)], w = drag.e.wps[drag.idx];
    if ((p[0] !== w[0] || p[1] !== w[1]) && !insideNode(p[0], p[1])) { drag.e.wps[drag.idx] = p; rebuild(); }
  } else if (drag.t === 'end') {           // arrastrar un extremo lo ancla en otro punto del borde, o en otro nodo
    const e = drag.e; let best = null, bd = 1.8;
    for (const n of onFloor()) { const d = Math.hypot(Math.max(0, Math.abs(g.x - n.x) - n.vx), Math.max(0, Math.abs(g.z - n.z) - n.vz)); if (d < bd) { bd = d; best = n; } }
    if (!best || best.id === (drag.which === 'a' ? e.b : e.a)) return;
    let bp = null, pd = Infinity;
    for (const p of Router.ports(best)) { const s = Router.stubEnd(best, p), d = Math.hypot(s[0] - g.x, s[1] - g.z); if (d < pd) { pd = d; bp = p; } }
    const key = drag.which === 'a' ? 'sp' : 'tp', cur = e[key];
    if (e[drag.which] === best.id && cur && cur.s === bp.d && cur.o === bp.o) return;
    e[drag.which] = best.id; e[key] = { s: bp.d, o: bp.o }; rebuild();
  }
}
function commit(before) {
  if (before === snap()) return;
  // seguir editando sobre una propuesta de «Ordenar» la da por aceptada (queda como un paso de deshacer aparte)
  if (tidyBefore) { const b = tidyBefore; tidyBefore = null; tidyClose(); if (b !== before) pushUndo(b); }
  pushUndo(before); save();
}
function undo() {
  if (tidyRun) return;
  if (tidyBefore) { tidyDiscard(); return; }
  flushKb();
  const s = undoStack.pop(); if (!s) return;
  bUndo.disabled = !undoStack.length;
  try { applyLayout(JSON.parse(s)); } catch (e) {}
  sel = null; hov = null; drag = null; rebuild(); save();
}
bUndo.onclick = undo;
document.getElementById('bOrig').onclick = () => {
  const before = snap();
  for (const n of NODES.filter(n => n.added)) removeNode(n);   // el diseño original no tiene objetos añadidos
  for (const n of SPEC_NODES) restoreSpec(n);                    // y tiene todos los de la especificación
  for (const n of NODES) { n.x = n.x0; n.z = n.z0; n.lock = n.lock0; Model.sizeNode(n, n.hx0, n.hz0); }
  edges = Model.freshEdges(SPEC.edges);
  sel = null; hov = null; rebuild(); commit(before);
};
bInfoEl.onclick = () => { if (sel && sel.t === 'node') openInfo(sel.id); };
bAutoEl.onclick = () => {
  if (!sel || sel.t !== 'edge') return; const before = snap(), e = sel.e;
  e.sp = null; e.tp = null; e.wps = []; rebuild(); commit(before);
};
/* borrar: un nodo se lleva sus flechas. Es un paso de deshacer; los de la especificación se apuntan en el diseño (del). */
function deleteNode(n) {
  if (!n || byId[n.id] !== n) return;
  const before = snap(); removeNode(n);
  sel = null; hov = null; rebuild(); commit(before);   // rebuild cierra el panel de detalles si era de este nodo
  flash(TXT.removed.replace('{name}', nameOf(n)));
}
function deleteEdge(e) {
  if (!edges.includes(e)) return;
  const before = snap(); edges = edges.filter(x => x !== e);
  sel = null; hov = null; rebuild(); commit(before);
  flash(TXT.removed.replace('{name}', nameOf(byId[e.a]) + ' → ' + nameOf(byId[e.b])));
}
function deleteSelected() { if (!sel) return; if (sel.t === 'node') deleteNode(byId[sel.id]); else deleteEdge(sel.e); }
document.getElementById('infoDel').onclick = () => deleteNode(byId[infoId]);

/* ---------- puntero: arrastrar, pellizcar, rueda ---------- */
const ptrs = new Map(); let drag = null, pinch = null, moved = 0, downAt = null;
const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
const CURSOR = { node: 'grab', end: 'move', wp: 'move', route: 'pointer', none: 'grab', size: 'nwse-resize' };
// fin de un arrastre: vuelve a enrutar con el repaso completo (durante el arrastre se usa la pasada rápida)
function settle() { if (quickRoute) { quickRoute = false; rebuild(); } }
stage.addEventListener('pointerdown', e => {
  if (e.button === 2 || link) return;   // botón derecho: menú contextual · tendiendo una flecha: lo lleva 05-edit (al final)
  stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); anim = null;
  if (ptrs.size === 1) {
    moved = 0; downAt = { x: e.clientX, y: e.clientY };
    const h = hitTest(e.clientX, e.clientY, e.pointerType !== 'mouse'), before = snap();
    if (h.t === 'node') { const n = byId[h.id], g = groundAt(e.clientX, e.clientY); drag = { t: 'node', n, off: [n.x - g.x, n.z - g.z], before, hit: h }; }
    else if (h.t === 'end') drag = { t: 'end', e: h.e, which: h.which, before, hit: h };
    else if (h.t === 'wp') drag = { t: 'wp', e: h.e, idx: h.idx, before, hit: h };
    else if (h.t === 'size') drag = { t: 'size', n: h.n, sx: h.sx, sz: h.sz, before, hit: h };
    else if (h.t === 'route') drag = { t: 'body', e: h.e, r: h.r, before, hit: h };
    else drag = { t: 'pan', g: groundAt(e.clientX, e.clientY), hit: h };
    stage.style.cursor = drag.t === 'pan' || drag.t === 'node' ? 'grabbing' : 'move';
  } else if (ptrs.size === 2) {
    settle(); showMargins(null); if (drag && drag.before) commit(drag.before);
    drag = null; const m = mid(); pinch = { d: m.d || 1, z: st.zoom, g: groundAt(m.x, m.y) }; moved = 99;
  }
});
stage.addEventListener('pointermove', e => {
  if (link) return;   // tendiendo una flecha: el resaltado lo lleva su propio manejador
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size === 2) { const m = mid(); st.zoom = clampZ(pinch.z * m.d / pinch.d); const g = groundAt(m.x, m.y); st.tx += pinch.g.x - g.x; st.tz += pinch.g.z - g.z; dirty = true; }
  else if (drag) {
    moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
    if (drag.t === 'pan') { const g = groundAt(e.clientX, e.clientY); st.tx -= g.x - drag.g.x; st.tz -= g.z - drag.g.z; dirty = true; }
    else if (moved >= 4) editMove(e.clientX, e.clientY);
  } else if (e.pointerType === 'mouse') {
    const h = hitTest(e.clientX, e.clientY, false); stage.style.cursor = CURSOR[h.t];
    const nh = h.t === 'node' ? { t: 'node', id: h.id } : h.t === 'size' ? { t: 'node', id: h.n.id } : h.t === 'none' ? null : { t: 'edge', e: h.e };
    const same = (!nh && !hov) || (nh && hov && nh.t === hov.t && nh.id === hov.id && nh.e === hov.e);
    if (!same) { hov = nh; focus(); }
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    settle(); showMargins(null);
    if (drag) {
      if (moved < 4) { // clic: seleccionar
        const h = drag.hit;
        if (h.t === 'node') sel = sel && sel.t === 'node' && sel.id === h.id ? null : { t: 'node', id: h.id };
        else if (h.t === 'none') sel = null;
        else if (h.t === 'size') { /* clic en un asa de tamaño: el nodo sigue seleccionado */ }
        else sel = sel && sel.t === 'edge' && sel.e === h.e && h.t === 'route' ? null : { t: 'edge', e: h.e };
        if (!infoEl.hidden && sel && sel.t === 'node' && sel.id !== infoId) { infoId = sel.id; infoMsg.textContent = ''; renderInfo(); }   // el panel abierto sigue al nodo seleccionado
        focus();
      } else if (drag.before) commit(drag.before);
    }
    drag = null; pinch = null; stage.style.cursor = 'grab';
  } else if (ptrs.size === 1) { pinch = null; const [p] = [...ptrs.values()]; downAt = { x: p.x, y: p.y }; drag = { t: 'pan', g: groundAt(p.x, p.y), hit: { t: 'none' } }; }
}
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag && hov) { hov = null; focus(); } });
stage.addEventListener('dblclick', e => { // doble clic: detalles de un nodo, quitar un punto de paso o soltar un anclaje
  if (link) return;
  const h = hitTest(e.clientX, e.clientY, false), before = snap();
  if (h.t === 'node' || h.t === 'size') { const id = h.t === 'node' ? h.id : h.n.id; sel = { t: 'node', id }; focus(); openInfo(id); return; }
  if (h.t === 'wp') h.e.wps.splice(h.idx, 1);
  else if (h.t === 'end') h.e[h.which === 'a' ? 'sp' : 'tp'] = null;
  else return;
  sel = { t: 'edge', e: h.e }; rebuild(); commit(before);
});
stage.addEventListener('wheel', e => { e.preventDefault(); anim = null; zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0015))); }, { passive: false });

/* ---------- teclado ---------- */
stage.addEventListener('keydown', e => {
  if (sel && sel.t === 'node' && e.key.startsWith('Arrow')) return; // las flechas mueven el nodo seleccionado
  const b = renderer.domElement.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, step = 60;
  const pan = (dx, dy) => { const g0 = groundAt(cx, cy), g1 = groundAt(cx + dx, cy + dy); st.tx += g1.x - g0.x; st.tz += g1.z - g0.z; dirty = true; };
  if (e.key === '+' || e.key === '=') zoomAt(cx, cy, 1.2); else if (e.key === '-') zoomAt(cx, cy, 1 / 1.2);
  else if (e.key === 'ArrowLeft') pan(-step, 0); else if (e.key === 'ArrowRight') pan(step, 0);
  else if (e.key === 'ArrowUp') pan(0, -step); else if (e.key === 'ArrowDown') pan(0, step); else return;
  e.preventDefault();
});
// mover el nodo seleccionado una celda por pulsación; una tanda de pulsaciones se deshace de una vez
let kbBefore = null, kbTimer = 0;
function flushKb() { clearTimeout(kbTimer); showMargins(null); if (kbBefore) { commit(kbBefore); kbBefore = null; } }
function keyStep(key) {
  // eje de la cuadrícula cuya proyección en pantalla se parece más a la flecha (giro de 15° para desempatar en isométrico)
  const ang = ({ ArrowRight: 0, ArrowUp: 90, ArrowLeft: 180, ArrowDown: 270 }[key] - 15) * Math.PI / 180, kx = Math.cos(ang), ky = Math.sin(ang);
  applyCam(); const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  const o = new T.Vector3(st.tx, 0, st.tz).project(cam); let best = null, bd = -Infinity;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const p = new T.Vector3(st.tx + dx, 0, st.tz + dz).project(cam), sx = (p.x - o.x) * w, sy = (p.y - o.y) * h, L = Math.hypot(sx, sy) || 1;
    const d = (sx * kx + sy * ky) / L; if (d > bd) { bd = d; best = [dx, dz]; }
  }
  return best;
}
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
window.addEventListener('keydown', e => {
  if (typing(e)) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Escape' && !ctxEl.hidden) closeCtx(true);
  else if (e.key === 'Escape' && link) endLink();
  else if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && e.target === stage) { e.preventDefault(); ctxFromKeyboard(); }
  else if (e.key === 'Escape' && !menuEl.hidden) closeMenu(true);
  else if (e.key === 'Escape' && tidyRun) tidyCancel();
  else if (e.key === 'Escape' && tidyBefore) tidyDiscard();
  else if (e.key === 'Escape' && !tidyEl.hidden) tidyClose();
  else if (e.key === 'Escape' && !layEl.hidden) closeLay();
  else if (e.key === 'Escape' && !infoEl.hidden) closeInfo();
  else if (e.key === 'Escape' && sel) { sel = null; focus(); }
  else if (e.key === 'Escape' && openChain.length && !typing(e)) closeFloor();
  else if (e.key === 'Enter' && e.target === stage && sel && sel.t === 'node') { e.preventDefault(); openInfo(sel.id); }
  // E sube a la planta de un proceso y Q baja una (04b-floors.js); con un menú o una flecha a medias, no
  else if (!e.ctrlKey && !e.metaKey && !e.altKey && !link && ctxEl.hidden && /^[qe]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'e') floorUp(); else floorDown(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !link && (e.target === stage || e.target === document.body)) { e.preventDefault(); flushKb(); deleteSelected(); }
  else if (sel && sel.t === 'node' && e.key.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const n = byId[sel.id], [dx, dz] = keyStep(e.key), k = e.shiftKey ? MAJOR : 1;
    let block = blockersAt(n, n.x + dx, n.z + dz);   // si no se puede mover ni una celda, estos son los que estorban
    for (let s = k; s >= 1; s--) {
      const x = n.x + dx * s, z = n.z + dz * s;
      if (canPlace(n, x, z)) { if (!kbBefore) kbBefore = snap(); n.x = x; n.z = z; rebuild(); block = []; break; }
    }
    // los márgenes se ven mientras dura la tanda de pulsaciones (también si no se ha podido mover)
    showMargins(n, block); clearTimeout(kbTimer); kbTimer = setTimeout(flushKb, 700);
  }
});

/* ---------- menú contextual: añadir objetos y conexiones ----------
   Clic derecho (o pulsación larga, o la tecla de menú) en el fondo: añadir una fuente, un proceso o una base de datos en ese
   punto (o en el sitio libre más cercano). Sobre un objeto: «Nueva conexión» tiende una flecha desde él que sigue al puntero;
   se suelta (o se hace clic) sobre otro objeto para crearla. Los objetos añadidos se guardan en el diseño (01-boot.js). */
const ctxEl = document.getElementById('ctx');
const ICONS = {
  source: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 10h8M8 14h5"/>',
  process: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  link: '<circle cx="6" cy="12" r="2.5"/><path d="M8.5 12H19M15 8l4 4-4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  expand: '<path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'
};
function flash(t) { note = t; focus(); clearTimeout(noteTimer); noteTimer = setTimeout(() => { note = ''; focus(); }, 2600); }
function closeCtx(refocus) { if (ctxEl.hidden) return; ctxEl.hidden = true; if (refocus) stage.focus(); }
function ctxItem(icon, text, act) {
  const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
  b.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[icon] + '</svg>';
  b.append(document.createTextNode(text)); act(b); ctxEl.append(b); return b;
}
// at: {node}, {edge} o {g: punto del suelo} · cx, cy: dónde se abre, en pantalla
function openCtx(cx, cy, at) {
  closeMenu(); ctxEl.textContent = ''; ctxEl.setAttribute('aria-label', TXT.ctxLabel);
  const head = document.createElement('div'); head.className = 'ch'; ctxEl.append(head);
  if (at.node) {
    head.textContent = nameOf(at.node);
    if (at.node.kind === 'process') ctxItem('expand', TXT.expand, b => { b.onclick = () => { closeCtx(); openFloor(at.node.id); stage.focus(); }; });
    // se empieza a tender al pulsar: así se puede arrastrar desde la opción hasta el destino sin soltar
    ctxItem('link', TXT.ctxLink, b => {
      b.addEventListener('pointerdown', e => { if (e.button) return; if (b.hasPointerCapture && b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); startLink(at.node, e); });
      b.addEventListener('click', e => { if (!link) startLink(at.node, null); closeCtx(); });
    });
    ctxItem('trash', TXT.ctxDelete, b => { b.classList.add('danger'); b.onclick = () => { closeCtx(true); deleteNode(at.node); }; });
  } else if (at.edge) {
    head.textContent = nameOf(byId[at.edge.a]) + ' → ' + nameOf(byId[at.edge.b]);
    ctxItem('trash', TXT.ctxDeleteEdge, b => { b.classList.add('danger'); b.onclick = () => { closeCtx(true); deleteEdge(at.edge); }; });
  } else {
    head.textContent = TXT.ctxAdd;
    for (const k of ADD_KINDS) ctxItem(k, TXT['kind_' + k], b => { b.onclick = () => { closeCtx(true); addObject(k, at.g); }; });
    if (openChain.length) {   // dentro de un proceso: volver a la planta de abajo
      const below = openChain.length > 1 ? nameOf(byId[openChain[openChain.length - 2]]) : TXT.ground;
      const sep = document.createElement('div'); sep.className = 'ch'; sep.textContent = TXT.level + ' ' + openChain.length; ctxEl.append(sep);
      ctxItem('down', TXT.backTo.replace('{name}', below), b => { b.onclick = () => { closeCtx(true); closeFloor(); }; });
    }
  }
  ctxEl.hidden = false;
  const w = ctxEl.offsetWidth, h = ctxEl.offsetHeight;
  ctxEl.style.left = Math.max(8, Math.min(cx, innerWidth - w - 8)) + 'px'; ctxEl.style.top = Math.max(8, Math.min(cy, innerHeight - h - 8)) + 'px';
  const first = ctxEl.querySelector('button'); if (first) first.focus({ preventScroll: true });
}
stage.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (link) { endLink(); return; }
  if (drag) { settle(); if (drag.before) commit(drag.before); drag = null; pinch = null; ptrs.clear(); }   // pulsación larga en pantallas táctiles
  showMargins(null);
  const id = pickNode(e.clientX, e.clientY), h = id ? null : hitTest(e.clientX, e.clientY, !!e.pointerType && e.pointerType !== 'mouse');
  openCtx(e.clientX, e.clientY, id ? { node: byId[id] } : h.t === 'size' ? { node: h.n } : h.e ? { edge: h.e } : { g: groundAt(e.clientX, e.clientY) });
});
function ctxFromKeyboard() {
  const n = sel && sel.t === 'node' ? byId[sel.id] : null, b = renderer.domElement.getBoundingClientRect();
  const r = sel && sel.t === 'edge' ? routes.find(r => r.e === sel.e) : null;
  if (n) { const p = window.isoflow.project(n.x, n.z, n.ht); openCtx(p.x, p.y, { node: n }); }
  else if (r) { const m = r.pts[r.pts.length >> 1], p = window.isoflow.project(m[0], m[1]); openCtx(p.x, p.y, { edge: r.e }); }
  else { const cx = b.left + b.width / 2, cy = b.top + b.height / 2; openCtx(cx, cy, { g: groundAt(cx, cy) }); }
}
ctxEl.addEventListener('keydown', e => {
  const bs = [...ctxEl.querySelectorAll('button')], k = bs.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(k + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); }
  else if (e.key === 'Tab') closeCtx();
});
document.addEventListener('pointerdown', e => { if (!ctxEl.hidden && !e.target.closest('#ctx')) closeCtx(); }, true);
stage.addEventListener('wheel', () => closeCtx(), { passive: true });

// añade un objeto en el punto g del suelo o, si no cabe, en el sitio libre más cercano
function addObject(kind, g) {
  const probe = { hx: 1, hz: 1 }, x0 = Math.round(g.x), z0 = Math.round(g.z);
  let spot = null;
  for (let r = 0; r <= 40 && !spot; r++) {
    let bd = Infinity;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz, d = Math.hypot(dx, dz);
      if (d < bd && Router.canPlace(probe, x, z, onFloor())) { bd = d; spot = [x, z]; }
    }
  }
  if (!spot) { flash(TXT.noSpace); return; }
  let k = 1; while (byId['obj' + k]) k++;
  const base = TXT['kind_' + kind]; let j = 1; while (NODES.some(n => n.label === base + ' ' + j)) j++;
  const before = snap();
  const n = makeAdded({ id: 'obj' + k, kind, label: base + ' ' + j, tier: 'neutral', icon: kind === 'source' ? 'DATA' : undefined, p: activeFloor || undefined }, spot[0], spot[1]);
  sel = { t: 'node', id: n.id }; hov = null; rebuild(); commit(before);
}

/* flecha nueva: un trazo discontinuo desde el borde del nodo hasta el puntero (o hasta el borde del destino) */
const linkGroup = new T.Group();   // va en la planta activa (rebuild)
const linkMat = new T.MeshBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: .65, depthTest: false, side: T.DoubleSide });
function edgeOf(n, ux, uz) {   // punto del borde visible de n en la dirección (ux, uz), un poco hacia fuera
  const t = n.kind === 'database' ? n.r : Math.min(ux ? n.vx / Math.abs(ux) : Infinity, uz ? n.vz / Math.abs(uz) : Infinity);
  return [n.x + ux * (t + .15), n.z + uz * (t + .15)];
}
function drawLink() {
  clearGroup(linkGroup); dirty = true;
  if (!link || (!link.g && !link.to)) return;
  const a = link.from, ex = link.to ? link.to.x : link.g.x, ez = link.to ? link.to.z : link.g.z;
  const L = Math.hypot(ex - a.x, ez - a.z); if (L < .01) return;
  const ux = (ex - a.x) / L, uz = (ez - a.z) / L, s = edgeOf(a, ux, uz), e = link.to ? edgeOf(link.to, -ux, -uz) : [ex, ez];
  if ((e[0] - s[0]) * ux + (e[1] - s[1]) * uz < .7) return;   // el puntero aún está sobre el propio nodo
  const P = [], Y = .06, AL = .62, AW = .32, bx = e[0] - ux * AL, bz = e[1] - uz * AL;
  dashLine(P, s[0], s[1], bx, bz, .14, Y, .5, .25);
  P.push(e[0], Y, e[1], bx - uz * AW, Y, bz + ux * AW, bx + uz * AW, Y, bz - ux * AW);   // punta de flecha
  linkMat.opacity = link.to ? 1 : .65;
  const m = quadsMesh(P, linkMat); m.renderOrder = 98; linkGroup.add(m);
}
function startLink(n, e) {
  closeMenu(); showMargins(null); link = { from: n, to: null, g: e ? groundAt(e.clientX, e.clientY) : null };
  sel = null; hov = null; stage.style.cursor = 'crosshair'; focus(); drawLink();
}
function endLink() {
  if (!link) return; link = null; closeCtx(); clearGroup(linkGroup); hov = null; stage.style.cursor = 'grab'; focus(); dirty = true;
}
addEventListener('pointermove', e => {
  if (!link) return;
  const id = pickNode(e.clientX, e.clientY), to = id && id !== link.from.id ? byId[id] : null;
  link.g = groundAt(e.clientX, e.clientY);
  if (to !== link.to) { link.to = to; hov = to ? { t: 'node', id: to.id } : null; focus(); }
  drawLink();
});
// soltar (o hacer clic) sobre el diagrama termina la flecha: sobre otro objeto la crea, en cualquier otro sitio la descarta
addEventListener('pointerup', e => {
  if (!link || e.button === 2 || !(e.target === stage || stage.contains(e.target))) return;
  const id = pickNode(e.clientX, e.clientY), to = id && byId[id];
  if (!to || to === link.from) { endLink(); return; }
  const a = link.from.id, b = to.id;
  if (edges.some(x => x.a === a && x.b === b)) { endLink(); sel = { t: 'edge', e: edges.find(x => x.a === a && x.b === b) }; flash(TXT.linkExists); return; }
  const before = snap(), ed = { a, b, tier: null, sp: null, tp: null, wps: [] };
  edges.push(ed); endLink(); sel = { t: 'edge', e: ed }; rebuild(); commit(before);
});
