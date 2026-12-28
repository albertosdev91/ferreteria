/**
 * ============================================================
 *  FASE 10 — REPORTES (parte 2: inventario, compras, devoluciones y logística)
 * ============================================================
 *  Se agregan a la pantalla Reportes de js/fase10-reportes.js (F10.registrar). Va DESPUÉS de ese archivo.
 *
 *   stock / stock-bajo / especiales   Stock por empresa y sucursal (una columna por sucursal), con mínimo y situación
 *   valor-inventario                  Stock × precio de adquisición y × precio de venta (solo AG, ADM, CONTADOR).
 *                                     Sin precio de adquisición y stock negativo: aparte, no suman.
 *   kardex                            Movimientos de un producto con saldo (saldo inicial del periodo + entradas − salidas)
 *   sin-movimiento                    Productos con stock que no se vendieron en N días
 *   ajustes                           Ajustes por motivo, producto o sucursal + mermas + pérdidas en traspasos (al costo)
 *   cambios                           Cambios de precio, precio de adquisición, ubicación y stock mínimo (HISTORIAL_CAMBIOS)
 *   compras                           Compras por proveedor, fecha, sucursal o producto; deuda actual por proveedor
 *   devoluciones                      Devoluciones por motivo o producto; buen estado / mal estado (al costo)
 *   logistica                         Pedidos y traspasos: tiempos de atención, atendidos en parte, diferencias, pérdidas
 *                                     (en unidades, sin precios). Pedidos = TRASPASOS.tipo PEDIDO; directos = DIRECTO.
 *
 *  Almacén entra al menú Reportes y ve: stock, kardex, sin movimiento, ajustes, cambios, compras y logística.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.registrar) { console.warn('fase10-inventario.js necesita js/fase10-reportes.js (10.1.0) antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, ALM = R.ALM;
  const GER = [AG, ADM, CON], INV = [AG, ADM, CON, ALM];
  const X = F6.util;
  const txt = X.txt, n0 = X.n0, red = X.red, fmt = X.fmt, mismo = X.mismo, hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta;
  const T = F10._, F = F10.filtros;
  const bs = v => U.bs(v);
  const dia = iso => String(iso || '').slice(0, 10);
  const anulado = x => !!x && x.estado === 'ANULADO';
  const rol = () => Sesion.actual && Sesion.actual.rol;

  // Almacén entra al menú Reportes
  (function () { const it = App.itemMenu('reportes'); if (it && it.roles.indexOf(ALM) < 0) it.roles.push(ALM); })();

  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u.nombre]));
    return id => m.get(String(id)) || '';
  }
  async function nombresLista(lista, def) {
    const m = new Map(def || []);
    (await Datos.listar('LISTAS', l => l.lista === lista)).forEach(l => m.set(String(l.codigo), l.nombre));
    return c => m.get(String(c)) || String(c || '—');
  }
  /** Productos asignados (activos) de las sucursales del reporte: [{ ps, p, s (stock) }] */
  async function asignados(al) {
    const c = await Catalogo.cargar();
    const st = await Catalogo.stocks();
    return { c: c, filas: (await Datos.listar('PRODUCTOS_SUCURSAL', x => al.ids.has(String(x.sucursal_id)) && x.estado !== 'INACTIVO'))
      .map(ps => ({ ps: ps, p: c.porId.get(String(ps.producto_id)), s: st.get(ps.sucursal_id + '|' + ps.producto_id) || 0 }))
      .filter(x => x.p && x.p.estado !== 'INACTIVO') };
  }
  const porNombre = (a, b) => txt(a.p.nombre).localeCompare(txt(b.p.nombre), 'es');
  const textoHoras = h => h == null || !isFinite(h) ? '—' : h < 1 ? Math.round(h * 60) + ' min' : h < 48 ? fmt(h, 1) + ' h' : fmt(h / 24, 1) + ' días';
  const horas = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return isNaN(x) || isNaN(y) || y < x ? null : (y - x) / 3600000; };
  const promedio = l => { const v = l.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };

  // ============================================================
  //  STOCK (también "Stock bajo" y "Productos especiales")
  // ============================================================
  const MOSTRAR = [['TODOS', 'Todos los asignados'], ['BAJO', 'Stock bajo (en el mínimo o menos)'], ['CERO', 'Sin stock (0 o menos)'],
    ['NEGATIVO', 'Stock negativo'], ['ESPECIAL', 'Productos especiales']];
  async function repStock(rep, al, fijo) {
    const { c, filas } = await asignados(al);
    const modo = fijo || F.mostrar || 'TODOS';
    const bajo = x => (n0(x.ps.stock_minimo) > 0 && x.s <= n0(x.ps.stock_minimo)) || x.s <= 0;
    const vale = { TODOS: () => true, BAJO: bajo, CERO: x => x.s <= 0, NEGATIVO: x => x.s < 0, ESPECIAL: x => x.ps.producto_especial === 'SI' }[modo] || (() => true);
    const una = al.sucs.length === 1;
    const kpis = [{ t: 'Productos asignados', v: new Set(filas.map(x => x.p.id)).size, tipo: 'num' },
      { t: 'Unidades en stock', v: red(filas.reduce((s, x) => s + Math.max(x.s, 0), 0), 3), tipo: 'num' },
      { t: 'Stock bajo (en el mínimo o menos)', v: filas.filter(x => x.s > 0 && n0(x.ps.stock_minimo) > 0 && x.s <= n0(x.ps.stock_minimo)).length, tipo: 'num', clase: 'amarilla' },
      { t: 'Sin stock', v: filas.filter(x => x.s <= 0).length, tipo: 'num', clase: 'roja' },
      { t: 'Stock negativo', v: filas.filter(x => x.s < 0).length, tipo: 'num', clase: filas.some(x => x.s < 0) ? 'roja' : '', sub: 'revise con un conteo' },
      { t: 'Productos especiales', v: filas.filter(x => x.ps.producto_especial === 'SI').length, tipo: 'num' }];
    const situacion = x => x.s < 0 ? { t: 'Negativo', c: 'roja' } : x.s === 0 ? { t: 'Sin stock', c: 'roja' } : n0(x.ps.stock_minimo) > 0 && x.s <= n0(x.ps.stock_minimo) ? { t: 'Stock bajo', c: 'amarilla' } : { t: 'OK' };
    let seccion;
    if (una) {
      const v = filas.filter(vale).sort(porNombre);
      seccion = { titulo: (MOSTRAR.find(m => m[0] === modo) || [])[1] + ' (' + v.length + ')', cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Ubicación', k: 'txt' },
        { t: 'Stock', k: 'num' }, { t: 'Mínimo', k: 'num' }, { t: 'Situación', k: 'txt' }, { t: 'Especial', k: 'txt' }],
      filas: v.map(x => [x.p.codigo, { t: x.p.nombre, sub: [c.nombreMarca(x.p.marca_id), x.p.unidad].filter(Boolean).join(' · ') }, x.ps.ubicacion || '', x.s, n0(x.ps.stock_minimo),
        situacion(x), x.ps.producto_especial === 'SI' ? 'Sí' : '']), totales: ['TOTAL', v.length + ' producto(s)', null, red(v.reduce((s, x) => s + x.s, 0), 3), null, null, null] };
    } else {
      // Una fila por producto y una columna por sucursal
      const prods = new Map();
      filas.forEach(x => { const k = String(x.p.id); if (!prods.has(k)) prods.set(k, { p: x.p, por: new Map(), algun: false }); const o = prods.get(k); o.por.set(String(x.ps.sucursal_id), x); if (vale(x)) o.algun = true; });
      const v = Array.from(prods.values()).filter(o => o.algun).sort(porNombre);
      const tot = al.sucs.map(s => red(v.reduce((a, o) => a + ((o.por.get(String(s.id)) || {}).s || 0), 0), 3));
      seccion = { titulo: (MOSTRAR.find(m => m[0] === modo) || [])[1] + ' (' + v.length + ')', nota: 'Vacío = no asignado en esa sucursal. Una cifra en rojo = sin stock.',
        cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }].concat(al.sucs.map(s => ({ t: s.nombre, k: 'num' })), [{ t: 'Total', k: 'num' }]),
        filas: v.map(o => [o.p.codigo, { t: o.p.nombre, sub: c.nombreMarca(o.p.marca_id) }].concat(al.sucs.map(s => { const x = o.por.get(String(s.id)); return x ? x.s : null; }),
          [red(Array.from(o.por.values()).reduce((a, x) => a + x.s, 0), 3)])),
        totales: ['TOTAL', v.length + ' producto(s)'].concat(tot, [red(tot.reduce((a, b) => a + b, 0), 3)]) };
    }
    return { titulo: rep.t, pdfTitulo: 'STOCK', sub: 'al ' + fechaCorta(hoy()) + ' · en unidades', kpis: kpis, secciones: [seccion],
      avisos: modo === 'BAJO' ? [{ clase: 'msg-info', html: 'Para armar un pedido al proveedor con estos productos use <a href="#/listas">Listas de productos</a>.' }] : [] };
  }

  // ============================================================
  //  VALOR DEL INVENTARIO
  // ============================================================
  async function repValor(rep, al) {
    const { c, filas } = await asignados(al);
    const tipo = T.agruparDe(rep, 'SUCURSAL');
    let costo = 0, venta = 0, unid = 0;
    const sinCosto = [], negativos = [], sinPrecio = [];
    const acc = T.acumulador({ u: 0, c: 0, v: 0, n: 0, cod: '' });
    filas.forEach(x => {
      if (x.s < 0) { negativos.push(x); return; }
      if (x.s === 0) return;
      const cp = n0(x.ps.costo_promedio), pu = n0(x.ps.precio_unidad);
      if (!(cp > 0)) { sinCosto.push(x); return; }
      if (!(pu > 0)) sinPrecio.push(x);
      const k = tipo === 'SUCURSAL' ? [String(x.ps.sucursal_id), al.nomSuc(x.ps.sucursal_id)] : tipo === 'CATEGORIA' ? [String(x.p.categoria_id || ''), c.rutaCategoria(x.p.categoria_id) || 'Sin categoría']
        : tipo === 'MARCA' ? [String(x.p.marca_id || ''), c.nombreMarca(x.p.marca_id) || 'Sin marca'] : [String(x.p.id), x.p.nombre];
      const g = acc.get(k[0], k[1]);
      if (tipo === 'PRODUCTO') g.cod = x.p.codigo;
      g.u += x.s; g.c += x.s * cp; g.v += x.s * pu; g.n++;
      unid += x.s; costo += x.s * cp; venta += x.s * pu;
    });
    const g2 = Array.from(acc.m.values()).sort((a, b) => b.c - a.c);
    const prod = tipo === 'PRODUCTO';
    const nombre = { SUCURSAL: 'Sucursal', CATEGORIA: 'Categoría', MARCA: 'Marca', PRODUCTO: 'Producto' }[tipo];
    const secciones = [{ titulo: 'Valor por ' + nombre.toLowerCase(), cols: (prod ? [{ t: 'Código', k: 'txt' }] : []).concat([{ t: nombre, k: 'txt' }, { t: 'Unidades', k: 'num' },
      { t: 'Al precio de adquisición', k: 'bs' }, { t: 'Al precio de venta (unidad)', k: 'bs' }, { t: 'Ganancia posible', k: 'bs' }, { t: '% del valor', k: 'pct' }]),
    filas: g2.map(g => (prod ? [g.cod] : []).concat([g.etq, red(g.u, 3), red(g.c, 2), red(g.v, 2), red(g.v - g.c, 2), costo ? red(g.c / costo * 100, 1) : 0])),
    totales: (prod ? ['TOTAL'] : []).concat([prod ? g2.length + ' producto(s)' : 'TOTAL', red(unid, 3), red(costo, 2), red(venta, 2), red(venta - costo, 2), 100]) }];
    const lista = (titulo, nota, l) => ({ titulo: titulo + ' (' + l.length + ')', nota: nota, cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Stock', k: 'num' }],
      filas: l.sort(porNombre).map(x => [x.p.codigo, x.p.nombre, al.nomSuc(x.ps.sucursal_id), x.s]), plegada: l.length > 15 });
    if (sinCosto.length) secciones.push(lista('Sin precio de adquisición — no se valorizan', 'Corríjalos registrando una compra o cargando el precio de adquisición en Productos de la sucursal (también por importación).', sinCosto));
    if (negativos.length) secciones.push(lista('Stock negativo — no suman', 'Haga un conteo (Ajustes de inventario) para corregirlos.', negativos));
    if (sinPrecio.length) secciones.push(lista('Sin precio de venta por unidad', 'Su valor al precio de venta se cuenta como 0.', sinPrecio));
    return { titulo: 'Valor del inventario', pdfTitulo: 'VALOR DEL INVENTARIO', sub: 'al ' + fechaCorta(hoy()),
      kpis: [{ t: 'Valor al precio de adquisición', v: red(costo, 2), tipo: 'bs', clase: 'grande', sub: fmt(unid) + ' unidades' },
        { t: 'Valor al precio de venta', v: red(venta, 2), tipo: 'bs' }, { t: 'Ganancia posible', v: red(venta - costo, 2), tipo: 'bs', clase: 'verde', sub: 'si se vende todo al precio por unidad' },
        { t: 'Sin precio de adquisición', v: sinCosto.length, tipo: 'num', clase: sinCosto.length ? 'amarilla' : '', sub: fmt(sinCosto.reduce((s, x) => s + x.s, 0)) + ' unidades · no sumadas' },
        { t: 'Con stock negativo', v: negativos.length, tipo: 'num', clase: negativos.length ? 'roja' : '' }],
      avisos: [{ clase: 'msg-info', html: 'Precio de adquisición = promedio ponderado de las compras, con el transporte incluido. Los productos <b>sin precio de adquisición</b> ' +
        'y los de <b>stock negativo</b> no se suman: están en las listas de abajo.' }],
      grafico: g2.length > 1 ? { titulo: 'Valor al precio de adquisición (Bs)', tipo: 'bs', datos: g2.slice(0, 12).map(g => ({ e: g.etq, v: red(g.c, 2) })) } : null, secciones: secciones };
  }

  // ============================================================
  //  KARDEX DE UN PRODUCTO
  // ============================================================
  const TIPOS_MOV = { INVENTARIO_INICIAL: 'Inventario inicial', COMPRA: 'Compra', VENTA: 'Venta', DEVOLUCION_CLIENTE: 'Devolución de cliente', DEVOLUCION_PROVEEDOR: 'Devolución a proveedor',
    AJUSTE_ENTRADA: 'Ajuste (+)', AJUSTE_SALIDA: 'Ajuste (−)', TRASPASO_SALIDA: 'Traspaso enviado', TRASPASO_ENTRADA: 'Traspaso recibido', ANULACION: 'Anulación', SALDO_INICIAL: 'Saldo inicial' };
  let prodCache = null;
  F10._productoHtml = async al => {
    const c = await Catalogo.cargar();
    const ids = new Set((await Datos.listar('PRODUCTOS_SUCURSAL', x => al.ids.has(String(x.sucursal_id)))).map(x => String(x.producto_id)));
    prodCache = Array.from(ids).map(id => c.porId.get(id)).filter(Boolean).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const p = F.producto ? c.porId.get(String(F.producto)) : null;
    const etq = x => x.codigo + ' — ' + x.nombre;
    return '<div class="campo f10-prod"><label for="f10Prod">Producto</label><input class="entrada" id="f10Prod" list="f10ProdL" autocomplete="off" placeholder="Escriba el código o el nombre y elija" value="' +
      U.esc(p ? etq(p) : '') + '"><datalist id="f10ProdL">' + prodCache.map(x => '<option value="' + U.esc(etq(x)) + '">').join('') + '</datalist></div>';
  };
  F10._productoDe = v => {
    const t = txt(v);
    if (!t) return '';
    const cod = t.split(' — ')[0].trim().toUpperCase();
    const p = (prodCache || []).find(x => txt(x.codigo).toUpperCase() === cod) || (prodCache || []).find(x => (x.codigo + ' — ' + x.nombre) === t);
    return p ? String(p.id) : null;
  };
  async function repKardex(rep, al) {
    const r = F10.rango();
    if (!F.producto) return { titulo: 'Kardex', sub: T.textoRango(r), kpis: [], secciones: [], avisos: [{ clase: 'msg-info', html: '<b>Elija un producto</b> en el filtro <b>Producto</b> (escriba el código o parte del nombre).' }] };
    const c = await Catalogo.cargar();
    const p = c.porId.get(String(F.producto)) || {};
    const nomU = await nombresUsuarios();
    const st = await Catalogo.stocks();
    const movs = (await Datos.listar('MOVIMIENTOS', m => mismo(m.producto_id, F.producto) && al.ids.has(String(m.sucursal_id))))
      .sort((a, b) => String(a.fecha || a.creado_en).localeCompare(String(b.fecha || b.creado_en)));
    const antes = movs.filter(m => dia(m.fecha || m.creado_en) < r[0]);
    const en = movs.filter(m => T.enRango(m.fecha || m.creado_en, r));
    let saldo = red(antes.reduce((s, m) => s + n0(m.cantidad), 0), 3);
    const ini = saldo;
    let ent = 0, sal = 0;
    const varias = al.sucs.length > 1;
    const filas = en.map(m => {
      const q = n0(m.cantidad);
      saldo = red(saldo + q, 3);
      if (q > 0) ent += q; else sal += -q;
      return [fechaCorta(m.fecha || m.creado_en)].concat(varias ? [al.nomSuc(m.sucursal_id)] : [], [{ t: TIPOS_MOV[m.tipo] || m.tipo, sub: m.documento_numero || '' },
        q > 0 ? q : null, q < 0 ? -q : null, saldo, (Catalogo.veCostos() && n0(m.costo_unitario)) || null, nomU(m.creado_por), m.observacion || '']);
    });
    const actual = red(al.sucs.reduce((s, x) => s + (st.get(x.id + '|' + F.producto) || 0), 0), 3);
    const avisos = [];
    if (r[1] >= hoy() && Math.abs(actual - saldo) > 0.0005) avisos.push({ clase: 'msg-aviso', html: 'El saldo del kardex (' + fmt(saldo) + ') no coincide con el stock actual (' + fmt(actual) + '): hay movimientos que todavía no llegaron a este equipo. Sincronice.' });
    return { titulo: 'Kardex · ' + (p.codigo || '') + ' ' + (p.nombre || ''), pdfTitulo: 'KARDEX', sub: T.textoRango(r) + ' · en ' + (p.unidad || 'unidades'), avisos: avisos,
      kpis: [{ t: 'Saldo inicial', v: ini, tipo: 'num', sub: 'antes del ' + fechaCorta(r[0]) }, { t: 'Entradas', v: red(ent, 3), tipo: 'num', clase: 'verde' }, { t: 'Salidas', v: red(sal, 3), tipo: 'num', clase: 'roja' },
        { t: 'Saldo final', v: saldo, tipo: 'num', clase: 'grande' }, { t: 'Stock actual', v: actual, tipo: 'num' }],
      secciones: [{ titulo: 'Movimientos (' + filas.length + ')', cols: [{ t: 'Fecha', k: 'txt' }].concat(varias ? [{ t: 'Sucursal', k: 'txt' }] : [],
        [{ t: 'Movimiento', k: 'txt' }, { t: 'Entra', k: 'num' }, { t: 'Sale', k: 'num' }, { t: 'Saldo', k: 'num' }, { t: 'Costo c/u', k: 'bs' }, { t: 'Usuario', k: 'txt' }, { t: 'Observación', k: 'txt' }]),
      filas: [[fechaCorta(r[0])].concat(varias ? [''] : [], [{ t: 'Saldo inicial' }, null, null, ini, null, '', ''])].concat(filas),
      totales: ['TOTAL'].concat(varias ? [null] : [], [null, red(ent, 3), red(sal, 3), saldo, null, null, null]) }],
      nombreArchivo: 'Kardex ' + (p.codigo || '') + ' ' + r[0] + ' ' + r[1] };
  }

  // ============================================================
  //  PRODUCTOS SIN MOVIMIENTO
  // ============================================================
  const DIAS = [['30', '30 días'], ['60', '60 días'], ['90', '90 días'], ['180', '6 meses'], ['365', '1 año']];
  /** Fase 12.5.11: cuentan ventas, traspasos que salen, compras y pedidos (hechos o recibidos por la sucursal). */
  async function repSinMovimiento(rep, al) {
    const n = Number(F.dias) || 90;
    const limite = sumarDias(hoy(), -n);
    const { c, filas } = await asignados(al);
    const verCosto = Catalogo.veCostos();
    const ult = new Map(), ultVenta = new Map(), ultIngreso = new Map();
    const anotar = (suc, prod, f, t) => { const k = suc + '|' + prod, a = ult.get(k); if (f && (!a || f > a.f)) ult.set(k, { f: f, t: t }); };
    const TIPO = { VENTA: 'Venta', TRASPASO_SALIDA: 'Traspaso enviado', COMPRA: 'Compra' };
    (await Datos.listar('MOVIMIENTOS', m => al.ids.has(String(m.sucursal_id)))).forEach(m => {
      const k = m.sucursal_id + '|' + m.producto_id, f = dia(m.fecha || m.creado_en);
      if (TIPO[m.tipo]) anotar(m.sucursal_id, m.producto_id, f, TIPO[m.tipo]);
      if (m.tipo === 'VENTA' && f > (ultVenta.get(k) || '')) ultVenta.set(k, f);
      if (['COMPRA', 'INVENTARIO_INICIAL', 'TRASPASO_ENTRADA', 'SALDO_INICIAL'].indexOf(m.tipo) >= 0 && n0(m.cantidad) > 0 && f > (ultIngreso.get(k) || '')) ultIngreso.set(k, f);
    });
    const pedidos = new Map((await Datos.listar('PEDIDOS', p => ['ANULADO', 'RECHAZADO'].indexOf(p.estado) < 0)).map(p => [String(p.id), p]));
    (await Datos.listar('PEDIDOS_DETALLE', d => pedidos.has(String(d.pedido_id)))).forEach(d => {
      const p = pedidos.get(String(d.pedido_id)), f = dia(p.fecha || p.creado_en);
      anotar(p.sucursal_solicita_id, d.producto_id, f, 'Pedido hecho');
      anotar(p.sucursal_atiende_id, d.producto_id, f, 'Pedido recibido');
    });
    const dias = f => f ? Math.round((Date.parse(hoy() + 'T12:00:00') - Date.parse(f + 'T12:00:00')) / 86400000) : null;
    const v = filas.filter(x => x.s > 0).map(x => {
      const k = x.ps.sucursal_id + '|' + x.p.id;
      return { x: x, ult: ult.get(k) || { f: '', t: '' }, venta: ultVenta.get(k) || '', ingreso: ultIngreso.get(k) || '', valor: verCosto ? x.s * n0(x.ps.costo_promedio) : 0 };
    }).filter(o => o.ult.f < limite).sort((a, b) => (a.ult.f || '0').localeCompare(b.ult.f || '0') || b.valor - a.valor);
    const valor = red(v.reduce((s, o) => s + o.valor, 0), 2);
    const sinCosto = l => verCosto ? l : l.slice(0, -1);
    return { titulo: 'Productos sin movimiento', pdfTitulo: 'SIN MOVIMIENTO', sub: 'sin ventas, traspasos, pedidos ni compras en los últimos ' + n + ' días (desde el ' + fechaCorta(limite) + ')',
      kpis: [{ t: 'Productos', v: v.length, tipo: 'num', clase: 'grande' }, { t: 'Unidades quietas', v: red(v.reduce((s, o) => s + o.x.s, 0), 3), tipo: 'num' }]
        .concat(verCosto ? [{ t: 'Dinero parado (al precio de adquisición)', v: valor, tipo: 'bs', clase: valor > 0 ? 'amarilla' : '' }] : [], [{ t: 'Nunca tuvieron movimiento', v: v.filter(o => !o.ult.f).length, tipo: 'num' }]),
      avisos: [{ clase: 'msg-info', html: 'Productos <b>con stock</b> que en el plazo elegido no se vendieron, no salieron en traspasos, no se pidieron ni se compraron. Primero los que nunca se movieron.' }],
      secciones: [{ titulo: 'Productos (' + v.length + ')', cols: sinCosto([{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Stock', k: 'num' },
        { t: 'Último movimiento', k: 'txt' }, { t: 'Días quieto', k: 'txt' }, { t: 'Última venta', k: 'txt' }, { t: 'Último ingreso', k: 'txt' }, { t: 'Valor al costo', k: 'bs' }]),
      filas: v.map(o => sinCosto([o.x.p.codigo, { t: o.x.p.nombre, sub: [c.nombreMarca(o.x.p.marca_id), o.x.ps.ubicacion].filter(Boolean).join(' · ') }, al.nomSuc(o.x.ps.sucursal_id), o.x.s,
        o.ult.f ? { t: fechaCorta(o.ult.f), sub: o.ult.t } : 'Nunca', o.ult.f ? String(dias(o.ult.f)) : '—', o.venta ? fechaCorta(o.venta) : 'Nunca', o.ingreso ? fechaCorta(o.ingreso) : '—', red(o.valor, 2)])),
      totales: sinCosto(['TOTAL', v.length + ' producto(s)', null, red(v.reduce((s, o) => s + o.x.s, 0), 3), null, null, null, null, valor]) }] };
  }

  // ============================================================
  //  AJUSTES Y MERMAS (+ pérdidas en traspasos)
  // ============================================================
  const MERMAS = ['MERMA', 'DANO', 'PERDIDA', 'VENCIMIENTO'];
  async function repAjustes(rep, al) {
    const r = F10.rango();
    const tipo = T.agruparDe(rep, 'MOTIVO');
    const c = await Catalogo.cargar();
    const nomMot = await nombresLista('MOTIVO_AJUSTE', [['CONTEO', 'Conteo físico'], ['MERMA', 'Merma'], ['DANO', 'Daño'], ['VENCIMIENTO', 'Vencimiento'], ['PERDIDA', 'Pérdida / robo'], ['ERROR_REGISTRO', 'Error de registro'], ['OTRO', 'Otro']]);
    const nomU = await nombresUsuarios();
    const ajs = (await Datos.listar('AJUSTES', a => al.ids.has(String(a.sucursal_id)) && !anulado(a) && T.enRango(a.fecha || a.creado_en, r))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const porId = new Map(ajs.map(a => [String(a.id), a]));
    const det = await Datos.listar('AJUSTES_DETALLE', d => porId.has(String(d.ajuste_id)));
    let ent = 0, sal = 0, vEnt = 0, vSal = 0, merma = 0;
    const acc = T.acumulador({ docs: {}, ent: 0, sal: 0, ve: 0, vs: 0, cod: '' });
    det.forEach(d => {
      const a = porId.get(String(d.ajuste_id)), q = n0(d.diferencia), v = q * n0(d.costo_unitario);
      const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
      const k = tipo === 'MOTIVO' ? [a.motivo, nomMot(a.motivo)] : tipo === 'SUCURSAL' ? [String(a.sucursal_id), al.nomSuc(a.sucursal_id)]
        : tipo === 'PRODUCTO' ? [String(d.producto_id), p.nombre] : [T.claveTiempo(tipo, a.fecha), T.etiquetaTiempo(tipo, T.claveTiempo(tipo, a.fecha))];
      const g = acc.get(k[0], k[1]);
      if (tipo === 'PRODUCTO') g.cod = p.codigo;
      g.docs[a.id] = 1;
      if (q > 0) { ent += q; vEnt += v; g.ent += q; g.ve += v; } else { sal += -q; vSal += -v; g.sal += -q; g.vs += -v; if (MERMAS.indexOf(String(a.motivo)) >= 0) merma += -v; }
    });
    // Pérdidas en traspasos (diferencias resueltas como pérdida)
    const trp = new Map((await Datos.listar('TRASPASOS', t => (al.ids.has(String(t.sucursal_destino_id)) || al.ids.has(String(t.sucursal_origen_id))) && !anulado(t))).map(t => [String(t.id), t]));
    const perd = (await Datos.listar('TRASPASOS_DETALLE', d => trp.has(String(d.traspaso_id)) && d.resolucion === 'PERDIDA' && T.enRango(d.resuelto_en, r)))
      .map(d => ({ d: d, t: trp.get(String(d.traspaso_id)), u: Math.max(n0(d.cantidad_enviada) - n0(d.cantidad_recibida), 0) }));
    const vPerd = red(perd.reduce((s, o) => s + o.u * n0(o.d.costo_unitario), 0), 2);
    const prod = tipo === 'PRODUCTO';
    const nombre = { MOTIVO: 'Motivo', SUCURSAL: 'Sucursal', PRODUCTO: 'Producto', DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año' }[tipo];
    const filas = T.ordenar(acc, tipo, r, 'vs');
    const secciones = [{ titulo: 'Por ' + nombre.toLowerCase(), cols: (prod ? [{ t: 'Código', k: 'txt' }] : []).concat([{ t: nombre, k: 'txt' }, { t: 'Ajustes', k: 'num' }, { t: 'Unidades que entraron', k: 'num' },
      { t: 'Unidades que salieron', k: 'num' }, { t: 'Valor que entró', k: 'bs' }, { t: 'Valor que salió', k: 'bs' }, { t: 'Neto', k: 'bs' }]),
    filas: filas.map(g => (prod ? [g.cod] : []).concat([g.etq, Object.keys(g.docs).length, red(g.ent, 3), red(g.sal, 3), red(g.ve, 2), red(g.vs, 2), red(g.ve - g.vs, 2)])),
    totales: (prod ? ['TOTAL'] : []).concat(['TOTAL', ajs.length, red(ent, 3), red(sal, 3), red(vEnt, 2), red(vSal, 2), red(vEnt - vSal, 2)]) },
    { titulo: 'Ajustes (' + ajs.length + ')', cols: [{ t: 'Número', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Tipo', k: 'txt' }, { t: 'Motivo', k: 'txt' },
      { t: 'Registró', k: 'txt' }, { t: 'Contó / realizó', k: 'txt' }, { t: 'Valor', k: 'bs' }],
    filas: ajs.map(a => [a.numero, fechaCorta(a.fecha), al.nomSuc(a.sucursal_id), a.tipo === 'CONTEO' ? 'Conteo' : 'Cantidad', { t: nomMot(a.motivo), sub: a.observacion || '' }, nomU(a.creado_por),
      a.realizado_por || '', red(det.filter(d => mismo(d.ajuste_id, a.id)).reduce((s, d) => s + n0(d.diferencia) * n0(d.costo_unitario), 0), 2)]), plegada: true }];
    if (perd.length) secciones.push({ titulo: 'Pérdidas en traspasos (' + perd.length + ')', nota: 'Diferencias de envíos que el administrador registró como pérdida.',
      cols: [{ t: 'Envío', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Sale de → entra a', k: 'txt' }, { t: 'Unidades perdidas', k: 'num' }, { t: 'Valor al costo', k: 'bs' }],
      filas: perd.map(o => [o.t.numero, (c.porId.get(String(o.d.producto_id)) || {}).nombre || '', al.nomSuc(o.t.sucursal_origen_id) + ' → ' + al.nomSuc(o.t.sucursal_destino_id), o.u, red(o.u * n0(o.d.costo_unitario), 2)]),
      totales: ['TOTAL', null, null, red(perd.reduce((s, o) => s + o.u, 0), 3), vPerd] });
    return { titulo: 'Ajustes y mermas', pdfTitulo: 'AJUSTES Y MERMAS', sub: T.textoRango(r),
      kpis: [{ t: 'Ajustes', v: ajs.length, tipo: 'num' }, { t: 'Valor que entró', v: red(vEnt, 2), tipo: 'bs', clase: 'verde' }, { t: 'Valor que salió', v: -red(vSal, 2), tipo: 'bs', clase: 'roja' },
        { t: 'Neto de los ajustes', v: red(vEnt - vSal, 2), tipo: 'bs', clase: 'grande' }, { t: 'Mermas (merma, daño, pérdida, vencimiento)', v: -red(merma, 2), tipo: 'bs', clase: merma > 0 ? 'roja' : '' },
        { t: 'Pérdidas en traspasos', v: -vPerd, tipo: 'bs', clase: vPerd > 0 ? 'roja' : '' }],
      avisos: [{ clase: 'msg-info', html: 'Valores al precio de adquisición del momento del ajuste. La mercadería en mal estado de las devoluciones está en <a href="#/reportes?r=devoluciones">Devoluciones</a>.' }],
      grafico: tipo !== 'PRODUCTO' ? { titulo: 'Valor que salió (Bs)', tipo: 'bs', datos: filas.slice(0, 12).map(g => ({ e: g.etq, v: red(g.vs, 2) })) } : null, secciones: secciones };
  }

  // ============================================================
  //  CAMBIOS DE PRECIO Y UBICACIÓN
  // ============================================================
  const CAMPOS = { precio_unidad: 'Precio unidad', precio_mayor: 'Precio mayor', cantidad_min_mayor: 'Mayor desde', precio_caja: 'Precio caja', piezas_por_unidad: 'Piezas por unidad', precio_pieza: 'Precio por pieza', precios_extra: 'Otros precios', costo_promedio: 'Precio de adquisición',
    ubicacion: 'Ubicación', stock_minimo: 'Stock mínimo', producto_especial: 'Especial' };
  const GRUPO_CAMPO = { PRECIOS: ['precio_unidad', 'precio_mayor', 'cantidad_min_mayor', 'precio_caja', 'piezas_por_unidad', 'precio_pieza', 'precios_extra'], COSTO: ['costo_promedio'], UBICACION: ['ubicacion'], MINIMO: ['stock_minimo', 'producto_especial'] };
  async function repCambios(rep, al) {
    const r = F10.rango();
    const c = await Catalogo.cargar();
    const nomU = await nombresUsuarios();
    const g = F.campo || 'PRECIOS';
    const campos = g === 'TODOS' ? Object.keys(CAMPOS) : GRUPO_CAMPO[g] || [];
    const h = (await Datos.listar('HISTORIAL_CAMBIOS', x => al.ids.has(String(x.sucursal_id)) && campos.indexOf(String(x.campo)) >= 0 && T.enRango(x.creado_en, r)))
      .sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const val = (campo, v) => campo === 'precios_extra' ? Catalogo.textoExtras(v) : v === '' || v == null ? '—' : /precio|costo/.test(campo) && !/min/.test(campo) ? bs(v) : String(v);
    const sube = x => /precio|costo/.test(x.campo) && n0(x.valor_nuevo) > n0(x.valor_anterior);
    const acc = T.acumulador({ n: 0, prods: {} });
    h.forEach(x => { const a = acc.get(x.campo, CAMPOS[x.campo] || x.campo); a.n++; a.prods[x.producto_id] = 1; });
    const ORIGEN = { MANUAL: 'A mano', COMPRA: 'Compra', IMPORTACION: 'Importación', TRASPASO: 'Traspaso' };
    return { titulo: 'Cambios de precio y ubicación', pdfTitulo: 'CAMBIOS DE PRECIO', sub: T.textoRango(r),
      kpis: [{ t: 'Cambios', v: h.length, tipo: 'num', clase: 'grande' }, { t: 'Productos', v: new Set(h.map(x => x.producto_id)).size, tipo: 'num' },
        { t: 'Precios que subieron', v: h.filter(x => GRUPO_CAMPO.PRECIOS.indexOf(x.campo) >= 0 && sube(x)).length, tipo: 'num' },
        { t: 'Precios que bajaron', v: h.filter(x => GRUPO_CAMPO.PRECIOS.indexOf(x.campo) >= 0 && /precio/.test(x.campo) && n0(x.valor_nuevo) < n0(x.valor_anterior)).length, tipo: 'num' }],
      secciones: [{ titulo: 'Resumen por dato', cols: [{ t: 'Dato', k: 'txt' }, { t: 'Cambios', k: 'num' }, { t: 'Productos', k: 'num' }],
        filas: T.ordenar(acc, 'X', r, 'n').map(a => [a.etq, a.n, Object.keys(a.prods).length]), totales: ['TOTAL', h.length, new Set(h.map(x => x.producto_id)).size] },
      { titulo: 'Cambios (' + h.length + ')', cols: [{ t: 'Fecha', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Dato', k: 'txt' }, { t: 'Antes', k: 'txt' },
        { t: 'Ahora', k: 'txt' }, { t: 'Origen', k: 'txt' }, { t: 'Usuario', k: 'txt' }],
      filas: h.map(x => { const p = c.porId.get(String(x.producto_id)) || {}; return [U.fechaCorta(x.creado_en), al.nomSuc(x.sucursal_id), { t: p.nombre || '', sub: p.codigo || '' }, CAMPOS[x.campo] || x.campo,
        val(x.campo, x.valor_anterior), { t: val(x.campo, x.valor_nuevo), c: sube(x) ? 'amarilla' : '' }, { t: ORIGEN[x.origen] || x.origen || '', sub: x.motivo || '' }, nomU(x.creado_por)]; }) }] };
  }

  // ============================================================
  //  COMPRAS Y PROVEEDORES
  // ============================================================
  async function repCompras(rep, al) {
    const r = F10.rango();
    const tipo = T.agruparDe(rep, 'PROVEEDOR');
    const c = await Catalogo.cargar();
    const provs = new Map((await Datos.listar('PROVEEDORES')).map(p => [String(p.id), p]));
    const nomP = id => id ? ((provs.get(String(id)) || {}).razon_social || '—') : 'Sin proveedor';
    const compras = (await Datos.listar('COMPRAS', x => al.ids.has(String(x.sucursal_id)) && !anulado(x) && T.enRango(x.fecha, r))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const merc = red(compras.reduce((s, x) => s + n0(x.subtotal), 0), 2), tr = red(compras.reduce((s, x) => s + n0(x.gasto_transporte), 0), 2);
    const cred = compras.filter(x => x.tipo_pago === 'CREDITO');
    const pagado = new Map();
    (await Datos.listar('PAGOS_PROVEEDORES', p => !anulado(p))).forEach(p => pagado.set(String(p.compra_id), (pagado.get(String(p.compra_id)) || 0) + n0(p.monto)));
    const deudaProv = new Map();
    (await Datos.listar('COMPRAS', x => al.ids.has(String(x.sucursal_id)) && !anulado(x) && x.tipo_pago === 'CREDITO')).forEach(x => {
      const s = n0(x.total) - (pagado.get(String(x.id)) || 0); if (s > 0.005) deudaProv.set(String(x.proveedor_id), (deudaProv.get(String(x.proveedor_id)) || 0) + s); });
    let secc;
    if (tipo === 'PRODUCTO') {
      const ids = new Set(compras.map(x => String(x.id)));
      const acc = T.acumulador({ u: 0, sub: 0, tr: 0, cod: '' });
      (await Datos.listar('COMPRAS_DETALLE', d => ids.has(String(d.compra_id)))).forEach(d => {
        const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        const g = acc.get(String(d.producto_id), p.nombre); g.cod = p.codigo; g.u += n0(d.cantidad_unidades); g.sub += n0(d.subtotal); g.tr += n0(d.transporte_asignado);
      });
      const f = T.ordenar(acc, 'X', r, 'sub');
      secc = { titulo: 'Por producto', cols: [{ t: 'Código', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Unidades', k: 'num' }, { t: 'Mercadería', k: 'bs' }, { t: 'Transporte', k: 'bs' }, { t: 'Costo final c/u (promedio)', k: 'bs' }],
        filas: f.map(g => [g.cod, g.etq, red(g.u, 3), red(g.sub, 2), red(g.tr, 2), g.u ? red((g.sub + g.tr) / g.u, 4) : 0]),
        totales: ['TOTAL', f.length + ' producto(s)', red(f.reduce((s, g) => s + g.u, 0), 3), red(f.reduce((s, g) => s + g.sub, 0), 2), red(f.reduce((s, g) => s + g.tr, 0), 2), null] };
    } else {
      const acc = T.acumulador({ n: 0, sub: 0, tr: 0, cred: 0 });
      compras.forEach(x => {
        const k = tipo === 'PROVEEDOR' ? [String(x.proveedor_id || ''), nomP(x.proveedor_id)] : tipo === 'SUCURSAL' ? [String(x.sucursal_id), al.nomSuc(x.sucursal_id)]
          : [T.claveTiempo(tipo, x.fecha), T.etiquetaTiempo(tipo, T.claveTiempo(tipo, x.fecha))];
        const g = acc.get(k[0], k[1]); g.n++; g.sub += n0(x.subtotal); g.tr += n0(x.gasto_transporte); if (x.tipo_pago === 'CREDITO') g.cred += n0(x.total);
      });
      const f = T.ordenar(acc, tipo, r, 'sub');
      const nombre = { PROVEEDOR: 'Proveedor', SUCURSAL: 'Sucursal', DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año' }[tipo];
      secc = { titulo: 'Compras por ' + nombre.toLowerCase(), cols: [{ t: nombre, k: 'txt' }, { t: 'Compras', k: 'num' }, { t: 'Mercadería', k: 'bs' }, { t: 'Transporte', k: 'bs' },
        { t: 'Total', k: 'bs' }, { t: 'A crédito', k: 'bs' }].concat(tipo === 'PROVEEDOR' ? [{ t: 'Deuda hoy', k: 'bs' }] : []),
      filas: f.map(g => [g.etq, g.n, red(g.sub, 2), red(g.tr, 2), red(g.sub + g.tr, 2), red(g.cred, 2)].concat(tipo === 'PROVEEDOR' ? [red(deudaProv.get(String(g.k)) || 0, 2)] : [])),
      totales: ['TOTAL', compras.length, merc, tr, red(merc + tr, 2), red(cred.reduce((s, x) => s + n0(x.total), 0), 2)].concat(tipo === 'PROVEEDOR' ? [red(Array.from(deudaProv.values()).reduce((a, b) => a + b, 0), 2)] : []) };
    }
    return { titulo: 'Compras y proveedores', pdfTitulo: 'COMPRAS', sub: T.textoRango(r),
      kpis: [{ t: 'Compras', v: compras.length, tipo: 'num', sub: new Set(compras.map(x => x.proveedor_id)).size + ' proveedor(es)' }, { t: 'Mercadería', v: merc, tipo: 'bs' },
        { t: 'Transporte', v: tr, tipo: 'bs' }, { t: 'Costo total que entró', v: red(merc + tr, 2), tipo: 'bs', clase: 'grande' },
        { t: 'Al contado', v: red(compras.filter(x => x.tipo_pago !== 'CREDITO').reduce((s, x) => s + n0(x.subtotal), 0), 2), tipo: 'bs' },
        { t: 'A crédito', v: red(cred.reduce((s, x) => s + n0(x.total), 0), 2), tipo: 'bs', sub: cred.length + ' compra(s)' }],
      grafico: tipo !== 'PRODUCTO' ? { titulo: 'Mercadería comprada (Bs)', tipo: 'bs', datos: (T.esTiempo(tipo) ? secc.filas : secc.filas.slice(0, 12)).map(f => ({ e: f[0], v: f[2] })) } : null,
      secciones: [secc, { titulo: 'Compras (' + compras.length + ')', cols: [{ t: 'Número', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Proveedor', k: 'txt' }, { t: 'Factura', k: 'txt' }, { t: 'Sucursal', k: 'txt' },
        { t: 'Pago', k: 'txt' }, { t: 'Mercadería', k: 'bs' }, { t: 'Transporte', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
      filas: compras.map(x => [x.numero, fechaCorta(x.fecha), nomP(x.proveedor_id), x.nro_doc_proveedor || '', al.nomSuc(x.sucursal_id), x.tipo_pago === 'CREDITO' ? 'Crédito' : 'Contado',
        n0(x.subtotal), n0(x.gasto_transporte), x.tipo_pago === 'CREDITO' ? Math.max(red(n0(x.total) - (pagado.get(String(x.id)) || 0), 2), 0) : 0]), plegada: true }],
      avisos: [{ clase: 'msg-info', html: 'Lo que se debe a cada proveedor, por antigüedad: <a href="#/reportes?r=deudas-proveedores">Deudas con proveedores</a>.' }] };
  }

  // ============================================================
  //  DEVOLUCIONES DE CLIENTES
  // ============================================================
  async function repDevoluciones(rep, al) {
    const r = F10.rango();
    const tipo = T.agruparDe(rep, 'MOTIVO');
    const nomMot = await nombresLista('MOTIVO_DEVOLUCION', [['MAL_ESTADO', 'Producto en mal estado / defectuoso'], ['EQUIVOCADO', 'El cliente se equivocó de producto'], ['NO_SIRVE', 'No le sirvió / no lo necesita'], ['OTRO', 'Otro']]);
    const devs = (await Datos.listar('DEVOLUCIONES', d => al.ids.has(String(d.sucursal_id)) && !anulado(d) && T.enRango(d.fecha || d.creado_en, r))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const porId = new Map(devs.map(d => [String(d.id), d]));
    const det = await Datos.listar('DEVOLUCIONES_DETALLE', x => porId.has(String(x.devolucion_id)));
    let bu = 0, bv = 0, mu = 0, mv = 0;
    const acc = T.acumulador({ docs: {}, monto: 0, bu: 0, mu: 0, mv: 0, cod: '' });
    det.forEach(x => {
      const d = porId.get(String(x.devolucion_id)), u = n0(x.cantidad_unidades), vc = u * n0(x.costo_unitario);
      const k = tipo === 'MOTIVO' ? [d.motivo, nomMot(d.motivo)] : tipo === 'SUCURSAL' ? [String(d.sucursal_id), al.nomSuc(d.sucursal_id)]
        : tipo === 'PRODUCTO' ? [String(x.producto_id || 'L|' + x.descripcion), x.descripcion || '—'] : [T.claveTiempo(tipo, d.fecha), T.etiquetaTiempo(tipo, T.claveTiempo(tipo, d.fecha))];
      const g = acc.get(k[0], k[1]);
      if (tipo === 'PRODUCTO') g.cod = x.codigo || '';
      g.docs[d.id] = 1; g.monto += n0(x.subtotal);
      if (x.reingresa_stock === 'SI') { bu += u; bv += vc; g.bu += u; } else { mu += u; mv += vc; g.mu += u; g.mv += vc; }
    });
    const total = red(devs.reduce((s, d) => s + n0(d.total), 0), 2);
    const prod = tipo === 'PRODUCTO';
    const nombre = { MOTIVO: 'Motivo', SUCURSAL: 'Sucursal', PRODUCTO: 'Producto', DIA: 'Día', SEMANA: 'Semana', MES: 'Mes', ANIO: 'Año' }[tipo];
    const f = T.ordenar(acc, tipo, r, 'monto');
    return { titulo: 'Devoluciones', pdfTitulo: 'DEVOLUCIONES', sub: T.textoRango(r),
      kpis: [{ t: 'Devoluciones', v: devs.length, tipo: 'num' }, { t: 'Dinero devuelto', v: total, tipo: 'bs', clase: 'grande', sub: 'caja ' + bs(devs.reduce((s, d) => s + n0(d.monto_caja), 0)) + ' · deuda ' + bs(devs.reduce((s, d) => s + n0(d.monto_deuda), 0)) },
        { t: 'Volvió al stock (buen estado)', v: red(bu, 3), tipo: 'num', sub: bs(bv) + ' al costo' }, { t: 'Mal estado (no volvió)', v: red(mv, 2), tipo: 'bs', clase: mv > 0 ? 'roja' : '', sub: fmt(mu) + ' unidades al costo' },
        { t: 'Fuera de plazo', v: devs.filter(d => d.fuera_plazo === 'SI').length, tipo: 'num' }, { t: 'Sin nota de venta', v: devs.filter(d => d.sin_nota === 'SI').length, tipo: 'num' }],
      grafico: tipo !== 'PRODUCTO' ? { titulo: 'Dinero devuelto (Bs)', tipo: 'bs', datos: f.slice(0, 12).map(g => ({ e: g.etq, v: red(g.monto, 2) })) } : null,
      secciones: [{ titulo: 'Por ' + nombre.toLowerCase(), cols: (prod ? [{ t: 'Código', k: 'txt' }] : []).concat([{ t: nombre, k: 'txt' }, { t: 'Devoluciones', k: 'num' }, { t: 'Devuelto', k: 'bs' },
        { t: 'Unidades buen estado', k: 'num' }, { t: 'Unidades mal estado', k: 'num' }, { t: 'Mal estado al costo', k: 'bs' }]),
      filas: f.map(g => (prod ? [g.cod] : []).concat([g.etq, Object.keys(g.docs).length, red(g.monto, 2), red(g.bu, 3), red(g.mu, 3), red(g.mv, 2)])),
      totales: (prod ? ['TOTAL'] : []).concat(['TOTAL', devs.length, red(det.reduce((s, x) => s + n0(x.subtotal), 0), 2), red(bu, 3), red(mu, 3), red(mv, 2)]) },
      { titulo: 'Devoluciones (' + devs.length + ')', cols: [{ t: 'Número', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Nota de venta', k: 'txt' }, { t: 'Cliente', k: 'txt' }, { t: 'Motivo', k: 'txt' }, { t: 'Total', k: 'bs' }],
        filas: devs.map(d => [d.numero, fechaCorta(d.fecha), d.venta_numero || 'Sin nota', d.cliente_nombre || '', { t: nomMot(d.motivo), sub: d.fuera_plazo === 'SI' ? 'Fuera de plazo' : '' }, n0(d.total)]),
        plegada: true, clic: window.F9 ? i => F9.verDevolucion(devs[i].id) : null }] };
  }

  // ============================================================
  //  PEDIDOS Y TRASPASOS (sin precios)
  // ============================================================
  async function repLogistica(rep, al) {
    const r = F10.rango();
    const c = await Catalogo.cargar();
    const nomU = await nombresUsuarios();
    const enAl = (a, b) => al.ids.has(String(a)) || al.ids.has(String(b));
    const peds = (await Datos.listar('PEDIDOS', p => enAl(p.sucursal_solicita_id, p.sucursal_atiende_id) && T.enRango(p.fecha || p.creado_en, r)))
      .sort((a, b) => String(b.fecha || b.creado_en).localeCompare(String(a.fecha || a.creado_en)));
    const pIds = new Set(peds.map(p => String(p.id)));
    const pDet = await Datos.listar('PEDIDOS_DETALLE', d => pIds.has(String(d.pedido_id)));
    const trs = await Datos.listar('TRASPASOS', t => enAl(t.sucursal_origen_id, t.sucursal_destino_id) && !anulado(t) && T.enRango(t.fecha_envio || t.creado_en, r));
    const trPorId = new Map((await Datos.listar('TRASPASOS', t => enAl(t.sucursal_origen_id, t.sucursal_destino_id))).map(t => [String(t.id), t]));
    const tIds = new Set(trs.map(t => String(t.id)));
    const tDet = await Datos.listar('TRASPASOS_DETALLE', d => tIds.has(String(d.traspaso_id)));
    const det = new Map();
    pDet.forEach(d => { const k = String(d.pedido_id); if (!det.has(k)) det.set(k, []); det.get(k).push(d); });
    // Tiempos (horas): pedido → aceptado, pedido → enviado, enviado → recibido
    const filasP = peds.map(p => {
      const t = p.traspaso_id ? trPorId.get(String(p.traspaso_id)) : null;
      const l = det.get(String(p.id)) || [];
      const pedido = l.reduce((s, d) => s + n0(d.cantidad_solicitada), 0), atendido = l.reduce((s, d) => s + n0(d.cantidad_atendida), 0);
      const enParte = ['ENVIADO', 'RECIBIDO'].indexOf(p.estado) >= 0 && atendido + 0.0005 < pedido;
      return { p: p, t: t, n: l.length, pedido: pedido, atendido: atendido, enParte: enParte,
        hAcep: horas(p.creado_en, p.aceptado_en), hEnv: t ? horas(p.creado_en, t.fecha_envio) : null, hRec: t && t.estado === 'RECIBIDO' ? horas(t.fecha_envio, t.fecha_recepcion) : null };
    });
    const ESTADOS = { PENDIENTE: 'Por atender', ACEPTADO: 'Alistando', ENVIADO: 'En camino', RECIBIDO: 'Recibido', RECHAZADO: 'Rechazado', ANULADO: 'Anulado' };
    const cuenta = e => peds.filter(p => p.estado === e).length;
    // Rutas (origen → destino) con unidades enviadas y recibidas
    const rutas = T.acumulador({ env: 0, pedidos: 0, directos: 0, lin: 0, ue: 0, ur: 0, falta: 0 });
    const porTrp = new Map();
    tDet.forEach(d => { const k = String(d.traspaso_id); if (!porTrp.has(k)) porTrp.set(k, []); porTrp.get(k).push(d); });
    trs.forEach(t => {
      const g = rutas.get(t.sucursal_origen_id + '>' + t.sucursal_destino_id, al.nomSuc(t.sucursal_origen_id) + ' → ' + al.nomSuc(t.sucursal_destino_id));
      g.env++; if (t.tipo === 'DIRECTO') g.directos++; else g.pedidos++;
      (porTrp.get(String(t.id)) || []).forEach(d => { g.lin++; g.ue += n0(d.cantidad_enviada);
        if (t.estado === 'RECIBIDO') { const rec = d.cantidad_recibida === '' || d.cantidad_recibida == null ? n0(d.cantidad_enviada) : n0(d.cantidad_recibida); g.ur += rec; g.falta += Math.max(n0(d.cantidad_enviada) - rec, 0); } });
    });
    const fr = T.ordenar(rutas, 'X', r, 'env');
    const difs = tDet.filter(d => { const t = trPorId.get(String(d.traspaso_id)); return t && t.estado === 'RECIBIDO' && d.cantidad_recibida !== '' && d.cantidad_recibida != null && Math.abs(n0(d.cantidad_recibida) - n0(d.cantidad_enviada)) > 0.0005; });
    const perdidas = difs.filter(d => d.resolucion === 'PERDIDA').reduce((s, d) => s + Math.max(n0(d.cantidad_enviada) - n0(d.cantidad_recibida), 0), 0);
    const porResolver = trs.filter(t => t.diferencias === 'SI' && t.diferencias_resueltas !== 'SI').length;
    return { titulo: 'Pedidos y traspasos', pdfTitulo: 'PEDIDOS Y TRASPASOS', sub: T.textoRango(r) + ' · en unidades, sin precios',
      kpis: [{ t: 'Pedidos', v: peds.length, tipo: 'num', sub: cuenta('RECIBIDO') + ' recibidos · ' + (cuenta('PENDIENTE') + cuenta('ACEPTADO') + cuenta('ENVIADO')) + ' en curso' },
        { t: 'Rechazados / anulados', v: cuenta('RECHAZADO') + cuenta('ANULADO'), tipo: 'num' }, { t: 'Atendidos en parte', v: filasP.filter(o => o.enParte).length, tipo: 'num', clase: filasP.some(o => o.enParte) ? 'amarilla' : '' },
        { t: 'Tiempo promedio para aceptar', v: textoHoras(promedio(filasP.map(o => o.hAcep))), tipo: 'txt' }, { t: 'Tiempo promedio hasta enviar', v: textoHoras(promedio(filasP.map(o => o.hEnv))), tipo: 'txt' },
        { t: 'Tiempo promedio en camino', v: textoHoras(promedio(filasP.map(o => o.hRec))), tipo: 'txt' },
        { t: 'Envíos (pedidos + directos)', v: trs.length, tipo: 'num', sub: trs.filter(t => t.tipo === 'DIRECTO').length + ' traspaso(s) directo(s)' },
        { t: 'Envíos con diferencias', v: trs.filter(t => t.diferencias === 'SI').length, tipo: 'num', sub: porResolver + ' por resolver', clase: porResolver ? 'roja' : '' },
        { t: 'Unidades perdidas', v: red(perdidas, 3), tipo: 'num', clase: perdidas > 0 ? 'roja' : '' }],
      secciones: [{ titulo: 'Por ruta (sale de → entra a)', cols: [{ t: 'Ruta', k: 'txt' }, { t: 'Envíos', k: 'num' }, { t: 'De pedidos', k: 'num' }, { t: 'Directos', k: 'num' }, { t: 'Productos', k: 'num' },
        { t: 'Unidades enviadas', k: 'num' }, { t: 'Unidades recibidas', k: 'num' }, { t: 'Faltaron', k: 'num' }],
      filas: fr.map(g => [g.etq, g.env, g.pedidos, g.directos, g.lin, red(g.ue, 3), red(g.ur, 3), red(g.falta, 3)]),
      totales: ['TOTAL', trs.length, fr.reduce((s, g) => s + g.pedidos, 0), fr.reduce((s, g) => s + g.directos, 0), tDet.length, red(fr.reduce((s, g) => s + g.ue, 0), 3), red(fr.reduce((s, g) => s + g.ur, 0), 3), red(fr.reduce((s, g) => s + g.falta, 0), 3)] },
      { titulo: 'Pedidos (' + peds.length + ')', cols: [{ t: 'Número', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Pide', k: 'txt' }, { t: 'Atiende', k: 'txt' }, { t: 'Estado', k: 'txt' },
        { t: 'Productos', k: 'num' }, { t: 'Pedido (u)', k: 'num' }, { t: 'Enviado (u)', k: 'num' }, { t: 'Aceptado en', k: 'txt' }, { t: 'Enviado en', k: 'txt' }, { t: 'En camino', k: 'txt' }],
      filas: filasP.map(o => [{ t: o.p.numero, sub: o.p.urgente === 'SI' ? 'Urgente' : '' }, fechaCorta(o.p.fecha || o.p.creado_en), al.nomSuc(o.p.sucursal_solicita_id), al.nomSuc(o.p.sucursal_atiende_id),
        { t: ESTADOS[o.p.estado] || o.p.estado, sub: o.enParte ? 'Atendido en parte' : o.p.estado === 'RECHAZADO' ? (o.p.motivo_rechazo || '') : '', c: o.enParte ? 'amarilla' : o.p.estado === 'RECHAZADO' ? 'roja' : '' },
        o.n, red(o.pedido, 3), red(o.atendido, 3), textoHoras(o.hAcep), textoHoras(o.hEnv), textoHoras(o.hRec)]),
      clic: window.F8 ? i => F8.verPedido(filasP[i].p.id) : null, plegada: peds.length > 20 },
      { titulo: 'Diferencias al recibir (' + difs.length + ')', cols: [{ t: 'Envío', k: 'txt' }, { t: 'Producto', k: 'txt' }, { t: 'Ruta', k: 'txt' }, { t: 'Enviado', k: 'num' }, { t: 'Llegó', k: 'num' },
        { t: 'Diferencia', k: 'num' }, { t: 'Resolución', k: 'txt' }],
      filas: difs.map(d => { const t = trPorId.get(String(d.traspaso_id)); const p = c.porId.get(String(d.producto_id)) || {};
        return [t.numero, { t: p.nombre || '', sub: p.codigo || '' }, al.nomSuc(t.sucursal_origen_id) + ' → ' + al.nomSuc(t.sucursal_destino_id), n0(d.cantidad_enviada), n0(d.cantidad_recibida),
          red(n0(d.cantidad_recibida) - n0(d.cantidad_enviada), 3), d.resolucion === 'PERDIDA' ? { t: 'Pérdida', c: 'roja', sub: nomU(d.resuelto_por) } : d.resolucion === 'DEVUELTO' ? { t: 'Devuelto al origen', sub: nomU(d.resuelto_por) } : { t: 'Por resolver', c: 'amarilla' }]; }) }] };
  }

  // ============================================================
  //  REGISTRO
  // ============================================================
  const AGR_TIEMPO = T.AGRUPAR_TIEMPO;
  [
    { id: 'stock', grupo: 'Inventario', t: 'Stock por sucursal', d: 'Stock de cada producto, con una columna por sucursal, ubicación y mínimo.', roles: INV, fn: repStock,
      filtros: ['empresa', 'sucursal'], extras: [{ k: 'mostrar', t: 'Mostrar', ops: MOSTRAR, def: 'TODOS' }] },
    { id: 'valor-inventario', grupo: 'Inventario', t: 'Valor del inventario', d: 'Stock × precio de adquisición y × precio de venta. Los productos sin precio de adquisición van aparte.',
      roles: GER, fn: repValor, filtros: ['empresa', 'sucursal', 'agrupar'], agrupar: [['SUCURSAL', 'Sucursal'], ['CATEGORIA', 'Categoría'], ['MARCA', 'Marca'], ['PRODUCTO', 'Producto']], agrDef: 'SUCURSAL' },
    { id: 'kardex', grupo: 'Inventario', t: 'Kardex de un producto', d: 'Todos los movimientos de un producto con su saldo: compras, ventas, ajustes, traspasos, devoluciones.',
      roles: INV, fn: repKardex, filtros: ['empresa', 'sucursal', 'producto', 'periodo'] },
    { id: 'sin-movimiento', grupo: 'Inventario', t: 'Productos sin movimiento', d: 'Productos con stock sin ventas, traspasos, pedidos ni compras en los últimos 30, 60, 90 días…',
      roles: INV, fn: repSinMovimiento, filtros: ['empresa', 'sucursal'], extras: [{ k: 'dias', t: 'Sin movimiento en', ops: DIAS, def: '90' }] },
    { id: 'ajustes', grupo: 'Inventario', t: 'Ajustes y mermas', d: 'Ajustes por motivo, producto o sucursal, mermas y pérdidas en traspasos (al costo).',
      roles: INV, fn: repAjustes, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar'], agrupar: [['MOTIVO', 'Motivo'], ['PRODUCTO', 'Producto'], ['SUCURSAL', 'Sucursal']].concat(AGR_TIEMPO), agrDef: 'MOTIVO' },
    { id: 'devoluciones', grupo: 'Inventario', t: 'Devoluciones', d: 'Por motivo o producto; lo que volvió al stock y lo que quedó en mal estado (al costo).',
      roles: GER, fn: repDevoluciones, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar'], agrupar: [['MOTIVO', 'Motivo'], ['PRODUCTO', 'Producto'], ['SUCURSAL', 'Sucursal']].concat(AGR_TIEMPO), agrDef: 'MOTIVO' },
    { id: 'cambios', grupo: 'Inventario', t: 'Cambios de precio y ubicación', d: 'Quién cambió precios, precio de adquisición, ubicación o stock mínimo, y cuándo.',
      roles: INV, fn: repCambios, filtros: ['empresa', 'sucursal', 'periodo'], extras: [{ k: 'campo', t: 'Qué cambios', ops: [['PRECIOS', 'Precios de venta'], ['COSTO', 'Precio de adquisición'],
        ['UBICACION', 'Ubicación'], ['MINIMO', 'Stock mínimo y especial'], ['TODOS', 'Todos']], def: 'PRECIOS' }] },
    { id: 'compras', grupo: 'Compras', t: 'Compras y proveedores', d: 'Compras por proveedor, fecha, sucursal o producto, con transporte y la deuda actual de cada proveedor.',
      roles: INV, fn: repCompras, filtros: ['empresa', 'sucursal', 'periodo', 'agrupar'], agrupar: [['PROVEEDOR', 'Proveedor'], ['SUCURSAL', 'Sucursal'], ['PRODUCTO', 'Producto']].concat(AGR_TIEMPO), agrDef: 'PROVEEDOR' },
    { id: 'logistica', grupo: 'Logística', t: 'Pedidos y traspasos', d: 'Tiempos de atención, pedidos atendidos en parte, diferencias al recibir y pérdidas (en unidades).',
      roles: INV, fn: repLogistica, filtros: ['empresa', 'sucursal', 'periodo'] }
  ].forEach(F10.registrar);
  // "Stock bajo" y "Productos especiales": el mismo reporte con el filtro ya puesto
  F10.registrar({ id: 'stock-bajo', grupo: 'Inventario', t: 'Stock bajo', d: 'Productos en el stock mínimo o menos, y sin stock.', roles: INV, fn: (rep, al) => repStock(rep, al, 'BAJO'),
    filtros: ['empresa', 'sucursal'] });
  F10.registrar({ id: 'especiales', grupo: 'Inventario', t: 'Productos especiales', d: 'Productos marcados como especiales, con su stock.', roles: INV, fn: (rep, al) => repStock(rep, al, 'ESPECIAL'),
    filtros: ['empresa', 'sucursal'] });
})();
