/**
 * ============================================================
 *  FASE 12.2 — COTIZACIÓN / NOTA DE VENTA: BUSCADOR SIEMPRE VISIBLE
 *              Y PRECIO POR UNIDAD EN EL PDF (caja cerrada)
 * ============================================================
 *  Va al FINAL de index.html (después de js/fase12-menu.js). Trae sus propios estilos.
 *  Solo app (el servidor no cambia). No cambia los archivos de otras fases.
 *
 *  1) Editor de cotización y nota de venta (opción A):
 *     - El buscador "Agregar producto" queda FIJO arriba de la ventana: aunque baje en una lista larga,
 *       siempre está a la vista para agregar el siguiente producto.
 *     - Al agregar un producto (o sumar 1 al escanearlo otra vez) la ventana baja sola hasta ese producto
 *       y lo resalta.
 *     - Si lo agregó con un clic en la tarjeta (PC): el cursor queda en su CANTIDAD (escriba y Enter).
 *     - Con el lector de código de barras o Enter en el buscador: el cursor se queda en el buscador
 *       (para seguir escaneando). Enter con el buscador vacío lleva a la cantidad del último producto.
 *     - Enter (o Esc) en la cantidad, el precio o el comentario de un producto vuelve al buscador.
 *     - En el celular no se abre el teclado solo: la ventana baja al producto y el buscador sigue arriba.
 *
 *  2) PDF de cotización y nota de venta: el precio sale como antes (el de la caja, ej. "Bs 120,00") y, cuando se
 *     vende por CAJA (o paquete), debajo en letra pequeña el precio de cada unidad: "Bs 12,00 c/u (caja cerrada)".
 *     (Reemplaza PDFDoc.documento de js/fase7-pdf.js; el resto de ese archivo no cambia.)
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.App) { console.warn('fase122-documentos.js necesita app.js antes.'); return; }

  const VERSION = '12.2.3';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  // ============================================================
  //  ESTILOS
  // ============================================================
  (function estilos() {
    if (document.getElementById('f122-css')) return;
    const s = document.createElement('style');
    s.id = 'f122-css';
    s.textContent =
      '.dv-modal .dv-buscar.f122-fijo{position:sticky;top:0;z-index:8;background:#fff;margin-bottom:6px;padding-top:8px;padding-bottom:8px}' +
      '.dv-modal .dv-buscar.f122-fijo.f122-pegado{box-shadow:0 8px 14px -10px rgba(15,19,46,.45);border-bottom:1px solid var(--borde,#e2e4ec)}' +
      '.dv-modal .dv-buscar.f122-fijo .dv-res{max-height:min(260px,38vh);overflow:auto}' +
      '.dv-modal .dv-buscar.f122-fijo .f122-ayuda{display:block;font-weight:400;font-size:11.5px;color:var(--suave,#5d6280);margin-top:1px}' +
      '.dv-linea.f122-foco{box-shadow:0 0 0 2px var(--naranja,#fe9f31);border-color:var(--naranja,#fe9f31)}' +
      '@media (max-width:700px){.dv-modal .dv-buscar.f122-fijo>label>small,.dv-modal .dv-buscar.f122-fijo .f122-ayuda{display:none}' +
      '.dv-modal .dv-buscar.f122-fijo{padding-top:6px;padding-bottom:6px}.dv-modal .dv-buscar.f122-fijo .dv-res{max-height:34vh}}';
    document.head.appendChild(s);
  })();

  // ============================================================
  //  1) EDITOR: buscador fijo, ir al producto agregado, cursor en la cantidad
  // ============================================================
  const esPC = () => { try { return window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) { return true; } };
  let origen = '', origenEn = 0;          // cómo se agregó el último producto: 'clic' | 'enter'
  let ultimaUid = '';                     // último producto agregado (para Enter con el buscador vacío)
  const marcarOrigen = o => { origen = o; origenEn = Date.now(); };

  /** El elemento que hace scroll dentro de la ventana (normalmente .modal). */
  function scroller(el) {
    let x = el && el.parentElement;
    while (x && x !== document.body) {
      const oy = getComputedStyle(x).overflowY;
      if (oy === 'auto' || oy === 'scroll') return x;   // (aunque todavía no tenga barra: la tendrá al agregar productos)
      x = x.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  /** Prepara el buscador de una ventana de cotización / nota de venta (una sola vez). */
  function prepararModal(modal) {
    const bus = $('.dv-buscar', modal);
    if (!bus || bus.dataset.f122) return;
    bus.dataset.f122 = '1';
    // El buscador cubre también el relleno de la ventana (para que no se vea la lista pasar por los costados)
    const cuerpo = bus.parentElement;
    const cs = cuerpo ? getComputedStyle(cuerpo) : null;
    const izq = cs ? parseFloat(cs.paddingLeft) || 0 : 0, der = cs ? parseFloat(cs.paddingRight) || 0 : 0;
    bus.style.marginLeft = -izq + 'px'; bus.style.marginRight = -der + 'px';
    bus.style.paddingLeft = izq + 'px'; bus.style.paddingRight = der + 'px';
    bus.classList.add('f122-fijo');
    const lab = $('label', bus);
    if (lab && !$('.f122-ayuda', lab)) lab.insertAdjacentHTML('beforeend', '<span class="f122-ayuda">El buscador queda siempre arriba. ' +
      'Enter con el buscador vacío = ir a la cantidad del último producto · Enter en la cantidad = volver aquí.</span>');
    // Sombra cuando el buscador ya está "pegado" arriba
    const sc = scroller(bus);
    const sombra = () => {
      const r = bus.getBoundingClientRect(), t = sc === document.documentElement ? 0 : sc.getBoundingClientRect().top;
      bus.classList.toggle('f122-pegado', r.top <= t + 2 && sc.scrollTop > 4);
    };
    (sc === document.documentElement ? window : sc).addEventListener('scroll', sombra, { passive: true });
    sombra();
  }

  /** Baja (o sube) la ventana hasta el producto, justo debajo del buscador. */
  function mostrarLinea(div, suave) {
    const modal = div.closest('.dv-modal') || div.closest('.modal');
    const bus = modal ? $('.dv-buscar, .f122-fijo-otro', modal) : null;
    const sc = scroller(div);
    const caja = sc === document.documentElement ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
    const arriba = bus ? Math.max(caja.top, bus.getBoundingClientRect().bottom) : caja.top;
    const r = div.getBoundingClientRect();
    // Ya se ve completo: no se mueve
    if (r.top >= arriba + 4 && r.bottom <= caja.bottom - 4) return;
    const delta = r.top - (arriba + 10);
    try { sc.scrollTo({ top: sc.scrollTop + delta, behavior: suave ? 'smooth' : 'auto' }); }
    catch (e) { sc.scrollTop += delta; }
  }

  function enfocarCantidad(div) {
    const i = div && $('[data-c="cantidad"]', div);
    if (!i) return false;
    try { i.focus({ preventScroll: true }); } catch (e) { i.focus(); }
    try { i.select(); } catch (e) { /* nada */ }
    return true;
  }

  /** Se llama cuando el editor pinta un producto nuevo (clase "nueva"). */
  function productoAgregado(div) {
    if (div.dataset.f122) return;
    div.dataset.f122 = '1';
    ultimaUid = div.dataset.u || '';
    const modal = div.closest('.dv-modal');
    if (modal) prepararModal(modal);
    const deClic = origen === 'clic' && Date.now() - origenEn < 60000;
    origen = '';
    $$('.dv-linea.f122-foco', modal || document).forEach(x => x.classList.remove('f122-foco'));
    div.classList.add('f122-foco');
    setTimeout(() => div.classList.remove('f122-foco'), 2200);
    // El editor ya no mueve la ventana (ver scrollIntoView abajo): aquí se lleva el producto justo debajo del buscador
    setTimeout(() => {
      if (!div.isConnected) return;
      mostrarLinea(div, true);
      if (deClic && esPC()) enfocarCantidad(div);
    }, 0);
  }

  // Observar: ventanas nuevas del editor y productos agregados
  new MutationObserver(muts => {
    muts.forEach(m => {
      Array.from(m.addedNodes).forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.classList.contains('dv-linea') && n.classList.contains('nueva')) productoAgregado(n);
        else if (n.querySelectorAll) {
          const nueva = n.querySelector('.dv-linea.nueva');
          if (nueva) productoAgregado(nueva);
          const modal = n.classList.contains('dv-modal') ? n : n.querySelector('.dv-modal');
          if (modal) prepararModal(modal);
        }
      });
      if (m.type === 'attributes' && m.target.classList && m.target.classList.contains('dv-linea') && m.target.classList.contains('nueva')) productoAgregado(m.target);
      if (m.type === 'attributes' && m.target.classList && m.target.classList.contains('dv-modal')) prepararModal(m.target);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  // El editor llama scrollIntoView({ block: 'nearest' }) al pintar un producto nuevo: eso lo dejaba tapado por el
  // buscador fijo. Para ESE caso (producto nuevo del editor) lo maneja mostrarLinea(); todo lo demás sigue igual.
  (function () {
    const original = Element.prototype.scrollIntoView;
    if (original.f122) return;
    const nuevo = function () {
      if (this.classList && this.classList.contains('dv-linea') && this.classList.contains('nueva') && this.closest && this.closest('.dv-modal')) {
        productoAgregado(this);
        return;
      }
      return original.apply(this, arguments);
    };
    nuevo.f122 = true;
    Element.prototype.scrollIntoView = nuevo;
  })();

  $$('.dv-modal').forEach(prepararModal);   // por si la ventana ya estaba abierta

  // Cómo se agregó: clic en una tarjeta del buscador o Enter / escáner en el buscador
  document.addEventListener('pointerdown', ev => {
    const t = ev.target && ev.target.closest ? ev.target.closest('.dv-modal [data-agregar], .dv-modal #dLibre') : null;
    if (t) marcarOrigen('clic');
  }, true);
  document.addEventListener('keydown', ev => {
    const t = ev.target;
    if (!t || !t.closest || !t.closest('.dv-modal')) return;
    // Teclado sobre una tarjeta del buscador (Tab + Enter): igual que un clic
    if ((ev.key === 'Enter' || ev.key === ' ') && t.closest('[data-agregar]')) { marcarOrigen('clic'); return; }
    if (t.id === 'dBus') {
      if (ev.key !== 'Enter') return;
      if (String(t.value || '').trim()) { marcarOrigen('enter'); return; }
      // Buscador vacío + Enter: ir a la cantidad del último producto agregado (o del último de la lista)
      const modal = t.closest('.dv-modal');
      const div = (ultimaUid && $('.dv-linea[data-u="' + ultimaUid + '"]', modal)) || $$('.dv-linea', modal).pop();
      if (!div) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      mostrarLinea(div, false);
      enfocarCantidad(div);
      return;
    }
    // Esc en un campo de un producto: volver al buscador (Enter ya lo hace el editor)
    if (ev.key === 'Escape' && t.matches('input, select') && t.closest('.dv-linea')) {
      const b = $('#dBus', t.closest('.dv-modal'));
      if (b) { ev.preventDefault(); ev.stopPropagation(); try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } }
    }
  }, true);
  // Enter en un campo de un producto: el editor pone el cursor en el buscador; que no mueva la ventana
  document.addEventListener('keydown', ev => {
    const t = ev.target;
    if (ev.key !== 'Enter' || !t || !t.matches || !t.matches('.dv-linea input') || !t.closest('.dv-modal')) return;
    const b = $('#dBus', t.closest('.dv-modal'));
    if (!b) return;
    const sc = scroller(b), y = sc.scrollTop;
    setTimeout(() => { if (document.activeElement === b && Math.abs(sc.scrollTop - y) > 2) sc.scrollTop = y; }, 0);
  }, false);

  // ============================================================
  //  2) PDF de cotización / nota de venta con el precio POR UNIDAD
  // ============================================================
  function instalarPdf() {
    if (!window.PDFDoc || !PDFDoc.motor) return false;
    if (PDFDoc.documento && PDFDoc.documento.f122) return true;
    const M = PDFDoc.motor;
    const MARGEN = M.MARGEN, ANCHO = M.ANCHO;
    const n0 = v => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
    const fmt = (n, d) => (Number(n) || 0).toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 3 : d });
    const bs = v => U.bs(v);
    /** Precio por unidad: 2 decimales (hasta 4 si hace falta, ej. Bs 0,325 c/u). */
    const bsU = v => 'Bs ' + (Number(v) || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    const fechaCorta = iso => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso);
      return isNaN(d) ? String(iso) : d.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

    async function documento(tipo, id, conImg) {
      return M.conCarga('Preparando el PDF…', async () => {
        const u = F7.util;
        const d = await F7.datosDocumento(tipo, id);
        const esCot = tipo === 'COT', doc = d.doc, e = d.empresa, suc = d.suc, cli = d.cliente || {};
        const numCorto = String(doc.numero || '').split('-').pop();
        const titulo = esCot ? 'COTIZACIÓN' : 'NOTA DE VENTA';
        const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: titulo, numero: numCorto });
        H.pagina();
        await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: titulo,
          lineas: ['N.º ' + numCorto, 'Fecha: ' + fechaCorta(doc.fecha)].concat(esCot && doc.fecha_vencimiento ? ['Válida hasta: ' + fechaCorta(doc.fecha_vencimiento)] : []) });
        if (u.anulado(doc)) M.anulado(H, 'DOCUMENTO ANULADO');
        M.datos(H, [['Cliente', doc.cliente_nombre || 'Cliente general'], ['NIT / CI', doc.cliente_nit || '—']]
          .concat(cli.telefono ? [['Teléfono', cli.telefono]] : []).concat(cli.direccion ? [['Dirección', cli.direccion]] : [])
          .concat([['Atendido por', d.vendedor || '']]));
        // Imágenes de los productos (opcional)
        const imgs = new Map();
        if (conImg) {
          const c = await Catalogo.cargar();
          const pend = d.det.filter(x => x.producto_id).map(x => ({ x: x, p: c.porId.get(String(x.producto_id)) })).filter(o => o.p);
          for (let i = 0; i < pend.length; i += 6) {
            await Promise.all(pend.slice(i, i + 6).map(async o => {
              const url = Catalogo.imagen(o.p, c);
              if (!url || url === Catalogo.SIN_IMAGEN) return;
              imgs.set(String(o.x.id), await H.imagen(url, 160, false));
            }));
          }
        }
        const fac = x => (x.presentacion && x.presentacion !== 'UNIDAD' && n0(x.factor) > 1) ? n0(x.factor) : 1;
        const presTxt = x => !x.presentacion || x.presentacion === 'UNIDAD' ? (x.unidad || 'UNIDAD')
          : (u.NOMBRE_PRES[x.presentacion] || x.presentacion) + (n0(x.factor) > 1 ? ' x' + fmt(x.factor) : '');
        // Precio: el de la presentación, como antes ("Bs 120,00"); si es caja o paquete, debajo el precio de cada unidad
        const celPrecio = x => {
          const f = fac(x), pres = n0(x.precio_unitario);
          if (f <= 1) return bs(pres);
          return [{ t: bs(pres) }, { t: bsU(pres / f) + ' c/u', s: 7, c: H.gris }].concat(x.presentacion === 'CAJA' ? [{ t: 'caja cerrada', s: 6.5, c: H.gris, i: true }] : []);
        };
        const cols = [{ t: '#', w: 18, a: 'r' }].concat(conImg ? [{ t: '', w: 40 }] : [],
          [{ t: 'Código', w: 56 }, { t: 'Descripción', w: 0 }, { t: 'Cant.', w: 34, a: 'r' }, { t: 'Unidad', w: 56 }, { t: 'P. unit.', w: 90, a: 'r' }, { t: 'Subtotal', w: 66, a: 'r' }]);
        const filas = d.det.map((x, i) => [String(i + 1)].concat(conImg ? [{ img: imgs.get(String(x.id)) || null }] : [],
          [[{ t: x.codigo || '', s: 7.5 }],
            [{ t: x.descripcion, b: true }].concat(x.extra_descripcion ? [{ t: x.extra_descripcion, i: true, s: 7.5 }] : [],
              n0(x.precio_extra) > 0 ? [{ t: '+ ' + bs(x.precio_extra) + ' (precio extra, incluido)', s: 7.5, c: H.gris }] : []),
            fmt(x.cantidad), presTxt(x), celPrecio(x), [{ t: bs(x.subtotal), b: true }]]));
        M.tabla(H, cols, filas, { altoImg: 34 });

        // Resumen: izquierda (son, pago, comentario) · derecha (totales)   [igual que fase7-pdf.js]
        const totW = 200, izqW = ANCHO - 2 * MARGEN - totW - 16;
        const lineasTot = [['Subtotal', bs(doc.subtotal)]].concat(n0(doc.descuento_monto) > 0 ? [['Descuento', '- ' + bs(doc.descuento_monto)]] : []);
        let pago = '';
        if (!esCot) {
          pago = u.porCobrar(doc) ? 'Forma de pago: por cobrar en caja'
            : doc.tipo_venta === 'CREDITO' ? 'Forma de pago: Crédito · vence el ' + fechaCorta(doc.fecha_vencimiento) +
              (n0(doc.pagado_inicial) > 0 ? ' · a cuenta ' + bs(doc.pagado_inicial) : '') + ' · saldo ' + bs(d.saldo)
            : 'Forma de pago: Contado' + (d.pagos.length ? ' · ' + d.pagos.map(p => u.nombreMetodo(d.metodos, p.metodo_pago) + ' ' + bs(p.monto)).join(' · ') : '');
        }
        const validez = esCot && doc.fecha_vencimiento ? 'Cotización válida hasta el ' + fechaCorta(doc.fecha_vencimiento) + '. Pasada esa fecha, los precios y la disponibilidad pueden cambiar.' : '';
        const altoIzq = H.partir('Son: ' + F7.enLetras(doc.total), izqW, 8.5).length * 11 + (pago ? H.partir(pago, izqW, 8.5).length * 11 + 4 : 0) +
          (validez ? H.partir(validez, izqW, 8.5).length * 11 + 4 : 0) + (doc.comentario ? H.partir(doc.comentario, izqW - 14, 8.5).length * 11 + 14 : 0);
        const altoTot = lineasTot.length * 18 + 24;
        H.espacio(Math.max(altoIzq, altoTot) + 6);
        const y0 = H.y;
        const tx = ANCHO - MARGEN - totW;
        H.rect(tx, y0, totW, altoTot, null, H.borde);
        let ty = y0;
        lineasTot.forEach(l => {
          H.texto(l[0], tx + 10, ty + 5, 9, H.f.r, H.gris);
          H.texto(l[1], tx + totW - 10 - H.ancho(l[1], 9.5, H.f.b), ty + 5, 9.5, H.f.b);
          ty += 18;
        });
        H.rect(tx, ty, totW, 24, H.c2);
        H.texto('TOTAL', tx + 10, ty + 6, 12, H.f.b, H.t2);
        const tot = bs(doc.total);
        H.texto(tot, tx + totW - 10 - H.ancho(tot, 12, H.f.b), ty + 6, 12, H.f.b, H.t2);
        H.y = y0;
        H.parrafo('Son: ' + F7.enLetras(doc.total), MARGEN, izqW, 8.5, H.f.b, H.negro);
        if (pago) { H.y += 4; H.parrafo(pago, MARGEN, izqW, 8.5); }
        if (validez) { H.y += 4; H.parrafo(validez, MARGEN, izqW, 8.5, H.f.i); }
        if (doc.comentario) {
          H.y += 6;
          const ls = H.partir(doc.comentario, izqW - 14, 8.5);
          H.rect(MARGEN, H.y, izqW, ls.length * 11 + 8, H.suave);
          H.rect(MARGEN, H.y, 3, ls.length * 11 + 8, H.c2);
          ls.forEach((l, k) => H.texto(l, MARGEN + 10, H.y + 4 + k * 11, 8.5));
          H.y += ls.length * 11 + 8;
        }
        H.y = Math.max(H.y, y0 + altoTot) + 10;
        if (!esCot) M.firmas(H, ['Entregué conforme'], ['Recibí conforme']);
        M.banda(H, e.slogan || e.nombre || '', H.c1, H.t1, 11);
        M.pies(H);
        H.pdf.setTitle(M.limpio((esCot ? 'Cotización ' : 'Nota de venta ') + numCorto));
        H.pdf.setAuthor(M.limpio(e.nombre || ''));
        const bytes = await H.pdf.save();
        const nombre = M.nombreArchivo((esCot ? 'Cotizacion ' : 'Nota de venta ') + numCorto + ' - ' + (doc.cliente_nombre || 'Cliente general'));
        M.entregar(bytes, nombre, { telefono: cli.telefono, mensaje: (esCot ? 'Cotización' : 'Nota de venta') + ' N.º ' + numCorto + ' de ' + (e.nombre || '') +
          ' · Total ' + bs(doc.total) + (esCot && doc.fecha_vencimiento ? ' · válida hasta el ' + fechaCorta(doc.fecha_vencimiento) : '') });
        return true;
      });
    }
    documento.f122 = true;
    PDFDoc.documento = documento;
    return true;
  }
  if (!instalarPdf()) window.addEventListener('load', instalarPdf);

  // ============================================================
  //  3) Precio c/u de la caja para la hoja "Imprimir", el ticket y la ventana de la nota
  //     (fase7-ventas.js llama F122.cu(x) / F122.cuHtml(x) en esos 3 lugares; ver cambios-12.2.md)
  // ============================================================
  /** "Bs 940,00 c/u (caja cerrada)" si la línea se vendió por caja o paquete; si no, ''. */
  function cu(x) {
    const n = v => { const k = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(k) ? k : 0; };
    const f = x && x.presentacion && x.presentacion !== 'UNIDAD' ? n(x.factor) : 0;
    if (!(f > 1) || !(n(x.precio_unitario) > 0)) return '';
    return 'Bs ' + (n(x.precio_unitario) / f).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + ' c/u' +
      (x.presentacion === 'CAJA' ? ' (caja cerrada)' : '');
  }
  const cuHtml = x => { const t = cu(x); return t ? '<small style="display:block;font-size:.8em;color:#6b708a;font-weight:400">' + t + '</small>' : ''; };

  // ============================================================
  //  4) 12.2.3: BUSCADOR FIJO también en Nueva compra, Ajuste, Nuevo pedido, Traspaso directo,
  //     Listas de productos, Devolución sin nota y Productos del proveedor
  //     - El buscador queda arriba de la ventana; el producto agregado se muestra (justo debajo del buscador)
  //       y se resalta; con clic en la tarjeta (PC) el cursor va a su cantidad.
  //     - Enter o Esc en la cantidad vuelve al buscador (en Compra y Ajuste el Enter ya lo hacía).
  // ============================================================
  const OTROS = [
    { bus: 'cBuscador', lin: 'cLineas', enter: true },     // Nueva compra (el producto nuevo va ARRIBA)
    { bus: 'aBuscador', lin: 'aLineas', enter: true },     // Ajuste de inventario
    { bus: 'peBuscador', lin: 'peLineas' },                // Nuevo pedido
    { bus: 'tdBuscador', lin: 'tdLineas' },                // Traspaso directo
    { bus: 'f9lBus', lin: 'f9lLineas' },                   // Listas de productos
    { bus: 'f9Bus', lin: 'f9Lineas' },                     // Devolución sin nota de venta
    { bus: 'ppBuscador', lin: 'ppLista' }                  // Productos de un proveedor
  ];
  const claveFila = tr => {
    if (tr.dataset.l) return 'l' + tr.dataset.l;           // pedidos y traspasos: id propio de la línea
    const b = $('b', tr), m = $('.mono', tr);
    return (b ? b.textContent.trim() : '') + '|' + (m ? m.textContent.trim() : '');
  };
  function prepararOtro(modal, def) {
    const bus = document.getElementById(def.bus);
    if (!bus || bus.dataset.f122 || !modal.contains(bus)) return;
    bus.dataset.f122 = '1';
    const cuerpo = bus.closest('.cuerpo') || bus.parentElement;
    const cs = getComputedStyle(cuerpo);
    const izq = parseFloat(cs.paddingLeft) || 0, der = parseFloat(cs.paddingRight) || 0;
    // Dentro de .form-2 (compra, ajuste) el buscador ocupa toda la fila; se estira hasta los bordes de la ventana
    const enGrilla = bus.parentElement !== cuerpo;
    const r1 = bus.getBoundingClientRect(), r2 = cuerpo.getBoundingClientRect();
    const mI = enGrilla ? r1.left - r2.left : izq, mD = enGrilla ? r2.right - r1.right : der;
    bus.style.marginLeft = -mI + 'px'; bus.style.marginRight = -mD + 'px';
    bus.style.paddingLeft = mI + 'px'; bus.style.paddingRight = mD + 'px';
    bus.classList.add('f122-fijo-otro');
    const sc = scroller(bus);
    const sombra = () => {
      const t = sc === document.documentElement ? 0 : sc.getBoundingClientRect().top;
      bus.classList.toggle('f122-pegado', bus.getBoundingClientRect().top <= t + 2 && sc.scrollTop > 4);
    };
    (sc === document.documentElement ? window : sc).addEventListener('scroll', sombra, { passive: true });
    // Lo que se vea "debajo del buscador" (también cuando el navegador mueve la ventana al poner el cursor en una cantidad)
    const ajustar = () => { if (sc !== document.documentElement) sc.style.scrollPaddingTop = (bus.offsetHeight + 8) + 'px'; };
    ajustar();
    try { new ResizeObserver(ajustar).observe(bus); } catch (e) { /* navegador viejo */ }
    // Líneas: detectar el producto agregado
    const lin = document.getElementById(def.lin);
    if (!lin) return;
    let antes = new Set($$('tbody tr', lin).map(claveFila));
    new MutationObserver(() => {
      const filas = $$('tbody tr', lin);
      const ahora = filas.map(claveFila);
      const nueva = filas.find((tr, i) => ahora[i] && !antes.has(ahora[i]));
      antes = new Set(ahora);
      if (!nueva) return;
      const deClic = origenOtro === 'clic' && Date.now() - origenOtroEn < 60000;
      origenOtro = '';
      $$('tr.f122-foco', lin).forEach(x => x.classList.remove('f122-foco'));
      nueva.classList.add('f122-foco');
      setTimeout(() => nueva.classList.remove('f122-foco'), 2200);
      setTimeout(() => {
        if (!nueva.isConnected) return;
        const activo = document.activeElement;
        // Compra y Ajuste ya ponen el cursor en la cantidad: no se cambia
        if (activo && nueva.contains(activo)) return;
        mostrarLinea(nueva, true);
        if (deClic && esPC()) {
          const i = $('input[data-cant], input[data-campo="cantidad"], input.num-in, input.entrada', nueva);
          if (i) { try { i.focus({ preventScroll: true }); i.select(); } catch (e) { i.focus(); } }
        }
      }, 0);
    }).observe(lin, { childList: true, subtree: true });
  }
  let origenOtro = '', origenOtroEn = 0;
  document.addEventListener('pointerdown', ev => {
    const t = ev.target && ev.target.closest ? ev.target.closest('[data-agregar], [data-f8p], [data-f9l], [data-f9p], [data-f9-add], [data-f9-addmarc]') : null;
    if (t && !t.closest('.dv-modal')) { origenOtro = 'clic'; origenOtroEn = Date.now(); }
  }, true);
  // Enter / Esc en una cantidad (pedido, traspaso, lista, devolución): volver al buscador
  document.addEventListener('keydown', ev => {
    const t = ev.target;
    if ((ev.key !== 'Enter' && ev.key !== 'Escape') || !t || !t.matches || !t.matches('input') || t.closest('.dv-modal')) return;
    const def = OTROS.find(d => { const l = document.getElementById(d.lin); return l && l.contains(t); });
    if (!def) return;
    if (ev.key === 'Enter' && def.enter) return;            // compra y ajuste: ya lo hace su propio código
    const bus = document.getElementById(def.bus);
    const i = bus && $('input.entrada', bus);
    if (!i) return;
    ev.preventDefault();
    if (ev.key === 'Escape') ev.stopPropagation();          // Esc no cierra la ventana: solo vuelve al buscador
    // (al salir de la cantidad el navegador ya avisa el cambio: no se repite)
    try { i.focus({ preventScroll: true }); } catch (e) { i.focus(); }
  }, true);
  function revisarOtros() {
    OTROS.forEach(def => {
      const bus = document.getElementById(def.bus);
      if (!bus || bus.dataset.f122) return;
      const modal = bus.closest('.modal');
      if (modal && !modal.classList.contains('dv-modal')) prepararOtro(modal, def);
    });
  }
  (function () {
    const s = document.getElementById('f122-css');
    if (s) s.textContent +=
      '.modal .f122-fijo-otro{position:sticky;top:0;z-index:8;background:#fff;padding-top:6px;padding-bottom:4px}' +
      '.modal .f122-fijo-otro.f122-pegado{box-shadow:0 8px 14px -10px rgba(15,19,46,.45);border-bottom:1px solid var(--borde,#e2e4ec)}' +
      '.modal .f122-fijo-otro .bp-tarjetas{max-height:min(300px,38vh)}' +
      '.modal .f122-fijo-otro .campo{margin-bottom:6px}' +
      'tr.f122-foco td{background:#fff3dc!important;transition:background .3s}' +
      '@media (max-width:700px){.modal .f122-fijo-otro label small{display:none}.modal .f122-fijo-otro .bp-tarjetas{max-height:30vh}}';
    let p = false;
    new MutationObserver(() => { if (p) return; p = true; requestAnimationFrame(() => { p = false; revisarOtros(); }); })
      .observe(document.documentElement, { childList: true, subtree: true });
  })();

  window.F122 = { VERSION: VERSION, mostrarLinea: mostrarLinea, cu: cu, cuHtml: cuHtml };
})();
