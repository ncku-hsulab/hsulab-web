/** The categories of "我的公開頁"; each has its own sub-page and URL (`?section=`). */
export const profileSections = ["basic", "contact", "photos", "bio", "works"] as const;
export type ProfileSection = (typeof profileSections)[number];

export const sectionLabels: Record<ProfileSection, string> = {
  basic: "基本資料",
  contact: "聯絡方式",
  photos: "照片",
  bio: "個人介紹",
  works: "公開成果",
};

export function parseProfileSection(value: unknown): ProfileSection | undefined {
  return profileSections.find((section) => section === value);
}

/** Visible characters of saved rich text, for "約 320 字" style summaries. */
export function textLength(html: string | null | undefined) {
  if (!html) return 0;
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, "").length;
}
