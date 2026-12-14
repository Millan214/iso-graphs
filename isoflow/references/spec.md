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

- `label` flota sobre el nodo en el color de su tono. Escríbelo como lo escribe el usuario (nombres de tabla tal cual, `snake_case` incluido).
- `size` es el medio tamaño en celdas. Usa `[2, 1]` para un proceso que recibe muchas flechas (más puertos) y `2` para una base de datos destacada, como la cuarentena.
- `tier` elige el tono. De serie hay `neutral`, `bronze`, `silver`, `gold` y `quarantine`; añade los tuyos en `palette`. Los procesos y las fuentes suelen quedarse en `neutral`.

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
