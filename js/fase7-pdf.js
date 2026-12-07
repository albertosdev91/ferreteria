/**
 * ============================================================
 *  FASE 7.10: PDF REAL (archivo .pdf liviano, con texto) y ENVIARLO
 * ============================================================
 *  Usa la librería pdf-lib (js/lib/pdf-lib.min.js, se carga solo cuando hace falta
 *  y queda guardada en el equipo: funciona sin internet).
 *
 *  Documentos:
 *    PDFDoc.documento('COT'|'VENTA', id, conImagenes)   Cotización / Nota de venta
 *    PDFDoc.recibo(pagoId)                              Recibo de pago de un cliente
 *    PDFDoc.estadoSemanal(cliente)                      Estado de cuenta semanal
 *    PDFDoc.lista(datos)                                Lista de productos / precios (Fase 5)
 *
 *  Al terminar se abre la ventana "PDF listo":
 *    - Compartir (celular): WhatsApp, Telegram, correo… con el ARCHIVO adjunto.
 *    - Descargar / Ver.
 *    - En PC: "Abrir WhatsApp" (Web) con el mensaje; el archivo descargado se adjunta a mano.
 * ============================================================
 */
(function () {
  'use strict';

  const esc = U.esc;
  const $ = (s, el) => (el || document).querySelector(s);
  const txt = v => String(v == null ? '' : v).trim();
  const n0 = v => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const fmt = (n, d) => (Number(n) || 0).toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 3 : d });
  const bs = v => U.bs(v);
  const mismo = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
  const fechaCorta = iso => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(d) ? String(iso) : d.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
  const hoyISO = () => U.ahoraISO().slice(0, 10);

  // ============================================================
  //  LIBRERÍA
  // ============================================================
  let carga = null;
  function libreria() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!carga) carga = new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = 'js/lib/pdf-lib.min.js';
      s.onload = () => window.PDFLib ? ok(window.PDFLib) : mal(new Error('La librería de PDF no se cargó bien.'));
      s.onerror = () => { carga = null; mal(new Error('No se pudo cargar el generador de PDF (falta js/lib/pdf-lib.min.js o no hay internet la primera vez).')); };
      document.head.appendChild(s);
    });
    return carga;
  }

  // ---------- Texto: la fuente estándar del PDF (WinAnsi) no tiene todos los símbolos ----------
  const WIN = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const CAMBIO = { '−': '-', '‐': '-', '‑': '-', '⚠': '!', '⊘': '', '✔': '', '✓': '', '📍': '', '›': '>', '‹': '<', ' ': ' ', ' ': ' ', '\t': ' ' };
  function limpio(s) {
    s = String(s == null ? '' : s);
    let out = '';
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (ch === '\n') { out += ch; continue; }
      if (c >= 32 && c < 127) out += ch;
      else if (c >= 160 && c <= 255) out += ch;
      else if (WIN.indexOf(ch) >= 0) out += ch;
      else if (Object.prototype.hasOwnProperty.call(CAMBIO, ch)) out += CAMBIO[ch];
      else if (c > 0xffff) { /* emojis: se quitan */ }
      else out += ch.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '');
    }
    return out;
  }
  const rgbHex = (L, hex) => {
    const h = String(App.colorValido(hex) || hex || '#000000').replace('#', '');
    const v = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
    return L.rgb(parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255);
  };

  // ---------- Imágenes (logo y fotos): se convierten a PNG/JPG chicos ----------
  function conTiempo(p, ms) { return Promise.race([p, new Promise((_, mal) => setTimeout(() => mal(new Error('tiempo')), ms))]); }
  async function imagenBytes(url, max, png) {
    if (!url || /\.svg(\?|$)/i.test(url)) return null;
    try {
      const r = await conTiempo(fetch(url, { mode: 'cors', credentials: 'omit' }), 9000);
      if (!r.ok) return null;
      const blob = await r.blob();
      if (/svg/i.test(blob.type)) return null;
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bmp.width * k));
      cv.height = Math.max(1, Math.round(bmp.height * k));
      const g = cv.getContext('2d');
      if (!png) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); }
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      const out = await new Promise(ok => cv.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.8));
      return { bytes: new Uint8Array(await out.arrayBuffer()), png: png, w: cv.width, h: cv.height };
    } catch (e) {
      return null;   // sin internet, sin permiso o formato raro: el PDF sale sin esa imagen
    }
  }

  // ============================================================
  //  HOJA: páginas tamaño carta, cursor de arriba hacia abajo, tablas con salto de página
  // ============================================================
  const ANCHO = 612, ALTO = 792, MARGEN = 36, PIE = 30;

  async function nuevaHoja(op) {
    const L = await libreria();
    const pdf = await L.PDFDocument.create();
    const f = {
      r: await pdf.embedFont(L.StandardFonts.Helvetica),
      b: await pdf.embedFont(L.StandardFonts.HelveticaBold),
      i: await pdf.embedFont(L.StandardFonts.HelveticaOblique)
    };
    const e = op.empresa || {};
    const c1h = App.colorValido(e.color_principal) || '#0f132e';
    const c2h = App.colorValido(e.color_secundario) || '#fe9f31';
    const H = {
      L: L, pdf: pdf, f: f, op: op,
      c1: rgbHex(L, c1h), c2: rgbHex(L, c2h), t1: rgbHex(L, App.textoSobre(c1h)), t2: rgbHex(L, App.textoSobre(c2h)),
      negro: rgbHex(L, '#1d2033'), gris: rgbHex(L, '#6b708a'), borde: rgbHex(L, '#dfe2ea'), suave: rgbHex(L, '#f4f5f9'),
      rojo: rgbHex(L, '#c62828'), blanco: rgbHex(L, '#ffffff'),
      page: null, y: 0, imgs: new Map()
    };
    H.ancho = (t, s, fu) => (fu || f.r).widthOfTextAtSize(limpio(t), s);
    H.pagina = () => { H.page = pdf.addPage([ANCHO, ALTO]); H.y = MARGEN; if (pdf.getPageCount() > 1 && op.cabeceraCorta !== false) cabeceraCorta(H); return H.page; };
    H.texto = (t, x, y, s, fu, color) => {
      const v = limpio(t);
      if (!v) return;
      H.page.drawText(v, { x: x, y: ALTO - y - s * 0.8, size: s, font: fu || f.r, color: color || H.negro });
    };
    H.rect = (x, y, w, h, color, borde) => H.page.drawRectangle(Object.assign({ x: x, y: ALTO - y - h, width: w, height: h },
      color ? { color: color } : {}, borde ? { borderColor: borde, borderWidth: 0.8 } : {}));
    H.linea = (x1, y1, x2, y2, color, grosor) => H.page.drawLine({ start: { x: x1, y: ALTO - y1 }, end: { x: x2, y: ALTO - y2 }, thickness: grosor || 0.6, color: color || H.borde });
    /** Parte un texto en líneas que entran en "ancho". */
    H.partir = (t, ancho, s, fu) => {
      fu = fu || f.r;
      const lineas = [];
      limpio(t).split('\n').forEach(par => {
        const palabras = par.split(/\s+/).filter(Boolean);
        let actual = '';
        palabras.forEach(p => {
          while (fu.widthOfTextAtSize(p, s) > ancho && p.length > 1) {   // palabra más larga que la columna
            let k = p.length - 1;
            while (k > 1 && fu.widthOfTextAtSize(p.slice(0, k), s) > ancho) k--;
            if (actual) { lineas.push(actual); actual = ''; }
            lineas.push(p.slice(0, k));
            p = p.slice(k);
          }
          const prueba = actual ? actual + ' ' + p : p;
          if (fu.widthOfTextAtSize(prueba, s) <= ancho) actual = prueba;
          else { if (actual) lineas.push(actual); actual = p; }
        });
        lineas.push(actual);
      });
      return lineas;
    };
    /** Párrafo con salto de línea automático. Devuelve el alto usado. */
    H.parrafo = (t, x, ancho, s, fu, color, interlinea) => {
      const lh = s * (interlinea || 1.3);
      const ls = H.partir(t, ancho, s, fu);
      ls.forEach(l => { H.espacio(lh); H.texto(l, x, H.y, s, fu, color); H.y += lh; });
      return ls.length * lh;
    };
    /** Si no entra "alto", pasa a la página siguiente. */
    H.espacio = alto => { if (H.y + alto > ALTO - MARGEN - PIE) { H.pagina(); return true; } return false; };
    H.imagen = async (url, max, png) => {
      if (!url) return null;
      const k = url + '|' + max + '|' + (png ? 1 : 0);
      if (H.imgs.has(k)) return H.imgs.get(k);
      const d = await imagenBytes(url, max, png);
      let img = null;
      if (d) { try { img = d.png ? await pdf.embedPng(d.bytes) : await pdf.embedJpg(d.bytes); } catch (e) { img = null; } }
      H.imgs.set(k, img);
      return img;
    };
    H.dibujarImagen = (img, x, y, w, h) => {
      if (!img) return;
      const k = Math.min(w / img.width, h / img.height);
      const iw = img.width * k, ih = img.height * k;
      H.page.drawImage(img, { x: x + (w - iw) / 2, y: ALTO - y - h + (h - ih) / 2, width: iw, height: ih });
    };
    return H;
  }

  /** Cabecera grande: franja con el color principal, logo, empresa, sucursal y recuadro del documento. */
  async function cabecera(H, op) {
    const e = op.empresa || {}, suc = op.suc || {};
    const x0 = MARGEN, w = ANCHO - 2 * MARGEN, alto = 74;
    H.rect(x0, H.y, w, alto, H.c1);
    let x = x0 + 10;
    const logo = op.logo ? await H.imagen(op.logo, 240, true) : null;
    if (logo) { H.dibujarImagen(logo, x, H.y + 9, 56, 56); x += 64; }
    const cajaW = 176;
    const anchoTxt = w - (x - x0) - cajaW - 18;
    let yy = H.y + 12;
    H.partir(e.nombre || '', anchoTxt, 16, H.f.b).slice(0, 2).forEach(l => { H.texto(l, x, yy, 16, H.f.b, H.t1); yy += 18; });
    if (suc.nombre) { H.texto(suc.nombre, x, yy, 10, H.f.r, H.t1); yy += 13; }
    const contacto = [suc.direccion || e.direccion, suc.telefono || e.telefono ? 'Tel. ' + (suc.telefono || e.telefono) : ''].filter(Boolean).join(' · ');
    if (contacto) H.partir(contacto, anchoTxt, 7.5).slice(0, 2).forEach(l => { H.texto(l, x, yy, 7.5, H.f.r, H.t1); yy += 9.5; });
    // Recuadro del documento (blanco)
    const bx = x0 + w - cajaW - 8, by = H.y + 8, bh = alto - 16;
    H.rect(bx, by, cajaW, bh, H.blanco);
    let ty = by + 7;
    const derecha = (t, s, fu, color) => { const v = limpio(t); H.texto(v, bx + cajaW - 8 - H.ancho(v, s, fu), ty, s, fu, color); ty += s + 3; };
    derecha(op.titulo || '', 12, H.f.b, H.c1);
    (op.lineas || []).slice(0, 4).forEach(l => derecha(l, 8.5, H.f.r, H.negro));
    H.y += alto;
    H.rect(x0, H.y, w, 4, H.c2);
    H.y += 14;
  }
  /** Páginas siguientes: una línea con la empresa y el documento. */
  function cabeceraCorta(H) {
    const op = H.op, e = op.empresa || {};
    H.texto(e.nombre || '', MARGEN, H.y, 9, H.f.b, H.c1);
    const t = limpio(op.titulo + (op.numero ? ' N.º ' + op.numero : ''));
    H.texto(t, ANCHO - MARGEN - H.ancho(t, 9, H.f.b), H.y, 9, H.f.b, H.c1);
    H.y += 13;
    H.rect(MARGEN, H.y, ANCHO - 2 * MARGEN, 2, H.c2);
    H.y += 10;
  }
  /** Pie de todas las páginas: datos de la empresa, quién lo generó y número de página. */
  function pies(H) {
    const op = H.op, e = op.empresa || {}, suc = op.suc || {};
    const izq = [e.nombre, suc.nombre, (suc.telefono || e.telefono) ? 'Tel. ' + (suc.telefono || e.telefono) : ''].filter(Boolean).join(' · ');
    const quien = op.usuario || (Sesion.actual && (Sesion.actual.nombre || Sesion.actual.usuario)) || '';
    const pages = H.pdf.getPages();
    pages.forEach((p, i) => {
      H.page = p;
      const y = ALTO - MARGEN - 14;
      H.linea(MARGEN, y - 4, ANCHO - MARGEN, y - 4, H.borde, 0.5);
      H.texto(H.partir(izq, 300, 7.5)[0] || '', MARGEN, y, 7.5, H.f.r, H.gris);
      const der = limpio('Generado' + (quien ? ' por ' + quien : '') + ' el ' + U.fechaCorta(U.ahoraISO()) + ' · Página ' + (i + 1) + ' de ' + pages.length);
      H.texto(der, ANCHO - MARGEN - H.ancho(der, 7.5), y, 7.5, H.f.r, H.gris);
    });
  }

  /**
   * Tabla con encabezado repetido en cada página.
   * cols: [{ t: 'Título', w: ancho (o 0 = el resto), a: 'l'|'r'|'c', img: true }]
   * filas: [[celda…]]; celda = texto | [{ t, b, i, s, c }] (varias líneas) | { img: imagenPdf }
   */
  function tabla(H, cols, filas, op) {
    op = op || {};
    const x0 = MARGEN, W = ANCHO - 2 * MARGEN;
    const fijo = cols.reduce((s, c) => s + (c.w || 0), 0);
    const libres = cols.filter(c => !c.w).length || 1;
    const anchos = cols.map(c => c.w || (W - fijo) / libres);
    const pad = 4, sBase = op.s || 8.5;
    const cab = () => {
      H.espacio(18 + 20);
      H.rect(x0, H.y, W, 16, op.fondoCab || H.c1);
      let x = x0;
      cols.forEach((c, i) => {
        const t = limpio(String(c.t || '').toUpperCase());
        const tx = c.a === 'r' ? x + anchos[i] - pad - H.ancho(t, 7, H.f.b) : c.a === 'c' ? x + (anchos[i] - H.ancho(t, 7, H.f.b)) / 2 : x + pad;
        H.texto(t, tx, H.y + 4.5, 7, H.f.b, op.textoCab || H.t1);
        x += anchos[i];
      });
      H.y += 16;
    };
    cab();
    filas.forEach((fila, n) => {
      // Preparar celdas y alto de la fila
      const celdas = fila.map((cel, i) => {
        if (cel && cel.img !== undefined) return { img: cel.img, alto: cel.img ? (op.altoImg || 34) : 0 };
        const partes = Array.isArray(cel) ? cel : [{ t: cel }];
        const lineas = [];
        partes.forEach(p => {
          if (p == null || p.t == null || p.t === '') return;
          const s = p.s || sBase, fu = p.b ? H.f.b : p.i ? H.f.i : H.f.r;
          H.partir(String(p.t), anchos[i] - 2 * pad, s, fu).forEach(l => lineas.push({ t: l, s: s, fu: fu, c: p.c }));
        });
        return { lineas: lineas, alto: lineas.reduce((a, l) => a + l.s * 1.25, 0) };
      });
      const alto = Math.max(14, ...celdas.map(c => c.alto)) + 2 * pad;
      if (H.espacio(alto)) cab();
      if (op.cebra && n % 2) H.rect(x0, H.y, W, alto, H.suave);
      let x = x0;
      celdas.forEach((c, i) => {
        const col = cols[i];
        if (c.img !== undefined) { H.dibujarImagen(c.img, x + 2, H.y + 2, anchos[i] - 4, alto - 4); x += anchos[i]; return; }
        let yy = H.y + pad + Math.max(0, (alto - 2 * pad - c.alto) / 2);
        c.lineas.forEach(l => {
          const tx = col.a === 'r' ? x + anchos[i] - pad - l.fu.widthOfTextAtSize(l.t, l.s) : col.a === 'c' ? x + (anchos[i] - l.fu.widthOfTextAtSize(l.t, l.s)) / 2 : x + pad;
          H.texto(l.t, tx, yy, l.s, l.fu, l.c || H.negro);
          yy += l.s * 1.25;
        });
        x += anchos[i];
      });
      H.y += alto;
      H.linea(x0, H.y, x0 + W, H.y, H.borde, 0.5);
    });
    H.y += 8;
  }

  /** Recuadro de datos "Etiqueta: valor" en 2 columnas. */
  function datos(H, pares, op) {
    op = op || {};
    const x0 = MARGEN, W = ANCHO - 2 * MARGEN, colW = (W - 20) / 2, lab = 66;
    const filas = [];
    for (let i = 0; i < pares.length; i += 2) filas.push([pares[i], pares[i + 1]]);
    const prep = filas.map(f => f.map(p => p ? H.partir(p[1], colW - lab - 4, 9, H.f.b) : []));
    const alto = prep.reduce((a, f) => a + Math.max(f[0].length, f[1].length, 1) * 12, 0) + 12;
    H.espacio(alto);
    H.rect(x0, H.y, W, alto, null, H.borde);
    let y = H.y + 7;
    filas.forEach((f, k) => {
      f.forEach((p, j) => {
        if (!p) return;
        const x = x0 + 10 + j * (colW + 10);
        H.texto(p[0] + ':', x, y, 8.5, H.f.r, H.gris);
        prep[k][j].forEach((l, m) => H.texto(l, x + lab, y + m * 12, 9, H.f.b, op.colores && op.colores[p[0]] || H.negro));
      });
      y += Math.max(prep[k][0].length, prep[k][1].length, 1) * 12;
    });
    H.y += alto + 10;
  }

  function banda(H, texto, color, colorTxt, s) {
    s = s || 11;
    const v = H.partir(texto, ANCHO - 2 * MARGEN - 20, s, H.f.b);
    const alto = v.length * s * 1.3 + 12;
    H.espacio(alto);
    H.rect(MARGEN, H.y, ANCHO - 2 * MARGEN, alto, color);
    v.forEach((l, i) => H.texto(l, (ANCHO - H.ancho(l, s, H.f.b)) / 2, H.y + 6 + i * s * 1.3, s, H.f.b, colorTxt));
    H.y += alto + 8;
  }
  function anulado(H, t) {
    H.espacio(30);
    H.rect(MARGEN, H.y, ANCHO - 2 * MARGEN, 24, null, H.rojo);
    const v = limpio(t);
    H.texto(v, (ANCHO - H.ancho(v, 13, H.f.b)) / 2, H.y + 6, 13, H.f.b, H.rojo);
    H.y += 34;
  }
  function firmas(H, izq, der) {
    H.espacio(60);
    H.y += 38;
    const w = 180, xs = [MARGEN + 50, ANCHO - MARGEN - 50 - w];
    [izq, der].forEach((t, i) => {
      H.linea(xs[i], H.y, xs[i] + w, H.y, H.gris, 0.7);
      t.forEach((l, k) => { const v = limpio(l); H.texto(v, xs[i] + (w - H.ancho(v, 8)) / 2, H.y + 4 + k * 10, 8, k ? H.f.r : H.f.b, k ? H.gris : H.negro); });
    });
    H.y += 30;
  }
  function subtitulo(H, t) {
    H.espacio(40);
    H.texto(t, MARGEN, H.y, 11, H.f.b, H.c1);
    H.y += 16;
  }

  const nombreArchivo = s => limpio(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90) + '.pdf';
  const logoDe = e => {
    const v = txt(e && e.logo_url);
    if (!v) return '';
    const u = /^https?:/i.test(v) ? App.urlImagen(v) : Catalogo.urlImagen(v);
    try { return u ? new URL(u, location.href).href : ''; } catch (x) { return u; }
  };

  // ============================================================
  //  ENTREGAR: compartir (WhatsApp…), descargar o ver
  // ============================================================
  function entregar(bytes, nombre, op) {
    op = op || {};
    window.PDFDoc.ultimo = { nombre: nombre, bytes: bytes };   // (para pruebas)
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const archivo = new File([blob], nombre, { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    let puedeCompartir = false;
    try { puedeCompartir = !!(navigator.canShare && navigator.canShare({ files: [archivo] })); } catch (e) { puedeCompartir = false; }
    const kb = Math.max(1, Math.round(blob.size / 1024));
    const descargar = () => {
      const a = document.createElement('a');
      a.href = url; a.download = nombre;
      document.body.appendChild(a); a.click(); a.remove();
    };
    let tel = String(op.telefono || '').replace(/\D/g, '');
    if (tel.length === 8) tel = '591' + tel;
    const botones = [{ t: 'Cerrar', accion: () => { setTimeout(() => URL.revokeObjectURL(url), 60000); } },
      { t: 'Ver', clase: 'btn-borde', accion: () => { window.open(url, '_blank'); return false; } },
      { t: 'Descargar', clase: puedeCompartir ? 'btn-borde' : 'btn-azul', accion: () => { descargar(); App.aviso('PDF descargado: ' + nombre, 'ok'); return false; } }];
    if (puedeCompartir) {
      botones.push({ t: 'Compartir (WhatsApp…)', clase: 'btn-principal', accion: async () => {
        try { await navigator.share({ files: [archivo], title: nombre.replace(/\.pdf$/, ''), text: op.mensaje || '' }); }
        catch (e) { if (e && e.name !== 'AbortError') App.aviso('No se pudo compartir: ' + (e.message || e), 'error', 6); }
        return false;
      } });
    } else {
      botones.push({ t: 'Descargar y abrir WhatsApp', clase: 'btn-principal', accion: () => {
        descargar();
        window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(op.mensaje || ''), '_blank');
        return false;
      } });
    }
    App.modal({
      titulo: 'PDF listo',
      html: '<p style="margin:0 0 8px;line-height:1.5"><b>' + esc(nombre) + '</b><br><span class="suave">' + kb + ' KB</span></p>' +
        (puedeCompartir
          ? '<p class="nota" style="margin:0">Toque <b>Compartir</b> y elija <b>WhatsApp</b> (o correo, Telegram…): el PDF va adjunto.</p>'
          : '<p class="nota" style="margin:0">En la computadora: <b>Descargar y abrir WhatsApp</b> guarda el PDF y abre el chat' +
            (tel ? ' con ' + esc(tel) : '') + '. Luego adjunte el archivo (clip 📎 → Documento → el PDF de la carpeta Descargas).</p>'),
      botones: botones
    });
  }

  async function conCarga(texto, fn) {
    App.cargando(texto || 'Preparando el PDF…');
    try { return await fn(); }
    catch (e) { console.error(e); App.aviso('No se pudo preparar el PDF: ' + (e.message || e), 'error', 8); return null; }
    finally { App.cargando(null); }
  }

  // ============================================================
  //  COTIZACIÓN / NOTA DE VENTA
  // ============================================================
  async function documento(tipo, id, conImg) {
    return conCarga('Preparando el PDF…', async () => {
      const u = F7.util;
      const d = await F7.datosDocumento(tipo, id);
      const esCot = tipo === 'COT', doc = d.doc, e = d.empresa, suc = d.suc, cli = d.cliente || {};
      const numCorto = String(doc.numero || '').split('-').pop();
      const titulo = esCot ? 'COTIZACIÓN' : 'NOTA DE VENTA';
      const H = await nuevaHoja({ empresa: e, suc: suc, titulo: titulo, numero: numCorto });
      H.pagina();
      await cabecera(H, { empresa: e, suc: suc, logo: logoDe(e), titulo: titulo,
        lineas: ['N.º ' + numCorto, 'Fecha: ' + fechaCorta(doc.fecha)].concat(esCot && doc.fecha_vencimiento ? ['Válida hasta: ' + fechaCorta(doc.fecha_vencimiento)] : []) });
      if (u.anulado(doc)) anulado(H, 'DOCUMENTO ANULADO');
      datos(H, [['Cliente', doc.cliente_nombre || 'Cliente general'], ['NIT / CI', doc.cliente_nit || '—']]
        .concat(cli.telefono ? [['Teléfono', cli.telefono]] : []).concat(cli.direccion ? [['Dirección', cli.direccion]] : [])
        .concat([['Atendido por', d.vendedor || '']]));
      // Imágenes de los productos (opcional)
      let imgs = new Map();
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
      const presTxt = x => !x.presentacion || x.presentacion === 'UNIDAD' ? (x.unidad || 'UNIDAD')
        : (u.NOMBRE_PRES[x.presentacion] || x.presentacion) + (n0(x.factor) > 1 ? ' x' + fmt(x.factor) : '');
      const cols = [{ t: '#', w: 18, a: 'r' }].concat(conImg ? [{ t: '', w: 40 }] : [],
        [{ t: 'Código', w: 58 }, { t: 'Descripción', w: 0 }, { t: 'Cant.', w: 36, a: 'r' }, { t: 'Unidad', w: 56 }, { t: 'P. unit.', w: 60, a: 'r' }, { t: 'Subtotal', w: 66, a: 'r' }]);
      const filas = d.det.map((x, i) => [String(i + 1)].concat(conImg ? [{ img: imgs.get(String(x.id)) || null }] : [],
        [[{ t: x.codigo || '', s: 7.5 }],
          [{ t: x.descripcion, b: true }].concat(x.extra_descripcion ? [{ t: x.extra_descripcion, i: true, s: 7.5 }] : [],
            n0(x.precio_extra) > 0 ? [{ t: '+ ' + bs(x.precio_extra) + ' (precio extra, incluido)', s: 7.5, c: H.gris }] : []),
          fmt(x.cantidad), presTxt(x), bs(x.precio_unitario), [{ t: bs(x.subtotal), b: true }]]));
      tabla(H, cols, filas, { altoImg: 34 });

      // Resumen: izquierda (son, pago, comentario) · derecha (totales)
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
      // Totales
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
      // Izquierda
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
      if (!esCot) firmas(H, ['Entregué conforme'], ['Recibí conforme']);
      banda(H, e.slogan || e.nombre || '', H.c1, H.t1, 11);
      pies(H);
      H.pdf.setTitle(limpio((esCot ? 'Cotización ' : 'Nota de venta ') + numCorto));
      H.pdf.setAuthor(limpio(e.nombre || ''));
      const bytes = await H.pdf.save();
      const nombre = nombreArchivo((esCot ? 'Cotizacion ' : 'Nota de venta ') + numCorto + ' - ' + (doc.cliente_nombre || 'Cliente general'));
      entregar(bytes, nombre, { telefono: cli.telefono, mensaje: (esCot ? 'Cotización' : 'Nota de venta') + ' N.º ' + numCorto + ' de ' + (e.nombre || '') +
        ' · Total ' + bs(doc.total) + (esCot && doc.fecha_vencimiento ? ' · válida hasta el ' + fechaCorta(doc.fecha_vencimiento) : '') });
      return true;
    });
  }

  // ============================================================
  //  RECIBO DE PAGO (abono de un cliente)
  // ============================================================
  async function recibo(pagoId) {
    return conCarga('Preparando el recibo…', async () => {
      const u = F7.util;
      const p = await Datos.obtener('PAGOS_CLIENTES', pagoId);
      if (!p) throw new Error('No se encontró el pago.');
      const suc = await Datos.obtener('SUCURSALES', p.sucursal_id) || {};
      const e = await Datos.obtener('EMPRESAS', p.empresa_id || suc.empresa_id) || {};
      const cli = await Datos.obtener('CLIENTES', p.cliente_id) || {};
      const nomUsu = await u.nombresUsuarios();
      const metodos = await u.metodosPago();
      const ab = await F7.abonosPorVenta();
      const det = await Datos.listar('PAGOS_CLIENTES_DETALLE', x => mismo(x.pago_id, p.id));
      const filas = [];
      for (const x of det) {
        const v = await Datos.obtener('VENTAS', x.venta_id);
        filas.push({ numero: v ? v.numero : '', fecha: v ? v.fecha : '', monto: n0(x.monto_aplicado), saldo: v ? F7.saldoVenta(v, ab) : 0 });
      }
      const semanal = u.esSemanal(cli);
      const corto = String(p.numero || '').split('-').pop();
      const H = await nuevaHoja({ empresa: e, suc: suc, titulo: 'RECIBO DE PAGO', numero: corto });
      H.pagina();
      await cabecera(H, { empresa: e, suc: suc, logo: logoDe(e), titulo: 'RECIBO DE PAGO', lineas: ['N.º ' + corto, 'Fecha: ' + U.fechaCorta(p.fecha)] });
      if (u.anulado(p)) anulado(H, 'PAGO ANULADO');
      datos(H, [['Recibimos de', cli.razon_social || ''], ['NIT / CI', cli.nit_ci || '—'], ['La suma de', bs(p.monto)], ['Método', u.nombreMetodo(metodos, p.metodo_pago) + (p.referencia ? ' (ref. ' + p.referencia + ')' : '')]]);
      H.parrafo('Son: ' + F7.enLetras(p.monto), MARGEN, ANCHO - 2 * MARGEN, 9, H.f.b);
      H.y += 8;
      subtitulo(H, 'A cuenta de');
      if (semanal) {
        const g = new Map();
        filas.forEach(fl => { const k = u.lunesDe(fl.fecha); const x = g.get(k) || { k: k, n: 0, monto: 0, saldo: 0 }; x.n++; x.monto += fl.monto; x.saldo += fl.saldo; g.set(k, x); });
        tabla(H, [{ t: 'Semana', w: 0 }, { t: 'Notas', w: 60, a: 'r' }, { t: 'Pagado', w: 100, a: 'r' }, { t: 'Queda de esa semana', w: 130, a: 'r' }],
          Array.from(g.values()).sort((a, b) => a.k.localeCompare(b.k)).map(x => [u.textoSemana(x.k), String(x.n), bs(x.monto), bs(x.saldo)]), { cebra: true });
        const st = await F7.estadoSemanal(cli.id);
        H.parrafo('Saldo total pendiente: ' + bs(st.saldo), MARGEN, ANCHO - 2 * MARGEN, 10, H.f.b);
      } else {
        tabla(H, [{ t: 'Nota de venta', w: 0 }, { t: 'Fecha', w: 90 }, { t: 'Pagado', w: 100, a: 'r' }, { t: 'Saldo actual', w: 100, a: 'r' }],
          filas.map(fl => [fl.numero, fechaCorta(fl.fecha), bs(fl.monto), bs(fl.saldo)]), { cebra: true });
      }
      if (p.observacion) { H.y += 4; H.parrafo(p.observacion, MARGEN, ANCHO - 2 * MARGEN, 8.5, H.f.i, H.gris); }
      firmas(H, ['Entregué conforme', cli.razon_social || 'Cliente'], ['Recibí conforme', nomUsu(p.creado_por) || 'Cajero']);
      if (e.slogan) banda(H, e.slogan, H.c1, H.t1, 10);
      pies(H);
      H.pdf.setTitle(limpio('Recibo ' + corto));
      const bytes = await H.pdf.save();
      entregar(bytes, nombreArchivo('Recibo ' + corto + ' - ' + (cli.razon_social || '')), { telefono: cli.telefono,
        mensaje: 'Recibo de pago N.º ' + corto + ' de ' + (e.nombre || '') + ' · ' + bs(p.monto) });
      return true;
    });
  }

  // ============================================================
  //  ESTADO DE CUENTA SEMANAL
  // ============================================================
  async function estadoSemanal(cl) {
    return conCarga('Preparando el estado de cuenta…', async () => {
      const u = F7.util;
      const st = await F7.estadoSemanal(cl.id);
      const e = await Datos.obtener('EMPRESAS', cl.empresa_id) || {};
      const suc = cl.sucursal_id ? (await Datos.obtener('SUCURSALES', cl.sucursal_id) || {}) : {};
      const metodos = await u.metodosPago();
      const H = await nuevaHoja({ empresa: e, suc: suc, titulo: 'ESTADO DE CUENTA', numero: '' });
      H.pagina();
      await cabecera(H, { empresa: e, suc: suc, logo: logoDe(e), titulo: 'ESTADO DE CUENTA', lineas: ['al ' + fechaCorta(hoyISO()), 'Semana: lunes a domingo'] });
      datos(H, [['Cliente', cl.razon_social || ''], ['NIT / CI', cl.nit_ci || '—'], ['Saldo total', bs(st.saldo)], ['Vencimiento', 'Sábado ' + fechaCorta(u.sabadoDe(hoyISO()))]],
        { colores: { 'Saldo total': st.saldo > 0.005 ? H.rojo : H.negro } });
      subtitulo(H, 'Resumen por semana');
      tabla(H, [{ t: 'Semana', w: 0 }, { t: 'Notas', w: 44, a: 'r' }, { t: 'Saldo anterior', w: 86, a: 'r' }, { t: 'Vendido', w: 80, a: 'r' }, { t: 'Pagado', w: 80, a: 'r' }, { t: 'Saldo', w: 86, a: 'r' }],
        st.semanas.slice().reverse().map(x => [u.textoSemana(x.lunes), String(x.ventas.length), bs(x.anterior), bs(x.vendido), bs(x.pagado), [{ t: bs(x.saldo), b: true }]]), { cebra: true });
      st.semanas.slice(-8).reverse().forEach(x => {
        subtitulo(H, 'Semana ' + u.textoSemana(x.lunes) + ' · saldo ' + bs(x.saldo));
        tabla(H, [{ t: 'Nota de venta', w: 0 }, { t: 'Fecha', w: 110 }, { t: 'Total', w: 100, a: 'r' }],
          x.ventas.length ? x.ventas.map(v => [v.numero, fechaCorta(v.fecha), bs(v.total)]) : [['Sin ventas', '', '']], { s: 8 });
        if (x.pagos.length) {
          tabla(H, [{ t: 'Pago', w: 0 }, { t: 'Fecha', w: 110 }, { t: 'Método', w: 110 }, { t: 'Monto', w: 100, a: 'r' }],
            x.pagos.map(p => [p.numero, fechaCorta(p.fecha), p.inicial ? p.metodo : u.nombreMetodo(metodos, p.metodo), bs(p.monto)]), { s: 8, fondoCab: H.c2, textoCab: H.t2 });
        }
      });
      pies(H);
      H.pdf.setTitle(limpio('Estado de cuenta ' + cl.razon_social));
      const bytes = await H.pdf.save();
      entregar(bytes, nombreArchivo('Estado de cuenta - ' + cl.razon_social + ' - ' + hoyISO()), { telefono: cl.telefono,
        mensaje: 'Estado de cuenta de ' + (cl.razon_social || '') + ' al ' + fechaCorta(hoyISO()) + ' · Saldo ' + bs(st.saldo) });
      return true;
    });
  }

  // ============================================================
  //  LISTA DE PRODUCTOS / PRECIOS (desde Productos de la sucursal)
  //  d = { op: { nombre, dias, pu, pm, pc, stock, img, nota }, empresa, suc, items: [{ p, ps }], stock: Map, c, usuario }
  // ============================================================
  async function lista(d) {
    return conCarga('Preparando la lista en PDF…', async () => {
      const op = d.op, e = d.empresa || {}, suc = d.suc || {}, c = d.c;
      const hoy = new Date(), hasta = new Date(hoy.getTime() + (op.dias || 0) * 86400000);
      const fe = x => x.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const H = await nuevaHoja({ empresa: e, suc: suc, titulo: limpio(op.nombre), numero: '', usuario: d.usuario });
      H.pagina();
      await cabecera(H, { empresa: e, suc: suc, logo: logoDe(e), titulo: 'LISTA DE PRECIOS',
        lineas: ['Fecha: ' + fe(hoy)].concat(op.dias > 0 ? ['Válida hasta: ' + fe(hasta)] : [], [d.items.length + ' producto(s)']) });
      H.parrafo(op.nombre, MARGEN, ANCHO - 2 * MARGEN, 15, H.f.b, H.c1);
      H.y += 2;
      H.parrafo('Precios en Bs' + (op.dias > 0 ? ' · Válido por ' + op.dias + ' día' + (op.dias === 1 ? '' : 's') + ' (hasta el ' + fe(hasta) + ')' : ''), MARGEN, ANCHO - 2 * MARGEN, 9, H.f.r, H.gris);
      H.y += 6;
      if (op.nota) {
        const ls = H.partir(op.nota, ANCHO - 2 * MARGEN - 20, 10.5, H.f.b);
        H.espacio(ls.length * 14 + 10);
        H.rect(MARGEN, H.y, ANCHO - 2 * MARGEN, ls.length * 14 + 10, H.suave);
        H.rect(MARGEN, H.y, 4, ls.length * 14 + 10, H.c2);
        ls.forEach((l, k) => H.texto(l, MARGEN + 12, H.y + 5 + k * 14, 10.5, H.f.b, H.c1));
        H.y += ls.length * 14 + 18;
      }
      let imgs = new Map();
      if (op.img) {
        for (let i = 0; i < d.items.length; i += 8) {
          await Promise.all(d.items.slice(i, i + 8).map(async it => {
            const url = Catalogo.imagen(it.p, c);
            if (url && url !== Catalogo.SIN_IMAGEN) imgs.set(String(it.p.id), await H.imagen(url, 120, false));
          }));
        }
      }
      const cols = [{ t: '#', w: 20, a: 'r' }].concat(op.img ? [{ t: '', w: 36 }] : [], [{ t: 'Código', w: 60 }, { t: 'Producto', w: 0 }],
        op.pu ? [{ t: 'Precio unidad', w: 70, a: 'r' }] : [], op.pm ? [{ t: 'Por mayor', w: 72, a: 'r' }] : [],
        op.pc ? [{ t: 'Caja cerrada', w: 92, a: 'r' }] : [], op.stock ? [{ t: 'Stock', w: 46, a: 'r' }] : []);
      const precio = v => n0(v) > 0 ? bs(v) : '—';
      const filas = d.items.map((it, n) => {
        const p = it.p, ps = it.ps, upc = n0(p.unidades_por_caja), pc = n0(ps.precio_caja);
        return [String(n + 1)].concat(op.img ? [{ img: imgs.get(String(p.id)) || null }] : [],
          [[{ t: p.codigo, s: 7.5 }], [{ t: p.nombre, b: true }, { t: [c.nombreMarca(p.marca_id), p.unidad].filter(Boolean).join(' · '), s: 7.5, c: H.gris }]],
          op.pu ? [[{ t: precio(ps.precio_unidad), b: true }]] : [],
          op.pm ? [[{ t: precio(ps.precio_mayor) }].concat(n0(ps.precio_mayor) && n0(ps.cantidad_min_mayor) ? [{ t: 'desde ' + fmt(ps.cantidad_min_mayor), s: 7, c: H.gris }] : [])] : [],
          op.pc ? [[{ t: precio(pc) }].concat(pc && upc > 1 ? [{ t: fmt(upc) + ' u · ' + bs(pc / upc) + ' c/u', s: 7, c: H.gris }] : pc ? [{ t: 'c/u', s: 7, c: H.gris }] : [])] : [],
          op.stock ? [fmt(d.stock.get(String(p.id)) || 0)] : []);
      });
      tabla(H, cols, filas, { cebra: true, altoImg: 28 });
      if (e.slogan) banda(H, e.slogan, H.c1, H.t1, 10);
      pies(H);
      H.pdf.setTitle(limpio(op.nombre));
      const bytes = await H.pdf.save();
      entregar(bytes, nombreArchivo(op.nombre + ' - ' + (suc.nombre || '')), { mensaje: op.nombre + ' · ' + (e.nombre || '') + (op.dias > 0 ? ' · válida hasta el ' + fe(hasta) : '') });
      return true;
    });
  }

  window.PDFDoc = { documento: documento, recibo: recibo, estadoSemanal: estadoSemanal, lista: lista, libreria: libreria, _limpio: limpio,
    // Fase 8: el motor queda disponible para otros documentos (pedidos, traspasos…)
    motor: { nuevaHoja: nuevaHoja, cabecera: cabecera, tabla: tabla, datos: datos, banda: banda, anulado: anulado, firmas: firmas,
      subtitulo: subtitulo, pies: pies, entregar: entregar, conCarga: conCarga, logoDe: logoDe, nombreArchivo: nombreArchivo, limpio: limpio,
      MARGEN: MARGEN, ANCHO: ANCHO } };
})();
