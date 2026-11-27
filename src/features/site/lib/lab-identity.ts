import type { SiteLocale } from "@/lib/i18n/locales";
import { SITE_NAME } from "./share-meta";

/**
 * The lab's names and affiliation as people search for them. Search engines read these from
 * the homepage title, description and structured data; the keywords tag is for engines that
 * still use it (Google ignores it).
 */
// The lab's full name appears in metadata in English only, by the lab's decision.
const LAB_FULL_NAME = "Health, Sports, and Uplift Lab";
const names = {
  school: { zh: "敏求智慧運算學院", en: "Miin Wu School of Computing" },
  university: { zh: "國立成功大學", en: "National Cheng Kung University" },
};
const UNIVERSITY_URL = "https://www.ncku.edu.tw/";
const SCHOOL_URL = "https://computing.ncku.edu.tw/";

const other = (locale: SiteLocale): SiteLocale => (locale === "en" ? "zh" : "en");

/** Search terms in the page language; NCKU and the lab's English names in both. */
export function homeKeywords(locale: SiteLocale) {
  return [
    SITE_NAME,
    "HSU Lab",
    LAB_FULL_NAME,
    "NCKU",
    names.university[locale],
    names.school[locale],
  ].join(locale === "en" ? ", " : "、");
}

/** Organization and WebSite JSON-LD for the homepage, primary names in the page language. */
export function labStructuredData(locale: SiteLocale, homeUrl: string, logoUrl: string) {
  const alternateName = ["HSU Lab", LAB_FULL_NAME];
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      alternateName,
      url: homeUrl,
      logo: logoUrl,
      parentOrganization: {
        "@type": "EducationalOrganization",
        name: names.school[locale],
        alternateName: names.school[other(locale)],
        url: SCHOOL_URL,
        parentOrganization: {
          "@type": "CollegeOrUniversity",
          name: names.university[locale],
          alternateName: ["NCKU", names.university[other(locale)]],
          url: UNIVERSITY_URL,
        },
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      alternateName,
      url: homeUrl,
      inLanguage: locale === "en" ? "en" : "zh-Hant",
    },
  ];
}
