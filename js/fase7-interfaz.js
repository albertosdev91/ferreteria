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
 *  3) Fase 7.11: avisos en Inicio (equipos nuevos y cambios del catálogo por aprobar)
 *     y aviso "fuera de su horario de trabajo" (USUARIOS.horario; solo avisa).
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

  // ============================================================
  //  3) Fase 7.11: AVISOS EN INICIO Y HORARIO DE TRABAJO
  // ============================================================
  /** ¿Ahora está fuera del horario "1,2,3|08:00-19:00"? (hora del equipo) */
  function fueraDeHorario(h, fecha) {
    const m = /^([1-7](?:,[1-7])*)\|(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(txt(h));
    if (!m) return false;
    const dias = m[1].split(',').map(Number), desde = +m[2] * 60 + +m[3], hasta = +m[4] * 60 + +m[5];
    const d = fecha || new Date(), dia = d.getDay() === 0 ? 7 : d.getDay(), min = d.getHours() * 60 + d.getMinutes();
    if (desde < hasta) return dias.indexOf(dia) < 0 || min < desde || min >= hasta;
    const ayer = dia === 1 ? 7 : dia - 1;
    return !((dias.indexOf(dia) >= 0 && min >= desde) || (dias.indexOf(ayer) >= 0 && min < hasta));
  }
  const textoHorario = h => {
    const m = /^([1-7](?:,[1-7])*)\|(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(txt(h));
    if (!m) return '';
    const N = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    return m[1].split(',').map(x => N[+x]).join(', ') + ' de ' + m[2] + ' a ' + m[3];
  };
  async function miHorario() {
    try { const u = Sesion.actual && await Datos.obtener('USUARIOS', Sesion.actual.usuario_id); return u ? txt(u.horario) : ''; } catch (e) { return ''; }
  }
  async function revisarHorario() {
    if (!Sesion.actual || Sesion.actual.rol === 'ADMIN_GENERAL') return;
    const h = await miHorario();
    if (!h || !fueraDeHorario(h)) return;
    const clave = 'ferreteria_aviso_horario_' + Sesion.actual.usuario_id;
    const hora = new Date().toISOString().slice(0, 13);
    try { if (sessionStorage.getItem(clave) === hora) return; sessionStorage.setItem(clave, hora); } catch (e) { /* nada */ }
    App.aviso('Está fuera de su horario de trabajo (' + textoHorario(h) + '). Puede seguir, pero se avisará al administrador.', 'info', 10);
  }
  setTimeout(revisarHorario, 4000);
  setInterval(revisarHorario, 10 * 60 * 1000);

  async function avisosInicio() {
    const cont = document.getElementById('contenido');
    if (!cont || !Sesion.actual || App.actual() !== 'inicio' || document.getElementById('f7Avisos')) return;
    const div = document.createElement('div');
    div.id = 'f7Avisos';
    const titulo = cont.querySelector('.titulo');
    if (titulo) titulo.insertAdjacentElement('afterend', div); else cont.prepend(div);
    const partes = [];
    const r = Sesion.actual.rol;
    try {
      if (r === 'ADMIN_GENERAL' || r === 'ADMINISTRADOR') {
        const usuarios = await Datos.listar('USUARIOS');
        const deMiEmpresa = d => { if (r === 'ADMIN_GENERAL') return true; const u = usuarios.find(x => String(x.id) === String(d.usuario_id)); return !!u && String(u.empresa_id) === String(Sesion.actual.empresa_id); };
        const nDisp = (await Datos.listar('DISPOSITIVOS', d => d.estado === 'PENDIENTE')).filter(deMiEmpresa).length;
        if (nDisp) partes.push('<div class="msg msg-aviso"><b>' + nDisp + ' equipo(s) nuevo(s) esperan su aprobación.</b> <a href="#/dispositivos">Ir a Dispositivos</a></div>');
        const nCam = window.F7Editor ? await F7Editor.pendientes() : 0;
        if (nCam) partes.push('<div class="msg msg-aviso"><b>' + nCam + ' cambio(s) del catálogo esperan su aprobación.</b> <a href="#/catalogo">Ir al Catálogo general</a></div>');
      }
      const h = r === 'ADMIN_GENERAL' ? '' : await miHorario();
      if (h) partes.push('<div class="msg ' + (fueraDeHorario(h) ? 'msg-aviso' : 'msg-info') + '">Su horario de trabajo: <b>' + esc(textoHorario(h)) + '</b>.' +
        (fueraDeHorario(h) ? ' Ahora está <b>fuera de horario</b>: puede seguir trabajando, pero el administrador recibirá un aviso.' : '') + '</div>');
    } catch (e) { /* sin datos todavía */ }
    div.innerHTML = partes.join('');
  }
  let pendInicio = false;
  new MutationObserver(() => {
    if (pendInicio) return;
    pendInicio = true;
    setTimeout(() => { pendInicio = false; avisosInicio(); }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('sync-estado', () => { const x = document.getElementById('f7Avisos'); if (x && App.actual() === 'inicio') { x.remove(); avisosInicio(); } });
})();
