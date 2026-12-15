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
 *   - 11.1.2: botón "Precio sugerido" (costo × (1 + %), redondeado hacia arriba; reglas solo las cambia el AG).
 *   - 11.1.2: pestaña "Stock": subida MASIVA del stock de una empresa (suma de sus sucursales) o de una sucursal a la tienda,
 *     con vista previa (sube / baja / igual). Esos productos quedan en "stock automático"; si el AG activó el automático
 *     en Apps Script, el servidor del sistema lo repite cada 12 h. SIEMPRE del sistema hacia la tienda.
 *   - 11.1.3: cada producto de la tienda tiene un MODO DE PRECIO: "sigue a la sucursal", "sigue al sugerido" (costo + %) o "a mano".
 *     Pestaña "Precios": actualizar desde el sistema (con vista previa, cambiar el modo) o ajuste en % de los precios de la tienda.
 *     El automático de 12 h también actualiza los precios que siguen a la sucursal o al sugerido. Los "a mano" nunca cambian solos.
 *   - 11.1.4: UNA sola "sucursal de la tienda" (la elige el AG): todos los precios y costos salen solo de ahí (no se mezclan
 *     sucursales ni empresas). Un producto sin precio en esa sucursal no se agrega. Solo el AG y el Administrador de esa empresa.
 *  ADMIN_GENERAL: botón "Permisos tienda" (un Administrador por empresa) y enlace "Abrir la hoja".
 *  Todo necesita internet.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.Catalogo || !window.F6 || !F6.util) { console.warn('fase11-tienda.js necesita fase5-productos.js y fase6 antes.'); return; }

  const VERSION = '11.2.0';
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
      '.f11-sug{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px}.f11-sube{color:#17663a;font-weight:700}.f11-baja{color:#a12222;font-weight:700}' +
      '.f11-auto{padding:8px 12px;border-radius:10px;background:var(--fondo2,#f4f5f9);border:1px solid var(--borde,#e3e5ec);margin:0 0 10px;font-size:13px}' +
      '.f11-fuente{padding:6px 10px;border-radius:8px;background:#eaf2ff;border:1px solid #c9dcff}.f11-res button.f11-no{opacity:.6;border-style:dashed}' +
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
  const est = { sucursalId: '', lineas: [], tienda: null, pestana: 'enviar', buscar: '', fEstado: 'TODOS', fBuscar: '',
    sEmp: '', sSuc: '', sSolo: true, sBuscar: '', sQuitar: new Set(),
    pVista: 'SISTEMA', pSuc: '', pFiltro: 'TODOS', pSolo: true, pBuscar: '', pQuitar: new Set(), pModo: new Map(),
    aPct: '', aRed: 1, aCampos: ['precio_unidad', 'precio_mayor', 'precio_caja'] };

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
  let precios = null;      // { en, empresas, sucs, porProd, reglas, conStock }
  let cats = null;         // categorías (para el % de ganancia por categoría)
  window.addEventListener('datos-actualizados', () => { if (precios && precios.local) precios = null; });

  async function traerPrecios(forzar) {
    if (!forzar && precios && Date.now() - precios.en < 5 * 60000) return precios;
    let empresas, sucs, filas, reglas = null, fuente = null;
    let local = false;
    try {
      const r = await llamar({ tipo: 'precios' }, 120);
      if (!r || !Array.isArray(r.filas)) throw new Error('sin precios');
      empresas = r.empresas || [];
      sucs = r.sucursales || [];
      filas = r.filas.map(f => ({ s: sucs[f[0]], pid: String(f[1]), precio_unidad: f[2], precio_mayor: f[3], cantidad_min_mayor: f[4], precio_caja: f[5],
        costo: num(f[6]), stock: Number(f[7]) || 0, conStock: f.length > 7 })).filter(x => x.s);
      reglas = r.reglas || null;
      fuente = r.fuente || null;
    } catch (e) {
      if (e && e.codigo && e.codigo !== 'ACCION' && !/desconocid/i.test(e.message || '')) throw e;
      local = true;                                   // servidor sin la 11.1.1: datos del equipo
      empresas = (await Datos.listar('EMPRESAS', activo)).filter(x => esAG() || mismo(x.id, Sesion.actual.empresa_id)).map(x => ({ id: String(x.id), nombre: x.nombre }));
      const ids = new Set(empresas.map(x => x.id));
      sucs = (await Datos.listar('SUCURSALES', s => activo(s) && ids.has(String(s.empresa_id)))).map(s => ({ id: String(s.id), empresa_id: String(s.empresa_id), nombre: s.nombre, es_central: s.es_central === 'SI' ? 'SI' : 'NO' }));
      const porId = new Map(sucs.map(s => [s.id, s]));
      filas = (await Datos.listar('PRODUCTOS_SUCURSAL', x => activo(x) && porId.has(String(x.sucursal_id))))
        .map(x => Object.assign({ s: porId.get(String(x.sucursal_id)), pid: String(x.producto_id), costo: num(x.costo_promedio), stock: 0, conStock: false },
          PRECIOS.reduce((o, c) => { o[c] = num(x[c]); return o; }, {})));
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
    if (!cats) { cats = new Map(); (await Datos.listar('CATEGORIAS')).forEach(x => cats.set(String(x.id), x)); }
    precios = { en: Date.now(), local: local, empresas: empresas, sucs: sucs, porProd: porProd,
      reglas: reglas || { margen_pct: 50, redondeo: 10, por_categoria: {} }, conStock: filas.some(x => x.conStock), fuente: fuente };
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
    // 11.1.4: SOLO la sucursal de la tienda (est.sucursalId). Sin precio ahí = null (no se envía).
    return opcionesDe(pid).find(y => y.s.id === est.sucursalId && tienePrecio(y)) || null;
  }
  const nombreFuente = () => { const fu = precios && precios.fuente; return fu ? fu.empresa + ' · ' + fu.nombre : 'la sucursal de la tienda'; };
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
    l.sugUsado = false;
  }

  /** Redondea HACIA ARRIBA a múltiplos de r (igual que el servidor). */
  function arriba(v, r) {
    r = Number(r) || 1;
    const b = Math.round(v * 10000) / 10000;
    return Math.round(Math.ceil(Math.round(b / r * 1000000) / 1000000) * r * 100) / 100;
  }
  // ---------- 11.1.2: precio sugerido ----------
  function pctDe(catId) {
    const r = precios.reglas, pc = r.por_categoria || {};
    let id = String(catId || ''), vueltas = 0;
    while (id && vueltas++ < 10) {
      if (pc[id] !== undefined && pc[id] !== '' && isFinite(Number(pc[id]))) return Number(pc[id]);
      const c = cats && cats.get(id);
      id = c ? String(c.categoria_padre_id || '') : '';
    }
    return Number(r.margen_pct) || 0;
  }
  /** { v, costo, pct, s } o null. Costo de la sucursal de donde salen los precios (o la elegida, o cualquiera con costo). */
  function sugerido(l) {
    const ops = opcionesDe(l.p.id);
    const x = ops.find(o => o.s.id === est.sucursalId && o.costo > 0);      // 11.1.4: solo el costo de la sucursal de la tienda
    if (!x) return null;
    const pct = pctDe(l.p.categoria_id);
    return { v: arriba(x.costo * (1 + pct / 100), precios.reglas.redondeo), costo: x.costo, pct: pct, s: x.s };
  }

  /**
   * 11.1.3: cómo seguirá el precio en la tienda.
   * Sin cambios a mano → sigue a su sucursal. Solo "Usar sugerido" en P. unidad → sigue al sugerido. Otro cambio a mano → a mano.
   * Traído de la tienda sin cambios → '' (se deja el modo que tenía).
   */
  function modoLinea(l) {
    const ed = Object.keys(l.ed);
    if (l.origen === 'TIENDA') return ed.length ? { modo: 'MANUAL', origen: '' } : { modo: '', origen: '' };
    if (!l.origen) return { modo: 'MANUAL', origen: '' };
    if (!ed.length) return { modo: 'SUCURSAL', origen: l.origen };
    if (ed.length === 1 && ed[0] === 'precio_unidad' && l.sugUsado) {
      const sg = sugerido(l);
      if (sg && num(l.precio_unidad) === sg.v) return { modo: 'SUGERIDO', origen: sg.s.id };
    }
    return { modo: 'MANUAL', origen: '' };
  }

  /** Línea nueva: precios de la sucursal (o de otra de la empresa); stock = el que ya tiene en la tienda (si está). */
  async function lineaDe(p, desdeTienda) {
    const t = enTienda(p.id);
    const l = { p: p, ed: {} };
    if (desdeTienda && t) { ponerPrecios(l, t); l.origen = 'TIENDA'; }
    else { const x = elegirOrigen(p.id); ponerPrecios(l, x); l.origen = x ? x.s.id : ''; }
    // Stock: si en la tienda está "a mano", se muestra para cambiarlo; si es automático o no tiene, queda vacío (= no se toca)
    l.stock = t && t.stock_modo === 'MANUAL' && t.stock !== '' && t.stock != null ? num(t.stock) || 0 : '';
    return l;
  }

  async function agregar(p, desdeTienda) {
    if (!p || p.estado === 'INACTIVO') return false;
    const ya = est.lineas.find(l => mismo(l.p.id, p.id));
    if (ya) return false;
    if (!elegirOrigen(p.id)) {
      App.aviso('«' + p.nombre + '» no está (o no tiene precio) en la sucursal de la tienda (' + nombreFuente() + '). Asígnelo y póngale precio ahí primero.', 'error', 7);
      return false;
    }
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
    // 11.1.4: la sucursal de la tienda (de ahí salen todos los precios)
    const fu = precios.fuente;
    if (!fu) {
      if (esAG()) return elegirFuente(null, () => abrir());
      return App.aviso(precios.local ? 'El servidor todavía no tiene la Fase 11.1.4.' : 'Falta que el Administrador general elija la sucursal de la tienda.', 'info', 7);
    }
    est.sucursalId = fu.id;
    est.empresaId = fu.empresa_id;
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
      if (est.pestana === 'stock' || est.pestana === 'precios') { $('#f11Cab', f).innerHTML = r.url ? '<a class="btn btn-borde" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + ico('file') + 'Abrir la hoja de la tienda</a>' : ''; return; }
      $('#f11Cab', f).innerHTML =
        '<div class="f11-fuente">Precios de la tienda: <b>' + esc(nombreFuente()) + '</b>' +
        (esAG() ? ' <button type="button" class="btn btn-borde btn-chico" data-f11-fuente>Cambiar</button>' : '') +
        ' <button type="button" class="btn btn-borde btn-chico" data-f11-apariencia title="Nombre, slogan, logo, colores, teléfono y dirección de la empresa">Copiar logo y colores de la empresa a la tienda</button>' +
        '<small class="suave" style="display:block">Todos los precios y costos salen solo de esta sucursal.</small></div>' +
        (precios.local ? '<span class="nota" style="margin:0">Precios tomados de este equipo (el servidor no tiene la 11.1.1).</span>' : '') +
        (r.url ? '<a class="btn btn-borde" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + ico('file') + 'Abrir la hoja de la tienda</a>' : '') +
        (!r.existe ? '<span class="nota" style="margin:0">La hoja de la tienda se crea sola en Drive (APP-WEB/TIENDA) con el primer envío.</span>' : '');
    };
    const pintarTabs = () => {
      const n = (est.tienda.r.productos || []).length;
      $('#f11Tabs', f).innerHTML =
        '<button type="button" data-f11-tab="enviar" class="' + (est.pestana === 'enviar' ? 'activa' : '') + '">Enviar productos' + (est.lineas.length ? ' (' + est.lineas.length + ')' : '') + '</button>' +
        '<button type="button" data-f11-tab="tienda" class="' + (est.pestana === 'tienda' ? 'activa' : '') + '">En la tienda (' + n + ')</button>' +
        '<button type="button" data-f11-tab="stock" class="' + (est.pestana === 'stock' ? 'activa' : '') + '">Stock</button>' +
        '<button type="button" data-f11-tab="precios" class="' + (est.pestana === 'precios' ? 'activa' : '') + '">Precios</button>';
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
      return '<button type="button" data-f11-p="' + esc(p.id) + '" class="' + (ya ? 'ya' : '') + (x ? '' : ' f11-no') + '">' + mini(p) +
        '<span style="min-width:0"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span>' + marca(p) + '</small>' +
        '<small>' + (tienePrecio(x) ? resumenPrecio(x) : '<span class="f11-baja">No está (o sin precio) en ' + esc(nombreFuente()) + '</span>') + '</small>' +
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
      const ops = opcionesDe(l.p.id).filter(x => x.s.id === est.sucursalId);
      const t = enTienda(l.p.id);
      const o = ops.map(x => [x.s.id, nombreSuc(x.s) + (x.s.central ? ' (central)' : '') + ': ' + (tienePrecio(x) ? textoPrecio(x) : 'sin precio')]);
      if (t) o.unshift(['TIENDA', 'Lo que tiene hoy en la tienda']);
      if (!o.length) return '<small class="f11-chip ocu">No está en ' + esc(nombreFuente()) + ': no se puede enviar</small>';
      const aviso = l.origen && l.origen !== 'TIENDA' && l.origen !== est.sucursalId
        ? '<small class="f11-chip nue">No está en ' + esc(suc ? suc.nombre : 'la sucursal elegida') + ': precios de otra sucursal</small>' : '';
      const opts = (l.origen ? [] : [['', '— elegir —']]).concat(o);
      return '<label class="f11-origen"><small>Precios de:</small> <select class="entrada chico" data-f11-origen="' + i + '">' +
        opts.map(x => '<option value="' + esc(x[0]) + '"' + (x[0] === (l.origen || '') ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>' + aviso +
        (Object.keys(l.ed).length ? '<small class="suave">Con cambios a mano.</small>' : '');
    };
    const chipModo = (l, i) => {
      const m = modoLinea(l);
      const t = enTienda(l.p.id);
      const txtM = m.modo === 'SUCURSAL' ? 'sigue a ' + nombreOrigen(m.origen) + ' (se actualiza solo)' : m.modo === 'SUGERIDO' ? 'sigue al sugerido (' + nombreOrigen(m.origen) + ')'
        : m.modo === 'MANUAL' ? 'a mano (no cambia solo)' : 'se deja como está' + (t && t.precio_modo ? ': ' + modoTxt(t.precio_modo, t.precio_origen).toLowerCase() : '');
      return '<small class="suave" style="display:block" data-f11-modo="' + i + '">Precio en la tienda: <b>' + esc(txtM) + '</b></small>';
    };
    const lineaSugerido = (l, i) => {
      const sg = sugerido(l);
      if (!sg) return '<small class="suave">Precio sugerido: sin costo registrado.</small>';
      const igual = num(l.precio_unidad) === sg.v;
      return '<small class="f11-sug">Sugerido: <b>' + bs(sg.v) + '</b> <span class="suave">(costo ' + bs(sg.costo) + ' + ' + fmt(sg.pct) + ' %)</span> ' +
        (igual ? '<span class="f11-chip vis">en uso</span>' : '<button type="button" class="btn btn-borde btn-chico" data-f11-sug="' + i + '">Usar</button>') + '</small>';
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
            '</small>' + selOrigen(l, i, suc) + lineaSugerido(l, i) + chipModo(l, i) + '</span></div></td>' +
            CAMPOS.map(c => celda(l, c, i)).join('') +
            '<td><button type="button" class="btn btn-icono btn-chico" data-f11-quitar="' + i + '" title="Quitar de la lista">✕</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="nota"><b>Precios de:</b> en cada producto elija de qué sucursal (o empresa) se copian los precios; después los puede cambiar. ' +
        'Amarillo = cambiado a mano (no se pierde al elegir otra empresa o sucursal arriba). ' +
        '<b>P. caja</b> es el total de la caja cerrada. <b>Stock tienda</b>: si lo escribe, queda "a mano"; si lo deja vacío, no se toca ' +
        '(un producto nuevo sin stock muestra "consultar"; use la pestaña <b>Stock</b> para subirlo desde el sistema).</p>' +
        '<p class="nota">Precio sugerido: costo + <b>' + fmt(precios.reglas.margen_pct) + ' %</b>, redondeado hacia arriba a <b>' + fmt(precios.reglas.redondeo) + '</b> Bs' +
        (Object.keys(precios.reglas.por_categoria || {}).length ? ' (con % propio en ' + Object.keys(precios.reglas.por_categoria).length + ' categoría/s)' : '') + '. ' +
        (esAG() ? '<button type="button" class="btn btn-borde btn-chico" data-f11-reglas>Cambiar la regla</button> ' : '') +
        '<button type="button" class="btn btn-borde btn-chico" data-f11-sug-todos>Usar el sugerido en todos (P. unidad)</button></p>' +
        '<div class="f11-pie"><button type="button" class="btn btn-borde" data-f11-vaciar>Vaciar la lista</button>' +
        '<button type="button" class="btn btn-principal" data-f11-enviar>' + ico('store') + 'Enviar ' + est.lineas.length + ' producto(s) a la tienda</button></div>';
    };

    // ---------- Stock: modo y "nuevo stock" ----------
    const nombreOrigen = o => {
      if (!o) return '';
      if (o.indexOf('E:') === 0) { const e = precios.empresas.find(x => x.id === o.slice(2)); return 'toda ' + (e ? e.nombre : 'la empresa'); }
      const su = precios.sucs.find(x => x.id === o); return su ? nombreSuc(su) : 'otra sucursal';
    };
    const DIAS_NUEVO = 7;
    const esNuevo = t => t.stock_subio_en && (Date.now() - Date.parse(t.stock_subio_en)) < DIAS_NUEVO * 86400000;
    const celdaStock = t => (t.stock === '' || t.stock == null ? '<span class="suave">—</span>' : '<b>' + fmt(t.stock) + '</b>') +
      (t.stock_modo === 'AUTO' ? '<small class="suave" style="display:block">Automático · ' + esc(nombreOrigen(t.stock_origen)) + '</small>' :
        t.stock_modo === 'MANUAL' ? '<small class="suave" style="display:block">A mano</small>' : '') +
      (esNuevo(t) ? '<span class="f11-chip vis">Nuevo stock</span>' : '');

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
              '<small>Precio: ' + esc(modoTxt(t.precio_modo || 'MANUAL', t.precio_origen)) + '</small>' +
              (t.actualizado_en ? '<small>Enviado: ' + esc(U.fechaCorta(t.actualizado_en)) + '</small>' : '') + '</span></div></td>' +
              '<td>' + (n0(t.precio_unidad) > 0 ? bs(t.precio_unidad) : '—') + '</td><td>' + may + '</td><td>' + (n0(t.precio_caja) > 0 ? bs(t.precio_caja) : '—') + '</td>' +
              '<td>' + celdaStock(t) + '</td>' +
              '<td><span class="f11-chip ' + (t.estado === 'OCULTO' ? 'ocu">Oculto' : 'vis">Visible') + '</span></td>' +
              '<td style="white-space:nowrap">' + (p ? '<button type="button" class="btn btn-borde btn-chico" data-f11-reenviar="' + esc(t.id) + '">Editar y reenviar</button> ' : '') +
              '<button type="button" class="btn btn-chico ' + (t.estado === 'OCULTO' ? 'btn-azul" data-f11-est="VISIBLE"' : 'btn-borde" data-f11-est="OCULTO"') + ' data-f11-id="' + esc(t.id) + '">' +
              (t.estado === 'OCULTO' ? 'Mostrar' : 'Ocultar') + '</button></td></tr>';
          }).join('') + '</tbody></table></div>' + (vista.length > 300 ? '<p class="nota">Se muestran 300 de ' + vista.length + '. Use el buscador.</p>' : ''));
    };

    // ---------- Pestaña STOCK (11.1.2): subida masiva del sistema hacia la tienda ----------
    /** Stock en el sistema: suma de las sucursales de la empresa (o una sucursal). Nunca negativo. */
    const stockSistema = (pid, emp, suc) => {
      const ops = opcionesDe(pid).filter(o => o.s.empresa_id === emp && (!suc || o.s.id === suc));
      return Math.max(0, red(ops.reduce((a, o) => a + (o.stock > 0 || o.stock < 0 ? o.stock : 0), 0), 3));
    };
    const origenStock = () => est.sSuc || ('E:' + est.sEmp);
    const filasStock = () => {
      const origen = origenStock();
      const q = txt(est.sBuscar).toLowerCase();
      return (est.tienda.r.productos || []).map(t => {
        const nuevo = stockSistema(t.id, est.sEmp, est.sSuc);
        const antes = t.stock === '' || t.stock == null ? null : Number(t.stock);
        return { t: t, nuevo: nuevo, antes: antes, cambia: antes !== nuevo || t.stock_modo !== 'AUTO' || t.stock_origen !== origen };
      }).filter(x => (!est.sSolo || x.cambia) && (!q || (x.t.nombre + ' ' + x.t.codigo).toLowerCase().indexOf(q) >= 0))
        .sort((a, b) => (b.nuevo > (b.antes || 0)) - (a.nuevo > (a.antes || 0)) || txt(a.t.nombre).localeCompare(txt(b.t.nombre), 'es'));
    };
    const pintarStock = () => {
      const r = est.tienda.r;
      const cuerpo = $('#f11Cuerpo', f);
      if (!precios.conStock) {
        cuerpo.innerHTML = '<div class="msg msg-aviso">Para subir el stock hace falta el servidor <b>11.1.2</b> (pegue el Fase11.gs nuevo y haga una nueva versión).</div>';
        return;
      }
      const emps = precios.empresas.filter(e => precios.sucs.some(s => s.empresa_id === e.id));
      if (!emps.some(e => e.id === est.sEmp)) { est.sEmp = est.empresaId || (emps[0] || {}).id || ''; est.sSuc = ''; }
      const sucsE = precios.sucs.filter(s => s.empresa_id === est.sEmp);
      if (est.sSuc && !sucsE.some(s => s.id === est.sSuc)) est.sSuc = '';
      const a = r.auto || {};
      const filas = filasStock();
      const marcados = filas.filter(x => !est.sQuitar.has(String(x.t.id)));
      const sube = marcados.filter(x => x.antes !== null && x.nuevo > x.antes).length;
      cuerpo.innerHTML =
        '<div class="f11-auto">' + (a.activo
          ? '<b>Actualización automática: ACTIVA</b> (stock y precios, cada 12 horas). Última vez: ' + (a.ultimo ? esc(U.fechaCorta(a.ultimo)) + ' · ' + fmt(a.cambiados || 0) + ' cambio(s)' : 'todavía no') + '.'
          : '<b>Actualización automática: apagada.</b> El stock solo se sube cuando usted toca el botón de abajo.' + (esAG() ? ' Para activarlo: Apps Script → <span class="mono">f11ActivarStockAutomatico</span> → Ejecutar.' : '')) +
        '<br><small>Los productos que suba aquí quedan en <b>automático</b> con este origen. El stock siempre va <b>del sistema a la tienda</b>: la tienda no puede leer ni cambiar nada del sistema. ' +
        'Las ventas se hacen en el sistema; la próxima subida lleva el stock nuevo a la tienda.</small></div>' +
        '<div class="filtros" style="margin-bottom:8px">' +
        (emps.length > 1 ? '<div class="campo corto"><label for="f11sEmp">Stock de la empresa</label>' + lista('f11sEmp', emps.map(e => [e.id, e.nombre]), est.sEmp) + '</div>' : '') +
        '<div class="campo corto"><label for="f11sSuc">Desde</label>' + lista('f11sSuc', [['', 'Toda la empresa (suma de ' + sucsE.length + ' sucursales)']].concat(sucsE.map(s => [s.id, s.nombre + (s.central ? ' (central)' : '')])), est.sSuc) + '</div>' +
        '<div class="campo"><label for="f11sBus">Buscar</label><input class="entrada" id="f11sBus" autocomplete="off" value="' + esc(est.sBuscar) + '"></div>' +
        '<label class="check chico" style="align-self:center"><input type="checkbox" id="f11sSolo"' + (est.sSolo ? ' checked' : '') + '><span>Solo los que cambian</span></label>' +
        '<button type="button" class="btn btn-borde" data-f11-sleer style="align-self:flex-end">Volver a leer el stock del sistema</button></div>' +
        (!(r.productos || []).length ? '<div class="tarjeta vacio">' + ico('store') + '<p>Todavía no hay productos en la tienda.</p></div>' :
          !filas.length ? '<p class="nota">' + (est.sSolo ? 'Todo está al día: ningún producto cambia con este origen.' : 'Ningún producto coincide.') + '</p>' :
          '<div class="f11-scroll"><table class="f11-tabla"><thead><tr><th><input type="checkbox" data-f11-sall' + (marcados.length === filas.length ? ' checked' : '') + ' title="Marcar todos"></th>' +
          '<th>Producto</th><th>En la tienda</th><th>En el sistema</th><th>Cambio</th></tr></thead><tbody>' +
          filas.slice(0, 500).map(x => {
            const d = x.antes === null ? null : red(x.nuevo - x.antes, 3);
            return '<tr><td><input type="checkbox" data-f11-schk="' + esc(x.t.id) + '"' + (est.sQuitar.has(String(x.t.id)) ? '' : ' checked') + '></td>' +
              '<td><b>' + esc(x.t.nombre) + '</b><small class="mono" style="display:block">' + esc(x.t.codigo) + '</small></td>' +
              '<td>' + celdaStock(x.t) + '</td><td><b>' + fmt(x.nuevo) + '</b></td>' +
              '<td>' + (d === null ? '<span class="f11-chip nue">Primera vez</span>' : d > 0 ? '<span class="f11-sube">▲ +' + fmt(d) + '</span> <span class="f11-chip vis">Nuevo stock</span>' :
                d < 0 ? '<span class="f11-baja">▼ ' + fmt(d) + '</span>' : '<span class="suave">igual (pasa a automático)</span>') + '</td></tr>';
          }).join('') + '</tbody></table></div>' + (filas.length > 500 ? '<p class="nota">Se muestran 500 de ' + filas.length + ' (se suben todos los marcados).</p>' : '') +
          '<div class="f11-pie"><span class="nota" style="margin:0">' + marcados.length + ' marcado(s)' + (sube ? ' · ' + sube + ' con más stock (la tienda los mostrará como "Nuevo stock")' : '') + '</span>' +
          '<button type="button" class="btn btn-principal" data-f11-subir' + (marcados.length ? '' : ' disabled') + '>' + ico('store') + 'Subir el stock de ' + marcados.length + ' producto(s)</button></div>');
    };
    const cambioStock = el => {
      if (el.id === 'f11sEmp') { est.sEmp = el.value; est.sSuc = ''; est.sQuitar.clear(); pintarStock(); return true; }
      if (el.id === 'f11sSuc') { est.sSuc = el.value; est.sQuitar.clear(); pintarStock(); return true; }
      if (el.id === 'f11sSolo') { est.sSolo = el.checked; pintarStock(); return true; }
      if (el.dataset && el.dataset.f11Schk != null) { if (el.checked) est.sQuitar.delete(el.dataset.f11Schk); else est.sQuitar.add(el.dataset.f11Schk); pintarStock(); return true; }
      if (el.dataset && el.dataset.f11Sall != null) { filasStock().forEach(x => { if (el.checked) est.sQuitar.delete(String(x.t.id)); else est.sQuitar.add(String(x.t.id)); }); pintarStock(); return true; }
      return false;
    };
    const clicStock = async t => {
      if (t.closest('[data-f11-sleer]')) {
        App.cargando('Leyendo el stock del sistema…');
        try { await Promise.all([traerTienda(true), traerPrecios(true)]); } catch (e) { App.aviso(await errorApi(e), 'error', 8); }
        App.cargando(null); pintar(); return true;
      }
      if (!t.closest('[data-f11-subir]')) return false;
      if (sinRed()) { App.aviso('Necesita internet.', 'error'); return true; }
      const ids = filasStock().filter(x => !est.sQuitar.has(String(x.t.id))).map(x => String(x.t.id));
      if (!ids.length) return true;
      const desde = est.sSuc ? (precios.sucs.find(s => s.id === est.sSuc) || {}).nombre : 'toda la empresa ' + ((precios.empresas.find(e => e.id === est.sEmp) || {}).nombre || '');
      const ok = await App.confirmar('Subir stock a la tienda', 'Se sube el stock de ' + ids.length + ' producto(s) desde ' + desde + '. ' +
        'El servidor vuelve a calcular el stock en este momento (puede ser un poco distinto a lo que ve si hubo ventas). ' +
        'Esos productos quedan en "stock automático". No cambia nada del inventario.', 'Subir', 'btn-principal');
      if (!ok) return true;
      let cambiados = 0, subieron = 0;
      try {
        for (let i = 0; i < ids.length; i += 2000) {
          App.cargando('Subiendo stock… ' + Math.min(i + 2000, ids.length) + ' de ' + ids.length);
          const r = await llamar({ tipo: 'stock', empresa_id: est.sEmp, sucursal_id: est.sSuc, ids: ids.slice(i, i + 2000) }, 300);
          cambiados += r.cambiados || 0; subieron += r.subieron || 0;
        }
        await traerTienda(true).catch(() => null);
        App.aviso('Listo: ' + cambiados + ' producto(s) con stock actualizado' + (subieron ? ', ' + subieron + ' con más stock' : '') + '.', 'ok', 6);
      } catch (e) { App.aviso(await errorApi(e), 'error', 9); }
      App.cargando(null);
      est.sQuitar.clear();
      pintarStock();
      return true;
    };

    // ---------- Pestaña PRECIOS (11.1.3): desde el sistema o ajuste en % ----------
    const catDe = new Map(c.productos.map(p => [String(p.id), p.categoria_id]));
    const MODOS = [['SUCURSAL', 'Sigue a la sucursal'], ['SUGERIDO', 'Sigue al sugerido'], ['MANUAL', 'A mano']];
    const CAMPOS_AJ = [['precio_unidad', 'P. unidad'], ['precio_mayor', 'P. mayor'], ['precio_caja', 'P. caja']];
    const modoTxt = (m, o) => m === 'SUCURSAL' ? 'Sigue a ' + nombreOrigen(o) : m === 'SUGERIDO' ? 'Sugerido (' + nombreOrigen(o) + ')' : 'A mano';
    const preciosTxt = x => [num(x.precio_unidad) > 0 ? 'U ' + bs(x.precio_unidad) : '', num(x.precio_mayor) > 0 ? 'M ' + bs(x.precio_mayor) + (num(x.cantidad_min_mayor) > 0 ? '/' + fmt(x.cantidad_min_mayor) : '') : '',
      num(x.precio_caja) > 0 ? 'C ' + bs(x.precio_caja) : ''].filter(String).join(' · ') || '—';
    /** Precios nuevos de un producto de la tienda según su modo (o el modo elegido en la tabla). null = sin datos en su sucursal. */
    const calcular = t => {
      const modo = est.pModo.get(String(t.id)) || t.precio_modo || 'MANUAL';
      if (modo === 'MANUAL') return { modo: modo, origen: '', p: t };
      const origen = est.sucursalId;          // 11.1.4: siempre la sucursal de la tienda
      const x = opcionesDe(t.id).find(o => o.s.id === origen);
      if (!x) return { modo: modo, origen: origen, p: null };
      const p = {};
      PRECIOS.forEach(k => { p[k] = num(x[k]) > 0 ? num(x[k]) : ''; });
      if (modo === 'SUGERIDO') {
        if (!(x.costo > 0)) return { modo: modo, origen: origen, p: null };
        p.precio_unidad = arriba(x.costo * (1 + pctDe(catDe.get(String(t.id))) / 100), precios.reglas.redondeo);
      }
      if (!(p.precio_unidad > 0 || p.precio_mayor > 0 || p.precio_caja > 0)) return { modo: modo, origen: origen, p: null };
      return { modo: modo, origen: origen, p: p };
    };
    const ajustado = t => {
      const p = Object.assign({}, t);
      const v = Number(String(est.aPct).replace(',', '.'));
      if (String(est.aPct).trim() === '' || !isFinite(v) || v === 0 || v < -90 || v > 500) return null;
      let algo = false;
      est.aCampos.forEach(k => { const z = num(t[k]); if (z > 0) { p[k] = arriba(z * (1 + v / 100), est.aRed); algo = true; } });
      return algo ? p : null;
    };
    const igualPrecios = (a, b) => PRECIOS.every(k => String(num(a[k]) || '') === String(num(b[k]) || ''));
    const filasPrecios = (ignorarSolo) => {
      const q = txt(est.pBuscar).toLowerCase();
      return (est.tienda.r.productos || []).map(t => {
        if (est.pVista === 'AJUSTE') { const p = ajustado(t); return { t: t, p: p, cambia: !!p && !igualPrecios(p, t) }; }
        const r = calcular(t);
        const cambia = r.p ? (!igualPrecios(r.p, t) || r.modo !== (t.precio_modo || 'MANUAL') || (r.modo !== 'MANUAL' && r.origen !== t.precio_origen)) : false;
        return { t: t, r: r, p: r.p, cambia: cambia || (r.modo === 'MANUAL' && (t.precio_modo || 'MANUAL') !== 'MANUAL') };
      }).filter(x => (est.pFiltro === 'TODOS' || (x.t.precio_modo || 'MANUAL') === est.pFiltro) && (ignorarSolo || !est.pSolo || x.cambia) &&
        (!q || (x.t.nombre + ' ' + x.t.codigo).toLowerCase().indexOf(q) >= 0))
        .sort((a, b) => txt(a.t.nombre).localeCompare(txt(b.t.nombre), 'es'));
    };
    const pintarPrecios = () => {
      const cuerpo = $('#f11Cuerpo', f);
      if (!precios.conStock) { cuerpo.innerHTML = '<div class="msg msg-aviso">Para actualizar precios hace falta el servidor <b>11.1.3</b> (pegue el Fase11.gs nuevo y haga una nueva versión).</div>'; return; }
      if (!precios.sucs.some(s => s.id === est.pSuc)) est.pSuc = est.sucursalId;
      const aj = est.pVista === 'AJUSTE';
      const filas = filasPrecios();
      const marcados = filas.filter(x => x.cambia && !est.pQuitar.has(String(x.t.id)));
      const prods = est.tienda.r.productos || [];
      const cuenta = m => prods.filter(t => (t.precio_modo || 'MANUAL') === m).length;
      cuerpo.innerHTML =
        '<div class="f11-auto"><label class="check chico" style="display:inline-flex;margin-right:16px"><input type="radio" name="f11pv" value="SISTEMA"' + (aj ? '' : ' checked') + '><span><b>Actualizar desde el sistema</b></span></label>' +
        '<label class="check chico" style="display:inline-flex"><input type="radio" name="f11pv" value="AJUSTE"' + (aj ? ' checked' : '') + '><span><b>Ajuste en %</b> (precios propios de la tienda)</span></label><br><small>' +
        (aj ? 'Sube o baja en % los precios de la tienda <b>sin tocar el sistema</b>. Los productos ajustados quedan <b>"a mano"</b> (dejan de seguir a la sucursal).'
          : 'Cuando cambia el dólar, cambie los precios <b>una sola vez en el sistema</b> (Importaciones masivas → Precios) y tráigalos aquí. ' +
            '<b>Sigue a la sucursal</b> copia sus precios; <b>Sigue al sugerido</b> calcula el P. unidad con el costo (+' + fmt(precios.reglas.margen_pct) + ' %); <b>A mano</b> no cambia solo. ' +
            ((est.tienda.r.auto || {}).activo ? 'El automático de cada 12 h también los actualiza.' : 'Si activa el automático (pestaña Stock), se actualizan solos cada 12 h.')) + '</small></div>' +
        '<div class="filtros" style="margin-bottom:8px">' +
        (aj ? '<div class="campo corto"><label for="f11aPct">Ajuste % (ej. 5 o -3)</label><input class="entrada" id="f11aPct" inputmode="decimal" value="' + esc(est.aPct) + '" style="max-width:120px"></div>' +
            '<div class="campo corto"><label for="f11aRed">Redondear hacia arriba</label>' + lista('f11aRed', REDONDEOS.map(x => [String(x[0]), x[1]]), String(est.aRed)) + '</div>' +
            '<div class="campo"><label>Qué precios</label><span>' + CAMPOS_AJ.map(x => '<label class="check chico" style="display:inline-flex;margin-right:10px"><input type="checkbox" data-f11-acampo="' + x[0] + '"' + (est.aCampos.indexOf(x[0]) >= 0 ? ' checked' : '') + '><span>' + x[1] + '</span></label>').join('') + '</span></div>'
          : '<div class="f11-fuente" style="align-self:center">Precios de: <b>' + esc(nombreFuente()) + '</b></div>' +
            '<div class="campo corto"><label for="f11pTodos">Cambiar todos los mostrados a</label>' + lista('f11pTodos', [['', '— elegir —']].concat(MODOS), '') + '</div>') +
        '<div class="campo corto"><label for="f11pFil">Mostrar</label>' + lista('f11pFil', [['TODOS', 'Todos (' + prods.length + ')'], ['SUCURSAL', 'Siguen a la sucursal (' + cuenta('SUCURSAL') + ')'],
          ['SUGERIDO', 'Siguen al sugerido (' + cuenta('SUGERIDO') + ')'], ['MANUAL', 'A mano (' + cuenta('MANUAL') + ')']], est.pFiltro) + '</div>' +
        '<div class="campo"><label for="f11pBus">Buscar</label><input class="entrada" id="f11pBus" autocomplete="off" value="' + esc(est.pBuscar) + '"></div>' +
        '<label class="check chico" style="align-self:center"><input type="checkbox" id="f11pSolo"' + (est.pSolo ? ' checked' : '') + '><span>Solo los que cambian</span></label>' +
        (aj ? '' : '<button type="button" class="btn btn-borde" data-f11-sleer style="align-self:flex-end">Volver a leer el sistema</button>') + '</div>' +
        (!prods.length ? '<div class="tarjeta vacio">' + ico('store') + '<p>Todavía no hay productos en la tienda.</p></div>' :
          !filas.length ? '<p class="nota">' + (est.pSolo ? (aj ? 'Escriba el % y elija qué precios ajustar.' : 'Todo está al día con el sistema.') : 'Ningún producto coincide.') + '</p>' :
          '<div class="f11-scroll"><table class="f11-tabla"><thead><tr><th><input type="checkbox" data-f11-pall' + (marcados.length && marcados.length === filas.filter(x => x.cambia).length ? ' checked' : '') + '></th>' +
          '<th>Producto</th>' + (aj ? '<th>Cómo sigue hoy</th>' : '<th>Cómo sigue</th>') + '<th>En la tienda</th><th>Nuevo</th></tr></thead><tbody>' +
          filas.slice(0, 500).map(x => {
            const t = x.t, id = String(t.id);
            const sube = x.p && num(x.p.precio_unidad) > num(t.precio_unidad), baja = x.p && num(x.p.precio_unidad) < num(t.precio_unidad);
            return '<tr><td>' + (x.cambia ? '<input type="checkbox" data-f11-pchk="' + esc(id) + '"' + (est.pQuitar.has(id) ? '' : ' checked') + '>' : '') + '</td>' +
              '<td><b>' + esc(t.nombre) + '</b><small class="mono" style="display:block">' + esc(t.codigo) + '</small></td>' +
              '<td>' + (aj ? esc(modoTxt(t.precio_modo || 'MANUAL', t.precio_origen)) + ((t.precio_modo || 'MANUAL') !== 'MANUAL' && x.cambia ? '<small class="f11-chip nue" style="display:block">pasará a "a mano"</small>' : '')
                : '<select class="entrada chico" data-f11-pmodo="' + esc(id) + '">' + MODOS.map(m => '<option value="' + m[0] + '"' + (m[0] === x.r.modo ? ' selected' : '') + '>' + m[1] + '</option>').join('') + '</select>' +
                  (x.r.modo !== 'MANUAL' ? '<small class="suave" style="display:block">' + esc(nombreOrigen(x.r.origen)) + '</small>' : '')) + '</td>' +
              '<td><small>' + preciosTxt(t) + '</small></td>' +
              '<td>' + (!x.p ? '<small class="f11-baja">' + (aj ? 'sin precio para ajustar' : 'sin precio' + (x.r && x.r.modo === 'SUGERIDO' ? ' / costo' : '') + ' en esa sucursal: no se toca') + '</small>'
                : '<small><b>' + preciosTxt(x.p) + '</b></small>' + (sube ? ' <span class="f11-sube">▲</span>' : baja ? ' <span class="f11-baja">▼</span>' : '')) + '</td></tr>';
          }).join('') + '</tbody></table></div>' + (filas.length > 500 ? '<p class="nota">Se muestran 500 de ' + filas.length + ' (se actualizan todos los marcados).</p>' : '') +
          '<div class="f11-pie"><span class="nota" style="margin:0">' + marcados.length + ' marcado(s)</span>' +
          '<button type="button" class="btn btn-principal" data-f11-paplicar' + (marcados.length ? '' : ' disabled') + '>' +
          (aj ? 'Aplicar ' + (Number(String(est.aPct).replace(',', '.')) > 0 ? '+' : '') + esc(est.aPct) + ' % a ' : 'Actualizar precios de ') + marcados.length + ' producto(s)</button></div>');
    };
    const cambioPrecios = el => {
      if (el.name === 'f11pv') { est.pVista = el.value; est.pQuitar.clear(); pintarPrecios(); return true; }
      if (el.id === 'f11pSuc') { est.pSuc = el.value; pintarPrecios(); return true; }
      if (el.id === 'f11pTodos') {
        if (!el.value) return true;
        const filas = filasPrecios(true);
        filas.forEach(x => est.pModo.set(String(x.t.id), el.value));
        est.pQuitar.clear();
        App.aviso(filas.length + ' producto(s) pasan a «' + (MODOS.find(m => m[0] === el.value) || [])[1] + '». Revise la vista previa y toque Actualizar.', 'info', 6);
        pintarPrecios(); return true;
      }
      if (el.id === 'f11pFil') { est.pFiltro = el.value; pintarPrecios(); return true; }
      if (el.id === 'f11pSolo') { est.pSolo = el.checked; pintarPrecios(); return true; }
      if (el.id === 'f11aRed') { est.aRed = Number(el.value) || 1; pintarPrecios(); return true; }
      if (el.dataset && el.dataset.f11Acampo) { const k = el.dataset.f11Acampo; est.aCampos = est.aCampos.filter(x => x !== k); if (el.checked) est.aCampos.push(k); pintarPrecios(); return true; }
      if (el.dataset && el.dataset.f11Pmodo) { est.pModo.set(el.dataset.f11Pmodo, el.value); pintarPrecios(); return true; }
      if (el.dataset && el.dataset.f11Pchk) { if (el.checked) est.pQuitar.delete(el.dataset.f11Pchk); else est.pQuitar.add(el.dataset.f11Pchk); pintarPrecios(); return true; }
      if (el.dataset && el.dataset.f11Pall != null) { filasPrecios().forEach(x => { if (el.checked) est.pQuitar.delete(String(x.t.id)); else est.pQuitar.add(String(x.t.id)); }); pintarPrecios(); return true; }
      return false;
    };
    const clicPrecios = async t => {
      if (!t.closest('[data-f11-paplicar]') || est.pestana !== 'precios') return false;
      if (sinRed()) { App.aviso('Necesita internet.', 'error'); return true; }
      const filas = filasPrecios().filter(x => x.cambia && !est.pQuitar.has(String(x.t.id)));
      if (!filas.length) return true;
      const aj = est.pVista === 'AJUSTE';
      const pct = Number(String(est.aPct).replace(',', '.'));
      const pasan = filas.filter(x => aj && (x.t.precio_modo || 'MANUAL') !== 'MANUAL').length;
      const ok = await App.confirmar(aj ? 'Ajuste de precios en %' : 'Actualizar precios desde el sistema',
        aj ? 'Se aplica ' + (pct > 0 ? '+' : '') + fmt(pct) + ' % a ' + filas.length + ' producto(s) de la tienda, redondeado hacia arriba a ' + fmt(est.aRed) + ' Bs. ' +
          (pasan ? pasan + ' dejarán de seguir a su sucursal (quedan "a mano"). ' : '') + 'No cambia nada del sistema.'
          : 'Se actualizan los precios de ' + filas.length + ' producto(s) de la tienda con los del sistema (el servidor los vuelve a leer ahora). No cambia nada del sistema.',
        aj ? 'Aplicar' : 'Actualizar', 'btn-principal');
      if (!ok) return true;
      let cambiados = 0, sinDato = 0;
      try {
        for (let i = 0; i < filas.length; i += 2000) {
          const parte = filas.slice(i, i + 2000);
          App.cargando('Actualizando precios… ' + Math.min(i + 2000, filas.length) + ' de ' + filas.length);
          const r = aj ? await llamar({ tipo: 'ajuste', ids: parte.map(x => String(x.t.id)), pct: pct, redondeo: est.aRed, campos: est.aCampos }, 300)
            : await llamar({ tipo: 'preciosTienda', items: parte.map(x => ({ id: String(x.t.id), modo: x.r.modo, origen: x.r.origen })) }, 300);
          cambiados += r.cambiados || 0; sinDato += r.sin_dato || 0;
        }
        await traerTienda(true).catch(() => null);
        est.pModo.clear();
        App.aviso('Listo: ' + cambiados + ' producto(s) actualizados' + (sinDato ? '; ' + sinDato + ' sin precio en su sucursal (no se tocaron)' : '') + '.', 'ok', 7);
      } catch (e) { App.aviso(await errorApi(e), 'error', 9); }
      App.cargando(null);
      est.pQuitar.clear();
      pintarPrecios();
      return true;
    };

    const pintar = () => { pintarCab(); pintarTabs(); if (est.pestana === 'tienda') pintarTienda(); else if (est.pestana === 'stock') pintarStock();
      else if (est.pestana === 'precios') pintarPrecios(); else pintarEnviar(); };
    pintar();

    // ---------- Eventos ----------
    let espera = null;
    f.addEventListener('input', ev => {
      const el = ev.target;
      if (el.id === 'f11Bus') { est.buscar = el.value; clearTimeout(espera); espera = setTimeout(buscar, 80); return; }
      if (el.id === 'f11pBus' || el.id === 'f11aPct') {
        if (el.id === 'f11pBus') est.pBuscar = el.value; else est.aPct = el.value;
        const idF = el.id;
        clearTimeout(espera); espera = setTimeout(() => { pintarPrecios(); const i = $('#' + idF, f); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 200); return;
      }
      if (el.id === 'f11sBus') { est.sBuscar = el.value; clearTimeout(espera); espera = setTimeout(() => { pintarStock(); const i = $('#f11sBus', f); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 150); return; }
      if (el.id === 'f11tBus') { est.fBuscar = el.value; clearTimeout(espera); espera = setTimeout(() => { pintarTienda(); const i = $('#f11tBus', f); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 150); return; }
      if (el.dataset && el.dataset.f11C) {
        const l = est.lineas[Number(el.dataset.f11I)];
        if (!l) return;
        const v = leerNum(el.value);
        el.classList.toggle('f11-mal', v === null);
        if (v === null) return;
        l[el.dataset.f11C] = v;
        if (el.dataset.f11C !== 'stock') { l.ed[el.dataset.f11C] = true; el.classList.add('f11-ed'); if (el.dataset.f11C === 'precio_unidad') l.sugUsado = false;
          const ch = $('[data-f11-modo="' + el.dataset.f11I + '"]', f); if (ch) ch.outerHTML = chipModo(l, Number(el.dataset.f11I)); }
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
      if (cambioStock(ev.target)) return;
      if (cambioPrecios(ev.target)) return;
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
      if (t.closest('[data-f11-apariencia]')) {
        if (sinRed()) return App.aviso('Necesita internet.', 'error');
        const ok = await App.confirmar('Apariencia de la tienda', 'Se copian a la tienda el nombre, slogan, logo, colores, teléfono y dirección de ' +
          ((precios.fuente || {}).empresa || 'la empresa') + '. Lo demás de la configuración de la tienda (WhatsApp, tema, textos) no cambia.', 'Copiar', 'btn-principal');
        if (!ok) return;
        App.cargando('Copiando…');
        try { await llamar({ tipo: 'apariencia' }, 60); App.aviso('Listo: la página de la tienda usará el logo y los colores de la empresa (en unos minutos).', 'ok', 6); }
        catch (e) { App.aviso(await errorApi(e), 'error', 8); }
        App.cargando(null);
        return;
      }
      if (t.closest('[data-f11-fuente]')) {
        elegirFuente(precios.fuente, () => { const b = $$('button', f).find(x => txt(x.textContent) === 'Cerrar'); if (b) b.click(); else f.remove(); abrir(); });
        return;
      }
      const bs1 = t.closest('[data-f11-sug]');
      if (bs1) { const l = est.lineas[Number(bs1.dataset.f11Sug)]; const sg = l && sugerido(l); if (sg) { l.precio_unidad = sg.v; l.ed.precio_unidad = true; l.sugUsado = true; pintarLineas(); } return; }
      if (t.closest('[data-f11-sug-todos]')) {
        let n = 0;
        est.lineas.forEach(l => { const sg = sugerido(l); if (sg && num(l.precio_unidad) !== sg.v) { l.precio_unidad = sg.v; l.ed.precio_unidad = true; l.sugUsado = true; n++; } });
        App.aviso(n ? 'Precio sugerido puesto en ' + n + ' producto(s)' : 'No hay cambios (o los productos no tienen costo).', n ? 'ok' : 'info', 4);
        pintarLineas(); return;
      }
      if (t.closest('[data-f11-reglas]')) { editarReglas(() => pintarLineas()); return; }
      if (await clicStock(t)) return;
      if (await clicPrecios(t)) return;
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
      const items = est.lineas.map(l => { const m = modoLinea(l); return { producto_id: String(l.p.id), precio_unidad: l.precio_unidad, precio_mayor: l.precio_mayor,
        cantidad_min_mayor: l.cantidad_min_mayor, precio_caja: l.precio_caja, stock: l.stock, precio_modo: m.modo, precio_origen: m.origen }; });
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
  //  11.1.2 — REGLA DEL PRECIO SUGERIDO (solo ADMIN_GENERAL)
  // ============================================================
  const REDONDEOS = [[0.1, 'a 0,10 Bs'], [0.5, 'a 0,50 Bs'], [1, 'a 1 Bs'], [5, 'a 5 Bs'], [10, 'a la decena (10 Bs)'], [50, 'a 50 Bs'], [100, 'a 100 Bs']];
  async function editarReglas(alGuardar) {
    if (!esAG() || !precios) return;
    const r = precios.reglas;
    const categorias = Array.from((cats || new Map()).values()).filter(activo)
      .sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const padres = categorias.filter(x => !x.categoria_padre_id);
    const hijos = id => categorias.filter(x => mismo(x.categoria_padre_id, id));
    const fila = (x, sub) => '<tr><td' + (sub ? ' style="padding-left:22px"' : '') + '>' + (sub ? '↳ ' : '<b>') + esc(x.nombre) + (sub ? '' : '</b>') + '</td>' +
      '<td class="n"><input class="entrada chico" data-f11-rc="' + esc(x.id) + '" inputmode="decimal" placeholder="—" value="' + esc(vNum((r.por_categoria || {})[x.id])) + '"></td></tr>';
    const f = X.modalAncho({ titulo: 'Precio sugerido', html:
      '<p class="nota" style="margin-top:0">Precio sugerido = <b>costo × (1 + % de ganancia)</b>, redondeado <b>hacia arriba</b>. ' +
      'Ejemplo con 50 % y redondeo a la decena: costo 245 → 367,50 → <b>370</b>. Solo sugiere: el precio lo decide quien envía. ' +
      'El costo nunca va a la tienda.</p>' +
      '<div class="f11-cab"><div class="campo"><label for="f11rPct">% de ganancia (general)</label><input class="entrada" id="f11rPct" inputmode="decimal" value="' + esc(vNum(r.margen_pct)) + '"></div>' +
      '<div class="campo"><label for="f11rRed">Redondear hacia arriba</label>' + lista('f11rRed', REDONDEOS.map(x => [String(x[0]), x[1]]), String(r.redondeo)) + '</div></div>' +
      '<p class="nota">% propio por categoría (vacío = usa el de su categoría de arriba o el general):</p>' +
      (categorias.length ? '<div class="f11-scroll" style="max-height:340px;overflow:auto"><table class="f11-tabla"><thead><tr><th>Categoría</th><th>% ganancia</th></tr></thead><tbody>' +
        padres.map(x => fila(x, false) + hijos(x.id).map(h => fila(h, true)).join('')).join('') + '</tbody></table></div>' : '<p class="vacio">No hay categorías.</p>') +
      '<div class="f11-pie"><span></span><button type="button" class="btn btn-principal" data-f11-rguardar>Guardar</button></div>',
      botones: [{ t: 'Cerrar', clase: 'btn-borde' }] });
    {
      f.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-f11-rguardar]')) return;
        const g = { margen_pct: $('#f11rPct', f).value, redondeo: Number($('#f11rRed', f).value), por_categoria: {} };
        if (leerNum(g.margen_pct) === null || g.margen_pct === '') return App.aviso('Escriba un % de ganancia válido.', 'error');
        let mal = false;
        $$('[data-f11-rc]', f).forEach(i => { const v = leerNum(i.value); if (v === null) mal = true; else if (v !== '') g.por_categoria[i.dataset.f11Rc] = v; });
        if (mal) return App.aviso('Hay un % mal escrito.', 'error');
        g.margen_pct = leerNum(g.margen_pct);
        App.cargando('Guardando…');
        try {
          const res = await llamar({ tipo: 'reglas', guardar: g }, 60);
          precios.reglas = res.reglas || g;
          App.aviso('Regla guardada', 'ok', 3);
          const b = $$('button', f).find(x => txt(x.textContent) === 'Cerrar');
          if (b) b.click(); else f.remove();
          if (alGuardar) alGuardar();
        } catch (e) { App.aviso(await errorApi(e), 'error', 8); }
        App.cargando(null);
      });
    }
  }

  // ============================================================
  //  11.1.4 — LA SUCURSAL DE LA TIENDA (solo ADMIN_GENERAL)
  // ============================================================
  async function elegirFuente(actual, alGuardar) {
    if (!esAG()) return;
    const empresas = (await Datos.listar('EMPRESAS', activo)).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const sucs = (await Datos.listar('SUCURSALES', activo)).sort((a, b) => (b.es_central === 'SI') - (a.es_central === 'SI') || txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
    const ops = [];
    empresas.forEach(e => sucs.filter(s => mismo(s.empresa_id, e.id)).forEach(s => ops.push([String(s.id), e.nombre + ' · ' + s.nombre + (s.es_central === 'SI' ? ' (central)' : '')])));
    const f = X.modalAncho({ titulo: 'Sucursal de la tienda', html:
      '<p class="nota" style="margin-top:0">Elija <b>una sola sucursal</b>: de ahí salen <b>todos</b> los precios y costos de la tienda, para que no se mezclen sucursales ni empresas.</p>' +
      '<ul class="nota"><li>Un producto que no esté asignado (o no tenga precio) en esa sucursal <b>no se puede enviar</b> a la tienda.</li>' +
      '<li>El stock de la tienda solo puede salir de la empresa de esa sucursal.</li>' +
      '<li>Solo usted y el Administrador (con permiso) de esa empresa pueden manejar la tienda.</li>' +
      (actual ? '<li>Al cambiarla, los productos que siguen a una sucursal tomarán los precios de la nueva en la próxima actualización (pestaña Precios o el automático de 12 h).</li>' : '') + '</ul>' +
      '<div class="campo"><label for="f11fSuc">Sucursal de la tienda</label>' + lista('f11fSuc', ops, actual ? actual.id : (ops[0] || [''])[0]) + '</div>' +
      '<div class="f11-pie"><span></span><button type="button" class="btn btn-principal" data-f11-fguardar>Guardar</button></div>',
      botones: [{ t: 'Cerrar', clase: 'btn-borde' }] });
    f.addEventListener('click', async ev => {
      if (!ev.target.closest('[data-f11-fguardar]')) return;
      const id = $('#f11fSuc', f).value;
      if (!id) return;
      if (actual && actual.id === id) { const b = $$('button', f).find(x => txt(x.textContent) === 'Cerrar'); if (b) b.click(); return; }
      App.cargando('Guardando…');
      try {
        await llamar({ tipo: 'fuente', sucursal_id: id }, 60);
        precios = null; est.lineas = []; est.pModo.clear();
        App.cargando(null);
        App.aviso('Sucursal de la tienda guardada', 'ok', 3);
        const b = $$('button', f).find(x => txt(x.textContent) === 'Cerrar'); if (b) b.click(); else f.remove();
        if (alGuardar) alGuardar();
      } catch (e) { App.cargando(null); App.aviso(await errorApi(e), 'error', 8); }
    });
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
    let fu = null;
    try { fu = (await llamar({ tipo: 'permiso' }, 60)).fuente || null; } catch (e) { fu = null; }
    const grupos = empresas.filter(e => !fu || mismo(e.id, fu.empresa_id)).map(e => [e, admins.filter(u => mismo(u.empresa_id, e.id))]).filter(g => g[1].length);
    const f = X.modalAncho({ titulo: 'Permiso: tienda virtual', html:
      '<p class="nota" style="margin-top:0">Elija qué <b>Administrador</b> de cada empresa puede enviar productos a la tienda, ocultarlos y mostrarlos. ' +
      '<b>Solo uno por empresa.</b> El cambio se guarda al momento y queda en la auditoría. En el equipo del Administrador se ve en unos minutos.</p>' +
      (fu ? '<p class="nota">La tienda usa los precios de <b>' + esc(fu.empresa + ' · ' + fu.nombre) + '</b>: solo el Administrador de <b>' + esc(fu.empresa) + '</b> puede manejarla.</p>'
        : '<p class="nota"><b>Primero elija la sucursal de la tienda</b> (botón Tienda virtual).</p>') +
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
