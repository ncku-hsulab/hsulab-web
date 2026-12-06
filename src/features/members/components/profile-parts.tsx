import type { ReactNode } from "react";
import { Input } from "@ncku-hsulab/ui/input";
import { FieldRow, insetControl, NavigationRow, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { Textarea } from "@ncku-hsulab/ui/textarea";
import { cn } from "@/lib/utils";
import { plainBioHtml } from "@/features/members/lib/member-links";
import type { EditLanguage } from "@/features/workspace/components/language-switch";

export const contactKeys = [
  "publicEmail",
  "secondaryEmail",
  "websiteUrl",
  "office",
  "researchInterests",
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
  return {
    bioHtml: item?.bioHtml ?? (item?.bio ? plainBioHtml(item.bio) : ""),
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
 * Name and title in the language being edited, as one group of field rows. English fields show
 * the Chinese value as a hint, because the English site falls back to it when they are empty.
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
  children,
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
  /** More rows in the same group (research interests on 我的公開頁). */
  children?: ReactNode;
}) {
  const english = lang === "en";
  const nameId = `${idPrefix}-name-${lang}`;
  const titleId = `${idPrefix}-title-${lang}`;
  return (
    <div lang={english ? "en" : undefined}>
      <Section label="姓名與職稱" footer={english ? "留空時英文網站顯示中文。" : undefined}>
        <FieldRow id={nameId} label={english ? "英文姓名" : "姓名"}>
          <Input
            id={nameId}
            value={english ? draft.displayNameEn : name}
            onChange={(event) =>
              english
                ? onDraft({ ...draft, displayNameEn: event.target.value })
                : onName(event.target.value)
            }
            required={!english}
            maxLength={180}
            disabled={disabled}
            placeholder={english ? name || "e.g. Yi-Yu Hsu" : "姓名"}
            className={cn(insetControl, "text-right")}
          />
        </FieldRow>
        <FieldRow id={titleId} label={english ? "英文職稱" : "職稱"}>
          <Input
            id={titleId}
            value={english ? draft.titleEn : title}
            onChange={(event) =>
              english
                ? onDraft({ ...draft, titleEn: event.target.value })
                : onTitle(event.target.value)
            }
            maxLength={160}
            disabled={disabled}
            placeholder={english ? title || "e.g. PhD student" : "例：博士班研究生"}
            className={cn(insetControl, "text-right")}
          />
        </FieldRow>
        {children}
      </Section>
    </div>
  );
}

const contactFields: Record<
  ContactKey,
  {
    label: string;
    type: string;
    maxLength: number;
    placeholder?: string;
    inputMode?: "email" | "url";
  }
> = {
  publicEmail: {
    label: "公開 Email",
    type: "email",
    inputMode: "email",
    maxLength: 254,
    placeholder: "name@example.edu",
  },
  secondaryEmail: {
    label: "其他 Email",
    type: "email",
    inputMode: "email",
    maxLength: 254,
    placeholder: "選填",
  },
  websiteUrl: {
    label: "個人網站",
    type: "url",
    inputMode: "url",
    maxLength: 2048,
    placeholder: "https://",
  },
  researchInterests: { label: "研究興趣", type: "text", maxLength: 2000 },
  office: { label: "辦公室", type: "text", maxLength: 200, placeholder: "例：工程館 501" },
};

/** Research and office follow the language being edited; emails and website are shared. */
const localized: Partial<Record<ContactKey, EnglishKey>> = {
  researchInterests: "researchInterestsEn",
  office: "officeEn",
};

/** Contact details (and research interests) as field rows, one row per field. */
export function ProfileContactRows({
  draft,
  onChange,
  disabled,
  idPrefix = "profile",
  lang = "zh",
  only = contactKeys,
}: {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
  disabled: boolean;
  idPrefix?: string;
  lang?: EditLanguage;
  only?: readonly ContactKey[];
}) {
  return only.map((base) => {
    const english = lang === "en" ? localized[base] : undefined;
    const key: ContactKey | EnglishKey = english ?? base;
    const field = contactFields[base];
    const id = `${idPrefix}-${key}`;
    const label = english ? `英文${field.label}` : field.label;
    return base === "researchInterests" ? (
      <FieldRow key={key} id={id} label={label} stacked hint="以頓號或逗號分隔幾個關鍵詞。">
        <Textarea
          id={id}
          rows={2}
          lang={english ? "en" : undefined}
          maxLength={field.maxLength}
          value={draft[key]}
          disabled={disabled}
          placeholder={english ? draft[base] || "e.g. medical imaging" : "例：醫學影像、表徵學習"}
          onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
          className={cn(insetControl, "h-auto min-h-12 resize-none py-3 [field-sizing:content]")}
        />
      </FieldRow>
    ) : (
      <FieldRow key={key} id={id} label={label}>
        <Input
          id={id}
          type={field.type}
          inputMode={field.inputMode}
          autoCapitalize="off"
          lang={english ? "en" : undefined}
          maxLength={field.maxLength}
          value={draft[key]}
          disabled={disabled}
          placeholder={english ? draft[base] || undefined : field.placeholder}
          onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
          className={cn(insetControl, "text-right")}
        />
      </FieldRow>
    );
  });
}

/** Contact details as one group of field rows; only what the member wants public. */
export function ProfileContactFields(props: Parameters<typeof ProfileContactRows>[0]) {
  return (
    <Section
      label="聯絡方式"
      footer={props.lang === "en" ? "Email 與網站不分語言；留空時英文網站顯示中文。" : undefined}
    >
      <ProfileContactRows {...props} />
    </Section>
  );
}

type Works = {
  publications: { id: string; title: string; year: number; venue: string }[];
  posts: { id: string; title: string; slug: string; locale: "ZH" | "EN" }[];
};

/** What the public page lists: research outputs and posts, each opening on the public site. */
export function MemberWorks({ item }: { item: Works }) {
  return (
    <>
      <Section caption={`研究成果 ${item.publications.length}`}>
        {item.publications.length ? (
          item.publications.map((work) => (
            <NavigationRow
              key={work.id}
              title={work.title}
              subtitle={`${work.year} · ${work.venue}`}
              href={`/zh/publications#publication-${work.id}`}
              external
            />
          ))
        ) : (
          <ValueRow label="尚無已公開的關聯成果" muted />
        )}
      </Section>
      <Section caption={`文章 ${item.posts.length}`}>
        {item.posts.length ? (
          item.posts.map((post) => (
            <NavigationRow
              key={post.id}
              title={post.title}
              href={`/${post.locale === "EN" ? "en" : "zh"}/blogs/${encodeURIComponent(post.slug)}`}
              external
            />
          ))
        ) : (
          <ValueRow label="尚無已公開的文章" muted />
        )}
      </Section>
    </>
  );
}
