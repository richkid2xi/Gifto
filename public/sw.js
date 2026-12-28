/* Staavlo service worker for the /connect PWA scope. */
const CONNECT_SCOPE = "/connect";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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
    data: { url: payload.url || CONNECT_SCOPE },
    tag: payload.tag || "gifto",
    requireInteraction: Boolean(payload.requireInteraction),
    ...payload.options,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || CONNECT_SCOPE;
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

self.addEventListener("fetch", (event) => {
  // Pass-through: do not intercept anything; the SW only handles push/notification events.
  // Returning nothing keeps the request untouched.
  if (event.request.method !== "GET") return;
  if (event.request.mode !== "navigate") return;
});
