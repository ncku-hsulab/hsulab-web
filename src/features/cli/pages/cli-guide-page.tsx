import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { crumbsFor } from "@/features/workspace/lib/nav";
import {
  Code,
  ExternalLink,
  FileExample,
  Rows,
  TextRows,
  contentSteps,
  paperFile,
  postFile,
  publicationSteps,
} from "@/features/cli/components/guide-parts";

const repo = "https://github.com/ncku-hsulab/hsulab-cli";
const contentGuide = `${repo}/blob/main/docs/CONTENT.md`;

function Heading({ children }: { children: string }) {
  return (
    <h2 className="mb-4 text-[13px] font-medium tracking-wide text-muted-foreground">{children}</h2>
  );
}

/** hsulab-cli › 撰寫文章與頁面 or 研究成果: the file first, then the commands in order. */
export function CliGuidePage({ topic }: { topic: "content" | "publications" }) {
  const content = topic === "content";
  return (
    <>
      <PageHeader
        title={content ? "撰寫文章與頁面" : "研究成果"}
        breadcrumbs={crumbsFor(content ? "cli-content" : "cli-publications")}
        info={
          content ? (
            <>
              一篇內容是一個檔案：開頭寫標題與作者，下面是 Markdown。成員 ID 用{" "}
              <Code>hsulab site taxonomy options</Code> 查。
            </>
          ) : (
            <>
              格式和文章相同，欄位換成類型、出處與年份。<Code>type</Code> 可填{" "}
              <Code>JOURNAL_ARTICLE</Code>、<Code>CONFERENCE_PAPER</Code>、<Code>RESEARCH</Code>、
              <Code>RESEARCH_UPDATE</Code> 或 <Code>PROJECT</Code>。
            </>
          )
        }
      />

      <section className="mt-2">
        <Heading>範例檔</Heading>
        <FileExample
          name={content ? "post.md" : "paper.md"}
          content={content ? postFile : paperFile}
        />
      </section>

      <section className="mt-14">
        <Heading>步驟</Heading>
        <Rows rows={content ? contentSteps : publicationSteps} />
      </section>

      {content && (
        <section className="mt-14">
          <Heading>規則</Heading>
          <TextRows
            items={[
              "成員只能寫自己的部落格文章；編輯與管理員可管理所有內容。",
              <>
                圖片放在內容檔旁，用 <Code>![說明](./fig.png)</Code> 引用；建立或更新時會自動上傳。
                發布前每張圖都要有說明文字。
              </>,
              <>
                網站需要刪改才能接受的內容會整筆拒絕並列出問題；送出前可先跑{" "}
                <Code>validate --remote</Code>。
              </>,
              <>
                新內容預設是草稿，加上 <Code>--publish</Code> 才會公開。
              </>,
            ]}
          />
        </section>
      )}

      <footer className="mt-14 border-t border-border pt-6 text-[13.5px]">
        <ExternalLink href={content ? contentGuide : `${repo}/blob/main/docs/commands`}>
          完整說明
        </ExternalLink>
      </footer>
    </>
  );
}
