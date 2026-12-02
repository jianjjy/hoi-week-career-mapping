// Service worker: shows the "it's your turn" notification even when the page is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "HoI Week", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "HoI Week";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body: data.body || "",
        tag: data.tag || "queue",
        renotify: true,
        requireInteraction: !!data.urgent,
        vibrate: data.urgent ? [400, 200, 400, 200, 400] : [200],
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { url: data.url || "/" },
      });
      // Tell any open ticket page to refresh right away.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      windows.forEach((w) => w.postMessage({ type: "queue-update" }));
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).pathname === new URL(url, self.location.origin).pathname && "focus" in w) return w.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
