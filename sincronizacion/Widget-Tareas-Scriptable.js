// Widget "Mis pendientes" para Scriptable (iPhone y iPad)
// Muestra todo lo que tienes por hacer en la app Mis finanzas:
//   • tareas de tus contratos activos       • anticipos por cobrar
//   • clientes a los que debes llamar        • recordatorios que creaste en la app
//   • y tus contratos activos (aunque no tengan pendientes)
// Además te manda un resumen cada mañana y un aviso el día en que vence cada tarea.
// Al tocar el widget se abre la lista: toca un pendiente para marcarlo o actuar.
//
// Pega aquí el mismo enlace de sincronización que pusiste en la app (termina en ?k=TU_CLAVE):
const ENLACE = 'PEGA_AQUI_TU_ENLACE';
const HORA_RESUMEN = 7, MIN_RESUMEN = 0;   // resumen diario (24 h)
const HORA_AVISO = 8;                      // aviso el día en que vence una tarea
const DIAS_LLAMAR = 7;                     // a partir de cuántos días sin contacto un cliente sale en rojo

const ACTIVOS = ['Prospecto', 'En formulación', 'Propuesta enviada', 'Adjudicado', 'En ejecución'];
const ABIERTA = ['Esperando respuesta', 'En negociación'];
const AZUL = new Color('#1F3864'), VERDE = new Color('#97C459'), ROJO = new Color('#FF7A70'), AMBAR = new Color('#FAC775'), CELESTE = new Color('#7FB2F0');
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), 'tareas-obra-cache.json');
const AVISOS = fm.joinPath(fm.documentsDirectory(), 'tareas-obra-avisos.json');

const pad = n => String(n).padStart(2, '0');
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const corta = f => f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '';
const plata = v => v >= 1e6 ? '$' + (Math.round(v / 1e5) / 10).toString().replace('.', ',') + ' M' : '$' + Math.round((v || 0) / 1e3) + ' mil';
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const dias = f => f ? Math.max(0, Math.round((new Date(hoy() + 'T12:00') - new Date(f + 'T12:00')) / 864e5)) : 0;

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

// ---------- Todo lo pendiente, en una sola lista ----------
// Cada pendiente: { tipo, txt, sub, fecha, hora, urg (0 vencido · 1 hoy · 2 próximo · 3 sin fecha · 4 info), ... }
function armar(items) {
  const vals = Object.values(items).filter(x => x && !x._del), h = hoy();
  const contratos = vals.filter(x => x.kind === 'proy' && ACTIVOS.includes(x.estado));
  const cps = new Map(contratos.map(p => [p.id, p]));
  const urgDe = f => !f ? 3 : f < h ? 0 : f === h ? 1 : 2;
  const L = [];
  // Tareas
  vals.filter(t => t.kind === 'tarea' && cps.has(t.proy)).forEach(t => {
    const p = cps.get(t.proy);
    if (!t.hecha) L.push({ tipo: 'tarea', t, p, txt: t.txt, sub: p.nombre, fecha: t.fecha || '', urg: urgDe(t.fecha) });
    else if (t.hechaEl === h) L.push({ tipo: 'hecha', t, p, txt: t.txt, sub: p.nombre, fecha: '', urg: 9 });
  });
  // Anticipos por cobrar
  contratos.filter(p => (p.estado === 'Adjudicado' || p.estado === 'En ejecución') && p.ant > 0 && !p.antRec).forEach(p => {
    const v = Math.round((p.valor || 0) * p.ant / 100);
    L.push({ tipo: 'anticipo', p, txt: 'Cobrar anticipo ' + plata(v), sub: p.nombre, fecha: '', urg: 3, valor: v });
  });
  // Clientes pensando una cotización
  vals.filter(c => c.kind === 'cli' && ABIERTA.includes(c.estado)).forEach(c => {
    const n = dias(c.ultimo || c.enviada);
    L.push({ tipo: 'cliente', c, txt: 'Llamar a ' + (c.cliente || 'cliente'), sub: (c.que ? c.que + ' · ' : '') + (c.valor ? plata(c.valor) + ' · ' : '') + (c.ultimo ? 'último contacto hace ' : 'enviada hace ') + plural(n, 'día', 'días'), fecha: '', urg: n >= DIAS_LLAMAR ? 0 : 3, dias: n });
  });
  // Recordatorios creados en la app (hoy en adelante)
  vals.filter(x => (x.kind === 'proy' && ACTIVOS.includes(x.estado)) || (x.kind === 'cli' && ABIERTA.includes(x.estado))).forEach(x => {
    (x.recs || []).filter(r => r.fecha >= h).forEach(r => {
      L.push({ tipo: 'recordatorio', r, x, txt: r.texto || 'Recordatorio', sub: x.kind === 'cli' ? x.cliente : x.nombre, fecha: r.fecha, hora: r.hora || '', urg: urgDe(r.fecha) });
    });
  });
  const pend = L.filter(x => x.tipo !== 'hecha')
    .sort((a, b) => (a.urg - b.urg) || (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')) || ((b.dias || 0) - (a.dias || 0)));
  const hechas = L.filter(x => x.tipo === 'hecha');
  const venc = pend.filter(x => x.urg === 0).length, deHoy = pend.filter(x => x.urg === 1).length;
  return { pend, hechas, contratos, cps, venc, deHoy };
}

const ICONO = { tarea: 'circle', anticipo: 'banknote.fill', cliente: 'phone.fill', recordatorio: 'bell.fill' };
const EMOJI = { tarea: '⭕️', anticipo: '💰', cliente: '📞', recordatorio: '🔔', hecha: '✅' };

// ---------- Recordatorios en el teléfono ----------
async function programarAvisos(items) {
  try {
    const { pend, venc, deHoy } = armar(items);
    let viejos = []; try { viejos = JSON.parse(fm.readString(AVISOS)); } catch (e) {}
    if (viejos.length) Notification.removePending(viejos);
    const ids = [], abrir = 'scriptable:///run/' + encodeURIComponent(Script.name());
    const r = new Notification(); r.identifier = 'mf-resumen'; r.threadIdentifier = 'mis-pendientes'; r.openURL = abrir;
    r.title = '🔨 Tus pendientes de hoy';
    r.body = !pend.length ? 'Todo al día ✓' :
      plural(pend.length, 'pendiente', 'pendientes') + (venc ? ' · ' + plural(venc, 'atrasado', 'atrasados') : '') + (deHoy ? ' · ' + deHoy + ' para hoy' : '') + '\n' +
      pend.slice(0, 4).map(x => EMOJI[x.tipo] + ' ' + x.txt).join('\n');
    r.setDailyTrigger(HORA_RESUMEN, MIN_RESUMEN, true); await r.schedule(); ids.push(r.identifier);
    const ahora = new Date();
    for (const x of pend) {
      if (x.tipo !== 'tarea' || !x.fecha) continue; // los recordatorios de la app ya avisan por Google Calendar
      const [y, m, d] = x.fecha.split('-').map(Number), cuando = new Date(y, m - 1, d, HORA_AVISO, 0);
      if (cuando <= ahora) continue;
      const n = new Notification(); n.identifier = 'mf-t-' + x.t.id; n.threadIdentifier = 'mis-pendientes'; n.openURL = abrir;
      n.title = '📅 Hoy vence: ' + x.txt; n.body = '🏗️ ' + x.sub;
      n.setTriggerDate(cuando); await n.schedule(); ids.push(n.identifier);
    }
    fm.writeString(AVISOS, JSON.stringify(ids));
  } catch (e) { /* si iOS no deja programar avisos, el widget sigue funcionando */ }
}

// ---------- Widget ----------
const BLANCO = Color.white(), SUAVE = new Color('#FFFFFF', 0.72), TENUE = new Color('#FFFFFF', 0.5);
const VERDE_OSC = new Color('#173404'), FILA = new Color('#FFFFFF', 0.1);
const COLOR_TIPO = { tarea: VERDE, anticipo: AMBAR, cliente: CELESTE, recordatorio: AMBAR };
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
function sello(st, tam) {
  const c = st.addStack(); c.size = new Size(tam, tam); c.cornerRadius = tam * 0.28; c.backgroundColor = VERDE; c.centerAlignContent();
  icono(c, 'hammer.fill', tam * 0.55, VERDE_OSC);
}
function chip(st, txt, fondoC, colorT, sim) {
  const ch = st.addStack(); ch.centerAlignContent(); ch.cornerRadius = 7; ch.setPadding(2, 6, 2, 6); ch.backgroundColor = fondoC;
  if (sim) { icono(ch, sim, 9, colorT); ch.addSpacer(3); }
  texto(ch, txt, Font.boldSystemFont(10), colorT); return ch;
}
function diaTxt() { const d = new Date(); const s = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' }); return s.charAt(0).toUpperCase() + s.slice(1); }

async function widget() {
  const w = new ListWidget(); fondo(w);
  w.url = 'scriptable:///run/' + encodeURIComponent(Script.name());
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  const fam = config.widgetFamily || 'large';
  let datos;
  try { datos = await bajar(); } catch (e) {
    w.setPadding(14, 14, 14, 14); const f = w.addStack(); f.centerAlignContent(); icono(f, 'wifi.exclamationmark', 18, ROJO); f.addSpacer(6);
    texto(f, 'No pude leer tus pendientes', Font.semiboldSystemFont(13), BLANCO); w.addSpacer(4);
    texto(w, 'Toca para revisar la conexión', Font.systemFont(11), SUAVE); return w;
  }
  await programarAvisos(datos.items);
  const { pend, contratos, venc } = armar(datos.items);

  if (fam === 'accessoryRectangular') {
    const h = w.addStack(); h.centerAlignContent(); icono(h, 'hammer.fill', 12, BLANCO); h.addSpacer(4);
    texto(h, pend.length ? plural(pend.length, 'pendiente', 'pendientes') : 'Todo al día', Font.boldSystemFont(13), BLANCO);
    pend.slice(0, 2).forEach(x => texto(w, EMOJI[x.tipo] + ' ' + x.txt, Font.systemFont(12), BLANCO, 1));
    return w;
  }
  if (fam === 'accessoryCircular') {
    const c = w.addStack(); c.layoutVertically(); c.centerAlignContent();
    icono(c, 'hammer.fill', 14, BLANCO); texto(c, String(pend.length), Font.boldRoundedSystemFont(20), BLANCO); return w;
  }

  if (fam === 'small') {
    w.setPadding(14, 14, 12, 14);
    const top = w.addStack(); top.centerAlignContent(); sello(top, 26); top.addSpacer();
    if (venc) chip(top, plural(venc, 'atrasado', 'atrasados'), ROJO, BLANCO);
    w.addSpacer(6);
    texto(w, String(pend.length), Font.boldRoundedSystemFont(34), pend.length ? BLANCO : VERDE);
    texto(w, pend.length ? 'pendientes · ' + plural(contratos.length, 'contrato', 'contratos') : 'Todo al día ✓', Font.mediumSystemFont(11), SUAVE, 1);
    w.addSpacer();
    if (pend[0]) { const f = w.addStack(); f.centerAlignContent(); icono(f, ICONO[pend[0].tipo], 10, pend[0].urg === 0 ? ROJO : COLOR_TIPO[pend[0].tipo]); f.addSpacer(5); texto(f, pend[0].txt, Font.semiboldSystemFont(12), BLANCO, 1); }
    return w;
  }

  // mediano y grande
  w.setPadding(14, 14, 12, 14);
  const cab = w.addStack(); cab.centerAlignContent(); sello(cab, 30); cab.addSpacer(9);
  const tt = cab.addStack(); tt.layoutVertically();
  texto(tt, 'Mis pendientes', Font.boldSystemFont(15), BLANCO);
  texto(tt, diaTxt() + ' · ' + plural(contratos.length, 'contrato', 'contratos') + (venc ? ' · ' + plural(venc, 'atrasado', 'atrasados') : ''), Font.mediumSystemFont(11), venc ? ROJO : SUAVE, 1);
  cab.addSpacer();
  const n = cab.addStack(); n.size = new Size(34, 34); n.cornerRadius = 17; n.backgroundColor = pend.length ? new Color('#FFFFFF', 0.16) : VERDE; n.centerAlignContent();
  texto(n, pend.length ? String(pend.length) : '✓', Font.boldRoundedSystemFont(16), pend.length ? BLANCO : VERDE_OSC);
  w.addSpacer(10);

  // Si sobra espacio, se muestran también los contratos activos sin pendientes
  const max = fam === 'medium' ? 3 : 7;
  const conPend = new Set(pend.filter(x => x.p).map(x => x.p.id));
  const filas = pend.slice(0, max).concat(pend.length < max ? contratos.filter(p => !conPend.has(p.id)).slice(0, max - pend.length).map(p => ({ tipo: 'contrato', p, txt: p.nombre, sub: p.estado + ' · sin pendientes', urg: 4 })) : []);
  if (!filas.length) {
    w.addSpacer();
    const e = w.addStack(); e.centerAlignContent(); e.addSpacer(); icono(e, 'checkmark.seal.fill', 26, VERDE); e.addSpacer(8);
    const et = e.addStack(); et.layoutVertically(); texto(et, 'Todo al día', Font.boldSystemFont(15), BLANCO); texto(et, 'No tienes pendientes', Font.systemFont(11), SUAVE); e.addSpacer();
    w.addSpacer();
  }
  filas.forEach(x => {
    const f = w.addStack(); f.centerAlignContent(); f.backgroundColor = FILA; f.cornerRadius = 10; f.setPadding(fam === 'medium' ? 5 : 6, 9, fam === 'medium' ? 5 : 6, 9);
    const atras = x.urg === 0;
    icono(f, x.tipo === 'contrato' ? 'building.2.fill' : atras && x.tipo === 'tarea' ? 'exclamationmark.circle.fill' : ICONO[x.tipo], 14, x.tipo === 'contrato' ? TENUE : atras ? ROJO : COLOR_TIPO[x.tipo]);
    f.addSpacer(8);
    const col = f.addStack(); col.layoutVertically();
    texto(col, x.txt, Font.semiboldSystemFont(13), x.tipo === 'contrato' ? SUAVE : BLANCO, 1);
    texto(col, (x.tipo === 'contrato' ? '' : x.tipo === 'cliente' ? '' : '🏗️ ') + x.sub, Font.systemFont(10), SUAVE, 1);
    f.addSpacer(6);
    if (x.fecha) {
      const esHoy = x.urg === 1;
      chip(f, esHoy ? (x.hora || 'Hoy') : corta(x.fecha), atras ? ROJO : esHoy ? VERDE : new Color('#FFFFFF', 0.14), atras ? BLANCO : esHoy ? VERDE_OSC : SUAVE, x.tipo === 'recordatorio' ? 'bell' : 'calendar');
    } else if (x.tipo === 'cliente') chip(f, x.dias + ' d', atras ? ROJO : new Color('#FFFFFF', 0.14), atras ? BLANCO : SUAVE, 'clock');
    w.addSpacer(fam === 'medium' ? 4 : 5);
  });
  w.addSpacer();
  const pie = w.addStack(); pie.centerAlignContent();
  if (pend.length > max) texto(pie, '+' + plural(pend.length - max, 'pendiente más', 'pendientes más'), Font.semiboldSystemFont(10), VERDE);
  pie.addSpacer();
  const hh = new Date(); texto(pie, (datos.enLinea ? 'Actualizado ' : 'Sin conexión · ') + pad(hh.getHours()) + ':' + pad(hh.getMinutes()), Font.systemFont(9), TENUE);
  pie.addSpacer(8);
  // Botón Actualizar (en iOS, tocarlo abre Scriptable un momento y trae los datos nuevos)
  const bt = pie.addStack(); bt.centerAlignContent(); bt.cornerRadius = 9; bt.setPadding(3, 8, 3, 8); bt.backgroundColor = new Color('#FFFFFF', 0.16);
  bt.url = 'scriptable:///run/' + encodeURIComponent(Script.name()) + '?actualizar=1';
  icono(bt, datos.enLinea ? 'arrow.clockwise' : 'wifi.slash', 10, VERDE); bt.addSpacer(4); texto(bt, 'Actualizar', Font.boldSystemFont(10), BLANCO);
  return w;
}

// ---------- Lista (se abre al tocar el widget) ----------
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
  const marcar = t => { const h = !t.hecha; enviar(Object.assign({}, t, { hecha: h, hechaEl: h ? hoy() : '', _t: Date.now() }), t); };
  async function nuevaTarea(p) {
    const a = new Alert(); a.title = 'Nueva tarea'; a.message = '🏗️ ' + p.nombre; a.addTextField('¿Qué hay que hacer?'); a.addAction('Agregar'); a.addCancelAction('Cancelar');
    if (await a.present() === -1) return;
    const txt = a.textFieldValue(0).trim(); if (!txt) return;
    const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    enviar({ id, kind: 'tarea', proy: p.id, txt, fecha: '', hecha: false, hechaEl: '', creado: new Date().toISOString(), _t: Date.now() }, null);
  }
  async function anticipo(x) {
    const a = new Alert(); a.title = '¿Ya te pagaron el anticipo?'; a.message = x.p.nombre + '\n' + plata(x.valor); a.addAction('Sí, lo recibí hoy'); a.addCancelAction('Todavía no');
    if (await a.present() === -1) return;
    enviar(Object.assign({}, x.p, { antRec: hoy(), _t: Date.now() }), x.p);
  }
  async function cliente(x) {
    const c = x.c, a = new Alert(); a.title = 'Llamar a ' + c.cliente; a.message = x.sub;
    if (c.tel) a.addAction('📞 Llamar ahora'); if (c.tel) a.addAction('💬 Escribir por WhatsApp');
    a.addAction('✅ Ya hablé con él hoy'); a.addCancelAction('Cerrar');
    const i = await a.present(); if (i === -1) return;
    const tel = String(c.tel || '').replace(/\D/g, ''), op = c.tel ? i : i + 2;
    if (op === 0) Safari.open('tel:' + tel);
    else if (op === 1) Safari.open('https://wa.me/' + (tel.length === 10 ? '57' + tel : tel));
    else enviar(Object.assign({}, c, { ultimo: hoy(), _t: Date.now() }), c);
  }
  function fila(x) {
    const r = new UITableRow(); r.height = 60; r.dismissOnSelect = false;
    const atras = x.urg === 0;
    const ic = r.addText(x.tipo === 'tarea' && atras ? '🔴' : EMOJI[x.tipo]); ic.widthWeight = 12; ic.centerAligned();
    let det = x.sub;
    if (x.fecha) det = '📅 ' + (x.urg === 1 ? 'Hoy' : corta(x.fecha)) + (x.hora ? ' ' + x.hora : '') + (atras ? ' · atrasada' : '') + ' · ' + x.sub;
    if (x.tipo === 'hecha') det = 'Hecha hoy · toca para deshacer · ' + x.sub;
    const t = r.addText(x.txt, det); t.widthWeight = 88; t.titleFont = Font.semiboldSystemFont(16); t.subtitleFont = Font.systemFont(12);
    if (x.tipo === 'hecha') t.titleColor = Color.gray(); if (atras) t.subtitleColor = ROJO;
    r.onSelect = () => {
      if (x.tipo === 'tarea' || x.tipo === 'hecha') marcar(x.t);
      else if (x.tipo === 'anticipo') anticipo(x);
      else if (x.tipo === 'cliente') cliente(x);
      else { const a = new Alert(); a.title = '🔔 ' + x.txt; a.message = x.sub + '\n' + corta(x.fecha) + (x.hora ? ' · ' + x.hora : '') + '\n\nEste recordatorio está en tu Google Calendar. Edítalo o bórralo desde la app de finanzas.'; a.addAction('OK'); a.present(); }
    };
    tabla.addRow(r);
  }
  function titulo(txt, sub) {
    const s = new UITableRow(); s.height = 44; s.backgroundColor = Color.dynamic(new Color('#E6EEF9'), new Color('#22335A'));
    const t = s.addText(txt, sub || null); t.titleFont = Font.boldSystemFont(14); t.subtitleFont = Font.systemFont(11); t.titleColor = Color.dynamic(AZUL, new Color('#C9D8F2')); tabla.addRow(s); return s;
  }
  function pintar() {
    tabla.removeAllRows();
    const { pend, hechas, contratos } = armar(items);
    const h = new UITableRow(); h.height = 78; h.backgroundColor = AZUL;
    const ht = h.addText('🔨  Mis pendientes', pend.length ? plural(pend.length, 'pendiente', 'pendientes') + ' · toca uno para marcarlo' : 'Todo al día ✓');
    ht.titleFont = Font.boldSystemFont(20); ht.titleColor = Color.white(); ht.subtitleColor = new Color('#B5D4F4'); ht.subtitleFont = Font.systemFont(13);
    tabla.addRow(h);
    const grupos = [['⏰  Atrasado y para hoy', pend.filter(x => x.urg <= 1)], ['📅  Próximos', pend.filter(x => x.urg === 2)], ['📋  Sin fecha', pend.filter(x => x.urg === 3)]];
    grupos.forEach(([t, l]) => { if (l.length) { titulo(t); l.forEach(fila); } });
    if (!pend.length) { const v = new UITableRow(); v.height = 64; const vt = v.addText('🎉  No tienes pendientes'); vt.titleFont = Font.mediumSystemFont(16); tabla.addRow(v); }
    if (hechas.length) { titulo('✅  Hechas hoy'); hechas.forEach(fila); }
    if (contratos.length) {
      titulo('🏗️  Contratos activos', 'Toca uno para agregarle una tarea');
      contratos.forEach(p => {
        const r = new UITableRow(); r.height = 52; r.dismissOnSelect = false;
        const t = r.addText(p.nombre, [p.empresa, p.estado, p.valor ? plata(p.valor) : ''].filter(Boolean).join(' · ')); t.widthWeight = 85;
        t.titleFont = Font.semiboldSystemFont(15); t.subtitleFont = Font.systemFont(11);
        const m = r.addText('➕'); m.widthWeight = 15; m.rightAligned();
        r.onSelect = () => { nuevaTarea(p); }; tabla.addRow(r);
      });
    }
    tabla.reload();
  }
  async function avisar(e) { const a = new Alert(); a.title = 'No se pudo guardar'; a.message = 'Revisa la conexión e inténtalo otra vez.\n' + (e && e.message || ''); a.addAction('OK'); await a.present(); }
  pintar();
  bajar().then(d => { if (!enviando && d.enLinea) { mezclar(d.items); pintar(); } }).catch(() => {});
  await tabla.present(false);
  await cola; // termina de guardar antes de cerrar
  await programarAvisos(items);
}

if (ENLACE.indexOf('script.google') < 0) {
  const a = new Alert(); a.title = 'Falta el enlace'; a.message = 'Abre este script y pega tu enlace de sincronización en la línea ENLACE.'; a.addAction('OK');
  if (config.runsInWidget) { const w = new ListWidget(); w.addText('Falta el enlace de sincronización'); Script.setWidget(w); } else await a.present();
} else if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(await widget());
} else if (args.queryParameters && args.queryParameters.actualizar) {
  // Tocaron "Actualizar" en el widget: trae los datos, reprograma avisos y vuelve
  let ok = true, d;
  try { d = await bajar(); ok = d.enLinea; await programarAvisos(d.items); } catch (e) { ok = false; }
  const a = new Alert();
  if (ok) { const { pend } = armar(d.items); a.title = '✅ Actualizado'; a.message = plural(pend.length, 'pendiente', 'pendientes') + '. Vuelve a la pantalla de inicio: el widget se pone al día en unos segundos.'; }
  else { a.title = 'Sin conexión'; a.message = 'No pude traer los datos nuevos. Revisa el internet e inténtalo otra vez.'; }
  a.addAction('Ver la lista'); a.addCancelAction('Listo');
  if (await a.present() === 0) await lista();
} else {
  await lista();
}
Script.complete();
