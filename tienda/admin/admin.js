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
  const VERSION = '11.7.4';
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
  const PESTANAS = [['promociones', 'Promociones'], ['combos', 'Combos'], ['publicar', 'Publicar'], ['catalogo', 'Catálogo PDF'], ['productos', 'Productos'], ['apariencia', 'Apariencia'], ['carruseles', 'Carruseles'], ['temporadas', 'Temporadas'], ['meta', 'Catálogo Meta'], ['usuarios', 'Usuarios'], ['cuenta', 'Mi clave']];
  function pintar() {
    const tabs = PESTANAS.filter(t => t[0] !== 'usuarios' || ses.rol === 'ADMIN');
    const nVenc = { promociones: (D.promociones || []).filter(x => vencidaSinApagar(x, 'ACTIVA')).length, combos: (D.combos || []).filter(x => vencidaSinApagar(x, 'ACTIVO')).length };
    $('#app').innerHTML = '<header class="cabeza"><div class="cabeza-in"><h1>' + esc(D.config.nombre_tienda || 'Tienda') + ' · panel</h1>' +
      '<small>' + esc(ses.nombre) + (ses.rol === 'ADMIN' ? ' (administrador)' : '') + '</small>' +
      '<a href="../" target="_blank" rel="noopener">Ver la tienda</a><button class="enlace" id="bSalir">Salir</button></div>' +
      '<nav class="tabs" role="tablist">' + tabs.map(t => '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (pestana === t[0]) + '">' + t[1] +
      (nVenc[t[0]] ? ' <span class="badge" title="Vencidas que la tienda sigue mostrando">' + nVenc[t[0]] + '</span>' : '') + '</button>').join('') + '</nav></header>' +
      '<main id="cuerpo"></main>';
    $('#bSalir').onclick = () => salir(false);
    $$('[data-tab]').forEach(b => b.onclick = () => { pestana = b.dataset.tab; pintar(); });
    ({ promociones: pPromos, combos: pCombos, publicar: pPublicar, catalogo: pCatalogo, productos: pProductos, apariencia: pApariencia, carruseles: pCarruseles, temporadas: pTemporadas, meta: pMeta, usuarios: pUsuarios, cuenta: pCuenta }[pestana] || pPromos)();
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
    if (f && ahora > f) return '<span class="chip poco">Vencida · la tienda muestra "Consulte oferta"</span>';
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
  const fotoCampo = (id, url, etiqueta, medida) => '<div class="campo"><label class="campo" style="margin-bottom:4px">' + esc(etiqueta) + '</label><div class="foto">' + img(url) +
    '<div><input type="file" accept="image/jpeg,image/png,image/webp" id="' + id + 'F" hidden><button type="button" class="btn chico" data-subir="' + id + '">Subir foto</button> ' +
    '<button type="button" class="btn chico peligro" data-quitar-foto="' + id + '">Quitar</button><input type="hidden" id="' + id + '" value="' + esc(url || '') + '"><p class="nota">' + (medida ? 'Medida recomendada: <b>' + medida + '</b>. ' : '') + 'Se achica sola (máx. 1200 px).</p></div></div></div>';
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
  const TIPOS = [['PORCENTAJE', '% de descuento'], ['MONTO', 'Bs menos'], ['PRECIO', 'Precio fijo (Bs)'],
    ['CAJA', 'Precio de caja cerrada (a todos, aunque lleven 1)'], ['MAYOR', 'Precio por mayor (a todos, aunque lleven 1)'],
    ['EXTRA', 'Otro de sus precios (de lista, con factura…)'], ['MANO', 'Precio a mano por producto (ej. intermedio)'],
    ['CAJA_CERRADA', 'Caja cerrada entera (se vende la caja completa)']];
  const TEXTO_CAJA = 'Caja cerrada de {unidades} unidades: {precio_caja} ({precio_unidad} c/u)';   // 11.7.3: igual que Tienda.gs
  const ICONO_CAJA_SVG = '<svg class="ico-caja" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5l9-4.5 9 4.5v9l-9 4.5-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5"/><path d="M12 12v9"/></svg>';
  /** 11.7.3: precio de la caja con esta oferta (a mano o el del sistema). */
  const precioCajaCon = (p, x) => { const m = n0(preciosMano(x)[p.id]); return Math.round((m > 0 ? m : n0(p.pcj)) * 100) / 100; };
  /** Texto de la caja con sus valores. */
  const textoCajaDe = (t, c, nombre) => String(t || TEXTO_CAJA).replace(/\{(\w+)\}/g, (m, k) => ({ unidades: c.u, precio_caja: bs(c.p), precio_unidad: bs(c.pu), nombre: nombre || '', hasta: c.fin ? fechaCorta(c.fin).slice(0, 5) : '' }[k] != null ?
    String({ unidades: c.u, precio_caja: bs(c.p), precio_unidad: bs(c.pu), nombre: nombre || '', hasta: c.fin ? fechaCorta(c.fin).slice(0, 5) : '' }[k]) : m));
  /** Oferta de caja cerrada VIGENTE de un producto (la más barata por unidad): { p, u, pu, n, fin, t, x } o null. Igual que la página. */
  function cajaDe(p) {
    if (!(p.upc > 1)) return null;
    let mejor = null;
    (D.promociones || []).forEach(x => {
      if (x.tipo !== 'CAJA_CERRADA' || x.estado !== 'ACTIVA' || String(x.cupo) === '0') return;
      if (!(Date.parse(x.inicio) <= Date.now() && Date.now() <= Date.parse(x.fin))) return;
      const ok = x.aplica === 'CATEGORIA' ? p.cat === x.categoria : x.aplica === 'MARCA' ? p.m === x.marca : String(x.productos || '').split(',').indexOf(p.id) >= 0;
      if (!ok) return;
      const pc = precioCajaCon(p, x);
      if (pc > 0 && (!mejor || pc < mejor.p)) mejor = { p: pc, u: p.upc, pu: Math.round(pc / p.upc * 100) / 100, n: x.nombre, fin: x.fin, x: x };
    });
    if (mejor) { mejor.t = textoCajaDe(mejor.x.texto, mejor, p.n); if (n0(p.pcj) > mejor.p) mejor.pa = n0(p.pcj); }   // 11.7.4: caja del sistema tachada
    return mejor;
  }
  /** Sube la foto de la caja cerrada de un producto (queda guardada en el producto, en Drive). */
  function subirFotoCaja(p, listo) {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp';
    i.onchange = () => ocupado(null, async () => {
      if (!i.files[0]) return;
      avisar('Subiendo la foto de la caja…');
      const datos = await achicar(i.files[0]);
      const r = await api('subirImagen', { tipo: 'image/jpeg', nombre: 'caja-' + (p.c || p.id), datos: datos });
      await api('fotoCaja', { id: p.id, url: r.url });
      p.ic = r.url; avisar('Foto de la caja guardada'); if (listo) listo();
    });
    i.click();
  }
  async function quitarFotoCaja(p, listo) {
    if (!confirm('¿Quitar la foto de la caja de "' + p.n + '"?')) return;
    await ocupado(null, async () => { await api('fotoCaja', { id: p.id, url: '' }); p.ic = ''; avisar('Foto quitada'); if (listo) listo(); });
  }
  const CON_VALOR = ['PORCENTAJE', 'MONTO', 'PRECIO'];
  const tiposPrecio = () => leerJSON(D.config.precios_tipos, []).filter(t => t && t.codigo && !/^COMPETENCIA$/i.test(t.codigo));
  const nombreTipoPrecio = c => (tiposPrecio().find(t => t.codigo === c) || { nombre: c }).nombre;
  const preciosMano = x => typeof x.precios === 'object' && x.precios ? x.precios : leerJSON(x.precios, {});
  /** 11.7.1: precio de un producto con la promoción x ({ tipo, valor, precio_ref, precios }). null = no baja el precio. Igual que Tienda.gs. */
  function precioPromo(p, x) {
    const pu = n0(p.p), v = n0(x.valor);
    let n = 0;
    switch (x.tipo) {
      case 'PORCENTAJE': n = pu * (1 - v / 100); break;
      case 'MONTO': n = pu - v; break;
      case 'PRECIO': n = v; break;
      case 'CAJA': n = n0(p.pcu); break;
      case 'MAYOR': n = n0(p.pm); break;
      case 'EXTRA': n = n0((p.ex || {})[x.precio_ref]); break;
      case 'MANO': n = n0(preciosMano(x)[p.id]); break;
    }
    const r = Math.round(n * 100) / 100;
    return r > 0 && r < pu ? r : null;
  }
  const nuevoPrecio = (p, tipo, v) => precioPromo({ p: p }, { tipo: tipo, valor: v });
  /** 11.7.1: promociones y combos cuya fecha ya pasó y siguen activos: la tienda los muestra con "Consulte oferta". */
  const vencidaSinApagar = (x, activo) => x.estado === activo && !!x.fin && Date.parse(x.fin) < Date.now() && String(x.cupo) !== '0';
  function pPromos() {
    const l = (D.promociones || []).slice().sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const desc = x => ({ PORCENTAJE: x.valor + ' % de descuento', MONTO: bs(x.valor) + ' menos', PRECIO: 'a ' + bs(x.valor), CAJA: 'precio de caja cerrada', MAYOR: 'precio por mayor',
      EXTRA: nombreTipoPrecio(x.precio_ref), MANO: 'precios a mano', CAJA_CERRADA: 'caja cerrada entera' }[x.tipo] || x.tipo) + ' · ' +
      (x.aplica === 'CATEGORIA' ? 'categoría ' + x.categoria : x.aplica === 'MARCA' ? 'marca ' + x.marca : String(x.productos || '').split(',').filter(Boolean).length + ' producto(s)');
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Promociones</h2><button class="btn prim" id="bNuevaP">Nueva promoción</button></div>' +
      avisoVencidas(l, 'ACTIVA', 'promoción', 'promociones') +
      '<p class="nota">El cliente ve el precio anterior tachado y el nuevo, con la fecha de fin. Empiezan solas en su fecha. Al terminar la fecha <b>no se apagan solas</b>: ' +
      'la tienda las sigue mostrando con la etiqueta "Consulte oferta" hasta que usted las desactive o les cambie la fecha. No se borran: se desactivan.</p>' +
      (!l.length ? '<p class="vacio">Todavía no hay promociones.</p>' : '<div class="lista">' + l.map(x => '<div class="item">' + img(x.imagen || (porId(String(x.productos).split(',')[0]) || {}).img) +
        '<div><b>' + esc(x.nombre) + '</b><small>' + esc(desc(x)) + '</small><small>' + fechaTxt(x.inicio) + ' → ' + fechaTxt(x.fin) + (String(x.cupo) !== '' ? ' · cupo ' + esc(x.cupo) : '') + '</small> ' + situacion(x, 'ACTIVA') + '</div>' +
        '<div class="acc"><button class="btn chico" data-edit-p="' + esc(x.id) + '">Editar</button><button class="btn chico" data-est-p="' + esc(x.id) + '" data-est="' + (x.estado === 'ACTIVA' ? 'INACTIVA' : 'ACTIVA') + '">' +
        (x.estado === 'ACTIVA' ? 'Desactivar' : 'Activar') + '</button></div></div>').join('') + '</div>');
    $('#bNuevaP').onclick = () => formPromo(null);
    $$('[data-edit-p]').forEach(b => b.onclick = () => formPromo(l.find(x => x.id === b.dataset.editP)));
    $$('[data-est-p]').forEach(b => b.onclick = () => ocupado(b, async () => { await api('estadoPromo', { id: b.dataset.estP, estado: b.dataset.est }); avisar('Listo'); await cargar(); }));
  }
  /** Aviso arriba de la lista: vencidas que la tienda todavía muestra. Los botones Desactivar / Editar son los de cada fila. */
  function avisoVencidas(l, activo, uno, varios) {
    const v = l.filter(x => vencidaSinApagar(x, activo));
    if (!v.length) return '';
    return '<div class="tarjeta aviso-venc"><b>⚠ ' + v.length + ' ' + (v.length === 1 ? uno + ' vencida' : varios + ' vencidas') + ' que la tienda sigue mostrando con "Consulte oferta"</b>' +
      '<p class="nota" style="margin:4px 0 0">' + v.map(x => esc(x.nombre) + ' (terminó el ' + fechaTxt(x.fin) + ')').join(' · ') + '</p>' +
      '<p class="nota" style="margin:4px 0 0">Si ya no va: <b>Desactivar</b>. Si sigue: <b>Editar</b> y cambie la fecha "Hasta".</p></div>';
  }
  function formPromo(x) {
    const cats = Array.from(new Set(visibles().map(p => p.cat).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const marcas = Array.from(new Set(visibles().map(p => p.m).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const sel = new Set(String(x && x.productos || '').split(',').filter(Boolean));
    const hoy = new Date(); const en7 = new Date(Date.now() + 7 * 86400000);
    const el = panel(x ? 'Editar promoción' : 'Nueva promoción',
      '<label class="campo">Nombre (lo ve el cliente)<input id="pN" required maxlength="80" value="' + esc(x ? x.nombre : '') + '" placeholder="Ej: Navidad en herramientas"></label>' +
      '<div class="fila"><label class="campo">Tipo<select id="pT">' + TIPOS.map(t => '<option value="' + t[0] + '"' + (x && x.tipo === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') + '</select></label>' +
      '<label class="campo" id="pVc">Valor<input id="pV" inputmode="decimal" value="' + esc(x ? x.valor : '') + '"></label>' +
      '<label class="campo" id="pRc">Qué precio<select id="pR">' + (tiposPrecio().map(t => '<option value="' + esc(t.codigo) + '"' + (x && x.precio_ref === t.codigo ? ' selected' : '') + '>' + esc(t.nombre) + '</option>').join('') ||
        '<option value="">(todavía no llegaron sus otros precios)</option>') + '</select></label></div>' +
      '<p class="nota" id="pTn"></p>' +
      '<label class="campo" id="pXc">' + ICONO_CAJA_SVG + ' Texto junto al ícono de caja <small class="nota">({unidades}, {precio_caja}, {precio_unidad}, {nombre}, {hasta})</small>' +
      '<input id="pX" maxlength="200" value="' + esc(x && x.texto || '') + '" placeholder="' + esc(TEXTO_CAJA) + '"></label>' +
      '<div class="fila"><label class="campo">Desde<input id="pI" type="datetime-local" required value="' + esc(x ? aLocal(x.inicio) : aLocal(hoy.toISOString())) + '"></label>' +
      '<label class="campo">Hasta<input id="pF" type="datetime-local" required value="' + esc(x ? aLocal(x.fin) : aLocal(en7.toISOString())) + '"></label></div>' +
      '<label class="campo">Cupo (opcional: unidades en oferta; 0 = se termina la oferta)<input id="pC" inputmode="numeric" value="' + esc(x ? x.cupo : '') + '"></label>' +
      '<label class="campo" id="pAc">Se aplica a<select id="pA"><option value="PRODUCTOS">Productos que elijo</option><option value="CATEGORIA">Una categoría completa</option><option value="MARCA">Una marca completa</option></select></label>' +
      '<div id="pAP"><input class="campo" id="pB" placeholder="Buscar producto…" style="width:100%;padding:8px;border:1px solid var(--linea);border-radius:6px;margin-bottom:6px"><div class="selector" id="pL"></div></div>' +
      '<label class="campo" id="pAC">Categoría<select id="pCat">' + cats.map(c => '<option' + (x && x.categoria === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label class="campo" id="pAM">Marca<select id="pMar">' + marcas.map(c => '<option' + (x && x.marca === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      fotoCampo('pImg', x ? x.imagen : '', 'Foto de la promoción (opcional)', '1080 × 1080 px (cuadrada)') +
      '<div class="tarjeta"><b>Vista previa</b>' +
      '<div class="herr-precios" id="pHerr"><label class="campo">Partir del precio<select id="pBase"></select></label>' +
      '<label class="campo">Bajar<span class="color-fila"><input id="pPct" inputmode="decimal" value="0" style="width:70px"> %</span></label>' +
      '<button type="button" class="btn chico prim" id="pLlenar">Poner en todos</button><button type="button" class="btn chico" id="pVaciar">Vaciar</button>' +
      '<p class="nota" style="flex-basis:100%;margin:0">Después puede cambiar cada precio a mano, o tocar uno de los precios del producto para copiarlo.</p></div>' +
      '<div id="pPrev" class="prev"></div></div>',
      async el2 => {
        const aplica = $('#pA', el2).value;
        const tipo = $('#pT', el2).value;
        if (CON_VALOR.indexOf(tipo) >= 0 && !(n0($('#pV', el2).value) > 0)) throw new Error('Escriba el valor de la promoción.');
        const mano = {};
        if (tipo === 'MANO') sel.forEach(id => { if (n0(manos[id]) > 0) mano[id] = n0(manos[id]); });
        if (tipo === 'CAJA_CERRADA') {
          const af = afectados();
          if (!af.some(p => p.upc > 1)) throw new Error('Ninguno de esos productos tiene unidades por caja en el sistema.');
          af.forEach(p => { if (n0(manos[p.id]) > 0) mano[p.id] = n0(manos[p.id]); });
          if (!af.some(p => precioCajaCon(p, { precios: mano }) > 0 && p.upc > 1)) throw new Error('Escriba el precio de la caja (o póngalo en el sistema).');
        }
        await api('guardarPromo', { promo: { id: x ? x.id : '', nombre: $('#pN', el2).value, tipo: tipo, valor: $('#pV', el2).value, aplica: tipo === 'MANO' ? 'PRODUCTOS' : aplica,
          precio_ref: $('#pR', el2).value, precios: mano, texto: $('#pX', el2).value,
          productos: Array.from(sel), categoria: $('#pCat', el2).value, marca: $('#pMar', el2).value,
          inicio: deLocal($('#pI', el2).value), fin: deLocal($('#pF', el2).value), cupo: $('#pC', el2).value, imagen: $('#pImg', el2).value } });
        avisar(x ? 'Promoción guardada' : 'Promoción creada');
      }, x ? 'Guardar' : 'Crear promoción');
    $('#pA', el).value = x ? x.aplica : 'PRODUCTOS';
    const manos = Object.assign({}, x ? preciosMano(x) : {});   // 11.7.1: precios escritos a mano por producto
    const NOTA_TIPO = { CAJA: 'Cada producto se vende al precio de su caja cerrada (por unidad), aunque el cliente lleve 1. Solo los que tienen precio de caja.',
      MAYOR: 'Cada producto se vende a su precio por mayor, aunque el cliente lleve 1. Solo los que tienen precio por mayor.',
      EXTRA: 'Cada producto se vende al precio elegido (el que tiene en el sistema). Solo cuenta si es MÁS BAJO que su precio por unidad.',
      MANO: 'Elija los productos, elija de qué precio parte y cuánto lo baja, y ajuste cada precio a mano. Ej.: un precio intermedio entre mayor y caja.',
      CAJA_CERRADA: 'El cliente compra la caja completa a su precio y ve cuánto sale cada unidad. Elija de qué precio parte y cuánto lo baja (ej. enero: caja 5 % más barata), y ajuste cada caja a mano. ' +
        'Si la caja queda más barata que la del sistema, la tienda muestra la del sistema tachada. La foto de la caja se elige entre las fotos del producto o se sube, y queda guardada en el producto.' };
    // 11.7.4: precios de partida para escribir a mano (MANO = precio por unidad; CAJA_CERRADA = precio de la caja entera)
    const fotosCajaAbiertas = new Set();
    const bases = t => {
      const l = t === 'CAJA_CERRADA' ? [['caja', 'Caja del sistema', 'caja'], ['unidad', 'Unidad × unidades de la caja', 'unidad ×'], ['mayor', 'Mayor × unidades de la caja', 'mayor ×']]
        : [['unidad', 'Precio por unidad', 'unidad'], ['mayor', 'Precio por mayor', 'mayor'], ['caja', 'Caja cerrada (por unidad)', 'caja c/u']];
      return l.concat(tiposPrecio().map(x => ['x:' + x.codigo, x.nombre + (t === 'CAJA_CERRADA' ? ' × unidades de la caja' : ''), x.nombre + (t === 'CAJA_CERRADA' ? ' ×' : '')]));
    };
    const valorBase = (p, k, t) => {
      const caja = t === 'CAJA_CERRADA', u = caja ? (p.upc > 1 ? p.upc : 0) : 1;
      const v = k === 'unidad' ? n0(p.p) * u : k === 'mayor' ? n0(p.pm) * u : k === 'caja' ? (caja ? n0(p.pcj) : n0(p.pcu)) : k.indexOf('x:') === 0 ? n0((p.ex || {})[k.slice(2)]) * u : 0;
      return Math.round(v * 100) / 100;
    };
    const refDe = (p, t) => t === 'CAJA_CERRADA' ? n0(p.pcj) : n0(p.p);
    const dto = (p, t) => {
      const v = n0(manos[p.id]), r = refDe(p, t);
      if (!(v > 0)) return t === 'CAJA_CERRADA' && r > 0 ? 'usa la del sistema' : '';
      if (!(r > 0)) return '';
      return v < r ? '−' + Math.round((1 - v / r) * 1000) / 10 + ' %' : v > r ? 'no baja el precio' : 'igual al normal';
    };
    const botonesPrecio = (p, t) => '<span class="precios-op">' + bases(t).map(b => { const v = valorBase(p, b[0], t); return v > 0 ? '<button type="button" class="chip-precio" data-usar="' + esc(p.id) + '" data-v="' + v + '" title="Copiar este precio">' + esc(b[2]) + ' ' + bs(v) + '</button>' : ''; }).join('') + '</span>';
    const afectados = () => {
      const a = $('#pT', el).value === 'MANO' ? 'PRODUCTOS' : $('#pA', el).value;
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
      $('#pVc', el).hidden = CON_VALOR.indexOf(t) < 0; $('#pRc', el).hidden = t !== 'EXTRA'; $('#pAc', el).hidden = t === 'MANO'; $('#pXc', el).hidden = t !== 'CAJA_CERRADA';
      if (t === 'MANO') { $('#pAP', el).hidden = false; $('#pAC', el).hidden = true; $('#pAM', el).hidden = true; }
      $('#pTn', el).textContent = NOTA_TIPO[t] || '';
      const herr = t === 'MANO' || t === 'CAJA_CERRADA';
      $('#pHerr', el).hidden = !herr || !af.length;
      if (herr) {
        const sb = $('#pBase', el), ant = sb.value, ops = bases(t);
        if (sb.dataset.tipo !== t) { sb.innerHTML = ops.map(b => '<option value="' + esc(b[0]) + '">' + esc(b[1]) + '</option>').join(''); sb.dataset.tipo = t; if (ops.some(b => b[0] === ant)) sb.value = ant; }
      }
      const promo = { tipo: t, valor: v, precio_ref: $('#pR', el).value, precios: manos };
      const ref = p => '<small class="nota">unidad ' + (p.p > 0 ? bs(p.p) : '—') + (p.pm ? ' · mayor ' + bs(p.pm) : '') + (p.pcu ? ' · caja c/u ' + bs(p.pcu) : '') + '</small>';
      const filas = af.slice(0, t === 'MANO' || t === 'CAJA_CERRADA' ? 200 : 40).map(p => {
        if (t === 'CAJA_CERRADA') {
          if (!(p.upc > 1)) return '<div class="mano-fila"><span>' + esc(p.n) + '</span><span class="chip gris">sin unidades por caja: no se muestra</span></div>';
          const pc = precioCajaCon(p, { precios: manos });
          const c = { p: pc, u: p.upc, pu: pc > 0 ? Math.round(pc / p.upc * 100) / 100 : 0, fin: deLocal($('#pF', el).value) };
          const fotos = [p.img].concat(p.imgs || []).filter((u, i, a) => u && a.indexOf(u) === i);
          return '<div class="mano-fila caja-fila">' + (p.ic ? img(p.ic) : '<span class="sin-caja">sin foto de caja</span>') + '<span>' + esc(p.n) + '<br><small class="nota">' + p.upc + ' unidades · caja en el sistema ' + (p.pcj > 0 ? bs(p.pcj) : '—') + '</small>' +
            '<br>' + botonesPrecio(p, t) +
            (pc > 0 ? '<br><small class="caja-prev" data-caja-prev="' + esc(p.id) + '">' + ICONO_CAJA_SVG + ' ' + esc(textoCajaDe($('#pX', el).value, c, p.n)) + '</small>' : '<br><span class="chip gris">escriba el precio de la caja</span>') + '</span>' +
            '<span class="precio-mano"><input inputmode="decimal" data-mano="' + esc(p.id) + '" value="' + esc(manos[p.id] || '') + '" placeholder="' + (p.pcj > 0 ? esc(String(p.pcj)) : 'Bs') + '" aria-label="Precio de la caja de ' + esc(p.n) + '">' +
            '<small class="dto" data-dto="' + esc(p.id) + '">' + esc(dto(p, t)) + '</small></span>' +
            '<span class="fila-btn"><button type="button" class="btn chico" data-foto-caja="' + esc(p.id) + '" aria-expanded="' + fotosCajaAbiertas.has(p.id) + '">Foto de la caja</button></span>' +
            (fotosCajaAbiertas.has(p.id) ? '<div class="pick-caja"><small class="nota">Toque la foto que muestra la caja cerrada (queda guardada en el producto):</small><div class="pick-fotos">' +
              fotos.map(u => '<button type="button" class="pick-foto' + (u === p.ic ? ' activa' : '') + '" data-pick-caja="' + esc(p.id) + '" data-url="' + esc(u) + '" aria-label="Usar esta foto">' + img(u) + '</button>').join('') +
              '<button type="button" class="pick-foto pick-subir" data-subir-caja="' + esc(p.id) + '">+ Subir otra</button>' +
              (p.ic ? '<button type="button" class="btn chico peligro" data-quitar-caja="' + esc(p.id) + '">Quitar foto</button>' : '') + '</div></div>' : '') + '</div>';
        }
        if (t === 'MANO') {
          const n = precioPromo(p, promo);
          return '<div class="mano-fila"><span>' + esc(p.n) + '<br>' + botonesPrecio(p, t) + '</span><span class="precio-mano"><input inputmode="decimal" data-mano="' + esc(p.id) + '" value="' + esc(manos[p.id] || '') + '" placeholder="Bs" aria-label="Precio de ' + esc(p.n) + '">' +
            '<small class="dto" data-dto="' + esc(p.id) + '">' + esc(dto(p, t)) + '</small></span></div>';
        }
        const n = p.p > 0 ? precioPromo(p, promo) : null;
        return '<div>' + esc(p.n) + ': ' + (n === null ? '<span class="chip gris">no baja el precio</span>' : '<s>' + bs(p.p) + '</s> → <b>' + bs(n) + '</b>') + '</div>';
      });
      $('#pPrev', el).innerHTML = af.length ? (t === 'CAJA_CERRADA' ? '<p class="nota">Precio de la caja: vacío = el del sistema.</p>' : '') + filas.join('') + (af.length > filas.length ? '<p class="nota">y ' + (af.length - filas.length) + ' más…</p>' : '') : '<p class="nota">Elija productos, una categoría o una marca.</p>';
    };
    const marcarDto = id => { const d = $('[data-dto="' + id + '"]', el), p = porId(id); if (d && p) d.textContent = dto(p, $('#pT', el).value); };
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-subir-caja]'); if (b) { ev.preventDefault(); subirFotoCaja(porId(b.dataset.subirCaja), prev); return; }
      const u = ev.target.closest('[data-usar]');
      if (u) { manos[u.dataset.usar] = u.dataset.v; const i = $('[data-mano="' + u.dataset.usar + '"]', el); if (i) { i.value = u.dataset.v; i.focus(); i.select(); } marcarDto(u.dataset.usar); return; }
      const f = ev.target.closest('[data-foto-caja]');
      if (f) { const id = f.dataset.fotoCaja; if (fotosCajaAbiertas.has(id)) fotosCajaAbiertas.delete(id); else fotosCajaAbiertas.add(id); prev(); return; }
      const pk = ev.target.closest('[data-pick-caja]');
      if (pk) { const p = porId(pk.dataset.pickCaja); ocupado(null, async () => { await api('fotoCaja', { id: p.id, url: pk.dataset.url }); p.ic = pk.dataset.url; avisar('Foto de la caja guardada'); prev(); }); return; }
      const qc = ev.target.closest('[data-quitar-caja]'); if (qc) { quitarFotoCaja(porId(qc.dataset.quitarCaja), prev); return; }
      if (ev.target.closest('#pLlenar')) {
        const t = $('#pT', el).value, k = $('#pBase', el).value, pct = n0($('#pPct', el).value);
        if (pct < 0 || pct >= 100) { avisar('El % debe estar entre 0 y 99.', true); return; }
        let n = 0;
        afectados().forEach(p => { const v = valorBase(p, k, t); if (v > 0 && (t !== 'CAJA_CERRADA' || p.upc > 1)) { manos[p.id] = String(Math.round(v * (1 - pct / 100) * 100) / 100); n++; } });
        prev(); avisar(n ? 'Precio puesto en ' + n + (n === 1 ? ' producto' : ' productos') + '. Ajuste a mano el que quiera.' : 'Ninguno de esos productos tiene ese precio.', !n); return;
      }
      if (ev.target.closest('#pVaciar')) { afectados().forEach(p => { delete manos[p.id]; }); prev(); }
    });
    el.addEventListener('input', ev => {
      if (ev.target.dataset && ev.target.dataset.mano) { manos[ev.target.dataset.mano] = ev.target.value; marcarDto(ev.target.dataset.mano); return; }   // no se redibuja mientras escribe
      if (ev.target.id === 'pPct') return;
      if (ev.target.id === 'pB') lista(); prev();
    });
    el.addEventListener('change', ev => {
      if (ev.target.matches('textarea, input:not([type]), input[type="text"], input[type="number"]')) return;   // ya se redibujó al escribir (si no, el botón que se toca desaparece)
      const c = ev.target.dataset && ev.target.dataset.sel; if (c) { if (ev.target.checked) sel.add(c); else sel.delete(c); } prev();
    });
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
      'Si falta stock de uno de sus productos, sale Agotado solo. Las fechas son opcionales; al pasar la fecha de fin, el combo sigue con "Consulte oferta" hasta que lo desactive.</p>' +
      avisoVencidas(l, 'ACTIVO', 'combo', 'combos') +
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
      fotoCampo('cImg', x ? x.imagen : '', 'Foto del combo (si no sube una, se usa la del primer producto)', '1080 × 1080 px (cuadrada)'),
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
      '<p class="nota">Marque los <b>destacados</b> (salen en su propia sección) y ponga un <b>orden</b> (1, 2, 3… salen primero). Los productos, precios y stock los envía el sistema. ' +
      'La <b>foto de la caja</b> (solo productos con unidades por caja) se ve en las ofertas de caja cerrada y se guarda al subirla.</p>' +
      '<input id="dB" placeholder="Buscar…" style="width:100%;max-width:420px;padding:8px;border:1px solid var(--linea);border-radius:6px;margin-bottom:10px"> ' +
      '<label class="check"><input type="checkbox" id="dSolo"> Solo destacados</label><div class="scroll" id="dT"></div>';
    const pintarT = () => {
      const q = norm($('#dB').value).split(/\s+/).filter(Boolean), solo = $('#dSolo').checked;
      const l = D.productos.filter(p => (!solo || p.dest) && q.every(w => norm(p.n + ' ' + p.m + ' ' + p.c).indexOf(w) >= 0))
        .sort((a, b) => (n0(a.ord) || 1e9) - (n0(b.ord) || 1e9) || a.n.localeCompare(b.n, 'es')).slice(0, 300);
      $('#dT').innerHTML = '<table><thead><tr><th></th><th>Producto</th><th>Precio</th><th>Estado</th><th>Destacado</th><th>Orden</th><th>Foto de la caja</th></tr></thead><tbody>' +
        l.map(p => '<tr><td>' + img(p.img) + '</td><td>' + esc(p.n) + '<br><small class="nota">' + esc(p.c) + ' · ' + esc(p.m) + '</small></td><td>' + (p.p > 0 ? bs(p.p) : '—') + '</td>' +
          '<td>' + (p.visible ? '<span class="chip ok">Visible</span>' : '<span class="chip gris">Oculto</span>') + '</td>' +
          '<td><input type="checkbox" data-dest="' + esc(p.id) + '"' + (p.dest ? ' checked' : '') + '></td><td><input type="number" min="1" data-ord="' + esc(p.id) + '" value="' + esc(p.ord) + '"></td>' +
          '<td class="celda-caja">' + (p.upc > 1 ? (p.ic ? img(p.ic) : '') + '<button type="button" class="btn chico" data-fcaja="' + esc(p.id) + '">' + (p.ic ? 'Cambiar' : 'Subir') + '</button>' +
            (p.ic ? '<button type="button" class="btn chico peligro" data-fcaja-q="' + esc(p.id) + '">Quitar</button>' : '') : '<small class="nota">sin caja</small>') + '</td></tr>').join('') + '</tbody></table>';
    };
    pintarT();
    $('#dB').oninput = pintarT; $('#dSolo').onchange = pintarT;
    $('#dT').addEventListener('click', ev => {   // 11.7.3: foto de la caja cerrada
      const a = ev.target.closest('[data-fcaja]'), q = ev.target.closest('[data-fcaja-q]');
      if (a) subirFotoCaja(porId(a.dataset.fcaja), pintarT);
      if (q) quitarFotoCaja(porId(q.dataset.fcajaQ), pintarT);
    });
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
  const SECC_BASE = [['promociones', 'Promociones'], ['combos', 'Combos'], ['destacados', 'Destacados'], ['nuevo_stock', 'Llegó nuevo stock'], ['todos', 'Todos los productos']];
  /** 11.7: otros precios (con factura, de lista…) que se ven en la tienda. Los nombres los manda el sistema; competencia nunca llega. */
  function tarjetaOtrosPrecios(c) {
    const tipos = leerJSON(c.precios_tipos, []).filter(t => t && t.codigo && !/^COMPETENCIA$/i.test(t.codigo));
    const marcados = String(c.precios_publicar || '').split(',').map(x => x.trim());
    return '<div class="tarjeta"><h3>Otros precios que se muestran en la tienda</h3>' +
      (tipos.length ? '<p class="nota">Se ven en la ficha del producto (por la unidad y por pieza, si se vende por pieza), solo en los productos que tienen ese precio en el sistema. ' +
        'El precio de adquisición y el de competencia nunca se publican.</p><div class="checks">' +
        tipos.map(t => '<label class="check"><input type="checkbox" data-pp="' + esc(t.codigo) + '"' + (marcados.indexOf(t.codigo) >= 0 ? ' checked' : '') + '> ' + esc(t.nombre) + '</label>').join('') + '</div>'
        : '<p class="nota">Todavía no llegaron los tipos de precio del sistema. Aparecen después del próximo envío de productos (o de la actualización automática de 12 horas).</p>') + '</div>';
  }

  function pApariencia() {
    const c = D.config;
    const SECC = SECC_BASE.concat(leerJSON(c.carruseles, []).map(x => ['carrusel:' + x.id, 'Carrusel: ' + (x.titulo || 'sin título')]));
    let orden = String(c.secciones || '').split(',').map(s => s.trim()).filter(s => SECC.some(x => x[0] === s));
    let fuera = SECC.map(x => x[0]).filter(s => orden.indexOf(s) < 0);
    const campo = (k, t, tipo, extra) => '<label class="campo">' + t + (tipo === 'area' ? '<textarea data-k="' + k + '">' + esc(c[k]) + '</textarea>' :
      '<input data-k="' + k + '" value="' + esc(c[k]) + '"' + (extra || '') + '>') + '</label>';
    const color = (k, t) => '<label class="campo">' + t + '<span style="display:flex;gap:8px"><input type="color" data-color="' + k + '" value="' + esc(/^#[0-9a-f]{6}$/i.test(c[k]) ? c[k] : '#000000') + '" style="width:56px;padding:2px">' +
      '<input data-k="' + k + '" value="' + esc(c[k]) + '" maxlength="7"></span></label>';
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Apariencia</h2><button class="btn prim" id="bGuardarA">Guardar apariencia</button></div><form id="fA">' +
      '<div class="tarjeta"><h3>Tienda</h3>' + campo('nombre_tienda', 'Nombre') + campo('slogan', 'Slogan') + fotoCampo('aLogo', c.logo, 'Logo', '500 × 500 px, PNG con fondo transparente') + '</div>' +
      '<div class="tarjeta"><h3>Diseño</h3><div class="fila"><label class="campo">Tema<select data-k="tema">' +
      [['clasico', 'Clásico (claro)'], ['moderno', 'Moderno (bordes redondeados)'], ['oscuro', 'Oscuro']].map(t => '<option value="' + t[0] + '"' + (c.tema === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') +
      '</select></label>' + color('color_principal', 'Color principal (barra y botones)') + color('color_secundario', 'Color de resaltado (precios)') + '</div></div>' +
      '<div class="tarjeta"><h3>Portada</h3>' + campo('banner_texto', 'Texto grande (vacío = sin portada)') + fotoCampo('aBanner', c.banner_imagen, 'Imagen de portada (opcional)', '1200 × 450 px (horizontal)') + '</div>' +
      '<div class="tarjeta"><h3>Secciones de la portada (en este orden)</h3><ul class="secciones" id="aSec"></ul></div>' +
      '<div class="tarjeta"><h3>Mayoristas y stock</h3>' + campo('texto_mayoristas', 'Aviso para revendedores y negocios', 'area') +
      '<div class="fila">' + campo('mayor_desde', 'Precio por mayor desde (unidades)', '', ' inputmode="numeric"') + campo('pocas_unidades', '"Pocas unidades" con este stock o menos', '', ' inputmode="numeric"') +
      campo('dias_nuevo_stock', 'Días del cartel "Nuevo stock"', '', ' inputmode="numeric"') + '</div></div>' +
      '<div class="tarjeta"><h3>Contacto y pedido</h3><div class="fila">' + campo('whatsapp', 'WhatsApp (con 591, sin + ni espacios)', '', ' inputmode="numeric"') + campo('telefono', 'Teléfono') + '</div>' +
      campo('direccion', 'Dirección') + campo('horario', 'Horario') + campo('mensaje_pedido', 'Primera línea del mensaje del pedido') +
      '<label class="campo">Pedido por WhatsApp (el cliente elige en su carrito)<select data-k="pedido_enlace">' + [['texto_enlace', 'Viene marcado: lista de productos + enlace'], ['solo_enlace', 'Viene marcado: solo el enlace (mensaje corto)'], ['solo_texto', 'Sin enlace: solo la lista (el cliente no elige)']]
        .map(o => '<option value="' + o[0] + '"' + ((c.pedido_enlace || 'texto_enlace') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' +
      '<p class="nota">En su carrito, el cliente elige si manda la lista con el enlace o solo el enlace. El enlace abre la tienda con ese pedido (precios del día) y un botón para cargarlo al carrito.</p></div>' +
      '<div class="tarjeta"><h3>Ficha del producto: precios por mayor y por caja</h3>' +
      '<p class="nota">Textos que ve el cliente al abrir un producto que tiene precio por mayor o por caja. Marcadores: <code>{desde}</code> (unidades para mayor), ' +
      '<code>{unidades_caja}</code>, <code>{nombre}</code>, <code>{codigo}</code>. <code>**así**</code> = negrita. Si deja un campo vacío, vuelve el texto original.</p>' +
      campo('txt_ficha_mayor', 'Línea de precio por mayor') + campo('txt_ficha_caja', 'Línea de caja cerrada') + campo('txt_ficha_negocio', 'Mensaje para negocios') +
      '<div class="fila">' + campo('txt_ficha_boton', 'Texto del botón') + campo('txt_ficha_wa', 'Mensaje que se manda por WhatsApp') + '</div></div>' +
      tarjetaOtrosPrecios(c) +
      '<div class="tarjeta"><h3>Enlaces</h3>' + campo('url_tienda', 'Dirección de la tienda (para el catálogo de Meta)', '', ' placeholder="https://usuario.github.io/ferreteria/tienda/" inputmode="url"') +
      '<div class="fila">' + campo('facebook', 'Página de Facebook (opcional)', '', ' placeholder="https://facebook.com/…" inputmode="url"') +
      campo('instagram', 'Instagram (opcional)', '', ' placeholder="https://instagram.com/…" inputmode="url"') + '</div>' +
      '<p class="nota">Facebook e Instagram salen en el pie de la tienda. Déjelos vacíos si todavía no los tiene.</p></div></form>' +
      '<div class="tarjeta"><h3>Imagen de vista previa (WhatsApp y Facebook)</h3>' +
      '<p class="nota">Es la tarjeta con imagen que aparece cuando alguien pasa el enlace de la tienda (o de un pedido) por WhatsApp o Facebook. ' +
      'Cámbiele los textos y colores aquí (vacío = lo de Apariencia), descárguela y súbala a GitHub como <code>tienda/vista-previa.jpg</code>. ' +
      'Lo que escriba aquí se recuerda en este equipo. WhatsApp puede tardar unos días en mostrar la nueva. Medida: 1200 × 630 px (se arma sola).</p>' +
      '<div class="fila">' + [['titulo', 'Título', c.nombre_tienda], ['frase', 'Frase', c.slogan || 'Herramientas y ferretería · Ofertas y combos'],
        ['boton', 'Texto del recuadro', 'Pedidos por WhatsApp ' + String(c.whatsapp || '').replace(/^591(\d{8})$/, '+591 $1')], ['abajo', 'Línea de abajo', c.direccion || '']]
        .map(o => '<label class="campo">' + o[1] + '<input data-vp="' + o[0] + '" maxlength="80" placeholder="' + esc(o[2]) + '" value="' + esc(vpOpc[o[0]] || '') + '"></label>').join('') + '</div>' +
      '<div class="fila"><label class="campo">Color de fondo<input type="color" data-vp="fondo" value="' + esc(vpOpc.fondo || colores().c1) + '"></label>' +
      '<label class="campo">Color del recuadro y la franja<input type="color" data-vp="acento" value="' + esc(vpOpc.acento || colores().c2) + '"></label>' +
      '<label class="check" style="align-self:end"><input type="checkbox" data-vp="franja"' + (vpOpc.franja === false ? '' : ' checked') + '> Franja diagonal</label>' +
      '<button type="button" class="btn chico" id="bVpReset" style="align-self:end">Volver a lo de Apariencia</button></div>' +
      '<div class="pub-img"><canvas id="vpC" width="1200" height="630"></canvas></div><div class="fila-btn"><button type="button" class="btn prim" id="bVp">Descargar vista-previa.jpg</button></div></div>';
    vistaPrevia($('#vpC'));
    $$('[data-vp]').forEach(i => i.addEventListener('input', () => {
      vpOpc[i.dataset.vp] = i.type === 'checkbox' ? i.checked : i.value;
      try { localStorage.setItem('tienda_vista_previa', JSON.stringify(vpOpc)); } catch (e) { /* sin almacenamiento */ }
      vistaPrevia($('#vpC'));
    }));
    $('#bVpReset').onclick = () => { vpOpc = {}; try { localStorage.removeItem('tienda_vista_previa'); } catch (e) { /* nada */ } pApariencia(); };
    $('#bVp').onclick = () => $('#vpC').toBlob(bl => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'vista-previa.jpg'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }, 'image/jpeg', 0.86);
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
      if ($('[data-pp]')) valores.precios_publicar = $$('[data-pp]:checked').map(i => i.dataset.pp).join(',');   // 11.7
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
    ['desde', 'fecha en que empieza la oferta o el combo'], ['hasta', 'fecha en que termina la oferta o el combo'], ['descripcion', 'descripción'], ['caracteristicas', 'características (una por línea)'],
    ['usos', 'ideal para'], ['incluye', 'productos del combo'], ['ahorro', 'cuánto ahorra con el combo'], ['codigo', 'código'],
    ['enlace', 'enlace al producto en la tienda'], ['whatsapp', 'enlace de WhatsApp'], ['tienda', 'nombre de la tienda'],
    ['direccion', 'dirección'], ['horario', 'horario'], ['telefono', 'número de WhatsApp (+591 …)'], ['slogan', 'slogan de la tienda'],
    ['pieza', 'precio por pieza, solo si se vende por pieza (ej. "Bs 2,00 la pieza")'],
    ['caja', 'texto de la caja cerrada, solo con oferta de caja (ej. "Caja cerrada de 12 unidades: Bs 120,00 (Bs 10,00 c/u)")']];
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
      const ok = x.tipo === 'MANO' ? n0(preciosMano(x)[p.id]) > 0 : x.aplica === 'CATEGORIA' ? p.cat === x.categoria : x.aplica === 'MARCA' ? p.m === x.marca : String(x.productos || '').split(',').indexOf(p.id) >= 0;
      if (!ok) return;
      const n = precioPromo(p, x);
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
    const comunes = { whatsapp: c.whatsapp ? 'wa.me/' + c.whatsapp : '', tienda: c.nombre_tienda || '', direccion: c.direccion || '', horario: c.horario || '',
      slogan: c.slogan || '', telefono: String(c.whatsapp || '').replace(/^591(\d{8})$/, '+591 $1') };
    if (sel.tipo === 'combo') {
      const x = (D.combos || []).find(y => y.id === sel.id);
      const it = itemsCombo(x).map(i => ({ p: porId(i.id), cant: i.cant })).filter(i => i.p);
      const sep = it.reduce((t, i) => t + n0(i.p.p) * i.cant, 0), pr = n0(x.precio);
      return Object.assign(comunes, { nombre: 'Combo: ' + x.nombre, marca: '', precio: bs(pr), normal: bs(pr), antes: '', oferta: '', hasta: fechaCorta(x.fin),
        descripcion: x.descripcion || '', caracteristicas: '', usos: '', codigo: x.id, desde: fechaCorta(x.inicio), _combo: true, _oferta: false, pieza: '', caja: '', _cc: false, _icimg: '',
        incluye: it.map(i => i.cant + ' x ' + i.p.n).join(', '), ahorro: sep > pr ? 'Por separado ' + bs(sep) + ': ahorra ' + bs(sep - pr) : '',
        enlace: base ? base + '#p=' + encodeURIComponent(x.id) : '',
        _img: x.imagen || (it[0] ? it[0].p.img : ''), _titulo: 'Combo ' + x.nombre, _num: pr, _cat: 'Combos', _antes: 0, _sep: sep > pr ? sep : 0 });
    }
    const p = porId(sel.id);
    const of = ofertaDe(p), cc = cajaDe(p);   // 11.7.3: oferta de caja cerrada
    const marca = p.m && norm(p.n).indexOf(norm(p.m)) < 0 ? p.m : '';
    const car = String(p.car || '').split(/\r?\n|;/).map(x => x.replace(/^[-•*\s]+/, '').trim()).filter(Boolean);
    return Object.assign(comunes, { nombre: p.n, marca: marca, codigo: p.c,
      precio: p.p > 0 ? bs(of ? of.n : p.p) : 'Precio a consultar', normal: of ? '' : (p.p > 0 ? bs(p.p) : 'Precio a consultar'),
      antes: of ? bs(p.p) : '', oferta: of ? (of.x.nombre || 'Oferta') : cc ? cc.n : '', hasta: of ? fechaCorta(of.x.fin) : cc ? fechaCorta(cc.fin) : '', desde: of ? fechaCorta(of.x.inicio) : cc ? fechaCorta(cc.x.inicio) : '',
      _combo: false, _oferta: !!(of || cc), caja: cc ? cc.t + (cc.pa ? ' · antes ' + bs(cc.pa) : '') : '', _cc: !!cc, _icimg: cc ? (p.ic || '') : '',
      pieza: p.pz && p.pp > 0 ? bs(of && p.p > 0 ? Math.round(p.pp * of.n / p.p * 100) / 100 : p.pp) + ' la pieza' : '',   // 11.7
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
    const vis = visibles();
    const unicos = l => Array.from(new Set(l.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const cats = unicos(vis.map(p => p.cat)), marcas = unicos(vis.map(p => p.m));
    const usos = unicos([].concat.apply([], vis.map(p => String(p.usos || '').split(',').map(x => x.trim()))));
    const opc = (t, l, v) => '<option value="">' + t + '</option>' + l.map(x => '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Publicar</h2><button class="btn" id="bTpl">Editar plantillas de texto</button></div>' +
      '<p class="nota">Toque un producto para ver sus textos y su imagen, y edite el diseño. Para hacer <b>varios a la vez</b>, márquelos con la casilla: debajo de la imagen aparece "Usar este diseño en los marcados".</p>' +
      (!D.config.url_tienda ? '<p class="nota" style="color:#a3262a">Falta la dirección de la tienda (Apariencia → Enlaces): los textos saldrán sin enlace.</p>' : '') +
      '<div class="pub"><div class="pub-lista"><input id="pubB" placeholder="Buscar…" style="width:100%;padding:8px;border:1px solid var(--linea);border-radius:6px">' +
      '<div class="chips-filtro">' + [['todos', 'Todos'], ['oferta', 'Con oferta'], ['combos', 'Combos']].map(f => '<button type="button" class="chip' + (pubFiltro === f[0] ? ' activo' : '') + '" data-pf="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>' +
      '<div class="pub-filtros"><select id="pfCat" aria-label="Categoría">' + opc('Todas las categorías', cats, pubF.cat) + '</select>' +
      '<select id="pfUso" aria-label="Uso profesional">' + opc('Todos los usos', usos, pubF.uso) + '</select>' +
      '<select id="pfMarca" aria-label="Marca">' + opc('Todas las marcas', marcas, pubF.marca) + '</select></div>' +
      '<div class="pub-marcar"><button type="button" class="btn chico" id="bMarcarT">Marcar todos</button><button type="button" class="btn chico" id="bDesmarcarT">Desmarcar todos</button><span id="pubCuenta"></span></div>' +
      '<div class="selector" id="pubL"></div></div>' +
      '<div id="pubR" class="pub-res"><p class="vacio">Elija un producto o combo de la lista.</p></div></div>';
    let visiblesLista = [];
    const lista = () => {
      const q = norm($('#pubB').value).split(/\s+/).filter(Boolean);
      const okQ = t => q.every(w => norm(t).indexOf(w) >= 0);
      const porFiltros = !!(pubF.cat || pubF.uso || pubF.marca);
      let l = [];
      if (pubFiltro !== 'combos') l = vis.filter(p => (pubFiltro !== 'oferta' || ofertaDe(p)) && okQ(p.n + ' ' + p.m + ' ' + p.c) &&
          (!pubF.cat || p.cat === pubF.cat) && (!pubF.marca || p.m === pubF.marca) &&
          (!pubF.uso || String(p.usos || '').split(',').map(x => x.trim()).indexOf(pubF.uso) >= 0))
        .map(p => { const of = ofertaDe(p); return { tipo: 'producto', id: p.id, n: p.n, img: p.img, sub: (p.p > 0 ? (of ? '<s>' + bs(p.p) + '</s> ' + bs(of.n) : bs(p.p)) : 'sin precio') + (p.disp === 'AGOTADO' ? ' · agotado' : '') }; });
      if (pubFiltro !== 'oferta' && !porFiltros) l = l.concat(combos.filter(x => okQ(x.nombre + ' combo')).map(x => ({ tipo: 'combo', id: x.id, n: 'Combo: ' + x.nombre, img: x.imagen || ((porId((itemsCombo(x)[0] || {}).id) || {}).img), sub: bs(x.precio) })));
      visiblesLista = l;
      $('#pubL').innerHTML = l.slice(0, 300).map(x => { const k = x.tipo + '|' + x.id;
        return '<div class="pub-fila' + (pubSel && pubSel.id === x.id ? ' sel' : '') + '"><input type="checkbox" data-marca="' + esc(k) + '" aria-label="Marcar ' + esc(x.n) + '"' + (pubMarcados.has(k) ? ' checked' : '') + '>' +
          '<button type="button" data-pub="' + esc(k) + '">' + img(x.img) + '<span>' + esc(x.n) + '<br><small>' + x.sub + '</small></span></button></div>'; }).join('') +
        (l.length > 300 ? '<p class="nota" style="padding:8px">Se muestran 300 de ' + l.length + '. Use el buscador o los filtros.</p>' : '') ||
        '<p class="vacio" style="padding:10px">' + (pubFiltro === 'oferta' ? 'No hay productos con oferta vigente.' : 'Nada coincide.') + '</p>';
      cuenta();
    };
    const cuenta = () => {
      $('#pubCuenta').textContent = pubMarcados.size ? pubMarcados.size + ' marcado' + (pubMarcados.size === 1 ? '' : 's') : '';
      if (!pubSel && pubMarcados.size) {
        const [tipo, id] = Array.from(pubMarcados)[0].split('|');
        pubSel = { tipo: tipo, id: id };
        $$('#pubL .pub-fila').forEach(x => x.classList.toggle('sel', !!$('[data-pub="' + tipo + '|' + id + '"]', x)));
        pintarPub();
      } else pintarLote();
    };
    lista();
    $('#pubB').oninput = lista;
    $$('[data-pf]').forEach(b => b.onclick = () => { pubFiltro = b.dataset.pf; $$('[data-pf]').forEach(c => c.classList.toggle('activo', c === b)); lista(); });
    [['pfCat', 'cat'], ['pfUso', 'uso'], ['pfMarca', 'marca']].forEach(f => { $('#' + f[0]).onchange = e => { pubF[f[1]] = e.target.value; lista(); }; });
    $('#bMarcarT').onclick = () => { visiblesLista.forEach(x => pubMarcados.add(x.tipo + '|' + x.id)); lista(); };
    $('#bDesmarcarT').onclick = () => { visiblesLista.forEach(x => pubMarcados.delete(x.tipo + '|' + x.id)); lista(); };
    $('#pubL').addEventListener('change', ev => { const k = ev.target.dataset.marca; if (!k) return; if (ev.target.checked) pubMarcados.add(k); else pubMarcados.delete(k); cuenta(); });
    $('#pubL').addEventListener('click', ev => {
      const l = ev.target.closest('[data-pub]'); if (!l) return;
      const [tipo, id] = l.dataset.pub.split('|');
      pubSel = { tipo: tipo, id: id };
      $$('#pubL .pub-fila').forEach(x => x.classList.toggle('sel', x.contains(l)));
      pintarPub();
      if (innerWidth < 760) $('#pubR').scrollIntoView({ behavior: 'smooth' });
    });
    $('#bTpl').onclick = editarPlantillas;
    if (pubSel && (pubSel.tipo === 'combo' ? combos.some(x => x.id === pubSel.id) : porId(pubSel.id))) pintarPub(); else pubSel = null;
  }
  let pubF = { cat: '', uso: '', marca: '' };
  const pubMarcados = new Set();
  let loteArchivos = null;
  const existe = k => { const [t, id] = k.split('|'); return t === 'combo' ? (D.combos || []).some(x => x.id === id && comboVigente(x)) : !!porId(id); };
  /** Tarjeta "varios a la vez": plantilla + generar + descargar ZIP / compartir. */
  /** Debajo de la imagen: usar ESTE diseño (la plantilla elegida arriba, con su fondo) en todos los marcados. */
  function pintarLote() {
    const box = $('#pubLote'); if (!box) return;
    Array.from(pubMarcados).forEach(k => { if (!existe(k)) pubMarcados.delete(k); });
    if (!pubMarcados.size) { box.hidden = true; loteArchivos = null; return; }
    box.hidden = false;
    const n = pubMarcados.size;
    box.innerHTML = '<b>Usar este diseño en los ' + n + ' marcado' + (n === 1 ? '' : 's') + '</b>' +
      '<p class="nota">Misma plantilla y mismo fondo de arriba; cada imagen lleva la foto, el nombre y el precio de su producto. Cambie el diseño arriba con Editar.</p>' +
      '<div class="fila-btn"><button type="button" class="btn prim" id="bLote"' + (n > 60 ? ' disabled' : '') + '>Generar ' + n + ' imagen' + (n === 1 ? '' : 'es') + '</button>' +
      '<button type="button" class="btn prim" id="bLoteZip" hidden>Descargar todo (ZIP)</button><button type="button" class="btn" id="bLoteComp" hidden>Compartir todas</button></div>' +
      (n > 60 ? '<p class="nota" style="color:#a3262a">Máximo 60 por vez: desmarque algunos.</p>' : '') + '<p class="nota" id="loteEst"></p>';
    $('#bLote').onclick = ev => ocupado(ev.target, generarLote);
    if (loteArchivos && loteArchivos.tpl === tplActual) mostrarSalidaLote(); else loteArchivos = null;
  }
  const aBlob = cv => new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.9));
  async function generarLote() {
    const tpl = plantillaPorId(tplActual) || BASES[0];
    if (necesitaFondo(tpl) && !fondoLocal[tpl.id]) throw new Error('Elija primero la imagen de fondo (arriba, junto a la plantilla).');
    const cv = document.createElement('canvas');
    const claves = Array.from(pubMarcados);
    const archivos = [], textos = [], usados = {};
    for (let i = 0; i < claves.length; i++) {
      $('#loteEst').textContent = 'Generando ' + (i + 1) + ' de ' + claves.length + '…';
      const [tipo, id] = claves[i].split('|');
      const v = valores({ tipo: tipo, id: id });
      await renderPlantilla(cv, tpl, v);
      let nombre = (tpl.fmt === 'v' ? 'estado-' : 'post-') + (String(v.codigo || 'producto').replace(/[^\w-]+/g, '') || 'producto');
      usados[nombre] = (usados[nombre] || 0) + 1; if (usados[nombre] > 1) nombre += '-' + usados[nombre];
      archivos.push({ nombre: nombre + '.jpg', blob: await aBlob(cv) });
      textos.push('=== ' + v.nombre + ' (' + nombre + '.jpg) ===\n' + rellenar(D.config.tpl_estado, v));
    }
    archivos.push({ nombre: 'textos-estados.txt', blob: new Blob(['\ufeff' + textos.join('\n\n') + '\n'], { type: 'text/plain' }) });
    loteArchivos = archivos; loteArchivos.tpl = tpl.id;
    $('#loteEst').textContent = (archivos.length === 2 ? 'Lista 1 imagen' : 'Listas ' + (archivos.length - 1) + ' imágenes') + ' + textos-estados.txt.';
    mostrarSalidaLote();
  }
  function mostrarSalidaLote() {
    if (!loteArchivos || !$('#bLoteZip')) return;
    $('#bLoteZip').hidden = false;
    $('#bLoteZip').onclick = ev => ocupado(ev.target, async () => {
      const zip = await armarZip(loteArchivos);
      const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = 'publicar-' + new Date().toISOString().slice(0, 10) + '.zip';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    });
    const fls = loteArchivos.filter(x => /\.jpg$/.test(x.nombre)).map(x => new File([x.blob], x.nombre, { type: 'image/jpeg' }));
    const s = $('#bLoteComp');
    s.hidden = !(navigator.canShare && navigator.canShare({ files: fls }));
    s.onclick = () => navigator.share({ files: fls }).catch(() => { /* cancelado */ });
  }
  /** ZIP sin compresión (las fotos JPG ya vienen comprimidas). */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function armarZip(lista) {
    const partes = [], central = []; let pos = 0;
    const d = new Date(), hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dia = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of lista) {
      const datos = new Uint8Array(await f.blob.arrayBuffer()), nombre = new TextEncoder().encode(f.nombre), crc = crc32(datos);
      const h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, hora, 2], [12, dia, 2], [14, crc, 4], [18, datos.length, 4], [22, datos.length, 4], [26, nombre.length, 2], [28, 0, 2]]
        .forEach(x => x[2] === 4 ? h.setUint32(x[0], x[1], true) : h.setUint16(x[0], x[1], true));
      partes.push(h, nombre, datos);
      const c = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, hora, 2], [14, dia, 2], [16, crc, 4], [20, datos.length, 4], [24, datos.length, 4], [28, nombre.length, 2],
        [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, pos, 4]].forEach(x => x[2] === 4 ? c.setUint32(x[0], x[1], true) : c.setUint16(x[0], x[1], true));
      central.push(c, nombre);
      pos += 30 + nombre.length + datos.length;
    }
    const tamCentral = central.reduce((t, x) => t + x.byteLength, 0);
    const fin = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, lista.length, 2], [10, lista.length, 2], [12, tamCentral, 4], [16, pos, 4], [20, 0, 2]]
      .forEach(x => x[2] === 4 ? fin.setUint32(x[0], x[1], true) : fin.setUint16(x[0], x[1], true));
    return new Blob(partes.concat(central, [fin]), { type: 'application/zip' });
  }
  // Fondo que no se guarda: la plantilla guarda dónde va cada cosa; la imagen se elige en este equipo y vive solo mientras el panel esté abierto
  const fondoLocal = {};
  const necesitaFondo = tpl => !!(tpl && tpl.fondo && tpl.fondo.tipo === 'imagen' && !/^https:\/\//.test(tpl.fondo.img || ''));
  function elegirFondoLocal(tplId, listo) {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp';
    i.onchange = async () => {
      if (!i.files[0]) return;
      try {
        const im = await prepararImagen(i.files[0], 1920);
        fotos.set(im.dataUrl, new Promise(ok => { const x = new Image(); x.onload = () => ok(x); x.onerror = () => ok(null); x.src = im.dataUrl; }));
        fondoLocal[tplId] = im.dataUrl;
        avisar('Fondo elegido (no se guarda)');
        listo();
      } catch (e) { avisar(e.message, true); }
    };
    i.click();
  }
  function pintarPub() {
    const v = valores(pubSel), c = D.config;
    const caja = (id, titulo, texto, nota) => '<div class="tarjeta"><div class="pub-cab"><h3>' + esc(titulo) + '</h3><button class="btn chico prim" data-copiar="' + id + '">Copiar</button></div>' +
      (nota ? '<p class="nota">' + nota + '</p>' : '') + '<textarea class="pub-txt" id="' + id + '" readonly rows="' + Math.min(14, Math.max(3, texto.split('\n').length + 1)) + '">' + esc(texto) + '</textarea></div>';
    const campoMk = (id, t, val) => '<div class="mk"><span>' + t + '</span><input id="' + id + '" readonly value="' + esc(val) + '"><button class="btn chico" data-copiar="' + id + '">Copiar</button></div>';
    $('#pubR').innerHTML =
      '<div class="tarjeta"><div class="pub-cab"><h3>Imagen con precio</h3><div class="fila-btn"><select id="pubTpl" aria-label="Plantilla"></select>' +
      '<button class="btn chico" id="bTplEd">Editar</button><button class="btn chico" id="bTplNueva">Nueva</button></div></div><div id="pubFondo"></div>' +
      '<div class="pub-img"><canvas id="pubC"></canvas><p class="nota" id="pubCN">Preparando…</p></div>' +
      '<div class="fila-btn"><button class="btn prim" id="bDesc" disabled>Descargar imagen</button><button class="btn" id="bComp" hidden>Compartir</button></div>' +
      '<div id="pubLote" class="pub-lote" hidden></div></div>' +
      caja('tEstado', 'Estado de WhatsApp', rellenar(c.tpl_estado, v)) +
      caja('tMensaje', 'Mensaje para clientes', rellenar(c.tpl_mensaje, v)) +
      caja('tPub', 'Publicación en Facebook / grupos', rellenar(c.tpl_publicacion, v)) +
      '<div class="tarjeta"><div class="pub-cab"><h3>Marketplace</h3></div><p class="nota">Copie cada dato en su casilla de Marketplace. Estado: Nuevo.</p>' +
      campoMk('mkT', 'Título', v._titulo) + campoMk('mkP', 'Precio', v._num > 0 ? String(v._num) : '') + campoMk('mkC', 'Categoría (sugerida)', v._cat || 'Herramientas') +
      '<div class="pub-cab" style="margin-top:10px"><b>Descripción</b><button class="btn chico prim" data-copiar="mkD">Copiar</button></div><textarea class="pub-txt" id="mkD" readonly rows="8">' + esc(rellenar(c.tpl_marketplace, v)) + '</textarea></div>';
    $$('#pubR [data-copiar]').forEach(b => b.onclick = () => copiar($('#' + b.dataset.copiar).value, b));
    tplActual = null;
    imagenPub(v);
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

  // ---------- Imagen con precio: plantillas con capas (11.6) ----------
  //  Una plantilla = { id, nombre, fmt: 'v' (1080×1920) | 'c' (1080×1080), fondo: { tipo, a, b, img }, capas: [...] }
  //  Capa = { t: rect|foto|imagen|logo|nombre|texto|sello|precio|antes, x, y, w, h, ... }. Colores: hex, 'c1'/'c2' (tienda), 't1'/'t2' (texto sobre ellos).
  // Íconos de línea propios (cuadro 24×24). Cada uno: nombre visible + trazos SVG.
  const ICONOS = {
    telefono: ['Teléfono', ['M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2C10.2 21 3 13.8 3 5a2 2 0 0 1 2-2z']],
    chat: ['Mensaje', ['M21 11.5a8.4 8.4 0 0 1-9 8.4 8.8 8.8 0 0 1-4-.9L3 20l1.1-4.4A8.3 8.3 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z', 'M8 10h8', 'M8 13.5h5']],
    ubicacion: ['Ubicación', ['M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z', 'M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z']],
    reloj: ['Horario', ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', 'M12 7v5l3.5 2']],
    camion: ['Envío', ['M2 6h11v10H2z', 'M13 9h4l4 4v3h-8', 'M6.5 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z', 'M17.5 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z']],
    carrito: ['Carrito', ['M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6', 'M10 18.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z', 'M17 18.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z']],
    etiqueta: ['Precio', ['M3 12V4h8l10 10-8 8z', 'M7.5 6.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z']],
    porcentaje: ['Descuento', ['M5 19L19 5', 'M7 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z', 'M17 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z']],
    fuego: ['Oferta', ['M12 22c4 0 7-2.7 7-6.8 0-3.2-2-5.5-3.5-7.2-.3 1.6-1.2 2.8-2.5 3.3C13.5 7.6 11.8 4.4 9 2.5c.2 3-1.6 5.2-3 7.1C4.8 11.2 5 13 5 15.2 5 19.3 8 22 12 22z']],
    estrella: ['Estrella', ['M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z']],
    check: ['Listo', ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', 'M8 12.5l2.7 2.7L16.5 9']],
    regalo: ['Regalo', ['M3 8h18v4H3z', 'M5 12h14v9H5z', 'M12 8v13', 'M12 8C10.5 4.5 7 4.3 7 6.3S9.5 8 12 8c2.5 0 5-.3 5-1.7S13.5 4.5 12 8']],
    caja: ['Caja', ['M3 7.5l9-4.5 9 4.5v9l-9 4.5-9-4.5z', 'M3 7.5l9 4.5 9-4.5', 'M12 12v9']],
    llave: ['Herramienta', ['M14.7 6.3a4 4 0 0 0-5.3 5.3L3 18l3 3 6.4-6.4a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z']],
    martillo: ['Martillo', ['M13 4.5l3-1.5 5 5-1.5 3-1.5-1.5-1.5 1.5-3.5-3.5 1.5-1.5z', 'M12.5 8.5L3.5 17.5a1.4 1.4 0 0 0 0 2l1 1a1.4 1.4 0 0 0 2 0l9-9']],
    casa: ['Tienda', ['M3 10l9-7 9 7v11H3z', 'M9 21v-6h6v6']],
    dinero: ['Dinero', ['M2 6h20v12H2z', 'M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z', 'M5.5 9v6', 'M18.5 9v6']],
    calendario: ['Fecha', ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4']],
    megafono: ['Anuncio', ['M3 10v4h4l8 5V5L7 10z', 'M18 9a4 4 0 0 1 0 6', 'M7 14l1.5 5']],
    corazon: ['Me gusta', ['M12 20s-8-4.8-8-10.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.6C20 15.2 12 20 12 20z']],
    web: ['Página web', ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', 'M3.5 9h17', 'M3.5 15h17', 'M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3z']]
  };
  const misIconos = () => leerJSON(D.config.tpl_iconos, []).filter(i => i && i.id && i.url);
  const miIcono = k => misIconos().find(i => i.id === k);
  const svgIcono = (k, tam) => '<svg viewBox="0 0 24 24" width="' + (tam || 22) + '" height="' + (tam || 22) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONOS[k] || ICONOS.telefono)[1].map(d => '<path d="' + d + '"/>').join('') + '</svg>';
  const TIPOS_CAPA = { texto: 'Texto', sello: 'Sello / cinta', icono: 'Ícono', rect: 'Rectángulo', imagen: 'Imagen subida', foto: 'Foto del producto', nombre: 'Nombre del producto',
    precio: 'Precio', antes: 'Antes / por separado', logo: 'Logo de la tienda', caja: 'Caja cerrada (ícono + texto)', fotocaja: 'Foto de la caja' };
  const MOSTRAR = [['siempre', 'Siempre'], ['oferta', 'Solo con oferta'], ['sin_oferta', 'Solo sin oferta'], ['combo', 'Solo combos'], ['no_combo', 'Solo productos'], ['caja', 'Solo con oferta de caja cerrada']];
  const T = (o) => Object.assign({ vis: true, mostrar: 'siempre' }, o);
  const BASES = [
    { id: 'base-clasica-v', base: true, nombre: 'Clásica (estado)', fmt: 'v', fondo: { tipo: 'color', a: '#ffffff', b: '#eeeeee', img: '' }, capas: [
      T({ t: 'rect', x: 0, y: 0, w: 1080, h: 240, fondo: 'c1', radio: 0, op: 1 }),
      T({ t: 'logo', x: 50, y: 40, w: 160, h: 160 }),
      T({ t: 'texto', txt: '{tienda}', x: 240, y: 45, w: 800, h: 95, tam: 80, color: 't1', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'texto', txt: '{slogan}', x: 240, y: 140, w: 800, h: 55, tam: 40, color: 't1', peso: 500, fuente: 'txt', al: 'left' }),
      T({ t: 'foto', x: 60, y: 290, w: 960, h: 880, fondo: '#f2f4f7', radio: 30, ajuste: 'contener' }),
      T({ t: 'sello', txt: 'OFERTA', mostrar: 'oferta', x: 90, y: 320, w: 260, h: 80, tam: 54, fondo: '#c0392b', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'sello', txt: 'Hasta el {hasta}', x: 370, y: 320, w: 420, h: 80, tam: 46, fondo: '#1d2733', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'sello', txt: 'COMBO', mostrar: 'combo', x: 90, y: 320, w: 260, h: 80, tam: 54, fondo: '#c0392b', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'fotocaja', mostrar: 'caja', x: 780, y: 440, w: 220, h: 220, fondo: '#ffffff', radio: 20, ajuste: 'contener' }),
      T({ t: 'caja', mostrar: 'caja', x: 80, y: 1072, w: 920, h: 84, tam: 40, fondo: 'c1', color: 't1', peso: 700, fuente: 'tit', al: 'left', radio: 18 }),
      T({ t: 'nombre', x: 60, y: 1195, w: 960, h: 205, tam: 92, color: '#1d2733', peso: 700, fuente: 'tit', al: 'center' }),
      T({ t: 'antes', x: 60, y: 1410, w: 960, h: 70, tam: 56, color: '#5b6573', peso: 600, fuente: 'txt', al: 'center' }),
      T({ t: 'precio', x: 170, y: 1490, w: 740, h: 190, fondo: 'c2', color: 't2', radio: 26 }),
      T({ t: 'rect', x: 0, y: 1720, w: 1080, h: 200, fondo: 'c1', radio: 0, op: 1 }),
      T({ t: 'texto', txt: 'Pedidos por WhatsApp', x: 0, y: 1732, w: 1080, h: 60, tam: 42, color: 't1', peso: 600, fuente: 'txt', al: 'center' }),
      T({ t: 'texto', txt: '{telefono}', x: 0, y: 1795, w: 1080, h: 105, tam: 84, color: 't1', peso: 700, fuente: 'tit', al: 'center' })] },
    { id: 'base-clasica-c', base: true, nombre: 'Clásica (cuadrada)', fmt: 'c', fondo: { tipo: 'color', a: '#ffffff', b: '#eeeeee', img: '' }, capas: [
      T({ t: 'rect', x: 0, y: 0, w: 1080, h: 150, fondo: 'c1', radio: 0, op: 1 }),
      T({ t: 'logo', x: 40, y: 25, w: 100, h: 100 }),
      T({ t: 'texto', txt: '{tienda}', x: 160, y: 22, w: 880, h: 72, tam: 60, color: 't1', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'texto', txt: '{slogan}', x: 160, y: 94, w: 880, h: 40, tam: 30, color: 't1', peso: 500, fuente: 'txt', al: 'left' }),
      T({ t: 'foto', x: 60, y: 180, w: 960, h: 500, fondo: '#f2f4f7', radio: 24, ajuste: 'contener' }),
      T({ t: 'sello', txt: 'OFERTA', mostrar: 'oferta', x: 85, y: 200, w: 220, h: 64, tam: 44, fondo: '#c0392b', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'sello', txt: 'Hasta el {hasta}', x: 320, y: 200, w: 360, h: 64, tam: 38, fondo: '#1d2733', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'sello', txt: 'COMBO', mostrar: 'combo', x: 85, y: 200, w: 220, h: 64, tam: 44, fondo: '#c0392b', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'fotocaja', mostrar: 'caja', x: 840, y: 280, w: 160, h: 160, fondo: '#ffffff', radio: 16, ajuste: 'contener' }),
      T({ t: 'caja', mostrar: 'caja', x: 80, y: 602, w: 920, h: 66, tam: 34, fondo: 'c1', color: 't1', peso: 700, fuente: 'tit', al: 'left', radio: 14 }),
      T({ t: 'nombre', x: 60, y: 695, w: 960, h: 95, tam: 66, color: '#1d2733', peso: 700, fuente: 'tit', al: 'center' }),
      T({ t: 'antes', x: 60, y: 792, w: 960, h: 50, tam: 40, color: '#5b6573', peso: 600, fuente: 'txt', al: 'center' }),
      T({ t: 'precio', x: 230, y: 848, w: 620, h: 120, fondo: 'c2', color: 't2', radio: 20 }),
      T({ t: 'rect', x: 0, y: 985, w: 1080, h: 95, fondo: 'c1', radio: 0, op: 1 }),
      T({ t: 'texto', txt: 'Pedidos por WhatsApp {telefono}', x: 0, y: 995, w: 1080, h: 75, tam: 50, color: 't1', peso: 700, fuente: 'tit', al: 'center' })] },
    { id: 'base-foto-v', base: true, nombre: 'Foto grande (estado)', fmt: 'v', fondo: { tipo: 'color', a: '#111111', b: '#000000', img: '' }, capas: [
      T({ t: 'foto', x: 0, y: 0, w: 1080, h: 1920, fondo: '#ffffff', radio: 0, ajuste: 'cubrir' }),
      T({ t: 'rect', x: 0, y: 1230, w: 1080, h: 690, fondo: '#000000', radio: 0, op: 0.75 }),
      T({ t: 'logo', x: 860, y: 60, w: 170, h: 170 }),
      T({ t: 'sello', txt: 'OFERTA', mostrar: 'oferta', x: 60, y: 80, w: 300, h: 96, tam: 66, fondo: '#c0392b', color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'sello', txt: 'Válido del {desde} al {hasta}', x: 60, y: 190, w: 760, h: 76, tam: 44, fondo: '#ffffff', color: '#1d2733', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'fotocaja', mostrar: 'caja', x: 840, y: 280, w: 190, h: 190, fondo: '#ffffff', radio: 18, ajuste: 'contener' }),
      T({ t: 'caja', mostrar: 'caja', x: 60, y: 1140, w: 960, h: 76, tam: 40, fondo: 'c2', color: 't2', peso: 700, fuente: 'tit', al: 'left', radio: 16 }),
      T({ t: 'nombre', x: 60, y: 1270, w: 960, h: 215, tam: 98, color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'antes', x: 60, y: 1495, w: 960, h: 70, tam: 54, color: '#d5d9de', peso: 600, fuente: 'txt', al: 'left' }),
      T({ t: 'precio', x: 60, y: 1575, w: 640, h: 180, fondo: 'c2', color: 't2', radio: 24 }),
      T({ t: 'texto', txt: 'WhatsApp {telefono}', x: 60, y: 1790, w: 960, h: 80, tam: 54, color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' })] },
    { id: 'base-precio-c', base: true, nombre: 'Precio arriba (cuadrada)', fmt: 'c', fondo: { tipo: 'degradado', a: 'c1', b: '#111827', img: '' }, capas: [
      T({ t: 'precio', x: 60, y: 60, w: 520, h: 160, fondo: 'c2', color: 't2', radio: 20 }),
      T({ t: 'antes', x: 60, y: 232, w: 520, h: 56, tam: 42, color: '#e5e7eb', peso: 600, fuente: 'txt', al: 'left' }),
      T({ t: 'nombre', x: 60, y: 310, w: 500, h: 330, tam: 76, color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'texto', txt: 'Hasta el {hasta}', x: 60, y: 660, w: 500, h: 60, tam: 44, color: 'c2', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'foto', x: 600, y: 60, w: 420, h: 760, fondo: '#ffffff', radio: 28, ajuste: 'contener' }),
      T({ t: 'fotocaja', mostrar: 'caja', x: 860, y: 650, w: 150, h: 150, fondo: '#ffffff', radio: 14, ajuste: 'contener' }),
      T({ t: 'caja', mostrar: 'caja', x: 60, y: 728, w: 520, h: 96, tam: 32, fondo: '#ffffff', color: '#1d2733', peso: 700, fuente: 'tit', al: 'left', radio: 14 }),
      T({ t: 'logo', x: 60, y: 840, w: 130, h: 130 }),
      T({ t: 'texto', txt: '{tienda}', x: 210, y: 850, w: 810, h: 64, tam: 52, color: '#ffffff', peso: 700, fuente: 'tit', al: 'left' }),
      T({ t: 'texto', txt: 'Pedidos por WhatsApp {telefono}', x: 210, y: 915, w: 810, h: 56, tam: 40, color: '#ffffff', peso: 600, fuente: 'txt', al: 'left' })] }
  ];
  const temporales = {};   // plantillas usadas "solo ahora" (pueden tener imágenes que no se guardan)
  const leerJSON = (t, d) => { try { const x = JSON.parse(t || ''); return x == null ? d : x; } catch (e) { return d; } };
  const misPlantillas = () => leerJSON(D.config.tpl_imagenes, []).filter(p => p && p.id && Array.isArray(p.capas));
  const todasPlantillas = () => BASES.concat(misPlantillas());
  const plantillaPorId = id => temporales[id] || todasPlantillas().find(p => p.id === id);
  const tipoDe = v => v._combo ? 'combo' : v._oferta ? 'oferta' : 'producto';
  function predDe(v) {
    const pr = leerJSON(D.config.tpl_img_pred, {});
    return plantillaPorId(pr[tipoDe(v)]) || BASES[0];
  }
  async function guardarPlantillas(lista, pred) {
    const limpia = JSON.parse(JSON.stringify(lista, (k, x) => typeof x === 'string' && /^data:/.test(x) ? '' : x));
    const valores = { tpl_imagenes: JSON.stringify(limpia) };
    if (pred) valores.tpl_img_pred = JSON.stringify(pred);
    await api('guardarConfig', { valores: valores });
    D.config.tpl_imagenes = valores.tpl_imagenes;
    if (pred) D.config.tpl_img_pred = valores.tpl_img_pred;
  }

  // Fotos: las de Drive se piden a Tienda.gs (el navegador no deja dibujar fotos de otro sitio en el lienzo)
  const fotos = new Map();
  function cargarFoto(url) {
    if (!url) return Promise.resolve(null);
    if (fotos.has(url)) return fotos.get(url);
    const desdeDrive = /^https:\/\/(lh3\.googleusercontent\.com\/d\/|drive\.google\.com\/)/.test(url);
    const abrir = src => new Promise((ok, mal) => { const im = new Image(); if (!/^data:/.test(src)) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => mal(new Error('foto')); im.src = src; });
    // 1) directo (las fotos de Drive lh3 permiten dibujarlas en el lienzo); 2) si falla, se piden a Tienda.gs
    const pr = abrir(url).catch(() => desdeDrive ? api('foto', { url: url }).then(r => abrir('data:' + r.tipo + ';base64,' + r.datos)) : Promise.reject(new Error('foto')))
      .catch(e => { console.warn('No se pudo cargar la foto', url, e && e.message); fotos.delete(url); return null; });
    fotos.set(url, pr);
    return pr;
  }
  /** Prepara una imagen subida: achica a `max` px; PNG/WEBP conservan la transparencia. */
  function prepararImagen(archivo, max) {
    return new Promise((ok, mal) => {
      if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return mal(new Error('Use una imagen JPG, PNG o WEBP.'));
      const lector = new FileReader();
      lector.onerror = () => mal(new Error('No se pudo leer la imagen.'));
      lector.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, max / Math.max(im.width, im.height));
          const cv = document.createElement('canvas');
          cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          const cx = cv.getContext('2d');
          const transparente = archivo.type !== 'image/jpeg';
          if (!transparente) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); }
          cx.drawImage(im, 0, 0, cv.width, cv.height);
          let url = transparente ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.88);
          if (url.length > 3.8e6) url = cv.toDataURL('image/webp', 0.88);
          if (url.length > 3.8e6) url = cv.toDataURL('image/jpeg', 0.8);
          ok({ dataUrl: url, tipo: url.slice(5, url.indexOf(';')), datos: url.split(',')[1] });
        };
        im.onerror = () => mal(new Error('El archivo no es una imagen válida.'));
        im.src = lector.result;
      };
      lector.readAsDataURL(archivo);
    });
  }
  function luz(hex) { const n = parseInt(String(hex || '#000000').slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
  function colores() {
    const c = D.config;
    const c1 = /^#[0-9a-f]{6}$/i.test(c.color_principal) ? c.color_principal : '#0f132e', c2 = /^#[0-9a-f]{6}$/i.test(c.color_secundario) ? c.color_secundario : '#f39c12';
    return { c1: c1, c2: c2, t1: luz(c1) > 0.6 ? '#1d2733' : '#ffffff', t2: luz(c2) > 0.6 ? '#1d2733' : '#ffffff' };
  }
  const colorDe = (x, C) => !x ? '' : (x in C ? C[x] : x);
  function redondo(cx, x, y, w, h, r) { r = Math.max(0, Math.min(r || 0, w / 2, h / 2)); cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
  const FAM = { tit: '"Barlow Condensed", "Arial Narrow", Arial, sans-serif', txt: 'Barlow, Arial, sans-serif' };
  /** Parte el texto en líneas que entran en `ancho` (respeta saltos de línea). */
  function partir(cx, texto, ancho) {
    const out = [];
    String(texto).split('\n').forEach(par => {
      const pal = par.split(/\s+/).filter(Boolean); let a = '';
      if (!pal.length) { out.push(''); return; }
      pal.forEach(w => { const p = a ? a + ' ' + w : w; if (cx.measureText(p).width > ancho && a) { out.push(a); a = w; } else a = p; });
      out.push(a);
    });
    return out;
  }
  /** Texto dentro de una caja: achica la letra hasta que entra. Devuelve las líneas y su medida (para sellos y tachados). */
  function medirTexto(cx, texto, cp, tamMax) {
    let s = tamMax || cp.tam || 48, l;
    for (; s >= 12; s -= 2) {
      cx.font = (cp.peso || 700) + ' ' + s + 'px ' + (FAM[cp.fuente] || FAM.tit);
      l = partir(cx, texto, cp.w - (cp.t === 'sello' ? s * 0.8 : 0));
      if (l.length * s * 1.12 <= cp.h + 2 && l.every(x => cx.measureText(x).width <= cp.w)) break;
    }
    return { s: s, l: l, ancho: Math.max.apply(null, l.map(x => cx.measureText(x).width)) };
  }
  function escribir(cx, m, cp, color, centrarCaja) {
    const lh = m.s * 1.12, alto = m.l.length * lh;
    cx.fillStyle = color; cx.textBaseline = 'middle';
    cx.textAlign = cp.al === 'center' ? 'center' : cp.al === 'right' ? 'right' : 'left';
    const xx = cp.al === 'center' ? cp.x + cp.w / 2 : cp.al === 'right' ? cp.x + cp.w : cp.x;
    let y = cp.y + (centrarCaja ? (cp.h - alto) / 2 : (cp.h - alto) / 2) + lh / 2;
    m.l.forEach(x => { cx.fillText(x, xx, y); y += lh; });
    cx.textAlign = 'left';
    return { y0: cp.y + (cp.h - alto) / 2, alto: alto };
  }
  /** Reemplaza {marcadores}; si alguno está vacío devuelve null (la capa no se dibuja). */
  function textoCapa(txt, v) {
    let vacio = false;
    const r = String(txt || '').replace(/\{(\w+)\}/g, (m, k) => { if (!(k in v) || k[0] === '_') return m; if (!String(v[k]).trim()) vacio = true; return String(v[k]); });
    return vacio || !r.trim() ? null : r;
  }
  function seMuestra(cp, v) {
    if (cp.vis === false) return false;
    switch (cp.mostrar) {
      case 'oferta': return !!v._oferta;
      case 'sin_oferta': return !v._oferta;
      case 'combo': return !!v._combo;
      case 'no_combo': return !v._combo;
      case 'caja': return !!v._cc;
      default: return true;
    }
  }
  function dibujarImagen(cx, im, cp, ajuste) {
    const r = ajuste === 'cubrir' ? Math.max(cp.w / im.width, cp.h / im.height) : Math.min(cp.w / im.width, cp.h / im.height);
    const w = im.width * r, h = im.height * r;
    cx.save(); redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio || 0); cx.clip();
    cx.drawImage(im, cp.x + (cp.w - w) / 2, cp.y + (cp.h - h) / 2, w, h);
    cx.restore();
  }
  /** Dibuja la plantilla en el lienzo. sel = capa elegida (editor). */
  async function renderPlantilla(cv, tpl, v, sel) {
    const c = D.config, C = colores();
    const W = 1080, H = tpl.fmt === 'v' ? 1920 : 1080;
    try { await Promise.all(['700 80px "Barlow Condensed"', '600 40px "Barlow"'].map(f => document.fonts.load(f))); } catch (e) { /* letras del sistema */ }
    const fondoImg = tpl.fondo && tpl.fondo.tipo === 'imagen' ? (/^https:|^data:/.test(tpl.fondo.img || '') ? tpl.fondo.img : fondoLocal[tpl.id] || '') : '';
    const urls = [fondoImg, v._img, c.logo, v._icimg || ''].concat(tpl.capas.filter(x => x.t === 'imagen').map(x => x.img), tpl.capas.filter(x => x.t === 'icono' && miIcono(x.ico)).map(x => miIcono(x.ico).url));
    const ims = await Promise.all(urls.map(cargarFoto));
    const imPor = {}; urls.forEach((u, i) => { if (u) imPor[u] = ims[i]; });
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const cx = cv.getContext('2d');
    cx.globalAlpha = 1;
    const f = tpl.fondo || {};
    if (f.tipo === 'degradado') { const g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, colorDe(f.a, C) || '#ffffff'); g.addColorStop(1, colorDe(f.b, C) || '#dddddd'); cx.fillStyle = g; }
    else cx.fillStyle = colorDe(f.a, C) || '#ffffff';
    cx.fillRect(0, 0, W, H);
    if (f.tipo === 'imagen' && imPor[fondoImg]) dibujarImagen(cx, imPor[fondoImg], { x: 0, y: 0, w: W, h: H }, 'cubrir');
    else if (f.tipo === 'imagen' && sel !== undefined) { cx.fillStyle = '#9aa3ad'; cx.font = '600 44px ' + FAM.txt; cx.textAlign = 'center'; cx.fillText('(aquí va su imagen de fondo)', W / 2, 60); cx.textAlign = 'left'; }
    let fotoOk = !!imPor[v._img];
    tpl.capas.forEach(cp => {
      if (!seMuestra(cp, v)) return;
      cx.globalAlpha = cp.op != null && cp.op !== '' ? Math.max(0, Math.min(1, Number(cp.op))) : 1;
      switch (cp.t) {
        case 'icono': {
          const mio = miIcono(cp.ico), ic = ICONOS[cp.ico] || ICONOS.telefono, col = colorDe(cp.color, C) || '#1d2733', fondo = colorDe(cp.fondo, C);
          const lado = Math.min(cp.w, cp.h), x0 = cp.x + (cp.w - lado) / 2, y0 = cp.y + (cp.h - lado) / 2;
          if (fondo) { cx.fillStyle = fondo; if (cp.forma === 'cuadro') { redondo(cx, x0, y0, lado, lado, lado * 0.22); cx.fill(); } else { cx.beginPath(); cx.arc(x0 + lado / 2, y0 + lado / 2, lado / 2, 0, Math.PI * 2); cx.fill(); } }
          const dentro = fondo ? lado * 0.62 : lado, k = dentro / 24;
          if (mio) { const im = imPor[mio.url]; if (im) dibujarImagen(cx, im, { x: x0 + (lado - dentro) / 2, y: y0 + (lado - dentro) / 2, w: dentro, h: dentro, radio: 0 }, 'contener'); break; }
          cx.save(); cx.translate(x0 + (lado - dentro) / 2, y0 + (lado - dentro) / 2); cx.scale(k, k);
          cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.lineWidth = Math.max(0.5, Math.min(4, Number(cp.grosor) || 2));
          ic[1].forEach(d => { const pa = new Path2D(d); if (cp.estilo === 'relleno') { cx.fillStyle = col; cx.fill(pa); } cx.strokeStyle = col; cx.stroke(pa); });
          cx.restore();
          break;
        }
        case 'fotocaja': {   // 11.7.3: foto de la caja cerrada (solo si el producto la tiene)
          const im = imPor[v._icimg];
          if (!im) break;
          if (colorDe(cp.fondo, C)) { cx.fillStyle = colorDe(cp.fondo, C); redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill(); }
          const pad = colorDe(cp.fondo, C) ? Math.round(Math.min(cp.w, cp.h) * 0.06) : 0;
          dibujarImagen(cx, im, { x: cp.x + pad, y: cp.y + pad, w: cp.w - pad * 2, h: cp.h - pad * 2, radio: 0 }, cp.ajuste);
          break;
        }
        case 'caja': {   // 11.7.3: ícono de caja + texto de la oferta de caja cerrada
          if (!v._cc || !v.caja) break;
          const fondo = colorDe(cp.fondo, C), col = colorDe(cp.color, C) || '#1d2733';
          const pad = Math.min(cp.h * 0.16, 22), lado = Math.min(cp.h - pad * 2, 90);
          if (fondo) { cx.fillStyle = fondo; redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill(); }
          cx.save(); cx.translate(cp.x + pad, cp.y + (cp.h - lado) / 2); cx.scale(lado / 24, lado / 24);
          cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.lineWidth = 2; cx.strokeStyle = col;
          ICONOS.caja[1].forEach(d => cx.stroke(new Path2D(d))); cx.restore();
          const zona = Object.assign({}, cp, { x: cp.x + pad * 2 + lado, w: cp.w - pad * 3 - lado, h: cp.h - pad * 0.6, y: cp.y + pad * 0.3 });
          escribir(cx, medirTexto(cx, v.caja, zona), zona, col);
          break;
        }
        case 'rect': if (colorDe(cp.fondo, C)) { cx.fillStyle = colorDe(cp.fondo, C); redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill(); } break;
        case 'foto': case 'imagen': case 'logo': {
          const im = cp.t === 'foto' ? imPor[v._img] : cp.t === 'logo' ? imPor[c.logo] : imPor[cp.img];
          if (cp.t !== 'logo' && colorDe(cp.fondo, C)) { cx.fillStyle = colorDe(cp.fondo, C); redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill(); }
          if (im) dibujarImagen(cx, im, cp.t === 'foto' && cp.ajuste !== 'cubrir' ? { x: cp.x + 30, y: cp.y + 30, w: cp.w - 60, h: cp.h - 60, radio: 0 } : cp, cp.t === 'logo' ? 'contener' : cp.ajuste);
          else if (cp.t === 'foto') { cx.fillStyle = '#9aa3ad'; cx.font = '600 40px ' + FAM.txt; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('Sin foto', cp.x + cp.w / 2, cp.y + cp.h / 2); cx.textAlign = 'left'; }
          break;
        }
        case 'nombre': case 'texto': case 'sello': {
          const t = cp.t === 'nombre' ? v.nombre : textoCapa(cp.txt, v);
          if (!t) break;
          const m = medirTexto(cx, t, cp);
          const fondo = colorDe(cp.fondo, C);
          if (fondo) {
            cx.fillStyle = fondo;
            if (cp.t === 'sello') {
              const pad = m.s * 0.4, w = Math.min(cp.w, m.ancho + pad * 2), alto = m.l.length * m.s * 1.12 + pad * 0.6;
              const x = cp.al === 'center' ? cp.x + (cp.w - w) / 2 : cp.al === 'right' ? cp.x + cp.w - w : cp.x;
              redondo(cx, x, cp.y + (cp.h - alto) / 2, w, alto, cp.radio != null && cp.radio !== '' ? cp.radio : m.s * 0.22); cx.fill();
              escribir(cx, m, { x: x + pad, y: cp.y, w: w - pad * 2, h: cp.h, al: cp.al === 'center' ? 'center' : cp.al === 'right' ? 'right' : 'left' }, colorDe(cp.color, C) || '#ffffff');
              break;
            }
            redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill();
          }
          escribir(cx, m, cp, colorDe(cp.color, C) || '#1d2733');
          break;
        }
        case 'precio': {
          const t = v._num > 0 ? bs(v._num) : 'Consulte precio';
          if (colorDe(cp.fondo, C)) { cx.fillStyle = colorDe(cp.fondo, C); redondo(cx, cp.x, cp.y, cp.w, cp.h, cp.radio); cx.fill(); }
          const m = medirTexto(cx, t, Object.assign({}, cp, { w: cp.w * 0.9, peso: 700, fuente: 'tit' }), Math.round(cp.h * 0.8));
          cx.font = '700 ' + m.s + 'px ' + FAM.tit; cx.fillStyle = colorDe(cp.color, C) || '#1d2733';
          cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(t, cp.x + cp.w / 2, cp.y + cp.h / 2 + m.s * 0.04); cx.textAlign = 'left';
          break;
        }
        case 'antes': {
          if (!(v._antes > 0 || v._sep > 0)) break;
          const ant = v._antes > 0 ? 'Antes ' : 'Por separado ', monto = bs(v._antes > 0 ? v._antes : v._sep);
          const m = medirTexto(cx, ant + monto, cp);
          escribir(cx, m, cp, colorDe(cp.color, C) || '#5b6573');
          const wTot = cx.measureText(ant + monto).width, wAnt = cx.measureText(ant).width;
          const x0 = cp.al === 'center' ? cp.x + (cp.w - wTot) / 2 : cp.al === 'right' ? cp.x + cp.w - wTot : cp.x;
          const y = cp.y + cp.h / 2;
          cx.strokeStyle = '#c0392b'; cx.lineWidth = Math.max(3, m.s * 0.09);
          cx.beginPath(); cx.moveTo(x0 + wAnt - 4, y); cx.lineTo(x0 + wTot + 4, y); cx.stroke();
          break;
        }
      }
    });
    cx.globalAlpha = 1;
    if (sel) {
      cx.save(); cx.setLineDash([16, 10]); cx.lineWidth = 6; cx.strokeStyle = '#1a73e8'; cx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      const hx = Math.min(sel.x + sel.w, W) - 56, hy = Math.min(sel.y + sel.h, H) - 56;
      cx.setLineDash([]); cx.fillStyle = '#1a73e8'; cx.fillRect(hx, hy, 56, 56);
      cx.fillStyle = '#fff'; cx.font = '700 40px Arial'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('⤡', hx + 28, hy + 28); cx.restore();
    }
    return { fotoOk: fotoOk };
  }

  /** Imagen 1200×630 para la vista previa del enlace (og:image). */
  let vpOpc = (() => { try { return JSON.parse(localStorage.getItem('tienda_vista_previa') || '{}'); } catch (e) { return {}; } })();
  async function vistaPrevia(cv) {
    const c = D.config, C0 = colores(), o = vpOpc;
    const C = Object.assign({}, C0, o.fondo ? { c1: o.fondo, t1: luz(o.fondo) > 0.6 ? '#1d2733' : '#ffffff' } : {}, o.acento ? { c2: o.acento, t2: luz(o.acento) > 0.6 ? '#1d2733' : '#ffffff' } : {});
    try { await Promise.all(['700 80px "Barlow Condensed"', '600 40px "Barlow"'].map(f => document.fonts.load(f))); } catch (e) { /* letras del sistema */ }
    const logo = await cargarFoto(c.logo);
    const cx = cv.getContext('2d'), W = 1200, H = 630;
    cx.fillStyle = C.c1; cx.fillRect(0, 0, W, H);
    // franja de seguridad a la derecha (como el aviso de mayoristas de la tienda)
    if (o.franja !== false) {
      cx.save(); cx.beginPath(); cx.moveTo(900, 0); cx.lineTo(W, 0); cx.lineTo(W, H); cx.lineTo(760, H); cx.closePath(); cx.clip();
      for (let x = 600; x < W + H; x += 70) { cx.fillStyle = C.c2; cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x + 35, 0); cx.lineTo(x + 35 - H, H); cx.lineTo(x - H, H); cx.closePath(); cx.fill(); }
      cx.restore();
      cx.fillStyle = C.c1; cx.beginPath(); cx.moveTo(880, 0); cx.lineTo(905, 0); cx.lineTo(765, H); cx.lineTo(740, H); cx.closePath(); cx.fill();
    }
    const ancho = o.franja === false ? 1060 : 700;
    let y = 70;
    if (logo) { const r = Math.min(150 / logo.width, 150 / logo.height); cx.fillStyle = '#ffffff'; redondo(cx, 64, y - 6, logo.width * r + 12, logo.height * r + 12, 16); cx.fill(); cx.drawImage(logo, 70, y, logo.width * r, logo.height * r); y += 150 + 40; }
    else y += 40;
    cx.fillStyle = C.t1; cx.textBaseline = 'top';
    let s = 118; cx.font = '700 ' + s + 'px ' + FAM.tit;
    const titulo = (o.titulo || c.nombre_tienda || 'Tienda').toUpperCase();
    let l = partir(cx, titulo, ancho);
    while ((l.length > 2 || l.some(x => cx.measureText(x).width > ancho)) && s > 50) { s -= 6; cx.font = '700 ' + s + 'px ' + FAM.tit; l = partir(cx, titulo, ancho); }
    l.slice(0, 2).forEach(x => { cx.fillText(x, 70, y); y += s * 1.02; });
    y += 14;
    cx.font = '500 40px ' + FAM.txt; cx.globalAlpha = .92;
    partir(cx, o.frase || c.slogan || 'Herramientas y ferretería · Ofertas y combos', ancho - 20).slice(0, 2).forEach(x => { cx.fillText(x, 70, y); y += 50; });
    cx.globalAlpha = 1;
    const tel = String(c.whatsapp || '').replace(/^591(\d{8})$/, '+591 $1');
    cx.fillStyle = C.c2; redondo(cx, 70, H - 150, 600, 72, 14); cx.fill();
    cx.fillStyle = C.t2; cx.font = '700 44px ' + FAM.tit; cx.textBaseline = 'middle'; cx.fillText(o.boton || ('Pedidos por WhatsApp ' + tel), 92, H - 114, 556);
    const abajo = o.abajo || c.direccion;
    if (abajo) { cx.fillStyle = C.t1; cx.globalAlpha = .85; cx.font = '500 32px ' + FAM.txt; cx.fillText(abajo, 72, H - 45, 660); cx.globalAlpha = 1; }
  }

  // ---------- Publicar: imagen con la plantilla elegida ----------
  let turno = 0, tplActual = null;
  function opcionesPlantillas(elegida) {
    const g = (l, t) => l.length ? '<optgroup label="' + t + '">' + l.map(p => '<option value="' + esc(p.id) + '"' + (p.id === elegida ? ' selected' : '') + '>' +
      esc(p.nombre) + ' · ' + (p.fmt === 'v' ? 'vertical' : 'cuadrada') + (temporales[p.id] ? ' (solo ahora)' : '') + '</option>').join('') + '</optgroup>' : '';
    const tmp = Object.keys(temporales).map(k => temporales[k]).filter(p => !todasPlantillas().some(q => q.id === p.id));
    return g(misPlantillas().concat(tmp), 'Mis plantillas') + g(BASES, 'Diseños listos');
  }
  function imagenPub(v) {
    if (!tplActual || !plantillaPorId(tplActual)) tplActual = predDe(v).id;
    const sel = $('#pubTpl');
    sel.innerHTML = opcionesPlantillas(tplActual);
    sel.onchange = () => { tplActual = sel.value; loteArchivos = null; dibujar(v); pintarLote(); };
    $('#bTplEd').onclick = () => abrirEditor(plantillaPorId(tplActual), v);
    $('#bTplNueva').onclick = () => abrirEditor(BASES[0], v, true);
    dibujar(v);
    pintarLote();
  }
  async function dibujar(v) {
    const mio = ++turno;
    const cv = $('#pubC'); if (!cv) return;
    const tpl = plantillaPorId(tplActual) || BASES[0];
    const pf = $('#pubFondo');
    if (pf) {
      pf.innerHTML = necesitaFondo(tpl) ? '<div class="fila-btn" style="margin:0 0 8px"><button type="button" class="btn chico prim" id="bFondoL">' + (fondoLocal[tpl.id] ? 'Cambiar imagen de fondo' : 'Elegir imagen de fondo') + '</button>' +
        '<span class="nota" style="margin:0">Esta plantilla guarda solo dónde va cada cosa; la imagen de fondo se elige aquí y no se guarda.</span></div>' : '';
      const b = $('#bFondoL'); if (b) b.onclick = () => elegirFondoLocal(tpl.id, () => { loteArchivos = null; dibujar(v); pintarLote(); });
    }
    $('#bDesc').disabled = true; $('#pubCN').textContent = 'Preparando…';
    const r = await renderPlantilla(cv, tpl, v);
    if (mio !== turno) return;
    $('#pubCN').textContent = (tpl.fmt === 'v' ? '1080 × 1920 px (estado)' : '1080 × 1080 px') + (r.fotoOk ? '' : ' · No se pudo cargar la foto');
    const nombreArch = (tpl.fmt === 'v' ? 'estado-' : 'post-') + String(v.codigo || 'producto').replace(/[^\w-]+/g, '') + '.jpg';
    cv.toBlob(bl => {
      if (mio !== turno || !bl) return;
      const d = $('#bDesc'); d.disabled = false;
      d.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = nombreArch; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
      const fl = new File([bl], nombreArch, { type: 'image/jpeg' });
      const s = $('#bComp');
      s.hidden = !(navigator.canShare && navigator.canShare({ files: [fl] }));
      s.onclick = () => navigator.share({ files: [fl], text: $('#tEstado') ? $('#tEstado').value : '' }).catch(() => { /* cancelado */ });
    }, 'image/jpeg', 0.9);
  }

  // ---------- Editor de plantillas (arrastrar) ----------
  function abrirEditor(origen, v, nueva) {
    const copia = JSON.parse(JSON.stringify(origen || BASES[0]));
    const propia = !copia.base && !nueva && misPlantillas().some(p => p.id === copia.id);
    if (!propia) { copia.id = 'p-' + Date.now().toString(36); copia.nombre = nueva ? 'Mi plantilla' : copia.nombre.replace(/ \(copia\)$/, '') + ' (copia)'; delete copia.base; }
    const tpl = copia;
    const pred = leerJSON(D.config.tpl_img_pred, {});
    let sel = null, drag = null, pend = false;
    const el = document.createElement('div');
    el.className = 'editor';
    el.innerHTML = '<div class="ed-in" role="dialog" aria-label="Editor de plantilla"><div class="ed-lienzo"><canvas id="edC"></canvas>' +
      '<p class="nota">Toque un elemento para elegirlo y arrástrelo. El cuadrito azul de la esquina cambia el tamaño.</p></div>' +
      '<div class="ed-lado"><h2>' + (propia ? 'Editar plantilla' : 'Nueva plantilla') + '</h2>' +
      '<label class="campo">Nombre<input id="edN" maxlength="40" value="' + esc(tpl.nombre) + '"></label>' +
      '<div class="campo"><b>Predeterminada para</b><div class="fila-btn">' + [['producto', 'Productos'], ['oferta', 'Ofertas'], ['combo', 'Combos']].map(x =>
        '<label class="check"><input type="checkbox" data-pred="' + x[0] + '"' + (pred[x[0]] === tpl.id ? ' checked' : '') + '> ' + x[1] + '</label>').join('') + '</div></div>' +
      '<details class="tarjeta" open><summary><b>Fondo</b></summary><div id="edFondo"></div></details>' +
      '<details class="tarjeta" open><summary><b>Agregar</b></summary><div class="fila-btn">' + Object.keys(TIPOS_CAPA).map(k => '<button type="button" class="btn chico" data-add-capa="' + k + '">+ ' + TIPOS_CAPA[k] + '</button>').join('') + '</div></details>' +
      '<details class="tarjeta" open><summary><b>Elementos</b> <small class="nota">(el de abajo queda encima)</small></summary><div id="edCapas"></div></details>' +
      '<div class="tarjeta" id="edProp"></div>' +
      '<div class="ed-pie">' + (propia ? '<button type="button" class="btn peligro" id="edBorrar">Borrar</button>' : '') +
      '<button type="button" class="btn" id="edCerrar">Cancelar</button><button type="button" class="btn" id="edAhora">Usar solo ahora</button><button type="button" class="btn prim" id="edGuardar">Guardar</button></div></div></div>';
    document.body.appendChild(el);
    const cv = $('#edC', el);
    const redibujar = () => { if (pend) return; pend = true; requestAnimationFrame(async () => { pend = false; await renderPlantilla(cv, tpl, v, sel); }); };
    // ----- color: tienda o propio
    const OPC_COLOR = [['c1', 'Color 1 de la tienda'], ['c2', 'Color 2 de la tienda'], ['t1', 'Texto sobre color 1'], ['t2', 'Texto sobre color 2']];
    const campoColor = (clave, etiqueta, valor, conVacio) => {
      const propio = valor && !OPC_COLOR.some(o => o[0] === valor);
      return '<label class="campo">' + etiqueta + '<span class="color-fila"><select data-colsel="' + clave + '">' + (conVacio ? '<option value=""' + (!valor ? ' selected' : '') + '>Sin color</option>' : '') +
        OPC_COLOR.map(o => '<option value="' + o[0] + '"' + (valor === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '<option value="propio"' + (propio ? ' selected' : '') + '>Otro…</option></select><input type="color" data-colval="' + clave + '" value="' + (propio && /^#[0-9a-f]{6}$/i.test(valor) ? valor : '#ffffff') + '"' + (propio ? '' : ' hidden') + '></span></label>';
    };
    const leerColor = (cont, clave) => { const s = $('[data-colsel="' + clave + '"]', cont), i = $('[data-colval="' + clave + '"]', cont); i.hidden = s.value !== 'propio'; return s.value === 'propio' ? i.value : s.value; };
    // ----- subir imagen (Drive o solo ahora)
    function subirA(destino) {
      return new Promise(listo => {
        const box = document.createElement('div');
        box.className = 'panel';
        box.innerHTML = '<div role="dialog"><h2>Subir imagen</h2><p class="nota">' + (destino === 'fondo' ? 'Medida recomendada: <b>' + (tpl.fmt === 'v' ? '1080 × 1920 px (vertical)' : '1080 × 1080 px (cuadrada)') + '</b>, igual que la plantilla.' :
          'Use <b>PNG con fondo transparente</b> para marcos, sellos o logos (hasta 1080 px).') + ' Se achica a 1920 px.</p>' +
          '<input type="file" accept="image/jpeg,image/png,image/webp" id="suF"><div class="campo" style="margin-top:12px">' +
          '<label class="check"><input type="radio" name="suM" value="drive"' + (destino === 'fondo' ? '' : ' checked') + '> Guardar en Drive (queda en la plantilla)</label><br>' +
          '<label class="check"><input type="radio" name="suM" value="ahora"' + (destino === 'fondo' ? ' checked' : '') + '> ' + (destino === 'fondo' ? 'No guardar la imagen: la plantilla guarda solo dónde va cada cosa y la imagen se elige cada vez en Publicar' : 'Solo para ahora (no se guarda en ningún lado)') + '</label></div>' +
          '<div class="pie"><button type="button" class="btn" data-x>Cancelar</button><button type="button" class="btn prim" data-ok>Subir</button></div></div>';
        document.body.appendChild(box);
        const fin = u => { box.remove(); listo(u); };
        $('[data-x]', box).onclick = () => fin(null);
        $('[data-ok]', box).onclick = ev => ocupado(ev.target, async () => {
          const f = $('#suF', box).files[0];
          if (!f) throw new Error('Elija una imagen.');
          const im = await prepararImagen(f, 1920);
          if ($('[name="suM"]:checked', box).value === 'ahora') { fotos.set(im.dataUrl, Promise.resolve(await new Promise(ok => { const x = new Image(); x.onload = () => ok(x); x.src = im.dataUrl; }))); fin(im.dataUrl); return; }
          ev.target.textContent = 'Subiendo…';
          const r = await api('subirImagen', { tipo: im.tipo, nombre: 'plantilla-' + destino, datos: im.datos });
          fin(r.url);
        });
      });
    }
    // ----- fondo
    function pintarFondo() {
      const f = tpl.fondo = Object.assign({ tipo: 'color', a: '#ffffff', b: '#dddddd', img: '' }, tpl.fondo);
      const box = $('#edFondo', el);
      box.innerHTML = '<label class="campo">Tipo<select id="fT"><option value="color">Color</option><option value="degradado">Degradado</option><option value="imagen">Imagen</option></select></label>' +
        campoColor('fa', f.tipo === 'degradado' ? 'Color de arriba' : 'Color', f.a) + (f.tipo === 'degradado' ? campoColor('fb', 'Color de abajo', f.b) : '') +
        (f.tipo === 'imagen' ? '<div class="fila-btn"><button type="button" class="btn chico" id="fSub">' + (f.img ? 'Cambiar imagen' : 'Subir imagen') + '</button>' +
          (/^data:/.test(f.img) || (!f.img && fondoLocal[tpl.id]) ? '<span class="chip poco">no se guarda</span>' : '') + '</div><p class="nota">Ej.: un diseño hecho en Canva con espacios para la foto y el precio. Si elige "No guardar la imagen", Publicar se la pedirá cada vez.</p>' : '');
      $('#fT', box).value = f.tipo;
      $('#fT', box).onchange = e => { f.tipo = e.target.value; pintarFondo(); redibujar(); };
      box.oninput = box.onchange = e => { if (e.target.id === 'fT') return; f.a = leerColor(box, 'fa'); if ($('[data-colsel="fb"]', box)) f.b = leerColor(box, 'fb'); redibujar(); };
      const s = $('#fSub', box);
      if (s) s.onclick = async () => { const u = await subirA('fondo'); if (u) { f.img = u; pintarFondo(); redibujar(); } };
    }
    // ----- lista de capas
    const etiqueta = cp => TIPOS_CAPA[cp.t] + (cp.txt ? ': ' + cp.txt.slice(0, 24) : cp.t === 'icono' ? ': ' + (miIcono(cp.ico) ? miIcono(cp.ico).nombre : (ICONOS[cp.ico] || ICONOS.telefono)[0]) : '');
    function pintarCapas() {
      $('#edCapas', el).innerHTML = tpl.capas.map((cp, i) => '<div class="capa' + (cp === sel ? ' sel' : '') + '" data-i="' + i + '"><span data-elegir="' + i + '">' + esc(etiqueta(cp)) + (cp.vis === false ? ' <small>(oculto)</small>' : '') + '</span>' +
        '<button type="button" class="btn chico" data-sub="' + i + '" title="Más atrás"' + (i ? '' : ' disabled') + '>▲</button><button type="button" class="btn chico" data-baj="' + i + '" title="Más adelante"' + (i < tpl.capas.length - 1 ? '' : ' disabled') + '>▼</button>' +
        '<button type="button" class="btn chico" data-ver="' + i + '" title="Mostrar u ocultar">' + (cp.vis === false ? '🙈' : '👁') + '</button><button type="button" class="btn chico peligro" data-del="' + i + '" title="Quitar">✕</button></div>').join('') ||
        '<p class="nota">Sin elementos. Agregue uno.</p>';
    }
    // ----- propiedades del elegido
    function pintarProp() {
      const box = $('#edProp', el);
      if (!sel) { box.innerHTML = '<p class="nota">Elija un elemento en la imagen o en la lista para cambiarlo.</p>'; return; }
      const cp = sel, num = (k, t, mn, mx, st) => '<label class="campo">' + t + '<input type="number" data-num="' + k + '" value="' + (cp[k] == null ? '' : cp[k]) + '" min="' + mn + '" max="' + mx + '" step="' + (st || 1) + '"></label>';
      const textual = ['texto', 'sello', 'nombre', 'antes', 'caja'].indexOf(cp.t) >= 0;
      box.innerHTML = '<h3>' + TIPOS_CAPA[cp.t] + '</h3>' +
        (cp.t === 'texto' || cp.t === 'sello' ? '<label class="campo">Texto <small class="nota">({nombre}, {precio}, {desde}, {hasta}, {telefono}, {tienda}…)</small><textarea data-k="txt" rows="2" maxlength="200">' + esc(cp.txt || '') + '</textarea></label>' : '') +
        (cp.t === 'icono' ? '<div class="campo"><b>Elija el ícono</b><div class="iconos-grilla">' + Object.keys(ICONOS).map(k => '<button type="button" class="ico-op' + (cp.ico === k ? ' activo' : '') + '" data-ico="' + k + '" title="' + ICONOS[k][0] + '" aria-label="' + ICONOS[k][0] + '">' + svgIcono(k, 26) + '</button>').join('') + '</div>' +
          '<b style="display:block;margin-top:10px">Mis íconos</b><p class="nota" style="margin:2px 0 4px">Suba una vez el logo de WhatsApp, Facebook u otro (<b>512 × 512 px, PNG con fondo transparente</b>): queda para todas sus plantillas.</p><div class="iconos-grilla">' +
          misIconos().map(i => '<span class="ico-mio"><button type="button" class="ico-op' + (cp.ico === i.id ? ' activo' : '') + '" data-ico="' + esc(i.id) + '" title="' + esc(i.nombre) + '" aria-label="' + esc(i.nombre) + '">' + img(i.url) + '</button><button type="button" class="ico-quitar" data-quitar-ico="' + esc(i.id) + '" title="Quitar ' + esc(i.nombre) + '" aria-label="Quitar ' + esc(i.nombre) + '">×</button></span>').join('') +
          '<button type="button" class="ico-op ico-mas" id="bMiIco" title="Subir ícono propio" aria-label="Subir ícono propio">+</button></div></div>' +
          '<div class="fila"><label class="campo">Estilo<select data-k="estilo"><option value="linea">Línea</option><option value="relleno">Relleno</option></select></label>' + num('grosor', 'Grosor de línea', 0.5, 4, 0.25) +
          '<label class="campo">Forma del fondo<select data-k="forma"><option value="circulo">Círculo</option><option value="cuadro">Cuadro redondeado</option></select></label></div>' +
          campoColor('color', 'Color del ícono', cp.color) + campoColor('fondo', 'Color de fondo', cp.fondo, true) : '') +
        (cp.t === 'imagen' ? '<div class="fila-btn"><button type="button" class="btn chico" id="pSub">' + (cp.img ? 'Cambiar imagen' : 'Subir imagen') + '</button>' + (/^data:/.test(cp.img) ? '<span class="chip poco">solo para ahora</span>' : '') + '</div>' : '') +
        '<div class="fila">' + num('x', 'X', -1080, 2160) + num('y', 'Y', -1920, 3840) + num('w', 'Ancho', 20, 2160) + num('h', 'Alto', 20, 3840) + '</div>' +
        (textual ? '<div class="fila">' + num('tam', 'Letra (máx.)', 12, 300) + '<label class="campo">Grosor<select data-k="peso"><option value="400">Normal</option><option value="600">Semi</option><option value="700">Negrita</option></select></label>' +
          '<label class="campo">Letra<select data-k="fuente"><option value="tit">Angosta (títulos)</option><option value="txt">Normal</option></select></label>' +
          '<label class="campo">Alinear<select data-k="al"><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select></label></div>' : '') +
        (textual || cp.t === 'precio' ? campoColor('color', 'Color de letra', cp.color) : '') +
        (['rect', 'precio', 'texto', 'sello', 'foto', 'imagen', 'caja', 'fotocaja'].indexOf(cp.t) >= 0 ? campoColor('fondo', 'Color de fondo', cp.fondo, true) : '') +
        '<div class="fila">' + (['rect', 'precio', 'texto', 'sello', 'foto', 'imagen', 'caja', 'fotocaja'].indexOf(cp.t) >= 0 ? num('radio', 'Esquinas redondas', 0, 500) : '') + num('op', 'Opacidad (0 a 1)', 0, 1, 0.05) + '</div>' +
        (cp.t === 'caja' ? '<p class="nota">Muestra el texto de la oferta de caja cerrada (se escribe en la promoción). Solo aparece en productos con esa oferta.</p>' : '') +
        (cp.t === 'foto' || cp.t === 'imagen' || cp.t === 'fotocaja' ? '<label class="campo">Ajuste<select data-k="ajuste"><option value="contener">Que se vea entera</option><option value="cubrir">Que llene el espacio (recorta)</option></select></label>' : '') +
        '<label class="campo">Mostrar<select data-k="mostrar">' + MOSTRAR.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></label>';
      $$('select[data-k]', box).forEach(s => { s.value = String(cp[s.dataset.k] == null ? s.options[0].value : cp[s.dataset.k]); });
      if (cp.op == null) $('[data-num="op"]', box).value = 1;
      const s = $('#pSub', box);
      if (s) s.onclick = async () => { const u = await subirA('elemento'); if (u) { cp.img = u; pintarProp(); redibujar(); } };
    }
    const elegir = cp => { sel = cp; pintarCapas(); pintarProp(); redibujar(); };
    $('#edProp', el).addEventListener('click', async e => {
      if (e.target.closest('#bMiIco')) {
        const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/webp,image/jpeg';
        i.onchange = () => ocupado(null, async () => {
          if (!i.files[0]) return;
          const nombre = (i.files[0].name.replace(/\.[^.]+$/, '') || 'Mi ícono').slice(0, 30);
          const im = await prepararImagen(i.files[0], 512);
          avisar('Subiendo ícono…');
          const r = await api('subirImagen', { tipo: im.tipo, nombre: 'icono-' + nombre, datos: im.datos });
          const lista = misIconos().concat([{ id: 'mi-' + Date.now().toString(36), nombre: nombre, url: r.url }]);
          await api('guardarConfig', { valores: { tpl_iconos: JSON.stringify(lista) } });
          D.config.tpl_iconos = JSON.stringify(lista);
          if (sel && sel.t === 'icono') { sel.ico = lista[lista.length - 1].id; if (sel.fondo && sel.fondo === 'c1') sel.fondo = ''; }
          pintarProp(); pintarCapas(); redibujar(); avisar('Ícono guardado: ya está en todas sus plantillas');
        });
        i.click(); return;
      }
      const q = e.target.closest('[data-quitar-ico]');
      if (q) {
        if (!confirm('¿Quitar este ícono de "Mis íconos"? Las plantillas que lo usan mostrarán el teléfono en su lugar.')) return;
        await ocupado(null, async () => {
          const lista = misIconos().filter(x => x.id !== q.dataset.quitarIco);
          await api('guardarConfig', { valores: { tpl_iconos: JSON.stringify(lista) } });
          D.config.tpl_iconos = JSON.stringify(lista);
          pintarProp(); pintarCapas(); redibujar();
        });
        return;
      }
      const b = e.target.closest('[data-ico]'); if (!b || !sel) return;
      sel.ico = b.dataset.ico; pintarProp(); pintarCapas(); redibujar();
    });
    $('#edProp', el).addEventListener('input', e => {
      const cp = sel; if (!cp) return;
      const t = e.target;
      if (t.dataset.num) { const n = Number(t.value); if (t.value !== '' && isFinite(n)) cp[t.dataset.num] = n; }
      else if (t.dataset.k) cp[t.dataset.k] = t.dataset.k === 'peso' ? Number(t.value) : t.value;
      else if (t.dataset.colsel || t.dataset.colval) { const k = t.dataset.colsel || t.dataset.colval; cp[k] = leerColor($('#edProp', el), k); }
      if (t.dataset.k === 'txt' || t.dataset.k === 'mostrar') pintarCapas();
      redibujar();
    });
    $('#edProp', el).addEventListener('change', e => { if (e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
    $('#edCapas', el).addEventListener('click', e => {
      const b = e.target.closest('[data-elegir],[data-sub],[data-baj],[data-ver],[data-del]'); if (!b) return;
      const L = tpl.capas;
      if (b.dataset.elegir) return elegir(L[+b.dataset.elegir]);
      if (b.dataset.sub) { const i = +b.dataset.sub; [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
      if (b.dataset.baj) { const i = +b.dataset.baj; [L[i + 1], L[i]] = [L[i], L[i + 1]]; }
      if (b.dataset.ver) { const cp = L[+b.dataset.ver]; cp.vis = cp.vis === false; }
      if (b.dataset.del) { const cp = L.splice(+b.dataset.del, 1)[0]; if (cp === sel) sel = null; pintarProp(); }
      pintarCapas(); redibujar();
    });
    el.addEventListener('click', async e => {
      const a = e.target.closest('[data-add-capa]'); if (!a) return;
      const H = tpl.fmt === 'v' ? 1920 : 1080, t = a.dataset.addCapa;
      const base = { texto: { txt: 'Su texto aquí', w: 700, h: 100, tam: 60, color: '#1d2733', peso: 700, fuente: 'tit', al: 'center', fondo: '' },
        sello: { txt: 'NUEVO', w: 300, h: 90, tam: 56, color: '#ffffff', fondo: '#c0392b', peso: 700, fuente: 'tit', al: 'left' },
        rect: { w: 500, h: 200, fondo: 'c1', radio: 0, op: 1 }, imagen: { w: 600, h: 600, img: '', ajuste: 'contener' }, foto: { w: 700, h: 700, fondo: '', radio: 0, ajuste: 'contener' },
        nombre: { w: 900, h: 160, tam: 80, color: '#1d2733', peso: 700, fuente: 'tit', al: 'center' }, precio: { w: 600, h: 160, fondo: 'c2', color: 't2', radio: 20 },
        antes: { w: 800, h: 60, tam: 48, color: '#5b6573', peso: 600, fuente: 'txt', al: 'center' }, logo: { w: 180, h: 180 },
        caja: { w: 900, h: 84, tam: 40, color: 't1', fondo: 'c1', peso: 700, fuente: 'tit', al: 'left', radio: 18, mostrar: 'caja' },
        fotocaja: { w: 240, h: 240, fondo: '#ffffff', radio: 20, ajuste: 'contener', mostrar: 'caja' },
        icono: { w: 140, h: 140, ico: 'chat', color: 't1', fondo: 'c1', forma: 'circulo', estilo: 'linea', grosor: 2 } }[t];
      const cp = T(Object.assign({ t: t, x: Math.round((1080 - base.w) / 2), y: Math.round((H - base.h) / 2) }, base));
      if (t === 'imagen') { const u = await subirA('elemento'); if (!u) return; cp.img = u; }
      tpl.capas.push(cp); elegir(cp);
    });
    // ----- arrastrar en el lienzo
    const punto = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    cv.addEventListener('pointerdown', e => {
      const p = punto(e);
      const hx = sel ? Math.min(sel.x + sel.w, cv.width) - 56 : 0, hy = sel ? Math.min(sel.y + sel.h, cv.height) - 56 : 0;
      if (sel && p.x >= hx - 8 && p.x <= hx + 64 && p.y >= hy - 8 && p.y <= hy + 64) drag = { modo: 'tam', p: p, w: sel.w, h: sel.h };
      else {
        const cp = tpl.capas.slice().reverse().find(c => c.vis !== false && p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
        if (cp !== sel) elegir(cp || null);
        drag = cp ? { modo: 'mover', p: p, x: cp.x, y: cp.y } : null;
      }
      if (drag) { cv.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    cv.addEventListener('pointermove', e => {
      if (!drag || !sel) return;
      const p = punto(e), dx = Math.round(p.x - drag.p.x), dy = Math.round(p.y - drag.p.y);
      if (drag.modo === 'mover') { sel.x = drag.x + dx; sel.y = drag.y + dy; } else { sel.w = Math.max(20, drag.w + dx); sel.h = Math.max(20, drag.h + dy); }
      redibujar();
    });
    const soltar = () => { if (drag) { drag = null; pintarProp(); } };
    cv.addEventListener('pointerup', soltar); cv.addEventListener('pointercancel', soltar);
    // ----- guardar
    const cerrar = () => el.remove();
    $('#edCerrar', el).onclick = cerrar;
    const leerNombre = () => { tpl.nombre = $('#edN', el).value.trim() || 'Mi plantilla'; };
    $('#edAhora', el).onclick = () => { leerNombre(); if (tpl.fondo && /^data:/.test(tpl.fondo.img || '')) { fondoLocal[tpl.id] = tpl.fondo.img; tpl.fondo.img = ''; } temporales[tpl.id] = tpl; tplActual = tpl.id; cerrar(); imagenPub(v); avisar('Plantilla usada solo ahora (no se guardó)'); };
    $('#edGuardar', el).onclick = ev => ocupado(ev.target, async () => {
      leerNombre();
      if (tpl.fondo && /^data:/.test(tpl.fondo.img || '')) { fondoLocal[tpl.id] = tpl.fondo.img; tpl.fondo.img = ''; }
      const conTemporales = JSON.stringify(tpl.capas).indexOf('"data:') >= 0;
      if (conTemporales && !confirm('Las imágenes "solo para ahora" que agregó como elementos no se guardan: hoy se ven, la próxima vez no. ¿Guardar igual?')) return;
      const lista = misPlantillas().filter(p => p.id !== tpl.id).concat([tpl]);
      const p2 = Object.assign({}, leerJSON(D.config.tpl_img_pred, {}));
      $$('[data-pred]', el).forEach(c => { if (c.checked) p2[c.dataset.pred] = tpl.id; else if (p2[c.dataset.pred] === tpl.id) delete p2[c.dataset.pred]; });
      await guardarPlantillas(lista, p2);
      if (conTemporales) temporales[tpl.id] = tpl; else delete temporales[tpl.id];
      tplActual = tpl.id; cerrar(); imagenPub(v); avisar('Plantilla guardada');
    });
    const b = $('#edBorrar', el);
    if (b) b.onclick = ev => ocupado(ev.target, async () => {
      if (!confirm('¿Borrar la plantilla "' + tpl.nombre + '"?')) return;
      const p2 = Object.assign({}, leerJSON(D.config.tpl_img_pred, {}));
      Object.keys(p2).forEach(k => { if (p2[k] === tpl.id) delete p2[k]; });
      await guardarPlantillas(misPlantillas().filter(p => p.id !== tpl.id), p2);
      delete temporales[tpl.id]; tplActual = null; cerrar(); imagenPub(v); avisar('Plantilla borrada');
    });
    pintarFondo(); pintarCapas(); pintarProp(); redibujar();
  }

  // ============================================================
  //  CARRUSELES (11.6.8): imagen + texto + 1 producto, combo o promoción
  // ============================================================
  const listaCarr = () => leerJSON(D.config.carruseles, []).filter(c => c && c.id);
  const seccionesDe = () => String(D.config.secciones || 'promociones,combos,destacados,nuevo_stock,todos').split(',').map(x => x.trim()).filter(Boolean);
  async function guardarCarr(lista, secciones) {
    const valores = { carruseles: JSON.stringify(lista) };
    if (secciones) valores.secciones = secciones.join(',');
    await api('guardarConfig', { valores: valores });
  }
  /** Productos / combos / promociones que se pueden enlazar, con nombre, detalle y foto. */
  function destinos(tipo) {
    if (tipo === 'producto') return visibles().map(p => ({ id: p.mid, n: p.n, sub: [p.m, p.c, p.p > 0 ? bs(p.p) : ''].filter(Boolean).join(' · '), img: p.img }));
    if (tipo === 'combo') return (D.combos || []).filter(comboVigente).map(x => ({ id: x.id, n: x.nombre, sub: bs(x.precio), img: x.imagen || ((porId((itemsCombo(x)[0] || {}).id) || {}).img) }));
    if (tipo === 'promo') return (D.promociones || []).filter(x => x.estado === 'ACTIVA' && Date.parse(x.fin) > Date.now()).map(x => ({ id: x.id, n: x.nombre, sub: 'hasta el ' + fechaCorta(x.fin), img: x.imagen }));
    return [];
  }
  /** Buscador para elegir el destino del botón (sirve con cientos de productos). */
  function cajaDestino(tipo, ref) {
    if (!tipo) return '<div data-ref-box data-tipo=""><input type="hidden" data-d="ref" value=""><p class="nota" style="margin:6px 0">Elija primero "Botón hacia".</p></div>';
    const o = ref ? destinos(tipo).find(x => x.id === ref) : null;
    return '<div data-ref-box data-tipo="' + tipo + '" class="ref-box"><input type="hidden" data-d="ref" value="' + esc(ref || '') + '">' +
      (ref ? '<div class="ref-elegido">' + img(o && o.img) + '<span>' + esc(o ? o.n : '(ya no está disponible: ' + ref + ')') + (o ? '<br><small>' + esc(o.sub) + '</small>' : '') + '</span>' +
        '<button type="button" class="btn chico" data-ref-cambiar>Cambiar</button></div>' :
        '<input type="search" data-ref-q placeholder="Buscar ' + (tipo === 'producto' ? 'producto por nombre, marca o código' : tipo === 'combo' ? 'combo' : 'promoción') + '…" autocomplete="off">' +
        '<div class="ref-res" hidden></div>') + '</div>';
  }
  function opcionesDestino(tipo, ref) {
    let l = [];
    if (tipo === 'producto') l = visibles().map(p => [p.mid, p.n + (p.m ? ' · ' + p.m : '')]);
    if (tipo === 'combo') l = (D.combos || []).filter(comboVigente).map(x => [x.id, x.nombre]);
    if (tipo === 'promo') l = (D.promociones || []).filter(x => x.estado === 'ACTIVA' && Date.parse(x.fin) > Date.now()).map(x => [x.id, x.nombre + ' (hasta ' + fechaCorta(x.fin) + ')']);
    l.sort((a, b) => a[1].localeCompare(b[1], 'es'));
    if (ref && !l.some(x => x[0] === ref)) l.unshift([ref, '(ya no está disponible: ' + ref + ')']);
    return '<option value="">Elegir…</option>' + l.map(x => '<option value="' + esc(x[0]) + '"' + (x[0] === ref ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('');
  }
  // ============================================================
  //  CÓDIGO QR (11.7.2) — generador propio, sin librerías de internet.
  //  Modo byte (UTF-8), corrección de errores M (~15 %), versiones 1 a 10 (hasta 213 bytes: sobra para un enlace).
  //  qrMatriz(texto) → matriz de booleanos (true = cuadrito negro). El PDF la dibuja en vectores.
  // ============================================================
  const QR_DATOS = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216];          // palabras de datos por versión (nivel M)
  const QR_EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];                 // palabras de corrección por bloque
  const QR_BLOQUES = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];                      // cantidad de bloques
  const QR_ALINEA = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  function qrGf() {
    const exp = new Array(512), log = new Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
    for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
    return { exp: exp, log: log, mul: (a, b) => a && b ? exp[log[a] + log[b]] : 0 };
  }
  const QR_GF = qrGf();
  function qrReed(datos, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) {
      const sig = new Array(gen.length + 1).fill(0);
      gen.forEach((c, j) => { sig[j] ^= c; sig[j + 1] ^= QR_GF.mul(c, QR_GF.exp[i]); });
      gen = sig;
    }
    const res = new Array(n).fill(0);
    datos.forEach(b => {
      const f = b ^ res.shift(); res.push(0);
      for (let j = 0; j < n; j++) res[j] ^= QR_GF.mul(gen[j + 1], f);
    });
    return res;
  }
  function qrMatriz(texto) {
    const bytes = Array.from(new TextEncoder().encode(String(texto)));
    let v = 1;
    while (v <= 10 && bytes.length + (v < 10 ? 2 : 3) > QR_DATOS[v]) v++;
    if (v > 10) throw new Error('Enlace demasiado largo para el QR.');
    // 1) bits: modo byte (0100) + largo + datos + fin + relleno
    const bits = [];
    const poner = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    poner(4, 4); poner(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => poner(b, 8));
    const cap = QR_DATOS[v] * 8;
    poner(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    const datos = [];
    for (let i = 0; i < bits.length; i += 8) datos.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0xEC; datos.length < QR_DATOS[v]; p ^= 0xEC ^ 0x11) datos.push(p);
    // 2) bloques + corrección + intercalado
    const nb = QR_BLOQUES[v], ec = QR_EC[v], cortos = nb - QR_DATOS[v] % nb, largoCorto = Math.floor(QR_DATOS[v] / nb);
    const bloques = [], ecs = [];
    for (let b = 0, k = 0; b < nb; b++) {
      const l = largoCorto + (b < cortos ? 0 : 1);
      bloques.push(datos.slice(k, k + l)); ecs.push(qrReed(datos.slice(k, k + l), ec)); k += l;
    }
    const final = [];
    for (let i = 0; i <= largoCorto; i++) bloques.forEach(bl => { if (i < bl.length) final.push(bl[i]); });
    for (let i = 0; i < ec; i++) ecs.forEach(e => final.push(e[i]));
    // 3) matriz: patrones fijos
    const n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(false));
    const fijo = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, on) => { m[y][x] = on; fijo[y][x] = true; };
    const buscador = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    };
    buscador(3, 3); buscador(n - 4, 3); buscador(3, n - 4);
    for (let i = 0; i < n; i++) { if (!fijo[6][i]) set(i, 6, i % 2 === 0); if (!fijo[i][6]) set(6, i, i % 2 === 0); }
    const al = QR_ALINEA[v];
    al.forEach(ay => al.forEach(ax => {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const formato = mask => {
      let d = (0 << 3) | mask, r = d;                       // nivel M = 00
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) set(8, i, ((b >>> i) & 1) === 1);
      set(8, 7, ((b >>> 6) & 1) === 1); set(8, 8, ((b >>> 7) & 1) === 1); set(7, 8, ((b >>> 8) & 1) === 1);
      for (let i = 9; i < 15; i++) set(14 - i, 8, ((b >>> i) & 1) === 1);
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, ((b >>> i) & 1) === 1);
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, ((b >>> i) & 1) === 1);
      set(8, n - 8, true);
    };
    formato(0);                                              // reserva las celdas de formato
    if (v >= 7) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) === 1, a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, on); set(c, a, on); }
    }
    // 4) datos en zigzag
    let i = 0;
    for (let der = n - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = der - j, arriba = ((der + 1) & 2) === 0, y = arriba ? n - 1 - vert : vert;
        if (!fijo[y][x] && i < final.length * 8) { m[y][x] = ((final[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    // 5) máscara: se prueban las 8 y se queda la de menor penalización
    const MASCARAS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
      (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const aplicar = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fijo[y][x] && MASCARAS[k](x, y)) m[y][x] = !m[y][x]; };
    const penal = () => {
      let p = 0;
      const lineas = get => {
        for (let a = 0; a < n; a++) {
          let run = 1;
          for (let b = 1; b <= n; b++) {
            if (b < n && get(a, b) === get(a, b - 1)) run++;
            else { if (run >= 5) p += run - 2; run = 1; }
          }
          for (let b = 0; b + 10 < n; b++) {
            const s = Array.from({ length: 11 }, (_, k) => get(a, b + k) ? 1 : 0).join('');
            if (s === '10111010000' || s === '00001011101') p += 40;
          }
        }
      };
      lineas((a, b) => m[a][b]); lineas((a, b) => m[b][a]);
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
      const negros = m.reduce((t, f) => t + f.filter(Boolean).length, 0);
      p += Math.floor(Math.abs(negros * 20 - n * n * 10) / (n * n)) * 10;
      return p;
    };
    let mejor = 0, menor = Infinity;
    for (let k = 0; k < 8; k++) { aplicar(k); formato(k); const p = penal(); if (p < menor) { menor = p; mejor = k; } aplicar(k); }
    aplicar(mejor); formato(mejor);
    return m;
  }
  // ============================================================
  //  PDF PROPIO (11.7.3): arma el archivo .pdf directo, sin librerías de afuera.
  //  Letras Helvetica (las trae todo lector de PDF), fotos en JPEG, QR en vectores y enlaces que se pueden tocar.
  //  Medidas en puntos (72 por pulgada), origen ARRIBA a la izquierda (se da vuelta al escribir).
  // ============================================================
  const PDF_ANCHOS = [[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]];   // Helvetica y Helvetica-Bold, códigos 32 a 255 (WinAnsi), en milésimas
  const PDF_CP = '\u20ac\u0000\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u0000\u017d\u0000\u0000\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u0000\u017e\u0178';   // letras de 0x80 a 0x9F en WinAnsi (€ … • – — ™ …)
  const pdfNum = n => (Math.round(n * 100) / 100).toString();
  const pdfRgb = hex => { const n = parseInt(String(hex || '#000000').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => pdfNum(v)).join(' '); };
  /** Texto a bytes WinAnsi (las letras que no existen ahí, como emojis, se quitan). */
  function pdfBytes(t) {
    const out = [];
    for (const ch of String(t == null ? '' : t).normalize('NFC').replace(/[→➜]/g, '->').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ')) {
      const c = ch.codePointAt(0);
      if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) out.push(c);
      else { const i = PDF_CP.indexOf(ch); if (i >= 0 && ch !== '\u0000') out.push(0x80 + i); }
    }
    return out;
  }
  function pdfAncho(t, tam, negrita) {
    const tb = PDF_ANCHOS[negrita ? 1 : 0];
    return pdfBytes(t).reduce((s, b) => s + (tb[b - 32] || 556), 0) * tam / 1000;
  }
  /** Parte el texto en líneas que entran en `ancho`; corta con "…" si pasa de `max` líneas. */
  function pdfPartir(t, ancho, tam, negrita, max) {
    const pal = String(t || '').split(/\s+/).filter(Boolean), l = [];
    let a = '';
    pal.forEach(w => {
      const p = a ? a + ' ' + w : w;
      if (pdfAncho(p, tam, negrita) > ancho && a) { l.push(a); a = w; } else a = p;
    });
    if (a) l.push(a);
    if (max && l.length > max) {
      const r = l.slice(0, max);
      let u = r[max - 1] + '…';
      while (u.length > 1 && pdfAncho(u, tam, negrita) > ancho) u = u.slice(0, -2) + '…';
      r[max - 1] = u;
      return r;
    }
    return l;
  }
  function Pdf(ancho, alto) {
    this.W = ancho; this.H = alto; this.paginas = []; this.imgs = []; this.p = null;
  }
  Pdf.prototype = {
    pagina() { this.p = { ops: [], enlaces: [] }; this.paginas.push(this.p); return this; },
    op(s) { this.p.ops.push(s); return this; },
    /** Rectángulo (con esquinas redondas si radio > 0). relleno/borde: color hex. */
    rect(x, y, w, h, o) {
      o = o || {};
      if (o.relleno) this.op(pdfRgb(o.relleno) + ' rg');
      if (o.borde) this.op(pdfRgb(o.borde) + ' RG ' + pdfNum(o.grosor || 0.75) + ' w');
      this.ruta(x, y, w, h, o.radio || 0);
      return this.op(o.relleno && o.borde ? 'B' : o.relleno ? 'f' : 'S');
    },
    ruta(x, y, w, h, r) {
      const Y = this.H - y - h;
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      if (!r) return this.op([x, Y, w, h].map(pdfNum).join(' ') + ' re');
      const k = r * 0.5523, X2 = x + w, Y2 = Y + h, n = pdfNum;
      return this.op(n(x + r) + ' ' + n(Y) + ' m ' + n(X2 - r) + ' ' + n(Y) + ' l ' + n(X2 - r + k) + ' ' + n(Y) + ' ' + n(X2) + ' ' + n(Y + r - k) + ' ' + n(X2) + ' ' + n(Y + r) + ' c ' +
        n(X2) + ' ' + n(Y2 - r) + ' l ' + n(X2) + ' ' + n(Y2 - r + k) + ' ' + n(X2 - r + k) + ' ' + n(Y2) + ' ' + n(X2 - r) + ' ' + n(Y2) + ' c ' +
        n(x + r) + ' ' + n(Y2) + ' l ' + n(x + r - k) + ' ' + n(Y2) + ' ' + n(x) + ' ' + n(Y2 - r + k) + ' ' + n(x) + ' ' + n(Y2 - r) + ' c ' +
        n(x) + ' ' + n(Y + r) + ' l ' + n(x) + ' ' + n(Y + r - k) + ' ' + n(x + r - k) + ' ' + n(Y) + ' ' + n(x + r) + ' ' + n(Y) + ' c h');
    },
    linea(x1, y1, x2, y2, color, grosor) {
      return this.op(pdfRgb(color) + ' RG ' + pdfNum(grosor || 0.75) + ' w ' + pdfNum(x1) + ' ' + pdfNum(this.H - y1) + ' m ' + pdfNum(x2) + ' ' + pdfNum(this.H - y2) + ' l S');
    },
    /** Texto en una línea. y = parte de arriba de la letra. al: left | center | right (x es el borde o el centro). */
    texto(t, x, y, o) {
      o = o || {};
      const tam = o.tam || 10, b = pdfBytes(t);
      if (!b.length) return this;
      const w = pdfAncho(t, tam, o.negrita);
      const xx = o.al === 'center' ? x - w / 2 : o.al === 'right' ? x - w : x;
      const hex = b.map(c => c.toString(16).padStart(2, '0')).join('');
      this.op('BT /' + (o.negrita ? 'F2' : 'F1') + ' ' + pdfNum(tam) + ' Tf ' + pdfRgb(o.color || '#1d2733') + ' rg ' + pdfNum(xx) + ' ' + pdfNum(this.H - y - tam * 0.78) + ' Td <' + hex + '> Tj ET');
      if (o.tachado) this.linea(xx - 1, y + tam * 0.42, xx + w + 1, y + tam * 0.42, o.tachado, Math.max(0.6, tam * 0.07));
      return this;
    },
    /** Varias líneas; devuelve la altura usada. */
    parrafo(lineas, x, y, o) {
      const ll = (o.lh || 1.22) * (o.tam || 10);
      lineas.forEach((l, i) => this.texto(l, x, y + i * ll, o));
      return lineas.length * ll;
    },
    /** Foto JPEG ya preparada: { bytes, w, h }. Se reutiliza si se dibuja dos veces. */
    imagen(img, x, y, w, h) {
      if (!img) return this;
      let i = this.imgs.indexOf(img);
      if (i < 0) { this.imgs.push(img); i = this.imgs.length - 1; }
      return this.op('q ' + pdfNum(w) + ' 0 0 ' + pdfNum(h) + ' ' + pdfNum(x) + ' ' + pdfNum(this.H - y - h) + ' cm /Im' + i + ' Do Q');
    },
    /** Recorta lo que se dibuje dentro de fn a un rectángulo redondeado. */
    recortar(x, y, w, h, r, fn) { this.op('q'); this.ruta(x, y, w, h, r); this.op('W n'); fn(); return this.op('Q'); },
    /** QR: matriz de qrMatriz(), cuadrado de `lado` puntos con margen blanco. */
    qr(m, x, y, lado) {
      const n = m.length, t = lado / (n + 2);
      this.rect(x, y, lado, lado, { relleno: '#ffffff' });
      this.op('0 0 0 rg');
      m.forEach((fila, r) => {
        let c = 0;
        while (c < n) {
          if (!fila[c]) { c++; continue; }
          let e = c; while (e < n && fila[e]) e++;
          this.op(pdfNum(x + (c + 1) * t) + ' ' + pdfNum(this.H - y - (r + 2) * t) + ' ' + pdfNum((e - c) * t + 0.02) + ' ' + pdfNum(t + 0.02) + ' re');
          c = e;
        }
      });
      return this.op('f');
    },
    /** Ícono de caja (el mismo de la tienda), en un cuadrado de `lado`. */
    iconoCaja(x, y, lado, color) {
      const k = lado / 24, P = (a, b) => pdfNum(x + a * k) + ' ' + pdfNum(this.H - y - b * k);
      return this.op('q ' + pdfRgb(color) + ' RG ' + pdfNum(Math.max(0.6, 2 * k)) + ' w 1 J 1 j ' +
        P(3, 7.5) + ' m ' + P(12, 3) + ' l ' + P(21, 7.5) + ' l ' + P(21, 16.5) + ' l ' + P(12, 21) + ' l ' + P(3, 16.5) + ' l h S ' +
        P(3, 7.5) + ' m ' + P(12, 12) + ' l ' + P(21, 7.5) + ' l S ' + P(12, 12) + ' m ' + P(12, 21) + ' l S Q');
    },
    enlace(x, y, w, h, url) { if (url) this.p.enlaces.push([x, this.H - y - h, x + w, this.H - y, url]); return this; },
    /** Arma el archivo. alFinal(pdf, índice, total) dibuja lo que va en cada página al terminar (pie con "página n de N"). */
    salida(alFinal) {
      if (alFinal) this.paginas.forEach((p, i) => { this.p = p; alFinal(this, i, this.paginas.length); });
      const enc = new TextEncoder(), partes = [], pos = [];
      let largo = 0;
      const poner = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); largo += b.length; };
      const objs = [];   // [texto antes, bytes del stream?, texto después]
      const nuevo = () => { objs.push(null); return objs.length; };
      const catalogo = nuevo(), raiz = nuevo(), f1 = nuevo(), f2 = nuevo();
      const imgIds = this.imgs.map(() => nuevo());
      const pagIds = this.paginas.map(p => ({ pag: nuevo(), cont: nuevo(), links: p.enlaces.map(() => nuevo()) }));
      objs[catalogo - 1] = ['<< /Type /Catalog /Pages ' + raiz + ' 0 R >>'];
      objs[raiz - 1] = ['<< /Type /Pages /Count ' + this.paginas.length + ' /Kids [' + pagIds.map(p => p.pag + ' 0 R').join(' ') + '] >>'];
      objs[f1 - 1] = ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
      objs[f2 - 1] = ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
      this.imgs.forEach((im, i) => { objs[imgIds[i] - 1] = ['<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>\nstream\n', im.bytes, '\nendstream']; });
      const recursos = '<< /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> /XObject << ' + imgIds.map((id, i) => '/Im' + i + ' ' + id + ' 0 R').join(' ') + ' >> >>';
      this.paginas.forEach((p, i) => {
        const ids = pagIds[i], c = enc.encode(p.ops.join('\n'));
        objs[ids.pag - 1] = ['<< /Type /Page /Parent ' + raiz + ' 0 R /MediaBox [0 0 ' + pdfNum(this.W) + ' ' + pdfNum(this.H) + '] /Resources ' + recursos + ' /Contents ' + ids.cont + ' 0 R' +
          (ids.links.length ? ' /Annots [' + ids.links.map(l => l + ' 0 R').join(' ') + ']' : '') + ' >>'];
        objs[ids.cont - 1] = ['<< /Length ' + c.length + ' >>\nstream\n', c, '\nendstream'];
        p.enlaces.forEach((e, k) => {
          const url = String(e[4]).replace(/[^\x21-\x7e]/g, ch => encodeURIComponent(ch)).replace(/[()\\]/g, ch => '\\' + ch);
          objs[ids.links[k] - 1] = ['<< /Type /Annot /Subtype /Link /Rect [' + e.slice(0, 4).map(pdfNum).join(' ') + '] /Border [0 0 0] /A << /S /URI /URI (' + url + ') >> >>'];
        });
      });
      poner('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
      objs.forEach((o, i) => { pos.push(largo); poner((i + 1) + ' 0 obj\n'); o.forEach(poner); poner('\nendobj\n'); });
      const xref = largo;
      poner('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join(''));
      poner('trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalogo + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
      return new Blob(partes, { type: 'application/pdf' });
    }
  };
  /** Foto → JPEG para el PDF, del tamaño de la caja (en píxeles), con fondo blanco. ajuste: contener | cubrir. gris: en blanco y negro (agotados). */
  function pdfFoto(im, wpx, hpx, o) {
    if (!im) return null;
    o = o || {};
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(wpx)); cv.height = Math.max(1, Math.round(hpx));
    const cx = cv.getContext('2d');
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
    const r = o.ajuste === 'cubrir' ? Math.max(cv.width / im.width, cv.height / im.height) : Math.min(cv.width / im.width, cv.height / im.height);
    const w = im.width * r, h = im.height * r;
    if (o.gris) cx.filter = 'grayscale(1) opacity(0.55)';
    try { cx.drawImage(im, (cv.width - w) / 2, (cv.height - h) / 2, w, h); } catch (e) { return null; }
    let datos;
    try { datos = cv.toDataURL('image/jpeg', 0.82).split(',')[1]; } catch (e) { return null; }   // foto de otro sitio sin permiso: va sin foto
    const bin = atob(datos), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes: bytes, w: cv.width, h: cv.height };
  }

  // ============================================================
  //  CATÁLOGO EN PDF (11.7.3): el archivo .pdf se arma aquí mismo y se descarga (o se comparte desde el celular).
  //  Portada editable: imagen y textos propios (la imagen NO se guarda: vive solo mientras el panel está abierto).
  // ============================================================
  const CAT_DEF = { titulo: '', nota: '', cat: '', marca: '', solo: 'todos', combos: true, agotados: true, qr: true, portada: true, tam: 'mediano', hoja: 'letter', orden: 'categoria',
    destacado: '', chico: '', ajuste: 'cubrir' };
  let catOpc = (() => { try { return Object.assign({}, CAT_DEF, JSON.parse(localStorage.getItem('tienda_catalogo') || '{}')); } catch (e) { return Object.assign({}, CAT_DEF); } })();
  let portadaImg = null;    // { im: Image, nombre } — no se guarda en ningún lado
  let ultimoPdf = null;     // { blob, nombre }
  const guardarCatOpc = () => { try { localStorage.setItem('tienda_catalogo', JSON.stringify(catOpc)); } catch (e) { /* sin almacenamiento */ } };
  function catalogoItems() {
    const o = catOpc;
    let prods = visibles().filter(p => (!o.cat || p.cat === o.cat) && (!o.marca || p.m === o.marca) && (o.agotados || p.disp !== 'AGOTADO') && (o.solo !== 'ofertas' || ofertaDe(p) || cajaDe(p)));
    prods = o.orden === 'nombre' ? prods.sort((a, b) => a.n.localeCompare(b.n, 'es'))
      : o.orden === 'tienda' ? prods.sort((a, b) => (n0(a.ord) || 1e9) - (n0(b.ord) || 1e9) || a.n.localeCompare(b.n, 'es'))
      : prods.sort((a, b) => (a.cat || 'zzz').localeCompare(b.cat || 'zzz', 'es') || a.n.localeCompare(b.n, 'es'));
    const combos = o.combos && !o.cat && !o.marca && o.solo !== 'ofertas' ? (D.combos || []).filter(comboVigente) : [];
    return { prods: prods, combos: combos };
  }
  function pCatalogo() {
    const vis = visibles(), c = D.config;
    const unicos = l => Array.from(new Set(l.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    const opc = (t, l, v) => '<option value="">' + t + '</option>' + l.map(x => '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
    const sel = (id, l, v) => '<select id="' + id + '">' + l.map(x => '<option value="' + x[0] + '"' + (x[0] === v ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select>';
    const chk = (id, t, v) => '<label class="check"><input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '> ' + t + '</label>';
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Catálogo PDF</h2><button class="btn prim" id="bCat">Descargar PDF</button></div>' +
      '<p class="nota">Arma un catálogo en PDF con fotos, precios, ofertas, cajas cerradas y combos, con el logo y los colores de la tienda. El archivo se descarga directo ' +
      '(en el celular puede compartirlo por WhatsApp). Cada producto lleva un <b>QR</b> y se puede tocar para abrirlo en la tienda. Los precios son los de hoy.</p>' +
      (!c.url_tienda ? '<p class="nota" style="color:#a3262a">Falta la dirección de la tienda (Apariencia → Enlaces): el catálogo saldrá sin QR ni enlaces.</p>' : '') +
      '<div class="tarjeta"><h3>Qué productos</h3><div class="fila">' +
      '<label class="campo">Categoría<select id="ctCat">' + opc('Todas', unicos(vis.map(p => p.cat)), catOpc.cat) + '</select></label>' +
      '<label class="campo">Marca<select id="ctMarca">' + opc('Todas', unicos(vis.map(p => p.m)), catOpc.marca) + '</select></label>' +
      '<label class="campo">Mostrar' + sel('ctSolo', [['todos', 'Todos'], ['ofertas', 'Solo con oferta o caja cerrada']], catOpc.solo) + '</label>' +
      '<label class="campo">Orden' + sel('ctOrden', [['categoria', 'Por categoría'], ['tienda', 'Como en la tienda (destacados y orden)'], ['nombre', 'Por nombre']], catOpc.orden) + '</label></div>' +
      '<div class="fila-btn">' + chk('ctCombos', 'Incluir combos', catOpc.combos) + chk('ctAgot', 'Incluir agotados (salen marcados "Agotado")', catOpc.agotados) + '</div>' +
      '<p class="nota" id="ctCuenta"></p></div>' +
      '<div class="tarjeta"><h3>Portada</h3>' + chk('ctPort', 'Con portada (logo, contacto y QR de la tienda)', catOpc.portada) +
      '<div id="ctPortOpc"><label class="campo">Título<input id="ctTit" maxlength="60" placeholder="Catálogo ' + esc(c.nombre_tienda || '') + '" value="' + esc(catOpc.titulo) + '"></label>' +
      '<label class="campo">Nota (opcional)<input id="ctNota" maxlength="140" placeholder="Ej: Precios válidos hasta el 31/01. Envíos a todo el país." value="' + esc(catOpc.nota) + '"></label>' +
      '<div class="campo"><b>Imagen de la portada</b> <small class="nota">(opcional, no se guarda: hágala en Canva u otro programa y elíjala aquí cada vez)</small>' +
      '<div class="foto" style="margin-top:6px"><img id="ctPImg" class="portada-prev" alt="" hidden><div><button type="button" class="btn chico" id="ctPElegir">Elegir imagen</button> ' +
      '<button type="button" class="btn chico peligro" id="ctPQuitar" hidden>Quitar</button><p class="nota">Horizontal, por ejemplo <b>1600 × 1000 px</b>. JPG o PNG.</p></div></div></div>' +
      '<div class="fila"><label class="campo">La imagen' + sel('ctAjuste', [['cubrir', 'Llena el espacio (recorta los bordes)'], ['contener', 'Se ve entera']], catOpc.ajuste) + '</label></div>' +
      '<label class="campo">Texto grande (opcional)<input id="ctDest" maxlength="80" placeholder="Ej: ¡Ofertas de fin de año!" value="' + esc(catOpc.destacado) + '"></label>' +
      '<label class="campo">Texto chico (opcional)<textarea id="ctChico" rows="2" maxlength="300" placeholder="Ej: Herramientas, pinturas y material eléctrico. Envíos a todo Santa Cruz.">' + esc(catOpc.chico) + '</textarea></label></div></div>' +
      '<div class="tarjeta"><h3>Cómo se ve</h3><div class="fila">' +
      '<label class="campo">Tamaño de las tarjetas' + sel('ctTam', [['grande', 'Grandes (2 por fila)'], ['mediano', 'Medianas (3 por fila)'], ['chico', 'Chicas (4 por fila)']], catOpc.tam) + '</label>' +
      '<label class="campo">Hoja' + sel('ctHoja', [['letter', 'Carta'], ['A4', 'A4']], catOpc.hoja) + '</label></div>' +
      '<div class="fila-btn">' + chk('ctQr', 'QR en cada producto', catOpc.qr) + '</div></div>' +
      '<div class="tarjeta" id="ctSalida" hidden><p id="ctEst" class="nota" style="margin:0"></p><div class="fila-btn" id="ctBotones" hidden>' +
      '<button type="button" class="btn prim" id="ctBajar">Descargar otra vez</button><button type="button" class="btn" id="ctComp" hidden>Compartir</button></div></div>';
    const leer = () => {
      catOpc = { titulo: $('#ctTit').value.trim(), nota: $('#ctNota').value.trim(), cat: $('#ctCat').value, marca: $('#ctMarca').value, solo: $('#ctSolo').value,
        orden: $('#ctOrden').value, combos: $('#ctCombos').checked, agotados: $('#ctAgot').checked, qr: $('#ctQr').checked, portada: $('#ctPort').checked,
        tam: $('#ctTam').value, hoja: $('#ctHoja').value, destacado: $('#ctDest').value.trim(), chico: $('#ctChico').value.trim(), ajuste: $('#ctAjuste').value };
      guardarCatOpc();
      $('#ctPortOpc').hidden = !catOpc.portada;
      const it = catalogoItems();
      $('#ctCuenta').textContent = it.prods.length + (it.prods.length === 1 ? ' producto' : ' productos') + (it.combos.length ? ' y ' + it.combos.length + (it.combos.length === 1 ? ' combo' : ' combos') : '') +
        ((catOpc.cat || catOpc.marca || catOpc.solo === 'ofertas') && catOpc.combos ? ' (con filtros no se agregan combos)' : '');
    };
    const verPortada = () => { const i = $('#ctPImg'); i.hidden = !portadaImg; $('#ctPQuitar').hidden = !portadaImg; if (portadaImg) i.src = portadaImg.im.src; };
    $('#cuerpo').addEventListener('input', leer); $('#cuerpo').addEventListener('change', leer);
    leer(); verPortada();
    $('#ctPElegir').onclick = () => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp';
      i.onchange = () => ocupado(null, async () => {
        if (!i.files[0]) return;
        const im = await prepararImagen(i.files[0], 2000);
        const x = await new Promise((ok, mal) => { const y = new Image(); y.onload = () => ok(y); y.onerror = () => mal(new Error('No se pudo abrir la imagen.')); y.src = im.dataUrl; });
        portadaImg = { im: x, nombre: i.files[0].name }; verPortada(); avisar('Imagen elegida (no se guarda)');
      });
      i.click();
    };
    $('#ctPQuitar').onclick = () => { portadaImg = null; verPortada(); };
    const mostrarSalida = () => {
      if (!ultimoPdf) return;
      $('#ctBotones').hidden = false;
      $('#ctBajar').onclick = () => bajarPdf(ultimoPdf);
      const fl = new File([ultimoPdf.blob], ultimoPdf.nombre, { type: 'application/pdf' });
      const s = $('#ctComp');
      s.hidden = !(navigator.canShare && navigator.canShare({ files: [fl] }));
      s.onclick = () => navigator.share({ files: [fl], title: ultimoPdf.nombre }).catch(() => { /* cancelado */ });
    };
    $('#bCat').onclick = ev => ocupado(ev.target, async () => {
      leer();
      const it = catalogoItems();
      if (!it.prods.length && !it.combos.length) throw new Error('No hay productos con esos filtros.');
      $('#ctSalida').hidden = false; $('#ctBotones').hidden = true;
      const est = t => { $('#ctEst').textContent = t; };
      const blob = await armarCatalogoPdf(it, est);
      const tienda = String(D.config.nombre_tienda || 'tienda').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
      ultimoPdf = { blob: blob, nombre: 'catalogo-' + tienda + '-' + new Date().toISOString().slice(0, 10) + '.pdf' };
      est('Listo: ' + ultimoPdf.nombre + ' (' + Math.max(1, Math.round(blob.size / 1024)) + ' KB).');
      bajarPdf(ultimoPdf); mostrarSalida();
    });
    if (ultimoPdf) { $('#ctSalida').hidden = false; $('#ctEst').textContent = 'Último: ' + ultimoPdf.nombre; mostrarSalida(); }
  }
  function bajarPdf(x) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(x.blob); a.download = x.nombre;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  /** Arma el PDF del catálogo. est(texto) muestra el avance. */
  async function armarCatalogoPdf(it, est) {
    const c = D.config, C = colores(), o = catOpc;
    const carta = o.hoja !== 'A4', W = carta ? 612 : 595.28, H = carta ? 792 : 841.89, M = 28;
    const pdf = new Pdf(W, H);
    const base = String(c.url_tienda || ''), urlDe = id => base ? base + '#p=' + encodeURIComponent(id) : '';
    const tel = String(c.whatsapp || '').replace(/^591(\d{8})$/, '+591 $1');
    const hoy = new Date().toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const publicar = String(c.precios_publicar || '').split(',').map(x => x.trim()).filter(Boolean);
    const cols = o.tam === 'grande' ? 2 : o.tam === 'chico' ? 4 : 3, gap = 8, cw = (W - 2 * M - gap * (cols - 1)) / cols;
    const ph = cols === 2 ? 150 : cols === 4 ? 84 : 112, qrS = cols === 2 ? 60 : cols === 4 ? 42 : 50, pad = 6, nTam = cols === 4 ? 8 : 9.5;
    const GRIS = '#5b6573', ROJO = '#c0392b';
    // ---- fotos (de a 6 a la vez)
    const urls = new Set();
    it.prods.forEach(p => { if (p.img) urls.add(p.img); if (p.ic && cajaDe(p)) urls.add(p.ic); });
    it.combos.forEach(x => { const u = x.imagen || ((porId((itemsCombo(x)[0] || {}).id) || {}).img); if (u) urls.add(u); });
    if (c.logo) urls.add(c.logo);
    const lista = Array.from(urls), ims = new Map();
    let hechas = 0;
    est('Preparando fotos… 0 de ' + lista.length);
    for (let i = 0; i < lista.length; i += 6) {
      await Promise.all(lista.slice(i, i + 6).map(async u => { ims.set(u, await cargarFoto(u)); hechas++; est('Preparando fotos… ' + hechas + ' de ' + lista.length); }));
    }
    const jpegs = new Map();
    const jpeg = (u, w, h, gris, ajuste) => {
      const k = u + '|' + Math.round(w) + 'x' + Math.round(h) + (gris ? 'g' : '') + (ajuste || '');
      if (!jpegs.has(k)) jpegs.set(k, pdfFoto(ims.get(u), w * 2, h * 2, { gris: gris, ajuste: ajuste }));
      return jpegs.get(k);
    };
    est('Armando el PDF…');
    // ---- portada
    if (o.portada) {
      pdf.pagina();
      pdf.rect(M, M, W - 2 * M, 112, { relleno: C.c1, radio: 10 });
      let tx = M + 20;
      const logo = c.logo && ims.get(c.logo);
      if (logo) {
        pdf.rect(M + 16, M + 14, 84, 84, { relleno: '#ffffff', radio: 10 });
        const r = Math.min(76 / logo.width, 76 / logo.height), lw = logo.width * r, lh = logo.height * r;
        pdf.imagen(jpeg(c.logo, lw, lh), M + 16 + (84 - lw) / 2, M + 14 + (84 - lh) / 2, lw, lh);
        tx = M + 116;
      }
      let nt = 30; const nom = c.nombre_tienda || '';
      while (nt > 14 && pdfAncho(nom, nt, true) > W - M - 16 - tx) nt -= 1;
      pdf.texto(nom, tx, M + (c.slogan ? 30 : 42), { tam: nt, negrita: true, color: C.t1 });
      if (c.slogan) pdf.parrafo(pdfPartir(c.slogan, W - M - 16 - tx, 12, false, 2), tx, M + 34 + nt, { tam: 12, color: C.t1 });
      let y = M + 132;
      const tit = o.titulo || 'Catálogo ' + (c.nombre_tienda || '');
      y += pdf.parrafo(pdfPartir(tit, W - 2 * M, 24, true, 2), M, y, { tam: 24, negrita: true, color: C.c1, lh: 1.15 }) + 4;
      if (o.nota) y += pdf.parrafo(pdfPartir(o.nota, W - 2 * M, 12, false, 3), M, y, { tam: 12 }) + 2;
      pdf.texto('Precios al ' + hoy, M, y, { tam: 9, color: GRIS }); y += 18;
      // contacto abajo
      const yc = H - M - 120;
      pdf.linea(M, yc, W - M, yc, C.c2, 2.5);
      let yy = yc + 16;
      if (tel) { pdf.texto('Pedidos por WhatsApp', M, yy, { tam: 11, negrita: true }); yy += 15; pdf.texto(tel, M, yy, { tam: 26, negrita: true, color: C.c1 }); yy += 32;
        pdf.enlace(M, yc + 14, 260, 48, 'https://wa.me/' + c.whatsapp); }
      [c.direccion, c.horario].filter(Boolean).forEach(t => { pdf.texto(pdfPartir(t, W - 2 * M - 130, 10, false, 1)[0], M, yy, { tam: 10 }); yy += 13; });
      if (base) {
        pdf.qr(qrMatriz(base), W - M - 100, yc + 8, 100); pdf.enlace(W - M - 100, yc + 8, 100, 100, base);
        pdf.texto('Escanee para ver la tienda', W - M - 50, yc + 110, { tam: 8, al: 'center', color: GRIS });
      }
      // aviso para mayoristas, arriba del contacto
      let libreFin = yc - 12;
      if (c.texto_mayoristas) {
        const l = pdfPartir(c.texto_mayoristas, W - 2 * M - 28, 10.5, false, 4), h = l.length * 13 + 16;
        const ym = yc - 12 - h;
        pdf.rect(M, ym, W - 2 * M, h, { relleno: '#f4f5f7', radio: 6 }); pdf.rect(M, ym, 6, h, { relleno: C.c2 });
        pdf.parrafo(l, M + 18, ym + 8, { tam: 10.5, lh: 1.24 });
        libreFin = ym - 12;
      }
      // espacio libre: imagen propia + textos
      const dl = o.destacado ? pdfPartir(o.destacado, W - 2 * M, 22, true, 3) : [], cl = o.chico ? pdfPartir(o.chico, W - 2 * M - 20, 11.5, false, 4) : [];
      const th = (dl.length ? dl.length * 25 + 4 : 0) + (cl.length ? cl.length * 15 : 0);
      const libre = libreFin - y;
      if (portadaImg && libre - th - 10 > 60) {
        const ih = libre - th - (th ? 12 : 0);
        const im = portadaImg.im;
        let iw = W - 2 * M, ihh = ih, ix = M, iy = y;
        if (o.ajuste === 'contener') { const r = Math.min(iw / im.width, ih / im.height); iw = im.width * r; ihh = im.height * r; ix = M + (W - 2 * M - iw) / 2; }
        const j = pdfFoto(im, Math.min(2000, iw * 2.2), Math.min(2000 * ihh / iw, ihh * 2.2), { ajuste: o.ajuste === 'contener' ? 'contener' : 'cubrir' });
        pdf.recortar(ix, iy, iw, ihh, 10, () => pdf.imagen(j, ix, iy, iw, ihh));
        y += ihh + 12;
      } else if (th) y += Math.max(0, (libre - th) / 2);
      if (dl.length) y += pdf.parrafo(dl, W / 2, y, { tam: 22, negrita: true, color: C.c1, al: 'center', lh: 1.14 }) + 4;
      if (cl.length) pdf.parrafo(cl, W / 2, y, { tam: 11.5, al: 'center', lh: 1.3 });
    }
    // ---- tarjetas
    const anchoTxt = cw - pad * 2;
    function medir(t) {
      const p = t.p, x = t.x;
      t.nombre = pdfPartir(x ? x.nombre : p.n, anchoTxt, nTam, true, 3);
      t.alto = pad + ph + 6 + (p && p.m ? 10 : 0) + t.nombre.length * nTam * 1.18 + 10;
      if (x) { t.incluye = pdfPartir('Incluye: ' + t.its.map(i => i.cant + ' × ' + i.p.n).join(', '), anchoTxt, 7, false, 4); t.alto += t.incluye.length * 8.6; }
      if (t.cc) { t.cajaL = pdfPartir(t.cc.t + (t.cc.pa ? ' · antes ' + bs(t.cc.pa) : ''), anchoTxt - 20, 7.5, true, 3); t.alto += t.cajaL.length * 9 + 8; }
      const precioH = (t.tachar ? 10 : 0) + (cols === 4 ? 16 : 19) + t.extras.length * 8.6;
      const qrH = o.qr && base ? qrS + 8 : 0;
      t.alto += Math.max(precioH, qrH) + pad;
      return t;
    }
    const tarjetas = (lst, tipo) => lst.map(z => {
      if (tipo === 'combo') {
        const its = itemsCombo(z).map(i => ({ p: porId(i.id), cant: i.cant })).filter(i => i.p);
        const sep = its.reduce((s, i) => s + n0(i.p.p) * i.cant, 0), pr = n0(z.precio);
        return medir({ x: z, its: its, img: z.imagen || (its[0] ? its[0].p.img : ''), precio: pr, tachar: sep > pr ? sep : 0, rojo: true, suf: '',
          chips: [['Combo', C.c1, C.t1]], extras: [sep > pr ? 'Ahorra ' + bs(sep - pr) : '', z.fin ? 'Hasta el ' + fechaCorta(z.fin) : ''].filter(Boolean), url: urlDe(z.id), qr: z.id });
      }
      const p = z, of = ofertaDe(p), cc = cajaDe(p), ag = p.disp === 'AGOTADO';
      const pr = of ? of.n : p.p;
      const pieza = p.pz && p.pp > 0 ? (of && p.p > 0 ? Math.round(p.pp * of.n / p.p * 100) / 100 : p.pp) : 0;
      const otros = publicar.map(k => ({ n: nombreTipoPrecio(k), v: n0((p.ex || {})[k]) })).filter(e => e.v > 0);
      const chips = [];
      if (ag) chips.push(['Agotado', '#555555', '#ffffff']);
      else if (of) chips.push(['Oferta' + (of.x.fin ? ' hasta el ' + fechaCorta(of.x.fin).slice(0, 5) : ''), ROJO, '#ffffff']);
      if (cc && !ag) chips.push(['Caja cerrada' + (cc.fin ? ' hasta el ' + fechaCorta(cc.fin).slice(0, 5) : ''), C.c1, C.t1]);
      return medir({ p: p, cc: cc, ag: ag, img: p.img, precio: pr, tachar: of ? p.p : 0, rojo: !!of, suf: pr > 0 ? (p.pz ? ' c/' + String(p.u || 'unidad').toLowerCase() : ' c/u') : '',
        chips: chips, ic: cc && p.ic ? p.ic : '',
        extras: [pieza ? 'Por pieza ' + bs(pieza) : ''].concat(otros.map(e => e.n + ': ' + bs(e.v)),
          [p.may || (p.caja && !cc) ? 'Precio por ' + (p.may && p.caja && !cc ? 'mayor y caja' : p.may ? 'mayor' : 'caja') + ': consulte' : '']).filter(Boolean),
        url: urlDe(p.mid || p.c), qr: p.mid || p.c });
    });
    function dibujar(t, x, y, alto) {
      pdf.rect(x, y, cw, alto, { relleno: '#ffffff', borde: '#d7dbe1', radio: 6, grosor: 0.7 });
      const j = t.img ? jpeg(t.img, cw - 12, ph - 8, t.ag) : null;
      if (j) pdf.imagen(j, x + 6, y + 4, cw - 12, ph - 8); else pdf.texto('Sin foto', x + cw / 2, y + ph / 2 - 4, { tam: 8, al: 'center', color: '#9aa3ad' });
      if (t.ic) {
        const s = Math.min(ph * 0.42, cw * 0.36), bx = x + cw - s - 6, by = y + ph - s - 4;
        pdf.rect(bx, by, s, s, { relleno: '#ffffff', borde: C.c1, radio: 5, grosor: 1.2 });
        const jb = jpeg(t.ic, s - 6, s - 6, false); if (jb) pdf.imagen(jb, bx + 3, by + 3, s - 6, s - 6);
      }
      let cxp = x + 6;
      t.chips.forEach(ch => {
        const w = pdfAncho(ch[0], 6.5, true) + 9;
        if (cxp + w > x + cw - 4) return;
        pdf.rect(cxp, y + 6, w, 11, { relleno: ch[1], radio: 5.5 }); pdf.texto(ch[0], cxp + 4.5, y + 8.2, { tam: 6.5, negrita: true, color: ch[2] });
        cxp += w + 3;
      });
      pdf.linea(x, y + ph, x + cw, y + ph, '#eef0f3', 0.7);
      let yy = y + ph + 6;
      const tx = x + pad;
      if (t.p && t.p.m) { pdf.texto(t.p.m.toUpperCase(), tx, yy, { tam: 6.5, color: GRIS }); yy += 10; }
      yy += pdf.parrafo(t.nombre, tx, yy, { tam: nTam, negrita: true, lh: 1.18 });
      pdf.texto(t.x ? '' : 'Cód. ' + (t.p.c || ''), tx, yy + 1, { tam: 6.5, color: GRIS }); yy += t.x ? 2 : 10;
      if (t.incluye) yy += pdf.parrafo(t.incluye, tx, yy, { tam: 7, color: '#3a4552', lh: 1.23 });
      if (t.cajaL) {
        const h = t.cajaL.length * 9 + 6;
        pdf.rect(tx, yy + 1, anchoTxt, h, { relleno: '#f0f2f6', radio: 4 });
        pdf.iconoCaja(tx + 3, yy + 3, 13, C.c1);
        pdf.parrafo(t.cajaL, tx + 19, yy + 4, { tam: 7.5, negrita: true, color: C.c1, lh: 1.2 });
        yy += h + 2;
      }
      // precio abajo a la izquierda, QR abajo a la derecha
      const conQr = o.qr && base, pb = y + alto - pad;
      if (conQr) {
        pdf.qr(qrMatriz(t.url), x + cw - pad - qrS, pb - qrS - 7, qrS);
        pdf.texto('Ver y pedir', x + cw - pad - qrS / 2, pb - 6, { tam: 5.5, al: 'center', color: GRIS });
      }
      const pt = cols === 4 ? 12 : 15;
      let yp = pb - t.extras.length * 8.6 - pt - (t.tachar ? 10 : 0);
      if (t.tachar) { pdf.texto(bs(t.tachar), tx, yp, { tam: 7.5, color: GRIS, tachado: GRIS }); yp += 10; }
      if (t.precio > 0) {
        pdf.texto(bs(t.precio), tx, yp, { tam: pt, negrita: true, color: t.rojo ? ROJO : C.c1 });
        if (t.suf) pdf.texto(t.suf, tx + pdfAncho(bs(t.precio), pt, true) + 1, yp + pt * 0.3, { tam: 7, color: GRIS });
      } else pdf.texto('Consultar precio', tx, yp + 3, { tam: 9, negrita: true, color: GRIS });
      yp += pt + 4;
      t.extras.forEach(e => { pdf.texto(pdfPartir(e, cw - pad * 2 - (conQr ? qrS + 4 : 0), 7, false, 1)[0], tx, yp, { tam: 7, color: '#3a4552' }); yp += 8.6; });
      pdf.enlace(x, y, cw, alto, t.url);
    }
    // ---- grupos en páginas
    const grupos = [];
    if (o.orden === 'categoria') {
      const g = new Map();
      it.prods.forEach(p => { const k = p.cat || 'Otros'; if (!g.has(k)) g.set(k, []); g.get(k).push(p); });
      g.forEach((l, k) => grupos.push([k, tarjetas(l, 'p')]));
    } else if (it.prods.length) grupos.push(['Productos', tarjetas(it.prods, 'p')]);
    if (it.combos.length) grupos.push(['Combos', tarjetas(it.combos, 'combo')]);
    const yMax = H - M - 16;
    let y = H;   // obliga a abrir página
    const nueva = () => { pdf.pagina(); y = M; };
    grupos.forEach(g => {
      const filas = [];
      for (let i = 0; i < g[1].length; i += cols) filas.push(g[1].slice(i, i + cols));
      filas.forEach((f, i) => {
        const alto = Math.max.apply(null, f.map(t => t.alto));
        const cab = i === 0 ? 30 : 0;
        if (y + cab + alto > yMax) { nueva(); if (i > 0) { pdf.rect(M, y, W - 2 * M, 20, { relleno: C.c1, radio: 5 }); pdf.texto(g[0] + ' (continúa)', M + 10, y + 5, { tam: 11, negrita: true, color: C.t1 }); y += 28; } }
        if (i === 0) { pdf.rect(M, y, W - 2 * M, 22, { relleno: C.c1, radio: 5 }); pdf.texto(g[0], M + 10, y + 5.5, { tam: 12.5, negrita: true, color: C.t1 }); y += 30; }
        f.forEach((t, k) => dibujar(t, M + k * (cw + gap), y, alto));
        y += alto + gap;
      });
      y += 4;
    });
    const pie = (c.nombre_tienda || '') + (tel ? ' · WhatsApp ' + tel : '') + (base ? ' · ' + base.replace(/^https:\/\//, '') : '');
    return pdf.salida((d, i, n) => {
      if (o.portada && i === 0) return;
      d.linea(M, H - M - 8, W - M, H - M - 8, C.c2, 1.2);
      d.texto(pdfPartir(pie, W - 2 * M - 190, 7, false, 1)[0] || '', M, H - M - 3, { tam: 7, color: GRIS });
      d.texto('Precios al ' + hoy + ', sujetos a cambio y a stock · Página ' + (i + 1) + ' de ' + n, W - M, H - M - 3, { tam: 7, color: GRIS, al: 'right' });
    });
  }

  function pCarruseles() {
    const l = listaCarr(), sec = seccionesDe();
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Carruseles</h2><button class="btn prim" id="bNuevoCarr">Nuevo carrusel</button></div>' +
      '<p class="nota">Un carrusel es una franja de imágenes que pasan una tras otra en la portada. Cada imagen puede llevar un texto y un botón a un producto, ' +
      'un combo o una promoción. Puede tener varios carruseles; su lugar en la portada se ordena en <b>Apariencia → Secciones</b>.</p>' +
      (!l.length ? '<p class="vacio">Todavía no hay carruseles.</p>' : '<div class="lista">' + l.map(c => {
        const visible = c.activo !== false && sec.indexOf('carrusel:' + c.id) >= 0;
        return '<div class="item" style="grid-template-columns:auto 1fr auto">' + img((c.diapositivas[0] || {}).img) + '<div><b>' + esc(c.titulo || 'Carrusel sin título') + '</b><small>' +
          c.diapositivas.length + ' imagen' + (c.diapositivas.length === 1 ? '' : 'es') + ' · ' + (c.auto ? 'pasa solo cada ' + c.auto + ' s' : 'no pasa solo') + '</small> ' +
          (visible ? '<span class="chip ok">En la portada</span>' : c.activo === false ? '<span class="chip gris">Desactivado</span>' : '<span class="chip poco">No se muestra (actívelo en Apariencia → Secciones)</span>') + '</div>' +
          '<div class="acc"><button class="btn chico" data-c-ed="' + esc(c.id) + '">Editar</button><button class="btn chico" data-c-act="' + esc(c.id) + '">' + (c.activo === false ? 'Activar' : 'Desactivar') + '</button>' +
          '<button class="btn chico peligro" data-c-del="' + esc(c.id) + '">Quitar</button></div></div>';
      }).join('') + '</div>');
    $('#bNuevoCarr').onclick = () => formCarrusel(null);
    $('#cuerpo').onclick = ev => {
      const b = ev.target.closest('[data-c-ed],[data-c-act],[data-c-del]'); if (!b) return;
      const id = b.dataset.cEd || b.dataset.cAct || b.dataset.cDel, c = l.find(x => x.id === id);
      if (b.dataset.cEd) return formCarrusel(c);
      ocupado(b, async () => {
        if (b.dataset.cDel && !confirm('¿Quitar el carrusel "' + (c.titulo || 'sin título') + '" de la tienda?')) return;
        const lista = listaCarr().filter(x => x.id !== id);
        if (b.dataset.cAct) lista.push(Object.assign({}, c, { activo: c.activo === false }));
        await guardarCarr(lista, b.dataset.cDel ? seccionesDe().filter(x => x !== 'carrusel:' + id) : null);
        avisar('Listo'); await cargar();
      });
    };
  }
  function formCarrusel(x) {
    const c = x ? JSON.parse(JSON.stringify(x)) : { id: '', titulo: '', activo: true, auto: 6, diapositivas: [{ img: '', texto: '', sub: '', tipo: '', ref: '' }] };
    let dias = c.diapositivas.slice();
    const el = panel(x ? 'Editar carrusel' : 'Nuevo carrusel',
      '<label class="campo">Título sobre el carrusel (opcional)<input id="cT" maxlength="60" value="' + esc(c.titulo) + '" placeholder="Ej: Lo más buscado del mes"></label>' +
      '<div class="fila"><label class="campo">Pasa solo<select id="cAuto">' + [[0, 'No, solo con flechas o el dedo'], [4, 'Cada 4 segundos'], [6, 'Cada 6 segundos'], [8, 'Cada 8 segundos'], [10, 'Cada 10 segundos']]
        .map(o => '<option value="' + o[0] + '"' + (Number(c.auto) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' +
      '<label class="check" style="align-self:end"><input type="checkbox" id="cAct"' + (c.activo !== false ? ' checked' : '') + '> Activo</label></div>' +
      '<div id="cDias"></div><button type="button" class="btn chico" id="cMas">+ Agregar imagen</button>' +
      '<p class="nota">Si una imagen lleva un producto o combo y no sube foto, se usa la foto del producto. Si el producto deja de estar en la tienda o la promoción termina, el botón se quita solo.</p>',
      async el2 => {
        leer();
        const nueva = { id: c.id || 'CAR-' + Date.now().toString(36), titulo: $('#cT', el2).value.trim(), activo: $('#cAct', el2).checked, auto: Number($('#cAuto', el2).value), diapositivas: dias };
        if (!nueva.diapositivas.some(d => d.img || d.texto || d.ref)) throw new Error('Agregue al menos una imagen, un texto o un producto.');
        const lista = listaCarr().filter(y => y.id !== nueva.id).concat([nueva]);
        let sec = null;
        if (!c.id) { sec = seccionesDe(); sec.unshift('carrusel:' + nueva.id); }   // nuevo: va primero en la portada
        await guardarCarr(lista, sec);
        avisar(x ? 'Carrusel guardado' : 'Carrusel creado: quedó primero en la portada (puede moverlo en Apariencia)');
      }, x ? 'Guardar' : 'Crear carrusel');
    const caja = $('#cDias', el);
    function leer() {
      const filas = $$('[data-dia]', caja);
      if (filas.length) dias = filas.map(r => ({ img: $('input[type=hidden]', r).value, texto: $('[data-d="texto"]', r).value.trim(), sub: $('[data-d="sub"]', r).value.trim(),
        tipo: $('[data-d="tipo"]', r).value, ref: $('[data-d="ref"]', r).value }));
    }
    function pintar() {
      caja.innerHTML = dias.map((d, i) => '<div class="ban-fila" data-dia="' + i + '"><div class="pub-cab"><b>Imagen ' + (i + 1) + '</b><span class="fila-btn">' +
        '<button type="button" class="btn chico" data-mv="' + i + '|-1"' + (i ? '' : ' disabled') + ' aria-label="Subir">↑</button><button type="button" class="btn chico" data-mv="' + i + '|1"' + (i < dias.length - 1 ? '' : ' disabled') + ' aria-label="Bajar">↓</button>' +
        '<button type="button" class="btn chico peligro" data-q="' + i + '">Quitar</button></span></div>' +
        fotoCampo('cdImg' + i, d.img, 'Foto (opcional)', '1200 × 500 px (horizontal; en el celular se recortan los lados: deje lo importante al centro)') +
        '<label class="campo">Texto grande<input data-d="texto" maxlength="120" value="' + esc(d.texto) + '" placeholder="Ej: Herramientas para tu taller"></label>' +
        '<label class="campo">Texto chico (opcional)<input data-d="sub" maxlength="200" value="' + esc(d.sub) + '"></label>' +
        '<div class="fila"><label class="campo">Botón hacia<select data-d="tipo"><option value="">Sin botón</option><option value="producto">Un producto</option><option value="combo">Un combo</option><option value="promo">Una promoción</option></select></label>' +
        '<div class="campo"><span>Cuál</span>' + cajaDestino(d.tipo, d.ref) + '</div></div></div>').join('');
      $$('[data-d="tipo"]', caja).forEach((s, i) => { s.value = dias[i].tipo || ''; });
      fotoConectar(caja, () => 'carrusel-' + ($('#cT', el).value || 'imagen'));
      $('#cMas', el).disabled = dias.length >= 12;
    }
    caja.addEventListener('change', ev => {
      if (ev.target.dataset.d !== 'tipo') return;
      const r = ev.target.closest('[data-dia]'), box = $('[data-ref-box]', r);
      box.outerHTML = cajaDestino(ev.target.value, '');
      const q = $('[data-ref-q]', r); if (q) q.focus();
    });
    caja.addEventListener('input', ev => {
      if (!ev.target.matches('[data-ref-q]')) return;
      const box = ev.target.closest('[data-ref-box]'), res = $('.ref-res', box), tipo = box.dataset.tipo;
      const q = norm(ev.target.value).split(/\s+/).filter(Boolean);
      const l = q.length ? destinos(tipo).filter(o => q.every(w => norm(o.n + ' ' + o.sub + ' ' + o.id).indexOf(w) >= 0)).slice(0, 20) : [];
      res.hidden = !q.length;
      res.innerHTML = l.map(o => '<button type="button" data-ref-pick="' + esc(o.id) + '">' + img(o.img) + '<span>' + esc(o.n) + '<br><small>' + esc(o.sub) + '</small></span></button>').join('') ||
        '<p class="nota" style="padding:8px;margin:0">Nada coincide.</p>';
    });
    caja.addEventListener('click', ev => {
      const pick = ev.target.closest('[data-ref-pick]'), cambiar = ev.target.closest('[data-ref-cambiar]');
      if (!pick && !cambiar) return;
      const box = ev.target.closest('[data-ref-box]'), fila = box.closest('[data-dia]');
      box.outerHTML = cajaDestino(box.dataset.tipo, pick ? pick.dataset.refPick : '');
      if (cambiar) { const nuevo = $('[data-ref-q]', fila); if (nuevo) nuevo.focus(); }
    }, true);
    caja.addEventListener('click', ev => {
      const q = ev.target.closest('[data-q]'), mv = ev.target.closest('[data-mv]');
      if (!q && !mv) return;
      leer();
      if (q) dias.splice(+q.dataset.q, 1);
      if (mv) { const [i, d] = mv.dataset.mv.split('|').map(Number); [dias[i], dias[i + d]] = [dias[i + d], dias[i]]; }
      pintar();
    });
    $('#cMas', el).onclick = () => { leer(); if (dias.length < 12) dias.push({ img: '', texto: '', sub: '', tipo: '', ref: '' }); pintar(); };
    pintar();
  }

  // ============================================================
  //  TEMPORADAS (11.6.7): la tienda cambia sola de aspecto entre dos fechas
  // ============================================================
  const SECC_TEMP = [['', 'Igual que siempre'], ['promociones,combos,destacados,nuevo_stock,todos', 'Promociones y combos primero'],
    ['combos,promociones,destacados,nuevo_stock,todos', 'Combos primero'], ['destacados,promociones,combos,nuevo_stock,todos', 'Destacados primero']];
  const temporadas = () => leerJSON(D.config.tpl_temporadas, []).filter(t => t && t.id);
  const urlTienda = () => D.config.url_tienda || location.href.replace(/admin\/.*$/, '');
  function estadoTemp(t, ganadora) {
    const ahora = Date.now(), d = Date.parse(t.desde), h = Date.parse(t.hasta);
    if (t.activa === false) return '<span class="chip gris">Desactivada</span>';
    if (ahora > h) return '<span class="chip gris">Terminada</span>';
    if (ahora < d) return '<span class="chip poco">Programada</span>';
    return ganadora ? '<span class="chip ok">En la tienda ahora</span>' : '<span class="chip poco">Vigente, pero gana otra</span>';
  }
  function ganadora(lista) {
    const ahora = Date.now(); let g = null;
    lista.filter(t => t.activa !== false && Date.parse(t.desde) <= ahora && ahora <= Date.parse(t.hasta)).forEach(t => { if (!g || Date.parse(t.desde) > Date.parse(g.desde)) g = t; });
    return g;
  }
  async function guardarTemporadas(lista) {
    await api('guardarConfig', { valores: { tpl_temporadas: JSON.stringify(lista) } });
  }
  function pTemporadas() {
    const l = temporadas().sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
    const g = ganadora(l);
    const cruces = l.filter(a => a.activa !== false).some(a => l.some(b => b !== a && b.activa !== false && Date.parse(a.desde) < Date.parse(b.hasta) && Date.parse(b.desde) < Date.parse(a.hasta)));
    $('#cuerpo').innerHTML = '<div class="barra-acc"><h2>Temporadas</h2><button class="btn prim" id="bNuevaT">Nueva temporada</button></div>' +
      '<p class="nota">Una temporada cambia el aspecto de la tienda entre dos fechas (Navidad, Día del Padre, aniversario…): colores, portada con varias imágenes, ' +
      'una franja de aviso arriba y un sello en los productos. Empieza y termina <b>sola</b>; fuera de las fechas la tienda se ve como en Apariencia. ' +
      'El cambio puede tardar hasta 5 minutos en verse.</p>' +
      (cruces ? '<p class="nota" style="color:#a3262a">Hay temporadas con fechas que se cruzan: en esos días se usa la que empezó último.</p>' : '') +
      (!l.length ? '<p class="vacio">Todavía no hay temporadas.</p>' : '<div class="lista">' + l.map(t => '<div class="item" style="grid-template-columns:1fr auto"><div><b>' + esc(t.nombre) + '</b>' +
        '<small>' + fechaTxt(t.desde) + ' → ' + fechaTxt(t.hasta) + '</small><small>' + esc([t.cambios && (t.cambios.color_principal || t.cambios.tema) ? 'colores/tema' : '', (t.banners || []).length ? (t.banners.length + (t.banners.length === 1 ? ' imagen' : ' imágenes') + ' de portada') : '',
          t.aviso && t.aviso.texto ? 'franja de aviso' : '', t.sello && t.sello.texto ? 'sello "' + t.sello.texto + '"' : ''].filter(Boolean).join(' · ') || 'sin cambios todavía') + '</small> ' + estadoTemp(t, g && g.id === t.id) + '</div>' +
        '<div class="acc"><button class="btn chico" data-t-ed="' + esc(t.id) + '">Editar</button><a class="btn chico" target="_blank" rel="noopener" href="' + esc(urlTienda() + '?vista=' + encodeURIComponent(t.id)) + '">Ver cómo queda</a>' +
        '<button class="btn chico" data-t-dup="' + esc(t.id) + '">Duplicar</button><button class="btn chico" data-t-act="' + esc(t.id) + '">' + (t.activa === false ? 'Activar' : 'Desactivar') + '</button>' +
        '<button class="btn chico peligro" data-t-del="' + esc(t.id) + '">Borrar</button></div></div>').join('') + '</div>');
    $('#bNuevaT').onclick = () => formTemporada(null);
    $('#cuerpo').onclick = ev => {
      const b = ev.target.closest('[data-t-ed],[data-t-dup],[data-t-act],[data-t-del]'); if (!b) return;
      const id = b.dataset.tEd || b.dataset.tDup || b.dataset.tAct || b.dataset.tDel, t = l.find(x => x.id === id);
      if (b.dataset.tEd) return formTemporada(t);
      if (b.dataset.tDup) return formTemporada(Object.assign(JSON.parse(JSON.stringify(t)), { id: '', nombre: t.nombre + ' (copia)' }));
      ocupado(b, async () => {
        if (b.dataset.tDel && !confirm('¿Borrar la temporada "' + t.nombre + '"?')) return;
        const lista = temporadas().filter(x => x.id !== id);
        if (b.dataset.tAct) lista.push(Object.assign({}, t, { activa: t.activa === false }));
        await guardarTemporadas(lista); avisar('Listo'); await cargar();
      });
    };
  }
  function formTemporada(x) {
    const t = x ? JSON.parse(JSON.stringify(x)) : { nombre: '', desde: '', hasta: '', activa: true, cambios: {}, banners: [], aviso: { texto: '', fondo: '#c0392b', color: '#ffffff' }, sello: { texto: '', a: 'todos' } };
    const c = t.cambios = t.cambios || {};
    t.banners = (t.banners || []).slice();
    const colorOpc = (k, et, def) => '<label class="campo">' + et + '<span class="color-fila"><label class="check" style="margin:0"><input type="checkbox" data-cc="' + k + '"' + (c[k] ? ' checked' : '') + '> cambiar</label>' +
      '<input type="color" data-cv="' + k + '" value="' + esc(c[k] || def) + '"></span></label>';
    const el = panel(x && x.id ? 'Editar temporada' : 'Nueva temporada',
      '<label class="campo">Nombre<input id="tN" required maxlength="40" value="' + esc(t.nombre) + '" placeholder="Ej: Navidad 2026"></label>' +
      '<div class="fila"><label class="campo">Desde<input id="tD" type="datetime-local" required value="' + esc(aLocal(t.desde)) + '"></label>' +
      '<label class="campo">Hasta<input id="tH" type="datetime-local" required value="' + esc(aLocal(t.hasta)) + '"></label></div>' +
      '<label class="check"><input type="checkbox" id="tA"' + (t.activa !== false ? ' checked' : '') + '> Activa (si la desactiva, no se usa aunque esté en fecha)</label>' +
      '<div class="tarjeta"><h3>Aspecto</h3><p class="nota">Deje en blanco lo que no quiera cambiar: se usa lo de Apariencia.</p>' +
      '<label class="campo">Tema<select id="tTema"><option value="">Igual que siempre</option><option value="clasico">Clásico</option><option value="moderno">Moderno</option><option value="oscuro">Oscuro</option></select></label>' +
      '<div class="fila">' + colorOpc('color_principal', 'Color principal', '#b71c1c') + colorOpc('color_secundario', 'Color de resaltado', '#2e7d32') + '</div>' +
      '<label class="campo">Slogan<input id="tSlo" maxlength="120" value="' + esc(c.slogan || '') + '"></label>' +
      '<label class="campo">Orden de la portada<select id="tSec">' + SECC_TEMP.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></label>' +
      '<label class="campo">Aviso para mayoristas<textarea id="tMay" rows="2" maxlength="600">' + esc(c.texto_mayoristas || '') + '</textarea></label></div>' +
      '<div class="tarjeta"><h3>Imágenes de portada</h3><p class="nota">Hasta 6. Si pone más de una, pasan solas cada 5 segundos. Cada una con su texto (opcional).</p><div id="tBan"></div>' +
      '<button type="button" class="btn chico" id="tBanMas">+ Agregar imagen</button></div>' +
      '<div class="tarjeta"><h3>Franja de aviso (arriba de todo)</h3><label class="campo">Texto<input id="tAv" maxlength="160" value="' + esc(t.aviso.texto || '') + '" placeholder="Ej: 🎄 Envío gratis hasta el 24/12"></label>' +
      '<div class="fila"><label class="campo">Fondo<input type="color" id="tAvF" value="' + esc(t.aviso.fondo || '#c0392b') + '"></label><label class="campo">Letra<input type="color" id="tAvC" value="' + esc(t.aviso.color || '#ffffff') + '"></label></div></div>' +
      '<div class="tarjeta"><h3>Sello en los productos</h3><div class="fila"><label class="campo">Texto<input id="tSe" maxlength="30" value="' + esc(t.sello.texto || '') + '" placeholder="Ej: 🎄 Navidad"></label>' +
      '<label class="campo">En<select id="tSeA"><option value="todos">Todos los productos</option><option value="ofertas">Solo los que tienen oferta</option></select></label></div></div>',
      async el2 => {
        const leerBanners = () => $$('[data-ban]', el2).map(r => ({ img: $('input[type=hidden]', r).value, texto: $('[data-ban-txt]', r).value.trim() })).filter(b => b.img || b.texto);
        const cambios = { tema: $('#tTema', el2).value, slogan: $('#tSlo', el2).value.trim(), texto_mayoristas: $('#tMay', el2).value.trim(), secciones: $('#tSec', el2).value };
        $$('[data-cc]', el2).forEach(ch => { if (ch.checked) cambios[ch.dataset.cc] = $('[data-cv="' + ch.dataset.cc + '"]', el2).value; });
        const nueva = { id: t.id || 'TEMP-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: $('#tN', el2).value.trim(),
          desde: deLocal($('#tD', el2).value), hasta: deLocal($('#tH', el2).value), activa: $('#tA', el2).checked, cambios: cambios, banners: leerBanners(),
          aviso: { texto: $('#tAv', el2).value.trim(), fondo: $('#tAvF', el2).value, color: $('#tAvC', el2).value },
          sello: { texto: $('#tSe', el2).value.trim(), a: $('#tSeA', el2).value } };
        if (nueva.desde && nueva.hasta && Date.parse(nueva.hasta) <= Date.parse(nueva.desde)) throw new Error('La fecha "Hasta" debe ser después de "Desde".');
        await guardarTemporadas(temporadas().filter(y => y.id !== nueva.id).concat([nueva]));
        avisar(x && x.id ? 'Temporada guardada' : 'Temporada creada');
      }, x && x.id ? 'Guardar' : 'Crear temporada');
    $('#tTema', el).value = c.tema || '';
    $('#tSec', el).value = SECC_TEMP.some(o => o[0] === (c.secciones || '')) ? (c.secciones || '') : '';
    $('#tSeA', el).value = t.sello.a === 'ofertas' ? 'ofertas' : 'todos';
    const pintarBan = () => {
      const caja = $('#tBan', el);
      const actuales = $$('[data-ban]', caja).map(r => ({ img: $('input[type=hidden]', r).value, texto: $('[data-ban-txt]', r).value }));
      if (actuales.length) t.banners = actuales;
      caja.innerHTML = t.banners.map((b, i) => '<div class="ban-fila" data-ban="' + i + '">' + fotoCampo('tBanImg' + i, b.img, 'Imagen ' + (i + 1), '1200 × 450 px (horizontal)') +
        '<label class="campo">Texto sobre la imagen (opcional)<input data-ban-txt maxlength="120" value="' + esc(b.texto || '') + '"></label>' +
        '<button type="button" class="btn chico peligro" data-ban-q="' + i + '">Quitar esta imagen</button></div>').join('') || '<p class="nota">Sin imágenes: se usa la portada de Apariencia.</p>';
      fotoConectar(caja, () => 'temporada-' + ($('#tN', el).value || 'portada'));
      $('#tBanMas', el).disabled = t.banners.length >= 6;
    };
    $('#tBanMas', el).onclick = () => { pintarBan(); if (t.banners.length < 6) { t.banners.push({ img: '', texto: '' }); $('#tBan', el).innerHTML = ''; pintarBanDesde(); } };
    const pintarBanDesde = () => { const tmp = t.banners; $('#tBan', el).innerHTML = ''; t.banners = tmp; pintarBan(); };
    $('#tBan', el).addEventListener('click', ev => { const q = ev.target.closest('[data-ban-q]'); if (!q) return; pintarBan(); t.banners.splice(+q.dataset.banQ, 1); $('#tBan', el).innerHTML = ''; pintarBanDesde(); });
    pintarBan();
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
