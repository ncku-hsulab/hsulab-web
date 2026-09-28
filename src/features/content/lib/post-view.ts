import { type SiteLocale } from "@/lib/i18n/locales";
import type {
  getPublicPost,
  getPublicPosts,
} from "@/features/content/server/public-posts.functions";

export type Kind = "blog" | "news";

export type Listing = Extract<Awaited<ReturnType<typeof getPublicPosts>>, { state: "ready" }>;

export type ListItem = Listing["items"][number];

export type Post = Extract<Awaited<ReturnType<typeof getPublicPost>>, { state: "ready" }>["post"];

export type PostFilters = {
  q: string;
  category: string;
  series: string;
  tag: string;
  page: number;
};

export const sections = { blog: "/blogs", news: "/news" } as const;

export const htmlLang = (locale: SiteLocale) => (locale === "en" ? "en" : "zh-Hant");

export function listHref(base: string, filters: Partial<PostFilters>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value && !(key === "page" && value === 1)) params.set(key, String(value));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
