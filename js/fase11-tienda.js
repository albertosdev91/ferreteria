/**
 * ============================================================
 *  FASE 11.1 — TIENDA VIRTUAL: ENVIAR PRODUCTOS A LA HOJA DE LA TIENDA
 * ============================================================
 *  Va al FINAL de index.html (después de js/fase122-documentos.js). Trae sus propios estilos.
 *  Necesita Fase11.gs en el servidor (acción "tienda").
 *
 *  Botón "Tienda virtual" en Catálogo general y en Productos de la sucursal:
 *   - ADMIN_GENERAL: siempre. ADMINISTRADOR: solo si el AG le dio el permiso (uno por empresa).
 *   - Pestaña "Enviar": elegir la empresa y la sucursal de los precios, buscar y agregar productos (o escanear).
 *     Cada producto llega con SUS precios (unidad / mayor + desde / caja): de la sucursal elegida; si ahí no está,
 *     de la central o de otra sucursal de esa empresa (11.1.1). En cada producto, "Precios de:" deja elegir otra
 *     sucursal (o lo que tiene hoy en la tienda). Los precios se editan y el stock se escribe a mano. Nada cambia el sistema.
 *   - Pestaña "En la tienda": lo que ya está en la hoja, con Ocultar / Mostrar y "Editar y reenviar".
 *  ADMIN_GENERAL: botón "Permisos tienda" (un Administrador por empresa) y enlace "Abrir la hoja".
 *  Todo necesita internet.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.Catalogo || !window.F6 || !F6.util) { console.warn('fase11-tienda.js necesita fase5-productos.js y fase6 antes.'); return; }

  const VERSION = '11.1.1';
  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM;
  const X = F6.util;
  const txt = X.txt, n0 = X.n0, red = X.red, fmt = X.fmt, mismo = X.mismo, activo = X.activo, lista = X.lista;
  const esc = U.esc, bs = v => U.bs(v), ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && String(Sesion.actual.usuario_id);
  const esAG = () => rol() === AG;
  const sinRed = () => !navigator.onLine;
  const leerLS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const ponerLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  const llamar = (datos, seg) => Api.llamar('tienda', datos, Sesion.actual.token, { segundos: seg || 90 });
  const PANTALLAS = ['catalogo', 'productos-sucursal'];
  const LOTE = 100;
  const CAMPOS = ['precio_unidad', 'precio_mayor', 'cantidad_min_mayor', 'precio_caja', 'stock'];

  async function errorApi(e) {
    if (e && e.codigo === 'SESION_INVALIDA') { try { await Sesion.marcarSesionVencida(); window.dispatchEvent(new CustomEvent('sync-estado')); } catch (x) { /* nada */ } }
    if (e && (e.codigo === 'ACCION' || /desconocid/i.test(e.message || ''))) return 'El servidor todavía no tiene la Fase 11.1: pegue Fase11.gs, agregue las 2 líneas en Api.gs y haga una nueva versión.';
    return (e && e.message) || String(e);
  }
  /** '' o número ≥ 0 (acepta coma). null = inválido. */
  function leerNum(v) {
    v = String(v == null ? '' : v).trim();
    if (v === '') return '';
    const n = Number(v.replace(',', '.'));
    return isFinite(n) && n >= 0 ? red(n, 3) : null;
  }
  const vNum = v => v === '' || v == null ? '' : String(v).replace('.', ',');

  // ---------- Estilos ----------
  (function estilos() {
    if (document.getElementById('f11-css')) return;
    const s = document.createElement('style');
    s.id = 'f11-css';
    s.textContent =
      '.f11-cab{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end;margin:0 0 10px}.f11-cab .campo{margin:0;min-width:220px}' +
      '.f11-tabs{display:flex;gap:6px;margin:4px 0 12px;border-bottom:1px solid var(--borde,#e3e5ec)}' +
      '.f11-tabs button{border:0;background:none;padding:8px 12px;font:inherit;font-weight:600;color:var(--suave,#6b708a);border-bottom:3px solid transparent;cursor:pointer}' +
      '.f11-tabs button.activa{color:var(--texto,#1f2a44);border-bottom-color:#fe9f31}' +
      '.f11-res{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;margin:6px 0 10px}' +
      '.f11-res button{display:flex;gap:8px;align-items:flex-start;text-align:left;padding:8px;border-radius:10px;border:1px solid var(--borde,#e3e5ec);background:var(--tarjeta,#fff);cursor:pointer;font:inherit}' +
      '.f11-res button:hover{border-color:#fe9f31}.f11-res button.ya{opacity:.55}.f11-res .mini{flex:0 0 44px;width:44px;height:44px}' +
      '.f11-res b{display:block;line-height:1.25}.f11-res small{display:block;color:var(--suave,#6b708a)}' +
      '.f11-tabla{width:100%;border-collapse:collapse;font-size:13px}.f11-tabla th{text-align:left;font-size:12px;color:var(--suave,#6b708a);padding:6px 4px;border-bottom:1px solid var(--borde,#e3e5ec);white-space:nowrap}' +
      '.f11-tabla td{padding:6px 4px;border-bottom:1px solid var(--borde,#eef0f5);vertical-align:middle}.f11-tabla td.n input{width:88px;text-align:right}' +
      '.f11-tabla .mini{flex:0 0 38px;width:38px;height:38px}.f11-prod{display:flex;gap:8px;align-items:center;min-width:200px}.f11-prod small{display:block;color:var(--suave,#6b708a)}' +
      '.f11-tabla input.f11-ed{background:#fff8e6;border-color:#f3c46b}.f11-tabla input.f11-mal{background:#fdeaea;border-color:#e57b7b}' +
      '.f11-chip{display:inline-block;font-size:11px;padding:1px 7px;border-radius:99px;background:#eef0f5;color:#5a5f78;white-space:nowrap}' +
      '.f11-chip.vis{background:#d9f2e3;color:#17663a}.f11-chip.ocu{background:#fdeaea;color:#a12222}.f11-chip.nue{background:#e3ecff;color:#2346a0}' +
      '.f11-pie{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px solid var(--borde,#e3e5ec)}' +
      '.f11-origen{display:flex;gap:6px;align-items:center;margin-top:4px}.f11-origen select{max-width:340px;font-size:12px;padding:2px 4px;height:auto}' +
      '.f11-scroll{overflow-x:auto}.f11-perm .dest-empresa{margin-top:10px}.f11-perm .checks{display:flex;flex-direction:column;gap:4px}';
    document.head.appendChild(s);
  })();

  // ============================================================
  //  PERMISO (ADMINISTRADOR: lo revisa con el servidor cada 10 minutos con internet)
  // ============================================================
  const PERM_CADA = 10 * 60000;
  const clavePerm = () => 'f11_perm_' + yo();
  function puede() {
    if (esAG()) return true;
    if (rol() !== ADM) return false;
    return (leerLS(clavePerm(), {}) || {}).v === 'SI';
  }
  let revisando = false;
  async function revisarPermiso() {
    if (rol() !== ADM || revisando || sinRed() || !Sesion.actual || !Sesion.actual.token) return;
    const g = leerLS(clavePerm(), {}) || {};
    if (g.en && Date.now() - g.en < PERM_CADA) return;
    revisando = true;
    try {
      const r = await llamar({ tipo: 'permiso' }, 60);
      const v = r && r.puede ? 'SI' : 'NO';
      ponerLS(clavePerm(), { v: v, en: Date.now() });
      if (v !== g.v) { $$('[data-f11-btns],[data-f11-abrir],[data-f11-permisos]').forEach(el => el.remove()); programar(); }
    } catch (e) {
      if (e && (e.codigo === 'ACCION' || /desconocid/i.test(e.message || ''))) ponerLS(clavePerm(), { v: 'NO', en: Date.now() });
    } finally { revisando = false; }
  }

  // ============================================================
  //  BOTONES en Catálogo general y Productos de la sucursal
  // ============================================================
  function botones() {
    if (!Sesion.actual || PANTALLAS.indexOf(App.actual()) < 0) return;
    const tit = $('#contenido .titulo');
    if (!tit || $('[data-f11-btns]', tit)) return;
    let html = '';
    if (puede()) html += '<button class="btn btn-azul" data-f11-abrir>' + ico('store') + 'Tienda virtual</button>';
    if (esAG()) html += '<button class="btn btn-borde" data-f11-permisos>' + ico('lock') + 'Permisos tienda</button>';
    const fila = $('.acciones-fila', tit);
    const marca = '<span data-f11-btns hidden></span>';
    if (fila) fila.insertAdjacentHTML('afterbegin', marca + html);
    else tit.insertAdjacentHTML('beforeend', '<div class="acciones-fila" data-f11-btns>' + html + '</div>');
  }
  document.addEventListener('click', ev => {
    if (!ev.target.closest) return;
    if (ev.target.closest('[data-f11-abrir]')) { ev.stopPropagation(); abrir(); }
    else if (ev.target.closest('[data-f11-permisos]')) { ev.stopPropagation(); permisos(); }
  }, true);

  // ============================================================
  //  VENTANA "TIENDA VIRTUAL"
  // ============================================================
  const est = { sucursalId: '', lineas: [], tienda: null, pestana: 'enviar', buscar: '', fEstado: 'TODOS', fBuscar: '' };

  async function traerTienda(forzar) {
    if (!forzar && est.tienda && Date.now() - est.tienda.en < 2 * 60000) return est.tienda.r;
    const r = await llamar({ tipo: 'listar' }, 90);
    est.tienda = { r: r, en: Date.now(), porId: new Map((r.productos || []).map(p => [String(p.id), p])) };
    return r;
  }
  const enTienda = id => est.tienda && est.tienda.porId.get(String(id));

  // ============================================================
  //  PRECIOS DE LAS SUCURSALES (11.1.1)
  //  Del servidor (acción tienda → precios): todas las sucursales que el usuario puede ver, aunque el equipo no las tenga.
  //  Si el servidor todavía no tiene la 11.1.1, se usan los datos del equipo.
  //  porProd: producto_id → [{ s: sucursal, precio_unidad, precio_mayor, cantidad_min_mayor, precio_caja }]
  // ============================================================
  const PRECIOS = ['precio_unidad', 'precio_mayor', 'cantidad_min_mayor', 'precio_caja'];
  const num = v => { const x = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) && x > 0 ? red(x, 3) : 0; };
  let precios = null;      // { en, empresas, sucs, porProd }
  window.addEventListener('datos-actualizados', () => { if (precios && precios.local) precios = null; });

  async function traerPrecios(forzar) {
    if (!forzar && precios && Date.now() - precios.en < 5 * 60000) return precios;
    let empresas, sucs, filas;
    let local = false;
    try {
      const r = await llamar({ tipo: 'precios' }, 120);
      if (!r || !Array.isArray(r.filas)) throw new Error('sin precios');
      empresas = r.empresas || [];
      sucs = r.sucursales || [];
      filas = r.filas.map(f => ({ s: sucs[f[0]], pid: String(f[1]), precio_unidad: f[2], precio_mayor: f[3], cantidad_min_mayor: f[4], precio_caja: f[5] })).filter(x => x.s);
    } catch (e) {
      if (e && e.codigo && e.codigo !== 'ACCION' && !/desconocid/i.test(e.message || '')) throw e;
      local = true;                                   // servidor sin la 11.1.1: datos del equipo
      empresas = (await Datos.listar('EMPRESAS', activo)).filter(x => esAG() || mismo(x.id, Sesion.actual.empresa_id)).map(x => ({ id: String(x.id), nombre: x.nombre }));
      const ids = new Set(empresas.map(x => x.id));
      sucs = (await Datos.listar('SUCURSALES', s => activo(s) && ids.has(String(s.empresa_id)))).map(s => ({ id: String(s.id), empresa_id: String(s.empresa_id), nombre: s.nombre, es_central: s.es_central === 'SI' ? 'SI' : 'NO' }));
      const porId = new Map(sucs.map(s => [s.id, s]));
      filas = (await Datos.listar('PRODUCTOS_SUCURSAL', x => activo(x) && porId.has(String(x.sucursal_id))))
        .map(x => Object.assign({ s: porId.get(String(x.sucursal_id)), pid: String(x.producto_id) }, PRECIOS.reduce((o, c) => { o[c] = num(x[c]); return o; }, {})));
    }
    const nomEmp = new Map(empresas.map(e => [String(e.id), e.nombre]));
    sucs = sucs.map(s => Object.assign({}, s, { empresa: nomEmp.get(String(s.empresa_id)) || '', central: s.es_central === 'SI' }))
      .sort((a, b) => txt(a.empresa).localeCompare(txt(b.empresa), 'es') || (b.central - a.central) || txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const orden = new Map(sucs.map((s, i) => [s.id, i]));
    const porProd = new Map();
    filas.forEach(x => {
      x.s = sucs[orden.get(String(x.s.id))];
      if (!porProd.has(x.pid)) porProd.set(x.pid, []);
      porProd.get(x.pid).push(x);
    });
    porProd.forEach(l => l.sort((a, b) => orden.get(a.s.id) - orden.get(b.s.id)));
    precios = { en: Date.now(), local: local, empresas: empresas, sucs: sucs, porProd: porProd };
    return precios;
  }
  const tienePrecio = x => x && (x.precio_unidad > 0 || x.precio_mayor > 0 || x.precio_caja > 0);
  const opcionesDe = pid => (precios && precios.porProd.get(String(pid))) || [];
  /**
   * ¿De qué sucursal se toman los precios de un producto?
   * 1) la sucursal elegida arriba; 2) la central de esa empresa; 3) otra sucursal de esa empresa; 4) otra empresa (solo AG).
   * Siempre prefiere una con algún precio.
   */
  function elegirOrigen(pid) {
    const ops = opcionesDe(pid);
    const suc = precios.sucs.find(s => s.id === est.sucursalId);
    const emp = suc ? suc.empresa_id : '';
    const pasos = [x => x.s.id === est.sucursalId, x => x.s.empresa_id === emp && x.s.central, x => x.s.empresa_id === emp, () => true];
    for (const paso of pasos) { const x = ops.find(y => paso(y) && tienePrecio(y)); if (x) return x; }
    return ops.find(x => x.s.id === est.sucursalId) || null;
  }
  const nombreSuc = s => (esAG() && precios.empresas.length > 1 ? s.empresa + ' · ' : '') + s.nombre;
  function textoPrecio(x) {
    const p = [];
    if (num(x.precio_unidad) > 0) p.push('Unidad ' + bs(x.precio_unidad));
    if (num(x.precio_mayor) > 0) p.push('Mayor ' + bs(x.precio_mayor) + (num(x.cantidad_min_mayor) > 0 ? ' desde ' + fmt(x.cantidad_min_mayor) : ''));
    if (num(x.precio_caja) > 0) p.push('Caja ' + bs(x.precio_caja));
    return p.join(' · ');
  }
  const resumenPrecio = x => esc(textoPrecio(x));
  function ponerPrecios(l, x) {
    PRECIOS.forEach(c => { l[c] = x && num(x[c]) > 0 ? num(x[c]) : ''; });
    l.ed = {};
  }

  /** Línea nueva: precios de la sucursal (o de otra de la empresa); stock = el que ya tiene en la tienda (si está). */
  async function lineaDe(p, desdeTienda) {
    const t = enTienda(p.id);
    const l = { p: p, ed: {} };
    if (desdeTienda && t) { ponerPrecios(l, t); l.origen = 'TIENDA'; }
    else { const x = elegirOrigen(p.id); ponerPrecios(l, x); l.origen = x ? x.s.id : ''; }
    l.stock = t && t.stock !== '' && t.stock != null ? num(t.stock) || 0 : '';
    return l;
  }

  async function agregar(p, desdeTienda) {
    if (!p || p.estado === 'INACTIVO') return false;
    const ya = est.lineas.find(l => mismo(l.p.id, p.id));
    if (ya) return false;
    est.lineas.push(await lineaDe(p, desdeTienda));
    return true;
  }

  async function abrir() {
    if (!puede()) return App.aviso('No tiene permiso para la tienda virtual. Pídalo al Administrador general.', 'info', 6);
    if (sinRed()) return App.aviso('La tienda virtual necesita internet.', 'error');
    App.cargando('Revisando la hoja de la tienda y los precios…');
    try { await Promise.all([traerTienda(true), traerPrecios()]); }
    catch (e) { App.cargando(null); return App.aviso(await errorApi(e), 'error', 9); }
    App.cargando(null);
    const sucs = precios.sucs;
    if (!sucs.length) return App.aviso('No hay sucursales activas para tomar los precios.', 'error');
    if (!sucs.some(s => s.id === est.sucursalId)) {
      const act = App.contexto && App.contexto.sucursal ? String(App.contexto.sucursal.id) : '';
      est.sucursalId = sucs.some(s => s.id === act) ? act : sucs[0].id;
    }
    const empDe = id => { const s = sucs.find(x => x.id === id); return s ? s.empresa_id : ''; };
    est.empresaId = empDe(est.sucursalId);
    // Al cambiar empresa o sucursal: las líneas sin precios escritos a mano toman los de la nueva
    const reelegir = () => est.lineas.forEach(l => {
      if (l.origen === 'TIENDA' || Object.keys(l.ed).length) return;
      const x = elegirOrigen(l.p.id); ponerPrecios(l, x); l.origen = x ? x.s.id : '';
    });
    const c = await Catalogo.cargar();
    const mini = p => '<span class="mini"><img src="' + esc(Catalogo.imagen(p, c)) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + esc(Catalogo.SIN_IMAGEN) + '\'"></span>';
    const marca = p => { const n = c.nombreMarca(p.marca_id); return n ? ' <span class="bp-marca">' + esc(n) + '</span>' : ''; };

    const f = X.modalAncho({ titulo: 'Tienda virtual', html:
      '<p class="nota" style="margin-top:0">Envía productos del <b>catálogo general</b> a la <b>hoja de la tienda</b> (otro documento de Google Sheets). ' +
      'Los precios que edite aquí y el stock que escriba <b>solo van a la tienda</b>: no cambian los precios de la sucursal ni el inventario.</p>' +
      '<div class="f11-cab" id="f11Cab"></div><div class="f11-tabs" id="f11Tabs"></div><div id="f11Cuerpo"></div>',
      botones: [{ t: 'Cerrar', clase: 'btn-borde' }] });
    $('.modal', f).classList.add('extra-ancho');

    const pintarCab = () => {
      const r = est.tienda.r;
      const emps = precios.empresas.filter(e => sucs.some(s => s.empresa_id === e.id));
      $('#f11Cab', f).innerHTML =
        (emps.length > 1 ? '<div class="campo"><label for="f11Emp">Precios de la empresa</label>' + lista('f11Emp', emps.map(e => [e.id, e.nombre]), est.empresaId) + '</div>' : '') +
        '<div class="campo"><label for="f11Suc">Precios de la sucursal</label>' +
        lista('f11Suc', sucs.filter(s => s.empresa_id === est.empresaId).map(s => [s.id, s.nombre + (s.central ? ' (central)' : '')]), est.sucursalId) + '</div>' +
        (precios.local ? '<span class="nota" style="margin:0">Precios tomados de este equipo (el servidor no tiene la 11.1.1).</span>' : '') +
        (r.url ? '<a class="btn btn-borde" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + ico('file') + 'Abrir la hoja de la tienda</a>' : '') +
        (!r.existe ? '<span class="nota" style="margin:0">La hoja de la tienda se crea sola en Drive (APP-WEB/TIENDA) con el primer envío.</span>' : '');
    };
    const pintarTabs = () => {
      const n = (est.tienda.r.productos || []).length;
      $('#f11Tabs', f).innerHTML =
        '<button type="button" data-f11-tab="enviar" class="' + (est.pestana === 'enviar' ? 'activa' : '') + '">Enviar productos' + (est.lineas.length ? ' (' + est.lineas.length + ')' : '') + '</button>' +
        '<button type="button" data-f11-tab="tienda" class="' + (est.pestana === 'tienda' ? 'activa' : '') + '">En la tienda (' + n + ')</button>';
    };

    // ---------- Pestaña ENVIAR ----------
    let res = [];
    const pintarEnviar = () => {
      $('#f11Cuerpo', f).innerHTML =
        '<div class="campo"><label for="f11Bus">Buscar y agregar <small class="suave">(código, código de barras o nombre · marca después de una coma · Enter o lector = agregar)</small></label>' +
        '<input class="entrada" id="f11Bus" autocomplete="off" placeholder="Ej. martillo, stanley" value="' + esc(est.buscar) + '"></div>' +
        '<div id="f11Res"></div><div id="f11Lin"></div>';
      const iB = $('#f11Bus', f);
      if (window.Escaner && Escaner.boton) { try { Escaner.boton(iB, { enter: true, titulo: 'Escanear producto' }); } catch (e) { /* sin cámara */ } }
      pintarLineas();
      if (txt(est.buscar)) buscar();
      setTimeout(() => iB.focus(), 50);
    };
    const tarjeta = p => {
      const ya = est.lineas.some(l => mismo(l.p.id, p.id));
      const t = enTienda(p.id);
      const x = elegirOrigen(p.id);
      return '<button type="button" data-f11-p="' + esc(p.id) + '" class="' + (ya ? 'ya' : '') + '">' + mini(p) +
        '<span style="min-width:0"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span>' + marca(p) + '</small>' +
        '<small>' + (tienePrecio(x) ? resumenPrecio(x) + (x.s.id !== est.sucursalId ? ' <span class="suave">(' + esc(nombreSuc(x.s)) + ')</span>' : '') : '<span class="suave">Sin precio en ' + (esAG() ? 'las empresas' : 'su empresa') + '</span>') + '</small>' +
        (t ? '<small><span class="f11-chip ' + (t.estado === 'OCULTO' ? 'ocu">Oculto' : 'vis">En la tienda') + '</span></small>' : '') +
        '</span><em>' + (ya ? '✓' : '+') + '</em></button>';
    };
    const buscar = async () => {
      const cont = $('#f11Res', f);
      if (!cont) return;
      const q = txt(est.buscar);
      if (!q) { cont.innerHTML = ''; res = []; return; }
      const todos = (await Catalogo.buscar(q)).filter(p => p.estado !== 'INACTIVO');
      res = todos.slice(0, 30);
      cont.innerHTML = res.length ? '<div class="f11-res">' + res.map(tarjeta).join('') + '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:-4px 0 10px">' +
        (todos.length > 1 ? '<button type="button" class="btn btn-borde btn-chico" data-f11-todos>Agregar los ' + Math.min(todos.length, 200) + ' encontrados</button>' : '') +
        (todos.length > res.length ? '<span class="nota" style="margin:0">Se muestran 30 de ' + todos.length + '. Escriba más para filtrar.</span>' : '') + '</div>'
        : '<p class="nota">Ningún producto activo del catálogo coincide.</p>';
      cont._todos = todos;
    };
    const celda = (l, c, i) => {
      const v = l[c];
      return '<td class="n"><input class="entrada chico' + (l.ed[c] ? ' f11-ed' : '') + '" data-f11-i="' + i + '" data-f11-c="' + c + '" inputmode="decimal" value="' + esc(vNum(v)) + '"' +
        (c === 'stock' ? ' placeholder="—"' : '') + '></td>';
    };
    /** "Precios de:" en cada producto: cualquier sucursal donde está asignado (o lo que tiene en la tienda). */
    const selOrigen = (l, i, suc) => {
      const ops = opcionesDe(l.p.id);
      const t = enTienda(l.p.id);
      const o = ops.map(x => [x.s.id, nombreSuc(x.s) + (x.s.central ? ' (central)' : '') + ': ' + (tienePrecio(x) ? textoPrecio(x) : 'sin precio')]);
      if (t) o.unshift(['TIENDA', 'Lo que tiene hoy en la tienda']);
      if (!o.length) return '<small class="f11-chip ocu">No está asignado en ninguna sucursal: escriba los precios</small>';
      const aviso = l.origen && l.origen !== 'TIENDA' && l.origen !== est.sucursalId
        ? '<small class="f11-chip nue">No está en ' + esc(suc ? suc.nombre : 'la sucursal elegida') + ': precios de otra sucursal</small>' : '';
      const opts = (l.origen ? [] : [['', '— elegir —']]).concat(o);
      return '<label class="f11-origen"><small>Precios de:</small> <select class="entrada chico" data-f11-origen="' + i + '">' +
        opts.map(x => '<option value="' + esc(x[0]) + '"' + (x[0] === (l.origen || '') ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>' + aviso +
        (Object.keys(l.ed).length ? '<small class="suave">Con cambios a mano.</small>' : '');
    };
    const pintarLineas = () => {
      const cont = $('#f11Lin', f);
      if (!cont) return;
      pintarTabs();
      if (!est.lineas.length) {
        cont.innerHTML = '<div class="tarjeta vacio">' + ico('store') + '<p>Busque productos y tóquelos para agregarlos.<br>' +
          'También puede ir a <b>En la tienda</b> y usar <b>Editar y reenviar</b>.</p></div>';
        return;
      }
      const suc = sucs.find(s => s.id === est.sucursalId);
      cont.innerHTML = '<div class="f11-scroll"><table class="f11-tabla"><thead><tr><th>Producto</th><th>P. unidad</th><th>P. mayor</th><th>Desde (u)</th>' +
        '<th>P. caja <small>(total)</small></th><th>Stock tienda</th><th></th></tr></thead><tbody>' +
        est.lineas.map((l, i) => {
          const p = l.p, t = enTienda(p.id);
          const upc = n0(p.unidades_por_caja);
          return '<tr><td><div class="f11-prod">' + mini(p) + '<span style="min-width:0"><b>' + esc(p.nombre) + '</b>' +
            '<small><span class="mono">' + esc(p.codigo) + '</span>' + marca(p) + (upc > 1 ? ' · caja de ' + fmt(upc) : '') + '</small>' +
            '<small>' + (t ? '<span class="f11-chip ' + (t.estado === 'OCULTO' ? 'ocu">Oculto (al enviar se muestra)' : 'vis">Ya está: se actualiza') + '</span>' : '<span class="f11-chip nue">Nuevo en la tienda</span>') +
            '</small>' + selOrigen(l, i, suc) + '</span></div></td>' +
            CAMPOS.map(c => celda(l, c, i)).join('') +
            '<td><button type="button" class="btn btn-icono btn-chico" data-f11-quitar="' + i + '" title="Quitar de la lista">✕</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="nota"><b>Precios de:</b> en cada producto elija de qué sucursal (o empresa) se copian los precios; después los puede cambiar. ' +
        'Amarillo = cambiado a mano (no se pierde al elegir otra empresa o sucursal arriba). ' +
        '<b>P. caja</b> es el total de la caja cerrada. <b>Stock tienda</b> vacío = la tienda mostrará "consultar".</p>' +
        '<div class="f11-pie"><button type="button" class="btn btn-borde" data-f11-vaciar>Vaciar la lista</button>' +
        '<button type="button" class="btn btn-principal" data-f11-enviar>' + ico('store') + 'Enviar ' + est.lineas.length + ' producto(s) a la tienda</button></div>';
    };

    // ---------- Pestaña EN LA TIENDA ----------
    const pintarTienda = () => {
      const r = est.tienda.r;
      const prods = r.productos || [];
      const porId = new Map(c.productos.map(p => [String(p.id), p]));
      const q = txt(est.fBuscar).toLowerCase();
      const vista = prods.filter(t => (est.fEstado === 'TODOS' || t.estado === est.fEstado) &&
        (!q || (t.nombre + ' ' + t.codigo).toLowerCase().indexOf(q) >= 0))
        .sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
      const nVis = prods.filter(t => t.estado !== 'OCULTO').length;
      $('#f11Cuerpo', f).innerHTML =
        '<div class="filtros" style="margin-bottom:8px"><div class="campo"><label for="f11tBus">Buscar en la tienda</label><input class="entrada" id="f11tBus" autocomplete="off" value="' + esc(est.fBuscar) + '"></div>' +
        '<div class="campo corto"><label for="f11tEst">Mostrar</label>' + lista('f11tEst', [['TODOS', 'Todos (' + prods.length + ')'], ['VISIBLE', 'Visibles (' + nVis + ')'], ['OCULTO', 'Ocultos (' + (prods.length - nVis) + ')']], est.fEstado) + '</div>' +
        '<button type="button" class="btn btn-borde" data-f11-recargar style="align-self:flex-end">Actualizar</button></div>' +
        (!prods.length ? '<div class="tarjeta vacio">' + ico('store') + '<p>Todavía no hay productos en la tienda.</p></div>' :
          !vista.length ? '<p class="nota">Ningún producto coincide.</p>' :
          '<div class="f11-scroll"><table class="f11-tabla"><thead><tr><th>Producto</th><th>P. unidad</th><th>P. mayor</th><th>P. caja</th><th>Stock</th><th>Estado</th><th></th></tr></thead><tbody>' +
          vista.slice(0, 300).map(t => {
            const p = porId.get(String(t.id));
            const may = n0(t.precio_mayor) > 0 ? bs(t.precio_mayor) + (n0(t.cantidad_min_mayor) > 0 ? '<small class="suave"> desde ' + fmt(t.cantidad_min_mayor) + '</small>' : '') : '—';
            return '<tr><td><div class="f11-prod">' + (p ? mini(p) : '') + '<span><b>' + esc(t.nombre) + '</b><small class="mono">' + esc(t.codigo) + '</small>' +
              (t.actualizado_en ? '<small>Enviado: ' + esc(U.fechaCorta(t.actualizado_en)) + '</small>' : '') + '</span></div></td>' +
              '<td>' + (n0(t.precio_unidad) > 0 ? bs(t.precio_unidad) : '—') + '</td><td>' + may + '</td><td>' + (n0(t.precio_caja) > 0 ? bs(t.precio_caja) : '—') + '</td>' +
              '<td>' + (t.stock === '' || t.stock == null ? '<span class="suave">—</span>' : fmt(t.stock)) + '</td>' +
              '<td><span class="f11-chip ' + (t.estado === 'OCULTO' ? 'ocu">Oculto' : 'vis">Visible') + '</span></td>' +
              '<td style="white-space:nowrap">' + (p ? '<button type="button" class="btn btn-borde btn-chico" data-f11-reenviar="' + esc(t.id) + '">Editar y reenviar</button> ' : '') +
              '<button type="button" class="btn btn-chico ' + (t.estado === 'OCULTO' ? 'btn-azul" data-f11-est="VISIBLE"' : 'btn-borde" data-f11-est="OCULTO"') + ' data-f11-id="' + esc(t.id) + '">' +
              (t.estado === 'OCULTO' ? 'Mostrar' : 'Ocultar') + '</button></td></tr>';
          }).join('') + '</tbody></table></div>' + (vista.length > 300 ? '<p class="nota">Se muestran 300 de ' + vista.length + '. Use el buscador.</p>' : ''));
    };

    const pintar = () => { pintarCab(); pintarTabs(); if (est.pestana === 'tienda') pintarTienda(); else pintarEnviar(); };
    pintar();

    // ---------- Eventos ----------
    let espera = null;
    f.addEventListener('input', ev => {
      const el = ev.target;
      if (el.id === 'f11Bus') { est.buscar = el.value; clearTimeout(espera); espera = setTimeout(buscar, 80); return; }
      if (el.id === 'f11tBus') { est.fBuscar = el.value; clearTimeout(espera); espera = setTimeout(() => { pintarTienda(); const i = $('#f11tBus', f); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 150); return; }
      if (el.dataset && el.dataset.f11C) {
        const l = est.lineas[Number(el.dataset.f11I)];
        if (!l) return;
        const v = leerNum(el.value);
        el.classList.toggle('f11-mal', v === null);
        if (v === null) return;
        l[el.dataset.f11C] = v;
        if (el.dataset.f11C !== 'stock') { l.ed[el.dataset.f11C] = true; el.classList.add('f11-ed'); }
      }
    });
    f.addEventListener('keydown', async ev => {
      if (ev.target.id !== 'f11Bus' || ev.key !== 'Enter') return;
      ev.preventDefault();
      const iB = ev.target;
      const r = await Catalogo.porCodigo(iB.value);
      const p = r && r.producto && r.producto.estado !== 'INACTIVO' ? r.producto : res.length === 1 ? res[0] : null;
      if (!p) return;
      const nuevo = await agregar(p);
      if (!nuevo) App.aviso('«' + p.nombre + '» ya está en la lista.', 'info', 3);
      iB.value = ''; est.buscar = ''; res = [];
      $('#f11Res', f).innerHTML = '';
      pintarLineas();
      iB.focus();
    });
    f.addEventListener('change', async ev => {
      const id = ev.target.id;
      if (id === 'f11Emp' || id === 'f11Suc') {
        if (id === 'f11Emp') {
          est.empresaId = ev.target.value;
          const ss = sucs.filter(s => s.empresa_id === est.empresaId);
          est.sucursalId = (ss.find(s => s.central) || ss[0] || {}).id || '';
          pintarCab();
        } else est.sucursalId = ev.target.value;
        reelegir();
        if (est.pestana === 'enviar') { pintarLineas(); if (txt(est.buscar)) buscar(); }
        return;
      }
      if (ev.target.dataset && ev.target.dataset.f11Origen != null) {
        const l = est.lineas[Number(ev.target.dataset.f11Origen)];
        if (!l) return;
        const v = ev.target.value;
        if (Object.keys(l.ed).length && !(await App.confirmar('Cambiar los precios', 'Los precios que escribió a mano en «' + l.p.nombre + '» se reemplazan por los de la opción elegida.', 'Cambiar', 'btn-principal'))) {
          ev.target.value = l.origen || ''; return;
        }
        if (v === 'TIENDA') ponerPrecios(l, enTienda(l.p.id));
        else ponerPrecios(l, opcionesDe(l.p.id).find(x => x.s.id === v));
        l.origen = v;
        pintarLineas();
        return;
      }
      if (id === 'f11tEst') { est.fEstado = ev.target.value; pintarTienda(); }
    });
    f.addEventListener('click', async ev => {
      const t = ev.target.closest ? ev.target : null;
      if (!t) return;
      const tab = t.closest('[data-f11-tab]');
      if (tab) { est.pestana = tab.dataset.f11Tab; pintar(); return; }
      const bp = t.closest('[data-f11-p]');
      if (bp) {
        const p = c.productos.find(x => mismo(x.id, bp.dataset.f11P));
        if (await agregar(p)) { bp.classList.add('ya'); $('em', bp).textContent = '✓'; pintarLineas(); }
        return;
      }
      if (t.closest('[data-f11-todos]')) {
        const todos = ($('#f11Res', f)._todos || []).slice(0, 200);
        let n = 0;
        for (const p of todos) if (await agregar(p)) n++;
        App.aviso(n ? 'Se agregaron ' + n + ' producto(s)' : 'Ya estaban todos en la lista', n ? 'ok' : 'info', 3);
        buscar(); pintarLineas();
        return;
      }
      const q = t.closest('[data-f11-quitar]');
      if (q) { est.lineas.splice(Number(q.dataset.f11Quitar), 1); pintarLineas(); if (txt(est.buscar)) buscar(); return; }
      if (t.closest('[data-f11-vaciar]')) {
        if (await App.confirmar('Vaciar la lista', 'Se quitan los ' + est.lineas.length + ' productos de esta lista (no se toca la tienda).', 'Vaciar', 'btn-peligro')) { est.lineas = []; pintarLineas(); }
        return;
      }
      if (t.closest('[data-f11-enviar]')) return enviar();
      if (t.closest('[data-f11-recargar]')) {
        App.cargando('Leyendo la hoja de la tienda…');
        try { await Promise.all([traerTienda(true), traerPrecios(true)]); } catch (e) { App.aviso(await errorApi(e), 'error', 8); }
        App.cargando(null); pintar(); return;
      }
      const re = t.closest('[data-f11-reenviar]');
      if (re) {
        const p = c.productos.find(x => mismo(x.id, re.dataset.f11Reenviar));
        if (!p || p.estado === 'INACTIVO') return App.aviso('Ese producto ya no está activo en el catálogo.', 'error');
        const ya = est.lineas.find(l => mismo(l.p.id, p.id));
        if (!ya) await agregar(p, true);
        est.pestana = 'enviar';
        pintar();
        App.aviso('Agregado con los precios y el stock que tiene en la tienda. Cámbielos y toque Enviar.', 'ok', 5);
        return;
      }
      const be = t.closest('[data-f11-est]');
      if (be) return cambiarEstado(be.dataset.f11Id, be.dataset.f11Est);
    });

    async function cambiarEstado(id, estado) {
      if (sinRed()) return App.aviso('Necesita internet.', 'error');
      App.cargando(estado === 'OCULTO' ? 'Ocultando…' : 'Mostrando…');
      try {
        await llamar({ tipo: 'estado', ids: [id], estado: estado }, 60);
        const p = enTienda(id);
        if (p) p.estado = estado;
        App.aviso(estado === 'OCULTO' ? 'Oculto en la tienda' : 'Visible en la tienda', 'ok', 3);
      } catch (e) { App.aviso(await errorApi(e), 'error', 8); }
      App.cargando(null);
      pintarTienda();
    }

    async function enviar() {
      if (sinRed()) return App.aviso('Necesita internet para enviar a la tienda.', 'error');
      if ($$('#f11Lin input.f11-mal', f).length) return App.aviso('Hay números mal escritos (en rojo). Corríjalos.', 'error');
      const sinPrecio = est.lineas.filter(l => !(n0(l.precio_unidad) > 0) && !(n0(l.precio_mayor) > 0) && !(n0(l.precio_caja) > 0));
      if (sinPrecio.length) return App.aviso('Sin ningún precio: ' + sinPrecio.slice(0, 3).map(l => l.p.nombre).join(', ') + (sinPrecio.length > 3 ? ' y ' + (sinPrecio.length - 3) + ' más' : '') + '. Escriba al menos uno.', 'error', 8);
      const suc = sucs.find(s => s.id === est.sucursalId);
      const nuevos = est.lineas.filter(l => !enTienda(l.p.id)).length;
      const ok = await App.confirmar('Enviar a la tienda', est.lineas.length + ' producto(s): ' + nuevos + ' nuevo(s) y ' + (est.lineas.length - nuevos) + ' para actualizar. ' +
        'Precios base de ' + (suc ? suc.nombre : 'la sucursal') + '. Los que estaban ocultos quedan visibles. No cambia nada del inventario ni de los precios de las sucursales.', 'Enviar', 'btn-principal');
      if (!ok) return;
      const items = est.lineas.map(l => ({ producto_id: String(l.p.id), precio_unidad: l.precio_unidad, precio_mayor: l.precio_mayor,
        cantidad_min_mayor: l.cantidad_min_mayor, precio_caja: l.precio_caja, stock: l.stock }));
      let n = 0, nue = 0, act = 0;
      try {
        for (let i = 0; i < items.length; i += LOTE) {
          App.cargando('Enviando a la tienda… ' + Math.min(i + LOTE, items.length) + ' de ' + items.length);
          const r = await llamar({ tipo: 'enviar', sucursal_id: est.sucursalId, items: items.slice(i, i + LOTE) }, 300);
          nue += r.nuevos || 0; act += r.actualizados || 0; n = i + LOTE;
        }
        App.cargando(null);
        est.lineas = [];
        await traerTienda(true).catch(() => null);
        App.aviso('Listo: ' + nue + ' nuevo(s) y ' + act + ' actualizado(s) en la tienda.', 'ok', 6);
        est.pestana = 'tienda';
        pintar();
      } catch (e) {
        App.cargando(null);
        const hechos = Math.min(n, items.length);
        if (hechos) { est.lineas = est.lineas.slice(hechos); pintarLineas(); }
        App.aviso((hechos ? 'Se enviaron ' + hechos + '; faltan ' + est.lineas.length + '. ' : '') + await errorApi(e), 'error', 10);
      }
    }
  }

  // ============================================================
  //  PERMISOS (solo ADMIN_GENERAL): un Administrador por empresa
  // ============================================================
  async function permisos() {
    if (!esAG()) return;
    if (sinRed()) return App.aviso('Necesita internet para ver y cambiar los permisos.', 'error');
    App.cargando('Trayendo los permisos…');
    let r;
    try { r = await llamar({ tipo: 'listarPermisos' }, 60); }
    catch (e) { App.cargando(null); return App.aviso(await errorApi(e), 'error', 9); }
    App.cargando(null);
    const con = new Set((r.usuarios || []).map(String));
    const empresas = (await Datos.listar('EMPRESAS', activo)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const admins = (await Datos.listar('USUARIOS', u => u.rol === ADM && u.estado !== 'INACTIVO' && u.id)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const grupos = empresas.map(e => [e, admins.filter(u => mismo(u.empresa_id, e.id))]).filter(g => g[1].length);
    const f = X.modalAncho({ titulo: 'Permiso: tienda virtual', html:
      '<p class="nota" style="margin-top:0">Elija qué <b>Administrador</b> de cada empresa puede enviar productos a la tienda, ocultarlos y mostrarlos. ' +
      '<b>Solo uno por empresa.</b> El cambio se guarda al momento y queda en la auditoría. En el equipo del Administrador se ve en unos minutos.</p>' +
      (!grupos.length ? '<p class="vacio">No hay usuarios con rol Administrador.</p>' : '<div class="f11-perm">' + grupos.map(g =>
        '<div class="dest-empresa"><b>' + esc(g[0].nombre) + '</b></div><div class="checks">' +
        '<label class="check"><input type="radio" name="f11e_' + esc(g[0].id) + '" data-f11-emp="' + esc(g[0].id) + '" value=""' + (g[1].some(u => con.has(String(u.id))) ? '' : ' checked') + '><span><b>Nadie</b></span></label>' +
        g[1].map(u => '<label class="check"><input type="radio" name="f11e_' + esc(g[0].id) + '" data-f11-emp="' + esc(g[0].id) + '" value="' + esc(u.id) + '"' + (con.has(String(u.id)) ? ' checked' : '') + '>' +
          '<span><b>' + esc(u.nombre || u.usuario) + '</b><small>' + esc(u.usuario || '') + '</small></span></label>').join('') + '</div>').join('') + '</div>'),
      botones: [{ t: 'Cerrar', clase: 'btn-principal' }] });
    f.addEventListener('change', async ev => {
      const i = ev.target.closest('[data-f11-emp]');
      if (!i) return;
      const emp = i.dataset.f11Emp;
      const radios = $$('[data-f11-emp="' + emp + '"]', f);
      const antes = Array.from(con).find(id => admins.some(u => mismo(u.id, id) && mismo(u.empresa_id, emp))) || '';
      radios.forEach(x => { x.disabled = true; });
      try {
        if (i.value) await llamar({ tipo: 'ponerPermiso', usuario_id: i.value, valor: 'SI', reemplazar: true }, 60);
        else if (antes) await llamar({ tipo: 'ponerPermiso', usuario_id: antes, valor: 'NO' }, 60);
        if (antes) con.delete(antes);
        if (i.value) con.add(i.value);
        App.aviso(i.value ? 'Permiso dado' : 'Permiso quitado', 'ok', 3);
      } catch (e) {
        radios.forEach(x => { x.checked = x.value === antes; });
        App.aviso(await errorApi(e), 'error', 8);
      } finally { radios.forEach(x => { x.disabled = false; }); }
    });
  }

  // ============================================================
  //  Observador
  // ============================================================
  let pend = false;
  function programar() {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => {
      pend = false;
      if (!Sesion.actual) return;
      try { botones(); } catch (e) { console.warn('F11', e); }
    });
  }
  new MutationObserver(programar).observe(document.documentElement, { childList: true, subtree: true });
  const quizas = () => { if (Sesion.actual && App.actual && PANTALLAS.indexOf(App.actual()) >= 0) revisarPermiso(); };
  window.addEventListener('hashchange', quizas);
  window.addEventListener('datos-actualizados', quizas);
  setTimeout(quizas, 1500);

  window.F11 = { VERSION: VERSION, abrir: abrir, permisos: permisos, revisarPermiso: revisarPermiso };
})();
