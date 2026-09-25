# HsuLab 首頁視覺原型

這是一款新的單頁、純前端首頁視覺方向，不是正式網站；尚未串接後端、登入、論文、成員或真實研究成果。文案、字樣與 3D 物件都是提案素材，並非正式品牌或 logo。

```sh
mise install
npm ci
npm run dev
```

開啟 Vite 顯示的網址。先前五款在開發伺服器的 `/concepts/` 封存，現在預設顯示新版首頁；正式打包只包含新版。

新版包含全螢幕段落、首屏隨捲動內縮與下圓角、Three.js 持續運動的 3D 物件、GSAP 跨章節動效、初訪 SVG path 載入動畫、浮動選單、Accordion、雙片 curtain 轉場與文字連結動效。小螢幕和 `prefers-reduced-motion` 保留自然捲動，WebGL 不可用時顯示 CSS 備援。首頁文案是第一個 HTML 回應的一部分，關閉 JavaScript 仍能閱讀。

參考來源：[Dayos](https://www.dayos.com/) 的大字與立體視覺節奏；[Great UI Floating Menu](https://www.great-ui.com/components/floating-menu)、[Accordion](https://www.great-ui.com/components/accordion)、[Curtain Page Transition](https://www.great-ui.com/components/curtain-page-transition)、[Animated Path](https://www.great-ui.com/components/animated-path) 與 [Animated Link](https://www.great-ui.com/components/animated-link) 的互動模式。原件使用 React、Motion／Next；這個現有 Vite 原型以語意化 HTML、CSS 和 GSAP 改作，並非直接安裝那些 React 元件。畫面與程式碼未複製 Dayos 內容或素材。

```sh
npm test
npm run lint
npm run format:check
npm run build
```

網站正式框架、發布流程、SEO canonical／OG／結構化資料和真實內容須在視覺方向確認後另行實作；目前只有靜態原型的標題與描述，不能當成完整 SEO 驗收。
