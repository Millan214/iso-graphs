/* ---------- selección y resaltado ---------- */
let hov = null, sel = null; // {t:'node',id} | {t:'edge',e}
const editEl = document.getElementById('edit'), editTxt = document.getElementById('editTxt'), bAutoEl = document.getElementById('bAuto');
function focus() {
  if (sel && sel.t === 'edge' && !edges.includes(sel.e)) sel = null;
  const f = sel || hov;
  for (const r of routes) {
    const on = !f || (f.t === 'node' ? (r.a.id === f.id || r.b.id === f.id) : r.e === f.e);
    r.mat.uniforms.color.value.copy(on ? r.col : r.dim); r.mat.uniforms.amp.value = on ? 1 : .15;
  }
  const lit = !f ? null : f.t === 'node' ? nb[f.id] : new Set([f.e.a, f.e.b]);
  for (const L of labels) L.el.classList.toggle('off', !!lit && !lit.has(L.id));
  showHandles(f && f.t === 'edge' ? f.e : null);
  if (sel && sel.t === 'edge') { editTxt.textContent = nameOf(byId[sel.e.a]) + ' → ' + nameOf(byId[sel.e.b]); bAutoEl.hidden = false; editEl.hidden = false; }
  else if (sel && sel.t === 'node') { editTxt.textContent = nameOf(byId[sel.id]) + ' · ' + TXT.nodeHint; bAutoEl.hidden = true; editEl.hidden = false; }
  else editEl.hidden = true;
  dirty = true;
}
function pickNode(cx, cy) { applyCam(); setNdc(cx, cy); ray.setFromCamera(ndc, cam); const h = ray.intersectObjects(pick, false)[0]; return h ? h.object.parent.userData.id : null; }
function segDist(px, pz, a, b) { const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1; let t = ((px - a[0]) * vx + (pz - a[1]) * vz) / L2; t = Math.max(0, Math.min(1, t)); return [Math.hypot(px - a[0] - vx * t, pz - a[1] - vz * t), t]; }
// qué hay bajo el puntero: asa de punto de paso, extremo de flecha, nodo, cuerpo de una ruta o nada
function hitTest(cx, cy, touch) {
  const g = groundAt(cx, cy), u = ppu(), k = touch ? 1.7 : 1;
  const thrE = Math.min(.55, 13 * k / u);
  let best = null, bd = Infinity;
  for (const r of routes) {
    const e = r.e;
    e.wps.forEach((w, j) => { const d = Math.hypot(w[0] - g.x, w[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'wp', e, idx: j }; } });
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    let d = Math.hypot(a[0] - g.x, a[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'end', e, which: 'a' }; }
    d = Math.hypot(b[0] - g.x, b[1] - g.z); if (d < thrE && d < bd) { bd = d; best = { t: 'end', e, which: 'b' }; }
  }
  if (best) return best;
  const nid = pickNode(cx, cy); if (nid) return { t: 'node', id: nid };
  const thrR = 9 * k / u; bd = thrR;
  for (const r of routes) for (let s = 0; s < r.poly.length - 1; s++) { const [d] = segDist(g.x, g.z, r.poly[s], r.poly[s + 1]); if (d < bd) { bd = d; best = { t: 'route', e: r.e, r }; } }
  return best || { t: 'none' };
}

/* ---------- edición ---------- */
const insideNode = (x, z) => NODES.some(n => Math.abs(x - n.x) <= n.hx && Math.abs(z - n.z) <= n.hz);
const canPlace = (n, x, z) => Router.canPlace(n, x, z, NODES);
function along(poly, x, z) { // distancia sobre la ruta del punto más cercano
  let best = Infinity, acc = 0, res = 0;
  for (let s = 0; s < poly.length - 1; s++) { const a = poly[s], b = poly[s + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); const [d, t] = segDist(x, z, a, b); if (d < best) { best = d; res = acc + t * L; } acc += L; }
  return res;
}
function editMove(cx, cy) {
  const g = groundAt(cx, cy);
  if (drag.t === 'node') {
    const n = drag.n, x = Math.round(g.x + drag.off[0]), z = Math.round(g.z + drag.off[1]);
    if ((x !== n.x || z !== n.z) && canPlace(n, x, z)) { n.x = x; n.z = z; rebuild(); }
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
    for (const n of NODES) { const d = Math.hypot(Math.max(0, Math.abs(g.x - n.x) - n.vx), Math.max(0, Math.abs(g.z - n.z) - n.vz)); if (d < bd) { bd = d; best = n; } }
    if (!best || best.id === (drag.which === 'a' ? e.b : e.a)) return;
    let bp = null, pd = Infinity;
    for (const p of Router.ports(best)) { const s = Router.stubEnd(best, p), d = Math.hypot(s[0] - g.x, s[1] - g.z); if (d < pd) { pd = d; bp = p; } }
    const key = drag.which === 'a' ? 'sp' : 'tp', cur = e[key];
    if (e[drag.which] === best.id && cur && cur.s === bp.d && cur.o === bp.o) return;
    e[drag.which] = best.id; e[key] = { s: bp.d, o: bp.o }; rebuild();
  }
}
function commit(before) { if (before !== snap()) { pushUndo(before); save(); } }
function undo() {
  flushKb();
  const s = undoStack.pop(); if (!s) return;
  bUndo.disabled = !undoStack.length;
  try { applyLayout(JSON.parse(s)); } catch (e) {}
  sel = null; hov = null; drag = null; rebuild(); save();
}
bUndo.onclick = undo;
document.getElementById('bOrig').onclick = () => {
  const before = snap();
  for (const n of NODES) { n.x = n.x0; n.z = n.z0; }
  edges = Model.freshEdges(SPEC.edges);
  sel = null; hov = null; rebuild(); commit(before);
};
bAutoEl.onclick = () => {
  if (!sel || sel.t !== 'edge') return; const before = snap(), e = sel.e;
  e.sp = null; e.tp = null; e.wps = []; rebuild(); commit(before);
};

/* ---------- puntero: arrastrar, pellizcar, rueda ---------- */
const ptrs = new Map(); let drag = null, pinch = null, moved = 0, downAt = null;
const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
const CURSOR = { node: 'grab', end: 'move', wp: 'move', route: 'pointer', none: 'grab' };
stage.addEventListener('pointerdown', e => {
  stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); anim = null;
  if (ptrs.size === 1) {
    moved = 0; downAt = { x: e.clientX, y: e.clientY };
    const h = hitTest(e.clientX, e.clientY, e.pointerType !== 'mouse'), before = snap();
    if (h.t === 'node') { const n = byId[h.id], g = groundAt(e.clientX, e.clientY); drag = { t: 'node', n, off: [n.x - g.x, n.z - g.z], before, hit: h }; }
    else if (h.t === 'end') drag = { t: 'end', e: h.e, which: h.which, before, hit: h };
    else if (h.t === 'wp') drag = { t: 'wp', e: h.e, idx: h.idx, before, hit: h };
    else if (h.t === 'route') drag = { t: 'body', e: h.e, r: h.r, before, hit: h };
    else drag = { t: 'pan', g: groundAt(e.clientX, e.clientY), hit: h };
    stage.style.cursor = drag.t === 'pan' || drag.t === 'node' ? 'grabbing' : 'move';
  } else if (ptrs.size === 2) {
    if (drag && drag.before) commit(drag.before);
    drag = null; const m = mid(); pinch = { d: m.d || 1, z: st.zoom, g: groundAt(m.x, m.y) }; moved = 99;
  }
});
stage.addEventListener('pointermove', e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size === 2) { const m = mid(); st.zoom = clampZ(pinch.z * m.d / pinch.d); const g = groundAt(m.x, m.y); st.tx += pinch.g.x - g.x; st.tz += pinch.g.z - g.z; dirty = true; }
  else if (drag) {
    moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
    if (drag.t === 'pan') { const g = groundAt(e.clientX, e.clientY); st.tx -= g.x - drag.g.x; st.tz -= g.z - drag.g.z; dirty = true; }
    else if (moved >= 4) editMove(e.clientX, e.clientY);
  } else if (e.pointerType === 'mouse') {
    const h = hitTest(e.clientX, e.clientY, false); stage.style.cursor = CURSOR[h.t];
    const nh = h.t === 'node' ? { t: 'node', id: h.id } : h.t === 'none' ? null : { t: 'edge', e: h.e };
    const same = (!nh && !hov) || (nh && hov && nh.t === hov.t && nh.id === hov.id && nh.e === hov.e);
    if (!same) { hov = nh; focus(); }
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (drag) {
      if (moved < 4) { // clic: seleccionar
        const h = drag.hit;
        if (h.t === 'node') sel = sel && sel.t === 'node' && sel.id === h.id ? null : { t: 'node', id: h.id };
        else if (h.t === 'none') sel = null;
        else sel = sel && sel.t === 'edge' && sel.e === h.e && h.t === 'route' ? null : { t: 'edge', e: h.e };
        focus();
      } else if (drag.before) commit(drag.before);
    }
    drag = null; pinch = null; stage.style.cursor = 'grab';
  } else if (ptrs.size === 1) { pinch = null; const [p] = [...ptrs.values()]; downAt = { x: p.x, y: p.y }; drag = { t: 'pan', g: groundAt(p.x, p.y), hit: { t: 'none' } }; }
}
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag && hov) { hov = null; focus(); } });
stage.addEventListener('dblclick', e => { // doble clic: quitar un punto de paso o soltar un anclaje
  const h = hitTest(e.clientX, e.clientY, false), before = snap();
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
function flushKb() { if (kbBefore) { clearTimeout(kbTimer); commit(kbBefore); kbBefore = null; } }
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
  else if (e.key === 'Escape' && !layEl.hidden) closeLay();
  else if (e.key === 'Escape' && sel) { sel = null; focus(); }
  else if (sel && sel.t === 'node' && e.key.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const n = byId[sel.id], [dx, dz] = keyStep(e.key), k = e.shiftKey ? MAJOR : 1;
    for (let s = k; s >= 1; s--) {
      const x = n.x + dx * s, z = n.z + dz * s;
      if (canPlace(n, x, z)) { if (!kbBefore) kbBefore = snap(); n.x = x; n.z = z; rebuild(); clearTimeout(kbTimer); kbTimer = setTimeout(flushKb, 700); break; }
    }
  }
});
