import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Notice } from "@/features/workspace/components/page-layout";
import { type PublicationAdmin } from "@/features/publications/hooks/use-publication-admin";

export function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const authors = fields.authors;
  return (
    <div className="@container">
      <p className="mb-3 text-xs text-pretty text-muted-foreground">
        {isPaper ? "依署名順序排列" : "選填，依顯示順序排列"}；可連結實驗室成員或填寫外部作者。
      </p>
      {people.state !== "ready" && (
        <Notice tone="warning" className="mb-3">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      {authors.length === 0 && (
        <p className="mb-3 text-sm text-muted-foreground">尚未加入參與者。</p>
      )}
      <ol className="grid gap-2" aria-label={isPaper ? "作者" : "參與者"}>
        {authors.map((author, index) => (
          <li
            key={index}
            className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-border bg-card p-2.5 @xl:grid-cols-[1.75rem_9.5rem_minmax(0,1fr)_auto]"
          >
            <span className="grid h-9 place-items-center font-mono text-xs text-muted-foreground pointer-coarse:h-11">
              {index + 1}
            </span>
            <Select
              value={author.memberId ? "member" : "external"}
              onValueChange={(value) =>
                actions.updateAuthor(
                  index,
                  value === "member"
                    ? { memberId: members[0]?.id ?? null, externalName: null }
                    : { memberId: null, externalName: "" },
                )
              }
              disabled={locked || (members.length === 0 && !author.memberId)}
            >
              <SelectTrigger aria-label={`第 ${index + 1} 位作者來源`} className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="external">外部作者</SelectItem>
                {(members.length > 0 || author.memberId) && (
                  <SelectItem value="member">實驗室成員</SelectItem>
                )}
              </SelectContent>
            </Select>
            <div className="col-span-2 col-start-2 row-start-2 @xl:col-span-1 @xl:col-start-auto @xl:row-start-auto">
              {author.memberId ? (
                <Select
                  value={author.memberId}
                  onValueChange={(value) =>
                    actions.updateAuthor(index, { memberId: value, externalName: null })
                  }
                  disabled={locked}
                >
                  <SelectTrigger
                    aria-label={`第 ${index + 1} 位作者成員`}
                    className="w-full bg-card"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!members.some((member) => member.id === author.memberId) && (
                      <SelectItem value={author.memberId}>
                        {item?.authors[index]?.displayName ?? "原成員"}
                      </SelectItem>
                    )}
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  aria-label={`第 ${index + 1} 位作者姓名`}
                  placeholder="作者姓名"
                  value={author.externalName ?? ""}
                  onChange={(event) =>
                    actions.updateAuthor(index, {
                      memberId: null,
                      externalName: event.target.value,
                    })
                  }
                  required
                  maxLength={180}
                  disabled={locked}
                  className="bg-card"
                />
              )}
            </div>
            <div className="col-start-3 row-start-1 flex justify-end gap-0.5 @xl:col-start-auto @xl:row-start-auto">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者上移`}
                disabled={locked || index === 0}
                onClick={() => actions.moveAuthor(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者下移`}
                disabled={locked || index === authors.length - 1}
                onClick={() => actions.moveAuthor(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`移除第 ${index + 1} 位作者`}
                className="text-muted-foreground hover:text-destructive"
                disabled={locked || (isPaper && authors.length === 1)}
                onClick={() =>
                  fields.setAuthors((previous) =>
                    previous.filter((_, position) => position !== index),
                  )
                }
              >
                <X />
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {item?.status !== "PUBLISHED" && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full rounded-full border-dashed"
          disabled={busy || authors.length >= 100}
          onClick={() =>
            fields.setAuthors((previous) => [...previous, { memberId: null, externalName: "" }])
          }
        >
          <Plus />
          {isPaper ? "新增作者" : "新增參與者"}
        </Button>
      )}
    </div>
  );
}
