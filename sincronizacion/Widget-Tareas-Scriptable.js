// Widget "Mis pendientes" para Scriptable (iPhone y iPad)
// Dos secciones separadas: 💼 FINANZAS (app Mis finanzas) y 🦺 OBRAS (app Control de Obras).
// De la app Mis finanzas muestra:
//   • tareas de tus contratos activos       • anticipos por cobrar
//   • clientes a los que debes llamar        • recordatorios que creaste en la app
//   • y tus contratos activos (aunque no tengan pendientes)
// De Control de Obras: avance vs. tiempo de cada obra, bitácora sin llenar, saldos por pagar y materiales por agotarse.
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
const NARANJA = new Color('#EF9F27'), NARANJA_OSC = new Color('#412402');
const VIOLETA = new Color('#AFA9EC'), VIOLETA_FUERTE = new Color('#534AB7');
const APP_OBRAS = 'https://ingeinnovas-territoral.github.io/Control-obras/';
const APP_FIN = 'https://ingeinnovas-territoral.github.io/Proyectos-y-finanzas-/';
// A dónde lleva cada pendiente al tocarlo
const telDe = c => { const t = String((c && c.tel) || '').replace(/\D/g, ''); return t.length >= 7 ? t : ''; };
function enlace(x) {
  if (x.tipo === 'cliente') { const t = telDe(x.c); return t ? 'tel:' + t : APP_FIN + '#clientes'; }
  if (x.o) return APP_OBRAS + '#/obra/' + x.o.obraId + '/' + (x.ruta || 'resumen');
  if (x.tipo === 'recordatorio' && x.x && x.x.kind === 'cli') return APP_FIN + '#clientes';
  return APP_FIN + '#contratos';
}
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
  // ----- Obras (vienen de la app Control de Obras) -----
  const dow = new Date(h + 'T12:00').getDay();
  // las obras terminadas solo salen si todavía se le debe plata a alguien
  const obras = vals.filter(x => x.kind === 'obra' && (!x.terminada || (x.saldos || []).length)).map(o => {
    const falta = !o.terminada && (o.hoy === h ? o.faltaBitacora : (dow !== 0 && o.ultBitacora !== h));
    const P = [];
    if (falta) P.push({ tipo: 'bitacora', o, txt: 'Llenar la bitácora de hoy', sub: o.nombre, urg: 1, ruta: 'bitacora' });
    (o.materiales || []).forEach(m => P.push({ tipo: 'material', o, txt: (m.estado === 'Agotado' ? 'Agotado: ' : m.estado === 'Por agotarse' ? 'Por agotarse: ' : 'Revisar: ') + m.nombre + (m.queda > 0 ? ' (' + m.queda + ' ' + m.und + ')' : ''), sub: o.nombre, urg: m.estado === 'Agotado' ? 1 : 3, ruta: 'almacen' }));
    (o.saldos || []).forEach(x => P.push({ tipo: 'pago', o, txt: 'Pagar a ' + x.quien + ' ' + plata(x.saldo), sub: o.nombre + (x.que ? ' · ' + x.que : ''), urg: 3, ruta: 'contratos' }));
    return { o, pend: P, n: P.length };
  }).sort((a, b) => (b.o.atrasada - a.o.atrasada) || (b.n - a.n) || a.o.nombre.localeCompare(b.o.nombre));
  const pendO = obras.flatMap(x => x.pend).sort((a, b) => a.urg - b.urg);
  const venc = pend.filter(x => x.urg === 0).length + obras.filter(x => x.o.atrasada).length, deHoy = pend.filter(x => x.urg === 1).length + pendO.filter(x => x.urg === 1).length;
  const clientes = pend.filter(x => x.tipo === 'cliente').sort((a, b) => b.dias - a.dias);
  const fin = pend.filter(x => x.tipo !== 'cliente');
  return { pend: fin, clientes, hechas, contratos, cps, venc, deHoy, obras, pendO, total: pend.length + pendO.length };
}

const ICONO = { tarea: 'circle', anticipo: 'banknote.fill', cliente: 'phone.fill', recordatorio: 'bell.fill', bitacora: 'book.closed.fill', material: 'shippingbox.fill', pago: 'dollarsign.circle.fill' };
const EMOJI = { tarea: '⭕️', anticipo: '💰', cliente: '📞', recordatorio: '🔔', hecha: '✅', bitacora: '📒', material: '📦', pago: '💵' };

// ---------- Recordatorios en el teléfono ----------
async function programarAvisos(items) {
  try {
    const { pend, clientes, venc, deHoy, obras, pendO, total } = armar(items);
    let viejos = []; try { viejos = JSON.parse(fm.readString(AVISOS)); } catch (e) {}
    if (viejos.length) Notification.removePending(viejos);
    const ids = [], abrir = 'scriptable:///run/' + encodeURIComponent(Script.name());
    const r = new Notification(); r.identifier = 'mf-resumen'; r.threadIdentifier = 'mis-pendientes'; r.openURL = abrir;
    r.title = '🔨 Tus pendientes de hoy';
    r.body = !total ? 'Todo al día ✓' :
      plural(total, 'pendiente', 'pendientes') + (venc ? ' · ' + plural(venc, 'atrasado', 'atrasados') : '') + (deHoy ? ' · ' + deHoy + ' para hoy' : '') +
      (pend.length ? '\n💼 Finanzas: ' + pend.slice(0, 2).map(x => x.txt).join(' · ') : '') +
      (clientes.length ? '\n👤 Clientes: ' + clientes.slice(0, 3).map(x => x.c.cliente + ' (' + x.dias + ' d)').join(' · ') : '') +
      (obras.length ? '\n🦺 Obras: ' + (pendO.length ? pendO.slice(0, 2).map(x => x.txt + ' (' + x.o.nombre + ')').join(' · ') : 'al día') : '');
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
    // Bitácora sin llenar: aviso a las 5 p. m.
    const cinco = new Date(); cinco.setHours(17, 0, 0, 0);
    const sinBit = pendO.filter(x => x.tipo === 'bitacora');
    if (sinBit.length && cinco > ahora) {
      const b = new Notification(); b.identifier = 'mf-bitacora'; b.threadIdentifier = 'mis-obras'; b.openURL = APP_OBRAS;
      b.title = '📒 Falta la bitácora de hoy'; b.body = sinBit.map(x => '🦺 ' + x.o.nombre).join('\n');
      b.setTriggerDate(cinco); await b.schedule(); ids.push(b.identifier);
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

function barra(av, ti, ancho, alto) { // barra de avance con la marca del tiempo transcurrido
  const dc = new DrawContext(); dc.size = new Size(ancho, alto); dc.opaque = false; dc.respectScreenScale = true;
  const r = alto / 2, fondoP = new Path(); fondoP.addRoundedRect(new Rect(0, 0, ancho, alto), r, r);
  dc.addPath(fondoP); dc.setFillColor(new Color('#FFFFFF', 0.18)); dc.fillPath();
  const w = Math.max(alto, Math.min(1, av || 0) * ancho), p = new Path(); p.addRoundedRect(new Rect(0, 0, w, alto), r, r);
  dc.addPath(p); dc.setFillColor(av < (ti || 0) - 0.1 ? ROJO : NARANJA); dc.fillPath();
  if (ti) { dc.setFillColor(Color.white()); dc.fillRect(new Rect(Math.min(ancho - 2, ti * ancho), 0, 2, alto)); }
  return dc.getImage();
}
const pctTxt = n => Math.round((n || 0) * 100) + ' %';
function seccion(w, emoji, nombre, n, color) {
  const s = w.addStack(); s.centerAlignContent();
  s.backgroundColor = new Color('#FFFFFF', 0.07); s.cornerRadius = 6; s.setPadding(3, 7, 3, 7);
  texto(s, emoji + '  ' + nombre.toUpperCase(), Font.heavySystemFont(10), color);
  s.addSpacer();
  texto(s, String(n), Font.boldRoundedSystemFont(11), color);
  w.addSpacer(5);
}
function filaFin(w, x, compacta) {
  const f = w.addStack(); f.centerAlignContent(); f.backgroundColor = FILA; f.cornerRadius = 10; f.setPadding(compacta ? 5 : 6, 9, compacta ? 5 : 6, 9);
  f.url = enlace(x);
  const atras = x.urg === 0;
  icono(f, x.tipo === 'contrato' ? 'building.2.fill' : atras && x.tipo === 'tarea' ? 'exclamationmark.circle.fill' : ICONO[x.tipo], 14, x.tipo === 'contrato' ? TENUE : atras ? ROJO : COLOR_TIPO[x.tipo]);
  f.addSpacer(8);
  const col = f.addStack(); col.layoutVertically();
  texto(col, x.txt, Font.semiboldSystemFont(13), x.tipo === 'contrato' ? SUAVE : BLANCO, 1);
  texto(col, (x.tipo === 'tarea' || x.tipo === 'anticipo' || x.tipo === 'recordatorio' ? '🏗️ ' : '') + x.sub, Font.systemFont(10), SUAVE, 1);
  f.addSpacer(6);
  if (x.fecha) {
    const esHoy = x.urg === 1;
    chip(f, esHoy ? (x.hora || 'Hoy') : corta(x.fecha), atras ? ROJO : esHoy ? VERDE : new Color('#FFFFFF', 0.14), atras ? BLANCO : esHoy ? VERDE_OSC : SUAVE, x.tipo === 'recordatorio' ? 'bell' : 'calendar');
  } else if (x.tipo === 'cliente') chip(f, x.dias + ' d', atras ? ROJO : new Color('#FFFFFF', 0.14), atras ? BLANCO : SUAVE, 'clock');
  w.addSpacer(compacta ? 4 : 5);
}
function filaObra(w, ob, conPend) {
  const o = ob.o, f = w.addStack(); f.layoutVertically(); f.backgroundColor = new Color('#EF9F27', 0.16); f.cornerRadius = 10; f.setPadding(6, 9, 6, 9);
  f.borderColor = new Color('#EF9F27', 0.55); f.borderWidth = 1; f.url = enlace(ob.pend[0] || { o, ruta: 'resumen' });
  const a = f.addStack(); a.centerAlignContent();
  icono(a, 'hammer.fill', 12, NARANJA); a.addSpacer(6);
  texto(a, o.nombre, Font.semiboldSystemFont(13), BLANCO, 1); a.addSpacer(6);
  if (o.terminada) chip(a, 'Terminada', VERDE, VERDE_OSC); else if (o.atrasada) chip(a, 'Atrasada', ROJO, BLANCO); else chip(a, 'Al día', new Color('#FFFFFF', 0.16), SUAVE);
  f.addSpacer(4);
  const b = f.addStack(); b.centerAlignContent();
  const img = b.addImage(barra(o.avance, o.tiempo, 150, 6)); img.imageSize = new Size(150, 6); b.addSpacer(7);
  texto(b, pctTxt(o.avance) + (o.plazo ? ' · día ' + o.dia + '/' + o.plazo : ''), Font.mediumSystemFont(10), SUAVE, 1);
  if (conPend && ob.pend[0]) {
    f.addSpacer(3); const p = f.addStack(); p.centerAlignContent();
    const x = ob.pend[0]; icono(p, ICONO[x.tipo], 10, x.urg <= 1 ? ROJO : NARANJA); p.addSpacer(5);
    texto(p, x.txt + (ob.n > 1 ? '  +' + (ob.n - 1) : ''), Font.systemFont(11), BLANCO, 1);
  }
  w.addSpacer(5);
}

function filaCliente(w, x) {
  const f = w.addStack(); f.centerAlignContent(); f.backgroundColor = new Color('#AFA9EC', 0.14); f.cornerRadius = 9; f.setPadding(4, 9, 4, 9);
  f.borderColor = new Color('#AFA9EC', 0.45); f.borderWidth = 1; f.url = enlace(x);
  icono(f, telDe(x.c) ? 'phone.fill' : 'person.fill', 11, VIOLETA); f.addSpacer(6);
  texto(f, x.c.cliente || 'Cliente', Font.semiboldSystemFont(12), BLANCO, 1); f.addSpacer(5);
  texto(f, x.c.valor ? plata(x.c.valor) : '', Font.mediumSystemFont(10), SUAVE, 1);
  f.addSpacer();
  chip(f, x.dias + ' d', x.urg === 0 ? ROJO : new Color('#FFFFFF', 0.14), x.urg === 0 ? BLANCO : SUAVE, 'clock');
  w.addSpacer(4);
}
function filaObraCompacta(w, ob) {
  const o = ob.o, f = w.addStack(); f.centerAlignContent(); f.backgroundColor = new Color('#EF9F27', 0.16); f.cornerRadius = 9; f.setPadding(5, 9, 5, 9);
  f.borderColor = new Color('#EF9F27', 0.55); f.borderWidth = 1; f.url = enlace(ob.pend[0] || { o, ruta: 'resumen' });
  icono(f, 'hammer.fill', 11, NARANJA); f.addSpacer(6);
  texto(f, o.nombre, Font.semiboldSystemFont(12), BLANCO, 1); f.addSpacer(6);
  const img = f.addImage(barra(o.avance, o.tiempo, 54, 5)); img.imageSize = new Size(54, 5); f.addSpacer(5);
  texto(f, o.terminada ? '✓' : pctTxt(o.avance), Font.boldSystemFont(10), o.terminada ? VERDE : o.atrasada ? ROJO : SUAVE);
  if (ob.n) { f.addSpacer(5); chip(f, String(ob.n), o.atrasada ? ROJO : NARANJA, o.atrasada ? BLANCO : NARANJA_OSC); }
  w.addSpacer(4);
}

async function widget() {
  const w = new ListWidget(); fondo(w);
  w.url = 'scriptable:///run/' + encodeURIComponent(Script.name());
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  const fam = config.widgetFamily || 'large';
  let datos, resto = 0;
  try { datos = await bajar(); } catch (e) {
    w.setPadding(14, 14, 14, 14); const f = w.addStack(); f.centerAlignContent(); icono(f, 'wifi.exclamationmark', 18, ROJO); f.addSpacer(6);
    texto(f, 'No pude leer tus pendientes', Font.semiboldSystemFont(13), BLANCO); w.addSpacer(4);
    texto(w, 'Toca para revisar la conexión', Font.systemFont(11), SUAVE); return w;
  }
  await programarAvisos(datos.items);
  const { pend, clientes, contratos, venc, obras, pendO, total } = armar(datos.items);
  const hayObras = obras.length > 0, hayCli = clientes.length > 0;
  const primero = pendO.find(y => y.urg <= 1) || pend.find(y => y.urg <= 1) || clientes.find(y => y.urg === 0) || pend[0] || clientes[0] || pendO[0];

  if (fam === 'accessoryRectangular') {
    const h = w.addStack(); h.centerAlignContent(); icono(h, 'checklist', 12, BLANCO); h.addSpacer(4);
    texto(h, total ? plural(total, 'pendiente', 'pendientes') : 'Todo al día', Font.boldSystemFont(13), BLANCO);
    texto(w, '💼 ' + pend.length + '  👤 ' + clientes.length + (hayObras ? '  🦺 ' + pendO.length : ''), Font.systemFont(12), BLANCO, 1);
    if (primero) texto(w, primero.txt, Font.systemFont(12), BLANCO, 1);
    return w;
  }
  if (fam === 'accessoryCircular') {
    const c = w.addStack(); c.layoutVertically(); c.centerAlignContent();
    icono(c, 'checklist', 14, BLANCO); texto(c, String(total), Font.boldRoundedSystemFont(20), BLANCO); return w;
  }

  if (fam === 'small') {
    w.setPadding(13, 14, 12, 14);
    const top = w.addStack(); top.centerAlignContent(); sello(top, 24); top.addSpacer(); if (venc) chip(top, String(venc) + ' ⚠︎', ROJO, BLANCO);
    w.addSpacer(6);
    const bloque = (emoji, nombre, n, color) => { const r = w.addStack(); r.centerAlignContent(); texto(r, emoji, Font.systemFont(13), BLANCO); r.addSpacer(5);
      texto(r, String(n), Font.boldRoundedSystemFont(19), n ? BLANCO : VERDE); r.addSpacer(5); texto(r, nombre, Font.semiboldSystemFont(11), color); w.addSpacer(1); };
    bloque('💼', 'Finanzas', pend.length, VERDE);
    bloque('👤', 'Clientes', clientes.length, VIOLETA);
    if (hayObras) bloque('🦺', 'Obras', pendO.length, NARANJA);
    w.addSpacer();
    if (primero) texto(w, primero.txt, Font.semiboldSystemFont(10), SUAVE, 1); else texto(w, 'Todo al día ✓', Font.semiboldSystemFont(11), VERDE);
    return w;
  }

  // Encabezado (mediano y grande)
  w.setPadding(13, 14, 11, 14);
  const cab = w.addStack(); cab.centerAlignContent(); sello(cab, fam === 'medium' ? 26 : 30); cab.addSpacer(9);
  const tt = cab.addStack(); tt.layoutVertically();
  texto(tt, 'Mis pendientes', Font.boldSystemFont(fam === 'medium' ? 14 : 15), BLANCO);
  texto(tt, diaTxt() + (venc ? ' · ' + plural(venc, 'atrasado', 'atrasados') : ''), Font.mediumSystemFont(11), venc ? ROJO : SUAVE, 1);
  cab.addSpacer();
  const n = cab.addStack(); n.size = new Size(32, 32); n.cornerRadius = 16; n.backgroundColor = total ? new Color('#FFFFFF', 0.16) : VERDE; n.centerAlignContent();
  texto(n, total ? String(total) : '✓', Font.boldRoundedSystemFont(15), total ? BLANCO : VERDE_OSC);
  w.addSpacer(fam === 'medium' ? 8 : 9);

  if (fam === 'medium') {
    // Columnas: Finanzas | Clientes | Obras
    const cols = w.addStack(); cols.topAlignContent();
    const ncol = 2 + (hayObras ? 1 : 0), ancho = ncol === 3 ? 96 : 146;
    const col = (titulo, emoji, color, lista, vacio, linea) => {
      const c = cols.addStack(); c.layoutVertically(); c.size = new Size(ancho, 0);
      const t = c.addStack(); t.centerAlignContent(); texto(t, emoji + ' ' + titulo.toUpperCase(), Font.heavySystemFont(9), color); t.addSpacer(); texto(t, String(lista.length), Font.boldRoundedSystemFont(11), color);
      c.addSpacer(5);
      if (!lista.length) texto(c, vacio, Font.systemFont(10), SUAVE, 2);
      lista.slice(0, 3).forEach(x => { const l = c.addStack(); l.url = enlace(x); texto(l, linea(x), Font.mediumSystemFont(10), x.urg === 0 ? ROJO : BLANCO, 1); l.addSpacer(); c.addSpacer(3); });
    };
    const div = () => { cols.addSpacer(6); const d = cols.addStack(); d.size = new Size(1, 66); d.backgroundColor = new Color('#FFFFFF', 0.2); cols.addSpacer(6); };
    col('Finanzas', '💼', VERDE, pend, 'Al día ✓', x => x.txt);
    div();
    col('Clientes', '👤', VIOLETA, clientes, 'Sin cotizaciones abiertas', x => x.c.cliente + ' · ' + x.dias + ' d');
    if (hayObras) { div(); col('Obras', '🦺', NARANJA, pendO, plural(obras.length, 'obra', 'obras') + ' al día ✓', x => x.txt); }
  } else {
    // Grande: tres secciones separadas
    const tres = hayCli && hayObras;
    const maxF = tres ? 2 : hayCli || hayObras ? 3 : 7;
    const maxC = hayCli ? (tres ? 2 : 3) : 0;
    const maxO = hayObras ? (tres ? (pend.length ? 2 : 3) : 3) : 0;
    seccion(w, '💼', 'Finanzas', pend.length, VERDE);
    const conPend = new Set(pend.filter(x => x.p).map(x => x.p.id));
    const filasF = pend.slice(0, maxF).concat(!hayObras && !hayCli && pend.length < maxF ? contratos.filter(p => !conPend.has(p.id)).slice(0, maxF - pend.length).map(p => ({ tipo: 'contrato', p, txt: p.nombre, sub: p.estado + ' · sin pendientes', urg: 4 })) : []);
    if (!filasF.length) { texto(w, '   Todo al día ✓', Font.mediumSystemFont(11), VERDE); w.addSpacer(5); }
    filasF.forEach(x => filaFin(w, x, true));
    if (hayCli) { w.addSpacer(3); seccion(w, '👤', 'Posibles clientes', clientes.length, VIOLETA); clientes.slice(0, maxC).forEach(x => filaCliente(w, x)); }
    if (hayObras) {
      w.addSpacer(3); seccion(w, '🦺', 'Obras', pendO.length, NARANJA);
      if (tres) obras.slice(0, maxO).forEach(ob => filaObraCompacta(w, ob));
      else obras.slice(0, maxO).forEach(ob => filaObra(w, ob, true));
    }
    resto = Math.max(0, pend.length - maxF) + Math.max(0, clientes.length - maxC) + Math.max(0, obras.length - maxO);
  }
  w.addSpacer();
  const pie = w.addStack(); pie.centerAlignContent();
  if (resto) texto(pie, '+' + resto + ' más · toca para ver todo', Font.semiboldSystemFont(10), VERDE);
  pie.addSpacer();
  const hh = new Date(); texto(pie, (datos.enLinea ? 'Actualizado ' : 'Sin conexión · ') + pad(hh.getHours()) + ':' + pad(hh.getMinutes()), Font.systemFont(9), TENUE);
  pie.addSpacer(8);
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
    const c = x.c; if (telDe(c)) { Safari.open('tel:' + telDe(c)); return; }
    // Sin teléfono guardado: se puede agregar aquí mismo, y desde ahí tocarlo marca de una vez
    const a = new Alert(); a.title = c.cliente; a.message = x.sub + '\n\nNo tiene teléfono guardado.';
    a.addAction('📞 Agregar teléfono y llamar'); a.addAction('✅ Ya hablé con él hoy'); a.addAction('Abrir la app'); a.addCancelAction('Cerrar');
    const i = await a.present();
    if (i === 0) {
      const b = new Alert(); b.title = 'Teléfono de ' + c.cliente; b.addTextField('300 123 4567'); b.addAction('Guardar y llamar'); b.addCancelAction('Cancelar');
      if (await b.present() === -1) return;
      const tel = b.textFieldValue(0).replace(/\D/g, ''); if (tel.length < 7) return;
      enviar(Object.assign({}, c, { tel, _t: Date.now() }), c); Safari.open('tel:' + tel);
    } else if (i === 1) enviar(Object.assign({}, c, { ultimo: hoy(), _t: Date.now() }), c);
    else if (i === 2) Safari.open(APP_FIN + '#clientes');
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
  async function abrirObra(o, ruta, x) {
    Safari.open(APP_OBRAS + '#/obra/' + o.obraId + '/' + (ruta || 'resumen')); return;
    const a = new Alert(); a.title = (x ? EMOJI[x.tipo] + ' ' + x.txt : '🏗️ ' + o.nombre);
    a.message = o.nombre + '\n' + pctTxt(o.avance) + ' ejecutado' + (o.plazo ? ' · día ' + o.dia + ' de ' + o.plazo : '') + (o.porPagar ? '\nPor pagar: ' + plata(o.porPagar) : '') +
      '\n\nEsto se resuelve en la app Control de Obras (ícono Obras de tu pantalla de inicio).';
    a.addAction('Abrir en Safari'); a.addCancelAction('OK');
    if (await a.present() === 0) Safari.open(APP_OBRAS + '#/obra/' + o.obraId + '/' + (ruta || 'resumen'));
  }
  function titulo(txt, sub) {
    const s = new UITableRow(); s.height = 44; s.backgroundColor = Color.dynamic(new Color('#E6EEF9'), new Color('#22335A'));
    const t = s.addText(txt, sub || null); t.titleFont = Font.boldSystemFont(14); t.subtitleFont = Font.systemFont(11); t.titleColor = Color.dynamic(AZUL, new Color('#C9D8F2')); tabla.addRow(s); return s;
  }
  function pintar() {
    tabla.removeAllRows();
    const { pend, clientes, hechas, contratos, obras, pendO } = armar(items);
    const h = new UITableRow(); h.height = 78; h.backgroundColor = AZUL;
    const ht = h.addText('💼  Finanzas', pend.length ? plural(pend.length, 'pendiente', 'pendientes') + ' · toca uno para marcarlo' : 'Todo al día ✓');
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
    // ----- Posibles clientes: sección aparte, en violeta -----
    if (clientes.length) {
      const sep = new UITableRow(); sep.height = 18; tabla.addRow(sep);
      const hc = new UITableRow(); hc.height = 78; hc.backgroundColor = VIOLETA_FUERTE;
      const hct = hc.addText('👤  Posibles clientes', plural(clientes.length, 'cotización', 'cotizaciones') + ' esperando respuesta · toca para llamar');
      hct.titleFont = Font.boldSystemFont(20); hct.titleColor = Color.white(); hct.subtitleColor = new Color('#CECBF6'); hct.subtitleFont = Font.systemFont(13);
      tabla.addRow(hc);
      clientes.forEach(fila);
    }
    // ----- Obras: sección aparte, en naranja -----
    if (obras.length) {
      const sep = new UITableRow(); sep.height = 18; tabla.addRow(sep);
      const ho = new UITableRow(); ho.height = 78; ho.backgroundColor = NARANJA;
      const hot = ho.addText('🦺  Obras', plural(obras.length, 'obra', 'obras') + ' · ' + (pendO.length ? plural(pendO.length, 'pendiente', 'pendientes') : 'todo al día ✓'));
      hot.titleFont = Font.boldSystemFont(20); hot.titleColor = NARANJA_OSC; hot.subtitleColor = new Color('#633806'); hot.subtitleFont = Font.systemFont(13);
      tabla.addRow(ho);
      obras.forEach(ob => {
        const o = ob.o, r = new UITableRow(); r.height = 62; r.dismissOnSelect = false; r.backgroundColor = Color.dynamic(new Color('#FAEEDA'), new Color('#412402'));
        const t = r.addText('🏗️  ' + o.nombre, pctTxt(o.avance) + ' ejecutado' + (o.plazo ? ' · día ' + o.dia + ' de ' + o.plazo + ' (' + pctTxt(o.tiempo) + ' del plazo)' : '') + (o.atrasada ? ' · ⚠️ atrasada' : ''));
        t.titleFont = Font.boldSystemFont(15); t.subtitleFont = Font.systemFont(12); t.titleColor = Color.dynamic(new Color('#633806'), new Color('#FAC775'));
        if (o.atrasada) t.subtitleColor = ROJO;
        r.onSelect = () => abrirObra(o, ''); tabla.addRow(r);
        if (!ob.pend.length) { const v = new UITableRow(); v.height = 40; const vt = v.addText('Sin pendientes en esta obra ✓'); vt.titleFont = Font.systemFont(13); vt.titleColor = Color.gray(); tabla.addRow(v); }
        ob.pend.forEach(x => {
          const q = new UITableRow(); q.height = 54; q.dismissOnSelect = false;
          const i = q.addText(EMOJI[x.tipo]); i.widthWeight = 12; i.centerAligned();
          const tx = q.addText(x.txt, x.tipo === 'pago' ? 'Saldo de la obligación · ' + x.sub : x.tipo === 'bitacora' ? 'Todavía no hay registro de hoy' : 'Almacén de obra');
          tx.widthWeight = 88; tx.titleFont = Font.semiboldSystemFont(15); tx.subtitleFont = Font.systemFont(12); if (x.urg <= 1) tx.subtitleColor = ROJO;
          q.onSelect = () => abrirObra(o, x.ruta, x); tabla.addRow(q);
        });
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
