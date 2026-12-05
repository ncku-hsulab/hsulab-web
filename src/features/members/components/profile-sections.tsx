import { Link } from "@tanstack/react-router";
import { Building2, Globe, Mail, MailPlus, Plus, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { hasLevel } from "@/features/auth/lib/website-level";
import { useWorkspaceLevel } from "@/features/workspace/hooks/use-workspace-level";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { PhotoEditor } from "./photo-editor";
import { MemberWorks, profileDraft, type ProfileDraft } from "./profile-parts";
import {
  FieldCard,
  focusFieldFromSurface,
  SectionPage,
  fieldInput,
  useProfileSave,
  type SectionProps,
} from "./profile-section-page";
import { DocLink } from "@/features/docs/doc-link";

const same = (a: Partial<ProfileDraft>, b: Partial<ProfileDraft>) =>
  JSON.stringify(a) === JSON.stringify(b);

function pick<K extends keyof ProfileDraft>(draft: ProfileDraft, keys: readonly K[]) {
  return Object.fromEntries(keys.map((key) => [key, draft[key]])) as Pick<ProfileDraft, K>;
}

/** Name, title and research interests, in either language. */
export function BasicSection({ item, onSaved, lang, onLang }: SectionProps) {
  const keys = ["displayNameEn", "titleEn", "researchInterests", "researchInterestsEn"] as const;
  const saved = pick(profileDraft(item), keys);
  const [name, setName] = useState(item.displayName);
  const [title, setTitle] = useState(item.title ?? "");
  const [draft, setDraft] = useState(saved);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const english = lang === "en";
  const set = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  const dirty = name !== item.displayName || title !== (item.title ?? "") || !same(draft, saved);

  return (
    <SectionPage
      title="基本資料"
      note={
        english ? (
          <>
            英文欄位留空時，英文網站會顯示中文。{" "}
            <DocLink topic="profile" section="languages" />
          </>
        ) : (
          "姓名、職稱與研究興趣會出現在公開頁頂端。"
        )
      }
      lang={lang}
      onLang={onLang}
      englishMissing={!draft.displayNameEn && !draft.titleEn && !draft.researchInterestsEn}
      dirty={dirty}
      busy={busy}
      error={error}
      onSave={() => void save({ displayName: name, title, draft })}
    >
      <div className="grid gap-3" lang={english ? "en" : undefined}>
        <FieldCard id="profile-name" label={english ? "英文姓名" : "姓名"}>
          <input
            id="profile-name"
            value={english ? draft.displayNameEn : name}
            onChange={(event) =>
              english ? set({ displayNameEn: event.target.value }) : setName(event.target.value)
            }
            required={!english}
            maxLength={180}
            disabled={busy}
            placeholder={english ? name || "Your name" : "姓名"}
            className={`${fieldInput} text-[20px] font-semibold tracking-tight`}
          />
        </FieldCard>
        <FieldCard id="profile-title" label={english ? "英文職稱" : "職稱"}>
          <input
            id="profile-title"
            value={english ? draft.titleEn : title}
            onChange={(event) =>
              english ? set({ titleEn: event.target.value }) : setTitle(event.target.value)
            }
            maxLength={160}
            disabled={busy}
            placeholder={english ? title || "e.g. PhD student" : "例如：博士班研究生"}
            className={fieldInput}
          />
        </FieldCard>
        <FieldCard
          id="profile-interests"
          label={english ? "英文研究興趣" : "研究興趣"}
          hint="以頓號或逗號分隔幾個關鍵詞即可。"
        >
          <textarea
            id="profile-interests"
            rows={2}
            maxLength={2000}
            value={english ? draft.researchInterestsEn : draft.researchInterests}
            onChange={(event) =>
              set(
                english
                  ? { researchInterestsEn: event.target.value }
                  : { researchInterests: event.target.value },
              )
            }
            disabled={busy}
            placeholder={
              english
                ? draft.researchInterests || "e.g. medical imaging"
                : "例如：醫學影像、表徵學習、運動分析"
            }
            className={`${fieldInput} resize-none leading-relaxed [field-sizing:content]`}
          />
        </FieldCard>
      </div>
    </SectionPage>
  );
}

/** One editable line with a leading icon, like a contact card. */
function IconField({
  id,
  icon: Icon,
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  placeholder,
  maxLength,
  disabled,
  lang,
}: {
  id: string;
  icon: LucideIcon;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: "email" | "url";
  placeholder?: string;
  maxLength: number;
  disabled: boolean;
  lang?: string;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pointer convenience only; the labelled input stays keyboard-focusable.
    <div
      className="flex cursor-text items-center gap-3 rounded-2xl bg-muted/45 px-4 focus-within:bg-muted/70"
      lang={lang}
      onClick={(event) => focusFieldFromSurface(event, id)}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="grid min-w-0 flex-1 py-2.5">
        <label htmlFor={id} className="text-[12px] font-medium text-muted-foreground">
          {label}
        </label>
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          autoCapitalize="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          className={`${fieldInput} py-0.5`}
        />
      </div>
    </div>
  );
}

/** Contact lines; only what the member wants public. */
export function ContactSection({ item, onSaved, lang, onLang }: SectionProps) {
  const keys = ["publicEmail", "secondaryEmail", "websiteUrl", "office", "officeEn"] as const;
  const saved = pick(profileDraft(item), keys);
  const [draft, setDraft] = useState(saved);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const english = lang === "en";
  const set = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));

  return (
    <SectionPage
      title="聯絡方式"
      note="只填願意公開的；留空的項目不會出現在公開頁。"
      lang={lang}
      onLang={onLang}
      englishMissing={Boolean(draft.office) && !draft.officeEn}
      dirty={!same(draft, saved)}
      busy={busy}
      error={error}
      onSave={() => void save({ draft })}
    >
      <div className="grid gap-2.5">
        <IconField
          id="profile-email"
          icon={Mail}
          label="公開 Email"
          type="email"
          inputMode="email"
          maxLength={254}
          value={draft.publicEmail}
          onChange={(publicEmail) => set({ publicEmail })}
          placeholder="name@example.com"
          disabled={busy}
        />
        <IconField
          id="profile-email-2"
          icon={MailPlus}
          label="其他聯絡 Email"
          type="email"
          inputMode="email"
          maxLength={254}
          value={draft.secondaryEmail}
          onChange={(secondaryEmail) => set({ secondaryEmail })}
          placeholder="選填"
          disabled={busy}
        />
        <IconField
          id="profile-website"
          icon={Globe}
          label="個人網站"
          type="url"
          inputMode="url"
          maxLength={2048}
          value={draft.websiteUrl}
          onChange={(websiteUrl) => set({ websiteUrl })}
          placeholder="https://…"
          disabled={busy}
        />
        <IconField
          id="profile-office"
          icon={Building2}
          label={english ? "辦公室（英文）" : "辦公室"}
          maxLength={200}
          value={english ? draft.officeEn : draft.office}
          onChange={(value) => set(english ? { officeEn: value } : { office: value })}
          placeholder={english ? draft.office || "Office" : "例如：工程館 501"}
          disabled={busy}
          lang={english ? "en" : undefined}
        />
      </div>
    </SectionPage>
  );
}

/** Photos save on upload, so this page has nothing to save. */
export function PhotosSection({ item }: SectionProps) {
  return (
    <SectionPage
      title="照片"
      note={
        <>
          大頭照用在名錄與作者；形象照放在公開頁頂端。上傳或裁切後立即生效。{" "}
          <DocLink topic="profile" section="photos" />
        </>
      }
    >
      <div className="rounded-3xl bg-muted/45 p-4 sm:p-6">
        <PhotoEditor
          memberId={item.id}
          avatarUpdatedAt={item.avatarUpdatedAt}
          portraitUpdatedAt={item.portraitUpdatedAt}
        />
      </div>
    </SectionPage>
  );
}

/** The introduction gets the whole page: a writing surface, not a form field. */
export function BioSection({ item, onSaved, lang, onLang }: SectionProps) {
  const saved = pick(profileDraft(item), ["bioHtml", "bioHtmlEn"] as const);
  const [draft, setDraft] = useState(saved);
  const [sourceOpen, setSourceOpen] = useState(false);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const english = lang === "en";

  return (
    <SectionPage
      title="個人介紹"
      lang={lang}
      onLang={onLang}
      englishMissing={!draft.bioHtmlEn}
      dirty={!same(draft, saved)}
      busy={busy}
      error={error}
      blockedReason={sourceOpen ? "HTML 編輯中，套用後才能儲存" : undefined}
      onSave={() => void save({ draft })}
    >
      {/* Phones write edge to edge; wider screens get a writing card. */}
      <div
        className="-mx-4 flex min-h-[calc(100dvh-14rem)] flex-col px-5 sm:mx-0 sm:rounded-3xl sm:bg-card sm:p-4 sm:shadow-soft"
        lang={english ? "en" : undefined}
      >
        <span id="content-body-label" className="sr-only">
          {english ? "英文個人介紹" : "個人介紹"}
        </span>
        <ContentEditor
          key={lang}
          value={english ? draft.bioHtmlEn : draft.bioHtml}
          onChange={(html) =>
            setDraft((current) => ({ ...current, [english ? "bioHtmlEn" : "bioHtml"]: html }))
          }
          disabled={busy}
          images
          onSourceModeChange={setSourceOpen}
        />
      </div>
    </SectionPage>
  );
}

/** Read-only: works follow authorship set on each publication or post. */
export function WorksSection({ item }: SectionProps) {
  const level = useWorkspaceLevel();
  // Only what this level may create: members write outputs and blog posts, editors also news.
  const creates = [
    {
      label: "研究成果",
      to: "/workspace/publications" as const,
      search: { create: true as const },
    },
    {
      label: "部落格文章",
      to: "/workspace/content" as const,
      search: { kind: "blog" as const, create: true as const },
    },
    ...(level && hasLevel(level, "editor")
      ? [
          {
            label: "最新消息",
            to: "/workspace/content" as const,
            search: { kind: "news" as const, create: true as const },
          },
        ]
      : []),
  ];
  return (
    <SectionPage
      title="公開成果"
      note={
        <>
          你是作者的成果與文章，發布後會自動列在這裡。要增減，請在該篇的作者欄加入或移除自己。{" "}
          <DocLink topic="profile" section="works" />
        </>
      }
    >
      <div className="rounded-3xl bg-muted/45 p-4 sm:p-6">
        <MemberWorks item={item} />
      </div>
      {level && (
        <nav aria-label="新增內容" className="flex flex-wrap items-center gap-1.5 px-1">
          <span className="mr-1 text-[13px] text-muted-foreground">新增</span>
          {creates.map((entry) => (
            <Link
              key={entry.label}
              to={entry.to}
              search={entry.search}
              className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-[13px] text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:h-10"
            >
              <Plus className="size-3.5 text-muted-foreground" aria-hidden />
              {entry.label}
            </Link>
          ))}
        </nav>
      )}
    </SectionPage>
  );
}
