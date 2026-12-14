# El visor (lo que puede hacer quien abre el HTML)

## Cámara

- La cámara es ortográfica, con vista isométrica fija; no se puede orbitar.
- Arrastrar el fondo desplaza el mapa; la rueda o el pellizco acercan hacia el puntero.
- Los botones son **Isométrica**, **Superior** (vista cenital con la misma orientación) y **Restablecer** (encuadra todo el diagrama).
- Con el foco en la escena, las flechas del teclado desplazan el mapa y `+`/`-` hacen zoom.

## Editar

- **Nodo**: arrástralo para moverlo; las rutas se recalculan al momento y la zona lo sigue.
  - Haz clic para seleccionarlo y muévelo con las flechas del teclado: una celda por pulsación, tres con Mayús.
  - Las flechas siguen la diagonal de la pantalla.
  - Un nodo nunca se coloca encima de otro.
- **Extremo de una flecha**: el anillo indica que es automático y el disco que está anclado. Arrástralo por el borde del nodo para anclarlo, o hasta otro nodo para reconectar la flecha. Doble clic lo suelta.
- **Cuerpo de una flecha**: arrastrarlo crea un punto de paso. Los puntos se arrastran, y con doble clic se quitan.
- **Ruta automática** (en el panel de una flecha seleccionada) quita sus anclajes y puntos de paso.
- **Deshacer** o Ctrl+Z deshace un cambio; una tanda de pulsaciones de teclado cuenta como un solo cambio.
- **Diseño original** vuelve a la especificación.
- Al pasar el ratón por un nodo o una flecha se resaltan sus conexiones y lo demás se atenúa.

## Diseños guardados (botón «Diseños»)

- **Guardar con nombre**: con un nombre que ya existe, se sobrescribe ese diseño.
- **Cargar** se puede deshacer; **Borrar** pide confirmación.
- **Copiar JSON**, **Descargar .json** (solo en claude.ai) e **Importar .json** sirven para sacar un diseño de la página o traerlo.

Dónde se guardan los diseños con nombre:
- En un artifact de Claude publicado con las capacidades `db` y `user`, en la cuenta de quien lo abre: solo esa persona los ve, desde cualquier dispositivo. Van a la colección `data/users/<uid>`.
- En cualquier otro caso, o si la cuenta no responde, en el `localStorage` del navegador, con la clave `<storageKey>-saved-v1`.

El estado de trabajo actual se guarda siempre en el navegador (`<storageKey>-layout-v1`), así que al recargar la página se recupera.

El formato de exportación es:
```json
{ "format": "isoflow-layout", "version": 1, "diagram": "<meta.id>", "name": "…", "layout": { "n": { "<id>": [x, z] }, "e": [{ "a", "b", "sp", "tp", "w" }] } }
```
Al importar también se acepta un objeto `layout` a secas, con `n` y `e`.

## Animación y accesibilidad

- Por cada flecha corren destellos en el sentido del flujo.
- Con «reducir movimiento» activado en el sistema, desaparecen los destellos y las transiciones de cámara.
- La interfaz tiene botones de al menos 44 px, foco visible y textos en español o inglés según `meta.lang`.

## Depuración

`window.isoflow` expone `spec`, `layout()` y `routes` (cada ruta con sus puntos, sus puentes y si comparte tramos). Además, `<body>` publica `data-isoflow="ready|error"`, `data-routes`, `data-bridges`, `data-relaxed` y `data-unrouted`, que son los que lee `finalize`.
