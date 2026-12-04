import type { LucideIcon } from "lucide-react";
import { AppWindow, Bot, BookOpen, Eye, Image, Newspaper, UserRound } from "lucide-react";

/**
 * What members can do with hsulab-cli, in the group names the Portal's hsulab-cli page uses
 * (應用、公開服務、HsuLab Connect、網站內容、帳號與裝置、給 AI agent). One line each; the exact
 * flags live in the GitHub command reference. The CLI's manifest has no groups, so this is the
 * one copy to keep in step with it.
 */
export type Capability = {
  icon: LucideIcon;
  name: string;
  line: string;
  /** At most one example; it must be a real command. */
  example?: string;
  link?:
    | { kind: "page"; to: "/workspace/cli/content" | "/workspace/cli/publications" }
    | { kind: "portal" }
    | { kind: "agent" };
};

export type CapabilityGroup = { name: string; items: Capability[] };

export const capabilityGroups: CapabilityGroup[] = [
  {
    name: "網站內容",
    items: [
      {
        icon: Newspaper,
        name: "文章與研究動態",
        line: "用 Markdown 寫部落格、新聞與頁面，建立草稿、發布、更新。",
        example: "hsulab site content create --file post.md",
        link: { kind: "page", to: "/workspace/cli/content" },
      },
      {
        icon: BookOpen,
        name: "發表物",
        line: "以 DOI 匯入書目資料，把作者連到實驗室成員。",
        example: "hsulab site publication doi <doi>",
        link: { kind: "page", to: "/workspace/cli/publications" },
      },
      {
        icon: UserRound,
        name: "個人公開頁",
        line: "更新自介、聯絡方式、大頭貼與頁面圖片。",
        example: "hsulab site profile photo set me.jpg",
      },
      {
        icon: Image,
        name: "圖片上傳",
        line: "上傳圖片並取得網址；內容檔旁的圖片在建立時會自動上傳。",
        example: "hsulab site media upload fig.png --alt 實驗架構",
      },
      {
        icon: Eye,
        name: "預覽與驗證",
        line: "送出前先看網站會怎麼呈現，並檢查格式。",
        example: "hsulab site content preview --file post.md",
      },
    ],
  },
  {
    name: "應用、公開服務、HsuLab Connect",
    items: [
      {
        icon: AppWindow,
        name: "在 Portal 那一側",
        line: "管理應用與單一登入、用 hsulab expose 開放你架的服務、把電腦加入 HsuLab Connect。",
        example: "hsulab expose 8080",
        link: { kind: "portal" },
      },
    ],
  },
  {
    name: "給 AI agent",
    items: [
      {
        icon: Bot,
        name: "Agent skill",
        line: "安裝 skill，讓 Claude Code、Codex 等 agent 代你操作；發布或刪除前會先問你。",
        example: "hsulab agent skill install",
        link: { kind: "agent" },
      },
    ],
  },
];
