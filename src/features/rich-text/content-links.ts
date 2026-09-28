export function isAllowedContentHref(href: string): boolean {
  const value = href.trim();
  if (
    [...value].some(
      (char) =>
        char === "\\" ||
        char.trim() === "" ||
        char.charCodeAt(0) < 32 ||
        char.charCodeAt(0) === 127,
    )
  )
    return false;
  if (value.startsWith("#")) return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    return ["https:", "http:", "mailto:", "tel:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
