// Service Worker — Meniu 🇮🇹 (GastroGlass)
// Crește versiunea ori de câte ori modifici HTML-ul, ca să se actualizeze cache-ul.
const VERSION = 'v1';
const SHELL_CACHE = 'meniu-shell-' + VERSION;
const RUNTIME_CACHE = 'meniu-runtime-' + VERSION;

// Resurse externe necesare aplicației (scripturi, fonturi, icon)
const EXTERNAL_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap',
  'https://github.com/markyz1337/food-menu-eur/raw/refs/heads/main/icon.png'
];

// Pagina aplicației (relativ la locația sw.js)
const APP_SHELL = ['./'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // no-cors => acceptă și răspunsuri opaque de pe CDN-uri
    await Promise.allSettled([
      ...APP_SHELL.map(u => cache.add(new Request(u, { cache: 'reload' }))),
      ...EXTERNAL_ASSETS.map(async u => {
        const res = await fetch(new Request(u, { mode: 'no-cors' }));
        await cache.put(u, res);
      })
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nu interceptăm Supabase — datele sunt gestionate de snapshot-ul din localStorage
  if (url.hostname.endsWith('supabase.co')) return;

  // Navigare (pagina HTML): rețea mai întâi, cu fallback pe cache
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }

  // Fonturi Google (fișierele propriu-zise): cache-first
  if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req));
    return;
  }

  // Restul (scripturi CDN, CSS fonturi, icon, resurse same-origin):
  // stale-while-revalidate
  event.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(req, { signal: controller.signal });
    clearTimeout(timer);
    if (res && res.ok) cache.put('./', res.clone());
    return res;
  } catch (e) {
    const cached =
      (await cache.match(req, { ignoreSearch: true })) ||
      (await cache.match('./')) ||
      (await cache.match('./index.html'));
    if (cached) return cached;
    return new Response('Offline și pagina nu este în cache.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return new Response('', { status: 504 });
  }
}

async function staleWhileRevalidate(req) {
  const shell = await caches.open(SHELL_CACHE);
  const runtime = await caches.open(RUNTIME_CACHE);
  const cached = (await shell.match(req)) || (await runtime.match(req));

  const network = fetch(req)
    .then(res => {
      if (res && (res.ok || res.type === 'opaque')) {
        runtime.put(req, res.clone());
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    network; // actualizează în fundal
    return cached;
  }
  const res = await network;
  return res || new Response('', { status: 504 });
}
