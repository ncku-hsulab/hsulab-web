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

/** Safari puts 分享 in its toolbar; other iOS browsers keep it beside the address bar. */
export const isIosSafari = (userAgent: string) =>
  /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(userAgent);
