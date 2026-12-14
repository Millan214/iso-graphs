/* ---------- diseños guardados: en la cuenta del usuario (artifact de Claude con db+user) o en este navegador ---------- */
const layEl = document.getElementById('lay'), bLay = document.getElementById('bLay'), layList = document.getElementById('layList'),
  layName = document.getElementById('layName'), layMsg = document.getElementById('layMsg'), layWhere = document.getElementById('layWhere'),
  laySave = document.getElementById('laySave'), layDl = document.getElementById('layDl');
const LKEY = SPEC.meta.storageKey + '-saved-v1';
let store = { kind: 'local' }, saved = [], downloads = null;
const okRec = s => s && typeof s.name === 'string' && s.name && s.layout && typeof s.layout === 'object';
const byDate = (a, b) => (b.savedAt || 0) - (a.savedAt || 0);
function msg(t) { layMsg.textContent = t; }
function fmtDate(ms) { try { return new Date(ms).toLocaleString(SPEC.meta.lang, { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } }
function readLocal() { try { const a = JSON.parse(localStorage.getItem(LKEY) || '[]'); return Array.isArray(a) ? a.filter(okRec) : []; } catch (e) { return []; } }
function writeLocal() { try { localStorage.setItem(LKEY, JSON.stringify(saved)); return true; } catch (e) { msg(TXT.localFail); return false; } }
function renderSaved() {
  layList.textContent = '';
  if (!saved.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = TXT.empty; layList.appendChild(li); return; }
  for (const s of saved) {
    const li = document.createElement('li'), nm = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
    nm.className = 'nm'; b.textContent = s.name; sp.textContent = fmtDate(s.savedAt); nm.append(b, sp);
    const ld = document.createElement('button'); ld.type = 'button'; ld.textContent = TXT.load; ld.onclick = () => loadRec(s);
    const del = document.createElement('button'); del.type = 'button'; del.textContent = TXT.del;
    del.onclick = () => {
      if (del.dataset.armed) { removeRec(s); return; }
      del.dataset.armed = '1'; del.textContent = TXT.sure; setTimeout(() => { delete del.dataset.armed; del.textContent = TXT.del; }, 3000);
    };
    li.append(nm, ld, del); layList.appendChild(li);
  }
}
function loadRec(s) {
  flushKb(); const before = snap();
  applyLayout(s.layout); sel = null; hov = null; rebuild(); commit(before);
  layName.value = s.name; msg(TXT.loaded + s.name);
}
async function removeRec(s) {
  if (store.kind === 'db') { try { await store.col.doc(s.id).delete(); msg(TXT.deleted + s.name); } catch (e) { msg(TXT.delFail + ' (' + (e && e.code || 'error') + ').'); } }
  else { saved = saved.filter(x => x !== s); writeLocal(); renderSaved(); msg(TXT.deleted + s.name); }
}
async function saveAs(name) {
  name = name.trim().slice(0, 60); if (!name) { msg(TXT.nameNeeded); layName.focus(); return; }
  flushKb();
  const ex = saved.find(s => s.name.toLowerCase() === name.toLowerCase()), rec = { name, savedAt: Date.now(), layout: layout() };
  if (store.kind === 'db') {
    laySave.disabled = true;
    try { await (ex ? store.col.doc(ex.id) : store.col.doc()).set(rec); msg((ex ? TXT.updated : TXT.saved) + name); }
    catch (e) { msg(e && e.code === 'quota_exceeded' ? TXT.quota : TXT.saveFail + ' (' + (e && e.code || 'error') + ').'); }
    laySave.disabled = false;
  } else {
    if (ex) Object.assign(ex, rec); else saved.push({ id: 'l' + Date.now(), ...rec });
    saved.sort(byDate); if (writeLocal()) msg((ex ? TXT.updated : TXT.saved) + name); renderSaved();
  }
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
function closeLay() { layEl.hidden = true; bLay.setAttribute('aria-expanded', 'false'); bLay.focus(); }
bLay.onclick = () => layEl.hidden ? openLay() : closeLay();
document.getElementById('layX').onclick = closeLay;
saved = readLocal().sort(byDate); renderSaved();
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
    saved = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(okRec).sort(byDate); renderSaved();
  }, e => { clearTimeout(t); store = { kind: 'local' }; saved = readLocal().sort(byDate); renderSaved(); layWhere.textContent = TXT.whereFallback; });
})();
