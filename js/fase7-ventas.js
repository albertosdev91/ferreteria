/**
 * ============================================================
 *  FASE 7: CLIENTES, COTIZACIONES, VENTAS, CAJA, PAGOS Y DEUDAS
 * ============================================================
 *  Pantallas:
 *   #/clientes      Clientes de la empresa (límite de crédito, plazo, deuda).
 *   #/cotizaciones  Cotizaciones (válidas N días; editar = se anula y se crea otra;
 *                   se convierten en nota de venta).
 *   #/ventas        Notas de venta (contado o crédito, pago mixto). Solo un
 *                   ADMINISTRADOR o el ADMIN_GENERAL las anula.
 *   #/caja          Caja diaria: UNA por sucursal (apertura, ingresos/egresos,
 *                   cierre con cuadre del efectivo y resumen por vendedor).
 *   #/pagos         Pagos y deudas de clientes (abonos a ventas a crédito).
 *
 *  Editor de cotización / nota de venta (misma pantalla para los dos):
 *   - Buscador por código, código de barras o nombre (marca después de una coma).
 *   - Por cada producto: cantidad + presentación (unidad / paquete / caja), precio
 *     (unidad / mayor / caja / otro) editable. Precio menor al de caja → en rojo.
 *   - "Precio extra" por ítem (casilla) con descripción → se suma al subtotal del ítem.
 *   - Productos que no están en la sucursal ("conseguido para esta venta") o que no
 *     están en el catálogo ("no registrado"): no descuentan stock. AG/ADM pueden
 *     agregarlos al catálogo y asignarlos.
 *   - Comentario (sale en el PDF) y observación (solo interna).
 *   - Descuento general con límite por rol (ROLES.descuento_max_pct).
 *  PDF tamaño carta con logo, colores y slogan de la empresa (con o sin imágenes).
 *
 *  Fase 7.2:
 *   - Rol CAJERO: abre y cierra la caja de su sucursal (la cierra quien la abrió o un
 *     administrador), cobra las notas de venta y registra pagos de deudas.
 *   - El VENDEDOR no cobra: su nota de venta se guarda "POR COBRAR" (sin pagos ni stock)
 *     y aparece en Caja / Ventas para que el cajero la cobre. No abre la caja y en
 *     Logística solo hace Pedidos. En Pagos y deudas solo mira.
 *   - Un producto de otra sucursal trae los precios de esa sucursal y se ve resaltado.
 *   - Stock más visible (etiqueta de color) en el buscador y en cada producto.
 *
 *  Fase 9: etiqueta "Devuelta" / "Devuelta en parte", botón "Devolver productos" (administradores) y la lista de
 *  devoluciones en la nota (js/fase9-devoluciones.js). Una nota con devoluciones vigentes no se anula.
 *
 *  Nada se borra: ventas, cotizaciones y pagos se ANULAN con motivo.
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, VEN = R.VEN;
  // ---------- Fase 7.2: rol CAJERO y menú por rol ----------
  const CAJ = 'CAJERO';
  if (!R.CAJ) R.CAJ = CAJ;
  if (!App.NOMBRE_ROL[CAJ]) App.NOMBRE_ROL[CAJ] = 'Cajero';
  (function ajustarMenu() {
    const item = id => App.itemMenu(id);
    ['inicio', 'buscar', 'sincronizacion', 'cuenta', 'clientes', 'cotizaciones', 'ventas', 'caja', 'pagos'].forEach(id => {
      const it = item(id);
      if (it && it.roles.indexOf(CAJ) < 0) it.roles.push(CAJ);
    });
    // El vendedor no abre caja; en Logística solo hace pedidos
    ['caja', 'traspasos', 'devoluciones', 'listas'].forEach(id => {
      const it = item(id);
      if (it) it.roles = it.roles.filter(r => r !== VEN);
    });
  })();
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const X = F6.util;
  const txt = X.txt, num = X.num, n0 = X.n0, red = X.red, fmt = X.fmt, norm = X.norm, mismo = X.mismo,
    hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta, campo = X.campo, campoNum = X.campoNum,
    campoLista = X.campoLista, lista = X.lista, mensaje = X.mensaje, modalAncho = X.modalAncho, contenedor = X.contenedor,
    vacio = X.vacio, leerNumero = X.leerNumero, icoX = X.icoX;

  // ============================================================
  //  UTILIDADES
  // ============================================================
  const rol = () => Sesion.actual.rol;
  const esAG = () => rol() === AG;
  const esAdmin = () => rol() === AG || rol() === ADM;
  const esCajero = () => rol() === CAJ;
  /** Cobrar ventas, registrar pagos y manejar la caja: cajero o administrador (Fase 7.2). */
  const puedeCobrar = () => esAdmin() || esCajero();
  // ---------- Fase 7.7: vendedor que cobra, descuento propio y ventas por aprobar ----------
  let yoUsuario = null;
  async function cargarYo() {
    try { yoUsuario = Sesion.actual ? await Datos.obtener('USUARIOS', Sesion.actual.usuario_id) : null; } catch (e) { /* sin datos todavía */ }
    return yoUsuario;
  }
  /** VENDEDOR marcado "Puede cobrar" en Usuarios: cobra sus ventas (no cierra la caja ni cobra deudas). */
  const vendedorCobra = () => rol() === VEN && !!yoUsuario && yoUsuario.puede_cobrar === 'SI';
  /** Cobrar notas de venta: cajero, administradores o vendedor que cobra. */
  const cobraVentas = () => puedeCobrar() || vendedorCobra();
  /** Descuento máximo: el propio del usuario (Usuarios) o, si está vacío, el de su rol. */
  function maxDescuento() {
    if (esAG()) return 100;
    const v = yoUsuario ? yoUsuario.descuento_max_pct : '';
    const propio = v === '' || v == null ? NaN : Number(v);
    return isFinite(propio) ? propio : (Number(Sesion.actual.descuento_max_pct) || 0);
  }
  const POR_APROBAR = 'POR_APROBAR';
  const porAprobar = x => !!x && x.estado !== 'ANULADO' && x.aprobacion === POR_APROBAR;
  /** Aprueban: administradores; el cajero solo si no hay descuento a revisar. */
  const puedeAprobar = v => esAdmin() || (esCajero() && v.descuento_revisar !== 'SI' && v.credito_autorizado_por !== 'SIN_AUTORIZAR');
  const POR_COBRAR = 'POR_COBRAR';
  const porCobrar = x => !!x && x.estado === POR_COBRAR;
  const anulado = x => !!x && x.estado === 'ANULADO';
  const bs = v => U.bs(v);
  const fmtNum = v => (v === '' || v == null ? '' : String(v));
  const porNombre = (a, b) => txt(a.razon_social || a.nombre).localeCompare(txt(b.razon_social || b.nombre), 'es');
  const ordenSuc = (a, b) => (b.es_central === 'SI') - (a.es_central === 'SI') || porNombre(a, b);
  // ---------- Fase 7.4: cuenta semanal (semana de lunes a domingo; las ventas vencen el sábado) ----------
  const esSemanal = c => !!c && c.cuenta_semanal === 'SI';
  const soloContado = c => !!c && c.solo_contado === 'SI';   // Fase 12.5.11
  const lunesDe = iso => { const f = String(iso || hoy()).slice(0, 10); const d = new Date(f + 'T12:00:00'); return sumarDias(f, -((d.getDay() + 6) % 7)); };
  const sabadoDe = iso => sumarDias(lunesDe(iso), 5);
  const dm = iso => String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7);
  const textoSemana = lunes => dm(lunes) + ' – ' + dm(sumarDias(lunes, 6)) + '/' + String(sumarDias(lunes, 6)).slice(0, 4);
  const diasHasta = d => Math.round((Date.parse(String(d).slice(0, 10) + 'T12:00:00') - Date.parse(hoy() + 'T12:00:00')) / 86400000);
  const horaCorta = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }); };
  const NOMBRE_PRES = { UNIDAD: 'Unidad', PAQUETE: 'Paquete', CAJA: 'Caja', PIEZA: 'Pieza' };
  const NOMBRE_TIPO_PRECIO = { UNIDAD: 'P. unidad', MAYOR: 'P. mayor', CAJA: 'P. caja', MANUAL: 'Otro precio', PIEZA: 'P. pieza' };
  /** Fase 12.5.2: en la lista salen TODOS los otros precios; los que no tienen monto en este producto, apagados. */
  const listaPrecios = (l, tipos) => {
    const sin = l.p ? Catalogo.otrosPrecios('PRECIO_VENTA').filter(t => tipos.indexOf(t.codigo) < 0) : [];
    if (!tipos.length && !sin.length) return '';
    return lista('', tipos.map(t => [t, nombreTipoP(t)]).concat([['MANUAL', NOMBRE_TIPO_PRECIO.MANUAL]]), l.tipoPrecio || 'MANUAL', ' data-c="tipoPrecio" aria-label="Qué precio usar"')
      .replace('</select>', sin.map(t => '<option disabled>' + esc(t.nombre) + ' (sin precio)</option>').join('') + '</select>');
  };
  const nombreTipoP = t => NOMBRE_TIPO_PRECIO[t] || (window.Catalogo ? Catalogo.nombrePrecio(t) : t);   // Fase 12.5.1
  const METODOS_DEF = [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta']];
  const CAMPO_CAJA = { EFECTIVO: 'total_efectivo', QR: 'total_qr', TRANSFERENCIA: 'total_transferencia', TARJETA: 'total_tarjeta' };
  const PREF_IMG = 'ferreteria_pdf_imagenes';

  const ICO7 = {
    editar: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z',
    pdf: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M8 15h2a1.5 1.5 0 000-3H8v6M14 12v6M14 12h3M14 15h2',
    mas: 'M12 5v14M5 12h14',
    libre: 'M12 5v14M5 12h14M4 4h4M16 20h4'
  };
  const ic = n => ICO7[n] ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO7[n] + '"/></svg>' : icoX(n);

  const prefImagenes = () => { try { return localStorage.getItem(PREF_IMG) === '1'; } catch (e) { return false; } };
  const guardarPrefImagenes = v => { try { localStorage.setItem(PREF_IMG, v ? '1' : '0'); } catch (e) { /* sin almacenamiento */ } };

  async function metodosPago() {
    const l = (await Datos.lista('METODO_PAGO')).map(m => [m.codigo, m.nombre]);
    return l.length ? l : METODOS_DEF;
  }
  const nombreMetodo = (lista2, cod) => cod === 'DEVOLUCION' ? 'Descuento por devolución' : ((lista2 || METODOS_DEF).find(m => m[0] === cod) || [cod, txt(cod)])[1];   // Fase 9

  async function pendientesDe(tabla) {
    const m = {};
    (await Sesion.local.salida()).filter(x => x.tabla === tabla).forEach(x => { m[x.clave] = x.estado; });
    return m;
  }
  function etiquetaEnvio(estado) {
    if (!estado) return '';
    return estado === 'PENDIENTE'
      ? ' <span class="etiqueta amarilla" title="Se enviará al servidor al sincronizar">Por enviar</span>'
      : ' <a class="etiqueta roja" href="#/sincronizacion" title="El servidor no lo aceptó. Vea Sincronización">No aceptado</a>';
  }
  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u.nombre]));
    return id => m.get(String(id)) || '';
  }
  /** Ventana para escribir un motivo. Devuelve el texto o null. */
  function pedirMotivo(titulo, texto, extraHtml) {
    return new Promise(listo => {
      App.modal({
        titulo: titulo, cerrable: false,
        html: '<p style="margin:0 0 12px;line-height:1.5">' + texto + '</p>' + (extraHtml || '') +
          campo('xMotivo', 'Motivo de la anulación', '', { req: true, area: true, attrs: ' maxlength="200"' }) + '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Anular', clase: 'btn-peligro', accion: m => {
          const v = txt($('#xMotivo', m).value);
          if (v.length < 4) return mensaje(m, 'Escriba el motivo (al menos 4 letras).');
          listo({ motivo: v, modal: m });
        } }]
      });
    });
  }

  // ---------- Empresa / sucursal que se ve en cada pantalla ----------
  function vistaValida(est, a, todas) {
    if (!a.empresas.some(e => mismo(e.id, est.empresaId))) {
      est.empresaId = (App.contexto.empresa && a.empresas.some(e => mismo(e.id, App.contexto.empresa.id)) ? App.contexto.empresa.id : (a.empresas[0] || {}).id) || '';
    }
    const sucs = a.sucursales.filter(s => mismo(s.empresa_id, est.empresaId));
    if (est.sucursalId && !sucs.some(s => mismo(s.id, est.sucursalId))) est.sucursalId = '';
    if (!est.sucursalId && !todas) {
      const ctxS = App.contexto.sucursal && sucs.find(s => mismo(s.id, App.contexto.sucursal.id));
      est.sucursalId = (ctxS || sucs[0] || {}).id || '';
    }
    return sucs;
  }
  function selectorHtml(est, a, op) {
    op = op || {};
    const sucs = a.sucursales.filter(s => mismo(s.empresa_id, est.empresaId));
    let h = '';
    if (esAG() && a.empresas.length > 1) h += '<div class="campo corto"><label for="selEmp">Empresa</label>' + lista('selEmp', a.empresas.map(e => [e.id, e.nombre]), est.empresaId) + '</div>';
    if (!op.soloEmpresa && (sucs.length > 1 || op.todas)) {
      h += '<div class="campo corto"><label for="selSuc">Sucursal</label>' + lista('selSuc', (op.todas && sucs.length > 1 ? [['', 'Todas']] : [])
        .concat(sucs.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])), est.sucursalId) + '</div>';
    }
    return h;
  }
  function enlazarSelector(raiz, est, alCambiar) {
    const e = $('#selEmp', raiz), s = $('#selSuc', raiz);
    if (e) e.onchange = () => { est.empresaId = e.value; est.sucursalId = ''; est.limite = 50; alCambiar(); };
    if (s) s.onchange = () => { est.sucursalId = s.value; est.limite = 50; alCambiar(); };
  }
  const sucursalesDe = (est, a) => a.sucursales.filter(s => mismo(s.empresa_id, est.empresaId) && (!est.sucursalId || mismo(s.id, est.sucursalId)));
  /** Sucursal donde se registra: la del filtro; si es "Todas", la activa; si no, la primera. */
  function sucursalTrabajo(est, a) {
    const sucs = a.sucursales.filter(s => mismo(s.empresa_id, est.empresaId)).sort(ordenSuc);
    return sucs.find(s => mismo(s.id, est.sucursalId)) || (App.contexto.sucursal && sucs.find(s => mismo(s.id, App.contexto.sucursal.id))) || sucs[0] || null;
  }
  const PERIODOS = [['', 'Elegir…'], ['HOY', 'Hoy'], ['SEMANA', 'Últimos 7 días'], ['MES', 'Este mes'], ['MES_ANT', 'Mes pasado'], ['TODO', 'Todas las fechas']];
  function rangoPeriodo(v) {
    const h = hoy(), pm = h.slice(0, 8) + '01';
    return { HOY: [h, h], SEMANA: [sumarDias(h, -6), h], MES: [pm, h], TODO: ['', ''], MES_ANT: [sumarDias(pm, -1).slice(0, 8) + '01', sumarDias(pm, -1)] }[v];
  }

  // ============================================================
  //  DATOS COMUNES: clientes, deudas, caja
  // ============================================================
  async function clientesDe(empresaId, conInactivos) {
    return (await Datos.listar('CLIENTES', x => mismo(x.empresa_id, empresaId) && (conInactivos || x.estado !== 'INACTIVO'))).sort(porNombre);
  }
  /** Map venta_id → monto abonado (pagos de clientes vigentes). */
  async function abonosPorVenta() {
    const vig = new Set((await Datos.listar('PAGOS_CLIENTES', p => !anulado(p))).map(p => String(p.id)));
    const m = new Map();
    (await Datos.listar('PAGOS_CLIENTES_DETALLE', d => vig.has(String(d.pago_id))))
      .forEach(d => m.set(String(d.venta_id), red((m.get(String(d.venta_id)) || 0) + n0(d.monto_aplicado), 2)));
    return m;
  }
  const saldoVenta = (v, abonos) => v.tipo_venta === 'CREDITO' && !anulado(v) ? red(n0(v.total) - n0(v.pagado_inicial) - (abonos.get(String(v.id)) || 0), 2) : 0;
  async function deudaCliente(clienteId) {
    const ab = await abonosPorVenta();
    return red((await Datos.listar('VENTAS', v => mismo(v.cliente_id, clienteId) && v.tipo_venta === 'CREDITO' && !anulado(v)))
      .reduce((s, v) => s + Math.max(saldoVenta(v, ab), 0), 0), 2);
  }

  /** Caja abierta de una sucursal (una por sucursal). */
  async function cajaAbierta(sucId) {
    return (await Datos.listar('CAJAS', x => mismo(x.sucursal_id, sucId) && x.estado === 'ABIERTA'))
      .sort((a, b) => String(b.apertura_en).localeCompare(String(a.apertura_en)))[0] || null;
  }

  function abrirCaja(suc) {
    return new Promise(async listo => {
      if (!cobraVentas()) { App.aviso('La caja la abre el cajero de la sucursal.', 'error'); listo(null); return; }
      const ya = await cajaAbierta(suc.id);
      if (ya) { App.aviso('Ya hay una caja abierta: ' + ya.numero, 'info'); listo(ya); return; }
      App.modal({
        titulo: 'Abrir caja · ' + suc.nombre, cerrable: false,
        html: '<p class="nota">Hay <b>una caja por sucursal</b>. La abre y la cierra el <b>cajero</b> (o un administrador); ' +
          'en ella se cobran las notas de venta y las deudas. Al cerrarla se cuenta el efectivo.</p>' +
          campoNum('aMonto', 'Efectivo inicial en caja (Bs)', '', { req: true, ayuda: 'El cambio con el que empieza. Escriba 0 si no hay.' }) +
          campo('aObs', 'Observación', '', { attrs: ' maxlength="150"' }) + '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Abrir caja', clase: 'btn-principal', accion: async m => {
          try {
            const monto = leerNumero(m, 'aMonto', 'el efectivo inicial', { req: true });
            const fila = { id: U.uuid(), numero: await Datos.numero('CJA', suc.id), empresa_id: suc.empresa_id, sucursal_id: suc.id,
              usuario_id: Sesion.actual.usuario_id, apertura_en: U.ahoraISO(), monto_apertura: monto, cierre_en: '', esperado_efectivo: '',
              contado_efectivo: '', diferencia_caja: '', total_efectivo: '', total_qr: '', total_transferencia: '', total_tarjeta: '',
              total_ventas: '', total_cobros: '', total_egresos: '', observacion: txt($('#aObs', m).value), cerrado_por: '', estado: 'ABIERTA' };
            const g = await Datos.guardar('CAJAS', fila);
            App.aviso('Caja ' + fila.numero + ' abierta', 'ok');
            listo(g);
            return true;
          } catch (e) { return mensaje(m, e.message || String(e)); }
        } }]
      });
    });
  }

  /** Todo lo que pasó por una caja: pagos de ventas, cobros de deudas, ingresos y egresos. */
  async function resumenCaja(caja) {
    const ventas = new Map((await Datos.listar('VENTAS', v => mismo(v.caja_id, caja.id))).map(v => [String(v.id), v]));
    const pagosVenta = (await Datos.listar('VENTAS_PAGOS', p => mismo(p.caja_id, caja.id))).filter(p => { const v = ventas.get(String(p.venta_id)); return v && !anulado(v); });
    const cobros = await Datos.listar('PAGOS_CLIENTES', p => mismo(p.caja_id, caja.id) && !anulado(p));
    const movs = await Datos.listar('CAJA_MOVIMIENTOS', m => mismo(m.caja_id, caja.id) && !anulado(m));
    const suma = (o, k, v) => { o[k] = red((o[k] || 0) + v, 2); };
    const ventasMet = {}, cobrosMet = {}, ingresosMet = {}, egresosMet = {};
    const vend = new Map();
    const deVendedor = id => { const k = String(id || ''); if (!vend.has(k)) vend.set(k, { id: k, ventas: 0, cobros: 0, efectivo: 0, n: new Set() }); return vend.get(k); };
    pagosVenta.forEach(p => {
      const m = p.metodo_pago || 'EFECTIVO';
      suma(ventasMet, m, n0(p.monto));
      const v = ventas.get(String(p.venta_id));
      const x = deVendedor((v && v.creado_por) || p.creado_por);
      x.ventas = red(x.ventas + n0(p.monto), 2); x.n.add(String(p.venta_id));
      if (m === 'EFECTIVO') x.efectivo = red(x.efectivo + n0(p.monto), 2);
    });
    cobros.forEach(p => {
      const m = p.metodo_pago || 'EFECTIVO';
      suma(cobrosMet, m, n0(p.monto));
      const x = deVendedor(p.creado_por);
      x.cobros = red(x.cobros + n0(p.monto), 2);
      if (m === 'EFECTIVO') x.efectivo = red(x.efectivo + n0(p.monto), 2);
    });
    movs.forEach(mv => suma(mv.tipo === 'EGRESO' ? egresosMet : ingresosMet, mv.metodo_pago || 'EFECTIVO', n0(mv.monto)));
    const tot = o => red(Object.keys(o).reduce((s, k) => s + o[k], 0), 2);
    const esperado = red(n0(caja.monto_apertura) + (ventasMet.EFECTIVO || 0) + (cobrosMet.EFECTIVO || 0) + (ingresosMet.EFECTIVO || 0) - (egresosMet.EFECTIVO || 0), 2);
    const metodos = Array.from(new Set(Object.keys(ventasMet).concat(Object.keys(cobrosMet), Object.keys(ingresosMet), Object.keys(egresosMet), ['EFECTIVO'])));
    return { ventas: ventas, pagosVenta: pagosVenta, cobros: cobros, movs: movs, ventasMet: ventasMet, cobrosMet: cobrosMet, ingresosMet: ingresosMet,
      egresosMet: egresosMet, totalVentas: tot(ventasMet), totalCobros: tot(cobrosMet), totalIngresos: tot(ingresosMet), totalEgresos: tot(egresosMet),
      esperado: esperado, metodos: metodos, porVendedor: Array.from(vend.values()).map(x => Object.assign(x, { n: x.n.size })) };
  }

  // ============================================================
  //  LÍNEAS DE COTIZACIÓN / VENTA (cálculo de precios)
  // ============================================================
  let uidN = 0;
  const nuevoUid = () => 'L' + (++uidN);
  // Fase 12.5.1: por PIEZA, l.precio es el precio de UNA pieza y el stock baja 1/piezas de la unidad
  const psL = l => l.ps || l.psPrecios || null;
  const piezasL = l => l.p && psL(l) ? Catalogo.piezas(psL(l), l.p) : 0;
  const enPiezas = l => l.presentacion === 'PIEZA';
  const factorL = l => l.p ? Catalogo.factor(l.p, l.presentacion, psL(l)) : 1;
  /** Opciones de presentación del producto: unidad / paquete / caja. */
  const opcionesPres = (p, ps) => Catalogo.opcionesPres(p, ps);   // Fase 12.5
  /** Precios POR UNIDAD de la sucursal. precio_caja en la hoja es el total de la caja. */
  const tienePrecio = x => !!x && (n0(x.precio_unidad) > 0 || n0(x.precio_mayor) > 0 || n0(x.precio_caja) > 0);
  /** Fase 7.2: precios de la sucursal; si aquí no tiene, los de la otra sucursal de donde vino el producto. */
  const fuentePrecio = l => tienePrecio(l.ps) ? l.ps : tienePrecio(l.psPrecios) ? l.psPrecios : null;
  function preciosUnidad(l) {
    const ps = fuentePrecio(l);
    if (!ps || !l.p) return { UNIDAD: 0, MAYOR: 0, CAJA: 0, min: 0 };
    const upc = n0(l.p.unidades_por_caja) > 1 ? n0(l.p.unidades_por_caja) : 1;
    const pz = enPiezas(l) ? piezasL(l) || 1 : 1;     // por pieza: todos los precios se dividen entre las piezas
    const r = { UNIDAD: n0(ps.precio_unidad) / pz, MAYOR: n0(ps.precio_mayor) / pz, CAJA: n0(ps.precio_caja) > 0 ? n0(ps.precio_caja) / upc / pz : 0, min: n0(ps.cantidad_min_mayor),
      PIEZA: enPiezas(l) ? Catalogo.precioPieza(ps, l.p) : 0 };
    Catalogo.otrosPrecios('PRECIO_VENTA').forEach(t => { r[t.codigo] = enPiezas(l) ? Catalogo.extraPieza(ps, l.p, t.codigo) : Catalogo.extraUnidad(ps, l.p, t.codigo); });
    return r;
  }
  /** Etiqueta de stock (verde / amarilla / roja). */
  /** Fase 7.7: verde = hay stock; amarillo ⚠ = en el stock mínimo o por debajo; rojo ⊘ = sin stock. Sin mínimo: verde / rojo. */
  function etqStock(cant, unidad, extra, minimo, ps, p) {
    const enPz = p ? Catalogo.textoPiezas(cant, ps, p) : '';   // Fase 12.5.1: "39 docenas + 10 piezas"
    const c = n0(cant), min = n0(minimo);
    const cls = c <= 0 ? 'cero' : min > 0 && c <= min ? 'poco' : 'ok';
    const sim = cls === 'cero' ? '⊘ ' : cls === 'poco' ? '⚠ ' : '';
    const tit = cls === 'cero' ? 'Sin stock' : cls === 'poco' ? 'En el stock mínimo (' + fmt(min) + ') o por debajo' : 'Hay stock';
    return '<span class="stk ' + cls + '" title="' + esc(tit) + '">' + sim + (extra ? esc(extra) + ': ' : 'Stock ') + '<b>' + (enPz || fmt(c)) + '</b>' + (unidad && !enPz ? ' ' + esc(String(unidad).toLowerCase()) : '') + '</span>';
  }
  /** Fase 7.1: el precio de la línea es SIEMPRE POR UNIDAD (unidad, mayor o caja cerrada c/u). La caja = c/u × unidades por caja. */
  function precioDeTipo(l, tipo) {
    const pu = preciosUnidad(l);
    return pu[tipo] > 0 ? red(pu[tipo], enPiezas(l) ? 2 : 4) : 0;
  }
  const tiposDisponibles = l => { const pu = preciosUnidad(l); return ['PIEZA', 'UNIDAD', 'MAYOR', 'CAJA'].concat(Catalogo.otrosPrecios('PRECIO_VENTA').map(t => t.codigo)).filter(t => pu[t] > 0 && !(t === 'UNIDAD' && pu.PIEZA > 0)); };
  /** Precio sugerido: caja si se vende por caja; mayor si llega a la cantidad mínima; si no, unidad. */
  function tipoAuto(l) {
    const pu = preciosUnidad(l);
    const und = n0(l.cantidad) * factorL(l);
    if (l.presentacion === 'CAJA' && pu.CAJA > 0) return 'CAJA';
    if (pu.MAYOR > 0 && pu.min > 0 && und >= pu.min) return 'MAYOR';
    if (pu.PIEZA > 0) return 'PIEZA';
    if (pu.UNIDAD > 0) return 'UNIDAD';
    if (pu.MAYOR > 0) return 'MAYOR';
    if (pu.CAJA > 0) return 'CAJA';
    return 'MANUAL';
  }
  function aplicarAuto(l) {
    if (l.precioTocado) return;
    const t = tipoAuto(l);
    l.tipoPrecio = t;
    if (t !== 'MANUAL') l.precio = precioDeTipo(l, t);
  }
  /** Precio mínimo "normal" por unidad: caja → mayor → unidad. Debajo de eso, el precio se ve en rojo. */
  function referenciaBaja(l) {
    const pu = preciosUnidad(l);
    if (pu.CAJA > 0) return { v: pu.CAJA, t: 'caja' };
    if (pu.MAYOR > 0) return { v: pu.MAYOR, t: 'mayor' };
    if (pu.UNIDAD > 0) return { v: pu.UNIDAD, t: 'unidad' };
    return null;
  }
  /** l.precio = precio POR UNIDAD. k.precio = precio de UNA presentación (unidad, paquete o caja), el que se guarda. */
  function calcLinea(l) {
    const fac = factorL(l), cant = n0(l.cantidad), pUnit = n0(l.precio), extra = l.extraOn ? n0(l.extra) : 0;
    const ref = referenciaBaja(l);
    const unidades = red(cant * fac, 6), mult = enPiezas(l) ? 1 : fac;
    return { fac: fac, cant: cant, unidades: unidades, precio: red(pUnit * mult, 2), extra: extra, subtotal: red(red(cant * mult, 6) * pUnit + extra, 2),
      ref: ref, pUnit: pUnit, bajo: !!ref && pUnit > 0 && pUnit < ref.v - 0.005 };
  }
  /** Línea a partir de una fila de detalle guardada (para editar o convertir). */
  function lineaDeDetalle(d, c, psMap, mejorOtra) {
    const p = d.producto_id ? c.porId.get(String(d.producto_id)) : null;
    const ps = p ? psMap.get(String(p.id)) || null : null;
    const otra = p && !ps && mejorOtra ? mejorOtra(p.id) : null;
    let tipo = d.tipo_item || (p ? (ps ? 'SUCURSAL' : 'PEDIDO') : 'LIBRE');
    if (!p) tipo = 'LIBRE';
    else if (!ps) tipo = 'PEDIDO';
    const psD = ps || (otra ? otra.ps : null);
    let pres = p && opcionesPres(p, psD).some(o => o[0] === d.presentacion) ? d.presentacion : 'UNIDAD';
    if (d.presentacion === 'PIEZA' && pres !== 'PIEZA') d = Object.assign({}, d, { cantidad: n0(d.cantidad_unidades), tipo_precio: 'MANUAL' });   // ya no se vende por pieza
    const facD = pres === 'PIEZA' ? 1 : (n0(d.factor) > 0 ? n0(d.factor) : 1);
    return { uid: nuevoUid(), p: p, ps: ps, psPrecios: otra ? otra.ps : null, sucPrecios: otra ? otra.suc : null, tipoItem: tipo, codigo: p ? p.codigo : txt(d.codigo), descripcion: p ? p.nombre : txt(d.descripcion),
      unidad: p ? (p.unidad || 'UNIDAD') : (txt(d.unidad) || 'UNIDAD'), presentacion: pres, cantidad: n0(d.cantidad) || 1,
      tipoPrecio: d.tipo_precio || 'MANUAL', precio: red(n0(d.precio_unitario) / facD, 4), precioTocado: true,
      extraOn: n0(d.precio_extra) > 0, extra: n0(d.precio_extra) > 0 ? n0(d.precio_extra) : '', extraDesc: txt(d.extra_descripcion) };
  }
  /** Fila de detalle (COTIZACIONES_DETALLE / VENTAS_DETALLE). */
  function filaDetalle(l, k, i, campoPadre, padreId) {
    const f = { id: U.uuid(), producto_id: l.p ? l.p.id : '', presentacion: l.p ? l.presentacion : 'UNIDAD', cantidad: k.cant, factor: red(k.fac, 8),
      cantidad_unidades: k.unidades, tipo_precio: l.tipoPrecio || 'MANUAL', precio_unitario: k.precio, descuento_monto: 0, subtotal: k.subtotal,
      codigo: l.codigo || '', descripcion: l.descripcion, unidad: l.unidad || '', precio_extra: l.extraOn && k.extra ? k.extra : '',
      extra_descripcion: txt(l.extraDesc), tipo_item: l.tipoItem, orden: i + 1 };
    f[campoPadre] = padreId;
    return f;
  }

  // ---------- Producto que no está en la sucursal / en el catálogo ----------
  async function asignarASucursal(p, suc, otra) {
    const ant = (await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && mismo(x.producto_id, p.id)))[0];
    const fila = ant ? { id: ant.id, estado: 'ACTIVO', _origen: 'MANUAL', _motivo: 'Asignado desde una venta' }
      : { id: U.uuid(), empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: p.id, ubicacion: '', stock_minimo: '', producto_especial: 'NO', estado: 'ACTIVO' };
    // Fase 7.2: si no tiene precios aquí, copia los de la otra sucursal
    const copia = otra && tienePrecio(otra.ps) && !tienePrecio(ant);
    if (copia) Catalogo.CAMPOS_PRECIO.forEach(k => { fila[k] = otra.ps[k] == null ? '' : otra.ps[k]; });
    await Datos.guardar('PRODUCTOS_SUCURSAL', fila);
    App.aviso('«' + p.nombre + '» asignado a ' + suc.nombre + (copia ? ' con los precios de ' + otra.suc.nombre + '.' : '. Cargue sus precios en Productos de la sucursal.'), 'ok', 6);
    return await Datos.obtener('PRODUCTOS_SUCURSAL', fila.id);
  }
  function preguntarNoAsignado(p, suc, enOtras, otra) {
    return new Promise(listo => {
      const botones = [{ t: 'Cancelar', accion: () => listo(null) },
        { t: 'Agregar solo a este documento', clase: esAdmin() ? 'btn-borde' : 'btn-principal', accion: () => listo({}) }];
      if (esAdmin()) botones.push({ t: 'Asignar a la sucursal y agregar', clase: 'btn-principal', accion: async () => { listo({ ps: await asignarASucursal(p, suc, otra) }); } });
      App.modal({
        titulo: 'No está en ' + suc.nombre, cerrable: false,
        html: '<p style="margin:0 0 10px;line-height:1.5">«<b>' + esc(p.nombre) + '</b>» (' + esc(p.codigo) + ') está en otra sucursal de la empresa' + (enOtras ? ' (<b>' + esc(enOtras) + '</b>)' : '') + ', pero <b>no en esta</b>: aquí no tiene stock.' +
          (otra && tienePrecio(otra.ps) ? ' Se usarán los <b>precios de ' + esc(otra.suc.nombre) + '</b> (puede cambiarlos).' : ' Tampoco tiene precio: escríbalo.') + '</p>' +
          '<p class="nota" style="margin:0">Si lo consigue solo para este cliente, agréguelo <b>solo a este documento</b>: <b>no descuenta stock</b>.' +
          (esAdmin() ? ' Si lo venderá seguido, <b>asígnelo a la sucursal</b> (después cargue sus precios en Productos de la sucursal).' : ' Un administrador puede asignarlo después a la sucursal.') + '</p>',
        botones: botones
      });
    });
  }
  function sugerirCodigo(productos) {
    let n = 0;
    productos.forEach(p => { const m = /^P(\d+)$/i.exec(txt(p.codigo)); if (m) n = Math.max(n, Number(m[1])); });
    return 'P' + String(n + 1).padStart(5, '0');
  }
  /** Producto que no está en el catálogo. AG/ADM pueden agregarlo al catálogo y asignarlo a la sucursal. */
  async function formNoRegistrado(suc) {
    let unidades = (await Datos.lista('UNIDAD')).map(u => [u.codigo, u.nombre]);
    if (!unidades.length) unidades = [['UNIDAD', 'UNIDAD']];
    const c = await Catalogo.cargar();
    const sugerido = sugerirCodigo(c.productos);
    return new Promise(listo => {
      const f = App.modal({
        titulo: 'Producto no registrado', cerrable: false,
        html: '<p class="nota">Para un producto que <b>no está en el catálogo</b> (por ejemplo, lo consigue solo para este cliente). No descuenta stock.</p>' +
          '<div class="form-2">' + campo('nrDesc', 'Descripción del producto', '', { req: true, clase: 'todo', attrs: ' maxlength="150" autocomplete="off"' }) +
          campoLista('nrUnidad', 'Unidad', unidades, unidades.some(u => u[0] === 'UNIDAD') ? 'UNIDAD' : unidades[0][0]) +
          campoNum('nrCant', 'Cantidad', 1, { req: true }) +
          campoNum('nrPrecio', 'Precio por unidad (Bs)', '', { req: true }) +
          campo('nrCod', 'Código (opcional)', '', { attrs: ' maxlength="30" autocomplete="off" autocapitalize="characters"', idAyuda: 'nrCodAyuda', ayuda: '&nbsp;' }) +
          (esAdmin() ? '<div class="campo todo"><label class="check"><input type="checkbox" id="nrCat"><span><b>Agregarlo también al catálogo general y asignarlo a ' + esc(suc.nombre) + '</b>' +
            '<small>Queda disponible para próximas ventas y compras, con este precio por unidad. Sin código se usa ' + esc(sugerido) + '.</small></span></label></div>'
            : '<p class="nota todo">Si se venderá seguido, pida a un administrador que lo agregue al catálogo.</p>') +
          '</div><div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Agregar', clase: 'btn-principal', accion: async m => {
          try {
            const desc = txt($('#nrDesc', m).value);
            if (!desc) return mensaje(m, 'Escriba la descripción del producto.');
            const cant = leerNumero(m, 'nrCant', 'la cantidad', { req: true, mayorCero: true, dec: 3 });
            const precio = leerNumero(m, 'nrPrecio', 'el precio', { req: true, mayorCero: true });
            let cod = txt($('#nrCod', m).value).toUpperCase().replace(/\s+/g, '');
            const unidad = $('#nrUnidad', m).value;
            const alCatalogo = !!$('#nrCat', m) && $('#nrCat', m).checked;
            if (!alCatalogo) { listo({ descripcion: desc, codigo: cod, unidad: unidad, cantidad: cant, precio: precio }); return true; }
            if (!cod) cod = sugerido;
            if (!/^[A-Z0-9._\-\/]{1,30}$/.test(cod)) return mensaje(m, 'El código solo puede tener letras, números, punto, guion o barra (sin espacios).');
            if (await Catalogo.porCodigo(cod)) return mensaje(m, 'El código ' + cod + ' ya existe en el catálogo. Escriba otro.');
            const pid = U.uuid(), psid = U.uuid();
            await Datos.guardarVarios([
              { tabla: 'PRODUCTOS', fila: { id: pid, codigo: cod, nombre: desc, unidad: unidad, estado: 'ACTIVO' } },
              { tabla: 'PRODUCTOS_SUCURSAL', fila: { id: psid, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: pid, ubicacion: '',
                stock_minimo: '', producto_especial: 'NO', precio_unidad: precio, estado: 'ACTIVO' } }]);
            const c2 = await Catalogo.cargar();
            App.aviso('Agregado al catálogo con el código ' + cod, 'ok');
            listo({ p: c2.porId.get(pid), ps: await Datos.obtener('PRODUCTOS_SUCURSAL', psid), cantidad: cant, precio: precio });
            return true;
          } catch (e) { return mensaje(m, e.message || String(e)); }
        } }]
      });
      const chk = $('#nrCat', f);
      if (chk) chk.onchange = () => { $('#nrCodAyuda', f).textContent = chk.checked ? 'Código único del catálogo (vacío = ' + sugerido + ').' : ''; };
    });
  }

  // ============================================================
  //  EDITOR DE COTIZACIÓN / NOTA DE VENTA
  //  op: { tipo: 'COT'|'VENTA', suc, base (cotización a editar o convertir), detalle, modo: 'NUEVO'|'EDITAR'|'CONVERTIR' }
  // ============================================================
  // Fase 12.5: aviso "Abriendo…" al instante y un solo formulario aunque se toque el botón varias veces
  let abriendoEditor = false;
  async function editorDocumento(op) {
    if (abriendoEditor) return;
    abriendoEditor = true;
    const listo = ['PRODUCTOS', 'PRODUCTOS_SUCURSAL', 'STOCK_ACTUAL', 'CLIENTES'].every(t => Sesion.local.enMemoria(t));
    try {
      if (!listo) {
        App.cargando(op.tipo === 'COT' ? 'Abriendo la cotización…' : 'Abriendo la nota de venta…');
        await new Promise(r => setTimeout(r, 30));      // deja que se dibuje el aviso
      }
      return await abrirEditor(op);
    } catch (e) {
      console.error(e);
      App.aviso('No se pudo abrir el formulario: ' + (e.message || e), 'error', 7);
    } finally {
      abriendoEditor = false;
      if (!listo) App.cargando(null);
    }
  }
  /** Deja listos en memoria los datos del formulario de venta / cotización mientras el usuario mira la pantalla. */
  let tPreparar = null;
  function prepararEditor() {
    clearTimeout(tPreparar);
    tPreparar = setTimeout(async () => {
      if (!Sesion.actual || !Sesion.local || document.hidden || Sync.corriendo) return;
      if (['inicio', 'ventas', 'cotizaciones'].indexOf(App.actual()) < 0 || [AG, ADM, VEN, CAJ].indexOf(rol()) < 0) return;
      try {
        await Catalogo.cargar();
        for (const t of ['PRODUCTOS_SUCURSAL', 'STOCK_ACTUAL', 'CLIENTES']) if (Sesion.local) await Sesion.local.listar(t, () => false, true);
      } catch (e) { console.warn('Preparar ventas:', e); }
    }, 1200);
  }
  ['hashchange', 'datos-actualizados'].forEach(ev => window.addEventListener(ev, prepararEditor));
  setTimeout(prepararEditor, 1500);

  async function abrirEditor(op) {
    const esCot = op.tipo === 'COT';
    const suc = op.suc;
    const base = op.base || null;
    const modo = op.modo || 'NUEVO';
    const empresa = await Datos.obtener('EMPRESAS', suc.empresa_id) || {};
    const c = await Catalogo.cargar();
    const stockTodas = await Catalogo.stocks();
    const stock = new Map(), iniSuc = suc.id + '|';
    stockTodas.forEach((v, k) => { if (k.indexOf(iniSuc) === 0) stock.set(k.slice(iniSuc.length), v); });
    const psMap = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id) && x.estado !== 'INACTIVO')).map(x => [String(x.producto_id), x]));
    // Fase 7.1: productos de las OTRAS sucursales de la misma empresa (nunca del catálogo general ni de otras empresas)
    const sucsEmp = new Map((await Datos.listar('SUCURSALES', s => mismo(s.empresa_id, suc.empresa_id) && s.estado !== 'INACTIVO' && !mismo(s.id, suc.id))).map(s => [String(s.id), s]));
    const otras = new Map();   // producto_id → [{ suc, stock }]
    (await Datos.listar('PRODUCTOS_SUCURSAL', x => sucsEmp.has(String(x.sucursal_id)) && x.estado !== 'INACTIVO')).forEach(x => {
      const k = String(x.producto_id);
      if (!otras.has(k)) otras.set(k, []);
      otras.get(k).push({ suc: sucsEmp.get(String(x.sucursal_id)), ps: x, stock: stockTodas.get(x.sucursal_id + '|' + x.producto_id) || 0 });
    });
    /** Fase 7.2: la otra sucursal de donde se toman los precios (la que tiene precios y más stock). */
    const mejorOtra = pid => (otras.get(String(pid)) || []).slice().sort((a, b) => (tienePrecio(b.ps) - tienePrecio(a.ps)) || (b.stock - a.stock))[0] || null;
    const textoOtras = pid => (otras.get(String(pid)) || []).map(o => o.suc.nombre + ' (stock ' + fmt(o.stock) + ')').join(' · ');
    let clientes = await clientesDe(suc.empresa_id);
    await cargarYo();
    const maxDesc = maxDescuento();
    // Fase 7.7: el descuento se carga como se escribió (Bs o %)
    const descTipoIni = base && base.descuento_tipo === 'BS' && n0(base.descuento_monto) ? 'BS' : (base && n0(base.descuento_pct) ? 'PCT' : 'BS');
    const descIni = !base ? '' : descTipoIni === 'BS' ? (n0(base.descuento_monto) ? fmtNum(n0(base.descuento_monto)) : '') : (n0(base.descuento_pct) ? fmtNum(n0(base.descuento_pct)) : '');
    const diasDef = parseInt(await Datos.config('dias_validez_cotizacion', '2'), 10);
    const diasIni = base && modo === 'EDITAR' && base.fecha_vencimiento && base.fecha
      ? Math.max(0, Math.round((Date.parse(String(base.fecha_vencimiento).slice(0, 10) + 'T12:00:00') - Date.parse(String(base.fecha).slice(0, 10) + 'T12:00:00')) / 86400000))
      : (isFinite(diasDef) && diasDef >= 0 ? diasDef : 2);
    const est = { lineas: [], cliente: null };
    if (base && base.cliente_id) est.cliente = clientes.find(x => mismo(x.id, base.cliente_id)) || null;
    (op.detalle || []).slice().sort((a, b) => n0(a.orden) - n0(b.orden)).forEach(d => est.lineas.push(lineaDeDetalle(d, c, psMap, mejorOtra)));

    const logo = empresa.logo_url ? Catalogo.urlImagen(empresa.logo_url) : '';
    const titulo = esCot ? (modo === 'EDITAR' ? 'Editar cotización ' + base.numero : 'Nueva cotización')
      : (modo === 'CONVERTIR' ? 'Nota de venta desde ' + base.numero : 'Nueva nota de venta');
    const avisoModo = modo === 'EDITAR' ? '<div class="msg msg-aviso">Al guardar, la cotización <b>' + esc(base.numero) + '</b> se anula y se crea una <b>nueva</b> con otro número (la anterior queda en el historial).</div>'
      : modo === 'CONVERTIR' ? '<div class="msg msg-info">Se vende con los productos y precios de la cotización <b>' + esc(base.numero) + '</b>. Puede cambiar cantidades o precios antes de cobrar.' +
        (base.fecha_vencimiento && String(base.fecha_vencimiento).slice(0, 10) < hoy() ? ' <b class="txt-rojo">Esa cotización venció el ' + fechaCorta(base.fecha_vencimiento) + ': revise los precios.</b>' : '') + '</div>' : '';
    const valorCli = est.cliente ? est.cliente.razon_social : (base && base.cliente_nombre && base.cliente_nombre !== 'Cliente general' ? base.cliente_nombre : '');

    // Fase 7.2.2: en un documento NUEVO se elige la empresa (solo AG) y la sucursal
    let alcanceDonde = null, dondeHtml = '';
    if (modo === 'NUEVO') {
      alcanceDonde = await F6.alcance();
      const emps = alcanceDonde.empresas.filter(e => e.estado !== 'INACTIVO' || mismo(e.id, suc.empresa_id));
      const sucsE = alcanceDonde.sucursales.filter(s => mismo(s.empresa_id, suc.empresa_id)).sort(ordenSuc);
      const verEmp = esAG() && emps.length > 1;
      if (verEmp || sucsE.length > 1) {
        dondeHtml = '<div class="dv-donde">' +
          (verEmp ? '<label>Empresa' + lista('dEmp', emps.map(e => [e.id, e.nombre]), suc.empresa_id) + '</label>' : '') +
          '<label>Sucursal' + lista('dSuc', sucsE.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')]), suc.id) + '</label></div>';
      }
    }

    const f = modalAncho({
      titulo: titulo, cerrable: false,
      html: '<div class="dv-cabeza"><div class="dv-emp">' + (logo ? '<img src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') +
        '<span><b>' + esc(empresa.nombre || '') + '</b><small>' + esc(suc.nombre) + '</small></span></div>' + dondeHtml +
        '<div class="dv-doc"><b>' + (esCot ? 'COTIZACIÓN' : 'NOTA DE VENTA') + '</b><small>N.º: se asigna al guardar · ' + fechaCorta(hoy()) + '</small>' +
        '<small>Atiende: ' + esc(Sesion.actual.nombre || '') + '</small></div></div>' + avisoModo +
        '<div class="dv-datos">' +
        '<div class="campo dv-cli"><label for="dCli">Cliente</label><div class="con-mas">' +
        '<input class="entrada" id="dCli" autocomplete="off" value="' + esc(valorCli) + '" placeholder="Cliente general · escriba para buscar un cliente registrado">' +
        '<button type="button" class="btn btn-borde" id="dCliNuevo" title="Registrar cliente nuevo" aria-label="Registrar cliente nuevo">' + ic('mas') + '</button></div>' +
        '<div class="dv-sug" id="dCliSug"></div><span class="ayuda" id="dCliInfo"></span></div>' +
        '<div class="campo"><label for="dNit">NIT / CI</label><input class="entrada" id="dNit" autocomplete="off" maxlength="20" value="' + esc(est.cliente ? txt(est.cliente.nit_ci) : (base ? txt(base.cliente_nit) : '')) + '"></div>' +
        (esCot ? '<div class="campo"><label for="dDias">Válida por (días)</label><input class="entrada" id="dDias" inputmode="numeric" maxlength="3" value="' + diasIni + '"><span class="ayuda" id="dHasta"></span></div>' : '') +
        '</div>' +
        '<div class="campo dv-buscar"><label for="dBus">Agregar producto <small class="suave">(código, código de barras o nombre · marca después de una coma · Enter o escáner agrega)</small></label>' +
        '<div class="dv-bus-fila"><input class="entrada" id="dBus" autocomplete="off" enterkeyhint="search" placeholder="Ej. martillo 16, stanley">' +
        '<button type="button" class="btn btn-borde" id="dLibre" title="Producto que no está en el catálogo">' + ic('libre') + '<span>No registrado</span></button></div>' +
        '<div id="dRes"></div></div>' +
        '<div class="dv-lineas" id="dLineas"></div>' +
        // Fase 12.5.15: el comentario (con las opciones del PDF) y la observación van separados y abiertos
        '<div class="dv-pie"><div class="dv-dosnotas"><details class="dv-notas" open><summary>Comentario · <b class="dv-sale">SALE</b> en el PDF</summary>' +
        '<textarea class="entrada" id="dCom" rows="2" maxlength="500" aria-label="Comentario: SALE en el PDF" placeholder="Ej. Precios incluyen entrega en obra.">' + esc(base ? txt(base.comentario) : '') + '</textarea>' +
        '<details class="dv-opcpdf"><summary>Opciones del PDF</summary>' +
        '<label class="check chico"><input type="checkbox" id="dImg"' + (prefImagenes() ? ' checked' : '') + '><span>Incluir las imágenes de los productos en el PDF</span></label></details></details>' +
        '<details class="dv-notas" open><summary>Observación interna · <b class="dv-nosale">NO SALE</b> en el PDF</summary>' +
        '<textarea class="entrada" id="dObs" rows="2" maxlength="500" aria-label="Observación interna: NO SALE en el PDF" placeholder="Solo la ve el personal.">' + esc(base ? txt(base.observacion) : '') + '</textarea></details></div>' +
        '<div class="dv-totales"><div class="fila"><span>Subtotal <small class="suave" id="tItems"></small></span><b id="tSub"></b></div>' +
        '<div class="fila"><span>Descuento</span><span class="dv-desc"><input class="entrada" id="dDesc" inputmode="decimal" placeholder="0" value="' +
        esc(descIni) + '">' + lista('dDescTipo', [['BS', 'Bs'], ['PCT', '%']], descTipoIni) + '</span></div>' +
        '<div class="fila sub-desc"><small id="tDescInfo"></small></div>' +
        '<div class="fila total"><span>TOTAL</span><b id="tTot"></b></div><div id="tAvisos"></div></div></div>' +
        '<div class="f-msg"></div>',
      botones: [{ t: 'Cancelar', accion: async () => !est.lineas.length || await App.confirmar('Salir sin guardar', 'Se perderán los productos cargados.', 'Salir', 'btn-peligro') },
        { t: esCot ? 'Guardar cotización' : (cobraVentas() ? 'Cobrar y guardar' : 'Enviar a caja'), clase: 'btn-principal', accion: m => guardar(m) }]
    });
    $('.modal', f).classList.add('extra-ancho', 'dv-modal');

    // ---------- Cliente ----------
    const iCli = $('#dCli', f), iNit = $('#dNit', f), sugCli = $('#dCliSug', f);
    const botonGuardar = () => $$('footer button', f)[1];
    /** Fase 7.5: nombre de la sucursal del cliente si NO es la de este documento ('' si es la misma o no tiene). */
    const otraSucCli = x => x && txt(x.sucursal_id) && !mismo(x.sucursal_id, suc.id) ? ((sucsEmp.get(String(x.sucursal_id)) || {}).nombre || 'Otra sucursal') : '';
    const textoBoton = () => esCot ? 'Guardar cotización' : esSemanal(est.cliente) ? 'Guardar a cuenta semanal' : (cobraVentas() ? 'Cobrar y guardar' : 'Enviar a caja');
    const infoCli = async () => {
      const el = $('#dCliInfo', f);
      const bg = botonGuardar();
      if (bg) bg.textContent = textoBoton();
      if (est.cliente) {
        const deuda = await deudaCliente(est.cliente.id);
        const lim = n0(est.cliente.limite_credito);
        el.innerHTML = '<span class="etiqueta verde">Registrado</span>' + (otraSucCli(est.cliente) ? ' <span class="etiqueta naranja">Cliente de ' + esc(otraSucCli(est.cliente)) + '</span>' : '') + (txt(est.cliente.telefono) ? ' Tel. ' + esc(est.cliente.telefono) : '') +
          (deuda > 0 ? ' · Debe <b class="' + (lim > 0 && deuda > lim ? 'txt-rojo' : '') + '">' + bs(deuda) + '</b>' : '') + (lim > 0 ? ' · Límite ' + bs(lim) : '') +
          (await (async () => { const dv = await deudaVencida(est.cliente.id); return dv ? '<div class="msg msg-error" style="margin:6px 0 0">⚠ <b>Deuda vencida: ' + bs(dv.monto) + '</b> (' + dv.n +
            ' venta(s), la más antigua venció hace ' + dv.dias + ' día(s)). Cobre antes de seguir vendiendo a crédito.</div>' : ''; })()) +
          (soloContado(est.cliente) ? '<br><span class="etiqueta roja">Solo al contado</span> Para venderle a crédito debe autorizar un administrador.' : '') +
          (esSemanal(est.cliente) ? '<br><span class="etiqueta naranja">Cuenta semanal</span> ' + (esCot ? 'Al venderle, la nota se carga a su deuda de la semana.'
            : 'Esta nota se guarda <b>a crédito</b> en su cuenta (no pasa por caja) y vence el <b>sábado ' + dm(sabadoDe(hoy())) + '</b>.') : '');
      } else {
        el.textContent = 'Cliente general (no registrado)' + (esCot ? '.' : '. Para vender a crédito, elija o registre un cliente.');
      }
    };
    const elegirCliente = cl => {
      est.cliente = cl || null;
      iCli.value = cl ? cl.razon_social : '';
      iNit.value = cl ? txt(cl.nit_ci) : '';
      sugCli.innerHTML = '';
      infoCli();
    };
    iCli.oninput = () => {
      if (est.cliente && iCli.value !== est.cliente.razon_social) { est.cliente = null; infoCli(); }
      const q = norm(iCli.value);
      if (!q) { sugCli.innerHTML = ''; return; }
      const pal = q.split(/\s+/).filter(Boolean);
      const r = clientes.filter(x => pal.every(w => norm([x.razon_social, x.nit_ci, x.telefono].join(' ')).indexOf(w) >= 0)).slice(0, 8);
      sugCli.innerHTML = r.map(x => '<button type="button" data-cli="' + esc(x.id) + '"><b>' + esc(x.razon_social) + '</b>' +
        (otraSucCli(x) ? ' <span class="etiqueta naranja">' + esc(otraSucCli(x)) + '</span>' : '') + '<small>' +
        esc([x.nit_ci ? 'NIT/CI ' + x.nit_ci : '', x.telefono].filter(Boolean).join(' · ') || 'Cliente registrado') + '</small></button>').join('');
    };
    iCli.onblur = () => setTimeout(() => { sugCli.innerHTML = ''; }, 180);
    iCli.onkeydown = ev => {
      if (ev.key === 'Escape' && sugCli.innerHTML) { ev.preventDefault(); sugCli.innerHTML = ''; }
      if (ev.key === 'Enter') { ev.preventDefault(); const b = $('[data-cli]', sugCli); if (b) elegirCliente(clientes.find(x => mismo(x.id, b.dataset.cli))); }
    };
    sugCli.addEventListener('mousedown', ev => {
      const b = ev.target.closest('[data-cli]');
      if (!b) return;
      ev.preventDefault();
      elegirCliente(clientes.find(x => mismo(x.id, b.dataset.cli)));
    });
    $('#dCliNuevo', f).onclick = async () => {
      const id = await formCliente(null, suc.empresa_id, { razon: est.cliente ? '' : txt(iCli.value), nit: est.cliente ? '' : txt(iNit.value), sucursalId: suc.id });
      if (!id) return;
      clientes = await clientesDe(suc.empresa_id);
      elegirCliente(clientes.find(x => mismo(x.id, id)));
    };
    infoCli();

    // ---------- Fase 7.2.2: cambiar empresa / sucursal (documento nuevo) ----------
    if (op.pre) {
      const pr = op.pre;
      if (pr.clienteId) est.cliente = clientes.find(x => mismo(x.id, pr.clienteId)) || null;
      iCli.value = pr.cliTexto || '';
      iNit.value = pr.nit || '';
      $('#dCom', f).value = pr.com || '';
      $('#dObs', f).value = pr.obs || '';
      if (pr.dias != null && $('#dDias', f)) $('#dDias', f).value = pr.dias;
      infoCli();
    }
    const selEmp = $('#dEmp', f), selSuc = $('#dSuc', f);
    const cambiarDonde = async (empId, sucId) => {
      const volver = () => { if (selEmp) selEmp.value = suc.empresa_id; if (selSuc) selSuc.value = suc.id; };
      const nueva = sucId ? alcanceDonde.sucursales.find(s => mismo(s.id, sucId))
        : alcanceDonde.sucursales.filter(s => mismo(s.empresa_id, empId)).sort(ordenSuc)[0];
      if (!nueva) { App.aviso('Esa empresa no tiene sucursales activas.', 'error'); volver(); return; }
      if (mismo(nueva.id, suc.id)) return;
      if (est.lineas.length && !(await App.confirmar('Cambiar de sucursal', 'Los precios y el stock son de cada sucursal: se quitarán los ' + est.lineas.length +
        ' producto(s) cargados y tendrá que agregarlos de nuevo. ¿Cambiar a ' + nueva.nombre + '?', 'Cambiar'))) { volver(); return; }
      const mismaEmp = mismo(nueva.empresa_id, suc.empresa_id);
      const pre = { com: $('#dCom', f).value, obs: $('#dObs', f).value, dias: $('#dDias', f) ? $('#dDias', f).value : null };
      if (mismaEmp) Object.assign(pre, { clienteId: est.cliente ? est.cliente.id : '', cliTexto: iCli.value, nit: iNit.value });
      f.remove();
      editorDocumento({ tipo: op.tipo, suc: nueva, modo: 'NUEVO', pre: pre });
      if (!mismaEmp) App.aviso('Empresa cambiada: elija de nuevo el cliente (los clientes son de cada empresa).', 'info', 5);
    };
    if (selEmp) selEmp.onchange = () => cambiarDonde(selEmp.value, '');
    if (selSuc) selSuc.onchange = () => cambiarDonde('', selSuc.value);

    const dDias = $('#dDias', f);
    const ponerHasta = () => { if (!dDias) return; const d = parseInt(dDias.value, 10); $('#dHasta', f).textContent = d >= 0 ? 'Hasta el ' + fechaCorta(sumarDias(hoy(), d)) : 'Escriba los días'; };
    if (dDias) { dDias.oninput = ponerHasta; ponerHasta(); }

    // ---------- Buscador de productos ----------
    const iBus = $('#dBus', f), res = $('#dRes', f);
    Escaner.boton(iBus, { enter: true, titulo: 'Escanee el producto' });
    const PASO = 24;
    let limite = PASO, resultados = [], verOtras = false;
    const agregados = new Set();
    const tarjeta = p => {
      const ps = psMap.get(String(p.id));
      const marca = c.nombreMarca(p.marca_id);
      const img = Catalogo.imagen(p, c);
      const ya = agregados.has(String(p.id));
      const und = p.unidad || '';
      let info;
      if (ps) {
        info = '<small class="bp-stk">' + etqStock(stock.get(String(p.id)) || 0, und, '', ps.stock_minimo, ps, p) + ' ' + (Catalogo.precioPieza(ps, p) > 0 ? '<b>' + bs(Catalogo.precioPieza(ps, p)) + '</b> <span class="suave">pieza</span>' : n0(ps.precio_unidad) > 0 ? '<b>' + bs(ps.precio_unidad) + '</b>' : '<span class="txt-amarillo">sin precio</span>') + '</small>';
      } else {
        const o = mejorOtra(p.id);
        info = '<small class="bp-otra-etq">Otra sucursal</small><small class="bp-stk">' + (otras.get(String(p.id)) || []).map(x => etqStock(x.stock, '', x.suc.nombre, x.ps.stock_minimo, x.ps, p)).join(' ') + '</small>' +
          (o && tienePrecio(o.ps) ? '<small>' + (n0(o.ps.precio_unidad) > 0 ? '<b>' + bs(o.ps.precio_unidad) + '</b>' : 'con precio') + ' <span class="suave">(precio de ' + esc(o.suc.nombre) + ')</span></small>' : '<small class="txt-amarillo">sin precio</small>');
      }
      return '<button type="button" class="bp-tarjeta' + (ps ? '' : ' otra') + (ya ? ' agregado' : '') + '" data-agregar="' + esc(p.id) + '" title="Agregar">' +
        '<span class="bp-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
        '<span class="bp-info"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span>' + (marca ? ' <span class="bp-marca">' + esc(marca) + '</span>' : '') + '</small>' +
        info + '</span><em>' + (ya ? '✓' : '+') + '</em></button>';
    };
    const pintarRes = async () => {
      const q = txt(iBus.value);
      if (!q) { res.innerHTML = ''; resultados = []; return; }
      const todos = await Catalogo.buscar(q);
      const aqui = todos.filter(p => psMap.has(String(p.id)));
      const deOtras = todos.filter(p => !psMap.has(String(p.id)) && otras.has(String(p.id)));
      const orden = verOtras ? aqui.concat(deOtras) : aqui;
      resultados = orden.slice(0, limite);
      const botonOtras = deOtras.length ? '<button type="button" class="btn btn-chico ' + (verOtras ? 'btn-borde' : 'btn-azul') + '" data-bp-otras="1">' +
        (verOtras ? 'Ocultar productos de otras sucursales' : 'Mostrar productos de otras sucursales (' + deOtras.length + ')') + '</button>' : '';
      res.innerHTML = (resultados.length ? '<div class="bp-tarjetas dv-res">' + resultados.map(tarjeta).join('') + '</div>'
        : '<p class="nota" style="margin:6px 0 0">' + (deOtras.length ? 'No está en ' + esc(suc.nombre) + ', pero hay ' + deOtras.length + ' en otras sucursales de la empresa.'
          : 'Ningún producto de la empresa coincide. Si no lo tienen, use <b>No registrado</b>.') + '</p>') +
        '<div class="bp-pie"><span class="nota">' + (orden.length > resultados.length ? 'Se muestran ' + resultados.length + ' de ' + orden.length + '.' : orden.length + ' producto(s).') + '</span>' +
        (orden.length > resultados.length ? '<button type="button" class="btn btn-chico btn-borde" data-bp-mas="1">Mostrar ' + Math.min(PASO, orden.length - resultados.length) + ' más</button>' : '') +
        botonOtras + '<button type="button" class="btn btn-chico btn-borde" data-bp-limpiar="1">Cerrar búsqueda</button></div>';
    };
    const limpiarBus = () => { iBus.value = ''; resultados = []; limite = PASO; verOtras = false; agregados.clear(); res.innerHTML = ''; iBus.focus(); };
    let espera = null;
    iBus.oninput = () => { limite = PASO; verOtras = false; agregados.clear(); clearTimeout(espera); espera = setTimeout(pintarRes, 60); };
    iBus.onkeydown = async ev => {
      if (ev.key === 'Escape') { if (txt(iBus.value) || res.innerHTML) { ev.preventDefault(); limpiarBus(); } return; }
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const r = await Catalogo.porCodigo(iBus.value);
      if (r && r.producto.estado !== 'INACTIVO' && !psMap.has(String(r.producto.id)) && !otras.has(String(r.producto.id))) {
        App.aviso('«' + r.producto.nombre + '» no está en ninguna sucursal de esta empresa. Si lo consiguió, use "No registrado".', 'info', 6); return;
      }
      if (r && r.producto.estado !== 'INACTIVO') { await agregar(r.producto, r.por === 'barras' ? r.presentacion : 'UNIDAD'); Escaner.pitido(); limpiarBus(); return; }
      if (r) { App.aviso('«' + r.producto.nombre + '» está inactivo en el catálogo.', 'error'); return; }
      if (resultados.length === 1) { await agregar(resultados[0], 'UNIDAD'); limpiarBus(); return; }
      if (txt(iBus.value)) App.aviso(resultados.length ? 'Elija el producto de la lista.' : 'No se encontró «' + txt(iBus.value) + '».', 'info');
    };
    res.addEventListener('click', async ev => {
      if (ev.target.closest('[data-bp-mas]')) { limite += PASO; return pintarRes(); }
      if (ev.target.closest('[data-bp-otras]')) { verOtras = !verOtras; limite = PASO; return pintarRes(); }
      if (ev.target.closest('[data-bp-limpiar]')) return limpiarBus();
      const b = ev.target.closest('[data-agregar]');
      if (!b) return;
      const p = c.porId.get(String(b.dataset.agregar));
      if (!p) return;
      if (await agregar(p, 'UNIDAD')) {
        agregados.add(String(p.id));
        b.classList.add('agregado');
        const em = $('em', b);
        if (em) em.textContent = '✓';
      }
    });
    $('#dLibre', f).onclick = async () => {
      const r = await formNoRegistrado(suc);
      if (!r) return;
      let l;
      if (r.p) {
        if (r.ps) psMap.set(String(r.p.id), r.ps);
        l = { uid: nuevoUid(), p: r.p, ps: r.ps || null, tipoItem: 'PEDIDO', codigo: r.p.codigo, descripcion: r.p.nombre, unidad: r.p.unidad || 'UNIDAD',
          presentacion: 'UNIDAD', cantidad: r.cantidad, tipoPrecio: 'UNIDAD', precio: r.precio, precioTocado: true, extraOn: false, extra: '', extraDesc: '' };
      } else {
        l = { uid: nuevoUid(), p: null, ps: null, tipoItem: 'LIBRE', codigo: r.codigo, descripcion: r.descripcion, unidad: r.unidad,
          presentacion: 'UNIDAD', cantidad: r.cantidad, tipoPrecio: 'MANUAL', precio: r.precio, precioTocado: true, extraOn: false, extra: '', extraDesc: '' };
      }
      est.lineas.push(l);
      pintarLineas(l.uid);
    };

    /** Agrega un producto (o suma 1 si ya está con la misma presentación). Devuelve true si se agregó. */
    async function agregar(p, pres) {
      let ps = psMap.get(String(p.id)) || null;
      let tipo = 'SUCURSAL';
      const yaLinea = est.lineas.find(l => l.p && mismo(l.p.id, p.id));
      const otra = mejorOtra(p.id);
      if (!ps && !yaLinea) {
        const r = await preguntarNoAsignado(p, suc, textoOtras(p.id), otra);
        if (!r) return false;
        if (r.ps) { ps = r.ps; psMap.set(String(p.id), ps); }
        tipo = 'PEDIDO';
      } else if (!ps || (yaLinea && yaLinea.tipoItem === 'PEDIDO')) tipo = 'PEDIDO';
      const opsP = opcionesPres(p, ps || (otra && otra.ps));
      if (pres === 'UNIDAD' && opsP[0][0] === 'PIEZA') pres = 'PIEZA';     // Fase 12.5.1: lo normal es vender piezas sueltas
      pres = opsP.some(o => o[0] === pres) ? pres : 'UNIDAD';
      const ya = est.lineas.find(l => l.p && mismo(l.p.id, p.id) && l.presentacion === pres);
      if (ya) {
        ya.cantidad = red(n0(ya.cantidad) + 1, 3);
        aplicarAuto(ya);
        pintarLineas(ya.uid);
        App.aviso(p.nombre + ': ' + fmt(ya.cantidad) + ' ' + (pres === 'UNIDAD' ? (p.unidad || 'u') : NOMBRE_PRES[pres].toLowerCase() + '(s)'), 'ok', 2);
        return true;
      }
      const l = { uid: nuevoUid(), p: p, ps: ps, psPrecios: otra ? otra.ps : null, sucPrecios: otra ? otra.suc : null, tipoItem: tipo, codigo: p.codigo, descripcion: p.nombre, unidad: p.unidad || 'UNIDAD', presentacion: pres,
        cantidad: 1, tipoPrecio: '', precio: '', precioTocado: false, extraOn: false, extra: '', extraDesc: '' };
      aplicarAuto(l);
      est.lineas.push(l);
      pintarLineas(l.uid);
      return true;
    }

    // ---------- Líneas ----------
    const lineaHtml = (l, i) => {
      const p = l.p;
      const opP = p ? opcionesPres(p, psL(l)) : null;
      const img = p ? Catalogo.imagen(p, c) : '';
      const marca = p ? c.nombreMarca(p.marca_id) : '';
      const tipos = tiposDisponibles(l);
      const deOtra = !!(p && !l.ps && l.sucPrecios);
      const etq = l.tipoItem === 'LIBRE' ? '<span class="etiqueta">No registrado · no descuenta stock</span>'
        : deOtra ? '<span class="etiqueta naranja">De ' + esc(l.sucPrecios.nombre) + (tienePrecio(l.psPrecios) ? ' · con sus precios' : '') + '</span> <span class="etiqueta amarilla">No descuenta stock aquí</span>'
        : l.tipoItem === 'PEDIDO' ? '<span class="etiqueta amarilla">Conseguido para este documento · no descuenta stock</span>' : '';
      return '<div class="dv-linea' + (deOtra ? ' otra' : '') + '" data-u="' + l.uid + '">' +
        '<span class="dv-n">' + (i + 1) + '</span>' +
        '<span class="mini">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
        '<div class="dv-prod"><b>' + esc(l.descripcion) + '</b><small>' + esc(l.codigo || '') + (marca ? ' <span class="bp-marca">' + esc(marca) + '</span>' : '') + '</small>' +
        (etq ? '<small>' + etq + '</small>' : '') + '<small data-stock></small></div>' +
        '<div class="dv-cant"><label>Cantidad</label><div class="dv-fila"><input class="entrada num-in" data-c="cantidad" inputmode="decimal" value="' + esc(fmtNum(l.cantidad)) + '">' +
        (opP && opP.length > 1 ? lista('', opP, l.presentacion, ' data-c="presentacion" aria-label="Presentación"') : '<span class="dv-unid">' + esc(l.unidad) + '</span>') + '</div><small data-und></small></div>' +
        '<div class="dv-precio"><label data-etq-precio></label><div class="dv-fila">' +
        listaPrecios(l, tipos) +
        '<input class="entrada num-in" data-c="precio" inputmode="decimal" placeholder="Bs" value="' + esc(fmtNum(l.precio === '' ? '' : red(n0(l.precio), 2))) + '"></div><small data-aviso></small></div>' +
        '<div class="dv-sub"><label>Subtotal</label><b data-sub></b></div>' +
        '<button type="button" class="btn btn-icono dv-quitar" data-quitar="' + l.uid + '" title="Quitar" aria-label="Quitar">' + icoX('quitar') + '</button>' +
        '<div class="dv-extra"><label class="check chico"><input type="checkbox" data-c="extraOn"' + (l.extraOn ? ' checked' : '') + '><span>Precio extra</span></label>' +
        '<span class="dv-extra-campos' + (l.extraOn ? '' : ' oculto') + '"><input class="entrada num-in" data-c="extra" inputmode="decimal" placeholder="Bs" value="' + esc(fmtNum(l.extra)) + '"></span>' +
        '<input class="entrada dv-extra-desc" data-c="extraDesc" maxlength="150" placeholder="Comentario del ítem (sale en el PDF)" value="' + esc(l.extraDesc) + '">' +
        (p && l.ps ? '<label class="check chico dv-nostock oculto" data-nostock><input type="checkbox" data-c="pedido"' + (l.tipoItem === 'PEDIDO' ? ' checked' : '') + '>' +
          '<span>No descontar del stock (lo consiguió para este cliente)</span></label>' : '') +
        '</div></div>';
    };
    const pintarLineas = nuevaUid => {
      const cont = $('#dLineas', f);
      if (!est.lineas.length) {
        cont.innerHTML = '<div class="dv-vacio">' + ico('search') + '<span>Busque arriba y agregue los productos. Si un producto no está en el catálogo, use <b>No registrado</b>.</span></div>';
        totales();
        return;
      }
      cont.innerHTML = est.lineas.map(lineaHtml).join('');
      refrescarTodo();
      if (nuevaUid) {
        const div = $('.dv-linea[data-u="' + nuevaUid + '"]', f);
        if (div) { div.classList.add('nueva'); div.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      }
    };
    const refrescarLinea = (l, usados) => {
      const div = $('.dv-linea[data-u="' + l.uid + '"]', f);
      if (!div) return;
      const k = calcLinea(l);
      $('[data-sub]', div).textContent = bs(k.subtotal);
      $('[data-etq-precio]', div).textContent = 'Precio por ' + (enPiezas(l) ? 'pieza' : (['', 'UNIDAD', 'UND'].indexOf(String(l.unidad || '').toUpperCase()) >= 0 ? 'unidad' : l.unidad));
      $('[data-und]', div).innerHTML = k.fac > 1 ? 'Total: <b>' + fmt(k.unidades) + '</b> ' + esc(Catalogo.plural(l.p)) : '';
      const inP = $('[data-c="precio"]', div);
      inP.classList.toggle('precio-bajo', k.bajo);
      const sel = $('[data-c="tipoPrecio"]', div);
      if (sel && sel.value !== (l.tipoPrecio || 'MANUAL')) sel.value = l.tipoPrecio || 'MANUAL';
      const partes = [];
      if (k.bajo) partes.push('<span class="txt-rojo"><b>Precio muy bajo:</b> menor al precio por ' + k.ref.t + ' (' + bs(k.ref.v) + ' c/u)</span>');
      if (k.fac > 1 && k.pUnit > 0) partes.push('= ' + bs(k.precio) + ' por ' + NOMBRE_PRES[l.presentacion].toLowerCase());
      if (l.extraOn && k.extra > 0) partes.push('+ extra ' + bs(k.extra));
      $('[data-aviso]', div).innerHTML = partes.join(' · ');
      const st = $('[data-stock]', div);
      if (l.p && l.ps) {
        const hay = stock.get(String(l.p.id)) || 0;
        const pide = usados.get(String(l.p.id)) || 0;
        const falta = l.tipoItem === 'SUCURSAL' && pide > hay + 1e-4;
        st.innerHTML = etqStock(hay, l.unidad, '', l.ps.stock_minimo, l.ps, l.p) + (falta ? ' <span class="txt-rojo"><b>no alcanza</b></span>' : '') +
          (l.tipoItem === 'PEDIDO' ? ' <span class="suave">(no se descuenta)</span>' : '');
        const ns = $('[data-nostock]', div);
        if (ns) ns.classList.toggle('oculto', !(falta || l.tipoItem === 'PEDIDO'));
      } else if (l.p) {
        const ots = otras.get(String(l.p.id)) || [];
        st.innerHTML = ots.length ? ots.map(x => etqStock(x.stock, l.unidad, x.suc.nombre, x.ps.stock_minimo, x.ps, l.p)).join(' ') : etqStock(0, l.unidad, 'Aquí');
      } else st.innerHTML = '';
    };
    const refrescarTodo = () => {
      const usados = new Map();
      est.lineas.forEach(l => { if (l.p && l.tipoItem === 'SUCURSAL') usados.set(String(l.p.id), (usados.get(String(l.p.id)) || 0) + calcLinea(l).unidades); });
      est.lineas.forEach(l => refrescarLinea(l, usados));
      totales();
    };
    const lineaDe = el => { const d = el.closest('.dv-linea'); return d ? est.lineas.find(l => l.uid === d.dataset.u) : null; };
    const ponerPrecio = l => { const i = $('.dv-linea[data-u="' + l.uid + '"] [data-c="precio"]', f); if (i) i.value = l.precio === '' ? '' : fmtNum(red(n0(l.precio), 2)); };

    const lin = $('#dLineas', f);
    lin.addEventListener('input', ev => {
      const l = lineaDe(ev.target);
      const k = ev.target.dataset.c;
      if (!l || !k) return;
      if (k === 'cantidad') {
        l.cantidad = ev.target.value;
        const antes = l.precio;
        aplicarAuto(l);
        if (l.precio !== antes) ponerPrecio(l);
      } else if (k === 'precio') {
        l.precio = ev.target.value;
        l.precioTocado = true;
        const v = num(l.precio);
        l.tipoPrecio = (tiposDisponibles(l).find(t => v !== null && Math.abs(red(precioDeTipo(l, t), 2) - v) < 0.005)) || 'MANUAL';
      } else if (k === 'extra') l.extra = ev.target.value;
      else if (k === 'extraDesc') { l.extraDesc = ev.target.value; return; }
      else return;
      refrescarTodo();
    });
    lin.addEventListener('change', ev => {
      const l = lineaDe(ev.target);
      const k = ev.target.dataset.c;
      if (!l || !k) return;
      if (k === 'presentacion') {
        const eraPz = enPiezas(l), pz = piezasL(l) || 1;
        l.presentacion = ev.target.value;
        if (eraPz !== enPiezas(l) && l.precioTocado) {      // Fase 12.5.1: de pieza a docena (o al revés) cambia el precio
          if (l.tipoPrecio === 'PIEZA' || (l.tipoPrecio === 'UNIDAD' && enPiezas(l))) l.precioTocado = false;
          else if (l.tipoPrecio !== 'MANUAL' && !(precioDeTipo(l, l.tipoPrecio) > 0)) l.precioTocado = false;   // ese precio no existe en esta presentación
          else l.precio = l.tipoPrecio !== 'MANUAL' ? precioDeTipo(l, l.tipoPrecio) : red(eraPz ? n0(l.precio) * pz : n0(l.precio) / pz, 2);
        }
        if (!l.precioTocado) aplicarAuto(l);   // el precio por unidad no cambia si el usuario ya lo eligió
        pintarLineas();
      } else if (k === 'tipoPrecio') {
        l.precioTocado = true;
        l.tipoPrecio = ev.target.value;
        if (l.tipoPrecio !== 'MANUAL') { l.precio = precioDeTipo(l, l.tipoPrecio); ponerPrecio(l); }
        else { const i = $('.dv-linea[data-u="' + l.uid + '"] [data-c="precio"]', f); if (i) { i.focus(); i.select(); } }
        refrescarTodo();
      } else if (k === 'extraOn') {
        l.extraOn = ev.target.checked;
        const div = ev.target.closest('.dv-linea');
        $('.dv-extra-campos', div).classList.toggle('oculto', !l.extraOn);
        if (l.extraOn) $('[data-c="extra"]', div).focus();
        refrescarTodo();
      } else if (k === 'pedido') {
        l.tipoItem = ev.target.checked ? 'PEDIDO' : 'SUCURSAL';
        pintarLineas();
      }
    });
    lin.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); iBus.focus(); } });
    lin.addEventListener('click', ev => {
      const b = ev.target.closest('[data-quitar]');
      if (!b) return;
      est.lineas = est.lineas.filter(l => l.uid !== b.dataset.quitar);
      pintarLineas();
    });

    // ---------- Totales ----------
    function totales() {
      const calc = est.lineas.map(calcLinea);
      const sub = red(calc.reduce((s, k) => s + k.subtotal, 0), 2);
      const dv = num($('#dDesc', f).value) || 0;
      let desc = $('#dDescTipo', f).value === 'PCT' ? red(sub * dv / 100, 2) : red(dv, 2);
      desc = Math.max(0, Math.min(desc, sub));
      const pct = sub > 0 ? red(desc / sub * 100, 2) : 0;
      const total = red(sub - desc, 2);
      const excede = pct > maxDesc + 0.001;
      $('#tSub', f).textContent = bs(sub);
      $('#tTot', f).textContent = bs(total);
      $('#tItems', f).textContent = '(' + est.lineas.length + ' ítem' + (est.lineas.length === 1 ? '' : 's') + ')';
      $('#tDescInfo', f).innerHTML = desc > 0 ? '<span class="' + (excede ? 'txt-rojo' : '') + '">− ' + bs(desc) + ' (' + fmt(pct, 2) + ' %)' +
        (excede ? ' · supera su máximo de ' + fmt(maxDesc) + ' %: ' + (esCot ? 'se avisará al administrador' : 'la venta quedará <b>a revisar</b>') : '') + '</span>' : 'Su descuento máximo: ' + fmt(maxDesc) + ' %';
      const bajos = calc.filter(k => k.bajo).length;
      $('#tAvisos', f).innerHTML = bajos ? '<div class="msg msg-error" style="margin:8px 0 0">' + bajos + ' producto(s) con precio muy bajo (en rojo).</div>' : '';
      return { calc: calc, sub: sub, desc: desc, pct: pct, total: total, excede: excede, tipoDesc: $('#dDescTipo', f).value === 'PCT' ? 'PCT' : 'BS' };
    }
    $('#dDesc', f).addEventListener('input', totales);
    $('#dDescTipo', f).addEventListener('change', totales);
    $('#dImg', f).addEventListener('change', e => guardarPrefImagenes(e.target.checked));
    pintarLineas();
    if (!est.lineas.length) setTimeout(() => iBus.focus(), 80);

    // ---------- Guardar ----------
    async function guardar(m) {
      try {
        const t = totales();
        if (!est.lineas.length) return mensaje(m, 'Agregue al menos un producto.');
        for (let i = 0; i < est.lineas.length; i++) {
          const l = est.lineas[i], k = t.calc[i];
          const nom = 'Fila ' + (i + 1) + ' (' + l.descripcion + ')';
          if (num(l.cantidad) === null || !(k.cant > 0)) return mensaje(m, nom + ': escriba una cantidad mayor que 0.');
          if (num(l.precio) === null || !(k.precio > 0)) return mensaje(m, nom + ': escriba el precio.');
          if (l.extraOn && txt(l.extra) && (num(l.extra) === null || num(l.extra) < 0)) return mensaje(m, nom + ': el precio extra debe ser un número positivo.');
        }
        const dRaw = txt($('#dDesc', m).value);
        if (dRaw && (num(dRaw) === null || num(dRaw) < 0)) return mensaje(m, 'El descuento debe ser un número positivo.');
        if (t.excede && !(await App.confirmar('Descuento mayor a su máximo', 'El descuento (' + fmt(t.pct, 2) + ' %) supera su máximo (' + fmt(maxDesc) + ' %). ' +
          (esCot ? 'Puede guardar la cotización; al venderla, la venta quedará a revisar.' : 'La venta se guarda igual y queda A REVISAR por un administrador.'), 'Guardar igual'))) return false;
        const bajos = est.lineas.filter((l, i) => t.calc[i].bajo);
        if (bajos.length && !(await App.confirmar('Precios muy bajos', bajos.length + ' producto(s) tienen un precio menor al precio por caja o por mayor: ' +
          bajos.slice(0, 4).map(l => l.descripcion).join(', ') + (bajos.length > 4 ? '…' : '') + '. ¿Guardar igual?', 'Guardar igual'))) return false;
        const cli = { cliente: est.cliente, nombre: est.cliente ? est.cliente.razon_social : (txt($('#dCli', m).value) || 'Cliente general'), nit: txt($('#dNit', m).value) };
        const textos = { comentario: txt($('#dCom', m).value), observacion: txt($('#dObs', m).value) };
        guardarPrefImagenes($('#dImg', m).checked);
        return esCot ? await guardarCotizacion(m, t, cli, textos) : await guardarVenta(m, t, cli, textos);
      } catch (e) {
        console.error(e);
        return mensaje(m, e.message || String(e));
      }
    }

    async function guardarCotizacion(m, t, cli, textos) {
      const dias = parseInt(txt($('#dDias', m).value), 10);
      if (!(dias >= 0) || dias > 365) return mensaje(m, 'Escriba los días de validez (0 = solo hoy, máximo 365).');
      const id = U.uuid(), numero = await Datos.numero('COT', suc.id), fecha = U.ahoraISO();
      const regs = [{ tabla: 'COTIZACIONES', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id,
        cliente_id: cli.cliente ? cli.cliente.id : '', cliente_nombre: cli.nombre, cliente_nit: cli.nit, fecha: fecha, fecha_vencimiento: sumarDias(hoy(), dias),
        subtotal: t.sub, descuento_monto: t.desc, descuento_pct: t.pct, total: t.total, venta_id: '', comentario: textos.comentario, observacion: textos.observacion,
        reemplaza_id: modo === 'EDITAR' ? base.id : '', reemplazada_por_id: '', descuento_tipo: t.tipoDesc, estado: 'ACTIVO' } }];
      est.lineas.forEach((l, i) => regs.push({ tabla: 'COTIZACIONES_DETALLE', fila: filaDetalle(l, t.calc[i], i, 'cotizacion_id', id) }));
      if (modo === 'EDITAR') {
        regs.push({ tabla: 'COTIZACIONES', fila: { id: base.id, estado: 'ANULADO', motivo_anulacion: 'Modificada: reemplazada por ' + numero,
          anulado_por: Sesion.actual.usuario_id, anulado_en: fecha, reemplazada_por_id: id } });
      }
      await Datos.guardarVarios(regs);
      App.aviso('Cotización ' + numero + ' guardada' + (modo === 'EDITAR' ? ' (la ' + base.numero + ' quedó anulada)' : ''), 'ok', 5);
      refrescarPantalla();
      setTimeout(() => verDocumento('COT', id), 60);
      return true;
    }

    /** Fase 7.4: cliente con cuenta semanal → venta a crédito directa (cualquier rol), descuenta stock, vence el sábado. */
    async function guardarACuentaSemanal(m, t, cli, textos) {
      const lim = n0(cli.cliente.limite_credito);
      if (lim > 0) {
        const deuda = await deudaCliente(cli.cliente.id);
        if (deuda + t.total > lim + 0.005 && !(await App.confirmar('Supera el límite de deuda', cli.cliente.razon_social + ' quedaría debiendo ' + bs(red(deuda + t.total, 2)) +
          ' (límite ' + bs(lim) + '). Es solo un aviso: puede guardar igual y se avisará al administrador.', 'Guardar igual'))) return false;
      }
      const id = U.uuid(), numero = await Datos.numero('V', suc.id), fecha = U.ahoraISO();
      const vence = sabadoDe(fecha) < hoy() ? hoy() : sabadoDe(fecha);
      const regs = [{ tabla: 'VENTAS', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, caja_id: '',
        cliente_id: cli.cliente.id, cliente_nombre: cli.nombre, cliente_nit: cli.nit, fecha: fecha, tipo_venta: 'CREDITO', fecha_vencimiento: vence,
        subtotal: t.sub, descuento_monto: t.desc, descuento_pct: t.pct, total: t.total, pagado_inicial: 0,
        cotizacion_id: modo === 'CONVERTIR' ? base.id : '', comentario: textos.comentario, observacion: textos.observacion, estado: 'ACTIVO',
        descuento_tipo: t.tipoDesc, descuento_revisar: t.excede ? 'SI' : 'NO', aprobacion: t.excede ? POR_APROBAR : '' } }];
      est.lineas.forEach((l, i) => {
        const k = t.calc[i];
        const det = filaDetalle(l, k, i, 'venta_id', id);
        det.costo_unitario = '';
        regs.push({ tabla: 'VENTAS_DETALLE', fila: det });
        if (l.p && l.tipoItem === 'SUCURSAL' && k.unidades > 0) {
          regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: fecha, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: l.p.id, tipo: 'VENTA',
            cantidad: red(-k.unidades, 6), costo_unitario: '', precio_unitario: red(k.subtotal / k.unidades, 4), documento_tipo: 'VENTA', documento_id: id,
            documento_numero: numero, detalle_id: det.id, anula_movimiento_id: '', observacion: cli.nombre } });
        }
      });
      if (modo === 'CONVERTIR') regs.push({ tabla: 'COTIZACIONES', fila: { id: base.id, estado: 'CONVERTIDA', venta_id: id } });
      await Datos.guardarVarios(regs);
      if (navigator.onLine && window.Sync && !Sync.corriendo) { try { Sync.ejecutar(); } catch (e) { /* se enviará después */ } }
      App.aviso('Nota ' + numero + ' cargada a la cuenta semanal de ' + cli.cliente.razon_social + ' (' + bs(t.total) + ', vence el sábado ' + dm(vence) + ').', 'ok', 7);
      refrescarPantalla();
      setTimeout(() => verDocumento('VENTA', id), 60);
      return true;
    }

    /** Fase 7.2: el vendedor no cobra; la nota queda POR COBRAR y la cobra el cajero. */
    async function enviarACaja(m, t, cli, textos) {
      const id = U.uuid(), numero = await Datos.numero('V', suc.id), fecha = U.ahoraISO();
      const regs = [{ tabla: 'VENTAS', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, caja_id: '',
        cliente_id: cli.cliente ? cli.cliente.id : '', cliente_nombre: cli.nombre, cliente_nit: cli.nit, fecha: fecha, tipo_venta: '',
        fecha_vencimiento: '', subtotal: t.sub, descuento_monto: t.desc, descuento_pct: t.pct, total: t.total, pagado_inicial: 0,
        cotizacion_id: modo === 'CONVERTIR' ? base.id : '', comentario: textos.comentario, observacion: textos.observacion, estado: POR_COBRAR,
        descuento_tipo: t.tipoDesc, descuento_revisar: t.excede ? 'SI' : 'NO', aprobacion: '' } }];
      est.lineas.forEach((l, i) => {
        const det = filaDetalle(l, t.calc[i], i, 'venta_id', id);
        det.costo_unitario = '';
        regs.push({ tabla: 'VENTAS_DETALLE', fila: det });
      });
      if (modo === 'CONVERTIR') regs.push({ tabla: 'COTIZACIONES', fila: { id: base.id, estado: 'CONVERTIDA', venta_id: id } });
      await Datos.guardarVarios(regs);
      if (navigator.onLine && window.Sync && !Sync.corriendo) { try { Sync.ejecutar(); } catch (e) { /* se enviará después */ } }
      App.aviso('Nota ' + numero + ' enviada a caja (' + bs(t.total) + '). El cajero la cobra.', 'ok', 7);
      refrescarPantalla();
      setTimeout(() => verDocumento('VENTA', id), 60);
      return true;
    }

    async function guardarVenta(m, t, cli, textos) {
      // Stock: se permite vender sin stock, con aviso
      const porProd = new Map();
      est.lineas.forEach((l, i) => { if (l.p && l.tipoItem === 'SUCURSAL') porProd.set(String(l.p.id), { l: l, u: ((porProd.get(String(l.p.id)) || {}).u || 0) + t.calc[i].unidades }); });
      const faltan = [];
      porProd.forEach((o, pid) => { const hay = stock.get(pid) || 0; if (o.u > hay + 1e-4) faltan.push(o.l.descripcion + ' (hay ' + fmt(hay) + ', se venden ' + fmt(o.u) + ')'); });
      if (faltan.length && !(await App.confirmar('Vender sin stock suficiente', 'No alcanza el stock de: ' + faltan.join('; ') +
        '. El stock quedará negativo y se avisará al administrador. Si lo consiguió para este cliente, marque "No descontar del stock" en ese producto. ¿Vender igual?', 'Vender igual'))) return false;
      if (esSemanal(cli.cliente)) return await guardarACuentaSemanal(m, t, cli, textos);
      if (!cobraVentas()) return await enviarACaja(m, t, cli, textos);
      const cobro = await formCobro({ total: t.total, cliente: cli.cliente, suc: suc });
      if (!cobro) return false;
      const id = U.uuid(), numero = await Datos.numero('V', suc.id), fecha = U.ahoraISO();
      const cajaId = cobro.caja ? cobro.caja.id : '';
      const regs = [{ tabla: 'VENTAS', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, caja_id: cajaId,
        cliente_id: cli.cliente ? cli.cliente.id : '', cliente_nombre: cli.nombre, cliente_nit: cli.nit, fecha: fecha, tipo_venta: cobro.tipo,
        fecha_vencimiento: cobro.tipo === 'CREDITO' ? cobro.vence : '', subtotal: t.sub, descuento_monto: t.desc, descuento_pct: t.pct, total: t.total,
        pagado_inicial: cobro.pagado, cotizacion_id: modo === 'CONVERTIR' ? base.id : '', comentario: textos.comentario, observacion: textos.observacion, estado: 'ACTIVO',
        credito_permiso: cobro.credito.credito_permiso, credito_autorizado_por: cobro.credito.credito_autorizado_por,
        descuento_tipo: t.tipoDesc, descuento_revisar: t.excede ? 'SI' : 'NO', aprobacion: rol() === VEN || t.excede ? POR_APROBAR : '' } }];
      est.lineas.forEach((l, i) => {
        const k = t.calc[i];
        const det = filaDetalle(l, k, i, 'venta_id', id);
        det.costo_unitario = '';
        regs.push({ tabla: 'VENTAS_DETALLE', fila: det });
        if (l.p && l.tipoItem === 'SUCURSAL' && k.unidades > 0) {
          regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: fecha, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: l.p.id, tipo: 'VENTA',
            cantidad: red(-k.unidades, 6), costo_unitario: '', precio_unitario: red(k.subtotal / k.unidades, 4), documento_tipo: 'VENTA', documento_id: id,
            documento_numero: numero, detalle_id: det.id, anula_movimiento_id: '', observacion: cli.nombre } });
        }
      });
      cobro.pagos.forEach(p => regs.push({ tabla: 'VENTAS_PAGOS', fila: { id: U.uuid(), venta_id: id, caja_id: cajaId, metodo_pago: p.metodo, monto: p.monto, referencia: p.referencia } }));
      if (modo === 'CONVERTIR') regs.push({ tabla: 'COTIZACIONES', fila: { id: base.id, estado: 'CONVERTIDA', venta_id: id } });
      await Datos.guardarVarios(regs);
      subirComprobante(cobro.archivo, nombreComprobante(numero, fecha), 'VENTAS', id);
      App.aviso('Nota de venta ' + numero + ' guardada' + (cobro.cambio > 0 ? ' · Cambio: ' + bs(cobro.cambio) : '') +
        (rol() === VEN || t.excede ? ' · queda por aprobar' : ''), 'ok', 7);
      refrescarPantalla();
      setTimeout(() => verDocumento('VENTA', id, { cambio: cobro.cambio }), 60);
      return true;
    }
  }

  /** Redibuja la pantalla actual si es de esta fase. */
  function refrescarPantalla() {
    if (['ventas', 'cotizaciones', 'caja', 'pagos', 'clientes'].indexOf(App.actual()) >= 0) App.refrescarContexto();
  }

  // ============================================================
  //  Fase 7.3: COMPROBANTES DE PAGO (imagen en Drive: Mi Unidad > APP-WEB > IMAGENES > PAGOS > VENTAS)
  //  Se guarda la ruta en VENTAS.comprobante_url (pagos al vender) o PAGOS_CLIENTES.comprobante_url (abonos).
  // ============================================================
  const CARPETA_PAGOS_VENTAS = 'IMAGENES/PAGOS/VENTAS';
  /** Achica la foto (máx. 1600 px) y la devuelve como JPG en base64. */
  async function imagenJpg(archivo) {
    if (!/^image\//.test(String(archivo.type))) throw new Error('Elija una imagen (foto o captura de pantalla).');
    const url = URL.createObjectURL(archivo);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la imagen.')); i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.82));
      return await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => mal(new Error('No se pudo leer la imagen.')); r.readAsDataURL(blob); });
    } finally { URL.revokeObjectURL(url); }
  }
  /** Nombre del archivo: número de la venta (o del pago) + fecha del pago. Ej. V-SUC01-D02-000015_2026-11-30 */
  const nombreComprobante = (numero, fechaIso) => String(numero || 'PAGO') + '_' + String(fechaIso || U.ahoraISO()).slice(0, 10);
  /**
   * Sube la imagen sin bloquear la pantalla y al terminar guarda la ruta en tabla.comprobante_url.
   * Sin internet: el pago queda guardado sin imagen (se puede subir después con "Subir comprobante").
   */
  function subirComprobante(archivo, nombre, tabla, id) {
    if (!archivo) return;
    if (!navigator.onLine || !Sesion.actual.token) {
      App.aviso('Sin internet: el pago quedó guardado SIN imagen. Súbala después con "Subir comprobante".', 'info', 9);
      return;
    }
    const caja = document.createElement('div');
    caja.className = 'subida-fondo';
    caja.innerHTML = '<span class="subida-giro"></span><span><b>Subiendo comprobante del pago…</b><small>Puede seguir trabajando. No cierre la app.</small></span>';
    document.body.appendChild(caja);
    (async () => {
      try {
        const datos = await imagenJpg(archivo);
        let r;
        try {
          r = await Api.llamar('subirArchivo', { carpeta: CARPETA_PAGOS_VENTAS, nombre: nombre, tipo: 'image/jpeg', datos: datos }, Sesion.actual.token, { segundos: 120 });
        } catch (e) {
          if (e.codigo === 'DATOS' && /Carpeta no permitida/.test(e.message)) throw new Error('el servidor todavía no acepta comprobantes de ventas: actualice Api.gs (2.15)');
          throw e;
        }
        await Sesion.local.guardarDelServidor({ ARCHIVOS: [r.archivo] }, false);
        await Datos.guardar(tabla, { id: id, comprobante_url: r.ruta });
        caja.classList.add('ok');
        caja.innerHTML = '<span>✔</span><span><b>Comprobante guardado</b><small>' + esc(r.ruta.split('/').pop()) + '</small></span>';
        setTimeout(() => caja.remove(), 3500);
      } catch (e) {
        caja.remove();
        App.aviso('No se pudo subir la imagen (' + (e.message || e) + '). El pago sí quedó guardado: use "Subir comprobante" más tarde.', 'error', 10);
      }
    })();
  }
  /** Ventana con la imagen del comprobante. */
  async function verComprobante(ruta, titulo) {
    const a = await Datos.obtener('ARCHIVOS', ruta);
    if (!a || !a.archivo_id) { App.aviso('La imagen todavía no llegó a este equipo. Sincronice e intente de nuevo.', 'info'); return; }
    App.modal({ titulo: titulo || 'Comprobante de pago',
      html: '<div class="comp-grande"><img src="https://lh3.googleusercontent.com/d/' + esc(a.archivo_id) + '" alt="Comprobante"></div>' +
        '<p class="nota" style="text-align:center">' + esc(ruta.split('/').pop()) + ' · <a href="https://drive.google.com/file/d/' + esc(a.archivo_id) + '/view" target="_blank" rel="noopener">Abrir en Drive</a></p>' });
  }
  /** Elegir una imagen y subirla para un pago ya guardado. */
  function pedirComprobante(nombre, tabla, id, alTerminar) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) { subirComprobante(f, nombre, tabla, id); if (alTerminar) setTimeout(alTerminar, 300); } };
    inp.click();
  }
  /** Campo "Comprobante (opcional)" para los formularios de cobro. */
  const campoComprobante = id => '<div class="campo todo comp-campo"><label for="' + id + '">Comprobante del pago <small class="suave">(opcional)</small></label>' +
    '<input type="file" class="entrada" id="' + id + '" accept="image/*">' +
    '<span class="ayuda" id="' + id + 'Ayuda">Foto o captura del pago por QR / transferencia / tarjeta. En efectivo, puede fotografiar el recibo firmado. ' +
    'Se guarda en Drive con el número de la venta y la fecha (necesita internet).</span></div>';

  // ============================================================
  //  COBRO: contado (pago mixto) o crédito (con pago inicial opcional)
  // ============================================================
  /** Fase 12.5.11: un administrador autoriza, en este mismo equipo, una venta a crédito a un cliente "solo al contado". → { permiso, usuario_id } o null */
  function pedirAutorizacion(cliente, total) {
    return new Promise(listo => {
      if (!navigator.onLine || !Sesion.actual.token) {
        App.aviso('Para autorizar el crédito se necesita internet. Cobre al contado o intente más tarde.', 'error', 8);
        return listo(null);
      }
      App.modal({
        titulo: 'Autorizar venta a crédito', cerrable: false,
        html: '<div class="msg msg-aviso"><b>' + esc(cliente.razon_social) + '</b> solo paga al contado. Para venderle a crédito <b>' + bs(total) + '</b>, un administrador escribe aquí su usuario y su clave.</div>' +
          '<div class="form-2">' + campo('auUsuario', 'Usuario del administrador', '', { req: true, attrs: ' maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false"' }) +
          campo('auClave', 'Clave', '', { req: true, tipo: 'password', attrs: ' maxlength="80" autocomplete="new-password"' }) + '</div>' +
          '<p class="nota">La clave no se guarda en este equipo. La autorización vale solo para esta venta y queda registrada.</p><div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Autorizar', clase: 'btn-principal', accion: async m => {
          const usuario = txt($('#auUsuario', m).value), clave = $('#auClave', m).value;
          if (!usuario || !clave) return mensaje(m, 'Escriba el usuario y la clave del administrador.');
          try {
            const r = await Api.llamar('autorizarCredito', { usuario: usuario, clave: clave, cliente_id: cliente.id, total: total }, Sesion.actual.token, { segundos: 60 });
            App.aviso('Crédito autorizado por ' + r.nombre, 'ok');
            listo({ permiso: r.permiso, usuario_id: r.usuario_id });
            return true;
          } catch (e) {
            $('#auClave', m).value = '';
            return mensaje(m, e.codigo === 'ACCION' ? 'Falta actualizar el Apps Script (versión 2.31.0) para autorizar créditos.' : (e.message || String(e)));
          }
        } }]
      });
    });
  }

  async function formCobro(op) {
    const metodos = await metodosPago();
    const caja = await cajaAbierta(op.suc.id);
    const diasCred = op.cliente && n0(op.cliente.plazo_pago_dias) > 0 ? n0(op.cliente.plazo_pago_dias) : (parseInt(await Datos.config('dias_credito_venta', '30'), 10) || 30);
    const deuda = op.cliente ? await deudaCliente(op.cliente.id) : 0;
    const limite = op.cliente ? n0(op.cliente.limite_credito) : 0;
    const vencida = op.cliente ? await deudaVencida(op.cliente.id) : null;
    return new Promise(listo => {
      let tipo = 'CONTADO';
      let pagos = [{ metodo: 'EFECTIVO', monto: op.total, ref: '' }];
      const f = App.modal({
        titulo: 'Cobrar' + (op.numero ? ' nota ' + String(op.numero).split('-').pop() : ''), cerrable: false,
        html: '<div class="cb-total"><span>Total a cobrar</span><b>' + bs(op.total) + '</b></div>' +
          '<div class="checks dos"><label class="check"><input type="radio" name="cbTipo" value="CONTADO" checked><span><b>Contado</b><small>Paga todo ahora. Puede combinar efectivo, QR, transferencia y tarjeta.</small></span></label>' +
          '<label class="check' + (op.cliente ? '' : ' deshabilitado') + '"><input type="radio" name="cbTipo" value="CREDITO"' + (op.cliente ? '' : ' disabled') + '><span><b>Crédito</b><small>' +
          (op.cliente ? 'Queda como deuda de ' + esc(op.cliente.razon_social) + (deuda > 0 ? ' (ya debe ' + bs(deuda) + ')' : '') + '.' : 'Para vender a crédito elija un cliente registrado.') + '</small></span></label></div>' +
          '<div id="cbCredito" class="oculto">' + (soloContado(op.cliente) ? '<div class="msg msg-aviso"><b>Este cliente solo paga al contado.</b> ' +
            (esAdmin() ? 'Usted es administrador: puede darle crédito en esta venta.' : 'Al guardar a crédito se pedirá la autorización de un administrador.') + '</div>' : '') +
          (vencida ? '<div class="msg msg-error">⚠ <b>El cliente tiene deuda vencida: ' + bs(vencida.monto) + '</b> (hace ' + vencida.dias + ' día(s)). Se puede vender igual.</div>' : '') + '<div class="form-2">' + campo('cbVence', 'Vence el', sumarDias(hoy(), diasCred), { tipo: 'date', ayuda: 'Plazo: ' + diasCred + ' día(s).' }) + '</div><div id="cbLimite"></div></div>' +
          '<h3 class="sub-titulo" id="cbTit">Pagos</h3>' +
          '<div class="cb-modo" id="cbModo"><button type="button" class="btn btn-borde" data-modo="1">Un solo método</button>' +
          '<button type="button" class="btn btn-borde" data-modo="2">Dos métodos <small>(ej. Efectivo + QR)</small></button></div><div id="cbPagos"></div>' +
          '<button type="button" class="btn btn-chico btn-borde" id="cbMas">' + ic('mas') + '<span>Otro método (pago mixto)</span></button>' +
          '<div class="form-2 cb-recibido" id="cbRecCampo">' + campoNum('cbRecibido', 'Efectivo recibido (para calcular el cambio)', '', { idAyuda: 'cbCambio', ayuda: '&nbsp;' }) + '</div>' +
          '<div id="cbResumen"></div>' + campoComprobante('cbComp') +
          (caja ? '<p class="nota" style="margin-top:10px">Se registra en la caja <b>' + esc(caja.numero) + '</b> (abierta).</p>'
            : '<div class="msg msg-aviso" style="margin-top:10px">No hay caja abierta en ' + esc(op.suc.nombre) + '. Si hay un pago, al guardar se le pedirá abrirla.</div>') +
          '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Guardar venta', clase: 'btn-principal', accion: m => aceptar(m) }]
      });
      const suma = () => red(pagos.reduce((s, p) => s + n0(p.monto), 0), 2);
      const pintarPagos = () => {
        $('#cbTit', f).textContent = tipo === 'CREDITO' ? 'Pago inicial (opcional)' : 'Pagos';
        $('#cbMas', f).lastChild.textContent = tipo === 'CREDITO' && !pagos.length ? 'Agregar pago inicial' : tipo === 'CREDITO' ? 'Otro método (pago mixto)' : 'Agregar otro método más';
        // Fase 12.5.15: uno o dos métodos, a la vista
        $('#cbModo', f).classList.toggle('oculto', tipo === 'CREDITO');
        $('#cbMas', f).classList.toggle('oculto', tipo === 'CONTADO' && pagos.length < 2);
        $$('#cbModo [data-modo]', f).forEach(b => { const si = (b.dataset.modo === '2') === (pagos.length > 1); b.classList.toggle('btn-azul', si); b.classList.toggle('btn-borde', !si); b.setAttribute('aria-pressed', si); });
        $('#cbPagos', f).innerHTML = pagos.map((p, i) => '<div class="cb-pago" data-i="' + i + '">' + lista('', metodos, p.metodo, ' data-k="metodo" aria-label="Método"') +
          '<input class="entrada num-in" data-k="monto" inputmode="decimal" placeholder="Bs" value="' + esc(fmtNum(p.monto)) + '" aria-label="Monto">' +
          '<input class="entrada cb-ref" data-k="ref" maxlength="60" placeholder="Referencia (opcional)" value="' + esc(p.ref) + '">' +
          '<button type="button" class="btn btn-icono" data-quitar-pago="' + i + '" title="Quitar" aria-label="Quitar"' + (tipo === 'CONTADO' && pagos.length === 1 ? ' disabled' : '') + '>' + icoX('quitar') + '</button></div>').join('') ||
          '<p class="nota">Sin pago inicial: todo el total queda como deuda.</p>';
        resumen();
      };
      const resumen = () => {
        const s = suma();
        const hayQr = pagos.some(p => ['QR', 'TRANSFERENCIA', 'TARJETA'].indexOf(p.metodo) >= 0 && n0(p.monto) > 0);
        $('.comp-campo', f).classList.toggle('resaltado', hayQr);
        const ef = red(pagos.filter(p => p.metodo === 'EFECTIVO').reduce((x, p) => x + n0(p.monto), 0), 2);
        $('#cbRecCampo', f).classList.toggle('oculto', !(ef > 0));
        const rec = num($('#cbRecibido', f).value);
        $('#cbCambio', f).innerHTML = rec !== null && ef > 0 ? (rec >= ef ? 'Cambio: <b>' + bs(red(rec - ef, 2)) + '</b>' : '<span class="txt-rojo">Falta ' + bs(red(ef - rec, 2)) + ' de efectivo</span>') : '&nbsp;';
        let h;
        if (tipo === 'CONTADO') {
          const dif = red(op.total - s, 2);
          h = '<div class="cb-res ' + (Math.abs(dif) < 0.005 ? 'ok' : 'mal') + '">Pagos: <b>' + bs(s) + '</b> · ' +
            (Math.abs(dif) < 0.005 ? 'completo ✔' : dif > 0 ? 'falta <b>' + bs(dif) + '</b>' : 'sobra <b>' + bs(-dif) + '</b>') + '</div>';
        } else {
          const saldo = red(op.total - s, 2);
          h = '<div class="cb-res">Pago inicial <b>' + bs(s) + '</b> · queda debiendo <b>' + bs(Math.max(saldo, 0)) + '</b></div>';
          const nueva = red(deuda + Math.max(saldo, 0), 2);
          $('#cbLimite', f).innerHTML = limite > 0 && nueva > limite + 0.005
            ? '<div class="msg msg-aviso"><b>Supera el límite de crédito.</b> Deuda total quedaría en ' + bs(nueva) + ' (límite ' + bs(limite) + '). Se puede vender igual; se avisará al administrador.</div>'
            : (limite > 0 ? '<p class="nota">Deuda total quedaría en ' + bs(nueva) + ' de un límite de ' + bs(limite) + '.</p>' : '');
        }
        $('#cbResumen', f).innerHTML = h;
      };
      f.addEventListener('change', ev => {
        if (ev.target.name === 'cbTipo') {
          tipo = ev.target.value;
          $('#cbCredito', f).classList.toggle('oculto', tipo !== 'CREDITO');
          if (tipo === 'CREDITO') pagos = pagos.filter(p => n0(p.monto) > 0 && n0(p.monto) < op.total - 0.005);
          else if (!pagos.length || suma() < 0.005) pagos = [{ metodo: 'EFECTIVO', monto: op.total, ref: '' }];
          pintarPagos();
          return;
        }
        const fila = ev.target.closest('.cb-pago');
        if (fila && ev.target.dataset.k === 'metodo') { pagos[Number(fila.dataset.i)].metodo = ev.target.value; resumen(); }
      });
      f.addEventListener('input', ev => {
        const fila = ev.target.closest('.cb-pago');
        if (fila && ev.target.dataset.k) {
          const p = pagos[Number(fila.dataset.i)];
          if (ev.target.dataset.k === 'monto') {
            p.monto = ev.target.value;
            if (tipo === 'CONTADO' && pagos.length === 2) {   // Fase 12.5.15: el otro método se calcula solo
              const k = 1 - Number(fila.dataset.i), v = num(p.monto);
              pagos[k].monto = v > 0 && v < op.total - 0.005 ? red(op.total - v, 2) : '';
              $('.cb-pago[data-i="' + k + '"] [data-k="monto"]', f).value = fmtNum(pagos[k].monto);
            }
          } else if (ev.target.dataset.k === 'ref') p.ref = ev.target.value;
        }
        resumen();
      });
      f.addEventListener('click', ev => {
        const mo = ev.target.closest('[data-modo]');   // Fase 12.5.15
        if (mo) {
          if (mo.dataset.modo === '1') { if (pagos.length !== 1) pagos = [{ metodo: pagos.length ? pagos[0].metodo : 'EFECTIVO', monto: op.total, ref: pagos.length ? pagos[0].ref : '' }]; pintarPagos(); return; }
          if (pagos.length < 2) {
            const m1 = pagos.length ? pagos[0].metodo : 'EFECTIVO';
            const m2 = m1 !== 'QR' && metodos.some(x => x[0] === 'QR') ? 'QR' : (metodos.find(x => x[0] !== m1) || metodos[0])[0];
            pagos = [{ metodo: m1, monto: '', ref: pagos.length ? pagos[0].ref : '' }, { metodo: m2, monto: '', ref: '' }];
          }
          pintarPagos();
          $('#cbPagos [data-k="monto"]', f).focus();
          return;
        }
        const q = ev.target.closest('[data-quitar-pago]');
        if (!q) return;
        pagos.splice(Number(q.dataset.quitarPago), 1);
        if (tipo === 'CONTADO' && pagos.length === 1) pagos[0].monto = op.total;
        pintarPagos();
      });
      $('#cbMas', f).onclick = () => {
        const resto = red(op.total - suma(), 2);
        const usados = pagos.map(p => p.metodo);
        const libre = (metodos.find(m => usados.indexOf(m[0]) < 0) || metodos[0])[0];
        pagos.push({ metodo: libre, monto: resto > 0 ? resto : '', ref: '' });
        pintarPagos();
        const ins = $$('#cbPagos [data-k="monto"]', f);
        if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); }
      };
      pintarPagos();

      async function aceptar(m) {
        try {
          for (const p of pagos) {
            if (num(p.monto) === null || !(num(p.monto) > 0)) return mensaje(m, 'Escriba el monto de cada pago (o quite la fila).');
          }
          const s = suma();
          if (tipo === 'CONTADO' && Math.abs(s - op.total) > 0.005) return mensaje(m, 'La suma de los pagos (' + bs(s) + ') debe ser igual al total (' + bs(op.total) + ').');
          let vence = '';
          if (tipo === 'CREDITO') {
            if (s >= op.total - 0.005) return mensaje(m, 'El pago inicial cubre todo el total: elija Contado.');
            vence = $('#cbVence', m).value;
            if (!vence || vence < hoy()) return mensaje(m, 'La fecha de vencimiento debe ser hoy o después.');
          }
          const ef = red(pagos.filter(p => p.metodo === 'EFECTIVO').reduce((x, p) => x + n0(p.monto), 0), 2);
          const rec = num($('#cbRecibido', m).value);
          if (rec !== null && ef > 0 && rec < ef - 0.005) return mensaje(m, 'El efectivo recibido (' + bs(rec) + ') es menor al pago en efectivo (' + bs(ef) + ').');
          let cajaUsar = caja;
          if (s > 0 && !cajaUsar) {
            cajaUsar = await abrirCaja(op.suc);
            if (!cajaUsar) return mensaje(m, 'Para registrar el pago hay que abrir la caja de la sucursal.');
          }
          let aut = null;
          if (tipo === 'CREDITO' && soloContado(op.cliente)) {
            aut = esAdmin() ? { permiso: '', usuario_id: Sesion.actual.usuario_id } : await pedirAutorizacion(op.cliente, op.total);
            if (!aut) return mensaje(m, 'Sin autorización no se puede guardar a crédito. Elija Contado o pida la autorización.');
          }
          listo({ credito: { credito_permiso: aut ? aut.permiso : '', credito_autorizado_por: aut ? aut.usuario_id : '' }, tipo: tipo, pagos: pagos.map(p => ({ metodo: p.metodo, monto: red(n0(p.monto), 2), referencia: txt(p.ref) })), pagado: s, vence: vence,
            caja: cajaUsar, cambio: rec !== null && ef > 0 ? red(rec - ef, 2) : 0, archivo: ($('#cbComp', m).files || [])[0] || null });
          return true;
        } catch (e) { return mensaje(m, e.message || String(e)); }
      }
    });
  }

  // ============================================================
  //  VER COTIZACIÓN / NOTA DE VENTA
  // ============================================================
  function estadoCot(x) {
    if (anulado(x)) return x.reemplazada_por_id ? 'REEMPLAZADA' : 'ANULADA';
    if (x.estado === 'CONVERTIDA') return 'VENDIDA';
    if (x.fecha_vencimiento && String(x.fecha_vencimiento).slice(0, 10) < hoy()) return 'VENCIDA';
    return 'VIGENTE';
  }
  const ETQ_COT = { VIGENTE: '<span class="etiqueta verde">Vigente</span>', VENCIDA: '<span class="etiqueta amarilla">Vencida</span>',
    VENDIDA: '<span class="etiqueta naranja">Vendida</span>', ANULADA: '<span class="etiqueta roja">Anulada</span>', REEMPLAZADA: '<span class="etiqueta">Reemplazada</span>' };
  function etiquetaVenta(v, saldo) {
    // Fase 9: devoluciones de la nota
    const dev = !anulado(v) && v.devolucion === 'TOTAL' ? ' <span class="etiqueta morada">Devuelta</span>' :
      !anulado(v) && v.devolucion === 'PARCIAL' ? ' <span class="etiqueta">Devuelta en parte</span>' : '';
    return etiquetaVentaBase(v, saldo) + dev + (porAprobar(v) ? ' <span class="etiqueta morada">Por aprobar</span>' +
      (v.descuento_revisar === 'SI' ? ' <span class="etiqueta roja">Descuento a revisar</span>' : '') : '');
  }
  function etiquetaVentaBase(v, saldo) {
    if (anulado(v)) return '<span class="etiqueta roja">Anulada</span>';
    if (porCobrar(v)) return '<span class="etiqueta naranja">Por cobrar · en caja</span>';
    if (v.tipo_venta === 'CREDITO') return saldo > 0.005 ? '<span class="etiqueta amarilla">Crédito · debe ' + bs(saldo) + '</span>' : '<span class="etiqueta verde">Crédito pagado</span>';
    return '<span class="etiqueta verde">Contado</span>';
  }

  /** Todo lo necesario para mostrar o imprimir un documento. */
  async function datosDocumento(tipo, id) {
    const esCot = tipo === 'COT';
    const doc = await Datos.obtener(esCot ? 'COTIZACIONES' : 'VENTAS', id);
    if (!doc) throw new Error('No se encontró el documento (sincronice e intente de nuevo).');
    const det = (await Datos.listar(esCot ? 'COTIZACIONES_DETALLE' : 'VENTAS_DETALLE', d => mismo(d[esCot ? 'cotizacion_id' : 'venta_id'], id)))
      .sort((a, b) => n0(a.orden) - n0(b.orden));
    const suc = await Datos.obtener('SUCURSALES', doc.sucursal_id) || {};
    const empresa = await Datos.obtener('EMPRESAS', doc.empresa_id || suc.empresa_id) || {};
    const nomUsu = await nombresUsuarios();
    const cliente = doc.cliente_id ? await Datos.obtener('CLIENTES', doc.cliente_id) : null;
    const metodos = await metodosPago();
    let pagos = [], abonos = [], saldo = 0;
    if (!esCot) {
      pagos = await Datos.listar('VENTAS_PAGOS', p => mismo(p.venta_id, id));
      const ab = await abonosPorVenta();
      saldo = saldoVenta(doc, ab);
      const dets = await Datos.listar('PAGOS_CLIENTES_DETALLE', d => mismo(d.venta_id, id));
      for (const d of dets) {
        const p = await Datos.obtener('PAGOS_CLIENTES', d.pago_id);
        if (p) abonos.push({ pago: p, monto: n0(d.monto_aplicado) });
      }
      abonos.sort((a, b) => String(a.pago.fecha).localeCompare(String(b.pago.fecha)));
    }
    return { tipo: tipo, doc: doc, det: det, suc: suc, empresa: empresa, vendedor: nomUsu(doc.creado_por), nomUsu: nomUsu, cliente: cliente,
      pagos: pagos, abonos: abonos, saldo: saldo, metodos: metodos };
  }

  async function verDocumento(tipo, id, op) {
    op = op || {};
    let d;
    try { d = await datosDocumento(tipo, id); } catch (e) { App.aviso(e.message, 'error'); return; }
    const esCot = tipo === 'COT', doc = d.doc;
    const estado = esCot ? estadoCot(doc) : '';
    let ligado = null;
    if (esCot && doc.venta_id) ligado = await Datos.obtener('VENTAS', doc.venta_id);
    if (esCot && doc.reemplazada_por_id) ligado = await Datos.obtener('COTIZACIONES', doc.reemplazada_por_id);
    if (!esCot && doc.cotizacion_id) ligado = await Datos.obtener('COTIZACIONES', doc.cotizacion_id);
    const vence = esCot && doc.fecha_vencimiento ? diasHasta(doc.fecha_vencimiento) : null;
    const devHtml = !esCot && window.F9 ? await F9.htmlDevolucionesVenta(doc.id) : '';   // Fase 9

    const html = '<div class="doc-cabeza"><b>' + esc(d.empresa.nombre || '') + ' · ' + esc(d.suc.nombre || '') + '</b><span>' +
      (esCot ? 'Cotización' : 'Nota de venta') + ' · ' + esc(doc.cliente_nombre || 'Cliente general') + '</span></div>' +
      (op.cambio > 0 ? '<div class="msg msg-ok cb-cambio">Cambio para el cliente: <b>' + bs(op.cambio) + '</b></div>' : '') +
      (!esCot && porCobrar(doc) ? '<div class="msg msg-aviso"><b>Por cobrar.</b> La nota se envió a caja: ' + (cobraVentas() ? 'cóbrela con el botón <b>Cobrar</b>.' : 'el cajero la cobra (no descuenta stock hasta que se cobre).') + '</div>' : '') +
      (!esCot && porAprobar(doc) ? '<div class="msg msg-aviso"><b>Por aprobar.</b> ' + (doc.cobrado_por || doc.creado_por ? 'La cobró <b>' + esc(d.nomUsu(doc.cobrado_por || doc.creado_por)) + '</b>. ' : '') +
        (doc.descuento_revisar === 'SI' ? '<b class="txt-rojo">Descuento a revisar: ' + fmt(n0(doc.descuento_pct), 2) + ' % (' + bs(doc.descuento_monto) + ')</b>, mayor al máximo de quien la hizo. ' : '') +
        (puedeAprobar(doc) ? 'Revise y apruébela, o anúlela si algo está mal.' : doc.descuento_revisar === 'SI' && esCajero() ? 'La aprueba un administrador.' : 'Un administrador la revisará.') + '</div>' : '') +
      (!esCot && doc.credito_autorizado_por === 'SIN_AUTORIZAR' && !anulado(doc) ? '<div class="msg msg-error"><b>Crédito sin autorización:</b> el cliente solo paga al contado. La aprueba un administrador.</div>'
        : !esCot && doc.credito_autorizado_por ? '<p class="nota">Crédito autorizado por <b>' + esc(d.nomUsu(doc.credito_autorizado_por)) + '</b> (cliente solo al contado).</p>' : '') +
      (!esCot && doc.aprobacion === 'APROBADA' ? '<p class="nota">Aprobada por <b>' + esc(d.nomUsu(doc.aprobado_por)) + '</b>' + (doc.aprobado_en ? ' el ' + esc(U.fechaCorta(doc.aprobado_en)) : '') + '.</p>' : '') +
      (!esCot && doc.vencimiento_original ? '<p class="nota"><span class="etiqueta naranja">Plazo ampliado</span> Vencía el ' + fechaCorta(doc.vencimiento_original) +
        (doc.plazo_motivo ? ' · ' + esc(doc.plazo_motivo) : '') + '.</p>' : '') +
      (!esCot && doc.cobrado_por && !porCobrar(doc) ? '<p class="nota">Cobró: <b>' + esc(d.nomUsu(doc.cobrado_por)) + '</b>' + (doc.cobrado_en ? ' el ' + esc(U.fechaCorta(doc.cobrado_en)) : '') + '.</p>' : '') +
      (anulado(doc) ? '<div class="msg msg-error"><b>Anulada</b> el ' + fechaCorta(doc.anulado_en) + ' por ' + esc(d.nomUsu(doc.anulado_por)) + ': ' + esc(doc.motivo_anulacion) + '</div>' : '') +
      (esCot && estado === 'VENDIDA' && ligado ? '<div class="msg msg-ok">Se convirtió en la nota de venta <b>' + esc(ligado.numero) + '</b>.</div>' : '') +
      (esCot && estado === 'REEMPLAZADA' && ligado ? '<div class="msg msg-info">Fue reemplazada por la cotización <b>' + esc(ligado.numero) + '</b>.</div>' : '') +
      (!esCot && ligado ? '<p class="nota">Viene de la cotización <b>' + esc(ligado.numero) + '</b>.</p>' : '') +
      '<div class="rejilla" style="margin-bottom:12px"><div class="tarjeta">' +
      '<div class="dato"><span>Número</span><b class="mono">' + esc(doc.numero) + '</b></div>' +
      '<div class="dato"><span>Fecha</span><b>' + esc(U.fechaCorta(doc.fecha)) + '</b></div>' +
      '<div class="dato"><span>Cliente</span><b>' + esc(doc.cliente_nombre || 'Cliente general') + (doc.cliente_id ? '' : ' <small class="suave">(no registrado)</small>') + '</b></div>' +
      (doc.cliente_nit ? '<div class="dato"><span>NIT / CI</span><b>' + esc(doc.cliente_nit) + '</b></div>' : '') +
      '<div class="dato"><span>Atendió</span><b>' + esc(d.vendedor) + '</b></div></div>' +
      '<div class="tarjeta">' +
      (esCot ? '<div class="dato"><span>Estado</span><b>' + ETQ_COT[estado] + '</b></div>' +
        '<div class="dato"><span>Válida hasta</span><b>' + fechaCorta(doc.fecha_vencimiento) + (estado === 'VIGENTE' && vence !== null ? ' <small class="suave">(' + (vence === 0 ? 'vence hoy' : 'faltan ' + vence + ' día(s)') + ')</small>' : '') + '</b></div>'
        : '<div class="dato"><span>Estado</span><b>' + etiquetaVenta(doc, d.saldo) + '</b></div>' +
          (doc.tipo_venta === 'CREDITO' ? '<div class="dato"><span>Vence</span><b>' + fechaCorta(doc.fecha_vencimiento) + '</b></div>' +
            '<div class="dato"><span>Pagado</span><b>' + bs(red(n0(doc.total) - d.saldo, 2)) + '</b></div>' +
            '<div class="dato"><span>Saldo</span><b class="' + (d.saldo > 0.005 ? 'txt-rojo' : 'txt-verde') + '">' + bs(d.saldo) + '</b></div>' : '')) +
      '<div class="dato"><span>Subtotal</span><b>' + bs(doc.subtotal) + '</b></div>' +
      (n0(doc.descuento_monto) ? '<div class="dato"><span>Descuento</span><b>− ' + bs(doc.descuento_monto) + ' (' + fmt(n0(doc.descuento_pct), 2) + ' %)</b></div>' : '') +
      '<div class="dato"><span>Total</span><b class="cifra-doc">' + bs(doc.total) + '</b></div></div></div>' +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Producto</th><th class="num">Cantidad</th><th class="num">Precio</th><th class="num">Extra</th><th class="num">Subtotal</th></tr></thead><tbody>' +
      d.det.map((x, i) => '<tr><td>' + (i + 1) + '</td><td><b>' + esc(x.descripcion) + '</b><span class="sub">' + esc(x.codigo || '') +
        (x.tipo_item === 'LIBRE' ? ' · no registrado' : x.tipo_item === 'PEDIDO' ? ' · conseguido para este documento' : '') +
        (x.tipo_precio && x.tipo_precio !== 'MANUAL' ? ' · ' + esc(nombreTipoP(x.tipo_precio)) : x.tipo_precio === 'MANUAL' ? ' · precio manual' : '') + '</span>' +
        (x.extra_descripcion ? '<span class="sub">Comentario: ' + esc(x.extra_descripcion) + '</span>' : '') + '</td>' +
        '<td class="num">' + fmt(x.cantidad) + ' ' + esc(x.presentacion === 'UNIDAD' || !x.presentacion ? (x.unidad || '') : NOMBRE_PRES[x.presentacion].toLowerCase() + '(s)') +
        (n0(x.factor) > 1 ? '<span class="sub">= ' + fmt(x.cantidad_unidades) + ' ' + esc(x.unidad || '') + '</span>' : '') + '</td>' +
        '<td class="num">' + bs(x.precio_unitario) + (window.F122 ? F122.cuHtml(x) : '') + '</td><td class="num">' + (n0(x.precio_extra) ? bs(x.precio_extra) : '—') + '</td><td class="num"><b>' + bs(x.subtotal) + '</b></td></tr>').join('') +
      '</tbody></table></div>' +
      (doc.comentario ? '<p class="nota" style="margin-top:10px"><b>Comentario (<span class="dv-sale">SALE</span> en el PDF):</b> ' + esc(doc.comentario) + '</p>' : '') +
      (doc.observacion ? '<p class="nota"><b>Observación interna (<span class="dv-nosale">NO SALE</span> en el PDF):</b> ' + esc(doc.observacion) + '</p>' : '') +
      (!esCot && d.pagos.length ? '<h3 class="sub-titulo">Pagos al vender</h3><div class="tabla-env"><table class="tabla compacta"><tbody>' +
        d.pagos.map(p => '<tr><td>' + esc(nombreMetodo(d.metodos, p.metodo_pago)) + (p.referencia ? '<span class="sub">' + esc(p.referencia) + '</span>' : '') + '</td><td class="num">' + bs(p.monto) + '</td></tr>').join('') +
        '</tbody></table></div>' : '') +
      (!esCot && d.abonos.length ? '<h3 class="sub-titulo">Abonos</h3><div class="tabla-env"><table class="tabla compacta"><tbody>' +
        d.abonos.map(a => '<tr' + (anulado(a.pago) ? ' class="inactivo"' : '') + '><td class="mono">' + esc(a.pago.numero) + '</td><td>' + fechaCorta(a.pago.fecha) + '</td><td>' +
          esc(nombreMetodo(d.metodos, a.pago.metodo_pago)) + '</td><td class="num">' + bs(a.monto) + (anulado(a.pago) ? ' <span class="etiqueta roja">Anulado</span>' : '') + '</td></tr>').join('') +
        '</tbody></table></div>' : '') +
      devHtml +
      '<label class="check chico" style="margin-top:12px"><input type="checkbox" id="vImg"' + (prefImagenes() ? ' checked' : '') + '><span>Incluir las imágenes de los productos en el PDF</span></label>';

    const botones = [{ t: 'Enviar PDF', clase: 'btn-principal', accion: m => { const img = $('#vImg', m).checked; guardarPrefImagenes(img); PDFDoc.documento(tipo, id, img); return false; } },
      { t: 'Imprimir', clase: 'btn-azul', accion: m => { const img = $('#vImg', m).checked; guardarPrefImagenes(img); imprimirDocumento(tipo, id, img); return false; } },
      { t: 'Ticket', clase: 'btn-borde', accion: () => { ticketDocumento(tipo, id); return false; } },
      { t: 'WhatsApp', clase: 'btn-borde', accion: () => { whatsappDocumento(tipo, id); return false; } }];
    // Fase 7.3: comprobante del pago (imagen)
    if (!esCot && doc.comprobante_url) botones.push({ t: 'Ver comprobante', clase: 'btn-borde', accion: () => { verComprobante(doc.comprobante_url, 'Comprobante · ' + doc.numero); return false; } });
    else if (!esCot && !anulado(doc) && !porCobrar(doc) && d.pagos.length && puedeCobrar()) {
      botones.push({ t: 'Subir comprobante', clase: 'btn-borde', accion: () => { pedirComprobante(nombreComprobante(doc.numero, (d.pagos[0] || {}).creado_en || doc.cobrado_en || doc.fecha), 'VENTAS', doc.id); return false; } });
    }
    const a = await F6.alcance();
    const suc = a.sucursales.find(s => mismo(s.id, doc.sucursal_id));
    if (esCot && (estado === 'VIGENTE' || estado === 'VENCIDA') && suc) {
      botones.push({ t: 'Editar', clase: 'btn-borde', accion: () => { editorDocumento({ tipo: 'COT', suc: suc, base: doc, detalle: d.det, modo: 'EDITAR' }); } });
      botones.push({ t: 'Anular', clase: 'btn-peligro', accion: async () => {
        const r = await pedirMotivo('Anular cotización ' + doc.numero, 'La cotización queda anulada (no se borra).');
        if (!r) return false;
        await Datos.anular('COTIZACIONES', doc.id, r.motivo);
        App.aviso('Cotización ' + doc.numero + ' anulada', 'ok');
        refrescarPantalla();
      } });
      botones.push({ t: 'Convertir en venta', clase: 'btn-principal', accion: () => { editorDocumento({ tipo: 'VENTA', suc: suc, base: doc, detalle: d.det, modo: 'CONVERTIR' }); } });
    }
    if (!esCot && porCobrar(doc)) {
      botones.push({ t: 'Anular nota', clase: 'btn-peligro', accion: () => anularNota(doc) });
      if (cobraVentas()) botones.push({ t: 'Cobrar', clase: 'btn-principal', accion: () => { cobrarNota(doc); } });
    } else if (!esCot && !anulado(doc)) {
      if (d.saldo > 0.005 && d.cliente && puedeCobrar()) botones.push({ t: 'Cobrar saldo', clase: 'btn-borde', accion: () => { formAbono({ cliente: d.cliente, ventas: [doc] }); } });
      if (doc.tipo_venta === 'CREDITO' && d.saldo > 0.005 && esAdmin()) botones.push({ t: 'Ampliar plazo', clase: 'btn-borde', accion: () => { ampliarPlazo(doc); return false; } });
      const cajaDoc = doc.caja_id ? await Datos.obtener('CAJAS', doc.caja_id) : null;
      if (esAdmin() || (esCajero() && cajaDoc && cajaDoc.estado === 'ABIERTA')) botones.push({ t: 'Anular nota de venta', clase: 'btn-peligro', accion: () => anularVenta(doc) });
      if (porAprobar(doc) && puedeAprobar(doc)) botones.push({ t: 'Aprobar', clase: 'btn-principal', accion: async () => { await aprobarVentas([doc]); } });
      // Fase 9: devolución de productos (solo administradores)
      if (esAdmin() && window.F9 && doc.devolucion !== 'TOTAL') botones.push({ t: 'Devolver productos', clase: 'btn-borde', accion: () => { F9.formDevolucion({ ventaId: doc.id }); } });
    }
    botones.push({ t: 'Cerrar', clase: (esCot && estado === 'VIGENTE') || (porCobrar(doc) && cobraVentas()) || (porAprobar(doc) && puedeAprobar(doc)) ? 'btn-borde' : 'btn-principal' });
    modalAncho({ titulo: (esCot ? 'Cotización ' : 'Nota de venta ') + doc.numero, html: html, botones: botones });
  }

  /** Fase 7.2: el cajero (o un administrador) cobra una nota POR COBRAR: pagos, caja y salida de stock. */
  async function cobrarNota(v) {
    if (!cobraVentas()) { App.aviso('Las notas las cobra el cajero.', 'error'); return false; }
    const actual = await Datos.obtener('VENTAS', v.id);
    if (!porCobrar(actual)) { App.aviso('La nota ' + v.numero + ' ya fue cobrada o anulada. Sincronice.', 'info'); refrescarPantalla(); return false; }
    v = actual;
    const suc = await Datos.obtener('SUCURSALES', v.sucursal_id);
    if (!suc) { App.aviso('No se encontró la sucursal de la nota.', 'error'); return false; }
    const det = await Datos.listar('VENTAS_DETALLE', x => mismo(x.venta_id, v.id));
    const cliente = v.cliente_id ? await Datos.obtener('CLIENTES', v.cliente_id) : null;
    const stock = await Catalogo.stocks(suc.id);
    const porProd = new Map();
    det.forEach(x => { if (x.producto_id && x.tipo_item === 'SUCURSAL') porProd.set(String(x.producto_id), { x: x, u: ((porProd.get(String(x.producto_id)) || {}).u || 0) + n0(x.cantidad_unidades) }); });
    const faltan = [];
    porProd.forEach((o, pid) => { const hay = stock.get(pid) || 0; if (o.u > hay + 1e-4) faltan.push(o.x.descripcion + ' (hay ' + fmt(hay) + ', se venden ' + fmt(o.u) + ')'); });
    if (faltan.length && !(await App.confirmar('Stock insuficiente', 'No alcanza el stock de: ' + faltan.join('; ') +
      '. El stock quedará negativo y se avisará al administrador. ¿Cobrar igual?', 'Cobrar igual'))) return false;
    const cobro = await formCobro({ total: n0(v.total), cliente: cliente, suc: suc, numero: v.numero });
    if (!cobro) return false;
    const fecha = U.ahoraISO();
    const cajaId = cobro.caja ? cobro.caja.id : '';
    const regs = [{ tabla: 'VENTAS', fila: { id: v.id, estado: 'ACTIVO', tipo_venta: cobro.tipo, caja_id: cajaId,
      fecha_vencimiento: cobro.tipo === 'CREDITO' ? cobro.vence : '', pagado_inicial: cobro.pagado, cobrado_por: Sesion.actual.usuario_id, cobrado_en: fecha,
      credito_permiso: cobro.credito.credito_permiso, credito_autorizado_por: cobro.credito.credito_autorizado_por,
      aprobacion: rol() === VEN || v.descuento_revisar === 'SI' ? POR_APROBAR : '' } }];
    det.forEach(x => {
      const und = n0(x.cantidad_unidades);
      if (!x.producto_id || x.tipo_item !== 'SUCURSAL' || !(und > 0)) return;
      regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: fecha, empresa_id: v.empresa_id || suc.empresa_id, sucursal_id: v.sucursal_id, producto_id: x.producto_id,
        tipo: 'VENTA', cantidad: red(-und, 6), costo_unitario: '', precio_unitario: red(n0(x.subtotal) / und, 4), documento_tipo: 'VENTA', documento_id: v.id,
        documento_numero: v.numero, detalle_id: x.id, anula_movimiento_id: '', observacion: v.cliente_nombre || '' } });
    });
    cobro.pagos.forEach(p => regs.push({ tabla: 'VENTAS_PAGOS', fila: { id: U.uuid(), venta_id: v.id, caja_id: cajaId, metodo_pago: p.metodo, monto: p.monto, referencia: p.referencia } }));
    await Datos.guardarVarios(regs);
    subirComprobante(cobro.archivo, nombreComprobante(v.numero, fecha), 'VENTAS', v.id);
    App.aviso('Nota ' + v.numero + ' cobrada' + (cobro.cambio > 0 ? ' · Cambio: ' + bs(cobro.cambio) : ''), 'ok', 7);
    refrescarPantalla();
    setTimeout(() => verDocumento('VENTA', v.id, { cambio: cobro.cambio }), 60);
    return true;
  }

  /** Fase 7.2: anular una nota que todavía no se cobró (vendedor, cajero o administrador). No hay stock ni dinero que devolver. */
  async function anularNota(v) {
    const r = await pedirMotivo('Anular nota ' + v.numero, 'La nota todavía no se cobró: no hay stock ni dinero que devolver. No se borra.' +
      (v.cotizacion_id ? ' La cotización de origen vuelve a quedar vigente.' : ''));
    if (!r) return false;
    const actual = await Datos.obtener('VENTAS', v.id);
    if (!porCobrar(actual)) { App.aviso('La nota ya fue cobrada o anulada. Si ya se cobró, solo un administrador puede anularla.', 'error', 7); refrescarPantalla(); return false; }
    const regs = [{ tabla: 'VENTAS', fila: { id: v.id, estado: 'ANULADO', motivo_anulacion: r.motivo, anulado_por: Sesion.actual.usuario_id, anulado_en: U.ahoraISO() } }];
    if (v.cotizacion_id) regs.push({ tabla: 'COTIZACIONES', fila: { id: v.cotizacion_id, estado: 'ACTIVO', venta_id: '' } });
    await Datos.guardarVarios(regs);
    App.aviso('Nota ' + v.numero + ' anulada', 'ok');
    refrescarPantalla();
    return true;
  }

  /** Fase 7.7: aprobar ventas (las que cobró un vendedor o con descuento a revisar). */
  async function aprobarVentas(lista0) {
    const lista = lista0.filter(v => porAprobar(v) && puedeAprobar(v));
    if (!lista.length) { App.aviso('No hay ventas que usted pueda aprobar.', 'info'); return false; }
    if (lista.length > 1 && !(await App.confirmar('Aprobar ventas', '¿Aprobar ' + lista.length + ' venta(s) por ' +
      bs(red(lista.reduce((s, x) => s + n0(x.total), 0), 2)) + '?', 'Aprobar'))) return false;
    const ahora = U.ahoraISO();
    await Datos.guardarVarios(lista.map(v => ({ tabla: 'VENTAS', fila: { id: v.id, aprobacion: 'APROBADA', aprobado_por: Sesion.actual.usuario_id, aprobado_en: ahora } })));
    App.aviso(lista.length === 1 ? 'Venta ' + lista[0].numero + ' aprobada' : lista.length + ' ventas aprobadas', 'ok');
    refrescarPantalla();
    return true;
  }

  /** Fase 7.7: ampliar el plazo de una venta a crédito (administradores, con motivo; se guarda la fecha original). */
  function ampliarPlazo(v) {
    const actual = String(v.fecha_vencimiento || hoy()).slice(0, 10);
    App.modal({
      titulo: 'Ampliar plazo · ' + v.numero,
      html: '<p class="nota">Vence el <b>' + fechaCorta(actual) + '</b>' + (v.vencimiento_original ? ' (originalmente el ' + fechaCorta(v.vencimiento_original) + ')' : '') +
        '. La fecha original queda guardada y la venta muestra "Plazo ampliado".</p><div class="form-2">' +
        campo('apFecha', 'Nueva fecha de vencimiento', sumarDias(actual < hoy() ? hoy() : actual, 7), { tipo: 'date', req: true }) +
        campo('apMotivo', 'Motivo', '', { req: true, clase: 'todo', attrs: ' maxlength="150"', ph: 'Ej. El cliente pidió una semana más' }) + '</div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Ampliar plazo', clase: 'btn-principal', accion: async m => {
        const nueva = $('#apFecha', m).value, motivo = txt($('#apMotivo', m).value);
        if (!nueva || nueva < hoy()) return mensaje(m, 'La nueva fecha debe ser hoy o después.');
        if (nueva <= actual && actual >= hoy()) return mensaje(m, 'La nueva fecha debe ser posterior a la actual (' + fechaCorta(actual) + ').');
        if (motivo.length < 4) return mensaje(m, 'Escriba el motivo (al menos 4 letras).');
        await Datos.guardar('VENTAS', { id: v.id, fecha_vencimiento: nueva, vencimiento_original: v.vencimiento_original || actual, plazo_motivo: motivo });
        App.aviso('Plazo de ' + v.numero + ' ampliado hasta el ' + fechaCorta(nueva), 'ok');
        refrescarPantalla();
        return true;
      } }]
    });
  }

  /** Fase 7.7: cuadro "Ventas por aprobar" (Ventas y Caja). */
  function panelPorAprobar(ventas, nomUsu, sucs) {
    if (!(esAdmin() || esCajero()) || !ventas.length) return '';
    const aprobables = ventas.filter(puedeAprobar);
    return '<div class="tarjeta bloque pa-panel"><h3>' + ico('check') + 'Ventas por aprobar (' + ventas.length + ') · ' + bs(red(ventas.reduce((s, x) => s + n0(x.total), 0), 2)) +
      (aprobables.length > 1 ? ' <button class="btn btn-chico btn-borde" data-acc="aprobarTodas" style="margin-left:auto">Aprobar ' + aprobables.length + '</button>' : '') + '</h3>' +
      '<p class="nota" style="margin:0 0 8px">Ventas que cobró un vendedor o con un descuento mayor al permitido. Ya descontaron stock y el dinero está en caja: revíselas y apruébelas.</p>' +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th>' + (sucs > 1 ? '<th>Sucursal</th>' : '') +
      '<th>Vendió / cobró</th><th class="num">Descuento</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
      ventas.map(x => '<tr class="clic" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(String(x.numero).split('-').pop()) + '</b><span class="sub mono">' + esc(x.numero) + '</span></td>' +
        '<td>' + esc(horaCorta(x.fecha)) + '<span class="sub">' + fechaCorta(x.fecha) + '</span></td><td>' + esc(x.cliente_nombre || 'Cliente general') + '</td>' +
        (sucs > 1 ? '<td>' + esc(x._suc || '') + '</td>' : '') + '<td>' + esc(nomUsu(x.creado_por)) + (x.cobrado_por && !mismo(x.cobrado_por, x.creado_por) ? '<span class="sub">cobró ' + esc(nomUsu(x.cobrado_por)) + '</span>' : '') + '</td>' +
        '<td class="num">' + (n0(x.descuento_monto) ? bs(x.descuento_monto) + '<span class="sub' + (x.descuento_revisar === 'SI' ? ' txt-rojo' : '') + '">' + fmt(n0(x.descuento_pct), 2) + ' %' + (x.descuento_revisar === 'SI' ? ' · a revisar' : '') + '</span>' : '—') + '</td>' +
        '<td class="num"><b>' + bs(x.total) + '</b></td><td class="acc">' + (puedeAprobar(x) ? '<button class="btn btn-chico btn-principal" data-acc="aprobar" data-id="' + esc(x.id) + '">Aprobar</button>'
          : '<span class="suave">La aprueba un administrador</span>') + '</td></tr>').join('') + '</tbody></table></div></div>';
  }

  /** Fase 7.2: cuadro "Notas por cobrar" (Ventas y Caja). */
  function panelPorCobrar(notas, nomUsu, sucs) {
    if (!notas.length) return '';
    return '<div class="tarjeta bloque pc-panel"><h3>' + ico('cash') + 'Notas por cobrar (' + notas.length + ') · ' + bs(red(notas.reduce((s, x) => s + n0(x.total), 0), 2)) + '</h3>' +
      (cobraVentas() ? '' : '<p class="nota" style="margin:0 0 8px">Enviadas a caja: el cajero las cobra. Si el cliente se arrepiente, ábrala y anúlela.</p>') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Hora</th><th>Cliente</th>' + (sucs > 1 ? '<th>Sucursal</th>' : '') +
      '<th>Vendedor</th><th class="num">Total</th><th></th></tr></thead><tbody>' +
      notas.map(x => '<tr class="clic" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(String(x.numero).split('-').pop()) + '</b><span class="sub mono">' + esc(x.numero) + '</span></td>' +
        '<td>' + esc(horaCorta(x.fecha)) + '<span class="sub">' + fechaCorta(x.fecha) + '</span></td><td>' + esc(x.cliente_nombre || 'Cliente general') + '</td>' +
        (sucs > 1 ? '<td>' + esc(x._suc || '') + '</td>' : '') + '<td>' + esc(nomUsu(x.creado_por)) + '</td><td class="num"><b class="cifra-pc">' + bs(x.total) + '</b></td>' +
        '<td class="acc">' + (cobraVentas() ? '<button class="btn btn-chico btn-principal" data-acc="cobrarNota" data-id="' + esc(x.id) + '">' + icoX('pago') + 'Cobrar</button>' : '') + '</td></tr>').join('') +
      '</tbody></table></div></div>';
  }

  /** Fase 7.2: mientras el cajero está en Caja o Ventas, sincroniza cada 60 s (7.8.1) para ver las notas nuevas. */
  let relojCaja = null;
  function vigilarNotas() {
    if (relojCaja || !cobraVentas()) return;
    let firma = null;
    Datos.listar('VENTAS', porCobrar).then(l => { if (firma === null) firma = l.map(x => x.id).sort().join(','); }).catch(() => {});
    relojCaja = setInterval(async () => {
      if (['caja', 'ventas'].indexOf(App.actual()) < 0 || !cobraVentas()) { clearInterval(relojCaja); relojCaja = null; return; }
      if (!navigator.onLine || !window.Sync || Sync.corriendo || document.querySelector('.modal-fondo')) return;
      try {
        await Sync.ejecutar();
        const ids = (await Datos.listar('VENTAS', porCobrar)).map(x => x.id).sort().join(',');
        if (firma !== null && ids !== firma && !document.querySelector('.modal-fondo')) App.refrescarContexto();
        firma = ids;
      } catch (e) { /* sin conexión: se intenta en la próxima vuelta */ }
    }, 60000);   // 7.8.1: cada 60 s (antes 30 s) para no gastar la cuota del servidor
  }

  /** Anular una nota de venta (solo ADMINISTRADOR / ADMIN_GENERAL). Devuelve el stock con movimientos ANULACION. */
  async function anularVenta(v) {
    const cajaV0 = v.caja_id ? await Datos.obtener('CAJAS', v.caja_id) : null;
    if (!esAdmin() && !(esCajero() && cajaV0 && cajaV0.estado === 'ABIERTA')) {
      App.aviso(esCajero() ? 'La caja de esta venta ya se cerró: la anula un administrador.' : 'Solo un administrador puede anular una nota de venta.', 'error', 6);
      return false;
    }
    const ab = await abonosPorVenta();
    const abonado = ab.get(String(v.id)) || 0;
    if (abonado > 0) {
      App.modal({ titulo: 'No se puede anular', html: '<p style="margin:0;line-height:1.5">La venta tiene abonos por <b>' + bs(abonado) + '</b>. Anule primero esos pagos en ' +
        '<a href="#/pagos">Pagos y deudas</a> (Mostrar: "Pagos registrados").</p>' });
      return true;
    }
    // Fase 9: con devoluciones vigentes no se anula
    const devsV = window.F9 ? (await F9.devolucionesDeVenta(v.id)).filter(x => !anulado(x)) : [];
    if (devsV.length) {
      App.modal({ titulo: 'No se puede anular', html: '<p style="margin:0;line-height:1.5">La nota tiene ' + devsV.length + ' devolución(es) (' + esc(devsV.map(x => x.numero).join(', ')) +
        '). Anúlelas primero en <a href="#/devoluciones">Devoluciones</a>.</p>' });
      return true;
    }
    const pagos = await Datos.listar('VENTAS_PAGOS', p => mismo(p.venta_id, v.id));
    const cobrado = red(pagos.reduce((s, p) => s + n0(p.monto), 0), 2);
    const efectivo = red(pagos.filter(p => p.metodo_pago === 'EFECTIVO').reduce((s, p) => s + n0(p.monto), 0), 2);
    const cajaV = v.caja_id ? await Datos.obtener('CAJAS', v.caja_id) : null;
    const cajaHoy = await cajaAbierta(v.sucursal_id);
    const cerrada = cajaV && cajaV.estado === 'CERRADA';
    const texto = 'Se devuelve al stock lo vendido (productos de la sucursal). No se borra nada.' +
      (cobrado > 0 ? (cerrada ? '<br>El dinero de esta venta (' + bs(cobrado) + ') ya se contó en el cierre de la caja ' + esc(cajaV.numero) + '.'
        : '<br>El dinero de esta venta (' + bs(cobrado) + ') deja de contarse en la caja abierta: devuélvalo al cliente.') : '');
    const extra = cobrado > 0 && cerrada && cajaHoy && efectivo > 0
      ? '<label class="check" style="margin-bottom:10px"><input type="checkbox" id="xEgreso" checked><span><b>Registrar la devolución de ' + bs(efectivo) +
        ' en efectivo como egreso de la caja abierta (' + esc(cajaHoy.numero) + ')</b><small>Así el cierre de hoy cuadra.</small></span></label>' : '';
    const r = await pedirMotivo('Anular nota de venta ' + v.numero, texto, extra);
    if (!r) return false;
    const egreso = !!$('#xEgreso', r.modal) && $('#xEgreso', r.modal).checked;
    const ahora = U.ahoraISO();
    const movs = await Datos.listar('MOVIMIENTOS', mm => mismo(mm.documento_id, v.id));
    const yaAnulados = new Set(movs.filter(mm => mm.tipo === 'ANULACION').map(mm => String(mm.anula_movimiento_id)));
    const regs = [{ tabla: 'VENTAS', fila: { id: v.id, estado: 'ANULADO', motivo_anulacion: r.motivo, anulado_por: Sesion.actual.usuario_id, anulado_en: ahora } }]
      .concat(movs.filter(mm => mm.tipo !== 'ANULACION' && !yaAnulados.has(String(mm.id))).map(mm => ({ tabla: 'MOVIMIENTOS', fila: {
        id: U.uuid(), fecha: ahora, empresa_id: mm.empresa_id, sucursal_id: mm.sucursal_id, producto_id: mm.producto_id, tipo: 'ANULACION',
        cantidad: red(-Number(mm.cantidad), 6), costo_unitario: mm.costo_unitario == null ? '' : mm.costo_unitario, precio_unitario: mm.precio_unitario == null ? '' : mm.precio_unitario,
        documento_tipo: 'VENTA', documento_id: v.id, documento_numero: v.numero, detalle_id: mm.detalle_id, anula_movimiento_id: mm.id, observacion: 'Anulación: ' + r.motivo } })));
    if (egreso) regs.push({ tabla: 'CAJA_MOVIMIENTOS', fila: { id: U.uuid(), caja_id: cajaHoy.id, tipo: 'EGRESO', concepto: 'Devolución por anulación de ' + v.numero,
      metodo_pago: 'EFECTIVO', monto: efectivo, referencia: v.numero, estado: 'ACTIVO' } });
    await Datos.guardarVarios(regs);
    App.aviso('Nota de venta ' + v.numero + ' anulada', 'ok');
    refrescarPantalla();
    return true;
  }

  // ============================================================
  //  PDF / IMPRESIÓN (tamaño carta) con logo, colores y slogan
  // ============================================================
  async function imprimirDocumento(tipo, id, conImg) {
    const w = window.open('', '_blank');   // se abre ya (si no, el navegador la bloquea)
    if (!w) { App.aviso('El navegador bloqueó la ventana nueva. Permita las ventanas emergentes para esta app e intente de nuevo.', 'error', 8); return; }
    try { w.document.write('<p style="font-family:Arial;padding:24px">Preparando el documento…</p>'); } catch (e) { /* nada */ }
    try {
      const d = await datosDocumento(tipo, id);
      d.conImg = conImg;
      if (conImg) {
        const c = await Catalogo.cargar();
        const sinImg = Catalogo.urlImagen('IMAGENES/no-img.jpg', c);
        d.imagenes = new Map();
        d.det.forEach(x => {
          const p = x.producto_id ? c.porId.get(String(x.producto_id)) : null;
          const u = p ? Catalogo.imagen(p, c) : '';
          if (u && u !== sinImg && u !== Catalogo.SIN_IMAGEN) d.imagenes.set(String(x.id), u);
        });
      }
      const html = documentoVenta(d);
      w.document.open();
      w.document.write(html);
      w.document.close();
    } catch (e) {
      console.error(e);
      try { w.close(); } catch (e2) { /* nada */ }
      App.aviso('No se pudo preparar el documento: ' + (e.message || e), 'error', 7);
    }
  }

  /**
   * Fase 7.3: RECIBO de un pago de cliente (abono). Constancia para el cliente y copia firmada para la empresa
   * (en efectivo es la prueba del pago: dos copias, cada una con firma de quien entrega y quien recibe).
   */
  async function imprimirRecibo(pagoId) {
    const w = window.open('', '_blank');
    if (!w) { App.aviso('El navegador bloqueó la ventana nueva. Permita las ventanas emergentes para esta app.', 'error', 8); return; }
    try {
      const p = await Datos.obtener('PAGOS_CLIENTES', pagoId);
      if (!p) throw new Error('No se encontró el pago.');
      const suc = await Datos.obtener('SUCURSALES', p.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', p.empresa_id || suc.empresa_id) || {};
      const cli = await Datos.obtener('CLIENTES', p.cliente_id) || {};
      const nomUsu = await nombresUsuarios();
      const metodos = await metodosPago();
      const ab = await abonosPorVenta();
      const det = await Datos.listar('PAGOS_CLIENTES_DETALLE', d => mismo(d.pago_id, p.id));
      const filas = [];
      for (const d of det) {
        const v = await Datos.obtener('VENTAS', d.venta_id);
        filas.push({ numero: v ? v.numero : '', fecha: v ? v.fecha : '', monto: n0(d.monto_aplicado), saldo: v ? saldoVenta(v, ab) : 0 });
      }
      // Fase 7.4: cliente con cuenta semanal → el recibo resume por semana
      const semanal = esSemanal(cli);
      let filasSem = [];
      if (semanal) {
        const g = new Map();
        filas.forEach(fl => { const k = lunesDe(fl.fecha); const x = g.get(k) || { k: k, n: 0, monto: 0, saldo: 0 }; x.n++; x.monto = red(x.monto + fl.monto, 2); x.saldo = red(x.saldo + fl.saldo, 2); g.set(k, x); });
        filasSem = Array.from(g.values()).sort((a, b) => a.k.localeCompare(b.k));
      }
      const saldoTotal = semanal ? (await estadoSemanal(cli.id)).saldo : 0;
      const c1 = App.colorValido(e.color_principal) || '#0f132e', c2 = App.colorValido(e.color_secundario) || '#fe9f31';
      const t1 = App.textoSobre(c1);
      const logo = e.logo_url ? Catalogo.urlImagen(e.logo_url) : '';
      const corto = String(p.numero || '').split('-').pop();
      const copia = etq => '<div class="rec">' +
        '<div class="cab" style="background:' + c1 + ';color:' + t1 + '">' + (logo ? '<img src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') +
        '<div class="emp"><b>' + esc(e.nombre || '') + '</b><span>' + esc(suc.nombre || '') + (suc.telefono || e.telefono ? ' · Tel. ' + esc(suc.telefono || e.telefono) : '') + '</span></div>' +
        '<div class="doc"><b>RECIBO DE PAGO</b><span>N.º ' + esc(corto) + '</span><span>' + esc(U.fechaCorta(p.fecha)) + '</span></div></div>' +
        '<div class="linea" style="background:' + c2 + '"></div>' +
        (anulado(p) ? '<div class="anulado">PAGO ANULADO</div>' : '') +
        '<p class="txt">Recibimos de <b>' + esc(cli.razon_social || '') + '</b>' + (cli.nit_ci ? ' (NIT/CI ' + esc(cli.nit_ci) + ')' : '') +
        ' la suma de <b>' + U.bs(p.monto) + '</b> — ' + enLetras(p.monto) + ', por <b>' + esc(nombreMetodo(metodos, p.metodo_pago)) + '</b>' +
        (p.referencia ? ' (ref. ' + esc(p.referencia) + ')' : '') + ', a cuenta de:</p>' +
        (semanal ? '<table><thead><tr><th>Semana</th><th class="num">Notas</th><th class="num">Pagado</th><th class="num">Queda de esa semana</th></tr></thead><tbody>' +
          filasSem.map(x => '<tr><td>' + textoSemana(x.k) + '</td><td class="num">' + x.n + '</td><td class="num">' + U.bs(x.monto) + '</td><td class="num">' + U.bs(x.saldo) + '</td></tr>').join('') +
          '</tbody></table><p class="txt">Saldo total pendiente: <b>' + U.bs(saldoTotal) + '</b></p>'
        : '<table><thead><tr><th>Nota de venta</th><th>Fecha</th><th class="num">Pagado</th><th class="num">Saldo actual</th></tr></thead><tbody>' +
        filas.map(f => '<tr><td>' + esc(f.numero) + '</td><td>' + esc(fechaCorta(f.fecha)) + '</td><td class="num">' + U.bs(f.monto) + '</td><td class="num">' + U.bs(f.saldo) + '</td></tr>').join('') +
        '</tbody></table>') + (p.observacion ? '<p class="obs">' + esc(p.observacion) + '</p>' : '') +
        '<div class="firmas"><div>Entregué conforme<small>' + esc(cli.razon_social || 'Cliente') + '</small></div><div>Recibí conforme<small>' + esc(nomUsu(p.creado_por) || 'Cajero') + '</small></div></div>' +
        '<div class="pie"><span>' + etq + '</span><span>' + esc(e.slogan || '') + '</span></div></div>';
      w.document.open();
      w.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>' + esc('Recibo ' + corto + ' - ' + (cli.razon_social || '')) + '</title><style>' +
        '@page{size:letter;margin:10mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d2033;font-size:12px;background:#e9ebf1}' +
        '.barra{position:sticky;top:0;display:flex;justify-content:center;gap:10px;padding:10px;background:#0f132e;color:#fff}' +
        '.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:9px 16px;background:#fe9f31;color:#0f132e;cursor:pointer}' +
        '.hoja{width:216mm;margin:12px auto;padding:8mm;background:#fff}.rec{border:1px solid #d5d8e2;border-radius:10px;padding:0 0 8px;margin-bottom:8mm;page-break-inside:avoid}' +
        '.cab{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px 10px 0 0}.cab img{width:48px;height:48px;object-fit:contain;border-radius:8px;padding:2px}' +
        '.emp{flex:1}.emp b{display:block;font-size:17px}.emp span{font-size:11px;opacity:.9}.doc{background:#fff;color:#1d2033;border-radius:8px;padding:6px 10px;text-align:right}' +
        '.doc b{display:block;color:' + c1 + ';font-size:13px}.doc span{display:block;font-size:11px}.linea{height:4px;margin-bottom:8px}.txt{margin:6px 14px;line-height:1.6}' +
        'table{width:calc(100% - 28px);margin:6px 14px;border-collapse:collapse}th{background:' + c1 + ';color:' + t1 + ';text-align:left;padding:5px;font-size:10px}td{padding:5px;border-bottom:1px solid #e3e5ec}' +
        '.num{text-align:right}.obs{margin:6px 14px;color:#4a4f6a}.anulado{margin:6px 14px;padding:6px;border:2px solid #d93025;color:#d93025;font-weight:700;text-align:center;border-radius:6px}' +
        '.firmas{display:flex;justify-content:space-around;gap:30px;margin:34px 14px 6px}.firmas div{flex:1;max-width:220px;border-top:1px solid #8a8fa6;padding-top:3px;text-align:center;font-size:11px}' +
        '.firmas small{display:block;color:#6b708a}.pie{display:flex;justify-content:space-between;margin:6px 14px 0;font-size:10px;color:#6b708a;font-style:italic}' +
        '@media print{body{background:#fff}.barra{display:none}.hoja{width:auto;margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
        '</style></head><body><div class="barra"><span>Recibo · 2 copias (cliente y empresa)</span><button onclick="window.print()">Imprimir / Guardar como PDF</button></div>' +
        '<div class="hoja">' + copia('Copia: CLIENTE') + copia('Copia: EMPRESA (firmada por el cliente)') + '</div></body></html>');
      w.document.close();
    } catch (err) {
      try { w.close(); } catch (e2) { /* nada */ }
      App.aviso('No se pudo preparar el recibo: ' + (err.message || err), 'error', 7);
    }
  }

  // ============================================================
  //  Fase 7.6: TICKET TÉRMICO (80 mm o 58 mm), CIERRE DE CAJA IMPRESO y WHATSAPP
  // ============================================================
  const PREF_TICKET = 'ferreteria_ticket_mm';
  const prefTicket = () => { try { return localStorage.getItem(PREF_TICKET) === '58' ? '58' : '80'; } catch (e) { return '80'; } };
  function ventanaNueva() {
    const w = window.open('', '_blank');
    if (!w) { App.aviso('El navegador bloqueó la ventana nueva. Permita las ventanas emergentes para esta app.', 'error', 8); return null; }
    try { w.document.write('<p style="font-family:Arial;padding:16px">Preparando…</p>'); } catch (e) { /* nada */ }
    return w;
  }
  /** Página de ticket: el ancho (80 / 58 mm) se elige arriba y se recuerda en este equipo. */
  function paginaTicket(titulo, cuerpo) {
    const mm = prefTicket();
    return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(titulo) + '</title>' +
      '<style id="pg">@page{size:' + mm + 'mm auto;margin:0}</style><style>' +
      '*{box-sizing:border-box}body{margin:0;background:#e9ebf1;font-family:"Courier New",Consolas,monospace;color:#000}' +
      '.barra{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;padding:10px;background:#0f132e;color:#fff;font-family:Arial;font-size:13px}' +
      '.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;background:#fff;color:#0f132e}.barra button.si{background:#fe9f31}' +
      '.tk{margin:12px auto;background:#fff;padding:3mm;font-size:12px;line-height:1.3}body[data-mm="80"] .tk{width:80mm}body[data-mm="58"] .tk{width:58mm;font-size:10.5px}' +
      '.c{text-align:center}.b{font-weight:700}.g{font-size:1.25em}.r{text-align:right}.sep{border-top:1px dashed #000;margin:4px 0}' +
      '.fila{display:flex;justify-content:space-between;gap:6px}.fila span:last-child{text-align:right;white-space:nowrap}.it{margin:3px 0}.chico{font-size:.88em}' +
      '.firma{margin-top:28px;border-top:1px solid #000;text-align:center;font-size:.9em;padding-top:2px}img.logo{max-width:40mm;max-height:18mm;display:block;margin:0 auto 3px}' +
      '@media print{body{background:#fff}.barra{display:none}.tk{margin:0;width:auto!important;padding:1mm 2mm}}' +
      '</style></head><body data-mm="' + mm + '"><div class="barra"><span>Ticket</span>' +
      '<button data-mm="80"' + (mm === '80' ? ' class="si"' : '') + '>80 mm</button><button data-mm="58"' + (mm === '58' ? ' class="si"' : '') + '>58 mm</button>' +
      '<button onclick="window.print()" class="si">Imprimir</button></div><div class="tk">' + cuerpo + '</div>' +
      '<script>document.querySelectorAll("[data-mm]").forEach(function(b){if(b.tagName!=="BUTTON")return;b.onclick=function(){var m=b.getAttribute("data-mm");' +
      'document.body.setAttribute("data-mm",m);document.getElementById("pg").textContent="@page{size:"+m+"mm auto;margin:0}";' +
      'document.querySelectorAll(".barra [data-mm]").forEach(function(x){x.className=x===b?"si":"";});try{localStorage.setItem("' + PREF_TICKET + '",m);}catch(e){}};});' +
      'setTimeout(function(){window.focus();window.print();},400);<\/script></body></html>';
  }
  const tkFila = (a, b, cls) => '<div class="fila' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><span>' + b + '</span></div>';
  function tkCabecera(e, suc, titulo, numero, fecha) {
    const logo = e.logo_url ? Catalogo.urlImagen(e.logo_url) : '';
    return (logo ? '<img class="logo" src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') +
      '<div class="c b g">' + esc(e.nombre || '') + '</div><div class="c">' + esc(suc.nombre || '') + '</div>' +
      ((suc.direccion || e.direccion) ? '<div class="c chico">' + esc(suc.direccion || e.direccion) + '</div>' : '') +
      ((suc.telefono || e.telefono) ? '<div class="c chico">Tel. ' + esc(suc.telefono || e.telefono) + '</div>' : '') +
      '<div class="sep"></div><div class="c b">' + titulo + '</div><div class="c">N.º ' + esc(String(numero || '').split('-').pop()) + ' · ' + esc(U.fechaCorta(fecha)) + '</div><div class="sep"></div>';
  }
  /** Ticket de nota de venta o cotización. */
  async function ticketDocumento(tipo, id) {
    const w = ventanaNueva(); if (!w) return;
    try {
      const d = await datosDocumento(tipo, id);
      const esCot = tipo === 'COT', doc = d.doc;
      const items = d.det.map(x => '<div class="it"><div>' + esc(x.descripcion) + '</div>' +
        tkFila(fmt(x.cantidad) + ' ' + esc(x.presentacion && x.presentacion !== 'UNIDAD' ? NOMBRE_PRES[x.presentacion].toLowerCase() : (x.unidad || 'u').toLowerCase()) + ' x ' + U.bs(x.precio_unitario) + (window.F122 && F122.cu(x) ? ' (' + F122.cu(x) + ')' : ''), U.bs(x.subtotal), 'chico') +
        (x.extra_descripcion ? '<div class="chico">  ' + esc(x.extra_descripcion) + '</div>' : '') + '</div>').join('');
      const pago = esCot ? '' : porCobrar(doc) ? '<div>Forma de pago: por cobrar en caja</div>'
        : doc.tipo_venta === 'CREDITO' ? '<div>Crédito · vence ' + esc(fechaCorta(doc.fecha_vencimiento)) + '</div>' + (n0(doc.pagado_inicial) ? tkFila('A cuenta', U.bs(doc.pagado_inicial)) : '') + tkFila('Saldo', U.bs(d.saldo), 'b')
        : '<div>Contado</div>' + d.pagos.map(p => tkFila(esc(nombreMetodo(d.metodos, p.metodo_pago)), U.bs(p.monto))).join('');
      const cuerpo = tkCabecera(d.empresa, d.suc, esCot ? 'COTIZACIÓN' : 'NOTA DE VENTA', doc.numero, doc.fecha) +
        (anulado(doc) ? '<div class="c b">*** ANULADA ***</div>' : '') +
        '<div>Cliente: ' + esc(doc.cliente_nombre || 'Cliente general') + '</div>' + (doc.cliente_nit ? '<div>NIT/CI: ' + esc(doc.cliente_nit) + '</div>' : '') +
        '<div>Atendió: ' + esc(d.vendedor) + '</div><div class="sep"></div>' + items + '<div class="sep"></div>' +
        tkFila('Subtotal', U.bs(doc.subtotal)) + (n0(doc.descuento_monto) ? tkFila('Descuento', '- ' + U.bs(doc.descuento_monto)) : '') +
        tkFila('TOTAL', U.bs(doc.total), 'b g') + '<div class="chico">Son: ' + enLetras(doc.total) + '</div><div class="sep"></div>' + pago +
        (esCot && doc.fecha_vencimiento ? '<div>Válida hasta: ' + esc(fechaCorta(doc.fecha_vencimiento)) + '</div>' : '') +
        (doc.comentario ? '<div class="sep"></div><div class="chico">' + esc(doc.comentario) + '</div>' : '') +
        '<div class="sep"></div><div class="c">' + esc(d.empresa.slogan || '¡Gracias por su compra!') + '</div>';
      w.document.open(); w.document.write(paginaTicket((esCot ? 'Cotizacion ' : 'Nota ') + String(doc.numero).split('-').pop(), cuerpo)); w.document.close();
    } catch (err) { try { w.close(); } catch (e2) { /* nada */ } App.aviso('No se pudo preparar el ticket: ' + (err.message || err), 'error', 7); }
  }
  /** Ticket del recibo de un pago de cliente. */
  async function ticketRecibo(pagoId) {
    const w = ventanaNueva(); if (!w) return;
    try {
      const p = await Datos.obtener('PAGOS_CLIENTES', pagoId);
      const suc = await Datos.obtener('SUCURSALES', p.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', p.empresa_id || suc.empresa_id) || {};
      const cli = await Datos.obtener('CLIENTES', p.cliente_id) || {};
      const nomUsu = await nombresUsuarios(), metodos = await metodosPago(), ab = await abonosPorVenta();
      const det = await Datos.listar('PAGOS_CLIENTES_DETALLE', x => mismo(x.pago_id, p.id));
      let lineas = '';
      for (const x of det) { const v = await Datos.obtener('VENTAS', x.venta_id); lineas += tkFila(esc(v ? String(v.numero).split('-').pop() : '—') + ' (queda ' + U.bs(v ? saldoVenta(v, ab) : 0) + ')', U.bs(x.monto_aplicado), 'chico'); }
      const saldoCli = await deudaCliente(cli.id);
      const cuerpo = tkCabecera(e, suc, 'RECIBO DE PAGO', p.numero, p.fecha) + (anulado(p) ? '<div class="c b">*** ANULADO ***</div>' : '') +
        '<div>Recibimos de: ' + esc(cli.razon_social || '') + '</div>' + (cli.nit_ci ? '<div>NIT/CI: ' + esc(cli.nit_ci) + '</div>' : '') +
        '<div class="sep"></div>' + tkFila('MONTO', U.bs(p.monto), 'b g') + '<div class="chico">Son: ' + enLetras(p.monto) + '</div>' +
        tkFila('Método', esc(nombreMetodo(metodos, p.metodo_pago))) + (p.referencia ? tkFila('Ref.', esc(p.referencia)) : '') +
        '<div class="sep"></div><div class="b">Aplicado a:</div>' + lineas + '<div class="sep"></div>' + tkFila('Deuda total pendiente', U.bs(saldoCli), 'b') +
        '<div class="firma">Recibí conforme: ' + esc(nomUsu(p.creado_por) || '') + '</div><div class="firma">Entregué conforme: ' + esc(cli.razon_social || '') + '</div>';
      w.document.open(); w.document.write(paginaTicket('Recibo ' + String(p.numero).split('-').pop(), cuerpo)); w.document.close();
    } catch (err) { try { w.close(); } catch (e2) { /* nada */ } App.aviso('No se pudo preparar el ticket: ' + (err.message || err), 'error', 7); }
  }
  /** Cierre (o resumen parcial si sigue abierta) de una caja: 'carta' o 'ticket'. */
  async function imprimirCierre(caja, formato) {
    const w = ventanaNueva(); if (!w) return;
    try {
      const r = await resumenCaja(caja);
      const suc = await Datos.obtener('SUCURSALES', caja.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', caja.empresa_id || suc.empresa_id) || {};
      const nomUsu = await nombresUsuarios(), metodos = await metodosPago();
      const abierta = caja.estado !== 'CERRADA';
      const titulo = abierta ? 'RESUMEN DE CAJA (ABIERTA)' : 'CIERRE DE CAJA';
      const dif = n0(caja.diferencia_caja);
      const difTxt = abierta ? '' : Math.abs(dif) < 0.005 ? 'Cuadra' : (dif > 0 ? 'Sobran ' : 'Faltan ') + U.bs(Math.abs(dif));
      const totMet = m => red((r.ventasMet[m] || 0) + (r.cobrosMet[m] || 0) + (r.ingresosMet[m] || 0) - (r.egresosMet[m] || 0), 2);
      if (formato === 'ticket') {
        const cuerpo = tkCabecera(e, suc, titulo, caja.numero, abierta ? U.ahoraISO() : caja.cierre_en) +
          '<div>Abrió: ' + esc(nomUsu(caja.usuario_id || caja.creado_por)) + '</div><div class="chico">' + esc(U.fechaCorta(caja.apertura_en)) + '</div>' +
          (abierta ? '' : '<div>Cerró: ' + esc(nomUsu(caja.cerrado_por)) + '</div>') + '<div class="sep"></div>' +
          tkFila('Efectivo inicial', U.bs(caja.monto_apertura)) + tkFila('Cobrado en ventas', U.bs(r.totalVentas)) + tkFila('Cobros de deudas', U.bs(r.totalCobros)) +
          tkFila('Ingresos', U.bs(r.totalIngresos)) + tkFila('Egresos', '- ' + U.bs(r.totalEgresos)) + '<div class="sep"></div><div class="b">Por método</div>' +
          r.metodos.map(m => tkFila(esc(nombreMetodo(metodos, m)), U.bs(totMet(m)))).join('') + '<div class="sep"></div><div class="b">Por vendedor</div>' +
          r.porVendedor.map(x => tkFila(esc(nomUsu(x.id) || '—') + ' (' + x.n + ')', U.bs(red(x.ventas + x.cobros, 2)), 'chico')).join('') + '<div class="sep"></div>' +
          tkFila('Efectivo esperado', U.bs(abierta ? r.esperado : caja.esperado_efectivo), 'b') +
          (abierta ? '' : tkFila('Efectivo contado', U.bs(caja.contado_efectivo), 'b') + tkFila('Diferencia', difTxt, 'b')) +
          (caja.observacion ? '<div class="chico">Obs.: ' + esc(caja.observacion) + '</div>' : '') +
          '<div class="firma">Cajero</div><div class="firma">Administrador</div>';
        w.document.open(); w.document.write(paginaTicket('Caja ' + String(caja.numero).split('-').pop(), cuerpo)); w.document.close();
        return;
      }
      const c1 = App.colorValido(e.color_principal) || '#0f132e', c2 = App.colorValido(e.color_secundario) || '#fe9f31', t1 = App.textoSobre(c1);
      const logo = e.logo_url ? Catalogo.urlImagen(e.logo_url) : '';
      const filaT = (a, b, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td class="num">' + b + '</td></tr>';
      w.document.open();
      w.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>' + esc((abierta ? 'Resumen caja ' : 'Cierre caja ') + String(caja.numero).split('-').pop() + ' - ' + (suc.nombre || '')) + '</title><style>' +
        '@page{size:letter;margin:12mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d2033;font-size:12px;background:#e9ebf1}' +
        '.barra{position:sticky;top:0;display:flex;justify-content:center;gap:10px;padding:10px;background:#0f132e;color:#fff}.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:9px 16px;background:#fe9f31;color:#0f132e;cursor:pointer}' +
        '.hoja{width:216mm;margin:12px auto;padding:12mm;background:#fff}.cab{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px 10px 0 0;background:' + c1 + ';color:' + t1 + '}' +
        '.cab img{width:50px;height:50px;object-fit:contain;border-radius:8px;padding:2px}.cab .e{flex:1}.cab .e b{display:block;font-size:18px}.cab .d{background:#fff;color:#1d2033;border-radius:8px;padding:6px 10px;text-align:right}' +
        '.cab .d b{display:block;color:' + c1 + '}.linea{height:4px;background:' + c2 + ';margin-bottom:12px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}' +
        'table{width:100%;border-collapse:collapse;margin-bottom:10px}th{background:' + c1 + ';color:' + t1 + ';text-align:left;padding:5px;font-size:10.5px}td{padding:5px;border-bottom:1px solid #e3e5ec}' +
        '.num{text-align:right}.tot td{font-weight:700;font-size:13px}h3{margin:6px 0;font-size:13px;color:' + c1 + '}.dif{font-size:16px;font-weight:700}' +
        '.firmas{display:flex;justify-content:space-around;gap:30px;margin-top:50px}.firmas div{flex:1;max-width:220px;border-top:1px solid #8a8fa6;padding-top:4px;text-align:center}' +
        '@media print{body{background:#fff}.barra{display:none}.hoja{width:auto;margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>' +
        '<div class="barra"><span>' + titulo + '</span><button onclick="window.print()">Imprimir / Guardar como PDF</button></div><div class="hoja">' +
        '<div class="cab">' + (logo ? '<img src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') + '<div class="e"><b>' + esc(e.nombre || '') + '</b>' + esc(suc.nombre || '') + '</div>' +
        '<div class="d"><b>' + titulo + '</b>N.º ' + esc(String(caja.numero).split('-').pop()) + '</div></div><div class="linea"></div>' +
        '<div class="cols"><table><tbody>' + filaT('Apertura', esc(U.fechaCorta(caja.apertura_en)) + ' · ' + esc(nomUsu(caja.usuario_id || caja.creado_por))) +
        filaT(abierta ? 'Impreso' : 'Cierre', esc(U.fechaCorta(abierta ? U.ahoraISO() : caja.cierre_en)) + (abierta ? '' : ' · ' + esc(nomUsu(caja.cerrado_por)))) +
        filaT('Efectivo inicial', U.bs(caja.monto_apertura)) + '</tbody></table>' +
        '<table><tbody>' + filaT('Efectivo esperado', U.bs(abierta ? r.esperado : caja.esperado_efectivo), 'tot') +
        (abierta ? '' : filaT('Efectivo contado', U.bs(caja.contado_efectivo), 'tot') + filaT('Diferencia', '<span class="dif">' + difTxt + '</span>', 'tot')) + '</tbody></table></div>' +
        '<h3>Por método de pago</h3><table><thead><tr><th>Método</th><th class="num">Ventas</th><th class="num">Cobros</th><th class="num">Ingresos</th><th class="num">Egresos</th><th class="num">Total</th></tr></thead><tbody>' +
        r.metodos.map(m => '<tr><td>' + esc(nombreMetodo(metodos, m)) + '</td><td class="num">' + U.bs(r.ventasMet[m] || 0) + '</td><td class="num">' + U.bs(r.cobrosMet[m] || 0) + '</td><td class="num">' +
          U.bs(r.ingresosMet[m] || 0) + '</td><td class="num">' + U.bs(r.egresosMet[m] || 0) + '</td><td class="num"><b>' + U.bs(totMet(m)) + '</b></td></tr>').join('') + '</tbody></table>' +
        '<h3>Por vendedor</h3><table><thead><tr><th>Vendedor</th><th class="num">Ventas</th><th class="num">Cobrado en ventas</th><th class="num">Cobros de deudas</th><th class="num">En efectivo</th></tr></thead><tbody>' +
        (r.porVendedor.map(x => '<tr><td>' + esc(nomUsu(x.id) || '—') + '</td><td class="num">' + x.n + '</td><td class="num">' + U.bs(x.ventas) + '</td><td class="num">' + U.bs(x.cobros) + '</td><td class="num">' + U.bs(x.efectivo) + '</td></tr>').join('') ||
          '<tr><td colspan="5">Sin cobros</td></tr>') + '</tbody></table>' +
        (r.movs.length ? '<h3>Ingresos y egresos</h3><table><thead><tr><th>Tipo</th><th>Concepto</th><th>Método</th><th class="num">Monto</th></tr></thead><tbody>' +
          r.movs.map(mv => '<tr><td>' + (mv.tipo === 'EGRESO' ? 'Egreso' : 'Ingreso') + '</td><td>' + esc(mv.concepto) + '</td><td>' + esc(nombreMetodo(metodos, mv.metodo_pago)) + '</td><td class="num">' + U.bs(mv.monto) + '</td></tr>').join('') + '</tbody></table>' : '') +
        (caja.observacion ? '<p><b>Observación:</b> ' + esc(caja.observacion) + '</p>' : '') +
        '<div class="firmas"><div>Cajero</div><div>Administrador</div></div></div>' +
        '<script>setTimeout(function(){window.focus();window.print();},400);<\/script></body></html>');
      w.document.close();
    } catch (err) { try { w.close(); } catch (e2) { /* nada */ } App.aviso('No se pudo preparar el cierre: ' + (err.message || err), 'error', 7); }
  }
  /** WhatsApp: abre el chat del cliente con el detalle del documento (el PDF se adjunta a mano si se quiere). */
  async function whatsappDocumento(tipo, id) {
    let d;
    try { d = await datosDocumento(tipo, id); } catch (e) { App.aviso(e.message, 'error'); return; }
    const esCot = tipo === 'COT', doc = d.doc;
    const lineas = ['*' + (d.empresa.nombre || '') + '*' + (d.suc.nombre ? ' — ' + d.suc.nombre : ''),
      (esCot ? '*COTIZACIÓN* N.º ' : '*NOTA DE VENTA* N.º ') + String(doc.numero).split('-').pop() + ' · ' + fechaCorta(doc.fecha),
      'Cliente: ' + (doc.cliente_nombre || 'Cliente general'), ''];
    d.det.forEach(x => lineas.push('• ' + fmt(x.cantidad) + ' ' + (x.presentacion && x.presentacion !== 'UNIDAD' ? NOMBRE_PRES[x.presentacion].toLowerCase() : (x.unidad || 'u').toLowerCase()) +
      ' ' + x.descripcion + ' — ' + U.bs(x.subtotal) + (x.extra_descripcion ? '\n   _' + x.extra_descripcion + '_' : '')));
    lineas.push('');
    if (n0(doc.descuento_monto)) lineas.push('Descuento: -' + U.bs(doc.descuento_monto));
    lineas.push('*TOTAL: ' + U.bs(doc.total) + '*');
    if (esCot && doc.fecha_vencimiento) lineas.push('Válida hasta el ' + fechaCorta(doc.fecha_vencimiento));
    if (!esCot && doc.tipo_venta === 'CREDITO') lineas.push('Crédito · vence el ' + fechaCorta(doc.fecha_vencimiento) + ' · saldo ' + U.bs(d.saldo));
    if (doc.comentario) lineas.push('', doc.comentario);
    if (d.empresa.slogan) lineas.push('', '_' + d.empresa.slogan + '_');
    const texto = lineas.join('\n');
    let tel = String((d.cliente && d.cliente.telefono) || '').replace(/\D/g, '');
    if (tel.length === 8) tel = '591' + tel;
    App.modal({
      titulo: 'Enviar por WhatsApp',
      html: '<div class="campo"><label for="waTel">Número de WhatsApp</label><input class="entrada" id="waTel" inputmode="tel" value="' + esc(tel) + '" placeholder="Ej. 59171234567 (vacío = elegir el contacto en WhatsApp)">' +
        '<span class="ayuda">Con código de país (591 para Bolivia). Si escribe 8 dígitos se agrega 591.</span></div>' +
        '<div class="campo"><label for="waTxt">Mensaje</label><textarea class="entrada" id="waTxt" rows="10">' + esc(texto) + '</textarea></div>' +
        '<p class="nota">Para enviar el documento como <b>archivo PDF</b> use el botón <b>Enviar PDF</b>.</p>',
      botones: [{ t: 'Cancelar' }, { t: 'Enviar PDF', clase: 'btn-borde', accion: () => { PDFDoc.documento(tipo, id, prefImagenes()); return false; } },
        { t: 'Abrir WhatsApp (solo texto)', clase: 'btn-principal', accion: m => {
        let n = txt($('#waTel', m).value).replace(/\D/g, '');
        if (n.length === 8) n = '591' + n;
        window.open('https://wa.me/' + n + '?text=' + encodeURIComponent($('#waTxt', m).value), '_blank');
      } }]
    });
  }
  /** Fase 7.6: deuda VENCIDA de un cliente (ventas a crédito con saldo y fecha de vencimiento pasada). */
  async function deudaVencida(clienteId) {
    const ab = await abonosPorVenta();
    const vs = (await Datos.listar('VENTAS', v => mismo(v.cliente_id, clienteId) && v.tipo_venta === 'CREDITO' && !anulado(v) && v.fecha_vencimiento && diasHasta(v.fecha_vencimiento) < 0))
      .map(v => ({ v: v, s: saldoVenta(v, ab) })).filter(o => o.s > 0.005);
    if (!vs.length) return null;
    const desde = vs.map(o => String(o.v.fecha_vencimiento).slice(0, 10)).sort()[0];
    return { monto: red(vs.reduce((a, o) => a + o.s, 0), 2), n: vs.length, desde: desde, dias: -diasHasta(desde) };
  }

  /** Número en letras (para "Son: … 00/100 bolivianos"). */
  function enLetras(n) {
    const UN = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE',
      'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIUNO', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO',
      'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
    const DE = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    const CE = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
    const m100 = x => x < 30 ? UN[x] : DE[Math.floor(x / 10)] + (x % 10 ? ' Y ' + UN[x % 10] : '');
    const m1000 = x => x === 100 ? 'CIEN' : (CE[Math.floor(x / 100)] + (x % 100 ? (x >= 100 ? ' ' : '') + m100(x % 100) : '')).trim();
    const apocope = s => s.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');
    const entero = x => {
      if (x === 0) return 'CERO';
      const mill = Math.floor(x / 1e6), miles = Math.floor((x % 1e6) / 1000), resto = x % 1000;
      let s = '';
      if (mill) s += (mill === 1 ? 'UN MILLÓN' : apocope(entero(mill)) + ' MILLONES') + ' ';
      if (miles) s += (miles === 1 ? 'MIL' : apocope(m1000(miles)) + ' MIL') + ' ';
      if (resto) s += m1000(resto);
      return s.trim();
    };
    const cent = Math.round(Math.abs(Number(n) || 0) * 100);
    return entero(Math.floor(cent / 100)) + ' ' + String(cent % 100).padStart(2, '0') + '/100 BOLIVIANOS';
  }

  /** Documento HTML tamaño carta (Cotización o Nota de venta), listo para imprimir o "Guardar como PDF". */
  function documentoVenta(d) {
    const esCot = d.tipo === 'COT', doc = d.doc, e = d.empresa, suc = d.suc;
    const c1 = App.colorValido(e.color_principal) || '#0f132e';
    const c2 = App.colorValido(e.color_secundario) || '#fe9f31';
    const t1 = App.textoSobre(c1), t2 = App.textoSobre(c2);
    const logo = e.logo_url ? Catalogo.urlImagen(e.logo_url) : '';
    const titulo = esCot ? 'COTIZACIÓN' : 'NOTA DE VENTA';
    const numCorto = String(doc.numero || '').split('-').pop();   // COT-SUC01-D02-000001 → 000001 (el cliente no ve el código interno)
    const conImg = !!d.conImg;
    const cli = d.cliente || {};
    const presTxt = x => !x.presentacion || x.presentacion === 'UNIDAD' ? esc(x.unidad || 'UNIDAD') : esc(NOMBRE_PRES[x.presentacion] || x.presentacion) +
      (n0(x.factor) > 1 ? ' x' + fmt(x.factor) : '');
    const filas = d.det.map((x, i) => {
      const img = conImg && d.imagenes ? d.imagenes.get(String(x.id)) : '';
      return '<tr><td class="n">' + (i + 1) + '</td>' +
        (conImg ? '<td class="img">' + (img ? '<img src="' + esc(img) + '" alt="" onerror="this.remove()">' : '') + '</td>' : '') +
        '<td class="cod">' + esc(x.codigo || '') + '</td>' +
        '<td><b>' + esc(x.descripcion) + '</b>' + (x.extra_descripcion ? '<small class="coment-item">' + esc(x.extra_descripcion) + '</small>' : '') +
          (n0(x.precio_extra) > 0 ? '<small class="extra">+ ' + U.bs(x.precio_extra) + ' (precio extra, incluido en el subtotal)</small>' : '') + '</td>' +
        '<td class="num">' + fmt(x.cantidad) + '</td><td>' + presTxt(x) + '</td>' +
        '<td class="num">' + U.bs(x.precio_unitario) + (window.F122 ? F122.cuHtml(x) : '') + '</td><td class="num"><b>' + U.bs(x.subtotal) + '</b></td></tr>';
    }).join('');
    const pagosTxt = !esCot && porCobrar(doc) ? '<div class="pago"><b>Forma de pago:</b> por cobrar en caja</div>' : !esCot ? (doc.tipo_venta === 'CREDITO'
      ? '<div class="pago"><b>Forma de pago:</b> Crédito · vence el ' + fechaCorta(doc.fecha_vencimiento) +
        (n0(doc.pagado_inicial) > 0 ? ' · a cuenta ' + U.bs(doc.pagado_inicial) : '') + ' · <b>saldo ' + U.bs(d.saldo) + '</b></div>'
      : '<div class="pago"><b>Forma de pago:</b> Contado' + (d.pagos.length ? ' · ' + d.pagos.map(p => esc(nombreMetodo(d.metodos, p.metodo_pago)) + ' ' + U.bs(p.monto)).join(' · ') : '') + '</div>') : '';
    const validez = esCot && doc.fecha_vencimiento ? '<div class="validez">Cotización válida hasta el <b>' + fechaCorta(doc.fecha_vencimiento) + '</b>. ' +
      'Pasada esa fecha, los precios y la disponibilidad pueden cambiar.</div>' : '';
    return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + esc((esCot ? 'Cotizacion ' : 'Nota de venta ') + numCorto + ' - ' + (doc.cliente_nombre || 'Cliente general')) + '</title><style>' +
      '@page{size:letter;margin:12mm 12mm 14mm}' +
      '*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d2033;font-size:11.5px;background:#e9ebf1}' +
      '.barra{position:sticky;top:0;z-index:2;display:flex;gap:10px;justify-content:center;align-items:center;padding:10px;background:#0f132e;color:#fff;font-size:14px}' +
      '.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:10px 18px;cursor:pointer;background:#fe9f31;color:#0f132e}' +
      '.hoja{width:216mm;min-height:279mm;margin:14px auto;padding:12mm;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.15);display:flex;flex-direction:column}' +
      '.cab{display:flex;align-items:center;gap:14px;padding:12px 16px;border-radius:10px 10px 0 0;background:' + c1 + ';color:' + t1 + '}' +
      '.cab img{width:62px;height:62px;object-fit:contain;border-radius:10px;padding:3px}' +
      '.cab .emp{flex:1;min-width:0}.cab .emp b{display:block;font-size:21px;line-height:1.15}.cab .emp .suc{display:block;font-size:13px;opacity:.92;margin-top:2px}' +
      '.cab .emp small{display:block;font-size:10.5px;opacity:.85;margin-top:2px}' +
      '.cab .doc{background:#fff;color:#1d2033;border-radius:8px;padding:8px 12px;text-align:right;min-width:190px}' +
      '.cab .doc b{display:block;font-size:15px;color:' + c1 + ';letter-spacing:.04em}.cab .doc span{display:block;font-size:11px;margin-top:2px}' +
      '.cab .doc .num{font-family:Consolas,monospace;font-size:12.5px;font-weight:700}' +
      '.linea{height:5px;background:' + c2 + ';border-radius:0 0 10px 10px;margin-bottom:12px}' +
      '.datos{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;padding:10px 12px;border:1px solid #e3e5ec;border-radius:8px;margin-bottom:12px}' +
      '.datos div{display:flex;gap:6px}.datos span{color:#6b708a;min-width:86px}.datos b{color:#1d2033}' +
      'table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid;break-inside:avoid}' +
      'th{background:' + c1 + ';color:' + t1 + ';text-align:left;padding:6px 6px;font-size:10px;text-transform:uppercase;letter-spacing:.03em}' +
      'td{padding:6px 6px;border-bottom:1px solid #e3e5ec;vertical-align:middle}td small{display:block;color:#6b708a;font-size:10px;margin-top:1px}' +
      'td small.extra{color:#8a5a00}td small.coment-item{color:#1d2033;font-style:italic}' +
      'td.img{width:52px}td.img img{width:46px;height:46px;object-fit:contain;display:block}' +
      '.num{text-align:right;white-space:nowrap}.n{width:22px;color:#8a8fa6}.cod{white-space:nowrap;font-family:Consolas,monospace;font-size:10.5px}' +
      '.resumen{display:flex;justify-content:space-between;gap:16px;margin-top:12px;align-items:flex-start}' +
      '.izq{flex:1;min-width:0}.son{font-size:10.5px;color:#4a4f6a;margin-bottom:8px}.son b{color:#1d2033}' +
      '.pago,.validez{font-size:11px;margin-bottom:6px}' +
      '.coment{margin-top:6px;padding:8px 10px;border-left:4px solid ' + c2 + ';background:#f6f7fb;white-space:pre-line}' +
      '.tot{min-width:230px;border:1px solid #e3e5ec;border-radius:8px;overflow:hidden}' +
      '.tot div{display:flex;justify-content:space-between;padding:6px 12px}.tot div+div{border-top:1px solid #eef0f5}' +
      '.tot .grande{background:' + c2 + ';color:' + t2 + ';font-size:15px;font-weight:700}' +
      '.firmas{display:flex;justify-content:space-around;gap:30px;margin-top:46px;font-size:10.5px;color:#4a4f6a}' +
      '.firmas div{flex:1;max-width:220px;border-top:1px solid #8a8fa6;padding-top:4px;text-align:center}' +
      '.relleno{flex:1}' +
      '.pie{margin-top:18px;border-radius:8px;overflow:hidden}' +
      '.pie .slogan{background:' + c1 + ';color:' + t1 + ';text-align:center;padding:9px 12px;font-size:13px;font-style:italic;font-weight:700}' +
      '.pie .cont{display:flex;justify-content:space-between;gap:10px;padding:6px 4px;color:#6b708a;font-size:9.5px}' +
      '.anulada{margin-bottom:10px;padding:8px 12px;border:2px solid #d93025;color:#d93025;font-weight:700;text-align:center;border-radius:8px;font-size:14px}' +
      '@media print{body{background:#fff}.barra{display:none}.hoja{width:auto;min-height:0;margin:0;padding:0;box-shadow:none;display:block}.relleno{display:none}' +
      '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
      '@media (max-width:820px){.hoja{width:auto;margin:0;padding:10px}.datos{grid-template-columns:1fr}.resumen{flex-direction:column}.tot{width:100%}}' +
      '</style></head><body>' +
      '<div class="barra"><span>Vista previa · tamaño carta</span><button onclick="window.print()">Imprimir / Guardar como PDF</button></div>' +
      '<div class="hoja"><div class="cab">' + (logo ? '<img src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') +
      '<div class="emp"><b>' + esc(e.nombre || '') + '</b><span class="suc">' + esc(suc.nombre || '') + '</span>' +
      '<small>' + esc([suc.direccion || e.direccion, suc.telefono || e.telefono ? 'Tel. ' + (suc.telefono || e.telefono) : ''].filter(Boolean).join(' · ')) + '</small></div>' +
      '<div class="doc"><b>' + titulo + '</b><span class="num">N.º ' + esc(numCorto) + '</span><span>Fecha: ' + esc(fechaCorta(doc.fecha)) + '</span>' +
      (esCot && doc.fecha_vencimiento ? '<span>Válida hasta: <b style="display:inline;font-size:11px;color:inherit">' + fechaCorta(doc.fecha_vencimiento) + '</b></span>' : '') + '</div></div>' +
      '<div class="linea"></div>' +
      (anulado(doc) ? '<div class="anulada">DOCUMENTO ANULADO</div>' : '') +
      '<div class="datos"><div><span>Cliente:</span><b>' + esc(doc.cliente_nombre || 'Cliente general') + '</b></div>' +
      '<div><span>NIT / CI:</span><b>' + esc(doc.cliente_nit || '—') + '</b></div>' +
      (cli.telefono ? '<div><span>Teléfono:</span><b>' + esc(cli.telefono) + '</b></div>' : '') +
      '<div><span>Atendido por:</span><b>' + esc(d.vendedor || '') + '</b></div></div>' +
      '<table><thead><tr><th class="n">#</th>' + (conImg ? '<th></th>' : '') + '<th>Código</th><th>Descripción</th><th class="num">Cant.</th><th>Unidad</th>' +
      '<th class="num">P. unitario</th><th class="num">Subtotal</th></tr></thead><tbody>' + filas + '</tbody></table>' +
      '<div class="resumen"><div class="izq"><div class="son">Son: <b>' + enLetras(doc.total) + '</b></div>' + pagosTxt + validez +
      (doc.comentario ? '<div class="coment">' + esc(doc.comentario) + '</div>' : '') + '</div>' +
      '<div class="tot"><div><span>Subtotal</span><b>' + U.bs(doc.subtotal) + '</b></div>' +
      (n0(doc.descuento_monto) > 0 ? '<div><span>Descuento</span><b>− ' + U.bs(doc.descuento_monto) + '</b></div>' : '') +
      '<div class="grande"><span>TOTAL</span><span>' + U.bs(doc.total) + '</span></div></div></div>' +
      (!esCot ? '<div class="firmas"><div>Entregué conforme</div><div>Recibí conforme</div></div>' : '') +
      '<div class="relleno"></div>' +
      '<div class="pie">' + (e.slogan ? '<div class="slogan">' + esc(e.slogan) + '</div>' : '<div class="slogan">' + esc(e.nombre || '') + '</div>') +
      '<div class="cont"><span>' + esc([e.nombre, suc.nombre, e.telefono ? 'Tel. ' + e.telefono : '', e.direccion].filter(Boolean).join(' · ')) + '</span>' +
      '<span>Generado el ' + esc(U.fechaCorta(U.ahoraISO())) + '</span></div></div></div>' +
      '<script>(function(){var im=[].slice.call(document.images);var n=0,t=im.length;function listo(){setTimeout(function(){window.focus();window.print();},300);}' +
      'if(!t)return listo();var hecho=false;function uno(){if(++n>=t&&!hecho){hecho=true;listo();}}im.forEach(function(i){if(i.complete)uno();else{i.onload=uno;i.addEventListener("error",uno);}});' +
      'setTimeout(function(){if(!hecho){hecho=true;listo();}},6000);})();<\/script>' +
      '</body></html>';
  }

  // ============================================================
  //  PANTALLA: CLIENTES
  // ============================================================
  const fCli = { empresaId: '', buscar: '', estado: 'ACTIVO', sucursal: '', limite: 50 };
  /** Fase 7.5: ¿el usuario puede modificar este cliente? (administradores, o el cliente es de una de sus sucursales / sin sucursal) */
  const puedeEditarCliente = (x, a) => esAdmin() || !txt(x.sucursal_id) || a.sucursales.some(s => mismo(s.id, x.sucursal_id));

  App.pantalla('clientes', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await F6.alcance();
      vistaValida(fCli, a, true);
      if (!fCli.empresaId) { raiz.innerHTML = '<div class="titulo"><div><h1>Clientes</h1></div></div>' + vacio('user', 'Todavía no hay empresas.'); return; }
      const clientes = await clientesDe(fCli.empresaId, true);
      const ab = await abonosPorVenta();
      const deuda = new Map(), vencido = new Map();
      (await Datos.listar('VENTAS', v => mismo(v.empresa_id, fCli.empresaId) && v.tipo_venta === 'CREDITO' && !anulado(v))).forEach(v => {
        const s = saldoVenta(v, ab);
        if (s <= 0.005) return;
        const k = String(v.cliente_id);
        deuda.set(k, red((deuda.get(k) || 0) + s, 2));
        if (v.fecha_vencimiento && diasHasta(v.fecha_vencimiento) < 0) vencido.set(k, red((vencido.get(k) || 0) + s, 2));
      });
      const pend = await pendientesDe('CLIENTES');
      const conDeuda = clientes.filter(x => deuda.get(String(x.id)) > 0);
      const sucsEmpC = (await Datos.listar('SUCURSALES', s => mismo(s.empresa_id, fCli.empresaId))).sort(ordenSuc);
      const nomSucC = id => (sucsEmpC.find(s => mismo(s.id, id)) || {}).nombre || '';
      const aquiId = App.contexto.sucursal && sucsEmpC.some(s => mismo(s.id, App.contexto.sucursal.id)) ? String(App.contexto.sucursal.id) : '';
      raiz.innerHTML = '<div class="titulo"><div><h1>Clientes</h1><p>Clientes de la empresa: los ven todos sus usuarios. Cada cliente pertenece a una sucursal ' +
        '(si no es de la suya, se muestra de cuál es). Para vender a crédito el cliente debe estar registrado.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-principal" data-acc="nuevo">' + ic('mas') + 'Nuevo cliente</button></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Clientes activos</span><b class="cifra">' + clientes.filter(x => x.estado !== 'INACTIVO').length + '</b></div>' +
        '<button class="tarjeta tile' + (fCli.estado === 'DEUDA' ? ' elegida' : '') + '" data-vista="DEUDA"><span>Con deuda</span><b class="cifra' + (conDeuda.length ? ' amarilla' : '') + '">' + conDeuda.length + '</b></button>' +
        '<a class="tarjeta tile" href="#/pagos"><span>Total por cobrar</span><b class="cifra chica">' + bs(Array.from(deuda.values()).reduce((s, x) => s + x, 0)) + '</b></a></div>' +
        '<div class="filtros">' + selectorHtml(fCli, a, { soloEmpresa: true }) +
        '<div class="campo"><label for="clBuscar">Buscar</label><input class="entrada" id="clBuscar" value="' + esc(fCli.buscar) + '" autocomplete="off" placeholder="Nombre, NIT/CI o teléfono"></div>' +
        '<div class="campo corto"><label for="clSuc">Sucursal del cliente</label>' + lista('clSuc', [['', 'Todas']].concat(sucsEmpC.filter(s => s.estado !== 'INACTIVO').map(s => [s.id, s.nombre]), [['__SIN', 'Sin sucursal']]), fCli.sucursal) + '</div>' +
        '<div class="campo corto"><label for="clEstado">Mostrar</label>' + lista('clEstado', [['ACTIVO', 'Activos'], ['DEUDA', 'Con deuda'], ['INACTIVO', 'Inactivos'], ['TODOS', 'Todos']], fCli.estado) + '</div></div>' +
        '<div id="clLista"></div>';
      const pintar = () => {
        const pal = norm(fCli.buscar).split(/\s+/).filter(Boolean);
        const vista = clientes.filter(x => (fCli.estado === 'TODOS' || (fCli.estado === 'DEUDA' ? deuda.get(String(x.id)) > 0 : (fCli.estado === 'INACTIVO') === (x.estado === 'INACTIVO'))) &&
          pal.every(w => norm([x.razon_social, x.nit_ci, x.telefono].join(' ')).indexOf(w) >= 0) &&
          (!fCli.sucursal || (fCli.sucursal === '__SIN' ? !txt(x.sucursal_id) : mismo(x.sucursal_id, fCli.sucursal))));
        const cont = $('#clLista', raiz);
        if (!clientes.length) { cont.innerHTML = vacio('user', '<b>Todavía no hay clientes.</b><br>Regístrelos aquí o desde una venta.', '<button class="btn btn-principal" data-acc="nuevo" style="margin-top:12px">' + ic('mas') + 'Nuevo cliente</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ningún cliente coincide.'); return; }
        const mostrar = vista.slice(0, fCli.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Cliente</th><th>Sucursal</th><th>Teléfono</th><th class="num">Límite de crédito</th><th class="num">Plazo</th>' +
          '<th class="num">Deuda</th><th>Estado</th><th></th></tr></thead><tbody>' +
          mostrar.map(x => {
            const dd = deuda.get(String(x.id)) || 0, vv = vencido.get(String(x.id)) || 0, lim = n0(x.limite_credito);
            return '<tr class="clic' + (x.estado === 'INACTIVO' ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(x.id) + '"><td><b>' + esc(x.razon_social) + '</b>' + etiquetaEnvio(pend[x.id]) +
              (x.nit_ci ? '<span class="sub">NIT/CI ' + esc(x.nit_ci) + '</span>' : '') + '</td>' +
              '<td>' + (!txt(x.sucursal_id) ? '<span class="suave">Sin sucursal</span>' : aquiId && !mismo(x.sucursal_id, aquiId)
                ? '<span class="etiqueta naranja">' + esc(nomSucC(x.sucursal_id)) + '</span>' : esc(nomSucC(x.sucursal_id))) + '</td>' +
              '<td>' + esc(x.telefono || '—') + '</td>' +
              '<td class="num">' + (lim ? bs(lim) : '—') + '</td><td class="num">' + (n0(x.plazo_pago_dias) ? fmt(x.plazo_pago_dias) + ' días' : '—') + '</td>' +
              '<td class="num">' + (dd > 0 ? '<b class="' + (vv > 0 || (lim && dd > lim) ? 'txt-rojo' : 'txt-amarillo') + '">' + bs(dd) + '</b>' + (vv > 0 ? '<span class="sub txt-rojo">vencido ' + bs(vv) + '</span>' : '') : '<span class="suave">—</span>') + '</td>' +
              '<td>' + (x.estado === 'INACTIVO' ? '<span class="etiqueta roja">Inactivo</span>' : '<span class="etiqueta verde">Activo</span>') +
                (esSemanal(x) ? ' <span class="etiqueta naranja">Cuenta semanal</span>' : '') + (soloContado(x) ? ' <span class="etiqueta roja">Solo al contado</span>' : '') + '</td>' +
              '<td class="acc"><div class="acciones-fila">' + (dd > 0 && puedeCobrar() ? '<button class="btn btn-chico btn-azul" data-acc="cobrar" data-id="' + esc(x.id) + '">Cobrar</button>' : '') +
              (puedeEditarCliente(x, a) ? '<button class="btn btn-chico btn-borde" data-acc="editar" data-id="' + esc(x.id) + '">Editar</button>' : '') + '</div></td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' cliente(s).</p>');
      };
      pintar();
      const iB = $('#clBuscar', raiz);
      iB.oninput = () => { fCli.buscar = iB.value; fCli.limite = 50; pintar(); };
      $('#clEstado', raiz).onchange = e => { fCli.estado = e.target.value; fCli.limite = 50; App.refrescarContexto(); };
      $('#clSuc', raiz).onchange = e => { fCli.sucursal = e.target.value; fCli.limite = 50; pintar(); };
      enlazarSelector(raiz, fCli, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const t = ev.target.closest('[data-vista]');
        if (t) { fCli.estado = fCli.estado === t.dataset.vista ? 'ACTIVO' : t.dataset.vista; return App.refrescarContexto(); }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        ev.stopPropagation();
        const x = clientes.find(y => mismo(y.id, b.dataset.id));
        switch (b.dataset.acc) {
          case 'nuevo': if (await formCliente(null, fCli.empresaId)) App.refrescarContexto(); return;
          case 'editar': if (await formCliente(x, fCli.empresaId)) App.refrescarContexto(); return;
          case 'ver': return verCliente(x);
          case 'cobrar': return cobrarCliente(x);
          case 'mas': fCli.limite += 100; return pintar();
        }
      };
    }
  });

  /** Crear / editar cliente. pre: { razon, nit } para un cliente nuevo. Devuelve el id (o null). */
  async function formCliente(cl, empresaId, pre) {
    pre = pre || {};
    // Fase 7.5: sucursal a la que pertenece el cliente (de su misma empresa)
    const a = await F6.alcance();
    // Fase 7.5.1: el ADMIN_GENERAL elige la empresa del cliente nuevo (después no se cambia)
    const elegirEmpresa = esAG() && !cl && !pre.sucursalId && a.empresas.length > 1;   // desde una venta: la empresa del documento
    const empresasAG = elegirEmpresa ? a.empresas.filter(e => e.estado !== 'INACTIVO').slice().sort(porNombre) : [];
    const todasSucs = (await Datos.listar('SUCURSALES', s => s.estado !== 'INACTIVO')).sort(ordenSuc);
    const sucsDeEmpresa = empId => todasSucs.filter(s => mismo(s.empresa_id, empId) && (esAdmin() || a.sucursales.some(x => mismo(x.id, s.id))));
    const permitidas = sucsDeEmpresa(empresaId);
    const nomEmpresa = ((a.empresas.find(e => mismo(e.id, empresaId)) || {}).nombre) || '';
    const ctxSuc = App.contexto.sucursal && permitidas.find(s => mismo(s.id, App.contexto.sucursal.id));
    const sucIni = cl ? txt(cl.sucursal_id) : (pre.sucursalId && permitidas.some(s => mismo(s.id, pre.sucursalId)) ? pre.sucursalId : ((ctxSuc || permitidas[0] || {}).id || ''));
    const sucOpts = (cl && !txt(cl.sucursal_id) ? [['', '— Sin sucursal (toda la empresa) —']] : [])
      .concat(permitidas.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')]));
    return new Promise(listo => {
      const nuevo = !cl;
      cl = cl || {};
      const fm = App.modal({
        titulo: nuevo ? 'Nuevo cliente' : 'Editar cliente', cerrable: false,
        html: '<div class="form-2">' +
          (elegirEmpresa ? campoLista('kEmp', 'Empresa del cliente', empresasAG.map(e => [e.id, e.nombre]), empresaId,
            { clase: 'todo', ayuda: 'El cliente queda en esa empresa: después no se puede pasar a otra.' })
            : esAG() ? '<div class="campo todo"><label>Empresa del cliente</label><div class="entrada" style="background:#f6f7fb">' + esc(nomEmpresa) + '</div>' +
              (nuevo ? '' : '<span class="ayuda">Un cliente no se cambia de empresa.</span>') + '</div>' : '') +
          campo('kRazon', 'Nombre o razón social', nuevo ? (pre.razon || '') : cl.razon_social, { req: true, clase: 'todo', attrs: ' maxlength="100" autocomplete="off"' }) +
          campo('kNit', 'NIT / CI', nuevo ? (pre.nit || '') : cl.nit_ci, { attrs: ' maxlength="20" autocomplete="off"' }) +
          campo('kTel', 'Teléfono / celular', cl.telefono, { tipo: 'tel', attrs: ' maxlength="30"' }) +
          campo('kEmail', 'Correo', cl.email, { tipo: 'email', attrs: ' maxlength="80"' }) +
          campo('kDir', 'Dirección', cl.direccion, { attrs: ' maxlength="150"', ayuda: 'Dato interno: no sale en la cotización ni en la nota de venta.' }) +
          campo('kResp', 'Nombre del responsable', cl.responsable_nombre, { attrs: ' maxlength="100" autocomplete="off"', ayuda: 'Opcional. Con quién se trata en esa empresa.' }) +
          campo('kRespTel', 'Teléfono del responsable', cl.responsable_telefono, { tipo: 'tel', attrs: ' maxlength="30"' }) +
          campoLista('kSuc', 'Sucursal del cliente', sucOpts.length ? sucOpts : [['', '—']], sucIni, { ayuda: 'Todos los usuarios de la empresa ven al cliente; se muestra a qué sucursal pertenece.' +
            (esAdmin() ? '' : ' Solo puede elegir sus sucursales.') }) +
          '<div class="seccion-form">Crédito</div>' +
          campoNum('kLim', 'Límite de crédito (Bs)', cl.limite_credito, { ayuda: 'Si la deuda lo supera, solo se avisa (no se bloquea). Vacío o 0 = sin límite.' }) +
          campoNum('kPlazo', 'Plazo de pago (días)', cl.plazo_pago_dias, { ayuda: 'Para la fecha de vencimiento de sus ventas a crédito.' }) +
          '<div class="campo todo"><label class="check"><input type="checkbox" id="kSem"' + (esSemanal(cl) ? ' checked' : '') + (esAdmin() ? '' : ' disabled') + '>' +
          '<span><b>Cuenta semanal</b><small>Para un cliente que retira mercadería y paga por semana (ej. un revendedor). Sus ventas se guardan directo a crédito ' +
          '(sin pasar por caja, también las del vendedor), vencen el sábado y se ven por semana (lunes a domingo).' + (esAdmin() ? '' : ' Solo un administrador lo cambia.') + '</small></span></label></div>' +
          '<div class="campo todo"><label class="check"><input type="checkbox" id="kSolo"' + (soloContado(cl) ? ' checked' : '') + (esAdmin() ? '' : ' disabled') + '>' +
          '<span><b>Solo paga al contado</b><small>Si alguien quiere venderle a crédito, la app pide que un administrador lo autorice.' + (esAdmin() ? '' : ' Solo un administrador lo cambia.') + '</small></span></label></div>' +
          (nuevo ? '' : campoLista('kEstado', 'Estado', [['ACTIVO', 'Activo'], ['INACTIVO', 'Inactivo']], cl.estado || 'ACTIVO')) +
          '</div><div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
          try {
            const razon = txt($('#kRazon', m).value);
            if (!razon) return mensaje(m, 'Escriba el nombre o razón social.');
            const empDestino = $('#kEmp', m) ? $('#kEmp', m).value : empresaId;
            const otros = (await clientesDe(empDestino, true)).filter(x => !mismo(x.id, cl.id));
            if (otros.some(x => norm(x.razon_social) === norm(razon)) && !(await App.confirmar('Nombre repetido', 'Ya hay un cliente llamado «' + razon + '». ¿Guardar igual?', 'Guardar'))) return false;
            const nit = txt($('#kNit', m).value);
            if (nit && otros.some(x => txt(x.nit_ci) === nit) && !(await App.confirmar('NIT / CI repetido', 'Otro cliente tiene el NIT/CI ' + nit + '. ¿Guardar igual?', 'Guardar'))) return false;
            const fila = { razon_social: razon, nit_ci: nit, telefono: txt($('#kTel', m).value), email: txt($('#kEmail', m).value), direccion: txt($('#kDir', m).value),
              limite_credito: leerNumero(m, 'kLim', 'el límite de crédito'), plazo_pago_dias: leerNumero(m, 'kPlazo', 'el plazo', { dec: 0 }) };
            fila.responsable_nombre = txt($('#kResp', m).value); fila.responsable_telefono = txt($('#kRespTel', m).value);
            if (esAdmin()) {
              fila.cuenta_semanal = $('#kSem', m).checked ? 'SI' : 'NO';
              fila.solo_contado = $('#kSolo', m).checked ? 'SI' : 'NO';
              if (fila.solo_contado === 'SI' && fila.cuenta_semanal === 'SI') return mensaje(m, 'La cuenta semanal es a crédito: elija «Cuenta semanal» o «Solo paga al contado», no los dos.');
            }
            fila.sucursal_id = $('#kSuc', m).value;
            if (nuevo && !fila.sucursal_id) return mensaje(m, 'Elija la sucursal del cliente.');
            if (fila.sucursal_id && !todasSucs.some(x => mismo(x.id, fila.sucursal_id) && mismo(x.empresa_id, nuevo ? empDestino : cl.empresa_id))) return mensaje(m, 'La sucursal debe ser de la empresa del cliente.');
            if (nuevo) Object.assign(fila, { id: U.uuid(), empresa_id: empDestino, estado: 'ACTIVO' });
            else Object.assign(fila, { id: cl.id, estado: $('#kEstado', m).value });
            await Datos.guardar('CLIENTES', fila);
            App.aviso('Cliente guardado', 'ok');
            if (nuevo && !mismo(empDestino, fCli.empresaId)) fCli.empresaId = empDestino;   // la lista de Clientes pasa a esa empresa
            listo(fila.id);
            return true;
          } catch (e) { return mensaje(m, e.message || String(e)); }
        } }]
      });
      const selEmp = $('#kEmp', fm);
      if (selEmp) selEmp.onchange = () => {
        const ops = sucsDeEmpresa(selEmp.value);
        $('#kSuc', fm).innerHTML = ops.length ? ops.map(s => '<option value="' + esc(s.id) + '">' + esc(s.nombre + (s.es_central === 'SI' ? ' (central)' : '')) + '</option>').join('')
          : '<option value="">— La empresa no tiene sucursales —</option>';
      };
    });
  }

  async function verCliente(cl) {
    const ab = await abonosPorVenta();
    const ventas = (await Datos.listar('VENTAS', v => mismo(v.cliente_id, cl.id))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const vig = ventas.filter(v => !anulado(v) && !porCobrar(v));
    const deuda = red(vig.reduce((s, v) => s + Math.max(saldoVenta(v, ab), 0), 0), 2);
    const vencido = red(vig.filter(v => v.fecha_vencimiento && diasHasta(v.fecha_vencimiento) < 0).reduce((s, v) => s + Math.max(saldoVenta(v, ab), 0), 0), 2);
    const comprado = red(vig.reduce((s, v) => s + n0(v.total), 0), 2);
    const pagos = (await Datos.listar('PAGOS_CLIENTES', p => mismo(p.cliente_id, cl.id))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const metodos = await metodosPago();
    const sucCl = cl.sucursal_id ? await Datos.obtener('SUCURSALES', cl.sucursal_id) : null;
    const aCl = await F6.alcance();
    const html = '<div class="rejilla" style="margin-bottom:12px"><div class="tarjeta">' +
      '<div class="dato"><span>NIT / CI</span><b>' + esc(cl.nit_ci || '—') + '</b></div><div class="dato"><span>Teléfono</span><b>' + esc(cl.telefono || '—') + '</b></div>' +
      '<div class="dato"><span>Sucursal</span><b>' + esc(sucCl ? sucCl.nombre : 'Sin sucursal (toda la empresa)') + '</b></div>' +
      '<div class="dato"><span>Correo</span><b>' + esc(cl.email || '—') + '</b></div><div class="dato"><span>Dirección</span><b>' + esc(cl.direccion || '—') + '</b></div>' +
      '<div class="dato"><span>Responsable</span><b>' + esc([cl.responsable_nombre, cl.responsable_telefono].filter(Boolean).join(' · ') || '—') + '</b></div>' +
      (soloContado(cl) ? '<div class="dato"><span>Forma de pago</span><b><span class="etiqueta roja">Solo al contado</span></b></div>' : '') + '</div>' +
      '<div class="tarjeta"><div class="dato"><span>Compras (vigentes)</span><b>' + vig.length + ' · ' + bs(comprado) + '</b></div>' +
      '<div class="dato"><span>Deuda</span><b class="' + (deuda > 0 ? 'txt-rojo' : 'txt-verde') + '">' + bs(deuda) + '</b></div>' +
      (vencido > 0 ? '<div class="dato"><span>Vencido</span><b class="txt-rojo">' + bs(vencido) + '</b></div>' : '') +
      '<div class="dato"><span>Límite de crédito</span><b>' + (n0(cl.limite_credito) ? bs(cl.limite_credito) : 'Sin límite') + '</b></div>' +
      '<div class="dato"><span>Plazo</span><b>' + (n0(cl.plazo_pago_dias) ? fmt(cl.plazo_pago_dias) + ' días' : '—') + '</b></div></div></div>' +
      '<h3 class="sub-titulo">Ventas</h3>' + (ventas.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th><th>Tipo</th><th class="num">Total</th><th class="num">Saldo</th></tr></thead><tbody>' +
        ventas.slice(0, 60).map(v => { const s = saldoVenta(v, ab); return '<tr class="clic' + (anulado(v) ? ' inactivo' : '') + '" data-venta="' + esc(v.id) + '"><td class="mono">' + esc(v.numero) + '</td><td>' + fechaCorta(v.fecha) + '</td>' +
          '<td>' + (anulado(v) ? '<span class="etiqueta roja">Anulada</span>' : porCobrar(v) ? '<span class="etiqueta naranja">Por cobrar</span>' : v.tipo_venta === 'CREDITO' ? 'Crédito' + (v.fecha_vencimiento ? '<span class="sub">vence ' + fechaCorta(v.fecha_vencimiento) + '</span>' : '') : 'Contado') + '</td>' +
          '<td class="num">' + bs(v.total) + '</td><td class="num">' + (s > 0.005 ? '<b class="txt-rojo">' + bs(s) + '</b>' : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="nota">Todavía no tiene ventas.</p>') +
      (pagos.length ? '<h3 class="sub-titulo">Pagos (abonos)</h3><div class="tabla-env"><table class="tabla compacta"><tbody>' +
        pagos.slice(0, 40).map(p => '<tr' + (anulado(p) ? ' class="inactivo"' : '') + '><td class="mono">' + esc(p.numero) + '</td><td>' + fechaCorta(p.fecha) + '</td><td>' + esc(nombreMetodo(metodos, p.metodo_pago)) +
          '</td><td class="num">' + bs(p.monto) + (anulado(p) ? ' <span class="etiqueta roja">Anulado</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '');
    const botones = [];
    if (esSemanal(cl)) botones.push({ t: 'Estado semanal', clase: 'btn-borde', accion: () => { verEstadoSemanal(cl); return false; } });
    if (deuda > 0 && puedeCobrar()) botones.push({ t: 'Cobrar', clase: 'btn-azul', accion: () => { cobrarCliente(cl); } });
    if (puedeEditarCliente(cl, aCl)) botones.push({ t: 'Editar', clase: 'btn-borde', accion: async () => { if (await formCliente(cl, cl.empresa_id)) App.refrescarContexto(); } });
    botones.push({ t: 'Cerrar', clase: 'btn-principal' });
    const f = modalAncho({ titulo: cl.razon_social, html: html, botones: botones });
    f.addEventListener('click', ev => { const tr = ev.target.closest('[data-venta]'); if (tr) verDocumento('VENTA', tr.dataset.venta); });
  }

  // ============================================================
  //  Fase 7.4: ESTADO DE CUENTA SEMANAL
  //  Por semana (lunes a domingo): vendido (ventas a crédito), pagado (pago inicial + abonos hechos esa semana),
  //  saldo anterior y saldo. El saldo que queda pasa a la semana siguiente.
  // ============================================================
  async function estadoSemanal(clienteId) {
    const ventas = (await Datos.listar('VENTAS', v => mismo(v.cliente_id, clienteId) && v.tipo_venta === 'CREDITO' && !anulado(v) && !porCobrar(v)))
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const pagos = (await Datos.listar('PAGOS_CLIENTES', p => mismo(p.cliente_id, clienteId) && !anulado(p)))
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const mapa = new Map();
    const sem = k => { if (!mapa.has(k)) mapa.set(k, { lunes: k, ventas: [], pagos: [], vendido: 0, pagado: 0 }); return mapa.get(k); };
    ventas.forEach(v => {
      const x = sem(lunesDe(v.fecha));
      x.ventas.push(v); x.vendido = red(x.vendido + n0(v.total), 2);
      if (n0(v.pagado_inicial) > 0) { x.pagos.push({ inicial: true, numero: v.numero, fecha: v.fecha, monto: n0(v.pagado_inicial), metodo: 'Pago al vender' }); x.pagado = red(x.pagado + n0(v.pagado_inicial), 2); }
    });
    pagos.forEach(p => { const x = sem(lunesDe(p.fecha)); x.pagos.push({ pago: p, numero: p.numero, fecha: p.fecha, monto: n0(p.monto), metodo: p.metodo_pago }); x.pagado = red(x.pagado + n0(p.monto), 2); });
    let anterior = 0;
    const semanas = Array.from(mapa.values()).sort((a, b) => a.lunes.localeCompare(b.lunes)).map(x => {
      x.anterior = anterior; x.saldo = red(anterior + x.vendido - x.pagado, 2); anterior = x.saldo; return x;
    });
    return { semanas: semanas, saldo: anterior };
  }

  const fEst = { todas: false };
  async function verEstadoSemanal(cl) {
    const e = await estadoSemanal(cl.id);
    const metodos = await metodosPago();
    const nomUsu = await nombresUsuarios();
    const hoyL = lunesDe(hoy());
    const lim = n0(cl.limite_credito);
    const f = modalAncho({
      titulo: 'Estado de cuenta semanal · ' + cl.razon_social,
      html: '<div class="tiles"><div class="tarjeta tile"><span>Saldo total</span><b class="cifra chica' + (e.saldo > 0.005 ? ' amarilla' : '') + '">' + bs(e.saldo) + '</b></div>' +
        '<div class="tarjeta tile"><span>Esta semana vence</span><b class="cifra chica">Sáb ' + dm(sabadoDe(hoy())) + '</b></div>' +
        '<div class="tarjeta tile"><span>Límite de deuda</span><b class="cifra chica' + (lim > 0 && e.saldo > lim ? ' roja' : '') + '">' + (lim > 0 ? bs(lim) : 'Sin límite') + '</b></div></div>' +
        '<p class="nota">Semana de <b>lunes a domingo</b>. Vendido = ventas a crédito de la semana. Pagado = pagos registrados esa semana. Lo que falta pasa a la semana siguiente como <b>saldo anterior</b>. ' +
        'Un pago se aplica primero a las ventas más antiguas.</p><div id="esLista"></div>',
      botones: [{ t: 'Enviar PDF', clase: 'btn-principal', accion: () => { PDFDoc.estadoSemanal(cl); return false; } },
        { t: 'Imprimir', clase: 'btn-azul', accion: () => { imprimirEstadoSemanal(cl); return false; } }]
        .concat(e.saldo > 0.005 && puedeCobrar() ? [{ t: 'Registrar pago', clase: 'btn-borde', accion: () => { cobrarCliente(cl); } }] : [])
        .concat([{ t: 'Cerrar', clase: 'btn-principal' }])
    });
    const pintar = () => {
      const lista = e.semanas.slice().reverse();
      const ver = fEst.todas ? lista : lista.slice(0, 12);
      $('#esLista', f).innerHTML = !lista.length ? vacio('wallet', 'Este cliente todavía no tiene ventas a crédito.')
        : '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Semana</th><th class="num">Notas</th><th class="num">Saldo anterior</th><th class="num">Vendido</th>' +
          '<th class="num">Pagado</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          ver.map(x => '<tr class="clic' + (x.lunes === hoyL ? ' es-actual' : '') + '" data-sem="' + x.lunes + '"><td><b>' + textoSemana(x.lunes) + '</b>' + (x.lunes === hoyL ? ' <span class="etiqueta naranja">Esta semana</span>' : '') + '</td>' +
            '<td class="num">' + x.ventas.length + '</td><td class="num">' + (x.anterior ? bs(x.anterior) : '—') + '</td><td class="num">' + bs(x.vendido) + '</td>' +
            '<td class="num">' + (x.pagado ? '<span class="txt-verde">' + bs(x.pagado) + '</span>' : '—') + '</td>' +
            '<td class="num"><b class="' + (x.saldo > 0.005 ? (x.lunes < hoyL ? 'txt-rojo' : '') : 'txt-verde') + '">' + bs(x.saldo) + '</b></td>' +
            '<td class="acc"><button type="button" class="btn btn-chico btn-borde" data-sem="' + x.lunes + '">Ver</button></td></tr>').join('') +
          '</tbody></table></div>' + (lista.length > ver.length ? '<div class="mas-centro"><button type="button" class="btn btn-borde" data-es-todas="1">Mostrar las ' + lista.length + ' semanas</button></div>' : '');
    };
    pintar();
    f.addEventListener('click', ev => {
      if (ev.target.closest('[data-es-todas]')) { fEst.todas = true; return pintar(); }
      const r = ev.target.closest('[data-sem]');
      if (!r) return;
      const x = e.semanas.find(y => y.lunes === r.dataset.sem);
      if (!x) return;
      const m = modalAncho({
        titulo: 'Semana ' + textoSemana(x.lunes) + ' · ' + cl.razon_social,
        html: '<div class="tiles"><div class="tarjeta tile"><span>Saldo anterior</span><b class="cifra chica">' + bs(x.anterior) + '</b></div>' +
          '<div class="tarjeta tile"><span>Vendido (' + x.ventas.length + ' notas)</span><b class="cifra chica">' + bs(x.vendido) + '</b></div>' +
          '<div class="tarjeta tile"><span>Pagado</span><b class="cifra chica verde">' + bs(x.pagado) + '</b></div>' +
          '<div class="tarjeta tile"><span>Saldo de la semana</span><b class="cifra chica' + (x.saldo > 0.005 ? ' amarilla' : '') + '">' + bs(x.saldo) + '</b></div></div>' +
          '<h3 class="sub-titulo">Notas de venta</h3>' + (x.ventas.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th><th>Vendió</th><th class="num">Total</th></tr></thead><tbody>' +
            x.ventas.map(v => '<tr class="clic" data-venta="' + esc(v.id) + '"><td class="mono">' + esc(v.numero) + '</td><td>' + esc(U.fechaCorta(v.fecha)) + '</td><td>' + esc(nomUsu(v.creado_por)) + '</td><td class="num">' + bs(v.total) + '</td></tr>').join('') +
            '</tbody></table></div>' : '<p class="nota">Sin ventas esta semana.</p>') +
          '<h3 class="sub-titulo">Pagos</h3>' + (x.pagos.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th><th>Método</th><th class="num">Monto</th><th></th></tr></thead><tbody>' +
            x.pagos.map(p => '<tr><td class="mono">' + esc(p.numero) + '</td><td>' + esc(U.fechaCorta(p.fecha)) + '</td><td>' + esc(p.inicial ? p.metodo : nombreMetodo(metodos, p.metodo)) + '</td>' +
              '<td class="num">' + bs(p.monto) + '</td><td class="acc">' + (p.pago ? '<button type="button" class="btn btn-chico btn-borde" data-recibo="' + esc(p.pago.id) + '">Recibo</button>' : '') + '</td></tr>').join('') +
            '</tbody></table></div>' : '<p class="nota">Sin pagos esta semana.</p>'),
        botones: [{ t: 'Cerrar', clase: 'btn-principal' }]
      });
      m.addEventListener('click', ev2 => {
        const tv = ev2.target.closest('[data-venta]'); if (tv) return verDocumento('VENTA', tv.dataset.venta);
        const rb = ev2.target.closest('[data-recibo]'); if (rb) return imprimirRecibo(rb.dataset.recibo);
      });
    });
  }

  /** PDF del estado de cuenta semanal (resumen de todas las semanas + detalle de las últimas 8). */
  async function imprimirEstadoSemanal(cl) {
    const w = window.open('', '_blank');
    if (!w) { App.aviso('El navegador bloqueó la ventana nueva. Permita las ventanas emergentes para esta app.', 'error', 8); return; }
    try {
      const e = await estadoSemanal(cl.id);
      const emp = await Datos.obtener('EMPRESAS', cl.empresa_id) || {};
      const metodos = await metodosPago();
      const c1 = App.colorValido(emp.color_principal) || '#0f132e', c2 = App.colorValido(emp.color_secundario) || '#fe9f31', t1 = App.textoSobre(c1);
      const logo = emp.logo_url ? Catalogo.urlImagen(emp.logo_url) : '';
      const det = e.semanas.slice(-8).reverse();
      w.document.open();
      w.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>' + esc('Estado de cuenta - ' + cl.razon_social + ' - ' + hoy()) + '</title><style>' +
        '@page{size:letter;margin:12mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d2033;font-size:11.5px;background:#e9ebf1}' +
        '.barra{position:sticky;top:0;display:flex;justify-content:center;gap:10px;padding:10px;background:#0f132e;color:#fff}.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:9px 16px;background:#fe9f31;color:#0f132e;cursor:pointer}' +
        '.hoja{width:216mm;margin:12px auto;padding:12mm;background:#fff}.cab{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px 10px 0 0;background:' + c1 + ';color:' + t1 + '}' +
        '.cab img{width:52px;height:52px;object-fit:contain;border-radius:8px;padding:2px}.cab .e{flex:1}.cab .e b{display:block;font-size:18px}.cab .d{background:#fff;color:#1d2033;border-radius:8px;padding:6px 10px;text-align:right}' +
        '.cab .d b{display:block;color:' + c1 + '}.linea{height:4px;background:' + c2 + ';margin-bottom:10px}.datos{display:flex;justify-content:space-between;gap:10px;margin-bottom:10px}' +
        '.saldo{font-size:18px;font-weight:700}table{width:100%;border-collapse:collapse;margin-bottom:10px}th{background:' + c1 + ';color:' + t1 + ';text-align:left;padding:5px;font-size:10px}' +
        'td{padding:5px;border-bottom:1px solid #e3e5ec}.num{text-align:right}h3{margin:14px 0 4px;font-size:13px;color:' + c1 + '}.sem{page-break-inside:avoid}' +
        '@media print{body{background:#fff}.barra{display:none}.hoja{width:auto;margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>' +
        '<div class="barra"><span>Estado de cuenta semanal</span><button onclick="window.print()">Imprimir / Guardar como PDF</button></div><div class="hoja">' +
        '<div class="cab">' + (logo ? '<img src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') + '<div class="e"><b>' + esc(emp.nombre || '') + '</b>' + esc(emp.slogan || '') + '</div>' +
        '<div class="d"><b>ESTADO DE CUENTA</b>al ' + esc(fechaCorta(hoy())) + '</div></div><div class="linea"></div>' +
        '<div class="datos"><div>Cliente: <b>' + esc(cl.razon_social) + '</b>' + (cl.nit_ci ? ' · NIT/CI ' + esc(cl.nit_ci) : '') + '<br>Semana de lunes a domingo · las ventas vencen el sábado.</div>' +
        '<div class="num">Saldo total<br><span class="saldo">' + U.bs(e.saldo) + '</span></div></div>' +
        '<table><thead><tr><th>Semana</th><th class="num">Notas</th><th class="num">Saldo anterior</th><th class="num">Vendido</th><th class="num">Pagado</th><th class="num">Saldo</th></tr></thead><tbody>' +
        e.semanas.slice().reverse().map(x => '<tr><td>' + textoSemana(x.lunes) + '</td><td class="num">' + x.ventas.length + '</td><td class="num">' + U.bs(x.anterior) + '</td><td class="num">' + U.bs(x.vendido) +
          '</td><td class="num">' + U.bs(x.pagado) + '</td><td class="num"><b>' + U.bs(x.saldo) + '</b></td></tr>').join('') + '</tbody></table>' +
        det.map(x => '<div class="sem"><h3>Semana ' + textoSemana(x.lunes) + ' · saldo ' + U.bs(x.saldo) + '</h3><table><thead><tr><th>Nota de venta</th><th>Fecha</th><th class="num">Total</th></tr></thead><tbody>' +
          (x.ventas.map(v => '<tr><td>' + esc(v.numero) + '</td><td>' + esc(fechaCorta(v.fecha)) + '</td><td class="num">' + U.bs(v.total) + '</td></tr>').join('') || '<tr><td colspan="3">Sin ventas</td></tr>') +
          '</tbody></table>' + (x.pagos.length ? '<table><thead><tr><th>Pago</th><th>Fecha</th><th>Método</th><th class="num">Monto</th></tr></thead><tbody>' +
            x.pagos.map(p => '<tr><td>' + esc(p.numero) + '</td><td>' + esc(fechaCorta(p.fecha)) + '</td><td>' + esc(p.inicial ? p.metodo : nombreMetodo(metodos, p.metodo)) + '</td><td class="num">' + U.bs(p.monto) + '</td></tr>').join('') +
            '</tbody></table>' : '') + '</div>').join('') +
        '</div></body></html>');
      w.document.close();
    } catch (err) {
      try { w.close(); } catch (e2) { /* nada */ }
      App.aviso('No se pudo preparar el estado de cuenta: ' + (err.message || err), 'error', 7);
    }
  }

  async function cobrarCliente(cl) {
    const ventas = await Datos.listar('VENTAS', v => mismo(v.cliente_id, cl.id) && v.tipo_venta === 'CREDITO' && !anulado(v));
    return formAbono({ cliente: cl, ventas: ventas });
  }

  // ============================================================
  //  COBRO DE DEUDA (abono): se reparte empezando por la venta que vence primero
  // ============================================================
  async function formAbono(op) {
    const ab = await abonosPorVenta();
    const ventas = op.ventas.map(v => ({ v: v, saldo: saldoVenta(v, ab) })).filter(o => o.saldo > 0.005)
      .sort((p, q) => String(p.v.fecha_vencimiento || '9').localeCompare(String(q.v.fecha_vencimiento || '9')) || String(p.v.fecha).localeCompare(String(q.v.fecha)));
    if (!ventas.length) { App.aviso('No hay saldo pendiente.', 'info'); return; }
    const total = red(ventas.reduce((s, o) => s + o.saldo, 0), 2);
    const a = await F6.alcance();
    const sucs = a.sucursales.filter(s => mismo(s.empresa_id, op.cliente.empresa_id)).sort(ordenSuc);
    if (!sucs.length) { App.aviso('No tiene una sucursal de esta empresa para registrar el cobro.', 'error'); return; }
    const suc0 = (App.contexto.sucursal && sucs.find(s => mismo(s.id, App.contexto.sucursal.id))) || sucs.find(s => mismo(s.id, ventas[0].v.sucursal_id)) || sucs[0];
    const metodos = await metodosPago();
    const varias = ventas.length > 1;
    const f = App.modal({
      titulo: 'Cobro a ' + op.cliente.razon_social,
      html: '<p class="nota">' + (varias ? ventas.length + ' ventas con saldo. El pago se aplica primero a la que vence antes.' : 'Venta ' + esc(ventas[0].v.numero) + '.') +
        ' Saldo total: <b>' + bs(total) + '</b>.</p><div class="form-2">' +
        campoNum('pMonto', 'Monto que paga (Bs)', total, { req: true }) +
        campoLista('pMetodo', 'Método de pago', metodos, 'EFECTIVO') +
        campo('pRef', 'Referencia', '', { ph: 'N.º de transferencia, comprobante…', attrs: ' maxlength="60"' }) +
        (sucs.length > 1 ? campoLista('pSuc', 'Se cobra en la caja de', sucs.map(s => [s.id, s.nombre]), suc0.id) : '') +
        campo('pObs', 'Observación', '', { clase: 'todo', attrs: ' maxlength="150"' }) +
        campoComprobante('pComp') + '</div><div id="pReparto"></div><div id="pCaja"></div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Registrar pago', clase: 'btn-principal', accion: m => guardar(m) }]
    });
    const sucActual = () => sucs.find(s => mismo(s.id, $('#pSuc', f) ? $('#pSuc', f).value : suc0.id)) || suc0;
    const repartir = monto => {
      let resto = red(monto, 2);
      return ventas.map(o => { const x = red(Math.min(resto, o.saldo), 2); resto = red(resto - x, 2); return { v: o.v, saldo: o.saldo, monto: x }; }).filter(r => r.monto > 0);
    };
    const pintar = async () => {
      const mo = num($('#pMonto', f).value) || 0;
      const r = repartir(mo);
      if (esSemanal(op.cliente) && mo > 0) {
        const g = new Map();
        ventas.forEach(o => { const k = lunesDe(o.v.fecha); const x = r.find(y => y.v === o.v); const s0 = g.get(k) || { k: k, debe: 0, paga: 0 };
          s0.debe = red(s0.debe + o.saldo, 2); s0.paga = red(s0.paga + (x ? x.monto : 0), 2); g.set(k, s0); });
        $('#pReparto', f).innerHTML = '<div class="tabla-env" style="margin-bottom:10px"><table class="tabla compacta"><thead><tr><th>Semana</th><th class="num">Debía</th><th class="num">Se paga</th><th class="num">Queda</th></tr></thead><tbody>' +
          Array.from(g.values()).sort((a, b) => a.k.localeCompare(b.k)).map(x => '<tr><td>' + textoSemana(x.k) + '</td><td class="num">' + bs(x.debe) + '</td><td class="num"><b>' + (x.paga ? bs(x.paga) : '—') + '</b></td>' +
            '<td class="num' + (red(x.debe - x.paga, 2) > 0.005 ? ' txt-rojo' : ' txt-verde') + '">' + bs(red(x.debe - x.paga, 2)) + '</td></tr>').join('') + '</tbody></table></div>' +
          (mo > total + 0.005 ? '<div class="msg msg-error">El monto es mayor que el saldo (' + bs(total) + ').</div>' : '');
      } else
      $('#pReparto', f).innerHTML = (varias && mo > 0 ? '<div class="tabla-env" style="margin-bottom:10px"><table class="tabla compacta"><thead><tr><th>Venta</th><th>Vence</th><th class="num">Saldo</th><th class="num">Se paga</th></tr></thead><tbody>' +
        ventas.map(o => { const x = r.find(y => y.v === o.v); return '<tr><td class="mono">' + esc(o.v.numero) + '</td><td>' + fechaCorta(o.v.fecha_vencimiento) + '</td><td class="num">' + bs(o.saldo) +
          '</td><td class="num"><b>' + (x ? bs(x.monto) : '—') + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        (mo > total + 0.005 ? '<div class="msg msg-error">El monto es mayor que el saldo (' + bs(total) + ').</div>' : '');
      const caja = await cajaAbierta(sucActual().id);
      $('#pCaja', f).innerHTML = caja ? '<p class="nota">Se registra en la caja <b>' + esc(caja.numero) + '</b>.</p>'
        : '<div class="msg msg-aviso">No hay caja abierta en ' + esc(sucActual().nombre) + '. Al guardar se le pedirá abrirla.</div>';
    };
    $('#pMonto', f).addEventListener('input', pintar);
    if ($('#pSuc', f)) $('#pSuc', f).addEventListener('change', pintar);
    pintar();

    async function guardar(m) {
      try {
        const monto = leerNumero(m, 'pMonto', 'el monto', { req: true, mayorCero: true });
        if (monto > total + 0.005) return mensaje(m, 'El monto no puede ser mayor que el saldo (' + bs(total) + ').');
        const suc = sucActual();
        const caja = (await cajaAbierta(suc.id)) || await abrirCaja(suc);
        if (!caja) return mensaje(m, 'Para registrar el cobro hay que abrir la caja de la sucursal.');
        const reparto = repartir(monto);
        const id = U.uuid(), numPago = await Datos.numero('PCL', suc.id), fechaPago = U.ahoraISO();
        const regs = [{ tabla: 'PAGOS_CLIENTES', fila: { id: id, numero: numPago, empresa_id: suc.empresa_id, sucursal_id: suc.id, caja_id: caja.id,
          cliente_id: op.cliente.id, fecha: fechaPago, monto: monto, metodo_pago: $('#pMetodo', m).value, referencia: txt($('#pRef', m).value),
          observacion: txt($('#pObs', m).value), estado: 'ACTIVO' } }];
        reparto.forEach(r => regs.push({ tabla: 'PAGOS_CLIENTES_DETALLE', fila: { id: U.uuid(), pago_id: id, venta_id: r.v.id, monto_aplicado: r.monto } }));
        await Datos.guardarVarios(regs);
        const archivo = ($('#pComp', m).files || [])[0] || null;
        subirComprobante(archivo, nombreComprobante(reparto.length === 1 ? reparto[0].v.numero : numPago, fechaPago), 'PAGOS_CLIENTES', id);
        App.aviso('Cobro registrado: ' + bs(monto) + (reparto.length > 1 ? ' en ' + reparto.length + ' ventas' : ''), 'ok');
        refrescarPantalla();
        // Constancia: recibo para imprimir / firmar (sobre todo en efectivo)
        setTimeout(() => App.modal({ titulo: 'Cobro registrado · ' + numPago,
          html: '<p style="margin:0 0 8px;line-height:1.5">Se registró el pago de <b>' + bs(monto) + '</b> de ' + esc(op.cliente.razon_social) + '.</p>' +
            '<p class="nota" style="margin:0">Imprima el <b>recibo</b> y entréguelo al cliente; puede guardar una copia firmada por el cliente como constancia' +
            (archivo ? '.' : ' (y fotografiarla con "Subir comprobante").') + '</p>',
          botones: [{ t: 'Cerrar' }, { t: 'Ticket', clase: 'btn-borde', accion: () => { ticketRecibo(id); return false; } },
            { t: 'Imprimir recibo', clase: 'btn-borde', accion: () => { imprimirRecibo(id); return false; } },
            { t: 'Enviar recibo PDF', clase: 'btn-principal', accion: () => { PDFDoc.recibo(id); } }] }), 80);
        return true;
      } catch (e) { return mensaje(m, e.message || String(e)); }
    }
  }

  // ============================================================
  //  PANTALLA: COTIZACIONES
  // ============================================================
  const fCot = { empresaId: '', sucursalId: '', estado: 'VIGENTE', buscar: '', desde: '', hasta: '', limite: 50 };

  App.pantalla('cotizaciones', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await F6.alcance();
      vistaValida(fCot, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Cotizaciones</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fCot, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const cots = (await Datos.listar('COTIZACIONES', x => ids.has(String(x.sucursal_id)))).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
      const textoProd = new Map();
      (await Datos.listar('COTIZACIONES_DETALLE')).forEach(d => textoProd.set(String(d.cotizacion_id), (textoProd.get(String(d.cotizacion_id)) || '') + ' ' + d.codigo + ' ' + d.descripcion));
      const nomUsu = await nombresUsuarios();
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      const pend = await pendientesDe('COTIZACIONES');
      const est = new Map(cots.map(x => [String(x.id), estadoCot(x)]));
      const vig = cots.filter(x => est.get(String(x.id)) === 'VIGENTE');
      const mes = hoy().slice(0, 7);
      const vendidasMes = cots.filter(x => est.get(String(x.id)) === 'VENDIDA' && String(x.actualizado_en || x.fecha).slice(0, 7) === mes).length;
      const tile = (v, t, cifra, clase) => '<button class="tarjeta tile' + (fCot.estado === v ? ' elegida' : '') + '" data-vista="' + v + '"><span>' + t + '</span><b class="cifra' + (clase ? ' ' + clase : '') + '">' + cifra + '</b></button>';

      raiz.innerHTML = '<div class="titulo"><div><h1>Cotizaciones</h1><p>Válidas por unos días; se convierten en nota de venta. Al editar una cotización se anula y se crea otra con nuevo número.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-principal" data-acc="nueva">' + ic('mas') + 'Nueva cotización</button></div></div>' +
        '<div class="tiles">' + tile('VIGENTE', 'Vigentes', vig.length, vig.length ? 'verde' : '') +
        '<div class="tarjeta tile"><span>Total vigente</span><b class="cifra chica">' + bs(vig.reduce((s, x) => s + n0(x.total), 0)) + '</b></div>' +
        tile('VENCIDA', 'Vencidas', cots.filter(x => est.get(String(x.id)) === 'VENCIDA').length) +
        tile('VENDIDA', 'Vendidas este mes', vendidasMes) + '</div>' +
        '<div class="filtros">' + selectorHtml(fCot, a, { todas: true }) +
        '<div class="campo"><label for="ctBuscar">Buscar</label><input class="entrada" id="ctBuscar" value="' + esc(fCot.buscar) + '" autocomplete="off" placeholder="Número, cliente, NIT o producto"></div>' +
        '<div class="campo corto"><label for="ctEstado">Estado</label>' + lista('ctEstado', [['VIGENTE', 'Vigentes'], ['VENCIDA', 'Vencidas'], ['VENDIDA', 'Vendidas'], ['ANULADA', 'Anuladas / reemplazadas'], ['TODAS', 'Todas']], fCot.estado) + '</div>' +
        '<div class="campo corto"><label for="ctPeriodo">Periodo</label>' + lista('ctPeriodo', PERIODOS, '') + '</div>' +
        '<div class="campo corto"><label for="ctDesde">Desde</label><input class="entrada" type="date" id="ctDesde" value="' + esc(fCot.desde) + '"></div>' +
        '<div class="campo corto"><label for="ctHasta">Hasta</label><input class="entrada" type="date" id="ctHasta" value="' + esc(fCot.hasta) + '"></div></div>' +
        '<div id="ctLista"></div>';

      const pintar = () => {
        const pal = norm(fCot.buscar).split(/\s+/).filter(Boolean);
        const vista = cots.filter(x => {
          const e = est.get(String(x.id));
          if (fCot.estado !== 'TODAS' && !(fCot.estado === 'ANULADA' ? (e === 'ANULADA' || e === 'REEMPLAZADA') : e === fCot.estado)) return false;
          const f0 = String(x.fecha).slice(0, 10);
          if (fCot.desde && f0 < fCot.desde) return false;
          if (fCot.hasta && f0 > fCot.hasta) return false;
          const t = norm([x.numero, x.cliente_nombre, x.cliente_nit, textoProd.get(String(x.id))].join(' '));
          return pal.every(w => t.indexOf(w) >= 0);
        });
        const cont = $('#ctLista', raiz);
        if (!cots.length) { cont.innerHTML = vacio('clipboard', '<b>Todavía no hay cotizaciones.</b>', '<button class="btn btn-principal" data-acc="nueva" style="margin-top:12px">' + ic('mas') + 'Nueva cotización</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ninguna cotización coincide.'); return; }
        const mostrar = vista.slice(0, fCot.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Atendió</th><th>Válida hasta</th><th class="num">Total</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(x => {
            const e = est.get(String(x.id));
            const dv = x.fecha_vencimiento ? diasHasta(x.fecha_vencimiento) : null;
            return '<tr class="clic' + (e === 'ANULADA' || e === 'REEMPLAZADA' ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b>' + etiquetaEnvio(pend[x.id]) + '</td>' +
              '<td>' + esc(U.fechaCorta(x.fecha)) + '</td><td>' + esc(x.cliente_nombre || 'Cliente general') + (x.cliente_nit ? '<span class="sub">' + esc(x.cliente_nit) + '</span>' : '') + '</td>' +
              (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') + '<td>' + esc(nomUsu(x.creado_por)) + '</td>' +
              '<td>' + fechaCorta(x.fecha_vencimiento) + (e === 'VIGENTE' && dv !== null ? '<span class="sub' + (dv === 0 ? ' txt-amarillo' : '') + '">' + (dv === 0 ? 'vence hoy' : 'faltan ' + dv + ' día(s)') + '</span>' : '') + '</td>' +
              '<td class="num"><b>' + bs(x.total) + '</b></td><td>' + ETQ_COT[e] + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' cotización(es) · ' + bs(vista.reduce((s, x) => s + n0(x.total), 0)) + '.</p>');
      };
      pintar();
      const iB = $('#ctBuscar', raiz);
      iB.oninput = () => { fCot.buscar = iB.value; fCot.limite = 50; pintar(); };
      $('#ctEstado', raiz).onchange = e => { fCot.estado = e.target.value; fCot.limite = 50; App.refrescarContexto(); };
      [['ctDesde', 'desde'], ['ctHasta', 'hasta']].forEach(([id, k]) => { $('#' + id, raiz).onchange = e => { fCot[k] = e.target.value; fCot.limite = 50; pintar(); }; });
      $('#ctPeriodo', raiz).onchange = e => {
        const r = rangoPeriodo(e.target.value);
        if (!r) return;
        fCot.desde = r[0]; fCot.hasta = r[1];
        $('#ctDesde', raiz).value = r[0]; $('#ctHasta', raiz).value = r[1];
        fCot.limite = 50; pintar();
      };
      enlazarSelector(raiz, fCot, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const t = ev.target.closest('[data-vista]');
        if (t) { fCot.estado = t.dataset.vista; fCot.limite = 50; return App.refrescarContexto(); }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'nueva': { const s = sucursalTrabajo(fCot, a); return s ? editorDocumento({ tipo: 'COT', suc: s }) : App.aviso('Elija una sucursal.', 'info'); }
          case 'ver': return verDocumento('COT', b.dataset.id);
          case 'mas': fCot.limite += 100; return pintar();
        }
      };
    }
  });

  // ============================================================
  //  PANTALLA: VENTAS (notas de venta)
  // ============================================================
  const fVen = { empresaId: '', sucursalId: '', tipo: '', estado: 'VIGENTE', buscar: '', desde: '', hasta: '', vendedor: '', limite: 50 };

  App.pantalla('ventas', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      await cargarYo();
      const a = await F6.alcance();
      vistaValida(fVen, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Ventas</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fVen, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const ventas = (await Datos.listar('VENTAS', x => ids.has(String(x.sucursal_id)))).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
      const textoProd = new Map();
      (await Datos.listar('VENTAS_DETALLE')).forEach(d => textoProd.set(String(d.venta_id), (textoProd.get(String(d.venta_id)) || '') + ' ' + d.codigo + ' ' + d.descripcion));
      const ab = await abonosPorVenta();
      const nomUsu = await nombresUsuarios();
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      const pend = await pendientesDe('VENTAS');
      const h = hoy(), mes = h.slice(0, 7);
      const vig = ventas.filter(x => !anulado(x) && !porCobrar(x));
      const notasPC = ventas.filter(porCobrar).map(x => Object.assign({ _suc: nomSuc(x.sucursal_id) }, x)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const ventasPA = ventas.filter(porAprobar).map(x => Object.assign({ _suc: nomSuc(x.sucursal_id) }, x)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const deHoy = vig.filter(x => String(x.fecha).slice(0, 10) === h);
      const delMes = vig.filter(x => String(x.fecha).slice(0, 7) === mes);
      const saldoCredito = red(vig.reduce((s, x) => s + Math.max(saldoVenta(x, ab), 0), 0), 2);
      const sucT = sucursalTrabajo(fVen, a);
      const caja = sucT ? await cajaAbierta(sucT.id) : null;

      raiz.innerHTML = '<div class="titulo"><div><h1>Ventas</h1><p>' + (cobraVentas() ? 'Notas de venta al contado o a crédito. Las notas que envían los vendedores aparecen en <b>Notas por cobrar</b>; las que cobra un vendedor, en <b>Ventas por aprobar</b>. Una venta cobrada la anula un administrador (o el cajero mientras su caja siga abierta).'
        : 'Haga la nota de venta y <b>envíela a caja</b>: el cajero la cobra. Mientras no se cobre, usted puede anularla.') + '</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="cotizar">' + ico('clipboard') + 'Nueva cotización</button>' +
        '<button class="btn btn-principal" data-acc="nueva">' + ic('mas') + (cobraVentas() ? 'Nueva venta' : 'Nueva nota de venta') + '</button></div></div>' +
        panelPorCobrar(notasPC, nomUsu, sucs.length) + panelPorAprobar(ventasPA, nomUsu, sucs.length) +
        '<div class="tiles"><div class="tarjeta tile"><span>Ventas de hoy (' + deHoy.length + ')</span><b class="cifra chica">' + bs(deHoy.reduce((s, x) => s + n0(x.total), 0)) + '</b></div>' +
        '<div class="tarjeta tile"><span>Este mes (' + delMes.length + ')</span><b class="cifra chica">' + bs(delMes.reduce((s, x) => s + n0(x.total), 0)) + '</b></div>' +
        '<a class="tarjeta tile" href="#/pagos"><span>Deudas (crédito)</span><b class="cifra chica' + (saldoCredito > 0 ? ' amarilla' : '') + '">' + bs(saldoCredito) + '</b></a>' +
        (puedeCobrar() ? '<a class="tarjeta tile" href="#/caja">' : '<div class="tarjeta tile">') + '<span>Caja' + (sucT ? ' · ' + esc(sucT.nombre) : '') + '</span><b class="cifra chica' + (caja ? ' verde' : ' roja') + '">' + (caja ? 'Abierta' : 'Cerrada') + '</b>' + (puedeCobrar() ? '</a>' : '</div>') + '</div>' +
        '<div class="filtros">' + selectorHtml(fVen, a, { todas: true }) +
        '<div class="campo"><label for="vnBuscar">Buscar</label><input class="entrada" id="vnBuscar" value="' + esc(fVen.buscar) + '" autocomplete="off" placeholder="Número, cliente, NIT o producto"></div>' +
        '<div class="campo corto"><label for="vnVen">Vendedor</label>' + lista('vnVen', [['', 'Todos']].concat(Array.from(new Set(ventas.map(x => String(x.creado_por || '')))).filter(Boolean)
          .map(idU => [idU, nomUsu(idU) || idU]).sort((p, q) => p[1].localeCompare(q[1], 'es'))), fVen.vendedor) + '</div>' +
        '<div class="campo corto"><label for="vnTipo">Tipo</label>' + lista('vnTipo', [['', 'Todas'], ['CONTADO', 'Contado'], ['CREDITO', 'Crédito'], ['DEBEN', 'Crédito con saldo']], fVen.tipo) + '</div>' +
        '<div class="campo corto"><label for="vnEstado">Estado</label>' + lista('vnEstado', [['VIGENTE', 'Vigentes'], ['POR_COBRAR', 'Por cobrar'], ['POR_APROBAR', 'Por aprobar'], ['ANULADA', 'Anuladas'], ['TODAS', 'Todas']], fVen.estado) + '</div>' +
        '<div class="campo corto"><label for="vnPeriodo">Periodo</label>' + lista('vnPeriodo', PERIODOS, '') + '</div>' +
        '<div class="campo corto"><label for="vnDesde">Desde</label><input class="entrada" type="date" id="vnDesde" value="' + esc(fVen.desde) + '"></div>' +
        '<div class="campo corto"><label for="vnHasta">Hasta</label><input class="entrada" type="date" id="vnHasta" value="' + esc(fVen.hasta) + '"></div></div>' +
        '<div id="vnLista"></div>';

      const pintar = () => {
        const pal = norm(fVen.buscar).split(/\s+/).filter(Boolean);
        const vista = ventas.filter(x => {
          if (fVen.estado === 'POR_COBRAR' ? !porCobrar(x) : fVen.estado === 'POR_APROBAR' ? !porAprobar(x) : (fVen.estado !== 'TODAS' && (fVen.estado === 'ANULADA') !== anulado(x))) return false;
          if (fVen.vendedor && !mismo(x.creado_por, fVen.vendedor)) return false;
          if (fVen.tipo === 'DEBEN' ? !(saldoVenta(x, ab) > 0.005) : (fVen.tipo && x.tipo_venta !== fVen.tipo)) return false;
          const f0 = String(x.fecha).slice(0, 10);
          if (fVen.desde && f0 < fVen.desde) return false;
          if (fVen.hasta && f0 > fVen.hasta) return false;
          const t = norm([x.numero, x.cliente_nombre, x.cliente_nit, textoProd.get(String(x.id))].join(' '));
          return pal.every(w => t.indexOf(w) >= 0);
        });
        const cont = $('#vnLista', raiz);
        if (!ventas.length) { cont.innerHTML = vacio('cart', '<b>Todavía no hay ventas.</b>', '<button class="btn btn-principal" data-acc="nueva" style="margin-top:12px">' + ic('mas') + 'Nueva venta</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ninguna venta coincide.'); return; }
        const mostrar = vista.slice(0, fVen.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Vendedor</th><th class="num">Total</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(x => '<tr class="clic' + (anulado(x) ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b>' + etiquetaEnvio(pend[x.id]) + '</td>' +
            '<td>' + esc(U.fechaCorta(x.fecha)) + '</td><td>' + esc(x.cliente_nombre || 'Cliente general') + (x.cliente_nit ? '<span class="sub">' + esc(x.cliente_nit) + '</span>' : '') + '</td>' +
            (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') + '<td>' + esc(nomUsu(x.creado_por)) + '</td>' +
            '<td class="num"><b>' + bs(x.total) + '</b>' + (n0(x.descuento_monto) ? '<span class="sub">desc. ' + bs(x.descuento_monto) + '</span>' : '') + '</td>' +
            '<td>' + etiquetaVenta(x, saldoVenta(x, ab)) + (x.tipo_venta === 'CREDITO' && !anulado(x) && saldoVenta(x, ab) > 0.005 && x.fecha_vencimiento ?
              '<span class="sub' + (diasHasta(x.fecha_vencimiento) < 0 ? ' txt-rojo' : '') + '">vence ' + fechaCorta(x.fecha_vencimiento) + '</span>' : '') + '</td></tr>').join('') +
          '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' venta(s) · ' + bs(vista.filter(x => !anulado(x) && !porCobrar(x)).reduce((s, x) => s + n0(x.total), 0)) + ' cobrado.</p>');
      };
      pintar();
      const iB = $('#vnBuscar', raiz);
      iB.oninput = () => { fVen.buscar = iB.value; fVen.limite = 50; pintar(); };
      [['vnVen', 'vendedor'], ['vnTipo', 'tipo'], ['vnEstado', 'estado'], ['vnDesde', 'desde'], ['vnHasta', 'hasta']].forEach(([id, k]) => { $('#' + id, raiz).onchange = e => { fVen[k] = e.target.value; fVen.limite = 50; pintar(); }; });
      $('#vnPeriodo', raiz).onchange = e => {
        const r = rangoPeriodo(e.target.value);
        if (!r) return;
        fVen.desde = r[0]; fVen.hasta = r[1];
        $('#vnDesde', raiz).value = r[0]; $('#vnHasta', raiz).value = r[1];
        fVen.limite = 50; pintar();
      };
      enlazarSelector(raiz, fVen, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'nueva': return sucT ? editorDocumento({ tipo: 'VENTA', suc: sucT }) : App.aviso('Elija una sucursal.', 'info');
          case 'cotizar': return sucT ? editorDocumento({ tipo: 'COT', suc: sucT }) : App.aviso('Elija una sucursal.', 'info');
          case 'ver': return verDocumento('VENTA', b.dataset.id);
          case 'cobrarNota': ev.stopPropagation(); return cobrarNota(ventas.find(x => mismo(x.id, b.dataset.id)));
          case 'aprobar': ev.stopPropagation(); return aprobarVentas(ventas.filter(x => mismo(x.id, b.dataset.id)));
          case 'aprobarTodas': ev.stopPropagation(); return aprobarVentas(ventasPA);
          case 'mas': fVen.limite += 100; return pintar();
        }
      };
      vigilarNotas();
    }
  });

  // ============================================================
  //  PANTALLA: CAJA DIARIA (una por sucursal)
  // ============================================================
  const fCaja = { empresaId: '', sucursalId: '' };

  App.pantalla('caja', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await F6.alcance();
      vistaValida(fCaja, a, false);
      const suc = a.sucursales.find(s => mismo(s.id, fCaja.sucursalId));
      if (!suc) { raiz.innerHTML = '<div class="titulo"><div><h1>Caja diaria</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      if (!puedeCobrar()) { raiz.innerHTML = '<div class="titulo"><div><h1>Caja diaria</h1></div></div>' + vacio('lock', 'La caja la abre, la cierra y la maneja el <b>cajero</b> de la sucursal.'); return; }
      const caja = await cajaAbierta(suc.id);
      // Fase 7.2: cajero(s) de la sucursal y notas por cobrar
      const yo = String(Sesion.actual.usuario_id);
      const asign = await Datos.listar('USUARIO_SUCURSALES', x => x.estado !== 'INACTIVO' && mismo(x.sucursal_id, suc.id));
      const cajeros = await Datos.listar('USUARIOS', x => x.estado !== 'INACTIVO' && x.rol === CAJ && asign.some(y => mismo(y.usuario_id, x.id)));
      const notasPC = (await Datos.listar('VENTAS', x => porCobrar(x) && mismo(x.sucursal_id, suc.id))).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const ventasPA = (await Datos.listar('VENTAS', x => porAprobar(x) && mismo(x.sucursal_id, suc.id))).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const abrioId = caja ? String(caja.usuario_id || caja.creado_por || '') : '';
      const puedeCerrar = !!caja && (esAdmin() || esCajero());   // Fase 7.8: el cajero de la sucursal o un administrador
      const historial = (await Datos.listar('CAJAS', x => mismo(x.sucursal_id, suc.id))).sort((x, y) => String(y.apertura_en).localeCompare(String(x.apertura_en)));
      const abiertas = historial.filter(x => x.estado === 'ABIERTA');
      const nomUsu = await nombresUsuarios();
      const metodos = await metodosPago();
      const pend = await pendientesDe('CAJAS');
      let cuerpo = '';
      if (caja) {
        const r = await resumenCaja(caja);
        const movs = [].concat(
          r.pagosVenta.map(p => ({ en: p.creado_en, tipo: 'Venta', doc: (r.ventas.get(String(p.venta_id)) || {}).numero || '', metodo: p.metodo_pago, monto: n0(p.monto), quien: p.creado_por, venta: p.venta_id })),
          r.cobros.map(p => ({ en: p.fecha, tipo: 'Cobro de deuda', doc: p.numero, metodo: p.metodo_pago, monto: n0(p.monto), quien: p.creado_por })),
          r.movs.map(mv => ({ en: mv.creado_en, tipo: mv.tipo === 'EGRESO' ? 'Egreso' : 'Ingreso', doc: mv.concepto, metodo: mv.metodo_pago, monto: mv.tipo === 'EGRESO' ? -n0(mv.monto) : n0(mv.monto), quien: mv.creado_por, mov: mv }))
        ).sort((x, y) => String(y.en).localeCompare(String(x.en)));
        cuerpo = '<div class="msg msg-ok caja-abierta"><b>Caja ' + esc(caja.numero) + ' abierta</b> por ' + esc(nomUsu(caja.usuario_id || caja.creado_por)) + ' el ' + esc(U.fechaCorta(caja.apertura_en)) +
          ' · efectivo inicial ' + bs(caja.monto_apertura) + etiquetaEnvio(pend[caja.id]) +
          (!puedeCerrar ? '<br><small>La cierra el cajero de la sucursal o un administrador.</small>' : '') + '</div>' +
          (abiertas.length > 1 ? '<div class="msg msg-error">Hay ' + abiertas.length + ' cajas abiertas en esta sucursal (' + abiertas.map(x => esc(x.numero)).join(', ') + '). Cierre las que sobran: probablemente se abrieron en un equipo sin internet.</div>' : '') +
          '<div class="tiles"><div class="tarjeta tile"><span>Efectivo que debe haber</span><b class="cifra chica">' + bs(r.esperado) + '</b></div>' +
          '<div class="tarjeta tile"><span>Cobrado en ventas</span><b class="cifra chica">' + bs(r.totalVentas) + '</b></div>' +
          '<div class="tarjeta tile"><span>Cobros de deudas</span><b class="cifra chica">' + bs(r.totalCobros) + '</b></div>' +
          '<div class="tarjeta tile"><span>Egresos</span><b class="cifra chica' + (r.totalEgresos ? ' roja' : '') + '">' + bs(r.totalEgresos) + '</b></div></div>' +
          '<div class="rejilla bloque">' + tablaMetodos(r, metodos, caja) + tablaVendedores(r, nomUsu) + '</div>' +
          '<div class="tarjeta"><h3>' + ico('list') + 'Movimientos de la caja (' + movs.length + ')</h3>' + (movs.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Hora</th><th>Tipo</th><th>Detalle</th><th>Método</th><th class="num">Monto</th><th>Quién</th><th></th></tr></thead><tbody>' +
            movs.slice(0, 200).map(mv => '<tr' + (mv.venta ? ' class="clic" data-venta="' + esc(mv.venta) + '"' : '') + '><td>' + esc(horaCorta(mv.en)) + '<span class="sub">' + fechaCorta(mv.en) + '</span></td><td>' + esc(mv.tipo) + '</td>' +
              '<td>' + esc(mv.doc) + '</td><td>' + esc(nombreMetodo(metodos, mv.metodo)) + '</td><td class="num ' + (mv.monto < 0 ? 'txt-rojo' : '') + '"><b>' + bs(mv.monto) + '</b></td><td>' + esc(nomUsu(mv.quien)) + '</td>' +
              '<td class="acc">' + (mv.mov && esAdmin() ? '<button class="btn btn-chico btn-peligro" data-anular-mov="' + esc(mv.mov.id) + '">Anular</button>' : '') + '</td></tr>').join('') +
            '</tbody></table></div>' : '<p class="nota">Todavía no hay movimientos.</p>') + '</div>';
      } else {
        cuerpo = vacio('cash', '<b>La caja de ' + esc(suc.nombre) + ' está cerrada.</b><br>Ábrala para cobrar notas de venta y deudas.',
          '<button class="btn btn-principal" data-acc="abrir" style="margin-top:12px">' + ico('cash') + 'Abrir caja</button>');
      }
      const cerradas = historial.filter(x => x.estado === 'CERRADA').slice(0, 30);
      raiz.innerHTML = '<div class="titulo"><div><h1>Caja diaria</h1><p>Una caja por sucursal. El <b>cajero</b> la abre, cobra las notas que envían los vendedores y la cierra contando el efectivo. ' +
        'Cajero de ' + esc(suc.nombre) + ': <b>' + (cajeros.length ? esc(cajeros.map(x => x.nombre).join(', ')) : 'ninguno asignado (cobra un administrador)') + '</b>' +
        (cajeros.length > 1 ? ' <span class="etiqueta amarilla">Se recomienda uno solo</span>' : '') + '.</p></div>' +
        '<div class="acciones-fila">' + (caja ? '<button class="btn btn-borde" data-acc="imprimirCaja">' + ic('pdf') + 'Imprimir resumen</button>' +
          '<button class="btn btn-borde" data-acc="ingreso">' + ic('mas') + 'Ingreso</button>' +
          '<button class="btn btn-borde" data-acc="egreso">' + icoX('quitar') + 'Egreso / gasto</button>' +
          (puedeCerrar ? '<button class="btn btn-principal" data-acc="cerrar">' + ico('lock') + 'Cerrar caja</button>' : '') : '<button class="btn btn-principal" data-acc="abrir">' + ico('cash') + 'Abrir caja</button>') + '</div></div>' +
        (selectorHtml(fCaja, a) ? '<div class="filtros">' + selectorHtml(fCaja, a) + '</div>' : '') +
        panelPorCobrar(notasPC, nomUsu, 1) + panelPorAprobar(ventasPA, nomUsu, 1) + cuerpo +
        '<div class="tarjeta" style="margin-top:14px"><h3>' + ico('clipboard') + 'Cierres anteriores</h3>' + (cerradas.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Caja</th><th>Apertura</th><th>Cierre</th>' +
          '<th class="num">Ventas</th><th class="num">Cobros</th><th class="num">Efectivo esperado</th><th class="num">Contado</th><th class="num">Diferencia</th><th>Cerró</th></tr></thead><tbody>' +
          cerradas.map(x => { const dif = n0(x.diferencia_caja); return '<tr class="clic" data-caja="' + esc(x.id) + '"><td class="mono">' + esc(x.numero) + '</td><td>' + esc(U.fechaCorta(x.apertura_en)) + '</td><td>' + esc(U.fechaCorta(x.cierre_en)) + '</td>' +
            '<td class="num">' + bs(x.total_ventas) + '</td><td class="num">' + bs(x.total_cobros) + '</td><td class="num">' + bs(x.esperado_efectivo) + '</td><td class="num">' + bs(x.contado_efectivo) + '</td>' +
            '<td class="num"><b class="' + (Math.abs(dif) < 0.005 ? 'txt-verde' : 'txt-rojo') + '">' + (Math.abs(dif) < 0.005 ? 'Cuadra' : (dif > 0 ? 'Sobra ' : 'Falta ') + bs(Math.abs(dif))) + '</b></td><td>' + esc(nomUsu(x.cerrado_por)) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<p class="nota">Todavía no hay cierres.</p>') + '</div>';
      enlazarSelector(raiz, fCaja, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const v = ev.target.closest('[data-venta]');
        const an = ev.target.closest('[data-anular-mov]');
        if (an) {
          ev.stopPropagation();
          const r = await pedirMotivo('Anular movimiento de caja', 'El movimiento deja de contarse en la caja (no se borra).');
          if (!r) return;
          await Datos.anular('CAJA_MOVIMIENTOS', an.dataset.anularMov, r.motivo);
          App.aviso('Movimiento anulado', 'ok');
          return App.refrescarContexto();
        }
        if (v) return verDocumento('VENTA', v.dataset.venta);
        const cj = ev.target.closest('[data-caja]');
        if (cj) return verCaja(historial.find(x => mismo(x.id, cj.dataset.caja)));
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'abrir': if (await abrirCaja(suc)) App.refrescarContexto(); return;
          case 'ingreso': return movimientoCaja(caja, 'INGRESO');
          case 'egreso': return movimientoCaja(caja, 'EGRESO');
          case 'imprimirCaja': return elegirFormatoCaja(caja);
          case 'cerrar': return puedeCerrar ? cerrarCaja(caja, suc) : App.aviso('La caja la cierra el cajero de la sucursal o un administrador.', 'error');
          case 'ver': return verDocumento('VENTA', b.dataset.id);
          case 'cobrarNota': ev.stopPropagation(); return cobrarNota(notasPC.find(x => mismo(x.id, b.dataset.id)));
          case 'aprobar': ev.stopPropagation(); return aprobarVentas(ventasPA.filter(x => mismo(x.id, b.dataset.id)));
          case 'aprobarTodas': ev.stopPropagation(); return aprobarVentas(ventasPA);
        }
      };
      vigilarNotas();
    }
  });

  function tablaMetodos(r, metodos, caja) {
    return '<div class="tarjeta"><h3>' + ico('wallet') + 'Por método de pago</h3><div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Método</th><th class="num">Ventas</th><th class="num">Cobros</th>' +
      '<th class="num">Ingresos</th><th class="num">Egresos</th><th class="num">Total</th></tr></thead><tbody>' +
      r.metodos.map(m => {
        const t = red((r.ventasMet[m] || 0) + (r.cobrosMet[m] || 0) + (r.ingresosMet[m] || 0) - (r.egresosMet[m] || 0), 2);
        return '<tr><td><b>' + esc(nombreMetodo(metodos, m)) + '</b></td><td class="num">' + bs(r.ventasMet[m] || 0) + '</td><td class="num">' + bs(r.cobrosMet[m] || 0) + '</td>' +
          '<td class="num">' + bs(r.ingresosMet[m] || 0) + '</td><td class="num">' + bs(r.egresosMet[m] || 0) + '</td><td class="num"><b>' + bs(t) + '</b></td></tr>';
      }).join('') + '</tbody></table></div><p class="nota" style="margin:8px 0 0">Efectivo que debe haber = inicial ' + bs(caja.monto_apertura) + ' + ventas + cobros + ingresos − egresos en efectivo = <b>' + bs(r.esperado) + '</b>.</p></div>';
  }
  function tablaVendedores(r, nomUsu) {
    return '<div class="tarjeta"><h3>' + ico('users') + 'Por vendedor</h3>' + (r.porVendedor.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Vendedor</th><th class="num">Ventas</th>' +
      '<th class="num">Cobrado en ventas</th><th class="num">Cobros de deudas</th><th class="num">En efectivo</th></tr></thead><tbody>' +
      r.porVendedor.sort((x, y) => (y.ventas + y.cobros) - (x.ventas + x.cobros)).map(x => '<tr><td><b>' + esc(nomUsu(x.id) || '—') + '</b></td><td class="num">' + x.n + '</td><td class="num">' + bs(x.ventas) +
        '</td><td class="num">' + bs(x.cobros) + '</td><td class="num"><b>' + bs(x.efectivo) + '</b></td></tr>').join('') + '</tbody></table></div>' : '<p class="nota">Todavía no hay cobros.</p>') + '</div>';
  }

  async function movimientoCaja(caja, tipo) {
    const metodos = await metodosPago();
    const ing = tipo === 'INGRESO';
    App.modal({
      titulo: (ing ? 'Ingreso de dinero' : 'Egreso / gasto') + ' · ' + caja.numero,
      html: '<p class="nota">' + (ing ? 'Dinero que entra a la caja sin ser una venta (ej. cambio que trae el dueño).' : 'Dinero que sale de la caja (ej. pago de pasajes, compra menor, retiro del dueño).') + '</p>' +
        '<div class="form-2">' + campo('mvConcepto', 'Concepto', '', { req: true, clase: 'todo', attrs: ' maxlength="120"', ph: ing ? 'Ej. Cambio adicional' : 'Ej. Pago de flete' }) +
        campoNum('mvMonto', 'Monto (Bs)', '', { req: true }) + campoLista('mvMetodo', 'Método', metodos, 'EFECTIVO') +
        campo('mvRef', 'Referencia', '', { clase: 'todo', attrs: ' maxlength="60"' }) + '</div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Guardar', clase: ing ? 'btn-principal' : 'btn-peligro', accion: async m => {
        try {
          const concepto = txt($('#mvConcepto', m).value);
          if (!concepto) return mensaje(m, 'Escriba el concepto.');
          const monto = leerNumero(m, 'mvMonto', 'el monto', { req: true, mayorCero: true });
          await Datos.guardar('CAJA_MOVIMIENTOS', { id: U.uuid(), caja_id: caja.id, tipo: tipo, concepto: concepto, metodo_pago: $('#mvMetodo', m).value,
            monto: monto, referencia: txt($('#mvRef', m).value), estado: 'ACTIVO' });
          App.aviso((ing ? 'Ingreso' : 'Egreso') + ' registrado: ' + bs(monto), 'ok');
          App.refrescarContexto();
          return true;
        } catch (e) { return mensaje(m, e.message || String(e)); }
      } }]
    });
  }

  async function cerrarCaja(caja, suc) {
    const r = await resumenCaja(caja);
    const metodos = await metodosPago();
    const nomUsu = await nombresUsuarios();
    const pend = (await Sesion.local.salida()).filter(x => x.estado === 'PENDIENTE' && ['VENTAS', 'VENTAS_PAGOS', 'PAGOS_CLIENTES'].indexOf(x.tabla) >= 0).length;
    const f = modalAncho({
      titulo: 'Cerrar caja ' + caja.numero + ' · ' + suc.nombre, cerrable: false,
      html: '<div class="rejilla bloque">' + tablaMetodos(r, metodos, caja) + tablaVendedores(r, nomUsu) + '</div>' +
        (pend ? '<div class="msg msg-info">Hay ' + pend + ' registro(s) de ventas o cobros de este equipo por enviar. Se enviarán al sincronizar; el cierre ya los cuenta.</div>' : '') +
        '<p class="nota">Las ventas de <b>otros equipos</b> que aún no se sincronizaron no aparecen aquí. Si alguien vendió sin internet, sincronice ese equipo antes de cerrar.</p>' +
        '<div class="form-2"><div class="campo"><label>Efectivo que debe haber</label><div class="cifra-doc">' + bs(r.esperado) + '</div></div>' +
        campoNum('ccContado', 'Efectivo contado en caja (Bs)', '', { req: true, idAyuda: 'ccDif', ayuda: '&nbsp;' }) +
        campo('ccObs', 'Observación', '', { clase: 'todo', area: true, attrs: ' maxlength="300"', ph: 'Ej. Faltante por cambio mal dado' }) + '</div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Cerrar caja', clase: 'btn-principal', accion: async m => {
        try {
          const contado = leerNumero(m, 'ccContado', 'el efectivo contado', { req: true });
          const dif = red(contado - r.esperado, 2);
          if (!(await App.confirmar('Cerrar caja', 'Efectivo esperado ' + bs(r.esperado) + ', contado ' + bs(contado) + ': ' +
            (Math.abs(dif) < 0.005 ? 'cuadra.' : (dif > 0 ? 'sobran ' : 'faltan ') + bs(Math.abs(dif)) + '.') + ' Después de cerrar, las ventas con pago necesitan abrir una caja nueva.', 'Cerrar caja'))) return false;
          const fila = { id: caja.id, cierre_en: U.ahoraISO(), esperado_efectivo: r.esperado, contado_efectivo: contado, diferencia_caja: dif,
            total_ventas: r.totalVentas, total_cobros: r.totalCobros, total_egresos: r.totalEgresos, observacion: [txt(caja.observacion), txt($('#ccObs', m).value)].filter(Boolean).join(' · '),
            cerrado_por: Sesion.actual.usuario_id, estado: 'CERRADA' };
          Object.keys(CAMPO_CAJA).forEach(k => { fila[CAMPO_CAJA[k]] = red((r.ventasMet[k] || 0) + (r.cobrosMet[k] || 0), 2); });
          await Datos.guardar('CAJAS', fila);
          setTimeout(async () => { const cj = await Datos.obtener('CAJAS', caja.id); App.modal({ titulo: 'Caja ' + caja.numero + ' cerrada',
            html: '<p style="margin:0;line-height:1.5">Imprima el cierre y guárdelo firmado por el cajero y el administrador.</p>',
            botones: [{ t: 'Cerrar' }, { t: 'Ticket', clase: 'btn-borde', accion: () => { imprimirCierre(cj, 'ticket'); return false; } },
              { t: 'Imprimir cierre (carta)', clase: 'btn-principal', accion: () => { imprimirCierre(cj, 'carta'); return false; } }] }); }, 120);
          App.aviso('Caja ' + caja.numero + ' cerrada · ' + (Math.abs(dif) < 0.005 ? 'cuadra' : (dif > 0 ? 'sobran ' : 'faltan ') + bs(Math.abs(dif))), 'ok', 6);
          App.refrescarContexto();
          return true;
        } catch (e) { return mensaje(m, e.message || String(e)); }
      } }]
    });
    const inp = $('#ccContado', f);
    inp.addEventListener('input', () => {
      const v = num(inp.value);
      const dif = v === null ? null : red(v - r.esperado, 2);
      $('#ccDif', f).innerHTML = dif === null ? '&nbsp;' : Math.abs(dif) < 0.005 ? '<b class="txt-verde">Cuadra ✔</b>' : '<b class="txt-rojo">' + (dif > 0 ? 'Sobran ' : 'Faltan ') + bs(Math.abs(dif)) + '</b>';
    });
  }

  function elegirFormatoCaja(caja) {
    App.modal({ titulo: (caja.estado === 'CERRADA' ? 'Imprimir cierre · ' : 'Imprimir resumen · ') + caja.numero,
      html: '<p style="margin:0;line-height:1.5">' + (caja.estado === 'CERRADA' ? 'Cierre de la caja con cuadre del efectivo, por método y por vendedor.'
        : 'La caja sigue <b>abierta</b>: se imprime el resumen hasta este momento (corte parcial).') + '</p>',
      botones: [{ t: 'Cancelar' }, { t: 'Ticket', clase: 'btn-borde', accion: () => { imprimirCierre(caja, 'ticket'); } },
        { t: 'Carta / PDF', clase: 'btn-principal', accion: () => { imprimirCierre(caja, 'carta'); } }] });
  }

  async function verCaja(caja) {
    if (!caja) return;
    const r = await resumenCaja(caja);
    const metodos = await metodosPago();
    const nomUsu = await nombresUsuarios();
    const dif = n0(caja.diferencia_caja);
    modalAncho({
      titulo: 'Caja ' + caja.numero,
      html: '<div class="tarjeta" style="margin-bottom:12px"><div class="dato"><span>Apertura</span><b>' + esc(U.fechaCorta(caja.apertura_en)) + ' · ' + esc(nomUsu(caja.usuario_id || caja.creado_por)) + '</b></div>' +
        '<div class="dato"><span>Cierre</span><b>' + esc(U.fechaCorta(caja.cierre_en)) + ' · ' + esc(nomUsu(caja.cerrado_por)) + '</b></div>' +
        '<div class="dato"><span>Efectivo inicial</span><b>' + bs(caja.monto_apertura) + '</b></div>' +
        '<div class="dato"><span>Efectivo esperado al cierre</span><b>' + bs(caja.esperado_efectivo) + '</b></div>' +
        '<div class="dato"><span>Efectivo contado</span><b>' + bs(caja.contado_efectivo) + '</b></div>' +
        '<div class="dato"><span>Diferencia</span><b class="' + (Math.abs(dif) < 0.005 ? 'txt-verde' : 'txt-rojo') + '">' + (Math.abs(dif) < 0.005 ? 'Cuadra' : (dif > 0 ? 'Sobran ' : 'Faltan ') + bs(Math.abs(dif))) + '</b></div>' +
        (caja.observacion ? '<div class="dato"><span>Observación</span><b>' + esc(caja.observacion) + '</b></div>' : '') + '</div>' +
        '<p class="nota">Detalle recalculado con los datos actuales (incluye ventas anuladas después del cierre como no cobradas).</p>' +
        '<div class="rejilla">' + tablaMetodos(r, metodos, caja) + tablaVendedores(r, nomUsu) + '</div>',
      botones: [{ t: 'Ticket', clase: 'btn-borde', accion: () => { imprimirCierre(caja, 'ticket'); return false; } },
        { t: 'Imprimir cierre', clase: 'btn-azul', accion: () => { imprimirCierre(caja, 'carta'); return false; } }, { t: 'Cerrar', clase: 'btn-principal' }]
    });
  }

  // ============================================================
  //  PANTALLA: PAGOS Y DEUDAS (cuentas por cobrar)
  // ============================================================
  const fPag = { empresaId: '', sucursalId: '', cliente: '', vendedor: null, vista: 'PENDIENTES', limite: 50 };

  App.pantalla('pagos', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await F6.alcance();
      vistaValida(fPag, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Pagos y deudas</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fPag, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const clientes = await clientesDe(fPag.empresaId, true);
      const nomCli = id => (clientes.find(x => mismo(x.id, id)) || {}).razon_social || '';
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      const ab = await abonosPorVenta();
      // Fase 7.3: la deuda queda a nombre del usuario que hizo la venta (VENTAS.creado_por). El vendedor ve las suyas por defecto.
      if (fPag.vendedor === null) fPag.vendedor = rol() === VEN ? String(Sesion.actual.usuario_id) : '';
      const nomUsuP = await nombresUsuarios();
      const todosCred = (await Datos.listar('VENTAS', x => ids.has(String(x.sucursal_id)) && x.tipo_venta === 'CREDITO' && !anulado(x)));
      const vendedores = Array.from(new Set(todosCred.map(x => String(x.creado_por || '')))).filter(Boolean)
        .map(idU => [idU, nomUsuP(idU) || idU]).sort((p, q) => p[1].localeCompare(q[1], 'es'));
      if (fPag.vendedor && !vendedores.some(v => v[0] === fPag.vendedor)) vendedores.push([fPag.vendedor, nomUsuP(fPag.vendedor) || 'Yo']);
      const porVendedor = new Map();
      todosCred.forEach(x => { const sv = saldoVenta(x, ab); if (sv <= 0.005) return; const k = String(x.creado_por || ''); const g = porVendedor.get(k) || { id: k, n: 0, saldo: 0, clientes: new Set() };
        g.n++; g.saldo = red(g.saldo + sv, 2); g.clientes.add(String(x.cliente_id)); porVendedor.set(k, g); });
      const creditos = todosCred.filter(x => !fPag.vendedor || mismo(x.creado_por, fPag.vendedor))
        .map(x => ({ x: x, saldo: saldoVenta(x, ab), dias: x.fecha_vencimiento ? diasHasta(x.fecha_vencimiento) : 9999 }))
        .sort((p, q) => p.dias - q.dias || String(p.x.fecha).localeCompare(String(q.x.fecha)));
      const pend = creditos.filter(o => o.saldo > 0.005);
      const total = red(pend.reduce((s, o) => s + o.saldo, 0), 2);
      const vencido = red(pend.filter(o => o.dias < 0).reduce((s, o) => s + o.saldo, 0), 2);
      const semana = red(pend.filter(o => o.dias >= 0 && o.dias <= 7).reduce((s, o) => s + o.saldo, 0), 2);
      const porCli = new Map();
      pend.forEach(o => {
        const k = String(o.x.cliente_id);
        const g = porCli.get(k) || { id: k, n: 0, saldo: 0, vencido: 0 };
        g.n++; g.saldo = red(g.saldo + o.saldo, 2); if (o.dias < 0) g.vencido = red(g.vencido + o.saldo, 2);
        porCli.set(k, g);
      });
      const aplicado = new Map();
      (await Datos.listar('PAGOS_CLIENTES_DETALLE')).forEach(dd => { const k = String(dd.pago_id); aplicado.set(k, (aplicado.get(k) || []).concat([dd.venta_id])); });
      const numVenta = new Map(creditos.map(o => [String(o.x.id), o.x.numero]));
      const pagos = (await Datos.listar('PAGOS_CLIENTES', p => ids.has(String(p.sucursal_id))))
        .filter(p => !fPag.vendedor || (aplicado.get(String(p.id)) || []).some(v => numVenta.has(String(v))))
        .sort((p, q) => String(q.fecha).localeCompare(String(p.fecha)));
      const metodos = await metodosPago();
      const pendEnvio = await pendientesDe('PAGOS_CLIENTES');

      raiz.innerHTML = '<div class="titulo"><div><h1>Pagos y deudas</h1><p>Ventas a crédito con saldo y abonos de los clientes. ' + (puedeCobrar() ? 'Cada cobro entra a la caja de la sucursal.' : 'Los cobros los registra el cajero.') + '</p></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Total por cobrar</span><b class="cifra chica' + (total > 0 ? ' amarilla' : '') + '">' + bs(total) + '</b></div>' +
        '<button class="tarjeta tile' + (fPag.vista === 'VENCIDAS' ? ' elegida' : '') + '" data-vista="VENCIDAS"><span>Vencido</span><b class="cifra chica' + (vencido > 0 ? ' roja' : '') + '">' + bs(vencido) + '</b></button>' +
        '<div class="tarjeta tile"><span>Vence en 7 días</span><b class="cifra chica">' + bs(semana) + '</b></div>' +
        '<button class="tarjeta tile' + (fPag.vista === 'PENDIENTES' ? ' elegida' : '') + '" data-vista="PENDIENTES"><span>Clientes con deuda</span><b class="cifra">' + porCli.size + '</b></button></div>' +
        (porCli.size ? '<div class="tarjeta bloque"><h3>' + ico('user') + 'Deuda por cliente</h3><div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Cliente</th><th class="num">Ventas</th>' +
          '<th class="num">Vencido</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          Array.from(porCli.values()).sort((p, q) => q.saldo - p.saldo).map(g => '<tr><td><b>' + esc(nomCli(g.id) || '—') + '</b></td><td class="num">' + g.n + '</td>' +
            '<td class="num">' + (g.vencido ? '<b class="txt-rojo">' + bs(g.vencido) + '</b>' : '—') + '</td><td class="num"><b>' + bs(g.saldo) + '</b></td>' +
            '<td class="acc"><div class="acciones-fila">' + (esSemanal(clientes.find(x => mismo(x.id, g.id))) ? '<button class="btn btn-chico btn-borde" data-acc="semanas" data-id="' + esc(g.id) + '">Por semana</button>' : '') +
              (puedeCobrar() ? '<button class="btn btn-chico btn-azul" data-acc="cobrarCli" data-id="' + esc(g.id) + '">' + icoX('pago') + 'Cobrar</button>' : '') + '</div></td></tr>').join('') +
          '</tbody></table></div></div>' : '') +
        (!fPag.vendedor && porVendedor.size > 1 ? '<div class="tarjeta bloque"><h3>' + ico('users') + 'Deuda por vendedor <small class="suave">(quién hizo la venta)</small></h3><div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Vendedor</th>' +
          '<th class="num">Clientes</th><th class="num">Ventas</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          Array.from(porVendedor.values()).sort((p, q) => q.saldo - p.saldo).map(g => '<tr><td><b>' + esc(nomUsuP(g.id) || '—') + '</b></td><td class="num">' + g.clientes.size + '</td><td class="num">' + g.n + '</td>' +
            '<td class="num"><b>' + bs(g.saldo) + '</b></td><td class="acc"><button class="btn btn-chico btn-borde" data-acc="verVendedor" data-id="' + esc(g.id) + '">Ver</button></td></tr>').join('') +
          '</tbody></table></div></div>' : '') +
        '<div class="filtros">' + selectorHtml(fPag, a, { todas: true }) +
        '<div class="campo corto"><label for="pgVen">Vendedor</label>' + lista('pgVen', [['', 'Todos']].concat(vendedores), fPag.vendedor) + '</div>' +
        '<div class="campo corto" style="position:relative;min-width:250px"><label for="pgCli">Cliente</label>' + '<input class="entrada" type="text" id="pgCli" autocomplete="off" placeholder="Todos · escriba para buscar" value="' + esc(fPag.cliente ? nomCli(fPag.cliente) : '') + '">' +
          '<div class="dv-sug" id="pgCliSug" style="top:100%;max-height:340px;overflow:auto"></div></div>' +
        '<div class="campo corto"><label for="pgVista">Mostrar</label>' + lista('pgVista', [['TODO', 'Mostrar todos'], ['PENDIENTES', 'Con saldo'], ['VENCIDAS', 'Vencidas'], ['PAGADAS', 'Pagadas'],
          ['TODAS', 'Todas las ventas a crédito'], ['PAGOS', 'Pagos registrados']], fPag.vista) + '</div></div>' +
        '<div id="pgLista"></div>';

      const pintarLista = (cont, vistaL) => {
        const okCli = id => !fPag.cliente || mismo(id, fPag.cliente);
        if (vistaL === 'PAGOS') {
          const vista = pagos.filter(p => okCli(p.cliente_id));
          if (!vista.length) { cont.innerHTML = vacio('wallet', 'No hay pagos registrados.'); return; }
          const mostrar = vista.slice(0, fPag.limite);
          cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Ventas</th><th>Método</th>' +
            '<th class="num">Monto</th><th>Estado</th><th></th></tr></thead><tbody>' +
            mostrar.map(p => '<tr' + (anulado(p) ? ' class="inactivo"' : '') + '><td class="mono"><b>' + esc(p.numero) + '</b>' + etiquetaEnvio(pendEnvio[p.id]) + '</td><td>' + esc(U.fechaCorta(p.fecha)) + '</td>' +
              '<td>' + esc(nomCli(p.cliente_id)) + '</td><td class="mono">' + esc((aplicado.get(String(p.id)) || []).map(v => numVenta.get(String(v)) || '').filter(Boolean).join(', ')) + '</td>' +
              '<td>' + esc(nombreMetodo(metodos, p.metodo_pago)) + (p.referencia ? '<span class="sub">' + esc(p.referencia) + '</span>' : '') + '</td><td class="num"><b>' + bs(p.monto) + '</b></td>' +
              '<td>' + (anulado(p) ? '<span class="etiqueta roja">Anulado</span><span class="sub">' + esc(p.motivo_anulacion) + '</span>' : '<span class="etiqueta verde">Vigente</span>') + '</td>' +
              '<td class="acc"><div class="acciones-fila">' + '<button class="btn btn-chico btn-borde" data-acc="recibo" data-id="' + esc(p.id) + '">Recibo</button>' +
                '<button class="btn btn-chico btn-borde" data-acc="reciboPdf" data-id="' + esc(p.id) + '">PDF</button>' +
                '<button class="btn btn-chico btn-borde" data-acc="reciboTk" data-id="' + esc(p.id) + '">Ticket</button>' +
                (p.comprobante_url ? '<button class="btn btn-chico btn-borde" data-acc="verComp" data-id="' + esc(p.id) + '">Ver comprobante</button>'
                  : !anulado(p) && puedeCobrar() ? '<button class="btn btn-chico btn-borde" data-acc="subirComp" data-id="' + esc(p.id) + '">Subir comprobante</button>' : '') +
                (anulado(p) || !esAdmin() || p.metodo_pago === 'DEVOLUCION' ? '' : '<button class="btn btn-chico btn-peligro" data-acc="anularPago" data-id="' + esc(p.id) + '">Anular</button>') + '</div></td></tr>').join('') +
            '</tbody></table></div>' + (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>' :
              '<p class="nota" style="margin-top:10px">' + vista.length + ' pago(s) · ' + bs(vista.filter(p => !anulado(p)).reduce((s, p) => s + n0(p.monto), 0)) + ' cobrado.</p>');
          return;
        }
        const filtro = { PENDIENTES: o => o.saldo > 0.005, VENCIDAS: o => o.saldo > 0.005 && o.dias < 0, PAGADAS: o => o.saldo <= 0.005, TODAS: () => true, TODO: () => true }[vistaL] || (o => o.saldo > 0.005);
        const vista = creditos.filter(o => filtro(o) && okCli(o.x.cliente_id));
        if (!vista.length) { cont.innerHTML = vacio('check', vistaL === 'PENDIENTES' ? 'No hay deudas pendientes. ✔' : 'No hay ventas en esta vista.'); return; }
        const mostrar = vista.slice(0, fPag.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Venta</th><th>Cliente</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Vendió</th><th>Vence</th><th class="num">Total</th><th class="num">Pagado</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          mostrar.map(o => {
            const x = o.x;
            const venceTxt = !x.fecha_vencimiento ? '—' : o.saldo <= 0.005 ? fechaCorta(x.fecha_vencimiento) :
              o.dias < 0 ? '<b class="txt-rojo">Vencida hace ' + (-o.dias) + ' día(s)</b>' : o.dias === 0 ? '<b class="txt-amarillo">Vence hoy</b>' : 'En ' + o.dias + ' día(s)';
            return '<tr class="clic" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b><span class="sub">' + fechaCorta(x.fecha) + '</span></td>' +
              '<td>' + esc(nomCli(x.cliente_id) || x.cliente_nombre) + '</td>' + (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') +
              '<td>' + esc(nomUsuP(x.creado_por)) + '</td><td>' + venceTxt + (x.fecha_vencimiento && o.saldo > 0.005 ? '<span class="sub">' + fechaCorta(x.fecha_vencimiento) + '</span>' : '') + '</td>' +
              '<td class="num">' + bs(x.total) + '</td><td class="num">' + bs(red(n0(x.total) - o.saldo, 2)) + '</td>' +
              '<td class="num">' + (o.saldo > 0.005 ? '<b class="' + (o.dias < 0 ? 'txt-rojo' : '') + '">' + bs(o.saldo) + '</b>' : '<span class="etiqueta verde">Pagada</span>') + '</td>' +
 '<td class="acc">' + (o.saldo > 0.005 && puedeCobrar() ? '<button class="btn btn-chico btn-azul" data-acc="cobrar" data-id="' + esc(x.id) + '">' + icoX('pago') + 'Cobrar</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' venta(s) · saldo ' + bs(vista.reduce((s, o) => s + Math.max(o.saldo, 0), 0)) + '.</p>');
      };
      const pintar = () => {
        const cont = $('#pgLista', raiz);
        if (fPag.vista !== 'TODO') return pintarLista(cont, fPag.vista);
        cont.innerHTML = '<h3>Ventas a crédito</h3><div></div><h3 style="margin-top:22px">Pagos registrados</h3><div></div>';   // Fase 12.5.12
        pintarLista(cont.children[1], 'TODO');
        pintarLista(cont.children[3], 'PAGOS');
      };
      pintar();
      // Fase 12.5.12: buscador de cliente (vacío = todos). Primero los que deben.
      const iCli = $('#pgCli', raiz), sug = $('#pgCliSug', raiz);
      const elegirCli = id => { fPag.cliente = id; fPag.limite = 50; iCli.value = id ? nomCli(id) : ''; sug.innerHTML = ''; pintar(); };
      const sugerir = todos => {
        const pal = todos ? [] : norm(iCli.value).split(/\s+/).filter(Boolean);
        const deuda = x => (porCli.get(String(x.id)) || {}).saldo || 0;
        const r = clientes.filter(x => pal.every(w => norm([x.razon_social, x.nit_ci, x.telefono].join(' ')).indexOf(w) >= 0))
          .sort((p, q) => deuda(q) - deuda(p) || txt(p.razon_social).localeCompare(txt(q.razon_social), 'es'));
        sug.innerHTML = '<button type="button" data-cli=""><b>Todos los clientes</b></button>' + r.slice(0, 8).map(x => '<button type="button" data-cli="' + esc(x.id) + '"><b>' + esc(x.razon_social) + '</b><small>' +
          esc([deuda(x) ? 'Debe ' + bs(deuda(x)) : 'Sin deuda', x.nit_ci ? 'NIT/CI ' + x.nit_ci : ''].filter(Boolean).join(' · ')) + '</small></button>').join('') +
          (r.length > 8 ? '<small class="suave" style="padding:6px 10px">' + (r.length - 8) + ' más: siga escribiendo</small>' : !r.length ? '<small class="suave" style="padding:6px 10px">No hay clientes con ese nombre</small>' : '');
      };
      iCli.onfocus = () => { iCli.select(); sugerir(true); };
      iCli.oninput = () => { if (!iCli.value && fPag.cliente) { fPag.cliente = ''; pintar(); } sugerir(false); };
      iCli.onblur = () => setTimeout(() => { sug.innerHTML = ''; iCli.value = fPag.cliente ? nomCli(fPag.cliente) : ''; }, 180);
      iCli.onkeydown = ev => {
        if (ev.key === 'Escape') sug.innerHTML = '';
        if (ev.key === 'Enter') { ev.preventDefault(); const op = $$('[data-cli]', sug), b = iCli.value ? op[1] : op[0]; if (b) { elegirCli(b.dataset.cli); iCli.blur(); } }
      };
      sug.onmousedown = ev => { const b = ev.target.closest('[data-cli]'); if (b) { ev.preventDefault(); elegirCli(b.dataset.cli); iCli.blur(); } };
      $('#pgVen', raiz).onchange = e => { fPag.vendedor = e.target.value; fPag.limite = 50; App.refrescarContexto(); };
      $('#pgVista', raiz).onchange = e => { fPag.vista = e.target.value; fPag.limite = 50; App.refrescarContexto(); };
      enlazarSelector(raiz, fPag, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const t = ev.target.closest('[data-vista]');
        if (t) { fPag.vista = t.dataset.vista; return App.refrescarContexto(); }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        ev.stopPropagation();
        switch (b.dataset.acc) {
          case 'ver': return verDocumento('VENTA', b.dataset.id);
          case 'cobrar': {
            const o = creditos.find(y => mismo(y.x.id, b.dataset.id));
            const cl = o && clientes.find(x => mismo(x.id, o.x.cliente_id));
            return cl ? formAbono({ cliente: cl, ventas: [o.x] }) : App.aviso('No se encontró el cliente.', 'error');
          }
          case 'cobrarCli': {
            const cl = clientes.find(x => mismo(x.id, b.dataset.id));
            return cl ? formAbono({ cliente: cl, ventas: pend.filter(o => mismo(o.x.cliente_id, cl.id)).map(o => o.x) }) : null;
          }
          case 'verVendedor': fPag.vendedor = b.dataset.id; return App.refrescarContexto();
          case 'semanas': { const cl = clientes.find(x => mismo(x.id, b.dataset.id)); return cl ? verEstadoSemanal(cl) : null; }
          case 'recibo': return imprimirRecibo(b.dataset.id);
          case 'reciboPdf': return PDFDoc.recibo(b.dataset.id);
          case 'reciboTk': return ticketRecibo(b.dataset.id);
          case 'verComp': { const p = pagos.find(y => mismo(y.id, b.dataset.id)); return verComprobante(p.comprobante_url, 'Comprobante · ' + p.numero); }
          case 'subirComp': {
            const p = pagos.find(y => mismo(y.id, b.dataset.id));
            const vs = (aplicado.get(String(p.id)) || []);
            return pedirComprobante(nombreComprobante(vs.length === 1 && numVenta.get(String(vs[0])) ? numVenta.get(String(vs[0])) : p.numero, p.fecha), 'PAGOS_CLIENTES', p.id,
              () => setTimeout(() => App.refrescarContexto(), 4000));
          }
          case 'anularPago': {
            const p = pagos.find(y => mismo(y.id, b.dataset.id));
            const r = await pedirMotivo('Anular pago ' + p.numero, 'El monto (' + bs(p.monto) + ') vuelve a quedar como deuda y deja de contarse en la caja.');
            if (!r) return;
            await Datos.anular('PAGOS_CLIENTES', p.id, r.motivo);
            App.aviso('Pago anulado', 'ok');
            return App.refrescarContexto();
          }
          case 'mas': fPag.limite += 100; return pintar();
        }
      };
    }
  });

  // ============================================================
  //  Fase 7.6: VENTAS DEL DÍA en la pantalla de INICIO
  // ============================================================
  async function htmlVentasHoy() {
    const r = Sesion.actual && Sesion.actual.rol;
    if (!r || r === 'CONTADOR' || r === 'ALMACEN') return '';
    const a = await F6.alcance();
    const sucs = App.contexto && App.contexto.sucursal ? [App.contexto.sucursal] : a.sucursales;
    const ids = new Set(sucs.map(x => String(x.id)));
    const yo = String(Sesion.actual.usuario_id), soloYo = r === 'VENDEDOR';
    const ventas = await Datos.listar('VENTAS', v => !anulado(v) && ids.has(String(v.sucursal_id)) && String(v.fecha || '').slice(0, 10) === hoy() && (!soloYo || String(v.creado_por) === yo));
    const cobrado = v => porCobrar(v) ? 0 : v.tipo_venta === 'CREDITO' ? n0(v.pagado_inicial) : n0(v.total);
    const nomUsu = await nombresUsuarios();
    const grupos = new Map();
    ventas.forEach(v => { const k = String(v.creado_por || ''); const g = grupos.get(k) || { n: 0, total: 0, cobrado: 0, credito: 0, porCobrar: 0 };
      g.n++; g.total += n0(v.total); g.cobrado += cobrado(v); if (porCobrar(v)) g.porCobrar += n0(v.total); else if (v.tipo_venta === 'CREDITO') g.credito += red(n0(v.total) - n0(v.pagado_inicial), 2);
      grupos.set(k, g); });
    const lista = [...grupos.entries()].sort((x, y) => y[1].total - x[1].total);
    const tot = lista.reduce((t, [, g]) => ({ n: t.n + g.n, total: t.total + g.total, cobrado: t.cobrado + g.cobrado, credito: t.credito + g.credito, porCobrar: t.porCobrar + g.porCobrar }), { n: 0, total: 0, cobrado: 0, credito: 0, porCobrar: 0 });
    const donde = sucs.length === 1 ? esc(sucs[0].nombre || '') : sucs.length + ' sucursales';
    let html = '<section class="tarjeta vh-panel" id="f7VentasHoy"><h3 class="sub-titulo" style="margin-top:0">' + (soloYo ? 'Mis ventas de hoy' : 'Ventas de hoy por vendedor') +
      ' <small>· ' + donde + '</small></h3>' +
      '<div class="vh-kpis"><div><span>Notas</span><b>' + tot.n + '</b></div><div><span>Total vendido</span><b>' + bs(tot.total) + '</b></div>' +
      '<div><span>Cobrado</span><b>' + bs(tot.cobrado) + '</b></div><div><span>A crédito</span><b>' + bs(tot.credito) + '</b></div>' +
      (tot.porCobrar ? '<div class="vh-alerta"><span>Por cobrar en caja</span><b>' + bs(tot.porCobrar) + '</b></div>' : '') + '</div>';
    if (!soloYo) html += lista.length ? '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Vendedor</th><th class="num">Notas</th><th class="num">Total</th><th class="num">Cobrado</th><th class="num">Crédito</th><th class="num">Por cobrar</th></tr></thead><tbody>' +
      lista.map(([k, g]) => '<tr><td>' + esc(nomUsu(k) || '—') + '</td><td class="num">' + g.n + '</td><td class="num"><b>' + bs(g.total) + '</b></td><td class="num">' + bs(g.cobrado) +
        '</td><td class="num">' + bs(g.credito) + '</td><td class="num">' + (g.porCobrar ? '<span class="txt-rojo">' + bs(g.porCobrar) + '</span>' : '—') + '</td></tr>').join('') + '</tbody></table></div>'
      : '<p class="nota" style="margin:0">Todavía no hay ventas hoy.</p>';
    if (esAdmin() || esCajero()) {
      const pa = await Datos.listar('VENTAS', v => porAprobar(v) && ids.has(String(v.sucursal_id)));
      if (pa.length) html += '<div class="msg msg-aviso" style="margin:10px 0 0"><b>' + pa.length + ' venta(s) por aprobar</b> (' + bs(red(pa.reduce((s2, x) => s2 + n0(x.total), 0), 2)) + ')' +
        (pa.some(x => x.descuento_revisar === 'SI') ? ', algunas con descuento a revisar' : '') + '. <a href="#/ventas" data-f7-aprobar="1">Revisar en Ventas</a></div>';
    }
    return html + '</section>';
  }
  let pintandoInicio = false;
  async function pintarInicio() {
    if (pintandoInicio || App.actual() !== 'inicio') return;
    const cont = document.getElementById('contenido');
    if (!cont || !cont.firstChild || cont.querySelector('#f7VentasHoy')) return;
    pintandoInicio = true;
    try {
      const html = await htmlVentasHoy();
      if (html && App.actual() === 'inicio' && !cont.querySelector('#f7VentasHoy')) {
        const t = document.createElement('div'); t.innerHTML = html;
        const ref = cont.querySelector('.tarjeta, section, .rejilla');
        if (ref && ref.parentNode) ref.parentNode.insertBefore(t.firstChild, ref.nextSibling); else cont.appendChild(t.firstChild);
      }
    } catch (e) { console.warn('Ventas de hoy:', e); } finally { pintandoInicio = false; }
  }
  document.addEventListener('click', ev => { if (ev.target.closest('[data-f7-aprobar]')) fVen.estado = 'POR_APROBAR'; }, true);
  setTimeout(cargarYo, 600);
  window.addEventListener('sync-estado', () => { clearTimeout(cargarYo._t); cargarYo._t = setTimeout(cargarYo, 500); });
  (function () {
    let p = false;
    new MutationObserver(() => { if (p) return; p = true; setTimeout(() => { p = false; pintarInicio(); }, 150); })
      .observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('sync-estado', () => { const x = document.getElementById('f7VentasHoy'); if (x && App.actual() === 'inicio') { x.remove(); pintarInicio(); } });
  })();

  window.F7 = {
    editorDocumento: editorDocumento, verDocumento: verDocumento, imprimirDocumento: imprimirDocumento, documentoVenta: documentoVenta,
    formCliente: formCliente, formAbono: formAbono, abrirCaja: abrirCaja, cajaAbierta: cajaAbierta, resumenCaja: resumenCaja,
    abonosPorVenta: abonosPorVenta, saldoVenta: saldoVenta, deudaCliente: deudaCliente, enLetras: enLetras,
    cobrarNota: cobrarNota, anularNota: anularNota, puedeCobrar: puedeCobrar,
    estadoSemanal: estadoSemanal, verEstadoSemanal: verEstadoSemanal, imprimirEstadoSemanal: imprimirEstadoSemanal,
    aprobarVentas: aprobarVentas, ampliarPlazo: ampliarPlazo, cobraVentas: cobraVentas, maxDescuento: maxDescuento,
    ticketDocumento: ticketDocumento, ticketRecibo: ticketRecibo, imprimirCierre: imprimirCierre, whatsappDocumento: whatsappDocumento, deudaVencida: deudaVencida,
    imprimirRecibo: imprimirRecibo, subirComprobante: subirComprobante, verComprobante: verComprobante,
    // Fase 7.10: datos para los PDF (js/fase7-pdf.js)
    datosDocumento: datosDocumento,
    util: { metodosPago: metodosPago, nombresUsuarios: nombresUsuarios, nombreMetodo: nombreMetodo, lunesDe: lunesDe, textoSemana: textoSemana,
      sabadoDe: sabadoDe, esSemanal: esSemanal, porCobrar: porCobrar, anulado: anulado, NOMBRE_PRES: NOMBRE_PRES, prefImagenes: () => prefImagenes() }
  };
})();
