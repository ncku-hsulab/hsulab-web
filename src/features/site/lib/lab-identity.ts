import type { SiteLocale } from "@/lib/i18n/locales";
import { SITE_NAME } from "./share-meta";
import { LAB_FULL_NAME, type Affiliation, type Organization } from "./site-seo";

const other = (locale: SiteLocale): SiteLocale => (locale === "en" ? "zh" : "en");

/** Other names: the given short forms and the name in the other language, without repeats. */
const alternateNames = (organization: Organization, locale: SiteLocale) => [
  ...new Set(
    [...organization.alternates, organization.name[other(locale)]].filter(
      (name) => name && name !== organization.name[locale],
    ),
  ),
];

/**
 * Organization and WebSite JSON-LD for the homepage, primary names in the page language. The
 * affiliation comes from the site settings (defaults in site-seo.ts).
 */
export function labStructuredData(
  locale: SiteLocale,
  homeUrl: string,
  logoUrl: string,
  affiliation: Affiliation,
) {
  const alternateName = ["HSU Lab", LAB_FULL_NAME];
  const { college, university } = affiliation;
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
        name: college.name[locale],
        alternateName: alternateNames(college, locale),
        url: college.url,
        parentOrganization: {
          "@type": "CollegeOrUniversity",
          name: university.name[locale],
          alternateName: alternateNames(university, locale),
          url: university.url,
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
