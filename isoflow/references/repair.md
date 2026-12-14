# Reparación

`check` y `finalize` informan de cada problema con un código. Corrige la especificación y vuelve a ejecutar `finalize`.

Cambia en cada ronda solo lo que señala el código. Si tras tres rondas sigue habiendo `shared-segment`, entrega con el aviso y dilo en la respuesta.

| Código | Qué significa | Arreglo |
|---|---|---|
| `too-close` (error) | Dos nodos sin 3 celdas libres entre sus bordes | Aleja uno en x o en z. Mover 2–4 celdas suele bastar. |
| `shared-segment` (error) | Una flecha no encuentra carril propio y comparte tramo con otra | Hay demasiadas flechas por un pasillo estrecho. Separa la capa (más celdas entre sus nodos) o da `size: [2,1]` al proceso que las recibe. Si no basta, ancla extremos con `fromPort`/`toPort` en lados distintos. |
| `unrouted` (error) | No hay ruta posible | Casi siempre es un `via` o un puerto rodeado de nodos. Quita el `via` o cambia el lado. |
| `many-crossings` (aviso) | Más puentes que la mitad de las flechas | El orden de los nodos de una capa contradice el de la siguiente. Intercambia hermanos para que las flechas no se crucen, o deja que `place` los ordene quitando sus coordenadas. |
| `zone-intrusion` (aviso) | Un nodo ajeno cae dentro de una zona | Sácalo de la zona o aumenta la separación entre capas. |
| `zone-overlap` (aviso) | Dos zonas se pisan | Separa las capas o reduce `pad`. |

Si la prueba en navegador falla:
- «el visor no llegó a dibujarse»: suele ser un error de JavaScript tras tocar `runtime/`. Abre el HTML y mira la consola.
- «no pudo iniciar WebGL»: el navegador sin interfaz no tiene WebGL. Prueba otro navegador con `ISOFLOW_CHROME=<ruta>`, o entrega con `--no-browser` y dilo en la respuesta.

Para revisar la captura:
- Si las etiquetas se tapan, separa esos nodos.
- Si un nombre de zona queda bajo una flecha, el flujo entra por el lado izquierdo de la zona: prueba `place --direction z-` o mueve la zona.
- Si una flecha da un rodeo largo, ancla su extremo en el lado que mira al destino.
