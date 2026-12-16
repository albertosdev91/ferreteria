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
  const VERSION = '11.4.0';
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
  const PESTANAS = [['promociones', 'Promociones'], ['combos', 'Combos'], ['productos', 'Productos'], ['apariencia', 'Apariencia'], ['meta', 'Catálogo Meta'], ['usuarios', 'Usuarios'], ['cuenta', 'Mi clave']];
  function pintar() {
    const tabs = PESTANAS.filter(t => t[0] !== 'usuarios' || ses.rol === 'ADMIN');
    $('#app').innerHTML = '<header class="cabeza"><div class="cabeza-in"><h1>' + esc(D.config.nombre_tienda || 'Tienda') + ' · panel</h1>' +
      '<small>' + esc(ses.nombre) + (ses.rol === 'ADMIN' ? ' (administrador)' : '') + '</small>' +
      '<a href="../" target="_blank" rel="noopener">Ver la tienda</a><button class="enlace" id="bSalir">Salir</button></div>' +
      '<nav class="tabs" role="tablist">' + tabs.map(t => '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (pestana === t[0]) + '">' + t[1] + '</button>').join('') + '</nav></header>' +
      '<main id="cuerpo"></main>';
    $('#bSalir').onclick = () => salir(false);
    $$('[data-tab]').forEach(b => b.onclick = () => { pestana = b.dataset.tab; pintar(); });
    ({ promociones: pPromos, combos: pCombos, productos: pProductos, apariencia: pApariencia, meta: pMeta, usuarios: pUsuarios, cuenta: pCuenta }[pestana] || pPromos)();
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
