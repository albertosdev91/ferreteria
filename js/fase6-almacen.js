/**
 * ============================================================
 *  FASE 6: PROVEEDORES, COMPRAS, CUENTAS POR PAGAR, AJUSTES
 * ============================================================
 *  Pantallas:
 *   #/proveedores    Proveedores de la empresa y los productos que proveen.
 *   #/compras        Compras / ingresos: transporte repartido por cajas o por
 *                    volumen → costo final por unidad. El servidor recalcula el
 *                    precio de adquisición (promedio ponderado). Activa "Nuevo stock".
 *   #/cuentas-pagar  Deudas con proveedores (compras a crédito) y pagos.
 *   #/ajustes        Ajustes de inventario (conteo físico o cantidad +/−).
 *
 *  Roles: ADMIN_GENERAL, ADMINISTRADOR y ALMACEN (en sus sucursales).
 *  Nada se borra: compras, pagos y ajustes se ANULAN con motivo
 *  (los movimientos de stock se revierten con movimientos ANULACION).
 *
 *  Para otras fases e importaciones:  window.F6
 *    F6.calcularCompra(lineas, { gasto, metodo })
 *    await F6.registrosCompra({ suc, proveedor, fecha, ... })  → { regs, id, numero, total }
 *    await F6.registrosAjuste({ suc, tipo, motivo, lineas })   → { regs, id, numero }
 *    await F6.alcance()  → { empresas, sucursales } donde el usuario trabaja
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, ALM = R.ALM;
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  // ============================================================
  //  UTILIDADES
  // ============================================================
  const txt = v => String(v == null ? '' : v).trim();
  const activo = x => !!x && x.estado !== 'INACTIVO' && x.estado !== 'ANULADO';
  const anulado = x => !!x && x.estado === 'ANULADO';
  const mismo = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const num = v => {
    if (v === '' || v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const n = Number(String(v).trim().replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  };
  const n0 = v => num(v) || 0;
  const red = (n, d) => { const f = Math.pow(10, d); return Math.round((Number(n) || 0) * f) / f; };
  const fmt = (n, dec) => (Number(n) || 0).toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: dec == null ? 3 : dec });
  const fmtNum = v => (v === '' || v == null ? '' : String(v));
  const bs = v => U.bs(v);
  const rol = () => Sesion.actual.rol;
  const esAG = () => rol() === AG;
  const porNombre = (a, b) => txt(a.nombre || a.razon_social).localeCompare(txt(b.nombre || b.razon_social), 'es');
  const ordenSuc = (a, b) => (b.es_central === 'SI') - (a.es_central === 'SI') || porNombre(a, b);
  const hoy = () => U.ahoraISO().slice(0, 10);
  const zona = () => U.ahoraISO().slice(23);
  /** 'AAAA-MM-DD' → fecha ISO (hoy: hora actual; otro día: mediodía). */
  const fechaISO = d => !d || d === hoy() ? U.ahoraISO() : d + 'T12:00:00.000' + zona();
  const sumarDias = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + Number(n || 0)); return U.ahoraISO(x).slice(0, 10); };
  const fechaCorta = iso => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso); return isNaN(d) ? String(iso) : d.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
  const diasHasta = d => Math.round((Date.parse(String(d).slice(0, 10) + 'T12:00:00') - Date.parse(hoy() + 'T12:00:00')) / 86400000);
  const NOMBRE_PRES = { UNIDAD: 'unidad', PAQUETE: 'paquete', CAJA: 'caja' };

  const ICO6 = {
    mas: 'M12 5v14M5 12h14',
    quitar: 'M18 6L6 18M6 6l12 12',
    paquete: 'M3 7l9-4 9 4-9 4-9-4M3 7v10l9 4 9-4V7M12 11v10',
    ojo: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12M12 15a3 3 0 100-6 3 3 0 000 6',
    pago: 'M2 6h20v12H2zM2 10h20M6 15h4'
  };
  const icoX = n => ICO6[n] ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO6[n] + '"/></svg>' : ico(n);

  function contenedor(el) { const c = document.createElement('div'); el.appendChild(c); return c; }
  function vacio(icono, texto, boton) { return '<div class="tarjeta vacio">' + icoX(icono) + '<p>' + texto + '</p>' + (boton || '') + '</div>'; }
  function modalAncho(op, clase) { const f = App.modal(op); $('.modal', f).classList.add(clase || 'ancho'); return f; }
  function mensaje(f, texto, tipo) {
    const m = $('.f-msg', f);
    if (!m) { if (texto) App.aviso(texto, tipo === 'ok' ? 'ok' : 'error', 6); return false; }
    m.innerHTML = texto ? '<div class="msg msg-' + (tipo || 'error') + '">' + esc(texto) + '</div>' : '';
    if (texto) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return false;
  }
  function campo(id, etiqueta, valor, op) {
    op = op || {};
    const v = valor == null ? '' : valor;
    const entrada = op.area
      ? '<textarea class="entrada" id="' + id + '" rows="2"' + (op.attrs || '') + '>' + esc(v) + '</textarea>'
      : '<input class="entrada" id="' + id + '" value="' + esc(v) + '"' + (op.tipo ? ' type="' + op.tipo + '"' : '') +
        (op.ph ? ' placeholder="' + esc(op.ph) + '"' : '') + (op.attrs || '') + '>';
    return '<div class="campo' + (op.clase ? ' ' + op.clase : '') + '"' + (op.idCampo ? ' id="' + op.idCampo + '"' : '') + '>' +
      '<label for="' + id + '">' + esc(etiqueta) + (op.req ? ' <span class="req">*</span>' : '') + '</label>' + entrada +
      (op.ayuda ? '<span class="ayuda"' + (op.idAyuda ? ' id="' + op.idAyuda + '"' : '') + '>' + op.ayuda + '</span>' : '') + '</div>';
  }
  function campoNum(id, etiqueta, valor, op) {
    op = Object.assign({}, op || {});
    op.attrs = ' inputmode="decimal" autocomplete="off"' + (op.attrs || '');
    return campo(id, etiqueta, fmtNum(valor), op);
  }
  function lista(id, opciones, sel, attrs) {
    return '<select class="entrada" id="' + id + '"' + (attrs || '') + '>' + opciones.map(o =>
      '<option value="' + esc(o[0]) + '"' + (mismo(o[0], sel) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
  }
  function campoLista(id, etiqueta, opciones, sel, op) {
    op = op || {};
    return '<div class="campo' + (op.clase ? ' ' + op.clase : '') + '"' + (op.idCampo ? ' id="' + op.idCampo + '"' : '') + '>' +
      '<label for="' + id + '">' + esc(etiqueta) + (op.req ? ' <span class="req">*</span>' : '') + '</label>' + lista(id, opciones, sel, op.attrs) +
      (op.ayuda ? '<span class="ayuda">' + op.ayuda + '</span>' : '') + '</div>';
  }
  function leerNumero(f, id, etiqueta, op) {
    op = op || {};
    const el = $('#' + id, f);
    const t = el ? txt(el.value) : '';
    const Mayus = etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1);
    if (!t) { if (op.req) throw new Error('Escriba ' + etiqueta + '.'); return ''; }
    const n = num(t);
    if (n === null) throw new Error(Mayus + ': escriba solo números (ej. 12,50).');
    if (n < 0) throw new Error(Mayus + ' no puede ser negativo.');
    if (op.mayorCero && n <= 0) throw new Error(Mayus + ' debe ser mayor que 0.');
    return red(n, op.dec == null ? 2 : op.dec);
  }
  /** Ventana para escribir el motivo de una anulación. Devuelve el texto o null. */
  function pedirMotivo(titulo, texto) {
    return new Promise(listo => {
      App.modal({
        titulo: titulo,
        html: '<p style="margin:0 0 12px;line-height:1.5">' + texto + '</p>' +
          campo('xMotivo', 'Motivo de la anulación', '', { req: true, area: true, attrs: ' maxlength="200"' }) + '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Anular', clase: 'btn-peligro', accion: m => {
          const v = txt($('#xMotivo', m).value);
          if (v.length < 4) return mensaje(m, 'Escriba el motivo (al menos 4 letras).');
          listo(v);
        } }]
      });
    });
  }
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
  function etiquetaEstadoDoc(x) {
    return anulado(x) ? '<span class="etiqueta roja">Anulado</span>' : '<span class="etiqueta verde">Vigente</span>';
  }
  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u.nombre]));
    return id => m.get(String(id)) || '';
  }
  function miniatura(p, c) {
    const u = Catalogo.imagen(p, c);
    return '<span class="mini">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>';
  }
  const textoUnid = p => (p && p.unidad) || 'UND';

  // ============================================================
  //  DÓNDE TRABAJA EL USUARIO (empresas y sucursales)
  // ============================================================
  /** AG: todas las empresas y sucursales activas. ADMINISTRADOR: las de su empresa. ALMACEN: las suyas. */
  async function alcance() {
    if (esAG()) {
      const empresas = (await Datos.listar('EMPRESAS', e => e.estado !== 'INACTIVO')).sort(porNombre);
      const ids = new Set(empresas.map(e => String(e.id)));
      const sucursales = (await Datos.listar('SUCURSALES', s => s.estado !== 'INACTIVO' && ids.has(String(s.empresa_id)))).sort(ordenSuc);
      return { empresas: empresas, sucursales: sucursales };
    }
    const ctx = App.contexto;
    return { empresas: ctx.empresa ? [ctx.empresa] : [], sucursales: ctx.sucursales.slice().sort(ordenSuc) };
  }
  /** Deja empresa/sucursal del filtro dentro de lo permitido. todas = permite sucursal '' (todas). */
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

  // ============================================================
  //  DATOS COMUNES
  // ============================================================
  async function proveedoresDe(empresaId, conInactivos) {
    return (await Datos.listar('PROVEEDORES', p => mismo(p.empresa_id, empresaId) && (conInactivos || activo(p)))).sort(porNombre);
  }
  /** Map compra_id → total pagado (pagos vigentes). */
  async function pagosPorCompra() {
    const m = new Map();
    (await Datos.listar('PAGOS_PROVEEDORES', p => !anulado(p))).forEach(p => m.set(String(p.compra_id), red((m.get(String(p.compra_id)) || 0) + n0(p.monto), 2)));
    return m;
  }
  const saldoDe = (compra, pagado) => compra.tipo_pago === 'CREDITO' && !anulado(compra) ? red(n0(compra.total) - (pagado.get(String(compra.id)) || 0), 2) : 0;
  const volumenCaja = p => n0(p.caja_ancho_cm) * n0(p.caja_alto_cm) * n0(p.caja_prof_cm) / 1e6;

  // ============================================================
  //  BUSCADOR DE PRODUCTOS (escribir, escanear o lector USB)
  // ============================================================
  /**
   * op: { sucursalId: () => id, alElegir(producto, presentacion), etiqueta }
   * Enter con un código exacto agrega el producto (y la presentación del código de barras leído).
   */
  function buscadorProductos(cont, op) {
    const id = 'bp' + Math.random().toString(36).slice(2, 8);
    cont.innerHTML = '<div class="campo"><label for="' + id + '">' + (op.etiqueta || 'Agregar producto') +
      ' <small class="suave">(escriba, escanee o use el lector USB · Enter agrega)</small></label>' +
      '<input class="entrada" id="' + id + '" autocomplete="off" enterkeyhint="search" placeholder="Código, código de barras o nombre · marca después de una coma">' +
      '<div class="bp-resultados"></div></div>';
    const i = $('input', cont);
    const sug = $('.bp-resultados', cont);
    Escaner.boton(i, { enter: true, titulo: 'Escanee el producto' });
    let lista2 = [];
    let stock = new Map(), asignados = new Map(), sucCache = null;
    const PASO = 24;
    let limite = PASO;
    const agregados = new Set();   // productos agregados desde esta búsqueda (se marcan con ✓)
    const pintar = async () => {
      const q = txt(i.value);
      if (!q) { lista2 = []; sug.innerHTML = ''; return; }
      const sid = op.sucursalId();
      if (sid !== sucCache) {
        stock = await Catalogo.stocks(sid);
        asignados = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, sid))).map(x => [String(x.producto_id), x]));
        sucCache = sid;
      }
      const c = await Catalogo.cargar();
      const todos = await Catalogo.buscar(q);
      lista2 = todos.slice(0, limite);
      // Tarjetas como en "Buscar producto y stock": imagen, código, nombre y marca resaltada
      sug.innerHTML = lista2.length ? '<div class="bp-tarjetas">' + lista2.map(p => {
        const ps = asignados.get(String(p.id));
        const asig = ps && ps.estado !== 'INACTIVO';
        const marca = c.nombreMarca(p.marca_id);
        const img = Catalogo.imagen(p, c);
        const ya = agregados.has(String(p.id));
        return '<button type="button" class="bp-tarjeta' + (ya ? ' agregado' : '') + '" data-agregar="' + esc(p.id) + '" title="Agregar a la lista">' +
          '<span class="bp-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
          '<span class="bp-info"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span>' +
          (marca ? ' <span class="bp-marca">' + esc(marca) + '</span>' : '') + '</small>' +
          '<small>' + (asig ? 'Stock ' + fmt(stock.get(String(p.id)) || 0) + ' ' + esc(textoUnid(p)) : '<span class="txt-amarillo">No asignado a la sucursal</span>') + '</small></span>' +
          '<em>' + (ya ? '✓' : '+') + '</em></button>';
      }).join('') + '</div>' +
        '<div class="bp-pie"><span class="nota">' + (todos.length > lista2.length ? 'Se muestran ' + lista2.length + ' de ' + todos.length + '.' : todos.length + ' producto(s).') + '</span>' +
        (todos.length > lista2.length ? '<button type="button" class="btn btn-chico btn-borde" data-bp-mas="1">Mostrar ' + Math.min(PASO, todos.length - lista2.length) + ' más</button>' +
          '<button type="button" class="btn btn-chico btn-borde" data-bp-mas="todos">Mostrar todos (' + todos.length + ')</button>' : '') +
        '<button type="button" class="btn btn-chico btn-borde" data-bp-limpiar="1">Cerrar búsqueda</button></div>'
        : '<p class="nota" style="margin:6px 0 0">Ningún producto coincide.' + (op.alCrear ? ' <button type="button" class="btn btn-chico btn-azul" data-bp-crear>Crear producto nuevo</button>' : '') + '</p>';
    };
    let espera = null;
    i.oninput = () => { limite = PASO; agregados.clear(); clearTimeout(espera); espera = setTimeout(pintar, 60); };
    const limpiar = () => { i.value = ''; lista2 = []; limite = PASO; agregados.clear(); sug.innerHTML = ''; i.focus(); };
    i.onkeydown = async ev => {
      if (ev.key === 'Escape') { if (txt(i.value) || sug.innerHTML) { ev.preventDefault(); limpiar(); } return; }   // vacío: Escape cierra la ventana
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const r = await Catalogo.porCodigo(i.value);
      if (r && activo(r.producto)) { op.alElegir(r.producto, r.por === 'barras' ? r.presentacion : 'UNIDAD', true); Escaner.pitido(); limpiar(); return; }
      if (r) { App.aviso('«' + r.producto.nombre + '» está inactivo en el catálogo.', 'error'); return; }
      if (lista2.length === 1) { op.alElegir(lista2[0], 'UNIDAD', false); limpiar(); return; }
      if (txt(i.value)) App.aviso(lista2.length ? 'Elija el producto de la lista.' : 'No se encontró «' + txt(i.value) + '».', 'info');
    };
    sug.addEventListener('click', async ev => {
      const m = ev.target.closest('[data-bp-mas]');
      if (m) { limite = m.dataset.bpMas === 'todos' ? 100000 : limite + PASO; const t = $('.bp-tarjetas', sug); const y = t ? t.scrollTop : 0; await pintar(); const t2 = $('.bp-tarjetas', sug); if (t2) t2.scrollTop = y; return; }
      if (ev.target.closest('[data-bp-limpiar]')) { limpiar(); return; }
      if (ev.target.closest('[data-bp-crear]')) { op.alCrear(txt(i.value)); return; }   // Fase 12.5.15
      const b = ev.target.closest('[data-agregar]');
      if (!b) return;
      const c = await Catalogo.cargar();
      const p = c.porId.get(String(b.dataset.agregar));
      if (!p) return;
      // Clic en un recuadro: se agrega y la búsqueda queda abierta para agregar otros
      op.alElegir(p, 'UNIDAD', false);
      agregados.add(String(p.id));
      b.classList.add('agregado');
      const em = $('em', b);
      if (em) em.textContent = '✓';
      App.aviso('Agregado: ' + p.nombre, 'ok', 2);
    });
    return { foco: () => i.focus(), limpiar: () => { sucCache = null; limpiar(); }, reiniciar: () => { sucCache = null; } };
  }

  /** Opciones de presentación de un producto: [[UNIDAD, 'Unidad'], [CAJA, 'Caja de 100']] */
  const opcionesPres = p => Catalogo.opcionesPres(p);   // Fase 12.5

  // ============================================================
  //  PANTALLA: PROVEEDORES
  // ============================================================
  const fProv = { empresaId: '', buscar: '', porMarca: false, estado: 'ACTIVO' };
  /** Fase 12.5.13: PROVEEDORES.marcas = ids de MARCAS separados por coma. */
  const idsMarcas = p => txt(p && p.marcas).split(',').map(x => x.trim()).filter(Boolean);
  const nombresMarcas = (c, p) => idsMarcas(p).map(id => c.nombreMarca(id)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));

  App.pantalla('proveedores', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await alcance();
      vistaValida(fProv, a, true);
      if (!fProv.empresaId) { raiz.innerHTML = '<div class="titulo"><div><h1>Proveedores</h1></div></div>' + vacio('truck', 'Todavía no hay empresas.'); return; }
      const provs = await proveedoresDe(fProv.empresaId, true);
      const c = await Catalogo.cargar();
      const pp = await Datos.listar('PROVEEDOR_PRODUCTOS', x => activo(x));
      const nProd = new Map();
      pp.forEach(x => nProd.set(String(x.proveedor_id), (nProd.get(String(x.proveedor_id)) || 0) + 1));
      const pagado = await pagosPorCompra();
      const deuda = new Map();
      (await Datos.listar('COMPRAS', x => mismo(x.empresa_id, fProv.empresaId) && x.tipo_pago === 'CREDITO' && !anulado(x)))
        .forEach(x => deuda.set(String(x.proveedor_id), red((deuda.get(String(x.proveedor_id)) || 0) + saldoDe(x, pagado), 2)));
      const pend = await pendientesDe('PROVEEDORES');
      const nombreEmp = (a.empresas.find(e => mismo(e.id, fProv.empresaId)) || {}).nombre || '';

      raiz.innerHTML = '<div class="titulo"><div><h1>Proveedores</h1><p>' + esc(nombreEmp) + ' · ' + provs.filter(activo).length + ' activo(s). ' +
        'Son de toda la empresa (todas las sucursales).</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="exportar">' + ico('download') + 'Exportar Excel</button>' +
        '<button class="btn btn-principal" data-acc="nuevo">' + icoX('mas') + 'Nuevo proveedor</button></div></div>' +
        '<div class="filtros">' + selectorHtml(fProv, a, { soloEmpresa: true }) +
        '<div class="campo"><label for="pvBuscar">Buscar</label><input class="entrada" id="pvBuscar" value="' + esc(fProv.buscar) + '" autocomplete="off" placeholder="Nombre, NIT, contacto o teléfono">' +
          '<label class="check" style="margin-top:8px"><input type="checkbox" id="pvPorMarca"' + (fProv.porMarca ? ' checked' : '') + '><span>Buscar por marca</span></label></div>' +
        '<div class="campo corto"><label for="pvEstado">Mostrar</label>' + lista('pvEstado', [['ACTIVO', 'Activos'], ['INACTIVO', 'Inactivos'], ['TODOS', 'Todos']], fProv.estado) + '</div></div>' +
        '<div id="pvLista"></div>';

      const pintar = () => {
        const b = norm(fProv.buscar);
        const vista = provs.filter(p => (fProv.estado === 'TODOS' || (fProv.estado === 'INACTIVO') === (p.estado === 'INACTIVO')) &&
          (!b || norm([p.razon_social, p.nit, p.contacto, p.telefono].concat(fProv.porMarca ? nombresMarcas(c, p) : []).join(' ')).indexOf(b) >= 0));
        const cont = $('#pvLista', raiz);
        if (!provs.length) { cont.innerHTML = vacio('truck', '<b>Todavía no hay proveedores.</b><br>Créelos aquí o al registrar una compra.', '<button class="btn btn-principal" data-acc="nuevo" style="margin-top:12px">' + icoX('mas') + 'Nuevo proveedor</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ningún proveedor coincide.' + (b && !fProv.porMarca ? '<br>¿Es una marca? Active «Buscar por marca».' : '')); return; }
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Proveedor</th><th>Contacto</th><th>Condiciones</th>' +
          '<th class="num">Productos</th><th class="num">Deuda</th><th>Estado</th><th></th></tr></thead><tbody>' +
          vista.map(p => '<tr class="clic' + (activo(p) ? '' : ' inactivo') + '" data-acc="editar" data-id="' + esc(p.id) + '">' +
            '<td><b>' + esc(p.razon_social) + '</b>' + etiquetaEnvio(pend[p.id]) + (p.nit ? '<span class="sub">NIT ' + esc(p.nit) + '</span>' : '') +
              (txt(p.descripcion) ? '<span class="sub">' + esc(txt(p.descripcion).slice(0, 90)) + (txt(p.descripcion).length > 90 ? '…' : '') + '</span>' : '') +
              (nombresMarcas(c, p).length ? '<span class="sub"><b>Marcas:</b> ' + esc(nombresMarcas(c, p).join(', ')) + '</span>' : '') + '</td>' +
            '<td>' + esc(p.contacto || '—') + (p.telefono ? '<span class="sub">' + esc(p.telefono) + '</span>' : '') + '</td>' +
            '<td>' + (n0(p.plazo_pago_dias) > 0 ? '<span class="etiqueta naranja">Plazo ' + fmt(p.plazo_pago_dias) + (n0(p.plazo_pago_dias) === 1 ? ' día' : ' días') + '</span>' : '<span class="etiqueta verde">Pago al contado</span>') + (p.condiciones_pago ? '<span class="sub">' + esc(p.condiciones_pago) + '</span>' : '') + '</td>' +
            '<td class="num">' + (nProd.get(String(p.id)) || 0) + '</td>' +
            '<td class="num">' + (deuda.get(String(p.id)) > 0 ? '<b class="txt-rojo">' + bs(deuda.get(String(p.id))) + '</b>' : '<span class="suave">—</span>') + '</td>' +
            '<td>' + (activo(p) ? '<span class="etiqueta verde">Activo</span>' : '<span class="etiqueta roja">Inactivo</span>') + '</td>' +
            '<td class="acc"><div class="acciones-fila"><button class="btn btn-chico btn-borde" data-acc="productos" data-id="' + esc(p.id) + '">' + icoX('paquete') + 'Productos</button>' +
            '<button class="btn btn-chico btn-borde" data-acc="editar" data-id="' + esc(p.id) + '">Editar</button></div></td></tr>').join('') +
          '</tbody></table></div><p class="nota" style="margin-top:10px">' + vista.length + ' proveedor(es).</p>';
      };
      pintar();
      const iB = $('#pvBuscar', raiz);
      iB.oninput = () => { fProv.buscar = iB.value; pintar(); };
      const cM = $('#pvPorMarca', raiz);
      const guia = () => { iB.placeholder = fProv.porMarca ? 'Nombre, NIT, contacto, teléfono o marca' : 'Nombre, NIT, contacto o teléfono'; };
      guia();
      cM.onchange = () => { fProv.porMarca = cM.checked; guia(); pintar(); iB.focus(); };
      $('#pvEstado', raiz).onchange = e => { fProv.estado = e.target.value; pintar(); };
      enlazarSelector(raiz, fProv, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        ev.stopPropagation();
        const p = provs.find(x => mismo(x.id, b.dataset.id));
        switch (b.dataset.acc) {
          case 'nuevo': if (await formProveedor(null, fProv.empresaId)) App.refrescarContexto(); return;
          case 'editar': if (await formProveedor(p, fProv.empresaId)) App.refrescarContexto(); return;
          case 'productos': return productosProveedor(p);
          case 'exportar': return exportarProveedores(provs, nombreEmp, nProd, deuda);
        }
      };
    }
  });

  /** Crear / editar proveedor. Devuelve el id guardado (o null). */
  async function formProveedor(p, empresaId) {
    const c = await Catalogo.cargar();
    return new Promise(listo => {
      const nuevo = !p;
      p = p || {};
      const elegidas = idsMarcas(p);
      const f = App.modal({
        titulo: nuevo ? 'Nuevo proveedor' : 'Editar proveedor',
        html: '<div class="form-2">' +
          campo('vRazon', 'Nombre o razón social', p.razon_social, { req: true, clase: 'todo', attrs: ' maxlength="100" autocomplete="off"' }) +
          campo('vNit', 'NIT', p.nit, { attrs: ' maxlength="20" inputmode="numeric" autocomplete="off"' }) +
          campo('vContacto', 'Persona de contacto', p.contacto, { attrs: ' maxlength="60"' }) +
          campo('vTel', 'Teléfono', p.telefono, { tipo: 'tel', attrs: ' maxlength="30"' }) +
          campo('vEmail', 'Correo', p.email, { tipo: 'email', attrs: ' maxlength="80"' }) +
          campo('vDir', 'Dirección', p.direccion, { clase: 'todo', attrs: ' maxlength="150"' }) +
          '<div class="campo todo"><label for="vDesc">Descripción</label><textarea class="entrada" id="vDesc" rows="2" maxlength="300" placeholder="Opcional. Ej. Importador de herramientas, entrega los martes">' + esc(p.descripcion) + '</textarea></div>' +
          '<div class="campo todo" style="position:relative"><label for="vMarca">Marcas que maneja</label><div class="chips" id="vMarcasSel" style="margin:0 0 6px"></div>' +
            '<input class="entrada" id="vMarca" autocomplete="off" placeholder="Escriba para buscar una marca"><div class="dv-sug" id="vMarcaSug" style="top:100%;max-height:230px;overflow:auto"></div></div>' +
          campo('vCond', 'Condiciones de pago', p.condiciones_pago, { clase: 'todo', ph: 'Ej. Crédito 30 días · 2% de descuento por pronto pago', attrs: ' maxlength="150"' }) +
          // Fase 12.5.14: contado = plazo 0
          '<div class="campo todo"><label class="check"><input type="checkbox" id="vContado"' + (n0(p.plazo_pago_dias) > 0 ? '' : ' checked') + '><span><b>Pago al contado</b><small>Desmárquelo si el proveedor le da días de plazo.</small></span></label></div>' +
          campoNum('vPlazo', 'Plazo de pago (días)', n0(p.plazo_pago_dias), { ayuda: 'Se usa para la fecha de vencimiento de las compras a crédito.' }) +
          (nuevo ? '' : campoLista('vEstado', 'Estado', [['ACTIVO', 'Activo'], ['INACTIVO', 'Inactivo']], p.estado || 'ACTIVO')) +
          '</div><div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
          try {
            const razon = txt($('#vRazon', m).value);
            if (!razon) return mensaje(m, 'Escriba el nombre o razón social.');
            const otros = (await proveedoresDe(empresaId, true)).filter(x => !mismo(x.id, p.id));
            if (otros.some(x => norm(x.razon_social) === norm(razon))) return mensaje(m, 'Ya existe un proveedor con ese nombre.');
            const nit = txt($('#vNit', m).value);
            if (nit && otros.some(x => txt(x.nit) === nit) && !(await App.confirmar('NIT repetido', 'Otro proveedor tiene el NIT ' + nit + '. ¿Guardar igual?', 'Guardar'))) return false;
            const contado = $('#vContado', m).checked;
            const plazo = contado ? 0 : leerNumero(m, 'vPlazo', 'el plazo', { dec: 0 });
            if (!contado && !(n0(plazo) > 0)) return mensaje(m, 'Escriba los días de plazo, o marque «Pago al contado».');
            const fila = { razon_social: razon, nit: nit, contacto: txt($('#vContacto', m).value), telefono: txt($('#vTel', m).value),
              email: txt($('#vEmail', m).value), direccion: txt($('#vDir', m).value), condiciones_pago: txt($('#vCond', m).value), plazo_pago_dias: plazo,
              descripcion: txt($('#vDesc', m).value), marcas: elegidas.join(',') };
            if (nuevo) Object.assign(fila, { id: U.uuid(), empresa_id: empresaId, estado: 'ACTIVO' });
            else Object.assign(fila, { id: p.id, estado: $('#vEstado', m).value });
            await Datos.guardar('PROVEEDORES', fila);
            App.aviso('Proveedor guardado', 'ok');
            listo(fila.id);
            return true;
          } catch (e) { return mensaje(m, e.message || String(e)); }
        } }]
      });
      const cCont = $('#vContado', f), iPlazo = $('#vPlazo', f);
      let ultimo = n0(p.plazo_pago_dias) > 0 ? iPlazo.value : '';
      iPlazo.disabled = cCont.checked;
      cCont.onchange = () => {
        if (cCont.checked) { ultimo = n0(iPlazo.value) > 0 ? iPlazo.value : ultimo; iPlazo.value = '0'; }
        else iPlazo.value = ultimo;
        iPlazo.disabled = cCont.checked;
        if (!cCont.checked) iPlazo.focus();
      };
      // Marcas: se buscan y quedan como etiquetas con ✕
      const inp = $('#vMarca', f), sug = $('#vMarcaSug', f), sel = $('#vMarcasSel', f);
      const pintarSel = () => { sel.innerHTML = elegidas.map(id => '<button type="button" class="chip" data-quitar="' + esc(id) + '" title="Quitar">' + esc(c.nombreMarca(id) || '(marca borrada)') + ' ✕</button>').join('') || '<span class="suave">Ninguna</span>'; };
      const sugerir = () => {
        const q = norm(inp.value);
        const l = c.marcas.filter(x => activo(x) && elegidas.indexOf(String(x.id)) < 0 && (!q || norm(x.nombre).indexOf(q) >= 0)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
        sug.innerHTML = l.slice(0, 30).map(x => '<button type="button" data-marca="' + esc(x.id) + '"><b>' + esc(x.nombre) + '</b></button>').join('') ||
          '<small class="suave" style="padding:6px 10px">' + (q ? 'No existe esa marca. Se crean en Marcas.' : 'No quedan marcas por agregar.') + '</small>';
      };
      const agregar = id => { elegidas.push(String(id)); inp.value = ''; pintarSel(); sugerir(); };
      pintarSel();
      inp.onfocus = sugerir; inp.oninput = sugerir;
      inp.onblur = () => setTimeout(() => { sug.innerHTML = ''; inp.value = ''; }, 180);
      inp.onkeydown = ev => {
        if (ev.key === 'Escape' && sug.innerHTML) { ev.preventDefault(); ev.stopPropagation(); sug.innerHTML = ''; }
        if (ev.key === 'Enter') { ev.preventDefault(); const b = inp.value && $('[data-marca]', sug); if (b) agregar(b.dataset.marca); }
      };
      sug.onmousedown = ev => { const b = ev.target.closest('[data-marca]'); if (b) { ev.preventDefault(); agregar(b.dataset.marca); } };
      sel.onclick = ev => { const b = ev.target.closest('[data-quitar]'); if (b) { elegidas.splice(elegidas.indexOf(b.dataset.quitar), 1); pintarSel(); } };
    });
  }

  /** Productos que provee un proveedor (código del proveedor, último costo por unidad). */
  async function productosProveedor(pr) {
    const c = await Catalogo.cargar();
    const f = modalAncho({
      titulo: 'Productos de ' + pr.razon_social,
      html: '<p class="nota">Los productos se agregan solos al registrar compras (con el último costo). También puede agregarlos aquí. ' +
        'El <b>código del proveedor</b> es el que usa él en sus facturas.</p><div id="ppBuscador"></div><div id="ppLista"></div>',
      botones: [{ t: 'Exportar Excel', clase: 'btn-borde', accion: () => { exportar(); return false; } }, { t: 'Cerrar', clase: 'btn-principal' }]
    });
    let filas = [];
    const pintar = async () => {
      filas = (await Datos.listar('PROVEEDOR_PRODUCTOS', x => mismo(x.proveedor_id, pr.id))).filter(x => c.porId.has(String(x.producto_id)));
      const act = filas.filter(activo).sort((a, b) => porNombre(c.porId.get(String(a.producto_id)), c.porId.get(String(b.producto_id))));
      $('#ppLista', f).innerHTML = !act.length ? '<p class="vacio">Todavía no tiene productos.</p>'
        : '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Producto</th><th>Cód. proveedor</th><th class="num">Último costo (c/u)</th><th>Última compra</th><th></th></tr></thead><tbody>' +
          act.map(x => {
            const p = c.porId.get(String(x.producto_id));
            return '<tr><td><b>' + esc(p.nombre) + '</b><span class="sub">' + esc(p.codigo) + '</span></td>' +
              '<td><input class="entrada mini-num ancho" data-codprov="' + esc(x.id) + '" value="' + esc(x.codigo_proveedor || '') + '" maxlength="30"></td>' +
              '<td class="num">' + (n0(x.ultimo_costo) ? bs(x.ultimo_costo) : '—') + '</td><td>' + fechaCorta(x.ultima_compra_en) + '</td>' +
              '<td class="acc"><button class="btn btn-icono" data-quitar="' + esc(x.id) + '" title="Quitar" aria-label="Quitar">' + icoX('quitar') + '</button></td></tr>';
          }).join('') + '</tbody></table></div><p class="nota" style="margin-top:8px">' + act.length + ' producto(s).</p>';
    };
    buscadorProductos($('#ppBuscador', f), {
      sucursalId: () => (App.contexto.sucursal || {}).id || '',
      alElegir: async p => {
        const ya = filas.find(x => mismo(x.producto_id, p.id));
        if (ya && activo(ya)) { App.aviso('Ya está en la lista.', 'info', 2); return; }
        await Datos.guardar('PROVEEDOR_PRODUCTOS', ya ? { id: ya.id, estado: 'ACTIVO' }
          : { id: U.uuid(), proveedor_id: pr.id, producto_id: p.id, codigo_proveedor: '', ultimo_costo: '', ultima_compra_en: '', estado: 'ACTIVO' });
        pintar();
      }
    });
    f.addEventListener('change', async ev => {
      const i = ev.target.closest('[data-codprov]');
      if (!i) return;
      await Datos.guardar('PROVEEDOR_PRODUCTOS', { id: i.dataset.codprov, codigo_proveedor: txt(i.value) });
      App.aviso('Código del proveedor guardado', 'ok', 2);
    });
    f.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-quitar]');
      if (!b) return;
      await Datos.guardar('PROVEEDOR_PRODUCTOS', { id: b.dataset.quitar, estado: 'INACTIVO' });
      pintar();
    });
    function exportar() {
      const act = filas.filter(activo).map(x => ({ x: x, p: c.porId.get(String(x.producto_id)) })).sort((a, b) => porNombre(a.p, b.p));
      Excel.descargar('Productos_' + Excel.nombreArchivo(pr.razon_social) + '_' + hoy() + '.xlsx', [{
        nombre: 'Productos', titulo: 'Productos de ' + pr.razon_social, subtitulo: fechaCorta(hoy()) + ' · ' + act.length + ' producto(s)',
        columnas: [{ t: 'Código', w: 12 }, { t: 'Nombre', w: 42 }, { t: 'Marca', w: 16 }, { t: 'Unidad', w: 9 }, { t: 'Cód. proveedor', w: 16 },
          { t: 'Último costo (c/u)', w: 14, tipo: 'bs' }, { t: 'Última compra', w: 12 }],
        filas: act.map(o => [txt(o.p.codigo), txt(o.p.nombre), c.nombreMarca(o.p.marca_id), textoUnid(o.p), txt(o.x.codigo_proveedor),
          n0(o.x.ultimo_costo) || '', o.x.ultima_compra_en ? fechaCorta(o.x.ultima_compra_en) : ''])
      }]);
    }
    pintar();
  }

  async function exportarProveedores(provs, empresa, nProd, deuda) {
    const c = await Catalogo.cargar();
    Excel.descargar('Proveedores_' + Excel.nombreArchivo(empresa) + '_' + hoy() + '.xlsx', [{
      nombre: 'Proveedores', titulo: 'Proveedores · ' + empresa, subtitulo: fechaCorta(hoy()) + ' · ' + provs.length + ' proveedor(es)',
      columnas: [{ t: 'Razón social', w: 32 }, { t: 'NIT', w: 14 }, { t: 'Contacto', w: 20 }, { t: 'Teléfono', w: 14 }, { t: 'Correo', w: 24 },
        { t: 'Dirección', w: 30 }, { t: 'Condiciones de pago', w: 30 }, { t: 'Plazo (días)', w: 10, tipo: 'num' }, { t: 'Productos', w: 10, tipo: 'num' },
        { t: 'Deuda', w: 13, tipo: 'bs' }, { t: 'Estado', w: 10 }, { t: 'Descripción', w: 36 }, { t: 'Marcas', w: 36 }],
      filas: provs.map(p => [txt(p.razon_social), txt(p.nit), txt(p.contacto), txt(p.telefono), txt(p.email), txt(p.direccion), txt(p.condiciones_pago),
        n0(p.plazo_pago_dias) || 'Contado', nProd.get(String(p.id)) || 0, deuda.get(String(p.id)) || 0, p.estado === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO', txt(p.descripcion), nombresMarcas(c, p).join(', ')])
    }]);
  }

  // ============================================================
  //  COMPRAS: cálculo del transporte y del costo final por unidad
  // ============================================================
  /**
   * Formas de cobrar / repartir el transporte (COMPRAS.metodo_prorrateo):
   *  POR_CAJA  Monto fijo por caja: transporte total = monto × total de cajas; cada línea paga monto × sus cajas.
   *  CAJAS     Monto total repartido según la cantidad de cajas de cada línea.
   *  VOLUMEN   Monto total repartido según los m³ que ocupa cada línea (cajas × medidas de la caja del catálogo).
   *  VALOR     Monto total repartido según el valor (Bs) de la mercadería de cada línea.
   * Costo de esta compra por unidad = (subtotal de la línea + su transporte) ÷ unidades.
   */
  const METODOS = [['NINGUNO', 'Sin transporte'], ['POR_CAJA', 'Monto fijo por caja'], ['CAJAS', 'Monto total, repartido por cantidad de cajas'],
    ['VOLUMEN', 'Monto total, repartido por volumen (m³)'], ['VALOR', 'Monto total, repartido por valor de la mercadería']];
  const NOMBRE_METODO = { NINGUNO: 'sin transporte', POR_CAJA: 'monto por caja', CAJAS: 'por cajas', VOLUMEN: 'por volumen', VALOR: 'por valor' };
  const METODOS_OK = ['POR_CAJA', 'CAJAS', 'VOLUMEN', 'VALOR'];

  /** Costo de UNA presentación de la línea. l.costoPor: 'UNIDAD' (escrito por unidad) o 'PRES' (por caja/paquete). */
  function costoPresDe(l, fac) {
    if (l.costoIn !== undefined) { const v = n0(l.costoIn); return l.costoPor === 'UNIDAD' ? red(v * fac, 4) : red(v, 4); }
    return red(n0(l.costoPres), 4);
  }
  /** Cajas de una línea: unidades ÷ unidades por caja. Si el producto no tiene caja, cada presentación cuenta como 1 caja. */
  function cajasAuto(p, unidades, cant) {
    const upc = n0(p.unidades_por_caja);
    return upc > 1 ? red(unidades / upc, 4) : red(cant, 4);
  }

  /**
   * lineas: [{ p, presentacion, cantidad, costoIn, costoPor ('UNIDAD'|'PRES') | costoPres, cajas (manual, opcional), mixta (id) }]
   * tr: { metodo, monto, mixtas: [{ id, nombre, cajas, reparto: 'UNIDADES'|'VALOR', ancho, alto, prof }] }
   */
  function calcularCompra(lineas, tr) {
    tr = tr || {};
    const monto = red(n0(tr.monto != null ? tr.monto : tr.gasto), 2);
    const metodo = monto > 0 && METODOS_OK.indexOf(tr.metodo) >= 0 ? tr.metodo : 'NINGUNO';
    const mixtas = tr.mixtas || [];
    const r = lineas.map(l => {
      const fac = Catalogo.factor(l.p, l.presentacion);
      const cant = n0(l.cantidad);
      const unidades = red(cant * fac, 3);
      const costoPres = costoPresDe(l, fac);
      const subtotal = red(cant * costoPres, 2);
      const mixta = l.mixta && mixtas.some(m => m.id === l.mixta) ? l.mixta : '';
      const auto = cajasAuto(l.p, unidades, cant);
      const manual = mixta ? null : num(l.cajas);
      const cajas = manual !== null && manual >= 0 ? red(manual, 4) : auto;
      const vc = volumenCaja(l.p);
      return Object.assign({}, l, { fac: fac, cant: cant, unidades: unidades, costoPres: costoPres, costoUnidad: fac ? red(costoPres / fac, 4) : 0,
        subtotal: subtotal, mixta: mixta, cajasAuto: auto, cajas: mixta ? 0 : cajas, vol: !mixta && vc ? red(cajas * vc, 6) : 0, transporte: 0, costoFinal: 0 });
    });
    // Cajas mixtas: la(s) caja(s) se reparten entre sus productos por unidades o por valor
    mixtas.forEach(m => {
      const miembros = r.filter(x => x.mixta === m.id && x.cant > 0);
      const peso = x => m.reparto === 'VALOR' ? x.subtotal : x.unidades;
      const tot = miembros.reduce((s, x) => s + peso(x), 0);
      const nc = n0(m.cajas) > 0 ? n0(m.cajas) : 1;
      const vm = n0(m.ancho) * n0(m.alto) * n0(m.prof) / 1e6;
      miembros.forEach(x => {
        const parte = tot > 0 ? peso(x) / tot : 1 / miembros.length;
        x.cajas = red(nc * parte, 4);
        x.cajasAuto = x.cajas;
        x.vol = vm ? red(nc * vm * parte, 6) : 0;
      });
    });
    const totalCajas = red(r.reduce((s, x) => s + x.cajas, 0), 4);
    const gasto = metodo === 'NINGUNO' ? 0 : metodo === 'POR_CAJA' ? red(monto * totalCajas, 2) : monto;
    const peso = x => metodo === 'VOLUMEN' ? x.vol : metodo === 'VALOR' ? x.subtotal : metodo === 'NINGUNO' ? 0 : x.cajas;
    const totalPeso = r.reduce((s, x) => s + peso(x), 0);
    const faltanMedidas = metodo === 'VOLUMEN' ? r.filter(x => x.cant > 0 && !x.vol) : [];
    if (gasto > 0 && totalPeso > 0) {
      let ultimo = -1;
      r.forEach((x, i) => { if (peso(x) > 0) ultimo = i; });
      let resto = gasto;
      r.forEach((x, i) => {
        if (peso(x) <= 0) return;
        x.transporte = i === ultimo ? red(resto, 2) : red(gasto * peso(x) / totalPeso, 2);
        resto = red(resto - x.transporte, 2);
      });
    }
    r.forEach(x => { x.costoFinal = x.unidades > 0 ? red((x.subtotal + x.transporte) / x.unidades, 4) : 0; });
    const subtotal = red(r.reduce((s, x) => s + x.subtotal, 0), 2);
    const totalVol = red(r.reduce((s, x) => s + x.vol, 0), 6);
    return { lineas: r, metodo: metodo, monto: monto, gasto: gasto, subtotal: subtotal, totalPeso: totalPeso, totalCajas: totalCajas, totalVol: totalVol,
      faltanMedidas: faltanMedidas.map(x => x.p), faltanLineas: faltanMedidas, total: red(subtotal + gasto, 2), mixtas: mixtas };
  }
  /** Texto que explica la cuenta del transporte (se muestra debajo del monto). */
  function explicarTransporte(calc) {
    if (calc.metodo === 'NINGUNO') return 'Sin gasto de transporte.';
    if (calc.metodo === 'POR_CAJA') return bs(calc.monto) + ' × ' + fmt(calc.totalCajas, 2) + ' caja(s) = ' + bs(calc.gasto) + ' de transporte en total.';
    if (calc.metodo === 'CAJAS') return bs(calc.gasto) + ' ÷ ' + fmt(calc.totalCajas, 2) + ' caja(s) = ' + (calc.totalCajas ? bs(red(calc.gasto / calc.totalCajas, 2)) : '—') + ' por caja.';
    if (calc.metodo === 'VOLUMEN') return bs(calc.gasto) + ' ÷ ' + fmt(calc.totalVol, 4) + ' m³ = ' + (calc.totalVol ? bs(red(calc.gasto / calc.totalVol, 2)) : '—') + ' por m³.';
    return bs(calc.gasto) + ' = ' + (calc.subtotal ? fmt(calc.gasto / calc.subtotal * 100, 2) : '—') + ' % del valor de la mercadería (a cada producto se le suma ese %).';
  }

  /** Precio de adquisición aproximado después de la compra (el servidor lo calcula de verdad al sincronizar). */
  function costoPonderado(stock, costo, unidades, costoNuevo) {
    const base = Math.max(Number(stock) || 0, 0);
    return base > 0 && costo > 0 ? (base * costo + unidades * costoNuevo) / (base + unidades) : costoNuevo;
  }

  /**
   * Productos cuyo precio de adquisición cambia con una compra (para revisar los precios de venta).
   * calc = resultado de calcularCompra; stock = Map producto → unidades; ps = Map producto → fila de PRODUCTOS_SUCURSAL.
   */
  function cambiosPorCompra(calc, stock, ps, documento, numero) {
    const porProd = new Map();
    calc.lineas.forEach(x => {
      if (!(x.unidades > 0) || !(x.costoFinal > 0)) return;
      const k = String(x.p.id);
      const fila = ps.get(k);
      if (!fila) return;
      const o = porProd.get(k) || { p: x.p, ps: fila, antes: n0(fila.costo_promedio), stock: stock.get(k) || 0 };
      o.nuevo = costoPonderado(o.stock, o.nuevo != null ? o.nuevo : o.antes, x.unidades, x.costoFinal);
      o.stock += x.unidades;
      porProd.set(k, o);
    });
    return Array.from(porProd.values()).filter(o => Math.abs(red(o.nuevo, 4) - o.antes) >= 0.005 &&
      (n0(o.ps.precio_unidad) > 0 || n0(o.ps.precio_mayor) > 0 || n0(o.ps.precio_caja) > 0))
      .map(o => ({ p: o.p, ps: o.ps, antes: o.antes, nuevo: red(o.nuevo, 4), documento: documento, numero: numero }));
  }

  // ============================================================
  //  REVISAR PRECIOS DE VENTA (cuando cambia el precio de adquisición)
  //  Se mantiene el % de ganancia de cada precio: nuevo = actual × (adquisición nueva ÷ adquisición anterior),
  //  redondeado HACIA ARRIBA (0,10 / 0,50 / 1 Bs). El precio de adquisición no se redondea.
  // ============================================================
  const editaPrecios = () => rol() === AG || rol() === ADM;
  const PASOS_REDONDEO = [['0.1', 'Hacia arriba a 0,10'], ['0.5', 'Hacia arriba a 0,50'], ['1', 'Hacia arriba a 1 Bs']];
  const pasoGuardado = () => { try { const v = localStorage.getItem('ferreteria_redondeo'); return ['0.1', '0.5', '1'].indexOf(v) >= 0 ? v : '0.1'; } catch (e) { return '0.1'; } };
  const haciaArriba = (x, paso) => paso > 0 ? red(Math.ceil(red(x / paso, 6)) * paso, 2) : red(x, 2);
  const pct = (precio, costo) => costo > 0 && precio > 0 ? fmt((precio / costo - 1) * 100, 1) + ' %' : '';

  /**
   * cambios: [{ p, ps, antes, nuevo, documento, numero, sucNombre }]
   * op: { aprox: true (antes de sincronizar), titulo }
   * Devuelve una promesa que termina al cerrar la ventana.
   */
  function revisarPrecios(cambios, op) {
    op = op || {};
    return new Promise(listo => {
      if (!cambios.length) { listo(false); return; }
      const varias = new Set(cambios.map(x => String(x.ps.sucursal_id))).size > 1;
      const f = modalAncho({
        titulo: op.titulo || 'Actualizar precios de venta',
        html: (op.subtitulo ? '<div class="doc-cabeza">' + op.subtitulo + '</div>' : '') +
          '<p class="nota">El precio de adquisición cambió' + (op.aprox ? ' (valor aproximado: el exacto lo calcula el servidor al sincronizar)' : '') + '. ' +
          'Los precios nuevos mantienen el mismo % de ganancia y se redondean hacia arriba.</p>' +
          '<div class="msg msg-info"><b>Marque los productos que desea actualizar precios</b> — los que no se marquen no se actualizará el precio.</div>' +
          '<div class="filtros"><div class="campo corto"><label for="rpPaso">Redondeo</label>' + lista('rpPaso', PASOS_REDONDEO, pasoGuardado()) + '</div>' +
          '<div class="acciones-fila" style="align-self:flex-end"><button type="button" class="btn btn-chico btn-borde" data-todos="1">Marcar todos</button>' +
          '<button type="button" class="btn btn-chico btn-borde" data-todos="0">Quitar marcas</button></div></div>' +
          '<div id="rpLista"></div>' +
          '<p class="nota" style="margin:12px 0 0">Si pulsa <b>NO Actualizar Precios Ahora</b>, ningún precio cambia y estos productos quedan marcados <b>"Revisar precios"</b> para hacerlo después.</p>' +
          '<div class="f-msg"></div>',
        botones: [{ t: 'NO Actualizar Precios Ahora', accion: () => { listo(false); } }, { t: 'Actualizar marcados', clase: 'btn-principal', accion: m => guardar(m) }]
      });
      const botonOk = $$('footer .btn', f).pop();
      const ponerBoton = () => { botonOk.textContent = marcados.size ? 'Actualizar ' + marcados.size + ' precio(s)' : 'Mantener los precios'; };
      const marcados = new Set();
      cambios.forEach((x, i) => { if (x.antes > 0) marcados.add(i); });
      const calcular = (x, paso) => {
        const factor = x.antes > 0 ? x.nuevo / x.antes : 0;
        const upc = n0(x.p.unidades_por_caja) > 1 ? n0(x.p.unidades_por_caja) : 1;
        const nuevoP = v => n0(v) > 0 && factor ? haciaArriba(n0(v) * factor, paso) : '';
        const cajaU = n0(x.ps.precio_caja) > 0 && factor ? haciaArriba(n0(x.ps.precio_caja) / upc * factor, paso) : '';
        return { pu: nuevoP(x.ps.precio_unidad), pm: nuevoP(x.ps.precio_mayor), pcU: cajaU, pc: cajaU === '' ? '' : red(cajaU * upc, 2), upc: upc };
      };
      const celda = (actual, nuevo, costoNuevo, sufijo) => n0(actual) > 0
        ? bs(actual) + (sufijo || '') + ' → <b>' + bs(nuevo) + '</b><span class="sub">' + pct(nuevo, costoNuevo) + ' de ganancia</span>' : '<span class="suave">—</span>';
      const pintar = () => {
        const paso = Number($('#rpPaso', f).value);
        ponerBoton();
        $('#rpLista', f).innerHTML = '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Actualizar</th><th>Producto</th>' +
          '<th class="num">P. adquisición</th><th class="num">Precio unidad</th><th class="num">Precio mayor</th><th class="num">Caja cerrada (c/u)</th></tr></thead><tbody>' +
          cambios.map((x, i) => {
            const n = calcular(x, paso);
            const ok = x.antes > 0;
            return '<tr><td><input type="checkbox" data-i="' + i + '"' + (marcados.has(i) ? ' checked' : '') + (ok ? '' : ' disabled') + ' style="width:19px;height:19px"></td>' +
              '<td><b>' + esc(x.p.nombre) + '</b><span class="sub">' + esc(x.p.codigo) + (varias && x.sucNombre ? ' · ' + esc(x.sucNombre) : '') + '</span></td>' +
              '<td class="num">' + (x.antes > 0 ? bs(red(x.antes, 2)) : '—') + ' → <b>' + bs(red(x.nuevo, 2)) + '</b>' + (op.aprox ? '<span class="sub">aprox.</span>' : '') + '</td>' +
              (ok ? '<td class="num">' + celda(x.ps.precio_unidad, n.pu, x.nuevo) + '</td><td class="num">' + celda(x.ps.precio_mayor, n.pm, x.nuevo) + '</td>' +
                '<td class="num">' + (n0(x.ps.precio_caja) > 0 ? bs(red(n0(x.ps.precio_caja) / n.upc, 2)) + ' → <b>' + bs(n.pcU) + '</b><span class="sub">Caja: ' + bs(n.pc) + ' · ' + pct(n.pcU, x.nuevo) + '</span>' : '<span class="suave">—</span>') + '</td>'
                : '<td colspan="3" class="suave">No tenía precio de adquisición: no se puede mantener el %. Use "Calcular precios" en el producto.</td>') + '</tr>';
          }).join('') + '</tbody></table></div>';
      };
      f.addEventListener('change', ev => {
        const i = ev.target.dataset && ev.target.dataset.i;
        if (i != null) { if (ev.target.checked) marcados.add(Number(i)); else marcados.delete(Number(i)); ponerBoton(); }
        if (ev.target.id === 'rpPaso') pintar();
      });
      f.addEventListener('click', ev => {
        const b = ev.target.closest('[data-todos]');
        if (!b) return;
        marcados.clear();
        if (b.dataset.todos === '1') cambios.forEach((x, i) => { if (x.antes > 0) marcados.add(i); });
        pintar();
      });
      pintar();

      async function guardar(m) {
        try {
          const paso = Number($('#rpPaso', m).value);
          const regs = [];
          cambios.forEach((x, i) => {
            if (marcados.has(i) && x.antes > 0) {
              const n = calcular(x, paso);
              const fila = { id: x.ps.id, revisar_precios: 'NO', _origen: 'COMPRA', _documento: x.documento || '',
                _motivo: 'Nuevo precio de adquisición ' + bs(red(x.nuevo, 2)) + (x.numero ? ' (' + x.numero + ')' : '') + ' · se mantiene el % de ganancia' };
              if (n.pu !== '') fila.precio_unidad = n.pu;
              if (n.pm !== '') fila.precio_mayor = n.pm;
              if (n.pc !== '') fila.precio_caja = n.pc;
              regs.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: fila });
            } else {
              // No marcado = el usuario decidió conservar el precio: deja de estar "por revisar"
              regs.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: { id: x.ps.id, revisar_precios: 'NO' } });
            }
          });
          try { localStorage.setItem('ferreteria_redondeo', String($('#rpPaso', m).value)); } catch (e) { /* sin almacenamiento */ }
          if (!regs.length) { listo(false); return true; }
          await Datos.guardarVarios(regs);
          const n = regs.filter(r => r.fila.precio_unidad != null || r.fila.precio_mayor != null || r.fila.precio_caja != null).length;
          App.aviso(n ? n + ' producto(s) con precios nuevos' : 'Se mantienen los precios', 'ok');
          listo(true);
          await App.refrescarContexto();
          return true;
        } catch (e) { return mensaje(m, e.message || String(e)); }
      }
    });
  }

  /** Productos marcados "Revisar precios" (los marca el servidor cuando una compra cambia el precio de adquisición). */
  async function cambiosPendientes(sucursalIds) {
    const ids = new Set(sucursalIds.map(String));
    const c = await Catalogo.cargar();
    const filas = await Datos.listar('PRODUCTOS_SUCURSAL', x => ids.has(String(x.sucursal_id)) && x.revisar_precios === 'SI' && x.estado !== 'INACTIVO');
    if (!filas.length) return [];
    const hist = await Datos.listar('HISTORIAL_CAMBIOS', h => ids.has(String(h.sucursal_id)));
    const sucs = new Map((await Datos.listar('SUCURSALES')).map(s => [String(s.id), s.nombre]));
    return filas.map(ps => {
      const p = c.porId.get(String(ps.producto_id));
      if (!p) return null;
      const propios = hist.filter(h => mismo(h.producto_id, ps.producto_id) && mismo(h.sucursal_id, ps.sucursal_id));
      const ultimoPrecio = propios.filter(h => /^precio_/.test(String(h.campo))).reduce((mx, h) => String(h.creado_en) > mx ? String(h.creado_en) : mx, '');
      const compras = propios.filter(h => h.campo === 'costo_promedio' && h.origen === 'COMPRA' && String(h.creado_en) > ultimoPrecio)
        .sort((a, b) => String(a.creado_en).localeCompare(String(b.creado_en)));
      const antes = compras.length ? n0(compras[0].valor_anterior) : 0;
      return { p: p, ps: ps, antes: antes, nuevo: n0(ps.costo_promedio), documento: compras.length ? compras[compras.length - 1].documento_id : '',
        numero: '', sucNombre: sucs.get(String(ps.sucursal_id)) || '' };
    }).filter(Boolean).sort((a, b) => porNombre(a.p, b.p));
  }

  /**
   * Arma los registros de una compra (no guarda).
   * op: { suc, proveedor (fila o null), fecha (ISO), nroDoc, tipoPago, vence ('AAAA-MM-DD'), observacion, calc, enDeuda, origen }
   */
  async function registrosCompra(op) {
    const suc = op.suc;
    const id = op.borradorId || U.uuid();   // Fase 12.5.15: la compra terminada usa el id del borrador (terminarla dos veces no duplica el stock)
    const numero = await Datos.numero('CMP', suc.id);
    const total = red(op.calc.subtotal + (op.enDeuda ? op.calc.gasto : 0), 2);
    const ahora = U.ahoraISO();
    const previos = [], cuerpo = [], despues = [];
    cuerpo.push({ tabla: 'COMPRAS', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, proveedor_id: op.proveedor ? op.proveedor.id : '',
      fecha: op.fecha, nro_doc_proveedor: op.nroDoc || '', tipo_pago: op.tipoPago, fecha_vencimiento: op.tipoPago === 'CREDITO' ? op.vence : '',
      subtotal: op.calc.subtotal, gasto_transporte: op.calc.gasto, metodo_prorrateo: op.calc.metodo, total: total,
      observacion: op.observacion || '', estado: 'ACTIVO', responsable: op.responsable || '' } });
    const psSuc = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id))).map(x => [String(x.producto_id), x]));
    const pp = op.proveedor ? new Map((await Datos.listar('PROVEEDOR_PRODUCTOS', x => mismo(x.proveedor_id, op.proveedor.id))).map(x => [String(x.producto_id), x])) : new Map();
    const vistos = new Set();
    const obs = (op.origen === 'IMPORTACION' ? 'Importación · ' : '') + (op.proveedor ? op.proveedor.razon_social : 'Compra sin proveedor');
    const nombreMixta = id2 => ((op.calc.mixtas || []).find(m => m.id === id2) || {}).nombre || '';
    op.calc.lineas.forEach((x, iL) => {
      if (!(x.unidades > 0)) return;
      const detId = op.borradorId ? id + '-d' + iL : U.uuid();
      cuerpo.push({ tabla: 'COMPRAS_DETALLE', fila: { id: detId, compra_id: id, producto_id: x.p.id, presentacion: x.presentacion, cantidad: x.cant,
        factor: x.fac, cantidad_unidades: x.unidades, costo_presentacion: x.costoPres, subtotal: x.subtotal, cajas_equivalentes: x.cajas,
        volumen_m3: x.vol, transporte_asignado: x.transporte, costo_final_unidad: x.costoFinal } });
      cuerpo.push({ tabla: 'MOVIMIENTOS', fila: { id: op.borradorId ? id + '-m' + iL : U.uuid(), fecha: ahora, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: x.p.id,
        tipo: 'COMPRA', cantidad: x.unidades, costo_unitario: x.costoFinal > 0 ? x.costoFinal : '', precio_unitario: '', documento_tipo: 'COMPRA',
        documento_id: id, documento_numero: numero, detalle_id: detId, anula_movimiento_id: '',
        observacion: obs + (x.mixta ? ' · ' + nombreMixta(x.mixta) : '') } });
      const pid = String(x.p.id);
      if (vistos.has(pid)) return;
      vistos.add(pid);
      const ps = psSuc.get(pid);
      // Si el producto no estaba asignado a la sucursal, se asigna (antes de la compra)
      if (!ps) previos.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: { id: U.uuid(), empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: x.p.id,
        ubicacion: '', stock_minimo: '', producto_especial: 'NO', estado: 'ACTIVO' } });
      else if (ps.estado === 'INACTIVO') previos.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: { id: ps.id, estado: 'ACTIVO', _origen: 'COMPRA', _motivo: 'Compra ' + numero } });
      if (op.proveedor) {
        const e = pp.get(pid);
        const datos = { ultima_compra_en: op.fecha, estado: 'ACTIVO' };
        if (x.costoUnidad > 0) datos.ultimo_costo = x.costoUnidad;
        despues.push({ tabla: 'PROVEEDOR_PRODUCTOS', fila: e ? Object.assign({ id: e.id }, datos)
          : Object.assign({ id: U.uuid(), proveedor_id: op.proveedor.id, producto_id: x.p.id, codigo_proveedor: '', ultimo_costo: '' }, datos) });
      }
    });
    return { regs: previos.concat(cuerpo, despues), id: id, numero: numero, total: total };
  }

  /** Movimientos que revierten (ANULACION) los movimientos de un documento. */
  async function movimientosAnulacion(docId, motivo) {
    const todos = await Datos.listar('MOVIMIENTOS', m => mismo(m.documento_id, docId));
    const yaAnulados = new Set(todos.filter(m => m.tipo === 'ANULACION').map(m => String(m.anula_movimiento_id)));
    const ahora = U.ahoraISO();
    return todos.filter(m => m.tipo !== 'ANULACION' && !yaAnulados.has(String(m.id))).map(m => ({ tabla: 'MOVIMIENTOS', fila: {
      id: U.uuid(), fecha: ahora, empresa_id: m.empresa_id, sucursal_id: m.sucursal_id, producto_id: m.producto_id, tipo: 'ANULACION',
      cantidad: red(-Number(m.cantidad), 6), costo_unitario: m.costo_unitario == null ? '' : m.costo_unitario, precio_unitario: '',
      documento_tipo: m.documento_tipo, documento_id: docId, documento_numero: m.documento_numero, detalle_id: m.detalle_id,
      anula_movimiento_id: m.id, observacion: 'Anulación: ' + motivo } }));
  }

  // ============================================================
  //  PANTALLA: COMPRAS / INGRESOS
  // ============================================================
  const fCmp = { empresaId: '', sucursalId: '', proveedor: '', responsable: '', estado: 'ACTIVO', pago: '', buscar: '', desde: '', hasta: '', limite: 50 };

  App.pantalla('compras', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await alcance();
      vistaValida(fCmp, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Compras / ingresos</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fCmp, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const compras = (await Datos.listar('COMPRAS', x => ids.has(String(x.sucursal_id)))).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)) || String(y.numero).localeCompare(String(x.numero)));
      const provs = await proveedoresDe(fCmp.empresaId, true);
      const nomProv = id => (provs.find(p => mismo(p.id, id)) || {}).razon_social || '';
      const pagado = await pagosPorCompra();
      const pend = await pendientesDe('COMPRAS');
      // Fase 12.5.15: compras guardadas sin terminar (pestaña aparte: no cuentan en stock, deudas ni reportes)
      const sinTerminar = (await Datos.listar('COMPRAS_BORRADOR', x => ids.has(String(x.sucursal_id)) && x.estado === 'BORRADOR')).sort((x, y) => String(y.actualizado_en || y.creado_en).localeCompare(String(x.actualizado_en || x.creado_en)));
      const pendB = await pendientesDe('COMPRAS_BORRADOR');
      const nomUsuB = await nombresUsuarios();
      const respUsados = compras.map(x => txt(x.responsable)).filter((v, i, l) => v && l.indexOf(v) === i).sort((x, y) => x.localeCompare(y, 'es'));
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      // Texto de los productos de cada compra (para buscar por código o nombre de producto)
      const cat = await Catalogo.cargar();
      const textoProd = new Map();
      (await Datos.listar('COMPRAS_DETALLE')).forEach(d => {
        const p = cat.porId.get(String(d.producto_id));
        if (p) textoProd.set(String(d.compra_id), (textoProd.get(String(d.compra_id)) || '') + ' ' + p.codigo + ' ' + p.nombre);
      });
      const mes = hoy().slice(0, 7);
      const delMes = compras.filter(x => !anulado(x) && String(x.fecha).slice(0, 7) === mes);
      const porPagar = compras.reduce((s, x) => s + Math.max(saldoDe(x, pagado), 0), 0);
      const vencidas = compras.filter(x => saldoDe(x, pagado) > 0.005 && x.fecha_vencimiento && diasHasta(x.fecha_vencimiento) < 0);
      const porRevisar = editaPrecios() ? (await Datos.listar('PRODUCTOS_SUCURSAL', x => ids.has(String(x.sucursal_id)) && x.revisar_precios === 'SI' && x.estado !== 'INACTIVO')).length : 0;

      raiz.innerHTML = '<div class="titulo"><div><h1>Compras / ingresos</h1><p>Mercadería que entra a la sucursal. El transporte se reparte por cajas o por volumen ' +
        'y el precio de adquisición se recalcula solo (promedio ponderado).</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="exportar">' + ico('download') + 'Exportar Excel</button>' +
        '<button class="btn btn-principal" data-acc="nueva">' + icoX('mas') + 'Nueva compra</button></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Compras de este mes</span><b class="cifra">' + delMes.length + '</b></div>' +
        '<div class="tarjeta tile"><span>Total del mes</span><b class="cifra chica">' + bs(delMes.reduce((s, x) => s + n0(x.subtotal) + n0(x.gasto_transporte), 0)) + '</b></div>' +
        '<a class="tarjeta tile" href="#/cuentas-pagar"><span>Por pagar (crédito)</span><b class="cifra chica' + (porPagar > 0 ? ' amarilla' : '') + '">' + bs(porPagar) + '</b></a>' +
        '<a class="tarjeta tile" href="#/cuentas-pagar"><span>Compras vencidas</span><b class="cifra' + (vencidas.length ? ' roja' : '') + '">' + vencidas.length + '</b></a>' +
        (editaPrecios() ? '<button class="tarjeta tile" data-acc="revisar"><span>Precios por revisar</span><b class="cifra' + (porRevisar ? ' amarilla' : '') + '">' + porRevisar + '</b></button>' : '') + '</div>' +
        '<div class="filtros">' + selectorHtml(fCmp, a, { todas: true }) +
        '<div class="campo"><label for="cmBuscar">Buscar</label><input class="entrada" id="cmBuscar" value="' + esc(fCmp.buscar) + '" autocomplete="off" placeholder="Número, factura, proveedor o producto (código o nombre)"></div>' +
        '<div class="campo corto"><label for="cmPeriodo">Periodo</label>' + lista('cmPeriodo', [['', 'Elegir…'], ['HOY', 'Hoy'], ['SEMANA', 'Últimos 7 días'], ['MES', 'Este mes'],
          ['MES_ANT', 'Mes pasado'], ['TODO', 'Todas las fechas']], '') + '</div>' +
        '<div class="campo corto"><label for="cmProv">Proveedor</label>' + lista('cmProv', [['', 'Todos']].concat(provs.map(p => [p.id, p.razon_social])), fCmp.proveedor) + '</div>' +
        (respUsados.length ? '<div class="campo corto"><label for="cmResp">Responsable</label>' + lista('cmResp', [['', 'Todos']].concat(respUsados.map(v => [v, v])), fCmp.responsable) + '</div>' : '') +
        '<div class="campo corto"><label for="cmPago">Pago</label>' + lista('cmPago', [['', 'Todos'], ['CONTADO', 'Contado'], ['CREDITO', 'Crédito']], fCmp.pago) + '</div>' +
        '<div class="campo corto"><label for="cmEstado">Estado</label>' + lista('cmEstado', [['ACTIVO', 'Vigentes'], ['ANULADO', 'Anuladas'], ['TODOS', 'Todas']], fCmp.estado) + '</div>' +
        '<div class="campo corto"><label for="cmDesde">Desde</label><input class="entrada" type="date" id="cmDesde" value="' + esc(fCmp.desde) + '"></div>' +
        '<div class="campo corto"><label for="cmHasta">Hasta</label><input class="entrada" type="date" id="cmHasta" value="' + esc(fCmp.hasta) + '"></div></div>' +
        (sinTerminar.length ? '<div class="compras-sin"><h3>Compras sin terminar (' + sinTerminar.length + ')</h3><p class="nota" style="margin:0 0 8px">Están guardadas, pero <b>todavía no aumentan el stock</b> ni cambian costos, pagos o deudas.</p>' +
          '<div id="cmSin">' + sinTerminar.map(x => '<div class="cs-fila"><div><b>' + esc(nomProv(x.proveedor_id) || 'Sin proveedor') + '</b> · ' + bs(x.total) + etiquetaEnvio(pendB[x.id]) +
            '<span class="sub">' + fechaCorta(x.fecha) + ' · ' + fmt(x.productos) + ' producto(s)' + (sucs.length > 1 ? ' · ' + esc(nomSuc(x.sucursal_id)) : '') + ' · guardó ' + esc(nomUsuB(x.creado_por)) +
            (x.responsable ? ' · Responsable: ' + esc(x.responsable) : '') + '</span></div>' +
            (editaBorrador(x) ? '<div class="acciones-fila"><button class="btn btn-chico btn-azul" data-acc="seguir" data-id="' + esc(x.id) + '">Continuar</button>' +
              '<button class="btn btn-chico btn-borde" data-acc="descartar" data-id="' + esc(x.id) + '">Descartar</button></div>' : '<span class="nota">Solo quien la guardó o un administrador</span>') + '</div>').join('') +
          '</div></div>' : '') +
        '<div id="cmLista"></div>';

      let vista = [];
      const pintar = () => {
        const b = norm(fCmp.buscar);
        vista = compras.filter(x => (fCmp.estado === 'TODOS' || (fCmp.estado === 'ANULADO') === anulado(x)) &&
          (!fCmp.proveedor || mismo(x.proveedor_id, fCmp.proveedor)) && (!fCmp.pago || x.tipo_pago === fCmp.pago) && (!fCmp.responsable || txt(x.responsable) === fCmp.responsable) &&
          (!fCmp.desde || String(x.fecha).slice(0, 10) >= fCmp.desde) && (!fCmp.hasta || String(x.fecha).slice(0, 10) <= fCmp.hasta) &&
          (!b || b.split(/\s+/).every(w => norm([x.numero, x.nro_doc_proveedor, nomProv(x.proveedor_id), x.responsable, x.observacion, textoProd.get(String(x.id))].join(' ')).indexOf(w) >= 0)));
        const cont = $('#cmLista', raiz);
        if (!compras.length) { cont.innerHTML = vacio('download', '<b>Todavía no hay compras.</b><br>Registre la mercadería que llega con <b>Nueva compra</b>.', '<button class="btn btn-principal" data-acc="nueva" style="margin-top:12px">' + icoX('mas') + 'Nueva compra</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ninguna compra coincide.'); return; }
        const mostrar = vista.slice(0, fCmp.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Proveedor</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Pago</th><th class="num">Mercadería</th><th class="num">Transporte</th><th class="num">Saldo</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(x => {
            const saldo = saldoDe(x, pagado);
            const venc = x.tipo_pago === 'CREDITO' && saldo > 0.005 && x.fecha_vencimiento && diasHasta(x.fecha_vencimiento) < 0;
            return '<tr class="clic' + (anulado(x) ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b>' + etiquetaEnvio(pend[x.id]) +
              (x.nro_doc_proveedor ? '<span class="sub">Factura ' + esc(x.nro_doc_proveedor) + '</span>' : '') + '</td>' +
              '<td>' + fechaCorta(x.fecha) + '</td><td>' + esc(nomProv(x.proveedor_id) || '—') + (x.responsable ? '<span class="sub">Responsable: ' + esc(x.responsable) + '</span>' : '') + '</td>' + (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') +
              '<td>' + (x.tipo_pago === 'CREDITO' ? '<span class="etiqueta amarilla">Crédito</span>' + (x.fecha_vencimiento ? '<span class="sub' + (venc ? ' txt-rojo' : '') + '">Vence ' + fechaCorta(x.fecha_vencimiento) + '</span>' : '') : 'Contado') + '</td>' +
              '<td class="num">' + bs(x.subtotal) + '</td><td class="num">' + (n0(x.gasto_transporte) ? bs(x.gasto_transporte) + '<span class="sub">' + (NOMBRE_METODO[x.metodo_prorrateo] || 'por cajas') + '</span>' : '—') + '</td>' +
              '<td class="num">' + (x.tipo_pago === 'CREDITO' && !anulado(x) ? (saldo > 0.005 ? '<b class="' + (venc ? 'txt-rojo' : 'txt-amarillo') + '">' + bs(saldo) + '</b>' : '<span class="etiqueta verde">Pagada</span>') : '—') + '</td>' +
              '<td>' + etiquetaEstadoDoc(x) + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' compra(s) · mercadería ' + bs(vista.filter(x => !anulado(x)).reduce((s, x) => s + n0(x.subtotal), 0)) + '.</p>');
      };
      pintar();
      const iB = $('#cmBuscar', raiz);
      iB.oninput = () => { fCmp.buscar = iB.value; fCmp.limite = 50; pintar(); };
      if (!respUsados.some(v => v === fCmp.responsable)) { if (fCmp.responsable) { fCmp.responsable = ''; pintar(); } }
      [['cmProv', 'proveedor'], ['cmResp', 'responsable'], ['cmPago', 'pago'], ['cmEstado', 'estado'], ['cmDesde', 'desde'], ['cmHasta', 'hasta']].forEach(([id, k]) => {
        if (!$('#' + id, raiz)) return;
        $('#' + id, raiz).onchange = e => { fCmp[k] = e.target.value; fCmp.limite = 50; pintar(); };
      });
      $('#cmPeriodo', raiz).onchange = e => {
        const h = hoy(), v = e.target.value;
        const primeroMes = h.slice(0, 8) + '01';
        const r = { HOY: [h, h], SEMANA: [sumarDias(h, -6), h], MES: [primeroMes, h], TODO: ['', ''],
          MES_ANT: [sumarDias(primeroMes, -1).slice(0, 8) + '01', sumarDias(primeroMes, -1)] }[v];
        if (!r) return;
        fCmp.desde = r[0]; fCmp.hasta = r[1];
        $('#cmDesde', raiz).value = r[0]; $('#cmHasta', raiz).value = r[1];
        fCmp.limite = 50; pintar();
      };
      enlazarSelector(raiz, fCmp, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'nueva': return formCompra({ sucursalId: fCmp.sucursalId });
          case 'seguir': { const x = await Datos.obtener('COMPRAS_BORRADOR', b.dataset.id); return x ? formCompra({ borrador: x }) : null; }
          case 'descartar': {
            const x = sinTerminar.find(y => mismo(y.id, b.dataset.id));
            if (!x || !(await App.confirmar('Descartar compra sin terminar', 'Se quita de la lista la compra' + (nomProv(x.proveedor_id) ? ' de ' + nomProv(x.proveedor_id) : '') + ' con ' + fmt(x.productos) + ' producto(s). No cambia el stock, porque nunca se terminó.', 'Descartar', 'btn-peligro'))) return;
            await Datos.guardar('COMPRAS_BORRADOR', { id: x.id, estado: 'DESCARTADA' });
            App.aviso('Compra sin terminar descartada', 'ok');
            return App.refrescarContexto();
          }
          case 'ver': { const x = compras.find(y => mismo(y.id, b.dataset.id)); return x ? verCompra(x) : null; }
          case 'mas': fCmp.limite += 100; return pintar();
          case 'exportar': return exportarCompras(vista, nomProv, nomSuc, pagado);
          case 'revisar': {
            const cambios = await cambiosPendientes(sucs.map(x => x.id));
            if (!cambios.length) { App.aviso('No hay precios por revisar.', 'info'); return; }
            return revisarPrecios(cambios, { titulo: 'Precios por revisar (' + cambios.length + ')' });
          }
        }
      };
    }
  });

  /** Fase 12.5.15: quién cambia o termina una compra guardada: quien la creó y los administradores. */
  const editaBorrador = x => editaPrecios() || mismo(x.creado_por, Sesion.actual.usuario_id);

  /** Formulario de compra. op: { sucursalId, productos: [p], borrador: fila de COMPRAS_BORRADOR } */
  async function formCompra(op) {
    op = op || {};
    const a = await alcance();
    if (!a.sucursales.length) { App.aviso('No tiene sucursales donde registrar compras.', 'error'); return; }
    let borr = op.borrador || null, dat = null;
    if (borr) {
      if (borr.estado !== 'BORRADOR') { App.aviso('Esa compra ya fue terminada o descartada.', 'info'); return; }
      try { dat = JSON.parse(borr.datos); } catch (e) { App.aviso('No se pudo leer la compra guardada. Sincronice e intente de nuevo.', 'error'); return; }
      if (!a.sucursales.some(s => mismo(s.id, borr.sucursal_id))) { App.aviso('No tiene acceso a la sucursal de esa compra.', 'error'); return; }
    }
    let suc = a.sucursales.find(s => mismo(s.id, borr ? borr.sucursal_id : op.sucursalId)) ||
      (App.contexto.sucursal && a.sucursales.find(s => mismo(s.id, App.contexto.sucursal.id))) || a.sucursales[0];
    const diasCredito = parseInt(await Datos.config('dias_credito_compra', '30'), 10) || 30;
    const est = { lineas: [], mixtas: [], nMixta: 0, stock: new Map(), ps: new Map(), pp: new Map(), provs: [] };
    const cargarSucursal = async () => {
      est.stock = await Catalogo.stocks(suc.id);
      est.ps = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id))).map(x => [String(x.producto_id), x]));
      est.provs = await proveedoresDe(suc.empresa_id);
    };
    await cargarSucursal();
    const nombreSuc = s => (esAG() && a.empresas.length > 1 ? ((a.empresas.find(e => mismo(e.id, s.empresa_id)) || {}).nombre || '') + ' · ' : '') + s.nombre;
    const opcProv = () => [['', '— Sin proveedor —']].concat(est.provs.map(p => [p.id, p.razon_social]));

    // Fase 12.5.15: responsable de la compra: usuarios de la empresa, nombres usados antes u otro escrito a mano
    const OTRO = '__OTRO__';
    const opcResp = async () => {
      const us = (await Datos.listar('USUARIOS', u => u.estado !== 'INACTIVO' && (mismo(u.empresa_id, suc.empresa_id) || u.rol === AG))).map(u => txt(u.nombre));
      const antes = (await Datos.listar('COMPRAS', x => mismo(x.empresa_id, suc.empresa_id) && txt(x.responsable))).map(x => txt(x.responsable));
      const vistos = new Set();
      const nombres = us.concat(antes).filter(v => v && !vistos.has(norm(v)) && vistos.add(norm(v))).sort((x, y) => x.localeCompare(y, 'es'));
      return [['', '— Sin indicar —']].concat(nombres.map(v => [v, v]), [[OTRO, 'Otra persona (escribir el nombre)…']]);
    };
    let respOpc = await opcResp();
    const tituloC = () => (borr ? 'Compra sin terminar · ' : 'Nueva compra / ingreso · ') + nombreSuc(suc);

    const f = modalAncho({
      titulo: tituloC(),
      cerrable: false,
      html: '<div class="form-2">' +
        '<div class="seccion-form">Datos de la compra</div>' +
        campoLista('cSuc', 'Sucursal que recibe', a.sucursales.map(s => [s.id, nombreSuc(s)]), suc.id, { attrs: a.sucursales.length > 1 ? '' : ' disabled' }) +
        '<div class="campo"><label for="cProv">Proveedor</label><div class="con-mas">' + lista('cProv', opcProv(), '') +
        '<button type="button" class="btn btn-borde" id="cNuevoProv" title="Nuevo proveedor" aria-label="Nuevo proveedor">' + icoX('mas') + '</button></div></div>' +
        campo('cFecha', 'Fecha de la compra', hoy(), { tipo: 'date', req: true }) +
        campo('cDoc', 'N.º de factura o nota del proveedor', '', { attrs: ' maxlength="30" autocomplete="off"' }) +
        campoLista('cTipo', 'Pago', [['CONTADO', 'Contado (ya pagado)'], ['CREDITO', 'Crédito (queda como deuda)']], 'CONTADO',
          { ayuda: 'Crédito: la deuda queda en <b>Almacén → Cuentas por pagar</b>; ahí se registran los pagos.' }) +
        campo('cVence', 'Vence el', sumarDias(hoy(), diasCredito), { tipo: 'date', idCampo: 'cVenceCampo', ayuda: 'Fecha límite para pagar al proveedor.' }) +
        '<div class="campo"><label for="cResp">Responsable de la compra</label>' + lista('cResp', respOpc, '') +
        '<input class="entrada oculto" id="cRespOtro" maxlength="60" autocomplete="off" placeholder="Escriba el nombre" aria-label="Nombre del responsable" style="margin-top:6px"></div>' +
        campo('cObs', 'Observación', '', { attrs: ' maxlength="200"' }) +
        '<div class="seccion-form">Productos</div>' +
        '<div class="todo" id="cBuscador"></div>' +
        '<div class="todo" id="cLineas"></div>' +
        '<div class="todo mixtas-barra"><button type="button" class="btn btn-chico btn-borde" id="cMixta">' + icoX('paquete') + 'Caja mixta</button>' +
        '<span class="ayuda">Si en una misma caja llegaron varios productos, márquelos aquí para repartir esa caja entre ellos.</span><div id="cMixtas"></div></div>' +
        '<div class="seccion-form">Transporte</div>' +
        campoLista('cMetodo', 'Cómo se cobra el transporte', METODOS, 'NINGUNO', { clase: 'todo' }) +
        campoNum('cMonto', 'Transporte total (Bs)', '', { idCampo: 'cMontoCampo', idAyuda: 'cTrAyuda', ayuda: '&nbsp;' }) +
        '<div class="campo" id="cEnDeudaCampo"><label class="check"><input type="checkbox" id="cEnDeuda"><span><b>El proveedor cobra el transporte</b>' +
        '<small>Marque si el flete viene en la misma factura: se suma a lo que se paga al proveedor.</small></span></label></div>' +
        '<div class="todo" id="cTotales"></div>' +
        '</div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar', accion: async () => !est.lineas.length || await App.confirmar('Salir sin guardar', (borr ? 'Se perderá lo que cambió desde la última vez que la guardó.' : 'Se perderán los productos cargados en esta compra.'), 'Salir', 'btn-peligro') },
        { t: 'Guardar sin terminar', clase: 'btn-azul', accion: m => guardarBorrador(m) },
        { t: 'Terminar compra', clase: 'btn-principal', accion: m => guardar(m) }]
    });
    $('.modal', f).classList.add('extra-ancho');

    const transporte = () => ({ metodo: $('#cMetodo', f).value, monto: num($('#cMonto', f).value) || 0, mixtas: est.mixtas });
    const costoSugeridoUnidad = p => {
      const x = est.pp.get(String(p.id));
      if (x && n0(x.ultimo_costo) > 0) return n0(x.ultimo_costo);
      const ps = est.ps.get(String(p.id));
      return ps && n0(ps.costo_promedio) > 0 ? red(n0(ps.costo_promedio), 4) : 0;
    };
    const cargarProveedorProductos = async () => {
      const pid = $('#cProv', f).value;
      est.pp = pid ? new Map((await Datos.listar('PROVEEDOR_PRODUCTOS', x => mismo(x.proveedor_id, pid) && activo(x))).map(x => [String(x.producto_id), x])) : new Map();
    };
    const nombreMixta = id => (est.mixtas.find(m => m.id === id) || {}).nombre || '';

    const pintarLineas = () => {
      const cont = $('#cLineas', f);
      if (!est.lineas.length) {
        cont.innerHTML = '<p class="vacio" style="padding:14px">Agregue los productos que llegaron: escriba el nombre o escanee el código.</p>';
        pintarMixtas();
        recalcular();
        return;
      }
      cont.innerHTML = '<div class="tabla-env"><table class="tabla compacta lineas"><thead><tr><th>Producto</th><th>Presentación</th><th class="num">Cantidad</th>' +
        '<th>Costo</th><th class="num">Cajas</th><th class="num">Subtotal</th><th class="num">Transporte</th><th class="num">Costo de esta compra c/u</th><th></th></tr></thead><tbody>' +
        est.lineas.map((l, i) => {
          const pres = l.presentacion;
          const asignado = est.ps.get(String(l.p.id)) && est.ps.get(String(l.p.id)).estado !== 'INACTIVO';
          return '<tr data-i="' + i + '"><td class="prod"><b>' + esc(l.p.nombre) + '</b><span class="sub">' + esc(l.p.codigo) +
            (asignado ? '' : ' · <span class="txt-amarillo">se asignará a la sucursal</span>') + '</span><span class="sub" data-info></span></td>' +
            '<td>' + lista('', opcionesPres(l.p), pres, ' data-campo="presentacion"') + '</td>' +
            '<td class="num"><input class="entrada num-in" data-campo="cantidad" inputmode="decimal" value="' + esc(fmtNum(l.cantidad)) + '"></td>' +
            '<td><div class="costo-in">' + (pres === 'UNIDAD' ? '<span class="suave">c/u</span>'
              : lista('', [['UNIDAD', 'c/u'], ['PRES', 'por ' + NOMBRE_PRES[pres]]], l.costoPor, ' data-campo="costoPor"')) +
            '<input class="entrada num-in" data-campo="costoIn" inputmode="decimal" placeholder="Bs" value="' + esc(fmtNum(l.costoIn)) + '"></div><span class="sub" data-cu></span></td>' +
            '<td class="num"><span data-cajas-txt></span>' + (l.mixta ? '<span class="sub etiqueta mixta">' + esc(nombreMixta(l.mixta)) + '</span>' : '') + '</td>' +
            '<td class="num" data-sub></td><td class="num" data-tr></td><td class="num" data-cf></td>' +
            '<td class="acc"><button type="button" class="btn btn-icono" data-quitar="' + i + '" title="Quitar" aria-label="Quitar">' + icoX('quitar') + '</button></td></tr>';
        }).join('') + '</tbody></table></div><p class="nota" style="margin:6px 0 0">Columna <b>Cajas</b>: la calcula el sistema (unidades ÷ unidades por caja del catálogo). Si varios productos vinieron en la misma caja, use <b>Caja mixta</b>. ' +
        '<b>Costo</b>: elija si escribe el precio por unidad (c/u) o por caja/paquete.</p>';
      pintarMixtas();
      recalcular();
    };

    const pintarMixtas = () => {
      $('#cMixtas', f).innerHTML = est.mixtas.map(m => {
        const n = est.lineas.filter(l => l.mixta === m.id).length;
        return '<span class="chip-mixta"><b>' + esc(m.nombre) + '</b> · ' + n + ' producto(s) · ' + fmt(m.cajas) + ' caja(s) · ' + (m.reparto === 'VALOR' ? 'por valor' : 'por unidades') +
          ' <button type="button" class="btn btn-chico btn-borde" data-mixta="' + esc(m.id) + '">Editar</button></span>';
      }).join('');
    };

    const recalcular = () => {
      const calc = calcularCompra(est.lineas, transporte());
      calc.lineas.forEach((x, i) => {
        const tr = $('tr[data-i="' + i + '"]', f);
        if (!tr) return;
        const st = est.stock.get(String(x.p.id)) || 0;
        const ps = est.ps.get(String(x.p.id));
        const c0 = ps ? n0(ps.costo_promedio) : 0;
        const nuevo = x.unidades > 0 && x.costoFinal > 0 ? costoPonderado(st, c0, x.unidades, x.costoFinal) : 0;
        $('[data-info]', tr).innerHTML = x.unidades > 0 ? 'Entran <b>' + fmt(x.unidades) + ' ' + esc(textoUnid(x.p)) + '</b> · stock ' + fmt(st) + ' → ' + fmt(red(st + x.unidades, 3)) +
          (calc.metodo === 'VOLUMEN' ? ' · ' + (x.vol ? fmt(x.vol, 4) + ' m³' : '<span class="txt-rojo">sin medidas de caja</span>') : '') +
          (nuevo ? '<br>Precio de adquisición (promedio con el stock que ya tenía): ' + (c0 ? bs(red(c0, 2)) : '—') + ' → <b>' + bs(red(nuevo, 2)) + '</b> aprox.' : '') : '';
        $('[data-cu]', tr).textContent = x.costoPres > 0 && x.fac > 1 ? (l => l.costoPor === 'UNIDAD' ? '= ' + bs(x.costoPres) + ' por ' + NOMBRE_PRES[x.presentacion] : '= ' + bs(x.costoUnidad) + ' c/u')(est.lineas[i]) : '';
        const cajasTxt = $('[data-cajas-txt]', tr);
        if (cajasTxt) cajasTxt.textContent = fmt(x.cajas, 3);
        const sinCaja = !x.mixta && !(n0(x.p.unidades_por_caja) > 1);
        if (cajasTxt) cajasTxt.title = sinCaja ? 'El producto no tiene "unidades por caja" en el catálogo: cada ' + NOMBRE_PRES[x.presentacion] + ' cuenta como 1 caja' : '';
        $('[data-sub]', tr).textContent = bs(x.subtotal);
        $('[data-tr]', tr).innerHTML = x.transporte ? bs(x.transporte) + '<span class="sub">' + bs(red(x.transporte / x.unidades, 4)) + ' c/u</span>' : '—';
        $('[data-cf]', tr).innerHTML = x.costoFinal ? '<b>' + bs(x.costoFinal) + '</b>' : '—';
      });
      const metodo = $('#cMetodo', f).value;
      $('#cMontoCampo', f).classList.toggle('oculto', metodo === 'NINGUNO');
      $('#cMontoCampo label', f).textContent = metodo === 'POR_CAJA' ? 'Transporte por caja (Bs)' : 'Transporte total (Bs)';
      $('#cTrAyuda', f).textContent = metodo === 'NINGUNO' ? '' : (calc.monto > 0 ? explicarTransporte(calc) : metodo === 'POR_CAJA' ? 'Lo que cobra el transporte por CADA caja.' : 'Lo que costó todo el flete de esta compra.');
      $('#cEnDeudaCampo', f).classList.toggle('oculto', !(calc.gasto > 0));
      const enDeuda = $('#cEnDeuda', f).checked;
      const credito = $('#cTipo', f).value === 'CREDITO';
      const unidades = calc.lineas.reduce((s, x) => s + x.unidades, 0);
      $('#cTotales', f).innerHTML = '<div class="totales">' +
        '<div><span>Productos</span><b>' + calc.lineas.length + ' · ' + fmt(unidades) + ' unidades</b></div>' +
        '<div><span>Cajas</span><b>' + fmt(calc.totalCajas, 2) + '</b></div>' +
        '<div><span>Mercadería</span><b>' + bs(calc.subtotal) + '</b></div>' +
        '<div><span>Transporte</span><b>' + bs(calc.gasto) + '</b></div>' +
        '<div><span>Costo total que entra al inventario</span><b>' + bs(calc.total) + '</b></div>' +
        '<div class="grande"><span>' + (credito ? 'Queda como deuda con el proveedor' : 'Pagado al proveedor') + '</span><b>' + bs(red(calc.subtotal + (enDeuda ? calc.gasto : 0), 2)) + '</b></div>' +
        (calc.faltanLineas.length ? '<div class="msg msg-error">Para repartir por volumen faltan medidas: ' + calc.faltanLineas.map(x => esc(x.mixta ? nombreMixta(x.mixta) + ' (' + x.p.codigo + ')' : x.p.codigo)).join(', ') +
          '. Cargue las medidas de la caja en el Catálogo general (o en la caja mixta) o use otra forma de reparto.</div>' : '') + '</div>';
      return calc;
    };

    const ponerVence = () => { $('#cVenceCampo', f).classList.toggle('oculto', $('#cTipo', f).value !== 'CREDITO'); };
    const elegir = (p, presentacion) => {
      const pres = presentacion || 'UNIDAD';
      const ya = est.lineas.find(l => mismo(l.p.id, p.id) && l.presentacion === pres && !l.mixta);
      if (ya) { ya.cantidad = n0(ya.cantidad) + 1; App.aviso(p.nombre + ': ' + fmt(ya.cantidad) + ' ' + NOMBRE_PRES[pres] + '(s)', 'ok', 2); }
      // El producto nuevo va ARRIBA de la lista
      else est.lineas.unshift({ p: p, presentacion: pres, cantidad: 1, costoPor: 'UNIDAD', costoIn: costoSugeridoUnidad(p) || '', cajas: '', mixta: '', auto: true });
      pintarLineas();
      const fila = $('tr[data-i="' + (ya ? est.lineas.indexOf(ya) : 0) + '"] [data-campo="cantidad"]', f);
      if (fila && !ya) { fila.focus(); fila.select(); }
    };
    // Fase 12.5.15: crear el producto sin salir de la compra (lo que se buscó queda escrito)
    const crearProducto = q => {
      q = txt(q);
      const esCod = /^[0-9]{6,}$/.test(q);
      return Catalogo.crear({ sucursal: suc, codigoBarras: esCod ? q : '', nombre: esCod ? '' : q, alCrear: async p => {
        if (!p) return;
        await cargarSucursal();
        bus.limpiar();
        elegir(p);
      } });
    };
    const bus = buscadorProductos($('#cBuscador', f), { sucursalId: () => suc.id, alElegir: elegir, etiqueta: 'Agregar producto', alCrear: Catalogo.puedeCrear() ? crearProducto : null });
    // Fase 12.5.16: «+ Crear» va en la misma fila, entre el buscador y la cámara (no ocupa espacio aparte)
    if (Catalogo.puedeCrear()) {
      const iBus = $('#cBuscador input', f);
      iBus.insertAdjacentHTML('afterend', '<button type="button" class="btn btn-azul" id="cCrearProd" title="Crear un producto nuevo en el catálogo general, sin cerrar la compra">' + icoX('mas') + 'Crear</button>');
      $('#cCrearProd', f).onclick = () => crearProducto(iBus.value);
    }

    // Caja mixta: varios productos que vinieron en la(s) misma(s) caja(s)
    const formMixta = m => {
      const nueva = !m;
      m = m || { id: 'M' + (++est.nMixta), nombre: 'Caja mixta ' + est.nMixta, cajas: 1, reparto: 'UNIDADES', ancho: '', alto: '', prof: '' };
      const libres = est.lineas.map((l, i) => ({ l: l, i: i })).filter(o => !o.l.mixta || o.l.mixta === m.id);
      if (libres.length < 2) { App.aviso('Agregue primero al menos 2 productos que no estén en otra caja mixta.', 'info', 5); if (nueva) est.nMixta--; return; }
      App.modal({
        titulo: nueva ? 'Nueva caja mixta' : m.nombre,
        html: '<p class="nota">Marque los productos que llegaron juntos en la misma caja. La caja (y su transporte) se reparte entre ellos.</p>' +
          (libres.length > 6 ? '<input class="entrada" id="mxBuscar" placeholder="Buscar en la lista (' + libres.length + ' productos)" autocomplete="off" style="margin-bottom:8px">' : '') +
          '<div class="barra-sel"><button type="button" class="btn btn-chico btn-borde" data-mx-todos="1">Marcar los visibles</button>' +
          '<button type="button" class="btn btn-chico btn-borde" data-mx-todos="0">Quitar marcas</button><b id="mxCuenta"></b></div>' +
          '<div class="lista-sel mx-lista">' + libres.map(o => '<label class="check fila-sel" data-texto="' + esc(norm(o.l.p.nombre + ' ' + o.l.p.codigo)) + '"><input type="checkbox" name="mxL" value="' + o.i + '"' + (o.l.mixta === m.id ? ' checked' : '') + '>' +
            '<span><b>' + esc(o.l.p.nombre) + '</b><small>' + esc(o.l.p.codigo) + ' · ' + fmt(o.l.cantidad) + ' ' + esc(o.l.presentacion === 'UNIDAD' ? textoUnid(o.l.p) : NOMBRE_PRES[o.l.presentacion] + '(s)') + '</small></span></label>').join('') + '</div>' +
          '<div class="form-2" style="margin-top:12px">' + campoNum('mxCajas', 'Cuántas cajas así llegaron', m.cajas, { req: true }) +
          campoLista('mxReparto', 'Repartir la caja entre los productos', [['UNIDADES', 'Por unidades'], ['VALOR', 'Por valor (Bs) de cada producto']], m.reparto,
            { ayuda: 'Por valor es más justo si un producto es mucho más grande o caro que los otros.' }) +
          '<div class="campo todo"><label>Medidas de esta caja (cm) <small class="suave">solo para repartir el transporte por volumen</small></label><div class="tres">' +
          '<input class="entrada" id="mxAncho" inputmode="decimal" placeholder="Ancho" value="' + esc(fmtNum(m.ancho)) + '">' +
          '<input class="entrada" id="mxAlto" inputmode="decimal" placeholder="Alto" value="' + esc(fmtNum(m.alto)) + '">' +
          '<input class="entrada" id="mxProf" inputmode="decimal" placeholder="Profundidad" value="' + esc(fmtNum(m.prof)) + '"></div></div></div><div class="f-msg"></div>',
        botones: [{ t: nueva ? 'Cancelar' : 'Quitar caja mixta', clase: nueva ? 'btn-borde' : 'btn-peligro', accion: () => {
          if (nueva) { est.nMixta--; return; }
          est.lineas.forEach(l => { if (l.mixta === m.id) l.mixta = ''; });
          est.mixtas = est.mixtas.filter(x => x.id !== m.id);
          pintarLineas();
        } }, { t: 'Guardar', clase: 'btn-principal', accion: mm => {
          try {
            const sel = $$('input[name="mxL"]:checked', mm).map(i => Number(i.value));
            if (sel.length < 2) return mensaje(mm, 'Marque al menos 2 productos.');
            const cajas = leerNumero(mm, 'mxCajas', 'cuántas cajas', { dec: 3, req: true, mayorCero: true });
            Object.assign(m, { cajas: cajas, reparto: $('#mxReparto', mm).value, ancho: leerNumero(mm, 'mxAncho', 'el ancho'), alto: leerNumero(mm, 'mxAlto', 'el alto'), prof: leerNumero(mm, 'mxProf', 'la profundidad') });
            est.lineas.forEach((l, i) => { if (sel.indexOf(i) >= 0) { l.mixta = m.id; l.cajas = ''; } else if (l.mixta === m.id) l.mixta = ''; });
            if (nueva) est.mixtas.push(m);
            pintarLineas();
            return true;
          } catch (e) { return mensaje(mm, e.message || String(e)); }
        } }]
      });
      const fm = $$('.modal-fondo').pop();
      const cuenta = () => { $('#mxCuenta', fm).textContent = $$('input[name="mxL"]:checked', fm).length + ' marcado(s)'; };
      fm.addEventListener('change', ev => { if (ev.target.name === 'mxL') cuenta(); });
      fm.addEventListener('click', ev => {
        const b = ev.target.closest('[data-mx-todos]');
        if (!b) return;
        $$('.mx-lista .fila-sel', fm).filter(x => b.dataset.mxTodos === '0' || x.style.display !== 'none').forEach(x => { $('input', x).checked = b.dataset.mxTodos === '1'; });
        cuenta();
      });
      const bus2 = $('#mxBuscar', fm);
      if (bus2) bus2.oninput = () => { const q = norm(bus2.value); $$('.mx-lista .fila-sel', fm).forEach(x => { x.style.display = !q || x.dataset.texto.indexOf(q) >= 0 ? '' : 'none'; }); };
      cuenta();
    };
    $('#cMixta', f).onclick = () => formMixta(null);
    $('#cMixtas', f).addEventListener('click', ev => {
      const b = ev.target.closest('[data-mixta]');
      if (b) formMixta(est.mixtas.find(m => m.id === b.dataset.mixta));
    });

    // Eventos de las líneas
    $('#cLineas', f).addEventListener('input', ev => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr) return;
      const l = est.lineas[Number(tr.dataset.i)];
      const c = ev.target.dataset.campo;
      if (c === 'cantidad' || c === 'cajas') l[c] = ev.target.value;
      if (c === 'costoIn') { l.costoIn = ev.target.value; l.auto = false; }
      recalcular();
    });
    $('#cLineas', f).addEventListener('change', ev => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr) return;
      const l = est.lineas[Number(tr.dataset.i)];
      const c = ev.target.dataset.campo;
      if (c === 'presentacion') {
        // Se conserva el costo por unidad al cambiar la presentación
        const facAntes = Catalogo.factor(l.p, l.presentacion);
        const unidad = n0(l.costoIn) > 0 ? (l.costoPor === 'PRES' ? n0(l.costoIn) / facAntes : n0(l.costoIn)) : 0;
        l.presentacion = ev.target.value;
        if (l.presentacion === 'UNIDAD') l.costoPor = 'UNIDAD';
        if (unidad) l.costoIn = l.costoPor === 'PRES' ? red(unidad * Catalogo.factor(l.p, l.presentacion), 4) : red(unidad, 4);
        pintarLineas();
      } else if (c === 'costoPor') {
        const fac = Catalogo.factor(l.p, l.presentacion);
        // Convierte lo escrito para que el costo no cambie
        if (n0(l.costoIn) > 0) l.costoIn = ev.target.value === 'UNIDAD' ? red(n0(l.costoIn) / fac, 4) : red(n0(l.costoIn) * fac, 4);
        l.costoPor = ev.target.value;
        pintarLineas();
      }
    });
    $('#cLineas', f).addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); bus.foco(); }
    });
    $('#cLineas', f).addEventListener('click', ev => {
      const b = ev.target.closest('[data-quitar]');
      if (!b) return;
      est.lineas.splice(Number(b.dataset.quitar), 1);
      // Una caja mixta con menos de 2 productos deja de serlo
      est.mixtas = est.mixtas.filter(m => {
        const n = est.lineas.filter(l => l.mixta === m.id).length;
        if (n < 2) est.lineas.forEach(l => { if (l.mixta === m.id) l.mixta = ''; });
        return n >= 2;
      });
      pintarLineas();
    });
    ['cMonto', 'cMetodo', 'cEnDeuda', 'cTipo'].forEach(id => {
      $('#' + id, f).addEventListener('input', () => { ponerVence(); recalcular(); });
      $('#' + id, f).addEventListener('change', () => { ponerVence(); recalcular(); });
    });
    $('#cSuc', f).onchange = async e => {
      const nueva = a.sucursales.find(s => mismo(s.id, e.target.value));
      const cambiaEmpresa = !mismo(nueva.empresa_id, suc.empresa_id);
      suc = nueva;
      $('header h2', f).textContent = tituloC();
      await cargarSucursal();
      if (cambiaEmpresa) { const rAntes = responsable(); respOpc = await opcResp(); ponerResponsable(rAntes); $('#cProv', f).innerHTML = opcProv().map(o => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join(''); await cargarProveedorProductos(); }
      pintarLineas();
    };
    $('#cProv', f).onchange = async () => {
      await cargarProveedorProductos();
      const pr = est.provs.find(p => mismo(p.id, $('#cProv', f).value));
      if (pr && n0(pr.plazo_pago_dias) > 0) $('#cVence', f).value = sumarDias($('#cFecha', f).value || hoy(), pr.plazo_pago_dias);
      // Costos sugeridos de este proveedor para las líneas que no se tocaron
      est.lineas.forEach(l => {
        if (!l.auto) return;
        const c0 = costoSugeridoUnidad(l.p);
        if (c0) { l.costoIn = l.costoPor === 'UNIDAD' ? c0 : red(c0 * Catalogo.factor(l.p, l.presentacion), 4); }
      });
      pintarLineas();
    };
    $('#cFecha', f).onchange = () => {
      const pr = est.provs.find(p => mismo(p.id, $('#cProv', f).value));
      $('#cVence', f).value = sumarDias($('#cFecha', f).value || hoy(), pr && n0(pr.plazo_pago_dias) > 0 ? pr.plazo_pago_dias : diasCredito);
    };
    $('#cNuevoProv', f).onclick = async () => {
      const id = await formProveedor(null, suc.empresa_id);
      if (!id) return;
      est.provs = await proveedoresDe(suc.empresa_id);
      $('#cProv', f).innerHTML = opcProv().map(o => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
      $('#cProv', f).value = id;
      $('#cProv', f).dispatchEvent(new Event('change'));
    };
    // Fase 12.5.15: responsable
    const responsable = () => $('#cResp', f).value === OTRO ? txt($('#cRespOtro', f).value) : $('#cResp', f).value;
    const ponerResponsable = v => {
      v = txt(v);
      if (v && !respOpc.some(o => o[0] === v)) respOpc.splice(1, 0, [v, v]);
      $('#cResp', f).innerHTML = respOpc.map(o => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
      $('#cResp', f).value = v;
      $('#cRespOtro', f).classList.add('oculto');
    };
    $('#cResp', f).onchange = () => {
      const otro = $('#cResp', f).value === OTRO;
      $('#cRespOtro', f).classList.toggle('oculto', !otro);
      if (otro) $('#cRespOtro', f).focus();
    };
    // Fase 12.5.15: continuar una compra guardada
    if (dat) {
      const v = (id, x) => { $('#' + id, f).value = x == null ? '' : x; };
      v('cProv', est.provs.some(p => mismo(p.id, dat.prov)) ? dat.prov : ''); v('cFecha', dat.fecha); v('cDoc', dat.doc); v('cTipo', dat.tipo || 'CONTADO'); v('cVence', dat.vence); v('cObs', dat.obs);
      v('cMetodo', dat.metodo || 'NINGUNO'); v('cMonto', dat.monto); $('#cEnDeuda', f).checked = !!dat.enDeuda;
      ponerResponsable(dat.resp);
      await cargarProveedorProductos();
      const cat = await Catalogo.cargar();
      let faltan = 0;
      est.mixtas = dat.mixtas || []; est.nMixta = dat.nMixta || est.mixtas.length;
      (dat.lineas || []).forEach(l => {
        const p = cat.porId.get(String(l[0]));
        if (!p) { faltan++; return; }
        est.lineas.push({ p: p, presentacion: opcionesPres(p).some(o => o[0] === l[1]) ? l[1] : 'UNIDAD', cantidad: l[2], costoPor: l[3], costoIn: l[4], cajas: '', mixta: l[5] || '', auto: !!l[6] });
      });
      if (faltan) App.aviso(faltan + ' producto(s) de esta compra todavía no están en este equipo. Sincronice antes de continuar.', 'error', 9);
    }
    ponerVence();
    for (const p of (op.productos || [])) elegir(p, 'UNIDAD');
    pintarLineas();

    /** ¿Otro equipo u otra persona ya terminó o descartó esta compra? */
    async function yaCerrada() {
      const x = borr && await Datos.obtener('COMPRAS_BORRADOR', borr.id);
      return !!x && x.estado !== 'BORRADOR';
    }
    /** Fase 12.5.15: guarda la compra sin tocar stock, costos, pagos ni deudas. */
    async function guardarBorrador(m) {
      try {
        if (!est.lineas.length) return mensaje(m, 'Agregue al menos un producto.');
        if ($('#cResp', m).value === OTRO && !responsable()) return mensaje(m, 'Escriba el nombre del responsable de la compra.');
        if (await yaCerrada()) return mensaje(m, 'Esta compra ya fue terminada o descartada en otro equipo.');
        const calc = recalcular();
        const val = id => $('#' + id, m).value;
        const datos = JSON.stringify({ prov: val('cProv'), fecha: val('cFecha'), doc: txt(val('cDoc')), tipo: val('cTipo'), vence: val('cVence'), obs: txt(val('cObs')), resp: responsable(),
          metodo: val('cMetodo'), monto: val('cMonto'), enDeuda: $('#cEnDeuda', m).checked, mixtas: est.mixtas, nMixta: est.nMixta,
          lineas: est.lineas.map(l => [l.p.id, l.presentacion, l.cantidad, l.costoPor, l.costoIn, l.mixta || '', l.auto ? 1 : 0]) });
        if (datos.length > 45000) return mensaje(m, 'Son demasiados productos para guardar sin terminar (máximo unos 500). Termine la compra o divídala en dos.');
        const fila = { id: borr ? borr.id : U.uuid(), empresa_id: suc.empresa_id, sucursal_id: suc.id, proveedor_id: val('cProv'), fecha: val('cFecha') ? fechaISO(val('cFecha')) : '',
          responsable: responsable(), productos: est.lineas.length, total: red(n0(calc.total), 2), observacion: txt(val('cObs')), datos: datos, estado: 'BORRADOR', compra_numero: '' };
        await Datos.guardar('COMPRAS_BORRADOR', fila);
        App.aviso('Compra guardada sin terminar. El stock no cambió. Para seguir: Compras → Continuar.', 'ok', 7);
        await App.refrescarContexto();
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }

    async function guardar(m) {
      try {
        if (await yaCerrada()) return mensaje(m, 'Esta compra ya fue terminada o descartada en otro equipo.');
        if ($('#cResp', m).value === OTRO && !responsable()) return mensaje(m, 'Escriba el nombre del responsable de la compra.');
        const calc = recalcular();
        if (!calc.lineas.length) return mensaje(m, 'Agregue al menos un producto.');
        for (let i = 0; i < calc.lineas.length; i++) {
          const x = calc.lineas[i], l = est.lineas[i];
          if (num(l.cantidad) === null || !(x.cant > 0)) return mensaje(m, x.p.nombre + ': escriba una cantidad mayor que 0.');
          if (txt(l.costoIn) && (num(l.costoIn) === null || num(l.costoIn) < 0)) return mensaje(m, x.p.nombre + ': el costo debe ser un número (ej. 12,50).');
        }
        const metodo = $('#cMetodo', m).value;
        const monto = leerNumero(m, 'cMonto', 'el monto del transporte');
        if (metodo !== 'NINGUNO' && !(monto > 0)) return mensaje(m, 'Escriba el monto del transporte (o elija "Sin transporte").');
        if (calc.faltanLineas.length) return mensaje(m, 'Para repartir por volumen faltan medidas de caja: ' + calc.faltanLineas.map(x => x.mixta ? nombreMixta(x.mixta) : x.p.codigo).join(', ') + '.');
        if (calc.gasto > 0 && !(calc.totalPeso > 0)) return mensaje(m, 'No se pudo repartir el transporte: ' + (metodo === 'VALOR' ? 'los productos no tienen costo.' : 'revise las cajas.'));
        const fechaD = $('#cFecha', m).value;
        if (!fechaD) return mensaje(m, 'Elija la fecha de la compra.');
        if (fechaD > hoy()) return mensaje(m, 'La fecha de la compra no puede ser futura.');
        const tipoPago = $('#cTipo', m).value;
        const prov = est.provs.find(p => mismo(p.id, $('#cProv', m).value)) || null;
        if (tipoPago === 'CREDITO' && !prov) return mensaje(m, 'Una compra a crédito necesita un proveedor.');
        const vence = $('#cVence', m).value;
        if (tipoPago === 'CREDITO' && (!vence || vence < fechaD)) return mensaje(m, 'La fecha de vencimiento debe ser igual o posterior a la fecha de la compra.');
        const sinCosto = calc.lineas.filter(x => !(x.costoPres > 0));
        if (sinCosto.length && !(await App.confirmar('Productos sin costo', sinCosto.length + ' producto(s) no tienen costo (' + sinCosto.slice(0, 4).map(x => x.p.codigo).join(', ') +
          (sinCosto.length > 4 ? '…' : '') + '). Su precio de adquisición no cambiará. ¿Terminar igual?', 'Terminar'))) return false;
        const enDeuda = calc.gasto > 0 && $('#cEnDeuda', m).checked;
        const unidades = calc.lineas.reduce((s, x) => s + x.unidades, 0);
        const nuevosEnSuc = calc.lineas.filter(x => { const ps = est.ps.get(String(x.p.id)); return !ps || ps.estado === 'INACTIVO'; })
          .map(x => x.p.codigo).filter((c, i, arr) => arr.indexOf(c) === i);
        if (!(await App.confirmar('Terminar compra', 'El stock aumentará ahora y la compra ya no se podrá editar. ' + (nuevosEnSuc.length ? 'Se asignarán a ' + suc.nombre + ' (no estaban): ' + nuevosEnSuc.slice(0, 8).join(', ') + (nuevosEnSuc.length > 8 ? '…' : '') + '. ' : '') +
          'Entran ' + fmt(unidades) + ' unidades de ' + calc.lineas.length + ' producto(s) a ' + suc.nombre +
          '. Mercadería ' + bs(calc.subtotal) + ' + transporte ' + bs(calc.gasto) + ' = ' + bs(calc.total) +
          (tipoPago === 'CREDITO' ? '. Deuda con ' + prov.razon_social + ': ' + bs(red(calc.subtotal + (enDeuda ? calc.gasto : 0), 2)) : '') + '.', 'Terminar'))) return false;
        const r = await registrosCompra({ suc: suc, proveedor: prov, fecha: fechaISO(fechaD), nroDoc: txt($('#cDoc', m).value), tipoPago: tipoPago,
          vence: vence, observacion: txt($('#cObs', m).value), calc: calc, enDeuda: enDeuda, origen: 'MANUAL', responsable: responsable(), borradorId: borr ? borr.id : '' });
        if (borr) r.regs.push({ tabla: 'COMPRAS_BORRADOR', fila: { id: borr.id, estado: 'TERMINADA', compra_numero: r.numero } });
        const cambios = cambiosPorCompra(calc, est.stock, est.ps, r.id, r.numero);
        await Datos.guardarVarios(r.regs);
        App.aviso('Compra ' + r.numero + ' terminada. El stock ya aumentó.' + (tipoPago === 'CREDITO' ? ' La deuda está en Cuentas por pagar.' : ''), 'ok', 6);
        await App.refrescarContexto();
        if (cambios.length) {
          const emp = (a.empresas.find(e => mismo(e.id, suc.empresa_id)) || App.contexto.empresa || {}).nombre || '';
          if (editaPrecios()) setTimeout(() => revisarPrecios(cambios, { aprox: true, titulo: '¿Actualizar precios de venta?',
            subtitulo: '<b>' + esc(emp) + ' · ' + esc(suc.nombre) + '</b><span>Compra ' + esc(r.numero) + (prov ? ' · ' + esc(prov.razon_social) : '') + '</span>' }), 50);
          else App.aviso('Cambió el precio de adquisición de ' + cambios.length + ' producto(s). Un administrador revisará los precios de venta.', 'info', 7);
        }
        return true;
      } catch (e) {
        console.error(e);
        return mensaje(m, e.message || String(e));
      }
    }
  }

  async function verCompra(x) {
    const c = await Catalogo.cargar();
    const det = await Datos.listar('COMPRAS_DETALLE', d => mismo(d.compra_id, x.id));
    const pagos = (await Datos.listar('PAGOS_PROVEEDORES', p => mismo(p.compra_id, x.id))).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const vigentes = pagos.filter(p => !anulado(p));
    const pagado = red(vigentes.reduce((s, p) => s + n0(p.monto), 0), 2);
    const saldo = x.tipo_pago === 'CREDITO' && !anulado(x) ? red(n0(x.total) - pagado, 2) : 0;
    const prov = x.proveedor_id ? await Datos.obtener('PROVEEDORES', x.proveedor_id) : null;
    const suc = await Datos.obtener('SUCURSALES', x.sucursal_id) || {};
    const emp = await Datos.obtener('EMPRESAS', x.empresa_id || suc.empresa_id) || {};
    const nomUsu = await nombresUsuarios();
    const html = '<div class="doc-cabeza"><b>' + esc(emp.nombre || '') + ' · ' + esc(suc.nombre || '') + '</b><span>' + (x.tipo_pago === 'CREDITO' ? 'Compra a crédito' : 'Compra al contado') +
      (prov ? ' · ' + esc(prov.razon_social) : '') + '</span></div>' +
      (x.tipo_pago === 'CREDITO' && !anulado(x) && saldo > 0.005 ? '<div class="msg msg-info">Saldo pendiente <b>' + bs(saldo) + '</b>. Se paga con el botón <b>Registrar pago</b> (abajo) ' +
        'o en <b>Almacén → Cuentas por pagar</b>.</div>' : '') + (anulado(x) ? '<div class="msg msg-error"><b>Anulada</b> el ' + fechaCorta(x.anulado_en) + ' por ' + esc(nomUsu(x.anulado_por)) + ': ' + esc(x.motivo_anulacion) + '</div>' : '') +
      '<div class="rejilla" style="margin-bottom:14px"><div class="tarjeta">' +
      '<div class="dato"><span>Número</span><b class="mono">' + esc(x.numero) + '</b></div>' +
      '<div class="dato"><span>Fecha</span><b>' + fechaCorta(x.fecha) + '</b></div>' +
      '<div class="dato"><span>Sucursal</span><b>' + esc(suc.nombre || '') + '</b></div>' +
      '<div class="dato"><span>Proveedor</span><b>' + esc(prov ? prov.razon_social : '—') + '</b></div>' +
      (x.nro_doc_proveedor ? '<div class="dato"><span>Factura / nota</span><b>' + esc(x.nro_doc_proveedor) + '</b></div>' : '') +
      (x.responsable ? '<div class="dato"><span>Responsable de la compra</span><b>' + esc(x.responsable) + '</b></div>' : '') +
      '<div class="dato"><span>Registró</span><b>' + esc(nomUsu(x.creado_por)) + '</b></div></div>' +
      '<div class="tarjeta"><div class="dato"><span>Mercadería</span><b>' + bs(x.subtotal) + '</b></div>' +
      '<div class="dato"><span>Transporte</span><b>' + (n0(x.gasto_transporte) ? bs(x.gasto_transporte) + ' (' + (NOMBRE_METODO[x.metodo_prorrateo] || 'por cajas') + ')' : '—') + '</b></div>' +
      '<div class="dato"><span>Pago</span><b>' + (x.tipo_pago === 'CREDITO' ? 'Crédito · vence ' + fechaCorta(x.fecha_vencimiento) : 'Contado') + '</b></div>' +
      '<div class="dato"><span>Total a pagar al proveedor</span><b>' + bs(x.total) + '</b></div>' +
      (x.tipo_pago === 'CREDITO' ? '<div class="dato"><span>Pagado</span><b>' + bs(pagado) + '</b></div><div class="dato"><span>Saldo</span><b class="' + (saldo > 0.005 ? 'txt-rojo' : 'txt-verde') + '">' + bs(saldo) + '</b></div>' : '') +
      '</div></div>' +
      (x.observacion ? '<p class="nota">' + esc(x.observacion) + '</p>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Producto</th><th class="num">Cantidad</th><th class="num">Costo</th><th class="num">Subtotal</th>' +
      '<th class="num">Cajas</th><th class="num">Transporte</th><th class="num">Costo de esta compra c/u</th></tr></thead><tbody>' +
      det.map(d => {
        const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        return '<tr><td><b>' + esc(p.nombre) + '</b><span class="sub">' + esc(p.codigo) + '</span></td>' +
          '<td class="num">' + fmt(d.cantidad) + ' ' + esc(d.presentacion === 'UNIDAD' ? textoUnid(p) : NOMBRE_PRES[d.presentacion] + '(s)') +
          (n0(d.factor) > 1 ? '<span class="sub">= ' + fmt(d.cantidad_unidades) + ' ' + esc(textoUnid(p)) + '</span>' : '') + '</td>' +
          '<td class="num">' + bs(d.costo_presentacion) + (n0(d.factor) > 1 ? '<span class="sub">' + bs(red(n0(d.costo_presentacion) / n0(d.factor), 4)) + ' c/u</span>' : '') + '</td><td class="num">' + bs(d.subtotal) + '</td>' +
          '<td class="num">' + (n0(d.cajas_equivalentes) ? fmt(d.cajas_equivalentes, 3) : '—') + '</td>' +
          '<td class="num">' + (n0(d.transporte_asignado) ? bs(d.transporte_asignado) : '—') + '</td><td class="num"><b>' + bs(d.costo_final_unidad) + '</b></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (pagos.length ? '<h3 class="sub-titulo">Pagos</h3><div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Número</th><th>Fecha</th><th>Método</th><th class="num">Monto</th><th>Estado</th><th>Comprobante</th></tr></thead><tbody>' +
        pagos.map(p => '<tr' + (anulado(p) ? ' class="inactivo"' : '') + '><td class="mono">' + esc(p.numero) + '</td><td>' + fechaCorta(p.fecha) + '</td><td>' + esc(p.metodo_pago) +
          (p.referencia ? '<span class="sub">' + esc(p.referencia) + '</span>' : '') + '</td><td class="num">' + bs(p.monto) + '</td><td>' + etiquetaEstadoDoc(p) + '</td>' +
          '<td>' + botonComprobante(p) + '</td></tr>').join('') + '</tbody></table></div>' : '');
    const botones = [];
    if (!anulado(x) && saldo > 0.005) botones.push({ t: 'Registrar pago', clase: 'btn-azul', accion: () => { formPago({ compras: [x] }); } });
    if (!anulado(x)) botones.push({ t: 'Anular compra', clase: 'btn-peligro', accion: () => anularCompra(x, vigentes, det) });
    botones.push({ t: 'Cerrar', clase: 'btn-principal' });
    const fv = modalAncho({ titulo: 'Compra ' + x.numero, html: html, botones: botones });
    fv.addEventListener('click', ev => accionComprobante(ev, pagos, prov, () => { fv.remove(); verCompra(x); }));
  }

  async function anularCompra(x, pagosVigentes, det) {
    if (pagosVigentes.length) {
      App.modal({ titulo: 'No se puede anular', html: '<p style="margin:0;line-height:1.5">La compra tiene ' + pagosVigentes.length + ' pago(s) registrados. Anule primero los pagos en <a href="#/cuentas-pagar">Cuentas por pagar</a>.</p>' });
      return true;
    }
    const st = await Catalogo.stocks(x.sucursal_id);
    const c = await Catalogo.cargar();
    const negativos = det.filter(d => (st.get(String(d.producto_id)) || 0) - n0(d.cantidad_unidades) < 0).map(d => (c.porId.get(String(d.producto_id)) || {}).codigo);
    const motivo = await pedirMotivo('Anular compra ' + x.numero, 'Se quita del stock lo que entró con esta compra y se corrige el precio de adquisición. No se borra nada.' +
      (negativos.length ? '<br><b class="txt-rojo">Atención:</b> quedarán con stock negativo: ' + esc(negativos.join(', ')) + '.' : ''));
    if (!motivo) return false;
    const regs = [{ tabla: 'COMPRAS', fila: { id: x.id, estado: 'ANULADO', motivo_anulacion: motivo, anulado_por: Sesion.actual.usuario_id, anulado_en: U.ahoraISO() } }]
      .concat(await movimientosAnulacion(x.id, motivo));
    await Datos.guardarVarios(regs);
    App.aviso('Compra ' + x.numero + ' anulada', 'ok');
    await App.refrescarContexto();
    return true;
  }

  function exportarCompras(vista, nomProv, nomSuc, pagado) {
    if (!vista.length) { App.aviso('No hay compras para exportar.', 'info'); return; }
    Excel.descargar('Compras_' + hoy() + '.xlsx', [{
      nombre: 'Compras', titulo: 'Compras / ingresos', subtitulo: fechaCorta(hoy()) + ' · ' + vista.length + ' compra(s) (con los filtros de la pantalla)',
      columnas: [{ t: 'Número', w: 22 }, { t: 'Fecha', w: 11 }, { t: 'Sucursal', w: 16 }, { t: 'Proveedor', w: 26 }, { t: 'Factura / nota', w: 14 },
        { t: 'Pago', w: 9 }, { t: 'Vence', w: 11 }, { t: 'Mercadería', w: 13, tipo: 'bs' }, { t: 'Transporte', w: 12, tipo: 'bs' }, { t: 'Transporte cobrado', w: 16 },
        { t: 'A pagar al proveedor', w: 14, tipo: 'bs' }, { t: 'Saldo', w: 12, tipo: 'bs' }, { t: 'Estado', w: 10 }, { t: 'Motivo anulación', w: 26 }, { t: 'Responsable', w: 22 }],
      filas: vista.map(x => [txt(x.numero), fechaCorta(x.fecha), nomSuc(x.sucursal_id), nomProv(x.proveedor_id), txt(x.nro_doc_proveedor), x.tipo_pago,
        x.fecha_vencimiento ? fechaCorta(x.fecha_vencimiento) : '', n0(x.subtotal), n0(x.gasto_transporte), x.metodo_prorrateo === 'NINGUNO' ? '' : (NOMBRE_METODO[x.metodo_prorrateo] || txt(x.metodo_prorrateo)),
        n0(x.total), saldoDe(x, pagado) || '', anulado(x) ? 'ANULADA' : 'VIGENTE', txt(x.motivo_anulacion), txt(x.responsable)]),
      totales: ['TOTAL', null, null, null, null, null, null, red(vista.filter(x => !anulado(x)).reduce((s, x) => s + n0(x.subtotal), 0), 2),
        red(vista.filter(x => !anulado(x)).reduce((s, x) => s + n0(x.gasto_transporte), 0), 2), null, null,
        red(vista.reduce((s, x) => s + Math.max(saldoDe(x, pagado), 0), 0), 2), null, null]
    }]);
  }

  // ============================================================
  //  PANTALLA: CUENTAS POR PAGAR
  // ============================================================
  const fCxp = { empresaId: '', sucursalId: '', proveedor: '', vista: 'PENDIENTES', limite: 50 };

  App.pantalla('cuentas-pagar', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await alcance();
      vistaValida(fCxp, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Cuentas por pagar</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fCxp, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const provs = await proveedoresDe(fCxp.empresaId, true);
      const nomProv = id => (provs.find(p => mismo(p.id, id)) || {}).razon_social || '';
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      const pagado = await pagosPorCompra();
      const creditos = (await Datos.listar('COMPRAS', x => ids.has(String(x.sucursal_id)) && x.tipo_pago === 'CREDITO' && !anulado(x)))
        .map(x => ({ x: x, saldo: saldoDe(x, pagado), dias: x.fecha_vencimiento ? diasHasta(x.fecha_vencimiento) : 9999 }))
        .sort((p, q) => p.dias - q.dias || String(p.x.fecha).localeCompare(String(q.x.fecha)));
      const pend = creditos.filter(o => o.saldo > 0.005);
      const total = red(pend.reduce((s, o) => s + o.saldo, 0), 2);
      const vencido = red(pend.filter(o => o.dias < 0).reduce((s, o) => s + o.saldo, 0), 2);
      const semana = red(pend.filter(o => o.dias >= 0 && o.dias <= 7).reduce((s, o) => s + o.saldo, 0), 2);
      const porProv = new Map();
      pend.forEach(o => {
        const k = String(o.x.proveedor_id);
        const g = porProv.get(k) || { id: k, n: 0, saldo: 0, vencido: 0 };
        g.n++; g.saldo = red(g.saldo + o.saldo, 2); if (o.dias < 0) g.vencido = red(g.vencido + o.saldo, 2);
        porProv.set(k, g);
      });
      const pagos = (await Datos.listar('PAGOS_PROVEEDORES', p => ids.has(String(p.sucursal_id)))).sort((p, q) => String(q.fecha).localeCompare(String(p.fecha)) || String(q.numero).localeCompare(String(p.numero)));
      const compraDe = new Map(creditos.map(o => [String(o.x.id), o.x]));
      const pendEnvio = await pendientesDe('PAGOS_PROVEEDORES');

      raiz.innerHTML = '<div class="titulo"><div><h1>Cuentas por pagar</h1><p>Compras a crédito con saldo pendiente y pagos a proveedores.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="exportar">' + ico('download') + 'Exportar Excel</button></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Total por pagar</span><b class="cifra chica' + (total > 0 ? ' amarilla' : '') + '">' + bs(total) + '</b></div>' +
        '<button class="tarjeta tile' + (fCxp.vista === 'VENCIDAS' ? ' elegida' : '') + '" data-vista="VENCIDAS"><span>Vencido</span><b class="cifra chica' + (vencido > 0 ? ' roja' : '') + '">' + bs(vencido) + '</b></button>' +
        '<div class="tarjeta tile"><span>Vence en 7 días</span><b class="cifra chica">' + bs(semana) + '</b></div>' +
        '<button class="tarjeta tile' + (fCxp.vista === 'PENDIENTES' ? ' elegida' : '') + '" data-vista="PENDIENTES"><span>Compras con saldo</span><b class="cifra">' + pend.length + '</b></button></div>' +
        (porProv.size ? '<div class="tarjeta bloque"><h3>' + ico('truck') + 'Deuda por proveedor</h3><div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Proveedor</th><th class="num">Compras</th>' +
          '<th class="num">Vencido</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          Array.from(porProv.values()).sort((p, q) => q.saldo - p.saldo).map(g => '<tr><td><b>' + esc(nomProv(g.id)) + '</b></td><td class="num">' + g.n + '</td>' +
            '<td class="num">' + (g.vencido ? '<b class="txt-rojo">' + bs(g.vencido) + '</b>' : '—') + '</td><td class="num"><b>' + bs(g.saldo) + '</b></td>' +
            '<td class="acc"><button class="btn btn-chico btn-azul" data-acc="pagarProv" data-id="' + esc(g.id) + '">' + icoX('pago') + 'Pagar</button></td></tr>').join('') +
          '</tbody></table></div></div>' : '') +
        '<div class="filtros">' + selectorHtml(fCxp, a, { todas: true }) +
        '<div class="campo corto"><label for="cxProv">Proveedor</label>' + lista('cxProv', [['', 'Todos']].concat(provs.map(p => [p.id, p.razon_social])), fCxp.proveedor) + '</div>' +
        '<div class="campo corto"><label for="cxVista">Mostrar</label>' + lista('cxVista', [['PENDIENTES', 'Con saldo'], ['VENCIDAS', 'Vencidas'], ['PAGADAS', 'Pagadas'],
          ['TODAS', 'Todas las compras a crédito'], ['PAGOS', 'Pagos registrados']], fCxp.vista) + '</div></div>' +
        '<div id="cxLista"></div>';

      const pintar = () => {
        const cont = $('#cxLista', raiz);
        const okProv = id => !fCxp.proveedor || mismo(id, fCxp.proveedor);
        if (fCxp.vista === 'PAGOS') {
          const vista = pagos.filter(p => okProv(p.proveedor_id));
          if (!vista.length) { cont.innerHTML = vacio('wallet', 'No hay pagos registrados.'); return; }
          const mostrar = vista.slice(0, fCxp.limite);
          cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Proveedor</th><th>Compra</th><th>Método</th>' +
            '<th class="num">Monto</th><th>Estado</th><th>Comprobante</th><th></th></tr></thead><tbody>' +
            mostrar.map(p => '<tr' + (anulado(p) ? ' class="inactivo"' : '') + '><td class="mono"><b>' + esc(p.numero) + '</b>' + etiquetaEnvio(pendEnvio[p.id]) + '</td><td>' + fechaCorta(p.fecha) + '</td>' +
              '<td>' + esc(nomProv(p.proveedor_id)) + '</td><td class="mono">' + esc((compraDe.get(String(p.compra_id)) || {}).numero || '') + '</td>' +
              '<td>' + esc(p.metodo_pago) + (p.referencia ? '<span class="sub">' + esc(p.referencia) + '</span>' : '') + '</td><td class="num"><b>' + bs(p.monto) + '</b></td>' +
              '<td>' + etiquetaEstadoDoc(p) + (anulado(p) ? '<span class="sub">' + esc(p.motivo_anulacion) + '</span>' : '') + '</td>' +
              '<td>' + botonComprobante(p) + '</td>' +
              '<td class="acc">' + (anulado(p) ? '' : '<button class="btn btn-chico btn-peligro" data-acc="anularPago" data-id="' + esc(p.id) + '">Anular</button>') + '</td></tr>').join('') +
            '</tbody></table></div>' + (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>' :
              '<p class="nota" style="margin-top:10px">' + vista.length + ' pago(s) · ' + bs(vista.filter(p => !anulado(p)).reduce((s, p) => s + n0(p.monto), 0)) + ' pagado.</p>');
          return;
        }
        const filtro = { PENDIENTES: o => o.saldo > 0.005, VENCIDAS: o => o.saldo > 0.005 && o.dias < 0, PAGADAS: o => o.saldo <= 0.005, TODAS: () => true }[fCxp.vista] || (o => o.saldo > 0.005);
        const vista = creditos.filter(o => filtro(o) && okProv(o.x.proveedor_id));
        if (!vista.length) { cont.innerHTML = vacio('check', fCxp.vista === 'PENDIENTES' ? 'No hay deudas pendientes. ✔' : 'No hay compras en esta vista.'); return; }
        const mostrar = vista.slice(0, fCxp.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Compra</th><th>Proveedor</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Vence</th><th class="num">Total</th><th class="num">Pagado</th><th class="num">Saldo</th><th></th></tr></thead><tbody>' +
          mostrar.map(o => {
            const x = o.x;
            const venceTxt = !x.fecha_vencimiento ? '—' : o.saldo <= 0.005 ? fechaCorta(x.fecha_vencimiento) :
              o.dias < 0 ? '<b class="txt-rojo">Vencida hace ' + (-o.dias) + ' día(s)</b>' : o.dias === 0 ? '<b class="txt-amarillo">Vence hoy</b>' : 'En ' + o.dias + ' día(s)';
            return '<tr class="clic" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b><span class="sub">' + fechaCorta(x.fecha) +
              (x.nro_doc_proveedor ? ' · factura ' + esc(x.nro_doc_proveedor) : '') + '</span></td><td>' + esc(nomProv(x.proveedor_id)) + '</td>' +
              (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') +
              '<td>' + venceTxt + (x.fecha_vencimiento && o.saldo > 0.005 ? '<span class="sub">' + fechaCorta(x.fecha_vencimiento) + '</span>' : '') + '</td>' +
              '<td class="num">' + bs(x.total) + '</td><td class="num">' + bs(pagado.get(String(x.id)) || 0) + '</td>' +
              '<td class="num">' + (o.saldo > 0.005 ? '<b class="' + (o.dias < 0 ? 'txt-rojo' : '') + '">' + bs(o.saldo) + '</b>' : '<span class="etiqueta verde">Pagada</span>') + '</td>' +
              '<td class="acc">' + (o.saldo > 0.005 ? '<button class="btn btn-chico btn-azul" data-acc="pagar" data-id="' + esc(x.id) + '">' + icoX('pago') + 'Pagar</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>'
            : '<p class="nota" style="margin-top:10px">' + vista.length + ' compra(s) · saldo ' + bs(vista.reduce((s, o) => s + Math.max(o.saldo, 0), 0)) + '.</p>');
      };
      pintar();
      $('#cxProv', raiz).onchange = e => { fCxp.proveedor = e.target.value; fCxp.limite = 50; pintar(); };
      $('#cxVista', raiz).onchange = e => { fCxp.vista = e.target.value; fCxp.limite = 50; App.refrescarContexto(); };
      enlazarSelector(raiz, fCxp, () => App.refrescarContexto());
      raiz.onclick = async ev => {
        if (await accionComprobante(ev, pagos, null, () => App.refrescarContexto())) return;
        const t = ev.target.closest('[data-vista]');
        if (t) { fCxp.vista = t.dataset.vista; return App.refrescarContexto(); }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        ev.stopPropagation();
        switch (b.dataset.acc) {
          case 'ver': { const o = creditos.find(y => mismo(y.x.id, b.dataset.id)); return o ? verCompra(o.x) : null; }
          case 'pagar': { const o = creditos.find(y => mismo(y.x.id, b.dataset.id)); return o ? formPago({ compras: [o.x] }) : null; }
          case 'pagarProv': return formPago({ compras: pend.filter(o => mismo(o.x.proveedor_id, b.dataset.id)).map(o => o.x), proveedor: provs.find(p => mismo(p.id, b.dataset.id)) });
          case 'anularPago': {
            const p = pagos.find(y => mismo(y.id, b.dataset.id));
            const motivo = await pedirMotivo('Anular pago ' + p.numero, 'El monto (' + bs(p.monto) + ') vuelve a quedar como deuda de la compra.');
            if (!motivo) return;
            await Datos.anular('PAGOS_PROVEEDORES', p.id, motivo);
            App.aviso('Pago anulado', 'ok');
            return App.refrescarContexto();
          }
          case 'mas': fCxp.limite += 100; return pintar();
          case 'exportar': return exportarCxp(creditos, pagos, nomProv, nomSuc, pagado, compraDe);
        }
      };
    }
  });

  /**
   * Registrar un pago. op.compras: una compra, o varias del mismo proveedor (el monto se reparte
   * empezando por la que vence primero).
   */
  async function formPago(op) {
    const pagado = await pagosPorCompra();
    const compras = op.compras.map(x => ({ x: x, saldo: saldoDe(x, pagado) })).filter(o => o.saldo > 0.005)
      .sort((p, q) => String(p.x.fecha_vencimiento || '9').localeCompare(String(q.x.fecha_vencimiento || '9')) || String(p.x.fecha).localeCompare(String(q.x.fecha)));
    if (!compras.length) { App.aviso('No hay saldo pendiente.', 'info'); return; }
    const total = red(compras.reduce((s, o) => s + o.saldo, 0), 2);
    const prov = op.proveedor || (compras[0].x.proveedor_id ? await Datos.obtener('PROVEEDORES', compras[0].x.proveedor_id) : null);
    const metodos = (await Datos.lista('METODO_PAGO')).map(m => [m.codigo, m.nombre]);
    const varias = compras.length > 1;
    const f = App.modal({
      titulo: 'Pago a ' + (prov ? prov.razon_social : 'proveedor'),
      html: '<p class="nota">' + (varias ? compras.length + ' compras con saldo. El pago se aplica primero a la que vence antes.' : 'Compra ' + esc(compras[0].x.numero) + '.') +
        ' Saldo total: <b>' + bs(total) + '</b>.</p>' +
        '<div class="form-2">' +
        campoNum('pMonto', 'Monto (Bs)', total, { req: true }) +
        campo('pFecha', 'Fecha', hoy(), { tipo: 'date', req: true }) +
        campoLista('pMetodo', 'Método de pago', metodos.length ? metodos : [['EFECTIVO', 'Efectivo']], 'EFECTIVO') +
        campo('pRef', 'Referencia', '', { ph: 'N.º de transferencia, cheque, recibo…', attrs: ' maxlength="60"' }) +
        campo('pObs', 'Observación', '', { clase: 'todo', attrs: ' maxlength="150"' }) +
        '<div class="campo todo"><label>Imagen del comprobante <small class="suave">(opcional · ej. captura del pago por QR · necesita internet)</small></label>' +
        '<div class="comp-fila"><span class="comp-vista" id="pCompVista"></span><button type="button" class="btn btn-borde" id="pCompBtn">' + ico('upload') + 'Elegir imagen</button>' +
        '<button type="button" class="btn btn-icono oculto" id="pCompQuitar" title="Quitar imagen" aria-label="Quitar imagen">' + icoX('quitar') + '</button>' +
        '<input type="file" id="pComp" accept="image/*" hidden></div>' +
        '<span class="ayuda">Se guarda en Drive: APP-WEB › IMAGENES › PAGOS › ALMACEN, con el nombre proveedor_fecha_compra.jpg</span></div>' +
        '</div><div id="pReparto"></div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Registrar pago', clase: 'btn-principal', accion: m => guardar(m) }]
    });
    let comprobante = null;
    const ponerComp = archivo => {
      comprobante = archivo || null;
      $('#pCompVista', f).innerHTML = comprobante ? '<img src="' + URL.createObjectURL(comprobante) + '" alt="">' : '';
      $('#pCompQuitar', f).classList.toggle('oculto', !comprobante);
      $('#pCompBtn', f).lastChild.textContent = comprobante ? 'Cambiar imagen' : 'Elegir imagen';
    };
    $('#pCompBtn', f).onclick = () => $('#pComp', f).click();
    $('#pComp', f).onchange = e => { ponerComp(e.target.files && e.target.files[0]); e.target.value = ''; };
    $('#pCompQuitar', f).onclick = () => ponerComp(null);
    const repartir = monto => {
      let resto = red(monto, 2);
      return compras.map(o => { const a2 = red(Math.min(resto, o.saldo), 2); resto = red(resto - a2, 2); return { x: o.x, saldo: o.saldo, monto: a2 }; }).filter(r => r.monto > 0);
    };
    const pintar = () => {
      const m = num($('#pMonto', f).value) || 0;
      const r = repartir(m);
      $('#pReparto', f).innerHTML = (varias && m > 0 ? '<div class="tabla-env" style="margin-bottom:10px"><table class="tabla compacta"><thead><tr><th>Compra</th><th>Vence</th><th class="num">Saldo</th><th class="num">Se paga</th></tr></thead><tbody>' +
        compras.map(o => { const a2 = r.find(y => y.x === o.x); return '<tr><td class="mono">' + esc(o.x.numero) + '</td><td>' + fechaCorta(o.x.fecha_vencimiento) + '</td><td class="num">' + bs(o.saldo) +
          '</td><td class="num"><b>' + (a2 ? bs(a2.monto) : '—') + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        (m > total + 0.005 ? '<div class="msg msg-error">El monto es mayor que el saldo (' + bs(total) + ').</div>' : '');
    };
    $('#pMonto', f).addEventListener('input', pintar);
    pintar();

    async function guardar(m) {
      try {
        const monto = leerNumero(m, 'pMonto', 'el monto', { req: true, mayorCero: true });
        if (monto > total + 0.005) return mensaje(m, 'El monto no puede ser mayor que el saldo (' + bs(total) + ').');
        const fechaD = $('#pFecha', m).value;
        if (!fechaD) return mensaje(m, 'Elija la fecha del pago.');
        if (fechaD > hoy()) return mensaje(m, 'La fecha del pago no puede ser futura.');
        const reparto = repartir(monto);
        const regs = [];
        for (const r of reparto) {
          regs.push({ tabla: 'PAGOS_PROVEEDORES', fila: { id: U.uuid(), numero: await Datos.numero('PPR', r.x.sucursal_id), empresa_id: r.x.empresa_id,
            sucursal_id: r.x.sucursal_id, proveedor_id: r.x.proveedor_id, compra_id: r.x.id, fecha: fechaISO(fechaD), monto: r.monto,
            metodo_pago: $('#pMetodo', m).value, referencia: txt($('#pRef', m).value), observacion: txt($('#pObs', m).value), comprobante_url: '', estado: 'ACTIVO' } });
        }
        await Datos.guardarVarios(regs);
        App.aviso('Pago registrado: ' + bs(monto) + (regs.length > 1 ? ' en ' + regs.length + ' compras' : ''), 'ok');
        // La imagen se sube en segundo plano: se puede seguir trabajando
        if (comprobante) subirEnSegundoPlano(comprobante, nombreComprobante(prov, fechaD, reparto[0].x), regs.map(r => r.fila.id));
        await App.refrescarContexto();
        return true;
      } catch (e) { return mensaje(m, e.message || String(e)); }
    }
  }

  function exportarCxp(creditos, pagos, nomProv, nomSuc, pagado, compraDe) {
    Excel.descargar('Cuentas_por_pagar_' + hoy() + '.xlsx', [{
      nombre: 'Por pagar', titulo: 'Cuentas por pagar', subtitulo: fechaCorta(hoy()) + ' · compras a crédito',
      columnas: [{ t: 'Compra', w: 22 }, { t: 'Fecha', w: 11 }, { t: 'Sucursal', w: 16 }, { t: 'Proveedor', w: 26 }, { t: 'Factura / nota', w: 14 }, { t: 'Vence', w: 11 },
        { t: 'Días', w: 8, tipo: 'num' }, { t: 'Total', w: 13, tipo: 'bs' }, { t: 'Pagado', w: 13, tipo: 'bs' }, { t: 'Saldo', w: 13, tipo: 'bs' }, { t: 'Situación', w: 12 }],
      filas: creditos.map(o => [txt(o.x.numero), fechaCorta(o.x.fecha), nomSuc(o.x.sucursal_id), nomProv(o.x.proveedor_id), txt(o.x.nro_doc_proveedor),
        o.x.fecha_vencimiento ? fechaCorta(o.x.fecha_vencimiento) : '', o.saldo > 0.005 && o.dias !== 9999 ? o.dias : '', n0(o.x.total), pagado.get(String(o.x.id)) || 0,
        Math.max(o.saldo, 0), o.saldo <= 0.005 ? 'Pagada' : o.dias < 0 ? 'Vencida' : 'Pendiente']),
      totales: ['TOTAL', null, null, null, null, null, null, red(creditos.reduce((s, o) => s + n0(o.x.total), 0), 2), null, red(creditos.reduce((s, o) => s + Math.max(o.saldo, 0), 0), 2), null]
    }, {
      nombre: 'Pagos', titulo: 'Pagos a proveedores', subtitulo: fechaCorta(hoy()),
      columnas: [{ t: 'Número', w: 22 }, { t: 'Fecha', w: 11 }, { t: 'Proveedor', w: 26 }, { t: 'Compra', w: 22 }, { t: 'Método', w: 14 }, { t: 'Referencia', w: 18 },
        { t: 'Monto', w: 13, tipo: 'bs' }, { t: 'Estado', w: 10 }, { t: 'Motivo anulación', w: 24 }],
      filas: pagos.map(p => [txt(p.numero), fechaCorta(p.fecha), nomProv(p.proveedor_id), (compraDe.get(String(p.compra_id)) || {}).numero || '', txt(p.metodo_pago), txt(p.referencia),
        n0(p.monto), anulado(p) ? 'ANULADO' : 'VIGENTE', txt(p.motivo_anulacion)])
    }]);
  }

  // ============================================================
  //  AJUSTES DE INVENTARIO
  // ============================================================
  /**
   * Arma los registros de un ajuste (no guarda).
   * op: { suc, tipo: 'CONTEO'|'CANTIDAD', motivo, observacion, lineas: [{ p, stockSistema, contada, diferencia, costo, obs }] }
   */
  async function registrosAjuste(op) {
    const suc = op.suc;
    const id = U.uuid();
    const numero = await Datos.numero('AJS', suc.id);
    const ahora = U.ahoraISO();
    const regs = [{ tabla: 'AJUSTES', fila: { id: id, numero: numero, empresa_id: suc.empresa_id, sucursal_id: suc.id, fecha: ahora, tipo: op.tipo,
      motivo: op.motivo, observacion: op.observacion || '', estado: 'ACTIVO' } }];
    op.lineas.forEach(l => {
      const detId = U.uuid();
      regs.push({ tabla: 'AJUSTES_DETALLE', fila: { id: detId, ajuste_id: id, producto_id: l.p.id, stock_sistema: red(l.stockSistema, 6),
        cantidad_contada: op.tipo === 'CONTEO' ? red(l.contada, 6) : '', diferencia: red(l.diferencia, 6), costo_unitario: l.costo > 0 ? red(l.costo, 4) : '',
        observacion: l.obs || '' } });
      if (Math.abs(l.diferencia) < 0.0005) return;
      regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: l.p.id,
        tipo: l.diferencia > 0 ? 'AJUSTE_ENTRADA' : 'AJUSTE_SALIDA', cantidad: red(l.diferencia, 6), costo_unitario: l.costo > 0 ? red(l.costo, 4) : '',
        precio_unitario: '', documento_tipo: 'AJUSTE', documento_id: id, documento_numero: numero, detalle_id: detId, anula_movimiento_id: '',
        observacion: (op.origen === 'IMPORTACION' ? 'Importación · ' : '') + (op.nombreMotivo || op.motivo) } });
    });
    return { regs: regs, id: id, numero: numero };
  }

  const fAjs = { empresaId: '', sucursalId: '', estado: 'ACTIVO', tipo: '', buscar: '', limite: 50 };

  App.pantalla('ajustes', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const a = await alcance();
      vistaValida(fAjs, a, true);
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Ajustes de inventario</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      const sucs = sucursalesDe(fAjs, a);
      const ids = new Set(sucs.map(s => String(s.id)));
      const ajustes = (await Datos.listar('AJUSTES', x => ids.has(String(x.sucursal_id)))).sort((p, q) => String(q.fecha).localeCompare(String(p.fecha)));
      const det = await Datos.listar('AJUSTES_DETALLE');
      const resumen = new Map();
      det.forEach(d => {
        const r = resumen.get(String(d.ajuste_id)) || { n: 0, mas: 0, menos: 0, valor: 0 };
        r.n++;
        const dif = n0(d.diferencia);
        if (dif > 0) r.mas += dif; else r.menos += dif;
        r.valor += dif * n0(d.costo_unitario);
        resumen.set(String(d.ajuste_id), r);
      });
      const motivos = new Map((await Datos.listar('LISTAS', l => l.lista === 'MOTIVO_AJUSTE')).map(l => [String(l.codigo), l.nombre]));
      const nomSuc = id => (a.sucursales.find(s => mismo(s.id, id)) || {}).nombre || '';
      const nomUsu = await nombresUsuarios();
      const pend = await pendientesDe('AJUSTES');
      const mes = hoy().slice(0, 7);
      const delMes = ajustes.filter(x => !anulado(x) && String(x.fecha).slice(0, 7) === mes);
      const valorMes = delMes.reduce((s, x) => s + ((resumen.get(String(x.id)) || {}).valor || 0), 0);

      raiz.innerHTML = '<div class="titulo"><div><h1>Ajustes de inventario</h1><p>Corrigen el stock sin tocar los movimientos: por conteo físico o por cantidad (+/−). ' +
        'Siempre con motivo; se anulan, nunca se borran.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="exportar">' + ico('download') + 'Exportar Excel</button>' +
        '<button class="btn btn-borde" data-acc="nuevoConteo">' + ico('clipboard') + 'Conteo físico</button>' +
        '<button class="btn btn-principal" data-acc="nuevo">' + icoX('mas') + 'Nuevo ajuste</button></div></div>' +
        '<div class="tiles"><div class="tarjeta tile"><span>Ajustes de este mes</span><b class="cifra">' + delMes.length + '</b></div>' +
        '<div class="tarjeta tile"><span>Valor ajustado en el mes (al costo)</span><b class="cifra chica ' + (valorMes < 0 ? 'roja' : '') + '">' + bs(valorMes) + '</b></div></div>' +
        '<div class="filtros">' + selectorHtml(fAjs, a, { todas: true }) +
        '<div class="campo"><label for="ajBuscar">Buscar</label><input class="entrada" id="ajBuscar" value="' + esc(fAjs.buscar) + '" autocomplete="off" placeholder="Número u observación"></div>' +
        '<div class="campo corto"><label for="ajTipo">Tipo</label>' + lista('ajTipo', [['', 'Todos'], ['CONTEO', 'Conteo físico'], ['CANTIDAD', 'Por cantidad']], fAjs.tipo) + '</div>' +
        '<div class="campo corto"><label for="ajEstado">Estado</label>' + lista('ajEstado', [['ACTIVO', 'Vigentes'], ['ANULADO', 'Anulados'], ['TODOS', 'Todos']], fAjs.estado) + '</div></div>' +
        '<div id="ajLista"></div>';

      let vista = [];
      const pintar = () => {
        const b = norm(fAjs.buscar);
        vista = ajustes.filter(x => (fAjs.estado === 'TODOS' || (fAjs.estado === 'ANULADO') === anulado(x)) && (!fAjs.tipo || x.tipo === fAjs.tipo) &&
          (!b || norm([x.numero, x.observacion, motivos.get(String(x.motivo))].join(' ')).indexOf(b) >= 0));
        const cont = $('#ajLista', raiz);
        if (!ajustes.length) { cont.innerHTML = vacio('sliders', '<b>Todavía no hay ajustes.</b><br>Use <b>Conteo físico</b> para registrar lo que contó, o <b>Nuevo ajuste</b> para sumar o restar.'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ningún ajuste coincide.'); return; }
        const mostrar = vista.slice(0, fAjs.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th>' + (sucs.length > 1 ? '<th>Sucursal</th>' : '') +
          '<th>Tipo / motivo</th><th class="num">Productos</th><th class="num">Entradas</th><th class="num">Salidas</th><th class="num">Valor</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(x => {
            const r = resumen.get(String(x.id)) || { n: 0, mas: 0, menos: 0, valor: 0 };
            return '<tr class="clic' + (anulado(x) ? ' inactivo' : '') + '" data-acc="ver" data-id="' + esc(x.id) + '"><td><b class="mono">' + esc(x.numero) + '</b>' + etiquetaEnvio(pend[x.id]) +
              '<span class="sub">' + esc(nomUsu(x.creado_por)) + '</span></td><td>' + fechaCorta(x.fecha) + '</td>' + (sucs.length > 1 ? '<td>' + esc(nomSuc(x.sucursal_id)) + '</td>' : '') +
              '<td>' + (x.tipo === 'CONTEO' ? 'Conteo físico' : 'Por cantidad') + '<span class="sub">' + esc(motivos.get(String(x.motivo)) || x.motivo) + (x.observacion ? ' · ' + esc(x.observacion) : '') + '</span></td>' +
              '<td class="num">' + r.n + '</td><td class="num txt-verde">' + (r.mas ? '+' + fmt(r.mas) : '—') + '</td><td class="num txt-rojo">' + (r.menos ? fmt(r.menos) : '—') + '</td>' +
              '<td class="num ' + (r.valor < 0 ? 'txt-rojo' : '') + '">' + (r.valor ? bs(red(r.valor, 2)) : '—') + '</td><td>' + etiquetaEstadoDoc(x) + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más</button></div>' : '<p class="nota" style="margin-top:10px">' + vista.length + ' ajuste(s).</p>');
      };
      pintar();
      const iB = $('#ajBuscar', raiz);
      iB.oninput = () => { fAjs.buscar = iB.value; pintar(); };
      $('#ajTipo', raiz).onchange = e => { fAjs.tipo = e.target.value; pintar(); };
      $('#ajEstado', raiz).onchange = e => { fAjs.estado = e.target.value; pintar(); };
      enlazarSelector(raiz, fAjs, () => App.refrescarContexto());
      raiz.onclick = ev => {
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        switch (b.dataset.acc) {
          case 'nuevo': return formAjuste({ sucursalId: fAjs.sucursalId, tipo: 'CANTIDAD' });
          case 'nuevoConteo': return formAjuste({ sucursalId: fAjs.sucursalId, tipo: 'CONTEO' });
          case 'ver': { const x = ajustes.find(y => mismo(y.id, b.dataset.id)); return x ? verAjuste(x, motivos) : null; }
          case 'mas': fAjs.limite += 100; return pintar();
          case 'exportar': return exportarAjustes(vista, det, motivos, nomSuc, nomUsu);
        }
      };
    }
  });

  /** Formulario de ajuste. op: { sucursalId, tipo: 'CONTEO'|'CANTIDAD', productos: [p], fija: true (no cambiar sucursal) } */
  async function formAjuste(op) {
    op = op || {};
    const a = await alcance();
    if (!a.sucursales.length) { App.aviso('No tiene sucursales donde ajustar.', 'error'); return; }
    let suc = a.sucursales.find(s => mismo(s.id, op.sucursalId)) ||
      (App.contexto.sucursal && a.sucursales.find(s => mismo(s.id, App.contexto.sucursal.id))) || a.sucursales[0];
    const motivosL = (await Datos.lista('MOTIVO_AJUSTE')).map(m => [m.codigo, m.nombre]);
    if (!motivosL.length) motivosL.push(['OTRO', 'Otro']);
    const est = { tipo: op.tipo === 'CONTEO' ? 'CONTEO' : 'CANTIDAD', lineas: [], stock: new Map(), ps: new Map() };
    const cargarSucursal = async () => {
      est.stock = await Catalogo.stocks(suc.id);
      est.ps = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, suc.id))).map(x => [String(x.producto_id), x]));
    };
    await cargarSucursal();
    const nombreSuc = s => (esAG() && a.empresas.length > 1 ? ((a.empresas.find(e => mismo(e.id, s.empresa_id)) || {}).nombre || '') + ' · ' : '') + s.nombre;
    const motivoIni = est.tipo === 'CONTEO' && motivosL.some(m => m[0] === 'CONTEO') ? 'CONTEO' : (motivosL.find(m => m[0] !== 'CONTEO') || motivosL[0])[0];

    const f = modalAncho({
      titulo: 'Ajuste de inventario',
      cerrable: false,
      html: '<div class="form-2">' +
        campoLista('aSuc', 'Sucursal', a.sucursales.map(s => [s.id, nombreSuc(s)]), suc.id, { attrs: a.sucursales.length > 1 && !op.fija ? '' : ' disabled' }) +
        campoLista('aMotivo', 'Motivo', motivosL, motivoIni, { req: true }) +
        '<div class="campo todo"><label>Cómo se ajusta</label><div class="checks dos">' +
        '<label class="check"><input type="radio" name="aTipo" value="CONTEO"' + (est.tipo === 'CONTEO' ? ' checked' : '') + '><span><b>Por conteo físico</b><small>Escriba lo que contó; el sistema calcula la diferencia.</small></span></label>' +
        '<label class="check"><input type="radio" name="aTipo" value="CANTIDAD"' + (est.tipo === 'CANTIDAD' ? ' checked' : '') + '><span><b>Por cantidad (+/−)</b><small>Sume o reste una cantidad (merma, daño, error…).</small></span></label></div></div>' +
        campo('aObs', 'Observación', '', { clase: 'todo', ph: 'Ej. Conteo de fin de mes, pasillo 3', attrs: ' maxlength="200"' }) +
        '<div class="seccion-form">Productos</div>' +
        '<div class="todo" id="aBuscador"></div><div class="todo" id="aLineas"></div><div class="todo" id="aTotales"></div>' +
        '</div><div class="f-msg"></div>',
      botones: [{ t: 'Cancelar', accion: async () => !est.lineas.length || await App.confirmar('Salir sin guardar', 'Se perderán los productos cargados en este ajuste.', 'Salir', 'btn-peligro') },
        { t: 'Guardar ajuste', clase: 'btn-principal', accion: m => guardar(m) }]
    });
    $('.modal', f).classList.add('extra-ancho');

    /** Unidades de una línea: cajas × upc + paquetes × upp + unidades. null si no escribió nada. */
    const unidadesLinea = l => {
      const p = l.p;
      const vals = [l.cajas, l.paquetes, l.unid, l.piezas], pz = Catalogo.piezas(est.ps.get(String(p.id)), p);
      if (vals.every(v => !txt(v))) return null;
      return red(n0(l.cajas) * (n0(p.unidades_por_caja) || 1) + n0(l.paquetes) * (n0(p.unidades_por_paquete) || 1) + n0(l.unid) + (pz ? n0(l.piezas) / pz : 0), 6);
    };
    const calcular = () => est.lineas.map(l => {
      const stockSistema = est.stock.get(String(l.p.id)) || 0;
      const u = unidadesLinea(l);
      const ps = est.ps.get(String(l.p.id));
      const costo = ps ? n0(ps.costo_promedio) : 0;
      let diferencia = 0, contada = null;
      if (u !== null) {
        if (est.tipo === 'CONTEO') { contada = u; diferencia = red(u - stockSistema, 6); }
        else diferencia = l.signo === '-' ? -u : u;
        if (Math.abs(diferencia) < 0.0005) diferencia = 0;
      }
      const partes = [];
      if (txt(l.cajas)) partes.push(fmt(n0(l.cajas)) + ' caja(s)');
      if (txt(l.paquetes)) partes.push(fmt(n0(l.paquetes)) + ' paq.');
      if (txt(l.unid)) partes.push(fmt(n0(l.unid)) + ' ' + textoUnid(l.p));
      if (txt(l.piezas)) partes.push(fmt(n0(l.piezas)) + ' pieza(s)');
      return { p: l.p, l: l, u: u, stockSistema: stockSistema, contada: contada, diferencia: diferencia, costo: costo, obs: partes.length > 1 || txt(l.piezas) ? partes.join(' + ') : '' };
    });

    const pintarLineas = () => {
      const cont = $('#aLineas', f);
      if (!est.lineas.length) { cont.innerHTML = '<p class="vacio" style="padding:14px">Agregue los productos a ajustar: escriba el nombre o escanee el código.</p>'; recalcular(); return; }
      const conteo = est.tipo === 'CONTEO';
      cont.innerHTML = '<div class="tabla-env"><table class="tabla compacta lineas"><thead><tr><th>Producto</th><th class="num">Stock en el sistema</th>' +
        (conteo ? '' : '<th>Entra / sale</th>') + '<th>' + (conteo ? 'Cantidad contada' : 'Cantidad') + '</th><th class="num">Diferencia</th><th class="num">Valor</th><th></th></tr></thead><tbody>' +
        est.lineas.map((l, i) => {
          const p = l.p, upc = n0(p.unidades_por_caja), upp = n0(p.unidades_por_paquete);
          const ps = est.ps.get(String(p.id));
          const ent = (k, ph, etq) => '<label class="cant-in"><input class="entrada num-in" data-campo="' + k + '" inputmode="decimal" placeholder="' + ph + '" value="' + esc(fmtNum(l[k])) + '"><small>' + etq + '</small></label>';
          return '<tr data-i="' + i + '"><td class="prod"><b>' + esc(p.nombre) + '</b><span class="sub">' + esc(p.codigo) +
            (!ps || ps.estado === 'INACTIVO' ? ' · <span class="txt-amarillo">no asignado a la sucursal</span>' : '') + '</span>' + (ps ? Catalogo.ubicHtml(ps.ubicacion) : '') + '</td>' +
            '<td class="num" data-sis></td>' +
            (conteo ? '' : '<td>' + lista('', [['+', '+ Entra'], ['-', '− Sale']], l.signo, ' data-campo="signo"') + '</td>') +
            '<td><div class="cant-pres">' + (() => {
              const pz = Catalogo.piezas(ps, p), caja = upc > 1 ? ent('cajas', '0', esc(Catalogo.textoEmpaque('Caja', upc, p))) : '', paq = upp > 1 ? ent('paquetes', '0', esc(Catalogo.textoEmpaque('Paquete', upp, p))) : '';
              // Fase 12.5.17: si se vende por pieza, primero PIEZAS y la unidad del producto
              return pz ? ent('piezas', '0', 'Por pieza').replace('cant-in', 'cant-in pieza') + ent('unid', '0', 'Por ' + esc(textoUnid(p)) + ' (' + fmt(pz) + ' piezas)').replace('cant-in', 'cant-in pieza') + paq + caja
                : caja + paq + ent('unid', '0', esc(textoUnid(p)).toLowerCase());
            })() + '</div><span class="sub" data-eq></span></td>' +
            '<td class="num" data-dif></td><td class="num" data-val></td>' +
            '<td class="acc"><button type="button" class="btn btn-icono" data-quitar="' + i + '" title="Quitar" aria-label="Quitar">' + icoX('quitar') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      recalcular();
    };
    const recalcular = () => {
      const calc = calcular();
      calc.forEach((x, i) => {
        const tr = $('tr[data-i="' + i + '"]', f);
        if (!tr) return;
        const pzT = v => Catalogo.textoPiezas(v, est.ps.get(String(x.p.id)), x.p) || fmt(v);   // Fase 12.5.1
        $('[data-sis]', tr).innerHTML = '<b>' + pzT(x.stockSistema) + '</b><span class="sub">' + esc(textoUnid(x.p)) + '</span>';
        $('[data-dif]', tr).innerHTML = x.u === null ? '<span class="suave">—</span>' : '<b class="' + (x.diferencia > 0 ? 'txt-verde' : x.diferencia < 0 ? 'txt-rojo' : '') + '">' +
          (x.diferencia > 0 ? '+' : '') + pzT(x.diferencia) + '</b><span class="sub">queda ' + pzT(x.stockSistema + x.diferencia) + '</span>';
        const pzE = Catalogo.piezas(est.ps.get(String(x.p.id)), x.p);   // Fase 12.5.17: cuánto es lo escrito
        $('[data-eq]', tr).innerHTML = pzE && x.u ? '= <b>' + fmt(Math.round(x.u * pzE * 1000) / 1000) + ' piezas</b> · ' + esc(pzT(x.u)) + ' · ' + fmt(red(x.u, 3)) + ' ' + esc(textoUnid(x.p)) : '';
        $('[data-val]', tr).textContent = x.u !== null && x.costo > 0 && x.diferencia ? bs(red(x.diferencia * x.costo, 2)) : '—';
      });
      const mas = calc.reduce((s, x) => s + Math.max(x.diferencia, 0), 0), menos = calc.reduce((s, x) => s + Math.min(x.diferencia, 0), 0);
      const valor = calc.reduce((s, x) => s + x.diferencia * x.costo, 0);
      $('#aTotales', f).innerHTML = calc.length ? '<div class="totales"><div><span>Productos</span><b>' + calc.length + '</b></div>' +
        '<div><span>Entran</span><b class="txt-verde">+' + fmt(mas) + '</b></div><div><span>Salen</span><b class="txt-rojo">' + fmt(menos) + '</b></div>' +
        '<div class="grande"><span>Valor del ajuste (al precio de adquisición)</span><b class="' + (valor < 0 ? 'txt-rojo' : '') + '">' + bs(red(valor, 2)) + '</b></div></div>' : '';
      return calc;
    };
    const elegir = (p, presentacion, escaneado) => {
      let l = est.lineas.find(x => mismo(x.p.id, p.id));
      const campoP = presentacion === 'CAJA' ? 'cajas' : presentacion === 'PAQUETE' ? 'paquetes' : !escaneado && Catalogo.piezas(est.ps.get(String(p.id)), p) ? 'piezas' : 'unid';
      // Escanear varias veces el mismo producto va sumando (útil para contar)
      if (l) { if (escaneado) { l[campoP] = n0(l[campoP]) + 1; App.aviso(p.nombre + ': +1 ' + NOMBRE_PRES[presentacion || 'UNIDAD'], 'ok', 2); } }
      else {
        l = { p: p, cajas: '', paquetes: '', unid: '', piezas: '', signo: '-' };
        if (est.tipo === 'CONTEO' && escaneado) l[campoP] = 1;
        est.lineas.push(l);
      }
      pintarLineas();
      const idx = est.lineas.indexOf(l);
      const inp = $('tr[data-i="' + idx + '"] [data-campo="' + campoP + '"]', f);
      if (inp && !n0(l[campoP])) inp.focus();
    };
    const bus = buscadorProductos($('#aBuscador', f), { sucursalId: () => suc.id, alElegir: elegir });
    $('#aLineas', f).addEventListener('input', ev => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr || !ev.target.dataset.campo) return;
      est.lineas[Number(tr.dataset.i)][ev.target.dataset.campo] = ev.target.value;
      recalcular();
    });
    $('#aLineas', f).addEventListener('change', ev => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr || ev.target.dataset.campo !== 'signo') return;
      est.lineas[Number(tr.dataset.i)].signo = ev.target.value;
      recalcular();
    });
    $('#aLineas', f).addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); bus.foco(); } });
    $('#aLineas', f).addEventListener('click', ev => {
      const b = ev.target.closest('[data-quitar]');
      if (!b) return;
      est.lineas.splice(Number(b.dataset.quitar), 1);
      pintarLineas();
    });
    $$('input[name="aTipo"]', f).forEach(r => {
      r.onchange = () => {
        est.tipo = r.value;
        const mot = $('#aMotivo', f);
        if (est.tipo === 'CONTEO' && motivosL.some(m => m[0] === 'CONTEO')) mot.value = 'CONTEO';
        else if (est.tipo === 'CANTIDAD' && mot.value === 'CONTEO') mot.value = (motivosL.find(m => m[0] !== 'CONTEO') || motivosL[0])[0];
        pintarLineas();
      };
    });
    $('#aSuc', f).onchange = async e => {
      suc = a.sucursales.find(s => mismo(s.id, e.target.value));
      await cargarSucursal();
      pintarLineas();
    };
    for (const p of (op.productos || [])) elegir(p, '', false);
    pintarLineas();

    async function guardar(m) {
      try {
        const calc = recalcular();
        if (!calc.length) return mensaje(m, 'Agregue al menos un producto.');
        const sinDato = calc.find(x => x.u === null);
        if (sinDato) return mensaje(m, sinDato.p.nombre + ': escriba la cantidad' + (est.tipo === 'CONTEO' ? ' contada (0 si no hay ninguno).' : '.'));
        const malo = est.lineas.find(l => [l.cajas, l.paquetes, l.unid, l.piezas].some(v => txt(v) && (num(v) === null || num(v) < 0)));
        if (malo) return mensaje(m, malo.p.nombre + ': escriba solo números positivos.');
        if (est.tipo === 'CANTIDAD' && calc.some(x => !x.diferencia)) return mensaje(m, 'Hay productos con cantidad 0. Quítelos o escriba la cantidad.');
        if (!calc.some(x => x.diferencia)) return mensaje(m, 'No hay diferencias: el stock contado es igual al del sistema. No hace falta ajustar.');
        const motivo = $('#aMotivo', m).value;
        if (!motivo) return mensaje(m, 'Elija el motivo.');
        const negativos = calc.filter(x => x.stockSistema + x.diferencia < 0);
        const valor = calc.reduce((s, x) => s + x.diferencia * x.costo, 0);
        if (!(await App.confirmar('Guardar ajuste', calc.filter(x => x.diferencia).length + ' producto(s) cambian de stock en ' + suc.nombre + '. Valor del ajuste: ' + bs(red(valor, 2)) + '.' +
          (negativos.length ? ' Atención: ' + negativos.map(x => x.p.codigo).join(', ') + ' quedarán con stock negativo.' : ''), 'Guardar'))) return false;
        const r = await registrosAjuste({ suc: suc, tipo: est.tipo, motivo: motivo, nombreMotivo: (motivosL.find(x => x[0] === motivo) || [])[1],
          observacion: txt($('#aObs', m).value), lineas: calc, origen: 'MANUAL' });
        // Si un producto no estaba asignado a la sucursal, se asigna
        const asignar = [];
        calc.forEach(x => {
          const ps = est.ps.get(String(x.p.id));
          if (!ps) asignar.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: { id: U.uuid(), empresa_id: suc.empresa_id, sucursal_id: suc.id, producto_id: x.p.id, ubicacion: '', stock_minimo: '', producto_especial: 'NO', estado: 'ACTIVO' } });
          else if (ps.estado === 'INACTIVO' && x.stockSistema + x.diferencia > 0) asignar.push({ tabla: 'PRODUCTOS_SUCURSAL', fila: { id: ps.id, estado: 'ACTIVO', _origen: 'MANUAL', _motivo: 'Ajuste ' + r.numero } });
        });
        await Datos.guardarVarios(asignar.concat(r.regs));
        App.aviso('Ajuste ' + r.numero + ' guardado', 'ok');
        await App.refrescarContexto();
        return true;
      } catch (e) {
        console.error(e);
        return mensaje(m, e.message || String(e));
      }
    }
  }

  async function verAjuste(x, motivos) {
    const c = await Catalogo.cargar();
    const det = await Datos.listar('AJUSTES_DETALLE', d => mismo(d.ajuste_id, x.id));
    const suc = await Datos.obtener('SUCURSALES', x.sucursal_id) || {};
    const nomUsu = await nombresUsuarios();
    const valor = det.reduce((s, d) => s + n0(d.diferencia) * n0(d.costo_unitario), 0);
    const conteo = x.tipo === 'CONTEO';
    const psV = new Map((await Datos.listar('PRODUCTOS_SUCURSAL', y => mismo(y.sucursal_id, x.sucursal_id))).map(y => [String(y.producto_id), y]));   // Fase 12.5.17: en docenas + piezas
    const html = (anulado(x) ? '<div class="msg msg-error"><b>Anulado</b> el ' + fechaCorta(x.anulado_en) + ' por ' + esc(nomUsu(x.anulado_por)) + ': ' + esc(x.motivo_anulacion) + '</div>' : '') +
      '<div class="tarjeta" style="margin-bottom:14px"><div class="dato"><span>Número</span><b class="mono">' + esc(x.numero) + '</b></div>' +
      '<div class="dato"><span>Fecha</span><b>' + esc(U.fechaCorta(x.fecha)) + '</b></div><div class="dato"><span>Sucursal</span><b>' + esc(suc.nombre || '') + '</b></div>' +
      '<div class="dato"><span>Tipo</span><b>' + (conteo ? 'Conteo físico' : 'Por cantidad (+/−)') + '</b></div>' +
      '<div class="dato"><span>Motivo</span><b>' + esc(motivos.get(String(x.motivo)) || x.motivo) + '</b></div>' +
      (x.observacion ? '<div class="dato"><span>Observación</span><b>' + esc(x.observacion) + '</b></div>' : '') +
      '<div class="dato"><span>Registró</span><b>' + esc(nomUsu(x.creado_por)) + '</b></div>' +
      '<div class="dato"><span>Valor</span><b class="' + (valor < 0 ? 'txt-rojo' : '') + '">' + bs(red(valor, 2)) + '</b></div></div>' +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Producto</th><th class="num">Sistema</th>' + (conteo ? '<th class="num">Contado</th>' : '') +
      '<th class="num">Diferencia</th><th class="num">Valor</th></tr></thead><tbody>' +
      det.map(d => {
        const p = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        const dif = n0(d.diferencia), cz = v => Catalogo.textoPiezas(v, psV.get(String(d.producto_id)), p) || fmt(v);
        return '<tr><td><b>' + esc(p.nombre) + '</b><span class="sub">' + esc(p.codigo) + (d.observacion ? ' · ' + esc(d.observacion) : '') + '</span></td>' +
          '<td class="num">' + cz(d.stock_sistema) + '</td>' + (conteo ? '<td class="num">' + cz(d.cantidad_contada) + '</td>' : '') +
          '<td class="num"><b class="' + (dif > 0 ? 'txt-verde' : dif < 0 ? 'txt-rojo' : '') + '">' + (dif > 0 ? '+' : '') + cz(dif) + '</b></td>' +
          '<td class="num">' + (dif && n0(d.costo_unitario) ? bs(red(dif * n0(d.costo_unitario), 2)) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    const botones = [];
    if (!anulado(x)) botones.push({ t: 'Anular ajuste', clase: 'btn-peligro', accion: async () => {
      const motivo = await pedirMotivo('Anular ajuste ' + x.numero, 'El stock vuelve a como estaba antes de este ajuste. No se borra nada.');
      if (!motivo) return false;
      await Datos.guardarVarios([{ tabla: 'AJUSTES', fila: { id: x.id, estado: 'ANULADO', motivo_anulacion: motivo, anulado_por: Sesion.actual.usuario_id, anulado_en: U.ahoraISO() } }]
        .concat(await movimientosAnulacion(x.id, motivo)));
      App.aviso('Ajuste ' + x.numero + ' anulado', 'ok');
      await App.refrescarContexto();
    } });
    botones.push({ t: 'Cerrar', clase: 'btn-principal' });
    modalAncho({ titulo: 'Ajuste ' + x.numero, html: html, botones: botones });
  }

  async function exportarAjustes(vista, det, motivos, nomSuc, nomUsu) {
    if (!vista.length) { App.aviso('No hay ajustes para exportar.', 'info'); return; }
    const c = await Catalogo.cargar();
    const porAjuste = new Map(vista.map(x => [String(x.id), x]));
    const filas = det.filter(d => porAjuste.has(String(d.ajuste_id))).map(d => {
      const x = porAjuste.get(String(d.ajuste_id));
      const p = c.porId.get(String(d.producto_id)) || {};
      return [txt(x.numero), fechaCorta(x.fecha), nomSuc(x.sucursal_id), x.tipo === 'CONTEO' ? 'Conteo' : 'Cantidad', motivos.get(String(x.motivo)) || x.motivo,
        txt(p.codigo), txt(p.nombre), n0(d.stock_sistema), d.cantidad_contada === '' ? '' : n0(d.cantidad_contada), n0(d.diferencia), n0(d.costo_unitario) || '',
        red(n0(d.diferencia) * n0(d.costo_unitario), 2), nomUsu(x.creado_por), anulado(x) ? 'ANULADO' : 'VIGENTE'];
    });
    Excel.descargar('Ajustes_' + hoy() + '.xlsx', [{
      nombre: 'Ajustes', titulo: 'Ajustes de inventario', subtitulo: fechaCorta(hoy()) + ' · ' + vista.length + ' ajuste(s) · una fila por producto',
      columnas: [{ t: 'Número', w: 22 }, { t: 'Fecha', w: 11 }, { t: 'Sucursal', w: 16 }, { t: 'Tipo', w: 9 }, { t: 'Motivo', w: 16 }, { t: 'Código', w: 12 }, { t: 'Producto', w: 36 },
        { t: 'Stock sistema', w: 11, tipo: 'num' }, { t: 'Contado', w: 10, tipo: 'num' }, { t: 'Diferencia', w: 10, tipo: 'num' }, { t: 'Costo c/u', w: 11, tipo: 'bs' },
        { t: 'Valor', w: 12, tipo: 'bs' }, { t: 'Usuario', w: 18 }, { t: 'Estado', w: 10 }],
      filas: filas
    }]);
  }


  // ============================================================
  //  COMPROBANTES DE PAGO (imagen en Drive: APP-WEB › IMAGENES › PAGOS › ALMACEN)
  // ============================================================
  const CARPETA_PAGOS = 'IMAGENES/PAGOS/ALMACEN';
  const nombreSeguro = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9-]+/g, '');
  /** proveedor + fecha del pago + código de la compra → "DistribuidoraAndina_2026-11-29_CMP-RICH02-D02-000001" */
  const nombreComprobante = (prov, fecha, compra) => [nombreSeguro(prov ? prov.razon_social : 'SinProveedor') || 'Proveedor', fecha, compra.numero].join('_');

  /** Achica la foto (máx. 1280 px, JPG 72 %): un comprobante queda en unos 80–200 KB y sube rápido. */
  async function imagenJpg(archivo) {
    if (!/^image\//.test(archivo.type)) throw new Error('Elija una imagen (JPG o PNG).');
    const url = URL.createObjectURL(archivo);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la imagen.')); i.src = url; });
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.72));
      return await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => mal(new Error('No se pudo leer la imagen.')); r.readAsDataURL(blob); });
    } finally { URL.revokeObjectURL(url); }
  }
  /** Sube la imagen a Drive (necesita internet). Devuelve la ruta guardada. */
  async function subirComprobante(archivo, nombre) {
    const datos = await imagenJpg(archivo);
    let r;
    try {
      r = await Api.llamar('subirArchivo', { carpeta: CARPETA_PAGOS, nombre: nombre, tipo: 'image/jpeg', datos: datos }, Sesion.actual.token, { segundos: 120 });
    } catch (e) {
      if (e.codigo === 'ACCION') throw new Error('El servidor todavía no acepta comprobantes: actualice Api.gs (2.9) y haga una nueva versión de la implementación.');
      throw e;
    }
    await Sesion.local.guardarDelServidor({ ARCHIVOS: [r.archivo] }, false);
    return r.ruta;
  }
  /**
   * Sube la imagen sin bloquear la pantalla: muestra un aviso pequeño abajo ("Subiendo imagen…")
   * y al terminar guarda la ruta en los pagos. Si falla, se puede subir después con el botón "Subir".
   */
  function subirEnSegundoPlano(archivo, nombre, pagoIds, alTerminar) {
    if (!navigator.onLine || !Sesion.actual.token) {
      App.aviso('Sin internet: el pago quedó guardado SIN imagen. Súbala después con el botón "Subir" en Cuentas por pagar → Pagos registrados.', 'info', 9);
      return;
    }
    const caja = document.createElement('div');
    caja.className = 'subida-fondo';
    caja.innerHTML = '<span class="subida-giro"></span><span><b>Subiendo imagen del comprobante…</b><small>Puede seguir trabajando. No cierre la app.</small></span>';
    document.body.appendChild(caja);
    (async () => {
      try {
        const ruta = await subirComprobante(archivo, nombre);
        await Datos.guardarVarios(pagoIds.map(id => ({ tabla: 'PAGOS_PROVEEDORES', fila: { id: id, comprobante_url: ruta } })));
        caja.classList.add('ok');
        caja.innerHTML = '<span>✔</span><span><b>Comprobante guardado</b><small>' + esc(ruta.split('/').pop()) + '</small></span>';
        setTimeout(() => caja.remove(), 3500);
        if (alTerminar) alTerminar(); else if (['cuentas-pagar', 'compras'].indexOf(App.actual()) >= 0) App.refrescarContexto();
      } catch (e) {
        caja.remove();
        App.aviso('No se pudo subir la imagen (' + (e.message || e) + '). El pago sí quedó guardado: suba la imagen con el botón "Subir" en Cuentas por pagar → Pagos registrados.', 'error', 10);
      }
    })();
  }
  async function urlArchivo(ruta) {
    const a = await Datos.obtener('ARCHIVOS', ruta);
    return a && a.archivo_id ? { img: 'https://lh3.googleusercontent.com/d/' + a.archivo_id, drive: 'https://drive.google.com/file/d/' + a.archivo_id + '/view' } : null;
  }
  function botonComprobante(p) {
    if (p.comprobante_url) return '<button type="button" class="btn btn-chico btn-borde" data-comp-ver="' + esc(p.id) + '">' + icoX('ojo') + 'Ver pago</button>';
    return anulado(p) ? '<span class="suave">—</span>' : '<button type="button" class="btn btn-chico btn-borde" data-comp-subir="' + esc(p.id) + '">' + ico('upload') + 'Subir</button>';
  }
  /** Maneja los botones "Ver pago" / "Subir". Devuelve true si atendió el clic. */
  async function accionComprobante(ev, pagos, prov, alSubir) {
    const ver = ev.target.closest('[data-comp-ver]'), sub = ev.target.closest('[data-comp-subir]');
    if (!ver && !sub) return false;
    ev.stopPropagation();
    const p = pagos.find(x => mismo(x.id, (ver || sub).dataset.compVer || (ver || sub).dataset.compSubir));
    if (!p) return true;
    if (ver) {
      const u = await urlArchivo(p.comprobante_url);
      App.modal({ titulo: 'Comprobante · ' + p.numero, html: u ? '<div class="comp-grande"><img src="' + esc(u.img) + '" alt="Comprobante del pago" onerror="this.replaceWith(document.createTextNode(\'No se pudo cargar la imagen.\'))"></div>' +
        '<p class="nota" style="margin-top:10px">' + esc(p.comprobante_url) + ' · <a href="' + esc(u.drive) + '" target="_blank" rel="noopener">Abrir en Drive</a></p>'
        : '<p>La imagen todavía no llegó a este equipo. Sincronice e intente de nuevo.</p>' });
      return true;
    }
    if (!navigator.onLine || !Sesion.actual.token) { App.aviso('Necesita internet para subir la imagen.', 'error'); return true; }
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = async () => {
      const archivo = input.files && input.files[0];
      if (!archivo) return;
      const compra = await Datos.obtener('COMPRAS', p.compra_id) || { numero: p.numero };
      const pr = prov || (p.proveedor_id ? await Datos.obtener('PROVEEDORES', p.proveedor_id) : null);
      subirEnSegundoPlano(archivo, nombreComprobante(pr, String(p.fecha).slice(0, 10), compra), [p.id], alSubir);
    };
    input.click();
    return true;
  }

  // ============================================================
  //  Etiqueta "Revisar precios" en Productos de la sucursal y en Buscar producto y stock
  //  (se agrega sobre lo que dibuja fase5-productos.js, sin cambiar ese archivo)
  // ============================================================
  let porRevisar = null;   // Set de "sucursal|producto"
  window.addEventListener('datos-actualizados', () => { porRevisar = null; });
  window.addEventListener('pendientes-cambiaron', () => { porRevisar = null; });
  async function marcasRevisar() {
    if (!porRevisar) porRevisar = new Set((await Datos.listar('PRODUCTOS_SUCURSAL', x => x.revisar_precios === 'SI' && x.estado !== 'INACTIVO'))
      .map(x => x.sucursal_id + '|' + x.producto_id + '|' + x.id));
    return porRevisar;
  }
  const ETQ_REVISAR = '<span class="etiqueta revisar" title="El precio de adquisición cambió con una compra">Revisar precios</span>';
  let decorando = false, otraVez = false;
  let filtroRevisar = false;   // Productos de la sucursal: mostrar solo "Precios por revisar"
  /** Sucursal que se ve en "Productos de la sucursal" (selector de la pantalla o la sucursal activa). */
  async function sucursalVistaPS() {
    const s = $('#psSuc');
    if (s && s.value) return s.value;
    const e = $('#psEmp');
    if (e && e.value) {
      const x = (await Datos.listar('SUCURSALES', y => mismo(y.empresa_id, e.value) && activo(y))).sort(ordenSuc)[0];
      if (x) return x.id;
    }
    return App.contexto.sucursal ? App.contexto.sucursal.id : '';
  }
  async function decorarRevisar() {
    if (!Sesion.actual) return;
    if (decorando) { otraVez = true; return; }
    const pantalla = App.actual();
    if (pantalla !== 'productos-sucursal') filtroRevisar = false;
    if (pantalla !== 'productos-sucursal' && pantalla !== 'buscar') return;
    decorando = true;
    try {
      const marcas = Array.from(await marcasRevisar());
      if (pantalla === 'productos-sucursal') {
        const lista2 = $('#psLista');
        if (!lista2) return;
        const raiz = lista2.parentElement;
        const sucId = String(await sucursalVistaPS());
        const deSuc = marcas.filter(k => k.split('|')[0] === sucId);
        const psIds = new Set(deSuc.map(k => k.split('|')[2]));
        // Tarjeta-filtro "Precios por revisar"
        const tiles = $('.tiles', raiz);
        if (tiles && !$('[data-f6-revisar]', tiles)) {
          if (filtroRevisar) $$('.tile.elegida', tiles).forEach(t => t.classList.remove('elegida'));
          tiles.insertAdjacentHTML('beforeend', '<button type="button" class="tarjeta tile tile-revisar' + (filtroRevisar ? ' elegida' : '') + '" data-f6-revisar="1">' +
            '<span>Precios por revisar</span><b class="cifra' + (deSuc.length ? ' amarilla' : '') + '">' + deSuc.length + '</b></button>');
        }
        if (filtroRevisar) {
          if (!$('.f6-filtro-revisar', lista2)) await pintarRevisar(lista2, sucId, deSuc);
          return;
        }
        $$('tr[data-acc="editar"]', lista2).forEach(tr => {
          if (!psIds.has(tr.dataset.id) || $('.etiqueta.revisar', tr)) return;
          const b = $('td:nth-child(2) b', tr);
          if (b) b.insertAdjacentHTML('afterend', ' ' + ETQ_REVISAR);
        });
      } else {
        const suc = App.contexto.sucursal;
        if (!suc || !marcas.length) return;
        const prods = new Set(marcas.filter(k => k.split('|')[0] === String(suc.id)).map(k => k.split('|')[1]));
        $$('.prod-tarjeta[data-id]').forEach(t => {
          if (!prods.has(t.dataset.id) || $('.etiqueta.revisar', t)) return;
          const b = $('.prod-info b', t);
          if (b) b.insertAdjacentHTML('beforeend', ' ' + ETQ_REVISAR);
        });
      }
    } finally {
      decorando = false;
      if (otraVez) { otraVez = false; setTimeout(decorarRevisar, 30); }
    }
  }
  document.addEventListener('click', async ev => {
    if (App.actual() !== 'productos-sucursal') return;
    const b = ev.target.closest('[data-f6-revisar]');
    if (b) {
      ev.stopPropagation();
      if (b.dataset.f6Revisar === 'abrir') {
        const cambios = await cambiosPendientes([await sucursalVistaPS()]);
        if (!cambios.length) { App.aviso('No hay precios por revisar.', 'info'); return; }
        return revisarPrecios(cambios, { titulo: 'Precios por revisar (' + cambios.length + ')' });
      }
      filtroRevisar = b.dataset.f6Revisar === '0' ? false : !filtroRevisar;
      if (filtroRevisar) {
        // Se dibuja al momento una lista corta solo con esos productos (sin volver a cargar la pantalla)
        const tile = $('[data-f6-revisar="1"]');
        if (tile) { $$('.tile.elegida', tile.parentElement).forEach(t => t.classList.remove('elegida')); tile.classList.add('elegida'); }
        const lista2 = $('#psLista');
        if (lista2) {
          const sucId = String(await sucursalVistaPS());
          await pintarRevisar(lista2, sucId, Array.from(await marcasRevisar()).filter(k => k.split('|')[0] === sucId));
        }
        return;
      }
      return App.refrescarContexto();
    }
    if (ev.target.closest('[data-vista]')) filtroRevisar = false;   // otra tarjeta de la pantalla
  }, true);
  document.addEventListener('change', ev => { if (ev.target && ['psVista', 'psSuc', 'psEmp'].indexOf(ev.target.id) >= 0) filtroRevisar = false; }, true);
  document.addEventListener('input', ev => { if (ev.target && ev.target.id === 'psBuscar') filtroRevisar = false; }, true);

  /** Lista de "Precios por revisar" dentro de Productos de la sucursal (las filas abren el producto como siempre). */
  async function pintarRevisar(lista2, sucId, claves) {
    const c = await Catalogo.cargar();
    const ids = new Set(claves.map(k => k.split('|')[2]));
    const filas = (await Datos.listar('PRODUCTOS_SUCURSAL', x => ids.has(String(x.id))))
      .map(ps => ({ ps: ps, p: c.porId.get(String(ps.producto_id)) })).filter(x => x.p).sort((a, b) => porNombre(a.p, b.p));
    const stock = await Catalogo.stocks(sucId);
    const costos = Catalogo.veCostos();
    const precio = v => n0(v) > 0 ? bs(v) : '<span class="suave">—</span>';
    lista2.innerHTML = '<div class="msg msg-aviso f6-filtro-revisar"><b>Precios por revisar: ' + filas.length + ' producto(s).</b> ' +
      'El precio de adquisición cambió con una compra. ' + (editaPrecios() && filas.length ? '<button type="button" class="btn btn-chico btn-azul" data-f6-revisar="abrir">Actualizar precios</button> ' : '') +
      '<button type="button" class="btn btn-chico btn-borde" data-f6-revisar="0">Ver todos los productos</button></div>' +
      (!filas.length ? vacio('check', 'No hay productos con precios por revisar en esta sucursal. ✔') :
        '<div class="tabla-env f6-tabla-revisar"><table class="tabla"><thead><tr><th></th><th>Producto</th><th class="num">Stock</th>' +
        (costos ? '<th class="num">P. adquisición</th>' : '') + '<th class="num">P. unidad</th><th class="num">P. mayor</th><th class="num">P. caja</th><th></th></tr></thead><tbody>' +
        filas.map(x => '<tr class="clic" data-acc="editar" data-id="' + esc(x.ps.id) + '"><td style="width:52px">' + miniatura(x.p) + '</td>' +
          '<td><b>' + esc(x.p.nombre) + '</b> ' + ETQ_REVISAR + '<span class="sub">' + esc(x.p.codigo) + '</span>' + Catalogo.ubicHtml(x.ps.ubicacion) + '</td>' +
          '<td class="num"><b>' + fmt(stock.get(String(x.p.id)) || 0) + '</b><span class="sub">' + esc(textoUnid(x.p)) + '</span></td>' +
          (costos ? '<td class="num">' + (n0(x.ps.costo_promedio) ? bs(red(n0(x.ps.costo_promedio), 2)) : '—') + '</td>' : '') +
          '<td class="num">' + precio(x.ps.precio_unidad) + '</td><td class="num">' + precio(x.ps.precio_mayor) + '</td><td class="num">' + precio(x.ps.precio_caja) + '</td>' +
          '<td class="acc"><button class="btn btn-chico btn-borde" data-acc="editar" data-id="' + esc(x.ps.id) + '">Editar</button></td></tr>').join('') +
        '</tbody></table></div>');
  }
  let esperaDecorar = null;
  new MutationObserver(() => { clearTimeout(esperaDecorar); esperaDecorar = setTimeout(decorarRevisar, 80); })
    .observe(document.documentElement, { childList: true, subtree: true });

  // ============================================================
  //  "Ajustar stock" y "Registrar compra" dentro de Productos de la sucursal → Editar
  //  (fase5-productos.js avisa con el evento 'ferreteria:form-ps' al abrir el formulario)
  // ============================================================
  window.addEventListener('ferreteria:form-ps', ev => {
    const d = ev.detail || {};
    if ([AG, ADM, ALM].indexOf(rol()) < 0 || !d.modal || !d.producto || !d.sucursal) return;
    if (d.producto.estado === 'INACTIVO') return;
    if (d.ps && d.ps.revisar_precios === 'SI') {
      const av = document.createElement('div');
      av.className = 'msg msg-aviso';
      av.innerHTML = '<b>Precios por revisar:</b> el precio de adquisición cambió con una compra. ' + (editaPrecios()
        ? '<button type="button" class="btn btn-chico btn-azul" data-f6="precios" style="margin-left:6px">Revisar precios</button>' : 'Un administrador debe revisar los precios de venta.');
      const cuerpo = $('.cuerpo', d.modal);
      if (cuerpo) cuerpo.insertBefore(av, cuerpo.firstChild);
      av.addEventListener('click', async e => {
        if (!e.target.closest('[data-f6="precios"]')) return;
        const cambios = (await cambiosPendientes([d.sucursal.id])).filter(x => mismo(x.ps.id, d.ps.id));
        d.modal.remove();
        if (cambios.length) revisarPrecios(cambios, { titulo: 'Revisar precios · ' + d.producto.codigo });
      });
    }
    const caja = $('.ps-stock', d.modal);
    if (!caja) return;
    const div = document.createElement('div');
    div.className = 'ps-botones';
    div.innerHTML = '<button type="button" class="btn btn-chico btn-azul" data-f6="ajuste">' + ico('sliders') + 'Ajustar stock</button>' +
      '<button type="button" class="btn btn-chico btn-borde" data-f6="compra">' + ico('download') + 'Compra</button>';
    caja.appendChild(div);
    div.addEventListener('click', async e => {
      const b = e.target.closest('[data-f6]');
      if (!b) return;
      if (App.modalCambiado && App.modalCambiado(d.modal) && !(await App.confirmar('Hay cambios sin guardar',
        'Cambió datos de este producto y todavía no pulsó Guardar. Si continúa, esos cambios se pierden.', 'Continuar', 'btn-peligro'))) return;
      d.modal.remove();
      if (b.dataset.f6 === 'ajuste') formAjuste({ sucursalId: d.sucursal.id, tipo: 'CONTEO', productos: [d.producto], fija: true });
      else formCompra({ sucursalId: d.sucursal.id, productos: [d.producto] });
    });
  });

  // ============================================================
  //  Tecla ESCAPE: cierra la ventana de arriba como si pulsara Cancelar / Cerrar
  //  (así se respetan las preguntas como "¿Salir sin guardar?").
  //  Si el cursor está en un buscador con texto, el primer Escape solo borra la búsqueda.
  // ============================================================
  const RX_CANCELAR = /^(cancelar|cerrar|salir|ahora no|no actualizar)/i;
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || ev.defaultPrevented || ev.repeat) return;
    if (document.querySelector('.escaner, .cargando')) return;   // la cámara y "cargando" tienen su propio manejo
    const fondos = $$('.modal-fondo');
    const f = fondos[fondos.length - 1];
    if (!f) return;
    const botones = $$('footer .btn', f).filter(b => !b.disabled);
    const cancelar = botones.find(b => RX_CANCELAR.test(txt(b.textContent))) || $('[data-cerrar]', f) || (botones.length === 1 ? botones[0] : null);
    if (!cancelar) return;
    ev.preventDefault();
    cancelar.click();
  });

  window.F6 = {
    alcance: alcance, calcularCompra: calcularCompra, registrosCompra: registrosCompra, registrosAjuste: registrosAjuste,
    METODOS: METODOS, NOMBRE_METODO: NOMBRE_METODO, explicarTransporte: explicarTransporte, cambiosPorCompra: cambiosPorCompra,
    revisarPrecios: revisarPrecios, cambiosPendientes: cambiosPendientes, editaPrecios: editaPrecios,
    proveedoresDe: proveedoresDe, formProveedor: formProveedor, formCompra: formCompra, formAjuste: formAjuste,
    util: { txt: txt, num: num, n0: n0, red: red, fmt: fmt, norm: norm, mismo: mismo, activo: activo, hoy: hoy, fechaISO: fechaISO, sumarDias: sumarDias,
      fechaCorta: fechaCorta, campo: campo, campoNum: campoNum, campoLista: campoLista, lista: lista, mensaje: mensaje, modalAncho: modalAncho,
      contenedor: contenedor, vacio: vacio, leerNumero: leerNumero, icoX: icoX, volumenCaja: volumenCaja, opcionesPres: opcionesPres }
  };
})();
