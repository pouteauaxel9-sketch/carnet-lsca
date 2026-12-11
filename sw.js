/**
 * sw.js — Service Worker du Carnet Formation
 *
 * ┌──────────────────────────────────────────────────────────────┐
 * │ POINT UNIQUE DE BUMP DE VERSION : la constante CACHE_VERSION │
 * │ ci-dessous. Change juste cette ligne à chaque déploiement    │
 * │ qui touche à app.js / *.js / styles.css / index.html.        │
 * └──────────────────────────────────────────────────────────────┘
 *
 * Comportement :
 *  - Nouveau CACHE_VERSION → nouveau STATIC_CACHE + RUNTIME_CACHE
 *  - install() : pré-cache les assets statiques
 *  - activate() : purge les anciens caches cfb-*
 *  - self.skipWaiting() → le nouveau SW ne reste pas en attente
 *  - self.clients.claim() → prend le contrôle des onglets ouverts
 *  - pwa.js écoute controllerchange → recharge la page automatiquement
 *
 * Stratégies :
 *  - HTML / CSS / JS : STALE-WHILE-REVALIDATE (cache instantané +
 *    revalidation en arrière-plan pour la prochaine visite)
 *  - feeds.json GitHub : network-first
 *  - APIs externes : network-only
 */

const CACHE_VERSION = 'v8.77.0-mode-terrain-saisies';
const STATIC_CACHE  = 'cfb-static-'  + CACHE_VERSION;
const RUNTIME_CACHE = 'cfb-runtime-' + CACHE_VERSION;

const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './error-log.js',
  './app-config.js',
  './app-core.js',
  './app-scoring.js',
  './app-feeds.js',
  './app-render-dashboard.js',
  './app-render-player.js',
  './app-actions.js',
  './app-boot.js',
  './auth-local.js',
  // evaluation-seance.js supprimé v8.15.0
  './roster.js',
  './import-licences.js',
  './excel-export.js',
  './team-view.js',
  // transverse-view.js supprimé v8.11.0
  './attendance.js',
  // injury.js supprimé v8.11.0
  // profiling.js supprimé v8.11.0
  // directeur-view.js supprimé v8.11.0
  './career.js',
  // weekly-focus.js supprimé v8.19.0
  // season-plan.js (ancien) supprimé v8.19.0 — recréé v8.50.0 ci-dessous
  // advanced-stats.js supprimé v8.11.0
  './ux-polish.js',
  './live-training.js',
  './sessions-history.js',
  './season-transition.js',
  './image-store.js',
  './sync-supabase.js',
  './backup.js',
  './fff-api.js',
  './config-fff.js',
  './match-stats.js',
  './pre-seance.js',
  './exercises-pack.js',
  './exercises-pack-axel.js',
  './schema-editor.js',
  './exercises-library.js',
  './season-plan.js',
  './pedago-book.js',
  './groups-analysis.js',
  // pdf-report.js, pdf-logos.js, feeds-form.js : fichiers supprimés v8.56.0
  './pwa.js',
  './manifest.json',
  './assets/logo-gj-lsca.png',
  './assets/logo-louverne-sports.png',
  // CDN
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
];

/* ── install ──────────────────────────────────────────────── */

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache =>
      Promise.all(
        STATIC_ASSETS.map(url =>
          cache.add(url).catch(err =>
            console.warn('SW: skip ' + url + ' (' + err.message + ')')
          )
        )
      )
    ).then(() => self.skipWaiting())
  );
});

/* ── activate ─────────────────────────────────────────────── */

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k.startsWith('cfb-') && k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

/* ── fetch ────────────────────────────────────────────────── */

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.hostname === 'localhost' && url.port && url.port !== '8000' && url.port !== '8080') return;

  // feeds.json GitHub : network-first
  if (url.hostname === 'raw.githubusercontent.com') {
    event.respondWith(networkFirst(req));
    return;
  }

  // APIs externes : network-only
  if (url.hostname.endsWith('.supabase.co') || url.hostname.endsWith('fff.fr')) {
    event.respondWith(fetch(req).catch(() => new Response('Offline', { status: 503 })));
    return;
  }

  // Netlify Functions : TOUJOURS network-only (jamais de cache, elles doivent
  // être exécutées à chaque appel, et un 403/503 ne doit JAMAIS être caché)
  if (url.pathname.startsWith('/.netlify/functions/')) {
    event.respondWith(fetch(req).catch(() => new Response(JSON.stringify({ error: 'offline' }), {
      status: 503, headers: { 'Content-Type': 'application/json' }
    })));
    return;
  }

  // data/standings.json : network-first (fallback cache si offline)
  // → les classements FFF mis à jour par GitHub Actions sont toujours visibles rapidement
  if (url.pathname.endsWith('/data/standings.json')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Proxys CORS publics : pareil, pas de cache
  if (url.hostname === 'corsproxy.io' || url.hostname === 'api.allorigins.win' || url.hostname === 'api.codetabs.com') {
    event.respondWith(fetch(req).catch(() => new Response('{"error":"proxy down"}', { status: 503 })));
    return;
  }

  // Tout le reste (HTML / CSS / JS / images) : stale-while-revalidate
  event.respondWith(staleWhileRevalidate(req));
});

/* ── stratégies ──────────────────────────────────────────── */

// STALE-WHILE-REVALIDATE : renvoie le cache immédiatement,
// et met à jour le cache en tâche de fond pour la prochaine fois.
async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);

  const networkPromise = fetch(req).then(res => {
    if (res.ok && res.type !== 'opaque') {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  }).catch(() => null);

  // Si on a du cache : servir tout de suite, revalider en parallèle
  if (cached) {
    networkPromise.then(() => {});
    return cached;
  }
  // Pas de cache : attendre le réseau
  const fresh = await networkPromise;
  if (fresh) return fresh;
  return new Response('Offline', { status: 503 });
}

async function networkFirst(req) {
  try {
    const fresh = await fetch(req);
    if (fresh.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(req, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await caches.match(req);
    if (cached) return cached;
    return new Response(JSON.stringify({ feeds: {}, offline: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

/* ── messages ────────────────────────────────────────────── */

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
