# El visor (lo que puede hacer quien abre el HTML)

## Cámara

- La cámara es ortográfica, con vista isométrica fija; no se puede orbitar.
- Arrastrar el fondo desplaza el mapa; la rueda o el pellizco acercan hacia el puntero.
- Junto al menú, siempre visible, el conmutador **Superior** cambia entre la vista isométrica y la cenital (pulsado = cenital). La vista cenital gira la cámara 45°: la cuadrícula queda recta en pantalla y los nombres de zona y el texto de las fuentes se leen en horizontal. Si el diagrama estaba encuadrado entero, la otra vista también lo encuadra; si se había desplazado o acercado, gira sobre el centro de la pantalla.
- El resto de botones están en el menú (☰, arriba a la derecha): **Restablecer** (vuelve a la vista isométrica y encuadra todo el diagrama), **Deshacer**, **Ordenar**, **Diseño original** y **Diseños**. Una acción cierra el menú, salvo Deshacer; Escape o un clic fuera también lo cierran.
- Con el foco en la escena, las flechas del teclado desplazan el mapa y `+`/`-` hacen zoom.

## Editar

- **Nodo**: arrástralo para moverlo; las rutas se recalculan al momento y la zona lo sigue. Mientras arrastras se usa un enrutado rápido; al soltar, las flechas se recolocan con el repaso completo (menos cruces, mazos), que es el mismo resultado que da `check`.
  - Haz clic para seleccionarlo y muévelo con las flechas del teclado: una celda por pulsación, tres con Mayús.
  - Las flechas siguen la diagonal de la pantalla.
  - Un nodo nunca se coloca encima de otro.
- **Margen de colisión**: mientras mueves un nodo (ratón o flechas) o cambias su tamaño se ve el área que reserva, con contorno continuo, y la de los nodos cercanos, discontinua y más tenue cuanto más lejos están. Cada margen es el nodo más 1,5 celdas por lado: dos márgenes pueden tocarse pero no solaparse (la regla de 3 celdas libres de `check`). Si un movimiento se bloquea, el margen del nodo y los de los que estorban se ponen en rojo.
- **Tamaño de un nodo**: con el nodo seleccionado aparecen asas cuadradas en sus tres esquinas visibles; arrastra una para cambiar el tamaño (el centro no se mueve).
  - El medio tamaño va de 1 a 4 celdas por eje; una base de datos es un cilindro y cambia los dos a la vez.
  - Si el nuevo tamaño dejaría el nodo a menos de 3 celdas de otro, no se aplica. Los anclajes que quedarían fuera del lado se acercan al borde.
- **Detalles**: doble clic en un nodo (o el botón **Detalles** de la barra inferior, o Intro con el nodo seleccionado) abre un panel a la izquierda con su nombre, tipo, `description`, tono, zona y posición. Con el panel abierto, seleccionar otro nodo lo muestra. Escape o × lo cierran.
  - Las entradas y salidas van en la sección plegable **Conexiones**, cerrada al principio; su cabecera dice cuántas hay. Cada una es un botón que lleva a ese nodo. Si se abre, sigue abierta al pasar a otro nodo.
  - El botón **Borrar** del pie del panel borra el nodo.
- **Borrar**: borrar un proceso borra también lo que tiene dentro. La tecla Supr (o Retroceso) borra el nodo o la flecha seleccionados; también la opción **Borrar** del menú contextual de un nodo, **Borrar conexión** del de una flecha y el botón del panel de detalles. Un nodo se lleva sus flechas. Es un paso de deshacer y la barra inferior lo recuerda («Ctrl+Z lo recupera»).
  - Los nodos de la especificación borrados se apuntan en el diseño (`del`), no en la especificación; **Diseño original** los devuelve todos.
  - Una zona cuyos nodos se han borrado todos deja de dibujarse; si queda alguno, se ajusta a los que quedan.
- **Fijar posición**: el botón que hay junto a la posición en el panel de detalles pone un candado al nodo (se ve en su etiqueta). **Ordenar** no mueve los nodos con candado; a mano se siguen pudiendo arrastrar. El candado se guarda con el diseño y sale de la especificación con `"lock": true`.
- **Menú contextual** (clic derecho, pulsación larga en pantallas táctiles, o la tecla de menú / Mayús+F10 con el foco en la escena):
  - En el fondo: **Añadir objeto** → Fuente, Proceso o Base de datos. Se crea en ese punto, o en el sitio libre más cercano si no cabe, con tamaño 1, tono `neutral` y un nombre como «Proceso 1»; queda seleccionado.
  - Sobre una flecha: **Borrar conexión**.
  - Sobre un objeto: **Nueva conexión** y **Borrar**. Con **Nueva conexión**, desde ese objeto sale una flecha discontinua que sigue al puntero; suéltala o haz clic sobre otro objeto para crear la conexión (se enruta como las demás). Se puede arrastrar sin soltar desde la opción del menú hasta el destino. Soltar en el fondo, Escape o clic derecho la cancelan; si la conexión ya existe, se selecciona.
  - Ambas cosas son un paso de deshacer. Los objetos y conexiones añadidos se guardan en el diseño (navegador, diseños con nombre y exportación JSON), no en la especificación: para conservarlos en el `*.isoflow.json`, cópialos a `nodes` y `edges`.
- **Extremo de una flecha**: el anillo indica que es automático y el disco que está anclado. Arrástralo por el borde del nodo para anclarlo, o hasta otro nodo para reconectar la flecha. Doble clic lo suelta.
- **Cuerpo de una flecha**: arrastrarlo crea un punto de paso. Los puntos se arrastran, y con doble clic se quitan.
- **Ruta automática** (en el panel de una flecha seleccionada) quita sus anclajes y puntos de paso.
- **Deshacer** o Ctrl+Z deshace un cambio; una tanda de pulsaciones de teclado cuenta como un solo cambio.
- **Diseño original** vuelve a la especificación (posiciones, tamaños, candados y nodos borrados).
- Al pasar el ratón por un nodo o una flecha se resaltan sus conexiones y lo demás se atenúa.

## Expandir un proceso (plantas)

Un proceso puede tener nodos dentro (`parent` en la especificación) o recibirlos en el visor. Las etiquetas de los procesos que ya tienen algo dentro llevan una marca de capas.

- **Expandir**: clic derecho sobre el proceso → **Expandir** (es la primera opción), el botón **Expandir** del panel de detalles, o la tecla **E**.
  - Solo hay una cuadrícula, la de todo el diagrama. Al expandir un proceso la cuadrícula entera sube una planta, como una marea, y la cámara sube tras ella con un poco de retraso: la cuadrícula acaba en el mismo sitio de la pantalla y las plantas de abajo se hunden. No aparece otra cuadrícula ni cambia el zoom.
  - Subida, la cuadrícula es una lámina oscura, del tono del fondo, opaca al 95 %. Abarca los nodos de todas las plantas, con borde, un poste fino que baja de cada esquina al suelo (donde queda su contorno) y el número de planta (01, 02…) junto a la esquina izquierda.
  - Los nodos de dentro del proceso están quietos en su planta, centrados sobre él. Los destapa de abajo arriba una máscara que viaja un poco por encima de la cuadrícula; las flechas y las zonas aparecen cuando la máscara pasa por su altura.
  - Sube o baja una planta en unos 0,7 s. Con «reducir movimiento» activado en el sistema, cambia de golpe.
- **Plantas de abajo**: no se mueven ni se vuelven a enrutar.
  - Se ven a través de la cuadrícula, muy apagadas (pasa un 5 %), y no se pueden editar. Cada planta más que queda debajo se ve la mitad que la de encima.
  - Sus etiquetas se apagan lo mismo que sus nodos.
  - Las flechas de fuera siguen llegando al sitio del proceso en el suelo.
- **Dentro de la planta** se edita como en el suelo: mover, cambiar de tamaño, conectar, borrar, **Ordenar** y **Añadir objeto** (lo añadido queda dentro de ese proceso). Un proceso de dentro también se expande. La lámina crece si un nodo se acerca a su borde.
- **Una sola cadena abierta**: suelo › proceso › proceso… Para abrir otro proceso del suelo hay que volver antes al suelo.
- **Teclas E y Q** (como en shapez 2): **E** sube y **Q** baja una planta.
  - **E** entra en el proceso seleccionado o bajo el puntero. Sin ninguno, vuelve al último proceso que se abrió desde esa planta; si no lo hay y solo un proceso tiene algo dentro, entra en ese.
  - No hacen nada mientras se escribe en un campo de texto.
- **Volver abajo**:
  - La tecla **Q**, o Escape (si no hay nada seleccionado ni ningún panel abierto), cierra la planta de arriba.
  - El menú contextual sobre el fondo tiene **Volver a «…»**.
  - El botón **Contraer** del panel de detalles del proceso abierto.
  - Las migas bajo el título (**Suelo › ingest › …**) cierran hasta esa planta.
  - Al cerrar, la cuadrícula baja una planta y el proceso queda seleccionado.
- **Lo que no cambia el diagrama**: abrir y cerrar no es un paso de deshacer ni se guarda. Si se deshace o se carga un diseño en el que ya no está un proceso abierto, su planta se cierra.
- **Pie**: dentro de un proceso, cuenta las rutas de esa planta («Nivel 1 · 3 rutas · 0 puentes»); en el suelo, las del suelo.

## Ordenar (botón «Ordenar»)

Propone otra colocación de los nodos de la planta que se ve (el suelo o el proceso abierto) con las flechas más limpias. Es el mismo motor que `isoflow arrange`: prueba intercambios y desplazamientos, enruta cada intento y se queda con el mejor.

- Mientras busca, la barra inferior dice cuántas disposiciones lleva probadas y hay un botón **Cancelar** (o Escape). Unos segundos en un diagrama de 15–20 nodos.
- Al terminar, la propuesta se ve sobre el diagrama y la barra da el antes y el después: «cruces 2 → 0 · giros 31 → 20 · 12 nodos movidos».
  - **Aplicar** la deja puesta; es un solo paso de **Deshacer** y se guarda como cualquier otro cambio.
  - **Descartar** (o Escape, o Deshacer) vuelve a lo que había.
  - **Probar desde cero** recoloca por capas todo lo que no tenga candado y busca desde ahí. El dibujo puede cambiar mucho; se aplica o se descarta igual.
  - Seguir editando con la propuesta a la vista (mover un nodo, por ejemplo) la da por aceptada.
- Por defecto retoca poco: cada nodo se queda a pocas celdas de donde estaba, para que el diagrama siga siendo reconocible.
- No se mueven los nodos con candado ni los extremos de una flecha con puntos de paso. Los anclajes y los tamaños se conservan.
- Si no encuentra nada mejor, lo dice y no cambia nada.

## Diseños guardados (botón «Diseños»)

- **Guardar con nombre**: con un nombre que ya existe, se sobrescribe ese diseño.
- **Cargar** se puede deshacer; **Borrar** pide confirmación.
- **★ Predeterminado**: marca un diseño (como mucho uno) para que se abra al cargar la página y para que cada cambio se guarde solo en él, medio segundo después. La cabecera muestra «Autoguardado en «…»» y la hora del último guardado.
  - Marcarlo lo carga. Volver a pulsar la estrella lo desmarca.
  - Si se carga otro diseño, se guarda con otro nombre o se importa uno, el autoguardado se pausa (para no sobrescribir el predeterminado) hasta que se vuelva a cargar el predeterminado.
  - Al abrir la página se carga el predeterminado, salvo que la última vez estuviera abierto otro diseño con nombre; lo que hubiera antes se recupera con Deshacer.
  - Se marca con `def: true` en el registro y el diseño abierto se recuerda en `<storageKey>-active-v1`.
- **Copiar JSON**, **Descargar .json** (solo en claude.ai) e **Importar .json** sirven para sacar un diseño de la página o traerlo.

Dónde se guardan los diseños con nombre:
- En un artifact de Claude publicado con las capacidades `db` y `user`, en la cuenta de quien lo abre: solo esa persona los ve, desde cualquier dispositivo. Van a la colección `data/users/<uid>`.
- En cualquier otro caso, o si la cuenta no responde, en el `localStorage` del navegador, con la clave `<storageKey>-saved-v1`.

El estado de trabajo actual se guarda siempre en el navegador (`<storageKey>-layout-v1`), así que al recargar la página se recupera.

El formato de exportación es:
```json
{ "format": "isoflow-layout", "version": 1, "diagram": "<meta.id>", "name": "…", "layout": { "n": { "<id>": [x, z, hx, hz, candado] }, "e": [{ "a", "b", "sp", "tp", "w" }], "add": [{ "id", "kind", "label", "tier", "icon", "p" }], "del": ["<id>"] } }
```
`hx`/`hz` son el medio tamaño de cada nodo y `candado` es 1 si tiene la posición fijada; `add` lista los objetos añadidos desde el menú contextual (su posición va en `n`; `p` es el proceso en el que están, si no están en el suelo; un diseño sin `add` no tiene ninguno), y `del`, los ids de la especificación borrados en el visor (sin `del` no falta ninguno). Los diseños antiguos, con `[x, z]` o `[x, z, hx, hz]`, se siguen leyendo (con el tamaño y el candado de la especificación). Al importar también se acepta un objeto `layout` a secas, con `n` y `e`.

## Animación y accesibilidad

- Las flechas giran con arcos; en un mazo, los arcos son concéntricos. Entran y salen rectas de cada nodo.
- Por cada flecha corren destellos en el sentido del flujo: aclaran las flechas de color y oscurecen las claras (blancas o casi), para que se vean siempre.
- Las etiquetas de los nodos y los nombres de las zonas van sobre un fondo oscuro, legibles sobre la cuadrícula, las flechas y los nodos.
- Con «reducir movimiento» activado en el sistema, desaparecen los destellos y las transiciones de cámara.
- La interfaz tiene botones de al menos 44 px, foco visible y textos en español o inglés según `meta.lang`.

## Depuración

`window.isoflow` expone `spec`, `layout()`, `project(x, z, y)` (punto de la planta activa → coordenadas de pantalla, para simular el puntero en pruebas), `routes` (cada ruta con su planta, sus puntos, sus puentes y si comparte tramos), `open(id)` y `close(k)` (expandir un proceso de la planta activa; dejar `k` plantas abiertas), `floor` (la planta activa: `''` o el id del proceso) y `chain` (los procesos abiertos). Además, `<body>` publica `data-isoflow="ready|error"`, `data-routes`, `data-bridges`, `data-relaxed`, `data-tight` (extremos que giran pegados a un nodo) y `data-unrouted`, que son los que lee `finalize` (suman todas las plantas), y `data-floor`, la planta activa.
