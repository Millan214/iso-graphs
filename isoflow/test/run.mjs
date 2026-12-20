// Pruebas rápidas sin dependencias: node test/run.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSpecFile, validateSpec } from '../lib/spec.mjs';
import { place, rearrange } from '../lib/autolayout.mjs';
import { analyze } from '../lib/check.mjs';
import { buildHtml } from '../lib/build.mjs';
import { prepareNode, freshEdges } from '../lib/model.mjs';
import { routeAll } from '../lib/router.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('✓ ' + name); } catch (e) { failed++; console.log('✗ ' + name + '\n    ' + e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'falso'); };

test('medallion: todas las rutas, sin tramos compartidos, pocos cruces y entradas rectas', () => {
  const r = readSpecFile(join(ROOT, 'examples/medallion.isoflow.json'));
  eq(r.errors, [], 'errores');
  const c = analyze(r.spec);
  eq([c.summary.routed, c.summary.shared, c.summary.unrouted, c.summary.tight], [44, 0, 0, 0]);
  ok(c.summary.bridges <= 3, 'demasiados cruces: ' + c.summary.bridges);   // el enrutador anterior dejaba 7
  ok(c.ok, 'check no pasa');
});

test('colocación automática: sin nodos demasiado juntos ni tramos compartidos', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json'));
  for (const d of ['z-', 'z+', 'x+', 'x-']) {
    const s = structuredClone(r.spec); place(s, d);
    const c = analyze(s);
    ok(c.ok, d + ': ' + c.issues.map(i => i.code).join(','));
    eq([c.summary.bridges, c.summary.tight], [0, 0], d + ': cruces y giros pegados');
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
  ok(html.includes('const Router = (() =>') && /return \{[^}]*\bportAt, ports, stubEnd, canPlace, routeAll \}/.test(html), 'router no inyectado');
  ok(html.includes('<html lang="es">') && html.includes('Diseños guardados'), 'idioma');
});

test('build en inglés con Three.js incrustado', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json')); place(r.spec);
  const html = buildHtml(r.spec, { inlineThree: true });
  ok(html.includes('Saved layouts') && html.includes('Three.js Authors') && !html.includes('cdnjs'), 'inglés / three incrustado');
});

test('las flechas salen y llegan por el centro del lado cuando pueden', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'process', x: 0, z: 0, size: 2 }, { id: 'b', kind: 'database', x: 12, z: 1, size: 2 }
  ], edges: [['a', 'b']] });
  const [r] = analyze(spec).routes;
  eq([r.fromSide, r.toSide, r.bends], ['x+', 'x-', 0], 'desalineados una celda: recta, sin escalón');
  const far = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'process', x: 0, z: 0, size: 2 }, { id: 'b', kind: 'database', x: 14, z: 7, size: 2 }
  ], edges: [['a', 'b']] }).spec;
  const [f] = analyze(far).routes;
  eq([f.fromOffset, f.toOffset, f.tight], [0, 0, 0], 'desalineados: por el centro de los dos lados');
});

test('zona de entrada: una flecha no gira en la celda pegada al nodo', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'process', x: 0, z: 0 }, { id: 'b', kind: 'process', x: 9, z: 6 }, { id: 'c', kind: 'database', x: -8, z: 7 }
  ], edges: [['a', 'b'], ['a', 'c'], ['c', 'b']] });
  const nodes = spec.nodes.map(n => prepareNode({ ...n })), r = routeAll(nodes, freshEdges(spec.edges));
  for (const x of r.routes) {
    const p = x.pts, n = p.length, straight = (a, b, c) => (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);
    ok(straight(p[0], p[1], p[2]) && straight(p[n - 3], p[n - 2], p[n - 1]), `${x.a.id} → ${x.b.id} gira pegada al nodo: ${JSON.stringify(p)}`);
  }
  eq(r.nTight, 0);
});

test('cruces: una flecha rodea a otra si el rodeo es razonable, y la cruza si no', () => {
  const mk = (bx, dz) => validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'process', x: 0, z: 0 }, { id: 'b', kind: 'process', x: bx, z: 0 },
    { id: 'c', kind: 'source', x: bx / 2, z: -dz }, { id: 'd', kind: 'database', x: bx / 2, z: dz }
  ], edges: [['a', 'b'], ['c', 'd']] }).spec;
  eq(analyze(mk(8, 6)).summary.bridges, 0, 'rodeo corto');
  eq(analyze(mk(40, 14)).summary.bridges, 1, 'rodeo larguísimo');
});

test('mazos: flechas paralelas en carriles contiguos, sin cruzarse', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 's', kind: 'process', x: 0, z: 0, size: [1, 2] },
    { id: 't1', kind: 'database', x: 14, z: -12 }, { id: 't2', kind: 'database', x: 20, z: -12 }, { id: 't3', kind: 'database', x: 26, z: -12 }
  ], edges: [['s', 't1'], ['s', 't2'], ['s', 't3']] });
  const c = analyze(spec);
  eq([c.summary.bridges, c.summary.tight, c.summary.shared], [0, 0, 0]);
  ok(c.routes.every(r => r.bends <= 2), 'giros de más: ' + c.routes.map(r => r.bends));
});

test('ordenar: quita cruces sin mover los nodos bloqueados y deja un diagrama válido', () => {
  const r = readSpecFile(join(ROOT, 'examples/medallion.isoflow.json')), s = structuredClone(r.spec);
  const locked = ['pg', 'q']; for (const n of s.nodes) if (locked.includes(n.id)) n.lock = true;
  const at = id => { const n = s.nodes.find(n => n.id === id); return [n.x, n.z]; }, was = locked.map(at);
  const before = analyze(s).summary.bridges, res = rearrange(s);
  eq(locked.map(at), was, 'un nodo bloqueado se movió');
  ok(!res.moved.some(id => locked.includes(id)), 'moved incluye un bloqueado');
  const c = analyze(s);
  ok(c.ok, 'el resultado no pasa check: ' + c.issues.map(i => i.code).join(','));
  ok(res.improved && c.summary.bridges < before, `cruces ${before} → ${c.summary.bridges}`);
  eq([c.summary.unrouted, c.summary.shared, c.summary.tight], [0, 0, 0]);
  eq(c.summary.bridges, res.after.bridges, 'lo anunciado coincide con check');
});

test('ordenar: si no hay nada que mejorar, no mueve nada', () => {
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'a', kind: 'source', x: 0, z: 9 }, { id: 'b', kind: 'process', x: 0, z: 0 }, { id: 'c', kind: 'database', x: 0, z: -9 }
  ], edges: [['a', 'b'], ['b', 'c']] });
  const res = rearrange(spec);
  eq([res.improved, res.moved], [false, []]);
});

test('ordenar desde cero: respeta los bloqueados y no deja cruces en el ejemplo', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json')), s = structuredClone(r.spec);
  place(s); const first = s.nodes[0]; first.lock = true; const was = [first.x, first.z];
  rearrange(s, { scratch: true });
  eq([first.x, first.z], was, 'el bloqueado se movió');
  const c = analyze(s); ok(c.ok, c.issues.map(i => i.code).join(',')); eq(c.summary.bridges, 0);
});

test('lock: se valida, se conserva en el spec y llega al visor', () => {
  const bad = validateSpec({ meta: { title: 't' }, nodes: [{ id: 'a', kind: 'source', x: 0, z: 0, lock: 'sí' }], edges: [] });
  ok(bad.errors.some(e => /lock/.test(JSON.stringify(e))), 'lock no booleano debería ser un error');
  const good = validateSpec({ meta: { title: 't' }, nodes: [{ id: 'a', kind: 'source', x: 0, z: 0, lock: true }, { id: 'b', kind: 'process', x: 0, z: -9 }], edges: [['a', 'b']] });
  eq(good.errors, []); eq([good.spec.nodes[0].lock, good.spec.nodes[1].lock], [true, undefined]);
  const html = buildHtml(good.spec);
  ok(/const Arrange = /.test(html) && html.includes('id="bTidy"') && html.includes('arrangeSteps'), 'el visor no lleva el motor de ordenar');
});

test('plantas: parent se valida (existe, es un proceso, sin ciclos) y flechas y zonas no cruzan de planta', () => {
  const { errors } = validateSpec({ meta: { title: 't' }, nodes: [
    { id: 'p', kind: 'process' }, { id: 'd', kind: 'database' }, { id: 'a', kind: 'process', parent: 'p' },
    { id: 'b', kind: 'process', parent: 'd' }, { id: 'c', kind: 'process', parent: 'nope' },
    { id: 'x', kind: 'process', parent: 'y' }, { id: 'y', kind: 'process', parent: 'x' }
  ], edges: [['p', 'a'], ['p', 'd']], zones: [{ members: ['a', 'd'] }] });
  const msg = errors.map(e => e.path + ' ' + e.msg).join('\n');
  for (const want of ['nodes[3].parent', 'nodes[4].parent', 'ciclo de plantas', 'edges[0] una flecha une nodos de una misma planta', 'zones[0].members']) ok(msg.includes(want), 'falta: ' + want + '\n' + msg);
  ok(!/edges\[1\]/.test(msg), 'p → d está en el suelo y es válida');
});

test('plantas: cada una se coloca, enruta y comprueba por separado; las interiores quedan centradas', () => {
  const r = readSpecFile(join(ROOT, 'examples/orders-pipeline.isoflow.json')); eq(r.errors, []);
  place(r.spec);
  const c = analyze(r.spec);
  ok(c.ok, c.issues.map(i => i.code + ' ' + i.msg).join('\n'));
  eq([c.summary.floors, c.summary.routed, c.summary.shared, c.summary.unrouted], [4, 20, 0, 0]);
  eq(c.routes.filter(x => x.floor === 'cl_join').map(x => x.from + '>' + x.to).sort(), ['j_hold>j_emit', 'j_match>j_emit', 'j_match>j_hold']);
  for (const f of ['ingest', 'clean', 'cl_join']) {   // centrada: el centro de su extensión está a menos de una celda del proceso
    const ns = r.spec.nodes.filter(n => n.parent === f).map(n => prepareNode({ ...n }));
    const cx = (Math.min(...ns.map(n => n.x - n.hx)) + Math.max(...ns.map(n => n.x + n.hx))) / 2, cz = (Math.min(...ns.map(n => n.z - n.hz)) + Math.max(...ns.map(n => n.z + n.hz))) / 2;
    ok(Math.abs(cx) <= 1 && Math.abs(cz) <= 1, `${f} no está centrada: ${cx}, ${cz}`);
  }
  // un nodo interior en las mismas coordenadas que uno del suelo no choca con él
  const { spec } = validateSpec({ meta: { title: 't' }, nodes: [{ id: 'p', kind: 'process', x: 0, z: 0 }, { id: 'q', kind: 'process', x: 0, z: -9 }, { id: 'a', kind: 'process', parent: 'p', x: 0, z: -9 }], edges: [['p', 'q']] });
  eq(analyze(spec).issues.filter(i => i.code === 'too-close'), [], 'choque entre plantas');
  const res = rearrange(r.spec); ok(analyze(r.spec).ok, 'arrange deja un diagrama válido'); ok(typeof res.before.bridges === 'number', 'before suma las plantas');
});

console.log(failed ? `\n${failed} prueba(s) fallida(s)` : '\ntodo correcto');
process.exit(failed ? 1 : 0);
