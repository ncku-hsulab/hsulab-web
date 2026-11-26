import { Notice } from "@/features/workspace/components/page-layout";
import { PeopleOrderEditor } from "@/features/workspace/components/people-order-editor";
import { type PublicationAdmin } from "@/features/publications/hooks/use-publication-admin";

export function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, viewer } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const noun = isPaper ? "作者" : "參與者";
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
        disabled={locked}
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
