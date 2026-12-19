// Lectura, validación y normalización de la especificación de un diagrama (*.isoflow.json).
import { readFileSync } from 'node:fs';
import { BG, DEFAULT_PALETTE, KINDS, SIDES } from './model.mjs';

const HEX = /^#[0-9a-fA-F]{6}$/;
const ID = /^[A-Za-z][\w-]{0,39}$/;
const isInt = v => Number.isInteger(v) && Math.abs(v) < 500;
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'diagram';

export function readSpecFile(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { return { errors: [{ path: file, msg: 'no se puede leer: ' + e.message }], warnings: [], spec: null }; }
  let raw;
  try { raw = JSON.parse(text.replace(/^﻿/, '')); } catch (e) { return { errors: [{ path: file, msg: 'JSON no válido: ' + e.message }], warnings: [], spec: null }; }
  return { ...validateSpec(raw), raw };
}

// devuelve {errors, warnings, spec}; spec es la forma normalizada (null si hay errores)
export function validateSpec(raw) {
  const errors = [], warnings = [];
  const err = (path, msg) => errors.push({ path, msg });
  const warn = (path, msg) => warnings.push({ path, msg });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { err('$', 'la especificación debe ser un objeto JSON'); return { errors, warnings, spec: null }; }

  // meta
  const m = raw.meta || {};
  if (typeof m.title !== 'string' || !m.title.trim()) err('meta.title', 'falta el título');
  const lang = m.lang || 'es';
  if (!['es', 'en'].includes(lang)) err('meta.lang', 'idioma no soportado: usa "es" o "en"');
  for (const k of ['heading', 'subtitle', 'description', 'id', 'storageKey']) if (m[k] != null && typeof m[k] !== 'string') err('meta.' + k, 'debe ser texto');
  if (typeof m.id === 'string' && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(m.id)) err('meta.id', 'usa minúsculas, números y guiones');
  if (typeof m.storageKey === 'string' && !/^[\w-]{1,40}$/.test(m.storageKey)) err('meta.storageKey', 'usa letras, números, _ y -');
  const str = v => typeof v === 'string' ? v.trim() : '';
  const id = str(m.id) || slug(str(m.title) || 'diagram');
  const meta = {
    id, lang,
    title: str(m.title),
    heading: str(m.heading) || str(m.title),
    subtitle: str(m.subtitle),
    description: str(m.description),
    storageKey: str(m.storageKey) || 'isoflow-' + id
  };
  if (!meta.description) warn('meta.description', 'sin descripción: se usará el subtítulo como resumen de búsqueda');

  // paleta
  const palette = { ...DEFAULT_PALETTE };
  if (raw.palette != null) {
    if (typeof raw.palette !== 'object' || Array.isArray(raw.palette)) err('palette', 'debe ser un objeto nombre → #rrggbb');
    else for (const [k, v] of Object.entries(raw.palette)) {
      if (!ID.test(k)) err('palette.' + k, 'nombre de tono no válido');
      else if (!HEX.test(v)) err('palette.' + k, 'color no válido (usa #rrggbb)');
      else palette[k] = v.toLowerCase();
    }
  }
  if (raw.background != null && !HEX.test(raw.background)) err('background', 'color no válido (usa #rrggbb)');
  const bg = raw.background && HEX.test(raw.background) ? raw.background.toLowerCase() : BG;
  const tierOk = (path, t) => { if (t != null && !(t in palette)) err(path, `tono "${t}" no está en la paleta (${Object.keys(palette).join(', ')})`); };

  // nodos
  const nodes = [], byId = {};
  if (!Array.isArray(raw.nodes) || !raw.nodes.length) err('nodes', 'hace falta al menos un nodo');
  (Array.isArray(raw.nodes) ? raw.nodes : []).forEach((n, i) => {
    const p = `nodes[${i}]`;
    if (!n || typeof n !== 'object') { err(p, 'debe ser un objeto'); return; }
    if (!ID.test(n.id || '')) { err(p + '.id', 'id no válido (letra inicial, luego letras, números, _ o -)'); return; }
    if (byId[n.id]) { err(p + '.id', `id repetido "${n.id}"`); return; }
    const kind = KINDS[n.kind];
    if (!kind) err(p + '.kind', 'kind debe ser "source", "process" o "database"');
    let hx = 1, hz = 1;
    if (n.size != null) {
      if (Number.isInteger(n.size)) hx = hz = n.size;
      else if (Array.isArray(n.size) && n.size.length === 2 && n.size.every(Number.isInteger)) [hx, hz] = n.size;
      else err(p + '.size', 'size es un entero o [x, z] (medio tamaño en celdas)');
      if (hx < 1 || hz < 1 || hx > 4 || hz > 4) err(p + '.size', 'cada medio tamaño va de 1 a 4');
      if (kind === 'database' && hx !== hz) err(p + '.size', 'una base de datos es un cilindro: usa un solo número');
    }
    const hasX = n.x != null, hasZ = n.z != null;
    if (hasX !== hasZ) err(p, 'da x y z juntos, o ninguno para colocarlo automáticamente');
    if (hasX && hasZ && (!isInt(n.x) || !isInt(n.z))) err(p, 'x y z deben ser enteros (celdas de la cuadrícula)');
    for (const k of ['label', 'name', 'icon', 'description', 'parent']) if (n[k] != null && typeof n[k] !== 'string') err(`${p}.${k}`, 'debe ser texto');
    if (typeof n.label === 'string' && n.label.length > 32) warn(p + '.label', 'etiqueta larga: puede tapar otros elementos');
    if (kind === 'source' && typeof n.icon === 'string' && n.icon.length > 5) warn(p + '.icon', 'el icono de una fuente cabe mejor con 2–5 caracteres');
    tierOk(p + '.tier', n.tier);
    if (n.lock != null && typeof n.lock !== 'boolean') err(p + '.lock', 'lock es true o false');
    if (n.lock === true && !hasX) warn(p + '.lock', 'lock sin x/z no fija nada: da las coordenadas del nodo');
    if (typeof n.description === 'string' && n.description.length > 2000) warn(p + '.description', 'descripción muy larga (más de 2000 caracteres): el panel la mostrará entera, pero conviene resumirla en uno o dos párrafos');
    const node = { id: n.id, kind, label: str(n.label), name: str(n.name), tier: n.tier || 'neutral', hx, hz, x: hasX ? n.x : null, z: hasZ ? n.z : null };
    if (str(n.description)) node.description = str(n.description);
    if (n.lock === true) node.lock = true;
    if (kind === 'source') node.icon = (str(n.icon) || 'DATA').slice(0, 6);
    if (str(n.parent)) node.parent = str(n.parent);
    nodes.push(node); byId[n.id] = node;
  });

  // plantas: parent es el proceso que contiene al nodo (sus x/z son relativas al centro de ese proceso)
  const nodeIdx = id => nodes.findIndex(n => n.id === id);
  for (const n of nodes) {
    if (!n.parent) continue;
    const p = `nodes[${nodeIdx(n.id)}].parent`, P = byId[n.parent];
    if (!P) { err(p, `nodo desconocido "${n.parent}"`); continue; }
    if (P === n) { err(p, 'un nodo no puede estar dentro de sí mismo'); continue; }
    if (P.kind !== 'process') err(p, `"${n.parent}" es ${P.kind === 'source' ? 'una fuente' : 'una base de datos'}: solo un proceso puede tener nodos dentro`);
  }
  for (const n of nodes) {   // sin ciclos: subiendo de padre en padre se llega al suelo
    const seen = new Set([n.id]);
    for (let c = byId[n.parent]; c; c = byId[c.parent]) {
      if (seen.has(c.id)) { err(`nodes[${nodeIdx(n.id)}].parent`, `ciclo de plantas: ${[...seen, c.id].join(' → ')}`); break; }
      seen.add(c.id);
    }
  }
  const floorName = id => id ? `dentro de "${id}"` : 'en el suelo';

  // aristas
  const edges = [], seen = new Set();
  if (!Array.isArray(raw.edges)) err('edges', 'debe ser una lista');
  (Array.isArray(raw.edges) ? raw.edges : []).forEach((e, i) => {
    const p = `edges[${i}]`;
    const o = Array.isArray(e) ? { from: e[0], to: e[1] } : e;
    if (!o || typeof o !== 'object') { err(p, 'usa ["origen","destino"] o {"from","to"}'); return; }
    const A = byId[o.from], B = byId[o.to];
    if (!A) err(p + '.from', `nodo desconocido "${o.from}"`);
    if (!B) err(p + '.to', `nodo desconocido "${o.to}"`);
    if (!A || !B) return;
    if (A === B) { err(p, 'una flecha no puede ir de un nodo a sí mismo'); return; }
    if ((A.parent || '') !== (B.parent || '')) { err(p, `una flecha une nodos de una misma planta: "${A.id}" está ${floorName(A.parent)} y "${B.id}" ${floorName(B.parent)}`); return; }
    const key = A.id + '>' + B.id;
    if (seen.has(key)) warn(p, `flecha repetida ${key}`); seen.add(key);
    tierOk(p + '.tier', o.tier);
    const pin = (node, v, path) => {
      if (v == null) return null;
      const s = SIDES[v && v.side], off = v && v.offset != null ? v.offset : 0;
      if (s == null) { err(path + '.side', 'side debe ser "x-", "x+", "z-" o "z+"'); return null; }
      const lim = (s & 1) ? node.hx : node.hz;
      if (!Number.isInteger(off) || Math.abs(off) > lim) { err(path + '.offset', `offset debe ser un entero entre ${-lim} y ${lim}`); return null; }
      return { s, o: off };
    };
    const sp = pin(A, o.fromPort, p + '.fromPort'), tp = pin(B, o.toPort, p + '.toPort');
    const wps = [];
    if (o.via != null) {
      if (!Array.isArray(o.via)) err(p + '.via', 'via es una lista de [x, z]');
      else o.via.forEach((w, j) => { if (Array.isArray(w) && w.length === 2 && w.every(isInt)) wps.push([w[0], w[1]]); else err(`${p}.via[${j}]`, 'cada punto es [x, z] con enteros'); });
    }
    edges.push({ a: A.id, b: B.id, tier: o.tier || null, sp, tp, wps });
  });

  // zonas
  const zones = [];
  if (raw.zones != null && !Array.isArray(raw.zones)) err('zones', 'debe ser una lista');
  (Array.isArray(raw.zones) ? raw.zones : []).forEach((z, i) => {
    const p = `zones[${i}]`;
    if (!z || !Array.isArray(z.members) || !z.members.length) { err(p + '.members', 'una zona necesita al menos un nodo'); return; }
    const bad = z.members.filter(id => !byId[id]);
    if (bad.length) { err(p + '.members', 'nodos desconocidos: ' + bad.join(', ')); return; }
    const fl = new Set(z.members.map(id => byId[id].parent || ''));
    if (fl.size > 1) { err(p + '.members', 'una zona agrupa nodos de una misma planta: ' + z.members.map(id => `"${id}" ${floorName(byId[id].parent)}`).join(', ')); return; }
    tierOk(p + '.tier', z.tier);
    const pad = z.pad == null ? 2 : z.pad;
    if (typeof pad !== 'number' || pad < .5 || pad > 10) err(p + '.pad', 'pad va de 0.5 a 10');
    if (z.label != null && typeof z.label !== 'string') err(p + '.label', 'debe ser texto');
    zones.push({ label: str(z.label), tier: z.tier || 'neutral', members: [...z.members], pad });
  });

  // avisos de contenido
  const linked = new Set(edges.flatMap(e => [e.a, e.b]));
  for (const n of nodes) {
    if (!linked.has(n.id)) warn(`nodes.${n.id}`, 'nodo sin flechas');
    if (!n.label && !zones.some(z => z.label && z.members.includes(n.id))) warn(`nodes.${n.id}`, 'sin etiqueta ni zona con nombre: nadie sabrá qué es');
  }
  for (const e of edges) for (const w of e.wps) {
    const f = byId[e.a].parent || '';
    const n = nodes.find(n => (n.parent || '') === f && n.x != null && Math.abs(w[0] - n.x) <= n.hx && Math.abs(w[1] - n.z) <= n.hz);
    if (n) err(`edges.${e.a}>${e.b}.via`, `el punto [${w}] cae dentro de "${n.id}"`);
  }

  const spec = errors.length ? null : { format: 'isoflow', version: 1, meta, palette, bg, nodes, edges, zones };
  return { errors, warnings, spec };
}

export const needsPlacement = spec => spec.nodes.some(n => n.x == null);
