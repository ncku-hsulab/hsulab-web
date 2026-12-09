# Website repository

開始工作前讀取 `../portal/devtools/AGENTS.shared.md` 的共用規則，再讀本 repo 的 `REQUIREMENTS.md`。此 repo 負責實驗室公開網站、成員、內容、行事曆與預約。涉及 UI、頁面或動效時，另讀 `design.md` 及 `../portal/devtools/UI_STACK.md`；前者記錄目前原型的設計基準及待確認事項，不等於已核定的完整品牌規範。

- `.agents/skills` 與 `.codex/config.toml` 連向兄弟 repo 的同一份開發工具設定；維護共用來源，不建立另一份會漂移的副本。缺少兄弟 repo 時先依工作區說明恢復開發工具，不能影響網站正式部署。
- 帳號、登入憑證、GitHub／Discord 綁定與角色授予由專案 A `portal` 管理；網站以 OIDC 接入，以已驗證的 issuer／subject 關聯 Member。網站本身不再提供獨立 GitHub OAuth 帳號來源。
- 網站保存自己的成員資料、作者排序、文章、研究、自訂頁與預約；透過版本化 API／事件交換必要資訊，不跨 repo 讀資料庫或 import 業務原始碼。
- 遵守中央撤銷與離線授權期限，公開內容不依賴登入平台即時可用；管理權限過期時拒絕操作。
- UI、GSAP、SEO、Tiptap、安全與預約流程依本 repo 規格執行；現階段為需求與架構規格，實作狀態須如實標示。

## 程式位置（先看這裡再動手）

- 結構與慣例見 `README.md` 的「專案結構」。`src/routes` 只做 loader 與把資料交給 page；功能程式在 `src/features/<功能>/{pages,components,hooks,server,lib,styles}`；全站共用的在頂層 `components/ui`、`hooks`、`lib`、`server`。
- 找東西：頁面在 `pages/`（一頁一檔），伺服器函式在 `server/`，狀態與資料流程 hooks 在 `hooks/`，純邏輯與型別在 `lib/`，CSS 在 `styles/`。
- 同資料夾用 `./x`，其他用 `@/…`，不用 `../`。`*.functions.ts` 可被瀏覽器直接呼叫，必須在伺服器驗證輸入與權限；`*.server.ts` 只在伺服器執行。
- 測試用 `node:module` hooks 以 import 路徑替換模組；搬移檔案時要同步更新 `test/` 中對應的路徑與 stub key。
- 使用 Bun 1.4.4 與 `bun.lock`。推送前必須在本機跑完 `mise run ci`（內容即 CI 全部步驟，自行啟動拋棄式 PostgreSQL／S3 容器，忽略 `.env.local`）且全綠；新增檢查加進 `scripts/ci.sh`，不寫進 workflow。可選的 pre-push hook：`git config core.hooksPath .githooks`。正式服務用 Bun；依賴 `node:module.registerHooks` 的現有測試仍由 Node 24 執行。

## 與 CLI 同步

- 成員在工作區能做的每個動作都走 `/api/v1`（`features/api/lib/contract.ts`），server function 與 API handler 呼叫同一個伺服器端服務，驗證、授權、稽核與通知只有一份，讓 `hsulab` CLI 能涵蓋。新增或改動這類 operation 時，CLI 要補上指令，或在 CLI 的涵蓋例外清單寫明理由（管理員、預約等）。
- CLI 能做什麼以它發佈的 `docs/commands/manifest.json` 為準；本站 CLI 頁面只放範例與連結，不手寫功能清單或版本號。
