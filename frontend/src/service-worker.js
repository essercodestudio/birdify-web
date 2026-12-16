/* eslint-disable no-restricted-globals */
// Service worker do Birdify (2026-12-15) — Workbox no padrão do CRA 5.
//
// Substitui o SW manual antigo (public/service-worker.js, cache "birdify-offline-v2"),
// que respondia tudo do cache e, depois de um deploy, gravava o index.html no
// lugar do JS antigo → app abria em branco. Agora:
// - só o build atual fica em cache (arquivos com hash, lista gerada no build);
// - navegação do app (qualquer rota) abre o index.html do build atual, inclusive offline;
// - /api, /socket.io e /uploads nunca passam pelo cache do SW;
// - versão nova espera o usuário tocar em "Atualizar" (componente UpdatePrompt).
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, createHandlerBoundToURL, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';

const LEGACY_CACHE = 'birdify-offline-v2';

clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/api\//, /^\/socket\.io/, /^\/uploads\//],
}));

// Migração única: quem ainda roda o SW antigo (sem aviso de atualização) troca
// sozinho; nas próximas versões a troca espera o toque em "Atualizar".
self.addEventListener('install', (event) => {
  event.waitUntil(caches.has(LEGACY_CACHE).then((legacy) => (legacy ? self.skipWaiting() : undefined)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete(LEGACY_CACHE));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
