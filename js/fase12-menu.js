/**
 * ============================================================
 *  FASE 12.1 — MENÚ LATERAL DESPLEGABLE
 * ============================================================
 *  Va al FINAL de index.html (después de js/fase12.js). Trae sus propios estilos. Solo app (el servidor no cambia).
 *
 *  - Cada título de grupo (General, Organización, Productos…) abre y cierra sus opciones con un clic (flecha ▸ / ▾).
 *  - Cada grupo es independiente: abrir uno NO cierra los otros; un grupo se cierra solo con otro clic en su título.
 *  - La primera vez queda abierto solo el grupo de la pantalla en la que está.
 *  - Lo que usted abre o cierra se recuerda en este equipo, para cada usuario.
 *  - Si va a una pantalla cuyo grupo está cerrado (por ejemplo desde los accesos de Inicio), ese grupo se abre solo
 *    (después lo puede cerrar con un clic aunque esté en esa pantalla).
 *  - Un grupo con una sola opción se muestra siempre abierto (sin flecha).
 *  - Funciona igual en la PC y en el celular. También con el teclado (Tab + Enter).
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.App) { console.warn('fase12-menu.js necesita app.js antes.'); return; }

  const VERSION = '12.1.0';

  // ---------- Estilos ----------
  (function estilos() {
    if (document.getElementById('f121-css')) return;
    const s = document.createElement('style');
    s.id = 'f121-css';
    s.textContent =
      '.menu .grupo.f121-g{cursor:pointer;user-select:none;display:flex;align-items:center;justify-content:space-between;gap:8px;border-radius:8px}' +
      '.menu .grupo.f121-g:hover{background:rgba(255,255,255,.08)}' +
      '.menu .grupo.f121-g:focus-visible{outline:2px solid #fe9f31;outline-offset:2px}' +
      '.menu .grupo.f121-g::after{content:"";flex:0 0 auto;width:7px;height:7px;margin-right:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;' +
      'transform:rotate(-45deg);transition:transform .15s ease;opacity:.85}' +
      '.menu .grupo.f121-g.f121-abierto::after{transform:rotate(45deg)}' +
      '.menu a.f121-oculto{display:none!important}';
    document.head.appendChild(s);
  })();

  const clave = () => 'f121_menu_' + (window.Sesion && Sesion.actual ? Sesion.actual.usuario_id : '');
  function leer() {
    try { const v = localStorage.getItem(clave()); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function guardar(abiertos) {
    try { localStorage.setItem(clave(), JSON.stringify(abiertos)); } catch (e) { /* sin almacenamiento */ }
  }

  /** Grupos del menú: [{ el (título), nombre, items: [a…] }]. Las opciones van después de su título (hermanos). */
  function grupos(menu) {
    const lista = [];
    let actual = null;
    Array.from(menu.children).forEach(el => {
      if (el.classList.contains('grupo')) { actual = { el: el, nombre: (el.dataset.f121Nombre || el.textContent).trim(), items: [] }; lista.push(actual); }
      else if (actual && el.tagName === 'A') actual.items.push(el);
    });
    return lista;
  }

  let aplicando = false;
  let ultimaPantalla = '';
  function aplicar() {
    const menu = document.getElementById('menu');
    if (!menu || aplicando) return;
    aplicando = true;
    try {
      const gs = grupos(menu);
      if (!gs.length) return;
      const pantalla = App.actual ? App.actual() : '';
      const delActual = gs.find(g => g.items.some(a => a.dataset.id === pantalla));
      let abiertos = leer();
      let cambio = false;
      if (!abiertos) { abiertos = delActual ? [delActual.nombre] : []; cambio = true; }          // primera vez: solo el grupo actual
      // Al LLEGAR a una pantalla (no al volver a pintar el menú) su grupo se abre; después usted lo puede cerrar
      const clavePant = clave() + '|' + pantalla;
      if (clavePant !== ultimaPantalla) {
        ultimaPantalla = clavePant;
        if (delActual && abiertos.indexOf(delActual.nombre) < 0) { abiertos.push(delActual.nombre); cambio = true; }
      }
      if (cambio) guardar(abiertos);
      gs.forEach(g => {
        const el = g.el;
        if (!el.dataset.f121Nombre) el.dataset.f121Nombre = g.nombre;
        const solo = g.items.length <= 1;
        const abierto = solo || abiertos.indexOf(g.nombre) >= 0;
        el.classList.toggle('f121-g', !solo);
        el.classList.toggle('f121-abierto', !solo && abierto);
        if (solo) { el.removeAttribute('role'); el.removeAttribute('tabindex'); el.removeAttribute('aria-expanded'); }
        else { el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); el.setAttribute('aria-expanded', abierto ? 'true' : 'false'); }
        g.items.forEach(a => a.classList.toggle('f121-oculto', !abierto));
      });
    } finally {
      aplicando = false;
    }
  }

  function alternar(el) {
    const nombre = el.dataset.f121Nombre || el.textContent.trim();
    const abiertos = leer() || [];
    const i = abiertos.indexOf(nombre);
    if (i >= 0) abiertos.splice(i, 1); else abiertos.push(nombre);
    guardar(abiertos);
    aplicar();
  }

  // Clic (y Enter / espacio) en el título de un grupo: abre o cierra SOLO ese grupo
  document.addEventListener('click', e => {
    const g = e.target && e.target.closest ? e.target.closest('#menu .grupo.f121-g') : null;
    if (!g) return;
    e.preventDefault();
    alternar(g);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const g = e.target && e.target.classList && e.target.classList.contains('f121-g') ? e.target : null;
    if (!g) return;
    e.preventDefault();
    alternar(g);
  });

  // El menú se vuelve a pintar al cambiar de sucursal, al sincronizar, etc.: se aplica de nuevo
  let pend = false;
  function programar() {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => { pend = false; aplicar(); });
  }
  new MutationObserver(muts => {
    if (aplicando) return;
    if (muts.some(m => m.target.id === 'menu' || (m.target.closest && m.target.closest('#menu')) ||
        Array.from(m.addedNodes).some(n => n.nodeType === 1 && (n.id === 'menu' || (n.querySelector && n.querySelector('#menu')))))) programar();
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('hashchange', programar);
  programar();

  window.F121 = { VERSION: VERSION, aplicar: aplicar };
})();
