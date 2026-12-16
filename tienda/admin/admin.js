/**
 * ============================================================
 *  PANEL DE LA TIENDA (Fase 11.3) — tienda/admin/
 * ============================================================
 *  Habla solo con Tienda.gs (misma dirección que la página: ../js/config.js). Usuarios propios de la tienda.
 *  Pestañas: Promociones · Combos · Productos (destacados y orden) · Apariencia · Usuarios (solo ADMIN) · Mi clave.
 *  La sesión dura 6 horas y se guarda solo en esta pestaña del navegador (sessionStorage).
 * ============================================================
 */
(function () {
  'use strict';
  const VERSION = '11.5.0';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const n0 = v => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const bs = v => 'Bs ' + Number(v || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const SIN_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f3f5"/><path d="M30 66l14-18 10 12 8-9 12 15z" fill="#c5ccd4"/></svg>');
  const img = (u, cls) => '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="' + esc(u || SIN_IMG) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + SIN_IMG + '\'">';
  const API = window.TIENDA && TIENDA.API_URL;
  const K_TOKEN = 'tienda_admin_token';

  let ses = null;           // { token, usuario, nombre, rol }
  let D = null;             // datos del panel
  let pestana = 'promociones';

  // ---------- Servidor ----------
  async function api(accion, datos) {
    if (!API || /PEGUE_AQUI/.test(API)) throw new Error('Falta la dirección de Tienda.gs en js/config.js.');
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ accion: accion, token: ses && ses.token }, datos || {})) });
    const j = await r.json();
    if (!j.ok) {
      if (j.codigo === 'SESION' && accion !== 'login') { salir(true); }
      throw new Error(j.error || 'Error');
    }
    return j;
  }
  let tAviso = null;
  function avisar(t, mal) { const a = $('#aviso'); a.textContent = t; a.classList.toggle('mal', !!mal); a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), mal ? 5000 : 2600); }
  async function ocupado(boton, fn) {
    if (boton) boton.disabled = true;
    try { return await fn(); } catch (e) { avisar(e.message, true); } finally { if (boton) boton.disabled = false; }
  }

  // ---------- Entrar / salir ----------
  function pintarEntrar(msg) {
    $('#app').innerHTML = '<div class="entrar"><form id="fEntrar"><h1>Panel de la tienda</h1><p>Promociones, combos y apariencia de la tienda.</p>' +
      (msg ? '<div class="error">' + esc(msg) + '</div>' : '') +
      '<label class="campo">Usuario<input id="eU" autocomplete="username" required autocapitalize="none"></label>' +
      '<label class="campo">Clave<input id="eC" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn prim" style="width:100%">Entrar</button>' +
      '<p class="nota" style="margin-top:14px">Estos usuarios son solo de la tienda (no son los del sistema). El primero se crea desde la hoja de la tienda: menú Tienda → Crear usuario administrador.</p></form></div>';
    $('#fEntrar').onsubmit = async ev => {
      ev.preventDefault();
      const b = $('button', ev.target);
      await ocupado(b, async () => {
        const r = await api('login', { usuario: $('#eU').value, clave: $('#eC').value });
        ses = { token: r.token, usuario: r.usuario, nombre: r.nombre, rol: r.rol };
        try { sessionStorage.setItem(K_TOKEN, JSON.stringify(ses)); } catch (e) { /* nada */ }
        await cargar();
      });
    };
    setTimeout(() => $('#eU') && $('#eU').focus(), 50);
  }
  async function salir(vencida) {
    if (!vencida && ses) { try { await api('salir'); } catch (e) { /* nada */ } }
    ses = null; D = null;
    try { sessionStorage.removeItem(K_TOKEN); } catch (e) { /* nada */ }
    pintarEntrar(vencida ? 'Su sesión terminó. Vuelva a entrar.' : '');
  }

  async function cargar() {
    D = await api('datos');
    pintar();
  }

  // ---------- Estructura ----------
  const PESTANAS = [['promociones', 'Promociones'], ['combos', 'Combos'], ['publicar', 'Publicar'], ['productos', 'Productos'], ['apariencia', 'Apariencia'], ['meta', 'Catálogo Meta'], ['usuarios', 'Usuarios'], ['cuenta', 'Mi clave']];
  function pintar() {
    const tabs = PESTANAS.filter(t => t[0] !== 'usuarios' || ses.rol === 'ADMIN');
    $('#app').innerHTML = '<header class="cabeza"><div class="cabeza-in"><h1>' + esc(D.config.nombre_tienda || 'Tienda') + ' · panel</h1>' +
      '<small>' + esc(ses.nombre) + (ses.rol === 'ADMIN' ? ' (administrador)' : '') + '</small>' +
      '<a href="../" target="_blank" rel="noopener">Ver la tienda</a><button class="enlace" id="bSalir">Salir</button></div>' +
      '<nav class="tabs" role="tablist">' + tabs.map(t => '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (pestana === t[0]) + '">' + t[1] + '</button>').join('') + '</nav></header>' +
      '<main id="cuerpo"></main>';
    $('#bSalir').onclick = () => salir(false);
    $$('[data-tab]').forEach(b => b.onclick = () => { pestana = b.dataset.tab; pintar(); });
    ({ promociones: pPromos, combos: pCombos, publicar: pPublicar, productos: pProductos, apariencia: pApariencia, meta: pMeta, usuarios: pUsuarios, cuenta: pCuenta }[pestana] || pPromos)();
  }
  const visibles = () => D.productos.filter(p => p.visible);
  const porId = id => D.productos.find(p => p.id === id);
  function panel(titulo, html, alGuardar, textoGuardar) {
    const el = document.createElement('div');
    el.className = 'panel';
    el.innerHTML = '<div role="dialog" aria-label="' + esc(titulo) + '"><h2>' + esc(titulo) + '</h2><form>' + html +
      '<div class="pie"><button type="button" class="btn" data-cerrar>Cancelar</button><button class="btn prim">' + esc(textoGuardar || 'Guardar') + '</button></div></form></div>';
    document.body.appendChild(el);
    const cerrar = () => el.remove();
    el.addEventListener('click', ev => { if (ev.target === el || ev.target.closest('[data-cerrar]')) cerrar(); });
    $('form', el).onsubmit = async ev => {
      ev.preventDefault();
      await ocupado($('.pie .prim', el), async () => { await alGuardar(el); cerrar(); await cargar(); });
    };
    return el;
  }

  // ---------- Fechas ----------
  const aLocal = iso => { if (!iso) return ''; const d = new Date(iso); if (!isFinite(d)) return ''; const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
  const deLocal = v => v ? new Date(v).toISOString() : '';
  const fechaTxt = iso => { const d = new Date(iso); return isFinite(d) && iso ? d.toLocaleString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
  function situacion(x, activo) {
    const ahora = Date.now(), i = x.inicio ? Date.parse(x.inicio) : 0, f = x.fin ? Date.parse(x.fin) : 0;
    if (x.estado !== activo) return '<span class="chip gris">Desactivada</span>';
    if (i && ahora < i) return '<span class="chip poco">Programada</span>';
    if (f && ahora > f) return '<span class="chip no">Vencida</span>';
    if (String(x.cupo) === '0') return '<span class="chip no">Sin cupo</span>';
    return '<span class="chip ok">Vigente</span>';
  }

  // ---------- Fotos ----------
  function achicar(archivo) {
    return new Promise((ok, mal) => {
      if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return mal(new Error('Use una foto JPG, PNG o WEBP.'));
      const lector = new FileReader();
      lector.onerror = () => mal(new Error('No se pudo leer la foto.'));
      lector.onload = () => {
        const im = new Image();
        im.onload = () => {
          const max = 1200, k = Math.min(1, max / Math.max(im.width, im.height));
          const cv = document.createElement('canvas');
          cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          const cx = cv.getContext('2d');
          cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
          cx.drawImage(im, 0, 0, cv.width, cv.height);
          ok(cv.toDataURL('image/jpeg', 0.86).split(',')[1]);
        };
        im.onerror = () => mal(new Error('El archivo no es una imagen válida.'));
        im.src = lector.result;
      };
      lector.readAsDataURL(archivo);
    });
  }
  /** Campo de foto: muestra la actual, botón Subir y enlace. Devuelve el html; conectar con fotoConectar(el, nombre). */
  const fotoCampo = (id, url, etiqueta) => '<div class="campo"><label class="campo" style="margin-bottom:4px">' + esc(etiqueta) + '</label><div class="foto">' + img(url) +
    '<div><input type="file" accept="image/jpeg,image/png,image/webp" id="' + id + 'F" hidden><button type="button" class="btn chico" data-subir="' + id + '">Subir foto</button> ' +
    '<button type="button" class="btn chico peligro" data-quitar-foto="' + id + '">Quitar</button><input type="hidden" id="' + id + '" value="' + esc(url || '') + '"><p class="nota">Se achica sola (máx. 1200 px).</p></div></div></div>';
  function fotoConectar(el, nombre) {
    $$('[data-subir]', el).forEach(b => {
      const id = b.dataset.subir, f = $('#' + id + 'F', el);
      b.onclick = () => f.click();
      f.onchange = async () => {
        if (!f.files[0]) return;
        await ocupado(b, async () => {
          b.textContent = 'Subiendo…';
          const datos = await achicar(f.files[0]);
          const r = await api('subirImagen', { tipo: 'image/jpeg', nombre: nombre(), datos: datos });
          $('#' + id, el).value = r.url;
          $('img', b.closest('.foto')).src = r.url;
          avisar('Foto subida');
        });
        b.textContent = 'Subir foto'; f.value = '';
      };
    });
    $$('[data-quitar-foto]', el).forEach(b => { b.onclick = () => { $('#' + b.dataset.quitarFoto, el).value = ''; $('img', b.closest('.foto')).src = SIN_IMG; }; });
  }

  // ============================================================
  //  PROMOCIONES
  // ============================================================
  const TIPOS = [['PORCENTAJE', '% de descuento'], ['MONTO', 'Bs menos'], ['PRECIO', 'Precio fijo (Bs)']];
  const nuevoPrecio = (p, tipo, v) => { v = n0(v); const n = tipo === 'PORCENTAJE' ? p * (1 - v / 100) : tipo === 'MONTO' ? p - v : v; const r = Math.round(n * 100) / 100; return r > 0 && r < p ? r : null; };
  function pPromos() {
    const l = (D.promociones || []).slice().sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const desc = x => (x.tipo === 'PORCENTAJE' ? x.valor + ' % de descuento' : x.tipo === 'MONTO' ? bs(x.valor) + ' menos' : 'a ' + bs(x.valor)) + ' · ' +
      (x.aplica === 'CATEGORIA' ? 'categoría ' + x.categoria : x.aplica === 'MARCA' ? 'marca ' + x.marca : String(x.productos || '').split(',').filter(Boolean).length + ' producto(s)');
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Promociones</h2><button class="btn prim" id="bNuevaP">Nueva promoción</button></div>' +
      '<p class="nota">El cliente ve el precio anterior tachado y el nuevo, con la fecha de fin. Se activan y se apagan solas por fecha. No se borran: se desactivan.</p>' +
      (!l.length ? '<p class="vacio">Todavía no hay promociones.</p>' : '<div class="lista">' + l.map(x => '<div class="item">' + img(x.imagen || (porId(String(x.productos).split(',')[0]) || {}).img) +
        '<div><b>' + esc(x.nombre) + '</b><small>' + esc(desc(x)) + '</small><small>' + fechaTxt(x.inicio) + ' → ' + fechaTxt(x.fin) + (String(x.cupo) !== '' ? ' · cupo ' + esc(x.cupo) : '') + '</small> ' + situacion(x, 'ACTIVA') + '</div>' +
        '<div class="acc"><button class="btn chico" data-edit-p="' + esc(x.id) + '">Editar</button><button class="btn chico" data-est-p="' + esc(x.id) + '" data-est="' + (x.estado === 'ACTIVA' ? 'INACTIVA' : 'ACTIVA') + '">' +
        (x.estado === 'ACTIVA' ? 'Desactivar' : 'Activar') + '</button></div></div>').join('') + '</div>');
    $('#bNuevaP').onclick = () => formPromo(null);
    $$('[data-edit-p]').forEach(b => b.onclick = () => formPromo(l.find(x => x.id === b.dataset.editP)));
    $$('[data-est-p]').forEach(b => b.onclick = () => ocupado(b, async () => { await api('estadoPromo', { id: b.dataset.estP, estado: b.dataset.est }); avisar('Listo'); await cargar(); }));
  }
  function formPromo(x) {
    const cats = Array.from(new Set(visibles().map(p => p.cat).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const marcas = Array.from(new Set(visibles().map(p => p.m).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const sel = new Set(String(x && x.productos || '').split(',').filter(Boolean));
    const hoy = new Date(); const en7 = new Date(Date.now() + 7 * 86400000);
    const el = panel(x ? 'Editar promoción' : 'Nueva promoción',
      '<label class="campo">Nombre (lo ve el cliente)<input id="pN" required maxlength="80" value="' + esc(x ? x.nombre : '') + '" placeholder="Ej: Navidad en herramientas"></label>' +
      '<div class="fila"><label class="campo">Tipo<select id="pT">' + TIPOS.map(t => '<option value="' + t[0] + '"' + (x && x.tipo === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') + '</select></label>' +
      '<label class="campo">Valor<input id="pV" inputmode="decimal" required value="' + esc(x ? x.valor : '') + '"></label></div>' +
      '<div class="fila"><label class="campo">Desde<input id="pI" type="datetime-local" required value="' + esc(x ? aLocal(x.inicio) : aLocal(hoy.toISOString())) + '"></label>' +
      '<label class="campo">Hasta<input id="pF" type="datetime-local" required value="' + esc(x ? aLocal(x.fin) : aLocal(en7.toISOString())) + '"></label></div>' +
      '<label class="campo">Cupo (opcional: unidades en oferta; 0 = se termina la oferta)<input id="pC" inputmode="numeric" value="' + esc(x ? x.cupo : '') + '"></label>' +
      '<label class="campo">Se aplica a<select id="pA"><option value="PRODUCTOS">Productos que elijo</option><option value="CATEGORIA">Una categoría completa</option><option value="MARCA">Una marca completa</option></select></label>' +
      '<div id="pAP"><input class="campo" id="pB" placeholder="Buscar producto…" style="width:100%;padding:8px;border:1px solid var(--linea);border-radius:6px;margin-bottom:6px"><div class="selector" id="pL"></div></div>' +
      '<label class="campo" id="pAC">Categoría<select id="pCat">' + cats.map(c => '<option' + (x && x.categoria === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label class="campo" id="pAM">Marca<select id="pMar">' + marcas.map(c => '<option' + (x && x.marca === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      fotoCampo('pImg', x ? x.imagen : '', 'Foto de la promoción (opcional)') +
      '<div class="tarjeta"><b>Vista previa</b><div id="pPrev" class="prev"></div></div>',
      async el2 => {
        const aplica = $('#pA', el2).value;
        await api('guardarPromo', { promo: { id: x ? x.id : '', nombre: $('#pN', el2).value, tipo: $('#pT', el2).value, valor: $('#pV', el2).value, aplica: aplica,
          productos: Array.from(sel), categoria: $('#pCat', el2).value, marca: $('#pMar', el2).value,
          inicio: deLocal($('#pI', el2).value), fin: deLocal($('#pF', el2).value), cupo: $('#pC', el2).value, imagen: $('#pImg', el2).value } });
        avisar(x ? 'Promoción guardada' : 'Promoción creada');
      }, x ? 'Guardar' : 'Crear promoción');
    $('#pA', el).value = x ? x.aplica : 'PRODUCTOS';
    const afectados = () => {
      const a = $('#pA', el).value;
      return visibles().filter(p => a === 'CATEGORIA' ? p.cat === $('#pCat', el).value : a === 'MARCA' ? p.m === $('#pMar', el).value : sel.has(p.id));
    };
    const lista = () => {
      const q = norm($('#pB', el).value).split(/\s+/).filter(Boolean);
      const l = visibles().filter(p => q.every(w => norm(p.n + ' ' + p.m + ' ' + p.c).indexOf(w) >= 0))
        .sort((a, b) => (sel.has(b.id) - sel.has(a.id)) || a.n.localeCompare(b.n, 'es')).slice(0, 150);
      $('#pL', el).innerHTML = l.map(p => '<label><input type="checkbox" data-sel="' + esc(p.id) + '"' + (sel.has(p.id) ? ' checked' : '') + '>' + img(p.img) +
        '<span>' + esc(p.n) + '<br><small>' + esc(p.m) + ' · ' + (p.p > 0 ? bs(p.p) : 'sin precio') + '</small></span></label>').join('') || '<p class="vacio" style="padding:10px">Ningún producto coincide.</p>';
    };
    const prev = () => {
      const a = $('#pA', el).value;
      $('#pAP', el).hidden = a !== 'PRODUCTOS'; $('#pAC', el).hidden = a !== 'CATEGORIA'; $('#pAM', el).hidden = a !== 'MARCA';
      const af = afectados();
      const t = $('#pT', el).value, v = $('#pV', el).value;
      const filas = af.slice(0, 40).map(p => { const n = p.p > 0 ? nuevoPrecio(p.p, t, v) : null; return '<div>' + esc(p.n) + ': ' + (n === null ? '<span class="chip gris">no baja el precio</span>' : '<s>' + bs(p.p) + '</s> → <b>' + bs(n) + '</b>') + '</div>'; });
      $('#pPrev', el).innerHTML = af.length ? filas.join('') + (af.length > 40 ? '<p class="nota">y ' + (af.length - 40) + ' más…</p>' : '') : '<p class="nota">Elija productos, una categoría o una marca.</p>';
    };
    el.addEventListener('input', ev => { if (ev.target.id === 'pB') lista(); prev(); });
    el.addEventListener('change', ev => { const c = ev.target.dataset && ev.target.dataset.sel; if (c) { if (ev.target.checked) sel.add(c); else sel.delete(c); } prev(); });
    fotoConectar(el, () => 'promo-' + ($('#pN', el).value || 'oferta'));
    lista(); prev();
  }

  // ============================================================
  //  COMBOS
  // ============================================================
  function pCombos() {
    const l = (D.combos || []).slice().sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const items = x => { try { return JSON.parse(x.items || '[]'); } catch (e) { return []; } };
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Combos</h2><button class="btn prim" id="bNuevoC">Nuevo combo</button></div>' +
      '<p class="nota">Un combo junta varios productos con un precio propio. En la tienda se ve como un producto más, con "por separado" y cuánto ahorra. ' +
      'Si falta stock de uno de sus productos, sale Agotado solo. Las fechas son opcionales.</p>' +
      (!l.length ? '<p class="vacio">Todavía no hay combos.</p>' : '<div class="lista">' + l.map(x => {
        const it = items(x);
        return '<div class="item">' + img(x.imagen || (porId((it[0] || {}).id) || {}).img) + '<div><b>' + esc(x.nombre) + ' · ' + bs(x.precio) + '</b><small>' +
          esc(it.map(i => i.cant + ' × ' + ((porId(i.id) || {}).n || '¿producto quitado?')).join(' + ')) + '</small><small>' +
          (x.inicio || x.fin ? fechaTxt(x.inicio) + ' → ' + fechaTxt(x.fin) : 'Sin fechas') + '</small> ' + situacion(x, 'ACTIVO') + '</div>' +
          '<div class="acc"><button class="btn chico" data-edit-c="' + esc(x.id) + '">Editar</button><button class="btn chico" data-est-c="' + esc(x.id) + '" data-est="' + (x.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO') + '">' +
          (x.estado === 'ACTIVO' ? 'Desactivar' : 'Activar') + '</button></div></div>';
      }).join('') + '</div>');
    $('#bNuevoC').onclick = () => formCombo(null);
    $$('[data-edit-c]').forEach(b => b.onclick = () => formCombo(l.find(x => x.id === b.dataset.editC)));
    $$('[data-est-c]').forEach(b => b.onclick = () => ocupado(b, async () => { await api('estadoCombo', { id: b.dataset.estC, estado: b.dataset.est }); avisar('Listo'); await cargar(); }));
  }
  function formCombo(x) {
    let items = [];
    try { items = x ? JSON.parse(x.items || '[]') : []; } catch (e) { items = []; }
    const el = panel(x ? 'Editar combo' : 'Nuevo combo',
      '<label class="campo">Nombre (lo ve el cliente)<input id="cN" required maxlength="100" value="' + esc(x ? x.nombre : '') + '" placeholder="Ej: Gata 2 Ton + 2 caballetes"></label>' +
      '<label class="campo">Descripción (opcional)<textarea id="cD" maxlength="1000">' + esc(x ? x.descripcion : '') + '</textarea></label>' +
      '<div class="tarjeta"><b>Productos del combo</b><div id="cItems"></div>' +
      '<input id="cB" placeholder="Buscar y agregar producto…" style="width:100%;padding:8px;border:1px solid var(--linea);border-radius:6px;margin-top:8px"><div class="selector" id="cL" hidden></div></div>' +
      '<label class="campo">Precio del combo (Bs)<input id="cP" inputmode="decimal" required value="' + esc(x ? x.precio : '') + '"></label><p class="nota" id="cSep"></p>' +
      '<div class="fila"><label class="campo">Desde (opcional)<input id="cI" type="datetime-local" value="' + esc(x ? aLocal(x.inicio) : '') + '"></label>' +
      '<label class="campo">Hasta (opcional)<input id="cF" type="datetime-local" value="' + esc(x ? aLocal(x.fin) : '') + '"></label></div>' +
      fotoCampo('cImg', x ? x.imagen : '', 'Foto del combo (si no sube una, se usa la del primer producto)'),
      async el2 => {
        await api('guardarCombo', { combo: { id: x ? x.id : '', nombre: $('#cN', el2).value, descripcion: $('#cD', el2).value, precio: $('#cP', el2).value,
          items: items, inicio: deLocal($('#cI', el2).value), fin: deLocal($('#cF', el2).value), imagen: $('#cImg', el2).value } });
        avisar(x ? 'Combo guardado' : 'Combo creado');
      }, x ? 'Guardar' : 'Crear combo');
    const pintarItems = () => {
      $('#cItems', el).innerHTML = items.length ? '<table><tbody>' + items.map((it, i) => { const p = porId(it.id) || {}; return '<tr><td>' + img(p.img) + '</td><td>' + esc(p.n || '¿producto quitado?') +
        '<br><small>' + (p.p > 0 ? bs(p.p) + ' c/u' : 'sin precio') + '</small></td><td><input type="number" min="1" value="' + it.cant + '" data-cant="' + i + '"></td><td><button type="button" class="btn chico peligro" data-q="' + i + '">Quitar</button></td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="nota">Busque y agregue al menos 2 productos.</p>';
      const sep = items.reduce((t, it) => t + n0((porId(it.id) || {}).p) * it.cant, 0);
      const pr = n0($('#cP', el).value);
      $('#cSep', el).innerHTML = sep > 0 ? 'Por separado: <b>' + bs(sep) + '</b>' + (pr > 0 ? (pr < sep ? ' · el cliente ahorra <b>' + bs(sep - pr) + '</b>' : ' · <b style="color:#a3262a">el combo no es más barato que por separado</b>') : '') : '';
    };
    const buscar = () => {
      const q = norm($('#cB', el).value).split(/\s+/).filter(Boolean);
      const L = $('#cL', el);
      if (!q.length) { L.hidden = true; return; }
      const r = visibles().filter(p => q.every(w => norm(p.n + ' ' + p.m + ' ' + p.c).indexOf(w) >= 0)).slice(0, 30);
      L.hidden = false;
      L.innerHTML = r.map(p => '<label data-add="' + esc(p.id) + '">' + img(p.img) + '<span>' + esc(p.n) + '<br><small>' + esc(p.m) + ' · ' + (p.p > 0 ? bs(p.p) : 'sin precio') + '</small></span></label>').join('') || '<p class="vacio" style="padding:10px">Ningún producto coincide.</p>';
    };
    el.addEventListener('input', ev => {
      if (ev.target.id === 'cB') buscar();
      if (ev.target.dataset && ev.target.dataset.cant != null) { items[Number(ev.target.dataset.cant)].cant = Math.max(1, Math.floor(n0(ev.target.value)) || 1); }
      if (ev.target.id === 'cP' || ev.target.dataset.cant != null) pintarItems();
    });
    el.addEventListener('click', ev => {
      const a = ev.target.closest('[data-add]');
      if (a) { ev.preventDefault(); const ya = items.find(i => i.id === a.dataset.add); if (ya) ya.cant++; else items.push({ id: a.dataset.add, cant: 1 }); $('#cB', el).value = ''; $('#cL', el).hidden = true; pintarItems(); }
      const q = ev.target.closest('[data-q]');
      if (q) { items.splice(Number(q.dataset.q), 1); pintarItems(); }
    });
    fotoConectar(el, () => 'combo-' + ($('#cN', el).value || 'combo'));
    pintarItems();
  }

  // ============================================================
  //  PRODUCTOS: destacados y orden
  // ============================================================
  function pProductos() {
    const cambios = new Map();
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Productos</h2><button class="btn prim" id="bGuardarD" disabled>Guardar cambios</button></div>' +
      '<p class="nota">Marque los <b>destacados</b> (salen en su propia sección) y ponga un <b>orden</b> (1, 2, 3… salen primero). Los productos, precios y stock los envía el sistema.</p>' +
      '<input id="dB" placeholder="Buscar…" style="width:100%;max-width:420px;padding:8px;border:1px solid var(--linea);border-radius:6px;margin-bottom:10px"> ' +
      '<label class="check"><input type="checkbox" id="dSolo"> Solo destacados</label><div class="scroll" id="dT"></div>';
    const pintarT = () => {
      const q = norm($('#dB').value).split(/\s+/).filter(Boolean), solo = $('#dSolo').checked;
      const l = D.productos.filter(p => (!solo || p.dest) && q.every(w => norm(p.n + ' ' + p.m + ' ' + p.c).indexOf(w) >= 0))
        .sort((a, b) => (n0(a.ord) || 1e9) - (n0(b.ord) || 1e9) || a.n.localeCompare(b.n, 'es')).slice(0, 300);
      $('#dT').innerHTML = '<table><thead><tr><th></th><th>Producto</th><th>Precio</th><th>Estado</th><th>Destacado</th><th>Orden</th></tr></thead><tbody>' +
        l.map(p => '<tr><td>' + img(p.img) + '</td><td>' + esc(p.n) + '<br><small class="nota">' + esc(p.c) + ' · ' + esc(p.m) + '</small></td><td>' + (p.p > 0 ? bs(p.p) : '—') + '</td>' +
          '<td>' + (p.visible ? '<span class="chip ok">Visible</span>' : '<span class="chip gris">Oculto</span>') + '</td>' +
          '<td><input type="checkbox" data-dest="' + esc(p.id) + '"' + (p.dest ? ' checked' : '') + '></td><td><input type="number" min="1" data-ord="' + esc(p.id) + '" value="' + esc(p.ord) + '"></td></tr>').join('') + '</tbody></table>';
    };
    pintarT();
    $('#dB').oninput = pintarT; $('#dSolo').onchange = pintarT;
    $('#dT').addEventListener('change', ev => {
      const id = ev.target.dataset.dest || ev.target.dataset.ord;
      if (!id) return;
      const p = porId(id);
      if (ev.target.dataset.dest) p.dest = ev.target.checked; else p.ord = ev.target.value;
      cambios.set(id, { id: id, dest: p.dest, ord: p.ord });
      $('#bGuardarD').disabled = false;
    });
    $('#bGuardarD').onclick = ev => ocupado(ev.target, async () => { await api('guardarDestacados', { items: Array.from(cambios.values()) }); cambios.clear(); avisar('Guardado'); await cargar(); });
  }

  // ============================================================
  //  APARIENCIA
  // ============================================================
  const SECC = [['promociones', 'Promociones'], ['combos', 'Combos'], ['destacados', 'Destacados'], ['nuevo_stock', 'Llegó nuevo stock'], ['todos', 'Todos los productos']];
  function pApariencia() {
    const c = D.config;
    let orden = String(c.secciones || '').split(',').map(s => s.trim()).filter(s => SECC.some(x => x[0] === s));
    let fuera = SECC.map(x => x[0]).filter(s => orden.indexOf(s) < 0);
    const campo = (k, t, tipo, extra) => '<label class="campo">' + t + (tipo === 'area' ? '<textarea data-k="' + k + '">' + esc(c[k]) + '</textarea>' :
      '<input data-k="' + k + '" value="' + esc(c[k]) + '"' + (extra || '') + '>') + '</label>';
    const color = (k, t) => '<label class="campo">' + t + '<span style="display:flex;gap:8px"><input type="color" data-color="' + k + '" value="' + esc(/^#[0-9a-f]{6}$/i.test(c[k]) ? c[k] : '#000000') + '" style="width:56px;padding:2px">' +
      '<input data-k="' + k + '" value="' + esc(c[k]) + '" maxlength="7"></span></label>';
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Apariencia</h2><button class="btn prim" id="bGuardarA">Guardar apariencia</button></div><form id="fA">' +
      '<div class="tarjeta"><h3>Tienda</h3>' + campo('nombre_tienda', 'Nombre') + campo('slogan', 'Slogan') + fotoCampo('aLogo', c.logo, 'Logo') + '</div>' +
      '<div class="tarjeta"><h3>Diseño</h3><div class="fila"><label class="campo">Tema<select data-k="tema">' +
      [['clasico', 'Clásico (claro)'], ['moderno', 'Moderno (bordes redondeados)'], ['oscuro', 'Oscuro']].map(t => '<option value="' + t[0] + '"' + (c.tema === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') +
      '</select></label>' + color('color_principal', 'Color principal (barra y botones)') + color('color_secundario', 'Color de resaltado (precios)') + '</div></div>' +
      '<div class="tarjeta"><h3>Portada</h3>' + campo('banner_texto', 'Texto grande (vacío = sin portada)') + fotoCampo('aBanner', c.banner_imagen, 'Imagen de portada (opcional)') + '</div>' +
      '<div class="tarjeta"><h3>Secciones de la portada (en este orden)</h3><ul class="secciones" id="aSec"></ul></div>' +
      '<div class="tarjeta"><h3>Mayoristas y stock</h3>' + campo('texto_mayoristas', 'Aviso para revendedores y negocios', 'area') +
      '<div class="fila">' + campo('mayor_desde', 'Precio por mayor desde (unidades)', '', ' inputmode="numeric"') + campo('pocas_unidades', '"Pocas unidades" con este stock o menos', '', ' inputmode="numeric"') +
      campo('dias_nuevo_stock', 'Días del cartel "Nuevo stock"', '', ' inputmode="numeric"') + '</div></div>' +
      '<div class="tarjeta"><h3>Contacto y pedido</h3><div class="fila">' + campo('whatsapp', 'WhatsApp (con 591, sin + ni espacios)', '', ' inputmode="numeric"') + campo('telefono', 'Teléfono') + '</div>' +
      campo('direccion', 'Dirección') + campo('horario', 'Horario') + campo('mensaje_pedido', 'Primera línea del mensaje del pedido') + '</div>' +
      '<div class="tarjeta"><h3>Enlaces</h3>' + campo('url_tienda', 'Dirección de la tienda (para el catálogo de Meta)', '', ' placeholder="https://usuario.github.io/ferreteria/tienda/" inputmode="url"') +
      '<div class="fila">' + campo('facebook', 'Página de Facebook (opcional)', '', ' placeholder="https://facebook.com/…" inputmode="url"') +
      campo('instagram', 'Instagram (opcional)', '', ' placeholder="https://instagram.com/…" inputmode="url"') + '</div>' +
      '<p class="nota">Facebook e Instagram salen en el pie de la tienda. Déjelos vacíos si todavía no los tiene.</p></div></form>';
    const pintarSec = () => {
      $('#aSec').innerHTML = orden.map((s, i) => '<li><input type="checkbox" checked data-sq="' + s + '"> ' + (SECC.find(x => x[0] === s) || [s, s])[1] +
        ' <button type="button" class="btn chico" data-sub="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btn chico" data-baj="' + i + '"' + (i < orden.length - 1 ? '' : ' disabled') + '>↓</button></li>').join('') +
        fuera.map(s => '<li><input type="checkbox" data-sp="' + s + '"> <span class="nota" style="margin:0">' + (SECC.find(x => x[0] === s) || [s, s])[1] + ' (no se muestra)</span></li>').join('');
    };
    pintarSec();
    $('#aSec').addEventListener('click', ev => {
      const u = ev.target.closest('[data-sub]'), d = ev.target.closest('[data-baj]');
      if (u) { const i = Number(u.dataset.sub); [orden[i - 1], orden[i]] = [orden[i], orden[i - 1]]; pintarSec(); }
      if (d) { const i = Number(d.dataset.baj); [orden[i + 1], orden[i]] = [orden[i], orden[i + 1]]; pintarSec(); }
    });
    $('#aSec').addEventListener('change', ev => {
      const q = ev.target.dataset.sq, p = ev.target.dataset.sp;
      if (q) { orden = orden.filter(s => s !== q); fuera.push(q); }
      if (p) { fuera = fuera.filter(s => s !== p); orden.push(p); }
      pintarSec();
    });
    $('#fA').addEventListener('input', ev => {
      const k = ev.target.dataset.color;
      if (k) $('[data-k="' + k + '"]').value = ev.target.value;
    });
    fotoConectar($('#fA'), () => 'tienda');
    $('#bGuardarA').onclick = ev => ocupado(ev.target, async () => {
      if (!orden.length) throw new Error('Deje al menos una sección visible.');
      const valores = { logo: $('#aLogo').value, banner_imagen: $('#aBanner').value, secciones: orden.join(',') };
      $$('[data-k]').forEach(i => { valores[i.dataset.k] = i.value.trim(); });
      if (!valores.url_tienda && !D.config.url_tienda && location.protocol === 'https:') valores.url_tienda = location.href.replace(/admin\/.*$/, '');
      await api('guardarConfig', { valores: valores });
      avisar('Apariencia guardada. La tienda se actualiza al recargarla.');
      await cargar();
    });
  }

  // ============================================================
  //  PUBLICAR (Fase 11.5): textos con plantillas + imagen con precio
  // ============================================================
  const PLANTILLAS = [
    ['tpl_estado', 'Estado de WhatsApp', 'Corto. *negrita* y ~tachado~ funcionan en WhatsApp.'],
    ['tpl_mensaje', 'Mensaje para clientes', 'Para reenviar por WhatsApp o listas de difusión.'],
    ['tpl_publicacion', 'Publicación en Facebook / grupos', 'Facebook no entiende * ni ~: use texto normal.'],
    ['tpl_marketplace', 'Descripción para Marketplace', 'El título y el precio de Marketplace van aparte.']
  ];
  const MARCADORES = [['nombre', 'nombre del producto o combo'], ['marca', 'marca'], ['precio', 'precio actual (con oferta si hay)'],
    ['normal', 'precio, solo si NO hay oferta'], ['antes', 'precio anterior, solo si hay oferta'], ['oferta', 'nombre de la promoción'],
    ['hasta', 'fecha en que termina la oferta o el combo'], ['descripcion', 'descripción'], ['caracteristicas', 'características (una por línea)'],
    ['usos', 'ideal para'], ['incluye', 'productos del combo'], ['ahorro', 'cuánto ahorra con el combo'], ['codigo', 'código'],
    ['enlace', 'enlace al producto en la tienda'], ['whatsapp', 'enlace de WhatsApp'], ['tienda', 'nombre de la tienda'],
    ['direccion', 'dirección'], ['horario', 'horario']];
  let pubSel = null, pubFiltro = 'todos';
  const fechaCorta = iso => { const d = new Date(iso); return isFinite(d) && iso ? d.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; };
  const ahoraMs = () => Date.now();
  function ofertaDe(p) {
    if (!(p.p > 0)) return null;
    let mejor = null;
    (D.promociones || []).forEach(x => {
      if (x.estado !== 'ACTIVA' || String(x.cupo) === '0') return;
      const i = Date.parse(x.inicio), f = Date.parse(x.fin);
      if (!(i <= ahoraMs() && ahoraMs() <= f)) return;
      const ok = x.aplica === 'CATEGORIA' ? p.cat === x.categoria : x.aplica === 'MARCA' ? p.m === x.marca : String(x.productos || '').split(',').indexOf(p.id) >= 0;
      if (!ok) return;
      const n = nuevoPrecio(p.p, x.tipo, x.valor);
      if (n !== null && (!mejor || n < mejor.n)) mejor = { n: n, x: x };
    });
    return mejor;
  }
  const itemsCombo = x => { try { return JSON.parse(x.items || '[]'); } catch (e) { return []; } };
  const comboVigente = x => x.estado === 'ACTIVO' && (!x.inicio || Date.parse(x.inicio) <= ahoraMs()) && (!x.fin || Date.parse(x.fin) >= ahoraMs());
  /** Valores de los marcadores para lo elegido. */
  function valores(sel) {
    const c = D.config;
    const base = String(c.url_tienda || '');
    const comunes = { whatsapp: c.whatsapp ? 'wa.me/' + c.whatsapp : '', tienda: c.nombre_tienda || '', direccion: c.direccion || '', horario: c.horario || '' };
    if (sel.tipo === 'combo') {
      const x = (D.combos || []).find(y => y.id === sel.id);
      const it = itemsCombo(x).map(i => ({ p: porId(i.id), cant: i.cant })).filter(i => i.p);
      const sep = it.reduce((t, i) => t + n0(i.p.p) * i.cant, 0), pr = n0(x.precio);
      return Object.assign(comunes, { nombre: 'Combo: ' + x.nombre, marca: '', precio: bs(pr), normal: bs(pr), antes: '', oferta: '', hasta: fechaCorta(x.fin),
        descripcion: x.descripcion || '', caracteristicas: '', usos: '', codigo: x.id,
        incluye: it.map(i => i.cant + ' x ' + i.p.n).join(', '), ahorro: sep > pr ? 'Por separado ' + bs(sep) + ': ahorra ' + bs(sep - pr) : '',
        enlace: base ? base + '#p=' + encodeURIComponent(x.id) : '',
        _img: x.imagen || (it[0] ? it[0].p.img : ''), _titulo: 'Combo ' + x.nombre, _num: pr, _cat: 'Combos', _antes: 0, _sep: sep > pr ? sep : 0 });
    }
    const p = porId(sel.id);
    const of = ofertaDe(p);
    const marca = p.m && norm(p.n).indexOf(norm(p.m)) < 0 ? p.m : '';
    const car = String(p.car || '').split(/\r?\n|;/).map(x => x.replace(/^[-•*\s]+/, '').trim()).filter(Boolean);
    return Object.assign(comunes, { nombre: p.n, marca: marca, codigo: p.c,
      precio: p.p > 0 ? bs(of ? of.n : p.p) : 'Precio a consultar', normal: of ? '' : (p.p > 0 ? bs(p.p) : 'Precio a consultar'),
      antes: of ? bs(p.p) : '', oferta: of ? (of.x.nombre || 'Oferta') : '', hasta: of ? fechaCorta(of.x.fin) : '',
      descripcion: p.d || '', caracteristicas: car.map(x => '• ' + x).join('\n'), usos: p.usos || '', incluye: '', ahorro: '',
      enlace: base ? base + '#p=' + encodeURIComponent(p.mid || p.c) : '',
      _img: p.img, _titulo: (p.n + (marca ? ' ' + marca : '')).slice(0, 99), _num: p.p > 0 ? (of ? of.n : p.p) : 0, _cat: p.cat, _antes: of ? p.p : 0, _sep: 0 });
  }
  /** Rellena una plantilla. Una línea con algún marcador vacío se quita. */
  function rellenar(tpl, v) {
    return String(tpl || '').split('\n').filter(l => !(l.match(/\{(\w+)\}/g) || []).some(m => { const k = m.slice(1, -1); return (k in v) && !String(v[k]).trim(); }))
      .map(l => l.replace(/\{(\w+)\}/g, (m, k) => (k in v && k[0] !== '_') ? String(v[k]) : m)).join('\n')
      .replace(/\n{3,}/g, '\n\n').trim();
  }
  function pPublicar() {
    const combos = (D.combos || []).filter(comboVigente);
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Publicar</h2><button class="btn" id="bTpl">Editar plantillas</button></div>' +
      '<p class="nota">Elija un producto o combo: se arman los textos para copiar y la imagen con el precio. Si tiene una oferta vigente, sale el precio anterior tachado.</p>' +
      (!D.config.url_tienda ? '<p class="nota" style="color:#a3262a">Falta la dirección de la tienda (Apariencia → Enlaces): los textos saldrán sin enlace.</p>' : '') +
      '<div class="pub"><div class="pub-lista"><input id="pubB" placeholder="Buscar…" style="width:100%;padding:8px;border:1px solid var(--linea);border-radius:6px">' +
      '<div class="chips-filtro">' + [['todos', 'Todos'], ['oferta', 'Con oferta'], ['combos', 'Combos']].map(f => '<button type="button" class="chip' + (pubFiltro === f[0] ? ' activo' : '') + '" data-pf="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>' +
      '<div class="selector" id="pubL"></div></div><div id="pubR" class="pub-res"><p class="vacio">Elija un producto o combo de la lista.</p></div></div>';
    const lista = () => {
      const q = norm($('#pubB').value).split(/\s+/).filter(Boolean);
      const okQ = t => q.every(w => norm(t).indexOf(w) >= 0);
      let l = [];
      if (pubFiltro !== 'combos') l = visibles().filter(p => (pubFiltro !== 'oferta' || ofertaDe(p)) && okQ(p.n + ' ' + p.m + ' ' + p.c))
        .map(p => { const of = ofertaDe(p); return { tipo: 'producto', id: p.id, n: p.n, img: p.img, sub: (p.p > 0 ? (of ? '<s>' + bs(p.p) + '</s> ' + bs(of.n) : bs(p.p)) : 'sin precio') + (p.disp === 'AGOTADO' ? ' · agotado' : '') }; });
      if (pubFiltro !== 'oferta') l = l.concat(combos.filter(x => okQ(x.nombre + ' combo')).map(x => ({ tipo: 'combo', id: x.id, n: 'Combo: ' + x.nombre, img: x.imagen || ((porId((itemsCombo(x)[0] || {}).id) || {}).img), sub: bs(x.precio) })));
      $('#pubL').innerHTML = l.slice(0, 150).map(x => '<label data-pub="' + x.tipo + '|' + esc(x.id) + '"' + (pubSel && pubSel.id === x.id ? ' class="sel"' : '') + '>' + img(x.img) + '<span>' + esc(x.n) + '<br><small>' + x.sub + '</small></span></label>').join('') ||
        '<p class="vacio" style="padding:10px">' + (pubFiltro === 'oferta' ? 'No hay productos con oferta vigente.' : 'Nada coincide.') + '</p>';
    };
    lista();
    $('#pubB').oninput = lista;
    $$('[data-pf]').forEach(b => b.onclick = () => { pubFiltro = b.dataset.pf; $$('[data-pf]').forEach(c => c.classList.toggle('activo', c === b)); lista(); });
    $('#pubL').addEventListener('click', ev => {
      const l = ev.target.closest('[data-pub]'); if (!l) return;
      const [tipo, id] = l.dataset.pub.split('|');
      pubSel = { tipo: tipo, id: id };
      $$('#pubL [data-pub]').forEach(x => x.classList.toggle('sel', x === l));
      pintarPub();
      if (innerWidth < 760) $('#pubR').scrollIntoView({ behavior: 'smooth' });
    });
    $('#bTpl').onclick = editarPlantillas;
    if (pubSel && (pubSel.tipo === 'combo' ? combos.some(x => x.id === pubSel.id) : porId(pubSel.id))) pintarPub(); else pubSel = null;
  }
  function pintarPub() {
    const v = valores(pubSel), c = D.config;
    const caja = (id, titulo, texto, nota) => '<div class="tarjeta"><div class="pub-cab"><h3>' + esc(titulo) + '</h3><button class="btn chico prim" data-copiar="' + id + '">Copiar</button></div>' +
      (nota ? '<p class="nota">' + nota + '</p>' : '') + '<textarea class="pub-txt" id="' + id + '" readonly rows="' + Math.min(14, Math.max(3, texto.split('\n').length + 1)) + '">' + esc(texto) + '</textarea></div>';
    const campoMk = (id, t, val) => '<div class="mk"><span>' + t + '</span><input id="' + id + '" readonly value="' + esc(val) + '"><button class="btn chico" data-copiar="' + id + '">Copiar</button></div>';
    $('#pubR').innerHTML =
      '<div class="tarjeta"><div class="pub-cab"><h3>Imagen con precio</h3><div class="fila-btn"><button class="btn chico" data-fmt="v">Para estado (vertical)</button><button class="btn chico" data-fmt="c">Cuadrada</button></div></div>' +
      '<div class="pub-img"><canvas id="pubC"></canvas><p class="nota" id="pubCN">Preparando…</p></div>' +
      '<div class="fila-btn"><button class="btn prim" id="bDesc" disabled>Descargar imagen</button><button class="btn" id="bComp" hidden>Compartir</button></div></div>' +
      caja('tEstado', 'Estado de WhatsApp', rellenar(c.tpl_estado, v)) +
      caja('tMensaje', 'Mensaje para clientes', rellenar(c.tpl_mensaje, v)) +
      caja('tPub', 'Publicación en Facebook / grupos', rellenar(c.tpl_publicacion, v)) +
      '<div class="tarjeta"><div class="pub-cab"><h3>Marketplace</h3></div><p class="nota">Copie cada dato en su casilla de Marketplace. Estado: Nuevo.</p>' +
      campoMk('mkT', 'Título', v._titulo) + campoMk('mkP', 'Precio', v._num > 0 ? String(v._num) : '') + campoMk('mkC', 'Categoría (sugerida)', v._cat || 'Herramientas') +
      '<div class="pub-cab" style="margin-top:10px"><b>Descripción</b><button class="btn chico prim" data-copiar="mkD">Copiar</button></div><textarea class="pub-txt" id="mkD" readonly rows="8">' + esc(rellenar(c.tpl_marketplace, v)) + '</textarea></div>';
    $$('#pubR [data-copiar]').forEach(b => b.onclick = () => copiar($('#' + b.dataset.copiar).value, b));
    let fmt = 'v';
    const dibujarYa = () => { $$('#pubR [data-fmt]').forEach(b => b.classList.toggle('prim', b.dataset.fmt === fmt)); dibujar(v, fmt); };
    $$('#pubR [data-fmt]').forEach(b => b.onclick = () => { fmt = b.dataset.fmt; dibujarYa(); });
    dibujarYa();
  }
  function copiar(t, boton) {
    const ok = () => { avisar('Copiado'); if (boton) { const o = boton.textContent; boton.textContent = '✓ Copiado'; setTimeout(() => { boton.textContent = o; }, 1500); } };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, () => viejo());
    else viejo();
    function viejo() { const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (e) { avisar('No se pudo copiar: selecciónelo y copie a mano', true); } a.remove(); }
  }
  function editarPlantillas() {
    const c = D.config;
    const el = panel('Plantillas de los textos',
      '<p class="nota">Escriba el texto con <b>{marcadores}</b>. Si una línea tiene un marcador que en ese producto está vacío (por ejemplo la oferta en un producto sin promoción), esa línea no sale.</p>' +
      '<details class="tarjeta"><summary><b>Marcadores disponibles</b></summary><table><tbody>' + MARCADORES.map(m => '<tr><td><code>{' + m[0] + '}</code></td><td>' + m[1] + '</td></tr>').join('') + '</tbody></table></details>' +
      PLANTILLAS.map(t => '<label class="campo">' + t[1] + ' <small class="nota">' + t[2] + '</small><textarea data-tpl="' + t[0] + '" rows="9" maxlength="3000">' + esc(c[t[0]]) + '</textarea></label>' +
        '<button type="button" class="btn chico" data-restaurar="' + t[0] + '" style="margin:-6px 0 14px">Volver a la plantilla original</button>').join(''),
      async el2 => {
        const valores = {};
        $$('[data-tpl]', el2).forEach(t => { valores[t.dataset.tpl] = t.value; });
        await api('guardarConfig', { valores: valores });
        avisar('Plantillas guardadas');
      }, 'Guardar plantillas');
    el.addEventListener('click', ev => {
      const r = ev.target.closest('[data-restaurar]');
      if (r) { $('[data-tpl="' + r.dataset.restaurar + '"]', el).value = ''; avisar('Al guardar, esa plantilla vuelve a la original'); }
    });
  }

  // ---------- Imagen con precio (lienzo) ----------
  const fotos = new Map();
  function cargarFoto(url) {
    if (!url) return Promise.resolve(null);
    if (fotos.has(url)) return fotos.get(url);
    const desdeDrive = /^https:\/\/(lh3\.googleusercontent\.com\/d\/|drive\.google\.com\/)/.test(url);
    const abrir = src => new Promise((ok, mal) => { const im = new Image(); if (!/^data:/.test(src)) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => mal(new Error('foto')); im.src = src; });
    const pr = (desdeDrive ? api('foto', { url: url }).then(r => abrir('data:' + r.tipo + ';base64,' + r.datos)) : abrir(url)).catch(() => null);
    fotos.set(url, pr);
    return pr;
  }
  function luz(hex) { const n = parseInt(String(hex || '#000000').slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
  function lineas(cx, texto, ancho, max) {
    const pal = String(texto).split(/\s+/), l = []; let a = '';
    pal.forEach(w => { const p = a ? a + ' ' + w : w; if (cx.measureText(p).width > ancho && a) { l.push(a); a = w; } else a = p; });
    if (a) l.push(a);
    if (l.length > max) { l.length = max; while (cx.measureText(l[max - 1] + '…').width > ancho && l[max - 1].length) l[max - 1] = l[max - 1].slice(0, -1); l[max - 1] += '…'; }
    return l;
  }
  function redondo(cx, x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
  let turno = 0;
  async function dibujar(v, fmt) {
    const mio = ++turno;
    const c = D.config, cv = $('#pubC'); if (!cv) return;
    const W = 1080, H = fmt === 'v' ? 1920 : 1080, k = fmt === 'v' ? 1.25 : 0.74;
    $('#bDesc').disabled = true; $('#pubCN').textContent = 'Preparando…';
    try { await Promise.all(['700 80px "Barlow Condensed"', '600 40px "Barlow"'].map(f => document.fonts.load(f))); } catch (e) { /* sin fuentes: usa las del sistema */ }
    const [foto, logo] = await Promise.all([cargarFoto(v._img), cargarFoto(c.logo)]);
    if (mio !== turno) return;
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const c1 = /^#[0-9a-f]{6}$/i.test(c.color_principal) ? c.color_principal : '#0f132e', c2 = /^#[0-9a-f]{6}$/i.test(c.color_secundario) ? c.color_secundario : '#f39c12';
    const t1 = luz(c1) > 0.6 ? '#1d2733' : '#ffffff', t2 = luz(c2) > 0.6 ? '#1d2733' : '#ffffff';
    const TIT = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif', TXT = 'Barlow, Arial, sans-serif';
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, W, H);
    // Cabecera
    const hc = Math.round(190 * k);
    cx.fillStyle = c1; cx.fillRect(0, 0, W, hc);
    let xt = 60;
    if (logo) { const s = hc - 50, r = Math.min(s / logo.width, s / logo.height); cx.drawImage(logo, 60, (hc - logo.height * r) / 2, logo.width * r, logo.height * r); xt = 60 + logo.width * r + 30; }
    cx.fillStyle = t1; cx.textBaseline = 'middle';
    cx.font = '700 ' + Math.round(66 * k) + 'px ' + TIT; cx.fillText(lineas(cx, c.nombre_tienda || 'Tienda', W - xt - 50, 1)[0], xt, hc / 2 - (c.slogan ? 20 * k : 0));
    if (c.slogan) { cx.font = '500 ' + Math.round(32 * k) + 'px ' + TXT; cx.globalAlpha = .85; cx.fillText(lineas(cx, c.slogan, W - xt - 50, 1)[0], xt, hc / 2 + 34 * k); cx.globalAlpha = 1; }
    // Pie
    const hp = Math.round(170 * k);
    cx.fillStyle = c1; cx.fillRect(0, H - hp, W, hp);
    cx.fillStyle = t1; cx.textAlign = 'center';
    const tel = String(c.whatsapp || '').replace(/^591(\d{8})$/, '+591 $1');
    cx.font = '600 ' + Math.round(34 * k) + 'px ' + TXT; cx.fillText('Pedidos por WhatsApp', W / 2, H - hp + hp * 0.32);
    cx.font = '700 ' + Math.round(64 * k) + 'px ' + TIT; cx.fillText(tel, W / 2, H - hp + hp * 0.7);
    cx.textAlign = 'left';
    // Zona de precio y nombre (de abajo hacia arriba)
    const yPrecioBase = H - hp - Math.round(60 * k);
    const hPrecio = Math.round(170 * k);
    cx.font = '700 ' + Math.round(150 * k) + 'px ' + TIT;
    const txtP = v._num > 0 ? bs(v._num) : 'Consulte precio';
    const wP = cx.measureText(txtP).width + 80 * k;
    const xP = (W - wP) / 2, yP = yPrecioBase - hPrecio;
    cx.fillStyle = c2; redondo(cx, xP, yP, wP, hPrecio, 22 * k); cx.fill();
    cx.fillStyle = t2; cx.textAlign = 'center'; cx.fillText(txtP, W / 2, yP + hPrecio / 2 + 6 * k);
    let yArriba = yP - Math.round(24 * k);
    const extra = v._antes > 0 ? 'Antes ' + bs(v._antes) : v._sep > 0 ? 'Por separado ' + bs(v._sep) : '';
    if (extra) {
      cx.font = '600 ' + Math.round(48 * k) + 'px ' + TXT; cx.fillStyle = '#5b6573';
      const tx = extra, w = cx.measureText(tx).width, y = yArriba - 24 * k;
      cx.fillText(tx, W / 2, y);
      const xi = W / 2 - w / 2 + (v._antes > 0 ? cx.measureText('Antes ').width : cx.measureText('Por separado ').width);
      cx.strokeStyle = '#c0392b'; cx.lineWidth = 5 * k; cx.beginPath(); cx.moveTo(xi - 4, y); cx.lineTo(W / 2 + w / 2 + 4, y); cx.stroke();
      yArriba = y - 40 * k;
    }
    cx.font = '700 ' + Math.round(74 * k) + 'px ' + TIT; cx.fillStyle = '#1d2733';
    const ln = lineas(cx, v.nombre, W - 140, 2);
    yArriba -= 50 * k;
    for (let i = ln.length - 1; i >= 0; i--) { cx.fillText(ln[i], W / 2, yArriba); yArriba -= 82 * k; }
    yArriba += 30 * k;
    cx.textAlign = 'left';
    // Foto
    const yF = hc + 40 * k, hF = Math.max(200, yArriba - yF - 10 * k), xF = 60, wF = W - 120;
    cx.fillStyle = '#f2f4f7'; redondo(cx, xF, yF, wF, hF, 28 * k); cx.fill();
    if (foto) { const r = Math.min((wF - 60) / foto.width, (hF - 60) / foto.height); const w = foto.width * r, h = foto.height * r; cx.drawImage(foto, xF + (wF - w) / 2, yF + (hF - h) / 2, w, h); }
    else { cx.fillStyle = '#9aa3ad'; cx.font = '600 ' + Math.round(40 * k) + 'px ' + TXT; cx.textAlign = 'center'; cx.fillText('Sin foto', W / 2, yF + hF / 2); cx.textAlign = 'left'; }
    // Cintas de oferta
    const cinta = (t, x, y, fondo, color) => { cx.font = '700 ' + Math.round(46 * k) + 'px ' + TIT; const w = cx.measureText(t).width + 50 * k, h = 70 * k; cx.fillStyle = fondo; redondo(cx, x, y, w, h, 12 * k); cx.fill(); cx.fillStyle = color; cx.fillText(t, x + 25 * k, y + h / 2 + 3); return w; };
    if (v.oferta) { const w = cinta('OFERTA', xF + 24, yF + 24, '#c0392b', '#ffffff'); if (v.hasta) cinta('Hasta el ' + v.hasta.slice(0, 5), xF + 24 + w + 14, yF + 24, '#1d2733', '#ffffff'); }
    else if (v._sep > 0) { const w = cinta('COMBO', xF + 24, yF + 24, '#c0392b', '#ffffff'); cinta('Ahorra ' + bs(v._sep - v._num), xF + 24 + w + 14, yF + 24, '#1d2733', '#ffffff'); }
    if (mio !== turno) return;
    $('#pubCN').textContent = (fmt === 'v' ? '1080 × 1920 px (estado)' : '1080 × 1080 px') + (foto ? '' : ' · No se pudo cargar la foto');
    const nombreArch = (fmt === 'v' ? 'estado-' : 'post-') + String(v.codigo || 'producto').replace(/[^\w-]+/g, '') + '.jpg';
    cv.toBlob(bl => {
      if (mio !== turno || !bl) return;
      const d = $('#bDesc'); d.disabled = false;
      d.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = nombreArch; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
      const f = new File([bl], nombreArch, { type: 'image/jpeg' });
      const s = $('#bComp');
      s.hidden = !(navigator.canShare && navigator.canShare({ files: [f] }));
      s.onclick = () => navigator.share({ files: [f], text: $('#tEstado') ? $('#tEstado').value : '' }).catch(() => { /* cancelado */ });
    }, 'image/jpeg', 0.9);
  }

  // ============================================================
  //  CATÁLOGO META (WhatsApp Business · Facebook · Instagram)
  // ============================================================
  async function pMeta() {
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Catálogo Meta</h2><button class="btn prim" id="bMetaAct">Actualizar ahora</button></div>' +
      '<p class="nota">La tienda arma sola un documento de Google con sus productos (sin costos ni stock exacto). Meta lo lee y llena el catálogo de ' +
      'WhatsApp Business, Facebook e Instagram. Se publican los productos visibles con stock, los combos y el precio de oferta de las promociones. ' +
      'Los agotados y ocultos quedan escondidos en Meta (no se borran) y vuelven solos cuando hay stock.</p><div id="mEst"><p class="cargando">Cargando…</p></div>';
    const pintarM = r => {
      const i = r.info || {};
      const hora = i.en ? fechaTxt(i.en) : 'todavía no';
      $('#mEst').innerHTML =
        (i.error ? '<div class="tarjeta" style="border-color:#e3a3a5;background:#fdf1f1"><b>No se pudo actualizar.</b><p>' + esc(i.error) + '</p></div>' : '') +
        '<div class="tarjeta"><h3>Estado</h3><p>Última actualización: <b>' + esc(hora) + '</b>' + (i.en ? ' · <span class="chip ok">' + (i.activos || 0) + ' publicados</span> <span class="chip gris">' + (i.archivados || 0) + ' escondidos</span>' : '') + '</p>' +
        '<p>Se actualiza solo cada hora: <b>' + (r.auto ? 'Sí' : 'No') + '</b> ' + (ses.rol === 'ADMIN' ? '<button class="btn chico" id="bMetaAuto">' + (r.auto ? 'Desactivar' : 'Activar') + '</button>' : '') + '</p>' +
        '<p class="nota">Meta vuelve a leer el documento como máximo una vez por hora: los cambios no se ven al instante.</p></div>' +
        (r.url ? '<div class="tarjeta"><h3>Enlace para Commerce Manager</h3><p class="nota">Péguelo en Commerce Manager → Catálogo → Fuentes de datos → Google Sheets. Siga la guía de la Fase 11.4.</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="mUrl" readonly value="' + esc(r.url) + '" style="flex:1;min-width:220px;padding:8px;border:1px solid var(--linea);border-radius:6px">' +
          '<button class="btn" id="bMetaCopiar">Copiar</button><a class="btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">Abrir</a></div></div>' : '') +
        (i.problemas && i.problemas.length ? '<div class="tarjeta"><h3>No se publican (' + i.problemas.length + ')</h3><p class="nota">Corrija esto en el sistema (foto o precio) y vuelva a enviar el producto a la tienda.</p><table><tbody>' +
          i.problemas.map(x => '<tr><td>' + esc(x.n) + '<br><small class="nota">' + esc(x.id) + '</small></td><td>' + esc(x.motivo) + '</td></tr>').join('') + '</tbody></table></div>' : '');
      const c = $('#bMetaCopiar');
      if (c) c.onclick = () => { const u = $('#mUrl'); u.select(); (navigator.clipboard ? navigator.clipboard.writeText(u.value) : Promise.reject()).then(() => avisar('Enlace copiado'), () => { document.execCommand('copy'); avisar('Enlace copiado'); }); };
      const a = $('#bMetaAuto');
      if (a) a.onclick = () => ocupado(a, async () => { pintarM(await api('meta', { tipo: 'auto', activar: !r.auto })); avisar('Listo'); });
    };
    try { pintarM(await api('meta', { tipo: 'estado' })); } catch (e) { $('#mEst').innerHTML = '<p class="vacio">' + esc(e.message) + '</p>'; }
    $('#bMetaAct').onclick = ev => ocupado(ev.target, async () => {
      ev.target.textContent = 'Actualizando…';
      try { const r = await api('meta', { tipo: 'actualizar' }); pintarM(r); avisar(r.info && r.info.error ? 'Revise el aviso' : 'Catálogo actualizado', !!(r.info && r.info.error)); }
      finally { ev.target.textContent = 'Actualizar ahora'; }
    });
  }

  // ============================================================
  //  USUARIOS (solo ADMIN) y MI CLAVE
  // ============================================================
  async function pUsuarios() {
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Usuarios del panel</h2><button class="btn prim" id="bNuevoU">Nuevo usuario</button></div>' +
      '<p class="nota">Los usuarios nuevos pueden manejar promociones, combos, productos destacados y apariencia, pero no usuarios. ' +
      'Los administradores se crean (o recuperan su clave) desde la hoja de la tienda: menú Tienda → Crear usuario administrador.</p><div id="uL"><p class="cargando">Cargando…</p></div>';
    const pintarU = us => {
      $('#uL').innerHTML = '<div class="lista">' + us.map(u => '<div class="item" style="grid-template-columns:1fr auto"><div><b>' + esc(u.nombre) + '</b><small>' + esc(u.usuario) + ' · ' +
        (u.rol === 'ADMIN' ? 'Administrador' : 'Encargado') + '</small> ' + (u.activo ? '<span class="chip ok">Activo</span>' : '<span class="chip gris">Desactivado</span>') + '</div>' +
        '<div class="acc">' + (u.rol !== 'ADMIN' ? '<button class="btn chico" data-uc="' + esc(u.usuario) + '">Cambiar clave</button><button class="btn chico" data-ue="' + esc(u.usuario) + '" data-act="' + (!u.activo) + '">' +
        (u.activo ? 'Desactivar' : 'Activar') + '</button>' : '') + '</div></div>').join('') + '</div>';
    };
    try { pintarU((await api('usuarios', { tipo: 'listar' })).usuarios); } catch (e) { avisar(e.message, true); }
    $('#bNuevoU').onclick = () => panel('Nuevo usuario',
      '<label class="campo">Nombre<input id="nN" required maxlength="60"></label><label class="campo">Usuario (3 a 30 letras o números, sin espacios)<input id="nU" required autocapitalize="none" pattern="[a-zA-Z0-9._-]{3,30}"></label>' +
      '<label class="campo">Clave (mínimo 8 caracteres)<input id="nC" type="password" required minlength="8" autocomplete="new-password"></label>',
      async el => { await api('usuarios', { tipo: 'crear', nombre: $('#nN', el).value, usuario: $('#nU', el).value, clave: $('#nC', el).value }); avisar('Usuario creado'); pestana = 'usuarios'; }, 'Crear usuario');
    $('#uL').addEventListener('click', ev => {
      const c = ev.target.closest('[data-uc]'), e = ev.target.closest('[data-ue]');
      if (c) panel('Nueva clave para ' + c.dataset.uc, '<label class="campo">Clave nueva (mínimo 8 caracteres)<input id="kC" type="password" required minlength="8" autocomplete="new-password"></label>',
        async el => { await api('usuarios', { tipo: 'clave', usuario: c.dataset.uc, clave: $('#kC', el).value }); avisar('Clave cambiada'); }, 'Cambiar clave');
      if (e) ocupado(e, async () => { pintarU((await api('usuarios', { tipo: 'estado', usuario: e.dataset.ue, activo: e.dataset.act === 'true' })).usuarios); avisar('Listo'); });
    });
  }
  function pCuenta() {
    $('#cuerpo').innerHTML = '<div class="tarjeta" style="max-width:420px"><h2 style="margin-bottom:12px">Cambiar mi clave</h2><form id="fK">' +
      '<label class="campo">Clave actual<input id="kA" type="password" required autocomplete="current-password"></label>' +
      '<label class="campo">Clave nueva (mínimo 8 caracteres)<input id="kN" type="password" required minlength="8" autocomplete="new-password"></label>' +
      '<label class="campo">Repita la clave nueva<input id="kR" type="password" required minlength="8" autocomplete="new-password"></label>' +
      '<button class="btn prim">Cambiar clave</button></form></div>';
    $('#fK').onsubmit = ev => { ev.preventDefault(); ocupado($('button', ev.target), async () => {
      if ($('#kN').value !== $('#kR').value) throw new Error('Las claves nuevas no son iguales.');
      await api('miClave', { actual: $('#kA').value, nueva: $('#kN').value });
      ev.target.reset(); avisar('Clave cambiada');
    }); };
  }

  // ---------- Inicio ----------
  (async function inicio() {
    try { ses = JSON.parse(sessionStorage.getItem(K_TOKEN) || 'null'); } catch (e) { ses = null; }
    if (!ses) return pintarEntrar('');
    try { await cargar(); } catch (e) { if (ses) pintarEntrar(e.message); }
  })();
  window.PanelTienda = { VERSION: VERSION };
})();
