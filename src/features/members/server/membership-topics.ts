import { z } from "zod";
import { defineTopic } from "@/features/notifications/lib/topic";

// Membership topics for website administrators.

const boundData = z.object({
  name: z.string().max(200),
  /** auto-create: created by their first sign-in; link: bound by an administrator. */
  origin: z.enum(["auto-create", "link"]),
});

export const memberBoundTopic = defineTopic<z.infer<typeof boundData>>({
  key: "membership.member_bound",
  category: "membership",
  data: boundData,
  url: () => "/workspace/members",
  tag: (subject) => `member:${subject.id}`,
  render: (_locale, data, context) => {
    const name = data.name.replace(/[\s\p{Cc}]+/gu, " ").trim() || "新成員";
    return data.origin === "auto-create"
      ? {
          title: `新成員 ${name} 第一次登入`,
          body: "已自動建立成員檔案；若他已有檔案，可到「成員與帳號」接手合併。",
        }
      : {
          title: `${context.actorName ?? "管理員"}為 ${name} 綁定了網站帳號`,
          body: "可到「成員與帳號」查看綁定的帳號。",
        };
  },
});
