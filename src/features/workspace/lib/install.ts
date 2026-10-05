/** Where the install guide should start; iPadOS reports a desktop Mac user agent. */
export function installPlatform(
  userAgent: string,
  maxTouchPoints: number,
): "ios" | "android" | "other" {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
    return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "other";
}

export const installDismissedKey = "hsulab.workspace.install-prompt";

/** Storage can be unavailable (private modes, blocked site data); treat that as "not dismissed". */
export function readInstallDismissed(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(installDismissedKey) === "dismissed";
  } catch {
    return false;
  }
}

export function writeInstallDismissed(storage: Pick<Storage, "setItem"> | undefined) {
  try {
    storage?.setItem(installDismissedKey, "dismissed");
  } catch {
    // The prompt simply returns next visit.
  }
}
