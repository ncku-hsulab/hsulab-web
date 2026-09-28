import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type WorkspaceCalendarState } from "@/features/booking/hooks/use-calendar";

export function Avatar({ name, self }: { name: string; self?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
        self ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

export function PeoplePanel({
  state,
  onPicked,
  bare,
}: {
  state: WorkspaceCalendarState;
  onPicked?: (id: string) => void;
  bare?: boolean;
}) {
  const { calendar, recipientId, search, loading } = state;
  const matches = (calendar?.recipients ?? []).filter((member) =>
    `${member.displayName} ${member.title ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const pick = (id: string) => {
    if (onPicked) onPicked(id);
    else {
      state.setRecipientId(id);
      state.setTab("calendar");
    }
  };
  const row =
    "flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground";
  return (
    <div className={cn(!bare && "rounded-xl border border-border bg-card p-3 shadow-soft")}>
      {!bare && (
        <>
          <button
            type="button"
            aria-pressed={!recipientId}
            onClick={() => pick("")}
            className={row}
          >
            <Avatar name="我" self />
            <span className="text-sm font-medium">我的行事曆</span>
          </button>
          <div className="my-3 h-px bg-border" />
        </>
      )}
      <Label htmlFor="calendar-people-search" className="mb-2 px-1 text-xs text-muted-foreground">
        找人預約
      </Label>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="calendar-people-search"
          type="search"
          value={search}
          onChange={(event) => state.setSearch(event.target.value)}
          placeholder="搜尋姓名或職稱"
          className="pl-9"
        />
      </div>
      <div className="grid max-h-[50dvh] gap-0.5 overflow-y-auto lg:max-h-[calc(100dvh-20rem)]">
        {matches.map((member) => (
          <button
            key={member.id}
            type="button"
            aria-pressed={recipientId === member.id}
            onClick={() => pick(member.id)}
            className={row}
          >
            <Avatar name={member.displayName} />
            <span className="min-w-0">
              <strong className="block truncate text-sm font-medium">{member.displayName}</strong>
              <small className="block truncate text-xs text-muted-foreground">
                {member.title || "成員"}
              </small>
            </span>
          </button>
        ))}
        {!loading && calendar && matches.length === 0 && (
          <p className="px-2 py-4 text-center text-[13px] text-muted-foreground">
            {search ? "找不到符合的成員。" : "目前沒有其他公開成員。"}
          </p>
        )}
      </div>
    </div>
  );
}
