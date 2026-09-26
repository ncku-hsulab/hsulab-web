import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout } from "../public-layout";

export const Route = createFileRoute("/research")({
  head: () => ({
    meta: [
      { title: "研究方向 — HsuLab" },
      {
        name: "description",
        content: "HsuLab 研究電腦視覺、自然語言處理，並與健康及運動領域合作。",
      },
      { property: "og:title", content: "研究方向 — HsuLab" },
      { property: "og:description", content: "電腦視覺、自然語言處理與跨領域合作。" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Research,
});

function Research() {
  return (
    <PublicLayout current="research">
      <div className="inner-meta">FIELDS OF RESEARCH / HSULAB</div>
      <h1>研究方向</h1>
      <ol className="research-list">
        <li>
          <span className="research-list__number">01</span>
          <h2>電腦視覺</h2>
          <p>分析影像與影片中的結構、動作及時間脈絡，研究視覺模型在醫學影像與運動場景中的應用。</p>
        </li>
        <li>
          <span className="research-list__number">02</span>
          <h2>自然語言處理</h2>
          <p>探索文字中的實體、關係與知識，支持生醫文獻分析、資訊擷取及研究資料的理解。</p>
        </li>
        <li>
          <span className="research-list__number">03</span>
          <h2>跨領域合作</h2>
          <p>與健康、運動等領域的研究者共同定義問題，讓模型與資料分析回到實際場景中接受檢驗。</p>
        </li>
      </ol>
      <a className="inner-more" href="/publications">
        查看已上架的出版品與成果 <span aria-hidden="true">↗</span>
      </a>
    </PublicLayout>
  );
}
