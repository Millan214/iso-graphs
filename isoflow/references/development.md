# Desarrollo de la skill

```
isoflow/
├─ SKILL.md                  instrucciones para el agente
├─ bin/isoflow.mjs           CLI (validate, place, check, build, finalize, shot, demo, doctor)
├─ lib/
│  ├─ model.mjs              ┐ compartidos con el navegador: puros, sin imports ni DOM;
│  ├─ router.mjs             ┘ la build los inyecta como `Model` y `Router`
│  ├─ spec.mjs               validación y normalización de la especificación
│  ├─ autolayout.mjs         colocación por capas
│  ├─ check.mjs              análisis sin navegador (usa router.mjs)
│  ├─ build.mjs              ensamblado del HTML
│  ├─ browser.mjs            Chrome/Edge sin interfaz: estado + captura
│  └─ i18n.mjs               textos de la interfaz (es, en)
├─ runtime/01…07-*.js        visor, por orden: arranque, escena, rutas, vista, edición, diseños, bucle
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
2. `model.mjs` y `router.mjs`, cada uno envuelto como `const Model = (() => {…; return {exports}})()`;
3. los archivos de `runtime/`, por orden alfabético.

Los fragmentos de `runtime/` comparten ámbito: lo que declara uno lo ven los siguientes.

## Reglas al cambiar cosas

- **El enrutado vive solo en `lib/router.mjs`.** Así `check` (Node) y el visor dan exactamente las mismas rutas. No dupliques lógica de rutas en `runtime/`.
- **`model.mjs` y `router.mjs` no pueden tener `import`**: la build los rechaza. Si necesitas algo nuevo en los dos lados, ponlo en `model.mjs`.
- **Para un texto nuevo de la interfaz**, añade la clave en todos los idiomas de `i18n.mjs`. En la plantilla va como `{{t.clave}}` y en el visor como `TXT.clave`. Una clave que falta hace fallar la build.
- **Para un idioma nuevo**, copia un bloque de `i18n.mjs` y añade el código en `lib/spec.mjs` (lista de `meta.lang`) y en el esquema.
- **Para un tipo de nodo nuevo**, toca cuatro sitios:
  - `KINDS` y `prepareNode` en `model.mjs` (huella `vx`/`vz` y altura `ht`);
  - su malla en `runtime/02-scene.js`;
  - `stubEnd` en `router.mjs`, si el contorno no es una caja;
  - el esquema y `references/spec.md`.
- Después de cualquier cambio, ejecuta `node test/run.mjs` y `node bin/isoflow.mjs finalize examples/medallion.isoflow.json <tmp>/m.html --png <tmp>/m.png`, y mira la captura.
