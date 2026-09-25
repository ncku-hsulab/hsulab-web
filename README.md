# HsuLab 首頁視覺原型

這是純前端的首頁視覺／design token 探索，不是正式網站。尚未串接後端、登入或成員資料。初版視覺已保存在 Git commit `6b139ca`。

```sh
mise install
npm ci
npm run dev
```

開啟 Vite 顯示的網址。先前五款在開發伺服器的 `/concepts/` 封存，現在預設顯示新版首頁；正式打包只包含新版。

目前展示第一版的黑／米白／鼠尾草綠／螢光綠視覺語彙與全螢幕段落，並用 GSAP／Three.js 做首頁收縮、載入、文字揭露、動態 shader 背景與三種 3D 粒子形態。首頁內容直接順序呈現，不另設選單；Logo 隨所在段落調整底色。互動程式使用嚴格型別的 TypeScript，無 `any`。小螢幕和 `prefers-reduced-motion` 保留自然捲動，WebGL 不可用時顯示 CSS 備援。

近期發表採用提供的真實論文資料作靜態版型展示；DOI 連結已核對。消息沒有資料就顯示空狀態。正式網站的 DOI 匯入、後端管理與資料關聯尚未實作。

手風琴與文字揭露參考 [Great UI Accordion](https://www.great-ui.com/components/accordion) 及 Typography/TextReveal 的互動方式；現有 Vite 原型以語意化 HTML、CSS 和 GSAP 改作，並非直接安裝 React 元件。

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

網站正式框架、發布流程、SEO canonical／OG／結構化資料和真實內容須在視覺方向確認後另行實作；目前只有靜態原型的標題與描述，不能當成完整 SEO 驗收。
