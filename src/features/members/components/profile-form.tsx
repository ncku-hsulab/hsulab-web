import {
  ArrowUpRight,
  BookOpenText,
  Camera,
  CircleUserRound,
  Mail,
  NotebookPen,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useState, type ComponentType } from "react";
import { ProfileRow, NavigationRow, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { SectionLayout, type SectionPage } from "@ncku-hsulab/ui/section-layout";
import { DocLink, DocRows } from "@/features/docs/doc-link";
import { memberPagePath } from "@/features/members/lib/member-links";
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

/** The section's own page (no `?section=`): who this is and whether the page is public. */
type Page = ProfileSection | "overview";

const pages: Record<ProfileSection, { icon: LucideIcon; component: ComponentType<SectionProps> }> =
  {
    basic: { icon: UserRound, component: BasicSection },
    contact: { icon: Mail, component: ContactSection },
    photos: { icon: Camera, component: PhotosSection },
    bio: { icon: NotebookPen, component: BioSection },
    works: { icon: BookOpenText, component: WorksSection },
  };

const href = (section?: ProfileSection) =>
  section ? `/workspace/profile?section=${section}` : "/workspace/profile";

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
    works: works ? `${works} 筆` : "無",
  };
}

const docRow = (
  <DocLink topic="profile" variant="row">
    公開頁怎麼運作
  </DocLink>
);

/** Who this is and whether the public page is live; the row opens the public page. */
function Overview({ item, lang }: { item: Item; lang: EditLanguage }) {
  return (
    <>
      <Section label="公開頁身分" tour="profile-identity">
        <ProfileRow
          avatar={
            <MemberAvatar
              memberId={item.id}
              name={item.displayName}
              hasPhoto={Boolean(item.avatarUpdatedAt)}
              className="size-14 text-xl"
            />
          }
          name={item.displayName}
          subtitle={item.title || "未填職稱"}
        />
        <ValueRow
          label="成員名錄"
          value={item.isListed ? "已列出" : "未列出"}
          info="是否列在公開成員名錄由網站管理員設定。"
        />
        {item.isListed && (
          <NavigationRow
            icon={ArrowUpRight}
            title="查看公開頁"
            href={`/${lang}${memberPagePath(item.slug)}`}
            external
          />
        )}
      </Section>
      {/* Phones list it under the categories (SectionLayout's phoneRows). */}
      <div className="max-md:hidden">
        <DocRows>{docRow}</DocRows>
      </div>
    </>
  );
}

/**
 * 「我的公開頁」 (DESIGN.md §7): an overview and one sub-page per category, each with its own
 * address (`?section=`). Phones: the overview, then the categories as rows that push their page;
 * tablets and desktops: a split view with the categories beside the page. Each sub-page saves
 * on its own.
 */
export function ProfileForm({ initial, section }: { initial: Item; section?: ProfileSection }) {
  const [item, setItem] = useState<Item>(initial);
  const [lang, setLang] = useState<EditLanguage>("zh");
  const text = summaries(item);
  const value: Page = section ?? "overview";
  const sectionPages: SectionPage<Page>[] = [
    { value: "overview", label: "概覽", href: href(), icon: CircleUserRound },
    ...(Object.keys(pages) as ProfileSection[]).map((key) => ({
      value: key,
      label: sectionLabels[key],
      href: href(key),
      icon: pages[key].icon,
      summary: text[key],
      tour: `profile-section-${key}`,
    })),
  ];
  const Current = section ? pages[section].component : null;

  return (
    <SectionLayout
      label="公開頁分類"
      title="我的公開頁"
      crumbs={[{ label: "我的公開頁", href: href() }]}
      header={
        <PageHeader
          title="我的公開頁"
          phoneTitle="large"
          info="公開網站上你的個人頁：姓名、聯絡方式、照片與介紹。每一頁各自儲存。"
        />
      }
      pages={sectionPages}
      value={value}
      root="overview"
      phoneRoot="content+list"
      listCaption="公開頁內容"
      phoneRows={docRow}
    >
      {Current && section ? (
        <Current
          key={`${section}:${item.version}`}
          item={item}
          onSaved={setItem}
          lang={lang}
          onLang={setLang}
        />
      ) : (
        <Overview item={item} lang={lang} />
      )}
    </SectionLayout>
  );
}
