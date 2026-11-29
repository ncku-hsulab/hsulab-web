// HsuLab workspace service worker. It makes the workspace installable and delivers Web
// Push notifications. It deliberately caches nothing: workspace pages are private and
// must always come from the server with the current session.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const fallback = "/workspace/calendar";

const inWorkspace = (pathname) => pathname === "/workspace" || pathname.startsWith("/workspace/");

/**
 * Only workspace pages are followed: anything else (another origin, the public site) would
 * open outside the installed app. Those open the calendar instead.
 */
function sameOrigin(value) {
  try {
    const target = new URL(value ?? "", self.location.origin);
    if (target.origin === self.location.origin && inWorkspace(target.pathname)) return target.href;
  } catch {
    // keep the fallback
  }
  return new URL(fallback, self.location.origin).href;
}

const text = (value, fallbackText = "") => (typeof value === "string" ? value : fallbackText);

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = text(data.title) || "HsuLab";
  // Action buttons (e.g. 接受／婉拒) come with the one-time token that authorizes them.
  const actions =
    Array.isArray(data.actions) && typeof data.token === "string"
      ? data.actions
          .filter(
            (item) => item && typeof item.action === "string" && typeof item.title === "string",
          )
          .slice(0, 2)
          .map((item) => ({ action: item.action, title: item.title }))
      : [];
  event.waitUntil(
    self.registration.showNotification(title, {
      body: text(data.body),
      tag: text(data.tag) || undefined,
      icon: "/app/icon-192.png",
      badge: "/app/icon-192.png",
      lang: "zh-Hant",
      actions,
      data: {
        url: text(data.url, fallback),
        token: actions.length ? data.token : null,
      },
    }),
  );
});

/**
 * Focus an open workspace window and take it to `url`, or open a new one (inside the
 * workspace's scope, so an installed app opens its own window). Public-site tabs are left
 * alone. The workspace moves there through its router (no reload, so a draft's leave-page
 * check still applies).
 */
async function openUrl(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((client) => inWorkspace(new URL(client.url).pathname));
  if (!open) return self.clients.openWindow(url);
  await open.focus().catch(() => undefined);
  if (open.url === url) return open;
  const target = new URL(url);
  open.postMessage({ type: "hsulab:navigate", url: target.pathname + target.search + target.hash });
  return open;
}

/** Runs an action button with the notification's one-time token (no cookies involved). */
async function act(notification, action) {
  const url = sameOrigin(notification.data?.url);
  const token = notification.data?.token;
  if (typeof token !== "string") return openUrl(url);
  try {
    const response = await fetch("/api/notifications/act", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, action }),
      credentials: "omit",
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok) return openUrl(sameOrigin(result?.url ?? url));
    // The outcome replaces the original notification (same tag).
    return self.registration.showNotification(text(result.title, "已完成"), {
      body: notification.title,
      tag: notification.tag || undefined,
      icon: "/app/icon-192.png",
      badge: "/app/icon-192.png",
      lang: "zh-Hant",
      data: { url: sameOrigin(result.url ?? url), token: null },
    });
  } catch {
    return openUrl(url);
  }
}

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  notification.close();
  event.waitUntil(
    event.action ? act(notification, event.action) : openUrl(sameOrigin(notification.data?.url)),
  );
});
