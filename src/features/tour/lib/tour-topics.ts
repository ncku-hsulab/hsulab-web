import type { TourStep, TourTopic } from "./tour-plan";

/** Website levels above member that a topic or step needs (admin ⊇ editor ⊇ member). */
export type TourNeed = "editor" | "admin";

/** What the copy adapts to: a touch screen, and whether the reader edits everyone's posts. */
export type TourFacts = { touch: boolean; editor: boolean };

export type TopicId =
  | "booking"
  | "calendar"
  | "sync"
  | "profile"
  | "research"
  | "blog"
  | "editing"
  | "admin";
type Topic = TourTopic<TopicId, TourNeed, TourFacts>;
type Step = TourStep<TourNeed, TourFacts>;

const CALENDAR = "/workspace/calendar";
const calendarMode = { click: "calendar-mode-calendar" };
const bookingMode = { click: "calendar-mode-booking", dismiss: "calendar-mode-calendar" };
const settingsPanel = { click: "calendar-sync", dismiss: "panel-close" };

export const tourTopics: Topic[] = [
  {
    id: "booking",
    label: "預約",
    summary: "找人約時間、回覆邀請",
    steps: [
      {
        anchor: "nav-calendar",
        title: "行事曆與預約",
        body: "約人開會、回覆邀請、安排自己的行程，都在這一頁。",
      },
      {
        path: CALENDAR,
        reveal: calendarMode,
        anchor: "calendar-find-time",
        only: "desktop",
        title: "找人約時間",
        body: "先選要約的人，他們忙碌的時段會疊在你的行事曆上。\n\n在大家都有空的地方拖出一段時間，填好會議內容，就能送出邀請。",
      },
      {
        path: CALENDAR,
        reveal: calendarMode,
        anchor: "calendar-add",
        only: "mobile",
        title: "找人約時間",
        body: "按加號，選「找人約時間」。挑好要約的人，他們忙碌的時段會疊在你的行事曆上。\n\n在大家都有空的地方按住拖曳，填好會議內容，就能送出邀請。",
      },
      {
        path: CALENDAR,
        anchor: "calendar-mode-booking",
        title: "預約",
        body: "切到「預約」，可以看到等你回覆的邀請、你發起的會議和最新動態。",
      },
      {
        path: CALENDAR,
        reveal: bookingMode,
        anchor: "booking-tabs",
        title: "回覆邀請",
        body: "別人約你時，邀請會出現在「待回覆」，可以直接接受或婉拒。對方回覆或取消，會記在「動態」。",
      },
      {
        path: CALENDAR,
        reveal: settingsPanel,
        anchor: "calendar-settings-hours",
        title: "讓別人約得到你",
        body: "設定工作時間和休假。別人約你時，這些時段以外會反灰提醒；暫時不想被約，可以關閉「開放別人約我」。",
      },
    ],
  },
  {
    id: "calendar",
    label: "我的行事曆",
    summary: "新增行程、選取與調整時段",
    steps: [
      {
        path: CALENDAR,
        reveal: { click: ["calendar-mode-calendar", "calendar-view-week"] },
        anchor: "calendar-grid",
        title: "選出一段時間",
        body: ({ touch }) =>
          touch
            ? "先按住空白處，等選取範圍出現再拖曳。\n\n放開後，拖動上下兩端的把手調整長短；點一下選取範圍，就能填寫行程。"
            : "在空白處按住拖曳，就能選出一段時間。\n\n放開後，拖動上下兩端的把手調整長短；點一下選取範圍，就能填寫行程。",
      },
      {
        path: CALENDAR,
        anchor: "calendar-new-event",
        only: "desktop",
        title: "新增行程",
        body: "也可以按這裡，直接填日期和時間。重複的行程同樣在表單裡設定。",
      },
      {
        path: CALENDAR,
        anchor: "calendar-add",
        only: "mobile",
        title: "新增行程",
        body: "按加號選「新增行程」，就能直接填日期和時間。",
      },
      {
        path: CALENDAR,
        anchor: "calendar-views",
        title: "切換檢視",
        body: ({ touch }) =>
          touch
            ? "可以切換日、週、月。日檢視下左右滑動，就能換一天。"
            : "可以切換日、週、月。鍵盤上按 ← → 換頁，T 回到今天，/ 搜尋行程。",
      },
    ],
  },
  {
    id: "sync",
    label: "同步與通知",
    summary: "訂閱到手機行事曆，選擇通知方式",
    steps: [
      {
        path: CALENDAR,
        reveal: calendarMode,
        anchor: "calendar-sync",
        title: "同步與通知",
        body: "訂閱同步、通知、工作時間和休假，都在這裡設定。",
      },
      {
        path: CALENDAR,
        reveal: settingsPanel,
        anchor: "calendar-settings-feed",
        title: "同步到手機行事曆",
        body: "建立訂閱連結，加到 iPhone、Mac 或 Google 日曆，已確認的行程就會自動出現；待回覆的邀請不會。\n\n這個連結等同密碼，不要公開分享。",
      },
      {
        path: CALENDAR,
        reveal: settingsPanel,
        anchor: "calendar-settings-notify",
        title: "通知",
        body: "選擇預約邀請、變更和提醒，要用 email 還是推播通知你。\n\niPhone 要先把網站加入主畫面，從圖示開啟後才能開推播。",
      },
    ],
  },
  {
    id: "profile",
    label: "我的公開頁",
    summary: "維護網站上的個人頁面",
    steps: [
      {
        anchor: "nav-profile",
        title: "我的公開頁",
        body: "網站上的個人頁面由你自己維護，存檔後就會更新到網站上。",
      },
      {
        path: "/workspace/profile",
        anchor: "profile-identity",
        title: "目前的樣子",
        body: "這裡顯示名字、職稱和照片，點照片可以更換。有沒有列在成員名錄，由網站管理員決定。",
      },
      {
        path: "/workspace/profile",
        anchor: "profile-sections",
        title: "分項編輯",
        body: "基本資料、聯絡方式、照片、個人介紹和公開成果各一頁，每頁分開存檔。中英文可以分別填寫。",
      },
    ],
  },
  {
    id: "research",
    label: "研究與成果",
    summary: "新增論文與成果",
    steps: [
      {
        anchor: "nav-content",
        title: "內容",
        body: ({ editor }) =>
          editor
            ? "網站上的文章、頁面和研究成果，都從這裡進入。"
            : "你寫的文章和你參與的研究成果，都從這裡進入。",
      },
      {
        path: "/workspace/publish",
        anchor: "drill-publications",
        title: "研究與成果",
        body: "論文和其他研究成果都在這裡維護。",
      },
      {
        path: "/workspace/publications",
        anchor: "list-create",
        title: "新增成果",
        body: "新增論文時可以貼上 DOI，標題和作者會從 Crossref 帶入。\n\n發布後，作者的成員頁都看得到；要出現在公開成果頁，記得打開「收錄」。",
      },
      {
        path: "/workspace/publications",
        anchor: "publications-filters",
        title: "找到要改的那一筆",
        body: "依類別篩選，或搜尋標題和 DOI，點開就能編輯。",
      },
    ],
  },
  {
    id: "blog",
    label: "部落格",
    summary: "撰寫與發布文章",
    steps: [
      {
        path: "/workspace/publish",
        anchor: "drill-blog",
        title: "部落格",
        body: ({ editor }) =>
          editor
            ? "實驗室的部落格文章都在這裡，也可以只看自己寫的。"
            : "你是作者的文章都在這裡，包括還沒發布的草稿。",
      },
      {
        path: "/workspace/content?kind=blog",
        anchor: "list-create",
        title: "寫新文章",
        body: "按這裡開始寫。文章會先存成草稿，確認沒問題再發布；草稿不會出現在公開網站。",
      },
    ],
  },
  {
    id: "editing",
    label: "消息與頁面",
    summary: "最新消息、自訂頁面、選單與網站分析",
    needs: "editor",
    steps: [
      {
        path: "/workspace/publish",
        anchor: "drill-news",
        title: "最新消息",
        body: "實驗室的公告和活動消息在這裡發布。",
      },
      {
        path: "/workspace/publish",
        anchor: "drill-page",
        title: "自訂頁面",
        body: "活動、專題這類獨立頁面在這裡建立。頁面設定裡可以決定放進主選單，或收在「活動與專頁」群組。",
      },
      {
        path: "/workspace/system",
        anchor: "drill-analytics",
        title: "網站分析",
        body: "看網站的流量，以及在 Google 搜尋上的表現。",
      },
    ],
  },
  {
    id: "admin",
    label: "成員與紀錄",
    summary: "成員資料、帳號關聯與操作紀錄",
    needs: "admin",
    steps: [
      {
        path: "/workspace/system",
        anchor: "drill-members",
        title: "成員與帳號",
        body: "新增成員、調整名錄排序，並把成員資料關聯到他們的入口帳號。",
      },
      {
        path: "/workspace/system",
        anchor: "drill-activity",
        title: "操作紀錄",
        body: "誰在什麼時候改了哪些內容，都記在這裡。",
      },
    ],
  },
];

const againStep: Step = {
  anchor: "tour-entry",
  title: "隨時可以再看",
  body: "想再看一次，或只看某一段，按這裡就能挑主題。",
};
/** Shown last when the whole tour runs: where to find it again. */
export const closingTopic: TourTopic<"again" | TopicId, TourNeed, TourFacts> = {
  id: "again",
  label: "導覽",
  summary: "",
  steps: [againStep],
};
