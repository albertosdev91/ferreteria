/**
 * ============================================================
 *  FASE 10.6 — PRODUCTOS SIN VENTAS · STOCK DE OTRAS EMPRESAS · LISTAS CON IMAGEN Y STOCK
 * ============================================================
 *  Va al FINAL de index.html (después de js/fase105-consulta.js). Necesita 3 cambios chicos en js/fase5-productos.js.
 *
 *  1) Productos de la sucursal → "Mostrar":
 *     - "Sin ventas en un periodo": productos asignados que NO vendieron nada en los últimos N días (30 a 365, normal 90).
 *     - "Pocas ventas en un periodo": vendieron algo, pero menos de X unidades (usted escribe X).
 *     Ventas = movimientos VENTA de la sucursal (menos anuladas y devoluciones). Meses archivados: RESUMEN_DIARIO (gerencia).
 *     No cuentan los productos asignados dentro del periodo (son nuevos). Casilla "Solo con stock" (normal: marcada).
 *     Tarjeta "Sin ventas (N días)" arriba, junto a las otras.
 *  2) Productos de la sucursal → "Stock de otras empresas" (necesita internet y Fase106.gs en el servidor):
 *     - ADMINISTRADOR: solo si el Administrador general le dio el permiso. Ve todas las OTRAS empresas:
 *       stock (grande), cajas cerradas y precio de caja cerrada (total y por unidad). Nunca costos.
 *     - ADMIN_GENERAL: ve todas y tiene el botón "Permisos" para darlo o quitarlo a cada Administrador.
 *  3) Listas de productos (editor): el buscador busca en TODO el catálogo general; cada producto con imagen, marca
 *     (con sus colores) y el stock de cada sucursal de la empresa (los que tienen stock, resaltados y primero).
 *     Filtros: sucursal, "Solo con stock" y empresa (solo Administrador general). Las tablas de la lista
 *     (sugeridos, productos agregados y "ver lista") muestran imagen y marca.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.Catalogo || !window.F6 || !F6.util) { console.warn('fase106.js necesita fase5-productos.js y fase6 antes.'); return; }

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, CON = R.CON;
  const X = F6.util;
  const txt = X.txt, n0 = X.n0, red = X.red, fmt = X.fmt, norm = X.norm, mismo = X.mismo, activo = X.activo, hoy = X.hoy, sumarDias = X.sumarDias,
    fechaCorta = X.fechaCorta, lista = X.lista;
  const esc = U.esc, bs = v => U.bs(v), ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && String(Sesion.actual.usuario_id);
  const esAG = () => rol() === AG;
  const dia = v => String(v || '').slice(0, 10);
  const GER = [AG, ADM, CON];
  const VISTAS_MOV = ['SIN_MOV', 'POCO_MOV'];
  const leerLS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const ponerLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  async function cfg(k, d) { try { return await Datos.config(k, d); } catch (e) { return d; } }
  const sinRed = () => !navigator.onLine;
  const marcaHtml = (c, p) => { const n = c.nombreMarca(p.marca_id); return n ? '<span class="bp-marca">' + esc(n) + '</span>' : ''; };
  const mini = (c, p, clase) => '<span class="mini' + (clase ? ' ' + clase : '') + '"><img src="' + esc(Catalogo.imagen(p, c)) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' +
    esc(Catalogo.SIN_IMAGEN) + '\'"></span>';
  /** "2 cajas de 100 + 40 u" (o '' si no tiene unidades por caja). */
  function enCajas(u, p) {
    const upc = n0(p && p.unidades_por_caja);
    if (!(upc > 1) || !(u > 0)) return '';
    const cj = Math.floor(u / upc), r = red(u - cj * upc, 3);
    return cj ? fmt(cj) + (cj === 1 ? ' caja' : ' cajas') + ' de ' + fmt(upc) + (r ? ' + ' + fmt(r) + ' ' + String(p.unidad || 'u').toLowerCase() : '')
      : 'menos de 1 caja de ' + fmt(upc);
  }
  /** Precio de caja cerrada: en la hoja es el TOTAL de la caja (sin unidades por caja: precio por unidad). */
  function precioCaja(pc, p) {
    pc = n0(pc);
    if (!(pc > 0)) return '<span class="suave">Sin precio de caja</span>';
    const upc = n0(p && p.unidades_por_caja);
    return upc > 1 ? esc(Catalogo.textoEmpaque('Caja', upc, p)) + ': <b>' + bs(pc) + '</b> = <b>' + bs(red(pc / upc, 2)) + '</b> c/u' : 'Caja cerrada: <b>' + bs(pc) + '</b> c/u';
  }
  async function errorApi(e) {
    if (e && e.codigo === 'SESION_INVALIDA') { try { await Sesion.marcarSesionVencida(); window.dispatchEvent(new CustomEvent('sync-estado')); } catch (x) { /* nada */ } }
    if (e && (e.codigo === 'ACCION' || /desconocid/i.test(e.message || ''))) return 'El servidor todavía no tiene la Fase 10.6: pegue Fase106.gs, agregue la línea en Api.gs y haga una nueva versión.';
    return (e && e.message) || String(e);
  }

  // ---------- Estilos de esta fase ----------
  (function estilos() {
    const css = '.f106-mov-barra{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end;margin:-4px 0 12px;padding:10px 12px;border-radius:10px;background:var(--fondo2,#f4f5f9);border:1px solid var(--borde,#e3e5ec)}' +
      '.f106-mov-barra .campo{margin:0;min-width:120px}.f106-mov-barra .nota{margin:0;flex:1 1 260px}' +
      '.etiqueta.f106-mov{background:#fde7e7;color:#a12222;border-color:#f5c2c2}.etiqueta.f106-poco{background:#fff4dc;color:#8a5a00;border-color:#f3d79a}' +
      '.f106-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}' +
      '.f106-card{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:12px;border:1px solid var(--borde,#e3e5ec);background:var(--tarjeta,#fff)}' +
      '.f106-card.con{border-color:#38a169;box-shadow:inset 4px 0 0 #38a169}.f106-card.sin{opacity:.78}' +
      '.f106-card .f106-top{display:flex;gap:10px;align-items:flex-start}.f106-card .f106-top .mini{flex:0 0 56px;width:56px;height:56px}' +
      '.f106-card .f106-top b{display:block;line-height:1.25}.f106-card small{display:block;color:var(--suave,#6b708a)}' +
      '.f106-stock{display:flex;align-items:baseline;gap:8px;padding:6px 10px;border-radius:10px;background:#eaf7ef;color:#1d6b3a}' +
      '.f106-stock b{font-size:28px;line-height:1}.f106-stock.cero{background:#fdeaea;color:#a12222}.f106-stock small{color:inherit;opacity:.9}' +
      '.f106-suc{font-size:12.5px;padding:4px 0;border-top:1px dashed var(--borde,#e3e5ec)}.f106-suc b{font-size:13px}' +
      '.f106-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.f106-chip{font-size:11.5px;padding:2px 7px;border-radius:99px;background:#eef0f5;color:#5a5f78;white-space:nowrap}' +
      '.f106-chip.si{background:#d9f2e3;color:#17663a;font-weight:700}.f106-chip.cero{background:#fdeaea;color:#a12222}' +
      '.bp-tarjeta.f106-con{border-color:#38a169;box-shadow:inset 4px 0 0 #38a169}.bp-tarjeta .mini{flex:0 0 44px;width:44px;height:44px}' +
      '.bp-tarjeta.f106-bt{display:flex;gap:8px;align-items:flex-start;text-align:left}' +
      '.f106-lfiltros{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end;margin:4px 0 6px}.f106-lfiltros .campo{margin:0;min-width:150px}' +
      '.f106-dec{display:flex;gap:8px;align-items:center}.f106-dec .mini{flex:0 0 36px;width:36px;height:36px}.f106-dec>span{min-width:0}' +
      '.f106-dec .bp-marca{margin-left:4px}.f106-perm .dest-empresa{margin-top:8px}';
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  })();

  // ============================================================
  //  1) SIN VENTAS / POCAS VENTAS (Productos de la sucursal)
  // ============================================================
  const OPC_MOV = 'f106_mov';
  const DIAS = [[30, '30 días'], [60, '60 días'], [90, '90 días (3 meses)'], [120, '120 días'], [180, '180 días (6 meses)'], [365, '365 días (1 año)']];
  const mov = Object.assign({ dias: 90, n: 5, conStock: true }, leerLS(OPC_MOV, {}));
  let cacheVentas = new Map();
  window.addEventListener('datos-actualizados', () => { cacheVentas = new Map(); });
  window.addEventListener('pendientes-cambiaron', () => { cacheVentas = new Map(); });

  /**
   * Unidades vendidas por producto en una sucursal en los últimos `dias` días (hasta hoy).
   * { mapa: Map producto_id → { u, ultima }, desde, corte, incompleto }
   */
  async function ventasSucursal(sucId, dias) {
    const k = sucId + '|' + dias + '|' + hoy();
    if (cacheVentas.has(k)) return cacheVentas.get(k);
    const desde = sumarDias(hoy(), -(dias - 1));
    const corte = txt(await cfg('archivo_corte', ''));
    const antesDelCorte = !!corte && desde < corte;
    let resumen = [];
    if (antesDelCorte && GER.indexOf(rol()) >= 0) resumen = await Datos.listar('RESUMEN_DIARIO', x => mismo(x.sucursal_id, sucId) && dia(x.fecha) >= desde && dia(x.fecha) < corte);
    const conResumen = antesDelCorte && resumen.length > 0;
    const desdeVivo = conResumen ? corte : desde;
    const mapa = new Map();
    const g = id => { id = String(id); if (!mapa.has(id)) mapa.set(id, { u: 0, ultima: '' }); return mapa.get(id); };
    const movs = await Datos.listar('MOVIMIENTOS', m => mismo(m.sucursal_id, sucId) && ['VENTA', 'DEVOLUCION_CLIENTE', 'ANULACION'].indexOf(m.tipo) >= 0);
    const base = new Map();     // movimientos VENTA / DEVOLUCION_CLIENTE (para saber qué anula cada ANULACION)
    movs.forEach(m => { if (m.tipo !== 'ANULACION') base.set(String(m.id), m); });
    const anuladas = new Set();
    movs.forEach(m => {
      if (m.tipo !== 'ANULACION') return;
      const o = base.get(String(m.anula_movimiento_id));
      if (!o) return;
      anuladas.add(String(o.id));
      if (dia(o.fecha || o.creado_en) >= desdeVivo) g(o.producto_id).u -= Number(m.cantidad) || 0;
    });
    base.forEach(m => {
      const d = dia(m.fecha || m.creado_en);
      const x = g(m.producto_id);
      if (d >= desdeVivo) x.u -= Number(m.cantidad) || 0;            // VENTA es negativa → suma; devolución positiva → resta
      if (m.tipo === 'VENTA' && !anuladas.has(String(m.id)) && d > x.ultima) x.ultima = d;
    });
    resumen.forEach(r => {
      if (!r.producto_id) return;
      const x = g(r.producto_id);
      x.u += n0(r.unidades);
      if (n0(r.unidades) > 0 && dia(r.fecha) > x.ultima) x.ultima = dia(r.fecha);
    });
    mapa.forEach(x => { x.u = red(x.u, 3); });
    const res = { mapa: mapa, desde: desde, corte: corte, incompleto: antesDelCorte && !conResumen };
    cacheVentas.set(k, res);
    return res;
  }

  /** ¿Qué productos (items de Productos de la sucursal) entran en la vista? */
  function clasificar(items, v) {
    const sin = [], poco = [];
    items.forEach(i => {
      if (!i.activo || !activo(i.p)) return;
      if (mov.conStock && !(i.stock > 0)) return;
      if (dia(i.ps.creado_en) && dia(i.ps.creado_en) > v.desde) return;          // asignado dentro del periodo: es nuevo
      const x = v.mapa.get(String(i.p.id)) || { u: 0, ultima: '' };
      i.f106 = { u: x.u, ultima: x.ultima, dias: mov.dias };
      if (!(x.u > 0)) sin.push(i);
      else if (x.u < mov.n) poco.push(i);
    });
    return { SIN_MOV: sin, POCO_MOV: poco };
  }

  const ps = { suc: null, vista: '', cuenta: null, incompleto: false, corte: '' };

  /**
   * La llama js/fase5-productos.js (pantalla Productos de la sucursal) cada vez que pinta la lista.
   * Con las vistas SIN_MOV / POCO_MOV filtra; con las demás devuelve lo mismo y solo cuenta para la tarjeta.
   */
  async function filtrarPS(vista, vistaId, suc, items) {
    ps.suc = suc; ps.vista = vistaId;
    const calc = async () => {
      const v = await ventasSucursal(suc.id, mov.dias);
      ps.incompleto = v.incompleto; ps.corte = v.corte;
      const r = clasificar(items || vista, v);
      ps.cuenta = r.SIN_MOV.length;
      return r;
    };
    if (VISTAS_MOV.indexOf(vistaId) < 0) {
      calc().then(() => programar()).catch(e => console.warn('F106', e));
      return vista;
    }
    const r = await calc();
    const ids = new Set(vista.map(i => String(i.p.id)));
    const costo = i => Math.max(i.stock, 0) * n0(i.ps.costo_promedio);
    const out = r[vistaId].filter(i => ids.has(String(i.p.id))).sort((a, b) => costo(b) - costo(a) || b.stock - a.stock || txt(a.p.nombre).localeCompare(txt(b.p.nombre), 'es'));
    programar();
    return out;
  }
  function etiqueta(i) {
    const x = i.f106;
    if (!x || VISTAS_MOV.indexOf(ps.vista) < 0) return '';
    const ult = x.ultima ? 'Última venta: ' + fechaCorta(x.ultima) : 'Sin ventas registradas en el equipo';
    return x.u > 0 ? ' <span class="etiqueta f106-poco" title="' + esc(ult) + '">Vendió ' + fmt(x.u) + ' en ' + x.dias + ' días</span>'
      : ' <span class="etiqueta f106-mov" title="' + esc(ult) + '">Sin ventas en ' + x.dias + ' días</span>' + (x.ultima ? ' <small class="suave">última ' + esc(fechaCorta(x.ultima)) + '</small>' : '');
  }

  function pintarPS() {
    if (App.actual() !== 'productos-sucursal') return;
    const sel = $('#psVista');
    if (!sel) return;
    const raiz = $('#psLista') ? $('#psLista').parentNode : null;
    // Barra de opciones (solo con las dos vistas nuevas)
    const filtros = sel.closest('.filtros');
    const yaBarra = raiz && $('[data-f106-mov]', raiz);
    if (VISTAS_MOV.indexOf(sel.value) >= 0 && filtros && !yaBarra) {
      const poco = sel.value === 'POCO_MOV';
      filtros.insertAdjacentHTML('afterend', '<div class="f106-mov-barra" data-f106-mov>' +
        '<div class="campo corto"><label for="f106Dias">Periodo</label>' + lista('f106Dias', DIAS.map(d => [String(d[0]), 'Últimos ' + d[1]]), String(mov.dias)) + '</div>' +
        (poco ? '<div class="campo corto"><label for="f106N">Vendió menos de (unidades)</label><input class="entrada" id="f106N" inputmode="numeric" value="' + esc(mov.n) + '" style="max-width:120px"></div>' : '') +
        '<label class="check chico"><input type="checkbox" id="f106Stock"' + (mov.conStock ? ' checked' : '') + '><span>Solo con stock</span></label>' +
        '<p class="nota">' + (poco ? 'Productos que vendieron algo, pero <b>menos de ' + fmt(mov.n) + ' unidades</b>' : 'Productos que <b>no vendieron nada</b>') +
        ' en los últimos ' + mov.dias + ' días (ventas menos anuladas y devoluciones). No cuentan los asignados en ese tiempo. Primero los de más valor en stock.' +
        (ps.incompleto ? ' <b class="txt-amarillo">Antes del ' + esc(fechaCorta(ps.corte)) + ' los datos están archivados y no están en este equipo: elija un periodo más corto o pida el reporte a gerencia.</b>' : '') +
        '</p></div>');
    }
    if (yaBarra && VISTAS_MOV.indexOf(sel.value) < 0) yaBarra.remove();
    // Tarjeta "Sin ventas"
    const tiles = raiz && $('.tiles', raiz);
    if (tiles && ps.cuenta != null) {
      let t = $('[data-f106-tile]', tiles);
      if (!t) {
        const ref = $('[data-vista="ESPECIAL"]', tiles);
        const html = '<button class="tarjeta tile" data-vista="SIN_MOV" data-f106-tile><span></span><b class="cifra"></b></button>';
        if (ref) ref.insertAdjacentHTML('beforebegin', html); else tiles.insertAdjacentHTML('beforeend', html);
        t = $('[data-f106-tile]', tiles);
      }
      t.classList.toggle('elegida', sel.value === 'SIN_MOV');
      $('span', t).textContent = 'Sin ventas (' + mov.dias + ' días)';
      const b = $('b', t);
      b.textContent = String(ps.cuenta);
      b.className = 'cifra' + (ps.cuenta ? ' amarilla' : '');
    }
  }
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (!el || !el.closest || !el.closest('[data-f106-mov]')) return;
    if (el.id === 'f106Dias') mov.dias = Number(el.value) || 90;
    if (el.id === 'f106Stock') mov.conStock = el.checked;
    if (el.id === 'f106N') { const v = Math.floor(Number(String(el.value).replace(',', '.'))); mov.n = v > 0 ? v : 5; }
    ponerLS(OPC_MOV, { dias: mov.dias, n: mov.n, conStock: mov.conStock });
    App.refrescarContexto();
  });

  // ============================================================
  //  2) STOCK DE OTRAS EMPRESAS
  // ============================================================
  const PERM_CADA = 10 * 60000;
  const clavePerm = () => 'f106_perm_' + yo();
  /** ¿Se muestra el botón? AG siempre. ADMINISTRADOR: lo último que dijo el servidor (se revisa cada 10 minutos con internet). */
  function puedeOtras() {
    if (esAG()) return true;
    if (rol() !== ADM) return false;
    return (leerLS(clavePerm(), {}) || {}).v === 'SI';
  }
  let revisando = false;
  async function revisarPermiso() {
    if (rol() !== ADM || revisando || sinRed() || !Sesion.actual.token) return;
    const g = leerLS(clavePerm(), {}) || {};
    if (g.en && Date.now() - g.en < PERM_CADA) return;
    revisando = true;
    try {
      const r = await Api.llamar('otrasEmpresas', { tipo: 'permiso' }, Sesion.actual.token, { segundos: 60 });
      const v = r && r.puede ? 'SI' : 'NO';
      ponerLS(clavePerm(), { v: v, en: Date.now() });
      if (v !== g.v && App.actual() === 'productos-sucursal') App.refrescarContexto();
    } catch (e) {
      if (e && (e.codigo === 'ACCION' || /desconocid/i.test(e.message || ''))) ponerLS(clavePerm(), { v: 'NO', en: Date.now() });
    } finally { revisando = false; }
  }

  function botonesPS() {
    if (App.actual() !== 'productos-sucursal' || !$('#psVista')) return;
    const fila = $('.titulo .acciones-fila');
    if (!fila || $('[data-f106-otras]', fila)) return;
    let html = '';
    if (puedeOtras()) html += '<button class="btn btn-azul" data-f106-otras>' + ico('store') + 'Stock de otras empresas</button>';
    if (esAG()) html += '<button class="btn btn-borde" data-f106-permisos>' + ico('lock') + 'Permisos otras empresas</button>';
    if (html) fila.insertAdjacentHTML('afterbegin', html);
    else fila.insertAdjacentHTML('afterbegin', '<span data-f106-otras hidden></span>');
  }
  document.addEventListener('click', ev => {
    if (!ev.target.closest) return;
    if (ev.target.closest('button[data-f106-otras]')) { ev.stopPropagation(); otrasEmpresas(); }
    else if (ev.target.closest('[data-f106-permisos]')) { ev.stopPropagation(); permisos(); }
  }, true);

  let datosOtras = null;     // { r, en }
  async function traerOtras(forzar) {
    if (!forzar && datosOtras && Date.now() - datosOtras.en < 5 * 60000) return datosOtras.r;
    if (sinRed()) throw new Error('Necesita internet para ver el stock de otras empresas.');
    const r = await Api.llamar('otrasEmpresas', { tipo: 'consultar' }, Sesion.actual.token, { segundos: 120 });
    datosOtras = { r: r, en: Date.now() };
    return r;
  }

  const fOtr = { empresaId: '', sucursalId: '', buscar: '', conStock: true, pagina: 1 };
  async function otrasEmpresas() {
    if (!puedeOtras()) return App.aviso('No tiene permiso para ver otras empresas. Pídalo al Administrador general.', 'info', 6);
    App.cargando('Trayendo el stock de las otras empresas…');
    let r;
    try { r = await traerOtras(); }
    catch (e) { App.cargando(null); return App.aviso(await errorApi(e), 'error', 9); }
    App.cargando(null);
    const c = await Catalogo.cargar();
    const empresas = (r.empresas || []).slice().sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    if (!empresas.length) return App.aviso('No hay otras empresas activas.', 'info');
    const sucs = r.sucursales || [];
    // Índice: producto → [{ s (sucursal), stock, pc }]
    const porEmpresa = new Map();
    (r.filas || []).forEach(f => {
      const s = sucs[f[0]];
      if (!s) return;
      if (!porEmpresa.has(s.empresa_id)) porEmpresa.set(s.empresa_id, new Map());
      const m = porEmpresa.get(s.empresa_id);
      if (!m.has(f[1])) m.set(f[1], []);
      m.get(f[1]).push({ s: s, stock: Number(f[2]) || 0, pc: Number(f[3]) || 0 });
    });
    if (!empresas.some(e => e.id === fOtr.empresaId)) { fOtr.empresaId = empresas[0].id; fOtr.sucursalId = ''; }

    const f = X.modalAncho({ titulo: 'Stock de otras empresas', html:
      '<p class="nota" style="margin-top:0">Solo <b>consulta</b>: stock en unidades y precio de <b>caja cerrada</b> de los productos asignados en las sucursales de otras empresas. ' +
      'Datos del servidor del ' + esc(U.fechaCorta(r.en)) + (r.cortado ? ' (lista recortada: es muy grande)' : '') + '.</p>' +
      '<div class="filtros" id="f106oFil"></div><div id="f106oRes"></div>',
      botones: [{ t: 'Actualizar', clase: 'btn-borde', accion: async () => { datosOtras = null; setTimeout(otrasEmpresas, 50); return true; } }, { t: 'Cerrar', clase: 'btn-principal' }] });
    $('.modal', f).classList.add('extra-ancho');

    const pintarFiltros = () => {
      const sucsEmp = sucs.filter(s => s.empresa_id === fOtr.empresaId).sort((a, b) => (b.es_central === 'SI') - (a.es_central === 'SI') || txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
      if (fOtr.sucursalId && !sucsEmp.some(s => s.id === fOtr.sucursalId)) fOtr.sucursalId = '';
      $('#f106oFil', f).innerHTML =
        '<div class="campo corto"><label for="f106oEmp">Empresa</label>' + lista('f106oEmp', empresas.map(e => [e.id, e.nombre]), fOtr.empresaId) + '</div>' +
        '<div class="campo corto"><label for="f106oSuc">Sucursal</label>' + lista('f106oSuc', [['', 'Todas (' + sucsEmp.length + ')']].concat(sucsEmp.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])), fOtr.sucursalId) + '</div>' +
        '<div class="campo"><label for="f106oBus">Buscar <small class="suave">(después de una coma: marca)</small></label><input class="entrada" id="f106oBus" autocomplete="off" value="' + esc(fOtr.buscar) + '" placeholder="Ej. clavo 2, truper"></div>' +
        '<label class="check chico" style="align-self:center"><input type="checkbox" id="f106oStock"' + (fOtr.conStock ? ' checked' : '') + '><span>Solo con stock</span></label>';
    };
    const pintar = async () => {
      const m = porEmpresa.get(fOtr.empresaId) || new Map();
      const deSuc = arr => fOtr.sucursalId ? arr.filter(x => x.s.id === fOtr.sucursalId) : arr;
      let prods = await Catalogo.buscar(fOtr.buscar, { ids: new Set(m.keys()), inactivos: false });
      const fila = p => { const arr = deSuc(m.get(String(p.id)) || []); return { p: p, arr: arr, total: red(arr.reduce((t, x) => t + x.stock, 0), 3) }; };
      let vista = prods.map(fila).filter(x => x.arr.length && (!fOtr.conStock || x.total > 0));
      if (!txt(fOtr.buscar)) vista.sort((a, b) => (b.total > 0) - (a.total > 0) || txt(a.p.nombre).localeCompare(txt(b.p.nombre), 'es'));
      const POR = 40;
      const paginas = Math.max(1, Math.ceil(vista.length / POR));
      fOtr.pagina = Math.min(Math.max(1, fOtr.pagina), paginas);
      const mostrar = vista.slice((fOtr.pagina - 1) * POR, fOtr.pagina * POR);
      const pag = paginas > 1 ? '<div class="paginas"><button type="button" class="btn btn-borde btn-chico" data-f106-pag="' + (fOtr.pagina - 1) + '"' + (fOtr.pagina <= 1 ? ' disabled' : '') + '>‹ Anterior</button>' +
        '<span>Página <b>' + fOtr.pagina + '</b> de ' + paginas + ' <small>· ' + vista.length + ' producto(s)</small></span>' +
        '<button type="button" class="btn btn-borde btn-chico" data-f106-pag="' + (fOtr.pagina + 1) + '"' + (fOtr.pagina >= paginas ? ' disabled' : '') + '>Siguiente ›</button></div>' : '';
      $('#f106oRes', f).innerHTML = !vista.length ? '<div class="tarjeta vacio">' + ico('search') + '<p>Ningún producto coincide' + (fOtr.conStock ? ' con stock' : '') + '.</p></div>' :
        pag + '<div class="f106-grid">' + mostrar.map(x => {
          const p = x.p, unidad = esc(String(p.unidad || 'u').toLowerCase());
          const cajas = enCajas(x.total, p);
          const unaSuc = x.arr.length === 1;
          return '<div class="f106-card ' + (x.total > 0 ? 'con' : 'sin') + '"><div class="f106-top">' + mini(c, p) + '<span style="min-width:0"><b>' + esc(p.nombre) + '</b>' +
            '<small><span class="mono">' + esc(p.codigo) + '</span> ' + marcaHtml(c, p) + '</small>' +
            (n0(p.unidades_por_caja) > 1 ? '<small>Caja cerrada: <b>' + fmt(p.unidades_por_caja) + ' ' + unidad + '</b></small>' : '') + '</span></div>' +
            '<div class="f106-stock' + (x.total > 0 ? '' : ' cero') + '"><b>' + fmt(x.total) + '</b><span><small>' + unidad + (unaSuc ? '' : ' en ' + x.arr.length + ' sucursales') + '</small>' +
            (cajas ? '<small><b>' + esc(cajas) + '</b></small>' : '') + '</span></div>' +
            x.arr.map(y => '<div class="f106-suc">' + (unaSuc && fOtr.sucursalId ? '' : '<b>' + esc(y.s.nombre) + '</b>' + (unaSuc ? '' : ': ' + fmt(y.stock) + ' ' + unidad) + '<br>') +
              precioCaja(y.pc, p) + '</div>').join('') + '</div>';
        }).join('') + '</div>' + pag;
    };
    pintarFiltros();
    await pintar();
    let espera = null;
    f.addEventListener('input', ev => {
      if (ev.target.id !== 'f106oBus') return;
      fOtr.buscar = ev.target.value; fOtr.pagina = 1;
      clearTimeout(espera); espera = setTimeout(pintar, 80);
    });
    f.addEventListener('change', ev => {
      const id = ev.target.id;
      if (id === 'f106oEmp') { fOtr.empresaId = ev.target.value; fOtr.sucursalId = ''; fOtr.pagina = 1; pintarFiltros(); pintar(); }
      if (id === 'f106oSuc') { fOtr.sucursalId = ev.target.value; fOtr.pagina = 1; pintar(); }
      if (id === 'f106oStock') { fOtr.conStock = ev.target.checked; fOtr.pagina = 1; pintar(); }
    });
    f.addEventListener('click', ev => {
      const b = ev.target.closest('[data-f106-pag]');
      if (!b || b.disabled) return;
      fOtr.pagina = Number(b.dataset.f106Pag) || 1;
      pintar();
      $('#f106oRes', f).scrollIntoView({ block: 'start' });
    });
  }

  /** Administrador general: quién (Administradores) puede ver otras empresas. */
  async function permisos() {
    if (!esAG()) return;
    if (sinRed()) return App.aviso('Necesita internet para ver y cambiar los permisos.', 'error');
    App.cargando('Trayendo los permisos…');
    let r;
    try { r = await Api.llamar('otrasEmpresas', { tipo: 'listarPermisos' }, Sesion.actual.token, { segundos: 60 }); }
    catch (e) { App.cargando(null); return App.aviso(await errorApi(e), 'error', 9); }
    App.cargando(null);
    const con = new Set((r.usuarios || []).map(String));
    const empresas = (await Datos.listar('EMPRESAS', activo)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const admins = (await Datos.listar('USUARIOS', u => u.rol === ADM && u.estado !== 'INACTIVO' && u.id)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const grupos = empresas.map(e => [e, admins.filter(u => mismo(u.empresa_id, e.id))]).filter(g => g[1].length);
    const f = X.modalAncho({ titulo: 'Permiso: ver stock de otras empresas', html:
      '<p class="nota" style="margin-top:0">Marque los <b>Administradores</b> que pueden ver, en <b>Productos de la sucursal → Stock de otras empresas</b>, ' +
      'el stock y el precio de caja cerrada de <b>todas las demás empresas</b> (nunca costos, clientes ni ventas). El cambio se guarda al marcar y queda en la auditoría. ' +
      'En su equipo se ve en unos minutos (o al volver a entrar a la pantalla con internet).</p>' +
      (!grupos.length ? '<p class="vacio">No hay usuarios con rol Administrador.</p>' : '<div class="f106-perm">' + grupos.map(g =>
        '<div class="dest-empresa"><b>' + esc(g[0].nombre) + '</b></div><div class="checks">' + g[1].map(u =>
          '<label class="check"><input type="checkbox" data-f106-u="' + esc(u.id) + '"' + (con.has(String(u.id)) ? ' checked' : '') + '><span><b>' + esc(u.nombre || u.usuario) + '</b><small>' + esc(u.usuario || '') + '</small></span></label>').join('') +
        '</div>').join('') + '</div>'),
      botones: [{ t: 'Cerrar', clase: 'btn-principal' }] });
    f.addEventListener('change', async ev => {
      const i = ev.target.closest('[data-f106-u]');
      if (!i) return;
      i.disabled = true;
      const valor = i.checked ? 'SI' : 'NO';
      try {
        await Api.llamar('otrasEmpresas', { tipo: 'ponerPermiso', usuario_id: i.dataset.f106U, valor: valor }, Sesion.actual.token, { segundos: 60 });
        App.aviso(valor === 'SI' ? 'Permiso dado' : 'Permiso quitado', 'ok', 3);
      } catch (e) {
        i.checked = !i.checked;
        App.aviso(await errorApi(e), 'error', 8);
      } finally { i.disabled = false; }
    });
  }

  // ============================================================
  //  3) LISTAS DE PRODUCTOS: buscador en todo el catálogo + imagen, marca y stock
  // ============================================================
  const fLb = { empresaId: '', sucursalId: '', conStock: false };

  /** Sucursal de la lista abierta: la del título del editor (dentro de las del usuario). */
  async function sucursalDeEditor(modal) {
    const nombre = txt(($('.doc-cabeza b', modal) || {}).textContent);
    const a = await F6.alcance();
    const sel = $('#lsSuc') ? $('#lsSuc').value : '';
    return a.sucursales.find(s => mismo(s.id, sel) && txt(s.nombre) === nombre) || a.sucursales.find(s => txt(s.nombre) === nombre) ||
      (App.contexto.sucursal && a.sucursales.find(s => mismo(s.id, App.contexto.sucursal.id))) || a.sucursales[0] || null;
  }

  async function prepararBuscadorLista(modal) {
    const iB = $('#f9lBusI', modal);
    if (!iB || iB.dataset.f106) return;
    iB.dataset.f106 = '1';
    const suc = await sucursalDeEditor(modal);
    if (!suc) return;
    const c = await Catalogo.cargar();
    const empresas = esAG() ? (await Datos.listar('EMPRESAS', activo)).sort((x, y) => txt(x.nombre).localeCompare(txt(y.nombre), 'es')) : [];
    if (!fLb.empresaId || !esAG()) fLb.empresaId = String(suc.empresa_id);
    const todasSuc = (await Datos.listar('SUCURSALES', activo)).sort((x, y) => (y.es_central === 'SI') - (x.es_central === 'SI') || txt(x.nombre).localeCompare(txt(y.nombre), 'es'));
    const st = await Catalogo.stocks();
    const asignado = new Set((await Datos.listar('PRODUCTOS_SUCURSAL', activo)).map(x => x.sucursal_id + '|' + x.producto_id));
    const sucsEmp = () => todasSuc.filter(s => mismo(s.empresa_id, fLb.empresaId));
    const cont = iB.closest('.campo');
    const lbl = $('label', cont);
    if (lbl) lbl.innerHTML = 'Buscar y agregar <small class="suave">(todo el catálogo general · código, código de barras o nombre · marca después de una coma)</small>';
    iB.placeholder = 'Ej. disco de corte, bosch';
    cont.insertAdjacentHTML('beforebegin', '<div class="f106-lfiltros" data-f106-lfil></div>');
    const fil = $('[data-f106-lfil]', modal);
    const sug = $('.bp-resultados', cont);
    const pintarFil = () => {
      const ss = sucsEmp();
      if (fLb.sucursalId && !ss.some(s => mismo(s.id, fLb.sucursalId))) fLb.sucursalId = '';
      fil.innerHTML = (esAG() && empresas.length > 1 ? '<div class="campo corto"><label for="f106lEmp">Stock de la empresa</label>' + lista('f106lEmp', empresas.map(e => [e.id, e.nombre]), fLb.empresaId) + '</div>' : '') +
        '<div class="campo corto"><label for="f106lSuc">Ver stock de</label>' + lista('f106lSuc', [['', 'Todas las sucursales (' + ss.length + ')']].concat(ss.map(s => [s.id, s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])), fLb.sucursalId) + '</div>' +
        '<label class="check chico"><input type="checkbox" id="f106lStock"' + (fLb.conStock ? ' checked' : '') + '><span>Solo con stock</span></label>';
    };
    let res = [];
    const enLista = id => $$('#f9lLineas [data-f106-pid]', modal).some(el => el.dataset.f106Pid === String(id));
    const tarjeta = p => {
      const ss = sucsEmp().filter(s => !fLb.sucursalId || mismo(s.id, fLb.sucursalId));
      let total = 0;
      const chips = ss.map(s => {
        const k = s.id + '|' + p.id;
        if (!asignado.has(k)) return fLb.sucursalId ? '<span class="f106-chip">' + esc(s.nombre) + ': no asignado</span>' : '';
        const v = st.get(k) || 0;
        total += Math.max(v, 0);
        return '<span class="f106-chip ' + (v > 0 ? 'si' : 'cero') + '">' + esc(s.nombre) + ': ' + fmt(v) + '</span>';
      }).join('');
      const ya = enLista(p.id);
      return { total: total, html: '<button type="button" class="bp-tarjeta f106-bt' + (total > 0 ? ' f106-con' : '') + (ya ? ' agregado' : '') + '" data-f9l="' + esc(p.id) + '">' + mini(c, p) +
        '<span class="bp-info"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span> ' + marcaHtml(c, p) + '</small>' +
        (chips ? '<span class="f106-chips">' + chips + '</span>' : '<small class="suave">Sin stock en esta empresa</small>') + '</span><em>' + (ya ? '✓' : '+') + '</em></button>' };
    };
    const buscar = async () => {
      const q = txt(iB.value);
      if (!q) { sug.innerHTML = ''; res = []; return; }
      const todos = await Catalogo.buscar(q);
      let t = todos.slice(0, 300).map(p => Object.assign({ p: p }, tarjeta(p)));
      if (fLb.conStock) t = t.filter(x => x.total > 0);
      t.sort((x, y) => (y.total > 0) - (x.total > 0));
      res = t.slice(0, 30);
      sug.innerHTML = res.length ? '<div class="bp-tarjetas">' + res.map(x => x.html).join('') + '</div>' +
        (t.length > res.length ? '<p class="nota">Se muestran 30 de ' + t.length + '. Escriba más para filtrar.</p>' : '')
        : '<p class="nota">' + (todos.length && fLb.conStock ? 'Hay ' + todos.length + ' producto(s) que coinciden, pero ninguno con stock. Quite "Solo con stock".' :
          'Ningún producto del catálogo coincide. Use "Producto no registrado".') + '</p>';
    };
    pintarFil();
    let espera = null;
    iB.oninput = () => { clearTimeout(espera); espera = setTimeout(buscar, 80); };
    iB.onkeydown = async ev => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const r = await Catalogo.porCodigo(iB.value);
      const p = r && r.producto && r.producto.estado !== 'INACTIVO' ? r.producto : res.length === 1 ? res[0].p : null;
      if (!p) return;
      sug.innerHTML = '<div class="bp-tarjetas">' + tarjeta(p).html + '</div>';
      $('[data-f9l]', sug).click();             // el editor de la lista lo agrega
      iB.value = ''; sug.innerHTML = ''; res = [];
    };
    fil.addEventListener('change', ev => {
      if (ev.target.id === 'f106lEmp') { fLb.empresaId = ev.target.value; fLb.sucursalId = ''; pintarFil(); }
      if (ev.target.id === 'f106lSuc') fLb.sucursalId = ev.target.value;
      if (ev.target.id === 'f106lStock') fLb.conStock = ev.target.checked;
      buscar();
    });
    if (txt(iB.value)) buscar();
  }

  /** Imagen y marca en las tablas de la lista (sugeridos, productos agregados y "ver lista"). */
  let mapaCod = null;
  window.addEventListener('datos-actualizados', () => { mapaCod = null; });
  async function decorarTablas(modal) {
    const celdas = $$('#f9lSug tbody tr:not([data-f106]), #f9lLineas tbody tr:not([data-f106]), .f106-ver tbody tr:not([data-f106])', modal);
    if (!celdas.length) return;
    const c = await Catalogo.cargar();
    if (!mapaCod) { mapaCod = new Map(); c.productos.forEach(p => { const k = Catalogo.codigoClave(p.codigo); if (k && !mapaCod.has(k)) mapaCod.set(k, p); }); }
    celdas.forEach(tr => {
      tr.setAttribute('data-f106', '1');
      let codigo = '', td = null;
      const subMono = $('td .sub.mono', tr);
      if (subMono) { codigo = subMono.textContent; td = subMono.closest('td'); }           // sugeridos: nombre + código debajo
      else {
        const m = $('td span.mono, td.mono', tr);                                            // líneas / ver lista: columna de código
        if (m) { codigo = m.textContent; const b = $('td b', tr); td = b && b.closest('td'); }
      }
      const p = codigo ? mapaCod.get(Catalogo.codigoClave(codigo)) : null;
      if (!p || !td || td.querySelector('.f106-dec')) return;
      tr.setAttribute('data-f106-pid', String(p.id));
      const html = td.innerHTML;
      td.innerHTML = '<div class="f106-dec">' + mini(c, p) + '<span>' + html + (marcaHtml(c, p) ? ' ' + marcaHtml(c, p) : '') + '</span></div>';
    });
  }

  function revisarListas() {
    $$('.modal').forEach(m => {
      if ($('#f9lBusI', m)) { prepararBuscadorLista(m).catch(e => console.warn('F106 listas', e)); decorarTablas(m).catch(() => {}); }
      else if ($('.f9-datos', m)) {   // ventana "Ver lista"
        const t = $('.tabla', m);
        if (t && !t.classList.contains('f106-ver')) t.classList.add('f106-ver');
        decorarTablas(m).catch(() => {});
      }
    });
  }

  // ============================================================
  //  Observador: revisa la pantalla cuando cambia
  // ============================================================
  let pend = false;
  function programar() {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => {
      pend = false;
      if (!Sesion.actual) return;
      try { pintarPS(); botonesPS(); revisarListas(); } catch (e) { console.warn('F106', e); }
    });
  }
  new MutationObserver(programar).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('hashchange', () => { if (App.actual && App.actual() === 'productos-sucursal') revisarPermiso(); });
  window.addEventListener('datos-actualizados', () => { if (App.actual && App.actual() === 'productos-sucursal') revisarPermiso(); });
  setTimeout(() => { if (Sesion.actual && App.actual() === 'productos-sucursal') revisarPermiso(); }, 1500);

  window.F106 = { filtrarPS: filtrarPS, etiqueta: etiqueta, ventasSucursal: ventasSucursal, otrasEmpresas: otrasEmpresas, permisos: permisos, revisarPermiso: revisarPermiso, VERSION: '10.6.0' };
})();
