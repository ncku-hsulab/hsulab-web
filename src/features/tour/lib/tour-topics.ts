import type { Reveal, TourStep, TourTopic } from "./tour-plan";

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
const PUBLISH = "/workspace/publish";
const SYSTEM = "/workspace/system";
const calendarMode: Reveal = { click: "calendar-mode-calendar" };
const bookingMode: Reveal = { click: "calendar-mode-booking", dismiss: "calendar-mode-calendar" };
const settingsPanel: Reveal = { click: "calendar-sync", dismiss: "panel-close" };
/** Phones: the "+" opens into 找人約時間 and 新增行程; it folds again when left. */
const addMenu: Reveal = {
  click: ["calendar-mode-calendar", "calendar-add"],
  dismiss: "calendar-add",
};

const calendarTab: Step = {
  anchor: "nav-calendar",
  tap: true,
  title: "行事曆與預約",
  body: "約人開會、回覆邀請、排自己的行程，都在這一頁。",
  action: "點它進去。",
};

const settingsButton: Step = {
  path: CALENDAR,
  reveal: calendarMode,
  anchor: "calendar-sync",
  tap: true,
  title: "打開設定",
  body: "訂閱同步、通知、工作時間和休假，都在這裡設定。",
  action: "點它打開。",
};

const addButton: Step = {
  path: CALENDAR,
  reveal: calendarMode,
  anchor: "calendar-add",
  tap: true,
  title: "新增",
  body: "右下角的加號可以新增行程，或找人約時間。",
  action: "點它展開。",
};

const arrangeCopy = {
  body: "挑好要約的人，他們忙碌的時段會疊在你的行事曆上。",
  action: ({ touch }: TourFacts) =>
    touch
      ? "在大家都有空的地方按住，再拖曳選出時段，填好內容就能送出邀請。"
      : "在大家都有空的地方拖曳選出時段，填好內容就能送出邀請。",
};

const bookingSteps: Step[] = [
  {
    path: CALENDAR,
    anchor: "calendar-mode-booking",
    tap: true,
    title: "切到預約",
    body: "等你回覆的邀請、你發起的會議和最新動態，都在這裡。",
    action: "點「預約」切過去。",
  },
  {
    path: CALENDAR,
    reveal: bookingMode,
    anchor: "booking-tabs",
    title: "回覆邀請",
    body: "別人約你時，邀請會出現在「待回覆」，可以直接接受或婉拒。對方回覆或取消，會記在「動態」。",
  },
  settingsButton,
  {
    path: CALENDAR,
    reveal: settingsPanel,
    anchor: "calendar-settings-hours",
    title: "讓別人約得到你",
    body: "別人約你時，工作時間以外和休假的時段會提醒對方。",
    action: "暫時不想被約，就關掉「開放別人約我」。",
  },
];

const syncSteps: Step[] = [
  settingsButton,
  {
    path: CALENDAR,
    reveal: settingsPanel,
    anchor: "calendar-settings-feed",
    title: "同步到手機行事曆",
    body: "建立訂閱連結，加到 iPhone、Mac 或 Google 日曆，已確認的行程就會自動出現；待回覆的邀請不會。",
    action: "這個連結等同密碼，不要公開分享。",
  },
  {
    path: CALENDAR,
    reveal: settingsPanel,
    anchor: "calendar-settings-notify",
    title: "通知",
    body: "收到邀請、結果與變更、行程提醒，都可以在「個人設定」各自選站內、email 或推播。",
    action: ({ touch }) => (touch ? "iPhone 要先把網站加入主畫面，從圖示開啟後才能開推播。" : ""),
  },
];

const gridStep: Step = {
  path: CALENDAR,
  reveal: { click: ["calendar-mode-calendar", "calendar-view-week"] },
  anchor: "calendar-grid",
  title: "選出一段時間",
  body: "放開後，拖動上下兩端的把手調整長短；點一下選取範圍，就能填寫行程。",
  action: ({ touch }) =>
    touch ? "先按住空白處，等選取範圍出現再拖曳。" : "在空白處按住滑鼠拖曳。",
};

const viewsStep: Step = {
  path: CALENDAR,
  reveal: calendarMode,
  anchor: "calendar-views",
  title: "切換檢視",
  body: ({ touch }) =>
    touch
      ? "可以切換日、週、月。日檢視下左右滑動，就能換一天。"
      : "可以切換日、週、月。鍵盤上按 ← → 換頁，T 回到今天，/ 搜尋行程。",
};

const profileSteps: Step[] = [
  {
    path: "/workspace/profile",
    anchor: "profile-identity",
    title: "目前的樣子",
    body: "名字、職稱和照片會這樣出現在網站上。有沒有列在成員名錄，由網站管理員決定。",
    action: "點照片可以更換。",
  },
  {
    path: "/workspace/profile",
    anchor: "profile-sections",
    title: "分項編輯",
    body: "基本資料、聯絡方式、照片、個人介紹和公開成果各一頁，中英文分開填。",
    action: "每一頁各自存檔，存了就會更新到網站上。",
  },
];

const contentTab: Step = {
  anchor: "nav-content",
  tap: true,
  title: "內容",
  body: ({ editor }) =>
    editor
      ? "網站上的文章、頁面和研究成果，都從這裡進去。"
      : "你寫的文章和你參與的研究成果，都從這裡進去。",
  action: "點它進去。",
};

const researchSteps: Step[] = [
  {
    path: PUBLISH,
    anchor: "drill-publications",
    tap: true,
    title: "打開研究與成果",
    body: "論文和其他研究成果都在這裡維護。",
    action: "點這一列進去。",
  },
  {
    path: "/workspace/publications",
    anchor: "list-create",
    title: "新增成果",
    body: "新增論文時貼上 DOI，標題和作者會從 Crossref 帶入。發布後，作者的成員頁都看得到。",
    action: "要出現在公開成果頁，記得打開「收錄」。",
  },
  {
    path: "/workspace/publications",
    anchor: "publications-filters",
    title: "找到要改的那一筆",
    body: "依類別篩選，或搜尋標題和 DOI。",
    action: "點開就能編輯。",
  },
];

const blogSteps: Step[] = [
  {
    path: PUBLISH,
    anchor: "drill-blog",
    tap: true,
    title: "打開部落格",
    body: ({ editor }) =>
      editor
        ? "實驗室的部落格文章都在這裡，也可以只看自己寫的。"
        : "你是作者的文章都在這裡，包括還沒發布的草稿。",
    action: "點這一列進去。",
  },
  {
    path: "/workspace/content?kind=blog",
    anchor: "list-create",
    title: "寫新文章",
    body: "文章會先存成草稿，草稿不會出現在公開網站。",
    action: "從這裡開始寫，確認沒問題再發布。",
  },
];

export const tourTopics: Topic[] = [
  {
    id: "booking",
    label: "預約",
    summary: "找人約時間、回覆邀請",
    desktop: [
      calendarTab,
      {
        path: CALENDAR,
        reveal: calendarMode,
        anchor: "calendar-find-time",
        title: "找人約時間",
        ...arrangeCopy,
      },
      ...bookingSteps,
    ],
    mobile: [
      calendarTab,
      addButton,
      {
        path: CALENDAR,
        reveal: addMenu,
        anchor: "calendar-add-booking",
        title: "找人約時間",
        ...arrangeCopy,
      },
      ...bookingSteps,
    ],
  },
  {
    id: "calendar",
    label: "我的行事曆",
    summary: "新增行程、選取與調整時段",
    desktop: [
      gridStep,
      {
        path: CALENDAR,
        reveal: calendarMode,
        anchor: "calendar-new-event",
        title: "新增行程",
        body: "不想拖曳，也可以直接填日期和時間。重複的行程同樣在表單裡設定。",
        action: "按這裡開始。",
      },
      viewsStep,
    ],
    mobile: [
      gridStep,
      addButton,
      {
        path: CALENDAR,
        reveal: addMenu,
        anchor: "calendar-add-event",
        title: "新增行程",
        body: "直接填日期和時間。重複的行程同樣在表單裡設定。",
        action: "點「新增行程」開始。",
      },
      viewsStep,
    ],
  },
  {
    id: "sync",
    label: "同步與通知",
    summary: "訂閱到手機行事曆，選擇通知方式",
    desktop: syncSteps,
    mobile: syncSteps,
  },
  {
    id: "profile",
    label: "我的公開頁",
    summary: "維護網站上的個人頁面",
    desktop: [
      {
        anchor: "nav-profile",
        tap: true,
        title: "打開我的公開頁",
        body: "網站上的個人頁面由你自己維護。",
        action: "點它進去。",
      },
      ...profileSteps,
    ],
    mobile: [
      {
        anchor: "nav-profile",
        tap: true,
        title: "打開我的公開頁",
        body: "網站上的個人頁面在「公開頁」分頁，由你自己維護。",
        action: "點它進去。",
      },
      ...profileSteps,
    ],
  },
  {
    id: "research",
    label: "研究與成果",
    summary: "新增論文與成果",
    desktop: [contentTab, ...researchSteps],
    mobile: [contentTab, ...researchSteps],
  },
  {
    id: "blog",
    label: "部落格",
    summary: "撰寫與發布文章",
    desktop: [contentTab, ...blogSteps],
    mobile: [contentTab, ...blogSteps],
  },
  {
    id: "editing",
    label: "消息與頁面",
    summary: "最新消息、自訂頁面、選單與網站分析",
    needs: "editor",
    desktop: [
      {
        path: PUBLISH,
        anchor: "drill-news",
        title: "最新消息",
        body: "實驗室的公告和活動消息在這裡發布。",
      },
      {
        path: PUBLISH,
        anchor: "drill-page",
        title: "自訂頁面",
        body: "活動、專題這類獨立頁面在這裡建立。",
        action: "在頁面設定裡決定放進主選單，或收在「活動與專頁」。",
      },
      {
        anchor: "nav-system",
        tap: true,
        title: "系統",
        body: "網站分析和網站設定收在這裡。",
        action: "點它進去。",
      },
      {
        path: SYSTEM,
        anchor: "drill-analytics",
        title: "網站分析",
        body: "看網站的流量，以及在 Google 搜尋上的表現。",
      },
    ],
    mobile: [
      {
        path: PUBLISH,
        anchor: "drill-news",
        title: "最新消息",
        body: "實驗室的公告和活動消息在這裡發布。",
      },
      {
        path: PUBLISH,
        anchor: "drill-page",
        title: "自訂頁面",
        body: "活動、專題這類獨立頁面在這裡建立。",
        action: "在頁面設定裡決定放進主選單，或收在「活動與專頁」。",
      },
      {
        anchor: "nav-system",
        tap: true,
        title: "系統",
        body: "網站分析和網站設定在「系統」分頁。",
        action: "點它進去。",
      },
      {
        path: SYSTEM,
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
    desktop: [
      {
        path: SYSTEM,
        anchor: "drill-members",
        title: "成員與帳號",
        body: "新增成員、調整名錄排序，並把成員資料關聯到他們的入口帳號。",
      },
      {
        path: SYSTEM,
        anchor: "drill-activity",
        title: "操作紀錄",
        body: "誰在什麼時候改了哪些內容，都記在這裡。",
      },
    ],
    mobile: [
      {
        path: SYSTEM,
        anchor: "drill-members",
        title: "成員與帳號",
        body: "新增成員、調整名錄排序，並把成員資料關聯到他們的入口帳號。",
      },
      {
        path: SYSTEM,
        anchor: "drill-activity",
        title: "操作紀錄",
        body: "誰在什麼時候改了哪些內容，都記在這裡。",
      },
    ],
  },
];

/** Shown last when the whole tour runs: where to find it again. */
const againStep: Step = {
  anchor: "tour-entry",
  title: "想再看一次",
  body: "按這個指南針可以從頭看，或只選一個單元。",
};
export const closingTopic: TourTopic<"again" | TopicId, TourNeed, TourFacts> = {
  id: "again",
  label: "使用導覽",
  summary: "",
  desktop: [againStep],
  mobile: [againStep],
};
