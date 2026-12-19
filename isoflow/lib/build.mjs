// Ensambla un HTML autónomo a partir de una especificación normalizada (y colocada).
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRINGS } from './i18n.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
export const THREE_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const read = p => readFileSync(join(ROOT, p), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeJson = v => JSON.stringify(v).replace(/</g, '\\u003c'); // U+2028/2029 ya son válidos en JS (ES2019)

// convierte un módulo ES puro en `const Nombre = (() => { ...; return {exports}; })();` para el navegador
export function inlineModule(rel, name) {
  const src = read(rel);
  if (/^\s*import\s/m.test(src)) throw new Error(`${rel} no puede tener imports: se inyecta en el navegador`);
  const names = [];
  const body = src.replace(/^export\s+(?:async\s+)?(function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm, (m, kw, id) => { names.push(id); return m.replace(/^export\s+/, ''); });
  return `const ${name} = (() => {\n${body}\nreturn { ${names.join(', ')} };\n})();`;
}

export function runtimeSource() {
  const dir = join(ROOT, 'runtime');
  return readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => `/* ===== runtime/${f} ===== */\n` + readFileSync(join(dir, f), 'utf8')).join('\n');
}

// spec: salida de validateSpec con todos los nodos colocados · opts.inlineThree: incrusta Three.js (funciona sin red)
export function buildHtml(spec, opts = {}) {
  if (spec.nodes.some(n => n.x == null)) throw new Error('hay nodos sin colocar: ejecuta `place` antes de `build`');
  const txt = STRINGS[spec.meta.lang] || STRINGS.es;
  const embedded = { meta: spec.meta, palette: spec.palette, bg: spec.bg, nodes: spec.nodes, edges: spec.edges, zones: spec.zones };
  const script = [
    "'use strict';",
    'const SPEC = ' + safeJson(embedded) + ';',
    'const TXT = ' + safeJson(txt) + ';',
    inlineModule('lib/model.mjs', 'Model'),
    inlineModule('lib/router.mjs', 'Router'),
    inlineModule('lib/arrange.mjs', 'Arrange'),
    runtimeSource()
  ].join('\n');
  const three = opts.inlineThree
    ? '<script>\n' + read('assets/vendor/three.r128.min.js') + '\n</script>'
    : `<script src="${THREE_CDN}"></script>`;
  const description = spec.meta.description || [spec.meta.title, spec.meta.subtitle].filter(Boolean).join('. ');
  const style = read('assets/style.css') + `\n:root{--bg:${spec.bg}}`;
  const vars = {
    lang: esc(spec.meta.lang), title: esc(spec.meta.title), heading: esc(spec.meta.heading), subtitle: esc(spec.meta.subtitle),
    description: esc(description), version: esc(VERSION), style, three,
    script: '(function(){\n' + script + '\n})();'
  };
  return read('assets/template.html').replace(/\{\{(t\.)?(\w+)\}\}/g, (m, t, k) => {
    if (t) { if (!(k in txt)) throw new Error('texto de interfaz desconocido: ' + k); return esc(txt[k]); }
    if (!(k in vars)) throw new Error('marcador de plantilla desconocido: ' + k);
    return vars[k];
  });
}
