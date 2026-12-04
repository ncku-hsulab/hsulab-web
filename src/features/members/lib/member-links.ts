/** A member's public profile address, without the language prefix. */
export const memberPagePath = (slug: string) => `/members/${encodeURIComponent(slug)}`;

/** A stored member photo; `?t=` changes with the photo so caches never show an old one. */
export const memberPhotoPath = (memberId: string, kind: "avatar" | "portrait", updatedAt: Date) =>
  `/media/members/${encodeURIComponent(memberId)}/${kind}?t=${updatedAt.getTime()}`;

/** An old plain-text biography as the paragraphs the rich editor starts from. */
export function plainBioHtml(bio: string) {
  const escaped = bio
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
  return `<p>${escaped}</p>`;
}
