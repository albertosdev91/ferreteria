/**
 * ============================================================
 *  FASE 7.11: ROL EDITOR — CAMBIOS DEL CATÁLOGO CON APROBACIÓN
 * ============================================================
 *  El EDITOR crea y modifica productos del catálogo general (todos los campos,
 *  códigos de barras, imágenes). Lo que guarda NO cambia el catálogo: se guarda
 *  como propuesta en CAMBIOS_CATALOGO (estado PENDIENTE).
 *  Un ADMINISTRADOR o el ADMIN_GENERAL la revisa (antes / ahora / propuesto)
 *  y la APRUEBA (se guardan los productos) o la RECHAZA con motivo.
 *  El editor puede CANCELAR una propuesta suya mientras esté pendiente.
 *
 *  F7Editor.proponer({ accion: 'CREAR'|'EDITAR'|'ESTADO', registro_id, resumen, registros: [{ tabla, fila }] })
 *  F7Editor.panel(contenedor)   → panel en Catálogo general
 *  F7Editor.ver(cambio)         → ventana de revisión
 *  F7Editor.pendientes()        → cantidad por aprobar (para Inicio)
 * ============================================================
 */
(function () {
  'use strict';

  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const txt = v => String(v == null ? '' : v).trim();
  const mismo = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const esAdmin = () => rol() === 'ADMIN_GENERAL' || rol() === 'ADMINISTRADOR';
  const esEditor = () => rol() === 'EDITOR';
  const codigoClave = s => String(s == null ? '' : s).replace(/\s+/g, '').toUpperCase();

  const CAMPOS = {
    codigo: 'Código interno', nombre: 'Nombre', unidad: 'Unidad', marca_id: 'Marca', categoria_id: 'Categoría', usos: 'Usos / profesiones',
    codigo_barras_unidad: 'Cód. barras unidad', codigo_barras_paquete: 'Cód. barras paquete', codigo_barras_caja: 'Cód. barras caja',
    unidades_por_paquete: 'Unidades por paquete', unidades_por_caja: 'Unidades por caja', caja_ancho_cm: 'Caja ancho (cm)', caja_alto_cm: 'Caja alto (cm)',
    caja_prof_cm: 'Caja profundidad (cm)', descripcion: 'Descripción', caracteristicas: 'Características', ficha_tecnica_url: 'Ficha técnica',
    imagen_principal_url: 'Imagen principal', estado: 'Estado'
  };
  const ACCION = { CREAR: 'Producto nuevo', EDITAR: 'Modificar', ESTADO: 'Activar / desactivar' };
  const ESTADO = { PENDIENTE: ['amarilla', 'Por aprobar'], APROBADO: ['verde', 'Aprobado'], RECHAZADO: ['roja', 'Rechazado'], CANCELADO: ['', 'Cancelado'] };
  const etqEstado = e => { const x = ESTADO[e] || ['', e]; return '<span class="etiqueta ' + x[0] + '">' + esc(x[1]) + '</span>'; };
  const leer = c => { try { return JSON.parse(c.datos || '{}'); } catch (e) { return {}; } };

  async function nombres() {
    const us = await Datos.listar('USUARIOS');
    return id => { const u = us.find(x => mismo(x.id, id)); return u ? u.nombre : ''; };
  }
  /** Valor legible de un campo del producto. */
  function mostrar(c, campo, v) {
    v = v == null ? '' : v;
    if (v === '') return '—';
    if (campo === 'marca_id') return c.nombreMarca(v) || v;
    if (campo === 'categoria_id') return c.rutaCategoria(v) || v;
    if (campo === 'usos') return String(v).split(',').filter(Boolean).map(c.nombreUso).join(', ');
    if (campo === 'estado') return v === 'INACTIVO' ? 'Inactivo' : 'Activo';
    return String(v);
  }

  // ============================================================
  //  PROPONER (editor)
  // ============================================================
  async function proponer(op) {
    const c = await Catalogo.cargar();
    const actual = c.porId.get(String(op.registro_id)) || null;
    const antes = {};
    if (actual) op.registros.filter(r => r.tabla === 'PRODUCTOS').forEach(r => Object.keys(r.fila).forEach(k => { if (k !== 'id') antes[k] = actual[k] == null ? '' : actual[k]; }));
    const datos = JSON.stringify({ registros: op.registros, antes: antes });
    if (datos.length > 45000) throw new Error('El cambio es demasiado grande (acorte las características o la descripción).');
    const empresa = (Sesion.actual && Sesion.actual.empresa_id) || (App.contexto.empresa && App.contexto.empresa.id) || '';
    await Datos.guardar('CAMBIOS_CATALOGO', { id: U.uuid(), empresa_id: empresa, accion: op.accion, registro_id: op.registro_id,
      resumen: String(op.resumen || '').slice(0, 150), datos: datos, estado: 'PENDIENTE' });
    App.aviso('Enviado para aprobación. Un administrador debe aprobarlo para que se vea en el catálogo.', 'ok', 7);
  }

  // ============================================================
  //  PANEL en Catálogo general
  // ============================================================
  async function panel(cont) {
    if (!cont || (!esAdmin() && !esEditor())) return;
    const nom = await nombres();
    const todos = (await Datos.listar('CAMBIOS_CATALOGO')).sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const yo = Sesion.actual.usuario_id;
    let lista;
    if (esAdmin()) lista = todos.filter(x => x.estado === 'PENDIENTE');
    else {
      const hace30 = Date.now() - 30 * 86400000;
      lista = todos.filter(x => mismo(x.creado_por, yo) && (x.estado === 'PENDIENTE' || Date.parse(x.revisado_en || x.actualizado_en || x.creado_en) > hace30)).slice(0, 15);
    }
    if (!lista.length) { cont.innerHTML = ''; return; }
    const titulo = esAdmin() ? 'Cambios del catálogo por aprobar (' + lista.length + ')' : 'Mis cambios enviados';
    cont.innerHTML = '<div class="tarjeta pa-panel ed-panel" style="margin-bottom:14px"><h3>' + ico('book') + esc(titulo) + '</h3>' +
      (esAdmin() ? '<p class="nota" style="margin:0 0 8px">Los propone el <b>Editor del catálogo</b>. Revise cada uno y apruébelo o rechácelo.</p>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Fecha</th>' + (esAdmin() ? '<th>Editor</th>' : '') +
      '<th>Tipo</th><th>Producto</th><th>Estado</th><th></th></tr></thead><tbody>' +
      lista.map(x => '<tr class="clic" data-cambio="' + esc(x.id) + '"><td>' + esc(U.fechaCorta(x.creado_en)) + '</td>' +
        (esAdmin() ? '<td>' + esc(nom(x.creado_por)) + '</td>' : '') +
        '<td>' + esc(ACCION[x.accion] || x.accion) + '</td><td><b>' + esc(x.resumen) + '</b>' +
        (x.estado === 'RECHAZADO' && x.motivo_rechazo ? '<span class="sub txt-rojo">Motivo: ' + esc(x.motivo_rechazo) + '</span>' : '') + '</td>' +
        '<td>' + etqEstado(x.estado) + '</td><td class="acc"><button type="button" class="btn btn-chico ' + (esAdmin() ? 'btn-principal' : 'btn-borde') +
        '" data-cambio="' + esc(x.id) + '">' + (esAdmin() ? 'Revisar' : 'Ver') + '</button></td></tr>').join('') + '</tbody></table></div></div>';
    cont.onclick = ev => {
      const b = ev.target.closest('[data-cambio]');
      if (!b) return;
      ev.stopPropagation();
      const x = lista.find(y => mismo(y.id, b.dataset.cambio));
      if (x) ver(x);
    };
  }

  // ============================================================
  //  REVISAR: antes / ahora / propuesto → aprobar, rechazar o cancelar
  // ============================================================
  async function ver(cambio) {
    const c = await Catalogo.cargar();
    const nom = await nombres();
    const d = leer(cambio);
    const regs = d.registros || [];
    const prod = regs.find(r => r.tabla === 'PRODUCTOS');
    const imgs = regs.filter(r => r.tabla === 'PRODUCTO_IMAGENES');
    const actual = c.porId.get(String(cambio.registro_id)) || null;
    const nuevo = cambio.accion === 'CREAR';
    const campos = prod ? Object.keys(prod.fila).filter(k => CAMPOS[k]) : [];
    const filas = campos.map(k => {
      const antes = d.antes && Object.prototype.hasOwnProperty.call(d.antes, k) ? d.antes[k] : '';
      const ahora = actual ? actual[k] : '';
      const cambioIntermedio = !nuevo && String(antes == null ? '' : antes) !== String(ahora == null ? '' : ahora);
      return '<tr><td><b>' + esc(CAMPOS[k]) + '</b></td>' +
        (nuevo ? '' : '<td>' + esc(mostrar(c, k, antes)) + '</td><td' + (cambioIntermedio ? ' class="ed-aviso" title="Cambió después de que el editor lo envió"' : '') + '>' +
          esc(mostrar(c, k, ahora)) + (cambioIntermedio ? ' ⚠' : '') + '</td>') +
        '<td class="ed-nuevo">' + esc(mostrar(c, k, prod.fila[k])) + '</td></tr>';
    }).join('');
    const imgTxt = imgs.length ? '<p class="nota">Imágenes extra: ' + imgs.map(r => r.fila.estado === 'INACTIVO' ? 'se quita una imagen' : esc(r.fila.url || '(cambia el orden)')).join(' · ') + '</p>' : '';
    const pend = cambio.estado === 'PENDIENTE';
    const html = '<div class="tiles"><div class="tarjeta tile"><span>Tipo</span><b class="cifra chica">' + esc(ACCION[cambio.accion] || cambio.accion) + '</b></div>' +
      '<div class="tarjeta tile"><span>Propuesto por</span><b class="cifra chica">' + esc(nom(cambio.creado_por) || '—') + '</b></div>' +
      '<div class="tarjeta tile"><span>Estado</span><b class="cifra chica">' + etqEstado(cambio.estado) + '</b></div></div>' +
      (cambio.estado === 'RECHAZADO' ? '<div class="msg msg-error">Rechazado por ' + esc(nom(cambio.revisado_por)) + ': ' + esc(cambio.motivo_rechazo || '') + '</div>' : '') +
      (cambio.estado === 'APROBADO' ? '<div class="msg msg-ok">Aprobado por ' + esc(nom(cambio.revisado_por)) + ' el ' + esc(U.fechaCorta(cambio.revisado_en)) + '.</div>' : '') +
      (!nuevo && !actual ? '<div class="msg msg-error">El producto ya no existe en este equipo. Sincronice e intente de nuevo.</div>' : '') +
      '<div class="tabla-env"><table class="tabla compacta ed-dif"><thead><tr><th>Campo</th>' + (nuevo ? '' : '<th>Cuando lo envió</th><th>Ahora en el catálogo</th>') +
      '<th>Propuesto</th></tr></thead><tbody>' + (filas || '<tr><td colspan="4">Sin cambios de datos.</td></tr>') + '</tbody></table></div>' + imgTxt +
      (pend && esAdmin() ? '<div class="campo" style="margin-top:10px"><label for="edMotivo">Motivo (solo si lo rechaza)</label>' +
        '<input class="entrada" id="edMotivo" maxlength="200" placeholder="Ej. El código de barras está mal"></div>' : '') +
      '<div class="f-msg"></div>';
    const botones = [{ t: 'Cerrar' }];
    if (pend && esAdmin()) {
      botones.push({ t: 'Rechazar', clase: 'btn-peligro', accion: m => rechazar(m, cambio) });
      botones.push({ t: 'Aprobar y guardar', clase: 'btn-principal', accion: m => aprobar(m, cambio, regs, c) });
    } else if (pend && mismo(cambio.creado_por, Sesion.actual.usuario_id)) {
      botones.push({ t: 'Cancelar el envío', clase: 'btn-peligro', accion: async () => {
        if (!(await App.confirmar('Cancelar el cambio', 'El cambio «' + cambio.resumen + '» ya no se enviará a aprobación.', 'Cancelar el envío', 'btn-peligro'))) return false;
        await Datos.guardar('CAMBIOS_CATALOGO', { id: cambio.id, estado: 'CANCELADO' });
        App.aviso('Cambio cancelado', 'ok');
        await App.refrescarContexto();
        return true;
      } });
    }
    const f = App.modal({ titulo: (ACCION[cambio.accion] || 'Cambio') + ' · ' + cambio.resumen, html: html, botones: botones });
    $('.modal', f).classList.add('ancho');
  }

  const msg = (m, t) => { const x = $('.f-msg', m); if (x) x.innerHTML = '<div class="msg msg-error">' + esc(t) + '</div>'; return false; };

  async function rechazar(m, cambio) {
    const motivo = txt($('#edMotivo', m).value);
    if (!motivo) { $('#edMotivo', m).focus(); return msg(m, 'Escriba el motivo del rechazo (el editor lo verá).'); }
    await Datos.guardar('CAMBIOS_CATALOGO', { id: cambio.id, estado: 'RECHAZADO', motivo_rechazo: motivo });
    App.aviso('Cambio rechazado', 'ok');
    await App.refrescarContexto();
    return true;
  }

  async function aprobar(m, cambio, regs, c) {
    try {
      const prod = regs.find(r => r.tabla === 'PRODUCTOS');
      if (!prod) return msg(m, 'El cambio no tiene datos del producto.');
      const id = String(prod.fila.id);
      const nuevo = cambio.accion === 'CREAR';
      if (nuevo && c.porId.has(id)) return msg(m, 'Este producto ya fue creado (¿se aprobó dos veces?). Rechácelo.');
      if (!nuevo && !c.porId.has(id)) return msg(m, 'El producto no está en este equipo. Sincronice e intente de nuevo.');
      // Códigos únicos: el código interno y los códigos de barras no pueden ser de otro producto
      const final = Object.assign({}, nuevo ? {} : c.porId.get(id), prod.fila);
      const claves = [['codigo', final.codigo], ['codigo_barras_unidad', final.codigo_barras_unidad], ['codigo_barras_paquete', final.codigo_barras_paquete],
        ['codigo_barras_caja', final.codigo_barras_caja]].filter(x => txt(x[1]));
      for (const [col, v] of claves) {
        const k = codigoClave(v);
        const otro = c.productos.find(p => !mismo(p.id, id) && [p.codigo, p.codigo_barras_unidad, p.codigo_barras_paquete, p.codigo_barras_caja].some(z => z && codigoClave(z) === k));
        if (otro) return msg(m, (CAMPOS[col] || col) + ' ' + v + ' ya es de «' + otro.nombre + '». Rechace el cambio o corríjalo en el catálogo.');
      }
      const registros = regs.map(r => {
        const fila = Object.assign({}, r.fila);
        if (nuevo && r.tabla === 'PRODUCTOS') fila.creado_por = cambio.creado_por;   // queda como creado por el editor
        return { tabla: r.tabla, fila: fila };
      }).concat([{ tabla: 'CAMBIOS_CATALOGO', fila: { id: cambio.id, estado: 'APROBADO' } }]);
      await Datos.guardarVarios(registros);
      App.aviso('Cambio aprobado: «' + cambio.resumen + '» ya está en el catálogo', 'ok', 6);
      await App.refrescarContexto();
      return true;
    } catch (e) {
      console.error(e);
      return msg(m, e.message || String(e));
    }
  }

  async function pendientes() {
    if (!esAdmin()) return 0;
    return (await Datos.listar('CAMBIOS_CATALOGO', x => x.estado === 'PENDIENTE')).length;
  }

  window.F7Editor = { proponer: proponer, panel: panel, ver: ver, pendientes: pendientes };
})();
