/**
 * ============================================================
 *  FASE 8 — PEDIDOS Y TRASPASOS (entre sucursales de la misma empresa)
 * ============================================================
 *  PEDIDO: una sucursal pide productos a otra (también a la Central / depósito).
 *   1. Quien pide (ADMINISTRADOR, ALMACEN, VENDEDOR, CAJERO) elige la sucursal que tiene los productos
 *      y el usuario que lo alistará (Almacén de esa sucursal o un administrador). Puede marcarlo URGENTE.
 *   2. El encargado recibe un aviso (círculo en su nombre: verde normal, rojo urgente, con sonido).
 *      Lo ACEPTA (o lo rechaza con motivo) y lo ENVÍA escribiendo lo que realmente manda.
 *      → El stock SALE de la sucursal origen al enviar (TRASPASO_SALIDA). El destino ve "En camino".
 *   3. Almacén o un administrador de la sucursal que pidió CONFIRMA LA RECEPCIÓN (lo que llegó de verdad,
 *      0 = no llegó, motivo y un mensaje para quien envió) → entra el stock (TRASPASO_ENTRADA).
 *   4. Si llegó distinto, el administrador decide por producto: devolver al origen o registrar como pérdida.
 *  TRASPASO DIRECTO (lo pedido por llamada): solo ADMINISTRADOR / ADMIN_GENERAL. Es inmediato: sale del
 *  origen y entra al destino al mismo tiempo. La sucursal origen recibe un aviso (lo marca como leído).
 *
 *  Pantallas: #/pedidos y #/traspasos. Además: aviso en el nombre del usuario (menú), "En camino" en
 *  Buscar producto y stock, panel "Logística" en Inicio y PDF (pedido / guía de traspaso, sin precios).
 *  Objeto global F8 (ver al final).
 * ============================================================
 */
(function () {
  'use strict';

  const R = App.ROLES;
  const AG = R.AG, ADM = R.ADM, ALM = R.ALM, VEN = R.VEN, CAJ = 'CAJERO';
  const esc = U.esc, ico = App.ico;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const X = F6.util;
  const txt = X.txt, num = X.num, n0 = X.n0, red = X.red, fmt = X.fmt, norm = X.norm, mismo = X.mismo, activo = X.activo,
    hoy = X.hoy, campo = X.campo, lista = X.lista, mensaje = X.mensaje, modalAncho = X.modalAncho, contenedor = X.contenedor,
    vacio = X.vacio, icoX = X.icoX;

  // ---------- Menú: pedidos también para el CAJERO; traspasos para Almacén y administradores ----------
  (function ajustarMenu() {
    const p = App.itemMenu('pedidos'), t = App.itemMenu('traspasos');
    if (p) [AG, ADM, ALM, VEN, CAJ].forEach(r => { if (p.roles.indexOf(r) < 0) p.roles.push(r); });
    if (t) t.roles = [AG, ADM, ALM];
  })();

  const ICO8 = {
    mas: 'M12 5v14M5 12h14',
    camion: 'M1 4h14v11H1zM15 8h4l3 3v4h-7zM5.5 18.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3M18.5 18.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3',
    check: 'M20 6L9 17l-5-5',
    flecha: 'M5 12h14M13 6l6 6-6 6',
    pdf: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6',
    campana: 'M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
    lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    usuario: 'M20 21a8 8 0 00-16 0M12 13a5 5 0 100-10 5 5 0 000 10'
  };
  const ic = n => ICO8[n] ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO8[n] + '"/></svg>' : icoX(n);

  // ============================================================
  //  UTILIDADES
  // ============================================================
  const rol = () => Sesion.actual && Sesion.actual.rol;
  const yo = () => Sesion.actual && Sesion.actual.usuario_id;
  const esAdmin = () => rol() === AG || rol() === ADM;
  /** Envía, recibe y atiende pedidos: ALMACEN, ADMINISTRADOR o ADMIN_GENERAL. */
  const rolAtiende = () => [AG, ADM, ALM].indexOf(rol()) >= 0;
  const anulado = x => !!x && x.estado === 'ANULADO';
  const fechaHora = iso => iso ? U.fechaCorta(iso) : '—';   // U.fechaCorta ya incluye la hora
  const fechaTxt = f => f ? String(f).slice(8, 10) + '/' + String(f).slice(5, 7) + '/' + String(f).slice(0, 4) : '—';
  const NOMBRE_PRES = { UNIDAD: 'Unidad', PAQUETE: 'Paquete', CAJA: 'Caja' };
  const unidadTxt = p => String((p && p.unidad) || 'u').toLowerCase();

  /** Mis sucursales (donde trabajo): AG todas; ADMINISTRADOR las de su empresa; los demás las asignadas. */
  async function misSucursales() {
    const a = await F6.alcance();
    return { a: a, ids: new Set(a.sucursales.map(s => String(s.id))) };
  }
  async function sucursalesPorId() {
    return new Map((await Datos.listar('SUCURSALES')).map(s => [String(s.id), s]));
  }
  async function nombresUsuarios() {
    const m = new Map((await Datos.listar('USUARIOS')).map(u => [String(u.id), u]));
    return id => { const u = m.get(String(id)); return u ? u.nombre : ''; };
  }
  const nomSucDe = mapa => id => { const s = mapa.get(String(id)); return s ? s.nombre + (s.es_central === 'SI' ? ' (Central)' : '') : '—'; };

  /** Usuarios que pueden alistar pedidos de una sucursal: Almacén de esa sucursal y administradores de la empresa. */
  async function encargadosDe(sucId, empresaId) {
    const asign = new Set((await Datos.listar('USUARIO_SUCURSALES', x => mismo(x.sucursal_id, sucId) && x.estado === 'ACTIVO')).map(x => String(x.usuario_id)));
    return (await Datos.listar('USUARIOS', u => u.estado === 'ACTIVO' &&
      ((u.rol === ALM && asign.has(String(u.id))) || (u.rol === ADM && mismo(u.empresa_id, empresaId)))))
      .sort((a, b) => (a.rol === ALM ? 0 : 1) - (b.rol === ALM ? 0 : 1) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  }
  const etiquetaRol = r => r === ALM ? 'Almacén' : r === ADM ? 'Administrador' : r === AG ? 'Admin. general' : r;

  async function lista2(nombre, def) {
    const l = (await Datos.lista(nombre)).map(x => [x.codigo, x.nombre]);
    return l.length ? l : def;
  }
  const MOTIVO_ENVIO_DEF = [['NO_HAY_FISICO', 'No hay físicamente'], ['DANADO', 'Dañado / no se puede enviar'], ['RESERVADO', 'Se necesita en esta sucursal'], ['OTRO', 'Otro']];
  const MOTIVO_RECEP_DEF = [['NO_LLEGO', 'No llegó'], ['LLEGO_MENOS', 'Llegó menos'], ['LLEGO_MAS', 'Llegó de más'], ['DANADO', 'Llegó dañado'], ['OTRO', 'Otro']];
  const nombreDe = (l, cod) => (l.find(x => x[0] === cod) || [cod, cod || ''])[1];

  async function pendientesDe(tabla) {
    const m = {};
    (await Sesion.local.salida()).filter(x => x.tabla === tabla).forEach(x => { m[x.clave] = x.estado; });
    return m;
  }
  const etiquetaEnvio = estado => !estado ? '' : estado === 'PENDIENTE'
    ? ' <span class="etiqueta amarilla" title="Se enviará al servidor al sincronizar">Por enviar</span>'
    : ' <a class="etiqueta roja" href="#/sincronizacion" title="El servidor no lo aceptó. Vea Sincronización">No aceptado</a>';

  // ---------- Estados ----------
  const EST_PED = { PENDIENTE: ['amarilla', 'Por atender'], ACEPTADO: ['naranja', 'Alistando'], ENVIADO: ['f8-azul', 'En camino'],
    RECIBIDO: ['verde', 'Recibido'], RECHAZADO: ['roja', 'Rechazado'], ANULADO: ['', 'Anulado'] };
  const EST_TRP = { EN_CAMINO: ['f8-azul', 'En camino'], RECIBIDO: ['verde', 'Recibido'], ANULADO: ['', 'Anulado'] };
  const etq = (m, e, extra) => { const x = m[e] || ['', e]; return '<span class="etiqueta ' + x[0] + '">' + esc(extra || x[1]) + '</span>'; };
  const etqUrgente = p => p.urgente === 'SI' ? ' <span class="etiqueta roja f8-urgente">URGENTE</span>' : '';
  /** "Atendido en parte" cuando se envió menos de lo pedido. */
  function atendidoEnParte(p, det) {
    if (['ENVIADO', 'RECIBIDO'].indexOf(p.estado) < 0) return false;
    return det.some(d => n0(d.cantidad_atendida) + 0.0001 < n0(d.cantidad_solicitada));
  }
  function etqPedido(p, det) {
    const parte = atendidoEnParte(p, det || []);
    if (p.estado === 'RECIBIDO' && parte) return etq(EST_PED, 'RECIBIDO', 'Recibido · atendido en parte');
    if (p.estado === 'ENVIADO' && parte) return etq(EST_PED, 'ENVIADO', 'En camino · en parte');
    return etq(EST_PED, p.estado);
  }
  function etqTraspaso(t) {
    let h = etq(EST_TRP, t.estado);
    if (t.tipo === 'DIRECTO') h += ' <span class="etiqueta morada">Directo</span>';
    if (t.diferencias === 'SI') h += t.diferencias_resueltas === 'SI' ? ' <span class="etiqueta">Diferencias resueltas</span>' : ' <span class="etiqueta roja">Con diferencias</span>';
    return h;
  }

  // ============================================================
  //  DATOS
  // ============================================================
  /** Pedidos, traspasos y sus líneas (solo de la empresa indicada; vacío = todas las visibles). */
  async function cargarLogistica(empresaId) {
    const deEmp = x => !empresaId || mismo(x.empresa_id, empresaId);
    const peds = (await Datos.listar('PEDIDOS', deEmp)).sort((a, b) => String(b.fecha || b.creado_en).localeCompare(String(a.fecha || a.creado_en)));
    const trps = (await Datos.listar('TRASPASOS', deEmp)).sort((a, b) => String(b.fecha_envio || b.creado_en).localeCompare(String(a.fecha_envio || a.creado_en)));
    const agrupar = (filas, k) => { const m = new Map(); filas.forEach(d => { const id = String(d[k]); if (!m.has(id)) m.set(id, []); m.get(id).push(d); });
      m.forEach(l => l.sort((a, b) => n0(a.orden) - n0(b.orden))); return m; };
    const pIds = new Set(peds.map(p => String(p.id))), tIds = new Set(trps.map(t => String(t.id)));
    const pedDet = agrupar(await Datos.listar('PEDIDOS_DETALLE', d => pIds.has(String(d.pedido_id))), 'pedido_id');
    const trpDet = agrupar(await Datos.listar('TRASPASOS_DETALLE', d => tIds.has(String(d.traspaso_id))), 'traspaso_id');
    return { peds: peds, trps: trps, pedDet: pedDet, trpDet: trpDet };
  }

  /** Mercadería EN CAMINO hacia una sucursal: Map producto_id → unidades (envíos no recibidos). */
  async function enCamino(sucId) {
    const m = new Map();
    const trps = new Set((await Datos.listar('TRASPASOS', t => t.estado === 'EN_CAMINO' && mismo(t.sucursal_destino_id, sucId))).map(t => String(t.id)));
    if (!trps.size) return m;
    (await Datos.listar('TRASPASOS_DETALLE', d => trps.has(String(d.traspaso_id))))
      .forEach(d => m.set(String(d.producto_id), red((m.get(String(d.producto_id)) || 0) + n0(d.cantidad_enviada), 3)));
    return m;
  }

  /** Productos asignados (activos) de una sucursal: Map producto_id → fila de PRODUCTOS_SUCURSAL. */
  async function asignadosDe(sucId) {
    return new Map((await Datos.listar('PRODUCTOS_SUCURSAL', x => mismo(x.sucursal_id, sucId) && activo(x))).map(x => [String(x.producto_id), x]));
  }

  // ============================================================
  //  AVISOS DEL USUARIO (círculo en su nombre, sonido, Inicio)
  // ============================================================
  const CLAVE_VISTOS = () => 'ferreteria_f8_vistos_' + yo();
  const leerVistos = () => { try { return new Set(JSON.parse(localStorage.getItem(CLAVE_VISTOS()) || '[]')); } catch (e) { return new Set(); } };
  const guardarVistos = s => { try { localStorage.setItem(CLAVE_VISTOS(), JSON.stringify(Array.from(s).slice(-300))); } catch (e) { /* sin almacenamiento */ } };

  /**
   * Avisos para el usuario actual:
   *  - ALISTAR: pedidos asignados a mí, por atender o alistando (rojo si es urgente).
   *  - ENVIADO: mis pedidos que ya fueron enviados (en camino).
   *  - RECHAZADO: mis pedidos rechazados (hasta que diga "Entendido").
   *  - DIRECTO: traspasos directos que sacaron stock de mi sucursal (Almacén / administradores; no a quien lo hizo).
   *  - OBSERVACION: lo que envié llegó con observaciones o diferencias (hasta marcarlo como leído).
   *  - DIFERENCIA: (administradores) traspasos con diferencias por resolver.
   */
  async function avisos() {
    if (!Sesion.actual || !Sesion.local) return [];
    const me = yo();
    const { ids } = await misSucursales();
    const nomSuc = nomSucDe(await sucursalesPorId());
    const vistos = leerVistos();
    const r = [];
    (await Datos.listar('PEDIDOS', p => !anulado(p))).forEach(p => {
      if (mismo(p.asignado_a, me) && (p.estado === 'PENDIENTE' || p.estado === 'ACEPTADO')) {
        r.push({ id: 'A' + p.id, tipo: 'ALISTAR', urgente: p.urgente === 'SI', pedido: p.id, pantalla: 'pedidos',
          texto: (p.estado === 'PENDIENTE' ? 'Pedido por atender: ' : 'Alistar y enviar: ') + p.numero + ' de ' + nomSuc(p.sucursal_solicita_id) });
      }
      if (mismo(p.creado_por, me) && p.estado === 'ENVIADO') {
        r.push({ id: 'E' + p.id, tipo: 'ENVIADO', pedido: p.id, pantalla: 'pedidos', texto: 'Su pedido ' + p.numero + ' fue enviado por ' + nomSuc(p.sucursal_atiende_id) + ': está en camino' });
      }
      if (mismo(p.creado_por, me) && p.estado === 'RECHAZADO' && !vistos.has('R' + p.id)) {
        r.push({ id: 'R' + p.id, tipo: 'RECHAZADO', pedido: p.id, pantalla: 'pedidos', descartable: true,
          texto: 'Su pedido ' + p.numero + ' fue rechazado' + (p.motivo_rechazo ? ': ' + p.motivo_rechazo : '') });
      }
    });
    if (rolAtiende()) {
      (await Datos.listar('TRASPASOS', t => !anulado(t))).forEach(t => {
        if (t.tipo === 'DIRECTO' && ids.has(String(t.sucursal_origen_id)) && !mismo(t.creado_por, me) && !t.aviso_leido_por) {
          r.push({ id: 'D' + t.id, tipo: 'DIRECTO', traspaso: t.id, pantalla: 'traspasos',
            texto: nomSuc(t.sucursal_destino_id) + ' registró el traspaso ' + t.numero + ' desde ' + nomSuc(t.sucursal_origen_id) });
        }
        if (t.tipo !== 'DIRECTO' && t.estado === 'RECIBIDO' && mismo(t.enviado_por, me) && (txt(t.obs_recepcion) || t.diferencias === 'SI') && !t.obs_leida_por) {
          r.push({ id: 'O' + t.id, tipo: 'OBSERVACION', traspaso: t.id, pantalla: 'traspasos',
            texto: 'El envío ' + t.numero + ' llegó ' + (t.diferencias === 'SI' ? 'con diferencias' : 'con una observación') + ' a ' + nomSuc(t.sucursal_destino_id) });
        }
        if (esAdmin() && t.diferencias === 'SI' && t.diferencias_resueltas !== 'SI' && t.estado === 'RECIBIDO') {
          r.push({ id: 'F' + t.id, tipo: 'DIFERENCIA', traspaso: t.id, pantalla: 'traspasos', texto: 'Resolver las diferencias del envío ' + t.numero });
        }
      });
    }
    return r.sort((a, b) => (b.urgente === true) - (a.urgente === true));
  }

  // ---------- Sonido (solo con la app abierta) ----------
  let audio = null;
  function sonar(urgente) {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      audio = audio || new C();
      if (audio.state === 'suspended') audio.resume();
      const notas = urgente ? [988, 740, 988, 740, 988] : [660, 880];
      const paso = urgente ? 0.16 : 0.2;
      const t0 = audio.currentTime + 0.05;
      notas.forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = urgente ? 'square' : 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * paso);
        g.gain.exponentialRampToValueAtTime(urgente ? 0.12 : 0.18, t0 + i * paso + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * paso + paso * 0.9);
        o.connect(g); g.connect(audio.destination);
        o.start(t0 + i * paso); o.stop(t0 + i * paso + paso);
      });
      if (navigator.vibrate) navigator.vibrate(urgente ? [200, 100, 200, 100, 200] : [150]);
    } catch (e) { /* el navegador no permite sonido todavía */ }
  }
  // El navegador solo deja sonar después de que el usuario tocó la pantalla: se "despierta" el audio al primer toque
  document.addEventListener('pointerdown', () => { try { const C = window.AudioContext || window.webkitAudioContext; if (C && !audio) audio = new C(); if (audio && audio.state === 'suspended') audio.resume(); } catch (e) { /* nada */ } }, { once: true, capture: true });

  // ---------- Círculo en el nombre y números en el menú ----------
  let sonados = null;            // avisos que ya sonaron en esta sesión
  let pintandoAvisos = false;
  async function pintarAvisos() {
    if (pintandoAvisos || !Sesion.actual || !document.querySelector('.menu')) return;
    pintandoAvisos = true;
    try {
      const l = await avisos();
      const urg = l.some(a => a.urgente);
      // 1) Avatar (menú lateral) y botón del menú (celular)
      const pon = (el, n, clase) => {
        if (!el) return;
        let b = el.querySelector('.f8-badge');
        if (!n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); el.appendChild(b); }
        b.className = 'f8-badge ' + clase;
        b.textContent = n > 99 ? '99+' : String(n);
        b.title = n + ' aviso(s) de pedidos y traspasos';
      };
      pon(document.querySelector('.menu .usuario .avatar'), l.length, urg ? 'rojo' : 'verde');
      pon(document.getElementById('bMenu'), l.length, urg ? 'rojo' : 'verde');
      // 2) Números en "Pedidos" y "Traspasos"
      const nPed = l.filter(a => a.pantalla === 'pedidos'), nTrp = l.filter(a => a.pantalla === 'traspasos');
      pon(document.querySelector('.menu a[data-id="pedidos"]'), nPed.length, nPed.some(a => a.urgente) ? 'rojo' : 'verde');
      pon(document.querySelector('.menu a[data-id="traspasos"]'), nTrp.length, 'verde');
      // 3) Sonido: avisos nuevos (una vez por sesión cada uno)
      if (sonados === null) {
        try { sonados = new Set(JSON.parse(sessionStorage.getItem('ferreteria_f8_sonados_' + yo()) || '[]')); } catch (e) { sonados = new Set(); }
      }
      const nuevos = l.filter(a => ['ALISTAR', 'ENVIADO', 'DIRECTO', 'RECHAZADO', 'OBSERVACION'].indexOf(a.tipo) >= 0 && !sonados.has(a.id));
      if (nuevos.length) {
        sonar(nuevos.some(a => a.urgente));
        nuevos.forEach(a => sonados.add(a.id));
        try { sessionStorage.setItem('ferreteria_f8_sonados_' + yo(), JSON.stringify(Array.from(sonados))); } catch (e) { /* nada */ }
        const u = nuevos.find(a => a.urgente) || nuevos[0];
        App.aviso((u.urgente ? '🔴 URGENTE · ' : '🔔 ') + u.texto + (nuevos.length > 1 ? ' (y ' + (nuevos.length - 1) + ' más)' : ''), u.urgente ? 'error' : 'info', 8);
      }
    } catch (e) { console.warn('Avisos de logística:', e); } finally { pintandoAvisos = false; }
  }
  const repintarAvisos = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(pintarAvisos, 300); }; })();
  window.addEventListener('datos-actualizados', repintarAvisos);
  window.addEventListener('pendientes-cambiaron', repintarAvisos);
  window.addEventListener('hashchange', repintarAvisos);

  // Mientras se está en Pedidos o Traspasos: sincronizar cada 60 s para ver lo nuevo pronto
  setInterval(async () => {
    if (!Sesion.actual || ['pedidos', 'traspasos'].indexOf(App.actual()) < 0) return;
    if (!navigator.onLine || !window.Sync || Sync.corriendo || document.querySelector('.modal-fondo')) return;
    try { await Sync.ejecutar(); } catch (e) { /* sin conexión: próxima vuelta */ }
  }, 60000);

  // ============================================================
  //  BUSCADOR DE PRODUCTOS DE UNA SUCURSAL (origen)
  // ============================================================
  /**
   * op: { sucursal: () => id origen, destino: () => id destino (opcional), alElegir(p) }
   * Solo muestra productos ASIGNADOS a la sucursal origen, con su stock (y el del destino).
   */
  function buscador(cont, op) {
    const id = 'f8b' + Math.random().toString(36).slice(2, 7);
    cont.innerHTML = '<div class="campo"><label for="' + id + '">Agregar producto <small class="suave">(de la sucursal que tiene los productos · código, código de barras o nombre)</small></label>' +
      '<input class="entrada" id="' + id + '" autocomplete="off" enterkeyhint="search" placeholder="Ej. martillo 16, stanley"><div class="bp-resultados"></div></div>';
    const i = $('input', cont), sug = $('.bp-resultados', cont);
    let cache = null, lista3 = [];
    const preparar = async () => {
      const o = op.sucursal(), d = op.destino ? op.destino() : '';
      if (cache && cache.o === o && cache.d === d) return cache;
      cache = { o: o, d: d, asig: await asignadosDe(o), st: await Catalogo.stocks(o), stD: d ? await Catalogo.stocks(d) : new Map(), cam: d ? await enCamino(d) : new Map() };
      return cache;
    };
    const pintar = async () => {
      const q = txt(i.value);
      if (!q) { sug.innerHTML = ''; lista3 = []; return; }
      const k = await preparar();
      const c = await Catalogo.cargar();
      const todos = await Catalogo.buscar(q, { ids: new Set(k.asig.keys()) });
      lista3 = todos.slice(0, 30);
      sug.innerHTML = lista3.length ? '<div class="bp-tarjetas">' + lista3.map(p => {
        const img = Catalogo.imagen(p, c), marca = c.nombreMarca(p.marca_id);
        const so = k.st.get(String(p.id)) || 0, sd = k.stD.get(String(p.id)) || 0, cm = k.cam.get(String(p.id)) || 0;
        return '<button type="button" class="bp-tarjeta" data-f8p="' + esc(p.id) + '">' +
          '<span class="bp-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
          '<span class="bp-info"><b>' + esc(p.nombre) + '</b><small><span class="mono">' + esc(p.codigo) + '</span>' + (marca ? ' <span class="bp-marca">' + esc(marca) + '</span>' : '') + '</small>' +
          '<small><span class="f8-st' + (so <= 0 ? ' cero' : '') + '">Allá: <b>' + fmt(so) + '</b></span>' +
          (op.destino ? ' · Aquí: <b>' + fmt(sd) + '</b>' + (cm ? ' · 🚚 ' + fmt(cm) : '') : '') + '</small></span><em>+</em></button>';
      }).join('') + '</div>' + (todos.length > lista3.length ? '<p class="nota" style="margin:4px 0 0">Se muestran 30 de ' + todos.length + '. Escriba más para afinar.</p>' : '')
        : '<p class="nota" style="margin:6px 0 0">Ningún producto de esa sucursal coincide. Solo se pueden pedir productos asignados a la sucursal que los tiene.</p>';
    };
    let t = null;
    i.oninput = () => { clearTimeout(t); t = setTimeout(pintar, 80); };
    i.onkeydown = async ev => {
      if (ev.key === 'Escape') { i.value = ''; sug.innerHTML = ''; return; }
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const k = await preparar();
      const r = await Catalogo.porCodigo(i.value);
      if (r && k.asig.has(String(r.producto.id))) { op.alElegir(r.producto, r.por === 'barras' ? r.presentacion : 'UNIDAD'); i.value = ''; sug.innerHTML = ''; return; }
      if (r) { App.aviso('«' + r.producto.nombre + '» no está asignado en la sucursal que tiene los productos.', 'error', 6); return; }
      if (lista3.length === 1) { op.alElegir(lista3[0], 'UNIDAD'); i.value = ''; sug.innerHTML = ''; }
    };
    sug.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-f8p]');
      if (!b) return;
      const c = await Catalogo.cargar();
      const p = c.porId.get(String(b.dataset.f8p));
      if (p) { op.alElegir(p, 'UNIDAD'); b.classList.add('agregado'); const em = $('em', b); if (em) em.textContent = '✓'; }
    });
    return { reiniciar: () => { cache = null; i.value = ''; sug.innerHTML = ''; }, foco: () => i.focus() };
  }

  /** Opciones de presentación: unidad / paquete de N / caja de N. */
  function opcionesPres(p) {
    const upp = n0(p.unidades_por_paquete), upc = n0(p.unidades_por_caja);
    return [['UNIDAD', p.unidad || 'Unidad']].concat(upp > 1 ? [['PAQUETE', 'Paquete de ' + fmt(upp)]] : [], upc > 1 ? [['CAJA', 'Caja de ' + fmt(upc)]] : []);
  }
  const textoPres = (p, pres, cant) => pres === 'CAJA' ? fmt(cant) + (n0(cant) === 1 ? ' caja de ' : ' cajas de ') + fmt(n0(p.unidades_por_caja)) :
    pres === 'PAQUETE' ? fmt(cant) + (n0(cant) === 1 ? ' paquete de ' : ' paquetes de ') + fmt(n0(p.unidades_por_paquete)) : fmt(cant) + ' ' + unidadTxt(p);

  // ============================================================
  //  PANTALLA: PEDIDOS
  // ============================================================
  const fPed = { empresaId: '', sucursalId: '', vista: 'TODOS', buscar: '', limite: 50 };
  const VISTAS_PED = [['ATENDER', 'Por atender (me piden)'], ['ALISTANDO', 'Alistando'], ['CAMINO', 'En camino (hacia mi sucursal)'],
    ['MIOS', 'Pedidos de mi sucursal'], ['CERRADOS', 'Recibidos / rechazados'], ['TODOS', 'Todos']];

  App.pantalla('pedidos', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const { a, ids } = await misSucursales();
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Pedidos</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      if (!a.empresas.some(e => mismo(e.id, fPed.empresaId))) fPed.empresaId = (App.contexto.empresa && App.contexto.empresa.id) || (a.empresas[0] || {}).id || '';
      const misSucs = a.sucursales.filter(s => mismo(s.empresa_id, fPed.empresaId));
      if (fPed.sucursalId && !misSucs.some(s => mismo(s.id, fPed.sucursalId))) fPed.sucursalId = '';
      const filtroIds = fPed.sucursalId ? new Set([String(fPed.sucursalId)]) : new Set(misSucs.map(s => String(s.id)));
      const L = await cargarLogistica(fPed.empresaId);
      const nomSuc = nomSucDe(await sucursalesPorId());
      const nomU = await nombresUsuarios();
      const pend = await pendientesDe('PEDIDOS');
      const pide = p => filtroIds.has(String(p.sucursal_solicita_id)), atiende = p => filtroIds.has(String(p.sucursal_atiende_id));
      const peds = L.peds.filter(p => pide(p) || atiende(p));
      const cuenta = {
        ATENDER: peds.filter(p => atiende(p) && p.estado === 'PENDIENTE'),
        ALISTANDO: peds.filter(p => atiende(p) && p.estado === 'ACEPTADO'),
        CAMINO: peds.filter(p => pide(p) && p.estado === 'ENVIADO'),
        MIOS: peds.filter(p => pide(p) && ['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0)
      };
      const urgAt = cuenta.ATENDER.concat(cuenta.ALISTANDO).filter(p => p.urgente === 'SI').length;
      const tile = (v, t, n, clase) => '<button class="tarjeta tile' + (fPed.vista === v ? ' elegida' : '') + '" data-vista="' + v + '"><span>' + t + '</span><b class="cifra' + (clase ? ' ' + clase : '') + '">' + n + '</b></button>';

      raiz.innerHTML = '<div class="titulo"><div><h1>Pedidos</h1><p>Una sucursal pide productos a otra de la misma empresa (también a la Central). ' +
        'El stock sale al <b>enviar</b> y entra al <b>confirmar la recepción</b>.</p></div>' +
        '<div class="acciones-fila"><button class="btn btn-principal" data-acc="nuevo">' + ic('mas') + 'Nuevo pedido</button></div></div>' +
        '<div class="tiles">' + tile('ATENDER', 'Por atender' + (urgAt ? ' · ' + urgAt + ' urgente(s)' : ''), cuenta.ATENDER.length, urgAt ? 'roja' : cuenta.ATENDER.length ? 'amarilla' : '') +
        tile('ALISTANDO', 'Alistando', cuenta.ALISTANDO.length) + tile('CAMINO', 'En camino hacia aquí', cuenta.CAMINO.length, cuenta.CAMINO.length ? 'verde' : '') +
        tile('MIOS', 'Pedidos de mi sucursal abiertos', cuenta.MIOS.length) + '</div>' +
        '<div class="filtros">' +
        (rol() === AG && a.empresas.length > 1 ? '<div class="campo corto"><label for="pdEmp">Empresa</label>' + lista('pdEmp', a.empresas.map(e => [e.id, e.nombre]), fPed.empresaId) + '</div>' : '') +
        (misSucs.length > 1 ? '<div class="campo corto"><label for="pdSuc">Mi sucursal</label>' + lista('pdSuc', [['', 'Todas']].concat(misSucs.map(s => [s.id, nomSuc(s.id)])), fPed.sucursalId) + '</div>' : '') +
        '<div class="campo corto"><label for="pdVista">Mostrar</label>' + lista('pdVista', VISTAS_PED, fPed.vista) + '</div>' +
        '<div class="campo"><label for="pdBuscar">Buscar</label><input class="entrada" id="pdBuscar" value="' + esc(fPed.buscar) + '" placeholder="Número, sucursal, usuario o producto" autocomplete="off"></div></div>' +
        '<div id="pdLista"></div>';

      const textoProd = new Map();
      if (txt(fPed.buscar)) {
        const c = await Catalogo.cargar();
        L.pedDet.forEach((l, k) => textoProd.set(k, l.map(d => { const p = c.porId.get(String(d.producto_id)); return p ? p.codigo + ' ' + p.nombre : ''; }).join(' ')));
      }
      const pintar = () => {
        const pal = norm(fPed.buscar).split(/\s+/).filter(Boolean);
        let vista = fPed.vista === 'TODOS' ? peds : fPed.vista === 'CERRADOS' ? peds.filter(p => ['RECIBIDO', 'RECHAZADO', 'ANULADO'].indexOf(p.estado) >= 0) : (cuenta[fPed.vista] || peds);
        vista = vista.filter(p => !pal.length || pal.every(w => norm([p.numero, nomSuc(p.sucursal_solicita_id), nomSuc(p.sucursal_atiende_id), nomU(p.creado_por), nomU(p.asignado_a), textoProd.get(String(p.id))].join(' ')).indexOf(w) >= 0));
        // Urgentes por atender primero
        vista = vista.slice().sort((x, y) => ((y.urgente === 'SI' && ['PENDIENTE', 'ACEPTADO'].indexOf(y.estado) >= 0) - (x.urgente === 'SI' && ['PENDIENTE', 'ACEPTADO'].indexOf(x.estado) >= 0)));
        const cont = $('#pdLista', raiz);
        if (!peds.length) { cont.innerHTML = vacio('list', '<b>Todavía no hay pedidos.</b>', '<button class="btn btn-principal" data-acc="nuevo" style="margin-top:12px">' + ic('mas') + 'Nuevo pedido</button>'); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ningún pedido en esta vista.'); return; }
        const mostrar = vista.slice(0, fPed.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Fecha</th><th>Pide</th><th></th><th>A (tiene los productos)</th>' +
          '<th>Encargado</th><th class="num">Productos</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(p => {
            const det = L.pedDet.get(String(p.id)) || [];
            const mio = mismo(p.asignado_a, yo()) && ['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0;
            return '<tr class="clic' + (anulado(p) ? ' inactivo' : '') + (mio ? ' f8-mio' : '') + (p.urgente === 'SI' && ['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0 ? ' f8-fila-urgente' : '') +
              '" data-acc="ver" data-id="' + esc(p.id) + '"><td><b class="mono">' + esc(p.numero) + '</b>' + etiquetaEnvio(pend[p.id]) + '</td>' +
              '<td>' + esc(fechaHora(p.fecha || p.creado_en)) + (p.fecha_requerida ? '<span class="sub">Para el ' + fechaTxt(p.fecha_requerida) + '</span>' : '') + '</td>' +
              '<td>' + esc(nomSuc(p.sucursal_solicita_id)) + '<span class="sub">' + esc(nomU(p.creado_por)) + '</span></td><td class="f8-flecha">→</td>' +
              '<td>' + esc(nomSuc(p.sucursal_atiende_id)) + '</td><td>' + esc(nomU(p.asignado_a) || '—') + (mio ? ' <span class="etiqueta verde">Usted</span>' : '') + '</td>' +
              '<td class="num">' + det.length + '</td><td>' + etqPedido(p, det) + etqUrgente(p) + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>' : '');
      };
      pintar();
      const iB = $('#pdBuscar', raiz);
      iB.oninput = () => { fPed.buscar = iB.value; fPed.limite = 50; clearTimeout(iB._t); iB._t = setTimeout(() => App.refrescarContexto(), 350); };
      $('#pdVista', raiz).onchange = e => { fPed.vista = e.target.value; fPed.limite = 50; pintar(); $$('[data-vista]', raiz).forEach(t => t.classList.toggle('elegida', t.dataset.vista === fPed.vista)); };
      if ($('#pdEmp', raiz)) $('#pdEmp', raiz).onchange = e => { fPed.empresaId = e.target.value; fPed.sucursalId = ''; App.refrescarContexto(); };
      if ($('#pdSuc', raiz)) $('#pdSuc', raiz).onchange = e => { fPed.sucursalId = e.target.value; App.refrescarContexto(); };
      raiz.onclick = async ev => {
        const t = ev.target.closest('[data-vista]');
        if (t) { fPed.vista = t.dataset.vista; $('#pdVista', raiz).value = fPed.vista; fPed.limite = 50; pintar(); $$('[data-vista]', raiz).forEach(x => x.classList.toggle('elegida', x.dataset.vista === fPed.vista)); return; }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        if (b.dataset.acc === 'nuevo') return editorPedido({ empresaId: fPed.empresaId, destinoId: fPed.sucursalId });
        if (b.dataset.acc === 'ver') return verPedido(b.dataset.id);
        if (b.dataset.acc === 'mas') { fPed.limite += 100; pintar(); }
      };
    }
  });

  // ============================================================
  //  NUEVO PEDIDO
  // ============================================================
  async function editorPedido(op) {
    op = op || {};
    const { a } = await misSucursales();
    const empresaId = op.empresaId || (App.contexto.empresa && App.contexto.empresa.id) || '';
    const misSucs = a.sucursales.filter(s => mismo(s.empresa_id, empresaId));
    if (!misSucs.length) return App.aviso('No tiene sucursales en esta empresa.', 'error');
    const todas = (await Datos.listar('SUCURSALES', s => s.estado !== 'INACTIVO' && mismo(s.empresa_id, empresaId)))
      .sort((x, y) => (y.es_central === 'SI') - (x.es_central === 'SI') || String(x.nombre).localeCompare(String(y.nombre), 'es'));
    const nomSuc = nomSucDe(new Map(todas.map(s => [String(s.id), s])));
    let destino = (misSucs.find(s => mismo(s.id, op.destinoId)) || misSucs.find(s => App.contexto.sucursal && mismo(s.id, App.contexto.sucursal.id)) || misSucs[0]).id;
    const otras = () => todas.filter(s => !mismo(s.id, destino));
    let origen = ((otras().find(s => s.es_central === 'SI')) || otras()[0] || {}).id || '';
    if (!origen) return App.aviso('La empresa necesita al menos dos sucursales para hacer pedidos.', 'error', 6);
    let lineas = [];
    let uid = 0;

    const html = '<div class="f8-ruta">' +
      '<div class="campo"><label for="peDestino">Pide (recibe los productos)</label>' + lista('peDestino', misSucs.map(s => [s.id, nomSuc(s.id)]), destino) + '</div>' +
      '<div class="f8-ruta-flecha" aria-hidden="true">←</div>' +
      '<div class="campo"><label for="peOrigen">A la sucursal que tiene los productos</label><select class="entrada" id="peOrigen"></select></div></div>' +
      '<div class="f8-datos">' +
      '<div class="campo"><label for="peEncargado">Usuario que alistará el pedido</label><select class="entrada" id="peEncargado"></select>' +
        '<span class="ayuda">Solo él recibe el aviso. Debe ser de Almacén de esa sucursal o un administrador.</span></div>' +
      '<div class="campo corto"><label for="peFecha">Lo necesita para (opcional)</label><input class="entrada" type="date" id="peFecha" min="' + hoy() + '"></div>' +
      '<label class="check f8-check-urgente"><input type="checkbox" id="peUrgente"> <span><b>URGENTE</b><small>Sale primero y en rojo para quien lo alista</small></span></label></div>' +
      '<div id="peBuscador"></div><div id="peLineas" class="f8-lineas"></div>' +
      campo('peObs', 'Observación (la ve quien alista el pedido)', '', { area: true, attrs: ' maxlength="300"' }) +
      '<div class="f-msg"></div>';
    const f = modalAncho({ titulo: 'Nuevo pedido', html: html, cerrable: false, botones: [
      { t: 'Cancelar', accion: async () => !lineas.length || await App.confirmar('Descartar el pedido', 'Se perderán los productos agregados.', 'Descartar', 'btn-peligro') },
      { t: 'Enviar pedido', clase: 'btn-principal', accion: m => guardar(m) }] });

    const pintarOrigenes = async () => {
      const sel = $('#peOrigen', f);
      if (!otras().some(s => mismo(s.id, origen))) origen = ((otras().find(s => s.es_central === 'SI')) || otras()[0] || {}).id || '';
      sel.innerHTML = otras().map(s => '<option value="' + esc(s.id) + '"' + (mismo(s.id, origen) ? ' selected' : '') + '>' + esc(nomSuc(s.id)) + '</option>').join('');
      await pintarEncargados();
    };
    const pintarEncargados = async () => {
      const enc = await encargadosDe(origen, empresaId);
      const sel = $('#peEncargado', f);
      sel.innerHTML = enc.length ? enc.map(u => '<option value="' + esc(u.id) + '">' + esc(u.nombre) + ' · ' + esc(etiquetaRol(u.rol)) + '</option>').join('')
        : '<option value="">— Esa sucursal no tiene usuario de Almacén ni administrador —</option>';
    };
    const st = { o: new Map(), d: new Map(), cam: new Map() };
    const cargarStock = async () => { st.o = await Catalogo.stocks(origen); st.d = await Catalogo.stocks(destino); st.cam = await enCamino(destino); };
    const pintarLineas = () => {
      const cont = $('#peLineas', f);
      if (!lineas.length) { cont.innerHTML = '<div class="dv-vacio">' + ic('lista') + '<span>Agregue los productos que necesita.</span></div>'; return; }
      cont.innerHTML = '<div class="tabla-env"><table class="tabla compacta f8-tabla-lineas"><thead><tr><th>#</th><th>Producto</th><th>Cantidad</th>' +
        '<th class="num">Stock allá</th><th class="num">Stock aquí</th><th></th></tr></thead><tbody>' +
        lineas.map((l, k) => {
          const so = st.o.get(String(l.p.id)) || 0, sd = st.d.get(String(l.p.id)) || 0, cm = st.cam.get(String(l.p.id)) || 0;
          const u = red(n0(l.cantidad) * Catalogo.factor(l.p, l.presentacion), 3);
          return '<tr data-l="' + l.uid + '"><td>' + (k + 1) + '</td><td><b>' + esc(l.p.nombre) + '</b><span class="sub mono">' + esc(l.p.codigo) + '</span></td>' +
            '<td><div class="f8-cant"><input class="entrada num-in" inputmode="decimal" data-cant value="' + esc(fmt(l.cantidad)) + '">' +
            lista('pres' + l.uid, opcionesPres(l.p), l.presentacion, ' data-pres') + '</div>' +
            (l.presentacion !== 'UNIDAD' ? '<span class="sub">= ' + fmt(u) + ' ' + esc(unidadTxt(l.p)) + '</span>' : '') +
            (u > so ? '<span class="sub txt-amarillo">⚠ Allá hay ' + fmt(so) + '</span>' : '') + '</td>' +
            '<td class="num"><span class="f8-st' + (so <= 0 ? ' cero' : '') + '"><b>' + fmt(so) + '</b></span></td>' +
            '<td class="num">' + fmt(sd) + (cm ? '<span class="sub">🚚 en camino ' + fmt(cm) + '</span>' : '') + '</td>' +
            '<td class="acc"><button type="button" class="btn btn-icono" data-quitar title="Quitar">' + icoX('quitar') + '</button></td></tr>';
        }).join('') + '</tbody></table></div><p class="nota" style="margin:4px 0 0">' + lineas.length + ' producto(s).</p>';
    };
    const agregar = (p, pres) => {
      const ya = lineas.find(l => mismo(l.p.id, p.id) && l.presentacion === pres);
      if (ya) ya.cantidad = red(n0(ya.cantidad) + 1, 3);
      else lineas.push({ uid: ++uid, p: p, presentacion: pres || 'UNIDAD', cantidad: 1 });
      pintarLineas();
    };
    const bus = buscador($('#peBuscador', f), { sucursal: () => origen, destino: () => destino, alElegir: agregar });
    const cambiarSucursal = async (alCambiar) => {
      if (lineas.length && !(await App.confirmar('Cambiar de sucursal', 'Se quitarán los productos agregados (cada sucursal tiene sus propios productos y stock).', 'Cambiar'))) return false;
      alCambiar();
      lineas = [];
      bus.reiniciar();
      await pintarOrigenes();
      await cargarStock();
      pintarLineas();
      return true;
    };
    $('#peDestino', f).onchange = async e => { const v = e.target.value; if (!(await cambiarSucursal(() => { destino = v; }))) e.target.value = destino; };
    $('#peOrigen', f).onchange = async e => { const v = e.target.value; if (!(await cambiarSucursal(() => { origen = v; }))) e.target.value = origen; };
    $('#peLineas', f).addEventListener('input', e => {
      const tr = e.target.closest('[data-l]');
      if (!tr || !e.target.matches('[data-cant]')) return;
      const l = lineas.find(x => String(x.uid) === tr.dataset.l);
      if (l) l.cantidad = num(e.target.value);
    });
    $('#peLineas', f).addEventListener('change', e => {
      const tr = e.target.closest('[data-l]');
      if (!tr) return;
      const l = lineas.find(x => String(x.uid) === tr.dataset.l);
      if (!l) return;
      if (e.target.matches('[data-pres]')) l.presentacion = e.target.value;
      pintarLineas();
    });
    $('#peLineas', f).addEventListener('click', e => {
      const b = e.target.closest('[data-quitar]');
      if (!b) return;
      const tr = b.closest('[data-l]');
      lineas = lineas.filter(x => String(x.uid) !== tr.dataset.l);
      pintarLineas();
    });
    await pintarOrigenes();
    await cargarStock();
    pintarLineas();
    bus.foco();

    async function guardar(m) {
      try {
        const encargado = $('#peEncargado', m).value;
        if (!encargado) return mensaje(m, 'La sucursal elegida no tiene quién alista pedidos (Almacén o administrador). Pida al administrador que asigne un usuario de Almacén a esa sucursal.');
        if (!lineas.length) return mensaje(m, 'Agregue al menos un producto.');
        const mal = lineas.find(l => !(n0(l.cantidad) > 0));
        if (mal) return mensaje(m, 'Escriba una cantidad mayor que 0 para «' + mal.p.nombre + '».');
        const sDest = todas.find(s => mismo(s.id, destino));
        const id = U.uuid(), numero = await Datos.numero('PED', destino);
        const urgente = $('#peUrgente', m).checked;
        const regs = [{ tabla: 'PEDIDOS', fila: { id: id, numero: numero, empresa_id: sDest.empresa_id, sucursal_solicita_id: destino, sucursal_atiende_id: origen,
          fecha: U.ahoraISO(), fecha_requerida: $('#peFecha', m).value || '', traspaso_id: '', observacion: txt($('#peObs', m).value), estado: 'PENDIENTE',
          urgente: urgente ? 'SI' : 'NO', asignado_a: encargado } }];
        lineas.forEach((l, k) => {
          const factor = Catalogo.factor(l.p, l.presentacion);
          regs.push({ tabla: 'PEDIDOS_DETALLE', fila: { id: U.uuid(), pedido_id: id, producto_id: l.p.id, cantidad_solicitada: red(n0(l.cantidad) * factor, 3),
            cantidad_atendida: '', observacion: '', presentacion: l.presentacion, cantidad: n0(l.cantidad), factor: factor, orden: k + 1 } });
        });
        await Datos.guardarVarios(regs);
        App.aviso('Pedido ' + numero + ' enviado a ' + nomSuc(origen) + (urgente ? ' (URGENTE)' : ''), 'ok', 6);
        if (navigator.onLine && window.Sync) Sync.programar(1);   // que le llegue pronto al encargado
        await App.refrescarContexto();
        setTimeout(() => verPedido(id), 100);
        return true;
      } catch (e) {
        console.error(e);
        return mensaje(m, e.message || String(e));
      }
    }
  }

  // ============================================================
  //  VER PEDIDO (y sus acciones)
  // ============================================================
  async function verPedido(id) {
    const p = await Datos.obtener('PEDIDOS', id);
    if (!p) return App.aviso('Pedido no encontrado. Sincronice e intente de nuevo.', 'error');
    const det = (await Datos.listar('PEDIDOS_DETALLE', d => mismo(d.pedido_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const trp = p.traspaso_id ? await Datos.obtener('TRASPASOS', p.traspaso_id) : null;
    const tdet = trp ? await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, trp.id)) : [];
    const c = await Catalogo.cargar();
    const nomSuc = nomSucDe(await sucursalesPorId());
    const nomU = await nombresUsuarios();
    const { ids } = await misSucursales();
    const stO = await Catalogo.stocks(p.sucursal_atiende_id);
    const me = yo();
    const atiende = rolAtiende() && ids.has(String(p.sucursal_atiende_id));
    const recibe = rolAtiende() && ids.has(String(p.sucursal_solicita_id));
    const creador = mismo(p.creado_por, me);
    const porProd = new Map(tdet.map(d => [String(d.producto_id), d]));

    const paso = (hecho, t, quien, cuando) => '<div class="f8-paso' + (hecho ? ' hecho' : '') + '"><span class="f8-punto"></span><b>' + esc(t) + '</b>' +
      (hecho ? '<small>' + esc([quien, fechaHora(cuando)].filter(Boolean).join(' · ')) + '</small>' : '') + '</div>';
    const linea = ['PEDIDO', 'ACEPTADO', 'ENVIADO', 'RECIBIDO'];
    const idx = p.estado === 'RECHAZADO' || p.estado === 'ANULADO' ? -1 : linea.indexOf(p.estado === 'PENDIENTE' ? 'PEDIDO' : p.estado);
    const pasos = '<div class="f8-pasos">' + paso(true, 'Pedido', nomU(p.creado_por), p.fecha || p.creado_en) +
      paso(idx >= 1, 'Aceptado', nomU(p.aceptado_por), p.aceptado_en) +
      paso(idx >= 2, 'Enviado', trp ? nomU(trp.enviado_por) : '', trp && trp.fecha_envio) +
      paso(idx >= 3, 'Recibido', trp ? nomU(trp.recibido_por) : '', trp && trp.fecha_recepcion) + '</div>';

    const filas = det.map((d, k) => {
      const pr = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
      const t = porProd.get(String(d.producto_id));
      const env = t ? n0(t.cantidad_enviada) : null, rec = t && txt(t.cantidad_recibida) !== '' ? n0(t.cantidad_recibida) : null;
      return '<tr><td>' + (k + 1) + '</td><td><b>' + esc(pr.nombre) + '</b><span class="sub mono">' + esc(pr.codigo) + '</span></td>' +
        '<td>' + esc(textoPres(pr, d.presentacion || 'UNIDAD', d.cantidad || d.cantidad_solicitada)) +
        (d.presentacion && d.presentacion !== 'UNIDAD' ? '<span class="sub">= ' + fmt(d.cantidad_solicitada) + ' ' + esc(unidadTxt(pr)) + '</span>' : '') + '</td>' +
        (['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0 ? '<td class="num"><span class="f8-st' + ((stO.get(String(d.producto_id)) || 0) < n0(d.cantidad_solicitada) ? ' cero' : '') + '">' + fmt(stO.get(String(d.producto_id)) || 0) + '</span></td>' : '') +
        (trp ? '<td class="num">' + (env === null ? '—' : '<b>' + fmt(env) + '</b>') + (t && t.motivo_envio ? '<span class="sub txt-amarillo">' + esc(nombreDe(MOTIVO_ENVIO_DEF, t.motivo_envio)) + '</span>' : '') +
          (t && t.sin_stock === 'SI' ? '<span class="sub txt-amarillo">sin stock en el sistema</span>' : '') + '</td>' +
          '<td class="num">' + (rec === null ? '—' : '<b' + (rec !== env ? ' class="txt-rojo"' : '') + '>' + fmt(rec) + '</b>') + '</td>' : '') + '</tr>';
    }).join('');
    const html = '<div class="f8-cab-doc"><div><b class="mono">' + esc(p.numero) + '</b> ' + etqPedido(p, det) + etqUrgente(p) + '</div>' +
      '<div class="f8-ruta-txt">' + esc(nomSuc(p.sucursal_solicita_id)) + ' <span>pide a</span> ' + esc(nomSuc(p.sucursal_atiende_id)) + '</div></div>' + pasos +
      '<div class="dato-grid f8-datos-doc">' +
      '<div><span>Encargado de alistar</span><b>' + esc(nomU(p.asignado_a) || '—') + (mismo(p.asignado_a, me) ? ' (usted)' : '') + '</b></div>' +
      '<div><span>Lo necesita para</span><b>' + fechaTxt(p.fecha_requerida) + '</b></div>' +
      (trp ? '<div><span>Envío</span><b class="mono">' + esc(trp.numero) + '</b></div>' : '') +
      (p.estado === 'RECHAZADO' ? '<div class="f8-col2"><span>Rechazado por ' + esc(nomU(p.rechazado_por)) + '</span><b class="txt-rojo">' + esc(p.motivo_rechazo || '') + '</b></div>' : '') +
      (anulado(p) ? '<div class="f8-col2"><span>Anulado</span><b class="txt-rojo">' + esc(p.motivo_anulacion || '') + '</b></div>' : '') + '</div>' +
      (txt(p.observacion) ? '<div class="msg msg-info"><b>Observación:</b> ' + esc(p.observacion) + '</div>' : '') +
      (trp && txt(trp.observacion) ? '<div class="msg msg-info"><b>Nota del envío:</b> ' + esc(trp.observacion) + '</div>' : '') +
      (trp && txt(trp.obs_recepcion) ? '<div class="msg msg-aviso"><b>Mensaje de quien recibió:</b> ' + esc(trp.obs_recepcion) + (trp.obs_leida_por ? '<small class="sub">Leído por ' + esc(nomU(trp.obs_leida_por)) + '</small>' : '') + '</div>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Producto</th><th>Pedido</th>' +
      (['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0 ? '<th class="num">Stock allá</th>' : '') + (trp ? '<th class="num">Enviado</th><th class="num">Recibido</th>' : '') +
      '</tr></thead><tbody>' + filas + '</tbody></table></div>';

    const b = [{ t: 'Cerrar' }, { t: 'PDF', clase: 'btn-borde', accion: () => { pdfPedido(p.id); return false; } }];
    if (p.estado === 'PENDIENTE' && atiende) {
      b.push({ t: 'Rechazar', clase: 'btn-peligro', accion: () => { rechazarPedido(p); return true; } });
      b.push({ t: 'Aceptar', clase: 'btn-principal', accion: async () => { await aceptarPedido(p); return true; } });
    }
    if (p.estado === 'ACEPTADO' && atiende) {
      b.push({ t: 'Rechazar', clase: 'btn-peligro', accion: () => { rechazarPedido(p); return true; } });
      b.push({ t: 'Alistar y enviar', clase: 'btn-principal', accion: () => { formEnvio(p); return true; } });
    }
    if ((p.estado === 'PENDIENTE' && (creador || esAdmin())) || (p.estado === 'ACEPTADO' && esAdmin())) {
      b.splice(2, 0, { t: 'Anular', clase: 'btn-peligro', accion: () => { anularPedido(p); return true; } });
    }
    if (['PENDIENTE', 'ACEPTADO'].indexOf(p.estado) >= 0 && (creador || esAdmin() || atiende)) {
      b.splice(2, 0, { t: 'Cambiar encargado', clase: 'btn-borde', accion: () => { cambiarEncargado(p); return true; } });
    }
    if (p.estado === 'ENVIADO' && trp && trp.estado === 'EN_CAMINO') {
      if (recibe) b.push({ t: 'Confirmar recepción', clase: 'btn-principal', accion: () => { formRecepcion(trp.id); return true; } });
      else if (creador) b.push({ t: '¿Quién recibe?', clase: 'btn-borde', accion: () => { App.aviso('La recepción la confirma Almacén o un administrador de ' + nomSuc(p.sucursal_solicita_id) + '.', 'info', 7); return false; } });
      if (atiende || esAdmin()) b.splice(2, 0, { t: 'Anular el envío', clase: 'btn-peligro', accion: () => { anularTraspaso(trp); return true; } });
    }
    if (trp && trp.estado === 'RECIBIDO' && ids.has(String(trp.sucursal_origen_id)) && (txt(trp.obs_recepcion) || trp.diferencias === 'SI') && !trp.obs_leida_por) {
      b.push({ t: 'Marcar como leído', clase: 'btn-principal', accion: async () => { await marcarLeido(trp, 'obs'); return true; } });
    }
    if (p.estado === 'RECHAZADO' && creador && !leerVistos().has('R' + p.id)) {
      b.push({ t: 'Entendido', clase: 'btn-principal', accion: () => { const v = leerVistos(); v.add('R' + p.id); guardarVistos(v); repintarAvisos(); return true; } });
    }
    if (trp && esAdmin() && trp.diferencias === 'SI' && trp.diferencias_resueltas !== 'SI' && trp.estado === 'RECIBIDO') {
      b.push({ t: 'Resolver diferencias', clase: 'btn-principal', accion: () => { resolverDiferencias(trp.id); return true; } });
    }
    modalAncho({ titulo: 'Pedido ' + p.numero, html: html, botones: b });
  }

  async function aceptarPedido(p) {
    await Datos.guardar('PEDIDOS', { id: p.id, estado: 'ACEPTADO', aceptado_por: yo(), aceptado_en: U.ahoraISO() });
    App.aviso('Pedido ' + p.numero + ' aceptado. Ahora alístelo y envíelo.', 'ok', 6);
    await App.refrescarContexto();
    setTimeout(() => verPedido(p.id), 80);
  }

  /** Ventana para escribir un texto obligatorio (motivo). Devuelve el texto o null. */
  function pedirTexto(titulo, texto, etiqueta, boton, clase) {
    return new Promise(listo => {
      App.modal({ titulo: titulo, cerrable: false,
        html: '<p style="margin:0 0 12px;line-height:1.5">' + texto + '</p>' + campo('f8Txt', etiqueta, '', { req: true, area: true, attrs: ' maxlength="250"' }) + '<div class="f-msg"></div>',
        botones: [{ t: 'Cancelar', accion: () => listo(null) }, { t: boton, clase: clase || 'btn-peligro', accion: m => {
          const v = txt($('#f8Txt', m).value);
          if (v.length < 4) return mensaje(m, 'Escriba el motivo (al menos 4 letras).');
          listo(v);
        } }] });
    });
  }
  async function rechazarPedido(p) {
    const motivo = await pedirTexto('Rechazar el pedido ' + p.numero, 'Quien hizo el pedido verá el motivo.', 'Motivo del rechazo', 'Rechazar');
    if (!motivo) return;
    await Datos.guardar('PEDIDOS', { id: p.id, estado: 'RECHAZADO', motivo_rechazo: motivo, rechazado_por: yo(), rechazado_en: U.ahoraISO() });
    App.aviso('Pedido ' + p.numero + ' rechazado', 'ok');
    await App.refrescarContexto();
  }
  async function anularPedido(p) {
    const motivo = await pedirTexto('Anular el pedido ' + p.numero, 'El pedido queda anulado (no se borra).', 'Motivo de la anulación', 'Anular');
    if (!motivo) return;
    await Datos.anular('PEDIDOS', p.id, motivo);
    App.aviso('Pedido ' + p.numero + ' anulado', 'ok');
    await App.refrescarContexto();
  }
  async function cambiarEncargado(p) {
    const enc = await encargadosDe(p.sucursal_atiende_id, p.empresa_id);
    if (!enc.length) return App.aviso('Esa sucursal no tiene usuarios de Almacén ni administradores.', 'error');
    App.modal({ titulo: 'Cambiar encargado · ' + p.numero,
      html: '<div class="campo"><label for="f8Enc">Usuario que alistará el pedido</label>' + lista('f8Enc', enc.map(u => [u.id, u.nombre + ' · ' + etiquetaRol(u.rol)]), p.asignado_a) + '</div>' +
        '<p class="nota">El nuevo encargado recibe el aviso.</p>',
      botones: [{ t: 'Cancelar' }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
        const v = $('#f8Enc', m).value;
        if (mismo(v, p.asignado_a)) return true;
        await Datos.guardar('PEDIDOS', { id: p.id, asignado_a: v });
        App.aviso('Encargado cambiado', 'ok');
        await App.refrescarContexto();
        return true;
      } }] });
  }

  // ============================================================
  //  ALISTAR Y ENVIAR (el stock sale del origen)
  // ============================================================
  async function formEnvio(p) {
    const det = (await Datos.listar('PEDIDOS_DETALLE', d => mismo(d.pedido_id, p.id))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const c = await Catalogo.cargar();
    const stO = await Catalogo.stocks(p.sucursal_atiende_id);
    const nomSuc = nomSucDe(await sucursalesPorId());
    const motivos = await lista2('MOTIVO_ENVIO', MOTIVO_ENVIO_DEF);
    const lin = det.map(d => {
      const pr = c.porId.get(String(d.producto_id)) || { id: d.producto_id, nombre: '(producto)', codigo: '', unidad: '' };
      const factor = n0(d.factor) || Catalogo.factor(pr, d.presentacion || 'UNIDAD') || 1;
      const pedido = n0(d.cantidad) || red(n0(d.cantidad_solicitada) / factor, 3);
      return { d: d, p: pr, factor: factor, pedido: pedido, envia: pedido, stock: stO.get(String(d.producto_id)) || 0, motivo: '' };
    });
    const html = '<div class="f8-cab-doc"><div><b class="mono">' + esc(p.numero) + '</b>' + etqUrgente(p) + '</div>' +
      '<div class="f8-ruta-txt">' + esc(nomSuc(p.sucursal_atiende_id)) + ' <span>envía a</span> ' + esc(nomSuc(p.sucursal_solicita_id)) + '</div></div>' +
      '<p class="nota">Escriba lo que <b>realmente envía</b>. Si envía menos, elija el motivo. Si envía más de lo que dice el sistema, se marca ' +
      '"sin stock en el sistema" y el administrador recibe un aviso para corregir el stock. <b>El stock sale de esta sucursal al enviar.</b></p>' +
      '<div class="acciones-fila" style="justify-content:flex-start;margin-bottom:8px"><button type="button" class="btn btn-borde btn-chico" data-llenar="todo">Todo lo pedido</button>' +
      '<button type="button" class="btn btn-borde btn-chico" data-llenar="stock">Según el stock del sistema</button>' +
      '<button type="button" class="btn btn-borde btn-chico" data-llenar="cero">Todo en 0</button></div>' +
      '<div id="feLineas"></div>' + campo('feObs', 'Nota para quien recibe (opcional)', '', { area: true, attrs: ' maxlength="300"' }) + '<div class="f-msg"></div>';
    const f = modalAncho({ titulo: 'Alistar y enviar · ' + p.numero, html: html, cerrable: false, botones: [
      { t: 'Cancelar' }, { t: 'Enviar', clase: 'btn-principal', accion: m => enviar(m) }] });
    const pintar = () => {
      $('#feLineas', f).innerHTML = '<div class="tabla-env"><table class="tabla compacta f8-tabla-lineas"><thead><tr><th>Producto</th><th>Pidieron</th>' +
        '<th class="num">Stock aquí</th><th>Envía</th><th>Motivo si envía menos</th></tr></thead><tbody>' +
        lin.map((l, k) => {
          const u = red(n0(l.envia) * l.factor, 3), menos = n0(l.envia) + 0.0001 < l.pedido, sinSt = u > l.stock + 0.0001;
          const pres = l.d.presentacion && l.d.presentacion !== 'UNIDAD' ? ' ' + (l.d.presentacion === 'CAJA' ? 'caja(s)' : 'paquete(s)') : ' ' + unidadTxt(l.p);
          return '<tr data-k="' + k + '"' + (menos ? ' class="f8-menos"' : '') + '><td><b>' + esc(l.p.nombre) + '</b><span class="sub mono">' + esc(l.p.codigo) + '</span></td>' +
            '<td>' + esc(textoPres(l.p, l.d.presentacion || 'UNIDAD', l.pedido)) + '</td>' +
            '<td class="num"><span class="f8-st' + (l.stock <= 0 ? ' cero' : '') + '">' + fmt(l.stock) + '</span></td>' +
            '<td><div class="f8-cant"><input class="entrada num-in" inputmode="decimal" data-envia value="' + esc(fmt(l.envia)) + '"><span class="dv-unid">' + esc(pres) + '</span></div>' +
            (l.factor > 1 ? '<span class="sub">= ' + fmt(u) + ' ' + esc(unidadTxt(l.p)) + '</span>' : '') +
            (sinSt ? '<span class="sub txt-amarillo">⚠ Más de lo que dice el sistema: se marcará "sin stock en el sistema"</span>' : '') + '</td>' +
            '<td>' + (menos ? lista('feM' + k, [['', '— Elija —']].concat(motivos), l.motivo, ' data-motivo') : '<span class="suave">—</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    };
    pintar();
    f.addEventListener('change', e => {
      const tr = e.target.closest('[data-k]');
      if (!tr) return;
      const l = lin[Number(tr.dataset.k)];
      if (e.target.matches('[data-envia]')) { l.envia = Math.max(0, num(e.target.value) || 0); pintar(); }
      if (e.target.matches('[data-motivo]')) l.motivo = e.target.value;
    });
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-llenar]');
      if (!b) return;
      lin.forEach(l => { l.envia = b.dataset.llenar === 'todo' ? l.pedido : b.dataset.llenar === 'cero' ? 0 : Math.max(0, Math.min(l.pedido, Math.floor(l.stock / l.factor * 1000) / 1000)); });
      pintar();
    });

    async function enviar(m) {
      try {
        $$('[data-envia]', m).forEach(i => { const l = lin[Number(i.closest('[data-k]').dataset.k)]; l.envia = Math.max(0, num(i.value) || 0); });
        const sinMotivo = lin.find(l => n0(l.envia) + 0.0001 < l.pedido && !l.motivo);
        if (sinMotivo) { pintar(); return mensaje(m, 'Elija el motivo de «' + sinMotivo.p.nombre + '» (envía menos de lo pedido).'); }
        if (!lin.some(l => n0(l.envia) > 0)) return mensaje(m, 'No envía nada. Si no puede atender el pedido, use "Rechazar" (con el motivo).');
        const sinSt = lin.filter(l => n0(l.envia) * l.factor > l.stock + 0.0001);
        const parte = lin.some(l => n0(l.envia) + 0.0001 < l.pedido);
        if (!(await App.confirmar('Enviar el pedido ' + p.numero,
          'Se descuenta del stock de ' + nomSuc(p.sucursal_atiende_id) + ' lo que envía (' + lin.filter(l => n0(l.envia) > 0).length + ' producto(s)).' +
          (parte ? ' El pedido queda "atendido en parte": lo que falta se pide en un pedido nuevo.' : '') +
          (sinSt.length ? ' ⚠ ' + sinSt.length + ' producto(s) quedarán con stock negativo en el sistema (se avisará al administrador).' : ''), 'Enviar'))) return false;
        const trId = U.uuid(), numero = await Datos.numero('TRP', p.sucursal_atiende_id), ahora = U.ahoraISO();
        const regs = [{ tabla: 'TRASPASOS', fila: { id: trId, numero: numero, empresa_id: p.empresa_id, sucursal_origen_id: p.sucursal_atiende_id,
          sucursal_destino_id: p.sucursal_solicita_id, pedido_id: p.id, fecha_envio: ahora, enviado_por: yo(), fecha_recepcion: '', recibido_por: '',
          observacion: txt($('#feObs', m).value), estado: 'EN_CAMINO', tipo: 'PEDIDO', diferencias: '', diferencias_resueltas: '' } }];
        lin.forEach((l, k) => {
          const u = red(n0(l.envia) * l.factor, 3), detId = U.uuid();
          regs.push({ tabla: 'TRASPASOS_DETALLE', fila: { id: detId, traspaso_id: trId, producto_id: l.p.id, cantidad_enviada: u, cantidad_recibida: '',
            observacion: '', presentacion: l.d.presentacion || 'UNIDAD', cantidad: n0(l.envia), factor: l.factor, cantidad_solicitada: n0(l.d.cantidad_solicitada),
            sin_stock: u > l.stock + 0.0001 ? 'SI' : 'NO', motivo_envio: u + 0.0001 < n0(l.d.cantidad_solicitada) ? l.motivo : '', motivo_recepcion: '', orden: k + 1 } });
          if (u > 0) regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: p.empresa_id, sucursal_id: p.sucursal_atiende_id,
            producto_id: l.p.id, tipo: 'TRASPASO_SALIDA', cantidad: -u, documento_tipo: 'TRASPASO', documento_id: trId, documento_numero: numero, detalle_id: detId,
            observacion: 'Pedido ' + p.numero } });
          regs.push({ tabla: 'PEDIDOS_DETALLE', fila: { id: l.d.id, cantidad_atendida: u } });
        });
        regs.push({ tabla: 'PEDIDOS', fila: { id: p.id, estado: 'ENVIADO', traspaso_id: trId } });
        await Datos.guardarVarios(regs);
        App.aviso('Pedido ' + p.numero + ' enviado (' + numero + '). Quien lo pidió recibirá el aviso.', 'ok', 7);
        if (navigator.onLine && window.Sync) Sync.programar(1);
        await App.refrescarContexto();
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }
  }

  // ============================================================
  //  CONFIRMAR RECEPCIÓN (entra el stock al destino)
  // ============================================================
  async function formRecepcion(trId) {
    const t = await Datos.obtener('TRASPASOS', trId);
    if (!t || t.estado !== 'EN_CAMINO') return App.aviso('Este envío ya no está en camino.', 'info');
    const det = (await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, trId))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const c = await Catalogo.cargar();
    const nomSuc = nomSucDe(await sucursalesPorId());
    const nomU = await nombresUsuarios();
    const motivos = await lista2('MOTIVO_RECEPCION', MOTIVO_RECEP_DEF);
    const lin = det.map(d => {
      const pr = c.porId.get(String(d.producto_id)) || { id: d.producto_id, nombre: '(producto)', codigo: '', unidad: '' };
      const factor = n0(d.factor) || 1;
      const env = n0(d.cantidad) || red(n0(d.cantidad_enviada) / factor, 3);
      return { d: d, p: pr, factor: factor, env: env, llego: env, motivo: '' };
    });
    const autoMotivo = l => n0(l.llego) === 0 ? 'NO_LLEGO' : n0(l.llego) < l.env ? 'LLEGO_MENOS' : 'LLEGO_MAS';
    const html = '<div class="f8-cab-doc"><div><b class="mono">' + esc(t.numero) + '</b> ' + etqTraspaso(t) + '</div>' +
      '<div class="f8-ruta-txt">' + esc(nomSuc(t.sucursal_origen_id)) + ' <span>envió a</span> ' + esc(nomSuc(t.sucursal_destino_id)) + '</div></div>' +
      '<p class="nota">Envió <b>' + esc(nomU(t.enviado_por)) + '</b> el ' + esc(fechaHora(t.fecha_envio)) + '. Cuente lo que llegó y escriba la cantidad real ' +
      '(<b>0</b> si no llegó). Si algo no coincide, elija el motivo y deje un mensaje para quien envió.</p>' +
      (txt(t.observacion) ? '<div class="msg msg-info"><b>Nota del envío:</b> ' + esc(t.observacion) + '</div>' : '') +
      '<div id="frLineas"></div>' + campo('frObs', 'Mensaje / observaciones para quien envió', '', { area: true, attrs: ' maxlength="400" placeholder="Ej. La caja de tornillos llegó abierta"' }) +
      '<div class="f-msg"></div>';
    const f = modalAncho({ titulo: 'Confirmar recepción · ' + t.numero, html: html, cerrable: false, botones: [
      { t: 'Cancelar' }, { t: 'Confirmar recepción', clase: 'btn-principal', accion: m => confirmar(m) }] });
    const pintar = () => {
      $('#frLineas', f).innerHTML = '<div class="tabla-env"><table class="tabla compacta f8-tabla-lineas"><thead><tr><th>Producto</th><th>Enviaron</th><th>Llegó</th><th>Motivo si no coincide</th></tr></thead><tbody>' +
        lin.map((l, k) => {
          const dif = Math.abs(n0(l.llego) - l.env) > 0.0001;
          const pres = l.d.presentacion && l.d.presentacion !== 'UNIDAD' ? (l.d.presentacion === 'CAJA' ? 'caja(s)' : 'paquete(s)') : unidadTxt(l.p);
          return '<tr data-k="' + k + '"' + (dif ? ' class="f8-menos"' : '') + '><td><b>' + esc(l.p.nombre) + '</b><span class="sub mono">' + esc(l.p.codigo) + '</span></td>' +
            '<td>' + (l.env > 0 ? esc(textoPres(l.p, l.d.presentacion || 'UNIDAD', l.env)) : '<span class="suave">No se envió</span>') + '</td>' +
            '<td>' + (l.env > 0 || n0(l.llego) > 0 ? '<div class="f8-cant"><input class="entrada num-in" inputmode="decimal" data-llego value="' + esc(fmt(l.llego)) + '"><span class="dv-unid">' + esc(pres) + '</span></div>' +
              (l.factor > 1 ? '<span class="sub">= ' + fmt(red(n0(l.llego) * l.factor, 3)) + ' ' + esc(unidadTxt(l.p)) + '</span>' : '') : '<span class="suave">—</span>') + '</td>' +
            '<td>' + (dif ? lista('frM' + k, motivos, l.motivo || autoMotivo(l), ' data-motivo') : '<span class="suave">✓ Coincide</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    };
    pintar();
    f.addEventListener('change', e => {
      const tr = e.target.closest('[data-k]');
      if (!tr) return;
      const l = lin[Number(tr.dataset.k)];
      if (e.target.matches('[data-llego]')) { l.llego = Math.max(0, num(e.target.value) || 0); l.motivo = ''; pintar(); }
      if (e.target.matches('[data-motivo]')) l.motivo = e.target.value;
    });

    async function confirmar(m) {
      try {
        $$('[data-llego]', m).forEach(i => { const l = lin[Number(i.closest('[data-k]').dataset.k)]; l.llego = Math.max(0, num(i.value) || 0); });
        $$('[data-motivo]', m).forEach(s => { lin[Number(s.closest('[data-k]').dataset.k)].motivo = s.value; });
        const difs = lin.filter(l => Math.abs(n0(l.llego) - l.env) > 0.0001);
        const obs = txt($('#frObs', m).value);
        if (difs.length && !obs && !(await App.confirmar('Llegó distinto', difs.length + ' producto(s) no coinciden con lo enviado. ¿Confirmar sin escribir un mensaje para quien envió?', 'Confirmar igual'))) return false;
        if (!difs.length && !(await App.confirmar('Confirmar recepción', 'Llegó todo lo enviado. El stock entra a ' + nomSuc(t.sucursal_destino_id) + '.', 'Confirmar'))) return false;
        const ahora = U.ahoraISO();
        const regs = [{ tabla: 'TRASPASOS', fila: { id: t.id, estado: 'RECIBIDO', recibido_por: yo(), fecha_recepcion: ahora, obs_recepcion: obs, diferencias: difs.length ? 'SI' : 'NO' } }];
        lin.forEach(l => {
          const u = red(n0(l.llego) * l.factor, 3);
          regs.push({ tabla: 'TRASPASOS_DETALLE', fila: { id: l.d.id, cantidad_recibida: u, motivo_recepcion: Math.abs(n0(l.llego) - l.env) > 0.0001 ? (l.motivo || autoMotivo(l)) : '' } });
          if (u > 0) regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: t.empresa_id, sucursal_id: t.sucursal_destino_id, producto_id: l.p.id,
            tipo: 'TRASPASO_ENTRADA', cantidad: u, documento_tipo: 'TRASPASO', documento_id: t.id, documento_numero: t.numero, detalle_id: l.d.id, observacion: 'Recepción' } });
        });
        if (t.pedido_id) regs.push({ tabla: 'PEDIDOS', fila: { id: t.pedido_id, estado: 'RECIBIDO' } });
        await Datos.guardarVarios(regs);
        App.aviso('Recepción confirmada: el stock entró a ' + nomSuc(t.sucursal_destino_id) + (difs.length ? '. Las diferencias quedan para el administrador.' : '.'), 'ok', 7);
        if (navigator.onLine && window.Sync) Sync.programar(1);
        await App.refrescarContexto();
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }
  }

  // ============================================================
  //  ANULAR UN TRASPASO (envío en camino o traspaso directo): el stock vuelve
  // ============================================================
  async function anularTraspaso(t) {
    const directo = t.tipo === 'DIRECTO';
    if (!directo && t.estado !== 'EN_CAMINO') return App.aviso('Un envío ya recibido no se anula: haga un traspaso de vuelta.', 'info', 7);
    const motivo = await pedirTexto('Anular ' + (directo ? 'el traspaso ' : 'el envío ') + t.numero,
      directo ? 'El stock vuelve a la sucursal de origen y sale de la de destino.' : 'El stock vuelve a la sucursal que envió. El pedido queda otra vez "alistando" para enviarlo de nuevo.',
      'Motivo de la anulación', 'Anular');
    if (!motivo) return;
    const det = await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, t.id));
    const movs = await Datos.listar('MOVIMIENTOS', x => mismo(x.documento_id, t.id));
    const movDe = (detId, tipo) => (movs.find(x => mismo(x.detalle_id, detId) && x.tipo === tipo) || {}).id || '';
    const ahora = U.ahoraISO();
    const regs = [{ tabla: 'TRASPASOS', fila: { id: t.id, estado: 'ANULADO', motivo_anulacion: motivo, anulado_por: yo(), anulado_en: ahora } }];
    const mov = (suc, prod, cant, detId, anula) => regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: t.empresa_id, sucursal_id: suc,
      producto_id: prod, tipo: 'ANULACION', cantidad: cant, documento_tipo: 'TRASPASO', documento_id: t.id, documento_numero: t.numero, detalle_id: detId,
      anula_movimiento_id: anula, observacion: 'Anulación: ' + motivo } });
    det.forEach(d => {
      if (n0(d.cantidad_enviada) > 0) mov(t.sucursal_origen_id, d.producto_id, n0(d.cantidad_enviada), d.id, movDe(d.id, 'TRASPASO_SALIDA'));
      if (directo && n0(d.cantidad_recibida) > 0) mov(t.sucursal_destino_id, d.producto_id, -n0(d.cantidad_recibida), d.id, movDe(d.id, 'TRASPASO_ENTRADA'));
    });
    if (t.pedido_id) {
      regs.push({ tabla: 'PEDIDOS', fila: { id: t.pedido_id, estado: 'ACEPTADO', traspaso_id: '' } });
      (await Datos.listar('PEDIDOS_DETALLE', d => mismo(d.pedido_id, t.pedido_id))).forEach(d => regs.push({ tabla: 'PEDIDOS_DETALLE', fila: { id: d.id, cantidad_atendida: '' } }));
    }
    await Datos.guardarVarios(regs);
    App.aviso((directo ? 'Traspaso ' : 'Envío ') + t.numero + ' anulado: el stock volvió', 'ok', 6);
    await App.refrescarContexto();
  }

  // ============================================================
  //  DIFERENCIAS (administrador): devolver al origen o registrar como pérdida
  // ============================================================
  async function resolverDiferencias(trId) {
    if (!esAdmin()) return App.aviso('Las diferencias las resuelve un administrador.', 'info');
    const t = await Datos.obtener('TRASPASOS', trId);
    const det = (await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, trId))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const c = await Catalogo.cargar();
    const nomSuc = nomSucDe(await sucursalesPorId());
    const motivos = await lista2('MOTIVO_RECEPCION', MOTIVO_RECEP_DEF);
    const difs = det.filter(d => txt(d.cantidad_recibida) !== '' && Math.abs(n0(d.cantidad_enviada) - n0(d.cantidad_recibida)) > 0.0001 && !d.resolucion);
    if (!difs.length) {
      await Datos.guardar('TRASPASOS', { id: trId, diferencias_resueltas: 'SI' });
      App.aviso('No quedan diferencias por resolver.', 'ok');
      return App.refrescarContexto();
    }
    const opciones = dif => dif > 0
      ? [['DEVUELTO', 'Devolver al origen (no salió de ' + nomSuc(t.sucursal_origen_id) + ')'], ['PERDIDA', 'Registrar como pérdida (no vuelve)']]
      : [['DEVUELTO', 'Descontar del origen (se envió de más)'], ['PERDIDA', 'Dejarlo así (no tocar el origen)']];
    const html = '<p class="nota">Envío <b class="mono">' + esc(t.numero) + '</b>: ' + esc(nomSuc(t.sucursal_origen_id)) + ' → ' + esc(nomSuc(t.sucursal_destino_id)) +
      '. Decida qué pasa con cada diferencia.</p>' + (txt(t.obs_recepcion) ? '<div class="msg msg-aviso"><b>Mensaje de quien recibió:</b> ' + esc(t.obs_recepcion) + '</div>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>Producto</th><th class="num">Enviado</th><th class="num">Llegó</th><th class="num">Diferencia</th><th>Qué hacer</th></tr></thead><tbody>' +
      difs.map((d, k) => {
        const pr = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '' };
        const dif = red(n0(d.cantidad_enviada) - n0(d.cantidad_recibida), 3);
        return '<tr><td><b>' + esc(pr.nombre) + '</b><span class="sub">' + esc(nombreDe(motivos, d.motivo_recepcion)) + '</span></td><td class="num">' + fmt(d.cantidad_enviada) + '</td>' +
          '<td class="num">' + fmt(d.cantidad_recibida) + '</td><td class="num"><b class="' + (dif > 0 ? 'txt-rojo' : 'txt-amarillo') + '">' + (dif > 0 ? 'Faltó ' : 'Sobró ') + fmt(Math.abs(dif)) + '</b></td>' +
          '<td>' + lista('fdR' + k, [['', '— Más tarde —']].concat(opciones(dif)), '', ' data-res="' + k + '"') + '</td></tr>';
      }).join('') + '</tbody></table></div><div class="f-msg"></div>';
    modalAncho({ titulo: 'Resolver diferencias · ' + t.numero, html: html, botones: [{ t: 'Cancelar' }, { t: 'Guardar', clase: 'btn-principal', accion: async m => {
      try {
        const ahora = U.ahoraISO();
        const regs = [];
        let resueltas = 0;
        $$('[data-res]', m).forEach(s => {
          const v = s.value;
          if (!v) return;
          const d = difs[Number(s.dataset.res)];
          const dif = red(n0(d.cantidad_enviada) - n0(d.cantidad_recibida), 3);
          resueltas++;
          regs.push({ tabla: 'TRASPASOS_DETALLE', fila: { id: d.id, resolucion: v, resuelto_por: yo(), resuelto_en: ahora } });
          if (v === 'DEVUELTO') regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: t.empresa_id, sucursal_id: t.sucursal_origen_id,
            producto_id: d.producto_id, tipo: dif > 0 ? 'ANULACION' : 'TRASPASO_SALIDA', cantidad: dif, documento_tipo: 'TRASPASO', documento_id: t.id,
            documento_numero: t.numero, detalle_id: d.id, observacion: dif > 0 ? 'Diferencia devuelta al origen' : 'Se envió de más: se descuenta del origen' } });
        });
        if (!resueltas) return mensaje(m, 'Elija qué hacer con al menos una diferencia.');
        if (resueltas === difs.length) regs.push({ tabla: 'TRASPASOS', fila: { id: t.id, diferencias_resueltas: 'SI' } });
        await Datos.guardarVarios(regs);
        App.aviso(resueltas === difs.length ? 'Diferencias resueltas' : resueltas + ' diferencia(s) resuelta(s); quedan ' + (difs.length - resueltas), 'ok', 6);
        await App.refrescarContexto();
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    } }] });
  }

  async function marcarLeido(t, cual) {
    const ahora = U.ahoraISO();
    await Datos.guardar('TRASPASOS', cual === 'aviso' ? { id: t.id, aviso_leido_por: yo(), aviso_leido_en: ahora } : { id: t.id, obs_leida_por: yo(), obs_leida_en: ahora });
    App.aviso('Marcado como leído', 'ok');
    await App.refrescarContexto();
  }

  // ============================================================
  //  PANTALLA: TRASPASOS
  // ============================================================
  const fTrp = { empresaId: '', sucursalId: '', vista: 'TODOS', buscar: '', limite: 50 };
  const VISTAS_TRP = [['AQUI', 'En camino hacia mi sucursal'], ['ALLA', 'Enviados en camino'], ['AVISOS', 'Avisos sin leer'],
    ['DIFERENCIAS', 'Con diferencias por resolver'], ['DIRECTOS', 'Traspasos directos'], ['TODOS', 'Todos']];

  App.pantalla('traspasos', {
    refrescar: true,
    async render(el) {
      const raiz = contenedor(el);
      const { a } = await misSucursales();
      if (!a.sucursales.length) { raiz.innerHTML = '<div class="titulo"><div><h1>Traspasos</h1></div></div>' + vacio('store', 'No tiene sucursales donde trabajar.'); return; }
      if (!a.empresas.some(e => mismo(e.id, fTrp.empresaId))) fTrp.empresaId = (App.contexto.empresa && App.contexto.empresa.id) || (a.empresas[0] || {}).id || '';
      const misSucs = a.sucursales.filter(s => mismo(s.empresa_id, fTrp.empresaId));
      if (fTrp.sucursalId && !misSucs.some(s => mismo(s.id, fTrp.sucursalId))) fTrp.sucursalId = '';
      const ids = fTrp.sucursalId ? new Set([String(fTrp.sucursalId)]) : new Set(misSucs.map(s => String(s.id)));
      const L = await cargarLogistica(fTrp.empresaId);
      const nomSuc = nomSucDe(await sucursalesPorId());
      const nomU = await nombresUsuarios();
      const pend = await pendientesDe('TRASPASOS');
      const peds = new Map(L.peds.map(p => [String(p.id), p]));
      const me = yo();
      const trps = L.trps.filter(t => ids.has(String(t.sucursal_origen_id)) || ids.has(String(t.sucursal_destino_id)));
      const grupos = {
        AQUI: trps.filter(t => t.estado === 'EN_CAMINO' && ids.has(String(t.sucursal_destino_id))),
        ALLA: trps.filter(t => t.estado === 'EN_CAMINO' && ids.has(String(t.sucursal_origen_id))),
        AVISOS: trps.filter(t => !anulado(t) && ((t.tipo === 'DIRECTO' && ids.has(String(t.sucursal_origen_id)) && !mismo(t.creado_por, me) && !t.aviso_leido_por) ||
          (t.tipo !== 'DIRECTO' && t.estado === 'RECIBIDO' && ids.has(String(t.sucursal_origen_id)) && (txt(t.obs_recepcion) || t.diferencias === 'SI') && !t.obs_leida_por))),
        DIFERENCIAS: trps.filter(t => t.estado === 'RECIBIDO' && t.diferencias === 'SI' && t.diferencias_resueltas !== 'SI'),
        DIRECTOS: trps.filter(t => t.tipo === 'DIRECTO')
      };
      const tile = (v, tt, n, clase) => '<button class="tarjeta tile' + (fTrp.vista === v ? ' elegida' : '') + '" data-vista="' + v + '"><span>' + tt + '</span><b class="cifra' + (clase ? ' ' + clase : '') + '">' + n + '</b></button>';
      raiz.innerHTML = '<div class="titulo"><div><h1>Traspasos</h1><p>Envíos de los pedidos y traspasos directos entre sucursales de la empresa. ' +
        'Un <b>traspaso directo</b> (lo que se pidió por llamada) es inmediato: sale del origen y entra al destino al registrarlo.</p></div>' +
        (esAdmin() ? '<div class="acciones-fila"><button class="btn btn-principal" data-acc="directo">' + ic('mas') + 'Traspaso directo</button></div>' : '') + '</div>' +
        '<div class="tiles">' + tile('AQUI', 'En camino hacia aquí', grupos.AQUI.length, grupos.AQUI.length ? 'verde' : '') +
        tile('ALLA', 'Enviados en camino', grupos.ALLA.length) + tile('AVISOS', 'Avisos sin leer', grupos.AVISOS.length, grupos.AVISOS.length ? 'amarilla' : '') +
        tile('DIFERENCIAS', 'Diferencias por resolver', grupos.DIFERENCIAS.length, grupos.DIFERENCIAS.length ? 'roja' : '') + '</div>' +
        '<div class="filtros">' +
        (rol() === AG && a.empresas.length > 1 ? '<div class="campo corto"><label for="tpEmp">Empresa</label>' + lista('tpEmp', a.empresas.map(e => [e.id, e.nombre]), fTrp.empresaId) + '</div>' : '') +
        (misSucs.length > 1 ? '<div class="campo corto"><label for="tpSuc">Mi sucursal</label>' + lista('tpSuc', [['', 'Todas']].concat(misSucs.map(s => [s.id, nomSuc(s.id)])), fTrp.sucursalId) + '</div>' : '') +
        '<div class="campo corto"><label for="tpVista">Mostrar</label>' + lista('tpVista', VISTAS_TRP, fTrp.vista) + '</div>' +
        '<div class="campo"><label for="tpBuscar">Buscar</label><input class="entrada" id="tpBuscar" value="' + esc(fTrp.buscar) + '" placeholder="Número, sucursal o usuario" autocomplete="off"></div></div>' +
        '<div id="tpLista"></div>';
      const pintar = () => {
        const pal = norm(fTrp.buscar).split(/\s+/).filter(Boolean);
        const vista = (fTrp.vista === 'TODOS' ? trps : grupos[fTrp.vista] || trps).filter(t => !pal.length ||
          pal.every(w => norm([t.numero, nomSuc(t.sucursal_origen_id), nomSuc(t.sucursal_destino_id), nomU(t.enviado_por), nomU(t.recibido_por), (peds.get(String(t.pedido_id)) || {}).numero].join(' ')).indexOf(w) >= 0));
        const cont = $('#tpLista', raiz);
        if (!trps.length) { cont.innerHTML = vacio('swap', '<b>Todavía no hay traspasos.</b>' + (esAdmin() ? '' : '<br>Se crean al enviar un pedido.')); return; }
        if (!vista.length) { cont.innerHTML = vacio('search', 'Ningún traspaso en esta vista.'); return; }
        const mostrar = vista.slice(0, fTrp.limite);
        cont.innerHTML = '<div class="tabla-env"><table class="tabla"><thead><tr><th>Número</th><th>Enviado</th><th>De</th><th></th><th>A</th><th>Origen</th>' +
          '<th class="num">Productos</th><th>Recibido</th><th>Estado</th></tr></thead><tbody>' +
          mostrar.map(t => {
            const det = L.trpDet.get(String(t.id)) || [];
            const ped = peds.get(String(t.pedido_id));
            const avisoMio = grupos.AVISOS.indexOf(t) >= 0;
            return '<tr class="clic' + (anulado(t) ? ' inactivo' : '') + (avisoMio ? ' f8-mio' : '') + '" data-acc="ver" data-id="' + esc(t.id) + '"><td><b class="mono">' + esc(t.numero) + '</b>' + etiquetaEnvio(pend[t.id]) +
              (avisoMio ? ' <span class="etiqueta amarilla">Aviso</span>' : '') + '</td>' +
              '<td>' + esc(fechaHora(t.fecha_envio || t.creado_en)) + '<span class="sub">' + esc(nomU(t.enviado_por)) + '</span></td>' +
              '<td>' + esc(nomSuc(t.sucursal_origen_id)) + '</td><td class="f8-flecha">→</td><td>' + esc(nomSuc(t.sucursal_destino_id)) + '</td>' +
              '<td>' + (t.tipo === 'DIRECTO' ? 'Directo' : ped ? 'Pedido <span class="mono">' + esc(ped.numero) + '</span>' : 'Pedido') + '</td>' +
              '<td class="num">' + det.filter(d => n0(d.cantidad_enviada) > 0).length + '</td>' +
              '<td>' + (t.fecha_recepcion && t.estado === 'RECIBIDO' ? esc(fechaHora(t.fecha_recepcion)) + '<span class="sub">' + esc(nomU(t.recibido_por)) + '</span>' : '—') + '</td>' +
              '<td>' + etqTraspaso(t) + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (vista.length > mostrar.length ? '<div class="mas-centro"><button class="btn btn-borde" data-acc="mas">Mostrar más (' + (vista.length - mostrar.length) + ')</button></div>' : '');
      };
      pintar();
      const iB = $('#tpBuscar', raiz);
      iB.oninput = () => { fTrp.buscar = iB.value; fTrp.limite = 50; pintar(); };
      $('#tpVista', raiz).onchange = e => { fTrp.vista = e.target.value; fTrp.limite = 50; pintar(); $$('[data-vista]', raiz).forEach(x => x.classList.toggle('elegida', x.dataset.vista === fTrp.vista)); };
      if ($('#tpEmp', raiz)) $('#tpEmp', raiz).onchange = e => { fTrp.empresaId = e.target.value; fTrp.sucursalId = ''; App.refrescarContexto(); };
      if ($('#tpSuc', raiz)) $('#tpSuc', raiz).onchange = e => { fTrp.sucursalId = e.target.value; App.refrescarContexto(); };
      raiz.onclick = ev => {
        const t = ev.target.closest('[data-vista]');
        if (t) { fTrp.vista = t.dataset.vista; $('#tpVista', raiz).value = fTrp.vista; fTrp.limite = 50; pintar(); $$('[data-vista]', raiz).forEach(x => x.classList.toggle('elegida', x.dataset.vista === fTrp.vista)); return; }
        const b = ev.target.closest('[data-acc]');
        if (!b) return;
        if (b.dataset.acc === 'directo') return formDirecto({ empresaId: fTrp.empresaId });
        if (b.dataset.acc === 'ver') return verTraspaso(b.dataset.id);
        if (b.dataset.acc === 'mas') { fTrp.limite += 100; pintar(); }
      };
    }
  });

  // ============================================================
  //  VER TRASPASO
  // ============================================================
  async function verTraspaso(id) {
    const t = await Datos.obtener('TRASPASOS', id);
    if (!t) return App.aviso('Traspaso no encontrado. Sincronice e intente de nuevo.', 'error');
    const det = (await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
    const ped = t.pedido_id ? await Datos.obtener('PEDIDOS', t.pedido_id) : null;
    const c = await Catalogo.cargar();
    const nomSuc = nomSucDe(await sucursalesPorId());
    const nomU = await nombresUsuarios();
    const { ids } = await misSucursales();
    const motE = await lista2('MOTIVO_ENVIO', MOTIVO_ENVIO_DEF), motR = await lista2('MOTIVO_RECEPCION', MOTIVO_RECEP_DEF);
    const me = yo();
    const directo = t.tipo === 'DIRECTO';
    const recibido = t.estado === 'RECIBIDO';
    const RES = { DEVUELTO: 'Devuelto / corregido en el origen', PERDIDA: 'Registrado como pérdida / sin cambios' };
    const filas = det.map((d, k) => {
      const pr = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '', unidad: '' };
      const env = n0(d.cantidad_enviada), rec = txt(d.cantidad_recibida) === '' ? null : n0(d.cantidad_recibida);
      const dif = rec === null ? 0 : red(rec - env, 3);
      return '<tr' + (dif ? ' class="f8-menos"' : '') + '><td>' + (k + 1) + '</td><td><b>' + esc(pr.nombre) + '</b><span class="sub mono">' + esc(pr.codigo) + '</span></td>' +
        (!directo ? '<td class="num">' + (n0(d.cantidad_solicitada) ? fmt(d.cantidad_solicitada) : '—') + '</td>' : '') +
        '<td class="num"><b>' + fmt(env) + '</b> <small class="suave">' + esc(unidadTxt(pr)) + '</small>' +
        (d.motivo_envio ? '<span class="sub txt-amarillo">' + esc(nombreDe(motE, d.motivo_envio)) + '</span>' : '') + (d.sin_stock === 'SI' ? '<span class="sub txt-amarillo">sin stock en el sistema</span>' : '') + '</td>' +
        '<td class="num">' + (rec === null ? '—' : '<b' + (dif ? ' class="txt-rojo"' : '') + '>' + fmt(rec) + '</b>') +
        (dif ? '<span class="sub txt-rojo">' + (dif < 0 ? 'Faltó ' : 'Sobró ') + fmt(Math.abs(dif)) + (d.motivo_recepcion ? ' · ' + esc(nombreDe(motR, d.motivo_recepcion)) : '') + '</span>' : '') +
        (d.resolucion ? '<span class="sub">' + esc(RES[d.resolucion] || d.resolucion) + '</span>' : '') + '</td></tr>';
    }).join('');
    const html = '<div class="f8-cab-doc"><div><b class="mono">' + esc(t.numero) + '</b> ' + etqTraspaso(t) + '</div>' +
      '<div class="f8-ruta-txt">' + esc(nomSuc(t.sucursal_origen_id)) + ' <span>→</span> ' + esc(nomSuc(t.sucursal_destino_id)) + '</div></div>' +
      '<div class="dato-grid f8-datos-doc">' +
      '<div><span>' + (directo ? 'Registró' : 'Envió') + '</span><b>' + esc(nomU(t.enviado_por) || nomU(t.creado_por)) + '</b><small>' + esc(fechaHora(t.fecha_envio)) + '</small></div>' +
      '<div><span>Recibió</span><b>' + (recibido ? esc(nomU(t.recibido_por)) : '—') + '</b><small>' + (recibido ? esc(fechaHora(t.fecha_recepcion)) : t.estado === 'EN_CAMINO' ? 'En camino' : '') + '</small></div>' +
      '<div><span>Origen</span><b>' + (directo ? 'Traspaso directo' : ped ? 'Pedido ' + esc(ped.numero) : 'Pedido') + '</b></div>' +
      (directo && t.aviso_leido_por ? '<div><span>Aviso leído por</span><b>' + esc(nomU(t.aviso_leido_por)) + '</b></div>' : '') +
      (anulado(t) ? '<div class="f8-col2"><span>Anulado por ' + esc(nomU(t.anulado_por)) + '</span><b class="txt-rojo">' + esc(t.motivo_anulacion || '') + '</b></div>' : '') + '</div>' +
      (txt(t.observacion) ? '<div class="msg msg-info"><b>Nota:</b> ' + esc(t.observacion) + '</div>' : '') +
      (txt(t.obs_recepcion) ? '<div class="msg msg-aviso"><b>Mensaje de quien recibió:</b> ' + esc(t.obs_recepcion) + (t.obs_leida_por ? '<small class="sub">Leído por ' + esc(nomU(t.obs_leida_por)) + '</small>' : '') + '</div>' : '') +
      '<div class="tabla-env"><table class="tabla compacta"><thead><tr><th>#</th><th>Producto</th>' + (!directo ? '<th class="num">Pedido</th>' : '') +
      '<th class="num">Enviado</th><th class="num">Recibido</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<p class="nota">Cantidades en unidades.</p>';
    const b = [{ t: 'Cerrar' }, { t: 'PDF', clase: 'btn-borde', accion: () => { pdfTraspaso(t.id); return false; } }];
    if (ped) b.push({ t: 'Ver pedido', clase: 'btn-borde', accion: () => { verPedido(ped.id); return true; } });
    if (t.estado === 'EN_CAMINO' && (esAdmin() || (rolAtiende() && ids.has(String(t.sucursal_origen_id))))) b.push({ t: 'Anular el envío', clase: 'btn-peligro', accion: () => { anularTraspaso(t); return true; } });
    if (directo && recibido && esAdmin()) b.push({ t: 'Anular', clase: 'btn-peligro', accion: () => { anularTraspaso(t); return true; } });
    if (t.estado === 'EN_CAMINO' && rolAtiende() && ids.has(String(t.sucursal_destino_id))) b.push({ t: 'Confirmar recepción', clase: 'btn-principal', accion: () => { formRecepcion(t.id); return true; } });
    if (directo && !anulado(t) && rolAtiende() && ids.has(String(t.sucursal_origen_id)) && !mismo(t.creado_por, me) && !t.aviso_leido_por) {
      b.push({ t: 'Marcar como leído', clase: 'btn-principal', accion: async () => { await marcarLeido(t, 'aviso'); return true; } });
    }
    if (!directo && recibido && ids.has(String(t.sucursal_origen_id)) && (txt(t.obs_recepcion) || t.diferencias === 'SI') && !t.obs_leida_por) {
      b.push({ t: 'Marcar como leído', clase: 'btn-principal', accion: async () => { await marcarLeido(t, 'obs'); return true; } });
    }
    if (esAdmin() && recibido && t.diferencias === 'SI' && t.diferencias_resueltas !== 'SI') b.push({ t: 'Resolver diferencias', clase: 'btn-principal', accion: () => { resolverDiferencias(t.id); return true; } });
    modalAncho({ titulo: (directo ? 'Traspaso directo ' : 'Envío ') + t.numero, html: html, botones: b });
  }

  // ============================================================
  //  TRASPASO DIRECTO (solo administradores): inmediato
  // ============================================================
  async function formDirecto(op) {
    if (!esAdmin()) return App.aviso('Solo un administrador hace traspasos directos.', 'info');
    const empresaId = op.empresaId || (App.contexto.empresa && App.contexto.empresa.id) || '';
    const todas = (await Datos.listar('SUCURSALES', s => s.estado !== 'INACTIVO' && mismo(s.empresa_id, empresaId)))
      .sort((x, y) => (y.es_central === 'SI') - (x.es_central === 'SI') || String(x.nombre).localeCompare(String(y.nombre), 'es'));
    if (todas.length < 2) return App.aviso('La empresa necesita al menos dos sucursales.', 'error');
    const nomSuc = nomSucDe(new Map(todas.map(s => [String(s.id), s])));
    let destino = (todas.find(s => App.contexto.sucursal && mismo(s.id, App.contexto.sucursal.id)) || todas[todas.length - 1]).id;
    let origen = (todas.find(s => s.es_central === 'SI' && !mismo(s.id, destino)) || todas.find(s => !mismo(s.id, destino))).id;
    let lineas = [], uid = 0, stO = new Map();
    const opcs = excluir => todas.filter(s => !mismo(s.id, excluir)).map(s => [s.id, nomSuc(s.id)]);
    const html = '<p class="nota">Para mercadería que ya llegó (por ejemplo, pedida por llamada). Es <b>inmediato</b>: sale de la sucursal de origen y entra a la de destino al guardar. ' +
      'Se avisa a la sucursal de origen.</p>' +
      '<div class="f8-ruta"><div class="campo"><label for="tdOrigen">Sale de (tiene los productos)</label><select class="entrada" id="tdOrigen"></select></div>' +
      '<div class="f8-ruta-flecha" aria-hidden="true">→</div>' +
      '<div class="campo"><label for="tdDestino">Entra a (recibe)</label><select class="entrada" id="tdDestino"></select></div></div>' +
      '<div id="tdBuscador"></div><div id="tdLineas" class="f8-lineas"></div>' +
      campo('tdObs', 'Observación (opcional)', '', { area: true, attrs: ' maxlength="300" placeholder="Ej. Pedido por teléfono a Juan"' }) + '<div class="f-msg"></div>';
    const f = modalAncho({ titulo: 'Traspaso directo', html: html, cerrable: false, botones: [
      { t: 'Cancelar', accion: async () => !lineas.length || await App.confirmar('Descartar', 'Se perderán los productos agregados.', 'Descartar', 'btn-peligro') },
      { t: 'Registrar traspaso', clase: 'btn-principal', accion: m => guardar(m) }] });
    const pintarSelects = () => {
      $('#tdOrigen', f).innerHTML = opcs(destino).map(o => '<option value="' + esc(o[0]) + '"' + (mismo(o[0], origen) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
      $('#tdDestino', f).innerHTML = opcs(origen).map(o => '<option value="' + esc(o[0]) + '"' + (mismo(o[0], destino) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
    };
    const pintarLineas = () => {
      const cont = $('#tdLineas', f);
      if (!lineas.length) { cont.innerHTML = '<div class="dv-vacio">' + ic('lista') + '<span>Agregue los productos que pasan de una sucursal a la otra.</span></div>'; return; }
      cont.innerHTML = '<div class="tabla-env"><table class="tabla compacta f8-tabla-lineas"><thead><tr><th>#</th><th>Producto</th><th>Cantidad</th><th class="num">Stock en origen</th><th></th></tr></thead><tbody>' +
        lineas.map((l, k) => {
          const so = stO.get(String(l.p.id)) || 0, u = red(n0(l.cantidad) * Catalogo.factor(l.p, l.presentacion), 3);
          return '<tr data-l="' + l.uid + '"><td>' + (k + 1) + '</td><td><b>' + esc(l.p.nombre) + '</b><span class="sub mono">' + esc(l.p.codigo) + '</span></td>' +
            '<td><div class="f8-cant"><input class="entrada num-in" inputmode="decimal" data-cant value="' + esc(fmt(l.cantidad)) + '">' + lista('tdp' + l.uid, opcionesPres(l.p), l.presentacion, ' data-pres') + '</div>' +
            (l.presentacion !== 'UNIDAD' ? '<span class="sub">= ' + fmt(u) + ' ' + esc(unidadTxt(l.p)) + '</span>' : '') +
            (u > so ? '<span class="sub txt-amarillo">⚠ El origen queda con stock negativo en el sistema</span>' : '') + '</td>' +
            '<td class="num"><span class="f8-st' + (so <= 0 ? ' cero' : '') + '">' + fmt(so) + '</span></td>' +
            '<td class="acc"><button type="button" class="btn btn-icono" data-quitar title="Quitar">' + icoX('quitar') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    };
    const agregar = (p, pres) => {
      const ya = lineas.find(l => mismo(l.p.id, p.id) && l.presentacion === (pres || 'UNIDAD'));
      if (ya) ya.cantidad = red(n0(ya.cantidad) + 1, 3); else lineas.push({ uid: ++uid, p: p, presentacion: pres || 'UNIDAD', cantidad: 1 });
      pintarLineas();
    };
    const bus = buscador($('#tdBuscador', f), { sucursal: () => origen, destino: () => destino, alElegir: agregar });
    const cambiar = async (fn, sel, antes) => {
      if (lineas.length && !(await App.confirmar('Cambiar de sucursal', 'Se quitarán los productos agregados.', 'Cambiar'))) { sel.value = antes; return; }
      fn(); lineas = []; bus.reiniciar(); pintarSelects(); stO = await Catalogo.stocks(origen); pintarLineas();
    };
    $('#tdOrigen', f).onchange = e => cambiar(() => { origen = e.target.value; }, e.target, origen);
    $('#tdDestino', f).onchange = e => cambiar(() => { destino = e.target.value; }, e.target, destino);
    $('#tdLineas', f).addEventListener('change', e => {
      const tr = e.target.closest('[data-l]'); if (!tr) return;
      const l = lineas.find(x => String(x.uid) === tr.dataset.l); if (!l) return;
      if (e.target.matches('[data-cant]')) l.cantidad = num(e.target.value);
      if (e.target.matches('[data-pres]')) l.presentacion = e.target.value;
      pintarLineas();
    });
    $('#tdLineas', f).addEventListener('click', e => {
      const b = e.target.closest('[data-quitar]'); if (!b) return;
      lineas = lineas.filter(x => String(x.uid) !== b.closest('[data-l]').dataset.l); pintarLineas();
    });
    pintarSelects();
    stO = await Catalogo.stocks(origen);
    pintarLineas();
    bus.foco();

    async function guardar(m) {
      try {
        $$('[data-cant]', m).forEach(i => { const l = lineas.find(x => String(x.uid) === i.closest('[data-l]').dataset.l); if (l) l.cantidad = num(i.value); });
        if (!lineas.length) return mensaje(m, 'Agregue al menos un producto.');
        const mal = lineas.find(l => !(n0(l.cantidad) > 0));
        if (mal) return mensaje(m, 'Escriba una cantidad mayor que 0 para «' + mal.p.nombre + '».');
        const neg = lineas.filter(l => n0(l.cantidad) * Catalogo.factor(l.p, l.presentacion) > (stO.get(String(l.p.id)) || 0) + 0.0001);
        if (!(await App.confirmar('Registrar el traspaso', 'Sale de ' + nomSuc(origen) + ' y entra a ' + nomSuc(destino) + ' (' + lineas.length + ' producto(s)) en este momento.' +
          (neg.length ? ' ⚠ ' + neg.length + ' producto(s) quedarán con stock negativo en el origen (se avisará al administrador).' : ''), 'Registrar'))) return false;
        const id = U.uuid(), numero = await Datos.numero('TRP', origen), ahora = U.ahoraISO();
        const regs = [{ tabla: 'TRASPASOS', fila: { id: id, numero: numero, empresa_id: empresaId, sucursal_origen_id: origen, sucursal_destino_id: destino, pedido_id: '',
          fecha_envio: ahora, enviado_por: yo(), fecha_recepcion: ahora, recibido_por: yo(), observacion: txt($('#tdObs', m).value), estado: 'RECIBIDO', tipo: 'DIRECTO',
          diferencias: 'NO', diferencias_resueltas: '' } }];
        lineas.forEach((l, k) => {
          const factor = Catalogo.factor(l.p, l.presentacion), u = red(n0(l.cantidad) * factor, 3), detId = U.uuid();
          regs.push({ tabla: 'TRASPASOS_DETALLE', fila: { id: detId, traspaso_id: id, producto_id: l.p.id, cantidad_enviada: u, cantidad_recibida: u, observacion: '',
            presentacion: l.presentacion, cantidad: n0(l.cantidad), factor: factor, cantidad_solicitada: '', sin_stock: u > (stO.get(String(l.p.id)) || 0) + 0.0001 ? 'SI' : 'NO',
            motivo_envio: '', motivo_recepcion: '', orden: k + 1 } });
          const mv = (suc, tipo, cant) => regs.push({ tabla: 'MOVIMIENTOS', fila: { id: U.uuid(), fecha: ahora, empresa_id: empresaId, sucursal_id: suc, producto_id: l.p.id,
            tipo: tipo, cantidad: cant, documento_tipo: 'TRASPASO', documento_id: id, documento_numero: numero, detalle_id: detId, observacion: 'Traspaso directo' } });
          mv(origen, 'TRASPASO_SALIDA', -u);
          mv(destino, 'TRASPASO_ENTRADA', u);
        });
        await Datos.guardarVarios(regs);
        App.aviso('Traspaso ' + numero + ' registrado: el stock ya pasó a ' + nomSuc(destino), 'ok', 7);
        if (navigator.onLine && window.Sync) Sync.programar(1);
        await App.refrescarContexto();
        return true;
      } catch (e) { console.error(e); return mensaje(m, e.message || String(e)); }
    }
  }

  // ============================================================
  //  PDF: PEDIDO y GUÍA DE TRASPASO (sin precios ni costos)
  // ============================================================
  async function empresaDe(id) { return (await Datos.obtener('EMPRESAS', id)) || App.contexto.empresa || {}; }

  async function pdfPedido(id) {
    if (!window.PDFDoc || !PDFDoc.motor) return App.aviso('Falta actualizar js/fase7-pdf.js (Fase 8).', 'error', 7);
    const M = PDFDoc.motor;
    return M.conCarga('Preparando el PDF del pedido…', async () => {
      const p = await Datos.obtener('PEDIDOS', id);
      const det = (await Datos.listar('PEDIDOS_DETALLE', d => mismo(d.pedido_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
      const trp = p.traspaso_id ? await Datos.obtener('TRASPASOS', p.traspaso_id) : null;
      const tdet = trp ? new Map((await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, trp.id))).map(d => [String(d.producto_id), d])) : new Map();
      const c = await Catalogo.cargar();
      const sucs = await sucursalesPorId(), nomSuc = nomSucDe(sucs), nomU = await nombresUsuarios();
      const e = await empresaDe(p.empresa_id), suc = sucs.get(String(p.sucursal_solicita_id)) || {};
      const numCorto = String(p.numero || '').split('-').pop();
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'PEDIDO', numero: numCorto });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: p.urgente === 'SI' ? 'PEDIDO URGENTE' : 'PEDIDO',
        lineas: ['N.º ' + numCorto, 'Fecha: ' + fechaHora(p.fecha || p.creado_en)].concat(p.fecha_requerida ? ['Para el: ' + fechaTxt(p.fecha_requerida)] : []) });
      if (anulado(p)) M.anulado(H, 'ANULADO: ' + (p.motivo_anulacion || ''));
      if (p.estado === 'RECHAZADO') M.anulado(H, 'RECHAZADO: ' + (p.motivo_rechazo || ''));
      M.datos(H, [['Pide', nomSuc(p.sucursal_solicita_id)], ['A', nomSuc(p.sucursal_atiende_id)], ['Hizo el pedido', nomU(p.creado_por)],
        ['Encargado', nomU(p.asignado_a) || '—'], ['Estado', (EST_PED[p.estado] || ['', p.estado])[1]], ['Envío', trp ? trp.numero : '—']]);
      const conEnv = !!trp;
      const cols = [{ t: '#', w: 20, a: 'r' }, { t: 'Código', w: 64 }, { t: 'Producto', w: 0 }, { t: 'Pedido', w: 110 }, { t: 'Unidades', w: 54, a: 'r' }]
        .concat(conEnv ? [{ t: 'Enviado', w: 50, a: 'r' }, { t: 'Recibido', w: 52, a: 'r' }] : []);
      const filas = det.map((d, k) => {
        const pr = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '', unidad: '' };
        const t = tdet.get(String(d.producto_id));
        return [String(k + 1), [{ t: pr.codigo, s: 7.5 }], [{ t: pr.nombre, b: true }, { t: [c.nombreMarca(pr.marca_id), pr.unidad].filter(Boolean).join(' · '), s: 7.5, c: H.gris }],
          textoPres(pr, d.presentacion || 'UNIDAD', d.cantidad || d.cantidad_solicitada), fmt(d.cantidad_solicitada)]
          .concat(conEnv ? [t ? fmt(t.cantidad_enviada) : '—', t && txt(t.cantidad_recibida) !== '' ? fmt(t.cantidad_recibida) : '—'] : []);
      });
      M.tabla(H, cols, filas, { cebra: true });
      if (txt(p.observacion)) { M.subtitulo(H, 'Observación'); H.parrafo(p.observacion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9.5); H.y += 6; }
      if (trp && txt(trp.obs_recepcion)) { M.subtitulo(H, 'Mensaje de quien recibió'); H.parrafo(trp.obs_recepcion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9.5); H.y += 6; }
      M.firmas(H, ['Pidió', nomU(p.creado_por)], ['Atendió', nomU(p.asignado_a)]);
      M.pies(H);
      H.pdf.setTitle('Pedido ' + numCorto);
      M.entregar(await H.pdf.save(), M.nombreArchivo('Pedido ' + numCorto + ' - ' + nomSuc(p.sucursal_solicita_id)), { mensaje: 'Pedido ' + p.numero + ' · ' + (e.nombre || '') });
      return true;
    });
  }

  async function pdfTraspaso(id) {
    if (!window.PDFDoc || !PDFDoc.motor) return App.aviso('Falta actualizar js/fase7-pdf.js (Fase 8).', 'error', 7);
    const M = PDFDoc.motor;
    return M.conCarga('Preparando la guía de traspaso…', async () => {
      const t = await Datos.obtener('TRASPASOS', id);
      const det = (await Datos.listar('TRASPASOS_DETALLE', d => mismo(d.traspaso_id, id))).sort((a, b) => n0(a.orden) - n0(b.orden));
      const ped = t.pedido_id ? await Datos.obtener('PEDIDOS', t.pedido_id) : null;
      const c = await Catalogo.cargar();
      const sucs = await sucursalesPorId(), nomSuc = nomSucDe(sucs), nomU = await nombresUsuarios();
      const e = await empresaDe(t.empresa_id), suc = sucs.get(String(t.sucursal_origen_id)) || {};
      const numCorto = String(t.numero || '').split('-').pop();
      const directo = t.tipo === 'DIRECTO';
      const H = await M.nuevaHoja({ empresa: e, suc: suc, titulo: 'TRASPASO', numero: numCorto });
      H.pagina();
      await M.cabecera(H, { empresa: e, suc: suc, logo: M.logoDe(e), titulo: directo ? 'TRASPASO DIRECTO' : 'GUÍA DE TRASPASO',
        lineas: ['N.º ' + numCorto, 'Enviado: ' + fechaHora(t.fecha_envio)].concat(t.estado === 'RECIBIDO' ? ['Recibido: ' + fechaHora(t.fecha_recepcion)] : ['En camino']) });
      if (anulado(t)) M.anulado(H, 'ANULADO: ' + (t.motivo_anulacion || ''));
      M.datos(H, [['Sale de', nomSuc(t.sucursal_origen_id)], ['Entra a', nomSuc(t.sucursal_destino_id)], ['Envió', nomU(t.enviado_por)],
        ['Recibió', t.estado === 'RECIBIDO' ? nomU(t.recibido_por) : '—'], ['Origen', directo ? 'Traspaso directo' : 'Pedido ' + (ped ? ped.numero : '')],
        ['Estado', (EST_TRP[t.estado] || ['', t.estado])[1]]]);
      const conRec = t.estado === 'RECIBIDO' && !directo;
      const cols = [{ t: '#', w: 20, a: 'r' }, { t: 'Código', w: 64 }, { t: 'Producto', w: 0 }, { t: 'Cantidad', w: 110 }, { t: 'Unidades', w: 54, a: 'r' }]
        .concat(conRec ? [{ t: 'Llegó', w: 48, a: 'r' }] : [], [{ t: 'Revisado', w: 52, a: 'c' }]);
      const filas = det.filter(d => n0(d.cantidad_enviada) > 0 || n0(d.cantidad_recibida) > 0).map((d, k) => {
        const pr = c.porId.get(String(d.producto_id)) || { nombre: '(producto)', codigo: '', unidad: '' };
        const dif = conRec && Math.abs(n0(d.cantidad_recibida) - n0(d.cantidad_enviada)) > 0.0001;
        return [String(k + 1), [{ t: pr.codigo, s: 7.5 }], [{ t: pr.nombre, b: true }, { t: [c.nombreMarca(pr.marca_id), pr.unidad].filter(Boolean).join(' · '), s: 7.5, c: H.gris }],
          textoPres(pr, d.presentacion || 'UNIDAD', d.cantidad || d.cantidad_enviada), fmt(d.cantidad_enviada)]
          .concat(conRec ? [[{ t: fmt(d.cantidad_recibida), b: dif, c: dif ? H.rojo : null }]] : [], ['[   ]']);
      });
      M.tabla(H, cols, filas, { cebra: true });
      const sinEnviar = det.filter(d => n0(d.cantidad_enviada) === 0 && n0(d.cantidad_solicitada) > 0);
      if (sinEnviar.length) H.parrafo('No se enviaron: ' + sinEnviar.map(d => (c.porId.get(String(d.producto_id)) || {}).nombre || '').join(', ') + '.', M.MARGEN, M.ANCHO - 2 * M.MARGEN, 8.5, H.f.i, H.gris);
      if (txt(t.observacion)) { M.subtitulo(H, 'Nota del envío'); H.parrafo(t.observacion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9.5); H.y += 6; }
      if (txt(t.obs_recepcion)) { M.subtitulo(H, 'Mensaje de quien recibió'); H.parrafo(t.obs_recepcion, M.MARGEN, M.ANCHO - 2 * M.MARGEN, 9.5); H.y += 6; }
      M.firmas(H, ['Entregué conforme', nomU(t.enviado_por)], ['Recibí conforme', t.estado === 'RECIBIDO' ? nomU(t.recibido_por) : '']);
      M.pies(H);
      H.pdf.setTitle('Traspaso ' + numCorto);
      M.entregar(await H.pdf.save(), M.nombreArchivo('Traspaso ' + numCorto + ' - ' + nomSuc(t.sucursal_origen_id) + ' a ' + nomSuc(t.sucursal_destino_id)),
        { mensaje: 'Traspaso ' + t.numero + ' · ' + (e.nombre || '') });
      return true;
    });
  }

  // ============================================================
  //  "EN CAMINO" EN BUSCAR PRODUCTO Y STOCK
  // ============================================================
  let camCache = { suc: '', t: 0, m: new Map() };
  async function marcarEnCamino() {
    if (App.actual() !== 'buscar' || !App.contexto.sucursal) return;
    const tarjetas = $$('.prod-tarjeta[data-id]:not(.otra-suc):not([data-f8])');
    if (!tarjetas.length) return;
    const suc = String(App.contexto.sucursal.id);
    if (camCache.suc !== suc || Date.now() - camCache.t > 20000) camCache = { suc: suc, t: Date.now(), m: await enCamino(suc) };
    tarjetas.forEach(b => {
      b.setAttribute('data-f8', '1');
      const n = camCache.m.get(String(b.dataset.id));
      if (!n) return;
      const info = $('.prod-info', b);
      if (info) info.insertAdjacentHTML('beforeend', '<small class="f8-camino-etq" title="Enviado desde otra sucursal; entra al stock cuando se confirme la recepción">🚚 En camino: <b>' + fmt(n) + '</b></small>');
    });
  }
  window.addEventListener('datos-actualizados', () => { camCache.t = 0; });

  // ============================================================
  //  INICIO: panel "Pedidos y traspasos" con los avisos del usuario
  // ============================================================
  let pintandoInicio = false;
  async function pintarInicio() {
    if (pintandoInicio || App.actual() !== 'inicio') return;
    const cont = document.getElementById('contenido');
    if (!cont || !cont.firstChild || cont.querySelector('#f8Inicio')) return;
    pintandoInicio = true;
    try {
      const l = await avisos();
      if (!l.length || App.actual() !== 'inicio' || cont.querySelector('#f8Inicio')) return;
      const urg = l.filter(a => a.urgente).length;
      const div = document.createElement('div');
      div.id = 'f8Inicio';
      div.className = 'tarjeta f8-inicio' + (urg ? ' urgente' : '');
      div.innerHTML = '<h3>' + ic('camion') + 'Pedidos y traspasos <span class="f8-badge ' + (urg ? 'rojo' : 'verde') + '">' + l.length + '</span></h3>' +
        '<ul>' + l.slice(0, 8).map(a => '<li' + (a.urgente ? ' class="urgente"' : '') + '><span>' + (a.urgente ? '🔴 ' : '') + esc(a.texto) + '</span>' +
          '<span class="f8-inicio-acc">' + (a.descartable ? '<button type="button" class="btn btn-chico btn-borde" data-f8-ok="' + esc(a.id) + '">Entendido</button>' : '') +
          '<button type="button" class="btn btn-chico ' + (a.urgente ? 'btn-peligro' : 'btn-principal') + '" data-f8-ver="' + esc(a.pedido ? 'P:' + a.pedido : 'T:' + a.traspaso) + '">Ver</button></span></li>').join('') + '</ul>' +
        (l.length > 8 ? '<p class="nota">Y ' + (l.length - 8) + ' más en Pedidos / Traspasos.</p>' : '');
      const ref = cont.querySelector('.tarjeta, section, .rejilla');
      if (ref && ref.parentNode) ref.parentNode.insertBefore(div, ref); else cont.appendChild(div);
    } catch (e) { console.warn('Logística en Inicio:', e); } finally { pintandoInicio = false; }
  }
  document.addEventListener('click', ev => {
    const v = ev.target.closest && ev.target.closest('[data-f8-ver]');
    if (v) { const [k, id] = v.dataset.f8Ver.split(':'); return k === 'P' ? verPedido(id) : verTraspaso(id); }
    const ok = ev.target.closest && ev.target.closest('[data-f8-ok]');
    if (ok) { const s = leerVistos(); s.add(ok.dataset.f8Ok); guardarVistos(s); const x = document.getElementById('f8Inicio'); if (x) x.remove(); pintarInicio(); repintarAvisos(); }
  });
  (function () {
    let p = false;
    new MutationObserver(() => {
      if (p) return; p = true;
      setTimeout(() => {
        p = false;
        pintarInicio();
        marcarEnCamino();
        const m = document.querySelector('.menu .usuario .avatar');
        if (m && !m.querySelector('.f8-badge') && !m.dataset.f8) { m.dataset.f8 = '1'; repintarAvisos(); }   // menú recién dibujado
      }, 150);
    }).observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('datos-actualizados', () => { const x = document.getElementById('f8Inicio'); if (x && App.actual() === 'inicio') { x.remove(); pintarInicio(); } });
  })();

  window.F8 = {
    verPedido: verPedido, verTraspaso: verTraspaso, editorPedido: editorPedido, formDirecto: formDirecto, formEnvio: formEnvio, formRecepcion: formRecepcion,
    anularTraspaso: anularTraspaso, resolverDiferencias: resolverDiferencias, pdfPedido: pdfPedido, pdfTraspaso: pdfTraspaso,
    enCamino: enCamino, avisos: avisos, pintarAvisos: pintarAvisos, sonar: sonar
  };
})();
