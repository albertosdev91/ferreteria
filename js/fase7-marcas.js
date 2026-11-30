/**
 * ============================================================
 *  FASE 7.2: COLORES DE LAS MARCAS
 * ============================================================
 *  Cada marca puede tener 2 colores: fondo y texto (MARCAS.color_fondo y
 *  MARCAS.color_texto). Las etiquetas de marca (.bp-marca) de TODA la app
 *  se pintan solas con esos colores. Si solo tiene fondo, el texto se elige
 *  solo (blanco u oscuro) para que se lea.
 *
 *  Pantalla: #/marcas  (Productos → Colores de marcas) · ADMIN_GENERAL y ADMINISTRADOR.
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
  const norm = v => txt(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const color = v => (RX.test(txt(v)) ? txt(v).toLowerCase() : '');

  // ---------- Menú ----------
  (function () {
    const g = App.MENU.find(x => x.items.some(it => it.id === 'buscar'));
    if (g && !App.itemMenu('marcas')) {
      const i = g.items.findIndex(it => it.id === 'buscar');
      g.items.splice(i, 0, { id: 'marcas', t: 'Colores de marcas', i: 'book', roles: [AG, ADM] });
    }
  })();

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
  //  PANTALLA: COLORES DE MARCAS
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

  const fMar = { buscar: '', solo: '' };

  App.pantalla('marcas', {
    refrescar: true,
    async render(el) {
      const raiz = document.createElement('div');
      el.appendChild(raiz);
      const marcas = (await Datos.listar('MARCAS', x => x.estado !== 'INACTIVO')).sort((a, b) => txt(a.nombre).localeCompare(txt(b.nombre), 'es'));
      const cambios = new Map();   // id → { color_fondo, color_texto }
      const valor = (m, k) => cambios.has(String(m.id)) && k in cambios.get(String(m.id)) ? cambios.get(String(m.id))[k] : color(m[k]);

      raiz.innerHTML = '<div class="titulo"><div><h1>Colores de marcas</h1><p>Elija el color de <b>fondo</b> y de <b>letra</b> de la etiqueta de cada marca. ' +
        'Si deja la letra en <b>Automático</b>, se elige blanca u oscura para que se lea.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-borde" data-acc="sugerir">' + ico('sync') + 'Sugerir colores a las que no tienen</button>' +
        '<button class="btn btn-principal" data-acc="guardar" disabled>Guardar cambios</button></div></div>' +
        (Sesion.actual.rol === ADM ? '<div class="msg msg-aviso">Las marcas son del <b>catálogo general</b>: los colores se verán en <b>todas las empresas</b>.</div>' : '') +
        '<div class="filtros"><div class="campo"><label for="mcBuscar">Buscar</label><input class="entrada" id="mcBuscar" autocomplete="off" placeholder="Nombre de la marca" value="' + esc(fMar.buscar) + '"></div>' +
        '<div class="campo corto"><label for="mcSolo">Mostrar</label><select class="entrada" id="mcSolo">' +
        [['', 'Todas'], ['SIN', 'Sin colores'], ['CON', 'Con colores']].map(o => '<option value="' + o[0] + '"' + (fMar.solo === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select></div></div><div id="mcLista"></div>';

      const fila = m => {
        const f = valor(m, 'color_fondo'), t = valor(m, 'color_texto');
        const prev = 'background:' + (f || 'var(--naranja)') + ';color:' + (t || App.textoSobre(f || '#fe9f31')) + ';border-color:' + (f || 'var(--naranja)');
        return '<tr data-id="' + esc(m.id) + '"' + (cambios.has(String(m.id)) ? ' class="mc-cambiada"' : '') + '><td><b>' + esc(m.nombre) + '</b></td>' +
          '<td><span class="bp-marca mc-prev" data-mc="1" style="' + prev + '">' + esc(m.nombre) + '</span></td>' +
          '<td><div class="mc-color"><input type="color" data-k="color_fondo" value="' + esc(f || '#fe9f31') + '" aria-label="Fondo de ' + esc(m.nombre) + '">' +
          '<span class="mono">' + esc(f || 'normal') + '</span></div></td>' +
          '<td><div class="mc-color"><input type="color" data-k="color_texto" value="' + esc(t || '#ffffff') + '" aria-label="Letra de ' + esc(m.nombre) + '"' + (t ? '' : ' disabled') + '>' +
          '<label class="check chico"><input type="checkbox" data-auto' + (t ? '' : ' checked') + '><span>Automático</span></label></div></td>' +
          '<td class="acc">' + (f || t ? '<button type="button" class="btn btn-chico btn-borde" data-quitar>Quitar colores</button>' : '') + '</td></tr>';
      };
      const pintar = () => {
        const b = norm(fMar.buscar);
        const vista = marcas.filter(m => (!b || norm(m.nombre).indexOf(b) >= 0) &&
          (!fMar.solo || (fMar.solo === 'CON') === !!(valor(m, 'color_fondo') || valor(m, 'color_texto'))));
        $('#mcLista', raiz).innerHTML = !marcas.length ? '<div class="tarjeta vacio">' + ico('book') + '<p>Todavía no hay marcas. Se crean en el Catálogo general.</p></div>'
          : !vista.length ? '<div class="tarjeta vacio">' + ico('search') + '<p>Ninguna marca coincide.</p></div>'
          : '<div class="tabla-env"><table class="tabla compacta mc-tabla"><thead><tr><th>Marca</th><th>Así se ve</th><th>Fondo</th><th>Letra</th><th></th></tr></thead><tbody>' +
            vista.map(fila).join('') + '</tbody></table></div><p class="nota" style="margin-top:8px">' + vista.length + ' marca(s).</p>';
        $('[data-acc="guardar"]', raiz).disabled = !cambios.size;
        $('[data-acc="guardar"]', raiz).textContent = cambios.size ? 'Guardar cambios (' + cambios.size + ')' : 'Guardar cambios';
      };
      const cambiar = (id, k, v) => {
        const m = marcas.find(x => String(x.id) === String(id));
        const c = Object.assign({}, cambios.get(String(id)) || {});
        c[k] = v;
        if (['color_fondo', 'color_texto'].every(kk => !(kk in c) || c[kk] === color(m[kk]))) cambios.delete(String(id));
        else cambios.set(String(id), c);
        const tr = $('tr[data-id="' + CSS.escape(String(id)) + '"]', raiz);
        if (tr) tr.outerHTML = fila(m);
        $('[data-acc="guardar"]', raiz).disabled = !cambios.size;
        $('[data-acc="guardar"]', raiz).textContent = cambios.size ? 'Guardar cambios (' + cambios.size + ')' : 'Guardar cambios';
      };
      pintar();

      $('#mcBuscar', raiz).oninput = e => { fMar.buscar = e.target.value; pintar(); };
      $('#mcSolo', raiz).onchange = e => { fMar.solo = e.target.value; pintar(); };
      raiz.addEventListener('change', ev => {
        const tr = ev.target.closest('tr[data-id]');
        if (!tr) return;
        if (ev.target.matches('input[type="color"]')) cambiar(tr.dataset.id, ev.target.dataset.k, ev.target.value.toLowerCase());
        else if (ev.target.matches('[data-auto]')) cambiar(tr.dataset.id, 'color_texto', ev.target.checked ? '' : '#ffffff');
      });
      raiz.addEventListener('click', async ev => {
        const q = ev.target.closest('[data-quitar]');
        if (q) {
          const id = q.closest('tr').dataset.id;
          cambiar(id, 'color_fondo', '');
          cambiar(id, 'color_texto', '');
          return;
        }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        if (b.dataset.acc === 'sugerir') {
          let n = 0;
          marcas.forEach(m => { if (!valor(m, 'color_fondo') && !valor(m, 'color_texto')) { cambiar(m.id, 'color_fondo', sugerido(m.nombre)); n++; } });
          pintar();
          App.aviso(n ? n + ' marca(s) con color sugerido. Revise y pulse Guardar cambios.' : 'Todas las marcas ya tienen colores.', 'info', 5);
        } else if (b.dataset.acc === 'guardar') {
          if (!cambios.size) return;
          if (Sesion.actual.rol === ADM && !(await App.confirmar('Cambiar colores de marcas', 'Las marcas son del catálogo general: estos colores se verán en todas las empresas. ¿Guardar ' + cambios.size + ' marca(s)?', 'Guardar'))) return;
          const regs = Array.from(cambios.entries()).map(([id, c]) => {
            const m = marcas.find(x => String(x.id) === id);
            return { tabla: 'MARCAS', fila: { id: id, color_fondo: 'color_fondo' in c ? c.color_fondo : color(m.color_fondo), color_texto: 'color_texto' in c ? c.color_texto : color(m.color_texto) } };
          });
          await Datos.guardarVarios(regs);
          App.aviso('Colores guardados (' + regs.length + ')', 'ok');
          await cargarMapa();
          App.refrescarContexto();
        }
      });
    }
  });

  window.F7Marcas = { recargar: cargarMapa, sugerido: sugerido };
})();
