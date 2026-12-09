/**
 * ============================================================
 *  FASE 10.5 — PARTE 3: CONSULTAR ARCHIVO
 * ============================================================
 *  Va DESPUÉS de js/fase105-archivo.js (es el último archivo). Necesita internet para traer de Drive.
 *   - Menú Reportes → "Consultar archivo" (#/archivo): busca documentos archivados por número, cliente/proveedor,
 *     fechas, sucursal y tipo. "Ver" trae el documento y se imprime con los MISMOS PDF / ticket / WhatsApp de siempre.
 *     Admin general, Administrador y Contador: todo (su empresa). Vendedor y Cajero: solo notas de venta de sus sucursales (sin costos).
 *   - Préstamo: lo traído de Drive se suma a lo que leen Datos.listar / Datos.obtener mientras se usa, y está
 *     BLOQUEADO para modificar (no se anula ni se cobra ni se edita: es un documento archivado). No se guarda en el equipo.
 *   - Ventas, Cotizaciones, Compras, Pedidos, Traspasos, Caja y Pagos: enlace "Buscar en los archivos" con lo escrito en el buscador.
 *   - Reportes con meses archivados: botón "Traer detalle de los archivos" (máx. 6 meses); en el kardex "Ver meses archivados"
 *     (solo ese producto). Con el detalle, el reporte se calcula igual que con los datos del equipo. El kardex rehace el saldo inicial.
 *  Servidor: Fase105Equipos.gs 10.5.1 + 3 líneas en Api.gs (fase10/Api-cambios-10.5.md, parte 3).
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.archivo || !window.Datos) { console.warn('fase105-consulta.js necesita js/fase105-archivo.js antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, VEN = R.VEN, ALM = R.ALM || 'ALMACEN', CAJ = 'CAJERO';
  const GER = [AG, ADM, CON];
  const ROLES_CONSULTA = [AG, ADM, CON, VEN, CAJ];
  const X = F6.util;
  const fmt = X.fmt, hoy = X.hoy, fechaCorta = X.fechaCorta, mismo = X.mismo, sumarDias = X.sumarDias;
  const esc = U.esc, bs = v => U.bs(v);
  const $ = (s, el) => (el || document).querySelector(s);
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const soloVentas = () => [VEN, CAJ].indexOf(rol()) >= 0;
  const num = v => { const x = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
  const cfg = F10.archivo.cfg;
  const F = F10.filtros;
  const sinRed = () => !navigator.onLine || (window.Red && Red.conectado === false);
  const servidorViejo = e => !!e && (e.codigo === 'ACCION' || /desconocid/i.test(String(e.message || '')));
  const errorTexto = e => servidorViejo(e) ? 'Falta actualizar el servidor: Fase105Equipos.gs y las líneas de Api.gs (Fase 10.5, parte 3).' : (e.message || String(e));

  const TIPOS = [['VENTAS', 'Notas de venta'], ['COTIZACIONES', 'Cotizaciones'], ['COMPRAS', 'Compras'], ['PAGOS_CLIENTES', 'Pagos de clientes'],
    ['DEVOLUCIONES', 'Devoluciones'], ['AJUSTES', 'Ajustes de inventario'], ['PEDIDOS', 'Pedidos'], ['TRASPASOS', 'Traspasos'], ['CAJAS', 'Cajas'],
    ['LISTAS_PRODUCTOS', 'Listas de productos']];
  const UNO = { VENTAS: 'Nota de venta', COTIZACIONES: 'Cotización', COMPRAS: 'Compra', PAGOS_CLIENTES: 'Pago de cliente', DEVOLUCIONES: 'Devolución',
    AJUSTES: 'Ajuste', PEDIDOS: 'Pedido', TRASPASOS: 'Traspaso', CAJAS: 'Caja', LISTAS_PRODUCTOS: 'Lista' };
  const DETALLE_DE = { VENTAS: 'VENTAS_DETALLE', COTIZACIONES: 'COTIZACIONES_DETALLE', COMPRAS: 'COMPRAS_DETALLE', PAGOS_CLIENTES: 'PAGOS_CLIENTES_DETALLE',
    DEVOLUCIONES: 'DEVOLUCIONES_DETALLE', AJUSTES: 'AJUSTES_DETALLE', PEDIDOS: 'PEDIDOS_DETALLE', TRASPASOS: 'TRASPASOS_DETALLE', CAJAS: 'CAJA_MOVIMIENTOS',
    LISTAS_PRODUCTOS: 'LISTAS_PRODUCTOS_DETALLE' };

  // ============================================================
  //  1) PRÉSTAMO: lo traído de Drive se ve como si estuviera en el equipo (solo lectura)
  // ============================================================
  const OV = { doc: {}, det: {}, cubre: null };   // doc = documento abierto · det = detalle de un reporte
  function mapaDe(tablas) {
    const o = {};
    Object.keys(tablas || {}).forEach(t => {
      const m = new Map();
      (tablas[t] || []).forEach(f => { if (f && f.id != null && String(f.id) !== '') m.set(String(f.id), f); });
      o[t] = m;
    });
    return o;
  }
  const prestado = (t, id) => !!((OV.doc[t] && OV.doc[t].has(String(id))) || (OV.det[t] && OV.det[t].has(String(id))));
  const hayPrestamo = t => !!((OV.doc[t] && OV.doc[t].size) || (OV.det[t] && OV.det[t].size));

  /** Kardex con meses traídos: el SALDO_INICIAL de la fecha de corte pasa al día anterior a lo traído (= saldo − lo traído). */
  function ajustarSaldos(filas) {
    const c = OV.cubre;
    if (!c || !c.saldos) return filas;
    const suma = new Map();
    if (OV.det.MOVIMIENTOS) OV.det.MOVIMIENTOS.forEach(m => { const k = m.sucursal_id + '|' + m.producto_id; suma.set(k, (suma.get(k) || 0) + num(m.cantidad)); });
    return filas.map(m => {
      if (m.tipo !== 'SALDO_INICIAL' || String(m.documento_id) !== 'ARCHIVO-' + c.corte) return m;
      if (c.producto && !mismo(m.producto_id, c.producto)) return m;
      const k = m.sucursal_id + '|' + m.producto_id;
      return Object.assign({}, m, { id: String(m.id) + '|f105', fecha: sumarDias(c.desde, -1) + 'T23:59:59-04:00', documento_numero: 'SALDO-' + sumarDias(c.desde, -1),
        cantidad: Math.round((num(m.cantidad) - (suma.get(k) || 0)) * 1000) / 1000,
        observacion: 'Saldo al ' + fechaCorta(sumarDias(c.desde, -1)) + ' (antes de los meses traídos del archivo)' });
    });
  }

  const base = { listar: Datos.listar, obtener: Datos.obtener, guardar: Datos.guardar, guardarVarios: Datos.guardarVarios, anular: Datos.anular };
  Datos.listar = async function (t, filtro) {
    const mov = t === 'MOVIMIENTOS' && OV.cubre && OV.cubre.saldos;
    if (!hayPrestamo(t) && !mov) return base.listar(t, filtro);
    let filas = await base.listar(t);
    if (mov) filas = ajustarSaldos(filas);
    const ya = new Set(filas.map(f => String(f.id)));
    [OV.det[t], OV.doc[t]].forEach(m => { if (m) m.forEach((f, id) => { if (!ya.has(id)) { filas.push(f); ya.add(id); } }); });
    return filtro ? filas.filter(filtro) : filas;
  };
  Datos.obtener = async function (t, clave) {
    const r = await base.obtener(t, clave);
    if (r) return r;
    const k = String(clave);
    return (OV.doc[t] && OV.doc[t].get(k)) || (OV.det[t] && OV.det[t].get(k)) || null;
  };
  function bloquear(t, f) {
    if (f && f.id != null && prestado(t, f.id)) throw new Error('Es un documento archivado: solo se puede ver, imprimir o enviar. No se modifica.');
  }
  Datos.guardar = async function (t, fila) { bloquear(t, fila); return base.guardar(t, fila); };
  Datos.guardarVarios = async function (regs) { (regs || []).forEach(r => bloquear(r.tabla, r.fila)); return base.guardarVarios(regs); };
  Datos.anular = async function (t, id, motivo) { bloquear(t, { id: id }); return base.anular(t, id, motivo); };

  function soltarDetalle() { OV.det = {}; OV.cubre = null; F10.archivo.meses = []; }
  window.addEventListener('hashchange', () => {
    const p = App.actual();
    if (p !== 'archivo') OV.doc = {};
    if (p !== 'reportes') soltarDetalle();
  });

  // ============================================================
  //  2) MENÚ Y PANTALLA "CONSULTAR ARCHIVO"
  // ============================================================
  (function menu() {
    if (App.itemMenu('archivo')) return;
    for (const g of App.MENU) {
      const i = g.items.findIndex(it => it.id === 'reportes');
      if (i >= 0) { g.items.splice(i + 1, 0, { id: 'archivo', t: 'Consultar archivo', i: 'file', roles: ROLES_CONSULTA.slice() }); return; }
    }
  })();

  const B = { tabla: '', texto: '', desde: '', hasta: '', sucursal: '', res: null, total: 0, error: '' };
  const parametros = () => { const o = {}; const q = location.hash.split('?')[1] || ''; q.split('&').forEach(p => { const [k, v] = p.split('='); if (k) o[k] = decodeURIComponent((v || '').replace(/\+/g, ' ')); }); return o; };
  let nomSuc = id => '';

  App.pantalla('archivo', {
    async render(el) {
      const raiz = X.contenedor(el);
      if (ROLES_CONSULTA.indexOf(rol()) < 0) { raiz.innerHTML = '<div class="tarjeta vacio"><p>Su rol no consulta los archivos.</p></div>'; return; }
      const q = parametros();
      let auto = false;
      if (q.q != null || q.t != null) { B.texto = q.q || ''; B.tabla = q.t || ''; B.desde = ''; B.hasta = ''; auto = !!B.texto; try { history.replaceState(null, '', '#/archivo'); } catch (e) { /* nada */ } }
      if (soloVentas()) B.tabla = 'VENTAS';
      const corte = await cfg('archivo_corte', '');
      const al = await F6.alcance();
      const sucs = al.sucursales || [];
      const mapa = new Map((await Datos.listar('SUCURSALES')).map(s => [String(s.id), s.nombre]));
      nomSuc = id => mapa.get(String(id)) || '';
      if (B.sucursal && !sucs.some(s => mismo(s.id, B.sucursal))) B.sucursal = '';
      raiz.innerHTML = '<div class="titulo"><div><h1>Consultar archivo</h1><p>' +
        (corte ? 'Documentos cerrados <b>antes del ' + esc(fechaCorta(corte)) + '</b>, guardados en Drive. ' : 'Todavía no se archivó nada. ') +
        (soloVentas() ? 'Puede buscar las <b>notas de venta</b> de su sucursal para reimprimirlas o enviarlas. ' : '') + 'Necesita internet.</p></div></div>' +
        '<div class="filtros">' +
        (soloVentas() ? '' : '<div class="campo corto"><label for="aTipo">Tipo</label>' + X.lista('aTipo', [['', 'Todos']].concat(TIPOS), B.tabla) + '</div>') +
        '<div class="campo"><label for="aTxt">Número, cliente o proveedor</label><input class="entrada" id="aTxt" autocomplete="off" placeholder="Ej. 15, V-SUC01-D02-000015 o Juan Pérez" value="' + esc(B.texto) + '"></div>' +
        '<div class="campo corto"><label for="aDes">Desde</label><input class="entrada" type="date" id="aDes" value="' + esc(B.desde) + '"></div>' +
        '<div class="campo corto"><label for="aHas">Hasta</label><input class="entrada" type="date" id="aHas" value="' + esc(B.hasta) + '"></div>' +
        (sucs.length > 1 ? '<div class="campo corto"><label for="aSuc">Sucursal</label>' + X.lista('aSuc', [['', 'Todas']].concat(sucs.map(s => [s.id, s.nombre])), B.sucursal) + '</div>' : '') +
        '<button type="button" class="btn btn-principal" id="aBuscar">' + App.ico('search') + 'Buscar</button></div><div id="aRes"></div>';
      const leer = () => {
        B.tabla = soloVentas() ? 'VENTAS' : ($('#aTipo', raiz) ? $('#aTipo', raiz).value : '');
        B.texto = $('#aTxt', raiz).value.trim(); B.desde = $('#aDes', raiz).value; B.hasta = $('#aHas', raiz).value;
        B.sucursal = $('#aSuc', raiz) ? $('#aSuc', raiz).value : '';
      };
      $('#aBuscar', raiz).onclick = () => { leer(); buscar(raiz); };
      $('#aTxt', raiz).onkeydown = ev => { if (ev.key === 'Enter') { leer(); buscar(raiz); } };
      $('#aRes', raiz).onclick = ev => { const tr = ev.target.closest('tr[data-i]'); if (tr && B.res) ver(B.res[Number(tr.dataset.i)]); };
      if (auto) buscar(raiz); else pintar(raiz);
    }
  });

  function pintar(raiz) {
    const c = $('#aRes', raiz);
    if (!c) return;
    if (B.error) { c.innerHTML = '<div class="msg msg-error">' + esc(B.error) + '</div>'; return; }
    if (!B.res) { c.innerHTML = '<p class="nota">Escriba un número o un nombre (o elija fechas) y toque <b>Buscar</b>.</p>'; return; }
    if (!B.res.length) { c.innerHTML = '<div class="tarjeta vacio"><p>No se encontró nada en los archivos con esos datos.</p></div>'; return; }
    const conTipo = !B.tabla;
    c.innerHTML = (B.total > B.res.length ? '<div class="msg msg-info">Se encontraron ' + B.total + '; se muestran los ' + B.res.length + ' más recientes. Escriba algo más para acotar.</div>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th>' + (conTipo ? '<th>Tipo</th>' : '') +
      '<th>Sucursal</th><th>Cliente / proveedor / detalle</th><th class="num">Total</th><th>Estado</th></tr></thead><tbody>' +
      B.res.map((f, i) => '<tr class="clic" data-i="' + i + '"><td><b>' + esc(String(f.numero || '').split('-').pop() || '—') + '</b><span class="sub">' + esc(f.numero || '') + '</span></td>' +
        '<td>' + esc(fechaCorta(f.fecha)) + '</td>' + (conTipo ? '<td>' + esc(UNO[f.tabla] || f.tabla) + '</td>' : '') +
        '<td>' + esc(nomSuc(f.sucursal_id) + (f.sucursal2_id ? ' → ' + nomSuc(f.sucursal2_id) : '')) + '</td><td>' + esc(f.nombre || '') + '</td>' +
        '<td class="num">' + (f.total === '' || f.total == null ? '' : esc(bs(num(f.total)))) + '</td><td>' + esc(estadoTxt(f.estado)) + '</td></tr>').join('') +
      '</tbody></table></div><p class="nota">Toque un documento para verlo, imprimirlo o enviarlo.</p>';
  }
  const estadoTxt = e => ({ ANULADO: 'Anulado', ACTIVO: 'Vigente', CERRADA: 'Cerrada', RECIBIDO: 'Recibido', RECHAZADO: 'Rechazado', TERMINADA: 'Terminada',
    CONVERTIDA: 'Convertida en venta' })[String(e || '')] || String(e || '');

  async function buscar(raiz) {
    if (sinRed()) { B.error = 'Necesita internet para consultar los archivos.'; return pintar(raiz); }
    if (!B.texto && !B.desde && !B.hasta) { B.error = ''; B.res = null; pintar(raiz); return App.aviso('Escriba un número o un nombre, o elija fechas.', 'info'); }
    B.error = '';
    const c = $('#aRes', raiz);
    if (c) c.innerHTML = '<div class="f10-cargando">Buscando en los archivos…</div>';
    try {
      const r = await Api.llamar('archivoBuscar', { tabla: B.tabla, texto: B.texto, desde: B.desde, hasta: B.hasta, sucursal_id: B.sucursal }, Sesion.actual.token, { segundos: 120 });
      B.res = r.resultados || []; B.total = r.total || B.res.length;
    } catch (e) { B.res = null; B.error = errorTexto(e); }
    pintar(raiz);
  }

  // ---------- Ver un documento archivado ----------
  async function ver(f) {
    if (!f) return;
    if (sinRed()) return App.aviso('Necesita internet para traer el documento.', 'error');
    App.cargando('Trayendo el documento de Drive…');
    let r;
    try { r = await Api.llamar('archivoDocumento', { tabla: f.tabla, doc_id: f.doc_id }, Sesion.actual.token, { segundos: 180 }); }
    catch (e) { App.cargando(null); return App.aviso(errorTexto(e), 'error', 8); }
    App.cargando(null);
    OV.doc = mapaDe(r.tablas);
    const doc = OV.doc[f.tabla] && OV.doc[f.tabla].get(String(f.doc_id));
    if (!doc) return App.aviso('No se encontró el documento en su archivo de Drive.', 'error');
    let c = null;
    try { c = await Catalogo.cargar(); } catch (e) { c = null; }
    const lineas = Array.from((OV.doc[DETALLE_DE[f.tabla]] || new Map()).values()).sort((a, b) => num(a.orden) - num(b.orden));
    const nombreLinea = x => {
      const p = c && x.producto_id ? c.porId.get(String(x.producto_id)) : null;
      if (f.tabla === 'PAGOS_CLIENTES') { const v = OV.doc.VENTAS && OV.doc.VENTAS.get(String(x.venta_id)); return 'Nota ' + (v ? v.numero : ''); }
      return x.descripcion || x.concepto || x.nombre || (p ? (p.codigo ? p.codigo + ' · ' : '') + p.nombre : '') || '—';
    };
    const cant = x => x.cantidad_enviada != null && x.cantidad_enviada !== '' ? x.cantidad_enviada : x.cantidad != null && x.cantidad !== '' ? x.cantidad :
      x.cantidad_unidades != null && x.cantidad_unidades !== '' ? x.cantidad_unidades : x.cantidad_solicitada != null ? x.cantidad_solicitada : x.diferencia;
    const monto = x => x.subtotal !== undefined && x.subtotal !== '' ? x.subtotal : x.monto !== undefined && x.monto !== '' ? x.monto : x.monto_aplicado;
    const conMonto = lineas.some(x => monto(x) !== undefined && monto(x) !== '');
    const tabla = lineas.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Detalle</th><th class="num">Cantidad</th>' +
      (conMonto ? '<th class="num">Monto</th>' : '') + '</tr></thead><tbody>' + lineas.slice(0, 60).map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(nombreLinea(x)) + '</td>' +
      '<td class="num">' + (cant(x) === undefined || cant(x) === '' ? '' : esc(fmt(num(cant(x))))) + '</td>' + (conMonto ? '<td class="num">' + (monto(x) === undefined || monto(x) === '' ? '' : esc(bs(num(monto(x))))) + '</td>' : '') +
      '</tr>').join('') + '</tbody></table></div>' + (lineas.length > 60 ? '<p class="nota">… y ' + (lineas.length - 60) + ' más (salen todas en el PDF).</p>' : '') : '';
    const id = String(f.doc_id);
    const ACC = {
      VENTAS: [['PDF', () => F7.imprimirDocumento('VENTA', id, false)], ['Ticket', () => F7.ticketDocumento('VENTA', id)], ['WhatsApp', () => F7.whatsappDocumento('VENTA', id)]],
      COTIZACIONES: [['PDF', () => F7.imprimirDocumento('COT', id, false)], ['Ticket', () => F7.ticketDocumento('COT', id)], ['WhatsApp', () => F7.whatsappDocumento('COT', id)]],
      PAGOS_CLIENTES: [['Recibo', () => F7.imprimirRecibo(id)], ['Ticket', () => F7.ticketRecibo(id)]],
      COMPRAS: [['PDF', () => F10.docs.pdfCompra(id)]],
      AJUSTES: [['PDF', () => F10.docs.pdfAjuste(id)]],
      DEVOLUCIONES: [['PDF', () => F9.pdfDevolucion(id)], ['Ticket', () => F10.docs.ticketDevolucion(id)]],
      PEDIDOS: [['PDF', () => F8.pdfPedido(id)]],
      TRASPASOS: [['PDF (guía)', () => F8.pdfTraspaso(id)]],
      CAJAS: [['Cierre (carta)', () => F7.imprimirCierre(doc, 'carta')], ['Cierre (ticket)', () => F7.imprimirCierre(doc, 'ticket')]],
      LISTAS_PRODUCTOS: [['PDF', () => F9.pdfLista(id)]]
    };
    const botones = (ACC[f.tabla] || []).map(([t, fn]) => ({ t: t, clase: 'btn-borde', accion: () => {
      try { const p = fn(); if (p && p.catch) p.catch(e => App.aviso(e.message || String(e), 'error', 7)); }
      catch (e) { App.aviso('No disponible en esta versión de la app: ' + (e.message || e), 'error', 7); }
      return false;   // la ventana sigue abierta (puede imprimir otra cosa)
    } }));
    const dato = (a, b) => b ? '<div><small>' + esc(a) + '</small><b>' + esc(b) + '</b></div>' : '';
    App.modal({ titulo: (UNO[f.tabla] || 'Documento') + ' ' + (String(f.numero || '').split('-').pop() || ''),
      html: '<div class="msg msg-info" style="margin-top:0">Documento <b>archivado</b> (traído de Drive): se puede ver, imprimir o enviar; no se modifica.</div>' +
        '<div class="f105-datos">' + dato('Número', f.numero) + dato('Fecha', fechaCorta(f.fecha)) + dato('Sucursal', nomSuc(f.sucursal_id) + (f.sucursal2_id ? ' → ' + nomSuc(f.sucursal2_id) : '')) +
        dato(f.tabla === 'COMPRAS' ? 'Proveedor' : 'Cliente / detalle', f.nombre) + dato('Total', f.total === '' || f.total == null ? '' : bs(num(f.total))) +
        dato('Estado', estadoTxt(f.estado)) + '</div>' + tabla,
      botones: botones.concat([{ t: 'Cerrar', clase: 'btn-principal' }]) });
  }

  // Estilo de los datos del documento
  (function () {
    if (document.getElementById('f105c-css')) return;
    const st = document.createElement('style');
    st.id = 'f105c-css';
    st.textContent = '.f105-datos{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.f105-datos small{display:block;opacity:.7;font-size:.8em}';
    document.head.appendChild(st);
  })();

  // ============================================================
  //  3) "BUSCAR EN LOS ARCHIVOS" en las pantallas de documentos
  // ============================================================
  const PANTALLAS = { ventas: 'VENTAS', cotizaciones: 'COTIZACIONES', compras: 'COMPRAS', pedidos: 'PEDIDOS', traspasos: 'TRASPASOS', caja: 'CAJAS', pagos: 'PAGOS_CLIENTES' };
  const puedeEnPantalla = t => soloVentas() ? t === 'VENTAS' : GER.indexOf(rol()) >= 0;
  let decorando = false;
  async function decorarPantallas() {
    if (decorando || !Sesion.actual) return;
    const t = PANTALLAS[App.actual()];
    if (!t || !puedeEnPantalla(t) || $('[data-f105-buscar]')) return;
    const filtros = $('#contenido .filtros');
    if (!filtros) return;
    decorando = true;
    try {
      const corte = await cfg('archivo_corte', '');
      if (!corte || $('[data-f105-buscar]') || PANTALLAS[App.actual()] !== t) return;
      filtros.insertAdjacentHTML('afterend', '<p class="nota" data-f105-buscar="' + t + '">¿No encuentra un documento de antes del ' + esc(fechaCorta(corte)) + '? ' +
        '<a href="#/archivo?t=' + t + '" data-f105-buscar-ir="' + t + '">Buscar en los archivos</a></p>');
    } finally { decorando = false; }
  }
  document.addEventListener('click', ev => {
    const a = ev.target.closest && ev.target.closest('[data-f105-buscar-ir]');
    if (!a) return;
    ev.preventDefault();
    const filtros = $('#contenido .filtros');
    const inp = filtros && Array.from(filtros.querySelectorAll('input')).find(i => ['search', 'text', ''].indexOf(i.type || '') >= 0 && i.value.trim());
    location.hash = '#/archivo?t=' + a.dataset.f105BuscarIr + '&q=' + encodeURIComponent(inp ? inp.value.trim() : '');
  }, true);

  // ============================================================
  //  4) REPORTES: "Traer detalle de los archivos" · KARDEX: "Ver meses archivados"
  // ============================================================
  const V = ['VENTAS', 'VENTAS_DETALLE', 'VENTAS_PAGOS', 'PAGOS_CLIENTES', 'PAGOS_CLIENTES_DETALLE', 'DEVOLUCIONES', 'DEVOLUCIONES_DETALLE'];
  const DETALLE = {
    resumen: V.concat(['CAJAS', 'CAJA_MOVIMIENTOS']), ventas: V, ganancias: V,
    flujo: V.concat(['CAJAS', 'CAJA_MOVIMIENTOS', 'COMPRAS', 'PAGOS_PROVEEDORES']),
    'pagos-clientes': ['PAGOS_CLIENTES', 'PAGOS_CLIENTES_DETALLE', 'VENTAS'], cajas: ['CAJAS', 'CAJA_MOVIMIENTOS'],
    compras: ['COMPRAS', 'COMPRAS_DETALLE', 'PAGOS_PROVEEDORES'], ajustes: ['AJUSTES', 'AJUSTES_DETALLE', 'TRASPASOS', 'TRASPASOS_DETALLE'],
    devoluciones: ['DEVOLUCIONES', 'DEVOLUCIONES_DETALLE', 'VENTAS'], logistica: ['PEDIDOS', 'PEDIDOS_DETALLE', 'TRASPASOS', 'TRASPASOS_DETALLE'],
    cambios: ['HISTORIAL_CAMBIOS'],
    'descuentos-anulaciones': ['VENTAS', 'VENTAS_DETALLE', 'COTIZACIONES', 'COMPRAS', 'PAGOS_CLIENTES', 'PAGOS_PROVEEDORES', 'AJUSTES', 'DEVOLUCIONES', 'CAJAS',
      'CAJA_MOVIMIENTOS', 'TRASPASOS', 'PEDIDOS'],
    kardex: ['MOVIMIENTOS']
  };
  const DE_ALMACEN = ['kardex', 'compras', 'ajustes', 'logistica', 'cambios'];
  const MAX_MESES = 6;
  const finDeMes = m => { const y = Number(m.slice(0, 4)), k = Number(m.slice(5, 7)); return sumarDias((k === 12 ? (y + 1) + '-01' : y + '-' + String(k + 1).padStart(2, '0')) + '-01', -1); };

  F10.archivo.puedeTraer = id => !!DETALLE[id] && (GER.indexOf(rol()) >= 0 || (rol() === ALM && DE_ALMACEN.indexOf(id) >= 0));
  /** ¿El detalle traído cubre este reporte y este periodo? */
  F10.archivo.cubre = (id, r) => {
    const c = OV.cubre;
    if (!c || !DETALLE[id] || !DETALLE[id].every(t => c.tablas.has(t))) return false;
    if (c.producto && (id !== 'kardex' || !mismo(c.producto, F.producto))) return false;
    const fin = r[1] < c.corte ? r[1] : sumarDias(c.corte, -1);
    return r[0] >= c.desde && fin <= c.hasta;
  };

  async function traerDetalle(repId) {
    const rep = F10.REPORTES.find(x => x.id === repId);
    if (!rep || !DETALLE[repId]) return;
    const corte = await cfg('archivo_corte', '');
    if (!corte) return;
    const porDia = (rep.filtros || []).indexOf('dia') >= 0 && (rep.filtros || []).indexOf('periodo') < 0;
    const r = porDia ? [F.dia || hoy(), F.dia || hoy()] : F10.rango();
    const tablas = DETALLE[repId];
    const conMov = tablas.indexOf('MOVIMIENTOS') >= 0;
    const ultimo = sumarDias(corte, -1);
    const fin = conMov || r[1] >= corte ? ultimo : r[1];   // el kardex necesita todo hasta el corte (para el saldo)
    const mesIni = r[0].slice(0, 7), mesFin = fin.slice(0, 7);
    let lista = [];
    try { lista = JSON.parse(await cfg('archivo_meses', '[]') || '[]'); } catch (e) { lista = []; }
    const meses = lista.map(x => String(x.mes)).filter(m => m >= mesIni && m <= mesFin).sort();
    if (!meses.length) return App.aviso('No hay meses archivados en ese periodo.', 'info');
    if (meses.length > MAX_MESES) return App.aviso('Ese periodo tiene ' + meses.length + ' meses archivados: elija uno con hasta ' + MAX_MESES + '.', 'error', 8);
    const producto = repId === 'kardex' ? (F.producto || '') : '';
    if (repId === 'kardex' && !producto) return App.aviso('Elija primero el producto.', 'info');
    if (sinRed()) return App.aviso('Necesita internet para traer el detalle de los archivos.', 'error');
    App.cargando('Trayendo el detalle de ' + meses.length + ' mes(es) archivado(s)… puede tardar un minuto.');
    let res;
    try { res = await Api.llamar('archivoDetalle', { meses: meses, tablas: tablas, producto_id: producto }, Sesion.actual.token, { segundos: 300 }); }
    catch (e) { App.cargando(null); return App.aviso(errorTexto(e), 'error', 8); }
    App.cargando(null);
    OV.det = mapaDe(res.tablas);
    OV.cubre = { desde: mesIni + '-01', hasta: conMov ? ultimo : finDeMes(mesFin), corte: corte, tablas: new Set(tablas), producto: producto, saldos: conMov };
    F10.archivo.meses = res.meses || meses;
    App.aviso('Detalle traído de los archivos: ' + fmt(res.total || 0, 0) + ' registros.', 'ok', 6);
    F10._.refrescar();
    return res;
  }
  document.addEventListener('click', ev => {
    const t = ev.target.closest && ev.target.closest('[data-f105-traer], [data-f105-quitar]');
    if (!t) return;
    ev.preventDefault();
    if (t.dataset.f105Quitar) { soltarDetalle(); F10._.refrescar(); return; }
    traerDetalle(t.dataset.f105Traer);
  }, true);

  let espera = null;
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(decorarPantallas, 120); }).observe(document.documentElement, { childList: true, subtree: true });

  Object.assign(F10.archivo, { traerDetalle: traerDetalle, ver: ver, soltarDetalle: soltarDetalle, _ov: OV, _ajustarSaldos: ajustarSaldos, _mapaDe: mapaDe });
})();
