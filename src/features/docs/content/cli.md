---
id: cli
title: CLI 的網站指令
category: tools
summary: 用 hsulab CLI 在終端機寫文章、建立研究成果、更新個人頁；完整指令說明在 GitHub。
audience: [member, editor, admin]
routes: [/workspace/cli, /workspace/cli/content, /workspace/cli/publications]
related: [posts, profile]
keywords:
  [cli, terminal, 終端機, hsulab site, markdown, agent, Claude Code, Codex, hsulab auth login, DOI]
---

## 快速理解

**是什麼**：`hsulab` 是 HsuLab 的指令列工具。`hsulab site` 開頭的指令操作網站：用 Markdown 檔寫文章與頁面、建立研究成果、更新個人公開頁、上傳圖片。

**什麼時候用**：習慣在編輯器寫 Markdown、要一次處理很多筆，或想交給 AI agent 代你操作時。

**怎麼開始**：

```sh title="macOS／Linux"
curl -fsSL https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.sh | sh
```

```powershell title="Windows"
irm https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.ps1 | iex
```

接著執行 `hsulab auth login`，在瀏覽器核准這台電腦。之後用 `hsulab update` 更新。步驟也在 **hsulab-cli** 頁面。

## 技術細節

### 登入 {#sign-in}

- `hsulab auth login` 會開啟瀏覽器，請你核准這台電腦。
- 沒有瀏覽器時加上 `--device`，到單一入口輸入畫面上的代碼。
- `hsulab auth status` 可以確認目前登入的帳號。
- CLI 以你的身分操作，能做的事和你在網站上一樣，見 [誰能做什麼](doc:posts#authors)。

### 網站指令 {#commands}

| 做什麼     | 例子                                              |
| ---------- | ------------------------------------------------- |
| 文章與頁面 | `hsulab site content create --file post.md`       |
| 研究成果   | `hsulab site publication doi <doi>`               |
| 個人公開頁 | `hsulab site profile photo set me.jpg`            |
| 上傳圖片   | `hsulab site media upload fig.png --alt 實驗架構` |
| 預覽       | `hsulab site content preview --file post.md`      |
| 查成員 ID  | `hsulab site taxonomy options`                    |

每個指令的選項與格式見 [完整說明](https://github.com/ncku-hsulab/hsulab-cli/blob/main/docs/commands)。

### 寫文章與頁面 {#content}

一篇內容是一個檔案：開頭寫標題與作者，下面是 Markdown。

```markdown title="post.md"
---
kind: blog # blog、news 或 page
slug: my-first-post # 小寫英文與連字號
title: 文章標題
locale: zh # zh 或 en
summary: 一句話摘要。
tags: [lab-life]
authors:
  - memberId: <成員 ID>
  - externalName: Jane Doe
---

內文用 **Markdown**。
```

依序執行：

1. `hsulab site validate post.md --remote`：先在本機檢查格式，再請網站確認內容不會被改動。
2. `hsulab site content create --file post.md`：建立草稿，畫面會顯示它的 ID。
3. `hsulab site content publish blog <id>`：發布；建立時加上 `--publish` 也可以。
4. `hsulab site content get blog <id> --export post.html`：把網站上的版本匯出成內容檔，含 ID 與版本。
5. `hsulab site content update --file post.html`：依檔案裡的 ID 更新。網站上已有人改過時會拒絕，請重新匯出再改。

規則：

- 成員只能寫自己的部落格文章；編輯與管理員可以管理所有內容。
- 新內容預設是草稿，加上 `--publish` 才會公開。
- 圖片放在內容檔旁，用 `![說明](./fig.png)` 引用，建立或更新時會自動上傳。發布前每張圖都要有說明文字。
- 網站需要刪改才能接受的內容，會整筆拒絕並列出問題。

內容檔的完整格式見 [CONTENT.md](https://github.com/ncku-hsulab/hsulab-cli/blob/main/docs/CONTENT.md)。

### 研究成果 {#publications}

格式和文章相同，欄位換成類型、出處與年份。`type` 可填 `JOURNAL_ARTICLE`、`CONFERENCE_PAPER`、`RESEARCH`、`RESEARCH_UPDATE` 或 `PROJECT`。

```markdown title="paper.md"
---
type: CONFERENCE_PAPER
title: 論文標題
venue: 期刊或會議名稱
year: 2025
authors:
  - memberId: <成員 ID>
  - externalName: Jane Doe
---

這段內文會成為成果頁的說明。
```

| 指令                                             | 做什麼                                             |
| ------------------------------------------------ | -------------------------------------------------- |
| `hsulab site publication list`                   | 列出成果；加 `--mine` 只看自己是作者的             |
| `hsulab site publication create --file paper.md` | 以檔案建立成果草稿                                 |
| `hsulab site publication doi <doi>`              | 向 Crossref 查詢書目資料；只知道標題時用 `--title` |

### 交給 AI agent {#agents}

- `hsulab agent guide` 讓 agent 讀取使用指南。**hsulab-cli** 頁面也有可以直接貼給 agent 的提示詞。
- `hsulab agent skill install` 安裝 skill，讓 Claude Code、Codex 等 agent 代你操作，之後不用再貼提示詞。
- agent 在發布或刪除前會先問你。
