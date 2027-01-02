/* Staavlo service worker.
   Caches the static app shell only. It never caches API data, quotes,
   balances or auth nonces. */
const CACHE_NAME = "staavlo-shell-v1";
const SHELL_ASSETS = [
  "/",
  "/connect",
  "/manifest.webmanifest",
  "/staavlo-mark.svg",
  "/staavlo-mark-light.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

const NEVER_CACHE = [
  /\/api\//i,
  /quote/i,
  /balance/i,
  /nonce/i,
  /auth/i,
  /walletconnect/i,
  /solana-rpc/i,
];

function isPrivateRequest(url) {
  return NEVER_CACHE.some((pattern) => pattern.test(url.pathname) || pattern.test(url.href));
}

function isStaticAsset(url) {
  return /\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?|ico|webmanifest)$/i.test(url.pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Dynamic data, quotes, balances and auth always go straight to the network.
  if (isPrivateRequest(url)) return;

  // Navigations: network first, fall back to the cached shell.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          return response;
        })
        .catch(() =>
          caches.match(request).then((hit) => hit || caches.match("/connect") || caches.match("/")),
        ),
    );
    return;
  }

  // Static shell: cache first, then network and store a copy.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((hit) => {
        if (hit) return hit;
        return fetch(request).then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        });
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = payload.title || "Staavlo";
  const options = {
    body: payload.body || title,
    icon: payload.icon || "/icon-192.png",
    badge: payload.badge || "/icon-192.png",
    data: { url: payload.url || "/connect" },
    tag: payload.tag || "staavlo",
    requireInteraction: Boolean(payload.requireInteraction),
    ...payload.options,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/connect";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if (client.url.startsWith(targetUrl)) return;
          client.navigate(targetUrl);
          return;
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
