/* =========================================================
   KIT DE TIENDA PROPIA — js/tienda.js
   Lea GUIA.md primero. Este archivo hace 6 cosas, en este orden:
     1. Pide los datos a Tienda.gs
     2. Pone nombre, logo, colores, portada y franja de temporada
     3. Dibuja las tarjetas de productos y combos
     4. Buscador y filtro por categoría
     5. Carrito (se guarda en este equipo)
     6. Arma el mensaje y el enlace de WhatsApp
   ========================================================= */
(function () {
  'use strict';

  // ---------- Ayudantes pequeños ----------
  const $ = id => document.getElementById(id);
  // esc(): SIEMPRE pase por aquí cualquier texto que venga de los datos antes de meterlo en el HTML (evita que un texto rompa la página)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const bs = n => 'Bs ' + Number(n || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Dibujo gris para productos sin foto (o si la foto no carga)
  const SIN_FOTO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f2f4f7"/><path d="M28 68l15-19 10 12 8-9 13 16z" fill="#c5ccd4"/></svg>');
  let datos = null;     // todo lo que manda Tienda.gs: { config, productos, combos }
  let todos = [];       // productos + combos juntos
  let carrito = JSON.parse(localStorage.getItem('kit_carrito') || '[]');   // [{ id, cant }]

  // =========================================================
  // 1. PEDIR LOS DATOS
  // =========================================================
  async function cargar() {
    try {
      // Vista previa de una temporada (panel → Temporadas → "Ver cómo queda" abre ?vista=TEMP-…)
      const vista = (/[?&]vista=([\w-]+)/.exec(location.search) || [])[1];
      const r = await fetch(TIENDA.API_URL + (vista ? '?temporada=' + encodeURIComponent(vista) : ''), { cache: 'no-store' });
      datos = await r.json();
      if (!datos.ok) throw new Error(datos.error || 'Sin datos');
    } catch (e) {
      $('productos').innerHTML = '<p>No se pudo cargar la tienda. Revise su conexión.</p>';
      return;
    }
    todos = datos.productos.concat(datos.combos || []);
    aplicarAspecto();
    llenarCategorias();
    pintarProductos();
    pintarCarrito();
  }

  // =========================================================
  // 2. NOMBRE, LOGO, COLORES, PORTADA, TEMPORADA
  // =========================================================
  function aplicarAspecto() {
    const c = datos.config;
    document.title = c.nombre_tienda;
    $('nombre').textContent = c.nombre_tienda;
    $('slogan').textContent = c.slogan || '';
    if (c.logo) { $('logo').src = c.logo; $('logo').hidden = false; }
    // Colores de Apariencia (o de la temporada activa) → variables CSS --c1 y --c2
    document.documentElement.style.setProperty('--c1', c.color_principal);
    document.documentElement.style.setProperty('--c2', c.color_secundario);

    // Temporada activa (si hay): franja de aviso y varias imágenes de portada
    const t = c.temporada;
    if (t && t.vista) {   // es solo una vista previa: avisar
      $('franja').hidden = false;
      $('franja').textContent = 'Vista previa de la temporada ' + t.nombre + ' (los clientes todavía no la ven)';
      $('franja').style.background = '#1a73e8'; $('franja').style.color = '#fff';
    } else if (t && t.aviso && t.aviso.texto) {
      $('franja').hidden = false;
      $('franja').textContent = t.aviso.texto;
      $('franja').style.background = t.aviso.fondo;
      $('franja').style.color = t.aviso.color;
    }
    // Portada: la primera imagen de la temporada, o la de Apariencia
    const ban = t && t.banners && t.banners.length ? t.banners[0] : { img: c.banner_imagen, texto: c.banner_texto };
    if (ban.img || ban.texto) {
      $('portada').hidden = false;
      $('portada').innerHTML = (ban.img ? '<img src="' + esc(ban.img) + '" alt="">' : '') + (ban.texto ? '<h2>' + esc(ban.texto) + '</h2>' : '');
    }
    $('pie').innerHTML = esc(c.nombre_tienda) + (c.direccion ? ' · ' + esc(c.direccion) : '') + (c.horario ? '<br>' + esc(c.horario) : '');
  }

  // =========================================================
  // 3. TARJETAS DE PRODUCTOS Y COMBOS
  // =========================================================
  // Sello de la temporada (ej. "🎄 Navidad"): en todos los productos o solo en los que tienen oferta
  function selloTemporada(p) {
    const se = datos.config.temporada && datos.config.temporada.sello;
    if (!se || !se.texto || (se.a === 'ofertas' && !p.pa)) return '';
    return '<span class="chip oferta">' + esc(se.texto) + '</span>';
  }
  function tarjeta(p) {
    const agotado = p.disp === 'AGOTADO';
    return '<article class="tarjeta">' +
      '<img src="' + esc(p.img || SIN_FOTO) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + SIN_FOTO + '\'">' +
      '<div class="chips">' +
        (p.combo ? '<span class="chip combo">Combo</span>' : '') +
        (p.pa ? '<span class="chip oferta">Oferta</span>' : '') +
        (agotado ? '<span class="chip agotado">Agotado</span>' : '') +
        (p.nuevo ? '<span class="chip">Nuevo stock</span>' : '') +
        selloTemporada(p) +
      '</div>' +
      (p.m ? '<span class="marca">' + esc(p.m) + '</span>' : '') +
      '<span class="nombre">' + esc(p.n) + '</span>' +
      (p.pa ? '<span class="antes">' + bs(p.pa) + '</span>' : '') +                          // precio anterior (hay oferta)
      (p.combo && p.sep > p.p ? '<span class="antes">Por separado ' + bs(p.sep) + '</span>' : '') +
      '<span class="precio">' + (p.p > 0 ? bs(p.p) : 'Consultar precio') + '</span>' +
      '<button type="button" data-agregar="' + esc(p.id) + '"' + (agotado ? ' disabled' : '') + '>' + (agotado ? 'Agotado' : 'Agregar') + '</button>' +
    '</article>';
  }
  function pintarProductos() {
    const q = sinTildes($('buscar').value).split(/\s+/).filter(Boolean);
    const cat = $('categoria').value;
    const lista = todos.filter(p => (!cat || p.cat === cat) &&
      q.every(w => sinTildes(p.n + ' ' + p.m + ' ' + p.c).indexOf(w) >= 0));
    $('productos').innerHTML = lista.map(tarjeta).join('') || '<p>No hay productos con esa búsqueda.</p>';
  }

  // =========================================================
  // 4. BUSCADOR Y CATEGORÍAS
  // =========================================================
  function llenarCategorias() {
    const cats = Array.from(new Set(todos.map(p => p.cat).filter(Boolean))).sort();
    $('categoria').innerHTML += cats.map(c => '<option>' + esc(c) + '</option>').join('');
  }
  $('buscar').addEventListener('input', pintarProductos);
  $('categoria').addEventListener('change', pintarProductos);

  // =========================================================
  // 5. CARRITO
  // =========================================================
  const buscar = id => todos.find(p => p.id === id);
  function guardar() { localStorage.setItem('kit_carrito', JSON.stringify(carrito)); pintarCarrito(); }
  function agregar(id) {
    const ya = carrito.find(x => x.id === id);
    if (ya) ya.cant++; else carrito.push({ id: id, cant: 1 });
    guardar();
  }
  function pintarCarrito() {
    carrito = carrito.filter(x => buscar(x.id));              // quita lo que ya no está en la tienda
    $('cuenta').textContent = carrito.reduce((t, x) => t + x.cant, 0);
    $('lineas').innerHTML = carrito.map(x => {
      const p = buscar(x.id);
      return '<div class="linea"><span>' + x.cant + ' × ' + esc(p.n) + '</span><span>' + bs(p.p * x.cant) +
        ' <button type="button" data-quitar="' + esc(p.id) + '" aria-label="Quitar">✕</button></span></div>';
    }).join('') || '<p>Su pedido está vacío.</p>';
    $('total').textContent = bs(carrito.reduce((t, x) => t + buscar(x.id).p * x.cant, 0));
    $('enviar').href = enlaceWhatsApp();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-agregar]'); if (a) agregar(a.dataset.agregar);
    const q = e.target.closest('[data-quitar]'); if (q) { carrito = carrito.filter(x => x.id !== q.dataset.quitar); guardar(); }
  });
  $('verCarrito').onclick = () => { $('carrito').hidden = false; };
  $('cerrarCarrito').onclick = () => { $('carrito').hidden = true; };
  $('cliente').addEventListener('input', () => { $('enviar').href = enlaceWhatsApp(); });

  // =========================================================
  // 6. MENSAJE DE WHATSAPP
  // =========================================================
  function enlaceWhatsApp() {
    if (!datos) return '#';
    const c = datos.config;
    const lineas = [c.mensaje_pedido || 'Hola, quiero hacer este pedido:', ''];
    carrito.forEach(x => {
      const p = buscar(x.id);
      lineas.push('• ' + x.cant + ' x ' + (p.combo ? 'COMBO ' : '') + p.n + ' (' + p.id + ') — ' + bs(p.p * x.cant));
    });
    lineas.push('', 'Total aprox.: ' + $('total').textContent);
    if ($('cliente').value.trim()) lineas.push('Nombre: ' + $('cliente').value.trim());
    // Enlace al pedido: lo abre la tienda principal (tienda/#pedido=…) con los precios del día
    if (c.url_tienda && carrito.length) lineas.push('', 'Ver el pedido: ' + c.url_tienda + '#pedido=' + carrito.map(x => encodeURIComponent(x.id) + ':' + x.cant).join(','));
    return 'https://wa.me/' + c.whatsapp + '?text=' + encodeURIComponent(lineas.join('\n'));
  }

  cargar();
})();
