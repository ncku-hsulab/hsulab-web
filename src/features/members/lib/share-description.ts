import type { SiteLocale } from "@/lib/i18n/locales";

const LIMIT = 160;
const chars = (text: string) => Array.from(text);

/** Cuts on a character boundary (never inside a surrogate pair) and marks the cut. */
function clip(text: string, length: number) {
  const all = chars(text);
  return all.length <= length ? text : `${all.slice(0, Math.max(0, length - 1)).join("")}…`;
}

/**
 * The link-preview line for a member: 「職稱・研究方向或簡介・n 篇相關論文」, or in English
 * "Title · interests or bio · n related papers". Only what the profile shows; empty parts
 * are left out, and the middle part gives way so the whole fits in about 160 characters.
 */
export function memberShareDescription(
  locale: SiteLocale,
  member: {
    displayName: string;
    title: string | null;
    researchInterests: string | null;
    bioText: string | null;
    paperCount: number;
  },
): string {
  const separator = locale === "en" ? " · " : "・";
  const title = member.title?.trim() || null;
  const papers =
    member.paperCount > 0
      ? locale === "en"
        ? `${member.paperCount} related ${member.paperCount === 1 ? "paper" : "papers"}`
        : `${member.paperCount} 篇相關論文`
      : null;
  // Interests are written as a list ("視覺定位、深度學習" or one per line).
  const interests = (member.researchInterests ?? "")
    .split(/[,，、;；\n]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .join(locale === "en" ? ", " : "、");
  const about = (interests || member.bioText || "").replace(/\s+/g, " ").trim();
  const fixed = [title, papers].filter(Boolean).join(separator);
  const room = LIMIT - chars(fixed).length - (fixed ? chars(separator).length : 0);
  const parts = [title, about && room > 8 ? clip(about, room) : null, papers].filter(Boolean);
  return clip(parts.join(separator), LIMIT) || member.displayName;
}
