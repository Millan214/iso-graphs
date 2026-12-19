#!/usr/bin/env node
// isoflow: diagramas de flujo de datos isométricos y editables, como HTML autónomo con Three.js.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { readSpecFile, needsPlacement } from '../lib/spec.mjs';
import { place, rearrange, DIRECTIONS } from '../lib/autolayout.mjs';
import { analyze } from '../lib/check.mjs';
import { buildHtml, ROOT, VERSION } from '../lib/build.mjs';
import { browserCheck, findBrowser } from '../lib/browser.mjs';

const HELP = `isoflow ${VERSION}

Uso: node bin/isoflow.mjs <orden> [argumentos] [opciones]

Órdenes
  validate <spec.json>                 Valida la especificación.
  place    <spec.json> [--write]       Coloca los nodos sin x/z (--direction z-|z+|x+|x-, por defecto z-) y busca
                                       la disposición con las flechas más limpias. --write guarda las coordenadas.
  arrange  <spec.json> [--write]       Reordena un diagrama ya colocado para que las flechas se crucen menos: mueve
                                       poco cada nodo y no toca los que tienen "lock": true. --scratch recoloca
                                       desde cero todo lo no bloqueado (--direction). --write guarda el resultado.
  check    <spec.json>                 Enruta como el visor y revisa separación, cruces y zonas.
  build    <spec.json> <out.html>      Genera el HTML (--inline-three para que funcione sin red).
  finalize <spec.json> <out.html>      validate + place + check + build + prueba en navegador.
                                       --png <captura.png> guarda una captura; --no-browser la omite.
  shot     <page.html> [captura.png]   Abre un HTML ya generado en Chrome sin interfaz y lo captura.
  demo     <carpeta>                   Genera los ejemplos incluidos.
  doctor                               Comprueba Node, el navegador y los archivos de la skill.

Opciones comunes: --json (salida legible por máquina), --size 1400x900 (captura).
Códigos de salida: 0 correcto, 1 fallo de validación o calidad, 2 uso incorrecto.`;

const argv = process.argv.slice(2);
const flags = {}, pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=');
    if (v !== undefined) flags[k] = v;
    else if (['direction', 'png', 'size'].includes(k)) flags[k] = argv[++i];
    else flags[k] = true;
  } else pos.push(a);
}
const json = !!flags.json;
const out = o => { if (json) console.log(JSON.stringify(o, null, 2)); };
const say = s => { if (!json) console.log(s); };
const usage = m => { console.error(m + '\n\n' + HELP); process.exit(2); };
const size = () => { const m = /^(\d+)x(\d+)$/.exec(flags.size || '1400x900'); if (!m) usage('--size es ANCHOxALTO'); return { width: +m[1], height: +m[2] }; };

function list(items, mark) { for (const i of items) say(`  ${mark} ${i.path ? i.path + ': ' : ''}${i.msg}`); }
function loadValid(file) {
  if (!file) usage('falta la especificación');
  const r = readSpecFile(file);
  if (r.errors.length) {
    out({ ok: false, stage: 'validate', errors: r.errors, warnings: r.warnings });
    say(`✗ ${file}: ${r.errors.length} error(es)`); list(r.errors, '✗'); list(r.warnings, '!');
    process.exit(1);
  }
  return r;
}
function placeIfNeeded(r) {
  if (!needsPlacement(r.spec)) return [];
  const dir = flags.direction || 'z-';
  if (!DIRECTIONS.includes(dir)) usage('--direction debe ser ' + DIRECTIONS.join(', '));
  return place(r.spec, dir);
}
function printCheck(c) {
  const s = c.summary;
  say(`${c.ok ? '✓' : '✗'} rutas ${s.routed}/${s.edges} · puentes ${s.bridges} · giros ${s.bends} · giros pegados a un nodo ${s.tight} · tramos compartidos ${s.shared} · sin ruta ${s.unrouted}${s.floors > 1 ? ' · plantas ' + s.floors : ''} · extensión x ${s.extent.x.join('..')} z ${s.extent.z.join('..')}`);
  for (const i of c.issues) say(`  ${i.level === 'error' ? '✗' : '!'} [${i.code}] ${i.msg}`);
}
// JSON con listas cortas en una sola línea (más fácil de editar a mano)
function pretty(v, ind = '') {
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== 'object' || (flat.length <= 110 && ind.length >= 4)) return flat;
  const nx = ind + '  ';
  if (Array.isArray(v)) return v.length ? '[\n' + v.map(x => nx + pretty(x, nx)).join(',\n') + '\n' + ind + ']' : '[]';
  const ks = Object.keys(v);
  return ks.length ? '{\n' + ks.map(k => nx + JSON.stringify(k) + ': ' + pretty(v[k], nx)).join(',\n') + '\n' + ind + '}' : '{}';
}
function writeHtml(file, html) { mkdirSync(dirname(resolve(file)), { recursive: true }); writeFileSync(file, html); }

const [cmd, a1, a2] = pos;
switch (cmd) {
  case 'validate': {
    const r = loadValid(a1);
    out({ ok: true, warnings: r.warnings, nodes: r.spec.nodes.length, edges: r.spec.edges.length, needsPlacement: needsPlacement(r.spec) });
    say(`✓ ${a1}: ${r.spec.nodes.length} nodos, ${r.spec.edges.length} flechas, ${r.spec.zones.length} zonas${needsPlacement(r.spec) ? ' (hay nodos sin colocar)' : ''}`);
    list(r.warnings, '!');
    break;
  }
  case 'place': {
    const r = loadValid(a1), ids = placeIfNeeded(r);
    const coords = Object.fromEntries(r.spec.nodes.map(n => [n.id, [n.x, n.z]]));
    if (flags.write && ids.length) {
      for (const n of r.raw.nodes) if (ids.includes(n.id)) { const p = r.spec.nodes.find(m => m.id === n.id); n.x = p.x; n.z = p.z; }
      writeFileSync(a1, pretty(r.raw) + '\n');
    }
    out({ ok: true, placed: ids, coords, written: !!(flags.write && ids.length) });
    say(ids.length ? `✓ colocados ${ids.length} nodos${flags.write ? ' y guardados en ' + a1 : ' (usa --write para guardarlos)'}` : '✓ todos los nodos ya tenían coordenadas');
    if (!flags.write) for (const id of ids) say(`  ${id}: x ${coords[id][0]}, z ${coords[id][1]}`);
    break;
  }
  case 'arrange': {
    const r = loadValid(a1); placeIfNeeded(r);
    const res = rearrange(r.spec, { scratch: !!flags.scratch, direction: flags.direction });
    const coords = Object.fromEntries(r.spec.nodes.map(n => [n.id, [n.x, n.z]]));
    const write = !!flags.write && res.improved;
    if (write) {
      for (const n of r.raw.nodes) { const p = coords[n.id]; n.x = p[0]; n.z = p[1]; }
      writeFileSync(a1, pretty(r.raw) + '\n');
    }
    out({ ok: true, ...res, coords, written: write });
    const f = m => `cruces ${m.bridges} · giros ${m.bends} · giros pegados a un nodo ${m.tight} · longitud ${m.length}`;
    say(`  antes:   ${f(res.before)}`);
    if (!res.improved) { say('✓ no hay una disposición más limpia: no se cambia nada'); break; }
    say(`  después: ${f(res.after)}`);
    say(`✓ ${res.moved.length} nodos movidos${write ? ' y guardados en ' + a1 : ' (usa --write para guardarlos)'}`);
    if (!flags.write) for (const id of res.moved) say(`  ${id}: x ${coords[id][0]}, z ${coords[id][1]}`);
    break;
  }
  case 'check': {
    const r = loadValid(a1), placed = placeIfNeeded(r), c = analyze(r.spec);
    out({ ...c, autoPlaced: placed, warnings: r.warnings });
    if (placed.length) say(`  (colocación automática de ${placed.length} nodos)`);
    printCheck(c); list(r.warnings, '!');
    process.exit(c.ok ? 0 : 1);
  }
  case 'build': {
    if (!a2) usage('build necesita <spec.json> <out.html>');
    const r = loadValid(a1); placeIfNeeded(r);
    writeHtml(a2, buildHtml(r.spec, { inlineThree: !!flags['inline-three'] }));
    out({ ok: true, output: resolve(a2) });
    say(`✓ ${resolve(a2)}`);
    break;
  }
  case 'finalize': {
    if (!a2) usage('finalize necesita <spec.json> <out.html>');
    const r = loadValid(a1), placed = placeIfNeeded(r), c = analyze(r.spec);
    const receipt = { ok: false, spec: resolve(a1), output: resolve(a2), autoPlaced: placed, warnings: r.warnings, check: c };
    if (placed.length) say(`  (colocación automática de ${placed.length} nodos: ejecuta place --write para fijarlos y retocarlos)`);
    printCheck(c); list(r.warnings, '!');
    if (!c.ok) { out({ ...receipt, stage: 'check' }); say('✗ no se genera el HTML hasta corregir los errores'); process.exit(1); }
    writeHtml(a2, buildHtml(r.spec, { inlineThree: !!flags['inline-three'] }));
    say(`✓ HTML: ${resolve(a2)}`);
    if (!flags['no-browser']) {
      // la prueba usa una copia con Three.js incrustado para no depender de la red
      const tmp = mkdtempSync(join(tmpdir(), 'isoflow-')), probe = join(tmp, 'probe.html');
      writeFileSync(probe, buildHtml(r.spec, { inlineThree: true }));
      const b = browserCheck(probe, { png: flags.png || null, ...size() });
      rmSync(tmp, { recursive: true, force: true });
      receipt.browser = b;
      if (b.ok === null) say(`! prueba en navegador omitida: ${b.skipped}`);
      else if (b.ok) say(`✓ navegador: visor listo, ${b.routes} rutas, ${b.bridges} puentes${b.png ? ' · captura ' + b.png : ''}`);
      else say(`✗ navegador: ${b.error || 'estado ' + b.state}`);
      if (b.pngError) say(`! sin captura: ${b.pngError}`);
      if (b.ok === false) { out(receipt); process.exit(1); }
    }
    receipt.ok = true; out(receipt);
    break;
  }
  case 'shot': {
    if (!a1 || !existsSync(a1)) usage('shot necesita un HTML existente');
    const png = a2 || a1.replace(/\.html?$/i, '') + '.png';
    const b = browserCheck(a1, { png, ...size() });
    out(b);
    if (b.ok === null) { say('! ' + b.skipped); process.exit(1); }
    say(`${b.ok ? '✓' : '✗'} estado ${b.state}, ${b.routes} rutas, ${b.bridges} puentes${b.png ? ' · ' + b.png : ''}${b.error ? ' · ' + b.error : ''}`);
    process.exit(b.ok ? 0 : 1);
  }
  case 'demo': {
    if (!a1) usage('demo necesita una carpeta');
    const ex = join(ROOT, 'examples'), built = [];
    for (const f of readdirSync(ex).filter(f => f.endsWith('.isoflow.json'))) {
      const r = readSpecFile(join(ex, f)); if (r.errors.length) { console.error('✗ ' + f); continue; }
      placeIfNeeded(r);
      const o = join(a1, basename(f, '.isoflow.json') + '.html'); writeHtml(o, buildHtml(r.spec, { inlineThree: !!flags['inline-three'] })); built.push(resolve(o));
    }
    out({ ok: true, built }); for (const b of built) say('✓ ' + b);
    break;
  }
  case 'doctor': {
    const major = +process.versions.node.split('.')[0];
    const files = ['assets/template.html', 'assets/style.css', 'assets/vendor/three.r128.min.js', 'lib/model.mjs', 'lib/router.mjs', 'schemas/isoflow.schema.json'];
    const missing = files.filter(f => !existsSync(join(ROOT, f)));
    const browser = findBrowser();
    out({ ok: major >= 18 && !missing.length, node: process.versions.node, browser, missing, root: ROOT });
    say(`${major >= 18 ? '✓' : '✗'} Node ${process.versions.node} (hace falta 18 o más)`);
    say(`${browser ? '✓ navegador: ' + browser : '! sin navegador: finalize no podrá probar el HTML (define ISOFLOW_CHROME)'}`);
    say(missing.length ? '✗ faltan: ' + missing.join(', ') : '✓ archivos de la skill completos');
    process.exit(major >= 18 && !missing.length ? 0 : 1);
  }
  case undefined: case 'help': case '-h': console.log(HELP); break;
  default: usage('orden desconocida: ' + cmd);
}
