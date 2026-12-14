---
name: isoflow
description: "Crea diagramas de flujo de datos en 3D isométrico, interactivos y editables, como una página HTML autónoma con Three.js: fuentes (API, Excel, CSV…), procesos (cajas grises con motor), bases de datos (cilindros por capa, p. ej. bronze/silver/gold), zonas punteadas y flechas ortogonales que giran a 90°, nunca comparten tramo y saltan con un puente en los cruces, con destellos que marcan el sentido del flujo. El visor permite mover nodos (ratón o teclado), anclar y desviar flechas, deshacer y guardar diseños con nombre. Úsala para pipelines, ETL/ELT, arquitecturas medallion, linajes de datos o «diagrama isométrico de flujo», «isometric data flow», «pipeline en 3D»; también para regenerar o modificar un diagrama isoflow existente. No sirve para diagramas de secuencia, ERD ni organigramas."
license: MIT
metadata:
  version: "1.0.0"
  author: Millan Martinez
  repository: https://github.com/Millan214/iso-graphs
---

# isoflow

Un diagrama es un archivo JSON (`*.isoflow.json`); la CLI lo valida, lo coloca, comprueba las rutas con el mismo enrutador que usa el visor y genera un único HTML. Sustituye `bin/isoflow.mjs` por su ruta absoluta dentro de esta skill. Solo hace falta Node 18 o superior, sin `npm install`.

## Flujo de trabajo

1. **Escribe la especificación** en la carpeta de trabajo del usuario, p. ej. `diagrams/<slug>.isoflow.json`. Lee [Especificación](references/spec.md) antes de la primera; para la forma exacta tienes `schemas/isoflow.schema.json` y los ejemplos de `examples/`, que enseñan la forma, no los datos.
   - Pon en `meta.lang` el idioma del usuario (`es` o `en`) y una `meta.description` de 1–3 frases.
   - Lo normal es **no dar coordenadas**: `place` coloca los nodos por capas siguiendo el flujo. Da `x`/`z` solo si el usuario te pasa una disposición (p. ej. una imagen de referencia) o al retocar.
   - Agrupa en zonas lo que el usuario agrupa (capas, dominios, cuarentena). Un nodo solo, como la cuarentena, puede ir sin `label` si su zona tiene nombre.
2. **Fija la colocación** (cuando hay nodos sin coordenadas) para poder retocarla después:
   ```bash
   node bin/isoflow.mjs place diagrams/x.isoflow.json --write
   ```
3. **Genera y verifica** en una sola orden:
   ```bash
   node bin/isoflow.mjs finalize diagrams/x.isoflow.json diagrams/x.html --png diagrams/x.png
   ```
   `finalize` valida, comprueba las rutas, escribe el HTML y lo abre en Chrome o Edge sin interfaz para confirmar que el visor arranca y dibuja todas las rutas. El código de salida distinto de 0 es un fallo: lee los `✗` y aplica [Reparación](references/repair.md).
4. **Mira la captura** (`--png`) antes de entregar: etiquetas que se tapan, una zona encima de otra, flechas que dan rodeos. Corrige moviendo nodos en el JSON y repite el paso 3.
5. **Entrega**: el enlace al HTML. Si el usuario quiere compartirlo como página de Claude, sigue [Publicar](references/publishing.md).

## Órdenes

| Orden | Para qué |
|---|---|
| `validate <spec>` | Errores de forma y referencias, con la ruta JSON de cada uno |
| `place <spec> [--write] [--direction z-]` | Coloca los nodos sin x/z (`z-` por defecto: el flujo va de abajo a la izquierda hacia arriba a la derecha) |
| `check <spec>` | Enruta como el visor: rutas, puentes, tramos compartidos, nodos demasiado juntos, zonas que se pisan |
| `build <spec> <out.html> [--inline-three]` | Solo genera el HTML; `--inline-three` incrusta Three.js (~600 KB) para usarlo sin red |
| `finalize <spec> <out.html> [--png f.png] [--no-browser]` | Todo lo anterior y la prueba en navegador |
| `shot <page.html> [f.png]` | Captura y estado de un HTML ya generado |
| `demo <carpeta>` · `doctor` | Ejemplos de prueba · diagnóstico del entorno |

Añade `--json` para una salida legible por máquina. El HTML por defecto carga Three.js r128 desde cdnjs, que es lo que admiten los artifacts de Claude.

## Reglas que conviene conocer

- La cuadrícula es entera; un nodo de `size` 1 ocupa 3×3 puntos. Entre los bordes de dos nodos debe haber al menos 3 celdas libres en x o en z; si no, `check` falla con `too-close`. El editor aplica la misma regla al arrastrar.
- Cada flecha toma el camino más corto que le dejan las anteriores, sin compartir tramos. Si no cabe, `check` falla con `shared-segment`: separa los nodos o ancla los extremos (`fromPort`/`toPort`).
- Para corregir cómo se ve una flecha concreta, usa `fromPort`, `toPort` y `via` en la especificación, no coordenadas en el visor.
- Al regenerar un diagrama que alguien ya usa, conserva `meta.storageKey`: es lo que mantiene los diseños que tenga guardados en su navegador.

Lee [Visor](references/viewer.md) si el usuario pregunta qué puede hacer en la página, dónde se guardan los diseños o cómo funcionan el teclado y la exportación. Para cambiar el visor (colores, nodos nuevos, otro idioma), lee [Desarrollo](references/development.md).

## Respuesta

Contesta en el idioma del usuario, en pocas líneas: el enlace al HTML (o al artifact), qué muestra el diagrama y lo que no hayas podido verificar (p. ej. «sin navegador para la prueba»).
