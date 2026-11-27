import webpush from "web-push";

/**
 * Web Push (VAPID). The public key is given to browsers when they subscribe; the private
 * key stays in the server environment. iOS delivers only to Home Screen installs.
 */
export function pushPublicKey(): string | null {
  return process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY
    ? process.env.WEB_PUSH_PUBLIC_KEY
    : null;
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushPayload = {
  title: string;
  body: string;
  /** Site-relative deep link. */
  url: string;
  tag: string;
  /** Buttons the service worker shows; `token` authorizes them once. */
  actions?: { action: string; title: string }[];
  token?: string;
  /** Test pushes from 個人設定. */
  test?: boolean;
};

/** "gone": the browser dropped the subscription; delete it. */
export async function sendPush(
  target: PushTarget,
  payload: PushPayload,
): Promise<"sent" | "gone" | "retry" | "failed"> {
  const publicKey = pushPublicKey();
  if (!publicKey) return "failed";
  try {
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      {
        vapidDetails: {
          subject: process.env.WEB_PUSH_SUBJECT || "mailto:noreply@hsulab.net",
          publicKey,
          privateKey: process.env.WEB_PUSH_PRIVATE_KEY!,
        },
        TTL: 3600,
        urgency: "high",
        timeout: 10_000,
      },
    );
    return "sent";
  } catch (error) {
    const status =
      typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
    if (status === 404 || status === 410) return "gone";
    if (status === 400 || status === 403 || status === 413) return "failed";
    return "retry";
  }
}

/** Accept only browser push services over HTTPS, so the server never posts to arbitrary hosts. */
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      // Chrome/Android, Firefox, Safari/iOS and Edge (Windows) push services.
      [
        "fcm.googleapis.com",
        "push.services.mozilla.com",
        "push.apple.com",
        "notify.windows.com",
      ].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
}
