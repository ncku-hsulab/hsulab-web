import {
  AtSign,
  BookOpenText,
  Camera,
  Eye,
  EyeOff,
  FileText,
  History,
  IdCard,
  Languages,
  Link2,
  Link2Off,
  Loader2,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { PhotoEditor } from "./photo-editor";
import { Notice } from "@/features/workspace/components/page-layout";
import {
  SectionWorkspace,
  type WorkspaceSection,
} from "@/features/workspace/components/section-workspace";
import {
  MemberWorks,
  EnglishProfileFields,
  ProfileContactFields,
  ProfileHero,
  ProfilePreview,
} from "./profile-parts";
import { type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { AccountBinding } from "./account-binding";

export const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  list: "設為公開",
  unlist: "設為不公開",
  "self-update": "本人更新",
  link: "綁定帳號",
  unlink: "解除綁定",
};

const visibilityOptions = [
  {
    value: true,
    title: "公開",
    points: ["出現在成員名錄", "有公開個人頁，可被預約", "文章與論文的作者名稱連到個人頁"],
  },
  {
    value: false,
    title: "不公開",
    points: ["不出現在名錄，沒有公開個人頁", "不能被預約", "文章與論文仍保留作者名稱，不連結"],
  },
];

/** Public or not, as two plain choices with what each means on the site. */
function VisibilityChoice({
  listed,
  onChange,
  disabled,
}: {
  listed: boolean;
  onChange: (listed: boolean) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="grid gap-2.5 sm:grid-cols-2" disabled={disabled}>
      <legend className="sr-only">公開顯示</legend>
      {visibilityOptions.map((option) => (
        <label
          key={option.title}
          className="relative flex cursor-pointer flex-col gap-2 rounded-2xl border border-border bg-card p-4 transition-colors has-checked:border-primary/40 has-checked:bg-accent/60 has-focus-visible:ring-2 has-focus-visible:ring-ring/40"
        >
          <span className="flex items-center gap-2.5">
            <input
              type="radio"
              name="member-visibility"
              checked={listed === option.value}
              onChange={() => onChange(option.value)}
              className="size-4 accent-primary"
            />
            <span className="font-medium">{option.title}</span>
          </span>
          <ul className="grid gap-1 pl-6.5 text-[13px] text-muted-foreground">
            {option.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </label>
      ))}
    </fieldset>
  );
}

export function MemberEditor({ admin }: { admin: MemberAdmin }) {
  const { item, mode, fields, busy, dirty, error, actions, account } = admin;
  const reduced = useReducedMotion();
  const saveDisabled = busy || account.busy || fields.sourceOpen || Boolean(item && !dirty);
  const locked = busy || account.busy;
  const sections: WorkspaceSection[] = [
    {
      id: "basics",
      group: "個人資料",
      label: "基本資料",
      icon: IdCard,
      description: "姓名與職稱。",
      content: (
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="member-name">姓名</Label>
              <Input
                id="member-name"
                value={fields.displayName}
                onChange={(event) => fields.setDisplayName(event.target.value)}
                required
                maxLength={180}
                disabled={busy}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="member-title">
                職稱 <span className="font-normal text-muted-foreground">（選填）</span>
              </Label>
              <Input
                id="member-title"
                value={fields.title}
                onChange={(event) => fields.setTitle(event.target.value)}
                maxLength={160}
                disabled={busy}
              />
            </div>
          </div>
        </div>
      ),
    },
    ...(item
      ? [
          {
            id: "photos",
            group: "個人資料",
            label: "照片",
            icon: Camera,
            meta: item.avatarUpdatedAt ? "已上傳" : undefined,
            description: "上傳後立即生效，不需要按儲存。",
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
      id: "visibility",
      group: "公開設定",
      label: "公開顯示",
      icon: fields.isListed ? Eye : EyeOff,
      meta: fields.isListed ? "公開中" : "不公開",
      description: "是否出現在公開網站。",
      content: (
        <VisibilityChoice listed={fields.isListed} onChange={fields.setIsListed} disabled={busy} />
      ),
    },
    {
      id: "bio",
      group: "內容",
      label: "個人介紹",
      icon: FileText,
      description: "顯示在公開個人頁的主要內容。",
      content: (
        <>
          <span id="content-body-label" className="sr-only">
            成員介紹
          </span>
          <ContentEditor
            key={item ? `${item.id}:${item.version}` : "new"}
            value={fields.draft.bioHtml}
            onChange={(bioHtml) => fields.setDraft((previous) => ({ ...previous, bioHtml }))}
            disabled={locked}
            onSourceModeChange={fields.setSourceOpen}
          />
          {fields.sourceOpen && (
            <Notice tone="warning" className="mt-3">
              請先套用或取消 HTML 編輯，再儲存。
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "english",
      group: "內容",
      label: "英文版本",
      icon: Languages,
      meta: fields.draft.displayNameEn || fields.draft.bioHtmlEn ? "已填" : undefined,
      description: "英文網站使用的內容；沒填的欄位會顯示中文。",
      content: (
        <EnglishProfileFields
          idPrefix="member"
          draft={fields.draft}
          onChange={fields.setDraft}
          disabled={locked}
          bioLabelId="member-bio-en-label"
          bioEditor={
            <ContentEditor
              key={item ? `${item.id}:${item.version}:en` : "new:en"}
              value={fields.draft.bioHtmlEn}
              onChange={(bioHtmlEn) => fields.setDraft((previous) => ({ ...previous, bioHtmlEn }))}
              disabled={locked}
              onSourceModeChange={fields.setSourceOpen}
              labelledBy="member-bio-en-label"
            />
          }
        />
      ),
    },
    {
      id: "contact",
      group: "內容",
      label: "聯絡與研究",
      icon: AtSign,
      description: "只填寫成員願意公開的資訊。",
      content: (
        <ProfileContactFields
          idPrefix="member"
          draft={fields.draft}
          onChange={fields.setDraft}
          disabled={locked}
        />
      ),
    },
    ...(item
      ? [
          {
            id: "works",
            group: "公開頁",
            label: "公開成果",
            icon: BookOpenText,
            meta: String(item.publications.length + item.posts.length),
            description: "依成果作者關聯及文章建立紀錄自動彙整。",
            content: <MemberWorks item={item} />,
          },
          {
            id: "account",
            group: "帳號",
            label: "帳號綁定",
            icon: item.accountLinked ? Link2 : Link2Off,
            meta: item.accountLinked ? "已綁定" : "未綁定",
            description: "連結單一入口帳號後，成員可以登入編輯自己的公開頁。",
            content: <AccountBinding admin={admin} />,
          },
          {
            id: "history",
            group: "帳號",
            label: "操作紀錄",
            icon: History,
            meta: `${item.history.length} 筆`,
            description: "最近的建立、更新與綁定紀錄。",
            content: (
              <ol className="grid gap-3 border-l border-border pl-4">
                {item.history.map((event, index) => (
                  <li key={`${event.version}:${index}`} className="text-[13px]">
                    <strong className="font-medium">{historyNames[event.action] ?? "更新"}</strong>
                    <span className="text-muted-foreground"> · 版本 {event.version}</span>
                    <time
                      dateTime={event.createdAt}
                      className="block text-xs text-muted-foreground"
                    >
                      {formatTaipei(event.createdAt)}（台灣時間）
                    </time>
                  </li>
                ))}
              </ol>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <form onSubmit={(event) => void actions.save(event)}>
        <SectionWorkspace
          onBack={() => void actions.backToList()}
          backLabel="返回成員列表"
          title={mode === "create" ? "新增成員" : fields.displayName || "未命名成員"}
          subtitle={
            mode === "create" ? (
              "儲存後可上傳照片與綁定帳號"
            ) : (
              <span className={dirty ? "text-warning" : undefined}>
                {dirty ? "有尚未儲存的變更" : `版本 ${item?.version}`}
              </span>
            )
          }
          notice={error ? <Notice tone="error">{error}</Notice> : undefined}
          actions={
            <Button type="submit" size="sm" disabled={saveDisabled}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "create" ? "建立成員" : "儲存"}
            </Button>
          }
          hero={
            <ProfileHero
              memberId={item?.id}
              name={fields.displayName}
              title={fields.title}
              hasPhoto={Boolean(item?.avatarUpdatedAt)}
              listed={fields.isListed}
            />
          }
          preview={
            <ProfilePreview
              displayName={fields.displayName}
              title={fields.title}
              draft={fields.draft}
              memberId={item?.id}
              hasPhoto={Boolean(item?.avatarUpdatedAt)}
            />
          }
          previewTitle="個人頁預覽"
          sections={sections}
        />
        <AnimatePresence>
          {dirty && item && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full bg-foreground py-2 pr-2 pl-5 text-sm text-background shadow-float lg:bottom-6"
            >
              <span>有尚未儲存的變更</span>
              <Button
                type="submit"
                size="sm"
                disabled={saveDisabled}
                className="rounded-full bg-marker text-foreground hover:bg-marker/85"
              >
                儲存
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      <form id="member-account-search" hidden onSubmit={(event) => void account.search(event)} />
    </>
  );
}
