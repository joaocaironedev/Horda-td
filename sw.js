/* =====================================================================
   HORDA DEFENSE 3D — sw.js (Service Worker)
   - Pré-cacheia os arquivos essenciais + Three.js da CDN.
   - Cache-first para tudo (jogo 100% offline após a 1ª visita online).
   - Atualiza o cache em segundo plano (stale-while-revalidate) quando há rede.
   IMPORTANTE: sempre que alterar arquivos do jogo, aumente CACHE_VERSION.
   ===================================================================== */

const CACHE_VERSION = 'v1.1.1';
const CACHE_NAME = `horda-td-${CACHE_VERSION}`;

const THREE_VERSION = '0.187.0';
const THREE_CDN = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build`;

/** Arquivos obrigatórios: se algum falhar, a instalação falha (garante consistência). */
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/main.js',
  './js/config.js',
  './js/SaveManager.js',
  './js/SkinCatalog.js',
  './js/Maps.js',
  './js/Models.js',
  './js/Engine.js',
  './js/Audio.js',
  './js/World.js',
  './js/Entities.js',
  './js/Game.js',
  './js/UI.js',
  `${THREE_CDN}/three.module.js`,
  `${THREE_CDN}/three.core.js`, // three.module.js importa este arquivo (desde a r171)
];

/**
 * Arquivos extras futuros. São cacheados "se existirem": um 404 aqui
 * NÃO quebra a instalação. Ao criar um módulo novo, adicione-o aqui
 * (ou em CORE_ASSETS) e aumente CACHE_VERSION.
 */
const OPTIONAL_ASSETS = [];

// ---------- INSTALL: pré-cache ----------
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    // Opcionais: um por um, ignorando os que ainda não existem
    await Promise.all(OPTIONAL_ASSETS.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (res.ok) await cache.put(url, res);
      } catch (_) { /* arquivo ainda não existe ou sem rede */ }
    }));
    await self.skipWaiting(); // ativa a nova versão imediatamente
  })());
});

// ---------- ACTIVATE: limpa caches antigos ----------
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('horda-td-') && k !== CACHE_NAME).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

// ---------- FETCH: cache-first + atualização em segundo plano ----------
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isThreeCdn = url.href.startsWith(THREE_CDN);
  if (!isSameOrigin && !isThreeCdn) return; // não intercepta outros domínios

  // Navegação (abrir o app): sempre responde com index.html do cache se offline
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE_NAME);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./'));
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: isSameOrigin });

    // Atualização em segundo plano (só para arquivos locais; a CDN é versionada/imutável)
    const network = fetch(req).then((res) => {
      if (res && res.ok && (isSameOrigin || res.type === 'cors')) {
        cache.put(req, res.clone());
      }
      return res;
    }).catch(() => null);

    if (cached) {
      if (isSameOrigin) event.waitUntil(network);
      return cached;
    }
    const res = await network;
    return res || new Response('Offline e arquivo não encontrado no cache.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});

// ---------- Mensagens da página (ex.: forçar atualização) ----------
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'GET_VERSION') event.source?.postMessage({ type: 'SW_VERSION', version: CACHE_VERSION });
});
