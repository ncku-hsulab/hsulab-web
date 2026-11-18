import { Link2, Link2Off, Loader2, Search, TriangleAlert } from "lucide-react";
import { Notice } from "@/features/workspace/components/page-layout";
import { memberMessages, type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import {
  useAccountDetails,
  type AccountDetails,
} from "@/features/members/hooks/use-member-account";
import { AccountTakeover } from "@/features/members/components/account-takeover";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const originLabels = {
  auto: "登入時自動建立",
  operator: "系統管理員建立",
  admin: "管理員綁定",
} as const;

const dateFormat = new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" });

export function AccountBinding({ admin }: { admin: MemberAdmin }) {
  const { item, busy, dirty, account } = admin;
  if (!item) return null;
  const locked = busy || account.busy;
  return (
    <div className="grid gap-4">
      {item.accountLinked ? (
        <LinkedAccount memberId={item.id} version={item.version} />
      ) : (
        <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-muted-foreground">
            <Link2Off className="size-4" />
          </span>
          <span>
            <span className="block text-sm font-medium">尚未綁定帳號</span>
            <span className="block text-xs text-muted-foreground">
              綁定單一入口帳號後，這位成員才能登入工作區。
            </span>
          </span>
        </div>
      )}
      {dirty && <Notice tone="warning">請先儲存成員資料，再變更帳號綁定。</Notice>}
      {item.accountLinked ? (
        <Button
          type="button"
          variant="outline"
          className="w-full text-destructive hover:text-destructive"
          disabled={locked || dirty}
          onClick={() => void account.bind(null)}
        >
          <Link2Off />
          解除綁定
        </Button>
      ) : (
        <AccountSearch admin={admin} locked={locked} />
      )}
    </div>
  );
}

function LinkedAccount({ memberId, version }: { memberId: string; version: number }) {
  const details = useAccountDetails(memberId, version);
  const stale = details?.state === "linked" && details.stale;
  return (
    <div
      className={cn(
        "grid gap-3 rounded-2xl p-4",
        stale ? "bg-warning-soft/70" : "bg-success-soft/60",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full bg-card",
            stale ? "text-warning" : "text-success",
          )}
        >
          {stale ? <Link2Off className="size-4" /> : <Link2 className="size-4" />}
        </span>
        <span className="min-w-0 flex-1" aria-live="polite">
          <AccountSummary details={details} />
        </span>
      </div>
      {details?.state === "linked" && details.stale && (
        <p className="text-sm text-warning">
          這個綁定屬於舊的登入網址（{hostOf(details.issuer)}
          ），對方現在登入時不會對應到這份檔案，而會另外建立一份。請解除綁定後重新綁定；若已多出一份，搜尋時選擇接手即可合併。
        </p>
      )}
      {details?.state === "linked" && !details.stale && details.lookup === "missing" && (
        <p className="text-sm text-warning">單一入口找不到這個帳號，可能已被停用或刪除。</p>
      )}
    </div>
  );
}

function AccountSummary({ details }: { details: AccountDetails | null }) {
  if (!details)
    return (
      <span className="flex h-10 items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        讀取綁定的帳號…
      </span>
    );
  if (details.state !== "linked")
    return <span className="block text-sm font-medium">已綁定單一入口帳號</span>;
  const { account, stale } = details;
  const when = details.at ? dateFormat.format(new Date(details.at)) : null;
  const how =
    details.origin === "admin" && details.by ? `${details.by} 綁定` : originLabels[details.origin];
  return (
    <>
      <span className="block truncate text-sm font-medium">
        {stale && "綁定已失效："}
        {account ? account.displayName || account.username : "單一入口帳號"}
      </span>
      {account ? (
        <span className="block truncate text-xs text-muted-foreground">
          <span className="font-mono">{account.username}</span> · {account.email}
        </span>
      ) : (
        details.lookup === "unavailable" && (
          <span className="block text-xs text-muted-foreground">
            暫時無法向單一入口讀取帳號資料。
          </span>
        )
      )}
      <span className="mt-1 block text-xs text-muted-foreground">
        {how}
        {when && ` · ${when}`}
      </span>
    </>
  );
}

function AccountSearch({ admin, locked }: { admin: MemberAdmin; locked: boolean }) {
  const { item, dirty, account } = admin;
  if (!item) return null;
  const results = account.results?.state === "ready" ? account.results.items : null;
  const selected = results?.find((candidate) => candidate.subject === account.selected);
  return (
    <div className="grid gap-3">
      {/* Inputs belong to the separate search form via the form attribute. */}
      <div className="grid gap-1.5">
        <Label htmlFor="member-account-query">搜尋單一入口帳號</Label>
        <div className="flex gap-2">
          <Input
            id="member-account-query"
            type="search"
            form="member-account-search"
            value={account.query}
            maxLength={100}
            minLength={2}
            required
            disabled={locked}
            placeholder="帳號、姓名或 Email"
            onChange={(event) => account.setQuery(event.target.value)}
          />
          <Button
            type="submit"
            form="member-account-search"
            variant="outline"
            disabled={locked || account.query.trim().length < 2}
          >
            {account.busy ? <Loader2 className="animate-spin" /> : <Search />}
            <span className="sr-only sm:not-sr-only">搜尋</span>
          </Button>
        </div>
      </div>
      {results ? (
        results.length ? (
          <fieldset disabled={locked} className="grid gap-2">
            <legend className="mb-2 text-xs text-muted-foreground">選擇要綁定的帳號</legend>
            <RadioGroup value={account.selected} onValueChange={account.setSelected}>
              {results.map((candidate) => (
                <label
                  key={candidate.subject}
                  htmlFor={`member-account-${candidate.subject}`}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/60 has-data-[state=checked]:bg-accent"
                >
                  <RadioGroupItem
                    id={`member-account-${candidate.subject}`}
                    value={candidate.subject}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {candidate.displayName || candidate.username}
                    </span>
                    <small className="block truncate text-xs text-muted-foreground">
                      <span className="font-mono">{candidate.username}</span> · {candidate.email}
                    </small>
                    {candidate.holder && (
                      <small
                        className={cn(
                          "mt-1 flex items-center gap-1 text-xs",
                          candidate.holder.id === item.id ? "text-success" : "text-warning",
                        )}
                      >
                        <TriangleAlert className="size-3 shrink-0" aria-hidden />
                        <span className="truncate">
                          已綁定在「{candidate.holder.displayName}」
                          {candidate.holder.isListed ? "（公開）" : "（不公開）"}
                        </span>
                      </small>
                    )}
                  </span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">找不到符合的帳號。</p>
        )
      ) : (
        account.results && (
          <p role="alert" className="text-sm text-destructive">
            {account.results.state === "FORBIDDEN"
              ? memberMessages.FORBIDDEN
              : "帳號搜尋暫時無法使用，請稍後再試。"}
          </p>
        )
      )}
      {selected?.holder ? (
        <AccountTakeover
          admin={admin}
          subject={selected.subject}
          holderId={selected.holder.id}
          disabled={locked || dirty}
        />
      ) : (
        <Button
          type="button"
          disabled={locked || dirty || !account.selected}
          onClick={() => void account.bind(account.selected)}
        >
          <Link2 />
          綁定所選帳號
        </Button>
      )}
    </div>
  );
}

function hostOf(origin: string) {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}
