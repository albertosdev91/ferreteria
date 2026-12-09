/**
 * ============================================================
 *  FASE 10 — PARTE 4: RESUMEN SEMANAL Y ARCHIVADO ANUAL (lado de la app)
 * ============================================================
 *  Va DESPUÉS de js/fase10-documentos.js.
 *   - Reporte "Resumen semanal" (AG · ADM · CONTADOR): la misma cuenta que el correo de los sábados
 *     (semana de domingo a sábado), con Excel y PDF. Botones "Correos" (a quién y a qué hora se envía) y
 *     "Enviar ahora" (necesita internet y Fase10.gs 10.3.0).
 *   - Inicio: aviso de archivado para AG y administradores cuando la hoja pasa el % de CONFIG archivo_aviso_pct
 *     (y recordatorio en enero si hay años anteriores).
 *   - Reportes: enlaces a los años archivados (CONFIG archivos_anteriores).
 *   - Cuando el servidor archiva un año (CONFIG archivo_version cambia), el equipo vuelve a descargar todo.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.registrar) { console.warn('fase10-resumen.js necesita js/fase10-reportes.js antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON;
  const GER = [AG, ADM, CON];
  const X = F6.util;
  const fmt = X.fmt, mismo = X.mismo, hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta;
  const T_ = F10._, F = F10.filtros;
  const esc = U.esc, bs = v => U.bs(v);
  const $ = (s, el) => (el || document).querySelector(s);
  const rol = () => Sesion.actual && Sesion.actual.rol;

  // ============================================================
  //  RESUMEN SEMANAL (la MISMA cuenta en el servidor —correo— y en la app —Reportes—)
  //  T = { SUCURSALES, VENTAS, VENTAS_DETALLE, PAGOS_CLIENTES, PAGOS_CLIENTES_DETALLE, DEVOLUCIONES, DEVOLUCIONES_DETALLE,
  //        COMPRAS, PAGOS_PROVEEDORES, PRODUCTOS_SUCURSAL, STOCK_ACTUAL, CAJAS, CLIENTES, AJUSTES }
  //  sucIds: Set de sucursales · desde/hasta/hoy: 'AAAA-MM-DD'
  // ============================================================
  function f10CalcResumen(T, sucIds, desde, hasta, hoy) {
    const n = v => { const x = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
    const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
    const dia = v => (v && typeof v === 'object' && v.toISOString) ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10);
    const en = (f, a, b) => { const d = dia(f); return !!d && d >= a && d <= b; };
    const deSuc = id => sucIds.has(String(id));
    const anulado = x => x.estado === 'ANULADO';
    const mas = (d, k) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
    const lista = t => T[t] || [];
    const nomSuc = {};
    lista('SUCURSALES').forEach(s => { nomSuc[String(s.id)] = s.nombre; });

    // ----- Ventas de la semana y de la semana anterior -----
    const ventasEn = (a, b) => lista('VENTAS').filter(v => deSuc(v.sucursal_id) && !anulado(v) && v.estado !== 'POR_COBRAR' && en(v.fecha, a, b));
    const ventas = ventasEn(desde, hasta);
    const anteriores = ventasEn(mas(desde, -7), mas(hasta, -7));
    const vendido = r2(ventas.reduce((s, v) => s + n(v.total), 0));
    const anterior = r2(anteriores.reduce((s, v) => s + n(v.total), 0));
    const credito = r2(ventas.filter(v => v.tipo_venta === 'CREDITO').reduce((s, v) => s + Math.max(n(v.total) - n(v.pagado_inicial), 0), 0));
    const porId = {};
    ventas.forEach(v => { porId[String(v.id)] = v; });

    // ----- Ganancia (mismo criterio que Reportes → Ganancias) -----
    let vendCon = 0, costo = 0, sinCosto = 0;
    const porSuc = {}, porDia = {}, top = {};
    const sucDe = id => porSuc[id] || (porSuc[id] = { nombre: nomSuc[id] || '—', vendido: 0, notas: 0, ganancia: 0 });
    ventas.forEach(v => { const g = sucDe(String(v.sucursal_id)); g.vendido += n(v.total); g.notas++; const d = dia(v.fecha); porDia[d] = (porDia[d] || 0) + n(v.total); });
    lista('VENTAS_DETALLE').forEach(d => {
      const v = porId[String(d.venta_id)];
      if (!v) return;
      const sub = n(v.subtotal), f = sub > 0 ? Math.min(Math.max(n(v.total) / sub, 0), 1) : 1;
      const neto = n(d.subtotal) * f;
      const u = n(d.cantidad_unidades) || n(d.cantidad) * (n(d.factor) || 1);
      const cu = n(d.costo_unitario);
      const conCosto = (d.tipo_item || 'SUCURSAL') === 'SUCURSAL' && !!d.producto_id && cu > 0;
      if (conCosto) { vendCon += neto; costo += cu * u; sucDe(String(v.sucursal_id)).ganancia += neto - cu * u; } else sinCosto += neto;
      const k = d.producto_id ? String(d.producto_id) : 'L|' + String(d.descripcion || '').toLowerCase();
      const t = top[k] || (top[k] = { nombre: d.descripcion || d.codigo || '—', unidades: 0, vendido: 0 });
      t.unidades += u; t.vendido += neto;
    });
    // Devoluciones de la semana
    const devs = lista('DEVOLUCIONES').filter(d => deSuc(d.sucursal_id) && !anulado(d) && en(d.fecha || d.creado_en, desde, hasta));
    const devIds = {};
    devs.forEach(d => { devIds[String(d.id)] = d; });
    let devCon = 0, costoVuelve = 0;
    lista('DEVOLUCIONES_DETALLE').forEach(x => {
      const d = devIds[String(x.devolucion_id)];
      if (!d) return;
      const cu = n(x.costo_unitario);
      if (cu > 0) { devCon += n(x.subtotal); if (x.reingresa_stock === 'SI') costoVuelve += cu * n(x.cantidad_unidades); }
    });
    const devuelto = r2(devs.reduce((s, d) => s + n(d.total), 0));
    const ganancia = r2((vendCon - devCon) - (costo - costoVuelve));

    // ----- Cobros de deudas en la semana -----
    const cobros = r2(lista('PAGOS_CLIENTES').filter(p => deSuc(p.sucursal_id) && !anulado(p) && p.metodo_pago !== 'DEVOLUCION' && en(p.fecha, desde, hasta))
      .reduce((s, p) => s + n(p.monto), 0));

    // ----- Deudas de clientes al día de hoy -----
    const pagoVigente = {};
    lista('PAGOS_CLIENTES').forEach(p => { if (!anulado(p)) pagoVigente[String(p.id)] = 1; });
    const abonos = {};
    lista('PAGOS_CLIENTES_DETALLE').forEach(d => { if (pagoVigente[String(d.pago_id)]) abonos[String(d.venta_id)] = (abonos[String(d.venta_id)] || 0) + n(d.monto_aplicado); });
    const nomCli = {};
    lista('CLIENTES').forEach(c => { nomCli[String(c.id)] = c.razon_social; });
    let porCobrar = 0, vencido = 0;
    const cliVenc = {};
    lista('VENTAS').forEach(v => {
      if (!deSuc(v.sucursal_id) || anulado(v) || v.tipo_venta !== 'CREDITO' || v.estado === 'POR_COBRAR') return;
      const saldo = n(v.total) - n(v.pagado_inicial) - (abonos[String(v.id)] || 0);
      if (saldo <= 0.005) return;
      porCobrar += saldo;
      const venc = dia(v.fecha_vencimiento);
      if (venc && venc < hoy) {
        vencido += saldo;
        const k = String(v.cliente_id || v.cliente_nombre || '');
        const c = cliVenc[k] || (cliVenc[k] = { nombre: v.cliente_nombre || nomCli[String(v.cliente_id)] || '—', saldo: 0, desde: venc });
        c.saldo += saldo;
        if (venc < c.desde) c.desde = venc;
      }
    });

    // ----- Deudas con proveedores -----
    const pagadoCompra = {};
    lista('PAGOS_PROVEEDORES').forEach(p => { if (!anulado(p)) pagadoCompra[String(p.compra_id)] = (pagadoCompra[String(p.compra_id)] || 0) + n(p.monto); });
    let provVencido = 0, provSemana = 0, provTotal = 0;
    const en7 = mas(hoy, 7);
    lista('COMPRAS').forEach(c => {
      if (!deSuc(c.sucursal_id) || anulado(c) || c.tipo_pago !== 'CREDITO') return;
      const saldo = n(c.total) - (pagadoCompra[String(c.id)] || 0);
      if (saldo <= 0.005) return;
      provTotal += saldo;
      const venc = dia(c.fecha_vencimiento);
      if (venc && venc < hoy) provVencido += saldo;
      else if (venc && venc <= en7) provSemana += saldo;
    });

    // ----- Stock bajo y sin stock -----
    const st = {};
    lista('STOCK_ACTUAL').forEach(s => { st[s.sucursal_id + '|' + s.producto_id] = n(s.stock); });
    let stockBajo = 0, sinStock = 0;
    lista('PRODUCTOS_SUCURSAL').forEach(p => {
      if (!deSuc(p.sucursal_id) || p.estado === 'INACTIVO') return;
      const s = st[p.sucursal_id + '|' + p.producto_id] || 0, min = n(p.stock_minimo);
      if (s <= 0) sinStock++; else if (min > 0 && s <= min) stockBajo++;
    });

    // ----- Cajas cerradas en la semana -----
    const cajas = lista('CAJAS').filter(c => deSuc(c.sucursal_id) && c.estado === 'CERRADA' && en(c.cierre_en || c.apertura_en, desde, hasta));
    const cajasDif = cajas.filter(c => Math.abs(n(c.diferencia_caja)) > 0.005)
      .map(c => ({ numero: String(c.numero || '').split('-').pop(), sucursal: nomSuc[String(c.sucursal_id)] || '', dif: r2(n(c.diferencia_caja)) }));

    // ----- Anulaciones de la semana -----
    let anulaciones = 0, montoAnulado = 0;
    [['VENTAS', 'total'], ['COMPRAS', 'total'], ['PAGOS_CLIENTES', 'monto'], ['PAGOS_PROVEEDORES', 'monto'], ['DEVOLUCIONES', 'total'], ['AJUSTES', '']].forEach(([t, c]) => {
      lista(t).forEach(x => {
        if (!anulado(x) || !deSuc(x.sucursal_id) || !en(x.anulado_en || x.actualizado_en, desde, hasta)) return;
        if (t === 'PAGOS_CLIENTES' && x.metodo_pago === 'DEVOLUCION') return;
        anulaciones++;
        if (c) montoAnulado += n(x[c]);
      });
    });

    const dias = [];
    for (let d = desde, g = 0; d <= hasta && g < 31; d = mas(d, 1), g++) dias.push({ dia: d, vendido: r2(porDia[d] || 0) });
    return {
      desde: desde, hasta: hasta, hoy: hoy, vendido: vendido, notas: ventas.length, credito: credito, anterior: anterior,
      variacion: anterior > 0 ? Math.round((vendido - anterior) / anterior * 1000) / 10 : null,
      ganancia: ganancia, margen: vendCon - devCon > 0 ? Math.round(ganancia / (vendCon - devCon) * 1000) / 10 : 0, sinCosto: r2(sinCosto),
      devuelto: devuelto, devoluciones: devs.length, cobros: cobros,
      porCobrar: r2(porCobrar), vencido: r2(vencido),
      clientesVencidos: Object.keys(cliVenc).map(k => cliVenc[k]).sort((a, b) => b.saldo - a.saldo).slice(0, 10).map(c => ({ nombre: c.nombre, saldo: r2(c.saldo), desde: c.desde })),
      provTotal: r2(provTotal), provVencido: r2(provVencido), provSemana: r2(provSemana),
      stockBajo: stockBajo, sinStock: sinStock, cajas: cajas.length, cajasDif: cajasDif,
      anulaciones: anulaciones, montoAnulado: r2(montoAnulado),
      porSucursal: Object.keys(porSuc).map(k => porSuc[k]).sort((a, b) => b.vendido - a.vendido).map(s => ({ nombre: s.nombre, vendido: r2(s.vendido), notas: s.notas, ganancia: r2(s.ganancia) })),
      porDia: dias,
      top: Object.keys(top).map(k => top[k]).sort((a, b) => b.vendido - a.vendido).slice(0, 10).map(t => ({ nombre: t.nombre, unidades: Math.round(t.unidades * 1000) / 1000, vendido: r2(t.vendido) }))
    };
  }

  const domingo = d => { const x = new Date(d + 'T12:00:00Z'); return sumarDias(d, -x.getUTCDay()); };
  const TABLAS = ['SUCURSALES', 'VENTAS', 'VENTAS_DETALLE', 'PAGOS_CLIENTES', 'PAGOS_CLIENTES_DETALLE', 'DEVOLUCIONES', 'DEVOLUCIONES_DETALLE',
    'COMPRAS', 'PAGOS_PROVEEDORES', 'PRODUCTOS_SUCURSAL', 'STOCK_ACTUAL', 'CAJAS', 'CLIENTES', 'AJUSTES'];
  const SEMANAS = [['0', 'Esta semana (domingo a hoy)'], ['1', 'Semana pasada'], ['2', 'Hace 2 semanas'], ['3', 'Hace 3 semanas']];
  let empresaActual = null;

  async function repSemanal(rep, al) {
    const k = Number(F.semana) || 0;
    const ini = sumarDias(domingo(hoy()), -7 * k);
    const fin = k ? sumarDias(ini, 6) : hoy();
    const T = {};
    for (const t of TABLAS) T[t] = await Datos.listar(t);
    const r = f10CalcResumen(T, al.ids, ini, fin, hoy());
    empresaActual = F.empresaId === T_.TODAS ? null : al.empresa;
    const e = empresaActual || {};
    const correos = String(e.resumen_correos || '').split(/[\s,;]+/).filter(x => /@/.test(x));
    const avisos = [{ clase: 'msg-info', html: 'La misma cuenta que el <b>correo de los sábados</b>. Deudas, stock y proveedores: como están <b>hoy</b>.' }];
    if (empresaActual && [AG, ADM].indexOf(rol()) >= 0) {
      avisos.push({ clase: correos.length ? 'msg-info' : 'msg-aviso', html: (correos.length ? 'Se envía el sábado a las <b>' + esc(String(e.resumen_hora === '' || e.resumen_hora == null ? 20 : e.resumen_hora)) + ':00</b> a <b>' +
        esc(correos.join(', ')) + '</b>' + (e.resumen_activo === 'NO' ? ' <b>(pausado)</b>' : '') + '. ' : '<b>Todavía no hay correos</b> para enviar el resumen de ' + esc(e.nombre || 'la empresa') + '. ') +
        '<button type="button" class="btn btn-chico btn-borde" data-f10-correos="1">Correos del resumen</button> ' +
        (correos.length ? '<button type="button" class="btn btn-chico btn-borde" data-f10-enviar="1">Enviar ahora</button>' : '') });
    }
    const varTxt = r.variacion == null ? 'semana anterior ' + bs(r.anterior) : (r.variacion >= 0 ? '▲ ' : '▼ ') + fmt(Math.abs(r.variacion), 1) + ' % frente a la anterior';
    return { titulo: 'Resumen semanal', pdfTitulo: 'RESUMEN SEMANAL', sub: T_.textoRango([ini, fin]), avisos: avisos,
      kpis: [{ t: 'Vendido', v: r.vendido, tipo: 'bs', clase: 'grande', sub: r.notas + ' nota(s) · ' + varTxt },
        { t: 'Ganancia', v: r.ganancia, tipo: 'bs', clase: r.ganancia < 0 ? 'roja' : 'verde', sub: fmt(r.margen, 1) + ' % · sin costo ' + bs(r.sinCosto) },
        { t: 'Cobrado de deudas', v: r.cobros, tipo: 'bs', sub: 'vendido a crédito ' + bs(r.credito) },
        { t: 'Devoluciones', v: -r.devuelto, tipo: 'bs', sub: r.devoluciones + ' devolución(es)' },
        { t: 'Clientes deben (hoy)', v: r.porCobrar, tipo: 'bs', sub: 'vencido ' + bs(r.vencido), clase: r.vencido > 0 ? 'amarilla' : '' },
        { t: 'Debemos a proveedores (hoy)', v: r.provTotal, tipo: 'bs', sub: 'vencido ' + bs(r.provVencido) + ' · vence en 7 días ' + bs(r.provSemana), clase: r.provVencido > 0 ? 'roja' : '' },
        { t: 'Stock bajo (hoy)', v: r.stockBajo, tipo: 'num', sub: 'sin stock: ' + r.sinStock, clase: r.stockBajo + r.sinStock ? 'amarilla' : '' },
        { t: 'Cajas cerradas', v: r.cajas, tipo: 'num', sub: r.cajasDif.length ? r.cajasDif.length + ' no cuadraron' : 'todas cuadraron', clase: r.cajasDif.length ? 'roja' : '' },
        { t: 'Anulaciones', v: r.anulaciones, tipo: 'num', sub: bs(r.montoAnulado) }],
      grafico: { titulo: 'Vendido por día (Bs)', tipo: 'bs', datos: r.porDia.map(d => ({ e: T_.etiquetaTiempo('DIA', d.dia), v: d.vendido })) },
      secciones: [
        { titulo: 'Por sucursal', cols: [{ t: 'Sucursal', k: 'txt' }, { t: 'Notas', k: 'num' }, { t: 'Vendido', k: 'bs' }, { t: 'Ganancia', k: 'bs' }],
          filas: r.porSucursal.map(s => [s.nombre, s.notas, s.vendido, s.ganancia]), totales: ['TOTAL', r.notas, r.vendido, null] },
        { titulo: 'Lo más vendido', cols: [{ t: 'Producto', k: 'txt' }, { t: 'Unidades', k: 'num' }, { t: 'Vendido', k: 'bs' }], filas: r.top.map(t => [t.nombre, t.unidades, t.vendido]) },
        { titulo: 'Clientes con deuda vencida', cols: [{ t: 'Cliente', k: 'txt' }, { t: 'Vencido desde', k: 'txt' }, { t: 'Saldo', k: 'bs' }],
          filas: r.clientesVencidos.map(c => [c.nombre, fechaCorta(c.desde), c.saldo]) },
        { titulo: 'Cajas que no cuadraron', cols: [{ t: 'Caja', k: 'txt' }, { t: 'Sucursal', k: 'txt' }, { t: 'Diferencia', k: 'bs' }],
          filas: r.cajasDif.map(c => [c.numero, c.sucursal, c.dif]) }],
      nombreArchivo: 'Resumen semanal ' + ini + ' ' + fin, _r: r };
  }

  // ---------- Correos del resumen (EMPRESAS.resumen_correos / resumen_hora / resumen_activo) ----------
  function formCorreos(e) {
    const horas = [];
    for (let h = 6; h <= 23; h++) horas.push([String(h), String(h).padStart(2, '0') + ':00']);
    const hora = e.resumen_hora === '' || e.resumen_hora == null ? '20' : String(e.resumen_hora);
    App.modal({ titulo: 'Resumen semanal · ' + (e.nombre || ''),
      html: '<p class="nota" style="margin-top:0">Cada <b>sábado</b> se envía un correo con las ventas, la ganancia, las deudas, el stock bajo y las cajas de la semana (domingo a sábado).</p>' +
        '<div class="campo"><label for="f10Cor">Correos (separe con coma)</label><textarea class="entrada" id="f10Cor" rows="2" placeholder="dueno@gmail.com, contador@gmail.com">' + esc(e.resumen_correos || '') + '</textarea></div>' +
        '<div class="campo corto"><label for="f10Hora">Hora del sábado</label>' + X.lista('f10Hora', horas, hora) + '</div>' +
        '<label class="check"><input type="checkbox" id="f10Act"' + (e.resumen_activo === 'NO' ? '' : ' checked') + '><span><b>Enviar el resumen</b><small>Quite la marca para pausarlo sin borrar los correos.</small></span></label>' +
        '<p class="nota">Necesita que en la hoja de Google se haya usado <b>Ferretería → Activar resumen semanal</b> una vez.</p><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
        const lista = $('#f10Cor', m).value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
        const malos = lista.filter(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
        if (malos.length) return X.mensaje(m, 'Revise estos correos: ' + malos.join(', '));
        await Datos.guardar('EMPRESAS', { id: e.id, resumen_correos: lista.join(', '), resumen_hora: $('#f10Hora', m).value, resumen_activo: $('#f10Act', m).checked ? 'SI' : 'NO' });
        App.aviso('Correos del resumen guardados', 'ok');
        await App.refrescarContexto();
        return true;
      } }] });
  }
  async function enviarAhora(e) {
    if (!navigator.onLine) return App.aviso('Necesita internet para enviar el correo.', 'error');
    if (!(await App.confirmar('Enviar el resumen', 'Se envía ahora el resumen de esta semana de ' + (e.nombre || '') + ' a los correos guardados.', 'Enviar'))) return;
    App.cargando('Enviando el resumen…');
    try {
      const r = await Api.llamar('reporteControl', { tipo: 'ENVIAR_RESUMEN', empresa_id: e.id }, Sesion.actual.token, { segundos: 120 });
      App.aviso('Resumen enviado a ' + (r.correos || []).join(', '), 'ok', 7);
    } catch (err) {
      App.aviso(err.codigo === 'ACCION' || /desconocido/i.test(err.message) ? 'Falta actualizar Fase10.gs en el servidor (parte 4).' : 'No se pudo enviar: ' + (err.message || err), 'error', 8);
    } finally { App.cargando(null); }
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('[data-f10-correos], [data-f10-enviar]');
    if (!b || !empresaActual) return;
    ev.preventDefault();
    const e = await Datos.obtener('EMPRESAS', empresaActual.id) || empresaActual;
    if (b.dataset.f10Correos) formCorreos(e); else enviarAhora(e);
  }, true);

  F10.registrar({ id: 'resumen-semanal', grupo: 'Ventas', t: 'Resumen semanal', d: 'Lo mismo que el correo de los sábados: ventas, ganancia, deudas, stock bajo y cajas de la semana.',
    roles: GER, fn: repSemanal, filtros: ['empresa', 'sucursal'], extras: [{ k: 'semana', t: 'Semana', ops: SEMANAS, def: '0' }] });

  // ============================================================
  //  INICIO: aviso de archivado · REPORTES: años archivados
  // ============================================================
  async function config(k, d) { try { return await Datos.config(k, d); } catch (e) { return d; } }
  async function decorar() {
    if (!Sesion.actual) return;
    const pant = App.actual();
    if (pant === 'inicio' && [AG, ADM].indexOf(rol()) >= 0 && !$('[data-f10-uso]')) {
      const c = $('#contenido');
      if (!c || !c.firstElementChild) return;
      const pct = Number(await config('uso_celdas_pct', '')) || 0, aviso = Number(await config('archivo_aviso_pct', '70')) || 70;
      const viejo = Number(await config('anio_mas_antiguo', '')) || 0;
      const anio = Number(hoy().slice(0, 4)), enero = hoy().slice(5, 7) === '01';
      if ($('[data-f10-uso]')) return;
      if (!(pct >= aviso || (enero && viejo && viejo < anio))) return;
      const ag = rol() === AG;
      const div = document.createElement('div');
      div.className = 'msg ' + (pct >= aviso ? 'msg-aviso' : 'msg-info');
      div.setAttribute('data-f10-uso', '1');
      div.innerHTML = (pct >= aviso ? '<b>La base de datos está al ' + fmt(pct, 1) + ' % de su capacidad.</b> ' : '<b>Comienza un año nuevo.</b> ') +
        (viejo && viejo < anio ? 'El año más antiguo guardado es <b>' + viejo + '</b>. ' : '') +
        (ag ? 'Para liberar espacio, archive el año más antiguo en la hoja de Google: menú <b>Ferretería → Archivar el año más antiguo</b>. Lo que tiene deudas pendientes se queda.'
          : 'Comuníquese con el <b>Admin general</b> para archivar el año más antiguo.');
      c.firstElementChild.insertAdjacentElement('afterend', div);
    }
    if (pant === 'reportes' && !/[?&]r=/.test(location.hash) && GER.indexOf(rol()) >= 0 && !$('[data-f10-archivos]')) {
      const ult = Array.from(document.querySelectorAll('.f10-grupo')).pop();
      if (!ult) return;
      let lista = [];
      try { lista = JSON.parse(await config('archivos_anteriores', '[]') || '[]'); } catch (e) { lista = []; }
      if (!lista.length || $('[data-f10-archivos]')) return;
      ult.insertAdjacentHTML('afterend', '<section class="f10-grupo" data-f10-archivos="1"><h2>' + App.ico('file') + 'Años archivados</h2><p class="nota">Ya no salen en los reportes. ' +
        'Se abren en Google Sheets (necesita internet y permiso del Admin general).</p><div class="acciones-fila">' +
        lista.sort((a, b) => b.anio - a.anio).map(x => '<a class="btn btn-borde" target="_blank" rel="noopener" href="' + esc(x.url) + '">' + esc(String(x.anio)) + '</a>').join('') + '</div></section>');
    }
  }
  let espera = null;
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(decorar, 80); }).observe(document.documentElement, { childList: true, subtree: true });

  // ============================================================
  //  Después de archivar: el equipo vuelve a descargar todo (una vez)
  // ============================================================
  const claveVer = () => 'ferreteria_archivo_v_' + (Sesion.actual && Sesion.actual.usuario_id);
  async function revisarArchivo() {
    if (!Sesion.actual || !window.Sync || Sync.corriendo) return;
    const v = await config('archivo_version', '');
    if (!v) return;
    let antes = null;
    try { antes = localStorage.getItem(claveVer()); } catch (e) { return; }
    if (antes === v) return;
    try { localStorage.setItem(claveVer(), v); } catch (e) { return; }
    App.aviso('Se archivó un año en el servidor: actualizando los datos de este equipo…', 'info', 8);
    await Sync.ejecutar({ completo: true });
  }
  // 10.5: después de archivar, js/fase105-archivo.js borra lo archivado del equipo (ya no se descarga todo)
  //window.addEventListener('datos-actualizados', () => setTimeout(revisarArchivo, 800));

  F10.resumen = { calcular: f10CalcResumen, revisarArchivo: revisarArchivo, formCorreos: formCorreos };
})();
