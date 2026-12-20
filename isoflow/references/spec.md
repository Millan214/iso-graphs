# Especificación `*.isoflow.json`

El esquema completo está en `schemas/isoflow.schema.json`. Aquí van el sentido de cada campo y las decisiones de diseño.

## Esqueleto

```json
{
  "$schema": "<ruta a la skill>/schemas/isoflow.schema.json",
  "meta": { "title": "…", "subtitle": "A → B → C", "description": "…", "lang": "es" },
  "palette": { "raw": "#5aa9e6" },
  "nodes": [
    { "id": "api", "label": "GET orders", "kind": "source", "icon": "API" },
    { "id": "ing", "label": "ingest", "kind": "process" },
    { "id": "raw", "label": "raw_orders", "kind": "database", "tier": "raw" }
  ],
  "edges": [["api", "ing"], ["ing", "raw"]],
  "zones": [{ "label": "raw", "tier": "raw", "members": ["raw"] }]
}
```

## Nodos

| kind | Aspecto | Uso |
|---|---|---|
| `source` | Losa oscura con un texto corto (`icon`: API, XLSX, CSV, S3, SFTP…) | De dónde vienen los datos: APIs, archivos, colas externas |
| `process` | Caja gris con un motor dibujado encima | Lo que transforma o mueve datos: ingesta, limpieza, promoción, agregados |
| `database` | Cilindro clásico con anillos, del color de su `tier` | Tablas, almacenes, colas internas, cuarentena |

- `description` (opcional) explica el nodo a quien abre el diagrama; aparece en el panel de detalles al hacer doble clic en él. Ponla cuando el usuario explique los pasos.
  - Escribe uno o dos párrafos, unas 3–6 frases (300–700 caracteres): qué es o qué hace, qué recibe y qué produce, y lo que importa para entenderlo (reglas que aplica, frecuencia, volumen, qué pasa con los registros que fallan).
  - Separa los párrafos con `\n\n`; el panel respeta los saltos de línea.
  - Usa solo lo que sabes: no inventes horarios, cifras ni reglas. Un nodo del que solo sabes el nombre puede ir con una frase o sin descripción.
  - `check` avisa a partir de 2000 caracteres.
- `lock` (opcional, `true`) fija el nodo en su `x`/`z`: ni `arrange` ni el botón **Ordenar** del visor lo mueven (quien abre la página puede arrastrarlo a mano y quitar el candado en el panel de detalles). Úsalo cuando el usuario quiera una pieza en un sitio concreto; sin `x`/`z` no fija nada.
- `label` flota sobre el nodo en el color de su tono. Escríbelo como lo escribe el usuario (nombres de tabla tal cual, `snake_case` incluido).
- `size` es el medio tamaño en celdas. Usa `[2, 1]` para un proceso que recibe muchas flechas (más puertos) y `2` para una base de datos destacada, como la cuarentena.
- `tier` elige el tono. De serie hay `neutral`, `bronze`, `silver`, `gold` y `quarantine`; añade los tuyos en `palette`. Los procesos y las fuentes suelen quedarse en `neutral`.

## Plantas: nodos dentro de un proceso

Un proceso puede contener sus propios pasos. Quien abre el diagrama lo **expande** (clic derecho → **Expandir**, el botón del panel de detalles o la tecla E): la cuadrícula sube una planta y deja ver encima los nodos de dentro del proceso, que a su vez se pueden expandir.

```json
{ "id": "clean", "label": "clean & join", "kind": "process" },
{ "id": "dedup", "label": "deduplicate", "kind": "process", "parent": "clean" },
{ "id": "join", "label": "join payments", "kind": "process", "parent": "clean" },
{ "id": "match", "label": "match by id", "kind": "process", "parent": "join" }
```

- `parent` es el id del proceso que contiene al nodo. Solo un proceso puede tener nodos dentro; se puede anidar a cualquier profundidad.
- Cada planta es un diagrama aparte:
  - las flechas unen nodos de la misma planta (`validate` da error si no);
  - las zonas agrupan nodos de la misma planta;
  - `x`/`z` son relativas al centro del proceso que la contiene;
  - la regla de las 3 celdas solo vale entre nodos de la misma planta.
- `place`, `arrange` y `check` trabajan planta a planta. Una planta interior que `place` coloca entera queda centrada sobre su proceso.
- Úsalo cuando el usuario describa los pasos de dentro de un paso. Así el suelo sigue siendo legible. Un proceso con dos o tres pasos internos triviales no lo necesita: basta con su `description`.
- Las flechas de fuera no entran en la planta interior: llegan y salen del proceso en el suelo. Si un paso interno lee una entrada concreta, dilo en su `description`.

## Flechas

- La forma corta es `["origen", "destino"]`.
- El color sale solo: el tono de la base de datos a la que llega; si no llega a ninguna, el de la que sale; si no, `neutral`. Así, todo lo que entra en la cuarentena es rojo. Con `"tier"` puedes forzar otro color.
- Para dominar una ruta concreta, usa la forma de objeto:
  ```json
  { "from": "api", "to": "q", "fromPort": { "side": "z-" }, "toPort": { "side": "x+", "offset": 1 }, "via": [[20, -2]] }
  ```
  - `side` es el lado del nodo: `x-`, `x+`, `z-` o `z+`.
  - `offset` es la posición a lo largo de ese lado, de `-size` a `+size`.
  - `via` lista puntos de paso, en orden.
- Las rutas fijadas así se enrutan antes que las automáticas.
- Sin anclaje, una flecha sale y llega por el centro de un lado siempre que haya hueco. Se descentra si el centro está ocupado por otra flecha o si, por una o dos celdas de desalineación, puede ir completamente recta en vez de hacer un escalón.

### Cómo decide el enrutador

Cada flecha busca el camino más barato, donde cada celda cuesta 1 y además:

| Preferencia | Coste | Efecto |
|---|---|---|
| Cruzar otra flecha | 20 | Rodea si el rodeo mide menos de unas 20 celdas; si no, cruza con un puente |
| Girar o pasar de lado por el anillo de celdas que rodea a un nodo | 3 por celda (un giro pegado al nodo sale por más de 6) | Las flechas entran y salen rectas y giran, como pronto, en la segunda celda; nadie pasa rozando un nodo |
| Cada giro | 0,8 | Menos escalones; una recta descentrada gana a un escalón centrado |
| Cada celda que un extremo se aparta del centro del lado | 1,6 | Centro primero, luego los puertos de al lado |
| Pasar por encima del nombre de una zona | 1,5 por celda | Los rótulos quedan libres |
| Ir pegada a un tramo paralelo ya trazado | −0,15 por celda | Mazos: carriles contiguos que giran juntos, con arcos concéntricos |

Después de trazarlas una a una, se repasa: cada flecha se quita y se vuelve a trazar con las demás puestas, las dos de cada cruce se reintentan en los dos órdenes, y todo se repite con tres órdenes de partida; queda el conjunto de menor coste. Ninguna regla es absoluta salvo dos: no se comparten tramos y no se atraviesan nodos.

## Zonas

- Una zona es un rectángulo punteado que envuelve a sus `members` con un margen `pad` (2 por defecto). Se recalcula cuando el usuario mueve los nodos.
- Con `label`, el nombre se pinta en el suelo, en el color de su tono, junto al borde izquierdo de la zona.
- Las zonas sin nombre y en tono `neutral` sirven para enmarcar procesos que van juntos.
- Que una zona no se pise con otra ni con nodos ajenos es responsabilidad de la colocación: `check` avisa de ambas cosas.

## Coordenadas

- `x` y `z` son enteros, en celdas.
- En la vista isométrica:
  - +x va hacia abajo a la derecha;
  - −z va hacia arriba a la derecha;
  - −x−z va hacia arriba en la pantalla.
- Para copiar una imagen de referencia, coloca primero las capas en diagonal, con unas 13–15 celdas entre capas, y retoca con `check`.
- La colocación automática deja 8 celdas entre capas y 4 entre hermanos, y 8 entre hermanos de zonas distintas.

## Meta

- `title` es el título de la pestaña; `heading`, el visible si quieres que sea distinto.
- `subtitle` es una línea bajo el título.
- `description` es el resumen de búsqueda (`claude:search`). Di qué muestra y qué deja hacer.
- `storageKey` es el prefijo del almacenamiento del navegador. No lo cambies en un diagrama que ya se está usando.
