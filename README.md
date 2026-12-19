<div align="center">

# iso-graphs

**Diagramas de flujo de datos en 3D isométrico, interactivos y editables, como una sola página HTML.**

Describe tu pipeline en un JSON y obtén un mapa isométrico con flechas que giran a 90°, no se pisan nunca y saltan con un puente cuando se cruzan.

[![Demo en vivo](https://img.shields.io/badge/demo-en%20vivo-ff7f7f?style=for-the-badge)](https://millan214.github.io/iso-graphs/)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-e58be8?style=for-the-badge)](LICENSE)
[![Node ≥ 18](https://img.shields.io/badge/node-%E2%89%A5%2018-d0700f?style=for-the-badge)](https://nodejs.org)
[![Three.js r128](https://img.shields.io/badge/three.js-r128-b59f95?style=for-the-badge)](https://threejs.org)

<a href="https://millan214.github.io/iso-graphs/">
  <img src="docs/img/medallion.png" alt="Diagrama isométrico de una arquitectura medallion: fuentes API y Excel, ingesta, bases de datos bronze, silver y gold y una zona de cuarentena" width="900">
</a>

**[▶ Abre la demo](https://millan214.github.io/iso-graphs/)**: arrastra los nodos, mueve las flechas y guarda tu diseño.<br>
Otro ejemplo, en inglés y colocado automáticamente: **[orders pipeline](https://millan214.github.io/iso-graphs/orders.html)**.

</div>

---

## ✨ Qué hace

| | |
|---|---|
| 🧊 **Isométrico de verdad** | Cámara ortográfica fija, vista superior con un clic, desplazamiento con arrastre y zoom hacia el cursor. |
| 🗄️ **Piezas reconocibles** | Las fuentes son losas con su icono (API, XLSX, CSV…), los procesos cajas grises con un motor y las bases de datos cilindros clásicos del color de su capa. |
| ↪️ **Flechas ordenadas** | Van pegadas al suelo, siguen la cuadrícula y giran con curvas suaves. Entran y salen rectas de cada nodo, por el centro del lado si pueden; las que van hacia el mismo sitio comparten pasillo en carriles contiguos y giran juntas, como un mazo de cables bien peinado. El enrutador rodea antes que cruzar: solo cruza (con un puente) cuando el rodeo sería exagerado, y nunca comparten un tramo. |
| ✨ **Flujo animado** | Unos destellos sutiles recorren cada flecha en el sentido de los datos (oscuros sobre las flechas claras, para que se vean). |
| 🖱️ **Editable** | Mueve nodos con el ratón o el teclado (viendo su margen de colisión), cambia su tamaño desde las esquinas, añade objetos y conexiones con el clic derecho, ancla el extremo de una flecha donde quieras, dóblala con puntos de paso y deshaz con Ctrl+Z. Doble clic en un nodo abre un panel con su descripción y sus conexiones. |
| 🧹 **Ordenar** | Un botón propone otra colocación de los nodos con menos cruces y menos giros, y enseña el antes y el después: la aplicas (un solo paso de deshacer) o la descartas. Por defecto retoca poco; «Probar desde cero» recoloca todo. Los nodos con la posición fijada (candado) no se mueven. |
| 💾 **Diseños guardados** | Guarda distribuciones con nombre y expórtalas o impórtalas en JSON. Marca una como predeterminada (★) y se abrirá al cargar la página y guardará sola cada cambio. Dentro de Claude se guardan en tu cuenta. |
| 🤖 **Skill para Claude** | Pídele a Claude «hazme un diagrama isométrico de este pipeline» y escribe el JSON, lo valida, lo genera y lo revisa con una captura. |
| 📦 **Cero dependencias** | Solo hace falta Node 18. El resultado es un único `.html` que funciona sin servidor (y sin red con `--inline-three`). |

## 🚀 Empezar

### Como skill de Claude Code

```bash
git clone https://github.com/Millan214/iso-graphs.git
cp -r iso-graphs/isoflow ~/.claude/skills/isoflow
```

En Windows (PowerShell):

```powershell
git clone https://github.com/Millan214/iso-graphs.git
Copy-Item -Recurse iso-graphs\isoflow "$env:USERPROFILE\.claude\skills\isoflow"
```

Luego, en cualquier conversación:

> Hazme un diagrama isométrico de mi pipeline: una API de Stripe y un CSV entran por un proceso de ingesta a tablas de staging, se limpian a un warehouse y los registros fallidos van a una cola de errores.

### Desde la línea de comandos

```bash
cd isoflow
node bin/isoflow.mjs finalize examples/medallion.isoflow.json salida/medallion.html --png salida/medallion.png
```

`finalize` hace todo en una orden:
- valida el JSON y coloca los nodos que no tengan posición;
- comprueba las rutas y genera el HTML;
- lo abre en Chrome o Edge sin interfaz para confirmar que se dibuja entero, y guarda una captura.

## 🧩 Un diagrama es un JSON

```json
{
  "meta": { "title": "Orders pipeline", "subtitle": "API + CSV → staging → warehouse", "lang": "en" },
  "palette": { "staging": "#5aa9e6", "warehouse": "#7bd389" },
  "nodes": [
    { "id": "hook",   "label": "Stripe webhook", "kind": "source",   "icon": "API" },
    { "id": "ingest", "label": "ingest",         "kind": "process" },
    { "id": "stg",    "label": "stg_orders",     "kind": "database", "tier": "staging" },
    { "id": "clean",  "label": "clean & join",   "kind": "process" },
    { "id": "fct",    "label": "fct_orders",     "kind": "database", "tier": "warehouse" }
  ],
  "edges": [["hook", "ingest"], ["ingest", "stg"], ["stg", "clean"], ["clean", "fct"]],
  "zones": [
    { "label": "staging",   "tier": "staging",   "members": ["stg"] },
    { "label": "warehouse", "tier": "warehouse", "members": ["fct"] }
  ]
}
```

- **Sin coordenadas**, los nodos se colocan solos por capas siguiendo el flujo.
- **Con `x`/`z`** (celdas enteras de la cuadrícula) los colocas tú.
- Para una flecha concreta puedes fijar el lado del nodo por el que sale o entra (`fromPort`/`toPort`) o hacerla pasar por puntos de paso (`via`).

El formato completo está en [`isoflow/references/spec.md`](isoflow/references/spec.md) y en el [esquema JSON](isoflow/schemas/isoflow.schema.json).

## ⚙️ Cómo funciona

```mermaid
flowchart LR
  A[spec.isoflow.json] --> B[validate]
  B --> C[place<br/>capas + búsqueda]
  C --> D[check<br/>mismo enrutador que el visor]
  D --> E[build<br/>un solo HTML]
  E --> F[Chrome sin interfaz<br/>estado + captura]
```

- **Enrutado.** Es un A* sobre la cuadrícula, con estado (punto, dirección).
  - Cada paso cuesta 1 y se suman penalizaciones por girar, por cruzar otra flecha y por girar pegado a un nodo; ir junto a una flecha paralela descuenta. Varias pasadas rehacen las rutas hasta que el total no baja.
  - Se prohíbe compartir tramos y en los cruces solo se sigue recto: ahí está el puente.
  - El mismo [`router.mjs`](isoflow/lib/router.mjs) se ejecuta en Node (`check`) y dentro de la página, así que lo que aprueba la comprobación es exactamente lo que se ve.
- **Colocación.** [`arrange.mjs`](isoflow/lib/arrange.mjs) prueba intercambios y desplazamientos de nodos y zonas, enruta cada candidata y se queda con la que da las flechas más limpias. Lo usan `place`, `arrange` y el botón **Ordenar** del visor, así que los tres dan el mismo resultado.
- **Visor.** Son ocho módulos (`runtime/01…08`) que la build ensambla con la especificación en un único HTML con Three.js r128.
- **Comprobación.** Avisa de nodos demasiado juntos, flechas sin carril propio, demasiados cruces y zonas que se pisan, cada aviso con un código y su arreglo ([`repair.md`](isoflow/references/repair.md)).

| Orden | Para qué |
|---|---|
| `validate <spec>` | Errores de forma y de referencias, con la ruta JSON de cada uno |
| `place <spec> --write` | Coloca los nodos sin posición, buscando la disposición con menos cruces, y guarda las coordenadas |
| `arrange <spec> --write` | Reordena un diagrama ya colocado para que las flechas se crucen menos (`--scratch` recoloca todo; respeta `"lock": true`) |
| `check <spec>` | Rutas, puentes, tramos compartidos y solapes |
| `build <spec> <out.html>` | Genera la página (`--inline-three` para usarla sin conexión) |
| `finalize <spec> <out.html>` | Todo lo anterior, más la prueba en navegador y la captura (`--png`) |
| `shot <page.html>` | Captura y estado de una página ya generada |
| `demo <carpeta>` · `doctor` | Ejemplos · diagnóstico del entorno |

## 📁 Estructura

```
iso-graphs/
├─ isoflow/              la skill (cópiala a ~/.claude/skills/isoflow)
│  ├─ SKILL.md           instrucciones para Claude
│  ├─ bin/isoflow.mjs    línea de comandos
│  ├─ lib/               validación, colocación, enrutado, comprobación, build
│  ├─ runtime/           el visor 3D, en módulos
│  ├─ assets/            plantilla, estilos y three.js para uso sin red
│  ├─ schemas/ examples/ references/ test/
└─ docs/                 la demo publicada en GitHub Pages
```

Para las pruebas:

```bash
cd isoflow && node test/run.mjs
```

## 📜 Licencia

[MIT](LICENSE) © 2026 [Millan Martinez](https://github.com/Millan214).

Puedes usarlo, copiarlo, modificarlo, distribuirlo e incluso venderlo, gratis y sin pedir permiso. La única condición es mantener el aviso de copyright y la licencia en las copias o en las partes sustanciales que reutilices, es decir, dar crédito al autor.

Three.js (MIT) y la fuente Nunito (OFL) conservan sus licencias: consulta [`THIRD_PARTY_NOTICES.md`](isoflow/THIRD_PARTY_NOTICES.md).

---

<details>
<summary><b>In English</b></summary>

**iso-graphs** turns a small JSON description of a data pipeline into a single, self-contained HTML page: an interactive isometric 3D map built with Three.js.

The diagram has:
- sources, gray process boxes and database cylinders colored by tier, grouped in dashed zones;
- orthogonal arrows with rounded bends that enter and leave every node straight, run bundled in adjacent lanes, go around each other rather than cross (with a bridge when a detour would be too long) and never share a segment;
- animated streaks that show the direction of flow.

Readers can drag, resize and delete nodes, expand a process into a floor of its own to see its sub-steps, double-click one to read its description, anchor and bend arrows, undo, press **Tidy up** to get a proposed rearrangement with fewer crossings (apply or discard it; locked boxes stay put), and save named layouts; a layout marked as default opens with the page and saves every change automatically.

It ships as a [Claude Code](https://claude.com/claude-code) skill, `isoflow/`, with a dependency-free Node CLI:
- `validate`, `place`, `arrange`, `check`, `build` and `finalize`;
- `finalize` also opens the page in headless Chrome to verify it and take a screenshot.

UI strings are available in Spanish and English (`meta.lang`).

**[Live demo](https://millan214.github.io/iso-graphs/)** · **[English example](https://millan214.github.io/iso-graphs/orders.html)** · MIT licensed: free to use, copy and modify, as long as you keep the copyright notice (credit to Millan Martinez).

</details>
