import { DocLink, DocRows } from "@/features/docs/doc-link";
import type { getContentOverview } from "@/features/content/server/content-overview.functions";
import { DrillList } from "@/features/workspace/components/drill-list";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { navItem } from "@/features/workspace/lib/nav";

type Overview = Awaited<ReturnType<typeof getContentOverview>>;
type Count = { total: number; drafts: number };

const describe = (count: Count, unit: string) =>
  count.total === 0
    ? "尚無內容"
    : count.drafts > 0
      ? `${count.total} ${unit} · 草稿 ${count.drafts}`
      : `${count.total} ${unit}`;

/** Everything published on the site, one row per kind; each opens its own list. */
export function ContentHubPage({ overview }: { overview: Overview }) {
  if (overview.state !== "ready")
    return (
      <Page>
        <EmptyState title="需要網站成員權限" description="請以已開通的帳號登入後再查看。" />
      </Page>
    );
  const own = overview.level === "member";
  const posts = [
    {
      item: navItem("blog"),
      summary: describe(overview.blog, "篇"),
      highlight: overview.blog.drafts > 0,
    },
    ...(overview.news
      ? [
          {
            item: navItem("news"),
            summary: describe(overview.news, "則"),
            highlight: overview.news.drafts > 0,
          },
        ]
      : []),
    ...(overview.page
      ? [
          {
            item: navItem("page"),
            summary: describe(overview.page, "頁"),
            highlight: overview.page.drafts > 0,
          },
        ]
      : []),
  ];
  return (
    <Page width="narrow">
      <PageHeader
        title="內容"
        description={own ? "你是作者的文章與研究成果。" : "網站上的文章、頁面與研究成果。"}
      />
      <h2 className="mb-2 px-1 text-[13px] font-medium text-muted-foreground">
        {own ? "文章" : "文章與頁面"}
      </h2>
      <DrillList label={own ? "文章" : "文章與頁面"} rows={posts} />
      <h2 className="mt-7 mb-2 px-1 text-[13px] font-medium text-muted-foreground">研究</h2>
      <DrillList
        label="研究"
        rows={[
          {
            item: navItem("publications"),
            summary: describe(overview.publications, "筆"),
            highlight: overview.publications.drafts > 0,
          },
        ]}
      />
      <div className="mt-7">
        <DocRows>
          <DocLink topic="posts" variant="row">
            文章與研究成果怎麼運作
          </DocLink>
        </DocRows>
      </div>
    </Page>
  );
}
