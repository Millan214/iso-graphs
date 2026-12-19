# Desarrollo de la skill

```
isoflow/
├─ SKILL.md                  instrucciones para el agente
├─ bin/isoflow.mjs           CLI (validate, place, arrange, check, build, finalize, shot, demo, doctor)
├─ lib/
│  ├─ model.mjs              ┐ compartidos con el navegador: puros, sin imports ni DOM;
│  ├─ router.mjs             │ la build los inyecta como `Model`, `Router` y `Arrange`
│  ├─ arrange.mjs            ┘ colocación por capas y búsqueda de la disposición más limpia
│  ├─ spec.mjs               validación y normalización de la especificación
│  ├─ autolayout.mjs         `place` y `rearrange` para la CLI (envoltorio de arrange.mjs)
│  ├─ check.mjs              análisis sin navegador (usa router.mjs)
│  ├─ build.mjs              ensamblado del HTML
│  ├─ browser.mjs            Chrome/Edge sin interfaz: estado + captura
│  └─ i18n.mjs               textos de la interfaz (es, en)
├─ runtime/01…08-*.js        visor, por orden: arranque, escena, rutas, vista, plantas abiertas (04b), edición, diseños, ordenar, bucle
├─ assets/template.html      HTML con marcadores {{…}} y {{t.clave}}
├─ assets/style.css
├─ assets/vendor/three.r128.min.js   para --inline-three y para la prueba en navegador
├─ schemas/isoflow.schema.json
├─ examples/*.isoflow.json
└─ test/run.mjs              pruebas (node test/run.mjs)
```

## Cómo se ensambla el HTML

`build.mjs` concatena, dentro de una sola IIFE:
1. `const SPEC` (la especificación normalizada) y `const TXT` (los textos del idioma);
2. `model.mjs`, `router.mjs` y `arrange.mjs`, cada uno envuelto como `const Model = (() => {…; return {exports}})()`;
3. los archivos de `runtime/`, por orden alfabético.

Los fragmentos de `runtime/` comparten ámbito: lo que declara uno lo ven los siguientes.

## Reglas al cambiar cosas

- **El enrutado vive solo en `lib/router.mjs`.** Así `check` (Node) y el visor dan exactamente las mismas rutas. No dupliques lógica de rutas en `runtime/`.
  - Los pesos están en `COST` (cruce, giro, zona de entrada, mazo, rótulo) y `OFF_COST`; la tabla de `references/spec.md` los explica. Al cambiarlos, mira las dos capturas de ejemplo: los números de `check` (puentes, giros) no dicen si queda bonito.
  - `routeAll(nodes, edges, { passes, soft })`: `passes: 0` es la pasada rápida que usa el visor mientras se arrastra; `soft` son los rectángulos de los nombres de zona (`Model.zoneLabelBoxes`).
  - El visor solo dibuja: `runtime/03-routes.js` convierte cada ruta en una cinta con arcos (radio 0,5, más 1 por cada carril hacia fuera en un mazo) y puentes.
- **La colocación vive solo en `lib/arrange.mjs`.** `place`, `arrange` (CLI) y el botón **Ordenar** (`runtime/07-tidy.js`) llaman al mismo código.
  - Como no puede importar nada, recibe lo que necesita en `deps` (`{ ...Router, ...Model }`).
  - `arrangeSteps` es un generador: cede cada pocas evaluaciones (`{evals, max}`) para que el visor muestre el avance y pueda cancelar; `arrange` lo recorre de un tirón.
  - Cada candidata se puntúa con `measure`: enruta (pasada rápida) y suma según `WEIGHTS` cruces, giros pegados, giros, rodeo (lo que una ruta excede de la distancia en L), longitud, choques con zonas y lo que se ha movido cada nodo. El veredicto final usa el enrutado completo.
  - `LIMITS`: `maxEvals` acota el tiempo, `reach` cuánto puede alejarse un nodo de su sitio en el modo suave, `comfort` la separación que no se reduce.
  - Opciones: `locked` (ids que no se mueven, además de los `lock` y de los extremos de flechas con `via`), `start` (posiciones de partida para «desde cero»), `always` (devuelve el resultado aunque no mejore).
  - Al cambiar pesos, mira capturas del resultado: una disposición con 0 cruces puede ser peor si aprieta los nodos o da rodeos.
- **El visor trabaja por plantas.** Cada nodo tiene `n.f`: `''` si está en el suelo o el id del proceso que lo contiene, y sus `x`/`z` son locales de esa planta (relativas al centro del proceso). `NODES` y `edges` tienen todas las plantas; las flechas y las zonas no cruzan de una a otra.
  - Lo que edita (colisiones, puntero, asas, **Ordenar**, objetos nuevos) mira solo la planta activa: usa `onFloor()`, `edgesOn()` y `liveZones()`, nunca `NODES` o `edges` a secas.
  - Cada planta es un grupo de Three.js (`floorOf(f).grp`) colocado en `floorOrigin(f)`, con sus rutas y sus zonas. `routeAll` solo vuelve a enrutar las plantas en las que algo ha cambiado.
  - `groundAt` y `isoflow.project` hablan en coordenadas de la planta activa.
  - Borrar un proceso borra lo que tiene dentro.
  - `runtime/04b-floors.js` abre y cierra plantas (`openFloor`, `closeFloor`, `openChain`): la valla, la animación de subida, el velo que oscurece lo de abajo y las migas. Los objetos transparentes de una planta de nivel L se dibujan con `renderOrder` 10·L (el velo y el suelo de la valla, justo antes); las asas y los márgenes de la planta activa, por encima de todo (95–98).
- **`model.mjs`, `router.mjs` y `arrange.mjs` no pueden tener `import`**: la build los rechaza. Si necesitas algo nuevo en los dos lados, ponlo en `model.mjs`.
- **Para un texto nuevo de la interfaz**, añade la clave en todos los idiomas de `i18n.mjs`. En la plantilla va como `{{t.clave}}` y en el visor como `TXT.clave`. Una clave que falta hace fallar la build.
- **Para un idioma nuevo**, copia un bloque de `i18n.mjs` y añade el código en `lib/spec.mjs` (lista de `meta.lang`) y en el esquema.
- **Para un tipo de nodo nuevo**, toca cuatro sitios:
  - `KINDS` y `prepareNode` en `model.mjs` (huella `vx`/`vz` y altura `ht`);
  - su malla en `runtime/02-scene.js`;
  - `stubEnd` en `router.mjs`, si el contorno no es una caja;
  - el esquema y `references/spec.md`.
- Después de cualquier cambio, ejecuta `node test/run.mjs` y `node bin/isoflow.mjs finalize examples/medallion.isoflow.json <tmp>/m.html --png <tmp>/m.png`, y mira la captura.
