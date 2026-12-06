// Widget "Tareas de obra" para Scriptable (iPhone y iPad)
// Muestra las tareas pendientes de tus contratos activos de la app Mis finanzas.
// Al tocar el widget se abre la lista: toca una tarea para marcarla hecha (o pendiente otra vez).
//
// Pega aquí el mismo enlace de sincronización que pusiste en la app (termina en ?k=TU_CLAVE):
const ENLACE = 'PEGA_AQUI_TU_ENLACE';

const ACTIVOS = ['Prospecto', 'En formulación', 'Propuesta enviada', 'Adjudicado', 'En ejecución'];
const AZUL = new Color('#1F3864'), VERDE = new Color('#97C459'), ROJO = new Color('#FF7A70');
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), 'tareas-obra-cache.json');

const pad = n => String(n).padStart(2, '0');
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const corta = f => f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '';

async function bajar() {
  try {
    const r = new Request(ENLACE); r.timeoutInterval = 20;
    const d = await r.loadJSON();
    if (!d || d.error || !d.items) throw new Error(d && d.error || 'sin datos');
    fm.writeString(CACHE, JSON.stringify(d.items));
    return { items: d.items, enLinea: true };
  } catch (e) {
    if (fm.fileExists(CACHE)) return { items: JSON.parse(fm.readString(CACHE)), enLinea: false };
    throw e;
  }
}
async function subir(lista) {
  const r = new Request(ENLACE); r.method = 'POST'; r.timeoutInterval = 20;
  r.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
  r.body = JSON.stringify({ items: lista });
  const d = await r.loadJSON();
  if (!d || d.error || !d.items) throw new Error(d && d.error || 'no se pudo guardar');
  fm.writeString(CACHE, JSON.stringify(d.items));
  return d.items;
}
function armar(items) {
  const vals = Object.values(items).filter(x => x && !x._del);
  const contratos = new Map(vals.filter(x => x.kind === 'proy' && ACTIVOS.includes(x.estado)).map(p => [p.id, p]));
  const tareas = vals.filter(t => t.kind === 'tarea' && contratos.has(t.proy))
    .map(t => ({ t, p: contratos.get(t.proy) }))
    .sort((a, b) => ((a.t.fecha || '9') + (a.t.creado || '')).localeCompare((b.t.fecha || '9') + (b.t.creado || '')));
  return { contratos, pend: tareas.filter(x => !x.t.hecha), hechasHoy: tareas.filter(x => x.t.hecha && x.t.hechaEl === hoy()) };
}

// ---------- Widget ----------
async function widget() {
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(new Color('#FFFFFF'), new Color('#141E33'));
  w.setPadding(12, 14, 12, 14);
  w.url = 'scriptable:///run/' + encodeURIComponent(Script.name());
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  const txt = Color.dynamic(new Color('#16233B'), new Color('#E7ECF5'));
  const gris = Color.dynamic(new Color('#6B778C'), new Color('#9AA6BD'));
  let datos;
  try { datos = await bajar(); } catch (e) {
    const t = w.addText('No pude leer tus tareas. Abre el widget para revisar el enlace.'); t.font = Font.systemFont(12); t.textColor = gris; return w;
  }
  const { pend } = armar(datos.items);
  const fam = config.widgetFamily || 'large';
  const max = { small: 3, medium: 4, large: 11, extraLarge: 11, accessoryRectangular: 2 }[fam] || 4;

  if (fam === 'accessoryRectangular') {
    const h = w.addText(pend.length ? pend.length + ' pendientes' : 'Todo al día ✓'); h.font = Font.boldSystemFont(13);
    pend.slice(0, 2).forEach(x => { const l = w.addText('○ ' + x.t.txt); l.font = Font.systemFont(12); l.lineLimit = 1; });
    return w;
  }

  const cab = w.addStack(); cab.centerAlignContent();
  const ti = cab.addText('Pendientes'); ti.font = Font.boldSystemFont(fam === 'small' ? 14 : 16); ti.textColor = txt;
  cab.addSpacer();
  const n = cab.addText(String(pend.length)); n.font = Font.boldSystemFont(14); n.textColor = pend.length ? AZUL : VERDE;
  w.addSpacer(6);

  if (!pend.length) {
    const t = w.addText('Todo al día ✓'); t.font = Font.mediumSystemFont(14); t.textColor = VERDE;
  }
  pend.slice(0, max).forEach(x => {
    const fila = w.addStack(); fila.layoutHorizontally(); fila.spacing = 6;
    const c = fila.addText('○'); c.font = Font.systemFont(13); c.textColor = AZUL;
    const col = fila.addStack(); col.layoutVertically();
    const t = col.addText(x.t.txt); t.font = Font.mediumSystemFont(13); t.textColor = txt; t.lineLimit = 1;
    if (fam !== 'small') { const s = col.addText(x.p.nombre); s.font = Font.systemFont(11); s.textColor = gris; s.lineLimit = 1; }
    if (x.t.fecha && fam !== 'small') {
      fila.addSpacer();
      const f = fila.addText(x.t.fecha === hoy() ? 'Hoy' : corta(x.t.fecha)); f.font = Font.boldSystemFont(11);
      f.textColor = x.t.fecha <= hoy() ? ROJO : gris;
    }
    w.addSpacer(fam === 'small' ? 3 : 5);
  });
  if (pend.length > max) { const m = w.addText('y ' + (pend.length - max) + ' más…'); m.font = Font.systemFont(11); m.textColor = gris; }
  w.addSpacer();
  if (!datos.enLinea) { const o = w.addText('Sin conexión · última copia'); o.font = Font.systemFont(9); o.textColor = gris; }
  return w;
}

// ---------- Lista para marcar (se abre al tocar el widget) ----------
async function lista() {
  const tabla = new UITable(); tabla.showSeparators = true;
  let items = (await bajar()).items;

  async function cambiar(t) {
    const h = !t.hecha;
    const nuevo = Object.assign({}, t, { hecha: h, hechaEl: h ? hoy() : '', _t: Date.now() });
    items = await subir([nuevo]);
    pintar();
  }
  async function agregar(contratos) {
    const ps = [...contratos.values()];
    if (!ps.length) { const a = new Alert(); a.message = 'No tienes contratos activos en la app.'; a.addAction('OK'); await a.present(); return; }
    const a = new Alert(); a.title = 'Nueva tarea'; a.addTextField('¿Qué hay que hacer?'); a.addAction('Siguiente'); a.addCancelAction('Cancelar');
    if (await a.present() === -1) return;
    const txt = a.textFieldValue(0).trim(); if (!txt) return;
    const b = new Alert(); b.title = '¿De qué contrato?'; ps.forEach(p => b.addAction(p.nombre)); b.addCancelAction('Cancelar');
    const i = await b.presentSheet(); if (i === -1) return;
    const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    items = await subir([{ id, kind: 'tarea', proy: ps[i].id, txt, fecha: '', hecha: false, hechaEl: '', creado: new Date().toISOString(), _t: Date.now() }]);
    pintar();
  }
  function fila(x) {
    const r = new UITableRow(); r.height = 58; r.dismissOnSelect = false;
    const c = r.addText(x.t.hecha ? '✅' : '⬜️'); c.widthWeight = 12;
    const t = r.addText(x.t.txt, x.p.nombre + (x.t.fecha && !x.t.hecha ? ' · ' + (x.t.fecha === hoy() ? 'hoy' : corta(x.t.fecha)) : ''));
    t.widthWeight = 88; t.titleFont = Font.mediumSystemFont(16); t.subtitleFont = Font.systemFont(12);
    if (x.t.hecha) t.titleColor = Color.gray();
    if (!x.t.hecha && x.t.fecha && x.t.fecha <= hoy()) t.subtitleColor = ROJO;
    r.onSelect = () => { cambiar(x.t).catch(e => avisar(e)); };
    tabla.addRow(r);
  }
  function pintar() {
    tabla.removeAllRows();
    const { contratos, pend, hechasHoy } = armar(items);
    const h = new UITableRow(); h.isHeader = true; h.addText('Pendientes (' + pend.length + ')', 'Toca una tarea para marcarla'); h.height = 60; tabla.addRow(h);
    if (!pend.length) { const v = new UITableRow(); v.addText('Todo al día ✓'); tabla.addRow(v); }
    pend.forEach(fila);
    if (hechasHoy.length) { const s = new UITableRow(); s.isHeader = true; s.addText('Hechas hoy'); tabla.addRow(s); hechasHoy.forEach(fila); }
    const add = new UITableRow(); add.height = 54; add.dismissOnSelect = false;
    const at = add.addText('＋ Agregar tarea'); at.titleColor = AZUL; at.titleFont = Font.boldSystemFont(16);
    add.onSelect = () => { agregar(contratos).catch(e => avisar(e)); };
    tabla.addRow(add);
    tabla.reload();
  }
  async function avisar(e) { const a = new Alert(); a.title = 'No se pudo guardar'; a.message = 'Revisa la conexión e inténtalo otra vez.\n' + (e && e.message || ''); a.addAction('OK'); await a.present(); }
  pintar();
  await tabla.present(false);
}

if (ENLACE.indexOf('script.google') < 0) {
  const a = new Alert(); a.title = 'Falta el enlace'; a.message = 'Abre este script y pega tu enlace de sincronización en la línea ENLACE.'; a.addAction('OK');
  if (config.runsInWidget) { const w = new ListWidget(); w.addText('Falta el enlace de sincronización'); Script.setWidget(w); } else await a.present();
} else if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(await widget());
} else {
  await lista();
}
Script.complete();
