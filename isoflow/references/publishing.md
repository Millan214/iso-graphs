# Publicar como artifact de Claude

El HTML que genera `build` o `finalize` sin `--inline-three` ya cumple la política de contenido de los artifacts: Three.js viene de cdnjs y la fuente de Google Fonts.

1. Si existe la herramienta `guide` del servidor de artifacts, léela (tema `pages`) antes de la primera publicación de la sesión.
2. Para que los diseños se guarden en la cuenta de cada persona, declara antes de publicar las capacidades `{"db": {}, "user": {}, "downloads": true}` (con `declare_capabilities` o la que indique el servidor).
   - Sin ellas la página funciona igual, pero los diseños se guardan solo en el navegador y no aparece «Descargar .json».
   - Las reglas de la base de datos deben dejar que cada usuario lea y escriba únicamente `data/users/<su uid>`.
3. Publica el archivo con `publish_files` (`index.html` ← el HTML generado), con un título corto y el icono `diagram` o `map`.
4. Para republicar, genera de nuevo con la misma especificación (y la misma `meta.storageKey`) y publica sobre el mismo artifact, con `base_version`.

Una página que usa base de datos no recibe captura automática para su tarjeta. Díselo al usuario una vez: puede poner una imagen desde el menú Compartir, por ejemplo la captura que genera `finalize --png`.

Fuera de Claude basta con abrir el HTML. Para usarlo sin conexión, genera con `--inline-three`; la fuente cae a `system-ui`.
