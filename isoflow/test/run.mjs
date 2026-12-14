// Pruebas rápidas sin dependencias: node test/run.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSpecFile, validateSpec } from '../lib/spec.mjs';
import { place } from '../lib/autolayout.mjs';
import { analyze } from '../lib/check.mjs';
import { buildHtml } from '../lib/build.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('✓ ' + name); } catch (e) { failed++; console.log('✗ ' + name + '\n    ' + e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'falso'); };

test('medallion: mismas rutas que el diagrama original (21 rutas, 8 puentes, sin tramos compartidos)', () => {
  const r = readSpecFile(join(ROOT, 'examples/medallion.isoflow.json'));
  eq(r.errors, [], 'errores');
  const c = analyze(r.spec);
  eq([c.summary.routed, c.summary.bridges, c.summary.shared, c.summary.unrouted], [21, 8, 0, 0]);
  ok(c.ok, 'check no pasa');
});

test('colocación automática: sin nodos demasiado juntos ni tramos compartidos', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json'));
  for (const d of ['z-', 'z+', 'x+', 'x-']) {
    const s = structuredClone(r.spec); place(s, d);
    const c = analyze(s);
    ok(c.ok, d + ': ' + c.issues.map(i => i.code).join(','));
  }
});

test('colocación parcial respeta los nodos fijados y aparta los nuevos', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'source', x: 0, z: 0 }, { id: 'b', kind: 'process' }, { id: 'c', kind: 'database', x: 0, z: -9 }
  ], edges: [['a', 'b'], ['b', 'c']] });
  place(spec);
  eq([spec.nodes[0].x, spec.nodes[0].z, spec.nodes[2].x, spec.nodes[2].z], [0, 0, 0, -9]);
  ok(analyze(spec).issues.every(i => i.code !== 'too-close'), 'nodos demasiado juntos');
});

test('validación: errores con ruta', () => {
  const { errors } = validateSpec({ meta: {}, nodes: [{ id: 'a', kind: 'blob' }, { id: 'a', kind: 'process' }, { id: 'd', kind: 'database', size: [1, 2] }], edges: [['a', 'zz']], zones: [{ members: ['nope'] }] });
  const paths = errors.map(e => e.path);
  for (const p of ['meta.title', 'nodes[0].kind', 'nodes[1].id', 'nodes[2].size', 'edges[0].to', 'zones[0].members']) ok(paths.includes(p), 'falta ' + p + ' en ' + paths.join(', '));
});

test('puertos y puntos de paso se validan contra el tamaño del nodo', () => {
  const { errors } = validateSpec({ meta: { title: 't' }, nodes: [{ id: 'a', kind: 'process', x: 0, z: 0 }, { id: 'b', kind: 'process', x: 10, z: 0 }],
    edges: [{ from: 'a', to: 'b', fromPort: { side: 'x+', offset: 2 }, toPort: { side: 'up' }, via: [[0, 0]] }] });
  const paths = errors.map(e => e.path).join(' ');
  ok(paths.includes('fromPort.offset') && paths.includes('toPort.side') && paths.includes('.via'), paths);
});

test('un nodo demasiado cerca falla el check', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [{ id: 'a', kind: 'process', x: 0, z: 0 }, { id: 'b', kind: 'process', x: 4, z: 0 }], edges: [['a', 'b']] });
  const c = analyze(spec); ok(!c.ok && c.issues[0].code === 'too-close');
});

test('build: HTML completo, sin marcadores ni cierres de script inyectados', () => {
  const r = readSpecFile(join(ROOT, 'examples/medallion.isoflow.json'));
  r.spec.meta.subtitle = '</script><b>x</b>';
  const html = buildHtml(r.spec);
  ok(!/\{\{/.test(html), 'quedan marcadores');
  ok(html.includes('&lt;/script&gt;&lt;b&gt;'), 'subtítulo sin escapar');
  eq((html.match(/<\/script>/g) || []).length, 2, 'cierres de script');
  ok(html.includes('const Router = (() =>') && html.includes('return { MIN_GAP, portAt, ports, stubEnd, canPlace, routeAll }'), 'router no inyectado');
  ok(html.includes('<html lang="es">') && html.includes('Diseños guardados'), 'idioma');
});

test('build en inglés con Three.js incrustado', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json')); place(r.spec);
  const html = buildHtml(r.spec, { inlineThree: true });
  ok(html.includes('Saved layouts') && html.includes('Three.js Authors') && !html.includes('cdnjs'), 'inglés / three incrustado');
});

console.log(failed ? `\n${failed} prueba(s) fallida(s)` : '\ntodo correcto');
process.exit(failed ? 1 : 0);
