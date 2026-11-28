# 網站分析：Umami 與 Google Search Console

2026-11-26 核定：流量用自架開源 Umami，SEO 讀 Google Search Console API，兩者顯示在管理區的「網站分析」（`/workspace/analytics`；2026-11-28 起是一級項目，所有網站成員都能檢視）。2026-11-28 核定：開啟「不要追蹤」的瀏覽器也計入；訪客同意後才使用第一方 cookie 辨識回訪（低調的同意提示），未同意時維持不使用 cookie 的計數；另收集外部連結、下載、重要動作、閱讀深度與 Web Vitals。部署中的 Umami 為 3.5.0。Umami 的 Kubernetes 部署在 `ncku-hsulab/hsulab-infra` 的 `clusters/lab/apps/umami/`，部署步驟見該目錄的 README。

## 行為

- 公開頁的 `<head>` 只有在設定 `UMAMI_SCRIPT_URL` 與 `UMAMI_WEBSITE_ID` 時才載入追蹤程式（`defer`，同源路徑 `/_hl/s.js`）。Umami 停機時只是腳本載入失敗，頁面不受影響。
- 追蹤程式帶 `data-domains`（`WEBSITE_PUBLIC_ORIGIN` 的主機名）、`data-performance`、`data-exclude-search`、`data-exclude-hash`。不帶 `data-do-not-track`：「不要追蹤」的瀏覽器照常計入。搜尋字詞與網址片段不送出；只改查詢字串的 `replaceState` 不算新瀏覽。
- TanStack 的客戶端導覽經 `history.pushState` 由 Umami 自動計數，每次換頁一次。追蹤標籤由 React 在 SSR 輸出、每個文件決定一次，客戶端導覽不會再插入第二份追蹤程式。瀏覽器「上一頁」（popstate）依 Umami 原生行為不另計。
- 不計入：`/workspace`（含草稿與預覽）、`/login`、`/access`、`/auth`、`/calendar-feed`。以這些路徑開啟的文件不載入追蹤程式；從公開頁以客戶端導覽進入時，由 `data-before-send` 掛鉤（`AnalyticsFilter`）丟棄，並清除指向這些路徑的來源。
- **Cookie 與同意**：第一次造訪公開頁時左下角出現小提示「我們使用 cookie 了解網站的使用情況」，「拒絕」「同意」兩個按鈕外觀相同；首頁開場動畫結束後才出現，不搶焦點。選擇存在 `localStorage` 的 `hl_analytics_consent`（13 個月後再問）。同意後才設定第一方 cookie `hl_vid`（隨機 UUID，`Path=/; Max-Age=13 個月; SameSite=Lax; Secure`），並以 `data-before-send` 掛鉤把它作為 Umami 的 distinct id 附在每筆資料上，每份文件呼叫一次 `umami.identify`，讓回訪與跨日的路徑能連起來。未同意或拒絕時不設 cookie、送出前移除 id，Umami 照舊以不保存 IP 的雜湊計數。頁尾「Cookie 設定」可隨時改；改成拒絕會刪除 `hl_vid`。伺服器不讀 `hl_vid`。
- **事件**（`features/analytics/lib/events.ts`，`track()` 在追蹤程式未載入時不做事）：一個委派的點擊監聽（capture、passive，不改變導覽）記錄外部連結 `outbound`（主機、主機＋路徑，不含查詢字串）、檔案 `download`、`contact`（只記 email／電話，不記地址）、`booking`、開啟成果／成員／文章 `open`（成果卡片開在對話框，只有這個事件看得到）；另有 `language`、`search`（只記結果多寡，不記字詞）、`share`（複製連結／APA／BibTeX）、`read`（消息、部落格文章、成果頁與成果對話框正文 25／50／75／100%，IntersectionObserver，每次閱讀每個位置一次；`target` 是該項目的路徑，25% 另帶 `started`、100% 另帶 `finished`，報表據此排出讀得最多的內容）。追蹤程式尚未載入時發生的事件會等它載入（最多約 10 秒）再送出，短文章一打開就讀完的事件不會遺失。每筆帶 `page`（目前路徑）。
- **Web Vitals**：由 Umami 3.5 追蹤程式內建的 `data-performance` 以 PerformanceObserver 量測 LCP、INP、CLS、FCP、TTFB，每次瀏覽（離開或 10 秒後）送一次 performance 紀錄，不需新套件。報表用 Umami 的 p75 與 Google 門檻（LCP 2.5／4 秒、INP 200／500 毫秒、CLS 0.1／0.25）。
- 管理頁的資料由伺服器以 Umami API 與 Search Console API 讀取，已登入且有成員資料的網站成員（member 以上）可呼叫，每個伺服器函式都檢查；憑證只在伺服器環境。結果在程序記憶體快取：總覽 5 分鐘、各分頁 2 分鐘（Search Console 15 分鐘、即時人數 20 秒）；空的結果與失敗只保留 20 秒，新事件在幾十秒內就會出現。每個網站副本各有一份快取。每次呼叫 8 秒逾時。流量分頁分「頁面（含瀏覽路徑）、訪客、互動、速度」與單頁報表；分頁只改網址查詢參數，上方總覽不會重新掛載，各自只在開啟時讀取；頁面清單以目前的 slug 一次查出成員名稱、論文與文章標題（每種一個查詢），找不到的顯示原路徑。用到的 Umami 3.5 API：`/stats`、`/pageviews`、`/metrics`（path、entry、exit、country、city、language、device、browser、os、screen、referrer、channel、utm*、event）、`/metrics/expanded`、`/journeys`、`/event-data/values`、`/events/series`、`/performance/stats`、`/performance/metrics`、`/active`、`/api/realtime/:id`。Umami 3.5.0 的 `/metrics/expanded` 對單頁回傳的跳出與停留時間為 0，所以各頁的跳出率與停留改以 `/stats?path=` 讀「包含這頁的造訪」（前 30 頁，每次 5 個請求）。
- 舊的 `PageViewDaily` 區塊計數器已移除（遷移 `202611261000_drop_page_views`）。它只比對無語言前綴的網址第一段，而所有公開頁都在 `/zh`、`/en` 之下，所以幾乎從不計數。

## 環境變數（`web-runtime` Secret）

| 變數 | 範例 | 用途 |
| --- | --- | --- |
| `UMAMI_SCRIPT_URL` | `/_hl/s.js` | 公開頁載入的追蹤程式。同源路徑，或 HTTPS 絕對網址 |
| `UMAMI_WEBSITE_ID` | Umami 的 website UUID | 追蹤與報表共用 |
| `UMAMI_API_URL` | `http://umami.hsulab-production.svc.cluster.local:3000` | 叢集內 Umami API |
| `UMAMI_API_USERNAME` | `website-reader` | 只讀的 Umami 使用者 |
| `UMAMI_API_PASSWORD` | （Secret） | 該使用者密碼 |
| `GSC_SERVICE_ACCOUNT_JSON` | 服務帳號金鑰 JSON，或其 base64 | Search Console 唯讀存取 |
| `GSC_SITE_URL` | `sc-domain:hsulab.net` | Search Console 資源名稱，須完全一致 |

缺少的變數會讓對應區塊顯示「尚未連接」與步驟；公開網站照常運作。

修改 Secret 後重新啟動網站（不需要新版本）：

```sh
sudo -n kubectl -n hsulab-production patch secret web-runtime --type merge -p "$(cat analytics-patch.json)"
sudo -n kubectl -n hsulab-production rollout restart deployment/web
sudo -n kubectl -n hsulab-production rollout status deployment/web --timeout=120s
```

`analytics-patch.json` 形如 `{"stringData": {"UMAMI_SCRIPT_URL": "/_hl/s.js", ...}}`，在主機的私人暫存目錄建立、用完即刪，不提交到任何 repo。`web-runtime` 已包含在每日加密備份中。

## 建立 Umami 網站與只讀帳號

1. Umami 管理介面不對外公開。在本機開通道：`ssh -L 3000:127.0.0.1:3000 hsulab-k3s 'sudo -n kubectl -n hsulab-production port-forward svc/umami 3000:3000'`，再開 <http://localhost:3000>。
2. 首次以 `admin` / `umami` 登入，**立刻**到 Settings → Profile 改成長密碼並存進密碼管理器。
3. Settings → Websites → Add website：Name `HsuLab`，Domain `hsulab.net`。複製 Website ID，作為 `UMAMI_WEBSITE_ID`。
4. Settings → Users → Create user：`website-reader`，角色 **View only**，設定長密碼。於該網站的使用者／團隊設定給它檢視權（Umami 3：建立團隊 `hsulab`、把網站移入團隊、加入 `website-reader` 為 view-only 成員）。這組帳密即 `UMAMI_API_USERNAME`／`UMAMI_API_PASSWORD`。
5. 依上表更新 `web-runtime` 並重新啟動網站。打開 <https://hsulab.net/zh>，Umami 的 Realtime 應在數秒內出現一筆瀏覽；管理區「網站分析」應顯示資料。

## Google Search Console

1. **驗證網域資源**：在 [Search Console](https://search.google.com/search-console) 新增資源 → 選「網域」→ 輸入 `hsulab.net`。複製 Google 給的 `google-site-verification=…` 文字。到 Cloudflare → `hsulab.net` → DNS → Add record：Type `TXT`、Name `@`、Content 貼上該字串、TTL Auto。回 Search Console 按「驗證」（DNS 生效可能需要幾分鐘）。驗證通過後保留這筆 TXT 記錄。
2. **提交 sitemap**：資源內「Sitemap」→ 提交 `https://hsulab.net/sitemap.xml`。
3. **建立服務帳號**：在 [Google Cloud Console](https://console.cloud.google.com/) 建立或選擇一個專案（例如 `hsulab-website`）→「API 和服務 → 程式庫」啟用 **Google Search Console API** →「IAM 與管理 → 服務帳戶 → 建立服務帳戶」，名稱 `hsulab-search-console`，不需授予任何專案角色 → 進入該帳戶「金鑰 → 新增金鑰 → JSON」，下載金鑰檔。若組織政策禁止建立金鑰，需由組織管理員對此專案放行 `iam.disableServiceAccountKeyCreation`。
4. **把服務帳號加進 Search Console**：資源 `hsulab.net` →「設定 → 使用者和權限 → 新增使用者」，貼上服務帳號 email（`…@….iam.gserviceaccount.com`），權限選「受限」即可讀取報表。
5. **放入 Secret**：把金鑰檔內容（或 `base64 < key.json` 的輸出）作為 `GSC_SERVICE_ACCOUNT_JSON`，並設定 `GSC_SITE_URL=sc-domain:hsulab.net`，更新 `web-runtime` 後重新啟動網站。刪除本機下載的金鑰檔。
6. 新資源要累積 2–3 天資料後才會出現搜尋數字。若顯示「暫時讀不到」，依序檢查：API 已啟用、服務帳號已加入資源、`GSC_SITE_URL` 是 `sc-domain:hsulab.net`。網站日誌只記錄呼叫名稱與 HTTP 狀態（例如 `403`）。

金鑰外洩時，在 Google Cloud 停用並刪除該金鑰、建立新金鑰並更新 Secret。
