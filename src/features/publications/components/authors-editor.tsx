import { Link2 } from "lucide-react";
import { Fragment, useState } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@ncku-hsulab/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { initials } from "@/features/members/components/monogram";
import { Footnote, RowButton, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { PeopleOrderEditor } from "@/features/workspace/components/people-order-editor";
import { hasLevel } from "@/features/auth/lib/website-level";
import { type PublicationAdmin } from "@/features/publications/hooks/use-publication-admin";

export function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, viewer } = admin;
  const noun = isPaper ? "作者" : "參與者";
  if (item?.status === "PUBLISHED") return <PublishedAuthors admin={admin} noun={noun} />;
  return (
    <>
      {people.state !== "ready" && (
        <Notice tone="warning" className="mb-4">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      <PeopleOrderEditor
        people={fields.authors}
        members={members}
        disabled={busy}
        onChange={fields.setAuthors}
        fallbackNames={item?.authors ?? []}
        max={100}
        emptyText={`尚未加入${noun}。`}
        addLabel={`新增${noun}`}
        externalLabel={`外部${noun}`}
        requireNames
        minCount={isPaper ? 1 : 0}
        lockedMemberId={viewer?.level === "member" ? viewer.memberId : null}
        label={noun}
      />
      <Footnote>
        {isPaper ? "依署名順序" : "選填，依顯示順序"}；可連結實驗室成員或填寫外部{noun}。
      </Footnote>
    </>
  );
}

/**
 * A published byline is fixed: names and order need the output taken down first. Linking an
 * entry to a member (or undoing a link) is the one change allowed, one entry at a time.
 * Editors link anyone and undo links. A member says "this one is me", which asks for approval
 * (pending until an editor or a linked author accepts it); nothing is linked by that alone.
 */
function PublishedAuthors({ admin, noun }: { admin: PublicationAdmin; noun: string }) {
  const { item, busy, members, people, viewer, actions } = admin;
  const editor = hasLevel(viewer?.level, "editor");
  const authors = item?.authors ?? [];
  const claims = item?.claims ?? [];
  const linkedIds = new Set(
    authors.flatMap((author) => (author.memberId ? [author.memberId] : [])),
  );
  const selfId = viewer?.memberId ?? null;
  const ownClaimed = claims.some((claim) => claim.memberId === selfId);
  const canClaim = Boolean(selfId) && !linkedIds.has(selfId ?? "") && !ownClaimed;
  const outputId = item?.id ?? "";
  const version = item?.version ?? 0;
  return (
    <>
      {people.state !== "ready" && editor && (
        <Notice tone="warning" className="mb-4">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      <Section label={noun} footer={`已發布：${noun}名稱與順序固定，只能關聯或取消關聯成員。`}>
        {authors.map((author, index) => {
          const position = index + 1;
          const pending = claims.filter((claim) => claim.position === position);
          return (
            <Fragment key={`${author.memberId ?? author.displayName}-${position}`}>
              <ValueRow
                leading={
                  <span
                    aria-hidden
                    className={
                      author.memberId
                        ? "grid size-8 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
                        : "grid size-8 place-items-center rounded-full bg-muted text-[11px] text-muted-foreground"
                    }
                  >
                    {initials(author.displayName)}
                  </span>
                }
                label={author.displayName}
                detail={`第 ${position} 位 · ${author.memberId ? "實驗室成員" : "未關聯"}`}
                trailing={
                  author.memberId ? (
                    editor && (
                      <RowButton
                        label={`取消關聯：${author.displayName}`}
                        disabled={busy}
                        onClick={() => void actions.linkAuthor(position, null)}
                      >
                        取消關聯
                      </RowButton>
                    )
                  ) : editor ? (
                    <MemberPicker
                      members={members.filter((member) => !linkedIds.has(member.id))}
                      disabled={busy || people.state !== "ready"}
                      name={author.displayName}
                      onPick={(memberId) => void actions.linkAuthor(position, memberId)}
                    />
                  ) : (
                    canClaim &&
                    selfId && (
                      <RowButton
                        label={`這是我：${author.displayName}`}
                        disabled={busy}
                        onClick={() =>
                          void actions.decideClaim(
                            { action: "request", id: outputId, version, position },
                            "已送出認領申請，等待確認。",
                          )
                        }
                      >
                        這是我
                      </RowButton>
                    )
                  )
                }
              />
              {pending.map((claim) =>
                claim.memberId === selfId ? (
                  <ValueRow
                    key={`claim-${claim.memberId}`}
                    leading={<ClaimMark name={claim.displayName} />}
                    label={claim.displayName}
                    detail={`申請認領第 ${position} 位 · 等待確認`}
                    trailing={
                      <RowButton
                        label={`取消申請：${author.displayName}`}
                        disabled={busy}
                        onClick={() =>
                          void actions.decideClaim(
                            { action: "cancel", id: outputId, position },
                            "已取消認領申請。",
                          )
                        }
                      >
                        取消申請
                      </RowButton>
                    }
                  />
                ) : (
                  <ValueRow
                    key={`claim-${claim.memberId}`}
                    leading={<ClaimMark name={claim.displayName} />}
                    label={claim.displayName}
                    detail={`申請認領第 ${position} 位 · 等待確認`}
                    trailing={
                      <span className="flex shrink-0 items-center gap-1">
                        <RowButton
                          label={`核准認領：${claim.displayName}`}
                          disabled={busy}
                          onClick={() =>
                            void actions.decideClaim(
                              {
                                action: "approve",
                                id: outputId,
                                version,
                                position,
                                memberId: claim.memberId,
                              },
                              "已核准認領。",
                            )
                          }
                        >
                          核准
                        </RowButton>
                        <RowButton
                          label={`婉拒認領：${claim.displayName}`}
                          disabled={busy}
                          onClick={() =>
                            void actions.decideClaim(
                              {
                                action: "decline",
                                id: outputId,
                                position,
                                memberId: claim.memberId,
                              },
                              "已婉拒認領。",
                            )
                          }
                        >
                          婉拒
                        </RowButton>
                      </span>
                    }
                  />
                ),
              )}
            </Fragment>
          );
        })}
      </Section>
    </>
  );
}

function ClaimMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-8 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground"
    >
      {initials(name)}
    </span>
  );
}

function MemberPicker({
  members,
  disabled,
  name,
  onPick,
}: {
  members: { id: string; displayName: string }[];
  disabled: boolean;
  name: string;
  onPick: (memberId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="shrink-0 rounded-full text-(--link)"
        >
          <Link2 aria-hidden />
          關聯成員
          <span className="sr-only">：{name}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(18rem,calc(100vw-2rem))] p-0" align="end">
        <Command>
          <CommandInput placeholder={`「${name}」是哪位成員？`} />
          <CommandList>
            <CommandEmpty>找不到符合的成員。</CommandEmpty>
            {members.map((member) => (
              <CommandItem
                key={member.id}
                value={member.displayName}
                onSelect={() => {
                  setOpen(false);
                  onPick(member.id);
                }}
              >
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground"
                >
                  {initials(member.displayName)}
                </span>
                <span className="min-w-0 flex-1 truncate">{member.displayName}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
