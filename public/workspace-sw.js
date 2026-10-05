// HsuLab workspace service worker. It makes the workspace installable and delivers Web
// Push notifications. It deliberately caches nothing: workspace pages are private and
// must always come from the server with the current session.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "HsuLab";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      icon: "/app/icon-192.png",
      badge: "/app/icon-192.png",
      lang: "zh-Hant",
      data: { url: typeof data.url === "string" ? data.url : "/workspace/calendar" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only same-origin links are followed; anything else opens the calendar.
  let url = new URL("/workspace/calendar", self.location.origin);
  try {
    const target = new URL(event.notification.data?.url ?? "", self.location.origin);
    if (target.origin === self.location.origin) url = target;
  } catch {
    // keep the calendar
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).pathname.startsWith("/workspace"));
      if (open) {
        await open.focus();
        return open.navigate(url.href);
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});
