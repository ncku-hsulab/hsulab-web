const configured =
  import.meta.env.VITE_PORTAL_URL || (import.meta.env.DEV ? "http://127.0.0.1:5174" : "");

function portalOrigin(value: string): string {
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw new Error("VITE_PORTAL_URL must be an origin");
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))
  )
    throw new Error("VITE_PORTAL_URL requires HTTPS outside localhost");
  return url.origin;
}

export const portalUrl = configured ? portalOrigin(configured) : null;
