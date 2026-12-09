/**
 * ============================================================
 *  FASE 12 — PRIMER INICIO · RECUPERAR AL ADMINISTRADOR GENERAL · BORRAR TODO
 * ============================================================
 *  Va al FINAL de index.html (después de js/fase106.js). Trae sus propios estilos. Necesita Fase12.gs en el servidor.
 *
 *  1) PRIMER INICIO: si el servidor todavía no tiene Administrador general, la pantalla de inicio de sesión muestra
 *     "Primer inicio del sistema": código de instalación (sale al ejecutar instalar en Apps Script) + usuario + clave.
 *     Después muestra los 5 CÓDIGOS DE RECUPERACIÓN (una sola vez) y entra.
 *  2) RECUPERAR AL ADMINISTRADOR GENERAL (olvidó la clave). Ventana escondida, se abre con:
 *       - Ctrl + Alt + R (en la PC)
 *       - 7 toques seguidos al logo (pantalla de inicio de sesión o barra de arriba)
 *       - recuperarAdmin() en la consola del navegador (F12)
 *     Usuario + código de recuperación (sirve una vez) + clave nueva. 3 intentos fallidos → bloqueo de 24 horas y alerta
 *     para el Administrador general y los Administradores.
 *  3) MI CUENTA (solo Administrador general): cuántos códigos quedan, generar códigos nuevos y BORRAR TODO
 *     (advertencia + código generado por el servidor + su clave).
 *  4) Después de "Borrar todo" (CONFIG reinicio_id cambia): cada equipo descarta lo que no envió, borra su copia
 *     local y descarga todo de nuevo. Los usuarios de este equipo que ya no existen se quitan del equipo.
 *  5) INICIO: aviso rojo si alguien intentó recuperar la clave o la cambió; aviso amarillo si al AG le queda 1 código o ninguno.
 * ============================================================
 */
(function () {
  'use strict';
  if (!window.App || !window.Api || !window.DB) { console.warn('fase12.js necesita app.js, api.js y db.js antes.'); return; }

  const VERSION = '12.0.0';
  const AG = 'ADMIN_GENERAL', ADM = 'ADMINISTRADOR';
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const leerLS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const ponerLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  const msg = (tipo, texto) => '<div class="msg msg-' + tipo + '">' + texto + '</div>';
  const normCodigo = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function textoError(e) {
    if (!e) return 'Error desconocido.';
    if (e.codigo === 'ACCION' || /desconocid/i.test(e.message || '')) return 'El servidor todavía no tiene la Fase 12: pegue Fase12.gs, haga los cambios de Api.gs y publique una nueva versión.';
    if (e.codigo === 'SIN_URL') return 'Falta la dirección del servidor: toque "Configurar servidor" abajo.';
    if (e.codigo === 'SIN_RED') return 'Necesita internet. ' + (e.message || '');
    return e.message || String(e);
  }
  async function equipo() {
    let id = '';
    try { id = await DB.Sistema.dispositivoId(); } catch (e) { id = ''; }
    let nombre = '';
    try { nombre = (await DB.Sistema.get('nombre_equipo')) || ''; } catch (e) { nombre = ''; }
    return { id: id, nombre: nombre || ($('#lEquipo') ? $('#lEquipo').value : '') || (window.Sesion && Sesion.nombreEquipoSugerido ? Sesion.nombreEquipoSugerido() : 'Equipo') };
  }
  /** Campo de código: mayúsculas y guion cada 4 (AB2C-DE3F). */
  function formatearCodigo(input, largo) {
    input.addEventListener('input', () => {
      const n = normCodigo(input.value).slice(0, largo);
      input.value = largo === 8 && n.length > 4 ? n.slice(0, 4) + '-' + n.slice(4) : n;
    });
  }

  // ---------- Estilos ----------
  (function estilos() {
    if (document.getElementById('f12-css')) return;
    const s = document.createElement('style');
    s.id = 'f12-css';
    s.textContent =
      '.f12-codigos{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:12px 0}' +
      '.f12-codigos span{font:700 20px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:2px;text-align:center;padding:10px 6px;border-radius:10px;' +
      'border:2px dashed #0f132e;background:#fff;color:#0f132e}' +
      '.f12-codigo-grande{font:800 32px/1.1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:6px;text-align:center;padding:14px;margin:10px 0;' +
      'border-radius:12px;background:#fdeaea;color:#a12222;border:2px solid #e0a3a3;user-select:all}' +
      '.f12-primer{margin:0 0 14px;padding:16px;border-radius:14px;background:#fff;border:2px solid #fe9f31;box-shadow:0 4px 18px rgba(15,19,46,.12)}' +
      '.f12-primer h2{margin:0 0 6px;color:#0f132e;font-size:20px}.f12-primer p{margin:0 0 12px;line-height:1.45;color:#3c4160}' +
      '.f12-primer ol{margin:0 0 12px;padding-left:20px;line-height:1.5;color:#3c4160}.f12-primer a{cursor:pointer;color:#0f132e;text-decoration:underline}' +
      '.tarjeta.f12-peligro{border:2px solid #e0a3a3}.tarjeta.f12-peligro h3{color:#a12222}' +
      '.f12-lista-borra{columns:2 180px;margin:8px 0;padding-left:18px;font-size:13.5px;line-height:1.5}' +
      '.f12-ban{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}.f12-ban span{flex:1 1 240px}' +
      '.f12-check{display:flex;gap:8px;align-items:flex-start;margin:10px 0;line-height:1.4;cursor:pointer}.f12-check input{margin-top:3px;width:18px;height:18px}' +
      '.f12-ayuda{font-size:13px;color:#5a5f78;line-height:1.45;margin:6px 0 0}';
    document.head.appendChild(s);
  })();

  // ============================================================
  //  CÓDIGOS: mostrar, copiar, imprimir
  // ============================================================
  function copiar(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto).then(() => true, () => copiarViejo(texto));
    return Promise.resolve(copiarViejo(texto));
  }
  function copiarViejo(texto) {
    const t = document.createElement('textarea');
    t.value = texto; t.style.cssText = 'position:fixed;left:-9999px';
    document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    t.remove();
    return ok;
  }
  function imprimirCodigos(codigos, usuario) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Códigos de recuperación</title><style>body{font-family:Arial,sans-serif;padding:30px;color:#0f132e}' +
      'h1{font-size:20px}p{line-height:1.5}li{font:700 22px monospace;letter-spacing:3px;margin:10px 0}</style></head><body>' +
      '<h1>' + esc(window.CONFIG.NOMBRE_APP || 'Ferretería') + ' — Códigos de recuperación del Administrador general</h1>' +
      '<p>Usuario: <b>' + esc(usuario || '') + '</b> · Generados: ' + esc(new Date().toLocaleString('es-BO')) + '</p>' +
      '<p>Cada código sirve <b>una sola vez</b> para poner una clave nueva si la olvida. Guárdelos en un lugar seguro, lejos del equipo.<br>' +
      'Para usarlos: en la app pulse Ctrl + Alt + R o toque 7 veces el logo.</p><ol>' + codigos.map(c => '<li>' + esc(c) + '</li>').join('') + '</ol></body></html>');
    d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* nada */ } setTimeout(() => f.remove(), 2000); }, 250);
  }
  /** Ventana con los códigos. Solo se cierra con "Continuar" y la casilla marcada. */
  function mostrarCodigos(codigos, usuario, alSeguir) {
    const texto = 'Códigos de recuperación (' + (usuario || '') + '):\n' + codigos.join('\n');
    App.modal({
      titulo: 'Guarde sus códigos de recuperación',
      cerrable: false,
      html: msg('aviso', '<b>Se muestran una sola vez.</b> Cada código sirve <b>una vez</b> para poner una clave nueva si olvida la suya. ' +
          'Anótelos o imprímalos y guárdelos lejos de este equipo.') +
        '<div class="f12-codigos" data-f12-codigos>' + codigos.map(c => '<span>' + esc(c) + '</span>').join('') + '</div>' +
        '<p class="f12-ayuda">Para usarlos: en la pantalla de inicio pulse <b>Ctrl + Alt + R</b> (PC) o toque <b>7 veces el logo</b>.</p>' +
        '<label class="f12-check"><input type="checkbox" id="f12Guardados"><span>Ya los anoté o imprimí y los guardé en un lugar seguro.</span></label><div id="f12CodMsg"></div>',
      botones: [
        { t: 'Copiar', accion: async () => { App.aviso((await copiar(texto)) ? 'Códigos copiados' : 'No se pudo copiar: anótelos a mano', 'info'); return false; } },
        { t: 'Imprimir', accion: () => { imprimirCodigos(codigos, usuario); return false; } },
        { t: 'Continuar', clase: 'btn-principal', accion: f => {
          if (!$('#f12Guardados', f).checked) { $('#f12CodMsg', f).innerHTML = msg('error', 'Marque la casilla cuando los haya guardado.'); return false; }
          if (alSeguir) setTimeout(alSeguir, 50);
        } }
      ]
    });
  }

  // ============================================================
  //  1) RECUPERAR AL ADMINISTRADOR GENERAL (ventana escondida)
  // ============================================================
  let ventanaAbierta = false;
  function abrirRecuperacion() {
    if (ventanaAbierta) return;
    ventanaAbierta = true;
    const usuarioSugerido = ($('#lUsuario') && $('#lUsuario').value) || '';
    const f = App.modal({
      titulo: 'Recuperar al Administrador general',
      html: '<p style="margin:0 0 10px;line-height:1.45">Escriba su usuario, <b>uno</b> de sus códigos de recuperación y la clave nueva. ' +
          'Cada código sirve una sola vez. Necesita internet.</p>' +
        '<div class="campo"><label for="f12rUsu">Usuario del Administrador general</label><input class="entrada" id="f12rUsu" autocapitalize="none" spellcheck="false" autocomplete="username" value="' + esc(usuarioSugerido) + '"></div>' +
        '<div class="campo"><label for="f12rCod">Código de recuperación</label><input class="entrada" id="f12rCod" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="AB2C-DE3F" style="font-family:monospace;letter-spacing:2px;font-size:18px"></div>' +
        '<div class="campo"><label for="f12rC1">Clave nueva</label><input class="entrada" type="password" id="f12rC1" autocomplete="new-password"><span class="ayuda">Mínimo 6 caracteres.</span></div>' +
        '<div class="campo"><label for="f12rC2">Repita la clave nueva</label><input class="entrada" type="password" id="f12rC2" autocomplete="new-password"></div>' +
        '<p class="f12-ayuda">Después de <b>3 intentos fallidos</b> la recuperación se bloquea 24 horas y se avisa al Administrador general y a los administradores. Todo queda en la auditoría.</p>' +
        '<div id="f12rMsg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Cambiar la clave', clase: 'btn-principal', accion: async m => {
        const out = $('#f12rMsg', m);
        const usuario = $('#f12rUsu', m).value.trim().toLowerCase();
        const codigo = normCodigo($('#f12rCod', m).value);
        const c1 = $('#f12rC1', m).value, c2 = $('#f12rC2', m).value;
        if (!usuario) { out.innerHTML = msg('error', 'Escriba el usuario.'); return false; }
        if (codigo.length !== 8) { out.innerHTML = msg('error', 'El código tiene 8 letras y números (ejemplo: AB2C-DE3F).'); return false; }
        if (c1.length < 6) { out.innerHTML = msg('error', 'La clave nueva debe tener al menos 6 caracteres.'); return false; }
        if (c1 !== c2) { out.innerHTML = msg('error', 'Las claves nuevas no coinciden.'); return false; }
        if (!navigator.onLine) { out.innerHTML = msg('error', 'Necesita internet para recuperar la clave.'); return false; }
        out.innerHTML = msg('info', 'Revisando…');
        try {
          const r = await Api.llamar('recuperarAdmin', { usuario: usuario, codigo: codigo, clave_nueva: c1, dispositivo: await equipo() }, '', { segundos: 60 });
          setTimeout(() => listoRecuperado(usuario, r), 50);
        } catch (e) {
          out.innerHTML = msg('error', esc(textoError(e)));
          if (e.codigo === 'CREDENCIALES') { $('#f12rCod', m).value = ''; $('#f12rCod', m).focus(); }
          return false;
        }
      } }]
    });
    formatearCodigo($('#f12rCod', f), 8);
    if (usuarioSugerido) setTimeout(() => $('#f12rCod', f).focus(), 60);
    new MutationObserver((_, obs) => { if (!document.body.contains(f)) { ventanaAbierta = false; obs.disconnect(); } }).observe(document.body, { childList: true });
  }
  function listoRecuperado(usuario, r) {
    const enLogin = !!$('#fLogin');
    App.modal({ titulo: 'Clave cambiada', html: msg('ok', '✔ La clave de <b>' + esc(usuario) + '</b> se cambió. Ese código ya no sirve.') +
      '<p style="line-height:1.45">Le quedan <b>' + Number(r.quedan || 0) + '</b> código(s) de recuperación.' +
      (Number(r.quedan) <= 1 ? ' <b>Genere códigos nuevos</b> en Mi cuenta → Códigos de recuperación.' : '') + '</p>' +
      '<p style="line-height:1.45">Las sesiones abiertas de ese usuario se cerraron: ' + (enLogin ? 'entre ahora con la clave nueva.' : 'vuelva a iniciar sesión con la clave nueva.') + '</p>',
      botones: [{ t: 'Aceptar', clase: 'btn-principal', accion: () => {
        if ($('#lUsuario')) { $('#lUsuario').value = usuario; if ($('#lClave')) { $('#lClave').value = ''; $('#lClave').focus(); } }
      } }] });
  }

  // Ctrl + Alt + R
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === 'KeyR' || e.key === 'r' || e.key === 'R')) { e.preventDefault(); e.stopPropagation(); abrirRecuperacion(); }
  }, true);
  // 7 toques seguidos al logo (menos de 1,5 s entre toque y toque)
  let toques = 0, ultimoToque = 0;
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('.login-marca img, .barra .empresa img')) return;
    const ahora = Date.now();
    toques = ahora - ultimoToque < 1500 ? toques + 1 : 1;
    ultimoToque = ahora;
    if (toques >= 7) { toques = 0; abrirRecuperacion(); }
  }, true);
  // Consola del navegador
  window.recuperarAdmin = function () { abrirRecuperacion(); return 'Ventana de recuperación del Administrador general abierta.'; };

  // ============================================================
  //  2) PRIMER INICIO (el servidor no tiene Administrador general)
  // ============================================================
  const claveInstalado = () => 'f12_instalado|' + Api.url();
  async function revisarPrimerInicio(form) {
    if (!Api.url() || !navigator.onLine) return;
    if (leerLS(claveInstalado(), false)) return;
    try { if ((await DB.Sistema.usuarios()).length) { ponerLS(claveInstalado(), true); return; } } catch (e) { return; }
    let r;
    try { r = await Api.llamar('instalacion', { tipo: 'estado' }, '', { segundos: 25, reintentos: 1 }); } catch (e) { return; }   // servidor sin Fase 12: login normal
    if (r.instalado) { ponerLS(claveInstalado(), true); return; }
    if (!document.body.contains(form) || $('[data-f12-primer]')) return;
    pintarPrimerInicio(form, r);
  }
  function pintarPrimerInicio(form, r) {
    const caja = document.createElement('div');
    caja.className = 'f12-primer';
    caja.setAttribute('data-f12-primer', '');
    caja.innerHTML = '<h2>' + ico('lock') + ' Primer inicio del sistema</h2>' +
      (r.estructura
        ? '<p>Todavía no hay <b>Administrador general</b>. Créelo ahora: será el único usuario al empezar.</p><ol>' +
          '<li>Tenga a mano el <b>código de instalación</b> (sale al ejecutar <b>instalar</b> en Apps Script, o en la hoja: menú Ferretería → <b>Instalación: código del primer inicio</b>).</li>' +
          '<li>Elija su usuario y su clave.</li><li>Guarde los 5 códigos de recuperación que aparecen al final.</li></ol>' +
          '<button type="button" class="btn btn-principal btn-bloque" data-f12-crear>' + ico('user') + 'Crear el Administrador general</button>'
        : '<p>La hoja todavía <b>no está preparada</b>. En Google Sheets abra <b>Extensiones → Apps Script</b>, elija la función <b>instalar</b> y pulse <b>Ejecutar</b>.</p>' +
          '<button type="button" class="btn btn-borde btn-bloque" data-f12-revisar>' + ico('sync') + 'Ya lo hice: revisar de nuevo</button>') +
      '<p class="f12-ayuda" style="margin-top:10px"><a data-f12-ya>Ya tengo usuario: mostrar el inicio de sesión</a></p>';
    form.parentNode.insertBefore(caja, form);
    form.hidden = true;
    caja.addEventListener('click', async e => {
      if (e.target.closest('[data-f12-ya]')) { form.hidden = false; caja.remove(); ponerLS(claveInstalado(), true); }
      else if (e.target.closest('[data-f12-crear]')) crearAdmin(form, caja);
      else if (e.target.closest('[data-f12-revisar]')) { caja.remove(); form.hidden = false; revisarPrimerInicio(form); }
    });
  }
  function crearAdmin(form, caja) {
    const f = App.modal({
      titulo: 'Crear el Administrador general',
      html: '<div class="campo"><label for="f12iCod">Código de instalación</label><input class="entrada" id="f12iCod" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="6 letras y números" style="font-family:monospace;letter-spacing:3px;font-size:18px"></div>' +
        '<div class="campo"><label for="f12iUsu">Usuario</label><input class="entrada" id="f12iUsu" value="admin" autocapitalize="none" spellcheck="false" autocomplete="username"><span class="ayuda">3 a 30 letras o números, sin espacios.</span></div>' +
        '<div class="campo"><label for="f12iNom">Nombre completo</label><input class="entrada" id="f12iNom" autocomplete="name"></div>' +
        '<div class="campo"><label for="f12iC1">Clave</label><input class="entrada" type="password" id="f12iC1" autocomplete="new-password"><span class="ayuda">Mínimo 6 caracteres.</span></div>' +
        '<div class="campo"><label for="f12iC2">Repita la clave</label><input class="entrada" type="password" id="f12iC2" autocomplete="new-password"></div><div id="f12iMsg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Crear', clase: 'btn-principal', accion: async m => {
        const out = $('#f12iMsg', m);
        const d = { tipo: 'crearAdmin', codigo: normCodigo($('#f12iCod', m).value), usuario: $('#f12iUsu', m).value.trim().toLowerCase(),
          nombre: $('#f12iNom', m).value.trim(), clave: $('#f12iC1', m).value };
        if (d.codigo.length !== 6) { out.innerHTML = msg('error', 'El código de instalación tiene 6 letras y números.'); return false; }
        if (!/^[a-z0-9._-]{3,30}$/.test(d.usuario)) { out.innerHTML = msg('error', 'El usuario debe tener de 3 a 30 letras o números, sin espacios.'); return false; }
        if (!d.nombre) { out.innerHTML = msg('error', 'Escriba su nombre.'); return false; }
        if (d.clave.length < 6) { out.innerHTML = msg('error', 'La clave debe tener al menos 6 caracteres.'); return false; }
        if (d.clave !== $('#f12iC2', m).value) { out.innerHTML = msg('error', 'Las claves no coinciden.'); return false; }
        out.innerHTML = msg('info', 'Creando…');
        try {
          d.dispositivo = await equipo();
          const r = await Api.llamar('instalacion', d, '', { segundos: 60 });
          ponerLS(claveInstalado(), true);
          setTimeout(() => mostrarCodigos(r.codigos || [], r.usuario, () => entrarCon(form, caja, r.usuario, d.clave)), 50);
        } catch (e) {
          if (e.codigo === 'YA_INSTALADO') { ponerLS(claveInstalado(), true); caja.remove(); form.hidden = false; App.aviso(e.message, 'info', 7); return; }
          out.innerHTML = msg('error', esc(textoError(e)));
          return false;
        }
      } }]
    });
    formatearCodigo($('#f12iCod', f), 6);
  }
  function entrarCon(form, caja, usuario, clave) {
    if (caja) caja.remove();
    form.hidden = false;
    if (!document.body.contains(form)) return;
    $('#lUsuario').value = usuario;
    $('#lClave').value = clave;
    if (form.requestSubmit) form.requestSubmit(); else $('#lEntrar').click();
  }

  // ============================================================
  //  3) MI CUENTA (Administrador general): códigos y BORRAR TODO
  // ============================================================
  const claveCod = () => 'f12_cod_' + (Sesion.actual ? Sesion.actual.usuario_id : '');
  async function estadoCodigos(forzar) {
    const g = leerLS(claveCod(), null);
    if (!forzar && g && Date.now() - g.en < 12 * 3600000) return g;
    if (!navigator.onLine || !Sesion.actual || !Sesion.actual.token) return g;
    try {
      const r = await Api.llamar('fase12', { tipo: 'estadoCodigos' }, Sesion.actual.token, { segundos: 30 });
      const v = { quedan: r.quedan, total: r.total, generados_en: r.generados_en, bloqueado_hasta: r.bloqueado_hasta, en: Date.now() };
      ponerLS(claveCod(), v);
      return v;
    } catch (e) { return g; }
  }

  async function pintarCuenta() {
    if (App.actual() !== 'cuenta' || rol() !== AG) return;
    const cont = $('#contenido');
    if (!cont || $('[data-f12-cuenta]', cont) || !$('.rejilla', cont)) return;
    const sec = document.createElement('div');
    sec.className = 'rejilla bloque';
    sec.setAttribute('data-f12-cuenta', '');
    sec.innerHTML = '<div class="tarjeta"><h3>' + ico('shield') + 'Códigos de recuperación</h3>' +
        '<p class="f12-ayuda" style="margin:0 0 10px">Sirven para poner una clave nueva si olvida la suya (Ctrl + Alt + R o 7 toques al logo). Cada uno sirve una vez.</p>' +
        '<div data-f12-estado>' + (navigator.onLine ? '<div class="dato"><span>Consultando…</span></div>' : msg('aviso', 'Sin internet: no se puede consultar.')) + '</div>' +
        '<button class="btn btn-borde btn-bloque" data-f12-generar style="margin-top:10px">' + ico('lock') + 'Generar códigos nuevos</button></div>' +
      '<div class="tarjeta f12-peligro"><h3>' + ico('alert') + 'Borrar todo</h3>' +
        '<p class="f12-ayuda" style="margin:0 0 10px">Deja el sistema como recién instalado: <b>solo quedan los Administradores generales</b>. ' +
        'Se borran empresas, sucursales, usuarios, catálogo, stock, clientes, proveedores, ventas, compras y todo lo demás. Antes se hace una copia de la hoja en Drive.</p>' +
        '<button class="btn btn-peligro btn-bloque" data-f12-borrar>' + ico('alert') + 'Borrar todo…</button></div>';
    $('.rejilla', cont).insertAdjacentElement('afterend', sec);
    $('[data-f12-generar]', sec).onclick = generarCodigos;
    $('[data-f12-borrar]', sec).onclick = borrarTodo;
    const g = await estadoCodigos(true);
    const est = $('[data-f12-estado]', sec);
    if (!est) return;
    if (!g) { if (navigator.onLine) est.innerHTML = msg('aviso', 'No se pudo consultar (¿el servidor tiene la Fase 12?).'); return; }
    est.innerHTML = '<div class="dato"><span>Quedan</span><b>' + g.quedan + ' de ' + (g.total || 5) + (g.quedan <= 1 ? ' <span class="etiqueta roja">genere nuevos</span>' : '') + '</b></div>' +
      (g.generados_en ? '<div class="dato"><span>Generados</span><b>' + esc(U.fechaCorta(g.generados_en)) + '</b></div>' : '') +
      (g.bloqueado_hasta ? '<div class="dato"><span>Recuperación</span><b><span class="etiqueta roja">bloqueada hasta ' + esc(U.fechaCorta(g.bloqueado_hasta)) + '</span></b></div>' : '');
  }

  function pedirClave(titulo, texto, boton, clase, alAceptar) {
    const f = App.modal({ titulo: titulo,
      html: '<p style="margin:0 0 10px;line-height:1.45">' + texto + '</p><div class="campo"><label for="f12Clave">Su clave</label>' +
        '<input class="entrada" type="password" id="f12Clave" autocomplete="current-password"></div><div id="f12ClaveMsg"></div>',
      botones: [{ t: 'Cancelar' }, { t: boton, clase: clase || 'btn-principal', accion: async m => {
        const out = $('#f12ClaveMsg', m);
        if (!navigator.onLine) { out.innerHTML = msg('error', 'Necesita internet.'); return false; }
        out.innerHTML = msg('info', 'Un momento…');
        try { await alAceptar($('#f12Clave', m).value); }
        catch (e) { out.innerHTML = msg('error', esc(textoError(e))); return false; }
      } }] });
    return f;
  }

  function generarCodigos() {
    pedirClave('Generar códigos nuevos', 'Se crean <b>5 códigos nuevos</b> y los anteriores <b>dejan de servir</b>. Escriba su clave para confirmar.', 'Generar', 'btn-principal', async clave => {
      const r = await Api.llamar('fase12', { tipo: 'generarCodigos', clave: clave }, Sesion.actual.token, { segundos: 60 });
      ponerLS(claveCod(), { quedan: r.quedan, total: r.total, generados_en: r.generados_en, bloqueado_hasta: '', en: Date.now() });
      setTimeout(() => mostrarCodigos(r.codigos || [], Sesion.actual.usuario, () => { const s = $('[data-f12-cuenta]'); if (s) s.remove(); pintarCuenta(); }), 50);
    });
  }

  const NOMBRES = { MOVIMIENTOS: 'Movimientos de stock', STOCK_ACTUAL: 'Stock', PRODUCTOS: 'Productos del catálogo', PRODUCTOS_SUCURSAL: 'Productos de las sucursales',
    EMPRESAS: 'Empresas', SUCURSALES: 'Sucursales', USUARIOS: 'Usuarios', CLIENTES: 'Clientes', PROVEEDORES: 'Proveedores', VENTAS: 'Notas de venta',
    COMPRAS: 'Compras', COTIZACIONES: 'Cotizaciones', CAJAS: 'Cajas', PEDIDOS: 'Pedidos', TRASPASOS: 'Traspasos', ALERTAS: 'Alertas' };
  function borrarTodo() {
    if (rol() !== AG) return;
    if (!navigator.onLine || !Sesion.actual.token) { App.aviso('Necesita internet (y sesión con el servidor) para borrar todo.', 'error', 6); return; }
    App.modal({
      titulo: '⚠ Borrar todo',
      html: msg('error', '<b>Esto borra TODOS los datos del sistema</b> y no se puede deshacer desde la app.') +
        '<p style="line-height:1.5;margin:8px 0"><b>Se borra:</b> empresas, sucursales, usuarios (menos los Administradores generales), catálogo, productos de las sucursales, ' +
        'stock y movimientos, clientes, proveedores, cotizaciones, ventas, compras, pagos, cajas, pedidos, traspasos, devoluciones, listas, alertas y resúmenes.</p>' +
        '<p style="line-height:1.5;margin:8px 0"><b>Se conserva:</b> los Administradores generales (con su clave y sus códigos), la configuración, roles y listas, ' +
        'las imágenes de Drive y la bitácora de auditoría.</p>' +
        '<p style="line-height:1.5;margin:8px 0">Antes se hace una <b>copia completa de la hoja en Drive</b> (carpeta "Respaldos"). Todos los equipos borran su copia ' +
        'al sincronizar y lo que no enviaron se descarta.</p>',
      botones: [{ t: 'Cancelar' }, { t: 'Continuar', clase: 'btn-peligro', accion: () => { setTimeout(borrarPaso2, 50); } }]
    });
  }
  async function borrarPaso2() {
    App.cargando('Preparando…');
    let p;
    try { p = await Api.llamar('fase12', { tipo: 'borrarPreparar' }, Sesion.actual.token, { segundos: 60 }); }
    catch (e) { App.cargando(null); App.aviso(textoError(e), 'error', 8); return; }
    App.cargando(null);
    const filas = Object.keys(p.borra || {}).sort((a, b) => p.borra[b] - p.borra[a]);
    const f = App.modal({
      titulo: '⚠ Confirmar: borrar todo',
      html: '<p style="margin:0 0 6px">Se borrarán <b>' + Number(p.total || 0).toLocaleString('es-BO') + '</b> filas. Quedan <b>' + Number(p.admins || 0) + '</b> Administrador(es) general(es).</p>' +
        (filas.length ? '<ul class="f12-lista-borra">' + filas.slice(0, 16).map(t => '<li>' + esc(NOMBRES[t] || t) + ': <b>' + Number(p.borra[t]).toLocaleString('es-BO') + '</b></li>').join('') +
          (filas.length > 16 ? '<li>… y ' + (filas.length - 16) + ' más</li>' : '') + '</ul>' : '') +
        '<p style="margin:10px 0 0">Para confirmar, escriba este código (vale 10 minutos):</p><div class="f12-codigo-grande">' + esc(p.codigo) + '</div>' +
        '<div class="campo"><label for="f12bCod">Código</label><input class="entrada" id="f12bCod" autocomplete="off" autocapitalize="characters" spellcheck="false" style="font-family:monospace;letter-spacing:3px;font-size:18px"></div>' +
        '<div class="campo"><label for="f12bClave">Su clave</label><input class="entrada" type="password" id="f12bClave" autocomplete="current-password"></div>' +
        '<label class="f12-check"><input type="checkbox" id="f12bOk"><span>Entiendo que se borra todo y que solo se puede volver atrás con la copia de Drive.</span></label><div id="f12bMsg"></div>',
      botones: [{ t: 'Cancelar' }, { t: 'Borrar todo', clase: 'btn-peligro', accion: async m => {
        const out = $('#f12bMsg', m);
        const codigo = normCodigo($('#f12bCod', m).value);
        if (codigo !== normCodigo(p.codigo)) { out.innerHTML = msg('error', 'El código no coincide. Escríbalo tal como aparece.'); return false; }
        if (!$('#f12bClave', m).value) { out.innerHTML = msg('error', 'Escriba su clave.'); return false; }
        if (!$('#f12bOk', m).checked) { out.innerHTML = msg('error', 'Marque la casilla para confirmar.'); return false; }
        App.cargando('Borrando todo… (primero se hace la copia en Drive; puede tardar un par de minutos)');
        let r;
        try {
          r = await Api.llamar('fase12', { tipo: 'borrarConfirmar', codigo: codigo, clave: $('#f12bClave', m).value }, Sesion.actual.token, { segundos: 330 });
        } catch (e) {
          App.cargando(null);
          out.innerHTML = msg('error', esc(textoError(e)) + (e.codigo === 'SIN_RED' ? '<br>Si se cortó la conexión, espere unos minutos y sincronice: si se borró, este equipo se limpia solo.' : ''));
          return false;
        }
        App.cargando(null);
        setTimeout(async () => {
          await limpiarLocal(r.reinicio_id, true);
          App.modal({ titulo: 'Todo borrado', html: msg('ok', '✔ Se borraron ' + Number(r.total || 0).toLocaleString('es-BO') + ' filas.') +
            '<p style="line-height:1.45">Copia previa en Drive: <b>' + esc(r.respaldo || '') + '</b>.</p>' +
            '<p style="line-height:1.45">El sistema quedó como recién instalado. Empiece creando la primera empresa en <a href="#/empresas"><b>Empresas</b></a>.</p>' });
        }, 50);
      } }]
    });
    formatearCodigo($('#f12bCod', f), 6);
  }

  // ============================================================
  //  4) DESPUÉS DE "BORRAR TODO": cada equipo limpia su copia y descarga todo
  // ============================================================
  let limpiando = false;
  const primera = new Set();   // usuarios cuya PRIMERA descarga está en curso (no hace falta limpiar nada)
  if (window.Sync && Sync.ejecutar && !Sync.ejecutar.f12) {
    const original = Sync.ejecutar;
    Sync.ejecutar = async function (op) {
      try {
        if (Sesion.actual && Sesion.local && !(await Sesion.local.meta('servidor_en')) && (await Sesion.local.meta('f12_reinicio')) === undefined) primera.add(Sesion.actual.usuario_id);
      } catch (e) { /* nada */ }
      return original.call(Sync, op);
    };
    Sync.ejecutar.f12 = true;
  }

  async function revisarReinicio() {
    if (limpiando || !Sesion.actual || !Sesion.local || !window.Datos) return;
    const L = Sesion.local;
    const r = await Datos.config('reinicio_id', '');
    const visto = await L.meta('f12_reinicio');
    if (visto === r) return;
    if (!r || primera.has(Sesion.actual.usuario_id)) { primera.delete(Sesion.actual.usuario_id); await L.meta('f12_reinicio', r || ''); return; }
    await limpiarLocal(r, false);
  }

  /** Descarta lo pendiente, borra la copia local y descarga todo. propio = este equipo hizo "Borrar todo". */
  async function limpiarLocal(reinicioId, propio) {
    if (limpiando || !Sesion.actual || !Sesion.local) return;
    limpiando = true;
    const L = Sesion.local;
    let descartados = 0;
    try {
      const salida = await L.salida();
      for (const x of salida) { await L.descartar(x.tabla, x.clave); descartados++; }
      await L.vaciarDatos();
      await L.meta('f12_reinicio', reinicioId || '');
      ['f106_perm_' + Sesion.actual.usuario_id].forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* nada */ } });
      window.dispatchEvent(new CustomEvent('pendientes-cambiaron'));
      App.cargando(propio ? 'Limpiando este equipo y descargando los datos…' : 'El Administrador general borró todo el sistema: limpiando este equipo y descargando los datos…');
      const r = await Sync.ejecutar({ completo: true });
      App.cargando(null);
      if (!r) App.aviso('No se pudo descargar todo ahora: se reintentará al sincronizar. ' + (Sync.estado.mensaje || ''), 'error', 8);
      await quitarUsuariosBorrados();
      if (!propio) App.aviso('El sistema empezó de nuevo (Borrar todo). Este equipo se limpió' + (descartados ? ' y se descartaron ' + descartados + ' registro(s) sin enviar.' : '.'), 'info', 10);
      await App.refrescarContexto();
    } catch (e) {
      App.cargando(null);
      console.warn('F12 limpiar', e);
    } finally {
      limpiando = false;
    }
  }

  /** Usuarios guardados en este equipo que ya no existen en el servidor (solo si este usuario ve USUARIOS). */
  async function quitarUsuariosBorrados() {
    if ([AG, ADM].indexOf(rol()) < 0) return;
    const ids = new Set((await Datos.listar('USUARIOS')).map(u => String(u.id)));
    if (!ids.size) return;
    for (const o of await DB.Sistema.usuarios()) {
      if (o.usuario_id === Sesion.actual.usuario_id || ids.has(String(o.usuario_id))) continue;
      try { await DB.borrarBaseUsuario(o.usuario_id); await DB.Sistema.borrarUsuario(o.usuario_id); } catch (e) { /* nada */ }
    }
  }
  window.addEventListener('datos-actualizados', () => { setTimeout(() => { revisarReinicio().catch(e => console.warn('F12', e)); }, 300); });

  // ============================================================
  //  5) INICIO: avisos
  // ============================================================
  const TIPOS_REC = ['RECUPERACION_BLOQUEADA', 'RECUPERACION_ADMIN'];
  let pintandoInicio = false;
  async function pintarInicio() {
    if (App.actual() !== 'inicio' || [AG, ADM].indexOf(rol()) < 0 || pintandoInicio) return;
    const cont = $('#contenido');
    if (!cont || !$('.titulo', cont) || $('[data-f12-ban]', cont)) return;
    pintandoInicio = true;
    try {
      const emp = App.contexto.empresa;
      const al = (await Datos.listar('ALERTAS', a => a.estado === 'PENDIENTE' && TIPOS_REC.indexOf(a.tipo) >= 0 && (!emp || !a.empresa_id || a.empresa_id === emp.id)))
        .sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
      let html = '';
      if (al.length) {
        html += '<div class="msg msg-error f12-ban">' + ico('alert') + '<span><b>' + (al[0].tipo === 'RECUPERACION_BLOQUEADA' ? 'Intento de recuperar la clave del Administrador general.' :
          'Se cambió la clave del Administrador general con un código de recuperación.') + '</b> ' + esc(al[0].mensaje) + '</span>' +
          '<a class="btn btn-chico btn-borde" href="#/alertas">Ver alertas</a></div>';
      }
      if (rol() === AG) {
        const g = await estadoCodigos(false);
        if (g && g.quedan <= 1) html += '<div class="msg msg-aviso f12-ban">' + ico('lock') + '<span>' + (g.quedan ? 'Le queda <b>1</b> código de recuperación.' : '<b>No tiene códigos de recuperación.</b>') +
          ' Si olvida su clave no podrá recuperarla. Genere códigos nuevos.</span><a class="btn btn-chico btn-principal" href="#/cuenta">Mi cuenta</a></div>';
      }
      if (App.actual() !== 'inicio' || $('[data-f12-ban]', cont)) return;
      const div = document.createElement('div');
      div.setAttribute('data-f12-ban', '');
      div.innerHTML = html;
      $('.titulo', cont).insertAdjacentElement('afterend', div);
    } catch (e) { console.warn('F12 inicio', e); }
    finally { pintandoInicio = false; }
  }

  // ============================================================
  //  Observador: revisa la pantalla cuando cambia
  // ============================================================
  let pend = false;
  function programar() {
    if (pend) return;
    pend = true;
    requestAnimationFrame(() => {
      pend = false;
      const form = $('#fLogin');
      if (form && !form.dataset.f12) { form.dataset.f12 = '1'; revisarPrimerInicio(form).catch(e => console.warn('F12', e)); }
      if (!Sesion.actual) return;
      pintarCuenta().catch(e => console.warn('F12 cuenta', e));
      pintarInicio();
    });
  }
  new MutationObserver(programar).observe(document.documentElement, { childList: true, subtree: true });
  programar();

  window.F12 = { VERSION: VERSION, abrirRecuperacion: abrirRecuperacion, limpiarLocal: limpiarLocal, revisarReinicio: revisarReinicio, estadoCodigos: estadoCodigos };
})();
