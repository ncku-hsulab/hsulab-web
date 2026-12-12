import { z } from "zod";
import type { SiteLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import { DEFAULT_SHARE_IMAGE, SITE_NAME } from "./share-meta";

/**
 * Homepage search and share metadata: the built-in defaults, an administrator's overrides
 * (null = default) and the validation both go through. Pure, so the settings page previews
 * exactly what the server will publish.
 */

// The lab's full name appears in metadata in English only, by the lab's decision.
export const LAB_FULL_NAME = "Health, Sports, and Uplift Lab";

export const seoLimits = {
  title: 70,
  description: 200,
  keywords: 20,
  keyword: 40,
  name: 80,
  alternates: 5,
} as const;
/** Lengths search results usually show in full; past these the counter turns to a warning. */
export const recommendedLength = {
  title: { zh: 32, en: 60 },
  description: { zh: 80, en: 160 },
} as const;

export type Organization = {
  name: Record<SiteLocale, string>;
  /** Other names besides the other language's, e.g. NCKU. */
  alternates: string[];
  url: string;
};
export type Affiliation = { university: Organization; college: Organization };
export type HomeMeta = { title: string; description: string; keywords: string[] };
export type ShareImageRef = { path: string; width: number; height: number; custom: boolean };
export type SiteSeo = {
  home: Record<SiteLocale, HomeMeta>;
  affiliation: Affiliation;
  shareImage: ShareImageRef;
};

export const defaultAffiliation: Affiliation = {
  university: {
    name: { zh: "國立成功大學", en: "National Cheng Kung University" },
    alternates: ["NCKU"],
    url: "https://www.ncku.edu.tw/",
  },
  college: {
    name: { zh: "敏求智慧運算學院", en: "Miin Wu School of Computing" },
    alternates: [],
    url: "https://computing.ncku.edu.tw/",
  },
};

/** Search terms in the page language; the lab's English names and short forms in both. */
export function defaultKeywords(locale: SiteLocale, affiliation: Affiliation = defaultAffiliation) {
  return [
    SITE_NAME,
    "HSU Lab",
    LAB_FULL_NAME,
    ...affiliation.university.alternates,
    affiliation.university.name[locale],
    ...affiliation.college.alternates,
    affiliation.college.name[locale],
  ];
}

export const keywordSeparator = (locale: SiteLocale) => (locale === "en" ? ", " : "、");

/** The stored row's override columns; everything optional. */
export type SeoOverrides = {
  homeTitleZh?: string | null;
  homeTitleEn?: string | null;
  homeDescriptionZh?: string | null;
  homeDescriptionEn?: string | null;
  keywordsZh?: unknown;
  keywordsEn?: unknown;
  universityNameZh?: string | null;
  universityNameEn?: string | null;
  universityAlternates?: unknown;
  universityUrl?: string | null;
  collegeNameZh?: string | null;
  collegeNameEn?: string | null;
  collegeAlternates?: unknown;
  collegeUrl?: string | null;
  shareImageUpdatedAt?: Date | string | null;
};

const storedList = z.array(z.string()).catch([]);
/** A JSON column that should hold a string list; anything else counts as unset. */
function listOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return storedList.parse(value);
}

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const SHARE_IMAGE_PATH = "/media/site/share-image";

/** Overrides on top of the defaults; any missing or malformed value falls back. */
export function resolveSiteSeo(row: SeoOverrides | null | undefined): SiteSeo {
  const r = row ?? {};
  const organization = (
    base: Organization,
    zh: string | null | undefined,
    en: string | null | undefined,
    alternates: unknown,
    url: string | null | undefined,
  ): Organization => ({
    name: { zh: zh || base.name.zh, en: en || base.name.en },
    alternates: listOf(alternates) ?? base.alternates,
    url: url || base.url,
  });
  const affiliation = {
    university: organization(
      defaultAffiliation.university,
      r.universityNameZh,
      r.universityNameEn,
      r.universityAlternates,
      r.universityUrl,
    ),
    college: organization(
      defaultAffiliation.college,
      r.collegeNameZh,
      r.collegeNameEn,
      r.collegeAlternates,
      r.collegeUrl,
    ),
  };
  const home = (locale: SiteLocale, title: unknown, description: unknown, keywords: unknown) => ({
    title: (typeof title === "string" && title) || messages[locale].meta.homeTitle,
    description:
      (typeof description === "string" && description) || messages[locale].meta.homeDescription,
    keywords: listOf(keywords) ?? defaultKeywords(locale, affiliation),
  });
  const imageAt = r.shareImageUpdatedAt ? new Date(r.shareImageUpdatedAt) : null;
  return {
    home: {
      zh: home("zh", r.homeTitleZh, r.homeDescriptionZh, r.keywordsZh),
      en: home("en", r.homeTitleEn, r.homeDescriptionEn, r.keywordsEn),
    },
    affiliation,
    shareImage:
      imageAt && !Number.isNaN(imageAt.getTime())
        ? { path: `${SHARE_IMAGE_PATH}?v=${imageAt.getTime()}`, ...SHARE_IMAGE_SIZE, custom: true }
        : {
            path: DEFAULT_SHARE_IMAGE.path,
            width: DEFAULT_SHARE_IMAGE.width,
            height: DEFAULT_SHARE_IMAGE.height,
            custom: false,
          },
  };
}

/* Validation for what an administrator saves. */

// C0/C1 controls and line or paragraph separators; normal spaces stay.
// oxlint-disable-next-line no-control-regex -- removing control characters is the point
const controlChars = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const clean = (value: string) => value.replace(controlChars, " ").replace(/\s+/g, " ").trim();
const text = (max: number) =>
  z
    .string()
    .transform(clean)
    .pipe(z.string().max(max, `最多 ${max} 個字`));
const requiredText = (max: number) => text(max).pipe(z.string().min(1, "不能空白"));
const list = (items: number, each: number) =>
  z
    .array(text(each))
    .max(items, `最多 ${items} 項`)
    .transform((values) => [...new Set(values.filter(Boolean))]);
const httpsUrl = z
  .string()
  .transform(clean)
  .pipe(
    z.string().refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
      } catch {
        return false;
      }
    }, "請填完整的 https:// 網址"),
  );

const organizationInput = z.strictObject({
  nameZh: requiredText(seoLimits.name),
  nameEn: requiredText(seoLimits.name),
  alternates: list(seoLimits.alternates, seoLimits.name),
  url: httpsUrl,
});

export const seoGroupInput = z.discriminatedUnion("group", [
  z.strictObject({
    group: z.literal("home"),
    titleZh: requiredText(seoLimits.title),
    titleEn: requiredText(seoLimits.title),
    descriptionZh: requiredText(seoLimits.description),
    descriptionEn: requiredText(seoLimits.description),
  }),
  z.strictObject({
    group: z.literal("keywords"),
    keywordsZh: list(seoLimits.keywords, seoLimits.keyword).optional(),
    keywordsEn: list(seoLimits.keywords, seoLimits.keyword).optional(),
  }),
  z.strictObject({
    group: z.literal("affiliation"),
    university: organizationInput,
    college: organizationInput,
  }),
]);
export type SeoGroupInput = z.input<typeof seoGroupInput>;
export type SeoGroup = SeoGroupInput["group"] | "image";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Leave untouched languages alone, including inherited names longer than the keyword limit. */
export function keywordChanges(
  saved: Record<SiteLocale, string[]>,
  draft: Record<SiteLocale, string[]>,
): SeoGroupInput {
  return {
    group: "keywords",
    ...(!same(saved.zh, draft.zh) && { keywordsZh: draft.zh }),
    ...(!same(saved.en, draft.en) && { keywordsEn: draft.en }),
  };
}

/** Null when the value equals the default, so later changes to the defaults still apply. */
const unlessDefault = <T>(value: T, fallback: T): T | null =>
  same(value, fallback) ? null : value;

/**
 * The columns a validated group writes. Values equal to the built-in default are stored as
 * null; keyword defaults follow the affiliation that is in effect.
 */
export function overridesFor(
  input: z.output<typeof seoGroupInput>,
  current: SiteSeo,
): Record<string, string | string[] | null> {
  switch (input.group) {
    case "home":
      return {
        homeTitleZh: unlessDefault(input.titleZh, messages.zh.meta.homeTitle),
        homeTitleEn: unlessDefault(input.titleEn, messages.en.meta.homeTitle),
        homeDescriptionZh: unlessDefault(input.descriptionZh, messages.zh.meta.homeDescription),
        homeDescriptionEn: unlessDefault(input.descriptionEn, messages.en.meta.homeDescription),
      };
    case "keywords":
      return {
        ...(input.keywordsZh && {
          keywordsZh: unlessDefault(input.keywordsZh, defaultKeywords("zh", current.affiliation)),
        }),
        ...(input.keywordsEn && {
          keywordsEn: unlessDefault(input.keywordsEn, defaultKeywords("en", current.affiliation)),
        }),
      };
    case "affiliation": {
      const columns = (
        prefix: "university" | "college",
        value: z.output<typeof organizationInput>,
      ) => {
        const base = defaultAffiliation[prefix];
        return {
          [`${prefix}NameZh`]: unlessDefault(value.nameZh, base.name.zh),
          [`${prefix}NameEn`]: unlessDefault(value.nameEn, base.name.en),
          [`${prefix}Alternates`]: unlessDefault(value.alternates, base.alternates),
          [`${prefix}Url`]: unlessDefault(value.url, base.url),
        };
      };
      return { ...columns("university", input.university), ...columns("college", input.college) };
    }
  }
}

/** The columns a group's reset clears. */
export const groupColumns: Record<SeoGroup, string[]> = {
  home: ["homeTitleZh", "homeTitleEn", "homeDescriptionZh", "homeDescriptionEn"],
  keywords: ["keywordsZh", "keywordsEn"],
  affiliation: [
    "universityNameZh",
    "universityNameEn",
    "universityAlternates",
    "universityUrl",
    "collegeNameZh",
    "collegeNameEn",
    "collegeAlternates",
    "collegeUrl",
  ],
  image: ["shareImageUpdatedAt"],
};
