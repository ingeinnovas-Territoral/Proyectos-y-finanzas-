/**
 * Mis finanzas · sincronización con Google Drive
 * Guarda los datos de la app (gastos, contratos, tareas…) en un archivo de tu Google Drive,
 * para que el iPhone, el iPad y el widget vean lo mismo.
 *
 * 1. Cambia CLAVE por una palabra larga que solo tú sepas (sin espacios).
 * 2. Implementar › Nueva implementación › Aplicación web
 *    Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario
 * 3. Copia la URL que termina en /exec y agrégale ?k=TU_CLAVE al final.
 *    Ese enlace completo es el que pegas en la app y en el widget.
 */
const CLAVE = 'PON_AQUI_TU_CLAVE';
const ARCHIVO = 'Mis finanzas - datos (no borrar).json';
const DIAS_BORRADOS = 120; // cuánto tiempo se recuerdan las cosas que borraste

function archivo_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('archivoId');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) {} }
  const it = DriveApp.getFilesByName(ARCHIVO);
  const f = it.hasNext() ? it.next() : DriveApp.createFile(ARCHIVO, '{"items":{}}', 'application/json');
  props.setProperty('archivoId', f.getId());
  return f;
}
function leer_() {
  try { const d = JSON.parse(archivo_().getBlob().getDataAsString()); if (d && d.items) return d; } catch (e) {}
  return { items: {} };
}
function salida_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.k !== CLAVE) return salida_({ error: 'clave' });
  return salida_({ items: leer_().items, ahora: Date.now() });
}

function doPost(e) {
  if (!e || !e.parameter || e.parameter.k !== CLAVE) return salida_({ error: 'clave' });
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return salida_({ error: 'json' }); }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = leer_();
    (b.items || []).forEach(function (x) {
      if (!x || !x.id) return;
      const v = d.items[x.id];
      if (!v || (x._t || 0) > (v._t || 0)) d.items[x.id] = x;
    });
    const limite = Date.now() - DIAS_BORRADOS * 864e5;
    Object.keys(d.items).forEach(function (id) {
      const v = d.items[id];
      if (v && v._del && (v._t || 0) < limite) delete d.items[id];
    });
    archivo_().setContent(JSON.stringify(d));
    return salida_({ items: d.items, ahora: Date.now() });
  } finally {
    lock.releaseLock();
  }
}
