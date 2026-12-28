/**
 * ============================================================
 *  SINCRONIZACIÓN + FUNCIONES DE DATOS PARA LAS PANTALLAS
 * ============================================================
 *  Sync.ejecutar()  → 1) SUBE lo pendiente  2) BAJA lo nuevo (con la sesión al día)
 *  Se ejecuta sola: al abrir la app, al volver internet, cada X minutos
 *  y unos segundos después de guardar algo.
 *
 *  Fase 7.8:
 *   - Red: sabe si hay internet DE VERDAD (prueba hasta el servidor; un WiFi sin internet = sin internet).
 *   - "Trabajar sin conexión" (Red.ponerManual(true)): no sincroniza sola; cada 10 minutos, si hay internet
 *     y cambios sin enviar, avisa (evento "recordar-sync").
 *   - Más rápida: 2 llamadas (subir + bajar) o 1 si no hay nada que enviar; la sesión viene en la respuesta.
 *   - Servidor ocupado: reintenta solo (Api.llamar) y, si sigue ocupado, vuelve a intentar en 20–40 s
 *     sin mostrarlo como error.
 *   - Progreso: Sync.estado.paso / Sync.estado.pasos y un mensaje claro al terminar (con el tiempo que tardó).
 *
 *  Datos.*  → lo que usan las pantallas
 *    Datos.listar('PRODUCTOS', f => f.estado === 'ACTIVO')
 *    Datos.guardar('CLIENTES', { razon_social: 'Juan' })          (crea id, fechas, usuario…)
 *    Datos.guardarVarios([{ tabla, fila }, ...])                    (todo o nada)
 *    Datos.anular('VENTAS', id, 'motivo')
 *    Datos.numero('V', sucursalId)   → 'V-SUC01-D02-000015'
 *    Datos.stock(sucursalId, productoId)  → unidades
 * ============================================================
 */
(function () {
  'use strict';

  const emitir = (tipo, detalle) => window.dispatchEvent(new CustomEvent(tipo, { detail: detalle || {} }));
  const PREF_SIN_CONEXION = 'ferreteria_sin_conexion';
  const MIN_RECORDAR = 10;   // minutos entre avisos "hay internet: sincronice"

  // ============================================================
  //  RED: ¿hay internet de verdad? ¿el usuario eligió trabajar sin conexión?
  // ============================================================
  const Red = {
    conectado: navigator.onLine,
    comprobadoEn: 0,
    manual: (function () { try { return localStorage.getItem(PREF_SIN_CONEXION) === '1'; } catch (e) { return false; } })(),
    _ultimoRecordatorio: 0,

    /** Prueba hasta el servidor (cada 20 s como máximo, salvo forzar). */
    async comprobar(forzar) {
      if (!navigator.onLine) { Red.poner(false); return false; }
      if (!forzar && Date.now() - Red.comprobadoEn < 20000) return Red.conectado;
      Red.poner(await Api.ping(8));
      return Red.conectado;
    },
    poner(v) {
      Red.comprobadoEn = Date.now();
      if (Red.conectado !== v) { Red.conectado = v; emitir('red', { online: v }); }
    },
    /** true = trabajar sin conexión (no sincroniza sola). */
    ponerManual(v) {
      Red.manual = !!v;
      try { localStorage.setItem(PREF_SIN_CONEXION, v ? '1' : '0'); } catch (e) { /* nada */ }
      Red._ultimoRecordatorio = Date.now();
      emitir('red', { online: Red.conectado, manual: Red.manual });
      if (!v) Sync.programar(1);
      else Sync.poner('modo_offline', 'Trabajando sin conexión: todo se guarda en este equipo.');
    },
    /** 'sin_internet' | 'manual' | 'con_internet' */
    situacion() {
      if (!navigator.onLine || !Red.conectado) return 'sin_internet';
      return Red.manual ? 'manual' : 'con_internet';
    },
    texto() {
      return { sin_internet: 'Sin internet', manual: 'Sin conexión (elegido)', con_internet: 'Con internet' }[Red.situacion()];
    }
  };

  const Sync = {
    corriendo: false,
    estado: { estado: 'inactivo', mensaje: '', en: '' },
    _temporizador: null,
    _intervalo: null,
    _vigia: null,

    poner(estado, mensaje, extra) {
      Sync.estado = Object.assign({ estado: estado, mensaje: mensaje || '', en: U.ahoraISO() }, extra || {});
      emitir('sync-estado', Sync.estado);
    },

    /** Programa una sincronización en unos segundos (agrupa varios guardados). */
    programar(segundos) {
      clearTimeout(Sync._temporizador);
      Sync._temporizador = setTimeout(() => Sync.ejecutar(), (segundos || 3) * 1000);
    },

    iniciarAutomatica() {
      window.addEventListener('online', async () => { await Red.comprobar(true); Sync.programar(1); });
      window.addEventListener('offline', () => { Red.poner(false); Sync.poner('sin_red', 'Sin internet. Todo se guarda en el equipo.'); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { Red.comprobar(); Sync.programar(1); } });
      clearInterval(Sync._intervalo);
      // Cada X minutos (+ hasta 60 s al azar: así los equipos no sincronizan todos al mismo tiempo)
      const cada = (window.CONFIG.SYNC_CADA_MINUTOS || 5) * 60000 + Math.floor(Math.random() * 60000);
      Sync._intervalo = setInterval(() => { if (!document.hidden) Sync.ejecutar(); }, cada);
      // Vigía de la red: cada minuto. Si no hay internet, prueba si volvió; en "sin conexión" recuerda sincronizar.
      clearInterval(Sync._vigia);
      Sync._vigia = setInterval(Sync.vigilar, 60000);
      Red.comprobar(true);
      if (Red.manual) Sync.poner('modo_offline', 'Trabajando sin conexión: todo se guarda en este equipo.');
    },

    async vigilar() {
      if (document.hidden || !Sesion.actual || !Sesion.local) return;
      const c = await Sesion.local.contarSalida();
      const estabaSin = !Red.conectado;
      if (estabaSin || (Red.manual && c.pendientes)) await Red.comprobar(true);
      if (estabaSin && Red.conectado && !Red.manual) Sync.programar(1);   // volvió el internet
      if (Red.manual && c.pendientes && Red.conectado && Date.now() - Red._ultimoRecordatorio >= MIN_RECORDAR * 60000) {
        Red._ultimoRecordatorio = Date.now();
        emitir('recordar-sync', { pendientes: c.pendientes });
      }
    },

    /**
     * opciones.completo = true → vuelve a descargar todo
     * opciones.forzar = true → sincroniza aunque esté en "trabajar sin conexión" (botón Sincronizar ahora)
     * Devuelve un resumen { subidos, conflictos, errores, bajados, segundos }
     */
    async ejecutar(opciones) {
      opciones = opciones || {};
      // 7.8.2: si ya hay una sincronización en curso y el usuario PIDIÓ una (Sincronizar ahora / Descargar todo),
      // se espera a que termine y se hace la suya (antes se ignoraba y solo se veía "Recibiendo cambios…").
      if (Sync.corriendo && (opciones.completo || opciones.forzar) && Sync._enCurso) {
        try { await Sync._enCurso; } catch (e) { /* nada */ }
      }
      const u = Sesion.actual;
      if (!u || Sync.corriendo) return null;
      let listo;
      Sync._enCurso = new Promise(r => { listo = r; });
      try { return await Sync._ejecutar(opciones, u); } finally { listo(); }
    },

    async _ejecutar(opciones, u) {
      if (Red.manual && !opciones.forzar && !opciones.completo) { Sync.poner('modo_offline', 'Trabajando sin conexión: todo se guarda en este equipo.'); return null; }
      if (!navigator.onLine) { Red.poner(false); Sync.poner('sin_red', 'Sin internet. Todo se guarda en el equipo.'); return null; }
      if (!u.token) { Sync.poner('requiere_login', 'Inicie sesión de nuevo (con internet) para sincronizar.'); emitir('requiere-login'); return null; }

      Sync.corriendo = true;
      const t0 = Date.now();
      const res = { subidos: 0, conflictos: 0, errores: 0, bajados: 0, segundos: 0 };
      const L = Sesion.local;
      const ocupado = paso => (n, total) => Sync.poner('sincronizando', 'El servidor está atendiendo a otro equipo… reintentando (' + n + ' de ' + total + ')', { paso: paso, pasos: 2 });
      try {
        let sesion = null;
        // 1) SUBIR lo pendiente, por lotes
        const lote = window.CONFIG.SYNC_LOTE || 500;
        const totalPend = (await L.salida('PENDIENTE')).length;
        let vuelta = 0, enviadosYa = 0;
        for (;;) {
          const pend = (await L.salida('PENDIENTE')).slice(0, lote);
          if (!pend.length || vuelta++ > 50) break;
          Sync.poner('sincronizando', 'Enviando ' + (totalPend > pend.length ? (enviadosYa + 1) + '–' + (enviadosYa + pend.length) + ' de ' + totalPend : pend.length) + ' registro(s)…', { paso: 1, pasos: 2 });
          const enviados = pend.map(p => ({ tabla: p.tabla, clave: p.clave, fila: p.fila }));
          const r = await Api.llamar('subir', { registros: enviados.map(e => ({ tabla: e.tabla, fila: e.fila })) }, u.token, { alReintentar: ocupado(1) });
          if (r.sesion) sesion = r.sesion;
          const a = await L.aplicarResultados(enviados, r.resultados || []);
          res.subidos += a.ok; res.conflictos += a.conflictos; res.errores += a.errores;
          enviadosYa += pend.length;
          if (pend.length < lote) break;
        }

        // Pendientes de OTROS usuarios de este equipo (si su sesión sigue vigente)
        await Sync.subirOtrosUsuarios(u.usuario_id);

        // 2) BAJAR lo que cambió (trae también la sesión al día)
        Sync.poner('sincronizando', opciones.completo ? 'Descargando todos los datos…' : 'Recibiendo cambios…', { paso: 2, pasos: 2 });
        const desde = opciones.completo ? '' : ((await L.meta('servidor_en')) || '');
        const b = await Api.llamar('bajar', { desde: desde }, u.token, { segundos: 300, alReintentar: ocupado(2) });
        sesion = b.sesion || sesion;
        if (!sesion) sesion = (await Api.llamar('sesion', {}, u.token, { segundos: 30 })).sesion;   // servidor antiguo
        await Sesion.refrescarDesdeServidor(sesion);
        res.bajados = await L.guardarDelServidor(b.tablas, b.completo);
        // Fase 12.5.11: si cambió su permiso para ver el precio de adquisición, se vuelven a bajar los productos de la sucursal (con o sin ese dato)
        if (['VENDEDOR', 'CAJERO'].indexOf(sesion.rol) >= 0) {
          const ve = sesion.ve_costo ? 'SI' : 'NO';
          if (((await L.meta('ve_costo')) || 'NO') !== ve) {
            if (!b.completo) {
              const c = await Api.llamar('bajar', { desde: '', tablas: ['PRODUCTOS_SUCURSAL'] }, u.token, { segundos: 300, alReintentar: ocupado(2) });
              await L.guardarDelServidor({ PRODUCTOS_SUCURSAL: c.tablas.PRODUCTOS_SUCURSAL || [] }, true);
            }
            await L.meta('ve_costo', ve);
          }
        }
        await L.meta('servidor_en', b.servidor_en);
        await L.meta('ultimo_sync_en', U.ahoraISO());
        res.segundos = Math.max(1, Math.round((Date.now() - t0) / 1000));
        await L.meta('ultimo_resultado', res);
        Red.poner(true);

        const txt = 'Sincronizado en ' + res.segundos + ' s' + (res.subidos ? ' · enviados ' + res.subidos : '') +
          (res.bajados ? ' · recibidos ' + res.bajados : '') + (res.errores ? ' · ' + res.errores + ' con error (vea Sincronización)' : '');
        Sync.poner(res.errores ? 'con_errores' : 'ok', txt);
        emitir('datos-actualizados', res);
        return res;
      } catch (e) {
        await Sync.manejarError(e);
        return null;
      } finally {
        Sync.corriendo = false;
        emitir('pendientes-cambiaron');
      }
    },

    async manejarError(e) {
      switch (e.codigo) {
        case 'SIN_RED':
          Red.poner(false);
          Sync.poner('sin_red', e.message + ' Todo queda guardado en el equipo.'); break;
        case 'OCUPADO': {
          const s = 20 + Math.floor(Math.random() * 20);
          Sync.poner('reintentando', 'El servidor está atendiendo a otros equipos. Se volverá a intentar en ' + s + ' s (lo guardado no se pierde).');
          Sync.programar(s); break;
        }
        case 'SESION_INVALIDA':
          await Sesion.marcarSesionVencida();
          Sync.poner('requiere_login', e.message); emitir('requiere-login'); break;
        case 'USUARIO_INACTIVO':
        case 'DISPOSITIVO_BLOQUEADO':
          await Sesion.marcarSesionVencida();
          Sync.poner('bloqueado', e.message); emitir('bloqueado', { mensaje: e.message }); break;
        default:
          Sync.poner('error', 'No se pudo sincronizar: ' + (e.message || 'error desconocido') + '. Lo guardado sigue en el equipo.');
      }
    },

    async subirOtrosUsuarios(activoId) {
      const otros = (await DB.Sistema.usuarios()).filter(x => x.usuario_id !== activoId && x.token);
      for (const o of otros) {
        const L = DB.Local(o.usuario_id);
        const pend = (await L.salida('PENDIENTE')).slice(0, window.CONFIG.SYNC_LOTE || 500);
        if (!pend.length) continue;
        try {
          const enviados = pend.map(p => ({ tabla: p.tabla, clave: p.clave, fila: p.fila }));
          const r = await Api.llamar('subir', { registros: enviados.map(e => ({ tabla: e.tabla, fila: e.fila })) }, o.token);
          await L.aplicarResultados(enviados, r.resultados || []);
        } catch (e) {
          if (e.codigo === 'SESION_INVALIDA') { o.token = ''; o.sesion_vencida = true; await DB.Sistema.guardarUsuario(o); }
        }
      }
    }
  };

  // ============================================================
  //  DATOS: funciones para las pantallas
  // ============================================================
  // Pestañas que no usan "id" como clave
  const SIN_ID = ['CONFIG', 'ROLES', 'LISTAS', 'STOCK_ACTUAL'];

  const Datos = {
    listar: (tabla, filtro) => Sesion.local.listar(tabla, filtro),
    obtener: (tabla, clave) => Sesion.local.obtener(tabla, clave),
    stock: (sucursalId, productoId) => Sesion.local.stock(sucursalId, productoId),

    /** Completa id, fechas, usuario y dispositivo. */
    async preparar(tabla, fila) {
      const u = Sesion.actual;
      const ahora = U.ahoraISO();
      const f = Object.assign({}, fila);
      const dispId = await DB.Sistema.dispositivoId();
      let previo = null;
      if (f.id) previo = await Sesion.local.obtener(tabla, f.id);
      else if (SIN_ID.indexOf(tabla) < 0) f.id = U.uuid();
      if (!previo) {
        if (!f.creado_en) f.creado_en = ahora;
        if (!f.creado_por) f.creado_por = u.usuario_id;
        if (!f.dispositivo_id) f.dispositivo_id = dispId;
      }
      f.actualizado_en = ahora;
      f.actualizado_por = u.usuario_id;
      return f;
    },

    async guardar(tabla, fila) {
      const f = await Datos.preparar(tabla, fila);
      await Sesion.local.guardarLocal([{ tabla: tabla, fila: f }]);
      emitir('pendientes-cambiaron');
      Sync.programar();
      return f;
    },

    async guardarVarios(registros) {
      const lista = [];
      for (const r of registros) lista.push({ tabla: r.tabla, fila: await Datos.preparar(r.tabla, r.fila) });
      await Sesion.local.guardarLocal(lista);
      emitir('pendientes-cambiaron');
      Sync.programar();
      return lista.map(x => x.fila);
    },

    async anular(tabla, id, motivo) {
      if (!String(motivo || '').trim()) throw new Error('Escriba el motivo de la anulación.');
      return Datos.guardar(tabla, { id: id, estado: 'ANULADO', motivo_anulacion: String(motivo).trim(),
        anulado_por: Sesion.actual.usuario_id, anulado_en: U.ahoraISO() });
    },

    /** Número de documento: PREFIJO-SUCURSAL-DISPOSITIVO-000001 */
    async numero(tipo, sucursalId) {
      const suc = await Datos.obtener('SUCURSALES', sucursalId);
      if (!suc || !suc.codigo) throw new Error('La sucursal no tiene código (ej. SUC01).');
      const disp = (Sesion.actual.dispositivo && Sesion.actual.dispositivo.codigo) || (await DB.Sistema.get('dispositivo_codigo'));
      if (!disp) throw new Error('Este equipo aún no tiene código. Inicie sesión con internet.');
      const n = await DB.Sistema.siguienteNumero(sucursalId, tipo);
      return tipo + '-' + suc.codigo + '-' + disp + '-' + String(n).padStart(6, '0');
    },

    /** Valor de la pestaña CONFIG */
    async config(clave, porDefecto) {
      const r = await Datos.obtener('CONFIG', clave);
      return r && r.valor !== '' ? String(r.valor) : porDefecto;
    },

    /** Opciones de una lista de la pestaña LISTAS (ordenadas) */
    async lista(nombre) {
      return (await Datos.listar('LISTAS', l => l.lista === nombre && l.estado !== 'INACTIVO'))
        .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
    }
  };

  window.Red = Red;
  window.Sync = Sync;
  window.Datos = Datos;
})();
