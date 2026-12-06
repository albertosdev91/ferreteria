/**
 * ============================================================
 *  FASE 7.8: CONEXIÓN Y SINCRONIZACIÓN (pantalla)
 * ============================================================
 *  - Indicador de la barra (arriba a la derecha) con la conexión REAL:
 *    "Sin internet", "Sin conexión (elegido)", "Sincronizando 1 de 2", "Reintentando…".
 *  - Barra de progreso fina arriba mientras sincroniza.
 *  - "Trabajar sin conexión" / "Volver a conectarse" en Inicio y en Sincronización.
 *  - Mientras trabaja sin conexión: franja con lo que falta enviar y, cada 10 minutos,
 *    si hay internet, aviso para sincronizar.
 *  - Errores de la sincronización automática: se muestran en un aviso.
 *  - Botones "Sincronizar ahora": sincronizan aunque esté en "sin conexión" y avisan el resultado.
 *  Usa Red y Sync (js/sync.js 7.8).
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.Red) return;   // sync.js antiguo
  const esc = U.esc;
  const $ = (s, el) => (el || document).querySelector(s);

  // ---------- Indicador de la barra ----------
  async function pintarPildora() {
    const p = $('#sPunto'), t = $('#sTxt');
    if (!p || !Sesion.actual || !Sesion.local) return;
    const est = Sync.estado || {};
    const c = await Sesion.local.contarSalida();
    const sit = Red.situacion();
    let clase = 'ok', txt = 'Al día';
    if (est.estado === 'sincronizando') { clase = 'sync'; txt = 'Sincronizando' + (est.paso ? ' ' + est.paso + ' de ' + (est.pasos || 2) : ''); }
    else if (sit === 'sin_internet') { clase = 'off'; txt = 'Sin internet'; }
    else if (sit === 'manual') { clase = 'off'; txt = 'Sin conexión (elegido)'; }
    else if (est.estado === 'reintentando') { clase = 'sync'; txt = 'Reintentando…'; }
    else if (['error', 'requiere_login', 'bloqueado', 'con_errores'].indexOf(est.estado) >= 0) { clase = 'mal'; txt = 'Revisar'; }
    if (c.pendientes && clase !== 'sync') txt += ' · ' + c.pendientes + ' por enviar';
    if (c.errores) { clase = 'mal'; txt = c.errores + ' con error'; }
    p.className = 'punto ' + clase;
    t.textContent = txt;
    // 7.8.1: la línea en movimiento solo cuando el usuario pidió sincronizar (no en la automática)
    document.body.classList.toggle('f7-sincronizando', est.estado === 'sincronizando' && aPedido);
    pintarFranja(c);
  }
  let espera = null;
  const repintar = () => { clearTimeout(espera); espera = setTimeout(pintarPildora, 120); };   // después de app.js

  // ---------- Franja "trabajando sin conexión" / recordatorio ----------
  let recordatorio = null;   // { pendientes }
  function franja() {
    let f = $('#f7Red');
    const cont = $('#contenido');
    if (!f && cont && cont.parentNode) {
      f = document.createElement('div');
      f.id = 'f7Red';
      cont.parentNode.insertBefore(f, cont);
    }
    return f;
  }
  function pintarFranja(c) {
    const f = franja();
    if (!f) return;
    if (recordatorio && Red.manual) {
      f.innerHTML = '<div class="msg msg-info f7-red"><b>Hay internet y ' + recordatorio.pendientes + ' cambio(s) sin enviar.</b> ' +
        'Sincronice para guardarlos en el servidor.<span class="f7-red-acc"><button class="btn btn-chico btn-principal" data-f7-sync="1">Sincronizar ahora</button>' +
        '<button class="btn btn-chico btn-borde" data-f7-ocultar="1">Seguir sin conexión</button></span></div>';
    } else if (Red.manual) {
      f.innerHTML = '<div class="msg msg-aviso f7-red">Trabajando <b>sin conexión</b>: todo se guarda en este equipo' +
        (c && c.pendientes ? ' (' + c.pendientes + ' por enviar)' : '') + '.<span class="f7-red-acc">' +
        '<button class="btn btn-chico btn-borde" data-f7-modo="0">Volver a conectarse</button></span></div>';
    } else {
      f.innerHTML = '';
    }
  }

  // ---------- "Conexión" en Inicio y Sincronización ----------
  function pintarConexion() {
    const cont = $('#contenido');
    if (!cont) return;
    cont.querySelectorAll('.dato').forEach(d => {
      const s = d.querySelector('span'), b = d.querySelector('b');
      if (!s || !b || s.textContent.trim() !== 'Conexión') return;
      const sit = Red.situacion();
      const html = (sit === 'con_internet' ? '<span class="etiqueta verde">Con internet</span>'
        : sit === 'manual' ? '<span class="etiqueta amarilla">Sin conexión (elegido)</span>' : '<span class="etiqueta">Sin internet</span>') +
        ' <button type="button" class="btn btn-chico btn-borde" data-f7-modo="' + (Red.manual ? '0' : '1') + '">' +
        (Red.manual ? 'Volver a conectarse' : 'Trabajar sin conexión') + '</button>';
      if (b.dataset.f7 !== html) { b.dataset.f7 = html; b.innerHTML = html; }
    });
  }

  // ---------- Sincronizar a pedido (también en "sin conexión") ----------
  let aPedido = false;
  async function sincronizarAhora(boton) {
    if (boton) boton.disabled = true;
    if (!(await Red.comprobar(true))) {
      App.aviso('No hay internet (o el servidor no responde). Lo guardado sigue en este equipo.', 'error', 6);
      if (boton) boton.disabled = false;
      return;
    }
    aPedido = true;
    let r = null;
    try { r = await Sync.ejecutar({ forzar: true }); } finally { aPedido = false; }
    recordatorio = null;
    App.aviso(r ? Sync.estado.mensaje : (Sync.estado.mensaje || 'No se pudo sincronizar'), r ? (r.errores ? 'error' : 'ok') : 'error', r && !r.errores ? 4 : 8);
    if (boton) boton.disabled = false;
    if (['inicio', 'sincronizacion'].indexOf(App.actual()) >= 0) App.refrescarContexto();
    repintar();
  }

  document.addEventListener('click', ev => {
    const s = ev.target.closest('#contenido #bSync, #contenido #bSyncAhora, [data-f7-sync]');
    if (s) { ev.preventDefault(); ev.stopImmediatePropagation(); sincronizarAhora(s); return; }
    const m = ev.target.closest('[data-f7-modo]');
    if (m) {
      ev.preventDefault();
      const sin = m.dataset.f7Modo === '1';
      Red.ponerManual(sin);
      recordatorio = null;
      App.aviso(sin ? 'Trabajando sin conexión: no se sincroniza sola. Cada 10 minutos, si hay internet, le avisaremos.'
        : 'Conectado: se sincroniza sola otra vez.', 'info', 6);
      repintar();
      setTimeout(pintarConexion, 150);
      return;
    }
    if (ev.target.closest('[data-f7-ocultar]')) { recordatorio = null; repintar(); }
  }, true);

  // ---------- Eventos ----------
  let ultimoError = '';
  window.addEventListener('sync-estado', e => {
    repintar();
    setTimeout(pintarConexion, 150);
    const d = e.detail || {};
    // Errores de la sincronización automática: un aviso (una vez por mensaje)
    if ((d.estado === 'error' || d.estado === 'con_errores') && d.mensaje && d.mensaje !== ultimoError) {
      ultimoError = d.mensaje;
      App.aviso(d.mensaje, 'error', 8);
    }
    if (d.estado === 'ok') ultimoError = '';
  });
  window.addEventListener('red', () => { repintar(); setTimeout(pintarConexion, 150); });
  window.addEventListener('pendientes-cambiaron', repintar);
  window.addEventListener('recordar-sync', e => {
    recordatorio = { pendientes: (e.detail && e.detail.pendientes) || 0 };
    App.aviso('Hay internet: sincronice para guardar sus ' + recordatorio.pendientes + ' cambio(s) en el servidor.', 'info', 8);
    repintar();
  });
  let p = false;
  new MutationObserver(() => {
    if (p) return;
    p = true;
    setTimeout(() => { p = false; pintarConexion(); if (!$('#f7Red') && $('#contenido')) repintar(); }, 100);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
