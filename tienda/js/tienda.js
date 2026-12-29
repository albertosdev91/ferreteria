/**
 * ============================================================
 *  TIENDA VIRTUAL — página pública (Fase 11.2)
 * ============================================================
 *  Lee SOLO de Tienda.gs (window.TIENDA.API_URL). No conoce al sistema.
 *  - Productos visibles, búsqueda (palabras en cualquier orden, sin tildes; marca, código), categorías, marca, "solo con stock".
 *  - Portada: destacados, nuevo stock y todos (orden en CONFIG "secciones"). Agotados al final con "Consultar por WhatsApp".
 *  - Precio: solo por unidad. Aviso de precios por mayor y caja cerrada → consultar por WhatsApp.
 *  - Pedido (carrito) guardado en este equipo → se envía por WhatsApp.
 *  - Enlace directo a un producto: #p=<código>.
 *  - 11.3: promociones (precio tachado + nuevo, "hasta el dd/mm") y combos (precio propio, "por separado", detalle en el pedido).
 * ============================================================
 */
(function () {
  'use strict';
  const VERSION = '11.7.4';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const leer = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  const SIN_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f3f5"/><path d="M30 66l14-18 10 12 8-9 12 15z" fill="#c5ccd4"/><circle cx="62" cy="38" r="6" fill="#c5ccd4"/></svg>');

  let D = null;              // { config, productos }
  let cfg = {};
  const f = { q: '', cat: '', marca: '', soloDisp: false, promo: '' };
  let carrito = leer('tienda_carrito', []);        // [{ id, cant, pz, cj }]  pz: 1 = por pieza (11.7) · cj: 1 = caja cerrada entera (11.7.3)

  const dinero = v => (cfg.moneda || 'Bs') + ' ' + Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const todos = () => D ? D.productos.concat(D.combos || []) : [];
  const prodPorId = id => D && (D.productos.find(p => p.id === id) || (D.combos || []).find(p => p.id === id));
  const diaMes = iso => { const d = new Date(iso); return isFinite(d) ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') : ''; };
  const wa = texto => 'https://wa.me/' + (cfg.whatsapp || '') + '?text=' + encodeURIComponent(texto);
  const disponible = p => p.disp !== 'AGOTADO';
  // 11.7: venta por pieza. p.pz = piezas que trae la unidad (ej. DOC = 12), p.pp = precio de la pieza (ya con la oferta)
  const porPieza = (p, x) => !!(x && x.pz && p && p.pz && p.pp > 0);
  // 11.7.3: caja cerrada entera. p.cc = { p: precio de la caja, u: unidades, pu: precio por unidad, n, fin, t: texto, conf?, ag? }
  const conCaja = p => !!(p && p.cc && p.cc.p > 0);
  const porCaja = (p, x) => !!(x && x.cj && conCaja(p));
  const precioDe = (p, x) => porCaja(p, x) ? p.cc.p : porPieza(p, x) ? p.pp : (p.p > 0 ? p.p : 0);
  const unidadDe = p => String(p.u || 'unidad').toLowerCase();
  const nomCant = (p, x) => porCaja(p, x) ? (x.cant === 1 ? 'caja cerrada' : 'cajas cerradas') + ' de ' + p.cc.u : porPieza(p, x) ? (x.cant === 1 ? 'pieza' : 'piezas') : unidadDe(p);
  const conNombreCant = (p, x) => !!(p.pz || porCaja(p, x));
  const cadaUno = (p, x) => p.combo ? ' el combo' : porCaja(p, x) ? ' c/caja (' + dinero(p.cc.pu) + ' c/u)' : porPieza(p, x) ? ' c/pieza' : p.pz ? ' c/' + unidadDe(p) : ' c/u';
  const mismaLinea = (x, id, pz, cj) => x.id === id && !!x.pz === !!pz && !!x.cj === !!cj;
  const ICONO_CAJA = '<svg class="ico-caja" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5l9-4.5 9 4.5v9l-9 4.5-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5"/><path d="M12 12v9"/></svg>';
  /** Texto de la caja (lo escribe la tienda en la oferta): {unidades}, {precio_caja}, {precio_unidad}, {nombre}, {hasta}. */
  const textoCaja = p => textoPlano(p.cc.t || 'Caja cerrada de {unidades} unidades: {precio_caja} ({precio_unidad} c/u)',
    { unidades: p.cc.u, precio_caja: dinero(p.cc.p), precio_unidad: dinero(p.cc.pu), nombre: p.n, hasta: p.cc.fin ? diaMes(p.cc.fin) : '' });
  // 11.7.1: oferta o combo cuya fecha ya pasó y nadie desactivó → se muestra con "Consulte oferta"
  const porConfirmar = p => !!(p && ((p.promo && p.promo.conf) || p.conf));

  // ============================================================
  //  DATOS
  // ============================================================
  // Vista previa de una temporada: tienda/?vista=TEMP-… (no usa ni guarda la copia de este equipo)
  const VISTA = (/[?&]vista=([\w-]+)/.exec(location.search) || [])[1] || '';
  async function cargar() {
    const guardado = VISTA ? null : leer('tienda_datos', null);
    if (guardado && guardado.productos) { usar(guardado); pintarTodo(); }
    const url = window.TIENDA && TIENDA.API_URL;
    if (!url || /PEGUE_AQUI/.test(url)) { if (!guardado) $('#secciones').innerHTML = '<p class="vacio">Falta configurar la dirección de la tienda (js/config.js).</p>'; return; }
    try {
      const r = await fetch(url + (VISTA ? (url.indexOf('?') >= 0 ? '&' : '?') + 'temporada=' + encodeURIComponent(VISTA) : ''), { cache: 'no-store' });
      const j = await r.json();
      if (!j || !j.ok) throw new Error(j && j.error || 'Sin datos');
      if (!VISTA) guardar('tienda_datos', j);
      usar(j);
      pintarTodo();
    } catch (e) {
      if (!guardado) $('#secciones').innerHTML = '<p class="vacio">No se pudo cargar la tienda. Revise su conexión y vuelva a abrir la página.</p>';
    }
  }
  function usar(j) {
    D = j;
    cfg = j.config || {};
    D.combos = Array.isArray(j.combos) ? j.combos : [];
    todos().forEach(p => { p._b = norm([p.n, p.m, p.c, p.cat, p.sub, p.usos, p.combo ? 'combo ' + (p.items || []).map(x => x.n).join(' ') : ''].join(' ')); });
    carrito = carrito.filter(x => prodPorId(x.id) && disponible(prodPorId(x.id)));
    guardar('tienda_carrito', carrito);
  }

  // ============================================================
  //  APARIENCIA
  // ============================================================
  function luminancia(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  }
  function aplicarApariencia() {
    document.body.className = 'tema-' + (cfg.tema || 'clasico');
    const r = document.documentElement.style;
    r.setProperty('--c1', cfg.color_principal || '#0f132e');
    r.setProperty('--c2', cfg.color_secundario || '#f39c12');
    r.setProperty('--c1-txt', luminancia(cfg.color_principal || '#0f132e') > .45 ? '#1d2733' : '#ffffff');
    const tc = $('meta[name="theme-color"]'); if (tc) tc.content = cfg.color_principal || '#0f132e';
    document.title = cfg.nombre_tienda || 'Tienda';
    $('#nombre').textContent = cfg.nombre_tienda || 'Tienda';
    $('#slogan').textContent = cfg.slogan || '';
    const logo = $('#logo');
    if (cfg.logo) { logo.src = cfg.logo; logo.hidden = false; logo.onerror = () => { logo.hidden = true; }; } else logo.hidden = true;
    // Temporada: franja de aviso arriba (y aviso de vista previa)
    const tmp = cfg.temporada || null;
    let franja = $('#franjaTemp');
    if (!franja) { franja = document.createElement('div'); franja.id = 'franjaTemp'; franja.className = 'franja-temp'; document.body.insertBefore(franja, document.body.firstChild); }
    const textoFranja = tmp && tmp.aviso && tmp.aviso.texto;
    franja.hidden = !(textoFranja || (tmp && tmp.vista));
    franja.innerHTML = (tmp && tmp.vista ? '<div class="franja-vista">Vista previa de la temporada <b>' + esc(tmp.nombre) + '</b>: los clientes todavía no la ven.</div>' : '') +
      (textoFranja ? '<div class="franja-aviso" style="background:' + esc(tmp.aviso.fondo || '#c0392b') + ';color:' + esc(tmp.aviso.color || '#ffffff') + '">' + esc(textoFranja) + '</div>' : '');
    // Portada: banners de la temporada (pasan solos) o la portada normal
    const port = $('#portada');
    clearInterval(aplicarApariencia._giro);
    const banners = tmp && tmp.banners && tmp.banners.length ? tmp.banners : (cfg.banner_texto || cfg.banner_imagen ? [{ img: cfg.banner_imagen, texto: cfg.banner_texto }] : []);
    if (banners.length) {
      port.hidden = false;
      port.classList.toggle('carrusel', banners.length > 1);
      port.innerHTML = banners.map((b, i) => '<div class="banner' + (i ? '' : ' ver') + '">' + (b.img ? '<img src="' + esc(b.img) + '" alt="">' : '') + (b.texto ? '<h1>' + esc(b.texto) + '</h1>' : '') + '</div>').join('') +
        (banners.length > 1 ? '<div class="puntos">' + banners.map((b, i) => '<button type="button" data-banner="' + i + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="Imagen ' + (i + 1) + '"></button>').join('') + '</div>' : '');
      if (banners.length > 1) {
        let i = 0;
        const ir = n => { i = (n + banners.length) % banners.length; $$('#portada .banner').forEach((b, k) => b.classList.toggle('ver', k === i)); $$('#portada [data-banner]').forEach((b, k) => b.setAttribute('aria-current', String(k === i))); };
        port.onclick = ev => { const b = ev.target.closest('[data-banner]'); if (b) { ir(+b.dataset.banner); clearInterval(aplicarApariencia._giro); aplicarApariencia._giro = setInterval(() => ir(i + 1), 5000); } };
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) aplicarApariencia._giro = setInterval(() => ir(i + 1), 5000);
      }
    } else port.hidden = true;
    // Mayoristas
    const may = $('#mayoristas');
    may.hidden = !cfg.texto_mayoristas;
    $('#textoMayoristas').textContent = cfg.texto_mayoristas || '';
    $('#waMayoristas').href = wa('Hola, tengo un negocio (ferretería / empresa / reventa). Quiero conocer sus precios por mayor y por caja cerrada.');
    // Pie
    $('#pie').innerHTML = '<div class="pie-in"><div><b>' + esc(cfg.nombre_tienda || '') + '</b>' + (cfg.direccion ? esc(cfg.direccion) : '') + '</div>' +
      (cfg.horario ? '<div><b>Horario</b>' + esc(cfg.horario) + '</div>' : '') +
      '<div><b>Pedidos</b><a href="' + esc(wa('Hola, tengo una consulta.')) + '" target="_blank" rel="noopener">WhatsApp ' + esc(cfg.whatsapp ? '+' + cfg.whatsapp : '') + '</a>' +
      (cfg.telefono ? '<br>Teléfono ' + esc(cfg.telefono) : '') + '</div>' +
      (/^https:\/\//.test(cfg.facebook || '') || /^https:\/\//.test(cfg.instagram || '') ? '<div><b>Síganos</b>' +
        (/^https:\/\//.test(cfg.facebook || '') ? '<a href="' + esc(cfg.facebook) + '" target="_blank" rel="noopener">Facebook</a>' : '') +
        (/^https:\/\//.test(cfg.facebook || '') && /^https:\/\//.test(cfg.instagram || '') ? '<br>' : '') +
        (/^https:\/\//.test(cfg.instagram || '') ? '<a href="' + esc(cfg.instagram) + '" target="_blank" rel="noopener">Instagram</a>' : '') + '</div>' : '') + '</div>';
  }

  // ============================================================
  //  LISTADO
  // ============================================================
  function filtrar(lista) {
    const palabras = norm(f.q).split(/\s+/).filter(Boolean);
    return lista.filter(p => (!f.cat || p.cat === f.cat) && (!f.marca || p.m === f.marca) && (!f.soloDisp || disponible(p)) &&
      palabras.every(w => p._b.indexOf(w) >= 0));
  }
  const conAgotadosAlFinal = l => l.filter(disponible).concat(l.filter(p => !disponible(p)));
  const chipEstado = p => p.disp === 'AGOTADO' ? '<span class="chip no">Agotado</span>' : p.disp === 'POCAS' ? '<span class="chip poco">Pocas unidades</span>'
    : p.disp === 'DISPONIBLE' ? '<span class="chip ok">Disponible</span>' : '';
  const precioTag = p => !(p.p > 0) ? '<span class="tag consultar">Consultar precio</span>' :
    '<span class="precio">' + (p.pa ? '<s class="antes">' + esc(dinero(p.pa)) + '</s>' : '') + '<span class="tag' + (p.pa ? ' oferta' : '') + '">' + esc(dinero(p.p)) + (p.u && !p.combo ? '<small>' + (p.pz ? 'c/' + esc(unidadDe(p)) : 'c/u') + '</small>' : '') + '</span></span>';

  function selloTemporada(p) {
    const se = cfg.temporada && cfg.temporada.sello;
    if (!se || !se.texto || (se.a === 'ofertas' && !p.pa)) return '';
    return '<span class="chip sello-temp">' + esc(se.texto) + '</span>';
  }
  function tarjeta(p) {
    const ag = !disponible(p);
    return '<article class="prod' + (ag ? ' agotado' : '') + '" data-p="' + esc(p.id) + '" tabindex="0" aria-label="' + esc(p.n) + '">' +
      '<div class="foto"><img src="' + esc(p.img || SIN_IMG) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + SIN_IMG + '\'">' +
      (conCaja(p) && p.ic ? '<img class="mini-caja" src="' + esc(p.ic) + '" alt="Caja cerrada" loading="lazy" onerror="this.remove()">' : '') + '</div>' +
      '<div class="estado">' + selloTemporada(p) + (p.combo ? '<span class="chip combo">Combo</span>' : '') + (porConfirmar(p) ? '<span class="chip confirmar">Consulte oferta</span>' : p.pa ? '<span class="chip oferta">Oferta' + (p.promo && p.promo.fin ? ' hasta el ' + diaMes(p.promo.fin) : '') + '</span>' : '') +
      (conCaja(p) ? (p.cc.conf ? (porConfirmar(p) ? '' : '<span class="chip confirmar">Consulte oferta de caja</span>') : '<span class="chip caja">' + ICONO_CAJA + 'Caja cerrada' + (p.cc.fin ? ' hasta el ' + diaMes(p.cc.fin) : '') + '</span>') : '') +
      (p.nuevo ? '<span class="chip nuevo">Nuevo stock</span>' : '') + chipEstado(p) + '</div>' +
      '<div class="info">' + (p.m ? '<span class="m">' + esc(p.m) + '</span>' : '') + '<span class="n">' + esc(p.n) + '</span>' +
      (p.combo && p.sep > p.p ? '<span class="mayor">Por separado ' + esc(dinero(p.sep)) + ' · <b>ahorra ' + esc(dinero(p.sep - p.p)) + '</b></span>' : '') +
      (conCaja(p) ? '<span class="caja-oferta">' + ICONO_CAJA + '<span>' + esc(textoCaja(p)) + (p.cc.pa ? ' <s>antes ' + esc(dinero(p.cc.pa)) + '</s>' : '') + '</span></span>' : '') +
      (p.pz && p.pp > 0 ? '<span class="mayor">Por pieza <b>' + esc(dinero(p.pp)) + '</b> · ' + esc(String(p.u || 'unidad').toLowerCase()) + ' de ' + p.pz + '</span>' : '') +
      (p.may || (p.caja && !conCaja(p)) ? '<span class="mayor">Hay precio ' + (p.may && p.caja && !conCaja(p) ? '<b>por mayor</b> y <b>por caja</b>' : p.may ? '<b>por mayor</b>' : '<b>por caja cerrada</b>') + '</span>' : '') +
      '<div class="abajo">' + precioTag(p) +
      (ag ? '<a class="agregar wa" href="' + esc(wa('Hola, quiero consultar por: ' + p.n + ' (' + p.c + '). Figura agotado.')) + '" target="_blank" rel="noopener" data-no-abrir>Consultar</a>'
        : (p.pz && p.pp > 0) || conCaja(p) ? '<button type="button" class="agregar" data-elegir="' + esc(p.id) + '" aria-label="Elegir cómo lo quiere: ' + esc(p.n) + '">+</button>'
        : '<button type="button" class="agregar" data-agregar="' + esc(p.id) + '" aria-label="Agregar ' + esc(p.n) + ' a mi pedido">+</button>') +
      '</div></div></article>';
  }
  function seccion(titulo, lista, extra) {
    if (!lista.length) return '';
    return '<section class="seccion"><h2>' + esc(titulo) + (extra ? '<small>' + esc(extra) + '</small>' : '') + '</h2><div class="grilla">' + lista.map(tarjeta).join('') + '</div></section>';
  }
  function pintarCategorias() {
    const cats = Array.from(new Set(D.productos.map(p => p.cat).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es')).concat(D.combos.length ? ['Combos'] : []);
    $('#categorias').innerHTML = '<button type="button" data-cat="" aria-pressed="' + (!f.cat) + '">Todo</button>' +
      cats.map(c => '<button type="button" data-cat="' + esc(c) + '" aria-pressed="' + (f.cat === c) + '">' + esc(c) + '</button>').join('');
    const marcas = Array.from(new Set(D.productos.map(p => p.m).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    $('#marca').innerHTML = '<option value="">Todas</option>' + marcas.map(m => '<option' + (f.marca === m ? ' selected' : '') + '>' + esc(m) + '</option>').join('');
  }
  function pintarListado() {
    if (!D) return;
    const filtrando = f.q || f.cat || f.marca || f.soloDisp || f.promo;
    $('#filtros').hidden = !D.productos.length;
    $('#limpiar').hidden = !filtrando;
    $('#portada').hidden = !!filtrando || !(cfg.banner_texto || cfg.banner_imagen || (cfg.temporada && cfg.temporada.banners && cfg.temporada.banners.length));
    let html = '';
    if (!D.productos.length) html = '<p class="vacio">Todavía no hay productos en la tienda.</p>';
    else if (filtrando) {
      const r = conAgotadosAlFinal(filtrar(todos()).filter(p => !f.promo || (p.promo && p.promo.id === f.promo)));
      const tit = f.promo ? ((r.find(p => p.promo) || {}).promo || { n: 'Ofertas' }).n : f.q ? 'Resultados' : (f.cat || 'Productos');
      html = r.length ? seccion(tit, r, r.length + (r.length === 1 ? ' producto' : ' productos'))
        : '<p class="vacio">No encontramos productos con esa búsqueda. Pruebe con otra palabra o <a class="enlace" href="' + esc(wa('Hola, busco: ' + f.q)) + '" target="_blank" rel="noopener">pregúntenos por WhatsApp</a>.</p>';
    } else {
      let secs = String(cfg.secciones || 'promociones,combos,destacados,nuevo_stock,todos').split(',').map(s => s.trim());
      if (secs.indexOf('promociones') < 0 && secs.indexOf('combos') < 0) secs = ['promociones', 'combos'].concat(secs);   // tiendas de la 11.2
      secs.forEach(s => {
        if (s === 'promociones') html += seccion('Promociones', D.productos.filter(p => (p.pa || (conCaja(p) && !p.cc.conf)) && disponible(p)));
        if (s === 'combos') html += seccion('Combos', conAgotadosAlFinal(D.combos));
        if (s === 'destacados') html += seccion('Destacados', D.productos.filter(p => p.dest && disponible(p)));
        if (s === 'nuevo_stock') html += seccion('Llegó nuevo stock', D.productos.filter(p => p.nuevo));
        if (s === 'todos') html += seccion('Todos los productos', conAgotadosAlFinal(D.productos), D.productos.length + ' productos');
        if (s.indexOf('carrusel:') === 0) html += carrusel(s.slice(9));
      });
    }
    $('#secciones').innerHTML = html;
    arrancarCarruseles();
  }

  // ============================================================
  //  CARRUSELES (panel → Carruseles): imagen + texto + 1 producto, combo o promoción
  // ============================================================
  const carruseles = () => { try { return JSON.parse(cfg.carruseles || '[]'); } catch (e) { return []; } };
  function destinoDiapo(d) {
    if (d.tipo === 'producto' || d.tipo === 'combo') { const p = prodPorId(d.ref); return p ? { p: p, txt: d.tipo === 'combo' ? 'Ver combo' : 'Ver producto' } : null; }
    if (d.tipo === 'promo') { const n = D.productos.filter(p => p.promo && p.promo.id === d.ref).length; return n ? { promo: d.ref, txt: 'Ver ofertas (' + n + ')' } : null; }
    return null;
  }
  function carrusel(id) {
    const c = carruseles().find(x => x.id === id);
    if (!c || c.activo === false) return '';
    const dias = (c.diapositivas || []).filter(d => d.img || d.texto || destinoDiapo(d));
    if (!dias.length) return '';
    return '<section class="seccion carrusel-sec" data-carrusel="' + esc(c.id) + '" data-auto="' + (Number(c.auto) || 0) + '">' + (c.titulo ? '<h2>' + esc(c.titulo) + '</h2>' : '') +
      '<div class="carr"><div class="carr-pista">' + dias.map((d, i) => {
        const de = destinoDiapo(d), p = de && de.p;
        // Foto propia de la diapositiva = fondo completo. La foto del producto o combo va siempre aparte, a la derecha,
        // sin cuadro ni fondo (respeta el PNG transparente) y sin estirarse.
        const fondo = d.img || '', foto = p && p.img ? p.img : '';
        return '<article class="diapo' + (foto ? ' diapo-prod' : '') + (fondo ? ' con-fondo' : foto ? '' : ' sin-img') + '" aria-label="' + (i + 1) + ' de ' + dias.length + '">' +
          (fondo ? '<img src="' + esc(fondo) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
          (foto ? '<div class="diapo-foto"><img src="' + esc(foto) + '" alt="" loading="lazy" onerror="this.parentNode.remove()"></div>' : '') +
          '<div class="diapo-txt">' + (d.texto ? '<h3>' + esc(d.texto) + '</h3>' : (p ? '<h3>' + esc(p.n) + '</h3>' : '')) + (d.sub ? '<p>' + esc(d.sub) + '</p>' : '') +
          (p && p.p > 0 ? '<p class="diapo-precio">' + (p.pa ? '<s>' + esc(dinero(p.pa)) + '</s> ' : '') + '<b>' + esc(dinero(p.p)) + '</b></p>' : '') +
          (de ? '<button type="button" class="diapo-btn" ' + (p ? 'data-ver-p="' + esc(p.id) + '"' : 'data-ver-promo="' + esc(de.promo) + '"') + '>' + esc(de.txt) + '</button>' : '') + '</div></article>';
      }).join('') + '</div>' +
      (dias.length > 1 ? '<button type="button" class="carr-flecha ant" data-carr="-1" aria-label="Anterior">‹</button><button type="button" class="carr-flecha sig" data-carr="1" aria-label="Siguiente">›</button>' : '') + '</div></section>';
  }
  function moverCarr(sec, dir) {
    const pista = sec.querySelector('.carr-pista'); if (!pista) return;
    const w = pista.clientWidth, fin = pista.scrollLeft + w >= pista.scrollWidth - 4;
    pista.scrollTo({ left: dir > 0 && fin ? 0 : dir < 0 && pista.scrollLeft <= 4 ? pista.scrollWidth : pista.scrollLeft + dir * w, behavior: 'smooth' });
  }
  function arrancarCarruseles() {
    clearInterval(arrancarCarruseles._t);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let tic = 0;
    arrancarCarruseles._t = setInterval(() => {
      tic++;
      $$('[data-carrusel]').forEach(sec => { const a = Number(sec.dataset.auto) || 0; if (a && tic % a === 0 && !sec.matches(':hover') && !sec.contains(document.activeElement)) moverCarr(sec, 1); });
    }, 1000);
  }
  function pintarTodo() { aplicarApariencia(); pintarCategorias(); pintarListado(); pintarCuenta(); abrirDesdeHash(); }

  // ============================================================
  //  FICHA DEL PRODUCTO
  // ============================================================
  /** Textos editables (panel → Apariencia): {marcadores} y **negrita**. Un "( … {marcador} … )" vacío se quita entero. */
  function textoPlano(t, v) {
    return String(t || '').replace(/\s*\([^()]*\{(\w+)\}[^()]*\)/g, (m, k) => (v[k] === '' || v[k] == null) ? '' : m)
      .replace(/\{(\w+)\}/g, (m, k) => k in v ? String(v[k]) : m).replace(/\s{2,}/g, ' ').trim();
  }
  function textoFicha(t, v) { return esc(textoPlano(t, v)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function lineasTexto(t) { return String(t || '').split(/\r?\n|;/).map(x => x.replace(/^[-•*\s]+/, '').trim()).filter(Boolean); }
  function abrirFicha(id, sinHash) {
    const p = prodPorId(id);
    const dlg = $('#ficha');
    if (!p) return;
    const imgs = [p.img].concat(p.imgs || [], p.ic && conCaja(p) ? [p.ic] : []).filter(Boolean);
    const ag = !disponible(p);
    const desde = p.mayDesde || Number(cfg.mayor_desde) || 3;
    const car = lineasTexto(p.car);
    dlg.innerHTML = '<button class="cerrar" type="button" data-cerrar aria-label="Cerrar">×</button><div class="ficha-in">' +
      '<div class="galeria"><div class="grande"><img id="fImg" src="' + esc(imgs[0] || SIN_IMG) + '" alt="' + esc(p.n) + '" onerror="this.onerror=null;this.src=\'' + SIN_IMG + '\'"></div>' +
      (imgs.length > 1 ? '<div class="miniaturas">' + imgs.map((u, i) => '<button type="button" data-img="' + esc(u) + '" aria-current="' + (i === 0) + '" aria-label="Ver imagen ' + (i + 1) + '"><img src="' + esc(u) + '" alt="" onerror="this.onerror=null;this.src=\'' + SIN_IMG + '\'"></button>').join('') + '</div>' : '') + '</div>' +
      '<div class="datos">' + (p.m ? '<p class="sub">' + esc(p.m) + (p.c ? ' · Código ' + esc(p.c) : '') + '</p>' : (p.c ? '<p class="sub">Código ' + esc(p.c) + '</p>' : '')) +
      '<h2>' + esc(p.n) + '</h2>' +
      '<div class="precio-fila">' + precioTag(p) + (p.nuevo ? '<span class="chip nuevo">Nuevo stock</span>' : '') + chipEstado(p) + '</div>' +
      ((p.pz && p.pp > 0) || (conCaja(p) && !p.cc.ag) ? '<fieldset class="por-pieza"><legend>¿Cómo lo quiere?</legend>' +
        '<label><input type="radio" name="fComo" value="u" checked><span>Por ' + esc(unidadDe(p)) + (p.pz ? ' (' + p.pz + ' piezas)' : '') + ' · <b>' + (p.p > 0 ? esc(dinero(p.p)) : 'a consultar') + '</b></span></label>' +
        (p.pz && p.pp > 0 ? '<label><input type="radio" name="fComo" value="pz"><span>Por pieza · <b>' + esc(dinero(p.pp)) + '</b>' + (p.ppa ? ' <s>' + esc(dinero(p.ppa)) + '</s>' : '') + '</span></label>' : '') +
        (conCaja(p) && !p.cc.ag ? '<label><input type="radio" name="fComo" value="cj"><span>Caja cerrada de ' + p.cc.u + ' · ' + (p.cc.pa ? '<s>' + esc(dinero(p.cc.pa)) + '</s> ' : '') + '<b>' + esc(dinero(p.cc.p)) + '</b> (' + esc(dinero(p.cc.pu)) + ' c/u)</span></label>' : '') + '</fieldset>' : '') +
      (conCaja(p) ? '<div class="oferta-caja">' + ICONO_CAJA + '<div><b>' + esc(p.cc.n) + '</b><p>' + esc(textoCaja(p)) + '</p>' +
        (p.cc.pa ? '<p class="sub">Precio normal de la caja: <s>' + esc(dinero(p.cc.pa)) + '</s> · ahorra ' + esc(dinero(p.cc.pa - p.cc.p)) + '</p>' : '') +
        (p.cc.conf ? '<p class="aviso-confirmar"><b>Consulte oferta:</b> terminaba el ' + esc(diaMes(p.cc.fin)) + '. <a class="enlace" target="_blank" rel="noopener" href="' + esc(wa('Hola, ¿sigue disponible la oferta de caja cerrada de: ' + p.n + ' (' + p.c + ')?')) + '">Pregunte si sigue disponible</a>.</p>'
          : p.cc.fin ? '<small class="sub">Válida hasta el ' + esc(diaMes(p.cc.fin)) + '</small>' : '') +
        (p.cc.ag ? '<p class="sub">Ahora no hay stock para una caja completa: <a class="enlace" target="_blank" rel="noopener" href="' + esc(wa('Hola, quiero la caja cerrada de: ' + p.n + ' (' + p.c + ').')) + '">consúltenos</a>.</p>' : '') + '</div>' +
        (p.ic ? '<button type="button" class="foto-caja" data-img="' + esc(p.ic) + '" aria-label="Ver la caja cerrada"><img src="' + esc(p.ic) + '" alt="" onerror="this.parentNode.remove()"></button>' : '') + '</div>' : '') +
      (p.x && p.x.length ? '<ul class="otros-precios">' + p.x.map(e => '<li>' + esc(e.n) + ': <b>' + esc(dinero(e.v)) + '</b>' + (p.pz ? ' por ' + esc(unidadDe(p)) : '') +
        (e.vp ? ' · <b>' + esc(dinero(e.vp)) + '</b> por pieza' : '') + '</li>').join('') + '</ul>' : '') +
      (porConfirmar(p) ? '<p class="aviso-confirmar"><b>Consulte oferta:</b> ' + esc(p.promo ? p.promo.n : 'esta oferta') + ' terminaba el ' + esc(diaMes(p.promo ? p.promo.fin : p.fin)) + '. ' +
        '<a class="enlace" target="_blank" rel="noopener" href="' + esc(wa('Hola, ¿sigue disponible la oferta de: ' + p.n + ' (' + p.c + ')?')) + '">Pregunte si sigue disponible</a>.</p>' :
        p.pa && p.promo ? '<p class="sub oferta-txt"><b>' + esc(p.promo.n) + '</b>' + (p.promo.fin ? ' · válida hasta el ' + esc(diaMes(p.promo.fin)) : '') + '</p>' : '') +
      (p.combo ? '<div class="combo-items"><b>Incluye</b><ul>' + (p.items || []).map(x => '<li><a href="#p=' + encodeURIComponent(x.id) + '" class="enlace">' + x.cant + ' × ' + esc(x.n) + '</a></li>').join('') + '</ul>' +
        (p.sep > p.p ? '<p>Por separado ' + esc(dinero(p.sep)) + ' · <b>ahorra ' + esc(dinero(p.sep - p.p)) + '</b></p>' : '') + (p.fin && !porConfirmar(p) ? '<p class="sub">Combo válido hasta el ' + esc(diaMes(p.fin)) + '</p>' : '') + '</div>' :
        (p.u || p.upp || p.upc ? '<p class="sub">Se vende por ' + esc(String(p.u || 'unidad').toLowerCase()) + (p.upp ? ' · paquete de ' + p.upp : '') + (p.upc ? ' · caja cerrada de ' + p.upc : '') + '</p>' : '')) +
      (p.may || p.caja ? '<div class="caja-mayor">' +
        (p.may ? '<p>' + textoFicha(cfg.txt_ficha_mayor, { desde: desde, unidades_caja: p.upc || '', nombre: p.n, codigo: p.c }) + '</p>' : '') +
        (p.caja && !conCaja(p) ? '<p>' + textoFicha(cfg.txt_ficha_caja, { desde: desde, unidades_caja: p.upc || '', nombre: p.n, codigo: p.c }) + '</p>' : '') +
        (cfg.txt_ficha_negocio ? '<p>' + textoFicha(cfg.txt_ficha_negocio, { nombre: p.n, codigo: p.c }) + '</p>' : '') +
        '<a class="btn-wa" target="_blank" rel="noopener" href="' + esc(wa(textoPlano(cfg.txt_ficha_wa || 'Hola, quiero el precio por mayor / por caja cerrada de: {nombre} ({codigo}).', { nombre: p.n, codigo: p.c, desde: desde, unidades_caja: p.upc || '' }))) + '">' +
        esc(cfg.txt_ficha_boton || 'Consultar precio por mayor') + '</a></div>' : '') +
      (p.d ? '<p>' + esc(p.d) + '</p>' : '') +
      (car.length ? '<div><b>Características</b><ul>' + car.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') +
      (p.usos ? '<div><b>Ideal para</b><div class="usos">' + p.usos.split(',').map(x => '<span>' + esc(x.trim()) + '</span>').join('') + '</div></div>' : '') +
      (p.ficha ? '<p><a class="enlace" href="' + esc(p.ficha) + '" target="_blank" rel="noopener">Ver ficha técnica</a></p>' : '') +
      (ag ? '<a class="btn-wa" target="_blank" rel="noopener" href="' + esc(wa('Hola, quiero consultar por: ' + p.n + ' (' + p.c + '). Figura agotado.')) + '">Consultar por WhatsApp</a>'
        : '<div class="precio-fila"><div class="cantidad"><button type="button" data-menos aria-label="Menos">−</button><input id="fCant" type="number" min="1" value="1" aria-label="Cantidad"><button type="button" data-mas aria-label="Más">+</button></div>' +
          '<button type="button" class="btn-principal" data-agregar-ficha="' + esc(p.id) + '">Agregar a mi pedido</button></div>') +
      '</div></div>';
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    if (!sinHash && location.hash !== '#p=' + encodeURIComponent(p.c || p.id)) history.replaceState(null, '', '#p=' + encodeURIComponent(p.c || p.id));
  }
  function cerrarFicha() {
    const dlg = $('#ficha');
    if (dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
    if (/^#(p|pedido)=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
  function abrirDesdeHash() {
    if (!D) return;
    const ped = /^#pedido=(.+)$/.exec(location.hash);
    if (ped) { abrirPedidoCompartido(ped[1]); return; }
    const m = /^#p=(.+)$/.exec(location.hash);
    if (!m) return;
    const k = decodeURIComponent(m[1]);
    const p = todos().find(x => x.c === k || x.id === k);
    if (p) abrirFicha(p.id, true);
  }

  // ============================================================
  //  PEDIDO (CARRITO)
  // ============================================================
  function agregar(id, cant, pz, cj) {
    const p = prodPorId(id);
    if (!p || !disponible(p)) return;
    cj = !!(cj && conCaja(p) && !p.cc.ag);
    pz = !cj && !!(pz && p.pz && p.pp > 0);
    cant = Math.max(1, Math.floor(Number(cant) || 1));
    const ya = carrito.find(x => mismaLinea(x, id, pz, cj));
    if (ya) ya.cant += cant; else carrito.push(cj ? { id: id, cant: cant, cj: 1 } : pz ? { id: id, cant: cant, pz: 1 } : { id: id, cant: cant });
    guardar('tienda_carrito', carrito);
    pintarCuenta();
    avisar('Agregado: ' + p.n + (cj ? ' (caja cerrada)' : pz ? ' (por pieza)' : ''));
  }
  function pintarCuenta() {
    const n = carrito.reduce((t, x) => t + x.cant, 0);
    const b = $('#cuenta');
    b.hidden = !n; b.textContent = String(n);
    if (!$('#carrito').hidden) pintarCarrito();
  }
  function total() { return carrito.reduce((t, x) => { const p = prodPorId(x.id); return t + (p ? precioDe(p, x) * x.cant : 0); }, 0); }
  function pintarCarrito() {
    const c = $('#carrito');
    const sinPrecio = carrito.some(x => { const p = prodPorId(x.id); return p && !(precioDe(p, x) > 0); });
    const datos = leer('tienda_cliente', { nombre: '', nota: '' });
    c.innerHTML = '<header><h2>Mi pedido</h2><button class="cerrar" type="button" data-cerrar-carrito aria-label="Cerrar">×</button></header>' +
      (!carrito.length ? '<div class="lineas"><p class="vacio">Su pedido está vacío. Toque + en un producto para agregarlo.</p></div>' :
        '<div class="lineas">' + carrito.map((x, i) => {
          const p = prodPorId(x.id), pr = precioDe(p, x);
          return '<div class="linea"><img src="' + esc(p.img || SIN_IMG) + '" alt="" onerror="this.onerror=null;this.src=\'' + SIN_IMG + '\'"><div><div class="n">' + esc(p.n) + '</div>' +
            '<div class="p">' + (pr > 0 ? esc(dinero(pr)) + esc(cadaUno(p, x)) + ' · ' + esc(dinero(pr * x.cant)) : 'Precio a consultar') +
            (porCaja(p, x) ? (p.cc.conf ? ' · oferta por confirmar' : ' · oferta') : porConfirmar(p) ? ' · oferta por confirmar' : p.pa ? ' · oferta' : '') + '</div>' +
            (porCaja(p, x) ? '<div class="p">' + ICONO_CAJA + ' Caja cerrada de ' + p.cc.u + ' unidades</div>' : p.pz ? '<div class="p">' + (porPieza(p, x) ? 'Por pieza' : 'Por ' + esc(unidadDe(p)) + ' (' + p.pz + ' piezas)') + '</div>' : '') +
            (p.combo ? '<div class="p">Incluye: ' + esc((p.items || []).map(i => i.cant + ' × ' + i.n).join(', ')) + '</div>' : '') + '</div>' +
            '<div class="derecha"><div class="cantidad"><button type="button" data-c-menos="' + i + '" aria-label="Menos">−</button>' +
            '<input type="number" min="1" value="' + x.cant + '" data-c-cant="' + i + '" aria-label="Cantidad"><button type="button" data-c-mas="' + i + '" aria-label="Más">+</button></div>' +
            '<button type="button" class="quitar" data-c-quitar="' + i + '">Quitar</button></div></div>';
        }).join('') + '</div>' +
        '<footer><div class="total"><span>Total</span><span>' + esc(dinero(total())) + '</span></div>' +
        '<p class="nota">Precio por unidad' + (sinPrecio ? ' (algunos productos son a consultar)' : '') + '. Si compra por mayor (desde ' + esc(cfg.mayor_desde || 3) +
        ' unidades) o por caja cerrada, le confirmamos un precio más bajo por WhatsApp.</p>' +
        '<label>Su nombre<input type="text" id="cNombre" autocomplete="name" value="' + esc(datos.nombre) + '"></label>' +
        '<label>Nota (opcional)<input type="text" id="cNota" placeholder="Ej: lo recojo en la tienda, o dirección de entrega" value="' + esc(datos.nota) + '"></label>' +
        (cfg.pedido_enlace === 'solo_texto' ? '' : '<fieldset class="envio"><legend>¿Cómo enviar su pedido?</legend>' +
          '<label><input type="radio" name="envio" value="texto_enlace"' + (modoEnvio() === 'texto_enlace' ? ' checked' : '') + '> Con la lista de productos y un enlace</label>' +
          '<label><input type="radio" name="envio" value="solo_enlace"' + (modoEnvio() === 'solo_enlace' ? ' checked' : '') + '> Solo el enlace (mensaje corto)</label></fieldset>') +
        '<a class="btn-wa" id="enviarPedido" target="_blank" rel="noopener" href="#">Enviar pedido por WhatsApp</a></footer>');
    actualizarEnlacePedido();
  }
  /** Forma de envío: la elige el cliente; la tienda decide cuál viene marcada (o que no haya enlace: solo_texto). */
  function modoEnvio() {
    if (cfg.pedido_enlace === 'solo_texto') return 'solo_texto';
    const e = leer('tienda_envio', '');
    return e === 'texto_enlace' || e === 'solo_enlace' ? e : (cfg.pedido_enlace === 'solo_enlace' ? 'solo_enlace' : 'texto_enlace');
  }
  /** Enlace que abre la tienda con este pedido (#pedido=CODIGO:CANT,...). */
  function enlacePedido() {
    return location.origin + location.pathname + '#pedido=' + carrito.map(x => encodeURIComponent(x.id) + ':' + x.cant + (x.cj ? 'c' : x.pz ? 'p' : '')).join(',');   // 11.7: "5p" = 5 piezas · 11.7.3: "2c" = 2 cajas cerradas
  }
  function leerPedido(txt) {
    return String(txt || '').split(',').slice(0, 100).map(par => {
      const i = par.lastIndexOf(':');
      let id = '';
      try { id = decodeURIComponent(i > 0 ? par.slice(0, i) : par); } catch (e) { id = ''; }
      const c = i > 0 ? par.slice(i + 1) : '1', pz = /p$/i.test(c), cj = /c$/i.test(c);
      return { id: id, cant: Math.min(9999, Math.max(1, Math.floor(Number(c.replace(/[pc]$/i, ''))) || 1)), pz: pz ? 1 : 0, cj: cj ? 1 : 0 };
    }).filter(x => x.id);
  }
  /** Ventana "Pedido compartido": lo que pidió el cliente, con los precios de hoy. */
  function abrirPedidoCompartido(txt) {
    const items = leerPedido(txt).map(x => Object.assign(x, { p: todos().find(p => p.id === x.id || p.c === x.id) }));
    const dlg = $('#ficha');
    let tot = 0;
    const filas = items.map(x => {
      const p = x.p;
      if (!p) return '<tr><td>' + x.cant + ' ×</td><td>' + esc(x.id) + '<br><small class="sub">Ya no está en la tienda</small></td><td></td></tr>';
      const pr = precioDe(p, x), sub = pr > 0 ? pr * x.cant : 0; tot += sub;
      return '<tr><td>' + x.cant + (conNombreCant(p, x) ? ' ' + esc(nomCant(p, x)) : '') + ' ×</td><td><a href="#p=' + encodeURIComponent(p.id) + '" class="enlace">' + esc((p.combo ? 'COMBO ' : '') + p.n) + '</a>' +
        '<br><small class="sub">' + (pr > 0 ? esc(dinero(pr)) + esc(cadaUno(p, x)) + (porCaja(p, x) || p.pa ? ' · oferta' : '') : 'Precio a consultar') +
        (!disponible(p) ? ' · <b>agotado</b>' : '') + '</small>' +
        (p.combo ? '<br><small class="sub">Incluye: ' + esc((p.items || []).map(i => i.cant * x.cant + ' × ' + i.n).join(', ')) + '</small>' : '') +
        '</td><td class="der">' + (sub ? esc(dinero(sub)) : '') + '</td></tr>';
    }).join('');
    const hay = items.some(x => x.p && disponible(x.p));
    dlg.innerHTML = '<button class="cerrar" type="button" data-cerrar aria-label="Cerrar">×</button><div class="ficha-in pedido-comp"><div class="datos">' +
      '<p class="sub">Pedido compartido</p><h2>' + (items.length ? items.length + (items.length === 1 ? ' producto' : ' productos') : 'Pedido vacío') + '</h2>' +
      '<table class="tabla-pedido"><tbody>' + filas + '</tbody><tfoot><tr><td></td><td><b>Total aprox.</b></td><td class="der"><b>' + esc(dinero(tot)) + '</b></td></tr></tfoot></table>' +
      '<p class="sub">Precios de hoy, por unidad. Por mayor o caja cerrada se confirma por WhatsApp.</p>' +
      (hay ? '<button type="button" class="btn-principal" data-cargar-pedido>Agregar todo a mi pedido</button>' : '') + '</div></div>';
    dlg._pedido = items;
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  }
  function textoPedido() {
    const datos = leer('tienda_cliente', { nombre: '', nota: '' });
    const modo = modoEnvio();
    const l = [cfg.mensaje_pedido || 'Hola, quiero hacer este pedido:', ''];
    if (modo === 'solo_enlace') {
      const n = carrito.reduce((t, x) => t + x.cant, 0);
      l.push('Ver mi pedido (' + n + (n === 1 ? ' producto' : ' productos') + '):', enlacePedido(), '', 'Total aprox.: ' + dinero(total()));
      if (datos.nombre) l.push('Nombre: ' + datos.nombre);
      if (datos.nota) l.push('Nota: ' + datos.nota);
      return l.join('\n');
    }
    carrito.forEach(x => {
      const p = prodPorId(x.id);
      const pr = precioDe(p, x);
      const of = porCaja(p, x) ? (p.cc.conf ? ' (oferta por confirmar)' : ' (oferta)') : porConfirmar(p) ? ' (oferta por confirmar)' : p.pa ? ' (oferta)' : '';
      l.push('• ' + x.cant + (conNombreCant(p, x) ? ' ' + nomCant(p, x) : '') + ' x ' + (p.combo ? 'COMBO ' : '') + p.n + (p.c ? ' (' + p.c + ')' : '') +
        (pr > 0 ? ' — ' + dinero(pr) + (p.combo ? ' c/combo' : cadaUno(p, x)) + of + ' = ' + dinero(pr * x.cant) : ' — precio a consultar'));
      if (p.combo) (p.items || []).forEach(i => l.push('    incluye: ' + (i.cant * x.cant) + ' x ' + i.n + ' (' + i.id + ')'));
    });
    l.push('', 'Total aprox.: ' + dinero(total()));
    if (datos.nombre) l.push('Nombre: ' + datos.nombre);
    if (datos.nota) l.push('Nota: ' + datos.nota);
    if (modo !== 'solo_texto') l.push('', 'Ver el pedido en la tienda:', enlacePedido());
    l.push('', '(Pedido desde la tienda virtual. Precios por unidad; consulto precio por mayor / caja si aplica.)');
    return l.join('\n');
  }
  function actualizarEnlacePedido() { const a = $('#enviarPedido'); if (a) a.href = wa(textoPedido()); }
  function abrirCarrito() { $('#carrito').hidden = false; $('#velo').hidden = false; pintarCarrito(); const b = $('[data-cerrar-carrito]'); if (b) b.focus(); }
  function cerrarCarrito() { $('#carrito').hidden = true; $('#velo').hidden = true; $('#abrirCarrito').focus(); }
  function cambiarCant(i, v) {
    const x = carrito[Number(i)];
    if (!x) return;
    x.cant = Math.max(1, Math.floor(Number(v) || 1));
    guardar('tienda_carrito', carrito);
    pintarCuenta();
  }

  let tAviso = null;
  function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), 2200); }

  // ============================================================
  //  EVENTOS
  // ============================================================
  let espera = null;
  $('#q').addEventListener('input', ev => { f.q = ev.target.value; clearTimeout(espera); espera = setTimeout(pintarListado, 120); });
  $('#marca').addEventListener('change', ev => { f.marca = ev.target.value; pintarListado(); });
  $('#soloDisp').addEventListener('change', ev => { f.soloDisp = ev.target.checked; pintarListado(); });
  $('#limpiar').addEventListener('click', () => { f.q = ''; f.cat = ''; f.marca = ''; f.soloDisp = false; f.promo = ''; $('#q').value = ''; $('#soloDisp').checked = false; pintarCategorias(); pintarListado(); });
  $('#inicio').addEventListener('click', ev => { ev.preventDefault(); $('#limpiar').click(); window.scrollTo(0, 0); });
  $('#categorias').addEventListener('click', ev => { const b = ev.target.closest('[data-cat]'); if (!b) return; f.cat = b.dataset.cat; pintarCategorias(); pintarListado(); });
  $('#abrirCarrito').addEventListener('click', abrirCarrito);
  $('#velo').addEventListener('click', cerrarCarrito);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !$('#carrito').hidden) cerrarCarrito();
    const card = ev.target.closest && ev.target.closest('.prod');
    if (card && (ev.key === 'Enter' || ev.key === ' ') && ev.target === card) { ev.preventDefault(); abrirFicha(card.dataset.p); }
  });
  $('#secciones').addEventListener('click', ev => {
    if (ev.target.closest('[data-no-abrir]')) return;
    const fl = ev.target.closest('[data-carr]'); if (fl) { moverCarr(fl.closest('[data-carrusel]'), +fl.dataset.carr); return; }
    const vp = ev.target.closest('[data-ver-p]'); if (vp) { abrirFicha(vp.dataset.verP); return; }
    const vo = ev.target.closest('[data-ver-promo]'); if (vo) { f.promo = vo.dataset.verPromo; pintarListado(); window.scrollTo({ top: $('#secciones').offsetTop - 80, behavior: 'smooth' }); return; }
    const add = ev.target.closest('[data-agregar]');
    if (add) { agregar(add.dataset.agregar, 1); return; }
    const el = ev.target.closest('[data-elegir]');
    if (el) { abrirFicha(el.dataset.elegir); return; }
    const card = ev.target.closest('.prod');
    if (card) abrirFicha(card.dataset.p);
  });
  $('#ficha').addEventListener('click', ev => {
    const dlg = $('#ficha');
    if (ev.target === dlg || ev.target.closest('[data-cerrar]')) { cerrarFicha(); return; }
    const mi = ev.target.closest('[data-img]');
    if (mi) { $('#fImg').src = mi.dataset.img; $$('.miniaturas button', dlg).forEach(b => b.setAttribute('aria-current', String(b === mi))); return; }
    const i = $('#fCant', dlg);
    if (ev.target.closest('[data-menos]')) { i.value = Math.max(1, (Number(i.value) || 1) - 1); return; }
    if (ev.target.closest('[data-mas]')) { i.value = (Number(i.value) || 1) + 1; return; }
    if (ev.target.closest('[data-cargar-pedido]')) {
      let n = 0;
      (dlg._pedido || []).forEach(x => { if (x.p && disponible(x.p)) { agregar(x.p.id, x.cant, x.pz, x.cj); n++; } });
      cerrarFicha(); avisar(n + (n === 1 ? ' producto agregado' : ' productos agregados') + ' a su pedido'); abrirCarrito(); return;
    }
    const a = ev.target.closest('[data-agregar-ficha]');
    if (a) { const como = dlg.querySelector('input[name="fComo"]:checked'); agregar(a.dataset.agregarFicha, i.value, como && como.value === 'pz', como && como.value === 'cj'); cerrarFicha(); }
  });
  $('#ficha').addEventListener('close', () => { if (/^#(p|pedido)=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); });
  $('#carrito').addEventListener('click', ev => {
    if (ev.target.closest('[data-cerrar-carrito]')) { cerrarCarrito(); return; }
    const m = ev.target.closest('[data-c-menos]'), s = ev.target.closest('[data-c-mas]'), q = ev.target.closest('[data-c-quitar]');
    if (m) { const x = carrito[Number(m.dataset.cMenos)]; if (x) cambiarCant(m.dataset.cMenos, x.cant - 1); }
    if (s) { const x = carrito[Number(s.dataset.cMas)]; if (x) cambiarCant(s.dataset.cMas, x.cant + 1); }
    if (q) { carrito.splice(Number(q.dataset.cQuitar), 1); guardar('tienda_carrito', carrito); pintarCuenta(); }
    if (ev.target.closest('#enviarPedido') && !carrito.length) ev.preventDefault();
  });
  $('#carrito').addEventListener('change', ev => {
    if (ev.target.name === 'envio') { guardar('tienda_envio', ev.target.value); actualizarEnlacePedido(); return; } if (ev.target.dataset.cCant) cambiarCant(ev.target.dataset.cCant, ev.target.value); });
  $('#carrito').addEventListener('input', ev => {
    if (ev.target.id === 'cNombre' || ev.target.id === 'cNota') {
      guardar('tienda_cliente', { nombre: ($('#cNombre') || {}).value || '', nota: ($('#cNota') || {}).value || '' });
      actualizarEnlacePedido();
    }
  });
  window.addEventListener('hashchange', abrirDesdeHash);

  window.Tienda = { VERSION: VERSION, textoPedido: textoPedido, recargar: cargar };
  cargar();
})();
