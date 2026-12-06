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
const BLANCO = Color.white(), SUAVE = new Color('#FFFFFF', 0.72), TENUE = new Color('#FFFFFF', 0.5);
const VERDE_OSC = new Color('#173404'), FILA = new Color('#FFFFFF', 0.1);
function icono(st, nombre, tam, color) {
  const s = SFSymbol.named(nombre) || SFSymbol.named('circle');
  s.applyFont(Font.semiboldSystemFont(tam));
  const i = st.addImage(s.image); i.imageSize = new Size(tam, tam); i.tintColor = color; return i;
}
function texto(st, t, font, color, lineas) { const x = st.addText(t); x.font = font; x.textColor = color; if (lineas) x.lineLimit = lineas; return x; }
function fondo(w) {
  const g = new LinearGradient(); g.colors = [new Color('#2B4C85'), new Color('#1F3864'), new Color('#16233B')]; g.locations = [0, 0.45, 1];
  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;
}
function sello(st, tam) { // cuadrito verde con el ícono, como el de la app
  const c = st.addStack(); c.size = new Size(tam, tam); c.cornerRadius = tam * 0.28; c.backgroundColor = VERDE; c.centerAlignContent();
  icono(c, 'hammer.fill', tam * 0.55, VERDE_OSC);
}
function diaTxt() { const d = new Date(); const s = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' }); return s.charAt(0).toUpperCase() + s.slice(1); }

async function widget() {
  const w = new ListWidget(); fondo(w);
  w.url = 'scriptable:///run/' + encodeURIComponent(Script.name());
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  const fam = config.widgetFamily || 'large';
  let datos;
  try { datos = await bajar(); } catch (e) {
    w.setPadding(14, 14, 14, 14); const f = w.addStack(); f.centerAlignContent(); icono(f, 'wifi.exclamationmark', 18, ROJO); f.addSpacer(6);
    texto(f, 'No pude leer tus tareas', Font.semiboldSystemFont(13), BLANCO); w.addSpacer(4);
    texto(w, 'Toca para revisar la conexión', Font.systemFont(11), SUAVE); return w;
  }
  const { pend } = armar(datos.items), venc = pend.filter(x => x.t.fecha && x.t.fecha < hoy()).length;

  if (fam === 'accessoryRectangular') {
    const h = w.addStack(); h.centerAlignContent(); icono(h, 'hammer.fill', 12, Color.white()); h.addSpacer(4);
    texto(h, pend.length ? pend.length + ' pendientes' : 'Todo al día', Font.boldSystemFont(13), Color.white());
    pend.slice(0, 2).forEach(x => texto(w, '○ ' + x.t.txt, Font.systemFont(12), Color.white(), 1));
    return w;
  }
  if (fam === 'accessoryCircular') {
    const c = w.addStack(); c.layoutVertically(); c.centerAlignContent();
    icono(c, 'hammer.fill', 14, Color.white()); texto(c, String(pend.length), Font.boldRoundedSystemFont(20), Color.white()); return w;
  }

  if (fam === 'small') {
    w.setPadding(14, 14, 12, 14);
    const top = w.addStack(); top.centerAlignContent(); sello(top, 26); top.addSpacer();
    if (venc) { const v = top.addStack(); v.backgroundColor = ROJO; v.cornerRadius = 8; v.setPadding(2, 6, 2, 6); texto(v, venc + ' vencida' + (venc > 1 ? 's' : ''), Font.boldSystemFont(10), BLANCO); }
    w.addSpacer(6);
    texto(w, String(pend.length), Font.boldRoundedSystemFont(34), pend.length ? BLANCO : VERDE);
    texto(w, pend.length === 1 ? 'tarea pendiente' : pend.length ? 'tareas pendientes' : 'Todo al día ✓', Font.mediumSystemFont(12), SUAVE);
    w.addSpacer();
    if (pend[0]) { const f = w.addStack(); f.centerAlignContent(); icono(f, 'circle', 10, VERDE); f.addSpacer(5); texto(f, pend[0].t.txt, Font.semiboldSystemFont(12), BLANCO, 1); }
    return w;
  }

  // mediano y grande
  w.setPadding(14, 14, 12, 14);
  const cab = w.addStack(); cab.centerAlignContent(); sello(cab, 30); cab.addSpacer(9);
  const tt = cab.addStack(); tt.layoutVertically();
  texto(tt, 'Pendientes de obra', Font.boldSystemFont(15), BLANCO);
  texto(tt, diaTxt() + (venc ? ' · ' + venc + ' vencida' + (venc > 1 ? 's' : '') : ''), Font.mediumSystemFont(11), venc ? ROJO : SUAVE);
  cab.addSpacer();
  const n = cab.addStack(); n.size = new Size(34, 34); n.cornerRadius = 17; n.backgroundColor = pend.length ? new Color('#FFFFFF', 0.16) : VERDE; n.centerAlignContent();
  texto(n, pend.length ? String(pend.length) : '✓', Font.boldRoundedSystemFont(16), pend.length ? BLANCO : VERDE_OSC);
  w.addSpacer(10);

  if (!pend.length) {
    w.addSpacer();
    const e = w.addStack(); e.centerAlignContent(); e.addSpacer(); icono(e, 'checkmark.seal.fill', 26, VERDE); e.addSpacer(8);
    const et = e.addStack(); et.layoutVertically(); texto(et, 'Todo al día', Font.boldSystemFont(15), BLANCO); texto(et, 'No hay tareas pendientes', Font.systemFont(11), SUAVE); e.addSpacer();
    w.addSpacer();
  }
  const max = fam === 'medium' ? 3 : 7;
  pend.slice(0, max).forEach(x => {
    const vence = x.t.fecha && x.t.fecha < hoy(), esHoy = x.t.fecha === hoy();
    const f = w.addStack(); f.centerAlignContent(); f.backgroundColor = FILA; f.cornerRadius = 10; f.setPadding(fam === 'medium' ? 5 : 7, 9, fam === 'medium' ? 5 : 7, 9);
    icono(f, vence ? 'exclamationmark.circle.fill' : 'circle', 15, vence ? ROJO : VERDE); f.addSpacer(8);
    const col = f.addStack(); col.layoutVertically();
    texto(col, x.t.txt, Font.semiboldSystemFont(13), BLANCO, 1);
    const sub = col.addStack(); sub.centerAlignContent(); icono(sub, 'building.2.fill', 9, TENUE); sub.addSpacer(4);
    texto(sub, x.p.nombre, Font.systemFont(10), SUAVE, 1);
    f.addSpacer(6);
    if (x.t.fecha) {
      const ch = f.addStack(); ch.centerAlignContent(); ch.cornerRadius = 7; ch.setPadding(2, 6, 2, 6);
      ch.backgroundColor = vence ? ROJO : esHoy ? VERDE : new Color('#FFFFFF', 0.14);
      const col2 = vence || esHoy ? (vence ? BLANCO : VERDE_OSC) : SUAVE;
      icono(ch, 'calendar', 9, col2); ch.addSpacer(3);
      texto(ch, esHoy ? 'Hoy' : corta(x.t.fecha), Font.boldSystemFont(10), col2);
    }
    w.addSpacer(fam === 'medium' ? 4 : 6);
  });
  w.addSpacer();
  const pie = w.addStack(); pie.centerAlignContent();
  if (pend.length > max) texto(pie, '+' + (pend.length - max) + ' más', Font.semiboldSystemFont(10), VERDE);
  pie.addSpacer();
  icono(pie, datos.enLinea ? 'arrow.triangle.2.circlepath' : 'wifi.slash', 9, TENUE); pie.addSpacer(3);
  const hh = new Date(); texto(pie, (datos.enLinea ? '' : 'Sin conexión · ') + pad(hh.getHours()) + ':' + pad(hh.getMinutes()), Font.systemFont(9), TENUE);
  return w;
}

// ---------- Lista para marcar (se abre al tocar el widget) ----------
async function lista() {
  const tabla = new UITable(); tabla.showSeparators = true;
  // Abre al instante con la última copia guardada y se pone al día en segundo plano
  let items = fm.fileExists(CACHE) ? JSON.parse(fm.readString(CACHE)) : (await bajar()).items;
  let enviando = 0, cola = Promise.resolve();
  const guardaCache = () => fm.writeString(CACHE, JSON.stringify(items));
  function mezclar(srv) { Object.entries(srv || {}).forEach(([id, v]) => { const l = items[id]; if (!l || (v._t || 0) >= (l._t || 0)) items[id] = v; }); guardaCache(); }
  function enviar(obj, antes) { // cambia en pantalla ya; guarda en Drive por detrás
    items[obj.id] = obj; guardaCache(); pintar(); enviando++;
    cola = cola.then(() => subir([obj])).then(srv => { enviando--; mezclar(srv); if (!enviando) pintar(); })
      .catch(e => { enviando--; if (antes) items[obj.id] = antes; else delete items[obj.id]; guardaCache(); pintar(); avisar(e); });
  }
  function cambiar(t) {
    const h = !t.hecha;
    enviar(Object.assign({}, t, { hecha: h, hechaEl: h ? hoy() : '', _t: Date.now() }), t);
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
    enviar({ id, kind: 'tarea', proy: ps[i].id, txt, fecha: '', hecha: false, hechaEl: '', creado: new Date().toISOString(), _t: Date.now() }, null);
  }
  function fila(x) {
    const r = new UITableRow(); r.height = 60; r.dismissOnSelect = false;
    const vence = !x.t.hecha && x.t.fecha && x.t.fecha < hoy();
    const c = r.addText(x.t.hecha ? '✅' : vence ? '🔴' : '⭕️'); c.widthWeight = 12; c.centerAligned();
    const det = x.t.hecha ? 'Hecha hoy · toca para deshacer' : x.t.fecha ? '📅 ' + (x.t.fecha === hoy() ? 'Hoy' : corta(x.t.fecha)) + (vence ? ' · vencida' : '') : 'Sin fecha';
    const t = r.addText(x.t.txt, det);
    t.widthWeight = 88; t.titleFont = Font.semiboldSystemFont(16); t.subtitleFont = Font.systemFont(12);
    if (x.t.hecha) t.titleColor = Color.gray();
    if (vence) t.subtitleColor = ROJO;
    r.onSelect = () => cambiar(x.t);
    tabla.addRow(r);
  }
  function grupo(p, n) {
    const g = new UITableRow(); g.height = 46; g.backgroundColor = Color.dynamic(new Color('#E6EEF9'), new Color('#22335A'));
    const t = g.addText('🏗️  ' + p.nombre, (p.empresa || '') + (p.estado ? ' · ' + p.estado : '') + ' · ' + n + (n === 1 ? ' pendiente' : ' pendientes'));
    t.titleFont = Font.boldSystemFont(14); t.subtitleFont = Font.systemFont(11);
    t.titleColor = Color.dynamic(AZUL, new Color('#C9D8F2')); tabla.addRow(g);
  }
  function pintar() {
    tabla.removeAllRows();
    const { contratos, pend, hechasHoy } = armar(items);
    const h = new UITableRow(); h.height = 78; h.backgroundColor = AZUL;
    const ht = h.addText('🔨  Pendientes de obra', pend.length ? pend.length + (pend.length === 1 ? ' tarea' : ' tareas') + ' · toca una para marcarla' : 'Todo al día ✓');
    ht.titleFont = Font.boldSystemFont(20); ht.titleColor = Color.white(); ht.subtitleColor = new Color('#B5D4F4'); ht.subtitleFont = Font.systemFont(13);
    tabla.addRow(h);
    if (!pend.length) { const v = new UITableRow(); v.height = 70; const vt = v.addText('🎉  No tienes tareas pendientes'); vt.titleFont = Font.mediumSystemFont(16); tabla.addRow(v); }
    const porC = new Map(); pend.forEach(x => { if (!porC.has(x.p.id)) porC.set(x.p.id, []); porC.get(x.p.id).push(x); });
    porC.forEach(l => { grupo(l[0].p, l.length); l.forEach(fila); });
    if (hechasHoy.length) { const s = new UITableRow(); s.height = 40; const st = s.addText('✅  Hechas hoy'); st.titleFont = Font.boldSystemFont(14); st.titleColor = Color.gray(); tabla.addRow(s); hechasHoy.forEach(fila); }
    const add = new UITableRow(); add.height = 56; add.dismissOnSelect = false;
    const at = add.addText('➕  Agregar tarea'); at.titleColor = Color.dynamic(AZUL, new Color('#97C459')); at.titleFont = Font.boldSystemFont(16);
    add.onSelect = () => { agregar(contratos).catch(e => avisar(e)); };
    tabla.addRow(add);
    tabla.reload();
  }
  async function avisar(e) { const a = new Alert(); a.title = 'No se pudo guardar'; a.message = 'Revisa la conexión e inténtalo otra vez.\n' + (e && e.message || ''); a.addAction('OK'); await a.present(); }
  pintar();
  bajar().then(d => { if (!enviando && d.enLinea) { mezclar(d.items); pintar(); } }).catch(() => {});
  await tabla.present(false);
  await cola; // termina de guardar antes de cerrar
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
