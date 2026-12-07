import { Link2, Link2Off, Search } from "lucide-react";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { ValueText } from "@ncku-hsulab/ui/value-text";
import { Button } from "@ncku-hsulab/ui/button";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { ActionRow, FieldRow, Section, ValueRow, insetControl } from "@ncku-hsulab/ui/list";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { memberMessages, type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import {
  useAccountDetails,
  type AccountDetails,
} from "@/features/members/hooks/use-member-account";
import { AccountTakeover } from "@/features/members/components/account-takeover";

const originLabels = {
  auto: "登入時自動建立",
  operator: "系統管理員建立",
  admin: "管理員綁定",
} as const;

const dateFormat = new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" });

/** 帳號綁定: the linked Portal account, or a search to link one. */
export function AccountBinding({ admin }: { admin: MemberAdmin }) {
  const { item, busy, dirty, account } = admin;
  if (!item) return null;
  const locked = busy || account.busy;
  return (
    <>
      {dirty && (
        <Notice tone="warning" className="mb-4">
          請先儲存成員資料，再變更帳號綁定。
        </Notice>
      )}
      {item.accountLinked ? (
        <LinkedAccount
          memberId={item.id}
          version={item.version}
          disabled={locked || dirty}
          onUnlink={() => void account.bind(null)}
        />
      ) : (
        <AccountSearch admin={admin} locked={locked} />
      )}
    </>
  );
}

function LinkedAccount({
  memberId,
  version,
  disabled,
  onUnlink,
}: {
  memberId: string;
  version: number;
  disabled: boolean;
  onUnlink: () => void;
}) {
  const details = useAccountDetails(memberId, version);
  const missing = details?.state === "linked" && details.lookup === "missing";
  return (
    <Section
      caption="已綁定"
      footer={missing ? "單一入口找不到這個帳號，可能已被停用或刪除。" : undefined}
    >
      <AccountSummary details={details} />
      <ActionRow
        icon={Link2Off}
        label="解除綁定"
        destructive
        disabled={disabled}
        onClick={onUnlink}
      />
    </Section>
  );
}

function AccountSummary({ details }: { details: AccountDetails | null }) {
  // The row's own frame while the account is read; the spinner shows only past 300 ms.
  if (!details) return <ValueRow icon={Link2} label="單一入口帳號" busy />;
  if (details.state !== "linked") return <ValueRow icon={Link2} label="單一入口帳號" />;
  const { account } = details;
  const when = details.at ? dateFormat.format(new Date(details.at)) : null;
  const how =
    details.origin === "admin" && details.by
      ? `${details.by} 綁定`
      : details.origin
        ? originLabels[details.origin]
        : null;
  return (
    <>
      <ValueRow
        icon={Link2}
        label={account ? account.displayName || account.username : "單一入口帳號"}
        detail={
          account ? (
            <ValueText truncate="middle" label="帳號">
              {`${account.username} · ${account.email}`}
            </ValueText>
          ) : details.lookup === "unavailable" ? (
            "暫時讀不到帳號資料"
          ) : undefined
        }
      />
      {(how || when) && (
        <ValueRow label="綁定方式" value={[how, when].filter(Boolean).join(" · ")} />
      )}
    </>
  );
}

function AccountSearch({ admin, locked }: { admin: MemberAdmin; locked: boolean }) {
  const { item, dirty, account } = admin;
  if (!item) return null;
  const results = account.results?.state === "ready" ? account.results.items : null;
  const selected = results?.find((candidate) => candidate.subject === account.selected);
  // A search keeps the field as it is; the button refuses presses and spins after 300 ms.
  const searching = account.busy;
  const slowSearch = useDelayedPending(searching);
  return (
    <>
      <Section caption="綁定帳號" footer="綁定單一入口帳號後，這位成員才能登入工作區。">
        {/* The field belongs to the separate search form via the form attribute. */}
        <FieldRow id="member-account-query" label="搜尋">
          <div className="flex items-center gap-2">
            <input
              id="member-account-query"
              type="search"
              form="member-account-search"
              value={account.query}
              maxLength={100}
              minLength={2}
              required
              disabled={admin.busy}
              placeholder="帳號、姓名或 Email"
              onChange={(event) => account.setQuery(event.target.value)}
              className={insetControl}
            />
            <Button
              type="submit"
              form="member-account-search"
              variant="ghost"
              size="sm"
              className="shrink-0 rounded-full"
              disabled={admin.busy || account.query.trim().length < 2}
              pending={searching}
              aria-label="搜尋帳號"
            >
              {!slowSearch && <Search />}
            </Button>
          </div>
        </FieldRow>
      </Section>
      {results ? (
        results.length ? (
          <Section caption="選擇要綁定的帳號">
            <ChoiceRows
              name="member-account"
              value={account.selected}
              onChange={account.setSelected}
              options={results.map((candidate) => ({
                value: candidate.subject,
                disabled: locked,
                label: candidate.displayName || candidate.username,
                hint: (
                  <>
                    <span className="font-mono">{candidate.username}</span> · {candidate.email}
                    {candidate.holder && (
                      <span
                        className={candidate.holder.id === item.id ? "block" : "block text-warning"}
                      >
                        已綁定在「{candidate.holder.displayName}」
                        {candidate.holder.isListed ? "（公開）" : "（不公開）"}
                      </span>
                    )}
                  </>
                ),
              }))}
            />
          </Section>
        ) : (
          <Notice className="mt-4">找不到符合的帳號。</Notice>
        )
      ) : (
        account.results && (
          <Notice tone="error" className="mt-4">
            {account.results.state === "FORBIDDEN"
              ? memberMessages.FORBIDDEN
              : "帳號搜尋暫時無法使用，請稍後再試。"}
          </Notice>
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
        results &&
        results.length > 0 && (
          <Section label="綁定">
            <ActionRow
              icon={Link2}
              label="綁定所選帳號"
              disabled={admin.busy || dirty || !account.selected}
              busy={account.busy}
              onClick={() => void account.bind(account.selected)}
            />
          </Section>
        )
      )}
    </>
  );
}
