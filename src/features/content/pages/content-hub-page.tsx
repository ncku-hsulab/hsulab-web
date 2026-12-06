import { NavigationRow, Section } from "@ncku-hsulab/ui/list";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { DocLink, DocRows } from "@/features/docs/doc-link";
import type { getContentOverview } from "@/features/content/server/content-overview.functions";
import { navItem, type NavKey } from "@/features/workspace/lib/nav";

type Overview = Awaited<ReturnType<typeof getContentOverview>>;
type Count = { total: number; drafts: number };

const describe = (count: Count, unit: string) =>
  count.total === 0
    ? "尚無內容"
    : count.drafts > 0
      ? `${count.total} ${unit} · 草稿 ${count.drafts}`
      : `${count.total} ${unit}`;

function KindRow({ kind, count, unit }: { kind: NavKey; count: Count; unit: string }) {
  const item = navItem(kind);
  return (
    <NavigationRow
      icon={item.icon}
      title={item.label}
      value={describe(count, unit)}
      href={item.href}
      tour={`drill-${kind}`}
    />
  );
}

/** Everything published on the site, one row per kind; each opens its own list. */
export function ContentHubPage({ overview }: { overview: Overview }) {
  if (overview.state !== "ready")
    return (
      <>
        <PageHeader title="內容" />
        <EmptyState title="需要網站成員權限" info="請以已開通的帳號登入後再查看。" />
      </>
    );
  const own = overview.level === "member";
  return (
    <>
      <PageHeader
        title="內容"
        phoneTitle="large"
        info={own ? "你是作者的文章與研究成果。" : "網站上的文章、頁面與研究成果。"}
      />
      <Section caption={own ? "文章" : "文章與頁面"}>
        <KindRow kind="blog" count={overview.blog} unit="篇" />
        {overview.news && <KindRow kind="news" count={overview.news} unit="則" />}
        {overview.page && <KindRow kind="page" count={overview.page} unit="頁" />}
      </Section>
      <Section caption="研究">
        <KindRow kind="publications" count={overview.publications} unit="筆" />
      </Section>
      <DocRows>
        <DocLink topic="posts" variant="row">
          文章與研究成果怎麼運作
        </DocLink>
      </DocRows>
    </>
  );
}
