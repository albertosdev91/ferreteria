/**
 * ============================================================
 *  CONEXIÓN CON EL SERVIDOR (Google Apps Script)
 * ============================================================
 *  Api.llamar('accion', datos, token) → respuesta { ok: true, ... }
 *  Si falla lanza un error con .codigo (SESION_INVALIDA, SIN_RED, OCUPADO, ...).
 *
 *  Fase 7.8:
 *   - Si el servidor está ocupado (otro equipo sincronizando) se reintenta SOLO,
 *     sin mostrar error: espera 3, 7 y 12 segundos (+ un poco al azar).
 *     opciones.alReintentar(n, total) avisa a la pantalla ("reintentando 2 de 3…").
 *   - Api.ping(segundos): prueba REAL de internet (llega hasta el servidor).
 * ============================================================
 */
(function () {
  'use strict';

  function url() {
    let u = (window.CONFIG.API_URL || '').trim();
    if (!u) { try { u = localStorage.getItem('ferreteria_api_url') || ''; } catch (e) { u = ''; } }
    return u.trim();
  }

  function error(codigo, mensaje) {
    const e = new Error(mensaje);
    e.codigo = codigo;
    return e;
  }

  const esperar = ms => new Promise(r => setTimeout(r, ms));
  const ESPERAS_OCUPADO = [3000, 7000, 12000];

  async function llamarUnaVez(accion, datos, token, opciones) {
    const dir = url();
    if (!dir) throw error('SIN_URL', 'Falta la dirección del servidor (URL /exec).');
    if (!navigator.onLine) throw error('SIN_RED', 'Sin conexión a internet.');
    const seg = (opciones && opciones.segundos) || window.CONFIG.TIEMPO_ESPERA_SEG || 90;
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), seg * 1000);
    let resp;
    try {
      resp = await fetch(dir, {
        method: 'POST',
        // text/plain evita el bloqueo CORS de Google
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ accion: accion, token: token || '', datos: datos || {} }),
        redirect: 'follow',
        signal: ctrl.signal
      });
    } catch (e) {
      if (e.name === 'AbortError') throw error('SIN_RED', 'El servidor tardó demasiado en responder.');
      throw error('SIN_RED', 'No se pudo conectar con el servidor. Revise su internet.');
    } finally {
      clearTimeout(reloj);
    }
    let r;
    const texto = await resp.text();
    try {
      r = JSON.parse(texto);
    } catch (e) {
      if (/<html/i.test(texto)) {
        throw error('SIN_URL', 'La URL no responde como API. Revise que termine en /exec y que la implementación ' +
          'tenga acceso "Cualquier persona".');
      }
      throw error('ERROR', 'Respuesta no válida del servidor.');
    }
    if (!r.ok) throw error(r.codigo || 'ERROR', r.error || 'Error del servidor.');
    return r;
  }

  /** opciones: { segundos, reintentos (por defecto 3 si el servidor está ocupado), alReintentar(n, total) } */
  async function llamar(accion, datos, token, opciones) {
    opciones = opciones || {};
    const total = opciones.reintentos == null ? ESPERAS_OCUPADO.length : opciones.reintentos;
    for (let n = 0; ; n++) {
      try {
        return await llamarUnaVez(accion, datos, token, opciones);
      } catch (e) {
        if (e.codigo !== 'OCUPADO' || n >= total) throw e;
        if (opciones.alReintentar) { try { opciones.alReintentar(n + 1, total); } catch (e2) { /* nada */ } }
        await esperar(ESPERAS_OCUPADO[Math.min(n, ESPERAS_OCUPADO.length - 1)] + Math.floor(Math.random() * 2000));
      }
    }
  }

  /** Prueba rápida (GET): sirve para validar la URL. */
  async function probar(dir) {
    const resp = await fetch(dir || url(), { method: 'GET', redirect: 'follow' });
    const r = JSON.parse(await resp.text());
    if (!r.ok) throw error('ERROR', 'El servidor respondió con error.');
    return r;
  }

  /** Fase 7.8: ¿hay internet DE VERDAD? (el equipo puede tener WiFi sin internet). true / false. */
  async function ping(segundos) {
    const dir = url();
    if (!dir || !navigator.onLine) return false;
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), (segundos || 8) * 1000);
    try {
      const resp = await fetch(dir + (dir.indexOf('?') >= 0 ? '&' : '?') + 'p=' + Date.now(),
        { method: 'GET', redirect: 'follow', cache: 'no-store', signal: ctrl.signal });
      const r = JSON.parse(await resp.text());
      return !!r.ok;
    } catch (e) {
      return false;
    } finally {
      clearTimeout(reloj);
    }
  }

  window.Api = { llamar: llamar, probar: probar, ping: ping, url: url };
})();
