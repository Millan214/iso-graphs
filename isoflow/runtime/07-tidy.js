/* ---------- ordenar: propone una disposición de los nodos con las flechas más limpias ----------
   El motor es lib/arrange.mjs (inyectado como Arrange), el mismo de `isoflow arrange`: prueba movimientos, enruta cada
   candidata y se queda con la mejor. Aquí corre a trozos para poder mostrar el avance y cancelar; la propuesta se ve
   sobre el diagrama y se aplica (un paso de deshacer) o se descarta. Los nodos bloqueados no se mueven. */
const tidyEl = document.getElementById('tidy'), tidyTxt = document.getElementById('tidyTxt'), busyEl = document.getElementById('busy');
const tidyBtns = { apply: document.getElementById('tidyApply'), discard: document.getElementById('tidyDiscard'), scratch: document.getElementById('tidyScratch'),
  close: document.getElementById('tidyClose'), cancel: document.getElementById('tidyCancel') };
const tidyDeps = Object.assign({}, Router, Model);
// mientras busca, el resto de la página no admite ratón ni teclado (solo Cancelar)
const tidyBlock = [stage, document.querySelector('header'), document.getElementById('lay'), document.getElementById('info'), document.getElementById('edit')];
function setBusy(on) { busyEl.hidden = !on; for (const el of tidyBlock) if (el) el.inert = on; }
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o[k]);
function tidyShow(text, btns) {
  tidyTxt.textContent = text; for (const k in tidyBtns) tidyBtns[k].hidden = !btns.includes(k);
  tidyEl.hidden = false; const first = tidyBtns[btns[0]]; if (first) first.focus();
}
function tidyClose() { tidyEl.hidden = true; setBusy(false); }
function tidyCancel() { if (tidyRun) { tidyRun.cancel = true; tidyRun = null; } tidyClose(); stage.focus(); }
function tidyApply() {
  if (!tidyBefore) return; const b = tidyBefore; tidyBefore = null;
  pushUndo(b); save(); tidyClose(); stage.focus();
}
function tidyDiscard(quiet) {
  if (!tidyBefore) return; const b = tidyBefore; tidyBefore = null;
  try { applyLayout(JSON.parse(b)); } catch (e) {}
  sel = null; hov = null; rebuild();
  if (!quiet) { tweenTo(fit(), 400); tidyClose(); stage.focus(); }
}
// scratch: recoloca por capas todo lo que no esté bloqueado y busca desde ahí (puede cambiar mucho el dibujo)
function tidyStart(scratch) {
  if (tidyRun) return;
  if (tidyBefore) tidyDiscard(true);          // «desde cero» parte de lo que había, no de la propuesta suave
  flushKb(); sel = null; hov = null; focus();
  // ordena la planta activa: sus nodos, sus flechas y sus zonas
  const nodes = onFloor().map(n => Model.prepareNode({ id: n.id, kind: n.kind, hx: n.hx, hz: n.hz, x: n.x, z: n.z, lock: n.lock }));
  const es = edgesOn().map(e => ({ a: e.a, b: e.b, sp: e.sp, tp: e.tp, wps: e.wps.map(w => [w[0], w[1]]) }));
  const zs = liveZones();
  const opts = {};
  if (scratch) {
    const pinned = new Set(nodes.filter(n => n.lock).map(n => n.id));
    for (const e of es) if (e.wps.length) { pinned.add(e.a); pinned.add(e.b); }
    const blank = nodes.map(n => ({ id: n.id, kind: n.kind, hx: n.hx, hz: n.hz, x: pinned.has(n.id) ? n.x : null, z: pinned.has(n.id) ? n.z : null }));
    Arrange.layerPlace(blank, es, zs, 'z-', tidyDeps);
    Object.assign(opts, { start: new Map(blank.map(n => [n.id, [n.x, n.z]])), reach: 1e9, always: true });
  }
  const it = Arrange.arrangeSteps(nodes, es, zs, tidyDeps, opts), run = tidyRun = { cancel: false };
  setBusy(true); tidyShow(TXT.tidyWorking, ['cancel']);
  const tick = () => {
    if (run.cancel) return;
    const t0 = performance.now(); let s;
    try { do { s = it.next(); } while (!s.done && performance.now() - t0 < 30); }
    catch (e) { tidyRun = null; setBusy(false); tidyShow(TXT.tidyNone, ['close']); return; }
    if (!s.done) { tidyTxt.textContent = TXT.tidyWorking + ' ' + fill(TXT.tidyTried, { n: s.value.evals }); setTimeout(tick, 0); return; }
    tidyRun = null; setBusy(false); tidyDone(s.value, scratch);
  };
  setTimeout(tick, 30);
}
function tidyDone(res, scratch) {
  const moved = onFloor().filter(n => { const p = res.positions[n.id]; return p[0] !== n.x || p[1] !== n.z; });
  if (!moved.length || (!res.improved && !scratch)) { tidyShow(TXT.tidyNone, scratch ? ['close'] : ['scratch', 'close']); return; }
  tidyBefore = snap();
  for (const n of onFloor()) { const p = res.positions[n.id]; n.x = p[0]; n.z = p[1]; }
  rebuild(); tweenTo(fit(), 500);
  tidyShow(fill(TXT.tidyResult, { b0: res.before.bridges, b1: res.after.bridges, t0: res.before.bends, t1: res.after.bends, n: moved.length }),
    scratch ? ['apply', 'discard'] : ['apply', 'discard', 'scratch']);
}
document.getElementById('bTidy').onclick = () => tidyStart(false);
tidyBtns.scratch.onclick = () => tidyStart(true);
tidyBtns.apply.onclick = tidyApply;
tidyBtns.discard.onclick = () => tidyDiscard();
tidyBtns.close.onclick = () => { tidyClose(); stage.focus(); };
tidyBtns.cancel.onclick = tidyCancel;
