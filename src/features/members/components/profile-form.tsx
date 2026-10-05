import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BookOpenText,
  CalendarClock,
  Camera,
  ChevronRight,
  Mail,
  NotebookPen,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import type { EditLanguage } from "@/features/workspace/components/language-switch";
import {
  sectionLabels,
  textLength,
  type ProfileSection,
} from "@/features/members/lib/profile-sections";
import type { Item, SectionProps } from "./profile-section-page";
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

function summaries(item: Item): Record<ProfileSection, string> {
  const contact = [
    [item.publicEmail, item.secondaryEmail].filter(Boolean).length &&
      `${[item.publicEmail, item.secondaryEmail].filter(Boolean).length} 個 Email`,
    item.websiteUrl && "網站",
    item.office && "辦公室",
  ].filter(Boolean);
  const zh = textLength(item.bioHtml ?? item.bio);
  const works = item.publications.length + item.posts.length;
  return {
    basic: item.title || "尚未填寫職稱",
    contact: contact.length ? contact.join(" · ") : "尚未填寫",
    photos: [
      item.avatarUpdatedAt ? "已有大頭照" : "未上傳大頭照",
      item.portraitUpdatedAt ? "已有形象照" : "未上傳形象照",
    ].join(" · "),
    bio: zh ? `約 ${zh} 字${item.bioHtmlEn ? " · 含英文版" : ""}` : "尚未撰寫",
    works: works ? `${works} 筆 · 依作者關聯自動彙整` : "尚無關聯成果",
  };
}

/** Who this is and whether the public page is live; the photo opens the photos page. */
function IdentityCard({ item, lang }: { item: Item; lang: EditLanguage }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-card shadow-soft" aria-label="公開頁身分">
      <div className="relative h-20 bg-primary">
        <div
          aria-hidden
          className="absolute inset-0 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:14px_14px] opacity-[0.12]"
        />
        {item.isListed && (
          <a
            href={`/${lang}/members/${item.id}`}
            target="_blank"
            rel="noreferrer"
            className="absolute top-3 right-3 inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 text-[12.5px] text-white backdrop-blur hover:bg-white/25"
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
          className="group relative -mt-10 mb-2.5 inline-block rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
        {item.title && (
          <p className="mt-0.5 truncate text-[14px] text-muted-foreground">{item.title}</p>
        )}
        <span
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium",
            item.isListed ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
          title="是否列在公開成員名錄由網站管理員設定"
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              item.isListed ? "bg-success" : "bg-muted-foreground/60",
            )}
          />
          {item.isListed ? "公開中" : "未列在成員名錄"}
        </span>
      </div>
    </section>
  );
}

function Row({
  icon: Icon,
  label,
  summary,
  active,
  index,
  children,
}: {
  icon: LucideIcon;
  label: string;
  summary: string;
  active?: boolean;
  index: number;
  children: (className: string, body: React.ReactNode) => React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const body = (
    <>
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full transition-colors",
          "bg-muted text-foreground/80",
          active && "lg:bg-primary lg:text-primary-foreground",
        )}
      >
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{summary}</span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 lg:hidden"
        aria-hidden
      />
    </>
  );
  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: index * 0.035, ease: [0.22, 1, 0.36, 1] }}
    >
      {children(
        cn(
          "group flex min-h-16 items-center gap-3.5 rounded-2xl px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
          active && "lg:bg-muted",
        ),
        body,
      )}
    </motion.li>
  );
}

/**
 * "我的公開頁": an overview (who, whether it is live, one row per category) and a sub-page
 * per category. Phones show one or the other; wide screens keep the list beside the page.
 * Each sub-page saves on its own.
 */
export function ProfileForm({ initial, section }: { initial: Item; section?: ProfileSection }) {
  const reduced = useReducedMotion();
  const [item, setItem] = useState<Item>(initial);
  const [lang, setLang] = useState<EditLanguage>("zh");
  // Wide screens always show a page; phones show the overview until one is chosen.
  const shown = section ?? "basic";
  const Current = pages[shown].component;
  const text = summaries(item);

  return (
    <div className="mx-auto w-full max-w-5xl lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10 lg:px-10 lg:py-9">
      <aside
        className={cn(
          "grid content-start gap-4 px-4 pt-5 pb-28 lg:sticky lg:top-9 lg:self-start lg:p-0",
          section && "max-lg:hidden",
        )}
      >
        <IdentityCard item={item} lang={lang} />
        <nav aria-label="公開頁分類">
          <ul className="grid gap-0.5 rounded-3xl bg-card p-1.5 shadow-soft">
            {(Object.keys(pages) as ProfileSection[]).map((key, index) => (
              <Row
                key={key}
                index={index}
                icon={pages[key].icon}
                label={sectionLabels[key]}
                summary={text[key]}
                active={key === shown}
              >
                {(className, body) => (
                  <Link
                    to="/workspace/profile"
                    search={{ section: key }}
                    aria-current={key === section ? "page" : undefined}
                    className={className}
                  >
                    {body}
                  </Link>
                )}
              </Row>
            ))}
          </ul>
          <ul className="mt-3 grid rounded-3xl bg-card p-1.5 shadow-soft">
            <Row icon={CalendarClock} label="預約設定" summary="可預約時段、休假與通知" index={5}>
              {(className, body) => (
                <Link to="/workspace/calendar" search={{ settings: "hours" }} className={className}>
                  {body}
                </Link>
              )}
            </Row>
          </ul>
        </nav>
      </aside>

      <motion.div
        key={shown}
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className={cn("min-w-0", !section && "max-lg:hidden")}
      >
        <Current
          key={`${shown}:${item.version}`}
          item={item}
          onSaved={setItem}
          lang={lang}
          onLang={setLang}
        />
      </motion.div>
    </div>
  );
}
