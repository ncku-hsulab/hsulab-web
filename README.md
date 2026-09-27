# HsuLab 公開網站第一個可操作切片

## 2026-09-27 管理區重整

管理區（`/workspace`）已全面改版：`src/routes/workspace.tsx` 是共用版面路由，提供固定左側欄（個人／網站出版／系統三組，可收合成圖示列並記住偏好）、帳號選單（我的公開頁、單一入口、登出），手機改為頂部標題列＋底部分頁列與「更多」抽屜，觸控目標至少 44px。首頁為個人總覽（待回覆預約、草稿數、近期行程與操作）。內容、成果與成員編輯器的設定面板在桌面為可收合右側欄、在手機改為底部 Sheet；編輯內容時手機會隱藏導覽列以保留寫作空間。

管理區樣式使用 Tailwind CSS v4（`@tailwindcss/vite`）與 shadcn/ui（Radix 版，原始碼在 `src/components/ui/`）；設計 token 集中在 `src/workspace/admin.css`，只由 `/workspace` 路由載入，公開頁仍只載入 `experience.css`／`public.css`，兩邊樣式互不影響。功能模組放在 `src/workspace/<功能>/`（狀態邏輯 hook 與畫面分開），共用確認對話框為 `src/workspace/confirm.tsx`（Radix AlertDialog），成功訊息用 Sonner toast、錯誤保留在頁面上。Ariakit 已移除；公開搜尋的 `ui-select.tsx` 與公開選單改用 Radix，外觀不變。動效使用 Motion（頁面進場、側欄指示、篩選切換、清單與對話框），並尊重 reduced-motion。保留瀏覽器關閉分頁的原生 beforeunload 防遺失警告，不用自訂 UI 假冒瀏覽器安全功能。

登入續期：網站 session cookie 保存 30 天，內含 Portal refresh token；每 5 分鐘的驗證窗口到期時由伺服器以 refresh token 向 Portal 續期（不經 iframe 或頁面轉跳），每次續期 Portal 都會重新檢查中央登入、帳號狀態與應用角色，所以撤銷仍在 5 分鐘內生效。登出時撤銷 refresh token。公開選單的「登入」先到 `/login` 說明頁，再由按鈕前往單一入口。

編輯器：Notion 式區塊（左側「＋」與拖曳把手在編輯區內側的欄位，拖動時其他區塊即時讓位並以 FLIP 動畫落定）、`/` 指令選單（↑↓／Enter／Tab 選擇，Esc 或點外面關閉）、工具列在桌面為單列並從按鈕展開選單、手機為可展開的底部 dock（改作自 Great UI Floating Dock Menu）。HTML 區塊使用 CodeMirror 6（VS Code Dark+ 配色、語法高亮、標籤自動補全），旁邊即時顯示清理後結果與會被移除的標籤／屬性。

行事曆為整頁應用：頁面本身不捲動，只有時間表或清單捲動；「我的行事曆」管理個人行程與可約設定，「預約」以清單＋內容的方式處理收到的預約、送出的預約、紀錄與找人預約。錯誤頁（404／403／401／503／500）沿用首頁視覺並以 GSAP 與改作的 Great UI Pixel Swipe Text 呈現。

依賴檢查（2026-09-27）：npm audit 回報 Prisma 工具鏈內 deepmerge-ts／mysql2 共 4 筆 high（含上游受影響套件）；自動修復建議會降級 Prisma，故未執行 `--force`。目前資料庫使用 PostgreSQL，但仍須在正式交付前獨立審核並修補工具鏈依賴。

部落格／消息／自訂頁面分開列表；編輯器使用原生 Tiptap 3.31.3，支援區塊插入、表格、程式碼高亮、文字選取工具列及安全 HTML 區塊混編。正文保存可攜 HTML，並非任意 HTML 網頁建構器；不執行腳本、不提供媒體上傳或即時多人協作。自訂頁面可設定 PUBLIC／INTERNAL、網址代稱與導覽名稱；內部頁限已登入且綁定的成員，排除公開搜尋及 sitemap。

公開 Floating Menu 與 Curtain Page Transition 改作自 Great UI，來源與授權記錄於元件檔頭；站內連結使用 TanStack 動態導航，登入／登出仍保留必要的伺服器重新導向。首頁效果離頁時清理、返回時重建；初次載入動畫不再顯示略過按鈕，保留減少動態與逾時回復。

新增個人公開聯絡欄位、區塊介紹與自動關聯成果／文章；成果類型涵蓋論文、研究、研究進度及專案。成員可先建立，再由管理員搜尋中央帳號明確綁定，不用 Email 自動認領。Portal 的 `/api/v1/member-directory` 限網站 OIDC client 的管理員 access token，最多回傳 20 筆 ACTIVE/PENDING 帳號；`WEBSITE_DIRECTORY_CLIENT_ID` 須與網站 client 一致（預設 `lab-website`）。

本機新增兩個可加成 migration：`202609270001_workspace_profiles_outputs`、`202609270002_page_views`；保留原始紀錄。系統總覽提供近期操作和匿名分類瀏覽次數，不代表獨立訪客，也不是完整分析平台。行事曆改為預設開放、既有忙碌及明確時段限制優先。下方舊切片描述若與此節衝突，以此節為準。

仍未完成：預約 Email 寄送 worker、外部日曆雙向同步、媒體庫、版本內容還原、多人協作、完整網站級角色隔離與正式部署驗收。未操作正式基礎設施。

首頁沿用原有視覺原型；TanStack Start 提供首頁、研究方向、出版品與成果、最新消息、部落格和成員六個公開 SSR 路由。出版品、消息、部落格與成員公開清單由網站自己的 PostgreSQL／Prisma 讀取。`/workspace` 已接中央 OIDC 與成員行事曆／預約的本機切片；`/workspace/content` 可管理消息、部落格與自訂頁面的草稿及發布。初版視覺已保存在 Git commit `6b139ca`。

**尚未通過正式權限驗收：**目前網站把 Portal 全域 `admin` 當成網站管理員；兩者尚未隔離，不能用於正式資料管理。

```sh
mise install
npm ci
npm run db:generate
```

本機資料庫使用獨立的 PostgreSQL 17 容器、資料卷與帳密，僅綁定 `127.0.0.1:55433`，不共用 portal 的資料庫。先複製 `.env.example` 為 Git 忽略的 `.env.local`，把 `POSTGRES_PASSWORD` 和 `DATABASE_URL` 中的密碼改成**相同且唯一**的本機值；`VITE_PORTAL_URL` 的範例網址也要刪除或換成實際入口。不要提交帳密。接著執行：

```sh
docker compose -p hsulab-website --env-file .env.local up -d postgres rustfs s3-init
npm run db:migrate
npm run db:seed
npm run dev
```

成員照片存在 S3 相容儲存：本機是 RustFS（`127.0.0.1:59000`，主控台 `59001`），`s3-init` 會建立私有 bucket。`.env.local` 需設定 `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_FORCE_PATH_STYLE`（見 `.env.example`）；正式環境改指向 AWS S3、Cloudflare R2 等，bucket 必須維持私有，照片由網站的 `/media/members/…` 路由依公開名錄設定提供。

`db:migrate` 可重跑，使用版控中的 migration；`db:seed` 以 DOI 去重，只新增三篇已核對論文及原始作者順序，不建立或猜測 Member。開啟 Vite 顯示的網址。公開路由都有語言前綴：`/zh/…` 與 `/en/…`（研究、出版品、消息、部落格、系列、成員、搜尋）；沒有前綴的網址會依訪客偏好語言轉址；先前五款設計提案仍留在 `concepts/` 供參考，正式打包只包含新版首頁與公開路由。

公開搜尋 `/search` 可查已發布消息、部落格和自訂頁面的正文與標題，以及出版品標題、期刊／會議與 DOI。消息與部落格清單改為每頁 20 筆，支援關鍵字與上／下頁，不再只顯示前 50 筆。查詢長度與頁數有界；搜尋／篩選頁標記 `noindex`，草稿不會進入結果。搜尋目前採資料庫字串比對，尚未加入大型資料量專用索引或防濫用入口限流；正式上線前須以實際資料量及流量驗證。

公開網站右上角未登入顯示「登入」，登入後顯示「網站管理」；管理區帳號選單另有「單一入口」，連到 Portal。正式建置需設定 `VITE_PORTAL_URL` 為實際 HTTPS 入口（參考 `.env.example`）；未設定時隱藏連結，不導向尚未部署的位址。

目前展示第一版的黑／米白／鼠尾草綠／螢光綠視覺語彙與全螢幕段落，並用 GSAP／Three.js 做首頁收縮、載入、文字揭露、動態 shader 背景與三種 3D 粒子形態。首頁內容依原有順序呈現，頂部提供公開頁導覽；Logo 隨所在段落調整底色。手寫互動程式使用嚴格型別的 TypeScript，無 `any`。小螢幕和 `prefers-reduced-motion` 保留自然捲動，WebGL 不可用時顯示 CSS 備援。

首頁視覺仍沿用原型，但「最新消息」與「精選發表」已改由網站資料庫 SSR 輸出；發表作者依資料庫順序顯示。沒有 DOI 的會議論文也能上架；只有已核對且格式有效的 DOI 才輸出經 URL 編碼的 `doi.org` 連結。研究頁沿用首頁的三個研究方向；消息、部落格和公開成員清單只顯示資料庫中已發佈／已列出的資料。`/news/:slug`、`/blogs/:slug`、`/pages/:slug` 只提供已發佈詳頁；草稿與不存在的網址回 404。舊正文仍以純文字段落呈現，新正文以伺服器清理後的富文字 HTML 在首個回應輸出。資料庫讀取失敗會顯示「暫時無法讀取」，不把故障當成空資料或最新狀態。Member 可選擇性保存唯一的中央 `(issuer, subject)` 組合；資料庫禁止只填一欄，且本站不以 email 綁定身份。

`/workspace` 使用 Portal 註冊的機密 OIDC client，Authorization Code + PKCE、state、nonce 及精確 callback。設定項目在 `.env.example`，正式值只放 Git 忽略的 `.env.local`；Portal 的 client ID、secret 與 `http://127.0.0.1:5173/auth/callback` 必須完全一致，並將相同 client ID 關聯到已啟用的 OIDC 應用。本站只在 Portal 驗證身份後，以 `(issuer, subject)` 查詢明確綁定的 Member；未綁定時不揭露工作資料，也不以 email 自動配對。網站 session 為 HttpOnly 的短效加密 cookie（最長五分鐘）；受保護讀取對 Portal UserInfo 最多快取 60 秒。UserInfo 明確拒絕失效憑證（401）或回傳未授權身份時會清除本站 session；網路或供應商暫時故障則拒絕工作區資料並顯示不可用，不影響公開頁。這個本機流程已用 Portal 示範帳號在瀏覽器實測登入回跳。已建立的內容草稿在停止輸入後自動儲存，狀態會顯示；失敗或結果不明時停止重試並保留畫面文字，離頁仍會提醒未儲存變更。新內容須先手動建立草稿。尚無無中斷 session 續期；session 過期時操作會被拒絕，須先複製未儲存內容再重新登入。仍需正式撤銷事件／續期策略與跨系統安全驗收，不能視為完整網站授權驗收。

已關聯的 Member 可新增／取消私人行程、開放自己的可約時段、查看他人公開時段、提出／接受／撤回／婉拒預約。待確認請求與正式行程分開；發起人撤回、接收者婉拒和已確認後取消分別記錄不同狀態與通知，不把尚未成立的請求誤記為已取消的會議。工作區另顯示本人最近 20 筆已完成或終止的預約；逾期待確認請求會在讀取時顯示「已逾期」，資料庫仍保留原狀，並無背景逾期通知。接受時再次檢查可約時間與雙方衝突，資料庫約束避免同一成員的已確認行程重疊。只有已確認預約的參與者可下載單筆 ICS；取消後站內不再提供有效 ICS，已手動匯入外部行事曆的快照須自行處理。預約通知目前只進入本站資料庫 outbox，工作區顯示「Email 尚未寄送」；**沒有寄信 worker，不會寄 email**。同一成員重疊的可約時段會被拒絕；週期可約時段、週期行程、改期、私人行程 ICS、通知重試與外部行事曆同步尚未完成。個人行程標題只在本人受保護的工作區回應，不出現在其他成員的可約時段資料。

已登入、已明確綁定 Member 的中央 admin 可在 `/workspace/content` 以左側欄、類別／狀態篩選及搜尋管理消息、部落格和自訂頁面。三類內容共用 Tiptap 編輯器，支援標題、粗斜體、底線、清單、引言、程式碼、連結及 HTML 來源匯入；不支援的標籤會被編輯器捨棄，伺服器在儲存、預覽及公開讀取時再次以白名單清理，禁止 script／iframe／事件屬性。可建立／修改草稿、預覽、明確發布或下架；已發布內容須先下架才能修改。既有草稿停止輸入 1.5 秒後自動儲存，手動儲存仍可用；版本衝突、驗證或網路失敗會停止自動重試並顯示狀態。舊資料維持 `PLAIN`，編輯儲存後轉成 `RICH_HTML`。清單改為伺服器端類別／狀態篩選與標題／網址搜尋，每頁 25 筆並可逐頁載入，不再默默截斷在 100 筆。寫入在同一資料庫交易中記錄操作者的 issuer／subject 及版本，過期版本不能覆蓋新版。安全清理後的正文 `<a href>` 在公開頁與預覽自動套用可換行的底線動效及鍵盤焦點樣式；這是參照 Great UI 的輕量改作，沒有安裝原元件。發布修訂草稿與媒體管理尚未完成；DOI 查詢與核對位於發表管理，整套 CMS 仍未完整交付。

同一管理導覽新增 `/workspace/publications`：admin 可搜尋、分頁、建立期刊／會議論文草稿，維護年份、期刊／會議、選填 DOI，以及依順序排列的實驗室成員或外部作者；可預覽資料、發布及下架。每次寫入檢查版本並在交易中記錄操作。DOI 依 ASCII 大小寫等價去重。管理員可手動向 [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) 查詢單筆 DOI、檢視來源資料並選擇填入草稿；填入的作者均先作外部文字，須由管理員重新關聯成員。儲存後可明確確認 DOI，伺服器再次核對來源 DOI 才記錄版本與核對時間，公開頁才會顯示 DOI 連結；修改任何書目資料都會清除核對狀態。查詢採固定來源、8 秒逾時、2 MB 回應上限、單程序一筆同時查詢且對外請求至少相隔 2 秒、15 分鐘／最多 100 筆暫存；可選設 `CROSSREF_CONTACT_EMAIL` 使用 polite pool。這不是 DOI 所屬論文與本站標題／作者自動一致的證明，必須由管理員比對；多節點共享限流、DataCite DOI、PDF／程式碼／資料集附件、摘要、專案成果與審稿流程仍未完成。

`/workspace/members` 可建立不具登入權限的成員資料、編修姓名／職稱／純文字簡介、控制是否顯示在公開名錄，並搜尋與分頁。寫入有版本衝突檢查與操作紀錄；此頁**不能改動中央帳號綁定**，隱藏名錄也不移除既有論文署名。已關聯的成員可在 `/workspace/profile` 自行更新姓名、職稱及簡介，不能自行修改公開名錄狀態或帳號連結。公開名錄中的成員有 SSR 個人詳頁，列出姓名、職稱、簡介與最近 30 筆已發布且有作者關聯的發表；隱藏成員返回 404 且不列入 sitemap。個人照片、排序與自訂顯示版型仍未完成。

手風琴與文字揭露參考 [Great UI Accordion](https://www.great-ui.com/components/accordion) 及 Typography/TextReveal 的互動方式；現有 Vite 原型以語意化 HTML、CSS 和 GSAP 改作，並非直接安裝 React 元件。

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
npm run test:ssr
node --env-file=.env.local --import tsx --test test/*.integration.mjs
```

SSR smoke test 需要先啟動資料庫、套用 migration 並 seed；它會檢查 Server Function 的跨站或缺少來源資訊的 POST 被拒絕、首個 HTML、草稿／發佈的詳頁狀態、富文字正文與惡意標籤清理、資料庫中斷時的誠實錯誤狀態、惡意標題不被插入為 HTML，以及工作區 HTML／登入導向的 `private, no-store` 回應標頭。測試只新增並清理自己的本機 fixture。停止本站資料庫可用 `docker compose -p hsulab-website --env-file .env.local down`（不加 `-v`，資料卷保留）。

目前公開切片已接入 Start 並在首個 HTML 回應輸出公開頁與詳頁的正文、標題、描述與 Open Graph 文字；`/workspace`、`/workspace/profile`、`/workspace/content`、`/workspace/publications` 與 `/workspace/members` 標記 `noindex`。`/sitemap.xml` 只列出已發布內容，`/robots.txt` 指向它；兩者使用部署時設定的 `WEBSITE_PUBLIC_ORIGIN`，資料庫失效時 sitemap 回 503。首頁、公開靜態頁與已發布的消息、文章、自訂頁在設定公開原點時會輸出絕對 canonical 與 `og:url`；首頁、已發布文章與公開成員詳頁分別輸出 `Organization`、`BlogPosting`、`Person` 結構化資料。分享圖片、出版品的 `ScholarlyArticle` 及正式網域仍未完成。本機草稿發布不等於整站 SEO 驗收。相依套件稽核仍顯示 Prisma CLI 所帶入的 `deepmerge-ts` 與 `mysql2` 上游警示，正式交付前需完成升級或安全審核。
