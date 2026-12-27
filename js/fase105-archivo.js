/**
 * ============================================================
 *  FASE 10.5 — PARTE 2: CAPACIDAD DE LA HOJA (lado de la app)
 * ============================================================
 *  Va DESPUÉS de js/fase10-resumen.js (es el último archivo).
 *   - Inicio (AG y ADMINISTRADOR): capacidad de la base de datos SIEMPRE, con color
 *       verde < 60 % · amarillo 60–80 % (con el domingo en que se archivará) · rojo ≥ 80 %
 *     y el próximo archivado estimado. Admin general: "Posponer una semana" (máx. 2 seguidas),
 *     "Archivar ahora" y "Actualizar". Administrador: "comuníquese con el Admin general".
 *   - Cuando el servidor archiva (CONFIG archivo_corte cambia), el equipo BORRA de su base local
 *     lo archivado (pide al servidor la lista de lo que SE QUEDA: acción archivoQuedan).
 *     Ya no descarga todo de nuevo. Lo pendiente de enviar nunca se borra.
 *   - Baja una vez completas las pestañas RESUMEN_DIARIO y RESUMEN_VENDEDOR (AG, ADM, CONTADOR).
 *   - Reportes → Ventas y Ganancias: un periodo que empieza antes del corte usa el RESUMEN para
 *     los meses archivados y el detalle para lo demás (sin contar nada dos veces).
 *     Los demás reportes con periodo avisan que lo anterior al corte está archivado.
 *   - Reportes (catálogo): "Meses archivados" con enlaces a los archivos de Drive.
 *  Necesita en el servidor: Fase105Equipos.gs y 2 cambios en Api.gs (fase10/Api-cambios-10.5.md, parte 2).
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.F10 || !F10.registrar || !F10._) { console.warn('fase105-archivo.js necesita js/fase10-reportes.js antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON, VEN = R.VEN;
  const GER = [AG, ADM, CON];
  const X = F6.util;
  const fmt = X.fmt, hoy = X.hoy, sumarDias = X.sumarDias, fechaCorta = X.fechaCorta, mismo = X.mismo;
  const T_ = F10._, F = F10.filtros;
  const esc = U.esc, bs = v => U.bs(v);
  const $ = (s, el) => (el || document).querySelector(s);
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && String(Sesion.actual.usuario_id);
  const num = v => { const x = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
  const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
  const dia = v => String(v == null ? '' : v).slice(0, 10);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MAX_POSPONER = 2, PCT_SIN_POSPONER = 90;
  async function cfg(k, d) { try { return await Datos.config(k, d); } catch (e) { return d; } }
  const servidorViejo = e => !!e && (e.codigo === 'ACCION' || e.codigo === 'SIN_PERMISO' || /desconocid/i.test(String(e.message || '')));
  const diasEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

  // ---------- Estilos (pocos: van aquí para no agregar otro archivo css) ----------
  (function estilos() {
    if (document.getElementById('f105-css')) return;
    const st = document.createElement('style');
    st.id = 'f105-css';
    st.textContent =
      '.f105-uso{border:1px solid #d6dae3;border-left:6px solid #1e8e3e;border-radius:12px;padding:12px 14px;margin:12px 0;background:#f3faf5}' +
      '.f105-uso.amarillo{border-left-color:#e3a008;background:#fff9e8}.f105-uso.rojo{border-left-color:#d93025;background:#fdeeed}' +
      '.f105-uso p{margin:6px 0}.f105-cab{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}' +
      '.f105-pct{font-size:1.5em;font-weight:800}.f105-uso.verde .f105-pct{color:#1e8e3e}.f105-uso.amarillo .f105-pct{color:#b06f00}.f105-uso.rojo .f105-pct{color:#d93025}' +
      '.f105-barra{position:relative;height:12px;border-radius:6px;background:#e3e6ec;overflow:hidden;margin:8px 0}' +
      '.f105-barra i{position:absolute;left:0;top:0;bottom:0;background:#1e8e3e;border-radius:6px}.f105-uso.amarillo .f105-barra i{background:#e3a008}.f105-uso.rojo .f105-barra i{background:#d93025}' +
      '.f105-barra s{position:absolute;top:-2px;bottom:-2px;width:2px;background:#0f132e;opacity:.55}' +
      '.f105-uso .nota{font-size:.88em;opacity:.85}.f105-uso .acciones-fila{margin-top:8px;display:flex;flex-wrap:wrap;gap:8px}';
    document.head.appendChild(st);
  })();

  // ============================================================
  //  1) INICIO: capacidad de la base de datos (AG y ADMINISTRADOR)
  // ============================================================
  let estadoSrv = null;   // última respuesta de archivo/ESTADO (más nueva que CONFIG local)
  const CLAVES_USO = ['uso_celdas_pct', 'uso_celdas', 'uso_celdas_en', 'archivo_limite_celdas', 'archivo_activar_pct', 'archivo_objetivo_pct',
    'archivo_meses_minimo', 'archivo_proximo', 'archivo_pospuesto_hasta', 'archivo_posposiciones', 'uso_ritmo_dia', 'archivo_corte', 'archivo_estado'];

  /** Estado del uso: CONFIG local (funciona sin internet) o lo último que respondió el servidor. */
  async function estadoUso() {
    const c = {};
    for (const k of CLAVES_USO) c[k] = await cfg(k, '');
    const e = { hayDato: c.uso_celdas_pct !== '', pct: num(c.uso_celdas_pct), celdas: num(c.uso_celdas), limite: num(c.archivo_limite_celdas) || 10000000,
      medido_en: c.uso_celdas_en || '', activar: num(c.archivo_activar_pct) || 65, objetivo: num(c.archivo_objetivo_pct) || 50,
      meses_minimo: num(c.archivo_meses_minimo) || 2, proximo: c.archivo_proximo || '', pospuesto_hasta: c.archivo_pospuesto_hasta || '',
      posposiciones: num(c.archivo_posposiciones), ritmo: num(c.uso_ritmo_dia), corte: c.archivo_corte || '', ultimo: c.archivo_estado || '' };
    if (estadoSrv && String(estadoSrv.medido_en || '') >= String(e.medido_en || '')) {
      ['pct', 'celdas', 'limite', 'medido_en', 'activar', 'objetivo', 'meses_minimo', 'proximo', 'pospuesto_hasta', 'posposiciones', 'ritmo', 'corte', 'ultimo']
        .forEach(k => { if (estadoSrv[k] !== undefined) e[k] = estadoSrv[k]; });
      e.hayDato = true;
    }
    e.color = e.pct >= 80 ? 'rojo' : e.pct >= 60 ? 'amarillo' : 'verde';
    e.puede_posponer = e.posposiciones < MAX_POSPONER && e.pct < PCT_SIN_POSPONER && !!e.proximo;
    return e;
  }

  /** HTML del aviso (función pura: se prueba sin pantalla). */
  function htmlUso(e, esAG, hoyIso) {
    const h = hoyIso || hoy();
    const lineas = [];
    if (!e.hayDato) {
      lineas.push(esAG ? 'Todavía no se midió el uso de la hoja. En la hoja de Google use una vez el menú <b>Ferretería → Activar archivado automático (domingos)</b>.'
        : 'Todavía no se midió el uso de la hoja.');
    } else {
      const pospuesto = e.pospuesto_hasta && e.pospuesto_hasta > h;
      if (e.proximo) {
        const d = diasEntre(h, e.proximo);
        const cuando = 'el <b>domingo ' + esc(fechaCorta(e.proximo)) + '</b>' + (d <= 0 ? ' (hoy)' : d === 1 ? ' (mañana)' : ' (en ' + d + ' días)');
        if (e.pct >= e.activar || e.color !== 'verde' || d <= 7) lineas.push('Se archivará ' + cuando + ' a las 03:00: los meses cerrados más viejos pasan a Drive hasta bajar a ~' + fmt(e.objetivo, 0) + ' %. Lo abierto (deudas, pedidos, cotizaciones vigentes) se queda.');
        else lineas.push('Próximo archivado estimado: ' + cuando + ', a este ritmo.');
      } else if (e.ritmo > 0) lineas.push('A este ritmo falta más de un año para el próximo archivado.');
      else lineas.push('Faltan unos días de medición para estimar el próximo archivado.');
      if (pospuesto) lineas.push('<b>Pospuesto</b> hasta el domingo ' + esc(fechaCorta(e.pospuesto_hasta)) + ' (' + e.posposiciones + ' de ' + MAX_POSPONER + ' veces seguidas).');
      if (e.color === 'rojo') lineas.push('<b>Archive pronto:</b> si la hoja llega al 100 % Google no deja guardar más datos.');
    }
    const nota = [];
    if (e.hayDato) {
      nota.push(fmt(e.celdas, 0) + ' de ' + fmt(e.limite, 0) + ' casillas');
      if (e.ritmo > 0) nota.push('crece ~' + fmt(e.ritmo, 0) + ' por día');
      if (e.medido_en) nota.push('medido ' + esc(U.fechaCorta(e.medido_en)));
    }
    if (e.corte) nota.push('lo cerrado antes del ' + esc(fechaCorta(e.corte)) + ' está archivado en Drive');
    const error = esAG && /ERROR/.test(e.ultimo) ? '<p class="txt-rojo"><b>Último archivado:</b> ' + esc(e.ultimo) + '</p>' : '';
    const botones = esAG
      ? '<div class="acciones-fila"><button type="button" class="btn btn-chico btn-borde" data-f105="estado">Actualizar</button>' +
        (e.hayDato && e.puede_posponer ? '<button type="button" class="btn btn-chico btn-borde" data-f105="posponer">Posponer una semana</button>' : '') +
        (e.hayDato ? '<button type="button" class="btn btn-chico btn-principal" data-f105="archivar">Archivar ahora</button>' : '') + '</div>'
      : '<p class="nota">Para archivar o posponer, comuníquese con el <b>Admin general</b>.</p>';
    return '<div class="f105-uso ' + e.color + '" data-f105-uso="1" data-f10-uso="1">' +
      '<div class="f105-cab"><b>Capacidad de la base de datos</b><span class="f105-pct">' + (e.hayDato ? fmt(e.pct, 1) + ' %' : '—') + '</span></div>' +
      (e.hayDato ? '<div class="f105-barra" title="Se archiva desde el ' + fmt(e.activar, 0) + ' %"><i style="width:' + Math.min(Math.max(e.pct, 0), 100).toFixed(1) + '%"></i>' +
        '<s style="left:' + Math.min(Math.max(e.activar, 0), 100) + '%"></s></div>' : '') +
      lineas.map(l => '<p>' + l + '</p>').join('') + error +
      (nota.length ? '<p class="nota">' + nota.join(' · ') + '</p>' : '') + botones + '</div>';
  }

  let pintando = false;
  async function decorarInicio() {
    if (pintando || !Sesion.actual || App.actual() !== 'inicio' || [AG, ADM].indexOf(rol()) < 0) return;
    if ($('[data-f105-uso]')) return;
    const c = $('#contenido');
    if (!c || !c.firstElementChild) return;
    pintando = true;
    try {
      const e = await estadoUso();
      if ($('[data-f105-uso]') || App.actual() !== 'inicio') return;
      document.querySelectorAll('[data-f10-uso]').forEach(x => x.remove());   // el aviso anterior (Fase 10) lo reemplaza este
      c.firstElementChild.insertAdjacentHTML('afterend', htmlUso(e, rol() === AG));
    } finally { pintando = false; }
  }
  function repintar() { document.querySelectorAll('[data-f105-uso]').forEach(x => x.remove()); decorarInicio(); }

  async function llamarArchivo(tipo, textoCarga) {
    if (!navigator.onLine || (window.Red && Red.conectado === false)) { App.aviso('Necesita internet.', 'error'); return null; }
    App.cargando(textoCarga);
    try {
      const r = await Api.llamar('archivo', { tipo: tipo }, Sesion.actual.token, { segundos: 120 });
      estadoSrv = r;
      return r;
    } catch (err) {
      App.aviso(servidorViejo(err) && err.codigo !== 'SIN_PERMISO' ? 'Falta actualizar el servidor: Fase105.gs y la línea de Api.gs (Fase 10.5).' : (err.message || String(err)), 'error', 8);
      return null;
    } finally { App.cargando(null); }
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('[data-f105]');
    if (!b || !Sesion.actual) return;
    ev.preventDefault();
    const que = b.dataset.f105;
    if (rol() !== AG) return;
    if (que === 'estado') {
      if (await llamarArchivo('ESTADO', 'Midiendo la hoja…')) repintar();
    } else if (que === 'posponer') {
      const e = await estadoUso();
      if (!(await App.confirmar('Posponer el archivado', 'El archivado del domingo ' + fechaCorta(e.proximo) + ' pasa una semana más tarde. ' +
        'Se puede posponer ' + MAX_POSPONER + ' veces seguidas (van ' + e.posposiciones + ') y no con la hoja al ' + PCT_SIN_POSPONER + ' % o más.', 'Posponer'))) return;
      const r = await llamarArchivo('POSPONER', 'Posponiendo…');
      if (r) { App.aviso('Archivado pospuesto hasta el ' + fechaCorta(r.pospuesto_hasta), 'ok', 6); repintar(); Sync.programar(2); }
    } else if (que === 'archivar') {
      const e = await estadoUso();
      if (!(await App.confirmar('Archivar ahora', 'La hoja está al ' + fmt(e.pct, 1) + ' %. Se pasan a Drive los meses cerrados más viejos hasta bajar a ~' + fmt(e.objetivo, 0) +
        ' % (siempre quedan ' + e.meses_minimo + ' meses además del actual, y todo lo abierto). Antes se hace un respaldo. Tarda unos minutos: ' +
        'pida a todos que sincronicen antes de seguir.', 'Archivar'))) return;
      const r = await llamarArchivo('ARCHIVAR_AHORA', 'Programando el archivado…');
      if (r) { App.aviso(r.mensaje || 'El archivado empieza en 1–2 minutos.', 'ok', 10); repintar(); }
    }
  }, true);

  // ============================================================
  //  2) DESPUÉS DE ARCHIVAR: borrar lo archivado de este equipo (sin descargar todo)
  // ============================================================
  // Fecha de cada documento (igual que el servidor: F105_FECHA en Fase105.gs)
  const FECHAS = {
    VENTAS: ['fecha'], PAGOS_CLIENTES: ['fecha'], DEVOLUCIONES: ['fecha', 'creado_en'], COTIZACIONES: ['fecha'], COMPRAS: ['fecha'],
    AJUSTES: ['fecha'], PEDIDOS: ['fecha', 'creado_en'], TRASPASOS: ['fecha_envio', 'creado_en'], LISTAS_PRODUCTOS: ['creado_en'],
    CAJAS: ['apertura_en'], AUDITORIA: ['fecha'], SYNC_LOG: ['inicio_en'], HISTORIAL_CAMBIOS: ['creado_en'], ALERTAS: ['creado_en'],
    IMPORTACIONES: ['creado_en'], MOVIMIENTOS: ['fecha']
  };
  // Detalles: se borran junto con su documento (igual que F10_HIJOS en Fase10.gs)
  const HIJOS = [['VENTAS_DETALLE', 'venta_id', 'VENTAS'], ['VENTAS_PAGOS', 'venta_id', 'VENTAS'], ['COTIZACIONES_DETALLE', 'cotizacion_id', 'COTIZACIONES'],
    ['COMPRAS_DETALLE', 'compra_id', 'COMPRAS'], ['PAGOS_PROVEEDORES', 'compra_id', 'COMPRAS'], ['PAGOS_CLIENTES_DETALLE', 'pago_id', 'PAGOS_CLIENTES'],
    ['AJUSTES_DETALLE', 'ajuste_id', 'AJUSTES'], ['DEVOLUCIONES_DETALLE', 'devolucion_id', 'DEVOLUCIONES'], ['PEDIDOS_DETALLE', 'pedido_id', 'PEDIDOS'],
    ['TRASPASOS_DETALLE', 'traspaso_id', 'TRASPASOS'], ['LISTAS_PRODUCTOS_DETALLE', 'lista_id', 'LISTAS_PRODUCTOS'], ['CAJA_MOVIMIENTOS', 'caja_id', 'CAJAS']];
  const RESUMENES = ['RESUMEN_DIARIO', 'RESUMEN_VENDEDOR'];

  /**
   * Qué borrar de la base local. quedan = { TABLA: [ids con fecha < corte que siguen en la hoja] } (del servidor).
   * Una pestaña que el servidor no mandó NO se toca. Lo pendiente de enviar (salida) nunca se borra.
   * Devuelve { TABLA: [claves] }.
   */
  async function planLimpieza(L, corte, quedan) {
    const pend = new Set((await L.salida()).map(p => p.tabla + '|' + p.clave));
    const borrar = {}, borrados = {};
    for (const t of Object.keys(FECHAS)) {
      if (!quedan || !Array.isArray(quedan[t])) continue;
      const siguen = new Set(quedan[t].map(String));
      const ids = [];
      (await L.listar(t)).forEach(f => {
        const id = String(f.id == null ? '' : f.id);
        if (!id || pend.has(t + '|' + id) || siguen.has(id)) return;
        let d = '';
        for (const c of FECHAS[t]) { d = dia(f[c]); if (d) break; }
        if (d && d < corte) ids.push(id);
      });
      borrados[t] = new Set(ids);
      if (ids.length) borrar[t] = ids;
    }
    for (const [hijo, col, padre] of HIJOS) {
      const s = borrados[padre];
      if (!s || !s.size) continue;
      const ids = (await L.listar(hijo)).filter(f => f.id && s.has(String(f[col])) && !pend.has(hijo + '|' + String(f.id))).map(f => String(f.id));
      if (ids.length) borrar[hijo] = ids;
    }
    return borrar;
  }

  /** Borra las claves de la base local (una transacción). */
  async function borrarLocal(L, borrar) {
    const db = await L.base();
    let n = 0;
    await new Promise((ok, mal) => {
      const tx = db.transaction('datos', 'readwrite');
      const st = tx.objectStore('datos');
      Object.keys(borrar).forEach(t => borrar[t].forEach(id => { st.delete([t, String(id)]); n++; }));
      tx.oncomplete = () => ok();
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error || new Error('Operación cancelada'));
    });
    if (L.olvidar) L.olvidar();   // Fase 12.5
    return n;
  }

  /** Una vez por equipo: RESUMEN_DIARIO y RESUMEN_VENDEDOR completos (después llegan solos con cada sincronización). */
  async function traerResumen(L, corte) {
    if (GER.indexOf(rol()) < 0 || !corte) return false;
    if ((await L.meta('f105_resumen')) === 'OK') return false;
    const intento = Number(await L.meta('f105_resumen_intento')) || 0;
    if (Date.now() - intento < 6 * 3600000) return false;   // el servidor todavía no lo entrega: reintenta cada 6 horas
    await L.meta('f105_resumen_intento', Date.now());
    const b = await Api.llamar('bajar', { desde: '', tablas: RESUMENES }, Sesion.actual.token, { segundos: 180 });
    if (!b || !b.tablas || !Array.isArray(b.tablas.RESUMEN_DIARIO)) return false;   // falta la línea de Api.gs (Fase 10.5)
    const t = {};
    RESUMENES.forEach(k => { t[k] = b.tablas[k] || []; });
    await L.guardarDelServidor(t, true);
    await L.meta('f105_resumen', 'OK');
    return true;
  }

  async function limpiar(L) {
    const corte = await cfg('archivo_corte', '');
    if (!corte || (await L.meta('f105_corte')) === corte) return { hecho: false };
    let r;
    try {
      r = await Api.llamar('archivoQuedan', {}, Sesion.actual.token, { segundos: 180 });
    } catch (e) {
      if (!servidorViejo(e)) return { hecho: false, error: e };   // sin internet o servidor ocupado: se reintenta después
      // Servidor sin Fase105Equipos.gs: como en la Fase 10, se descarga todo una vez
      await L.meta('f105_corte', corte);
      App.aviso('Se archivaron meses en el servidor: actualizando los datos de este equipo…', 'info', 8);
      await Sync.ejecutar({ completo: true });
      return { hecho: true, completo: true };
    }
    const c2 = String((r && r.corte) || '');
    if (!c2) return { hecho: false };
    const borrar = await planLimpieza(L, c2, r.quedan || {});
    const n = await borrarLocal(L, borrar);
    await L.meta('f105_corte', c2);
    return { hecho: true, corte: c2, borrados: n, tablas: borrar };
  }

  let ocupado = false;
  async function revisarArchivo() {
    if (ocupado || !Sesion.actual || !Sesion.local || !window.Sync || Sync.corriendo) return null;
    if (!navigator.onLine || (window.Red && (Red.conectado === false || Red.manual))) return null;
    ocupado = true;
    try {
      const L = Sesion.local;
      const corte = await cfg('archivo_corte', '');
      let cambio = false;
      try { cambio = await traerResumen(L, corte); } catch (e) { console.warn('RESUMEN: ' + (e.message || e)); }
      const res = await limpiar(L);
      if (res.hecho && !res.completo && res.borrados) {
        App.aviso('Los meses antes del ' + fechaCorta(res.corte) + ' se archivaron en el servidor: este equipo liberó ' + fmt(res.borrados, 0) + ' registros.', 'info', 8);
      }
      if (cambio || (res.hecho && !res.completo)) window.dispatchEvent(new CustomEvent('datos-actualizados', { detail: { archivo: true } }));
      return res;
    } catch (e) {
      console.warn('Archivo: ' + (e.message || e));
      return null;
    } finally { ocupado = false; }
  }
  window.addEventListener('datos-actualizados', ev => {
    if (ev.detail && ev.detail.archivo) return;
    setTimeout(revisarArchivo, 1200);
    if (App.actual && App.actual() === 'inicio') setTimeout(repintar, 300);   // CONFIG nueva (uso de la hoja)
  });

  // ============================================================
  //  3) REPORTES: meses archivados
  // ============================================================
  const TODAS = T_.TODAS;
  const esTiempo = T_.esTiempo;

  // Parte 3: detalle traído de los archivos (js/fase105-consulta.js pone F10.archivo.cubre / puedeTraer)
  const rangoDe = rep => (rep.filtros || []).indexOf('dia') >= 0 && (rep.filtros || []).indexOf('periodo') < 0 ? [F.dia || hoy(), F.dia || hoy()] : F10.rango();
  const cubierto = (rep, r) => !!(F10.archivo && F10.archivo.cubre && F10.archivo.cubre(rep.id, r));
  const botonDetalle = rep => F10.archivo && F10.archivo.puedeTraer && F10.archivo.puedeTraer(rep.id)
    ? ' <button type="button" class="btn btn-chico btn-borde" data-f105-traer="' + esc(rep.id) + '">' + (rep.id === 'kardex' ? 'Ver meses archivados' : 'Traer detalle de los archivos') + '</button>' : '';

  async function avisoCorte(rep, doc) {
    const corte = await cfg('archivo_corte', '');
    if (!corte || !doc) return doc;
    const r = rangoDe(rep);
    if (r[0] >= corte) return doc;
    if (cubierto(rep, r)) {
      doc.avisos = [{ clase: 'msg-info', html: 'Incluye el <b>detalle traído de los archivos</b> de Drive (meses ' + esc((F10.archivo.meses || []).join(', ')) + '). ' +
        '<button type="button" class="btn btn-chico btn-borde" data-f105-quitar="1">Quitar detalle</button>' }].concat(doc.avisos || []);
      return doc;
    }
    doc.avisos = [{ clase: 'msg-info', html: 'Lo cerrado <b>antes del ' + esc(fechaCorta(corte)) + '</b> está archivado en Drive y no sale en este reporte ' +
      '(las deudas y los documentos que siguen abiertos sí).' + (rep.id === 'kardex' ? ' El saldo de esa fecha está en el movimiento <b>SALDO INICIAL</b>.' : '') + botonDetalle(rep) }]
      .concat(doc.avisos || []);
    return doc;
  }

  const etq = v => v && typeof v === 'object' ? String(v.t == null ? '' : v.t) : String(v == null ? '' : v);
  const K = (doc, t) => doc.kpis.find(k => String(k.t).trim() === t);

  /**
   * Mezcla filas archivadas en la tabla agrupada. iEtq = columna de la etiqueta. Las columnas numéricas se suman;
   * las de % se recalculan después. Tiempo: lo archivado va ANTES (es más viejo); lo demás se ordena por iOrden.
   */
  function mezclarFilas(sec, nuevas, iEtq, tiempo, iOrden) {
    const idx = new Map(sec.filas.map((f, i) => [etq(f[iEtq]), i]));
    const antes = [];
    nuevas.forEach(f => {
      const i = idx.get(etq(f[iEtq]));
      if (i == null) { antes.push(f); return; }
      const fila = sec.filas[i];
      sec.cols.forEach((c, j) => { if ((c.k === 'num' || c.k === 'bs') && typeof f[j] === 'number') fila[j] = r2(num(fila[j]) + f[j]); });
    });
    sec.filas = tiempo ? antes.concat(sec.filas) : sec.filas.concat(antes).sort((a, b) => num(b[iOrden]) - num(a[iOrden]));
  }

  /** Acumula filas de RESUMEN por la clave de \"Ver por\". */
  function agrupar(lista, claveFn, sumar) {
    const m = new Map();
    lista.forEach(x => {
      const k = claveFn(x);
      if (!k) return;
      const g = m.get(k[0]) || { k: k[0], etq: k[1], cod: k[2] || '', sub: k[3] || '', a: {} };
      sumar(g.a, x);
      m.set(k[0], g);
    });
    return m;
  }

  async function conResumen(rep, al, orig) {
    const corte = await cfg('archivo_corte', '');
    const r = F10.rango();
    if (!corte || r[0] >= corte) return orig(rep, al);
    if (cubierto(rep, r)) return avisoCorte(rep, await orig(rep, al));   // parte 3: con el detalle de los archivos, el reporte normal
    const usar =GER.indexOf(rol()) >= 0 && ((await Sesion.local.contar('RESUMEN_VENDEDOR')) > 0 || (await Sesion.local.contar('RESUMEN_DIARIO')) > 0);
    if (!usar) {
      const d = await orig(rep, al);
      await avisoCorte(rep, d);
      d.avisos = d.avisos || [];
      if (GER.indexOf(rol()) >= 0) d.avisos.unshift({ clase: 'msg-aviso', html: 'Este equipo todavía no tiene el <b>resumen de los meses archivados</b>. Sincronice con internet (y revise que el servidor tenga la Fase 10.5).' });
      return d;
    }
    const ganancias = rep.id === 'ganancias';
    const tipo = T_.agruparDe(rep, ganancias ? 'MES' : 'DIA');
    const vend = rol() === VEN ? yo() : (F.vendedor || '');
    const vivo = r[1] >= corte;
    const rVivo = vivo ? [corte, r[1]] : ['0001-01-01', '0001-01-01'];
    const rArch = [r[0], vivo ? sumarDias(corte, -1) : r[1]];

    // ----- Parte viva: el reporte de siempre, desde la fecha de corte -----
    const guarda = { periodo: F.periodo, desde: F.desde, hasta: F.hasta };
    let doc;
    try {
      F.periodo = 'PERSONAL'; F.desde = rVivo[0]; F.hasta = rVivo[1];
      doc = await orig(rep, al);
    } finally { Object.assign(F, guarda); }
    const txtVivo = T_.textoRango(rVivo);
    doc.sub = T_.textoRango(r) + (String(doc.sub || '').indexOf(txtVivo) === 0 ? String(doc.sub).slice(txtVivo.length) : '');
    doc.avisos = doc.avisos || [];

    // ----- Parte archivada: RESUMEN_* -----
    const deSuc = x => al.ids.has(String(x.sucursal_id));
    const enA = x => { const d = dia(x.fecha); return d >= rArch[0] && d <= rArch[1]; };
    const RV = await Datos.listar('RESUMEN_VENDEDOR', x => deSuc(x) && enA(x) && (!vend || mismo(x.vendedor_id, vend)));
    const RD = vend ? [] : await Datos.listar('RESUMEN_DIARIO', x => deSuc(x) && enA(x));
    const nomUsu = await F7.util.nombresUsuarios();
    const c = await Catalogo.cargar();
    const clave = x => {
      if (esTiempo(tipo)) { const k = T_.claveTiempo(tipo, x.fecha); return [k, T_.etiquetaTiempo(tipo, k)]; }
      if (tipo === 'SUCURSAL') return [String(x.sucursal_id), al.nomSuc(x.sucursal_id) + (F.empresaId === TODAS ? ' · ' + al.nomEmp(al.empDeSuc(x.sucursal_id)) : '')];
      if (tipo === 'EMPRESA') { const e = al.empDeSuc(x.sucursal_id); return [String(e), al.nomEmp(e)]; }
      if (tipo === 'VENDEDOR') return [String(x.vendedor_id || ''), nomUsu(x.vendedor_id) || '—'];
      const p = x.producto_id ? c.porId.get(String(x.producto_id)) : null;
      if (tipo === 'CATEGORIA') return p ? [String(p.categoria_id || ''), c.rutaCategoria(p.categoria_id) || 'Sin categoría'] : ['__LIBRE', 'Productos no registrados'];
      if (tipo === 'MARCA') return p ? [String(p.marca_id || ''), c.nombreMarca(p.marca_id) || 'Sin marca'] : ['__LIBRE', 'Productos no registrados'];
      if (tipo === 'PRODUCTO') return p ? [String(p.id), p.nombre, p.codigo, c.nombreMarca(p.marca_id)] : ['__LIBRE', 'Productos no registrados', '', 'No registrado'];
      return null;
    };
    const porVendedor = ['DIA', 'SEMANA', 'MES', 'ANIO', 'SUCURSAL', 'EMPRESA', 'VENDEDOR'];
    const porProducto = ['DIA', 'SEMANA', 'MES', 'ANIO', 'SUCURSAL', 'EMPRESA', 'PRODUCTO', 'CATEGORIA', 'MARCA'];
    const txtCorte = esc(fechaCorta(corte));
    doc.avisos.unshift({ clase: 'msg-info', html: '<b>Incluye meses archivados.</b> Lo anterior al ' + txtCorte + ' sale del <b>resumen diario</b> guardado al archivar ' +
      '(las notas de esos días ya no se listan una por una).' + (ganancias ? '' : ' En esos meses, "A crédito" es el total de las notas a crédito.') + botonDetalle(rep) });
    const sec0 = doc.secciones[0];
    const NOMBRE_VER = { CLIENTE: 'cliente', METODO: 'método de pago', MENOS: 'producto (menos vendidos)', PRODUCTO: 'producto', CATEGORIA: 'categoría',
      MARCA: 'marca', VENDEDOR: 'vendedor', SUCURSAL: 'sucursal', EMPRESA: 'empresa' };
    const noSoporta = () => doc.avisos.unshift({ clase: 'msg-aviso', html: 'Por <b>' + esc(NOMBRE_VER[tipo] || String(tipo).toLowerCase()) +
      (vend && ['PRODUCTO', 'CATEGORIA', 'MARCA'].indexOf(tipo) >= 0 ? ' de un vendedor' : '') + '</b> no hay detalle de los meses archivados: la tabla muestra solo desde el ' + txtCorte + '. Las cifras de arriba sí incluyen todo el periodo.' });
    const notasSec = doc.secciones.find(s => /^Notas de venta/.test(s.titulo));
    if (notasSec) notasSec.nota = 'Solo desde el ' + fechaCorta(corte) + ' (lo anterior está archivado).';
    if (!vivo && sec0 && esTiempo(tipo)) sec0.filas = [];

    if (!ganancias) {
      // ===== VENTAS =====
      const A = { n: 0, v: 0, contado: 0, credito: 0, desc: 0, dev: 0, pend: 0 };
      RV.forEach(x => { A.n += num(x.notas); A.v += num(x.vendido); A.contado += num(x.contado); A.credito += num(x.credito); A.desc += num(x.descuentos); });
      RD.forEach(x => { A.dev += num(x.devuelto); });
      // Pendiente de cobro de esos meses: las notas a crédito con saldo siguen en el equipo (no se archivan)
      const ab = await F7.abonosPorVenta();
      const pendDe = new Map();
      (await Datos.listar('VENTAS', v => deSuc(v) && v.tipo_venta === 'CREDITO' && v.estado !== 'ANULADO' && v.estado !== 'POR_COBRAR' && enA(v) &&
        (!vend || mismo(v.creado_por, vend)))).forEach(v => {
        const s = Math.max(F7.saldoVenta(v, ab), 0);
        if (s <= 0.005) return;
        A.pend += s;
        const k = clave({ fecha: v.fecha, sucursal_id: v.sucursal_id, vendedor_id: v.creado_por });
        if (k) pendDe.set(k[0], (pendDe.get(k[0]) || 0) + s);
      });
      // KPIs
      const kTot = K(doc, 'Total vendido'), kCob = K(doc, 'Cobrado al momento'), kCred = K(doc, 'Vendido a crédito');
      const kAb = K(doc, 'de eso ya abonado'), kPend = K(doc, 'pendiente de cobro');
      const notasVivas = parseInt(String((kTot && kTot.sub) || '0'), 10) || 0;
      const total = r2(num(kTot && kTot.v) + A.v), notas = notasVivas + A.n;
      if (kTot) { kTot.v = total; kTot.sub = notas + ' nota(s)'; }
      if (kCob) kCob.v = r2(num(kCob.v) + A.contado);
      const credito = r2(num(kCred && kCred.v) + A.credito), pend = r2(num(kPend && kPend.v) + A.pend);
      if (kCred) { kCred.v = credito; kCred.sub = 'incluye meses archivados'; }
      if (kPend) { kPend.v = pend; kPend.clase = pend > 0 ? 'amarilla' : ''; }
      if (kAb) kAb.v = r2(credito - pend);
      const kDev = K(doc, 'Devoluciones');
      if (A.dev > 0.004) {
        if (kDev) {
          kDev.v = r2(num(kDev.v) - A.dev);
          const kNet = K(doc, 'Ventas netas');
          if (kNet) kNet.v = r2(total + kDev.v);
        } else {
          const i = doc.kpis.findIndex(k => String(k.t).trim() === 'Descuentos dados');
          doc.kpis.splice(i < 0 ? doc.kpis.length : i, 0, { t: 'Devoluciones', v: -r2(A.dev), tipo: 'bs', sub: 'de los meses archivados' }, { t: 'Ventas netas', v: r2(total - A.dev), tipo: 'bs' });
        }
      } else if (kDev) { const kNet = K(doc, 'Ventas netas'); if (kNet) kNet.v = r2(total + kDev.v); }
      const kDesc = K(doc, 'Descuentos dados'), kProm = K(doc, 'Venta promedio por nota');
      if (kDesc) kDesc.v = r2(num(kDesc.v) + A.desc);
      if (kProm) kProm.v = notas ? r2(total / notas) : 0;
      // Tabla agrupada
      const prodTipo = ['PRODUCTO', 'CATEGORIA', 'MARCA'].indexOf(tipo) >= 0;
      const fuente = prodTipo ? (vend ? null : RD) : (porVendedor.indexOf(tipo) >= 0 ? RV : null);
      if (!fuente || !sec0) { noSoporta(); return doc; }
      if (!prodTipo) {
        const g = agrupar(RV, clave, (a, x) => { a.n = (a.n || 0) + num(x.notas); a.v = (a.v || 0) + num(x.vendido); a.co = (a.co || 0) + num(x.contado); a.cr = (a.cr || 0) + num(x.credito); });
        pendDe.forEach((s, k) => { if (!g.has(k)) return; g.get(k).a.pe = (g.get(k).a.pe || 0) + s; });
        let filas = Array.from(g.values());
        if (esTiempo(tipo)) {
          const acc = T_.acumulador({ n: 0, v: 0, co: 0, cr: 0, pe: 0 });
          filas.forEach(f => Object.assign(acc.get(f.k, f.etq), f.a));
          filas = T_.ordenar(acc, tipo, rArch, 'v').map(f => ({ k: f.k, etq: f.etq, a: f }));
        }
        mezclarFilas(sec0, filas.map(f => [f.etq, f.a.n || 0, r2(f.a.v || 0), r2(f.a.co || 0), r2(f.a.cr || 0), r2(f.a.pe || 0), 0]), 0, esTiempo(tipo), 2);
        sec0.filas.forEach(f => { f[6] = total ? r2(num(f[2]) / total * 100) : 0; });
        sec0.totales = ['TOTAL', notas, total, kCob ? kCob.v : 0, credito, pend, 100];
        doc.grafico = { titulo: doc.grafico ? doc.grafico.titulo : 'Vendido (Bs)', tipo: 'bs', datos: (esTiempo(tipo) ? sec0.filas : sec0.filas.slice(0, 12)).map(f => ({ e: etq(f[0]), v: num(f[2]) })) };
      } else {
        const prod = tipo === 'PRODUCTO';
        const g = agrupar(RD, clave, (a, x) => { a.u = (a.u || 0) + num(x.unidades); a.v = (a.v || 0) + num(x.vendido); });
        const nuevas = Array.from(g.values()).filter(f => (f.a.u || 0) || (f.a.v || 0))
          .map(f => (prod ? [f.cod] : []).concat([prod ? { t: f.etq, sub: f.sub } : f.etq, Math.round((f.a.u || 0) * 1000) / 1000, r2(f.a.v || 0), 0]));
        const iE = prod ? 1 : 0;
        mezclarFilas(sec0, nuevas, iE, false, iE + 2);
        const sumV = r2(sec0.filas.reduce((s, f) => s + num(f[iE + 2]), 0)), sumU = Math.round(sec0.filas.reduce((s, f) => s + num(f[iE + 1]), 0) * 1000) / 1000;
        sec0.filas.forEach(f => { f[iE + 3] = total ? r2(num(f[iE + 2]) / total * 100) : 0; });
        sec0.totales = (prod ? ['TOTAL'] : []).concat([prod ? sec0.filas.length + ' producto(s)' : 'TOTAL', sumU, sumV, 100]);
        doc.grafico = { titulo: doc.grafico ? doc.grafico.titulo : 'Vendido (Bs)', tipo: 'bs', datos: sec0.filas.slice(0, 12).map(f => ({ e: etq(f[iE]), v: num(f[iE + 2]) })) };
      }
      return doc;
    }

    // ===== GANANCIAS =====
    const deRV = !!vend || tipo === 'VENDEDOR';
    const sumar = (a, x) => {
      if (deRV) { a.vcc = (a.vcc || 0) + num(x.vendido_con_costo); a.c = (a.c || 0) + num(x.costo); a.sin = (a.sin || 0) + Math.max(num(x.vendido) - num(x.vendido_con_costo), 0); return; }
      a.vcc = (a.vcc || 0) + num(x.vendido_con_costo); a.c = (a.c || 0) + num(x.costo); a.sin = (a.sin || 0) + num(x.sin_costo);
      a.dcc = (a.dcc || 0) + num(x.devuelto_con_costo); a.dev = (a.dev || 0) + num(x.devuelto); a.cds = (a.cds || 0) + num(x.costo_devuelto_stock);
      a.per = (a.per || 0) + num(x.perdida_mal_estado);
    };
    const A = {};
    (deRV ? RV : RD).forEach(x => sumar(A, x));
    ['vcc', 'c', 'sin', 'dcc', 'dev', 'cds', 'per'].forEach(k => { A[k] = A[k] || 0; });
    const kV = K(doc, 'Vendido con costo conocido'), kD = K(doc, 'Devoluciones'), kN = K(doc, 'Ventas netas'), kC = K(doc, 'Costo de lo vendido');
    const kG = K(doc, 'GANANCIA BRUTA'), kS = K(doc, 'Ventas sin costo registrado'), kM = K(doc, 'Mercadería en mal estado (al costo)');
    const vendCon = r2(num(kV && kV.v) + A.vcc), devCon = r2(-num(kD && kD.v) + A.dcc);
    const netoCon = r2(vendCon - devCon), costoNeto = r2(-num(kC && kC.v) + A.c - A.cds), gan = r2(netoCon - costoNeto);
    const margen = netoCon > 0 ? Math.round(gan / netoCon * 1000) / 10 : 0;
    const sinNeto = r2(num(kS && kS.v) + A.sin - (A.dev - A.dcc));
    if (kV) kV.v = vendCon;
    if (kD) kD.v = -devCon;
    if (kN) kN.v = netoCon;
    if (kC) kC.v = -costoNeto;
    if (kG) { kG.v = gan; kG.clase = gan < 0 ? 'roja' : 'verde grande'; kG.sub = margen + ' % sobre lo vendido'; }
    if (kS) { kS.v = sinNeto; kS.clase = sinNeto > 0 ? 'amarilla' : ''; }
    if (kM) { kM.v = r2(num(kM.v) + A.per); kM.clase = kM.v > 0 ? 'roja' : ''; }
    if (deRV) doc.avisos.unshift({ clase: 'msg-info', html: 'Por vendedor, los meses archivados no restan las devoluciones (el resumen por vendedor no las tiene).' });
    const soporta = deRV ? porVendedor.indexOf(tipo) >= 0 : porProducto.indexOf(tipo) >= 0;
    if (!soporta || !sec0) { noSoporta(); return doc; }
    const prod = tipo === 'PRODUCTO';
    let grupos = Array.from(agrupar(deRV ? RV : RD, clave, sumar).values());
    if (esTiempo(tipo)) {
      const acc = T_.acumulador({ a: null });
      grupos.forEach(gr => { acc.get(gr.k, gr.etq).a = gr.a; });
      grupos = T_.ordenar(acc, tipo, rArch, 'k').map(f => ({ k: f.k, etq: f.etq, cod: '', a: f.a || {} }));
    }
    const nuevas = grupos.map(gr => {
      const a = gr.a;
      const v = r2((a.vcc || 0) - (a.dcc || 0)), co = r2((a.c || 0) - (a.cds || 0));
      return (prod ? [gr.cod] : []).concat([gr.etq, v, co, r2(v - co), 0, r2(a.sin || 0)]);
    }).filter(f => esTiempo(tipo) || f.slice(prod ? 2 : 1).some(x => Math.abs(num(x)) > 0.004));
    const iE = prod ? 1 : 0;
    mezclarFilas(sec0, nuevas, iE, esTiempo(tipo), iE + 1);
    sec0.filas.forEach(f => { const v = num(f[iE + 1]), co = num(f[iE + 2]); f[iE + 3] = r2(v - co); f[iE + 4] = v > 0 ? Math.round((v - co) / v * 1000) / 10 : 0; });
    sec0.totales = (prod ? ['TOTAL'] : []).concat([prod ? sec0.filas.length + ' producto(s)' : 'TOTAL', netoCon, costoNeto, gan, margen, sinNeto]);
    doc.grafico = { titulo: doc.grafico ? doc.grafico.titulo : 'Ganancia (Bs)', tipo: 'bs', datos: (esTiempo(tipo) ? sec0.filas : sec0.filas.slice(0, 12)).map(f => ({ e: etq(f[iE]), v: num(f[iE + 3]) })) };
    return doc;
  }

  function envolver(rep) {
    if (!rep || rep._f105) return;
    rep._f105 = true;
    const orig = rep.fn;
    const f = rep.filtros || [];
    if (rep.id === 'ventas' || rep.id === 'ganancias') rep.fn = (r, al) => conResumen(r, al, orig);
    else if (f.indexOf('periodo') >= 0 || f.indexOf('dia') >= 0) rep.fn = async (r, al) => avisoCorte(r, await orig(r, al));
  }
  F10.REPORTES.forEach(envolver);
  const registrarAntes = F10.registrar;
  F10.registrar = r => { envolver(r); return registrarAntes(r); };

  // ---------- Catálogo de Reportes: meses archivados (enlaces a Drive) ----------
  async function decorarReportes() {
    if (!Sesion.actual || App.actual() !== 'reportes' || /[?&]r=/.test(location.hash) || GER.indexOf(rol()) < 0 || $('[data-f105-meses]')) return;
    const ult = Array.from(document.querySelectorAll('.f10-grupo')).pop();
    if (!ult) return;
    let lista = [];
    try { lista = JSON.parse(await cfg('archivo_meses', '[]') || '[]'); } catch (e) { lista = []; }
    const corte = await cfg('archivo_corte', '');
    if (!lista.length || $('[data-f105-meses]')) return;
    const nom = m => MESES[Number(String(m).slice(5, 7)) - 1] + ' ' + String(m).slice(0, 4);
    ult.insertAdjacentHTML('afterend', '<section class="f10-grupo" data-f105-meses="1"><h2>' + App.ico('file') + 'Meses archivados</h2><p class="nota">' +
      (corte ? 'Lo cerrado antes del <b>' + esc(fechaCorta(corte)) + '</b> está en Drive. ' : '') + 'Ventas y Ganancias de esos meses salen del resumen diario. ' +
      'Los archivos se abren en Google Sheets (necesita internet y permiso del Admin general).</p><div class="acciones-fila">' +
      lista.slice().sort((a, b) => String(b.mes).localeCompare(String(a.mes))).map(x => '<a class="btn btn-borde" target="_blank" rel="noopener" href="' + esc(x.url) + '">' +
        esc(nom(x.mes)) + '</a>').join('') + '</div></section>');
  }

  let espera = null;
  new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => { decorarInicio(); decorarReportes(); }, 90); })
    .observe(document.documentElement, { childList: true, subtree: true });

  F10.archivo = { cfg: cfg, estadoUso: estadoUso, htmlUso: htmlUso, revisarArchivo: revisarArchivo, planLimpieza: planLimpieza, borrarLocal: borrarLocal,
    traerResumen: traerResumen, limpiar: limpiar, conResumen: conResumen, mezclarFilas: mezclarFilas, repintar: repintar };
})();
