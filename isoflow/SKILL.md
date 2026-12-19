---
name: isoflow
description: "Crea diagramas de flujo de datos en 3D isométrico, interactivos y editables, como una página HTML autónoma con Three.js: fuentes (API, Excel, CSV…), procesos (cajas grises con motor), bases de datos (cilindros por capa, p. ej. bronze/silver/gold), zonas punteadas y flechas ortogonales de curvas suaves que entran rectas en cada nodo, van en mazos de carriles paralelos, evitan cruzarse (con un puente donde no hay más remedio) y nunca comparten tramo, con destellos que marcan el sentido del flujo. El visor permite mover nodos (ratón o teclado), anclar y desviar flechas, deshacer y guardar diseños con nombre. Úsala para pipelines, ETL/ELT, arquitecturas medallion, linajes de datos o «diagrama isométrico de flujo», «isometric data flow», «pipeline en 3D»; también para regenerar o modificar un diagrama isoflow existente. No sirve para diagramas de secuencia, ERD ni organigramas."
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
   - Lo normal es **no dar coordenadas**: `place` coloca los nodos por capas siguiendo el flujo y después los mueve hasta que las flechas salen limpias (menos cruces y giros). Da `x`/`z` solo si el usuario te pasa una disposición (p. ej. una imagen de referencia) o al retocar.
   - Si un nodo tiene que quedarse donde está, dale `x`/`z` y `"lock": true`: ni `arrange` ni el botón **Ordenar** del visor lo mueven.
   - Da a cada nodo una `description` de uno o dos párrafos (unas 3–6 frases) que explique qué es o qué hace, qué recibe y qué produce, y los detalles que importan (reglas, frecuencia, qué pasa con los fallos). Es lo que lee quien hace doble clic en el nodo. Separa los párrafos con `\n\n`. No inventes datos que el usuario no haya dado: si solo sabes poco, escribe poco.
   - Si el usuario describe los pasos de dentro de un proceso, ponlos con `"parent": "<id del proceso>"`: quien abra el diagrama expande ese proceso y los ve en su propia planta. Las flechas y las zonas van siempre dentro de una misma planta (ver [Plantas](references/spec.md#plantas-nodos-dentro-de-un-proceso)).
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
4. **Mira la captura** (`--png`) antes de entregar: etiquetas que se tapan, una zona encima de otra, flechas que dan rodeos. Si hay cruces o rodeos en un diagrama con coordenadas, prueba primero `arrange --write` (y `--scratch` si no basta); si no, corrige moviendo nodos en el JSON. Repite el paso 3.
5. **Entrega**: el enlace al HTML. Si el usuario quiere compartirlo como página de Claude, sigue [Publicar](references/publishing.md).

## Órdenes

| Orden | Para qué |
|---|---|
| `validate <spec>` | Errores de forma y referencias, con la ruta JSON de cada uno |
| `place <spec> [--write] [--direction z-]` | Coloca los nodos sin x/z (`z-` por defecto: el flujo va de abajo a la izquierda hacia arriba a la derecha) y busca la disposición más limpia; los que ya tienen x/z no se tocan |
| `arrange <spec> [--write] [--scratch] [--direction z-]` | Reordena un diagrama ya colocado: mueve poco los nodos para quitar cruces y giros, y dice el antes y el después. `--scratch` recoloca todo lo no bloqueado. Sin mejora, no escribe nada |
| `check <spec>` | Enruta como el visor: rutas, puentes, tramos compartidos, nodos demasiado juntos, zonas que se pisan |
| `build <spec> <out.html> [--inline-three]` | Solo genera el HTML; `--inline-three` incrusta Three.js (~600 KB) para usarlo sin red |
| `finalize <spec> <out.html> [--png f.png] [--no-browser]` | Todo lo anterior y la prueba en navegador |
| `shot <page.html> [f.png]` | Captura y estado de un HTML ya generado |
| `demo <carpeta>` · `doctor` | Ejemplos de prueba · diagnóstico del entorno |

Añade `--json` para una salida legible por máquina. El HTML por defecto carga Three.js r128 desde cdnjs, que es lo que admiten los artifacts de Claude.

## Reglas que conviene conocer

- La cuadrícula es entera; un nodo de `size` 1 ocupa 3×3 puntos. Entre los bordes de dos nodos debe haber al menos 3 celdas libres en x o en z; si no, `check` falla con `too-close`. El editor aplica la misma regla al arrastrar.
- El enrutador coloca las flechas para que se crucen lo menos posible y queden ordenadas: rodea antes que cruzar (hasta unas 20 celdas de rodeo por cruce), junta en carriles contiguos las que van hacia el mismo sitio y nunca comparte tramos. Si una flecha no cabe, `check` falla con `shared-segment`: separa los nodos o ancla los extremos (`fromPort`/`toPort`).
- Cada flecha sale y llega recta: no gira en la celda pegada a un nodo. Si dos nodos están tan juntos que no hay otra forma, `check` avisa con `tight-turn`; deja 4 o más celdas libres entre nodos que se conectan de lado.
- Los cruces que quedan dependen de dónde están los nodos, no del enrutador: `check` dice cuántos hay (`puentes`). Para bajarlos, usa `arrange --write`, que mueve los nodos y enruta cada intento; quien abre la página tiene lo mismo en el botón **Ordenar**.
- `arrange` y **Ordenar** no mueven los nodos con `"lock": true` ni los extremos de una flecha con `via`.
- Para corregir cómo se ve una flecha concreta, usa `fromPort`, `toPort` y `via` en la especificación, no coordenadas en el visor.
- Al regenerar un diagrama que alguien ya usa, conserva `meta.storageKey`: es lo que mantiene los diseños que tenga guardados en su navegador.

Lee [Visor](references/viewer.md) si el usuario pregunta qué puede hacer en la página, dónde se guardan los diseños o cómo funcionan el teclado y la exportación. Para cambiar el visor (colores, nodos nuevos, otro idioma), lee [Desarrollo](references/development.md).

## Respuesta

Contesta en el idioma del usuario, en pocas líneas: el enlace al HTML (o al artifact), qué muestra el diagrama y lo que no hayas podido verificar (p. ej. «sin navegador para la prueba»).
