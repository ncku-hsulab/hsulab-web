# HsuLab 網站

實驗室公開網站（中英雙語、SSR）與登入後的網站管理區（`/workspace`）。帳號與登入由兄弟 repo `portal` 以 OIDC 提供；網站只保存自己的成員、內容、成果與預約資料。

- 技術：TanStack Start（React 19、Vite 8）、TypeScript strict、PostgreSQL + Prisma 7、Tiptap 3、GSAP／Three.js（首頁）、Motion、Tailwind CSS v4 + shadcn/ui（僅管理區）。
- 套件管理：Bun 1.3.14（`bun.lock`）；工具版本由 `mise.toml` 固定。
- 功能規格與待決事項：`REQUIREMENTS.md`；視覺基準：`design.md`；共同開發規則：`../portal/devtools/`。
- 文章、新聞與公開自訂頁的已發佈網址保留歷史；改 slug 後舊網址以 301 直接導向最新網址。翻譯版本一起改 slug；下架或轉為內部頁後，歷史網址回 404。詳情與轉址使用 `private, no-store`。

## 快速開始

```sh
mise install
bun install --frozen-lockfile
cp .env.example .env.local   # 填入唯一的本機密碼與 secret，不要提交
docker compose -p hsulab-website --env-file .env.local up -d postgres rustfs s3-init
bun run db:migrate
bun run db:seed
bun run dev                   # http://localhost:5173
```

- 資料庫是網站專用的 PostgreSQL 17（`127.0.0.1:55433`），不與 portal 共用。`db:migrate` 可重跑；`db:seed` 只新增三篇已核對論文，不建立或猜測成員。
- 成員照片存在 S3 相容儲存。本機是 RustFS（`127.0.0.1:59000`，主控台 `59001`），`s3-init` 建立私有 bucket；正式環境可改指 AWS S3、Cloudflare R2 等，bucket 必須維持私有。
- 管理區需要 portal 的 OIDC（本機 issuer `http://localhost:3002`、登入頁 `:5174`、收信 Mailpit `:8025`）。
- 停止資料庫：`docker compose -p hsulab-website --env-file .env.local down`（不加 `-v`，資料保留）。

## 指令

| 指令                                             | 用途                                                 |
| ------------------------------------------------ | ---------------------------------------------------- |
| `bun run dev`                                    | 開發伺服器                                           |
| `bun run check`                                  | 格式、lint、型別與單元測試（提交前跑）               |
| `bun run test:integration`                       | 整合測試（需本機資料庫）                             |
| `bun run test:ssr`                               | 建置後的 SSR 冒煙測試（需資料庫、migration 與 seed） |
| `bun run build`                                  | 正式建置                                             |
| `bun run db:migrate` / `db:seed` / `db:generate` | Prisma migration、種子資料、產生 client              |

個別指令：`bun run test`、`bun run typecheck`、`bun run lint`、`bun run format:check`。整合與 SSR 測試只新增並清理自己的 fixture。

只檢查網址歷史（需本機 DB，會清理自己的合成資料）：

```sh
SLUG_HTTP_ORIGIN=http://localhost:5173 mise exec -- node --env-file=.env.local --import tsx --test test/content-slugs.integration.mjs
```

不檢查 HTTP 時可省略 `SLUG_HTTP_ORIGIN`。`20261002162000_published_slug_history` migration 只回填當時公開的網址；已遺失的舊 slug 無法自動復原。後續由 CMS 發佈／下架與更名交易保存歷史，不手動修改資料表的 slug。

## 專案結構

採 feature-based 結構（參考 [bulletproof-react](https://github.com/alan2207/bulletproof-react)）：全站共用的放在 `src/` 頂層，業務功能放在 `src/features/<功能>/`，功能內再依類型分資料夾。

```
src/
  routes/          TanStack 檔案路由（資料夾即網址）：只放 loader、head 與把資料交給 page
    __root.tsx     全站根版面（名稱為框架規定）
    $lang/         公開頁（/zh、/en；$ 開頭是網址參數，route.tsx 是該層版面）
    workspace/     管理區
    auth/ media/   登入流程、成員照片等伺服器路由
  router.tsx       路由器設定
  app/             全站串接：components/（站內導覽、轉場、狀態畫面）、pages/（404／錯誤頁）、styles/
  components/ui/   shadcn/ui 元件（Radix）
  hooks/           全站共用 hooks
  lib/             全站共用工具：utils.ts（cn）、i18n/（語言、字典、hreflang）
  server/          伺服器基礎設施：db.server.ts
  features/
    <功能>/
      pages/       路由渲染的頁面元件（一頁一檔）
      components/  該功能的元件
      hooks/       該功能的 hooks（狀態與資料流程）
      server/      *.functions.ts（Server Function）與 *.server.ts（僅伺服器）
      lib/         純邏輯、型別與設定，不含 React 畫面
      styles/      該功能的 CSS
  generated/       Prisma client（自動產生，不提交）
prisma/            schema、migration、seed
test/              單元（*.test.mjs）、整合（*.integration.mjs）、SSR 冒煙（ssr.smoke.mjs）
```

| 功能                 | 內容                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------- |
| `auth`               | OIDC 身分、管理區存取檢查、登入頁與存取狀態頁                                         |
| `site`               | 公開網站外框：版面、選單、語言切換、SEO（sitemap、結構化資料）、瀏覽統計              |
| `home`               | 首頁：頁面、靜態內容、GSAP 動效（`lib/home-motion.ts`）、3D 圖（`lib/hero-scene.ts`） |
| `content`            | 部落格、最新消息、自訂頁：公開頁、系列、內容編輯室                                    |
| `publications`       | 出版品與成果：公開列表、管理與編輯、Crossref                                          |
| `members`            | 成員名錄、個人頁、我的公開頁、成員管理、照片與帳號綁定                                |
| `booking`            | 行事曆與預約                                                                          |
| `research`、`search` | 研究方向頁、公開搜尋                                                                  |
| `rich-text`          | Tiptap 編輯器與伺服器端 HTML 清理（content、members、publications 共用）              |
| `workspace`          | 管理區外框、總覽與系統頁、管理區共用元件                                              |

### 慣例

- 路由不寫畫面：`routes/` 只做 loader、存取檢查與 head，頁面元件在 `features/*/pages/`，以 props 接收資料。
- 新程式放進所屬功能與對應類型資料夾；兩個以上功能真的共用、且語意一致時才放頂層 `components/`、`hooks/`、`lib/`。頂層不 import `features/`；功能之間只引用對方的公開元件、hooks 或 server 函式。
- 同一資料夾內用相對路徑（`./x`），其他一律用 `@/` 別名，不用 `../`。
- `*.functions.ts` 是可從瀏覽器呼叫的 Server Function，每個都要在伺服器驗證輸入與權限；`*.server.ts` 只在伺服器執行。
- 樣式：公開頁用手寫 CSS（各頁 CSS 由 `features/site/styles/public.css` 集中 `@import`，避免換頁時短暫無樣式）；管理區用 Tailwind + shadcn，token 在 `features/workspace/styles/admin.css`，只由 `/workspace` 載入。
- 動效：首頁序列與捲動用 GSAP（離頁時清理）；元件動效用 Motion；兩者不控制同一個屬性，並尊重 `prefers-reduced-motion`。
- 文字：介面文字都在 `lib/i18n/messages.ts`（zh／en）；公開網址都有語言前綴，無前綴網址依偏好語言 302 轉址。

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

發佈前工作順序與 2026-10-02 已核定的 Cloudflare Free 寄信方向，見 [RELEASE-READINESS.md](https://github.com/ncku-hsulab/hsulab-protal/blob/main/RELEASE-READINESS.md)。此清單保留兩個 REQUIREMENTS 的完整範圍；仍未完成正式上線。

- **權限**：只接受中央明確授予的 `website:member/editor/admin`，轉為本站角色；全域 `admin` 不授權。既有身份查核最多快取 60 秒，Member 綁定每次重查。編輯者的完整內容類別授權與正式瀏覽器驗收仍待完成。
- **通知信箱快照**：受保護操作重新取得 UserInfo 時，按已驗證的 issuer／subject 保存私有 `notificationEmail` 與 `notificationEmailObservedAt`；只接受布林 `email_verified: true` 和合法地址，不用公開聯絡欄位替代。解除／改綁帳號會在同一交易清空快照；延遲舊回應不能覆蓋較新觀察值，同步不改公開 profile 版本／更新時間，也不向成員頁輸出私有地址。這是 UserInfo 觀察時間，**不是信箱驗證時間或中央事件版本**；無使用者請求時不會自動同步，離線信箱／停權事件、失敗補同步與寄信時效規則仍待完成。
- 站內通知已提供收件人隔離、未讀數、逐筆 POST 標為已讀與每頁 20 筆的游標翻頁；「前往處理」展開最新預約狀態，舊通知也能查看結果。GET／已讀不接受或取消預約，已讀時間與 email 寄送狀態獨立；沒有寄信 worker，**不會寄 email**。外部行事曆同步、週期行程與改期尚未完成。
- **預約期限工作**：`bun run booking:expire` 在 `.env.local` 的網站 DB 處理一批到期預約；正式建置的 `dist/workers/booking-expiry.mjs` 由 K8s 的獨立 `booking-expiry` 服務每分鐘處理最多 50 筆。使用 DB 時鐘與列鎖，將 EXPIRED 狀態及雙方通知同交易提交；GET 不執行到期變更。正式 worker bundle 的併發、回滾、重播、停止及健康檢查已通過隔離 DB 驗證；沒有近期成功心跳、心跳在未來或 DB 故障時不能持續宣稱健康。Linux/amd64 正式 Dockerfile 映像已在獨立 PostgreSQL／internal network 驗證 migrations、逾期及雙方通知、健康、正常停止與重啟不重複；沒有開放 host port，測試資源清理無錯誤。NAS 部署與 email 寄送仍待完成。
- 媒體庫、內容版本還原、多人協作與分享圖片仍待完成。出版品頁已在首個 SSR HTML 輸出期刊／會議論文的 `ScholarlyArticle` JSON-LD：沿用公開語言、作者排序與已驗證 DOI，只為列出的成員建立個人頁連結，年份保留來源精度；草稿、非論文成果及 DB 故障不輸出論文 metadata。單元與 SSR 檢查涵蓋中英文、腳本逸出、未驗證 DOI 與草稿排除，不代表搜尋排名／特殊版位或整體 SEO 已驗收。
- 搜尋為資料庫字串比對，尚未加大型資料索引與入口限流；Crossref 限流為單一程序。
- **依賴稽核**：保留 Prisma 7.10.0，以 Bun overrides 固定其工具鏈的 `deepmerge-ts` 8.0.2／`mysql2` 3.23.1；2026-10-02 `bun audit` 零警示。`bun run check` 與 release／CI 現在包含原生 audit，遇到漏洞或查詢失敗會中止。Prisma 使用 plain-object 配置，未使用 v8 改變的 Map 合併行為；工具鏈與 migrate／還原另驗證。此結果不代表完成整體威脅分析、容器／OS 掃描或獨立安全審查，詳見共用發佈清單。
- 2026-10-04 正式網站與 Portal 已搬至 PVE K3s；DB／S3 主資料在專用磁碟，NAS 保存加密副本。真人帳號驗證、郵件投遞與產品安全缺口仍依 RELEASE-READINESS.md 完成。

## 第三方改作

Floating Menu、Curtain Page Transition、Pixel Swipe Text、Floating Dock、Animated Link 等改作自 [Great UI](https://www.great-ui.com/)；Accordion 與 TextReveal 參考其互動方式。來源與授權記錄在各元件檔頭。

## 正式 K8s 發佈

私有 repo：`ncku-hsulab/hsulab-web`。乾淨且已推送的 checkout 用 `./release.sh v0.1.1` 發佈新版本；可先加 `--dry-run`。指令要求同一 commit 的最新 main push CI 已通過，不重跑本機安裝／全套檢查／建置。Actions 驗證 release、快取 Bun 下載與 Docker layers、推送 GHCR，再由 GitHub hosted runner 經受限 NAS SSH bridge 呼叫 K8s 停寫、備份回 NAS、migrate 與更新。正式服務用 Bun；現有 Node module hooks 測試仍使用 Node 24。NAS 部署細節見 `../portal/DEPLOYMENT.md` 或 [hsulab-protal 部署文件](https://github.com/ncku-hsulab/hsulab-protal/blob/main/DEPLOYMENT.md)。NAS 管理權限、Tunnel 與正式秘密已配置；現行發佈用 `PRODUCTION_DEPLOY_ENABLED`；完整產品驗收仍見發佈清單。
