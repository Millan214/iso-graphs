// Textos de la interfaz del visor. Para añadir un idioma, copia un bloque completo y tradúcelo;
// spec.mjs acepta los idiomas que haya aquí.
export const STRINGS = {
  es: {
    stageLabel: 'Diagrama de flujo de datos isométrico editable. Arrastra el fondo para desplazar, la rueda para zoom, y los nodos o flechas para editarlos.',
    iso: 'Isométrica', top: 'Superior', reset: 'Restablecer', undo: 'Deshacer', original: 'Diseño original', layouts: 'Diseños',
    layoutsTitle: 'Diseños guardados', close: 'Cerrar', layoutName: 'Nombre del diseño', save: 'Guardar',
    whereLocal: 'Se guardan en este navegador.', whereAccount: 'Se guardan en tu cuenta; solo tú los ves.',
    whereFallback: 'Tu cuenta no está disponible ahora: se guardan en este navegador.',
    download: 'Descargar .json', copy: 'Copiar JSON', import: 'Importar .json', autoRoute: 'Ruta automática',
    footer: 'Arrastra un nodo para moverlo (o selecciónalo y usa las flechas del teclado), el extremo de una flecha para anclarlo y su línea para desviarla · doble clic suelta un punto · Ctrl+Z deshace',
    error: 'No se pudo iniciar la escena 3D (WebGL o Three.js no disponible).',
    routes: 'rutas', bridges: 'puentes', relaxed: 'sin hueco libre', unrouted: 'sin ruta',
    nodeHint: 'flechas del teclado para moverlo (Mayús: ×3)',
    empty: 'Aún no hay diseños guardados.', load: 'Cargar', del: 'Borrar', sure: '¿Seguro?',
    loaded: 'Cargado: ', deleted: 'Borrado: ', delFail: 'No se pudo borrar', nameNeeded: 'Escribe un nombre para el diseño.',
    saved: 'Guardado: ', updated: 'Actualizado: ', quota: 'No queda espacio para más diseños: borra alguno.', saveFail: 'No se pudo guardar',
    localFail: 'No se pudo guardar en este navegador.', noClip: 'Este navegador no deja copiar.', copied: 'JSON copiado al portapapeles.',
    copyFail: 'No se pudo copiar.', fileSaved: 'Archivo guardado.', dlCancel: 'Descarga cancelada.', dlRate: 'Espera un momento y vuelve a intentarlo.',
    dlUnavail: 'Aquí no se pueden descargar archivos; usa «Copiar JSON».', badFile: 'El archivo no es un diseño de este diagrama.',
    imported: 'Importado: {name} (guárdalo si quieres conservarlo).', readFail: 'No se pudo leer el archivo JSON.',
    loading: 'Cargando diseños…', slow: 'Todavía no se pueden leer tus diseños.', defaultName: 'diseño'
  },
  en: {
    stageLabel: 'Editable isometric data-flow diagram. Drag the background to pan, use the wheel to zoom, and drag nodes or arrows to edit them.',
    iso: 'Isometric', top: 'Top', reset: 'Reset view', undo: 'Undo', original: 'Original layout', layouts: 'Layouts',
    layoutsTitle: 'Saved layouts', close: 'Close', layoutName: 'Layout name', save: 'Save',
    whereLocal: 'Saved in this browser.', whereAccount: 'Saved to your account; only you can see them.',
    whereFallback: 'Your account is not available right now: saving in this browser.',
    download: 'Download .json', copy: 'Copy JSON', import: 'Import .json', autoRoute: 'Automatic route',
    footer: 'Drag a node to move it (or select it and use the arrow keys), an arrow end to anchor it and its line to bend it · double-click releases a point · Ctrl+Z undoes',
    error: 'The 3D scene could not start (WebGL or Three.js unavailable).',
    routes: 'routes', bridges: 'bridges', relaxed: 'without a free lane', unrouted: 'unrouted',
    nodeHint: 'arrow keys move it (Shift: ×3)',
    empty: 'No saved layouts yet.', load: 'Load', del: 'Delete', sure: 'Sure?',
    loaded: 'Loaded: ', deleted: 'Deleted: ', delFail: 'Could not delete', nameNeeded: 'Type a name for the layout.',
    saved: 'Saved: ', updated: 'Updated: ', quota: 'No room for more layouts: delete one.', saveFail: 'Could not save',
    localFail: 'Could not save in this browser.', noClip: 'This browser cannot copy.', copied: 'JSON copied to the clipboard.',
    copyFail: 'Could not copy.', fileSaved: 'File saved.', dlCancel: 'Download cancelled.', dlRate: 'Wait a moment and try again.',
    dlUnavail: 'Files cannot be downloaded here; use “Copy JSON”.', badFile: 'This file is not a layout of this diagram.',
    imported: 'Imported: {name} (save it to keep it).', readFail: 'Could not read the JSON file.',
    loading: 'Loading layouts…', slow: 'Your layouts cannot be read yet.', defaultName: 'layout'
  }
};
