import { useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { appBack, previousIs } from "@ncku-hsulab/ui/navigation/history";
import { missingAltMessage } from "@/features/rich-text/lib/content-images";
import {
  changeAdminContent,
  getAdminContent,
  getAdminContentItem,
  previewAdminContent,
} from "@/features/content/server/content-admin.functions";
import { notifyWorkspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import { useConfirm } from "@/features/workspace/components/confirm";
import { useSignInAgain } from "@/features/auth/hooks/use-sign-in-again";
import { useNextPage } from "@/hooks/use-next-page";
import { extendedBeyond, useLoaderSeed } from "@/hooks/use-loader-seed";
import type { MenuPlacement } from "@/features/site/lib/menu-pages";

export type ContentItem = Extract<
  Awaited<ReturnType<typeof getAdminContentItem>>,
  { state: "ready" }
>["item"];
export type ContentKind = ContentItem["kind"];
export type ContentListing = Awaited<ReturnType<typeof getAdminContent>>;
export type StatusFilter = "all" | "DRAFT" | "PUBLISHED";
type ListFilters = { kind: ContentKind; status: StatusFilter; query: string; mine: boolean };
export type PostAuthorDraft = { memberId: string | null; externalName: string | null };
export type PostLocale = "zh" | "en";
type PostFields = {
  locale: PostLocale;
  summary: string;
  categoryId: string | null;
  seriesId: string | null;
  seriesPosition: number | null;
  tags: string[];
  authors: PostAuthorDraft[];
  publicationIds: string[];
};
type DraftFields = {
  slug: string;
  title: string;
  body: string;
  visibility: "PUBLIC" | "INTERNAL";
  navigationLabel: string;
  menuPlacement: MenuPlacement;
  menuPosition: number;
} & PostFields;
const emptyPost: PostFields = {
  locale: "zh",
  summary: "",
  categoryId: null,
  seriesId: null,
  seriesPosition: null,
  tags: [],
  authors: [],
  publicationIds: [],
};
const samePost = (a: PostFields, b: PostFields) =>
  a.locale === b.locale &&
  a.summary === b.summary &&
  a.categoryId === b.categoryId &&
  a.seriesId === b.seriesId &&
  a.seriesPosition === b.seriesPosition &&
  JSON.stringify([a.tags, a.authors, a.publicationIds]) ===
    JSON.stringify([b.tags, b.authors, b.publicationIds]);
export type Notice = { text: string; tone: "error" | "info" } | null;

/** Lists open on the viewer's own items; pages have no authors, so they always show all. */
export const defaultMine = (kind: string) => kind === "blog" || kind === "news";

export const kindNames: Record<ContentKind, string> = {
  news: "最新消息",
  blog: "部落格",
  page: "自訂頁面",
};
export const kindPaths: Record<ContentKind, string> = {
  news: "news",
  blog: "blogs",
  page: "pages",
};
export const contentErrors: Record<string, string> = {
  SIGNED_OUT: "登入已逾時。你的編輯都還在這頁；重新登入後會繼續儲存。",
  FORBIDDEN:
    "你的帳號已沒有管理這項內容的權限，所以變更無法儲存。如需繼續，請聯絡網站管理員調整角色。",
  INVALID: "內容格式不符，請檢查網址代稱、標題和正文長度。",
  CONFLICT: "資料已被修改或狀態已變更。請重新選取後再操作。",
  DUPLICATE_SLUG: "同一語言已有相同網址代稱的內容，請換一個。",
  AUTHOR_REQUIRED: "作者名單需要保留你自己，否則儲存後就無法再編輯。",
  ALT_REQUIRED: missingAltMessage(undefined),
  TRANSLATION_EXISTS: "另一種語言的版本已經存在，請從語言欄開啟。",
  RATE_LIMIT: "操作太頻繁，請稍等一分鐘再試。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};

function editorHtml(item: ContentItem): string {
  if (item.bodyFormat === "RICH_HTML") return item.body;
  const escape = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character] ?? character,
    );
  return item.body
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Post organisation is only sent for blog and news; pages ignore it. */
function toPayload(kind: ContentKind, draft: DraftFields) {
  const {
    locale,
    summary,
    categoryId,
    seriesId,
    seriesPosition,
    tags,
    authors,
    publicationIds,
    ...rest
  } = draft;
  return kind === "page"
    ? rest
    : {
        ...rest,
        locale,
        summary: summary.trim() || null,
        categoryId,
        seriesId,
        seriesPosition: seriesId ? seriesPosition : null,
        tags,
        authors: authors.filter((author) => author.memberId || author.externalName?.trim()),
        publicationIds,
      };
}

/**
 * What the address opens: an item (`?id=`), a new draft (`?create=true`) or the list. Opening
 * and closing the editor are navigations, so the page moves like any other level and the
 * browser's Back returns to the list where it was.
 */
export type StudioAddress = { id?: string; create: boolean };

/**
 * Content studio state: list filters, the open draft, autosave with version checks,
 * leave guards, preview and publish transitions. UI components only render this.
 */
export function useContentStudio(
  kind: ContentKind,
  initial: ContentListing,
  address: StudioAddress,
) {
  const confirm = useConfirm();
  const router = useRouter();
  const navigate = useNavigate({ from: "/workspace/content" });
  /** The list's own address (this kind, without the open item), as history records it. */
  const listHref = () =>
    router.buildLocation({
      from: "/workspace/content",
      to: ".",
      search: (current) => ({ kind: current.kind }),
    }).href;
  /** Set while the studio moves the address itself (after saving or deleting): nothing to ask. */
  const moving = useRef(false);
  const signIn = useSignInAgain();
  const { require: requireSignIn } = signIn;
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<ContentItem | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(() => defaultMine(kind));
  const [applied, setApplied] = useState<ListFilters>(() => ({
    kind,
    status: "all",
    query: "",
    mine: defaultMine(kind),
  }));
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const listRequest = useRef(0);
  const more = useNextPage();
  // A newer read of the default list (a revisit's background reload, a refresh after a write)
  // replaces the shown list while it is that same list, idle and not extended by more pages.
  useLoaderSeed(
    initial,
    !listLoading &&
      more.status !== "loading" &&
      applied.status === "all" &&
      applied.query === "" &&
      applied.mine === defaultMine(kind) &&
      !extendedBeyond(listing, initial),
    (source) => {
      setListing(source);
      setListError("");
    },
  );
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("<p></p>");
  const [visibility, setVisibility] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [navigationLabel, setNavigationLabel] = useState("");
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement>("NONE");
  const [menuPosition, setMenuPosition] = useState(0);
  const [post, setPost] = useState<PostFields>(emptyPost);
  const updatePost = (patch: Partial<PostFields>) =>
    setPost((current) => ({ ...current, ...patch }));
  const [saved, setSaved] = useState<DraftFields | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoError, setAutoError] = useState("");
  const [editorRevision, setEditorRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  /** The preview shows unpublished changes of a published item (not a never-published draft). */
  const [previewChanges, setPreviewChanges] = useState(false);
  const fail = (text: string) => setNotice({ text, tone: "error" });
  const succeed = (text: string) => {
    setNotice(null);
    toast.success(text);
  };
  const dirty =
    mode === "edit" &&
    item !== null &&
    saved !== null &&
    (slug !== saved.slug ||
      title !== saved.title ||
      body !== saved.body ||
      visibility !== saved.visibility ||
      navigationLabel !== saved.navigationLabel ||
      menuPlacement !== saved.menuPlacement ||
      menuPosition !== saved.menuPosition ||
      !samePost(post, saved));
  const autoReady =
    slug.length <= 80 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    title.trim().length > 0 &&
    title.trim().length <= 180 &&
    // Text or an image (a body may be a single figure, as the server allows).
    (/<img\b/i.test(body) ||
      body
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;|&#160;/gi, " ")
        .trim().length > 0) &&
    body.length <= 80_000;
  const unsaved =
    mode === "create"
      ? Boolean(
          slug ||
          title ||
          body !== "<p></p>" ||
          sourceOpen ||
          visibility !== "PUBLIC" ||
          navigationLabel ||
          menuPlacement !== "NONE" ||
          menuPosition !== 0 ||
          !samePost(post, emptyPost),
        )
      : mode === "edit" && (dirty || sourceOpen || autoSaving);
  const items = listing.state === "ready" ? listing.items : [];
  /** Who is listing: members see only their own posts and cannot manage taxonomy. */
  const viewer = listing.state === "ready" ? listing.viewer : null;

  useBlocker({
    shouldBlockFn: async () => !moving.current && (busy || autoSaving || !(await confirmLeave())),
    enableBeforeUnload: false,
  });

  /** Puts what the studio shows into the address, replacing this entry, without asking. */
  function moveTo(to: { id?: string; create?: true }) {
    moving.current = true;
    void navigate({
      search: (current) => ({ kind: current.kind, ...to }),
      replace: true,
      resetScroll: false,
    }).finally(() => {
      moving.current = false;
    });
  }

  // The address changed (a row, Back, a deep link): show what it names.
  const handled = useRef<string | null>(null);
  const addressKey = `${address.id ?? ""}|${address.create}`;
  const showAddress = useEffectEvent(() => {
    moving.current = false;
    if (address.id) {
      if (item?.id === address.id && mode === "edit") return;
      // An item that cannot be opened leaves the address as it was shown.
      const shown = mode === "edit" && item ? { id: item.id } : {};
      void select(kind, address.id, () => moveTo(shown));
    } else if (address.create) {
      if (mode === "create") return;
      if (listing.state === "ready") startDraft();
      else moveTo({});
    } else if (mode !== "list") leaveEditor();
  });
  useEffect(() => {
    if (handled.current === addressKey) return;
    handled.current = addressKey;
    showAddress();
  }, [addressKey]);

  useEffect(() => {
    if (!unsaved) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [unsaved]);

  // Drafts save in place; a published item's edits save as its draft revision.
  useEffect(() => {
    if (
      mode !== "edit" ||
      !item ||
      !dirty ||
      sourceOpen ||
      busy ||
      autoSaving ||
      autoError ||
      signIn.needed ||
      !autoReady
    )
      return;
    const draft: DraftFields = {
      slug,
      title,
      body,
      visibility,
      navigationLabel,
      menuPlacement,
      menuPosition,
      ...post,
    };
    const timer = window.setTimeout(async () => {
      setAutoSaving(true);
      try {
        const result = await changeAdminContent({
          data: {
            action: "update",
            kind: item.kind,
            id: item.id,
            version: item.version,
            ...toPayload(item.kind, draft),
            bodyFormat: "RICH_HTML",
          },
        });
        if (!result.ok) {
          // Paused until signed in again; the draft then saves by itself.
          if (result.error === "SIGNED_OUT") requireSignIn(() => undefined);
          else setAutoError(contentErrors[result.error]);
          return;
        }
        setItem((current) =>
          current?.id === item.id && current.kind === item.kind
            ? {
                ...current,
                slug: draft.slug,
                title: draft.title,
                body: draft.body,
                bodyFormat: "RICH_HTML",
                version: result.item.version,
                revision:
                  current.status === "PUBLISHED"
                    ? {
                        updatedAt: new Date().toISOString(),
                        editor: current.revision?.editor ?? "",
                      }
                    : current.revision,
              }
            : current,
        );
        setSaved(draft);
      } catch {
        setAutoError("無法確認自動儲存結果，可能是網路中斷。");
      } finally {
        setAutoSaving(false);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    mode,
    item,
    dirty,
    slug,
    title,
    body,
    visibility,
    navigationLabel,
    menuPlacement,
    menuPosition,
    post,
    sourceOpen,
    busy,
    autoSaving,
    autoError,
    autoReady,
    signIn.needed,
    requireSignIn,
  ]);

  async function loadFirst(next: ListFilters) {
    const request = ++listRequest.current;
    more.reset();
    setListLoading(true);
    setListError("");
    try {
      const result = await getAdminContent({ data: { ...next, cursor: null } });
      if (request === listRequest.current) {
        if (result.state === "SIGNED_OUT") signIn.require(() => void loadFirst(next));
        else if (result.state === "UNAVAILABLE")
          setListError("更新失敗，仍顯示上次取得的內容，請重試。");
        else {
          setApplied(next);
          setListing(result);
        }
      }
    } catch {
      if (request === listRequest.current) setListError("更新失敗，仍顯示上次取得的內容，請重試。");
    } finally {
      if (request === listRequest.current) setListLoading(false);
    }
  }

  /** The next page, when the reader nears the end; one request at a time, each page once. */
  function loadMore(options?: { retry?: boolean }) {
    if (listing.state !== "ready" || listLoading) return;
    const cursor = listing.nextCursor;
    void more.load(
      cursor,
      () => getAdminContent({ data: { ...applied, cursor } }),
      (result) => {
        if (result.state === "SIGNED_OUT") {
          signIn.require(() => loadMore({ retry: true }));
          return true;
        }
        if (result.state === "FORBIDDEN") return (setListing(result), true);
        if (result.state !== "ready") return false;
        setListing((current) =>
          current.state === "ready"
            ? { ...result, items: [...current.items, ...result.items] }
            : result,
        );
        return true;
      },
      options,
    );
  }

  async function refresh() {
    const request = ++listRequest.current;
    more.reset();
    const result = await getAdminContent({ data: { ...applied, cursor: null } });
    if (request !== listRequest.current) throw new Error("Content list changed");
    if (result.state === "FORBIDDEN") setListing(result);
    if (result.state !== "ready") throw new Error("Content list unavailable");
    setListing(result);
  }

  /** Loads an item into the editor; `onMissing` runs when it cannot be opened (not signed out). */
  async function select(
    nextKind: ContentKind,
    id: string,
    onMissing?: () => void,
  ): Promise<boolean> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await getAdminContentItem({ data: { kind: nextKind, id } });
      if (result.state === "SIGNED_OUT") {
        signIn.require(() => void select(nextKind, id, onMissing));
        return false;
      }
      if (result.state !== "ready") {
        onMissing?.();
        fail(result.state === "not-found" ? "這筆內容已不存在。" : contentErrors[result.state]);
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return false;
      }
      setItem(result.item);
      setSlug(result.item.slug);
      setTitle(result.item.title);
      const html = editorHtml(result.item);
      setBody(html);
      setVisibility(result.item.visibility);
      setNavigationLabel(result.item.navigationLabel ?? "");
      setMenuPlacement(result.item.menuPlacement);
      setMenuPosition(result.item.menuPosition);
      const loadedPost: PostFields = {
        locale: result.item.locale ?? "zh",
        summary: result.item.summary ?? "",
        categoryId: result.item.categoryId,
        seriesId: result.item.seriesId,
        seriesPosition: result.item.seriesPosition,
        tags: result.item.tags,
        authors: result.item.authors.map(({ memberId, externalName }) => ({
          memberId,
          externalName,
        })),
        publicationIds: result.item.publicationIds,
      };
      setPost(loadedPost);
      setSaved({
        slug: result.item.slug,
        title: result.item.title,
        body: html,
        visibility: result.item.visibility,
        navigationLabel: result.item.navigationLabel ?? "",
        menuPlacement: result.item.menuPlacement,
        menuPosition: result.item.menuPosition,
        ...loadedPost,
      });
      setAutoError("");
      setEditorRevision((current) => current + 1);
      setMode("edit");
      setSourceOpen(false);
      return true;
    } catch {
      onMissing?.();
      fail(contentErrors.UNAVAILABLE);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmLeave(): Promise<boolean> {
    return (
      !unsaved ||
      (await confirm("還沒儲存的變更會遺失。", {
        title: "放棄變更並離開？",
        confirmLabel: "放棄變更並離開",
        cancelLabel: "繼續編輯",
        destructive: true,
      }))
    );
  }

  /** Opens an item: from the list a level deeper; from the editor (a language) in its place. */
  function openItem(id: string) {
    if (address.id === id) return;
    void navigate({
      search: (current) => ({ kind: current.kind, id }),
      replace: mode !== "list",
    });
  }

  /** Opens a new draft, a level below the list. */
  function newDraft() {
    void navigate({ search: (current) => ({ kind: current.kind, create: true as const }) });
  }

  function startDraft() {
    setItem(null);
    setSlug("");
    setTitle("");
    setBody("<p></p>");
    setVisibility("PUBLIC");
    setNavigationLabel("");
    setMenuPlacement("NONE");
    setMenuPosition(0);
    setPost(emptyPost);
    setSaved(null);
    setAutoError("");
    setMode("create");
    setSourceOpen(false);
    setNotice(null);
  }

  /** The editor's ‹: back to the list (the leave guard asks about unsaved changes). */
  function backToList() {
    if (previousIs(listHref())) appBack();
    else void navigate({ search: (current) => ({ kind: current.kind }) });
  }

  function leaveEditor() {
    setMode("list");
    setSourceOpen(false);
    setNotice(null);
    void loadFirst(applied);
  }

  /** After a change that opened another item (a new draft saved, a translation started). */
  function showItem(id: string) {
    if (address.id !== id) moveTo({ id });
  }

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || sourceOpen || autoSaving) return;
    setBusy(true);
    setNotice(null);
    let committed = false;
    try {
      const result = item
        ? await changeAdminContent({
            data: {
              action: "update",
              kind: item.kind,
              id: item.id,
              version: item.version,
              ...toPayload(kind, {
                slug,
                title,
                body,
                visibility,
                navigationLabel,
                menuPlacement,
                menuPosition,
                ...post,
              }),
              bodyFormat: "RICH_HTML",
            },
          })
        : await changeAdminContent({
            data: (() => {
              const fields = toPayload(kind, {
                slug,
                title,
                body,
                visibility,
                navigationLabel,
                menuPlacement,
                menuPosition,
                ...post,
              });
              // With no authors chosen, the server makes the writer the first author.
              const { authors, ...rest } = fields as typeof fields & {
                authors?: PostAuthorDraft[];
              };
              return {
                action: "create" as const,
                kind,
                ...rest,
                ...(authors?.length ? { authors } : {}),
                bodyFormat: "RICH_HTML" as const,
              };
            })(),
          });
      if (!result.ok) {
        if (result.error === "SIGNED_OUT") signIn.require(() => void latest.current.save());
        else fail(contentErrors[result.error]);
        return;
      }
      notifyWorkspaceBadgesChanged();
      committed = true;
      await refresh();
      if (await select(result.item.kind, result.item.id)) {
        showItem(result.item.id);
        succeed(
          !item
            ? "草稿已建立，之後的變更會自動儲存。"
            : item.status === "PUBLISHED"
              ? "變更已存成草稿，公開頁維持原版。"
              : "草稿已儲存。",
        );
      }
    } catch {
      fail(
        committed
          ? "已儲存，但清單更新失敗；請重新整理。"
          : "無法確認儲存結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: StatusAction, confirmed = false) {
    if (!item || busy || sourceOpen || autoSaving) return;
    // Discarding also drops edits that were not saved yet; everything else needs them saved.
    if (dirty && action !== "discard") return;
    const pending = item.revision !== null || dirty;
    if (action === "discard" && !item.revision) {
      // Nothing saved yet: reopening the item restores the published version.
      if (confirmed || (await confirmDiscard())) await select(item.kind, item.id);
      return;
    }
    const moved = item.published !== null && slug !== item.published.slug;
    if (!confirmed) {
      const asked =
        action === "discard"
          ? await confirmDiscard()
          : await confirm(
              {
                publish: "公開網站會立即顯示這篇內容。",
                "publish-update": moved
                  ? "公開頁會換成這個版本，舊網址會轉到新網址。"
                  : "公開頁會換成這個版本。",
                unpublish:
                  moved && item.translations.some((entry) => entry.status === "PUBLISHED")
                    ? "下架後保留草稿內容，網址沿用已發布譯本的代稱。"
                    : pending
                      ? "公開網址會暫時讀不到；未發布的變更會留在草稿裡。"
                      : "公開網址會暫時讀不到，之後可以再發布。",
              }[action],
              {
                publish: { title: "發布這篇內容？", confirmLabel: "發布" },
                "publish-update": { title: "發布更新？", confirmLabel: "發布更新" },
                unpublish: { title: "下架這篇內容？", confirmLabel: "下架" },
              }[action],
            );
      if (!asked) return;
    }
    setBusy(true);
    setNotice(null);
    let committed = false;
    try {
      const result = await changeAdminContent({
        data: { action, kind: item.kind, id: item.id, version: item.version },
      });
      if (!result.ok) {
        if (result.error === "SIGNED_OUT") {
          signIn.require(() => void latest.current.changeStatus(action, true));
          return;
        }
        fail(
          result.error === "ALT_REQUIRED"
            ? missingAltMessage("missingAlt" in result ? result.missingAlt : undefined)
            : contentErrors[result.error],
        );
        return;
      }
      notifyWorkspaceBadgesChanged();
      committed = true;
      await refresh();
      if (await select(result.item.kind, result.item.id))
        succeed(
          {
            publish: "已發布，公開頁現在可閱讀。",
            "publish-update": "已發布更新，公開頁已換成新版本。",
            discard: "已捨棄變更，公開頁維持原版。",
            unpublish: "已下架，公開頁已不再顯示。",
          }[action],
        );
    } catch {
      fail(
        committed
          ? "狀態已變更，但清單更新失敗；請重新整理。"
          : "無法確認操作結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmDiscard() {
    return confirm("公開頁不受影響。", {
      title: "捨棄未發布的變更？",
      confirmLabel: "捨棄變更",
      destructive: true,
    });
  }

  /** Starts the other-language draft (same slug and organisation) and opens it. */
  async function translate() {
    if (!item || kind === "page" || dirty || sourceOpen) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await changeAdminContent({
        data: { action: "translate", kind: item.kind, id: item.id, version: item.version },
      });
      if (!result.ok) {
        if (result.error === "SIGNED_OUT") signIn.require(() => void latest.current.translate());
        else fail(contentErrors[result.error]);
        return;
      }
      notifyWorkspaceBadgesChanged();
      await refresh();
      if (await select(result.item.kind, result.item.id)) {
        showItem(result.item.id);
        succeed("已建立另一種語言的草稿，內容先複製原文，請翻譯後再發布。");
      }
    } catch {
      fail(contentErrors.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    if (sourceOpen) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await previewAdminContent({ data: { body, bodyFormat: "RICH_HTML" } });
      if (!result.ok && result.error === "SIGNED_OUT") {
        signIn.require(() => void latest.current.preview());
        return;
      }
      if (!result.ok || !result.html) {
        fail(result.ok ? contentErrors.INVALID : contentErrors[result.error]);
        return;
      }
      setPreviewHtml(result.html);
      setPreviewTitle(title || "未命名草稿");
      setPreviewChanges(item?.status === "PUBLISHED");
      setPreviewOpen(true);
    } catch {
      fail(contentErrors.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  // Retries after signing in again run the newest closures, which see the newest edits.
  const latest = useRef({ save, changeStatus, translate, preview });
  useEffect(() => {
    latest.current = { save, changeStatus, translate, preview };
  });

  const saveState: SaveState =
    mode === "create"
      ? "new"
      : autoError || signIn.needed
        ? "paused"
        : autoSaving
          ? "saving"
          : sourceOpen
            ? "source"
            : dirty
              ? autoReady
                ? "pending"
                : "invalid"
              : item?.status === "PUBLISHED"
                ? item.revision
                  ? "revised"
                  : "published"
                : "saved";

  return {
    kind,
    listing,
    items,
    mode,
    item,
    viewer,
    filters: { statusFilter, setStatusFilter, query, setQuery, mine, setMine, applied },
    list: { loading: listLoading, error: listError, more: more.status, loadFirst, loadMore },
    fields: {
      slug,
      setSlug,
      title,
      setTitle,
      body,
      setBody,
      visibility,
      setVisibility,
      navigationLabel,
      setNavigationLabel,
      menuPlacement,
      setMenuPlacement,
      menuPosition,
      setMenuPosition,
      post,
      updatePost,
    },
    status: {
      busy,
      autoSaving,
      autoError,
      sourceOpen,
      dirty,
      autoReady,
      saveState,
      editorRevision,
    },
    setSourceOpen,
    signIn,
    retryAutosave: () => setAutoError(""),
    notice,
    clearNotice: () => setNotice(null),
    previewState: {
      open: previewOpen,
      setOpen: setPreviewOpen,
      html: previewHtml,
      title: previewTitle,
      changes: previewChanges,
    },
    actions: {
      openItem,
      newDraft,
      backToList,
      save,
      changeStatus,
      preview,
      translate,
      /** A row deleted from the list (every language of it): it leaves, loaded pages stay. */
      afterListDeletion: (entry: { kind: ContentKind; id: string }) =>
        setListing((current) =>
          current.state === "ready"
            ? {
                ...current,
                items: current.items.filter(
                  (row) => !(row.kind === entry.kind && row.id === entry.id),
                ),
              }
            : current,
        ),
      afterDeletion: async () => {
        setItem(null);
        setSaved(null);
        setMode("list");
        setSourceOpen(false);
        // The draft is gone: back to the list without asking.
        moving.current = true;
        if (previousIs(listHref())) appBack();
        else moveTo({});
        try {
          await refresh();
          succeed("草稿已刪除。");
        } catch {
          fail("草稿已刪除，但清單更新失敗；請重新整理。");
        }
      },
    },
  };
}

/** Publishing a draft, replacing a published version with its changes, dropping them, unpublishing. */
export type StatusAction = "publish" | "publish-update" | "discard" | "unpublish";
export type SaveState =
  | "new"
  | "published"
  | "revised"
  | "paused"
  | "saving"
  | "source"
  | "pending"
  | "invalid"
  | "saved";
export type ContentStudio = ReturnType<typeof useContentStudio>;
