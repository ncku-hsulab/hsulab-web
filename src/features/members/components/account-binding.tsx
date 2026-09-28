import { Link2, Link2Off, Loader2, Search } from "lucide-react";
import { Notice } from "@/features/workspace/components/page-layout";
import { memberMessages, type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export function AccountBinding({ admin }: { admin: MemberAdmin }) {
  const { item, busy, dirty, account } = admin;
  if (!item) return null;
  const locked = busy || account.busy;
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span
          className={cn(
            "grid size-10 place-items-center rounded-full",
            item.accountLinked ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
        >
          {item.accountLinked ? <Link2 className="size-4" /> : <Link2Off className="size-4" />}
        </span>
        <span>
          <span className="block text-sm font-medium">
            {item.accountLinked ? "已綁定單一入口帳號" : "尚未綁定帳號"}
          </span>
          <span className="block text-xs text-muted-foreground">
            {item.accountLinked ? "成員可以登入並編輯自己的公開頁。" : "綁定後成員才能登入工作區。"}
          </span>
        </span>
      </div>
      {dirty && (
        <Notice tone="warning" className="mb-3">
          請先儲存成員資料，再變更帳號綁定。
        </Notice>
      )}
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
          {account.results?.state === "ready" ? (
            account.results.items.length ? (
              <fieldset disabled={locked} className="grid gap-2">
                <legend className="mb-2 text-xs text-muted-foreground">選擇要綁定的帳號</legend>
                <RadioGroup value={account.selected} onValueChange={account.setSelected}>
                  {account.results.items.map((candidate) => (
                    <label
                      key={candidate.subject}
                      htmlFor={`member-account-${candidate.subject}`}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 has-data-[state=checked]:border-primary/40 has-data-[state=checked]:bg-accent/50"
                    >
                      <RadioGroupItem
                        id={`member-account-${candidate.subject}`}
                        value={candidate.subject}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {candidate.displayName || candidate.username}
                        </span>
                        <small className="block truncate text-xs text-muted-foreground">
                          {candidate.username} · {candidate.email}
                        </small>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            ) : (
              <p className="text-sm text-muted-foreground">沒有可綁定的帳號。</p>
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
          <Button
            type="button"
            disabled={locked || dirty || !account.selected}
            onClick={() => void account.bind(account.selected)}
          >
            <Link2 />
            綁定所選帳號
          </Button>
        </div>
      )}
    </div>
  );
}
