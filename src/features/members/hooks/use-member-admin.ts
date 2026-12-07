import { useBlocker } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  changeMember,
  setMemberListed,
  getAdminMember,
  getAdminMembers,
} from "@/features/members/server/member-admin.functions";
import {
  getLinkableAccounts,
  linkMemberAccount,
} from "@/features/members/server/member-accounts.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import { useNextPage } from "@/hooks/use-next-page";
import { extendedBeyond, useLoaderSeed } from "@/hooks/use-loader-seed";
import { profileDraft, profilePayload } from "@/features/members/components/profile-parts";

export type MemberItem = Extract<
  Awaited<ReturnType<typeof getAdminMember>>,
  { state: "ready" }
>["item"];
export type MemberListing = Awaited<ReturnType<typeof getAdminMembers>>;
export type Visibility = "all" | "listed" | "hidden";

export const memberMessages: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效。請先保存未儲存資料，再重新登入。",
  INVALID: "請檢查姓名、聯絡資訊、網址、簡介長度與公開網址（小寫英數字與連字號，最多 60 字）。",
  CONFLICT: "這位成員剛被其他人修改過，請重新整理後再試。",
  DUPLICATE_SLUG: "這個公開網址已被其他成員使用（或曾經使用），請換一個。",
  ALT_REQUIRED: "個人介紹的每張圖片都需要替代文字，補上後再儲存。",
  UNAVAILABLE: "目前無法完成操作，請稍後再試。",
  ALREADY_LINKED: "這個帳號已綁定在另一份成員檔案。請重新搜尋，從結果中選擇接手。",
};

const leaveOptions = {
  title: "放棄變更並離開？",
  confirmLabel: "放棄變更並離開",
  cancelLabel: "繼續編輯",
  destructive: true,
};

/** Member directory state: list, profile draft, listing flag and account binding. */
export function useMemberAdmin(initial: MemberListing, selfMemberId: string | null) {
  const confirm = useConfirm();
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<MemberItem | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("all");
  const [applied, setApplied] = useState({ query: "", visibility: "all" as Visibility });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [draft, setDraft] = useState(() => profileDraft());
  const [sourceOpen, setSourceOpen] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getLinkableAccounts>> | null>(
    null,
  );
  const [selectedAccount, setSelectedAccount] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [isListed, setIsListed] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const requestNumber = useRef(0);
  const more = useNextPage();
  // A newer read of the unfiltered directory replaces the shown list while that list is idle
  // (no search or filter applied, no row being switched, no more pages loaded). The open
  // profile draft is separate and never touched.
  useLoaderSeed(
    initial,
    !loading &&
      toggling === null &&
      more.status !== "loading" &&
      applied.query === "" &&
      applied.visibility === "all" &&
      !extendedBeyond(listing, initial),
    (source) => {
      setListing(source);
      setError("");
    },
  );
  const succeed = (text: string) => {
    setError("");
    toast.success(text);
  };
  const dirty =
    mode === "create"
      ? Boolean(
          displayName ||
          title ||
          sourceOpen ||
          JSON.stringify(draft) !== JSON.stringify(profileDraft()) ||
          isListed,
        )
      : item !== null &&
        (displayName !== item.displayName ||
          slug !== item.slug ||
          title !== (item.title ?? "") ||
          sourceOpen ||
          JSON.stringify(draft) !== JSON.stringify(profileDraft(item)) ||
          isListed !== item.isListed);

  // Moving within this page (a member, a sub-page, 新增) goes through the URL; the page asks
  // itself before it drops the draft, so only leaving the page is blocked here.
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname && !(await confirmLeave()),
    enableBeforeUnload: dirty,
  });

  async function confirmLeave() {
    return !dirty || (await confirm("還沒儲存的資料會遺失。", leaveOptions));
  }

  /** Public or not, straight from the directory tab; the row updates at once. */
  async function setListed(id: string, next: boolean) {
    if (listing.state !== "ready") return;
    const entry = listing.items.find((candidate) => candidate.id === id);
    if (!entry || entry.isListed === next) return;
    const patch = (fields: Partial<typeof entry>) =>
      setListing((previous) =>
        previous.state === "ready"
          ? {
              ...previous,
              items: previous.items.map((candidate) =>
                candidate.id === id ? { ...candidate, ...fields } : candidate,
              ),
            }
          : previous,
      );
    setToggling(id);
    setError("");
    patch({ isListed: next });
    try {
      const result = await setMemberListed({
        data: { id, version: entry.version, isListed: next },
      });
      if (!result.ok) throw new Error(result.error);
      patch({ isListed: next, version: result.item.version });
      toast.success(next ? `${entry.displayName} 已公開` : `${entry.displayName} 已設為不公開`);
    } catch (failure) {
      patch({ isListed: entry.isListed, version: entry.version });
      const code = failure instanceof Error ? failure.message : "UNAVAILABLE";
      setError(memberMessages[code] ?? memberMessages.UNAVAILABLE);
    } finally {
      setToggling(null);
    }
  }

  async function loadFirst(next: { query: string; visibility: Visibility }) {
    const request = ++requestNumber.current;
    more.reset();
    setLoading(true);
    setError("");
    try {
      const result = await getAdminMembers({ data: { ...next, cursor: null } });
      if (request === requestNumber.current) {
        if (result.state === "UNAVAILABLE")
          setError("更新失敗，仍顯示上次取得的成員資料，請重試。");
        else {
          setApplied(next);
          setListing(result);
        }
      }
    } catch {
      if (request === requestNumber.current)
        setError("更新失敗，仍顯示上次取得的成員資料，請重試。");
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
      () => getAdminMembers({ data: { ...applied, cursor } }),
      (result) => {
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
    const result = await getAdminMembers({ data: { ...applied, cursor: null } });
    if (request !== requestNumber.current || result.state !== "ready")
      throw new Error("Member list unavailable");
    setListing(result);
  }

  async function select(id: string): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      const result = await getAdminMember({ data: { id } });
      if (result.state !== "ready") {
        setError(
          result.state === "not-found" ? "這筆成員資料已不存在。" : memberMessages[result.state],
        );
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return false;
      }
      setItem(result.item);
      setDisplayName(result.item.displayName);
      setTitle(result.item.title ?? "");
      setSlug(result.item.slug);
      setDraft(profileDraft(result.item));
      setSourceOpen(false);
      setAccounts(null);
      setSelectedAccount("");
      setAccountQuery("");
      setIsListed(result.item.isListed);
      setMode("edit");
      return true;
    } catch {
      setError(memberMessages.UNAVAILABLE);
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** True when the member is open. */
  async function openMember(id: string) {
    return (await confirmLeave()) && (await select(id));
  }

  /** True when a new member's form is open. */
  async function create() {
    if (!(await confirmLeave())) return false;
    setItem(null);
    setDisplayName("");
    setTitle("");
    setDraft(profileDraft());
    setSourceOpen(false);
    setIsListed(false);
    setError("");
    setMode("create");
    return true;
  }

  /** True when the list is shown again. */
  async function backToList() {
    if (!(await confirmLeave())) return false;
    setMode("list");
    setItem(null);
    setSourceOpen(false);
    setError("");
    return true;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const fields = {
        displayName,
        title: title.trim() || null,
        bio: item?.bio ?? null,
        ...profilePayload(draft, profileDraft(item ?? undefined)),
        isListed,
      };
      const result = item
        ? await changeMember({
            data: {
              action: "update",
              id: item.id,
              version: item.version,
              ...fields,
              ...(slug !== item.slug ? { slug } : {}),
            },
          })
        : await changeMember({ data: { action: "create", ...fields } });
      if (!result.ok) return setError(memberMessages[result.error]);
      committed = true;
      await refresh();
      if (await select(result.item.id)) succeed(item ? "成員資料已更新。" : "成員已建立。");
    } catch {
      setError(
        committed
          ? "已儲存，但清單更新失敗；請重新整理。"
          : "無法確認儲存結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountBusy) return;
    setAccountBusy(true);
    setSelectedAccount("");
    try {
      setAccounts(await getLinkableAccounts({ data: { query: accountQuery.trim() } }));
    } catch {
      setAccounts({ state: "UNAVAILABLE", items: [] });
    } finally {
      setAccountBusy(false);
    }
  }

  async function bindAccount(
    subject: string | null,
    takeover?: { holderId: string; holderVersion: number; holderName: string },
  ) {
    if (!item || dirty || busy || accountBusy) return;
    if (
      !(await confirm(
        takeover
          ? `「${takeover.holderName}」那份檔案的預約與設定會併入這位成員，接著永久刪除那份檔案。這無法復原。`
          : subject
            ? "之後這個入口帳號登入網站時，會使用這份成員檔案。"
            : item.id === selfMemberId
              ? "這是你目前登入用的檔案。解除後你會立刻失去後台權限，只能請其他管理員重新綁定。"
              : "對方之後無法再用這個帳號登入網站後台。",
        takeover
          ? { title: "合併後綁定這個帳號？", confirmLabel: "合併並綁定", destructive: true }
          : subject
            ? { title: "綁定這個帳號？", confirmLabel: "綁定帳號" }
            : {
                title: item.id === selfMemberId ? "解除你自己的帳號綁定？" : "解除帳號綁定？",
                confirmLabel: item.id === selfMemberId ? "仍要解除並登出後台" : "解除綁定",
                destructive: true,
              },
      ))
    )
      return;
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const result = await linkMemberAccount({
        data: {
          id: item.id,
          version: item.version,
          subject,
          ...(takeover
            ? {
                takeover: { holderId: takeover.holderId, holderVersion: takeover.holderVersion },
              }
            : {}),
        },
      });
      if (!result.ok)
        return setError(
          memberMessages[result.error] ?? "帳號無法綁定，可能已被使用。請重新搜尋再試。",
        );
      committed = true;
      if (!(await select(item.id))) {
        setError("帳號關聯已更新，但重新讀取失敗；請重新整理。");
        return;
      }
      await refresh();
      setAccounts(null);
      setSelectedAccount("");
      succeed(
        takeover
          ? `帳號已移到這位成員，「${takeover.holderName}」那份已刪除。`
          : subject
            ? "帳號已綁定。"
            : "帳號綁定已解除。",
      );
    } catch {
      setError(
        committed
          ? "帳號關聯已更新，但清單更新失敗；請重新整理。"
          : "無法確認帳號關聯結果；請重新整理後再操作。",
      );
    } finally {
      setBusy(false);
    }
  }

  return {
    listing,
    item,
    mode,
    dirty,
    busy,
    loading,
    moreStatus: more.status,
    error,
    filters: { query, setQuery, visibility, setVisibility, applied },
    fields: {
      displayName,
      setDisplayName,
      title,
      setTitle,
      slug,
      setSlug,
      draft,
      setDraft,
      isListed,
      setIsListed,
      sourceOpen,
      setSourceOpen,
    },
    account: {
      query: accountQuery,
      setQuery: (value: string) => {
        setAccountQuery(value);
        setAccounts(null);
        setSelectedAccount("");
      },
      results: accounts,
      selected: selectedAccount,
      setSelected: setSelectedAccount,
      busy: accountBusy,
      search: searchAccounts,
      bind: bindAccount,
    },
    toggling,
    actions: {
      loadFirst,
      loadMore,
      openMember,
      create,
      backToList,
      save,
      setListed,
      afterDeletion: async () => {
        setItem(null);
        setMode("list");
        setSourceOpen(false);
        try {
          await refresh();
          succeed("成員資料已更新。");
        } catch {
          setError("成員資料已更新，但清單更新失敗；請重新整理。");
        }
      },
    },
  };
}

export type MemberAdmin = ReturnType<typeof useMemberAdmin>;
