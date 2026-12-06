import { FileText, Newspaper, NotebookPen } from "lucide-react";
import { useState } from "react";
import { NavigationRow, Section } from "@ncku-hsulab/ui/list";
import { hasLevel } from "@/features/auth/lib/website-level";
import { useWorkspaceLevel } from "@/features/workspace/hooks/use-workspace-level";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { DocLink } from "@/features/docs/doc-link";
import { PhotoEditor } from "./photo-editor";
import {
  MemberWorks,
  ProfileContactFields,
  ProfileContactRows,
  ProfileNameFields,
  profileDraft,
  type ProfileDraft,
} from "./profile-parts";
import { SectionPage, useProfileSave, type SectionProps } from "./profile-section-page";

const same = (a: Partial<ProfileDraft>, b: Partial<ProfileDraft>) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Name, title and research interests, in either language. */
export function BasicSection({ item, onSaved, lang, onLang }: SectionProps) {
  const saved = profileDraft(item);
  const [name, setName] = useState(item.displayName);
  const [title, setTitle] = useState(item.title ?? "");
  const [draft, setDraft] = useState(saved);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const pick = ({
    displayNameEn,
    titleEn,
    researchInterests,
    researchInterestsEn,
  }: ProfileDraft) => ({ displayNameEn, titleEn, researchInterests, researchInterestsEn });
  const dirty =
    name !== item.displayName || title !== (item.title ?? "") || !same(pick(draft), pick(saved));

  return (
    <SectionPage
      note={
        <>
          姓名、職稱與研究興趣會出現在公開頁頂端；英文欄位留空時，英文網站顯示中文。{" "}
          <DocLink topic="profile" section="languages" variant="info" />
        </>
      }
      lang={lang}
      onLang={onLang}
      englishMissing={!draft.displayNameEn && !draft.titleEn && !draft.researchInterestsEn}
      dirty={dirty}
      busy={busy}
      error={error}
      onSave={() => void save({ displayName: name, title, draft: pick(draft) })}
    >
      <ProfileNameFields
        lang={lang}
        name={name}
        title={title}
        onName={setName}
        onTitle={setTitle}
        draft={draft}
        onDraft={setDraft}
        disabled={busy}
      >
        <ProfileContactRows
          lang={lang}
          draft={draft}
          onChange={setDraft}
          disabled={busy}
          only={["researchInterests"]}
        />
      </ProfileNameFields>
    </SectionPage>
  );
}

/** Contact lines; only what the member wants public. */
export function ContactSection({ item, onSaved, lang, onLang }: SectionProps) {
  const saved = profileDraft(item);
  const [draft, setDraft] = useState(saved);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const pick = ({ publicEmail, secondaryEmail, websiteUrl, office, officeEn }: ProfileDraft) => ({
    publicEmail,
    secondaryEmail,
    websiteUrl,
    office,
    officeEn,
  });

  return (
    <SectionPage
      note="只填願意公開的；留空的項目不會出現在公開頁。"
      lang={lang}
      onLang={onLang}
      englishMissing={Boolean(draft.office) && !draft.officeEn}
      dirty={!same(pick(draft), pick(saved))}
      busy={busy}
      error={error}
      onSave={() => void save({ draft: pick(draft) })}
    >
      <ProfileContactFields
        lang={lang}
        draft={draft}
        onChange={setDraft}
        disabled={busy}
        only={["publicEmail", "secondaryEmail", "websiteUrl", "office"]}
      />
    </SectionPage>
  );
}

/** Photos save on upload, so this page has nothing to save. */
export function PhotosSection({ item }: SectionProps) {
  return (
    <SectionPage
      note={
        <>
          大頭照用在名錄與作者；形象照放在公開頁頂端。上傳或裁切後立即生效。{" "}
          <DocLink topic="profile" section="photos" variant="info" />
        </>
      }
    >
      <PhotoEditor
        memberId={item.id}
        avatarUpdatedAt={item.avatarUpdatedAt}
        portraitUpdatedAt={item.portraitUpdatedAt}
      />
    </SectionPage>
  );
}

/** The introduction gets the whole page: a writing surface, not a form field. */
export function BioSection({ item, onSaved, lang, onLang }: SectionProps) {
  const saved = profileDraft(item);
  const [draft, setDraft] = useState({ bioHtml: saved.bioHtml, bioHtmlEn: saved.bioHtmlEn });
  const [sourceOpen, setSourceOpen] = useState(false);
  const { busy, error, save } = useProfileSave(item, onSaved);
  const english = lang === "en";

  return (
    <SectionPage
      note="公開頁的主要內容：研究方向、經歷或想讓訪客知道的事。"
      lang={lang}
      onLang={onLang}
      englishMissing={!draft.bioHtmlEn}
      dirty={draft.bioHtml !== saved.bioHtml || draft.bioHtmlEn !== saved.bioHtmlEn}
      busy={busy}
      error={error}
      blockedReason={sourceOpen ? "HTML 編輯中，套用後才能儲存。" : undefined}
      onSave={() => void save({ draft })}
    >
      <div className="flex min-h-[calc(100dvh-16rem)] flex-col" lang={english ? "en" : undefined}>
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
      icon: FileText,
      href: "/workspace/publications?create=true",
    },
    {
      label: "部落格文章",
      icon: NotebookPen,
      href: "/workspace/content?kind=blog&create=true",
    },
    ...(level && hasLevel(level, "editor")
      ? [{ label: "最新消息", icon: Newspaper, href: "/workspace/content?kind=news&create=true" }]
      : []),
  ];
  return (
    <SectionPage
      note={
        <>
          你是作者的成果與文章，發布後會自動列在這裡；要增減，請在該篇的作者欄加入或移除自己。{" "}
          <DocLink topic="profile" section="works" variant="info" />
        </>
      }
    >
      <MemberWorks item={item} />
      {level && (
        <Section caption="新增">
          {creates.map((entry) => (
            <NavigationRow
              key={entry.label}
              icon={entry.icon}
              title={entry.label}
              href={entry.href}
            />
          ))}
        </Section>
      )}
    </SectionPage>
  );
}
