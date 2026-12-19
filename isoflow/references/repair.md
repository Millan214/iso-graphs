# Reparación

`check` y `finalize` informan de cada problema con un código. Corrige la especificación y vuelve a ejecutar `finalize`.

Cambia en cada ronda solo lo que señala el código. Si tras tres rondas sigue habiendo `shared-segment`, entrega con el aviso y dilo en la respuesta.

| Código | Qué significa | Arreglo |
|---|---|---|
| `too-close` (error) | Dos nodos sin 3 celdas libres entre sus bordes | Aleja uno en x o en z. Mover 2–4 celdas suele bastar. |
| `shared-segment` (error) | Una flecha no encuentra carril propio y comparte tramo con otra | Hay demasiadas flechas por un pasillo estrecho. Separa la capa (más celdas entre sus nodos) o da `size: [2,1]` al proceso que las recibe. Si no basta, ancla extremos con `fromPort`/`toPort` en lados distintos. |
| `unrouted` (error) | No hay ruta posible | Casi siempre es un `via` o un puerto rodeado de nodos. Quita el `via` o cambia el lado. |
| `tight-turn` (aviso) | Una flecha gira en la celda pegada a un nodo en vez de entrar o salir recta | Los dos nodos están demasiado juntos o el lado natural está ocupado. Deja 4 o más celdas libres entre ellos, agranda el nodo que recibe muchas flechas (`size`) o ancla ese extremo en otro lado. |
| `many-crossings` (aviso) | Más puentes que la mitad de las flechas | El orden de los nodos de una capa contradice el de la siguiente. Ejecuta `arrange --write` (y `--scratch` si no basta): mueve los nodos y enruta cada intento. Si quedan cruces, intercambia hermanos a mano o deja que `place` los ordene quitando sus coordenadas. |
| `zone-intrusion` (aviso) | Un nodo ajeno cae dentro de una zona | Sácalo de la zona o aumenta la separación entre capas. |
| `zone-overlap` (aviso) | Dos zonas se pisan | Separa las capas o reduce `pad`. |

Si la prueba en navegador falla:
- «el visor no llegó a dibujarse»: suele ser un error de JavaScript tras tocar `runtime/`. Abre el HTML y mira la consola.
- «no pudo iniciar WebGL»: el navegador sin interfaz no tiene WebGL. Prueba otro navegador con `ISOFLOW_CHROME=<ruta>`, o entrega con `--no-browser` y dilo en la respuesta.

Para revisar la captura:
- Si las etiquetas se tapan, separa esos nodos.
- Si un nombre de zona queda bajo una flecha, es que no había otro paso razonable: el flujo entra por el lado izquierdo de la zona. Prueba `place --direction z-` o mueve la zona.
- Si una flecha da un rodeo largo, lo hace para no cruzar otra. Si prefieres el cruce, ancla su extremo en el lado que mira al destino o ponle un `via`; si prefieres ninguno de los dos, mueve los nodos para que el flujo vaya en un solo sentido.
- Los cruces (`puentes` en la salida de `check`) que quedan no los puede quitar el enrutador: `arrange --write` recoloca los nodos para bajarlos. Fija antes con `"lock": true` los que no deban moverse, y mira la captura del resultado.
