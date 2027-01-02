/**
 * ============================================================
 *  FASE 10 — PARTE 3: DOCUMENTOS PARA IMPRIMIR Y REPORTES DE CONTROL
 * ============================================================
 *  Va DESPUÉS de js/fase10-reportes.js y js/fase10-inventario.js. No cambia los archivos de otras fases:
 *  agrega botones en las ventanas que ya existen.
 *
 *  Documentos (PDF carta con logo y colores; WhatsApp / descargar):
 *   - Compra / ingreso       botón "PDF" en la ventana de la compra (Compras / Cuentas por pagar)
 *   - Ajuste de inventario   botón "PDF" en la ventana del ajuste
 *   - Pago a proveedor       botón "PDF" en cada pago (Cuentas por pagar → Pagos registrados y en la compra)
 *   - Nota de devolución     botón "Ticket" (58/80 mm) en la ventana de la devolución (el PDF carta ya existía)
 *   - Hoja de conteo         reporte "Hoja de conteo en blanco" (también botón en Ajustes de inventario)
 *   - Kardex de un producto  botón "Kardex" en Productos de la sucursal → Editar (abre el reporte con su PDF)
 *
 *  Reportes nuevos (grupo Control, AG · ADM · CONTADOR):
 *   - descuentos-anulaciones  En el equipo (sin internet): descuentos por usuario (con el límite de su rol)
 *                             y todo lo anulado (notas, compras, pagos, ajustes, devoluciones, caja, envíos).
 *   - bitacora                Del servidor (necesita internet): AUDITORIA, quién hizo qué y cuándo.
 *   - actividad               Del servidor: acciones, inicios de sesión y sincronizaciones por usuario.
 *     Servidor: Fase10.gs (acción "reporteControl").
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.registrar) { console.warn('fase10-documentos.js necesita js/fase10-reportes.js antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, ALM = R.ALM;
  const GER = [AG, ADM, CON], INV = [AG, ADM, CON, ALM];
  const X = F6.util;
  const txt = X.txt, n0 = X.n0, red = X.red, fmt = X.fmt, mismo = X.mismo, hoy = X.hoy, fechaCorta = X.fechaCorta;
  const T = F10._, F = F10.filtros;
  const esc = U.esc, bs = v => U.bs(v);
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const anulado = x => !!x && x.estado === 'ANULADO';
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const corto = n => String(n || '').split('-').pop();
  const NOMBRE_PRES = { UNIDAD: 'unidad', PAQUETE: 'paquete', CAJA: 'caja' };

  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u.nombre]));
    return id => m.get(String(id)) || '';
  }
  async function nombresLista(lista, def) {
    const m = new Map(def || []);
    try { (await Datos.lista(lista)).forEach(l => m.set(String(l.codigo), l.nombre)); } catch (e) { /* sin lista */ }
    return c => m.get(String(c)) || String(c || '—');
  }
  async function empresaYSucursal(sucId, empId) {
    const suc = await Datos.obtener('SUCURSALES', sucId) || {};
    const e = await Datos.obtener('EMPRESAS', empId || suc.empresa_id) || {};
    return { suc: suc, e: e };
  }
  function motor() {
    if (!window.PDFDoc || !PDFDoc.motor) { App.aviso('Falta js/fase7-pdf.js (Fase 8).', 'error'); return null; }
    return PDFDoc.motor;
  }

  // ============================================================
  //  PDF: COMPRA / INGRESO DE MERCADERÍA
  // ============================================================
  async function pdfCompra(id) {
    const M = motor(); if (!M) return;
    return M.conCarga('Preparando el PDF de la compra…', async () => {
      const x = await Datos.obtener('COMPRAS', id);
      if (!x) throw new Error('No se encontró la compra.');
      const { suc, e } = await empresaYSucursal(x.sucursal_id, x.empresa_id);
      const c = await Catalogo.cargar();
      const nomU = await nombresUsuarios();
      const prov = x.proveedor_id ? await Datos.obtener('PROVEEDORES', x.proveedor_id) : null;
      const det = (await Datos.listar('COMPRAS_DETALLE', d => mismo(d.compra_id, x.id)));
      const pagos = (await Datos.listar('PAGOS_PROVEEDORES', p => mismo(p.compra_id, x.id))).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
      const metodos = await nombresLista('METODO_PAGO', [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta']]);
      const pagado = red(pagos.filter(p => !anulado(p)).reduce((s, p) => s + n0(p.monto), 0), 2);
      const credito = x.tipo_pago === 'CREDITO';
      const saldo = credito && !anulado(x) ? Math.max(red(n0(x.total) - pagado, 2), 0) : 0;
      const metodoTr = (F6.NOMBRE_METODO || {})[x.metodo_prorrateo] || '';
      const n = corto(x.numero);
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'COMPRA / INGRESO', numero: n });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'COMPRA / INGRESO', lineas: ['N.º ' + n, 'Fecha: ' + fechaCorta(x.fecha)].concat(x.nro_doc_proveedor ? ['Factura: ' + x.nro_doc_proveedor] : []) });
      if (anulado(x)) M.anulado(H, 'COMPRA ANULADA: ' + (x.motivo_anulacion || ''));
      M.datos(H, [['Proveedor', prov ? prov.razon_social : 'Sin proveedor'], ['NIT', (prov && prov.nit) || '—'], ['Sucursal', suc.nombre || ''], ['Registró', nomU(x.creado_por)],
        ['Pago', credito ? 'Crédito · vence ' + fechaCorta(x.fecha_vencimiento) : 'Contado'], ['Factura / nota', x.nro_doc_proveedor || '—']].concat(x.responsable ? [['Responsable', x.responsable]] : []));
      let unid = 0;
      M.tabla(H, [{ t: '#', w: 18, a: 'r' }, { t: 'Código', w: 56 }, { t: 'Producto', w: 0 }, { t: 'Cantidad', w: 64, a: 'r' }, { t: 'Costo', w: 58, a: 'r' },
        { t: 'Subtotal', w: 62, a: 'r' }, { t: 'Transporte', w: 54, a: 'r' }, { t: 'Costo final c/u', w: 62, a: 'r' }],
      det.map((d, k) => {
        const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        const pres = d.presentacion && d.presentacion !== 'UNIDAD';
        unid += n0(d.cantidad_unidades);
        return [String(k + 1), [{ t: p.codigo, s: 7.5 }], [{ t: p.nombre, b: true }].concat(c.nombreMarca(p.marca_id) ? [{ t: c.nombreMarca(p.marca_id), s: 7, c: H.gris }] : []),
          [{ t: fmt(d.cantidad) + ' ' + (pres ? NOMBRE_PRES[d.presentacion] + '(s)' : (p.unidad || 'u')).toLowerCase() }].concat(pres ? [{ t: '= ' + fmt(d.cantidad_unidades) + ' u', s: 7, c: H.gris }] : []),
          [{ t: bs(d.costo_presentacion) }].concat(pres && n0(d.factor) ? [{ t: bs(red(n0(d.costo_presentacion) / n0(d.factor), 4)) + ' c/u', s: 7, c: H.gris }] : []),
          bs(d.subtotal), n0(d.transporte_asignado) ? bs(d.transporte_asignado) : '—', [{ t: bs(d.costo_final_unidad), b: true }]];
      }), { cebra: true, s: 8 });
      M.datos(H, [['Productos', det.length + ' · ' + fmt(unid) + ' unidades'], ['Mercadería', bs(x.subtotal)],
        ['Transporte', n0(x.gasto_transporte) ? bs(x.gasto_transporte) + (metodoTr ? ' (' + metodoTr + ')' : '') : '—'], ['Costo que entra', bs(red(n0(x.subtotal) + n0(x.gasto_transporte), 2))],
        ['A pagar al prov.', bs(x.total) + (n0(x.total) > n0(x.subtotal) + 0.005 ? ' (incluye transporte)' : '')], credito ? ['Saldo', bs(saldo)] : ['Pagado', 'Al contado']],
      { colores: { Saldo: saldo > 0.005 ? H.rojo : H.negro } });
      if (x.observacion) H.parrafo('Observación: ' + x.observacion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 8.5, H.f.i, H.gris);
      if (pagos.length) {
        M.subtitulo(H, 'Pagos al proveedor');
        M.tabla(H, [{ t: 'Pago', w: 0 }, { t: 'Fecha', w: 80 }, { t: 'Método', w: 110 }, { t: 'Monto', w: 90, a: 'r' }, { t: 'Estado', w: 70 }],
          pagos.map(p => [p.numero, fechaCorta(p.fecha), metodos(p.metodo_pago) + (p.referencia ? ' · ' + p.referencia : ''), bs(p.monto), anulado(p) ? 'Anulado' : 'Vigente']), { s: 8 });
      }
      M.firmas(H, ['Entregó', prov ? prov.razon_social : 'Proveedor / transportista'], ['Recibió conforme', nomU(x.creado_por) || 'Almacén']);
      M.pies(H);
      H.pdf.setTitle(M.limpio('Compra ' + n));
      M.entregar(await H.pdf.save(), M.nombreArchivo('Compra ' + n + ' - ' + (prov ? prov.razon_social : 'sin proveedor')),
        { telefono: prov && prov.telefono, mensaje: 'Compra N.º ' + n + ' · ' + (e.nombre || '') + ' · ' + bs(x.total) });
      return true;
    });
  }

  // ============================================================
  //  PDF: AJUSTE DE INVENTARIO
  // ============================================================
  async function pdfAjuste(id) {
    const M = motor(); if (!M) return;
    return M.conCarga('Preparando el PDF del ajuste…', async () => {
      const x = await Datos.obtener('AJUSTES', id);
      if (!x) throw new Error('No se encontró el ajuste.');
      const { suc, e } = await empresaYSucursal(x.sucursal_id, x.empresa_id);
      const c = await Catalogo.cargar();
      const nomU = await nombresUsuarios();
      const motivos = await nombresLista('MOTIVO_AJUSTE', [['CONTEO', 'Conteo físico'], ['MERMA', 'Merma'], ['DANO', 'Daño'], ['VENCIMIENTO', 'Vencimiento'], ['PERDIDA', 'Pérdida / robo'], ['ERROR_REGISTRO', 'Error de registro'], ['OTRO', 'Otro']]);
      const ps = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', p => mismo(p.sucursal_id, x.sucursal_id))).map(p => [String(p.producto_id), p]));
      const det = await Datos.listar('AJUSTES_DETALLE', d => mismo(d.ajuste_id, x.id));
      const conteo = x.tipo === 'CONTEO';
      let mas = 0, menos = 0, valor = 0;
      det.forEach(d => { const q = n0(d.diferencia); if (q > 0) mas += q; else menos += q; valor += q * n0(d.costo_unitario); });
      const n = corto(x.numero);
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'AJUSTE DE INVENTARIO', numero: n });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'AJUSTE DE INVENTARIO', lineas: ['N.º ' + n, 'Fecha: ' + fechaCorta(x.fecha), conteo ? 'Conteo físico' : 'Por cantidad (+/-)'] });
      if (anulado(x)) M.anulado(H, 'AJUSTE ANULADO: ' + (x.motivo_anulacion || ''));
      M.datos(H, [['Sucursal', suc.nombre || ''], ['Motivo', motivos(x.motivo)], ['Tipo', conteo ? 'Conteo físico' : 'Por cantidad'], ['Registró', nomU(x.creado_por)]]
        .concat(x.observacion ? [['Observación', x.observacion]] : []));
      const cols = [{ t: '#', w: 18, a: 'r' }, { t: 'Código', w: 56 }, { t: 'Producto', w: 0 }, { t: 'Ubicación', w: 56 }, { t: 'Sistema', w: 50, a: 'r' }]
        .concat(conteo ? [{ t: 'Contado', w: 50, a: 'r' }] : [], [{ t: 'Diferencia', w: 56, a: 'r' }, { t: 'Costo c/u', w: 56, a: 'r' }, { t: 'Valor', w: 62, a: 'r' }]);
      const filas = det.map((d, k) => {
        const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        const q = n0(d.diferencia), cz = v => Catalogo.textoPiezas(v, ps.get(String(d.producto_id)), p) || fmt(v);   // Fase 12.5.17
        return [String(k + 1), [{ t: p.codigo, s: 7.5 }], [{ t: p.nombre, b: true }].concat(d.observacion ? [{ t: d.observacion, s: 7, c: H.gris }] : []),
          (ps.get(String(d.producto_id)) || {}).ubicacion || '', cz(d.stock_sistema)].concat(conteo ? [cz(d.cantidad_contada)] : [],
          [[{ t: (q > 0 ? '+' : '') + cz(q), b: true, c: q < 0 ? H.rojo : undefined }], n0(d.costo_unitario) ? bs(d.costo_unitario) : '—', q && n0(d.costo_unitario) ? bs(red(q * n0(d.costo_unitario), 2)) : '—']);
      });
      filas.push(['', '', [{ t: 'TOTAL', b: true }], '', ''].concat(conteo ? [''] : [], [[{ t: '+' + fmt(mas) + ' / ' + fmt(menos), b: true }], '', [{ t: bs(red(valor, 2)), b: true, c: valor < 0 ? H.rojo : undefined }]]));
      M.tabla(H, cols, filas, { cebra: true, s: 8 });
      H.parrafo('Valores al precio de adquisición del momento del ajuste.', M.MARGEN, M.ANCHO - 2 * M.MARGEN, 8, H.f.i, H.gris);
      M.firmas(H, [conteo ? 'Contó' : 'Realizó', nomU(x.creado_por)], ['Autorizó', 'Encargado / administrador']);
      M.pies(H);
      H.pdf.setTitle(M.limpio('Ajuste ' + n));
      M.entregar(await H.pdf.save(), M.nombreArchivo('Ajuste ' + n + ' - ' + (suc.nombre || '')), { mensaje: 'Ajuste de inventario N.º ' + n + ' · ' + (suc.nombre || '') });
      return true;
    });
  }

  // ============================================================
  //  PDF: COMPROBANTE DE PAGO A PROVEEDOR
  // ============================================================
  async function pdfPago(id) {
    const M = motor(); if (!M) return;
    return M.conCarga('Preparando el comprobante…', async () => {
      const p = await Datos.obtener('PAGOS_PROVEEDORES', id);
      if (!p) throw new Error('No se encontró el pago.');
      const { suc, e } = await empresaYSucursal(p.sucursal_id, p.empresa_id);
      const compra = p.compra_id ? await Datos.obtener('COMPRAS', p.compra_id) : null;
      const prov = p.proveedor_id ? await Datos.obtener('PROVEEDORES', p.proveedor_id) : null;
      const nomU = await nombresUsuarios();
      const metodos = await nombresLista('METODO_PAGO', [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta'], ['CHEQUE', 'Cheque']]);
      const todos = compra ? (await Datos.listar('PAGOS_PROVEEDORES', y => mismo(y.compra_id, compra.id) && !anulado(y))) : [];
      const hasta = todos.filter(y => String(y.fecha) < String(p.fecha) || (String(y.fecha) === String(p.fecha) && String(y.numero) <= String(p.numero)));
      const pagadoHasta = red(hasta.reduce((s, y) => s + n0(y.monto), 0) + (anulado(p) ? n0(p.monto) : 0), 2);
      const saldoActual = compra ? Math.max(red(n0(compra.total) - todos.reduce((s, y) => s + n0(y.monto), 0), 2), 0) : 0;
      const n = corto(p.numero);
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'PAGO A PROVEEDOR', numero: n });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'PAGO A PROVEEDOR', lineas: ['N.º ' + n, 'Fecha: ' + fechaCorta(p.fecha)] });
      if (anulado(p)) M.anulado(H, 'PAGO ANULADO: ' + (p.motivo_anulacion || ''));
      M.datos(H, [['Pagamos a', prov ? prov.razon_social : '—'], ['NIT', (prov && prov.nit) || '—'], ['La suma de', bs(p.monto)],
        ['Método', metodos(p.metodo_pago) + (p.referencia ? ' (ref. ' + p.referencia + ')' : '')], ['Sucursal', suc.nombre || ''], ['Registró', nomU(p.creado_por)]]);
      H.parrafo('Son: ' + (window.F7 && F7.enLetras ? F7.enLetras(p.monto) : bs(p.monto)), M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9, H.f.b);
      H.y += 8;
      if (compra) {
        M.subtitulo(H, 'A cuenta de la compra');
        M.tabla(H, [{ t: 'Compra', w: 0 }, { t: 'Fecha', w: 70 }, { t: 'Factura', w: 80 }, { t: 'Total compra', w: 80, a: 'r' }, { t: 'Pagado (con este)', w: 90, a: 'r' }, { t: 'Saldo hoy', w: 76, a: 'r' }],
          [[compra.numero, fechaCorta(compra.fecha), compra.nro_doc_proveedor || '—', bs(compra.total), bs(pagadoHasta), [{ t: bs(saldoActual), b: true, c: saldoActual > 0.005 ? H.rojo : undefined }]]], { s: 8.5 });
      }
      if (p.observacion) H.parrafo('Observación: ' + p.observacion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 8.5, H.f.i, H.gris);
      M.firmas(H, ['Entregué conforme', nomU(p.creado_por) || e.nombre || ''], ['Recibí conforme', prov ? prov.razon_social : 'Proveedor']);
      M.pies(H);
      H.pdf.setTitle(M.limpio('Pago ' + n));
      M.entregar(await H.pdf.save(), M.nombreArchivo('Pago ' + n + ' - ' + (prov ? prov.razon_social : '')),
        { telefono: prov && prov.telefono, mensaje: 'Comprobante de pago N.º ' + n + ' de ' + (e.nombre || '') + ' · ' + bs(p.monto) + (compra ? ' · compra ' + corto(compra.numero) : '') });
      return true;
    });
  }

  // ============================================================
  //  TICKET 58/80 mm: NOTA DE DEVOLUCIÓN
  // ============================================================
  async function ticketDevolucion(id) {
    const d = await Datos.obtener('DEVOLUCIONES', id);
    if (!d) return App.aviso('No se encontró la devolución.', 'error');
    const { suc, e } = await empresaYSucursal(d.sucursal_id, d.empresa_id);
    const lineas = (await Datos.listar('DEVOLUCIONES_DETALLE', x => mismo(x.devolucion_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const nomU = await nombresUsuarios();
    const motivos = await nombresLista('MOTIVO_DEVOLUCION', [['MAL_ESTADO', 'Producto en mal estado'], ['EQUIVOCADO', 'Se equivocó de producto'], ['NO_SIRVE', 'No le sirvió'], ['OTRO', 'Otro']]);
    const metodos = await nombresLista('METODO_PAGO', [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta']]);
    const fila = (a, b, cls) => '<div class="fila' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><span>' + b + '</span></div>';
    const logo = e.logo_url ? (Catalogo.urlImagen(e.logo_url) || App.urlImagen(e.logo_url)) : '';
    const tk = (logo ? '<img class="logo" src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') + '<div class="c b g">' + esc(e.nombre || '') + '</div>' +
      '<div class="c">' + esc(suc.nombre || '') + '</div>' + (suc.telefono || e.telefono ? '<div class="c chico">Tel. ' + esc(suc.telefono || e.telefono) + '</div>' : '') +
      '<div class="sep"></div><div class="c b">NOTA DE DEVOLUCIÓN</div><div class="c">N.º ' + esc(corto(d.numero)) + ' · ' + esc(U.fechaCorta(d.fecha || d.creado_en)) + '</div>' +
      (anulado(d) ? '<div class="c b">*** ANULADA ***</div>' : '') + '<div class="sep"></div>' +
      fila('Cliente', esc(d.cliente_nombre || 'Cliente general')) + fila('Nota de venta', esc(d.venta_numero ? corto(d.venta_numero) : 'Sin nota')) + fila('Motivo', esc(motivos(d.motivo))) +
      '<div class="sep"></div>' + lineas.map(x => '<div>' + esc(x.descripcion || '') + '</div>' +
        fila((x.presentacion === 'PIEZA' && n0(x.factor) > 0 ? fmt(x.cantidad) + ' pieza x ' + bs(n0(x.precio_unitario) * n0(x.factor)) : fmt(x.cantidad_unidades) + ' x ' + bs(x.precio_unitario)) + (x.reingresa_stock === 'SI' ? '' : ' (mal estado)'), bs(x.subtotal), 'chico')).join('') +
      '<div class="sep"></div>' + fila('TOTAL DEVUELTO', bs(d.total), 'b') +
      (n0(d.monto_deuda) ? fila('Descontado de la deuda', bs(d.monto_deuda)) : '') +
      (n0(d.monto_caja) ? fila('Entregado (' + esc(metodos(d.metodo_devolucion)) + ')', bs(d.monto_caja)) : '') +
      (d.observacion ? '<div class="chico">' + esc(d.observacion) + '</div>' : '') +
      '<div class="sep"></div><div class="c chico">Atendió: ' + esc(nomU(d.creado_por)) + '</div>' +
      '<div style="margin-top:22px;border-top:1px solid #000"></div><div class="c chico">Recibí conforme (cliente)</div>' +
      '<div class="sep"></div><div class="c chico">Impreso ' + esc(U.fechaCorta(U.ahoraISO())) + '</div>';
    F10.abrirTicket({ titulo: 'Devolución', sub: corto(d.numero), ticket: tk });
  }

  // ============================================================
  //  BOTONES EN LAS VENTANAS QUE YA EXISTEN
  // ============================================================
  const boton = (t, attrs) => '<button type="button" class="btn btn-borde" ' + attrs + '>' + App.ico('file') + esc(t) + '</button>';
  function decorar() {
    if (!Sesion.actual) return;
    // Ventanas: Compra, Ajuste, Devolución
    $$('.modal-fondo').forEach(f => {
      if (f.dataset.f10d) return;
      const h = $('header h2', f), pie = $('footer', f);
      if (!h || !pie) return;
      f.dataset.f10d = '1';
      const t = txt(h.textContent);
      let m;
      let html = '';
      if ((m = /^Compra\s+(\S+)$/.exec(t))) html = boton('PDF', 'data-f10doc="compra" data-num="' + esc(m[1]) + '"');
      else if ((m = /^Ajuste\s+(\S+)$/.exec(t))) html = boton('PDF', 'data-f10doc="ajuste" data-num="' + esc(m[1]) + '"');
      else if ((m = /^Devoluci[oó]n\s+(\S+)$/.exec(t))) html = boton('Ticket', 'data-f10doc="devolucion" data-num="' + esc(m[1]) + '"');
      if (!html) return;
      const ult = $$('.btn', pie).pop();
      if (ult) ult.insertAdjacentHTML('beforebegin', html); else pie.insertAdjacentHTML('beforeend', html);
    });
    // Pagos a proveedores: botón PDF junto al comprobante
    $$('[data-comp-ver], [data-comp-subir]').forEach(b => {
      const td = b.parentElement;
      if (!td || $('[data-f10-pago]', td)) return;
      td.insertAdjacentHTML('beforeend', ' <button type="button" class="btn btn-chico btn-borde" data-f10-pago="' + esc(b.dataset.compVer || b.dataset.compSubir) + '" title="Comprobante de pago en PDF">PDF</button>');
    });
    // Ajustes de inventario: botón "Hoja de conteo"
    if (App.actual() === 'ajustes' && INV.indexOf(rol()) >= 0) {
      const ref = $('[data-acc="nuevoConteo"]');
      if (ref && !$('[data-f10-conteo]')) ref.insertAdjacentHTML('beforebegin', boton('Hoja de conteo', 'data-f10-conteo="1" title="Imprimir una hoja en blanco para contar"'));
    }
  }
  let espera = null;
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(decorar, 60); }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('click', async ev => {
    const d = ev.target.closest && ev.target.closest('[data-f10doc], [data-f10-pago], [data-f10-conteo], [data-f10-kardex]');
    if (!d) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (d.dataset.f10Pago) return pdfPago(d.dataset.f10Pago);
    if (d.dataset.f10Conteo) {
      const s = $('#selSuc'), e = $('#selEmp');
      if (e && e.value) F.empresaId = e.value;
      F.sucursalId = s && s.value ? s.value : (App.contexto.sucursal ? App.contexto.sucursal.id : '');
      location.hash = '#/reportes?r=hoja-conteo';
      return;
    }
    if (d.dataset.f10Kardex) {
      const fondo = d.closest('.modal-fondo');
      F.empresaId = d.dataset.emp || F.empresaId; F.sucursalId = d.dataset.suc || ''; F.producto = d.dataset.f10Kardex; F.periodo = 'ANIO';
      if (fondo) fondo.remove();
      if (location.hash === '#/reportes?r=kardex') App.refrescarContexto(); else location.hash = '#/reportes?r=kardex';
      return;
    }
    const tabla = { compra: 'COMPRAS', ajuste: 'AJUSTES', devolucion: 'DEVOLUCIONES' }[d.dataset.f10doc];
    const x = (await Datos.listar(tabla, y => y.numero === d.dataset.num))[0];
    if (!x) return App.aviso('No se encontró el documento ' + d.dataset.num + '.', 'error');
    if (d.dataset.f10doc === 'compra') return pdfCompra(x.id);
    if (d.dataset.f10doc === 'ajuste') return pdfAjuste(x.id);
    return ticketDevolucion(x.id);
  }, true);

  // Productos de la sucursal → Editar: botón "Kardex"
  window.addEventListener('ferreteria:form-ps', ev => {
    const d = ev.detail || {};
    if (INV.indexOf(rol()) < 0 || !d.modal || !d.producto || !d.sucursal) return;
    setTimeout(() => {
      const caja = $('.ps-botones', d.modal) || $('.ps-stock', d.modal);
      if (!caja || $('[data-f10-kardex]', d.modal)) return;
      caja.insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-chico btn-borde" data-f10-kardex="' + esc(d.producto.id) + '" data-suc="' + esc(d.sucursal.id) +
        '" data-emp="' + esc(d.sucursal.empresa_id || '') + '" title="Movimientos del producto (este año)">' + App.ico('file') + 'Kardex</button>');
    }, 0);
  });

  // ============================================================
  //  REPORTE: HOJA DE CONTEO EN BLANCO
  // ============================================================
  async function repConteo(rep, al) {
    if (al.sucs.length !== 1) return { titulo: 'Hoja de conteo', sub: 'elija una sucursal', kpis: [], secciones: [],
      avisos: [{ clase: 'msg-info', html: 'Elija <b>una sucursal</b> en el filtro <b>Sucursal</b>: la hoja se imprime para contar una sucursal a la vez.' }] };
    const suc = al.sucs[0];
    const c = await Catalogo.cargar();
    const st = await Catalogo.stocks(suc.id);
    const conStock = F.conStock === 'SI';
    let filas = (await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && x.estado !== 'INACTIVO'))
      .map(ps => ({ ps: ps, p: c.porId.get(String(ps.producto_id)), s: st.get(String(ps.producto_id)) || 0 })).filter(x => x.p && x.p.estado !== 'INACTIVO');
    if (F.incluir === 'CON_STOCK') filas = filas.filter(x => x.s !== 0);
    if (F.incluir === 'ESPECIALES') filas = filas.filter(x => x.ps.producto_especial === 'SI');
    const nom = (a, b) => txt(a.p.nombre).localeCompare(txt(b.p.nombre), 'es');
    const ubi = x => txt(x.ps.ubicacion);
    if (F.orden === 'NOMBRE') filas.sort(nom);
    else if (F.orden === 'CATEGORIA') filas.sort((a, b) => (c.rutaCategoria(a.p.categoria_id) || '~').localeCompare(c.rutaCategoria(b.p.categoria_id) || '~', 'es') || nom(a, b));
    else filas.sort((a, b) => (ubi(a) ? 0 : 1) - (ubi(b) ? 0 : 1) || ubi(a).localeCompare(ubi(b), 'es', { numeric: true }) || nom(a, b));
    const unidad = p => (p.unidad || 'u') + (n0(p.unidades_por_caja) > 1 ? ' · caja de ' + fmt(p.unidades_por_caja) : '') + (n0(p.unidades_por_paquete) > 1 ? ' · paq. de ' + fmt(p.unidades_por_paquete) : '');
    const datos = { suc: suc, empresa: al.empresa, conStock: conStock, filas: filas.map(x => ({ ubic: ubi(x), cod: x.p.codigo, nombre: x.p.nombre, marca: c.nombreMarca(x.p.marca_id),
      unidad: unidad(x.p), s: x.s })) };
    return { titulo: 'Hoja de conteo · ' + suc.nombre, pdfTitulo: 'HOJA DE CONTEO', sub: filas.length + ' producto(s) · impresa el ' + fechaCorta(hoy()),
      kpis: [{ t: 'Productos a contar', v: filas.length, tipo: 'num', clase: 'grande' }, { t: 'Ubicaciones', v: new Set(filas.map(ubi).filter(Boolean)).size, tipo: 'num' },
        { t: 'Sin ubicación', v: filas.filter(x => !ubi(x)).length, tipo: 'num', clase: filas.some(x => !ubi(x)) ? 'amarilla' : '' }],
      avisos: [{ clase: 'msg-info', html: 'Toque <b>PDF</b> para imprimir la hoja con casillas en blanco. Cuente en <b>unidades</b>. Después cargue lo contado en ' +
        '<a href="#/ajustes">Ajustes de inventario → Conteo físico</a>.' + (conStock ? '' : ' La hoja <b>no muestra el stock del sistema</b> (conteo a ciegas: es más confiable).') }],
      secciones: [{ titulo: 'Productos (' + filas.length + ')', cols: [{ t: 'Ubicación', k: 'txt' }, { t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Unidad', k: 'txt' }]
        .concat(conStock ? [{ t: 'Stock sistema', k: 'num' }] : [], [{ t: 'Contado', k: 'txt' }, { t: 'Observación', k: 'txt' }]),
      filas: datos.filas.map(x => [x.ubic || '—', x.cod, { t: x.nombre, sub: x.marca }, x.unidad].concat(conStock ? [x.s] : [], ['', ''])) }],
      pdfPropio: () => pdfConteo(datos), nombreArchivo: 'Hoja de conteo ' + suc.nombre + ' ' + hoy() };
  }

  async function pdfConteo(d) {
    const M = motor(); if (!M) return;
    return M.conCarga('Preparando la hoja de conteo…', async () => {
      const e = d.empresa || {}, suc = d.suc;
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'HOJA DE CONTEO', numero: '' });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'HOJA DE CONTEO', lineas: [suc.nombre || '', 'Impresa: ' + fechaCorta(hoy()), d.filas.length + ' producto(s)'] });
      M.datos(H, [['Sucursal', suc.nombre || ''], ['Fecha conteo', '____ / ____ / ________'], ['Contó', '_________________________'], ['Revisó', '_________________________']]);
      H.parrafo('Cuente cada producto y escriba la cantidad en UNIDADES en la casilla "Contado" (si cuenta cajas, multiplique por las unidades de la caja). ' +
        'Si un producto no está, escriba 0. Anote en "Observación" lo dañado o vencido.', M.MARGEN, M.ANCHO - 2 * M.MARGEN, 8.5, H.f.r, H.gris);
      H.y += 6;
      const x0 = M.MARGEN, W = M.ANCHO - 2 * M.MARGEN;
      const cols = [{ t: '#', w: 22, a: 'r' }, { t: 'Ubicación', w: 64 }, { t: 'Código', w: 60 }, { t: 'Producto', w: 0 }, { t: 'Unidad', w: 76 }]
        .concat(d.conStock ? [{ t: 'Sistema', w: 46, a: 'r' }] : [], [{ t: 'Contado', w: 66, caja: true }, { t: 'Observación', w: 84 }]);
      const fijo = cols.reduce((s, c) => s + c.w, 0);
      cols.forEach(c => { if (!c.w) c.w = W - fijo; });
      const altoFila = 24, pad = 4;
      const cab = () => {
        H.rect(x0, H.y, W, 16, H.c1);
        let x = x0;
        cols.forEach(c => { const t = String(c.t).toUpperCase(); H.texto(t, c.a === 'r' ? x + c.w - pad - H.ancho(t, 7, H.f.b) : x + pad, H.y + 4.5, 7, H.f.b, H.t1); x += c.w; });
        H.y += 16;
      };
      H.espacio(16 + altoFila);
      cab();
      let ubiAnt = null;
      d.filas.forEach((f, i) => {
        if (H.espacio(altoFila)) cab();
        if (i % 2) H.rect(x0, H.y, W, altoFila, H.suave);
        const nueva = f.ubic !== ubiAnt;
        ubiAnt = f.ubic;
        let x = x0;
        cols.forEach(c => {
          const corte = (t, s, fu) => (H.partir(String(t || ''), c.w - 2 * pad, s, fu)[0] || '');
          if (c.t === '#') { const t = String(i + 1); H.texto(t, x + c.w - pad - H.ancho(t, 7.5), H.y + 8, 7.5, H.f.r, H.gris); }
          else if (c.t === 'Ubicación') H.texto(corte(f.ubic || '—', 8, nueva ? H.f.b : H.f.r), x + pad, H.y + 8, 8, nueva ? H.f.b : H.f.r, nueva ? H.c1 : H.gris);
          else if (c.t === 'Código') H.texto(corte(f.cod, 7.5), x + pad, H.y + 8, 7.5);
          else if (c.t === 'Producto') { H.texto(corte(f.nombre, 8.5, H.f.b), x + pad, H.y + 4, 8.5, H.f.b); if (f.marca) H.texto(corte(f.marca, 6.5), x + pad, H.y + 15, 6.5, H.f.r, H.gris); }
          else if (c.t === 'Unidad') H.texto(corte(f.unidad, 7), x + pad, H.y + 8, 7, H.f.r, H.gris);
          else if (c.t === 'Sistema') { const t = fmt(f.s); H.texto(t, x + c.w - pad - H.ancho(t, 8), H.y + 8, 8); }
          else if (c.caja) H.rect(x + 6, H.y + 3, c.w - 12, altoFila - 6, H.blanco, H.gris);
          x += c.w;
        });
        H.y += altoFila;
        H.linea(x0, H.y, x0 + W, H.y, H.borde, 0.5);
      });
      H.y += 6;
      H.parrafo('Total de productos: ' + d.filas.length + '. Productos encontrados que no están en la lista: anótelos al reverso.', M.MARGEN, W, 8, H.f.i, H.gris);
      M.firmas(H, ['Contó', 'Nombre y firma'], ['Revisó', 'Nombre y firma']);
      M.pies(H);
      H.pdf.setTitle(M.limpio('Hoja de conteo ' + suc.nombre));
      M.entregar(await H.pdf.save(), M.nombreArchivo('Hoja de conteo - ' + suc.nombre + ' - ' + hoy()), { mensaje: 'Hoja de conteo · ' + suc.nombre });
      return true;
    });
  }

  // ============================================================
  //  REPORTE: DESCUENTOS Y ANULACIONES (en el equipo)
  // ============================================================
  const ANULABLES = [
    { t: 'VENTAS', n: 'Nota de venta', suc: x => x.sucursal_id, monto: x => n0(x.total), ver: x => F7.verDocumento('VENTA', x.id) },
    { t: 'COTIZACIONES', n: 'Cotización', suc: x => x.sucursal_id, monto: x => n0(x.total), ver: x => F7.verDocumento('COT', x.id) },
    { t: 'COMPRAS', n: 'Compra', suc: x => x.sucursal_id, monto: x => n0(x.total) },
    { t: 'PAGOS_CLIENTES', n: 'Pago de cliente', suc: x => x.sucursal_id, monto: x => n0(x.monto), vale: x => x.metodo_pago !== 'DEVOLUCION' },
    { t: 'PAGOS_PROVEEDORES', n: 'Pago a proveedor', suc: x => x.sucursal_id, monto: x => n0(x.monto) },
    { t: 'AJUSTES', n: 'Ajuste de inventario', suc: x => x.sucursal_id, monto: () => null },
    { t: 'DEVOLUCIONES', n: 'Devolución', suc: x => x.sucursal_id, monto: x => n0(x.total), ver: x => window.F9 && F9.verDevolucion(x.id) },
    { t: 'CAJA_MOVIMIENTOS', n: 'Movimiento de caja', suc: (x, cajas) => (cajas.get(String(x.caja_id)) || {}).sucursal_id, monto: x => n0(x.monto) },
    { t: 'TRASPASOS', n: 'Envío / traspaso', suc: x => x.sucursal_origen_id, monto: () => null },
    { t: 'PEDIDOS', n: 'Pedido', suc: x => x.sucursal_solicita_id, monto: () => null }
  ];
  async function repControl(rep, al) {
    const r = F10.rango();
    const nomU = await nombresUsuarios();
    const usuarios = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u]));
    const limites = new Map((await Datos.listar('ROLES')).map(x => [String(x.rol), n0(x.descuento_max_pct)]));
    // ----- Descuentos -----
    const ventas = await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && !anulado(v) && v.estado !== 'POR_COBRAR' && T.enRango(v.fecha, r));
    const ids = new Set(ventas.map(v => String(v.id)));
    const descLinea = new Map();
    (await Datos.listar('VENTAS_DETALLE', d => ids.has(String(d.venta_id)) && n0(d.descuento_monto) > 0)).forEach(d => descLinea.set(String(d.venta_id), (descLinea.get(String(d.venta_id)) || 0) + n0(d.descuento_monto)));
    let bruto = 0;
    const conDesc = [];
    ventas.forEach(v => {
      const dl = descLinea.get(String(v.id)) || 0, dg = n0(v.descuento_monto), b = n0(v.subtotal) + dl;
      bruto += b;
      if (dl + dg > 0.004) {
        const u = usuarios.get(String(v.creado_por)) || {};
        const pct = b > 0 ? (dl + dg) / b * 100 : 0;
        const lim = u.rol === AG ? null : (limites.has(String(u.rol)) ? limites.get(String(u.rol)) : null);
        conDesc.push({ v: v, desc: red(dl + dg, 2), bruto: b, pct: pct, lim: lim, excede: v.aprobacion === 'POR_APROBAR' || v.descuento_revisar === 'SI' || (lim != null && pct > lim + 0.01) });
      }
    });
    const totDesc = red(conDesc.reduce((s, o) => s + o.desc, 0), 2);
    const pu = T.acumulador({ n: 0, d: 0, b: 0, max: 0, exc: 0, lim: null, rol: '' });
    conDesc.forEach(o => { const g = pu.get(String(o.v.creado_por || ''), nomU(o.v.creado_por) || '—'); g.n++; g.d += o.desc; g.b += o.bruto; g.max = Math.max(g.max, o.pct); if (o.excede) g.exc++;
      const u = usuarios.get(String(o.v.creado_por)) || {}; g.rol = u.rol || ''; g.lim = o.lim; });
    const fu = T.ordenar(pu, 'X', r, 'd');
    // ----- Anulaciones -----
    const cajas = new Map((await Datos.listar('CAJAS')).map(x => [String(x.id), x]));
    const anul = [];
    for (const a of ANULABLES) {
      (await Datos.listar(a.t, x => anulado(x))).forEach(x => {
        const s = a.suc(x, cajas);
        const f = x.anulado_en || x.actualizado_en || x.fecha || x.creado_en;
        if (!al.ids.has(String(s)) || !T.enRango(f, r) || (a.vale && !a.vale(x))) return;
        anul.push({ a: a, x: x, f: f, suc: s, monto: a.monto(x), por: x.anulado_por || x.actualizado_por || '' });
      });
    }
    anul.sort((p, q) => String(q.f).localeCompare(String(p.f)));
    const pa = T.acumulador({ n: 0, m: 0 }), pt = T.acumulador({ n: 0, m: 0 });
    anul.forEach(o => { const g = pa.get(String(o.por), nomU(o.por) || '—'); g.n++; g.m += o.monto || 0; const h = pt.get(o.a.t, o.a.n); h.n++; h.m += o.monto || 0; });
    const fa = T.ordenar(pa, 'X', r, 'n'), ft = T.ordenar(pt, 'X', r, 'n');
    const ordDesc = conDesc.slice().sort((a, b) => b.pct - a.pct);
    return { titulo: 'Descuentos y anulaciones', pdfTitulo: 'DESCUENTOS Y ANULACIONES', sub: T.textoRango(r),
      kpis: [{ t: 'Descuentos dados', v: totDesc, tipo: 'bs', clase: 'grande', sub: conDesc.length + ' nota(s) con descuento' },
        { t: 'Descuento sobre lo vendido', v: bruto > 0 ? fmt(totDesc / bruto * 100, 2) + ' %' : '—', tipo: 'txt', sub: 'antes del descuento: ' + bs(bruto) },
        { t: 'Notas que pasaron el límite del rol', v: conDesc.filter(o => o.excede).length, tipo: 'num', clase: conDesc.some(o => o.excede) ? 'roja' : '' },
        { t: 'Anulaciones', v: anul.length, tipo: 'num', clase: anul.length ? 'amarilla' : '' },
        { t: 'Monto anulado', v: red(anul.reduce((s, o) => s + (o.monto || 0), 0), 2), tipo: 'bs', sub: 'notas, compras, pagos, devoluciones y caja' }],
      avisos: [{ clase: 'msg-info', html: 'Descuento = descuento por línea + descuento general de la nota. El límite es el <b>% máximo del rol</b> de quien vendió (Roles). ' +
        'Las anulaciones se cuentan por la fecha en que se anularon. Las notas anuladas no cuentan en los descuentos.' }],
      grafico: fu.length > 1 ? { titulo: 'Descuentos por usuario (Bs)', tipo: 'bs', datos: fu.slice(0, 12).map(g => ({ e: g.etq, v: red(g.d, 2) })) } : null,
      secciones: [
        { titulo: 'Descuentos por usuario', cols: [{ t: 'Usuario', k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Descontado', k: 'bs' }, { t: '% promedio', k: 'pct' }, { t: '% más alto', k: 'pct' },
          { t: 'Límite del rol', k: 'txt' }, { t: 'Pasaron el límite', k: 'num' }],
        filas: fu.map(g => [{ t: g.etq, sub: g.rol }, g.n, red(g.d, 2), g.b > 0 ? red(g.d / g.b * 100, 1) : 0, red(g.max, 1), g.lim == null ? 'Sin límite' : fmt(g.lim, 2) + ' %',
          g.exc ? { t: String(g.exc), c: 'roja' } : 0]), totales: ['TOTAL', conDesc.length, totDesc, bruto > 0 ? red(totDesc / bruto * 100, 1) : 0, null, null, conDesc.filter(o => o.excede).length] },
        { titulo: 'Notas con descuento (' + ordDesc.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Vendió', k: 'txt' }, { t: 'Cliente', k: 'txt' },
          { t: 'Antes del descuento', k: 'bs' }, { t: 'Descuento', k: 'bs' }, { t: '%', k: 'pct' }, { t: 'Total', k: 'bs' }],
        filas: ordDesc.map(o => [{ t: o.v.numero, sub: o.excede ? 'Pasó el límite' : '', c: o.excede ? 'roja' : '' }, fechaCorta(o.v.fecha), al.nomSuc(o.v.sucursal_id), nomU(o.v.creado_por),
          o.v.cliente_nombre || 'Cliente general', red(o.bruto, 2), o.desc, red(o.pct, 1), n0(o.v.total)]), plegada: true, clic: i => F7.verDocumento('VENTA', ordDesc[i].v.id) },
        { titulo: 'Anulaciones por usuario', cols: [{ t: 'Anuló', k: 'txt' }, { t: 'Anulaciones', k: 'num' }, { t: 'Monto', k: 'bs' }],
          filas: fa.map(g => [g.etq, g.n, red(g.m, 2)]), totales: ['TOTAL', anul.length, red(anul.reduce((s, o) => s + (o.monto || 0), 0), 2)] },
        { titulo: 'Anulaciones por tipo', cols: [{ t: 'Qué se anuló', k: 'txt' }, { t: 'Cantidad', k: 'num' }, { t: 'Monto', k: 'bs' }],
          filas: ft.map(g => [g.etq, g.n, red(g.m, 2)]), totales: ['TOTAL', anul.length, red(anul.reduce((s, o) => s + (o.monto || 0), 0), 2)] },
        { titulo: 'Anulaciones (' + anul.length + ')', cols: [{ t: 'Fecha', k: 'txt' }, { t: 'Qué', k: 'txt' }, { t: 'Número / concepto', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Monto', k: 'bs' },
          { t: 'Anuló', k: 'txt' }, { t: 'Motivo', k: 'txt' }],
        filas: anul.map(o => [U.fechaCorta(o.f), o.a.n, o.x.numero || o.x.concepto || '—', al.nomSuc(o.suc), o.monto, nomU(o.por), o.x.motivo_anulacion || '']),
        clic: i => { const o = anul[i]; if (o.a.ver) o.a.ver(o.x); } }
      ] };
  }

  // ============================================================
  //  REPORTES DEL SERVIDOR: BITÁCORA Y ACTIVIDAD POR USUARIO
  // ============================================================
  const ACCIONES = { CREAR: 'Creó', EDITAR: 'Modificó', ANULAR: 'Anuló', LOGIN: 'Inició sesión', LOGOUT: 'Cerró sesión', LOGIN_FALLIDO: 'Clave incorrecta', CAMBIAR_CLAVE: 'Cambió su clave' };
  const TABLAS = { VENTAS: 'Nota de venta', VENTAS_DETALLE: 'Línea de venta', VENTAS_PAGOS: 'Pago de venta', COTIZACIONES: 'Cotización', COTIZACIONES_DETALLE: 'Línea de cotización',
    PAGOS_CLIENTES: 'Pago de cliente', PAGOS_CLIENTES_DETALLE: 'Pago aplicado', COMPRAS: 'Compra', COMPRAS_BORRADOR: 'Compra sin terminar', COMPRAS_DETALLE: 'Línea de compra', PAGOS_PROVEEDORES: 'Pago a proveedor',
    AJUSTES: 'Ajuste', AJUSTES_DETALLE: 'Línea de ajuste', MOVIMIENTOS: 'Movimiento de stock', PRODUCTOS: 'Producto (catálogo)', PRODUCTOS_SUCURSAL: 'Producto de sucursal',
    CLIENTES: 'Cliente', PROVEEDORES: 'Proveedor', USUARIOS: 'Usuario', EMPRESAS: 'Empresa', SUCURSALES: 'Sucursal', CAJAS: 'Caja', CAJA_MOVIMIENTOS: 'Movimiento de caja',
    PEDIDOS: 'Pedido', PEDIDOS_DETALLE: 'Línea de pedido', TRASPASOS: 'Envío', TRASPASOS_DETALLE: 'Línea de envío', DEVOLUCIONES: 'Devolución', DEVOLUCIONES_DETALLE: 'Línea de devolución',
    LISTAS_PRODUCTOS: 'Lista de productos', CATEGORIAS: 'Categoría', MARCAS: 'Marca', DISPOSITIVOS: 'Dispositivo', CONFIG: 'Configuración', ROLES: 'Rol', LISTAS: 'Lista del sistema' };
  const nombreTabla = t => TABLAS[t] || String(t || '').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  const OPC_ACCION = [['', 'Todas'], ['CREAR', 'Creó'], ['EDITAR', 'Modificó'], ['ANULAR', 'Anuló'], ['LOGIN', 'Inicios de sesión'], ['LOGIN_FALLIDO', 'Claves incorrectas'], ['OTRA', 'Otras']];
  async function opcUsuarios(al) {
    const emp = F.empresaId === T.TODAS ? '' : String(F.empresaId || '');
    return [['', 'Todos']].concat((await Datos.listar('USUARIOS', u => !emp || mismo(u.empresa_id, emp) || u.rol === AG))
      .sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es')).map(u => [String(u.id), u.nombre + (u.estado === 'INACTIVO' ? ' (inactivo)' : '')]));
  }
  const cache = new Map();
  async function delServidor(tipo, al, extra) {
    const r = F10.rango();
    const datos = Object.assign({ tipo: tipo, desde: r[0], hasta: r[1], empresa_id: F.empresaId === T.TODAS ? '' : (al.empresa.id || ''), sucursal_id: F.sucursalId && al.sucs.length === 1 ? al.sucs[0].id : '',
      usuario_id: F.usuario || '' }, extra || {});
    const k = JSON.stringify(datos);
    const c = cache.get(k);
    if (c && Date.now() - c.t < 60000) return c.r;
    const res = await Api.llamar('reporteControl', datos, Sesion.actual.token, { segundos: 120 });
    cache.set(k, { t: Date.now(), r: res });
    return res;
  }
  function errorServidor(titulo, e) {
    const sinRed = !navigator.onLine || (e && e.codigo === 'SIN_RED');
    const html = sinRed ? '<b>Necesita internet.</b> Este reporte se arma en el servidor (la bitácora no se guarda en el equipo). Conéctese y vuelva a abrirlo.'
      : e && e.codigo === 'ACCION' ? '<b>Falta actualizar el servidor:</b> agregue <b>Fase10.gs</b> y la línea de <b>reporteControl</b> en Api.gs, y haga una <b>nueva versión</b> de la implementación.'
        : e && e.codigo === 'SESION_INVALIDA' ? 'Su sesión en el servidor terminó. Cierre sesión y vuelva a entrar (con internet).'
          : 'No se pudo traer el reporte: ' + esc((e && e.message) || e);
    return { titulo: titulo, sub: T.textoRango(F10.rango()), kpis: [], secciones: [], avisos: [{ clase: sinRed ? 'msg-aviso' : 'msg-error', html: html }] };
  }
  // Fase 12.5.12: nombres claros de lo que cambió
  const CAMPOS = { precio_unidad: 'P. unidad', precio_mayor: 'P. mayor', cantidad_min_mayor: 'Mayor desde', precio_caja: 'Total caja', piezas_por_unidad: 'Piezas por unidad', precio_pieza: 'P. pieza',
    precios_extra: 'Otros precios', costo_promedio: 'P. adquisición', ubicacion: 'Ubicación', stock_minimo: 'Stock mínimo', producto_especial: 'Especial', revisar_precios: 'Precios por revisar', estado: 'Estado',
    nombre: 'Nombre', codigo: 'Código', razon_social: 'Nombre', nit_ci: 'NIT/CI', telefono: 'Teléfono', direccion: 'Dirección', limite_credito: 'Límite de crédito', plazo_pago_dias: 'Plazo (días)',
    marcas: 'Marcas', marca_id: 'Marca', categoria_id: 'Categoría', unidades_por_caja: 'Unid. por caja', unidades_por_paquete: 'Unid. por paquete', imagen_principal_url: 'Imagen', descripcion: 'Descripción',
    caracteristicas: 'Características', peso_caja_kg: 'Peso caja (kg)', motivo_anulacion: 'Motivo', aprobacion: 'Aprobación', total: 'Total', solo_contado: 'Solo al contado', cuenta_semanal: 'Cuenta semanal',
    responsable_nombre: 'Responsable', responsable_telefono: 'Tel. responsable', ve_costo: 'Ve costo', crea_producto: 'Crea productos', responsable: 'Responsable', productos: 'N.º de productos', compra_numero: 'Compra', puede_cobrar: 'Puede cobrar', fecha_vencimiento: 'Vence' };
  const OCULTOS = ['id', 'datos', 'sincronizado_en', 'actualizado_en', 'actualizado_por', 'creado_en', 'creado_por', 'dispositivo_id', 'empresa_id', 'anulado_en', 'anulado_por', 'aprobado_en', 'aprobado_por', 'credito_permiso'];
  const nomCampo = k => CAMPOS[k] || String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  /** "Campo: antes → ahora" a partir de los JSON de AUDITORIA (si vienen cortados, solo los nombres de los campos). */
  function cambiosTexto(a, d, cat) {
    const ver = (k, v) => v === '' || v == null ? '—' : k === 'precios_extra' ? Catalogo.textoExtras(v) || '—' : k === 'marcas' ? String(v).split(',').map(i => (cat && cat.nombreMarca(i)) || '?').join(', ') : k === 'marca_id' ? (cat && cat.nombreMarca(v)) || '?' : k === 'categoria_id' ? (cat && cat.rutaCategoria(v)) || '?'
      : typeof v === 'number' ? fmt(v) : /^[0-9a-f-]{36}$/i.test(String(v)) ? '(otro)' : String(v).slice(0, 60);
    try {
      const x = JSON.parse(a || '{}'), y = JSON.parse(d || '{}');
      const k = Object.keys(y).filter(c => OCULTOS.indexOf(c) < 0);
      return k.slice(0, 8).map(c => nomCampo(c) + ': ' + ver(c, x[c]) + ' → ' + ver(c, y[c])).join(' · ') + (k.length > 8 ? ' · y ' + (k.length - 8) + ' más' : '');
    } catch (e) {
      const k = (String(d || '').match(/"([a-z_]+)":/g) || []).map(c => c.replace(/[":]/g, '')).filter(c => OCULTOS.indexOf(c) < 0);
      return k.length ? 'Cambió: ' + k.map(nomCampo).join(', ') : '';
    }
  }
  /** Fase 12.5.12: ¿en qué se hizo? Busca el registro (en este equipo) y devuelve f → { t: producto o documento, sub }. */
  async function buscadorDe(filas) {
    const cat = await Catalogo.cargar();
    const PADRE = { venta_id: 'VENTAS', cotizacion_id: 'COTIZACIONES', compra_id: 'COMPRAS', pedido_id: 'PEDIDOS', traspaso_id: 'TRASPASOS', ajuste_id: 'AJUSTES', devolucion_id: 'DEVOLUCIONES', pago_id: 'PAGOS_CLIENTES', caja_id: 'CAJAS' };
    const mapas = new Map();
    const mapa = async t => { if (!mapas.has(t)) { let l = []; try { l = await Datos.listar(t); } catch (e) { /* esa tabla no está en el equipo */ } mapas.set(t, new Map(l.map(x => [String(x.id), x]))); } return mapas.get(t); };
    for (const t of new Set(filas.map(f => f.tabla).filter(Boolean))) if (['CONFIG', 'LISTAS', 'ROLES', 'PRODUCTOS'].indexOf(t) < 0) await mapa(t);
    for (const t of Array.from(mapas.keys()).filter(x => /_DETALLE$|_PAGOS$|_MOVIMIENTOS$/.test(x))) for (const x of mapas.get(t).values()) for (const k in PADRE) if (x[k]) await mapa(PADRE[k]);
    await mapa('CLIENTES');
    const prod = id => { const p = id && cat.porId.get(String(id)); return p ? [p.codigo, p.nombre].filter(Boolean).join(' · ') : ''; };
    return f => {
      let x = f.tabla === 'PRODUCTOS' ? cat.porId.get(String(f.registro_id)) : (mapas.get(f.tabla) || new Map()).get(String(f.registro_id));
      if (!x) { try { x = JSON.parse(f.despues || '{}'); } catch (e) { x = {}; } }
      if (f.tabla === 'PRODUCTOS') return prod(f.registro_id) || [x.codigo, x.nombre].filter(Boolean).join(' · ') || f.detalle || '';
      const doc = Object.keys(PADRE).map(k => x[k] && ((mapas.get(PADRE[k]) || new Map()).get(String(x[k])) || {}).numero).filter(Boolean)[0] || '';
      const cli = x.cliente_nombre || (x.cliente_id && (mapas.get('CLIENTES').get(String(x.cliente_id)) || {}).razon_social) || '';
      return [x.numero || doc, prod(x.producto_id), x.numero ? cli : x.producto_id ? '' : x.nombre || x.razon_social || ''].filter(Boolean).join(' · ') || f.detalle || '(ese registro no está en este equipo)';
    };
  }

  async function repBitacora(rep, al) {
    if (!navigator.onLine) return errorServidor('Bitácora', { codigo: 'SIN_RED' });
    let res;
    try { res = await delServidor('BITACORA', al, { accion: F.accion || '' }); } catch (e) { return errorServidor('Bitácora', e); }
    const nomU = await nombresUsuarios();
    const disp = id => (res.dispositivos || {})[id] || '';
    const rs = res.resumen || {};
    const filas = res.filas || [];
    const enQue = await buscadorDe(filas), cat = await Catalogo.cargar();
    const pu = T.acumulador({ n: 0, CREAR: 0, EDITAR: 0, ANULAR: 0, LOGIN: 0, LOGIN_FALLIDO: 0 });
    const grupo = a => ({ CREAR: 'CREAR', EDITAR: 'EDITAR', ANULAR: 'ANULAR', LOGIN: 'LOGIN', LOGOUT: 'LOGIN', LOGIN_FALLIDO: 'LOGIN_FALLIDO' })[a] || '';
    filas.forEach(f => { const g = pu.get(f.usuario_id, nomU(f.usuario_id) || '(desconocido)'); g.n++; const k = grupo(f.accion); if (k) g[k]++; });
    const fu = T.ordenar(pu, 'X', F10.rango(), 'n');
    const avisos = [{ clase: 'msg-info', html: 'Traído del servidor el ' + esc(U.fechaCorta(res.servidor_en)) + '. Registra quién creó, modificó o anuló cada dato y los inicios de sesión.' }];
    if (res.total > filas.length) avisos.push({ clase: 'msg-aviso', html: 'Hay <b>' + fmt(res.total) + '</b> registros; se muestran los <b>' + fmt(filas.length) + '</b> más recientes. Acorte el periodo o elija un usuario.' });
    return { titulo: 'Bitácora de auditoría', pdfTitulo: 'BITÁCORA', sub: T.textoRango(F10.rango()) + (F.usuario ? ' · ' + nomU(F.usuario) : ''), avisos: avisos,
      kpis: [{ t: 'Registros', v: res.total || 0, tipo: 'num', clase: 'grande' }, { t: 'Creó', v: rs.CREAR || 0, tipo: 'num' }, { t: 'Modificó', v: rs.EDITAR || 0, tipo: 'num' },
        { t: 'Anuló', v: rs.ANULAR || 0, tipo: 'num', clase: rs.ANULAR ? 'amarilla' : '' }, { t: 'Inicios de sesión', v: rs.LOGIN || 0, tipo: 'num' },
        { t: 'Claves incorrectas', v: rs.LOGIN_FALLIDO || 0, tipo: 'num', clase: rs.LOGIN_FALLIDO ? 'roja' : '' }],
      secciones: [{ titulo: 'Por usuario', cols: [{ t: 'Usuario', k: 'txt' }, { t: 'Registros', k: 'num' }, { t: 'Creó', k: 'num' }, { t: 'Modificó', k: 'num' }, { t: 'Anuló', k: 'num' },
        { t: 'Sesiones', k: 'num' }, { t: 'Claves incorrectas', k: 'num' }],
      filas: fu.map(g => [g.etq, g.n, g.CREAR, g.EDITAR, g.ANULAR, g.LOGIN, g.LOGIN_FALLIDO]), clic: F.usuario ? null : i => { F.usuario = fu[i].k; T.refrescar(); } },
      { titulo: 'Bitácora (' + filas.length + ')', cols: [{ t: 'Fecha y hora', k: 'txt' }, { t: 'Usuario', k: 'txt' }, { t: 'Acción', k: 'txt' }, { t: 'Dónde', k: 'txt' }, { t: 'En qué y qué cambió', k: 'txt' },
        { t: 'Sucursal', k: 'txt' }, { t: 'Equipo', k: 'txt' }],
      filas: filas.map(f => [U.fechaCorta(f.fecha), nomU(f.usuario_id) || '(desconocido)', { t: ACCIONES[f.accion] || f.accion, c: f.accion === 'ANULAR' ? 'amarilla' : f.accion === 'LOGIN_FALLIDO' ? 'roja' : '' },
        nombreTabla(f.tabla), { t: enQue(f), sub: f.accion === 'EDITAR' ? cambiosTexto(f.antes, f.despues, cat) : f.accion === 'ANULAR' ? 'Motivo: ' + (f.detalle || '—') : '' }, al.nomSuc(f.sucursal_id), disp(f.dispositivo_id)]) }],
      nombreArchivo: 'Bitacora ' + F10.rango().join(' ') };
  }

  async function repActividad(rep, al) {
    if (!navigator.onLine) return errorServidor('Actividad por usuario', { codigo: 'SIN_RED' });
    let res;
    let bit = null;
    try { [res, bit] = await Promise.all([delServidor('ACTIVIDAD', al), delServidor('BITACORA', al, { accion: '' }).catch(() => null)]); } catch (e) { return errorServidor('Actividad por usuario', e); }
    // Fase 12.5.12: en qué trabajó (producto, documento, cliente…) y qué cambió. Sin inicios de sesión ni las líneas de cada documento.
    const hechos = ((bit && bit.filas) || []).filter(f => f.tabla && ['LOGIN', 'LOGOUT', 'LOGIN_FALLIDO'].indexOf(f.accion) < 0 && !/_DETALLE$|^VENTAS_PAGOS$/.test(f.tabla));
    const enQue = await buscadorDe(hechos), cat = await Catalogo.cargar(), nomU = await nombresUsuarios();
    const usuarios = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u]));
    const NROL = { ADMIN_GENERAL: 'Admin general', ADMINISTRADOR: 'Administrador', ALMACEN: 'Almacén', VENDEDOR: 'Vendedor', CAJERO: 'Cajero', CONTADOR: 'Contador', EDITOR: 'Editor' };
    const disp = id => (res.dispositivos || {})[id] || '?';
    const l = res.usuarios || [];
    const r = F10.rango();
    const dias = Object.keys(res.por_dia || {}).map(k => ({ k: k, v: res.por_dia[k] }));
    const accDia = T.acumulador({ v: 0 });
    dias.forEach(d => { accDia.get(T.claveTiempo('DIA', d.k), T.etiquetaTiempo('DIA', d.k)).v += d.v; });
    const fd = T.ordenar(accDia, 'DIA', r, 'v');
    const sum = k => l.reduce((s, u) => s + (u[k] || 0), 0);
    return { titulo: 'Actividad por usuario', pdfTitulo: 'ACTIVIDAD POR USUARIO', sub: T.textoRango(r),
      avisos: [{ clase: 'msg-info', html: 'Traído del servidor el ' + esc(U.fechaCorta(res.servidor_en)) + '. Lo hecho sin internet aparece cuando el equipo sincroniza.' }]
        .concat(!bit ? [{ clase: 'msg-aviso', html: 'No se pudo traer el detalle de los cambios. Vuelva a abrir el reporte.' }] : bit.total > (bit.filas || []).length ? [{ clase: 'msg-aviso', html: 'Hay muchos registros: el detalle muestra solo los más recientes. Acorte el periodo o elija un usuario.' }] : []),
      kpis: [{ t: 'Usuarios con actividad', v: l.length, tipo: 'num', clase: 'grande' }, { t: 'Acciones registradas', v: res.total || 0, tipo: 'num' },
        { t: 'Sincronizaciones', v: sum('syncs'), tipo: 'num', sub: fmt(sum('subidos')) + ' registros subidos' },
        { t: 'Sincronizaciones con errores', v: sum('sync_errores'), tipo: 'num', clase: sum('sync_errores') ? 'roja' : '' },
        { t: 'Claves incorrectas', v: sum('fallido'), tipo: 'num', clase: sum('fallido') ? 'roja' : '' }],
      grafico: fd.length > 1 ? { titulo: 'Acciones por día', tipo: 'num', datos: fd.map(g => ({ e: g.etq, v: g.v })) } : null,
      secciones: [{ titulo: 'Usuarios (' + l.length + ')', cols: [{ t: 'Usuario', k: 'txt' }, { t: 'Acciones', k: 'num' }, { t: 'Creó', k: 'num' }, { t: 'Modificó', k: 'num' }, { t: 'Anuló', k: 'num' },
        { t: 'Sesiones', k: 'num' }, { t: 'Claves incorrectas', k: 'num' }, { t: 'Días activo', k: 'num' }, { t: 'Sincronizó', k: 'num' }, { t: 'Errores', k: 'num' }, { t: 'Última actividad', k: 'txt' }],
      filas: l.map(u => { const x = usuarios.get(String(u.usuario_id)) || {}; return [{ t: x.nombre || '(desconocido)', sub: [NROL[x.rol] || x.rol, u.dispositivos.length ? 'equipos ' + u.dispositivos.map(disp).join(', ') : ''].filter(Boolean).join(' · ') },
        u.total, u.crear, u.editar, u.anular ? { t: String(u.anular), c: 'amarilla' } : 0, u.login, u.fallido ? { t: String(u.fallido), c: 'roja' } : 0, u.dias, u.syncs,
        u.errores ? { t: String(u.errores), c: 'roja' } : 0, U.fechaCorta(u.ultimo)]; }),
      totales: ['TOTAL', sum('total'), sum('crear'), sum('editar'), sum('anular'), sum('login'), sum('fallido'), null, sum('syncs'), sum('errores'), null],
      clic: i => { F.usuario = l[i].usuario_id; location.hash = '#/reportes?r=bitacora'; } },
      { titulo: 'Qué hizo cada usuario (' + hechos.length + ')', cols: [{ t: 'Fecha y hora', k: 'txt' }, { t: 'Usuario', k: 'txt' }, { t: 'Acción', k: 'txt' }, { t: 'Dónde', k: 'txt' }, { t: 'En qué y qué cambió', k: 'txt' }, { t: 'Sucursal', k: 'txt' }],
        filas: hechos.map(f => [U.fechaCorta(f.fecha), nomU(f.usuario_id) || '(desconocido)', { t: ACCIONES[f.accion] || nomCampo(String(f.accion).toLowerCase()), c: f.accion === 'ANULAR' ? 'amarilla' : '' }, nombreTabla(f.tabla),
          { t: enQue(f), sub: f.accion === 'EDITAR' ? cambiosTexto(f.antes, f.despues, cat) : f.accion === 'ANULAR' ? 'Motivo: ' + (f.detalle || '—') : '' }, al.nomSuc(f.sucursal_id)]) },
      { titulo: 'Resumen: en qué trabajó cada usuario', cols: [{ t: 'Usuario', k: 'txt' }, { t: 'Lo que más registró', k: 'txt' }],
        filas: l.filter(u => u.tablas.length).map(u => [(usuarios.get(String(u.usuario_id)) || {}).nombre || '(desconocido)', u.tablas.map(t => nombreTabla(t[0]) + ' (' + t[1] + ')').join(' · ')]), plegada: true }],
      nombreArchivo: 'Actividad por usuario ' + r.join(' ') };
  }

  // ============================================================
  //  REGISTRO
  // ============================================================
  F10.registrar({ id: 'hoja-conteo', grupo: 'Inventario', t: 'Hoja de conteo en blanco', d: 'Lista para imprimir con casillas para anotar lo contado, ordenada por ubicación.',
    roles: INV, fn: repConteo, filtros: ['empresa', 'sucursal'], extras: [{ k: 'orden', t: 'Ordenar por', ops: [['UBICACION', 'Ubicación'], ['NOMBRE', 'Nombre'], ['CATEGORIA', 'Categoría']], def: 'UBICACION' },
      { k: 'incluir', t: 'Productos', ops: [['TODOS', 'Todos los asignados'], ['CON_STOCK', 'Con stock en el sistema'], ['ESPECIALES', 'Solo especiales']], def: 'TODOS' },
      { k: 'conStock', t: 'Stock del sistema', ops: [['NO', 'No mostrar (a ciegas)'], ['SI', 'Mostrar']], def: 'NO' }] });
  F10.registrar({ id: 'descuentos-anulaciones', grupo: 'Control', t: 'Descuentos y anulaciones', d: 'Descuentos por usuario (con el límite de su rol) y todo lo anulado, con motivo y quién lo hizo.',
    roles: GER, fn: repControl, filtros: ['empresa', 'sucursal', 'periodo'] });
  F10.registrar({ id: 'bitacora', grupo: 'Control', t: 'Bitácora de auditoría', d: 'Quién creó, modificó o anuló cada dato, y los inicios de sesión. Necesita internet.',
    roles: GER, fn: repBitacora, filtros: ['empresa', 'sucursal', 'periodo'], extras: [{ k: 'usuario', t: 'Usuario', ops: opcUsuarios, def: '' }, { k: 'accion', t: 'Acción', ops: OPC_ACCION, def: '' }] });
  F10.registrar({ id: 'actividad', grupo: 'Control', t: 'Actividad por usuario', d: 'Qué hizo cada usuario, en qué producto o documento, y sus inicios de sesión y sincronizaciones. Necesita internet.',
    roles: GER, fn: repActividad, filtros: ['empresa', 'sucursal', 'periodo'], extras: [{ k: 'usuario', t: 'Usuario', ops: opcUsuarios, def: '' }] });

  // 10.2.1: el menú "Bitácora de auditoría" (antes decía "Próximamente") abre el reporte Bitácora
  (function () {
    const it = App.itemMenu('bitacora');
    if (it) { delete it.fase; it.roles = GER.slice(); }
    App.pantalla('bitacora', {
      async render(el) {
        if (GER.indexOf(rol()) < 0) { el.innerHTML = '<div class="tarjeta vacio"><p>Su rol no ve la bitácora.</p></div>'; return; }
        location.replace('#/reportes?r=bitacora');
      }
    });
  })();

  F10.docs = { pdfCompra: pdfCompra, pdfAjuste: pdfAjuste, pdfPago: pdfPago, ticketDevolucion: ticketDevolucion, pdfConteo: pdfConteo };
})();
