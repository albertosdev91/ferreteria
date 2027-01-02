/**
 * Service worker: guarda los archivos de la app para que abra SIN internet.
 * Con internet: siempre trae la versión más nueva (y la guarda).
 * Sin internet: usa la copia guardada.
 * Al publicar una fase nueva, cambie VERSION y agregue los archivos nuevos a ARCHIVOS.
 */
const VERSION = 'ferreteria-v12.5.17';
const IMAGENES = 'ferreteria-imagenes';    // Fase 7.9: fotos ya vistas (se conservan entre versiones)
const MAX_IMAGENES = 600;
const ARCHIVOS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './css/fase6.css',
  './css/fase7.css',
  './css/fase8.css',
  './css/fase9.css',
  './css/fase10.css',
  './js/config.js',
  './js/db.js',
  './js/api.js',
  './js/sesion.js',
  './js/sync.js',
  './js/app.js',
  './js/fase4-organizacion.js',
  './js/escaner.js',
  './js/excel.js',
  './js/fase5-productos.js',
  './js/fase6-almacen.js',
  './js/fase6-importaciones.js',
  './js/fase7-ventas.js',
  './js/fase7-marcas.js',
  './js/fase7-red.js',
  './js/fase7-interfaz.js',
  './js/fase7-pdf.js',
  './js/fase7-editor.js',
  './js/fase8-logistica.js',
  './js/fase9-devoluciones.js',
  './js/fase10-reportes.js',
  './js/fase10-inventario.js',
  './js/fase10-documentos.js',
  './js/fase10-resumen.js',
  './js/fase10-vendedores.js',
  './js/fase105-archivo.js',
  './js/fase105-consulta.js',
  './js/fase106.js',
  './js/fase12.js',
  './js/fase12-menu.js',
  './js/fase122-documentos.js',
  './js/fase11-tienda.js',
  './js/lib/pdf-lib.min.js',
  './img/sin-imagen.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k !== VERSION && k !== IMAGENES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'actualizar') self.skipWaiting();
});

// ---------- Fase 7.9: imágenes de Google Drive ----------
// La primera vez se traen de internet y se guardan; después se muestran desde el equipo (también sin internet).
// Si no hay copia y no hay internet → la imagen "Sin imagen" de la app.
const esImagenDrive = url => url.hostname === 'lh3.googleusercontent.com' ||
  (url.hostname === 'drive.google.com' && /^\/(thumbnail|uc)/.test(url.pathname));

async function recortarImagenes(cache) {
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - MAX_IMAGENES; i++) await cache.delete(claves[i]);
}

async function imagenDrive(req) {
  const cache = await caches.open(IMAGENES);
  const guardada = await cache.match(req.url);
  if (guardada) return guardada;
  try {
    let resp;
    try {
      resp = await fetch(req.url, { mode: 'cors', credentials: 'omit' });   // copia que se puede guardar sin ocupar de más
    } catch (err) {
      resp = null;
    }
    if (resp && resp.ok) {
      cache.put(req.url, resp.clone()).then(() => recortarImagenes(cache)).catch(() => {});
      return resp;
    }
    return await fetch(req);   // el servidor no permite CORS: se muestra igual, sin guardar
  } catch (err) {
    const app = await caches.open(VERSION);
    return (await app.match('./img/sin-imagen.svg')) || new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'GET' && req.destination === 'image' && esImagenDrive(url)) {
    e.respondWith(imagenDrive(req));
    return;
  }
  // Solo archivos de la app (la API de Google no pasa por aquí)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const resp = await fetch(req, { signal: ctrl.signal, cache: 'no-cache' });
      clearTimeout(t);
      if (resp.ok) cache.put(req, resp.clone());
      return resp;
    } catch (err) {
      const guardado = await cache.match(req, { ignoreSearch: true }) ||
        (req.mode === 'navigate' ? await cache.match('./index.html') : null);
      if (guardado) return guardado;
      return new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
