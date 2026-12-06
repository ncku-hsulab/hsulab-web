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

`hsulab` 是 HsuLab 的指令列工具。`hsulab site` 開頭的指令操作網站：用 Markdown 檔寫文章、建立研究成果、更新個人頁、上傳圖片。適合習慣在編輯器寫作、一次處理很多筆，或想交給 AI 助理代勞的人。

**安裝**：

```sh title="macOS／Linux"
curl -fsSL https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.sh | sh
```

```powershell title="Windows"
irm https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.ps1 | iex
```

**登入**：執行 `hsulab auth login`，在瀏覽器核准這台電腦。沒有瀏覽器時（例如經 SSH），會改成顯示網址與代碼，在任何已登入的裝置打開核准。

CLI 以你的身分操作，能做的事和你在網站上一樣，見 [誰能做什麼](doc:posts#authors)。之後用 `hsulab update` 更新。

## 技術細節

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

一篇內容是一個檔案：開頭寫標題與作者，下面是 Markdown。作者的成員 ID 用 `hsulab site taxonomy options` 查。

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

1. `hsulab site validate post.md --remote`：檢查內容，網站會告訴你哪裡會被改掉或拒絕。
2. `hsulab site content create --file post.md`：建立草稿，畫面會顯示它的 ID。加上 `--publish` 就直接發布。
3. `hsulab site content publish blog <id>`：發布草稿。

要修改網站上已有的內容：

1. `hsulab site content get blog <id> --export post.html`：匯出成內容檔。
2. 修改後執行 `hsulab site content update --file post.html`。如果這段時間有人在網站上改過，會被拒絕，請重新匯出再改。

圖片放在內容檔旁邊，用 `![說明](./fig.png)` 引用，建立或更新時會自動上傳。方括號裡的說明就是替代文字，發布前每張都要有。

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

### 交給 AI 助理 {#agents}

- `hsulab agent skill install` 讓 Claude Code、Codex 等助理學會使用 hsulab，之後直接請它代你操作。
- 不想安裝時，**hsulab-cli** 頁面有可以直接貼給助理的提示詞。
- 助理發布或刪除前會先問你。
