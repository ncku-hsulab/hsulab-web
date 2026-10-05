// Browser side of Web Push: ask permission, subscribe this device with the site's VAPID
// public key, and hand the subscription to the server. iOS allows it only in the
// installed (Home Screen) app.

export type PushSupport = "supported" | "unsupported" | "install-first" | "denied";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "install-first";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "unsupported";
  return Notification.permission === "denied" ? "denied" : "supported";
}

function applicationServerKey(base64: string) {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/workspace");
  return existing ?? navigator.serviceWorker.register("/workspace-sw.js", { scope: "/workspace" });
}

export async function currentPushEndpoint(): Promise<string | null> {
  if (pushSupport() !== "supported") return null;
  const subscription = await (await registration()).pushManager.getSubscription();
  return subscription?.endpoint ?? null;
}

/** A readable device name for the settings list, e.g. "iPhone · Safari". */
export function deviceLabel() {
  const agent = navigator.userAgent;
  const device = /iPhone/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Macintosh/.test(agent)
          ? "Mac"
          : /Windows/.test(agent)
            ? "Windows"
            : "電腦";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "瀏覽器";
  return `${device} · ${browser}`;
}

export async function subscribePush(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return null;
  const subscription = await (
    await registration()
  ).pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(publicKey),
  });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null;
  return {
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    label: deviceLabel(),
  };
}

export async function unsubscribePush(): Promise<string | null> {
  const subscription = await (await registration()).pushManager.getSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  return endpoint;
}
