/**
 * ============================================================
 *  FASE 9 — DEVOLUCIONES DE CLIENTES Y LISTAS DE PRODUCTOS
 * ============================================================
 *  DEVOLUCIONES (#/devoluciones) · solo ADMIN_GENERAL y ADMINISTRADOR:
 *   - Desde una nota de venta (botón "Devolver productos" en la nota o "Nueva devolución" aquí):
 *     se eligen productos y unidades (no más de lo vendido menos lo ya devuelto).
 *   - Precio devuelto = lo que el cliente pagó en esa nota (precio de la línea con el descuento general ya restado).
 *   - Por producto: BUEN estado → vuelve al stock (MOVIMIENTOS DEVOLUCION_CLIENTE +) · MAL estado → no vuelve.
 *     Ítems "conseguidos" o "no registrados": se devuelve el dinero, no entran al stock.
 *   - Dinero: contado → egreso de la caja abierta (efectivo, QR… con referencia). Crédito → primero se descuenta
 *     del saldo de la nota (PAGOS_CLIENTES metodo DEVOLUCION, sin caja) y el resto sale de la caja.
 *   - Cambio por otro producto: al guardar se abre una nota de venta nueva para el mismo cliente.
 *   - Plazo (días desde la fecha de la nota): botón "⚙ Plazo" (EMPRESAS.dias_devolucion). Fuera de plazo: confirma y alerta.
 *   - Sin nota de venta (precio a mano): alerta al administrador. Anular: solo administradores (todo se revierte).
 *   - La nota muestra "Devuelta" / "Devuelta en parte" (VENTAS.devolucion). PDF de la devolución.
 *  LISTAS DE PRODUCTOS (#/listas) · ADMIN_GENERAL, ADMINISTRADOR y ALMACEN:
 *   - Lista para un posible pedido a proveedor. Sugiere: bajo el mínimo, cerca del mínimo (hasta 10 % arriba) y especiales.
 *   - Título obligatorio. Código, nombre, cantidad en unidades / cajas / paquetes. Productos no registrados a mano.
 *   - BORRADOR: solo quien la creó la edita → TERMINADA: queda fija (se puede copiar). Excel (sin stock) y PDF.
 *  9.0.2: listas — nuevo grupo "Sin stock" (stock 0 o menos, tenga o no stock mínimo).
 *  9.0.1: la devolución SIN nota también agrega productos de OTRAS sucursales de la empresa
 *    (solo a esta devolución = no entra al stock, o asignarlo a la sucursal) y "No registrado", como en la venta.
 *  Objeto global F9 (ver al final).
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, ALM = R.ALM;
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const X = F6.util;
  const txt = X.txt, num = X.num, n0 = X.n0, red = X.red, fmt = X.fmt, norm = X.norm, mismo = X.mismo, activo = X.activo,
    hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta, campo = X.campo, campoNum = X.campoNum, lista = X.lista,
    mensaje = X.mensaje, modalAncho = X.modalAncho, contenedor = X.contenedor, vacio = X.vacio, icoX = X.icoX;

  // ---------- Menú: devoluciones solo administradores; listas para Almacén y administradores ----------
  (function ajustarMenu() {
    const d = App.itemMenu('devoluciones'), l = App.itemMenu('listas');
    if (d) d.roles = [AG, ADM];
    if (l) { l.roles = [AG, ADM, ALM]; l.t = 'Listas de productos'; }
  })();

  const ICO9 = {
    mas: 'M12 5v14M5 12h14',
    devolver: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
    engranaje: 'M12 15a3 3 0 100-6 3 3 0 000 6M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
    pdf: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6',
    excel: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M8 13l4 5M12 13l-4 5',
    copiar: 'M8 8h12v12H8zM4 16V4h12',
    lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    check: 'M20 6L9 17l-5-5'
  };
  const ic = n => ICO9[n] ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO9[n] + '"/></svg>' : icoX(n);

  // ============================================================
  //  UTILIDADES
  // ============================================================
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && Sesion.actual.usuario_id;
  const esAdmin = () => rol() === AG || rol() === ADM;
  const haceListas = () => [AG, ADM, ALM].indexOf(rol()) >= 0;
  const anulado = x => !!x && x.estado === 'ANULADO';
  const bs = v => U.bs(v);
  const corto = numero => String(numero || '').split('-').pop();
  const dia = iso => String(iso || '').slice(0, 10);
  /** Días entre dos fechas (solo el día, hora de Bolivia). */
  const diasEntre = (desde, hasta) => Math.round((Date.parse(dia(hasta) + 'T12:00:00') - Date.parse(dia(desde) + 'T12:00:00')) / 86400000) || 0;
  const NOMBRE_PRES = { UNIDAD: 'Unidad', PAQUETE: 'Paquete', CAJA: 'Caja' };
  const unidadTxt = p => String((p && p.unidad) || 'u').toLowerCase();
  const porNombre = (a, b) => txt(a.nombre || a.razon_social).localeCompare(txt(b.nombre || b.razon_social), 'es');
  const ordenSuc = (a, b) => (b.es_central === 'SI') - (a.es_central === 'SI') || porNombre(a, b);

  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u.nombre]));
    return id => m.get(String(id)) || '';
  }
  async function pendientesDe(tabla) {
    const m = {};
    (await Sesion.local.salida()).filter(x => x.tabla === tabla).forEach(x => { m[x.clave] = x.estado; });
    return m;
  }
  const etiquetaEnvio = estado => !estado ? '' : estado === 'PENDIENTE'
    ? ' <span class="etiqueta amarilla" title="Se enviará al servidor al sincronizar">Por enviar</span>'
    : ' <a class="etiqueta roja" href="#/sincronizacion" title="El servidor no lo aceptó. Vea Sincronización">No aceptado</a>';
  async function opcionesLista(nombre, def) {
    const l = (await Datos.lista(nombre)).map(x => [x.codigo, x.nombre]);
    return l.length ? l : def;
  }
  const nombreDe = (l, cod) => (l.find(x => x[0] === cod) || [cod, cod || ''])[1];
  const MOTIVOS_DEF = [['MAL_ESTADO', 'Producto en mal estado / defectuoso'], ['EQUIVOCADO', 'El cliente se equivocó de producto'],
    ['NO_SIRVE', 'No le sirvió / no lo necesita'], ['OTRO', 'Otro']];
  const METODOS_DEF = [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta']];
  const FORMAS = { EFECTIVO: 'Devuelto desde la caja', DESCUENTO_DEUDA: 'Descontado de la deuda', DEUDA_Y_EFECTIVO: 'Descontado de la deuda + devuelto desde la caja',
    CAMBIO: 'Cambio por otro producto' };

  /** Ventana para un texto obligatorio (motivo). Devuelve { texto, modal } o null. */
  function pedirTexto(titulo, texto, etiqueta, boton, extraHtml) {
    return new Promise(listo => {
      App.modal({ titulo: titulo, cerrable: false,
        html: '<p style="margin:0 0 12px;line-height:1.5">' + texto + '</p>' + (extraHtml || '') +
          campo('f9Txt', etiqueta, '', { req: true, area: true, attrs: ' maxlength="250"' }) + '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: boton, clase: 'btn-peligro', accion: m => {
          const v = txt($('#f9Txt', m).value);
          if (v.length < 4) return mensaje(m, 'Escriba el motivo (al menos 4 letras).');
          listo({ texto: v, modal: m });
        } }] });
    });
  }

  // ============================================================
  //  DEVOLUCIONES: datos
  // ============================================================
  // Fase 12.5.1: líneas devueltas por pieza
  const esPz = x => x.presentacion === 'PIEZA' && n0(x.factor) > 0;
  const cantDev = x => esPz(x) ? n0(x.cantidad) : n0(x.cantidad_unidades);
  const precioDev = x => esPz(x) ? red(n0(x.precio_unitario) * n0(x.factor), 2) : n0(x.precio_unitario);
  /** Devoluciones de una nota de venta (también las anuladas), de la más nueva a la más vieja. */
  async function devolucionesDeVenta(ventaId) {
    return (await Datos.listar('DEVOLUCIONES', d => mismo(d.documento_origen_id, ventaId)))
      .sort((a, b) => String(b.fecha || b.creado_en).localeCompare(String(a.fecha || a.creado_en)));
  }
  /** Map venta_detalle_id → unidades ya devueltas (devoluciones vigentes de la nota). */
  async function devueltoPorLinea(ventaId, excluirDevId) {
    const ids = new Set((await devolucionesDeVenta(ventaId)).filter(d => !anulado(d) && !mismo(d.id, excluirDevId)).map(d => String(d.id)));
    const m = new Map();
    if (!ids.size) return m;
    (await Datos.listar('DEVOLUCIONES_DETALLE', x => ids.has(String(x.devolucion_id)))).forEach(x => {
      const k = String(x.venta_detalle_id || '');
      if (k) m.set(k, red((m.get(k) || 0) + n0(x.cantidad_unidades), 6));
    });
    return m;
  }
  /** '' / PARCIAL / TOTAL según lo devuelto de cada línea. extra: Map venta_detalle_id → unidades de esta devolución. */
  async function estadoDevolucionVenta(ventaId, extra, excluirDevId) {
    const det = await Datos.listar('VENTAS_DETALLE', d => mismo(d.venta_id, ventaId));
    const ya = await devueltoPorLinea(ventaId, excluirDevId);
    let alguna = false, todas = det.length > 0;
    det.forEach(d => {
      const dev = (ya.get(String(d.id)) || 0) + ((extra && extra.get(String(d.id))) || 0);
      if (dev > 0.0001) alguna = true;
      if (dev + 0.0001 < n0(d.cantidad_unidades)) todas = false;
    });
    return !alguna ? '' : todas ? 'TOTAL' : 'PARCIAL';
  }
  /** Plazo de la empresa: EMPRESAS.dias_devolucion → CONFIG dias_devolucion → 7. */
  async function plazoDe(empresaId) {
    const e = empresaId ? await Datos.obtener('EMPRESAS', empresaId) : null;
    const v = e ? txt(e.dias_devolucion) : '';
    if (/^\d{1,3}$/.test(v)) return Number(v);
    const c = txt(await Datos.config('dias_devolucion', '7'));
    return /^\d{1,3}$/.test(c) ? Number(c) : 7;
  }
  /** Lo que el cliente pagó por UNA unidad de la línea (precio con el descuento general de la nota ya restado; sin el precio extra). */
  function precioPagado(v, d) {
    const u = n0(d.cantidad_unidades);
    if (!(u > 0)) return 0;
    const base = Math.max(n0(d.subtotal) - n0(d.precio_extra), 0) / u;
    const sub = n0(v.subtotal);
    const k = sub > 0 ? Math.min(Math.max(n0(v.total) / sub, 0), 1) : 1;
    return red(base * k, 4);
  }

  // ============================================================
  //  PANTALLA: DEVOLUCIONES
  // ============================================================
  const fDev = { empresaId: '', sucursalId: '', estado: 'ACTIVO', periodo: 'MES', buscar: '', limite: 50 };
  const PERIODOS = [['HOY', 'Hoy'], ['SEMANA', 'Últimos 7 días'], ['MES', 'Este mes'], ['MES_ANT', 'Mes pasado'], ['TODO', 'Todas las fechas']];
  function rango(v) {
    const h = hoy(), pm = h.slice(0, 8) + '01';
    return { HOY: [h, h], SEMANA: [sumarDias(h, -6), h], MES: [pm, h], TODO: ['', ''], MES_ANT: [sumarDias(pm, -1).slice(0, 8) + '01', sumarDias(pm, -1)] }[v] || ['', ''];
  }

  App.pantalla('devoluciones', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      if (!esAdmin()) { raiz.innerHTML = vacio('lock', 'Las devoluciones las registra un administrador.'); return; }
      const a = await F6.alcance();
      if (!a.empresas.some(e => mismo(e.id, fDev.empresaId))) fDev.empresaId = (App.contexto.empresa && App.contexto.empresa.id) || (a.empresas[0] || {}).id || '';
      const sucs = a.sucursales.filter(s => mismo(s.empresa_id, fDev.empresaId)).sort(ordenSuc);
      if (fDev.sucursalId && !sucs.some(s => mismo(s.id, fDev.sucursalId))) fDev.sucursalId = '';
      if (!sucs.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Devoluciones</h1></div></div>' + vacio('store', 'No hay sucursales en esta empresa.'); return; }
      const ids = new Set((fDev.sucursalId ? sucs.filter(s => mismo(s.id, fDev.sucursalId)) : sucs).map(s => String(s.id)));
      const nomSuc = id => (sucs.find(s => mismo(s.id, id)) || {}).nombre || '';
      const devs = (await Datos.listar('DEVOLUCIONES', d => ids.has(String(d.sucursal_id))))
        .sort((x, y) => String(y.fecha || y.creado_en).localeCompare(String(x.fecha || x.creado_en)));
      const det = await Datos.listar('DEVOLUCIONES_DETALLE');
      const porDev = new Map();
      det.forEach(d => { const k = String(d.devolucion_id); if (!porDev.has(k)) porDev.set(k, []); porDev.get(k).push(d); });
      const nomU = await nombresUsuarios();
      const pend = await pendientesDe('DEVOLUCIONES');
      const plazo = await plazoDe(fDev.empresaId);
      const motivos = await opcionesLista('MOTIVO_DEVOLUCION', MOTIVOS_DEF);
      const mes = hoy().slice(0, 7);
      const delMes = devs.filter(d => !anulado(d) && String(d.fecha || d.creado_en).slice(0, 7) === mes);
      const malMes = delMes.reduce((s, d) => s + (porDev.get(String(d.id)) || []).filter(x => x.reingresa_stock !== 'SI')
        .reduce((t, x) => t + n0(x.cantidad_unidades) * n0(x.costo_unitario), 0), 0);

      raiz.innerHTML = '<div class="titulo"><div><h1>Devoluciones</h1><p>Productos que devuelven los clientes. En <b>buen estado</b> vuelven al stock; en <b>mal estado</b> ' +
        'quedan registrados (no vuelven). El dinero sale de la caja o se descuenta de la deuda de la nota. Plazo: <b>' + plazo + ' día(s)</b> desde la fecha de la nota.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="plazo">' + ic('engranaje') + 'Plazo (' + plazo + ' días)</button>' +
        '<button class="btn btn-borde" data-acc="sinnota">Sin nota de venta</button>' +
        '<button class="btn btn-principal" data-acc="nueva">' + ic('mas') + 'Nueva devolución</button></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Devoluciones de este mes</span><b class="cifra">' + delMes.length + '</b></div>' +
        '<div class="tarjeta tile"><span>Devuelto este mes</span><b class="cifra chica">' + bs(delMes.reduce((s, d) => s + n0(d.total), 0)) + '</b></div>' +
        '<div class="tarjeta tile"><span>Mal estado (al costo) este mes</span><b class="cifra chica' + (malMes > 0 ? ' roja' : '') + '">' + bs(red(malMes, 2)) + '</b></div>' +
        '<div class="tarjeta tile"><span>Fuera de plazo / sin nota (mes)</span><b class="cifra' + (delMes.some(d => d.fuera_plazo === 'SI' || d.sin_nota === 'SI') ? ' amarilla' : '') + '">' +
        delMes.filter(d => d.fuera_plazo === 'SI' || d.sin_nota === 'SI').length + '</b></div></div>' +
        '<div class="filtros">' +
        (rol() === AG && a.empresas.length > 1 ? '<div class="campo corto"><label for="dvEmp">Empresa</label>' + lista('dvEmp', a.empresas.map(e => [e.id, e.nombre]), fDev.empresaId) + '</div>' : '') +
        (sucs.length > 1 ? '<div class="campo corto"><label for="dvSuc">Sucursal</label>' + lista('dvSuc', [['', 'Todas']].concat(sucs.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])), fDev.sucursalId) + '</div>' : '') +
        '<div class="campo corto"><label for="dvPer">Periodo</label>' + lista('dvPer', PERIODOS, fDev.periodo) + '</div>' +
        '<div class="campo corto"><label for="dvEst">Estado</label>' + lista('dvEst', [['ACTIVO', 'Vigentes'], ['ANULADO', 'Anuladas'], ['TODOS', 'Todas']], fDev.estado) + '</div>' +
        '<div class="campo"><label for="dvBus">Buscar</label><input class="entrada" id="dvBus" value="' + esc(fDev.buscar) + '" placeholder="Número, nota de venta o cliente" autocomplete="off"></div></div>' +
        '<div id="dvLista"></div>';

      const pintar = () => {
        const r = rango(fDev.periodo);
        const pal = norm(fDev.buscar).split(/\s+/).filter(Boolean);
        const vista = devs.filter(d => (fDev.estado === 'TODOS' || (fDev.estado === 'ANULADO') === anulado(d)) &&
          (!r[0] || dia(d.fecha || d.creado_en) >= r[0]) && (!r[1] || dia(d.fecha || d.creado_en) <= r[1]) &&
          (!pal.length || pal.every(w => norm([d.numero, d.venta_numero, d.cliente_nombre].join(' ')).indexOf(w) >= 0)));
        const cont = $('#dvLista', raiz);
        if (!devs.length) { cont.innerHTML = vacio('undo', '<b>Todavía no hay devoluciones.</b><br>Se registran desde la nota de venta (botón <b>Devolver productos</b>) o con <b>Nueva devolución</b>.'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ninguna devolución en esta vista.'); return; }
        const mostrar = vista.slice(0, fDev.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Nota de venta</th><th>Cliente</th>' +
          (sucs.length > 1 && !fDev.sucursalId ? '<th>Sucursal</th>' : '') + '<th class="num">Productos</th><th class="num">Total</th><th>Dinero</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(d => {
            const lineas = porDev.get(String(d.id)) || [];
            const buenas = lineas.filter(x => x.reingresa_stock === 'SI').length;
            return '<tr class="clic' + (anulado(d) ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(d.id) + '"><td><b class="mono">' + esc(d.numero) + '</b>' + etiquetaEnvio(pend[d.id]) +
              '<span class="sub">' + esc(nomU(d.creado_por)) + '</span></td><td>' + esc(U.fechaCorta(d.fecha || d.creado_en)) + '</td>' +
              '<td>' + (d.venta_numero ? '<span class="mono">' + esc(d.venta_numero) + '</span>' + (txt(d.dias_venta) !== '' ? '<span class="sub">' + esc(d.dias_venta) + ' día(s) después</span>' : '') :
                '<span class="etiqueta amarilla">Sin nota</span>') + '</td>' +
              '<td>' + esc(d.cliente_nombre || 'Cliente general') + '<span class="sub">' + esc(nombreDe(motivos, d.motivo)) + '</span></td>' +
              (sucs.length > 1 && !fDev.sucursalId ? '<td>' + esc(nomSuc(d.sucursal_id)) + '</td>' : '') +
              '<td class="num">' + lineas.length + (lineas.length ? '<span class="sub">' + buenas + ' al stock · ' + (lineas.length - buenas) + ' mal estado</span>' : '') + '</td>' +
              '<td class="num"><b>' + bs(d.total) + '</b></td><td>' + esc(FORMAS[d.forma_reembolso] || d.forma_reembolso || '—') + '</td>' +
              '<td>' + (anulado(d) ? '<span class="etiqueta roja">Anulada</span>' : '<span class="etiqueta verde">Vigente</span>') +
              (d.fuera_plazo === 'SI' ? ' <span class="etiqueta amarilla">Fuera de plazo</span>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' devolución(es) · ' + bs(vista.filter(d => !anulado(d)).reduce((s, d) => s + n0(d.total), 0)) + ' devuelto.</p>');
      };
      pintar();
      const iB = $('#dvBus', raiz);
      iB.oninput = () => { fDev.buscar = iB.value; fDev.limite = 50; pintar(); };
      $('#dvPer', raiz).onchange = e => { fDev.periodo = e.target.value; fDev.limite = 50; pintar(); };
      $('#dvEst', raiz).onchange = e => { fDev.estado = e.target.value; fDev.limite = 50; pintar(); };
      if ($('#dvEmp', raiz)) $('#dvEmp', raiz).onchange = e => { fDev.empresaId = e.target.value; fDev.sucursalId = ''; App.refrescarContexto(); };
      if ($('#dvSuc', raiz)) $('#dvSuc', raiz).onchange = e => { fDev.sucursalId = e.target.value; App.refrescarContexto(); };
      raiz.onclick = ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        const suc = sucs.find(s => mismo(s.id, fDev.sucursalId)) || (App.contexto.sucursal && sucs.find(s => mismo(s.id, App.contexto.sucursal.id))) || sucs[0];
        switch (b.dataset.acc) {
          case 'nueva': return elegirNota(suc, sucs);
          case 'sinnota': return formDevolucion({ sucursalId: suc.id });
          case 'plazo': return cambiarPlazo(fDev.empresaId);
          case 'ver': return verDevolucion(b.dataset.id);
          case 'mas': fDev.limite += 100; return pintar();
        }
      };
    }
  });

  // ---------- Plazo para devolver (EMPRESAS.dias_devolucion) ----------
  async function cambiarPlazo(empresaId) {
    if (!esAdmin()) return;
    const e = await Datos.obtener('EMPRESAS', empresaId);
    if (!e) return App.aviso('No se encontró la empresa.', 'error');
    const actual = await plazoDe(empresaId);
    App.modal({ titulo: 'Plazo para devoluciones · ' + (e.nombre || ''),
      html: '<p class="nota">Cuántos días tiene el cliente para devolver un producto, contados desde la <b>fecha de la nota de venta</b>. ' +
        'Ej.: con 7 días, una nota del 01/12 se puede devolver hasta el 08/12. El plazo no se guarda en cada nota: si lo cambia, vale para todas.</p>' +
        '<p class="nota">Pasado el plazo, la app pregunta antes de registrar y avisa con una alerta.</p>' +
        campoNum('f9Plazo', 'Días para devolver', actual, { req: true, ayuda: 'Número entero de 0 a 365. 0 = solo el mismo día de la venta.' }) + '<div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
        const v = txt($('#f9Plazo', m).value);
        if (!/^\d{1,3}$/.test(v) || Number(v) > 365) return mensaje(m, 'Escriba un número entero de días (0 a 365).');
        await Datos.guardar('EMPRESAS', { id: e.id, dias_devolucion: String(Number(v)) });
        App.aviso('Plazo para devoluciones: ' + Number(v) + ' día(s)', 'ok');
        await App.refrescarContexto();
        return true;
      } }] });
  }

  // ---------- Elegir la nota de venta ----------
  async function elegirNota(suc, sucs) {
    let sucId = suc.id;
    const plazo = await plazoDe(suc.empresa_id);
    const f = modalAncho({ titulo: 'Nueva devolución · elegir la nota de venta',
      html: '<div class="filtros">' + (sucs.length > 1 ? '<div class="campo corto"><label for="f9nSuc">Sucursal</label>' + lista('f9nSuc', sucs.map(s => [s.id, s.nombre]), sucId) + '</div>' : '') +
        '<div class="campo"><label for="f9nBus">Buscar la nota</label><input class="entrada" id="f9nBus" autocomplete="off" placeholder="Número (ej. 000015) o nombre del cliente"></div></div>' +
        '<p class="nota">Plazo: <b>' + plazo + ' día(s)</b>. Las notas fuera de plazo se ven en amarillo (se puede igual, con aviso).</p><div id="f9nLista"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Sin nota de venta', clase: 'btn-borde', accion: () => { formDevolucion({ sucursalId: sucId }); return true; } }] });
    let ventas = [];
    const cargar = async () => {
      ventas = (await Datos.listar('VENTAS', v => mismo(v.sucursal_id, sucId) && !anulado(v) && v.estado !== 'POR_COBRAR'))
        .sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
    };
    const pintar = () => {
      const pal = norm($('#f9nBus', f).value).split(/\s+/).filter(Boolean);
      const vista = ventas.filter(v => !pal.length || pal.every(w => norm([v.numero, v.cliente_nombre, v.cliente_nit].join(' ')).indexOf(w) >= 0)).slice(0, 40);
      $('#f9nLista', f).innerHTML = !vista.length ? '<p class="vacio">Ninguna nota coincide.</p>' :
        '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Nota</th><th>Fecha</th><th>Cliente</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
        vista.map(v => {
          const d = diasEntre(v.fecha, hoy());
          const fuera = d > plazo;
          return '<tr class="' + (fuera ? 'f9-fuera' : '') + '"><td><b class="mono">' + esc(v.numero) + '</b>' +
            (v.devolucion === 'TOTAL' ? ' <span class="etiqueta morada">Devuelta</span>' : v.devolucion === 'PARCIAL' ? ' <span class="etiqueta">Devuelta en parte</span>' : '') + '</td>' +
            '<td>' + fechaCorta(v.fecha) + '<span class="sub">hace ' + d + ' día(s)' + (fuera ? ' · fuera de plazo' : '') + '</span></td>' +
            '<td>' + esc(v.cliente_nombre || 'Cliente general') + '<span class="sub">' + (v.tipo_venta === 'CREDITO' ? 'Crédito' : 'Contado') + '</span></td>' +
            '<td class="num">' + bs(v.total) + '</td><td class="acc">' + (v.devolucion === 'TOTAL' ? '<span class="suave">Ya se devolvió todo</span>' :
              '<button type="button" class="btn btn-chico btn-principal" data-f9-venta="' + esc(v.id) + '">' + ic('devolver') + 'Devolver</button>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    };
    await cargar();
    pintar();
    $('#f9nBus', f).oninput = pintar;
    $('#f9nBus', f).focus();
    if ($('#f9nSuc', f)) $('#f9nSuc', f).onchange = async e => { sucId = e.target.value; await cargar(); pintar(); };
    f.addEventListener('click', ev => {
      const b = ev.target.closest('[data-f9-venta]');
      if (!b) return;
      f.remove();
      formDevolucion({ ventaId: b.dataset.f9Venta });
    });
  }

  // ============================================================
  //  FORMULARIO DE DEVOLUCIÓN (desde una nota o sin nota)
  //  op: { ventaId } o { sucursalId } (sin nota de venta)
  // ============================================================
  async function formDevolucion(op) {
    op = op || {};
    if (!esAdmin()) return App.aviso('Las devoluciones las registra un administrador.', 'error');
    const c = await Catalogo.cargar();
    let v = null, det = [], ya = new Map(), saldo = 0;
    if (op.ventaId) {
      v = await Datos.obtener('VENTAS', op.ventaId);
      if (!v) return App.aviso('No se encontró la nota de venta. Sincronice e intente de nuevo.', 'error');
      if (anulado(v)) return App.aviso('La nota ' + v.numero + ' está anulada.', 'error');
      if (v.estado === 'POR_COBRAR') return App.aviso('La nota ' + v.numero + ' todavía no se cobró: anúlela en lugar de devolver.', 'info', 7);
      det = (await Datos.listar('VENTAS_DETALLE', d => mismo(d.venta_id, v.id))).sort((a, b) => n0(a.orden) - n0(b.orden));
      ya = await devueltoPorLinea(v.id);
      if (v.tipo_venta === 'CREDITO') saldo = Math.max(F7.saldoVenta(v, await F7.abonosPorVenta()), 0);
    }
    const suc = await Datos.obtener('SUCURSALES', v ? v.sucursal_id : op.sucursalId);
    if (!suc) return App.aviso('No se encontró la sucursal.', 'error');
    const empresa = await Datos.obtener('EMPRESAS', suc.empresa_id) || {};
    const plazo = await plazoDe(suc.empresa_id);
    const dias = v ? diasEntre(v.fecha, hoy()) : 0;
    const fuera = !!v && dias > plazo;
    const motivos = await opcionesLista('MOTIVO_DEVOLUCION', MOTIVOS_DEF);
    const metodos = await opcionesLista('METODO_PAGO', METODOS_DEF);
    const caja0 = await F7.cajaAbierta(suc.id);
    const psSuc = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && activo(x))).map(x => [String(x.producto_id), x]));
    const clientes = v ? [] : (await Datos.listar('CLIENTES', x => mismo(x.empresa_id, suc.empresa_id) && x.estado !== 'INACTIVO')).sort(porNombre);

    // Líneas: desde la nota (cada producto vendido) o agregadas a mano (sin nota)
    let lin = det.map(d => {
      const p = d.producto_id ? c.porId.get(String(d.producto_id)) : null;
      const fz = d.presentacion === 'PIEZA' && n0(d.factor) > 0 ? n0(d.factor) : 1;      // Fase 12.5.1: vendido por pieza → se devuelve por pieza
      const vendidas = fz !== 1 ? n0(d.cantidad) : n0(d.cantidad_unidades), yaD = red((ya.get(String(d.id)) || 0) / fz, 3);
      const disp = red(Math.max(vendidas - yaD, 0), 3);
      const alStock = d.tipo_item === 'SUCURSAL' && !!d.producto_id;
      return { d: d, p: p, codigo: d.codigo || (p && p.codigo) || '', desc: d.descripcion || (p && p.nombre) || '(producto)', unidad: d.unidad || (p && p.unidad) || '', fz: fz,
        vendidas: vendidas, ya: yaD, disp: disp, precio: red(precioPagado(v, d) * fz, 4), cant: 0, alStock: alStock, estado: 'NO', tipo: d.tipo_item || 'SUCURSAL' };
    });
    let uid = 0;

    const html = '<div class="doc-cabeza"><b>' + esc(empresa.nombre || '') + ' · ' + esc(suc.nombre || '') + '</b><span>' +
      (v ? 'Nota de venta <b class="mono">' + esc(v.numero) + '</b> · ' + esc(v.cliente_nombre || 'Cliente general') + ' · ' + (v.tipo_venta === 'CREDITO' ? 'Crédito' : 'Contado') + ' · total ' + bs(v.total)
        : 'Devolución <b>sin nota de venta</b> (precio a mano)') + '</span></div>' +
      (v ? '<div class="msg ' + (fuera ? 'msg-aviso' : 'msg-info') + ' f9-plazo">Vendido el <b>' + fechaCorta(v.fecha) + '</b>, hace <b>' + dias + ' día(s)</b> (plazo: ' + plazo + ' días).' +
        (fuera ? ' <b>Fuera de plazo:</b> se puede registrar igual (usted es administrador) y quedará una alerta.' : '') + '</div>'
        : '<div class="msg msg-aviso">Sin nota de venta: escriba el precio que pagó el cliente. Quedará una <b>alerta</b> para revisión.</div>' +
          '<div class="form-2"><div class="campo"><label for="f9Cli">Cliente registrado (opcional)</label>' + lista('f9Cli', [['', '— Cliente general —']].concat(clientes.map(x => [x.id, x.razon_social])), '') + '</div>' +
          campo('f9CliNom', 'Nombre del cliente', '', { attrs: ' maxlength="80"', ph: 'Si no está registrado' }) + '</div><div id="f9Bus"></div>') +
      '<p class="nota">Escriba cuántas <b>unidades</b> devuelve de cada producto y elija su estado: <b>Buen estado</b> = vuelve al stock · <b>Mal estado</b> = no vuelve (queda registrado).' +
      (v ? ' El precio es lo que el cliente pagó en esta nota (con el descuento ya restado).' : '') + '</p>' +
      (v ? '<div class="acciones-fila f9-acc"><button type="button" class="btn btn-borde btn-chico" data-f9-todo>Devolver todo</button>' +
        '<button type="button" class="btn btn-borde btn-chico" data-f9-cero>Todo en 0</button></div>' : '') +
      '<div id="f9Lineas"></div>' +
      '<div class="form-2"><div class="campo"><label for="f9Mot">Motivo <span class="req">*</span></label>' + lista('f9Mot', [['', '— Elija —']].concat(motivos), '') + '</div>' +
      campo('f9Obs', 'Observación', '', { area: true, attrs: ' maxlength="300"', ph: 'Ej. La broca vino rota' }) + '</div>' +
      '<div id="f9Dinero"></div>' +
      (v && v.cliente_id !== undefined ? '<label class="check f9-cambio"><input type="checkbox" id="f9Cambio"><span><b>Cambio por otro producto</b>' +
        '<small>Al guardar se abre una nota de venta nueva para el mismo cliente. La diferencia se cobra o se devuelve en la caja.</small></span></label>' : '') +
      '<div class="f-msg"></div>';
    const f = modalAncho({ titulo: v ? 'Devolver productos · ' + v.numero : 'Devolución sin nota de venta', html: html, cerrable: false, botones: [
      { t: 'Cancelar', accion: async () => !lin.some(l => n0(l.cant) > 0) || await App.confirmar('Salir sin guardar', 'Se perderá lo que escribió.', 'Salir', 'btn-peligro') },
      { t: 'Registrar devolución', clase: 'btn-principal', accion: m => guardar(m) }] });
    $('.modal', f).classList.add('extra-ancho');

    const unidades = l => red(n0(l.cant), 3);
    const enBase = l => red(unidades(l) * (l.fz || 1), 6);   // en la unidad del catálogo (para el stock)
    const subtotal = l => red(unidades(l) * n0(l.precio), 2);
    const total = () => red(lin.reduce((s, l) => s + subtotal(l), 0), 2);
    const reparto = () => {
      const t = total();
      const deuda = v && v.tipo_venta === 'CREDITO' ? red(Math.min(t, saldo), 2) : 0;
      return { total: t, deuda: deuda, caja: red(t - deuda, 2) };
    };
    const filaHtml = (l, k) => {
      const u = unidades(l);
      const mal = u > l.disp + 0.0001 && !!v;
      return '<tr data-k="' + k + '" class="' + (u > 0 ? (l.estado === 'SI' ? 'f9-buen' : 'f9-mal') : '') + '">' +
        '<td><b>' + esc(l.desc) + '</b><span class="sub mono">' + esc(l.codigo) + '</span>' +
        (l.tipo === 'PEDIDO' ? '<span class="sub">' + (v ? 'Conseguido para la venta' : 'De otra sucursal · no entra al stock') + '</span>' : l.tipo === 'LIBRE' ? '<span class="sub">No registrado</span>' : '') + '</td>' +
        (v ? '<td class="num">' + fmt(l.vendidas) + ' <small class="suave">' + (l.fz && l.fz !== 1 ? 'pieza(s)' : esc(String(l.unidad).toLowerCase())) + '</small>' +
          (l.ya ? '<span class="sub txt-amarillo">Ya devuelto: ' + fmt(l.ya) + '</span>' : '') + '</td>' : '') +
        '<td class="num">' + (v ? bs(l.precio) : '<input class="entrada num-in" inputmode="decimal" data-precio value="' + esc(l.precio === '' ? '' : String(l.precio)) + '" placeholder="Bs">') + '</td>' +
        '<td><input class="entrada num-in" inputmode="decimal" data-cant value="' + (n0(l.cant) ? esc(fmt(l.cant)) : '') + '" placeholder="0"' + (v && !(l.disp > 0) ? ' disabled' : '') + '>' +
          (v ? '<span class="sub' + (mal ? ' txt-rojo' : '') + '">' + (l.disp > 0 ? 'Puede devolver hasta ' + fmt(l.disp) : 'Ya se devolvió todo') + '</span>' : '') + '</td>' +
        '<td>' + (l.alStock ? lista('f9E' + k, [['NO', 'Mal estado (no vuelve)'], ['SI', 'Buen estado (vuelve al stock)']], l.estado, ' data-estado')
          : '<span class="suave">No entra al stock</span>') + '</td>' +
        '<td class="num"><b>' + (u > 0 ? bs(subtotal(l)) : '—') + '</b></td>' +
        (v ? '' : '<td class="acc"><button type="button" class="btn btn-icono" data-quitar title="Quitar">' + icoX('quitar') + '</button></td>') + '</tr>';
    };
    const pintarDinero = () => {
      const r = reparto();
      const met = $('#f9Met', f) ? $('#f9Met', f).value : 'EFECTIVO';
      const ref = $('#f9Ref', f) ? $('#f9Ref', f).value : '';
      $('#f9Dinero', f).innerHTML = '<div class="totales f9-totales"><div class="grande"><span>Total a devolver</span><b>' + bs(r.total) + '</b></div>' +
        (v && v.tipo_venta === 'CREDITO' ? '<div><span>Saldo que debe en esta nota</span><b>' + bs(saldo) + '</b></div>' +
          '<div><span>Se descuenta de la deuda</span><b>' + bs(r.deuda) + '</b></div>' : '') +
        '<div><span>Se devuelve desde la caja</span><b>' + bs(r.caja) + '</b></div></div>' +
        (r.caja > 0 ? '<div class="form-2"><div class="campo"><label for="f9Met">Cómo se devuelve el dinero</label>' + lista('f9Met', metodos, met) + '</div>' +
          campo('f9Ref', 'Referencia (N.º de transferencia, QR…)', ref, { attrs: ' maxlength="60"', clase: met === 'EFECTIVO' ? 'oculto' : '' }) + '</div>' +
          '<p class="nota">' + (caja0 ? 'Sale de la caja abierta <b>' + esc(caja0.numero) + '</b> (egreso).' : '<b class="txt-amarillo">No hay caja abierta en ' + esc(suc.nombre) + ':</b> se pedirá abrirla al guardar.') + '</p>' : '');
    };
    const pintar = () => {
      $('#f9Lineas', f).innerHTML = !lin.length ? '<div class="dv-vacio">' + ic('devolver') + '<span>' + (v ? 'La nota no tiene productos.' : 'Agregue los productos que devuelve el cliente.') + '</span></div>' :
        '<div class="tabla-env"><table class="tabla compacta f9-tabla"><thead><tr><th>Producto</th>' + (v ? '<th class="num">Vendido</th>' : '') +
        '<th class="num">Precio pagado c/u</th><th>Devuelve (unidades)</th><th>Estado</th><th class="num">Subtotal</th>' + (v ? '' : '<th></th>') + '</tr></thead><tbody>' +
        lin.map(filaHtml).join('') + '</tbody></table></div>';
      pintarDinero();
    };
    const repintarFila = k => {
      const tr = $('#f9Lineas tr[data-k="' + k + '"]', f);
      if (!tr) return pintar();
      const tmp = document.createElement('tbody');
      tmp.innerHTML = filaHtml(lin[k], k);
      tr.replaceWith(tmp.firstChild);
      pintarDinero();
    };
    pintar();

    // Sin nota: buscador de productos (9.0.1: también de otras sucursales de la empresa y "No registrado",
    // igual que en la cotización y la venta)
    if (!v) {
      const tienePrecio = x => !!x && (n0(x.precio_unidad) > 0 || n0(x.precio_mayor) > 0 || n0(x.precio_caja) > 0);
      const sucsEmp = new Map((await Datos.listar('SUCURSALES', s => mismo(s.empresa_id, suc.empresa_id) && s.estado !== 'INACTIVO' && !mismo(s.id, suc.id))).map(s => [String(s.id), s]));
      const otras = new Map();   // producto_id → [{ suc, ps }]
      (await Datos.listar('PRODUCTOS_SUCURSAL', x => sucsEmp.has(String(x.sucursal_id)) && activo(x))).forEach(x => {
        const k = String(x.producto_id);
        if (!otras.has(k)) otras.set(k, []);
        otras.get(k).push({ suc: sucsEmp.get(String(x.sucursal_id)), ps: x });
      });
      const mejorOtra = pid => (otras.get(String(pid)) || []).slice().sort((a, b) => tienePrecio(b.ps) - tienePrecio(a.ps))[0] || null;
      const cont = $('#f9Bus', f);
      cont.innerHTML = '<div class="campo"><label for="f9BusI">Agregar producto <small class="suave">(código, código de barras o nombre)</small></label>' +
        '<div class="f9-bus-fila"><input class="entrada" id="f9BusI" autocomplete="off" enterkeyhint="search" placeholder="Ej. martillo 16, stanley">' +
        '<button type="button" class="btn btn-borde" id="f9Libre" title="Producto que no está en el catálogo">No registrado</button></div>' +
        '<div class="bp-resultados"></div></div>';
      const iB = $('#f9BusI', f), sug = $('.bp-resultados', cont);
      let res = [], verOtras = false;
      const nuevaLinea = (p, tipo, precio, cant) => {
        lin.push({ d: null, p: p, codigo: p ? p.codigo : '', desc: p ? p.nombre : '', unidad: p ? (p.unidad || '') : '', vendidas: 0, ya: 0, disp: Infinity,
          precio: precio > 0 ? precio : '', cant: cant || 1, alStock: tipo === 'SUCURSAL', estado: 'NO', tipo: tipo, uid: ++uid });
      };
      const limpiar = () => { iB.value = ''; sug.innerHTML = ''; res = []; verOtras = false; };
      const agregar = async p => {
        if (!p) return;
        if (lin.some(l => l.p && mismo(l.p.id, p.id))) { App.aviso('«' + p.nombre + '» ya está en la devolución: cambie la cantidad.', 'info', 4); limpiar(); return; }
        let ps = psSuc.get(String(p.id));
        if (ps) { nuevaLinea(p, 'SUCURSAL', n0(ps.precio_unidad)); limpiar(); return pintar(); }
        const otra = mejorOtra(p.id);
        const r = await preguntarOtraSucursal(p, otra);
        if (!r) return;
        if (r.asignar) {
          ps = await asignarASucursal(p, otra);
          if (ps) psSuc.set(String(p.id), ps);
          nuevaLinea(p, 'SUCURSAL', n0(ps && ps.precio_unidad) || n0(otra && otra.ps.precio_unidad));
        } else nuevaLinea(p, 'PEDIDO', n0(otra && otra.ps.precio_unidad));
        limpiar();
        pintar();
      };
      const pintarRes = async () => {
        const q = txt(iB.value);
        if (!q) { sug.innerHTML = ''; res = []; return; }
        const todos = await Catalogo.buscar(q);
        const aqui = todos.filter(p => psSuc.has(String(p.id)));
        const deOtras = todos.filter(p => !psSuc.has(String(p.id)) && otras.has(String(p.id)));
        res = (verOtras ? aqui.concat(deOtras) : aqui).slice(0, 24);
        const tarjeta = p => {
          const ps = psSuc.get(String(p.id));
          const info = ps ? (n0(ps.precio_unidad) > 0 ? '<small><b>' + bs(ps.precio_unidad) + '</b></small>' : '<small class="txt-amarillo">sin precio</small>')
            : '<small class="bp-otra-etq">Otra sucursal</small><small class="suave">' + esc((otras.get(String(p.id)) || []).map(o => o.suc.nombre).join(' · ')) + '</small>';
          return '<button type="button" class="bp-tarjeta' + (ps ? '' : ' otra') + '" data-f9p="' + esc(p.id) + '"><span class="bp-info"><b>' + esc(p.nombre) +
            '</b><small class="mono">' + esc(p.codigo) + '</small>' + info + '</span><em>+</em></button>';
        };
        sug.innerHTML = (res.length ? '<div class="bp-tarjetas">' + res.map(tarjeta).join('') + '</div>'
          : '<p class="nota">' + (deOtras.length ? 'No está en ' + esc(suc.nombre) + ', pero hay ' + deOtras.length + ' en otras sucursales de la empresa.'
            : 'Ningún producto de la empresa coincide. Si no está en el catálogo, use <b>No registrado</b>.') + '</p>') +
          (deOtras.length ? '<div class="bp-pie"><button type="button" class="btn btn-chico ' + (verOtras ? 'btn-borde' : 'btn-azul') + '" data-f9-otras>' +
            (verOtras ? 'Ocultar productos de otras sucursales' : 'Mostrar productos de otras sucursales (' + deOtras.length + ')') + '</button></div>' : '');
      };
      let espera = null;
      iB.oninput = () => { verOtras = false; clearTimeout(espera); espera = setTimeout(pintarRes, 60); };
      iB.onkeydown = async ev => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const r = await Catalogo.porCodigo(iB.value);
        if (r && r.producto.estado !== 'INACTIVO') {
          if (psSuc.has(String(r.producto.id)) || otras.has(String(r.producto.id))) return agregar(r.producto);
          return App.aviso('«' + r.producto.nombre + '» no está en ninguna sucursal de esta empresa. Use "No registrado".', 'info', 6);
        }
        if (res.length === 1) agregar(res[0]);
      };
      sug.addEventListener('click', ev => {
        if (ev.target.closest('[data-f9-otras]')) { verOtras = !verOtras; return pintarRes(); }
        const b = ev.target.closest('[data-f9p]');
        if (b) agregar(c.porId.get(String(b.dataset.f9p)));
      });
      $('#f9Libre', f).onclick = async () => {
        const r = await formNoRegistrado();
        if (!r) return;
        lin.push({ d: null, p: null, codigo: r.codigo, desc: r.descripcion, unidad: r.unidad, vendidas: 0, ya: 0, disp: Infinity,
          precio: r.precio, cant: r.cantidad, alStock: false, estado: 'NO', tipo: 'LIBRE', uid: ++uid });
        pintar();
      };
      const sCli = $('#f9Cli', f);
      sCli.onchange = () => { const x = clientes.find(y => mismo(y.id, sCli.value)); if (x) $('#f9CliNom', f).value = x.razon_social; };

      /** Producto de otra sucursal: solo a esta devolución (no vuelve al stock) o asignarlo a esta sucursal. */
      function preguntarOtraSucursal(p, otra) {
        return new Promise(listo => {
          App.modal({ titulo: 'No está en ' + suc.nombre, cerrable: false,
            html: '<p style="margin:0 0 10px;line-height:1.5">«<b>' + esc(p.nombre) + '</b>» (' + esc(p.codigo) + ') está en ' +
              esc((otras.get(String(p.id)) || []).map(o => o.suc.nombre).join(', ')) + ', pero <b>no en esta sucursal</b>.' +
              (otra && n0(otra.ps.precio_unidad) > 0 ? ' Se sugiere el precio de ' + esc(otra.suc.nombre) + ' (puede cambiarlo).' : ' Escriba el precio que pagó el cliente.') + '</p>' +
              '<p class="nota" style="margin:0"><b>Solo a esta devolución:</b> se devuelve el dinero, pero el producto <b>no entra al stock</b>.<br>' +
              '<b>Asignar a la sucursal:</b> queda en ' + esc(suc.nombre) + ' y, si está en buen estado, <b>vuelve al stock</b>.</p>',
            botones: [{ t: 'Cancelar', accion: () => listo(null) },
              { t: 'Solo a esta devolución', clase: 'btn-borde', accion: () => listo({}) },
              { t: 'Asignar a la sucursal y agregar', clase: 'btn-principal', accion: () => listo({ asignar: true }) }] });
        });
      }
      async function asignarASucursal(p, otra) {
        const ant = (await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && mismo(x.producto_id, p.id)))[0];
        const fila = ant ? { id: ant.id, estado: 'ACTIVO', _origen: 'MANUAL', _motivo: 'Asignado desde una devolución' }
          : { id: U.uuid(), empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: p.id, ubicacion: '', stock_minimo: '', producto_especial: 'NO', estado: 'ACTIVO' };
        const copia = otra && tienePrecio(otra.ps) && !tienePrecio(ant);
        if (copia) Catalogo.CAMPOS_PRECIO.forEach(k => { fila[k] = otra.ps[k] == null ? '' : otra.ps[k]; });
        await Datos.guardar('PRODUCTOS_SUCURSAL', fila);
        App.aviso('«' + p.nombre + '» asignado a ' + suc.nombre + (copia ? ' con los precios de ' + otra.suc.nombre + '.' : '. Cargue sus precios en Productos de la sucursal.'), 'ok', 6);
        return await Datos.obtener('PRODUCTOS_SUCURSAL', fila.id);
      }
      /** Producto que no está en el catálogo: se devuelve solo el dinero. */
      async function formNoRegistrado() {
        let unidades = (await Datos.lista('UNIDAD')).map(u => [u.codigo, u.nombre]);
        if (!unidades.length) unidades = [['UNIDAD', 'UNIDAD']];
        return new Promise(listo => {
          App.modal({ titulo: 'Producto no registrado', cerrable: false,
            html: '<p class="nota">Para un producto que <b>no está en el catálogo</b>. Se devuelve el dinero, pero <b>no entra al stock</b>.</p>' +
              '<div class="form-2">' + campo('nrDesc', 'Descripción del producto *', '', { clase: 'todo', attrs: ' maxlength="150" autocomplete="off"' }) +
              '<div class="campo"><label for="nrUnidad">Unidad</label>' + lista('nrUnidad', unidades, unidades.some(u => u[0] === 'UNIDAD') ? 'UNIDAD' : unidades[0][0]) + '</div>' +
              campoNum('nrCant', 'Cantidad que devuelve *', 1) + campoNum('nrPrecio', 'Precio que pagó por unidad (Bs) *', '') +
              campo('nrCod', 'Código (opcional)', '', { attrs: ' maxlength="30" autocomplete="off"' }) + '</div><div class="f-msg"></div>',
            botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Agregar', clase: 'btn-principal', accion: m => {
              const desc = txt($('#nrDesc', m).value);
              if (!desc) return mensaje(m, 'Escriba la descripción del producto.');
              const cant = num($('#nrCant', m).value), precio = num($('#nrPrecio', m).value);
              if (!(cant > 0)) return mensaje(m, 'Escriba la cantidad (mayor que 0).');
              if (!(precio > 0)) return mensaje(m, 'Escriba el precio que pagó (mayor que 0).');
              listo({ descripcion: desc, codigo: txt($('#nrCod', m).value).toUpperCase().replace(/\s+/g, ''), unidad: $('#nrUnidad', m).value,
                cantidad: red(cant, 3), precio: red(precio, 2) });
              return true;
            } }] });
        });
      }
    }

    const lineaDe = e => { const tr = e.target.closest('[data-k]'); return tr ? Number(tr.dataset.k) : -1; };
    f.addEventListener('change', e => {
      if (e.target.id === 'f9Met') { const r = $('#f9Ref', f); if (r) r.closest('.campo').classList.toggle('oculto', e.target.value === 'EFECTIVO'); return; }
      const k = lineaDe(e); if (k < 0) return;
      const l = lin[k];
      if (e.target.matches('[data-cant]')) l.cant = Math.max(0, num(e.target.value) || 0);
      else if (e.target.matches('[data-estado]')) l.estado = e.target.value;
      else if (e.target.matches('[data-precio]')) l.precio = Math.max(0, num(e.target.value) || 0);
      else return;
      repintarFila(k);
    });
    f.addEventListener('click', e => {
      if (e.target.closest('[data-f9-todo]')) { lin.forEach(l => { l.cant = l.disp > 0 ? l.disp : 0; }); return pintar(); }
      if (e.target.closest('[data-f9-cero]')) { lin.forEach(l => { l.cant = 0; }); return pintar(); }
      const q = e.target.closest('[data-quitar]');
      if (q) { lin.splice(lineaDe(e), 1); pintar(); }
    });

    async function guardar(m) {
      try {
        $$('[data-cant]', m).forEach(i => { lin[Number(i.closest('[data-k]').dataset.k)].cant = Math.max(0, num(i.value) || 0); });
        $$('[data-precio]', m).forEach(i => { lin[Number(i.closest('[data-k]').dataset.k)].precio = Math.max(0, num(i.value) || 0); });
        const usar = lin.filter(l => unidades(l) > 0);
        if (!usar.length) return mensaje(m, 'Escriba cuántas unidades devuelve de al menos un producto.');
        const demas = v && usar.find(l => unidades(l) > l.disp + 0.0001);
        if (demas) { pintar(); return mensaje(m, '«' + demas.desc + '»: puede devolver hasta ' + fmt(demas.disp) + ' (vendidas ' + fmt(demas.vendidas) + ', ya devueltas ' + fmt(demas.ya) + ').'); }
        if (!v && usar.some(l => !(n0(l.precio) > 0)) && !(await App.confirmar('Productos sin precio', 'Hay productos con precio 0: no se devuelve dinero por ellos. ¿Continuar?', 'Continuar'))) return false;
        const motivo = $('#f9Mot', m).value;
        if (!motivo) return mensaje(m, 'Elija el motivo de la devolución.');
        const obs = txt($('#f9Obs', m).value);
        if (motivo === 'OTRO' && !obs) return mensaje(m, 'Escriba la observación (el motivo es "Otro").');
        const r = reparto();
        const metodo = $('#f9Met', m) ? $('#f9Met', m).value : 'EFECTIVO';
        const referencia = $('#f9Ref', m) ? txt($('#f9Ref', m).value) : '';
        const cambio = !!$('#f9Cambio', m) && $('#f9Cambio', m).checked;
        if (fuera && !(await App.confirmar('Fuera de plazo', 'La nota ' + v.numero + ' se vendió hace ' + dias + ' día(s) y el plazo es de ' + plazo + ' día(s). ' +
          '¿Registrar la devolución igual? Quedará una alerta.', 'Registrar igual'))) return false;
        let caja = null;
        if (r.caja > 0) {
          caja = await F7.cajaAbierta(suc.id);
          if (!caja) {
            if (!(await App.confirmar('Abrir la caja', 'Para devolver ' + bs(r.caja) + ' hace falta la caja abierta de ' + suc.nombre + '. ¿Abrirla ahora?', 'Abrir caja'))) return false;
            caja = await F7.abrirCaja(suc);
            if (!caja) return mensaje(m, 'Sin caja abierta no se puede devolver dinero.');
          }
        }
        const buenas = usar.filter(l => l.alStock && l.estado === 'SI');
        if (!(await App.confirmar('Registrar devolución', 'Devuelve ' + usar.length + ' producto(s) por ' + bs(r.total) + '. ' +
          (buenas.length ? buenas.length + ' vuelve(n) al stock de ' + suc.nombre + '. ' : 'Nada vuelve al stock. ') +
          (r.deuda > 0 ? 'Se descuentan ' + bs(r.deuda) + ' de la deuda. ' : '') + (r.caja > 0 ? 'Se entregan ' + bs(r.caja) + ' desde la caja ' + caja.numero + '.' : '') +
          (cambio ? ' Después se abre la nota de venta nueva (cambio).' : ''), 'Registrar'))) return false;

        const ahora = U.ahoraISO(), id = U.uuid(), numero = await Datos.numero('DEV', suc.id);
        const pagoId = r.deuda > 0 ? U.uuid() : '', movCajaId = r.caja > 0 ? U.uuid() : '';
        const cliId = v ? (v.cliente_id || '') : ($('#f9Cli', m).value || '');
        const cliNom = v ? (v.cliente_nombre || 'Cliente general') : (txt($('#f9CliNom', m).value) || 'Cliente general');
        const forma = cambio ? 'CAMBIO' : r.deuda > 0 && r.caja > 0 ? 'DEUDA_Y_EFECTIVO' : r.deuda > 0 ? 'DESCUENTO_DEUDA' : 'EFECTIVO';
        const regs = [{ tabla: 'DEVOLUCIONES', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, tipo: 'CLIENTE',
          documento_origen_id: v ? v.id : '', cliente_id: cliId, proveedor_id: '', caja_id: caja ? caja.id : '', fecha: ahora, motivo: motivo, total: r.total,
          forma_reembolso: forma, estado: 'ACTIVO', venta_numero: v ? v.numero : '', cliente_nombre: cliNom, observacion: obs, monto_deuda: r.deuda, monto_caja: r.caja,
          metodo_devolucion: r.caja > 0 ? metodo : '', referencia: r.caja > 0 ? referencia : '', pago_id: pagoId, caja_mov_id: movCajaId,
          dias_venta: v ? dias : '', fuera_plazo: fuera ? 'SI' : 'NO', sin_nota: v ? 'NO' : 'SI' } }];
        if (v) regs.push({ tabla: 'VENTAS', fila: { id: v.id, devolucion: await estadoDevolucionVenta(v.id, new Map(usar.map(l => [String(l.d.id), enBase(l)]))) } });
        if (pagoId) {
          regs.push({ tabla: 'PAGOS_CLIENTES', fila: { id: pagoId, numero: await Datos.numero('PCL', suc.id), empresa_id: suc.empresa_id, sucursal_id: suc.id, caja_id: '',
            cliente_id: v.cliente_id, fecha: ahora, monto: r.deuda, metodo_pago: 'DEVOLUCION', referencia: numero, observacion: 'Descuento por la devolución ' + numero,
            estado: 'ACTIVO', comprobante_url: '' } });
          regs.push({ tabla: 'PAGOS_CLIENTES_DETALLE', fila: { id: U.uuid(), pago_id: pagoId, venta_id: v.id, monto_aplicado: r.deuda } });
        }
        if (movCajaId) regs.push({ tabla: 'CAJA_MOVIMIENTOS', fila: { id: movCajaId, caja_id: caja.id, tipo: 'EGRESO',
          concepto: 'Devolución ' + numero + (v ? ' · nota ' + v.numero : ' · sin nota') + ' · ' + cliNom, metodo_pago: metodo, monto: r.caja,
          referencia: referencia || numero, estado: 'ACTIVO' } });
        usar.forEach((l, k) => {
          const detId = U.uuid(), pzL = !!l.fz && l.fz !== 1, u = enBase(l), precioB = pzL ? red(n0(l.precio) / l.fz, 4) : n0(l.precio);
          const vuelve = l.alStock && l.estado === 'SI' && !!(l.p || (l.d && l.d.producto_id));
          const prodId = l.d ? (l.d.producto_id || '') : (l.p ? l.p.id : '');
          regs.push({ tabla: 'DEVOLUCIONES_DETALLE', fila: { id: detId, devolucion_id: id, producto_id: prodId, cantidad_unidades: u, precio_unitario: precioB,
            subtotal: subtotal(l), reingresa_stock: vuelve ? 'SI' : 'NO', observacion: vuelve ? 'Buen estado: vuelve al stock' : (l.alStock ? 'Mal estado: no vuelve al stock' : 'No entra al stock'),
            venta_detalle_id: l.d ? l.d.id : '', codigo: l.codigo, descripcion: l.desc, unidad: l.unidad, tipo_item: l.tipo,
            costo_unitario: l.d && txt(l.d.costo_unitario) !== '' ? n0(l.d.costo_unitario) : '', orden: k + 1, presentacion: pzL ? 'PIEZA' : 'UNIDAD', cantidad: pzL ? unidades(l) : u, factor: pzL ? l.fz : 1 } });
          if (vuelve) regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: prodId,
            tipo: 'DEVOLUCION_CLIENTE', cantidad: u, costo_unitario: '', precio_unitario: precioB, documento_tipo: 'DEVOLUCION', documento_id: id,
            documento_numero: numero, detalle_id: detId, anula_movimiento_id: '', observacion: 'Devolución de ' + cliNom } });
        });
        await Datos.guardarVarios(regs);
        App.aviso('Devolución ' + numero + ' registrada: ' + bs(r.total) + (buenas.length ? ' · ' + buenas.length + ' producto(s) volvieron al stock' : ''), 'ok', 7);
        if (navigator.onLine && window.Sync) Sync.programar(1);
        await App.refrescarContexto();
        if (cambio) {
          setTimeout(() => F7.editorDocumento({ tipo: 'VENTA', suc: suc, modo: 'NUEVO', pre: { clienteId: v.cliente_id || '', cliTexto: v.cliente_id ? '' : (v.cliente_nombre === 'Cliente general' ? '' : v.cliente_nombre || ''),
            nit: v.cliente_id ? '' : (v.cliente_nit || ''), obs: 'Cambio por la devolución ' + numero + ' (nota ' + v.numero + ', devuelto ' + bs(r.total) + ')' } }), 120);
          App.aviso('Ahora cargue los productos que se lleva el cliente. Se devolvieron ' + bs(r.total) + ': cobre solo la diferencia.', 'info', 10);
        } else {
          setTimeout(() => verDevolucion(id), 120);
        }
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }
  }

  // ============================================================
  //  VER DEVOLUCIÓN · ANULAR · PDF
  // ============================================================
  async function verDevolucion(id) {
    const d = await Datos.obtener('DEVOLUCIONES', id);
    if (!d) return App.aviso('Devolución no encontrada. Sincronice e intente de nuevo.', 'error');
    const lineas = (await Datos.listar('DEVOLUCIONES_DETALLE', x => mismo(x.devolucion_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const suc = await Datos.obtener('SUCURSALES', d.sucursal_id) || {};
    const nomU = await nombresUsuarios();
    const motivos = await opcionesLista('MOTIVO_DEVOLUCION', MOTIVOS_DEF);
    const metodos = await opcionesLista('METODO_PAGO', METODOS_DEF);
    const caja = d.caja_id ? await Datos.obtener('CAJAS', d.caja_id) : null;
    const valorMal = lineas.filter(x => x.reingresa_stock !== 'SI').reduce((s, x) => s + n0(x.cantidad_unidades) * n0(x.costo_unitario), 0);
    const html = '<div class="doc-cabeza"><b>' + esc(suc.nombre || '') + ' · Devolución <span class="mono">' + esc(d.numero) + '</span></b><span>' +
      esc(d.cliente_nombre || 'Cliente general') + ' · ' + esc(U.fechaCorta(d.fecha || d.creado_en)) + '</span></div>' +
      (anulado(d) ? '<div class="msg msg-error"><b>Anulada</b> el ' + esc(U.fechaCorta(d.anulado_en)) + ' por ' + esc(nomU(d.anulado_por)) + ': ' + esc(d.motivo_anulacion) + '</div>' : '') +
      (d.sin_nota === 'SI' ? '<div class="msg msg-aviso">Devolución <b>sin nota de venta</b> (precio a mano).</div>' : '') +
      (d.fuera_plazo === 'SI' ? '<div class="msg msg-aviso">Registrada <b>fuera de plazo</b>: ' + esc(d.dias_venta) + ' día(s) después de la venta.</div>' : '') +
      '<div class="rejilla" style="margin-bottom:12px"><div class="tarjeta">' +
      '<div class="dato"><span>Nota de venta</span><b class="mono">' + esc(d.venta_numero || '—') + '</b></div>' +
      (txt(d.dias_venta) !== '' ? '<div class="dato"><span>Días desde la venta</span><b>' + esc(d.dias_venta) + '</b></div>' : '') +
      '<div class="dato"><span>Motivo</span><b>' + esc(nombreDe(motivos, d.motivo)) + '</b></div>' +
      (d.observacion ? '<div class="dato"><span>Observación</span><b>' + esc(d.observacion) + '</b></div>' : '') +
      '<div class="dato"><span>Registró</span><b>' + esc(nomU(d.creado_por)) + '</b></div></div>' +
      '<div class="tarjeta"><div class="dato"><span>Total devuelto</span><b class="cifra-doc">' + bs(d.total) + '</b></div>' +
      (n0(d.monto_deuda) ? '<div class="dato"><span>Descontado de la deuda</span><b>' + bs(d.monto_deuda) + '</b></div>' : '') +
      (n0(d.monto_caja) ? '<div class="dato"><span>Devuelto desde la caja</span><b>' + bs(d.monto_caja) + '</b><small>' + esc(nombreDe(metodos, d.metodo_devolucion)) +
        (d.referencia ? ' · ' + esc(d.referencia) : '') + (caja ? ' · caja ' + esc(caja.numero) : '') + '</small></div>' : '') +
      '<div class="dato"><span>Forma</span><b>' + esc(FORMAS[d.forma_reembolso] || d.forma_reembolso || '—') + '</b></div>' +
      (valorMal > 0 ? '<div class="dato"><span>Mal estado (al costo)</span><b class="txt-rojo">' + bs(red(valorMal, 2)) + '</b></div>' : '') + '</div></div>' +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Producto</th><th class="num">Unidades</th><th>Estado</th><th class="num">Precio c/u</th><th class="num">Subtotal</th></tr></thead><tbody>' +
      lineas.map((x, k) => '<tr class="' + (x.reingresa_stock === 'SI' ? 'f9-buen' : 'f9-mal') + '"><td>' + (k + 1) + '</td><td><b>' + esc(x.descripcion) + '</b><span class="sub mono">' + esc(x.codigo || '') + '</span></td>' +
        '<td class="num">' + fmt(cantDev(x)) + ' <small class="suave">' + esc(esPz(x) ? 'pieza(s)' : String(x.unidad || '').toLowerCase()) + '</small></td>' +
        '<td>' + (x.reingresa_stock === 'SI' ? '<span class="etiqueta verde">Buen estado · volvió al stock</span>' : x.tipo_item && x.tipo_item !== 'SUCURSAL' ? '<span class="etiqueta">No entra al stock</span>' :
          '<span class="etiqueta roja">Mal estado</span>') + '</td><td class="num">' + bs(precioDev(x)) + '</td><td class="num"><b>' + bs(x.subtotal) + '</b></td></tr>').join('') +
      '</tbody></table></div>';
    const b = [{ t: 'Cerrar' }, { t: 'PDF', clase: 'btn-borde', accion: () => { pdfDevolucion(d.id); return false; } }];
    if (d.documento_origen_id) b.push({ t: 'Ver nota de venta', clase: 'btn-borde', accion: () => { F7.verDocumento('VENTA', d.documento_origen_id); return true; } });
    if (!anulado(d) && esAdmin()) b.push({ t: 'Anular devolución', clase: 'btn-peligro', accion: () => { anularDevolucion(d); return true; } });
    modalAncho({ titulo: 'Devolución ' + d.numero, html: html, botones: b });
  }

  async function anularDevolucion(d) {
    if (!esAdmin()) return App.aviso('Solo un administrador anula devoluciones.', 'error');
    const caja = d.caja_id ? await Datos.obtener('CAJAS', d.caja_id) : null;
    const cajaHoy = await F7.cajaAbierta(d.sucursal_id);
    const cerrada = !!caja && caja.estado === 'CERRADA';
    const movs = await Datos.listar('MOVIMIENTOS', x => mismo(x.documento_id, d.id));
    const yaAnulados = new Set(movs.filter(x => x.tipo === 'ANULACION').map(x => String(x.anula_movimiento_id)));
    const aStock = movs.filter(x => x.tipo === 'DEVOLUCION_CLIENTE' && !yaAnulados.has(String(x.id)));
    const texto = 'Se revierte todo:' + (aStock.length ? ' sale del stock lo que había vuelto (' + aStock.length + ' producto(s));' : '') +
      (n0(d.monto_deuda) ? ' la deuda de la nota vuelve a subir ' + bs(d.monto_deuda) + ';' : '') +
      (n0(d.monto_caja) ? (cerrada ? ' el dinero (' + bs(d.monto_caja) + ') ya salió de la caja ' + esc(caja.numero) + ', que está cerrada;' : ' el egreso de ' + bs(d.monto_caja) + ' se quita de la caja abierta (el cliente debe devolver ese dinero);') : '') +
      ' No se borra nada.';
    const extra = n0(d.monto_caja) && cerrada && cajaHoy ? '<label class="check" style="margin-bottom:10px"><input type="checkbox" id="f9Ingreso" checked><span><b>Registrar ' + bs(d.monto_caja) +
      ' como ingreso en la caja abierta (' + esc(cajaHoy.numero) + ')</b><small>Si el cliente devuelve el dinero ahora.</small></span></label>' : '';
    const r = await pedirTexto('Anular devolución ' + d.numero, texto, 'Motivo de la anulación', 'Anular', extra);
    if (!r) return;
    const ingreso = !!$('#f9Ingreso', r.modal) && $('#f9Ingreso', r.modal).checked;
    const ahora = U.ahoraISO(), quien = yo();
    const regs = [{ tabla: 'DEVOLUCIONES', fila: { id: d.id, estado: 'ANULADO', motivo_anulacion: r.texto, anulado_por: quien, anulado_en: ahora } }];
    if (d.documento_origen_id) regs.push({ tabla: 'VENTAS', fila: { id: d.documento_origen_id, devolucion: await estadoDevolucionVenta(d.documento_origen_id, null, d.id) } });
    if (d.pago_id) regs.push({ tabla: 'PAGOS_CLIENTES', fila: { id: d.pago_id, estado: 'ANULADO', motivo_anulacion: 'Devolución ' + d.numero + ' anulada: ' + r.texto, anulado_por: quien, anulado_en: ahora } });
    if (d.caja_mov_id && n0(d.monto_caja)) {
      if (caja && caja.estado === 'ABIERTA') regs.push({ tabla: 'CAJA_MOVIMIENTOS', fila: { id: d.caja_mov_id, estado: 'ANULADO', motivo_anulacion: 'Devolución ' + d.numero + ' anulada: ' + r.texto, anulado_por: quien, anulado_en: ahora } });
      else if (ingreso) regs.push({ tabla: 'CAJA_MOVIMIENTOS', fila: { id: U.uuid(), caja_id: cajaHoy.id, tipo: 'INGRESO', concepto: 'Anulación de la devolución ' + d.numero,
        metodo_pago: d.metodo_devolucion || 'EFECTIVO', monto: n0(d.monto_caja), referencia: d.numero, estado: 'ACTIVO' } });
    }
    aStock.forEach(x => regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: x.empresa_id, sucursal_id: x.sucursal_id, producto_id: x.producto_id,
      tipo: 'ANULACION', cantidad: red(-Number(x.cantidad), 6), costo_unitario: x.costo_unitario == null ? '' : x.costo_unitario, precio_unitario: '',
      documento_tipo: 'DEVOLUCION', documento_id: d.id, documento_numero: d.numero, detalle_id: x.detalle_id, anula_movimiento_id: x.id, observacion: 'Anulación: ' + r.texto } }));
    await Datos.guardarVarios(regs);
    App.aviso('Devolución ' + d.numero + ' anulada', 'ok');
    await App.refrescarContexto();
  }

  async function pdfDevolucion(id) {
    if (!window.PDFDoc || !PDFDoc.motor) return App.aviso('Falta actualizar js/fase7-pdf.js (Fase 8).', 'error', 7);
    const M = PDFDoc.motor;
    return M.conCarga('Preparando el PDF de la devolución…', async () => {
      const d = await Datos.obtener('DEVOLUCIONES', id);
      const lineas = (await Datos.listar('DEVOLUCIONES_DETALLE', x => mismo(x.devolucion_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
      const suc = await Datos.obtener('SUCURSALES', d.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', d.empresa_id || suc.empresa_id) || {};
      const nomU = await nombresUsuarios();
      const motivos = await opcionesLista('MOTIVO_DEVOLUCION', MOTIVOS_DEF);
      const metodos = await opcionesLista('METODO_PAGO', METODOS_DEF);
      const cli = d.cliente_id ? await Datos.obtener('CLIENTES', d.cliente_id) : null;
      const n = corto(d.numero);
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'DEVOLUCIÓN', numero: n });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'DEVOLUCIÓN', lineas: ['N.º ' + n, 'Fecha: ' + fechaCorta(d.fecha || d.creado_en)] });
      if (anulado(d)) M.anulado(H, 'ANULADA: ' + (d.motivo_anulacion || ''));
      M.datos(H, [['Cliente', d.cliente_nombre || 'Cliente general'], ['NIT / CI', (cli && cli.nit_ci) || '—'], ['Nota de venta', d.venta_numero ? corto(d.venta_numero) : 'Sin nota'],
        ['Motivo', nombreDe(motivos, d.motivo)], ['Registró', nomU(d.creado_por)], ['Forma', FORMAS[d.forma_reembolso] || '']]);
      M.tabla(H, [{ t: '#', w: 20, a: 'r' }, { t: 'Código', w: 64 }, { t: 'Producto', w: 0 }, { t: 'Unidades', w: 54, a: 'r' }, { t: 'Estado', w: 92 }, { t: 'P. unit.', w: 62, a: 'r' }, { t: 'Subtotal', w: 66, a: 'r' }],
        lineas.map((x, k) => [String(k + 1), [{ t: x.codigo || '', s: 7.5 }], [{ t: x.descripcion, b: true }], fmt(cantDev(x)) + (esPz(x) ? ' pza.' : ''),
          x.reingresa_stock === 'SI' ? 'Buen estado' : x.tipo_item && x.tipo_item !== 'SUCURSAL' ? 'No entra al stock' : 'Mal estado', bs(precioDev(x)), [{ t: bs(x.subtotal), b: true }]]), { cebra: true });
      H.parrafo('Total devuelto: ' + bs(d.total) + ' (' + F7.enLetras(d.total) + ')', M.MARGEN, M.ANCHO - 2 * M.MARGEN, 10, H.f.b);
      const partes = [];
      if (n0(d.monto_deuda)) partes.push('Descontado de la deuda de la nota: ' + bs(d.monto_deuda));
      if (n0(d.monto_caja)) partes.push('Entregado al cliente: ' + bs(d.monto_caja) + ' (' + nombreDe(metodos, d.metodo_devolucion) + (d.referencia ? ' · ' + d.referencia : '') + ')');
      if (partes.length) { H.y += 4; H.parrafo(partes.join(' · '), M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9); }
      if (d.observacion) { H.y += 4; H.parrafo('Observación: ' + d.observacion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9, H.f.i, H.gris); }
      M.firmas(H, ['Entregué conforme', d.cliente_nombre || 'Cliente'], ['Recibí conforme', nomU(d.creado_por)]);
      M.pies(H);
      H.pdf.setTitle('Devolucion ' + n);
      M.entregar(await H.pdf.save(), M.nombreArchivo('Devolucion ' + n + ' - ' + (d.cliente_nombre || 'Cliente general')),
        { telefono: cli && cli.telefono, mensaje: 'Devolución N.º ' + n + ' de ' + (e.nombre || '') + ' · ' + bs(d.total) });
      return true;
    });
  }

  // Botones "Ver" de las devoluciones dentro de la nota de venta (fase7-ventas.js)
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-f9-dev]');
    if (b) { ev.preventDefault(); verDevolucion(b.dataset.f9Dev); }
  });

  /** HTML con las devoluciones de una nota (para la ventana de la nota de venta). */
  async function htmlDevolucionesVenta(ventaId) {
    const devs = await devolucionesDeVenta(ventaId);
    if (!devs.length) return '';
    return '<h3 class="sub-titulo">Devoluciones</h3><div class="tabla-env"><table class="tabla compacta"><tbody>' +
      devs.map(d => '<tr' + (anulado(d) ? ' class="inactivo"' : '') + '><td class="mono">' + esc(d.numero) + '</td><td>' + fechaCorta(d.fecha || d.creado_en) + '</td>' +
        '<td>' + esc(FORMAS[d.forma_reembolso] || '') + '</td><td class="num">' + bs(d.total) + (anulado(d) ? ' <span class="etiqueta roja">Anulada</span>' : '') + '</td>' +
        '<td class="acc"><button type="button" class="btn btn-chico btn-borde" data-f9-dev="' + esc(d.id) + '">Ver</button></td></tr>').join('') + '</tbody></table></div>';
  }

  // ============================================================
  //  LISTAS DE PRODUCTOS (posible pedido a proveedor)
  // ============================================================
  const fLis = { empresaId: '', sucursalId: '', estado: '', mias: false, buscar: '', limite: 50 };
  const CERCA = 0.10;   // "cerca del mínimo": hasta 10 % por encima del stock mínimo

  /** Sucursales donde el usuario hace listas: AG todas; ADMINISTRADOR las de su empresa; ALMACEN las suyas. */
  async function sucursalesListas() {
    const a = await F6.alcance();
    return a;
  }
  /** Productos de la sucursal: sin stock (0 o menos), bajo el mínimo, cerca del mínimo y especiales. */
  async function sugeridos(sucId) {
    const c = await Catalogo.cargar();
    const st = await Catalogo.stocks(sucId);
    const filas = await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, sucId) && activo(x));
    const r = { CERO: [], BAJO: [], CERCA: [], ESPECIAL: [] };
    filas.forEach(ps => {
      const p = c.porId.get(String(ps.producto_id));
      if (!p || p.estado === 'INACTIVO') return;
      const s = st.get(String(p.id)) || 0, min = n0(ps.stock_minimo);
      const x = { p: p, ps: ps, stock: s, min: min };
      if (s <= 0) r.CERO.push(x);                       // 9.0.2: sin stock, tenga o no stock mínimo
      else if (min > 0 && s <= min) r.BAJO.push(x);
      else if (min > 0 && s <= red(min * (1 + CERCA), 3)) r.CERCA.push(x);
      if (ps.producto_especial === 'SI') r.ESPECIAL.push(x);
    });
    Object.keys(r).forEach(k => r[k].sort((a, b) => porNombre(a.p, b.p)));
    return r;
  }
  const textoPres = (pres, factor, cant) => {
    const c2 = n0(cant);
    if (pres === 'CAJA') return (c2 === 1 ? 'Caja' : 'Cajas') + (n0(factor) > 1 ? ' de ' + fmt(factor) : '');
    if (pres === 'PAQUETE') return (c2 === 1 ? 'Paquete' : 'Paquetes') + (n0(factor) > 1 ? ' de ' + fmt(factor) : '');
    return c2 === 1 ? 'Unidad' : 'Unidades';
  };
  function opcionesPresLista(p) {
    if (!p) return [['UNIDAD', 'Unidades'], ['CAJA', 'Cajas']];
    const upp = n0(p.unidades_por_paquete), upc = n0(p.unidades_por_caja);
    return [['UNIDAD', 'Unidades (' + unidadTxt(p) + ')']].concat(upc > 1 ? [['CAJA', Catalogo.textoEmpaque('Cajas', upc, p)]] : [['CAJA', 'Cajas']], upp > 1 ? [['PAQUETE', Catalogo.textoEmpaque('Paquetes', upp, p)]] : []);
  }
  const factorDe = (p, pres) => !p ? 1 : pres === 'CAJA' ? (n0(p.unidades_por_caja) || 1) : pres === 'PAQUETE' ? (n0(p.unidades_por_paquete) || 1) : 1;
  const EST_LISTA = { BORRADOR: ['amarilla', 'Borrador'], TERMINADA: ['verde', 'Terminada'] };
  const etqLista = l => { const x = EST_LISTA[l.estado] || ['', l.estado]; return '<span class="etiqueta ' + x[0] + '">' + x[1] + '</span>'; };

  App.pantalla('listas', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      if (!haceListas()) { raiz.innerHTML = vacio('lock', 'Las listas las hacen Almacén y los administradores.'); return; }
      const a = await sucursalesListas();
      if (!a.empresas.some(e => mismo(e.id, fLis.empresaId))) fLis.empresaId = (App.contexto.empresa && App.contexto.empresa.id) || (a.empresas[0] || {}).id || '';
      const sucs = a.sucursales.filter(s => mismo(s.empresa_id, fLis.empresaId)).sort(ordenSuc);
      if (!sucs.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Listas de productos</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      if (!sucs.some(s => mismo(s.id, fLis.sucursalId))) fLis.sucursalId = ((App.contexto.sucursal && sucs.find(s => mismo(s.id, App.contexto.sucursal.id))) || sucs[0]).id;
      const suc = sucs.find(s => mismo(s.id, fLis.sucursalId));
      const listas = (await Datos.listar('LISTAS_PRODUCTOS', l => mismo(l.sucursal_id, suc.id)))
        .sort((x, y) => (x.estado === 'BORRADOR' ? 0 : 1) - (y.estado === 'BORRADOR' ? 0 : 1) || String(y.actualizado_en || y.creado_en).localeCompare(String(x.actualizado_en || x.creado_en)));
      const ids = new Set(listas.map(l => String(l.id)));
      const nLin = new Map();
      (await Datos.listar('LISTAS_PRODUCTOS_DETALLE', d => ids.has(String(d.lista_id)) && d.estado !== 'INACTIVO'))
        .forEach(d => nLin.set(String(d.lista_id), (nLin.get(String(d.lista_id)) || 0) + 1));
      const nomU = await nombresUsuarios();
      const pend = await pendientesDe('LISTAS_PRODUCTOS');
      const sg = await sugeridos(suc.id);
      const tile = (k, t, n, clase) => '<button class="tarjeta tile" data-acc="nuevaGrupo" data-grupo="' + k + '"><span>' + t + '</span><b class="cifra' + (n && clase ? ' ' + clase : '') + '">' + n + '</b></button>';
      raiz.innerHTML = '<div class="titulo"><div><h1>Listas de productos</h1><p>Listas para un posible <b>pedido a proveedor</b>. No cambian el stock. ' +
        'Se guardan como <b>borrador</b> (solo quien la hizo la edita) hasta que la <b>termina</b>; después queda fija y se puede copiar. Se exportan a Excel (sin stock) y PDF.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-principal" data-acc="nueva">' + ic('mas') + 'Nueva lista</button></div></div>' +
        '<div class="tiles">' + tile('CERO', 'Sin stock en ' + esc(suc.nombre), sg.CERO.length, 'roja') + tile('BAJO', 'Bajo el mínimo', sg.BAJO.length, 'roja') + tile('CERCA', 'Cerca del mínimo (hasta 10 % arriba)', sg.CERCA.length, 'amarilla') +
        tile('ESPECIAL', 'Productos especiales', sg.ESPECIAL.length, '') + '</div>' +
        '<div class="filtros">' +
        (rol() === AG && a.empresas.length > 1 ? '<div class="campo corto"><label for="lsEmp">Empresa</label>' + lista('lsEmp', a.empresas.map(e => [e.id, e.nombre]), fLis.empresaId) + '</div>' : '') +
        (sucs.length > 1 ? '<div class="campo corto"><label for="lsSuc">Sucursal</label>' + lista('lsSuc', sucs.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')]), fLis.sucursalId) + '</div>' : '') +
        '<div class="campo corto"><label for="lsEst">Mostrar</label>' + lista('lsEst', [['', 'Todas'], ['BORRADOR', 'Borradores'], ['TERMINADA', 'Terminadas']], fLis.estado) + '</div>' +
        '<div class="campo"><label for="lsBus">Buscar</label><input class="entrada" id="lsBus" value="' + esc(fLis.buscar) + '" placeholder="Título o número" autocomplete="off"></div>' +
        '<label class="check chico f9-mias"><input type="checkbox" id="lsMias"' + (fLis.mias ? ' checked' : '') + '><span>Solo las mías</span></label></div>' +
        '<div id="lsLista"></div>';
      const pintar = () => {
        const pal = norm(fLis.buscar).split(/\s+/).filter(Boolean);
        const vista = listas.filter(l => (!fLis.estado || l.estado === fLis.estado) && (!fLis.mias || mismo(l.creado_por, yo())) &&
          (!pal.length || pal.every(w => norm([l.numero, l.nombre].join(' ')).indexOf(w) >= 0)));
        const cont = $('#lsLista', raiz);
        if (!listas.length) { cont.innerHTML = vacio('list', '<b>Todavía no hay listas en ' + esc(suc.nombre) + '.</b><br>Use <b>Nueva lista</b> o toque una de las tarjetas de arriba.'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ninguna lista coincide.'); return; }
        const mostrar = vista.slice(0, fLis.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Título</th><th>Hizo</th><th>Fecha</th><th class="num">Productos</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(l => '<tr class="clic' + (mismo(l.creado_por, yo()) && l.estado === 'BORRADOR' ? ' f9-mia' : '') + '" data-acc="ver" data-id="' + esc(l.id) + '">' +
            '<td><b class="mono">' + esc(l.numero) + '</b>' + etiquetaEnvio(pend[l.id]) + '</td><td><b>' + esc(l.nombre) + '</b>' + (l.descripcion ? '<span class="sub">' + esc(l.descripcion) + '</span>' : '') + '</td>' +
            '<td>' + esc(nomU(l.creado_por)) + (mismo(l.creado_por, yo()) ? ' <span class="etiqueta verde">Usted</span>' : '') + '</td>' +
            '<td>' + esc(U.fechaCorta(l.creado_en)) + (l.terminada_en ? '<span class="sub">Terminada ' + esc(U.fechaCorta(l.terminada_en)) + '</span>' : '') + '</td>' +
            '<td class="num">' + (nLin.get(String(l.id)) || 0) + '</td><td>' + etqLista(l) + '</td></tr>').join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>' : '');
      };
      pintar();
      const iB = $('#lsBus', raiz);
      iB.oninput = () => { fLis.buscar = iB.value; pintar(); };
      $('#lsEst', raiz).onchange = e => { fLis.estado = e.target.value; pintar(); };
      $('#lsMias', raiz).onchange = e => { fLis.mias = e.target.checked; pintar(); };
      if ($('#lsEmp', raiz)) $('#lsEmp', raiz).onchange = e => { fLis.empresaId = e.target.value; fLis.sucursalId = ''; App.refrescarContexto(); };
      if ($('#lsSuc', raiz)) $('#lsSuc', raiz).onchange = e => { fLis.sucursalId = e.target.value; App.refrescarContexto(); };
      raiz.onclick = ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'nueva': return editorLista({ sucursalId: suc.id });
          case 'nuevaGrupo': return editorLista({ sucursalId: suc.id, grupo: b.dataset.grupo });
          case 'ver': return verLista(b.dataset.id);
          case 'mas': fLis.limite += 100; return pintar();
        }
      };
    }
  });

  /** Líneas activas de una lista, ordenadas. */
  async function lineasDe(listaId) {
    return (await Datos.listar('LISTAS_PRODUCTOS_DETALLE', d => mismo(d.lista_id, listaId) && d.estado !== 'INACTIVO')).sort((a, b) => n0(a.orden) - n0(b.orden));
  }

  // ---------- Editor de lista (nueva, editar o copia) ----------
  /** op: { sucursalId, lista (editar), copiaDe (lista a copiar), grupo: 'CERO'|'BAJO'|'CERCA'|'ESPECIAL' } */
  async function editorLista(op) {
    op = op || {};
    if (!haceListas()) return;
    const base = op.lista || op.copiaDe || null;
    const editar = !!op.lista;
    if (editar && (base.estado !== 'BORRADOR' || !mismo(base.creado_por, yo()))) return App.aviso('Solo quien hizo la lista la edita, y solo mientras es borrador.', 'info', 6);
    const a = await sucursalesListas();
    const suc = a.sucursales.find(s => mismo(s.id, base ? base.sucursal_id : op.sucursalId)) || await Datos.obtener('SUCURSALES', base ? base.sucursal_id : op.sucursalId);
    if (!suc) return App.aviso('No se encontró la sucursal.', 'error');
    const c = await Catalogo.cargar();
    const st = await Catalogo.stocks(suc.id);
    const sg = await sugeridos(suc.id);
    // Productos de toda la empresa (para el buscador)
    const sucsEmp = new Set((await Datos.listar('SUCURSALES', s => mismo(s.empresa_id, suc.empresa_id) && activo(s))).map(s => String(s.id)));
    const idsEmpresa = new Set((await Datos.listar('PRODUCTOS_SUCURSAL', x => sucsEmp.has(String(x.sucursal_id)) && activo(x))).map(x => String(x.producto_id)));
    const minimo = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && activo(x))).map(x => [String(x.producto_id), n0(x.stock_minimo)]));
    let lin = [], uid = 0;
    const nuevaLinea = (p, d) => ({ uid: ++uid, idDet: d && editar ? d.id : '', p: p, producto_id: p ? p.id : '', codigo: p ? p.codigo : (d ? d.codigo || '' : ''),
      nombre: p ? p.nombre : (d ? d.nombre || '' : ''), cantidad: d ? (txt(d.cantidad) === '' ? '' : n0(d.cantidad)) : '',
      presentacion: d ? (d.presentacion || 'UNIDAD') : (p && n0(p.unidades_por_caja) > 1 ? 'CAJA' : 'UNIDAD') });
    if (base) (await lineasDe(base.id)).forEach(d => lin.push(nuevaLinea(d.producto_id ? c.porId.get(String(d.producto_id)) || null : null, d)));
    const quitados = [];   // ids de líneas que se quitaron (editar)
    let grupo = op.grupo || (sg.CERO.length ? 'CERO' : sg.BAJO.length ? 'BAJO' : sg.CERCA.length ? 'CERCA' : 'ESPECIAL');

    const html = '<div class="doc-cabeza"><b>' + esc(suc.nombre) + '</b><span>' + (editar ? 'Editar ' + esc(base.numero) : op.copiaDe ? 'Copia de ' + esc(op.copiaDe.numero) : 'Lista nueva') +
      ' · para un posible pedido a proveedor (no cambia el stock)</span></div>' +
      '<div class="form-2">' + campo('f9lNom', 'Título de la lista', editar ? base.nombre : op.copiaDe ? 'Copia de ' + op.copiaDe.nombre : '', { req: true, attrs: ' maxlength="120"', ph: 'Ej. Pedido a Truper - diciembre' }) +
      campo('f9lDesc', 'Nota (opcional)', base ? base.descripcion : '', { attrs: ' maxlength="200"', ph: 'Ej. Llamar el lunes' }) + '</div>' +
      '<div class="f9-sugeridos"><div class="f9-pestanas" id="f9lTabs"></div><div id="f9lSug"></div></div>' +
      '<div id="f9lBus"></div>' +
      '<div class="acciones-fila f9-acc"><button type="button" class="btn btn-borde btn-chico" data-f9-libre>' + ic('mas') + 'Producto no registrado</button></div>' +
      '<div id="f9lLineas"></div><div class="f-msg"></div>';
    const f = modalAncho({ titulo: editar ? 'Editar lista · ' + base.numero : 'Nueva lista de productos', html: html, cerrable: false, botones: [
      { t: 'Cancelar', accion: async () => !lin.length || editar || await App.confirmar('Salir sin guardar', 'Se perderán los productos agregados.', 'Salir', 'btn-peligro') },
      { t: 'Guardar borrador', clase: 'btn-borde', accion: m => guardar(m, false) },
      { t: 'Terminar lista', clase: 'btn-principal', accion: m => guardar(m, true) }] });
    $('.modal', f).classList.add('extra-ancho');

    const enLista = id => lin.some(l => mismo(l.producto_id, id));
    const pintarSug = () => {
      const NOM = { CERO: 'Sin stock', BAJO: 'Bajo el mínimo', CERCA: 'Cerca del mínimo', ESPECIAL: 'Especiales' };
      $('#f9lTabs', f).innerHTML = ['CERO', 'BAJO', 'CERCA', 'ESPECIAL'].map(k => '<button type="button" class="f9-pest' + (grupo === k ? ' activa' : '') + '" data-f9-grupo="' + k + '">' +
        NOM[k] + ' <b>' + sg[k].length + '</b></button>').join('');
      const l = sg[grupo];
      $('#f9lSug', f).innerHTML = !l.length ? '<p class="nota" style="padding:8px">No hay productos en este grupo.</p>' :
        '<div class="tabla-env f9-sug-tabla"><table class="tabla compacta"><thead><tr><th><input type="checkbox" data-f9-todos title="Marcar todos"></th><th>Producto</th><th class="num">Stock</th><th class="num">Mínimo</th><th></th></tr></thead><tbody>' +
        l.map(x => '<tr' + (enLista(x.p.id) ? ' class="f9-ya"' : '') + '><td>' + (enLista(x.p.id) ? '✓' : '<input type="checkbox" data-f9-marca="' + esc(x.p.id) + '">') + '</td>' +
          '<td><b>' + esc(x.p.nombre) + '</b><span class="sub mono">' + esc(x.p.codigo) + '</span></td>' +
          '<td class="num"><b class="' + (x.stock <= 0 ? 'txt-rojo' : x.min > 0 && x.stock <= x.min ? 'txt-amarillo' : '') + '">' + fmt(x.stock) + '</b></td><td class="num">' + (x.min ? fmt(x.min) : '—') + '</td>' +
          '<td class="acc">' + (enLista(x.p.id) ? '<span class="suave">En la lista</span>' : '<button type="button" class="btn btn-chico btn-borde" data-f9-add="' + esc(x.p.id) + '">+ Agregar</button>') + '</td></tr>').join('') +
        '</tbody></table></div><div class="acciones-fila f9-acc"><button type="button" class="btn btn-chico btn-azul" data-f9-addmarc>Agregar marcados</button></div>';
    };
    const pintarLineas = () => {
      $('#f9lLineas', f).innerHTML = !lin.length ? '<div class="dv-vacio">' + ic('lista') + '<span>Agregue productos: de los grupos de arriba, con el buscador o como "no registrado".</span></div>' :
        '<div class="tabla-env"><table class="tabla compacta f9-tabla"><thead><tr><th>#</th><th>Código</th><th>Nombre</th><th>Cantidad</th><th>En</th><th class="num">Stock aquí</th><th></th></tr></thead><tbody>' +
        lin.map((l, k) => '<tr data-k="' + k + '"><td>' + (k + 1) + '</td>' +
          '<td>' + (l.p ? '<span class="mono">' + esc(l.codigo) + '</span>' : '<input class="entrada f9-in-cod" data-cod maxlength="30" value="' + esc(l.codigo) + '" placeholder="Código">') + '</td>' +
          '<td>' + (l.p ? '<b>' + esc(l.nombre) + '</b>' : '<input class="entrada" data-nom maxlength="120" value="' + esc(l.nombre) + '" placeholder="Nombre del producto"><span class="sub">No registrado</span>') + '</td>' +
          '<td><input class="entrada num-in" inputmode="decimal" data-cant value="' + esc(l.cantidad === '' ? '' : fmt(l.cantidad)) + '" placeholder="0"></td>' +
          '<td>' + lista('f9lP' + l.uid, opcionesPresLista(l.p), l.presentacion, ' data-pres') + '</td>' +
          '<td class="num">' + (l.p ? fmt(st.get(String(l.p.id)) || 0) + (minimo.get(String(l.p.id)) ? '<span class="sub">mín. ' + fmt(minimo.get(String(l.p.id))) + '</span>' : '') : '—') + '</td>' +
          '<td class="acc"><button type="button" class="btn btn-icono" data-quitar title="Quitar">' + icoX('quitar') + '</button></td></tr>').join('') +
        '</tbody></table></div><p class="nota" style="margin:4px 0 0">' + lin.length + ' producto(s). El Excel lleva solo código, nombre, cantidad y presentación (sin stock).</p>';
    };
    const agregar = p => {
      if (!p) return;
      if (enLista(p.id)) { App.aviso('«' + p.nombre + '» ya está en la lista.', 'info', 3); return; }
      lin.push(nuevaLinea(p, null));
      pintarLineas(); pintarSug();
    };
    // Buscador: productos de cualquier sucursal de la empresa
    (function () {
      const cont = $('#f9lBus', f);
      cont.innerHTML = '<div class="campo"><label for="f9lBusI">Buscar y agregar <small class="suave">(productos de la empresa · código, código de barras o nombre)</small></label>' +
        '<input class="entrada" id="f9lBusI" autocomplete="off" enterkeyhint="search" placeholder="Ej. disco de corte, bosch"><div class="bp-resultados"></div></div>';
      const iB = $('#f9lBusI', f), sug = $('.bp-resultados', cont);
      let res = [];
      iB.oninput = async () => {
        const q = txt(iB.value);
        if (!q) { sug.innerHTML = ''; res = []; return; }
        res = (await Catalogo.buscar(q, { ids: idsEmpresa })).slice(0, 24);
        sug.innerHTML = res.length ? '<div class="bp-tarjetas">' + res.map(p => '<button type="button" class="bp-tarjeta' + (enLista(p.id) ? ' agregado' : '') + '" data-f9l="' + esc(p.id) + '"><span class="bp-info"><b>' + esc(p.nombre) +
          '</b><small class="mono">' + esc(p.codigo) + '</small><small>' + (minimo.has(String(p.id)) ? 'Aquí: ' + fmt(st.get(String(p.id)) || 0) : 'No asignado en ' + esc(suc.nombre)) + '</small></span><em>' + (enLista(p.id) ? '✓' : '+') + '</em></button>').join('') + '</div>'
          : '<p class="nota">Ningún producto de la empresa coincide. Use "Producto no registrado".</p>';
      };
      iB.onkeydown = async ev => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const r = await Catalogo.porCodigo(iB.value);
        if (r && idsEmpresa.has(String(r.producto.id))) { agregar(r.producto); iB.value = ''; sug.innerHTML = ''; return; }
        if (res.length === 1) { agregar(res[0]); iB.value = ''; sug.innerHTML = ''; }
      };
      sug.addEventListener('click', ev => { const b = ev.target.closest('[data-f9l]'); if (b) { agregar(c.porId.get(String(b.dataset.f9l))); b.classList.add('agregado'); } });
    })();
    pintarSug();
    pintarLineas();

    f.addEventListener('click', ev => {
      const g = ev.target.closest('[data-f9-grupo]');
      if (g) { grupo = g.dataset.f9Grupo; return pintarSug(); }
      const ad = ev.target.closest('[data-f9-add]');
      if (ad) return agregar(c.porId.get(String(ad.dataset.f9Add)));
      if (ev.target.closest('[data-f9-addmarc]')) {
        const marc = $$('[data-f9-marca]:checked', f).map(i => c.porId.get(String(i.dataset.f9Marca))).filter(Boolean);
        if (!marc.length) return App.aviso('Marque los productos que quiere agregar.', 'info');
        marc.forEach(p => { if (!enLista(p.id)) lin.push(nuevaLinea(p, null)); });
        App.aviso(marc.length + ' producto(s) agregados', 'ok', 2);
        pintarLineas(); return pintarSug();
      }
      if (ev.target.closest('[data-f9-libre]')) { lin.push(nuevaLinea(null, null)); pintarLineas(); const i = $$('[data-cod]', f).pop(); if (i) i.focus(); return; }
      const q = ev.target.closest('[data-quitar]');
      if (q) {
        const k = Number(q.closest('[data-k]').dataset.k);
        if (lin[k].idDet) quitados.push(lin[k].idDet);
        lin.splice(k, 1); pintarLineas(); pintarSug();
      }
    });
    f.addEventListener('change', ev => {
      if (ev.target.matches('[data-f9-todos]')) { $$('[data-f9-marca]', f).forEach(i => { i.checked = ev.target.checked; }); return; }
      const tr = ev.target.closest('[data-k]');
      if (!tr) return;
      const l = lin[Number(tr.dataset.k)];
      if (ev.target.matches('[data-cant]')) l.cantidad = txt(ev.target.value) === '' ? '' : Math.max(0, num(ev.target.value) || 0);
      if (ev.target.matches('[data-pres]')) l.presentacion = ev.target.value;
    });
    f.addEventListener('input', ev => {
      const tr = ev.target.closest('[data-k]');
      if (!tr) return;
      const l = lin[Number(tr.dataset.k)];
      if (ev.target.matches('[data-cod]')) l.codigo = txt(ev.target.value);
      if (ev.target.matches('[data-nom]')) l.nombre = txt(ev.target.value);
    });

    async function guardar(m, terminar) {
      try {
        $$('[data-cant]', m).forEach(i => { const l = lin[Number(i.closest('[data-k]').dataset.k)]; l.cantidad = txt(i.value) === '' ? '' : Math.max(0, num(i.value) || 0); });
        const nombre = txt($('#f9lNom', m).value);
        if (!nombre) return mensaje(m, 'Escriba el título (nombre) de la lista: no se puede guardar sin título.');
        const sinNom = lin.find(l => !l.p && !txt(l.nombre));
        if (sinNom) return mensaje(m, 'Escriba el nombre del producto no registrado (o quítelo).');
        if (terminar) {
          if (!lin.length) return mensaje(m, 'Agregue al menos un producto para terminar la lista.');
          const sinCant = lin.find(l => !(n0(l.cantidad) > 0));
          if (sinCant) return mensaje(m, 'Escriba la cantidad de «' + (sinCant.nombre || sinCant.codigo) + '» (para terminar, todos necesitan cantidad).');
          if (!(await App.confirmar('Terminar la lista', 'Al terminarla, la lista «' + nombre + '» queda fija: ya no se podrá editar (sí copiar). ¿Terminar?', 'Terminar'))) return false;
        }
        const id = editar ? base.id : U.uuid();
        const regs = [{ tabla: 'LISTAS_PRODUCTOS', fila: editar ? { id: id, nombre: nombre, descripcion: txt($('#f9lDesc', m).value), estado: terminar ? 'TERMINADA' : 'BORRADOR' }
          : { id: id, numero: await Datos.numero('LST', suc.id), empresa_id: suc.empresa_id, sucursal_id: suc.id, nombre: nombre, descripcion: txt($('#f9lDesc', m).value),
            cliente_id: '', estado: terminar ? 'TERMINADA' : 'BORRADOR', copia_de_id: op.copiaDe ? op.copiaDe.id : '' } }];
        lin.forEach((l, k) => {
          const fila = { lista_id: id, producto_id: l.p ? l.p.id : '', presentacion: l.presentacion, cantidad: l.cantidad === '' ? '' : n0(l.cantidad),
            observacion: '', codigo: l.p ? l.p.codigo : txt(l.codigo), nombre: l.p ? l.p.nombre : txt(l.nombre), factor: factorDe(l.p, l.presentacion), orden: k + 1, estado: 'ACTIVO' };
          regs.push({ tabla: 'LISTAS_PRODUCTOS_DETALLE', fila: Object.assign({ id: l.idDet || U.uuid() }, fila) });
        });
        quitados.forEach(qid => regs.push({ tabla: 'LISTAS_PRODUCTOS_DETALLE', fila: { id: qid, estado: 'INACTIVO' } }));
        await Datos.guardarVarios(regs);
        App.aviso(terminar ? 'Lista «' + nombre + '» terminada' : 'Borrador guardado: «' + nombre + '»', 'ok', 5);
        await App.refrescarContexto();
        setTimeout(() => verLista(id), 100);
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }
  }

  // ---------- Ver lista ----------
  async function verLista(id) {
    const l = await Datos.obtener('LISTAS_PRODUCTOS', id);
    if (!l) return App.aviso('Lista no encontrada. Sincronice e intente de nuevo.', 'error');
    const det = await lineasDe(id);
    const suc = await Datos.obtener('SUCURSALES', l.sucursal_id) || {};
    const nomU = await nombresUsuarios();
    const copia = l.copia_de_id ? await Datos.obtener('LISTAS_PRODUCTOS', l.copia_de_id) : null;
    const mia = mismo(l.creado_por, yo());
    const html = '<div class="doc-cabeza"><b>' + esc(l.nombre) + '</b><span>' + esc(suc.nombre || '') + ' · <span class="mono">' + esc(l.numero) + '</span> ' + etqLista(l) + '</span></div>' +
      '<div class="dato-grid f9-datos"><div><span>Hizo</span><b>' + esc(nomU(l.creado_por)) + '</b><small>' + esc(U.fechaCorta(l.creado_en)) + '</small></div>' +
      (l.estado === 'TERMINADA' ? '<div><span>Terminó</span><b>' + esc(nomU(l.terminada_por) || nomU(l.creado_por)) + '</b><small>' + esc(U.fechaCorta(l.terminada_en)) + '</small></div>'
        : '<div><span>Última modificación</span><b>' + esc(U.fechaCorta(l.actualizado_en || l.creado_en)) + '</b></div>') +
      (copia ? '<div><span>Copia de</span><b class="mono">' + esc(copia.numero) + '</b></div>' : '') + '</div>' +
      (l.descripcion ? '<div class="msg msg-info">' + esc(l.descripcion) + '</div>' : '') +
      (l.estado === 'BORRADOR' && !mia ? '<p class="nota">Es un borrador de <b>' + esc(nomU(l.creado_por)) + '</b>: solo esa persona lo edita o lo termina. Usted puede verla, exportarla o copiarla.</p>' : '') +
      (det.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Código</th><th>Nombre</th><th class="num">Cantidad</th><th>Presentación</th></tr></thead><tbody>' +
        det.map((d, k) => '<tr><td>' + (k + 1) + '</td><td class="mono">' + esc(d.codigo || '') + '</td><td><b>' + esc(d.nombre || '') + '</b>' + (d.producto_id ? '' : '<span class="sub">No registrado</span>') + '</td>' +
          '<td class="num"><b>' + (txt(d.cantidad) === '' ? '—' : fmt(d.cantidad)) + '</b></td><td>' + esc(textoPres(d.presentacion, d.factor, d.cantidad)) + '</td></tr>').join('') + '</tbody></table></div>'
        : vacio('list', 'La lista no tiene productos.'));
    const b = [{ t: 'Cerrar' }, { t: 'Excel', clase: 'btn-borde', accion: () => { excelLista(l, det, suc); return false; } },
      { t: 'PDF', clase: 'btn-borde', accion: () => { pdfLista(l.id); return false; } },
      { t: 'Copiar', clase: 'btn-borde', accion: () => { editorLista({ copiaDe: l }); return true; } }];
    if (l.estado === 'BORRADOR' && mia) {
      b.push({ t: 'Editar', clase: 'btn-azul', accion: () => { editorLista({ lista: l }); return true; } });
      b.push({ t: 'Terminar lista', clase: 'btn-principal', accion: async () => { await terminarLista(l, det); return true; } });
    }
    modalAncho({ titulo: 'Lista ' + l.numero, html: html, botones: b });
  }

  async function terminarLista(l, det) {
    if (!det.length) return App.aviso('La lista no tiene productos. Edítela y agregue productos.', 'info', 6);
    const sinCant = det.find(d => !(n0(d.cantidad) > 0));
    if (sinCant) { App.aviso('«' + (sinCant.nombre || sinCant.codigo) + '» no tiene cantidad. Edite la lista y escriba las cantidades.', 'info', 7); return; }
    if (!(await App.confirmar('Terminar la lista', 'La lista «' + l.nombre + '» queda fija: ya no se podrá editar (sí copiar). ¿Terminar?', 'Terminar'))) return;
    await Datos.guardar('LISTAS_PRODUCTOS', { id: l.id, estado: 'TERMINADA' });
    App.aviso('Lista terminada', 'ok');
    await App.refrescarContexto();
  }

  // ---------- Excel (sin stock): Código, Nombre, Cantidad, Presentación ----------
  async function excelLista(l, det, suc) {
    const e = await Datos.obtener('EMPRESAS', l.empresa_id || suc.empresa_id) || {};
    Excel.descargar('Lista_' + Excel.nombreArchivo(l.nombre) + '_' + hoy() + '.xlsx', [{
      nombre: 'Lista', titulo: l.nombre, subtitulo: [e.nombre, suc.nombre, fechaCorta(hoy()), det.length + ' producto(s)'].filter(Boolean).join(' · '),
      columnas: [{ t: 'Código', w: 16 }, { t: 'Nombre', w: 50 }, { t: 'Cantidad', w: 11, tipo: 'num' }, { t: 'Presentación', w: 18 }],
      filas: det.map(d => [txt(d.codigo), txt(d.nombre), txt(d.cantidad) === '' ? '' : n0(d.cantidad), textoPres(d.presentacion, d.factor, d.cantidad)])
    }]);
    App.aviso('Excel descargado', 'ok');
  }

  // ---------- PDF (con logo y colores; sin stock ni precios) ----------
  async function pdfLista(id) {
    if (!window.PDFDoc || !PDFDoc.motor) return App.aviso('Falta actualizar js/fase7-pdf.js (Fase 8).', 'error', 7);
    const M = PDFDoc.motor;
    return M.conCarga('Preparando el PDF de la lista…', async () => {
      const l = await Datos.obtener('LISTAS_PRODUCTOS', id);
      const det = await lineasDe(id);
      const suc = await Datos.obtener('SUCURSALES', l.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', l.empresa_id || suc.empresa_id) || {};
      const nomU = await nombresUsuarios();
      const n = corto(l.numero);
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'LISTA DE PRODUCTOS', numero: n });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'LISTA DE PRODUCTOS', lineas: ['N.º ' + n, 'Fecha: ' + fechaCorta(l.creado_en), det.length + ' producto(s)'] });
      H.parrafo(l.nombre, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 15, H.f.b, H.c1);
      H.y += 4;
      M.datos(H, [['Sucursal', suc.nombre || ''], ['Hizo', nomU(l.creado_por)], ['Estado', (EST_LISTA[l.estado] || ['', l.estado])[1]], ['Productos', String(det.length)]]);
      if (l.descripcion) { H.parrafo(l.descripcion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9.5, H.f.i, H.gris); H.y += 6; }
      M.tabla(H, [{ t: '#', w: 22, a: 'r' }, { t: 'Código', w: 80 }, { t: 'Nombre', w: 0 }, { t: 'Cantidad', w: 60, a: 'r' }, { t: 'Presentación', w: 100 }],
        det.map((d, k) => [String(k + 1), [{ t: d.codigo || '', s: 8 }], [{ t: d.nombre || '', b: true }].concat(d.producto_id ? [] : [{ t: 'No registrado', s: 7, i: true, c: H.gris }]),
          [{ t: txt(d.cantidad) === '' ? '—' : fmt(d.cantidad), b: true }], textoPres(d.presentacion, d.factor, d.cantidad)]), { cebra: true });
      M.pies(H);
      H.pdf.setTitle(M.limpio(l.nombre));
      M.entregar(await H.pdf.save(), M.nombreArchivo('Lista ' + n + ' - ' + l.nombre), { mensaje: l.nombre + ' · ' + (e.nombre || '') });
      return true;
    });
  }

  window.F9 = {
    formDevolucion: formDevolucion, verDevolucion: verDevolucion, anularDevolucion: anularDevolucion, pdfDevolucion: pdfDevolucion,
    devolucionesDeVenta: devolucionesDeVenta, htmlDevolucionesVenta: htmlDevolucionesVenta, plazoDe: plazoDe, cambiarPlazo: cambiarPlazo,
    editorLista: editorLista, verLista: verLista, excelLista: excelLista, pdfLista: pdfLista, sugeridos: sugeridos
  };
})();
