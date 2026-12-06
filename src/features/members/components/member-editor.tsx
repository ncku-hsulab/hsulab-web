import {
  AtSign,
  BookOpenText,
  Camera,
  Eye,
  EyeOff,
  FileText,
  History,
  IdCard,
  Link2,
  Link2Off,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { DropdownMenuItem } from "@ncku-hsulab/ui/dropdown-menu";
import { Section, ValueRow } from "@ncku-hsulab/ui/list";
import { NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { Notice, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { SectionLayout, type SectionPage } from "@ncku-hsulab/ui/section-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { SaveBar } from "@ncku-hsulab/ui/settings-page";
import { TabIntro } from "@ncku-hsulab/ui/tab-intro";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { SlugField } from "@/features/workspace/components/slug-field";
import type { EditLanguage } from "@/features/workspace/components/language-switch";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { memberSlugBase, slugWords } from "@/lib/public-slug";
import { type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import { PhotoEditor } from "./photo-editor";
import { MemberWorks, ProfileContactFields, ProfileNameFields } from "./profile-parts";
import { AccountBinding } from "./account-binding";
import { useMemberDeletion } from "./member-deletion";

/** The editor's sub-pages; each has its own address (`?section=`). */
export const memberSections = [
  "basics",
  "photos",
  "visibility",
  "bio",
  "contact",
  "works",
  "account",
  "history",
] as const;
export type MemberSection = (typeof memberSections)[number];

export function parseMemberSection(value: unknown): MemberSection | undefined {
  return memberSections.find((section) => section === value);
}

export const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  list: "設為公開",
  unlist: "設為不公開",
  "self-update": "本人更新",
  link: "綁定帳號",
  unlink: "解除綁定",
};

const languages = [
  { value: "zh" as const, label: "中文" },
  { value: "en" as const, label: "English" },
];

/** Which language the fields show; both belong to the same member. */
function LanguageChoice({
  value,
  onChange,
  disabled,
}: {
  value: EditLanguage;
  onChange: (value: EditLanguage) => void;
  disabled?: boolean;
}) {
  return (
    <Segmented
      label="編輯語言"
      size="sm"
      className="mb-4"
      value={value}
      options={languages}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

type Page = Omit<SectionPage<MemberSection>, "href"> & {
  /** Explanation behind the sub-page's ⓘ. */
  info?: ReactNode;
  content: ReactNode;
};

/**
 * One member: a section with a sub-page per topic (drill-in on phones, a split view on wider
 * screens). Everything but the photos and the account saves together with 儲存.
 */
export function MemberEditor({
  admin,
  section,
  listHref,
}: {
  admin: MemberAdmin;
  section?: MemberSection;
  /** The list this member was opened from (帳號管理 or 公開頁面). */
  listHref: string;
}) {
  const { item, mode, fields, busy, dirty, error, actions, account } = admin;
  const saveDisabled = busy || account.busy || fields.sourceOpen || Boolean(item && !dirty);
  const locked = busy || account.busy;
  const [lang, setLang] = useState<EditLanguage>("zh");
  // Item-less (a new member) never offers deletion; the hook needs an id either way.
  const deletion = useMemberDeletion(item?.id ?? "", actions.afterDeletion);
  const languageChoice = (
    <LanguageChoice value={lang} onChange={setLang} disabled={fields.sourceOpen} />
  );

  const pages: Page[] = [
    {
      value: "basics",
      label: "基本資料",
      icon: IdCard,
      info: lang === "en" ? "英文網站顯示的姓名與職稱。" : undefined,
      content: (
        <>
          {languageChoice}
          <ProfileNameFields
            idPrefix="member"
            lang={lang}
            name={fields.displayName}
            title={fields.title}
            onName={fields.setDisplayName}
            onTitle={fields.setTitle}
            draft={fields.draft}
            onDraft={fields.setDraft}
            disabled={busy}
          />
        </>
      ),
    },
    ...(item
      ? [
          {
            value: "photos" as const,
            label: "照片",
            icon: Camera,
            summary: item.avatarUpdatedAt ? "已上傳" : "未上傳",
            info: "上傳後立即生效，不需要按儲存。",
            content: (
              <PhotoEditor
                memberId={item.id}
                avatarUpdatedAt={item.avatarUpdatedAt}
                portraitUpdatedAt={item.portraitUpdatedAt}
                disabled={locked}
              />
            ),
          },
        ]
      : []),
    {
      value: "visibility",
      label: "公開顯示",
      icon: fields.isListed ? Eye : EyeOff,
      summary: fields.isListed ? "公開" : "不公開",
      content: (
        <>
          <Section
            caption="公開顯示"
            info="公開：出現在成員名錄，有公開個人頁、可被預約，文章與論文的作者名稱連到個人頁。不公開：不在名錄、沒有公開個人頁、不能被預約；文章與論文仍保留作者名稱，但不連結。"
          >
            <ChoiceRows
              name="member-visibility"
              value={fields.isListed ? "listed" : "hidden"}
              onChange={(value) => fields.setIsListed(value === "listed")}
              options={[
                {
                  value: "listed",
                  label: "公開",
                  hint: "出現在成員名錄，可被預約",
                  disabled: busy,
                },
                {
                  value: "hidden",
                  label: "不公開",
                  hint: "不在名錄，沒有公開個人頁",
                  disabled: busy,
                },
              ]}
            />
          </Section>
          {item && (
            <div className="mt-6">
              <SlugField
                label="公開網址"
                prefix={`/${lang}/members/`}
                value={fields.slug}
                onChange={fields.setSlug}
                suggestion={
                  slugWords(fields.draft.displayNameEn || fields.displayName).length
                    ? memberSlugBase(fields.draft.displayNameEn || fields.displayName, item.id)
                    : undefined
                }
                suggestionLabel="依英文姓名"
                disabled={busy}
              />
            </div>
          )}
        </>
      ),
    },
    {
      value: "bio",
      label: "個人介紹",
      icon: FileText,
      summary: fields.draft.bioHtml ? undefined : "未填",
      info: lang === "en" ? "英文個人頁的介紹；留空時顯示中文。" : "公開個人頁的主要內容。",
      content: (
        <>
          {languageChoice}
          <span id="content-body-label" className="sr-only">
            {lang === "en" ? "英文個人介紹" : "個人介紹"}
          </span>
          <div className="flex flex-col" lang={lang === "en" ? "en" : undefined}>
            <ContentEditor
              key={`${item ? `${item.id}:${item.version}` : "new"}:${lang}`}
              value={lang === "en" ? fields.draft.bioHtmlEn : fields.draft.bioHtml}
              onChange={(html) =>
                fields.setDraft((previous) =>
                  lang === "en" ? { ...previous, bioHtmlEn: html } : { ...previous, bioHtml: html },
                )
              }
              disabled={locked}
              images
              onSourceModeChange={fields.setSourceOpen}
            />
          </div>
          {fields.sourceOpen && (
            <Notice tone="warning" className="mt-3">
              請先套用或取消 HTML 編輯，再儲存。
            </Notice>
          )}
        </>
      ),
    },
    {
      value: "contact",
      label: "聯絡與研究",
      icon: AtSign,
      info: "只填寫成員願意公開的資訊。",
      content: (
        <>
          {languageChoice}
          <ProfileContactFields
            idPrefix="member"
            lang={lang}
            draft={fields.draft}
            onChange={fields.setDraft}
            disabled={locked}
          />
        </>
      ),
    },
    ...(item
      ? [
          {
            value: "works" as const,
            label: "公開成果",
            icon: BookOpenText,
            summary: `${item.publications.length + item.posts.length} 筆`,
            info: "依成果作者關聯及文章建立紀錄自動彙整。",
            content: <MemberWorks item={item} />,
          },
          {
            value: "account" as const,
            label: "帳號綁定",
            icon: item.accountLinked ? Link2 : Link2Off,
            summary: item.accountLinked ? "已綁定" : "未綁定",
            info: "連結單一入口帳號後，成員可以登入編輯自己的公開頁。",
            content: <AccountBinding admin={admin} />,
          },
          {
            value: "history" as const,
            label: "操作紀錄",
            icon: History,
            summary: `${item.history.length} 筆`,
            info: "最近的建立、更新與綁定紀錄，時間為台灣時間。",
            content: (
              <Section label="操作紀錄">
                {item.history.map((event, index) => (
                  <ValueRow
                    key={`${event.version}:${index}`}
                    label={historyNames[event.action] ?? "更新"}
                    detail={`版本 ${event.version}`}
                    value={
                      <time dateTime={event.createdAt} className="tabular-nums">
                        {formatTaipei(event.createdAt)}
                      </time>
                    }
                  />
                ))}
              </Section>
            ),
          },
        ]
      : []),
  ];

  // Each sub-page is an address under the list this member came from.
  const base = `${listHref}${listHref.includes("?") ? "&" : "?"}${
    item ? `id=${item.id}` : "create=true"
  }`;
  const hrefOf = (value: MemberSection) => (value === "basics" ? base : `${base}&section=${value}`);
  const sectionPages = pages.map(({ info: _info, content: _content, ...page }) => ({
    ...page,
    href: hrefOf(page.value),
  }));
  const current = pages.find((page) => page.value === section) ?? pages[0]!;
  const name = mode === "create" ? "新增成員" : fields.displayName || "未命名成員";
  const [system, list] = crumbsFor("members") ?? [];
  const crumbs = [
    ...(system ? [system] : []),
    { label: list?.label ?? "成員與帳號", href: listHref },
    { label: name, href: base },
  ];

  return (
    <>
      {/* `contents`: the header and its sticky bars stay direct children of the page. */}
      <form className="contents" onSubmit={(event) => void actions.save(event)}>
        <SaveBar
          label={mode === "create" ? "建立" : "儲存"}
          busy={busy}
          disabled={saveDisabled}
          error={error || undefined}
        />
        <SectionLayout
          label={`${name}的頁面`}
          title={name}
          crumbs={crumbs}
          pages={sectionPages}
          value={current.value}
          root="basics"
          phoneRoot="list+content"
          header={
            <PageHeader
              title={name}
              phoneTitle="large"
              breadcrumbs={crumbs}
              subtitle={fields.title || undefined}
              actions={
                item && (
                  <NavMoreMenu label={`${name}的選項`}>
                    <DropdownMenuItem
                      variant="destructive"
                      className="min-h-11"
                      onSelect={deletion.start}
                    >
                      <Trash2 aria-hidden />
                      刪除成員…
                    </DropdownMenuItem>
                  </NavMoreMenu>
                )
              }
            />
          }
        >
          <PageBody page={current} />
        </SectionLayout>
      </form>
      {item && deletion.dialogs}
      <form id="member-account-search" hidden onSubmit={(event) => void account.search(event)} />
    </>
  );
}

function PageBody({ page }: { page: { info?: ReactNode; content: ReactNode } }) {
  return (
    <>
      <TabIntro info={page.info} />
      {page.content}
    </>
  );
}
