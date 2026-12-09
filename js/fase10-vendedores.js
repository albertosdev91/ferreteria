/**
 * ============================================================
 *  FASE 10.5.2 — REPORTE "RESUMEN POR VENDEDOR" (ventas, clientes, cobros y deudas)
 * ============================================================
 *  Va DESPUÉS de js/fase10-resumen.js y ANTES de js/fase105-archivo.js.
 *  Reportes → Ventas → "Resumen por vendedor" (#/reportes?r=vendedores). Se calcula en el equipo (sin internet).
 *   - Gerencia (AG, ADM, CONTADOR): una fila por vendedor; al tocarla, sus clientes y sus notas con saldo.
 *     El VENDEDOR ve solo lo suyo (directamente su detalle).
 *   - Vendedor de una nota = quien la hizo (VENTAS.creado_por). Un pago de deuda cuenta para el vendedor de la nota pagada.
 *   - Vendido: sin anuladas ni "por cobrar" (igual que Reportes → Ventas). Cobrado de deudas: abonos del periodo (sin descuentos por devolución).
 *   - Deudas: al día de HOY (las deudas abiertas nunca se archivan). Vencido = fecha de vencimiento antes de hoy.
 *   - Meses archivados (gerencia): lo vendido sale de RESUMEN_VENDEDOR; los cobros y los clientes de esos meses no están en el equipo (aviso).
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.registrar || !F10._) { console.warn('fase10-vendedores.js necesita js/fase10-reportes.js antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, VEN = R.VEN;
  const X = F6.util;
  const n0 = X.n0, red = X.red, mismo = X.mismo, hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta;
  const T_ = F10._, F = F10.filtros;
  const esc = U.esc, bs = v => U.bs(v);
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && String(Sesion.actual.usuario_id);
  const dia = v => String(v || '').slice(0, 10);
  const anulado = x => !!x && x.estado === 'ANULADO';
  const GER = [AG, ADM, CON];
  async function cfg(k, d) { try { return await Datos.config(k, d); } catch (e) { return d; } }
  const claveCliente = v => v.cliente_id ? String(v.cliente_id) : 'G|' + String(v.cliente_nombre || '').trim().toLowerCase();

  async function repVendedores(rep, al) {
    const r = F10.rango();
    const vend = rol() === VEN ? yo() : (F.vendedor || '');
    const h = hoy();
    const nomUsu = await F7.util.nombresUsuarios();
    const ab = await F7.abonosPorVenta();
    const clientes = new Map((await Datos.listar('CLIENTES')).map(c => [String(c.id), c]));
    const nomCli = v => v.cliente_nombre || (clientes.get(String(v.cliente_id)) || {}).razon_social || 'Cliente general';
    const avisos = [];

    // ----- Meses archivados: lo vendido antes del corte sale del resumen (solo gerencia) -----
    const corte = await cfg('archivo_corte', '');
    const conResumen = !!corte && r[0] < corte && GER.indexOf(rol()) >= 0 && (await Datos.listar('RESUMEN_VENDEDOR', () => true)).length > 0;
    const desdeVivo = conResumen && r[0] < corte ? corte : r[0];
    if (corte && r[0] < corte) {
      avisos.push({ clase: 'msg-info', html: conResumen
        ? '<b>Incluye meses archivados.</b> Lo vendido antes del ' + esc(fechaCorta(corte)) + ' sale del resumen guardado al archivar; los <b>cobros</b> y los <b>clientes</b> de esos meses no están en el equipo. Las deudas de hoy están completas.'
        : 'Lo cerrado <b>antes del ' + esc(fechaCorta(corte)) + '</b> está archivado y no sale aquí. Las deudas de hoy están completas.' });
    }

    // ----- Todas las notas de las sucursales (para deudas y para saber de quién es cada abono) -----
    const todas = await Datos.listar('VENTAS', v => al.ids.has(String(v.sucursal_id)) && !anulado(v) && v.estado !== 'POR_COBRAR');
    const porId = new Map(todas.map(v => [String(v.id), v]));
    const deVend = v => !vend || mismo(v.creado_por, vend);

    // Acumulador por vendedor
    const G = new Map();
    const g = k => { k = String(k || ''); if (!G.has(k)) G.set(k, { k: k, notas: 0, vendido: 0, alVender: 0, credito: 0, cobros: 0, debe: 0, vencido: 0, cli: new Set(), cliDeben: new Set() }); return G.get(k); };
    // Por cliente (solo con un vendedor elegido)
    const C = new Map();
    const c = (v) => { const k = claveCliente(v); if (!C.has(k)) C.set(k, { k: k, nombre: nomCli(v), id: v.cliente_id || '', compro: 0, notas: 0, pago: 0, debe: 0, vencido: 0, desde: '', ultCompra: '', ultPago: '' }); return C.get(k); };

    // 1) Lo vendido en el periodo
    todas.forEach(v => {
      const d = dia(v.fecha);
      if (d < desdeVivo || d > r[1] || !deVend(v)) return;
      const x = g(v.creado_por);
      const tot = n0(v.total), cred = v.tipo_venta === 'CREDITO' ? Math.max(tot - n0(v.pagado_inicial), 0) : 0;
      x.notas++; x.vendido += tot; x.credito += cred; x.alVender += tot - cred;
      if (v.cliente_id || v.cliente_nombre) x.cli.add(claveCliente(v));
      if (vend) { const y = c(v); y.compro += tot; y.notas++; }
    });
    if (conResumen) {
      const fin = r[1] < corte ? r[1] : sumarDias(corte, -1);
      (await Datos.listar('RESUMEN_VENDEDOR', x => al.ids.has(String(x.sucursal_id)) && dia(x.fecha) >= r[0] && dia(x.fecha) <= fin && (!vend || mismo(x.vendedor_id, vend))))
        .forEach(x => { const y = g(x.vendedor_id); y.notas += n0(x.notas); y.vendido += n0(x.vendido); y.credito += n0(x.credito); y.alVender += n0(x.contado); });
    }

    // 2) Cobrado de deudas en el periodo (para el vendedor de la nota pagada)
    const pagos = new Map((await Datos.listar('PAGOS_CLIENTES', p => al.ids.has(String(p.sucursal_id)) && !anulado(p) && p.metodo_pago !== 'DEVOLUCION')).map(p => [String(p.id), p]));
    (await Datos.listar('PAGOS_CLIENTES_DETALLE', d => pagos.has(String(d.pago_id)))).forEach(d => {
      const p = pagos.get(String(d.pago_id)), v = porId.get(String(d.venta_id));
      if (!v || !deVend(v)) return;
      const fp = dia(p.fecha);
      if (vend) {   // último pago del cliente (cualquier fecha) y lo pagado en el periodo
        const y = C.get(claveCliente(v)) || c(v);
        if (fp > y.ultPago) y.ultPago = fp;
        if (fp >= r[0] && fp <= r[1]) y.pago += n0(d.monto_aplicado);
      }
      if (fp >= r[0] && fp <= r[1]) g(v.creado_por).cobros += n0(d.monto_aplicado);
    });

    // 3) Deudas al día de hoy
    const notasDeuda = [];
    todas.forEach(v => {
      if (v.tipo_venta !== 'CREDITO' || !deVend(v)) return;
      const saldo = F7.saldoVenta(v, ab);
      if (saldo <= 0.005) return;
      const venc = dia(v.fecha_vencimiento), vencida = !!venc && venc < h;
      const x = g(v.creado_por);
      x.debe += saldo; if (vencida) x.vencido += saldo;
      x.cliDeben.add(claveCliente(v));
      if (vend) {
        const y = C.get(claveCliente(v)) || c(v);
        y.debe += saldo;
        if (vencida) { y.vencido += saldo; if (!y.desde || venc < y.desde) y.desde = venc; }
        notasDeuda.push({ v: v, saldo: saldo, venc: venc, dias: vencida ? T_.diasVencida(v.fecha_vencimiento) : 0 });
      }
    });

    // Última compra de cada cliente (con ese vendedor, en todo lo que hay en el equipo)
    if (vend) todas.forEach(v => { if (!deVend(v)) return; const y = C.get(claveCliente(v)); if (y && dia(v.fecha) > y.ultCompra) y.ultCompra = dia(v.fecha); });
    const filas = Array.from(G.values()).filter(x => x.notas || x.cobros || x.debe);
    const tot = filas.reduce((s, x) => { ['notas', 'vendido', 'alVender', 'credito', 'cobros', 'debe', 'vencido'].forEach(k => { s[k] += x[k]; }); return s; },
      { notas: 0, vendido: 0, alVender: 0, credito: 0, cobros: 0, debe: 0, vencido: 0 });
    const cliTotal = new Set(), cliDeben = new Set();
    filas.forEach(x => { x.cli.forEach(k => cliTotal.add(k)); x.cliDeben.forEach(k => cliDeben.add(k)); });
    const secciones = [];
    let grafico;

    if (!vend) {
      // ===== Todos los vendedores =====
      filas.sort((a, b) => b.vendido - a.vendido || b.debe - a.debe);
      secciones.push({ titulo: 'Por vendedor', nota: 'Toque un vendedor para ver sus clientes y sus notas con saldo.',
        cols: [{ t: 'Vendedor', k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Vendido', k: 'bs' }, { t: 'Cobrado al vender', k: 'bs' }, { t: 'A crédito', k: 'bs' },
          { t: 'Clientes', k: 'num' }, { t: 'Cobrado de deudas', k: 'bs' }, { t: 'Le deben hoy', k: 'bs' }, { t: 'Vencido', k: 'bs' }, { t: 'Clientes que deben', k: 'num' }],
        filas: filas.map(x => [nomUsu(x.k) || '—', x.notas, red(x.vendido, 2), red(x.alVender, 2), red(x.credito, 2), x.cli.size, red(x.cobros, 2), red(x.debe, 2),
          x.vencido > 0.004 ? { t: bs(x.vencido), c: 'roja', v: red(x.vencido, 2) } : 0, x.cliDeben.size]),
        totales: ['TOTAL', tot.notas, red(tot.vendido, 2), red(tot.alVender, 2), red(tot.credito, 2), cliTotal.size, red(tot.cobros, 2), red(tot.debe, 2), red(tot.vencido, 2), cliDeben.size],
        clic: i => { F.vendedor = filas[i].k; F.cliente = ''; T_.refrescar(); } });
      grafico = { titulo: 'Vendido por vendedor (Bs)', tipo: 'bs', datos: filas.slice(0, 12).map(x => ({ e: nomUsu(x.k) || '—', v: red(x.vendido, 2) })) };
      return { titulo: 'Resumen por vendedor', pdfTitulo: 'RESUMEN POR VENDEDOR', sub: T_.textoRango(r), avisos: avisos, grafico: grafico, secciones: secciones,
        kpis: [{ t: 'Total vendido', v: red(tot.vendido, 2), tipo: 'bs', clase: 'grande', sub: tot.notas + ' nota(s) · ' + filas.filter(x => x.notas).length + ' vendedor(es)' },
          { t: 'Cobrado de deudas', v: red(tot.cobros, 2), tipo: 'bs', sub: 'en el periodo' },
          { t: 'Le deben hoy', v: red(tot.debe, 2), tipo: 'bs', sub: cliDeben.size + ' cliente(s)', clase: tot.debe > 0 ? 'amarilla' : '' },
          { t: 'Vencido hoy', v: red(tot.vencido, 2), tipo: 'bs', clase: tot.vencido > 0 ? 'roja' : '' }] };
    }

    // ===== Un vendedor: sus clientes y sus notas con saldo =====
    const x = G.get(String(vend)) || g(vend);
    let cls = Array.from(C.values()).filter(y => y.compro || y.pago || y.debe);
    rep._opcClientes = cls.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(y => [y.k, y.nombre]);
    if (F.cliente && !cls.some(y => y.k === F.cliente)) F.cliente = '';
    if (F.cliente) cls = cls.filter(y => y.k === F.cliente);
    cls.sort((a, b) => b.vencido - a.vencido || b.debe - a.debe || b.compro - a.compro);
    const cli = Array.from(cls);
    secciones.push({ titulo: 'Clientes de ' + (nomUsu(vend) || 'este vendedor'), nota: F.cliente ? '' : 'Toque un cliente para ver solo sus notas con saldo.',
      cols: [{ t: 'Cliente', k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Compró', k: 'bs' }, { t: 'Pagó (deudas)', k: 'bs' }, { t: 'Debe hoy', k: 'bs' }, { t: 'Vencido', k: 'bs' },
        { t: 'Vencido desde', k: 'txt' }, { t: 'Última compra', k: 'txt' }, { t: 'Último pago', k: 'txt' }],
      filas: cli.map(y => { const cl = clientes.get(String(y.id)) || {}; return [{ t: y.nombre, sub: cl.telefono || '' }, y.notas, red(y.compro, 2), red(y.pago, 2), red(y.debe, 2),
        y.vencido > 0.004 ? { t: bs(y.vencido), c: 'roja', v: red(y.vencido, 2) } : 0, y.desde ? fechaCorta(y.desde) : '', y.ultCompra ? fechaCorta(y.ultCompra) : '', y.ultPago ? fechaCorta(y.ultPago) : '']; }),
      totales: ['TOTAL', cli.reduce((s, y) => s + y.notas, 0), red(cli.reduce((s, y) => s + y.compro, 0), 2), red(cli.reduce((s, y) => s + y.pago, 0), 2),
        red(cli.reduce((s, y) => s + y.debe, 0), 2), red(cli.reduce((s, y) => s + y.vencido, 0), 2), null, null, null],
      clic: F.cliente ? null : i => { F.cliente = cli[i].k; T_.refrescar(); } });
    const nd = notasDeuda.filter(o => !F.cliente || claveCliente(o.v) === F.cliente).sort((a, b) => b.dias - a.dias || String(a.venc).localeCompare(String(b.venc)));
    secciones.push({ titulo: 'Notas con saldo (' + nd.length + ')', cols: [{ t: 'Nota', k: 'txt' }, { t: 'Fecha', k: 'txt' }, { t: 'Vence', k: 'txt' }, { t: 'Días vencida', k: 'num' },
      { t: 'Cliente', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Total', k: 'bs' }, { t: 'Saldo', k: 'bs' }],
      filas: nd.map(o => [o.v.numero, fechaCorta(o.v.fecha), o.venc ? fechaCorta(o.venc) : '', o.dias, nomCli(o.v), al.nomSuc(o.v.sucursal_id), n0(o.v.total), red(o.saldo, 2)]),
      totales: ['TOTAL', null, null, null, null, null, null, red(nd.reduce((s, o) => s + o.saldo, 0), 2)], plegada: nd.length > 30, clic: i => F7.verDocumento('VENTA', nd[i].v.id) });
    grafico = { titulo: 'Lo que debe cada cliente hoy (Bs)', tipo: 'bs', datos: cli.filter(y => y.debe > 0.004).slice(0, 12).map(y => ({ e: y.nombre, v: red(y.debe, 2) })) };
    if (rol() === VEN) avisos.push({ clase: 'msg-info', html: 'Sus ventas, sus clientes y lo que le deben por sus notas.' });
    const nomCliSel = F.cliente ? ((rep._opcClientes.find(o => o[0] === F.cliente) || [])[1] || '') : '';
    return { titulo: 'Resumen por vendedor', pdfTitulo: 'RESUMEN POR VENDEDOR', sub: T_.textoRango(r) + ' · ' + (nomUsu(vend) || '') + (nomCliSel ? ' · cliente: ' + nomCliSel : ''),
      avisos: avisos, grafico: grafico, secciones: secciones,
      kpis: [{ t: 'Vendido', v: red(x.vendido, 2), tipo: 'bs', clase: 'grande', sub: x.notas + ' nota(s)' },
        { t: 'Cobrado al vender', v: red(x.alVender, 2), tipo: 'bs' }, { t: 'A crédito', v: red(x.credito, 2), tipo: 'bs' },
        { t: 'Cobrado de deudas', v: red(x.cobros, 2), tipo: 'bs', sub: 'en el periodo' },
        { t: 'Clientes atendidos', v: x.cli.size, tipo: 'num' },
        { t: 'Le deben hoy', v: red(x.debe, 2), tipo: 'bs', sub: x.cliDeben.size + ' cliente(s)', clase: x.debe > 0 ? 'amarilla' : '' },
        { t: 'Vencido hoy', v: red(x.vencido, 2), tipo: 'bs', clase: x.vencido > 0 ? 'roja' : '' }] };
  }

  const rep = { id: 'vendedores', grupo: 'Ventas', t: 'Resumen por vendedor',
    d: 'Lo que vendió cada vendedor, a qué clientes, lo que le pagaron y lo que le deben hoy (vencido y por vencer).',
    roles: [AG, ADM, CON, VEN], fn: repVendedores, filtros: ['empresa', 'sucursal', 'periodo', 'vendedor', 'cliente'] };
  rep._f105 = true;   // maneja los meses archivados por su cuenta (no recibe el aviso general de js/fase105-archivo.js)
  F10.registrar(rep);
  F10.vendedores = { calcular: repVendedores };
})();
