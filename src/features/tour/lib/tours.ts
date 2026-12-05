import type { TourDef, TourId, TourWho } from "./model";

/** Every tour needs a website member: the workspace pages they walk are members' pages. */
const member = (who: TourWho) => who.level !== null;

/**
 * The website's task tours. Ids are fixed: help pages and empty states link to them
 * (`?tour=<id>`). Anchors are `data-tour` names on the real controls.
 */
export const tours: TourDef[] = [
  {
    id: "booking.create",
    title: "發起預約與看行事曆",
    minutes: 2,
    start: "/workspace/calendar",
    needs: member,
    steps: [
      {
        // 找人約時間 on wide screens; the + button on phones.
        anchor: "booking-start",
        title: "找人約時間",
        body: "從這裡開始約人。",
        until: { kind: "click" },
      },
      {
        // Phones only: the + opened its menu.
        anchor: "calendar-add-booking",
        title: "找人約時間",
        body: "點這一項。",
        until: { kind: "click" },
        optional: true,
      },
      {
        anchor: "booking-people",
        title: "選人",
        body: "搜尋或點選要約的人，再按「選時間」。",
        until: { kind: "visible", anchor: "booking-arrange" },
      },
      {
        anchor: "booking-arrange",
        title: "選時間",
        body: "在行事曆上選一段大家都有空的時間。",
        until: { kind: "visible", anchor: "booking-next" },
      },
      {
        anchor: "booking-next",
        title: "按「下一步」",
        body: "確認時間，接著填寫會議內容。",
        until: { kind: "visible", anchor: "booking-send" },
      },
      {
        anchor: "booking-send",
        title: "送出邀請",
        form: true,
        body: "選類別、寫主題後送出。對方接受後，會加進行事曆。",
        until: { kind: "gone" },
      },
    ],
  },
  {
    id: "profile.update",
    title: "更新大頭貼與公開頁",
    minutes: 2,
    start: "/workspace/profile",
    needs: member,
    steps: [
      {
        anchor: "profile-section-photos",
        title: "照片",
        body: "大頭貼會用在成員名錄與作者欄。",
        until: { kind: "click" },
      },
      {
        anchor: "profile-avatar-upload",
        title: "上傳大頭貼",
        body: "選一張照片，再調整範圍。",
        until: { kind: "visible", anchor: "profile-photo-apply" },
      },
      {
        anchor: "profile-photo-apply",
        title: "套用",
        body: "上傳後立即生效。",
        until: { kind: "gone" },
      },
      {
        // Phones show one page at a time: back to the list first.
        anchor: "profile-back",
        title: "返回",
        until: { kind: "click" },
        optional: true,
      },
      {
        anchor: "profile-section-bio",
        title: "個人介紹",
        body: "寫幾句研究方向與經歷。",
        until: { kind: "click" },
      },
      {
        anchor: "profile-save",
        title: "儲存",
        form: true,
        body: "寫好後儲存，公開頁就會更新。",
        until: { kind: "click" },
      },
    ],
  },
  {
    id: "post.write",
    title: "發一篇文章",
    minutes: 3,
    start: "/workspace/content?kind=blog",
    needs: member,
    steps: [
      {
        anchor: "list-create",
        title: "寫新文章",
        body: "先存成草稿，公開網站看不到。",
        until: { kind: "click" },
      },
      {
        anchor: "post-title",
        title: "下標題",
        form: true,
        body: "填標題、網址代碼與正文，再按「建立草稿」。",
        until: { kind: "visible", anchor: "post-publish" },
      },
      {
        anchor: "post-publish",
        title: "發布",
        body: "確認沒問題，就發布到網站。",
        until: { kind: "gone" },
        optional: true,
      },
    ],
  },
  {
    id: "publication.add",
    title: "新增發表物",
    minutes: 2,
    start: "/workspace/publications",
    needs: member,
    steps: [
      {
        anchor: "list-create",
        title: "新增成果",
        body: "論文、研究或計畫都從這裡新增。",
        until: { kind: "click" },
      },
      {
        anchor: "publication-source",
        title: "貼上 DOI",
        body: "從 Crossref 帶入標題與作者。",
        until: { kind: "click" },
        optional: true,
      },
      {
        anchor: "publication-create",
        title: "建立草稿",
        form: true,
        body: "填好標題、出處與作者後按這裡。",
        until: { kind: "visible", anchor: "publication-publish" },
      },
      {
        anchor: "publication-publish",
        title: "發布",
        body: "發布後，作者的成員頁就看得到。",
        until: { kind: "gone" },
      },
    ],
  },
];

export const tourById = (id: string): TourDef | undefined =>
  tours.find((tour) => tour.id === (id as TourId));
