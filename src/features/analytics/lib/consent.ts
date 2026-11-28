/**
 * The visitor's analytics cookie choice. Without consent Umami counts without cookies, as
 * before; with consent a random first-party id (`hl_vid`) lets Umami recognise a returning
 * browser. The choice lives in localStorage and is asked again after 13 months. Pure helpers;
 * the browser glue is in the cookie notice and the tracker filter.
 */

export type ConsentChoice = "granted" | "denied";

export const consentStorageKey = "hl_analytics_consent";
export const visitorCookieName = "hl_vid";
/** Window event that reopens the notice (the footer's 「Cookie 設定」). */
export const cookieSettingsEvent = "hl:cookie-settings";
/** Window event fired after the visitor chooses. */
export const consentChangeEvent = "hl:cookie-consent";

/** About 13 months, the longest a consent or the id cookie lasts. */
export const consentLifetimeSeconds = 395 * 86400;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads a stored choice; malformed, unknown or expired values count as no choice. */
export function parseConsent(stored: string | null, now = Date.now()): ConsentChoice | null {
  if (!stored) return null;
  try {
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== "object") return null;
    const { choice, at } = value as { choice?: unknown; at?: unknown };
    if (choice !== "granted" && choice !== "denied") return null;
    if (typeof at !== "number" || at > now || now - at > consentLifetimeSeconds * 1000) return null;
    return choice;
  } catch {
    return null;
  }
}

export const serializeConsent = (choice: ConsentChoice, now = Date.now()) =>
  JSON.stringify({ choice, at: now });

/** The visitor id from a `document.cookie` string, if it is a well-formed id. */
export function visitorIdFrom(cookies: string): string | null {
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== visitorCookieName) continue;
    const value = rest.join("=");
    return uuid.test(value) ? value.toLowerCase() : null;
  }
  return null;
}

export function visitorCookie(id: string, secure: boolean) {
  return `${visitorCookieName}=${id}; Path=/; Max-Age=${consentLifetimeSeconds}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export const expiredVisitorCookie = `${visitorCookieName}=; Path=/; Max-Age=0; SameSite=Lax`;

/** Browser-only: the stored choice, or null when none, expired or storage is blocked. */
export function storedConsent(): ConsentChoice | null {
  try {
    return parseConsent(window.localStorage.getItem(consentStorageKey));
  } catch {
    return null;
  }
}

/** Browser-only: the id Umami may use, present only while consent stands. */
export function consentedVisitorId(): string | null {
  if (storedConsent() !== "granted") return null;
  return visitorIdFrom(document.cookie);
}

// randomUUID needs a secure context; plain-HTTP previews build a v4 id from random bytes.
function randomId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Browser-only: stores the choice and sets or clears the id cookie to match. */
export function saveConsent(choice: ConsentChoice): string | null {
  try {
    window.localStorage.setItem(consentStorageKey, serializeConsent(choice));
  } catch {
    // Without storage the choice holds for this page only; the notice asks again next time.
  }
  let id: string | null = null;
  if (choice === "granted") {
    id = visitorIdFrom(document.cookie) ?? randomId();
    document.cookie = visitorCookie(id, location.protocol === "https:");
  } else {
    document.cookie = expiredVisitorCookie;
  }
  window.dispatchEvent(new CustomEvent(consentChangeEvent, { detail: choice }));
  return id;
}
