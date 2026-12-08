/**
 * ============================================================
 *  FASE 10 — REPORTES (parte 1: dinero · la parte 2 está en js/fase10-inventario.js)
 * ============================================================
 *  Pantalla #/reportes (menú Reportes). Cada reporte se abre con #/reportes?r=<id>.
 *  Todo se calcula EN EL EQUIPO con los datos ya descargados (funciona sin internet).
 *
 *  Parte 1:
 *   resumen            Resumen del día (pantalla, ticket 58/80 mm, PDF, Excel, compartir)
 *   ventas             Ventas por día/semana/mes/año, sucursal, empresa, vendedor, cliente, producto,
 *                      menos vendidos, categoría, marca y método de pago
 *   ganancias          Vendido − costo de lo vendido (el costo ya incluye el transporte) − devoluciones
 *   flujo              Entradas y salidas de dinero (cobrado vs pagado)
 *   deudas-clientes    Lo que deben los clientes, por antigüedad, por vendedor y por cliente
 *   pagos-clientes     Pagos de deudas (abonos) por cliente, por vendedor y por método
 *   deudas-proveedores Lo que se debe a los proveedores, por antigüedad
 *   cajas              Cierres de caja (cuadre) con impresión de cada cierre
 *
 *  Quién ve qué (fase10/decisiones.md):
 *   ADMIN_GENERAL todas las empresas (puede comparar empresas) · ADMINISTRADOR y CONTADOR su empresa, con costos.
 *   CAJERO: ventas del día de su sucursal, resumen del día y cierres de caja.
 *   VENDEDOR: solo sus ventas, su resumen del día y las deudas/pagos de sus clientes (sin costos).
 *
 *  Cada reporte arma un "doc" { titulo, kpis, avisos, grafico, secciones, ticket } y el mismo doc
 *  se dibuja en pantalla, en Excel (Excel.descargar) y en PDF (PDFDoc.motor). Objeto global F10.
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, VEN = R.VEN, CAJ = 'CAJERO';
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const X = F6.util;
  const txt = X.txt, n0 = X.n0, red = X.red, fmt = X.fmt, mismo = X.mismo, hoy = X.hoy, sumarDias = X.sumarDias,
    fechaCorta = X.fechaCorta, lista = X.lista, vacio = X.vacio, contenedor = X.contenedor;
  const bs = v => U.bs(v);
  const dia = iso => String(iso || '').slice(0, 10);
  const anulado = x => !!x && x.estado === 'ANULADO';
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && String(Sesion.actual.usuario_id);
  const esGerencia = () => [AG, ADM, CON].indexOf(rol()) >= 0;
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const TODAS = '*';

  // ---------- Menú: Reportes para gerencia, cajero y vendedor (Almacén se agrega en js/fase10-inventario.js) ----------
  (function ajustarMenu() {
    const it = App.itemMenu('reportes');
    if (it) { it.roles = [AG, ADM, CON, CAJ, VEN]; it.t = 'Reportes'; }
  })();

  // ============================================================
  //  CATÁLOGO DE REPORTES
  // ============================================================
  const TODOS = [AG, ADM, CON, CAJ, VEN];
  const GER = [AG, ADM, CON];
  const REPORTES = [
    { id: 'resumen', grupo: 'Ventas', t: 'Resumen del día', d: 'Ventas, cobros, caja y devoluciones de un día. También en ticket.', roles: TODOS, fn: repResumen,
      filtros: ['empresa', 'sucursal', 'dia'] },
    { id: 'ventas', grupo: 'Ventas', t: 'Ventas', d: 'Por día, semana, mes, año, sucursal, vendedor, cliente, producto (más y menos vendidos), categoría, marca o método de pago.',
      roles: TODOS, fn: repVentas, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar', 'vendedor'], todas: true },
    { id: 'ganancias', grupo: 'Dinero', t: 'Ganancias', d: 'Lo vendido menos lo que costó (el costo ya incluye el transporte) y las devoluciones.',
      roles: GER, fn: repGanancias, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar', 'vendedor'], todas: true },
    { id: 'flujo', grupo: 'Dinero', t: 'Entradas y salidas de dinero', d: 'Lo cobrado (ventas, deudas, ingresos de caja) frente a lo pagado (compras, proveedores, transporte, gastos).',
      roles: GER, fn: repFlujo, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar'], todas: true },
    { id: 'deudas-clientes', grupo: 'Deudas', t: 'Deudas de clientes', d: 'Lo que deben los clientes al día de hoy, por antigüedad, por vendedor y por cliente.',
      roles: [AG, ADM, CON, VEN], fn: repDeudasClientes, filtros: ['empresa', 'sucursal', 'vendedor', 'cliente'] },
    { id: 'pagos-clientes', grupo: 'Deudas', t: 'Pagos de clientes', d: 'Pagos de deudas recibidos en el periodo, por cliente, por vendedor y por método.',
      roles: [AG, ADM, CON, VEN], fn: repPagosClientes, filtros: ['empresa', 'sucursal', 'periodo', 'vendedor'] },
    { id: 'deudas-proveedores', grupo: 'Deudas', t: 'Deudas con proveedores', d: 'Lo que se debe a cada proveedor, por antigüedad.',
      roles: GER, fn: repDeudasProveedores, filtros: ['empresa', 'sucursal'] },
    { id: 'cajas', grupo: 'Caja', t: 'Cierres de caja', d: 'Cada caja con lo esperado, lo contado y si cuadró. Se puede imprimir cada cierre.',
      roles: [AG, ADM, CON, CAJ], fn: repCajas, filtros: ['empresa', 'sucursal', 'periodo'] }
  ];
  const PROXIMOS = [];   // 10.2.0: ya están todos
  const GRUPOS = ['Ventas', 'Dinero', 'Deudas', 'Caja', 'Inventario', 'Compras', 'Logística', 'Control'];
  const ICO_GRUPO = { Ventas: 'cart', Dinero: 'cash', Deudas: 'wallet', Caja: 'cash', Inventario: 'box', Compras: 'download', 'Logística': 'swap', Control: 'shield' };

  // ============================================================
  //  FILTROS (compartidos entre reportes)
  // ============================================================
  const F = { empresaId: '', sucursalId: '', periodo: 'MES', desde: '', hasta: '', agrupar: {}, vendedor: '', cliente: '', dia: '' };
  const PERIODOS = [['HOY', 'Hoy'], ['AYER', 'Ayer'], ['SEMANA', 'Esta semana'], ['SEMANA_ANT', 'Semana pasada'], ['ULT30', 'Últimos 30 días'],
    ['MES', 'Este mes'], ['MES_ANT', 'Mes pasado'], ['ANIO', 'Este año'], ['ANIO_ANT', 'Año pasado'], ['PERSONAL', 'Elegir fechas…']];
  const lunesDe = iso => F7.util.lunesDe(iso);
  function rango() {
    const h = hoy();
    switch (F.periodo) {
      case 'HOY': return [h, h];
      case 'AYER': { const y = sumarDias(h, -1); return [y, y]; }
      case 'SEMANA': return [lunesDe(h), h];
      case 'SEMANA_ANT': { const l = sumarDias(lunesDe(h), -7); return [l, sumarDias(l, 6)]; }
      case 'ULT30': return [sumarDias(h, -29), h];
      case 'MES_ANT': { const u = sumarDias(h.slice(0, 8) + '01', -1); return [u.slice(0, 8) + '01', u]; }
      case 'ANIO': return [h.slice(0, 4) + '-01-01', h];
      case 'ANIO_ANT': { const y = Number(h.slice(0, 4)) - 1; return [y + '-01-01', y + '-12-31']; }
      case 'PERSONAL': { const d = F.desde || h, a = F.hasta || h; return d <= a ? [d, a] : [a, d]; }
      default: return [h.slice(0, 8) + '01', h];
    }
  }
  const enRango = (iso, r) => { const d = dia(iso); return !!d && d >= r[0] && d <= r[1]; };
  const textoRango = r => r[0] === r[1] ? fechaCorta(r[0]) : 'del ' + fechaCorta(r[0]) + ' al ' + fechaCorta(r[1]);

  /** Empresas, sucursales e ids que mira el reporte (según el rol). */
  async function alcanceRep(rep) {
    const a = await F6.alcance();
    const todasEmp = rol() === AG && rep.todas && a.empresas.length > 1;
    if (F.empresaId === TODAS && !todasEmp) F.empresaId = '';
    if (F.empresaId !== TODAS && !a.empresas.some(e => mismo(e.id, F.empresaId))) {
      F.empresaId = (App.contexto.empresa && a.empresas.some(e => mismo(e.id, App.contexto.empresa.id)) ? App.contexto.empresa.id : (a.empresas[0] || {}).id) || '';
    }
    const sucsEmp = F.empresaId === TODAS ? a.sucursales : a.sucursales.filter(s => mismo(s.empresa_id, F.empresaId));
    if (F.sucursalId && !sucsEmp.some(s => mismo(s.id, F.sucursalId))) F.sucursalId = '';
    // El cajero mira su sucursal (la activa)
    if (rol() === CAJ && !F.sucursalId && sucsEmp.length) F.sucursalId = ((App.contexto.sucursal && sucsEmp.find(s => mismo(s.id, App.contexto.sucursal.id))) || sucsEmp[0]).id;
    const sucs = F.sucursalId && F.empresaId !== TODAS ? sucsEmp.filter(s => mismo(s.id, F.sucursalId)) : sucsEmp;
    const empresa = F.empresaId === TODAS ? (App.contexto.empresa || a.empresas[0] || {}) : (a.empresas.find(e => mismo(e.id, F.empresaId)) || {});
    return { a: a, todasEmp: todasEmp, sucsEmp: sucsEmp, sucs: sucs, ids: new Set(sucs.map(s => String(s.id))), empresa: empresa,
      suc: sucs.length === 1 ? sucs[0] : null, nomSuc: id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '',
      nomEmp: id => (a.empresas.find(e => mismo(e.id, id)) || {}).nombre || '',
      empDeSuc: id => (a.sucursales.find(s => mismo(s.id, id)) || {}).empresa_id || '',
      textoDonde: F.empresaId === TODAS ? 'Todas las empresas' : (empresa.nombre || '') + ' · ' + (sucs.length === 1 ? sucs[0].nombre : sucs.length === sucsEmp.length ? 'todas las sucursales' : sucs.length + ' sucursales') };
  }

  /** Usuarios que venden (para el filtro Vendedor). */
  async function vendedores(al) {
    const emp = F.empresaId === TODAS ? null : F.empresaId;
    return (await Datos.listar('USUARIOS', u => (!emp || mismo(u.empresa_id, emp) || u.rol === AG) && [VEN, CAJ, ADM, AG].indexOf(u.rol) >= 0))
      .sort((x, y) => txt(x.nombre).localeCompare(txt(y.nombre), 'es'));
  }

  // ============================================================
  //  AGRUPAR
  // ============================================================
  const AGRUPAR_TIEMPO = [['DIA', 'Día'], ['SEMANA', 'Semana'], ['MES', 'Mes'], ['ANIO', 'Año']];
  const etqMes = k => MESES[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4);
  function claveTiempo(tipo, iso) {
    const d = dia(iso);
    if (tipo === 'SEMANA') return lunesDe(d);
    if (tipo === 'MES') return d.slice(0, 7);
    if (tipo === 'ANIO') return d.slice(0, 4);
    return d;
  }
  function etiquetaTiempo(tipo, k) {
    if (tipo === 'SEMANA') return 'Sem. ' + F7.util.textoSemana(k);
    if (tipo === 'MES') return etqMes(k);
    if (tipo === 'ANIO') return k;
    return fechaCorta(k);
  }
  /** Todas las claves de tiempo del rango (para que el gráfico no tenga huecos). */
  function clavesRango(tipo, r) {
    const out = [];
    if (tipo === 'DIA') { let d = r[0], g = 0; while (d <= r[1] && g++ < 400) { out.push(d); d = sumarDias(d, 1); } }
    else if (tipo === 'SEMANA') { let d = lunesDe(r[0]), g = 0; while (d <= r[1] && g++ < 120) { out.push(d); d = sumarDias(d, 7); } }
    else if (tipo === 'MES') { let y = Number(r[0].slice(0, 4)), m = Number(r[0].slice(5, 7)), g = 0; const fin = r[1].slice(0, 7);
      while (g++ < 120) { const k = y + '-' + String(m).padStart(2, '0'); if (k > fin) break; out.push(k); m++; if (m > 12) { m = 1; y++; } } }
    else { for (let y = Number(r[0].slice(0, 4)); y <= Number(r[1].slice(0, 4)); y++) out.push(String(y)); }
    return out.length <= 400 ? out : [];
  }
  const esTiempo = t => ['DIA', 'SEMANA', 'MES', 'ANIO'].indexOf(t) >= 0;
  /** Map clave → objeto acumulador. */
  function acumulador(base) {
    const m = new Map();
    return { m: m, get: (k, etq) => { if (!m.has(k)) m.set(k, Object.assign({ k: k, etq: etq == null ? k : etq }, JSON.parse(JSON.stringify(base)))); return m.get(k); } };
  }
  /** Filas ordenadas: tiempo ascendente (con huecos en 0), lo demás por \"campo\" descendente. */
  function ordenar(acc, tipo, r, campo, base) {
    if (esTiempo(tipo)) {
      const claves = clavesRango(tipo, r);
      claves.forEach(k => acc.get(k, etiquetaTiempo(tipo, k)));
      return Array.from(acc.m.values()).sort((a, b) => String(a.k).localeCompare(String(b.k)));
    }
    return Array.from(acc.m.values()).sort((a, b) => (b[campo] || 0) - (a[campo] || 0) || String(a.etq).localeCompare(String(b.etq), 'es'));
  }

  // ============================================================
  //  DATOS COMUNES
  // ============================================================
  const factorDesc = v => { const s = n0(v.subtotal); return s > 0 ? Math.min(Math.max(n0(v.total) / s, 0), 1) : 1; };
  /** Ventas del periodo (sin anuladas ni por cobrar) y aparte las notas por cobrar. */
  async function ventasDe(al, r, op) {
    op = op || {};
    const todas = await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && enRango(v.fecha, r) && !anulado(v));
    const filtroVend = v => !op.vendedor || mismo(v.creado_por, op.vendedor);
    return { ventas: todas.filter(v => v.estado !== 'POR_COBRAR' && filtroVend(v)), porCobrar: todas.filter(v => v.estado === 'POR_COBRAR' && filtroVend(v)) };
  }
  /** Líneas de venta con el monto neto (descuento general repartido) y su costo (si se conoce). */
  async function lineasDe(ventas) {
    const porId = new Map(ventas.map(v => [String(v.id), v]));
    const det = await Datos.listar('VENTAS_DETALLE', d => porId.has(String(d.venta_id)));
    return det.map(d => {
      const v = porId.get(String(d.venta_id));
      const neto = red(n0(d.subtotal) * factorDesc(v), 4);
      const u = n0(d.cantidad_unidades) || n0(d.cantidad) * (n0(d.factor) || 1);
      const cu = n0(d.costo_unitario);
      const conCosto = (d.tipo_item || 'SUCURSAL') === 'SUCURSAL' && !!d.producto_id && cu > 0;
      return { d: d, v: v, neto: neto, unidades: u, costo: conCosto ? red(cu * u, 4) : 0, conCosto: conCosto };
    });
  }
  /** Devoluciones vigentes del periodo (por la fecha de la devolución) con sus líneas. */
  async function devolucionesDe(al, r, op) {
    op = op || {};
    const devs = await Datos.listar('DEVOLUCIONES', d => al.ids.has(String(d.sucursal_id)) && !anulado(d) && enRango(d.fecha || d.creado_en, r));
    let ventasDev = new Map();
    if (op.vendedor) ventasDev = new Map((await Datos.listar('VENTAS', v => devs.some(d => mismo(d.documento_origen_id, v.id)))).map(v => [String(v.id), v]));
    const vale = d => !op.vendedor || (d.documento_origen_id && mismo((ventasDev.get(String(d.documento_origen_id)) || {}).creado_por, op.vendedor));
    const usadas = devs.filter(vale);
    const ids = new Set(usadas.map(d => String(d.id)));
    const det = await Datos.listar('DEVOLUCIONES_DETALLE', x => ids.has(String(x.devolucion_id)));
    const porDev = new Map(usadas.map(d => [String(d.id), d]));
    return { devs: usadas, lineas: det.map(x => ({ x: x, dev: porDev.get(String(x.devolucion_id)), monto: n0(x.subtotal), u: n0(x.cantidad_unidades), cu: n0(x.costo_unitario),
      buena: x.reingresa_stock === 'SI' })) };
  }

  // ============================================================
  //  REPORTE: VENTAS
  // ============================================================
  const AGR_VENTAS = AGRUPAR_TIEMPO.concat([['SUCURSAL', 'Sucursal'], ['VENDEDOR', 'Vendedor'], ['CLIENTE', 'Cliente'], ['PRODUCTO', 'Producto (más vendidos)'],
    ['MENOS', 'Producto (menos vendidos)'], ['CATEGORIA', 'Categoría'], ['MARCA', 'Marca'], ['METODO', 'Método de pago']]);

  async function repVentas(rep, al) {
    const r = rango();
    const tipo = agruparDe(rep, 'DIA');
    const vend = filtroVendedor();
    const { ventas, porCobrar } = await ventasDe(al, r, { vendedor: vend });
    const nomUsu = await F7.util.nombresUsuarios();
    const ab = await F7.abonosPorVenta();
    const c = await Catalogo.cargar();
    const total = red(ventas.reduce((s, v) => s + n0(v.total), 0), 2);
    const contado = red(ventas.filter(v => v.tipo_venta !== 'CREDITO').reduce((s, v) => s + n0(v.total), 0), 2);
    const cred = ventas.filter(v => v.tipo_venta === 'CREDITO');
    const credito = red(cred.reduce((s, v) => s + Math.max(n0(v.total) - n0(v.pagado_inicial), 0), 0), 2);
    const pendiente = red(cred.reduce((s, v) => s + Math.max(F7.saldoVenta(v, ab), 0), 0), 2);
    const abonado = red(credito - pendiente, 2);
    const cobradoAlVender = red(total - credito, 2);
    const desc = red(ventas.reduce((s, v) => s + n0(v.descuento_monto), 0), 2);
    const porAprobar = ventas.filter(v => v.aprobacion === 'POR_APROBAR');
    const dv = esGerencia() || rol() === CAJ ? await devolucionesDe(al, r, { vendedor: vend }) : { devs: [], lineas: [] };
    const devuelto = red(dv.devs.reduce((s, d) => s + n0(d.total), 0), 2);
    const pc = red(porCobrar.reduce((s, v) => s + n0(v.total), 0), 2);

    const kpis = [
      { t: 'Total vendido', v: total, tipo: 'bs', sub: ventas.length + ' nota(s)', clase: 'grande' },
      { t: 'Cobrado al momento', v: cobradoAlVender, tipo: 'bs', sub: 'contado + pagos iniciales' },
      { t: 'Vendido a crédito', v: credito, tipo: 'bs', sub: cred.length + ' nota(s)' },
      { t: '   de eso ya abonado', v: abonado, tipo: 'bs' },
      { t: '   pendiente de cobro', v: pendiente, tipo: 'bs', clase: pendiente > 0 ? 'amarilla' : '' },
      { t: 'Notas en caja (por cobrar)', v: pc, tipo: 'bs', sub: porCobrar.length + ' nota(s) · aún no cuentan', clase: pc > 0 ? 'amarilla' : '' }
    ];
    if (dv.devs.length) kpis.push({ t: 'Devoluciones', v: -devuelto, tipo: 'bs', sub: dv.devs.length + ' devolución(es)' }, { t: 'Ventas netas', v: red(total - devuelto, 2), tipo: 'bs' });
    kpis.push({ t: 'Descuentos dados', v: desc, tipo: 'bs' }, { t: 'Venta promedio por nota', v: ventas.length ? red(total / ventas.length, 2) : 0, tipo: 'bs' });
    const avisos = [];
    if (porAprobar.length) avisos.push({ clase: 'msg-aviso', html: '<b>' + porAprobar.length + ' venta(s) por aprobar</b> (' + bs(porAprobar.reduce((s, v) => s + n0(v.total), 0)) + ') están contadas en el total y marcadas en el detalle.' });
    if (rol() === CAJ) avisos.push({ clase: 'msg-info', html: 'Como cajero ve las ventas del día de su sucursal.' });

    // ----- Agrupado -----
    const secciones = [];
    let grafico = null;
    const porProducto = ['PRODUCTO', 'MENOS', 'CATEGORIA', 'MARCA'].indexOf(tipo) >= 0;
    if (tipo === 'METODO') {
      const ids = new Set(ventas.map(v => String(v.id)));
      const metodos = await F7.util.metodosPago();
      const acc = acumulador({ v: 0, n: 0 });
      (await Datos.listar('VENTAS_PAGOS', p => ids.has(String(p.venta_id)))).forEach(p => {
        const g = acc.get(p.metodo_pago || 'EFECTIVO', F7.util.nombreMetodo(metodos, p.metodo_pago || 'EFECTIVO')); g.v += n0(p.monto); g.n++; });
      if (credito > 0) { const g = acc.get('__CRED', 'A crédito (sin cobrar al vender)'); g.v += credito; }
      const filas = ordenar(acc, tipo, r, 'v');
      secciones.push({ titulo: 'Por método de pago', cols: [{ t: 'Método', k: 'txt' }, { t: 'Pagos', k: 'num' }, { t: 'Monto', k: 'bs' }, { t: '% del total', k: 'pct' }],
        filas: filas.map(g => [g.etq, g.n, red(g.v, 2), total ? red(g.v / total * 100, 1) : 0]), totales: ['TOTAL', null, total, 100] });
      grafico = { titulo: 'Monto por método de pago', tipo: 'bs', datos: filas.map(g => ({ e: g.etq, v: red(g.v, 2) })) };
    } else if (porProducto) {
      const lin = await lineasDe(ventas);
      const acc = acumulador({ u: 0, v: 0, n: 0, cod: '', sub: '' });
      lin.forEach(l => {
        const p = l.d.producto_id ? c.porId.get(String(l.d.producto_id)) : null;
        let k, etq;
        if (tipo === 'CATEGORIA') { k = p ? String(p.categoria_id || '') : '__LIBRE'; etq = p ? (c.rutaCategoria(p.categoria_id) || 'Sin categoría') : 'Productos no registrados'; }
        else if (tipo === 'MARCA') { k = p ? String(p.marca_id || '') : '__LIBRE'; etq = p ? (c.nombreMarca(p.marca_id) || 'Sin marca') : 'Productos no registrados'; }
        else { k = p ? String(p.id) : 'L|' + txt(l.d.descripcion).toLowerCase(); etq = p ? p.nombre : (l.d.descripcion || 'No registrado'); }
        const g = acc.get(k, etq);
        g.u += l.unidades; g.v += l.neto; g.n++;
        if (p && !g.cod) { g.cod = p.codigo; g.sub = c.nombreMarca(p.marca_id); }
        if (!p && !g.cod) g.sub = 'No registrado';
      });
      if (tipo === 'MENOS') {
        // Todos los productos asignados (también los que no se vendieron), de menos a más vendido
        const asign = await Datos.listar('PRODUCTOS_SUCURSAL', x => al.ids.has(String(x.sucursal_id)) && x.estado !== 'INACTIVO');
        const st = await Catalogo.stocks();
        const stock = new Map();
        asign.forEach(x => stock.set(String(x.producto_id), (stock.get(String(x.producto_id)) || 0) + (st.get(x.sucursal_id + '|' + x.producto_id) || 0)));
        stock.forEach((s, pid) => { const p = c.porId.get(pid); if (p && p.estado !== 'INACTIVO') { const g = acc.get(pid, p.nombre); g.cod = p.codigo; g.sub = c.nombreMarca(p.marca_id); g.stock = s; } });
        const filas = Array.from(acc.m.values()).filter(g => stock.has(String(g.k))).sort((a, b) => a.u - b.u || a.v - b.v || String(a.etq).localeCompare(String(b.etq), 'es'));
        const sinVenta = filas.filter(g => !g.u).length;
        avisos.push({ clase: 'msg-info', html: '<b>' + sinVenta + ' producto(s) asignado(s) no se vendieron</b> en el periodo. Primero los que menos se vendieron.' });
        secciones.push({ titulo: 'Productos de menos a más vendidos', cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Unidades vendidas', k: 'num' },
          { t: 'Vendido', k: 'bs' }, { t: 'Stock actual', k: 'num' }],
        filas: filas.map(g => [g.cod, { t: g.etq, sub: g.sub }, g.u, red(g.v, 2), g.stock || 0]), cero: true });
      } else {
        const filas = ordenar(acc, tipo, r, 'v');
        const prod = tipo === 'PRODUCTO';
        secciones.push({ titulo: prod ? 'Productos más vendidos' : tipo === 'CATEGORIA' ? 'Por categoría' : 'Por marca',
          cols: (prod ? [{ t: 'Código', k: 'txt' }] : []).concat([{ t: prod ? 'Producto' : tipo === 'CATEGORIA' ? 'Categoría' : 'Marca', k: 'txt' }, { t: 'Unidades', k: 'num' },
            { t: 'Vendido (con descuento)', k: 'bs' }, { t: '% del total', k: 'pct' }]),
          filas: filas.map(g => (prod ? [g.cod] : []).concat([prod ? { t: g.etq, sub: g.sub } : g.etq, g.u, red(g.v, 2), total ? red(g.v / total * 100, 1) : 0])),
          totales: (prod ? ['TOTAL'] : []).concat([prod ? filas.length + ' producto(s)' : 'TOTAL', red(filas.reduce((s, g) => s + g.u, 0), 3), red(filas.reduce((s, g) => s + g.v, 0), 2), 100]) });
        grafico = { titulo: (prod ? 'Los 12 productos más vendidos' : 'Vendido') + ' (Bs)', tipo: 'bs', datos: filas.slice(0, 12).map(g => ({ e: g.etq, v: red(g.v, 2) })) };
      }
    } else {
      const acc = acumulador({ n: 0, v: 0, contado: 0, credito: 0, pend: 0 });
      ventas.forEach(v => {
        let k, etq;
        if (esTiempo(tipo)) { k = claveTiempo(tipo, v.fecha); etq = etiquetaTiempo(tipo, k); }
        else if (tipo === 'SUCURSAL') { k = String(v.sucursal_id); etq = al.nomSuc(v.sucursal_id) + (F.empresaId === TODAS ? ' · ' + al.nomEmp(al.empDeSuc(v.sucursal_id)) : ''); }
        else if (tipo === 'EMPRESA') { k = String(al.empDeSuc(v.sucursal_id)); etq = al.nomEmp(k); }
        else if (tipo === 'VENDEDOR') { k = String(v.creado_por || ''); etq = nomUsu(k) || '—'; }
        else { k = v.cliente_id ? String(v.cliente_id) : 'G|' + txt(v.cliente_nombre).toLowerCase(); etq = v.cliente_nombre || 'Cliente general'; }
        const g = acc.get(k, etq);
        g.n++; g.v += n0(v.total);
        if (v.tipo_venta === 'CREDITO') { g.credito += n0(v.total) - n0(v.pagado_inicial); g.contado += n0(v.pagado_inicial); g.pend += Math.max(F7.saldoVenta(v, ab), 0); }
        else g.contado += n0(v.total);
      });
      const filas = ordenar(acc, tipo, r, 'v');
      const nombre = { DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año', SUCURSAL: 'Sucursal', EMPRESA: 'Empresa', VENDEDOR: 'Vendedor', CLIENTE: 'Cliente' }[tipo];
      secciones.push({ titulo: 'Ventas por ' + nombre.toLowerCase(), cols: [{ t: nombre, k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Vendido', k: 'bs' }, { t: 'Cobrado al vender', k: 'bs' },
        { t: 'A crédito', k: 'bs' }, { t: 'Pendiente', k: 'bs' }, { t: '% del total', k: 'pct' }],
      filas: filas.map(g => [g.etq, g.n, red(g.v, 2), red(g.contado, 2), red(g.credito, 2), red(g.pend, 2), total ? red(g.v / total * 100, 1) : 0]),
      totales: ['TOTAL', ventas.length, total, cobradoAlVender, credito, pendiente, 100],
      clic: tipo === 'VENDEDOR' && !vend && esGerencia() ? i => { F.vendedor = filas[i].k; refrescar(); } : null });
      grafico = { titulo: 'Vendido por ' + nombre.toLowerCase() + ' (Bs)', tipo: 'bs', datos: (esTiempo(tipo) ? filas : filas.slice(0, 12)).map(g => ({ e: g.etq, v: red(g.v, 2) })) };
    }
    // Detalle (Excel y pantalla, abre la nota)
    const notas = ventas.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    secciones.push({ titulo: 'Notas de venta (' + notas.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Cliente', k: 'txt' },
      { t: 'Vendedor', k: 'txt' }, { t: 'Pago', k: 'txt' }, { t: 'Total', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
    filas: notas.map(v => [{ t: v.numero, sub: v.aprobacion === 'POR_APROBAR' ? 'Por aprobar' : v.devolucion === 'TOTAL' ? 'Devuelta' : v.devolucion === 'PARCIAL' ? 'Devuelta en parte' : '' },
      fechaCorta(v.fecha), al.nomSuc(v.sucursal_id), v.cliente_nombre || 'Cliente general', nomUsu(v.creado_por), v.tipo_venta === 'CREDITO' ? 'Crédito' : 'Contado',
      n0(v.total), v.tipo_venta === 'CREDITO' ? Math.max(F7.saldoVenta(v, ab), 0) : 0]),
    plegada: true, clic: i => F7.verDocumento('VENTA', notas[i].id), noPdf: notas.length > 300 });
    if (porCobrar.length) secciones.push({ titulo: 'Notas en caja, por cobrar (' + porCobrar.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Cliente', k: 'txt' }, { t: 'Vendedor', k: 'txt' }, { t: 'Total', k: 'bs' }],
      filas: porCobrar.map(v => [v.numero, fechaCorta(v.fecha), v.cliente_nombre || 'Cliente general', nomUsu(v.creado_por), n0(v.total)]), totales: ['TOTAL', null, null, null, pc], plegada: true,
      clic: i => F7.verDocumento('VENTA', porCobrar[i].id) });
    return { titulo: 'Ventas', pdfTitulo: 'REPORTE DE VENTAS', sub: textoRango(r) + (vend ? ' · vendedor: ' + nomUsu(vend) : ''), kpis: kpis, avisos: avisos, grafico: grafico, secciones: secciones };
  }

  // ============================================================
  //  REPORTE: GANANCIAS
  // ============================================================
  const AGR_GANANCIAS = AGRUPAR_TIEMPO.concat([['SUCURSAL', 'Sucursal'], ['VENDEDOR', 'Vendedor'], ['PRODUCTO', 'Producto'], ['CATEGORIA', 'Categoría'], ['MARCA', 'Marca'], ['CLIENTE', 'Cliente']]);

  async function repGanancias(rep, al) {
    const r = rango();
    const tipo = agruparDe(rep, 'MES');
    const vend = filtroVendedor();
    const { ventas } = await ventasDe(al, r, { vendedor: vend });
    const lin = await lineasDe(ventas);
    const dv = await devolucionesDe(al, r, { vendedor: vend });
    const c = await Catalogo.cargar();
    const nomUsu = await F7.util.nombresUsuarios();
    const ventaDe = new Map((await Datos.listar('VENTAS', v => dv.devs.some(d => mismo(d.documento_origen_id, v.id)))).map(v => [String(v.id), v]));

    let vendCon = 0, costo = 0, sinCosto = 0, devCon = 0, devSin = 0, costoVuelve = 0, perdidaMal = 0;
    const sinCostoProd = new Map();
    const claveDe = (p, v, isoFecha, sucId, cliNom, cliId, desc) => {
      if (esTiempo(tipo)) { const k = claveTiempo(tipo, isoFecha); return [k, etiquetaTiempo(tipo, k)]; }
      if (tipo === 'SUCURSAL') return [String(sucId), al.nomSuc(sucId)];
      if (tipo === 'EMPRESA') { const e = al.empDeSuc(sucId); return [String(e), al.nomEmp(e)]; }
      if (tipo === 'VENDEDOR') return v ? [String(v.creado_por || ''), nomUsu(v.creado_por) || '—'] : ['__SIN', 'Devoluciones sin nota'];
      if (tipo === 'CLIENTE') return cliId ? [String(cliId), cliNom] : ['G|' + txt(cliNom).toLowerCase(), cliNom || 'Cliente general'];
      if (tipo === 'CATEGORIA') return p ? [String(p.categoria_id || ''), c.rutaCategoria(p.categoria_id) || 'Sin categoría'] : ['__LIBRE', 'Productos no registrados'];
      if (tipo === 'MARCA') return p ? [String(p.marca_id || ''), c.nombreMarca(p.marca_id) || 'Sin marca'] : ['__LIBRE', 'Productos no registrados'];
      return p ? [String(p.id), p.nombre, p.codigo] : ['L|' + txt(desc).toLowerCase(), desc || 'No registrado'];
    };
    const acc = acumulador({ v: 0, c: 0, sin: 0, dev: 0, cod: '' });
    lin.forEach(l => {
      const p = l.d.producto_id ? c.porId.get(String(l.d.producto_id)) : null;
      const kk = claveDe(p, l.v, l.v.fecha, l.v.sucursal_id, l.v.cliente_nombre || 'Cliente general', l.v.cliente_id, l.d.descripcion);
      const g = acc.get(kk[0], kk[1]);
      if (kk[2]) g.cod = kk[2];
      if (l.conCosto) { vendCon += l.neto; costo += l.costo; g.v += l.neto; g.c += l.costo; }
      else {
        sinCosto += l.neto; g.sin += l.neto;
        if ((l.d.tipo_item || 'SUCURSAL') === 'SUCURSAL' && p) { const x = sinCostoProd.get(String(p.id)) || { p: p, u: 0, v: 0 }; x.u += l.unidades; x.v += l.neto; sinCostoProd.set(String(p.id), x); }
      }
    });
    dv.lineas.forEach(l => {
      const v = l.dev.documento_origen_id ? ventaDe.get(String(l.dev.documento_origen_id)) : null;
      const p = l.x.producto_id ? c.porId.get(String(l.x.producto_id)) : null;
      const kk = claveDe(p, v, l.dev.fecha || l.dev.creado_en, l.dev.sucursal_id, l.dev.cliente_nombre || 'Cliente general', l.dev.cliente_id, l.x.descripcion);
      const g = acc.get(kk[0], kk[1]);
      if (l.cu > 0) {
        devCon += l.monto; g.dev += l.monto; g.v -= l.monto;
        if (l.buena) { costoVuelve += l.cu * l.u; g.c -= l.cu * l.u; } else perdidaMal += l.cu * l.u;
      } else devSin += l.monto;
    });
    const netoCon = red(vendCon - devCon, 2), costoNeto = red(costo - costoVuelve, 2), gan = red(netoCon - costoNeto, 2);
    const margen = netoCon > 0 ? red(gan / netoCon * 100, 1) : 0;
    const kpis = [
      { t: 'Vendido con costo conocido', v: red(vendCon, 2), tipo: 'bs', sub: 'con el descuento ya restado' },
      { t: 'Devoluciones', v: -red(devCon, 2), tipo: 'bs' },
      { t: 'Ventas netas', v: netoCon, tipo: 'bs' },
      { t: 'Costo de lo vendido', v: -costoNeto, tipo: 'bs', sub: 'precio de adquisición (incluye transporte)' + (costoVuelve > 0 ? '; ' + bs(costoVuelve) + ' volvieron al stock' : '') },
      { t: 'GANANCIA BRUTA', v: gan, tipo: 'bs', clase: gan < 0 ? 'roja' : 'verde grande', sub: margen + ' % sobre lo vendido' },
      { t: 'Ventas sin costo registrado', v: red(sinCosto - devSin, 2), tipo: 'bs', sub: 'no suman a la ganancia', clase: sinCosto > 0 ? 'amarilla' : '' },
      { t: 'Mercadería en mal estado (al costo)', v: red(perdidaMal, 2), tipo: 'bs', sub: 'devuelta y no volvió al stock (ya restada)', clase: perdidaMal > 0 ? 'roja' : '' }
    ];
    const avisos = [{ clase: 'msg-info', html: '<b>Cómo se calcula:</b> ventas netas (con el descuento ya restado, menos devoluciones) − lo que costó eso que se vendió. ' +
      'El costo es el <b>precio de adquisición</b> de cada producto al momento de la venta, que ya incluye el transporte de las compras. ' +
      'Para ver el dinero que entró y salió (compras, pagos, gastos) use <a href="#/reportes?r=flujo">Entradas y salidas de dinero</a>.' }];
    if (sinCosto > 0) avisos.push({ clase: 'msg-aviso', html: '<b>Ventas sin costo registrado: ' + bs(sinCosto) + '.</b> Son productos conseguidos para la venta, no registrados, o sin precio de adquisición. ' +
      'No se suman a la ganancia para no mostrar una ganancia falsa.' + (sinCostoProd.size ? ' Hay <b>' + sinCostoProd.size + ' producto(s) de la sucursal sin precio de adquisición</b> (lista abajo): cárguelo en Productos de la sucursal o registre una compra.' : '') });
    const filas = ordenar(acc, tipo, r, 'v');
    const nombre = { DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año', SUCURSAL: 'Sucursal', EMPRESA: 'Empresa', VENDEDOR: 'Vendedor', CLIENTE: 'Cliente', PRODUCTO: 'Producto', CATEGORIA: 'Categoría', MARCA: 'Marca' }[tipo];
    const prod = tipo === 'PRODUCTO';
    const secciones = [{ titulo: 'Ganancia por ' + nombre.toLowerCase(), cols: (prod ? [{ t: 'Código', k: 'txt' }] : []).concat([{ t: nombre, k: 'txt' }, { t: 'Ventas netas', k: 'bs' },
      { t: 'Costo', k: 'bs' }, { t: 'Ganancia', k: 'bs' }, { t: 'Margen', k: 'pct' }, { t: 'Sin costo', k: 'bs' }]),
    filas: filas.map(g => (prod ? [g.cod] : []).concat([g.etq, red(g.v, 2), red(g.c, 2), red(g.v - g.c, 2), g.v > 0 ? red((g.v - g.c) / g.v * 100, 1) : 0, red(g.sin, 2)])),
    totales: (prod ? ['TOTAL'] : []).concat([prod ? filas.length + ' producto(s)' : 'TOTAL', netoCon, costoNeto, gan, margen, red(sinCosto - devSin, 2)]) }];
    if (sinCostoProd.size) {
      const l2 = Array.from(sinCostoProd.values()).sort((a, b) => b.v - a.v);
      secciones.push({ titulo: 'Productos vendidos sin precio de adquisición (' + l2.length + ')', nota: 'Cargue su precio de adquisición para que entren en la ganancia.',
        cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Unidades', k: 'num' }, { t: 'Vendido', k: 'bs' }],
        filas: l2.map(x => [x.p.codigo, x.p.nombre, x.u, red(x.v, 2)]), plegada: true });
    }
    return { titulo: 'Ganancias', pdfTitulo: 'REPORTE DE GANANCIAS', sub: textoRango(r) + (vend ? ' · vendedor: ' + nomUsu(vend) : ''), kpis: kpis, avisos: avisos, secciones: secciones,
      grafico: { titulo: 'Ganancia por ' + nombre.toLowerCase() + ' (Bs)', tipo: 'bs', datos: (esTiempo(tipo) ? filas : filas.slice(0, 12)).map(g => ({ e: g.etq, v: red(g.v - g.c, 2) })) } };
  }

  // ============================================================
  //  REPORTE: ENTRADAS Y SALIDAS DE DINERO
  // ============================================================
  async function repFlujo(rep, al) {
    const r = rango();
    const tipo = agruparDe(rep, 'DIA');
    const metodos = await F7.util.metodosPago();
    const nomMet = m => F7.util.nombreMetodo(metodos, m || 'EFECTIVO');
    const cajas = new Map((await Datos.listar('CAJAS', x => al.ids.has(String(x.sucursal_id)))).map(x => [String(x.id), x]));
    const ventas = new Map((await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && !anulado(v))).map(v => [String(v.id), v]));
    const devs = await Datos.listar('DEVOLUCIONES', d => al.ids.has(String(d.sucursal_id)) && !anulado(d));
    const movDev = new Set(devs.map(d => String(d.caja_mov_id || '')).filter(Boolean));
    const E = [], S = [];   // { fecha, concepto, monto, metodo, suc, detalle }
    (await Datos.listar('VENTAS_PAGOS', p => ventas.has(String(p.venta_id)))).forEach(p => {
      const v = ventas.get(String(p.venta_id));
      const f = p.creado_en || v.cobrado_en || v.fecha;
      if (enRango(f, r)) E.push({ f: f, c: 'Cobrado en ventas', m: n0(p.monto), met: p.metodo_pago, suc: v.sucursal_id, det: v.numero });
    });
    (await Datos.listar('PAGOS_CLIENTES', p => al.ids.has(String(p.sucursal_id)) && !anulado(p) && p.metodo_pago !== 'DEVOLUCION' && enRango(p.fecha, r)))
      .forEach(p => E.push({ f: p.fecha, c: 'Cobros de deudas', m: n0(p.monto), met: p.metodo_pago, suc: p.sucursal_id, det: p.numero }));
    (await Datos.listar('CAJA_MOVIMIENTOS', m => cajas.has(String(m.caja_id)) && !anulado(m) && enRango(m.creado_en, r))).forEach(m => {
      const suc = cajas.get(String(m.caja_id)).sucursal_id;
      if (m.tipo === 'INGRESO') E.push({ f: m.creado_en, c: 'Otros ingresos de caja', m: n0(m.monto), met: m.metodo_pago, suc: suc, det: m.concepto });
      else if (!movDev.has(String(m.id))) S.push({ f: m.creado_en, c: 'Gastos y egresos de caja', m: n0(m.monto), met: m.metodo_pago, suc: suc, det: m.concepto });
    });
    devs.filter(d => n0(d.monto_caja) > 0 && enRango(d.fecha || d.creado_en, r))
      .forEach(d => S.push({ f: d.fecha || d.creado_en, c: 'Devoluciones a clientes', m: n0(d.monto_caja), met: d.metodo_devolucion, suc: d.sucursal_id, det: d.numero }));
    const compras = await Datos.listar('COMPRAS', x => al.ids.has(String(x.sucursal_id)) && !anulado(x) && enRango(x.fecha, r));
    compras.forEach(x => {
      if (x.tipo_pago !== 'CREDITO') S.push({ f: x.fecha, c: 'Compras al contado', m: n0(x.subtotal), met: 'EFECTIVO', suc: x.sucursal_id, det: x.numero });
      // Transporte: en compras al contado, o a crédito cuando el proveedor NO lo cobra (se pagó aparte al transportista)
      const enDeuda = x.tipo_pago === 'CREDITO' && n0(x.total) > n0(x.subtotal) + 0.005;
      if (n0(x.gasto_transporte) > 0 && !enDeuda) S.push({ f: x.fecha, c: 'Transporte de compras', m: n0(x.gasto_transporte), met: 'EFECTIVO', suc: x.sucursal_id, det: x.numero });
    });
    (await Datos.listar('PAGOS_PROVEEDORES', p => al.ids.has(String(p.sucursal_id)) && !anulado(p) && enRango(p.fecha, r)))
      .forEach(p => S.push({ f: p.fecha, c: 'Pagos a proveedores (compras a crédito)', m: n0(p.monto), met: p.metodo_pago, suc: p.sucursal_id, det: p.numero }));

    const sum = l => red(l.reduce((s, x) => s + x.m, 0), 2);
    const totE = sum(E), totS = sum(S), saldo = red(totE - totS, 2);
    const porConcepto = (l, orden) => orden.map(cn => [cn, sum(l.filter(x => x.c === cn))]).filter(x => x[1] > 0);
    const conE = porConcepto(E, ['Cobrado en ventas', 'Cobros de deudas', 'Otros ingresos de caja']);
    const conS = porConcepto(S, ['Compras al contado', 'Pagos a proveedores (compras a crédito)', 'Transporte de compras', 'Devoluciones a clientes', 'Gastos y egresos de caja']);
    const kpis = [{ t: 'ENTRADAS', v: totE, tipo: 'bs', clase: 'verde' }].concat(conE.map(x => ({ t: '   ' + x[0], v: x[1], tipo: 'bs' })),
      [{ t: 'SALIDAS', v: -totS, tipo: 'bs', clase: 'roja' }], conS.map(x => ({ t: '   ' + x[0], v: -x[1], tipo: 'bs' })),
      [{ t: 'Saldo del periodo', v: saldo, tipo: 'bs', clase: saldo < 0 ? 'roja grande' : 'verde grande', sub: 'entradas − salidas' }]);
    const acc = acumulador({ e: 0, s: 0 });
    const claveF = x => esTiempo(tipo) ? [claveTiempo(tipo, x.f), etiquetaTiempo(tipo, claveTiempo(tipo, x.f))] : tipo === 'EMPRESA' ? [al.empDeSuc(x.suc), al.nomEmp(al.empDeSuc(x.suc))] : [String(x.suc), al.nomSuc(x.suc)];
    E.forEach(x => { const k = claveF(x); acc.get(k[0], k[1]).e += x.m; });
    S.forEach(x => { const k = claveF(x); acc.get(k[0], k[1]).s += x.m; });
    const filas = ordenar(acc, tipo, r, 'e');
    const nombre = { DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año', SUCURSAL: 'Sucursal', EMPRESA: 'Empresa' }[tipo];
    const met = acumulador({ e: 0, s: 0 });
    E.forEach(x => { met.get(x.met || 'EFECTIVO', nomMet(x.met)).e += x.m; });
    S.forEach(x => { met.get(x.met || 'EFECTIVO', nomMet(x.met)).s += x.m; });
    const filasMet = ordenar(met, 'X', r, 'e');
    const todo = E.map(x => ['Entrada', x]).concat(S.map(x => ['Salida', x])).sort((a, b) => String(a[1].f).localeCompare(String(b[1].f)));
    return { titulo: 'Entradas y salidas de dinero', pdfTitulo: 'ENTRADAS Y SALIDAS', sub: textoRango(r), kpis: kpis,
      avisos: [{ clase: 'msg-info', html: 'Muestra el <b>dinero</b> que entró y salió, no la ganancia: una compra grande para todo el mes baja el saldo aunque la mercadería siga en el depósito. ' +
        'Para la ganancia use <a href="#/reportes?r=ganancias">Ganancias</a>. Las ventas a crédito cuentan recién cuando se cobran.' }],
      grafico: { titulo: 'Saldo por ' + nombre.toLowerCase() + ' (entradas − salidas)', tipo: 'bs', datos: filas.map(g => ({ e: g.etq, v: red(g.e - g.s, 2) })) },
      secciones: [
        { titulo: 'Por ' + nombre.toLowerCase(), cols: [{ t: nombre, k: 'txt' }, { t: 'Entradas', k: 'bs' }, { t: 'Salidas', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
          filas: filas.map(g => [g.etq, red(g.e, 2), red(g.s, 2), red(g.e - g.s, 2)]), totales: ['TOTAL', totE, totS, saldo] },
        { titulo: 'Por método de pago', cols: [{ t: 'Método', k: 'txt' }, { t: 'Entradas', k: 'bs' }, { t: 'Salidas', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
          filas: filasMet.map(g => [g.etq, red(g.e, 2), red(g.s, 2), red(g.e - g.s, 2)]), totales: ['TOTAL', totE, totS, saldo] },
        { titulo: 'Detalle de movimientos (' + todo.length + ')', cols: [{ t: 'Fecha', k: 'txt' }, { t: 'Tipo', k: 'txt' }, { t: 'Concepto', k: 'txt' }, { t: 'Documento / detalle', k: 'txt' },
          { t: 'Sucursal', k: 'txt' }, { t: 'Método', k: 'txt' }, { t: 'Monto', k: 'bs' }],
        filas: todo.map(([t, x]) => [fechaCorta(x.f), t, x.c, x.det || '', al.nomSuc(x.suc), nomMet(x.met), t === 'Salida' ? -x.m : x.m]), plegada: true, noPdf: todo.length > 300 }
      ] };
  }

  // ============================================================
  //  REPORTE: DEUDAS DE CLIENTES (al día de hoy)
  // ============================================================
  const TRAMOS = [['AL_DIA', 'Al día'], ['T30', '1 a 30 días'], ['T60', '31 a 60 días'], ['T90', '61 a 90 días'], ['T90M', 'Más de 90 días']];
  const diasVencida = venc => venc ? Math.round((Date.parse(hoy() + 'T12:00:00') - Date.parse(dia(venc) + 'T12:00:00')) / 86400000) : 0;
  const tramoDe = d => d <= 0 ? 'AL_DIA' : d <= 30 ? 'T30' : d <= 60 ? 'T60' : d <= 90 ? 'T90' : 'T90M';
  const colsTramos = () => TRAMOS.map(t => ({ t: t[0] === 'AL_DIA' ? 'Al día (no vencido)' : 'Vencido ' + t[1], k: 'bs' }));

  async function repDeudasClientes(rep, al) {
    const vend = filtroVendedor();
    const nomUsu = await F7.util.nombresUsuarios();
    const ab = await F7.abonosPorVenta();
    const clientes = new Map((await Datos.listar('CLIENTES')).map(x => [String(x.id), x]));
    let notas = (await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && v.tipo_venta === 'CREDITO' && !anulado(v) && v.estado !== 'POR_COBRAR' &&
      (!vend || mismo(v.creado_por, vend)))).map(v => ({ v: v, saldo: F7.saldoVenta(v, ab), dias: diasVencida(v.fecha_vencimiento) })).filter(o => o.saldo > 0.005);
    const opcClientes = Array.from(new Map(notas.map(o => [String(o.v.cliente_id), o.v.cliente_nombre || (clientes.get(String(o.v.cliente_id)) || {}).razon_social || '—'])).entries())
      .sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'es'));
    rep._opcClientes = opcClientes;
    if (F.cliente && !opcClientes.some(x => mismo(x[0], F.cliente))) F.cliente = '';
    if (F.cliente) notas = notas.filter(o => mismo(o.v.cliente_id, F.cliente));
    const tot = { AL_DIA: 0, T30: 0, T60: 0, T90: 0, T90M: 0 };
    notas.forEach(o => { tot[tramoDe(o.dias)] += o.saldo; });
    const total = red(notas.reduce((s, o) => s + o.saldo, 0), 2), vencido = red(total - tot.AL_DIA, 2);
    const grupo = (keyFn, etqFn) => {
      const acc = acumulador({ AL_DIA: 0, T30: 0, T60: 0, T90: 0, T90M: 0, total: 0, n: 0, cli: {}, sub: '' });
      notas.forEach(o => { const k = keyFn(o); const g = acc.get(k, etqFn(o)); g[tramoDe(o.dias)] += o.saldo; g.total += o.saldo; g.n++; g.cli[String(o.v.cliente_id)] = 1; });
      return Array.from(acc.m.values()).sort((a, b) => b.total - a.total);
    };
    const pv = grupo(o => String(o.v.creado_por || ''), o => nomUsu(o.v.creado_por) || '—');
    const pc = grupo(o => String(o.v.cliente_id), o => o.v.cliente_nombre || (clientes.get(String(o.v.cliente_id)) || {}).razon_social || '—');
    const filaT = g => TRAMOS.map(t => red(g[t[0]], 2));
    const totT = TRAMOS.map(t => red(tot[t[0]], 2));
    const kpis = [{ t: 'Total por cobrar', v: total, tipo: 'bs', clase: 'grande', sub: notas.length + ' nota(s) · ' + pc.length + ' cliente(s)' },
      { t: 'Vencido', v: vencido, tipo: 'bs', clase: vencido > 0 ? 'roja' : '' }].concat(TRAMOS.map(t => ({ t: t[0] === 'AL_DIA' ? 'Al día (no vencido)' : 'Vencido ' + t[1], v: red(tot[t[0]], 2), tipo: 'bs',
      clase: t[0] === 'T90M' && tot.T90M > 0 ? 'roja' : '' })));
    const secciones = [];
    if (!vend) secciones.push({ titulo: 'Deuda por vendedor', nota: 'La deuda es de la nota de venta y se cuenta para quien la vendió. Toque un vendedor para ver solo sus clientes.',
      cols: [{ t: 'Vendedor', k: 'txt' }, { t: 'Clientes', k: 'num' }, { t: 'Notas', k: 'num' }].concat(colsTramos(), [{ t: 'Total', k: 'bs' }]),
      filas: pv.map(g => [g.etq, Object.keys(g.cli).length, g.n].concat(filaT(g), [red(g.total, 2)])), totales: ['TOTAL', pc.length, notas.length].concat(totT, [total]),
      clic: i => { F.vendedor = pv[i].k; refrescar(); } });
    secciones.push({ titulo: 'Deuda por cliente', nota: F.cliente ? '' : 'Toque un cliente para ver solo sus notas.',
      cols: [{ t: 'Cliente', k: 'txt' }, { t: 'Notas', k: 'num' }].concat(colsTramos(), [{ t: 'Total', k: 'bs' }]),
      filas: pc.map(g => { const cl = clientes.get(String(g.k)) || {}; return [{ t: g.etq, sub: [cl.telefono, cl.cuenta_semanal === 'SI' ? 'Cuenta semanal' : ''].filter(Boolean).join(' · ') }, g.n].concat(filaT(g), [red(g.total, 2)]); }),
      totales: ['TOTAL', notas.length].concat(totT, [total]), clic: F.cliente ? null : i => { F.cliente = pc[i].k; refrescar(); } });
    const ord = notas.slice().sort((a, b) => b.dias - a.dias);
    secciones.push({ titulo: 'Notas con saldo (' + ord.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Vence', k: 'txt' }, { t: 'Días vencida', k: 'num' },
      { t: 'Cliente', k: 'txt' }, { t: 'Vendedor', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Total', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
    filas: ord.map(o => [o.v.numero, fechaCorta(o.v.fecha), fechaCorta(o.v.fecha_vencimiento), o.dias > 0 ? o.dias : 0, o.v.cliente_nombre || '', nomUsu(o.v.creado_por), al.nomSuc(o.v.sucursal_id),
      n0(o.v.total), red(o.saldo, 2)]), totales: ['TOTAL', null, null, null, null, null, null, null, total], plegada: pc.length > 1, clic: i => F7.verDocumento('VENTA', ord[i].v.id) });
    return { titulo: 'Deudas de clientes', pdfTitulo: 'DEUDAS DE CLIENTES', sub: 'al ' + fechaCorta(hoy()) + (vend ? ' · vendedor: ' + nomUsu(vend) : '') +
      (F.cliente ? ' · cliente: ' + ((opcClientes.find(x => mismo(x[0], F.cliente)) || [])[1] || '') : ''), kpis: kpis, secciones: secciones,
      avisos: vencido > 0 ? [{ clase: 'msg-aviso', html: '<b>' + bs(vencido) + ' vencido</b>. Los pagos se registran en <a href="#/pagos">Pagos y deudas</a>.' }] : [],
      grafico: { titulo: 'Deuda por antigüedad (Bs)', tipo: 'bs', datos: TRAMOS.map(t => ({ e: t[1], v: red(tot[t[0]], 2) })) } };
  }

  // ============================================================
  //  REPORTE: PAGOS DE CLIENTES (abonos a deudas)
  // ============================================================
  async function repPagosClientes(rep, al) {
    const r = rango();
    const vend = filtroVendedor();
    const nomUsu = await F7.util.nombresUsuarios();
    const metodos = await F7.util.metodosPago();
    const pagos = await Datos.listar('PAGOS_CLIENTES', p => al.ids.has(String(p.sucursal_id)) && !anulado(p) && p.metodo_pago !== 'DEVOLUCION' && enRango(p.fecha, r));
    const ids = new Set(pagos.map(p => String(p.id)));
    const det = await Datos.listar('PAGOS_CLIENTES_DETALLE', d => ids.has(String(d.pago_id)));
    const ventas = new Map((await Datos.listar('VENTAS', v => det.some(d => mismo(d.venta_id, v.id)))).map(v => [String(v.id), v]));
    const clientes = new Map((await Datos.listar('CLIENTES')).map(x => [String(x.id), x]));
    // Monto de cada pago que corresponde al filtro (vendedor de la venta)
    const aplicado = new Map();
    det.forEach(d => { const v = ventas.get(String(d.venta_id)); if (vend && (!v || !mismo(v.creado_por, vend))) return; aplicado.set(String(d.pago_id), (aplicado.get(String(d.pago_id)) || 0) + n0(d.monto_aplicado)); });
    const usar = pagos.map(p => ({ p: p, m: vend ? (aplicado.get(String(p.id)) || 0) : n0(p.monto) })).filter(o => o.m > 0.005).sort((a, b) => String(b.p.fecha).localeCompare(String(a.p.fecha)));
    const total = red(usar.reduce((s, o) => s + o.m, 0), 2);
    const pcli = acumulador({ n: 0, v: 0 }), pmet = acumulador({ n: 0, v: 0 }), pven = acumulador({ v: 0 }), pdia = acumulador({ v: 0 });
    usar.forEach(o => {
      const cl = clientes.get(String(o.p.cliente_id)) || {};
      const a = pcli.get(String(o.p.cliente_id), cl.razon_social || '—'); a.n++; a.v += o.m;
      const b = pmet.get(o.p.metodo_pago || 'EFECTIVO', F7.util.nombreMetodo(metodos, o.p.metodo_pago)); b.n++; b.v += o.m;
      const k = claveTiempo('DIA', o.p.fecha); pdia.get(k, etiquetaTiempo('DIA', k)).v += o.m;
    });
    det.forEach(d => { if (!ids.has(String(d.pago_id))) return; const v = ventas.get(String(d.venta_id)); const k = v ? String(v.creado_por || '') : ''; if (vend && k !== String(vend)) return;
      pven.get(k, nomUsu(k) || '—').v += n0(d.monto_aplicado); });
    const fc = ordenar(pcli, 'X', r, 'v'), fm = ordenar(pmet, 'X', r, 'v'), fv = ordenar(pven, 'X', r, 'v'), fd = ordenar(pdia, 'DIA', r, 'v');
    const secciones = [{ titulo: 'Por cliente', cols: [{ t: 'Cliente', k: 'txt' }, { t: 'Pagos', k: 'num' }, { t: 'Monto', k: 'bs' }], filas: fc.map(g => [g.etq, g.n, red(g.v, 2)]), totales: ['TOTAL', usar.length, total] }];
    if (!vend) secciones.push({ titulo: 'Por vendedor (de la nota pagada)', cols: [{ t: 'Vendedor', k: 'txt' }, { t: 'Monto aplicado', k: 'bs' }], filas: fv.map(g => [g.etq, red(g.v, 2)]), totales: ['TOTAL', total],
      clic: i => { F.vendedor = fv[i].k; refrescar(); } });
    secciones.push({ titulo: 'Por método de pago', cols: [{ t: 'Método', k: 'txt' }, { t: 'Pagos', k: 'num' }, { t: 'Monto', k: 'bs' }], filas: fm.map(g => [g.etq, g.n, red(g.v, 2)]), totales: ['TOTAL', usar.length, total] },
      { titulo: 'Pagos (' + usar.length + ')', cols: [{ t: 'Número', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Cliente', k: 'txt' }, { t: 'Método', k: 'txt' }, { t: 'Cobró', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Monto', k: 'bs' }],
        filas: usar.map(o => [o.p.numero, fechaCorta(o.p.fecha), (clientes.get(String(o.p.cliente_id)) || {}).razon_social || '', F7.util.nombreMetodo(metodos, o.p.metodo_pago), nomUsu(o.p.creado_por),
          al.nomSuc(o.p.sucursal_id), red(o.m, 2)]), totales: ['TOTAL', null, null, null, null, null, total], plegada: true });
    return { titulo: 'Pagos de clientes', pdfTitulo: 'PAGOS DE CLIENTES', sub: textoRango(r) + (vend ? ' · notas de ' + nomUsu(vend) : ''),
      kpis: [{ t: 'Total cobrado de deudas', v: total, tipo: 'bs', clase: 'grande', sub: usar.length + ' pago(s)' }, { t: 'Clientes que pagaron', v: fc.length, tipo: 'num' }],
      avisos: [{ clase: 'msg-info', html: 'Pagos de deudas (abonos). Lo que se cobró al momento de vender está en <a href="#/reportes?r=ventas">Ventas</a>.' }],
      grafico: { titulo: 'Cobrado por día (Bs)', tipo: 'bs', datos: fd.map(g => ({ e: g.etq, v: red(g.v, 2) })) }, secciones: secciones };
  }

  // ============================================================
  //  REPORTE: DEUDAS CON PROVEEDORES
  // ============================================================
  async function repDeudasProveedores(rep, al) {
    const provs = new Map((await Datos.listar('PROVEEDORES')).map(p => [String(p.id), p]));
    const pagado = new Map();
    (await Datos.listar('PAGOS_PROVEEDORES', p => !anulado(p))).forEach(p => pagado.set(String(p.compra_id), (pagado.get(String(p.compra_id)) || 0) + n0(p.monto)));
    const compras = (await Datos.listar('COMPRAS', x => al.ids.has(String(x.sucursal_id)) && x.tipo_pago === 'CREDITO' && !anulado(x)))
      .map(x => ({ x: x, saldo: red(n0(x.total) - (pagado.get(String(x.id)) || 0), 2), dias: diasVencida(x.fecha_vencimiento) })).filter(o => o.saldo > 0.005);
    const tot = { AL_DIA: 0, T30: 0, T60: 0, T90: 0, T90M: 0 };
    compras.forEach(o => { tot[tramoDe(o.dias)] += o.saldo; });
    const total = red(compras.reduce((s, o) => s + o.saldo, 0), 2), vencido = red(total - tot.AL_DIA, 2);
    const acc = acumulador({ AL_DIA: 0, T30: 0, T60: 0, T90: 0, T90M: 0, total: 0, n: 0 });
    compras.forEach(o => { const g = acc.get(String(o.x.proveedor_id), (provs.get(String(o.x.proveedor_id)) || {}).razon_social || '—'); g[tramoDe(o.dias)] += o.saldo; g.total += o.saldo; g.n++; });
    const filas = Array.from(acc.m.values()).sort((a, b) => b.total - a.total);
    const ord = compras.slice().sort((a, b) => b.dias - a.dias);
    return { titulo: 'Deudas con proveedores', pdfTitulo: 'DEUDAS CON PROVEEDORES', sub: 'al ' + fechaCorta(hoy()),
      kpis: [{ t: 'Total por pagar', v: total, tipo: 'bs', clase: 'grande', sub: compras.length + ' compra(s) · ' + filas.length + ' proveedor(es)' },
        { t: 'Vencido', v: vencido, tipo: 'bs', clase: vencido > 0 ? 'roja' : '' }].concat(TRAMOS.map(t => ({ t: t[0] === 'AL_DIA' ? 'Al día (no vencido)' : 'Vencido ' + t[1], v: red(tot[t[0]], 2), tipo: 'bs' }))),
      avisos: [{ clase: 'msg-info', html: 'Los pagos se registran en <a href="#/cuentas-pagar">Cuentas por pagar</a>.' }],
      grafico: { titulo: 'Deuda por antigüedad (Bs)', tipo: 'bs', datos: TRAMOS.map(t => ({ e: t[1], v: red(tot[t[0]], 2) })) },
      secciones: [{ titulo: 'Por proveedor', cols: [{ t: 'Proveedor', k: 'txt' }, { t: 'Compras', k: 'num' }].concat(colsTramos(), [{ t: 'Total', k: 'bs' }]),
        filas: filas.map(g => [g.etq, g.n].concat(TRAMOS.map(t => red(g[t[0]], 2)), [red(g.total, 2)])), totales: ['TOTAL', compras.length].concat(TRAMOS.map(t => red(tot[t[0]], 2)), [total]) },
      { titulo: 'Compras con saldo (' + ord.length + ')', cols: [{ t: 'Compra', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Factura', k: 'txt' }, { t: 'Vence', k: 'txt' }, { t: 'Días vencida', k: 'num' },
        { t: 'Proveedor', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Total', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
      filas: ord.map(o => [o.x.numero, fechaCorta(o.x.fecha), o.x.nro_doc_proveedor || '', fechaCorta(o.x.fecha_vencimiento), o.dias > 0 ? o.dias : 0,
        (provs.get(String(o.x.proveedor_id)) || {}).razon_social || '', al.nomSuc(o.x.sucursal_id), n0(o.x.total), o.saldo]), totales: ['TOTAL', null, null, null, null, null, null, null, total], plegada: true }] };
  }

  // ============================================================
  //  REPORTE: CIERRES DE CAJA
  // ============================================================
  async function repCajas(rep, al) {
    const r = rango();
    const nomUsu = await F7.util.nombresUsuarios();
    const cajas = (await Datos.listar('CAJAS', x => al.ids.has(String(x.sucursal_id)) && enRango(x.apertura_en, r))).sort((a, b) => String(b.apertura_en).localeCompare(String(a.apertura_en)));
    const filas = [];
    let sobra = 0, falta = 0, cuadra = 0, ventas = 0, cobros = 0, egresos = 0;
    for (const x of cajas) {
      const abierta = x.estado !== 'CERRADA';
      let esperado = n0(x.esperado_efectivo), tv = n0(x.total_ventas), tc = n0(x.total_cobros), te = n0(x.total_egresos);
      if (abierta) { const rs = await F7.resumenCaja(x); esperado = rs.esperado; tv = rs.totalVentas; tc = rs.totalCobros; te = rs.totalEgresos; }
      const dif = abierta ? null : n0(x.diferencia_caja);
      if (dif != null) { if (Math.abs(dif) < 0.005) cuadra++; else if (dif > 0) sobra += dif; else falta += dif; }
      ventas += tv; cobros += tc; egresos += te;
      filas.push({ x: x, f: [{ t: String(x.numero).split('-').pop(), sub: x.numero }, al.nomSuc(x.sucursal_id), nomUsu(x.usuario_id || x.creado_por), U.fechaCorta(x.apertura_en),
        abierta ? 'Abierta' : U.fechaCorta(x.cierre_en), red(n0(x.monto_apertura), 2), red(tv, 2), red(tc, 2), red(te, 2), red(esperado, 2),
        abierta ? null : n0(x.contado_efectivo), dif == null ? { t: 'Abierta' } : { t: Math.abs(dif) < 0.005 ? 'Cuadra' : (dif > 0 ? 'Sobran ' : 'Faltan ') + bs(Math.abs(dif)), c: Math.abs(dif) < 0.005 ? 'verde' : 'roja', v: dif }] });
    }
    const cerradas = cajas.filter(x => x.estado === 'CERRADA').length;
    return { titulo: 'Cierres de caja', pdfTitulo: 'CIERRES DE CAJA', sub: textoRango(r) + ' (por fecha de apertura)',
      kpis: [{ t: 'Cajas', v: cajas.length, tipo: 'num', sub: cerradas + ' cerrada(s) · ' + (cajas.length - cerradas) + ' abierta(s)' }, { t: 'Cuadraron', v: cuadra, tipo: 'num', clase: 'verde' },
        { t: 'Sobrantes', v: red(sobra, 2), tipo: 'bs', clase: sobra > 0 ? 'amarilla' : '' }, { t: 'Faltantes', v: red(falta, 2), tipo: 'bs', clase: falta < 0 ? 'roja' : '' },
        { t: 'Cobrado en ventas', v: red(ventas, 2), tipo: 'bs' }, { t: 'Cobros de deudas', v: red(cobros, 2), tipo: 'bs' }, { t: 'Egresos', v: red(egresos, 2), tipo: 'bs' }],
      avisos: [{ clase: 'msg-info', html: 'Toque una caja para imprimir su cierre (carta o ticket).' }],
      secciones: [{ titulo: 'Cajas (' + cajas.length + ')', cols: [{ t: 'Caja', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Abrió', k: 'txt' }, { t: 'Apertura', k: 'txt' }, { t: 'Cierre', k: 'txt' },
        { t: 'Inicial', k: 'bs' }, { t: 'Ventas', k: 'bs' }, { t: 'Cobros', k: 'bs' }, { t: 'Egresos', k: 'bs' }, { t: 'Efectivo esperado', k: 'bs' }, { t: 'Contado', k: 'bs' }, { t: 'Resultado', k: 'txt' }],
      filas: filas.map(o => o.f), clic: i => imprimirCaja(filas[i].x) }] };
  }
  function imprimirCaja(caja) {
    App.modal({ titulo: 'Caja ' + caja.numero, html: '<p style="margin:0">¿Cómo quiere imprimir ' + (caja.estado === 'CERRADA' ? 'el cierre' : 'el resumen (la caja sigue abierta)') + '?</p>',
      botones: [{ t: 'Cancelar' }, { t: 'Ticket', clase: 'btn-borde', accion: () => { F7.imprimirCierre(caja, 'ticket'); } }, { t: 'Hoja carta', clase: 'btn-principal', accion: () => { F7.imprimirCierre(caja, 'carta'); } }] });
  }

  // ============================================================
  //  REPORTE: RESUMEN DEL DÍA
  // ============================================================
  async function repResumen(rep, al) {
    const d = F.dia || hoy();
    const r = [d, d];
    const soloYo = rol() === VEN;
    const conCosto = esGerencia();
    const nomUsu = await F7.util.nombresUsuarios();
    const metodos = await F7.util.metodosPago();
    const nomMet = m => F7.util.nombreMetodo(metodos, m || 'EFECTIVO');
    const { ventas, porCobrar } = await ventasDe(al, r, { vendedor: soloYo ? yo() : '' });
    const total = red(ventas.reduce((s, v) => s + n0(v.total), 0), 2);
    const cred = ventas.filter(v => v.tipo_venta === 'CREDITO');
    const credito = red(cred.reduce((s, v) => s + Math.max(n0(v.total) - n0(v.pagado_inicial), 0), 0), 2);
    const desc = red(ventas.reduce((s, v) => s + n0(v.descuento_monto), 0), 2);
    const pc = red(porCobrar.reduce((s, v) => s + n0(v.total), 0), 2);
    const pa = ventas.filter(v => v.aprobacion === 'POR_APROBAR');
    // Cobrado hoy por método (pagos de ventas registrados hoy + pagos de deudas de hoy)
    const vTodas = new Map((await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && !anulado(v) && (!soloYo || mismo(v.creado_por, yo())))).map(v => [String(v.id), v]));
    const met = acumulador({ ventas: 0, cobros: 0 });
    (await Datos.listar('VENTAS_PAGOS', p => vTodas.has(String(p.venta_id)) && enRango(p.creado_en || (vTodas.get(String(p.venta_id)) || {}).fecha, r)))
      .forEach(p => { met.get(p.metodo_pago || 'EFECTIVO', nomMet(p.metodo_pago)).ventas += n0(p.monto); });
    const cobros = soloYo ? [] : await Datos.listar('PAGOS_CLIENTES', p => al.ids.has(String(p.sucursal_id)) && !anulado(p) && p.metodo_pago !== 'DEVOLUCION' && enRango(p.fecha, r));
    cobros.forEach(p => { met.get(p.metodo_pago || 'EFECTIVO', nomMet(p.metodo_pago)).cobros += n0(p.monto); });
    const filasMet = ordenar(met, 'X', r, 'ventas');
    const cobVentas = red(filasMet.reduce((s, g) => s + g.ventas, 0), 2), cobDeudas = red(filasMet.reduce((s, g) => s + g.cobros, 0), 2);
    // Caja, devoluciones y ganancia (no para el vendedor)
    let ingresos = 0, egresos = 0, devuelto = 0, nDev = 0, cajasTxt = [], gan = null;
    if (!soloYo) {
      const cajas = await Datos.listar('CAJAS', x => al.ids.has(String(x.sucursal_id)) && (enRango(x.apertura_en, r) || (x.estado !== 'CERRADA' && dia(x.apertura_en) <= d)));
      const cajIds = new Set(cajas.map(x => String(x.id)));
      const devs = await Datos.listar('DEVOLUCIONES', x => al.ids.has(String(x.sucursal_id)) && !anulado(x) && enRango(x.fecha || x.creado_en, r));
      const movDev = new Set(devs.map(x => String(x.caja_mov_id || '')));
      (await Datos.listar('CAJA_MOVIMIENTOS', m => cajIds.has(String(m.caja_id)) && !anulado(m) && enRango(m.creado_en, r) && !movDev.has(String(m.id))))
        .forEach(m => { if (m.tipo === 'INGRESO') ingresos += n0(m.monto); else egresos += n0(m.monto); });
      devuelto = red(devs.reduce((s, x) => s + n0(x.total), 0), 2); nDev = devs.length;
      for (const x of cajas) {
        if (x.estado === 'CERRADA') { const dif = n0(x.diferencia_caja); cajasTxt.push({ n: x.numero, suc: al.nomSuc(x.sucursal_id), est: 'Cerrada', esp: n0(x.esperado_efectivo), cont: n0(x.contado_efectivo),
          res: Math.abs(dif) < 0.005 ? 'Cuadra' : (dif > 0 ? 'Sobran ' : 'Faltan ') + bs(Math.abs(dif)) }); }
        else { const rs = await F7.resumenCaja(x); cajasTxt.push({ n: x.numero, suc: al.nomSuc(x.sucursal_id), est: 'Abierta', esp: rs.esperado, cont: null, res: 'Abierta' }); }
      }
      if (conCosto) {
        const lin = await lineasDe(ventas);
        const vCon = lin.filter(l => l.conCosto).reduce((s, l) => s + l.neto, 0), cst = lin.reduce((s, l) => s + l.costo, 0);
        gan = { v: red(vCon - cst, 2), pct: vCon > 0 ? red((vCon - cst) / vCon * 100, 1) : 0, sin: red(lin.filter(l => !l.conCosto).reduce((s, l) => s + l.neto, 0), 2) };
      }
    }
    // Productos más vendidos y por vendedor
    const lin2 = await lineasDe(ventas);
    const pp = acumulador({ u: 0, v: 0 });
    lin2.forEach(l => { const g = pp.get(l.d.producto_id ? String(l.d.producto_id) : 'L|' + l.d.descripcion, l.d.descripcion || l.d.codigo || '—'); g.u += l.unidades; g.v += l.neto; });
    const top = ordenar(pp, 'X', r, 'v').slice(0, 10);
    const pv = acumulador({ n: 0, v: 0, cred: 0 });
    ventas.forEach(v => { const g = pv.get(String(v.creado_por || ''), nomUsu(v.creado_por) || '—'); g.n++; g.v += n0(v.total); if (v.tipo_venta === 'CREDITO') g.cred += n0(v.total) - n0(v.pagado_inicial); });
    const fpv = ordenar(pv, 'X', r, 'v');

    const kpis = [{ t: 'Total vendido', v: total, tipo: 'bs', clase: 'grande', sub: ventas.length + ' nota(s)' }, { t: 'Al contado / pagado al vender', v: red(total - credito, 2), tipo: 'bs' },
      { t: 'A crédito', v: credito, tipo: 'bs' }, { t: 'Notas en caja (por cobrar)', v: pc, tipo: 'bs', sub: porCobrar.length + ' nota(s)', clase: pc > 0 ? 'amarilla' : '' }];
    if (!soloYo) kpis.push({ t: 'Cobros de deudas', v: cobDeudas, tipo: 'bs', sub: cobros.length + ' pago(s)' }, { t: 'Devoluciones', v: -devuelto, tipo: 'bs', sub: nDev + ' devolución(es)' },
      { t: 'Otros ingresos de caja', v: red(ingresos, 2), tipo: 'bs' }, { t: 'Gastos / egresos de caja', v: -red(egresos, 2), tipo: 'bs' });
    kpis.push({ t: 'Descuentos dados', v: desc, tipo: 'bs' });
    if (gan) kpis.push({ t: 'Ganancia del día', v: gan.v, tipo: 'bs', clase: gan.v < 0 ? 'roja' : 'verde', sub: gan.pct + ' %' + (gan.sin > 0 ? ' · ' + bs(gan.sin) + ' sin costo' : '') });
    const avisos = [];
    if (pa.length) avisos.push({ clase: 'msg-aviso', html: '<b>' + pa.length + ' venta(s) por aprobar</b> (' + bs(pa.reduce((s, v) => s + n0(v.total), 0)) + '). <a href="#/ventas">Revisar en Ventas</a>.' });
    if (soloYo) avisos.push({ clase: 'msg-info', html: 'Sus ventas del día.' });
    const secciones = [{ titulo: 'Cobrado hoy por método de pago', cols: [{ t: 'Método', k: 'txt' }, { t: 'En ventas', k: 'bs' }].concat(soloYo ? [] : [{ t: 'Cobros de deudas', k: 'bs' }], [{ t: 'Total', k: 'bs' }]),
      filas: filasMet.map(g => [g.etq, red(g.ventas, 2)].concat(soloYo ? [] : [red(g.cobros, 2)], [red(g.ventas + g.cobros, 2)])),
      totales: ['TOTAL', cobVentas].concat(soloYo ? [] : [cobDeudas], [red(cobVentas + cobDeudas, 2)]) }];
    if (!soloYo && fpv.length) secciones.push({ titulo: 'Ventas por vendedor', cols: [{ t: 'Vendedor', k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Vendido', k: 'bs' }, { t: 'A crédito', k: 'bs' }],
      filas: fpv.map(g => [g.etq, g.n, red(g.v, 2), red(g.cred, 2)]), totales: ['TOTAL', ventas.length, total, credito] });
    if (cajasTxt.length) secciones.push({ titulo: 'Caja', cols: [{ t: 'Caja', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Estado', k: 'txt' }, { t: 'Efectivo esperado', k: 'bs' }, { t: 'Contado', k: 'bs' }, { t: 'Resultado', k: 'txt' }],
      filas: cajasTxt.map(x => [String(x.n).split('-').pop(), x.suc, x.est, red(x.esp, 2), x.cont, x.res]) });
    if (top.length) secciones.push({ titulo: 'Productos más vendidos', cols: [{ t: 'Producto', k: 'txt' }, { t: 'Unidades', k: 'num' }, { t: 'Vendido', k: 'bs' }], filas: top.map(g => [g.etq, g.u, red(g.v, 2)]) });
    secciones.push({ titulo: 'Notas del día (' + ventas.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Cliente', k: 'txt' }, { t: 'Vendedor', k: 'txt' }, { t: 'Pago', k: 'txt' }, { t: 'Total', k: 'bs' }],
      filas: ventas.map(v => [String(v.numero).split('-').pop(), v.cliente_nombre || 'Cliente general', nomUsu(v.creado_por), v.tipo_venta === 'CREDITO' ? 'Crédito' : 'Contado', n0(v.total)]),
      totales: ['TOTAL', null, null, null, total], plegada: true, clic: i => F7.verDocumento('VENTA', ventas[i].id) });

    // ----- Ticket -----
    const tk = (a, b, cls) => '<div class="fila' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><span>' + b + '</span></div>';
    const e = al.empresa || {}, suc = al.suc || {};
    const logo = e.logo_url ? Catalogo.urlImagen(e.logo_url) || App.urlImagen(e.logo_url) : '';
    const ticket = (logo ? '<img class="logo" src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '') + '<div class="c b g">' + esc(e.nombre || '') + '</div>' +
      '<div class="c">' + esc(al.suc ? suc.nombre : al.textoDonde) + '</div><div class="sep"></div><div class="c b">RESUMEN DEL DÍA</div><div class="c">' + esc(fechaCorta(d)) + '</div>' +
      (soloYo ? '<div class="c">' + esc(Sesion.actual.nombre || '') + '</div>' : '') + '<div class="sep"></div>' +
      tk('Notas', ventas.length) + tk('TOTAL VENDIDO', bs(total), 'b') + tk('Contado', bs(red(total - credito, 2))) + tk('Crédito', bs(credito)) +
      (pc ? tk('Por cobrar en caja', bs(pc)) : '') + (desc ? tk('Descuentos', bs(desc)) : '') +
      '<div class="sep"></div><div class="b">Cobrado por método</div>' + filasMet.map(g => tk(esc(g.etq), bs(red(g.ventas + g.cobros, 2)))).join('') +
      (soloYo ? '' : tk('Cobros de deudas', bs(cobDeudas)) + tk('Devoluciones', '- ' + bs(devuelto)) + tk('Ingresos de caja', bs(ingresos)) + tk('Egresos de caja', '- ' + bs(egresos))) +
      (gan ? '<div class="sep"></div>' + tk('Ganancia del día', bs(gan.v), 'b') : '') +
      (!soloYo && fpv.length ? '<div class="sep"></div><div class="b">Por vendedor</div>' + fpv.map(g => tk(esc(g.etq) + ' (' + g.n + ')', bs(g.v), 'chico')).join('') : '') +
      (cajasTxt.length ? '<div class="sep"></div><div class="b">Caja</div>' + cajasTxt.map(x => tk(esc(String(x.n).split('-').pop()) + ' ' + esc(x.est), esc(x.res), 'chico')).join('') : '') +
      '<div class="sep"></div><div class="c chico">Impreso ' + esc(U.fechaCorta(U.ahoraISO())) + ' · ' + esc(Sesion.actual.nombre || '') + '</div>';
    return { titulo: 'Resumen del día', pdfTitulo: 'RESUMEN DEL DÍA', sub: fechaCorta(d) + (soloYo ? ' · ' + (Sesion.actual.nombre || '') : ''), kpis: kpis, avisos: avisos, secciones: secciones,
      ticket: ticket, nombreArchivo: 'Resumen ' + d };
  }

  // ============================================================
  //  PANTALLA
  // ============================================================
  const parametro = () => { const m = /[?&]r=([\w-]+)/.exec(location.hash); return m ? m[1] : ''; };
  const visibles = () => REPORTES.filter(x => x.roles.indexOf(rol()) >= 0);
  function agruparDe(rep, def) {
    const ops = opcionesAgrupar(rep).map(o => o[0]);
    if (ops.indexOf(F.agrupar[rep.id]) < 0) F.agrupar[rep.id] = def;
    return F.agrupar[rep.id];
  }
  function opcionesAgrupar(rep) {
    let o = rep.agrupar ? rep.agrupar : rep.id === 'ventas' ? AGR_VENTAS : rep.id === 'ganancias' ? AGR_GANANCIAS : rep.id === 'flujo' ? AGRUPAR_TIEMPO.concat([['SUCURSAL', 'Sucursal']]) : [];
    if (F.empresaId === TODAS && o.length) o = o.concat([['EMPRESA', 'Empresa (comparar)']]);
    if (rol() === VEN) o = o.filter(x => ['VENDEDOR', 'SUCURSAL', 'EMPRESA'].indexOf(x[0]) < 0);
    return o;
  }
  /** Vendedor del filtro: el vendedor siempre se ve a sí mismo. */
  const filtroVendedor = () => rol() === VEN ? yo() : (F.vendedor || '');

  let actual = null;   // { rep, doc }
  const refrescar = () => App.refrescarContexto();

  App.pantalla('reportes', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const id = parametro();
      const rep = visibles().find(x => x.id === id);
      if (!rep) return pintarCatalogo(raiz);
      // El cajero solo mira el día en Ventas
      if (rol() === CAJ && rep.id === 'ventas') F.periodo = 'HOY';
      const al = await alcanceRep(rep);
      raiz.innerHTML = '<div class="titulo"><div><a class="f10-volver" href="#/reportes">‹ Reportes</a><h1>' + esc(rep.t) + '</h1><p id="f10Sub"></p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-f10="excel">' + ico('download') + 'Excel</button>' +
        '<button class="btn btn-borde" data-f10="pdf">' + ico('file') + 'PDF</button>' +
        (rep.id === 'resumen' ? '<button class="btn btn-principal" data-f10="ticket">' + ico('file') + 'Ticket</button>' : '') + '</div></div>' +
        '<div class="filtros f10-filtros">' + await filtrosHtml(rep, al) + '</div><div id="f10Cuerpo"><div class="f10-cargando">Calculando…</div></div>';
      enlazarFiltros(raiz, rep);
      let doc;
      try { doc = await rep.fn(rep, al); }
      catch (e) { console.error(e); $('#f10Cuerpo', raiz).innerHTML = '<div class="msg msg-error">No se pudo calcular el reporte: ' + esc(e.message || e) + '</div>'; return; }
      doc.donde = al.textoDonde; doc.empresa = al.empresa; doc.suc = al.suc;
      actual = { rep: rep, doc: doc };
      // Filtro de cliente (deudas): las opciones salen del cálculo
      if (rep._opcClientes && $('#f10Cli', raiz)) $('#f10Cli', raiz).innerHTML = [['', 'Todos']].concat(rep._opcClientes).map(o => '<option value="' + esc(o[0]) + '"' + (mismo(o[0], F.cliente) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
      $('#f10Sub', raiz).textContent = al.textoDonde + ' · ' + doc.sub;
      $('#f10Cuerpo', raiz).innerHTML = cuerpoHtml(doc);
      $('#f10Cuerpo', raiz).onclick = ev => {
        const tr = ev.target.closest('tr[data-f10s]');
        if (tr) { const s = doc.secciones[Number(tr.dataset.f10s)]; if (s && s.clic) s.clic(Number(tr.dataset.f10i)); return; }
        const b = ev.target.closest('[data-f10-mas]');
        if (b) { const i = Number(b.dataset.f10Mas); doc.secciones[i]._todas = true; doc.secciones[i].plegada = false; $('#f10Cuerpo', raiz).innerHTML = cuerpoHtml(doc); }
        const p = ev.target.closest('[data-f10-abrir]');
        if (p) { doc.secciones[Number(p.dataset.f10Abrir)].plegada = false; $('#f10Cuerpo', raiz).innerHTML = cuerpoHtml(doc); }
      };
    }
  });

  function pintarCatalogo(raiz) {
    const mios = visibles();
    const html = GRUPOS.map(g => {
      const ya = mios.filter(x => x.grupo === g);
      const prox = esGerencia() ? PROXIMOS.filter(x => x.grupo === g) : [];
      if (!ya.length && !prox.length) return '';
      return '<section class="f10-grupo"><h2>' + ico(ICO_GRUPO[g] || 'chart') + esc(g) + '</h2><div class="f10-cat">' +
        ya.map(x => '<a class="tarjeta f10-rep" href="#/reportes?r=' + x.id + '"><b>' + esc(x.t) + '</b><span>' + esc(x.d) + '</span></a>').join('') +
        prox.map(x => '<div class="tarjeta f10-rep f10-prox"><b>' + esc(x.t) + '</b><span>Próximamente</span></div>').join('') + '</div></section>';
    }).join('');
    raiz.innerHTML = '<div class="titulo"><div><h1>Reportes</h1><p>Se calculan en este equipo con los datos ya sincronizados (funcionan sin internet). ' +
      'Cada reporte se puede descargar en <b>Excel</b> o <b>PDF</b> con el logo y los colores de la empresa.</p></div></div>' + html;
  }

  async function filtrosHtml(rep, al) {
    const f = rep.filtros;
    let h = '';
    if (f.indexOf('empresa') >= 0 && rol() === AG && (al.a.empresas.length > 1)) {
      h += '<div class="campo corto"><label for="f10Emp">Empresa</label>' + lista('f10Emp', al.a.empresas.map(e => [e.id, e.nombre]).concat(al.todasEmp ? [[TODAS, 'Todas (comparar)']] : []), F.empresaId) + '</div>';
    }
    if (f.indexOf('sucursal') >= 0 && F.empresaId !== TODAS && al.sucsEmp.length > 1) {
      h += '<div class="campo corto"><label for="f10Suc">Sucursal</label>' + lista('f10Suc', [['', 'Todas']].concat(al.sucsEmp.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])), F.sucursalId) + '</div>';
    }
    if (f.indexOf('periodo') >= 0 && !(rol() === CAJ && rep.id === 'ventas')) {
      h += '<div class="campo corto"><label for="f10Per">Periodo</label>' + lista('f10Per', PERIODOS, F.periodo) + '</div>';
      if (F.periodo === 'PERSONAL') h += '<div class="campo corto"><label for="f10Des">Desde</label><input class="entrada" type="date" id="f10Des" value="' + esc(F.desde || hoy()) + '"></div>' +
        '<div class="campo corto"><label for="f10Has">Hasta</label><input class="entrada" type="date" id="f10Has" value="' + esc(F.hasta || hoy()) + '"></div>';
    }
    if (f.indexOf('dia') >= 0) h += '<div class="campo corto"><label for="f10Dia">Día</label><input class="entrada" type="date" id="f10Dia" value="' + esc(F.dia || hoy()) + '" max="' + hoy() + '"></div>';
    if (f.indexOf('agrupar') >= 0) {
      const o = opcionesAgrupar(rep);
      h += '<div class="campo corto"><label for="f10Agr">Ver por</label>' + lista('f10Agr', o, agruparDe(rep, rep.agrDef || (rep.id === 'ganancias' ? 'MES' : 'DIA'))) + '</div>';
    }
    if (f.indexOf('vendedor') >= 0 && rol() !== VEN) {
      const vs = await vendedores(al);
      if (F.vendedor && !vs.some(u => mismo(u.id, F.vendedor))) F.vendedor = '';
      h += '<div class="campo corto"><label for="f10Ven">Vendedor</label>' + lista('f10Ven', [['', 'Todos']].concat(vs.map(u => [u.id, u.nombre])), F.vendedor) + '</div>';
    }
    if (f.indexOf('cliente') >= 0) h += '<div class="campo corto"><label for="f10Cli">Cliente</label><select class="entrada" id="f10Cli"><option value="">Todos</option></select></div>';
    // 10.1.0: filtros propios de cada reporte (select) y producto (kardex)
    for (const x of (rep.extras || [])) {
      // 10.2.0: las opciones pueden salir de una función (ej. usuarios de la empresa)
      const ops = typeof x.ops === 'function' ? await x.ops(al) : x.ops;
      if (F[x.k] == null || !ops.some(o => mismo(o[0], F[x.k]))) F[x.k] = x.def;
      h += '<div class="campo corto"><label for="f10X_' + x.k + '">' + esc(x.t) + '</label>' + lista('f10X_' + x.k, ops, F[x.k]) + '</div>';
    }
    if (f.indexOf('producto') >= 0) h += await (window.F10 && F10._productoHtml ? F10._productoHtml(al) : '');
    return h;
  }
  function enlazarFiltros(raiz, rep) {
    const on = (id, fn) => { const e = $('#' + id, raiz); if (e) e.onchange = () => { fn(e.value); refrescar(); }; };
    on('f10Emp', v => { F.empresaId = v; F.sucursalId = ''; F.vendedor = ''; F.cliente = ''; });
    on('f10Suc', v => { F.sucursalId = v; });
    on('f10Per', v => { F.periodo = v; });
    on('f10Des', v => { F.desde = v; });
    on('f10Has', v => { F.hasta = v; });
    on('f10Dia', v => { F.dia = v; });
    on('f10Agr', v => { F.agrupar[rep.id] = v; });
    on('f10Ven', v => { F.vendedor = v; F.cliente = ''; });
    on('f10Cli', v => { F.cliente = v; });
    (rep.extras || []).forEach(x => on('f10X_' + x.k, v => { F[x.k] = v; }));
    const ip = $('#f10Prod', raiz);
    if (ip) ip.onchange = () => { const v = F10._productoDe(ip.value); if (v !== null) { F.producto = v; refrescar(); } else App.aviso('Elija un producto de la lista.', 'info'); };
    raiz.addEventListener('click', ev => {
      const b = ev.target.closest('[data-f10]');
      if (!b || !actual) return;
      if (b.dataset.f10 === 'excel') return excel(actual.doc);
      if (b.dataset.f10 === 'pdf') return pdf(actual.doc);
      if (b.dataset.f10 === 'ticket') return abrirTicket(actual.doc);
    });
  }

  // ---------- Formato de celdas ----------
  const pct = v => fmt(v, 1) + ' %';
  function valor(v, k, enTotal) {
    if (v && typeof v === 'object') return v.t == null ? '' : String(v.t);
    if (v === null || v === undefined || v === '') return '';
    if (k === 'bs') return !enTotal && Math.abs(n0(v)) < 0.005 ? '—' : bs(v);
    if (k === 'num') return !enTotal && !n0(v) ? '—' : fmt(v);
    if (k === 'pct') return !enTotal && !n0(v) ? '—' : pct(v);
    return String(v);
  }
  function celdaHtml(v, k, enTotal) {
    const num = k !== 'txt';
    const neg = num && typeof v === 'number' && v < -0.004;
    if (v && typeof v === 'object') return '<td' + (v.c ? ' class="txt-' + (v.c === 'roja' ? 'rojo' : v.c === 'verde' ? 'verde' : 'amarillo') + '"' : '') + '><b>' + esc(v.t) + '</b>' + (v.sub ? '<span class="sub">' + esc(v.sub) + '</span>' : '') + '</td>';
    return '<td class="' + (num ? 'num' : '') + (neg ? ' txt-rojo' : '') + '">' + (enTotal ? '<b>' + esc(valor(v, k, true)) + '</b>' : esc(valor(v, k))) + '</td>';
  }
  const MAX_FILAS = 200;
  function cuerpoHtml(doc) {
    let h = (doc.avisos || []).map(a => '<div class="msg ' + a.clase + '">' + a.html + '</div>').join('');
    h += '<div class="f10-kpis">' + doc.kpis.map(k => '<div class="tarjeta f10-kpi' + (/^\s/.test(k.t) ? ' f10-kpi-sub' : '') + (k.clase && /grande/.test(k.clase) ? ' f10-kpi-grande' : '') + '">' +
      '<span>' + esc(k.t.trim()) + '</span><b class="' + esc((k.clase || '').replace('grande', '')) + (typeof k.v === 'number' && k.v < -0.004 ? ' roja' : '') + '">' +
      esc(k.tipo === 'bs' ? bs(k.v) : k.tipo === 'num' ? fmt(k.v) : String(k.v)) + '</b>' + (k.sub ? '<small>' + esc(k.sub) + '</small>' : '') + '</div>').join('') + '</div>';
    if (doc.grafico && doc.grafico.datos.length && doc.grafico.datos.some(x => Math.abs(x.v) > 0.004)) h += '<div class="tarjeta f10-graf"><h3>' + esc(doc.grafico.titulo) + '</h3><div class="f10-graf-env">' + svgBarras(doc.grafico) + '</div></div>';
    doc.secciones.forEach((s, i) => {
      if (s.soloExcel) return;
      const filas = s._todas ? s.filas : s.filas.slice(0, MAX_FILAS);
      h += '<section class="f10-sec"><h3 class="sub-titulo">' + esc(s.titulo) + '</h3>' + (s.nota ? '<p class="nota">' + esc(s.nota) + '</p>' : '');
      if (!s.filas.length) { h += '<p class="nota f10-vacio">Sin datos en este periodo.</p></section>'; return; }
      if (s.plegada) { h += '<button class="btn btn-borde btn-chico" data-f10-abrir="' + i + '">Ver detalle (' + s.filas.length + ')</button></section>'; return; }
      h += '<div class="tabla-env"><table class="tabla compacta f10-tabla"><thead><tr>' + s.cols.map(c => '<th' + (c.k !== 'txt' ? ' class="num"' : '') + '>' + esc(c.t) + '</th>').join('') + '</tr></thead><tbody>' +
        filas.map((f, j) => '<tr' + (s.clic ? ' class="clic" data-f10s="' + i + '" data-f10i="' + j + '"' : '') + '>' + f.map((v, k) => celdaHtml(v, s.cols[k].k)).join('') + '</tr>').join('') + '</tbody>' +
        (s.totales ? '<tfoot><tr>' + s.totales.map((v, k) => celdaHtml(v, s.cols[k].k, true)).join('') + '</tr></tfoot>' : '') + '</table></div>' +
        (s.filas.length > filas.length ? '<div class="mas-centro"><button class="btn btn-borde btn-chico" data-f10-mas="' + i + '">Mostrar las ' + s.filas.length + ' filas</button> <span class="nota">El Excel las trae todas.</span></div>' : '') + '</section>';
    });
    return h;
  }

  // ---------- Gráfico de barras (SVG, una serie; tooltip con <title>) ----------
  const compacto = v => { try { return new Intl.NumberFormat('es-BO', { notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch (e) { return fmt(v, 0); } };
  function svgBarras(g) {
    const d = g.datos, n = d.length, W = 960, H = 240, izq = 54, abajo = 40, arriba = 18;
    const max = Math.max(0, ...d.map(x => x.v)), min = Math.min(0, ...d.map(x => x.v));
    const rangoV = (max - min) || 1, alto = H - abajo - arriba;
    const y = v => arriba + (max - v) / rangoV * alto;
    const paso = (W - izq - 8) / n, ancho = Math.max(2, Math.min(42, paso - 2));
    const cada = Math.ceil(n / 12);
    let s = '<svg class="f10-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(g.titulo) + '">';
    [max, (max + min) / 2, min].forEach(v => { s += '<line x1="' + izq + '" x2="' + W + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="f10-grid"/>' +
      '<text x="' + (izq - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" class="f10-eje" text-anchor="end">' + esc(compacto(v)) + '</text>'; });
    d.forEach((x, i) => {
      const cx = izq + paso * i + (paso - ancho) / 2, y0 = y(0), y1 = y(x.v), top = Math.min(y0, y1), h2 = Math.max(Math.abs(y1 - y0), x.v ? 1 : 0);
      s += '<g class="f10-barra' + (x.v < 0 ? ' neg' : '') + '"><rect x="' + (izq + paso * i).toFixed(1) + '" y="' + arriba + '" width="' + paso.toFixed(1) + '" height="' + alto + '" class="f10-hit"/>' +
        '<rect x="' + cx.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + ancho.toFixed(1) + '" height="' + h2.toFixed(1) + '" rx="' + Math.min(4, ancho / 2) + '"/>' +
        '<title>' + esc(x.e + ': ' + (g.tipo === 'bs' ? bs(x.v) : fmt(x.v))) + '</title></g>';
      if (n <= 12 && x.v) s += '<text x="' + (cx + ancho / 2).toFixed(1) + '" y="' + (x.v >= 0 ? top - 4 : top + h2 + 12).toFixed(1) + '" class="f10-val" text-anchor="middle">' + esc(compacto(x.v)) + '</text>';
      if (i % cada === 0) s += '<text x="' + (cx + ancho / 2).toFixed(1) + '" y="' + (H - abajo + 16) + '" class="f10-eje" text-anchor="middle">' + esc(String(x.e).length > 14 ? String(x.e).slice(0, 13) + '…' : x.e) + '</text>';
    });
    return s + '<line x1="' + izq + '" x2="' + W + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" class="f10-cero"/></svg>';
  }

  // ============================================================
  //  EXCEL
  // ============================================================
  const archivo = doc => (doc.nombreArchivo || (doc.titulo + ' ' + doc.sub)).replace(/[^\wáéíóúñÁÉÍÓÚÑ -]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  function excel(doc) {
    const tipoX = k => k === 'bs' ? 'bs' : k === 'num' || k === 'pct' ? 'num' : undefined;
    const sub = [doc.donde, doc.sub, 'Generado ' + U.fechaCorta(U.ahoraISO()) + ' por ' + (Sesion.actual.nombre || '')].filter(Boolean).join(' · ');
    const plano = v => v && typeof v === 'object' ? (v.v != null ? v.v : v.t) : v;
    const hojas = [{ nombre: 'Resumen', titulo: doc.titulo, subtitulo: sub, columnas: [{ t: 'Concepto', w: 38 }, { t: 'Valor', w: 16, tipo: 'bs' }, { t: 'Detalle', w: 44 }],
      filas: doc.kpis.map(k => [k.t.trim(), k.tipo === 'bs' ? k.v : '', [k.tipo === 'bs' ? '' : String(k.tipo === 'num' ? fmt(k.v) : k.v), k.sub || ''].filter(Boolean).join(' · ')]) }];
    doc.secciones.forEach(s => {
      hojas.push({ nombre: s.titulo.replace(/\s*\(\d+\)$/, '').slice(0, 31), titulo: s.titulo, subtitulo: sub,
        columnas: s.cols.map(c => ({ t: c.t, w: c.k === 'txt' ? 24 : 14, tipo: tipoX(c.k) })), filas: s.filas.map(f => f.map(plano)), totales: s.totales ? s.totales.map(plano) : undefined });
    });
    const nom = Excel.nombreArchivo(archivo(doc)) + '.xlsx';
    Excel.descargar(nom, hojas);
    App.aviso('Excel descargado: ' + nom, 'ok');
  }

  // ============================================================
  //  PDF (carta, logo y colores de la empresa)
  // ============================================================
  async function pdf(doc) {
    if (!window.PDFDoc || !PDFDoc.motor) return App.aviso('Falta js/fase7-pdf.js (Fase 8).', 'error');
    if (doc.pdfPropio) return doc.pdfPropio(doc);   // 10.2.0: documentos con su propio diseño (hoja de conteo)
    const M = PDFDoc.motor;
    return M.conCarga('Preparando el PDF del reporte…', async () => {
      const e = doc.empresa || {}, suc = doc.suc || {};
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: doc.pdfTitulo || doc.titulo.toUpperCase(), numero: '' });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: 'REPORTE', lineas: [doc.titulo, doc.sub.length > 34 ? doc.sub.slice(0, 33) + '…' : doc.sub] });
      H.parrafo(doc.titulo, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 15, H.f.b, H.c1);
      H.parrafo([doc.donde, doc.sub].filter(Boolean).join(' · '), M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9, H.f.r, H.gris);
      H.y += 6;
      M.tabla(H, [{ t: 'Concepto', w: 0 }, { t: 'Valor', w: 120, a: 'r' }], doc.kpis.map(k => [[{ t: k.t.trim(), b: !/^\s/.test(k.t) }].concat(k.sub ? [{ t: k.sub, s: 7, c: H.gris }] : []),
        [{ t: k.tipo === 'bs' ? bs(k.v) : k.tipo === 'num' ? fmt(k.v) : String(k.v), b: true, c: typeof k.v === 'number' && k.v < -0.004 ? H.rojo : undefined }]]), { cebra: true, s: 8.5 });
      if (doc.grafico && doc.grafico.datos.some(x => Math.abs(x.v) > 0.004)) barrasPdf(H, M, doc.grafico);
      doc.secciones.forEach(s => {
        if (s.soloExcel || s.noPdf || !s.filas.length) return;
        M.subtitulo(H, s.titulo);
        const nTxt = s.cols.filter(c => c.k === 'txt').length;
        // Columnas de números con ancho fijo; la primera de texto toma el resto (nunca más ancho que la hoja)
        const W = M.ANCHO - 2 * M.MARGEN, nNum = s.cols.length - nTxt;
        const numW = nNum ? Math.min(64, (W * 0.6) / nNum) : 0;
        let otro = nTxt > 1 ? Math.max(30, Math.min(110, (W - numW * nNum) / nTxt)) : 0;
        if (nTxt > 1 && (nTxt - 1) * otro + numW * nNum > W - 40) otro = (W - 40 - numW * nNum) / (nTxt - 1);
        const primera = s.cols.findIndex(c => c.k === 'txt');
        const cols = s.cols.map((c, i) => ({ t: c.t, w: c.k === 'txt' ? (i === primera ? 0 : otro) : numW, a: c.k === 'txt' ? 'l' : 'r' }));
        const filas = s.filas.map(f => f.map((v, k) => v && typeof v === 'object' ? [{ t: v.t, b: true }].concat(v.sub ? [{ t: v.sub, s: 7, c: H.gris }] : []) : valor(v, s.cols[k].k)));
        if (s.totales) filas.push(s.totales.map((v, k) => [{ t: valor(v, s.cols[k].k, true), b: true }]));
        M.tabla(H, cols, filas, { cebra: true, s: s.cols.length > 8 ? 7 : 8 });
      });
      M.pies(H);
      H.pdf.setTitle(M.limpio(doc.titulo + ' ' + doc.sub));
      M.entregar(await H.pdf.save(), M.nombreArchivo(archivo(doc)), { mensaje: doc.titulo + ' · ' + (e.nombre || '') + ' · ' + doc.sub });
      return true;
    });
  }
  function barrasPdf(H, M, g) {
    const alto = 110, W = M.ANCHO - 2 * M.MARGEN, izq = M.MARGEN + 34;
    H.espacio(alto + 40);
    M.subtitulo(H, g.titulo);
    const d = g.datos, n = d.length;
    const max = Math.max(0, ...d.map(x => x.v)), min = Math.min(0, ...d.map(x => x.v)), rg = (max - min) || 1;
    const y0 = H.y, yv = v => y0 + (max - v) / rg * alto;
    const paso = (W - 34) / n, ancho = Math.max(1.5, Math.min(30, paso - 2));
    [max, min].forEach(v => { H.linea(izq, yv(v), M.MARGEN + W, yv(v), H.borde, 0.4); H.texto(compacto(v), M.MARGEN, yv(v) - 3, 6.5, H.f.r, H.gris); });
    const cada = Math.ceil(n / 12);
    d.forEach((x, i) => {
      const cx = izq + paso * i + (paso - ancho) / 2, top = Math.min(yv(0), yv(x.v)), h = Math.abs(yv(x.v) - yv(0));
      if (h > 0) H.rect(cx, top, ancho, h, x.v < 0 ? H.rojo : H.c2);
      if (n <= 12 && x.v) H.texto(compacto(x.v), cx, x.v >= 0 ? top - 9 : top + h + 2, 6.5, H.f.r, H.negro);
      if (i % cada === 0) H.texto(String(x.e).slice(0, 12), cx, y0 + alto + 4, 6, H.f.r, H.gris);
    });
    H.linea(izq, yv(0), M.MARGEN + W, yv(0), H.gris, 0.6);
    H.y = y0 + alto + 20;
  }

  // ============================================================
  //  TICKET 80 / 58 mm (mismo formato y preferencia que la Fase 7.6)
  // ============================================================
  const PREF_TICKET = 'ferreteria_ticket_mm';
  function abrirTicket(doc) {
    if (!doc.ticket) return;
    const w = window.open('', '_blank');
    if (!w) return App.aviso('El navegador bloqueó la ventana nueva. Permita las ventanas emergentes para esta app.', 'error', 8);
    let mm = '80';
    try { mm = localStorage.getItem(PREF_TICKET) === '58' ? '58' : '80'; } catch (e) { mm = '80'; }
    w.document.open();
    w.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(doc.titulo + ' ' + doc.sub) + '</title>' +
      '<style id="pg">@page{size:' + mm + 'mm auto;margin:0}</style><style>' +
      '*{box-sizing:border-box}body{margin:0;background:#e9ebf1;font-family:"Courier New",Consolas,monospace;color:#000}' +
      '.barra{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;padding:10px;background:#0f132e;color:#fff;font-family:Arial;font-size:13px}' +
      '.barra button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;background:#fff;color:#0f132e}.barra button.si{background:#fe9f31}' +
      '.tk{margin:12px auto;background:#fff;padding:3mm;font-size:12px;line-height:1.3}body[data-mm="80"] .tk{width:80mm}body[data-mm="58"] .tk{width:58mm;font-size:10.5px}' +
      '.c{text-align:center}.b{font-weight:700}.g{font-size:1.25em}.sep{border-top:1px dashed #000;margin:4px 0}.fila{display:flex;justify-content:space-between;gap:6px}' +
      '.fila span:last-child{text-align:right;white-space:nowrap}.chico{font-size:.88em}img.logo{max-width:40mm;max-height:18mm;display:block;margin:0 auto 3px}' +
      '@media print{body{background:#fff}.barra{display:none}.tk{margin:0;width:auto!important;padding:1mm 2mm}}</style></head><body data-mm="' + mm + '">' +
      '<div class="barra"><span>Ticket</span><button data-mm="80"' + (mm === '80' ? ' class="si"' : '') + '>80 mm</button><button data-mm="58"' + (mm === '58' ? ' class="si"' : '') + '>58 mm</button>' +
      '<button onclick="window.print()" class="si">Imprimir</button></div><div class="tk">' + doc.ticket + '</div>' +
      '<script>document.querySelectorAll(".barra [data-mm]").forEach(function(b){b.onclick=function(){var m=b.getAttribute("data-mm");document.body.setAttribute("data-mm",m);' +
      'document.getElementById("pg").textContent="@page{size:"+m+"mm auto;margin:0}";document.querySelectorAll(".barra [data-mm]").forEach(function(x){x.className=x===b?"si":"";});' +
      'try{localStorage.setItem("' + PREF_TICKET + '",m);}catch(e){}};});setTimeout(function(){window.focus();window.print();},400);<\/script></body></html>');
    w.document.close();
  }

  window.F10 = { REPORTES: REPORTES, filtros: F, rango: rango, calcular: async id => { const rep = REPORTES.find(x => x.id === id); const al = await alcanceRep(rep); return rep.fn(rep, al); },
    excel: excel, pdf: pdf, abrirTicket: abrirTicket, svgBarras: svgBarras,
    // 10.1.0: para los reportes de otros archivos (js/fase10-inventario.js)
    registrar: r => { if (!REPORTES.some(x => x.id === r.id)) REPORTES.push(r); },
    _: { acumulador: acumulador, ordenar: ordenar, enRango: enRango, textoRango: textoRango, claveTiempo: claveTiempo, etiquetaTiempo: etiquetaTiempo,
      esTiempo: esTiempo, agruparDe: agruparDe, refrescar: refrescar, diasVencida: diasVencida, AGRUPAR_TIEMPO: AGRUPAR_TIEMPO, TODAS: TODAS } };
})();
