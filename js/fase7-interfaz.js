/**
 * ============================================================
 *  FASE 7.9: INTERFAZ Y ORGANIZACIÓN
 * ============================================================
 *  1) Colores de la empresa en la app:
 *     - Barra superior y menú lateral: color principal de la empresa
 *       (letra blanca u oscura según el fondo).
 *     - Opción elegida del menú y botones principales: color secundario.
 *     - Títulos, textos y tablas siguen oscuros sobre fondo claro.
 *     - Verde, rojo y amarillo (estados) no cambian.
 *     - Sin colores cargados: los del sistema (#0f132e y #fe9f31).
 *  2) Ajustes de inventario: campo "Contó / realizó" (persona que hizo el
 *     conteo o el ajuste; puede ser otra que la que lo registra en la app).
 *     Se guarda en AJUSTES.realizado_por y se ve en el detalle del ajuste.
 * ============================================================
 */
(function () {
  'use strict';

  const COLOR_1 = '#0f132e', COLOR_2 = '#fe9f31';
  const esc = U.esc;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const txt = v => String(v == null ? '' : v).trim();

  // ============================================================
  //  1) COLORES DE LA EMPRESA
  // ============================================================
  const raizEstilo = document.documentElement.style;
  function aplicarColores() {
    const e = App.contexto && App.contexto.empresa;
    const c1 = (e && App.colorValido(e.color_principal)) || COLOR_1;
    const c2 = (e && App.colorValido(e.color_secundario)) || COLOR_2;
    const vars = {
      '--menu': c1,
      '--menu-texto': App.textoSobre(c1),
      '--acento': c2,
      '--acento-texto': App.textoSobre(c2) === '#ffffff' ? '#ffffff' : COLOR_1
    };
    Object.keys(vars).forEach(k => {
      if (raizEstilo.getPropertyValue(k).trim() !== vars[k]) raizEstilo.setProperty(k, vars[k]);
    });
    document.body.classList.toggle('f7-menu-claro', vars['--menu-texto'] !== '#ffffff');
  }
  // app.js cambia --barra cada vez que cambia la empresa activa: en ese momento se aplican los demás colores
  let ultimaBarra = '';
  new MutationObserver(() => {
    const b = raizEstilo.getPropertyValue('--barra').trim();
    if (b === ultimaBarra) return;
    ultimaBarra = b;
    aplicarColores();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('datos-actualizados', () => setTimeout(aplicarColores, 50));
  window.addEventListener('hashchange', aplicarColores);
  setTimeout(aplicarColores, 300);

  // ============================================================
  //  2) AJUSTES: "CONTÓ / REALIZÓ"
  // ============================================================
  const CLAVE_ULTIMO = 'ferreteria_ajuste_realizo';
  async function nombresEmpresa() {
    try {
      const emp = App.contexto && App.contexto.empresa;
      return (await Datos.listar('USUARIOS', u => u.estado !== 'INACTIVO' && (!emp || String(u.empresa_id) === String(emp.id))))
        .map(u => txt(u.nombre)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
    } catch (e) { return []; }
  }

  /** Agrega el campo al formulario de un ajuste nuevo (el que tiene Motivo y Observación). */
  async function campoRealizo(modal) {
    const obs = $('#aObs', modal);
    if (!obs || !$('#aMotivo', modal) || $('#f7Realizo', modal) || modal.dataset.f7Realizo) return;
    modal.dataset.f7Realizo = '1';
    const caja = obs.closest('.campo') || obs.parentElement;
    const nombres = await nombresEmpresa();
    const propio = txt(Sesion.actual && Sesion.actual.nombre);
    let ultimo = '';
    try { ultimo = localStorage.getItem(CLAVE_ULTIMO) || ''; } catch (e) { /* sin almacenamiento */ }
    caja.insertAdjacentHTML('afterend',
      '<div class="campo"><label for="f7Realizo">Contó / realizó <span class="req">*</span></label>' +
      '<input class="entrada" id="f7Realizo" list="f7RealizoLista" maxlength="80" autocomplete="off" value="' + esc(ultimo || propio) + '">' +
      '<datalist id="f7RealizoLista">' + nombres.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      '<span class="ayuda" id="f7RealizoAyuda">Persona que hizo el conteo o el ajuste. Puede ser otra que la que lo registra (usted: ' + esc(propio || 'su usuario') + ').</span></div>');
    // Revisa el campo ANTES de la confirmación de "Guardar"
    const pie = modal.querySelector('footer');
    if (pie) pie.addEventListener('click', ev => {
      const b = ev.target.closest('.btn-principal');
      const i = $('#f7Realizo', modal);
      if (!b || !i || txt(i.value)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      $('#f7RealizoAyuda', modal).innerHTML = '<b class="txt-rojo">Escriba quién contó o realizó el ajuste.</b>';
      i.focus();
      i.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, true);
  }

  /** En el detalle de un ajuste: muestra "Contó / realizó" debajo de "Registró". */
  async function datoRealizo(modal) {
    if (modal.dataset.f7Realizo) return;
    const datos = $$('.dato', modal);
    const registro = datos.find(d => txt(($('span', d) || {}).textContent) === 'Registró');
    const numEl = datos.find(d => txt(($('span', d) || {}).textContent) === 'Número');
    if (!registro || !numEl) return;
    const numero = txt(($('b', numEl) || {}).textContent);
    if (!/^AJS-/.test(numero)) return;
    modal.dataset.f7Realizo = '1';
    const aj = (await Datos.listar('AJUSTES', x => txt(x.numero) === numero))[0];
    if (!aj || !txt(aj.realizado_por)) return;
    registro.insertAdjacentHTML('afterend', '<div class="dato"><span>Contó / realizó</span><b>' + esc(aj.realizado_por) + '</b></div>');
  }

  let pendiente = false;
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      pendiente = false;
      $$('.modal').forEach(m => {
        if (m.dataset.f7Realizo) return;
        if ($('#aObs', m) && $('#aMotivo', m)) campoRealizo(m);
        else if ($('.dato', m)) datoRealizo(m);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });

  // Al guardar el ajuste se agrega realizado_por (lo escrito en el campo)
  const guardarOriginal = Datos.guardarVarios;
  Datos.guardarVarios = async function (registros) {
    const campo = document.getElementById('f7Realizo');
    const nuevos = (registros || []).filter(r => r && r.tabla === 'AJUSTES' && r.fila && r.fila.numero && r.fila.realizado_por == null);
    if (campo && nuevos.length) {
      const v = txt(campo.value).slice(0, 80);
      if (!v) { campo.focus(); throw new Error('Escriba quién contó o realizó el ajuste.'); }
      nuevos.forEach(r => { r.fila.realizado_por = v; });
      try { localStorage.setItem(CLAVE_ULTIMO, v); } catch (e) { /* sin almacenamiento */ }
    }
    return guardarOriginal.call(Datos, registros);
  };
})();
