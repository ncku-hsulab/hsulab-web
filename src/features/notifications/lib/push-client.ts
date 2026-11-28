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

/** This browser's push endpoint, without registering anything (null when there is none). */
export async function existingPushEndpoint(): Promise<string | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration("/workspace");
  const subscription = await existing?.pushManager?.getSubscription();
  return subscription?.endpoint ?? null;
}

/**
 * Submit handler for the sign-out form: names this browser's push endpoint so the server
 * removes the device from the account. Sign-out never waits more than a second for it. The
 * menu holding the form may close (and unmount it) meanwhile, so a fresh form is posted.
 */
export function attachPushEndpointOnSubmit(event: {
  currentTarget: HTMLFormElement;
  preventDefault(): void;
}) {
  const action = event.currentTarget.action;
  event.preventDefault();
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000));
  void Promise.race([existingPushEndpoint().catch(() => null), timeout]).then((endpoint) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = action;
    form.hidden = true;
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = "pushEndpoint";
    field.value = endpoint ?? "";
    form.append(field);
    document.body.append(form);
    form.submit();
  });
}
