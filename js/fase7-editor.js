/**
 * ============================================================
 *  FASE 7.11: ROL EDITOR — CAMBIOS DEL CATÁLOGO CON APROBACIÓN
 * ============================================================
 *  El EDITOR crea y modifica productos del catálogo general (todos los campos,
 *  códigos de barras, imágenes). Lo que guarda NO cambia el catálogo: se guarda
 *  como propuesta en CAMBIOS_CATALOGO (estado PENDIENTE).
 *  Un ADMINISTRADOR o el ADMIN_GENERAL la revisa (antes / ahora / propuesto)
 *  y la APRUEBA (se guardan los productos) o la RECHAZA con motivo.
 *  7.11.1: la revisión muestra el producto ANTES y DESPUÉS lado a lado (con foto y marca),
 *  resalta los campos cambiados y, en nombre / descripción / características, las palabras
 *  quitadas (rojo tachado) y agregadas (verde). El panel dice qué campos cambia cada propuesta.
 *  El editor puede CANCELAR una propuesta suya mientras esté pendiente.
 *  7.11.2: las fotos que sube el editor quedan en IMAGENES/PRODUCTOS/PENDIENTES (no cambian la foto
 *  del producto). Al APROBAR pasan a su nombre definitivo (CODIGO.png); al RECHAZAR o CANCELAR van a
 *  la papelera de Drive (servidor 2.22.1, acción "imagenesPendientes").
 *
 *  F7Editor.proponer({ accion: 'CREAR'|'EDITAR'|'ESTADO', registro_id, resumen, registros: [{ tabla, fila }] })
 *  F7Editor.panel(contenedor)   → panel en Catálogo general (7.11.3: el editor ve sus 3 últimos cambios;
 *                                 el administrador hasta 5 por aprobar; el resto en el historial)
 *  F7Editor.historial()         → todos los cambios con filtros: fechas, estado (en espera, aprobados,
 *                                 rechazados, cancelados), editor (solo administradores) y producto
 *  F7Editor.ver(cambio)         → ventana de revisión
 *  F7Editor.pendientes()        → cantidad por aprobar (para Inicio)
 *  7.11.4: el EDITOR no crea marcas ni categorías ni exporta a Excel (botones ocultos, clic bloqueado
 *  y servidor 2.22.2). Un producto nuevo del editor solo existe como propuesta hasta que se aprueba
 *  (el servidor no le deja escribir en PRODUCTOS).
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
    caja_prof_cm: 'Caja profundidad (cm)', peso_caja_kg: 'Peso de la caja (kg)', descripcion: 'Descripción', caracteristicas: 'Características', ficha_tecnica_url: 'Ficha técnica',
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

  /** Fase 7.11.1: "Cambia: Nombre, Marca y 2 más" debajo del producto en el panel. */
  function textoCambios(x) {
    if (x.accion === 'CREAR') return '';
    const ks = camposCambiados(leer(x), x.accion).map(k => CAMPOS[k]);
    if (!ks.length) return '';
    return '<span class="sub ed-cambia">Cambia: ' + esc(ks.slice(0, 3).join(', ') + (ks.length > 3 ? ' y ' + (ks.length - 3) + ' más' : '')) + '</span>';
  }

  // ============================================================
  //  PANEL en Catálogo general
  // ============================================================
  async function panel(cont) {
    marcarRol();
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
    // 7.11.3: el editor ve solo sus 3 últimos (el resto en "Ver todos mis cambios"); el administrador hasta 5 por aprobar
    const propios = esAdmin() ? [] : todos.filter(x => mismo(x.creado_por, yo));
    if (esAdmin() && !lista.length) {   // nada por aprobar: solo el acceso al historial (si hay cambios)
      cont.innerHTML = todos.length ? '<div class="ed-panel-mini"><button type="button" class="btn btn-borde btn-chico" data-ed-historial>' + ico('book') +
        'Historial de cambios del editor</button></div>' : '';
      cont.onclick = ev => { if (ev.target.closest('[data-ed-historial]')) { ev.stopPropagation(); historial(); } };
      return;
    }
    if (!esAdmin() && !propios.length) { cont.innerHTML = ''; return; }
    const max = esAdmin() ? 5 : 3;
    const visibles = esAdmin() ? lista.slice(0, max) : propios.slice(0, max);
    const titulo = esAdmin() ? 'Cambios del catálogo por aprobar (' + lista.length + ')' : 'Mis cambios enviados';
    const enEspera = propios.filter(x => x.estado === 'PENDIENTE').length;
    const btnTodos = esAdmin()
      ? '<button type="button" class="btn btn-borde btn-chico" data-ed-historial>' + ico('book') + (lista.length > max ? 'Ver los ' + lista.length + ' por aprobar' : 'Historial de cambios') + '</button>'
      : '<button type="button" class="btn btn-borde btn-chico" data-ed-historial>' + ico('book') + 'Ver todos mis cambios (' + propios.length + ')</button>';
    cont.innerHTML = '<div class="tarjeta pa-panel ed-panel" style="margin-bottom:14px"><div class="ed-panel-cab"><h3>' + ico('book') + esc(titulo) + '</h3>' + btnTodos + '</div>' +
      (esAdmin() ? '<p class="nota" style="margin:0 0 8px">Los propone el <b>Editor del catálogo</b>. Revise cada uno y apruébelo o rechácelo.</p>'
        : '<p class="nota" style="margin:0 0 8px">Últimos ' + visibles.length + ' de ' + propios.length + (enEspera ? ' · <b>' + enEspera + ' en espera de aprobación</b>' : '') + '</p>') +
      tablaCambios(visibles, nom, esAdmin()) + '</div>';
    cont.onclick = ev => {
      if (ev.target.closest('[data-ed-historial]')) { ev.stopPropagation(); historial(); return; }
      const b = ev.target.closest('[data-cambio]');
      if (!b) return;
      ev.stopPropagation();
      const x = todos.find(y => mismo(y.id, b.dataset.cambio));
      if (x) ver(x);
    };
  }

  /** Tabla de cambios (panel e historial). */
  function tablaCambios(lista, nom, conEditor, conRevision) {
    if (!lista.length) return '<p class="vacio-txt" style="margin:10px 0">No hay cambios con esos filtros.</p>';
    return '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Fecha</th>' + (conEditor ? '<th>Editor</th>' : '') +
      '<th>Tipo</th><th>Producto</th><th>Estado</th>' + (conRevision ? '<th>Revisado</th>' : '') + '<th></th></tr></thead><tbody>' +
      lista.map(x => '<tr class="clic" data-cambio="' + esc(x.id) + '"><td>' + esc(U.fechaCorta(x.creado_en)) + '</td>' +
        (conEditor ? '<td>' + esc(nom(x.creado_por)) + '</td>' : '') +
        '<td>' + esc(ACCION[x.accion] || x.accion) + '</td><td><b>' + esc(x.resumen) + '</b>' + textoCambios(x) +
        (x.estado === 'RECHAZADO' && x.motivo_rechazo ? '<span class="sub txt-rojo">Motivo: ' + esc(x.motivo_rechazo) + '</span>' : '') + '</td>' +
        '<td>' + etqEstado(x.estado) + '</td>' +
        (conRevision ? '<td>' + (x.revisado_en ? esc(U.fechaCorta(x.revisado_en)) + '<span class="sub">' + esc(nom(x.revisado_por)) + '</span>' : '—') + '</td>' : '') +
        '<td class="acc"><button type="button" class="btn btn-chico ' + (esAdmin() && x.estado === 'PENDIENTE' ? 'btn-principal' : 'btn-borde') +
        '" data-cambio="' + esc(x.id) + '">' + (esAdmin() && x.estado === 'PENDIENTE' ? 'Revisar' : 'Ver') + '</button></td></tr>').join('') + '</tbody></table></div>';
  }

  // ============================================================
  //  7.11.3: HISTORIAL — todos los cambios con filtros (fechas, estado, editor)
  // ============================================================
  const diaLocal = iso => String(iso || '').slice(0, 10);   // las fechas se guardan con hora de Bolivia (…-04:00)
  const hoyTxt = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const menosDias = (txtFecha, n) => { const d = new Date(txtFecha + 'T12:00:00'); d.setDate(d.getDate() - n); return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  async function historial() {
    const nom = await nombres();
    const yo = Sesion.actual.usuario_id;
    const admin = esAdmin();
    const base = (await Datos.listar('CAMBIOS_CATALOGO')).filter(x => admin || mismo(x.creado_por, yo))
      .sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)));
    const editores = admin ? Array.from(new Set(base.map(x => String(x.creado_por)))).map(id => [id, nom(id) || id]).sort((a, b) => a[1].localeCompare(b[1], 'es')) : [];
    const hoy = hoyTxt();
    const estados = [['', 'Todos'], ['PENDIENTE', 'En espera'], ['APROBADO', 'Aprobados'], ['RECHAZADO', 'Rechazados'], ['CANCELADO', 'Cancelados']];
    const html = '<div class="ed-filtros">' +
      '<label>Desde<input type="date" class="entrada" id="edDesde" value="' + menosDias(hoy, 30) + '" max="' + hoy + '"></label>' +
      '<label>Hasta<input type="date" class="entrada" id="edHasta" value="' + hoy + '" max="' + hoy + '"></label>' +
      '<label>Rango<select class="entrada" id="edRango"><option value="30">Últimos 30 días</option><option value="7">Últimos 7 días</option>' +
        '<option value="90">Últimos 3 meses</option><option value="365">Último año</option><option value="todo">Todo</option><option value="">Elegir fechas</option></select></label>' +
      (admin ? '<label>Editor<select class="entrada" id="edEditor"><option value="">Todos</option>' +
        editores.map(e => '<option value="' + esc(e[0]) + '">' + esc(e[1]) + '</option>').join('') + '</select></label>' : '') +
      '<label class="ed-buscar">Producto<input type="search" class="entrada" id="edBuscar" placeholder="Código o nombre"></label></div>' +
      '<div class="ed-chips" id="edChips"></div><div id="edLista"></div>';
    const f = App.modal({ titulo: admin ? 'Historial de cambios del catálogo' : 'Mis cambios del catálogo', html: html, botones: [{ t: 'Cerrar' }] });
    $('.modal', f).classList.add('ancho');
    let estado = admin ? 'PENDIENTE' : '';
    const dibujar = () => {
      const desde = $('#edDesde', f).value, hasta = $('#edHasta', f).value;
      const editor = admin ? $('#edEditor', f).value : '';
      const q = txt($('#edBuscar', f).value).toLowerCase();
      // Lo filtrado por fechas, editor y texto (los números de cada estado salen de aquí)
      const enRango = base.filter(x => (!desde || diaLocal(x.creado_en) >= desde) && (!hasta || diaLocal(x.creado_en) <= hasta) &&
        (!editor || mismo(x.creado_por, editor)) && (!q || String(x.resumen || '').toLowerCase().indexOf(q) >= 0));
      const cuenta = e => enRango.filter(x => !e || x.estado === e).length;
      $('#edChips', f).innerHTML = estados.map(([e, t]) => '<button type="button" class="ed-chip' + (e === estado ? ' activo' : '') + (e ? ' ed-chip-' + e.toLowerCase() : '') +
        '" data-estado="' + e + '">' + esc(t) + ' <b>' + cuenta(e) + '</b></button>').join('');
      const lista = enRango.filter(x => !estado || x.estado === estado);
      $('#edLista', f).innerHTML = tablaCambios(lista.slice(0, 300), nom, admin, true) +
        (lista.length > 300 ? '<p class="nota">Se muestran los 300 más recientes. Acorte el rango de fechas para ver los anteriores.</p>' : '');
    };
    $('#edRango', f).onchange = () => {
      const v = $('#edRango', f).value;
      if (v === 'todo') { $('#edDesde', f).value = ''; $('#edHasta', f).value = hoy; }
      else if (v) { $('#edDesde', f).value = menosDias(hoy, Number(v)); $('#edHasta', f).value = hoy; }
      dibujar();
    };
    ['#edDesde', '#edHasta'].forEach(id => { $(id, f).onchange = () => { $('#edRango', f).value = ''; dibujar(); }; });
    if (admin) $('#edEditor', f).onchange = dibujar;
    $('#edBuscar', f).oninput = dibujar;
    f.addEventListener('click', ev => {
      const chip = ev.target.closest('[data-estado]');
      if (chip) { estado = chip.dataset.estado; dibujar(); return; }
      const b = ev.target.closest('[data-cambio]');
      if (!b) return;
      const x = base.find(y => mismo(y.id, b.dataset.cambio));
      if (x) ver(x);
    });
    dibujar();
  }

  // ============================================================
  //  Fase 7.11.1: COMPARAR antes / después (resaltado)
  // ============================================================
  const vacio = v => v == null ? '' : String(v);
  const igual = (a, b) => vacio(a).trim() === vacio(b).trim();
  // Campos de la ficha (tarjeta del producto). Los textos largos van solo en el detalle.
  const FICHA = ['codigo', 'unidad', 'categoria_id', 'usos', 'codigo_barras_unidad', 'codigo_barras_paquete', 'codigo_barras_caja',
    'unidades_por_paquete', 'unidades_por_caja', 'caja_ancho_cm', 'caja_alto_cm', 'caja_prof_cm', 'peso_caja_kg', 'estado'];
  const LARGOS = ['nombre', 'descripcion', 'caracteristicas'];   // se resaltan palabra por palabra

  /** Diferencia palabra por palabra: devuelve [htmlAntes, htmlDespues] con <del> / <ins>. */
  function difPalabras(a, b) {
    const A = vacio(a).split(/(\s+)/).filter(x => x !== ''), B = vacio(b).split(/(\s+)/).filter(x => x !== '');
    if (A.length * B.length > 60000) return ['<del>' + esc(a) + '</del>', '<ins>' + esc(b) + '</ins>'];   // texto enorme: todo marcado
    const L = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
    let i = 0, j = 0, ha = '', hb = '';
    const marca = (tag, s) => /^\s+$/.test(s) ? esc(s) : '<' + tag + '>' + esc(s) + '</' + tag + '>';
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { ha += esc(A[i]); hb += esc(B[j]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) ha += marca('del', A[i++]);
      else hb += marca('ins', B[j++]);
    }
    while (i < A.length) ha += marca('del', A[i++]);
    while (j < B.length) hb += marca('ins', B[j++]);
    return [ha, hb];
  }

  /** Tarjeta del producto (como se ve en el catálogo). marcar = campos cambiados; lado = 'antes' | 'despues'. */
  function fichaProducto(c, p, marcar, lado, titulo) {
    const cl = k => marcar.has(k) ? ' class="ed-cambio ed-' + lado + '"' : '';
    const img = Catalogo.imagen(p, c);
    const filas = FICHA.filter(k => !k.startsWith('caja_')).map(k => {
      const v = mostrar(c, k, p[k]);
      if (v === '—' && !marcar.has(k)) return '';
      return '<div' + cl(k) + '><span>' + esc(CAMPOS[k]) + '</span><b>' + esc(v) + '</b></div>';
    }).join('');
    const med = ['caja_ancho_cm', 'caja_alto_cm', 'caja_prof_cm'];
    const medTxt = med.map(k => vacio(p[k]) || '—').join(' × ');
    const medMarca = med.some(k => marcar.has(k));
    const medidas = medTxt !== '— × — × —' || medMarca ?
      '<div' + (medMarca ? ' class="ed-cambio ed-' + lado + '"' : '') + '><span>Caja (cm)</span><b>' + esc(medTxt) + '</b></div>' : '';
    return '<div class="ed-ficha ed-ficha-' + lado + '"><div class="ed-ficha-tit">' + esc(titulo) + '</div>' +
      '<div class="ed-ficha-cab"><img' + (marcar.has('imagen_principal_url') ? ' class="ed-img-cambio"' : '') + ' src="' + esc(img) +
      '" alt="" onerror="this.onerror=null;this.src=\'' + esc(Catalogo.SIN_IMAGEN) + '\'">' +
      '<div><b' + cl('nombre') + '>' + esc(vacio(p.nombre) || '—') + '</b>' +
      '<div class="ed-ficha-marca' + (marcar.has('marca_id') ? ' ed-cambio ed-' + lado : '') + '">' +
      (c.nombreMarca(p.marca_id) ? '<span class="bp-marca">' + esc(c.nombreMarca(p.marca_id)) + '</span>' : '<span class="sub">Sin marca</span>') + '</div></div></div>' +
      '<div class="ed-ficha-datos">' + filas + medidas + '</div></div>';
  }

  /** Campos del producto que el editor cambió (o todos los que envió si es nuevo). */
  function camposCambiados(d, accion) {
    const prod = (d.registros || []).find(r => r.tabla === 'PRODUCTOS');
    if (!prod) return [];
    const ks = Object.keys(prod.fila).filter(k => CAMPOS[k]);
    if (accion === 'CREAR') return ks.filter(k => vacio(prod.fila[k]).trim() !== '');
    return ks.filter(k => !igual(d.antes && d.antes[k], prod.fila[k]));
  }

  // ============================================================
  //  REVISAR: antes / después resaltado → aprobar, rechazar o cancelar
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
    const antesObj = Object.assign({}, actual || {}, d.antes || {});
    const despuesObj = Object.assign({}, nuevo ? {} : antesObj, prod ? prod.fila : {});
    const cambiados = camposCambiados(d, cambio.accion);
    const marcar = new Set(nuevo ? [] : cambiados);
    // ¿Alguien cambió el catálogo después de que el editor lo envió?
    const intermedios = nuevo || !actual || !prod ? [] : Object.keys(prod.fila).filter(k => CAMPOS[k] && d.antes &&
      Object.prototype.hasOwnProperty.call(d.antes, k) && !igual(d.antes[k], actual[k]));

    // Detalle campo por campo: primero lo que cambió; "Mostrar también…" agrega el resto
    const todos = prod ? Object.keys(prod.fila).filter(k => CAMPOS[k]) : [];
    const fila = (k, cambio2) => {
      const a = d.antes ? d.antes[k] : '', b = prod.fila[k];
      let ha, hb;
      if (cambio2 && LARGOS.indexOf(k) >= 0 && !nuevo) [ha, hb] = difPalabras(a, b);
      else { ha = esc(mostrar(c, k, a)); hb = esc(mostrar(c, k, b)); }
      const aviso = intermedios.indexOf(k) >= 0 ?
        '<span class="ed-ahora">⚠ Ahora en el catálogo: ' + esc(mostrar(c, k, actual[k])) + '</span>' : '';
      const m = cambio2 && !nuevo;
      return '<tr class="' + (cambio2 ? 'ed-fila-cambio' : 'ed-fila-igual') + '"><td><b>' + esc(CAMPOS[k]) + '</b></td>' +
        (nuevo ? '' : '<td class="ed-txt' + (m ? ' ed-antes' : '') + '">' + ha + '</td>') +
        '<td class="ed-txt' + (m ? ' ed-despues' : '') + '">' + hb + aviso + '</td></tr>';
    };
    const filasCambio = cambiados.map(k => fila(k, true)).join('');
    const filasIguales = nuevo ? '' : todos.filter(k => cambiados.indexOf(k) < 0).map(k => fila(k, false)).join('');
    const imgTxt = imgs.length ? '<p class="nota">Imágenes extra: ' + imgs.map(r => r.fila.estado === 'INACTIVO' ? 'se quita una imagen' : esc(r.fila.url || '(cambia el orden)')).join(' · ') + '</p>' : '';
    const pend = cambio.estado === 'PENDIENTE';
    const resumenCambios = nuevo ? 'Producto nuevo' : (cambiados.length ? cambiados.length + ' campo' + (cambiados.length === 1 ? '' : 's') : 'Ninguno');
    const html = '<div class="tiles ed-tiles"><div class="tarjeta tile"><span>Tipo</span><b class="cifra chica">' + esc(ACCION[cambio.accion] || cambio.accion) + '</b></div>' +
      '<div class="tarjeta tile"><span>Propuesto por</span><b class="cifra chica">' + esc(nom(cambio.creado_por) || '—') + '</b></div>' +
      '<div class="tarjeta tile"><span>Cambios</span><b class="cifra chica">' + esc(resumenCambios) + '</b></div>' +
      '<div class="tarjeta tile"><span>Estado</span><b class="cifra chica">' + etqEstado(cambio.estado) + '</b></div></div>' +
      (cambio.estado === 'RECHAZADO' ? '<div class="msg msg-error">Rechazado por ' + esc(nom(cambio.revisado_por)) + ': ' + esc(cambio.motivo_rechazo || '') + '</div>' : '') +
      (cambio.estado === 'APROBADO' ? '<div class="msg msg-ok">Aprobado por ' + esc(nom(cambio.revisado_por)) + ' el ' + esc(U.fechaCorta(cambio.revisado_en)) + '.</div>' : '') +
      (!nuevo && !actual ? '<div class="msg msg-error">El producto ya no existe en este equipo. Sincronice e intente de nuevo.</div>' : '') +
      (intermedios.length && pend ? '<div class="msg msg-aviso">⚠ Después de que el editor envió este cambio, alguien modificó en el catálogo: <b>' +
        esc(intermedios.map(k => CAMPOS[k]).join(', ')) + '</b>. Si lo aprueba, se reemplaza por lo propuesto.</div>' : '') +
      // Vista del producto: antes | después (o solo el nuevo)
      (prod ? '<div class="ed-fichas' + (nuevo ? ' solo' : '') + '">' +
        (nuevo ? fichaProducto(c, despuesObj, new Set(), 'despues', 'Producto nuevo (así se verá)') :
          fichaProducto(c, antesObj, marcar, 'antes', 'Antes') + '<div class="ed-flecha" aria-hidden="true">→</div>' +
          fichaProducto(c, despuesObj, marcar, 'despues', 'Después (propuesto)')) + '</div>' : '') +
      (!nuevo ? '<p class="nota ed-leyenda"><span class="ed-ley ed-antes">Así estaba</span> <span class="ed-ley ed-despues">Así queda</span> ' +
        'Lo resaltado es lo que cambió el editor.</p>' : '') +
      // Detalle
      '<div class="ed-det-cab"><h4>' + (nuevo ? 'Datos del producto' : 'Lo que cambió') + '</h4>' +
      (filasIguales ? '<label class="check"><input type="checkbox" id="edTodos"> Mostrar también los campos sin cambios</label>' : '') + '</div>' +
      '<div class="tabla-env"><table class="tabla compacta ed-dif"><thead><tr><th>Campo</th>' + (nuevo ? '<th>Valor</th>' : '<th>Antes</th><th>Después</th>') +
      '</tr></thead><tbody>' + (filasCambio || '<tr><td colspan="3">Sin cambios de datos.</td></tr>') + filasIguales + '</tbody></table></div>' + imgTxt +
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
        await descartarImagenes(cambio);
        App.aviso('Cambio cancelado', 'ok');
        await App.refrescarContexto();
        return true;
      } });
    }
    const f = App.modal({ titulo: (ACCION[cambio.accion] || 'Cambio') + ' · ' + cambio.resumen, html: html, botones: botones });
    $('.modal', f).classList.add('ancho');
    const chk = $('#edTodos', f);
    if (chk) chk.onchange = () => $('.ed-dif', f).classList.toggle('ver-todos', chk.checked);
  }

  // ---------- 7.11.2: fotos provisionales del editor ----------
  const PEND = 'IMAGENES/PRODUCTOS/PENDIENTES/';
  function rutasPendientes(regs) {
    const r = new Set();
    (regs || []).forEach(x => {
      const v = x.tabla === 'PRODUCTOS' ? x.fila.imagen_principal_url : x.tabla === 'PRODUCTO_IMAGENES' ? x.fila.url : '';
      if (v && String(v).indexOf(PEND) === 0) r.add(String(v));
    });
    return Array.from(r);
  }
  /** APROBAR → { rutaProvisional: rutaDefinitiva } · DESCARTAR → {} (necesita internet). */
  async function imagenesPendientes(accion, rutas) {
    if (!rutas.length) return {};
    if (!navigator.onLine || !Sesion.actual.token) throw new Error('sin internet');
    let r;
    try {
      r = await Api.llamar('imagenesPendientes', { accion: accion, rutas: rutas }, Sesion.actual.token, { segundos: 120 });
    } catch (e) {
      if (e.codigo === 'ACCION') throw new Error('el servidor no está actualizado (Api.gs 2.22.1)');
      throw e;
    }
    if (r.archivos && r.archivos.length) {
      await Sesion.local.guardarDelServidor({ ARCHIVOS: r.archivos }, false);
      window.dispatchEvent(new Event('datos-actualizados'));
    }
    return r.mapa || {};
  }
  /** Rechazo o cancelación: la foto provisional va a la papelera (si no hay internet, queda en PENDIENTES sin afectar al producto). */
  async function descartarImagenes(cambio) {
    try { await imagenesPendientes('DESCARTAR', rutasPendientes(leer(cambio).registros)); }
    catch (e) { console.warn('No se descartaron las fotos provisionales: ' + (e.message || e)); }
  }

  const msg = (m, t) => { const x = $('.f-msg', m); if (x) x.innerHTML = '<div class="msg msg-error">' + esc(t) + '</div>'; return false; };

  async function rechazar(m, cambio) {
    const motivo = txt($('#edMotivo', m).value);
    if (!motivo) { $('#edMotivo', m).focus(); return msg(m, 'Escriba el motivo del rechazo (el editor lo verá).'); }
    await Datos.guardar('CAMBIOS_CATALOGO', { id: cambio.id, estado: 'RECHAZADO', motivo_rechazo: motivo });
    await descartarImagenes(cambio);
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
      // 7.11.2: las fotos provisionales del editor pasan a su nombre definitivo (CODIGO.png)
      let mapa = {};
      const pendientes = rutasPendientes(regs);
      if (pendientes.length) {
        try {
          mapa = await imagenesPendientes('APROBAR', pendientes);
        } catch (e) {
          if (!(await App.confirmar('Foto nueva sin confirmar', 'No se pudo pasar la foto nueva a su nombre definitivo (' + (e.message || e) +
            '). El producto la mostrará igual con su nombre provisional. ¿Aprobar de todos modos?', 'Aprobar igual'))) return false;
        }
      }
      const registros = regs.map(r => {
        const fila = Object.assign({}, r.fila);
        if (r.tabla === 'PRODUCTOS' && mapa[fila.imagen_principal_url]) fila.imagen_principal_url = mapa[fila.imagen_principal_url];
        if (r.tabla === 'PRODUCTO_IMAGENES' && mapa[fila.url]) fila.url = mapa[fila.url];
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

  // ============================================================
  //  7.11.4: el EDITOR no crea marcas ni categorías ni exporta a Excel
  //  (se ocultan los botones y, por si acaso, se bloquea el clic). El servidor 2.22.2 también lo rechaza.
  // ============================================================
  const BLOQUEADOS = '[data-acc="categorias"], [data-acc="marcas"], [data-acc="exportar"], [data-nueva="MARCAS"], [data-nueva="CATEGORIAS"], [data-exportar], [data-acc="excel"]';
  const marcarRol = () => { if (document.body) document.body.classList.toggle('f7-rol-editor', esEditor()); };
  window.addEventListener('hashchange', marcarRol);
  window.addEventListener('load', marcarRol);
  document.addEventListener('click', ev => {
    marcarRol();
    if (!esEditor() || !ev.target.closest) return;
    const b = ev.target.closest(BLOQUEADOS);
    if (!b) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    App.aviso('El editor del catálogo no crea marcas ni categorías ni exporta a Excel. Pídaselo a un administrador.', 'info', 6);
  }, true);
  // Formulario de producto del editor: aviso junto a Marca / Categoría
  new MutationObserver(() => {
    if (!esEditor()) return;
    const sel = document.querySelector('#pMarca');
    if (!sel || sel.dataset.edNota) return;
    sel.dataset.edNota = '1';
    const campo = sel.closest('.campo') || sel.parentElement;
    if (campo) campo.insertAdjacentHTML('afterend', '<p class="nota ed-nota-marca">¿Falta la marca o la categoría? Pídale a un administrador que la cree y luego elíjala aquí.</p>');
  }).observe(document.documentElement, { childList: true, subtree: true });

  window.F7Editor = { proponer: proponer, panel: panel, ver: ver, historial: historial, pendientes: pendientes };
})();
