import { Link2, Unlink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { initials } from "@/features/members/components/monogram";
import { Notice } from "@/features/workspace/components/page-layout";
import { PeopleOrderEditor } from "@/features/workspace/components/people-order-editor";
import { hasLevel } from "@/features/auth/lib/website-level";
import { type PublicationAdmin } from "@/features/publications/hooks/use-publication-admin";

export function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, viewer } = admin;
  const noun = isPaper ? "作者" : "參與者";
  if (item?.status === "PUBLISHED") return <PublishedAuthors admin={admin} noun={noun} />;
  return (
    <div>
      <p className="mb-3 text-xs text-pretty text-muted-foreground">
        {isPaper ? "依署名順序排列" : "選填，依顯示順序排列"}；可連結實驗室成員或填寫外部{noun}。
      </p>
      {people.state !== "ready" && (
        <Notice tone="warning" className="mb-3">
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
    </div>
  );
}

/**
 * A published byline is fixed: names and order need the output taken down first. Linking an
 * entry to a member (or undoing a link) is the one change allowed, one entry at a time.
 * Editors link anyone and unlink; a member can only say "this one is me".
 */
function PublishedAuthors({ admin, noun }: { admin: PublicationAdmin; noun: string }) {
  const { item, busy, members, people, viewer, actions } = admin;
  const editor = hasLevel(viewer?.level, "editor");
  const authors = item?.authors ?? [];
  const linkedIds = new Set(
    authors.flatMap((author) => (author.memberId ? [author.memberId] : [])),
  );
  const selfId = viewer?.memberId ?? null;
  const canClaim = Boolean(selfId) && !linkedIds.has(selfId ?? "");
  return (
    <div>
      <p className="mb-3 text-xs text-pretty text-muted-foreground">
        已發布：{noun}名稱與順序固定，只能把{noun}關聯到實驗室成員或取消關聯。
      </p>
      {people.state !== "ready" && editor && (
        <Notice tone="warning" className="mb-3">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      <ol aria-label={noun} className="grid gap-0.5 rounded-2xl bg-muted/50 p-1.5">
        {authors.map((author, index) => {
          const position = index + 1;
          return (
            <li
              key={`${author.memberId ?? author.displayName}-${position}`}
              className="flex min-h-12 items-center gap-3 rounded-xl px-2.5 py-1.5"
            >
              <span
                aria-hidden
                className={
                  author.memberId
                    ? "grid size-8 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
                    : "grid size-8 shrink-0 place-items-center rounded-full border border-dashed border-muted-foreground/40 text-[11px] text-muted-foreground"
                }
              >
                {initials(author.displayName)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{author.displayName}</span>
                <span className="block text-xs text-muted-foreground">
                  第 {position} 位 · {author.memberId ? "實驗室成員" : "未關聯"}
                </span>
              </span>
              {author.memberId ? (
                editor && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                    onClick={() => void actions.linkAuthor(position, null)}
                  >
                    <Unlink aria-hidden />
                    取消關聯
                    <span className="sr-only">：{author.displayName}</span>
                  </Button>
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="shrink-0 rounded-full"
                    onClick={() => void actions.linkAuthor(position, selfId)}
                  >
                    <Link2 aria-hidden />
                    這是我
                    <span className="sr-only">：{author.displayName}</span>
                  </Button>
                )
              )}
            </li>
          );
        })}
      </ol>
    </div>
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
          className="shrink-0 rounded-full bg-accent text-accent-foreground hover:bg-primary hover:text-primary-foreground"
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
