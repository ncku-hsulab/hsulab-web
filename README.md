# HsuLab 網站

實驗室公開網站（中英雙語、SSR）與登入後的網站管理區（`/workspace`）。帳號與登入由兄弟 repo `portal` 以 OIDC 提供；網站只保存自己的成員、內容、成果與預約資料。

- 技術：TanStack Start（React 19、Vite 8）、TypeScript strict、PostgreSQL + Prisma 7、Tiptap 3、GSAP／Three.js（首頁）、Motion、Tailwind CSS v4 + shadcn/ui（僅管理區）。
- 套件管理：npm（`package-lock.json`）；工具版本由 `mise.toml` 固定。
- 功能規格與待決事項：`REQUIREMENTS.md`；視覺基準：`design.md`；共同開發規則：`../portal/devtools/`。

## 快速開始

```sh
mise install
npm ci
cp .env.example .env.local   # 填入唯一的本機密碼與 secret，不要提交
docker compose -p hsulab-website --env-file .env.local up -d postgres rustfs s3-init
npm run db:migrate
npm run db:seed
npm run dev                   # http://127.0.0.1:5173
```

- 資料庫是網站專用的 PostgreSQL 17（`127.0.0.1:55433`），不與 portal 共用。`db:migrate` 可重跑；`db:seed` 只新增三篇已核對論文，不建立或猜測成員。
- 成員照片存在 S3 相容儲存。本機是 RustFS（`127.0.0.1:59000`，主控台 `59001`），`s3-init` 建立私有 bucket；正式環境可改指 AWS S3、Cloudflare R2 等，bucket 必須維持私有。
- 管理區需要 portal 的 OIDC（本機 issuer `http://127.0.0.1:3002`、登入頁 `:5174`、收信 Mailpit `:8025`）。
- 停止資料庫：`docker compose -p hsulab-website --env-file .env.local down`（不加 `-v`，資料保留）。

## 指令

| 指令                                             | 用途                                                 |
| ------------------------------------------------ | ---------------------------------------------------- |
| `npm run dev`                                    | 開發伺服器                                           |
| `npm run check`                                  | 格式、lint、型別與單元測試（提交前跑）               |
| `npm run test:integration`                       | 整合測試（需本機資料庫）                             |
| `npm run test:ssr`                               | 建置後的 SSR 冒煙測試（需資料庫、migration 與 seed） |
| `npm run build`                                  | 正式建置                                             |
| `npm run db:migrate` / `db:seed` / `db:generate` | Prisma migration、種子資料、產生 client              |

個別指令：`npm test`、`npm run typecheck`、`npm run lint`、`npm run format:check`。整合與 SSR 測試只新增並清理自己的 fixture。

## 專案結構

```
src/
  routes/          TanStack 檔案路由：只放 loader、head 與組裝，畫面在 features
    $lang/         公開頁（/zh、/en）
    workspace.*    管理區各頁
  router.tsx       路由器與錯誤頁
  app/             全站串接：站內導覽、頁面轉場、錯誤／狀態畫面
  shared/          多個功能共用、且不依賴任何功能的基礎
    ui/            shadcn/ui 元件（Radix）
    i18n/          語言、字典、hreflang／轉址
    hooks/ lib/    小工具（useMediaQuery、cn）
    server/        資料庫連線（db.server.ts）
  features/        依功能分；一個功能的畫面、邏輯、伺服器函式放在一起
    auth/          OIDC 身分、管理區存取檢查、登入頁
    site/          公開網站外框：版面、選單、語言切換、SEO（sitemap、結構化資料）、瀏覽統計
    home/          首頁（home-page.tsx）、動效（experience.ts）、3D 圖（hero-scene.ts）
    content/       部落格、最新消息、自訂頁：public/ 公開頁、studio/ 編輯器、server/
    publications/  出版品與成果：public/、admin/、server/（含 Crossref）
    members/       成員名錄與個人頁、照片、帳號綁定：public/、admin/、server/
    booking/       行事曆與預約（calendar/ 為管理區畫面）
    research/      研究方向頁
    search/        公開搜尋
    rich-text/     Tiptap 編輯器與伺服器端 HTML 清理（多個功能共用的功能模組）
    workspace/     管理區外框（shell/）、總覽與系統頁（dashboard/）、管理區共用元件（ui/）
  generated/       Prisma client（自動產生，不提交）
prisma/            schema、migration、seed
test/              單元（*.test.mjs）、整合（*.integration.mjs）、SSR 冒煙（ssr.smoke.mjs）
```

### 慣例

- 新程式放進所屬功能；只有兩個以上功能真的共用、且語意一致時才放 `shared/`。`shared/` 不 import `features/`。
- 同一資料夾內用相對路徑（`./x`），其他一律用 `@/` 別名（`@/features/members/server/member-admin.functions`）。
- 命名：`*.functions.ts` 是可從瀏覽器呼叫的 Server Function（每個都要在伺服器驗證輸入與權限）；`*.server.ts` 只在伺服器執行；其餘為共用或畫面程式。
- 樣式：公開頁用手寫 CSS（各頁 CSS 由 `features/site/public.css` 集中 `@import`，避免換頁時短暫無樣式）；管理區用 Tailwind + shadcn，token 在 `features/workspace/admin.css`，只由 `/workspace` 載入。
- 動效：首頁序列與捲動用 GSAP（`features/home/experience.ts`，離頁時清理）；元件動效用 Motion；兩者不控制同一個屬性，並尊重 `prefers-reduced-motion`。
- 文字：介面文字都在 `shared/i18n/messages.ts`（zh／en）；公開網址都有語言前綴，無前綴網址依偏好語言 302 轉址。

## 功能概要

**公開網站**：首頁、研究方向、出版品與成果（依年份）、最新消息與部落格（分類、系列、標籤、大綱、閱讀進度）、成員名錄與個人頁、自訂頁、全站搜尋。首個 HTML 回應即含正文、標題、canonical、hreflang 與 Open Graph；`/sitemap.xml` 只列出已發布內容，`/robots.txt` 指向它。資料庫讀取失敗顯示「暫時無法讀取」，不偽裝成空資料。

**管理區**：總覽（待辦、行程、操作紀錄）、行事曆與預約、我的公開頁（含大頭照與形象照上傳、裁切）、部落格／消息／自訂頁編輯（Tiptap、自動儲存、版本衝突檢查、預覽、發布／下架、翻譯版本）、研究與成果（Crossref DOI 查詢與核對）、成員與帳號綁定、系統總覽（匿名分類瀏覽次數與操作紀錄）。所有寫入在交易中記錄操作者與版本。

**安全重點**：正文與匯入的 HTML 在儲存、預覽與公開讀取時以白名單清理，禁止 script／iframe／事件屬性；管理區回應為 `private, no-store` 並標記 `noindex`；網站只以 OIDC 的 `(issuer, subject)` 對應明確綁定的成員，不以 email 自動認領；照片由網站路由依公開名錄設定提供，隱藏成員的照片不外流。

## 設定（`.env.local`）

完整範例與說明見 `.env.example`：

- `DATABASE_URL`、`POSTGRES_*`：網站資料庫。
- `WEBSITE_PUBLIC_ORIGIN`：正式 HTTPS 網址（sitemap、canonical、OIDC callback）。
- `WEBSITE_OIDC_ISSUER`、`WEBSITE_OIDC_CLIENT_ID`、`WEBSITE_OIDC_CLIENT_SECRET`、`WEBSITE_SESSION_SECRET`：管理區登入；portal 須註冊完全相同的 client 與 `…/auth/callback`。
- `VITE_PORTAL_URL`：「單一入口」連結；未設定時隱藏。
- `S3_*`：成員照片儲存。
- `CROSSREF_CONTACT_EMAIL`（選填）：使用 Crossref polite pool。

## 尚未完成／上線前須處理

- **權限**：網站目前把 portal 的全域 `admin` 視為網站管理員，兩者尚未隔離，不能直接用於正式資料管理。
- 預約通知只寫入資料庫 outbox，**沒有寄信 worker，不會寄 email**；外部行事曆同步、週期行程與改期尚未完成。
- 媒體庫、內容版本還原、多人協作、分享圖片、出版品 `ScholarlyArticle` 結構化資料。
- 搜尋為資料庫字串比對，尚未加大型資料索引與入口限流；Crossref 限流為單一程序。
- `npm audit` 回報 Prisma 工具鏈帶入的 `deepmerge-ts`／`mysql2` 上游警示；自動修復會降級 Prisma，正式交付前須升級或審核。
- 未操作任何正式基礎設施，也尚未完成正式部署驗收。

## 第三方改作

Floating Menu、Curtain Page Transition、Pixel Swipe Text、Floating Dock、Animated Link 等改作自 [Great UI](https://www.great-ui.com/)；Accordion 與 TextReveal 參考其互動方式。來源與授權記錄在各元件檔頭。
