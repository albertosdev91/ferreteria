/**
 * ============================================================
 *  FASE 7.2: MARCAS (crear, editar y colores)
 * ============================================================
 *  Cada marca puede tener 2 colores: fondo y texto (MARCAS.color_fondo y
 *  MARCAS.color_texto). Las etiquetas de marca (.bp-marca) de TODA la app
 *  se pintan solas con esos colores. Si solo tiene fondo, el texto se elige
 *  solo (blanco u oscuro) para que se lea.
 *
 *  Ventana: Catálogo general → botón "Marcas" (reemplaza la ventana de la Fase 5) · ADMIN_GENERAL y ADMINISTRADOR.
 *  Ahí se CREAN y EDITAN las marcas (nombre, colores, estado). Fase 7.2.2: ya no hay menú "Marcas".
 *  Las marcas son del catálogo GENERAL: el cambio se ve en todas las empresas.
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM;
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const RX = /^#[0-9a-f]{6}$/i;
  const txt = v => String(v == null ? '' : v).trim();
  const norm = v => txt(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const color = v => (RX.test(txt(v)) ? txt(v).toLowerCase() : '');

  // ---------- Catálogo general → botón "Marcas" abre esta ventana (reemplaza la de la Fase 5) ----------
  // Se intercepta el clic antes de que llegue a la pantalla del catálogo.
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-acc="marcas"]');
    if (!b || App.actual() !== 'catalogo' || b.closest('.modal-fondo')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    abrirMarcas();
  }, true);

  // ============================================================
  //  PINTAR LAS ETIQUETAS .bp-marca EN TODA LA APP
  // ============================================================
  let mapa = new Map();      // nombre normalizado → { f, t }
  async function cargarMapa() {
    try {
      const m = new Map();
      (await Datos.listar('MARCAS')).forEach(x => {
        const f = color(x.color_fondo), t = color(x.color_texto);
        if (f || t) m.set(norm(x.nombre), { f: f, t: t });
      });
      mapa = m;
      $$('.bp-marca[data-mc]').forEach(el => el.removeAttribute('data-mc'));
      pintarTodas();
    } catch (e) { /* todavía sin sesión o sin datos */ }
  }
  function estilo(el, c) {
    if (!c) { el.style.background = ''; el.style.color = ''; el.style.borderColor = ''; return; }
    if (c.f) { el.style.background = c.f; el.style.borderColor = c.f; }
    el.style.color = c.t || (c.f ? App.textoSobre(c.f) : '');
  }
  function pintarTodas() {
    $$('.bp-marca:not([data-mc])').forEach(el => {
      el.setAttribute('data-mc', '1');
      const c = mapa.get(norm(el.textContent));
      if (c) estilo(el, c);
    });
  }
  let pendiente = false;
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; if (mapa.size) pintarTodas(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  // Al iniciar y después de cada sincronización
  setTimeout(cargarMapa, 800);
  window.addEventListener('sync-estado', () => { clearTimeout(cargarMapa._t); cargarMapa._t = setTimeout(cargarMapa, 600); });
  window.addEventListener('hashchange', () => { if (!mapa.size) cargarMapa(); });

  // ============================================================
  //  PANTALLA: MARCAS (crear, editar, colores, activar / desactivar)
  // ============================================================
  /** Color sugerido (fijo para cada nombre): tonos distintos, fáciles de leer. */
  function sugerido(nombre) {
    let h = 0;
    for (const ch of norm(nombre)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const tono = (h % 36) * 10, sat = 55 + (h >> 6) % 25, luz = 32 + (h >> 11) % 22;
    return hslHex(tono, sat, luz);
  }
  function hslHex(hh, ss, ll) {
    ss /= 100; ll /= 100;
    const k = n => (n + hh / 30) % 12, a = ss * Math.min(ll, 1 - ll);
    const f = n => Math.round(255 * (ll - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
    return '#' + f(0) + f(8) + f(4);
  }
  const esAdm = () => Sesion.actual.rol === ADM;
  /** Estilo de la etiqueta de vista previa. */
  function estiloPrev(f, t) {
    const fondo = f || 'var(--naranja)';
    return 'background:' + fondo + ';border-color:' + fondo + ';color:' + (t || App.textoSobre(f || '#fe9f31'));
  }
  const etqEstado = m => m.estado === 'INACTIVO' ? '<span class="etiqueta roja">Inactiva</span>' : '<span class="etiqueta verde">Activa</span>';
  async function pendientesMarcas() {
    const p = {};
    (await Sesion.local.salida()).filter(x => x.tabla === 'MARCAS').forEach(x => { p[x.clave] = x.estado; });
    return p;
  }

  const fMar = { buscar: '', estado: 'ACTIVO' };

  /** Ventana "Marcas" del Catálogo general: lista, crear, editar, colores y estado. */
  async function abrirMarcas() {
    const f = App.modal({
      titulo: 'Marcas',
      html: '<p class="nota" style="margin-top:0">Marcas del <b>catálogo general</b>. Cada una puede tener su color de <b>fondo</b> y de <b>letra</b>: ' +
        'así sus etiquetas se distinguen en toda la app.</p>' +
        (esAdm() ? '<div class="msg msg-aviso">Las marcas son del <b>catálogo general</b>: los cambios se ven en <b>todas las empresas</b>.</div>' : '') +
        '<div class="filtros"><div class="campo"><label for="mcBuscar">Buscar</label><input class="entrada" id="mcBuscar" autocomplete="off" placeholder="Nombre de la marca" value="' + esc(fMar.buscar) + '"></div>' +
        '<div class="campo corto"><label for="mcEstado">Mostrar</label><select class="entrada" id="mcEstado">' +
        [['ACTIVO', 'Activas'], ['INACTIVO', 'Inactivas'], ['SIN', 'Sin colores'], ['TODAS', 'Todas']].map(o => '<option value="' + o[0] + '"' + (fMar.estado === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select></div>' +
        '<div class="acciones-fila mc-acciones"><button type="button" class="btn btn-borde" data-mc-acc="sugerir">' + ico('sync') + 'Sugerir colores</button>' +
        '<button type="button" class="btn btn-principal" data-mc-acc="nueva">' + ico('book') + 'Nueva marca</button></div></div>' +
        '<div id="mcLista"></div>',
      botones: [{ t: 'Cerrar', clase: 'btn-principal', accion: () => { if (App.actual() === 'catalogo') App.refrescarContexto(); } }]
    });
    f.querySelector('.modal').classList.add('ancho');
    let marcas = [], usos = new Map(), pend = {};

    const pintar = async () => {
      marcas = (await Datos.listar('MARCAS')).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
      usos = new Map();
      (await Datos.listar('PRODUCTOS')).forEach(p => { if (p.marca_id && p.estado !== 'INACTIVO') usos.set(String(p.marca_id), (usos.get(String(p.marca_id)) || 0) + 1); });
      pend = await pendientesMarcas();
      pintarLista();
    };
    const pintarLista = () => {
      const b = norm(fMar.buscar);
      const vista = marcas.filter(m => (!b || norm(m.nombre).indexOf(b) >= 0) &&
        (fMar.estado === 'TODAS' || (fMar.estado === 'SIN' ? m.estado !== 'INACTIVO' && !color(m.color_fondo) && !color(m.color_texto)
          : (fMar.estado === 'INACTIVO') === (m.estado === 'INACTIVO'))));
      $('#mcLista', f).innerHTML = !marcas.length
        ? '<div class="tarjeta vacio">' + ico('book') + '<p><b>Todavía no hay marcas.</b> Use <b>Nueva marca</b>.</p></div>'
        : !vista.length ? '<div class="tarjeta vacio">' + ico('search') + '<p>Ninguna marca coincide.</p></div>'
        : '<div class="tabla-env"><table class="tabla compacta mc-tabla"><thead><tr><th>Marca</th><th>Así se ve</th><th>Colores</th><th class="num">Productos</th><th>Estado</th><th></th></tr></thead><tbody>' +
          vista.map(m => {
            const fo = color(m.color_fondo), t = color(m.color_texto);
            const envio = pend[m.id] ? (pend[m.id] === 'PENDIENTE' ? ' <span class="etiqueta amarilla">Por enviar</span>' : ' <a class="etiqueta roja" href="#/sincronizacion">No aceptado</a>') : '';
            return '<tr class="clic' + (m.estado === 'INACTIVO' ? ' inactivo' : '') + '" data-mc-acc="editar" data-id="' + esc(m.id) + '"><td><b>' + esc(m.nombre) + '</b>' + envio + '</td>' +
              '<td><span class="bp-marca mc-prev" data-mc="1" style="' + estiloPrev(fo, t) + '">' + esc(m.nombre) + '</span></td>' +
              '<td>' + (fo || t ? '<span class="mc-muestra" style="background:' + (fo || '#fff') + '"></span><span class="mono suave">' + esc(fo || '—') + '</span>' +
                ' · letra <span class="mono suave">' + esc(t || 'automática') + '</span>' : '<span class="suave">Normal</span>') + '</td>' +
              '<td class="num">' + (usos.get(String(m.id)) || 0) + '</td><td>' + etqEstado(m) + '</td>' +
              '<td class="acc"><button type="button" class="btn btn-chico btn-borde" data-mc-acc="editar" data-id="' + esc(m.id) + '">Editar</button></td></tr>';
          }).join('') + '</tbody></table></div><p class="nota" style="margin-top:8px">' + vista.length + ' marca(s).</p>';
    };

    $('#mcBuscar', f).oninput = e => { fMar.buscar = e.target.value; pintarLista(); };
    $('#mcEstado', f).onchange = e => { fMar.estado = e.target.value; pintarLista(); };
    f.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-mc-acc]');
      if (!b) return;
      ev.stopPropagation();
      const acc = b.dataset.mcAcc;
      if (acc === 'nueva') return formMarca(null, marcas, 0, pintar);
      if (acc === 'editar') { const m = marcas.find(x => String(x.id) === String(b.dataset.id)); return formMarca(m, marcas, usos.get(String(m.id)) || 0, pintar); }
      if (acc === 'sugerir') {
        const sin = marcas.filter(m => m.estado !== 'INACTIVO' && !color(m.color_fondo) && !color(m.color_texto));
        if (!sin.length) { App.aviso('Todas las marcas activas ya tienen colores.', 'info'); return; }
        if (!(await App.confirmar('Sugerir colores', 'Se asigna un color de fondo distinto a ' + sin.length + ' marca(s) que no tienen colores (la letra queda automática). ' +
          'Después puede cambiar cualquiera con Editar.' + (esAdm() ? ' Se verá en todas las empresas.' : ''), 'Asignar colores'))) return;
        await Datos.guardarVarios(sin.map(m => ({ tabla: 'MARCAS', fila: { id: m.id, color_fondo: sugerido(m.nombre), color_texto: '' } })));
        App.aviso('Colores asignados a ' + sin.length + ' marca(s)', 'ok');
        await cargarMapa();
        pintar();
      }
    });
    await pintar();
    setTimeout(() => { const i = $('#mcBuscar', f); if (i) i.focus(); }, 60);
  }

  /** Crear o editar una marca: nombre, colores y estado. */
  function formMarca(m, marcas, nProductos, alGuardar) {
    const nueva = !m;
    m = m || {};
    const f0 = color(m.color_fondo), t0 = color(m.color_texto);
    const f = App.modal({
      titulo: nueva ? 'Nueva marca' : 'Editar marca',
      html: '<div class="form-2">' +
        '<div class="campo todo"><label for="mNombre">Nombre de la marca <span class="req">*</span></label>' +
        '<input class="entrada" id="mNombre" maxlength="60" autocomplete="off" value="' + esc(m.nombre || '') + '" placeholder="Ej. Stanley">' +
        (!nueva && nProductos ? '<span class="ayuda">La usan ' + nProductos + ' producto(s): si cambia el nombre, se ve el nombre nuevo en todos.</span>' : '') + '</div>' +
        '<div class="campo"><label>Color de fondo</label><div class="mc-color">' +
        '<input type="color" id="mFondo" value="' + esc(f0 || sugerido(m.nombre || 'marca')) + '"' + (f0 ? '' : ' disabled') + '>' +
        '<label class="check chico"><input type="checkbox" id="mSinFondo"' + (f0 ? '' : ' checked') + '><span>Color normal</span></label></div></div>' +
        '<div class="campo"><label>Color de letra</label><div class="mc-color">' +
        '<input type="color" id="mTexto" value="' + esc(t0 || '#ffffff') + '"' + (t0 ? '' : ' disabled') + '>' +
        '<label class="check chico"><input type="checkbox" id="mAuto"' + (t0 ? '' : ' checked') + '><span>Automático</span></label></div></div>' +
        '<div class="campo todo"><label>Vista previa</label><div class="mc-vista"><span class="bp-marca mc-prev" data-mc="1" id="mPrev"></span>' +
        '<span class="suave">así se ve en el buscador, en las ventas y en los productos</span></div></div>' +
        (nueva ? '' : '<div class="campo"><label for="mEstado">Estado</label><select class="entrada" id="mEstado">' +
          '<option value="ACTIVO"' + (m.estado !== 'INACTIVO' ? ' selected' : '') + '>Activa</option>' +
          '<option value="INACTIVO"' + (m.estado === 'INACTIVO' ? ' selected' : '') + '>Inactiva (no se ofrece para productos nuevos)</option></select></div>') +
        '</div>' + (esAdm() ? '<p class="nota">Las marcas son del catálogo general: el cambio se ve en todas las empresas.</p>' : '') + '<div class="f-msg"></div>',
      botones: [{ t: 'Cancelar' }, { t: nueva ? 'Crear marca' : 'Guardar', clase: 'btn-principal', accion: mm => guardar(mm) }]
    });
    const iN = $('#mNombre', f), iF = $('#mFondo', f), iT = $('#mTexto', f), cSin = $('#mSinFondo', f), cAuto = $('#mAuto', f), prev = $('#mPrev', f);
    const valores = () => ({ fondo: cSin.checked ? '' : iF.value.toLowerCase(), texto: cAuto.checked ? '' : iT.value.toLowerCase() });
    const vista = () => {
      const v = valores();
      prev.textContent = txt(iN.value) || 'Marca';
      prev.setAttribute('style', estiloPrev(v.fondo, v.texto));
    };
    iN.addEventListener('input', () => { $('.f-msg', f).innerHTML = ''; vista(); });
    iF.addEventListener('input', vista);
    iT.addEventListener('input', vista);
    cSin.onchange = () => { iF.disabled = cSin.checked; vista(); };
    cAuto.onchange = () => { iT.disabled = cAuto.checked; vista(); };
    vista();
    setTimeout(() => iN.focus(), 60);

    async function guardar(mm) {
      const msg = t => { $('.f-msg', mm).innerHTML = '<div class="msg msg-error">' + esc(t) + '</div>'; return false; };
      try {
        const nombre = txt(iN.value).replace(/\s+/g, ' ');
        if (!nombre) return msg('Escriba el nombre de la marca.');
        const igual = marcas.find(x => String(x.id) !== String(m.id) && norm(x.nombre) === norm(nombre));
        if (igual) return msg('Ya existe la marca «' + igual.nombre + '»' + (igual.estado === 'INACTIVO' ? ' (inactiva: búsquela en "Inactivas" y actívela)' : '') + '.');
        const v = valores();
        const fila = { nombre: nombre, color_fondo: v.fondo, color_texto: v.texto };
        if (nueva) Object.assign(fila, { id: U.uuid(), estado: 'ACTIVO' });
        else {
          fila.id = m.id;
          fila.estado = $('#mEstado', mm).value;
          if (fila.estado === 'INACTIVO' && m.estado !== 'INACTIVO' && nProductos &&
            !(await App.confirmar('Desactivar marca', 'La usan ' + nProductos + ' producto(s). Ellos la conservan, pero ya no se ofrecerá para productos nuevos.', 'Desactivar', 'btn-peligro'))) return false;
        }
        await Datos.guardar('MARCAS', fila);
        App.aviso(nueva ? 'Marca «' + nombre + '» creada' : 'Marca guardada', 'ok');
        await cargarMapa();
        if (alGuardar) alGuardar();
        return true;
      } catch (e) { return msg(e.message || String(e)); }
    }
  }

  window.F7Marcas = { recargar: cargarMapa, sugerido: sugerido, abrir: abrirMarcas };
})();
