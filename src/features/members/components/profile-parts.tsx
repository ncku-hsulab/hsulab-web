import { Link } from "@tanstack/react-router";
import DOMPurify from "dompurify";
import { BookOpenText, Globe, Mail, MapPin, Newspaper } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import type { EditLanguage } from "@/features/workspace/components/language-switch";

export const contactKeys = [
  "publicEmail",
  "secondaryEmail",
  "websiteUrl",
  "researchInterests",
  "office",
] as const;
type ContactKey = (typeof contactKeys)[number];
/** Optional English versions; empty values fall back to Chinese on the English site. */
export const englishKeys = ["displayNameEn", "titleEn", "researchInterestsEn", "officeEn"] as const;
type EnglishKey = (typeof englishKeys)[number];
export type ProfileDraft = { bioHtml: string; bioHtmlEn: string } & Record<
  ContactKey | EnglishKey,
  string
>;

export function profileDraft(
  item?: { bio: string | null; bioHtml: string | null } & Record<ContactKey, string | null> &
    Partial<Record<EnglishKey | "bioHtmlEn", string | null>>,
): ProfileDraft {
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  return {
    bioHtml: item?.bioHtml ?? (item?.bio ? `<p>${escape(item.bio)}</p>` : ""),
    publicEmail: item?.publicEmail ?? "",
    secondaryEmail: item?.secondaryEmail ?? "",
    websiteUrl: item?.websiteUrl ?? "",
    researchInterests: item?.researchInterests ?? "",
    office: item?.office ?? "",
    bioHtmlEn: item?.bioHtmlEn ?? "",
    displayNameEn: item?.displayNameEn ?? "",
    titleEn: item?.titleEn ?? "",
    researchInterestsEn: item?.researchInterestsEn ?? "",
    officeEn: item?.officeEn ?? "",
  };
}

export function profilePayload(draft: ProfileDraft, original: ProfileDraft) {
  return {
    ...(draft.bioHtml !== original.bioHtml ? { bioHtml: draft.bioHtml || null } : {}),
    publicEmail: draft.publicEmail.trim() || null,
    secondaryEmail: draft.secondaryEmail.trim() || null,
    websiteUrl: draft.websiteUrl.trim() || null,
    researchInterests: draft.researchInterests.trim() || null,
    office: draft.office.trim() || null,
    ...(draft.bioHtmlEn !== original.bioHtmlEn ? { bioHtmlEn: draft.bioHtmlEn || null } : {}),
    displayNameEn: draft.displayNameEn.trim() || null,
    titleEn: draft.titleEn.trim() || null,
    researchInterestsEn: draft.researchInterestsEn.trim() || null,
    officeEn: draft.officeEn.trim() || null,
  };
}

/**
 * Name and title in the language being edited. English fields show the Chinese value as a
 * hint, because the English site falls back to it when they are empty.
 */
export function ProfileNameFields({
  lang,
  name,
  title,
  onName,
  onTitle,
  draft,
  onDraft,
  disabled,
  idPrefix = "profile",
}: {
  lang: EditLanguage;
  name: string;
  title: string;
  onName: (value: string) => void;
  onTitle: (value: string) => void;
  draft: ProfileDraft;
  onDraft: (draft: ProfileDraft) => void;
  disabled: boolean;
  idPrefix?: string;
}) {
  const english = lang === "en";
  return (
    <div className="grid gap-4 sm:grid-cols-2" lang={english ? "en" : undefined}>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-name-${lang}`}>{english ? "英文姓名" : "姓名"}</Label>
        <Input
          id={`${idPrefix}-name-${lang}`}
          value={english ? draft.displayNameEn : name}
          onChange={(event) =>
            english
              ? onDraft({ ...draft, displayNameEn: event.target.value })
              : onName(event.target.value)
          }
          required={!english}
          maxLength={180}
          disabled={disabled}
          placeholder={english ? name || "e.g. Yi-Yu Hsu" : undefined}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-title-${lang}`}>
          {english ? "英文職稱" : "職稱"}{" "}
          <span className="font-normal text-muted-foreground">（選填）</span>
        </Label>
        <Input
          id={`${idPrefix}-title-${lang}`}
          value={english ? draft.titleEn : title}
          onChange={(event) =>
            english
              ? onDraft({ ...draft, titleEn: event.target.value })
              : onTitle(event.target.value)
          }
          maxLength={160}
          disabled={disabled}
          placeholder={english ? title || "e.g. PhD student" : "例：博士班研究生"}
        />
      </div>
      {english && (
        <p className="text-xs text-muted-foreground sm:col-span-2">
          英文欄位留空時，英文網站會顯示中文內容。
        </p>
      )}
    </div>
  );
}

const contactFields: Record<
  ContactKey,
  { label: string; type: string; maxLength: number; placeholder?: string }
> = {
  publicEmail: {
    label: "公開 Email",
    type: "email",
    maxLength: 254,
    placeholder: "name@example.edu",
  },
  secondaryEmail: { label: "其他聯絡 Email", type: "email", maxLength: 254 },
  websiteUrl: { label: "個人網站", type: "url", maxLength: 2048, placeholder: "https://" },
  researchInterests: { label: "研究興趣", type: "text", maxLength: 2000 },
  office: { label: "辦公室", type: "text", maxLength: 200, placeholder: "例：工程館 501" },
};

/** Research and office follow the language being edited; emails and website are shared. */
const localized: Partial<Record<ContactKey, EnglishKey>> = {
  researchInterests: "researchInterestsEn",
  office: "officeEn",
};

export function ProfileContactFields({
  draft,
  onChange,
  disabled,
  idPrefix = "profile",
  lang = "zh",
}: {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
  disabled: boolean;
  idPrefix?: string;
  lang?: EditLanguage;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {contactKeys.map((base) => {
        const english = lang === "en" ? localized[base] : undefined;
        const key: ContactKey | EnglishKey = english ?? base;
        const field = contactFields[base];
        const id = `${idPrefix}-${key}`;
        return (
          <div
            key={key}
            lang={english ? "en" : undefined}
            className={base === "researchInterests" ? "grid gap-1.5 sm:col-span-2" : "grid gap-1.5"}
          >
            <Label htmlFor={id}>
              {english ? `英文${field.label}` : field.label}
              {lang === "en" && !english && (
                <span className="font-normal text-muted-foreground">（不分語言）</span>
              )}
            </Label>
            {base === "researchInterests" ? (
              <Textarea
                id={id}
                rows={2}
                maxLength={field.maxLength}
                value={draft[key]}
                disabled={disabled}
                placeholder={
                  english ? draft[base] || "e.g. medical imaging" : "例：醫學影像、表徵學習"
                }
                onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
              />
            ) : (
              <Input
                id={id}
                type={field.type}
                maxLength={field.maxLength}
                value={draft[key]}
                disabled={disabled}
                placeholder={english ? draft[base] || undefined : field.placeholder}
                onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

type Works = {
  publications: { id: string; title: string; year: number; venue: string }[];
  posts: { id: string; title: string; slug: string; locale: "ZH" | "EN" }[];
};

export function MemberWorks({ item }: { item: Works }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <WorkList
        icon={<BookOpenText />}
        title="研究成果"
        empty="尚無已公開的關聯成果。"
        items={item.publications.map((work) => ({
          key: work.id,
          node: (
            <Link
              reloadDocument
              to="/$lang/publications"
              params={{ lang: "zh" }}
              hash={`publication-${work.id}`}
              className="hover:text-primary"
            >
              {work.title}
            </Link>
          ),
          meta: `${work.year} · ${work.venue}`,
        }))}
      />
      <WorkList
        icon={<Newspaper />}
        title="文章"
        empty="尚無已公開的文章。"
        items={item.posts.map((post) => ({
          key: post.id,
          node: (
            <Link
              reloadDocument
              to="/$lang/blogs/$slug"
              params={{ lang: post.locale === "EN" ? "en" : "zh", slug: post.slug }}
              className="hover:text-primary"
            >
              {post.title}
            </Link>
          ),
        }))}
      />
    </div>
  );
}

function WorkList({
  icon,
  title,
  empty,
  items,
}: {
  icon: ReactNode;
  title: string;
  empty: string;
  items: { key: string; node: ReactNode; meta?: string }[];
}) {
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-[13px] font-medium text-muted-foreground [&_svg]:size-4">
        {icon}
        {title}
        <span className="tabular-nums">{items.length}</span>
      </h3>
      {items.length ? (
        <ul className="grid gap-2">
          {items.map((entry) => (
            <li key={entry.key} className="text-sm">
              {entry.node}
              {entry.meta && (
                <small className="block text-xs text-muted-foreground">{entry.meta}</small>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}

const allowedTags = [
  "p",
  "br",
  "h2",
  "h3",
  "h4",
  "strong",
  "em",
  "u",
  "s",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "hr",
  "div",
  "span",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "del",
  "a",
];

/** Who is being edited: photo, name, title and directory status. */
export function ProfileHero({
  memberId,
  name,
  title,
  hasPhoto,
  listed,
  extra,
}: {
  memberId?: string | null;
  name: string;
  title: string;
  hasPhoto?: boolean;
  listed?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-soft lg:flex-col lg:items-start lg:gap-3 lg:p-4">
      <MemberAvatar
        memberId={memberId}
        name={name}
        hasPhoto={hasPhoto}
        className="size-14 text-lg lg:size-16 lg:text-xl"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name || "未填姓名"}</p>
        <p className="truncate text-[13px] text-muted-foreground">{title || "未填職稱"}</p>
        {listed !== undefined && (
          <span
            className={cn(
              "mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium",
              listed ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                listed ? "bg-success" : "bg-muted-foreground/50",
              )}
            />
            {listed ? "顯示於公開名錄" : "未顯示於公開名錄"}
          </span>
        )}
      </div>
      {extra}
    </div>
  );
}

export function ProfilePreview({
  displayName,
  title,
  draft,
  memberId,
  hasPhoto,
  lang = "zh",
}: {
  displayName: string;
  title: string;
  draft: ProfileDraft;
  memberId?: string | null;
  hasPhoto?: boolean;
  lang?: EditLanguage;
}) {
  // The English page falls back to Chinese field by field, as the public site does.
  const english = lang === "en";
  const pick = (en: string, zh: string) => (english && en.trim() ? en : zh);
  const shownName = pick(draft.displayNameEn, displayName);
  const shownTitle = pick(draft.titleEn, title);
  const bio = pick(draft.bioHtmlEn, draft.bioHtml);
  const research = pick(draft.researchInterestsEn, draft.researchInterests);
  const [html, setHtml] = useState("");
  useEffect(() => {
    // Browser DOMPurify is initialized only after hydration; SSR emits no draft HTML.
    // eslint-disable-next-line react/set-state-in-effect
    setHtml(DOMPurify.sanitize(bio, { ALLOWED_TAGS: allowedTags, ALLOWED_ATTR: [] }));
  }, [bio]);
  const contacts = [
    { icon: Mail, value: draft.publicEmail },
    { icon: Mail, value: draft.secondaryEmail },
    { icon: Globe, value: draft.websiteUrl },
    { icon: MapPin, value: pick(draft.officeEn, draft.office) },
  ].filter((entry) => entry.value);
  return (
    <section
      aria-label="個人頁預覽"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
    >
      <div className="border-b border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
        個人頁預覽 · {english ? "English" : "中文"}
      </div>
      <div className="p-5">
        <div className="flex items-center gap-3">
          <MemberAvatar
            memberId={memberId}
            name={displayName}
            hasPhoto={hasPhoto}
            className="size-12 text-lg"
          />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{shownName || "未填姓名"}</h2>
            {shownTitle && <p className="truncate text-sm text-muted-foreground">{shownTitle}</p>}
          </div>
        </div>
        {research && (
          <p className="mt-4 text-sm">
            <span className="text-muted-foreground">{english ? "Research: " : "研究興趣："}</span>
            {research}
          </p>
        )}
        {html ? (
          <div
            className="rich-text mt-4 line-clamp-[12] text-sm"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">尚未填寫個人介紹。</p>
        )}
        {contacts.length > 0 && (
          <ul className="mt-4 grid gap-1.5 border-t border-border pt-4 text-[13px]">
            {contacts.map(({ icon: Icon, value }, index) => (
              <li key={index} className="flex min-w-0 items-center gap-2">
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{value}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
