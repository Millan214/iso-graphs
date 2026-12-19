/* ---------- diseños guardados: en la cuenta del usuario (artifact de Claude con db+user) o en este navegador ---------- */
const layEl = document.getElementById('lay'), bLay = document.getElementById('bLay'), layList = document.getElementById('layList'),
  layName = document.getElementById('layName'), layMsg = document.getElementById('layMsg'), layWhere = document.getElementById('layWhere'),
  laySave = document.getElementById('laySave'), layDl = document.getElementById('layDl');
const LKEY = SPEC.meta.storageKey + '-saved-v1';
let store = { kind: 'local' }, saved = [], downloads = null;
const okRec = s => s && typeof s.name === 'string' && s.name && s.layout && typeof s.layout === 'object';
const byDate = (a, b) => (b.savedAt || 0) - (a.savedAt || 0);
function msg(t) { layMsg.textContent = t; }
function fmtTime(ms) { try { return new Date(ms).toLocaleTimeString(SPEC.meta.lang, { timeStyle: 'short' }); } catch (e) { return ''; } }
function fmtDate(ms) { try { return new Date(ms).toLocaleString(SPEC.meta.lang, { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } }
function readLocal() { try { const a = JSON.parse(localStorage.getItem(LKEY) || '[]'); return Array.isArray(a) ? a.filter(okRec) : []; } catch (e) { return []; } }
function writeLocal() { try { localStorage.setItem(LKEY, JSON.stringify(saved)); return true; } catch (e) { msg(TXT.localFail); return false; } }
function renderSaved() {
  layList.textContent = '';
  if (!saved.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = TXT.empty; layList.appendChild(li); return; }
  for (const s of saved) {
    const li = document.createElement('li'), nm = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
    nm.className = 'nm'; b.textContent = s.name; sp.textContent = fmtDate(s.savedAt); nm.append(b, sp);
    if (s.def) { const tg = document.createElement('span'); tg.className = 'tag'; tg.textContent = ' · ★ ' + TXT.defaultTag; sp.append(tg); }
    const ld = document.createElement('button'); ld.type = 'button'; ld.textContent = TXT.load; ld.onclick = () => loadRec(s);
    const df = document.createElement('button'); df.type = 'button'; df.className = 'star'; df.textContent = s.def ? '★' : '☆';
    df.setAttribute('aria-pressed', String(!!s.def)); df.title = s.def ? TXT.isDefault : TXT.setDefault; df.setAttribute('aria-label', df.title + ': ' + s.name);
    df.onclick = () => toggleDefault(s);
    const del = document.createElement('button'); del.type = 'button'; del.textContent = TXT.del;
    del.onclick = () => {
      if (del.dataset.armed) { removeRec(s); return; }
      del.dataset.armed = '1'; del.textContent = TXT.sure; setTimeout(() => { delete del.dataset.armed; del.textContent = TXT.del; }, 3000);
    };
    li.append(nm, df, ld, del); layList.appendChild(li);
  }
}
function loadRec(s, quiet) {
  flushKb(); const before = snap();
  setActive(null);                    // mientras se carga, nada se autoguarda en el diseño que estaba abierto
  applyLayout(s.layout); sel = null; hov = null; rebuild(); commit(before);
  setActive(s.id ? s.name : null);    // el diseño abierto (un archivo importado no es ninguno guardado)
  layName.value = s.name; if (!quiet) msg(TXT.loaded + s.name);
}
async function removeRec(s) {
  if (store.kind === 'db') { try { await store.col.doc(s.id).delete(); msg(TXT.deleted + s.name); } catch (e) { msg(TXT.delFail + ' (' + (e && e.code || 'error') + ').'); } }
  else { saved = saved.filter(x => x !== s); writeLocal(); renderSaved(); msg(TXT.deleted + s.name); }
  renderAuto();
}
async function saveAs(name) {
  name = name.trim().slice(0, 60); if (!name) { msg(TXT.nameNeeded); layName.focus(); return; }
  flushKb();
  const ex = saved.find(s => s.name.toLowerCase() === name.toLowerCase()), rec = { name, savedAt: Date.now(), layout: layout() };
  if (ex && ex.def) rec.def = true;     // sobrescribir el predeterminado no le quita la marca
  if (store.kind === 'db') {
    laySave.disabled = true;
    try { await (ex ? store.col.doc(ex.id) : store.col.doc()).set(rec); msg((ex ? TXT.updated : TXT.saved) + name); }
    catch (e) { msg(e && e.code === 'quota_exceeded' ? TXT.quota : TXT.saveFail + ' (' + (e && e.code || 'error') + ').'); }
    laySave.disabled = false;
  } else {
    if (ex) Object.assign(ex, rec); else saved.push({ id: 'l' + Date.now(), ...rec });
    saved.sort(byDate); if (writeLocal()) msg((ex ? TXT.updated : TXT.saved) + name); renderSaved();
  }
  setActive(name);
}
/* ---------- diseño predeterminado: se abre al cargar la página y cada cambio se guarda en él ----------
   Un registro con def: true es el predeterminado (como mucho uno). El autoguardado solo actúa mientras ese diseño es el
   abierto (activeName): si se carga otro, se pausa, para no sobrescribir el predeterminado con un diseño distinto. */
const AKEY = SPEC.meta.storageKey + '-active-v1', autoTag = document.getElementById('autoTag');
let activeName = null; try { activeName = localStorage.getItem(AKEY); } catch (e) {}
let autoState = '', autoTimer = 0, autoPending = false;
const lc = s => String(s || '').toLowerCase();
const defRec = () => saved.find(s => s.def);
const autoOn = () => { const d = defRec(); return !!d && lc(d.name) === lc(activeName); };
const recOut = s => { const r = { name: s.name, savedAt: s.savedAt, layout: s.layout }; if (s.def) r.def = true; return r; };   // lo que se escribe (sin id)
function setActive(name) {
  activeName = name || null; autoState = '';
  try { if (activeName) localStorage.setItem(AKEY, activeName); else localStorage.removeItem(AKEY); } catch (e) {}
  renderAuto();
}
function renderAuto() {
  const d = defRec(); if (!d) { autoTag.hidden = true; return; }
  const on = autoOn(); autoTag.hidden = false; autoTag.classList.toggle('paused', !on);
  autoTag.textContent = on ? TXT.autoOn.replace('{name}', d.name) + (autoState ? ' · ' + autoState : '') : TXT.autoPaused.replace('{name}', d.name);
}
// llamado por save() tras cada cambio: agrupa los cambios seguidos en una escritura
function autosave() {
  if (!autoOn()) return;
  clearTimeout(autoTimer); autoPending = true; autoState = TXT.autoSaving; renderAuto();
  autoTimer = setTimeout(writeDefault, 600);
}
async function writeDefault() {
  clearTimeout(autoTimer); autoPending = false;
  const d = defRec(); if (!d || !autoOn()) return;
  const rec = { name: d.name, savedAt: Date.now(), layout: layout(), def: true };
  if (store.kind === 'db') {
    try { await store.col.doc(d.id).set(rec); Object.assign(d, rec); autoState = TXT.autoSaved.replace('{time}', fmtTime(rec.savedAt)); }
    catch (e) { autoState = TXT.autoFail + (e && e.code ? ' (' + e.code + ')' : ''); }
  } else {
    Object.assign(d, rec); saved.sort(byDate);
    autoState = writeLocal() ? TXT.autoSaved.replace('{time}', fmtTime(rec.savedAt)) : TXT.autoFail;
    if (!layEl.hidden) renderSaved();
  }
  renderAuto();
}
// al cerrar la página, escribe lo que quede pendiente (en el navegador es inmediato)
addEventListener('pagehide', () => { if (autoPending) writeDefault(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && autoPending) writeDefault(); });
async function toggleDefault(s) {
  const was = !!s.def, prev = defRec();
  if (!was && lc(activeName) !== lc(s.name)) loadRec(s, true);   // marcarlo lo abre: desde ahora se guarda en él
  const changed = was ? [s] : [prev, s].filter(Boolean);
  if (was) delete s.def; else { if (prev) delete prev.def; s.def = true; }
  if (store.kind === 'db') {
    try { for (const x of changed) await store.col.doc(x.id).set(recOut(x)); }
    catch (e) { msg(TXT.saveFail + ' (' + (e && e.code || 'error') + ').'); return; }
  } else if (!writeLocal()) return;
  msg(was ? TXT.defaultOff : TXT.defaultSet.replace('{name}', s.name));
  autoState = ''; renderSaved(); renderAuto();
}
// al abrir la página: si hay predeterminado, se carga, salvo que la persona tuviera abierto otro diseño o ya esté editando
const bootSnap = snap(); let booted = false;
function bootDefault(late) {
  const d = defRec(); if (!d || booted) { renderAuto(); return; }
  booted = true;
  let hadWork = false; try { hadWork = !!localStorage.getItem(KEY); } catch (e) {}
  if (undoStack.length || snap() !== bootSnap || (hadWork && activeName && lc(activeName) !== lc(d.name))) { renderAuto(); return; }
  const cur = snap(); applyLayout(d.layout); setActive(d.name);
  if (snap() !== cur) {
    pushUndo(cur);                      // lo que hubiera antes se recupera con Deshacer
    try { localStorage.setItem(KEY, snap()); } catch (e) {}
    if (late) { rebuild(); tweenTo(fit(), 450); }   // al arrancar, 07-loop.js ya hace rebuild() y encuadra
  }
  layName.value = d.name; renderAuto();
}
document.getElementById('layForm').addEventListener('submit', e => { e.preventDefault(); saveAs(layName.value); });
const exportText = () => JSON.stringify({ format: 'isoflow-layout', version: 1, diagram: SPEC.meta.id, name: layName.value.trim() || TXT.defaultName, layout: layout() }, null, 2);
document.getElementById('layCopy').onclick = () => {
  if (!navigator.clipboard) { msg(TXT.noClip); return; }
  navigator.clipboard.writeText(exportText()).then(() => msg(TXT.copied), () => msg(TXT.copyFail));
};
layDl.onclick = () => {
  if (!downloads) return;
  const nm = (layName.value.trim() || SPEC.meta.id).replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '').trim().replace(/\s+/g, '-') || SPEC.meta.id;
  downloads.save({ filename: nm + '.json', data: exportText() }).then(() => msg(TXT.fileSaved), e => {
    const c = e && e.code;
    if (c === 'declined') msg(TXT.dlCancel); else if (c === 'rate_limited') msg(TXT.dlRate);
    else { msg(TXT.dlUnavail); if (c === 'unavailable' || c === 'host_unavailable') layDl.hidden = true; }
  });
};
document.getElementById('layFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
  f.text().then(t => {
    const j = JSON.parse(t), L = j && j.layout ? j.layout : j;   // admite {layout} o el diseño a secas
    if (!L || !L.n) { msg(TXT.badFile); return; }
    const nm = typeof j.name === 'string' && j.name ? j.name : typeof j.nombre === 'string' && j.nombre ? j.nombre : f.name.replace(/\.json$/i, '');
    loadRec({ name: nm.slice(0, 60), layout: L });
    msg(TXT.imported.replace('{name}', layName.value));
  }).catch(() => msg(TXT.readFail));
});
function openLay() {
  layEl.style.top = Math.round(document.querySelector('header').getBoundingClientRect().bottom + 8) + 'px';
  layEl.hidden = false; bLay.setAttribute('aria-expanded', 'true'); renderSaved(); layName.focus();
}
function closeLay() { layEl.hidden = true; bLay.setAttribute('aria-expanded', 'false'); bMenu.focus(); }
bLay.onclick = () => layEl.hidden ? openLay() : closeLay();
document.getElementById('layX').onclick = closeLay;
saved = readLocal().sort(byDate); renderSaved(); bootDefault();
// en un artifact de Claude con las capacidades db + user, la cuenta sustituye al navegador como almacén
(async () => {
  const C = window.claude; if (!C || typeof C.use !== 'function') return;
  const [db, user, dl] = await Promise.all([C.use('db'), C.use('user'), C.use('downloads')].map(p => Promise.resolve(p).catch(() => null)));
  if (dl) { downloads = dl; layDl.hidden = false; }
  if (!db || !user) return;
  let uid = null; try { uid = await user.id(); } catch (e) {}
  if (!uid) return;
  const col = db.collection('data/users/' + uid); store = { kind: 'db', col };
  layWhere.textContent = TXT.whereAccount;
  saved = []; renderSaved(); layList.firstChild.textContent = TXT.loading;
  const t = setTimeout(() => { if (!saved.length) layList.firstChild.textContent = TXT.slow; }, 10000);
  col.onSnapshot(s => {
    if (!s.metadata.fromCache) clearTimeout(t);
    saved = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(okRec).sort(byDate); renderSaved(); renderAuto();
    if (!s.metadata.fromCache) bootDefault(true);
  }, e => { clearTimeout(t); store = { kind: 'local' }; saved = readLocal().sort(byDate); renderSaved(); renderAuto(); layWhere.textContent = TXT.whereFallback; });
})();
