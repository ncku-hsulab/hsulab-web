import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BookOpenText,
  Camera,
  ChevronRight,
  Mail,
  NotebookPen,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useState, type CSSProperties, type ComponentType } from "react";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { SPLIT_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { InfoTip } from "@ncku-hsulab/ui/info-tip";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { cn } from "@/lib/utils";
import { DocLink, DocRows } from "@/features/docs/doc-link";
import { memberPagePath } from "@/features/members/lib/member-links";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import type { EditLanguage } from "@/features/workspace/components/language-switch";
import {
  sectionLabels,
  textLength,
  type ProfileSection,
} from "@/features/members/lib/profile-sections";
import { ProfileEditingContext, type Item, type SectionProps } from "./profile-section-page";
import { useLoaderSeed } from "@/hooks/use-loader-seed";
import {
  BasicSection,
  BioSection,
  ContactSection,
  PhotosSection,
  WorksSection,
} from "./profile-sections";

const pages: Record<ProfileSection, { icon: LucideIcon; component: ComponentType<SectionProps> }> =
  {
    basic: { icon: UserRound, component: BasicSection },
    contact: { icon: Mail, component: ContactSection },
    photos: { icon: Camera, component: PhotosSection },
    bio: { icon: NotebookPen, component: BioSection },
    works: { icon: BookOpenText, component: WorksSection },
  };

/** Each category's state in a few words, under its name. */
function summaries(item: Item): Record<ProfileSection, string> {
  const emails = [item.publicEmail, item.secondaryEmail].filter(Boolean).length;
  const contact = [
    emails && `${emails} 個 Email`,
    item.websiteUrl && "網站",
    item.office && "辦公室",
  ].filter(Boolean);
  const zh = textLength(item.bioHtml ?? item.bio);
  const works = item.publications.length + item.posts.length;
  return {
    basic: item.title || "未填職稱",
    contact: contact.length ? contact.join("、") : "未填",
    photos:
      [item.avatarUpdatedAt && "大頭照", item.portraitUpdatedAt && "形象照"]
        .filter(Boolean)
        .join("、") || "未上傳",
    bio: zh ? `約 ${zh} 字${item.bioHtmlEn ? "・含英文" : ""}` : "未撰寫",
    works: works ? `${works} 筆・依作者自動彙整` : "無",
  };
}

/**
 * Who this is, at a glance: the photo (it opens 照片), the name set large, the title, whether
 * the page is listed in the public directory, and the public page itself.
 */
function IdentityCard({ item, lang }: { item: Item; lang: EditLanguage }) {
  return (
    <section
      className="overflow-hidden rounded-3xl bg-card shadow-soft"
      aria-label="公開頁身分"
      data-tour="profile-identity"
    >
      <div className="relative h-20 overflow-hidden bg-primary">
        <div aria-hidden className="absolute inset-0 opacity-[0.12]">
          <div className="enter-pattern absolute inset-0 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:14px_14px]" />
        </div>
        <span
          aria-hidden
          className="absolute -right-6 -bottom-10 size-32 rounded-full bg-[var(--marker)] opacity-25 blur-2xl"
        />
        {item.isListed && (
          <a
            href={`/${lang}${memberPagePath(item.slug)}`}
            target="_blank"
            rel="noreferrer"
            className="absolute top-3 right-3 inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 text-[12.5px] font-medium text-white backdrop-blur transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white pointer-coarse:h-9"
          >
            查看公開頁
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      <div className="px-5 pb-5">
        <Link
          to="/workspace/profile"
          search={{ section: "photos" }}
          aria-label="更換照片"
          className="group relative -mt-10 mb-2.5 inline-block rounded-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <MemberAvatar
            memberId={item.id}
            name={item.displayName}
            hasPhoto={Boolean(item.avatarUpdatedAt)}
            className="size-20 text-2xl ring-4 ring-card"
          />
          <span className="absolute -right-0.5 bottom-0 grid size-7 place-items-center rounded-full bg-card text-foreground shadow-soft ring-1 ring-border/60 transition-transform group-hover:scale-105">
            <Camera className="size-3.5" aria-hidden />
          </span>
        </Link>
        <p className="truncate text-[22px] leading-tight font-semibold tracking-tight">
          {item.displayName}
        </p>
        <p
          className={cn(
            "mt-0.5 truncate text-[14px]",
            item.title ? "text-muted-foreground" : "text-muted-foreground/70",
          )}
        >
          {item.title || "未填職稱"}
        </p>
        <p
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium",
            item.isListed ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 rounded-full",
              item.isListed ? "bg-success" : "bg-muted-foreground/60",
            )}
          />
          <span>
            {item.isListed ? "已列在成員名錄" : "未列在成員名錄"}
            <InfoTip label="成員名錄">是否列在公開成員名錄由網站管理員設定。</InfoTip>
          </span>
        </p>
      </div>
    </section>
  );
}

/** One category: its icon, name and state; the current one is marked on wide screens. */
function CategoryLink({
  section,
  summary,
  active,
  index,
}: {
  section: ProfileSection;
  summary: string;
  active: boolean;
  index: number;
}) {
  const Icon = pages[section].icon;
  return (
    <li className="enter-soft" style={{ "--enter-delay": `${index * 0.035}s` } as CSSProperties}>
      <Link
        to="/workspace/profile"
        search={{ section }}
        aria-current={active ? "page" : undefined}
        data-tour={`profile-section-${section}`}
        className={cn(
          "group flex min-h-16 items-center gap-3.5 rounded-2xl px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          active && "md:bg-muted",
        )}
      >
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground/80 transition-colors",
            active && "md:bg-primary md:text-primary-foreground",
          )}
        >
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{sectionLabels[section]}</span>
          <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
            {summary}
          </span>
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:hidden"
          aria-hidden
        />
      </Link>
    </li>
  );
}

/**
 * 「我的公開頁」, as it was before the shared UI package (owner, 2026-12-07): a wide page whose
 * card says at once whose page this is, the categories under it, and the open category beside
 * them. Phones show the card and categories, then one category per page (‹ 我的公開頁 goes
 * back). Each category saves on its own.
 *
 * Two stages (DESIGN.md §7): on phones the whole page is a drill-in level (the overview, or a
 * category below it); from the split breakpoint the overview stays and only the category beside
 * it changes, each one rising in place.
 */
export function ProfileForm({ initial, section }: { initial: Item; section?: ProfileSection }) {
  // Phones show a category only on its own page: mounting it under the overview would also put
  // its 儲存 in the nav bar.
  const wide = useMediaQuery(SPLIT_QUERY);
  const [item, setItem] = useState<Item>(initial);
  // A newer read of the profile (a revisit's background reload, a refresh after a write)
  // replaces the shown one while the category on screen has nothing unsaved or saving; the
  // category then starts again from it (it is keyed by the version).
  const [editing, setEditing] = useState(false);
  useLoaderSeed(initial, !editing, (source) => {
    if (source.version > item.version) setItem(source);
  });
  const [lang, setLang] = useState<EditLanguage>("zh");
  // Wide screens always show a category; phones show the overview until one is chosen.
  const shown = section ?? "basic";
  const Current = pages[shown].component;
  const text = summaries(item);

  return (
    <ViewTransition
      viewKey={wide ? "split" : section ? `section/${section}` : "overview"}
      depth={!wide && section ? 1 : 0}
    >
      <PageHeader
        title={section ? sectionLabels[section] : "我的公開頁"}
        phoneTitle={section ? "bar" : "large"}
        breadcrumbs={
          section
            ? [
                { label: "我的公開頁", href: "/workspace/profile" },
                { label: sectionLabels[section], href: `/workspace/profile?section=${section}` },
              ]
            : undefined
        }
        info={
          section ? undefined : "公開網站上你的個人頁：姓名、聯絡方式、照片與介紹。每一頁各自儲存。"
        }
      />
      <div className="md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
        <aside
          className={cn(
            "grid content-start gap-4 md:sticky md:top-[calc(var(--sticky-top)+1rem)] md:self-start",
            section && "max-md:hidden",
          )}
        >
          <IdentityCard item={item} lang={lang} />
          <nav aria-label="公開頁分類" data-tour="profile-sections">
            <ul className="grid gap-0.5 rounded-3xl bg-card p-1.5 shadow-soft">
              {(Object.keys(pages) as ProfileSection[]).map((key, index) => (
                <CategoryLink
                  key={key}
                  section={key}
                  index={index}
                  summary={text[key]}
                  active={key === shown}
                />
              ))}
            </ul>
          </nav>
          <DocRows>
            <DocLink topic="profile" variant="row">
              公開頁怎麼運作
            </DocLink>
          </DocRows>
        </aside>

        {(section || wide) && (
          // Every category is a sibling: one rises in place of another.
          <ViewTransition viewKey={`section/${shown}`} depth={1}>
            <ProfileEditingContext.Provider value={setEditing}>
              <Current
                key={`${shown}:${item.version}`}
                item={item}
                onSaved={setItem}
                lang={lang}
                onLang={setLang}
              />
            </ProfileEditingContext.Provider>
          </ViewTransition>
        )}
      </div>
    </ViewTransition>
  );
}
