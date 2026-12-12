import { useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { appBack, previousIs } from "@ncku-hsulab/ui/navigation/history";
import { publicationPreview, savedTarget } from "@/features/publications/lib/publication-draft";
import { missingAltMessage } from "@/features/rich-text/lib/content-images";
import {
  changePublication,
  confirmPublicationDoi,
  getAdminPublication,
  getAdminPublications,
  getDoiMetadata,
  getPublicationMembers,
  previewPublicationBody,
} from "@/features/publications/server/publication-admin.functions";
import {
  changePublicationAuthorClaim,
  changePublicationAuthorLink,
} from "@/features/publications/server/publication-author-link.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import { useSignInAgain } from "@/features/auth/hooks/use-sign-in-again";
import { useNextPage } from "@/hooks/use-next-page";
import { extendedBeyond, useLoaderSeed } from "@/hooks/use-loader-seed";
import type {
  PublicationFilters,
  PublicationSort,
} from "@/features/publications/lib/publication-list-params";

export type Item = Extract<
  Awaited<ReturnType<typeof getAdminPublication>>,
  { state: "ready" }
>["item"];
export type Author = { memberId: string | null; externalName: string | null };
export type Status = PublicationFilters["status"];
export const typeLabels = {
  JOURNAL_ARTICLE: "期刊論文",
  CONFERENCE_PAPER: "會議論文",
  RESEARCH: "研究方向",
  RESEARCH_UPDATE: "研究近況",
  PROJECT: "專案／計畫",
} as const;
export type PublicationType = keyof typeof typeLabels;
export type FilterType = PublicationType | "all";
export type Showcase = PublicationFilters["showcase"];
type DoiPaper = Extract<Awaited<ReturnType<typeof getDoiMetadata>>, { state: "ready" }>["paper"];

export const messages: Record<string, string> = {
  SIGNED_OUT: "登入已逾時。你的編輯都還在這頁；重新登入後會繼續儲存。",
  FORBIDDEN:
    "你的帳號已沒有管理這筆成果的權限，所以變更無法儲存。如需繼續，請聯絡網站管理員調整角色。",
  INVALID:
    "請檢查必填欄位、正文長度、DOI 與作者資料；網址須為完整 HTTP(S) 網址，進度只接受純文字。",
  CONFLICT: "這筆資料已變更。請重新開啟後再操作。",
  DUPLICATE_DOI: "這個 DOI 已存在。",
  DUPLICATE_SLUG: "這個公開網址已被其他成果使用（或曾經使用），請換一個。",
  AUTHOR_REQUIRED: "名單需要保留你自己，否則儲存後就無法再編輯這筆成果。",
  ALT_REQUIRED: missingAltMessage(undefined),
  NOT_FOUND: "Crossref 查不到這個 DOI；請檢查字串，或保留手動輸入。",
  RATE_LIMIT: "查詢或預覽太頻繁，請稍後再試。",
  UNSUPPORTED: "來源資料不完整或不屬於目前支援的期刊／會議論文，請手動輸入。",
  UNAVAILABLE: "目前無法完成操作，請稍後再試。",
};

/** Claim refusals name the one thing that can have changed; other codes use the shared messages. */
const claimMessages: Record<string, string> = {
  INVALID: "這筆認領已無法處理（可能已被處理，或作者資料已變更）；請重新開啟後再試。",
};

type AuthorClaimInput = Parameters<typeof changePublicationAuthorClaim>[0]["data"];

/** Author-link refusals say what to do next; other codes use the shared messages. */
const linkMessages: Record<string, string> = {
  FORBIDDEN: "只有編輯者能關聯其他成員或取消關聯；你可以把自己的名字關聯到你。",
  INVALID: "這位成員已在作者名單中，或作者資料已變更；請重新開啟後再試。",
  CONFLICT: "這筆成果剛被修改。請重新開啟後再操作。",
};

function draftFrom(item: Item) {
  return {
    title: item.title,
    venue: item.venue,
    year: String(item.year),
    type: item.type,
    doi: item.doi ?? "",
    summary: item.summary ?? "",
    body: item.body ?? "",
    progress: item.progress ?? "",
    projectUrl: item.projectUrl ?? "",
    fullTextUrl: item.fullTextUrl ?? "",
    codeUrl: item.codeUrl ?? "",
    volume: item.volume ?? "",
    issue: item.issue ?? "",
    pages: item.pages ?? "",
    slug: item.slug,
    authors: item.authors.map(({ memberId, externalName }) => ({ memberId, externalName })),
    english: englishFrom(item),
  };
}

/** Optional English title, summary, body and status; empty shows the original. */
export type PublicationEnglish = {
  titleEn: string;
  summaryEn: string;
  bodyEn: string;
  progressEn: string;
};
const emptyEnglish: PublicationEnglish = { titleEn: "", summaryEn: "", bodyEn: "", progressEn: "" };
function englishFrom(item: Item): PublicationEnglish {
  return {
    titleEn: item.titleEn ?? "",
    summaryEn: item.summaryEn ?? "",
    bodyEn: item.bodyEn ?? "",
    progressEn: item.progressEn ?? "",
  };
}

const sameFilters = (a: PublicationFilters, b: PublicationFilters) =>
  a.query === b.query &&
  a.status === b.status &&
  a.type === b.type &&
  a.showcase === b.showcase &&
  a.mine === b.mine &&
  a.sort === b.sort;

type Listing = Awaited<ReturnType<typeof getAdminPublications>>;
type People = Awaited<ReturnType<typeof getPublicationMembers>>;

/**
 * What the address opens: an output (`?edit=`, with `section=authors` its author list), a new
 * output (`?create=true`) or the list. Opening and closing the editor are navigations, so the
 * page moves like any other level and the browser's Back returns to the list where it was.
 */
export type PublicationAddress = { edit?: string; section?: "authors"; create: boolean };

/** Publication editor state: list filters, draft fields, authors, DOI lookup and publishing. */
export function usePublicationAdmin(
  initial: Listing,
  people: People,
  initialFilters: PublicationFilters,
  address: PublicationAddress,
) {
  const confirm = useConfirm();
  const router = useRouter();
  const navigate = useNavigate({ from: "/workspace/publications" });
  /** The list's own address (its filters, without the open output), as history records it. */
  const listHref = () =>
    router.buildLocation({
      from: "/workspace/publications",
      to: ".",
      search: ({ edit: _edit, section: _section, create: _create, ...filters }) => filters,
    }).href;
  /** Set while the page moves the address itself (after saving or deleting): nothing to ask. */
  const moving = useRef(false);
  const signIn = useSignInAgain();
  /** True when `code` says the session ended; `retry` then runs after signing in again. */
  const sessionEnded = (code: string, retry: () => void) => {
    if (code !== "SIGNED_OUT") return false;
    signIn.require(retry);
    return true;
  };
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<Item | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [query, setQuery] = useState(initialFilters.query);
  const [status, setStatus] = useState<Status>(initialFilters.status);
  const [filterType, setFilterType] = useState<FilterType>(initialFilters.type);
  // Lists open on the viewer's own outputs; 「全部」 shows everyone's (members only ever see theirs).
  const [mine, setMine] = useState(initialFilters.mine);
  const [sort, setSort] = useState<PublicationSort>(initialFilters.sort);
  /** What the shown list was loaded with; the route mirrors it into the URL. */
  const [applied, setApplied] = useState<PublicationFilters>(initialFilters);
  /** The editor section to open with the item (an author chip asks for the author list). */
  const [openSection, setOpenSection] = useState<"authors" | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "info" } | null>(null);
  const fail = (text: string) => setNotice({ text, tone: "error" });
  const succeed = (text: string) => {
    setNotice(null);
    toast.success(text);
  };
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [type, setType] = useState<PublicationType>("JOURNAL_ARTICLE");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [progress, setProgress] = useState("");
  const [english, setEnglish] = useState<PublicationEnglish>(emptyEnglish);
  const [projectUrl, setProjectUrl] = useState("");
  const [fullTextUrl, setFullTextUrl] = useState("");
  const [codeUrl, setCodeUrl] = useState("");
  const [volume, setVolume] = useState("");
  const [issue, setIssue] = useState("");
  const [pages, setPages] = useState("");
  const [slug, setSlug] = useState("");
  const [showcase, setShowcase] = useState<Showcase>(initialFilters.showcase);
  /** Outputs whose showcase switch is waiting for the server. */
  const [switching, setSwitching] = useState<ReadonlySet<string>>(new Set());
  const [sourceOpen, setSourceOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewLanguage, setPreviewLanguage] = useState<"zh" | "en">("zh");
  const [doi, setDoi] = useState("");
  const [doiPaper, setDoiPaper] = useState<DoiPaper | null>(null);
  const [authors, setAuthors] = useState<Author[]>([{ memberId: null, externalName: "" }]);
  const [showPreview, setShowPreview] = useState(false);
  const [previewDraft, setPreviewDraft] = useState("");
  const requestNumber = useRef(0);
  const more = useNextPage();
  // A newer read for the filters on screen (a revisit's background reload, a refresh after a
  // write) replaces the shown list while it is idle and not extended by more pages. The open
  // editor's draft is separate and never touched.
  useLoaderSeed(
    initial,
    !loading &&
      more.status !== "loading" &&
      sameFilters(applied, initialFilters) &&
      !extendedBeyond(listing, initial),
    (source) => setListing(source),
  );
  const members = people.state === "ready" ? people.members : [];
  /** Who is listing: members see and edit only outputs they author. */
  const viewer = listing.state === "ready" ? listing.viewer : null;
  // A member's new output starts with them on it; the server requires them to stay listed.
  const selfId = viewer?.level === "member" ? viewer.memberId : null;
  const memberNames = new Map(members.map((member) => [member.id, member.displayName]));
  const isPaper = type === "JOURNAL_ARTICLE" || type === "CONFERENCE_PAPER";
  const readOnly = busy || item?.status === "PUBLISHED";
  const current = {
    title,
    venue,
    year,
    type,
    doi,
    summary,
    body,
    progress,
    projectUrl,
    fullTextUrl,
    codeUrl,
    volume,
    issue,
    pages,
    slug,
    authors,
    english,
  };
  const previewVisible = showPreview && previewDraft === JSON.stringify(current) && !sourceOpen;
  const dirty =
    sourceOpen ||
    (mode === "create"
      ? Boolean(
          title ||
          venue ||
          doi ||
          summary ||
          body ||
          progress ||
          projectUrl ||
          fullTextUrl ||
          codeUrl ||
          volume ||
          issue ||
          pages ||
          Object.values(english).some(Boolean) ||
          authors.some(
            (author) => (author.memberId && author.memberId !== selfId) || author.externalName,
          ),
        )
      : item !== null && JSON.stringify(current) !== JSON.stringify(draftFrom(item)));

  useBlocker({
    shouldBlockFn: async () => !moving.current && !(await confirmLeave()),
    enableBeforeUnload: dirty,
  });

  /** Puts what the page shows into the address, replacing this entry, without asking. */
  function moveTo(to: { edit?: string; section?: "authors" }) {
    moving.current = true;
    void navigate({
      search: ({ edit: _edit, section: _section, create: _create, ...filters }) => ({
        ...filters,
        ...to,
      }),
      replace: true,
      resetScroll: false,
    }).finally(() => {
      moving.current = false;
    });
  }

  // The address changed (a row, Back, a deep link): show what it names.
  const handled = useRef<string | null>(null);
  const addressKey = `${address.edit ?? ""}|${address.section ?? ""}|${address.create}`;
  const showAddress = useEffectEvent(() => {
    moving.current = false;
    if (address.edit) {
      if (item?.id === address.edit && mode === "edit") return;
      setOpenSection(address.section ?? null);
      // An output that cannot be opened leaves the address as it was shown.
      const shown = mode === "edit" && item ? { edit: item.id } : {};
      void select(address.edit, () => moveTo(shown));
    } else if (address.create) {
      if (mode === "create") return;
      if (listing.state === "ready") startCreate();
      else moveTo({});
    } else if (mode !== "list") leaveEditor();
  });
  useEffect(() => {
    if (handled.current === addressKey) return;
    handled.current = addressKey;
    showAddress();
  }, [addressKey]);

  async function confirmLeave() {
    return (
      !dirty ||
      (await confirm("還沒儲存的資料會遺失。", {
        title: "放棄變更並離開？",
        confirmLabel: "放棄變更並離開",
        cancelLabel: "繼續編輯",
        destructive: true,
      }))
    );
  }

  async function loadFirst(next: PublicationFilters) {
    const request = ++requestNumber.current;
    more.reset();
    setLoading(true);
    setNotice(null);
    try {
      const result = await getAdminPublications({ data: { ...next, cursor: null } });
      if (request === requestNumber.current) {
        if (sessionEnded(result.state, () => void loadFirst(next))) return;
        if (result.state === "UNAVAILABLE") fail("更新失敗，仍顯示上次取得的成果，請重試。");
        else {
          setApplied(next);
          setListing(result);
        }
      }
    } catch {
      if (request === requestNumber.current) fail("更新失敗，仍顯示上次取得的成果，請重試。");
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }

  /** The next page, when the reader nears the end; one request at a time, each page once. */
  function loadMore(options?: { retry?: boolean }) {
    if (listing.state !== "ready" || loading) return;
    const cursor = listing.nextCursor;
    void more.load(
      cursor,
      () => getAdminPublications({ data: { ...applied, cursor } }),
      (result) => {
        if (sessionEnded(result.state, () => loadMore({ retry: true }))) return true;
        if (result.state === "FORBIDDEN") return (setListing(result), true);
        if (result.state !== "ready") return false;
        setListing((previous) =>
          previous.state === "ready"
            ? { ...result, items: [...previous.items, ...result.items] }
            : result,
        );
        return true;
      },
      options,
    );
  }

  async function refresh() {
    const request = ++requestNumber.current;
    more.reset();
    const result = await getAdminPublications({ data: { ...applied, cursor: null } });
    if (request !== requestNumber.current || result.state !== "ready")
      throw new Error("Publication list unavailable");
    setListing(result);
  }

  /**
   * Opens `id` in the editor; the loaded item, or null when it could not be opened.
   * `onMissing` runs when it cannot be opened (not when signing in again first).
   */
  async function select(id: string, onMissing?: () => void): Promise<Item | null> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await getAdminPublication({ data: { id } });
      if (sessionEnded(result.state, () => void select(id, onMissing))) return null;
      if (result.state !== "ready") {
        onMissing?.();
        fail(result.state === "not-found" ? "這筆發表物已不存在。" : messages[result.state]);
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return null;
      }
      const draft = draftFrom(result.item);
      setItem(result.item);
      setTitle(draft.title);
      setVenue(draft.venue);
      setYear(draft.year);
      setType(draft.type);
      setDoi(draft.doi);
      setSummary(draft.summary);
      setBody(draft.body);
      setProgress(draft.progress);
      setEnglish(draft.english);
      setProjectUrl(draft.projectUrl);
      setFullTextUrl(draft.fullTextUrl);
      setCodeUrl(draft.codeUrl);
      setVolume(draft.volume);
      setIssue(draft.issue);
      setPages(draft.pages);
      setSlug(draft.slug);
      setSourceOpen(false);
      setDoiPaper(null);
      setAuthors(draft.authors);
      setShowPreview(false);
      setMode("edit");
      return result.item;
    } catch {
      onMissing?.();
      fail(messages.UNAVAILABLE);
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** Opens a new output, a level below the list. */
  function create() {
    void navigate({
      search: ({ edit: _edit, section: _section, ...filters }) => ({
        ...filters,
        create: true as const,
      }),
    });
  }

  function startCreate() {
    setItem(null);
    setTitle("");
    setVenue("");
    setYear(String(new Date().getFullYear()));
    const nextType = filterType === "all" ? "JOURNAL_ARTICLE" : filterType;
    setType(nextType);
    setSummary("");
    setBody("");
    setProgress("");
    setEnglish(emptyEnglish);
    setProjectUrl("");
    setFullTextUrl("");
    setCodeUrl("");
    setVolume("");
    setIssue("");
    setPages("");
    setSourceOpen(false);
    setDoi("");
    setDoiPaper(null);
    setAuthors(
      selfId
        ? [{ memberId: selfId, externalName: null }]
        : nextType === "JOURNAL_ARTICLE" || nextType === "CONFERENCE_PAPER"
          ? [{ memberId: null, externalName: "" }]
          : [],
    );
    setNotice(null);
    setShowPreview(false);
    setMode("create");
  }

  async function lookupDoi() {
    setBusy(true);
    setDoiPaper(null);
    setNotice(null);
    try {
      const result = await getDoiMetadata({ data: { doi: doi.trim() } });
      if (sessionEnded(result.state, () => void latest.current.lookupDoi())) return;
      if (result.state !== "ready") return fail(messages[result.state]);
      setDoiPaper(result.paper);
    } catch {
      fail(messages.INVALID);
    } finally {
      setBusy(false);
    }
  }

  async function verifyDoi() {
    if (!item || dirty || !doiPaper || doiPaper.doi !== item.doi) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await confirmPublicationDoi({ data: { id: item.id, version: item.version } });
      if (!result.ok && sessionEnded(result.error, () => void latest.current.verifyDoi())) return;
      if (!result.ok) return fail(messages[result.error]);
      await refresh();
      if (await select(item.id)) succeed("DOI 已核對，公開頁現在可以顯示連結。");
    } catch {
      fail(messages.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const saved = await saveDraft(() => void latest.current.save());
    if (saved) succeed(item ? "草稿已儲存。" : "草稿已建立。");
  }

  /**
   * Saves the open draft (or creates it) and reopens it; the write receipt, or null after a
   * refusal, which is shown. `retry` runs when the save waits for signing in again.
   */
  async function saveDraft(retry: () => void): Promise<Pick<Item, "id" | "version"> | null> {
    // One write at a time: a second press while one runs does nothing.
    if (busy) return null;
    if (sourceOpen) {
      fail("請先套用或取消 HTML 來源編輯。");
      return null;
    }
    setBusy(true);
    setNotice(null);
    let committed = false;
    try {
      const fields = {
        title,
        venue,
        year: Number(year),
        type,
        doi: doi.trim() || null,
        authors,
        summary: summary.trim() || null,
        body: body || null,
        progress: progress.trim() || null,
        projectUrl: projectUrl.trim() || null,
        fullTextUrl: fullTextUrl.trim() || null,
        codeUrl: codeUrl.trim() || null,
        volume: volume.trim() || null,
        issue: issue.trim() || null,
        pages: pages.trim() || null,
        titleEn: english.titleEn.trim() || null,
        summaryEn: english.summaryEn.trim() || null,
        bodyEn: english.bodyEn && english.bodyEn !== "<p></p>" ? english.bodyEn : null,
        progressEn: english.progressEn.trim() || null,
      };
      const result = item
        ? await changePublication({
            data: {
              action: "update",
              id: item.id,
              version: item.version,
              ...fields,
              ...(slug !== item.slug ? { slug } : {}),
            },
          })
        : await changePublication({ data: { action: "create", ...fields } });
      if (!result.ok) {
        if (!sessionEnded(result.error, retry)) fail(messages[result.error]);
        return null;
      }
      committed = true;
      await refresh();
      const saved = await select(result.item.id);
      // A new output now has its own address.
      if (saved && address.edit !== saved.id) moveTo({ edit: saved.id });
      if (!saved) return null;
      const target = savedTarget(result.item, saved);
      if (!target) fail(messages.CONFLICT);
      return target;
    } catch {
      fail(
        committed ? "已儲存，但清單更新失敗；請重新整理。" : "無法確認儲存結果；請重新整理後再試。",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** Publishing with unsaved changes saves them first: one step, 「儲存並發布」. */
  async function changeStatus(action: "publish" | "unpublish", confirmed = false) {
    if (!item || busy) return;
    const saveFirst = action === "publish" && dirty;
    if (
      !confirmed &&
      !(await confirm(
        action === "publish"
          ? saveFirst
            ? "會先儲存目前的變更，公開成果頁接著立即顯示這筆成果。"
            : "公開成果頁會立即顯示這筆成果。"
          : "公開成果頁會移除它，之後可以再發布。",
        action === "publish"
          ? {
              title: saveFirst ? "儲存並發布這筆成果？" : "發布這筆成果？",
              confirmLabel: saveFirst ? "儲存並發布" : "發布",
            }
          : { title: "下架這筆成果？", confirmLabel: "下架" },
      ))
    )
      return;
    const retry = () => void latest.current.changeStatus(action, true);
    let target: { id: string; version: number } = item;
    if (saveFirst) {
      const saved = await saveDraft(retry);
      if (!saved) return;
      target = saved;
    }
    setBusy(true);
    setNotice(null);
    let committed = false;
    try {
      const result = await changePublication({
        data: { action, id: target.id, version: target.version },
      });
      if (!result.ok) {
        if (sessionEnded(result.error, retry)) return;
        return fail(
          result.error === "ALT_REQUIRED"
            ? missingAltMessage("missingAlt" in result ? result.missingAlt : undefined)
            : messages[result.error],
        );
      }
      committed = true;
      await refresh();
      if (await select(target.id))
        succeed(
          action === "publish"
            ? saveFirst
              ? "已儲存並發布，公開網站現在可見。"
              : "已發布，公開網站現在可見。"
            : "已下架。",
        );
    } catch {
      fail(
        committed
          ? "狀態已變更，但清單更新失敗；請重新整理。"
          : "無法確認操作結果；請重新整理後再試。",
      );
    } finally {
      setBusy(false);
    }
  }

  /**
   * Adds or removes one output from the public selection. Works on drafts too, so an
   * output can be chosen before it is published; only published ones are shown.
   */
  async function changeShowcase(target: { id: string; version: number }, showcased: boolean) {
    if (switching.has(target.id)) return;
    const retry = () => void latest.current.changeShowcase(target, showcased);
    // Unsaved edits of the open output are saved first, so the switch never discards them.
    if (item?.id === target.id && dirty) {
      const saved = await saveDraft(retry);
      if (!saved) return;
      target = saved;
    }
    setSwitching((previous) => new Set(previous).add(target.id));
    setNotice(null);
    const patch = (version: number, value: boolean) =>
      setListing((previous) =>
        previous.state === "ready"
          ? {
              ...previous,
              items: previous.items.map((entry) =>
                entry.id === target.id ? { ...entry, version, showcased: value } : entry,
              ),
            }
          : previous,
      );
    try {
      const result = await changePublication({
        data: { action: "showcase", id: target.id, version: target.version, showcased },
      });
      if (!result.ok) {
        if (sessionEnded(result.error, retry)) return;
        fail(messages[result.error]);
        if (result.error === "CONFLICT") await refresh().catch(() => undefined);
        return;
      }
      patch(result.item.version, showcased);
      if (item?.id === target.id)
        setItem((previous) =>
          previous ? { ...previous, version: result.item.version, showcased } : previous,
        );
      toast.success(showcased ? "已收錄至公開成果。" : "已從公開成果移除，成員頁仍可閱讀。");
    } catch {
      fail("無法確認收錄狀態；請重新整理後再試。");
    } finally {
      setSwitching((previous) => {
        const next = new Set(previous);
        next.delete(target.id);
        return next;
      });
    }
  }

  /**
   * A member asks to be linked to an entry, cancels that request, or an approver accepts or
   * declines it. Nothing else about the output changes; an accepted claim links the entry.
   */
  async function decideClaim(input: AuthorClaimInput, done: string) {
    if (!item) return;
    const retry = () => void latest.current.decideClaim(input, done);
    setBusy(true);
    setNotice(null);
    try {
      const result = await changePublicationAuthorClaim({ data: input });
      if (!result.ok) {
        if (sessionEnded(result.error, retry)) return;
        return fail(claimMessages[result.error] ?? messages[result.error]);
      }
      await refresh();
      if (await select(item.id)) succeed(done);
    } catch {
      fail("無法確認結果；請先重新整理再重試。");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Links one byline entry to a member, or unlinks it, without touching anything else; the
   * one change a published output accepts. `position` is the entry's 1-based place.
   */
  async function linkAuthor(position: number, memberId: string | null) {
    if (!item) return;
    const retry = () => void latest.current.linkAuthor(position, memberId);
    // Unsaved edits are saved first; the position then matches the saved author list.
    let target: { id: string; version: number } = item;
    if (dirty) {
      const saved = await saveDraft(retry);
      if (!saved) return;
      target = saved;
    }
    setBusy(true);
    setNotice(null);
    let committed = false;
    try {
      const result = await changePublicationAuthorLink({
        data: memberId
          ? { action: "link", id: target.id, version: target.version, position, memberId }
          : { action: "unlink", id: target.id, version: target.version, position },
      });
      if (!result.ok) {
        if (sessionEnded(result.error, retry)) return;
        return fail(linkMessages[result.error] ?? messages[result.error]);
      }
      committed = true;
      await refresh();
      if (await select(target.id)) succeed(memberId ? "已關聯成員。" : "已取消關聯。");
    } catch {
      fail(
        committed ? "已更新，但清單更新失敗；請重新整理。" : "無法確認結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function preview(language: "zh" | "en") {
    if (previewVisible) return setShowPreview(false);
    setBusy(true);
    setNotice(null);
    try {
      const content = publicationPreview(language, current);
      const result = await previewPublicationBody({ data: { body: content.body || null } });
      if (!result.ok && sessionEnded(result.error, () => void latest.current.preview(language)))
        return;
      if (!result.ok) return fail(messages[result.error]);
      setPreviewLanguage(language);
      setPreviewHtml(result.html);
      setPreviewDraft(JSON.stringify(current));
      setShowPreview(true);
    } catch {
      fail(messages.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  async function applyDoiSuggestion() {
    if (!doiPaper) return;
    if (
      dirty &&
      !(await confirm("目前還沒儲存的標題、期刊、年份、卷期頁碼與作者會被取代。", {
        title: "用 Crossref 資料覆蓋？",
        confirmLabel: "填入資料",
      }))
    )
      return;
    setTitle(doiPaper.title);
    setVenue(doiPaper.venue);
    setYear(String(doiPaper.year));
    if (doiPaper.type) setType(doiPaper.type);
    setDoi(doiPaper.doi);
    setAuthors(doiPaper.authors.map((name) => ({ memberId: null, externalName: name })));
    // Crossref often omits these; keep what was typed rather than clearing it.
    if (doiPaper.volume) setVolume(doiPaper.volume);
    if (doiPaper.issue) setIssue(doiPaper.issue);
    if (doiPaper.pages) setPages(doiPaper.pages);
    setDoiPaper(null);
    setNotice({ text: "已填入建議；請重新關聯實驗室成員並儲存草稿。", tone: "info" });
  }

  /** The editor's ‹: back to the list (the leave guard asks about unsaved changes). */
  function backToList() {
    if (busy) return;
    const list = listHref();
    if (previousIs(list)) appBack();
    else void navigate({ href: list });
  }

  function leaveEditor() {
    setMode("list");
    setItem(null);
    setSourceOpen(false);
    setNotice(null);
  }

  /** Opens an output a level below the list; `section` also opens its author list. */
  function openItem(id: string, section: "authors" | null = null) {
    void navigate({
      search: ({ edit: _edit, section: _section, create: _create, ...filters }) => ({
        ...filters,
        edit: id,
        ...(section ? { section } : {}),
      }),
    });
  }

  function changeType(next: PublicationType) {
    setType(next);
    if (next !== "JOURNAL_ARTICLE" && next !== "CONFERENCE_PAPER") {
      setAuthors((previous) => previous.filter((author) => author.memberId || author.externalName));
    }
  }

  // Retries after signing in again run the newest closures, which see the newest edits.
  const latest = useRef({
    save,
    changeStatus,
    changeShowcase,
    linkAuthor,
    decideClaim,
    preview,
    lookupDoi,
    verifyDoi,
  });
  useEffect(() => {
    latest.current = {
      save,
      changeStatus,
      changeShowcase,
      linkAuthor,
      decideClaim,
      preview,
      lookupDoi,
      verifyDoi,
    };
  });

  return {
    listing,
    item,
    mode,
    signIn,
    people,
    members,
    memberNames,
    isPaper,
    readOnly,
    dirty,
    busy,
    loading,
    moreStatus: more.status,
    notice,
    switching,
    viewer,
    openSection,
    filters: {
      sort,
      setSort,
      mine,
      setMine,
      query,
      setQuery,
      status,
      setStatus,
      filterType,
      setFilterType,
      showcase,
      setShowcase,
      applied,
    },
    fields: {
      title,
      setTitle,
      venue,
      setVenue,
      year,
      setYear,
      type,
      changeType,
      summary,
      setSummary,
      body,
      setBody,
      progress,
      setProgress,
      english,
      setEnglish,
      projectUrl,
      setProjectUrl,
      fullTextUrl,
      setFullTextUrl,
      codeUrl,
      setCodeUrl,
      volume,
      setVolume,
      issue,
      setIssue,
      pages,
      setPages,
      slug,
      setSlug,
      sourceOpen,
      setSourceOpen,
      doi,
      setDoi,
      doiPaper,
      setDoiPaper,
      authors,
      setAuthors,
    },
    preview: {
      ...publicationPreview(previewLanguage, current),
      language: previewLanguage,
      visible: previewVisible,
      html: previewHtml,
      close: () => setShowPreview(false),
    },
    actions: {
      loadFirst,
      loadMore,
      openItem,
      create,
      backToList,
      save,
      changeStatus,
      changeShowcase,
      linkAuthor,
      decideClaim,
      preview,
      lookupDoi,
      verifyDoi,
      applyDoiSuggestion,
      afterDeletion: async () => {
        // Deleted from the editor: back to the list without asking (a row's own deletion
        // happens on the list).
        if (mode !== "list") {
          moving.current = true;
          const list = listHref();
          if (previousIs(list)) appBack();
          else moveTo({});
        }
        setItem(null);
        setMode("list");
        setSourceOpen(false);
        setShowPreview(false);
        try {
          await refresh();
          succeed("成果草稿已刪除。");
        } catch {
          fail("成果草稿已刪除，但清單更新失敗；請重新整理。");
        }
      },
    },
  };
}

export type PublicationAdmin = ReturnType<typeof usePublicationAdmin>;
